// The other worlds in the round (js/worlds.js): what lies below them instead of clouds (lava, sea,
// sand, chocolate), what stands about on them, and their moving parts: balloons, a clock's hands,
// mirrors, currents, a planet's pull. Looks only. Props are put together from simple solids with
// their colours in the corners and melted into one or two meshes, so a whole fairground is a couple
// of draw calls and nothing has to be downloaded.
import * as THREE from '../../vendor/three.module.min.js';
import { col, mixc, hash, clamp, damp, windU } from './style.js';
import { WORLD } from '../terrain.js';

const PI = Math.PI, RAD = PI / 180;
const TEAM_COL = ['#f0572f', '#2f9be8'];

// ---------------------------------------------------------------- a kit of coloured solids
class Kit {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.idx = []; this.m = new THREE.Matrix4(); this.stack = []; }
  push(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
    this.stack.push(this.m.clone());
    const sc = Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s);
    this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), sc));
    return this;
  }
  pop() { this.m = this.stack.pop(); return this; }
  // shade: how much darker its foot is than its top (dark corners without a light pass)
  add(g, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1, shade = 0.28) {
    this.push(x, y, z, rx, ry, rz, s);
    const p = g.attributes.position, n = g.attributes.normal, base = this.pos.length / 3, v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(this.m), c = col(color), c2 = new THREE.Color();
    g.computeBoundingBox();
    const y0 = g.boundingBox.min.y, h = Math.max(0.001, g.boundingBox.max.y - y0), flip = this.m.determinant() < 0;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const k = 1 - shade * (1 - (v.y - y0) / h);
      v.applyMatrix4(this.m);
      this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      this.nor.push(v.x, v.y, v.z);
      if (g.attributes.color) c2.fromBufferAttribute(g.attributes.color, i); else c2.copy(c);
      this.col.push(c2.r * k, c2.g * k, c2.b * k);
    }
    const ix = g.index ? g.index.array : [...Array(p.count).keys()];
    for (let i = 0; i < ix.length; i += 3) this.idx.push(base + ix[i], base + ix[i + (flip ? 2 : 1)], base + ix[i + (flip ? 1 : 2)]);
    g.dispose();
    this.pop();
    return this;
  }
  mesh(mat) {
    if (!this.idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    return new THREE.Mesh(g, mat);
  }
}
const cyl = (a, b, h, n = 14) => new THREE.CylinderGeometry(a, b, h, n).translate(0, h / 2, 0);
const sph = (r, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);
const cube = (w, h, d) => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
const cone = (r, h, n = 12) => new THREE.ConeGeometry(r, h, n).translate(0, h / 2, 0);
const tor = (R, r, a = PI * 2, n = 22) => new THREE.TorusGeometry(R, r, 8, n, a);
const lathe = (pts, n = 18) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n);
const ext = (pts, d, bevel = 0.04) => { const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))); return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 12 }).translate(0, 0, -d / 2); };
const tube = (pts, r, n = 20, k = 7) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), n, r, k);
// stripes painted into a solid's corners: f(x, y, z) -> colour
const tint = (g, f) => { const p = g.attributes.position, c = [], k = new THREE.Color(); for (let i = 0; i < p.count; i++) { k.copy(col(f(p.getX(i), p.getY(i), p.getZ(i)))); c.push(k.r, k.g, k.b); } g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g; };
const starPts = (r, q, n = 5) => Array.from({ length: n * 2 }, (_, i) => { const a = (i / (n * 2)) * PI * 2 + PI / 2, k = i % 2 ? q : r; return [Math.cos(a) * k, Math.sin(a) * k]; });
const gearPts = (r, n, t = 0.16) => { const o = []; for (let i = 0; i < n; i++) for (const [d, k] of [[0, 1], [0.28, 1], [0.36, 1 + t], [0.72, 1 + t], [0.8, 1]]) { const a = ((i + d) / n) * PI * 2; o.push([Math.cos(a) * r * k, Math.sin(a) * r * k]); } return o; };

