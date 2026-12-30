// The moving and breaking parts of the odd worlds: balloons that hold an island up, islands that ride
// up and down, ships that settle as their hulls are shot away, a great clock's hands.
//
// All of it is part of the match: decided by the turn number and by what was hit, moved in fixed
// ticks, and carried in the snapshots, so two phones see the same thing. A map asks for them in
// `lifts` and `gadgets` (worlds.js):
//   lifts     [{ box, team, swing?: [metres…], every? , sink?: metres per m² lost }]
//             swing: where it stands on each turn in a round; sink: it goes down as it is shot away
//   balloons  [{ x, y, r, lift, team, drop }] pop one and its lift drops `drop` metres; with none left
//             it falls out of the sky. Your own nuts never pop your own
//   hands     [{ x, y, len, w, a0, step }] a bar turning about (x, y): `step` degrees every turn
import { WORLD } from './terrain.js';

const planck = window.planck;
const V = (x, y) => planck.Vec2(x, y);
const RAD = Math.PI / 180;

export class Gadgets {
  constructor(game) {
    this.g = game;
    const G = game.land.gadgets;
    this.balloons = (G.balloons || []).map((b, i) => ({ ...b, id: i, y0: b.y, ph: i * 1.9, popped: false }));
    this.hands = (G.hands || []).map((h) => ({ ...h, a: h.a0, shown: h.a0 }));
    this.moves = []; // { k, rows, every } ground on the move
    this.t = 0;
    this.any = this.balloons.length || this.hands.length || game.terrain.lifts.length;
    game.terrain.lifts.forEach((l, k) => { l.area0 = game.terrain.liftArea(k); });
    for (const h of game.forest.homes) h.y0 = h.y;
    this.bodies();
  }

  get busy() { return this.moves.length > 0; }

  // the match rebuilds its world at every hand-over: hang everything again
  bodies() {
    const g = this.g;
    if (!this.any) return;
    for (const h of this.hands) {
      h.a = h.a0 + h.step * (Math.max(1, g.turnNo) - 1);
      h.body = g.world.createBody({ type: 'static', position: V(h.x, h.y), angle: h.a * RAD });
      h.body.createFixture(planck.Box(h.len / 2, h.w / 2, V(h.len / 2 - (h.tail || 0), 0), 0), { friction: 0.4, restitution: 0.3 });
      h.body.setUserData({ kind: 'hand', ref: h });
    }
    this._seat();
  }

  // everything that rides on a lift goes where the lift is now
  _seat() {
    const g = this.g, t = g.terrain, off = (k) => (t.lifts[k] ? t.lifts[k].off * t.cell : 0);
    for (const b of this.balloons) {
      b.y = b.y0 + off(b.lift);
      if (b.popped) { if (b.body) { g.world.destroyBody(b.body); b.body = null; } continue; }
      if (b.world !== g.world) {
        b.world = g.world;
        b.body = g.world.createBody({ type: 'static', position: V(b.x, b.y) });
        b.body.createFixture(planck.Circle(b.r), { isSensor: true });
        b.body.setUserData({ kind: 'balloon', ref: b });
      } else b.body.setPosition(V(b.x, b.y));
    }
    if (t.lifts.length) for (const h of g.forest.homes) { const k = t.lifts.findIndex((l) => h.x > l.i0 * t.cell && h.x < l.i1 * t.cell); if (k >= 0) h.y = h.y0 + off(k); }
  }

  // ------------------------------------------------------------------ a turn begins
  // Called on both phones alike; true = something is moving and everyone waits for it.
  turn(n) {
    const g = this.g, t = g.terrain;
    for (const h of this.hands) {
      h.a = h.a0 + h.step * (n - 1);
      h.body?.setTransform(V(h.x, h.y), h.a * RAD);
    }
    if (this.hands.length && n > 1) { g._sfx('tick', { vol: 1, pitch: 0.6 }); g._sfx('hit_stone', { vol: 0.35, pitch: 0.7 }); }
    t.lifts.forEach((l, k) => {
      let to = null;
      if (l.swing) to = l.swing[Math.floor((n - 1) / (l.every || 1)) % l.swing.length] / t.cell;
      else if (l.sink) {
        const lost = l.area0 - t.liftArea(k) - (l.clip || 0) * t.cell * t.cell;
        to = Math.min(l.off, -Math.round((lost * l.sink) / t.cell));
        if (l.off - to >= 2) g.fx.text((l.i0 + l.i1) * t.cell / 2, WORLD.SEA + 6, '꼬르륵…', '#bfeaff', 1.1, { life: 1.8 });
      }
      if (to != null && Math.round(to) !== l.off) this.moves.push({ k, rows: Math.round(to) - l.off, every: 4 });
    });
    if (this.busy) g._sfx('whoosh', { vol: 0.5, pitch: 0.7 });
    return this.busy;
  }

