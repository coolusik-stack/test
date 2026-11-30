// The 3D look (trial) is drawing only: a match in it starts, a shot flies and lands, the islands
// rebuild after the crater, and nothing errors. Where the browser has no WebGL the game stays 2D.
export default {
  name: 'look3d',
  what: '3D 화면·3D 카메라(시험): 한 판 시작 · 발사 · 땅 파임 뒤 다시 그리기 · 오류 없음',
  async run(t) {
    for (const look of ['3d', '3dcam']) await one(t, look);
  },
};

async function one(t, look) {
    const page = await t.page({ query: '?look=' + look });
    await page.evaluate(() => window.__af.startBattle({ mode: 'pvp', difficulty: 'normal', theme: 'oak', wind: 'off', timer: 0, guide: true, seed: 777, flip: false }));
    await page.waitForFunction(() => { const g = window.__af.game; return g && g.state === 'aim'; }, null, { timeout: 15000 });
    const on = await page.waitForFunction(() => !!window.__af.game.r3d, null, { timeout: 15000 }).then(() => true, () => false);
    if (!on) {
      t.note(`${look}: no WebGL in this browser, stayed 2D (nothing to check)`);
      return;
    }
    await page.waitForTimeout(500);
    const v0 = await page.evaluate(() => window.__af.game.r3d.terrainVersion);
    await page.evaluate(() => window.__af.game._fire(0.8, 0.68));
    await page.waitForFunction(() => ['aim', 'over'].includes(window.__af.game.state), null, { timeout: 40000 });
    await page.waitForTimeout(400);
    const r = await page.evaluate(() => {
      const g = window.__af.game, r3 = g.r3d;
      return { v: r3.terrainVersion, tv: g.terrain.version, blocks: r3.blocks.size, live: g.blocks.filter((b) => !b.dead).length, trees: r3.trees.size, build: r3.buildMs, frame: r3.lastMs };
    });
    t.check(r.v === r.tv, `${look}: islands not redrawn after the shot (3D ${r.v}, terrain ${r.tv})`);
    t.check(r.v !== v0, `${look}: the shot made no crater to redraw`);
    t.check(r.blocks === r.live, `${look}: 3D blocks ${r.blocks} vs live blocks ${r.live}`);
    t.check(page.errors.length === 0, page.errors.join(' | '));
    await t.shot(page, 'oak-' + look);
    t.note(`${look}: island rebuild ${r.build.toFixed(1)} ms, frame ${r.frame.toFixed(1)} ms (software WebGL), ${r.blocks} blocks, ${r.trees} trees`);
}
