// 오늘의 한 판: one target range a day, the same for everybody. The date picks the map, the wind and
// where the targets hang; you get one nut of each kind and five shots. No server: two phones with the
// same date work out the same range. Best score, streak and the day's shot-by-shot row stay on the phone.
import { WORLD } from './terrain.js';
import { rng, storage, clamp } from './util.js';
import { THEME_ORDER } from './levels.js';

const V = (x, y) => window.planck.Vec2(x, y);
const BAD = ['shrooms', 'tiers', 'decks', 'cliffs', 'well', 'pavilion', 'crevasse', 'paddy', 'pillars', 'icecave', 'mirror', 'balloons', 'comb', 'clock']; // storeys, walls and gaps hide the targets
const MAPS = THEME_ORDER.filter((t) => !BAD.includes(t));
export const SHOTS = 5;
export const NEED = [300, 700, 1100]; // points for one, two and three stars

export const dayKey = (d = new Date()) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
export const dayText = (k) => `${Math.floor(k / 100) % 100}월 ${k % 100}일`;
const seedOf = (k) => (Math.imul(k, 2654435761) ^ (k >>> 3)) >>> 0;

export function dailyOpts(key = dayKey()) {
  const r = rng(seedOf(key));
  r();
  const theme = MAPS[Math.floor(r() * MAPS.length)];
  return { mode: 'cpu', difficulty: 'easy', theme, wind: r() < 0.6 ? 'normal' : 'off', timer: 0, guide: true, calm: true, seed: seedOf(key) % 1e9, flip: false, starts: [0, 0], firstTurn: 0, daily: key, names: ['나', '허수아비'] };
}

export class Daily {
  constructor(g) {
    this.g = g;
    this.score = 0;
    this.shots = []; // targets hit by each shot
    this.popped = 0;
    const me = g.players[0], foe = g.players[1], r = rng(seedOf(g.opts.daily) ^ 0x5a17);
    for (const k in me.ammo) me.ammo[k] = 1;
    const a = me.body.getPosition().x, b = foe.body.getPosition().x, dir = Math.sign(b - a), span = Math.abs(b - a), T = (this.targets = []);
    const free = (x, y, rad) => { for (let q = 0; q < 12; q++) if (g.terrain.solid(x + Math.cos(q / 1.9) * (rad + 0.2), y + Math.sin(q / 1.9) * (rad + 0.2))) return false; return T.every((t) => Math.hypot(t.x - x, t.y - y) > 2.6) && Math.hypot(b - x, foe.body.getPosition().y - y) > 3 && g.forest.trees.every((t) => Math.hypot(t.x - x, t.ground + t.h - y) > t.canopyR + rad); };
    // near the ground, in the sky, and one small golden one
    for (const [kind, n] of [['low', 3], ['sky', 3], ['gold', 1]]) for (let i = 0, tries = 0; i < n && tries < 300; tries++) {
      const x = a + dir * (9 + r() * (span - 9)), top = g.terrain.surfaceY(x), rad = kind === 'gold' ? 0.55 : 0.85;
      const base = top > WORLD.SEA + 0.5 ? top : WORLD.SEA + 6, y = base + (kind === 'low' ? 1.5 + r() * 0.8 : kind === 'sky' ? 4.5 + r() * 6 : 3 + r() * 9);
      if (y > 26 || !free(x, y, rad)) continue;
      T.push({ kind, x, y, r: rad, pts: kind === 'gold' ? 300 : kind === 'sky' ? 150 : 100, got: false, ph: r() * 6 });
      i++;
    }
    this.total = T.length;
  }

  // the match rebuilds its world at every hand-over: hang the targets again
  bodies() {
    for (const t of this.targets) {
      t.body = null;
      if (t.got) continue;
      t.body = this.g.world.createBody({ type: 'static', position: V(t.x, t.y) });
      t.body.createFixture(window.planck.Circle(t.r), { isSensor: true });
      t.body.setUserData({ kind: 'target', ref: t });
    }
  }