  // How far behind its true place a moving island is drawn, so it glides instead of stepping (looks only).
  update(dt) {
    const t = this.g.terrain;
    for (const l of t.lifts) {
      const to = l.off * t.cell, at = l.shown ?? to, d = to - at;
      l.shown = Math.abs(d) > 3 ? to - Math.sign(d) * 3 : Math.abs(d) < 0.01 ? to : at + d * (1 - Math.exp(-12 * dt));
    }
  }
  ease(k) { const l = this.g.terrain.lifts[k]; return l ? (l.shown ?? 0) - l.off * this.g.terrain.cell : 0; }
  ride(x) { const t = this.g.terrain, k = t.lifts.findIndex((l) => x > l.i0 * t.cell && x < l.i1 * t.cell); return k < 0 ? 0 : this.ease(k); }

  // ------------------------------------------------------------------ hits
  // a nut touched a balloon (the world is locked: the work waits for the end of the step)
  hit(P, b) {
    if (b.popped || b.hitBy || (P.owner && P.owner.team === b.team && P.kind !== 'fallnut')) return;
    if (P.burst) return; // one nut, one balloon
    P.burst = b.hitBy = true;
    this.g.afterStep.push(() => {
      this.pop(b, P.owner);
      if (P.dead) return;
      // spent on it: the nut drops away under the burst balloon (a chestnut burr goes off there and then)
      const v = P.body.getLinearVelocity();
      P.body.setLinearVelocity(V(v.x * 0.15, v.y * 0.15));
      P.firstHit = true; P.hitT = 0;
      if (P.type === 'burr') P.fuse = 0.02;
      if (P === this.g.lead && this.g.shotAim) P.owner.lastShot = { x: b.x, y: b.y, z: P.z, ...this.g.shotAim };
    });
  }

  blast(x, y, r, owner) {
    for (const b of this.balloons) if (!b.popped && !(owner && owner.team === b.team) && Math.hypot(b.x - x, b.y - y) < r + b.r * 0.6) this.pop(b, owner);
  }

  pop(b, owner) {
    if (b.popped) return;
    const g = this.g, t = g.terrain;
    b.popped = true;
    b.hitBy = false;
    b.goneAt = g.time;
    const left = this.balloons.filter((q) => q.lift === b.lift && !q.popped).length;
    g.fx.burst(b.x, b.y, 'leaf', 16, { speed: 8, color: b.color });
    g.fx.burst(b.x, b.y, 'star', 8, { speed: 6 });
    g.fx.add({ x: b.x, y: b.y, vx: 0, vy: 0, type: 'ring', life: 0.35, size: 0.8, grow: 12, color: 'rgba(255,255,255,0.95)', g: 0, drag: 0 });
    g.fx.text(b.x, b.y + 1.4, left ? '펑! 섬이 내려앉는다' : '마지막 풍선!', left ? '#ffe45c' : '#ff8a6a', 1.15, { life: 1.8 });
    g.fx.shake(0.2);
    g._sfx('explode_small', { vol: 0.9, pitch: 1.5 });
    g._sfx('boing', { vol: 0.8, pitch: 0.6 });
    g._hap('block', 'mushroom');
    if (owner) owner.stats.pops = (owner.stats.pops || 0) + 1;
    const rider = g.players[b.team];
    if (left && rider && !rider.dead) g._hurt(rider, 10 / g.land.tough, owner === rider ? null : owner); // (the jolt)
    const l = t.lifts[b.lift];
    this.moves = this.moves.filter((m) => m.k !== b.lift || !(m.fall = m.fall || !left)); // (one long fall replaces the short ones)
    this.moves.push(left ? { k: b.lift, rows: -Math.round((b.drop || 3) / t.cell), every: 3 } : { k: b.lift, rows: -(l.j1 + l.off + 2), every: 1, fall: true });
    this._seat();
  }

  // ------------------------------------------------------------------ per physics tick
  tick() {
    if (!this.moves.length) return;
    const g = this.g, t = g.terrain;
    this.t++;
    for (const m of this.moves) {
      if (this.t % m.every) continue;
      const s = Math.sign(m.rows), l = t.lifts[m.k], x0 = l.i0 * t.cell, x1 = l.i1 * t.cell, y0 = (l.j0 + l.off) * t.cell;
      m.rows -= s;
      t.shift(m.k, s);
      // whoever stands on it rides along
      for (const p of g.players) this._carry(p.dead ? null : p.body, x0, x1, y0, s * t.cell, p.padFlight);
      for (const B of g.blocks) if (!B.dead) this._carry(B.body, x0, x1, y0, s * t.cell);
    }
    this.moves = this.moves.filter((m) => m.rows);
    t.syncPhysics();
    this._seat();
    if (!this.moves.length) for (const p of g.players) if (!p.dead) p.body.setLinearVelocity(V(p.body.getLinearVelocity().x * 0.3, 0));
  }

