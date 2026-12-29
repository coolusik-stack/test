// What each nut does, as a two-second loop on a small canvas: the tip over the pouch and the help
// cards show it instead of telling it.
import * as Art from './art.js';

const TAU = Math.PI * 2, G = 150;
const W = 176, H = 92, GY = 74; // the little stage, and where its ground is
const lerp = (a, b, k) => a + (b - a) * k;

function stage(x, holes = []) {
  const s = x.createLinearGradient(0, 0, 0, H);
  s.addColorStop(0, '#8fd4ff');
  s.addColorStop(1, '#e6f7ff');
  x.fillStyle = s;
  x.fillRect(0, 0, W, H);
  x.fillStyle = '#8a5a34';
  x.fillRect(0, GY, W, H - GY);
  x.fillStyle = '#6fc23f';
  x.fillRect(0, GY - 3, W, 6);
  x.fillStyle = '#c8ecff';
  for (const [hx, hy, r] of holes) { x.beginPath(); x.arc(hx, hy, r, 0, TAU); x.fill(); }
}

function boom(x, px, py, k, R) {
  if (k <= 0 || k >= 1) return;
  for (const [c, m] of [['#ff8a2a', 1], ['#ffd84a', 0.66], ['#fffbe0', 0.34]]) { x.globalAlpha = 1 - k * k; x.fillStyle = c; x.beginPath(); x.arc(px, py, R * m * (0.4 + 0.75 * Math.sqrt(k)), 0, TAU); x.fill(); }
  x.globalAlpha = 1;
}

const target = (x, tx, hit) => { try { Art.drawCaptainIcon(target.cv, 1, null); x.save(); x.translate(tx, GY - 13); x.rotate(hit * 0.5); x.drawImage(target.cv, -13, -13, 26, 26); x.restore(); } catch (e) { /* art not ready */ } };
target.cv = null;

