// =====================================================================
//  도토리깡 (Dotori-Kkang) — procedural vector art module
//  Theme: two plucky squirrel captains (and their 깡단 crews) fling cute nuts from twig slingshots.
//  ES module, no dependencies. Render space: 1 unit = 1 m, x right, y down.
//  Every public draw function saves/restores the context state.
// =====================================================================

export const AMMO_TYPES = ['acorn', 'pinenut', 'peanut', 'burr', 'walnut'];
export const AMMO_INFO = {
  acorn:   { name: '도토리', desc: '언제나 쏠 수 있는 묵직한 한 발', color: '#b8702e' },
  pinenut: { name: '잣',     desc: '터치하면 돌진! 나무판도 흙벽도 뚫어요', color: '#f0d8a8' },
  peanut:  { name: '땅콩',   desc: '터치하면 셋으로! 비켜선 상대에게', color: '#d9a86a' },
  burr:    { name: '밤송이', desc: '터치하면 대폭발! 넓게 파내요', color: '#7cb342' },
  walnut:  { name: '호두',   desc: '터치하면 내리꽂혀 발밑을 뚫어요', color: '#9c6b3f' },
};
export const CART = { radius: 0.75 };

// ---------------------------------------------------------------------
//  small helpers
// ---------------------------------------------------------------------
const TAU = Math.PI * 2;
const PI = Math.PI;
const EMPTY = Object.freeze({});
const LIGHT_X = -0.56, LIGHT_Y = -0.83;        // direction toward the light (render space)

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function frac(v) { return v - Math.floor(v); }
function hash(a, b) { return frac(Math.sin(a * 127.1 + b * 311.7) * 43758.5453); }

const _rgb = new Map();
function rgb(hex) {
  let c = _rgb.get(hex);
  if (!c) {
    let h = hex.charAt(0) === '#' ? hex.slice(1) : hex;
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h, 16);
    c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    _rgb.set(hex, c);
  }
  return c;
}
const _mix = new Map();
function mix(a, b, t) {
  if (t <= 0) return a;
  if (t >= 1) return b;
  t = Math.round(t * 64) / 64;
  const k = a + b + t;
  let v = _mix.get(k);
  if (v) return v;
  const A = rgb(a), B = rgb(b);
  v = '#';
  for (let i = 0; i < 3; i++) v += Math.round(A[i] + (B[i] - A[i]) * t).toString(16).padStart(2, '0');
  if (_mix.size > 6000) _mix.clear();
  _mix.set(k, v);
  return v;
}
function rgba(hex, a) {
  const c = rgb(hex);
  return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + (Math.round(a * 1000) / 1000) + ')';
}

// Seeded PRNG (mulberry32)
function rng(seed) {
  let s = ((seed | 0) ^ 0x2c9277b5) >>> 0;
  return function () {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Per-context gradient cache (only for gradients defined in a local/unit space)
const _gcache = new WeakMap();
function cgrad(ctx, key, make) {
  let m = _gcache.get(ctx);
  if (!m) { m = new Map(); _gcache.set(ctx, m); }
  let g = m.get(key);
  if (!g) {
    if (m.size > 800) m.clear();
    g = make();
    m.set(key, g);
  }
  return g;
}

// Palette tinting (captain hurt flash) with a small cache
const _palCache = new Map();
function tintPal(P, fields, tint, amt) {
  if (amt <= 0.01) return P;
  const q = Math.round(amt * 24) / 24;
  const k = (P.fur || P.body) + P.line + tint + q;
  let T = _palCache.get(k);
  if (T) return T;
  T = Object.assign({}, P);
  for (const f of fields) if (P[f]) T[f] = mix(P[f], tint, q);
  if (_palCache.size > 500) _palCache.clear();
  _palCache.set(k, T);
  return T;
}

function roundRectPath(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r); ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h); ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

function starPath(ctx, x, y, R, r, n, rot) {
  for (let i = 0; i < n * 2; i++) {
    const a = rot + i * PI / n - PI / 2, rr = (i & 1) ? r : R;
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
    if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  }
  ctx.closePath();
}

// Tapered quadratic "limb" path (fork arms, stems)
function taperPath(ctx, x0, y0, cx, cy, x1, y1, w0, w1, n, capStart, capEnd) {
  const L = [], R = [];
  let dx0 = 0, dy0 = 0, dx1 = 0, dy1 = 0;
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    const px = u * u * x0 + 2 * u * t * cx + t * t * x1;
    const py = u * u * y0 + 2 * u * t * cy + t * t * y1;
    let dx = 2 * u * (cx - x0) + 2 * t * (x1 - cx), dy = 2 * u * (cy - y0) + 2 * t * (y1 - cy);
    const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    if (i === 0) { dx0 = dx; dy0 = dy; }
    if (i === n) { dx1 = dx; dy1 = dy; }
    const w = (w0 + (w1 - w0) * Math.pow(t, 0.9)) / 2;
    L.push(px - dy * w, py + dx * w);
    R.push(px + dy * w, py - dx * w);
  }
  ctx.moveTo(L[0], L[1]);
  for (let i = 1; i <= n; i++) ctx.lineTo(L[i * 2], L[i * 2 + 1]);
  if (capEnd && w1 > 0.0001) {
    const ex = x1 + dx1 * w1 * 0.75, ey = y1 + dy1 * w1 * 0.75;
    ctx.quadraticCurveTo(ex - dy1 * w1 * 0.5, ey + dx1 * w1 * 0.5, ex, ey);
    ctx.quadraticCurveTo(ex + dy1 * w1 * 0.5, ey - dx1 * w1 * 0.5, R[n * 2], R[n * 2 + 1]);
  } else ctx.lineTo(R[n * 2], R[n * 2 + 1]);
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(R[i * 2], R[i * 2 + 1]);
  if (capStart && w0 > 0.0001) {
    const sx = x0 - dx0 * w0 * 0.75, sy = y0 - dy0 * w0 * 0.75;
    ctx.quadraticCurveTo(sx + dy0 * w0 * 0.5, sy - dx0 * w0 * 0.5, sx, sy);
    ctx.quadraticCurveTo(sx - dy0 * w0 * 0.5, sy + dx0 * w0 * 0.5, L[0], L[1]);
  }
  ctx.closePath();
}


// A simple leaf along +x from (x,y): length L, width W
function drawLeaf(ctx, x, y, ang, L, W, lw, col, dark) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(ang);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(L * 0.22, -W * 0.66, L * 0.68, -W * 0.52, L, 0);
  ctx.bezierCurveTo(L * 0.68, W * 0.52, L * 0.22, W * 0.66, 0, 0);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, -W / 2, 0, W / 2);
  g.addColorStop(0, mix(col || '#6cbf3a', '#ffffff', 0.25)); g.addColorStop(1, mix(col || '#6cbf3a', '#1e4a08', 0.3));
  ctx.fillStyle = g; ctx.fill();
  ctx.lineWidth = lw; ctx.strokeStyle = dark || '#2c5410'; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(L * 0.04, 0); ctx.quadraticCurveTo(L * 0.5, -W * 0.05, L * 0.9, 0);
  for (const t of [0.3, 0.52, 0.72]) {
    ctx.moveTo(L * t, -W * 0.02); ctx.lineTo(L * (t + 0.12), -W * 0.26 * (1 - t * 0.5));
    ctx.moveTo(L * t, W * 0.02); ctx.lineTo(L * (t + 0.12), W * 0.26 * (1 - t * 0.5));
  }
  ctx.strokeStyle = 'rgba(235,255,200,0.6)'; ctx.lineWidth = lw * 0.55; ctx.lineCap = 'round'; ctx.stroke();
  ctx.restore();
}


// ---------------------------------------------------------------------
//  Shared nut palettes & silhouettes (unit space: radius ~1, facing +x).
//  Also used by the forest/blocks code (crates, tree nuts, home-tree piles).
// ---------------------------------------------------------------------
const NP = {
  acorn: {
    body: '#c47c3a', hi: '#f4bd7e', lo: '#86481a', rim: '#5a2c0c', line: '#3a1c06', lid: '#b06c30',
    brow: '#2e1406', blush: '#ff8a8a', bounce: '#ffcf96',
    cap: '#8e6438', capHi: '#d2a66c', capLo: '#553518', capLine: '#2c1806', stem: '#6e4622',
  },
  pinenut: {
    body: '#f0d8a8', hi: '#fffbf2', lo: '#c8a468', rim: '#9a7a44', line: '#5a3e1c', lid: '#e2c690',
    brow: '#4a3016', blush: '#ff9a9a', bounce: '#fff6dc', tip: '#9a6230',
  },
  peanut: {
    body: '#d9a86a', hi: '#f8dca4', lo: '#a4723a', rim: '#7a5222', line: '#4a2c0e', lid: '#c8924e',
    brow: '#3a220a', blush: '#ff8a8a', bounce: '#ffe2ae',
  },
  burr: {
    body: '#7cb342', hi: '#c6ea88', lo: '#4a7a1c', rim: '#2e5410', line: '#1d3808', bounce: '#dcf2a8',
    spike: '#b9d65a', spikeTip: '#f3f8c8', lining: '#f5f0cf', liningLo: '#c9d68a',
  },
  chestnut: {
    body: '#8e4c22', hi: '#e09a60', lo: '#4e2410', line: '#2a1206', lid: '#7a3e18', brow: '#1e0c04',
    blush: '#ff8a8a', hilum: '#efdcae',
  },
  walnut: {
    body: '#a0703f', hi: '#dcae7a', lo: '#5e3a1a', rim: '#3e2410', line: '#2a160a', lid: '#8e6034',
    brow: '#24120a', blush: '#ff8a8a', bounce: '#ecc699',
  },
  kernel: {
    body: '#f2c6a2', hi: '#fff4ea', lo: '#c98e68', rim: '#a0664a', line: '#5a321c', lid: '#e2ae8a',
    brow: '#4a2614', blush: '#ff7f95', bounce: '#fff2e4',
  },
};

// --- silhouettes
function acornBodyPath(ctx) {
  ctx.moveTo(-0.84, -0.44);
  ctx.bezierCurveTo(-0.98, 0.3, -0.52, 0.86, 0.02, 1.04);
  ctx.bezierCurveTo(0.56, 0.86, 1.0, 0.3, 0.86, -0.44);
  ctx.quadraticCurveTo(0.0, -0.64, -0.84, -0.44);
  ctx.closePath();
}
function acornCapPath(ctx) {
  ctx.moveTo(-1.02, -0.3);
  ctx.bezierCurveTo(-1.06, -1.12, 1.06, -1.16, 1.04, -0.36);
  ctx.quadraticCurveTo(0.02, -0.06, -1.02, -0.3);
  ctx.closePath();
}
function pinenutPath(ctx) {
  ctx.moveTo(1.28, 0.02);
  ctx.bezierCurveTo(0.92, -0.44, 0.42, -0.7, -0.18, -0.7);
  ctx.bezierCurveTo(-0.78, -0.68, -1.0, -0.32, -1.0, 0.02);
  ctx.bezierCurveTo(-1.0, 0.38, -0.74, 0.7, -0.18, 0.7);
  ctx.bezierCurveTo(0.42, 0.7, 0.92, 0.46, 1.28, 0.02);
  ctx.closePath();
}
const PEA = (() => {
  const B = [-0.48, 0.06], rb = 0.56, F = [0.36, -0.02], rf = 0.64;
  const dx = F[0] - B[0], dy = F[1] - B[1], d = Math.hypot(dx, dy);
  const a = (d * d + rb * rb - rf * rf) / (2 * d), hh = Math.sqrt(rb * rb - a * a);
  const ux = dx / d, uy = dy / d, nx = -uy, ny = ux;
  const mx = B[0] + ux * a, my = B[1] + uy * a;
  const It = [mx - nx * hh, my - ny * hh], Ib = [mx + nx * hh, my + ny * hh];
  const del = 0.3;
  const aFt = Math.atan2(It[1] - F[1], It[0] - F[0]) + del, aFb = Math.atan2(Ib[1] - F[1], Ib[0] - F[0]) - del;
  const aBb = Math.atan2(Ib[1] - B[1], Ib[0] - B[0]) + del, aBt = Math.atan2(It[1] - B[1], It[0] - B[0]) + TAU - del;
  return {
    B, rb, F, rf, aFt, aFb, aBb, aBt,
    fs: [F[0] + Math.cos(aFt) * rf, F[1] + Math.sin(aFt) * rf],
    bs: [B[0] + Math.cos(aBb) * rb, B[1] + Math.sin(aBb) * rb],
    ct: [It[0], It[1] + 0.07], cb: [Ib[0], Ib[1] - 0.07],
  };
})();
function peanutPath(ctx) {
  const Q = PEA;
  ctx.moveTo(Q.fs[0], Q.fs[1]);
  ctx.arc(Q.F[0], Q.F[1], Q.rf, Q.aFt, Q.aFb);
  ctx.quadraticCurveTo(Q.cb[0], Q.cb[1], Q.bs[0], Q.bs[1]);
  ctx.arc(Q.B[0], Q.B[1], Q.rb, Q.aBb, Q.aBt);
  ctx.quadraticCurveTo(Q.ct[0], Q.ct[1], Q.fs[0], Q.fs[1]);
  ctx.closePath();
}
const WAL_PTS = (() => {
  const k = 16, pts = [];
  for (let i = 0; i < k; i++) {
    const a = i * TAU / k, r = 0.955 + 0.045 * Math.sin(i * 2.7 + 0.6) * Math.cos(i * 1.3);
    pts.push([Math.cos(a) * r, Math.sin(a) * r * 0.98]);
  }
  return pts;
})();
function walnutPath(ctx) {
  const P = WAL_PTS, k = P.length;
  const m = (i) => [(P[i % k][0] + P[(i + 1) % k][0]) / 2, (P[i % k][1] + P[(i + 1) % k][1]) / 2];
  const s = m(k - 1);
  ctx.moveTo(s[0], s[1]);
  for (let i = 0; i < k; i++) { const e = m(i); ctx.quadraticCurveTo(P[i][0], P[i][1], e[0], e[1]); }
  ctx.closePath();
}
function kernelPath(ctx) {
  ctx.moveTo(-0.96, 0.02);
  ctx.bezierCurveTo(-0.96, -0.6, -0.34, -0.86, 0.18, -0.84);
  ctx.bezierCurveTo(0.74, -0.82, 1.0, -0.46, 1.0, 0.0);
  ctx.bezierCurveTo(1.0, 0.5, 0.62, 0.84, 0.06, 0.82);
  ctx.bezierCurveTo(-0.5, 0.8, -0.96, 0.56, -0.96, 0.02);
  ctx.closePath();
}

// ---------------------------------------------------------------------
//  Simple flat style (captains + nuts): cached Path2D silhouettes, one shade tone,
//  one chunky outline, no gradients. Same-colour strokes are batched into one path.
// ---------------------------------------------------------------------
const _p2 = new Map();
function P2(key, build) {
  let p = _p2.get(key);
  if (!p) {
    if (_p2.size > 300) _p2.clear();
    p = new Path2D(); build(p); _p2.set(key, p);
  }
  return p;
}
// Shade crescent (shape minus a copy shrunk toward the light), cached. Filled with 'evenodd' over one
// flat fill it gives the same two-tone look as fill2 but paints far fewer pixels.
function shadeCrescent(key, base, gx, gy, cx, cy, off, k) {
  if (typeof DOMMatrix === 'undefined') return null;
  return P2(key, (p) => {
    p.addPath(base);
    p.addPath(base, new DOMMatrix().translate(cx + gx * off, cy + gy * off).scale(k, k).translate(-cx, -cy));
  });
}
// two-tone fill: whole shape in the shade colour, then the lit colour shrunk toward the light
function fill2(ctx, path, c, d, gx, gy, cx, cy, off, k) {
  ctx.fillStyle = d; ctx.fill(path);
  ctx.save();
  ctx.translate(cx + gx * off, cy + gy * off); ctx.scale(k, k); ctx.translate(-cx, -cy);
  ctx.fillStyle = c; ctx.fill(path);
  ctx.restore();
}

// ---------------------------------------------------------------------
//  Face kit (captains and nuts), after the way Angry Birds builds a face that reads from across
//  the screen: two big white eyes nearly touching, pupils that look where the action is, heavy
//  brows sitting on top of the eyes (they cover the eye tops, which is where the attitude comes
//  from), and soft rounded volume (a lit spot toward the light, a gloss, a darker far side).
// ---------------------------------------------------------------------
// soft volume: a radial gradient toward the light (gx, gy), cached per key (unit space)
function volFill(ctx, key, c, d, gx, gy, cx, cy, R) {
  return cgrad(ctx, 'vol:' + key, () => {
    const lx = cx + gx * R * 0.42, ly = cy + gy * R * 0.42;
    const g = ctx.createRadialGradient(lx, ly, R * 0.05, cx + gx * R * 0.2, cy + gy * R * 0.2, R * 1.12);
    g.addColorStop(0, mix(c, '#ffffff', 0.32));
    g.addColorStop(0.42, c);
    g.addColorStop(0.8, mix(c, d, 0.75));
    g.addColorStop(1, d);
    return g;
  });
}
// gloss: a soft white streak on the lit shoulder
function gloss(ctx, gx, gy, cx, cy, R, a) {
  const ang = Math.atan2(gy, gx);
  ctx.save();
  ctx.translate(cx + gx * R * 0.56, cy + gy * R * 0.56); ctx.rotate(ang + PI / 2);
  ctx.beginPath(); ctx.ellipse(0, 0, R * 0.3, R * 0.11, 0, 0, TAU);
  ctx.fillStyle = 'rgba(255,255,255,' + a + ')'; ctx.fill();
  ctx.restore();
}
// Big white eyes. E = [[cx, cy, rx, ry], ...]; (lx, ly) where they look (-1..1); pr = pupil radius
// over rx; open = 1 - blink squash; lid = how far an upper lid comes down (0..1) in lidCol.
function bigEyes(ctx, E, lx, ly, pr, open, lid, lidCol, ink, lw) {
  ctx.beginPath();
  for (const e of E) { ctx.moveTo(e[0] + e[2], e[1]); ctx.ellipse(e[0], e[1], e[2], e[3] * open, 0, 0, TAU); }
  ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.save(); ctx.clip();
  ctx.beginPath();
  for (const e of E) {
    const r = e[2] * pr, px = e[0] + lx * (e[2] - r) * 0.8, py = e[1] + ly * (e[3] * open - r) * 0.7;
    ctx.moveTo(px + r, py); ctx.arc(px, py, r, 0, TAU);
  }
  ctx.fillStyle = ink; ctx.fill();
  ctx.beginPath();
  for (const e of E) {
    const r = e[2] * pr, px = e[0] + lx * (e[2] - r) * 0.8 - r * 0.36, py = e[1] + ly * (e[3] * open - r) * 0.7 - r * 0.38, h = r * 0.34;
    ctx.moveTo(px + h, py); ctx.arc(px, py, h, 0, TAU);
  }
  ctx.fillStyle = '#ffffff'; ctx.fill();
  if (lid > 0.01) {
    ctx.beginPath();
    for (const e of E) { const top = e[1] - e[3] * open; ctx.rect(e[0] - e[2] - 0.1, top - 0.1, e[2] * 2 + 0.2, 0.1 + e[3] * open * 2 * lid); }
    ctx.fillStyle = lidCol; ctx.fill();
    ctx.beginPath();
    for (const e of E) { const y = e[1] - e[3] * open + e[3] * open * 2 * lid; ctx.moveTo(e[0] - e[2], y); ctx.lineTo(e[0] + e[2], y); }
    ctx.strokeStyle = ink; ctx.lineWidth = lw * 1.2; ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath();
  for (const e of E) { ctx.moveTo(e[0] + e[2], e[1]); ctx.ellipse(e[0], e[1], e[2], e[3] * open, 0, 0, TAU); }
  ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.stroke();
}
// A heavy brow: a wedge from its thick inner end (x0, y0, w0) to its thin outer end (x1, y1, w1),
// bowed by bend (along the wedge's normal, up = negative). Added to the current path.
function browPath(ctx, x0, y0, w0, x1, y1, w1, bend) {
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = dy / L, ny = -dx / L;
  const s = ny < 0 ? 1 : -1; // normal pointing up
  const ux = nx * s, uy = ny * s, mx = (x0 + x1) / 2 + ux * bend, my = (y0 + y1) / 2 + uy * bend;
  ctx.moveTo(x0 + ux * w0 / 2, y0 + uy * w0 / 2);
  ctx.quadraticCurveTo(mx + ux * (w0 + w1) / 4, my + uy * (w0 + w1) / 4, x1 + ux * w1 / 2, y1 + uy * w1 / 2);
  ctx.lineTo(x1 - ux * w1 / 2, y1 - uy * w1 / 2);
  ctx.quadraticCurveTo(mx - ux * (w0 + w1) / 4, my - uy * (w0 + w1) / 4, x0 - ux * w0 / 2, y0 - uy * w0 / 2);
  ctx.closePath();
}
function fillBrows(ctx, col, lw) {
  ctx.fillStyle = col; ctx.fill();
  ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.stroke();
}

// ---------------------------------------------------------------------
//  Nut ammo (unit space: collision radius = 1, facing +x)
// ---------------------------------------------------------------------
const NUT_INK = '#24160e';
function burrBallPath(p) { p.moveTo(0.8, 0); p.arc(0, 0, 0.8, 0, TAU); p.closePath(); }
function pinenutTipPath(p) {
  p.moveTo(0.74, -0.46);
  p.bezierCurveTo(0.96, -0.36, 1.12, -0.18, 1.28, 0.02);
  p.bezierCurveTo(1.12, 0.22, 0.96, 0.4, 0.74, 0.48);
  p.quadraticCurveTo(0.84, 0.0, 0.74, -0.46);
  p.closePath();
}
function walnutOutlinePath(p) {
  walnutPath(p);
  p.moveTo(-0.34, -0.89); p.bezierCurveTo(-0.58, -0.4, -0.58, 0.4, -0.34, 0.89);
}
// Each nut is a character whose face says what it does (unit space, collision radius 1):
//   E      the two eyes [cx, cy, rx, ry], near one first
//   brow   [tilt (fierce > 0), inner width, outer width, bend]; uni joins them into one brow
//   pr     pupil size over the eye; lid how heavy the upper lids hang
//   moods  the mouth at rest and in flight; M where it sits; cy/R the body's centre and size
const NUT = {
  // the hero: heavy straight brows under its cap, set jaw, and a battle cry in flight
  acorn:   { c: '#cf8644', d: '#93531f', o: '#4a2408', acc: '#8e6036', path: acornBodyPath, E: [[-0.09, 0.24, 0.29, 0.33], [0.46, 0.22, 0.26, 0.31]],
             brow: [1.2, 0.22, 0.11, -0.01], pr: 0.44, lid: 0, idle: 'frown', fly: 'yell', M: [0.2, 0.74], cy: 0.25, R: 0.95, stars: -1.4 },
  // the speedster: cocky arched brows and a smirk; grins through its dash
  pinenut: { c: '#f4e0b4', d: '#c9a46a', o: '#6a4a22', acc: '#b27a40', path: pinenutPath, E: [[0.04, -0.06, 0.27, 0.31], [0.56, -0.08, 0.24, 0.29]],
             brow: [0.7, 0.18, 0.08, 0.08], pr: 0.42, lid: 0.18, idle: 'smirk', fly: 'grin', M: [0.68, 0.4], cy: 0, R: 1.1, stars: -1.0 },
  // the cheerful one (it splits into three): raised brows, big smile, "wheee" in flight
  peanut:  { c: '#e0b476', d: '#a87a40', o: '#5a3814', path: peanutPath, E: [[0.14, -0.1, 0.25, 0.29], [0.6, -0.12, 0.23, 0.28]],
             brow: [-0.6, 0.15, 0.08, 0.06], pr: 0.5, lid: 0, idle: 'smile', fly: 'whee', M: [0.42, 0.38], cy: 0, R: 1.05, stars: -1.0 },
  // the short fuse: grumpy brows and gritted teeth, redder and angrier as it fizzes
  burr:    { c: '#8ec64e', d: '#55902a', o: '#2a4a10', acc: '#43721a', path: burrBallPath, E: [[-0.12, -0.06, 0.27, 0.31], [0.38, -0.08, 0.25, 0.3]],
             brow: [1.0, 0.22, 0.12, -0.03], pr: 0.4, lid: 0.12, idle: 'grit', fly: 'yell', M: [0.14, 0.43], cy: 0, R: 0.82, stars: -1.5 },
  // the heavyweight: one huge unibrow, small deep-set eyes, a scowl
  walnut:  { c: '#ae7e50', d: '#74481f', o: '#3a200c', path: walnutPath, olPath: walnutOutlinePath, E: [[0.1, 0.0, 0.24, 0.26], [0.56, -0.02, 0.22, 0.25]],
             brow: [0.9, 0.26, 0.16, -0.02], uni: true, pr: 0.36, lid: 0.3, idle: 'frown', fly: 'grit', M: [0.32, 0.52], cy: 0, R: 1.0, stars: -1.3 },
  // the little split-off kernels: all eyes, no brows
  kernel:  { c: '#f6cdaa', d: '#d3966e', o: '#6a3a1e', path: kernelPath, E: [[-0.04, -0.06, 0.3, 0.34], [0.52, -0.08, 0.27, 0.32]],
             brow: null, pr: 0.52, lid: 0, idle: 'smile', fly: 'o', M: [0.28, 0.38], cy: 0, R: 1.0, stars: -1.2 },
};

function nutMouth(ctx, kind, M, ink, lw, time) {
  const x = M[0], y = M[1];
  if (kind === 'yell' || kind === 'whee' || kind === 'o') {
    ctx.beginPath();
    if (kind === 'yell') { const w = 1 + 0.06 * Math.sin(time * 40); ctx.moveTo(x - 0.2 * w, y - 0.06); ctx.quadraticCurveTo(x, y - 0.12, x + 0.2 * w, y - 0.07); ctx.quadraticCurveTo(x + 0.17, y + 0.22, x, y + 0.22); ctx.quadraticCurveTo(x - 0.18, y + 0.22, x - 0.2 * w, y - 0.06); ctx.closePath(); }
    else if (kind === 'whee') { ctx.moveTo(x - 0.2, y - 0.05); ctx.quadraticCurveTo(x, y + 0.0, x + 0.2, y - 0.06); ctx.quadraticCurveTo(x + 0.14, y + 0.24, x, y + 0.24); ctx.quadraticCurveTo(x - 0.15, y + 0.23, x - 0.2, y - 0.05); ctx.closePath(); }
    else { ctx.moveTo(x + 0.1, y + 0.02); ctx.ellipse(x, y + 0.02, 0.1, 0.12, 0, 0, TAU); }
    ctx.fillStyle = '#5a1414'; ctx.fill();
    ctx.save(); ctx.clip();
    ctx.beginPath(); ctx.ellipse(x, y + 0.2, 0.13, 0.09, 0, 0, TAU); ctx.fillStyle = '#ff7a92'; ctx.fill();
    if (kind === 'yell') { ctx.beginPath(); ctx.rect(x - 0.22, y - 0.14, 0.44, 0.1); ctx.fillStyle = '#ffffff'; ctx.fill(); }
    ctx.restore();
    ctx.strokeStyle = ink; ctx.lineWidth = lw * 0.8; ctx.stroke();
    return;
  }
  if (kind === 'grit' || kind === 'grin') {
    ctx.beginPath();
    if (kind === 'grit') roundRectPath(ctx, x - 0.18, y - 0.07, 0.36, 0.15, 0.06);
    else { ctx.moveTo(x - 0.2, y - 0.06); ctx.quadraticCurveTo(x, y - 0.02, x + 0.2, y - 0.1); ctx.quadraticCurveTo(x + 0.14, y + 0.16, x - 0.02, y + 0.15); ctx.quadraticCurveTo(x - 0.17, y + 0.12, x - 0.2, y - 0.06); ctx.closePath(); }
    ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = lw * 0.8; ctx.stroke();
    ctx.beginPath();
    if (kind === 'grit') { ctx.moveTo(x - 0.17, y + 0.005); ctx.lineTo(x + 0.17, y + 0.005); ctx.moveTo(x - 0.06, y - 0.06); ctx.lineTo(x - 0.06, y + 0.07); ctx.moveTo(x + 0.06, y - 0.06); ctx.lineTo(x + 0.06, y + 0.07); }
    else { ctx.moveTo(x - 0.17, y + 0.02); ctx.quadraticCurveTo(x, y + 0.06, x + 0.17, y - 0.02); }
    ctx.lineWidth = lw * 0.5; ctx.stroke();
    return;
  }
  ctx.beginPath();
  if (kind === 'frown') { ctx.moveTo(x - 0.15, y + 0.04); ctx.quadraticCurveTo(x, y - 0.07, x + 0.15, y + 0.03); }
  else if (kind === 'smirk') { ctx.moveTo(x - 0.15, y); ctx.quadraticCurveTo(x + 0.02, y + 0.1, x + 0.17, y - 0.07); }
  else if (kind === 'smile') { ctx.moveTo(x - 0.16, y - 0.03); ctx.quadraticCurveTo(x, y + 0.15, x + 0.16, y - 0.03); }
  else if (kind === 'zig') { ctx.moveTo(x - 0.16, y); ctx.lineTo(x - 0.08, y - 0.06); ctx.lineTo(x, y + 0.02); ctx.lineTo(x + 0.08, y - 0.06); ctx.lineTo(x + 0.16, y); }
  ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.stroke();
}

function nutFace(ctx, N, st, blink, lx, ly, lw, time, pound, fz) {
  const E = N.E, ink = NUT_INK;
  let eye = 'open', mouth = N[st === 'fly' ? 'fly' : 'idle'] || 'frown';
  let tilt = N.brow ? N.brow[0] : 0, lid = N.lid, pr = N.pr;
  if (st === 'fly') tilt += N.brow && N.brow[0] < 0 ? -0.3 : 0.5;
  else if (st === 'hurt') { eye = 'x'; mouth = 'zig'; tilt = -1.0; }
  else if (st === 'dizzy') { eye = 'spiral'; mouth = 'o'; tilt = 0.2; }
  if (pound) { tilt = 1.8; lid = 0.45; mouth = 'grit'; }
  if (fz > 0) { tilt += fz * 0.8; pr *= 1 - fz * 0.35; mouth = fz > 0.5 ? 'yell' : 'grit'; }
  if (eye === 'open' && blink > 0.55) eye = 'closed';
  if (eye === 'open') bigEyes(ctx, E, lx, ly, pr, 1 - clamp(blink, 0, 1) * 0.8, lid, N.d, ink, lw * 0.6);
  const lift = eye === 'x' || eye === 'spiral' ? 0.1 : 0; // brows clear of the line eyes
  // brows sit on the eye tops
  if (N.brow) {
    const B = N.brow, e0 = E[0], e1 = E[1], t0 = e0[1] - e0[3] + 0.03 - lift, t1 = e1[1] - e1[3] + 0.03 - lift;
    const mid = (e0[0] + e0[2] + e1[0] - e1[2]) / 2;
    const in0 = N.uni ? mid : e0[0] + e0[2] * 0.95, in1 = N.uni ? mid : e1[0] - e1[2] * 0.95;
    ctx.beginPath();
    browPath(ctx, in0, t0 + 0.09 * tilt, B[1], e0[0] - e0[2] * 1.1, t0 - 0.08 * tilt, B[2], B[3]);
    browPath(ctx, in1, t1 + 0.09 * tilt - (N.uni ? t1 - t0 : 0), B[1], e1[0] + e1[2] * 1.1, t1 - 0.07 * tilt, B[2] * 0.9, B[3]);
    fillBrows(ctx, ink, lw * 0.3);
  }
  // line eyes
  ctx.beginPath();
  for (let i = 0; i < 2; i++) {
    const e = E[i], ex = e[0], ey = e[1], d = i ? -1 : 1, er = e[2] * 0.75;
    if (eye === 'closed') { ctx.moveTo(ex - er, ey + 0.02); ctx.quadraticCurveTo(ex, ey + er * 0.8, ex + er, ey + 0.02); }
    else if (eye === 'x') { ctx.moveTo(ex - d * er, ey - er); ctx.lineTo(ex + d * er * 0.9, ey); ctx.lineTo(ex - d * er, ey + er); }
    else if (eye === 'spiral') {
      for (let j = 0; j <= 9; j++) {
        const t = j / 9, a = time * 7 * d + t * TAU * 1.15, rr = 0.03 + t * er * 1.25;
        if (j) ctx.lineTo(ex + Math.cos(a) * rr, ey + Math.sin(a) * rr); else ctx.moveTo(ex + Math.cos(a) * rr, ey + Math.sin(a) * rr);
      }
    }
  }
  ctx.strokeStyle = ink; ctx.lineWidth = lw * 1.15; ctx.stroke();
  nutMouth(ctx, mouth, N.M, ink, lw * 1.1, time);
  if (st === 'dizzy') {
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = time * 4 + i * TAU / 3;
      starPath(ctx, 0.1 + Math.cos(a) * 0.62, N.stars + Math.sin(a) * 0.16, 0.16, 0.07, 5, a * 0.5);
    }
    ctx.fillStyle = '#ffd83a'; ctx.fill();
  }
}

// surface details that make each shell read as its nut (unit space, drawn over the body fill)
function nutDetail(ctx, key, N, lw) {
  if (key === 'walnut') {
    ctx.beginPath();
    ctx.moveTo(-0.72, -0.46); ctx.quadraticCurveTo(-0.6, -0.28, -0.74, -0.08);
    ctx.moveTo(-0.76, 0.22); ctx.quadraticCurveTo(-0.62, 0.42, -0.7, 0.58);
    ctx.moveTo(0.7, 0.56); ctx.quadraticCurveTo(0.5, 0.74, 0.26, 0.8);
    ctx.moveTo(0.12, -0.84); ctx.quadraticCurveTo(0.36, -0.74, 0.62, -0.7);
    ctx.strokeStyle = N.d; ctx.lineWidth = lw * 0.8; ctx.stroke();
  } else if (key === 'peanut') {
    ctx.beginPath();
    for (const [x, y] of [[-0.72, -0.12], [-0.5, 0.3], [-0.3, -0.24], [-0.74, 0.24], [0.62, 0.36], [0.1, 0.42]]) { ctx.moveTo(x + 0.045, y); ctx.arc(x, y, 0.045, 0, TAU); }
    ctx.fillStyle = N.d; ctx.fill();
  } else if (key === 'pinenut') {
    ctx.beginPath(); ctx.moveTo(-0.8, 0.3); ctx.quadraticCurveTo(-0.2, 0.62, 0.6, 0.46);
    ctx.strokeStyle = 'rgba(160,120,60,0.5)'; ctx.lineWidth = lw * 0.6; ctx.stroke();
  }
}
// the acorn's cap: volume plus its scaly weave
function acornCap(ctx, N, gx, gy, lw, qk) {
  const cap = P2('nut:acorncap', acornCapPath);
  ctx.fillStyle = volFill(ctx, 'acap' + qk, N.acc, '#5a3818', gx, gy, 0, -0.62, 0.95); ctx.fill(cap);
  ctx.save(); ctx.clip(cap);
  ctx.beginPath();
  for (const [y, off] of [[-0.42, 0], [-0.64, 0.13], [-0.86, 0]]) {
    for (let x = -1.1 + off; x < 1.1; x += 0.26) { ctx.moveTo(x - 0.13, y - 0.08); ctx.quadraticCurveTo(x, y + 0.07, x + 0.13, y - 0.08); }
  }
  ctx.strokeStyle = 'rgba(60,32,10,0.55)'; ctx.lineWidth = lw * 0.55; ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = N.o; ctx.lineWidth = lw; ctx.stroke(cap);
}

function burrSpikes(ctx, N, fz, time, lw) {
  if (fz > 0) {
    ctx.beginPath(); ctx.arc(0, 0, 1.45 + 0.1 * Math.sin(time * 17), 0, TAU);
    ctx.fillStyle = 'rgba(255,150,50,' + (0.32 * fz).toFixed(3) + ')'; ctx.fill();
  }
  const n = 18, grow = 1 + 0.35 * fz, vib = fz * 0.04;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = i * TAU / n + Math.sin(time * 40 + i) * vib, len = ((i & 1) ? 1.02 : 1.12) * grow;
    ctx.moveTo(Math.cos(a) * 0.6, Math.sin(a) * 0.6); ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
  }
  ctx.strokeStyle = fz > 0 ? mix(N.acc, '#c0400e', fz * 0.7) : N.acc; ctx.lineWidth = 0.15; ctx.stroke();
  if (fz > 0.3) {
    const k = Math.floor(time * 12);
    ctx.beginPath();
    for (let j = 0; j < 5; j++) {
      const i = Math.floor(hash(j, k) * n), a = i * TAU / n, len = ((i & 1) ? 1.02 : 1.12) * grow, s = 0.22 * fz;
      starPath(ctx, Math.cos(a) * len, Math.sin(a) * len, s, s * 0.3, 4, 0.3);
    }
    ctx.fillStyle = '#fff3a0'; ctx.fill();
  }
}

// downward pound speed lines above the walnut (render space, one stroke)
function drawPoundLines(ctx, x, y, r, time) {
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const ph = frac(time * 2.4 + i * 0.29), px = x + (i - 1.5) * r * 0.5;
    const top = y - r * (1.25 + (1 - ph) * 1.0 + (i & 1) * 0.25);
    ctx.moveTo(px, top); ctx.lineTo(px, top + r * (0.45 + 0.25 * (i & 1)));
  }
  ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = r * 0.08; ctx.stroke();
  ctx.restore();
}

export function drawNut(ctx, type, x, y, r, angle, s) {
  s = s || EMPTY;
  if (!(r > 0)) return;
  angle = angle || 0;
  const key = NUT[type] ? type : 'acorn', N = NUT[key];
  const time = +s.time || 0, flip = !!s.flip, st = s.state || 'idle';
  const sq = clamp(+s.squash || 0, -0.6, 0.6);
  const breath = st === 'idle' ? Math.sin(time * 3.1 + x * 1.7) * 0.02 : 0;
  const sx = (1 + sq) * (1 - breath * 0.5), sy = (1 - sq) * (1 + breath);
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const lx0 = +s.lookX || 0, ly0 = +s.lookY || 0;
  let lx = lx0 * ca + ly0 * sa, ly = -lx0 * sa + ly0 * ca;
  if (flip) lx = -lx;
  const lm = Math.hypot(lx, ly);
  if (lm > 1) { lx /= lm; ly /= lm; }
  let gx = LIGHT_X * ca + LIGHT_Y * sa;
  const gy = -LIGHT_X * sa + LIGHT_Y * ca;
  if (flip) gx = -gx;
  const lw = 0.045 * Math.sqrt(clamp(r, 0.1, 2) / 0.38) / r;
  const fz = key === 'burr' ? clamp(+s.fuse || 0, 0, 1) : 0;
  const c = fz > 0 ? mix(N.c, '#ff8a3a', fz * 0.6) : N.c, d = fz > 0 ? mix(N.d, '#d8481a', fz * 0.6) : N.d;
  const pound = key === 'walnut' && !!s.pound;
  if (pound) drawPoundLines(ctx, x, y, r, time);
  ctx.save();
  ctx.translate(x, y);
  if (angle) ctx.rotate(angle);
  ctx.scale(sx * r * (flip ? -1 : 1), sy * r);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const body = P2('nut:' + key, N.path);
  if (key === 'burr') burrSpikes(ctx, N, fz, time, lw);
  if (key === 'acorn') {
    ctx.beginPath(); ctx.moveTo(0.02, -0.82); ctx.quadraticCurveTo(0.04, -1.12, 0.24, -1.24);
    ctx.strokeStyle = N.o; ctx.lineWidth = 0.17; ctx.stroke();
  }
  // soft volume toward the light (quantised to 16 directions so the gradients cache)
  const qa = Math.round(Math.atan2(gy, gx) / (TAU / 16)), qgx = Math.cos(qa * TAU / 16), qgy = Math.sin(qa * TAU / 16);
  ctx.fillStyle = volFill(ctx, 'nut' + key + c + qa, c, d, qgx, qgy, 0, N.cy, N.R); ctx.fill(body);
  if (key === 'pinenut') { ctx.fillStyle = N.acc; ctx.fill(P2('nut:pinetip', pinenutTipPath)); }
  nutDetail(ctx, key, N, lw);
  ctx.save(); ctx.clip(body); gloss(ctx, qgx, qgy, 0, N.cy, N.R, 0.4); ctx.restore();
  ctx.strokeStyle = N.o; ctx.lineWidth = lw;
  ctx.stroke(N.olPath ? P2('nut:ol:' + key, N.olPath) : body);
  if (key === 'acorn') acornCap(ctx, N, qgx, qgy, lw, qa);
  nutFace(ctx, N, st, +s.blink || 0, lx, ly, lw, time, pound, fz);
  ctx.restore();
}

// ---------------------------------------------------------------------
//  Commander: chibi squirrel captain in a wooden tub slingshot cart
//  (commander-local metres: +x = facing, origin = physics body centre)
// ---------------------------------------------------------------------
const SL_BACK = [0.52, -1.14], SL_FRONT = [1.04, -1.12], SL_REST = [0.78, -1.02];
const FORK_CROTCH = [0.79, -0.54], FORK_BASE = [0.7, 0.16];

export function slingAnchors(x, y, facing) {
  const f = facing < 0 ? -1 : 1;
  return {
    back: { x: x + f * SL_BACK[0], y: y + SL_BACK[1] },
    front: { x: x + f * SL_FRONT[0], y: y + SL_FRONT[1] },
    rest: { x: x + f * SL_REST[0], y: y + SL_REST[1] },
  };
}

const HEAD_X = -0.06, HEAD_Y = -0.9, HEAD_K = 0.58;       // head centre and head-unit scale (m)
const CAP_LW = 0.05;                                      // uniform captain outline (m)
// The three squirrels (soft, round and chubby: big cream cheeks, big eyes under heavy brows, two
// buck teeth, a tuft on top and a huge fluffy tail). Any of them can lead either side; the side
// shows in the hat band and the UI colour.
//   mark   'mask' (a dark band round the eyes), 'stripes' (chipmunk lines), 'blaze' (a cream stripe)
//   crest  the fur tuft on top: [spikes, height]; cheek: blush circles on the cream (or null)
const SPECIES = {
  tori: { // 토리: rust-red, dark eye mask, the hero
    name: '토리', fur: '#d0602c', furD: '#a8441c', cream: '#f7dcae', ear: '#f4c69a', line: '#3a170a', ink: '#2a1206',
    tail: '#d0602c', tailD: null, tailL: '#f5d6a4', nose: '#3a1a10', paw: null, mark: 'mask', markCol: '#5c2a14',
    crest: [3, 0.34], cheek: null, face: { brow: '#2a1206', tilt: 1, bend: 0.03, lid: 0 },
  },
  dart: { // 다트: golden chipmunk, stripes, spiky crest, quick and cocky
    name: '다트', fur: '#f0b23a', furD: '#d08a1c', cream: '#f9e6b8', ear: '#eea27a', line: '#4a2a10', ink: '#2e1808',
    tail: '#f0b23a', tailD: '#5a3416', tailL: '#f8e2b0', nose: '#4a2a14', paw: '#5a3416', mark: 'stripes', markCol: '#5a3416',
    crest: [4, 0.56], cheek: '#ea8d2c', face: { brow: '#3a200c', tilt: 1.1, bend: 0.05, lid: 0 },
  },
  bambo: { // 밤보: blue-grey and plump, a cream blaze, smug half-lidded eyes
    name: '밤보', fur: '#73829a', furD: '#58657c', cream: '#f5e8ce', ear: '#eca383', line: '#262830', ink: '#1c1d24',
    tail: '#5d6a80', tailD: '#3a3f4c', tailL: '#cdcbc6', nose: '#ec8a72', paw: '#58657c', mark: 'blaze', markCol: '#f5e8ce',
    crest: [3, 0.22], cheek: null, face: { brow: '#1c1d24', tilt: 0.85, bend: 0.06, lid: 0.24 },
  },
};
export const CAPTAINS = Object.keys(SPECIES);
const TEAM_COL = ['#f0572f', '#2f9be8'];
const TEAM_WHO = ['tori', 'bambo'];
const _capPal = new Map();
// a squirrel's palette with its side's colour
function capPal(team, who) {
  const w = SPECIES[who] ? who : TEAM_WHO[team ? 1 : 0], k = w + (team ? 1 : 0);
  let P = _capPal.get(k);
  if (!P) { P = { ...SPECIES[w], who: w, team: TEAM_COL[team ? 1 : 0], tuft: null }; _capPal.set(k, P); }
  return P;
}
const TUB = { c: '#cd9254', d: '#a86e38', line: '#3e240e', wheel: '#a06e40', hub: '#5a3a1c' };
const SLING = { wood: '#a2703c', line: '#3e240e', band: '#7c2e1c', pouch: '#6e4424' };

// --- head-unit shapes (head radius ~1, facing +x)
function capPath(p) {
  p.moveTo(-0.07, -1.02); p.quadraticCurveTo(-0.06, -1.24, 0.12, -1.36); p.lineTo(0.2, -1.28); p.quadraticCurveTo(0.08, -1.2, 0.09, -1.04); p.closePath();
  p.moveTo(-0.88, -0.56);
  p.bezierCurveTo(-0.92, -1.24, 0.76, -1.32, 0.82, -0.64);
  p.quadraticCurveTo(-0.02, -0.44, -0.88, -0.56);
  p.closePath();
}
function bandPath(p) {
  p.moveTo(-0.88, -0.56);
  p.quadraticCurveTo(-0.02, -0.44, 0.82, -0.64);
  p.lineTo(0.8, -0.82);
  p.quadraticCurveTo(-0.02, -0.64, -0.88, -0.76);
  p.closePath();
}
function hatOutlinePath(p) {
  capPath(p);
  p.moveTo(0.8, -0.82); p.quadraticCurveTo(-0.02, -0.64, -0.88, -0.76);
}

function captainFace(s) {
  const mood = s.mood || 'normal';
  const hp = s.hp == null ? 1 : +s.hp;
  const hurt = clamp(+s.hurt || 0, 0, 1);
  const o = {
    eye: 'open', blink: clamp(+s.blink || 0, 0, 1), tilt: 1, browUp: 0, mouth: 'w', puff: 0,
    sweat: false, bandage: false, stars: false, tremble: 0, paw: 'rest', flop: false, llx: 0.8, lly: 0.05,
  };
  if (mood === 'aim') { o.eye = 'squint'; o.tilt = 1.9; o.browUp = -0.04; o.mouth = 'flat'; o.llx = 1; o.lly = -0.4; }
  else if (mood === 'happy') { o.eye = 'happy'; o.tilt = -0.5; o.browUp = 0.06; o.mouth = 'grin'; o.paw = 'wave'; }
  else if (mood === 'scared') { o.eye = 'wide'; o.tilt = -1.5; o.browUp = 0.08; o.mouth = 'o'; o.tremble = 1; o.sweat = true; o.llx = 0.2; o.lly = -0.2; }
  if (hp < 0.35) {
    o.bandage = true; o.sweat = true;
    if (mood !== 'happy') o.tilt = Math.min(o.tilt, -0.6);
  }
  if (hp < 0.15) { o.eye = 'spiral'; o.stars = true; o.mouth = 'o'; }
  if (hurt > 0.01) {
    o.puff = hurt;
    if (hurt > 0.15) { o.eye = 'x'; o.tilt = -1.3; o.mouth = 'tight'; }
  }
  if (s.dead) {
    o.eye = 'dead'; o.mouth = 'tongue'; o.tilt = -0.8; o.browUp = 0; o.puff = 0;
    o.sweat = false; o.stars = false; o.tremble = 0; o.flop = true; o.paw = 'limp';
  }
  return o;
}

// --- the squirrel head (head units: radius ~1, facing +x, y down), shared by captains and crew.
// Drawn as one soft blob: every part is stroked first at twice the line width and then filled, so
// the outline runs round the whole union and the cream cheeks meet the fur with no line between.
function sqHeadPath(p, puff) {
  const w = 1.04 + 0.12 * puff;
  p.moveTo(0, -0.96);
  p.bezierCurveTo(0.66, -0.96, w, -0.56, w, -0.04);
  p.bezierCurveTo(w, 0.5, 0.66, 0.9, 0, 0.9);
  p.bezierCurveTo(-0.66, 0.9, -w, 0.5, -w, -0.04);
  p.bezierCurveTo(-w, -0.56, -0.66, -0.96, 0, -0.96);
  p.closePath();
}
// cream lower face: two puffy cheeks (they push up against the eyes and bulge past the head) and the
// chin between them
function sqCreamPath(p, puff) {
  const k = 1 + 0.14 * puff;
  p.moveTo(-0.04, 0.5); p.ellipse(-0.6, 0.5, 0.58 * k, 0.48, 0, 0, TAU);
  p.moveTo(1.2 * k, 0.48); p.ellipse(0.62, 0.48, 0.58 * k, 0.46, 0, 0, TAU);
  p.moveTo(0.62, 0.72); p.ellipse(0, 0.72, 0.62, 0.34, 0, 0, TAU);
}
function sqCrestPath(p, n, h) {
  const x0 = -0.36, x1 = 0.3, y0 = -0.84;
  p.moveTo(x0, y0 + 0.06);
  for (let i = 0; i < n; i++) {
    const u0 = i / n, u1 = (i + 1) / n, tx = x0 + (x1 - x0) * (u0 + u1) / 2 - h * 0.35, hh = h * (i === n - 1 ? 0.7 : 1 - 0.12 * Math.abs(i - (n - 1) / 2));
    const bx = x0 + (x1 - x0) * u1;
    p.quadraticCurveTo(tx + 0.02, y0 - hh * 0.4, tx, y0 - 0.06 - hh);
    p.quadraticCurveTo(tx + 0.12, y0 - hh * 0.5, bx, y0 - 0.02);
  }
  p.lineTo(x1, y0 + 0.1);
  p.closePath();
}
const SQ_EARS = [[-0.62, -0.62, -2.25], [0.36, -0.8, -1.3]];
// round ears: a wide base and a soft dome
function roundEar(p, bx, by, ang, L, W) {
  const c = Math.cos(ang), s = Math.sin(ang);
  const X = (u, v) => bx + u * c - v * s, Y = (u, v) => by + u * s + v * c;
  p.moveTo(X(0, -W / 2), Y(0, -W / 2));
  p.bezierCurveTo(X(L * 0.75, -W * 0.72), Y(L * 0.75, -W * 0.72), X(L * 1.12, -W * 0.34), Y(L * 1.12, -W * 0.34), X(L * 1.1, 0), Y(L * 1.1, 0));
  p.bezierCurveTo(X(L * 1.12, W * 0.34), Y(L * 1.12, W * 0.34), X(L * 0.75, W * 0.72), Y(L * 0.75, W * 0.72), X(0, W / 2), Y(0, W / 2));
  p.closePath();
}
function sqEarsPath(p) { for (const e of SQ_EARS) roundEar(p, e[0], e[1], e[2], 0.42, 0.56); }
function sqEarsInPath(p) { for (const e of SQ_EARS) roundEar(p, e[0] + Math.cos(e[2]) * 0.1, e[1] + Math.sin(e[2]) * 0.1, e[2], 0.26, 0.32); }
// the species' markings, clipped to the head
function sqMarks(ctx, P, head) {
  ctx.save(); ctx.clip(head);
  ctx.beginPath();
  if (P.mark === 'mask') {
    ctx.ellipse(0.12, -0.08, 0.37, 0.37, 0, 0, TAU);
    ctx.moveTo(0.6 + 0.31, -0.1); ctx.ellipse(0.6, -0.1, 0.31, 0.34, 0, 0, TAU);
    ctx.moveTo(-1.1, -0.26); ctx.quadraticCurveTo(-0.5, -0.4, -0.1, -0.34); ctx.lineTo(-0.1, 0.18); ctx.quadraticCurveTo(-0.5, 0.12, -1.1, 0.06); ctx.closePath();
    ctx.fillStyle = P.markCol; ctx.fill();
  } else if (P.mark === 'stripes') {
    ctx.moveTo(0.06, -0.44); ctx.quadraticCurveTo(-0.08, -0.8, -0.42, -1.0);
    ctx.moveTo(0.36, -0.46); ctx.quadraticCurveTo(0.3, -0.8, 0.08, -1.02);
    ctx.moveTo(-0.34, -0.36); ctx.quadraticCurveTo(-0.6, -0.56, -0.98, -0.62);
    ctx.strokeStyle = P.markCol; ctx.lineWidth = 0.11; ctx.lineCap = 'round'; ctx.stroke();
  } else if (P.mark === 'blaze') {
    ctx.moveTo(0.33, 0.12); ctx.quadraticCurveTo(0.1, -0.5, -0.3, -1.0); ctx.lineTo(0.36, -1.0); ctx.quadraticCurveTo(0.5, -0.5, 0.46, 0.12); ctx.closePath();
    ctx.fillStyle = P.markCol; ctx.fill();
  }
  ctx.restore();
}
function drawSquirrelHead(ctx, P, gx, gy, lw, puff) {
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const side = gx > 0 ? 'r' : 'l';
  // ears (behind the head)
  const ears = P2('sq:ears', sqEarsPath);
  ctx.strokeStyle = P.line; ctx.lineWidth = lw * 2; ctx.stroke(ears);
  ctx.fillStyle = P.fur; ctx.fill(ears);
  ctx.fillStyle = P.ear; ctx.fill(P2('sq:earsIn', sqEarsInPath));
  const q = Math.round(clamp(puff || 0, 0, 1) * 6) / 6;
  const head = P2('sq:head' + q, (p) => sqHeadPath(p, q));
  const cream = P2('sq:cream' + q, (p) => sqCreamPath(p, q));
  const crest = P2('sq:crest' + P.crest[0] + P.crest[1], (p) => sqCrestPath(p, P.crest[0], P.crest[1]));
  ctx.lineWidth = lw * 2;
  ctx.stroke(crest); ctx.stroke(head); ctx.stroke(cream);
  ctx.fillStyle = P.fur; ctx.fill(crest);
  ctx.fillStyle = volFill(ctx, 'sqh' + P.fur + P.furD + side, P.fur, P.furD, gx, gy, 0, 0, 1.05); ctx.fill(head);
  sqMarks(ctx, P, head);
  ctx.fillStyle = volFill(ctx, 'sqc' + P.cream + side, P.cream, mix(P.cream, P.furD, 0.22), gx, gy, 0.1, 0.5, 1.0); ctx.fill(cream);
  if (P.cheek) {
    ctx.save(); ctx.clip(cream);
    ctx.beginPath();
    ctx.moveTo(0.78, 0.66); ctx.arc(0.6, 0.66, 0.18, 0, TAU);
    ctx.moveTo(-0.66, 0.56); ctx.arc(-0.84, 0.56, 0.17, 0, TAU);
    ctx.fillStyle = P.cheek; ctx.globalAlpha = 0.85; ctx.fill();
    ctx.restore();
  }
}

// eyes, brows, nose and mouth (head units). Two big white eyes (the far one a little smaller: the
// head is turned three-quarters), heavy brows sitting on them, a small nose, a smirk and two teeth.
const EYE_POS = [[0.12, -0.08, 0.255, 0.3], [0.6, -0.1, 0.215, 0.28]];
const MOUTH = [0.88, 0.52];
function captainFaceFeatures(ctx, P, o, time) {
  const ink = P.ink, F = P.face;
  const lw = 0.06;
  let eye = o.eye;
  if ((eye === 'open' || eye === 'squint' || eye === 'wide') && o.blink > 0.55) eye = 'closed';
  // eyes
  if (eye === 'open' || eye === 'squint' || eye === 'wide') {
    const k = eye === 'wide' ? 1.1 : 1;
    const E = EYE_POS.map((e) => [e[0], e[1] + (eye === 'squint' ? 0.03 : 0), e[2] * k, e[3] * k]);
    const lid = eye === 'squint' ? Math.max(0.36, F.lid) : eye === 'wide' ? 0 : F.lid;
    bigEyes(ctx, E, o.llx, o.lly, eye === 'wide' ? 0.32 : 0.5, 1 - o.blink * 0.8, lid, P.mark === 'mask' ? P.markCol : P.furD, ink, lw);
  }
  // nose: a soft rounded triangle
  ctx.beginPath();
  ctx.moveTo(0.92, 0.25); ctx.quadraticCurveTo(1.03, 0.19, 1.14, 0.25); ctx.quadraticCurveTo(1.12, 0.37, 1.03, 0.39); ctx.quadraticCurveTo(0.94, 0.37, 0.92, 0.25); ctx.closePath();
  ctx.fillStyle = P.nose; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = lw * 0.7; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(1.0, 0.25, 0.035, 0.02, 0, 0, TAU); ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fill();
  // mouth: open shapes first, then the teeth, then the lines over them
  const m = o.mouth, mx = MOUTH[0], my = MOUTH[1];
  if (m === 'grin' || m === 'o' || m === 'tongue') {
    ctx.beginPath();
    if (m === 'grin') { ctx.moveTo(mx - 0.26, my - 0.04); ctx.quadraticCurveTo(mx, my + 0.02, mx + 0.2, my - 0.1); ctx.quadraticCurveTo(mx + 0.16, my + 0.34, mx - 0.06, my + 0.33); ctx.quadraticCurveTo(mx - 0.24, my + 0.28, mx - 0.26, my - 0.04); ctx.closePath(); }
    else if (m === 'o') { ctx.moveTo(mx + 0.1, my + 0.08); ctx.ellipse(mx, my + 0.08, 0.1, 0.12, 0, 0, TAU); }
    else { ctx.moveTo(mx + 0.14, my + 0.04); ctx.ellipse(mx, my + 0.05, 0.14, 0.09, 0, 0, TAU); }
    ctx.fillStyle = '#5a1414'; ctx.fill();
    ctx.save(); ctx.clip();
    ctx.beginPath(); ctx.ellipse(mx - 0.04, my + 0.3, 0.15, 0.1, 0, 0, TAU); ctx.fillStyle = '#f07088'; ctx.fill();
    ctx.restore();
  }
  if (m !== 'tight') {
    const ty = m === 'grin' ? my - 0.03 : m === 'o' ? my - 0.02 : my + 0.01, th = m === 'grin' || m === 'o' ? 0.09 : 0.12, tx = mx - 0.02;
    ctx.beginPath();
    for (const dx of [-0.075, 0.005]) roundRectPath(ctx, tx + dx, ty, 0.07, th, 0.025);
    ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = lw * 0.6; ctx.stroke();
  }
  // brows: heavy wedges sitting on the eye tops (tilt > 0 = inner ends down: fierce)
  const t = o.tilt * F.tilt, yb = -0.42 - o.browUp - (eye === 'wide' ? 0.06 : 0);
  ctx.beginPath();
  browPath(ctx, 0.33, yb + 0.08 * t, 0.19, -0.17, yb - 0.08 * t + 0.03, 0.095, F.bend);
  browPath(ctx, 0.43, yb + 0.08 * t - 0.01, 0.17, 0.82, yb - 0.07 * t - 0.01, 0.085, F.bend);
  fillBrows(ctx, F.brow, 0.03);
  // line work: closed / happy / hurt / dizzy / dead eyes, line mouths
  ctx.beginPath();
  captainLineEyes(ctx, eye, time);
  // on a dark eye mask, line eyes get a light underlay so they still read
  if (P.mark === 'mask' && eye !== 'open' && eye !== 'squint' && eye !== 'wide') { ctx.strokeStyle = mix(P.fur, P.cream, 0.6); ctx.lineWidth = 0.16; ctx.stroke(); ctx.beginPath(); captainLineEyes(ctx, eye, time); }
  if (m === 'w') { ctx.moveTo(mx - 0.2, my - 0.02); ctx.quadraticCurveTo(mx - 0.02, my + 0.06, mx + 0.18, my - 0.1); }
  else if (m === 'flat') { ctx.moveTo(mx - 0.18, my + 0.01); ctx.quadraticCurveTo(mx, my - 0.02, mx + 0.16, my - 0.04); }
  else if (m === 'tight') { ctx.moveTo(mx - 0.2, my + 0.02); ctx.lineTo(mx - 0.11, my - 0.04); ctx.lineTo(mx - 0.02, my + 0.03); ctx.lineTo(mx + 0.07, my - 0.04); ctx.lineTo(mx + 0.16, my + 0.01); }
  else if (m === 'grin') { ctx.moveTo(mx - 0.26, my - 0.04); ctx.quadraticCurveTo(mx, my + 0.02, mx + 0.2, my - 0.1); ctx.quadraticCurveTo(mx + 0.16, my + 0.34, mx - 0.06, my + 0.33); ctx.quadraticCurveTo(mx - 0.24, my + 0.28, mx - 0.26, my - 0.04); }
  else if (m === 'o') { ctx.moveTo(mx + 0.1, my + 0.08); ctx.ellipse(mx, my + 0.08, 0.1, 0.12, 0, 0, TAU); }
  else if (m === 'tongue') { ctx.moveTo(mx + 0.14, my + 0.04); ctx.ellipse(mx, my + 0.05, 0.14, 0.09, 0, 0, TAU); }
  ctx.strokeStyle = ink; ctx.lineWidth = 0.07; ctx.stroke();
}

function captainLineEyes(ctx, eye, time) {
  for (const e of EYE_POS) {
    const cx = e[0], cy = e[1], d = e === EYE_POS[0] ? 1 : -1, r = e[2];
    if (eye === 'closed') { ctx.moveTo(cx - r, cy); ctx.quadraticCurveTo(cx, cy + 0.14, cx + r, cy); }
    else if (eye === 'happy') { ctx.moveTo(cx - r * 0.9, cy + 0.07); ctx.quadraticCurveTo(cx, cy - 0.2, cx + r * 0.9, cy + 0.07); }
    else if (eye === 'x') { ctx.moveTo(cx - d * 0.16, cy - 0.16); ctx.lineTo(cx + d * 0.13, cy); ctx.lineTo(cx - d * 0.16, cy + 0.16); }
    else if (eye === 'dead') { ctx.moveTo(cx - 0.14, cy - 0.14); ctx.lineTo(cx + 0.14, cy + 0.14); ctx.moveTo(cx + 0.14, cy - 0.14); ctx.lineTo(cx - 0.14, cy + 0.14); }
    else if (eye === 'spiral') {
      for (let j = 0; j <= 12; j++) {
        const u = j / 12, a = time * 7 * d + u * TAU * 1.7, rr = 0.015 + u * 0.17;
        if (j) ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); else ctx.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
      }
    }
  }
}

// Head with ears, hat and face, in head-unit space. hat=false skips the hat (dead: drawn askew by caller)
function drawCaptainHead(ctx, team, P, o, gx, gy, time, lw) {
  drawSquirrelHead(ctx, P, gx, gy, lw, o.puff || 0);
  captainFaceFeatures(ctx, P, o, time);
  // hat: acorn cap with a team-coloured band, or whatever the 깡단 옷장 put on
  if (o.hat !== false) drawCaptainHat(ctx, P, lw, o.dead, o.hatId);
}
const HAT_K = 0.88;
function drawCaptainHat(ctx, P, lw, askew, id) {
  ctx.save();
  if (askew) { ctx.translate(-0.22, -0.06); ctx.rotate(-0.38); }
  ctx.translate(0, -0.12); ctx.scale(HAT_K, HAT_K); lw /= HAT_K;
  const hat = HATS[id];
  if (hat) hat(ctx, P, lw);
  else {
    const cap = P2('cap:cap', capPath);
    ctx.fillStyle = '#9c6c3c'; ctx.fill(cap);
    ctx.fillStyle = P.team; ctx.fill(P2('cap:band', bandPath));
    ctx.strokeStyle = P.line; ctx.lineWidth = lw; ctx.stroke(P2('cap:hatOL', hatOutlinePath));
  }
  ctx.restore();
}

// 깡단 옷장 hats, in head units (head radius ~1, facing +x, y down; the head's top is at y -0.98)
const HATS = {
  leaf(ctx, P, lw) {
    ctx.beginPath(); ctx.moveTo(0.66, -1.16); ctx.quadraticCurveTo(0.86, -1.3, 0.84, -1.5);
    ctx.strokeStyle = P.line; ctx.lineWidth = lw * 2.2; ctx.lineCap = 'round'; ctx.stroke();
    ctx.strokeStyle = '#5a8a2a'; ctx.lineWidth = lw * 0.9; ctx.stroke();
    ctx.beginPath(); leafShapeAt(ctx, -0.06, -1.04, 0.8, 0.34, -0.16);
    ctx.fillStyle = '#74c64e'; ctx.fill();
    ctx.save(); ctx.clip();
    ctx.beginPath(); ctx.rect(-1, -0.98, 2, 0.6); ctx.fillStyle = '#4f9f32'; ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#1f4a10'; ctx.lineWidth = lw;
    ctx.beginPath(); leafShapeAt(ctx, -0.06, -1.04, 0.8, 0.34, -0.16); ctx.stroke();
    ctx.beginPath(); leafVeinsAt(ctx, -0.06, -1.04, 0.8, 0.34, -0.16); ctx.lineWidth = lw * 0.6; ctx.stroke();
  },
  mushroom(ctx, P, lw) {
    const dome = P2('hat:mush', (p) => {
      p.moveTo(-1.02, -0.6); p.bezierCurveTo(-1.04, -1.58, 0.98, -1.66, 0.97, -0.64);
      p.quadraticCurveTo(-0.02, -0.4, -1.02, -0.6); p.closePath();
    });
    ctx.fillStyle = '#e8432e'; ctx.fill(dome);
    ctx.save(); ctx.clip(dome);
    ctx.beginPath(); ctx.ellipse(0, -0.52, 1.2, 0.26, 0, 0, TAU); ctx.fillStyle = '#b8291a'; ctx.fill();
    ctx.restore();
    ctx.beginPath();
    for (const [x, y, r] of [[-0.48, -1.02, 0.16], [0.14, -1.28, 0.13], [0.56, -0.94, 0.12], [-0.06, -0.88, 0.08], [-0.8, -0.74, 0.07]]) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); }
    ctx.fillStyle = '#fff8ec'; ctx.fill();
    ctx.strokeStyle = '#4a0a08'; ctx.lineWidth = lw; ctx.stroke(dome);
  },
  straw(ctx, P, lw) {
    ctx.beginPath(); ctx.ellipse(-0.02, -0.68, 1.22, 0.22, -0.05, 0, TAU);
    ctx.fillStyle = '#f2cf6b'; ctx.fill(); ctx.strokeStyle = '#6a4210'; ctx.lineWidth = lw; ctx.stroke();
    const crown = P2('hat:straw', (p) => {
      p.moveTo(-0.6, -0.72); p.bezierCurveTo(-0.64, -1.4, 0.56, -1.44, 0.58, -0.76);
      p.quadraticCurveTo(-0.01, -0.62, -0.6, -0.72); p.closePath();
    });
    ctx.fillStyle = '#ecc55a'; ctx.fill(crown);
    ctx.save(); ctx.clip(crown);
    ctx.beginPath(); ctx.rect(-0.8, -1.0, 1.6, 0.16); ctx.fillStyle = P.team; ctx.fill();
    ctx.beginPath();
    for (let i = -3; i <= 3; i++) { ctx.moveTo(i * 0.18, -1.4); ctx.lineTo(i * 0.18 + 0.06, -1.02); }
    ctx.strokeStyle = 'rgba(150,100,20,0.45)'; ctx.lineWidth = lw * 0.6; ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = '#6a4210'; ctx.lineWidth = lw; ctx.stroke(crown);
  },
  pinecone(ctx, P, lw) {
    const dome = P2('hat:pine', (p) => {
      p.moveTo(-0.93, -0.56); p.bezierCurveTo(-0.97, -1.44, 0.86, -1.48, 0.86, -0.62);
      p.quadraticCurveTo(-0.03, -0.4, -0.93, -0.56); p.closePath();
    });
    ctx.beginPath(); ctx.moveTo(-0.06, -1.3); ctx.lineTo(0.04, -1.62); ctx.lineTo(0.16, -1.3); ctx.closePath();
    ctx.fillStyle = '#7a4a22'; ctx.fill(); ctx.strokeStyle = '#3a1e08'; ctx.lineWidth = lw; ctx.stroke();
    ctx.fillStyle = '#a2683a'; ctx.fill(dome);
    ctx.save(); ctx.clip(dome);
    ctx.beginPath();
    for (const [y, off] of [[-0.62, 0], [-0.86, 0.14], [-1.1, 0], [-1.32, 0.14]]) {
      for (let x = -1.1 + off; x < 1.1; x += 0.28) { ctx.moveTo(x - 0.14, y - 0.1); ctx.quadraticCurveTo(x, y + 0.08, x + 0.14, y - 0.1); }
    }
    ctx.strokeStyle = '#5e3615'; ctx.lineWidth = lw * 0.8; ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = '#3a1e08'; ctx.lineWidth = lw; ctx.stroke(dome);
  },
  crown(ctx, P, lw) {
    ctx.save(); ctx.rotate(-0.06);
    const c = P2('hat:crown', (p) => {
      p.moveTo(-0.72, -0.66); p.lineTo(0.7, -0.76); p.lineTo(0.74, -1.08); p.lineTo(0.44, -0.9); p.lineTo(0.26, -1.34);
      p.lineTo(0.04, -0.94); p.lineTo(-0.2, -1.36); p.lineTo(-0.4, -0.92); p.lineTo(-0.74, -1.12); p.closePath();
    });
    ctx.fillStyle = '#ffd23f'; ctx.fill(c);
    ctx.save(); ctx.clip(c);
    ctx.beginPath(); ctx.rect(-0.9, -0.86, 1.8, 0.24); ctx.fillStyle = '#eaa50e'; ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#5a3a06'; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.stroke(c);
    ctx.beginPath();
    for (const [x, y] of [[0.26, -1.34], [-0.2, -1.36], [-0.74, -1.12], [0.74, -1.08]]) { ctx.moveTo(x + 0.08, y); ctx.arc(x, y, 0.08, 0, TAU); }
    ctx.fillStyle = '#fff3b0'; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0.0, -0.76, 0.1, 0.08, 0, 0, TAU); ctx.fillStyle = '#e8432e'; ctx.fill(); ctx.stroke();
    ctx.restore();
  },
  ribbon(ctx, P, lw) {
    // the acorn cap with a big team-coloured bow on top
    HATS_BASE(ctx, P, lw);
    ctx.save(); ctx.translate(0.02, -1.22); ctx.rotate(-0.12);
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.bezierCurveTo(-0.3, -0.34, -0.62, -0.12, -0.52, 0.12); ctx.bezierCurveTo(-0.42, 0.3, -0.16, 0.14, 0, 0);
    ctx.moveTo(0, 0); ctx.bezierCurveTo(0.3, -0.34, 0.62, -0.12, 0.52, 0.12); ctx.bezierCurveTo(0.42, 0.3, 0.16, 0.14, 0, 0);
    ctx.fillStyle = '#ff6fa8'; ctx.fill(); ctx.strokeStyle = '#6a1036'; ctx.lineWidth = lw; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, 0, 0.11, 0.1, 0, 0, TAU); ctx.fillStyle = '#ff9cc4'; ctx.fill(); ctx.stroke();
    ctx.restore();
  },
};
function HATS_BASE(ctx, P, lw) {
  const cap = P2('cap:cap', capPath);
  ctx.fillStyle = '#9c6c3c'; ctx.fill(cap);
  ctx.fillStyle = P.team; ctx.fill(P2('cap:band', bandPath));
  ctx.strokeStyle = P.line; ctx.lineWidth = lw; ctx.stroke(P2('cap:hatOL', hatOutlinePath));
}

// --- tail: one clean two-tone S-curl (commander-local metres), cached as Path2D
const TAIL_S = [[-0.44, -0.06], [-1.08, -0.06], [-1.26, -0.72], [-0.96, -0.97], [-0.66, -1.2], [-0.74, -1.64], [-1.1, -1.54]];
const TAIL_WID = [[0, 0.32], [0.3, 0.52], [0.55, 0.48], [0.82, 0.42], [1, 0.3]];
function tailW(u) {
  for (let i = 1; i < TAIL_WID.length; i++) {
    if (u <= TAIL_WID[i][0]) { const a = TAIL_WID[i - 1], b = TAIL_WID[i], t = (u - a[0]) / (b[0] - a[0]); return a[1] + (b[1] - a[1]) * t; }
  }
  return 0.3;
}
function cubicPt(p0, p1, p2, p3, t) {
  const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]];
}
function tailShape(p, wmul, jag = 0) {
  const S = TAIL_S, N = 12, pts = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N, seg = u < 0.5 ? 0 : 1, t = seg ? (u - 0.5) * 2 : u * 2;
    pts.push(seg ? cubicPt(S[3], S[4], S[5], S[6], t) : cubicPt(S[0], S[1], S[2], S[3], t));
  }
  const L = [], R = [];
  for (let i = 0; i <= N; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(N, i + 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1]; const d = Math.hypot(tx, ty) || 1; tx /= d; ty /= d;
    const w = tailW(i / N) * wmul / 2 * (i % 2 && i < N - 1 ? 1 + jag : 1);
    L.push([pts[i][0] - ty * w, pts[i][1] + tx * w]); R.push([pts[i][0] + ty * w, pts[i][1] - tx * w]);
  }
  p.moveTo(L[0][0], L[0][1]);
  for (let i = 1; i < N; i++) p.quadraticCurveTo(L[i][0], L[i][1], (L[i][0] + L[i + 1][0]) / 2, (L[i][1] + L[i + 1][1]) / 2);
  const e = pts[N], q = pts[N - 1];
  let tx = e[0] - q[0], ty = e[1] - q[1]; const dd = Math.hypot(tx, ty) || 1; tx /= dd; ty /= dd;
  const w = tailW(1) * wmul / 2;
  p.quadraticCurveTo(L[N][0] + tx * w * 1.3, L[N][1] + ty * w * 1.3, e[0] + tx * w * 1.15, e[1] + ty * w * 1.15);
  p.quadraticCurveTo(R[N][0] + tx * w * 1.3, R[N][1] + ty * w * 1.3, R[N][0], R[N][1]);
  for (let i = N - 1; i > 0; i--) p.quadraticCurveTo(R[i][0], R[i][1], (R[i][0] + R[i - 1][0]) / 2, (R[i][1] + R[i - 1][1]) / 2);
  p.lineTo(R[0][0], R[0][1]);
  p.closePath();
}
// the big fluffy tail: scalloped edge, an optional dark outer band, the light stripe inside
const TAIL_K = 1.18; // bigger than the old one: the tail is half the silhouette
function drawCaptainTail(ctx, P, rot) {
  ctx.save();
  ctx.translate(TAIL_S[0][0], TAIL_S[0][1]); ctx.rotate(rot); ctx.scale(TAIL_K, TAIL_K); ctx.translate(-TAIL_S[0][0], -TAIL_S[0][1]);
  const outer = P2('cap:tailF', (p) => tailShape(p, 1.15, 0.14));
  ctx.strokeStyle = P.line; ctx.lineWidth = CAP_LW * 2 / TAIL_K; ctx.lineJoin = 'round'; ctx.stroke(outer);
  ctx.fillStyle = volFill(ctx, 'tail' + (P.tailD || P.tail), P.tailD || P.tail, mix(P.tailD || P.tail, P.line, 0.3), LIGHT_X, LIGHT_Y, -0.9, -0.82, 0.95); ctx.fill(outer);
  if (P.tailD) {
    ctx.save(); ctx.translate(0.06, 0.02);
    ctx.fillStyle = volFill(ctx, 'tailm' + P.tail, P.tail, mix(P.tail, P.line, 0.25), LIGHT_X, LIGHT_Y, -0.9, -0.82, 0.95); ctx.fill(P2('cap:tailM', (p) => tailShape(p, 0.8, 0.1)));
    ctx.restore();
  }
  ctx.save(); ctx.translate(0.08, -0.02);
  ctx.fillStyle = P.tailL; ctx.fill(P2('cap:tailIn2', (p) => tailShape(p, P.tailD ? 0.42 : 0.5, 0.12)));
  ctx.restore();
  ctx.restore();
}

// --- tub cart
function tubPath(p) {
  p.moveTo(-0.76, -0.2); p.lineTo(0.72, -0.2); p.lineTo(0.62, 0.3);
  p.quadraticCurveTo(0.6, 0.44, 0.44, 0.44); p.lineTo(-0.48, 0.44);
  p.quadraticCurveTo(-0.64, 0.44, -0.66, 0.3); p.closePath();
}
function tubShadePath(p) {
  p.moveTo(-0.68, 0.2); p.lineTo(0.64, 0.2); p.lineTo(0.62, 0.3);
  p.quadraticCurveTo(0.6, 0.44, 0.44, 0.44); p.lineTo(-0.48, 0.44);
  p.quadraticCurveTo(-0.64, 0.44, -0.66, 0.3); p.closePath();
}
function rimPath(p) { roundRectPath(p, -0.82, -0.29, 1.6, 0.15, 0.075); }
function tubOutlinePath(p) {
  p.moveTo(0.73, -0.15); p.lineTo(0.62, 0.3);
  p.quadraticCurveTo(0.6, 0.44, 0.44, 0.44); p.lineTo(-0.48, 0.44);
  p.quadraticCurveTo(-0.64, 0.44, -0.66, 0.3); p.lineTo(-0.77, -0.15);
  p.moveTo(-0.66, 0.03); p.lineTo(0.68, 0.03);
  rimPath(p);
}
const WHEELS = [[-0.44, 0.47], [0.42, 0.47]], WHEEL_R = 0.28;
function wheelsPath(p) { for (const w of WHEELS) { p.moveTo(w[0] + WHEEL_R, w[1]); p.arc(w[0], w[1], WHEEL_R, 0, TAU); } }
// cart paints from the 깡단 옷장
const CART_PAINT = {
  wood: TUB,
  red: { c: '#e45b3c', d: '#b8391f', line: '#4a160a', wheel: '#7a4426', hub: '#4a2810' },
  sky: { c: '#68c0f2', d: '#3b8fcb', line: '#163a5a', wheel: '#a06e40', hub: '#5a3a1c' },
  leaf: { c: '#86d062', d: '#4f9c35', line: '#1f4a10', wheel: '#a06e40', hub: '#5a3a1c' },
  gold: { c: '#f6c935', d: '#cf9a12', line: '#5a3a06', wheel: '#b07a1a', hub: '#6a4408', shine: true },
  mint: { c: '#8fe3c4', d: '#4fb596', line: '#14503e', wheel: '#a06e40', hub: '#5a3a1c' },
  plum: { c: '#a86ad6', d: '#7a3fae', line: '#34104f', wheel: '#7a4426', hub: '#4a2810' },
  night: { c: '#3f4f9e', d: '#28336e', line: '#0e1436', wheel: '#c9a03a', hub: '#6a4c10' },
  berry: { c: '#e2437a', d: '#b02558', line: '#4a0a24', wheel: '#7a4426', hub: '#4a2810', dots: true },
};
function drawTubCart(ctx, lw, wheelAng, bounce, paint) {
  const T = CART_PAINT[paint] || TUB;
  ctx.save(); ctx.translate(0, bounce);
  ctx.fillStyle = T.c; ctx.fill(P2('cart:tub', (p) => { tubPath(p); rimPath(p); }));
  ctx.fillStyle = T.d; ctx.fill(P2('cart:shade', tubShadePath));
  // plank seams, a lit rim edge and nail heads
  ctx.beginPath();
  for (const x of [-0.24, 0.2]) { ctx.moveTo(x, -0.14); ctx.lineTo(x - 0.02, 0.42); }
  ctx.strokeStyle = T.line; ctx.globalAlpha = 0.45; ctx.lineWidth = lw * 0.7; ctx.stroke(); ctx.globalAlpha = 1;
  ctx.beginPath(); ctx.moveTo(-0.74, -0.26); ctx.lineTo(0.7, -0.26);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 0.035; ctx.stroke();
  ctx.beginPath();
  for (const [x, y] of [[-0.62, -0.08], [0.56, -0.08], [-0.58, 0.12], [0.54, 0.12]]) { ctx.moveTo(x + 0.03, y); ctx.arc(x, y, 0.03, 0, TAU); }
  ctx.fillStyle = T.line; ctx.fill();
  if (T.dots) {
    ctx.beginPath();
    for (const [x, y] of [[-0.42, -0.06], [0.0, 0.12], [0.4, -0.08], [-0.2, 0.28], [0.26, 0.3]]) { ctx.moveTo(x + 0.05, y); ctx.arc(x, y, 0.05, 0, TAU); }
    ctx.fillStyle = '#ffe3ef'; ctx.fill();
  }
  if (T.shine) {
    ctx.beginPath(); ctx.moveTo(-0.5, -0.12); ctx.lineTo(-0.36, -0.12); ctx.lineTo(-0.5, 0.3); ctx.lineTo(-0.6, 0.3); ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,230,0.75)'; ctx.fill();
  }
  ctx.strokeStyle = T.line; ctx.lineWidth = lw; ctx.stroke(P2('cart:ol', tubOutlinePath));
  ctx.restore();
  // plain wheels (cross spokes show the rotation)
  const wp = P2('cart:wheels', wheelsPath);
  ctx.fillStyle = T.wheel; ctx.fill(wp);
  ctx.beginPath();
  const c = Math.cos(wheelAng) * WHEEL_R * 0.8, s = Math.sin(wheelAng) * WHEEL_R * 0.8;
  for (const w of WHEELS) { ctx.moveTo(w[0] - c, w[1] - s); ctx.lineTo(w[0] + c, w[1] + s); ctx.moveTo(w[0] + s, w[1] - c); ctx.lineTo(w[0] - s, w[1] + c); }
  ctx.strokeStyle = T.hub; ctx.lineWidth = 0.07; ctx.stroke();
  ctx.beginPath();
  for (const w of WHEELS) { ctx.moveTo(w[0] + WHEEL_R * 0.74, w[1]); ctx.arc(w[0], w[1], WHEEL_R * 0.74, 0, TAU); }
  ctx.strokeStyle = T.hub; ctx.lineWidth = 0.035; ctx.stroke();
  ctx.beginPath();
  for (const w of WHEELS) { ctx.moveTo(w[0] + 0.07, w[1]); ctx.arc(w[0], w[1], 0.07, 0, TAU); }
  ctx.fillStyle = T.hub; ctx.fill(); ctx.strokeStyle = T.line; ctx.lineWidth = lw * 0.6; ctx.stroke();
  ctx.strokeStyle = T.line; ctx.lineWidth = lw; ctx.stroke(wp);
}
function drawPaws(ctx, P, lw, pose, time, dx, dy) {
  ctx.beginPath();
  let back = [-0.3 + dx, -0.27 + dy], front = [0.18 + dx, -0.27 + dy];
  if (pose === 'wave') back = [-0.72 + dx, -0.7 + dy - Math.abs(Math.sin(time * 9)) * 0.12];
  else if (pose === 'limp') front = [0.24 + dx, -0.2 + dy];
  for (const q of [back, front]) { ctx.moveTo(q[0] + 0.13, q[1]); ctx.ellipse(q[0], q[1], 0.13, 0.105, 0, 0, TAU); }
  ctx.fillStyle = P.paw || P.fur; ctx.fill();
  ctx.strokeStyle = P.line; ctx.lineWidth = CAP_LW; ctx.stroke();
  ctx.beginPath();
  for (const q of [back, front]) for (const dx of [-0.045, 0.045]) { ctx.moveTo(q[0] + dx, q[1] + 0.105); ctx.lineTo(q[0] + dx, q[1] + 0.04); }
  ctx.lineWidth = CAP_LW * 0.7; ctx.stroke();
}
function drawSimpleSweat(ctx, x, y, time) {
  const ph = frac(time * 0.8);
  ctx.save(); ctx.translate(x, y + ph * 0.16);
  ctx.globalAlpha = ph < 0.8 ? 1 : (1 - ph) * 5;
  ctx.beginPath(); ctx.moveTo(0, -0.18); ctx.quadraticCurveTo(0.1, -0.02, 0.1, 0.04); ctx.arc(0, 0.04, 0.1, 0, PI); ctx.quadraticCurveTo(-0.1, -0.02, 0, -0.18); ctx.closePath();
  ctx.fillStyle = '#bfeaff'; ctx.fill(); ctx.strokeStyle = '#2f79ad'; ctx.lineWidth = 0.05; ctx.stroke();
  ctx.restore();
}
function drawSimpleBandage(ctx, lw) {
  ctx.beginPath(); leafShapeAt(ctx, -0.58, -0.3, 0.26, 0.13, -0.9);
  ctx.fillStyle = '#7cc44a'; ctx.fill(); ctx.strokeStyle = '#2c5410'; ctx.lineWidth = lw; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-0.76, -0.14); ctx.lineTo(-0.42, -0.46);
  ctx.strokeStyle = '#f4e2c0'; ctx.lineWidth = 0.1; ctx.stroke();
}
function drawSimpleStars(ctx, time) {
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const a = time * 4 + i * TAU / 3;
    starPath(ctx, Math.cos(a) * 0.85, -1.45 + Math.sin(a) * 0.2, 0.16, 0.07, 5, a * 0.5);
  }
  ctx.fillStyle = '#ffd83a'; ctx.fill();
}

// --- slingshot
function forkPath(ctx, crotch, cx, cy, tip, base) {
  if (base) { ctx.moveTo(base[0], base[1]); ctx.lineTo(crotch[0], crotch[1]); }
  else ctx.moveTo(crotch[0], crotch[1]);
  ctx.quadraticCurveTo(cx, cy, tip[0], tip[1]);
}
function strokeFork(ctx, lw) {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = SLING.line; ctx.lineWidth = 0.14 + lw * 1.6; ctx.stroke();
  ctx.strokeStyle = SLING.wood; ctx.lineWidth = 0.14; ctx.stroke();
}

export function drawCommander(ctx, x, y, s, drawAmmo) {
  s = s || EMPTY;
  const f = s.facing < 0 ? -1 : 1;
  const team = s.team ? 1 : 0;
  const time = +s.time || 0;
  const lw = CAP_LW;
  const moving = !!s.moving, dead = !!s.dead;
  const aim = clamp(+s.aimPower || 0, 0, 1);
  const fo = captainFace(s);
  const hurt = clamp(+s.hurt || 0, 0, 1);
  const bounce = moving ? -Math.abs(Math.sin(time * 13)) * 0.035 : 0;
  const capBounce = moving ? -Math.abs(Math.sin(time * 13 - 0.7)) * 0.07 : 0;
  const breath = dead ? 0 : Math.sin(time * 2.4) * 0.015;
  let shake = 0;
  if (hurt > 0.01) shake += Math.sin(time * 61) * 0.04 * hurt;
  if (fo.tremble) shake += Math.sin(time * 47) * 0.012;
  const wheelAng = s.wheelAngle != null ? (+s.wheelAngle || 0) : (moving ? time * 7 : 0);
  const gxLocal = LIGHT_X * f;
  let P = capPal(team, (s.look || EMPTY).who);
  if (hurt > 0.01) {
    const tint = Math.sin(time * 38) > 0 ? '#ffffff' : '#ff3030';
    P = tintPal(P, ['fur', 'furD', 'cream', 'ear', 'tail', 'tailL', 'tailD', 'paw', 'markCol'], tint, hurt * 0.5);
  }
  const cy0 = bounce + capBounce;

  ctx.save();
  // ---------- back layer
  ctx.save();
  ctx.translate(x, y); ctx.scale(f, 1);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.save(); ctx.translate(shake, cy0);
  drawCaptainTail(ctx, P, fo.flop ? 0.28 : Math.sin(time * 2.1) * 0.045);
  ctx.restore();
  // chubby body with a cream belly (the head sits on it; the tub hides the rest)
  ctx.save(); ctx.translate(shake, cy0);
  const torso = P2('cap:torso', (p) => { p.moveTo(0.56, -0.36); p.ellipse(-0.06, -0.36, 0.62, 0.36, 0, 0, TAU); p.closePath(); });
  ctx.strokeStyle = P.line; ctx.lineWidth = lw * 2; ctx.stroke(torso);
  ctx.fillStyle = volFill(ctx, 'torso' + P.fur + P.furD + f, P.fur, P.furD, gxLocal, LIGHT_Y, -0.06, -0.36, 0.66); ctx.fill(torso);
  ctx.beginPath(); ctx.ellipse(0.16, -0.32, 0.34, 0.24, 0, 0, TAU); ctx.fillStyle = P.cream; ctx.fill();
  ctx.restore();
  // fork stem + back arm (behind the captain; the tub hides the stem foot)
  ctx.beginPath();
  forkPath(ctx, [FORK_CROTCH[0], FORK_CROTCH[1] + bounce], 0.56, -0.74 + bounce, [SL_BACK[0], SL_BACK[1] + bounce], [FORK_BASE[0], FORK_BASE[1] + bounce]);
  strokeFork(ctx, lw);
  // head
  ctx.save();
  ctx.translate(HEAD_X + shake, HEAD_Y + cy0);
  if (dead) { ctx.translate(0, 0.5); ctx.rotate(-0.28); ctx.translate(0, -0.5); }
  ctx.scale(HEAD_K * (1 - breath * 0.5), HEAD_K * (1 + breath));
  const look = s.look || EMPTY;
  // eyes follow whatever matters (the nut in the air, else the other captain), except when aiming
  if (s.gaze && s.mood !== 'aim' && isFinite(s.gaze.x) && isFinite(s.gaze.y)) {
    const gdx = (s.gaze.x - x) * f - HEAD_X, gdy = s.gaze.y - (y + HEAD_Y), gd = Math.hypot(gdx, gdy) || 1;
    fo.llx = gdx / gd; fo.lly = clamp(gdy / gd, -0.8, 0.8);
  }
  const ho = { eye: fo.eye, blink: fo.blink, tilt: fo.tilt, browUp: fo.browUp, mouth: fo.mouth, puff: fo.puff, llx: fo.llx, lly: fo.lly, dead, hatId: look.hat };
  const hlw = lw / HEAD_K;
  drawCaptainHead(ctx, team, P, ho, gxLocal, LIGHT_Y, time, hlw);
  if (fo.bandage) drawSimpleBandage(ctx, hlw);
  if (fo.sweat) drawSimpleSweat(ctx, 1.02, -0.42, time);
  if (fo.stars) drawSimpleStars(ctx, time);
  ctx.restore();
  // tub, paws, wheels
  drawTubCart(ctx, lw, wheelAng * f, bounce, look.cart);
  drawPaws(ctx, P, lw, fo.paw, time, shake, bounce + capBounce * 0.4);
  ctx.restore();

  // ---------- sling (render space)
  const bk = { x: x + f * SL_BACK[0], y: y + SL_BACK[1] + bounce };
  const fr = { x: x + f * SL_FRONT[0], y: y + SL_FRONT[1] + bounce };
  let px, py;
  if (s.pouch && isFinite(s.pouch.x) && isFinite(s.pouch.y)) { px = +s.pouch.x; py = +s.pouch.y; }
  else { px = x + f * SL_REST[0]; py = y + SL_REST[1] + bounce; }
  const mx = (bk.x + fr.x) / 2, my = (bk.y + fr.y) / 2;
  let dx = px - mx, dy = py - my + 0.22;
  const dd = Math.hypot(dx, dy) || 1; dx /= dd; dy /= dd;
  const loaded = typeof drawAmmo === 'function';
  const pAng = Math.atan2(dy, dx), span = loaded ? 0.82 : 0.9, prad = loaded ? 0.33 : 0.18;
  const e1 = [px + Math.cos(pAng - span) * prad, py + Math.sin(pAng - span) * prad];
  const e2 = [px + Math.cos(pAng + span) * prad, py + Math.sin(pAng + span) * prad];
  const d1 = Math.hypot(e1[0] - bk.x, e1[1] - bk.y), d2 = Math.hypot(e2[0] - bk.x, e2[1] - bk.y);
  const eb = d1 < d2 ? e1 : e2, ef = d1 < d2 ? e2 : e1;
  const stretch = clamp(Math.max(aim, (Math.hypot(px - (x + f * SL_REST[0]), py - (y + SL_REST[1])) - 0.2) / 2.2), 0, 1);
  const bw = 0.085 * (1 - 0.45 * stretch);
  const bandCol = stretch > 0.02 ? mix(SLING.band, '#b04a30', stretch * 0.7) : SLING.band;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(bk.x, bk.y); ctx.lineTo(eb[0], eb[1]);
  ctx.strokeStyle = bandCol; ctx.lineWidth = bw; ctx.stroke();
  ctx.restore();
  if (typeof drawAmmo === 'function') {
    ctx.save();
    drawAmmo(ctx);
    ctx.restore();
  }
  ctx.save();
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(px, py, prad, pAng - span, pAng + span);
  ctx.strokeStyle = SLING.pouch; ctx.lineWidth = 0.14; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(fr.x, fr.y); ctx.lineTo(ef[0], ef[1]);
  ctx.strokeStyle = bandCol; ctx.lineWidth = bw; ctx.stroke();
  ctx.restore();

  // ---------- front layer: fork front arm
  ctx.save();
  ctx.translate(x, y); ctx.scale(f, 1);
  ctx.beginPath();
  forkPath(ctx, [FORK_CROTCH[0] - 0.01, FORK_CROTCH[1] + 0.03 + bounce], 1.06, -0.74 + bounce, [SL_FRONT[0], SL_FRONT[1] + bounce], null);
  strokeFork(ctx, lw);
  ctx.restore();
  ctx.restore();
}

// ---------------------------------------------------------------------
//  Blocks
// ---------------------------------------------------------------------
const MAT = {
  wood: { line: '#3a2210', crack: '#2e1606', crackHi: 'rgba(255,224,176,0.7)' },
  stone: { line: '#2e3b47', crack: '#26303a', crackHi: 'rgba(236,244,250,0.8)' },
  leaf: { line: '#1e4a10', crack: '#16380a', crackHi: 'rgba(230,255,200,0.65)' },
  crate: { line: '#3e220a', crack: '#2a1404', crackHi: 'rgba(255,225,170,0.7)' },
  log: { line: '#2e1808', crack: '#1e0e04', crackHi: 'rgba(255,220,170,0.65)' },
  hive: { line: '#5a3006', crack: '#4a2604', crackHi: 'rgba(255,236,160,0.7)' },
  mushroom: { line: '#4a0a08' },
};

const _detailCache = new Map();
function blockDetail(key, make) {
  let d = _detailCache.get(key);
  if (!d) {
    if (_detailCache.size > 800) _detailCache.clear();
    d = make();
    _detailCache.set(key, d);
  }
  return d;
}

// Crack polylines in local metres, clamped inside the shape (no clipping needed).
function genCracks(R, w, h, isCircle, level, margin) {
  const main = [], thin = [];
  const S = isCircle ? w * 1.3 : Math.min(w, h);
  const Lm = isCircle ? w * 1.3 : Math.max(w, h);
  const cl = (p) => {
    if (isCircle) {
      const d = Math.hypot(p[0], p[1]), m = w - margin;
      if (d > m) { p[0] *= m / d; p[1] *= m / d; }
    } else {
      p[0] = clamp(p[0], -w / 2 + margin, w / 2 - margin);
      p[1] = clamp(p[1], -h / 2 + margin, h / 2 - margin);
    }
    return p;
  };
  const edgePoint = () => {
    if (isCircle) { const a = R() * TAU; return [Math.cos(a) * w, Math.sin(a) * w, a + PI]; }
    const side = Math.floor(R() * 4), t = (R() - 0.5) * 0.8;
    if (side === 0) return [t * w, -h / 2, PI / 2];
    if (side === 1) return [w / 2, t * h, PI];
    if (side === 2) return [t * w, h / 2, -PI / 2];
    return [-w / 2, t * h, 0];
  };
  const crack = (lenMul, branches) => {
    const e = edgePoint();
    let x = e[0], y = e[1], a = e[2] + (R() - 0.5) * 0.9;
    const segs = 4 + Math.floor(R() * 3);
    const len = S * lenMul * (0.8 + R() * 0.5);
    const pts = [cl([x, y])];
    for (let i = 0; i < segs; i++) {
      a += (R() - 0.5) * 1.1;
      const sl = len / segs * (0.7 + R() * 0.6);
      x += Math.cos(a) * sl; y += Math.sin(a) * sl;
      pts.push(cl([x, y]));
    }
    main.push(pts);
    for (let b = 0; b < branches; b++) {
      const k = 1 + Math.floor(R() * (pts.length - 2));
      let bx = pts[k][0], by = pts[k][1], ba = a + (R() < 0.5 ? -1 : 1) * (0.6 + R() * 0.6);
      const bp = [[bx, by]];
      const n = 2 + Math.floor(R() * 2);
      for (let i = 0; i < n; i++) {
        ba += (R() - 0.5) * 0.9;
        const sl = len * 0.18 * (0.7 + R() * 0.6);
        bx += Math.cos(ba) * sl; by += Math.sin(ba) * sl;
        bp.push(cl([bx, by]));
      }
      thin.push(bp);
    }
  };
  const nLong = isCircle ? 1 : Math.max(1, Math.min(3, Math.round(Lm / (S * 2.2))));
  if (level >= 1) for (let i = 0; i < nLong; i++) crack(0.75, 1);
  if (level >= 2) {
    for (let i = 0; i < nLong + 1; i++) crack(1.0, 2);
    const cx = (R() - 0.5) * (isCircle ? w : w * 0.6), cy = (R() - 0.5) * (isCircle ? w : h * 0.5);
    for (let i = 0; i < 5; i++) {
      const a = i * TAU / 5 + R() * 0.6, l = S * (0.14 + R() * 0.14), m = l * 0.5;
      thin.push([cl([cx, cy]), cl([cx + Math.cos(a + 0.2) * m, cy + Math.sin(a + 0.2) * m]), cl([cx + Math.cos(a) * l, cy + Math.sin(a) * l])]);
    }
  }
  return { main, thin };
}

function polyPaths(ctx, list, ox, oy) {
  for (const pts of list) {
    ctx.moveTo(pts[0][0] + ox, pts[0][1] + oy);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] + ox, pts[i][1] + oy);
  }
}
function drawCracks(ctx, C, cw, M) {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const o = cw * 0.55;
  ctx.strokeStyle = M.crackHi;
  ctx.beginPath(); polyPaths(ctx, C.main, o, o); ctx.lineWidth = cw * 0.7; ctx.stroke();
  ctx.beginPath(); polyPaths(ctx, C.thin, o, o); ctx.lineWidth = cw * 0.5; ctx.stroke();
  ctx.strokeStyle = M.crack;
  ctx.beginPath(); polyPaths(ctx, C.main, 0, 0); ctx.lineWidth = cw; ctx.stroke();
  ctx.beginPath(); polyPaths(ctx, C.thin, 0, 0); ctx.lineWidth = cw * 0.7; ctx.stroke();
}
function dotsPath(ctx, list) {
  for (const d of list) { ctx.moveTo(d[0] + d[2], d[1]); ctx.arc(d[0], d[1], d[2], 0, TAU); }
}
function bevelTL(ctx, w, h, i, r) {
  const x0 = -w / 2 + i, y0 = -h / 2 + i, x1 = w / 2 - i, y1 = h / 2 - i;
  ctx.moveTo(x0, y1 - r); ctx.lineTo(x0, y0 + r); ctx.arcTo(x0, y0, x0 + r, y0, r); ctx.lineTo(x1 - r, y0);
}
function bevelBR(ctx, w, h, i, r) {
  const x0 = -w / 2 + i, y0 = -h / 2 + i, x1 = w / 2 - i, y1 = h / 2 - i;
  ctx.moveTo(x1, y0 + r); ctx.lineTo(x1, y1 - r); ctx.arcTo(x1, y1, x1 - r, y1, r); ctx.lineTo(x0 + r, y1);
}

// --- wood: rough-barked twig/branch planks
function branchDetail(L, S, seed) {
  const R = rng(seed * 7 + 13);
  const grooves = [];
  const n = clamp(Math.round(S / 0.07), 3, 12);
  for (let i = 0; i < n; i++) {
    const yy = -S / 2 + S * (i + 0.3 + R() * 0.4) / n;
    const xs = -L / 2 + L * (0.02 + R() * 0.3), xe = xs + L * (0.25 + R() * 0.55);
    grooves.push([xs, yy, Math.min(xe, L / 2 - L * 0.03), S * (0.02 + R() * 0.03), R() * TAU]);
  }
  const knots = [];
  const nk = L > 1.6 ? 2 : (L > 0.5 ? (R() < 0.7 ? 1 : 0) : 0);
  const k0 = (R() - 0.5) * L * 0.5;
  for (let i = 0; i < nk; i++) knots.push([i ? -Math.sign(k0 || 1) * L * (0.2 + R() * 0.15) : k0, (R() - 0.5) * S * 0.35, Math.min(S * 0.13, 0.065)]);
  const sprout = (seed % 3 === 0) ? { x: (R() - 0.5) * L * 0.6, side: R() < 0.7 ? -1 : 1, a: (R() - 0.5) * 0.6 } : null;
  return { grooves, knots, sprout };
}

function drawBranchBox(ctx, w, h, b, lw) {
  const S = Math.min(w, h), L = Math.max(w, h);
  const cr = Math.min(S * 0.32, 0.12);
  const vert = h > w;
  ctx.beginPath(); roundRectPath(ctx, -w / 2, -h / 2, w, h, cr);
  ctx.fillStyle = cgrad(ctx, 'branch' + w + 'x' + h, () => {
    const g = vert ? ctx.createLinearGradient(-w / 2, 0, w / 2, 0) : ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    g.addColorStop(0, '#7a4e28'); g.addColorStop(0.22, '#c99a60'); g.addColorStop(0.5, '#a0703e'); g.addColorStop(0.85, '#76492a'); g.addColorStop(1, '#5a361c');
    return g;
  });
  ctx.fill();
  if (vert) ctx.rotate(PI / 2);
  const D = blockDetail('br' + L + 'x' + S + 's' + b.seed, () => branchDetail(L, S, b.seed | 0));
  // bark grooves along the long axis
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const g of D.grooves) {
    const xs = g[0], yy = g[1], xe = g[2], amp = g[3], ph = g[4];
    const n = Math.max(2, Math.round((xe - xs) / 0.22));
    ctx.moveTo(xs, yy);
    for (let i = 1; i <= n; i++) ctx.quadraticCurveTo(xs + (xe - xs) * (i - 0.5) / n, yy + Math.sin(ph + i * 2.1) * amp, xs + (xe - xs) * i / n, yy);
  }
  ctx.strokeStyle = 'rgba(52,28,10,0.55)'; ctx.lineWidth = clamp(S * 0.03, 0.01, 0.028); ctx.stroke();
  ctx.save(); ctx.translate(0, clamp(S * 0.02, 0.006, 0.018));
  ctx.strokeStyle = 'rgba(255,222,170,0.3)'; ctx.lineWidth = clamp(S * 0.015, 0.006, 0.014); ctx.stroke();
  ctx.restore();
  if (D.knots.length) {
    ctx.beginPath();
    for (const k of D.knots) { ctx.moveTo(k[0] + k[2] * 1.5, k[1]); ctx.ellipse(k[0], k[1], k[2] * 1.5, k[2], 0, 0, TAU); }
    ctx.fillStyle = '#80522a'; ctx.fill();
    ctx.lineWidth = clamp(S * 0.018, 0.007, 0.018); ctx.strokeStyle = 'rgba(40,20,6,0.55)'; ctx.stroke();
    ctx.beginPath();
    for (const k of D.knots) { ctx.moveTo(k[0] + k[2] * 0.55, k[1]); ctx.ellipse(k[0], k[1], k[2] * 0.55, k[2] * 0.35, 0, 0, TAU); }
    ctx.fillStyle = '#c99660'; ctx.fill();
  }
  if (vert) ctx.rotate(-PI / 2);
  const bv = Math.min(S * 0.08, 0.04), br = Math.max(cr - bv / 2, 0.001);
  ctx.lineWidth = bv; ctx.lineCap = 'butt';
  ctx.beginPath(); bevelTL(ctx, w, h, bv / 2, br); ctx.strokeStyle = 'rgba(255,230,190,0.28)'; ctx.stroke();
  return cr;
}
function drawBranchSprout(ctx, w, h, b, lw) {
  const S = Math.min(w, h), L = Math.max(w, h);
  const D = blockDetail('br' + L + 'x' + S + 's' + b.seed, () => branchDetail(L, S, b.seed | 0));
  if (!D.sprout) return;
  ctx.save();
  if (h > w) ctx.rotate(PI / 2);
  const sp = D.sprout, yEdge = sp.side * S / 2;
  const sz = clamp(S * 0.5, 0.1, 0.2);
  ctx.beginPath(); ctx.moveTo(sp.x, yEdge - sp.side * 0.01); ctx.quadraticCurveTo(sp.x + sz * 0.1, yEdge + sp.side * sz * 0.35, sp.x + sz * 0.25, yEdge + sp.side * sz * 0.5);
  ctx.strokeStyle = '#3a2210'; ctx.lineWidth = lw * 1.5; ctx.lineCap = 'round'; ctx.stroke();
  ctx.strokeStyle = '#8a5a2c'; ctx.lineWidth = lw * 0.8; ctx.stroke();
  const la = sp.side < 0 ? -PI / 2 + 0.7 + sp.a : PI / 2 - 0.7 + sp.a;
  drawLeaf(ctx, sp.x + sz * 0.22, yEdge + sp.side * sz * 0.48, la, sz, sz * 0.5, lw * 0.8, '#74c43e', '#2a5410');
  ctx.restore();
}

// --- stone: smooth river pebbles / stacked stones
function pebbleDetail(w, h, seed, isCircle) {
  const R = rng(seed * 11 + 5);
  const area = isCircle ? PI * w * w : w * h;
  const n = clamp(Math.round(area * 18), 3, 26);
  const light = [], dark = [];
  const sz = clamp(Math.sqrt(area) / 0.8, 0.6, 1.4);
  for (let i = 0; i < n; i++) {
    let x, y;
    if (isCircle) { const a = R() * TAU, r = Math.sqrt(R()) * w * 0.75; x = Math.cos(a) * r; y = Math.sin(a) * r; }
    else { x = (R() - 0.5) * w * 0.8; y = (R() - 0.5) * h * 0.8; }
    (R() < 0.5 ? dark : light).push([x, y, (0.008 + R() * 0.014) * sz]);
  }
  // stacked-stone seams for long slabs
  const seams = [];
  if (!isCircle) {
    const L = Math.max(w, h), S = Math.min(w, h);
    const k = Math.round(L / (S * 1.7));
    for (let i = 1; i < k; i++) seams.push(-L / 2 + L * i / k + (R() - 0.5) * S * 0.25);
  }
  // moss specks
  const moss = [];
  if (R() < 0.65) {
    let mx, my;
    if (isCircle) { const a = -PI / 2 + (R() - 0.5) * 1.6; mx = Math.cos(a) * w * 0.82; my = Math.sin(a) * w * 0.82; }
    else { mx = (R() - 0.5) * w * 0.7; my = -h / 2 + Math.min(h * 0.12, 0.06); }
    const S = isCircle ? w : Math.min(w, h), ms = clamp(S * 0.12, 0.025, 0.07);
    for (let i = 0; i < 6; i++) moss.push([mx + (R() - 0.5) * ms * 3, my + (R() - 0.3) * ms * 1.2, ms * (0.5 + R() * 0.6)]);
  }
  let lump = null;
  if (isCircle) { lump = []; for (let i = 0; i < 9; i++) lump.push(0.96 + R() * 0.04); }
  return { light, dark, seams, moss, lump };
}
function drawMoss(ctx, moss) {
  if (!moss.length) return;
  ctx.beginPath(); dotsPath(ctx, moss);
  ctx.fillStyle = '#5e9a2e'; ctx.fill();
  ctx.beginPath(); dotsPath(ctx, moss.map(m => [m[0] - m[2] * 0.25, m[1] - m[2] * 0.3, m[2] * 0.55]));
  ctx.fillStyle = '#9fd05a'; ctx.fill();
}
function drawPebbleBox(ctx, w, h, b, lw) {
  const S = Math.min(w, h), L = Math.max(w, h);
  const cr = Math.min(S * 0.34, 0.2);
  ctx.beginPath(); roundRectPath(ctx, -w / 2, -h / 2, w, h, cr);
  ctx.fillStyle = cgrad(ctx, 'pebble' + w + 'x' + h, () => {
    const g = ctx.createLinearGradient(-w / 2, -h / 2, w * 0.25, h / 2);
    g.addColorStop(0, '#cfdbe6'); g.addColorStop(0.35, '#98abbb'); g.addColorStop(1, '#6a7e90');
    return g;
  });
  ctx.fill();
  const D = blockDetail('pb' + w + 'x' + h + 's' + b.seed, () => pebbleDetail(w, h, b.seed | 0, false));
  ctx.beginPath(); dotsPath(ctx, D.dark); ctx.fillStyle = 'rgba(60,76,92,0.35)'; ctx.fill();
  ctx.beginPath(); dotsPath(ctx, D.light); ctx.fillStyle = 'rgba(240,246,252,0.5)'; ctx.fill();
  // stacked-stone seams
  if (D.seams.length) {
    const vert = h > w;
    ctx.save(); if (vert) ctx.rotate(PI / 2);
    const hs = S / 2 - lw * 0.5;
    ctx.beginPath();
    for (const sx of D.seams) { ctx.moveTo(sx - S * 0.05, -hs); ctx.bezierCurveTo(sx + S * 0.08, -hs * 0.4, sx - S * 0.08, hs * 0.4, sx + S * 0.04, hs); }
    ctx.strokeStyle = 'rgba(40,52,64,0.6)'; ctx.lineWidth = lw * 0.9; ctx.stroke();
    ctx.save(); ctx.translate(lw * 0.8, 0);
    ctx.strokeStyle = 'rgba(240,248,255,0.5)'; ctx.lineWidth = lw * 0.5; ctx.stroke();
    ctx.restore();
    ctx.restore();
  }
  // soft rounded bevel: sheen top-left, shade bottom-right
  const bv = Math.min(S * 0.14, 0.07), br = Math.max(cr - bv / 2, 0.001);
  ctx.lineWidth = bv; ctx.lineCap = 'round';
  ctx.beginPath(); bevelTL(ctx, w, h, bv / 2, br); ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.stroke();
  ctx.beginPath(); bevelBR(ctx, w, h, bv / 2, br); ctx.strokeStyle = 'rgba(30,44,60,0.22)'; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(-w * 0.22, -h * 0.2, Math.min(w * 0.2, 0.3), Math.min(h * 0.08, 0.05), -0.1, 0, TAU);
  ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fill();
  drawMoss(ctx, D.moss);
  return cr;
}

// --- mini nuts (no faces) for crates, trees and piles; unit shapes scaled by s
function miniGrad(ctx, key, hi, base, lo) {
  return cgrad(ctx, 'mini' + key, () => {
    const g = ctx.createRadialGradient(-0.35, -0.4, 0.05, 0, 0, 1.3);
    g.addColorStop(0, hi); g.addColorStop(0.45, base); g.addColorStop(1, lo);
    return g;
  });
}
function drawMiniNut(ctx, type, x, y, s, rot, lw) {
  ctx.save();
  ctx.translate(x, y); if (rot) ctx.rotate(rot); ctx.scale(s, s);
  const l = lw / s;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (type === 'acorn') {
    const P = NP.acorn;
    ctx.beginPath(); ctx.moveTo(0.02, -0.8); ctx.quadraticCurveTo(0.04, -1.12, 0.22, -1.24);
    ctx.lineWidth = 0.16; ctx.strokeStyle = P.capLine; ctx.stroke();
    ctx.lineWidth = 0.1; ctx.strokeStyle = P.stem; ctx.stroke();
    ctx.beginPath(); acornBodyPath(ctx);
    ctx.fillStyle = miniGrad(ctx, 'acorn', P.hi, P.body, P.lo); ctx.fill();
    ctx.lineWidth = l; ctx.strokeStyle = P.line; ctx.stroke();
    ctx.beginPath(); acornCapPath(ctx);
    ctx.fillStyle = miniGrad(ctx, 'acap', P.capHi, P.cap, P.capLo); ctx.fill();
    ctx.lineWidth = l; ctx.strokeStyle = P.capLine; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-0.7, -0.5); ctx.lineTo(-0.25, -0.95); ctx.moveTo(-0.2, -0.28); ctx.lineTo(0.45, -0.95); ctx.moveTo(0.4, -0.3); ctx.lineTo(0.85, -0.7);
    ctx.moveTo(-0.75, -0.62); ctx.lineTo(-0.3, -0.24); ctx.moveTo(-0.25, -0.98); ctx.lineTo(0.45, -0.3); ctx.moveTo(0.35, -0.98); ctx.lineTo(0.9, -0.5);
    ctx.strokeStyle = rgba(P.capLine, 0.45); ctx.lineWidth = l * 0.6; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(-0.36, 0.1, 0.16, 0.26, 0.3, 0, TAU); ctx.fillStyle = 'rgba(255,240,215,0.5)'; ctx.fill();
  } else if (type === 'walnut') {
    const P = NP.walnut;
    ctx.beginPath(); walnutPath(ctx);
    ctx.fillStyle = miniGrad(ctx, 'walnut', P.hi, P.body, P.lo); ctx.fill();
    ctx.lineWidth = l; ctx.strokeStyle = P.line; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-0.05, -0.95); ctx.bezierCurveTo(-0.3, -0.4, -0.3, 0.4, -0.05, 0.95);
    ctx.moveTo(0.3, -0.5); ctx.quadraticCurveTo(0.5, -0.2, 0.3, 0.1); ctx.moveTo(-0.6, -0.3); ctx.quadraticCurveTo(-0.45, 0.1, -0.65, 0.4);
    ctx.moveTo(0.35, 0.35); ctx.quadraticCurveTo(0.6, 0.45, 0.5, 0.7);
    ctx.strokeStyle = rgba(P.line, 0.6); ctx.lineWidth = l * 0.8; ctx.stroke();
  } else if (type === 'pinenut') {
    const P = NP.pinenut;
    ctx.beginPath(); pinenutPath(ctx);
    ctx.fillStyle = miniGrad(ctx, 'pinenut', P.hi, P.body, P.lo); ctx.fill();
    ctx.lineWidth = l; ctx.strokeStyle = P.line; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(1.28, 0.02); ctx.bezierCurveTo(1.05, -0.24, 0.9, -0.36, 0.78, -0.4); ctx.lineTo(0.78, 0.42); ctx.bezierCurveTo(0.9, 0.36, 1.05, 0.26, 1.28, 0.02);
    ctx.fillStyle = rgba(P.tip, 0.8); ctx.fill();
  } else if (type === 'pinecone') {
    ctx.beginPath(); ctx.moveTo(0, -0.95); ctx.lineTo(0.05, -1.25);
    ctx.lineWidth = 0.14; ctx.strokeStyle = '#4a2a10'; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, 0, 0.62, 1.0, 0, 0, TAU);
    ctx.fillStyle = miniGrad(ctx, 'pinecone', '#e0a468', '#9a5a2a', '#50280e'); ctx.fill();
    ctx.lineWidth = l; ctx.strokeStyle = '#2e1606'; ctx.stroke();
    ctx.beginPath();
    for (let row = 0; row < 5; row++) {
      const yy = -0.7 + row * 0.36, hw = 0.6 * Math.sqrt(Math.max(0.05, 1 - yy * yy)), n = row === 0 || row === 4 ? 2 : 3;
      for (let i = 0; i < n; i++) {
        const x0 = -hw + (2 * hw) * i / n, x1 = -hw + (2 * hw) * (i + 1) / n;
        ctx.moveTo(x0, yy); ctx.quadraticCurveTo((x0 + x1) / 2, yy + 0.3, x1, yy);
      }
    }
    ctx.strokeStyle = 'rgba(40,18,4,0.7)'; ctx.lineWidth = l * 0.8; ctx.stroke();
  } else if (type === 'burr') {
    const P = NP.burr;
    ctx.beginPath();
    for (let i = 0; i < 22; i++) { const a = i * TAU / 22 + (i & 1) * 0.1, len = (i & 1) ? 1.0 : 1.12; ctx.moveTo(Math.cos(a) * 0.5, Math.sin(a) * 0.5); ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len); }
    ctx.lineWidth = 0.12; ctx.strokeStyle = mix(P.lo, P.line, 0.4); ctx.stroke();
    ctx.lineWidth = 0.07; ctx.strokeStyle = P.spike; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 0.74, 0, TAU);
    ctx.fillStyle = miniGrad(ctx, 'burr', P.hi, P.body, P.lo); ctx.fill();
    ctx.lineWidth = l; ctx.strokeStyle = mix(P.lo, P.line, 0.5); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0.1, 0.22, 0.34, 0.26, 0, 0, TAU); ctx.fillStyle = NP.chestnut.body; ctx.fill();
    ctx.strokeStyle = NP.chestnut.line; ctx.lineWidth = l * 0.8; ctx.stroke();
  } else { // peanut
    const P = NP.peanut;
    ctx.beginPath(); peanutPath(ctx);
    ctx.fillStyle = miniGrad(ctx, 'peanut', P.hi, P.body, P.lo); ctx.fill();
    ctx.lineWidth = l; ctx.strokeStyle = P.line; ctx.stroke();
  }
  ctx.restore();
}

// --- leaf helpers
function leafShapeAt(ctx, cx, cy, hl, hw, ang) {
  const c = Math.cos(ang), s = Math.sin(ang);
  const X = (u, v) => cx + u * c - v * s, Y = (u, v) => cy + u * s + v * c;
  ctx.moveTo(X(-hl, 0), Y(-hl, 0));
  ctx.bezierCurveTo(X(-hl * 0.5, -hw * 1.3), Y(-hl * 0.5, -hw * 1.3), X(hl * 0.45, -hw * 1.3), Y(hl * 0.45, -hw * 1.3), X(hl, 0), Y(hl, 0));
  ctx.bezierCurveTo(X(hl * 0.45, hw * 1.3), Y(hl * 0.45, hw * 1.3), X(-hl * 0.5, hw * 1.3), Y(-hl * 0.5, hw * 1.3), X(-hl, 0), Y(-hl, 0));
  ctx.closePath();
}
function leafVeinsAt(ctx, cx, cy, hl, hw, ang) {
  const c = Math.cos(ang), s = Math.sin(ang);
  const X = (u, v) => cx + u * c - v * s, Y = (u, v) => cy + u * s + v * c;
  ctx.moveTo(X(-hl * 0.92, 0), Y(-hl * 0.92, 0)); ctx.lineTo(X(hl * 0.85, 0), Y(hl * 0.85, 0));
  for (const u of [-0.42, 0.08]) {
    ctx.moveTo(X(u * hl, 0), Y(u * hl, 0)); ctx.lineTo(X((u + 0.28) * hl, -hw * 0.62), Y((u + 0.28) * hl, -hw * 0.62));
    ctx.moveTo(X(u * hl, 0), Y(u * hl, 0)); ctx.lineTo(X((u + 0.28) * hl, hw * 0.62), Y((u + 0.28) * hl, hw * 0.62));
  }
}
const LEAF_PAL = {
  green: { back: '#3f8a26', a: ['#4f9e32', '#7cc446'], hi: '#b4e67a', line: '#1e4a10', vein: 'rgba(225,255,190,0.75)', base: '#2e6a1a' },
  autumn: { back: '#b8561c', a: ['#e07a26', '#f2a83a'], hi: '#ffd890', line: '#5a2408', vein: 'rgba(255,238,196,0.75)', base: '#8e3a12' },
};

// --- leaf bundle (fragile)
function leafDetail(L, S, seed, isCircle) {
  const R = rng(seed * 19 + 2);
  const autumn = ((seed % 3) + 3) % 3 === 1;
  const back = [], front = [];
  if (isCircle) {
    const r = L, n = 5, a0 = R() * TAU;
    for (let i = 0; i < n; i++) { const a = a0 + i * TAU / n; back.push([Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.4, r * 0.56, r * 0.36, a + (R() - 0.5) * 0.2]); }
    for (let i = 0; i < 3; i++) { const a = a0 + (i + 0.5) * TAU / 3; front.push([Math.cos(a) * r * 0.24, Math.sin(a) * r * 0.24, r * 0.46, r * 0.28, a + (R() - 0.5) * 0.3]); }
    return { autumn, back, front, ties: [] };
  }
  if (L < S * 1.7) {
    // square-ish: pinwheel of leaves pointing at the corners + a crossed pair on top
    const hx = L / 2, hy = S / 2, d = Math.hypot(hx, hy);
    for (const [sx, sy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
      const a = Math.atan2(sy * hy, sx * hx) + (R() - 0.5) * 0.12;
      back.push([sx * hx * 0.42, sy * hy * 0.42, d * 0.56, Math.min(hx, hy) * 0.5, a]);
    }
    front.push([0, 0, hx * 0.8, hy * 0.36, (R() - 0.5) * 0.3], [0, 0, hy * 0.8, hx * 0.3, PI / 2 + (R() - 0.5) * 0.3]);
    return { autumn, back, front, ties: [0] };
  }
  const n = Math.max(2, Math.round(L / (S * 1.3)));
  for (let i = 0; i < n; i++) {
    const cx = -L / 2 + L * (i + 0.5) / n;
    const hl = Math.min(L / (2 * n) * 1.3, L / 2 * 1.03 - Math.abs(cx));
    back.push([cx, (R() - 0.5) * S * 0.04, hl, S * 0.5, ((i & 1) ? PI : 0) + (R() - 0.5) * 0.08]);
  }
  const nf = n === 2 ? 1 : n - 1;
  for (let i = 0; i < nf; i++) {
    const cx = n === 2 ? 0 : -L / 2 + L * (i + 1) / n;
    const hl = Math.min(L / (2 * n) * 1.05, L / 2 * 0.95 - Math.abs(cx));
    front.push([cx, (R() - 0.5) * S * 0.06, hl, S * 0.38, ((i & 1) ? 0 : PI) + (R() - 0.5) * 0.18]);
  }
  const ties = L > S * 3.2 ? [-L * 0.26, L * 0.26] : [0];
  return { autumn, back, front, ties };
}
function leafGroup(ctx, list, grad, line, lw) {
  ctx.beginPath();
  for (const f of list) leafShapeAt(ctx, f[0], f[1], f[2], f[3], f[4]);
  ctx.fillStyle = grad; ctx.fill();
  ctx.lineWidth = lw * 0.8; ctx.strokeStyle = line; ctx.stroke();
}
function drawLeafBundle(ctx, w, h, b, lw, isCircle, hp, flash) {
  const S = isCircle ? w * 2 : Math.min(w, h), L = isCircle ? w * 2 : Math.max(w, h);
  const D = blockDetail('lf' + (isCircle ? 'c' + w : L + 'x' + S) + 's' + b.seed, () => leafDetail(isCircle ? w : L, S, b.seed | 0, isCircle));
  const LP = D.autumn ? LEAF_PAL.autumn : LEAF_PAL.green;
  const cr = isCircle ? 0 : Math.min(S * 0.45, 0.25);
  const outline = () => { ctx.beginPath(); if (isCircle) ctx.arc(0, 0, w * 0.95, 0, TAU); else roundRectPath(ctx, -w / 2, -h / 2, w, h, cr); };
  if (isCircle) {
    outline();
    ctx.fillStyle = LP.back; ctx.fill();
    ctx.lineWidth = lw; ctx.strokeStyle = LP.line; ctx.stroke();
  }
  ctx.save();
  if (!isCircle && h > w) ctx.rotate(PI / 2);
  const gk = 'lfg' + (D.autumn ? 'a' : 'g') + S;
  const gB = cgrad(ctx, gk + 'b', () => { const g = ctx.createLinearGradient(0, -S / 2, 0, S / 2); g.addColorStop(0, LP.a[0]); g.addColorStop(1, LP.back); return g; });
  const gF = cgrad(ctx, gk + 'f', () => { const g = ctx.createLinearGradient(0, -S / 2, 0, S / 2); g.addColorStop(0, LP.hi); g.addColorStop(0.45, LP.a[1]); g.addColorStop(1, LP.a[0]); return g; });
  leafGroup(ctx, D.back, gB, LP.line, lw);
  leafGroup(ctx, D.front, gF, LP.line, lw);
  ctx.beginPath();
  for (const f of D.back) leafVeinsAt(ctx, f[0], f[1], f[2], f[3], f[4]);
  for (const f of D.front) leafVeinsAt(ctx, f[0], f[1], f[2], f[3], f[4]);
  ctx.strokeStyle = LP.vein; ctx.lineWidth = clamp(S * 0.02, 0.008, 0.018); ctx.lineCap = 'round'; ctx.stroke();
  // grass-twine ties with a little knot
  const tw = clamp(S * (isCircle ? 0.05 : 0.07), 0.022, 0.045);
  ctx.beginPath();
  if (isCircle) {
    ctx.moveTo(-w * 0.2, -w * 0.9); ctx.quadraticCurveTo(w * 0.22, 0, -w * 0.2, w * 0.9);
  } else {
    for (const tx of D.ties) { ctx.moveTo(tx - S * 0.05, -S / 2 + 0.01); ctx.quadraticCurveTo(tx + S * 0.08, 0, tx - S * 0.03, S / 2 - 0.01); }
  }
  ctx.strokeStyle = '#4a5a14'; ctx.lineWidth = tw + lw * 1.4; ctx.stroke();
  ctx.strokeStyle = '#c6cf62'; ctx.lineWidth = tw; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,210,0.6)'; ctx.lineWidth = tw * 0.3; ctx.stroke();
  const kx = isCircle ? -w * 0.2 : D.ties[0] - S * 0.05, ky = isCircle ? -w * 0.86 : -S / 2 + 0.01;
  ctx.beginPath(); ctx.ellipse(kx - tw * 1.2, ky - tw * 0.6, tw * 1.3, tw * 0.8, -0.4, 0, TAU); ctx.ellipse(kx + tw * 1.2, ky - tw * 0.6, tw * 1.3, tw * 0.8, 0.4, 0, TAU);
  ctx.strokeStyle = '#4a5a14'; ctx.lineWidth = tw * 0.9 + lw; ctx.stroke();
  ctx.strokeStyle = '#c6cf62'; ctx.lineWidth = tw * 0.9; ctx.stroke();
  ctx.restore();
  if (hp < 0.7) {
    const lvl = hp < 0.35 ? 2 : 1, cw = clamp(S * 0.04, 0.014, 0.04);
    const C = blockDetail('lfc' + w + 'x' + h + 's' + b.seed + 'l' + lvl, () => genCracks(rng((b.seed | 0) * 31 + 7), isCircle ? w * 0.85 : w, isCircle ? w : h, isCircle, lvl, Math.max(cw * 1.3, cr * 0.4)));
    drawCracks(ctx, C, cw, MAT.leaf);
  }
  if (flash > 0) {
    ctx.save();
    if (!isCircle && h > w) ctx.rotate(PI / 2);
    ctx.beginPath();
    if (isCircle) ctx.arc(0, 0, w * 0.95, 0, TAU);
    for (const f of D.back) leafShapeAt(ctx, f[0], f[1], f[2], f[3], f[4]);
    ctx.fillStyle = 'rgba(255,255,255,' + (flash * 0.6).toFixed(3) + ')'; ctx.fill();
    ctx.restore();
  }
}

// --- nut crate (bonus pickup): woven twig basket brimming with nuts and a red bow
function drawNutCrate(ctx, w, h, b, lw, hp, flash) {
  const yr = -h / 2 + h * 0.36;                 // basket rim
  const tw = w, bw = w * 0.82, rim = Math.max(h * 0.09, 0.03);
  const basket = () => {
    ctx.moveTo(-tw / 2, yr);
    ctx.lineTo(tw / 2, yr);
    ctx.lineTo(bw / 2, h / 2 - h * 0.08);
    ctx.quadraticCurveTo(bw / 2, h / 2, bw / 2 - h * 0.08, h / 2);
    ctx.lineTo(-bw / 2 + h * 0.08, h / 2);
    ctx.quadraticCurveTo(-bw / 2, h / 2, -bw / 2, h / 2 - h * 0.08);
    ctx.closePath();
  };
  // sparkles behind (reward glow)
  ctx.fillStyle = cgrad(ctx, 'crateglow' + w + 'x' + h, () => {
    const g = ctx.createRadialGradient(0, yr - h * 0.1, 0, 0, yr - h * 0.1, Math.max(w, h) * 0.75);
    g.addColorStop(0, 'rgba(255,240,150,0.55)'); g.addColorStop(1, 'rgba(255,220,100,0)');
    return g;
  });
  ctx.beginPath(); ctx.arc(0, yr - h * 0.1, Math.max(w, h) * 0.75, 0, TAU); ctx.fill();
  // nut heap
  const s = Math.min(h * 0.24, w * 0.19);
  drawMiniNut(ctx, 'pinenut', w * 0.17, yr - h * 0.3, s * 0.62, -1.1, lw * 0.8);
  drawMiniNut(ctx, 'walnut', -w * 0.05, yr - h * 0.17, s * 1.0, 0.2, lw * 0.8);
  drawMiniNut(ctx, 'acorn', -w * 0.3, yr - h * 0.08, s * 0.85, -0.4, lw * 0.8);
  drawMiniNut(ctx, 'acorn', w * 0.29, yr - h * 0.08, s * 0.85, 0.45, lw * 0.8);
  drawMiniNut(ctx, 'peanut', w * 0.06, yr - h * 0.01, s * 0.66, -0.15, lw * 0.8);
  // basket body with weave
  ctx.beginPath(); basket();
  ctx.fillStyle = '#5a3616'; ctx.fill();
  ctx.save(); ctx.clip();
  const rows = Math.max(3, Math.round((h / 2 - yr) / Math.max(h * 0.12, 0.05)));
  const rh = (h / 2 - yr) / rows, cols = Math.max(4, Math.round(w / Math.max(rh * 1.6, 0.06)));
  const cw = w / cols;
  // woven bands (one path), then the brick-offset ribs and highlights (one stroke each)
  ctx.beginPath();
  for (let r = 0; r < rows; r++) ctx.rect(-w / 2, yr + r * rh + rh * 0.08, w, rh * 0.84);
  ctx.fillStyle = cgrad(ctx, 'wicker' + w + 'x' + h, () => {
    const g = ctx.createLinearGradient(-w / 2, yr, w * 0.3, h / 2);
    g.addColorStop(0, '#f2c888'); g.addColorStop(0.5, '#cf9552'); g.addColorStop(1, '#8e5a26');
    return g;
  });
  ctx.fill();
  ctx.beginPath();
  for (let r = 0; r < rows; r++) {
    const y0 = yr + r * rh + rh * 0.12, y1 = yr + (r + 1) * rh - rh * 0.12, off = (r & 1) ? cw / 2 : 0;
    for (let c = 0; c <= cols; c++) { const xx = -w / 2 + c * cw + off; ctx.moveTo(xx, y0); ctx.quadraticCurveTo(xx + cw * 0.1, (y0 + y1) / 2, xx, y1); }
  }
  ctx.lineWidth = Math.max(lw * 0.9, cw * 0.12); ctx.strokeStyle = 'rgba(80,42,12,0.75)'; ctx.stroke();
  ctx.beginPath();
  for (let r = 0; r < rows; r++) { const yy = yr + r * rh + rh * 0.3; ctx.moveTo(-w / 2, yy); ctx.lineTo(w / 2, yy); }
  ctx.lineWidth = rh * 0.14; ctx.strokeStyle = 'rgba(255,232,190,0.4)'; ctx.stroke();
  ctx.restore();
  ctx.beginPath(); basket();
  ctx.lineWidth = lw; ctx.strokeStyle = '#3e220a'; ctx.stroke();
  // twisted rim
  ctx.beginPath(); roundRectPath(ctx, -tw / 2 - rim * 0.3, yr - rim * 0.6, tw + rim * 0.6, rim * 1.2, rim * 0.6);
  ctx.fillStyle = '#b07838'; ctx.fill(); ctx.lineWidth = lw * 0.9; ctx.strokeStyle = '#3e220a'; ctx.stroke();
  ctx.beginPath();
  for (let xx = -tw / 2 + rim * 0.4; xx < tw / 2; xx += rim * 0.9) { ctx.moveTo(xx, yr + rim * 0.5); ctx.lineTo(xx + rim * 0.5, yr - rim * 0.5); }
  ctx.strokeStyle = 'rgba(255,225,170,0.6)'; ctx.lineWidth = lw * 0.6; ctx.stroke();
  // red ribbon + bow
  const rw = w * 0.13;
  ctx.beginPath(); ctx.rect(-rw / 2, yr, rw, h / 2 - yr - lw * 0.3);
  ctx.fillStyle = '#e02a36'; ctx.fill(); ctx.lineWidth = lw * 0.7; ctx.strokeStyle = '#5a0610'; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-rw * 0.2, yr + 0.01); ctx.lineTo(-rw * 0.2, h / 2 - 0.02);
  ctx.strokeStyle = 'rgba(255,160,160,0.7)'; ctx.lineWidth = rw * 0.18; ctx.stroke();
  const bs = Math.min(w, h) * 0.2;
  ctx.save(); ctx.translate(0, yr + rim * 0.1);
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.bezierCurveTo(-bs * 0.5, -bs * 0.9, -bs * 1.35, -bs * 0.5, -bs * 1.1, bs * 0.1); ctx.bezierCurveTo(-bs * 0.9, bs * 0.45, -bs * 0.35, bs * 0.25, 0, 0);
  ctx.moveTo(0, 0); ctx.bezierCurveTo(bs * 0.5, -bs * 0.9, bs * 1.35, -bs * 0.5, bs * 1.1, bs * 0.1); ctx.bezierCurveTo(bs * 0.9, bs * 0.45, bs * 0.35, bs * 0.25, 0, 0);
  ctx.moveTo(-bs * 0.1, bs * 0.1); ctx.lineTo(-bs * 0.55, bs * 0.95); ctx.lineTo(-bs * 0.3, bs * 0.8); ctx.lineTo(-bs * 0.2, bs * 1.0); ctx.lineTo(0, bs * 0.15);
  ctx.moveTo(bs * 0.1, bs * 0.1); ctx.lineTo(bs * 0.5, bs * 0.98); ctx.lineTo(bs * 0.28, bs * 0.82); ctx.lineTo(bs * 0.18, bs * 1.0); ctx.lineTo(0, bs * 0.15);
  ctx.fillStyle = '#ea3440'; ctx.fill(); ctx.lineWidth = lw * 0.8; ctx.strokeStyle = '#5a0610'; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(0, bs * 0.02, bs * 0.24, bs * 0.2, 0, 0, TAU); ctx.fillStyle = '#c41a28'; ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-bs * 0.85, -bs * 0.25); ctx.quadraticCurveTo(-bs * 0.6, -bs * 0.55, -bs * 0.3, -bs * 0.4);
  ctx.moveTo(bs * 0.85, -bs * 0.25); ctx.quadraticCurveTo(bs * 0.6, -bs * 0.55, bs * 0.3, -bs * 0.4);
  ctx.strokeStyle = 'rgba(255,200,200,0.8)'; ctx.lineWidth = bs * 0.1; ctx.lineCap = 'round'; ctx.stroke();
  ctx.restore();
  // twinkles
  ctx.beginPath();
  starPath(ctx, -w * 0.4, yr - h * 0.28, h * 0.08, h * 0.02, 4, 0);
  starPath(ctx, w * 0.38, yr - h * 0.32, h * 0.06, h * 0.015, 4, 0.3);
  ctx.fillStyle = '#fffbd0'; ctx.fill();
  if (hp < 0.7) {
    const lvl = hp < 0.35 ? 2 : 1, cw = clamp(h * 0.035, 0.012, 0.035);
    const C = blockDetail('crc' + w + 'x' + h + 's' + b.seed + 'l' + lvl, () => genCracks(rng((b.seed | 0) * 31 + 7), bw, (h / 2 - yr), false, lvl, cw * 1.3));
    ctx.save(); ctx.translate(0, (yr + h / 2) / 2);
    drawCracks(ctx, C, cw, MAT.crate);
    ctx.restore();
  }
  if (flash > 0) {
    ctx.beginPath(); basket(); ctx.ellipse(0, yr - h * 0.06, w * 0.42, h * 0.22, 0, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,' + (flash * 0.6).toFixed(3) + ')'; ctx.fill();
  }
}

// --- heavy log
function logDetail(L, S, seed) {
  const R = rng(seed * 29 + 11);
  const grooves = [];
  const n = clamp(Math.round(S / 0.06), 5, 12);
  for (let i = 0; i < n; i++) {
    const yy = -S / 2 + S * (i + 0.3 + R() * 0.4) / n;
    const xs = -L / 2 + S * 0.25 + L * R() * 0.25, xe = L / 2 - S * 0.25 - L * R() * 0.2;
    grooves.push([xs, yy, xe, S * (0.02 + R() * 0.03), R() * TAU]);
  }
  const knot = [(R() - 0.5) * L * 0.5, (R() - 0.5) * S * 0.3, Math.min(S * 0.14, 0.08)];
  const deco = R() < 0.5 ? 'moss' : 'shroom';
  const dx = (R() - 0.5) * L * 0.5;
  const moss = [];
  for (let i = 0; i < 7; i++) moss.push([dx + (R() - 0.5) * S * 0.5, -S / 2 + R() * S * 0.08, S * (0.04 + R() * 0.04)]);
  return { grooves, knot, deco, dx, moss };
}
function logBodyPath(ctx, L, S, ex) {
  ctx.moveTo(-L / 2 + ex, -S / 2);
  ctx.lineTo(L / 2 - ex, -S / 2);
  ctx.ellipse(L / 2 - ex, 0, ex, S / 2, 0, -PI / 2, PI / 2);
  ctx.lineTo(-L / 2 + ex, S / 2);
  ctx.ellipse(-L / 2 + ex, 0, ex, S / 2, 0, PI / 2, PI * 1.5);
  ctx.closePath();
}
function endGrain(ctx, cx, cy, rx, ry, lw, key) {
  ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU);
  ctx.fillStyle = cgrad(ctx, key, () => {
    const g = ctx.createRadialGradient(cx - rx * 0.3, cy - ry * 0.3, 0, cx, cy, ry);
    g.addColorStop(0, '#fbdca4'); g.addColorStop(0.65, '#e8b272'); g.addColorStop(1, '#c48646');
    return g;
  });
  ctx.fill();
  ctx.lineWidth = lw * 0.8; ctx.strokeStyle = '#4a2a10'; ctx.stroke();
  ctx.beginPath();
  for (const k of [0.3, 0.55, 0.8]) { ctx.moveTo(cx + rx * k, cy); ctx.ellipse(cx, cy, rx * k, ry * k, 0, 0, TAU); }
  ctx.moveTo(cx, cy - ry * 0.1); ctx.lineTo(cx + rx * 0.2, cy - ry * 0.75);
  ctx.strokeStyle = 'rgba(150,86,36,0.6)'; ctx.lineWidth = lw * 0.5; ctx.stroke();
}
function drawHeavyLog(ctx, w, h, b, lw, hp, flash) {
  const S = Math.min(w, h), L = Math.max(w, h);
  const vert = h > w;
  if (vert) ctx.rotate(PI / 2);
  const ex = S * 0.2;
  const D = blockDetail('lg' + L + 'x' + S + 's' + b.seed, () => logDetail(L, S, b.seed | 0));
  ctx.beginPath(); logBodyPath(ctx, L, S, ex);
  ctx.fillStyle = cgrad(ctx, 'logbody' + S, () => {
    const g = ctx.createLinearGradient(0, -S / 2, 0, S / 2);
    g.addColorStop(0, '#6e4424'); g.addColorStop(0.2, '#b8834e'); g.addColorStop(0.5, '#8c5a30'); g.addColorStop(0.85, '#5e3a1c'); g.addColorStop(1, '#442812');
    return g;
  });
  ctx.fill();
  // bark grooves
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const g of D.grooves) {
    const xs = g[0], yy = g[1], xe = g[2], amp = g[3], ph = g[4];
    const n = Math.max(2, Math.round((xe - xs) / 0.25));
    ctx.moveTo(xs, yy);
    for (let i = 1; i <= n; i++) ctx.quadraticCurveTo(xs + (xe - xs) * (i - 0.5) / n, yy + Math.sin(ph + i * 2.3) * amp, xs + (xe - xs) * i / n, yy);
  }
  ctx.strokeStyle = 'rgba(40,20,6,0.6)'; ctx.lineWidth = clamp(S * 0.035, 0.012, 0.03); ctx.stroke();
  ctx.save(); ctx.translate(0, clamp(S * 0.025, 0.008, 0.02));
  ctx.strokeStyle = 'rgba(255,215,160,0.28)'; ctx.lineWidth = clamp(S * 0.018, 0.006, 0.016); ctx.stroke();
  ctx.restore();
  const k = D.knot;
  ctx.beginPath(); ctx.ellipse(k[0], k[1], k[2] * 1.6, k[2], 0, 0, TAU);
  ctx.fillStyle = '#6a4020'; ctx.fill(); ctx.lineWidth = lw * 0.7; ctx.strokeStyle = 'rgba(40,20,6,0.8)'; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(k[0], k[1], k[2] * 0.7, k[2] * 0.42, 0, 0, TAU); ctx.fillStyle = '#c99660'; ctx.fill();
  ctx.beginPath(); logBodyPath(ctx, L, S, ex);
  ctx.lineWidth = lw; ctx.strokeStyle = '#2e1808'; ctx.stroke();
  // end-grain faces at both ends
  endGrain(ctx, -L / 2 + ex, 0, ex * 0.95, S / 2 * 0.94, lw, 'lgend' + S + 'a');
  endGrain(ctx, L / 2 - ex, 0, ex * 0.95, S / 2 * 0.94, lw, 'lgend' + S + 'b');
  // moss or a tiny mushroom pair on top
  if (D.deco === 'moss') {
    ctx.beginPath(); dotsPath(ctx, D.moss); ctx.fillStyle = '#5e9a2e'; ctx.fill();
    ctx.beginPath(); dotsPath(ctx, D.moss.map(m => [m[0] - m[2] * 0.25, m[1] - m[2] * 0.3, m[2] * 0.5])); ctx.fillStyle = '#a4d45e'; ctx.fill();
  } else {
    const ms = clamp(S * 0.22, 0.06, 0.13);
    for (const [ox, sc] of [[0, 1], [ms * 1.1, 0.7]]) {
      const mx = D.dx + ox, my = -S / 2 + 0.01, m = ms * sc;
      ctx.beginPath(); ctx.rect(mx - m * 0.18, my - m * 0.75, m * 0.36, m * 0.75);
      ctx.fillStyle = '#f4e6cc'; ctx.fill(); ctx.lineWidth = lw * 0.6; ctx.strokeStyle = '#5a3e22'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(mx - m * 0.6, my - m * 0.7); ctx.quadraticCurveTo(mx, my - m * 1.55, mx + m * 0.6, my - m * 0.7); ctx.closePath();
      ctx.fillStyle = '#e03a2e'; ctx.fill(); ctx.strokeStyle = '#4a0a08'; ctx.stroke();
      ctx.beginPath(); ctx.arc(mx - m * 0.18, my - m * 0.98, m * 0.1, 0, TAU); ctx.arc(mx + m * 0.2, my - m * 0.9, m * 0.07, 0, TAU);
      ctx.fillStyle = '#fff6ec'; ctx.fill();
    }
  }
  if (hp < 0.7) {
    const lvl = hp < 0.35 ? 2 : 1, cw = clamp(S * 0.045, 0.014, 0.045);
    const C = blockDetail('lgc' + L + 'x' + S + 's' + b.seed + 'l' + lvl, () => genCracks(rng((b.seed | 0) * 31 + 7), L - ex * 2.4, S, false, lvl, cw * 1.3));
    drawCracks(ctx, C, cw, MAT.log);
  }
  if (flash > 0) { ctx.beginPath(); logBodyPath(ctx, L, S, ex); ctx.fillStyle = 'rgba(255,255,255,' + (flash * 0.65).toFixed(3) + ')'; ctx.fill(); }
  if (vert) ctx.rotate(-PI / 2);
}
function drawLogSlice(ctx, r, b, lw, hp, flash) {
  const D = blockDetail('lsl' + r + 's' + b.seed, () => {
    const R = rng((b.seed | 0) * 5 + 17);
    const ticks = [];
    for (let i = 0; i < 26; i++) ticks.push(i * TAU / 26 + R() * 0.15);
    const fr = r * 0.8, rings = [];
    const nr = clamp(Math.round(r / 0.06), 4, 10), ox = (R() - 0.5) * fr * 0.18, oy = (R() - 0.5) * fr * 0.18;
    for (let i = 1; i <= nr; i++) {
      const rr = fr * i / (nr + 1), pts = [];
      for (let j = 0; j <= 16; j++) { const a = j * TAU / 16, wob = 1 + Math.sin(a * 3 + i * 1.7 + (b.seed | 0)) * 0.04; pts.push([ox * (1 - i / (nr + 1)) + Math.cos(a) * rr * wob, oy * (1 - i / (nr + 1)) + Math.sin(a) * rr * wob]); }
      rings.push(pts);
    }
    const checks = [R() * TAU, R() * TAU];
    const ma = -PI / 2 + (R() - 0.5) * 1.2, moss = [];
    for (let i = 0; i < 6; i++) moss.push([Math.cos(ma) * r * 0.92 + (R() - 0.5) * r * 0.2, Math.sin(ma) * r * 0.92 + (R() - 0.5) * r * 0.12, r * (0.05 + R() * 0.05)]);
    return { ticks, rings, ox, oy, checks, moss };
  });
  ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU);
  ctx.fillStyle = '#5e3a1e'; ctx.fill();
  ctx.beginPath();
  for (const a of D.ticks) { ctx.moveTo(Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8); ctx.lineTo(Math.cos(a + 0.05) * r * 0.97, Math.sin(a + 0.05) * r * 0.97); }
  ctx.strokeStyle = 'rgba(30,14,4,0.65)'; ctx.lineWidth = r * 0.05; ctx.stroke();
  const fr = r * 0.8;
  ctx.beginPath(); ctx.arc(0, 0, fr, 0, TAU);
  ctx.fillStyle = cgrad(ctx, 'logslice' + r, () => {
    const g = ctx.createRadialGradient(-fr * 0.3, -fr * 0.3, fr * 0.05, 0, 0, fr);
    g.addColorStop(0, '#fde2ae'); g.addColorStop(0.6, '#ecb878'); g.addColorStop(1, '#c78848');
    return g;
  });
  ctx.fill();
  ctx.lineWidth = lw * 0.8; ctx.strokeStyle = 'rgba(80,40,12,0.9)'; ctx.stroke();
  ctx.beginPath(); polyPaths(ctx, D.rings, 0, 0);
  ctx.strokeStyle = 'rgba(150,86,36,0.55)'; ctx.lineWidth = clamp(r * 0.022, 0.007, 0.02); ctx.stroke();
  ctx.beginPath(); ctx.arc(D.ox, D.oy, fr * 0.05, 0, TAU); ctx.fillStyle = 'rgba(120,60,20,0.8)'; ctx.fill();
  ctx.beginPath();
  for (const a of D.checks) { ctx.moveTo(D.ox + Math.cos(a) * fr * 0.1, D.oy + Math.sin(a) * fr * 0.1); ctx.lineTo(Math.cos(a + 0.05) * fr * 0.55, Math.sin(a + 0.05) * fr * 0.55); ctx.lineTo(Math.cos(a) * fr * 0.96, Math.sin(a) * fr * 0.96); }
  ctx.strokeStyle = 'rgba(90,45,15,0.75)'; ctx.lineWidth = clamp(r * 0.03, 0.008, 0.025); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, fr * 0.9, PI * 1.05, PI * 1.45);
  ctx.strokeStyle = 'rgba(255,245,220,0.5)'; ctx.lineWidth = fr * 0.05; ctx.lineCap = 'round'; ctx.stroke();
  drawMoss(ctx, D.moss);
  if (hp < 0.7) {
    const lvl = hp < 0.35 ? 2 : 1, cw = clamp(r * 0.08, 0.014, 0.045);
    const C = blockDetail('lsc' + r + 's' + b.seed + 'l' + lvl, () => genCracks(rng((b.seed | 0) * 31 + 7), r, r, true, lvl, cw * 1.3));
    drawCracks(ctx, C, cw, MAT.log);
  }
  ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU);
  if (flash > 0) { ctx.fillStyle = 'rgba(255,255,255,' + (flash * 0.65).toFixed(3) + ')'; ctx.fill(); }
  ctx.lineWidth = lw; ctx.strokeStyle = '#2a1406'; ctx.stroke();
}

// --- hive: honeycomb beehive block (explosive)
function hiveDetail(w, h, seed, isCircle) {
  const R = rng(seed * 17 + 9);
  const S = isCircle ? w * 2 : Math.min(w, h);
  const hr = clamp(S * 0.13, 0.045, 0.1);
  const honey = [];
  const hw = isCircle ? w : w / 2, hh = isCircle ? w : h / 2;
  const dx = hr * Math.sqrt(3), dy = hr * 1.5;
  const cells = [];
  for (let row = -Math.ceil(hh / dy) - 1; row <= Math.ceil(hh / dy) + 1; row++) {
    for (let col = -Math.ceil(hw / dx) - 1; col <= Math.ceil(hw / dx) + 1; col++) {
      const cx = col * dx + (row & 1 ? dx / 2 : 0), cy = row * dy;
      if (Math.abs(cx) > hw + hr * 0.9 || Math.abs(cy) > hh + hr * 0.9) continue;
      cells.push([cx, cy]);
      if (R() < 0.2 && Math.abs(cx) < hw - hr && Math.abs(cy) < hh - hr) honey.push([cx, cy]);
    }
  }
  const bees = [];
  const nb = S > 0.5 ? 2 : 1;
  for (let i = 0; i < nb; i++) bees.push([(R() - 0.5) * hw * 1.1, -hh * 0.35 + (R() - 0.5) * hh * 0.6, R() < 0.5 ? -1 : 1, (R() - 0.5) * 0.6]);
  // honeycomb walls as zigzag rows + vertical segments (each shared edge stroked once)
  const zig = [], vert = [];
  const r0 = Math.floor(-(hh + hr) / dy), r1 = Math.ceil((hh + hr) / dy) + 1;
  const c0 = Math.floor(-(hw + dx) / dx) - 1, c1 = Math.ceil((hw + dx) / dx) + 1;
  for (let row = r0; row <= r1; row++) {
    const cy = row * dy, off = (row & 1) ? dx / 2 : 0, line = [];
    for (let col = c0; col <= c1; col++) {
      const cx = col * dx + off;
      line.push(cx - dx / 2, cy - hr / 2, cx, cy - hr);
      if (row < r1 && Math.abs(cx - dx / 2) <= hw + dx && Math.abs(cy) <= hh + hr) vert.push(cx - dx / 2, cy - hr / 2, cy + hr / 2);
    }
    zig.push(line);
  }
  const drips = [];
  const nd = isCircle ? 1 : clamp(Math.round(w / 0.5), 1, 3);
  for (let i = 0; i < nd; i++) drips.push([(isCircle ? 0.2 * w : -w / 2 + w * (i + 0.3 + R() * 0.4) / nd), clamp(S * 0.22, 0.06, 0.16) * (0.7 + R() * 0.5), clamp(S * 0.07, 0.025, 0.05)]);
  return { hr, cells, honey, bees, drips, zig, vert };
}
function hexPath(ctx, cx, cy, r) {
  for (let i = 0; i < 6; i++) {
    const a = PI / 6 + i * PI / 3, px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
    if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  }
  ctx.closePath();
}
function drawBee(ctx, x, y, s, dir, rot, lw) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s * dir, s);
  const l = lw / s;
  ctx.lineJoin = 'round';
  // wings
  ctx.beginPath(); ctx.ellipse(-0.15, -0.55, 0.28, 0.4, -0.5, 0, TAU); ctx.ellipse(0.2, -0.55, 0.26, 0.36, 0.4, 0, TAU);
  ctx.fillStyle = 'rgba(235,248,255,0.9)'; ctx.fill(); ctx.lineWidth = l * 0.7; ctx.strokeStyle = '#3a3a4a'; ctx.stroke();
  // body
  ctx.beginPath(); ctx.ellipse(0, 0, 0.62, 0.45, 0, 0, TAU);
  ctx.fillStyle = '#ffd23a'; ctx.fill();
  ctx.lineWidth = l; ctx.strokeStyle = '#2a2230'; ctx.stroke();
  ctx.beginPath();
  for (const x0 of [-0.28, 0.06]) {
    const x1 = x0 + 0.18, y0 = 0.45 * Math.sqrt(1 - (x0 / 0.62) * (x0 / 0.62)), y1 = 0.45 * Math.sqrt(1 - (x1 / 0.62) * (x1 / 0.62));
    ctx.moveTo(x0, -y0); ctx.lineTo(x1, -y1); ctx.lineTo(x1, y1); ctx.lineTo(x0, y0); ctx.closePath();
  }
  ctx.fillStyle = '#2a2230'; ctx.fill();
  // stinger + eye + angry brow
  ctx.beginPath(); ctx.moveTo(-0.6, -0.08); ctx.lineTo(-0.85, 0.02); ctx.lineTo(-0.6, 0.1); ctx.fillStyle = '#2a2230'; ctx.fill();
  ctx.beginPath(); ctx.arc(0.36, -0.06, 0.1, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.moveTo(0.22, -0.26); ctx.lineTo(0.48, -0.16); ctx.lineWidth = l * 1.1; ctx.lineCap = 'round'; ctx.stroke();
  ctx.restore();
}
function drawHoneyDrips(ctx, drips, yEdge, lw) {
  ctx.beginPath();
  for (const d of drips) {
    const x = d[0], len = d[1], r = d[2];
    ctx.moveTo(x - r * 1.6, yEdge - lw);
    ctx.quadraticCurveTo(x - r * 0.8, yEdge + len * 0.2, x - r, yEdge + len - r);
    ctx.arc(x, yEdge + len - r, r, PI, 0, true);
    ctx.quadraticCurveTo(x + r * 0.8, yEdge + len * 0.2, x + r * 1.6, yEdge - lw);
    ctx.closePath();
  }
  ctx.fillStyle = '#f0a012'; ctx.fill();
  ctx.lineWidth = lw * 0.8; ctx.strokeStyle = '#7a4204'; ctx.stroke();
  ctx.beginPath();
  for (const d of drips) { ctx.moveTo(d[0] - d[2] * 0.3 + d[2] * 0.3, yEdge + d[1] - d[2] * 1.3); ctx.arc(d[0] - d[2] * 0.3, yEdge + d[1] - d[2] * 1.3, d[2] * 0.3, 0, TAU); }
  ctx.fillStyle = 'rgba(255,245,200,0.9)'; ctx.fill();
}
function drawHiveBox(ctx, w, h, b, lw) {
  const S = Math.min(w, h);
  const cr = Math.min(S * 0.14, 0.07);
  const D = blockDetail('hv' + w + 'x' + h + 's' + b.seed, () => hiveDetail(w, h, b.seed | 0, false));
  drawHoneyDrips(ctx, D.drips, h / 2, lw);
  ctx.beginPath(); roundRectPath(ctx, -w / 2, -h / 2, w, h, cr);
  ctx.fillStyle = cgrad(ctx, 'hive' + w + 'x' + h, () => {
    const g = ctx.createLinearGradient(-w / 2, -h / 2, w * 0.25, h / 2);
    g.addColorStop(0, '#ffe07a'); g.addColorStop(0.45, '#f4b62c'); g.addColorStop(1, '#c9800e');
    return g;
  });
  ctx.fill();
  ctx.save(); ctx.clip();
  // honey-filled cells
  const hr = D.hr;
  ctx.beginPath();
  for (const c of D.honey) hexPath(ctx, c[0], c[1], hr * 0.86);
  ctx.fillStyle = 'rgba(214,122,8,0.6)'; ctx.fill();
  // honeycomb walls
  ctx.beginPath();
  for (const L of D.zig) { ctx.moveTo(L[0], L[1]); for (let i = 2; i < L.length; i += 2) ctx.lineTo(L[i], L[i + 1]); }
  const V = D.vert;
  for (let i = 0; i < V.length; i += 3) { ctx.moveTo(V[i], V[i + 1]); ctx.lineTo(V[i], V[i + 2]); }
  ctx.strokeStyle = 'rgba(150,84,6,0.6)'; ctx.lineWidth = clamp(hr * 0.2, 0.008, 0.02); ctx.stroke();
  // danger stripes (bee-striped bands) top & bottom
  const bh = Math.min(h * 0.14, 0.12);
  const sw = bh * 1.1;
  ctx.beginPath();
  for (let xx = -w / 2 - bh * 2; xx < w / 2 + bh; xx += sw * 2) {
    for (const y0 of [-h / 2, h / 2 - bh]) { ctx.moveTo(xx, y0 + bh); ctx.lineTo(xx + bh, y0); ctx.lineTo(xx + bh + sw, y0); ctx.lineTo(xx + sw, y0 + bh); ctx.closePath(); }
  }
  ctx.fillStyle = '#2a2230'; ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(-w / 2, -h / 2 + bh, w, bh * 0.2); ctx.fillRect(-w / 2, h / 2 - bh - bh * 0.2, w, bh * 0.2);
  ctx.restore();
  // entrance hole
  const ex = 0, ey = h / 2 - bh - hr * 1.1;
  ctx.beginPath(); ctx.ellipse(ex, ey, hr * 1.1, hr * 0.7, 0, 0, TAU);
  ctx.fillStyle = '#3a1e04'; ctx.fill();
  ctx.lineWidth = lw * 0.8; ctx.strokeStyle = '#7a4204'; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(ex, ey + hr * 0.1, hr * 0.95, hr * 0.55, 0, PI * 1.1, PI * 1.9);
  ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = hr * 0.25; ctx.stroke();
  // bevel
  const bv = Math.min(S * 0.08, 0.04), br = Math.max(cr - bv / 2, 0.001);
  ctx.lineWidth = bv; ctx.lineCap = 'butt';
  ctx.beginPath(); bevelTL(ctx, w, h, bv / 2, br); ctx.strokeStyle = 'rgba(255,248,200,0.45)'; ctx.stroke();
  ctx.beginPath(); bevelBR(ctx, w, h, bv / 2, br); ctx.strokeStyle = 'rgba(120,60,0,0.3)'; ctx.stroke();
  // tiny bees
  const bs = clamp(S * 0.11, 0.035, 0.075);
  for (const bz of D.bees) drawBee(ctx, bz[0], bz[1], bs, bz[2], bz[3], lw * 0.6);
  return cr;
}

// --- mushroom (bouncy): red cap with white spots over a cream stem
function mushDetail(w, h, seed, isCircle) {
  const R = rng(seed * 23 + 3);
  const spots = [];
  const n = isCircle ? 5 : clamp(Math.round(w / 0.25) + 2, 4, 10);
  for (let i = 0; i < n; i++) {
    if (isCircle) { const a = R() * TAU, r = Math.sqrt(R()) * w * 0.72; spots.push([Math.cos(a) * r, Math.sin(a) * r * 0.9, w * (0.1 + R() * 0.1)]); }
    else spots.push([(i + 0.5) / n - 0.5 + (R() - 0.5) * 0.08, 0.15 + R() * 0.65, 0.06 + R() * 0.07]);
  }
  const dents = [];
  for (let i = 0; i < 6; i++) dents.push([(R() - 0.5) * 0.7, 0.2 + R() * 0.6, 0.6 + R() * 0.6, (R() - 0.5) * 0.8]);
  return { spots, dents };
}
function mushCapPath(ctx, w, h) {
  const top = -h / 2, cb = -h / 2 + h * 0.6;
  ctx.moveTo(-w / 2, cb);
  ctx.bezierCurveTo(-w / 2, top + h * 0.05, -w * 0.3, top, 0, top);
  ctx.bezierCurveTo(w * 0.3, top, w / 2, top + h * 0.05, w / 2, cb);
  ctx.quadraticCurveTo(w * 0.35, cb + h * 0.08, 0, cb + h * 0.08);
  ctx.quadraticCurveTo(-w * 0.35, cb + h * 0.08, -w / 2, cb);
  ctx.closePath();
}
function mushStemPath(ctx, w, h) {
  const cb = -h / 2 + h * 0.6, bot = h / 2;
  const sw = Math.min(w * 0.42, h * 0.7) / 2;
  ctx.moveTo(-sw, cb);
  ctx.bezierCurveTo(-sw * 0.9, cb + (bot - cb) * 0.5, -sw * 1.25, bot - (bot - cb) * 0.2, -sw * 1.2, bot);
  ctx.lineTo(sw * 1.2, bot);
  ctx.bezierCurveTo(sw * 1.25, bot - (bot - cb) * 0.2, sw * 0.9, cb + (bot - cb) * 0.5, sw, cb);
  ctx.closePath();
}
function drawMushroomBox(ctx, w, h, b, lw, hp, flash) {
  const D = blockDetail('mu' + w + 'x' + h + 's' + b.seed, () => mushDetail(w, h, b.seed | 0, false));
  if (flash > 0) { ctx.translate(0, h / 2); ctx.scale(1 + 0.12 * flash, 1 - 0.18 * flash); ctx.translate(0, -h / 2); }
  // stem
  ctx.beginPath(); mushStemPath(ctx, w, h);
  ctx.fillStyle = cgrad(ctx, 'mustem' + w + 'x' + h, () => {
    const g = ctx.createLinearGradient(-w * 0.25, 0, w * 0.25, 0);
    g.addColorStop(0, '#fff8ea'); g.addColorStop(0.6, '#f1e0c2'); g.addColorStop(1, '#cdb48e');
    return g;
  });
  ctx.fill();
  ctx.lineWidth = lw; ctx.strokeStyle = '#5a3e22'; ctx.stroke();
  // gills under the cap
  const cb = -h / 2 + h * 0.6;
  ctx.beginPath(); ctx.ellipse(0, cb + h * 0.025, w * 0.44, h * 0.07, 0, 0, TAU);
  ctx.fillStyle = '#f4cdb0'; ctx.fill();
  ctx.beginPath();
  for (let i = -5; i <= 5; i++) { ctx.moveTo(i * w * 0.075, cb + h * 0.07); ctx.lineTo(i * w * 0.02, cb - h * 0.01); }
  ctx.strokeStyle = 'rgba(160,90,60,0.45)'; ctx.lineWidth = lw * 0.5; ctx.stroke();
  // cap
  ctx.beginPath(); mushCapPath(ctx, w, h);
  ctx.fillStyle = cgrad(ctx, 'mucap' + w + 'x' + h, () => {
    const g = ctx.createRadialGradient(-w * 0.2, -h * 0.38, Math.min(w, h) * 0.02, 0, -h * 0.1, Math.max(w, h * 0.8) * 0.75);
    g.addColorStop(0, '#ff8a6a'); g.addColorStop(0.45, '#e2382c'); g.addColorStop(1, '#9e1a14');
    return g;
  });
  ctx.fill();
  ctx.save(); ctx.clip();
  const capH = h * 0.6, top = -h / 2;
  ctx.beginPath();
  for (const s of D.spots) {
    const sx = s[0] * w * 0.92, sy = top + s[1] * capH * 0.9, rr = s[2] * Math.min(w, capH * 1.6);
    const sq = 1 - Math.abs(s[0]) * 0.8;
    ctx.moveTo(sx + rr * sq, sy); ctx.ellipse(sx, sy, rr * sq, rr * 0.8, 0, 0, TAU);
  }
  ctx.fillStyle = '#fff6ec'; ctx.fill();
  ctx.lineWidth = lw * 0.5; ctx.strokeStyle = 'rgba(160,40,30,0.5)'; ctx.stroke();
  // dents
  if (hp < 0.7) {
    const nd = hp < 0.35 ? 5 : 2;
    ctx.beginPath();
    for (let i = 0; i < nd; i++) {
      const d = D.dents[i], dx = d[0] * w, dy = top + d[1] * capH * 0.85, dr = Math.min(w, capH) * 0.12 * d[2];
      ctx.moveTo(dx - dr, dy); ctx.quadraticCurveTo(dx, dy + dr * 0.8, dx + dr, dy);
    }
    ctx.strokeStyle = 'rgba(90,6,4,0.65)'; ctx.lineWidth = lw * 1.1; ctx.lineCap = 'round'; ctx.stroke();
    ctx.save(); ctx.translate(0, lw * 0.9);
    ctx.strokeStyle = 'rgba(255,160,140,0.55)'; ctx.lineWidth = lw * 0.6; ctx.stroke();
    ctx.restore();
  }
  ctx.beginPath(); ctx.ellipse(-w * 0.2, top + capH * 0.25, w * 0.16, capH * 0.08, -0.35, 0, TAU);
  ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fill();
  ctx.restore();
  ctx.beginPath(); mushCapPath(ctx, w, h);
  if (flash > 0) { ctx.fillStyle = 'rgba(255,255,255,' + (flash * 0.5).toFixed(3) + ')'; ctx.fill(); }
  ctx.lineWidth = lw; ctx.strokeStyle = MAT.mushroom.line; ctx.stroke();
}
function drawPuffball(ctx, r, b, lw, hp, flash) {
  const D = blockDetail('mc' + r + 's' + b.seed, () => mushDetail(r, r, b.seed | 0, true));
  if (flash > 0) ctx.scale(1 + 0.12 * flash, 1 - 0.15 * flash);
  ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU);
  ctx.fillStyle = cgrad(ctx, 'puff' + r, () => {
    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.05, 0, 0, r * 1.05);
    g.addColorStop(0, '#ff8a6a'); g.addColorStop(0.5, '#e2382c'); g.addColorStop(1, '#9e1a14');
    return g;
  });
  ctx.fill();
  ctx.save(); ctx.clip();
  ctx.beginPath(); ctx.ellipse(0, r * 0.95, r * 0.7, r * 0.3, 0, 0, TAU); ctx.fillStyle = '#f4dcc0'; ctx.fill();
  ctx.beginPath();
  for (const s of D.spots) { ctx.moveTo(s[0] + s[2], s[1]); ctx.ellipse(s[0], s[1], s[2], s[2] * 0.85, 0, 0, TAU); }
  ctx.fillStyle = '#fff6ec'; ctx.fill();
  if (hp < 0.7) {
    const nd = hp < 0.35 ? 5 : 2;
    ctx.beginPath();
    for (let i = 0; i < nd; i++) {
      const d = D.dents[i], dx = d[0] * r * 1.2, dy = (d[1] - 0.6) * r * 1.4, dr = r * 0.22 * d[2];
      ctx.moveTo(dx - dr, dy); ctx.quadraticCurveTo(dx, dy + dr * 0.8, dx + dr, dy);
    }
    ctx.strokeStyle = 'rgba(90,6,4,0.65)'; ctx.lineWidth = lw * 1.1; ctx.lineCap = 'round'; ctx.stroke();
  }
  ctx.beginPath(); ctx.ellipse(-r * 0.35, -r * 0.45, r * 0.3, r * 0.14, -0.6, 0, TAU);
  ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fill();
  ctx.restore();
}

// --- circles for wood / stone / hive
function drawWoodLog(ctx, r, b, lw) {
  const D = blockDetail('log' + r + 's' + b.seed, () => {
    const R = rng((b.seed | 0) * 3 + 1);
    const ticks = [];
    for (let i = 0; i < 18; i++) ticks.push(i * TAU / 18 + R() * 0.2);
    const fr = r * 0.82;
    const ox = (R() - 0.5) * fr * 0.2, oy = (R() - 0.5) * fr * 0.2;
    const nr = clamp(Math.round(r / 0.07), 3, 8);
    const rings = [];
    for (let i = 1; i <= nr; i++) {
      const rr = fr * i / (nr + 1), pts = [];
      for (let j = 0; j <= 14; j++) {
        const a = j * TAU / 14, wob = 1 + Math.sin(a * 3 + i * 1.3 + (b.seed | 0)) * 0.035;
        pts.push([ox * (1 - i / (nr + 1)) + Math.cos(a) * rr * wob, oy * (1 - i / (nr + 1)) + Math.sin(a) * rr * wob]);
      }
      rings.push(pts);
    }
    return { ticks, ox, oy, rings, ca: R() * TAU, sprout: (b.seed | 0) % 3 === 0 };
  });
  ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU);
  ctx.fillStyle = '#6e4424'; ctx.fill();
  ctx.beginPath();
  for (const a of D.ticks) { ctx.moveTo(Math.cos(a) * r * 0.84, Math.sin(a) * r * 0.84); ctx.lineTo(Math.cos(a) * r * 0.97, Math.sin(a) * r * 0.97); }
  ctx.strokeStyle = 'rgba(40,20,6,0.6)'; ctx.lineWidth = r * 0.05; ctx.stroke();
  const fr = r * 0.82;
  ctx.beginPath(); ctx.arc(0, 0, fr, 0, TAU);
  ctx.fillStyle = cgrad(ctx, 'logface' + r, () => {
    const g = ctx.createRadialGradient(-fr * 0.3, -fr * 0.3, fr * 0.05, 0, 0, fr);
    g.addColorStop(0, '#fbdca4'); g.addColorStop(0.6, '#eab676'); g.addColorStop(1, '#c98b4c');
    return g;
  });
  ctx.fill();
  ctx.lineWidth = lw * 0.7; ctx.strokeStyle = 'rgba(90,45,15,0.8)'; ctx.stroke();
  ctx.beginPath(); polyPaths(ctx, D.rings, 0, 0);
  ctx.strokeStyle = 'rgba(150,86,36,0.55)'; ctx.lineWidth = clamp(r * 0.025, 0.008, 0.02); ctx.stroke();
  ctx.beginPath(); ctx.arc(D.ox, D.oy, fr * 0.06, 0, TAU); ctx.fillStyle = 'rgba(120,60,20,0.7)'; ctx.fill();
  const ca = D.ca;
  ctx.beginPath(); ctx.moveTo(D.ox + Math.cos(ca) * fr * 0.15, D.oy + Math.sin(ca) * fr * 0.15);
  ctx.lineTo(Math.cos(ca + 0.06) * fr * 0.6, Math.sin(ca + 0.06) * fr * 0.6);
  ctx.lineTo(Math.cos(ca) * fr * 0.95, Math.sin(ca) * fr * 0.95);
  ctx.strokeStyle = 'rgba(90,45,15,0.7)'; ctx.lineWidth = clamp(r * 0.03, 0.008, 0.025); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, fr * 0.9, PI * 1.05, PI * 1.45);
  ctx.strokeStyle = 'rgba(255,245,220,0.5)'; ctx.lineWidth = fr * 0.06; ctx.lineCap = 'round'; ctx.stroke();
}
function lumpPath(ctx, r, lump) {
  const k = lump.length, pts = [];
  for (let i = 0; i < k; i++) { const a = i * TAU / k; pts.push([Math.cos(a) * r * lump[i], Math.sin(a) * r * lump[i]]); }
  const m = (i) => { const a = pts[i % k], b = pts[(i + 1) % k]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
  const s = m(k - 1);
  ctx.moveTo(s[0], s[1]);
  for (let i = 0; i < k; i++) { const e = m(i); ctx.quadraticCurveTo(pts[i][0], pts[i][1], e[0], e[1]); }
  ctx.closePath();
}
function drawPebbleBall(ctx, r, b, lw) {
  const D = blockDetail('pball' + r + 's' + b.seed, () => pebbleDetail(r, r, b.seed | 0, true));
  ctx.beginPath(); lumpPath(ctx, r, D.lump);
  ctx.fillStyle = cgrad(ctx, 'pball' + r, () => {
    const g = ctx.createRadialGradient(-r * 0.38, -r * 0.42, r * 0.05, -r * 0.1, -r * 0.1, r * 1.2);
    g.addColorStop(0, '#e2ebf2'); g.addColorStop(0.35, '#a9bbca'); g.addColorStop(0.8, '#7890a3'); g.addColorStop(1, '#5e7386');
    return g;
  });
  ctx.fill();
  ctx.beginPath(); dotsPath(ctx, D.dark); ctx.fillStyle = 'rgba(60,76,92,0.35)'; ctx.fill();
  ctx.beginPath(); dotsPath(ctx, D.light); ctx.fillStyle = 'rgba(240,246,252,0.5)'; ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, r * 0.8, PI * 1.02, PI * 1.5);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = r * 0.08; ctx.lineCap = 'round'; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, r * 0.82, PI * 0.1, PI * 0.55);
  ctx.strokeStyle = 'rgba(30,44,60,0.18)'; ctx.lineWidth = r * 0.1; ctx.stroke();
  drawMoss(ctx, D.moss);
  return D.lump;
}
function drawHiveBall(ctx, r, b, lw) {
  const D = blockDetail('hvb' + r + 's' + b.seed, () => hiveDetail(r, r, b.seed | 0, true));
  drawHoneyDrips(ctx, D.drips.map(d => [d[0], d[1], d[2]]), r * 0.9, lw);
  ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU);
  ctx.fillStyle = cgrad(ctx, 'hiveball' + r, () => {
    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.05, 0, 0, r * 1.05);
    g.addColorStop(0, '#ffe68a'); g.addColorStop(0.5, '#f2b02a'); g.addColorStop(1, '#b8720a');
    return g;
  });
  ctx.fill();
  // skep coils
  ctx.beginPath();
  for (let i = -3; i <= 3; i++) {
    const yy = i * r * 0.27, hw = Math.sqrt(Math.max(0, r * r - yy * yy)) * 0.98;
    ctx.moveTo(-hw, yy); ctx.quadraticCurveTo(0, yy + r * 0.12, hw, yy);
  }
  ctx.strokeStyle = 'rgba(130,70,4,0.6)'; ctx.lineWidth = clamp(r * 0.04, 0.01, 0.03); ctx.stroke();
  ctx.save(); ctx.translate(0, -clamp(r * 0.03, 0.008, 0.02));
  ctx.strokeStyle = 'rgba(255,240,170,0.5)'; ctx.lineWidth = clamp(r * 0.02, 0.006, 0.015); ctx.stroke();
  ctx.restore();
  ctx.beginPath(); ctx.ellipse(r * 0.12, r * 0.5, r * 0.24, r * 0.15, 0, 0, TAU);
  ctx.fillStyle = '#3a1e04'; ctx.fill(); ctx.lineWidth = lw * 0.8; ctx.strokeStyle = '#7a4204'; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, r * 0.84, PI * 1.08, PI * 1.45);
  ctx.strokeStyle = 'rgba(255,250,210,0.55)'; ctx.lineWidth = r * 0.07; ctx.lineCap = 'round'; ctx.stroke();
  const bs = clamp(r * 0.2, 0.035, 0.075);
  drawBee(ctx, -r * 0.35, -r * 0.2, bs, 1, 0.2, lw * 0.6);
}

export function drawBlock(ctx, b) {
  if (!b) return;
  const req = b.material === 'ice' ? 'leaf' : b.material;   // ice was retired: stale callers get leaf
  const mat = MAT[req] ? req : 'wood';
  const circle = b.shape === 'circle';
  const hp = b.hp01 == null ? 1 : clamp(+b.hp01, 0, 1);
  const flash = clamp(+b.flash || 0, 0, 1);
  const lw = 0.03;
  const M = MAT[mat];
  const seed = b.seed | 0;
  ctx.save();
  ctx.translate(+b.x || 0, +b.y || 0);
  if (b.angle) ctx.rotate(b.angle);
  ctx.lineJoin = 'round';
  if (mat === 'leaf' || mat === 'crate' || mat === 'log') {
    if (circle) {
      const r = Math.max(0.02, +b.r || 0.3);
      if (mat === 'leaf') drawLeafBundle(ctx, r, r, b, lw, true, hp, flash);
      else if (mat === 'log') drawLogSlice(ctx, r, b, lw, hp, flash);
      else drawNutCrate(ctx, r * 1.9, r * 1.6, b, lw, hp, flash);
    } else {
      const w = Math.max(0.02, +b.w || 1), h = Math.max(0.02, +b.h || 1);
      if (mat === 'leaf') drawLeafBundle(ctx, w, h, b, lw, false, hp, flash);
      else if (mat === 'log') drawHeavyLog(ctx, w, h, b, lw, hp, flash);
      else drawNutCrate(ctx, w, h, b, lw, hp, flash);
    }
    ctx.restore();
    return;
  }
  if (mat === 'mushroom') {
    if (circle) {
      const r = Math.max(0.02, +b.r || 0.3);
      drawPuffball(ctx, r, b, lw, hp, flash);
      ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU);
      if (flash > 0) { ctx.fillStyle = 'rgba(255,255,255,' + (flash * 0.5).toFixed(3) + ')'; ctx.fill(); }
      ctx.lineWidth = lw; ctx.strokeStyle = M.line; ctx.stroke();
    } else {
      drawMushroomBox(ctx, Math.max(0.02, +b.w || 1), Math.max(0.02, +b.h || 1), b, lw, hp, flash);
    }
    ctx.restore();
    return;
  }
  if (circle) {
    const r = Math.max(0.02, +b.r || 0.3);
    let lump = null;
    if (mat === 'wood') drawWoodLog(ctx, r, b, lw);
    else if (mat === 'stone') lump = drawPebbleBall(ctx, r, b, lw);
    else drawHiveBall(ctx, r, b, lw);
    if (hp < 0.7) {
      const lvl = hp < 0.35 ? 2 : 1;
      const cw = clamp(r * 0.08, 0.014, 0.045);
      const C = blockDetail('cc' + r + 's' + seed + 'l' + lvl, () => genCracks(rng(seed * 31 + 7), r * (lump ? 0.95 : 1), r, true, lvl, cw * 1.3));
      drawCracks(ctx, C, cw, M);
    }
    ctx.beginPath(); if (lump) lumpPath(ctx, r, lump); else ctx.arc(0, 0, r, 0, TAU);
    if (flash > 0) { ctx.fillStyle = 'rgba(255,255,255,' + (flash * 0.7).toFixed(3) + ')'; ctx.fill(); }
    ctx.lineWidth = lw; ctx.strokeStyle = mat === 'wood' ? '#3a1d08' : M.line; ctx.stroke();
  } else {
    const w = Math.max(0.02, +b.w || 1), h = Math.max(0.02, +b.h || 1);
    let cr;
    if (mat === 'wood') cr = drawBranchBox(ctx, w, h, b, lw);
    else if (mat === 'stone') cr = drawPebbleBox(ctx, w, h, b, lw);
    else cr = drawHiveBox(ctx, w, h, b, lw);
    if (hp < 0.7) {
      const lvl = hp < 0.35 ? 2 : 1;
      const S = Math.min(w, h);
      const cw = clamp(S * 0.04, 0.014, 0.045);
      const C = blockDetail('cb' + w + 'x' + h + 's' + seed + 'l' + lvl, () => genCracks(rng(seed * 31 + 7), w, h, false, lvl, Math.max(cw * 1.2, cr * 0.4)));
      drawCracks(ctx, C, cw, M);
    }
    ctx.beginPath(); roundRectPath(ctx, -w / 2, -h / 2, w, h, cr);
    if (flash > 0) { ctx.fillStyle = 'rgba(255,255,255,' + (flash * 0.7).toFixed(3) + ')'; ctx.fill(); }
    ctx.lineWidth = lw; ctx.strokeStyle = M.line; ctx.stroke();
    if (mat === 'wood') drawBranchSprout(ctx, w, h, b, lw);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------
//  Forest obstacles: trees, fallen trees, stumps, spider webs, dandelions, home trees
//  (render space, metres, y down; origin of each object as documented on the export)
// ---------------------------------------------------------------------
const TREE_P = {
  oak:      { bark: '#7e5634', barkHi: '#b4865a', barkLo: '#4a2e18', line: '#2a180a', leaf: ['#2e6e22', '#4a9632', '#8ccc58'], leafLine: '#1a4210', nut: 'acorn', leafCol: '#5aa83a' },
  maple:    { bark: '#7a685a', barkHi: '#aa988a', barkLo: '#4a3c32', line: '#261c16', leaf: ['#a8301a', '#de5a2a', '#ffad54'], leafLine: '#5a1608', nut: 'acorn', leafCol: '#e8622a' },
  pine:     { bark: '#80482a', barkHi: '#b4744a', barkLo: '#4a2412', line: '#2a1408', leaf: ['#1c5030', '#2e7444', '#62aa66'], leafLine: '#0c3018', nut: 'pinecone', leafCol: '#3a8a4a' },
  chestnut: { bark: '#6e4a30', barkHi: '#9e7656', barkLo: '#40281a', line: '#26160a', leaf: ['#5a8a1c', '#8ab83a', '#d2e67a'], leafLine: '#2e4a0c', nut: 'burr', leafCol: '#8ab83a' },
  // seasons
  blossom:  { bark: '#5e3a3c', barkHi: '#94686a', barkLo: '#3a2224', line: '#2a1214', leaf: ['#e27aa2', '#f7a9c6', '#ffe3ee'], leafLine: '#8a2e54', nut: 'acorn', leafCol: '#f8b4cc' },
  ginkgo:   { bark: '#7a6448', barkHi: '#a8906a', barkLo: '#4a3a28', line: '#2a2014', leaf: ['#d0920e', '#f0c02c', '#ffe680'], leafLine: '#7a5208', nut: 'acorn', leafCol: '#f2c230' },
  snowpine: { bark: '#6a4632', barkHi: '#9a7458', barkLo: '#3e2618', line: '#22140a', leaf: ['#1d4a3e', '#2c6656', '#5f9a88'], leafLine: '#0c2a22', nut: 'pinecone', leafCol: '#e9f3fb', snow: true, shape: 'pine' },
  snowoak:  { bark: '#6a5446', barkHi: '#9a8474', barkLo: '#3e3028', line: '#22180e', leaf: ['#5a7a62', '#7a9a80', '#b6ccb8'], leafLine: '#2a3e30', nut: 'acorn', leafCol: '#e9f3fb', nutLeaf: '#7a9a80', snow: true },
};
TREE_P.pine.shape = 'pine';
const SNOW = { fill: '#f6fbff', shade: '#cfe0f0', line: '#7f97b0' };

function treeGeom(t) {
  const kind = TREE_P[t.kind] ? t.kind : 'oak';
  const shape = TREE_P[kind].shape || 'round';
  const h = clamp(+t.h || 4, 2, 8), R = clamp(+t.canopyR || 2.2, 1, 4);
  const seed = t.seed | 0, dir = (seed & 1) ? -1 : 1;
  const cy = -h;
  const bottom = cy + R * (shape === 'pine' ? 0.9 : 0.72);
  const lean = (hash(seed, 1.7) - 0.5) * 0.35;
  const tx = (yy) => lean * clamp(-yy / h, 0, 1);
  const by = Math.min(bottom + 0.25, -0.9);
  const tip = [tx(by) + dir * (R * 0.92 + 0.25), by - 0.3];
  const webY = Math.min(bottom + 1.2, -1.15);
  return { kind, shape, h, R, dir, cy, bottom, lean, tx, by, tip, web: [tx(webY) + dir * 1.3, webY] };
}

export function treeAnchors(t) {
  t = t || EMPTY;
  const G = treeGeom(t), x = +t.x || 0, y = +t.y || 0;
  return { branch: { x: x + G.tip[0], y: y + G.tip[1] }, web: { x: x + G.web[0], y: y + G.web[1] } };
}

function trunkPath(ctx, G) {
  const top = G.cy + G.R * 0.3, tt = G.tx(top), mid = top * 0.5, tm = G.tx(mid);
  ctx.moveTo(tt - 0.26, top);
  ctx.quadraticCurveTo(tm - 0.37, mid, -0.42, -0.34);
  ctx.bezierCurveTo(-0.48, -0.12, -0.7, 0.04, -0.95, 0.3);
  ctx.quadraticCurveTo(-0.62, 0.16, -0.36, 0.17);
  ctx.quadraticCurveTo(-0.14, 0.2, 0.04, 0.42);
  ctx.quadraticCurveTo(0.2, 0.16, 0.42, 0.16);
  ctx.quadraticCurveTo(0.68, 0.16, 0.95, 0.3);
  ctx.bezierCurveTo(0.72, 0.06, 0.5, -0.12, 0.44, -0.34);
  ctx.quadraticCurveTo(tm + 0.37, mid, tt + 0.26, top);
  ctx.closePath();
}

function drawTrunk(ctx, G, P, lw, seed, hp, time) {
  ctx.beginPath(); trunkPath(ctx, G);
  ctx.fillStyle = cgrad(ctx, 'trunk' + G.kind, () => {
    const g = ctx.createLinearGradient(-0.5, 0, 0.5, 0);
    g.addColorStop(0, P.bark); g.addColorStop(0.28, P.barkHi); g.addColorStop(0.6, P.bark); g.addColorStop(1, P.barkLo);
    return g;
  });
  ctx.fill();
  const top = G.cy + G.R * 0.3;
  // bark texture
  ctx.beginPath();
  if (G.shape === 'pine') {
    const R = rng(seed * 3 + 1);
    for (let i = 0; i < 16; i++) {
      const yy = -0.3 + (top + 0.3) * R(), xx = G.tx(yy) + (R() - 0.5) * 0.5, ww = 0.1 + R() * 0.08;
      ctx.moveTo(xx - ww, yy); ctx.quadraticCurveTo(xx, yy + 0.07, xx + ww, yy);
    }
  } else {
    for (const k of [-0.24, -0.11, 0.02, 0.15, 0.27]) {
      const n = 6;
      ctx.moveTo(k * 1.25, 0.12);
      for (let i = 1; i <= n; i++) {
        const yy = 0.12 + (top - 0.12) * i / n, ww = 1.25 - 0.45 * i / n;
        ctx.quadraticCurveTo(G.tx(yy) + k * ww + Math.sin(i * 2.3 + k * 9) * 0.04, yy - (top - 0.12) / n * 0.5, G.tx(yy) + k * ww, yy);
      }
    }
  }
  ctx.strokeStyle = rgba(P.barkLo, 0.65); ctx.lineWidth = lw * 0.9; ctx.stroke();
  ctx.save(); ctx.translate(-0.03, 0);
  ctx.strokeStyle = rgba(P.barkHi, 0.35); ctx.lineWidth = lw * 0.5; ctx.stroke();
  ctx.restore();
  // knot hole with (sometimes) a peeking critter
  const ky = -G.h * 0.38, kx = G.tx(ky) + 0.05;
  ctx.beginPath(); ctx.ellipse(kx, ky, 0.15, 0.2, 0, 0, TAU);
  ctx.fillStyle = P.barkHi; ctx.fill(); ctx.lineWidth = lw * 0.8; ctx.strokeStyle = P.line; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(kx, ky + 0.02, 0.1, 0.14, 0, 0, TAU);
  ctx.fillStyle = '#1c0e06'; ctx.fill();
  if (seed % 2 === 0 && frac(time * 0.23 + seed * 0.1) > 0.08) {
    ctx.beginPath(); ctx.arc(kx - 0.035, ky + 0.02, 0.028, 0, TAU); ctx.arc(kx + 0.035, ky + 0.02, 0.028, 0, TAU);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.beginPath(); ctx.arc(kx - 0.03, ky + 0.025, 0.014, 0, TAU); ctx.arc(kx + 0.04, ky + 0.025, 0.014, 0, TAU);
    ctx.fillStyle = '#1a1010'; ctx.fill();
  }
  // damage cracks
  if (hp < 0.5) {
    const R = rng(seed * 41 + 3), n = hp < 0.25 ? 4 : 2, main = [], thin = [];
    for (let c = 0; c < n; c++) {
      let yy = -0.15 - R() * 0.5, xx = G.tx(yy) + (R() - 0.5) * 0.4;
      const pts = [[xx, yy]], segs = 5 + Math.floor(R() * 3);
      for (let i = 0; i < segs; i++) {
        yy -= 0.25 + R() * 0.3; xx = clamp(xx + (R() - 0.5) * 0.18, G.tx(yy) - 0.26, G.tx(yy) + 0.26);
        pts.push([xx, yy]);
        if (R() < 0.3) thin.push([[xx, yy], [xx + (R() - 0.5) * 0.25, yy - 0.12 - R() * 0.1]]);
      }
      main.push(pts);
    }
    drawCracks(ctx, { main, thin }, 0.045, { crack: '#1e1006', crackHi: rgba(P.barkHi, 0.8) });
  }
  ctx.beginPath(); trunkPath(ctx, G);
  ctx.lineWidth = lw; ctx.strokeStyle = P.line; ctx.stroke();
}

function drawTreeBranch(ctx, G, P, lw, time) {
  const bx = G.tx(G.by), by = G.by, t = G.tip;
  const cx = bx + (t[0] - bx) * 0.5, cyy = by + 0.05;
  ctx.beginPath(); taperPath(ctx, bx, by + 0.02, cx, cyy, t[0], t[1], 0.26, 0.08, 8, false, true);
  ctx.fillStyle = P.bark; ctx.fill();
  ctx.lineWidth = lw; ctx.strokeStyle = P.line; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(bx, by - 0.05); ctx.quadraticCurveTo(cx, cyy - 0.08, t[0] - G.dir * 0.05, t[1] - 0.03);
  ctx.strokeStyle = rgba(P.barkHi, 0.6); ctx.lineWidth = 0.035; ctx.stroke();
  // small twig with leaves near the tip
  const mx = bx + (t[0] - bx) * 0.66, my = by + (t[1] - by) * 0.66 - 0.02;
  ctx.beginPath(); ctx.moveTo(mx, my); ctx.quadraticCurveTo(mx + G.dir * 0.1, my - 0.2, mx + G.dir * 0.28, my - 0.34);
  ctx.strokeStyle = P.line; ctx.lineWidth = 0.05 + lw; ctx.stroke();
  ctx.strokeStyle = P.bark; ctx.lineWidth = 0.05; ctx.stroke();
  const sw = Math.sin(time * 2 + mx) * 0.08;
  ctx.beginPath();
  leafShapeAt(ctx, mx + G.dir * 0.36, my - 0.42, 0.14, 0.07, -PI / 2 + G.dir * 0.6 + sw);
  leafShapeAt(ctx, mx + G.dir * 0.18, my - 0.36, 0.12, 0.06, -PI / 2 - G.dir * 0.4 + sw);
  leafShapeAt(ctx, t[0] + G.dir * 0.12, t[1] - 0.08, 0.13, 0.065, -G.dir * 0.3 + (G.dir < 0 ? PI : 0) + sw);
  ctx.fillStyle = P.leafCol; ctx.fill();
  ctx.lineWidth = lw * 0.7; ctx.strokeStyle = P.leafLine; ctx.stroke();
}

function canopyBalls(R, seed) {
  return blockDetail('cb' + R + 's' + seed, () => {
    const Rn = rng(seed * 13 + 5), B = [[0, -0.05 * R, 0.6 * R]];
    const n = 8, a0 = Rn() * TAU;
    for (let i = 0; i < n; i++) {
      const a = a0 + i * TAU / n + (Rn() - 0.5) * 0.3, d = R * (0.5 + 0.08 * Rn());
      B.push([Math.cos(a) * d, Math.sin(a) * d * 0.78 - 0.04 * R, R * (0.36 + 0.1 * Rn())]);
    }
    B.push([-0.3 * R, -0.58 * R, 0.36 * R], [0.28 * R, -0.55 * R, 0.34 * R]);
    const tex = [];
    for (let i = 0; i < 30; i++) {
      const a = Rn() * TAU, d = Math.sqrt(Rn()) * R * 0.8;
      const x = Math.cos(a) * d, y = Math.sin(a) * d * 0.8;
      const light = (x + y) < R * 0.1 ? Rn() < 0.8 : Rn() < 0.2;
      tex.push([x, y, R * (0.08 + 0.04 * Rn()), light, Rn() * TAU, R * 0.35]);
    }
    const edge = [];
    for (let i = 0; i < 11; i++) {
      const a = -PI * 0.1 + i * PI * 1.2 / 10 + (Rn() - 0.5) * 0.15;
      edge.push([Math.cos(a) * R * 0.86, Math.sin(a) * R * 0.66 - 0.04 * R, a]);
    }
    for (let i = 0; i < 5; i++) {
      const a = PI * 1.2 + i * PI * 0.6 / 4 + (Rn() - 0.5) * 0.15;
      edge.push([Math.cos(a) * R * 0.86, Math.sin(a) * R * 0.66 - 0.04 * R, a]);
    }
    return { B, tex, edge };
  });
}
function circlesPath(ctx, B, ox, oy, k, wob) {
  for (let i = 0; i < B.length; i++) {
    const b = B[i], w = wob ? wob[i] : 0;
    const x = b[0] + ox * b[2] + w, y = b[1] + oy * b[2] - w * 0.5, r = b[2] * k;
    ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU);
  }
}
function drawRoundCanopy(ctx, G, P, lw, seed, shake, time) {
  const C = canopyBalls(G.R, seed);
  ctx.save();
  ctx.translate(G.tx(G.cy), G.cy);
  const wob = shake > 0.01 ? C.B.map((b, i) => Math.sin(time * 21 + i * 1.7) * 0.06 * G.R * shake) : null;
  if (G.kind === 'maple' || G.kind === 'chestnut') {
    const fl = shake * Math.sin(time * 23) * 0.3;
    ctx.beginPath();
    for (let i = 0; i < C.edge.length; i++) {
      const e = C.edge[i], a = e[2] + fl * ((i & 1) ? 1 : -1);
      if (G.kind === 'maple') starPath(ctx, e[0] + Math.cos(a) * G.R * 0.2, e[1] + Math.sin(a) * G.R * 0.2, G.R * 0.15, G.R * 0.09, 5, a + PI / 2);
      else leafShapeAt(ctx, e[0] + Math.cos(a) * G.R * 0.2, e[1] + Math.sin(a) * G.R * 0.2, G.R * 0.17, G.R * 0.05, a);
    }
    ctx.fillStyle = P.leaf[1]; ctx.fill();
    ctx.lineWidth = lw * 0.9; ctx.strokeStyle = P.leafLine; ctx.stroke();
  }
  ctx.beginPath(); circlesPath(ctx, C.B, 0, 0, 1, wob);
  ctx.lineWidth = lw * 2; ctx.strokeStyle = P.leafLine; ctx.stroke();
  ctx.fillStyle = P.leaf[0]; ctx.fill();
  ctx.beginPath(); circlesPath(ctx, C.B, -0.1, -0.13, 0.8, wob);
  ctx.fillStyle = P.leaf[1]; ctx.fill();
  ctx.beginPath(); circlesPath(ctx, C.B, -0.27, -0.33, 0.42, wob);
  ctx.fillStyle = rgba(P.leaf[2], 0.9); ctx.fill();
  // little leaf clusters for foliage texture (dark in the shade, light in the sun)
  ctx.beginPath();
  for (const t of C.tex) if (!t[3]) leafShapeAt(ctx, t[0], t[1], t[2] * 0.95, t[2] * 0.42, t[4]);
  ctx.fillStyle = rgba(P.leaf[0], 0.7); ctx.fill();
  ctx.beginPath();
  for (const t of C.tex) if (t[3] && t[1] < t[5]) leafShapeAt(ctx, t[0], t[1], t[2] * 0.85, t[2] * 0.38, t[4]);
  ctx.fillStyle = rgba(P.leaf[2], 0.75); ctx.fill();
  if (P.snow) {
    // snow lying on the top of every clump, with a lumpy lower edge
    ctx.save();
    ctx.beginPath(); circlesPath(ctx, C.B, 0, 0, 1, wob); ctx.clip();
    ctx.beginPath();
    for (let i = 0; i < C.B.length; i++) {
      const b = C.B[i], w = wob ? wob[i] : 0, x = b[0] + w, y = b[1] - w * 0.5, r = b[2];
      ctx.moveTo(x - r * 1.02, y - r * 0.05);
      ctx.arc(x, y, r * 1.02, PI, TAU);
      for (let k = 4; k >= 0; k--) ctx.quadraticCurveTo(x - r + (k + 0.5) * r * 0.4, y - r * 0.05 + r * (k % 2 ? 0.2 : -0.04), x - r + k * r * 0.4, y - r * 0.05);
    }
    ctx.fillStyle = SNOW.fill; ctx.fill();
    ctx.restore();
    ctx.beginPath(); circlesPath(ctx, C.B, 0, 0, 1, wob);
    ctx.lineWidth = lw * 2; ctx.strokeStyle = P.leafLine; ctx.stroke();
  }
  ctx.restore();
}
function pineTierPath(ctx, cx, apexY, baseY, hw, bumps) {
  ctx.moveTo(cx, apexY);
  ctx.quadraticCurveTo(cx - hw * 0.45, apexY + (baseY - apexY) * 0.55, cx - hw, baseY);
  const step = (2 * hw) / bumps;
  for (let i = 0; i < bumps; i++) {
    const x0 = cx - hw + step * i;
    ctx.quadraticCurveTo(x0 + step * 0.5, baseY + step * 0.45, x0 + step, baseY);
  }
  ctx.quadraticCurveTo(cx + hw * 0.45, apexY + (baseY - apexY) * 0.55, cx, apexY);
  ctx.closePath();
}
function drawPineCanopy(ctx, G, P, lw, seed, shake, time) {
  const R = G.R, cx0 = G.tx(G.cy);
  const n = 4, sp = R * 0.45;
  for (let i = 0; i < n; i++) {
    const baseY = G.bottom - i * sp, hw = R * (1.0 - i * 0.2), apex = baseY - R * 0.85;
    const cx = cx0 + (shake > 0.01 ? Math.sin(time * 19 + i * 1.3) * 0.05 * R * shake * (i + 1) / n : 0);
    ctx.beginPath(); pineTierPath(ctx, cx, apex, baseY, hw, 5 - Math.min(i, 2));
    ctx.fillStyle = P.leaf[0]; ctx.fill();
    ctx.lineWidth = lw; ctx.strokeStyle = P.leafLine; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - hw * 0.08, apex + (baseY - apex) * 0.12);
    ctx.quadraticCurveTo(cx - hw * 0.42, apex + (baseY - apex) * 0.55, cx - hw * 0.86, baseY - 0.02);
    ctx.quadraticCurveTo(cx - hw * 0.4, baseY + R * 0.04, cx - hw * 0.05, baseY - (baseY - apex) * 0.1);
    ctx.closePath();
    ctx.fillStyle = P.leaf[1]; ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx - 0.05, apex + 0.1); ctx.quadraticCurveTo(cx - hw * 0.4, apex + (baseY - apex) * 0.5, cx - hw * 0.8, baseY - 0.1);
    ctx.strokeStyle = rgba(P.leaf[2], 0.8); ctx.lineWidth = lw * 1.2; ctx.lineCap = 'round'; ctx.stroke();
    if (P.snow) {
      // a snow mantle over the upper half of the tier, hanging in scallops
      const d = (baseY - apex) * 0.58, sw = hw * 0.62;
      ctx.beginPath();
      ctx.moveTo(cx, apex - 0.02);
      ctx.quadraticCurveTo(cx - sw * 0.5, apex + d * 0.45, cx - sw, apex + d);
      const k = 4;
      for (let j = 0; j < k; j++) {
        const x0 = cx - sw + (2 * sw / k) * j, x1 = x0 + 2 * sw / k;
        ctx.quadraticCurveTo((x0 + x1) / 2, apex + d + (j % 2 ? 0.06 : 0.16) * R, x1, apex + d - (j === k - 1 ? 0 : 0.03 * R));
      }
      ctx.quadraticCurveTo(cx + sw * 0.5, apex + d * 0.45, cx, apex - 0.02);
      ctx.closePath();
      ctx.fillStyle = SNOW.fill; ctx.fill();
      ctx.lineWidth = lw * 0.8; ctx.strokeStyle = SNOW.line; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + sw * 0.15, apex + d * 0.25); ctx.quadraticCurveTo(cx + sw * 0.45, apex + d * 0.6, cx + sw * 0.8, apex + d * 0.95);
      ctx.strokeStyle = SNOW.shade; ctx.lineWidth = lw * 1.4; ctx.stroke();
    }
  }
}
function treeNutSlots(G, seed) {
  return blockDetail('tn' + G.kind + G.R + 's' + seed, () => {
    const Rn = rng(seed * 7 + 29), out = [];
    for (let i = 0; i < 6; i++) {
      if (G.shape === 'pine') {
        const tier = i % 3, baseY = G.bottom - tier * G.R * 0.45, hw = G.R * (1.0 - tier * 0.2);
        const side = (i & 1) ? 1 : -1, f = 0.35 + 0.45 * Rn();
        out.push([side * hw * f, baseY - G.cy + 0.12]);
      } else {
        const a = PI * 0.12 + (i * 0.37 % 1) * PI * 0.76, d = G.R * (0.55 + 0.18 * Rn());
        out.push([Math.cos(a) * d * ((i & 1) ? 1 : -1), Math.sin(a) * d * 0.6 + G.R * 0.05]);
      }
    }
    return out;
  });
}
function drawTreeNuts(ctx, G, P, nuts, seed, lw, shake, time) {
  if (!nuts) return;
  const slots = treeNutSlots(G, seed), cx = G.tx(G.cy);
  const type = P.nut, s = type === 'burr' ? 0.25 : type === 'pinecone' ? 0.21 : 0.19;
  for (let i = 0; i < nuts; i++) {
    const p = slots[i], nx = cx + p[0], ny = G.cy + p[1];
    const sw = Math.sin(time * 2 + i) * 0.05 + shake * Math.sin(time * 13 + i * 2) * 0.45;
    ctx.save();
    ctx.translate(nx, ny - s * 1.3); ctx.rotate(sw);
    ctx.beginPath(); ctx.moveTo(0, -0.14); ctx.lineTo(0, s * 0.4);
    ctx.strokeStyle = '#3a2410'; ctx.lineWidth = 0.035; ctx.stroke();
    if (type !== 'pinecone') {
      ctx.beginPath(); leafShapeAt(ctx, 0.1, -0.1, 0.1, 0.05, -0.5); ctx.fillStyle = P.nutLeaf || P.leafCol; ctx.fill();
      ctx.lineWidth = lw * 0.6; ctx.strokeStyle = P.leafLine; ctx.stroke();
    }
    drawMiniNut(ctx, type, 0, s * 1.3, s, 0, lw * 0.9);
    ctx.restore();
  }
}
function drawFallingLeaves(ctx, G, P, shake, time, seed) {
  ctx.save();
  const cx = G.tx(G.cy);
  for (let i = 0; i < 6; i++) {
    const ph = frac(time * 0.5 + i / 6);
    const x = cx + (hash(i, seed) - 0.5) * G.R * 1.6 + Math.sin(ph * 7 + i) * 0.35;
    const y = G.bottom - G.R * 0.2 + ph * 3.0;
    ctx.globalAlpha = clamp(shake * 1.6, 0, 1) * (1 - ph);
    ctx.beginPath(); leafShapeAt(ctx, x, y, 0.12, 0.06, ph * 9 + i);
    ctx.fillStyle = G.shape === 'pine' && !P.snow ? P.leaf[1] : P.leafCol; ctx.fill();
    ctx.lineWidth = 0.02; ctx.strokeStyle = P.leafLine; ctx.stroke();
  }
  ctx.restore();
}

export function drawTree(ctx, t) {
  if (!t) return;
  const G = treeGeom(t), P = TREE_P[G.kind];
  const time = +t.time || 0, shake = clamp(+t.shake || 0, 0, 1);
  const hp = t.hp01 == null ? 1 : clamp(+t.hp01, 0, 1);
  const seed = t.seed | 0, nuts = clamp(Math.round(+t.nuts || 0), 0, 6);
  const lw = 0.04;
  ctx.save();
  ctx.translate(+t.x || 0, +t.y || 0);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  drawTreeBranch(ctx, G, P, lw, time);
  drawTrunk(ctx, G, P, lw, seed, hp, time);
  const sway = Math.sin(time * 1.1 + seed) * 0.012 + shake * Math.sin(time * 17) * 0.075;
  const px = G.tx(G.bottom), py = G.bottom;
  ctx.save();
  ctx.translate(px, py); ctx.rotate(sway); ctx.translate(-px, -py);
  if (G.shape === 'pine') drawPineCanopy(ctx, G, P, lw, seed, shake, time);
  else drawRoundCanopy(ctx, G, P, lw, seed, shake, time);
  drawTreeNuts(ctx, G, P, nuts, seed, lw, shake, time);
  ctx.restore();
  if (shake > 0.03) drawFallingLeaves(ctx, G, P, shake, time, seed);
  ctx.restore();
}

// --- fallen tree (physics box len × 0.7)
export function drawFallenTree(ctx, f) {
  if (!f) return;
  const kind = TREE_P[f.kind] ? f.kind : 'oak', P = TREE_P[kind], pine = P.shape === 'pine';
  const len = Math.max(1, +f.len || 4), seed = f.seed | 0, lw = 0.04;
  const r0 = 0.35, r1 = 0.24, L2 = len / 2;
  ctx.save();
  ctx.translate(+f.x || 0, +f.y || 0);
  if (f.angle) ctx.rotate(f.angle);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // leafy twigs still attached (behind the log)
  const tw = [[L2 - 0.2, -0.05, -0.55, 0.85], [L2 - 0.1, 0.0, -0.08, 0.65], [L2 - 0.4, -0.12, -1.05, 0.7], [len * 0.12, -0.3, -1.25, 0.55], [len * 0.32, -0.28, -0.8, 0.5]];
  ctx.beginPath();
  const tips = [];
  for (const t of tw) {
    const ex = t[0] + Math.cos(t[2]) * t[3], ey = t[1] + Math.sin(t[2]) * t[3];
    ctx.moveTo(t[0], t[1]); ctx.quadraticCurveTo(t[0] + Math.cos(t[2] - 0.3) * t[3] * 0.5, t[1] + Math.sin(t[2] - 0.3) * t[3] * 0.5, ex, ey);
    tips.push([ex, ey, t[2]]);
  }
  ctx.strokeStyle = P.line; ctx.lineWidth = 0.07 + lw; ctx.stroke();
  ctx.strokeStyle = P.bark; ctx.lineWidth = 0.07; ctx.stroke();
  ctx.beginPath();
  for (const p of tips) {
    if (pine) {
      for (let k = -3; k <= 3; k++) { const a = p[2] + k * 0.3; ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0] + Math.cos(a) * 0.22, p[1] + Math.sin(a) * 0.22); }
    } else {
      leafShapeAt(ctx, p[0] + Math.cos(p[2]) * 0.12, p[1] + Math.sin(p[2]) * 0.12, 0.16, 0.08, p[2]);
      leafShapeAt(ctx, p[0] + Math.cos(p[2] + 1.0) * 0.12, p[1] + Math.sin(p[2] + 1.0) * 0.12, 0.13, 0.065, p[2] + 1.0);
      leafShapeAt(ctx, p[0] + Math.cos(p[2] - 1.0) * 0.12, p[1] + Math.sin(p[2] - 1.0) * 0.12, 0.13, 0.065, p[2] - 1.0);
    }
  }
  if (pine) { ctx.strokeStyle = P.leafLine; ctx.lineWidth = 0.06; ctx.stroke(); ctx.strokeStyle = P.leaf[1]; ctx.lineWidth = 0.035; ctx.stroke(); }
  else { ctx.fillStyle = P.snow ? P.leaf[1] : P.leafCol; ctx.fill(); ctx.lineWidth = lw * 0.7; ctx.strokeStyle = P.leafLine; ctx.stroke(); }
  // log body with a splintered broken end on the left
  const J = [[-L2 - 0.08, r0 * 0.7], [-L2 + 0.1, r0 * 0.35], [-L2 - 0.13, 0.02], [-L2 + 0.06, -r0 * 0.35], [-L2 - 0.06, -r0 * 0.72]];
  const body = () => {
    ctx.moveTo(-L2 + 0.08, -r0);
    ctx.lineTo(L2 - 0.15, -r1);
    ctx.quadraticCurveTo(L2 + 0.06, -r1, L2 + 0.06, 0);
    ctx.quadraticCurveTo(L2 + 0.06, r1, L2 - 0.15, r1);
    ctx.lineTo(-L2 + 0.08, r0);
    for (const p of J) ctx.lineTo(p[0], p[1]);
    ctx.closePath();
  };
  ctx.beginPath(); body();
  ctx.fillStyle = cgrad(ctx, 'fallen' + kind, () => {
    const g = ctx.createLinearGradient(0, -r0, 0, r0);
    g.addColorStop(0, P.bark); g.addColorStop(0.25, P.barkHi); g.addColorStop(0.6, P.bark); g.addColorStop(1, P.barkLo);
    return g;
  });
  ctx.fill();
  const Rg = rng(seed * 11 + 3);
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const yy = -0.24 + i * 0.1 + (Rg() - 0.5) * 0.04, xs = -L2 + 0.35 + Rg() * len * 0.2, xe = L2 - 0.3 - Rg() * len * 0.2;
    const n = Math.max(2, Math.round((xe - xs) / 0.4));
    ctx.moveTo(xs, yy * (1 - 0.3 * 0));
    for (let k = 1; k <= n; k++) ctx.quadraticCurveTo(xs + (xe - xs) * (k - 0.5) / n, yy + Math.sin(k * 2.1 + i) * 0.02, xs + (xe - xs) * k / n, yy * (1 - 0.3 * k / n));
  }
  ctx.strokeStyle = rgba(P.barkLo, 0.65); ctx.lineWidth = lw * 0.8; ctx.stroke();
  const kx = -L2 + len * (0.4 + 0.3 * Rg());
  ctx.beginPath(); ctx.ellipse(kx, 0.05, 0.1, 0.07, 0, 0, TAU); ctx.fillStyle = P.barkLo; ctx.fill();
  ctx.beginPath(); ctx.ellipse(kx, 0.05, 0.045, 0.03, 0, 0, TAU); ctx.fillStyle = P.barkHi; ctx.fill();
  // splinter zone
  ctx.beginPath();
  ctx.moveTo(-L2 + 0.08, -r0 + 0.01);
  ctx.lineTo(-L2 + 0.26, -r0 + 0.03); ctx.lineTo(-L2 + 0.2, -0.1); ctx.lineTo(-L2 + 0.3, 0.08); ctx.lineTo(-L2 + 0.22, r0 - 0.03); ctx.lineTo(-L2 + 0.08, r0 - 0.01);
  for (const p of J) ctx.lineTo(p[0], p[1]);
  ctx.closePath();
  ctx.fillStyle = '#e8c48a'; ctx.fill();
  ctx.beginPath();
  for (const p of J) { ctx.moveTo(p[0] + 0.02, p[1]); ctx.lineTo(p[0] + 0.2, p[1] * 0.9); }
  ctx.strokeStyle = 'rgba(120,70,30,0.7)'; ctx.lineWidth = lw * 0.6; ctx.stroke();
  ctx.beginPath(); body();
  ctx.lineWidth = lw; ctx.strokeStyle = P.line; ctx.stroke();
  ctx.restore();
}

// --- stump left behind (s.y = ground)
export function drawStump(ctx, s) {
  if (!s) return;
  const kind = TREE_P[s.kind] ? s.kind : 'oak', P = TREE_P[kind];
  const w = Math.max(0.3, +s.w || 0.9), h = Math.max(0.2, +s.h || 0.6), seed = s.seed | 0, lw = 0.04;
  const D = blockDetail('stump' + w + 'x' + h + 's' + seed, () => {
    const R = rng(seed * 17 + 5), top = [];
    const n = 7;
    for (let i = 0; i <= n; i++) top.push([-w * 0.46 + w * 0.92 * i / n, -h * (0.78 + ((i & 1) ? 0.22 : 0.02) * (0.6 + 0.8 * R()))]);
    return { top };
  });
  ctx.save();
  ctx.translate(+s.x || 0, +s.y || 0);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const body = () => {
    ctx.moveTo(D.top[0][0], D.top[0][1]);
    for (let i = 1; i < D.top.length; i++) ctx.lineTo(D.top[i][0], D.top[i][1]);
    ctx.bezierCurveTo(w * 0.48, -h * 0.4, w * 0.5, -0.05, w * 0.5 + 0.22, 0.14);
    ctx.quadraticCurveTo(w * 0.3, 0.1, w * 0.12, 0.2);
    ctx.quadraticCurveTo(-w * 0.1, 0.08, -w * 0.3, 0.12);
    ctx.quadraticCurveTo(-w * 0.45, 0.1, -w * 0.5 - 0.2, 0.15);
    ctx.bezierCurveTo(-w * 0.5, -0.05, -w * 0.48, -h * 0.4, D.top[0][0], D.top[0][1]);
    ctx.closePath();
  };
  ctx.beginPath(); body();
  const g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  g.addColorStop(0, P.bark); g.addColorStop(0.3, P.barkHi); g.addColorStop(0.62, P.bark); g.addColorStop(1, P.barkLo);
  ctx.fillStyle = g; ctx.fill();
  ctx.beginPath();
  for (const k of [-0.3, -0.12, 0.06, 0.24]) { ctx.moveTo(k * w, 0.08); ctx.quadraticCurveTo(k * w + 0.03, -h * 0.35, k * w * 0.96, -h * 0.7); }
  ctx.strokeStyle = rgba(P.barkLo, 0.65); ctx.lineWidth = lw * 0.9; ctx.stroke();
  // broken pale top with splinters
  ctx.beginPath();
  ctx.moveTo(D.top[0][0], D.top[0][1]);
  for (let i = 1; i < D.top.length; i++) ctx.lineTo(D.top[i][0], D.top[i][1]);
  ctx.quadraticCurveTo(0, -h * 0.58, D.top[0][0], D.top[0][1]);
  ctx.closePath();
  ctx.fillStyle = '#e8c48a'; ctx.fill();
  ctx.beginPath();
  for (let i = 1; i < D.top.length - 1; i += 2) { ctx.moveTo(D.top[i][0], D.top[i][1] + 0.02); ctx.lineTo(D.top[i][0] * 0.9, -h * 0.66); }
  ctx.moveTo(-w * 0.3, -h * 0.68); ctx.quadraticCurveTo(0, -h * 0.62, w * 0.3, -h * 0.7);
  ctx.strokeStyle = 'rgba(130,76,32,0.7)'; ctx.lineWidth = lw * 0.6; ctx.stroke();
  ctx.beginPath(); body();
  ctx.lineWidth = lw; ctx.strokeStyle = P.line; ctx.stroke();
  ctx.restore();
}

// --- spider web
export function drawWeb(ctx, w) {
  if (!w) return;
  const x = +w.x || 0, y = +w.y || 0, r = Math.max(0.2, +w.r || 1), seed = w.seed | 0;
  const broken = clamp(+w.broken || 0, 0, 1), wob = clamp(+w.wobble || 0, 0, 1), time = +w.time || 0;
  const anchors = Array.isArray(w.anchors) ? w.anchors : [];
  const D = blockDetail('web' + r + 's' + seed, () => {
    const R = rng(seed * 23 + 1), N = 11, sp = [];
    for (let i = 0; i < N; i++) sp.push([i * TAU / N + (R() - 0.5) * 0.25, r * (0.88 + R() * 0.12)]);
    const keep = [];
    for (let i = 0; i < 200; i++) keep.push(R());
    const dew = [];
    for (let i = 0; i < 8; i++) dew.push([Math.floor(R() * N), 2 + Math.floor(R() * 5), R()]);
    return { N, sp, keep, dew };
  });
  const K = 7;
  const P = (i, f) => {
    const s = D.sp[i % D.N], a = s[0], d = s[1] * f;
    let px = Math.cos(a) * d, py = Math.sin(a) * d;
    if (wob > 0) { px += Math.sin(time * 11 + a * 2) * wob * 0.06 * r * f; py += Math.cos(time * 9 + a * 3) * wob * 0.06 * r * f; }
    return [x + px, y + py];
  };
  const alive = (k) => D.keep[k % D.keep.length] >= broken;
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  // anchor threads from the nearest rim spoke
  for (let j = 0; j < anchors.length; j++) {
    const an = anchors[j];
    if (!an || !alive(150 + j)) continue;
    let best = 0, bd = 1e9;
    for (let i = 0; i < D.N; i++) { const p = P(i, 1); const d = Math.hypot(p[0] - an.x, p[1] - an.y); if (d < bd) { bd = d; best = i; } }
    const p = P(best, 1);
    ctx.moveTo(p[0], p[1]); ctx.lineTo(+an.x, +an.y);
  }
  // spokes
  for (let i = 0; i < D.N; i++) {
    if (!alive(i)) continue;
    const c = P(i, 0.06), e = P(i, 1);
    ctx.moveTo(c[0], c[1]); ctx.lineTo(e[0], e[1]);
  }
  // spiral rings with a little sag
  for (let k = 1; k <= K; k++) {
    const f = 0.16 + 0.8 * k / K;
    for (let i = 0; i < D.N; i++) {
      if (!alive(20 + k * D.N + i)) continue;
      const a = P(i, f), b = P(i + 1, f);
      ctx.moveTo(a[0], a[1]); ctx.quadraticCurveTo((a[0] + b[0]) / 2 * 0.93 + x * 0.07, (a[1] + b[1]) / 2 * 0.93 + y * 0.07 + 0.02 * r, b[0], b[1]);
    }
  }
  // dangling torn strands
  if (broken > 0) {
    for (let j = 0; j < 4; j++) {
      const base = j < anchors.length && anchors[j] ? [+anchors[j].x, +anchors[j].y] : P(j * 3, 0.9);
      const len = r * (0.35 + 0.5 * broken) * (0.6 + 0.4 * D.keep[190 + j]);
      const sw = Math.sin(time * 2.5 + j) * 0.12 * r;
      ctx.moveTo(base[0], base[1]); ctx.quadraticCurveTo(base[0] + sw * 0.5, base[1] + len * 0.5, base[0] + sw, base[1] + len);
    }
  }
  ctx.strokeStyle = 'rgba(52,62,90,0.42)'; ctx.lineWidth = 0.04; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 0.02; ctx.stroke();
  // dew drops
  ctx.beginPath();
  const glints = [];
  for (const dw of D.dew) {
    if (!alive(20 + dw[1] * D.N + dw[0])) continue;
    const f = 0.16 + 0.8 * dw[1] / K, p0 = P(dw[0], f), p1 = P(dw[0] + 1, f), t = 0.15 + dw[2] * 0.7;
    const p = [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t + 0.015];
    ctx.moveTo(p[0] + 0.03, p[1]); ctx.arc(p[0], p[1], 0.03, 0, TAU);
    glints.push(p);
  }
  ctx.fillStyle = 'rgba(200,236,255,0.9)'; ctx.fill();
  ctx.lineWidth = 0.008; ctx.strokeStyle = 'rgba(60,110,150,0.6)'; ctx.stroke();
  ctx.beginPath();
  for (let i = 0; i < glints.length; i++) {
    const p = glints[i];
    ctx.moveTo(p[0] - 0.005, p[1] - 0.01); ctx.arc(p[0] - 0.01, p[1] - 0.01, 0.01, 0, TAU);
    if (Math.sin(time * 3 + i * 2.1) > 0.75) starPath(ctx, p[0] - 0.01, p[1] - 0.01, 0.06, 0.012, 4, 0);
  }
  ctx.fillStyle = '#ffffff'; ctx.fill();
  // cute angry spider at the hub
  if (broken < 0.9) drawSpider(ctx, x, y + Math.sin(time * 2.2) * 0.02 * r, clamp(r, 0.6, 1.4) * 0.13, time, wob);
  ctx.restore();
}
function drawSpider(ctx, x, y, s, time, wob) {
  ctx.save();
  ctx.translate(x, y); ctx.scale(s, s);
  const l = 0.03 / s;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // legs
  ctx.beginPath();
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const a = (-0.7 + i * 0.45) , wig = Math.sin(time * 8 + i + side) * 0.08 * (1 + wob * 2);
      const kx = side * (1.05 + 0.1 * Math.cos(a)), ky = Math.sin(a) * 0.9 - 0.45 + wig;
      ctx.moveTo(side * 0.5, Math.sin(a) * 0.4);
      ctx.quadraticCurveTo(side * 0.8, ky - 0.2, kx, ky);
      ctx.lineTo(side * (1.35 + 0.1 * i * 0.2), ky + 0.55 + i * 0.12);
    }
  }
  ctx.strokeStyle = '#1e1428'; ctx.lineWidth = 0.16; ctx.stroke();
  // body
  ctx.beginPath(); ctx.arc(0, 0, 0.72, 0, TAU);
  ctx.fillStyle = cgrad(ctx, 'spider', () => {
    const g = ctx.createRadialGradient(-0.25, -0.3, 0.05, 0, 0, 0.8);
    g.addColorStop(0, '#6e5a8a'); g.addColorStop(0.55, '#3a2c50'); g.addColorStop(1, '#1e1428');
    return g;
  });
  ctx.fill();
  ctx.lineWidth = l * 1.2; ctx.strokeStyle = '#120a18'; ctx.stroke();
  // eyes, brows, blush
  ctx.beginPath(); ctx.arc(-0.26, -0.08, 0.22, 0, TAU); ctx.arc(0.26, -0.08, 0.22, 0, TAU);
  ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.lineWidth = l * 0.8; ctx.stroke();
  ctx.beginPath(); ctx.arc(-0.22, -0.04, 0.12, 0, TAU); ctx.arc(0.22, -0.04, 0.12, 0, TAU);
  ctx.fillStyle = '#120a18'; ctx.fill();
  ctx.beginPath(); ctx.arc(-0.25, -0.08, 0.045, 0, TAU); ctx.arc(0.19, -0.08, 0.045, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(-0.5, -0.42); ctx.lineTo(-0.1, -0.3); ctx.moveTo(0.5, -0.42); ctx.lineTo(0.1, -0.3);
  ctx.strokeStyle = '#0a0610'; ctx.lineWidth = 0.13; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(-0.42, 0.25, 0.14, 0.08, 0, 0, TAU); ctx.ellipse(0.42, 0.25, 0.14, 0.08, 0, 0, TAU);
  ctx.fillStyle = 'rgba(255,120,160,0.55)'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(-0.12, 0.34); ctx.quadraticCurveTo(0, 0.24, 0.12, 0.34);
  ctx.strokeStyle = '#0a0610'; ctx.lineWidth = l * 0.9; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(-0.3, -0.5, 0.18, 0.08, -0.5, 0, TAU); ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fill();
  ctx.restore();
}

// --- dandelion
export function drawDandelion(ctx, d) {
  if (!d) return;
  const x = +d.x || 0, y = +d.y || 0, h = Math.max(0.3, +d.h || 1.1), hr = Math.max(0.1, +d.headR || 0.45);
  const blown = clamp(+d.blown || 0, 0, 1), time = +d.time || 0, seed = d.seed | 0, lw = 0.03;
  const D = blockDetail('dnd' + hr + 's' + seed, () => {
    const R = rng(seed * 31 + 9), seeds = [];
    for (let i = 0; i < 40; i++) { const a = i * 2.39996 + R() * 0.3; seeds.push([Math.cos(a), Math.sin(a), 0.78 + R() * 0.22, R()]); }
    seeds.sort((a, b) => a[3] - b[3]);
    return { seeds, curve: (R() - 0.5) * 0.3 };
  });
  const sway = Math.sin(time * 1.6 + seed) * 0.05;
  const hx = x + Math.sin(sway) * h + D.curve * h * 0.3, hy = y - Math.cos(sway) * h;
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // jagged base leaves
  ctx.beginPath();
  for (const side of [-1, 1, -0.55, 0.6]) {
    const L = h * (Math.abs(side) > 0.9 ? 0.5 : 0.36), dir = Math.sign(side), up = Math.abs(side) > 0.9 ? 0.12 : 0.32;
    ctx.moveTo(x, y);
    for (let k = 1; k <= 4; k++) {
      const u = k / 4;
      ctx.lineTo(x + dir * L * (u - 0.08), y - L * up * u - L * 0.14 * (1 - u) * 0.5 - L * 0.1);
      ctx.lineTo(x + dir * L * u, y - L * up * u - 0.01);
    }
    ctx.quadraticCurveTo(x + dir * L * 0.5, y + 0.02, x, y);
  }
  ctx.fillStyle = '#5ea83a'; ctx.fill();
  ctx.lineWidth = lw; ctx.strokeStyle = '#1e4a10'; ctx.stroke();
  // stem
  ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + D.curve * h * 0.6 + sway * h * 0.3, y - h * 0.55, hx, hy);
  ctx.strokeStyle = '#1e4a10'; ctx.lineWidth = 0.05 + lw; ctx.stroke();
  ctx.strokeStyle = '#72b442'; ctx.lineWidth = 0.05; ctx.stroke();
  ctx.strokeStyle = 'rgba(210,250,170,0.6)'; ctx.lineWidth = 0.015; ctx.stroke();
  // seed puff
  const shown = Math.round(D.seeds.length * (1 - blown));
  if (shown > 0) {
    ctx.fillStyle = cgrad(ctx, 'dandhalo' + hr, () => {
      const g = ctx.createRadialGradient(-hr * 0.25, -hr * 0.25, hr * 0.05, 0, 0, hr * 1.05);
      g.addColorStop(0, 'rgba(255,255,255,0.75)'); g.addColorStop(0.7, 'rgba(250,252,255,0.45)'); g.addColorStop(1, 'rgba(240,245,255,0.1)');
      return g;
    });
    ctx.save(); ctx.translate(hx, hy);
    ctx.globalAlpha = 0.35 + 0.65 * (1 - blown);
    ctx.beginPath(); ctx.arc(0, 0, hr * 1.02, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    for (let i = 0; i < shown; i++) {
      const s = D.seeds[i], ex = s[0] * hr * s[2], ey = s[1] * hr * s[2], t = hr * 0.13;
      ctx.moveTo(s[0] * hr * 0.12, s[1] * hr * 0.12); ctx.lineTo(ex, ey);
      for (let k = -2; k <= 2; k++) { const a = Math.atan2(s[1], s[0]) + k * 0.45; ctx.moveTo(ex, ey); ctx.lineTo(ex + Math.cos(a) * t, ey + Math.sin(a) * t); }
    }
    ctx.strokeStyle = 'rgba(120,130,150,0.45)'; ctx.lineWidth = 0.02; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 0.01; ctx.stroke();
    ctx.restore();
  }
  // drifting seeds while being blown
  if (blown > 0 && blown < 1) {
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const ph = frac(time * 0.35 + i / 4), sx = hx + ph * 2.2 + Math.sin(ph * 6 + i) * 0.1, sy = hy - ph * 1.0 + Math.cos(ph * 5 + i) * 0.08;
      ctx.moveTo(sx, sy); ctx.lineTo(sx - 0.04, sy + 0.12);
      for (let k = -2; k <= 2; k++) { const a = -PI / 2 + k * 0.5; ctx.moveTo(sx, sy); ctx.lineTo(sx + Math.cos(a) * 0.06, sy + Math.sin(a) * 0.06); }
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 0.012; ctx.stroke();
  }
  // green nub / receptacle
  const nr = hr * (0.12 + 0.08 * blown);
  ctx.beginPath(); ctx.arc(hx, hy, nr, 0, TAU);
  ctx.fillStyle = blown > 0.8 ? '#7ab84a' : '#a89a5a'; ctx.fill();
  ctx.lineWidth = lw * 0.8; ctx.strokeStyle = '#2a4a14'; ctx.stroke();
  if (blown > 0.6) {
    ctx.beginPath();
    for (const a of [0.5, 1.2, 1.9, 2.6]) { ctx.moveTo(hx + Math.cos(a) * nr, hy + Math.sin(a) * nr); ctx.quadraticCurveTo(hx + Math.cos(a) * nr * 1.8, hy + Math.sin(a) * nr * 1.6, hx + Math.cos(a) * nr * 1.6, hy + nr * 2.2); }
    ctx.strokeStyle = '#5a9a34'; ctx.lineWidth = 0.025; ctx.stroke();
  }
  ctx.restore();
}

// --- home trees (scenery behind each captain; drawn before the terrain)
const HOME_P = [
  { bark: '#8e7058', barkHi: '#b8a08a', barkLo: '#5e4a3a', line: '#4a3a2e', leaf: ['#4e7c44', '#6a9a58', '#a6c88c'], team: '#f0572f', teamDark: '#7a2a14' },
  { bark: '#8e6450', barkHi: '#b8927c', barkLo: '#5e3e30', line: '#4a3226', leaf: ['#3a5e48', '#4f7a5c', '#8aae90'], team: '#2f9be8', teamDark: '#16507a' },
];
function homeTrunkPath(ctx, top, wTop, wBase) {
  ctx.moveTo(-wBase / 2 - 0.1, 2.0);
  ctx.lineTo(-wBase / 2 - 0.2, 0.25);
  ctx.quadraticCurveTo(-wBase / 2 - 0.5, 0.06, -wBase / 2 - 0.7, 0.1);
  ctx.quadraticCurveTo(-wBase / 2 - 0.15, -0.2, -wBase / 2, -1.0);
  ctx.bezierCurveTo(-wBase / 2 + 0.15, -3.0, -wTop / 2 - 0.05, top * 0.7, -wTop / 2, top);
  ctx.lineTo(wTop / 2, top);
  ctx.bezierCurveTo(wTop / 2 + 0.05, top * 0.7, wBase / 2 - 0.15, -3.0, wBase / 2, -1.0);
  ctx.quadraticCurveTo(wBase / 2 + 0.15, -0.2, wBase / 2 + 0.7, 0.1);
  ctx.quadraticCurveTo(wBase / 2 + 0.5, 0.06, wBase / 2 + 0.2, 0.25);
  ctx.lineTo(wBase / 2 + 0.1, 2.0);
  ctx.closePath();
}
export function drawHomeTree(ctx, h) {
  if (!h) return;
  const team = h.team ? 1 : 0, f = h.facing < 0 ? -1 : 1, time = +h.time || 0, seed = h.seed | 0;
  const P = HOME_P[team], lw = 0.045, pine = team === 1;
  const top = pine ? -9.0 : -6.4, wTop = pine ? 1.1 : 1.7, wBase = pine ? 2.1 : 2.4;
  ctx.save();
  ctx.translate(+h.x || 0, +h.y || 0);
  ctx.scale(f, 1);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const lx = -0.6 * f;                          // light offset (upper-left in render space)
  // big limbs reaching into the canopy (oak)
  if (!pine) {
    ctx.beginPath();
    taperPath(ctx, -0.3, -5.2, -1.4, -6.0, -2.3, -7.2, 0.7, 0.25, 8, false, true);
    taperPath(ctx, 0.3, -5.6, 1.3, -6.3, 2.1, -7.6, 0.6, 0.22, 8, false, true);
    ctx.fillStyle = P.bark; ctx.fill();
    ctx.lineWidth = lw; ctx.strokeStyle = P.line; ctx.stroke();
  }
  // trunk
  ctx.beginPath(); homeTrunkPath(ctx, top, wTop, wBase);
  const tg = ctx.createLinearGradient(-wBase / 2, 0, wBase / 2, 0);
  const lit = f > 0 ? [P.barkHi, P.bark, P.barkLo] : [P.barkLo, P.bark, P.barkHi];
  tg.addColorStop(0, mix(lit[0], P.bark, 0.3)); tg.addColorStop(0.5, lit[1]); tg.addColorStop(1, mix(lit[2], P.bark, 0.3));
  ctx.fillStyle = tg; ctx.fill();
  ctx.beginPath();
  for (const k of [-0.36, -0.2, -0.05, 0.1, 0.26, 0.4]) {
    ctx.moveTo(k * wBase, 1.8);
    const n = 8;
    for (let i = 1; i <= n; i++) {
      const yy = 1.8 + (top - 1.8) * i / n, ww = wBase + (wTop - wBase) * i / n;
      ctx.quadraticCurveTo(k * ww + Math.sin(i * 1.9 + k * 13) * 0.08, yy - (top - 1.8) / n * 0.5, k * ww, yy);
    }
  }
  ctx.strokeStyle = rgba(P.barkLo, 0.5); ctx.lineWidth = lw * 1.1; ctx.stroke();
  ctx.lineWidth = lw; ctx.strokeStyle = P.line;
  ctx.beginPath(); homeTrunkPath(ctx, top, wTop, wBase); ctx.stroke();
  // round wooden door
  const dx = 0.35, dw = 1.1, dh = 1.6;
  ctx.beginPath(); ctx.moveTo(dx - dw / 2 - 0.12, -0.02); ctx.lineTo(dx - dw / 2 - 0.12, -dh + dw / 2); ctx.arc(dx, -dh + dw / 2, dw / 2 + 0.12, PI, 0); ctx.lineTo(dx + dw / 2 + 0.12, -0.02); ctx.closePath();
  ctx.fillStyle = P.barkLo; ctx.fill();
  const door = () => { ctx.moveTo(dx - dw / 2, -0.02); ctx.lineTo(dx - dw / 2, -dh + dw / 2); ctx.arc(dx, -dh + dw / 2, dw / 2, PI, 0); ctx.lineTo(dx + dw / 2, -0.02); ctx.closePath(); };
  ctx.beginPath(); door();
  const dg = ctx.createLinearGradient(dx - dw / 2, 0, dx + dw / 2, 0);
  dg.addColorStop(0, '#c49064'); dg.addColorStop(1, '#8e6040');
  ctx.fillStyle = dg; ctx.fill();
  ctx.beginPath();
  for (const k of [-0.25, 0, 0.25]) { ctx.moveTo(dx + k * dw, -0.04); ctx.lineTo(dx + k * dw, -dh + dw / 2 - Math.sqrt(Math.max(0, 0.25 - k * k)) * dw + 0.04); }
  ctx.strokeStyle = 'rgba(80,50,30,0.55)'; ctx.lineWidth = lw * 0.8; ctx.stroke();
  ctx.beginPath(); ctx.rect(dx - dw / 2, -dh * 0.72, dw * 0.55, 0.08); ctx.rect(dx - dw / 2, -dh * 0.3, dw * 0.55, 0.08);
  ctx.fillStyle = '#5e4a3a'; ctx.fill();
  ctx.beginPath(); ctx.arc(dx + dw * 0.3, -dh * 0.45, 0.07, 0, TAU); ctx.fillStyle = '#e0b85a'; ctx.fill();
  ctx.lineWidth = lw * 0.6; ctx.strokeStyle = '#6a4a1a'; ctx.stroke();
  ctx.beginPath(); door(); ctx.lineWidth = lw; ctx.strokeStyle = P.line; ctx.stroke();
  // carved emblem above the door
  ctx.save(); ctx.translate(dx, -dh - 0.55); ctx.scale(0.3, 0.3);
  ctx.beginPath();
  if (pine) { ctx.ellipse(0, 0.1, 0.62, 0.95, 0, 0, TAU); }
  else { acornBodyPath(ctx); acornCapPath(ctx); }
  ctx.fillStyle = mix(P.barkHi, P.bark, 0.35); ctx.fill();
  ctx.lineWidth = 0.14; ctx.strokeStyle = rgba(P.barkLo, 0.9); ctx.stroke();
  if (pine) {
    ctx.beginPath();
    for (const yy of [-0.45, -0.1, 0.25, 0.6]) { ctx.moveTo(-0.5, yy); ctx.quadraticCurveTo(-0.25, yy + 0.25, 0, yy); ctx.quadraticCurveTo(0.25, yy + 0.25, 0.5, yy); }
    ctx.strokeStyle = rgba(P.barkLo, 0.8); ctx.lineWidth = 0.1; ctx.stroke();
  }
  ctx.restore();
  // round window with warm light
  const wx = -0.62, wy = -3.6, wr = 0.38;
  ctx.fillStyle = cgrad(ctx, 'homeglow', () => {
    const g = ctx.createRadialGradient(0, 0, 0.2, 0, 0, 1.2);
    g.addColorStop(0, 'rgba(255,214,120,0.45)'); g.addColorStop(1, 'rgba(255,190,90,0)');
    return g;
  });
  ctx.save(); ctx.translate(wx, wy);
  ctx.globalAlpha = 0.9;
  ctx.beginPath(); ctx.arc(0, 0, 1.2, 0, TAU); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.beginPath(); ctx.arc(0, 0, wr + 0.1, 0, TAU); ctx.fillStyle = '#7a5a40'; ctx.fill();
  ctx.lineWidth = lw; ctx.strokeStyle = P.line; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, wr, 0, TAU);
  ctx.fillStyle = cgrad(ctx, 'homewin', () => {
    const g = ctx.createRadialGradient(-0.08, -0.08, 0.02, 0, 0, 0.4);
    g.addColorStop(0, '#fff6c4'); g.addColorStop(0.6, '#ffc860'); g.addColorStop(1, '#e88a2a');
    return g;
  });
  ctx.fill();
  ctx.beginPath(); ctx.moveTo(-wr, 0); ctx.lineTo(wr, 0); ctx.moveTo(0, -wr); ctx.lineTo(0, wr);
  ctx.strokeStyle = '#7a5a40'; ctx.lineWidth = 0.06; ctx.stroke();
  ctx.restore();
  // window ledge + rope ladder
  ctx.beginPath(); roundRectPath(ctx, wx - 0.55, wy + wr + 0.08, 1.1, 0.1, 0.04);
  ctx.fillStyle = '#9a7454'; ctx.fill(); ctx.lineWidth = lw * 0.8; ctx.strokeStyle = P.line; ctx.stroke();
  const lt = wy + wr + 0.16, lxl = wx - 0.26, lxr = wx + 0.26, swing = 0;
  ctx.beginPath();
  ctx.moveTo(lxl, lt); ctx.quadraticCurveTo(lxl - 0.05 + swing, lt * 0.5, lxl - 0.02 + swing * 2, -0.02);
  ctx.moveTo(lxr, lt); ctx.quadraticCurveTo(lxr - 0.05 + swing, lt * 0.5, lxr - 0.02 + swing * 2, -0.02);
  ctx.strokeStyle = '#6a5034'; ctx.lineWidth = 0.07; ctx.stroke();
  ctx.strokeStyle = '#c8a878'; ctx.lineWidth = 0.035; ctx.stroke();
  ctx.beginPath();
  const rungs = Math.floor((-lt) / 0.38);
  for (let i = 1; i <= rungs; i++) {
    const t = i / (rungs + 0.6), yy = lt + (-0.02 - lt) * t, sx = swing * 2 * t;
    ctx.moveTo(lxl - 0.03 + sx, yy); ctx.lineTo(lxr - 0.03 + sx, yy);
  }
  ctx.strokeStyle = '#5e4630'; ctx.lineWidth = 0.08; ctx.stroke();
  ctx.strokeStyle = '#a88a64'; ctx.lineWidth = 0.045; ctx.stroke();
  // nut pile by the door
  const pileX = dx + dw / 2 + 0.55, pn = pine ? 'pinecone' : 'acorn', ps = pine ? 0.15 : 0.13;
  const pile = [[-0.3, -0.13], [0, -0.13], [0.3, -0.13], [-0.15, -0.38], [0.15, -0.38], [0, -0.62]];
  for (let i = 0; i < pile.length; i++) drawMiniNut(ctx, pn, pileX + pile[i][0], pile[i][1] - (pine ? 0.02 : 0), ps, (i - 2.5) * 0.15, lw * 0.8);
  // canopy (soft, no outline), dressed for the season: the oak blossoms in spring and turns in
  // autumn, the pine stays green, and in winter both carry snow
  const season = h.season;
  const SEASON_LEAF = {
    spring: [['#e18bb0', '#f4b4cc', '#ffe2ee'], ['#3f6e50', '#5a8e66', '#a4cfa0']],
    autumn: [['#c2601e', '#e48e30', '#ffd070'], P.leaf],
    winter: [['#6a8478', '#8aa496', '#c4d6cc'], ['#2e5242', '#44705a', '#86aa94']],
  };
  const L = (SEASON_LEAF[season] || [])[team] || P.leaf;
  const shade = (k) => mix(L[k], '#b8c8c0', 0.08);
  const snow = season === 'winter';
  if (pine) {
    const tiers = 5, base = -4.7, sp = 1.45, R = 3.7;
    for (let i = 0; i < tiers; i++) {
      const baseY = base - i * sp, hw = R * (1 - i * 0.17), apex = baseY - 2.4;
      ctx.beginPath(); pineTierPath(ctx, 0, apex, baseY, hw, 6 - Math.min(i, 3));
      ctx.fillStyle = shade(0); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-0.1 * f, apex + 0.3);
      ctx.quadraticCurveTo(lx * hw * 0.7, apex + (baseY - apex) * 0.55, lx * hw * 1.4, baseY - 0.05);
      ctx.quadraticCurveTo(lx * hw * 0.6, baseY + 0.12, 0, baseY - 0.25);
      ctx.closePath();
      ctx.fillStyle = shade(1); ctx.fill();
      ctx.beginPath(); ctx.moveTo(lx * 0.1, apex + 0.3); ctx.quadraticCurveTo(lx * hw * 0.66, apex + (baseY - apex) * 0.5, lx * hw * 1.3, baseY - 0.2);
      ctx.strokeStyle = rgba(L[2], 0.6); ctx.lineWidth = 0.08; ctx.stroke();
      if (snow) {
        const d = (baseY - apex) * 0.55, sw = hw * 0.6;
        ctx.beginPath();
        ctx.moveTo(0, apex - 0.05);
        ctx.quadraticCurveTo(-sw * 0.5, apex + d * 0.45, -sw, apex + d);
        for (let j = 0; j < 5; j++) { const x0 = -sw + (2 * sw / 5) * j, x1 = x0 + 2 * sw / 5; ctx.quadraticCurveTo((x0 + x1) / 2, apex + d + (j % 2 ? 0.15 : 0.32), x1, apex + d); }
        ctx.quadraticCurveTo(sw * 0.5, apex + d * 0.45, 0, apex - 0.05);
        ctx.closePath();
        ctx.fillStyle = 'rgba(246,251,255,0.95)'; ctx.fill();
      }
    }
  } else {
    const C = canopyBalls(3.5, seed + 77);
    ctx.save(); ctx.translate(0, -8.0);
    const sway = Math.sin(time * 0.9 + seed) * 0.03;
    ctx.rotate(sway * 0.1);
    const B = C.B.map(b => [b[0] * 1.15, b[1], b[2] * 1.05]);
    ctx.beginPath(); circlesPath(ctx, B, 0, 0, 1, null); ctx.fillStyle = shade(0); ctx.fill();
    ctx.beginPath(); circlesPath(ctx, B, lx * 0.18, -0.14, 0.8, null); ctx.fillStyle = shade(1); ctx.fill();
    ctx.beginPath(); circlesPath(ctx, B, lx * 0.45, -0.34, 0.42, null); ctx.fillStyle = rgba(L[2], 0.75); ctx.fill();
    ctx.beginPath();
    for (const t of C.tex) if (!t[3]) leafShapeAt(ctx, t[0] * 1.15, t[1], t[2] * 0.95, t[2] * 0.42, t[4]);
    ctx.fillStyle = rgba(L[0], 0.45); ctx.fill();
    ctx.beginPath();
    for (const t of C.tex) if (t[3]) leafShapeAt(ctx, t[0] * 1.15, t[1], t[2] * 0.85, t[2] * 0.38, t[4]);
    ctx.fillStyle = rgba(L[2], 0.5); ctx.fill();
    if (snow) {
      ctx.save();
      ctx.beginPath(); circlesPath(ctx, B, 0, 0, 1, null); ctx.clip();
      ctx.beginPath();
      for (const b of B) {
        const r = b[2];
        ctx.moveTo(b[0] - r * 1.02, b[1] - r * 0.1);
        ctx.arc(b[0], b[1], r * 1.02, PI, TAU);
        for (let k = 4; k >= 0; k--) ctx.quadraticCurveTo(b[0] - r + (k + 0.5) * r * 0.4, b[1] - r * 0.1 + r * (k % 2 ? 0.22 : -0.02), b[0] - r + k * r * 0.4, b[1] - r * 0.1);
      }
      ctx.fillStyle = 'rgba(246,251,255,0.95)'; ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
  // team pennant on a pole sticking out of the trunk
  const px0 = wBase / 2 - 0.15, py0 = pine ? -4.2 : -4.4, px1 = px0 + 1.0, py1 = py0 - 1.3;
  ctx.beginPath(); ctx.moveTo(px0 - 0.2, py0 + 0.1); ctx.lineTo(px1, py1);
  ctx.strokeStyle = P.line; ctx.lineWidth = 0.09 + lw; ctx.stroke();
  ctx.strokeStyle = '#a07a54'; ctx.lineWidth = 0.09; ctx.stroke();
  ctx.beginPath(); ctx.arc(px1, py1, 0.08, 0, TAU); ctx.fillStyle = '#e8c860'; ctx.fill();
  // the pennant is the one thing here that moves, and only as hard as the wind blows
  const gust = Math.min(1, Math.abs(+h.wind || 0) / 5);
  const w1 = Math.sin(time * (1.5 + 3 * gust) + seed) * 0.1 * gust, w2 = Math.sin(time * (1.5 + 3 * gust) - 1.2 + seed) * 0.14 * gust;
  const fx = px1 - 0.02, fy0 = py1 + 0.08, fy1 = py1 + 0.62;
  ctx.beginPath();
  ctx.moveTo(fx, fy0);
  ctx.bezierCurveTo(fx + 0.45, fy0 + w1, fx + 0.9, fy0 + 0.12 - w1, fx + 1.35, (fy0 + fy1) / 2 + w2);
  ctx.bezierCurveTo(fx + 0.9, fy1 - 0.12 - w1, fx + 0.45, fy1 + w1, fx, fy1);
  ctx.closePath();
  ctx.fillStyle = mix(P.team, '#d8d0c8', 0.12); ctx.fill();
  ctx.lineWidth = lw * 0.8; ctx.strokeStyle = P.teamDark; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(fx + 0.05, (fy0 + fy1) / 2); ctx.bezierCurveTo(fx + 0.45, (fy0 + fy1) / 2 + w1 * 0.6, fx + 0.9, (fy0 + fy1) / 2 - w1 * 0.4, fx + 1.2, (fy0 + fy1) / 2 + w2 * 0.9);
  ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 0.06; ctx.stroke();
  ctx.restore();
}

// ---------------------------------------------------------------------
//  Gameplay events: charging boar, supply drop, HUD event icons
//  (same flat chibi style as the captains: flat fills, one shade tone, one chunky outline)
// ---------------------------------------------------------------------
const EV_INK = '#2b1a12';
const EV_LW = 0.055;

// --- wild boar (local metres: feet on y = 0, facing +x)
const BOAR = {
  body: '#8e5a34', shade: '#6c4024', mane: '#3e2416', leg: '#5e3a22', legFar: '#472a18',
  snout: '#f0b7a0', nostril: '#8a4a3a', tusk: '#fffbea', earIn: '#e89a88',
};
function boarBodyPath(p) {
  p.moveTo(-0.98, -0.62);
  p.bezierCurveTo(-1.0, -1.0, -0.56, -1.16, -0.02, -1.18);
  p.bezierCurveTo(0.42, -1.2, 0.66, -1.08, 0.72, -0.88);
  p.bezierCurveTo(0.78, -0.62, 0.66, -0.36, 0.44, -0.32);
  p.quadraticCurveTo(-0.2, -0.25, -0.66, -0.3);
  p.bezierCurveTo(-0.9, -0.34, -0.98, -0.46, -0.98, -0.62);
  p.closePath();
}
function boarManePath(p) {
  const pts = [[0.62, -1.06], [0.5, -1.38], [0.32, -1.14], [0.18, -1.37], [0.02, -1.14], [-0.14, -1.34], [-0.3, -1.12], [-0.46, -1.28], [-0.58, -1.06], [-0.76, -1.12], [-0.8, -0.94]];
  p.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) p.lineTo(pts[i][0], pts[i][1]);
  p.lineTo(-0.2, -0.9);
  p.closePath();
}
function boarHeadPath(p) { p.moveTo(1.2, -0.76); p.ellipse(0.84, -0.76, 0.36, 0.33, -0.12, 0, TAU); p.closePath(); }
function boarEarsPath(p) {
  p.moveTo(0.54, -0.96); p.lineTo(0.5, -1.24); p.lineTo(0.74, -1.04); p.closePath();
  p.moveTo(0.8, -1.04); p.lineTo(0.9, -1.28); p.lineTo(0.98, -1.02); p.closePath();
}
function boarEarsInPath(p) { p.moveTo(0.57, -1.0); p.lineTo(0.55, -1.16); p.lineTo(0.68, -1.05); p.closePath(); }
function boarSnoutPath(p) { p.moveTo(1.29, -0.63); p.ellipse(1.15, -0.63, 0.14, 0.13, 0, 0, TAU); p.closePath(); }
function boarTusksPath(p) {
  p.moveTo(0.99, -0.44); p.quadraticCurveTo(1.1, -0.47, 1.08, -0.7); p.quadraticCurveTo(1.03, -0.57, 0.94, -0.51); p.closePath();
  p.moveTo(1.24, -0.46); p.quadraticCurveTo(1.35, -0.5, 1.34, -0.7); p.quadraticCurveTo(1.28, -0.58, 1.2, -0.52); p.closePath();
}
function boarTailPath(p) { p.moveTo(-0.96, -0.74); p.quadraticCurveTo(-1.14, -0.76, -1.14, -0.9); p.quadraticCurveTo(-1.13, -1.0, -1.04, -0.96); }

// head (ears, head, snout, tusks, face) — shared by drawBoar and the HUD icon
const BOAR_HEAD_K = 1.2, BOAR_HC = [0.84, -0.8];
function drawBoarHead(ctx, P, lr, hit, lw) {
  ctx.save();
  ctx.translate(BOAR_HC[0], BOAR_HC[1]); ctx.scale(BOAR_HEAD_K, BOAR_HEAD_K); ctx.translate(-BOAR_HC[0], -BOAR_HC[1]);
  lw /= BOAR_HEAD_K;
  const ears = P2('boar:ears', boarEarsPath);
  ctx.fillStyle = P.shade; ctx.fill(ears);
  ctx.fillStyle = BOAR.earIn; ctx.fill(P2('boar:earsIn', boarEarsInPath));
  ctx.strokeStyle = EV_INK; ctx.lineWidth = lw; ctx.stroke(ears);
  const head = P2('boar:head', boarHeadPath);
  ctx.fillStyle = P.body; ctx.fill(head);
  const hs = shadeCrescent('boar:headShade' + lr, head, lr === 'r' ? LIGHT_X : -LIGHT_X, LIGHT_Y, 0.84, -0.76, 0.1, 0.88);
  if (hs) { ctx.fillStyle = P.shade; ctx.fill(hs, 'evenodd'); }
  ctx.stroke(head);
  const snout = P2('boar:snout', boarSnoutPath);
  ctx.fillStyle = P.snout; ctx.fill(snout); ctx.stroke(snout);
  const tusks = P2('boar:tusks', boarTusksPath);
  ctx.fillStyle = BOAR.tusk; ctx.fill(tusks); ctx.lineWidth = lw * 0.8; ctx.stroke(tusks);
  // nostrils + eyes (one ink fill)
  ctx.beginPath();
  ctx.moveTo(1.13, -0.63); ctx.ellipse(1.1, -0.63, 0.03, 0.045, 0, 0, TAU);
  ctx.moveTo(1.23, -0.63); ctx.ellipse(1.2, -0.63, 0.03, 0.045, 0, 0, TAU);
  const shut = hit > 0.35;
  if (!shut) {
    ctx.moveTo(0.83, -0.82); ctx.ellipse(0.76, -0.82, 0.07, 0.095, 0, 0, TAU);
    ctx.moveTo(1.01, -0.85); ctx.ellipse(0.96, -0.85, 0.055, 0.085, 0, 0, TAU);
  }
  ctx.fillStyle = EV_INK; ctx.fill();
  if (!shut) {
    ctx.beginPath();
    ctx.moveTo(0.77, -0.85); ctx.arc(0.745, -0.85, 0.028, 0, TAU);
    ctx.moveTo(0.97, -0.88); ctx.arc(0.95, -0.88, 0.022, 0, TAU);
    ctx.fillStyle = '#ffffff'; ctx.fill();
  }
  // brows in a fierce V (+ squeezed >< eyes when hit)
  ctx.beginPath();
  ctx.moveTo(0.62, -1.0); ctx.lineTo(0.86, -0.92);
  ctx.moveTo(0.9, -0.94); ctx.lineTo(1.06, -1.02);
  if (shut) {
    ctx.moveTo(0.68, -0.89); ctx.lineTo(0.8, -0.82); ctx.lineTo(0.68, -0.75);
    ctx.moveTo(1.02, -0.91); ctx.lineTo(0.92, -0.84); ctx.lineTo(1.02, -0.77);
  }
  ctx.strokeStyle = EV_INK; ctx.lineWidth = 0.06; ctx.lineCap = 'round'; ctx.stroke();
  ctx.restore();
}

function boarPal(hit) {
  if (hit <= 0.02) return BOAR;
  const t = hit * 0.4;
  return { body: mix(BOAR.body, '#ffffff', t), shade: mix(BOAR.shade, '#ffffff', t), mane: mix(BOAR.mane, '#ffffff', t * 0.6), leg: mix(BOAR.leg, '#ffffff', t), legFar: mix(BOAR.legFar, '#ffffff', t), snout: mix(BOAR.snout, '#ffffff', t) };
}

export function drawBoar(ctx, b) {
  if (!b) return;
  const f = b.facing < 0 ? -1 : 1, time = +b.time || 0;
  const run = clamp(+b.run || 0, 0, 1), hit = clamp(+b.hit || 0, 0, 1);
  const P = boarPal(hit), lw = EV_LW, lr = f > 0 ? 'r' : 'l';
  const ph = time * 15;
  const bob = -Math.abs(Math.sin(ph)) * 0.07 * run;
  const x = +b.x || 0, y = +b.y || 0;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(f, 1);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // dust kicked up behind the feet
  if (run > 0.3) {
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const q = frac(time * 2.6 + i / 3), r = 0.1 + q * 0.14;
      const dx = -0.78 - q * 0.7 - i * 0.12, dy = -0.1 - q * 0.22;
      ctx.moveTo(dx + r, dy); ctx.arc(dx, dy, r, 0, TAU);
    }
    ctx.globalAlpha = 0.6 * run;
    ctx.fillStyle = '#e2d2b0'; ctx.fill();
    ctx.globalAlpha = 1;
  }
  // squash on impact (anchored at the feet)
  if (hit > 0.02) ctx.scale(1 + 0.16 * hit, 1 - 0.16 * hit);
  // legs: [hipX, phase, far?]
  const LEGS = [[0.3, PI, 1], [-0.7, 0, 1], [0.48, 0, 0], [-0.52, PI, 0]];
  for (let pass = 1; pass >= 0; pass--) {
    ctx.beginPath();
    for (const L of LEGS) {
      if (L[2] !== pass) continue;
      const a = Math.sin(ph + L[1]) * 0.6 * run, hy = -0.4 + bob;
      ctx.moveTo(L[0], hy); ctx.lineTo(L[0] + Math.sin(a) * 0.34, hy + Math.cos(a) * 0.34);
    }
    ctx.strokeStyle = EV_INK; ctx.lineWidth = 0.2 + lw * 2; ctx.stroke();
    ctx.strokeStyle = pass ? P.legFar : P.leg; ctx.lineWidth = 0.2; ctx.stroke();
    if (pass === 1) {
      // body (drawn between far and near legs), mane first so the body covers its base
      ctx.save(); ctx.translate(0, bob);
      const tail = P2('boar:tail', boarTailPath);
      ctx.strokeStyle = EV_INK; ctx.lineWidth = 0.05; ctx.stroke(tail);
      const mane = P2('boar:mane', boarManePath);
      ctx.fillStyle = P.mane; ctx.fill(mane); ctx.lineWidth = lw; ctx.stroke(mane);
      const body = P2('boar:body', boarBodyPath);
      ctx.fillStyle = P.body; ctx.fill(body);
      const bs = shadeCrescent('boar:bodyShade' + lr, body, LIGHT_X * f, LIGHT_Y, -0.12, -0.74, 0.12, 0.9);
      if (bs) { ctx.fillStyle = P.shade; ctx.fill(bs, 'evenodd'); }
      ctx.stroke(body);
      ctx.restore();
    }
  }
  ctx.save(); ctx.translate(0, bob);
  drawBoarHead(ctx, P, lr, hit, lw);
  ctx.restore();
  if (hit > 0.2) {
    ctx.beginPath();
    starPath(ctx, 1.62, -1.02, 0.17 * hit, 0.065 * hit, 4, 0);
    starPath(ctx, 1.55, -0.34, 0.13 * hit, 0.05 * hit, 4, 0.4);
    ctx.fillStyle = '#ffe34a'; ctx.fill();
    ctx.lineWidth = 0.03; ctx.strokeStyle = EV_INK; ctx.stroke();
  }
  ctx.restore();
}

// --- supply drop (local metres: origin = basket centre)
const DROP = { leaf: '#f5892c', leafD: '#d2621a', vein: '#ffd9a4', stem: '#8a5a2a', basket: '#d9a05c', basketD: '#b67a3c', rim: '#a86e38', badge: '#fff6e4', string: '#6a5040' };
const CANOPY_Y = -2.3, CANOPY_W = 1.4;
const CANOPY_BASE = CANOPY_Y + 0.24;
function canopyTip(i) { const t = PI - i * PI / 4; return [Math.cos(t) * (CANOPY_W + 0.06), CANOPY_BASE - Math.sin(t) * 1.0]; }
function canopySinus(i) { const t = PI - (i + 0.5) * PI / 4; return [Math.cos(t) * 1.06, CANOPY_BASE - Math.sin(t) * 0.62]; }
function canopyPath(p) {
  // maple-like: 5 pointed lobe tips on an arch, rounded sinuses between, concave underside
  let q = canopyTip(0);
  p.moveTo(q[0], q[1]);
  for (let i = 0; i < 4; i++) {
    const a = canopyTip(i), sn = canopySinus(i), b = canopyTip(i + 1);
    const ma = [(a[0] + sn[0]) / 2, (a[1] + sn[1]) / 2], mb = [(sn[0] + b[0]) / 2, (sn[1] + b[1]) / 2];
    const la = Math.hypot(ma[0], ma[1] - CANOPY_BASE) || 1, lb = Math.hypot(mb[0], mb[1] - CANOPY_BASE) || 1;
    p.quadraticCurveTo(ma[0] + ma[0] / la * 0.1, ma[1] + (ma[1] - CANOPY_BASE) / la * 0.1, sn[0], sn[1]);
    p.quadraticCurveTo(mb[0] + mb[0] / lb * 0.1, mb[1] + (mb[1] - CANOPY_BASE) / lb * 0.1, b[0], b[1]);
  }
  q = canopyTip(0);
  p.quadraticCurveTo(0, CANOPY_Y - 0.1, q[0], q[1]);
  p.closePath();
}
// right half (shade side, light comes from the upper left): centre vein -> tips 2..4 -> half of the underside
function canopyHalfPath(p) {
  const t2 = canopyTip(2);
  p.moveTo(0, CANOPY_Y + 0.02); p.lineTo(t2[0], t2[1]);
  for (let i = 2; i < 4; i++) {
    const a = canopyTip(i), sn = canopySinus(i), b = canopyTip(i + 1);
    const ma = [(a[0] + sn[0]) / 2, (a[1] + sn[1]) / 2], mb = [(sn[0] + b[0]) / 2, (sn[1] + b[1]) / 2];
    const la = Math.hypot(ma[0], ma[1] - CANOPY_BASE) || 1, lb = Math.hypot(mb[0], mb[1] - CANOPY_BASE) || 1;
    p.quadraticCurveTo(ma[0] + ma[0] / la * 0.1, ma[1] + (ma[1] - CANOPY_BASE) / la * 0.1, sn[0], sn[1]);
    p.quadraticCurveTo(mb[0] + mb[0] / lb * 0.1, mb[1] + (mb[1] - CANOPY_BASE) / lb * 0.1, b[0], b[1]);
  }
  const t4 = canopyTip(4), cx = 0, cyy = CANOPY_Y - 0.1;
  p.quadraticCurveTo((t4[0] + cx) / 2, (t4[1] + cyy) / 2, 0, 0.5 * CANOPY_BASE + 0.5 * cyy);
  p.closePath();
}
function canopyVeinsPath(p) {
  const sx = 0, sy = CANOPY_Y + 0.02;
  for (let i = 0; i < 5; i++) {
    const t = canopyTip(i), k = i === 0 || i === 4 ? 0.9 : 0.86;
    p.moveTo(sx, sy); p.lineTo(sx + (t[0] - sx) * k, sy + (t[1] - sy) * k);
  }
}
const STRING_TOP = [[-1.18, -2.13], [-0.46, -2.3], [0.46, -2.3], [1.18, -2.13]];
const STRING_BOT = [[-0.42, -0.36], [-0.14, -0.38], [0.14, -0.38], [0.42, -0.36]];
function stringsPath(p) { for (let i = 0; i < 4; i++) { p.moveTo(STRING_TOP[i][0], STRING_TOP[i][1]); p.lineTo(STRING_BOT[i][0], STRING_BOT[i][1]); } }
function basketPath(p) {
  p.moveTo(-0.45, -0.34); p.lineTo(0.45, -0.34); p.lineTo(0.38, 0.28);
  p.quadraticCurveTo(0.37, 0.36, 0.28, 0.36); p.lineTo(-0.28, 0.36);
  p.quadraticCurveTo(-0.37, 0.36, -0.38, 0.28); p.closePath();
}
function basketShadePath(p) {
  p.moveTo(-0.4, 0.12); p.lineTo(0.4, 0.12); p.lineTo(0.38, 0.28);
  p.quadraticCurveTo(0.37, 0.36, 0.28, 0.36); p.lineTo(-0.28, 0.36);
  p.quadraticCurveTo(-0.37, 0.36, -0.38, 0.28); p.closePath();
}
function basketRimPath(p) { roundRectPath(p, -0.5, -0.44, 1.0, 0.14, 0.07); }
function basketLinesPath(p) {
  p.moveTo(0.45, -0.3); p.lineTo(0.38, 0.28); p.quadraticCurveTo(0.37, 0.36, 0.28, 0.36); p.lineTo(-0.28, 0.36);
  p.quadraticCurveTo(-0.37, 0.36, -0.38, 0.28); p.lineTo(-0.45, -0.3);
  p.moveTo(-0.42, -0.06); p.lineTo(-0.26, -0.06); p.moveTo(0.26, -0.06); p.lineTo(0.42, -0.06);
  p.moveTo(-0.4, 0.14); p.lineTo(-0.26, 0.14); p.moveTo(0.26, 0.14); p.lineTo(0.4, 0.14);
  basketRimPath(p);
}
function heartPath(p, cx, cy, s) {
  p.moveTo(cx, cy + s * 0.9);
  p.bezierCurveTo(cx - s * 1.2, cy + 0.05 * s, cx - s * 1.0, cy - s * 0.95, cx, cy - s * 0.35);
  p.bezierCurveTo(cx + s * 1.0, cy - s * 0.95, cx + s * 1.2, cy + 0.05 * s, cx, cy + s * 0.9);
  p.closePath();
}
function burrBadgePath(p) {
  const cx = -0.07, cy = 0.02, r = 0.085;
  for (let i = 0; i < 10; i++) {
    const a = i * TAU / 10;
    p.moveTo(cx + Math.cos(a) * r * 0.9, cy + Math.sin(a) * r * 0.9); p.lineTo(cx + Math.cos(a) * r * 1.55, cy + Math.sin(a) * r * 1.55);
  }
}
function drawBadge(ctx, kind, lw) {
  ctx.beginPath(); ctx.arc(0, 0.02, 0.23, 0, TAU);
  ctx.fillStyle = DROP.badge; ctx.fill();
  ctx.strokeStyle = EV_INK; ctx.lineWidth = lw * 0.8; ctx.stroke();
  if (kind === 'heal') {
    const h = P2('drop:heart', (p) => heartPath(p, 0, 0.03, 0.16));
    ctx.fillStyle = '#ef3b4e'; ctx.fill(h); ctx.stroke(h);
    ctx.beginPath(); ctx.ellipse(-0.07, -0.02, 0.035, 0.025, -0.6, 0, TAU); ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fill();
  } else {
    // spiky burr + walnut
    const sp = P2('drop:burrSpikes', burrBadgePath);
    ctx.strokeStyle = '#3e6e18'; ctx.lineWidth = 0.035; ctx.stroke(sp);
    ctx.beginPath(); ctx.arc(-0.07, 0.02, 0.085, 0, TAU);
    ctx.fillStyle = '#86c04a'; ctx.fill(); ctx.strokeStyle = EV_INK; ctx.lineWidth = lw * 0.6; ctx.stroke();
    ctx.beginPath(); ctx.arc(0.08, 0.07, 0.08, 0, TAU);
    ctx.fillStyle = '#a8784a'; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0.07, -0.005); ctx.quadraticCurveTo(0.045, 0.07, 0.07, 0.145); ctx.stroke();
  }
}
function drawBasket(ctx, kind, lw, time) {
  // soft reward glow
  ctx.fillStyle = cgrad(ctx, 'dropglow', () => {
    const g = ctx.createRadialGradient(0, 0, 0.1, 0, 0, 0.95);
    g.addColorStop(0, 'rgba(255,240,150,0.55)'); g.addColorStop(1, 'rgba(255,230,120,0)');
    return g;
  });
  ctx.beginPath(); ctx.arc(0, 0, 0.95, 0, TAU); ctx.fill();
  ctx.fillStyle = DROP.basket; ctx.fill(P2('drop:basket', basketPath));
  ctx.fillStyle = DROP.basketD; ctx.fill(P2('drop:basketShade', basketShadePath));
  ctx.fillStyle = DROP.rim; ctx.fill(P2('drop:rim', basketRimPath));
  ctx.strokeStyle = EV_INK; ctx.lineWidth = lw; ctx.stroke(P2('drop:basketLines', basketLinesPath));
  drawBadge(ctx, kind, lw);
  // twinkles
  const tw = 0.5 + 0.5 * Math.sin(time * 5);
  ctx.beginPath();
  starPath(ctx, -0.6, -0.5, 0.1 + 0.07 * tw, 0.03, 4, 0);
  starPath(ctx, 0.62, -0.2, 0.08 + 0.06 * (1 - tw), 0.025, 4, 0.3);
  ctx.fillStyle = '#fffbd2'; ctx.fill();
}
function drawCanopy(ctx, lw, lr) {
  const c = P2('drop:canopy', canopyPath);
  ctx.fillStyle = DROP.leaf; ctx.fill(c);
  ctx.fillStyle = DROP.leafD; ctx.fill(P2('drop:canopyHalf', canopyHalfPath));
  ctx.strokeStyle = DROP.vein; ctx.lineWidth = 0.055; ctx.stroke(P2('drop:veins', canopyVeinsPath));
  ctx.strokeStyle = EV_INK; ctx.lineWidth = lw; ctx.stroke(c);
  // stem hanging from the centre of the leaf
  ctx.beginPath(); ctx.moveTo(0, CANOPY_Y + 0.02); ctx.quadraticCurveTo(0.04, CANOPY_Y + 0.22, -0.02, CANOPY_Y + 0.4);
  ctx.strokeStyle = EV_INK; ctx.lineWidth = 0.1 + lw; ctx.stroke();
  ctx.strokeStyle = DROP.stem; ctx.lineWidth = 0.1; ctx.stroke();
}

export function drawSupplyDrop(ctx, d) {
  if (!d) return;
  const time = +d.time || 0, kind = d.kind === 'heal' ? 'heal' : 'nuts', lw = EV_LW;
  ctx.save();
  ctx.translate(+d.x || 0, +d.y || 0);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (d.landed) {
    // leaf lying folded behind the basket (basket bottom = ground)
    ctx.save();
    ctx.translate(-0.25, 0.34); ctx.rotate(-0.1); ctx.scale(0.62, 0.5); ctx.translate(0, -(CANOPY_Y + 0.24));
    drawCanopy(ctx, lw / 0.56, 'r');
    ctx.restore();
    drawBasket(ctx, kind, lw, time);
  } else {
    const rot = clamp(+d.sway || 0, -1, 1) * 0.22 + Math.sin(time * 1.7) * 0.05;
    ctx.rotate(rot);
    ctx.strokeStyle = DROP.string; ctx.lineWidth = 0.035; ctx.stroke(P2('drop:strings', stringsPath));
    ctx.save();
    const fl = 1 + Math.sin(time * 3.1) * 0.03;
    ctx.translate(0, CANOPY_Y); ctx.scale(1, fl); ctx.translate(0, -CANOPY_Y);
    drawCanopy(ctx, lw, 'r');
    ctx.restore();
    drawBasket(ctx, kind, lw, time);
  }
  ctx.restore();
}

// --- HUD event icons (unit space, centre of the canvas, radius ~1.15)
function cloudPath(p) {
  p.moveTo(-0.44 + 0.36, -0.2); p.arc(-0.44, -0.2, 0.36, 0, TAU);
  p.moveTo(0.06 + 0.46, -0.38); p.arc(0.06, -0.38, 0.46, 0, TAU);
  p.moveTo(0.52 + 0.34, -0.16); p.arc(0.52, -0.16, 0.34, 0, TAU);
  roundRectPath(p, -0.8, -0.3, 1.66, 0.42, 0.2);
}
function drawIconCloud(ctx, lw) {
  const c = P2('icon:cloud', cloudPath);
  ctx.strokeStyle = EV_INK; ctx.lineWidth = lw * 2; ctx.stroke(c);
  ctx.fillStyle = '#f4f8fc'; ctx.fill(c);
  ctx.beginPath(); ctx.ellipse(0.02, 0.02, 0.72, 0.09, 0, 0, TAU);
  ctx.fillStyle = '#d4dfeb'; ctx.fill();
}
function drawIconAcorn(ctx, x, y, s, rot, lw) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
  const l = lw / s;
  ctx.beginPath(); ctx.moveTo(0.02, -0.82); ctx.quadraticCurveTo(0.04, -1.12, 0.24, -1.24);
  ctx.strokeStyle = EV_INK; ctx.lineWidth = 0.2; ctx.stroke();
  const body = P2('nut:acorn', acornBodyPath), cap = P2('nut:acorncap', acornCapPath);
  ctx.fillStyle = '#cf8644'; ctx.fill(body); ctx.strokeStyle = EV_INK; ctx.lineWidth = l; ctx.stroke(body);
  ctx.fillStyle = '#8e6036'; ctx.fill(cap); ctx.stroke(cap);
  ctx.restore();
}
export function drawEventIcon(canvas, kind) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height, m = Math.min(w, h);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  let k = m / 2.5, cx = w / 2, cy = h / 2;
  const lw = 0.09;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (kind === 'boar') {
    // scaled head spans about x 0.41..1.45, y -1.38..-0.42 in boar space
    k = m / 1.22;
    ctx.setTransform(k, 0, 0, k, cx - 0.93 * k, cy + 0.9 * k);
    drawBoarHead(ctx, BOAR, 'r', 0, 0.045);
  } else if (kind === 'supply') {
    k = m / 3.6;
    ctx.setTransform(k, 0, 0, k, cx - 0.08 * k, cy + 1.25 * k);
    ctx.strokeStyle = DROP.string; ctx.lineWidth = 0.06; ctx.stroke(P2('drop:strings', stringsPath));
    drawCanopy(ctx, 0.08, 'r');
    drawBasket(ctx, 'nuts', 0.08, 0.3);
  } else {
    ctx.setTransform(k, 0, 0, k, cx, cy);
    if (kind === 'rain' || kind === 'acornrain') {
      ctx.translate(0, -0.22);
      if (kind === 'rain') {
        ctx.beginPath();
        for (const d of [[-0.46, 0.46], [0.06, 0.66], [0.52, 0.44]]) {
          ctx.moveTo(d[0], d[1] - 0.2); ctx.quadraticCurveTo(d[0] + 0.12, d[1] - 0.02, d[0] + 0.12, d[1] + 0.04);
          ctx.arc(d[0], d[1] + 0.04, 0.12, 0, PI); ctx.quadraticCurveTo(d[0] - 0.12, d[1] - 0.02, d[0], d[1] - 0.2); ctx.closePath();
        }
        ctx.fillStyle = '#3fa2f2'; ctx.fill();
        ctx.strokeStyle = EV_INK; ctx.lineWidth = lw * 0.8; ctx.stroke();
      } else {
        drawIconAcorn(ctx, -0.46, 0.62, 0.22, -0.3, lw * 0.8);
        drawIconAcorn(ctx, 0.08, 0.86, 0.24, 0.2, lw * 0.8);
        drawIconAcorn(ctx, 0.56, 0.58, 0.2, 0.4, lw * 0.8);
      }
      drawIconCloud(ctx, lw);
    } else { // gust
      ctx.beginPath();
      ctx.moveTo(-1.0, -0.36); ctx.lineTo(0.3, -0.36); ctx.bezierCurveTo(0.72, -0.36, 0.74, -0.86, 0.42, -0.86); ctx.quadraticCurveTo(0.22, -0.84, 0.26, -0.64);
      ctx.moveTo(-0.86, 0.08); ctx.lineTo(0.6, 0.08); ctx.bezierCurveTo(1.02, 0.08, 1.02, 0.56, 0.72, 0.56); ctx.quadraticCurveTo(0.54, 0.55, 0.56, 0.38);
      ctx.moveTo(-1.0, 0.5); ctx.lineTo(-0.02, 0.5); ctx.bezierCurveTo(0.26, 0.5, 0.3, 0.84, 0.06, 0.86);
      ctx.strokeStyle = EV_INK; ctx.lineWidth = 0.26; ctx.stroke();
      ctx.strokeStyle = '#e4f4ff'; ctx.lineWidth = 0.14; ctx.stroke();
      ctx.beginPath(); leafShapeAt(ctx, -0.46, -0.72, 0.26, 0.13, -0.5);
      ctx.fillStyle = '#6cbc3c'; ctx.fill(); ctx.strokeStyle = EV_INK; ctx.lineWidth = lw * 0.8; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-0.66, -0.6); ctx.lineTo(-0.26, -0.84);
      ctx.strokeStyle = '#c8f09a'; ctx.lineWidth = 0.035; ctx.stroke();
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------
//  UI icons
// ---------------------------------------------------------------------
// With the 3D models in, the little pictures in the menus and the HUD are taken of them instead of
// drawn (js/world3d/portrait.js). Each call says whether it managed.
let studio = null;
export function useStudio(s) { studio = s; }
export function shootMate(canvas, team, look, pose, time) { return !!studio?.mate(canvas, team, look, pose, time); }

export function drawAmmoIcon(canvas, type) {
  if (canvas && studio?.nut(canvas, type)) return;
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const m = Math.min(w, h);
  const r = 0.4;
  let span = 2.7, ox = 0, oy = 0;
  if (type === 'acorn') { span = 2.75; oy = 0.03; }
  else if (type === 'pinenut') { span = 2.75; ox = -0.03; }
  else if (type === 'peanut') { span = 2.5; ox = 0.02; }
  else if (type === 'burr') { span = 2.6; }
  else if (type === 'walnut') { span = 2.3; }
  else if (type === 'kernel') { span = 2.35; }
  const k = m / (span * r);
  ctx.setTransform(k, 0, 0, k, w / 2 + ox * m, h / 2 + oy * m);
  drawNut(ctx, type, 0, 0, r, 0, { time: 0.4, state: 'idle', lookX: 0.4, lookY: 0.1, fuse: 0 });
  ctx.restore();
}

export function drawCaptainIcon(canvas, team, look) {
  if (!canvas || studio?.face(canvas, team, look)) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const m = Math.min(w, h);
  const tm = team ? 1 : 0;
  // head unit -> px; fits the puffy cheeks, the ears and crest and the tallest hat
  const k = m / 2.75;
  ctx.setTransform(k, 0, 0, k, w / 2, h / 2 + 0.25 * k);
  const o = { eye: 'open', blink: 0, tilt: 1, browUp: 0, mouth: 'w', puff: 0, llx: 0.5, lly: 0.1, hatId: look && look.hat, hat: look && look.bare ? false : undefined };
  drawCaptainHead(ctx, tm, capPal(tm, look && look.who), o, LIGHT_X, LIGHT_Y, 0.5, CAP_LW / HEAD_K * 1.1);
  ctx.restore();
}

// A whole captain in a UI canvas (the 깡단 옷장 preview): cart, tail, head and sling, no ammo.
export function drawCaptainFigure(canvas, team, look, time = 0) {
  if (!canvas || studio?.figure(canvas, team, look, time)) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const k = Math.min(w / 3.4, h / 3.3);
  ctx.setTransform(k, 0, 0, k, w * 0.56, h * 0.72);
  drawCommander(ctx, 0, 0, { team, facing: 1, time, look, mood: 'happy' });
  ctx.restore();
}

// One 깡단 옷장 item as a little picture: a captain, a hat on the captain's head, a cart, or a trail.
export function drawLookIcon(canvas, kind, id, team = 0, who) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const m = Math.min(w, h);
  if (kind === 'hat' || kind === 'who') {
    ctx.restore();
    drawCaptainIcon(canvas, team, kind === 'hat' ? { hat: id, who } : { who: id, bare: true });
    return;
  }
  if (kind === 'cart' && studio?.cart(canvas, id)) { ctx.restore(); return; }
  if (kind === 'cart') {
    const k = m / 2.0;
    ctx.setTransform(k, 0, 0, k, w / 2, h * 0.42);
    drawTubCart(ctx, CAP_LW * 1.2, 0.4, 0, id);
  } else {
    const k = m / 3.2;
    ctx.setTransform(k, 0, 0, k, w / 2, h / 2);
    for (let i = 0; i < 7; i++) {
      const u = i / 6, x = -1.3 + u * 2.6, y = 0.7 - Math.sin(u * PI) * 1.3;
      drawTrailMark(ctx, id, x, y, i % 3 === 0 ? 0.26 : 0.17, i, 1);
    }
  }
  ctx.restore();
}

const RAINBOW = ['#ff5d5d', '#ffa23a', '#ffd83a', '#6ee06a', '#4fb8ff', '#a77bff'];
// One mark of a nut's trail at (x, y), size s (metres). i: its place along the trail.
export function drawTrailMark(ctx, kind, x, y, s, i, alpha) {
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  if (kind === 'leaf') {
    leafShapeAt(ctx, x, y, s * 1.3, s * 0.55, i * 1.1);
    ctx.fillStyle = i % 2 ? '#8fd45e' : '#5fb03a';
  } else if (kind === 'star') {
    starPath(ctx, x, y, s * 1.35, s * 0.6, 5, i * 0.5);
    ctx.fillStyle = i % 2 ? '#fff6b0' : '#ffd23f';
  } else if (kind === 'heart') {
    const r = s * 0.62;
    ctx.moveTo(x, y + r * 1.4);
    ctx.bezierCurveTo(x - r * 2.2, y, x - r * 1.1, y - r * 1.6, x, y - r * 0.5);
    ctx.bezierCurveTo(x + r * 1.1, y - r * 1.6, x + r * 2.2, y, x, y + r * 1.4);
    ctx.fillStyle = i % 2 ? '#ff9cc4' : '#ff5d8f';
  } else if (kind === 'rainbow') {
    ctx.arc(x, y, s * 1.05, 0, TAU);
    ctx.fillStyle = RAINBOW[i % RAINBOW.length];
  } else {
    ctx.arc(x, y, s, 0, TAU);
    ctx.fillStyle = '#ffffff';
  }
  ctx.fill();
  ctx.globalAlpha = 1;
}

// =====================================================================
//  깡단 꼬맹이들 — the little crew that tags along with each captain
//  Crew-local metres, +x = facing, y down. Origin = where the feet touch the ground
//  ('cling': the grip point of the paws, body hanging below; 'sit': its bottom).
//  Same family as the captain: the SPECIES palettes, chunky outline, two-tone fur, cream muzzle and
//  belly, pink blush, glossy eyes and an acorn-cap helmet with the team band.
//    variant 0 — the tiny eager one: helmet far too big (keeps slipping over one eye),
//                one big buck tooth, always fist-pumping
//    variant 1 — the chubby munchy one: puffy cheeks, a tail fluffier than it is, and
//                nearly always clutching an acorn
//  Poses: idle nibble cheer shout push tumble salute scared cling dance cry flex sit peek
// =====================================================================
const CREW_LW = 0.04;            // body / head outline (m)
const CREW_LLW = 0.034;          // limb outline (m)
const CREW_LIMB = 0.072;         // limb thickness (m)
const CREW_PAW = 0.046;          // paw radius (m)
const CREW_FOOT = [0.058, 0.03]; // foot half-length / half-height (m)
const CREW_HK = 0.2;             // head unit -> m (the captain's is 0.58)
const CREW_HIP = -0.1;           // pivot for the upper-body lean and squash
const CREW_FEAT = 0.17;          // face stroke (head units)
const CREW_BLUSH = 'rgba(255,110,140,0.55)';
const CREW_HAT = '#9c6c3c';
const CREW_V = [
  { // 0 — tiny eager one
    by: -0.155, brx: 0.11, bry: 0.118, belly: [0.034, -0.132, 0.066, 0.078],
    hx: 0.02, hy: -0.372, puff: 0,
    sb: [-0.07, -0.2], sf: [0.075, -0.198], hb: [-0.045, -0.07], hf: [0.045, -0.07], fb: -0.05, ff: 0.055,
    tx: -0.07, ty: -0.085, tk: 0.33, fluff: 0,
    helm: [0.05, 0.47, -0.58, 1.6], acR: 0.056,
  },
  { // 1 — chubby munchy one
    by: -0.162, brx: 0.148, bry: 0.138, belly: [0.04, -0.14, 0.094, 0.098],
    hx: 0.03, hy: -0.39, puff: 0.5,
    sb: [-0.095, -0.21], sf: [0.105, -0.205], hb: [-0.065, -0.065], hf: [0.065, -0.065], fb: -0.075, ff: 0.08,
    tx: -0.1, ty: -0.15, tk: 0.39, fluff: 1,
    helm: [0.0, 0.04, -0.05, 0.98], acR: 0.07,
  },
];
for (const V of CREW_V) {
  V.body = (p) => crewBodyShape(p, V.brx, V.bry, V.by);
  V.bellyP = (p) => { const b = V.belly; p.moveTo(b[0] + b[2], b[1]); p.ellipse(b[0], b[1], b[2], b[3], 0, 0, TAU); p.closePath(); };
}

function smooth01(u) { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); }
function easeOutBack(u) { u = clamp(u, 0, 1) - 1; return 1 + 2.7 * u * u * u + 1.7 * u * u; }
function lerpN(a, b, u) { return a + (b - a) * u; }

// egg-shaped body: narrow shoulders, round bottom
function crewBodyShape(p, rx, ry, cy) {
  p.moveTo(0, cy - ry);
  p.bezierCurveTo(rx * 0.7, cy - ry, rx, cy - ry * 0.25, rx, cy + ry * 0.18);
  p.bezierCurveTo(rx, cy + ry * 0.74, rx * 0.56, cy + ry, 0, cy + ry);
  p.bezierCurveTo(-rx * 0.56, cy + ry, -rx, cy + ry * 0.74, -rx, cy + ry * 0.18);
  p.bezierCurveTo(-rx, cy - ry * 0.25, -rx * 0.7, cy - ry, 0, cy - ry);
  p.closePath();
}

// The captain's S-curl tail, with a scalloped (fluffy) or spiky (fur on end) outline.
// mode 1 = scallops, 2 = spikes. Commander-local metres like tailShape.
function crewTailShape(p, wmul, mode) {
  const S = TAIL_S, N = 9, pts = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N, seg = u < 0.5 ? 0 : 1, t = seg ? (u - 0.5) * 2 : u * 2;
    pts.push(seg ? cubicPt(S[3], S[4], S[5], S[6], t) : cubicPt(S[0], S[1], S[2], S[3], t));
  }
  const L = [], R = [];
  for (let i = 0; i <= N; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(N, i + 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1]; const d = Math.hypot(tx, ty) || 1; tx /= d; ty /= d;
    const w = tailW(i / N) * wmul / 2;
    L.push([pts[i][0] - ty * w, pts[i][1] + tx * w]); R.push([pts[i][0] + ty * w, pts[i][1] - tx * w]);
  }
  const amt = mode === 2 ? 0.13 * wmul : 0.1 * wmul;
  const edge = (A, B, C0, C1) => {
    const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
    let nx = mx - (C0[0] + C1[0]) / 2, ny = my - (C0[1] + C1[1]) / 2;
    const d = Math.hypot(nx, ny) || 1; nx /= d; ny /= d;
    if (mode === 2) { p.lineTo(mx + nx * amt, my + ny * amt); p.lineTo(B[0], B[1]); }
    else p.quadraticCurveTo(mx + nx * amt * 2, my + ny * amt * 2, B[0], B[1]);
  };
  p.moveTo(L[0][0], L[0][1]);
  for (let i = 0; i < N; i++) edge(L[i], L[i + 1], pts[i], pts[i + 1]);
  // round, extra-fluffy tip
  const e = pts[N], q = pts[N - 1];
  let tx = e[0] - q[0], ty = e[1] - q[1]; const dd = Math.hypot(tx, ty) || 1; tx /= dd; ty /= dd;
  const w = tailW(1) * wmul / 2, tip = [e[0] + tx * w * 1.2, e[1] + ty * w * 1.2];
  edge(L[N], tip, e, e);
  edge(tip, R[N], e, e);
  for (let i = N; i > 0; i--) edge(R[i], R[i - 1], pts[i], pts[i - 1]);
  p.closePath();
}

// ---------------------------------------------------------------------
//  pose: every pose fills this one scratch object (no per-frame allocation)
// ---------------------------------------------------------------------
const CQ = {};
function crewHelmSlip(q, time, amt) {
  // v0's helmet slowly slides down over its eye… then gets shoved back up
  const ph = frac(time / 4.4 + 0.2);
  const slip = ph < 0.86 ? smooth01(ph / 0.86) : 1 - smooth01((ph - 0.86) / 0.14);
  q.helmRot -= 0.13 * slip * amt;
  q.helmDy += 0.12 * slip * amt;
}
function crewPump(time) {
  // two quick fist pumps every few seconds
  const ph = frac(time / 2.7);
  return ph < 0.42 ? Math.abs(Math.sin(ph / 0.42 * TAU)) : 0;
}
function crewHug(q, V) {
  // v1: acorn hugged against the belly, front paw over it
  q.acorn = 1; q.acx = V.brx * 0.62; q.acy = V.by - 0.005; q.acRot = -0.35;
  q.afx = q.acx + 0.012; q.afy = q.acy + 0.03; q.afex = q.sfx + 0.075; q.afey = q.sfy + 0.075; q.afL = 1;
}
function crewToMouth(q, V, u) {
  // move the hugged acorn (and the front paw) up to the mouth by u
  const mx = V.hx + 0.86 * CREW_HK, my = V.hy + 0.42 * CREW_HK;
  q.acx = lerpN(q.acx, mx + 0.03, u); q.acy = lerpN(q.acy, my + 0.02, u); q.acRot = lerpN(q.acRot, 0.5, u);
  q.afx = q.acx + 0.012; q.afy = q.acy + 0.035;
  q.afex = lerpN(q.afex, q.sfx + 0.11, u); q.afey = lerpN(q.afey, q.sfy + 0.03, u);
  if (u > 0.5) q.afL = 2;
}

function crewPose(q, pose, V, v, t, time, blink) {
  q.rot = 0; q.rx = 0; q.ry = 0; q.lean = 0; q.sqx = 1; q.sqy = 1;
  q.hx = 0; q.hy = 0; q.ht = 0;
  q.sbx = V.sb[0]; q.sby = V.sb[1]; q.sfx = V.sf[0]; q.sfy = V.sf[1];
  q.abx = q.sbx - 0.035; q.aby = q.sby + 0.135; q.abex = NaN; q.abey = 0; q.abL = 0;
  q.afx = q.sfx + 0.04; q.afy = q.sfy + 0.135; q.afex = NaN; q.afey = 0; q.afL = 1;
  q.bicep = 0;
  q.lbx = V.fb; q.lby = 0; q.lbA = 0; q.lfx = V.ff; q.lfy = 0; q.lfA = 0; q.legsFront = 0;
  q.eye = 'open'; q.mouth = 'w'; q.tilt = 0.3; q.browUp = 0; q.llx = 0.6; q.lly = 0.1;
  q.blink = blink; q.puff = V.puff; q.blush = 1;
  q.tailRot = 0; q.tailPuff = 0;
  q.helmDy = 0; q.helmRot = 0; q.spikes = 0;
  q.acorn = 0; q.acx = 0; q.acy = 0; q.acRot = 0;
  q.sweat = 0; q.tears = 0; q.stars = 0; q.sparkle = 0; q.spX = 0; q.spY = 0;
  q.crumbs = 0; q.shout = 0; q.note = 0; q.dust = 0; q.spin = 0;
  const HK = CREW_HK;
  switch (pose) {
    case 'nibble': {
      const chew = Math.abs(Math.sin(time * 9));
      q.hy = 0.006 * Math.sin(time * 18);
      q.puff = Math.min(1, V.puff + 0.35 + 0.3 * chew);
      q.mouth = 'munch';
      const mx = V.hx + 0.86 * HK, my = V.hy + 0.42 * HK;
      q.acorn = 1; q.acx = mx + 0.03; q.acy = my + 0.025 + 0.006 * chew; q.acRot = 0.45;
      q.afx = q.acx + 0.015; q.afy = q.acy + 0.04; q.afex = q.sfx + 0.1; q.afey = q.sfy + 0.04; q.afL = 2;
      q.sbx = V.sf[0] - 0.06; q.sby = V.sf[1] + 0.01;
      q.abx = q.acx - 0.035; q.aby = q.acy + 0.03; q.abex = q.sbx + 0.06; q.abey = q.sby + 0.07; q.abL = 2;
      if (v) { q.eye = 'happy'; q.tilt = -0.4; } else { q.llx = 1; q.lly = 0.7; }
      q.crumbs = 1;
      q.tailRot = 0.05 * Math.sin(time * 2.4);
      if (!v) crewHelmSlip(q, time, 1);
      break;
    }
    case 'cheer': {
      const T = 0.46, ph = frac(t / T), up = Math.sin(ph * PI);
      const land = Math.max(0, 1 - Math.min(ph, 1 - ph) * 7);
      q.ry = -0.14 * up;
      q.sqy = 1 - 0.13 * land + 0.05 * up; q.sqx = 1 + 0.1 * land - 0.03 * up;
      const wave = 0.03 * Math.sin(time * 17);
      q.abex = q.sbx - 0.11; q.abey = q.sby - 0.01; q.abx = q.sbx - 0.165; q.aby = q.sby - 0.2 + wave; q.abL = 0;
      q.afex = q.sfx + 0.15; q.afey = q.sfy - 0.02; q.afx = q.sfx + 0.22; q.afy = q.sfy - 0.22 - wave; q.afL = 1;
      q.lby = q.lfy = -0.05 * up; q.lbx -= 0.03 * up; q.lfx += 0.03 * up; q.lbA = 0.4 * up; q.lfA = 0.4 * up;
      q.eye = 'happy'; q.mouth = 'grin'; q.tilt = -0.5;
      q.tailRot = -0.14 * Math.cos(ph * TAU);
      q.helmDy = 0.1 * Math.cos(ph * TAU) - 0.03;
      if (v) { q.acorn = 1; q.acx = q.afx + 0.02; q.acy = q.afy - 0.065; q.acRot = 0.25; }
      break;
    }
    case 'shout': {
      const a = easeOutBack(t / 0.2);
      const ph = frac(t / 0.5), punch = ph < 0.1 ? ph / 0.1 : 1 - 0.4 * smooth01((ph - 0.1) / 0.9);
      q.lean = -0.12 + 0.34 * a;
      q.ht = -0.14 * a; q.hx = 0.015 * a;
      q.afx = q.sfx + 0.04 + 0.16 * punch * a; q.afy = q.sfy + 0.1 - 0.17 * a; q.afL = 2;
      q.abx = q.sbx - 0.1; q.aby = q.sby + 0.07; q.abex = q.sbx - 0.03; q.abey = q.sby + 0.1;
      q.lbx = V.fb - 0.035; q.lfx = V.ff + 0.04;
      q.eye = 'squeeze'; q.mouth = 'shout'; q.tilt = 1.7; q.browUp = -0.02;
      q.rx = Math.sin(time * 47) * 0.005 * a;
      q.shout = a;
      q.tailRot = -0.15 + 0.04 * Math.sin(time * 30);
      q.helmRot = 0.05 * a;
      break;
    }
    case 'push': {
      const ph = time * 13, s1 = Math.sin(ph), c1 = Math.cos(ph);
      q.lean = 0.62;
      q.ry = -0.012 * Math.abs(s1);
      q.ht = -0.42; q.hx = -0.005; q.hy = 0.012;
      // both paws out front (behind the head, so they peek out past the face)
      q.afx = q.sfx + 0.21; q.afy = q.sfy - 0.24 + 0.006 * s1; q.afex = q.sfx + 0.13; q.afey = q.sfy - 0.06; q.afL = 1;
      q.abx = q.sbx + 0.28; q.aby = q.sby - 0.28 - 0.006 * s1; q.abex = q.sbx + 0.17; q.abey = q.sby - 0.08;
      q.lbx = -0.1 + 0.1 * s1; q.lby = -0.055 * Math.max(0, c1); q.lbA = -0.5 * Math.max(0, c1);
      q.lfx = -0.08 - 0.1 * s1; q.lfy = -0.055 * Math.max(0, -c1); q.lfA = -0.5 * Math.max(0, -c1);
      q.eye = 'determined'; q.mouth = 'grit'; q.tilt = 1.4; q.llx = 1; q.lly = -0.3;
      q.tailRot = -0.4 + 0.07 * s1;
      q.dust = 1; q.sweat = 1;
      if (v) { q.acorn = 1; q.acx = V.hx + 0.9 * HK; q.acy = V.hy + 0.48 * HK; q.acRot = 1.2; q.mouth = 'munch'; }
      else { q.helmDy = 0.05; crewHelmSlip(q, time, 0.6); }
      break;
    }
    case 'tumble':
      q.spin = t * 12;
      q.eye = 'spiral'; q.mouth = 'o'; q.tilt = -0.8; q.stars = 1;
      break;
    case 'salute': {
      const a = easeOutBack((t - 0.05) / 0.2);
      const pre = 1 - smooth01(t / 0.1);
      q.sqy = 1 - 0.1 * pre + 0.04 * a; q.sqx = 1 + 0.06 * pre + 0.02 * a;
      q.lean = 0.14 * pre - 0.12 * a;
      q.ht = -0.07 * a;
      const bx = V.hx + (v ? 0.62 : 0.6) * HK, by = V.hy - (v ? 0.62 : 0.5) * HK;
      const rx = q.sfx + 0.04, ry = q.sfy + 0.135;
      q.afx = lerpN(rx, bx, a); q.afy = lerpN(ry, by, a);
      q.afex = lerpN(q.sfx + 0.07, q.sfx + 0.17, a); q.afey = lerpN(q.sfy + 0.08, q.sfy - 0.08, a); q.afL = a > 0.3 ? 2 : 1;
      q.abx = q.sbx - 0.01; q.aby = q.sby + 0.14;
      q.lbx = V.fb + 0.025; q.lfx = V.ff - 0.02;
      q.eye = a > 0.5 ? 'happy' : 'squeeze'; q.mouth = a > 0.5 ? 'smile' : 'grit'; q.tilt = -0.45; q.browUp = 0.04;
      q.tailRot = -0.1 * a + 0.04 * Math.sin(time * 3) * a;
      if (t > 0.12 && t < 0.62) { q.sparkle = 1 - Math.abs((t - 0.27) / 0.35); q.spX = bx + 0.1; q.spY = by - 0.06; }
      if (!v) {
        const re = smooth01((t - 1.3) / 2.2);   // straightened by the salute… then it slips again
        q.helmRot = 0.2 * a * (1 - re); q.helmDy = -0.12 * a * (1 - re);
      }
      break;
    }
    case 'scared': {
      q.rx = Math.sin(time * 61) * 0.011;
      q.lean = -0.14; q.sqy = 0.94; q.sqx = 1.03; q.ht = -0.06;
      q.afx = V.hx + 1.0 * HK; q.afy = V.hy + 0.42 * HK; q.afex = q.sfx + 0.12; q.afey = q.sfy + 0.03; q.afL = 2;
      q.abx = V.hx - 1.05 * HK; q.aby = V.hy + 0.4 * HK; q.abex = q.sbx - 0.07; q.abey = q.sby + 0.04;
      if (v) {
        q.acorn = 1; q.acx = V.brx * 0.5; q.acy = V.by - 0.06; q.acRot = -0.2;
        q.afx = q.acx + 0.02; q.afy = q.acy + 0.02; q.afex = q.sfx + 0.08; q.afey = q.sfy + 0.08; q.afL = 2;
      }
      q.lbx = V.fb + 0.025; q.lfx = V.ff - 0.02; q.lbA = -0.25; q.lfA = 0.25;
      q.eye = 'wide'; q.mouth = 'o'; q.tilt = -1.5; q.browUp = 0.1; q.llx = 0.3 + 0.4 * Math.sin(time * 5); q.lly = -0.1;
      q.tailPuff = 1; q.tailRot = -0.08 + 0.05 * Math.sin(time * 40);
      q.helmDy = -0.32 + 0.03 * Math.sin(time * 37); q.helmRot = 0.1 * Math.sin(time * 23); q.spikes = 1;
      q.sweat = 1;
      break;
    }
    case 'cling': {
      // hang from the grip point: the whole body swings below it
      q.rot = 0.13 * Math.sin(time * 3.3);
      // the helmet top hangs ~0.13 m under the grip; both arms reach up from behind the head
      q.rx = -0.01; q.ry = -(V.hy - 1.05 * HK - 0.13);
      q.sbx = V.hx - 0.08; q.sby = V.hy + 0.02; q.sfx = V.hx + 0.09; q.sfy = V.hy + 0.02;
      q.abx = -0.065 - q.rx; q.aby = -q.ry; q.abL = 0;
      q.afx = 0.07 - q.rx; q.afy = -q.ry; q.afL = 1;
      const k1 = time * 15;
      q.lbx = V.fb - 0.03 + 0.05 * Math.sin(k1); q.lby = 0.01 - 0.05 * Math.max(0, Math.sin(k1)); q.lbA = 0.7;
      q.lfx = V.ff + 0.02 - 0.05 * Math.sin(k1); q.lfy = 0.01 - 0.05 * Math.max(0, -Math.sin(k1)); q.lfA = 0.7;
      q.eye = 'wide'; q.mouth = 'O'; q.tilt = -1.6; q.browUp = 0.08; q.llx = 0.3; q.lly = 0.9;
      q.tailPuff = 1; q.tailRot = 0.25 + 0.3 * Math.sin(time * 6.5);
      q.sweat = 1;
      if (v) { q.acorn = 1; q.acx = V.hx + 0.9 * HK; q.acy = V.hy + 0.5 * HK; q.acRot = 1.2; q.mouth = 'munch'; }
      else q.helmRot = 0.06 * Math.sin(time * 6.5);
      break;
    }
    case 'dance': {
      const beat = time * TAU * 0.8, s1 = Math.sin(beat), c1 = Math.cos(beat);
      q.rx = 0.03 * s1; q.lean = -0.16 * s1; q.ht = 0.15 * s1;
      q.ry = -0.04 * Math.abs(c1); q.sqy = 1 + 0.04 * Math.abs(c1); q.sqx = 1 - 0.02 * Math.abs(c1);
      const u = (s1 + 1) / 2;
      q.afex = q.sfx + lerpN(0.07, 0.15, u); q.afey = q.sfy + lerpN(0.08, -0.02, u);
      q.afx = q.sfx + lerpN(0.1, 0.22, u); q.afy = q.sfy + lerpN(0.12, -0.22, u); q.afL = 1;
      q.abex = q.sbx + lerpN(-0.11, -0.05, u); q.abey = q.sby + lerpN(-0.01, 0.08, u);
      q.abx = q.sbx + lerpN(-0.165, -0.08, u); q.aby = q.sby + lerpN(-0.2, 0.12, u);
      q.lfy = -0.06 * Math.max(0, s1); q.lby = -0.06 * Math.max(0, -s1);
      q.lfA = -0.3 * Math.max(0, s1); q.lbA = 0.3 * Math.max(0, -s1);
      q.eye = 'happy'; q.mouth = 'grin'; q.tilt = -0.4;
      q.tailRot = 0.2 * s1;
      q.note = 1;
      q.helmRot = 0.08 * s1;
      if (v) { q.acorn = 1; q.acx = q.afx + 0.02; q.acy = q.afy - 0.06; q.acRot = 0.3 + 0.3 * s1; }
      break;
    }
    case 'cry': {
      const sob = Math.pow(Math.max(0, Math.sin(time * 6.5)), 4);
      q.ry = -0.015 * sob; q.sqy = 0.98 + 0.04 * sob; q.sqx = 1.02;
      q.lean = 0.03; q.ht = -0.16;
      q.afx = q.sfx + 0.075; q.afy = q.sfy + 0.12; q.abx = q.sbx - 0.08; q.aby = q.sby + 0.12;
      q.lfy = -0.035 * Math.max(0, Math.sin(time * 6.5)); q.lby = -0.035 * Math.max(0, -Math.sin(time * 6.5));
      q.eye = 'squeeze'; q.mouth = 'wail'; q.tilt = -1.7; q.browUp = 0.05;
      q.tears = 1; q.blush = 1.4;
      q.tailRot = 0.25;
      if (v) crewHug(q, V); else { q.helmDy = -0.08; q.helmRot = 0.12; }
      break;
    }
    case 'flex': {
      const pulse = Math.pow(Math.abs(Math.sin(time * 2.6)), 3);
      q.lean = -0.06; q.sqx = 1.03 + 0.02 * pulse; q.sqy = 1.02 + 0.02 * pulse;
      q.sfy += 0.03; q.sby += 0.03;
      q.afex = q.sfx + 0.19; q.afey = q.sfy + 0.02; q.afx = q.sfx + 0.2 - 0.01 * pulse; q.afy = q.sfy - 0.13 - 0.025 * pulse; q.afL = 2;
      q.abex = q.sbx - 0.18; q.abey = q.sby + 0.02; q.abx = q.sbx - 0.18 + 0.01 * pulse; q.aby = q.sby - 0.13 - 0.025 * pulse;
      q.bicep = 1 + 0.4 * pulse;
      q.lbx = V.fb - 0.035; q.lfx = V.ff + 0.035;
      q.eye = 'determined'; q.mouth = 'teeth'; q.tilt = 1.2; q.llx = 0.9; q.lly = -0.2;
      q.sparkle = 0.55 + 0.45 * Math.abs(Math.sin(time * 4.2)); q.spX = q.afx + 0.08; q.spY = q.afy - 0.1;
      q.tailRot = -0.06 + 0.05 * Math.sin(time * 2.6);
      q.helmRot = 0.06;
      break;
    }
    case 'sit': {
      q.sqy = 0.92; q.sqx = 1.05;
      q.ry = -(CREW_HIP + (V.by + V.bry - CREW_HIP) * q.sqy) + 0.012;
      const sw = time * 3.6;
      q.lfx = V.ff + 0.085 + 0.03 * Math.sin(sw); q.lfy = 0.07 - q.ry + 0.02 * Math.cos(sw); q.lfA = 0.55 + 0.25 * Math.sin(sw);
      q.lbx = V.fb + 0.13 + 0.03 * Math.sin(sw + PI); q.lby = 0.06 - q.ry + 0.02 * Math.cos(sw + PI); q.lbA = 0.55 + 0.25 * Math.sin(sw + PI);
      q.legsFront = 1;
      q.ht = 0.07 * Math.sin(time * 1.8); q.llx = 0.7; q.lly = 0.15;
      q.mouth = 'smile'; q.tilt = -0.2;
      q.tailRot = 0.06 * Math.sin(time * 1.8 + 1);
      q.afx = q.sfx + 0.08; q.afy = q.sfy + 0.12;
      q.abx = q.sbx - 0.06; q.aby = q.sby + 0.13;
      if (v) {
        crewHug(q, V);
        const ph = frac(time / 3.9 + 0.5), n = ph > 0.74 ? Math.sin((ph - 0.74) / 0.26 * PI) : 0;
        if (n > 0) { crewToMouth(q, V, n); q.puff = Math.min(1, V.puff + 0.4 * n); q.eye = 'happy'; q.mouth = 'munch'; }
      } else {
        const pump = crewPump(time + 1.1);
        if (pump > 0.02) {
          q.afex = q.sfx + 0.1 + 0.06 * pump; q.afey = q.sfy + 0.05 - 0.05 * pump;
          q.afx = q.sfx + 0.08 + 0.12 * pump; q.afy = q.sfy + 0.12 - 0.33 * pump;
          q.mouth = 'grin'; q.llx = 0.9; q.lly = -0.3;
        }
        crewHelmSlip(q, time, 1);
      }
      break;
    }
    case 'peek': {
      const g = frac(time / 1.7), gulp = g < 0.2 ? Math.sin(g / 0.2 * PI) : 0;
      q.lean = 0.5 + 0.03 * Math.sin(time * 2);
      q.ht = 0.22 + 0.08 * gulp; q.hy = 0.012 * gulp;
      q.rx = Math.sin(time * 43) * 0.004;
      q.abx = q.sbx - 0.15; q.aby = q.sby - 0.08; q.abex = q.sbx - 0.07; q.abey = q.sby + 0.0;
      q.afx = q.sfx + 0.08; q.afy = q.sfy + 0.11; q.afL = 1;
      q.lbx = V.fb - 0.075; q.lbA = -0.55; q.lby = -0.012; q.lfx = V.ff + 0.02;
      q.eye = 'wide'; q.mouth = 'gulp'; q.tilt = -1.4; q.browUp = 0.06; q.llx = 0.6; q.lly = 1;
      q.sweat = 1;
      q.tailRot = -0.5 + 0.05 * Math.sin(time * 21);
      if (v) crewHug(q, V);
      else { q.helmDy = 0.05; q.helmRot = -0.05; }
      break;
    }
    default: { // 'idle'
      const b = Math.sin(time * 3.2);
      q.sqy = 1 + 0.025 * b; q.sqx = 1 - 0.015 * b;
      const look = clamp(Math.sin(time * 0.73) + 0.45 * Math.sin(time * 1.9), -1, 1);
      q.llx = 0.85 * look; q.lly = 0.25 * Math.sin(time * 1.13);
      q.ht = -0.05 * look;
      q.tailRot = 0.07 * Math.sin(time * 2.1);
      if (v) {
        crewHug(q, V);
        const ph = frac(time / 3.7 + 0.3), n = ph > 0.72 ? Math.sin((ph - 0.72) / 0.28 * PI) : 0;
        if (n > 0) { crewToMouth(q, V, n); q.puff = Math.min(1, V.puff + 0.45 * n * (0.7 + 0.3 * Math.abs(Math.sin(time * 12)))); q.mouth = 'munch'; q.llx = 1; q.lly = 0.5; }
      } else {
        // fist pumps beside the face (arm behind the head so the face stays clear)
        const pump = crewPump(time);
        q.afex = q.sfx + 0.09 + 0.07 * pump; q.afey = q.sfy + 0.06 - 0.06 * pump;
        q.afx = q.sfx + 0.05 + 0.15 * pump; q.afy = q.sfy + 0.13 - 0.34 * pump;
        if (pump > 0.02) { q.mouth = 'grin'; q.ry = -0.025 * pump; q.llx = 0.9; q.lly = -0.4; q.tilt = 0.8; }
        crewHelmSlip(q, time, 1);
      }
    }
  }
  return q;
}

// ---------------------------------------------------------------------
//  parts
// ---------------------------------------------------------------------
// stubby limbs: polylines with round ends + paw blobs, outlined by a darker under-stroke
function crewArm(ctx, sx, sy, ex, ey, px, py) {
  ctx.moveTo(sx, sy);
  if (ex === ex) ctx.lineTo(ex, ey);
  ctx.lineTo(px, py);
}
function crewArms(ctx, P, q, which, col) {
  // which: bitmask 1 = back arm, 2 = front arm
  for (let pass = 0; pass < 2; pass++) {
    ctx.beginPath();
    if (which & 1) crewArm(ctx, q.sbx, q.sby, q.abex, q.abey, q.abx, q.aby);
    if (which & 2) crewArm(ctx, q.sfx, q.sfy, q.afex, q.afey, q.afx, q.afy);
    ctx.lineWidth = pass ? CREW_LIMB - CREW_LLW : CREW_LIMB + CREW_LLW;
    ctx.strokeStyle = pass ? col : P.line; ctx.stroke();
    ctx.beginPath();
    const r = CREW_PAW + (pass ? -CREW_LLW / 2 : CREW_LLW / 2);
    if (which & 1) { ctx.moveTo(q.abx + r, q.aby); ctx.arc(q.abx, q.aby, r, 0, TAU); }
    if (which & 2) {
      ctx.moveTo(q.afx + r, q.afy); ctx.arc(q.afx, q.afy, r, 0, TAU);
      if (q.bicep) {
        // flexed biceps on both arms
        const br = 0.036 * q.bicep + (pass ? -CREW_LLW / 2 : CREW_LLW / 2);
        const fx = q.sfx + 0.62 * (q.afex - q.sfx), fy = q.sfy + 0.62 * (q.afey - q.sfy) - 0.028;
        const bx = q.sbx + 0.62 * (q.abex - q.sbx), by = q.sby + 0.62 * (q.abey - q.sby) - 0.028;
        ctx.moveTo(fx + br, fy); ctx.arc(fx, fy, br, 0, TAU);
        ctx.moveTo(bx + br, by); ctx.arc(bx, by, br, 0, TAU);
      }
    }
    ctx.fillStyle = pass ? col : P.line; ctx.fill();
  }
}
// hip joint of a leg in the root frame (follows the upper-body lean and squash)
function crewHipPt(q, hx, hy, out) {
  const c = Math.cos(q.lean), s = Math.sin(q.lean);
  const x = hx * q.sqx, y = (hy - CREW_HIP) * q.sqy;
  out[0] = x * c - y * s; out[1] = CREW_HIP + x * s + y * c;
}
const _hipB = [0, 0], _hipF = [0, 0];
function crewLegs(ctx, P, V, q, which) {
  crewHipPt(q, V.hb[0], V.hb[1], _hipB); crewHipPt(q, V.hf[0], V.hf[1], _hipF);
  const fw = CREW_FOOT[0], fh = CREW_FOOT[1];
  for (let pass = 0; pass < 2; pass++) {
    const e = pass ? -CREW_LLW / 2 : CREW_LLW / 2;
    for (let i = 0; i < 2; i++) {
      if (!(which & (1 << i))) continue;
      const hp = i ? _hipF : _hipB, fx = i ? q.lfx : q.lbx, fy = i ? q.lfy : q.lby, fa = i ? q.lfA : q.lbA;
      // ankle = foot centre: the sole touches (fx, fy) when the foot is flat
      const ax = fx + 0.012, ay = fy - fh - CREW_LLW / 2;
      const col = pass ? (i ? P.fur : P.furD) : P.line;
      ctx.beginPath(); ctx.moveTo(hp[0], hp[1]); ctx.lineTo(ax, ay);
      ctx.lineWidth = CREW_LIMB * 0.92 + 2 * e; ctx.strokeStyle = col; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(ax + Math.cos(fa) * 0.018, ay + Math.sin(fa) * 0.018, fw + e, fh + e, fa, 0, TAU);
      ctx.fillStyle = col; ctx.fill();
    }
  }
}
function drawCrewTail(ctx, P, V, q, lw) {
  let outer, inner;
  if (q.tailPuff) outer = V.fluff ? P2('crew:tailSpk1', (p) => crewTailShape(p, 1.55, 2)) : P2('crew:tailSpk0', (p) => crewTailShape(p, 1.35, 2));
  else outer = V.fluff ? P2('crew:tailFluff', (p) => crewTailShape(p, 1.3, 1)) : P2('cap:tail', (p) => tailShape(p, 1));
  if (V.fluff || q.tailPuff) inner = P2('crew:tailIn', (p) => tailShape(p, 0.62));
  else inner = P2('cap:tailIn', (p) => tailShape(p, 0.42));
  const k = V.tk;
  ctx.save();
  ctx.translate(V.tx, V.ty - (q.tailPuff ? 0.045 : 0)); ctx.rotate(q.tailRot); ctx.scale(k, k); ctx.translate(-TAIL_S[0][0], -TAIL_S[0][1]);
  ctx.fillStyle = P.tail; ctx.fill(outer);
  ctx.save(); ctx.translate(0.05, -0.04); ctx.fillStyle = P.tailL; ctx.fill(inner); ctx.restore();
  ctx.strokeStyle = P.line; ctx.lineWidth = lw / k; ctx.stroke(outer);
  ctx.restore();
}
function drawCrewBody(ctx, P, V, v, gx, gy) {
  const body = P2('crew:body' + v, V.body);
  ctx.fillStyle = volFill(ctx, 'crewb' + v + P.fur + P.furD + (gx > 0 ? 'r' : 'l'), P.fur, P.furD, gx, gy, 0, V.by, Math.max(V.brx, V.bry) * 1.05); ctx.fill(body);
  ctx.fillStyle = P.cream; ctx.fill(P2('crew:belly' + v, V.bellyP));
  ctx.strokeStyle = P.line; ctx.lineWidth = CREW_LW; ctx.stroke(body);
}
function drawCrewAcorn(ctx, x, y, r, rot) {
  const N = NUT.acorn;
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot); ctx.scale(r, r);
  ctx.beginPath(); ctx.moveTo(0.02, -0.82); ctx.quadraticCurveTo(0.04, -1.12, 0.26, -1.26);
  ctx.strokeStyle = N.o; ctx.lineWidth = 0.32; ctx.stroke();
  const body = P2('nut:acorn', acornBodyPath), cap = P2('nut:acorncap', acornCapPath);
  ctx.fillStyle = N.c; ctx.fill(body);
  ctx.beginPath(); ctx.ellipse(-0.36, 0.14, 0.15, 0.3, 0.3, 0, TAU); ctx.fillStyle = 'rgba(255,236,200,0.7)'; ctx.fill();
  ctx.strokeStyle = N.o; ctx.lineWidth = 0.03 / r; ctx.stroke(body);
  ctx.fillStyle = N.acc; ctx.fill(cap); ctx.stroke(cap);
  ctx.restore();
}

// --- head (head-unit space, facing +x; same paths as the captain's head)
const CREW_EYES = [[0.1, -0.03, 1], [0.6, -0.05, 0.9]];
function crewMouthAnchor(m) {
  // where the buck tooth hangs from, per mouth
  switch (m) {
    case 'smile': return 0.385;
    case 'grin': return 0.3;
    case 'shout': return 0.28;
    case 'O': return 0.29;
    case 'o': return 0.31;
    case 'wail': return 0.33;
    case 'gulp': return 0.355;
    default: return 0.335;
  }
}
function crewFace(ctx, P, v, q, time) {
  const ink = P.ink, lx = q.llx * 0.07, ly = q.lly * 0.06;
  let eye = q.eye;
  if ((eye === 'open' || eye === 'wide' || eye === 'determined') && q.blink > 0.55) eye = 'closed';
  const bk = 1 - q.blink * 0.75;
  // --- fills: eyes, nose, open mouths
  ctx.beginPath();
  if (eye === 'open' || eye === 'determined') {
    for (const e of CREW_EYES) {
      const rx = 0.2 * e[2], ry = 0.26 * e[2] * bk, cx = e[0] + lx, cy = e[1] + ly;
      if (eye === 'determined') { ctx.moveTo(cx + rx, cy - ry * 0.12); ctx.ellipse(cx, cy - ry * 0.12, rx, ry * 0.95, 0, -0.18, PI + 0.18); ctx.closePath(); }
      else { ctx.moveTo(cx + rx, cy); ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU); }
    }
  }
  ctx.moveTo(1.01, 0.15); ctx.ellipse(0.92, 0.15, 0.1, 0.075, 0.2, 0, TAU);
  ctx.fillStyle = ink; ctx.fill();
  if (eye === 'wide') {
    ctx.beginPath();
    for (const e of CREW_EYES) { const rx = 0.21 * e[2], ry = 0.28 * e[2]; ctx.moveTo(e[0] + rx, e[1]); ctx.ellipse(e[0], e[1], rx, ry, 0, 0, TAU); }
    ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 0.1; ctx.stroke();
    ctx.beginPath();
    for (const e of CREW_EYES) { const px = e[0] + lx * 1.3, py = e[1] + ly * 1.5, r = 0.095 * e[2]; ctx.moveTo(px + r, py); ctx.arc(px, py, r, 0, TAU); }
    ctx.fillStyle = ink; ctx.fill();
  }
  // glossy highlights
  if (eye === 'open' || eye === 'determined') {
    ctx.beginPath();
    for (const e of CREW_EYES) {
      const cx = e[0] + lx, cy = e[1] + ly, r = 0.085 * e[2];
      const hy = eye === 'determined' ? cy - 0.02 : cy - 0.1 * bk;
      ctx.moveTo(cx - 0.06 + r, hy); ctx.arc(cx - 0.06, hy, r, 0, TAU);
      if (eye === 'open' && bk > 0.5) { ctx.moveTo(cx + 0.08 + 0.04, cy + 0.1); ctx.arc(cx + 0.08, cy + 0.1, 0.04, 0, TAU); }
    }
    ctx.fillStyle = '#ffffff'; ctx.fill();
  }
  // open mouths
  const m = q.mouth;
  if (m === 'grin' || m === 'shout' || m === 'O' || m === 'o' || m === 'wail') {
    ctx.beginPath();
    crewMouthPath(ctx, m, time);
    ctx.fillStyle = '#6a1a1a'; ctx.fill();
    if (m !== 'o') {
      ctx.save(); ctx.clip();
      ctx.beginPath();
      if (m === 'shout') ctx.ellipse(0.78, 0.74, 0.2, 0.13, 0, 0, TAU);
      else if (m === 'O') ctx.ellipse(0.8, 0.62, 0.11, 0.08, 0, 0, TAU);
      else ctx.ellipse(0.8, 0.6, 0.13, 0.08, 0, 0, TAU);
      ctx.fillStyle = '#ff7a92'; ctx.fill();
      ctx.restore();
    }
  } else if (m === 'grit' || m === 'teeth') {
    ctx.beginPath();
    crewMouthPath(ctx, m, time);
    ctx.fillStyle = '#ffffff'; ctx.fill();
  }
  // --- strokes: brows, line eyes, mouth lines
  const tl = q.tilt, yb = -0.4 - q.browUp;
  ctx.beginPath();
  browPath(ctx, 0.26, yb + 0.075 * tl, 0.2, -0.08, yb - 0.075 * tl, 0.12, P.face.bend);
  browPath(ctx, 0.46, yb + 0.075 * tl - 0.02, 0.19, 0.76, yb - 0.07 * tl - 0.03, 0.11, P.face.bend);
  fillBrows(ctx, ink, 0.04);
  ctx.beginPath();
  for (let i = 0; i < 2; i++) {
    const e = CREW_EYES[i], cx = e[0], cy = e[1], d = i ? -1 : 1, s = e[2];
    if (eye === 'closed') { ctx.moveTo(cx - 0.17 * s, cy); ctx.quadraticCurveTo(cx, cy + 0.15, cx + 0.17 * s, cy); }
    else if (eye === 'happy') { ctx.moveTo(cx - 0.17 * s, cy + 0.07); ctx.quadraticCurveTo(cx, cy - 0.18, cx + 0.17 * s, cy + 0.07); }
    else if (eye === 'squeeze') { ctx.moveTo(cx - d * 0.16 * s, cy - 0.15); ctx.lineTo(cx + d * 0.13 * s, cy); ctx.lineTo(cx - d * 0.16 * s, cy + 0.15); }
    else if (eye === 'spiral') {
      for (let j = 0; j <= 12; j++) {
        const u = j / 12, a = time * 8 * d + u * TAU * 1.7, rr = 0.015 + u * 0.18 * s;
        if (j) ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); else ctx.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
      }
    }
  }
  if (m === 'w' || m === 'munch') { ctx.moveTo(0.68, 0.32); ctx.quadraticCurveTo(0.745, 0.42, 0.81, 0.32); ctx.quadraticCurveTo(0.875, 0.42, 0.94, 0.32); }
  else if (m === 'smile') { ctx.moveTo(0.62, 0.28); ctx.quadraticCurveTo(0.8, 0.52, 0.99, 0.25); }
  else if (m === 'gulp') { ctx.moveTo(0.64, 0.36); ctx.quadraticCurveTo(0.69, 0.28, 0.74, 0.36); ctx.quadraticCurveTo(0.79, 0.44, 0.84, 0.36); ctx.quadraticCurveTo(0.89, 0.28, 0.95, 0.35); }
  else if (m !== 'o') crewMouthPath(ctx, m, time);
  if (m === 'grit') { ctx.moveTo(0.63, 0.35); ctx.lineTo(0.97, 0.33); ctx.moveTo(0.75, 0.27); ctx.lineTo(0.75, 0.43); ctx.moveTo(0.86, 0.26); ctx.lineTo(0.86, 0.42); }
  else if (m === 'teeth') { ctx.moveTo(0.62, 0.34); ctx.quadraticCurveTo(0.8, 0.38, 0.99, 0.3); }
  ctx.strokeStyle = ink; ctx.lineWidth = CREW_FEAT; ctx.stroke();
  // the one big buck tooth (variant 0)
  if (v === 0 && m !== 'grit' && m !== 'teeth' && m !== 'munch') {
    const ty = crewMouthAnchor(m), tx = m === 'shout' ? 0.74 : 0.8;
    ctx.beginPath();
    ctx.moveTo(tx - 0.075, ty - 0.02); ctx.lineTo(tx - 0.075, ty + 0.13); ctx.quadraticCurveTo(tx - 0.075, ty + 0.17, tx - 0.035, ty + 0.17);
    ctx.lineTo(tx + 0.035, ty + 0.17); ctx.quadraticCurveTo(tx + 0.075, ty + 0.17, tx + 0.075, ty + 0.13); ctx.lineTo(tx + 0.075, ty - 0.02);
    ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 0.1; ctx.stroke();
  }
}
function crewMouthPath(ctx, m, time) {
  if (m === 'grin') { ctx.moveTo(0.6, 0.27); ctx.quadraticCurveTo(0.8, 0.33, 1.0, 0.23); ctx.quadraticCurveTo(0.98, 0.64, 0.8, 0.64); ctx.quadraticCurveTo(0.6, 0.6, 0.6, 0.27); ctx.closePath(); }
  else if (m === 'shout') { ctx.moveTo(0.48, 0.24); ctx.quadraticCurveTo(0.76, 0.3, 1.06, 0.16); ctx.quadraticCurveTo(1.1, 0.86, 0.76, 0.88); ctx.quadraticCurveTo(0.44, 0.86, 0.48, 0.24); ctx.closePath(); }
  else if (m === 'O') { const w = 1 + 0.08 * Math.sin(time * 30); ctx.moveTo(0.95, 0.46); ctx.ellipse(0.8, 0.46, 0.15 * w, 0.19 / w, 0, 0, TAU); ctx.closePath(); }
  else if (m === 'o') { ctx.moveTo(0.91, 0.42); ctx.ellipse(0.82, 0.42, 0.09, 0.11, 0, 0, TAU); ctx.closePath(); }
  else if (m === 'wail') {
    const w = 0.045 * Math.sin(time * 24);
    ctx.moveTo(0.6, 0.36); ctx.quadraticCurveTo(0.68, 0.27 + w, 0.79, 0.33); ctx.quadraticCurveTo(0.9, 0.39 - w, 0.99, 0.29);
    ctx.quadraticCurveTo(1.0, 0.7, 0.8, 0.7); ctx.quadraticCurveTo(0.6, 0.7, 0.6, 0.36); ctx.closePath();
  }
  else if (m === 'grit') { roundRectPath(ctx, 0.62, 0.26, 0.36, 0.17, 0.06); }
  else if (m === 'teeth') { ctx.moveTo(0.6, 0.27); ctx.quadraticCurveTo(0.8, 0.32, 1.0, 0.23); ctx.quadraticCurveTo(0.97, 0.52, 0.8, 0.52); ctx.quadraticCurveTo(0.62, 0.5, 0.6, 0.27); ctx.closePath(); }
}
function drawCrewHelmet(ctx, P, V, q, lw) {
  const H = V.helm, k = H[3];
  ctx.save();
  ctx.translate(H[0], H[1] - 0.6 + q.helmDy); ctx.rotate(H[2] + q.helmRot); ctx.scale(k, k); ctx.translate(0, 0.6);
  const cap = P2('cap:cap', capPath);
  ctx.fillStyle = CREW_HAT; ctx.fill(cap);
  ctx.fillStyle = P.team; ctx.fill(P2('cap:band', bandPath));
  ctx.strokeStyle = P.line; ctx.lineWidth = lw / k; ctx.stroke(P2('cap:hatOL', hatOutlinePath));
  ctx.restore();
}
function drawCrewHead(ctx, P, V, v, q, gx, gy, time) {
  const lw = CREW_LW / CREW_HK;
  if (q.spikes) {
    // fur standing on end under the popped-up helmet
    ctx.beginPath();
    ctx.moveTo(-0.46, -0.84); ctx.lineTo(-0.36, -1.22); ctx.lineTo(-0.18, -0.94); ctx.lineTo(-0.02, -1.3);
    ctx.lineTo(0.14, -0.95); ctx.lineTo(0.34, -1.2); ctx.lineTo(0.44, -0.84); ctx.closePath();
    ctx.fillStyle = P.fur; ctx.fill(); ctx.strokeStyle = P.line; ctx.lineWidth = lw; ctx.stroke();
  }
  drawSquirrelHead(ctx, P, gx, gy, lw, q.puff);
  const pq = Math.round(clamp(q.puff, 0, 1) * 6) / 6, bs = (1 + 0.5 * pq) * q.blush;
  if (!P.cheek && bs > 0.01) {
    ctx.beginPath();
    ctx.moveTo(-0.42 + 0.21 * bs, 0.5); ctx.ellipse(-0.42, 0.5, 0.21 * bs, 0.12 * bs, 0, 0, TAU);
    ctx.fillStyle = CREW_BLUSH; ctx.fill();
  }
  crewFace(ctx, P, v, q, time);
  drawCrewHelmet(ctx, P, V, q, lw);
}

// --- little effects (local metres unless noted)
function crewDrop(ctx, x, y, s, fill, line) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.beginPath(); ctx.moveTo(0, -1); ctx.quadraticCurveTo(0.55, -0.15, 0.55, 0.22); ctx.arc(0, 0.22, 0.55, 0, PI); ctx.quadraticCurveTo(-0.55, -0.15, 0, -1); ctx.closePath();
  ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = line; ctx.lineWidth = 0.022 / s; ctx.stroke();
  ctx.restore();
}
function crewSparkle(ctx, x, y, r, rot) {
  if (r <= 0.005) return;
  ctx.beginPath(); starPath(ctx, x, y, r, r * 0.32, 4, rot);
  ctx.fillStyle = '#fff6b0'; ctx.fill(); ctx.strokeStyle = '#d08a10'; ctx.lineWidth = 0.016; ctx.stroke();
}
function crewTears(ctx, time) {
  // head-unit space: two comic fountains arcing out of the squeezed eyes
  const w = Math.sin(time * 19) * 0.05;
  ctx.beginPath();
  ctx.moveTo(-0.05, 0.08); ctx.quadraticCurveTo(-0.5, 0.0 + w, -0.66, 0.95);
  ctx.moveTo(0.72, 0.06); ctx.quadraticCurveTo(1.18, -0.02 - w, 1.3, 0.92);
  ctx.strokeStyle = '#2f79ad'; ctx.lineWidth = 0.34; ctx.stroke();
  ctx.strokeStyle = '#a8e0ff'; ctx.lineWidth = 0.2; ctx.stroke();
  for (let i = 0; i < 2; i++) {
    const ph = frac(time * 2.2 + i * 0.5);
    ctx.save(); ctx.globalAlpha = ph < 0.75 ? 1 : (1 - ph) * 4;
    crewDrop(ctx, -0.7 - ph * 0.12, 1.0 + ph * 0.7, 0.12, '#a8e0ff', '#2f79ad');
    crewDrop(ctx, 1.34 + ph * 0.12, 0.98 + ph * 0.7, 0.12, '#a8e0ff', '#2f79ad');
    ctx.restore();
  }
}
function crewStars(ctx, x, y, time) {
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const a = time * 5 + i * TAU / 3;
    starPath(ctx, x + Math.cos(a) * 0.22, y + Math.sin(a) * 0.07, 0.065, 0.028, 5, a * 0.5);
  }
  ctx.fillStyle = '#ffd83a'; ctx.fill(); ctx.strokeStyle = '#b07a00'; ctx.lineWidth = 0.014; ctx.stroke();
}
function crewNote(ctx, x, y, time) {
  const ph = frac(time * 0.7);
  ctx.save();
  ctx.translate(x + Math.sin(ph * TAU) * 0.04, y - ph * 0.22); ctx.rotate(0.25 * Math.sin(time * 3));
  ctx.globalAlpha = ph < 0.7 ? 1 : (1 - ph) / 0.3;
  ctx.beginPath(); ctx.ellipse(0, 0, 0.042, 0.032, -0.4, 0, TAU);
  ctx.moveTo(0.036, -0.012); ctx.lineTo(0.036, -0.15); ctx.quadraticCurveTo(0.08, -0.12, 0.09, -0.07);
  ctx.strokeStyle = '#2b1a12'; ctx.lineWidth = 0.022; ctx.stroke(); ctx.fillStyle = '#2b1a12'; ctx.fill();
  ctx.restore();
}

// tumble: curled into a tail-wrapped ball, spinning about a centre 0.3 m above the anchor
function drawCrewBall(ctx, P, V, v, q, f, time) {
  const R = v ? 0.27 : 0.25;
  ctx.save();
  ctx.translate(0, -0.3); ctx.rotate(q.spin);
  const a = -q.spin;
  const gx = LIGHT_X * f * Math.cos(a) - LIGHT_Y * Math.sin(a), gy = LIGHT_X * f * Math.sin(a) + LIGHT_Y * Math.cos(a);
  // the tail coiled right round the ball
  ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU);
  ctx.fillStyle = P.tail; ctx.fill();
  ctx.beginPath();
  for (let j = 0; j <= 18; j++) { const u = j / 18, an = PI * 0.6 + u * TAU * 1.05, rr = R * (0.88 - u * 0.5); if (j) ctx.lineTo(Math.cos(an) * rr, Math.sin(an) * rr); else ctx.moveTo(Math.cos(an) * rr, Math.sin(an) * rr); }
  ctx.strokeStyle = P.tailL; ctx.lineWidth = 0.05; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.strokeStyle = P.line; ctx.lineWidth = CREW_LW; ctx.stroke();
  // tucked paws and feet
  ctx.beginPath();
  for (const p of [[0.14, 0.14, CREW_PAW], [0.04, 0.2, CREW_PAW], [-0.08, 0.2, 0.05]]) { ctx.moveTo(p[0] + p[2], p[1]); ctx.arc(p[0], p[1], p[2], 0, TAU); }
  ctx.fillStyle = P.fur; ctx.fill(); ctx.strokeStyle = P.line; ctx.lineWidth = CREW_LLW; ctx.stroke();
  // head on the front of the ball
  ctx.save();
  ctx.translate(0.05, -0.04); ctx.rotate(0.15); ctx.scale(CREW_HK * 0.95, CREW_HK * 0.95);
  drawCrewHead(ctx, P, V, v, q, gx, gy, time);
  ctx.restore();
  // speed swooshes
  ctx.beginPath(); ctx.arc(0, 0, R + 0.09, -2.4, -1.2); ctx.moveTo(Math.cos(0.7) * (R + 0.09), Math.sin(0.7) * (R + 0.09)); ctx.arc(0, 0, R + 0.09, 0.7, 1.9);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 0.03; ctx.stroke();
  ctx.restore();
  crewStars(ctx, 0, -0.3 - R - 0.13, time);
}

/**
 * One 깡단 crew squirrel. (x, y) render space: where its feet touch the ground
 * ('cling': the grip point of its paws; 'sit': its bottom).
 * s = { team: 0|1, variant: 0|1, facing: 1|-1, pose, t, time, blink }
 *   t = seconds since this pose started, time = global clock, blink 0..1
 */
export function drawCrew(ctx, x, y, s) {
  s = s || EMPTY;
  const f = s.facing < 0 ? -1 : 1;
  const team = s.team ? 1 : 0, v = s.variant ? 1 : 0;
  const P = capPal(team, s.who), V = CREW_V[v];
  const time = +s.time || 0, t = Math.max(0, +s.t || 0);
  const pose = s.pose || 'idle';
  const q = crewPose(CQ, pose, V, v, t, time, clamp(+s.blink || 0, 0, 1));
  ctx.save();
  ctx.translate(x, y); ctx.scale(f, 1);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (pose === 'tumble') { drawCrewBall(ctx, P, V, v, q, f, time); ctx.restore(); return; }
  if (q.rot) ctx.rotate(q.rot);
  ctx.translate(q.rx, q.ry);
  // light direction in the upper-body frame
  const ab = q.rot + q.lean, ca = Math.cos(ab), sa = Math.sin(ab);
  const lx0 = LIGHT_X * f, gx = lx0 * ca + LIGHT_Y * sa, gy = -lx0 * sa + LIGHT_Y * ca;
  const upper = () => {
    ctx.translate(0, CREW_HIP); ctx.rotate(q.lean); ctx.scale(q.sqx, q.sqy); ctx.translate(0, -CREW_HIP);
  };
  // back layer: tail, back limbs
  ctx.save(); upper();
  drawCrewTail(ctx, P, V, q, CREW_LW);
  if (q.abL === 0) crewArms(ctx, P, q, 1, P.furD);
  ctx.restore();
  crewLegs(ctx, P, V, q, q.legsFront ? 1 : 3);
  // body, head, front limbs
  ctx.save(); upper();
  drawCrewBody(ctx, P, V, v, gx, gy);
  if (q.legsFront) { ctx.restore(); crewLegs(ctx, P, V, q, 2); ctx.save(); upper(); }
  if (q.afL === 1) crewArms(ctx, P, q, 2, P.fur);
  if (q.abL === 1) crewArms(ctx, P, q, 1, P.furD);
  ctx.save();
  ctx.translate(V.hx + q.hx, V.hy + q.hy + 0.1); ctx.rotate(q.ht); ctx.translate(0, -0.1);
  ctx.scale(CREW_HK, CREW_HK);
  const hc = Math.cos(q.ht), hs = Math.sin(q.ht);
  drawCrewHead(ctx, P, V, v, q, gx * hc + gy * hs, -gx * hs + gy * hc, time);
  if (q.tears) crewTears(ctx, time);
  if (q.sweat) {
    const ph = frac(time * 0.9);
    ctx.save(); ctx.globalAlpha = ph < 0.8 ? 1 : (1 - ph) * 5;
    crewDrop(ctx, -0.95 - ph * 0.25, -0.5 + ph * 0.35, 0.22, '#bfeaff', '#2f79ad');
    ctx.restore();
  }
  if (q.shout > 0.2) {
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const an = -0.55 + i * 0.5, L = 0.28 + 0.12 * frac(time * 7 + i * 0.37), r0 = 0.5;
      const cx = 1.0 + Math.cos(an) * r0, cy = 0.5 + Math.sin(an) * r0;
      ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(an) * L, cy + Math.sin(an) * L);
    }
    ctx.strokeStyle = P.ink; ctx.lineWidth = 0.15; ctx.stroke();
  }
  ctx.restore();
  if (q.abL === 2) crewArms(ctx, P, q, 1, P.furD);
  if (q.acorn) drawCrewAcorn(ctx, q.acx, q.acy, V.acR, q.acRot);
  if (q.afL === 2) crewArms(ctx, P, q, 2, P.fur);
  if (q.crumbs) {
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const ph = frac(time * 1.4 + i / 3), cx = q.acx - 0.02 + (hash(i, Math.floor(time * 1.4 + i / 3)) - 0.5) * 0.08 + ph * 0.03, cy = q.acy + 0.06 + ph * ph * 0.24;
      ctx.moveTo(cx + 0.016, cy); ctx.arc(cx, cy, 0.016, 0, TAU);
    }
    ctx.fillStyle = '#a5622c'; ctx.fill();
  }
  if (q.sparkle > 0) crewSparkle(ctx, q.spX, q.spY, 0.085 * q.sparkle, time * 2);
  ctx.restore();
  if (q.dust) {
    ctx.beginPath();
    for (let i = 0; i < 2; i++) {
      const ph = frac(time * 2.6 + i * 0.5), r = 0.025 + ph * 0.05;
      const cx = -0.16 - ph * 0.16 - i * 0.04, cy = -0.03 - ph * 0.05;
      ctx.moveTo(cx + r, cy); ctx.arc(cx, cy, r, 0, TAU);
    }
    ctx.fillStyle = 'rgba(214,190,150,0.75)'; ctx.fill();
  }
  if (q.note) crewNote(ctx, 0.22, -0.66, time);
  ctx.restore();
}

// UI icon: one crew member centred and scaled to fit. Per pose: the frame to show (t, time) and the
// measured bounds of each variant [x0, y0, x1, y1] (crew metres, all frames of the pose).
const CREW_ICON = {
  idle:   [0,    0.28, [-0.4, -0.75, 0.26, 0],     [-0.56, -0.91, 0.32, 0]],
  nibble: [0.5,  0.3,  [-0.4, -0.72, 0.3, 0.02],   [-0.56, -0.89, 0.33, 0.02]],
  cheer:  [0.23, 0.4,  [-0.48, -0.88, 0.39, 0],    [-0.63, -1.08, 0.48, 0]],
  shout:  [0.6,  0.2,  [-0.49, -0.72, 0.47, 0.01], [-0.63, -0.91, 0.48, 0.02]],
  push:   [0,    0.1,  [-0.43, -0.74, 0.49, 0],    [-0.46, -0.96, 0.52, 0.02]],
  tumble: [0.35, 0.3,  [-0.39, -0.82, 0.39, 0.1],  [-0.39, -0.84, 0.39, 0.1]],
  salute: [0.6,  0.6,  [-0.49, -0.75, 0.33, 0.02], [-0.64, -0.85, 0.31, 0.03]],
  scared: [0.3,  0.25, [-0.53, -0.69, 0.27, 0.03], [-0.68, -0.86, 0.25, 0.02]],
  cling:  [0,    0.0,  [-0.51, -0.09, 0.28, 0.75], [-0.63, -0.28, 0.35, 0.77]],
  dance:  [0.3,  0.3,  [-0.43, -1.06, 0.4, 0.01],  [-0.57, -1.06, 0.4, 0.01]],
  cry:    [0.3,  0.15, [-0.34, -0.75, 0.36, 0],    [-0.48, -0.94, 0.38, 0]],
  flex:   [0.3,  0.3,  [-0.47, -0.74, 0.43, 0],    [-0.61, -0.89, 0.47, 0.01]],
  sit:    [0.3,  0.3,  [-0.42, -0.61, 0.29, 0.11], [-0.58, -0.78, 0.34, 0.11]],
  peek:   [0.3,  0.3,  [-0.4, -0.7, 0.5, 0.05],    [-0.53, -0.93, 0.52, 0.02]],
};
export function drawCrewIcon(canvas, team, variant, pose = 'cheer') {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (!CREW_ICON[pose]) pose = 'idle';
  const v = variant ? 1 : 0, A = CREW_ICON[pose], B = A[2 + v];
  const k = Math.min(w / (B[2] - B[0]), h / (B[3] - B[1])) * 0.94;
  ctx.setTransform(k, 0, 0, k, w / 2 - (B[0] + B[2]) / 2 * k, h / 2 - (B[1] + B[3]) / 2 * k);
  drawCrew(ctx, 0, 0, { team: team ? 1 : 0, variant: v, facing: 1, pose, t: A[0], time: A[1], blink: 0 });
  ctx.restore();
}
