// Boot, screens, HUD binding and the main loop.
import { Game } from './game.js';
import { THEMES, THEME_ORDER, SEASONS } from './levels.js';
import { buildLandscape, WORLD } from './terrain.js';
import { preloadSkies } from './scene.js';
import * as Art from './art.js';
import { playDemo } from './demo.js';
import { RULES } from './rules.js';
import * as Day from './daily.js';
import Sound from './audio.js';
import { storage, prefs, clamp, josa } from './util.js';
import { AMMO, HP_MAX, STAMINA, TEAM, WEB_URL, KKANG_AT, CRUMBLE, THIN_GROUND } from './config.js';
import { Online } from './online.js';
import { makeCode, cleanCode, keep } from './net.js';
import { Haptics, isNativeApp } from './haptics.js';
import { infoOf } from './spots.js';
import { VERSION } from './version.js';
import { site, loadSite } from './site.js';
import { Coach } from './coach.js';
import * as Camp from './campaign.js';
import * as Badges from './badges.js';
import { makeCard, shareCard } from './card.js';
import * as Shop from './shop.js';
import { LOOKS, KINDS, DEFAULT_LOOK, cleanLook, isOpen as lookOpen, myLook, setMyLook, newlyOpened, openedByMedals } from './looks.js';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

const canvas = $('#game');
const settings = Object.assign(
  { sfx: true, music: true, vibe: true, difficulty: 'normal', wind: 'normal', timer: '0', guide: 'on', theme: 'oak', bo: '3', view: '3d' },
  storage.get('af.settings', {}),
);
// maps from older versions were renamed when the game moved into the forest
if (settings.theme !== 'random' && !THEMES[settings.theme]) settings.theme = 'oak';
const record = Object.assign({ wins: 0, losses: 0, pvp: 0, fw: 0, fl: 0 }, storage.get('af.record', {}));
const seen = Object.assign({ tutorial: false, trained: false }, storage.get('af.seen', {}));

// The 3D world (js/world3d): drawing only. Its code and models load in the background; until they
// are in, and where there is no WebGL, the match is drawn in 2D. ?look=2d or 3d forces one (checks).
const forcedLook = new URLSearchParams(location.search).get('look');
const want3d = () => (forcedLook || settings.view) !== '2d';
let world3d = null; // the module, once everything it needs has loaded
let loading3d = null;
function load3d() {
  loading3d ||= import('./world3d/view.js').then(async (m) => {
    await m.loadAssets();
    // faces, nuts and carts in the menus are photographed from the same models
    try { Art.useStudio(new m.Studio()); refreshPictures(); } catch (e) { /* they stay drawn */ }
    return (world3d = m);
  }).catch((e) => { console.warn('3D not loaded:', e && e.message); loading3d = null; return null; });
  return loading3d;
}
// A phone too slow even at the lowest sharpness goes back to 2D by itself, once, and says so.
function leave3d() {
  if (forcedLook || !game || !game.r3d) return;
  settings.view = '2d';
  storage.set('af.settings', settings);
  game.detach3D();
  hint('이 휴대폰에선 2D가 더 부드러워요. 설정에서 언제든 바꿀 수 있어요', 5);
}
function go3d(g) {
  if (!want3d()) return;
  load3d().then((m) => { if (m && game === g && want3d()) g.attach3D(m, perf.level >= 2); });
}

let game = null; // the active match (or the title-screen demo)
let mode = 'cpu';
let screen = 'title';
let lastOpts = null;
let size = { w: 0, h: 0, dpr: 1 };
let hudTimer = 0;
let rotateDismissed = false;
let demoRestartT = null;
let releaseKeys = () => {};
let rotatePaused = false;
let online = null; // link to a friend's phone (friend matches)
let series = null; // best-of-3 on this phone (vs CPU / one phone): { bo, wins: [a, b], round }
let nextRound = null; // the series state for the next round, once this one is decided
let hostTries = 0;
let emoteT = 0;
let coach = null; // the first-match coach, during the tutorial match only
const EMOTES = ['😆', '😤', '😱', '👍', '🔥', '😭'];

// ---------------------------------------------------------------- sizing
// Render resolution adapts to the phone: when frames come too slowly in a match, the canvas drops
// to the next lower pixel density (fewer pixels to paint is what helps an older phone most). The
// level is remembered; each launch starts one step sharper and settles again if it has to.
const DPR_STEPS = [2, 1.6, 1.3, 1];
const perf = { level: 0, frames: 0, sum: 0, slow: 0, worst: 0, fixed: new URLSearchParams(location.search).has('hq') };
if (!perf.fixed) try {
  const saved = Number(localStorage.getItem('af.q')) || 0;
  perf.level = Math.max(0, Math.min(DPR_STEPS.length - 1, saved - 1));
} catch (e) { /* no storage */ }

function watchFrames(dt) {
  const last = perf.level >= DPR_STEPS.length - 1;
  if (perf.fixed || (last && !(game && game.r3d)) || document.hidden || !game || game.paused || (screen !== 'battle' && !game.opts.demo)) { perf.frames = perf.sum = 0; return; }
  if (dt > 0.25) return; // a stall (tab switch, GC pause) says nothing about steady speed
  perf.frames++;
  perf.sum += dt;
  if (perf.sum < 2) return;
  const fps = perf.frames / perf.sum;
  perf.frames = perf.sum = 0;
  perf.slow = fps < (last ? 22 : 42) ? perf.slow + 1 : 0;
  if (perf.slow < (last ? 4 : 2)) return;
  perf.slow = 0;
  if (last) { leave3d(); return; }
  perf.level++;
  perf.worst = Math.max(perf.worst, perf.level);
  try { localStorage.setItem('af.q', String(perf.level)); } catch (e) { /* no storage */ }
  resize();
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, DPR_STEPS[perf.level]);
  const w = window.innerWidth, h = window.innerHeight;
  size = { w, h, dpr };
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  if (game) game.resize(w, h, dpr);
  updateRotateHint();
}
window.addEventListener('resize', () => { resize(); if (screen === 'result') fitResult(); });
window.addEventListener('orientationchange', () => setTimeout(resize, 200));

function updateRotateHint() {
  const portrait = size.h > size.w * 1.05;
  const show = screen === 'battle' && portrait && !rotateDismissed;
  $('#rotate').hidden = !show;
  // freeze the match (turn timer, CPU) while the overlay covers it; a friend match can't pause
  if (show && game && !game.paused && !game.online) {
    game.paused = true;
    game.cancelInput();
    rotatePaused = true;
  } else if (!show && rotatePaused) {
    rotatePaused = false;
    if (game && screen === 'battle') game.paused = false;
  }
}

// ---------------------------------------------------------------- screens
function show(id) {
  for (const s of ['title', 'lobby', 'setup', 'pause', 'settings', 'help', 'result', 'pickmap', 'campaign', 'stagecard', 'closet']) $('#' + s).hidden = s !== id;
}

// ---------------------------------------------------------------- best of 3
const curSeries = () => (lastOpts && lastOpts.mode === 'online' ? online && online.match && online.match.series : series);
const needWins = (S) => Math.floor(S.bo / 2) + 1;
const randomTheme = () => THEME_ORDER[Math.floor(Math.random() * THEME_ORDER.length)];

function roundBanner() {
  const S = curSeries();
  if (!S || S.bo < 2) return;
  const need = needWins(S);
  const mp = S.wins.map((w) => w === need - 1);
  banner(`${S.round}판`, mp[0] && mp[1] ? '결승 판! 이기면 우승' : mp[0] || mp[1] ? '매치 포인트!' : `${S.bo}판 ${need}선승`, '#ffd21f');
}

function renderPips() {
  const S = curSeries();
  for (const i of [0, 1]) {
    const el = $('#pcard-' + i + ' .pwins');
    if (!S || S.bo < 2) { el.innerHTML = ''; continue; }
    el.innerHTML = Array.from({ length: needWins(S) }, (_, k) => `<i class="${k < S.wins[i] ? 'on' : ''}"></i>`).join('');
  }
}

// a map's season, as a little tag on its picture
function seasonTag(id) {
  const season = THEMES[id] && THEMES[id].season;
  if (!season) return null;
  const tag = document.createElement('i');
  tag.className = 'map-season';
  const law = THEMES[id].law;
  if (law) { tag.dataset.season = 'world'; tag.textContent = `${law.icon} ${law.name}`; return tag; } // another world: what is odd about it
  tag.dataset.season = season;
  // a map built in floors says so: 층층 (where you start is drawn each match)
  const floored = !!buildLandscape(THEMES[id].layout, 1).starts;
  tag.textContent = SEASONS[season] + (floored ? ' · 층층' : '');
  return tag;
}

// the loser picks the next battlefield (and shoots first)
function pickMap(title, sub, cb) {
  show('pickmap');
  $('#pick-title').textContent = title;
  $('#pick-sub').textContent = sub;
  const wrap = $('#pick-maps');
  wrap.innerHTML = '';
  for (const id of [...THEME_ORDER, 'random']) {
    const b = document.createElement('button');
    b.className = 'map';
    const cv = document.createElement('canvas');
    cv.width = 192;
    cv.height = 108;
    drawMapPreview(cv, id);
    const name = document.createElement('span');
    name.textContent = id === 'random' ? '랜덤' : THEMES[id].name;
    b.append(cv, name);
    const tag = seasonTag(id);
    if (tag) b.append(tag);
    b.addEventListener('click', () => {
      Sound.unlock();
      Sound.play('tap');
      Haptics.tap();
      cb(id === 'random' ? randomTheme() : id);
    });
    wrap.appendChild(b);
  }
}

function startNextLocal(theme) {
  series = nextRound;
  nextRound = null;
  const loser = series.lastWinner < 0 ? 1 - lastOpts.firstTurn : 1 - series.lastWinner;
  startBattle({ ...lastOpts, theme, firstTurn: loser, seed: undefined });
}

// online host: start the next round once the loser's pick (or a draw) is known
function tryStartNextOnline() {
  if (!online || online.role !== 'host' || !online.pendingNext || !online.paired) return;
  const theme = online.pickedTheme || (online.lastWinner < 0 ? randomTheme() : null);
  if (!theme) return;
  const next = online.pendingNext;
  online.pendingNext = null;
  online.pickedTheme = null;
  online.hostStart({ ...lobbySettings(), theme }, next);
}

// A little crew member living in a UI canvas (title logo, result card), animated while visible.
const crewCanvases = new Map();
function crewCanvas(cv, team, variant, pose) {
  if (!cv) return;
  crewCanvases.set(cv, { team, variant, pose, t0: performance.now() });
  if (crewCanvases.size === 1) requestAnimationFrame(tickCrewCanvases);
}
function tickCrewCanvases(now) {
  for (const [cv, c] of crewCanvases) {
    if (!cv.isConnected) { crewCanvases.delete(cv); continue; }
    if (cv.closest('[hidden]')) continue; // hidden: skip the work (and no layout pass to find out)
    if (now - (c.at || 0) < 40) continue; // 25 pictures a second is plenty for a mascot
    if (Art.shootMate(cv, c.team, c.team ? {} : myLook(), c.pose === 'flex' ? 'flex' : 'cheer', ((now - c.t0) / 1000) % 60)) { c.at = now; continue; }
    const g = cv.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    if (!Art.drawCrew) continue;
    const k = cv.height / 1.05; // pixels per metre: a crew member is ~0.65 m tall
    g.setTransform(k, 0, 0, k, cv.width / 2, cv.height * 0.9);
    const t = (now - c.t0) / 1000;
    try { Art.drawCrew(g, 0, 0, { team: c.team, variant: c.variant, facing: 1, pose: c.pose, t: t % 2.4, time: t, blink: (t % 3.7) < 0.12 ? 1 : 0 }); } catch (e) { /* art not ready */ }
  }
  if (crewCanvases.size) requestAnimationFrame(tickCrewCanvases);
}

