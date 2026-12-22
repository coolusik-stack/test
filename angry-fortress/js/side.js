// Room to the side. The islands are a few metres deep, and a cart can use that depth: `z` is how far
// it stands from the middle line, toward the viewer (+) or away (-). The ground is the same at every
// depth, so all the rest of the match stays the flat sum it always was; depth only settles what is in
// whose way:
//   carts   the forts, fallen trunks, stumps and toadstools stand on the middle line, so a cart far
//           enough to the side drives past them. Standing trees grow at the back.
//   nuts    fly along the straight line from the shooter to the other captain, so from the side they
//           pass the blocks near you, and a captain who steps out is no longer covered by the fort.
//   boar    runs down the middle: step aside and it misses.
// Everything here is part of the match (lockstep): no Math.random, no drawing.
import { CART_R, HEAD } from './config.js';
import { clamp } from './util.js';

export const Z_FRONT = 1.6, Z_BACK = -1.4; // how far aside a cart can go
export const SIDE_SPEED = 2.0; // m/s, by hand
export const STEER_SPEED = 3.0; // m/s, going round something in the way
export const SIDE_COST = 0.6; // gauge per metre sideways, as a fraction of a metre driven
export const PAD_HALF = 1.2; // a trampoline catches carts this close to the middle line

const WIDE = { bumper: 1.35, captain: 1.25 }; // half the room something takes, plus half a cart
const ROOM = 1.05;
const NUT_ROOM = 0.8, TREE_ROOM = 0.75;

// Do a cart and a thing on the middle line miss each other?
export const cartPasses = (z, kind) => Math.abs(z || 0) >= (WIDE[kind] || ROOM) - 0.001;

// Does a nut at depth z fly past it? (A standing tree fills the back, so only the front is clear.)
export const nutPasses = (z, kind) => (kind === 'tree' ? z > TREE_ROOM : Math.abs(z) > (kind === 'bumper' ? 1.1 : NUT_ROOM));

// The depth of a shot over x: from the shooter's (x0, z0) to the target's (x1, z1), then level.
export function shotLine(a, b) {
  const x0 = a.x, z0 = a.z || 0, z1 = b.z || 0, w = b.x - a.x;
  if (z0 === z1 || Math.abs(w) < 1) return () => z0;
  return (x) => z0 + (z1 - z0) * clamp((x - x0) / w, 0, 1);
}

// Is a circle at (x, y) touching a block (or any body with a box or circle on it)?
function touches(body, x, y, r) {
  const p = body.getPosition();
  if (Math.abs(p.x - x) > 9 || Math.abs(p.y - y) > 9) return false;
  const a = body.getAngle(), c = Math.cos(a), s = Math.sin(a);
  const lx = (x - p.x) * c + (y - p.y) * s, ly = -(x - p.x) * s + (y - p.y) * c;
  for (let f = body.getFixtureList(); f; f = f.getNext()) {
    if (f.isSensor()) continue;
    const sh = f.getShape();
    if (sh.m_type === 'circle') {
      if (Math.hypot(lx - sh.m_p.x, ly - sh.m_p.y) < r + sh.m_radius) return true;
      continue;
    }
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; // every polygon here is an upright box in its own frame
    for (const v of sh.m_vertices) { x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
    if (Math.hypot(lx - clamp(lx, x0, x1), ly - clamp(ly, y0, y1)) < r) return true;
  }
  return false;
}

// The stretches of depth that are taken where a cart would stand at (x, y): [from, to] pairs.
function taken(g, p, x, y, out) {
  const hit = (body) => touches(body, x, y, CART_R - 0.09) || touches(body, x, y + HEAD.y, HEAD.r - 0.09);
  for (const B of g.blocks) if (!B.dead && hit(B.body)) { out.push([-ROOM, ROOM]); break; }
  for (const s of g.forest.stumps) if (s.body && hit(s.body)) out.push([-ROOM, ROOM]);
  for (const b of g.forest.bumpers) if (b.body && hit(b.body)) out.push([-WIDE.bumper, WIDE.bumper]);
  const o = g.players[1 - p.id];
  if (!o.dead) {
    const q = o.body.getPosition(), R = 2 * CART_R - 0.1;
    if (Math.hypot(q.x - x, q.y - y) < R) out.push([(o.z || 0) - WIDE.captain, (o.z || 0) + WIDE.captain]);
  }
  // rooted at the back: only in the way of a cart that has gone behind the middle line
  for (const t of g.forest.trees) if (!t.dead && Math.abs(t.x - x) < 1.0 && y - CART_R - t.ground < 4 && y - CART_R - t.ground > -2) out.push([-9, -0.15]);
  for (const h of g.forest.homes) if (Math.abs(h.x - x) < 1.9 && Math.abs(h.y - y) < 4) out.push([-9, -0.4]);
  return out;
}

const isFree = (z, list) => list.every(([a, b]) => z <= a + 0.0005 || z >= b - 0.0005);

// The free depth nearest to `want`, or null when the way is shut from front to back.
function nearest(want, list, from) {
  let best = null;
  for (const z of [want, ...list.flat()]) {
    if (z < Z_BACK || z > Z_FRONT || !isFree(z, list)) continue;
    const d = Math.abs(z - want) + 0.25 * Math.abs(z - from) + (z < want ? 0.05 : 0); // a tie goes to the front, where you can see
    if (!best || d < best.d) best = { d, z };
  }
  return best && best.z;
}

// One tick of moving sideways: by hand (dir: -1 away, +1 toward the viewer), and round whatever is in
// the way while driving (then back to the line the player chose). Returns the metres moved by hand.
export function steer(g, p, dt, dir, drive) {
  const pos = p.body.getPosition(), ter = g.terrain;
  const here = taken(g, p, pos.x, pos.y, []);
  let want, speed = SIDE_SPEED;
  if (dir) {
    p.lane = clamp(p.z + dir * SIDE_SPEED * dt, Z_BACK, Z_FRONT);
    want = p.lane;
  } else if (drive) {
    const ahead = [];
    for (const d of [0.12, 0.45, 0.8, 1.15, 1.5]) {
      const x = pos.x + drive * d;
      const top = ter.surfaceY(x, pos.y + 0.6);
      taken(g, p, x, top > 0 ? Math.max(top + CART_R, pos.y - d * 1.2) : pos.y, ahead);
    }
    want = nearest(p.lane, ahead.concat(here), p.z) ?? nearest(p.lane, ahead, p.z);
    if (want == null) return 0;
    speed = STEER_SPEED;
  } else return 0;
  const z0 = p.z, step = clamp(want - z0, -speed * dt, speed * dt);
  if (Math.abs(step) < 1e-6) return 0;
  const z = z0 + step;
  // something right beside the cart: it can't slide into it (but it may always slide out of it)
  for (const [a, b] of here) {
    if (z <= a || z >= b) continue;
    const mid = (Math.max(a, -3) + b) / 2;
    if (z0 <= a || z0 >= b || Math.abs(z - mid) < Math.abs(z0 - mid)) { if (dir) p.lane = z0; return 0; }
  }
  p.z = z;
  return dir ? Math.abs(step) : 0;
}