  pop(t) {
    if (t.got) return;
    t.got = true;
    t.goneAt = this.g.time;
    const g = this.g, n = (this.shots[this.shots.length - 1] = (this.shots[this.shots.length - 1] || 0) + 1), pts = t.pts * Math.min(3, n);
    this.popped++;
    this.score += pts;
    g.afterStep.push(() => { if (t.body) { g.world.destroyBody(t.body); t.body = null; } });
    g.fx.burst(t.x, t.y, 'star', 12, { speed: 6 });
    g.fx.burst(t.x, t.y, 'leaf', 8, { speed: 5 });
    g.fx.text(t.x, t.y + 1, `+${pts}${n > 1 ? ` ×${Math.min(3, n)}` : ''}`, t.kind === 'gold' ? '#ffd21f' : '#fff', 1 + 0.25 * n, { life: 1.6 });
    g._sfx('pickup', { pitch: 0.9 + n * 0.15 });
    if (n > 1) g._sfx('cheer', { vol: 0.8 });
    g._hap('pickup');
    g.emit('daily');
  }

  blast(x, y, r) { for (const t of this.targets) if (!t.got && Math.hypot(t.x - x, t.y - y) < r + t.r) this.pop(t); }

  hurt(dmg) { this.score += Math.round(dmg * 4); this.g.emit('daily'); }

  launch() { this.shots.push(0); this.foe0 = this.g.players[1].dead; }

  get left() { return SHOTS - this.shots.length; }

  // after a shot: over yet?
  after() {
    const g = this.g, foe = g.players[1];
    if (foe.dead && !this.foe0 && foe.fell) { this.score += 300; g.emit('banner', { text: '추락 +300!', sub: '허수아비를 구름 아래로 떨어뜨렸어요' }); }
    return this.left <= 0 || this.popped === this.total || g.players[0].dead;
  }

  result() { return { key: this.g.opts.daily, score: this.score, popped: this.popped, total: this.total, shots: this.shots.slice(), stars: NEED.filter((n) => this.score >= n).length }; }
}

// ---------------------------------------------------------------- the record on this phone
export function record() { return storage.get('af.daily', null) || { streak: 0, last: 0, best: 0, key: 0, score: 0, shots: [] }; }

const yesterday = (k) => { const d = new Date(Math.floor(k / 10000), (Math.floor(k / 100) % 100) - 1, k % 100); d.setDate(d.getDate() - 1); return dayKey(d); };

// the last seven days up to `k`: [{ key, day: '월', score }], oldest first
export function week(k = dayKey(), rec = record()) {
  const out = [];
  for (let i = 0, d = k; i < 7; i++, d = yesterday(d)) out.unshift({ key: d, day: '일월화수목금토'[new Date(Math.floor(d / 10000), (Math.floor(d / 100) % 100) - 1, d % 100).getDay()], score: (rec.week || {})[d] || 0 });
  return out;
}

export function save(res) {
  const r = record(), was = r.key === res.key ? r.score : -1;
  r.newDay = r.last !== res.key;
  if (r.last !== res.key) { r.streak = r.last === yesterday(res.key) ? r.streak + 1 : 1; r.last = res.key; }
  r.isBest = res.score > (r.best || 0);
  r.best = Math.max(r.best || 0, res.score);
  if (res.score > was) { r.key = res.key; r.score = res.score; r.shots = res.shots; }
  const w = (r.week && typeof r.week === 'object') ? r.week : {};
  w[res.key] = Math.max(w[res.key] || 0, res.score);
  r.week = Object.fromEntries(week(res.key).map((d) => d.key).filter((k) => w[k]).map((k) => [k, w[k]]));
  storage.set('af.daily', { week: r.week, streak: r.streak, last: r.last, best: r.best, key: r.key, score: r.score, shots: r.shots });
  return r;
}

// a streak is alive if today's or yesterday's was played
export function streak(k = dayKey()) { const r = record(); return r.last === k || r.last === yesterday(k) ? r.streak : 0; }

export const row = (shots) => Array.from({ length: SHOTS }, (_, i) => (shots[i] == null ? '⬛' : ['⬜', '🟨', '🟩'][clamp(shots[i], 0, 2)] && shots[i] > 2 ? '🌟' : ['⬜', '🟨', '🟩'][clamp(shots[i], 0, 2)])).join('');
