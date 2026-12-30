// How heavy each map is to draw in 3D while you aim.   node dev/weight.mjs map ...
import { open } from './lib.mjs';
const { page, battle, run, close } = await open();
for (const t of process.argv.slice(2)) { await battle({ theme: t }); await run(8, "g.state==='aim'"); await run(1); const i = await page.evaluate(() => { g.draw(); return g.r3d.info(); }); console.log(t.padEnd(9), `${i.calls} draws, ${Math.round(i.tris / 1000)}k triangles, crater ${Math.round(i.build)} ms`); }
await close();
