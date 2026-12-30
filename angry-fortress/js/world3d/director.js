// The camera. Every moment of the match has a shot, described as "what must be in the picture" and
// "from which side"; the distance and position then follow from the screen itself, so on any phone
// shape both captains fit between the buttons, never under them.
//
//   aiming     from behind the shooter's near shoulder, both captains in frame. Turned just far
//              enough round to keep the shooter big (more on tall screens, where the lane is seen
//              end-on), and held dead still while a finger is pulling
//   their turn a flatter side view of the same two, so the picture doesn't swing back and forth
//   in flight  riding with the nut, opening up toward where it is going to land
//   landing    a closer look, with whoever is near the hole
//   the end    round the front of the winner
// Moves are eased with springs (no jumps, no overshoot), and the horizon always stays level.
import * as THREE from '../../vendor/three.module.min.js';
import { clamp, smooth } from './style.js';
import { WORLD } from '../terrain.js';
import { WIND_ACC } from '../config.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const RAD = Math.PI / 180;
const TURN = new Set(['aim', 'ai-aim', 'ai-think', 'ai-move', 'remote', 'event', 'intro']);

// eases `s.v` toward `to` over about `t` seconds, starting and stopping softly
function spring(s, to, t, dt) {
  const w = 2 / Math.max(0.0001, t), x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const d = s.v - to, q = (s.d + w * d) * dt;
  s.d = (s.d - w * q) * e;
  s.v = to + (d + q) * e;
}

const QUICK = 0.3; // your turn: back to the view with both of you in it, before you have found your finger
const SMALLEST = 0.118; // a captain's share of the screen's height, at the least, while pulling

export class Director {
  constructor(game, land) {
    this.g = game;
    this.land = land;
    this.cam = new THREE.PerspectiveCamera(36, 1, 0.5, 520);
    this.s = null; // springs: px, py (the point looked at), dist, yaw, pitch, fov
    this.look = V(WORLD.W / 2, 12, 0);
    this.hold = null;
  }

  // The part of the screen that is free of buttons and bars, as fractions of its half size.
  safe(vw, vh, tight = false) {
    const wide = vw > vh;
    if (tight === 'pull') return { l: 1 - 68 / vw, r: 1 - 68 / vw, t: 1 - 44 / vh, b: 1 - 36 / vh }; // the bars step back while a finger pulls (css .pulling)
    const top = wide ? 66 : 128, bottom = tight ? 40 : wide ? 88 : 190, side = wide ? 34 : 18;
    return { l: 1 - (2 * side) / vw, r: 1 - (2 * side) / vw, t: 1 - (2 * top) / vh, b: 1 - (2 * bottom) / vh };
  }

