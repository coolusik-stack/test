// Friend matches the hard way: whole matches over a slow relay (150 ms each way) that goes dark for
// three seconds at random moments, with rematches in between. Not part of npm test (it takes minutes).
//   node tests/soak.mjs [matches=2] [seed=1] [first map=0]   (each rematch is on the next map of the menu)
import { chromium } from 'playwright';
import { serve } from './serve.mjs';
import { startRelay } from '../relay/local.mjs';
import { pairUp, drift } from './suites/friend.mjs';

const MATCHES = Number(process.argv[2] || 2);
const FIRST = Number(process.argv[4] || 0);
let seed = Number(process.argv[3] || 1) * 7919;
const rnd = () => ((seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) ^ (seed + 0x6d2b79f5)) >>> 0) / 4294967296;
const server = await serve(new URL('..', import.meta.url).pathname), relay = await startRelay(0, { delay: 150 }), browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
await context.addInitScript(() => { window.__afNetDebug = true; });
const errors = [];
const page = async () => { const p = await context.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(`${server.url}index.html?look=2d&menu=1&relay=${encodeURIComponent(relay.url)}`); await p.waitForFunction(() => window.__af && window.planck); return p; };
const A = await page(), B = await page();
const st = (P) => P.evaluate(() => { const g = window.__af.game, vis = (s) => { const e = document.querySelector(s); return e && !e.disabled && e.offsetParent !== null && !e.closest('[hidden]'); }; return { m: window.__af.online?.match?.id, on: window.__af.online?.status, s: g?.state, t: g?.turn, n: g?.turnNo, over: !!g?.over, mine: g && g.state === 'aim' && !g.players[g.turn].remote, again: vis('#btn-again'), pick: vis('#pick-maps .map'), snap: JSON.stringify(g?.lastSnap), k: g?.shotTick, lost: vis('#netlost') }; });
await pairUp(A, B);
let done = 0, drops = 0, turns = 0, bad = 0, last = Date.now(), stall = 0, key = '', nextDrop = Date.now() + 8000 + rnd() * 12000, seen = 0, darkUntil = 0, lastN = -1;
const t0 = Date.now();
while (done < MATCHES && Date.now() - t0 < MATCHES * 240000) {
  const a = await st(A), b = await st(B), k = JSON.stringify([a.m, b.m, a.s, b.s, a.n, b.n, a.k, b.k, a.over, b.over, a.pick, b.pick]);
  if (k !== key) { key = k; last = Date.now(); } else if (Date.now() - last > stall) { stall = Date.now() - last; }
  if (Date.now() - last > 60000) { console.log('STUCK', JSON.stringify([a, b].map((q) => ({ ...q, snap: undefined })))); await A.screenshot({ path: '/tmp/soakA.png' }); await B.screenshot({ path: '/tmp/soakB.png' }); break; }
  if (Date.now() > nextDrop) { relay.outage(3000); drops++; darkUntil = Date.now() + 3000; nextDrop = Date.now() + 12000 + rnd() * 25000; }
  if (a.over && b.over && a.m === b.m) {
    if (seen !== a.m) { seen = a.m; done++; if (a.snap !== b.snap) bad++; }
    if (done >= MATCHES) break;
    for (const [P, s] of [[A, a], [B, b]]) { if (s.pick) await P.evaluate((k) => { const l = document.querySelectorAll('#pick-maps .map'); l[k % (l.length - 1)].click(); }, done - 1 + FIRST); else if (s.again) await P.evaluate(() => document.querySelector('#btn-again').click()); }
    await A.waitForTimeout(700);
    continue;
  }
  if (a.n === b.n && a.m === b.m && a.n !== lastN && a.s !== 'flight' && b.s !== 'flight' && a.s !== 'settle' && b.s !== 'settle' && a.n > 1) { lastN = a.n; turns++; if (a.snap !== b.snap) { bad++; console.log('differ at', a.m, a.n); } }
  for (const [P, s] of [[A, a], [B, b]]) if (s.mine && s.on === 'paired') await P.evaluate(async () => { const g = window.__af.game, { planShot } = await import('./js/ai.js'); if (g.state !== 'aim') return; const q = planShot(g, g.players[g.turn], 'hard'); g.selectBird(q.type); g.launch(q.power, q.angle); });
  await A.waitForTimeout(200);
}
const d = [await drift(A), await drift(B)];
console.log(JSON.stringify({ matches: done, turns, drops, differ: bad, drift: d, longestStall_s: +(stall / 1000).toFixed(1), errors: errors.slice(0, 3), secs: Math.round((Date.now() - t0) / 1000) }));
await browser.close(); await server.close(); await relay.close();
process.exit(done === MATCHES && !bad && !d[0] && !d[1] && !errors.length && stall < 15000 ? 0 : 1);
