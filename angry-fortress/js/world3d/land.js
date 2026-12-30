// The floating islands, in the round. The match's ground is a flat outline (terrain.js); here it is
// given depth: a rock mass that is broad on top, melts away toward its underside, and is rough where
// it is rock and smooth where carts drive. It is sampled on a 3D grid and meshed (surface nets) in
// strips, so a crater only rebuilds the strips it touches.
import * as THREE from '../../vendor/three.module.min.js';
import { lib } from './assets.js';
import { col, mixc, clamp, smooth } from './style.js';
import { WORLD } from '../terrain.js';

const CZ = 0.5, Z0 = -7.5, NZ = 25; // depth layers: -7.5 … 4.5
const EDGE = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7]; // a cell's edges, corner to corner
const STRIP = 36; // cells across a strip (9 m)

const wave = (x, y, z) => Math.sin(x * 1.31 + Math.sin(z * 1.73 + y * 0.9) * 1.3) * Math.sin(y * 1.17 + Math.sin(x * 0.83 - z * 0.7) * 1.2) * 0.7 + Math.sin(x * 2.9 + z * 2.3 + 1.7) * Math.sin(y * 3.1 - x * 1.1) * 0.3;

export class Land {
  constructor(game, scene) {
    this.g = game;
    this.t = game.terrain;
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    const t = this.t;
    this.F = t.f;
    this.du = new Float32Array(t.f.length);
    this.cave = new Uint8Array(t.f.length);
    this.front = new Float32Array(t.nx + 1);
    this.back = new Float32Array(t.nx + 1);
    const s = (t.seed % 1000) * 0.37;
    for (let i = 0; i <= t.nx; i++) {
      const x = i * t.cell;
      this.front[i] = 3.3 + 0.35 * Math.sin(x * 0.31 + s) + 0.25 * Math.sin(x * 0.83 + s * 2); // (carts use up to z 1.6)
      this.back[i] = 5.2 + 0.9 * Math.sin(x * 0.27 + s * 3) + 0.5 * Math.sin(x * 0.71 + s);
    }
    this._rounds(game.land.rounds || []);
    this.grain = new Float32Array(t.f.length * NZ).fill(9); // the rock's roughness at each grid point, worked out once
    this.paintCols = this._paints();
    this.flat = game.theme.ground.smooth || 0; // built things (hulls, towers, honeycomb) are smoother than rock
    this.shape = game.theme.ground.shape;
    this.mat = this._material();
    this.strips = [];
    // (an island that rides up and down has strips of its own, which move with it instead of being made again)
    const cuts = [0, ...t.lifts.flatMap((l) => [l.i0, l.i1]).sort((a, b) => a - b), t.nx];
    for (let c = 1; c < cuts.length; c++) for (let i0 = cuts[c - 1]; i0 < cuts[c]; i0 += STRIP) this.strips.push({ i0, i1: Math.min(cuts[c], i0 + STRIP), mesh: null, lift: t.lifts.findIndex((l) => l.i0 <= i0 && l.i1 > i0), off: 0 });
    this.offNow = 0;
    this.ops = 0;
    this.version = -1;
  }

  // ground made of other stuff: mushroom caps, a giant tree's wood, snow bricks, a rainbow
  _paints() {
    const C = { cap: '#e0483a', stalk: '#f2e6cc', bark: '#80583a', leaves: '#5fae3a', snow: '#f4f9ff', rainbow: '#ffffff',
      block: '#e6bc78', sand: '#ffdf9a', plank: '#a8703c', plank2: '#8a5c40', brass: '#dca63c', brick: '#a8503a', bricks: '#a690c8', donut: '#ff86bc', cream: '#fff2dc', choco: '#7a4426', jade: '#3f9c84', pillar: '#d8483c', coral: '#ff8a80', coral2: '#d08ae8', pinkstar: '#ff86c0', mint: '#5cd0b4', moonlet: '#c8b4f0', pad: '#fff2e0' };
    return (this.t.paints || []).map((p) => ({ ...p, c: col(C[p.kind] || '#ffffff') }));
  }

  paintAt(x, y, out) {
    let amt = 0;
    for (const p of this.paintCols) {
      if (p.above != null && y < p.above) continue;
      let k;
      if (p.box) k = Math.min(x - p.box[0], p.box[2] - x, y - p.box[1], p.box[3] - y) + 0.2;
      else {
        const e = Math.hypot((x - p.x) / p.rx, (y - p.y) / p.ry);
        k = p.kind === 'rainbow' ? (p.w || 1.6) * 0.75 - Math.abs(e - 1) * Math.min(p.rx, p.ry) + 0.4 : (1.12 - e) * Math.min(p.rx, p.ry) * 1.2;
      }
      k = clamp(k * 3, 0, 1);
      if (k <= amt) continue;
      amt = k;
      if (p.kind === 'rainbow') {
        const e = Math.hypot((x - p.x) / p.rx, (y - p.y) / p.ry), u = clamp((e - 1) * Math.min(p.rx, p.ry) / (p.w || 1.6) + 0.5, 0, 1);
        out.setHSL(0.78 * (1 - u), 0.78, 0.62);
      } else out.copy(p.c);
    }
    return amt;
  }