// ---------------------------------------------------------------- what stands about
// each: (K the lit kit, G the glowing one, q the map's own words, i a number to vary by)
const PROPS = {
  mortar(K) { // the moon rabbit's rice mortar
    K.add(lathe([[0, 0], [0.95, 0], [1.0, 0.25], [0.62, 0.7], [0.6, 0.95], [1.05, 1.5], [1.1, 1.75], [0.95, 1.75], [0.7, 1.35], [0, 1.2]]), '#a8703c');
    K.add(tor(1.04, 0.07), '#7a4c26', 0, 1.62, 0, PI / 2);
    K.push(0.15, 1.3, 0, 0, 0, -0.35).add(cyl(0.13, 0.13, 2.6), '#c89058').add(cyl(0.34, 0.3, 0.75), '#d8a468', 0, -0.05, 0).add(cyl(0.34, 0.3, 0.75), '#d8a468', 0, 2.1, 0).pop();
  },
  flag(K) { K.add(cyl(0.05, 0.05, 2.6), '#e8ecf4').add(ext([[0, 0], [1.5, 0.1], [1.5, 1.0], [0, 0.95]], 0.04, 0.01), '#ffd23f', 0.04, 1.55, 0).add(ext([[0.55, 0.32], [0.95, 0.32], [0.95, 0.66], [0.55, 0.66]], 0.08, 0.02), '#c0703a', 0, 1.55, 0).add(sph(0.09), '#ffd23f', 0, 2.62, 0); },
  lander(K, G) {
    for (const a of [0.6, 2.2, 3.9, 5.4]) K.add(cyl(0.06, 0.06, 1.9), '#c8ccd8', Math.cos(a) * 0.55, 1.5, Math.sin(a) * 0.55, Math.sin(a) * 2.6, 0, -Math.cos(a) * 2.6 + 0).add(cyl(0.3, 0.34, 0.1), '#8a90a4', Math.cos(a) * 1.45, 0, Math.sin(a) * 1.45);
    K.add(cyl(0.95, 1.05, 0.9, 8), '#e8b84c', 0, 1.05, 0).add(sph(0.92), '#f2f4fa', 0, 2.5, 0, 0, 0, 0, [1, 0.95, 1]).add(cone(0.35, 0.6), '#c8ccd8', 0, 0.55, 0, 0, 0, 0, 1);
    G.add(sph(0.3, 12, 8), '#8fe4ff', 0.3, 2.62, 0.74, 0, 0, 0, [1, 1, 0.45], 0);
    K.add(cyl(0.03, 0.03, 0.9), '#c8ccd8', 0, 3.3, 0).add(sph(0.1), '#ff5a46', 0, 4.25, 0);
  },
  rover(K) { K.add(cube(1.7, 0.3, 1.1), '#e8ecf4', 0, 0.55, 0); for (const x of [-0.65, 0, 0.65]) for (const z of [-0.6, 0.6]) K.add(new THREE.CylinderGeometry(0.28, 0.28, 0.2, 12), '#4a4e60', x, 0.28, z, PI / 2); K.add(cyl(0.05, 0.05, 1), '#c8ccd8', 0.6, 0.8, 0).add(cube(0.5, 0.28, 0.3), '#ffd23f', 0.6, 1.75, 0).add(ext([[-0.7, -0.4], [0.7, -0.4], [0.7, 0.4], [-0.7, 0.4]], 0.05, 0.01), '#3a5ab0', -0.35, 1.25, 0, -1.1); },
  moonrock(K, G, q, i) { for (let k = 0; k < 3; k++) K.add(new THREE.IcosahedronGeometry(0.4 + 0.35 * hash(i, k), 1), k % 2 ? '#a4a8ba' : '#8a8ea4', (k - 1) * 0.6, 0.2, -2.4 + hash(i, k + 5) * 0.5, k, k * 2, 0, [1, 0.8, 1]); },
  spike(K, G, q, i) { for (let k = 0; k < 5; k++) K.add(cone(0.28 + 0.2 * hash(i, k), 1 + 1.6 * hash(i, k + 4), 5), k % 2 ? '#3a2c34' : '#54424a', (k - 2) * 0.42, -0.1, -2.6 - 0.5 * hash(i, k + 9), 0, k, (k - 2) * -0.16); },
  vent() {},
  sphinx(K) {
    const s = '#e2b468', d = '#c4924a', b = '#3f74b8';
    K.push(0, 0, 0, 0, 0, 0, 1.15).add(cube(4.6, 0.35, 2), d, 0, 0, 0).add(cube(3.4, 1.25, 1.5), s, -0.4, 0.35, 0).add(cube(1.9, 0.5, 0.45), s, 1.4, 0.35, 0.5).add(cube(1.9, 0.5, 0.45), s, 1.4, 0.35, -0.5).add(sph(0.75), s, -1.7, 1.2, 0, 0, 0, 0, [1.1, 0.95, 1.05]);
    K.add(cyl(0.95, 1.15, 1.7, 8), b, 1.05, 1.25, 0, 0, 0, 0, [0.85, 1, 1.05]).add(sph(0.62), s, 1.42, 2.35, 0, 0, 0, 0, [0.9, 1.05, 0.9]).add(cyl(0.98, 0.98, 0.16, 8), '#ffd23f', 1.05, 2.5, 0, 0, 0, 0, [0.86, 1, 1.06]).add(cyl(0.98, 0.98, 0.16, 8), '#ffd23f', 1.05, 1.95, 0, 0, 0, 0, [0.9, 1, 1.1]).add(sph(0.08), '#3a2414', 1.94, 2.5, 0.22).add(sph(0.08), '#3a2414', 1.94, 2.5, -0.22).add(cube(0.14, 0.5, 0.2), b, 1.9, 1.65, 0).pop();
  },
  palm(K, G, q, i) {
    const h = 3.2 + hash(i, 1), lean = (hash(i, 2) - 0.5) * 1.6;
    K.add(tint(tube([[0, 0, 0], [lean * 0.25, h * 0.4, 0], [lean, h, 0]], 0.17, 24), (x, y) => (Math.floor(y * 4) % 2 ? '#a87848' : '#8a5c34')), '#a87848');
    for (let k = 0; k < 8; k++) { const a = (k / 8) * PI * 2; K.push(lean, h, 0, 0, a, 0).add(tube([[0, 0, 0], [0.7, 0.35, 0], [1.4, 0.05, 0], [1.85, -0.6, 0]], 0.2, 8, 5), k % 2 ? '#4fa83c' : '#6cc04c', 0, 0, 0, 0, 0, 0, [1, 1, 1.5], 0).pop(); }
    for (let k = 0; k < 3; k++) K.add(sph(0.17, 8, 6), '#8a5424', lean + Math.cos(k * 2.1) * 0.22, h - 0.2, Math.sin(k * 2.1) * 0.22);
  },
  cactus(K, G, q, i) { K.add(tube([[0, 0, 0], [0, 1.2, 0], [0, 2, 0]], 0.27, 10, 9), '#5aa050', 0, 0, -2.6).add(sph(0.27, 9, 6), '#5aa050', 0, 2, -2.6).add(tube([[0, 0.8, 0], [0.55, 0.85, 0], [0.62, 1.5, 0]], 0.17, 10, 8), '#5aa050', 0, 0, -2.6).add(sph(0.17, 8, 6), '#5aa050', 0.62, 1.5, -2.6).add(tube([[0, 1.05, 0], [-0.5, 1.1, 0], [-0.55, 1.6, 0]], 0.15, 10, 8), '#5aa050', 0, 0, -2.6).add(sph(0.14, 8, 6), '#ff7ab0', 0, 2.25, -2.6); },
  torch(K, G) { K.add(cyl(0.09, 0.06, 1.5), '#7a4c26').add(cyl(0.2, 0.13, 0.25), '#c8963c', 0, 1.45, 0); G.add(sph(0.2, 10, 8), '#ffb03c', 0, 1.9, 0, 0, 0, 0, [1, 1.7, 1], -0.5); },
  mast(K, G, q) {
    const H = 11.5 * (q.s || 1), w = 6 * (q.s || 1), C = q.team ? ['#e8f4ff', '#2f7ac8'] : ['#fff0dc', '#d8442c'];
    K.add(cyl(0.16, 0.27, H), '#7a4c26');
    for (const [y, ww, hh] of [[0.3, 1, 0.36], [0.7, 0.72, 0.24]]) {
      const W = w * ww, h0 = H * hh, y0 = H * y;
      K.add(new THREE.CylinderGeometry(0.1, 0.1, W + 0.5, 8), '#5a381e', 0, y0 + h0, 0, 0, 0, PI / 2).add(new THREE.CylinderGeometry(0.08, 0.08, W + 0.3, 8), '#5a381e', 0, y0, 0, 0, 0, PI / 2);
      const s = new THREE.PlaneGeometry(W, h0, 14, 10), p = s.attributes.position;
      for (let k = 0; k < p.count; k++) p.setZ(k, 0.75 * Math.cos((p.getX(k) / W) * PI) * Math.cos((p.getY(k) / h0) * PI) + 0.06);
      s.computeVertexNormals();
      K.add(tint(s, (x) => (Math.floor((x + W) / 0.85) % 2 ? C[0] : C[1])), C[0], 0, y0 + h0 / 2, 0, 0, 0, 0, 1, 0.12);
    }
    K.add(cyl(0.62, 0.45, 0.65, 12), '#8a5a34', 0, H * 0.96, 0).add(ext([[0, 0], [1.5, 0.35], [0, 0.75]], 0.04, 0.01), TEAM_COL[q.team || 0], 0.1, H + 0.1, 0).add(cyl(0.05, 0.05, 1.1), '#5a381e', 0, H, 0);
    for (const sx of [-1, 1]) K.add(new THREE.CylinderGeometry(0.03, 0.03, Math.hypot(H * 0.9, 3.4), 4), '#4a3018', sx * 1.7, H * 0.45, -0.3, 0, 0, sx * Math.atan2(3.4, H * 0.9));
  },
  wheel(K) { K.add(cyl(0.12, 0.16, 1.3), '#6a4224').add(tor(0.62, 0.08), '#a8703c', 0, 1.55, 0.18); for (let k = 0; k < 4; k++) K.add(new THREE.CylinderGeometry(0.045, 0.045, 1.75, 6), '#8a5a34', 0, 1.55, 0.18, 0, 0, (k * PI) / 4); K.add(sph(0.14), '#ffd23f', 0, 1.55, 0.24); },
  cannon(K, G, q) { const f = q.x < 36 ? 1 : -1; K.push(0, 0, 0, 0, f > 0 ? -0.5 : PI + 0.5, 0).add(cube(1.1, 0.32, 0.6), '#7a4c26', 0, 0.12, 0).add(lathe([[0, -0.75], [0.26, -0.7], [0.27, -0.2], [0.21, 0.5], [0.25, 0.7], [0.17, 0.72], [0.15, 0.5]]), '#3a3c48', 0.1, 0.62, 0, 0, 0, -PI / 2 + 0.12); for (const x of [-0.35, 0.35]) for (const z of [-0.34, 0.34]) K.add(new THREE.CylinderGeometry(0.17, 0.17, 0.1, 10), '#5a381e', x, 0.17, z, PI / 2); K.pop(); },
  barrel(K, G, q, i) { for (let k = 0; k < 2; k++) K.push(k * 0.95 - 0.4, 0, -k * 0.25).add(lathe([[0, 0], [0.34, 0], [0.45, 0.5], [0.34, 1], [0, 1]]), '#a8703c').add(tor(0.41, 0.035), '#4a4c58', 0, 0.26, 0, PI / 2).add(tor(0.41, 0.035), '#4a4c58', 0, 0.74, 0, PI / 2).pop(); },
  dial(K, G) {
    const R = 9.6;
    K.add(new THREE.CylinderGeometry(R, R, 0.5, 64), '#fff4da', 0, 0, -0.35, PI / 2, 0, 0, 1, 0.1).add(tor(R, 0.62, PI * 2, 72), '#c8963c').add(tor(R - 0.95, 0.09, PI * 2, 72), '#8a5a24', 0, 0, 0).add(tor(4.2, 0.09, PI * 2, 48), '#c8a468', 0, 0, 0);
    for (let k = 0; k < 60; k++) { const a = k * 6 * RAD, big = k % 5 === 0; K.push(Math.cos(a) * (R - (big ? 1.75 : 1.35)), Math.sin(a) * (R - (big ? 1.75 : 1.35)), 0, 0, 0, a).add(new THREE.BoxGeometry(big ? 1.15 : 0.35, big ? 0.36 : 0.1, 0.14), k % 15 === 0 ? '#b8442c' : '#4a3018').pop(); }
    K.add(ext(gearPts(2.6, 16), 0.3, 0.03), '#e8c878', 0, 0, -0.1);
  },
  lamppost(K, G) { K.add(cyl(0.08, 0.13, 3), '#3a3444', 0, 0, -2.5).add(tor(0.3, 0.05, PI), '#3a3444', 0.3, 3, -2.5).add(cyl(0.2, 0.14, 0.42, 6), '#3a3444', 0.6, 2.35, -2.5); G.add(sph(0.19, 8, 6), '#ffd67a', 0.6, 2.66, -2.5, 0, 0, 0, 1, 0); },
  cog(K, G, q, i) { K.add(ext(gearPts(1.5, 11), 0.35), '#c8963c', 0, 0.9, 0).add(ext(gearPts(0.8, 8), 0.4), '#a8683c', 0.4, 2.6, 0.2).add(new THREE.CylinderGeometry(0.4, 0.4, 0.5, 14), '#7a4c26', 0, 0.9, 0, PI / 2); },
  candelabra(K, G) { K.add(lathe([[0, 0], [0.5, 0], [0.2, 0.25], [0.08, 0.5], [0.08, 2.6], [0, 2.6]]), '#8a7aa8').add(tor(0.75, 0.06, PI), '#8a7aa8', 0, 2.5, 0, 0, 0, PI); for (const x of [-0.75, 0, 0.75]) { K.add(cyl(0.11, 0.11, 0.5), '#fff4e0', x, 2.6, 0); G.add(sph(0.12, 8, 6), '#ffc85c', x, 3.28, 0, 0, 0, 0, [0.8, 1.6, 0.8], 0); } },
  gothic(K, G) { const w = [[-0.7, 0], [0.7, 0], [0.7, 1.7], [0.42, 2.4], [0, 2.9], [-0.42, 2.4], [-0.7, 1.7]]; K.add(ext(w.map(([x, y]) => [x * 1.35, (y - 1.4) * 1.16 + 1.4]), 0.16), '#6a5490').add(new THREE.BoxGeometry(0.1, 2.7, 0.14), '#4a3a6a', 0, 1.4, 0.16).add(new THREE.BoxGeometry(1.4, 0.1, 0.14), '#4a3a6a', 0, 1.15, 0.16); G.add(ext(w, 0.1, 0.01), '#ffd27a', 0, 0, 0.07, 0, 0, 0, 1, 0.25); },
  grave(K, G, q, i) { K.add(ext([[-0.5, 0], [0.5, 0], [0.5, 0.8], [0.32, 1.15], [0, 1.28], [-0.32, 1.15], [-0.5, 0.8]], 0.24), '#8a86a4', 0, 0, 0, 0, 0, 0.07).add(cube(0.5, 0.1, 0.1), '#5a5674', 0, 0.75, 0.16).add(cube(0.1, 0.5, 0.1), '#5a5674', 0, 0.5, 0.16).add(ext([[-0.4, 0], [0.4, 0], [0.4, 0.6], [0, 0.95], [-0.4, 0.6]], 0.22), '#7a7694', 1.4, 0, 0.1, 0, 0, -0.1); },
  deadtree(K, G, q, i) { const c = '#4a3a54'; K.add(tube([[0, -0.2, 0], [0.1, 1.2, 0], [-0.2, 2.4, 0], [0.3, 3.8, 0]], 0.22, 16), c); for (const [y, x, h] of [[1.7, 1.5, 1], [2.3, -1.6, 1.2], [3, 1.2, 1.3], [2.7, -0.9, 1.5]]) K.add(tube([[0, y, 0], [x * 0.5, y + h * 0.3, 0.1], [x, y + h, 0]], 0.09, 10, 5), c); },
  lollipop(K, G, q, i) { const s = q.s || 1, c = [['#ff5a9c', '#fff0f6'], ['#5ac8f0', '#f0fcff'], ['#ffb43c', '#fff6dc']][i % 3]; K.push(0, 0, 0, 0, 0, 0, s).add(cyl(0.09, 0.09, 2.6), '#fffaf0'); const g = new THREE.CylinderGeometry(1.05, 1.05, 0.34, 40, 1).rotateX(PI / 2); K.add(g, c[0], 0, 3.4, 0, 0, 0, 0, 1, 0.05); for (let k = 0; k < 3; k++) K.add(tube(Array.from({ length: 12 }, (_, j) => { const u = j / 11, a = u * 3.2 + (k * PI * 2) / 3; return [Math.cos(a) * u * 0.95, Math.sin(a) * u * 0.95, 0]; }), 0.13, 26, 5), c[1], 0, 3.4, 0.17, 0, 0, 0, [1, 1, 0.4], 0); K.pop(); },
  cane(K, G, q, i) { const pts = [[0, 0, 0], [0, 1.4, 0], [0, 2.4, 0], [0.35, 3, 0], [0.95, 2.95, 0], [1.15, 2.4, 0]]; const g = tube(pts, 0.2, 44, 10), p = g.attributes.position; let n = 0; K.add(tint(g, (x, y) => { const row = Math.floor(n++ / 11); return Math.floor(row / 3) % 2 ? '#ff4a5c' : '#fff6f0'; }), '#fff', 0, 0, 0, 0, i % 2 ? PI : 0, 0, 1, 0.05); },
  gumdrop(K, G, q, i) { const C = ['#7ce07a', '#ffd24d', '#c08cff', '#ff8a5a']; for (let k = 0; k < 3; k++) K.add(lathe([[0.42, 0], [0.4, 0.3], [0.26, 0.58], [0, 0.68]]), C[(i + k) % 4], k * 0.75 - 0.75, -0.04, (hash(i, k) - 0.5) * 0.4, 0, 0, 0, 0.75 + 0.45 * hash(i, k + 3)); },
  cookie(K, G, q, i) { K.push(0, 0.95, 0, 0, 0.3, 0.1).add(new THREE.CylinderGeometry(1.1, 1.1, 0.34, 26).rotateX(PI / 2), '#d89a54'); for (let k = 0; k < 9; k++) { const a = k * 2.4, r = 0.28 + 0.6 * hash(i, k); K.add(sph(0.13, 8, 6), '#5a3018', Math.cos(a) * r, Math.sin(a) * r, 0.17, 0, 0, 0, [1, 1, 0.6]); } K.pop(); },
  coral(K, G, q, i) { const c = ['#ff7a8a', '#ffb05a', '#c88cf0', '#ff9ac0'][i % 4]; K.push(0, 0, 0, 0, hash(i, 1) * 2, 0, q.s || 1); for (let k = 0; k < 7; k++) { const a = k * 0.9, x = (k - 3) * 0.32, h = 1.1 + 1.3 * hash(i, k); K.add(tube([[x * 0.4, -0.1, 0], [x * 0.9, h * 0.5, Math.sin(a) * 0.3], [x * 1.5, h, Math.sin(a) * 0.4]], 0.15, 8, 7), c).add(sph(0.2, 8, 6), mixHex(c, '#ffffff', 0.35), x * 1.5, h, Math.sin(a) * 0.4); } K.pop(); },
  kelp(K, G, q, i) { for (let k = 0; k < 5; k++) { const x = (k - 2) * 0.35, h = 2 + 2.2 * hash(i, k), pts = Array.from({ length: 7 }, (_, j) => [x + Math.sin(j * 1.1 + k) * 0.22, (h * j) / 6, (hash(i, k + 6) - 0.5) * 0.6]); K.add(tube(pts, 0.13, 16, 5), k % 2 ? '#2f9a6a' : '#4cb87a', 0, 0, 0, 0, 0, 0, [1, 1, 0.5]); } },
  shell(K, G, q, i) { K.push(0, 0.12, 0, -0.35, 0, 0); for (let k = -3; k <= 3; k++) K.add(cone(0.16, 0.95, 7), k % 2 ? '#ffc8b4' : '#fff0e4', 0, 0, 0, 0, 0, k * -0.3, [1, 1, 0.5]); K.add(sph(0.2, 10, 8), '#ffffff', 0, 0.16, 0.24).pop().add(ext(starPts(0.42, 0.2), 0.12), '#ff9a4a', 1.1, 0.12, 0.1, -PI / 2 + 0.3); },
  lantern(K, G, q) { K.add(cyl(0.02, 0.02, 0.5), '#3a2a20', 0, 0.55, 0).add(cyl(0.2, 0.2, 0.1, 10), '#c8963c', 0, 0.5, 0).add(cyl(0.2, 0.2, 0.1, 10), '#c8963c', 0, -0.12, 0); G.add(sph(0.33, 12, 8), '#ff6a4a', 0, 0.22, 0, 0, 0, 0, [1, 0.95, 1], -0.3); },
  ring(K, G, q) { K.push(0, 0, 0, 1.2, 0, 0.32).add(tint(new THREE.RingGeometry(q.r * 0.82, q.r * 1.32, 72, 5), (x, y) => { const r = Math.hypot(x, y) / q.r; return r > 1.2 ? '#ffe9a8' : r > 1.08 ? '#f0a8d0' : r > 0.98 ? '#ffd0e8' : r > 0.9 ? '#b890f0' : '#ffe9a8'; }), '#ffe9a8', 0, 0, 0, 0, 0, 0, 1, 0).pop(); },
  telescope(K) { for (const a of [0, 2.1, 4.2]) K.add(new THREE.CylinderGeometry(0.05, 0.05, 1.7, 6), '#8a5a34', Math.cos(a) * 0.35, 0.75, Math.sin(a) * 0.35, Math.sin(a) * -0.45, 0, Math.cos(a) * 0.45); K.push(0, 1.6, 0, 0, 0, -0.9).add(cyl(0.3, 0.2, 1.5), '#3a5ab0', 0, -0.5, 0).add(cyl(0.34, 0.34, 0.16), '#ffd23f', 0, 0.95, 0).add(cyl(0.22, 0.22, 0.12), '#ffd23f', 0, -0.55, 0).pop(); },
  rocket(K, G) { K.push(0, 0.3, 0, 0, 0, -0.08).add(lathe([[0, 0.2], [0.5, 0.2], [0.72, 1.1], [0.62, 2.2], [0.3, 3.1], [0, 3.5]]), '#f6f2ff').add(lathe([[0.63, 2.2], [0.32, 3.12], [0, 3.55]]), '#ff5a6e', 0, 0.02, 0, 0, 0, 0, 1.03).add(tor(0.27, 0.07), '#ffd23f', 0, 1.7, 0.64); for (const a of [0.3, 2.4, 4.5]) K.push(0, 0, 0, 0, a, 0).add(ext([[0.45, 0.9], [1.15, 0.1], [1.15, -0.3], [0.45, 0.2]], 0.1), '#ff5a6e').pop(); G.add(sph(0.23, 10, 8), '#8fe4ff', 0, 1.7, 0.6, 0, 0, 0, [1, 1, 0.5], 0); K.pop(); },
  starflower(K, G, q, i) { for (let k = 0; k < 4; k++) { const x = (k - 1.5) * 0.55, h = 0.8 + hash(i, k); K.add(tube([[x * 0.6, 0, 0], [x, h * 0.6, 0], [x * 1.1, h, 0]], 0.05, 8, 5), '#5ac0a0'); G.add(ext(starPts(0.3, 0.13), 0.08, 0.03), k % 2 ? '#fff0a0' : '#ffb8e8', x * 1.1, h, 0.05, 0, 0, k, 1, 0); } },
  tent(K, G, q, i) { const C = q.x < 36 ? ['#ff5a5a', '#fff4e4'] : ['#3f9be8', '#fff4e4'], n = 20; const st = (g) => tint(g, (x, y, z) => (Math.floor(((Math.atan2(z, x) + PI) / (PI * 2)) * n + 0.01) % 2 ? C[0] : C[1])); K.add(st(new THREE.CylinderGeometry(1.75, 1.75, 1.7, n, 1).toNonIndexed().translate(0, 0.85, 0)), C[0]).add(st(new THREE.ConeGeometry(2.15, 1.7, n, 1).toNonIndexed().translate(0, 2.5, 0)), C[0], 0, 0, 0, 0, 0, 0, 1, 0.1).add(ext([[-0.42, 0], [0.42, 0], [0, 1.3]], 0.1, 0), '#4a2438', 0, 0, 1.74).add(cyl(0.05, 0.05, 0.9), '#fff', 0, 3.3, 0).add(ext([[0, 0], [0.8, 0.2], [0, 0.4]], 0.03, 0.01), '#ffd23f', 0, 3.8, 0); },
  bunting(K) { K.add(cyl(0.07, 0.07, 3.2), '#ffffff', -2.4, 0, 0).add(cyl(0.07, 0.07, 3.2), '#ffffff', 2.4, 0, 0); const C = ['#ff5a7a', '#ffd23f', '#5ac8f0', '#7ce07a']; for (let k = 0; k <= 8; k++) { const u = k / 8, x = -2.4 + 4.8 * u, y = 3.1 - Math.sin(u * PI) * 0.7; K.add(ext([[-0.2, 0], [0.2, 0], [0, -0.45]], 0.03, 0.01), C[k % 4], x, y, 0, 0, 0, 0, 1, 0).add(sph(0.09, 6, 5), '#ffffff', x, y, 0); } },
  honeypot(K, G) { K.add(lathe([[0, 0], [0.6, 0], [0.92, 0.5], [0.88, 1], [0.6, 1.3], [0.7, 1.45], [0.55, 1.45], [0, 1.35]]), '#d8763c').add(lathe([[0.62, 1.36], [0.74, 1.3], [0.86, 1.05], [0.8, 0.92], [0.66, 1.25]]), '#ffc83c').add(sph(0.52, 12, 6), '#ffc83c', 0, 1.36, 0, 0, 0, 0, [1, 0.3, 1]).push(0.2, 1.3, 0, 0, 0, -0.4).add(cyl(0.06, 0.06, 1.4), '#a8703c'); for (let k = 0; k < 4; k++) K.add(tor(0.17, 0.05, PI * 2, 12), '#a8703c', 0, -0.2 + k * 0.1, 0, PI / 2); K.pop(); },
  windsock(K) { K.add(cyl(0.07, 0.09, 3.6), '#ffffff'); for (let k = 0; k < 5; k++) K.add(new THREE.CylinderGeometry(0.36 - k * 0.045, 0.32 - k * 0.045, 0.42, 12, 1, true).rotateZ(PI / 2), k % 2 ? '#ffffff' : '#ff6a3c', 0.35 + k * 0.42, 3.5 - k * 0.05, 0, 0, PI, 0, 1, 0); },
};
const mixHex = (a, b, t) => '#' + mixc(a, b, t).getHexString();

