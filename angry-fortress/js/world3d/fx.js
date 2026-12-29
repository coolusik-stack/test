// Bursts and sparks. The match's own particles (fx.js) are given bodies here: soft smoke lit like the
// clouds, fire that cools from white to red, glowing sparks, tumbling stones. On top of those come
// a few that only the 3D world has: soil thrown out of a crater, the glow of windows, a blast's light.
import * as THREE from '../../vendor/three.module.min.js';
import { lib } from './assets.js';
import { col, hash, mixc, clamp } from './style.js';
import { WORLD } from '../terrain.js';

const CELLS = { glow: 8, disc: 9, star: 10, heart: 11, leaf: 12, streak: 13, ring: 14, bee: 15 };
let atlas = null;

function makeAtlas() {
  // smoke puffs on top (from Blender), simple shapes below
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const x = c.getContext('2d');
  x.drawImage(lib.tex.puffs.image, 0, 0, 512, 256);
  const at = (i, f) => { x.save(); x.translate((i % 4) * 128 + 64, Math.floor(i / 4) * 128 + 64); f(); x.restore(); };
  const rad = (r, stops) => { const g = x.createRadialGradient(0, 0, 0, 0, 0, r); stops.forEach(([k, a]) => g.addColorStop(k, `rgba(255,255,255,${a})`)); x.fillStyle = g; x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill(); };
  at(8, () => rad(62, [[0, 1], [0.18, 0.75], [0.45, 0.25], [1, 0]]));
  at(9, () => rad(56, [[0, 1], [0.86, 1], [1, 0]]));
  x.fillStyle = '#fff';
  at(10, () => { x.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 25 : 56, a = (i * Math.PI) / 5 - Math.PI / 2; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.closePath(); x.lineJoin = 'round'; x.lineWidth = 6; x.strokeStyle = '#fff'; x.fill(); x.stroke(); });
  at(11, () => { x.beginPath(); x.moveTo(0, 48); x.bezierCurveTo(-76, -4, -40, -62, 0, -24); x.bezierCurveTo(40, -62, 76, -4, 0, 48); x.fill(); });
  at(12, () => { x.beginPath(); x.moveTo(-54, 0); x.quadraticCurveTo(0, -46, 54, 0); x.quadraticCurveTo(0, 46, -54, 0); x.fill(); x.strokeStyle = 'rgba(0,0,0,0.25)'; x.lineWidth = 4; x.beginPath(); x.moveTo(-54, 0); x.lineTo(44, 0); x.stroke(); });
  at(13, () => { const g = x.createLinearGradient(-60, 0, 60, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.8, '#fff'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.beginPath(); x.ellipse(0, 0, 60, 13, 0, 0, 7); x.fill(); });
  at(14, () => { const g = x.createRadialGradient(0, 0, 34, 0, 0, 62); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.72, 'rgba(255,255,255,0.95)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 62, 0, 7); x.fill(); });
  at(15, () => { x.fillStyle = 'rgba(235,248,255,0.9)'; x.beginPath(); x.ellipse(-6, -30, 15, 24, -0.4, 0, 7); x.ellipse(16, -28, 13, 22, 0.4, 0, 7); x.fill(); x.fillStyle = '#ffc928'; x.beginPath(); x.ellipse(0, 6, 40, 29, 0, 0, 7); x.fill(); x.fillStyle = '#2b1a12'; x.fillRect(-14, -22, 11, 56); x.fillRect(9, -21, 10, 54); x.beginPath(); x.arc(31, 0, 6, 0, 7); x.fill(); });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 2;
  return t;
}

const MAX = 720, ROCKS = 220;

export class Fx {
  constructor(game, scene, low) {
    this.g = game;
    this.scene = scene;
    this.low = low;
    atlas ||= makeAtlas();
    const g = (this.geo = new THREE.InstancedBufferGeometry()), q = new THREE.PlaneGeometry(1, 1);
    g.index = q.index;
    g.setAttribute('position', q.attributes.position);
    g.setAttribute('uv', q.attributes.uv);
    const attr = (n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    this.a = { ip: attr('ip', 4), is: attr('is', 4), ic: attr('ic', 4) };
    this.mat = new THREE.ShaderMaterial({
      uniforms: { t: { value: atlas } }, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
      // ip: place, turn; is: width, height, cell, add (0 covers what is behind, 1 only adds light); ic: colour, alpha
      vertexShader: `attribute vec4 ip, is, ic; varying vec2 vu; varying vec4 vc; varying float vk;
        void main() {
          vec4 mv = viewMatrix * vec4( ip.xyz, 1.0 );
          float c = cos( ip.w ), s = sin( ip.w ); vec2 q = position.xy * is.xy;
          mv.xy += vec2( q.x * c - q.y * s, q.x * s + q.y * c );
          vec2 cell = vec2( mod( is.z, 4.0 ), 3.0 - floor( is.z / 4.0 ) );
          vu = ( cell + uv * 0.98 + 0.01 ) * 0.25; vc = ic; vk = is.w; gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform sampler2D t; varying vec2 vu; varying vec4 vc; varying float vk;
        void main() { vec4 c = texture2D( t, vu ); c.a *= vc.a; if ( c.a < 0.004 ) discard; gl_FragColor = vec4( c.rgb * vc.rgb, 1.0 );
          #include <colorspace_fragment>
          gl_FragColor = vec4( gl_FragColor.rgb * c.a, c.a * ( 1.0 - vk ) ); }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 40;
    scene.add(this.mesh);
    // solid bits: chipped stones, tinted to what broke
    this.rocks = new THREE.InstancedMesh(lib.geo.rock1, lib.mat.rocks, ROCKS);
    this.rocks.frustumCulled = false;
    this.rocks.castShadow = true;
    scene.add(this.rocks);
    this.own = [];
    this.light = low ? null : new THREE.PointLight('#ffb060', 0, 26, 1.6);
    if (this.light) scene.add(this.light);
    this.c = new THREE.Color();
    this.o = new THREE.Object3D();
    this.colors = new Map();
    this.dust = mixc(game.theme.ground.dirtLight || '#a08060', '#fff4e4', 0.55); // smoke picks up the soil's colour
  }

  rgb(s, fb) {
    let c = this.colors.get(s);
    if (!c) { c = col(s, fb); if (this.colors.size > 300) this.colors.clear(); this.colors.set(s, c); }
    return c;
  }

  put(x, y, z, w, h, rot, cell, add, c, a) {
    if (this.n >= MAX) return;
    const i = this.n++ * 4, A = this.a;
    A.ip.array[i] = x; A.ip.array[i + 1] = y; A.ip.array[i + 2] = z; A.ip.array[i + 3] = rot;
    A.is.array[i] = w; A.is.array[i + 1] = h; A.is.array[i + 2] = cell; A.is.array[i + 3] = add;
    A.ic.array[i] = c.r; A.ic.array[i + 1] = c.g; A.ic.array[i + 2] = c.b; A.ic.array[i + 3] = a;
  }

  rock(x, y, z, s, r, c) {
    if (this.r >= ROCKS) return;
    const o = this.o;
    o.position.set(x, y, z);
    o.rotation.set(r, r * 1.3, r * 0.7);
    o.scale.setScalar(s);
    o.updateMatrix();
    this.rocks.setMatrixAt(this.r, o.matrix);
    this.rocks.setColorAt(this.r++, c);
  }

  // Soil flies out of a fresh crater: stones, a ring of dust, a slow plume.
  crater(x, y, r) {
    const st = this.g.theme.ground, n = Math.round(10 + r * 9);
    const cs = [col(st.dirt), col(st.dirtDark), mixc((st.rockTones || [st.pebble2 || '#8c7358'])[0], '#ffffff', 0.05), col(st.grass)];
    for (let i = 0; i < n; i++) {
      const a = Math.PI * (0.12 + 0.76 * Math.random()), v = (4 + Math.random() * 6) * Math.sqrt(r), q = Math.random() * 6.28;
      this.own.push({ k: 'rock', x: x + (Math.random() - 0.5) * r, y: y + Math.random() * r * 0.4, z: (Math.random() - 0.3) * 1.6, vx: Math.cos(a) * v * 0.9, vy: Math.sin(a) * v, vz: Math.sin(q) * 4.2, s: 0.1 + Math.random() * 0.2 * Math.min(1.6, r), c: cs[i % 7 === 0 ? 3 : i % 3], life: 1.5, max: 1.5, w: 6 + Math.random() * 10 });
    }
    for (let i = 0; i < (this.low ? 7 : 14); i++) {
      const q = (i / 14) * 6.28;
      this.own.push({ k: 'dust', x: x + Math.cos(q) * r * 0.7, y: y + 0.2, z: Math.sin(q) * r * 0.7, vx: Math.cos(q) * 3.2, vy: 0.8 + Math.random() * 1.6, vz: Math.sin(q) * 2.4, s: 0.38 * r + Math.random() * 0.35, grow: 1.3, c: mixc(st.dirtLight || st.dirt, '#ffffff', 0.4), life: 0.7 + Math.random() * 0.5, max: 1.2, cell: i % 8 });
    }
  }

  flash(x, y, r) { this.lightT = 1; this.lightK = r; this.light?.position.set(x, y + 0.6, 2.2); }

  sync(dt, camera, dist = 24) {
    this.dist = dist;
    this.cam = camera;
    const g = this.g, parts = g.fx?.parts || [], c = this.c;
    this.n = 0;
    this.r = 0;

    let id = 0;
    // the 3D world's own
    for (let i = this.own.length - 1; i >= 0; i--) {
      const p = this.own[i];
      p.life -= dt;
      if (p.life <= 0 || p.y < WORLD.SEA - 3) { this.own.splice(i, 1); continue; }
      const k = p.life / p.max;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.k === 'rock') {
        p.vy -= 15 * dt;
        this.rock(p.x, p.y, p.z, p.s * Math.min(1, k * 4), (p.max - p.life) * p.w, p.c);
      } else {
        const d = Math.exp(-2.8 * dt);
        p.vx *= d; p.vy *= d; p.vz *= d;
        const r = p.s * (1 + (1 - k) * p.grow) * 2;
        this.put(p.x, p.y, p.z, r, r, p.cell + (1 - k), p.cell, 0, p.c, Math.min(0.6, k * 1.1) * Math.min(1, (p.max - p.life) * 8 + 0.2));
      }
    }
    for (const pass of [0, 1]) for (const p of parts) {
      if ((p.type === 'smoke' || p.type === 'puff') !== !pass) continue; // fire and sparks over smoke
      id = p._i ??= (this.count = (this.count || 0) + 1);
      const age = p.max - p.life, k = p.life / p.max, z = (p.z || 0) + (hash(id, 1) - 0.42) * (0.5 + age * 2.6);
      const a2 = Math.min(1, k * 2.4);
      switch (p.type) {
        case 'ring': { const r = ((p.size || 0.3) + (1 - k) * (p.grow || 1) * 0.35) * 2.2; this.put(p.x, p.y, 0.4, r, r, 0, CELLS.ring, 0.6, this.rgb('#fff4d8'), k * 0.9); break; }
        case 'flashball': { const r = p.size * 4.4; this.put(p.x, p.y, 0.5, r, r, 0, CELLS.glow, 1, this.rgb('#ffdf9a'), k); if (!p._lit) { p._lit = true; this.flash(p.x, p.y, p.size); } break; }
        case 'fire': {
          const r = p.size * (1 + (1 - k) * 1.5) * 2.1;
          c.setHSL(0.015 + 0.085 * k * k, 1, 0.24 + 0.4 * k * k);
          this.put(p.x, p.y, z * 0.7, r * 1.15, r * 1.15, id * 2.4 + age * 1.5, id % 8, 0.5 + 0.35 * k, c, Math.min(1, k * 1.8));
          if (k > 0.45) this.put(p.x, p.y, z * 0.7, r * 1.9, r * 1.9, 0, CELLS.glow, 1, this.rgb('#ff8a2a'), (k - 0.45) * 0.7);
          break;
        }
        case 'smoke': { const r = p.size * (1 + (1 - k) * (p.grow || 1) * 1.2) * 2.5; this.put(p.x, p.y, z, r, r, id * 1.7 + age * 0.5, id % 8, 0, c.copy(this.rgb(p.color, '#8a8280')).lerp(this.dust, 0.45 + 0.25 * (1 - k)), Math.min(1, k * 1.4) * Math.min(1, age * 5) * 0.62); break; }
        case 'puff': { const r = p.size * (1 + (1 - k) * (p.grow || 1)) * 2.3; this.put(p.x, p.y, z, r, r, id * 1.7 + age * 0.6, id % 8, 0, this.rgb(p.color, '#e8dccc'), k * 0.85); break; }
        case 'spark': { const v = Math.hypot(p.vx, p.vy); this.put(p.x, p.y, z, 0.35 + v * 0.05, 0.16, Math.atan2(p.vy, p.vx), CELLS.streak, 1, this.rgb(p.color, '#ffe9a0'), a2); break; }
        case 'star': this.put(p.x, p.y, z, p.size * 2.6, p.size * 2.6, p.rot, CELLS.star, 0.15, this.rgb(p.color, '#ffe45c'), a2); this.put(p.x, p.y, z, p.size * 5, p.size * 5, 0, CELLS.glow, 1, this.rgb('#ffcf4a'), a2 * 0.35); break;
        case 'feather': case 'leaf': this.put(p.x, p.y, z, p.size * 2.4, p.size * (0.7 + 0.9 * Math.abs(Math.sin(p.rot * 1.7))), p.rot, CELLS.leaf, 0, this.rgb(p.color, '#7cc443'), a2); break;
        case 'needle': this.put(p.x, p.y, z, p.size * 3.4, 0.16, Math.atan2(p.vy, p.vx), CELLS.streak, 0, this.rgb(p.color, '#8bc34a'), a2); break;
        case 'drop': this.put(p.x, p.y, z, p.size * 2.2, p.size * 2.2, 0, CELLS.disc, 0, this.rgb(p.color, '#dff4ff'), a2 * 0.9); break;
        case 'seed': this.put(p.x, p.y, z, p.size * 2.6, p.size * 2.6, p.rot * 0.3, CELLS.star, 0.3, this.rgb('#ffffff'), a2 * 0.8); break;
        case 'bee': this.put(p.x, p.y, 0.5 + z * 0.3, p.size * 3 * (p.vx < 0 ? -1 : 1), p.size * 3, 0, CELLS.bee, 0, this.rgb('#ffffff'), Math.min(1, k * 3)); break;
        case 'trailpuff': this.put(p.x, p.y, z * 0.2, p.size * 2.4, p.size * 2.4, 0, CELLS.glow, 0.5, this.rgb(p.color, '#ffffff'), Math.min(0.9, k * 1.5)); break;
        case 'acornbit': this.rock(p.x, p.y, z, p.size * 1.6, p.rot, this.rgb('#c47a35')); break;
        default: this.rock(p.x, p.y, z, (p.size || 0.1) * 1.9 * Math.min(1, k * 4), p.rot || 0, this.rgb(p.color, '#b09070'));
      }
    }
    this._trails();
    // stars going round a dazed head
    for (const [x, y, z] of this.dizzy || []) for (let i = 0; i < 5; i++) {
      const a = g.time * 4.2 + (i * Math.PI * 2) / 5, s = 0.36 + 0.06 * Math.sin(g.time * 9 + i);
      this.put(x + Math.cos(a) * 0.85, y + Math.sin(g.time * 3 + i) * 0.05, z + Math.sin(a) * 0.85, s, s, a, CELLS.star, 0.15, this.rgb('#ffe45c'), 1);
    }
    // a captain with the 깡 up: flames licking round the cart; armed, a blaze
    for (const p of g.players) {
      if (p.dead || (p.kk !== 1 && p.kk !== 2)) continue;
      const q = p.body.getPosition(), n = p.kk === 2 ? 12 : 5, big = p.kk === 2 ? 1 : 0.6;
      this.put(q.x, q.y + 0.2, p.z - 0.4, 4.2 * big, 4.2 * big, 0, CELLS.glow, 1, this.rgb('#ff9a2a'), 0.35 + 0.12 * Math.sin(g.time * 7));
      for (let i = 0; i < n; i++) {
        const ph = (g.time * 1.5 + i * 0.37) % 1, a = i * 2.4, s = (1 - ph) * 0.75 * big + 0.1;
        c.setHSL(0.02 + 0.1 * (1 - ph), 1, 0.5);
        this.put(q.x + Math.cos(a) * 0.95, q.y - 0.55 + ph * 2.3 * big, p.z + Math.sin(a) * 0.8, s, s * 1.2, a + ph, i % 8, 0.75, c, (1 - ph) * 0.8);
      }
    }
    // the nut thrown with it burns all the way
    for (const P of g.projectiles) if (P.kk && !P.dead) { const q = P.body.getPosition(); this.put(q.x, q.y, P.z, 2.4, 2.4, 0, CELLS.glow, 1, this.rgb('#ffb02a'), 0.8); if (Math.random() < 0.7) this.own.push({ k: 'dust', x: q.x, y: q.y, z: P.z, vx: (Math.random() - 0.5) * 1.5, vy: 0.6, vz: 0, s: 0.24, grow: 1.6, c: this.rgb('#ff8a2a'), life: 0.45, max: 0.45, cell: Math.floor(Math.random() * 8) }); }
    // warm light in the windows and lanterns
    const night = g.theme.night ? 1 : 0.32;
    for (const w of this.glows || []) this.put(w[0], w[1], w[2], w[3], w[3], 0, CELLS.glow, 1, this.rgb('#ffb84a'), night * (0.75 + 0.1 * Math.sin(g.time * 3 + w[0])));
    for (const s of this.spray || []) for (let i = 0; i < 3; i++) { const ph = (g.time * 0.5 + i / 3 + s[0]) % 1; this.put(s[0] + (i - 1) * 0.35, s[1] + ph * 0.7, s[2] + 0.4, 0.9 + ph * 1.5, 0.9 + ph * 1.5, i + ph, i + 2, 0, this.rgb('#ffffff'), 0.35 * (1 - ph) * Math.min(1, ph * 5)); }
    this.geo.instanceCount = this.n;
    for (const n in this.a) { this.a[n].needsUpdate = true; this.a[n].clearUpdateRanges(); this.a[n].addUpdateRange(0, this.n * 4); }
    this.rocks.count = this.r;
    this.rocks.instanceMatrix.needsUpdate = true;
    if (this.rocks.instanceColor) this.rocks.instanceColor.needsUpdate = true;
    if (this.light) { this.lightT = Math.max(0, (this.lightT || 0) - dt * 3.4); this.light.intensity = this.lightT * this.lightT * 130 * (this.lightK || 1); }

  }

  // the marks a shot leaves in the air, in the captain's own style
  _trails() {
    const g = this.g, cur = g.players[g.turn], kind = cur.look?.trail;
    const RB = ['#ff5d5d', '#ffa23a', '#ffd83a', '#6ee06a', '#4fb8ff', '#a77bff'];
    const draw = (list, alpha) => list.forEach((d, i) => {
      const s = d.s;
      if (kind === 'leaf') this.put(d.x, d.y, d.z || 0, s * 2.6, s * 1.6, i * 1.1, CELLS.leaf, 0, this.rgb(i % 2 ? '#8fd45e' : '#5fb03a'), alpha);
      else if (kind === 'star') this.put(d.x, d.y, d.z || 0, s * 2.9, s * 2.9, i * 0.5, CELLS.star, 0.2, this.rgb(i % 2 ? '#fff6b0' : '#ffd23f'), alpha);
      else if (kind === 'heart') this.put(d.x, d.y, d.z || 0, s * 2.7, s * 2.7, 0, CELLS.heart, 0, this.rgb(i % 2 ? '#ff9cc4' : '#ff5d8f'), alpha);
      else this.put(d.x, d.y, d.z || 0, s * 2.1, s * 2.1, 0, CELLS.disc, 0, this.rgb(kind === 'rainbow' ? RB[i % 6] : '#ffffff'), alpha);
    });
    if (['aim', 'ai-aim', 'remote'].includes(g.state) && cur.lastTrail?.length) draw(cur.lastTrail, 0.42);
    if (['flight', 'settle'].includes(g.state) && g.currentTrail) draw(g.currentTrail, 0.85);
    // the aim guide
    const a = g.aim;
    if (a && !a.ai && ['aim', 'remote'].includes(g.state)) {
      const G = g.guidePoints ? g.guidePoints(cur) : null;
      if (G) {
        // cream dots with a dark rim, 12 to 7 pixels across from any distance: nothing in the weather looks like them
        const cam = this.cam, m = (2 * Math.tan((cam.fov * Math.PI) / 360)) / (g.cssH || 390);
        const N = (this.ndc ||= new THREE.Vector3());
        G.pts.forEach(([x, y, z], i) => {
          const off = clamp((1.02 - N.set(x, y, z).project(cam).y) / 0.3, 0, 1); // thinning away toward the top edge
          if (off <= 0.05) return;
          const s = (0.35 + 0.65 * off) * (12 - 5 * (i / G.max)) * m * Math.hypot(x - cam.position.x, y - cam.position.y, z - cam.position.z);
          this.put(x, y, z + 0.02, s * 1.62, s * 1.62, 0, CELLS.disc, 0, this.rgb('#2e1a10'), 0.95);
          this.put(x, y, z + 0.05, s, s, 0, CELLS.disc, 0, this.rgb('#fff0c4'), 1);
        });
        if (G.hit) { const s = 0.75 + 0.1 * Math.sin(g.time * 8); this.put(G.hit[0], G.hit[1], G.hit[2] + 0.3, s, s, 0, CELLS.ring, 0, this.rgb('#ff5a46'), 0.95); }
      }
    }
  }

  dispose() {
    this.scene.remove(this.mesh, this.rocks);
    if (this.light) this.scene.remove(this.light);
    this.geo.dispose();
    this.mat.dispose();
    this.rocks.dispose();
  }
}