  // How far below the open air above each solid point is, and which openings are caves.
  _survey() {
    const { nx, ny, stride, cell } = this.t, F = this.F, du = this.du;
    for (let i = 0; i <= nx; i++) {
      let top = -1, prev = 3;
      for (let j = ny; j >= 0; j--) {
        const k = j * stride + i, f = F[k];
        if (f < 0 && prev >= 0) top = (j + f / (f - prev)) * cell + 0; // crossing height
        du[k] = f < 0 ? Math.max(0, top - j * cell) : 0;
        prev = f;
      }
    }
    const cave = this.cave;
    cave.fill(0);
    const mark = (x0, y0, x1, y1, test) => {
      for (let j = Math.max(0, Math.floor(y0 / cell)); j <= Math.min(ny, Math.ceil(y1 / cell)); j++) {
        for (let i = Math.max(0, Math.floor(x0 / cell)); i <= Math.min(nx, Math.ceil(x1 / cell)); i++) {
          if (F[j * stride + i] > -0.6 && test(i * cell, j * cell)) cave[j * stride + i] = 1;
        }
      }
    };
    for (const l of this.t.loops) {
      let a = 0, x0 = 99, x1 = 0, y0 = 99, y1 = 0;
      for (let k = 0, n = l.length; k < n; k += 2) {
        a += l[k] * l[(k + 3) % n] - l[(k + 2) % n] * l[k + 1];
        x0 = Math.min(x0, l[k]); x1 = Math.max(x1, l[k]); y0 = Math.min(y0, l[k + 1]); y1 = Math.max(y1, l[k + 1]);
      }
      if (a < 0 && !(this.g.land.rounds || []).some((q) => Math.hypot(q.x - (x0 + x1) / 2, q.y - (y0 + y1) / 2) < 1.5)) mark(x0 - 0.5, y0 - 0.5, x1 + 0.5, y1 + 0.5, (x, y) => x > x0 - 0.4 && x < x1 + 0.4 && y > y0 - 0.4 && y < y1 + 0.4);
    }
    // a hollow open at its ends, while its roof stands
    for (const b of this.t.backs || []) mark(b.x0, b.y0 - 0.3, b.x1, b.y1 + 0.6, (x, y) => { for (let q = y; q < b.y1 + 3; q += 0.5) if (this.t.solid(x, q) && q > y) return true; return false; });
  }

  // Inside (< 0) or outside the rock at grid column i, row j, depth z.
  dens(i, j, z, layer = -1) {
    const t = this.t, k = j * t.stride + i, f = this.F[k], o = this.offNow;
    const x = i * t.cell, y = (j - o) * t.cell, du = this.du[k];
    if (f > 1.4 && !this.cave[k]) return f;
    let n;
    if (layer < 0 || o) n = wave(x, y, z);
    else if ((n = this.grain[k * NZ + layer]) > 8) n = this.grain[k * NZ + layer] = wave(x, y, z);
    if (this.flat) n *= this.flat;
    const deep = smooth(du, 0.2, 1.6);
    const own = this.own ? this.own[(j - o) * t.stride + i] : 0;
    const D = own ? own + n * 0.08 : (z > 0 ? this.front[i] : this.back[i]) * this.girth(du, y) + n * 0.45 * deep;
    // the edge of the outline, roughened: gently where carts drive, freely elsewhere
    const a = f + n * (0.03 + 0.2 * deep) * (Math.abs(z) < 1 ? 0.6 : 1) + 0.05 * Math.max(0, Math.abs(z) - 2.2) * smooth(du, 0.5, 5);
    const b = Math.abs(z) - D;
    const K = own ? 0.4 : 0.9, h = clamp(0.5 + (0.5 * (a - b)) / K, 0, 1);
    let d = b * (1 - h) + a * h + K * h * (1 - h);
    if (this.cave[k]) d = Math.min(d, Math.max(z + 2.1 + n * 0.35, -z - this.back[i] + 0.5)); // a cave's back wall
    return d;
  }

