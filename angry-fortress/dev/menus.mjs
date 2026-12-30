// The map picker, the campaign and a stage card, as pictures.   node dev/menus.mjs <out dir>
import { open } from './lib.mjs';
const out = process.argv[2], { page, close } = await open({ look: '2d' });
await page.evaluate(() => { const s = {}; for (const id of ['spring-1', 'spring-2', 'spring-islet', 'spring-paddy', 'spring-shrooms', 'spring-3', 'summer-1']) s[id] = [true, true, false]; localStorage.setItem('af.campaign', JSON.stringify({ stars: s })); });
await page.reload(); await page.waitForFunction(() => window.__af);
await page.click('#btn-solo'); await page.waitForTimeout(900); await page.screenshot({ path: `${out}/u-camp.png` });
await page.click('#camp-tabs button:nth-child(1)'); await page.waitForTimeout(500); await page.screenshot({ path: `${out}/u-spring.png` });
await page.click('[data-stage="spring-2"]'); await page.waitForTimeout(600); await page.screenshot({ path: `${out}/u-stage.png` });
await page.click('#stage-go'); await page.waitForTimeout(2300); await page.screenshot({ path: `${out}/u-foe.png` });
await page.evaluate(() => window.__af.startBattle({ mode: 'pvp', theme: 'palace', wind: 'off', timer: 0, guide: true, seed: 5 })); await page.waitForTimeout(1300); await page.screenshot({ path: `${out}/u-law.png` });
await page.waitForTimeout(4500); await page.screenshot({ path: `${out}/u-turn.png` });
await close();
