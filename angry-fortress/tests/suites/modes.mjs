// The campaign's house rules, 깡 샷, the pine nut's dash, the K.O. scene and 오늘의 한 판.
export default {
  name: 'modes',
  what: '보스·특별 규칙 8가지 · 깡 샷 · 잣 관통 · K.O. 장면 · 땅 판 결과 말하기 · 오늘의 한 판(날짜마다 같은 과녁) · 배지',
  async run(t) {
    const page = await t.page();
    const r = await page.evaluate(async () => {
      const { Game } = await import('./js/game.js'), C = await import('./js/campaign.js'), D = await import('./js/daily.js'), { RULES } = await import('./js/rules.js');
      const mk = (o) => { const g = new Game(document.createElement('canvas'), { mode: 'pvp', theme: 'oak', wind: 'off', timer: 0, guide: true, seed: 777, flip: false, starts: [0, 0], ...o }, o.on || (() => {}), { w: 844, h: 390, dpr: 1 }); for (let i = 0; i < 600 && g.state !== 'aim'; i++) g.update(1 / 60); return g; };
      const run = (g, s, u) => { for (let i = 0; i < s * 60 && !(u && u()); i++) g.update(1 / 60); };
      const out = { rules: {}, odd: [] };
      const special = C.STAGES.filter((s) => s.rule);
      out.n = special.length;
      out.bossLast = C.SEASON_ORDER.every((q) => { const l = C.STAGES.filter((s) => s.season === q).at(-1); return RULES[l.rule] && RULES[l.rule].boss; });
      // every special stage plays through, CPU against CPU
      for (const s of special) { const g = mk({ ...C.battleOpts(s), seed: 11, starts: undefined }); g.players[0].isAI = true; g.setState('ai-think'); run(g, 420, () => g.over); if (!g.over) out.odd.push(`${s.id} never ended`); out.rules[s.rule] = g.turnNo; }
      // each rule does what its card says
      let g = mk(C.battleOpts(C.stage('spring-3')));
      const x0 = g.players[1].body.getPosition().x; g.turnNo = 4; g.turn = 0; g.startTurn(); run(g, 0.5);
      out.mole = Math.abs(g.players[1].body.getPosition().x - x0);
      g = mk(C.battleOpts(C.stage('winter-3')));
      g._hurt(g.players[1], 5, g.players[0]); const a = g.players[1].hp; g._hurt(g.players[1], 20, g.players[0]); const b = g.players[1].hp; g._hurt(g.players[1], 20, g.players[0]);
      out.crown = [100 - a, a - b, b - g.players[1].hp];
      g = mk(C.battleOpts(C.stage('summer-3')));
      out.wind = [1, 3, 5].map((n) => Math.sign(g.rule.wind(g, n)));
      g = mk(C.battleOpts(C.stage('autumn-overhang')));
      out.five = [Object.values(g.players[0].ammo).join(), g.players[1].hp];
      for (const k in g.players[0].ammo) g.players[0].ammo[k] = 0; g.turn = 0; g._afterTurn(); out.fiveLost = g.over && g.winner.id === 1;
      // 깡 샷: after 50 taken, once, stronger, and carried in the snapshot
      const shot = (arm) => { const w = mk({}); w.turnNo = 5; const p = w.players[0]; w._hurt(p, 55, null); const ready = p.kk; if (arm) w.toggleKkang(); const s = JSON.parse(JSON.stringify(w.snapshot())); w.loadSnapshot(s); const kk = p.kk; w._fire(0.8, 0.7); return { ready, kk, cap: w.lead.spec.cap || 1, after: p.kk }; };
      out.kk = [shot(false), shot(true)];
      // the pine nut's dash goes through a plank and a thin bank, and ignores the wind
      const wall = (mat) => { const w = mk({}); const q = w.players[0].body.getPosition(); w.players[0].sel = 'pinenut'; for (const T of w.forest.trees) { w.world.destroyBody(T.body); T.body = null; T.dead = true; } for (let i = 0; i < 4; i++) w._makeBlock(mat, 'box', q.x + 5, q.y + 2 + i * 0.8, 0.5, 0.75); w._fire(0.7, 0.45); run(w, 0.12); w.activateAbility(); run(w, 0.5); return w.lead ? w.lead.body.getPosition().x - q.x : 0; };
      out.pierce = [wall('wood'), wall('stone')];
      // the K.O. scene runs its course, and a tap cuts it short
      const ko = (tap) => { let over = 0; const w = mk({ on: (e) => { if (e === 'over') over = w.time; } }); w._fire(0.6, 0.9); run(w, 0.2); w._hurt(w.players[1], 200, w.players[0]); const t0 = w.time; if (tap) { run(w, 1.2); w.pointerDown(1, 5, 5); } run(w, 25, () => over); return { took: over - t0, happy: w.players[0].mood }; };
      out.ko = [ko(false), ko(true)];
      // digging tells the truth: walnuts and burrs put down at five places about them, on turns 1 and 7 of
      // six maps. What is said has to agree with the foot in the corner (cracked under 2.5 m) once all is still
      const { THIN_GROUND, DUG } = await import('./js/config.js');
      out.dig = []; out.digN = {};
      for (const theme of ['oak', 'maple', 'pine', 'aurora', 'sunflower', 'ginkgo']) for (const n of [1, 7]) for (const nut of ['walnut', 'burr']) for (const off of [-2.2, -1.5, 0, 1.5, 2.2]) {
        const w = mk({ theme }), says = [], T = w.fx.text; w.fx.text = (x, y, s, ...a) => { says.push(s); return T.call(w.fx, x, y, s, ...a); };
        w.turnNo = n; w.turn = 0; const p = w.players[1], q = p.body.getPosition(), x = q.x + off, y = q.y, t0 = w._footing(p).support;
        w.players[0].sel = nut; w.launch(0.6, 0.8); w.lead.body.setPosition(planck.Vec2(x, y + 4)); w.lead.body.setLinearVelocity(planck.Vec2(0, -2)); run(w, 0.05); if (nut === 'walnut') w.activateAbility(); run(w, 14, () => w.state !== 'flight' && w.state !== 'settle');
        if (p.dead || p.falling || w.over) continue;
        const t = w._footing(p).support, lost = t0 - t, dy = y - p.body.getPosition().y, said = says.find((s) => /위태|움푹/.test(s)) || '-';
        const right = lost >= DUG ? (t < THIN_GROUND ? /위태/ : /움푹/).test(said) : said === '-' || dy > 1.2;
        out.digN[said] = (out.digN[said] || 0) + 1;
        if (!right || (said !== '-' && says.includes('아깝다!'))) out.dig.push([theme, n, nut, off, t0, t, says.join('/')].join(' '));
      }
      // the day's range: the same twice over, on 40 dates
      out.days = [];
      for (let i = 0; i < 40; i++) { const k = D.dayKey(new Date(2027, 0, 1 + i * 9)), A = mk(D.dailyOpts(k)), B = mk(D.dailyOpts(k)); const s = (w) => JSON.stringify([w.opts.theme, w.wind, w.daily.targets.map((q) => [q.x, q.y, q.kind])]); if (s(A) !== s(B)) out.odd.push('day ' + k + ' differs'); if (A.daily.targets.length < 6) out.odd.push(`day ${k}: ${A.daily.targets.length} targets on ${A.opts.theme}`); out.days.push(A.opts.theme); }
      out.maps = new Set(out.days).size;
      g = mk(D.dailyOpts(20270101));
      for (let i = 0; i < 5; i++) { const T = g.daily.targets.find((q) => !q.got); g.players[0].sel = Object.keys(g.players[0].ammo).find((k) => g.players[0].ammo[k] > 0); g.launch(0.5, 0.8); g.lead.body.setPosition(planck.Vec2(T.x - 1.5, T.y)); g.lead.body.setLinearVelocity(planck.Vec2(10, 1)); run(g, 20, () => g.state === 'aim' || g.over); }
      run(g, 3, () => g.overSent);
      out.day = { over: g.over, ...g.result().daily };
      // badges: with every star in hand there is still plenty to do; a match moves one along, and pays out
      const Bd = await import('./js/badges.js');
      localStorage.setItem('af.badges', JSON.stringify({ stars: 72, win: 60, play: 90, fall: 11 }));
      out.badges = { open: Bd.BADGES.filter((b) => Bd.state(b).need != null).length };
      const res = { winner: 0, tally: { fall: 1, fall_walnut: 1, hit_walnut: 2 }, players: [{ hp: 90, shots: 4, drops: 0 }, {}] }, add = Bd.add(res, 0);
      Object.assign(out.badges, { won: add.won.map((b) => b.id + b.medal).sort().join(), gain: add.after - add.before, next: add.next && add.next.now > add.next.from });
      const lose = Bd.add({ winner: 1, tally: {}, players: [{ hp: 0, shots: 3, drops: 0 }, {}] }, 0);
      out.badges.lose = !!lose.next && lose.next.now > lose.next.from;
      // seven days of ranges
      localStorage.removeItem('af.daily');
      for (const d of [20270101, 20270102, 20270104]) D.save({ key: d, score: 500, shots: [1] });
      out.week = [D.week(20270104).map((d) => (d.score ? 1 : 0)).join(''), D.record().streak];
      return out;
    });
    t.check(r.badges.open >= 10 && r.badges.won === 'clean0,fall1,fall_walnut0,quick0' && r.badges.gain === 4 && r.badges.next && r.badges.lose, `badges: ${JSON.stringify(r.badges)}`);
    t.check(r.week[0] === '0001101' && r.week[1] === 1, `the week: ${r.week}`);
    t.check(r.n === 8 && r.bossLast, `eight special stages, each season ending on a boss (${r.n}, ${r.bossLast})`);
    t.check(!r.odd.length, r.odd.slice(0, 6).join('; '));
    t.check(r.mole > 3, `the mole stayed put (${r.mole.toFixed(1)} m)`);
    t.check(r.crown[0] < 2 && r.crown[1] < 8 && r.crown[2] > 19, `crown: ${r.crown.map((v) => v.toFixed(1))}`);
    t.check(r.wind[0] === -r.wind[1] && r.wind[1] === -r.wind[2], `the whirlwind never turned (${r.wind})`);
    t.check(r.five[0] === '1,1,1,1,1' && r.five[1] === 60 && r.fiveLost, `five nuts: ${r.five} lost ${r.fiveLost}`);
    t.check(r.kk[0].ready === 1 && r.kk[0].cap === 1 && r.kk[1].kk === 2 && r.kk[1].cap > 1.3 && r.kk[1].after === 3, `깡 샷: ${JSON.stringify(r.kk)}`);
    t.check(r.pierce[0] > 8 && r.pierce[0] > r.pierce[1] + 5, `pine nut: ${r.pierce.map((v) => v.toFixed(1))} m past wood and stone`);
    t.check(r.ko[0].took > 3.8 && r.ko[0].took < 9 && r.ko[0].happy === 'happy' && r.ko[1].took < r.ko[0].took - 0.8, `K.O. scene: ${JSON.stringify(r.ko)}`);
    t.check(!r.dig.length && r.digN['발밑이 위태!'] > 5 && r.digN['땅이 움푹!'] > 5, `what is said of the digging: ${JSON.stringify(r.digN)}; wrong: ${r.dig.slice(0, 6).join(' | ')}`);
    t.note(`said of 120 digs: ${JSON.stringify(r.digN)}`);
    t.check(r.day.over && r.day.popped >= 5 && r.day.score > 500, `the day's range: ${JSON.stringify(r.day)}`);
    t.check(page.errors.length === 0, page.errors.join(' | '));
    t.note(`turns per special stage ${JSON.stringify(r.rules)} · ${r.maps} maps over 40 days · K.O. to result ${r.ko[0].took.toFixed(1)} s, ${r.ko[1].took.toFixed(1)} s when tapped`);
  },
};