  // Things with a depth of their own: a planet is a ball, a donut's ring a tube, a gear a flat plate.
  _rounds(list) {
    this.own = null;
    const t = this.t;
    if (this.g.theme.ground.shape === 'hill') for (let i = 0; i <= t.nx; i++) { // the two ends of the land are rounded off
      const x = i * t.cell, k = 0.5 + 0.5 * smooth(Math.min(x, WORLD.W - x), 0.4, 6.5);
      this.front[i] *= k; this.back[i] *= k;
    }
    if (!list.length) return;
    this.own = new Float32Array(t.f.length);
    for (const q of list) for (let j = 0; j <= t.ny; j++) for (let i = 0; i <= t.nx; i++) {
      const x = i * t.cell - q.x, y = j * t.cell - q.y, d = Math.hypot(x, y), k = j * t.stride + i;
      if (q.box ? Math.abs(x) > q.box[0] || Math.abs(y) > q.box[1] : d > q.r + 0.9) continue;
      let z = q.z;
      if (q.kind === 'ball') { z = q.z * Math.max(0, 1 - (d / q.r) ** 2) ** 0.72; if (q.stand && y > 0) z = Math.max(z, q.stand * smooth(y, 0, q.r * 0.6)); } else if (q.kind === 'tube') z = q.z * Math.sqrt(Math.max(0, 1 - ((d - q.ring) / q.w) ** 2));
      this.own[k] = Math.max(this.own[k], z, 0.12);
    }
  }

  // How broad the rock is, against its top: a floating island tapers away below, a mountain spreads,
  // a ship's hull draws in to its keel.
  girth(du, y) {
    const w = this.shape;
    return w === 'hill' ? 1 + 0.3 * smooth(du, 0.8, 8) : w === 'hull' ? 0.3 + 0.7 * smooth(y, 0.5, 10.5) : w === 'wall' ? 1 : 1 - 0.55 * smooth(du, 0.8, 9);
  }

  // Height of the top at (x, z), looking down from just above `y`.
  topAt(x, y, z) {
    const t = this.t, i = clamp(Math.round(x / t.cell), 1, t.nx - 1);
    let j = clamp(Math.ceil((y + 0.3) / t.cell), 1, t.ny - 1), prev = this.dens(i, j, z);
    for (let n = 0; n < 7 && j > 1; n++) {
      j--;
      const d = this.dens(i, j, z);
      if (d < 0 && prev >= 0) return (j + d / (d - prev)) * t.cell;
      prev = d;
    }
    return null;
  }

  // Returns true once the ground is up to date again after a change. A crater's strips are done one a
  // frame (its burst covers the moment it takes); the first build does them all.
  update() {
    const t = this.t;
    if (t.version !== this.version) {
      const first = this.version < 0;
      let dirty = this.strips;
      const all = t.opLog.slice(this.ops);
      // only islands on the move: carry their strips along
      if (!first && all.length && all.every((o) => o[2] < 0)) {
        this.version = t.version; this.ops = t.opLog.length;
        this._survey();
        this.moving = true;
        return this.g.gadgets.busy ? false : !this.todo?.length;
      }
      // only the strips the new holes touch (everything after a rewind)
      if (!first && t.opLog.length > this.ops) {
        const news = all.filter((o) => o[2] >= 0);
        dirty = this.strips.filter((s) => news.some(([x, , r]) => (x + r) / 100 + 1.6 > s.i0 * t.cell && (x - r) / 100 - 1.6 < s.i1 * t.cell));
        this.changed = news.map(([x, y, r]) => ({ x: x / 100, y: y / 100, r: r / 100 }));
      } else this.changed = null;
      this.version = t.version;
      this.ops = t.opLog.length;
      this._survey();
      this.todo = [...new Set([...(this.todo || []), ...dirty])];
      if (first || dirty.length > 3) { const t0 = performance.now(); while (this.todo.length) this._mesh(this.todo.pop()); this.buildMs = performance.now() - t0; return true; }
      // nearest to the hole first
      const c = this.changed[this.changed.length - 1];
      this.todo.sort((p, q) => Math.abs((q.i0 + q.i1) * 0.125 - c.x) - Math.abs((p.i0 + p.i1) * 0.125 - c.x));
      this.fresh = true;
    }
    if (this.moving && !this.g.gadgets.busy && !this.todo?.length) { this.moving = false; return true; }
    if (!this.todo?.length) return false;
    const t0 = performance.now();
    this._mesh(this.todo.pop());
    this.buildMs = performance.now() - t0;
    return !this.todo.length;
  }

  // the strips of a riding island, where it is now
  ride() {
    for (const s of this.strips) if (s.lift >= 0 && s.mesh) s.mesh.position.y = this.t.lifts[s.lift].off * this.t.cell + this.g.gadgets.ease(s.lift);
  }