function goTitle() {
  screen = 'title';
  rotatePaused = false;
  if (coach) { coach.stop(); coach = null; }
  $('#btn-train').hidden = !!seen.trained;
  show('title');
  $('#title').classList.toggle('live', want3d());
  $('#hud').hidden = true;
  $('#netlost').hidden = true;
  renderRejoin();
  crewCanvas($('#logo-crew'), 0, 0, 'cheer');
  startDemo();
  Sound.music(settings.music ? 'menu' : null);
  renderRecord();
  const prog = Camp.progress(), next = Camp.STAGES.find((s, i) => Camp.isOpen(prog, i) && !Camp.starCount(prog, s.id));
  $('#solo-kicker').textContent = next ? `다음: ${Camp.stageName(next).split(' · ')[0]}` : `★ ${Camp.totalStars(prog)}`;
  const k = Day.dayKey(), d = Day.record(), n = Day.streak(k);
  $('#daily-kicker').textContent = d.key === k ? `오늘 ${d.score}점${n > 1 ? ` · ${n}일째` : ''}` : n ? `${n}일 연속 도전 중!` : `${Day.dayText(k)} · 다섯 알 과녁`;
  $('#btn-daily').classList.toggle('fresh', d.key !== k);
  updateRotateHint();
}

function startDaily() {
  tryFullscreen();
  mode = 'cpu';
  series = null;
  nextRound = null;
  const o = Day.dailyOpts();
  startBattle({ ...o, looks: [myLook(), { hat: 'straw' }] });
  banner('오늘의 한 판', `${Day.dayText(o.daily)} · 견과 다섯 알로 과녁을 맞혀요`, '#ffd21f');
}

function goSetup(m) {
  mode = m;
  screen = 'setup';
  show('setup');
  $('#setup-title').textContent = m === 'cpu' ? 'CPU 연습' : m === 'online' ? '친구 대결 전장' : '한 폰으로 번갈아 대결';
  $('#field-diff').hidden = m !== 'cpu';
  $('#btn-go').textContent = m === 'online' ? '이걸로 할래요' : '전투 시작!';
  syncSegs();
  renderMaps();
}

function renderRecord() {
  const parts = [];
  if (record.fw + record.fl) parts.push(`친구 대결 ${record.fw}승 ${record.fl}패`);
  if (record.wins + record.losses) parts.push(`CPU ${record.wins}승 ${record.losses}패`);
  if (record.pvp) parts.push(`한 폰 대결 ${record.pvp}판`);
  $('#record').textContent = parts.join(' · ');
}

// ---------------------------------------------------------------- demo
const TITLE_MAPS = ['oak', 'blossom', 'sunflower', 'maple', 'ginkgo', 'snowcliff'];
function startDemo() {
  if (game) game.destroy();
  clearTimeout(demoRestartT);
  const theme = THEME_ORDER[Math.floor(Math.random() * THEME_ORDER.length)];
  const pick = () => Object.fromEntries(KINDS.map((k) => [k, LOOKS[k][Math.floor(Math.random() * LOOKS[k].length)].id]));
  const pose = want3d(); // in 3D the menus stand in front of your own captain; in 2D two CPUs play
  const g = new Game(canvas, { demo: true, pose, mode: 'cpu', difficulty: 'normal', theme: pose ? TITLE_MAPS[Math.floor(Math.random() * TITLE_MAPS.length)] : theme, wind: 'normal', timer: 0, guide: false, flip: pose ? false : undefined, starts: pose ? [0, 0] : undefined, looks: [pose ? myLook() : pick(), pick()] }, (evt) => {
    if (evt === 'over' && g === game) demoRestartT = setTimeout(() => { if (g === game) startDemo(); }, 2200);
  }, size);
  game = g;
  go3d(g);
}

// ---------------------------------------------------------------- battle
function startBattle(opts) {
  if (game) game.destroy();
  clearTimeout(demoRestartT);
  if (coach && !opts.tutorial) { coach.stop(); coach = null; }
  lastOpts = opts;
  screen = 'battle';
  show(null);
  $('#hud').hidden = false;
  $('#banner').hidden = true;
  $('#tip').hidden = true;
  $('#foecard').hidden = true;
  hint('', 0);
  rotatePaused = false;
  if (!opts.looks) opts = { ...opts, looks: [myLook(), DEFAULT_LOOK] };
  const g = new Game(canvas, { ...opts, seed: opts.seed ?? ((Math.random() * 1e9) | 0) }, (evt, data) => {
    if (g === game) onGameEvent(evt, data); // ignore late events from a replaced match
  }, size);
  game = g;
  go3d(g);
  if (opts.tutorial) {
    coach ||= new Coach($('#coach'), { onTrained: markTrained });
    coach.start(g);
    try { Art.drawCaptainIcon($('#coach .coach-face'), 0, myLook()); } catch (e) { /* art not ready */ }
  }
  worldCard(opts);
  renderPips();
  roundBanner();
  $('#btn-emote').hidden = !g.online;
  $('#forecast').hidden = true;
  $('#emote-pop').hidden = true;
  $('#btn-restart').hidden = !!g.online;
  setupHud();
  Sound.play('start');
  musicLevel = -1;
  Sound.music(settings.music ? battleTrack() : null);
  updateRotateHint();
}

// Another world comes with a law of its own: said large while the camera sweeps in, and kept under the
// wind gauge for the whole match.
function worldCard(opts) {
  const law = THEMES[opts.theme]?.law, chip = $('#law');
  chip.hidden = !law;
  if (!law) return;
  chip.querySelector('b').textContent = law.icon;
  chip._t = null;
  if (opts.campaign || opts.demo || opts.daily) return; // (the foe's own card says it: startStage)
  const c = $('#foecard');
  c.querySelector('small').textContent = THEMES[opts.theme].name;
  c.querySelector('strong').textContent = `${law.icon} ${law.name}`;
  c.querySelector('span').textContent = law.text;
  c.classList.remove('boss');
  c.hidden = false;
}

// What this world's law comes to right now: which way the currents run, how far off the lava is, whose
// balloons are left.
function lawNow() {
  const g = game, G = g.gadgets, me = g.players[g.turn], W = g.laws.winds;
  if (W.length) { const way = (w) => (w.ax * g.laws.blow(w) > 0 ? '→' : '←'); return `위 ${way(W[0])} · 아래 ${way(W[1])}`; }
  if (g.land.flood && g.turnNo > g.land.flood.from) { const d = me.body.getPosition().y - 0.75 - WORLD.SEA; return `${g.theme.abyss.word}까지 ${Math.max(0, d).toFixed(1)}m`; }
  if (G.balloons.length) { const n = [0, 1].map((t) => G.balloons.filter((b) => b.team === t && !b.popped).length); return g.opts.mode === 'pvp' ? `1P ${n[0]}개 · 2P ${n[1]}개` : `우리 ${n[g.online ? g.opts.side : 0]}개 · 상대 ${n[g.online ? 1 - g.opts.side : 1]}개`; }
  return null;
}

// where you end up when you fall here
const below = () => ({ lava: '용암에', sea: '바다에', sand: '모래 속으로', choco: '초콜릿에', honey: '꿀에', dust: '달먼지 속으로', space: '우주 밖으로', seabed: '바다 밑으로' }[game?.theme.abyss.kind] || '구름 아래로');

function buildOpts() {
  let theme = settings.theme;
  if (theme === 'random') theme = THEME_ORDER[Math.floor(Math.random() * THEME_ORDER.length)];
  return {
    mode,
    difficulty: settings.difficulty,
    theme,
    wind: settings.wind,
    timer: Number(settings.timer) || 0,
    guide: settings.guide !== 'off',
    firstTurn: 0,
  };
}

// ---------------------------------------------------------------- 깡단 원정
function goCampaign() {
  screen = 'campaign';
  show('campaign');
  $('#hud').hidden = true;
  if (!game || !game.opts.demo) startDemo();
  renderCampaign();
}

let campSeason = null;
function renderCampaign() {
  const prog = Camp.progress();
  $('#camp-stars').textContent = `★ ${Camp.totalStars(prog)} / ${Camp.MAX_STARS}`;
  const next = Camp.STAGES.findIndex((s, i) => Camp.isOpen(prog, i) && !Camp.starCount(prog, s.id));
  campSeason ||= Camp.STAGES[Math.max(0, next)].season;
  const tabs = $('#camp-tabs');
  tabs.innerHTML = '';
  for (const season of Camp.SEASON_ORDER) {
    const b = document.createElement('button'), mine = Camp.STAGES.filter((s) => s.season === season), got = mine.reduce((n, s) => n + Camp.starCount(prog, s.id), 0);
    b.textContent = `${SEASONS[season]} ★${got}`;
    b.dataset.season = season;
    b.setAttribute('role', 'tab');
    b.classList.toggle('on', season === campSeason);
    b.addEventListener('click', () => { Sound.play('tap'); campSeason = season; renderCampaign(); });
    tabs.append(b);
  }
  // the season's six islands along a dotted path
  const grid = $('#camp-grid');
  grid.dataset.season = campSeason;
  grid.innerHTML = '<svg class="camp-path" viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden="true"><path d="M50 25 H250 C300 25 300 75 250 75 H50" /></svg>';
  Camp.STAGES.forEach((s, i) => {
    if (s.season !== campSeason) return;
    const open = Camp.isOpen(prog, i), got = Camp.starCount(prog, s.id), n = Camp.stageNumber(s), R = RULES[s.rule];
    const b = document.createElement('button');
    b.className = 'stage' + (R && R.boss ? ' boss' : '') + (i === next ? ' next' : '');
    b.style.setProperty('--n', n);
    b.style.setProperty('--snake', n <= 3 ? n : 10 - n); // the second row runs back the other way, along the path
    b.disabled = !open;
    b.dataset.stage = s.id;
    b.setAttribute('aria-label', `${Camp.stageName(s)}${open ? `, 별 ${got}개` : ', 잠김'}`);
    b.append(mapPicture(s.theme));
    b.insertAdjacentHTML('beforeend', `<b>${n}</b><span class="tile-map">${THEMES[s.theme].name}</span>${open ? `<span class="tile-stars">${'★'.repeat(got)}${'<i>★</i>'.repeat(3 - got)}</span>` : '<span class="tile-lock">🔒</span>'}${R ? `<em>${R.boss ? '대장' : R.name}</em>` : THEMES[s.theme].law ? `<em class="world">${THEMES[s.theme].law.icon} ${THEMES[s.theme].law.name}</em>` : ''}`);
    b.addEventListener('click', () => { Sound.play('tap'); openStage(s.id); });
    grid.append(b);
  });
}

// A map's portrait: a photograph of it in 3D (assets/maps), or the little drawing if there is none.
function mapPicture(id) {
  const im = new Image();
  im.className = 'map-pic';
  im.alt = '';
  im.decoding = 'async';
  im.onerror = () => { const cv = document.createElement('canvas'); cv.className = 'map-pic'; cv.width = 192; cv.height = 108; drawMapPreview(cv, id); im.replaceWith(cv); };
  im.src = `assets/maps/${id}.webp`;
  return im;
}

let campStage = null, cheerOn = true;
const LESSONS = {
  dig: ['발밑을 파도 이겨요', '체력이 남아도 구름 아래로 떨어지면 끝! 호두는 땅을 깊이 파요.'],
  move: ['스틱으로 움직여요', '쏘기 전에 자리를 옮기고, 위아래로 밀면 옆으로 비켜서요.'],
  kkang: ['맞을수록 깡!', '40만큼 맞으면 깡 샷이 열려요. 한 판에 한 번, 훨씬 세요.'],
};
function openStage(id) {
  const s = Camp.stage(id);
  if (!s) return;
  campStage = s;
  const prog = Camp.progress();
  const best = prog.stars[s.id] || [];
  $('#stage-name').textContent = Camp.stageName(s);
  $('#stage-foe-name').textContent = `상대: ${s.foe}`;
  const wind = { off: '바람 없음', normal: '바람 보통', strong: '강풍' }[s.wind];
  const cpu = { easy: '쉬움', mild: '조금 쉬움', normal: '보통', sharp: '조금 어려움', hard: '어려움' }[s.difficulty];
  const R = RULES[s.rule];
  const law = THEMES[s.theme].law, T = R && law ? { name: `${law.icon} ${law.name} + ${R.name}`, text: `${law.text}. ${R.text}` } : R || (law && { name: `${law.icon} ${law.name}`, text: law.text });
  $('#stage-twist').hidden = !T;
  if (T) { $('#stage-twist b').textContent = T.name; $('#stage-twist span').textContent = T.text; $('#stage-twist').classList.toggle('boss', !!(R && R.boss)); }
  $('#stage-rule').textContent = `${wind} · CPU ${cpu}${s.boss ? ' · 마지막 대장' : ''}`;
  // the first three stages each teach one more thing, until they have been won
  cheerOn = true;
  const cheer = Camp.cheerFor(prog, s.id), cb = $('#stage-cheer');
  cb.hidden = !cheer;
  if (cheer) {
    cb.setAttribute('aria-pressed', 'true');
    cb.querySelector('small').textContent = cheer > 1 ? '상대가 많이 서툴러지고, 맞아도 덜 아파요' : '상대가 한결 서툴러져요. 별은 그대로!';
    crewCanvas(cb.querySelector('canvas'), 0, 1, 'dance');
  }
  const lesson = !cheer && !(best[0]) && LESSONS[s.teach], box = $('#stage-teach');
  box.hidden = !lesson;
  // (a lesson and a world's law together are more than a small screen holds: the law moves up a line)
  if (lesson && law) { $('#stage-twist').hidden = true; $('#stage-rule').textContent = `${law.icon} ${law.name} · ${$('#stage-rule').textContent}`; }
  if (lesson) {
    box.querySelector('b').textContent = lesson[0];
    box.querySelector('span').textContent = lesson[1];
    const old = box.querySelector('canvas'), cv = old.cloneNode(); // a fresh canvas: the last lesson's loop stops with its own
    old.replaceWith(cv);
    playDemo(cv, s.teach === 'dig' ? 'walnut' : s.teach, () => cv.isConnected && screen === 'stagecard');
  }
  renderGoals($('#stage-goals'), Camp.goals(s), best, null);
  try { Art.drawCaptainIcon($('#stage-foe'), 1, s.look); } catch (e) { /* art not ready */ }
  screen = 'stagecard';
  show('stagecard');
}

