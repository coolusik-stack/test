// Carts use the island's depth (js/side.js): whatever lies on the middle line (a felled tree, its
// stump, a fort) never shuts the road, a step aside clears your own line of fire and costs you your
// cover, the boar misses, and two phones agree on all of it.
export default {
  name: 'sidestep',
  what: '옆으로 비켜서기: 쓰러진 나무 돌아가기(모든 맵) · 스틱 · 요새 비켜 쏘기 · 멧돼지 피하기 · 두 폰 동기화',
  async run(t) {
    await Promise.all([roads(t), rules(t), stick(t)]);
  },
};

const HELP = `
  window.__mk = async (theme, o = {}) => {
    const { Game } = await import('./js/game.js');
    const cv = document.createElement('canvas'); cv.width = 844; cv.height = 390;
    const g = new Game(cv, { mode: 'pvp', theme, wind: 'off', timer: 0, guide: true, seed: 777, flip: false, starts: [0, 0], ...o }, () => {}, { w: 844, h: 390, dpr: 1 });
    for (let i = 0; i < 400 && g.state !== 'aim'; i++) g.update(1 / 60);
    return g;
  };
  window.__run = (g, n) => { for (let i = 0; i < n; i++) g.update(1 / 60); };`;

async function roads(t) {
  const page = await t.page();
  await page.evaluate(HELP);
  const maps = await page.evaluate(async () => (await import('./js/levels.js')).THEME_ORDER);
  const bad = [];
  let n = 0;
  for (const theme of maps) {
    const r = await page.evaluate(async (theme) => {
      const out = [], trees = (await window.__mk(theme)).forest.trees.length;
      for (let k = 0; k < trees; k++) for (const fall of [-1, 1]) for (const dir of [-1, 1]) {
        const g = await window.__mk(theme), T = g.forest.trees[k], p = g.players[0], q = g.players[1];
        g.damageOn = false;
        q.body.setType('static');
        q.body.setPosition(planck.Vec2(71, 40));
        p.body.setPosition(planck.Vec2(1.5, 45));
        p.body.setType('static');
        g.forest.damageTree(T, 9999, T.x - fall);
        window.__run(g, 260);
        const top = (x) => g.terrain.surfaceY(x, T.ground + 2.5);
        const x0 = T.x - dir * (fall === dir ? 1.8 : 7), y0 = top(x0);
        if (y0 < 3 || Math.abs(top(x0 + dir * 0.8) - y0) > 0.7) continue; // no ground there to come from
        p.body.setType('dynamic');
        p.body.setPosition(planck.Vec2(x0, y0 + 0.8));
        g.turn = 0;
        g.state = 'aim';
        window.__run(g, 30);
        p.stamina = 1e9;
        let end = false;
        g.emit = (e) => { if (e === 'cliff' || e === 'pad') end = true; };
        g.setMove(dir);
        for (let i = 0; i < 420 && !end && (p.body.getPosition().x - x0) * dir < 7; i++) g.update(1 / 60);
        const went = (p.body.getPosition().x - x0) * dir;
        out.push({ at: `${theme} (fell ${fall > 0 ? 'right' : 'left'}, driving ${dir > 0 ? 'right' : 'left'})`, ok: end || went >= 7, went });
      }
      return out;
    }, theme);
    n += r.length;
    for (const x of r) if (!x.ok) bad.push(`${x.at}: only ${x.went.toFixed(1)} m`);
  }
  t.check(!bad.length, `a felled tree shut the road: ${bad.slice(0, 6).join('; ')}`);
  t.note(`${n} ways past a felled tree`);
}