// the little house by each home, one for each world, and the side's flag on its pole
const HOMES = {
  dome(K, G, c) { K.add(new THREE.SphereGeometry(1.7, 20, 10, 0, PI * 2, 0, PI / 2), '#eef2fa').add(tor(1.68, 0.12), c, 0, 0.1, 0, PI / 2).add(new THREE.CylinderGeometry(0.62, 0.62, 0.9, 14).rotateX(PI / 2), '#c8d0e0', 0, 0.55, 1.45).add(tor(0.62, 0.1), c, 0, 0.55, 1.9); G.add(sph(0.3, 10, 8), '#ffe08a', 0.75, 1.05, 1.18, 0, 0, 0, [1, 1, 0.5], 0); },
  hut(K, G, c) { K.add(cyl(1.35, 1.5, 1.7, 12), '#8a5a3c').add(cone(2.15, 1.9, 12), '#6a4030', 0, 1.6, 0).add(tor(1.75, 0.13), c, 0, 1.75, 0, PI / 2).add(ext([[-0.4, 0], [0.4, 0], [0.4, 0.9], [0, 1.2], [-0.4, 0.9]], 0.12), '#2e1a14', 0, 0, 1.44); G.add(sph(0.22, 8, 6), '#ffb04a', 0.85, 1.05, 1.12, 0, 0, 0, 1, 0); },
  tent(K, G, c) { const n = 8, st = (g) => tint(g, (x, y, z) => (Math.floor(((Math.atan2(z, x) + PI) / (PI * 2)) * 16) % 2 ? c : '#fff4dc')); K.add(st(new THREE.ConeGeometry(1.9, 2.7, 16, 1).toNonIndexed().translate(0, 1.35, 0)), c, 0, 0, 0, 0, 0, 0, 1, 0.1).add(ext([[-0.5, 0], [0.5, 0], [0, 1.6]], 0.1, 0), '#5a341c', 0, 0, 1.55, -0.55).add(sph(0.16, 8, 6), '#ffd23f', 0, 2.75, 0); void n; },
  cake(K, G, c) { K.add(cyl(1.6, 1.6, 0.95, 24), '#e8a860').add(cyl(1.68, 1.68, 0.28, 24), '#fff4f8', 0, 0.85, 0).add(cyl(1.1, 1.1, 0.8, 20), '#f0b878', 0, 1.1, 0).add(cyl(1.17, 1.17, 0.26, 20), c, 0, 1.8, 0).add(sph(0.3, 10, 8), '#ff3c50', 0, 2.3, 0).add(ext([[-0.36, 0], [0.36, 0], [0.36, 0.55], [0, 0.82], [-0.36, 0.55]], 0.12), '#6a3418', 0, 0, 1.58); for (let k = 0; k < 8; k++) K.add(sph(0.17, 8, 6), '#ffffff', Math.cos(k * 0.785) * 1.5, 1.14, Math.sin(k * 0.785) * 1.5); },
  shellhouse(K, G, c) { for (let k = 0; k < 5; k++) K.add(sph(1.3 - k * 0.24, 14, 9), k % 2 ? '#ffd8c4' : '#ffb49c', 0.32 * k - 0.3, 0.75 + k * 0.62, 0, 0, 0, 0, [1, 0.72, 1]); K.add(tor(0.5, 0.12), c, 0, 0.7, 1.28).add(new THREE.CylinderGeometry(0.46, 0.46, 0.1, 16).rotateX(PI / 2), '#3a2a4a', 0, 0.7, 1.26); G.add(sph(0.16, 8, 6), '#c8fff4', 0.75, 1.35, 0.92, 0, 0, 0, 1, 0); },
};