function renderGoals(list, goals, best, met) {
  list.innerHTML = '';
  goals.forEach((g, i) => {
    const li = document.createElement('li');
    li.textContent = g.text;
    li.classList.toggle('got', !!(best[i] || (met && met[i])));
    if (met && met[i] && !(best.was && best.was[i])) li.classList.add('new');
    list.append(li);
  });
}

function startStage(s) {
  campSeason = null;
  tryFullscreen();
  mode = 'cpu';
  series = null;
  nextRound = null;
  const cheer = cheerOn ? Camp.cheerFor(Camp.progress(), s.id) : 0;
  startBattle({ ...Camp.battleOpts(s, cheer), names: [TEAM[0].name, s.foe], looks: [myLook(), s.look] });
  // the foe steps on stage: name, and what is different here
  const c = $('#foecard'), R = RULES[s.rule];
  c.querySelector('small').textContent = Camp.stageName(s) + (cheer ? ' · 깡단 응원 중!' : '');
  c.querySelector('strong').textContent = s.foe;
  const law = THEMES[s.theme].law;
  c.querySelector('span').textContent = law ? `${law.icon} ${law.text}${R ? ' · ' + R.text : ''}` : R ? R.text : THEMES[s.theme].desc;
  c.classList.toggle('boss', !!(R && R.boss));
  c.hidden = false;
}

// what just opened in the closet, on the result screen (adds to a note already there)
function unlockNote(opened) {
  const note = $('#unlock-note');
  if (!opened.length) return;
  if (note.hidden) note.innerHTML = '<b>옷장에 새로 열렸어요!</b>';
  for (const o of opened) {
    if (note.querySelectorAll('div').length >= 3) break;
    const d = document.createElement('div'), cv = document.createElement('canvas'), nm = document.createElement('span');
    cv.width = cv.height = 112;
    try { Art.drawLookIcon(cv, o.kind, o.id, 0, myLook().who); } catch (e) { /* art not ready */ }
    nm.textContent = o.name;
    d.append(cv, nm);
    note.append(d);
  }
  note.hidden = false;
}

// Everything on the result is seen whole or not at all: when the screen is too low, the least of it goes first.
const SPARE = ['#stats', '#result-face', '#result-sub', '#daily-week', '#stars'];
function fitResult() {
  const body = $('#result .result-body');
  for (const s of SPARE) $(s).classList.remove('spared');
  for (const s of SPARE) {
    const shown = [...body.children].filter((e) => e.offsetHeight), last = shown[shown.length - 1]; // (by layout: the note is still sliding in)
    if (!last || last.offsetTop + last.offsetHeight - shown[0].offsetTop <= body.clientHeight + 1) break;
    $(s).classList.add('spared');
  }
}

// The badge this match brought nearest (or won), and how far along it is.
function goalBar(r, me, day) {
  const got = Badges.add(r, me, { stars: Camp.totalStars(), friend: r.online ? 1 : 0, daily: day && day.newDay ? 1 : 0, balloon: day ? r.daily.popped : 0 });
  unlockNote(openedByMedals(got.before, got.after));
  const el = $('#goalbar'), w = got.won[got.won.length - 1], n = got.next, bar = el.querySelector('u');
  el.hidden = !w && !n;
  el.classList.toggle('won', !!w);
  if (el.hidden) return;
  bar.style.transition = 'none';
  if (w) {
    el.querySelector('b').textContent = `${Badges.MEDAL[w.medal]}배지!`;
    el.querySelector('span').textContent = w.name + (got.won.length > 1 ? ` 말고도 ${got.won.length - 1}개` : '');
    el.querySelector('em').textContent = `${got.after} / ${Badges.MAX_MEDALS}`;
  } else {
    el.querySelector('b').textContent = n.name;
    el.querySelector('span').textContent = n.text;
    el.querySelector('em').textContent = `${n.n} / ${n.to}`;
  }
  bar.style.width = `${(w ? 0 : n.from) * 100}%`;
  void bar.offsetWidth;
  bar.style.transition = '';
  bar.style.width = `${(w ? 1 : n.now) * 100}%`;
  if (w) setTimeout(() => { if (screen === 'result') { Sound.play('pickup'); Haptics.tap(); } }, 1700);
}

// On the result screen: which goals this match met, stars, and what just opened in the closet.
function campaignResult(r) {
  const s = Camp.stage(lastOpts.campaign);
  if (!s) return null;
  const was = (Camp.progress().stars[s.id] || [false, false, false]).slice();
  const j = Camp.judge(s, r);
  const best = j.best.slice();
  best.was = was;
  const list = $('#result-goals');
  renderGoals(list, Camp.goals(s), best, j.met);
  list.hidden = false;
  const opened = newlyOpened(j.before, j.after);
  unlockNote(opened);
  const i = Camp.stageIndex(s.id);
  const nextS = Camp.STAGES[i + 1];
  $('#again-label').textContent = r.winner === 0 && nextS ? '다음 단계' : r.winner === 0 ? '다시 하기' : Camp.cheerFor(Camp.progress(), s.id) && cheerOn ? '응원 받고 도전' : '다시 도전';
  return j.met.filter(Boolean).length;
}

// ---------------------------------------------------------------- result card
let lastCard = null;
async function shareResultCard() {
  if (!lastCard || !game) return;
  const { r, title, sub, me, stars } = lastCard;
  const P = r.players[me];
  const w = r.winner < 0 ? me : r.winner;
  const fell = r.winner >= 0 && r.players[1 - r.winner].fell;
  const map = THEMES[lastOpts.theme] ? THEMES[lastOpts.theme].name : '';
  const stage = lastOpts.campaign && Camp.stage(lastOpts.campaign);
  const url = site.web || WEB_URL || '';
  const cv = makeCard({
    title: fell && r.winner === me ? '추락 K.O.!' : title,
    sub,
    team: game.players[w].team,
    look: game.players[w].look,
    map: lastCard.daily ? `오늘의 한 판 · ${Day.dayText(lastCard.daily.key)}` : stage ? `깡단 원정 · ${Camp.stageName(stage)}` : map,
    stats: lastCard.daily ? [['과녁', `${lastCard.daily.popped}/${lastCard.daily.total}`], ['점수', lastCard.daily.score], ['연속', `${Day.streak()}일`]] : [['명중', P.hits], ['입힌 피해', P.dmg], ['남은 체력', P.hp]],
    stars,
    url,
  });
  const D = lastCard.daily;
  const res = await shareCard(cv, D ? `도토리깡 오늘의 한 판 ${Day.dayText(D.key)}\n${Day.row(D.shots)} ${D.score}점${url ? '\n' + url : ''}` : `도토리깡 한 판! 🐿️ 너도 붙어 볼래?${url ? ' ' + url : ''}`);
  if (res === 'saved') toast('결과 카드를 저장했어요');
  else if (res === 'failed') toast('결과 카드를 보내지 못했어요');
}

