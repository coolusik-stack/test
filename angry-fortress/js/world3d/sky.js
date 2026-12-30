// Everything round the islands: the painted sky, the cloud sea they float over, islands far away,
// falling water, and the air itself (petals, snow, rain, wind).
import * as THREE from '../../vendor/three.module.min.js';
import { lib } from './assets.js';
import { col, mixc, damp, clamp, hash, windU } from './style.js';
import { WORLD } from '../terrain.js';
import { Surface, hasSurface } from './worlds.js';

const FOV_SPAN = 1.95; // how wide the painted sky is, in radians

// average colour of a band of the picture (v 0 = bottom)
function band(img, v0, v1) {
  try {
    const c = document.createElement('canvas');
    c.width = 16; c.height = 32;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, 16, 32);
    const d = x.getImageData(0, Math.floor((1 - v1) * 32), 16, Math.max(1, Math.round((v1 - v0) * 32))).data;
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    const n = (d.length / 4) * 255;
    return new THREE.Color().setRGB(r / n, g / n, b / n, THREE.SRGBColorSpace);
  } catch (e) { return null; }
}

export class Sky {
  constructor(game, scene, land, low) {
    this.g = game;
    this.scene = scene;
    this.land = land;
    this.low = low;
    this.own = [];
    const th = (this.th = game.theme), ab = th.abyss || { cloud: '#ffffff', shade: '#d6ebf7', deep: '#8fb9d8' };
    this.group = new THREE.Group();
    scene.add(this.group);
    this.fog = mixc(ab.shade, ab.cloud, 0.4);
    const solid = ab.kind && ab.kind !== 'cloud'; // something other than clouds below
    scene.fog = new THREE.Fog(this.fog, solid ? 1052 : 52, 170);
    this._sky(th);
    if (hasSurface(ab.kind)) this.floor = new Surface(scene, ab.kind, this.fog); else if (!solid) this._clouds(ab);
    this.isles = [];
    if (th.isles !== false && !th.world) this._isles(th);
    this._water(th);
    this._air(th);
  }

