// The captains in their carts and the 깡단 pair beside each: skinned models with moves made in
// Blender, blended by what is happening, with eyes and heads that follow the action.
import * as THREE from '../../vendor/three.module.min.js';
import { clone } from '../../vendor/SkeletonUtils.js';
import { lib } from './assets.js';
import { damp, clamp, smooth, glossy } from './style.js';
import { MAX_PULL, CART_R, CRUMBLE, THIN_GROUND } from '../config.js';

export const TEAM_COL = ['#ff5a34', '#2f9bf0'];
const TEAM_WHO = ['tori', 'bambo'];
const PAINT = { wood: ['#c68a50', '#b87c44'], red: ['#e2503a', '#c9a06a'], sky: ['#58b2ee', '#e8d2a4'], leaf: ['#7ccc52', '#d8b070'], gold: ['#ffc832', '#ffe070'], berry: ['#e84a86', '#f2d2b0'], mint: ['#7fdcb8', '#f0e2c0'], plum: ['#a060d0', '#e6c890'], night: ['#3a4a9c', '#e2b648'] };
const HAT_Y = 1.19, HAT_X = 0.045; // where a hat sits, in the model's own space (its head bone's rest pose)
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), A = V(), B = V(), C = V(), M = new THREE.Matrix4();

// One squirrel: play(name) crossfades to a move; aim/gaze steer bones on top of it.
export class Squirrel {
  constructor(who, team, hat, { shadows = true } = {}) {
    const src = lib.folk[who] || lib.folk.tori;
    this.who = lib.folk[who] ? who : 'tori';
    this.root = clone(src.scene);
    this.bones = {};
    this.root.traverse((o) => {
      if (o.isBone) this.bones[o.name] = o;
      if (o.isMesh) {
        o.castShadow = shadows;
        o.receiveShadow = true;
        o.frustumCulled = false;
        if (o.material.userData.gloss) {
          if (!lib.mat['face' + who]) { lib.mat['face' + who] = glossy(o.material.clone()); }
          o.material = lib.mat['face' + who];
        }
      }
    });
    this.mixer = new THREE.AnimationMixer(this.root);
    this.acts = {};
    this.src = src;
    this.now = null;
    // hat and headband ride on the head
    this.head = this.bones.head;
    this.root.updateMatrixWorld(true);
    const toHead = this.head.matrixWorld.clone().invert().multiply(this.root.matrixWorld);
    const wear = (geo, x, y, s = 1) => {
      const m = new THREE.Mesh(geo, lib.mat.hats);
      m.applyMatrix4(M.makeTranslation(x, y, 0).multiply(new THREE.Matrix4().makeScale(s, s, s)).premultiply(toHead));
      m.castShadow = shadows;
      m.receiveShadow = true;
      this.head.add(m);
      return m;
    };
    const grow = who === 'bambo' ? 1.02 : 1;
    this.hat = wear(lib.geo['hat_' + hat] || lib.geo.hat_acorn, HAT_X, HAT_Y, grow);
    this.band = wear(lib.geo.band, HAT_X, HAT_Y - 0.005, grow);
    const bm = (lib.mat['band' + team] ||= Object.assign(lib.mat.hats.clone(), { color: new THREE.Color(TEAM_COL[team]) }));
    this.band.material = bm;
    if (hat === 'crown') { this.hat.material = (lib.mat.crown ||= Object.assign(lib.mat.hats.clone(), { metalness: 0.35, roughness: 0.35 })); }
    // worn down as the match goes on (hurt(1), hurt(2)): a plaster on the cheek; a bandaged brow, the hat askew
    const white = (lib.mat.gauze ||= new THREE.MeshStandardMaterial({ color: '#fff6ea', roughness: 0.95 })), pad = (lib.mat.pad ||= new THREE.MeshStandardMaterial({ color: '#f0b48a', roughness: 0.9 }));
    this.plaster = new THREE.Group();
    for (const a of [0.75, -0.75]) { const b = new THREE.Mesh((lib.geo.strip ||= new THREE.BoxGeometry(0.34, 0.115, 0.035)), pad); b.rotation.z = a; this.plaster.add(b); }
    const dot = new THREE.Mesh((lib.geo.stripMid ||= new THREE.BoxGeometry(0.12, 0.12, 0.05)), white);
    this.plaster.add(dot);
    this.plaster.scale.setScalar(1.5);
    this.plaster.applyMatrix4(new THREE.Matrix4().makeRotationY(0.85).setPosition(0.43, 0.83, 0.37).premultiply(toHead));
    this.head.add(this.plaster);
    this.wrap = wear(lib.geo.band, HAT_X - 0.01, HAT_Y - 0.06, grow * 1.09);
    this.wrap.material = white;
    this.wrap.rotateX(0.16);
    this.wrap.scale.y *= 2.6; // a big one, to be seen from across the island
    this.hatAt = { p: this.hat.position.clone(), q: this.hat.quaternion.clone() };
    this.hurt(0);
    this.gaze = { yaw: 0, pitch: 0 };
    this.rest = {};
    // bones that get turned by hand after each frame of a move: a move only writes what it changes,
    // so they are first put back to where it left them
    for (const n of ['head', 'eyeL', 'eyeR', 'armL', 'armR', 'foreL', 'foreR']) this.rest[n] = this.bones[n].quaternion.clone();
  }

