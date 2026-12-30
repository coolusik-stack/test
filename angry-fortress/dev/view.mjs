// What a map looks like while you aim.   node dev/view.mjs <out dir> map[:power[:degrees]] ...
import { open } from './lib.mjs';
const [out, ...maps] = process.argv.slice(2), { page, battle, run, close } = await open();
for (const t of maps) {
  const [id, pw = 0.75, deg = 50] = t.split(':');
  await battle({ theme: id, wind: 'normal' });
  await run(8, "g.state==='aim'"); await run(1);
  await page.evaluate(([p, d]) => { g.aim = { power: +p, angle: (+d * Math.PI) / 180, sx: 0, sy: 0 }; }, [pw, deg]);
  await run(0.8);
  await page.screenshot({ path: `${out}/v-${id}.png` });
}
await close();
