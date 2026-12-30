// What grows on the islands and hangs under them: grass, flowers, bushes, rocks, roots, icicles.
// Everything is instanced and rebuilt (in a few ms) after a crater.
import * as THREE from '../../vendor/three.module.min.js';
import { lib } from './assets.js';
import { col, mixc, foliage, hash, clamp } from './style.js';
import { WORLD } from '../terrain.js';

const V3 = THREE.Vector3;

// a tuft of grass: three bent cards round a point, lit from above like the ground it stands on
function tuft(cards = 3, w = 0.62, h = 0.42) {
  const pos = [], nor = [], uv = [], c = [], idx = [];
  for (let k = 0; k < cards; k++) {
    const a = (k / cards) * Math.PI, cx = Math.cos(a), cz = Math.sin(a), i = pos.length / 3;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const s = (u - 0.5) * w * (1 + v * 0.15), lean = v * 0.08;
      pos.push(cx * s - cz * lean, v * h - 0.07, cz * s + cx * lean);
      nor.push(0, 1, 0.15);
      uv.push(u, v);
      c.push(0.72 + 0.28 * v, 0.5, 0.35 + 0.65 * v);
    }
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.setIndex(idx);
  return g;
}

export class Plants {
  constructor(game, scene, land, low) {
    this.g = game;
    this.land = land;
    this.low = low;
    this.group = new THREE.Group();
    scene.add(this.group);
    const st = game.theme.ground, th = game.theme;
    const dk = mixc(st.grassDark, st.grass, 0.45), lt = mixc(st.grass, st.grassLight || st.grass, 0.55);
    this.winter = th.season === 'winter';
    this.sets = {};
    const add = (key, geo, mat, max, shadow = false) => {
      const m = new THREE.InstancedMesh(geo, mat, max);
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = shadow;
      m.receiveShadow = true;
      this.group.add(m);
      this.sets[key] = m;
    };
    const L = lib.tex.leaves;
    this.mats = [];
    const fol = (...a) => { const m = foliage(L, ...a); this.mats.push(m); return m; };
    add('grass', tuft(low ? 2 : 3), fol('grass', dk, lt, { sway: 0.05, grass: true }), low ? 1400 : 3200);
    add('fern', tuft(3, 1.05, 0.8), fol('fern', mixc(st.grassDark, '#1e5a20', 0.3), mixc(st.grass, st.grassLight || st.grass, 0.3), { sway: 0.05, grass: true }), 160);
    add('bush', lib.geo.bush, this.winter ? fol('broad', col(th.night ? '#5a7a9c' : '#a8c4da'), col(th.night ? '#b4cbe6' : '#ffffff'), { sway: 0.03 }) : fol('broad', mixc(st.grassDark, '#1a5a24', 0.15), mixc(st.grass, st.grassLight || st.grass, 0.15), { sway: 0.03 }), 160, true);
    const own = (k) => lib.mat[lib.kit[k]];
    for (const [k, max] of [['flower', 200], ['flower2', 140], ['sunflower', 90], ['litter', 220], ['shroom', 120], ['glowshroom', 90], ['pebbles', 120], ['snow', 120]]) add(k, lib.geo[k], own(k), max, k === 'sunflower');
    for (const k of ['rock1', 'rock2', 'rock3']) add(k, lib.geo[k], own(k), 110, true);
    for (const [k, max] of [['tooth1', 120], ['tooth2', 120], ['icicle', 200], ['roots', 110], ['vine', 130], ['moss', 260]]) add(k, lib.geo[k], own(k), max, k[0] === 't');
    if (this.sets.glowshroom) {
      this.glow = own('glowshroom').clone();
      this.glow.emissive.set('#66ffe8');
      this.glow.emissiveIntensity = th.night ? 1.1 : 0.35;
      this.glow.emissiveMap = this.glow.map;
      this.sets.glowshroom.material = this.glow;
      this.mats.push(this.glow);
    }
  }

