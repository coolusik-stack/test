// Recorded sound: a sheet of sound effects and the music (assets/audio). The synthesiser in audio.js
// covers for them until they have loaded, and for good where they can't be (no network, no decoder).
const BASE = new URL('../assets/audio/', import.meta.url).href;

// where each effect sits on the sheet: [start, length], seconds; then how loud it plays
const SHEET = {
  launch: [0.1, 0.75, 1], nut_hit: [0.97, 0.305, 1.05], explode_big: [1.395, 2.3, 1.25], explode_small: [3.815, 1.0, 1.05], break_wood: [4.935, 0.74, 0.9],
  break_stone: [5.795, 1.1, 0.78], timber: [7.015, 2.7, 1.1], boing: [9.835, 0.8, 0.95], drill: [10.755, 1.5, 0.9], boar: [12.375, 2.6, 1.05], thud: [15.095, 0.4, 1],
  dash: [15.615, 0.8, 0.85], squeak_hurt: [16.535, 0.7, 0.75], squeak_ko: [17.3549, 1.6, 0.8], chitter: [19.0749, 0.55, 0.5], fall: [19.7449, 2.2, 0.8], cheer: [22.0649, 1.4, 0.7],
  rustle: [23.5849, 0.7, 0.55], crack: [24.4049, 0.51, 0.77], poof: [25.0349, 1.1, 0.7], pickup: [26.2549, 1.0, 0.8], buzz: [27.3749, 1.9, 0.7], land: [29.3949, 0.5, 0.95],
  hit_wood: [30.0149, 0.485, 0.9], gasp: [30.6199, 1.35, 0.6],
};
// more takes of the ones heard most, taken in turn so the same sound never comes twice running
const TAKES = {
  launch: [[32.0899, 0.75], [32.9599, 0.38]],
  nut_hit: [[33.4599, 0.28], [33.8599, 0.35]],
  thud: [[34.3299, 0.32]],
  explode_big: [[34.7699, 2.3], [37.1899, 2.3]],
  squeak_hurt: [[39.6099, 0.78], [40.5099, 0.45]],
  break_wood: [[41.0799, 1.0], [42.1999, 0.65]],
};
const turn = {};
SHEET.tree_shake = SHEET.rustle;

// music: the file, and for loops the seconds between which it goes round (whole bars, found by ear's
// own test: the three seconds after each point sound alike)
const TUNES = {
  menu: ['menu', 4.0635, 59.7902], battle: ['spring', 11.6448, 58.0936], battle_spring: ['spring', 11.6448, 58.0936], battle_summer: ['summer', 15.4993, 60.5003],
  battle_autumn: ['autumn', 12.5272, 62.5241], battle_winter: ['winter', 15.8824, 56.5903], battle_boss: ['boss', 14.3499, 53.7483], victory: ['victory'], defeat: ['defeat'],
};

const files = {}; // name → promise of an AudioBuffer (or null)
let sheet = null;

async function bytes(name) {
  try {
    const r = await fetch(`${BASE}${name}.mp3`);
    const b = r.ok ? await r.arrayBuffer() : null;
    if (b && b.byteLength > 4000 && new Uint8Array(b, 0, 1)[0] !== 0x3c) return b; // (not some page instead of the file)
  } catch (e) { /* refused */ }
  // a host that passes only scripts: the same bytes from one (scripts/pack-models.mjs)
  const text = (await import(`${BASE}${name}.mp3.js`)).default, raw = atob(text), out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out.buffer;
}

function load(ctx, name) {
  return (files[name] ||= bytes(name).then((b) => new Promise((ok, no) => { const p = ctx.decodeAudioData(b, ok, no); if (p && p.catch) p.catch(no); })).catch(() => null));
}

export function loadSheet(ctx) {
  load(ctx, 'sfx').then((b) => { sheet = b; });
}

export const hasEffect = (name) => !!(sheet && SHEET[name]);
export const hasTune = (name) => name in TUNES;

// Play an effect into `out`; returns its nodes, to be stopped early if voices run short.
export function effect(ctx, out, name, vol, pitch, done) {
  let [at, len, g] = SHEET[name];
  if (TAKES[name]) {
    const i = (turn[name] = ((turn[name] ?? -1) + 1) % (TAKES[name].length + 1));
    if (i) [at, len] = TAKES[name][i - 1];
  }
  const src = ctx.createBufferSource(), gain = ctx.createGain();
  src.buffer = sheet;
  src.playbackRate.value = pitch;
  gain.gain.value = g * vol;
  src.connect(gain);
  gain.connect(out);
  src.onended = done;
  src.start(ctx.currentTime + 0.003, at, len);
  return { src, gain };
}

// A tune that has loaded and is running: its own low-pass and fader into the music bus.
export async function tune(ctx, out, name) {
  const [file, a, b] = TUNES[name], buf = await load(ctx, file);
  if (!buf) return null;
  const src = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = buf;
  if (b) { src.loop = true; src.loopStart = a; src.loopEnd = b; }
  lp.type = 'lowpass';
  lp.frequency.value = 18000;
  lp.Q.value = 0.3;
  g.gain.value = 0;
  src.connect(lp);
  lp.connect(g);
  g.connect(out);
  return { name, src, lp, g, loops: !!b, dur: buf.duration };
}
