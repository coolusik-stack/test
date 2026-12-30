// The photographs of the maps in the menus (assets/maps).   node dev/portraits.mjs map ...
import { writeFileSync } from 'node:fs';
import { open } from './lib.mjs';
const { page, battle, close } = await open({ W: 640, H: 344, D: 1 });
for (const t of process.argv.slice(2)) {
  await battle({ theme: t, mode: 'pvp' });
  await page.evaluate(() => {
    g.paused = false; for (let i = 0; i < 700 && g.state !== 'aim'; i++) g.update(1 / 60); g.paused = true;
    const D = g.r3d.dir;
    D.shot = function (w, h) { const b = this.bounds(), top = g.gadgets.balloons.length ? 1 : -4; return { ...this.fit([[b.x0 + 2, b.y0 + 1], [b.x1 - 2, b.y0 + 1], [b.x0 + 2, b.y1 + top], [b.x1 - 2, b.y1 + top]], -0.28, 0.24, 34, w, h, { tight: 'pull' }), t: 0.01 }; };
    run(1.2); document.querySelector('#hud').style.display = 'none'; g.r3d.overlay = () => {}; g._drawScreenFx = g._drawOffscreen = () => {}; g.draw();
  });
  const png = (await page.screenshot()).toString('base64');
  const web = await page.evaluate(async (d) => { const im = new Image(); im.src = 'data:image/png;base64,' + d; await im.decode(); const c = document.createElement('canvas'); c.width = 384; c.height = 206; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, 384, 206); return c.toDataURL('image/webp', 0.82).split(',')[1]; }, png);
  writeFileSync(new URL(`../assets/maps/${t}.webp`, import.meta.url), Buffer.from(web, 'base64'));
  await page.evaluate(() => { document.querySelector('#hud').style.display = ''; });
}
await close();
