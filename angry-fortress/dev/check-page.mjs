// Does the page built by scripts/page.mjs start and play?   node dev/check-page.mjs <folder>
import { chromium } from 'playwright';
import { serve } from '../tests/serve.mjs';
const s = await serve(process.argv[2]), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await (await b.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true })).newPage(), bad = [];
p.on('pageerror', (e) => bad.push(e.message)); p.on('response', (r) => { if (r.status() >= 400 && !/\.(glb|mp3)$|site\.json|sw\.js/.test(r.url())) bad.push(`${r.status()} ${r.url()}`); });
await p.goto(`${s.url}index.html?hq=1&menu=1&look=3d`);
await p.waitForFunction(() => window.__af && window.planck);
for (const theme of ['ships', 'candy']) {
  await p.evaluate((t) => window.__af.startBattle({ mode: 'pvp', theme: t, wind: 'off', timer: 0, guide: true, seed: 5 }), theme);
  await p.waitForFunction(() => window.__af.game.r3d, null, { timeout: 60000 });
  const r = await p.evaluate(() => { const g = window.__af.game; g.paused = false; for (let i = 0; i < 900 && g.state !== 'aim'; i++) g.update(1 / 60); g.launch(0.7, 0.8); for (let i = 0; i < 1500 && g.turnNo < 2; i++) g.update(1 / 60); g.draw(); return { turn: g.turnNo, sky: !!g.r3d.sky.skyU.t.value }; });
  console.log(theme, JSON.stringify(r));
}
console.log(bad.length ? bad.join('\n') : 'no errors');
await b.close(); process.exit(bad.length ? 1 : 0);