// ---------------------------------------------------------------- 깡단 옷장
let closetKind = 'hat';
let closetBack = 'title';
function goCloset(from) {
  closetBack = from || 'title';
  screen = 'closet';
  show('closet');
  $('#hud').hidden = true;
  renderCloset();
  const cv = $('#closet-preview');
  const t0 = performance.now();
  const tick = (now) => {
    if (screen !== 'closet') return;
    try { Art.drawCaptainFigure(cv, 0, myLook(), (now - t0) / 1000); } catch (e) { /* art not ready */ }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function renderCloset() {
  const stars = Camp.totalStars();
  const owned = Shop.owned();
  renderShop();
  const look = myLook();
  $('#closet-stars').textContent = `★ ${stars}`;
  for (const b of $$('#closet-tabs button')) b.classList.toggle('on', b.dataset.k === closetKind);
  const wrap = $('#closet-items');
  wrap.innerHTML = '';
  if (closetKind === 'badge') { renderBadges(wrap); return; }
  $('#closet-note').textContent = '별은 깡단 원정에서, 배지는 무엇을 하든 모여요';
  for (const it of LOOKS[closetKind]) {
    const open = lookOpen(it, stars, owned, Badges.medals());
    const b = document.createElement('button');
    const wearing = (look[closetKind] || (closetKind === 'who' ? 'tori' : null)) === it.id;
    b.className = 'look' + (wearing ? ' on' : '') + (open ? '' : ' locked');
    b.dataset.look = it.id;
    const cv = document.createElement('canvas');
    cv.width = cv.height = 112;
    try { Art.drawLookIcon(cv, closetKind, it.id, 0, look.who); } catch (e) { /* art not ready */ }
    const name = document.createElement('span');
    name.textContent = it.name;
    const sm = document.createElement('small');
    sm.textContent = open ? (wearing ? (closetKind === 'who' ? '대장' : '입는 중') : ' ') : it.pack ? '깡단 후원 팩' : it.medals ? `배지 ${it.medals}개 필요` : `★ ${it.stars}개 필요`;
    b.append(cv, name, sm);
    b.addEventListener('click', () => {
      if (!open) {
        Sound.play('deny');
        $('#closet-note').textContent = it.pack ? (Shop.shopAvailable() ? '깡단 후원 팩에 들어 있는 아이템이에요 (아래에서)' : '깡단 후원 팩 아이템이에요. 앱에서 만날 수 있어요') : it.medals ? `배지를 ${it.medals}개 모으면 열려요 (지금 ${Badges.medals()}개)` : `깡단 원정에서 별 ${it.stars}개를 모으면 열려요 (지금 ${stars}개)`;
        return;
      }
      Sound.play('select');
      setMyLook({ ...look, [closetKind]: it.id });
      renderCloset();
      $('#closet-note').textContent = `${josa(it.name, '을', '를')} 골랐어요`;
    });
    wrap.append(b);
  }
}

// 깡단 배지: every goal, the ones nearest the next medal first
function renderBadges(wrap) {
  const c = Badges.counts(), n = Badges.medals(c);
  $('#closet-stars').textContent = `배지 ${n}`;
  $('#closet-note').textContent = `배지 ${n} / ${Badges.MAX_MEDALS}개 · 모으면 수레 색이 열려요`;
  const all = Badges.BADGES.map((b) => ({ b, s: Badges.state(b, c) })).sort((x, y) => (x.s.need == null) - (y.s.need == null) || y.s.part - x.s.part);
  for (const { b, s } of all) {
    const d = document.createElement('div');
    d.className = `badge m${s.got}`;
    d.dataset.badge = b.id;
    d.innerHTML = `<s>${s.got ? Badges.MEDAL[s.got - 1] : ''}</s><span></span><small></small><i><u style="width:${(s.part * 100).toFixed(1)}%"></u></i>`;
    d.querySelector('span').textContent = b.name;
    d.querySelector('small').textContent = s.need == null ? `${s.text} · 다 모았어요` : `${s.text} (${s.now}/${s.need})`;
    wrap.append(d);
  }
}

// The supporter pack card under the closet (phone apps only).
async function renderShop() {
  const card = $('#shop-card');
  const list = await Shop.catalog();
  const p = list && list[0];
  card.hidden = $('#shop-restore').hidden = !p;
  if (!p) return;
  $('#shop-name').textContent = p.name;
  $('#shop-desc').textContent = p.desc;
  card.classList.toggle('owned', p.owned);
  const b = $('#shop-buy');
  b.disabled = p.owned || !p.price;
  b.textContent = p.owned ? '고마워요!' : p.price || '준비 중';
  b.dataset.product = p.id;
}

let shopBusy = false;
async function buyProduct(id) {
  if (shopBusy || !id) return;
  shopBusy = true;
  $('#shop-buy').disabled = true;
  const r = await Shop.buy(id);
  shopBusy = false;
  if (r === 'bought') { Sound.play('star'); Haptics.win(); toast('고마워요! 후원 팩 아이템이 열렸어요'); }
  else if (r === 'failed') toast('구매하지 못했어요. 잠시 뒤에 다시 해 주세요');
  if (screen === 'closet') renderCloset();
}

async function restorePurchases() {
  if (shopBusy) return;
  shopBusy = true;
  const n = await Shop.restore(true);
  shopBusy = false;
  toast(n > 0 ? '구매한 아이템을 되찾았어요' : n === 0 ? '되찾을 구매가 없어요' : '스토어에 연결하지 못했어요');
  if (screen === 'closet') renderCloset();
}

// The first-match tutorial: an easy CPU on 도토리 숲 with no wind, no forest events and a coach.
function startTutorial() {
  tryFullscreen();
  mode = 'cpu';
  series = null;
  nextRound = null;
  startBattle({ mode: 'cpu', difficulty: 'tutor', theme: 'oak', wind: 'off', timer: 0, guide: true, firstTurn: 0, seed: 20261205, flip: false, calm: true, tutorial: true });
}

function markTrained() {
  if (seen.trained && seen.tutorial) return;
  seen.trained = seen.tutorial = true;
  storage.set('af.seen', seen);
}

function tryFullscreen() {
  if (isNativeApp() || !matchMedia('(pointer: coarse)').matches) return;
  const el = document.documentElement;
  try {
    const p = el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : null;
    if (p && p.then) {
      p.then(() => {
        try { window.screen.orientation?.lock?.('landscape')?.catch(() => {}); } catch (e) { /* not allowed */ }
      }).catch(() => {});
    }
  } catch (e) {
    /* fullscreen not available here */
  }
}

function onGameEvent(evt, data) {
  if (!game || screen !== 'battle') return;
  if (coach) coach.event(evt, data);
  switch (evt) {
    case 'roots':
      if (!coach) setTimeout(() => { if (screen === 'battle') hint(game.theme.world ? `이제 땅이 물러졌어요! 발밑을 파면 ${below()} 떨어져요` : `뿌리가 끊어졌어요! 이제 땅을 파면 ${below()} 떨어져요`, 3.5); }, 900);
      break;
    case 'turn': {
      const p = game.players[data.player];
      const team = TEAM[p.team];
      const ev = data.ev || {};
      banner(turnLabel(p, true), data.flood || (ev.starting ? `${ev.name}! ${ev.desc}` : ev.next ? `다음 턴 예보: ${ev.name}` : windText(data.wind)), team.color);
      renderForecast(ev);
      syncTurn();
      renderSlots();
      // the turn banner already says whose turn it is; a hint only where it helps
      if (p.remote) hint('친구가 조준하고 있어요…', 0);
      else if (!p.isAI && !seen.tutorial && !coach) hint(game.r3d ? '아무 데나 누르고 뒤로 당겼다 놓으세요!' : '새총 근처를 누른 채 뒤로 당겼다 놓으세요!', 0);
      else hint('', 0);
      if (!p.remote && !p.isAI && game.online) {
        Sound.play('select', { vol: 0.8 });
        Haptics.myTurn();
      }
      break;
    }
    case 'fired': {
      const p = game.players[data.player];
      renderSlots();
      $('#tip').hidden = true;
      // the ability tip, for the first few special shots only
      if (!p.isAI && !p.remote && AMMO[data.type].ability && !coach && (seen.ability || 0) < 3) {
        seen.ability = (seen.ability || 0) + 1;
        storage.set('af.seen', seen);
        hint('날아가는 중 화면을 터치하면 능력 발동!', 2.5);
      } else hint('', 0);
      if (!p.isAI && !p.remote && !seen.tutorial) {
        seen.tutorial = true;
        storage.set('af.seen', seen);
      }
      break;
    }
    case 'banner':
      banner(data.text, data.sub, '#fff');
      break;
    case 'fall': {
      // the big one: somebody went over the edge
      const p = game.players[data.player];
      const who = game.online ? (p.remote ? '친구' : '내 다람쥐') : game.opts.mode === 'cpu' ? (p.isAI ? 'CPU' : '내 다람쥐') : `${p.id + 1}P`;
      banner('추락 K.O.!', `${who}가 ${below()} 떨어졌어요`, '#ffd21f');
      break;
    }
    case 'ko':
      banner('K.O.!', '', '#ffd21f', 'ko');
      break;
    case 'danger':
      hint(data.edge ? '벼랑 끝이에요! 안쪽으로 움직여 피하세요' : '발밑이 갈라지고 있어요! 옆으로 움직여 피하세요', 3.5);
      break;
    case 'cliff':
      hint('낭떠러지! 더 가면 떨어져요', 1.6);
      break;
    case 'aside':
      hint('옆으로 비켜섰어요! 내 앞이 트인 대신 요새가 막아 주지 않아요', 3.2);
      break;
    case 'spot':
      hint(data.text, 3.2);
      break;
    case 'daily':
      syncTurn();
      break;
    case 'hud':
      renderSlots();
      break;
    case 'over':
      showResult(data);
      break;
    case 'net':
      if (online) online.onGameNet(data);
      break;
  }
}

function turnLabel(p, shout) {
  if (game.online) return p.remote ? '친구 차례' : shout ? '내 차례!' : '내 차례';
  if (game.opts.mode === 'cpu') return p.isAI ? 'CPU 차례' : shout ? '내 차례!' : '내 차례';
  return `${p.id + 1}P 차례${shout ? '!' : ''}`;
}

// the forest forecast chip under the wind gauge: what's on now, or what's coming next turn
function renderForecast(ev) {
  const el = $('#forecast');
  const kind = ev && (ev.now || ev.next);
  if (!kind) { el.hidden = true; return; }
  el.hidden = false;
  el.classList.toggle('next', !ev.now);
  const cv = el.querySelector('canvas');
  if (cv._kind !== kind) {
    cv._kind = kind;
    try { Art.drawEventIcon(cv, kind); } catch (e) { /* art not ready */ }
  }
  el.querySelector('span').textContent = ev.now ? `${ev.name}${ev.left > 1 ? ` · ${ev.left}턴` : ' · 마지막 턴'}` : `다음 턴: ${ev.name}`;
}

// how many turns the roots still hold the ground (game.rootsHold); makes way for the forecast
function renderRoots() {
  const n = game.rootsHold, el = $('#roots');
  const law = game.theme.law, chip = $('#law'), hush = !law || !$('#forecast').hidden;
  if (law) { const now = lawNow() || law.name; if (chip._t !== now) { chip._t = now; chip.querySelector('span').textContent = now; } }
  if (chip.hidden !== hush) chip.hidden = hush;
  const off = !n || !$('#forecast').hidden || !!lastOpts.tutorial || !!law; // (one chip at a time)
  if (el.hidden !== off) el.hidden = off;
  if (n) put(el.querySelector('span'), 'text', `${game.theme.world ? '땅이 단단함' : '뿌리가 버팀'} · ${n > 1 ? n + '턴' : '마지막 턴'}`);
}

function windText(w) {
  if (!w) return '바람 없음';
  return `바람 ${w > 0 ? '→' : '←'} ${Math.abs(w)}`;
}

let bannerTimer = null;
function banner(text, sub, color, kind = '') {
  const b = $('#banner');
  b.dataset.kind = kind;
  b.hidden = true;
  void b.offsetWidth;
  $('#banner-text').textContent = text;
  $('#banner-sub').textContent = sub || '';
  b.style.setProperty('--team', color || '#fff');
  b.hidden = false;
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => (b.hidden = true), 1200);
}

let hintTimer = null;
function hint(text, secs) {
  const h = $('#hint');
  clearTimeout(hintTimer);
  if (!text) { h.classList.remove('show'); return; }
  h.textContent = text;
  h.classList.add('show');
  if (secs) hintTimer = setTimeout(() => h.classList.remove('show'), secs * 1000);
}

// ---------------------------------------------------------------- HUD
// Write a style/text only when it changed (the HUD syncs every frame).
function put(el, key, val) {
  const memo = el._memo || (el._memo = {});
  if (memo[key] === val) return;
  memo[key] = val;
  if (key === 'text') el.textContent = val;
  else if (key.startsWith('class:')) el.classList.toggle(key.slice(6), val);
  else if (key.startsWith('--')) el.style.setProperty(key, val);
  else el.style[key] = val;
}

// the 3D models have just arrived: retake the pictures already on screen
function refreshPictures() {
  if (game && !$('#hud').hidden) {
    for (const p of game.players) Art.drawCaptainIcon($(`#pcard-${p.id} .pface`), p.team, p.look);
    for (const b of $$('#ammo .slot')) Art.drawAmmoIcon(b.querySelector('canvas'), b.dataset.type);
  }
}

function setupHud() {
  for (const p of game.players) {
    const card = $('#pcard-' + p.id);
    card.querySelector('.pname').textContent = p.name;
    card.style.setProperty('--team', TEAM[p.team].color);
    const face = card.querySelector('.pface');
    const c = face.getContext('2d');
    c.clearRect(0, 0, face.width, face.height);
    try { Art.drawCaptainIcon(face, p.team, p.look); } catch (e) { /* art not ready */ }
    card.classList.remove('dead');
  }
  const wrap = $('#ammo');
  wrap.innerHTML = '';
  for (const type of Art.AMMO_TYPES) {
    const b = document.createElement('button');
    b.className = 'slot';
    b.dataset.type = type;
    b.setAttribute('aria-label', `${Art.AMMO_INFO[type].name}: ${Art.AMMO_INFO[type].desc}`);
    const cv = document.createElement('canvas');
    cv.width = cv.height = 96;
    try { Art.drawAmmoIcon(cv, type); } catch (e) { /* art not ready */ }
    const cnt = document.createElement('span');
    cnt.className = 'cnt';
    b.append(cv, cnt);
    b.addEventListener('click', () => {
      Sound.unlock();
      if (game && game.selectBird(type)) {
        renderSlots();
        showTip(type);
      }
    });
    wrap.appendChild(b);
  }
  $('#btn-overview').classList.remove('on');
  syncTurn();
  renderSlots();
  syncHud(true);
}

function showTip(type) {
  const t = $('#tip');
  const info = Art.AMMO_INFO[type];
  t.innerHTML = `<canvas width="352" height="184"></canvas><span><b>${info.name}</b>${info.desc}</span>`;
  const cv = t.firstChild;
  playDemo(cv, type, () => cv.isConnected && !t.hidden);
  t.hidden = true;
  void t.offsetWidth;
  t.hidden = false;
  clearTimeout(showTip.tm);
  showTip.tm = setTimeout(() => (t.hidden = true), 2600);
}

function syncTurn() {
  if (!game) return;
  const p = game.players[game.turn];
  const pill = $('#turnpill');
  pill.style.setProperty('--team', TEAM[p.team].color);
  $('#turntext').textContent = game.daily ? `${game.daily.score}점 · ${Math.max(0, game.daily.left)}발 남음` : game.state === 'intro' ? (game.hold ? '친구와 맞추는 중' : '전투 준비') : turnLabel(p, false);
  for (const q of game.players) $('#pcard-' + q.id).classList.toggle('active', q === p && game.state !== 'intro');
  const w = game.wind, max = 10;
  const fill = $('#windfill');
  const pct = (Math.abs(w) / max) * 50;
  fill.classList.toggle('neg', w < 0);
  fill.style.left = w >= 0 ? '50%' : `${50 - pct}%`;
  fill.style.width = `${pct}%`;
  $('#windnum').textContent = w ? `${w > 0 ? '→' : '←'}${Math.abs(w)}` : '0';
}

function renderSlots() {
  if (!game) return;
  // in a friend match the ammo bar always shows *my* pouch
  const p = game.online ? game.players.find((q) => !q.remote) : game.players[game.turn];
  for (const b of $$('#ammo .slot')) {
    const type = b.dataset.type;
    const n = p.ammo[type];
    b.querySelector('.cnt').textContent = n === Infinity ? '∞' : n;
    b.classList.toggle('on', p.sel === type);
    b.classList.toggle('empty', n <= 0);
  }
}

function syncHud(force) {
  if (!game) return;
  renderRoots();
  for (const p of game.players) {
    const card = $('#pcard-' + p.id);
    const k = clamp(p.shownHp / HP_MAX, 0, 1);
    const fill = card.querySelector('.hpfill');
    put(fill, 'width', `${(k * 100).toFixed(1)}%`);
    put(fill, 'class:mid', k <= 0.5 && k > 0.25);
    put(fill, 'class:low', k <= 0.25);
    put(card.querySelector('.hpghost'), 'width', `${(clamp(p.hp / HP_MAX, 0, 1) * 100).toFixed(1)}%`);
    put(card.querySelector('.hpnum'), 'text', String(Math.ceil(p.hp)));
    put(card, 'class:dead', p.dead);
    put(card.querySelector('.kkbar i'), 'width', `${Math.round(clamp(p.kk ? 1 : p.took / KKANG_AT, 0, 1) * 100)}%`);
    put(card, 'class:kk', p.kk === 1 || p.kk === 2);
    put(card, 'class:kkdone', p.kk === 3);
    // the ground under them: solid, cracked, about to go
    const s = p.dead || p.support == null || p.padFlight ? 0 : p.support < CRUMBLE ? 2 : p.support < THIN_GROUND ? 1 : 0;
    put(card.querySelector('.pfoot'), 'class:s1', s === 1);
    put(card.querySelector('.pfoot'), 'class:s2', s === 2);
  }
  const cur = game.players[game.turn], can = game.canControl();
  put($('#btn-kkang'), 'class:show', can && (cur.kk === 1 || cur.kk === 2));
  put($('#btn-kkang'), 'class:on', cur.kk === 2);
  put($('#controls'), 'class:off', !game.canControl());
  put($('#hud'), 'class:pulling', !!(game.aim && !game.aim.ai && game.aim.power > 0.08));
  put($('#hud'), 'class:finale', !!game.finale);
  put($('#hud'), 'class:entrance', game.state === 'intro' && !!game.opts.campaign && game.stateT < 2.9);
  put($('#hud'), 'class:daily', !!game.daily);
  if (game.state !== 'intro' && !$('#foecard').hidden) $('#foecard').hidden = true;
  put($('#movepad'), '--fuel', `${Math.round((cur.stamina / STAMINA) * 100)}%`);
  const tm = $('#timer');
  if (game.opts.timer && game.state === 'aim' && !cur.isAI && !cur.remote) {
    tm.hidden = false;
    const sec = Math.max(0, Math.ceil(game.turnTimer));
    put(tm, 'text', String(sec));
    put(tm, 'class:urgent', sec <= 5);
  } else tm.hidden = true;
  if (force || hudTimer <= 0) syncTurn();
}

// ---------------------------------------------------------------- result
function showResult(r) {
  screen = 'result';
  $('#hud').hidden = true;
  updateRotateHint();
  show('result');
  const cpu = lastOpts.mode === 'cpu';
  const friend = lastOpts.mode === 'online';
  const me = friend ? lastOpts.side : 0;
  let title, sub;
  $('#rematch-note').hidden = true;
  $('#again-label').textContent = '한 판 더';
  $('#btn-again').disabled = false;
  // best of 3: where the series stands after this round
  const S = curSeries();
  let done = true, wins = null;
  if (S && S.bo > 1) {
    wins = S.wins.slice();
    if (r.winner >= 0) wins[r.winner]++;
    done = wins.some((w) => w >= needWins(S));
    const next = done ? null : { bo: S.bo, wins, round: S.round + 1, lastWinner: r.winner };
    if (friend && online) { online.pendingNext = next; online.lastWinner = r.winner; }
    else nextRound = next;
  } else if (friend && online) { online.pendingNext = null; online.lastWinner = r.winner; }
  const sw = wins && done ? wins.findIndex((w) => w >= needWins(S)) : r.winner; // who won it all
  const fell = r.winner >= 0 && r.players[1 - r.winner].fell; // won by dropping the other one
  const pre = wins ? (done ? '최종 ' : `${S.round}판 `) : '';
  if (r.winner < 0) {
    title = `${pre}무승부`;
    sub = '둘 다 쓰러졌어요!';
  } else if (friend) {
    const won = r.winner === me;
    title = pre + (won ? '승리!' : '패배…');
    sub = won ? (fell ? `친구를 ${below()} 떨어뜨렸어요! 도토리는 몽땅 우리 거!` : `친구 도토리까지 몽땅 우리 거! 남은 체력 ${r.players[me].hp}`)
      : done ? (fell ? `${below()} 떨어졌어요… 복수전 한 판?` : '친구가 이겼어요. 복수전 한 판?') : fell ? `${below()} 떨어졌지만, 아직 끝나지 않았어요!` : '아직 끝나지 않았어요!';
    if (done) { if (sw === me) record.fw++; else record.fl++; }
  } else if (lastOpts.tutorial) {
    title = r.isAIWin ? '연습 끝!' : '연습 끝, 승리!';
    sub = r.isAIWin ? '괜찮아요, 금방 늘어요! 이제 친구와 붙어 볼까요?' : fell ? `${below()} 떨어뜨리기까지! 이제 친구와 붙어 볼까요?` : '깡 하나는 합격! 이제 친구와 붙어 볼까요?';
  } else if (lastOpts.campaign) {
    title = r.isAIWin || r.winner < 0 ? (r.winner < 0 ? '무승부' : '패배…') : '승리!';
    sub = r.isAIWin ? (Camp.cheerFor(Camp.progress(), lastOpts.campaign) || (Camp.progress().lost[lastOpts.campaign] || 0) === 1 ? '괜찮아요! 깡단이 응원하러 왔어요' : `${lastOpts.foe}에게 졌어요. 다시 도전!`) : r.winner < 0 ? '둘 다 쓰러졌어요!' : fell ? `${josa(lastOpts.foe, '을', '를')} ${below()} 떨어뜨렸어요!` : `${josa(lastOpts.foe, '을', '를')} 이겼어요! 남은 체력 ${r.players[0].hp}`;
    if (r.winner === 0) record.wins++; else if (r.winner === 1) record.losses++;
  } else if (cpu) {
    title = pre + (r.isAIWin ? '패배…' : '승리!');
    sub = r.isAIWin ? (fell ? `${below()} 떨어졌어요… 그래도 깡으로 다시 도전!` : `CPU ${TEAM[1].name}이 도토리를 몽땅 가져갔어요. 다시 도전!`)
      : fell ? `CPU를 ${below()} 떨어뜨렸어요! 도토리는 몽땅 우리 거!` : `겨울 도토리는 몽땅 우리 거! 남은 체력 ${r.players[r.winner].hp}`;
    if (done) { if (sw === 1) record.losses++; else record.wins++; }
  } else {
    title = `${pre}${r.winner + 1}P 승리!`;
    sub = fell ? `${TEAM[r.winner].name}이 상대를 ${below()} 떨어뜨렸어요!` : `${TEAM[r.winner].name} · 남은 체력 ${r.players[r.winner].hp}`;
    if (done) record.pvp++;
  }
  storage.set('af.record', record);
  const sc = $('#series-score');
  sc.hidden = !wins;
  if (wins) { sc.querySelector('.t0').textContent = wins[0]; sc.querySelector('.t1').textContent = wins[1]; }
  // what the big button does next
  const loser = r.winner < 0 ? -1 : 1 - r.winner;
  if (!done) {
    if (friend) {
      if (loser === me) $('#again-label').textContent = '다음 판 · 전장 고르기';
      else { $('#again-label').textContent = r.winner < 0 ? '곧 다음 판…' : '친구가 전장 고르는 중…'; $('#btn-again').disabled = true; }
      tryStartNextOnline();
      if (online && online.role === 'host' && loser >= 0 && loser !== me) {
        // a guest who never picks shouldn't stall the series
        const m = online.match && online.match.id;
        setTimeout(() => { if (online && online.match && online.match.id === m && online.pendingNext && !online.pickedTheme) { online.pickedTheme = randomTheme(); tryStartNextOnline(); } }, 30000);
      }
    } else if (cpu && loser === 1) $('#again-label').textContent = '다음 판';
    else $('#again-label').textContent = loser < 0 ? '다음 판' : cpu ? '다음 판 · 전장 고르기' : `다음 판 · ${loser + 1}P가 전장 고르기`;
  } else if (wins) $('#again-label').textContent = '새 대결';
  if (lastOpts.tutorial) $('#again-label').textContent = 'CPU와 한 판';
  let campStars = null;
  $('#result-goals').hidden = $('#unlock-note').hidden = true;
  if (lastOpts.campaign) campStars = campaignResult(r);
  const iWon = r.winner >= 0 && (friend ? r.winner === me : cpu ? !r.isAIWin : true);
  if (iWon) Haptics.win(); else Haptics.lose();
  const day = r.daily && Day.save(r.daily);
  if (day) {
    title = `${r.daily.score}점!`;
    sub = day.isBest ? '내 최고 기록이에요!' : r.daily.stars >= 3 ? '과녁이 남아나질 않네요!' : r.daily.popped ? `과녁 ${r.daily.popped}개를 맞혔어요. 오늘 안에 더 높여 볼까요?` : '아깝다! 순서를 바꿔 다시 쏴 봐요';
    $('#again-label').textContent = '다시 도전';
  }
  $('#daily-row').hidden = !day;
  if (day) $('#daily-row').textContent = `${Day.row(r.daily.shots)}  ${day.streak > 1 ? `🔥 ${day.streak}일 연속` : `최고 ${day.best}점`}`;
  $('#again-label').classList.toggle('long', $('#again-label').textContent.length > 7);
  const wk = $('#daily-week');
  wk.hidden = !day;
  if (day) wk.innerHTML = Day.week(r.daily.key).map((d) => `<li${d.score ? ' class="on"' : ''}>${d.day}</li>`).join('');
  goalBar({ ...r, online: friend }, friend ? me : cpu ? 0 : -1, day);
  $('#result-title').textContent = title;
  $('#result-sub').textContent = sub;
  // in 3D the winner themselves stand beside the panel; in 2D, their picture
  $('#result').classList.toggle('live', !!(game && game.r3d));
  const face = $('#result-face');
  face.getContext('2d').clearRect(0, 0, face.width, face.height);
  try { const w = r.winner < 0 ? 0 : r.winner; Art.drawCaptainIcon(face, w, game && game.players[w] && game.players[w].look); } catch (e) { /* ignore */ }
  // the 깡단 next to the winner: dancing when you won, flexing ("다음엔 이긴다!") when you didn't
  const myTeam = friend ? me : 0;
  crewCanvas($('#result-crew'), iWon || (!cpu && !friend && r.winner >= 0) ? Math.max(0, r.winner) : myTeam, 0, iWon || (!cpu && !friend) ? 'dance' : 'flex');
  lastCard = { r, title, sub, me: friend ? me : 0, stars: day ? r.daily.stars : campStars, daily: r.daily };
  const stars = $$('#stars i');
  const n = day ? r.daily.stars : campStars != null ? campStars : r.winner < 0 || (cpu && r.isAIWin) || (friend && r.winner !== me) ? 0 : r.stars;
  // the stars slam in one after another, each harder than the last
  stars.forEach((s) => s.classList.remove('on'));
  $('.result-panel').classList.remove('thump');
  for (let i = 0; i < n; i++) setTimeout(() => {
    if (screen !== 'result') return;
    stars[i].classList.add('on');
    const p = $('.result-panel');
    p.classList.remove('thump');
    void p.offsetWidth;
    p.classList.add('thump');
    Sound.play('star', { pitch: 1 + i * 0.12 });
    Sound.play('thud', { vol: 0.5 + i * 0.15 });
    Haptics.tap();
  }, 450 + i * 420);
  const P = r.players;
  const rows = [['입힌 피해', P[0].dmg, P[1].dmg], ['명중', P[0].hits, P[1].hits], ['발사', P[0].shots, P[1].shots]];
  $('#stats').hidden = !!day;
  $('#stats').innerHTML =
    `<thead><tr><th></th><th class="t0">${esc(P[0].name)}</th><th class="t1">${esc(P[1].name)}</th></tr></thead><tbody>` +
    rows.map((r2) => `<tr><td>${r2[0]}</td><td>${r2[1]}</td><td>${r2[2]}</td></tr>`).join('') +
    '</tbody>';
  Sound.music(settings.music ? (iWon || (!cpu && !friend) ? 'victory' : 'defeat') : null);
  fitResult();
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

// ---------------------------------------------------------------- setup widgets
function syncSegs() {
  for (const seg of $$('.seg')) {
    const key = seg.dataset.key;
    for (const b of seg.querySelectorAll('button')) b.classList.toggle('on', String(settings[key]) === b.dataset.v);
  }
}

function renderMaps() {
  const wrap = $('#maps');
  if (!wrap.childElementCount) {
    for (const id of [...THEME_ORDER, 'random']) {
      const b = document.createElement('button');
      b.className = 'map';
      b.dataset.id = id;
      let cv;
      if (id === 'random') { cv = document.createElement('canvas'); cv.width = 192; cv.height = 108; drawMapPreview(cv, id); } else cv = mapPicture(id);
      const name = document.createElement('span');
      name.textContent = id === 'random' ? '랜덤' : THEMES[id].name;
      const desc = document.createElement('small');
      desc.textContent = id === 'random' ? '어디로 갈지 몰라요' : THEMES[id].desc;
      b.append(cv, name, desc);
      const tag = seasonTag(id);
      if (tag) b.append(tag);
      b.addEventListener('click', () => {
        Sound.unlock();
        Sound.play('tap');
        settings.theme = id;
        storage.set('af.settings', settings);
        renderMaps();
      });
      wrap.appendChild(b);
    }
  }
  for (const b of wrap.children) b.classList.toggle('on', b.dataset.id === settings.theme);
}

function drawMapPreview(cv, id) {
  const g = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  if (id === 'random') {
    const gr = g.createLinearGradient(0, 0, W, H);
    gr.addColorStop(0, '#7b5cff');
    gr.addColorStop(1, '#ff6fa3');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#fff';
    g.font = '64px "Black Han Sans", Jua, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 8;
    g.strokeStyle = '#2b1a12';
    g.strokeText('?', W / 2, H / 2 + 4);
    g.fillText('?', W / 2, H / 2 + 4);
    return;
  }
  const t = THEMES[id];
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, t.sky[0]);
  sky.addColorStop(0.6, t.sky[1]);
  sky.addColorStop(1, t.sky[2]);
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  g.fillStyle = t.sun.color;
  g.beginPath();
  g.arc(W * t.sun.x, H * t.sun.y, 9, 0, Math.PI * 2);
  g.fill();
  const land = buildLandscape(t.layout, 1234);
  const sx = W / WORLD.W, sy = H / 26;
  const toY = (y) => H - y * sy;
  // the cloud sea first, then the floating islands over it
  const ab = t.abyss;
  const cg = g.createLinearGradient(0, toY(WORLD.SEA0 + 1.5), 0, H);
  cg.addColorStop(0, ab.cloud);
  cg.addColorStop(1, ab.deep);
  g.fillStyle = cg;
  g.fillRect(0, toY(WORLD.SEA0 + 1.5), W, H);
  g.fillStyle = ab.cloud;
  for (let x = 4; x < W; x += 13) {
    g.beginPath();
    g.arc(x, toY(WORLD.SEA0 + 1.3), 7 + (x % 5), 0, Math.PI * 2);
    g.fill();
  }
  for (const sp of land.spans) {
    g.beginPath();
    for (let x = sp.a; x <= sp.b; x += 0.5) g.lineTo(x * sx, toY(land.heights(x)));
    for (let x = sp.b; x >= sp.a; x -= 0.5) g.lineTo(x * sx, toY(Math.min(land.under(x), land.heights(x))));
    g.closePath();
    g.fillStyle = t.ground.dirt;
    g.fill();
  }
  // carve preview ops
  for (const op of land.ops) {
    g.fillStyle = op.type === 'sub' ? t.ground.dirtDark : t.ground.dirt;
    g.beginPath();
    g.ellipse(op.x * sx, toY(op.y), op.rx * sx, op.ry * sy, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.lineWidth = 4;
  g.strokeStyle = t.ground.grass;
  for (const sp of land.spans) {
    g.beginPath();
    for (let x = sp.a + 0.4; x <= sp.b - 0.4; x += 0.5) g.lineTo(x * sx, toY(land.heights(x)));
    g.stroke();
  }
  // the top surface at x: the ground, or a floating shelf above it
  const surf = (x) => {
    let y = land.onIsland(x) ? land.heights(x) : 0;
    for (const op of land.ops) if (op.type === 'add' && Math.abs(x - op.x) < op.rx) y = Math.max(y, op.y + op.ry * Math.sqrt(1 - ((x - op.x) / op.rx) ** 2));
    return y;
  };
  for (const bx of land.bases) {
    g.fillStyle = bx < WORLD.W / 2 ? TEAM[0].color : TEAM[1].color;
    g.strokeStyle = '#2b1a12';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(bx * sx, toY(surf(bx)) - 5, 5, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  // hand-made maps: where the good spots are
  for (const s of land.spots || []) {
    const x = (s.range[0] + s.range[1]) / 2;
    if (s.kind === 'pad') {
      g.fillStyle = '#ff5a6e';
      g.beginPath();
      g.ellipse(x * sx, toY(s.top != null ? s.top - 1 : land.heights(x)) - 1, 4, 3, 0, Math.PI, Math.PI * 2);
      g.fill();
      continue;
    }
    const y = s.floor != null ? toY(s.floor + 0.4) : s.top != null ? toY(s.top - 1.4) - 9 : toY(land.heights(x)) - 9;
    g.font = '11px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(infoOf(s).icon, x * sx, y);
  }
}

function renderHelpBirds() {
  const wrap = $('#help-ammo'), open = () => !$('#help').hidden;
  if (!wrap.childElementCount) {
    for (const type of Art.AMMO_TYPES) {
      const d = document.createElement('div');
      d.className = 'hb';
      const cv = document.createElement('canvas');
      cv.width = 352; cv.height = 184;
      cv.dataset.demo = type;
      const b = document.createElement('b');
      b.textContent = Art.AMMO_INFO[type].name;
      const s = document.createElement('small'), ammo = AMMO[type].ammo;
      s.textContent = `${Art.AMMO_INFO[type].desc.replace(/^터치하면 /, '')} · ${ammo === Infinity ? '무제한' : ammo + '발'}`;
      d.append(cv, b, s);
      wrap.appendChild(d);
    }
  }
  for (const cv of $$('#help canvas[data-demo]')) playDemo(cv, cv.dataset.demo, open);
}

function syncToggles() {
  for (const t of $$('.tgl')) t.classList.toggle('on', !!settings[t.dataset.toggle]);
}


// ---------------------------------------------------------------- friend matches (two phones)
function goLobby(pane) {
  screen = 'lobby';
  show('lobby');
  $('#hud').hidden = true;
  setPane(pane || (online ? 'room' : 'choose'));
  if (!game || !game.opts.demo) startDemo();
}

function setPane(p) {
  for (const id of ['choose', 'enter', 'room']) $('#lobby-' + id).hidden = id !== p;
  $('#lobby-title').textContent = p === 'room' ? (online && online.role === 'host' ? '내가 만든 방' : '친구의 방') : '친구와 대결';
  if (p === 'enter') setTimeout(() => $('#code-input').focus(), 60);
  if (p === 'room') renderRoom();
}

function lobbySettings() {
  return { theme: settings.theme, wind: settings.wind, timer: Number(settings.timer) || 0, bo: Number(settings.bo) || 1 };
}

function describe(ls) {
  if (!ls) return '';
  const map = ls.theme === 'random' ? '랜덤 전장' : THEMES[ls.theme] ? THEMES[ls.theme].name : '';
  const wind = { off: '바람 없음', normal: '바람 보통', strong: '강풍' }[ls.wind] || '';
  const timer = ls.timer ? `턴 ${ls.timer}초` : '턴 제한 없음';
  const bo = ls.bo > 1 ? `${ls.bo}판 ${Math.floor(ls.bo / 2) + 1}선승` : '단판';
  return [map, wind, timer, bo].filter(Boolean).join(' · ');
}

// The friend match this phone is in, so a reload (or, in the app, the app being closed by the
// system) comes straight back to it.
function saveSession() {
  try { keep().setItem('af.online', JSON.stringify({ code: online.code, role: online.role, t: Date.now() })); } catch (e) { /* private mode */ }
}

function savedSession() {
  try {
    const v = JSON.parse(keep().getItem('af.online') || 'null');
    return v && Date.now() - v.t < 20 * 60 * 1000 ? v : null;
  } catch (e) { return null; }
}

function renderRejoin() {
  const v = !online && savedSession();
  const b = $('#btn-rejoin');
  b.hidden = !v;
  if (v) b.textContent = `방 ${v.code}로 돌아가기`;
}

function openLink(role, code, resume) {
  leaveOnline(false);
  const o = new Online({ role, code, onEvent: (evt, data) => { if (o === online) onOnline(evt, data); } });
  online = o;
  o.resume = !!resume;
  saveSession();
  setPane('room');
  lobbyStatus(role === 'host' ? '방을 여는 중…' : '방을 찾는 중…');
  o.start().then(() => {
    if (o !== online) return;
    o.set({ look: myLook() });
    if (role === 'host') o.setLobby(lobbySettings());
    renderRoom();
  }).catch((e) => {
    if (o !== online) return;
    if (o.status === 'taken' && role === 'host' && !resume && hostTries++ < 4) { openLink('host', makeCode()); return; }
    if (o.status === 'taken' && resume && hostTries++ < 6) { setTimeout(() => { if (o === online) openLink(role, code, true); }, 2500); return; }
    if (o.status === 'full') { lobbyStatus('이 방에는 벌써 두 명이 있어요. 코드를 다시 확인해 주세요', true); return; }
    console.warn('online link failed', e);
    lobbyStatus('연결할 수 없어요. 인터넷 연결을 확인하거나, 폰 하나로 번갈아 대결을 해 보세요.', true);
  });
}

function leaveOnline(bye = true) {
  if (!online) return;
  online.close(bye);
  online = null;
  try { keep().removeItem('af.online'); } catch (e) { /* ignore */ }
}

function lobbyStatus(text, bad) {
  const el = $('#lobby-status');
  el.textContent = text;
  el.classList.toggle('bad', !!bad);
}

function renderRoom() {
  if (!online) return;
  const host = online.role === 'host';
  const tiles = $('#code-tiles');
  tiles.innerHTML = '';
  for (const ch of online.code) {
    const t = document.createElement('b');
    t.textContent = ch;
    tiles.appendChild(t);
  }
  const mine = host ? 0 : 1;
  for (const i of [0, 1]) {
    const side = $('#vs-' + i);
    const c = side.querySelector('canvas');
    c.getContext('2d').clearRect(0, 0, c.width, c.height);
    const present = i === mine || online.paired;
    side.classList.toggle('empty', !present);
    side.style.setProperty('--team', TEAM[i].color);
    if (present) { try { Art.drawCaptainIcon(c, i, i === mine ? myLook() : cleanLook(online.peer && online.peer.look)); } catch (e) { /* art not ready */ } }
    side.querySelector('b').textContent = i === mine ? '나' : online.paired ? '친구' : '???';
  }
  $('#btn-room-setup').hidden = !host;
  const go = $('#btn-room-go');
  go.hidden = !host;
  go.disabled = !online.paired;
  const ls = host ? lobbySettings() : online.peer && online.peer.lobby;
  $('#lobby-rule').textContent = describe(ls);
  const st = online.status;
  if (st === 'paired') lobbyStatus(host ? '친구가 들어왔어요! 준비되면 시작하세요' : '연결됐어요! 방장이 시작하면 전투가 시작돼요');
  else if (st === 'waiting') lobbyStatus(host ? '친구를 기다리는 중… 코드를 알려주세요' : '방장을 기다리는 중…');
  else if (st === 'nohost') lobbyStatus('이 코드의 방을 찾고 있어요… 코드를 다시 확인해 주세요', true);
  else if (st === 'lost') lobbyStatus('친구 연결이 끊겼어요. 다시 들어오기를 기다리는 중…', true);
  else if (st === 'error') lobbyStatus('연결할 수 없어요. 인터넷 연결을 확인해 주세요', true);
}

function onOnline(evt, data) {
  switch (evt) {
    case 'status':
      if (data === 'taken' && online.role === 'host' && !online.match && !online.resume && hostTries++ < 4) { openLink('host', makeCode()); return; }
      if (data === 'paired') Sound.play('chitter', { vol: 0.8 });
      if (screen === 'lobby') renderRoom();
      syncNetLost();
      break;
    case 'peer':
      if (screen === 'lobby') renderRoom();
      syncNetLost();
      // the friend's outfit (it may arrive after the match has started)
      if (data && game && game.online) { const fp = game.players.find((q) => q.remote); if (fp) fp.look = cleanLook(data.look); }
      break;
    case 'match': {
      const { match, needSync } = data;
      const side = online.role === 'host' ? 0 : 1;
      tryFullscreen();
      startBattle({
        mode: 'online', side, names: side === 0 ? ['나', '친구'] : ['친구', '나'], seed: match.seed,
        theme: THEMES[match.theme] ? match.theme : 'oak', wind: match.wind, timer: match.timer,
        guide: settings.guide !== 'off', firstTurn: match.first, difficulty: 'normal',
        looks: side === 0 ? [myLook(), cleanLook(online.peer && online.peer.look)] : [cleanLook(online.peer && online.peer.look), myLook()],
      });
      online.attach(game, needSync);
      saveSession();
      break;
    }
    case 'emote':
      if (!EMOTES.includes(data)) break; // only our own six, never arbitrary text
      if (game && game.online) {
        const i = game.players.findIndex((p) => p.remote);
        game.showEmote(i, data);
        cardEmote(i, data);
        Haptics.emote();
      }
      break;
    case 'rematch-asked':
      if (screen === 'result') {
        const n = $('#rematch-note');
        n.textContent = online.mine.rm ? '곧 시작해요!' : '친구가 한 판 더 원해요!';
        n.hidden = false;
        fitResult();
        Sound.play('select');
      }
      break;
    case 'pick':
      online.pickedTheme = THEMES[data] ? data : randomTheme();
      tryStartNextOnline();
      break;
    case 'rematch-go': {
      const ls = lobbySettings();
      let theme = ls.theme;
      if (theme === 'random') theme = THEME_ORDER[Math.floor(Math.random() * THEME_ORDER.length)];
      online.pendingNext = null;
      online.hostStart({ ...ls, theme });
      break;
    }
    case 'bye':
      if (screen === 'lobby') {
        lobbyStatus('친구가 방을 나갔어요', true);
      } else if (screen === 'battle' || screen === 'paused' || screen === 'result') {
        showNetLost('친구가 나갔어요', '대결이 끝났어요. 메뉴로 돌아가 새 방을 만들어 주세요.', false);
      }
      break;
  }
}

// connection trouble during a match
function syncNetLost() {
  const away = !!(online && online.paired && online.peer && online.peer.away && game && game.online && screen !== 'title' && screen !== 'lobby');
  $('#away').hidden = !away;
  if (!online || !game || !game.online || screen === 'title' || screen === 'lobby') { $('#netlost').hidden = true; return; }
  if (online.peer && online.peer.bye) return;
  const lost = online.status === 'lost' || online.status === 'error';
  clearTimeout(syncNetLost.t);
  if (lost) {
    const mine = online.status === 'error' || (online.link && online.link.kind === 'relay' && !navigator.onLine);
    showNetLost('연결이 끊겼어요', mine ? '인터넷 연결을 확인해 주세요. 다시 연결되면 바로 이어져요' : '친구가 돌아오기를 기다리는 중…', true);
    // a long wait: say so, and that leaving is fine
    syncNetLost.t = setTimeout(() => {
      if (online && (online.status === 'lost' || online.status === 'error') && !$('#netlost').hidden) {
        $('#netlost-sub').textContent = '친구가 아직 돌아오지 않았어요. 더 기다리거나 메뉴로 나갈 수 있어요';
      }
    }, 45000);
  } else $('#netlost').hidden = true;
}

function showNetLost(title, sub, spin) {
  $('#netlost-title').textContent = title;
  $('#netlost-sub').textContent = sub;
  $('#netlost .spinner').hidden = !spin;
  $('#netlost').hidden = false;
}

async function shareCode() {
  if (!online) return;
  const code = online.code;
  const inClaude = !!(window.claude && window.claude.use);
  const web = WEB_URL || site.web || (/^https?:$/.test(location.protocol) && !inClaude ? `${location.origin}${location.pathname}` : '');
  const url = web ? `${web}?join=${code}` : '';
  const text = `도토리깡 한 판 붙자! 🐿️ '친구와 대결 → 방 들어가기'에서 코드 ${code}`;
  const native = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Share;
  if (isNativeApp() && native) {
    try {
      await native.share(url ? { title: '도토리깡', text, url, dialogTitle: '친구에게 코드 알려주기' } : { title: '도토리깡', text, dialogTitle: '친구에게 코드 알려주기' });
      return;
    } catch (e) { /* cancelled or unavailable: fall through */ }
  }
  try {
    if (navigator.share) {
      await navigator.share(url ? { title: '도토리깡', text, url } : { title: '도토리깡', text });
      return;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return;
  }
  try {
    await navigator.clipboard.writeText(url ? `${text}\n${url}` : text);
    toast('초대 문구를 복사했어요');
  } catch (e) {
    toast(`코드: ${code}`);
  }
}

let toastT = null;
function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.hidden = true;
  void t.offsetWidth;
  t.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => { t.hidden = true; }, 1900);
}

// the emote also pops beside the sender's HUD card, in case their captain is off-screen
function cardEmote(i, e) {
  const el = $('#pcard-' + i + ' .pemote');
  el.textContent = e;
  el.hidden = true;
  void el.offsetWidth;
  el.hidden = false;
  clearTimeout(el._t);
  el._t = setTimeout(() => (el.hidden = true), 2400);
}

function renderEmotes() {
  const pop = $('#emote-pop');
  if (pop.childElementCount) return;
  for (const e of EMOTES) {
    const b = document.createElement('button');
    b.textContent = e;
    b.addEventListener('click', () => {
      pop.hidden = true;
      if (!online || !game || !game.online || game.time - emoteT < 1) return;
      emoteT = game.time;
      online.sendEmote(e);
      const i = game.players.findIndex((p) => !p.remote);
      game.showEmote(i, e);
      cardEmote(i, e);
    });
    pop.appendChild(b);
  }
}

// ---------------------------------------------------------------- wiring
function bind() {
  const click = (sel, fn) => $(sel).addEventListener('click', (e) => {
    Sound.unlock();
    Haptics.tap();
    fn(e);
  });
  click('#btn-solo', () => { Sound.play('tap'); goCampaign(); });
  click('#camp-back', () => { Sound.play('back'); goTitle(); });
  click('#camp-free', () => { Sound.play('tap'); goSetup('cpu'); });
  click('#camp-closet', () => { Sound.play('tap'); goCloset('campaign'); });
  click('#stage-back', () => { Sound.play('back'); goCampaign(); });
  click('#stage-cheer', () => { cheerOn = !cheerOn; Sound.play('tap'); $('#stage-cheer').setAttribute('aria-pressed', String(cheerOn)); });
  click('#law', () => { const l = game?.theme.law; if (l) { Sound.play('tap'); hint(`${l.icon} ${l.text}`, 4); } });
  click('#stage-go', () => { if (!campStage) return; Sound.play('tap'); startStage(campStage); });
  click('#btn-closet', () => { Sound.play('tap'); goCloset('title'); });
  click('#shop-buy', () => { Sound.play('tap'); buyProduct($('#shop-buy').dataset.product); });
  click('#shop-restore', () => { Sound.play('tap'); restorePurchases(); });
  click('#settings-restore', () => { Sound.play('tap'); restorePurchases(); });
  click('#closet-back', () => { Sound.play('back'); if (closetBack === 'campaign') goCampaign(); else goTitle(); });
  for (const b of $$('#closet-tabs button')) b.addEventListener('click', () => { Sound.play('tap'); closetKind = b.dataset.k; renderCloset(); });
  click('#btn-train', () => { Sound.play('tap'); startTutorial(); });
  click('#help-train', () => { Sound.play('tap'); startTutorial(); });
  click('#btn-daily', () => { Sound.play('tap'); startDaily(); });
  click('#btn-duo', () => { Sound.play('tap'); goSetup('pvp'); });
  click('#btn-friend', () => { Sound.play('tap'); goLobby(); });
  click('#btn-rejoin', () => {
    const v = savedSession();
    if (!v) return;
    Sound.play('tap');
    goLobby('room');
    hostTries = 0;
    openLink(v.role, v.code, true);
  });
  click('#lobby-back', () => {
    Sound.play('back');
    const enter = !$('#lobby-enter').hidden;
    if (online || enter) { leaveOnline(); setPane('choose'); } else goTitle();
  });
  click('#btn-host', () => { Sound.play('tap'); hostTries = 0; openLink('host', makeCode()); });
  click('#btn-join', () => { Sound.play('tap'); $('#code-input').value = ''; setPane('enter'); });
  const joinGo = () => {
    const code = cleanCode($('#code-input').value);
    if (code.length !== 4) { Sound.play('deny'); $('#code-input').classList.add('shake'); setTimeout(() => $('#code-input').classList.remove('shake'), 400); return; }
    Sound.play('tap');
    $('#code-input').blur();
    openLink('guest', code);
  };
  click('#btn-join-go', joinGo);
  $('#code-input').addEventListener('input', (e) => {
    const v = cleanCode(e.target.value);
    if (e.target.value !== v) e.target.value = v;
  });
  $('#code-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') { Sound.unlock(); joinGo(); } });
  click('#btn-share', () => { Sound.play('tap'); shareCode(); });
  click('#btn-room-setup', () => { Sound.play('tap'); goSetup('online'); });
  click('#btn-room-go', () => {
    if (!online || !online.paired) return;
    Sound.play('tap');
    let theme = settings.theme;
    if (theme === 'random') theme = THEME_ORDER[Math.floor(Math.random() * THEME_ORDER.length)];
    online.hostStart({ ...lobbySettings(), theme });
  });
  click('#btn-emote', () => {
    renderEmotes();
    Sound.play('tap', { vol: 0.5 });
    $('#emote-pop').hidden = !$('#emote-pop').hidden;
  });
  click('#btn-netlost-leave', () => { Sound.play('back'); leaveOnline(); goTitle(); });
  click('#btn-help', () => { Sound.play('tap'); renderHelpBirds(); show('help'); });
  click('#help-close', () => { Sound.play('back'); show('title'); });
  click('#btn-card', () => { Sound.play('tap'); shareResultCard(); });
  click('#help-x', () => { Sound.play('back'); show('title'); });
  click('#btn-settings', () => { Sound.play('tap'); syncToggles(); $('#settings-restore').hidden = !Shop.shopAvailable(); show('settings'); });
  click('#settings-close', () => { Sound.play('back'); show('title'); });
  $('#app-version').textContent = `v${VERSION}`;
  click('#setup-back', () => { Sound.play('back'); if (mode === 'online') goLobby('room'); else goTitle(); });
  click('#btn-go', () => {
    if (mode === 'online') {
      Sound.play('tap');
      if (online) online.setLobby(lobbySettings());
      goLobby('room');
      return;
    }
    tryFullscreen();
    series = Number(settings.bo) === 3 ? { bo: 3, wins: [0, 0], round: 1 } : null;
    nextRound = null;
    startBattle(buildOpts());
  });
  for (const seg of $$('.seg')) {
    seg.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      Sound.unlock();
      Sound.play('tap');
      settings[seg.dataset.key] = b.dataset.v;
      storage.set('af.settings', settings);
      syncSegs();
    });
  }
  for (const t of $$('.tgl')) {
    t.addEventListener('click', () => {
      Sound.unlock();
      const k = t.dataset.toggle;
      settings[k] = !settings[k];
      storage.set('af.settings', settings);
      applySettings();
      syncToggles();
      Sound.play('tap');
    });
  }
  click('#btn-pause', () => pause(true));
  click('#btn-resume', () => pause(false));
  click('#btn-restart', () => { Sound.play('tap'); if (lastOpts.daily) startDaily(); else if (lastOpts.campaign) startStage(Camp.stage(lastOpts.campaign)); else startBattle(lastOpts); });
  click('#btn-home', () => { Sound.play('back'); leaveOnline(); goTitle(); });
  click('#btn-again', () => {
    Sound.play('tap');
    if (lastOpts.daily) { startDaily(); return; }
    if (lastOpts.tutorial) { goSetup('cpu'); return; }
    if (lastOpts.campaign) {
      const i = Camp.stageIndex(lastOpts.campaign);
      const won = game && game.winner && game.winner.id === 0;
      startStage(Camp.STAGES[won && Camp.STAGES[i + 1] ? i + 1 : i]);
      return;
    }
    if (lastOpts.mode !== 'online') {
      if (nextRound) {
        const loser = nextRound.lastWinner < 0 ? -1 : 1 - nextRound.lastWinner;
        if (loser < 0 || (lastOpts.mode === 'cpu' && loser === 1)) startNextLocal(randomTheme()); // draws and the CPU pick at random
        else pickMap(`${lastOpts.mode === 'cpu' ? '' : `${loser + 1}P, `}다음 전장 고르기`, '진 쪽이 전장을 고르고 먼저 쏴요', (theme) => startNextLocal(theme));
        return;
      }
      series = Number(settings.bo) === 3 ? { bo: 3, wins: [0, 0], round: 1 } : null;
      startBattle({ ...lastOpts, seed: undefined, firstTurn: 0 });
      return;
    }
    if (!online || !online.paired) { toast('친구와 연결이 끊겼어요'); return; }
    if (online.pendingNext) {
      // I lost this round: I choose where we fight next
      pickMap('다음 전장 고르기', '진 쪽이 전장을 고르고 먼저 쏴요', (theme) => {
        show('result');
        $('#again-label').textContent = '곧 시작해요…';
        $('#btn-again').disabled = true;
        if (online.role === 'host') { online.pickedTheme = theme; tryStartNextOnline(); } else online.sendPick(theme);
      });
      return;
    }
    online.requestRematch();
    $('#again-label').textContent = '친구 기다리는 중…';
    $('#btn-again').disabled = true;
  });
  click('#pick-x', () => { Sound.play('back'); show('result'); });
  click('#btn-menu', () => { Sound.play('back'); leaveOnline(); if (lastOpts && lastOpts.campaign) goCampaign(); else goTitle(); });
  click('#btn-overview', () => {
    if (!game) return;
    Sound.play('tap');
    $('#btn-overview').classList.toggle('on', game.toggleOverview());
  });
  click('#rotate-ok', () => { rotateDismissed = true; updateRotateHint(); });

  $('#btn-kkang').hidden = false;
  $('#btn-kkang').addEventListener('click', () => {
    if (!game) return;
    game.toggleKkang();
    const p = game.players[game.turn];
    if (p.kk === 2) hint('깡 샷! 이번 한 발은 훨씬 세고 땅도 더 깊이 파여요', 3);
  });
  // the stick: slide a thumb any way to drive along the field, across it, or both
  {
    const pad = $('#movepad'), knob = $('#mv-knob');
    let id = null;
    const lit = (x, y) => { for (const [k, on] of [['left', x < 0], ['right', x > 0], ['up', y < 0], ['down', y > 0]]) $('#mv-' + k).classList.toggle('held', on); };
    const move = (e) => {
      const b = pad.getBoundingClientRect(), R = b.width / 2;
      const dx = (e.clientX - b.left - R) / R, dy = (e.clientY - b.top - R) / R, d = Math.hypot(dx, dy);
      const k = d > 0.55 ? 0.55 / d : 1;
      knob.style.transform = `translate(${dx * k * R}px, ${dy * k * R}px)`;
      // eight ways, with wide straights: a thumb that means "forward" is never quite level
      const x = d < 0.16 ? 0 : Math.abs(dx) / d > 0.5 ? Math.sign(dx) : 0, y = d < 0.16 ? 0 : Math.abs(dy) / d > 0.6 ? Math.sign(dy) : 0;
      lit(x, y);
      if (game) game.setMove(x, y);
    };
    const end = (e) => {
      if (id == null || (e && e.pointerId !== id)) return;
      id = null;
      pad.classList.remove('on');
      knob.style.transform = '';
      lit(0, 0);
      if (game) game.setMove(0);
    };
    pad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      Sound.unlock();
      if (id != null || !game || !game.canControl()) return;
      id = e.pointerId;
      pad.classList.add('on');
      try { pad.setPointerCapture(id); } catch (err) { /* ignore */ }
      move(e);
    });
    pad.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(t, end);
  }

  // canvas input
  canvas.addEventListener('pointerdown', (e) => {
    Sound.unlock();
    if (screen !== 'battle' || !game) return;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    $('#emote-pop').hidden = true;
    game.pointerDown(e.pointerId, e.clientX, e.clientY);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (screen !== 'battle' || !game) return;
    game.pointerMove(e.pointerId, e.clientX, e.clientY);
  });
  const up = (e) => {
    if (!game) return;
    if (screen !== 'battle') { game.pointers.delete(e.pointerId); return; }
    game.pointerUp(e.pointerId);
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => {
    if (screen !== 'battle' || !game) return;
    e.preventDefault();
    game.wheel(e.deltaY, e.clientX, e.clientY);
  }, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // keyboard (desktop)
  const keysDown = new Set(), key = { x: 0, y: 0 };
  const DRIVE = { ArrowLeft: ['x', -1], a: ['x', -1], ArrowRight: ['x', 1], d: ['x', 1], ArrowUp: ['y', -1], w: ['y', -1], ArrowDown: ['y', 1], s: ['y', 1] };
  releaseKeys = () => {
    keysDown.clear();
    key.x = key.y = 0;
    if (game) game.setMove(0);
  };
  window.addEventListener('blur', () => releaseKeys());
  window.addEventListener('keydown', (e) => {
    if (screen !== 'battle' || !game) {
      if (e.key === 'Escape' && screen === 'paused') pause(false);
      return;
    }
    if (e.repeat) return;
    keysDown.add(e.key);
    if (DRIVE[e.key]) { key[DRIVE[e.key][0]] = DRIVE[e.key][1]; game.setMove(key.x, key.y); }
    else if (e.key === ' ' || e.key === 'Enter') game.activateAbility();
    else if (e.key === 'Escape' || e.key === 'p') pause(true);
    else if (/^[1-5]$/.test(e.key)) {
      const type = Art.AMMO_TYPES[Number(e.key) - 1];
      if (game.selectBird(type)) { renderSlots(); showTip(type); }
    }
  });
  window.addEventListener('keyup', (e) => {
    keysDown.delete(e.key);
    if (!game) return;
    // releasing a direction key always stops: a key whose keyup got lost (focus change)
    // must never keep the cart driving on its own
    if (DRIVE[e.key]) { key[DRIVE[e.key][0]] = 0; game.setMove(key.x, key.y); }
  });

  document.addEventListener('visibilitychange', () => {
    // a friend sees "stepped away" instead of a frozen phone (a call, another app)
    if (online) online.set({ away: document.hidden ? 1 : null });
    if (document.hidden) {
      if (screen === 'battle' && !(game && game.online)) pause(true);
      Sound.pause();
    } else {
      Sound.resume();
    }
  });
}

