// The 3D world is drawing only: a match in it starts, a shot flies and lands, the islands are
// re-cut round the crater, and nothing errors. Its camera keeps a promise on every map and screen
// shape: while you aim, both captains stand in the free part of the picture, clear of the bars and
// buttons, and a pull sends the nut the opposite way on screen. Without WebGL the game stays 2D.
export default {
  name: 'look3d',
  what: '3D 화면: 발사 · 입체 땅 파임 · 26개 맵 조준 구도 · 당긴 반대로 발사 · WebGL 없으면 2D',
  async run(t) {
    await Promise.all([match(t), framing(t), plain(t)]);
  },
};

const on3d = (page) => page.waitForFunction(() => !!window.__af.game.r3d, null, { timeout: 60000 }).then(() => true, () => false);
const battle = (page, theme) => page.evaluate((id) => window.__af.startBattle({ mode: 'pvp', difficulty: 'normal', theme: id, wind: 'off', timer: 0, guide: true, seed: 777, flip: false }), theme);

async function match(t) {
  const page = await t.page({ query: '?look=3d' });
  await battle(page, 'oak');
  if (!await on3d(page)) { t.check(false, 'the 3D world did not start (WebGL is on in this browser)'); return; }
  const r = await page.evaluate(() => {
    // stepped by hand: software WebGL draws far slower than the match runs
    const g = window.__af.game, w = g.r3d, run = (sec, until) => { g.paused = false; for (let i = 0; i < sec * 60; i++) { g.update(1 / 60); w.step(1 / 60, innerWidth, innerHeight, 0, 0); if (until && until()) break; } g.paused = true; };
    run(12, () => g.state === 'aim');
    run(2);
    const v0 = w.terrainVersion, tri0 = w.land.strips.map((s) => s.mesh.geometry.index.count);
    g.draw();
    g._fire(0.8, 0.68);
    run(40, () => ['aim', 'over'].includes(g.state));
    run(0.5);
    g.draw();
    return {
      state: g.state, v: w.terrainVersion, tv: g.terrain.version, v0, cut: w.land.strips.filter((s, i) => s.mesh.geometry.index.count !== tri0[i]).length,
      blocks: w.blocks.map.size, live: g.blocks.filter((b) => !b.dead).length, info: w.info(), move: w.folk.caps.map((c) => c.s.now),
    };
  });
  t.check(r.state === 'aim', `the match got stuck (${r.state})`);
  t.check(r.v === r.tv, `islands not re-cut after the shot (3D ${r.v}, terrain ${r.tv})`);
  t.check(r.v !== r.v0 && r.cut > 0, 'the shot left no crater in 3D');
  t.check(r.cut < 8, `a single crater re-cut the whole map (${r.cut} strips)`);
  t.check(r.blocks === r.live, `3D blocks ${r.blocks} vs live blocks ${r.live}`);
  t.check(r.info.calls < 260 && r.info.tris < 450000, `too heavy for a phone: ${r.info.calls} draws, ${r.info.tris} triangles`);
  t.check(page.errors.length === 0, page.errors.join(' | '));
  await t.shot(page, 'oak');
  t.note(`${r.info.calls} draws, ${Math.round(r.info.tris / 1000)}k triangles, crater strip ${r.info.build.toFixed(0)} ms`);
}

// Only the camera's sums, for every map on three screens: the match itself stays 2D, so it is quick.
async function framing(t) {
  const page = await t.page();
  const maps = await page.evaluate(async () => (await import('./js/levels.js')).THEME_ORDER);
  const bad = [];
  let n = 0;
  for (const id of maps) {
    await battle(page, id);
    const r = await page.evaluate(async () => {
      const { Director } = await import('./js/world3d/director.js');
      const g = window.__af.game, D = new Director(g, { front: new Float32Array(289).fill(3) }), out = [];
      g.paused = false;
      for (let i = 0; i < 900 && g.state !== 'aim'; i++) g.update(1 / 60);
      g.paused = true;
      for (const [W, H, top, bottom] of [[844, 390, 60, 84], [1024, 768, 60, 84], [390, 844, 120, 180]]) for (const z of [0, 1.6, -1.4]) {
        g.players[0].z = z; // in the middle, or stepped aside
        D.s = D.hold = null;
        for (let i = 0; i < 4; i++) D.update(5, W, H, 0, 0);
        g.players.forEach((p, k) => {
          const q = p.body.getPosition(), a = D.project(q.x, q.y - 0.7, p.z, W, H), b = D.project(q.x, q.y + 1.8, p.z, W, H);
          const side = k ? 14 : 28; // the near one is drawn bigger
          if (a.x < side || a.x > W - side || b.y < top || a.y > H - bottom) out.push(`${W}x${H} z${z} ${k ? 'other side' : 'shooter'} at ${Math.round(a.x)},${Math.round(b.y)}-${Math.round(a.y)}`);
          if (!k && a.y - b.y < H * (W > H ? 0.1 : 0.05)) out.push(`${W}x${H} shooter only ${Math.round(a.y - b.y)}px tall`);
        });
        // pulling down and back on screen throws up and forward on screen
        const p = g.players[g.turn], rest = { ...g.restPos(p), z }, ang = D.aimAngle(rest, -70, 40, W, H);
        const o = D.project(rest.x, rest.y, z, W, H), e = D.project(rest.x + Math.cos(ang), rest.y + Math.sin(ang), z, W, H);
        const off = Math.abs(Math.atan2(e.y - o.y, e.x - o.x) - Math.atan2(-40, 70));
        if (off > 0.06) out.push(`${W}x${H} aim leans ${(off * 57).toFixed(0)}° from the pull`);
      }
      return out;
    });
    n++;
    for (const m of r) bad.push(`${id} ${m}`);
  }
  t.check(!bad.length, `aiming view: ${bad.slice(0, 8).join('; ')}`);
  t.check(page.errors.length === 0, page.errors.join(' | '));
  t.note(`aiming view checked on ${n} maps × 3 screens × 3 places across the island`);
}

async function plain(t) {
  const page = await t.page({ query: '?look=3d', init: 'tests/fixtures/nowebgl.js' });
  await battle(page, 'oak');
  await page.waitForFunction(() => window.__af.game && window.__af.game.state === 'aim', null, { timeout: 20000 });
  await page.waitForTimeout(2500);
  const r = await page.evaluate(() => { const g = window.__af.game, c = document.querySelector('#game').getContext('2d').getImageData(200, 200, 1, 1).data; return { r3d: !!g.r3d, drawn: c[3] > 0, layer: !!document.querySelector('#game3d') }; });
  t.check(!r.r3d && r.drawn, 'without WebGL the match should be drawn in 2D');
  t.check(!r.layer, 'a dead 3D layer was left on the page');
  page.errors.length = 0; // three.js says it could not get a context: expected here
}
