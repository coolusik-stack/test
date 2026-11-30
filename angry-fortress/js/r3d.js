// 3D look (trial): the same 2D game drawn as a side-on diorama. Physics, turns, CPU and online play
// are untouched; only drawing changes. The islands become thick slabs (toon-lit tops and sides,
// ink edges, real shadows) with today's painted rock face on the front; fort blocks and trees become
// low-poly 3D pieces; captains, crews, nuts and effects stay 2D and are drawn over this picture.
//
// The camera sits above the play plane and looks straight along it (no tilt) through a shifted
// lens: the play plane (z = 0) then lines up exactly with the 2D canvas transform, so everything
// drawn in 2D stands where it always did, while the tops of the slabs and blocks show because the
// eye is above them.
import * as THREE from '../vendor/three.module.min.js';
import * as Art from './art.js';
import { WORLD } from './terrain.js';

const FRONT = 2.0; // island slab: metres in front of the play plane
const BACK = 4.0; //   ... and behind it
const BLOCK_D = 1.1; // fort block depth
const CAM_D = 42; // eye distance from the play plane
const CAM_UP = 20; // eye height above the middle of the screen
const ART_PPM = 32; // pixels per metre of the painted rock face

const BLOCK_COL = { wood: '#c98b4f', stone: '#a3abb5', leaf: '#7cc35a', hive: '#f2b940', mushroom: '#e0533c', crate: '#d0a060', log: '#8a5a34', trunk: '#7a5030' };
const CANOPY = {
  oak: ['#5fae4a', '#7cc35a'], chestnut: ['#6f9d3c', '#8bb84c'], blossom: ['#f3a6c6', '#fbc6dc'], maple: ['#e2572e', '#f08a3a'],
  ginkgo: ['#f1c232', '#f7da5a'], pine: ['#3f7d4e', '#4f9a5e'], snowpine: ['#3f6f5a', '#eef4fa'], snowoak: ['#cfdde8', '#f4f8fb'],
};