  // Where to stand to see `pts` ([x, y, z?]) inside the safe area, looking along (yaw, pitch):
  // as close as the tightest pair of edges allows.
  fit(pts, yaw, pitch, fov, vw, vh, { min = 11, tight = false, lift = 0 } = {}) {
    const tv = Math.tan((fov * RAD) / 2), th = (tv * vw) / vh, s = this.safe(vw, vh, tight);
    const o = V(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)), f = o.clone().negate();
    const r = V().crossVectors(f, V(0, 1, 0)).normalize(), u = V().crossVectors(r, f);
    const T = { l: th * s.l, r: th * s.r, t: tv * s.t, b: tv * s.b };
    let R = -1e9, L = -1e9, U = -1e9, D = -1e9, nearest = 1e9;
    const p = V();
    for (const [x, y, z = 0] of pts) {
      p.set(x, y, z);
      const a = p.dot(r), b = p.dot(u), d = p.dot(f);
      R = Math.max(R, a - T.r * d); L = Math.max(L, -a - T.l * d);
      U = Math.max(U, b - T.t * d); D = Math.max(D, -b - T.b * d);
      nearest = Math.min(nearest, d);
    }
    const cz = Math.min(-(R + L) / (T.r + T.l), -(U + D) / (T.t + T.b), nearest - min);
    const cx = (R + T.r * cz - L - T.l * cz) / 2;
    // spare height goes above: the ground sits low, the sky has room for the arc
    const lo = U + T.t * cz, hi = -D - T.b * cz, cy = lo + (hi - lo) * (0.5 + lift);
    const eye = V().addScaledVector(r, cx).addScaledVector(u, cy).addScaledVector(f, cz);
    const dist = Math.max(4, -eye.z / f.z); // to the plane the match is played in
    return { px: eye.x + f.x * dist, py: eye.y + f.y * dist, dist, yaw, pitch, fov };
  }

  // how tall a captain at x stands on screen in a shot, as a share of the screen
  size(shot, x, y, z = 0) {
    const o = V(-Math.sin(shot.yaw) * Math.cos(shot.pitch), Math.sin(shot.pitch), Math.cos(shot.yaw) * Math.cos(shot.pitch));
    const eye = V(shot.px, shot.py, 0).addScaledVector(o, shot.dist);
    const d = eye.sub(V(x, y, z)).dot(o);
    return 2.4 / (2 * Math.tan((shot.fov * RAD) / 2) * d);
  }

  // when and where a flying nut comes down (camera only: the match works it out for real)
  landing(P) {
    const q = P.body.getPosition(), v = P.body.getLinearVelocity(), t = this.g.terrain;
    const h = 0.05, L = this.g.laws, k = { x: q.x, y: q.y, vx: v.x, vy: v.y, gone: P.gone || 0 };
    for (let i = 1; i < 130; i++) {
      L.step(k, h, (this.g.wind || 0) * WIND_ACC);
      const { x, y } = k;
      if (y < WORLD.SEA || x < -4 || x > WORLD.W + 4) return { x: clamp(x, 0, WORLD.W), y: Math.max(y, WORLD.SEA + 2), t: i * h, miss: true };
      if (t.solid(x, y)) return { x, y, t: i * h };
      for (const p of this.g.players) if (p !== P.owner && !p.dead) { const w = p.body.getPosition(); if (Math.hypot(w.x - x, w.y + 0.4 - y) < 1.4) return { x, y, t: i * h, p }; }
    }
    return null;
  }

  // someone standing at `share` of the picture's width, `tall` of its height, with room beside them for
  // words: the title, a foe's entrance, the winner by the result
  beside(q, z, share, tall, yaw, pitch, vw, vh, up = 1.1) {
    const fov = 30, H = 2.7 / tall, dist = H / 2 / Math.tan((fov * RAD) / 2), off = (0.5 - share) * H * (vw / vh);
    return { px: q.x + off * Math.cos(yaw) + z * Math.sin(yaw), py: q.y + up + H * 0.08, dist: dist + z, yaw, pitch, fov };
  }

  shot(vw, vh) {
    const g = this.g, p = g.players[g.turn], q = g.players[1 - g.turn], wide = vw / vh;
    const at = (w) => w.body.getPosition();
    const portrait = clamp((1.9 - wide) / 1.4, 0, 1); // 0 on a phone held sideways, 1 upright
    const fov = 34 + 14 * portrait;
    if (g.opts.pose) {
      const a = at(g.players[0]), up = vw < vh;
      return { ...this.beside(a, 0, up ? 0.5 : 0.25, up ? 0.24 : 0.48, 0.42 + 0.06 * Math.sin(g.time * 0.3), 0.09, vw, vh, up ? -0.95 : 1.08), t: 0.01 };
    }
    // --- a campaign foe steps on stage
    if (g.state === 'intro' && g.opts.campaign && g.stateT < 2.9) {
      const q1 = g.players[1], a = at(q1), up = vw < vh;
      return { ...this.beside(a, 0, up ? 0.5 : 0.7, (up ? 0.26 : 0.5) + 0.04 * g.stateT, 0.38 - 0.05 * g.stateT, 0.1, vw, vh, 1.0), t: g.stateT < 0.1 ? 0.001 : 0.3 };
    }
    // --- the end
    const F = g.finale;
    if (F && !F.fell && F.t < 1.9) {
      // the one who was knocked out, and where they land
      const a = at(F.loser), z = F.loser.z || 0, d = F.dir;
      return { ...this.fit([[a.x - d * 1.4, a.y - 1, z], [a.x + d * 2.9, a.y - 1, z], [a.x, a.y + 3.4, z]], -d * 0.42, 0.13, fov, vw, vh, { tight: true, min: 7 }), t: 0.3 };
    }
    if (F ? F.t >= 1.9 : g.over && g.stateT > 0.6) {
      const w = F ? F.winner : [p, q].find((k) => !k.dead && k.mood === 'happy') || [p, q].find((k) => !k.dead);
      if (w) {
        const a = at(w), f = w.facing || 1;
        if (F && !this.cut) { this.cut = true; this.s = null; } // a cut, not a swing across the map
        if (g.overSent) { const up = vw < vh; return { ...this.beside(a, 0, up ? 0.5 : 0.25, up ? 0.22 : 0.46, -f * 0.4 + 0.06 * Math.sin(g.time * 0.4), 0.08, vw, vh, up ? -2.2 : 0.8), t: 0.7 }; }
        const up = vw < vh; // half the picture's height, with room above for the leap
        return { ...this.beside(a, w.z || 0, 0.5, up ? 0.32 : 0.57, -f * (0.42 + 0.1 * Math.sin(g.time * 0.35)), 0.1, vw, vh, 1.2), t: 1.1 };
      }
    }
    // --- someone dropping into the clouds
    if (g.fallcam) {
      const a = at(g.fallcam.p), y = Math.max(a.y, WORLD.SEA + 1.5);
      return { ...this.fit([[a.x - 4.5, y - 2], [a.x + 4.5, y - 2], [a.x, y + 4.5]], (this.last?.yaw || 0) * 0.5, 0.42, fov, vw, vh, { tight: true }), t: 0.32 };
    }
    // --- looking round by hand (two fingers, or a drag when it isn't your shot)
    if (g.cam.manual > 0 && g.state !== 'flight') {
      const c = g.cam, w = vw / c.zoom / 2, h = vh / c.zoom / 2;
      this.hold = null;
      return { ...this.fit([[c.x - w, c.y], [c.x + w, c.y], [c.x, c.y - h], [c.x, c.y + h * 0.6]], 0.1, 0.2, fov, vw, vh, { tight: true }), t: 0.25 };
    }
    // --- the map button: everything at once
    const over = g.cam.tz < g.cam.baseZoom * 0.8 && g.state === 'aim' && !g.aim;
    if (over || (g.state === 'intro' && g.stateT < 0.7)) {
      const b = this.bounds();
      return { ...this.fit([[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]], over ? 0 : -0.35, over ? 0.22 : 0.34, fov, vw, vh), t: over ? 0.55 : 0.01 };
    }
    // --- the boar
    const boar = g.events?.boar;
    if (g.state === 'event' && boar) return { ...this.fit([[boar.x - 4, boar.y - 0.5], [boar.x + 6 * boar.dir + 2, boar.y - 0.5], [boar.x, boar.y + 5]], 0.42 * boar.dir, 0.2, fov, vw, vh), t: 0.35 };
    // --- bouncing across on a mushroom
    if (p.padFlight && !p.dead) {
      const a = at(p), v = p.body.getLinearVelocity();
      return { ...this.fit([[a.x - 3, a.y - 3], [a.x + v.x * 0.9, a.y - 3], [a.x + v.x * 0.4, a.y + 3.5]], 0.45 * (p.facing || 1), 0.24, fov, vw, vh, { tight: true, min: 15 }), t: 0.3 };
    }
    // --- a nut in the air
    const live = g.lead && !g.lead.dead ? g.lead : g.projectiles.find((P) => !P.dead);
    if (live && (g.state === 'flight' || g.state === 'settle') && at(live).y > WORLD.SEA - 1) {
      const n = at(live), v = live.body.getLinearVelocity(), dir = Math.abs(v.x) > 1 ? Math.sign(v.x) : this.dir || 1;
      this.dir = dir;
      const top = this.g.terrain.surfaceY(clamp(n.x, 0.5, WORLD.W - 0.5));
      const y = top > 0 ? Math.max(n.y, top - 0.3) : n.y, nz = live.z || 0; // never follow a walnut under the ground
      const pts = [[n.x - 2.4, y - 1.8, nz], [n.x + 2.4, y - 1.8, nz], [n.x, y + 2.2, nz], [n.x + clamp(v.x * 0.3, -7, 7), y + clamp(v.y * 0.2, -4, 3)]];
      if (top > 0 && y - top < 13) pts.push([n.x, top - 1]); // the ground below, for a sense of height
      const L = live.firstHit ? null : this.landing(live);
      let yaw = 0.6 * dir, k = 0;
      if (L) {
        k = 1 - smooth(L.t, 0.55, 1.5); // the landing slides into view over its last second
        if (k > 0) { const e = [n.x + (L.x - n.x) * k, y + (L.y - y) * k]; pts.push([e[0] - 2.5, e[1] - 1.5], [e[0] + 2.5, e[1] + 2.4]); }
        yaw = (0.6 - 0.28 * k) * dir;
      } else if (live.firstHit) yaw = 0.32 * dir;
      if (g.killcam && g.killcam.p) { const w = at(g.killcam.p); return { ...this.fit([[w.x - 2.5, w.y - 1.2], [w.x + 2.5, w.y + 2.4], [n.x, y]], 0.4 * dir, 0.12, fov, vw, vh, { tight: true, min: 8 }), t: 0.22 }; }
      return { ...this.fit(pts, yaw + 0.35 * portrait * dir, 0.17, fov, vw, vh, { tight: true, min: 13 }), t: g.stateT < 0.35 ? 0.5 : 0.3 };
    }
    // --- where it landed
    if ((g.state === 'flight' || g.state === 'settle') && this.hit) {
      const h = this.hit, pts = [[h.x - 3.6, h.y - 2.4], [h.x + 3.6, h.y - 2.4], [h.x, h.y + 3.4]];
      for (const w of g.players) if (!w.dead || !w.fell) { const a = at(w); if (Math.hypot(a.x - h.x, a.y - h.y) < 8) pts.push([a.x - 1.2, a.y - 0.9], [a.x + 1.2, a.y + 2.4]); }
      return { ...this.fit(pts, 0.3 * (this.dir || 1), 0.24, fov, vw, vh, { tight: true, min: 12 }), t: 0.42 };
    }
    // --- lining up a shot
    if (!TURN.has(g.state) && this.last) return { ...this.last, t: 0.6 };
    this.hit = null;
    const pulling = g.aim && !g.aim.ai && g.aim.power > 0.02;
    if (pulling && this.hold && this.hold.turn === g.turnNo) {
      // from the same side, only further back: as far as it takes to see the whole dotted arc
      const h = this.hold, G = g.guidePoints(p), top = G && G.pts.length ? G.pts.map(([x, y, z]) => [x, y + 0.5, z]) : [];
      // ... but never so far that the shooter turns into a speck: past that the arc's far end runs out of
      // the top of the picture, its dots thinning away (fx.js)
      const see = (n) => (n ? this.fit([...h.pts, ...top.slice(0, n)], h.shot.yaw, h.shot.pitch, h.shot.fov, vw, vh, { lift: 0.18, tight: 'pull' }) : h.shot), a = p.body.getPosition();
      let n = top.length, w = see(n);
      if (vw > vh) while (n > 4 && this.size(w, a.x, a.y, p.z) < SMALLEST) w = see(--n);
      const far = Math.max(w.dist, h.shot.dist * (1 + 0.035 * g.aim.power));
      return { ...w, dist: far, t: 0.3 };
    }
    const mine = !p.isAI && !p.remote; // a person on this phone is shooting
    // whose side we stand on: the shooter's if a person is lining up, on this phone or the friend's (you
    // watch them pull, with yourself small at the far end); our own while the CPU does
    const me = mine || p.remote ? p : q.isAI || q.remote ? p : q;
    const you = me === p ? q : p;
    const a = at(me), b = you && !(you.dead && you.fell) ? at(you) : { x: a.x + 18 * (me.facing || 1), y: a.y };
    const f = Math.sign(b.x - a.x) || me.facing || 1;
    const za = me.z || 0, zb = (you && you.z) || 0; // wherever they stand across the island
    const pts = [[a.x - 1.5, a.y - 1.2, za], [a.x + 1.5, a.y - 1.2, za], [a.x - f * 1.2, a.y + 2.9, za], [a.x + f * 0.8, a.y + 3.4, za], [b.x + f * 1.2, b.y - 1.2, zb], [b.x + f * 1.2, b.y + 3.1, zb], [b.x - f, b.y + 3.1, zb]];
    const rise = clamp((b.y - a.y) / Math.max(12, Math.abs(b.x - a.x)), -0.4, 0.4);
    const pitch = clamp(0.2 - rise * 0.35 + 0.07 * portrait, 0.1, 0.34);
    // turn round behind the shoulder only as far as the shooter needs to look big enough
    const want = (mine || p.remote ? 0.2 : 0.155) * (1 - 0.45 * portrait), first = mine ? 0.34 : 0.16, last = mine ? 0.85 + 0.42 * portrait : 0.5 + 0.4 * portrait;
    let best = null;
    for (let yaw = first; yaw <= last + 0.001; yaw += 0.085) {
      best = this.fit(pts, yaw * f, pitch, fov, vw, vh, { lift: 0.18 });
      if (this.size(best, a.x, a.y, za) >= want) break;
    }
    const out = { ...best, t: g.state === 'intro' ? 0.95 : p.moving ? 0.4 : g.state === 'aim' && g.stateT < 1.4 ? QUICK : 0.72 };
    if (g.state === 'aim') this.hold = { shot: out, turn: g.turnNo, pts };
    return out;
  }

  bounds() {
    if (this.box && this.box.v === this.g.terrain.version) return this.box;
    let x0 = 99, x1 = 0, y0 = 99, y1 = 0;
    for (const l of this.g.terrain.loops) for (let k = 0; k < l.length; k += 2) { x0 = Math.min(x0, l[k]); x1 = Math.max(x1, l[k]); y0 = Math.min(y0, l[k + 1]); y1 = Math.max(y1, l[k + 1]); }
    return (this.box = { x0, x1, y0: Math.max(y0, 4), y1: y1 + 7, v: this.g.terrain.version });
  }

  landed(x, y) { this.hit = { x, y }; }

  update(dt, vw, vh, shx, shy) {
    const w = this.shot(vw, vh);
    if (!this.s) { this.s = {}; for (const k of ['px', 'py', 'dist', 'yaw', 'pitch', 'fov']) this.s[k] = { v: w[k], d: 0 }; }
    this.last = w;
    const s = this.s;
    for (const k of ['px', 'py', 'dist', 'fov']) spring(s[k], w[k], w.t, dt);
    for (const k of ['yaw', 'pitch']) spring(s[k], w[k], w.t * 1.25, dt); // turning is slower than moving: easier on the eyes
    const c = this.cam, cp = Math.cos(s.pitch.v);
    this.look.set(s.px.v, s.py.v, 0);
    c.position.set(s.px.v - Math.sin(s.yaw.v) * cp * s.dist.v, s.py.v + Math.sin(s.pitch.v) * s.dist.v, Math.cos(s.yaw.v) * cp * s.dist.v);
    // not through a hillside: stay above whatever ground is under the eye
    if (c.position.z < this.land.front[clamp(Math.round(c.position.x * 4), 0, this.land.front.length - 1)] + 2) {
      const top = this.g.terrain.surfaceY(clamp(c.position.x, 0.5, WORLD.W - 0.5));
      if (top > 0) c.position.y = Math.max(c.position.y, top + 1.6);
    }
    c.fov = s.fov.v;
    c.aspect = vw / vh;
    c.updateProjectionMatrix();
    c.up.set(0, 1, 0);
    c.lookAt(this.look);
    const k = Math.min(1, s.dist.v / 30);
    c.position.x += shx * 0.8 * k;
    c.position.y += shy * 0.8 * k;
    c.updateMatrixWorld();
  }

  // world point → screen pixels, and how many pixels a metre is there
  project(x, y, z, vw, vh, out = {}) {
    const v = V(x, y, z), d = v.clone().sub(this.cam.position).dot(this.cam.getWorldDirection(V()));
    v.project(this.cam);
    out.x = ((v.x + 1) / 2) * vw;
    out.y = ((1 - v.y) / 2) * vh;
    out.behind = d < 0.5;
    out.ppm = vh / (2 * Math.tan((this.cam.fov * RAD) / 2) * Math.max(0.5, d));
    return out;
  }

  // The launch direction for a pull of (dx, dy) pixels: straight back along what you see, so the nut
  // flies away from your finger on screen, however the camera is turned.
  aimAngle(rest, dx, dy, vw, vh, keep = null) {
    if (keep && keep.det) return Math.atan2(-(keep.xx * dy - keep.xy * dx) / keep.det, -(dx * keep.yy - dy * keep.yx) / keep.det);
    const z = rest.z || 0, o = this.project(rest.x, rest.y, z, vw, vh), a = this.project(rest.x + 0.5, rest.y, z, vw, vh), b = this.project(rest.x, rest.y + 0.5, z, vw, vh);
    const xx = (a.x - o.x) * 2, xy = (a.y - o.y) * 2, yx = (b.x - o.x) * 2, yy = (b.y - o.y) * 2, det = xx * yy - yx * xy;
    if (Math.abs(det) < 1) return Math.atan2(dy, -dx);
    if (keep) Object.assign(keep, { xx, xy, yx, yy, det }); // one pull is read the same way however the camera moves meanwhile
    return Math.atan2(-(xx * dy - xy * dx) / det, -(dx * yy - dy * yx) / det);
  }
}
