// Moments of a CPU match on a map.   node dev/act.mjs <out dir> <map> [pictures=6] [seed=777]
import { open } from './lib.mjs';
const [out, id, n = 6, seed = 777] = process.argv.slice(2), { page, battle, run, close } = await open();
await battle({ theme: id, wind: 'normal', seed: +seed, difficulty: 'hard' });
await page.evaluate(() => { g.players[0].isAI = true; });
for (let i = 0; i < +n; i++) { await run(40, `(g.state==='flight'&&g.shotTick>70&&g.turnNo>=${1 + i * 2})||g.over||g.gadgets.busy`); await run(0.4); await page.screenshot({ path: `${out}/m-${id}-${i}.png` }); await run(2); }
await close();