// one frame at t seconds (0 to 2.4) of a nut's demonstration
export function drawDemo(cv, type, t) {
  const x = cv.getContext('2d'), k = cv.width / W;
  if (!target.cv) { target.cv = document.createElement('canvas'); target.cv.width = target.cv.height = 96; }
  x.setTransform(k, 0, 0, k, 0, 0);
  x.clearRect(0, 0, W, H);
  x.save();
  x.beginPath();
  if (x.roundRect) x.roundRect(0, 0, W, H, 10); else x.rect(0, 0, W, H);
  x.clip();
  const X0 = 12, Y0 = 62, VX = 92, VY = 96, at = (s) => [X0 + VX * s, Y0 - VY * s + (G * s * s) / 2];
  const nut = (kind, px, py, r, a = 0) => Art.drawNut(x, kind, px, py, r, a, { time: t, squash: 0, flip: false, state: 'fly', lookX: 1, lookY: 0 });
  const tap = (s) => { const d = t - s; if (d > -0.18 && d < 0.3) { x.strokeStyle = '#fff'; x.lineWidth = 2.4; x.globalAlpha = 1 - Math.max(0, d) / 0.3; const [px, py] = at(s); x.beginPath(); x.arc(px, py, 9 + Math.max(0, d) * 40, 0, TAU); x.stroke(); x.globalAlpha = 1; } };
  if (type === 'pull') {
    stage(x);
    const k = t < 1.3 ? Math.min(1, t / 0.9) : 0, bx = 38, by = GY - 24, px = bx - 24 * k, py = by + 15 * k, d = t - 1.3;
    x.strokeStyle = '#5a3216'; x.lineWidth = 5; x.lineCap = 'round';
    x.beginPath(); x.moveTo(bx, GY); x.lineTo(bx, by + 8); x.lineTo(bx - 7, by - 6); x.moveTo(bx, by + 8); x.lineTo(bx + 7, by - 6); x.stroke();
    if (d < 0) {
      x.strokeStyle = '#8a3522'; x.lineWidth = 2.6;
      for (const o of [-7, 7]) { x.beginPath(); x.moveTo(bx + o, by - 6); x.lineTo(px, py); x.stroke(); }
      nut('acorn', px, py, 8);
      x.fillStyle = '#fff0c4'; x.strokeStyle = '#3a2216'; x.lineWidth = 1.6;
      for (let i = 1; i < 9 * k; i++) { const s = i * 0.12; x.beginPath(); x.arc(bx + 118 * s, by - 74 * s + (G * s * s) / 2, 3.2 - i * 0.18, 0, TAU); x.stroke(); x.fill(); }
      x.fillStyle = 'rgba(255,255,255,0.92)'; x.beginPath(); x.arc(px, py + 3, 10, 0, TAU); x.globalAlpha = 0.45; x.fill(); x.globalAlpha = 1;
    } else if (d < 1.05) nut('acorn', bx + 118 * d, by - 74 * d + (G * d * d) / 2, 8, d * 4);
    target(x, 150, d > 0.95 ? Math.max(0, 1 - (d - 0.95) * 2.5) : 0);
  } else if (type === 'move') {
    stage(x);
    const side = t > 1.1 ? Math.min(1, (t - 1.1) * 2.4) : 0, mx = 78 + Math.min(1, t / 0.9) * 40;
    x.save(); x.fillStyle = '#7a4a28'; x.strokeStyle = '#3a2216'; x.lineWidth = 2; x.beginPath(); x.roundRect ? x.roundRect(104, GY - 17, 62, 14, 7) : x.rect(104, GY - 17, 62, 14); x.fill(); x.stroke(); x.restore();
    x.save(); x.translate(mx - 24 + side * 34, side * 11); x.scale(1 + side * 0.18, 1 + side * 0.18); x.translate(0, -side * 12); target.flip = true; target(x, 0, 0); x.restore();
    const sx = 26, sy = 30, kx = side ? 0 : t < 0.9 ? 8 : 0, ky = side && side < 1 ? 8 : 0;
    x.fillStyle = '#6a4a34'; x.strokeStyle = '#2b1a12'; x.lineWidth = 3; x.beginPath(); x.arc(sx, sy, 17, 0, TAU); x.fill(); x.stroke();
    x.fillStyle = '#ffe879'; x.beginPath(); x.arc(sx + kx, sy + ky, 7, 0, TAU); x.fill(); x.stroke();
  } else if (type === 'kkang') {
    stage(x);
    const d = t - 1.1;
    x.fillStyle = 'rgba(0,0,0,0.45)'; x.fillRect(14, 12, 70, 8); x.fillStyle = '#ffc21f'; x.fillRect(14, 12, 70 * Math.min(1, t / 0.8), 8);
    if (t > 0.8) { const p = 1 + 0.08 * Math.sin(t * 14); x.save(); x.translate(38, 48); x.scale(p, p); x.fillStyle = '#e0351a'; x.strokeStyle = '#2b1a12'; x.lineWidth = 3; x.beginPath(); x.arc(0, 0, 19, 0, TAU); x.fill(); x.stroke(); x.fillStyle = '#fff'; x.font = '19px "Black Han Sans", Jua, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('깡!', 0, 1); x.restore(); }
    if (d > 0 && d < 0.5) { x.fillStyle = '#ff9a2a'; for (let i = 0; i < 6; i++) { x.globalAlpha = 0.6 - i * 0.09; x.beginPath(); x.arc(58 + d * 170 - i * 9, 42 + d * 40 - i * 2, 9 - i, 0, TAU); x.fill(); } x.globalAlpha = 1; nut('acorn', 58 + d * 170, 42 + d * 40, 9, d * 8); }
    target(x, 146, d > 0.45 ? Math.max(0, 1.4 - (d - 0.45) * 1.6) : 0);
    boom(x, 140, GY - 10, (d - 0.45) / 0.6, 44);
  } else if (type === 'acorn') {
    const T = 1.36, hit = t > T ? Math.max(0, 1 - (t - T) * 2) : 0;
    stage(x);
    target(x, 146, hit);
    if (t < T) nut('acorn', ...at(t), 8, t * 2); else { const d = t - T; nut('acorn', lerp(X0 + VX * T, 118, Math.min(1, d * 2)), GY - 8 - Math.abs(Math.sin(d * 6)) * 10 * Math.max(0, 1 - d * 1.4), 8, -d * 5); }
  } else if (type === 'pinenut') {
    const T = 0.62, [px, py] = at(T), d = Math.max(0, t - T), dx = px + d * 230;
    stage(x);
    target(x, 158, dx > 146 ? Math.max(0, 1 - (dx - 146) / 90) : 0);
    // a wall of planks it goes straight through
    for (let i = 0; i < 4; i++) { const b = Math.max(0, (dx - 112) / 60); x.save(); x.translate(112 + b * (10 + i * 7), GY - 9 - i * 14 + b * b * 24 * (i % 2 ? 1 : -0.4)); x.rotate(b * (i - 1.5)); x.fillStyle = '#d9934a'; x.strokeStyle = '#5a3216'; x.lineWidth = 1.6; x.fillRect(-4, -7, 8, 13); x.strokeRect(-4, -7, 8, 13); x.restore(); }
    if (t < T) nut('pinenut', px * 0 + at(t)[0], at(t)[1], 7); else if (dx < 150) { x.fillStyle = 'rgba(255,240,150,0.7)'; x.fillRect(dx - 40, lerp(py, GY - 15, d * 2.6) - 3, 36, 6); nut('pinenut', dx, lerp(py, GY - 15, Math.min(1, d * 2.6)), 7); }
    tap(T);
  } else if (type === 'peanut') {
    const T = 0.8, [px, py] = at(T), d = t - T;
    stage(x);
    target(x, 146, d > 0.52 ? Math.max(0, 1 - (d - 0.52) * 2) : 0);
    if (d < 0) nut('peanut', ...at(t), 9, t);
    else for (const [i, a] of [-0.32, 0, 0.32].entries()) { const vy = -VY + G * T, kx = px + VX * (1 + a * -0.35) * d, ky = py + (vy + a * 60) * d + (G * d * d) / 2; if (ky < GY - 4) nut('kernel', kx, ky, 5.5); else boom(x, kx, GY - 3, Math.min(1, (ky - GY + 4) / 60), 12); }
    tap(T);
  } else if (type === 'burr') {
    const T = 1.12, [px, py] = at(T), d = t - T;
    stage(x, d > 0.05 ? [[px, GY - 2, 19]] : []);
    target(x, 150, d > 0 ? Math.max(0, 1 - d * 1.6) : 0);
    if (d < 0) nut('burr', ...at(t), 9, t); else { boom(x, px, py + 4, d / 0.7, 34); if (d < 0.5) { x.strokeStyle = '#7cb342'; x.lineWidth = 2; for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU, r = 14 + d * 90; x.beginPath(); x.moveTo(px + Math.cos(a) * r, py + Math.sin(a) * r); x.lineTo(px + Math.cos(a) * (r + 8), py + Math.sin(a) * (r + 8)); x.stroke(); } } }
    tap(T);
  } else {
    const T = 0.98, [px, py] = at(T), d = t - T, y = py + d * 190, deep = Math.min(GY + 16, y);
    const holes = [];
    for (let h = GY - 2; h <= deep; h += 4) holes.push([px, h, 8]);
    const pop = d - (GY + 16 - py) / 190;
    if (pop > 0.12) holes.push([px, GY + 8, 24]);
    stage(x, d > 0 ? holes : []);
    const drop = pop > 0.2 ? (pop - 0.2) ** 2 * 260 : 0;
    x.save();
    x.translate(0, drop);
    target(x, px + 24, drop ? 0.6 : 0);
    x.restore();
    if (d < 0) nut('walnut', ...at(t), 9, t); else if (pop < 0.12) nut('walnut', px, deep, 9, d * 20);
    boom(x, px, GY + 8, (pop - 0.1) / 0.5, 24);
    tap(T);
  }
  x.restore();
}

// Run a demonstration on a canvas for as long as `on()` says; returns nothing to clean up.
export function playDemo(cv, type, on) {
  const t0 = performance.now();
  const f = (now) => {
    if (!on()) return;
    try { drawDemo(cv, type, ((now - t0) / 1000) % 2.5); } catch (e) { return; }
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
}
