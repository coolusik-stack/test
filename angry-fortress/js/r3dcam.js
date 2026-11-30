// 3D camera (trial): everything in 3D, seen by a roaming camera like a third-person game. The match
// itself is still the 2D one (physics, turns, CPU, online play all unchanged): shots fly in the play
// plane (z = 0), and the camera swings around that plane to frame them.
//   aiming    over the shooter's shoulder, looking down the lane at the other island
//   in flight following the nut
//   landing   a close look at where it hit
//   otherwise a high three-quarter view of the whole map
// Everything is built from simple shapes in code (no model files), toon-lit with ink outlines. Each
// thing's parts are baked into one mesh per moving piece (vertex colours, plus one inside-out mesh
// for the outline), so a squirrel is a handful of draws, not a hundred.
import { Render3D, THREE } from './r3d.js';
import { WORLD } from './terrain.js';
import { GRAV, VMAX } from './config.js';
import { SPOT_INFO } from './spots.js';

const FUR = {
  tori: { fur: '#d0602c', cream: '#f7dcae', tip: '#f5d6a4' },
  dart: { fur: '#f0b23a', cream: '#f9e6b8', tip: '#f8e2b0' },
  bambo: { fur: '#73829a', cream: '#f5e8ce', tip: '#cdcbc6' },
};
const TEAM_COL = ['#f0572f', '#2f9be8'];
const TEAM_WHO = ['tori', 'bambo'];
const CART = {
  wood: ['#b07a42', '#6b4425'], red: ['#d8453a', '#7a2a1e'], sky: ['#5aa8e0', '#2a5a8a'],
  leaf: ['#6cbf4a', '#3a7a2a'], gold: ['#f2c230', '#a07818'], berry: ['#e0457a', '#7a1e3e'],
};
const NUT = {
  acorn: ['#c8843c', '#6e4420'], pinenut: ['#e0c08e', '#9a7040'], peanut: ['#d8b07a', '#b08850'],
  burr: ['#6c9a3a', '#4a6e24'], walnut: ['#9a6a3a', '#6e4826'], kernel: ['#ecc878', '#b08850'],
};
const SEASON_CROWN = { spring: '#f3a6c6', summer: '#6cb84e', autumn: '#ef8a3a', winter: '#e8f0f6' };
const AIMING = new Set(['aim', 'ai-aim', 'ai-think', 'ai-move', 'remote', 'event']);

const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// Collects shapes (each with a colour, a place, a turn and a size) and bakes them into one mesh
// with vertex colours, plus one outline mesh: every shape a little bigger, drawn inside out.
class Builder {
  constructor(r) {
    this.r = r;
    this.lists = { smooth: [], flat: [], ink: [] };
  }

  add(geo, color, pos = [0, 0, 0], rot = [0, 0, 0], scl = 1, { ink = 1.07, flat = false } = {}) {
    const s = typeof scl === 'number' ? V(scl, scl, scl) : V(...scl);
    const m = new THREE.Matrix4().compose(V(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), s);
    this.lists[flat ? 'flat' : 'smooth'].push({ geo, color: new THREE.Color(color), m });
    if (ink) this.lists.ink.push({ geo, m: m.clone().multiply(new THREE.Matrix4().makeScale(ink, ink, ink)) });
    return this;
  }

  static merge(list, colored) {
    let n = 0;
    const parts = list.map((e) => {
      const g = (e.geo.index ? e.geo.toNonIndexed() : e.geo.clone()).applyMatrix4(e.m);
      n += g.attributes.position.count;
      return { g, c: e.color };
    });
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = colored ? new Float32Array(n * 3) : null;
    let o = 0;
    for (const { g, c } of parts) {
      const k = g.attributes.position.count;
      pos.set(g.attributes.position.array, o * 3);
      nor.set(g.attributes.normal.array, o * 3);
      if (col) for (let i = 0; i < k; i++) { col[(o + i) * 3] = c.r; col[(o + i) * 3 + 1] = c.g; col[(o + i) * 3 + 2] = c.b; }
      o += k;
      g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return out;
  }

  build(shadows = true) {
    const grp = new THREE.Group();
    const r = this.r, L = this.lists;
    if (L.smooth.length) grp.add(new THREE.Mesh(Builder.merge(L.smooth, true), r.vc));
    if (L.flat.length) grp.add(new THREE.Mesh(Builder.merge(L.flat, true), r.vcFlat));
    for (const m of grp.children) { m.castShadow = shadows; m.receiveShadow = true; }
    if (L.ink.length) grp.add(new THREE.Mesh(Builder.merge(L.ink, false), r.outline));
    return grp;
  }
}

// geometry shared by everything (made once)
const G = {};
function shapes() {
  if (G.sphere) return G;
  G.sphere = new THREE.SphereGeometry(1, 18, 12);
  G.small = new THREE.SphereGeometry(1, 10, 8);
  G.half = new THREE.SphereGeometry(1, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2);
  G.box = new THREE.BoxGeometry(1, 1, 1);
  G.cyl = new THREE.CylinderGeometry(1, 1, 1, 14);
  G.cone = new THREE.ConeGeometry(1, 1, 10);
  G.ico = new THREE.IcosahedronGeometry(1, 0);
  G.ico1 = new THREE.IcosahedronGeometry(1, 1);
  G.torus = new THREE.TorusGeometry(1, 0.12, 8, 28);
  const curve = new THREE.CatmullRomCurve3([V(-0.35, 0.15), V(-0.95, 0.5), V(-1.15, 1.2), V(-0.85, 1.85), V(-0.4, 1.95)]);
  G.tail = new THREE.TubeGeometry(curve, 24, 0.3, 12, false);
  return G;
}

export class Render3DCam extends Render3D {
  constructor(game) {
    super(game, true);
    shapes();
    this.camera.fov = 48;
    this.outline = new THREE.MeshBasicMaterial({ color: this.col.ink, side: THREE.BackSide });
    this.vc = this.mat(0xffffff, { vertexColors: true });
    this.vcFlat = this.mat(0xffffff, { vertexColors: true, flatShading: true });
    this.keep = new Set([this.vc, this.vcFlat, this.outline]); // shared: never disposed with one thing
    this.captains = new Map();
    this.crew = new Map();
    this.nuts = new Map();
    this.props = new Map(); // bumpers, stumps, dandelions, pads, signs, the drop, the boar
    this.puffs = [];
    this.homes = game.forest.homes.map((h) => this._homeMesh(h));
    this._cloudSea();
    this._aimDots();
    this._sparks();
    this._weather();
    this._signs();
    this.falls = null;
    this.eye = null; // smoothed camera position and target
    this.look = null;
    this.prevT = performance.now();
  }

