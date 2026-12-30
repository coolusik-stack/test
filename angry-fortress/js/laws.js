// What the air does on each map: how hard things fall, winds and currents that hold in one place,
// planets that pull, water that drags, mirrors a nut flies into and out of somewhere else, and ground
// that nuts bounce off. The match, the aim guide, the CPU's thinking and the camera all fly their nuts
// through here, so what you are shown is what happens.
//
// A map asks for them in `laws` (maps.js, worlds.js):
//   grav     gravity (12 unless it says)
//   drag     how fast the air slows a nut, per second
//   winds    [{ box: [x0, y0, x1, y1], ax, ay, turns? }] a steady push inside a box; with `turns` it
//            blows the other way every so many turns
//   wells    [{ x, y, r, pull }] a pull toward (x, y), `pull` at its surface `r0`, fading to 0 at r
//   doors    [{ a: [x, y], b: [x, y], r }] a nut that flies into one comes out of the other
//   bounce   how many times a nut bounces off the ground before it counts as landed
import { GRAV, WIND_ACC } from './config.js';

const SPRING = 0.82; // how much of its speed a bounce keeps

export class Laws {
  constructor(def = {}) {
    this.grav = def.grav || GRAV;
    this.drag = def.drag || 0;
    this.winds = def.winds || [];
    this.wells = def.wells || [];
    this.doors = def.doors || [];
    this.bounce = def.bounce || 0;
    this.plain = !this.drag && !this.winds.length && !this.wells.length;
    this.ax = this.ay = 0;
    this.sign = 1;
    this.turnNo = 0;
  }

  // which way the turning winds blow this turn
  turn(n) { this.turnNo = n; }

  // (it turns between one side's shot and the other's, so what helps the one helps the other just as much)
  blow(w) { return w.turns && Math.floor(Math.max(1, this.turnNo) / w.turns) % 2 ? -1 : 1; }

  // the push on a nut at (x, y), besides gravity and the day's wind: leaves it in ax, ay
  push(x, y, vx, vy) {
    let ax = 0, ay = 0;
    if (!this.plain) {
      if (this.drag) { ax -= vx * this.drag; ay -= vy * this.drag; }
      for (const w of this.winds) {
        const b = w.box;
        if (x > b[0] && x < b[2] && y > b[1] && y < b[3]) { const s = this.blow(w); ax += w.ax * s; ay += w.ay * s; }
      }
      for (const w of this.wells) {
        const dx = w.x - x, dy = w.y - y, d = Math.sqrt(dx * dx + dy * dy);
        if (d < w.r && d > 0.5) { const k = w.pull * Math.min(1, (w.r - d) / (w.r - w.r0)) / d; ax += dx * k; ay += dy * k; }
      }
    }
    this.ax = ax;
    this.ay = ay;
  }

  // One step of a nut in the open: q = { x, y, vx, vy, gone? } (gone: seconds before a door takes it again).
  // `wind` is the day's wind as an acceleration.
  step(q, h, wind = 0) {
    if (!this.plain) { this.push(q.x, q.y, q.vx, q.vy); q.vx += this.ax * h; q.vy += this.ay * h; }
    q.vx += wind * h;
    q.vy -= this.grav * h;
    q.x += q.vx * h;
    q.y += q.vy * h;
    if (this.doors.length) { q.gone = (q.gone || 0) - h; if (q.gone <= 0) { const d = this.through(q.x, q.y); if (d) { q.x += d[0]; q.y += d[1]; q.gone = 0.35; return true; } } }
    return false;
  }

  // standing in a doorway: how far away the other side is
  through(x, y) {
    for (const d of this.doors) for (const [p, o] of [[d.a, d.b], [d.b, d.a]]) {
      const dx = x - p[0], dy = y - p[1];
      if (dx * dx + dy * dy < d.r * d.r) return [o[0] - p[0], o[1] - p[1], p, o];
    }
    return null;
  }

  // off the ground at (x, y), with the ground's own slope: q's speed after the bounce
  rebound(q, terrain) {
    const e = 0.3;
    let nx = terrain.sample(q.x + e, q.y) - terrain.sample(q.x - e, q.y), ny = terrain.sample(q.x, q.y + e) - terrain.sample(q.x, q.y - e);
    const l = Math.hypot(nx, ny) || 1;
    nx /= l; ny /= l;
    const into = q.vx * nx + q.vy * ny;
    if (into >= 0) return;
    q.vx -= (1 + SPRING) * into * nx;
    q.vy -= (1 + SPRING) * into * ny;
  }
}
export { SPRING, WIND_ACC };