  _carry(body, x0, x1, y0, dy, flying) {
    if (!body || flying) return;
    const q = body.getPosition();
    if (q.x < x0 || q.x > x1 || q.y < y0) return;
    // only what rests on it: not a cart in mid-air
    if (Math.abs(body.getLinearVelocity().y) > 4) return;
    body.setPosition(V(q.x, q.y + dy));
    body.setAwake(true);
  }

  // ------------------------------------------------------------------ for the CPU and the aim guide
  obstacles() {
    const out = [];
    for (const h of this.hands) for (let d = -(h.tail || 0); d <= h.len - (h.tail || 0); d += h.w * 0.9) out.push({ x: h.x + Math.cos(h.a * RAD) * d, y: h.y + Math.sin(h.a * RAD) * d, rad: h.w * 0.55, kind: 'hand' });
    return out;
  }

  solids() { return this.hands.map((h) => h.body).filter(Boolean); }

  // the other side's balloons still up
  targets(team) { return this.balloons.filter((b) => !b.popped && b.team !== team); }

  // ------------------------------------------------------------------ lockstep state
  state() { return this.balloons.length ? { b: this.balloons.map((b) => (b.popped ? 1 : 0)) } : undefined; }

  load(s) {
    this.moves = [];
    this.balloons.forEach((b, i) => { b.popped = !!(s && s.b && s.b[i]); b.hitBy = false; b.world = null; b.body = null; });
    this.bodies();
  }

  // ------------------------------------------------------------------ the flat look
  drawBack(ctx) {
    const g = this.g, L = g.laws, tm = g.time;
    ctx.save();
    ctx.lineCap = 'round';
    for (const w of L.winds) {
      const [x0, y0, x1, y1] = w.box, s = L.blow(w), a = Math.atan2(-w.ay * s, w.ax * s);
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 0.09;
      for (let i = 0; i < 14; i++) {
        const u = (i * 0.618 + tm * 0.25) % 1, v = (i * 0.381) % 1, along = Math.abs(w.ax) > Math.abs(w.ay);
        const x = along ? (s * w.ax > 0 ? x0 + u * (x1 - x0) : x1 - u * (x1 - x0)) : x0 + v * (x1 - x0), y = along ? y0 + v * (y1 - y0) : s * w.ay > 0 ? y0 + u * (y1 - y0) : y1 - u * (y1 - y0);
        ctx.beginPath(); ctx.moveTo(x, -y); ctx.lineTo(x + Math.cos(a) * 1.4, -y + Math.sin(a) * 1.4); ctx.stroke();
      }
    }
    for (const w of L.wells) { ctx.strokeStyle = 'rgba(200,190,255,0.25)'; ctx.lineWidth = 0.08; for (let k = 0; k < 3; k++) { const r = w.r0 + ((k / 3 + 1 - (tm * 0.2) % 1) % 1) * (w.r - w.r0); ctx.beginPath(); ctx.arc(w.x, -w.y, r, 0, 7); ctx.stroke(); } }
    ctx.restore();
  }

  drawFront(ctx) {
    const g = this.g, L = g.laws, tm = g.time, HUE = ['#ff6fb1', '#5fd0ff', '#ffc94a'];
    ctx.save();
    for (const b of this.balloons) {
      if (b.popped) continue;
      const y = -b.y - Math.sin(tm * 1.1 + b.ph) * 0.15;
      ctx.strokeStyle = 'rgba(90,60,40,0.8)'; ctx.lineWidth = 0.07;
      ctx.beginPath(); ctx.moveTo(b.x, y + b.r); ctx.lineTo(b.x, y + b.r + 5); ctx.stroke();
      ctx.fillStyle = b.color || '#ff6a5a';
      ctx.beginPath(); ctx.ellipse(b.x, y, b.r, b.r * 1.08, 0, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.ellipse(b.x - b.r * 0.35, y - b.r * 0.35, b.r * 0.25, b.r * 0.35, 0.5, 0, 7); ctx.fill();
    }
    for (const h of this.hands) {
      h.shown += (h.a - h.shown) * 0.12;
      ctx.save(); ctx.translate(h.x, -h.y); ctx.rotate(-h.shown * RAD);
      ctx.fillStyle = '#c8963c'; ctx.strokeStyle = '#4a3212'; ctx.lineWidth = 0.12;
      ctx.beginPath(); ctx.rect(-(h.tail || 0), -h.w / 2, h.len, h.w); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, h.w * 0.9, 0, 7); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    L.doors.forEach((d, i) => { for (const [x, y] of [d.a, d.b]) {
      ctx.save(); ctx.translate(x, -y);
      ctx.fillStyle = HUE[i % 3]; ctx.globalAlpha = 0.35 + 0.1 * Math.sin(tm * 3 + i);
      ctx.beginPath(); ctx.ellipse(0, 0, d.r * 0.55, d.r, 0, 0, 7); ctx.fill();
      ctx.globalAlpha = 1; ctx.strokeStyle = HUE[i % 3]; ctx.lineWidth = 0.22; ctx.stroke();
      ctx.restore();
    } });
    ctx.restore();
  }
}

