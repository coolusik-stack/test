// 깡단 원정: twenty-four CPU stages through the year, six in each season, every stage on its own
// map, played in order. No two neighbours are alike: every other stage or so is one of the other
// worlds (worlds.js) with a law of its own, each season has a 층층 map fourth and ends with its boss.
// (A stage keeps its id when its map changes, so the stars earned on it stay.) Each stage has
// three stars: win, win with half your health or more, and the stage's own challenge. Stars open
// the 깡단 옷장 (looks.js). Progress lives on the phone.
import { storage } from './util.js';
import { THEMES, SEASONS } from './levels.js';

const WIN = { id: 'win', text: '이기기' };
const HALF = { id: 'hp50', text: '체력 50 이상 남기고 이기기', test: (r, me) => me.hp >= 50 };
const GOALS = {
  fall: { text: '구름 아래로 떨어뜨려 이기기', test: (r, me, foe) => foe.fell },
  acorn: { text: '특수 견과 없이 도토리만으로 이기기', test: (r, me) => !me.specials },
  hp80: { text: '체력 80 이상 남기고 이기기', test: (r, me) => me.hp >= 80 },
  shots6: { text: '6번 안에 쏴서 이기기', test: (r, me) => me.shots <= 6 },
  shots8: { text: '8번 안에 쏴서 이기기', test: (r, me) => me.shots <= 8 },
  hits4: { text: '4번 이상 명중시키고 이기기', test: (r, me) => me.hits >= 4 },
  hits3: { text: '세 번 이상 명중시키고 이기기', test: (r, me) => me.hits >= 3 },
  pops: { text: '상대 풍선을 두 개 이상 터뜨리고 이기기', test: (r, me) => (me.pops || 0) >= 2 },
  drop: { text: '상대를 한 층 아래로 떨어뜨리고 이기기', test: (r, me, foe) => (foe.drops || 0) > 0 },
};