// ---------------------------------------------------------------- what lies below
const SURFACE = {
  lava: { a: '#ffd86a', b: '#ff5a14', c: '#5a140a', wave: 0.12, body: `float t = uTime * 0.12; vec2 p = w * 0.16; float n1 = fb( p + vec2( t, -t * 0.6 ) ), n2 = fb( p * 2.3 - vec2( t * 0.7, t ) + n1 * 1.4 );
      float crust = smoothstep( 0.36, 0.5, n2 ); c = mix( A, B, smoothstep( 0.12, 0.38, n2 ) ); c = mix( c, C, crust * 0.93 ); c += B * 0.5 * smoothstep( 0.06, 0.0, abs( n2 - 0.4 ) );` },
  sea: { a: '#c8fff4', b: '#28a4cc', c: '#0f5c94', wave: 0.22, body: `float t = uTime * 0.35; float n1 = fb( w * vec2( 0.09, 0.2 ) + vec2( t * 0.5, t * 0.2 ) ), n2 = fb( w * vec2( 0.34, 0.75 ) - vec2( t * 0.4, t * 0.25 ) );
      c = mix( C, B, smoothstep( 0.3, 0.7, n1 ) ); float r = fb( w * vec2( 0.5, 1.5 ) + vec2( t * 0.6, -t * 0.4 ) ); c = mix( c, mix( B, A, 0.45 ), smoothstep( 0.5, 0.75, n2 ) * 0.5 ); c = mix( c, A, smoothstep( 0.05, 0.0, abs( r - 0.5 ) ) * smoothstep( 0.5, 0.75, n2 ) * 0.7 );` },
  choco: { a: '#d89a68', b: '#8a4e2c', c: '#54280f', wave: 0.1, body: `float t = uTime * 0.1; float n1 = fb( w * vec2( 0.1, 0.24 ) + vec2( t, t * 0.4 ) ); c = mix( C, B, smoothstep( 0.25, 0.65, n1 ) ); c = mix( c, A, smoothstep( 0.6, 0.7, n1 ) * 0.6 );` },
  honey: { a: '#fff0a8', b: '#ffb42c', c: '#d07c10', wave: 0.08, body: `float t = uTime * 0.08; float n1 = fb( w * vec2( 0.09, 0.2 ) + vec2( t, -t * 0.5 ) ), n2 = fb( w * vec2( 0.2, 0.5 ) - t + n1 * 1.3 ); c = mix( C, B, smoothstep( 0.2, 0.62, n1 ) ); c = mix( c, A, smoothstep( 0.6, 0.72, n2 ) * 0.6 );` },
  sand: { a: '#fff0c4', b: '#eec684', c: '#c08c48', wave: 0, body: `float n1 = fb( w * vec2( 0.07, 0.13 ) ), r = sin( w.y * 2.6 + n1 * 14.0 + w.x * 0.5 + uTime * 0.05 ); c = mix( C, B, smoothstep( 0.2, 0.6, n1 ) ); c = mix( c, A, smoothstep( 0.2, 1.0, r ) * 0.3 + smoothstep( 0.55, 0.8, n1 ) * 0.5 );` },
  dust: { a: '#d8dce8', b: '#9a9fb6', c: '#5c6078', wave: 0, body: `float n1 = fb( w * vec2( 0.08, 0.14 ) ); vec2 q = w * 0.17; vec2 iq = floor( q ); float r = length( fract( q ) - 0.5 - 0.25 * ( vec2( h( iq ), h( iq + 7.0 ) ) - 0.5 ) ), R = 0.12 + 0.2 * h( iq + 3.0 );
      c = mix( C, B, smoothstep( 0.15, 0.6, n1 ) ); c = mix( c, A, smoothstep( 0.5, 0.8, n1 ) * 0.6 ); float on = step( 0.45, h( iq + 11.0 ) ); c = mix( c, C, on * smoothstep( R, R * 0.7, r ) * 0.6 ); c = mix( c, A, on * smoothstep( 0.07, 0.0, abs( r - R ) ) * 0.4 );` },
  seabed: { a: '#e8fff0', b: '#9ad0bc', c: '#3a8c94', wave: 0, body: `float n1 = fb( w * vec2( 0.08, 0.16 ) ); c = mix( C, B, smoothstep( 0.2, 0.7, n1 ) ); float t = uTime * 0.4; float k = abs( fb( w * 0.42 + t * 0.3 ) - fb( w * 0.42 + 9.0 - t * 0.25 ) ); c += A * 0.42 * smoothstep( 0.07, 0.0, k );` },
};