  // slow phones (the game's auto quality has stepped down): smaller shadows, fewer clouds
  quality(dpr) {
    const low = dpr <= 1.3;
    if (this.low === low) return;
    this.low = low;
    const s = low ? 1024 : 2048;
    this.sun.shadow.mapSize.set(s, s);
    if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    if (this.cloudPuffs) this.cloudPuffs.count = low ? 90 : 180;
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
    const n = 180, puffs = new THREE.InstancedMesh(G.ico1, this.mat(this.g.theme.abyss?.cloud || '#ffffff'), n);
    const o = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const r = 2 + rnd() * 4.5;
      o.position.set(-70 + rnd() * (WORLD.W + 140), y + rnd() * 1.2 - r * 0.35, -90 + rnd() * 115);
      o.scale.set(r * 1.4, r * 0.75, r);
      o.updateMatrix();
      puffs.setMatrixAt(i, o.matrix);
    }
    puffs.receiveShadow = true;
    this.cloudPuffs = puffs;
    this.scene.add(puffs);
  }

  // ------------------------------------------------------------------ squirrels
  // A squirrel facing +x, its feet at y = 0: returns { root, body, head, tail } groups.
  _squirrel(who, team, hat) {
    const F = FUR[who] || FUR.tori, teamCol = TEAM_COL[team ? 1 : 0];
    const body = new THREE.Group(), head = new THREE.Group(), tail = new THREE.Group();
    const b = new Builder(this);
    b.add(G.sphere, F.fur, [0, 0.35, 0], [0, 0, 0], [0.5, 0.53, 0.48]);
    b.add(G.sphere, F.cream, [0.24, 0.32, 0], [0, 0, 0], 0.34, { ink: 0 });
    b.add(G.cyl, '#7a4a22', [0.62, 0.35, 0.25], [0, 0, 0], [0.055, 0.55, 0.055], { ink: 0 }); // slingshot
    b.add(G.cyl, '#7a4a22', [0.52, 0.77, 0.25], [0, 0, 0.35], [0.05, 0.4, 0.05], { ink: 0 });
    b.add(G.cyl, '#7a4a22', [0.72, 0.77, 0.25], [0, 0, -0.35], [0.05, 0.4, 0.05], { ink: 0 });
    body.add(b.build());
    const h = new Builder(this);
    h.add(G.sphere, F.fur, [0, 0, 0], [0, 0, 0], 0.52);
    h.add(G.sphere, F.cream, [0.3, -0.12, 0], [0, 0, 0], [0.26, 0.22, 0.37], { ink: 0 });
    h.add(G.small, '#3a1a10', [0.56, -0.04, 0], [0, 0, 0], 0.075, { ink: 0 });
    for (const z of [0.19, -0.19]) {
      h.add(G.sphere, '#ffffff', [0.36, 0.06, z * 1.12], [0, 0, 0], 0.18, { ink: 1.1 });
      h.add(G.small, '#1a0c06', [0.5, 0.06, z * 1.16], [0, 0, 0], 0.095, { ink: 0 });
      h.add(G.small, '#ffffff', [0.58, 0.1, z * 1.1], [0, 0, 0], 0.03, { ink: 0 });
      h.add(G.box, '#2a1206', [0.44, 0.28, z * 1.1], [z > 0 ? -0.4 : 0.4, 0, 0], [0.07, 0.06, 0.24], { ink: 0 });
      h.add(G.cone, F.fur, [-0.08, 0.66, z * 1.5], [z > 0 ? -0.5 : 0.5, 0, 0], [0.17, 0.4, 0.17]);
    }
    h.add(G.torus, teamCol, [0, 0.12, 0], [Math.PI / 2, 0, 0], 0.5, { ink: 0 }); // headband
    this._hat(h, hat);
    head.add(h.build());
    head.position.set(0.12, 1.05, 0);
    const t = new Builder(this);
    t.add(G.tail, F.fur, [0, 0, 0], [0, 0, 0], 1, { ink: 0 });
    t.add(G.sphere, F.tip, [-0.4, 1.95, 0], [0, 0, 0], 0.3, { ink: 0 });
    tail.add(t.build());
    body.add(head, tail);
    return { body, head, tail };
  }

