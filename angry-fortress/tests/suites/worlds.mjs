// The other worlds keep their laws: nuts hang in the air on the moon, a mirror hands a nut on, jelly
// bounces it, stone doesn't dig, balloons drop their island and the last one drops it for good, a
// holed ship settles, lava climbs, islands ride up and down, and the clock's hands turn. And a second
// phone fed nothing but the first one's shots lives through the very same match on every one of them.
export default {
  name: 'worlds',
  what: '새 세계 12곳의 법칙(중력·거울·젤리·풍선·배·용암·시소·시계) + 발사만 받아 똑같이 재현',
  async run(t) {
    const page = await t.page();
    const r = await page.evaluate(async () => {
      const { Game } = await import('./js/game.js'), { WORLD } = await import('./js/terrain.js');
      const make = (theme, o = {}) => new Game(document.createElement('canvas'), { mode: 'pvp', theme, wind: 'off', timer: 0, guide: true, calm: true, seed: 4242, flip: false, starts: [0, 0], ...o }, () => {}, { w: 844, h: 390, dpr: 1 });
      const until = (g, f, s = 60) => { for (let i = 0; i < s * 60 && !f(g); i++) g.update(1 / 60); };
      const aim = (g) => until(g, () => g.state === 'aim');
      const out = {};
      const air = (theme) => { const g = make(theme); aim(g); g.launch(0.35, 1.4); let n = 0; until(g, () => { n++; return !g.lead || g.lead.firstHit || g.lead.hops; }, 20); return n / 60; };
      out.moon = air('moon'); out.oak = air('oak');
      { const g = make('mirror'); aim(g); g.launch(0.72, (38 * Math.PI) / 180); let seen = null; until(g, () => { if (g.warped != null && !seen && g.lead) seen = g.lead.body.getPosition().x; return g.state !== 'flight'; }, 12); out.mirror = seen; }
      { const g = make('candy'); aim(g); g.launch(0.5, 0.9); let hops = 0; until(g, () => { if (g.lead) hops = Math.max(hops, g.lead.hops || 0); return g.state !== 'flight'; }, 15); out.hops = hops; }
      { const g = make('desert'); aim(g); const a = g.terrain.liftArea.length, x = 36, y0 = g.terrain.surfaceY(x); g._explode(x, y0, { r: 3, dmg: 0, crater: 3, push: 0 }, g.players[0], 'burr'); out.stone = y0 - g.terrain.surfaceY(x); const s0 = g.terrain.surfaceY(20); g._explode(20, s0, { r: 3, dmg: 0, crater: 3, push: 0 }, g.players[0], 'burr'); out.sand = s0 - g.terrain.surfaceY(20); void a; }
      { const g = make('balloons'); aim(g); const q = g.players[1], y = () => q.body.getPosition().y, mine = g.gadgets.balloons.filter((b) => b.team === 1), y0 = y();
        g.gadgets.pop(mine[0], g.players[0]); until(g, () => !g.gadgets.busy, 5); for (let i = 0; i < 40; i++) g.update(1 / 60); out.drop = y0 - y(); out.jolt = 100 - q.hp;
        g.gadgets.pop(mine[1], g.players[0]); g.gadgets.pop(mine[2], g.players[0]); until(g, () => q.dead, 12); out.fell = q.dead && q.fell; }
      { const g = make('ships'); aim(g); const q = g.players[1], y0 = q.body.getPosition().y; for (const x of [44, 47, 62, 64]) g.terrain.carve(x, 9, 2.6); g.skipTurn(); until(g, () => g.turnNo === 2 && g.state === 'aim', 20); for (let i = 0; i < 30; i++) g.update(1 / 60); out.sunk = y0 - q.body.getPosition().y; out.other = Math.abs(g.terrain.lifts[0].off); }
      { const g = make('volcano'); aim(g); const s0 = WORLD.SEA; for (let k = 0; k < 4; k++) { g.skipTurn(); const n = g.turnNo; until(g, () => g.turnNo > n && g.state === 'aim', 20); } for (let i = 0; i < 200; i++) g.update(1 / 60); out.lava = WORLD.SEA - s0; }
      { const g = make('park'); aim(g); const y = () => g.players.map((p) => p.body.getPosition().y), a = y(); for (let k = 0; k < 2; k++) { g.skipTurn(); const n = g.turnNo; until(g, () => g.turnNo > n && g.state === 'aim', 20); } const b = y(); out.park = [b[0] - a[0], b[1] - a[1]]; }
      { const g = make('clock'); aim(g); const a = g.gadgets.hands[0].a; g.skipTurn(); until(g, () => g.turnNo === 2 && g.state === 'aim', 20); out.hand = g.gadgets.hands[0].a - a; }
      return out;
    });
    t.check(r.moon > r.oak * 1.6, `a nut should hang longer on the moon (${r.moon.toFixed(2)} s, ${r.oak.toFixed(2)} s at home)`);
    t.check(r.mirror > 40, `a nut into a mirror should come out beyond the wall (x ${r.mirror})`);
    t.check(r.hops === 2, `jelly should bounce a nut twice, saw ${r.hops}`);
    t.check(r.stone < 0.1 && r.sand > 3.4, `the pyramid should not dig (${r.stone.toFixed(2)} m) and sand should, deep (${r.sand.toFixed(2)} m)`);
    t.check(Math.abs(r.drop - 3.5) < 0.4 && r.jolt > 8 && r.jolt < 12, `a popped balloon should drop the island 3.5 m with a jolt (${r.drop.toFixed(2)} m, ${r.jolt.toFixed(1)})`);
    t.check(r.fell, 'with no balloon left the island should fall');
    t.check(r.sunk > 0.8 && r.other === 0, `a holed ship should settle, and only that one (${r.sunk.toFixed(2)} m, other ${r.other})`);
    t.check(r.lava > 1.5, `the lava should have climbed by turn 5 (${r.lava.toFixed(2)} m)`);
    t.check(r.park[0] > 3 && r.park[1] < -3, `one island up, the other down (${r.park.map((v) => v.toFixed(1))})`);
    t.check(r.hand === -60, `the long hand should turn 60 degrees a turn (${r.hand})`);
    t.note(`moon ${r.moon.toFixed(1)} s, home ${r.oak.toFixed(1)} s · balloon ${r.drop.toFixed(1)} m · ship ${r.sunk.toFixed(1)} m`);

    // the same match twice: B gets A's shots and nothing else
    const twins = await page.evaluate(async () => {
      const { Game } = await import('./js/game.js'), { WORLD_ORDER } = await import('./js/levels.js'), out = [];
      const { WORLD } = await import('./js/terrain.js');
      for (const theme of WORLD_ORDER) {
        const mk = () => new Game(document.createElement('canvas'), { mode: 'pvp', theme, wind: 'normal', timer: 0, guide: false, seed: 9091, flip: false, firstTurn: 0 }, () => {}, { w: 844, h: 390, dpr: 1 });
        const play = (shots) => { // one whole phone: everything it is told is `shots`
          const g = mk(), ends = [], en = g.endTurn.bind(g);
          g.endTurn = () => { en(); ends.push(JSON.stringify(g.lastSnap)); };
          let k = 0;
          for (let i = 0; i < 60 * 400 && k < shots.length && !g.over; i++) {
            if (g.state === 'aim') { const [type, pw, an, ab] = shots[k++], p = g.players[g.turn]; if (p.ammo[type] > 0) p.sel = type; g.launch(pw, an); g._ab = ab; }
            if (g._ab != null && g.state === 'flight' && g.shotTick >= g._ab) { g._ab = null; g.activateAbility(); }
            g.update(1 / 60);
          }
          for (let i = 0; i < 1800 && !g.over && ends.length < shots.length; i++) g.update(1 / 60);
          return { ends, sea: WORLD.SEA, turn: g.turnNo };
        };
        const T = ['acorn', 'burr', 'walnut', 'peanut', 'pinenut', 'acorn', 'burr', 'walnut'], shots = T.map((n, i) => [n, 0.6 + 0.05 * ((i * 7) % 8), i % 2 ? Math.PI - 0.6 - 0.06 * i : 0.6 + 0.06 * i, n === 'acorn' ? null : 60 + i * 6]);
        const a = play(shots), b = play(shots);
        out.push({ theme, turns: a.ends.length, same: a.ends.length === b.ends.length && a.ends.every((e, i) => e === b.ends[i]) });
      }
      return out;
    });
    for (const w of twins) t.check(w.turns >= 2 && w.same, `${w.theme}: the second phone's match came out different (${w.turns} turns)`);
    t.check(page.errors.length === 0, page.errors.join(' | '));
    t.note(`${twins.length} worlds replayed shot for shot, ${twins.reduce((n, w) => n + w.turns, 0)} turns`);
  },
};
