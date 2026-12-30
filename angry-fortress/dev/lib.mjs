// Drives the real game in a headless browser, for looking at things and for measuring them.
// The scripts beside this one use it; none of them is part of npm test or of the game.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { serve } from '../tests/serve.mjs';
const root = new URL('..', import.meta.url).pathname;
export async function open({ W = 844, H = 390, D = 1, look = '3d' } = {}) {
  const server = await serve(root), browser = await chromium.launch(look === '3d' ? { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } : {});
  const page = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: D, isMobile: true, hasTouch: true })).newPage();
  page.on('pageerror', (e) => console.log('PAGEERR', e.stack?.slice(0, 500)));
  page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) console.log('console', m.text().slice(0, 300)); });
  await page.goto(`${server.url}index.html?hq=1&menu=1&look=${look}`);
  await page.waitForFunction(() => window.__af && window.planck);
  // start a match and stop its clock: run() moves it on by hand (software WebGL draws far slower than the match runs)
  const battle = async (o) => {
    await page.evaluate((q) => window.__af.startBattle({ mode: 'cpu', difficulty: 'normal', wind: 'off', timer: 0, guide: true, seed: 777, flip: false, firstTurn: 0, starts: [0, 0], ...q }), o);
    if (look === '3d') await page.waitForFunction(() => window.__af.game.r3d, null, { timeout: 90000 });
    await page.addStyleTag({ content: '*{transition-duration:.01s!important}' });
    await page.evaluate(() => {
      const g = window.g = window.__af.game; g.paused = true;
      window.run = (sec, until) => { g.paused = false; try { for (let i = 0; i < sec * 60; i++) { g.update(1 / 60); g.r3d?.step(1 / 60, innerWidth, innerHeight, 0, 0); if (until && until(g)) break; } g.draw(); } finally { g.paused = true; } };
    });
  };
  const run = (s, until) => page.evaluate(([a, u]) => window.run(a, u && new Function('g', 'return ' + u)), [s, until]);
  return { page, browser, server, battle, run, close: async () => { await browser.close(); await server.close?.(); process.exit(0); } };
}
// several pictures on one sheet
export async function sheet(out, cols, width, files) {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: cols * width, height: 100 } });
  await p.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},${width}px)">${files.map((f) => `<img style="width:100%;display:block" src="data:image/png;base64,${readFileSync(f).toString('base64')}">`).join('')}`);
  await p.screenshot({ path: out, fullPage: true, type: out.endsWith('jpg') ? 'jpeg' : 'png' });
  await b.close();
}