  // the closet's hats, on a head of radius 0.52 centred at the origin
  _hat(h, id) {
    switch (id) {
      case 'leaf':
        h.add(G.sphere, '#6cbf3a', [0, 0.5, 0], [0.1, 0, 0.25], [0.62, 0.1, 0.42], { flat: true });
        h.add(G.cyl, '#4a7a24', [0.1, 0.62, 0], [0, 0, -0.8], [0.03, 0.3, 0.03], { ink: 0 });
        break;
      case 'mushroom':
        h.add(G.half, '#e0453a', [0, 0.28, 0], [0, 0, 0], [0.68, 0.5, 0.68]);
        for (const [x, z] of [[0.3, 0.25], [-0.25, 0.3], [0, -0.38], [0.35, -0.2], [-0.35, -0.15]]) h.add(G.small, '#ffffff', [x, 0.62, z], [0, 0, 0], 0.08, { ink: 0 });
        break;
      case 'straw':
        h.add(G.cyl, '#e8c86a', [0, 0.34, 0], [0, 0, 0], [0.82, 0.05, 0.82]);
        h.add(G.cyl, '#e8c86a', [0, 0.52, 0], [0, 0, 0], [0.42, 0.32, 0.42]);
        h.add(G.cyl, '#d8453a', [0, 0.42, 0], [0, 0, 0], [0.44, 0.08, 0.44], { ink: 0 });
        break;
      case 'pinecone':
        for (let k = 0; k < 4; k++) h.add(G.cone, k % 2 ? '#7a4a22' : '#9a6232', [0, 0.38 + k * 0.17, 0], [0, k * 0.4, 0], [0.55 - k * 0.11, 0.3, 0.55 - k * 0.11], { flat: true });
        break;
      case 'crown':
        h.add(G.cyl, '#f2c230', [0, 0.42, 0], [0, 0, 0], [0.44, 0.2, 0.44]);
        for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; h.add(G.cone, '#f2c230', [Math.cos(a) * 0.38, 0.62, Math.sin(a) * 0.38], [0, 0, 0], [0.08, 0.22, 0.08], { ink: 0 }); }
        h.add(G.small, '#e0284a', [0.43, 0.42, 0], [0, 0, 0], 0.08, { ink: 0 });
        break;
      case 'ribbon':
        h.add(G.sphere, '#ff6fa8', [-0.05, 0.55, 0.28], [0.6, 0, 0], [0.12, 0.22, 0.3]);
        h.add(G.sphere, '#ff6fa8', [-0.05, 0.55, -0.28], [-0.6, 0, 0], [0.12, 0.22, 0.3]);
        h.add(G.small, '#e04a8a', [-0.05, 0.56, 0], [0, 0, 0], 0.1, { ink: 0 });
        break;
      default: // acorn cap
        h.add(G.half, '#8a5a2e', [0, 0.12, 0], [0, 0, 0], 0.53);
        h.add(G.cyl, '#5a3416', [0, 0.7, 0], [0, 0, 0], [0.045, 0.16, 0.045], { ink: 0 });
    }
  }

  _captainMesh(p) {
    const who = FUR[p.look?.who] ? p.look.who : TEAM_WHO[p.team ? 1 : 0];
    const [wood, rim] = CART[p.look?.cart] || CART.wood;
    const root = new THREE.Group(); // at the body centre (cart axle height)
    const c = new Builder(this);
    c.add(G.box, wood, [0, -0.12, 0], [0, 0, 0], [1.55, 0.62, 1.05], { ink: 1.04 });
    c.add(G.box, rim, [0, 0.2, 0], [0, 0, 0], [1.65, 0.12, 1.12], { ink: 1.04 });
    for (const [wx, wz] of [[-0.5, 0.55], [0.5, 0.55], [-0.5, -0.55], [0.5, -0.55]]) c.add(G.cyl, '#6b4425', [wx, -0.45, wz], [Math.PI / 2, 0, 0], [0.3, 0.12, 0.3], { ink: 1.08 });
    if (p.look?.cart === 'berry') for (const [x, z] of [[-0.45, 0.56], [0.1, 0.57], [0.5, 0.56]]) c.add(G.small, '#ff3a5a', [x, 0, z], [0, 0, 0], 0.1, { ink: 0 });
    root.add(c.build());
    const s = this._squirrel(who, p.team, p.look?.hat);
    s.body.position.y = 0.2;
    root.add(s.body);
    root.userData = s;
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

  // the two 깡단 helpers of each side: small squirrels by the cart, hopping with their poses
  _syncCrew() {
    const c = this.g.crew;
    if (!c || !c.squad) return;
    const t = this.g.time;
    for (const pair of c.squad) for (const m of pair) {
      let mesh = this.crew.get(m);
      if (!mesh) {
        const who = FUR[m.p.look?.who] ? m.p.look.who : TEAM_WHO[m.p.team ? 1 : 0];
        const s = this._squirrel(who, m.p.team, 'acorn');
        mesh = new THREE.Group();
        mesh.add(s.body);
        mesh.scale.setScalar(0.42);
        mesh.userData = s;
        this.scene.add(mesh);
        this.crew.set(m, mesh);
      }
      const gone = (m.p.fell && m.p.dead) || !isFinite(m.x);
      mesh.visible = !gone;
      if (gone) continue;
      const pos = m.p.body.getPosition(), f = m.p.facing || 1;
      // the one that rode on the hat sits on the back of the cart instead (the hat is the captain's)
      const x = m.slot === 'hat' ? pos.x - f * 0.55 : m.x + (m.ox || 0);
      const y = m.slot === 'hat' ? pos.y + 0.28 : -(m.y + (m.oy || 0));
      const z = m.slot === 'hat' ? -0.35 : 0.7;
      const hop = /cheer|dance|shout/.test(m.pose) ? Math.abs(Math.sin(t * 9 + m.variant)) * 0.3 : 0;
      mesh.position.set(x, y + hop, z);
      mesh.rotation.y = f > 0 ? -0.6 : Math.PI + 0.6;
      mesh.rotation.z = m.pose === 'tumble' ? t * 10 : /cry|scared/.test(m.pose) ? Math.sin(t * 20) * 0.08 : 0;
    }
  }

  // ------------------------------------------------------------------ home trees
  _homeMesh(h) {
    const b = new Builder(this);
    b.add(G.cyl, '#7a5232', [0, 2.7, 0], [0, 0, 0], [0.85, 5.4, 0.85], { ink: 1.04 });
    b.add(G.box, '#5a3618', [0, 0.62, 0.86], [0, 0, 0], [0.85, 1.25, 0.2], { ink: 1.06 });
    b.add(G.cyl, '#ffd76a', [0, 3.1, 0.82], [Math.PI / 2, 0, 0], [0.32, 0.1, 0.32], { ink: 1.15 });
    const season = this.g.theme.season;
    if (h.team) {
      for (let k = 0; k < 4; k++) b.add(G.cone, k === 3 && season === 'winter' ? '#f2f7fb' : '#3f7d4e', [0, 5.2 + k * 1.25, 0], [0, k * 0.5, 0], [2.6 - k * 0.5, 2.2, 2.6 - k * 0.5], { flat: true, ink: 1.03 });
    } else {
      const leaf = SEASON_CROWN[season] || SEASON_CROWN.summer;
      let s = h.seed || 3;
      const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2;
        b.add(G.ico1, leaf, [Math.cos(a) * 1.5, 6.3 + Math.sin(a) * 0.9, (rnd() - 0.5) * 2], [rnd(), rnd(), 0], 1.25 + rnd() * 0.5, { flat: true, ink: 1.04 });
      }
      b.add(G.ico1, leaf, [0, 7.1, 0], [0, 0, 0], 1.8, { flat: true, ink: 1.04 });
    }
    const g = b.build();
    g.position.set(h.x, h.y, 0);
    this.scene.add(g);
    return g;
  }

  // ------------------------------------------------------------------ nuts
  _nutMesh(type) {
    const [c1, c2] = NUT[type] || NUT.acorn;
    const r = type === 'kernel' ? 0.2 : 0.38;
    const b = new Builder(this);
    b.add(G.sphere, c1, [0, 0, 0], [0, 0, 0], [r * 1.1, r * (type === 'pinenut' ? 0.75 : 0.95), r * 0.95]);
    if (type === 'burr') {
      for (let k = 0; k < 14; k++) {
        const d = V(Math.sin(k * 2.4) * Math.cos(k), Math.cos(k * 2.4), Math.sin(k * 2.4) * Math.sin(k)).normalize();
        const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d);
        const e = new THREE.Euler().setFromQuaternion(q);
        b.add(G.cone, c2, d.clone().multiplyScalar(r + 0.08).toArray(), [e.x, e.y, e.z], [0.07, 0.3, 0.07], { ink: 0 });
      }
    } else if (type !== 'kernel') {
      b.add(G.half, c2, [-r * 0.35, 0, 0], [0, 0, Math.PI / 2], r * 1.05);
    }
    if (type !== 'kernel') for (const z of [0.12, -0.12]) {
      b.add(G.small, '#ffffff', [r * 0.75, 0.08, z], [0, 0, 0], 0.085, { ink: 0 });
      b.add(G.small, '#1a0c06', [r * 0.86, 0.08, z], [0, 0, 0], 0.045, { ink: 0 });
    }
    const g = b.build();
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
      const q = P.body.getPosition(), v = P.body.getLinearVelocity(), t = this.g.time;
      m.position.set(q.x, q.y, 0);
      m.rotation.set(0, 0, P.firstHit ? P.body.getAngle() : Math.atan2(v.y, v.x));
      m.scale.setScalar(1);
      m.userData.last = [q.x, q.y];
      // abilities: the pine nut stretches as it dashes, the walnut spins down like a drill, the
      // burr blinks red and swells before it bursts
      if (P.dash > 0) m.scale.set(1.6, 0.8, 0.8);
      if (P.pound) { m.rotation.z = -Math.PI / 2; m.rotation.x = t * 40; m.scale.set(1.25, 0.9, 0.9); }
      const fusing = P.kind === 'nut' && P.type === 'burr' && P.fuse > 0;
      if (fusing || m.userData.glow) {
        if (!m.userData.glow) {
          m.userData.glow = new THREE.Mesh(G.ico1, new THREE.MeshBasicMaterial({ color: '#ff3a2a', transparent: true, opacity: 0.45, depthWrite: false }));
          m.add(m.userData.glow);
        }
        const blink = Math.abs(Math.sin(t * (14 + (1.15 - Math.max(0, P.fuse)) * 30)));
        m.userData.glow.visible = fusing;
        m.userData.glow.scale.setScalar(0.5 + blink * 0.25);
        if (fusing) m.scale.setScalar(1 + blink * 0.18);
      }
    }
    for (const [P, m] of this.nuts) {
      if (seen.has(P)) continue;
      const [x, y] = m.userData.last || [0, 0];
      this._puff(x, y);
      this._drop(this.nuts, P, m);
      this.lastHit = { x, y, t: performance.now() };
    }
  }

  // ------------------------------------------------------------------ forest props
  _prop(key, make, x, y, visible = true) {
    let m = this.props.get(key);
    if (!m) { m = make(); this.scene.add(m); this.props.set(key, m); }
    m.visible = visible;
    if (visible) m.position.set(x, y, 0);
    return m;
  }

  _mushroom(w = 1.7) {
    const b = new Builder(this);
    b.add(G.cyl, '#f4ead8', [0, 0.4, 0], [0, 0, 0], [0.3 * w / 1.7, 0.8, 0.3 * w / 1.7]);
    b.add(G.half, '#e0453a', [0, 0.75, 0], [0, 0, 0], [w * 0.55, w * 0.38, w * 0.55]);
    for (const [x, z] of [[0.35, 0.3], [-0.3, 0.35], [0, -0.45], [0.45, -0.2], [-0.4, -0.2]]) b.add(G.small, '#ffffff', [x * w / 1.7, 0.75 + w * 0.3, z * w / 1.7], [0, 0, 0], 0.1 * w / 1.7, { ink: 0 });
    return b.build();
  }

  _syncProps() {
    const f = this.g.forest, ev = this.g.events, t = this.g.time;
    for (const bm of f.bumpers) {
      const m = this._prop(bm, () => this._mushroom(1.7), bm.x, bm.ground);
      const sq = (bm.flash || 0) * 0.12;
      m.scale.set(1 + sq, 1 - sq, 1 + sq);
    }
    for (const st of f.stumps) this._prop(st, () => new Builder(this).add(G.cyl, '#7a5232', [0, st.h / 2, 0], [0, 0, 0], [st.w / 2, st.h, st.w / 2], { ink: 1.05 }).add(G.cyl, '#e8c890', [0, st.h + 0.01, 0], [0, 0, 0], [st.w / 2 - 0.05, 0.03, st.w / 2 - 0.05], { ink: 0 }).build(), st.x, st.ground);
    for (const d of f.dandelions) {
      const m = this._prop(d, () => new Builder(this).add(G.cyl, '#6a9a3a', [0, d.h / 2, 0], [0, 0, 0], [0.04, d.h, 0.04], { ink: 0 }).add(G.ico1, '#ffffff', [0, d.h, 0], [0, 0, 0], d.headR, { flat: true }).build(), d.x, d.ground);
      m.children.forEach((c, i) => { if (i > 0) c.visible = !d.blown; });
    }
    for (const s of this.g.land.spots || []) {
      if (s.kind !== 'pad') continue;
      const x = (s.range[0] + s.range[1]) / 2, gy = this.g.terrain.surfaceY(x, s.top ?? undefined);
      const m = this._prop(s, () => this._mushroom(1.3), x, gy, gy > 0);
      const k = s.squash || 0;
      m.scale.set(1 + k * 0.25, 1 - k * 0.45, 1 + k * 0.25);
    }
    // the supply drop under its leaf parachute
    const dr = ev && ev.drop;
    const dm = this._prop('drop', () => {
      const b = new Builder(this);
      b.add(G.box, '#c98b4f', [0, 0.45, 0], [0, 0, 0], 0.9, { ink: 1.05 });
      b.add(G.box, '#e0533c', [0, 0.45, 0.46], [0, 0, 0], [0.5, 0.18, 0.02], { ink: 0 });
      b.add(G.half, '#6cbf3a', [0, 2.6, 0], [0, 0, 0], [1.6, 0.8, 1.6], { flat: true });
      for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) b.add(G.cyl, '#5a3416', [x * 0.6, 1.75, z * 0.6], [z * 0.4, 0, -x * 0.4], [0.02, 1.9, 0.02], { ink: 0 });
      return b.build();
    }, dr ? dr.x : 0, dr ? (dr.showY ?? dr.y) - 0.45 : 0, !!dr);
    if (dr) { dm.rotation.z = dr.landed ? 0 : Math.sin(t * 2) * 0.12; dm.children.forEach((c) => (c.visible = true)); }
    // the charging boar
    const bo = ev && ev.boar;
    const bm = this._prop('boar', () => {
      const b = new Builder(this);
      b.add(G.sphere, '#6b4a3a', [0, 0.7, 0], [0, 0, 0], [1.1, 0.65, 0.6]);
      b.add(G.sphere, '#6b4a3a', [0.95, 0.75, 0], [0, 0, 0], 0.42);
      b.add(G.cyl, '#e8a090', [1.32, 0.68, 0], [0, 0, Math.PI / 2], [0.16, 0.1, 0.16], { ink: 1.1 });
      for (const z of [0.15, -0.15]) b.add(G.cone, '#f4ead8', [1.2, 0.55, z], [0, 0, -2.2], [0.05, 0.25, 0.05], { ink: 0 });
      for (const [x, z] of [[-0.6, 0.3], [0.5, 0.3], [-0.6, -0.3], [0.5, -0.3]]) b.add(G.cyl, '#3a2a20', [x, 0.2, z], [0, 0, 0], [0.12, 0.4, 0.12], { ink: 0 });
      return b.build();
    }, bo ? bo.x : 0, bo ? bo.y : 0, !!bo);
    if (bo) bm.rotation.y = bo.dir > 0 ? 0 : Math.PI;
  }

  // the map's signboards: a post and a board with the place's icon
  _signs() {
    const ter = this.g.terrain;
    for (const s of this.g.land.spots || []) {
      if (s.kind === 'pad') continue;
      const info = s.label ? { ...SPOT_INFO[s.kind], ...s.label } : SPOT_INFO[s.kind];
      if (!info) continue;
      const cv = document.createElement('canvas');
      cv.width = cv.height = 128;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#f3e2bf';
      ctx.fillRect(0, 0, 128, 128);
      ctx.strokeStyle = info.color || '#c79a6a';
      ctx.lineWidth = 12;
      ctx.strokeRect(6, 6, 116, 116);
      ctx.font = '76px "Apple Color Emoji","Noto Color Emoji",sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(info.icon || '?', 64, 70);
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      for (const sx of s.signs || (s.sign != null ? [s.sign] : [])) {
        const gy = ter.surfaceY(sx, s.top ?? undefined);
        if (gy < 0) continue;
        const g = new Builder(this).add(G.box, '#7a5232', [0, 0.55, 0], [0, 0, 0], [0.1, 1.1, 0.1], { ink: 1.1 }).add(G.box, '#c99a62', [0, 1.25, 0], [0, 0, 0], [0.8, 0.8, 0.1], { ink: 1.05 }).build();
        const face = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.72), this.mat(0xffffff, { map: tex }));
        face.position.set(0, 1.25, 0.06);
        g.add(face);
        g.position.set(sx, gy, 0.9);
        this.scene.add(g);
      }
    }
  }

  // ------------------------------------------------------------------ waterfalls off the cliffs
  _syncFalls() {
    const sc = this.g.scene;
    if (!sc || !sc.falls) return;
    if (!this.falls) {
      const cv = document.createElement('canvas');
      cv.width = 64; cv.height = 256;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = 'rgba(200,235,255,0.75)';
      ctx.fillRect(0, 0, 64, 256);
      for (let k = 0; k < 40; k++) {
        ctx.fillStyle = `rgba(255,255,255,${0.4 + (k % 3) * 0.2})`;
        ctx.fillRect((k * 23) % 60, (k * 47) % 256, 3 + (k % 4), 30 + (k % 5) * 12);
      }
      this.fallTex = new THREE.CanvasTexture(cv);
      this.fallTex.wrapS = this.fallTex.wrapT = THREE.RepeatWrapping;
      // the water thins out and is lost in the mist well before the clouds
      const fade = document.createElement('canvas');
      fade.width = 4; fade.height = 128;
      const fc = fade.getContext('2d'), gr = fc.createLinearGradient(0, 0, 0, 128);
      gr.addColorStop(0, '#fff'); gr.addColorStop(0.45, '#aaa'); gr.addColorStop(1, '#000');
      fc.fillStyle = gr;
      fc.fillRect(0, 0, 4, 128);
      const mat = new THREE.MeshBasicMaterial({ map: this.fallTex, alphaMap: new THREE.CanvasTexture(fade), transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
      this.falls = sc.falls.map((f) => {
        const hgt = Math.min(9, f.y - WORLD.SEA + 1);
        const m = new THREE.Mesh(new THREE.PlaneGeometry(f.w * 3.2, hgt), mat);
        m.position.set(f.x + f.dir * 0.35, f.y - hgt / 2, 1.2);
        m.rotation.y = f.dir * 0.3;
        this.fallTex.repeat.set(1, hgt / 4);
        this.scene.add(m);
        return m;
      });
    }
    this.fallTex.offset.y = -(this.g.time * 0.9) % 1;
  }

  // ------------------------------------------------------------------ bits flying about
  // The game's effect particles, each kind with its own 3D look: chunks (dirt, shell, splinters,
  // feathers, leaves), glowing fire and sparks, soft smoke, the burr's needles, and shockwave rings.
  _sparks() {
    const inst = (geo, mat, n) => {
      const m = new THREE.InstancedMesh(geo, mat, n);
      m.count = 0;
      m.frustumCulled = false;
      this.scene.add(m);
      return m;
    };
    this.fxMesh = {
      bits: inst(G.ico, this.mat(0xffffff, { flatShading: true }), 300),
      glow: inst(G.ico1, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }), 160),
      smoke: inst(G.ico1, this.mat(0xffffff, { transparent: true, opacity: 0.7, depthWrite: false }), 120),
      needle: inst(new THREE.ConeGeometry(0.05, 0.7, 5).rotateZ(-Math.PI / 2), this.mat('#4a6e24'), 60),
      ring: inst(new THREE.TorusGeometry(1, 0.06, 6, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }), 16),
    };
  }

  _syncSparks() {
    const parts = this.g.fx?.parts || [];
    const o = new THREE.Object3D(), c = new THREE.Color();
    const M = this.fxMesh, n = { bits: 0, glow: 0, smoke: 0, needle: 0, ring: 0 };
    const rgb = (col, fb) => (typeof col === 'string' ? c.setStyle(col.replace(/rgba\((.*),[^,]*\)/, 'rgb($1)')) : c.set(fb));
    const put = (key, color) => {
      const m = M[key];
      if (n[key] >= m.instanceMatrix.count) return;
      o.updateMatrix();
      m.setMatrixAt(n[key], o.matrix);
      m.setColorAt(n[key], color);
      n[key]++;
    };
    let i = 0;
    for (const p of parts) {
      i++;
      const age = p.max - p.life, k = p.life / p.max;
      const z = ((i * 37) % 11) / 11 - 0.5;
      o.position.set(p.x, p.y, z);
      o.rotation.set(p.rot || 0, (p.rot || 0) * 0.7, p.rot || 0);
      switch (p.type) {
        case 'ring': {
          const r = (p.size || 0.3) + (p.grow || 0) * age;
          o.position.z = 0;
          o.rotation.set(0, 0, 0);
          o.scale.setScalar(r);
          put('ring', rgb(p.color, '#ffffff').lerp(new THREE.Color('#ffffff'), 1 - k));
          break;
        }
        case 'fire': case 'flashball': case 'spark': case 'star': case 'trailpuff': {
          const r = (p.size || 0.1) * (p.type === 'flashball' ? 1 : 0.8) * (0.4 + k * 0.8) + (p.grow || 0) * age * 0.3;
          o.scale.setScalar(Math.max(0.03, r));
          const hot = p.type === 'fire' ? new THREE.Color().setHSL(0.12 - (1 - k) * 0.1, 1, 0.5 + k * 0.25) : rgb(p.color, p.type === 'spark' ? '#ffe9a0' : '#fff7c2');
          put('glow', hot);
          break;
        }
        case 'smoke': case 'puff': case 'dust': {
          const r = (p.size || 0.3) + (p.grow || 0) * age * 0.6;
          o.scale.setScalar(r * Math.min(1, k * 3));
          put('smoke', rgb(p.color, '#d8d0c8'));
          break;
        }
        case 'needle': {
          o.rotation.set(0, 0, Math.atan2(p.vy, p.vx));
          o.scale.setScalar(Math.min(1, k * 3));
          put('needle', rgb(p.color, '#4a6e24'));
          break;
        }
        default: {
          o.scale.setScalar(Math.max(0.02, (p.size || 0.1) * Math.min(1, k * 2.5)));
          put('bits', rgb(p.color, '#ffffff'));
        }
      }
    }
    for (const key in M) {
      const m = M[key];
      m.count = n[key];
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }

  // ------------------------------------------------------------------ weather
  // Rain: streaks falling around where the camera looks, slanted by the wind, the light dimming.
  // Wind: white ribbons sliding across and leaves tumbling, more of them the stronger it blows
  // (a 돌풍 gust fills the air with them).
  _weather() {
    let s = 5;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    this.rnd = rnd;
    this.rain = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 1.5, 0.07), new THREE.MeshBasicMaterial({ color: '#e4eeff', transparent: true, opacity: 0.6, depthWrite: false }), 420);
    this.rain.frustumCulled = false;
    this.rain.count = 0;
    this.drops = Array.from({ length: 420 }, () => ({ x: rnd() * 60 - 30, y: rnd() * 30, z: rnd() * 30 - 18, v: 22 + rnd() * 8 }));
    this.ribbons = new THREE.InstancedMesh(new THREE.BoxGeometry(3.2, 0.09, 0.09), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.6, depthWrite: false }), 40);
    this.ribbons.frustumCulled = false;
    this.ribbons.count = 0;
    this.gusts = Array.from({ length: 40 }, () => ({ x: rnd() * 70 - 35, y: rnd() * 18, z: rnd() * 24 - 14, v: 0.7 + rnd() * 0.6, ph: rnd() * 6 }));
    this.leaves = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.55, 0.32), this.mat(0xffffff, { side: THREE.DoubleSide }), 60);
    this.leaves.frustumCulled = false;
    this.leaves.count = 0;
    const lc = this.g.theme.leaf || ['#7cc35a', '#a6d24a'];
    this.leafBits = Array.from({ length: 60 }, (_, i) => ({ x: rnd() * 60 - 30, y: rnd() * 16, z: rnd() * 20 - 12, ph: rnd() * 6, col: new THREE.Color().setStyle(String(lc[i % lc.length]).replace(/rgba\((.*),[^,]*\)/, 'rgb($1)')) }));
    this.scene.add(this.rain, this.ribbons, this.leaves);
    this.rainK = 0;
    this.base = { sun: this.sun.intensity, hemi: this.hemi.intensity };
  }

  _syncWeather(dt) {
    const g = this.g, look = this.look || V(WORLD.W / 2, 10, 0), o = new THREE.Object3D();
    const wind = g.wind || 0, gust = g.event === 'gust';
    // rain
    this.rainK = Math.max(0, Math.min(1, this.rainK + (g.event === 'rain' ? dt : -dt) * 1.5));
    const k = this.rainK, n = Math.round(420 * k);
    for (let i = 0; i < n; i++) {
      const d = this.drops[i];
      d.y -= d.v * dt;
      d.x += wind * 0.35 * dt;
      if (d.y < -6) { d.y += 34; d.x = this.rnd() * 60 - 30; }
      o.position.set(look.x + d.x, look.y - 4 + d.y, d.z);
      o.rotation.set(0, 0, -wind * 0.02);
      o.scale.setScalar(1);
      o.updateMatrix();
      this.rain.setMatrixAt(i, o.matrix);
    }
    this.rain.count = n;
    this.rain.instanceMatrix.needsUpdate = true;
    this.sun.intensity = this.base.sun * (1 - 0.5 * k);
    this.hemi.intensity = this.base.hemi * (1 - 0.3 * k);
    // wind
    const w = Math.min(1, Math.abs(wind) / 14), dir = Math.sign(wind) || 1;
    const nr = Math.round((gust ? 40 : 14 * w) * (w > 0.05 ? 1 : 0));
    for (let i = 0; i < nr; i++) {
      const r = this.gusts[i];
      r.x += dir * (8 + 22 * w) * r.v * dt;
      if (r.x > 40) r.x -= 80;
      if (r.x < -40) r.x += 80;
      o.position.set(look.x + r.x, look.y - 2 + r.y + Math.sin(g.time * 2 + r.ph) * 0.4, r.z);
      o.rotation.set(0, 0, Math.sin(g.time * 3 + r.ph) * 0.06);
      o.scale.set(0.6 + w, 1, 1);
      o.updateMatrix();
      this.ribbons.setMatrixAt(i, o.matrix);
    }
    this.ribbons.count = nr;
    this.ribbons.instanceMatrix.needsUpdate = true;
    const nl = gust ? 60 : Math.round(18 * w);
    for (let i = 0; i < nl; i++) {
      const L = this.leafBits[i];
      L.x += dir * (5 + 14 * w) * dt;
      L.y += Math.sin(g.time * 2.5 + L.ph) * dt * 1.5 - 0.4 * dt;
      if (L.x > 35) L.x -= 70;
      if (L.x < -35) L.x += 70;
      if (L.y < -4) L.y += 18;
      o.position.set(look.x + L.x, look.y + L.y, L.z);
      o.rotation.set(g.time * 3 + L.ph, g.time * 2 + L.ph, g.time * 4);
      o.scale.setScalar(1);
      o.updateMatrix();
      this.leaves.setMatrixAt(i, o.matrix);
      this.leaves.setColorAt(i, L.col);
    }
    this.leaves.count = nl;
    this.leaves.instanceMatrix.needsUpdate = true;
    if (this.leaves.instanceColor) this.leaves.instanceColor.needsUpdate = true;
  }

  // ------------------------------------------------------------------ a puff where a nut lands
  _puff(x, y) {
    const grp = new THREE.Group();
    grp.position.set(x, y, 0);
    const mats = [this.mat('#ffffff', { transparent: true }), this.mat('#ffd27a', { transparent: true }), this.mat('#d8c8b8', { transparent: true })];
    for (let k = 0; k < 9; k++) {
      const b = new THREE.Mesh(G.ico1, mats[k % 3]);
      b.scale.setScalar(0.5 + (k % 3) * 0.2);
      const a = (k / 9) * Math.PI * 2;
      b.userData = { v: V(Math.cos(a) * 2.6, 1.5 + (k % 4) * 0.9, Math.sin(a) * 2.2), s: b.scale.x };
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
        b.scale.setScalar(b.userData.s * (1 + a * 2.2));
      }
      for (const m of p.userData.mats) m.opacity = Math.max(0, 1 - a / 0.8);
    }
    for (const p of this.puffs.filter((q) => q.userData.age > 0.8)) {
      this.scene.remove(p);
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
    let x = rest.x, y = rest.y;
    const vx = Math.cos(a.angle) * v;
    let vy = Math.sin(a.angle) * v;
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
  _shot() {
    const g = this.g, p = g.players[g.turn], q = g.players[1 - g.turn];
    const pp = p.body.getPosition();
    const f = p.facing || 1;
    const live = g.projectiles.find((P) => !P.dead && P.kind === 'nut') || g.projectiles.find((P) => !P.dead);
    if (live && (g.state === 'flight' || g.state === 'settle')) {
      const n = live.body.getPosition(), v = live.body.getLinearVelocity();
      const dir = Math.sign(v.x) || f;
      // never follow a nut under the ground (a walnut drilling in): stay above where it went in
      const top = g.terrain.surfaceY(n.x);
      const y = top > 0 ? Math.max(n.y, top - 0.3) : n.y;
      return { eye: [n.x - dir * 7, Math.max(y + 3.2, top + 3), 9.5], at: [n.x + v.x * 0.25, y + v.y * 0.12, 0], rate: 4.5 };
    }
    if ((g.state === 'flight' || g.state === 'settle') && this.lastHit) {
      const h = this.lastHit;
      return { eye: [h.x - 3, h.y + 4.5, 11], at: [h.x, h.y, 0], rate: 3 };
    }
    if (AIMING.has(g.state) && !p.dead) {
      // over the shoulder, looking down the lane; the farther the other side, the further back
      // and higher the eye, so both ends of the lane stay in the picture
      const qq = q && !q.dead ? q.body.getPosition() : { x: pp.x + f * 20, y: pp.y };
      const lane = Math.min(Math.abs(qq.x - pp.x), 60);
      const back = 1 + lane * 0.04, up = 4 + lane * 0.1 + Math.max(0, qq.y - pp.y) * 0.4, side = 10.5 + lane * 0.22;
      return { eye: [pp.x - f * back, pp.y + up, side], at: [pp.x + f * lane * 0.34, (pp.y + qq.y) / 2 + 0.6, -2], rate: 2.6 };
    }
    // the whole map from high on the near side
    return { eye: [WORLD.W / 2, 25, 44], at: [WORLD.W / 2, 11, 0], rate: 1.6 };
  }

  _frame(vw, vh, shx, shy) {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.prevT) / 1000);
    this.prevT = now;
    this.quality(this.g.dpr || 1);
    this._syncCaptains(dt);
    this._syncCrew();
    this._syncNuts();
    this._syncProps();
    this._syncFalls();
    this._syncSparks();
    this._syncWeather(dt);
    this._syncPuffs(dt);
    this._syncAim();
    const s = this._shot();
    if (!this.eye) { this.eye = V(...s.eye); this.look = V(...s.at); }
    const k = 1 - Math.exp(-s.rate * dt);
    this.eye.lerp(V(...s.eye), k);
    this.look.lerp(V(...s.at), k);
    const c = this.camera;
    c.aspect = vw / vh;
    c.near = 0.5;
    c.far = 500;
    c.updateProjectionMatrix();
    c.position.copy(this.eye).add(V(shx * 0.6, shy * 0.6, 0));
    c.lookAt(this.look);
    c.updateMatrixWorld();
  }

  // floating damage numbers, placed where the 3D view sees them
  drawTexts(ctx, dpr, vw, vh) {
    const fx = this.g.fx, c = this.camera, v = V();
    if (!fx || !fx.texts.length) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of fx.texts) {
      v.set(t.x, t.y, 0).project(c);
      if (v.z > 1) continue;
      const d = c.position.distanceTo(V(t.x, t.y, 0));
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