function toonRamp() {
  const t = new THREE.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

function inside(x, y, l) {
  let c = false;
  for (let i = 0, n = l.length, j = n - 2; i < n; j = i, i += 2) {
    const xi = l[i], yi = l[i + 1], xj = l[j], yj = l[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

function area(l) {
  let a = 0;
  for (let k = 0, n = l.length; k < n; k += 2) a += l[k] * l[(k + 3) % n] - l[(k + 2) % n] * l[k + 1];
  return a / 2;
}

const toPts = (l) => {
  const p = [];
  for (let k = 0; k < l.length; k += 2) p.push(new THREE.Vector2(l[k], l[k + 1]));
  return p;
};

export { THREE };

export class Render3D {
  // free: the camera roams (r3dcam.js), so nothing is drawn in 2D over the picture
  constructor(game, free = false) {
    this.free = free;
    this.g = game;
    this.canvas = document.createElement('canvas');
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }));
    r.setClearColor(0x000000, 0);
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 1, 400);
    this.ramp = toonRamp();
    const st = game.theme.ground;
    this.col = { grass: st.grass, soil: st.dirtDark || st.dirt, dirt: st.dirt, ink: st.outline || '#2e1a0c' };
    this.ink = new THREE.LineBasicMaterial({ color: this.col.ink, transparent: true, opacity: 0.85 });
    this.hidden = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

    // light: the sun high to the upper left and a little in front, so shadows fall back and to the right
    const night = !!game.theme.night;
    this.hemi = new THREE.HemisphereLight(night ? 0x8090c0 : 0xdfefff, night ? 0x303048 : 0x6b5a48, night ? 1.3 : 1.6);
    this.scene.add(this.hemi);
    const sun = (this.sun = new THREE.DirectionalLight(night ? 0xc8d4ff : 0xfff2dc, night ? 1.4 : 2.4));
    sun.position.set(WORLD.W / 2 - 26, 46, 30);
    sun.target.position.set(WORLD.W / 2, 8, 0);
    sun.castShadow = true;
    const sc = sun.shadow.camera;
    sc.left = -52; sc.right = 52; sc.top = 40; sc.bottom = -40; sc.near = 1; sc.far = 160;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun, sun.target);

    this.blocks = new Map();
    this.trees = new Map();
    this.casters = [];
    // the 2D home trees: a trunk and a crown of shadow only
    if (!free) for (const h of game.forest.homes) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 5.2, 10), this.hidden);
      trunk.position.set(h.x, h.y + 2.6, 0);
      const crown = new THREE.Mesh(new THREE.SphereGeometry(2.3, 14, 10), this.hidden);
      crown.position.set(h.x, h.y + 6.2, 0);
      trunk.castShadow = crown.castShadow = true;
      this.scene.add(trunk, crown);
    }
    this.terrainVersion = -1;
    this.lastMs = 0;
  }

  mat(color, extra = {}) {
    return new THREE.MeshToonMaterial({ color, gradientMap: this.ramp, ...extra });
  }

  // ------------------------------------------------------------------ islands
  _buildTerrain() {
    const t = this.g.terrain;
    if (this.land) {
      this.scene.remove(this.land, this.landEdges, this.caveBacks);
      this.land.geometry.dispose();
      this.landEdges.geometry.dispose();
      this.caveBacks.geometry.dispose();
    }
    const outer = [], holes = [];
    for (const l of t.loops) (area(l) >= 0 ? outer : holes).push(l);
    const shapes = outer.map((l) => ({ l, s: new THREE.Shape(toPts(l)) }));
    for (const h of holes) {
      const o = shapes.find((s) => inside(h[0], h[1], s.l));
      if (o) o.s.holes.push(new THREE.Path(toPts(h)));
    }
    const geo = new THREE.ExtrudeGeometry(shapes.map((s) => s.s), { depth: FRONT + BACK, bevelEnabled: false, curveSegments: 1, steps: 1 });
    geo.translate(0, 0, -BACK);
    // tops are grass, walls are soil: colour each vertex of the side walls by which way it faces
    const n = geo.attributes.normal, cols = new Float32Array(n.count * 3);
    const grass = new THREE.Color(this.col.grass), soil = new THREE.Color(this.col.soil), c = new THREE.Color();
    for (let i = 0; i < n.count; i++) {
      c.copy(n.getY(i) > 0.45 ? grass : soil);
      cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    if (!this.landMats) this.landMats = [this.mat(this.col.dirt), this.mat(0xffffff, { vertexColors: true, map: this._grain() })];
    this.land = new THREE.Mesh(geo, this.landMats);
    this.land.castShadow = this.land.receiveShadow = true;
    this.landEdges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 40), this.ink);
    // an enclosed cave goes through the slab: close it at the back with a dark wall, so what is
    // inside (a tree, a fort) shows against its gloom
    if (!this.caveMat) this.caveMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setStyle((this.g.theme.ground.cave || 'rgb(40,20,8)').replace(/rgba\((.*),[^,]*\)/, 'rgb($1)')) });
    this.caveBacks = new THREE.Mesh(new THREE.ShapeGeometry(holes.map((h) => new THREE.Shape(toPts(h)))), this.caveMat);
    this.caveBacks.position.z = -BACK + 0.05;
    this.scene.add(this.land, this.landEdges, this.caveBacks);
    // a map's tunnels and hollows with a painted back wall: the same wall, at the back of the slab
    if (!this.tunnelBacks) {
      this.tunnelBacks = [];
      for (const b of t.backs || []) {
        const col = (b.color || this.g.theme.ground.cave || 'rgb(40,20,8)').replace(/rgba\((.*),[^,]*\)/, 'rgb($1)');
        const wall = new THREE.Mesh(new THREE.PlaneGeometry(b.x1 - b.x0 + 0.5, b.y1 - b.y0 + 0.8), new THREE.MeshBasicMaterial({ color: new THREE.Color().setStyle(col) }));
        wall.position.set((b.x0 + b.x1) / 2 + 0.12, (b.y0 + b.y1) / 2 + 0.3, -BACK + 0.05);
        this.scene.add(wall);
        this.tunnelBacks.push(wall);
      }
    }
    this._paintFace();
    this._buildDecor();
    this.terrainVersion = t.version;
  }

  // A soft painted grain for the tops and walls (multiplies their grass / soil colour): blade
  // strokes and mottling, tiled every few metres.
  _grain() {
    const N = 256, cv = document.createElement('canvas');
    cv.width = cv.height = N;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#e8e8e8';
    ctx.fillRect(0, 0, N, N);
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 90; k++) {
      ctx.fillStyle = `rgba(255,255,255,${0.15 + rnd() * 0.2})`;
      ctx.beginPath(); ctx.ellipse(rnd() * N, rnd() * N, 10 + rnd() * 26, 5 + rnd() * 12, rnd() * 3, 0, 7); ctx.fill();
    }
    ctx.lineCap = 'round';
    for (let k = 0; k < 700; k++) {
      const x = rnd() * N, y = rnd() * N, l = 4 + rnd() * 9;
      ctx.strokeStyle = rnd() < 0.5 ? 'rgba(40,40,40,0.16)' : 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1.2 + rnd() * 1.4;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rnd() - 0.5) * 3, y - l); ctx.stroke();
    }
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(0.33, 0.33);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }

  // Little 3D things on the island tops: bushes and grass clumps along the back, flowers and
  // pebbles here and there. Kept off the play line (z = 0) so they never hide a captain.
  _buildDecor() {
    if (this.decor) for (const m of this.decor) { this.scene.remove(m); m.geometry.dispose(); }
    this.decor = [];
    const t = this.g.terrain, st = this.g.theme.ground;
    const spots = { bush: [], flower: [], pebble: [] };
    const hash = (x, k) => {
      let h = Math.imul(Math.round(x * 10) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(k + 1, 0xc2b2ae35);
      h = Math.imul(h ^ (h >>> 13), 0x27d4eb2f);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    };
    for (const l of t.loops) {
      const n = l.length;
      for (let k = 0; k < n; k += 2) {
        const x0 = l[k], y0 = l[k + 1], x1 = l[(k + 2) % n], y1 = l[(k + 3) % n];
        const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
        if (-dx / len < 0.6) continue; // tops only
        for (let x = Math.ceil(Math.min(x0, x1) / 0.5) * 0.5; x < Math.max(x0, x1); x += 0.5) {
          const y = y0 + (dy * (x - x0)) / dx;
          if (y < WORLD.SEA + 0.5 || !t.solid(x, y - 0.3)) continue;
          const a = hash(x, 1);
          const zb = -BACK + 0.5 + hash(x, 2) * (BACK - 1.4); // behind the play line
          if (a < 0.34) spots.bush.push([x, y, zb, 0.45 + hash(x, 3) * 0.5]);
          else if (a < 0.5) spots.flower.push([x, y, hash(x, 4) < 0.5 ? zb : 0.9 + hash(x, 5) * (FRONT - 1.2), 1]);
          else if (a < 0.58) spots.pebble.push([x, y, hash(x, 6) < 0.5 ? zb : 0.9 + hash(x, 7) * (FRONT - 1.2), 0.18 + hash(x, 8) * 0.2]);
        }
      }
    }
    const put = (geo, mat, list, lift, shadows) => {
      if (!list.length) return;
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      const o = new THREE.Object3D();
      list.forEach(([x, y, z, sc], i) => {
        o.position.set(x, y + lift * sc, z);
        o.rotation.set(0, hash(x, 9) * 6, 0);
        o.scale.setScalar(sc);
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
      });
      m.castShadow = shadows;
      m.receiveShadow = true;
      this.scene.add(m);
      this.decor.push(m);
    };
    const leafy = new THREE.Color(st.grassDark || '#3b8f27');
    put(new THREE.IcosahedronGeometry(1, 0), this.mat(leafy, { flatShading: true }), spots.bush, 0.55, true);
    const petals = (st.flowers || ['#ff7aa8', '#ffd24d', '#ffffff'])[0];
    put(new THREE.IcosahedronGeometry(0.16, 0), this.mat(petals), spots.flower, 0.2, false);
    put(new THREE.DodecahedronGeometry(1, 0), this.mat(st.pebble || '#b59a7a', { flatShading: true }), spots.pebble, 0.4, true);
  }

  // the front of every island is today's painted rock, grass lip and dangling roots
  _paintFace() {
    const g = this.g, pad = 3;
    const w = WORLD.W + pad * 2, h = WORLD.H + pad * 2;
    if (!this.face) {
      this.faceCanvas = document.createElement('canvas');
      this.faceCanvas.width = Math.round(w * ART_PPM);
      this.faceCanvas.height = Math.round(h * ART_PPM);
      this.faceTex = new THREE.CanvasTexture(this.faceCanvas);
      this.faceTex.colorSpace = THREE.SRGBColorSpace;
      this.faceTex.anisotropy = 4;
      this.face = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ map: this.faceTex, transparent: true, depthWrite: false, toneMapped: false }),
      );
      this.face.position.set(WORLD.W / 2, WORLD.H / 2, FRONT + 0.02);
      this.face.renderOrder = 2;
      this.scene.add(this.face);
    }
    const ctx = this.faceCanvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.faceCanvas.width, this.faceCanvas.height);
    ctx.setTransform(ART_PPM, 0, 0, ART_PPM, pad * ART_PPM, (WORLD.H + pad) * ART_PPM);
    // caves and tunnel backs are left open here: their inside is 3D (see _buildTerrain)
    const backs = g.terrain.backPaths;
    g.terrain.backPaths = [];
    g.terrain.draw(ctx, { ...g.theme.ground, cave: 'rgba(0,0,0,0)' }, g.pattern, { x0: -pad, x1: WORLD.W + pad, y0: -pad, y1: WORLD.H + pad });
    g.terrain.backPaths = backs;
    this.faceTex.needsUpdate = true;
  }

  // ------------------------------------------------------------------ blocks
  _blockMesh(B) {
    const col = BLOCK_COL[B.mat] || '#b08050';
    let geo;
    if (B.mat === 'trunk') {
      geo = new THREE.CylinderGeometry(B.h / 2, B.h / 2, B.w, 10);
      geo.rotateZ(Math.PI / 2);
    } else if (B.shape === 'circle') {
      geo = new THREE.CylinderGeometry(B.r, B.r, BLOCK_D, 18);
      geo.rotateX(Math.PI / 2);
    } else geo = new THREE.BoxGeometry(B.w, B.h, BLOCK_D);
    const side = this.mat(col);
    let mats = side;
    if (B.mat !== 'trunk') {
      // the block's front wears its usual drawing (grain, stitches, cracks)
      const front = this.mat(0xffffff, { map: this._blockTexture(B, 1) });
      mats = B.shape === 'circle' ? [side, front, side] : [side, side, side, side, front, side];
    }
    const m = new THREE.Mesh(geo, mats);
    m.castShadow = m.receiveShadow = true;
    m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), this.ink));
    m.userData = { front: B.mat !== 'trunk' ? (Array.isArray(mats) ? mats[B.shape === 'circle' ? 1 : 4] : null) : null, hpStep: 4 };
    this.scene.add(m);
    return m;
  }

  _blockTexture(B, hp01) {
    const PPM = 96, pad = 0.12;
    const w = (B.shape === 'circle' ? B.r * 2 : B.w) + pad * 2, h = (B.shape === 'circle' ? B.r * 2 : B.h) + pad * 2;
    const cv = document.createElement('canvas');
    cv.width = Math.max(8, Math.round(w * PPM));
    cv.height = Math.max(8, Math.round(h * PPM));
    const ctx = cv.getContext('2d');
    ctx.setTransform(PPM, 0, 0, PPM, (w / 2) * PPM, (h / 2) * PPM);
    Art.drawBlock(ctx, { material: B.mat, shape: B.shape, x: 0, y: 0, angle: 0, w: B.w, h: B.h, r: B.r, hp01, seed: B.seed, flash: 0 });
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    // the drawing has a little margin for its outline: show only the block itself on the face
    tex.repeat.set((w - pad * 2) / w, (h - pad * 2) / h);
    tex.offset.set(pad / w, pad / h);
    return tex;
  }

  _syncBlocks() {
    const seen = new Set();
    for (const B of this.g.blocks) {
      if (B.dead) continue;
      seen.add(B);
      let m = this.blocks.get(B);
      if (!m) this.blocks.set(B, (m = this._blockMesh(B)));
      const p = B.body.getPosition();
      m.position.set(p.x, p.y, 0);
      m.rotation.z = B.body.getAngle();
      // cracks show up as the block weakens (redrawn only when it crosses a step)
      const step = Math.ceil(Math.max(0, Math.min(1, B.hp / B.maxHp)) * 4);
      const f = m.userData.front;
      if (f && step !== m.userData.hpStep) {
        m.userData.hpStep = step;
        f.map.dispose();
        f.map = this._blockTexture(B, step / 4);
      }
      const fl = Math.min(1, B.flash || 0);
      for (const mm of Array.isArray(m.material) ? m.material : [m.material]) mm.emissive.setScalar(fl * 0.5);
    }
    for (const [B, m] of this.blocks) if (!seen.has(B)) this._drop(this.blocks, B, m);
  }

  // ------------------------------------------------------------------ trees
  _treeMesh(T) {
    const grp = new THREE.Group();
    const [c1, c2] = CANOPY[T.kind] || CANOPY.oak;
    const bark = this.mat('#7a5232');
    const trunkH = T.h - T.canopyR * 0.4;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.36, trunkH, 7), bark);
    trunk.position.y = trunkH / 2;
    grp.add(trunk);
    let s = T.seed || 1;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const R = T.canopyR;
    const leaves = [this.mat(c1, { flatShading: true }), this.mat(c2, { flatShading: true })];
    if (/pine/.test(T.kind)) {
      for (let k = 0; k < 3; k++) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(R * (1.05 - k * 0.25), R * 1.1, 8), leaves[k === 2 && T.kind === 'snowpine' ? 1 : 0]);
        cone.position.y = T.h - R * 0.9 + k * R * 0.62;
        grp.add(cone);
      }
    } else {
      const blobs = 6;
      for (let k = 0; k < blobs; k++) {
        const a = (k / blobs) * Math.PI * 2 + rnd();
        const rr = R * (0.5 + rnd() * 0.25);
        const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(rr, 0), leaves[k % 2]);
        blob.position.set(Math.cos(a) * R * 0.55, T.h + Math.sin(a) * R * 0.35 + R * 0.1, (rnd() - 0.5) * R * 0.9);
        blob.rotation.set(rnd() * 3, rnd() * 3, 0);
        grp.add(blob);
      }
      const top = new THREE.Mesh(new THREE.IcosahedronGeometry(R * 0.72, 0), leaves[0]);
      top.position.set(0, T.h + R * 0.35, 0);
      grp.add(top);
    }
    // the nuts still hanging in it
    const nutMat = this.mat('#a8692e');
    grp.userData.nuts = [];
    for (let k = 0; k < 6; k++) {
      const nut = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), nutMat);
      nut.position.set((k / 5 - 0.5) * R * 1.3, T.h - R * 0.55 - (k % 2) * 0.2, R * 0.5);
      grp.add(nut);
      grp.userData.nuts.push(nut);
    }
    grp.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      o.add(new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 25), this.ink));
    });
    this.scene.add(grp);
    return grp;
  }

  _syncTrees() {
    const seen = new Set();
    const time = this.g.time;
    for (const T of this.g.forest.trees) {
      if (T.dead) continue;
      seen.add(T);
      let m = this.trees.get(T);
      if (!m) this.trees.set(T, (m = this._treeMesh(T)));
      m.position.set(T.x, T.ground, 0);
      m.rotation.z = Math.sin(time * 28) * (T.shake || 0) * 0.06;
      m.userData.nuts.forEach((n, i) => (n.visible = i < (T.nuts || 0)));
    }
    for (const [T, m] of this.trees) if (!seen.has(T)) this._drop(this.trees, T, m);
  }

  _drop(map, key, obj) {
    map.delete(key);
    this.scene.remove(obj);
    obj.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of ms) if (m !== this.ink && m !== this.hidden && !this.keep?.has(m)) { if (m.map) m.map.dispose(); m.dispose(); }
    });
  }

  // ------------------------------------------------------------------ shadows of 2D things
  // Captains and nuts are drawn in 2D; an invisible stand-in for each still casts a shadow.
  _syncCasters() {
    const want = [];
    for (const p of this.g.players) if (!p.dead) { const q = p.body.getPosition(); want.push([q.x, q.y + 0.25, 0.75, 0.6]); }
    for (const P of this.g.projectiles) if (!P.dead) { const q = P.body.getPosition(); want.push([q.x, q.y, P.spec.r, P.spec.r]); }
    while (this.casters.length < want.length) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), this.hidden);
      m.castShadow = true;
      this.scene.add(m);
      this.casters.push(m);
    }
    this.casters.forEach((m, i) => {
      m.frustumCulled = false;
      const w = want[i];
      m.visible = !!w;
      if (w) { m.position.set(w[0], w[1], 0); m.scale.set(w[2], w[3], w[2] * 0.8); }
    });
  }

  // ------------------------------------------------------------------ frame
  // Draws the 3D picture into the game's 2D canvas, in place of the 2D islands and blocks.
  render(ctx, dpr, vw, vh, shx, shy) {
    const t0 = performance.now();
    const g = this.g, cam = g.cam, r = this.renderer;
    const pr = Math.min(dpr, 1.5);
    if (this.pr !== pr || this.vw !== vw || this.vh !== vh) {
      this.pr = pr; this.vw = vw; this.vh = vh;
      r.setPixelRatio(pr);
      r.setSize(vw, vh, false);
    }
    if (g.terrain.version !== this.terrainVersion) {
      const tb = performance.now();
      this._buildTerrain();
      this.buildMs = performance.now() - tb; // a crater rebuilds the islands: how long that took
    }
    this._syncBlocks();
    this._syncTrees();
    this._frame(vw, vh, shx, shy);
    r.render(this.scene, this.camera);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.canvas, 0, 0, vw * dpr, vh * dpr);
    this.lastMs = performance.now() - t0;
  }

  // The diorama lens: centred above the play plane, shifted so the plane maps exactly like the 2D
  // view (the free camera replaces this).
  _frame(vw, vh, shx, shy) {
    const cam = this.g.cam;
    this._syncCasters();
    const z = cam.zoom, near = 1, k = near / CAM_D;
    const hw = vw / 2 / z, hh = vh / 2 / z;
    const c = this.camera;
    c.position.set(cam.x + shx, cam.y + shy + CAM_UP, CAM_D);
    c.rotation.set(0, 0, 0);
    c.updateMatrixWorld();
    c.projectionMatrix.makePerspective(-hw * k, hw * k, (hh - CAM_UP) * k, (-hh - CAM_UP) * k, near, 400);
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
  }

  dispose() {
    if (this.decor) for (const m of this.decor) m.geometry.dispose();
    for (const [B, m] of this.blocks) this._drop(this.blocks, B, m);
    for (const [T, m] of this.trees) this._drop(this.trees, T, m);
    if (this.faceTex) this.faceTex.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
  }
}