  build() {
    const g = this.g, st = g.theme.ground, land = this.land, S = this.sets, t = g.terrain;
    const n = {}, o = new THREE.Object3D(), c = new THREE.Color(), nor = new V3(), up = new V3(0, 1, 0);
    for (const k in S) n[k] = 0;
    const put = (key, x, y, z, s, ry, color, tilt = null) => {
      const m = S[key];
      if (n[key] >= m.instanceMatrix.count) return;
      o.position.set(x, y, z);
      if (Array.isArray(s)) o.scale.set(...s); else o.scale.setScalar(s);
      o.rotation.set(0, ry, 0);
      if (tilt) { o.quaternion.setFromUnitVectors(up, nor.copy(tilt)); o.rotateY(ry); }
      o.updateMatrix();
      m.setMatrixAt(n[key], o.matrix);
      m.setColorAt(n[key], color || c.set('#ffffff'));
      n[key]++;
    };
    const decor = st.decor || ['fern', 'bush', 'flower'];
    const stone = mixc((st.rockTones || [st.pebble])[0], st.pebble || '#b59a7a', 0.55);
    const flowers = st.flowers || ['#ffffff', '#ffd24d'], shroomC = st.mushrooms || ['#e5452f'], leaves = st.leaves || ['#e0662a'];
    const taken = [...g.forest.homes.map((h) => [h.x, 2.6]), ...g.forest.trees.map((q) => [q.x, 0.8])];
    const free = (x) => taken.every(([a, r]) => Math.abs(a - x) > r);
    const paint = new THREE.Color(), sd = (g.seed % 97) * 0.13;
    const kinds = this.winter ? ['bush', 'rock', 'bush', 'rock'] : { summer: ['bush', 'sun', 'rock', 'fern'], autumn: ['bush', 'shroom', 'rock', 'bush'], spring: ['bush', 'shroom', 'fern', 'rock'] }[g.theme.season] || ['bush', 'rock', 'fern', 'shroom'];
    // ---- on top
    const gap = this.low ? 0.6 : 0.4;
    if (st.tufts !== false) land.eachTop(gap, (x, y, u, s) => {
      if (land.paintCols.length && land.paintAt(x, y - 0.1, paint) > 0.4) return;
      const i = clamp(Math.round(x / t.cell), 1, t.nx - 1), zf = land.front[i] - 0.35, zb = land.back[i] - 0.8;
      const slope = new V3(0, 1, 0);
      const rows = this.low ? 5 : 6;
      for (let k = 0; k < rows; k++) {
        const z = zf - ((k + hash(s, k + 40)) / rows) * (zf + zb), px = x + (hash(s, k + 50) - 0.5) * gap;
        const ty = land.topAt(px, y, z);
        if (ty == null || Math.abs(ty - y) > 0.9) continue;
        const edge = z > zf - 0.5 || z < -zb + 1.6; // long grass at the back and over the front lip
        const near = z > -1.9 && z < 2.1; // short where carts drive
        const h = near ? 0.62 + 0.3 * hash(s, k + 60) : edge ? 1.1 + 0.8 * hash(s, k + 60) : 0.8 + 0.6 * hash(s, k + 60);
        put('grass', px, ty - 0.02, z, [0.9 + 0.5 * hash(s, k + 70), h * (this.winter ? 0.55 : 1), 0.9 + 0.5 * hash(s, k + 71)], hash(s, k + 80) * 3, c.setRGB(1, 1, 0.55 + 0.45 * hash(s, k + 90)), slope);
      }
    });
    land.eachTop(0.5, (x, y, u, s) => {
      if (land.paintCols.length && land.paintAt(x, y - 0.1, paint) > 0.4) return;
      const i = clamp(Math.round(x / t.cell), 1, t.nx - 1), zf = land.front[i] - 0.5, zb = land.back[i] - 0.9;
      const spot = (a, front) => (front ? 2.3 + a * Math.max(0.1, zf - 2.3) : -2.1 - a * Math.max(0.2, zb - 2.1));
      const lay = (key, z, sc, color, sink = 0.03) => { const ty = land.topAt(x, y, z); if (ty != null && Math.abs(ty - y) < 1) put(key, x, ty - sink, z, sc, hash(s, 9) * 6.28, color); };
      for (let k = 0; k < 2; k++) {
        const a = hash(s, 10 + k), front = k === 1, z = spot(hash(s, 12 + k), front);
        if (a > 0.62 || !decor.length) continue;
        const kind = decor[Math.floor(hash(s, 14 + k) * decor.length)];
        const v = 0.8 + 0.5 * hash(s, 16 + k);
        if (kind === 'fern' || kind === 'needles') lay('fern', z, v * (front ? 0.62 : 0.95));
        else if (kind === 'bush') { if (!front && free(x)) lay('bush', z, v * 1.25, null, 0.12); else lay('bush', z, v * 0.42, null, 0.06); }
        else if (kind === 'flower') { const f = flowers[Math.floor(hash(s, 18 + k) * flowers.length)]; lay(hash(s, 20) < 0.6 ? 'flower' : 'flower2', z, v * 1.15, c.copy(col(f))); }
        else if (kind === 'sunflower') { if (!front) lay('sunflower', z, v); else lay('flower', z, v, c.set('#ffd24d')); }
        else if (kind === 'clover') lay('bush', z, v * 0.38, null, 0.05);
        else if (kind === 'mushroom') lay('shroom', z, v * 1.1, c.copy(col(shroomC[Math.floor(hash(s, 18 + k) * shroomC.length)])));
        else if (kind === 'glowshroom') lay('glowshroom', z, v * 1.5, c.copy(col(shroomC[Math.floor(hash(s, 18 + k) * shroomC.length)])));
        else if (kind === 'leaves') lay('litter', z, v * 1.2, c.copy(col(leaves[Math.floor(hash(s, 18 + k) * leaves.length)])), 0);
      }
      const a = hash(s, 30);
      if (st.smooth) return;
      if (a < 0.12) lay('pebbles', spot(hash(s, 31), hash(s, 32) < 0.5), 0.8 + hash(s, 33), stone);
      else if (a < 0.17 && free(x)) lay(['rock1', 'rock2', 'rock3'][Math.floor(hash(s, 34) * 3)], spot(0.3 + 0.7 * hash(s, 31), false), 0.7 + hash(s, 33) * 0.9, stone, -0.1);
      if (this.winter && a > 0.6 && a < 0.8) lay('snow', spot(hash(s, 31), a < 0.7), [0.7 + hash(s, 33) * 0.8, 1, 0.8], null, 0.02);
      // big round bushes along the back edge close the picture off
      // in clumps with open sky between, each clump of its own kind
      const wv = Math.sin(x * 0.42 + sd) + 0.6 * Math.sin(x * 1.05 + sd * 1.7);
      if (st.tufts !== false && wv > 0.12 && hash(s, 35) < 0.42 && free(x) && u > 0.8) {
        const z = -zb + 0.5 + hash(s, 36) * 0.8, k = kinds[Math.floor((x * 0.42 + sd) / 6.283 + 40) % kinds.length], b = 0.85 + 0.3 * hash(s, 37);
        if (k === 'bush') lay('bush', z, (1.5 + hash(s, 38) * 0.9) * b, null, 0.15);
        else if (k === 'rock') { lay(['rock1', 'rock2', 'rock3'][Math.floor(hash(s, 39) * 3)], z, (1.6 + hash(s, 38) * 1.4) * b, stone, -0.05); if (hash(s, 41) < 0.6) lay(this.winter ? 'snow' : 'fern', z + 0.9, 1.2, null); }
        else if (k === 'fern') { lay('fern', z, 1.9 * b); lay('fern', z + 0.7, 1.4 * b); }
        else if (k === 'shroom') { lay(S.glowshroom && g.theme.night ? 'glowshroom' : 'shroom', z + 0.9, (2.1 + hash(s, 38) * 1.3) * b, c.copy(col(shroomC[Math.floor(hash(s, 42) * shroomC.length)]))); lay('fern', z + 0.6, 1.2 * b); }
        else { lay('sunflower', z, 1.25 * b); lay('bush', z - 0.3, 1.1 * b, null, 0.1); }
      }
    });
    // ---- boulders in the rock face
    const F = t.f;
    if (!st.smooth) for (let s = 0; s < 420; s++) {
      const x = hash(s, 60) * WORLD.W, y = hash(s, 61) * 26 + 1.5;
      const i = Math.round(x / t.cell), j = Math.round(y / t.cell), k = j * t.stride + i;
      if (i < 2 || i > t.nx - 2 || F[k] > -0.9 || land.du[k] < 1.5 || land.cave[k]) continue;
      if (land.paintCols.length && land.paintAt(x, y, paint) > 0.3) continue;
      let z = land.front[i] + 0.6;
      while (z > 0 && land.dens(i, j, z) > 0) z -= 0.15;
      const v = 0.5 + 0.8 * hash(s, 62) ** 2;
      o.rotation.set(hash(s, 63) * 6, hash(s, 64) * 6, hash(s, 65) * 6);
      o.position.set(x, y, z - v * 0.12);
      o.scale.setScalar(v);
      o.updateMatrix();
      const key = ['rock1', 'rock2', 'rock3'][s % 3];
      if (n[key] < 110) {
        S[key].setMatrixAt(n[key], o.matrix);
        const tn = st.rockTones || [mixc(st.dirtDark, '#b8aeb0', 0.5)];
        S[key].setColorAt(n[key]++, c.copy(typeof tn[0] === 'string' ? col(tn[s % tn.length]) : tn[0]).multiplyScalar(0.95));
      }
    }
    // ---- hanging underneath
    const under = st.under, ice = st.drip === 'ice';
    const rockC = st.rockTones ? col(st.rockTones[1]) : mixc(st.dirtDark, '#8a8590', 0.3);
    if (!st.smooth) land.eachUnder(0.45, (x, y, s) => {
      const i = clamp(Math.round(x / t.cell), 1, t.nx - 1), D = Math.min(land.front[i], land.back[i]) * 0.45;
      if (land.paintCols.length && land.paintAt(x, y + 0.2, paint) > 0.4) return;
      const a = hash(s, 70), z = (hash(s, 71) - 0.35) * 2 * D, r = hash(s, 72) * 6.28;
      const rock = (under === 'stone' || under === 'soft') && !ice;
      if (ice) { if (a < 0.6) put('icicle', x, y + 0.12, z, [0.8 + hash(s, 73) * 0.6, 0.5 + hash(s, 74) ** 2 * 1.5, 0.8 + hash(s, 73) * 0.6], r); }
      else if (rock) { if (a < 0.4) put(under === 'soft' ? 'tooth2' : 'tooth1', x, y + 0.18, z, [0.45 + 0.5 * hash(s, 73), 0.4 + 0.9 * hash(s, 74) ** 1.6, 0.45 + 0.5 * hash(s, 73)], r, rockC); }
      else if (a < 0.75) put('moss', x, y + 0.1, z, [0.8 + 0.5 * hash(s, 73), 0.6 + (under === 'beard' ? 1.4 : 0.8) * hash(s, 74), 0.9], hash(s, 72) * 1.2 - 0.6, col(st.grassDark));
      const b = hash(s, 75);
      if (b < (rock ? 0.1 : 0.2) && !ice) put('roots', x, y + 0.15, z, [1, 0.6 + 1.1 * hash(s, 76), 1], r);
      else if (b < (rock ? 0.16 : 0.36) && !this.winter) put('vine', x, y + 0.12, z + 0.2, [1, 0.5 + 0.9 * hash(s, 76), 1], r, c.set('#ffffff'));
    });
    for (const k in S) {
      S[k].count = n[k];
      S[k].instanceMatrix.needsUpdate = true;
      if (S[k].instanceColor) S[k].instanceColor.needsUpdate = true;
      S[k].visible = n[k] > 0;
    }
  }

  dispose() {
    for (const k in this.sets) this.sets[k].dispose();
    this.sets.grass.geometry.dispose();
    this.sets.fern.geometry.dispose();
    for (const m of this.mats) m.dispose();
  }
}