  hurt(band) {
    if (this.worn === band) return;
    this.worn = band;
    this.plaster.visible = band >= 1;
    this.wrap.visible = band >= 2;
    this.hat.position.copy(this.hatAt.p);
    this.hat.quaternion.copy(this.hatAt.q);
    if (band >= 1) { this.hat.rotateX(band >= 2 ? 0.5 : 0.3); this.hat.rotateZ(band >= 2 ? -0.24 : -0.16); this.hat.position.y += band >= 2 ? 0.3 : 0.05; }
    this.hatAt.y = this.hat.position.y;
  }

  act(name) {
    if (!this.acts[name]) {
      const clip = this.src.clips[name] || this.src.clips.idle;
      const a = this.mixer.clipAction(clip);
      if (['fire', 'hit', 'salute'].includes(name)) { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; }
      this.acts[name] = a;
    }
    return this.acts[name];
  }

  play(name, fade = 0.2, speed = 1, restart = false) {
    if (this.now === name && !restart) { this.act(name).timeScale = speed; return; }
    const next = this.act(name), prev = this.now && this.acts[this.now];
    next.reset();
    next.timeScale = speed;
    next.enabled = true;
    next.setEffectiveWeight(1);
    next.play();
    if (prev && prev !== next) prev.crossFadeTo(next, fade, false);
    else if (!prev) next.time = 0;
    this.now = name;
  }

  // turn head and eyes toward a point in the model's own space
  look(tx, ty, tz, dt, k = 1) {
    const yaw = clamp(Math.atan2(-tz, Math.max(0.05, tx)), -0.9, 0.9) * k, pitch = clamp(Math.atan2(ty, Math.hypot(tx, tz)), -0.6, 0.7) * k;
    this.gaze.yaw = damp(this.gaze.yaw, yaw, 7, dt);
    this.gaze.pitch = damp(this.gaze.pitch, pitch, 7, dt);
  }

  // rotate a bone about the model's axes, on top of the move being played
  turn(bone, yaw, pitch) {
    const b = this.bones[bone];
    if (!b) return;
    b.parent.updateWorldMatrix(true, false);
    this.root.updateWorldMatrix(true, false);
    M.copy(this.root.matrixWorld).invert().multiply(b.parent.matrixWorld);
    M.decompose(A, Q, B); // parent's rotation in model space
    Q2.setFromEuler(new THREE.Euler(0, yaw, pitch, 'YZX'));
    b.quaternion.premultiply(Q).premultiply(Q2).premultiply(Q.invert());
  }

  // point an arm at a world position, stretching like rubber if it has to
  reach(side, target, w) {
    const arm = this.bones['arm' + side], fore = this.bones['fore' + side];
    if (w <= 0.001) { arm.scale.y = 1; return; }
    arm.parent.updateWorldMatrix(true, false);
    A.copy(target);
    arm.parent.worldToLocal(A).sub(arm.position);
    const d = A.length();
    A.normalize();
    C.set(0, 1, 0); // bones run along their own Y
    Q.setFromUnitVectors(C, A);
    arm.quaternion.slerp(Q, w);
    Q2.identity();
    fore.quaternion.slerp(Q2, w);
    const L = 0.55;
    arm.scale.y = 1 + (clamp(d / L, 0.75, 2.1) - 1) * w;
  }

  update(dt) {
    for (const n in this.rest) this.bones[n].quaternion.copy(this.rest[n]);
    this.mixer.update(dt);
    for (const n in this.rest) this.rest[n].copy(this.bones[n].quaternion);
  }

  // Heads and eyes cheat toward the audience, as on a stage: seen from the side a true gaze would
  // show only the whites. `us` is how much; `cam` the camera's position.
  finish(cam, us = 1) {
    const g = this.gaze;
    this.root.updateWorldMatrix(true, false);
    this.root.worldToLocal(A.copy(cam));
    const to = Math.atan2(-A.z, A.x), head = g.yaw * 0.55 + clamp(to * 0.28, -0.5, 0.5) * us, eye = g.yaw * 0.3 + clamp((to - head) * 0.4, -0.5, 0.5);
    this.turn('head', head, g.pitch * 0.5);
    this.turn('eyeL', eye, g.pitch * 0.45);
    this.turn('eyeR', eye, g.pitch * 0.45);
  }
}

// ---------------------------------------------------------------- captains
// The tub cart in its paint, with the big sling on its nose: { wheels, sling }.
export function cartOf(id, into) {
  const paint = PAINT[id] || PAINT.wood, gold = id === 'gold';
  const part = (geo, color, k) => {
    const mat = color ? (lib.mat['cart' + color + k] ||= Object.assign(lib.mat.cart.clone(), { color: new THREE.Color(color), metalness: gold ? 0.3 : 0, roughness: gold ? 0.38 : 0.8 })) : lib.mat.cart;
    const m = new THREE.Mesh(lib.geo[geo], mat);
    m.castShadow = m.receiveShadow = true;
    into.add(m);
    return m;
  };
  part('cart_tub', paint[0], gold);
  part('cart_rim', paint[1], gold);
  part('cart_base');
  if (id === 'berry') part('cart_berries');
  const wheels = [];
  for (const [x, z] of [[-0.44, 0.52], [0.42, 0.52], [-0.44, -0.52], [0.42, -0.52]]) {
    const w = part('cart_wheel');
    w.position.set(x, -0.47, z);
    wheels.push(w);
  }
  return { wheels, sling: part('sling') };
}

