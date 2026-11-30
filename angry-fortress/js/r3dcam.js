// 3D camera (trial): everything in 3D, seen by a roaming camera like a third-person game. The match
// itself is still the 2D one (physics, turns, CPU, online play all unchanged): shots fly in the play
// plane (z = 0), and the camera swings around that plane to frame them.
//   aiming    over the shooter's shoulder, looking down the lane at the other island
//   in flight following the nut
//   landing   a close look at where it hit
//   otherwise a high three-quarter view of the whole map
// Captains, carts, nuts and home trees are built from simple shapes (no model files), toon-lit
// with ink outlines, so they wear their colours and cast real shadows.
import { Render3D, THREE } from './r3d.js';
import { WORLD } from './terrain.js';
import { GRAV, VMAX } from './config.js';

const FUR = {
  tori: { fur: '#d0602c', cream: '#f7dcae', ear: '#f4c69a', tip: '#f5d6a4' },
  dart: { fur: '#f0b23a', cream: '#f9e6b8', ear: '#eea27a', tip: '#f8e2b0' },
  bambo: { fur: '#73829a', cream: '#f5e8ce', ear: '#eca383', tip: '#cdcbc6' },
};
const TEAM_COL = ['#f0572f', '#2f9be8'];
const TEAM_WHO = ['tori', 'bambo'];
const NUT = {
  acorn: ['#c8843c', '#6e4420'], pinenut: ['#e0c08e', '#9a7040'], peanut: ['#d8b07a', '#b08850'],
  burr: ['#6c9a3a', '#4a6e24'], walnut: ['#9a6a3a', '#6e4826'], kernel: ['#ecc878', '#b08850'],
};
const SEASON_CROWN = { spring: '#f3a6c6', summer: '#6cb84e', autumn: '#ef8a3a', winter: '#e8f0f6' };
const AIMING = new Set(['aim', 'ai-aim', 'ai-think', 'ai-move', 'remote', 'event']);

const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));

export class Render3DCam extends Render3D {
  constructor(game) {
    super(game, true);
    this.camera.fov = 48;
    this.outline = new THREE.MeshBasicMaterial({ color: this.col.ink, side: THREE.BackSide });
    this.captains = new Map();
    this.nuts = new Map();
    this.puffs = [];
    this.homes = game.forest.homes.map((h) => this._homeMesh(h));
    this._cloudSea();
    this._aimDots();
    this.eye = null; // smoothed camera position and target
    this.look = null;
    this.prevT = performance.now();
  }

  // a part with an ink outline: the same shape, a little bigger, drawn inside out
  part(geo, color, x = 0, y = 0, z = 0, ink = 1.07) {
    const m = new THREE.Mesh(geo, typeof color === 'string' || typeof color === 'number' ? this.mat(color) : color);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    if (ink) {
      const o = new THREE.Mesh(geo, this.outline);
      o.scale.setScalar(ink);
      m.add(o);
    }
    return m;
  }

