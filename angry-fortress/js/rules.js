// House rules of the campaign's special stages: each season has one odd stage and a boss with a trick
// of its own. A rule is a few hooks the match calls; it only ever runs against the CPU.
import { CART_R } from './config.js';
import { WORLD } from './terrain.js';

const V = (x, y) => window.planck.Vec2(x, y);

// flat, thick, open places on the far half where a captain could pop up, well apart from each other
function burrows(g) {
  const q = g.players[1], t = g.terrain, x0 = q.body.getPosition().x, f = q.facing, out = [x0];
  const flat = (x) => {
    const y = t.surfaceY(x);
    if (y < WORLD.SEA + 1 || t.thicknessBelow(x, y - 0.05, 0.5) < 2.6) return false;
    if ([-1.1, -0.55, 0.55, 1.1].some((d) => Math.abs(t.surfaceY(x + d) - y) > 0.6)) return false;
    return !g.blocks.some((B) => { const p = B.body.getPosition(); return Math.abs(p.x - x) < 1.6 && Math.abs(p.y - y) < 3; });
  };
  for (const sep of [6, 4.5, 3.2]) for (let d = 1; d < 24 && out.length < 3; d += 0.5) for (const s of [f, -f]) {
    const x = x0 + s * d;
    if (out.length < 3 && x > 3 && x < WORLD.W - 3 && Math.abs(x - g.players[0].body.getPosition().x) > 14 && out.every((o) => Math.abs(o - x) > sep) && flat(x)) out.push(x);
  }
  return out;
}

export const RULES = {
  // --- one odd stage a season
  burrs: {
    name: '밤송이 잔치', text: '둘 다 밤송이만! 대신 끝없이 쏠 수 있어요',
    start(g) { for (const p of g.players) { for (const k in p.ammo) p.ammo[k] = 0; p.ammo.burr = Infinity; p.sel = 'burr'; } },
  },
  restless: { name: '떠돌이 저격수', text: '상대가 차례마다 자리를 옮겨요. 지난번 자리를 쏘면 늦어요', restless: true },
  five: {
    name: '다섯 알 승부', text: '견과는 종류마다 딱 한 알! 다섯 번 안에 이기세요',
    start(g) { for (const k in g.players[0].ammo) g.players[0].ammo[k] = 1; g.players[1].hp = g.players[1].shownHp = 60; },
    after(g) { const p = g.players[0]; return Object.values(p.ammo).every((n) => !n) && g.turn === 0 ? g.players[1] : null; },
  },
  kkangs: {
    name: '깡 대 깡', text: '둘 다 처음부터 깡 샷! 세 차례마다 다시 차올라요',
    start(g) { for (const p of g.players) p.kk = 1; },
    turn(g, p) { if (p.kk === 3 && (p.kkN = (p.kkN || 0) + 1) >= 3) { p.kk = 1; p.kkN = 0; } },
  },
  // --- the bosses
  burrow: {
    name: '두더지 굴 세 개', text: '대장이 두 차례마다 다른 굴에서 튀어나와요', boss: true,
    start(g) { g.rs.holes = burrows(g); g.rs.at = 0; },
    turn(g, p) {
      const H = g.rs.holes, q = g.players[1];
      if (p.id !== 0 || g.turnNo < 4 || g.turnNo % 4 !== 1 || q.dead || H.length < 2) return;
      const open = H.map((x, i) => i).filter((i) => i !== g.rs.at && g.terrain.surfaceY(H[i]) > WORLD.SEA + 1);
      if (!open.length) return;
      const i = open[Math.floor(Math.random() * open.length)], a = q.body.getPosition(), y = g.terrain.surfaceY(H[i]);
      g.fx.burst(a.x, a.y - CART_R, 'dirt', 18, { speed: 6, color: g.theme.ground.dirtDark });
      q.body.setPosition(V(H[i], y + CART_R + 0.4));
      q.body.setLinearVelocity(V(0, 2.5));
      q.body.setAwake(true);
      q.z = q.lane = 0;
      g.rs.at = i;
      g.fx.burst(H[i], y, 'dirt', 26, { speed: 8, color: g.theme.ground.dirtDark });
      g.fx.burst(H[i], y + 0.3, 'dust', 8, { speed: 3 });
      g.fx.text(H[i], y + 3.6, '여기지롱!', '#ffe45c', 1.1, { life: 1.6 });
      g._sfx('drill', { vol: 0.8 });
    },
  },
  whirl: {
    name: '무지개 돌풍', text: '강풍이 차례마다 반대로 뒤집혀요. 바람을 타고 쏘세요', boss: true,
    wind(g, n) { return (Math.floor((n - 1) / 2) % 2 ? -1 : 1) * (7 + (Math.floor((n - 1) / 2) * 5) % 4); },
  },
  hail: {
    name: '도토리 소나기', text: '대장이 두 번에 한 번, 머리 위로 도토리 비를 불러요. 비켜서거나 굴로!', boss: true,
    event(g, n) { return n >= 4 && n % 4 === 0 ? 'acornrain' : null; },
    rainAt(g) { return g.players[0].body.getPosition().x; },
  },
  crown: {
    name: '깨지지 않는 왕관', text: '왕관을 쓴 동안은 거의 안 아파요. 세게 맞혀 왕관부터 벗기세요!', boss: true,
    start(g) { g.rs.crown = true; },
    hurt(g, p, dmg) {
      if (p.id !== 1 || !g.rs.crown) return dmg;
      if (dmg >= 9) {
        g.rs.crown = false;
        const q = p.body.getPosition();
        p.look = { ...p.look, hat: 'leaf' };
        g.fx.burst(q.x, q.y + 1.8, 'star', 16, { speed: 7 });
        g.fx.text(q.x, q.y + 4.2, '왕관이 벗겨졌다!', '#ffe45c', 1.3, { life: 2 });
        g._sfx('break_stone');
        g._sfx('gasp');
        g.emit('banner', { text: '왕관이 벗겨졌다!', sub: '이제 제대로 아파요' });
      } else { const q = p.body.getPosition(); g.fx.burst(q.x, q.y + 1.7, 'spark', 8, { speed: 5 }); }
      return dmg * 0.3;
    },
  },
};