// a ragged gap where a board was
function holeShape() {
  const s = new THREE.Shape([[-0.13, -0.26], [-0.02, -0.21], [0.08, -0.28], [0.13, -0.2], [0.11, 0.02], [0.14, 0.2], [0.04, 0.26], [-0.03, 0.2], [-0.12, 0.27], [-0.1, 0]].map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ShapeGeometry(s);
}

class Captain {
  constructor(p, folk) {
    this.p = p;
    this.folk = folk;
    const who = lib.folk[p.look?.who] ? p.look.who : TEAM_WHO[p.team ? 1 : 0];
    this.key = who + p.look?.hat + p.look?.cart;
    this.root = new THREE.Group();
    this.tilt = new THREE.Group();
    this.root.add(this.tilt);
    this.cart = new THREE.Group();
    this.tilt.add(this.cart);
    Object.assign(this, cartOf(p.look?.cart, this.cart));
    this.s = new Squirrel(who, p.team ? 1 : 0, p.look?.hat || 'acorn');
    this.s.root.position.set(-0.1, -0.1, 0);
    // the cart cracks too
    this.scars = [0, 1].map((big) => {
      const g = new THREE.Group(), m = (lib.mat.crackle0 ||= new THREE.MeshBasicMaterial({ map: crackPicture(false), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
      for (const z of [0.515, -0.515]) { const q = new THREE.Mesh((lib.geo.scar ||= new THREE.PlaneGeometry(1, 1)), m); q.position.set(big ? 0.3 : -0.28, -0.07, z); q.scale.set(big ? 0.95 : 0.7, big ? 0.72 : 0.55, 1); if (z < 0) q.rotation.y = Math.PI; g.add(q); }
      this.cart.add(g);
      return g;
    });
    // a plank gone from its side, hanging by one nail; the other side's the same
    const hole = (lib.mat.hole ||= new THREE.MeshStandardMaterial({ color: '#24130b', roughness: 1 })), raw = (lib.mat.rawWood ||= new THREE.MeshStandardMaterial({ color: '#f0c888', roughness: 0.85 }));
    this.loose = new THREE.Group();
    for (const z of [0.5, -0.5]) {
      const h = new THREE.Mesh((lib.geo.plankHole ||= holeShape()), hole), b = new THREE.Mesh((lib.geo.plank ||= new THREE.BoxGeometry(0.15, 0.56, 0.06)), raw);
      h.position.set(0.1, -0.08, z * 1.075);
      if (z < 0) h.rotation.y = Math.PI;
      b.position.set(0.3, -0.24, z * 1.22);
      b.rotation.z = 0.75;
      b.castShadow = true;
      this.loose.add(h, b);
    }
    this.cart.add(this.loose);
    this.s.root.scale.setScalar(0.95);
    this.tilt.add(this.s.root);
    // rubber bands and the leather pouch
    const band = (lib.mat.band ||= new THREE.MeshStandardMaterial({ color: '#8a3522', roughness: 0.6 }));
    this.bands = [0, 1].map(() => { const m = new THREE.Mesh(folk.bandGeo, band); m.castShadow = true; folk.scene.add(m); return m; });
    this.pouch = new THREE.Mesh(folk.pouchGeo, (lib.mat.pouch ||= new THREE.MeshStandardMaterial({ color: '#7a4a28', roughness: 0.85, side: THREE.DoubleSide })));
    this.pouch.castShadow = true;
    folk.scene.add(this.pouch);
    this.nut = null;
    this.lean = 0;
    this.pull = 0;
    this.twang = 0;
    this.squash = 0;
    this.vy = 0;
    this.flip = p.facing < 0 ? -1 : 1;
    folk.scene.add(this.root);
  }

  mood(g) {
    const p = this.p;
    if (g.opts.pose) { const t = (g.time + p.id * 3) % 11; return t < 4.5 ? ['idle', 1] : t < 6.5 ? ['cheer', 1] : t < 9 ? ['idle', 1] : ['salute', 1]; }
    if (g.state === 'intro' && g.opts.campaign && p.id === 1) return [g.stateT < 1.2 ? 'cheer' : 'flex', 1];
    if (p.dead) return this.koT > 0.75 || p.fell ? ['dizzy', 1] : ['hit', 0.6];
    if (p.falling || p.padFlight) return [p.padFlight ? 'cheer' : 'scared', 1.2];
    if (p.hurtT > 0.3 && this.s.now !== 'hit') { this.squash = 1; return ['hit', 1.1]; }
    if (this.s.now === 'hit' && p.hurtT > 0.02) return ['hit', 1.1];
    if (this.pull > 0.03) return ['aim', 1];
    if (this.fireT > 0) return ['fire', 1.15];
    if (this.winT > 0) { const t = this.winT % 2.1, w = this.s.who; return w === 'bambo' && t > 1.05 ? ['flex', 1.2] : w === 'dart' && t > 1.24 ? ['salute', 1.3] : ['cheer', 1.5]; }
    if (g.over) return p.mood === 'happy' ? ['cheer', 1] : ['sad', 1];
    if (p.moving) return ['drive', 1.3];
    if (p.mood === 'happy') return ['cheer', 0.9];
    if (p.mood === 'scared') return ['scared', 1];
    if (p.hp <= 33) return Math.sin(g.time * 0.5 + p.id) > -0.2 ? ['sad', 0.8] : ['idle', 0.7];
    return ['idle', 1];
  }

  sync(dt) {
    const g = this.folk.g, p = this.p, s = this.s;
    const gone = p.dead && p.fell;
    this.root.visible = !gone;
    for (const o of [...this.bands, this.pouch]) o.visible = !gone && !p.dead;
    if (this.nut) this.nut.visible = false;
    if (gone) return;
    const q = p.body.getPosition(), v = p.body.getLinearVelocity();
    const f = p.facing < 0 ? -1 : 1;
    // turning round: a quick flat spin
    this.flip = damp(this.flip, f, 16, dt);
    const k = Math.abs(this.flip) < 0.12 ? 0.12 * f : this.flip;
    // landing squashes, a blow squashes, springs settle
    if (this.vy < -4 && v.y > -1) this.squash = Math.min(1, -this.vy / 10);
    this.vy = v.y;
    this.squash = damp(this.squash, 0, 6, dt);
    const sq = Math.sin(this.squash * Math.PI) * 0.16 * (this.squash > 0.02 ? 1 : 0);
    // turned the way it rolls when it goes sideways
    const vz = dt > 0 ? (p.z - (this.z ?? p.z)) / dt : 0;
    this.z = p.z;
    this.turn = damp(this.turn || 0, p.moving && Math.abs(vz) > 0.1 ? -f * Math.atan2(vz, Math.max(0.9, Math.abs(v.x))) : 0, 9, dt);
    this.root.rotation.y = this.turn;
    this.ride = g.gadgets.ride(q.x);
    this.root.position.set(q.x, q.y - CART_R * sq + this.ride, p.z);
    this.root.scale.set(k * (1 + sq * 0.5), 1 - sq, 1 + sq * 0.5);
    // lie along the slope it stands on
    const t = g.terrain, yl = t.surfaceY(q.x - 0.45, q.y + 0.6), yr = t.surfaceY(q.x + 0.45, q.y + 0.6);
    let a = yl > 0 && yr > 0 && Math.abs(q.y - CART_R - (yl + yr) / 2) < 0.7 ? clamp(Math.atan2(yr - yl, 0.9), -0.55, 0.55) : clamp(v.y * 0.03 * Math.sign(v.x || 1), -0.5, 0.5);
    this.lean = damp(this.lean, a, 9, dt);
    this.tilt.rotation.z = this.lean * f;
    // knocked by a hit: back on its wheels' heels, then a couple of smaller rocks
    // By weight: a light one only makes it duck; a good one has the cart up on two wheels; a big one
    // throws cart and all off the ground, hat in the air.
    const R = p.rock, age = R ? g.time - R.t : 9;
    this.lift = 0;
    this.pop = 0;
    if (age < 1.3 && !p.dead) {
      const D = R.dmg, side = -R.dir * f;
      if (D < 13) { this.tilt.rotation.z += side * 0.09 * Math.exp(-age * 6) * Math.cos(age * 16); this.root.scale.y *= 1 - 0.13 * Math.exp(-age * 7); }
      else {
        const big = D >= 24, T = big ? 0.85 : 0.6, u = clamp(age / T, 0, 1), up = Math.sin(u * Math.PI);
        this.tilt.rotation.z += side * ((big ? 0.42 : 0.52) * up + (u >= 1 ? 0.1 * Math.exp(-(age - T) * 7) * -Math.cos((age - T) * 20) : 0));
        this.lift = big ? 0.95 * up : 0.62 * Math.abs(Math.sin(0.52 * up)); // (two wheels stay down)
        if (big) this.pop = 1.05 * Math.sin(clamp(age / 0.95, 0, 1) * Math.PI);
        if (u >= 1 && this.landed !== R.t) { this.landed = R.t; this.squash = Math.max(this.squash, big ? 0.95 : 0.5); g.fx.burst(q.x, q.y - CART_R, 'dust', big ? 9 : 4, { speed: 2.6, z: p.z }); }
      }
    }
    s.hat.position.y = s.hatAt.y + this.pop;
    s.hat.rotation.y = this.pop * 1.6;
    this._thrown(dt, q, f);
    if (this.lift) this.tilt.position.y = this.lift; else if (p.moving) this.tilt.position.y = Math.abs(Math.sin(g.time * 13)) * 0.035; else this.tilt.position.y = damp(this.tilt.position.y, 0, 10, dt);
    for (const w of this.wheels) w.rotation.z = -p.wheel * f;
    // aiming
    const mine = p === g.players[g.turn];
    const aiming = mine && g.aim && ['aim', 'ai-aim', 'remote'].includes(g.state);
    const was = this.pull;
    this.pull = aiming ? g.aim.power : 0;
    if (was > 0.1 && !aiming) { this.twang = 1; this.fireT = g.state === 'flight' ? 0.95 : 0; }
    this.fireT = Math.max(0, (this.fireT || 0) - dt);
    this.twang = damp(this.twang, 0, 3.2, dt);
    const band = p.hp > 66 ? 0 : p.hp > 33 ? 1 : 2;
    s.hurt(band);
    this.loose.visible = band >= 1;
    if (band === 2 && !p.dead) this.wheels.forEach((w, i) => { w.rotation.x = (i % 2 ? 1 : -1) * (0.2 + 0.07 * Math.sin(p.wheel * 2 + i)); }); // knock-kneed
    this.scars[0].visible = band >= 1;
    this.scars[1].visible = band >= 2;
    if (band === 2 && !p.dead && !g.opts.pose && Math.random() < dt * 3) g.fx.burst(q.x - f * 0.7, q.y + 0.2, 'dust', 1, { speed: 0.9, dir: Math.PI / 2, spread: 0.12, z: p.z - 0.95, color: 'rgba(88,78,74,0.8)' });
    const [move, speed] = this.mood(g);
    s.play(move, move === 'aim' ? 0.12 : move === 'fire' || move === 'hit' ? 0.06 : 0.22, speed);
    s.update(dt);
    this.yaw = damp(this.yaw ?? -0.8, this.pull > 0.03 ? -0.3 : -0.8, 6, dt); // a little toward us
    s.root.rotation.y = this.yaw;
    this._won(dt, f);
    // what it watches: the nut in the air, else the other side; sometimes us
    const live = g.projectiles.find((P) => !P.dead), o = g.players.find((w) => w !== p);
    let gx, gy;
    if (aiming && this.pull > 0.05) { gx = Math.cos(g.aim.angle) * f; gy = Math.sin(g.aim.angle); s.look(gx * 4, gy * 4, 0.6, dt); }
    else if (live) { const w = live.body.getPosition(); s.look((w.x - q.x) * f, w.y - q.y - 1, 1.2, dt); }
    else if (o && !g.over && Math.sin(g.time * 0.7 + p.id * 2) > -0.35) { const w = o.body.getPosition(); s.look((w.x - q.x) * f, w.y - q.y, 3, dt); }
    else s.look(3, 1.2, 5, dt);
    s.finish(this.folk.eye, this.pull > 0.03 ? 0.6 : 1);
    this._sling(aiming, f, q, dt);
  }

  // The winner's turn on the stage, two seconds round and round, each captain in their own way:
  // 토리 leaps with a whole spin and lands fists up, 밤보 takes a slow backflip and flexes, 다트 bounces
  // like a ball, then salutes.
  _won(dt, f) {
    const g = this.folk.g, p = this.p, s = this.s, F = g.finale;
    const won = !p.dead && !g.opts.demo && (F ? F.winner === p && F.t >= 1.9 : g.over && g.winner === p);
    if (p.dead) return;
    if (!won) { if (this.winT) { this.winT = 0; s.root.position.set(-0.1, -0.1, 0); s.root.rotation.z = 0; } return; }
    this.winT = (this.winT || 0) + dt;
    const t = this.winT % 2.1, who = s.who, hop = (a, b, h) => { const u = (t - a) / (b - a); return u > 0 && u < 1 ? 4 * h * u * (1 - u) : 0; }, turn = (a, b) => { const u = clamp((t - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
    let y = 0, spin = 0, flip = 0, x = 0;
    if (who === 'bambo') { y = hop(0.15, 1.05, 1.5); flip = Math.PI * 2 * turn(0.2, 1); x = 0.12 * Math.sin(this.winT * 9) * (t > 1.1 ? 1 : 0); }
    else if (who === 'dart') { y = hop(0, 0.38, 0.7) + hop(0.38, 0.76, 0.95) + hop(0.76, 1.24, 1.25); spin = Math.PI * 4 * turn(0.76, 1.24); }
    else { y = hop(0.1, 0.8, 1.35) + hop(0.95, 1.35, 0.55) + hop(1.35, 1.75, 0.55); spin = Math.PI * 2 * turn(0.14, 0.76); }
    s.root.position.set(-0.1 + x, -0.1 + y, 0);
    s.root.rotation.y = this.yaw + spin;
    s.root.rotation.z = flip;
    // the cart gives under every landing
    if (this.winY > 0.05 && y <= 0.05) this.squash = 0.8;
    this.winY = y;
  }

  // Knocked out: over the back of the cart in one somersault, down on the grass, seeing stars; the hat
  // goes its own way and the cart tips up.
  _thrown(dt, q, f) {
    const p = this.p, g = this.folk.g, s = this.s.root;
    this.dizzy = null;
    if (!p.dead || p.fell) { this.koT = 0; return; }
    const T = g.freezeT > 0 ? 0 : dt * (g.timeScale < 0.9 ? 0.75 : 1), first = !this.koT;
    this.koT = (this.koT || 0) + Math.max(T, 1e-4);
    const back = -(g.finale ? g.finale.dir : -f) * f, u = clamp(this.koT / 0.85, 0, 1); // which way, in the cart's own frame
    const X = -0.1 - back * 1.75 * u, wx = q.x + X * f, gy = g.terrain.surfaceY(wx, q.y + 1.2);
    const foot = gy > 0 ? clamp(gy - q.y, -1.9, 0.6) : -0.75;
    s.position.set(X, -0.1 + (foot + 0.1) * u + 4 * 1.55 * u * (1 - u), 0.75 * u);
    s.rotation.z = back * Math.PI * 2 * (1 - (1 - u) * (1 - u));
    const land = clamp((this.koT - 0.85) / 0.25, 0, 1);
    if (land > 0 && land < 1) s.scale.set(0.95 * (1 + 0.16 * Math.sin(land * Math.PI)), 0.95 * (1 - 0.22 * Math.sin(land * Math.PI)), 0.95); else s.scale.setScalar(0.95);
    if (u >= 1 && !this.thud) { this.thud = true; g.fx.burst(wx, q.y + foot, 'dust', 9, { speed: 3, z: p.z + 0.75 }); g._sfx('thud', { vol: 0.8 }); }
    const c = 1 - Math.exp(-this.koT * 7);
    this.cart.rotation.z = -back * c * (0.5 + 0.12 * Math.sin(this.koT * 9) * Math.exp(-this.koT * 3));
    this.cart.position.set(back * 0.1 * c, 0.12 * c, 0);
    if (first) {
      const h = (this.flyHat = new THREE.Mesh(this.s.hat.geometry, this.s.hat.material));
      this.s.hat.updateWorldMatrix(true, false);
      this.s.hat.matrixWorld.decompose(h.position, h.quaternion, h.scale);
      h.castShadow = true;
      h.userData.v = V(back * f * -2.4, 6.5, 0.45);
      this.folk.scene.add(h);
      this.s.hat.visible = this.s.band.visible = false;
    }
    const h = this.flyHat, v = h.userData.v;
    if (!h.userData.down) {
      v.y -= 13 * T;
      h.position.addScaledVector(v, T);
      h.rotateX(T * 7);
      h.rotateZ(T * 5);
      const y = g.terrain.surfaceY(h.position.x, q.y + 2);
      if (v.y < 0 && y > 0 && h.position.y < y + 0.12) { h.position.y = y + 0.1; if (v.y < -3) { v.y *= -0.35; v.x *= 0.5; v.z *= 0.4; } else h.userData.down = true; }
    }
    if (u >= 1) this.dizzy = [wx, q.y + foot + 1.75, p.z + 0.75];
  }

  // bands from the two prongs to the pouch, stretched back beside the cheek as you pull
  _sling(aiming, f, q, dt) {
    const g = this.folk.g, p = this.p, s = this.s;
    this.root.updateMatrixWorld(true);
    const rest = { x: q.x + f * 0.78 * Math.cos(this.turn), y: q.y + 1.02 + this.ride, z: p.z - f * 0.78 * Math.sin(this.turn) };
    const tw = this.twang * Math.sin(g.time * 55) * 0.28;
    let x = rest.x + f * tw, y = rest.y, z = 0; // (z: off the captain's own line)
    if (aiming) {
      const d = this.pull * MAX_PULL * 0.62;
      x = rest.x - Math.cos(g.aim.angle) * d;
      y = rest.y - Math.sin(g.aim.angle) * d;
      z = smooth(this.pull, 0.05, 0.6) * 0.56;
    }
    this.px = this.px == null || !aiming ? x : damp(this.px, x, 30, dt);
    this.py = this.py == null || !aiming ? y : damp(this.py, y, 30, dt);
    this.pz = damp(this.pz || 0, z, 20, dt);
    const P = this.folk.tmp.set(this.px, this.py, rest.z + this.pz);
    const back = V(this.px - rest.x, this.py - rest.y, this.pz);
    if (back.length() < 0.05) back.set(-f, 0, 0);
    back.normalize();
    this.pouch.position.copy(P).addScaledVector(back, 0.12);
    this.pouch.quaternion.setFromUnitVectors(A.set(0, 0, 1), back);
    for (let i = 0; i < 2; i++) {
      const tip = this.sling.localToWorld(V(0.78, 1.1, i ? 0.36 : -0.36));
      const side = V().crossVectors(back, A.set(0, 1, 0));
      if (side.length() < 0.1) side.set(0, 0, 1);
      side.normalize().multiplyScalar(side.z > 0 === !!i ? 0.24 : -0.24);
      const end = V().copy(P).add(side);
      const b = this.bands[i], L = tip.distanceTo(end);
      b.position.copy(tip).add(end).multiplyScalar(0.5);
      b.quaternion.setFromUnitVectors(A.set(0, 1, 0), end.sub(tip).normalize());
      const th = clamp(1.25 - L * 0.3, 0.55, 1.2);
      b.scale.set(th, L, th);
    }
    // the nut waiting in it
    const show = p === g.players[g.turn] && !p.dead && ['aim', 'ai-think', 'ai-move', 'ai-aim', 'intro', 'remote'].includes(g.state);
    if (show) {
      const type = 'nut_' + p.sel;
      if (!this.nut || this.nutType !== type) {
        if (this.nut) this.folk.scene.remove(this.nut);
        this.nut = new THREE.Mesh(lib.geo[type] || lib.geo.nut_acorn, lib.mat.nuts);
        this.nut.castShadow = true;
        this.nutType = type;
        this.folk.scene.add(this.nut);
      }
      this.nut.visible = true;
      this.nut.position.copy(P).addScaledVector(back, -0.08);
      const an = aiming ? Math.atan2(Math.sin(g.aim.angle), Math.cos(g.aim.angle) * f) : Math.sin(g.time * 2) * 0.06;
      this.nut.scale.set(f, 1, 1);
      this.nut.rotation.set(0, 0, an * f);
    } else if (this.nut) this.nut.visible = false;
    // hands: one draws the pouch, the other braces the fork
    const w = smooth(this.pull, 0.04, 0.2);
    const near = 'R', far = 'L'; // (mirrored with the body, so the near hand is always the camera's side)
    s.reach(near, B.copy(this.pouch.position).add(V(0, -0.05, 0.12)), w);
    s.reach(far, this.sling.localToWorld(V(0.76, 0.42, -0.1)), w * 0.9);
  }

  dispose() {
    this.folk.scene.remove(this.root, this.pouch, ...this.bands);
    if (this.flyHat) this.folk.scene.remove(this.flyHat);
    if (this.nut) this.folk.scene.remove(this.nut);
    this.s.mixer.stopAllAction();
  }
}

// ---------------------------------------------------------------- the 깡단 pair
const POSE = { idle: 'idle', nibble: 'idle', cheer: 'cheer', shout: 'fire', push: 'run', tumble: 'hit', salute: 'salute', scared: 'scared', cling: 'scared', dance: 'cheer', cry: 'sad', flex: 'flex', sit: 'sit', peek: 'idle' };

class Mate {
  constructor(m, folk) {
    this.m = m;
    this.folk = folk;
    const who = lib.folk[m.p.look?.who] ? m.p.look.who : TEAM_WHO[m.p.team ? 1 : 0];
    this.s = new Squirrel(who, m.p.team ? 1 : 0, 'acorn');
    this.root = new THREE.Group();
    this.root.add(this.s.root);
    this.size = m.slot === 'hat' ? 0.34 : 0.46;
    this.flip = m.p.facing || 1;
    folk.scene.add(this.root);
  }

  sync(dt, cap) {
    const m = this.m, p = m.p, s = this.s, g = this.folk.g;
    const gone = (p.fell && p.dead) || !isFinite(m.x);
    this.root.visible = !gone;
    if (gone) return;
    const f = p.facing < 0 ? -1 : 1;
    this.flip = damp(this.flip, f, 14, dt);
    const k = Math.abs(this.flip) < 0.15 ? 0.15 * f : this.flip;
    const riding = m.slot === 'hat';
    if (riding && m.pose !== 'tumble' && !p.dead) {
      // sits on whatever the captain's head is doing
      cap.s.hat.updateWorldMatrix(true, false);
      A.set(0, 0, 0);
      const h = cap.s.hat.geometry.boundingBox.max.y;
      A.set(-0.02, Math.min(0.5, h * 0.62), 0).applyMatrix4(cap.s.hat.matrixWorld);
      this.root.position.copy(A);
      cap.s.hat.getWorldQuaternion(Q);
      this.root.rotation.z = cap.tilt.rotation.z * 0.7;
    } else {
      const z = p.z + (riding ? (p.dead ? 0.7 : 0.1) : m.pose === 'push' || m.cling ? 0 : p.z > 0.8 ? -0.55 : 0.55); // beside its cart, never in the way
      this.z = damp(this.z ?? z, z, 9, dt);
      this.root.position.set(m.x + m.ox, -(m.y + m.oy) + (m.cling ? -0.35 : 0), this.z);
      this.root.rotation.z = m.pose === 'tumble' ? -m.t * 11 * f : 0;
      if (m.pose === 'tumble') this.root.position.y += 0.3;
    }
    this.root.scale.set(this.size * k, this.size, this.size);
    const clip = m.pose === 'push' && !p.moving ? 'idle' : POSE[m.pose] || 'idle';
    s.play(clip, 0.14, clip === 'run' ? 1.6 : 1 + 0.15 * m.variant);
    s.update(dt * (1 + m.variant * 0.1));
    s.root.rotation.y = damp(s.root.rotation.y, m.pose === 'push' ? 0 : -0.75, 6, dt);
    const live = g.projectiles.find((P) => !P.dead);
    if (live) { const w = live.body.getPosition(); s.look((w.x - this.root.position.x) * f, w.y - this.root.position.y, 1.5, dt); }
    else if (m.pose === 'peek') s.look(1, -1.2, 0.5, dt);
    else s.look(3, 0.8 + Math.sin(g.time * 0.6 + m.variant * 3), 3 * Math.sin(g.time * 0.43 + m.variant), dt);
    s.finish(this.folk.eye);
  }

  dispose() { this.folk.scene.remove(this.root); this.s.mixer.stopAllAction(); }
}

// The ground giving way under a captain, seen from any side: a star of cracks in the turf that
// spreads and starts to glow as the crust gets thinner.
function crackPicture(hot) {
  const N = 256, cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const x = cv.getContext('2d');
  let s = 7;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  x.translate(N / 2, N / 2);
  x.lineCap = 'round';
  const line = (a, d0, len, w) => {
    let px = Math.cos(a) * d0, py = Math.sin(a) * d0;
    const pts = [[px, py]];
    for (let i = 0; i < 5; i++) { a += (r() - 0.5) * 0.9; px += (Math.cos(a) * len) / 5; py += (Math.sin(a) * len) / 5; pts.push([px, py]); if (len > 60 && r() < 0.5) line(a + (r() < 0.5 ? 0.9 : -0.9), Math.hypot(px, py), len * 0.4, w * 0.6); }
    for (const [ww, col] of hot ? [[w * 1.9, '#2a0d06'], [w * 0.8, '#ff6a1f'], [w * 0.35, '#ffe08a']] : [[w * 1.5, 'rgba(120,80,50,0.7)'], [w, '#25110a']]) {
      x.strokeStyle = col;
      x.lineWidth = ww;
      x.beginPath();
      pts.forEach(([u, v], i) => (i ? x.lineTo(u, v) : x.moveTo(u, v)));
      x.stroke();
    }
  };
  const n = hot ? 11 : 7;
  for (let i = 0; i < n; i++) line((i / n) * Math.PI * 2 + r() * 0.3, 6, hot ? 112 : 84, hot ? 9 : 7);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

class Cracks {
  constructor(p, folk) {
    this.p = p;
    this.folk = folk;
    this.mats = [0, 1].map((hot) => (lib.mat['crackle' + hot] ||= new THREE.MeshBasicMaterial({ map: crackPicture(!!hot), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 })));
    this.m = new THREE.Mesh((lib.geo.crackle ||= new THREE.PlaneGeometry(5.2, 5.2).rotateX(-Math.PI / 2)), this.mats[0]);
    this.m.renderOrder = 3;
    this.m.visible = false;
    this.k = 0;
    folk.scene.add(this.m);
  }

  sync(dt, lean, f) {
    const p = this.p, g = this.folk.g, q = p.body.getPosition();
    const st = p.dead || p.falling || p.padFlight || !(p.support > 0) ? 0 : p.support < CRUMBLE ? 2 : p.support < THIN_GROUND ? 1 : 0;
    this.k = damp(this.k, st ? 1 : 0, 6, dt);
    this.m.visible = this.k > 0.05;
    if (!this.m.visible) return;
    if (st) this.st = st;
    const hot = this.st === 2;
    this.m.material = this.mats[hot ? 1 : 0];
    if (hot) this.m.material.opacity = 0.85 + 0.15 * Math.sin(g.time * 8);
    this.m.position.set(q.x, q.y - CART_R + 0.06 + g.gadgets.ride(q.x), p.z);
    this.m.rotation.z = lean;
    this.m.scale.setScalar(this.k * (hot ? 1 : 0.8));
    if (hot && Math.random() < dt * 5) g.fx.burst(q.x + (Math.random() - 0.5) * 2.4, q.y - CART_R + 0.1, 'dust', 1, { speed: 1, z: p.z + (Math.random() - 0.5) * 2 });
  }

  dispose() { this.folk.scene.remove(this.m); }
}

export class Folk {
  constructor(game, scene) {
    this.g = game;
    this.scene = scene;
    this.tmp = V();
    this.bandGeo = new THREE.CylinderGeometry(0.036, 0.036, 1, 7, 1);
    // the pouch: a cupped oval of leather opening toward the fork (-Z of its own axes)
    this.pouchGeo = new THREE.SphereGeometry(0.34, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.42);
    this.pouchGeo.rotateX(Math.PI / 2);
    this.pouchGeo.scale(1.0, 0.62, 0.8);
    this.pouchGeo.translate(0, 0, -0.14);
    this.caps = game.players.map((p) => new Captain(p, this));
    this.cracks = game.players.map((p) => new Cracks(p, this));
    this.mates = [];
    this._crew();
  }

  _crew() {
    const c = this.g.crew;
    if (c && c.squad) for (const pair of c.squad) for (const m of pair) this.mates.push(new Mate(m, this));
  }

  sync(dt, camera) {
    this.eye = camera.position;
    this.g.players.forEach((p, i) => {
      // a friend's look can arrive after the match has started
      const who = lib.folk[p.look?.who] ? p.look.who : TEAM_WHO[p.team ? 1 : 0];
      if (this.caps[i].key !== who + p.look?.hat + p.look?.cart) { this.caps[i].dispose(); this.caps[i] = new Captain(p, this); }
      this.caps[i].sync(dt);
      this.cracks[i].sync(dt, this.caps[i].lean, p.facing < 0 ? -1 : 1);
    });
    for (const m of this.mates) m.sync(dt, this.caps[m.m.p.id]);
  }

  dispose() {
    for (const c of [...this.caps, ...this.cracks, ...this.mates]) c.dispose();
    this.bandGeo.dispose();
    this.pouchGeo.dispose();
  }
}