// foe: the CPU captain's name; look: which squirrel it is (밤보 unless it says) and what it wears
// (the season bosses dress up)
export const STAGES = [
  { id: 'spring-1', teach: 'dig', season: 'spring', theme: 'oak', foe: '솔숲단 막내 솔솔', difficulty: 'easy', wind: 'off', goal: 'shots8', look: { hat: 'acorn' } },
  { id: 'spring-2', teach: 'move', season: 'spring', theme: 'candy', foe: '젤리 도둑 솔방', difficulty: 'easy', wind: 'off', goal: 'acorn', look: { who: 'dart', hat: 'leaf' } },
  { id: 'spring-islet', teach: 'kkang', season: 'spring', theme: 'balloons', foe: '열기구 나루 뱃사공', difficulty: 'easy', wind: 'off', goal: 'pops', look: { who: 'tori', hat: 'straw' } },
  { id: 'spring-paddy', season: 'spring', theme: 'paddy', foe: '다랑이 논 물꼬지기', difficulty: 'mild', wind: 'off', goal: 'drop', look: { who: 'tori', hat: 'straw' } },
  { id: 'spring-shrooms', rule: 'burrs', season: 'spring', theme: 'comb', foe: '벌집 성 꿀단지', difficulty: 'mild', wind: 'normal', goal: 'hits4', look: { hat: 'mushroom', cart: 'red' } },
  { id: 'spring-3', rule: 'burrow', season: 'spring', theme: 'mole', foe: '두더지 굴 수문장 솔이', difficulty: 'mild', wind: 'normal', goal: 'fall', look: { hat: 'leaf', cart: 'red' } },
  { id: 'summer-1', season: 'summer', theme: 'ships', foe: '해적 선장 외눈솔', difficulty: 'mild', wind: 'normal', goal: 'shots8', look: { who: 'dart', hat: 'straw', cart: 'red' } },
  { id: 'summer-2', rule: 'restless', season: 'summer', theme: 'night', foe: '반딧불 징검다리 길잡이', difficulty: 'normal', wind: 'normal', goal: 'hp80', look: { who: 'tori', hat: 'mushroom', cart: 'sky' } },
  { id: 'summer-pillars', season: 'summer', theme: 'volcano', foe: '불꽃 화산 불지킴이', difficulty: 'mild', wind: 'off', goal: 'hits4', look: { who: 'dart', hat: 'pinecone', cart: 'red' } },
  { id: 'summer-tiers', season: 'summer', theme: 'tiers', foe: '층층 구름섬 섬지기', difficulty: 'normal', wind: 'normal', goal: 'drop', look: { hat: 'leaf', cart: 'sky' } },
  { id: 'summer-decks', season: 'summer', theme: 'palace', foe: '용궁 문지기 거북솔', difficulty: 'mild', wind: 'off', goal: 'hits3', look: { who: 'dart', hat: 'mushroom', cart: 'sky' } },
  { id: 'summer-3', rule: 'whirl', season: 'summer', theme: 'arch', foe: '하늘다리 대장 무지개솔', difficulty: 'normal', wind: 'strong', goal: 'fall', look: { who: 'tori', hat: 'straw', cart: 'red', trail: 'leaf' } },
  { id: 'autumn-1', season: 'autumn', theme: 'maple', foe: '흙다리 지킴이', difficulty: 'normal', wind: 'normal', goal: 'acorn', look: { hat: 'acorn', cart: 'red' } },
  { id: 'autumn-2', season: 'autumn', theme: 'desert', foe: '피라미드 도굴꾼 모래솔', difficulty: 'normal', wind: 'normal', goal: 'hits4', look: { who: 'dart', hat: 'straw', cart: 'leaf' } },
  { id: 'autumn-overhang', rule: 'five', season: 'autumn', theme: 'clock', foe: '시계탑 태엽지기', difficulty: 'normal', wind: 'off', goal: 'hits3', look: { hat: 'pinecone', cart: 'leaf' } },
  { id: 'autumn-cliffs', season: 'autumn', theme: 'cliffs', foe: '벼랑 선반 바위타기', difficulty: 'sharp', wind: 'normal', goal: 'drop', look: { who: 'dart', hat: 'acorn', cart: 'leaf' } },
  { id: 'autumn-well', season: 'autumn', theme: 'mirror', foe: '거울 저택 집사', difficulty: 'normal', wind: 'off', goal: 'hits3', look: { hat: 'mushroom', trail: 'leaf' } },
  { id: 'autumn-3', rule: 'hail', season: 'autumn', theme: 'pine', foe: '소나무 절벽 대장 솔바람', difficulty: 'normal', wind: 'normal', goal: 'fall', look: { who: 'tori', hat: 'pinecone', cart: 'leaf', trail: 'leaf' } },
  { id: 'winter-1', season: 'winter', theme: 'moon', foe: '달나라 떡방아 솔토끼', difficulty: 'normal', wind: 'off', goal: 'hits3', look: { who: 'dart', hat: 'pinecone', cart: 'sky' } },
  { id: 'winter-2', rule: 'kkangs', season: 'winter', theme: 'igloo', foe: '이글루 파수꾼', difficulty: 'hard', wind: 'normal', goal: 'hp80', look: { hat: 'mushroom', cart: 'sky', trail: 'star' } },
  { id: 'winter-icecave', season: 'winter', theme: 'planet', foe: '꼬마 별 별지기', difficulty: 'sharp', wind: 'off', goal: 'hits4', look: { who: 'dart', hat: 'mushroom', cart: 'sky', trail: 'star' } },
  { id: 'winter-pavilion', season: 'winter', theme: 'pavilion', foe: '얼음 누각 문지기', difficulty: 'sharp', wind: 'normal', goal: 'drop', look: { who: 'tori', hat: 'mushroom', cart: 'sky' } },
  { id: 'winter-crevasse', season: 'winter', theme: 'park', foe: '시소 놀이공원 단장', difficulty: 'hard', wind: 'normal', goal: 'fall', look: { who: 'dart', hat: 'crown', cart: 'red', trail: 'rainbow' } },
  { id: 'winter-3', rule: 'crown', season: 'winter', theme: 'aurora', foe: '솔숲단 큰대장 솔왕', difficulty: 'sharp', wind: 'strong', goal: 'fall', look: { hat: 'crown', cart: 'gold', trail: 'star' }, boss: true },
];
export const MAX_STARS = STAGES.length * 3;
export const SEASON_ORDER = ['spring', 'summer', 'autumn', 'winter'];

