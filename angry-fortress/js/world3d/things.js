// Fort blocks, nuts in flight, trees, the two home trees and the forest's props.
import * as THREE from '../../vendor/three.module.min.js';
import * as Art from '../art.js';
import { lib } from './assets.js';
import { col, foliage, damp, clamp, hash } from './style.js';
import { TEAM_COL } from './folk.js';
import { SPOT_INFO } from '../spots.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- blocks
// Each block model is made at one size. To fit another, its ends keep their shape and only the
// middle stretches along the long side; the rest is a plain resize.
const FIT = {};
function fitted(name, w, h, d) {
  const key = `${name}|${w.toFixed(2)}|${h.toFixed(2)}`;
  if (FIT[key]) return FIT[key];
  const src = lib.geo[name], g = src.clone(), bb = src.boundingBox, p = g.attributes.position;
  const sx = bb.max.x - bb.min.x, sy = bb.max.y - bb.min.y, sz = bb.max.z - bb.min.z;
  const cx = (bb.max.x + bb.min.x) / 2, cy = (bb.max.y + bb.min.y) / 2, cz = (bb.max.z + bb.min.z) / 2;
  const ky = h / sy, kz = d / sz;
  const slice = /_long$/.test(name), end = slice ? Math.min(0.45, w * 0.35) : 0, half = sx / 2;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i) - cx;
    if (slice) {
      const a = Math.abs(x), inner = half - end / Math.min(1.4, ky);
      const e = w / 2 - end;
      x = Math.sign(x) * (a > inner ? e + ((a - inner) / (half - inner)) * end : (a / inner) * e);
    } else x *= w / sx;
    p.setXYZ(i, x, (p.getY(i) - cy) * ky, (p.getZ(i) - cz) * kz);
  }
  g.computeBoundingSphere();
  return (FIT[key] = g);
}