// Android's back button (and gesture): step back through the screens like the on-screen buttons,
// and leave the app only from the title.
function hookBackButton() {
  const App = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
  if (!App || !isNativeApp()) return;
  App.addListener('backButton', () => {
    const shown = (id) => !$('#' + id).hidden;
    if (shown('help') || shown('settings')) { Sound.play('back'); show('title'); return; }
    if (screen === 'battle') { pause(true); return; }
    if (screen === 'paused') { pause(false); return; }
    if (screen === 'stagecard') { Sound.play('back'); goCampaign(); return; }
    if (screen === 'closet') { Sound.play('back'); if (closetBack === 'campaign') goCampaign(); else goTitle(); return; }
    if (screen === 'setup' && mode === 'online') { goLobby('room'); return; }
    if (screen === 'result') { leaveOnline(); if (lastOpts && lastOpts.campaign) goCampaign(); else goTitle(); return; }
    if (screen === 'lobby') { const enter = !$('#lobby-enter').hidden; if (online || enter) { leaveOnline(); setPane('choose'); } else goTitle(); return; }
    if (screen !== 'title') { goTitle(); return; }
    App.exitApp();
  });
}

function pause(on) {
  if (!game) return;
  if (on) {
    if (screen !== 'battle') return;
    if (!game.online) game.paused = true;
    game.cancelInput();
    releaseKeys();
    screen = 'paused';
    syncToggles();
    $('#pause-title').textContent = game.online ? '메뉴' : '일시정지';
    $('#pause-note').hidden = !game.online;
    $('#btn-home').lastChild.textContent = game.online ? '나가기' : '메뉴로';
    show('pause');
    Sound.play('tap');
  } else {
    game.paused = false;
    screen = 'battle';
    show(null);
    Sound.play('back');
  }
}