// The first campaign had three stages on each of four maps; its stars carry over stage for stage
// onto the twelve stages that came next (which keep their ids, so their own stars stay too; the
// 층층 stages came later still and start empty).
const OLD_IDS = ['oak-1', 'oak-2', 'oak-3', 'maple-1', 'maple-2', 'maple-3', 'pine-1', 'pine-2', 'pine-3', 'night-1', 'night-2', 'night-3'];
const TWELVE = ['spring-1', 'spring-2', 'spring-3', 'summer-1', 'summer-2', 'summer-3', 'autumn-1', 'autumn-2', 'autumn-3', 'winter-1', 'winter-2', 'winter-3'];

export function stage(id) {
  return STAGES.find((s) => s.id === id) || null;
}

export function stageIndex(id) {
  return STAGES.findIndex((s) => s.id === id);
}

// '봄 1 · 도토리 숲'
export function stageName(s) {
  return `${SEASONS[s.season]} ${stageNumber(s)} · ${THEMES[s.theme].name}`;
}

// where a stage stands in its season (1 to 6), whatever its id says
export const stageNumber = (s) => STAGES.filter((q) => q.season === s.season).indexOf(s) + 1;

// The three goals of a stage, in star order.
export function goals(s) {
  return [WIN, HALF, { id: s.goal, ...GOALS[s.goal] }];
}

export function progress() {
  const p = storage.get('af.campaign', null);
  const stars = {}, lost = {};
  if (p && p.stars && typeof p.stars === 'object') {
    const old = !STAGES.some((s) => s.id in p.stars) && OLD_IDS.some((id) => id in p.stars);
    STAGES.forEach((s) => {
      const k = TWELVE.indexOf(s.id);
      const v = p.stars[old ? (k >= 0 ? OLD_IDS[k] : null) : s.id];
      if (Array.isArray(v)) stars[s.id] = [0, 1, 2].map((j) => !!v[j]);
    });
    if (p.lost && typeof p.lost === 'object') STAGES.forEach((s) => { if (p.lost[s.id] > 0) lost[s.id] = Math.min(99, Math.floor(p.lost[s.id])); });
    if (old) storage.set('af.campaign', { stars, lost });
  }
  return { stars, lost };
}

export function starCount(prog, id) {
  const v = prog.stars[id];
  return v ? v.filter(Boolean).length : 0;
}

export function totalStars(prog = progress()) {
  return STAGES.reduce((n, s) => n + starCount(prog, s.id), 0);
}

// A stage is open once the one before it has been won (or once it has been won itself: stages
// added later in front of it don't lock it again).
export function isOpen(prog, i) {
  return i === 0 || starCount(prog, STAGES[i - 1].id) > 0 || starCount(prog, STAGES[i].id) > 0;
}

// 깡단 응원: nobody gets stuck for good. After two losses in a row on a stage its CPU plays like an
// easy one (an easy one gentler still), after four it is gentle and you take less from every hit; stars
// count all the same. Winning ends it.
const SOFTER = [null, { hard: 'easy', sharp: 'easy', normal: 'easy', mild: 'gentle', easy: 'gentle' }, { hard: 'gentle', sharp: 'gentle', normal: 'gentle', mild: 'gentle', easy: 'gentle' }];
export const cheerFor = (prog, id) => { const n = prog.lost[id] || 0; return n >= 4 ? 2 : n >= 2 ? 1 : 0; };

// The battle options for a stage (main.js adds the player's own look).
export function battleOpts(s, cheer = 0) {
  return { mode: 'cpu', difficulty: cheer ? SOFTER[cheer][s.difficulty] : s.difficulty, cheer, theme: s.theme, wind: s.wind, timer: 0, guide: true, firstTurn: 0, flip: !!s.flip, campaign: s.id, foe: s.foe, rule: s.rule };
}

// Which of the stage's goals this result met (only a win earns any), and the stars it adds.
export function judge(s, r) {
  const me = r.players[0], foe = r.players[1];
  const won = r.winner === 0;
  const met = goals(s).map((g) => won && (!g.test || !!g.test(r, me, foe)));
  const prog = progress();
  const before = totalStars(prog);
  const old = prog.stars[s.id] || [false, false, false];
  prog.stars[s.id] = old.map((v, i) => v || met[i]);
  if (won) delete prog.lost[s.id]; else prog.lost[s.id] = (prog.lost[s.id] || 0) + 1;
  storage.set('af.campaign', prog);
  const after = totalStars(prog);
  return { met, best: prog.stars[s.id], before, after, gained: after - before };
}