function crackTexture() {
  // a web of cracks: borders of random cells, tiling
  const N = 256, c = document.createElement('canvas');
  c.width = c.height = N;
  const x = c.getContext('2d'), im = x.createImageData(N, N), pts = [];
  for (let i = 0; i < 26; i++) pts.push([hash(i, 1) * N, hash(i, 2) * N]);
  for (let v = 0; v < N; v++) for (let u = 0; u < N; u++) {
    let a = 1e9, b = 1e9;
    const uu = u + 7 * Math.sin(v * 0.12 + 1) + 3 * Math.sin(v * 0.4), vv = v + 7 * Math.sin(u * 0.11) + 3 * Math.sin(u * 0.37);
    for (const [px, py] of pts) {
      let dx = Math.abs(uu - px) % N, dy = Math.abs(vv - py) % N;
      dx = Math.min(dx, N - dx); dy = Math.min(dy, N - dy);
      const d = Math.hypot(dx, dy);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    const k = clamp((b - a) / 5, 0, 1) * 255, o = (v * N + u) * 4;
    im.data[o] = im.data[o + 1] = im.data[o + 2] = k;
    im.data[o + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// the blocks' material at four stages of damage (cracks widen and darken)
function blockMat(step, flash) {
  const key = `block${step}${flash ? 'f' : ''}`;
  if (lib.mat[key]) return lib.mat[key];
  const m = lib.mat.blocks.clone();
  if (flash) { m.emissive.set('#ffffff'); m.emissiveIntensity = 0.55; }
  if (step > 0) {
    lib.tex.crack ||= crackTexture();
    m.onBeforeCompile = (s) => {
      s.uniforms.tCrack = { value: lib.tex.crack };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOb; varying vec3 vOn;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vOb = position; vOn = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vOb; varying vec3 vOn; uniform sampler2D tCrack;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec3 cb = abs( vOn ); vec2 cu = cb.z > max( cb.x, cb.y ) ? vOb.xy : cb.y > cb.x ? vOb.xz : vOb.zy;
          float ck = texture2D( tCrack, cu * 0.62 + 0.13 ).r;
          float cw = ${(0.12 + step * 0.17).toFixed(2)};
          float line = 1.0 - smoothstep( cw * 0.4, cw, ck );
          ${step < 3 ? `line *= smoothstep( ${step === 1 ? '0.5' : '0.25'}, ${step === 1 ? '0.62' : '0.4'}, texture2D( tCrack, cu * 0.21 ).r );` : ''}
          diffuseColor.rgb *= 1.0 - 0.86 * line;`);
    };
    m.customProgramCacheKey = () => 'crack' + step;
  }
  return (lib.mat[key] = m);
}

const DEPTH = 0.92;
export class Blocks {
  constructor(game, scene) { this.g = game; this.scene = scene; this.map = new Map(); }

  _make(B) {
    const round = B.shape === 'circle', w = round ? B.r * 2 : B.w, h = round ? B.r * 2 : B.h;
    const long = Math.max(w, h) / Math.min(w, h) > 1.6, up = long && h > w;
    const L = up ? h : w, T = up ? w : h;
    let name = null, d = DEPTH;
    switch (B.mat) {
      case 'wood': name = long ? 'wood_long' : 'wood_box'; break;
      case 'stone': name = round ? 'stone_ball' : long ? 'stone_long' : 'stone_box'; break;
      case 'leaf': name = round ? 'leaf_ball' : long ? 'leaf_long' : 'leaf_box'; break;
      case 'hive': name = 'hive_box'; d = w; break;
      case 'mushroom': name = 'mush_box'; d = w; break;
      case 'crate': name = 'crate_box'; d = w; break;
      default: name = round ? 'log_ball' : 'log_long'; d = round ? DEPTH : clamp(T * 1.35, 0.4, 1.2);
    }
    if (round) d = Math.min(DEPTH, w);
    const grp = new THREE.Group();
    const m = new THREE.Mesh(fitted(name, up ? L : w, up ? T : h, d), blockMat(0));
    if (up) m.rotation.z = Math.PI / 2;
    m.castShadow = m.receiveShadow = true;
    grp.add(m);
    if (B.mat === 'trunk') this._felled(grp, B);
    grp.userData = { m, step: 0 };
    this.scene.add(grp);
    return grp;
  }

  // a felled tree still has its leaves on
  _felled(grp, B) {
    const c = new THREE.Mesh(lib.geo[/pine/.test(B.treeKind) ? 'crown_pine' : 'crown_round'], this.trees.crownMat(B.treeKind));
    const pine = /pine/.test(B.treeKind);
    c.rotation.z = -Math.PI / 2;
    c.position.x = B.w / 2 - (pine ? 2.2 : 0.5);
    c.scale.setScalar(pine ? 0.55 : 0.52);
    c.castShadow = true;
    grp.add(c);
  }

  sync() {
    const seen = new Set();
    for (const B of this.g.blocks) {
      if (B.dead) continue;
      seen.add(B);
      let m = this.map.get(B);
      if (!m) this.map.set(B, (m = this._make(B)));
      const p = B.body.getPosition();
      m.position.set(p.x, p.y + this.g.gadgets.ride(p.x), 0);
      m.rotation.z = B.body.getAngle();
      const hp = clamp(B.hp / B.maxHp, 0, 1), step = hp > 0.85 ? 0 : hp > 0.6 ? 1 : hp > 0.3 ? 2 : 3;
      m.userData.m.material = blockMat(step, (B.flash || 0) > 0.35);
    }
    for (const [B, m] of this.map) if (!seen.has(B)) { this.map.delete(B); this.scene.remove(m); }
  }

  dispose() { for (const [, m] of this.map) this.scene.remove(m); this.map.clear(); }
}

// ---------------------------------------------------------------- nuts in the air
export class Nuts {
  constructor(game, scene) { this.g = game; this.scene = scene; this.map = new Map(); this.gone = []; }

  sync(dt) {
    const g = this.g, seen = new Set();
    this.gone.length = 0;
    for (const P of g.projectiles) {
      if (P.dead) continue;
      seen.add(P);
      let m = this.map.get(P);
      if (!m) {
        m = new THREE.Group();
        const mesh = new THREE.Mesh(lib.geo['nut_' + (P.kind === 'kernel' ? 'kernel' : P.type)] || lib.geo.nut_acorn, lib.mat.nuts);
        mesh.castShadow = true;
        m.add(mesh);
        if (P.kind === 'fallnut' && g.theme.rain) { mesh.geometry = lib.geo.nut_walnut; mesh.material = this._rain(g.theme.rain); }
        const s = P.spec.r / (P.kind === 'kernel' ? 0.22 : 0.38);
        m.userData = { mesh, s, spin: 0, born: g.time, kind: P.kind };
        this.scene.add(m);
        this.map.set(P, m);
      }
      const q = P.body.getPosition(), v = P.body.getLinearVelocity(), u = m.userData, f = v.x < -0.1 ? -1 : 1;
      // over to whichever captain it is about to touch, else along its own line
      let z = P.z || 0;
      if (P.kind === 'fallnut') for (const w of g.players) if (!w.dead) { const a = w.body.getPosition(), k = clamp(2.2 - Math.hypot(a.x - q.x, a.y - q.y) * 0.6, 0, 1); z += (w.z - z) * k; }
      u.z = u.z == null ? z : damp(u.z, z, 14, dt);
      m.position.set(q.x, q.y, u.z);
      u.last = [q.x, q.y, v.x, v.y];
      const sp = Math.hypot(v.x, v.y);
      let st = P.firstHit ? 0 : clamp((sp - 8) / 60, 0, 0.3);
      if (P.dash > 0) st = 0.65;
      if (P.pound) st = 0.4;
      m.scale.setScalar(u.s);
      if (!P.firstHit) {
        m.rotation.z = f > 0 ? Math.atan2(v.y, v.x) : Math.atan2(-v.y, -v.x);
        u.mesh.scale.set(f * (1 + st), 1 - st * 0.35, 1 - st * 0.35);
        u.spin += dt * (P.pound ? 42 : P.dash > 0 ? 18 : 0);
        u.mesh.rotation.x = P.pound || P.dash > 0 ? u.spin : Math.sin((g.time - u.born) * 9) * 0.35; // wobbles in flight, drills when slammed
        if (P.pound) m.rotation.z = f > 0 ? -Math.PI / 2 : Math.PI / 2;
      } else {
        m.rotation.z = P.body.getAngle();
        u.mesh.scale.set(1, 1, 1);
        u.mesh.rotation.x = 0;
      }
      const fuse = P.kind === 'nut' && P.type === 'burr' && P.fuse > 0;
      if (fuse || u.hot) {
        if (!u.hot) { u.hot = lib.mat.nuts.clone(); u.hot.emissive.set('#ff3a10'); u.mesh.material = u.hot; }
        const b = fuse ? Math.abs(Math.sin(g.time * (12 + (1.15 - P.fuse) * 34))) : 0;
        u.hot.emissiveIntensity = b * 1.3;
        if (fuse) m.scale.setScalar(u.s * (1 + b * 0.22));
      }
    }
    for (const [P, m] of this.map) {
      if (seen.has(P)) continue;
      this.map.delete(P);
      this.scene.remove(m);
      this.gone.push({ P, last: m.userData.last });
    }
  }

  // what falls from the sky here: shooting stars, burning rocks, sweets
  _rain(kind) {
    return (lib.mat['rain_' + kind] ||= new THREE.MeshStandardMaterial({ star: { color: '#fff4b0', emissive: '#ffd24d', emissiveIntensity: 1.1 }, lava: { color: '#5a2a1c', emissive: '#ff5a1a', emissiveIntensity: 1.2 }, candy: { color: '#ff7ab8', emissive: '#ff4a9c', emissiveIntensity: 0.35 } }[kind]));
  }

  dispose() { for (const [, m] of this.map) this.scene.remove(m); }
}

// ---------------------------------------------------------------- trees
const KIND = {
  oak: ['broad', '#3f8f32', '#93d94e', 'crown_round'], chestnut: ['broad', '#3a7a26', '#a9cf4a', 'crown_tall'], blossom: ['blossom', '#f08fb6', '#ffeaf2', 'crown_round'],
  maple: ['maple', '#b3341c', '#ff9a3a', 'crown_round'], ginkgo: ['ginkgo', '#d99a10', '#ffe45a', 'crown_tall'], pine: ['pine', '#1f5a3a', '#6fb06a', 'crown_pine'],
  snowpine: ['pine', '#4d7f82', '#f6fbff', 'crown_pine'], snowoak: ['broad', '#8fb0c8', '#ffffff', 'crown_round'],
};
const HOME_LEAF = { spring: ['blossom', '#f290b8', '#fff0f5'], summer: ['broad', '#2c7a28', '#9be04e'], autumn: ['maple', '#c04418', '#ffb04a'], winter: ['broad', '#a4c0d6', '#ffffff'] };

export class Trees {
  constructor(game, scene) {
    this.g = game;
    this.scene = scene;
    this.map = new Map();
    this.mats = {};
    this.homes = game.theme.world ? [] : game.forest.homes.map((h) => this._home(h)); // (worlds.js puts up its own)
  }

  // leaf colours, cooled by moonlight on a night map
  tone(c) { const o = col(c); return this.g.theme.night ? o.lerp(col('#1f5a66'), 0.5).multiplyScalar(0.85) : o; }

  crownMat(kind) {
    const [cell, a, b] = KIND[kind] || KIND.oak, key = 'k' + kind;
    return (this.mats[key] ||= foliage(lib.tex.leaves, cell, this.tone(a), this.tone(b), { sway: 0.07 }));
  }

  _tree(T) {
    const g = new THREE.Group(), [cell, a, b, crown] = KIND[T.kind] || KIND.oak, pine = crown === 'crown_pine';
    const tr = new THREE.Mesh(lib.geo[pine ? 'trunk_pine' : 'trunk_round'], lib.mat.trees);
    const R = T.canopyR;
    if (pine) { const h = T.h + R * 0.75; tr.scale.set(1.1, h / 5.2, 1.1); } else { const h = T.h - R * 0.12; tr.scale.set(R / 2.05, h / 4.6, R / 2.05); }
    tr.castShadow = tr.receiveShadow = true;
    g.add(tr);
    // its own material, so one tree can shiver or fade alone
    const mat = foliage(lib.tex.leaves, cell, this.tone(a), this.tone(b), { sway: 0.07 });
    const c = new THREE.Mesh(lib.geo[crown], mat);
    if (pine) { c.scale.set(R / 1.62, (R * 1.75) / 4.4, R / 1.62); c.position.y = T.h - R * 0.95; } else { const k = R / 2.02; c.scale.set(k, k * (crown === 'crown_tall' ? 0.92 : 0.9), k); c.position.y = T.h + R * 0.06; }
    c.rotation.y = hash(T.seed || 1, 3) * 6;
    c.castShadow = true;
    g.add(c);
    // the branch the beehive hangs from
    if (T.hive) {
      const A = Art.treeAnchors(this.g.forest._artTree(T)).branch, dx = A.x - T.x, y = -A.y - T.ground;
      const br = new THREE.Mesh(lib.geo.branch, lib.mat.trees);
      br.position.set(0, y - 0.1, 0.05);
      br.scale.set(dx / 1.55, 1, 1);
      br.castShadow = true;
      g.add(br);
    }
    const type = { pine: 'nut_pinenut', snowpine: 'nut_pinenut', chestnut: 'nut_burr' }[T.kind] || 'nut_acorn';
    const nuts = [];
    for (let i = 0; i < 6; i++) {
      const n = new THREE.Mesh(lib.geo[type], lib.mat.nuts), an = hash(T.seed || 1, 20 + i) * Math.PI;
      const rr = R * (pine ? 0.8 : 0.86);
      n.position.set(Math.cos(an) * rr, T.h - R * (pine ? 0.55 : 0.42) - 0.25 * hash(i, 5), Math.sin(an) * rr * 0.9);
      n.rotation.z = -Math.PI / 2 + (hash(i, 7) - 0.5) * 0.6;
      n.scale.setScalar(type === 'nut_burr' ? 0.6 : 0.62);
      n.castShadow = true;
      g.add(n);
      nuts.push(n);
    }
    g.position.set(T.x, T.ground - 0.05, -0.85);
    g.userData = { mat, nuts, crown: V(T.x, T.ground + T.h, -0.85), R };
    this.scene.add(g);
    return g;
  }

  _home(h) {
    const g = new THREE.Group(), pine = !!h.team, th = this.g.theme;
    const tr = new THREE.Mesh(lib.geo[pine ? 'home_pine' : 'home_oak'], lib.mat.trees);
    tr.castShadow = tr.receiveShadow = true;
    const f = h.facing < 0 ? -1 : 1;
    tr.scale.x = f;
    g.add(tr);
    const [cell, a, b] = pine ? (th.season === 'winter' ? ['pine', '#4d7f82', '#f6fbff'] : ['pine', '#1c5236', '#62a862']) : HOME_LEAF[th.season] || HOME_LEAF.summer;
    const mat = foliage(lib.tex.leaves, cell, this.tone(a), this.tone(b), { sway: 0.08 });
    const c = new THREE.Mesh(lib.geo[pine ? 'crown_homepine' : 'crown_home'], mat);
    c.position.y = pine ? 4.7 : 7.7;
    c.castShadow = true;
    g.add(c);
    const lad = new THREE.Mesh(lib.geo.ladder, lib.mat.trees);
    lad.position.set(-f * 0.55, 0, pine ? 1.35 : 1.5);
    lad.rotation.set(-0.08, -f * 0.25, 0);
    lad.castShadow = true;
    g.add(lad);
    // the side's flag, flying from a pole over the door
    const pole = new THREE.Mesh(lib.geo.flagpole, lib.mat.props);
    pole.position.set(f * (pine ? 0.7 : 0.9), 4.35, 0.5);
    pole.rotation.z = -f * 0.75;
    g.add(pole);
    const fg = new THREE.PlaneGeometry(1.15, 0.72, 10, 4);
    fg.translate(0.575, 0, 0);
    const fp = fg.attributes.position;
    for (let i = 0; i < fp.count; i++) fp.setY(i, fp.getY(i) * (1 - 0.8 * (fp.getX(i) / 1.15))); // a pennant
    const flag = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ color: TEAM_COL[pine ? 1 : 0], side: THREE.DoubleSide, roughness: 0.8 }));
    flag.position.set(pole.position.x + f * Math.sin(0.75) * 1.5, 4.35 + Math.cos(0.75) * 1.5, 0.5);
    flag.castShadow = true;
    g.add(flag);
    const lamp = new THREE.Mesh(lib.geo.lantern, (lib.mat.lamp ||= Object.assign(lib.mat.props.clone(), { emissive: new THREE.Color('#ffc860'), emissiveMap: lib.mat.props.map, emissiveIntensity: 0.6 })));
    lamp.position.set(f * (pine ? 1.0 : 1.2), 2.15, 1.05);
    g.add(lamp);
    g.position.set(h.x, h.y - 0.12, -2.3);
    this.scene.add(g);
    return { g, mat, flag, base: fp.array.slice(), h, lamp, f, crown: V(h.x, h.y + (pine ? 6.5 : 8), -2.3), R: pine ? 2.6 : 3.4 };
  }

  sync(dt, camera, focus) {
    const g = this.g, seen = new Set(), t = g.time, wind = clamp((g.wind || 0) / 10, -1, 1);
    for (const T of g.forest.trees) {
      if (T.dead) continue;
      seen.add(T);
      let m = this.map.get(T);
      if (!m) this.map.set(T, (m = this._tree(T)));
      const sh = T.shake || 0;
      m.rotation.z = Math.sin(t * 26) * sh * 0.03;
      const u = m.userData;
      u.mat.userData.uShake.value = damp(u.mat.userData.uShake.value, Math.min(1, sh * 1.4), 10, dt);
      u.nuts.forEach((n, i) => { n.visible = i < (T.nuts || 0); n.rotation.x = Math.sin(t * 2 + i) * 0.12 + sh * Math.sin(t * 14 + i) * 0.6; });
      this._fade(u.mat, u.crown, u.R, camera, focus, dt);
    }
    for (const [T, m] of this.map) if (!seen.has(T)) { this.map.delete(T); this.scene.remove(m); m.userData.mat.dispose(); }
    for (const H of this.homes) {
      this._fade(H.mat, H.crown, H.R, camera, focus, dt);
      const p = H.flag.geometry.attributes.position, b = H.base, w = 0.35 + Math.abs(wind);
      const dir = Math.abs(wind) > 0.08 ? Math.sign(wind) : H.f;
      H.dir = damp(H.dir ?? dir, dir, 3, dt);
      H.flag.rotation.y = (1 - H.dir) * Math.PI * 0.5;
      for (let i = 0; i < p.count; i++) {
        const x = b[i * 3], k = x / 1.15;
        p.setZ(i, Math.sin(x * 4.6 - t * (5 + w * 6)) * 0.13 * k * (0.6 + w));
        p.setY(i, b[i * 3 + 1] - (1 - Math.min(1, w)) * 0.35 * k * k + Math.sin(x * 3 - t * 5) * 0.03 * k);
      }
      p.needsUpdate = true;
      H.flag.geometry.computeVertexNormals();
      H.lamp.rotation.z = Math.sin(t * 1.7 + H.h.x) * 0.08 + wind * 0.12;
    }
  }

  // a crown between the eye and what it looks at goes see-through
  _fade(mat, c, R, camera, focus, dt) {
    let want = 1;
    for (const f of focus) {
      const d = V().subVectors(f, camera.position), L = d.length();
      d.divideScalar(L);
      const w = V().subVectors(c, camera.position), s = w.dot(d);
      if (s < 0 || s > L - 0.5) continue;
      if (w.addScaledVector(d, -s).length() < R * 0.95) want = 0.28;
    }
    const u = mat.userData.uFade;
    u.value = damp(u.value, want, 6, dt);
  }

  dispose() {
    for (const [, m] of this.map) { this.scene.remove(m); m.userData.mat.dispose(); }
    for (const H of this.homes) { this.scene.remove(H.g); H.mat.dispose(); H.flag.geometry.dispose(); H.flag.material.dispose(); }
    for (const k in this.mats) this.mats[k].dispose();
  }
}

// ---------------------------------------------------------------- props
export class Props {
  constructor(game, scene) {
    this.g = game;
    this.scene = scene;
    this.map = new Map();
    this.owned = [];
    this._signs();
  }

  _at(key, make) {
    let m = this.map.get(key);
    if (!m) { m = make(); this.scene.add(m); this.map.set(key, m); }
    m.visible = true;
    m.userData.seen = this.tick;
    return m;
  }

  _mesh(name, shadow = true) {
    const m = new THREE.Mesh(lib.geo[name], lib.mat.props);
    m.castShadow = shadow;
    m.receiveShadow = true;
    return m;
  }

  sync(dt) {
    this.tick = (this.tick || 0) + 1;
    const g = this.g, f = g.forest, t = g.time;
    // a place's signboard comes up only near the captain whose turn it is: fewer things to read
    const who = g.players?.[g.turn], wx = who?.body ? who.body.getPosition().x : 0;
    for (const s of this.signs || []) {
      const near = s.on !== false && Math.abs(s.sx - wx) < 13 ? 1 : 0;
      s.k = s.k == null ? near : s.k + (near - s.k) * Math.min(1, dt * 7);
      s.grp.visible = s.k > 0.03;
      s.grp.scale.setScalar(0.95 * s.k);
    }
    for (const b of f.bumpers) {
      const m = this._at(b, () => { const x = this._mesh('bumper'); return x; });
      const k = clamp(b.flash || 0, 0, 1), s = Math.sin(k * Math.PI * 2.5) * 0.2 * k;
      m.position.set(b.x, b.ground - 0.06, 0);
      m.scale.set(1 + s, 1 - s * 1.3, 1 + s);
    }
    for (const s of f.stumps) this._at(s, () => { const m = this._mesh('stump'); m.scale.setScalar(s.w / 0.95); m.rotation.y = hash(s.seed || 1, 2) * 6; return m; }).position.set(s.x, s.ground, 0);
    for (const d of f.dandelions) {
      const m = this._at(d, () => {
        const grp = new THREE.Group(), st = this._mesh('dandelion'), k = d.h || 1.6;
        st.scale.set(1.2, k, 1.2);
        grp.add(st);
        const mat = foliage(lib.tex.leaves, 'fluff', col('#cfd8e4'), col('#ffffff'), { sway: 0.05 });
        const pg = new THREE.PlaneGeometry(1.35, 1.35), c = [];
        for (let i = 0; i < 4; i++) c.push(1, 0.4, 0.8);
        pg.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
        for (const r of [0, 1.05, 2.1]) { const p = new THREE.Mesh(pg, mat); p.position.y = k; p.rotation.y = r; p.castShadow = true; grp.add(p); }
        this.owned.push(mat, pg);
        grp.userData.puff = grp.children.slice(1);
        return grp;
      });
      m.position.set(d.x, d.ground, 0);
      m.rotation.z = Math.sin(t * 1.4 + d.x) * 0.05 + clamp((g.wind || 0) / 60, -0.2, 0.2);
      const gone = d.done || d.blown || d.blowing;
      m.userData.fade = damp(m.userData.fade ?? 1, gone ? 0 : 1, 8, dt);
      for (const p of m.userData.puff) { p.scale.setScalar(Math.max(0.001, m.userData.fade)); p.visible = m.userData.fade > 0.02; }
    }
    for (const s of g.land.spots || []) {
      if (s.kind !== 'pad') continue;
      const x = (s.range[0] + s.range[1]) / 2, gy = g.terrain.surfaceY(x, s.top ?? undefined);
      if (gy < 0) continue;
      const m = this._at(s, () => { const grp = new THREE.Group(); grp.add(this._mesh('pad')); grp.add(this._arrow(s.dir)); return grp; });
      s.squash = Math.max(0, (s.squash || 0) - dt * 3); // (spots.js does this in 2D)
      const k = s.squash, w = Math.sin(k * Math.PI * 3) * 0.32 * k;
      m.position.set(x, gy - 0.05, 0);
      m.children[0].scale.set(0.98 * (1 + w), 0.78 * (1 - w * 1.2), 0.98 * (1 + w));
      m.children[1].position.y = 1.15 + Math.sin(t * 3 + x) * 0.09;
    }
    for (const w of f.webs) {
      if (w.torn && w.broken <= 0.01) continue;
      const m = this._at(w, () => {
        const c = document.createElement('canvas');
        c.width = c.height = 256;
        const mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, side: THREE.DoubleSide });
        mat.map.colorSpace = THREE.SRGBColorSpace;
        const p = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), mat);
        p.userData.cv = c;
        this.owned.push(mat, mat.map, p.geometry);
        return p;
      });
      m.position.set(w.x, w.y, 0.12);
      const u = m.userData, busy = w.wobble > 0.02 || w.broken || w.holding;
      if (!u.drawn || (busy && this.tick % 2 === 0) || (u.was && !busy)) {
        const x = u.cv.getContext('2d');
        x.setTransform(1, 0, 0, 1, 0, 0);
        x.clearRect(0, 0, 256, 256);
        x.setTransform(98, 0, 0, 98, 128, 128);
        try { Art.drawWeb(x, { ...w, x: 0, y: 0, time: t }); } catch (e) { /* art not ready */ }
        m.material.map.needsUpdate = true;
        u.drawn = true;
      }
      u.was = busy;
    }
    // ropes of the hanging beehives
    for (const T of f.trees) {
      const h = T.hive;
      if (!h || h.released || T.dead || !h.block || h.block.dead) continue;
      const a = f.anchors(T).branch, b = h.block.body.getPosition();
      const m = this._at(h, () => { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 5), new THREE.MeshStandardMaterial({ color: '#d8bc84', roughness: 1 })); this.owned.push(r.geometry, r.material); return r; });
      const A = V(a.x, a.y, 0.05), B = V(b.x, b.y + 0.33, 0), L = A.distanceTo(B);
      m.position.copy(A).add(B).multiplyScalar(0.5);
      m.scale.y = Math.max(0.01, L);
      m.quaternion.setFromUnitVectors(V(0, 1, 0), A.sub(B).normalize());
    }
    // the supply drop under its leaf
    const ev = g.events, d = ev && ev.drop;
    if (d) {
      const m = this._at('drop', () => { const grp = new THREE.Group(); grp.add(this._mesh('drop_box'), this._mesh('drop_chute')); grp.children[1].position.y = 2.05; return grp; });
      d.showY = d.showY == null ? d.y : d.showY + (d.y - d.showY) * (1 - Math.exp(-3 * dt));
      m.position.set(d.x, d.showY + 0.06, 0);
      m.rotation.z = d.landed ? 0 : Math.sin(t * 0.9 + d.x) * 0.16;
      m.rotation.y = d.landed ? 0.4 : Math.sin(t * 0.5) * 0.5;
      const c = m.children[1];
      m.userData.open = damp(m.userData.open ?? 1, d.landed ? 0 : 1, 3, dt);
      c.scale.set(0.5 + 0.5 * m.userData.open, Math.max(0.05, m.userData.open), 0.5 + 0.5 * m.userData.open);
      c.position.y = 0.45 + 1.6 * m.userData.open;
      c.visible = m.userData.open > 0.06;
    }
    // the day's targets, each hanging from its balloon
    if (g.daily) for (const T of g.daily.targets) {
      if (T.got) continue;
      const m = this._at(T, () => {
        const grp = new THREE.Group(), gold = T.kind === 'gold', cv = document.createElement('canvas');
        cv.width = cv.height = 128;
        const x = cv.getContext('2d');
        for (const [k, c] of gold ? [[1, '#e89a10'], [0.8, '#ffe879'], [0.5, '#ffb000'], [0.22, '#fff6c8']] : [[1, '#fff8e8'], [0.78, '#e2402a'], [0.54, '#fff8e8'], [0.3, '#e2402a']]) { x.fillStyle = c; x.beginPath(); x.arc(64, 64, 64 * k, 0, 7); x.fill(); }
        const tex = new THREE.CanvasTexture(cv);
        tex.colorSpace = THREE.SRGBColorSpace;
        const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: gold ? '#ffb000' : '#000000', emissiveIntensity: 0.35 }), rim = new THREE.MeshStandardMaterial({ color: gold ? '#d98a10' : '#9a5a30', roughness: 0.8 });
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(T.r, T.r, 0.2, 28), [rim, face, face]);
        disc.rotation.x = Math.PI / 2;
        const bm = new THREE.MeshPhysicalMaterial({ color: gold ? '#ffd21f' : T.kind === 'sky' ? '#4aa8f0' : '#ff5a4a', roughness: 0.25, clearcoat: 1 }), ball = new THREE.Mesh(new THREE.SphereGeometry(0.62, 20, 14), bm);
        ball.scale.y = 1.18;
        ball.position.y = T.r + 1.0;
        const str = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.5, 5), rim);
        str.position.y = T.r + 0.22;
        for (const o of [disc, ball, str]) { o.castShadow = true; grp.add(o); }
        this.owned.push(tex, face, rim, bm, disc.geometry, ball.geometry, str.geometry);
        return grp;
      });
      m.position.set(T.x, T.y + Math.sin(t * 1.6 + T.ph) * 0.08, 0);
      m.rotation.set(0, Math.sin(t * 0.7 + T.ph) * 0.35, Math.sin(t * 1.1 + T.ph) * 0.06);
    }
    // the burrows a mole of a captain pops out of
    for (const hx of (g.rs && g.rs.holes) || []) {
      const gy = g.terrain.surfaceY(hx);
      if (gy < 0) continue;
      const m = this._at('hole' + hx, () => {
        const grp = new THREE.Group(), d = new THREE.MeshStandardMaterial({ color: g.theme.ground.dirt, roughness: 1 }), k = new THREE.MeshBasicMaterial({ color: '#1a0d06' });
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.36, 9, 20), d), hole = new THREE.Mesh(new THREE.CircleGeometry(0.95, 20), k);
        ring.rotation.x = hole.rotation.x = -Math.PI / 2;
        ring.scale.z = 0.8;
        hole.position.y = 0.05;
        ring.receiveShadow = ring.castShadow = true;
        grp.add(ring, hole);
        this.owned.push(d, k, ring.geometry, hole.geometry);
        return grp;
      });
      m.position.set(hx, gy + 0.02, -0.2);
    }
    const b = ev && ev.boar;
    if (b) {
      const m = this._at('boar', () => {
        const grp = new THREE.Group(), body = new THREE.Group();
        body.add(this._mesh('boar_body'));
        grp.add(body);
        for (const [x, z] of [[0.5, 0.26], [0.5, -0.26], [-0.45, 0.26], [-0.45, -0.26]]) { const l = this._mesh('boar_leg'); l.position.set(x, 0.42, z); grp.add(l); }
        return grp;
      });
      const r = t * 15;
      m.position.set(b.x, b.y, 0);
      m.scale.set(b.dir, 1, 1);
      m.children[0].position.y = Math.abs(Math.sin(r)) * 0.14;
      m.children[0].rotation.z = Math.sin(r) * 0.07;
      for (let i = 1; i < 5; i++) m.children[i].rotation.z = Math.sin(r + (i > 2 ? 2.2 : 0) + (i % 2) * 0.5) * 0.95;
    }
    for (const [k, m] of this.map) if (m.userData.seen !== this.tick && m.userData.seen != null) m.visible = false;

  }

  _arrow(dir) {
    const s = new THREE.Shape([[-0.3, 0.1], [0.02, 0.1], [0.02, 0.26], [0.36, 0], [0.02, -0.26], [0.02, -0.1], [-0.3, -0.1]].map(([x, y]) => new THREE.Vector2(x, y)));
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1 });
    const m = new THREE.Mesh(geo, (lib.mat.arrow ||= new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffd0da', emissiveIntensity: 0.35, roughness: 0.5 })));
    m.scale.x = dir;
    m.rotation.z = dir * 0.5;
    this.owned.push(geo);
    return m;
  }

  // signboards with the place's icon
  _signs() {
    const ter = this.g.terrain;
    for (const s of this.g.land.spots || []) {
      if (s.kind === 'pad') continue;
      const info = s.label ? { ...SPOT_INFO[s.kind], ...s.label } : SPOT_INFO[s.kind];
      if (!info) continue;
      const cv = document.createElement('canvas');
      cv.width = cv.height = 128;
      const x = cv.getContext('2d');
      x.fillStyle = 'rgba(255,246,224,0.92)';
      x.beginPath();
      x.arc(64, 64, 58, 0, 7);
      x.fill();
      x.lineWidth = 9;
      x.strokeStyle = info.color || '#c79a6a';
      x.stroke();
      x.font = '66px "Apple Color Emoji","Noto Color Emoji",sans-serif';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillText(info.icon || '?', 64, 69);
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.9 }), geo = new THREE.PlaneGeometry(0.62, 0.62);
      this.owned.push(tex, mat, geo);
      for (const sx of s.signs || (s.sign != null ? [s.sign] : [])) {
        const gy = ter.surfaceY(sx, s.top ?? undefined);
        if (gy < 0) continue;
        const grp = new THREE.Group();
        grp.add(this._mesh('sign'));
        const face = new THREE.Mesh(geo, mat);
        face.position.set(0, 1.2, 0.085);
        grp.add(face);
        grp.position.set(sx, gy, -2.25); // behind where carts drive, turned to the camera
        grp.rotation.set(-0.06, 0.12, 0.03);
        grp.scale.setScalar(0.95);
        this.scene.add(grp);
        this.map.set(grp, grp);
        (this.signs ||= []).push({ grp, sx, top: s.top });
      }
    }
  }

  reground() {
    for (const s of this.signs || []) {
      const gy = this.g.terrain.surfaceY(s.sx, s.top ?? undefined);
      s.on = gy > 0 && Math.abs(gy - s.grp.position.y) < 6;
      if (gy > 0) s.grp.position.y = gy;
    }
  }

  dispose() {
    for (const [, m] of this.map) this.scene.remove(m);
    for (const o of this.owned) o.dispose?.();
  }
}



// ---------------------------------------------------------------- the roots of the opening turns
// While the ground is held together (game._firm) you see what holds it: roots over the edge and down
// the rock under each captain. When their turns are up they snap and drop away.
const ROOT_N = 7, ROOT_SEG = 9, ROOT_RING = 6;
export class Roots {
  constructor(game, scene, land) {
    this.g = game;
    this.scene = scene;
    this.land = land;
    this.mat = lib.mat.roots ||= new THREE.MeshStandardMaterial({ color: '#b07a45', roughness: 0.9 });
    this.sets = [0, 1].map(() => ({ x: null, mesh: null }));
  }

  // how far toward us the rock comes at (x, y)
  face(x, y) {
    const t = this.g.terrain, L = this.land, i = clamp(Math.round(x / t.cell), 1, t.nx - 1), j = clamp(Math.round(y / t.cell), 1, t.ny - 1);
    let z = 0.2;
    if (L.dens(i, j, z) > 0) return null;
    while (z < 5 && L.dens(i, j, z + 0.12) < 0) z += 0.12;
    return z;
  }

  _build(x0, y0) {
    const t = this.g.terrain, pos = [], nor = [], idx = [], P = new THREE.Vector3(), T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), S = new THREE.Vector3();
    for (let r = 0; r < ROOT_N; r++) {
      const h = hash(x0, r), x = x0 + (r - (ROOT_N - 1) / 2) * 0.62 + (h - 0.5) * 0.3, top = t.surfaceY(x, y0 + 0.6);
      if (!(top > 0) || Math.abs(top - y0) > 1.6) continue;
      const len = 1.7 + 1.5 * hash(x0, r + 20), side = (r - (ROOT_N - 1) / 2) * 0.22, pts = [new THREE.Vector3(x - side, top - 0.05, 0.7)];
      let z = this.face(x, top - 0.35) ?? 2.6;
      pts.push(new THREE.Vector3(x, top + 0.1, Math.max(1, z - 0.55)));
      for (let k = 0; k <= 4; k++) {
        const d = 0.12 + (len * k) / 4, xx = x + side * (k / 4) * 2 + Math.sin(k * 1.9 + h * 9) * 0.2, f = this.face(xx, top - d);
        if (f == null && k > 1) break;
        z = f ?? z;
        pts.push(new THREE.Vector3(xx, top - d, z + 0.07));
      }
      const curve = new THREE.CatmullRomCurve3(pts), base = pos.length / 3, thick = 0.15 + 0.07 * h;
      for (let s = 0; s <= ROOT_SEG; s++) {
        const u = s / ROOT_SEG;
        curve.getPoint(u, P);
        curve.getTangent(u, T);
        N.set(0, 0, 1).addScaledVector(T, -T.z).normalize();
        B.crossVectors(T, N);
        const rad = thick * (1 - 0.8 * u) * (1 + 0.14 * Math.sin(u * 21 + h * 7));
        for (let q = 0; q < ROOT_RING; q++) {
          const a = (q / ROOT_RING) * Math.PI * 2;
          S.copy(N).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a));
          nor.push(S.x, S.y, S.z);
          pos.push(P.x + S.x * rad, P.y + S.y * rad, P.z + S.z * rad);
        }
      }
      for (let s = 0; s < ROOT_SEG; s++) for (let q = 0; q < ROOT_RING; q++) {
        const a = base + s * ROOT_RING + q, b = base + s * ROOT_RING + ((q + 1) % ROOT_RING), c = a + ROOT_RING, d = b + ROOT_RING;
        idx.push(a, c, b, b, c, d);
      }
    }
    if (!idx.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setIndex(idx);
    const m = new THREE.Mesh(geo, this.mat);
    m.castShadow = m.receiveShadow = true;
    return m;
  }

  _drop(s) {
    if (s.mesh) { this.scene.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh = null; }
  }

  sync(dt) {
    const g = this.g, hold = !g.opts.pose && g.rootsHold > 0;
    this.sets.forEach((s, i) => {
      const p = g.players[i], q = p.body.getPosition();
      if (hold && !p.dead) {
        s.t = 0;
        // (they take hold wherever a captain has rolled to, once it stands still)
        if ((s.x == null || Math.abs(q.x - s.x) > 0.7 || Math.abs(q.y - s.y) > 0.5) && !p.moving && !p.padFlight && Math.abs(p.body.getLinearVelocity().y) < 0.5) {
          this._drop(s);
          s.x = q.x; s.y = q.y; s.grow = 0;
          s.mesh = this._build(q.x, q.y - 0.7);
          if (s.mesh) this.scene.add(s.mesh);
        }
        if (s.mesh && s.grow < 1) { s.grow = Math.min(1, s.grow + dt * 3); s.mesh.geometry.setDrawRange(0, Math.ceil(s.grow * ROOT_SEG) * ROOT_RING * 6 * (s.grow < 1 ? 1 : ROOT_N)); if (s.grow >= 1) s.mesh.geometry.setDrawRange(0, Infinity); }
      } else if (s.mesh) {
        if (!s.t) g.fx.burst(s.x, s.y - 0.9, 'wood', 7, { speed: 4, z: 3 });
        s.t = (s.t || 0) + dt;
        s.mesh.position.y = -5 * s.t * s.t;
        s.mesh.position.z = 0.8 * s.t;
        s.mesh.rotation.x = 0.1 * s.t;
        if (s.t > 1.4) this._drop(s);
      }
    });
  }

  dispose() { this.sets.forEach((s) => this._drop(s)); }
}