function applySettings() {
  Sound.setSfx(!!settings.sfx);
  Sound.setMusic(!!settings.music);
  prefs.vibe = !!settings.vibe;
  if (settings.music) {
    const track = ['title', 'setup', 'campaign', 'stagecard', 'closet'].includes(screen) ? 'menu' : screen === 'result' ? null : battleTrack();
    if (track) Sound.music(track);
  } else Sound.music(null);
}

// ---------------------------------------------------------------- loop
let last = performance.now();
function frame(now) {
  watchFrames((now - last) / 1000);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (game) {
    try {
      game.update(dt);
      game.draw();
      if (coach && screen === 'battle') coach.tick(dt);
    } catch (err) {
      console.error(err);
    }
    if (screen === 'battle' || screen === 'paused') {
      hudTimer -= dt;
      syncHud(false);
      if (hudTimer <= 0) hudTimer = 0.25;
      musicFollows(dt);
    }
  }
  requestAnimationFrame(frame);
}

// The battle music pushes and pulls with the match: thin and quiet while someone lines up a shot,
// full while it flies, everything for a few seconds after a big hit, a K.O. or a fall (the moments
// the game slows down for).
let musicLevel = -1, bigT = 0;
function musicFollows(dt) {
  if (!Sound.intensity || !game) return;
  if (game.timeScale < 0.8 || game.fallcam) bigT = 2.5;
  else bigT = Math.max(0, bigT - dt);
  const s = game.state;
  const level = bigT > 0 ? 2 : s === 'flight' || s === 'settle' ? 1 : game.over ? 1 : 0;
  if (level !== musicLevel) { musicLevel = level; Sound.intensity(level); }
}

