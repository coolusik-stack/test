// Shapes the hand-made maps are put together from (maps.js, worlds.js).

// a crag hanging under an island: a lump with a smaller tip under it (s scales it). Its top should
// sit well inside the island (about 0.7 m above the underside) so the two read as one rock.
export const crag = (x, y, s = 1) => [
  { type: 'add', x, y, rx: 0.9 * s, ry: 1.5 * s },
  { type: 'add', x: x + 0.3 * s, y: y - 1.35 * s, rx: 0.45 * s, ry: 0.85 * s },
];
// a tree standing on the field (see obstacles.js); room is the clear ground it keeps around it
export const tree = (x, kind, o = {}) => ({ x, kind, h: 4.6, canopyR: 1.9, nuts: 5, hive: false, web: false, room: 1.4, ...o });
// a row of circles carving a passage a cart drives through, floor at `floor`, r high
export const passage = (x0, x1, floor, r, step = 0.4) => {
  const ops = [];
  for (let x = x0; x <= x1 + 1e-6; x += step) ops.push({ type: 'sub', x, y: floor + r, rx: r, ry: r });
  return ops;
};
// a floating rock ledge: a flat top at `top`, w wide, about `deep` thick in the middle, and a small
// crag hanging under it at `crag` (an x, or null for a clean underside to shelter under)
export const ledge = (cx, top, w, { deep = 2.2, crag: cx2 = cx + w * 0.12 } = {}) => {
  const r = 0.6, ops = [];
  for (let x = cx - w / 2 + r; x <= cx + w / 2 - r + 1e-6; x += 0.3) ops.push({ type: 'add', x, y: top - r, rx: r, ry: r });
  ops.push({ type: 'add', x: cx, y: top - deep / 2 - 0.2, rx: w / 2 - 0.3, ry: deep / 2 + 0.1 });
  if (cx2 != null) ops.push(...crag(cx2, top - deep + 0.4, 0.7));
  return ops;
};
// the spot fields that pin a spot to a ledge's top (and not the ground under it)
export const on = (top) => ({ top: top + 1, band: [top - 0.8, top + 1.6] });
// …and to the ground under one (not its top)
export const below = (ground) => ({ band: [ground - 0.8, ground + 1.6] });
// a long floating shelf: its top follows `pts` ([x, y] points joined by cosine curves), `deep`
// thick under its whole length and rounding off over the last 2 m at each end; crags hang under it
// at the x's in `crags`. A row of circles, so its underside stays as even as its top.
export const cosAt = (pts, x) => {
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
    if (x <= bx) return ay + (by - ay) * (1 - Math.cos(Math.PI * Math.max(0, (x - ax) / (bx - ax)))) / 2;
  }
  return pts[pts.length - 1][1];
};
// how thick a floor with another floor under it is: thinner than CRUMBLE (config.js), so a hit
// close to a cart standing on one breaks it and drops the cart to the floor below
export const THIN = 1.3;
// …and the floor a home stands on: thick enough that the first shot of a match can't drop you
export const HOME = 1.8;
export const shelf = (pts, deep, crags = []) => {
  const ops = [], x0 = pts[0][0], x1 = pts[pts.length - 1][0];
  for (let x = x0 + 0.3; x <= x1 - 0.3 + 1e-6; x += 0.3) {
    const t = Math.max(0.8, deep * Math.min(1, Math.sqrt(Math.min(x - x0, x1 - x) / 2)));
    ops.push({ type: 'add', x, y: cosAt(pts, x) - t / 2, rx: t / 2, ry: t / 2 });
  }
  for (const c of crags) ops.push(...crag(c, cosAt(pts, c) - deep + 0.5, 0.8));
  return ops;
};
// a slab of rock (or ice) from x0 to x1: its top at top(x), t(x) thick, rounding off over the last
// metre and a half at each end. For roofs and overhangs whose thickness changes along them.
export const slab = (x0, x1, top, t) => {
  const ops = [];
  for (let x = x0 + 0.3; x <= x1 - 0.3 + 1e-6; x += 0.3) {
    const k = Math.max(0.8, t(x) * Math.min(1, Math.sqrt(Math.min(x - x0, x1 - x) / 1.5)));
    ops.push({ type: 'add', x, y: top(x) - k / 2, rx: k / 2, ry: k / 2 });
  }
  return ops;
};
// an arc of rock: centre (cx, cy), the arc's middle radius r, t thick, from angle a0 to a1 (degrees,
// counterclockwise from +x, y up), as a row of circles
export const arc = (cx, cy, r, t, a0, a1) => {
  const ops = [];
  for (let a = a0; a <= a1 + 1e-6; a += 4) {
    const q = (a * Math.PI) / 180;
    ops.push({ type: 'add', x: cx + Math.cos(q) * r, y: cy + Math.sin(q) * r, rx: t / 2, ry: t / 2 });
  }
  return ops;
};
export const smooth = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
// a snow dome with a room inside and a low door on each side; the road runs through it
export const igloo = (cx, ground) => {
  const ops = [{ type: 'add', x: cx, y: ground, rx: 3.4, ry: 4.5 }];
  for (let x = cx - 3.6; x <= cx + 3.6 + 1e-6; x += 0.4) {
    const r = Math.abs(x - cx) <= 1.2 ? 1.3 : 1.15; // room 2.6 m high, doors 2.3 m
    ops.push({ type: 'sub', x, y: ground + r, rx: r, ry: r });
  }
  return ops;
};

// a box of rock with rounded corners: its middle, half its width and half its height
export const box = (x, y, rx, ry, type = 'add') => ({ type, shape: 'box', x, y, rx, ry });
export const hex = (x, y, r, type = 'sub') => ({ type, shape: 'hex', x, y, rx: r, ry: r * 1.16 });
export const disc = (x, y, r, type = 'add') => ({ type, x, y, rx: r, ry: r });