  // ------------------------------------------------------------------ the world below the islands
  _cloudSea() {
    const y = WORLD.SEA - 1.2;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(500, 300), this.mat(this.g.theme.abyss?.shade || '#dcecf7'));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(WORLD.W / 2, y - 0.6, -40);
    floor.receiveShadow = true;
    this.scene.add(floor);
    let s = 11;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const n = 180, puffs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), this.mat(this.g.theme.abyss?.cloud || '#ffffff'), n);
    const o = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const r = 2 + rnd() * 4.5;
      o.position.set(-70 + rnd() * (WORLD.W + 140), y + rnd() * 1.2 - r * 0.35, -90 + rnd() * 115);
      o.scale.set(r * 1.4, r * 0.75, r);
      o.updateMatrix();
      puffs.setMatrixAt(i, o.matrix);
    }
    puffs.receiveShadow = true;
    this.scene.add(puffs);
  }

  // ------------------------------------------------------------------ captains
  _captainMesh(p) {
    const who = FUR[p.look?.who] ? p.look.who : TEAM_WHO[p.team ? 1 : 0];
    const F = FUR[who], team = TEAM_COL[p.team ? 1 : 0];
    const root = new THREE.Group(); // at the body centre (cart axle height), facing +x
    // the cart
    const wood = this.mat('#b07a42'), dark = this.mat('#6b4425');
    root.add(this.part(new THREE.BoxGeometry(1.55, 0.62, 1.05), wood, 0, -0.12, 0, 1.04));
    root.add(this.part(new THREE.BoxGeometry(1.65, 0.12, 1.12), dark, 0, 0.2, 0, 1.04));
    for (const [wx, wz] of [[-0.5, 0.55], [0.5, 0.55], [-0.5, -0.55], [0.5, -0.55]]) {
      const w = this.part(new THREE.CylinderGeometry(0.3, 0.3, 0.12, 14), dark, wx, -0.45, wz, 1.08);
      w.rotation.x = Math.PI / 2;
      root.add(w);
    }
    // the squirrel, sitting in it
    const body = new THREE.Group();
    body.position.y = 0.2;
    root.add(body);
    root.userData.body = body;
    const fur = this.mat(F.fur), cream = this.mat(F.cream);
    const trunk = this.part(new THREE.SphereGeometry(0.5, 20, 14), fur, 0, 0.35, 0);
    trunk.scale.set(1, 1.05, 0.95);
    body.add(trunk);
    body.add(this.part(new THREE.SphereGeometry(0.34, 16, 12), cream, 0.24, 0.32, 0, 0));
    const head = new THREE.Group();
    head.position.set(0.12, 1.05, 0);
    body.add(head);
    root.userData.head = head;
    head.add(this.part(new THREE.SphereGeometry(0.52, 22, 16), fur));
    const muzzle = this.part(new THREE.SphereGeometry(0.3, 16, 12), cream, 0.3, -0.12, 0, 0);
    muzzle.scale.set(0.85, 0.75, 1.25);
    head.add(muzzle);
    head.add(this.part(new THREE.SphereGeometry(0.075, 10, 8), '#3a1a10', 0.56, -0.04, 0, 0));
    for (const z of [0.19, -0.19]) {
      head.add(this.part(new THREE.SphereGeometry(0.18, 16, 12), '#ffffff', 0.36, 0.06, z * 1.12, 1.1));
      head.add(this.part(new THREE.SphereGeometry(0.095, 12, 10), '#1a0c06', 0.5, 0.06, z * 1.16, 0));
      head.add(this.part(new THREE.SphereGeometry(0.03, 6, 5), '#ffffff', 0.58, 0.1, z * 1.1, 0));
      const brow = this.part(new THREE.BoxGeometry(0.07, 0.06, 0.24), '#2a1206', 0.44, 0.28, z * 1.1, 0);
      brow.rotation.x = z > 0 ? -0.4 : 0.4;
      head.add(brow);
      const ear = this.part(new THREE.ConeGeometry(0.17, 0.4, 10), fur, -0.08, 0.66, z * 1.5);
      ear.rotation.x = z > 0 ? -0.5 : 0.5;
      head.add(ear);
    }
    // headband in the team colour and the acorn-cap helmet
    const band = this.part(new THREE.TorusGeometry(0.5, 0.06, 8, 28), team, 0, 0.12, 0, 0);
    band.rotation.x = Math.PI / 2;
    head.add(band);
    const cap = this.part(new THREE.SphereGeometry(0.53, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), '#8a5a2e', 0, 0.12, 0);
    head.add(cap);
    head.add(this.part(new THREE.CylinderGeometry(0.04, 0.05, 0.16, 6), '#5a3416', 0, 0.7, 0, 0));
    // the big tail curling up behind
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.35, 0.15, 0), new THREE.Vector3(-0.95, 0.5, 0), new THREE.Vector3(-1.15, 1.2, 0),
      new THREE.Vector3(-0.85, 1.85, 0), new THREE.Vector3(-0.4, 1.95, 0),
    ]);
    const tail = new THREE.Group();
    tail.add(this.part(new THREE.TubeGeometry(curve, 24, 0.3, 12, false), fur, 0, 0, 0, 0));
    tail.add(this.part(new THREE.SphereGeometry(0.3, 14, 10), this.mat(F.tip), -0.4, 1.95, 0, 0));
    body.add(tail);
    root.userData.tail = tail;
    // slingshot in hand
    const fork = new THREE.Group();
    fork.position.set(0.62, 0.35, 0.25);
    const stick = (h, x, y, rz) => {
      const c = this.part(new THREE.CylinderGeometry(0.05, 0.06, h, 8), '#7a4a22', x, y, 0, 0);
      c.rotation.z = rz;
      fork.add(c);
    };
    stick(0.55, 0, 0, 0);
    stick(0.4, -0.1, 0.42, 0.35);
    stick(0.4, 0.1, 0.42, -0.35);
    body.add(fork);
    root.traverse((o) => { if (o.isMesh && o.material !== this.outline) o.castShadow = true; });
    this.scene.add(root);
    return root;
  }

  _syncCaptains(dt) {
    const g = this.g, t = g.time;
    for (const p of g.players) {
      let m = this.captains.get(p);
      if (!m) this.captains.set(p, (m = this._captainMesh(p)));
      m.visible = !p.dead;
      if (p.dead) continue;
      const q = p.body.getPosition();
      m.position.set(q.x, q.y, 0);
      // face the way it shoots, turned a little toward the camera side
      const want = p.facing > 0 ? -0.45 : Math.PI + 0.45;
      m.rotation.y = damp(m.rotation.y, want, 8, dt);
      const aiming = g.aim && g.players[g.turn] === p ? g.aim.power : 0;
      const ud = m.userData;
      ud.body.position.y = 0.2 + Math.sin(t * 3 + p.id) * 0.03;
      ud.body.rotation.z = -aiming * 0.35; // leans back as it pulls
      ud.tail.rotation.z = Math.sin(t * 2.2 + p.id * 2) * 0.08;
      ud.head.rotation.z = aiming * 0.25;
    }
  }

  // ------------------------------------------------------------------ home trees
  _homeMesh(h) {
    const g = new THREE.Group();
    g.position.set(h.x, h.y, 0);
    const bark = this.mat('#7a5232');
    const trunk = this.part(new THREE.CylinderGeometry(0.75, 1.0, 5.4, 12), bark, 0, 2.7, 0, 1.04);
    g.add(trunk);
    g.add(this.part(new THREE.BoxGeometry(0.85, 1.25, 0.2), '#5a3618', 0, 0.62, 0.86, 1.06));
    const win = new THREE.Mesh(new THREE.CircleGeometry(0.32, 20), new THREE.MeshBasicMaterial({ color: '#ffd76a' }));
    win.position.set(0, 3.1, 0.9);
    g.add(win);
    const season = this.g.theme.season;
    if (h.team) {
      const pine = this.mat('#3f7d4e', { flatShading: true }), snow = this.mat('#f2f7fb', { flatShading: true });
      for (let k = 0; k < 4; k++) {
        const cone = this.part(new THREE.ConeGeometry(2.6 - k * 0.5, 2.2, 9), k === 3 && season === 'winter' ? snow : pine, 0, 5.2 + k * 1.25, 0, 1.03);
        g.add(cone);
      }
    } else {
      const leaf = this.mat(SEASON_CROWN[season] || SEASON_CROWN.summer, { flatShading: true });
      let s = h.seed || 3;
      const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2;
        g.add(this.part(new THREE.IcosahedronGeometry(1.25 + rnd() * 0.5, 1), leaf, Math.cos(a) * 1.5, 6.3 + Math.sin(a) * 0.9, (rnd() - 0.5) * 2, 1.04));
      }
      g.add(this.part(new THREE.IcosahedronGeometry(1.8, 1), leaf, 0, 7.1, 0, 1.04));
    }
    g.traverse((o) => { if (o.isMesh && o.material !== this.outline) o.castShadow = o.receiveShadow = true; });
    this.scene.add(g);
    return g;
  }

  // ------------------------------------------------------------------ nuts
  _nutMesh(type) {
    const [c1, c2] = NUT[type] || NUT.acorn;
    const g = new THREE.Group();
    const r = type === 'kernel' ? 0.2 : 0.38;
    const body = this.part(new THREE.SphereGeometry(r, 18, 14), c1);
    body.scale.set(1.1, type === 'pinenut' ? 0.75 : 0.95, 0.95);
    g.add(body);
    if (type === 'burr') {
      for (let k = 0; k < 14; k++) {
        const sp = this.part(new THREE.ConeGeometry(0.07, 0.3, 5), c2, 0, 0, 0, 0);
        const d = new THREE.Vector3(Math.sin(k * 2.4) * Math.cos(k), Math.cos(k * 2.4), Math.sin(k * 2.4) * Math.sin(k)).normalize();
        sp.position.copy(d.clone().multiplyScalar(r + 0.08));
        sp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
        g.add(sp);
      }
    } else if (type !== 'kernel') {
      const cap = this.part(new THREE.SphereGeometry(r * 1.05, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), c2, -r * 0.35, 0, 0);
      cap.rotation.z = Math.PI / 2;
      g.add(cap);
    }
    if (type !== 'kernel') for (const z of [0.12, -0.12]) {
      g.add(this.part(new THREE.SphereGeometry(0.085, 10, 8), '#ffffff', r * 0.75, 0.08, z, 0));
      g.add(this.part(new THREE.SphereGeometry(0.045, 8, 6), '#1a0c06', r * 0.86, 0.08, z, 0));
    }
    g.traverse((o) => { if (o.isMesh && o.material !== this.outline) o.castShadow = true; });
    this.scene.add(g);
    return g;
  }

  _syncNuts() {
    const seen = new Set();
    for (const P of this.g.projectiles) {
      if (P.dead) continue;
      seen.add(P);
      let m = this.nuts.get(P);
      if (!m) this.nuts.set(P, (m = this._nutMesh(P.kind === 'kernel' ? 'kernel' : P.type)));
      const q = P.body.getPosition(), v = P.body.getLinearVelocity();
      m.position.set(q.x, q.y, 0);
      m.rotation.z = P.firstHit ? P.body.getAngle() : Math.atan2(v.y, v.x);
      m.userData.last = [q.x, q.y];
    }
    for (const [P, m] of this.nuts) {
      if (seen.has(P)) continue;
      const [x, y] = m.userData.last || [0, 0];
      this._puff(x, y);
      this._drop(this.nuts, P, m);
      this.lastHit = { x, y, t: performance.now() };
    }
  }

  // ------------------------------------------------------------------ a puff where a nut lands
  _puff(x, y) {
    const grp = new THREE.Group();
    grp.position.set(x, y, 0);
    const mats = [this.mat('#ffffff', { transparent: true }), this.mat('#ffd27a', { transparent: true }), this.mat('#d8c8b8', { transparent: true })];
    for (let k = 0; k < 9; k++) {
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5 + (k % 3) * 0.2, 1), mats[k % 3]);
      const a = (k / 9) * Math.PI * 2;
      b.userData.v = new THREE.Vector3(Math.cos(a) * 2.6, 1.5 + (k % 4) * 0.9, Math.sin(a) * 2.2);
      grp.add(b);
    }
    grp.userData = { age: 0, mats };
    this.scene.add(grp);
    this.puffs.push(grp);
  }

  _syncPuffs(dt) {
    for (const p of this.puffs) {
      p.userData.age += dt;
      const a = p.userData.age;
      for (const b of p.children) {
        b.position.addScaledVector(b.userData.v, dt);
        b.userData.v.multiplyScalar(Math.exp(-3 * dt));
        b.scale.setScalar(1 + a * 2.2);
      }
      for (const m of p.userData.mats) m.opacity = Math.max(0, 1 - a / 0.8);
    }
    for (const p of this.puffs.filter((q) => q.userData.age > 0.8)) {
      this.scene.remove(p);
      for (const b of p.children) b.geometry.dispose();
      for (const m of p.userData.mats) m.dispose();
    }
    this.puffs = this.puffs.filter((q) => q.userData.age <= 0.8);
  }

  // ------------------------------------------------------------------ aim guide
  _aimDots() {
    this.dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9 }), 24);
    this.dots.count = 0;
    this.dots.frustumCulled = false;
    this.scene.add(this.dots);
  }

  _syncAim() {
    const g = this.g, a = g.aim;
    this.dots.count = 0;
    if (!a || a.ai || a.power < 0.1 || g.opts.guide === false || !AIMING.has(g.state)) return;
    const p = g.players[g.turn], rest = g.restPos(p);
    const v = a.power * VMAX;
    let x = rest.x, y = rest.y, vx = Math.cos(a.angle) * v, vy = Math.sin(a.angle) * v;
    const o = new THREE.Object3D(), h = 1 / 60;
    let n = 0;
    for (let i = 1; i <= 34 * 3 && n < 24; i++) {
      vy -= GRAV * h;
      x += vx * h;
      y += vy * h;
      if (g.terrain.solid(x, y)) break;
      if (i % 4 === 0) {
        o.position.set(x, y, 0);
        o.scale.setScalar(1 - n / 30);
        o.updateMatrix();
        this.dots.setMatrixAt(n++, o.matrix);
      }
    }
    this.dots.count = n;
    this.dots.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------------ the camera director
  _shot(vw, vh) {
    const g = this.g, p = g.players[g.turn], q = g.players[1 - g.turn];
    const pp = p.body.getPosition();
    const f = p.facing || 1;
    const live = g.projectiles.find((P) => !P.dead && P.kind === 'nut') || g.projectiles.find((P) => !P.dead);
    if (live && (g.state === 'flight' || g.state === 'settle')) {
      const n = live.body.getPosition(), v = live.body.getLinearVelocity();
      const dir = Math.sign(v.x) || f;
      return { eye: [n.x - dir * 7, n.y + 3.2, 9.5], at: [n.x + v.x * 0.25, n.y + v.y * 0.12, 0], rate: 4.5 };
    }
    if ((g.state === 'flight' || g.state === 'settle') && this.lastHit) {
      const h = this.lastHit;
      return { eye: [h.x - 3, h.y + 4.5, 11], at: [h.x, h.y, 0], rate: 3 };
    }
    if (AIMING.has(g.state) && !p.dead) {
      // over the shoulder: behind and a little to the near side, looking down the lane
      const qq = q && !q.dead ? q.body.getPosition() : { x: pp.x + f * 20, y: pp.y };
      const lane = Math.min(Math.abs(qq.x - pp.x), 26);
      return { eye: [pp.x - f * 6, pp.y + 4.6, 12.5], at: [pp.x + f * lane * 0.42, Math.max(pp.y, qq.y) + 0.6, -2], rate: 2.6 };
    }
    // the whole map from high on the near side
    return { eye: [WORLD.W / 2, 25, 44], at: [WORLD.W / 2, 11, 0], rate: 1.6 };
  }

  _frame(vw, vh, shx, shy) {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.prevT) / 1000);
    this.prevT = now;
    this._syncCaptains(dt);
    this._syncNuts();
    this._syncPuffs(dt);
    this._syncAim();
    const s = this._shot(vw, vh);
    if (!this.eye) { this.eye = new THREE.Vector3(...s.eye); this.look = new THREE.Vector3(...s.at); }
    const k = 1 - Math.exp(-s.rate * dt);
    this.eye.lerp(new THREE.Vector3(...s.eye), k);
    this.look.lerp(new THREE.Vector3(...s.at), k);
    const c = this.camera;
    c.aspect = vw / vh;
    c.near = 0.5;
    c.far = 500;
    c.updateProjectionMatrix();
    c.position.copy(this.eye).add(new THREE.Vector3(shx * 0.6, shy * 0.6, 0));
    c.lookAt(this.look);
    c.updateMatrixWorld();
  }

  // floating damage numbers, placed where the 3D view sees them
  drawTexts(ctx, dpr, vw, vh) {
    const fx = this.g.fx, c = this.camera, v = new THREE.Vector3();
    if (!fx || !fx.texts.length) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of fx.texts) {
      v.set(t.x, t.y, 0).project(c);
      if (v.z > 1) continue;
      const d = c.position.distanceTo(new THREE.Vector3(t.x, t.y, 0));
      const ppm = vh / (2 * Math.tan((c.fov * Math.PI) / 360) * d);
      const k = t.life / t.max;
      const pop = t.pop < 1 ? 0.6 + 0.6 * Math.sin(t.pop * Math.PI * 0.75) : 1;
      const px = Math.max(16, t.size * ppm) * pop;
      ctx.globalAlpha = Math.min(1, k * 3);
      ctx.font = `${Math.round(px)}px Jua, "Black Han Sans", system-ui, sans-serif`;
      ctx.lineWidth = Math.max(3, px * 0.16);
      ctx.lineJoin = 'round';
      ctx.strokeStyle = t.stroke;
      const sx = ((v.x + 1) / 2) * vw, sy = ((1 - v.y) / 2) * vh;
      ctx.strokeText(t.str, sx, sy);
      ctx.fillStyle = t.color;
      ctx.fillText(t.str, sx, sy);
    }
    ctx.globalAlpha = 1;
  }

  dispose() {
    for (const [P, m] of this.nuts) this._drop(this.nuts, P, m);
    super.dispose();
  }
}