export function hasSurface(kind) { return !!SURFACE[kind]; }

export class Surface {
  constructor(scene, kind, fog) {
    const S = SURFACE[kind], g = new THREE.PlaneGeometry(420, 190, S.wave ? 90 : 1, S.wave ? 40 : 1).rotateX(-PI / 2).translate(WORLD.W / 2, 0, -58);
    this.U = { uTime: windU.uTime, A: { value: col(S.a) }, B: { value: col(S.b) }, C: { value: col(S.c) }, fogc: { value: fog } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.U, transparent: true,
      vertexShader: `uniform float uTime; varying vec2 w; varying float vd; void main() { vec4 p = modelMatrix * vec4( position, 1.0 ); w = p.xz; p.y += ${S.wave.toFixed(2)} * ( sin( p.x * 0.55 + uTime * 1.3 ) + sin( p.z * 0.8 + p.x * 0.2 + uTime * 1.7 ) ); vec4 v = viewMatrix * p; vd = -v.z; gl_Position = projectionMatrix * v; }`,
      fragmentShader: `uniform float uTime; uniform vec3 A, B, C, fogc; varying vec2 w; varying float vd;
        float h( vec2 p ) { return fract( sin( dot( p, vec2( 41.3, 289.1 ) ) ) * 45758.5 ); }
        float n( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h( i ), h( i + vec2( 1, 0 ) ), f.x ), mix( h( i + vec2( 0, 1 ) ), h( i + vec2( 1, 1 ) ), f.x ), f.y ); }
        float fb( vec2 p ) { return n( p ) * 0.55 + n( p * 2.1 + 3.7 ) * 0.3 + n( p * 4.3 + 9.1 ) * 0.15; }
        void main() { vec3 c; ${S.body}
          c = mix( c, fogc, smoothstep( 60.0, 150.0, vd ) * 0.8 );
          gl_FragColor = vec4( c, 1.0 - smoothstep( 95.0, 150.0, vd ) );
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.renderOrder = -10;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.scene = scene;
  }
  sync() { this.mesh.position.y = WORLD.SEA; }
  dispose() { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

// ---------------------------------------------------------------- the stage
export class Stage {
  constructor(game, scene, land, low) {
    this.g = game;
    this.land = land;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.scene = scene;
    this.own = [];
    this.sets = [];
    const th = game.theme;
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide });
    this.glow = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    this.own.push(this.mat, this.glow);
    this.items = (game.land.props || []).map((q, i) => ({ q, i, x: q.x, z: q.z ?? 0, y: null }));
    if (th.world) game.forest.homes.forEach((h, i) => this.items.push({ q: { kind: 'home', team: h.team, x: h.x, flip: h.facing < 0 }, i, x: h.x, z: -2.3, y: null }));
    this.live = [];
    this._live();
    this.build();
  }

  liftOf(x) { const t = this.g.terrain; return t.lifts.findIndex((l) => x > l.i0 * t.cell && x < l.i1 * t.cell); }

  // Where a prop stands now: on the ground at its own depth, wherever a crater has left it.
  _seat(it) {
    const t = this.g.terrain, k = this.liftOf(it.x), off = k >= 0 ? t.lifts[k].off * t.cell : 0;
    if (it.q.y != null) return it.q.y; // hung in the air
    const y = t.surfaceY(it.x);
    return y < WORLD.SEA0 + 0.2 ? null : (this.land.topAt(it.x, y, clamp(it.z, -3, 2.4)) ?? y) - off;
  }

  build() {
    for (const s of this.sets) { this.group.remove(s.a, s.b); s.a?.geometry.dispose(); s.b?.geometry.dispose(); }
    this.sets = [];
    const by = new Map();
    for (const it of this.items) {
      const f = it.q.kind === 'home' ? null : PROPS[it.q.kind];
      if (!f && it.q.kind !== 'home') continue;
      it.y = this._seat(it);
      if (it.y == null || (it.y0 ??= it.y) - it.y > 1.6) { it.gone = true; continue; }
      const k = this.liftOf(it.x);
      if (!by.has(k)) by.set(k, [new Kit(), new Kit()]);
      const [K, G] = by.get(k);
      for (const Q of [K, G]) Q.push(it.x, it.y - 0.06, it.z, 0, 0, 0, it.q.flip && it.q.kind !== 'mast' ? [-1, 1, 1] : 1);
      if (f) f(K, G, it.q, it.i); else this._home(K, G, it.q);
      K.pop(); G.pop();
    }
    for (const [k, [K, G]] of by) {
      const a = K.mesh(this.mat), b = G.mesh(this.glow);
      if (a) { a.castShadow = a.receiveShadow = true; this.group.add(a); }
      if (b) this.group.add(b);
      this.sets.push({ k, a, b });
    }
  }

  _home(K, G, q) {
    const th = this.g.theme, c = TEAM_COL[q.team], f = HOMES[th.homes];
    f?.(K, G, c);
    const x = f ? 1.9 : 0;
    K.add(cyl(0.07, 0.09, 4.4), '#8a5a34', x, 0, -0.3).add(ext([[0, 0], [1.7, 0.45], [0, 0.95]], 0.05, 0.02), c, x + 0.08, 3.3, -0.3, 0, 0, 0, 1, 0.1).add(sph(0.13, 8, 6), '#ffd23f', x, 4.45, -0.3);
  }

  // after a crater: props that have lost their footing go with it
  reground() {
    let moved = false;
    for (const it of this.items) { if (it.gone || it.q.y != null) continue; const y = this._seat(it); if (y == null || Math.abs(y - it.y) > 0.25) moved = true; }
    if (moved) this.build();
  }

  // ---------------------------------------------------------------- moving parts
  _live() {
    const g = this.g, G = g.gadgets, L = g.laws, add = (o) => { this.group.add(o); return o; };
    const solid = (K) => { const m = K.mesh(this.mat); m.castShadow = true; m.receiveShadow = true; return m; };
    for (const b of G.balloons) {
      const grp = add(new THREE.Group()), K = new Kit(), c = [b.color, '#fff6e8'];
      const s = tint(new THREE.SphereGeometry(b.r, 24, 14).toNonIndexed(), (x, y, z) => (Math.floor(((Math.atan2(z, x) + PI) / (PI * 2)) * 8) % 2 ? c[0] : c[1]));
      const p = s.attributes.position;
      for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) { const k = 1 + 0.28 * (p.getY(i) / b.r) ** 2; p.setY(i, p.getY(i) * k); }
      s.computeVertexNormals();
      K.add(s, c[0], 0, 0, 0, 0, 0, 0, 1, 0.12).add(tor(b.r * 0.3, 0.1), '#8a5a34', 0, -b.r * 1.22, 0, PI / 2);
      const t = g.terrain.surfaceY(b.x), h = b.y - b.r * 1.22 - t; // ropes down to the island
      for (const [dx, dz] of [[-0.9, 0.9], [0.9, 0.9], [-0.9, -1.2], [0.9, -1.2]]) K.add(new THREE.CylinderGeometry(0.035, 0.035, Math.hypot(h, dx, dz), 4), '#8a6a44', dx * 0.6, -b.r * 1.22 - h / 2, dz * 0.6, -dz / h * 0.9, 0, dx / h * 0.9);
      grp.add(solid(K));
      this.live.push({ kind: 'balloon', b, grp });
    }
    for (const h of G.hands) {
      const K = new Kit(), tip = h.len - (h.tail || 0), w = h.w;
      K.add(ext([[-(h.tail || 0), -w * 0.34], [0, -w * 0.5], [tip * 0.72, -w * 0.4], [tip * 0.74, -w * 0.95], [tip, 0], [tip * 0.74, w * 0.95], [tip * 0.72, w * 0.4], [0, w * 0.5], [-(h.tail || 0), w * 0.34]], 1.1, 0.08), h.len > 8 ? '#4a3a6a' : '#b8442c').add(new THREE.CylinderGeometry(w * 0.95, w * 0.95, 1.6, 22).rotateX(PI / 2), '#e8b84c');
      const m = add(solid(K));
      m.position.set(h.x, h.y, 0);
      this.live.push({ kind: 'hand', h, m, a: h.a });
    }
    const HUE = ['#ff5fb0', '#3cc4ff', '#ffc23c'];
    L.doors.forEach((d, i) => { for (const [k, [x, y]] of [d.a, d.b].entries()) {
      const K = new Kit(), grp = add(new THREE.Group());
      K.add(tor(d.r * 1.02, 0.24, PI * 2, 36), HUE[i % 3], 0, 0, 0, 0, 0, 0, [1, 1, 1.4], 0.1).add(tor(d.r * 1.02, 0.12, PI * 2, 36), '#ffe9a8', 0, 0, 0.26);
      for (let q = 0; q < 8; q++) K.add(sph(0.2, 8, 6), '#ffe9a8', Math.cos(q * 0.785) * d.r * 1.12, Math.sin(q * 0.785) * d.r * 1.12, 0.1);
      const wing = k ? -1 : 1;
      for (const s of [-1, 1]) K.add(ext([[0, 0], [0.8, 0.5], [1.3, 0.2], [0.9, -0.1], [1.0, -0.5], [0.3, -0.35]], 0.12, 0.04), '#ffffff', s * d.r * 1.15, 0.2, -0.1, 0, s < 0 ? PI : 0, 0, 1, 0.1);
      void wing;
      grp.add(solid(K));
      const U = { uTime: windU.uTime, c: { value: col(HUE[i % 3]) }, k: { value: 0 } }, geo = new THREE.CircleGeometry(d.r, 40);
      const mat = new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, uniforms: U, vertexShader: 'varying vec2 v; void main() { v = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
        fragmentShader: `uniform float uTime, k; uniform vec3 c; varying vec2 v; void main() { float r = length( v ), a = atan( v.y, v.x ); float s = sin( a * 3.0 + r * 9.0 - uTime * 3.0 ) * 0.5 + 0.5; vec3 q = mix( c * 0.55, mix( c, vec3( 1.0 ), 0.75 ), s * ( 1.0 - r ) + 0.25 * smoothstep( 0.7, 1.0, r ) + k * 0.6 ); gl_FragColor = vec4( q, 0.82 + 0.18 * s );
          #include <colorspace_fragment>
        }` });
      grp.add(new THREE.Mesh(geo, mat));
      this.own.push(geo, mat);
      grp.position.set(x, y, 0);
      this.live.push({ kind: 'door', grp, U, y });
    } });
    // currents: long pale streaks running the way the water goes
    for (const w of L.winds) {
      const n = 46, geo = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1, 18, 1), s = [];
      geo.index = q.index; geo.setAttribute('position', q.attributes.position); geo.setAttribute('uv', q.attributes.uv);
      for (let i = 0; i < n; i++) s.push(hash(i, 31), hash(i, 32), hash(i, 33), hash(i, 34));
      geo.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(s), 4));
      geo.instanceCount = n;
      const x0 = Math.max(-4, w.box[0]), y0 = Math.max(6, w.box[1]), x1 = Math.min(WORLD.W + 4, w.box[2]), y1 = Math.min(32, w.box[3]);
      const U = { uTime: windU.uTime, run: { value: 0 }, box: { value: new THREE.Vector4(x0, y0, x1, y1) }, c: { value: col(w.box[1] > 5 ? '#ffffff' : '#b4fff0') }, sgn: { value: 1 } };
      const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: U,
        vertexShader: `attribute vec4 seed; uniform float uTime, run, sgn; uniform vec4 box; varying vec2 vu; void main() { float W = box.z - box.x; float x = box.x + mod( seed.x * W + run * ( 0.75 + seed.w * 0.5 ), W ); float L = 3.0 + seed.w * 4.0;
          vec3 p = vec3( x + position.x * L, mix( box.y + 0.8, box.w, seed.y ), mix( -5.0, 2.6, seed.z ) ); p.y += sin( p.x * 0.5 + seed.x * 6.28 + uTime * 0.8 ) * 0.35; float head = sgn > 0.0 ? uv.x : 1.0 - uv.x; p.y += position.y * mix( 0.03, 0.16, head ); vu = vec2( head, uv.y ); gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 ); }`,
        fragmentShader: 'uniform vec3 c; varying vec2 vu; void main() { gl_FragColor = vec4( c, 0.42 * smoothstep( 0.0, 0.75, vu.x ) * smoothstep( 1.0, 0.93, vu.x ) ); \n#include <colorspace_fragment>\n }' });
      const m = add(new THREE.Mesh(geo, mat));
      m.frustumCulled = false; m.renderOrder = 12;
      this.own.push(geo, q, mat);
      this.live.push({ kind: 'wind', w, U });
    }
    // a planet's pull: rings closing in on it
    for (const w of L.wells) for (let k = 0; k < 3; k++) {
      const geo = new THREE.RingGeometry(0.975, 1, 72), mat = new THREE.MeshBasicMaterial({ color: '#e8d0ff', transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, fog: false });
      const m = add(new THREE.Mesh(geo, mat));
      m.position.set(w.x, w.y, 0);
      this.own.push(geo, mat);
      this.live.push({ kind: 'pull', w, m, k });
    }
    for (const it of this.items) {
      const q = it.q;
      if (q.kind === 'ferris') {
        const K = new Kit(), R = 7.4, base = new Kit(), wheel = add(new THREE.Group()), C = ['#ff5a7a', '#ffd23f', '#5ac8f0', '#7ce07a', '#c08cff', '#ff9a4a'];
        for (const z of [-0.6, 0.6]) K.add(tor(R, 0.14, PI * 2, 48), '#ffffff', 0, 0, z).add(tor(R * 0.55, 0.09, PI * 2, 36), '#ffd0e0', 0, 0, z);
        for (let k = 0; k < 12; k++) K.add(new THREE.BoxGeometry(R * 2, 0.12, 0.12), k % 2 ? '#ffffff' : '#ff9ac0', 0, 0, k % 2 ? 0.6 : -0.6, 0, 0, (k * PI) / 12);
        K.add(new THREE.CylinderGeometry(0.7, 0.7, 1.8, 18).rotateX(PI / 2), '#ffd23f');
        wheel.add(solid(K));
        const cabs = [];
        for (let k = 0; k < 10; k++) { const Q = new Kit(); Q.add(cyl(0.62, 0.5, 0.75, 10), C[k % 6], 0, -1.15, 0).add(cone(0.78, 0.5, 10), '#fff6ea', 0, -0.1, 0).add(cyl(0.05, 0.05, 0.7), '#ffffff', 0.5, -0.5, 0).add(cyl(0.05, 0.05, 0.7), '#ffffff', -0.5, -0.5, 0); const m = solid(Q); wheel.add(m); cabs.push(m); }
        wheel.position.set(it.x, q.y + 9.4, it.z);
        for (const s of [-1, 1]) base.add(new THREE.CylinderGeometry(0.2, 0.3, 10.4, 8), '#e8f0fa', s * 2, 4.7, 0, 0, 0, s * 0.4);
        const bm = add(solid(base));
        bm.position.set(it.x, q.y, it.z);
        this.live.push({ kind: 'ferris', wheel, cabs, R });
      } else if (q.kind === 'bee') {
        const K = new Kit(), W = new Kit();
        K.add(sph(0.62, 14, 10), '#ffc83c', 0, 0, 0, 0, 0, 0, [1.2, 1, 1]); for (const x of [-0.25, 0.2]) K.add(tor(0.6, 0.11, PI * 2, 18), '#4a2e14', x, 0, 0, 0, PI / 2, 0, [0.95, 0.95, 1]);
        K.add(sph(0.42, 12, 9), '#ffd86a', 0.82, 0.1, 0).add(sph(0.09, 8, 6), '#2a180c', 1.12, 0.2, 0.2).add(sph(0.09, 8, 6), '#2a180c', 1.12, 0.2, -0.2).add(cone(0.12, 0.35, 8), '#4a2e14', -0.72, 0, 0, 0, 0, PI / 2);
        W.add(sph(0.42, 10, 6), '#ffffff', 0, 0.1, 0.42, 0.4, 0, 0, [0.7, 0.12, 1.2], 0).add(sph(0.42, 10, 6), '#ffffff', 0, 0.1, -0.42, -0.4, 0, 0, [0.7, 0.12, 1.2], 0);
        const grp = add(new THREE.Group()), wing = W.mesh(this.mat);
        wing.position.y = 0.55;
        grp.add(solid(K), wing);
        this.live.push({ kind: 'bee', grp, wing, x: it.x, y: q.y, z: -2.5 - (it.i % 3), i: it.i });
      } else if (q.kind === 'piston') {
        const K = new Kit();
        K.add(cyl(0.7, 0.7, 14, 14), '#e8f0fa').add(tor(0.72, 0.12), '#ff5a7a', 0, 13.5, 0, PI / 2);
        for (let k = 0; k < 14; k++) K.add(cyl(0.73, 0.73, 0.5, 14), k % 2 ? '#ffd23f' : '#ff5a7a', 0, k, 0);
        const m = add(solid(K));
        this.live.push({ kind: 'piston', m, x: it.x });
      } else if (q.kind === 'vent') {
        const mat = new THREE.MeshBasicMaterial({ color: '#ff9a2c', fog: false }), geo = new THREE.CylinderGeometry(1.9, 1.9, 0.1, 24), m = add(new THREE.Mesh(geo, mat)), light = add(new THREE.PointLight('#ff7a2a', 60, 16, 1.8));
        this.own.push(mat, geo);
        this.live.push({ kind: 'vent', m, light, x: it.x });
      }
    }
  }

  sync(dt) {
    const g = this.g, t = g.time, G = g.gadgets, ease = (k) => (k >= 0 ? g.terrain.lifts[k].off * g.terrain.cell + G.ease(k) : 0);
    for (const s of this.sets) if (s.k >= 0) { const y = ease(s.k); if (s.a) s.a.position.y = y; if (s.b) s.b.position.y = y; }
    for (const o of this.live) {
      if (o.kind === 'balloon') {
        const b = o.b;
        if (b.popped) { if (!o.dead) { o.dead = 0.0001; } o.dead += dt; o.grp.scale.setScalar(Math.max(0.001, 1 + 0.35 * Math.sin(Math.min(1, o.dead * 9) * PI) - Math.min(1, o.dead * 9))); o.grp.visible = o.dead < 0.12; continue; }
        o.dead = 0; o.grp.visible = true; o.grp.scale.setScalar(1);
        o.grp.position.set(b.x, b.y + G.ease(b.lift) + Math.sin(t * 1.1 + b.ph) * 0.12, 0);
        o.grp.rotation.z = Math.sin(t * 0.8 + b.ph) * 0.025 + clamp((g.wind || 0) / 220, -0.05, 0.05);
      } else if (o.kind === 'hand') { // ticks round, overshoots a little and settles
        o.v = (o.v || 0) + ((o.h.a - o.a) * 60 - (o.v || 0) * 9) * dt; o.a += o.v * dt; o.m.rotation.z = o.a * RAD;
      } else if (o.kind === 'door') {
        const near = g.warped != null && t - g.warped < 0.5 ? 1 - (t - g.warped) * 2 : 0;
        o.U.k.value = near; o.grp.scale.setScalar(1 + 0.12 * near); o.grp.position.y = o.y + Math.sin(t * 0.9 + o.y) * 0.05;
      } else if (o.kind === 'wind') { const s = Math.sign(o.w.ax) * g.laws.blow(o.w); o.shown = damp(o.shown ?? s, s, 1.6, dt); o.U.sgn.value = o.shown; o.U.run.value += o.shown * Math.abs(o.w.ax) * 1.9 * dt; }
      else if (o.kind === 'pull') { const u = (((o.k / 3 - t * 0.16) % 1) + 1) % 1, r = o.w.r0 + 0.6 + u * (o.w.r * 0.72 - o.w.r0); o.m.scale.setScalar(r); o.m.material.opacity = 0.34 * Math.sin(u * PI); }
      else if (o.kind === 'ferris') { const a = t * 0.12; o.wheel.children[0].rotation.z = a; o.cabs.forEach((m, i) => { const q = a + (i / o.cabs.length) * PI * 2; m.position.set(Math.cos(q) * o.R, Math.sin(q) * o.R, 0); m.rotation.z = Math.sin(t * 1.3 + i) * 0.08; }); }
      else if (o.kind === 'bee') { const a = t * 0.35 + o.i * 2; o.grp.position.set(o.x + Math.cos(a) * 3.4, o.y + Math.sin(t * 1.7 + o.i) * 0.6, o.z); o.grp.rotation.y = Math.sin(a) > 0 ? PI : 0; o.wing.rotation.x = Math.sin(t * 60) * 0.3; }
      else if (o.kind === 'piston') { const k = this.liftOf(o.x), l = g.terrain.lifts[k], x = o.x; const y = (this.under ??= {})[x] ??= this._under(x) - l.off * g.terrain.cell; o.m.position.set(x, y + ease(k) - 13.6, 0); }
      else if (o.kind === 'vent') { const y = g.terrain.surfaceY(o.x); o.m.position.set(o.x, Math.max(y + 0.5, WORLD.SEA), 0); o.light.position.set(o.x, y + 2.4, 0.6); o.light.intensity = 55 + 18 * Math.sin(t * 5) * Math.sin(t * 2.3); if (Math.random() < dt * 5) g.fx.burst(o.x + (Math.random() - 0.5) * 2, y + 0.8, 'spark', 1, { speed: 5, dir: PI / 2, spread: 0.3, z: 0 }); }
    }
  }

  _under(x) { const t = this.g.terrain, y = t.surfaceY(x); return y - t.thicknessBelow(x, y + 0.05, 0.5, 14) + 0.7; }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => o.geometry?.dispose());
    for (const o of this.own) o.dispose();
  }
}