  _mesh(s) {
    const off = (this.offNow = s.lift >= 0 ? this.t.lifts[s.lift].off : 0), dy = off * this.t.cell;
    const t = this.t, cell = t.cell, F = this.F, stride = t.stride;
    const a = Math.max(0, s.i0 - 1), ni = s.i1 - a, nj = t.ny; // one cell of overlap on the left
    const W = ni + 1, H = nj + 1;
    const D = (this._D ||= new Float32Array((STRIP + 3) * (t.ny + 2) * (NZ + 1)));
    const V = (this._V ||= new Int32Array((STRIP + 3) * (t.ny + 2) * (NZ + 1)));
    const need = (this._need ||= new Uint8Array((STRIP + 3) * (t.ny + 2)));
    need.fill(0);
    V.fill(-1, 0, W * H * NZ);
    const active = [];
    for (let j = 0; j < nj; j++) {
      for (let i = 0; i < ni; i++) {
        const k = j * stride + i + a;
        const lo = Math.min(F[k], F[k + 1], F[k + stride], F[k + stride + 1]);
        if (lo > 0.7 && !(this.cave[k] || this.cave[k + 1] || this.cave[k + stride] || this.cave[k + stride + 1])) continue;
        active.push(i, j);
        need[j * W + i] = need[j * W + i + 1] = need[(j + 1) * W + i] = need[(j + 1) * W + i + 1] = 1;
      }
    }
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        if (!need[j * W + i]) continue;
        const kk = j * stride + i + a, n = (j * W + i) * NZ, f = F[kk], shrink = this.girth(this.du[kk], (j - off) * cell), cave = this.cave[kk];
        const own = this.own ? this.own[(j - off) * stride + i + a] : 0, zf = own || this.front[i + a] * shrink, zb = own || this.back[i + a] * shrink;
        for (let k = 0; k < NZ; k++) {
          const z = Z0 + k * CZ, d = z > 0 ? z - zf : -z - zb;
          // well inside or well outside needs no detail (most of the grid)
          D[n + k] = k === 0 || k === NZ - 1 || (d > 0.6 && !cave) ? 1 : f < -1.35 && d < -1.7 && !cave ? -1 : this.dens(i + a, j, z, k);
        }
      }
    }
    const pos = [], nor = [], aux = [], pnt = [], idx = [];
    const pc = new THREE.Color(), cr = t.craters.filter((h) => h.x + h.r + 1 > a * cell && h.x - h.r - 1 < s.i1 * cell);
    const c = new Float32Array(8);
    const scar = t.scar;
    for (let q = 0; q < active.length; q += 2) {
      const i = active[q], j = active[q + 1];
      const n0 = (j * W + i) * NZ, n1 = n0 + NZ, n2 = ((j + 1) * W + i) * NZ, n3 = n2 + NZ;
      for (let k = 0; k < NZ - 1; k++) {
        c[0] = D[n0 + k]; c[1] = D[n1 + k]; c[2] = D[n2 + k]; c[3] = D[n3 + k];
        c[4] = D[n0 + k + 1]; c[5] = D[n1 + k + 1]; c[6] = D[n2 + k + 1]; c[7] = D[n3 + k + 1];
        let m = 0;
        for (let e = 0; e < 8; e++) if (c[e] < 0) m |= 1 << e;
        if (m === 0 || m === 255) { V[n0 + k] = -1; continue; }
        let x = 0, y = 0, z = 0, n = 0;
        for (let e = 0; e < 24; e += 2) {
          const p = EDGE[e], r = EDGE[e + 1];
          if (((m >> p) & 1) === ((m >> r) & 1)) continue;
          const u = c[p] / (c[p] - c[r]);
          x += (p & 1) + ((r & 1) - (p & 1)) * u;
          y += ((p >> 1) & 1) + (((r >> 1) & 1) - ((p >> 1) & 1)) * u;
          z += (p >> 2) + ((r >> 2) - (p >> 2)) * u;
          n++;
        }
        x = (i + a + x / n) * cell; y = (j + y / n) * cell; z = Z0 + (k + z / n) * CZ;
        let gx = (c[1] + c[3] + c[5] + c[7] - c[0] - c[2] - c[4] - c[6]) / cell, gy = (c[2] + c[3] + c[6] + c[7] - c[0] - c[1] - c[4] - c[5]) / cell, gz = (c[4] + c[5] + c[6] + c[7] - c[0] - c[1] - c[2] - c[3]) / CZ;
        const L = Math.hypot(gx, gy, gz) || 1;
        gx /= L; gy /= L; gz /= L;
        V[n0 + k] = pos.length / 3;
        pos.push(x, y - dy, z);
        nor.push(gx, gy, gz);
        // what it is made of here
        const kk = j * stride + i + a;
        const pa = this.paintCols.length ? this.paintAt(x, y - dy, pc) : 0;
        const bare = pa > 0.4 && this.paintCols.some((p) => p.kind !== 'snow' && p.kind !== 'rainbow');
        const sc = (scar[kk] + scar[kk + 1] + scar[kk + stride] + scar[kk + stride + 1]) / 4;
        let burn = 0;
        for (const h of cr) { const d = Math.hypot(h.x - x, h.y - y) - h.r; if (d < 0.9) burn = Math.max(burn, 1 - Math.max(0, d) / 0.9); }
        // tucked-in places are darker: how open is it a metre off the surface?
        const ao = clamp(0.35 + 0.65 * clamp(t.sample(x + gx * 1.1, y + gy * 1.1) + (Math.abs(gz) > 0.4 ? 1 : 0) + 0.25, 0, 1), 0, 1) * (this.cave[kk] && z < -1.4 ? 0.45 : 1);
        // a slope or an end wall is no lip: turf hangs only below level ground
        const du = this.du, l = du[kk], r = du[kk + 1], wall = F[kk - 1] >= 0 || F[kk + 2] >= 0 || F[kk] >= 0 || F[kk + 1] >= 0 ? 1 : smooth(Math.max(Math.abs(r - l), Math.abs(du[kk - 1] - l), Math.abs(du[kk + 2] - r)) / cell, 0.7, 1.5);
        aux.push(bare ? 0 : 1 - smooth(sc, 0.2, 0.6), Math.max(l, r) + (Math.abs(z) < 1.2 || Math.abs(gx) > 0.5 ? wall * 0.9 : wall * 0.3), burn, ao);
        pnt.push(pc.r, pc.g, pc.b, pa);
      }
      V[n0 + NZ - 1] = -1;
    }
    // join the points of the four cells round every edge that leaves the rock
    const at = (i, j, k) => V[(j * W + i) * NZ + k];
    const quad = (p, q, r, u) => {
      if (p < 0 || q < 0 || r < 0 || u < 0) return;
      const P = p * 3, Q = q * 3, R = r * 3, U = u * 3;
      if (nor[P + 2] < -0.55 && nor[R + 2] < -0.55 && pos[P + 2] < -2.6) return; // the far side is never seen
      // wind it to face the way its corners' normals do
      const ax = pos[R] - pos[P], ay = pos[R + 1] - pos[P + 1], az = pos[R + 2] - pos[P + 2], bx = pos[U] - pos[Q], by = pos[U + 1] - pos[Q + 1], bz = pos[U + 2] - pos[Q + 2];
      const out = (ay * bz - az * by) * (nor[P] + nor[R]) + (az * bx - ax * bz) * (nor[P + 1] + nor[R + 1]) + (ax * by - ay * bx) * (nor[P + 2] + nor[R + 2]);
      if (out < 0) idx.push(p, r, q, p, u, r); else idx.push(p, q, r, p, r, u);
    };
    for (let q = 0; q < active.length; q += 2) {
      const i = active[q], j = active[q + 1];
      if (i + a < s.i0 || j < 1) continue;
      const n0 = (j * W + i) * NZ;
      if (i < 1) continue;
      for (let k = 1; k < NZ - 1; k++) {
        const d0 = D[n0 + k] < 0;
        if (need[j * W + i + 1] && d0 !== D[n0 + NZ + k] < 0) quad(at(i, j, k), at(i, j - 1, k), at(i, j - 1, k - 1), at(i, j, k - 1));
        if (need[(j + 1) * W + i] && d0 !== D[((j + 1) * W + i) * NZ + k] < 0) quad(at(i, j, k), at(i, j, k - 1), at(i - 1, j, k - 1), at(i - 1, j, k));
        if (d0 !== D[n0 + k + 1] < 0) quad(at(i, j, k), at(i - 1, j, k), at(i - 1, j - 1, k), at(i, j - 1, k));
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3));
    g.setAttribute('aux', new THREE.BufferAttribute(new Float32Array(aux), 4));
    g.setAttribute('paint', new THREE.BufferAttribute(new Float32Array(pnt), 4));
    g.setIndex(idx);
    if (!s.mesh) {
      s.mesh = new THREE.Mesh(g, this.mat);
      s.mesh.castShadow = s.mesh.receiveShadow = true;
      this.group.add(s.mesh);
    } else { s.mesh.geometry.dispose(); s.mesh.geometry = g; }
    s.mesh.visible = idx.length > 0;
    if (idx.length) g.computeBoundingSphere();
    this.offNow = 0;
  }

  _material() {
    const th = this.g.theme, st = th.ground;
    const tones = st.rockTones || [mixc(st.dirtDark, '#8a8590', 0.35), mixc(st.dirtDark, st.pebble2 || '#8c7358', 0.45), mixc(st.dirtDark, '#a8a2a8', 0.45)].map((c) => '#' + c.getHexString());
    const kind = { strata: 1, slabs: 2, shards: 3, roots: 4, wax: 5 }[st.rock] || 0;
    const m = new THREE.MeshStandardMaterial({ roughness: st.gloss ?? 0.95, metalness: 0, side: THREE.DoubleSide });
    const U = {
      tG: { value: lib.tex.ground }, tN: { value: lib.tex.groundn }, tR: { value: lib.tex.grass },
      cGrass: { value: col(st.grass) }, cGrassD: { value: col(st.grassDark) }, cGrassL: { value: col(st.grassLight || st.grass) },
      cDirt: { value: col(st.dirt) }, cDirtD: { value: col(st.dirtDark) }, cDirtL: { value: col(st.dirtLight || st.dirt) },
      cA: { value: col(tones[0]) }, cB: { value: col(tones[1 % tones.length]) }, cC: { value: col(tones[2 % tones.length]) },
      cPeb: { value: col(st.pebble || '#b59a7a') },
    };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aux;\nattribute vec4 paint;\nvarying vec4 vAux;\nvarying vec4 vPaint;\nvarying vec3 vW;\nvarying vec3 vWN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n vAux = aux; vPaint = paint; vW = position; vWN = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D tG, tN, tR;
        uniform vec3 cGrass, cGrassD, cGrassL, cDirt, cDirtD, cDirtL, cA, cB, cC, cPeb;
        varying vec4 vAux; varying vec4 vPaint; varying vec3 vW; varying vec3 vWN;
        float hsh( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
        float nse( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
          return mix( mix( hsh( i ), hsh( i + vec2( 1, 0 ) ), f.x ), mix( hsh( i + vec2( 0, 1 ) ), hsh( i + vec2( 1, 1 ) ), f.x ), f.y ); }
        vec3 gNrm;`)
        .replace('#include <map_fragment>', `
        vec3 wn = normalize( vWN );
        vec3 bl = pow( abs( wn ), vec3( 4.0 ) ); bl /= bl.x + bl.y + bl.z;
        vec3 q = vW * 0.24;
        vec3 tz = texture2D( tG, q.xy ).rgb, tx = texture2D( tG, q.zy + 0.37 ).rgb, ty = texture2D( tG, q.xz + 0.71 ).rgb;
        vec3 T = tz * bl.z + tx * bl.x + ty * bl.y;
        T.b = texture2D( tR, q.xy * 1.1 ).r * bl.z + texture2D( tR, q.zy * 1.1 + 0.37 ).r * bl.x + texture2D( tR, q.xz * 1.1 + 0.71 ).r * bl.y;
        vec2 bz = texture2D( tN, q.xy ).rg - 0.5, bx = texture2D( tN, q.zy + 0.37 ).rg - 0.5, by = texture2D( tN, q.xz + 0.71 ).rg - 0.5;
        float big = nse( vW.xy * 0.45 + vW.z * 0.3 ), mid = nse( vW.xz * 1.3 + vW.y );
        float du = vAux.y + ( big - 0.5 ) * 0.9;
        // soil on top, thickening rock below
        float rockK = smoothstep( 0.5, 1.9, du );
        float stone = T.g * mix( 0.35, 1.0, rockK );
        vec3 soil = mix( cDirtL, cDirt, smoothstep( 0.1, 0.9, du ) );
        soil = mix( soil, cDirtD, rockK * 0.75 );
        float pick = nse( floor( vW.xy * 1.1 ) + 7.0 );
        vec3 rock = mix( cA, mix( cB, cC, smoothstep( 0.35, 0.75, big ) ), smoothstep( 0.3, 0.7, pick ) );
        ${kind === 1 ? `float bd = vW.y * 1.25 + ( nse( vW.xz * 0.35 ) - 0.5 ) * 1.6 + big * 0.5; float bi = floor( bd ), bf = fract( bd );
        vec3 strat = mix( mix( cA, cB, hsh( vec2( bi, 3.0 ) ) ), cC, step( 0.55, hsh( vec2( bi, 9.0 ) ) ) * 0.8 );
        strat *= 0.8 + 0.25 * smoothstep( 0.0, 0.16, bf ) - 0.18 * smoothstep( 0.86, 1.0, bf );
        soil = mix( soil, strat, rockK ); rock = mix( rock, strat * 1.12, 0.8 );` : ''}
        ${kind === 2 ? `float sy = vW.y * 1.7 + ( nse( vW.xy * 0.4 ) - 0.5 ) * 0.8; float si = floor( sy ), sf = fract( sy );
        float sx = ( vW.x + vW.z * 0.7 ) * 0.62 + hsh( vec2( si, 1.0 ) ) * 3.0 + ( nse( vW.xy * 1.2 ) - 0.5 ) * 0.25; float sj = floor( sx ), sg = fract( sx );
        float edge = min( smoothstep( 0.0, 0.12, sf ) * smoothstep( 1.0, 0.9, sf ), smoothstep( 0.0, 0.05, sg ) * smoothstep( 1.0, 0.95, sg ) );
        vec3 slab = mix( mix( cA, cB, hsh( vec2( si, sj ) ) ), cC, step( 0.6, hsh( vec2( sj, si + 4.0 ) ) ) ) * ( 0.55 + 0.5 * edge );
        soil = mix( soil, slab, rockK * bl.z + rockK * bl.x * 0.8 ); rock = mix( rock, slab * 1.05, 0.85 );` : ''}
        ${kind === 5 ? `soil = mix( cDirtL, cDirt, smoothstep( 0.2, 0.8, big ) ); rock = mix( soil, cC, 0.5 ); stone *= 0.25;` : ''}
        ${kind === 3 ? `float ic = abs( nse( vW.xy * 0.9 + vW.z ) - 0.5 ) * 2.0;
        soil = mix( mix( cA, cB, big ), cC, smoothstep( 0.75, 1.0, 1.0 - ic ) ); rock = soil * 1.06; stone *= 0.35;` : ''}
        vec3 base = mix( soil, mix( rock, cPeb, 0.18 + 0.25 * ( 1.0 - rockK ) ), stone );
        base *= 0.5 + 0.92 * T.r;
        // grass over the top, its edge hanging in tufts down the sides
        float lipN = nse( vec2( vW.x * 3.1 + vW.z * 2.7, vW.y * 0.6 ) ) * 0.6 + nse( vec2( vW.x * 8.0 + vW.z * 7.0, 1.0 ) ) * 0.4;
        float lip = smoothstep( 0.03, -0.03, vAux.y - 0.16 - lipN * 0.5 );
        float topK = smoothstep( 0.5, 0.7, wn.y + ( T.b - 0.6 ) * 0.4 );
        float grassK = clamp( max( topK, lip * step( -0.35, wn.y ) ) * smoothstep( 0.35, 0.65, vAux.x + ( mid - 0.5 ) * 0.3 ), 0.0, 1.0 );
        vec3 gr = mix( cGrassD, cGrass, smoothstep( 0.35, 0.68, T.b + ( mid - 0.5 ) * 0.16 ) );
        gr = mix( gr, cGrassL, smoothstep( 0.6, 0.95, T.b + ( big - 0.5 ) * 0.35 ) * 0.75 );
        gr *= mix( 0.72, 1.0, topK );
        base = mix( base, gr, grassK );
        base *= mix( 1.0, 0.72, smoothstep( 0.0, 0.22, vAux.y - 0.16 - lipN * 0.5 ) * smoothstep( 0.55, 0.22, vAux.y - 0.16 - lipN * 0.5 ) * vAux.x * ( 1.0 - topK ) ); // the lip's shadow
        vec3 pcol = vPaint.rgb * ( 0.62 + 0.55 * mix( T.r, T.b, 0.5 ) );
        // a mushroom cap has its white spots
        float capK = step( 0.5, vPaint.r ) * step( vPaint.g, 0.12 ) * smoothstep( 0.1, 0.5, wn.y );
        vec2 sc = vW.xz * 0.9 + vec2( 0.0, 0.5 * floor( vW.x * 0.9 ) ); vec2 si2 = floor( sc );
        float sr = length( ( fract( sc ) - 0.5 - 0.22 * ( vec2( hsh( si2 ), hsh( si2 + 5.0 ) ) - 0.5 ) ) ) - 0.12 - 0.17 * hsh( si2 + 9.0 );
        pcol = mix( pcol, vec3( 0.95, 0.9, 0.82 ) * ( 0.7 + 0.45 * T.b ), capK * smoothstep( 0.03, -0.02, sr ) );
        ${st.pattern === 'plank' ? `float pb = vW.y * 2.1 + 0.12 * sin( vW.x * 0.35 ); float pi0 = floor( pb ), pf = fract( pb ); float px = vW.x * 0.3 + hsh( vec2( pi0, 2.0 ) ) * 5.0;
          float topP = smoothstep( 0.6, 0.8, wn.y ); float pz = fract( vW.z * 2.1 ), pzi = floor( vW.z * 2.1 );
          float seam = mix( smoothstep( 0.0, 0.1, pf ) * smoothstep( 1.0, 0.9, pf ), smoothstep( 0.0, 0.1, pz ) * smoothstep( 1.0, 0.9, pz ), topP );
          float tone = mix( hsh( vec2( pi0, floor( px ) ) ), hsh( vec2( pzi, 4.0 ) ), topP ); float grn = nse( vec2( vW.x * 1.2, mix( vW.y, vW.z, topP ) * 14.0 ) );
          pcol = vPaint.rgb * ( 0.7 + 0.45 * tone + 0.22 * ( grn - 0.5 ) ) * ( 0.45 + 0.55 * seam ) * ( 1.0 - 0.35 * smoothstep( 0.05, 0.0, fract( px ) ) * ( 1.0 - topP ) );` : ''}
        ${st.pattern === 'brick' || st.pattern === 'block' ? `{ float sc = ${st.pattern === 'brick' ? '2.2' : '1.0'}; float ry = vW.y * sc, ri = floor( ry ), rf = fract( ry ); float rx = ( bl.x > 0.5 ? vW.z : vW.x ) * sc * ${st.pattern === 'brick' ? '0.5' : '0.55'} + 0.5 * mod( ri, 2.0 ) + 0.08 * hsh( vec2( ri, 1.0 ) ), rj = floor( rx ), rg = fract( rx );
          float ed = smoothstep( 0.0, 0.09, rf ) * smoothstep( 1.0, 0.91, rf ) * smoothstep( 0.0, 0.045, rg ) * smoothstep( 1.0, 0.955, rg ); float tn = hsh( vec2( ri, rj ) );
          vec3 br = vPaint.rgb * ( 0.72 + 0.42 * tn ) * ( 0.5 + 0.5 * ed ) * ( 0.75 + 0.4 * T.r );
          pcol = mix( br, pcol, max( smoothstep( 0.55, 0.8, wn.y ) * ${st.pattern === 'brick' ? '0.0' : '0.6'}, step( 0.4, vPaint.g ) * ${st.pattern === 'brick' ? '1.0' : '0.0'} ) ); }` : ''}
        ${th.id === 'candy' ? `{ vec2 sp = vW.xz * 2.4 + vW.y * 1.7; vec2 si9 = floor( sp ); vec2 q9 = fract( sp ) - 0.5; float an = hsh( si9 ) * 6.28; q9 = vec2( cos( an ) * q9.x + sin( an ) * q9.y, -sin( an ) * q9.x + cos( an ) * q9.y ); float on = step( 0.45, hsh( si9 + 3.0 ) ) * step( abs( q9.x ), 0.26 ) * step( abs( q9.y ), 0.075 );
          vec3 spc = hsh( si9 + 5.0 ) < 0.33 ? vec3( 1.0, 0.75, 0.1 ) : hsh( si9 + 5.0 ) < 0.66 ? vec3( 0.2, 0.65, 1.0 ) : vec3( 1.0, 1.0, 1.0 ); base = mix( base, spc, on * grassK * 0.9 ); if ( vPaint.r > 0.9 && vPaint.g < 0.35 ) pcol = mix( pcol, spc, on * smoothstep( 0.2, 0.6, wn.y ) ); }` : ''}
        base = mix( base, pcol, vPaint.a );
        // fresh soil round a crater, charred at the rim
        base = mix( base, mix( cDirtD, vec3( 0.05, 0.03, 0.02 ), 0.35 ) * ( 0.45 + 0.9 * T.r ), vAux.z * 0.8 );
        base *= vAux.w;
        ${th.id === 'volcano' ? 'float hc = abs( nse( vW.xy * 0.42 + vW.z * 0.3 ) - 0.5 ) + 0.35 * abs( nse( vW.xy * 1.3 + 4.0 ) - 0.5 ); float hot = smoothstep( 0.075, 0.0, hc ) * smoothstep( 0.6, 2.6, vAux.y ) * smoothstep( 0.35, 0.6, nse( vW.xy * 0.16 + 2.0 ) );' : ''}
        diffuseColor.rgb = base;
        float bump = mix( 1.5, 0.0, grassK ) * ( 1.0 - vPaint.a * 0.6 );
        gNrm = normalize( wn + bump * ( vec3( bz, 0.0 ) * bl.z + vec3( 0.0, bx.y, bx.x ) * bl.x + vec3( by.x, 0.0, by.y ) * bl.y ) );`)
        .replace('#include <emissivemap_fragment>', th.id === 'volcano' ? 'totalEmissiveRadiance += vec3( 1.9, 0.42, 0.05 ) * hot;' : '#include <emissivemap_fragment>')
        .replace('#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( gNrm, 0.0 ) ).xyz );');
    };
    m.customProgramCacheKey = () => 'land' + kind + (st.pattern || '') + (th.id === 'candy' ? 'c' : th.id === 'volcano' ? 'v' : '');
    return m;
  }

  // Every place on the tops: calls f(x, y, normalUp, slot) at fixed slots `gap` metres apart, so plants stay put
  // when a crater rebuilds the ground.
  eachTop(gap, f) {
    const t = this.t;
    for (const l of t.loops) {
      const n = l.length;
      for (let k = 0; k < n; k += 2) {
        const x0 = l[k], y0 = l[k + 1], x1 = l[(k + 2) % n], y1 = l[(k + 3) % n], dx = x1 - x0, dy = y1 - y0;
        const up = -dx / (Math.hypot(dx, dy) || 1);
        if (up < 0.5) continue;
        for (let s = Math.ceil(Math.min(x0, x1) / gap); s * gap < Math.max(x0, x1); s++) {
          const x = s * gap, y = y0 + (dy * (x - x0)) / dx;
          const i = clamp(Math.round(x / t.cell), 0, t.nx), j = clamp(Math.round(y / t.cell), 0, t.ny);
          if (t.scar[j * t.stride + i] || y < WORLD.SEA0 + 0.3) continue;
          f(x, y, up, s);
        }
      }
    }
  }

  eachUnder(gap, f) {
    for (const l of this.t.loops) {
      const n = l.length;
      for (let k = 0; k < n; k += 2) {
        const x0 = l[k], y0 = l[k + 1], x1 = l[(k + 2) % n], y1 = l[(k + 3) % n], dx = x1 - x0, dy = y1 - y0;
        if (dx / (Math.hypot(dx, dy) || 1) < 0.5) continue;
        for (let s = Math.ceil(Math.min(x0, x1) / gap); s * gap < Math.max(x0, x1); s++) f(s * gap, y0 + (dy * (s * gap - x0)) / dx, s);
      }
    }
  }

  dispose() {
    for (const s of this.strips) s.mesh?.geometry.dispose();
    this.mat.dispose();
    this.scene.remove(this.group);
  }
}