// each season has its own battle tune
const battleTrack = () => {
  const s = lastOpts && lastOpts.campaign && Camp.stage(lastOpts.campaign);
  if (s && (s.boss || Camp.stageNumber(s) === 6)) return 'battle_boss'; // each season's last stage
  const season = game && game.theme && game.theme.season;
  return season && Sound.hasTrack && Sound.hasTrack('battle_' + season) ? 'battle_' + season : 'battle';
};

async function boot() {
  resize();
  bind();
  applySettings();
  syncSegs();
  try {
    await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]);
  } catch (e) { /* fonts optional */ }
  goTitle();
  const q = new URLSearchParams(location.search);
  // the very first time, straight into the practice match: it teaches by playing
  const fresh = !seen.trained && !seen.tutorial && !record.wins && !record.losses && !record.fw && !record.fl && !record.pvp && !q.has('join') && !q.has('menu') && !savedSession();
  preloadSkies(Object.values(THEMES)); // painted skies, ready before the first battle
  if (!window.claude) loadSite();
  if (Shop.shopAvailable()) Shop.restore(false); // quietly pick up purchases made on another phone
  hookBackButton();
  const join = cleanCode(new URLSearchParams(location.search).get('join') || '');
  const back = savedSession();
  if (join.length === 4) {
    goLobby('enter');
    $('#code-input').value = join;
  } else if (back) {
    // reloaded (or reopened) in the middle of a friend match: straight back to it
    goLobby('room');
    hostTries = 0;
    openLink(back.role, back.code, true);
  }
  if (fresh) startTutorial();
  requestAnimationFrame((t) => { last = t; frame(t); });
  setTimeout(() => $('#boot').classList.add('gone'), 150);
  if ('serviceWorker' in navigator && /^https:|^http:\/\/localhost/.test(location.href) && !window.claude) {
    try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) { /* not available */ }
  }
}

// expose for debugging / automated checks
window.__af = { fitResult, get game() { return game; }, get online() { return online; }, get perf() { return { ...perf, dpr: size.dpr }; }, startBattle, buildOpts, goTitle };

boot();
