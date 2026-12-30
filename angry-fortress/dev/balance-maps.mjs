// CPU against CPU, map by map.   node dev/balance-maps.mjs <matches> <first seed> map ...
import { open } from './lib.mjs';
const [N, F, ...maps] = process.argv.slice(2), { page, close } = await open({ look: '2d' });
for (const m of maps) {
  const t0 = Date.now();
  const r = await page.evaluate(async ({ m, N, F }) => {
    const { Game } = await import('./js/game.js'), o = { n: 0, left: 0, first: 0, falls: 0, turns: 0, hits: 0, shots: 0, pops: 0, stuck: 0, moved: 0, tmin: 99, tmax: 0, ms: 0 };
    for (let k = F; k < F + N; k++) {
      let s = 7919 * (k + 1);
      Math.random = () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) ^ Math.imul(s ^ (s >>> 13), 0x297a2d39) ^ (s + 0x6d2b79f5)) >>> 0) / 4294967296;
      const g = new Game(document.createElement('canvas'), { mode: 'cpu', difficulty: ['hard', 'normal'][k % 2], theme: m, wind: 'normal', timer: 0, guide: false, seed: 900 + k * 131, firstTurn: k % 2, flip: ((k >> 1) & 1) === 1 }, () => {}, { w: 844, h: 390, dpr: 1 });
      g.players[0].isAI = true;
      for (let f = 0; f < 36000 && !g.over && g.stateT < 40; f++) { const a = performance.now(), th = g.state === 'ai-think'; g.update(1 / 60); if (th) o.ms = Math.max(o.ms, performance.now() - a); }
      const w = g.players[0].dead ? 1 : 0;
      o.n++; if (!g.over) o.stuck++; if (w === (g.flip ? 1 : 0)) o.left++; if (w === k % 2) o.first++; if (g.players.some((q) => q.fell)) o.falls++;
      o.turns += g.turnNo; o.tmin = Math.min(o.tmin, g.turnNo); o.tmax = Math.max(o.tmax, g.turnNo); o.moved += g.terrain.lifts.reduce((a, l) => a + Math.abs(l.off), 0) / 4;
      for (const q of g.players) { o.hits += q.stats.hits; o.shots += q.stats.shots; o.pops += q.stats.pops || 0; }
    }
    return o;
  }, { m, N: +N, F: +F });
  const pc = (a, b = r.n) => `${Math.round((a / b) * 100)}%`;
  console.log(m.padEnd(9), `n${r.n} left ${pc(r.left)} first ${pc(r.first)} falls ${pc(r.falls)} turns ${(r.turns / r.n).toFixed(1)} (${r.tmin}-${r.tmax}) hit ${pc(r.hits, r.shots)} pops ${r.pops} moved ${(r.moved / r.n).toFixed(1)}m stuck ${r.stuck} think ${Math.round(r.ms)}ms ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
await close();
