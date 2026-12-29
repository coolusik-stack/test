// 깡단 배지: twenty-three long goals, three medals each, that go on after the last stage has been won.
// Matches keep a tally of what your own captain did (game.tally); it is added up here, on this phone.
import { storage, clamp } from './util.js';

// id, name, what to do (n: how many), which count it follows, and how many for bronze, silver, gold
export const BADGES = [
  ['play', '깡단 단골', (n) => `대결 ${n}판 하기`, 'play', [5, 40, 150]],
  ['win', '숲의 깡', (n) => `${n}판 이기기`, 'win', [3, 20, 80]],
  ['fall', '구름 배달부', (n) => `상대를 구름 아래로 ${n}번`, 'fall', [2, 12, 40]],
  ['fall_walnut', '호두 광부', (n) => `호두로 땅을 파서 ${n}번 떨어뜨리기`, 'fall_walnut', [1, 5, 20]],
  ['fall_burr', '밤송이 폭파반', (n) => `밤송이로 ${n}번 떨어뜨리기`, 'fall_burr', [1, 5, 20]],
  ['dug', '발밑 조심', (n) => `상대 발밑을 크게 ${n}번 파내기`, 'dug', [3, 20, 80]],
  ['hit_acorn', '도토리 명사수', (n) => `도토리로 ${n}번 맞히기`, 'hit_acorn', [10, 60, 250]],
  ['hit_pinenut', '잣 저격수', (n) => `잣으로 ${n}번 맞히기`, 'hit_pinenut', [3, 20, 80]],
  ['hit_peanut', '땅콩 셋이서', (n) => `땅콩으로 ${n}번 맞히기`, 'hit_peanut', [3, 20, 80]],
  ['hit_burr', '따가운 인사', (n) => `밤송이로 ${n}번 맞히기`, 'hit_burr', [3, 20, 80]],
  ['hit_walnut', '정수리 호두', (n) => `호두로 ${n}번 맞히기`, 'hit_walnut', [3, 20, 80]],
  ['kkang', '깡!!!', (n) => `깡 샷 ${n}번 맞히기`, 'kkang', [1, 12, 50]],
  ['comeback', '끝까지 깡', (n) => `체력 20 이하로 ${n}번 이기기`, 'comeback', [1, 6, 20]],
  ['clean', '긁힌 데도 없네', (n) => `체력 80 넘게 남기고 ${n}번 이기기`, 'clean', [1, 10, 40]],
  ['quick', '다섯 발이면 충분', (n) => `다섯 발 안에 ${n}번 이기기`, 'quick', [1, 10, 40]],
  ['drops', '아래층 손님', (n) => `한 층 아래로 ${n}번 떨어뜨리기`, 'drops', [1, 10, 40]],
  ['trees', '나무꾼', (n) => `나무 ${n}그루 쓰러뜨리기`, 'trees', [2, 15, 60]],
  ['bees', '벌집 배달', (n) => `벌집 ${n}개 터뜨리기`, 'bees', [1, 8, 30]],
  ['basket', '바구니 사냥꾼', (n) => `도토리 바구니 ${n}개 열기`, 'basket', [2, 15, 60]],
  ['balloon', '과녁 박사', (n) => `오늘의 한 판 과녁 ${n}개`, 'balloon', [10, 80, 300]],
  ['daily', '개근상', (n) => `오늘의 한 판 ${n}일 하기`, 'daily', [3, 14, 60]],
  ['friend', '의리', (n) => `친구와 ${n}판 하기`, 'friend', [1, 15, 60]],
  ['stars', '별 부자', (n) => `원정 별 ${n}개 모으기`, 'stars', [12, 36, 72]],
].map(([id, name, text, key, steps]) => ({ id, name, text, key, steps }));
export const MEDAL = ['동', '은', '금'];

export function counts() {
  const c = storage.get('af.badges', null), out = {};
  if (c && typeof c === 'object') for (const b of BADGES) if (c[b.key] > 0) out[b.key] = Math.min(1e6, Math.floor(c[b.key]));
  return out;
}

const level = (b, n) => b.steps.filter((s) => n >= s).length;
export const medals = (c = counts()) => BADGES.reduce((n, b) => n + level(b, c[b.key] || 0), 0);
export const MAX_MEDALS = BADGES.length * 3;

// where a badge stands: how many medals, and the way to the next one
export function state(b, c = counts()) {
  const now = c[b.key] || 0, got = level(b, now), need = b.steps[got] ?? null;
  return { got, now, need, part: need == null ? 1 : clamp(now / need, 0, 1), text: b.text(need ?? b.steps[2]) };
}

// Add a finished match (`r` the result, `me` which side was ours, `extra` further counts), and say
// what came of it: medals won, and the goal to show on the result, the one this match brought nearest.
export function add(r, me, extra = {}) {
  const c = counts(), was = { ...c }, T = r.tally || {}, up = (k, n = 1) => { if (n > 0) c[k] = (c[k] || 0) + n; };
  for (const k in T) up(k, T[k]);
  if (!r.daily) {
    const p = r.players[me] || {}, won = r.winner === me;
    up('play');
    up('drops', p.drops);
    if (won) {
      up('win');
      if (p.hp <= 20) up('comeback');
      if (p.hp >= 80) up('clean');
      if (p.shots <= 5) up('quick');
    }
  }
  for (const k in extra) if (k === 'stars') c.stars = Math.max(c.stars || 0, extra.stars); else up(k, extra[k]);
  storage.set('af.badges', c);
  const won = [];
  let next = null;
  for (const b of BADGES) {
    const a = level(b, was[b.key] || 0), z = level(b, c[b.key] || 0);
    if (z > a) won.push({ ...b, medal: z - 1 });
    if (z >= 3 || (c[b.key] || 0) === (was[b.key] || 0)) continue;
    const to = b.steps[z], from = z > a ? 0 : (was[b.key] || 0) / to, now = (c[b.key] || 0) / to;
    if (!next || now > next.now) next = { id: b.id, name: b.name, text: b.text(to), from, now, n: c[b.key], to };
  }
  if (!next) { // (every moving one is gold already: whatever is nearest)
    const b = BADGES.filter((q) => state(q, c).need != null).sort((x, y) => state(y, c).part - state(x, c).part)[0];
    if (b) { const s = state(b, c); next = { id: b.id, name: b.name, text: s.text, from: s.part, now: s.part, n: s.now, to: s.need }; }
  }
  return { won, next, before: medals(was), after: medals(c) };
}