  // ---------------------------------------------------------------- the picture behind it all
  _sky(th) {
    const flat = document.createElement('canvas');
    flat.width = 4; flat.height = 64;
    const x = flat.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 64);
    (th.sky || ['#5fb6ea', '#a8dcf5', '#e9f8e8']).forEach((c, i, a) => gr.addColorStop(i / (a.length - 1), c));
    x.fillStyle = gr;
    x.fillRect(0, 0, 4, 64);
    const start = new THREE.CanvasTexture(flat);
    this.skyU = { t: { value: start }, view: { value: new THREE.Vector4() }, span: { value: new THREE.Vector2(1, 1) }, dim: { value: 1 } };
    const m = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, fog: false, uniforms: this.skyU,
      vertexShader: 'varying vec2 v; void main() { v = position.xy; gl_Position = vec4( position.xy, 0.9999, 1.0 ); }',
      fragmentShader: `varying vec2 v; uniform sampler2D t; uniform vec4 view; uniform vec2 span; uniform float dim;
        void main() {
          float a = view.x + atan( v.x * view.z ), e = view.y * 0.5 + atan( v.y * view.w ) * 1.15;
          vec2 uv = vec2( 0.5 + a / span.x, 0.5 + e / span.y );
          uv.x = abs( mod( uv.x + 1.0, 2.0 ) - 1.0 ); // mirrored at the sides
          gl_FragColor = vec4( texture2D( t, vec2( uv.x, clamp( abs( uv.y ), 0.004, 0.996 ) ) ).rgb * dim, 1.0 );
        }`,
    });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
    q.frustumCulled = false;
    q.renderOrder = -1000;
    this.group.add(q);
    this.own.push(q.geometry, m, start);
    this.skyU.span.value.set(FOV_SPAN, FOV_SPAN * 0.56);
    if (th.skyArt) {
      new THREE.TextureLoader().load(new URL('../../' + th.skyArt, import.meta.url).href, (t) => {
        if (this.dead) { t.dispose(); return; }
        t.generateMipmaps = false;
        t.minFilter = THREE.LinearFilter;
        this.skyU.t.value = t;
        this.skyU.span.value.y = (FOV_SPAN * t.image.naturalHeight) / t.image.naturalWidth;
        this.own.push(t);
        const c = band(t.image, 0.2, 0.55);
        if (c) { this.fog.copy(c.lerp(mixc(th.abyss.cloud, th.abyss.shade, 0.5), 0.2)); this.onSky?.(t.image); }
      });
    }
  }

  // ---------------------------------------------------------------- the cloud sea
  _clouds(ab) {
    const n = (this.nClouds = this.low ? 70 : 130), g = new THREE.InstancedBufferGeometry();
    const q = new THREE.PlaneGeometry(1, 0.5);
    g.index = q.index;
    g.setAttribute('position', q.attributes.position);
    g.setAttribute('uv', q.attributes.uv);
    const a = [], b = [];
    const list = [];
    for (let i = 0; i < n; i++) {
      const u = hash(i, 1), z = 13 - 125 * u ** 1.35, wide = 62 + (13 - z) * 0.95;
      list.push([WORLD.W / 2 + (hash(i, 2) * 2 - 1) * wide, z, (11 + 13 * hash(i, 3)) * (1 + (13 - z) * 0.006), wide, i]);
    }
    list.sort((p, r) => p[1] - r[1]);
    for (const [x, z, s, wide, i] of list) {
      a.push(x, -2.6 - (z > 4 ? 2.6 : z > -6 ? 1.2 : 0) + hash(i, 4) * 1.6 + (z < -30 ? 1.2 : 0), z, s);
      b.push(Math.floor(hash(i, 5) * 4), hash(i, 6) < 0.5 ? -1 : 1, wide, 0.25 + 0.5 * hash(i, 7));
    }
    g.setAttribute('ip', new THREE.InstancedBufferAttribute(new Float32Array(a), 4));
    g.setAttribute('ic', new THREE.InstancedBufferAttribute(new Float32Array(b), 4));
    g.instanceCount = n;
    this.cloudU = { t: { value: lib.tex.clouds }, uTime: windU.uTime, sea: { value: WORLD.SEA }, top: { value: mixc(ab.cloud, ab.shade, 0.22) }, bot: { value: mixc(ab.shade, ab.deep, 0.6) }, fogc: { value: this.fog }, mid: { value: WORLD.W / 2 } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.cloudU, transparent: true, depthWrite: false,
      vertexShader: `attribute vec4 ip, ic; uniform float uTime, sea, mid; varying vec2 vu; varying float vd, vy;
        void main() {
          vec3 c = vec3( mid + mod( ip.x - mid + uTime * ic.w + ic.z, ic.z * 2.0 ) - ic.z, sea + ip.y, ip.z );
          vec3 r = normalize( vec3( viewMatrix[0].x, 0.0, viewMatrix[2].x ) );
          vec3 p = c + r * position.x * ip.w * ic.y + vec3( 0.0, ( position.y + 0.25 ) * ip.w, 0.0 );
          vec4 mv = viewMatrix * vec4( p, 1.0 );
          vd = -mv.z; vy = uv.y;
          vec2 cell = vec2( mod( ic.x, 2.0 ), floor( ic.x / 2.0 ) );
          vu = ( cell + vec2( uv.x, uv.y ) * 0.99 + 0.005 ) * 0.5;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform sampler2D t; uniform vec3 top, bot, fogc; varying vec2 vu; varying float vd, vy;
        void main() {
          vec4 c = texture2D( t, vu );
          float l = dot( c.rgb, vec3( 0.333 ) );
          vec3 k = mix( bot, top, smoothstep( 0.5, 1.0, l ) * mix( 0.45, 1.0, smoothstep( 0.1, 0.75, vy ) ) );
          k = mix( k, fogc, smoothstep( 40.0, 150.0, vd ) * 0.75 );
          float a = c.a * smoothstep( 0.02, 0.34, vy ) * smoothstep( 4.0, 13.0, vd ) * mix( 1.0, 0.72, smoothstep( 40.0, 150.0, vd ) );
          gl_FragColor = vec4( k, a );
          if ( a < 0.01 ) discard;
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 20; // over the feet of the islands
    this.cloudMesh = mesh;
    this.group.add(mesh);
    this.own.push(g, m, q);
  }

  // ---------------------------------------------------------------- islands far off
  _isles(th) {
    const rock = lib.mat.isles.clone(), top = lib.mat.isles.clone(), st = th.ground;
    rock.color.copy(mixc((st.rockTones || [st.dirtLight || st.dirt])[0], '#c8c0c8', 0.4));
    top.color.copy(mixc(th.mid?.[1] || st.grass, st.grass, 0.35)).multiplyScalar(1.12);
    this.own.push(rock, top);
    this.isles = [];
    const spots = [[-22, 9, -58, 1.5], [96, 12, -62, 1.7], [18, 17, -92, 2.0], [60, 6, -84, 1.7], [-60, 20, -110, 2.6], [132, 22, -112, 2.8], [38, 25, -130, 2.2]];
    spots.slice(0, this.low ? 4 : 7).forEach(([x, y, z, s], i) => {
      const g = new THREE.Group(), v = (i + (th.id || '').length) % 2;
      g.add(new THREE.Mesh(lib.geo[`isle${v}_rock`], rock), new THREE.Mesh(lib.geo[`isle${v}_top`], top));
      g.position.set(x, y, z);
      g.scale.set(s * (hash(i, 8) < 0.5 ? -1 : 1), s, s);
      g.rotation.y = hash(i, 9) * 1.2 - 0.6;
      this.group.add(g);
      this.isles.push({ g, y, ph: i * 1.7 });
    });
  }

  // ---------------------------------------------------------------- water
  _water(th) {
    this.waterU = { uTime: windU.uTime, a: { value: th.night ? col('#4f8fe0') : col('#58b4ee') }, b: { value: th.night ? col('#bcd8ff') : col('#eefaff') }, fogc: { value: this.fog } };
    this.waterMat = new THREE.ShaderMaterial({
      uniforms: this.waterU, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'attribute float along; varying vec2 vu; varying float vl, vy; void main() { vu = uv; vl = along; vec4 w = modelMatrix * vec4( position, 1.0 ); vy = w.y; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform float uTime; uniform vec3 a, b, fogc; varying vec2 vu; varying float vl, vy;
        float h( vec2 p ) { return fract( sin( dot( p, vec2( 41.3, 289.1 ) ) ) * 45758.5 ); }
        float n( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h( i ), h( i + vec2( 1, 0 ) ), f.x ), mix( h( i + vec2( 0, 1 ) ), h( i + vec2( 1, 1 ) ), f.x ), f.y ); }
        void main() {
          float s = vl - uTime * 3.4;
          float k = n( vec2( vu.x * 9.0, s * 0.9 ) ) * 0.6 + n( vec2( vu.x * 21.0, s * 2.1 ) ) * 0.4;
          float edge = smoothstep( 0.0, 0.16, vu.x + ( n( vec2( 1.0, s ) ) - 0.5 ) * 0.16 ) * smoothstep( 1.0, 0.84, vu.x + ( n( vec2( 7.0, s ) ) - 0.5 ) * 0.16 );
          vec3 c = mix( a, b, smoothstep( 0.42, 0.72, k ) );
          float foam = 1.0 - edge; c = mix( c, b, foam * 0.7 );
          float mist = 1.0 - smoothstep( 0.5, 6.0, vy );
          c = mix( c, fogc, mist * 0.8 );
          gl_FragColor = vec4( c, edge * 0.88 * ( 1.0 - mist * 0.85 ) );
          #include <colorspace_fragment>
        }`,
    });
    this.own.push(this.waterMat);
    this.waters = new THREE.Group();
    this.group.add(this.waters);
  }

  // a ribbon of water along pts [[x, y], ...], `w` wide across the island, its middle at depth z
  _ribbon(pts, w, z, grow = 0) {
    const pos = [], uv = [], al = [], idx = [];
    let L = 0;
    pts.forEach(([x, y], i) => {
      if (i) L += Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]);
      const k = w * (1 + grow * L);
      for (let j = 0; j <= 4; j++) { const u = j / 4; pos.push(x, y + Math.sin(u * Math.PI) * 0.03, z + (0.5 - u) * k); uv.push(u, 0); al.push(L); }
      if (i) for (let j = 0; j < 4; j++) { const a = (i - 1) * 5 + j, b = i * 5 + j; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('along', new THREE.Float32BufferAttribute(al, 1));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, this.waterMat);
    m.renderOrder = 5;
    this.waters.add(m);
  }

  // Laid again whenever the ground changes.
  flow() {
    for (const m of [...this.waters.children]) { m.geometry.dispose(); this.waters.remove(m); }
    const s = this.g.scene, t = this.g.terrain, sea = WORLD.SEA - 1.5;
    if (!s) return;
    const drop = (x, dir, y, end) => { const p = []; for (let k = 0; k <= 16; k++) { const q = (k / 16) ** 1.5, h = q * (y - end); p.push([x + dir * 0.95 * Math.sqrt(Math.min(1, h / 1.8)), y - h]); } return p; };
    this.spray = [];
    for (const f of s.falls || []) {
      if (!t.solid(f.x - f.dir * 0.3, f.y - 0.25)) continue;
      // find the real edge out from the spring, then over it
      let x = f.x, y = t.surfaceY(x);
      const lead = [];
      for (let k = 0; k < 14; k++) { const g = t.surfaceY(x); if (g < 0 || y - g > 0.8) break; y = g; lead.push([x, y + 0.05]); x += f.dir * 0.2; }
      if (!lead.length) continue;
      this._ribbon([...lead, ...drop(x, f.dir, y, sea).slice(1)], 0.95, -1.9, 0.05);
      this.spray.push([x + f.dir * 0.9, Math.max(WORLD.SEA + 0.8, sea + 2), -1.9]);
    }
    for (const st of s.streams || []) {
      for (const L of s._streamPath(st, t)) {
        if (L.kind === 'run') { if (L.pts.length > 1) this._ribbon(L.pts.map(([x, y]) => [x, y + 0.05]), 0.8, -1.7); } else {
          this._ribbon(drop(L.x - L.dir * 0.3, L.dir, L.y0 + 0.12, L.sea ? sea : L.y1), 0.8, -1.7, 0.05);
          this.spray.push([L.x + L.dir * 0.6, L.y1 + 0.2, -1.7]);
        }
      }
    }
  }

  // ---------------------------------------------------------------- the air: seasonal drift, rain, wind
  _air(th) {
    const kind = { petal: 1, leaf: 2, snow: 3, firefly: 4, pollen: 5, mist: 5, ember: 4, stardust: 4, confetti: 2, bubble: 5 }[th.ambient] || 5;
    const own = { ember: { c: ['#ffb04a', '#ff6a2a'], up: 1.3 }, stardust: { c: ['#fff0b0', '#ffc8ff'], up: 0 }, confetti: { c: ['#ff5a7a', '#ffd23f', '#5ac8f0', '#7ce07a'] }, bubble: { c: ['#e8fffa', '#b8f4f0'], up: 0.9, size: 0.17 } }[th.ambient] || {};
    const n = { 1: 90, 2: 60, 3: 240, 4: 60, 5: 60 }[kind] * (this.low ? 0.5 : 1);
    const cs = (th.leaf || ['#ffffff']).map((c) => col(c));
    const pc = { 1: [col('#ffd3e2'), col('#ffa9c6')], 2: cs, 3: [col('#ffffff')], 4: [col('#f6ff8a'), col('#b8ffb0')], 5: [col('#fff8d0'), col('#ffffff')] }[kind];
    if (own.c) pc.splice(0, pc.length, ...own.c.map((c) => col(c)));
    const size = own.size || { 1: 0.19, 2: 0.26, 3: 0.09, 4: 0.34, 5: 0.07 }[kind];
    const make = (count, vs, fs, uniforms, blending = THREE.NormalBlending) => {
      const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1), s = [], c = [];
      g.index = q.index;
      g.setAttribute('position', q.attributes.position);
      g.setAttribute('uv', q.attributes.uv);
      for (let i = 0; i < count; i++) { s.push(hash(i, 11), hash(i, 12), hash(i, 13), hash(i, 14)); const k = pc[i % pc.length]; c.push(k.r, k.g, k.b); }
      g.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(s), 4));
      g.setAttribute('tint', new THREE.InstancedBufferAttribute(new Float32Array(c), 3));
      g.instanceCount = count;
      const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending, uniforms, vertexShader: vs, fragmentShader: fs });
      const mesh = new THREE.Mesh(g, m);
      mesh.frustumCulled = false;
      mesh.renderOrder = 30;
      this.group.add(mesh);
      this.own.push(g, q, m);
      return mesh;
    };
    this.airU = { uTime: windU.uTime, uWind: { value: 0 }, drift: { value: 0 }, at: { value: new THREE.Vector3() } };
    make(Math.round(n), `attribute vec4 seed; attribute vec3 tint; uniform float uTime, drift; uniform vec3 at; varying vec2 vu; varying vec3 vc; varying float va;
      void main() {
        vec3 box = vec3( 46.0, 24.0, 30.0 );
        vec3 v = vec3( ${kind === 4 ? '0.0' : 'drift'} , ${(own.up ?? { 1: -0.75, 2: -0.95, 3: -1.7, 4: 0.0, 5: 0.08 }[kind]).toFixed(2)} * uTime * ( 0.7 + seed.w * 0.6 ), 0.0 );
        v.x += sin( uTime * ( 0.5 + seed.w ) + seed.x * 20.0 ) * ${kind === 4 ? '1.6' : '0.7'};
        v.y += cos( uTime * ( 0.4 + seed.z ) + seed.y * 20.0 ) * ${kind === 4 ? '1.1' : '0.25'};
        vec3 p = at + mod( seed.xyz * box + v - at + box * 0.5, box ) - box * 0.5;
        float s = ${size.toFixed(3)} * ( 0.6 + seed.w * 0.8 );
        vec2 q = position.xy;
        ${kind <= 2 ? `float a = uTime * ( 1.2 + seed.x * 2.0 ) + seed.y * 6.28, b = uTime * ( 0.9 + seed.z ) + seed.w * 6.28;
          vec3 o = vec3( q.x * cos( a ), q.y * 0.62, q.x * sin( a ) ); o = vec3( o.x, o.y * cos( b ) - o.z * sin( b ), o.y * sin( b ) + o.z * cos( b ) );
          vec4 mv = viewMatrix * vec4( p + o * s, 1.0 );` : 'vec4 mv = viewMatrix * vec4( p, 1.0 ); mv.xy += q * s;'}
        va = smoothstep( 2.0, 6.0, -mv.z ) * ${kind === 4 ? 'smoothstep( -0.2, 0.8, sin( uTime * ( 1.0 + seed.x * 1.5 ) + seed.z * 20.0 ) )' : '1.0'};
        vu = uv; vc = tint; gl_Position = projectionMatrix * mv;
      }`, `varying vec2 vu; varying vec3 vc; varying float va; void main() { vec2 q = vu * 2.0 - 1.0; float r = length( q );
        ${kind <= 2 ? 'float a = step( abs( q.y ), ( 1.0 - q.x * q.x ) * 0.8 ); vec3 c = vc * ( 0.8 + 0.25 * vu.y );' : kind === 4 ? 'float a = pow( max( 0.0, 1.0 - r ), 2.0 ) + smoothstep( 0.2, 0.05, r ); vec3 c = vc;' : 'float a = smoothstep( 1.0, 0.35, r ) * 0.9; vec3 c = vc;'}
        a *= va; if ( a < 0.02 ) discard; gl_FragColor = vec4( c, a );
        #include <colorspace_fragment>
      }`, this.airU, kind === 4 ? THREE.AdditiveBlending : THREE.NormalBlending);
    // rain
    this.rainU = { uTime: windU.uTime, k: { value: 0 }, slant: { value: 0 }, at: this.airU.at };
    this.rain = make(this.low ? 260 : 520, `attribute vec4 seed; uniform float uTime, k, slant; uniform vec3 at; varying vec2 vu; varying float va;
      void main() {
        vec3 box = vec3( 44.0, 26.0, 30.0 ); float sp = 24.0 + seed.w * 9.0;
        vec3 v = vec3( slant * uTime * sp, -uTime * sp, 0.0 );
        vec3 p = at + mod( seed.xyz * box + v - at + box * 0.5, box ) - box * 0.5;
        vec3 dir = normalize( vec3( slant, -1.0, 0.0 ) );
        vec4 a = viewMatrix * vec4( p, 1.0 ), b = viewMatrix * vec4( dir, 0.0 );
        vec2 side = normalize( vec2( -b.y, b.x ) );
        a.xyz += b.xyz * position.y * 1.5; a.xy += side * position.x * 0.03;
        va = step( seed.w, k ) * smoothstep( 1.0, 5.0, -a.z );
        vu = uv; gl_Position = projectionMatrix * a;
      }`, `varying vec2 vu; varying float va; void main() { float a = va * 0.5 * sin( vu.y * 3.14 ); if ( a < 0.02 ) discard; gl_FragColor = vec4( 0.86, 0.93, 1.0, a ); }`, this.rainU);
    // lines of wind, sweeping across in soft curls
    this.gustU = { uTime: windU.uTime, k: { value: 0 }, dir: { value: 1 }, run: { value: 0 }, at: this.airU.at };
    const wg = new THREE.InstancedBufferGeometry(), wq = new THREE.PlaneGeometry(1, 1, 24, 1), ws = [];
    wg.index = wq.index;
    wg.setAttribute('position', wq.attributes.position);
    wg.setAttribute('uv', wq.attributes.uv);
    for (let i = 0; i < 22; i++) ws.push(hash(i, 21), hash(i, 22), hash(i, 23), hash(i, 24));
    wg.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(ws), 4));
    wg.instanceCount = 22;
    const wm = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.gustU,
      vertexShader: `attribute vec4 seed; uniform float uTime, k, dir, run; uniform vec3 at; varying vec2 vu; varying float va;
        void main() {
          vec3 box = vec3( 60.0, 17.0, 16.0 );
          vec3 p = at + vec3( 0.0, 1.5, -4.0 ) + mod( seed.xyz * box + vec3( run * ( 0.7 + seed.w * 0.6 ), 0.0, 0.0 ) - vec3( at.x, 0.0, 0.0 ) + box * 0.5, box ) - box * 0.5;
          float x = position.x * ( 5.0 + seed.w * 5.0 );
          p.x += x; p.y += sin( x * 0.55 + seed.x * 6.28 + uTime ) * 0.35 + position.y * 0.055;
          va = step( seed.w * 0.9, k ) * ( 0.25 + 0.5 * k );
          vu = uv; gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
        }`,
      fragmentShader: 'varying vec2 vu; varying float va; void main() { float a = va * pow( sin( vu.x * 3.14159 ), 1.5 ); if ( a < 0.01 ) discard; gl_FragColor = vec4( 1.0, 1.0, 1.0, a ); }',
    });
    const wmesh = new THREE.Mesh(wg, wm);
    wmesh.frustumCulled = false;
    wmesh.renderOrder = 31;
    this.group.add(wmesh);
    this.own.push(wg, wq, wm);
  }

  sync(dt, camera, look) {
    const g = this.g, wind = g.wind || 0, gust = g.event === 'gust';
    windU.uTime.value = g.time % 1000;
    windU.uWind.value = damp(windU.uWind.value, clamp(wind / 12, -1, 1) * (gust ? 1.6 : 1), 2, dt);
    // where the camera looks, for the sky picture
    const e = camera.matrixWorld.elements, fx = -e[8], fy = -e[9], fz = -e[10];
    this.skyU.view.value.set(Math.atan2(fx, -fz) * 0.55, Math.asin(clamp(fy, -1, 1)), Math.tan((camera.fov * Math.PI) / 360) * camera.aspect, Math.tan((camera.fov * Math.PI) / 360));
    this.airU.at.value.copy(look);
    this.airU.drift.value = (this.airU.drift.value + wind * 0.55 * dt) % 4600;
    this.rainK = damp(this.rainK || 0, g.event === 'rain' ? 1 : 0, 2.2, dt);
    this.rainU.k.value = this.rainK > 0.01 ? this.rainK : 0;
    this.rain.visible = this.rainK > 0.01;
    this.rainU.slant.value = clamp(wind * 0.025, -0.5, 0.5);
    this.skyU.dim.value = 1 - 0.32 * this.rainK;
    const k = clamp((Math.abs(wind) - 1) / 12, 0, 1);
    this.gustU.k.value = damp(this.gustU.k.value, gust ? 1 : k * 0.6, 2, dt);
    this.gustU.run.value += Math.sign(wind || 1) * (6 + 20 * k + (gust ? 14 : 0)) * dt;
    if (this.cloudU) this.cloudU.sea.value = WORLD.SEA;
    this.floor?.sync();
    for (const i of this.isles) i.g.position.y = i.y + Math.sin(g.time * 0.35 + i.ph) * 0.5;
  }

  dispose() {
    this.dead = true;
    this.floor?.dispose();
    this.scene.remove(this.group);
    for (const m of this.waters.children) m.geometry.dispose();
    for (const o of this.own) o.dispose();
  }
}