async function rules(t) {
  const page = await t.page();
  await page.evaluate(HELP);
  const r = await page.evaluate(async () => {
    const run = window.__run, out = {};
    // by hand to the front edge and the back edge, for a fair price
    let g = await window.__mk('oak'), p = g.players[0];
    g.setMove(0, 1); run(g, 120);
    out.front = p.z; out.paid = 100 - p.stamina;
    g.setMove(0, -1); run(g, 180); g.setMove(0);
    out.back = p.z;
    // a wall of stone right in front: it stops a flat shot from the middle, not one from the side
    const wall = (g, p) => { const q = p.body.getPosition(); return g._makeBlock('stone', 'box', q.x + p.facing * 2.4, q.y + 0.5, 0.6, 2.6); };
    const flat = async (z) => {
      const g = await window.__mk('oak'), p = g.players[0];
      wall(g, p); p.z = p.lane = z;
      run(g, 20);
      const x0 = p.body.getPosition().x;
      g.aim = { power: 0.9, angle: 0.3 };
      const guide = g.guidePoints(p); g.aim = null;
      g.launch(0.9, 0.3);
      const P = g.lead; run(g, 30);
      return { flew: P.dead ? 0 : Math.abs(P.body.getPosition().x - x0), hit: guide.hit ? Math.abs(guide.hit[0] - x0) : 99 };
    };
    out.mid = await flat(0); out.side = await flat(1.6);
    // cover works the same the other way round: the shot comes for you wherever you stand
    const take = async (z) => {
      const g = await window.__mk('oak'), p = g.players[0], q = g.players[1];
      const a = p.body.getPosition();
      q.z = q.lane = z;
      q.body.setPosition(planck.Vec2(a.x + 9, g.terrain.surfaceY(a.x + 9) + 0.8)); q.facing = -1;
      g.forest.damageTree(g.forest.trees[0], 0);
      const b = q.body.getPosition(); g._makeBlock('stone', 'box', b.x - 1.7, b.y + 0.6, 0.6, 2.8);
      run(g, 5);
      g.launch(0.95, Math.atan2(b.y - a.y - 0.6, 9) + 0.02);
      run(g, 60);
      return 100 - q.hp;
    };
    out.covered = await take(0); out.open = await take(1.6);
    // the boar thunders past whoever has stepped aside
    const boar = async (z) => {
      const g = await window.__mk('oak'), p = g.players[0]; p.z = p.lane = z;
      g.state = 'event'; g.events._startBoar(1); run(g, 240);
      return 100 - p.hp;
    };
    out.boarMid = await boar(0); out.boarSide = await boar(1.6);
    // two phones: the same shot from the side, replayed from its snapshot
    const A = await window.__mk('oak'), B = await window.__mk('oak');
    A.setMove(1, 1); run(A, 50); A.setMove(0); run(A, 20);
    const snap = JSON.parse(JSON.stringify(A.snapshot()));
    const shots = [A, B].map((w) => { w.loadSnapshot(JSON.parse(JSON.stringify(snap))); w._fire(0.8, 0.6); for (let i = 0; i < 400; i++) w._physicsStep(1 / 60, false); return JSON.stringify([w.snapshot().p, w.snapshot().b]); });
    out.same = shots[0] === shots[1]; out.z = snap.p[0][14];
    return out;
  });
  t.check(Math.abs(r.front - 1.6) < 0.01 && Math.abs(r.back + 1.4) < 0.01, `could not step aside by hand (${r.front}, ${r.back})`);
  t.check(r.paid > 8 && r.paid < 16, `stepping aside cost ${r.paid.toFixed(1)} of the gauge`);
  t.check(r.mid.hit < 4 && r.mid.flew < 5, `a flat shot went through the wall in front (${JSON.stringify(r.mid)})`);
  t.check(r.side.hit > 6 && r.side.flew > 6, `a flat shot from the side still hits the wall (${JSON.stringify(r.side)})`);
  t.check(r.covered < 3 && r.open > 8, `cover: ${r.covered.toFixed(0)} damage behind the wall, ${r.open.toFixed(0)} beside it`);
  t.check(r.boarMid >= 9 && r.boarSide === 0, `boar: ${r.boarMid} in the middle, ${r.boarSide} at the side`);
  t.check(r.same && r.z > 500, `two phones disagree about a shot from the side (z ${r.z})`);
  t.note(`flat shot over a wall: ${r.mid.flew.toFixed(1)} m from the middle, ${r.side.flew.toFixed(1)} m from the side`);
}

// the stick on screen: a thumb slid round it drives, steps aside, and lets go
async function stick(t) {
  const page = await t.page();
  await page.evaluate(() => window.__af.startBattle({ mode: 'pvp', difficulty: 'normal', theme: 'oak', wind: 'off', timer: 0, guide: true, seed: 777, flip: false }));
  await page.waitForFunction(() => window.__af.game && window.__af.game.state === 'aim', null, { timeout: 15000 });
  await page.waitForTimeout(300);
  const b = await page.locator('#movepad').boundingBox(), cx = b.x + b.width / 2, cy = b.y + b.height / 2, R = b.width / 2;
  const now = () => page.evaluate(() => { const p = window.__af.game.players[0]; return { m: p.moveDir, s: p.sideDir, z: p.z }; });
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  const seen = [];
  for (const [x, y] of [[0.7, 0.05], [0.5, 0.5], [0, 0.7]]) { await page.mouse.move(cx + x * R, cy + y * R); await page.waitForTimeout(200); seen.push(await now()); }
  await t.shot(page, 'stick');
  await page.mouse.up();
  const end = await now();
  t.check(seen[0].m === 1 && seen[0].s === 0, `stick right: ${JSON.stringify(seen[0])}`);
  t.check(seen[1].m === 1 && seen[1].s === 1, `stick down-right: ${JSON.stringify(seen[1])}`);
  t.check(seen[2].m === 0 && seen[2].s === 1 && seen[2].z > 0.2, `stick down: ${JSON.stringify(seen[2])}`);
  t.check(end.m === 0 && end.s === 0, `still driving after letting go: ${JSON.stringify(end)}`);
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(150);
  const up = await now();
  await page.keyboard.up('ArrowUp');
  t.check(up.s === -1 && (await now()).s === 0, `up arrow: ${JSON.stringify(up)}`);
  t.check(page.errors.length === 0, page.errors.join(' | '));
}
