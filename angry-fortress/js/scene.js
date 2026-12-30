// Sky-forest backdrop: sky, sun or moon with faint light shafts, two layers of distant floating
// islands in the mist, undergrowth behind the playfield, waterfalls spilling off the islands, the
// bottomless sea of clouds underneath, and a little drifting pollen / petals / leaves / snow /
// fireflies. All of it stays quiet and pale (lower value range, washed toward the sky, slow, few
// moving things) so the islands, the carts and the shot are what the eye finds.
import { rng, noise1D, clamp } from './util.js';
import { WORLD } from './terrain.js';

const YREF = 12; // world height where parallax layers line up with the playfield
const TAU = Math.PI * 2;

// '#rrggbb' a toward b by t, as '#rrggbb'
function mix(a, b, t) {
  const p = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

// A closed polygon from [x, y] points.
function poly(p, pts) {
  p.moveTo(pts[0][0], pts[0][1]);
  for (let k = 1; k < pts.length; k++) p.lineTo(pts[k][0], pts[k][1]);
  p.closePath();
}

// One distant tree standing at (tx, g): a round broadleaf of three puffs, or a three-tier pine.
function farTree(kind, tx, g, s2, canopy, hi) {
  if (kind === 'pine') {
    for (let k = 0; k < 3; k++) {
      const ww = (1.0 - k * 0.25) * s2, yy = g - 0.3 * s2 - k * 0.7 * s2;
      poly(canopy, [[tx - ww, yy], [tx, yy - 1.1 * s2], [tx + ww, yy]]);
      poly(hi, [[tx - ww * 0.5, yy - 0.15 * s2], [tx - 0.05, yy - 1.0 * s2], [tx + ww * 0.05, yy - 0.15 * s2]]);
    }
    return;
  }
  const cy = g - 0.9 * s2;
  for (const [dx, dy, rr] of [[-0.45, 0.25, 0.6], [0.45, 0.3, 0.6], [0, -0.2, 0.75]]) {
    canopy.moveTo(tx + dx * s2 + rr * s2, cy + dy * s2);
    canopy.arc(tx + dx * s2, cy + dy * s2, rr * s2, 0, TAU);
    hi.moveTo(tx + dx * s2 - 0.15 * s2 + rr * s2 * 0.5, cy + dy * s2 - 0.2 * s2);
    hi.arc(tx + dx * s2 - 0.15 * s2, cy + dy * s2 - 0.2 * s2, rr * s2 * 0.5, 0, TAU);
  }
}

// What stands on a distant island, by the map's backdrop (levels.js BACKDROP). The island runs
// from cx - w to cx + w with its ground at g (canvas y, up is negative); sc is the layer's scale.
function crown(shape, cx, w, g, sc, r, canopy, hi) {
  const row = (kind, a, b, size = 1) => {
    for (let tx = a; tx <= b; tx += r.range(0.9, 1.6) * sc * size) farTree(kind, tx, g, r.range(0.75, 1.2) * sc * size, canopy, hi);
  };
  const edgeTrees = (kind, a, b, size) => { // a tree or two on what's left of the island beside the landmark
    if (a - (cx - w) > 0.9 * sc) row(kind, cx - w + 0.5 * sc, a - 0.4 * sc, size);
    if (cx + w - b > 0.9 * sc) row(kind, b + 0.4 * sc, cx + w - 0.5 * sc, size);
  };
  if (shape === 'mesa') {
    // a flat-topped sandstone butte, its layers catching the light
    const bw = Math.min(w * 0.85, r.range(1.6, 3) * sc), H = r.range(2.2, 4.2) * sc, tw = bw * r.range(0.45, 0.7);
    const mx = cx + r.range(-0.3, 0.3) * (w - bw);
    poly(canopy, [[mx - bw, g], [mx - bw * 0.82, g - H * 0.5], [mx - tw * 1.05, g - H * 0.92], [mx - tw, g - H], [mx + tw, g - H], [mx + tw * 1.1, g - H * 0.9], [mx + bw * 0.8, g - H * 0.45], [mx + bw, g]]);
    for (let k = 1; k <= 3; k++) {
      const f = k / 4, half = (bw + (tw - bw) * f) * 0.86;
      hi.rect(mx - half, g - H * f - 0.08 * sc, half * 1.7, 0.15 * sc);
    }
    hi.rect(mx - tw, g - H, tw * 2, 0.2 * sc);
    edgeTrees('round', mx - bw, mx + bw, 0.6);
  } else if (shape === 'spire') {
    // rock needles, one to three, a sunlit sliver down each
    const n = w > 3.4 * sc ? 2 + (r() < 0.4 ? 1 : 0) : 1;
    for (let k = 0; k < n; k++) {
      const b = r.range(0.45, 0.85) * sc, H = r.range(3, 6.5) * sc * (k ? 0.7 : 1);
      const x = n === 1 ? cx + r.range(-0.3, 0.3) * w : cx - w * 0.6 + (1.2 * w * k) / (n - 1) + r.range(-0.3, 0.3) * sc;
      poly(canopy, [[x - b, g], [x - b * 0.75, g - H * 0.4], [x - b * 0.45, g - H * 0.8], [x - b * 0.15, g - H], [x + b * 0.25, g - H * 0.96], [x + b * 0.5, g - H * 0.7], [x + b * 0.8, g - H * 0.35], [x + b, g]]);
      poly(hi, [[x - b * 0.7, g - 0.2 * sc], [x - b * 0.45, g - H * 0.75], [x - b * 0.18, g - H * 0.96], [x - b * 0.28, g - H * 0.6], [x - b * 0.42, g - 0.2 * sc]]);
      if (r() < 0.5) farTree('pine', x + 0.05 * b, g - H + 0.05 * sc, 0.32 * sc, canopy, hi);
    }
  } else if (shape === 'shroom') {
    // giant mushrooms: a leaning stalk under a spotted dome
    const n = w > 3.4 * sc ? 2 : 1;
    for (let k = 0; k < n + 1; k++) {
      const small = k === n;
      const R = (small ? r.range(0.45, 0.7) : r.range(1.1, 2.1)) * sc, H = (small ? r.range(0.7, 1.1) : r.range(1.8, 4.2)) * sc;
      const x = cx + (n === 1 ? (small ? 0.6 * w : r.range(-0.3, 0.2) * w) : small ? 0 : (k ? 0.55 : -0.55) * w);
      const st = R * 0.24, lean = r.range(-0.35, 0.35) * R, cy = g - H;
      canopy.moveTo(x - st, g);
      canopy.quadraticCurveTo(x - st * 0.4 + lean * 0.3, g - H * 0.5, x - st * 0.7 + lean, cy);
      canopy.lineTo(x + st * 0.7 + lean, cy);
      canopy.quadraticCurveTo(x + st * 0.6 + lean * 0.3, g - H * 0.5, x + st, g);
      canopy.closePath();
      canopy.moveTo(x + lean + R, cy + 0.12 * R);
      canopy.ellipse(x + lean, cy + 0.12 * R, R, R * 0.62, 0, 0, Math.PI, true);
      canopy.closePath();
      for (const [u, v, rr] of [[-0.45, 0.25, 0.16], [0.1, 0.42, 0.13], [0.5, 0.18, 0.11], [-0.1, 0.12, 0.09]]) {
        const sx = x + lean + u * R, sy = cy + 0.12 * R - v * R;
        hi.moveTo(sx + rr * R, sy);
        hi.ellipse(sx, sy, rr * R, rr * R * 0.75, 0, 0, TAU);
      }
    }
  } else if (shape === 'bigtree') {
    // one giant tree: a flared trunk under a heaped crown, small trees around its feet
    const x = cx + r.range(-0.25, 0.25) * w, H = r.range(2.8, 4.6) * sc, tw = r.range(0.3, 0.45) * sc;
    poly(canopy, [[x - tw * 2, g], [x - tw * 1.05, g - H * 0.25], [x - tw * 0.8, g - H], [x + tw * 0.8, g - H], [x + tw * 1.05, g - H * 0.25], [x + tw * 2, g]]);
    const Rc = r.range(1.7, 2.6) * sc, top = g - H - Rc * 0.35;
    for (let k = 0; k < 6; k++) {
      const px = x + (k / 5 - 0.5) * 2 * Rc * 0.8 + r.range(-0.2, 0.2) * Rc, py = top - Math.sin((k / 5) * Math.PI) * Rc * 0.45 + r.range(-0.1, 0.15) * Rc;
      const rr = r.range(0.5, 0.72) * Rc;
      canopy.moveTo(px + rr, py);
      canopy.arc(px, py, rr, 0, TAU);
      hi.moveTo(px - rr * 0.25 + rr * 0.45, py - rr * 0.3);
      hi.arc(px - rr * 0.25, py - rr * 0.3, rr * 0.45, 0, TAU);
    }
    edgeTrees('round', x - Rc * 1.2, x + Rc * 1.2, 0.6);
  } else if (shape === 'arch') {
    // a stone arch, a bush or two on its back
    const A = Math.min(w * 0.85, r.range(1.6, 2.8) * sc), ry = A * r.range(0.75, 1.15), L = A * r.range(0.3, 0.42);
    const x = cx + r.range(-0.25, 0.25) * (w - A), yc = g - ry * 0.35;
    canopy.moveTo(x - A, g);
    canopy.lineTo(x - A, yc);
    canopy.ellipse(x, yc, A, ry, 0, Math.PI, TAU, false);
    canopy.lineTo(x + A, g);
    canopy.lineTo(x + A - L, g);
    canopy.lineTo(x + A - L, yc);
    canopy.ellipse(x, yc, A - L, ry - L * 0.8, 0, 0, Math.PI, true);
    canopy.lineTo(x - A + L, g);
    canopy.closePath();
    hi.moveTo(x - A * 0.45 + A * 0.32, yc - ry * 0.78);
    hi.ellipse(x - A * 0.45, yc - ry * 0.78, A * 0.32, 0.16 * sc, -0.45, 0, TAU);
    hi.rect(x - A + 0.12 * sc, yc - ry * 0.3, 0.14 * sc, ry * 0.3 + (g - yc) - 0.1 * sc);
    farTree('round', x + r.range(-0.3, 0.3) * A, yc - ry + 0.12 * sc, 0.42 * sc, canopy, hi);
    edgeTrees('round', x - A, x + A, 0.6);
  } else if (shape === 'peak') {
    // snowy peaks with pines at their feet
    const n = w > 3.6 * sc ? 2 : 1;
    for (let k = 0; k < n; k++) {
      const B = r.range(1.5, 2.6) * sc, H = r.range(2.6, 5.2) * sc * (k ? 0.75 : 1);
      const x = n === 1 ? cx + r.range(-0.2, 0.2) * w : cx + (k ? 0.4 : -0.35) * w;
      poly(canopy, [[x - B, g], [x - B * 0.55, g - H * 0.45], [x - B * 0.3, g - H * 0.7], [x - B * 0.05, g - H], [x + B * 0.2, g - H * 0.82], [x + B * 0.35, g - H * 0.86], [x + B * 0.6, g - H * 0.5], [x + B, g]]);
      poly(hi, [[x - B * 0.05, g - H], [x + B * 0.2, g - H * 0.82], [x + B * 0.35, g - H * 0.86], [x + B * 0.44, g - H * 0.7], [x + B * 0.26, g - H * 0.74], [x + B * 0.12, g - H * 0.62], [x - B * 0.06, g - H * 0.72], [x - B * 0.2, g - H * 0.6], [x - B * 0.3, g - H * 0.7]]);
    }
    row('pine', cx - w + 0.5 * sc, cx + w - 0.5 * sc, 0.55);
  } else if (shape === 'terrace') {
    // stepped paddies, water shining along each step, a tree on the top one
    let x0 = cx - w * 0.92, x1 = cx + w * 0.92, y = g;
    for (let k = 0; k < 3 && x1 - x0 > 1 * sc; k++) {
      const hgt = r.range(0.45, 0.7) * sc;
      canopy.rect(x0, y - hgt, x1 - x0, hgt + 0.05);
      hi.rect(x0 + 0.12 * sc, y - hgt, x1 - x0 - 0.24 * sc, 0.1 * sc);
      y -= hgt;
      x0 += r.range(0.25, 0.45) * (x1 - x0) * 0.5;
      x1 -= r.range(0.2, 0.45) * (x1 - x0) * 0.5;
    }
    farTree('round', (x0 + x1) / 2, y, 0.6 * sc, canopy, hi);
  } else {
    row(shape === 'pine' ? 'pine' : 'round', cx - w + 0.5 * sc, cx + w - 0.5 * sc);
  }
}

// Painted skies, loaded once and kept: a battle on a painted map draws its picture as soon as it
// has arrived (preloadSkies at boot means that's normally before the first frame).
const SKIES = new Map();
function skyArt(src) {
  if (!src || typeof Image === 'undefined') return null;
  let im = SKIES.get(src);
  if (!im) {
    im = new Image();
    im.decoding = 'async';
    im.src = src;
    SKIES.set(src, im);
  }
  return im;
}
export function preloadSkies(themes) {
  for (const t of themes) skyArt(t.skyArt);
}

export class Scene {
  constructor(theme, seed) {
    this.t = theme;
    this.seed = seed;
    this.art = skyArt(theme.skyArt);
    const r = rng(seed * 3 + 5);
    this.r = r;
    const shape = theme.backdrop || 'round';
    this.far = this._islandLayer(0.18, seed + 1, 13, 0.7, shape, r);
    this.mid = this._islandLayer(0.42, seed + 2, 9.5, 1.0, shape, r);
    // the backdrop's colours, washed toward the sky so they sit back; snow, strata, mushroom spots
    // and sunlit rock faces show on the far layer too (trees there stay one flat colour)
    this.farColor = mix(theme.far, theme.sky[1], 0.45);
    this.midColor = [mix(theme.mid[0], theme.sky[1], 0.35), mix(theme.mid[1], theme.sky[1], 0.35)];
    this.farHi = shape === 'round' || shape === 'pine' ? null : mix(theme.mid[1], theme.sky[1], 0.5);
    this.hiA = shape === 'peak' ? 0.85 : 0.4;
    this.clouds = [];
    for (let i = 0; i < Math.min(3, theme.clouds ?? 3); i++) {
      this.clouds.push({
        x: r.range(-30, WORLD.W + 30),
        y: r.range(WORLD.H * 0.5, WORLD.H * 0.8),
        s: r.range(0.8, 1.6),
        p: r.range(0.12, 0.25),
        puffs: Array.from({ length: 5 }, (_, k) => ({ dx: (k - 2) * 1.1 + r.range(-0.3, 0.3), dy: r.range(0, 0.9) * (k === 2 ? 1.4 : 1), rad: r.range(0.9, 1.5) * (k === 2 ? 1.35 : 1) })),
      });
    }
    this.stars = Array.from({ length: 70 }, () => ({ x: r(), y: r() * 0.6, s: r.range(0.8, 1.8), ph: r() * TAU }));
    this.motes = [];
    // a handful at a time: steady drift, nothing that blinks or pops
    const n = { firefly: 10, mist: 5, snow: 24, petal: 14, leaf: 12 }[theme.ambient] ?? 12;
    for (let i = 0; i < n; i++) this.motes.push(this._mote(true));
    this.shore = null;
    this.brush = null;
  }

  // Called once the landscape exists: undergrowth behind the island tops, and the waterfalls
  // that spill off the outer cliffs.
  setLand(land) {
    const r = rng(this.seed * 7 + 11);
    const h = land.heights;
    const brush = new Path2D();
    const brushHi = new Path2D();
    for (let x = -2; x <= WORLD.W + 2; x += r.range(0.7, 1.4)) {
      if (this.t.world || !land.onIsland(x - 0.8) || !land.onIsland(x + 0.8)) continue;
      const y = h(x);
      const s = r.range(0.7, 1.4);
      const top = -(y + 0.2);
      for (const [dx, dy, rr] of [[-0.6, 0.1, 0.55], [0, -0.35, 0.75], [0.6, 0.05, 0.55]]) {
        brush.moveTo(x + dx * s + rr * s, top + dy * s);
        brush.arc(x + dx * s, top + dy * s, rr * s, 0, TAU);
        brushHi.moveTo(x + dx * s - 0.12 * s + rr * s * 0.55, top + dy * s - 0.15 * s);
        brushHi.arc(x + dx * s - 0.12 * s, top + dy * s - 0.15 * s, rr * s * 0.55, 0, TAU);
      }
    }
    this.brush = { path: brush, hi: brushHi };
    // a waterfall off the outer cliff of each home island (and one off the middle island, if any)
    const sp = land.spans;
    this.falls = [];
    const add = (x, dir) => this.falls.push({ x, dir, y: h(x) - 0.35, w: r.range(0.32, 0.5), ph: r() * TAU });
    if (this.t.world) { this.streams = []; this.reeds = this.pads = null; return; } // (no springs on the moon)
    add(sp[0].a + 0.7, -1);
    add(sp[sp.length - 1].b - 0.7, 1);
    if (sp.length === 3) add(r() < 0.5 ? sp[1].a + 0.9 : sp[1].b - 0.9, r() < 0.5 ? -1 : 1);
    for (const f of this.falls) if (f.dir === 1 ? f.x < WORLD.W / 2 : f.x > WORLD.W / 2) f.dir = -f.dir;
    // a map built in floors has springs whose water runs along each floor and falls to the next
    this.streams = (land.streams || []).map((st) => ({ ...st, ph: r() * TAU, path: null, ver: -1 }));
    this.reeds = this.pads = null;
  }

  // Distant floating islands: a forested top over an upside-down crag, each bobbing on its own.
  _islandLayer(par, seed, base, scale, shape, r) {
    const n = noise1D(seed);
    const isles = [];
    for (let x = -90 + r.range(0, 8); x <= WORLD.W + 90; ) {
      const w = r.range(2.4, 6.5) * scale;
      const cx = x + w;
      const top = WORLD.SEA + base + 2.5 * n(cx * 0.05) + r.range(-1.2, 1.2) * scale;
      const canopy = new Path2D();
      const hi = new Path2D();
      const rock = new Path2D();
      // the crag: flat-ish top edge, jagged underside narrowing to a point or two
      const deep = w * r.range(0.8, 1.3);
      rock.moveTo(cx - w, -top);
      const steps = 14;
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const d = deep * Math.pow(Math.sin(Math.PI * t), 0.8) * (0.75 + 0.25 * Math.sin(t * 17 + cx)) + (k % 2 ? 0.25 * scale : 0);
        rock.lineTo(cx + w - 2 * w * t, -top + d);
      }
      rock.closePath();
      crown(shape, cx, w, -top + 0.1, scale, r, canopy, hi);
      canopy.rect(cx - w, -top - 0.15 * scale, 2 * w, 0.3 * scale);
      // a few vines trailing from the underside
      const vines = new Path2D();
      for (let k = 0; k < 3; k++) {
        const vx = cx + r.range(-0.7, 0.7) * w;
        const t = (cx + w - vx) / (2 * w);
        const vy = -top + deep * Math.pow(Math.sin(Math.PI * t), 0.8) * 0.7;
        vines.moveTo(vx, vy);
        vines.quadraticCurveTo(vx + r.range(-0.4, 0.4) * scale, vy + 0.8 * scale, vx + r.range(-0.2, 0.2), vy + r.range(1, 2.2) * scale);
      }
      isles.push({ canopy, hi, rock, vines, ph: r() * TAU, amp: r.range(0.08, 0.2) * scale, top, deep });
      x = cx + w + r.range(3, 10) * scale;
    }
    return { par, isles };
  }

  _mote(init) {
    const r = this.r;
    return { x: r(), y: init ? r() : -0.05, s: r.range(0.5, 1.2), ph: r() * TAU, v: r.range(0.6, 1.2), blink: r() * TAU };
  }

  update(dt, wind) {
    for (const c of this.clouds) {
      c.x += (0.2 + wind * 0.06) * dt;
      if (c.x > WORLD.W + 60) c.x = -50;
      if (c.x < -60) c.x = WORLD.W + 50;
    }
    const kind = this.t.ambient;
    for (const m of this.motes) {
      m.ph += dt * (kind === 'firefly' ? 0.9 : 1.5);
      m.blink += dt * 2.2;
      if (kind === 'leaf' || kind === 'petal') {
        m.y += (kind === 'petal' ? 0.022 : 0.03) * m.v * dt;
        m.x += (wind * 0.012 + Math.sin(m.ph) * 0.012 + (kind === 'petal' ? 0.006 : 0)) * dt * m.v;
      } else if (kind === 'snow') {
        // big flakes near, small ones far: the near ones fall faster and sway more
        m.y += (0.018 + 0.03 * m.s) * dt;
        m.x += (wind * 0.01 * m.s + Math.sin(m.ph * 0.8) * 0.006 * m.s) * dt;
      } else if (kind === 'pollen') {
        m.y += Math.sin(m.ph * 0.7) * 0.006 * dt - 0.004 * dt;
        m.x += (wind * 0.006 + Math.cos(m.ph * 0.5) * 0.006) * dt;
      } else if (kind === 'firefly') {
        m.y += Math.sin(m.ph * 1.3) * 0.02 * dt;
        m.x += (Math.cos(m.ph) * 0.02 + wind * 0.003) * dt;
      } else {
        m.x += (0.006 + wind * 0.004) * dt * m.v;
      }
      if (m.y > 1.05 || m.y < -0.08 || m.x > 1.1 || m.x < -0.1) {
        Object.assign(m, this._mote(kind !== 'leaf' && kind !== 'petal' && kind !== 'snow'));
        if (kind === 'mist') m.x = wind >= 0 ? -0.1 : 1.1;
      }
    }
  }

  // ---------------------------------------------------------------- backdrop (screen space)
  drawBack(ctx, cam, vw, vh, dpr, time) {
    const t = this.t;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const g = ctx.createLinearGradient(0, 0, 0, vh);
    g.addColorStop(0, t.sky[0]);
    g.addColorStop(0.55, t.sky[1]);
    g.addColorStop(1, t.sky[2]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, vw, vh);
    const art = this.art;
    if (art && art.complete && art.naturalWidth) {
      this._painted(ctx, art, cam, vw, vh);
      // the stars, moon and rainbow are in the picture; the northern lights keep moving over it
      if (t.aurora) this._aurora(ctx, cam, vw, vh, time);
      // a few clouds drift across in daylight; at night they'd only read as grey smudges
      if (!t.night) for (const c of this.clouds) this._drawCloud(ctx, c, cam, vw, vh, dpr);
      return;
    }
    if (t.night) {
      ctx.fillStyle = '#fff';
      for (const s of this.stars) {
        ctx.globalAlpha = 0.45 + 0.15 * Math.sin(time * 0.5 + s.ph);
        ctx.fillRect(s.x * vw, s.y * vh, s.s, s.s);
      }
      ctx.globalAlpha = 1;
    }
    if (t.aurora) this._aurora(ctx, cam, vw, vh, time);
    if (t.rainbow) this._rainbow(ctx, cam, vw, vh);
    // sun / moon
    // the sun hangs far away over one side of the map: pan to the other side and it slides off the
    // screen like the far islands do, instead of riding along with the camera
    const sx = vw * t.sun.x - (cam.x - WORLD.W / 2) * cam.zoom * 0.35;
    const sy = vh * t.sun.y + (cam.y - 14) * cam.zoom * 0.25;
    const sr = Math.max(24, Math.min(vw, vh) * 0.07);
    const glow = ctx.createRadialGradient(sx, sy, sr * 0.6, sx, sy, sr * 3.6);
    glow.addColorStop(0, t.sun.glow);
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sx - sr * 3.6, sy - sr * 3.6, sr * 7.2, sr * 7.2);
    ctx.fillStyle = t.sun.color;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, TAU);
    ctx.fill();
    if (t.sun.moon) {
      ctx.fillStyle = 'rgba(190,190,220,0.35)';
      ctx.beginPath(); ctx.arc(sx - sr * 0.3, sy - sr * 0.2, sr * 0.22, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(sx + sr * 0.35, sy + sr * 0.3, sr * 0.14, 0, TAU); ctx.fill();
    }
    for (const c of this.clouds) this._drawCloud(ctx, c, cam, vw, vh, dpr);
    const z = cam.zoom;
    const layerT = (par, bob = 0) => {
      const ty = vh / 2 + ((cam.y - YREF) * par + YREF + bob) * z;
      ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * (vw / 2 - cam.x * par * z), dpr * ty);
    };
    // the cloud sea stretching to the horizon far below
    this._horizon(ctx, vw, vh, dpr, cam, time, layerT);
    // distant floating islands + mist, nearer ones darker and bigger
    this._isles(ctx, this.far, layerT, this.farColor, this.farHi, 0);
    this._mist(ctx, vw, vh, dpr, cam, this.far.par, WORLD.SEA + 12, 0.9);
    // faint light shafts across the middle distance
    if (t.rays) this._rays(ctx, vw, vh, dpr, sx, sy);
    this._isles(ctx, this.mid, layerT, this.midColor[0], this.midColor[1], 0.08);
    this._mist(ctx, vw, vh, dpr, cam, this.mid.par, WORLD.SEA + 8, 0.8);
  }

  // A painted sky stands in for sky, sun and far islands: it covers the screen with a little to
  // spare, its cloud sea along the bottom, and slides slowly as the camera pans (further away than
  // the drawn far islands, so it moves less).
  _painted(ctx, art, cam, vw, vh) {
    const iw = art.naturalWidth, ih = art.naturalHeight;
    const k = Math.max((vh * 1.1) / ih, (vw * 1.12) / iw);
    const w = iw * k, h = ih * k;
    const x = (vw - w) / 2 - (cam.x - WORLD.W / 2) * cam.zoom * 0.1;
    const y = vh - h + (vh * 0.04) + (cam.y - 14) * cam.zoom * 0.06;
    ctx.drawImage(art, clamp(x, vw - w, 0), clamp(y, vh - h, 0), w, h);
  }

  // Still, flat, unoutlined: scenery, not something to shoot at.
  _isles(ctx, layer, layerT, color, hiColor, shade) {
    layerT(layer.par);
    for (const is of layer.isles) {
      ctx.fillStyle = color;
      ctx.fill(is.rock);
      if (shade) {
        ctx.fillStyle = `rgba(20,12,30,${shade})`;
        ctx.fill(is.rock);
      }
      ctx.fillStyle = color;
      ctx.fill(is.canopy);
      if (hiColor) {
        ctx.fillStyle = hiColor;
        ctx.globalAlpha = this.hiA;
        ctx.fill(is.hi);
        ctx.globalAlpha = 1;
      }
    }
  }

  // Far below and far away: the top of the cloud sea, rolling to the horizon.
  _horizon(ctx, vw, vh, dpr, cam, time, layerT) {
    const a = this.t.abyss;
    const par = 0.3, y = WORLD.SEA + 2.4;
    layerT(par);
    const x0 = cam.x * par - vw / cam.zoom, x1 = cam.x * par + vw / cam.zoom;
    const g = ctx.createLinearGradient(0, -y, 0, -y + 14);
    g.addColorStop(0, a.shade);
    g.addColorStop(1, a.deep);
    ctx.fillStyle = g;
    ctx.fillRect(x0 - 2, -y + 0.6, x1 - x0 + 4, 60);
    ctx.fillStyle = a.shade;
    ctx.beginPath();
    const step = 2.2, off = (time * 0.12) % step;
    for (let x = Math.floor(x0 / step) * step - step; x < x1 + step; x += step) {
      const k = Math.round(x / step);
      const rr = 1.1 + 0.6 * Math.abs(Math.sin(k * 12.9898));
      ctx.moveTo(x + off + rr, -y);
      ctx.arc(x + off, -y + 0.2 * Math.sin(k * 3.1), rr, 0, TAU);
    }
    ctx.fill();
  }

  _mist(ctx, vw, vh, dpr, cam, par, worldY, strength) {
    const z = cam.zoom;
    const y = vh / 2 + ((cam.y - YREF) * par + YREF - worldY) * z;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const band = Math.max(40, 5 * z);
    const g = ctx.createLinearGradient(0, y - band, 0, y + band * 1.4);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.55, this.t.mist);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalAlpha = strength;
    ctx.fillStyle = g;
    ctx.fillRect(0, y - band, vw, band * 2.4);
    ctx.globalAlpha = 1;
  }

  _rays(ctx, vw, vh, dpr, sx, sy) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = this.t.rays;
    const len = Math.hypot(vw, vh) * 1.2;
    for (let i = 0; i < 4; i++) {
      const a = Math.PI * 0.5 + (sx > vw / 2 ? 0.35 : -0.35) + (i - 1.5) * 0.15;
      const w = 0.025 + (i % 2) * 0.014;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + Math.cos(a - w) * len, sy + Math.sin(a - w) * len);
      ctx.lineTo(sx + Math.cos(a + w) * len, sy + Math.sin(a + w) * len);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  _drawCloud(ctx, c, cam, vw, vh, dpr) {
    const z = cam.zoom;
    const px = vw / 2 + (c.x - cam.x * c.p) * z * 0.8;
    const py = vh / 2 + ((cam.y - YREF) * c.p + YREF - c.y) * z;
    const s = c.s * z;
    if (px < -8 * s || px > vw + 8 * s) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = this.t.cloudShade;
    ctx.beginPath();
    for (const p of c.puffs) {
      ctx.moveTo(px + p.dx * s + p.rad * s, py - p.dy * s + 0.25 * s);
      ctx.arc(px + p.dx * s, py - p.dy * s + 0.25 * s, p.rad * s, 0, TAU);
    }
    ctx.fill();
    ctx.fillStyle = this.t.cloud;
    ctx.beginPath();
    for (const p of c.puffs) {
      ctx.moveTo(px + p.dx * s + p.rad * s * 0.94, py - p.dy * s);
      ctx.arc(px + p.dx * s, py - p.dy * s, p.rad * s * 0.94, 0, TAU);
    }
    ctx.fill();
  }

  // ---------------------------------------------------------------- playfield plane (world space)
  // Undergrowth that sits just behind the terrain surface.
  drawBackTrees(ctx) {
    if (!this.brush) return;
    ctx.fillStyle = this.t.ground.grassDark;
    ctx.globalAlpha = this.t.night ? 0.7 : 0.55;
    ctx.fill(this.brush.path);
    ctx.fillStyle = this.t.ground.grass;
    ctx.globalAlpha = 0.35;
    ctx.fill(this.brush.hi);
    ctx.globalAlpha = 1;
  }

  // The cloud sea under the islands (world render space, y down = -worldY). The back layer sits
  // behind the terrain; the front layer is a row of puffs that swallows whatever sinks into it.
  drawAbyss(ctx, view, time, front) {
    const a = this.t.abyss;
    const x0 = Math.floor(view.x0) - 2, x1 = Math.ceil(view.x1) + 2;
    const top = WORLD.SEA;
    if (-top + 3 < -view.y1) return; // the clouds are far below the view
    const bottom = Math.max(-view.y0 + 2, -top + 4);
    if (!front) {
      const g = ctx.createLinearGradient(0, -top - 0.6, 0, -top + 7);
      g.addColorStop(0, a.shade);
      g.addColorStop(1, a.deep);
      ctx.fillStyle = g;
      ctx.fillRect(x0, -top - 0.5, x1 - x0, bottom + top + 0.5);
    }
    const step = front ? 1.35 : 1.7;
    const drift = (time * (front ? 0.35 : -0.2)) % step;
    const rows = front ? [[0.15, 0.75, a.cloud, 0.94]] : [[0.75, 1.0, a.shade, 1], [0.45, 0.8, a.cloud, 0.9]];
    for (const [dy, size, color, alpha] of rows) {
      ctx.fillStyle = color;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      for (let x = Math.floor(x0 / step) * step - step; x < x1 + step; x += step) {
        const k = Math.round(x / step) + (front ? 7 : 0);
        const h = Math.abs(Math.sin(k * 12.9898 + dy * 7));
        const rr = size * (0.7 + 0.5 * h);
        const cx = x + drift, cy = -(top + dy + 0.25 * Math.sin(k * 2.3 + time * 0.6));
        ctx.moveTo(cx + rr, cy);
        ctx.arc(cx, cy, rr, 0, TAU);
      }
      ctx.fill();
    }
    if (front) {
      // inside the clouds: thick white fading into the depths
      const g = ctx.createLinearGradient(0, -top, 0, -top + 5);
      g.addColorStop(0, a.cloud);
      g.addColorStop(1, a.deep);
      ctx.fillStyle = g;
      ctx.globalAlpha = 0.94;
      ctx.fillRect(x0, -top + 0.05, x1 - x0, bottom + top);
    }
    ctx.globalAlpha = 1;
  }

  // Where a spring's water goes: along the floor it rises on (downhill or in its `dir`), over the
  // edge, down onto whatever floor is below, along that one, and so on until the clouds. Worked out
  // again whenever the ground changes, so a blasted hole sends the water through it.
  _streamPath(st, terrain) {
    const legs = [];
    let x = st.x, dir = st.dir, y = terrain.surfaceY(x, st.y + 0.6);
    if (y < WORLD.SEA + 0.5 || Math.abs(y - st.y) > 1.2) return legs; // the spring is gone
    for (let leg = 0; leg < 8; leg++) {
      const run = [[x, y]];
      let fell = false;
      for (let k = 0; k < 400; k++) {
        const nx = x + dir * 0.2;
        if (nx < 0.5 || nx > WORLD.W - 0.5) break;
        if (terrain.solid(nx, y + 0.35)) { run.push([x, y]); fell = null; break; } // runs into a wall: a pool
        const ny = terrain.surfaceY(nx, y + 0.35);
        if (ny < WORLD.SEA + 0.3 || y - ny > 0.6) { fell = true; break; } // the edge
        x = nx; y = ny;
        run.push([x, y]);
      }
      legs.push({ kind: 'run', pts: run });
      if (!fell) break;
      // over the edge: down to the next floor, or the clouds
      const fx = x + dir * 0.25;
      const land = terrain.surfaceY(fx + dir * 0.6, y - 0.3);
      const bottom = land > WORLD.SEA + 0.3 ? land : WORLD.SEA + 0.3;
      legs.push({ kind: 'fall', x: fx, dir, y0: y - 0.1, y1: bottom, sea: !(land > WORLD.SEA + 0.3) });
      if (!(land > WORLD.SEA + 0.3)) break;
      x = fx + dir * 0.9; y = terrain.surfaceY(x, bottom + 0.4);
      if (y < WORLD.SEA + 0.3) break;
    }
    return legs;
  }

  _drawStreams(ctx, view, time, terrain) {
    const a = this.t.abyss;
    for (const st of this.streams) {
      if (st.ver !== terrain.version) { st.path = this._streamPath(st, terrain); st.ver = terrain.version; }
      const legs = st.path;
      if (!legs.length) continue;
      // the spring: a little pool where the water wells up
      const [sx, sy] = legs[0].pts[0];
      const deep = this.t.night ? '#3f7fd0' : '#3a9be8', clear = this.t.night ? '#7fb4f0' : '#7ccaff';
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = deep;
      ctx.beginPath();
      ctx.ellipse(sx, -sy - 0.02, 0.55, 0.13, 0, 0, TAU);
      ctx.fill();
      for (const L of legs) {
        if (L.kind === 'run') {
          if (L.pts.length < 2) continue;
          // a creek lying on the grass, with a slow glint running along it
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.globalAlpha = 0.9;
          ctx.strokeStyle = deep;
          ctx.lineWidth = 0.26;
          ctx.beginPath();
          for (const [x, y] of L.pts) ctx.lineTo(x, -y - 0.06);
          ctx.stroke();
          ctx.strokeStyle = clear;
          ctx.lineWidth = 0.13;
          ctx.stroke();
          ctx.globalAlpha = 0.7;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 0.05;
          ctx.setLineDash([0.35, 1.1]);
          ctx.lineDashOffset = -(time * 1.6 + st.ph);
          ctx.beginPath();
          for (const [x, y] of L.pts) ctx.lineTo(x, -y - 0.07);
          ctx.stroke();
          ctx.setLineDash([]);
        } else {
          // a ribbon of water off the edge, widening as it falls
          const h = L.y0 - L.y1;
          const xAt = (y, side) => L.x + L.dir * 0.7 * Math.sqrt(clamp((L.y0 - y) / 1.2, 0, 1)) + side * (0.18 + 0.22 * clamp((L.y0 - y) / 6, 0, 1));
          ctx.beginPath();
          for (let y = L.y0; y > L.y1; y -= 0.3) ctx.lineTo(xAt(y, -1), -y);
          ctx.lineTo(xAt(L.y1, -1), -L.y1);
          ctx.lineTo(xAt(L.y1, 1), -L.y1);
          for (let y = L.y1; y <= L.y0 + 0.01; y += 0.3) ctx.lineTo(xAt(y, 1), -y);
          ctx.closePath();
          const fade = L.sea ? ctx.createLinearGradient(0, -L.y0, 0, -L.y1) : null;
          if (fade) { fade.addColorStop(0, clear); fade.addColorStop(1, 'rgba(255,255,255,0.25)'); }
          ctx.globalAlpha = 0.72;
          ctx.fillStyle = fade || clear;
          ctx.fill();
          ctx.globalAlpha = 0.5;
          ctx.strokeStyle = deep;
          ctx.lineWidth = 0.05;
          ctx.stroke();
          ctx.globalAlpha = 0.55;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 0.045;
          ctx.setLineDash([0.45, 0.8]);
          for (const side of [-0.5, 0.4]) {
            ctx.lineDashOffset = -(time * 3 + st.ph + side * 2);
            ctx.beginPath();
            for (let y = L.y0; y >= L.y1; y -= 0.3) ctx.lineTo(xAt(y, side), -y);
            ctx.stroke();
          }
          ctx.setLineDash([]);
          // splash where it lands (mist over the clouds)
          ctx.fillStyle = L.sea ? a.cloud : '#ffffff';
          for (let k = 0; k < 3; k++) {
            const ph = (time * 0.7 + k / 3 + st.ph) % 1;
            ctx.globalAlpha = (L.sea ? 0.3 : 0.22) * (1 - ph) * clamp(h / 2, 0.4, 1);
            ctx.beginPath();
            ctx.arc(xAt(L.y1, 0) + (k - 1) * 0.3, -(L.y1 + ph * 0.5), 0.18 + ph * 0.35, 0, TAU);
            ctx.fill();
          }
        }
      }
      ctx.globalAlpha = 1;
    }
  }

  // Water spilling off the island cliffs into the clouds (gone once its spring is blown away).
  drawFalls(ctx, view, time, terrain) {
    if (this.streams && this.streams.length) this._drawStreams(ctx, view, time, terrain);
    if (!this.falls) return;
    const a = this.t.abyss;
    for (const f of this.falls) {
      if (f.x < view.x0 - 3 || f.x > view.x1 + 3) continue;
      if (!terrain.solid(f.x - f.dir * 0.3, f.y - 0.25)) continue;
      const bottom = WORLD.SEA + 0.3;
      const xAt = (y, side) => f.x + f.dir * (1.1 * Math.sqrt(clamp((f.y - y) / 1.6, 0, 1))) + side * f.w * (0.5 + 0.35 * clamp((f.y - y) / 8, 0, 1));
      ctx.beginPath();
      for (let y = f.y; y >= bottom; y -= 0.4) ctx.lineTo(xAt(y, -1), -y);
      for (let y = bottom; y <= f.y + 0.01; y += 0.4) ctx.lineTo(xAt(y, 1), -y);
      ctx.closePath();
      ctx.fillStyle = a.water;
      ctx.globalAlpha = 0.55;
      ctx.fill();
      // streaks running down (slow and faint: an edge marker, not a show)
      ctx.globalAlpha = 0.4;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 0.05;
      ctx.setLineDash([0.5, 0.8]);
      for (const side of [-0.5, 0, 0.5]) {
        ctx.lineDashOffset = -(time * 3.2 + f.ph + side * 3);
        ctx.beginPath();
        for (let y = f.y; y >= bottom; y -= 0.4) ctx.lineTo(xAt(y, side), -y);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      // spray where it meets the clouds
      ctx.fillStyle = a.cloud;
      for (let k = 0; k < 4; k++) {
        const ph = (time * 0.8 + k * 0.25 + f.ph) % 1;
        ctx.globalAlpha = 0.3 * (1 - ph);
        ctx.beginPath();
        ctx.arc(xAt(bottom, 0) + (k - 1.5) * 0.35, -(bottom + ph * 0.8), 0.25 + ph * 0.5, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  // A faint summer rainbow arching over the far side of the sky.
  _rainbow(ctx, cam, vw, vh) {
    const cx = vw * 0.66 - (cam.x - WORLD.W / 2) * cam.zoom * 0.03, cy = vh * 0.95, R = Math.max(vw, vh) * 0.62;
    const cols = ['255,90,90', '255,170,60', '255,230,80', '110,220,110', '90,170,255', '160,120,240'];
    ctx.save();
    ctx.lineWidth = R * 0.022;
    for (let i = 0; i < cols.length; i++) {
      ctx.strokeStyle = `rgba(${cols[i]},0.2)`;
      ctx.beginPath();
      ctx.arc(cx, cy, R - i * ctx.lineWidth, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Northern lights: a few wavy curtains of green and violet light, slowly rippling.
  _aurora(ctx, cam, vw, vh, time) {
    const shift = -(cam.x - WORLD.W / 2) * cam.zoom * 0.03;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const bands = [
      { y: 0.18, amp: 0.05, len: 0.9, col: [120, 255, 190], a: 0.38, sp: 0.18, ph: 0 },
      { y: 0.27, amp: 0.04, len: 1.3, col: [90, 220, 255], a: 0.26, sp: -0.13, ph: 2.1 },
      { y: 0.12, amp: 0.035, len: 0.7, col: [190, 140, 255], a: 0.24, sp: 0.1, ph: 4.2 },
    ];
    for (const b of bands) {
      const top = [], bot = [];
      for (let i = 0; i <= 24; i++) {
        const u = i / 24, x = u * vw * 1.2 - vw * 0.1 + shift;
        const w = Math.sin(u * TAU * b.len + time * b.sp + b.ph) * b.amp + Math.sin(u * 17 + time * 0.4 + b.ph) * 0.008;
        const y = (b.y + w) * vh;
        const tall = (0.09 + 0.05 * Math.sin(u * 9 + time * 0.3 + b.ph)) * vh;
        top.push([x, y - tall]);
        bot.push([x, y]);
      }
      const g = ctx.createLinearGradient(0, (b.y - 0.16) * vh, 0, (b.y + 0.06) * vh);
      g.addColorStop(0, `rgba(${b.col},0)`);
      g.addColorStop(0.7, `rgba(${b.col},${b.a})`);
      g.addColorStop(1, `rgba(${b.col},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(top[0][0], top[0][1]);
      for (const p of top) ctx.lineTo(p[0], p[1]);
      for (let i = bot.length - 1; i >= 0; i--) ctx.lineTo(bot[i][0], bot[i][1] + 0.02 * vh);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- ambient (screen space, in front)
  drawAmbient(ctx, vw, vh, dpr, time) {
    const kind = this.t.ambient;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (kind === 'firefly') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const m of this.motes) {
        const a = 0.35 + 0.15 * Math.sin(m.blink * 0.4);
        const x = m.x * vw, y = (0.25 + m.y * 0.7) * vh;
        const g = ctx.createRadialGradient(x, y, 0, x, y, 9 * m.s);
        g.addColorStop(0, `rgba(230,255,140,${0.9 * a})`);
        g.addColorStop(1, 'rgba(230,255,140,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - 10 * m.s, y - 10 * m.s, 20 * m.s, 20 * m.s);
      }
      ctx.restore();
      return;
    }
    for (const m of this.motes) {
      const x = m.x * vw, y = m.y * vh;
      if (kind === 'leaf') {
        if (m.s < 0.75) continue;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.sin(m.ph) * 1.2);
        const leaves = this.t.leaf || ['rgba(120,200,80,0.7)'];
        ctx.fillStyle = leaves[Math.floor(m.s * 97) % leaves.length];
        ctx.globalAlpha = 0.6;
        ctx.beginPath();
        ctx.ellipse(0, 0, 4.5 * m.s, 2 * m.s, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      } else if (kind === 'petal') {
        // a cherry petal: a soft heart-ish oval tumbling as it falls
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(m.ph * 1.3);
        ctx.scale(1, 0.55 + 0.45 * Math.abs(Math.sin(m.ph * 1.7)));
        ctx.fillStyle = m.s > 1.1 ? 'rgba(255,214,228,0.55)' : 'rgba(250,170,200,0.45)';
        ctx.beginPath();
        ctx.moveTo(0, -3.4 * m.s);
        ctx.quadraticCurveTo(3.2 * m.s, -2.4 * m.s, 0, 3 * m.s);
        ctx.quadraticCurveTo(-3.2 * m.s, -2.4 * m.s, 0, -3.4 * m.s);
        ctx.fill();
        ctx.restore();
      } else if (kind === 'snow') {
        ctx.fillStyle = `rgba(255,255,255,${0.3 + 0.2 * Math.min(1, m.s - 0.4)})`;
        ctx.beginPath();
        ctx.arc(x, y, 1.1 + 1.9 * m.s, 0, TAU);
        ctx.fill();
      } else if (kind === 'pollen') {
        ctx.fillStyle = 'rgba(255,250,200,0.35)';
        ctx.beginPath();
        ctx.arc(x, y, 1.4 * m.s + 0.4, 0, TAU);
        ctx.fill();
      } else if (kind === 'mist') {
        ctx.fillStyle = 'rgba(255,255,255,0.07)';
        ctx.beginPath();
        ctx.ellipse(x, y * 0.6 + vh * 0.35, vw * 0.22 * m.s, vh * 0.05 * m.s, 0, 0, TAU);
        ctx.fill();
      }
    }
    void clamp;
  }
}
