/*
 * 도토리깡 — procedural audio engine.
 *
 * The main effects and the music are recordings (recordings.js). Everything else, and all of it
 * until those have loaded, is synthesized at runtime with the Web Audio API (oscillators, pre-generated noise buffers,
 * biquad filters, envelopes, wave-shapers and a convolver whose impulse
 * response is generated from noise).
 *
 * API (see bottom of file):
 *   Sound.init() / Sound.unlock()      lazily create + resume the AudioContext (call from a user gesture)
 *   Sound.setSfx(on) / Sound.setMusic(on), Sound.sfxOn / Sound.musicOn
 *   Sound.play(name, { vol, pitch, pan })
 *   Sound.stretch(t | null)           slingshot rubber-band creak while aiming
 *   Sound.music('menu'|'battle'|'battle_spring'|'battle_summer'|'battle_autumn'|'battle_winter'|'victory'|null)
 *   Sound.intensity(0|1|2)            adaptive battle music: 0 calm (aiming), 1 normal (shot in the air),
 *                                     2 high (a few seconds after a big hit / K.O.); layers ramp in and out
 *   Sound.duck(amount = 0.4, seconds = 0.6)   lower music by `amount` (0..1) for `seconds`
 *   Sound.pause() / Sound.resume()
 *
 * Signal flow:
 *   sfx voices ─┬─────────────────────────► sfxBus ─┐
 *               └► reverb send ► convolver ─► sfxBus │
 *   music notes ► layer bus (0 base / 1 / 2, ramped by intensity) ► shelf ► trackBus (per track, crossfaded) ► musicBus ► duck ─┤
 *        └► layer send ─┬► echo ► trackBus
 *                       └► reverb fader ► music convolver ► musicBus
 *   stretch creak ─────────────────────────► sfxBus ─┤
 *                                                     └► compressor ► master ► destination
 */

import * as Rec from './recordings.js';

const MAX_VOICES = 24; // polyphony cap for one-shot sfx
const RATE_LIMIT_MS = 35; // identical sound names closer than this are skipped
const MUSIC_LEVEL = 0.35; // music bus gain relative to sfx
const XFADE = 0.8; // music crossfade seconds
const LOOKAHEAD = 0.12; // music scheduler lookahead (s)
const TICK_MS = 25; // music scheduler timer period
const LAYERS = 3; // music layer buses per track: 0 base (always), 1 normal+, 2 high only
const LAYER_MIX = [
  [0.62, 0, 0], // 0 calm: lead + bass + light texture, softer
  [1, 1, 0], // 1 normal
  [1.08, 1.2, 1.3], // 2 high: everything, the band digs in
];
const LAYER_SHELF = [-4, 0, 0]; // dB high-shelf on the dry mix per level (calm sits a little further back)
const LAYER_UP = 0.45; // s ramp when a layer comes in
const LAYER_DOWN = 0.8; // s ramp when a layer drops out

const HAS_WIN = typeof window !== 'undefined';
const ACtor = HAS_WIN ? window.AudioContext || window.webkitAudioContext : null;

let ctx = null;
let chain = null;
let failed = false;
let sfxEnabled = true;
let musicEnabled = true;
let paused = false;
let resumeReqAt = -1e9;
let wantTrack = null;
let timer = 0;
let silentKicked = false;
let gesturesHooked = false;
let duckUntil = 0;
let duckLevel = 1;
let stretchState = null;
let musicLvl = 1; // adaptive music intensity 0..2 (kept while no track plays; new players start at it)

const voices = []; // active sfx voices, oldest first
const players = []; // active music track players
const lastPlay = Object.create(null);

const nowMs = () => (HAS_WIN && window.performance ? window.performance.now() : Date.now());
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const rnd = (a, b) => a + Math.random() * (b - a);
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const fin = (x, d) => (typeof x === 'number' && isFinite(x) ? x : d);
const quiet = (fn) => {
  try {
    const r = fn();
    if (r && typeof r.catch === 'function') r.catch(() => {});
    return r;
  } catch (e) {
    return undefined;
  }
};

/* ------------------------------------------------------------------------ */
/* Shared generated resources (per context, generated once)                  */
/* ------------------------------------------------------------------------ */

const BUFS = new WeakMap();
/** White / pink / brown noise and a sparse "crackle" buffer, 2 s each, mono. */
function buffers(c) {
  let b = BUFS.get(c);
  if (b) return b;
  const sr = c.sampleRate;
  const n = Math.floor(sr * 2);
  const w = c.createBuffer(1, n, sr);
  const p = c.createBuffer(1, n, sr);
  const br = c.createBuffer(1, n, sr);
  const k = c.createBuffer(1, n, sr);
  const wd = w.getChannelData(0);
  const pd = p.getChannelData(0);
  const bd = br.getChannelData(0);
  const kd = k.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
  for (let i = 0; i < n; i++) {
    const x = Math.random() * 2 - 1;
    wd[i] = x;
    // Paul Kellet's pink filter
    b0 = 0.99886 * b0 + x * 0.0555179;
    b1 = 0.99332 * b1 + x * 0.0750759;
    b2 = 0.969 * b2 + x * 0.153852;
    b3 = 0.8665 * b3 + x * 0.3104856;
    b4 = 0.55 * b4 + x * 0.5329522;
    b5 = -0.7616 * b5 - x * 0.016898;
    pd[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + x * 0.5362) * 0.11;
    b6 = x * 0.115926;
    last = (last + 0.02 * x) / 1.02;
    bd[i] = last * 3.5;
  }
  // crackle: random short noisy grains, ~75 per second
  let i = 0;
  for (;;) {
    i += 1 + Math.floor((-Math.log(1 - Math.random()) * sr) / 75);
    if (i >= n) break;
    const amp = 0.25 + 0.75 * Math.random() * Math.random();
    const len = 10 + Math.floor(Math.random() * 60);
    const tau = len / 3.5;
    for (let j = 0; j < len && i + j < n; j++) {
      kd[i + j] = clamp(kd[i + j] + amp * Math.exp(-j / tau) * (Math.random() * 2 - 1), -1, 1);
    }
  }
  b = { w, p, b: br, c: k, dur: 2 };
  BUFS.set(c, b);
  return b;
}

/** Stereo reverb impulse response: decaying noise that darkens over time. */
function makeIR(c, sec) {
  const sr = c.sampleRate;
  const n = Math.floor(sr * sec);
  const ir = c.createBuffer(2, n, sr);
  const pre = Math.floor(sr * 0.012);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const x = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2);
      lp += (0.6 - 0.5 * t) * (x - lp);
      d[i] = i < pre ? 0 : lp;
    }
  }
  return ir;
}

const CURVES = {};
/** tanh soft-clip curve (shared Float32Array, context independent). */
function curve(k) {
  const key = k.toFixed(2);
  if (CURVES[key]) return CURVES[key];
  const n = 1024;
  const a = new Float32Array(n);
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    a[i] = Math.tanh(k * x) / norm;
  }
  return (CURVES[key] = a);
}

const WAVES = new WeakMap();
/** 25% pulse wave (toy/chiptune lead). */
function pulseWave(c) {
  let w = WAVES.get(c);
  if (w) return w;
  const N = 40;
  const re = new Float32Array(N);
  const im = new Float32Array(N);
  const d = 0.25;
  for (let n = 1; n < N; n++) {
    re[n] = Math.sin(2 * Math.PI * n * d) / (Math.PI * n);
    im[n] = (1 - Math.cos(2 * Math.PI * n * d)) / (Math.PI * n);
  }
  w = c.createPeriodicWave(re, im);
  WAVES.set(c, w);
  return w;
}

/* ------------------------------------------------------------------------ */
/* Master chain                                                              */
/* ------------------------------------------------------------------------ */

function buildChain(c) {
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.knee.value = 12;
  comp.ratio.value = 4;
  comp.attack.value = 0.003;
  comp.release.value = 0.2;
  // master gain feeds a transparent safety clipper: linear up to 0.8, soft knee to a 0.98 ceiling.
  // The shaper input is pre-scaled by 0.5 so the curve covers ±2.0 of real signal.
  const master = c.createGain();
  master.gain.value = 0.72 * 0.5;
  const clip = c.createWaveShaper();
  clip.curve = ceilingCurve();
  clip.oversample = 'none';
  comp.connect(master);
  master.connect(clip);
  clip.connect(c.destination);

  const sfx = c.createGain();
  sfx.gain.value = sfxEnabled ? 1 : 0;
  sfx.connect(comp);

  const music = c.createGain();
  music.gain.value = musicEnabled ? MUSIC_LEVEL : 0;
  const duckG = c.createGain();
  music.connect(duckG);
  duckG.connect(comp);

  // music reverb: its own convolver into the music bus, so it follows music on/off and ducking
  const mRev = c.createGain();
  try {
    const conv = c.createConvolver();
    conv.buffer = makeIR(c, 1.3);
    const mOut = c.createGain();
    mOut.gain.value = 0.9;
    mRev.connect(conv);
    conv.connect(mOut);
    mOut.connect(music);
  } catch (e) {
    /* no music reverb */
  }

  const revIn = c.createGain();
  try {
    const conv = c.createConvolver();
    conv.buffer = makeIR(c, 1.6);
    const rOut = c.createGain();
    rOut.gain.value = 0.55;
    revIn.connect(conv);
    conv.connect(rOut);
    rOut.connect(sfx);
  } catch (e) {
    /* no reverb: sends go nowhere */
  }
  return { c, comp, master, out: clip, sfx, music, duckG, revIn, mRev };
}

let CEILING = null;
function ceilingCurve() {
  if (CEILING) return CEILING;
  const n = 4096;
  CEILING = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = 2 * ((i * 2) / (n - 1) - 1);
    const ax = Math.abs(x);
    const y = ax < 0.8 ? ax : 0.8 + 0.18 * Math.tanh((ax - 0.8) / 0.18);
    CEILING[i] = x < 0 ? -y : y;
  }
  return CEILING;
}

/* ------------------------------------------------------------------------ */
/* Voice: a tiny graph builder. Times are relative to the voice start and    */
/* scaled by 1/pitch; frequencies are scaled by pitch (playback-rate style). */
/* All nodes are disconnected once every source in the voice has ended.      */
/* ------------------------------------------------------------------------ */

class Voice {
  constructor(ch, dest, t0, p, onDone) {
    this.ch = ch;
    this.c = ch.c;
    this.t0 = t0;
    this.p = p;
    this.s = 1 / p;
    this.nyq = this.c.sampleRate * 0.45;
    this.nodes = [];
    this.n = 0;
    this.ended = 0;
    this.onDone = onDone;
    this.killed = false;
    this.cleaned = false;
    this.out = this.c.createGain();
    this.nodes.push(this.out);
    this.out.connect(dest);
    this._onEnded = () => {
      if (++this.ended >= this.n) this.cleanup();
    };
  }
  at(t) {
    return this.t0 + t * this.s;
  }
  hz(f) {
    return clamp(f * this.p, 1, this.nyq);
  }
  gain(v = 1) {
    const g = this.c.createGain();
    g.gain.value = v;
    this.nodes.push(g);
    return g;
  }
  filter(type, f, Q = 0.7) {
    const b = this.c.createBiquadFilter();
    b.type = type;
    b.frequency.value = this.hz(f);
    b.Q.value = Q;
    this.nodes.push(b);
    return b;
  }
  shaper(k) {
    const w = this.c.createWaveShaper();
    w.curve = curve(k);
    this.nodes.push(w);
    return w;
  }
  /** Stereo panner inside a voice (falls back to a plain gain where StereoPanner is missing). */
  panner(pan) {
    if (!this.c.createStereoPanner) return this.gain(1);
    const p = this.c.createStereoPanner();
    p.pan.value = clamp(pan, -1, 1);
    this.nodes.push(p);
    return p;
  }
  /** Sine LFO added to any AudioParam from rel time t for dur (rate scales with pitch). */
  lfo(param, rate, depth, t, dur, type = 'sine') {
    const l = this.c.createOscillator();
    l.type = type;
    l.frequency.value = rate * this.p;
    const lg = this.gain(depth);
    l.connect(lg);
    lg.connect(param);
    this.src(l, t, t + dur + 0.01);
  }
  /** Reverb send from this voice's output. */
  send(amount) {
    if (!this.ch.revIn || amount <= 0) return;
    const g = this.gain(amount);
    this.out.connect(g);
    g.connect(this.ch.revIn);
  }
  /** Frequency automation: start f at rel time t, then f1 over glide, or a list of [dt, f] points. */
  sweep(param, t, f, f1, glide, pts) {
    param.setValueAtTime(this.hz(f), this.at(t));
    if (pts) {
      for (let i = 0; i < pts.length; i++) param.exponentialRampToValueAtTime(this.hz(pts[i][1]), this.at(t + pts[i][0]));
    } else if (f1) {
      param.exponentialRampToValueAtTime(this.hz(f1), this.at(t + glide));
    }
  }
  /** Attack (linear) / hold / decay (exponential) gain envelope. */
  env(param, t, a, h, d, g) {
    const T = this.at(t);
    const s = this.s;
    param.setValueAtTime(0, T);
    param.linearRampToValueAtTime(g, T + a * s);
    if (h > 0) param.setValueAtTime(g, T + (a + h) * s);
    param.exponentialRampToValueAtTime(0.0001, T + (a + h + d) * s);
  }
  src(node, t0, t1, offset) {
    this.nodes.push(node);
    this.n++;
    node.onended = this._onEnded;
    if (offset != null) node.start(this.at(t0), offset);
    else node.start(this.at(t0));
    node.stop(this.at(t1));
  }
  /**
   * Oscillator with envelope.
   * o: { type|wave, f, f1, glide, pts, t, a, h, d, g, out, det, vib:{r,d,d1,t1,delay} }
   */
  tone(o) {
    const t = o.t || 0;
    const a = o.a != null ? o.a : 0.003;
    const h = o.h || 0;
    const d = o.d != null ? o.d : 0.2;
    const dur = a + h + d;
    const osc = this.c.createOscillator();
    if (o.wave) osc.setPeriodicWave(o.wave);
    else osc.type = o.type || 'sine';
    this.sweep(osc.frequency, t, o.f, o.f1, o.glide != null ? o.glide : dur, o.pts);
    if (o.det) osc.detune.value = o.det;
    const g = this.gain(0);
    this.env(g.gain, t, a, h, d, Math.max(0.0002, o.g != null ? o.g : 0.5));
    osc.connect(g);
    g.connect(o.out || this.out);
    if (o.vib) this.vib(osc.frequency, t, dur, o.vib);
    this.src(osc, t, t + dur + 0.01);
    return osc;
  }
  /** Sine LFO (Hz depth) into a frequency param. */
  vib(param, t, dur, vb) {
    const l = this.c.createOscillator();
    l.frequency.value = vb.r * this.p;
    const lg = this.gain(0);
    const T = this.at(t);
    const d0 = (vb.d || 0) * this.p;
    if (vb.delay) {
      lg.gain.setValueAtTime(0, T);
      lg.gain.linearRampToValueAtTime(d0, this.at(t + vb.delay));
    } else {
      lg.gain.setValueAtTime(d0, T);
    }
    if (vb.d1 != null) lg.gain.linearRampToValueAtTime(vb.d1 * this.p, this.at(t + (vb.t1 != null ? vb.t1 : dur)));
    l.connect(lg);
    lg.connect(param);
    this.src(l, t, t + dur + 0.01);
  }
  /**
   * Noise burst through an optional filter.
   * o: { k:'w'|'p'|'b'|'c', t, a, h, d, g, ft, f, f1, glide, pts, Q, rate, out }
   */
  noise(o) {
    const t = o.t || 0;
    const a = o.a != null ? o.a : 0.002;
    const h = o.h || 0;
    const d = o.d != null ? o.d : 0.1;
    const dur = a + h + d;
    const B = buffers(this.c);
    const s = this.c.createBufferSource();
    s.buffer = B[o.k || 'w'];
    s.loop = true;
    s.playbackRate.value = (o.rate || 1) * this.p;
    let node = s;
    if (o.ft) {
      const f = this.c.createBiquadFilter();
      f.type = o.ft;
      f.Q.value = o.Q != null ? o.Q : 0.7;
      this.sweep(f.frequency, t, o.f, o.f1, o.glide != null ? o.glide : dur, o.pts);
      this.nodes.push(f);
      node.connect(f);
      node = f;
    }
    const g = this.gain(0);
    this.env(g.gain, t, a, h, d, Math.max(0.0002, o.g != null ? o.g : 0.5));
    node.connect(g);
    g.connect(o.out || this.out);
    this.src(s, t, t + dur + 0.01, Math.random() * (B.dur - 0.05));
    return g;
  }
  /** Fast fade + stop (voice stealing). */
  kill() {
    if (this.killed) return;
    this.killed = true;
    const t = this.c.currentTime;
    quiet(() => {
      const g = this.out.gain;
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(0, t + 0.025);
    });
    for (let i = 0; i < this.nodes.length; i++) {
      const nd = this.nodes[i];
      if (nd.stop) quiet(() => nd.stop(t + 0.04));
    }
  }
  cleanup() {
    if (this.cleaned) return;
    this.cleaned = true;
    for (let i = 0; i < this.nodes.length; i++) {
      const nd = this.nodes[i];
      quiet(() => nd.disconnect());
      nd.onended = null;
    }
    this.nodes.length = 0;
    if (this.onDone) this.onDone(this);
  }
}

/* ------------------------------------------------------------------------ */
/* Reusable synth fragments                                                  */
/* ------------------------------------------------------------------------ */

/** Bubbly pop: sine sweeping upward. */
function pop(v, t, f, g, up = 2.1) {
  v.tone({ t, f, f1: f * up, glide: 0.045, a: 0.002, d: 0.09, g });
  v.tone({ t, type: 'triangle', f: f * 2, f1: f * up * 2, glide: 0.04, a: 0.001, d: 0.04, g: g * 0.18 });
}

/** Inharmonic bell. */
function bell(v, t, f, g, dec = 1) {
  const P = [
    [1, 1, 1],
    [2, 0.45, 0.6],
    [2.76, 0.3, 0.42],
    [5.4, 0.14, 0.2],
    [8.93, 0.05, 0.1],
  ];
  for (let i = 0; i < P.length; i++) {
    const [r, a, d] = P[i];
    if (f * r * v.p > 12500) continue;
    v.tone({ t, f: f * r, a: 0.0015, d: d * dec, g: g * a });
  }
}

/** Marimba-ish mallet note. */
function mallet(v, t, f, g, d = 0.4) {
  v.tone({ t, f, a: 0.002, d, g });
  v.tone({ t, f: f * 4, a: 0.001, d: 0.06, g: g * 0.2 });
  v.tone({ t, type: 'triangle', f: f * 2, a: 0.002, d: d * 0.3, g: g * 0.12 });
}

/** Hollow wooden knock. */
function knock(v, t, f, g, d = 0.1) {
  v.tone({ t, f: f * 1.08, f1: f, glide: 0.02, a: 0.0008, d, g });
  v.tone({ t, f: f * 2.62, a: 0.0006, d: d * 0.45, g: g * 0.35 });
  v.noise({ t, k: 'w', a: 0.0005, d: 0.018, g: g * 0.6, ft: 'bandpass', f: f * 3, Q: 1.8 });
}

/** Tiny bird tweet. */
function tweet(v, t, f, g, d = 0.07) {
  v.tone({ t, f, pts: [[d * 0.4, f * 1.3], [d, f * 1.1]], a: 0.004, h: d * 0.45, d: d * 0.6, g });
}

/**
 * Bird / cartoon voice: a buzzy source through formant band-passes.
 * o: { t, type, pts:[[t,f]...], a, h, d, g, vib, drive, am:{r,depth}, form:[{f,pts,Q,g}], body:[lpHz, gain] }
 */
function bird(v, o) {
  const t = o.t || 0;
  const mix = v.gain(1);
  mix.connect(v.out);
  const pre = v.gain(1);
  for (let i = 0; i < o.form.length; i++) {
    const F = o.form[i];
    const bp = v.filter('bandpass', F.f, F.Q);
    if (F.pts) v.sweep(bp.frequency, t, F.f, null, 0, F.pts);
    const fg = v.gain(F.g);
    pre.connect(bp);
    bp.connect(fg);
    fg.connect(mix);
  }
  if (o.body) {
    const lp = v.filter('lowpass', o.body[0], 1);
    const lg = v.gain(o.body[1]);
    pre.connect(lp);
    lp.connect(lg);
    lg.connect(mix);
  }
  let into = pre;
  if (o.drive) {
    const sh = v.shaper(o.drive);
    sh.connect(into);
    into = sh;
  }
  const dur = o.a + (o.h || 0) + o.d;
  if (o.am) {
    const amg = v.gain(1 - o.am.depth);
    const l = v.c.createOscillator();
    l.frequency.value = o.am.r * v.p;
    const lg = v.gain(o.am.depth);
    l.connect(lg);
    lg.connect(amg.gain);
    amg.connect(into);
    into = amg;
    v.src(l, t, t + dur + 0.01);
  }
  const P = o.pts;
  v.tone({
    t,
    type: o.type || 'sawtooth',
    f: P[0][1],
    pts: P.slice(1),
    a: o.a,
    h: o.h,
    d: o.d,
    g: o.g,
    vib: o.vib,
    out: into,
  });
}

/** Cartoon explosion. S = size 0..1, g = level. */
function boom(v, t, S, g = 1) {
  // transient click (reads on any speaker)
  v.noise({ t, k: 'w', a: 0.0008, d: 0.025, g: 0.5 * g, ft: 'highpass', f: 1200 });
  // sub thump (felt on headphones)
  v.tone({ t, f: 110 - 25 * S, f1: 34, glide: 0.25 + 0.4 * S, a: 0.003, h: 0.03 * S, d: 0.3 + 0.7 * S, g: 0.8 * g });
  // driven mid punch: harmonics of the thump so phone speakers hear the "boom"
  const sh = v.shaper(3.5);
  const lp = v.filter('lowpass', 2400, 0.5);
  const sg = v.gain(0.45 * g);
  sh.connect(lp);
  lp.connect(sg);
  sg.connect(v.out);
  v.tone({ t, type: 'triangle', f: 270 - 50 * S, f1: 68, glide: 0.18 + 0.25 * S, a: 0.002, h: 0.02, d: 0.2 + 0.35 * S, g: 1, out: sh });
  // noise blast sweeping down
  v.noise({ t, k: 'w', a: 0.002, h: 0.02 * S, d: 0.3 + 0.9 * S, g: 0.55 * g, ft: 'lowpass', f: 6500, f1: 170, glide: 0.25 + 0.8 * S, Q: 0.5 });
  // rumble
  v.noise({ t, k: 'b', a: 0.004, h: 0.08 * S, d: 0.35 + 1.0 * S, g: 0.65 * g, ft: 'lowpass', f: 650 + 350 * S });
  // crackle tail
  v.noise({ t: t + 0.04, k: 'c', a: 0.03, h: 0.1 * S, d: 0.3 + 0.9 * S, g: 0.55 * g, ft: 'bandpass', f: 1700, Q: 0.6, rate: 0.9 });
  if (S > 0.6) v.noise({ t: t + 0.1, k: 'c', a: 0.05, h: 0.15, d: 0.9 * S, g: 0.4 * g, ft: 'lowpass', f: 900, rate: 0.5 });
}

/* ------------------------------------------------------------------------ */
/* Sound effect library                                                      */
/*   g: base gain, pr: priority (higher survives voice stealing),            */
/*   j: random pitch jitter (±), max: simultaneous voices of this name,      */
/*   duck: [amount, seconds] music duck                                       */
/* ------------------------------------------------------------------------ */

const SFX = Object.create(null);
function def(name, g, pr, j, max, fn, extra) {
  SFX[name] = Object.assign({ g, pr, j, max, fn }, extra || {});
}

/* ---- UI ---- */
def('tap', 1.3, 3, 0.015, 4, (v) => {
  v.tone({ f: 480, f1: 1180, glide: 0.05, a: 0.002, d: 0.085, g: 0.5 });
  v.tone({ type: 'triangle', f: 960, f1: 2200, glide: 0.04, a: 0.001, d: 0.04, g: 0.1 });
  v.noise({ k: 'w', a: 0.0005, d: 0.01, g: 0.08, ft: 'highpass', f: 3500 });
});
def('back', 1.2, 3, 0.015, 4, (v) => {
  v.tone({ f: 560, f1: 240, glide: 0.08, a: 0.002, d: 0.11, g: 0.5 });
  v.tone({ type: 'triangle', f: 280, f1: 170, glide: 0.07, a: 0.002, d: 0.08, g: 0.2 });
  v.noise({ k: 'w', a: 0.0005, d: 0.012, g: 0.07, ft: 'bandpass', f: 1800, Q: 1 });
});
def('select', 0.6, 3, 0.02, 4, (v) => {
  v.noise({ k: 'w', a: 0.0005, d: 0.016, g: 0.3, ft: 'bandpass', f: 3600, Q: 3 });
  v.tone({ type: 'triangle', f: 1900, a: 0.0008, d: 0.025, g: 0.12 });
  v.tone({ t: 0.03, f: 1900, pts: [[0.035, 3300], [0.075, 2500], [0.11, 2900]], a: 0.006, h: 0.05, d: 0.06, g: 0.28, vib: { r: 38, d: 90 } });
  v.tone({ t: 0.15, f: 2500, pts: [[0.03, 3700], [0.07, 3100]], a: 0.004, h: 0.02, d: 0.05, g: 0.2 });
});
def('start', 0.9, 3, 0, 2, (v) => {
  v.noise({ k: 'p', a: 0.28, d: 0.1, g: 0.4, ft: 'bandpass', f: 350, f1: 3600, glide: 0.36, Q: 1.3 });
  v.tone({ type: 'triangle', f: 220, f1: 880, glide: 0.34, a: 0.25, d: 0.08, g: 0.08 });
  bell(v, 0.34, 1046.5, 0.3, 1.3);
  bell(v, 0.34, 1568, 0.12, 0.9);
  v.noise({ t: 0.34, k: 'w', a: 0.002, d: 0.3, g: 0.05, ft: 'highpass', f: 7000 });
  v.send(0.35);
});
def('turn', 0.75, 3, 0, 2, (v) => {
  mallet(v, 0, 784, 0.34, 0.4);
  mallet(v, 0.13, 1046.5, 0.34, 0.55);
  v.send(0.18);
});
def('tick', 1.4, 3, 0, 2, (v) => {
  v.tone({ f: 1250, f1: 1150, glide: 0.02, a: 0.0006, d: 0.045, g: 0.4 });
  v.tone({ f: 3150, a: 0.0005, d: 0.018, g: 0.1 });
  v.tone({ type: 'triangle', f: 620, a: 0.0006, d: 0.03, g: 0.12 });
  v.noise({ k: 'w', a: 0.0004, d: 0.01, g: 0.22, ft: 'bandpass', f: 2600, Q: 3 });
});
def('deny', 0.8, 3, 0, 2, (v) => {
  const lp = v.filter('lowpass', 1500, 1);
  lp.connect(v.out);
  [[0, 208], [0.1, 156]].forEach(([t, f]) => {
    v.tone({ t, type: 'square', f, f1: f * 0.95, a: 0.004, h: 0.035, d: 0.06, g: 0.16, out: lp });
    v.tone({ t, type: 'sawtooth', f: f * 1.013, f1: f * 0.96, a: 0.004, h: 0.035, d: 0.06, g: 0.1, out: lp });
  });
  v.tone({ t: 0.1, f: 330, f1: 160, glide: 0.08, a: 0.002, d: 0.12, g: 0.3 });
});

/* ---- Birds ---- */
def('launch', 2.2, 2, 0.02, 3, (v) => {
  v.noise({ k: 'w', a: 0.0004, d: 0.02, g: 0.45, ft: 'highpass', f: 1800 });
  const lp = v.filter('lowpass', 2600, 3);
  v.sweep(lp.frequency, 0, 2600, 500, 0.3);
  lp.connect(v.out);
  v.tone({ type: 'sawtooth', f: 270, f1: 105, glide: 0.28, a: 0.002, d: 0.3, g: 0.32, out: lp, vib: { r: 23, d: 45, d1: 3, t1: 0.3 } });
  v.tone({ type: 'triangle', f: 135, f1: 70, glide: 0.25, a: 0.002, d: 0.22, g: 0.25 });
  v.noise({ t: 0.015, k: 'p', a: 0.07, d: 0.32, g: 0.6, ft: 'bandpass', f: 600, pts: [[0.1, 2700], [0.35, 900]], Q: 1.2 });
});
def('squawk_red', 0.7, 2, 0.03, 3, (v) =>
  bird(v, {
    type: 'sawtooth',
    pts: [[0, 430], [0.05, 690], [0.16, 610], [0.34, 400]],
    a: 0.015, h: 0.2, d: 0.14, g: 0.6,
    vib: { r: 31, d: 28 },
    drive: 2.2,
    form: [
      { f: 850, pts: [[0.08, 1250], [0.3, 800]], Q: 5, g: 2.2 },
      { f: 1900, pts: [[0.08, 2500], [0.3, 1800]], Q: 7, g: 1.6 },
      { f: 3200, Q: 6, g: 0.6 },
    ],
    body: [700, 0.4],
  })
);
def('squawk_yellow', 0.62, 2, 0.03, 3, (v) => {
  bird(v, {
    type: 'square',
    pts: [[0, 760], [0.05, 1500], [0.11, 1850], [0.2, 1300]],
    a: 0.008, h: 0.09, d: 0.1, g: 0.45,
    vib: { r: 42, d: 45 },
    drive: 1.5,
    form: [
      { f: 1500, pts: [[0.1, 2300]], Q: 5, g: 2 },
      { f: 3000, pts: [[0.1, 3800]], Q: 6, g: 1.2 },
    ],
  });
  v.noise({ k: 'w', a: 0.01, d: 0.1, g: 0.08, ft: 'bandpass', f: 2500, f1: 7000, glide: 0.1, Q: 2 });
});
def('squawk_blue', 0.8, 2, 0.03, 3, (v) => {
  tweet(v, 0, 3000, 0.3);
  tweet(v, 0.085, 3500, 0.26);
  tweet(v, 0.17, 3200, 0.3, 0.09);
});
def('squawk_black', 0.85, 2, 0.03, 3, (v) =>
  bird(v, {
    type: 'sawtooth',
    pts: [[0, 125], [0.08, 175], [0.3, 150], [0.5, 105]],
    a: 0.03, h: 0.3, d: 0.18, g: 0.7,
    vib: { r: 7, d: 6 },
    drive: 3,
    am: { r: 29, depth: 0.55 },
    form: [
      { f: 520, pts: [[0.15, 700], [0.5, 480]], Q: 4, g: 2.2 },
      { f: 1100, pts: [[0.15, 1350], [0.5, 1000]], Q: 6, g: 1.5 },
      { f: 2400, Q: 5, g: 0.5 },
    ],
    body: [400, 0.8],
  })
);
def('squawk_white', 0.36, 2, 0.03, 3, (v) => {
  v.tone({ type: 'triangle', f: 620, f1: 330, glide: 0.03, a: 0.001, d: 0.04, g: 0.35 });
  v.noise({ k: 'w', a: 0.0005, d: 0.012, g: 0.15, ft: 'bandpass', f: 1500, Q: 2 });
  bird(v, {
    t: 0.055,
    type: 'square',
    pts: [[0, 950], [0.04, 1550], [0.13, 1350], [0.22, 880]],
    a: 0.008, h: 0.12, d: 0.1, g: 0.42,
    vib: { r: 21, d: 55 },
    drive: 1.3,
    form: [
      { f: 1300, pts: [[0.1, 1700]], Q: 6, g: 2 },
      { f: 2700, pts: [[0.1, 3200]], Q: 9, g: 1.4 },
    ],
  });
});
def('ability', 0.85, 2, 0, 3, (v) => {
  const lp = v.filter('lowpass', 4000, 1);
  lp.connect(v.out);
  v.tone({ type: 'square', f: 330, f1: 1980, glide: 0.2, a: 0.01, h: 0.1, d: 0.1, g: 0.1, out: lp });
  v.tone({ type: 'triangle', f: 660, f1: 3960, glide: 0.2, a: 0.01, h: 0.08, d: 0.1, g: 0.1 });
  v.tone({ t: 0.19, f: 2637, a: 0.003, d: 0.5, g: 0.2, vib: { r: 13, d: 35 } });
  v.tone({ t: 0.19, f: 3951, a: 0.003, d: 0.35, g: 0.09, vib: { r: 16, d: 50 } });
  v.noise({ t: 0.17, k: 'w', a: 0.02, d: 0.35, g: 0.06, ft: 'highpass', f: 7000 });
  v.send(0.25);
});
def('dash', 1.35, 2, 0.02, 3, (v) => {
  v.noise({ k: 'p', a: 0.05, h: 0.1, d: 0.3, g: 0.6, ft: 'bandpass', f: 450, f1: 3800, glide: 0.35, Q: 1.5 });
  const lp = v.filter('lowpass', 1600, 2);
  lp.connect(v.out);
  v.tone({ type: 'sawtooth', f: 170, f1: 880, glide: 0.32, a: 0.03, h: 0.1, d: 0.25, g: 0.14, out: lp });
  v.noise({ k: 'w', a: 0.01, d: 0.12, g: 0.12, ft: 'highpass', f: 4500 });
});
def('split', 1.0, 2, 0.02, 3, (v) => {
  [[0, 620], [0.065, 780], [0.13, 940]].forEach(([t, f]) => {
    pop(v, t, f, 0.38);
    v.noise({ t, k: 'w', a: 0.0005, d: 0.01, g: 0.08, ft: 'highpass', f: 3000 });
  });
  [[0.05, 3520], [0.1, 4186], [0.16, 5274], [0.21, 4699]].forEach(([t, f]) => v.tone({ t, f, a: 0.001, d: 0.12, g: 0.06 }));
  v.send(0.2);
});
def('egg_drop', 0.6, 2, 0, 2, (v) => {
  v.tone({ f: 2100, f1: 620, glide: 0.58, a: 0.02, h: 0.46, d: 0.12, g: 0.26, vib: { r: 7, d: 38 } });
  v.tone({ type: 'triangle', f: 4200, f1: 1240, glide: 0.58, a: 0.02, h: 0.4, d: 0.12, g: 0.025 });
});
def('fuse', 1.0, 2, 0, 2, (v) => {
  v.noise({ k: 'w', a: 0.015, h: 0.45, d: 0.14, g: 0.16, ft: 'bandpass', f: 5200, Q: 0.9 });
  v.noise({ k: 'c', a: 0.01, h: 0.45, d: 0.14, g: 0.6, ft: 'highpass', f: 2200, rate: 1.4 });
  v.noise({ k: 'w', a: 0.01, h: 0.4, d: 0.2, g: 0.05, ft: 'bandpass', f: 2000, Q: 2.5 });
});

/* ---- Impacts ---- */
def('hit_wood', 1.45, 1, 0.04, 5, (v) => {
  knock(v, 0, 420, 0.55, 0.11);
  v.tone({ type: 'triangle', f: 210, f1: 170, glide: 0.06, a: 0.001, d: 0.08, g: 0.2 });
});
def('hit_stone', 2.2, 1, 0.04, 5, (v) => {
  v.noise({ k: 'w', a: 0.0004, d: 0.03, g: 0.5, ft: 'bandpass', f: 2600, Q: 1.2 });
  v.tone({ f: 1780, a: 0.0004, d: 0.035, g: 0.16 });
  v.tone({ f: 2950, a: 0.0004, d: 0.022, g: 0.1 });
  v.tone({ f: 200, f1: 120, glide: 0.05, a: 0.001, d: 0.06, g: 0.32 });
  v.tone({ type: 'triangle', f: 400, f1: 260, glide: 0.04, a: 0.001, d: 0.04, g: 0.14 });
});
def('hit_ice', 1.5, 1, 0.04, 5, (v) => {
  v.noise({ k: 'w', a: 0.0004, d: 0.008, g: 0.18, ft: 'highpass', f: 4500 });
  const b = rnd(0.97, 1.03);
  [[2637, 0.24, 0.25], [3960, 0.13, 0.18], [5580, 0.09, 0.12], [7040, 0.05, 0.08]].forEach(([f, g, d]) =>
    v.tone({ f: f * b, a: 0.0006, d, g })
  );
  v.send(0.1);
});
def('break_wood', 1.7, 1, 0.04, 4, (v) => {
  v.noise({ k: 'w', a: 0.0005, d: 0.035, g: 0.5, ft: 'bandpass', f: 1900, Q: 0.8 });
  [[0, 330, 0.45], [0.035, 470, 0.32], [0.08, 262, 0.28], [0.13, 560, 0.18]].forEach(([t, f, g]) =>
    knock(v, t, f * rnd(0.95, 1.05), g, 0.09)
  );
  v.noise({ t: 0.01, k: 'c', a: 0.004, h: 0.07, d: 0.3, g: 0.9, ft: 'bandpass', f: 2300, Q: 1.1, rate: 1.1 });
  v.tone({ f: 140, f1: 70, glide: 0.1, a: 0.002, d: 0.12, g: 0.3 });
});
def('break_stone', 1.6, 1, 0.04, 4, (v) => {
  v.noise({ k: 'w', a: 0.0005, d: 0.05, g: 0.45, ft: 'bandpass', f: 1600, Q: 0.9 });
  v.tone({ f: 170, f1: 70, glide: 0.12, a: 0.002, d: 0.18, g: 0.45 });
  v.tone({ type: 'triangle', f: 340, f1: 150, glide: 0.1, a: 0.002, d: 0.1, g: 0.18 });
  v.noise({ t: 0.015, k: 'c', a: 0.01, h: 0.14, d: 0.45, g: 1.1, ft: 'bandpass', f: 950, f1: 520, glide: 0.6, Q: 3, rate: 0.75 });
  v.noise({ t: 0.03, k: 'c', a: 0.01, h: 0.1, d: 0.35, g: 0.6, ft: 'bandpass', f: 2300, Q: 2, rate: 0.6 });
  v.noise({ k: 'b', a: 0.01, h: 0.1, d: 0.4, g: 0.35, ft: 'lowpass', f: 700 });
});
def('break_ice', 2.5, 1, 0.04, 4, (v) => {
  v.noise({ k: 'w', a: 0.0008, d: 0.12, g: 0.4, ft: 'highpass', f: 2600 });
  v.noise({ k: 'w', a: 0.0008, d: 0.05, g: 0.25, ft: 'bandpass', f: 1300, Q: 1 });
  const bank = v.gain(1);
  [3300, 4500, 6100, 7700].forEach((f) => {
    const bp = v.filter('bandpass', f, 22);
    bank.connect(bp);
    bp.connect(v.out);
  });
  v.noise({ t: 0.008, k: 'c', a: 0.004, h: 0.08, d: 0.65, g: 3.5, out: bank, rate: 0.9 });
  for (let i = 0; i < 6; i++) {
    v.tone({ t: 0.03 + i * 0.07 + rnd(0, 0.04), f: rnd(2800, 6800), a: 0.0008, d: rnd(0.08, 0.16), g: 0.07 * (1 - i * 0.1) });
  }
  v.send(0.2);
});
def('thud', 1.2, 1, 0.04, 5, (v) => {
  v.tone({ f: 125, f1: 55, glide: 0.1, a: 0.003, d: 0.15, g: 0.5 });
  v.tone({ type: 'triangle', f: 260, f1: 120, glide: 0.06, a: 0.002, d: 0.08, g: 0.24 });
  v.noise({ k: 'b', a: 0.003, d: 0.14, g: 0.45, ft: 'lowpass', f: 550 });
  v.noise({ k: 'p', a: 0.002, d: 0.07, g: 0.32, ft: 'bandpass', f: 800, Q: 1 });
  v.tone({ f: 340, f1: 190, glide: 0.04, a: 0.001, d: 0.05, g: 0.14 });
});
def('bounce', 1.05, 1, 0.04, 4, (v) => {
  v.tone({ type: 'triangle', f: 250, pts: [[0.03, 560], [0.26, 430]], a: 0.003, h: 0.03, d: 0.23, g: 0.34, vib: { r: 13, d: 55, d1: 4, t1: 0.26 } });
  v.tone({ f: 500, pts: [[0.03, 1120], [0.2, 860]], a: 0.003, d: 0.12, g: 0.07 });
});

/* ---- Explosions ---- */
def('explode_small', 1.2, 3, 0.04, 4, (v) => {
  boom(v, 0, 0.35, 0.85);
  v.send(0.15);
});
def(
  'explode_big',
  1.3, 3, 0.04, 3,
  (v) => {
    boom(v, 0, 1, 1);
    v.send(0.45);
  },
  { duck: [0.5, 1.0] }
);
def(
  'tnt',
  1.15, 3, 0.04, 3,
  (v) => {
    v.noise({ k: 'w', a: 0.0004, d: 0.05, g: 0.6, ft: 'bandpass', f: 2100, Q: 0.9 });
    knock(v, 0, 520, 0.45, 0.08);
    knock(v, 0.03, 380, 0.3, 0.1);
    v.noise({ t: 0.01, k: 'c', a: 0.004, h: 0.1, d: 0.5, g: 0.8, ft: 'bandpass', f: 2600, Q: 1, rate: 1.2 });
    boom(v, 0.012, 0.85, 0.95);
    v.send(0.4);
  },
  { duck: [0.5, 0.9] }
);

/* ---- Captain ---- */
def('hurt', 0.45, 2, 0.03, 3, (v) => {
  bird(v, {
    type: 'sawtooth',
    pts: [[0, 520], [0.035, 610], [0.2, 400]],
    a: 0.012, h: 0.1, d: 0.1, g: 0.6,
    vib: { r: 11, d: 14 },
    drive: 1.2,
    form: [
      { f: 600, pts: [[0.2, 450]], Q: 4, g: 2.2 },
      { f: 1100, pts: [[0.2, 850]], Q: 5, g: 1.3 },
      { f: 2600, Q: 5, g: 0.35 },
    ],
    body: [800, 0.5],
  });
  v.noise({ t: 0.16, k: 'w', a: 0.015, d: 0.07, g: 0.05, ft: 'bandpass', f: 2800, Q: 1.2 });
});
def('ko', 0.85, 3, 0, 2, (v) => {
  v.tone({ f: 1500, pts: [[0.08, 1700], [0.72, 320]], a: 0.02, h: 0.62, d: 0.1, g: 0.25, vib: { r: 6.5, d: 40 } });
  v.tone({ type: 'triangle', f: 3000, pts: [[0.08, 3400], [0.72, 640]], a: 0.02, h: 0.62, d: 0.1, g: 0.02 });
  knock(v, 0.78, 300, 0.55, 0.15);
  v.tone({ t: 0.78, f: 330, f1: 165, glide: 0.1, a: 0.001, d: 0.16, g: 0.35 });
  tweet(v, 0.98, 3200, 0.08);
  tweet(v, 1.1, 3700, 0.07);
  tweet(v, 1.22, 3400, 0.08);
});
def('splash', 1.6, 2, 0.03, 3, (v) => {
  v.tone({ f: 440, f1: 150, glide: 0.07, a: 0.002, d: 0.09, g: 0.32 });
  v.noise({ k: 'w', a: 0.004, h: 0.04, d: 0.45, g: 0.5, ft: 'bandpass', f: 2400, f1: 850, glide: 0.45, Q: 0.8 });
  v.noise({ t: 0.015, k: 'w', a: 0.02, d: 0.35, g: 0.14, ft: 'highpass', f: 5000 });
  v.noise({ k: 'b', a: 0.005, d: 0.25, g: 0.25, ft: 'lowpass', f: 600 });
  for (let i = 0; i < 6; i++) {
    const t = 0.12 + i * 0.075 + rnd(0, 0.04);
    const f = rnd(450, 950);
    v.tone({ t, f, f1: f * 2.3, glide: 0.035, a: 0.002, d: 0.05, g: 0.11 * (1 - i * 0.1) });
  }
});
def('move', 0.6, 0, 0.06, 2, (v) => {
  v.noise({ k: 'b', a: 0.02, h: 0.1, d: 0.1, g: 0.4, ft: 'lowpass', f: 420 });
  v.noise({ k: 'p', a: 0.02, h: 0.06, d: 0.1, g: 0.12, ft: 'bandpass', f: 600, Q: 1.5 });
  const bp = v.filter('bandpass', rnd(1000, 1500), 7);
  bp.connect(v.out);
  v.tone({ type: 'sawtooth', f: rnd(28, 40), f1: rnd(30, 44), a: 0.03, h: 0.06, d: 0.07, g: 0.5, out: bp });
  v.noise({ k: 'w', a: 0.0005, d: 0.01, g: 0.06, ft: 'bandpass', f: 2500, Q: 2 });
  v.noise({ t: 0.12, k: 'w', a: 0.0005, d: 0.01, g: 0.05, ft: 'bandpass', f: 2300, Q: 2 });
});
def('land', 1.35, 2, 0.04, 3, (v) => {
  v.tone({ f: 150, f1: 58, glide: 0.1, a: 0.002, d: 0.2, g: 0.55 });
  v.tone({ type: 'triangle', f: 300, f1: 130, glide: 0.07, a: 0.002, d: 0.1, g: 0.22 });
  knock(v, 0.004, 360, 0.35, 0.09);
  v.noise({ k: 'b', a: 0.003, d: 0.12, g: 0.35, ft: 'lowpass', f: 700 });
  v.noise({ t: 0.02, k: 'c', a: 0.003, d: 0.14, g: 0.5, ft: 'bandpass', f: 2600, Q: 1.5 });
});

/* ---- Results ---- */
def('win', 1.15, 3, 0, 1, (v) => {
  const lp = v.filter('lowpass', 3000, 1);
  lp.connect(v.out);
  [[0, 523.25], [0.085, 659.25], [0.17, 783.99], [0.255, 1046.5]].forEach(([t, f]) => {
    v.tone({ t, type: 'square', f, a: 0.003, d: 0.14, g: 0.1, out: lp });
    mallet(v, t, f, 0.18, 0.25);
  });
  const lp2 = v.filter('lowpass', 600, 1);
  v.sweep(lp2.frequency, 0.36, 600, null, 0, [[0.06, 3000], [0.9, 1400]]);
  lp2.connect(v.out);
  [523.25, 659.25, 783.99, 1046.5].forEach((f) =>
    v.tone({ t: 0.36, type: 'sawtooth', f, a: 0.03, h: 0.55, d: 0.5, g: 0.07, out: lp2, vib: { r: 5.5, d: f * 0.008, delay: 0.25 } })
  );
  [[0.36, 2093], [0.43, 2637], [0.5, 3136], [0.57, 4186]].forEach(([t, f]) => v.tone({ t, f, a: 0.001, d: 0.35, g: 0.07 }));
  v.noise({ t: 0.36, k: 'w', a: 0.005, d: 0.8, g: 0.05, ft: 'highpass', f: 6000 });
  v.send(0.25);
});
def('lose', 0.9, 3, 0, 1, (v) => {
  const notes = [[0, 293.66, 0.26], [0.3, 277.18, 0.26], [0.6, 261.63, 0.26], [0.9, 246.94, 0.75]];
  notes.forEach(([t, f, len], i) => {
    const last = i === 3;
    const lp = v.filter('lowpass', 350, 6);
    v.sweep(lp.frequency, t, 350, null, 0, last ? [[0.07, 1500], [0.3, 700], [0.45, 1300], [0.8, 380]] : [[0.07, 1500], [len, 450]]);
    lp.connect(v.out);
    v.tone({
      t, type: 'sawtooth', f,
      pts: last ? [[0.12, f], [len, f * 0.93]] : null,
      a: 0.03, h: len - 0.1, d: 0.12, g: 0.24, out: lp,
      vib: last ? { r: 6, d: 0, d1: f * 0.035, t1: len } : null,
    });
    v.tone({ t, type: 'triangle', f: f * 2, a: 0.03, h: len - 0.12, d: 0.1, g: 0.03 });
  });
});
def('star', 1.1, 3, 0, 4, (v) => {
  bell(v, 0, 1318.5, 0.28, 0.9);
  [[0.03, 3951], [0.06, 5274], [0.1, 4699], [0.14, 6272]].forEach(([t, f]) => v.tone({ t, f, a: 0.001, d: 0.12, g: 0.06 }));
  v.noise({ k: 'w', a: 0.004, d: 0.3, g: 0.05, ft: 'highpass', f: 8000 });
  v.send(0.3);
});
def('wind', 1.3, 2, 0.03, 2, (v) => {
  v.noise({ k: 'p', a: 0.35, h: 0.2, d: 0.55, g: 0.45, ft: 'bandpass', f: 420, pts: [[0.4, 1100], [1.1, 560]], Q: 1.1 });
  v.noise({ k: 'w', a: 0.4, h: 0.1, d: 0.5, g: 0.05, ft: 'bandpass', f: 1700, pts: [[0.5, 2500], [1.1, 1400]], Q: 10 });
  v.noise({ k: 'b', a: 0.3, h: 0.2, d: 0.5, g: 0.12, ft: 'lowpass', f: 500 });
});

/* ---- Squirrels & nuts theme ---- */
def('chitter', 1.3, 2, 0.03, 3, (v) => {
  // 4-6 rapid squeaky chirps with tongue clicks and a little rasp; last one flicks up
  const n = 4 + Math.floor(Math.random() * 3);
  let t = 0;
  for (let i = 0; i < n; i++) {
    const f = rnd(2300, 2800) * (i === n - 1 ? 1.12 : 1);
    const acc = i === 0 ? 1 : rnd(0.6, 0.9);
    v.tone({ t, type: 'triangle', f: f * 0.8, pts: [[0.012, f * 1.25], [0.04, f * 0.9]], a: 0.003, h: 0.012, d: 0.03, g: 0.3 * acc });
    v.tone({ t, f: f * 1.6, pts: [[0.012, f * 2], [0.04, f * 1.5]], a: 0.002, d: 0.025, g: 0.06 * acc });
    v.noise({ t, k: 'w', a: 0.0005, d: 0.008, g: 0.22 * acc, ft: 'bandpass', f: 4200, Q: 2.5 });
    v.noise({ t, k: 'w', a: 0.002, d: 0.02, g: 0.08 * acc, ft: 'bandpass', f: 1500, Q: 3 });
    t += rnd(0.048, 0.068);
  }
});
def('squeak_hurt', 0.3, 2, 0.03, 3, (v) => {
  // "eek!": soft triangle squeal, energy kept around 1.3 kHz so it's cute rather than shrill
  v.noise({ k: 'w', a: 0.004, d: 0.03, g: 0.08, ft: 'bandpass', f: 3000, Q: 1.5 });
  bird(v, {
    type: 'triangle',
    pts: [[0, 900], [0.035, 1380], [0.16, 1300], [0.29, 980]],
    a: 0.012, h: 0.14, d: 0.13, g: 0.7,
    vib: { r: 13, d: 30 },
    drive: 1.6,
    form: [
      { f: 1300, pts: [[0.16, 1250], [0.29, 1000]], Q: 3, g: 1.6 },
      { f: 2700, pts: [[0.16, 2600], [0.29, 2100]], Q: 6, g: 0.7 },
    ],
    body: [1100, 0.4],
  });
});
def('squeak_ko', 0.25, 3, 0, 2, (v) => {
  // long falling "eeeek..." with a growing dizzy wobble, then a soft bonk
  bird(v, {
    type: 'triangle',
    pts: [[0, 1150], [0.07, 1500], [0.25, 1250], [0.68, 520]],
    a: 0.015, h: 0.5, d: 0.18, g: 0.7,
    vib: { r: 9, d: 20, d1: 70, t1: 0.68 },
    drive: 1.6,
    form: [
      { f: 1400, pts: [[0.25, 1300], [0.68, 700]], Q: 2.5, g: 1.6 },
      { f: 2800, pts: [[0.68, 1600]], Q: 5, g: 0.6 },
    ],
    body: [1000, 0.45],
  });
  knock(v, 0.72, 280, 0.35, 0.14);
  v.tone({ t: 0.72, f: 300, f1: 160, glide: 0.1, a: 0.002, d: 0.16, g: 0.3 });
});
def('nut_hit', 2.0, 1, 0.04, 5, (v) => {
  // small hollow "tock" (higher and drier than hit_wood); size via opts.pitch
  v.tone({ f: 900, f1: 780, glide: 0.015, a: 0.0006, d: 0.07, g: 0.45 });
  v.tone({ f: 2150, a: 0.0005, d: 0.022, g: 0.14 });
  v.tone({ type: 'triangle', f: 430, f1: 380, glide: 0.03, a: 0.0008, d: 0.05, g: 0.16 });
  v.noise({ k: 'w', a: 0.0004, d: 0.012, g: 0.3, ft: 'bandpass', f: 2600, Q: 2 });
  v.noise({ k: 'p', a: 0.0005, d: 0.05, g: 0.12, ft: 'bandpass', f: 1000, Q: 8 });
});
def('crack', 2.2, 2, 0.04, 3, (v) => {
  // crisp double snap + shell ping, then a fine crumbly tail
  v.noise({ k: 'w', a: 0.0003, d: 0.008, g: 0.6, ft: 'highpass', f: 1500 });
  v.noise({ t: 0.018, k: 'w', a: 0.0003, d: 0.006, g: 0.3, ft: 'highpass', f: 2000 });
  v.noise({ k: 'w', a: 0.0004, d: 0.025, g: 0.35, ft: 'bandpass', f: 3200, Q: 1.4 });
  v.tone({ f: 1850, f1: 1500, glide: 0.02, a: 0.0004, d: 0.025, g: 0.14 });
  v.tone({ type: 'triangle', f: 620, f1: 400, glide: 0.03, a: 0.0005, d: 0.035, g: 0.14 });
  v.noise({ t: 0.012, k: 'c', a: 0.003, h: 0.03, d: 0.16, g: 1.4, ft: 'bandpass', f: 2800, Q: 1.2, rate: 1.4 });
  v.noise({ t: 0.03, k: 'c', a: 0.005, d: 0.12, g: 0.8, ft: 'bandpass', f: 1400, Q: 1.5, rate: 0.9 });
});
def(
  'pound',
  1.0, 3, 0.02, 2,
  (v) => {
    // rising "shwip"...
    v.noise({ k: 'p', a: 0.08, d: 0.05, g: 0.4, ft: 'bandpass', f: 700, f1: 4200, glide: 0.12, Q: 1.8 });
    v.tone({ f: 380, f1: 1500, glide: 0.12, a: 0.06, d: 0.05, g: 0.06 });
    // ...then a heavy woody slam with low punch
    const T = 0.13;
    v.noise({ t: T, k: 'w', a: 0.0006, d: 0.03, g: 0.45, ft: 'bandpass', f: 1600, Q: 0.8 });
    knock(v, T, 250, 0.55, 0.16);
    v.tone({ t: T, f: 150, f1: 42, glide: 0.22, a: 0.002, h: 0.02, d: 0.38, g: 0.8 });
    const sh = v.shaper(3);
    const lp = v.filter('lowpass', 1800, 0.5);
    const sg = v.gain(0.35);
    sh.connect(lp);
    lp.connect(sg);
    sg.connect(v.out);
    v.tone({ t: T, type: 'triangle', f: 300, f1: 80, glide: 0.18, a: 0.002, d: 0.26, g: 1, out: sh });
    v.noise({ t: T, k: 'b', a: 0.003, h: 0.04, d: 0.35, g: 0.55, ft: 'lowpass', f: 650 });
    v.noise({ t: T + 0.02, k: 'c', a: 0.01, d: 0.25, g: 0.35, ft: 'bandpass', f: 1800, Q: 0.8, rate: 0.8 });
    v.send(0.15);
  },
  { duck: [0.3, 0.35] }
);
def('spikes', 2.4, 3, 0.02, 2, (v) => {
  // dense needle ticks
  v.noise({ k: 'c', a: 0.004, h: 0.08, d: 0.3, g: 1.2, ft: 'highpass', f: 3500, rate: 2.2 });
  v.noise({ t: 0.02, k: 'c', a: 0.01, h: 0.06, d: 0.28, g: 0.8, ft: 'bandpass', f: 6500, Q: 1.5, rate: 1.7 });
  // little whooshes flying out in different directions
  [[0, -0.7, 2600], [0.03, 0.6, 3400], [0.07, -0.2, 3000], [0.11, 0.85, 3900], [0.15, -0.9, 2800]].forEach(([t, pan, f]) => {
    const pn = v.panner(pan);
    pn.connect(v.out);
    v.noise({ t, k: 'w', a: 0.015, d: 0.12, g: 0.3, ft: 'bandpass', f, f1: f * 2.2, glide: 0.12, Q: 2.5, out: pn });
  });
  // tiny metallic glints
  for (let i = 0; i < 7; i++) v.tone({ t: rnd(0, 0.3), f: rnd(5500, 8500), a: 0.0005, d: rnd(0.015, 0.03), g: 0.08 });
});
def('buzz', 0.9, 2, 0.03, 2, (v) => {
  // detuned saw "bees", each drifting in pitch and across the stereo field; swells then fades (~1.6 s)
  const dur = 1.6;
  const mix = v.gain(1);
  const lp = v.filter('lowpass', 3200, 0.7);
  const pk = v.filter('peaking', 950, 1.2);
  pk.gain.value = 6;
  mix.connect(lp);
  lp.connect(pk);
  pk.connect(v.out);
  [[205, -0.6, 0.9], [219, 0.5, 1.3], [233, -0.1, 0.7], [248, 0.8, 1.1], [262, -0.9, 1.5]].forEach(([f, pan, rate]) => {
    const pn = v.panner(pan);
    pn.connect(mix);
    if (pn.pan) v.lfo(pn.pan, rate, 0.35, 0, dur);
    const a = rnd(0.35, 0.55);
    const h = rnd(0.2, 0.4);
    v.tone({ type: 'sawtooth', f: f * rnd(0.98, 1.02), a, h, d: dur - a - h, g: 0.09, out: pn, vib: { r: rnd(8, 13), d: f * 0.03 } });
  });
});
def('honey', 1.1, 2, 0.05, 3, (v) => {
  // gloopy resonant sweep + wobbly low goo, a "blop" and a sticky release tick
  v.noise({ k: 'b', a: 0.02, h: 0.08, d: 0.18, g: 1.4, ft: 'bandpass', f: 260, pts: [[0.09, 1100], [0.24, 380]], Q: 5 });
  const lp = v.filter('lowpass', 900, 3);
  lp.connect(v.out);
  v.tone({ type: 'sawtooth', f: 110, pts: [[0.1, 230], [0.26, 140]], a: 0.02, h: 0.1, d: 0.15, g: 0.18, out: lp, vib: { r: 23, d: 18 } });
  v.tone({ t: 0.17, f: 260, f1: 720, glide: 0.04, a: 0.002, d: 0.07, g: 0.3 });
  v.noise({ t: 0.26, k: 'w', a: 0.0005, d: 0.01, g: 0.12, ft: 'bandpass', f: 2200, Q: 2 });
});
def('boing', 0.8, 1, 0.03, 4, (v) => {
  // springy mushroom: soft cap thump, then a pitch-bent "boi-oi-oing" with a decaying spring wobble
  v.tone({ f: 150, f1: 80, glide: 0.06, a: 0.002, d: 0.08, g: 0.3 });
  v.noise({ k: 'b', a: 0.002, d: 0.05, g: 0.2, ft: 'lowpass', f: 700 });
  const vib = { r: 15, d: 80, d1: 5, t1: 0.34 };
  v.tone({ type: 'triangle', f: 170, pts: [[0.035, 520], [0.34, 390]], a: 0.004, h: 0.05, d: 0.3, g: 0.38, vib });
  v.tone({ f: 340, pts: [[0.035, 1040], [0.3, 780]], a: 0.003, d: 0.18, g: 0.08, vib: { r: 15, d: 160, d1: 10, t1: 0.3 } });
  const bp = v.filter('bandpass', 1500, 4);
  v.sweep(bp.frequency, 0, 1500, 800, 0.3);
  bp.connect(v.out);
  v.tone({ type: 'sawtooth', f: 170, pts: [[0.035, 520], [0.34, 390]], a: 0.004, h: 0.03, d: 0.25, g: 0.12, out: bp, vib });
});
def('rustle', 2.4, 1, 0.04, 3, (v) => {
  // crisp leaf grains in two bands + a soft swish and a few lower twiggy grains
  v.noise({ k: 'c', a: 0.06, h: 0.15, d: 0.3, g: 0.9, ft: 'bandpass', f: 3200, Q: 0.8, rate: 1.0 });
  v.noise({ t: 0.03, k: 'c', a: 0.05, h: 0.1, d: 0.3, g: 0.6, ft: 'bandpass', f: 5500, Q: 1.2, rate: 1.4 });
  v.noise({ k: 'p', a: 0.08, h: 0.12, d: 0.3, g: 0.25, ft: 'bandpass', f: 2200, pts: [[0.2, 3200], [0.5, 1800]], Q: 0.9 });
  v.noise({ t: 0.05, k: 'c', a: 0.04, d: 0.3, g: 0.4, ft: 'bandpass', f: 1600, Q: 1, rate: 0.6 });
});

/* ---- Forest obstacles ---- */
/** Low stick-slip creak: a slow sawtooth pulse train ringing resonant band-passes. */
function creak(v, t, o) {
  const mix = v.gain(1);
  mix.connect(v.out);
  const pre = v.gain(1);
  (o.bands || [[o.bp, o.Q || 7, 1]]).forEach(([f, Q, g], i) => {
    const bp = v.filter('bandpass', f, Q);
    if (i === 0 && o.bpPts) v.sweep(bp.frequency, t, f, null, 0, o.bpPts);
    const bg = v.gain(g);
    pre.connect(bp);
    bp.connect(bg);
    bg.connect(mix);
  });
  v.tone({ t, type: 'sawtooth', f: o.pts[0][1], pts: o.pts.slice(1), a: o.a, h: o.h, d: o.d, g: o.g, out: pre, vib: o.vib });
}

def('web', 0.85, 2, 0.03, 3, (v) => {
  // "thwip"
  v.noise({ k: 'p', a: 0.01, d: 0.05, g: 0.35, ft: 'bandpass', f: 600, f1: 3500, glide: 0.05, Q: 1.5 });
  v.tone({ f: 500, f1: 1400, glide: 0.05, a: 0.004, d: 0.05, g: 0.12 });
  // stretchy elastic "boing" (slower rise and softer than the mushroom boing)
  v.tone({ t: 0.03, type: 'triangle', f: 220, pts: [[0.08, 480], [0.36, 330]], a: 0.01, h: 0.06, d: 0.28, g: 0.34, vib: { r: 11, d: 50, d1: 4, t1: 0.35 } });
  v.tone({ t: 0.03, f: 440, pts: [[0.08, 960], [0.3, 660]], a: 0.01, d: 0.18, g: 0.05, vib: { r: 11, d: 100, d1: 8, t1: 0.3 } });
  // silky creak of stretched threads
  creak(v, 0.06, { pts: [[0, 45], [0.15, 60], [0.32, 30]], a: 0.04, h: 0.12, d: 0.16, g: 0.5, bands: [[2400, 9, 1], [3900, 10, 0.5]] });
  // sticky squelch
  v.noise({ t: 0.02, k: 'b', a: 0.01, d: 0.1, g: 0.6, ft: 'bandpass', f: 400, f1: 900, glide: 0.08, Q: 4 });
});
def('web_tear', 1.6, 2, 0.04, 3, (v) => {
  // tearing grains that build then release
  v.noise({ k: 'c', a: 0.12, d: 0.12, g: 1.1, ft: 'bandpass', f: 2500, Q: 1, rate: 1.6 });
  v.noise({ k: 'w', a: 0.1, d: 0.1, g: 0.12, ft: 'bandpass', f: 1500, f1: 4000, glide: 0.2, Q: 1.2 });
  // individual threads plinking as they snap
  [[0.05, 3200], [0.12, 2400], [0.19, 2900]].forEach(([t, f]) => v.tone({ t, f, f1: f * 0.6, glide: 0.03, a: 0.0006, d: 0.04, g: 0.12 }));
  // final release snap
  v.noise({ t: 0.21, k: 'w', a: 0.0004, d: 0.008, g: 0.35, ft: 'highpass', f: 2000 });
  v.noise({ t: 0.21, k: 'c', a: 0.003, d: 0.08, g: 0.5, ft: 'bandpass', f: 3500, Q: 1.2, rate: 1.2 });
});
def('seeds', 1.5, 2, 0.03, 2, (v) => {
  // airy "fwoosh"
  v.noise({ k: 'p', a: 0.04, h: 0.08, d: 0.35, g: 0.45, ft: 'bandpass', f: 500, pts: [[0.1, 1800], [0.45, 900]], Q: 1 });
  v.noise({ k: 'w', a: 0.02, d: 0.4, g: 0.05, ft: 'highpass', f: 5000 });
  // sparkly tinkles drifting away, alternating sides and fading
  for (let i = 0; i < 8; i++) {
    const pn = v.panner((i % 2 ? 1 : -1) * (0.3 + i * 0.08));
    pn.connect(v.out);
    v.tone({ t: 0.08 + i * 0.09 + rnd(0, 0.04), f: rnd(3500, 7000), a: 0.002, d: 0.14, g: 0.09 * (1 - i * 0.09), out: pn, vib: { r: 9, d: 60 } });
  }
  // gentle gust tail (wind changes)
  v.noise({ t: 0.25, k: 'p', a: 0.3, h: 0.15, d: 0.3, g: 0.22, ft: 'bandpass', f: 350, pts: [[0.35, 700], [0.75, 450]], Q: 1.1 });
  v.send(0.2);
});
def('tree_shake', 1.8, 1, 0.04, 2, (v) => {
  // branch hit
  knock(v, 0, 300, 0.3, 0.1);
  // leafy thrash, amplitude shaken by an LFO
  const shake = v.gain(0.75);
  shake.connect(v.out);
  v.lfo(shake.gain, 9, 0.3, 0, 0.6);
  v.noise({ k: 'c', a: 0.02, h: 0.15, d: 0.4, g: 1.3, ft: 'bandpass', f: 3000, Q: 0.7, rate: 1.5, out: shake });
  v.noise({ k: 'c', a: 0.03, h: 0.1, d: 0.35, g: 0.8, ft: 'bandpass', f: 5500, Q: 1, rate: 2, out: shake });
  v.noise({ k: 'p', a: 0.03, h: 0.12, d: 0.4, g: 0.3, ft: 'bandpass', f: 2000, pts: [[0.1, 2800], [0.55, 1500]], Q: 0.9, out: shake });
  // woody creak
  creak(v, 0.05, { pts: [[0, 28], [0.2, 22], [0.45, 16]], a: 0.05, h: 0.2, d: 0.2, g: 0.6, bp: 700, Q: 8, bpPts: [[0.45, 520]] });
});
def('nut_drop', 0.75, 1, 0.04, 4, (v) => {
  // descending cartoon "pew" then a small tock
  v.tone({ f: 1800, f1: 500, glide: 0.2, a: 0.005, h: 0.12, d: 0.08, g: 0.26 });
  v.tone({ type: 'triangle', f: 3600, f1: 1000, glide: 0.2, a: 0.005, h: 0.1, d: 0.08, g: 0.03 });
  v.tone({ t: 0.24, f: 950, f1: 820, glide: 0.015, a: 0.0006, d: 0.05, g: 0.3 });
  v.tone({ t: 0.24, type: 'triangle', f: 460, a: 0.0008, d: 0.04, g: 0.1 });
  v.noise({ t: 0.24, k: 'w', a: 0.0004, d: 0.01, g: 0.2, ft: 'bandpass', f: 2600, Q: 2 });
});
def(
  'timber',
  1.0, 3, 0.02, 2,
  (v) => {
    // loud woody crack
    v.noise({ k: 'w', a: 0.0005, d: 0.05, g: 0.6, ft: 'bandpass', f: 1800, Q: 0.8 });
    knock(v, 0, 300, 0.55, 0.12);
    knock(v, 0.03, 450, 0.35, 0.1);
    v.noise({ t: 0.01, k: 'c', a: 0.004, h: 0.08, d: 0.3, g: 0.9, ft: 'bandpass', f: 2200, Q: 1.1, rate: 1.1 });
    // long groaning creak as the trunk gives way
    creak(v, 0.1, {
      pts: [[0, 14], [0.4, 26], [0.9, 9]],
      a: 0.2, h: 0.5, d: 0.25, g: 0.8,
      bands: [[520, 7, 1], [1300, 6, 0.45]],
      bpPts: [[0.4, 800], [0.9, 380]],
    });
    // canopy whooshing down
    v.noise({ t: 0.6, k: 'p', a: 0.35, d: 0.12, g: 0.4, ft: 'bandpass', f: 400, f1: 1300, glide: 0.45, Q: 1 });
    // heavy crash thud
    const T = 1.05;
    v.tone({ t: T, f: 120, f1: 38, glide: 0.3, a: 0.003, h: 0.03, d: 0.5, g: 0.85 });
    const sh = v.shaper(3.2);
    const lp = v.filter('lowpass', 2000, 0.5);
    const sg = v.gain(0.4);
    sh.connect(lp);
    lp.connect(sg);
    sg.connect(v.out);
    v.tone({ t: T, type: 'triangle', f: 240, f1: 70, glide: 0.25, a: 0.002, d: 0.35, g: 1, out: sh });
    knock(v, T, 200, 0.5, 0.18);
    v.noise({ t: T, k: 'b', a: 0.004, h: 0.08, d: 0.5, g: 0.65, ft: 'lowpass', f: 600 });
    // leafy splash
    v.noise({ t: T, k: 'c', a: 0.01, h: 0.1, d: 0.45, g: 1.2, ft: 'bandpass', f: 3000, Q: 0.7, rate: 1.5 });
    v.noise({ t: T + 0.02, k: 'c', a: 0.02, h: 0.08, d: 0.4, g: 0.7, ft: 'bandpass', f: 5500, Q: 1, rate: 1.8 });
    v.noise({ t: T, k: 'p', a: 0.02, h: 0.05, d: 0.4, g: 0.25, ft: 'bandpass', f: 2200, f1: 1400, glide: 0.4, Q: 0.9 });
    v.send(0.35);
  },
  { duck: [0.5, 1.6] }
);
def('rope_snap', 2.0, 2, 0.03, 2, (v) => {
  // snap transient
  v.noise({ k: 'w', a: 0.0003, d: 0.01, g: 0.55, ft: 'highpass', f: 1800 });
  v.noise({ k: 'w', a: 0.0004, d: 0.02, g: 0.3, ft: 'bandpass', f: 3500, Q: 1.5 });
  // tight twang with a fast decaying wobble
  const lp = v.filter('lowpass', 3000, 2);
  v.sweep(lp.frequency, 0, 3000, 900, 0.2);
  lp.connect(v.out);
  v.tone({ type: 'sawtooth', f: 520, f1: 380, glide: 0.2, a: 0.001, d: 0.2, g: 0.25, out: lp, vib: { r: 30, d: 40, d1: 2, t1: 0.2 } });
  v.tone({ type: 'triangle', f: 260, f1: 190, glide: 0.15, a: 0.001, d: 0.15, g: 0.18 });
  // whip of the loose end
  v.noise({ t: 0.01, k: 'p', a: 0.01, d: 0.06, g: 0.3, ft: 'bandpass', f: 1200, f1: 3000, glide: 0.06, Q: 1.5 });
});
def('sigh', 1.0, 3, 0.02, 2, (v) => {
  // "아까비~": a falling, wobbling two-note groan from the crowd of squirrels
  const lp = v.filter('lowpass', 1600, 0.8);
  lp.connect(v.out);
  v.tone({ type: 'triangle', f: 520, pts: [[0.12, 560], [0.55, 300]], a: 0.03, h: 0.2, d: 0.35, g: 0.34, vib: { r: 6, d: 14, delay: 0.1 } });
  v.tone({ type: 'sawtooth', f: 390, pts: [[0.12, 420], [0.55, 225]], a: 0.04, h: 0.2, d: 0.35, g: 0.08, out: lp, vib: { r: 6, d: 10, delay: 0.1 } });
  v.noise({ k: 'p', a: 0.05, h: 0.1, d: 0.3, g: 0.06, ft: 'bandpass', f: 900, Q: 0.8 });
});
def('heartbeat', 1.6, 2, 0, 2, (v) => {
  // lub-dub: two muffled low thumps
  [[0, 62, 0.55], [0.17, 52, 0.4]].forEach(([t, f, g]) => {
    v.tone({ t, f: f * 1.6, f1: f, glide: 0.05, a: 0.004, d: 0.14, g });
    v.noise({ t, k: 'b', a: 0.003, d: 0.06, g: g * 0.25, ft: 'lowpass', f: 180 });
  });
});
def('whoosh', 1.1, 2, 0.03, 2, (v) => {
  // time slows down: a deep swept air rush
  v.noise({ k: 'p', a: 0.05, h: 0.1, d: 0.5, g: 0.35, ft: 'bandpass', f: 1400, pts: [[0.3, 380], [0.7, 220]], Q: 1.1 });
  v.tone({ f: 180, f1: 70, glide: 0.6, a: 0.04, d: 0.5, g: 0.18 });
});
def('alert', 0.85, 3, 0, 2, (v) => {
  // forest forecast: a little wooden-horn call
  [[0, 523.25], [0.16, 659.25], [0.32, 523.25]].forEach(([t, f]) => {
    v.tone({ t, type: 'triangle', f, a: 0.01, h: 0.08, d: 0.1, g: 0.3 });
    v.tone({ t, type: 'square', f: f / 2, a: 0.01, h: 0.06, d: 0.08, g: 0.05 });
  });
  v.send(0.2);
});
def('boar', 1.4, 3, 0.03, 2, (v) => {
  // an angry snort-grunt with a rumbling gallop underneath
  v.noise({ k: 'p', a: 0.01, h: 0.05, d: 0.12, g: 0.4, ft: 'bandpass', f: 700, Q: 2 });
  v.tone({ type: 'sawtooth', f: 140, pts: [[0.05, 190], [0.25, 110]], a: 0.01, h: 0.1, d: 0.15, g: 0.18 });
  for (let i = 0; i < 6; i++) v.noise({ t: 0.25 + i * 0.13, k: 'b', a: 0.003, d: 0.05, g: 0.35, ft: 'lowpass', f: 260 });
});
def('pickup', 1.0, 3, 0, 2, (v) => {
  // bright rising G-C-E-G arpeggio, last note held with shimmer
  const lp = v.filter('lowpass', 5000, 0.7);
  lp.connect(v.out);
  [[0, 783.99], [0.07, 1046.5], [0.14, 1318.5], [0.21, 1568]].forEach(([t, f], i) => {
    const last = i === 3;
    v.tone({ t, f, a: 0.002, d: last ? 0.45 : 0.16, g: 0.24, vib: last ? { r: 7, d: 10, delay: 0.1 } : null });
    v.tone({ t, f: f * 2.76, a: 0.001, d: last ? 0.2 : 0.08, g: 0.05 });
    v.tone({ t, type: 'square', f, a: 0.002, d: 0.08, g: 0.05, out: lp });
  });
  [[0.25, 4186], [0.31, 5274], [0.37, 6272], [0.45, 5588]].forEach(([t, f]) => v.tone({ t, f, a: 0.001, d: 0.1, g: 0.05 }));
  v.noise({ t: 0.21, k: 'w', a: 0.01, d: 0.4, g: 0.04, ft: 'highpass', f: 8000 });
  v.send(0.25);
});
def('log_roll', 0.9, 1, 0.04, 3, (v) => {
  // rolling rumble pulsing once per rotation
  const roll = v.gain(0.6);
  roll.connect(v.out);
  v.lfo(roll.gain, 6.5, 0.4, 0, 0.5);
  v.noise({ k: 'b', a: 0.03, h: 0.3, d: 0.15, g: 0.55, ft: 'lowpass', f: 350, out: roll });
  v.noise({ k: 'c', a: 0.03, h: 0.25, d: 0.15, g: 0.3, ft: 'bandpass', f: 1200, Q: 1, rate: 0.6, out: roll });
  // heavy woody thumps
  [[0, 1], [0.16, 0.75], [0.32, 0.55]].forEach(([t, g]) => {
    v.tone({ t, f: 150, f1: 90, glide: 0.08, a: 0.002, d: 0.12, g: 0.45 * g });
    knock(v, t, 220, 0.3 * g, 0.1);
  });
});
def('fall', 1.2, 3, 0.02, 2, (v) => {
  // a squeaky "으아아~" trailing away, a falling whistle and the wind rushing past
  v.tone({ type: 'triangle', f: 980, pts: [[0.08, 1100], [1.3, 420]], a: 0.04, h: 1.0, d: 0.3, g: 0.3, vib: { r: 9, d: 40, delay: 0.05 } });
  v.tone({ type: 'sawtooth', f: 490, pts: [[0.08, 550], [1.3, 210]], a: 0.04, h: 1.0, d: 0.3, g: 0.05, vib: { r: 9, d: 20 } });
  v.tone({ t: 0.1, f: 2400, pts: [[1.4, 600]], a: 0.2, h: 1.0, d: 0.2, g: 0.07 });
  v.noise({ k: 'p', a: 0.3, h: 0.8, d: 0.4, g: 0.3, ft: 'bandpass', f: 500, pts: [[1.2, 1600]], Q: 0.8 });
});
def('poof', 1.8, 2, 0.04, 3, (v) => {
  // sinking into the cloud sea: a soft, swallowed whump
  v.noise({ k: 'p', a: 0.02, h: 0.06, d: 0.5, g: 0.5, ft: 'lowpass', f: 1400, f1: 300, glide: 0.5 });
  v.tone({ f: 160, f1: 60, glide: 0.25, a: 0.005, d: 0.3, g: 0.35 });
  v.noise({ t: 0.03, k: 'w', a: 0.05, d: 0.35, g: 0.08, ft: 'highpass', f: 4000 });
});
def('drill', 1.3, 2, 0.03, 2, (v) => {
  // the walnut grinding its way into the island
  const grind = v.gain(0.7);
  grind.connect(v.out);
  v.lfo(grind.gain, 28, 0.5, 0, 0.45);
  v.tone({ type: 'sawtooth', f: 90, f1: 55, glide: 0.4, a: 0.005, h: 0.25, d: 0.15, g: 0.35, out: grind });
  v.noise({ k: 'c', a: 0.005, h: 0.25, d: 0.15, g: 0.5, ft: 'bandpass', f: 900, f1: 400, glide: 0.4, Q: 1.2, rate: 0.7, out: grind });
  v.noise({ k: 'b', a: 0.003, d: 0.2, g: 0.4, ft: 'lowpass', f: 300 });
});
def('brake', 2.8, 2, 0.04, 2, (v) => {
  // wheels skidding to a stop at the edge
  v.noise({ k: 'w', a: 0.005, h: 0.06, d: 0.14, g: 0.25, ft: 'bandpass', f: 2600, f1: 1200, glide: 0.2, Q: 2.5 });
  v.noise({ k: 'b', a: 0.003, d: 0.12, g: 0.3, ft: 'lowpass', f: 400 });
  v.tone({ type: 'triangle', f: 300, f1: 180, glide: 0.1, a: 0.002, d: 0.1, g: 0.15 });
});
def('kkang', 1.3, 3, 0.03, 2, (v) => {
  // a tiny squirrel yelling "깡!": a hard k click, a bright nasal "aa" that jumps up, a ringing "ng"
  v.noise({ k: 'w', a: 0.0005, d: 0.018, g: 0.35, ft: 'highpass', f: 3200 });
  const nasal = v.filter('bandpass', 1500, 2.5);
  nasal.connect(v.out);
  v.tone({ t: 0.012, type: 'sawtooth', f: 820, pts: [[0.05, 1180], [0.17, 900]], a: 0.006, h: 0.1, d: 0.07, g: 0.5, out: nasal, vib: { r: 26, d: 30, delay: 0.06 } });
  v.tone({ t: 0.012, type: 'triangle', f: 820, pts: [[0.05, 1180], [0.17, 900]], a: 0.006, h: 0.1, d: 0.07, g: 0.22 });
  v.tone({ t: 0.15, f: 460, f1: 400, glide: 0.1, a: 0.01, d: 0.12, g: 0.18 });
});
def('cheer', 0.5, 1, 0.05, 2, (v) => { for (let i = 0; i < 3; i++) tweet(v, i * 0.12, 2800 + i * 300, 0.2); });
def('gasp', 0.5, 1, 0.05, 1, (v) => { tweet(v, 0, 2400, 0.2); });
def('splash_small', 1.4, 1, 0.04, 3, (v) => {
  // "bloop" (bubble resonance rises) + light spray and a few bubbles
  v.tone({ f: 380, f1: 1100, glide: 0.06, a: 0.002, d: 0.08, g: 0.3 });
  v.tone({ f: 300, f1: 150, glide: 0.05, a: 0.002, d: 0.06, g: 0.2 });
  v.noise({ k: 'w', a: 0.003, h: 0.02, d: 0.22, g: 0.3, ft: 'bandpass', f: 2600, f1: 1200, glide: 0.22, Q: 0.9 });
  v.noise({ t: 0.01, k: 'w', a: 0.01, d: 0.18, g: 0.08, ft: 'highpass', f: 5000 });
  for (let i = 0; i < 3; i++) {
    const t = 0.1 + i * 0.08 + rnd(0, 0.03);
    const f = rnd(550, 1000);
    v.tone({ t, f, f1: f * 2.2, glide: 0.03, a: 0.002, d: 0.045, g: 0.1 * (1 - i * 0.2) });
  }
});

/* ------------------------------------------------------------------------ */
/* Music instruments: (voice, freq|freq[], lengthSeconds, velocity)          */
/* ------------------------------------------------------------------------ */

const arr = (f) => (Array.isArray(f) ? f : [f]);

const INST = {
  // plucky marimba / ukulele lead: triangle carrier with a decaying FM "pluck"
  pluck(v, f, len, vel) {
    const d = Math.min(0.9, 0.22 + len * 0.7);
    const osc = v.tone({ type: 'triangle', f, a: 0.003, d, g: 0.42 * vel });
    const m = v.c.createOscillator();
    m.frequency.value = f;
    const mg = v.gain(0);
    mg.gain.setValueAtTime(f * 1.1, v.t0);
    mg.gain.exponentialRampToValueAtTime(1, v.t0 + 0.09);
    m.connect(mg);
    mg.connect(osc.frequency);
    v.src(m, 0, 0.1);
    v.tone({ f: f * 4, a: 0.001, d: 0.05, g: 0.07 * vel });
  },
  // soft strummed chord
  uke(v, f, len, vel) {
    const fs = arr(f);
    const lp = v.filter('lowpass', 2200, 0.5);
    lp.connect(v.out);
    fs.forEach((fr, i) => {
      v.tone({ t: i * 0.012, type: 'triangle', f: fr, a: 0.004, d: 0.32, g: 0.16 * vel, out: lp });
      v.tone({ t: i * 0.012, f: fr * 2, a: 0.002, d: 0.1, g: 0.04 * vel, out: lp });
    });
  },
  // soft round bass (+2nd/3rd harmonics so it reads on phone speakers)
  sbass(v, f, len, vel) {
    v.tone({ f, a: 0.01, h: len * 0.45, d: len * 0.6 + 0.08, g: 0.3 * vel });
    v.tone({ type: 'triangle', f: f * 2, a: 0.008, h: len * 0.3, d: len * 0.4 + 0.05, g: 0.15 * vel });
    v.tone({ f: f * 3, a: 0.005, d: 0.08, g: 0.05 * vel });
  },
  // pizzicato bass
  pizz(v, f, len, vel) {
    const lp = v.filter('lowpass', 1500, 3);
    v.sweep(lp.frequency, 0, 1500, 280, 0.14);
    lp.connect(v.out);
    v.tone({ type: 'sawtooth', f, a: 0.003, d: 0.22, g: 0.3 * vel, out: lp });
    v.tone({ type: 'triangle', f, a: 0.003, d: 0.26, g: 0.38 * vel });
  },
  // "pah" chord stab
  stab(v, f, len, vel) {
    const lp = v.filter('lowpass', 1900, 1);
    lp.connect(v.out);
    arr(f).forEach((fr) => v.tone({ type: 'square', f: fr, a: 0.002, d: 0.11, g: 0.06 * vel, out: lp }));
  },
  // whimsical toy lead (25% pulse)
  toy(v, f, len, vel) {
    const lp = v.filter('lowpass', 3400, 1);
    lp.connect(v.out);
    v.tone({
      wave: pulseWave(v.c), f, a: 0.004, h: len * 0.5, d: 0.08 + len * 0.3, g: 0.19 * vel, out: lp,
      vib: len > 0.22 ? { r: 6, d: f * 0.012, delay: 0.12 } : null,
    });
    v.tone({ f: f * 2, a: 0.002, d: 0.05, g: 0.05 * vel });
  },
  // brassy detuned saws through an opening lowpass
  brass(v, f, len, vel) {
    const lp = v.filter('lowpass', 500, 2);
    v.sweep(lp.frequency, 0, 500, null, 0, [[0.06, 2800], [Math.max(0.1, len), 1500]]);
    lp.connect(v.out);
    arr(f).forEach((fr) => {
      [-7, 7].forEach((det) =>
        v.tone({
          type: 'sawtooth', f: fr, det, a: 0.03, h: len, d: 0.28, g: 0.12 * vel, out: lp,
          vib: len > 0.5 ? { r: 5.5, d: fr * 0.008, delay: 0.25 } : null,
        })
      );
    });
  },
  tuba(v, f, len, vel) {
    const lp = v.filter('lowpass', 700, 1);
    lp.connect(v.out);
    v.tone({ type: 'sawtooth', f, a: 0.025, h: len * 0.8, d: 0.2, g: 0.28 * vel, out: lp });
    v.tone({ f, a: 0.02, h: len * 0.8, d: 0.2, g: 0.2 * vel });
  },
  timp(v, f, len, vel) {
    v.tone({ f: f * 1.25, f1: f, glide: 0.04, a: 0.002, d: 0.8, g: 0.5 * vel });
    v.tone({ f: f * 1.5, a: 0.002, d: 0.4, g: 0.16 * vel });
    v.tone({ f: f * 1.98, a: 0.002, d: 0.3, g: 0.12 * vel });
    v.noise({ k: 'b', a: 0.001, d: 0.12, g: 0.35 * vel, ft: 'lowpass', f: 700 });
  },
  glock(v, f, len, vel) {
    v.tone({ f, a: 0.001, d: 0.7, g: 0.16 * vel });
    v.tone({ f: f * 2.76, a: 0.001, d: 0.22, g: 0.05 * vel });
  },
  kick(v, f, len, vel) {
    v.tone({ f: 150, f1: 48, glide: 0.1, a: 0.002, d: 0.22, g: 0.55 * vel });
    v.tone({ type: 'triangle', f: 300, f1: 100, glide: 0.05, a: 0.001, d: 0.05, g: 0.12 * vel });
  },
  snare(v, f, len, vel) {
    v.noise({ k: 'w', a: 0.001, d: 0.13, g: 0.26 * vel, ft: 'bandpass', f: 2600, Q: 0.7 });
    v.tone({ type: 'triangle', f: 200, f1: 160, glide: 0.05, a: 0.001, d: 0.07, g: 0.2 * vel });
  },
  rim(v, f, len, vel) {
    v.tone({ f: 1700, a: 0.0008, d: 0.03, g: 0.1 * vel });
    v.noise({ k: 'w', a: 0.0005, d: 0.012, g: 0.08 * vel, ft: 'bandpass', f: 3000, Q: 2 });
  },
  hat(v, f, len, vel) {
    v.noise({ k: 'w', a: 0.001, d: 0.035, g: 0.13 * vel, ft: 'highpass', f: 7500 });
  },
  shaker(v, f, len, vel) {
    v.noise({ k: 'w', a: 0.012, d: 0.05, g: 0.13 * vel, ft: 'bandpass', f: 7000, Q: 1.2 });
  },
  crash(v, f, len, vel) {
    v.noise({ k: 'w', a: 0.003, d: 1.4, g: 0.14 * vel, ft: 'highpass', f: 4500 });
    v.noise({ k: 'p', a: 0.003, d: 0.6, g: 0.1 * vel, ft: 'bandpass', f: 3000, Q: 0.5 });
  },
  // FM steelpan: ratio-1 FM "ping" that mellows, a strong octave partial and a stick tick
  steel(v, f, len, vel) {
    const d = Math.min(1.1, 0.4 + len * 0.6);
    arr(f).forEach((fr) => {
      const osc = v.tone({ f: fr, a: 0.004, d, g: 0.3 * vel });
      const m = v.c.createOscillator();
      m.frequency.value = fr;
      const mg = v.gain(0);
      mg.gain.setValueAtTime(fr * 1.5, v.t0);
      mg.gain.exponentialRampToValueAtTime(fr * 0.2, v.t0 + 0.2);
      m.connect(mg);
      mg.connect(osc.frequency);
      v.src(m, 0, d + 0.01);
      v.tone({ f: fr * 2, a: 0.003, d: d * 0.4, g: 0.1 * vel });
      v.tone({ f: fr * 3, a: 0.001, d: 0.05, g: 0.035 * vel });
    });
    v.noise({ k: 'w', a: 0.0006, d: 0.012, g: 0.05 * vel, ft: 'bandpass', f: 3000, Q: 1.5 });
  },
  // accordion: two reeds a few cents apart (musette beating) through a reedy formant
  reed(v, f, len, vel) {
    const lp = v.filter('lowpass', 2600, 0.7);
    const pk = v.filter('peaking', 1250, 1.3);
    pk.gain.value = 5;
    lp.connect(pk);
    pk.connect(v.out);
    const fs = arr(f);
    const k = 1 / Math.sqrt(fs.length);
    const h = Math.max(0.03, len - 0.04);
    fs.forEach((fr) => {
      v.tone({ type: 'sawtooth', f: fr, det: -7, a: 0.015, h, d: 0.07, g: 0.075 * vel * k, out: lp });
      v.tone({ wave: pulseWave(v.c), f: fr, det: 7, a: 0.02, h, d: 0.07, g: 0.07 * vel * k, out: lp });
    });
  },
  // celesta: soft bell bar, round fundamental with a short metallic tink
  celesta(v, f, len, vel) {
    v.tone({ f, a: 0.002, d: 0.75 + len * 0.3, g: 0.26 * vel });
    v.tone({ f: f * 2, a: 0.002, d: 0.22, g: 0.06 * vel });
    v.tone({ f: f * 3.9, a: 0.001, d: 0.05, g: 0.035 * vel });
  },
  // soft detuned pad chord (slow attack, long release)
  pad(v, f, len, vel) {
    const lp = v.filter('lowpass', 1200, 0.5);
    lp.connect(v.out);
    const a = Math.min(0.35, len * 0.3);
    const h = Math.max(0, len - a);
    arr(f).forEach((fr) => {
      v.tone({ type: 'sawtooth', f: fr, det: -9, a, h, d: 0.6, g: 0.03 * vel, out: lp });
      v.tone({ type: 'sawtooth', f: fr, det: 9, a, h, d: 0.6, g: 0.03 * vel, out: lp });
      v.tone({ f: fr, a, h, d: 0.6, g: 0.045 * vel });
    });
  },
  // marimba note / chord
  mari(v, f, len, vel) {
    arr(f).forEach((fr) => mallet(v, 0, fr, 0.28 * vel, 0.3));
  },
  // sleigh bells / tambourine: a shake of bright jingles
  sleigh(v, f, len, vel) {
    [0, 0.012, 0.026].forEach((t, i) => v.noise({ t, k: 'w', a: 0.002, d: 0.045 + 0.02 * i, g: (0.17 - 0.04 * i) * vel, ft: 'bandpass', f: 7500, Q: 1.8 }));
    [5300, 6750, 8600].forEach((fr, i) => v.tone({ t: i * 0.009, f: fr, a: 0.001, d: 0.08, g: 0.03 * vel }));
  },
  clap(v, f, len, vel) {
    [0, 0.009, 0.019].forEach((t) => v.noise({ t, k: 'w', a: 0.0008, d: 0.012, g: 0.15 * vel, ft: 'bandpass', f: 1300, Q: 1.1 }));
    v.noise({ t: 0.026, k: 'w', a: 0.001, d: 0.1, g: 0.12 * vel, ft: 'bandpass', f: 1500, Q: 0.9 });
  },
  // hand drum (bongo / conga); pitch from the note, default high bongo
  bongo(v, f, len, vel) {
    const fr = f || 420;
    v.tone({ f: fr * 1.35, f1: fr, glide: 0.025, a: 0.001, d: 0.13, g: 0.3 * vel });
    v.tone({ f: fr * 2.3, a: 0.0008, d: 0.03, g: 0.06 * vel });
    v.noise({ k: 'w', a: 0.0005, d: 0.01, g: 0.07 * vel, ft: 'bandpass', f: 2200, Q: 1.5 });
  },
  // woody upright pizzicato: rounder and longer-ringing than pizz, octave partial for small speakers
  upright(v, f, len, vel) {
    const d = 0.7 + len * 0.3;
    const lp = v.filter('lowpass', 1300, 2);
    v.sweep(lp.frequency, 0, 1300, 320, d);
    lp.connect(v.out);
    v.tone({ type: 'sawtooth', f, a: 0.004, d: d * 0.6, g: 0.2 * vel, out: lp });
    v.tone({ type: 'triangle', f, a: 0.004, d, g: 0.36 * vel });
    v.tone({ f: f * 2, a: 0.003, d: d * 0.5, g: 0.12 * vel });
  },
  // woodblock tick (pitch from the note)
  block(v, f, len, vel) {
    knock(v, 0, f || 900, 0.3 * vel, 0.06);
  },
};

/* ------------------------------------------------------------------------ */
/* Compositions. Notes are [step(16th), note|'chord notes', lengthSteps, vel] */
/* ------------------------------------------------------------------------ */

const NOTE_IDX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function nm(s) {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(s);
  if (!m) return 60;
  return 12 * (+m[3] + 1) + NOTE_IDX[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}
/** Flatten a list of bars (each a list of [step, note, len, vel]) starting at bar `start`. */
function bars(list, start = 0) {
  const out = [];
  list.forEach((bar, bi) => bar.forEach((e) => out.push([(start + bi) * 16 + e[0], e[1], e[2], e[3]])));
  return out;
}
/** Repeat a 16-step percussion pattern [[step, vel, note?], ...] over bar indices. */
function perc(barIdx, pattern) {
  const out = [];
  barIdx.forEach((b) => pattern.forEach(([s, vel, n]) => out.push([b * 16 + s, n || 0, 1, vel])));
  return out;
}
const range = (a, b) => {
  const r = [];
  for (let i = a; i < b; i++) r.push(i);
  return r;
};
/**
 * Compact phrase: bars split by '|', tokens 'NOTE[:len[:vel]]' with len in 16ths (default 2),
 * '-' a rest, 'C4+E4+G4' a chord. Returns [step, note, len, vel] from bar `start`.
 */
function ph(src, start = 0) {
  const out = [];
  src.split('|').forEach((bar, bi) => {
    let s = 0;
    bar.trim().split(/\s+/).forEach((tok) => {
      if (!tok) return;
      const [n, l, vl] = tok.split(':');
      const len = l ? +l : 2;
      if (n !== '-') out.push([(start + bi) * 16 + s, n.replace(/\+/g, ' '), len, vl ? +vl : 1]);
      s += len;
    });
  });
  return out;
}
/** Chord progression, one token per bar ('C,G' = two chords in one bar); '|' is only a visual separator. */
const prog = (s) => s.split(/[\s|]+/).filter(Boolean).map((x) => (x.indexOf(',') >= 0 ? x.split(',') : x));
/** Chord table from 'root fifth | voicing | arpeggio | sparkle' strings (o = root an octave up). */
function ctab(o) {
  const T = {};
  for (const k in o) {
    const [rf, v, a, h] = o[k].split('|').map((x) => x.trim());
    const [r, f] = rf.split(' ');
    T[k] = { r, f, o: nm(r) + 12, v, a, h };
  }
  return T;
}
/**
 * Chord-driven accompaniment: on each bar in `bs`, play `pat` ([step, key, len, vel]) using that bar's
 * chord from `pr` / table `tab`. key: r root, f fifth, o octave, v voicing, 'a.2' / 'h.0' = one note of a list.
 */
function comp(pr, tab, bs, pat) {
  const out = [];
  bs.forEach((b) => {
    const ch = pr[b];
    if (!ch) return;
    pat.forEach(([s, key, len, vel]) => {
      const C = tab[Array.isArray(ch) ? ch[s < 8 ? 0 : 1] : ch];
      const k = key.split('.');
      const n = k.length > 1 ? (C[k[0]] || '').split(' ')[+k[1]] : C[key];
      if (n) out.push([b * 16 + s, n, len, vel != null ? vel : 1]);
    });
  });
  return out;
}
/** Transpose a single-note line by `semis` (octave doublings). */
const oct = (list, semis) => list.map(([s, n, len, vel]) => [s, nm(n) + semis, len, vel]);
/** Deterministic hash in [-1, 1): humanizing is identical on every loop and every playback. */
function hum(a, b) {
  let h = Math.imul(a + 0x9e37, 0x85ebca6b) ^ Math.imul(b + 0x632b, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= h >>> 13;
  return ((h >>> 0) % 20000) / 10000 - 1;
}

/* ---- MENU: relaxed island-y C major, 100 BPM, 8-bar phrase played twice with a different last 2 bars ---- */
const MENU_A = [
  [[0, 'G4', 2], [2, 'C5', 2], [4, 'E5', 3], [7, 'D5', 1], [8, 'C5', 2], [10, 'E5', 2], [12, 'G5', 4]], // C
  [[0, 'A5', 3], [3, 'G5', 1], [4, 'E5', 2], [6, 'C5', 2], [8, 'D5', 2], [10, 'E5', 1], [11, 'D5', 1], [12, 'C5', 2], [14, 'A4', 2]], // Am
  [[0, 'A4', 2], [2, 'C5', 2], [4, 'F5', 3], [7, 'E5', 1], [8, 'F5', 2], [10, 'A5', 2], [12, 'G5', 2], [14, 'F5', 2]], // F
  [[0, 'D5', 3], [3, 'B4', 1], [4, 'G4', 2], [6, 'B4', 2], [8, 'D5', 2], [10, 'F5', 2], [12, 'E5', 2], [14, 'D5', 2]], // G
  [[0, 'G4', 2], [2, 'C5', 2], [4, 'E5', 3], [7, 'D5', 1], [8, 'C5', 2], [10, 'E5', 2], [12, 'G5', 3], [15, 'A5', 1]], // C
  [[0, 'C6', 3], [3, 'B5', 1], [4, 'A5', 2], [6, 'E5', 2], [8, 'A5', 2], [10, 'G5', 1], [11, 'E5', 1], [12, 'C5', 4]], // Am
  [[0, 'D5', 2], [2, 'F5', 2], [4, 'A5', 3], [7, 'G5', 1], [8, 'F5', 2], [10, 'E5', 2], [12, 'D5', 2], [14, 'C5', 2]], // Dm
  [[0, 'B4', 3], [3, 'D5', 1], [4, 'G5', 2], [6, 'F5', 2], [8, 'E5', 1], [9, 'F5', 1], [10, 'E5', 1], [11, 'D5', 1], [12, 'B4', 2], [14, 'D5', 2]], // G7
];
const MENU_END = [
  [[0, 'A5', 2], [2, 'G5', 2], [4, 'F5', 2], [6, 'A5', 2], [8, 'C6', 3], [11, 'A5', 1], [12, 'G5', 2], [14, 'F5', 2]], // F
  [[0, 'E5', 2], [2, 'D5', 1], [3, 'E5', 1], [4, 'F5', 2], [6, 'D5', 2], [8, 'C5', 3], [11, 'G4', 1], [12, 'C5', 3]], // G | C
];
const MENU_GLOCK = [
  [[3, 'E6', 2], [11, 'G6', 2]],
  [[3, 'C6', 2], [11, 'E6', 2]],
  [[3, 'A5', 2], [11, 'C6', 2]],
  [[3, 'B5', 2], [11, 'D6', 2]],
  [[3, 'E6', 2], [11, 'G6', 2]],
  [[3, 'C6', 2], [11, 'A6', 2]],
];
const MENU_CH = ['C', 'Am', 'F', 'G', 'C', 'Am', 'Dm', 'G7', 'C', 'Am', 'F', 'G', 'C', 'Am', 'F', ['G', 'C']];
const MCH = {
  C: { r: 'C3', f: 'G2', v: 'C4 E4 G4' },
  Am: { r: 'A2', f: 'E3', v: 'C4 E4 A4' },
  F: { r: 'F2', f: 'C3', v: 'C4 F4 A4' },
  G: { r: 'G2', f: 'D3', v: 'B3 D4 G4' },
  G7: { r: 'G2', f: 'D3', v: 'B3 F4 G4' },
  Dm: { r: 'D3', f: 'A2', v: 'D4 F4 A4' },
};
function menuBass() {
  const out = [];
  MENU_CH.forEach((ch, b) => {
    const o = b * 16;
    if (Array.isArray(ch)) {
      const x = MCH[ch[0]];
      const y = MCH[ch[1]];
      out.push([o, x.r, 6], [o + 6, x.f, 2], [o + 8, y.r, 6], [o + 14, y.f, 2]);
    } else {
      const x = MCH[ch];
      out.push([o, x.r, 6], [o + 6, x.r, 2], [o + 8, x.f, 6], [o + 14, x.r, 2]);
    }
  });
  return out;
}
function menuStrum() {
  const STRUM = [[0, 1], [4, 0.6], [6, 0.5], [10, 0.5], [12, 0.75], [14, 0.45]];
  const out = [];
  MENU_CH.forEach((ch, b) =>
    STRUM.forEach(([s, vel]) => {
      const name = Array.isArray(ch) ? ch[s < 8 ? 0 : 1] : ch;
      out.push([b * 16 + s, MCH[name].v, 2, vel]);
    })
  );
  return out;
}
const MENU = {
  bpm: 100,
  gain: 0.8,
  steps: 256,
  loop: true,
  swing: 0.12,
  echo: { time: 0.45, fb: 0.25, wet: 0.5 },
  parts: [
    { i: 'pluck', v: 1, send: 0.22, n: bars([...MENU_A, ...MENU_A.slice(0, 6), ...MENU_END]) },
    { i: 'glock', v: 0.55, send: 0.3, n: bars(MENU_GLOCK, 8) },
    { i: 'uke', v: 0.7, n: menuStrum() },
    { i: 'sbass', v: 1, n: menuBass() },
    { i: 'shaker', v: 1, n: perc(range(0, 16), [[0, 0.35], [2, 0.6], [3, 0.15], [4, 0.35], [6, 0.6], [7, 0.15], [8, 0.35], [10, 0.6], [11, 0.15], [12, 0.35], [14, 0.6], [15, 0.25]]) },
    { i: 'kick', v: 0.3, n: perc(range(0, 16), [[0, 1], [8, 0.8]]) },
    { i: 'rim', v: 0.6, n: perc(range(0, 16), [[4, 0.7], [12, 1]]) },
  ],
};

/* ---- BATTLE: bouncy cartoon march/polka, 128 BPM. A = sneaky D minor, B = heroic F major ---- */
const BATTLE_CH = ['Dm', 'Gm', 'A7', 'Dm', 'Dm', 'Gm', 'Gm', 'C7', 'F', 'Bb', 'C7', 'F', 'Dm', 'Bb', 'C7', 'A7'];
const BCH = { Dm: 'F4 A4 D5', Gm: 'G4 Bb4 D5', A7: 'E4 G4 C#5', C7: 'E4 G4 Bb4', F: 'F4 A4 C5', Bb: 'F4 Bb4 D5' };
const BATTLE_LEAD = [
  // A section
  [[0, 'D5', 1], [2, 'A4', 1], [4, 'D5', 1], [5, 'E5', 1], [6, 'F5', 2], [8, 'E5', 1], [10, 'D5', 1], [12, 'A4', 3], [15, 'A4', 1]],
  [[0, 'Bb4', 1], [2, 'D5', 1], [4, 'G5', 2], [6, 'F5', 1], [7, 'E5', 1], [8, 'D5', 2], [10, 'Bb4', 1], [12, 'G4', 2], [14, 'A4', 1], [15, 'Bb4', 1]],
  [[0, 'C#5', 1], [2, 'E5', 1], [4, 'A5', 2], [6, 'G5', 1], [7, 'F5', 1], [8, 'E5', 2], [10, 'C#5', 1], [12, 'A4', 2], [14, 'E5', 1], [15, 'C#5', 1]],
  [[0, 'D5', 2], [2, 'F5', 1], [3, 'E5', 1], [4, 'D5', 2], [6, 'C#5', 2], [8, 'D5', 2], [12, 'A4', 1], [13, 'Bb4', 1], [14, 'B4', 1], [15, 'C#5', 1]],
  [[0, 'D5', 1], [2, 'A4', 1], [4, 'D5', 1], [5, 'E5', 1], [6, 'F5', 2], [8, 'G5', 1], [10, 'A5', 1], [12, 'F5', 2], [14, 'D5', 2]],
  [[0, 'G5', 2], [2, 'Bb5', 2], [4, 'A5', 1], [5, 'G5', 1], [6, 'F5', 1], [7, 'E5', 1], [8, 'D5', 2], [10, 'G5', 2], [12, 'Bb4', 2], [14, 'D5', 2]],
  [[0, 'Bb4', 1], [1, 'C5', 1], [2, 'D5', 2], [4, 'G5', 2], [6, 'D5', 2], [8, 'Bb5', 1], [9, 'A5', 1], [10, 'G5', 2], [12, 'F5', 2], [14, 'E5', 2]],
  [[0, 'E5', 1], [2, 'G5', 1], [4, 'C6', 2], [6, 'Bb5', 2], [8, 'G5', 1], [9, 'E5', 1], [10, 'C5', 2], [12, 'G4', 1], [13, 'A4', 1], [14, 'Bb4', 1], [15, 'B4', 1]],
  // B section
  [[0, 'C5', 2], [2, 'F5', 2], [4, 'A5', 2], [6, 'F5', 1], [7, 'A5', 1], [8, 'C6', 3], [12, 'A5', 2], [14, 'F5', 2]],
  [[0, 'Bb5', 2], [2, 'A5', 1], [3, 'G5', 1], [4, 'F5', 2], [6, 'D5', 2], [8, 'F5', 2], [10, 'Bb5', 2], [12, 'D6', 4]],
  [[0, 'C6', 2], [2, 'Bb5', 1], [3, 'A5', 1], [4, 'G5', 2], [6, 'E5', 2], [8, 'C5', 2], [10, 'E5', 1], [11, 'G5', 1], [12, 'Bb5', 2], [14, 'A5', 1], [15, 'G5', 1]],
  [[0, 'A5', 2], [2, 'F5', 2], [4, 'C5', 2], [6, 'F5', 1], [7, 'G5', 1], [8, 'A5', 4], [12, 'C5', 1], [13, 'C5', 1], [14, 'D5', 1], [15, 'E5', 1]],
  [[0, 'F5', 2], [2, 'A5', 2], [4, 'D6', 2], [6, 'A5', 2], [8, 'F5', 1], [9, 'G5', 1], [10, 'A5', 2], [12, 'F5', 2], [14, 'D5', 2]],
  [[0, 'D5', 2], [2, 'F5', 2], [4, 'Bb5', 3], [7, 'A5', 1], [8, 'G5', 2], [10, 'F5', 2], [12, 'D5', 2], [14, 'Bb4', 2]],
  [[0, 'C5', 1], [1, 'E5', 1], [2, 'G5', 1], [3, 'C6', 1], [4, 'Bb5', 2], [6, 'G5', 2], [8, 'E5', 2], [10, 'C5', 2], [12, 'G4', 2], [14, 'Bb4', 2]],
  [[0, 'A4', 2], [2, 'C#5', 2], [4, 'E5', 2], [6, 'G5', 2], [8, 'A5', 3], [12, 'E5', 1], [13, 'C#5', 1], [14, 'A4', 2]],
];
const BATTLE_BASS = [
  [[0, 'D3', 2], [8, 'A2', 2]],
  [[0, 'G2', 2], [8, 'D3', 2]],
  [[0, 'A2', 2], [8, 'E3', 2]],
  [[0, 'D3', 2], [8, 'A2', 2], [12, 'A2', 1], [14, 'C#3', 1]],
  [[0, 'D3', 2], [8, 'A2', 2]],
  [[0, 'G2', 2], [8, 'D3', 2]],
  [[0, 'G2', 2], [8, 'Bb2', 2], [12, 'B2', 2]],
  [[0, 'C3', 2], [8, 'G2', 2], [12, 'G2', 1], [14, 'E2', 1]],
  [[0, 'F2', 2], [8, 'C3', 2]],
  [[0, 'Bb2', 2], [8, 'F2', 2]],
  [[0, 'C3', 2], [8, 'G2', 2]],
  [[0, 'F2', 2], [8, 'C3', 2], [12, 'C3', 1], [14, 'C#3', 1]],
  [[0, 'D3', 2], [8, 'A2', 2]],
  [[0, 'Bb2', 2], [8, 'F2', 2]],
  [[0, 'C3', 2], [8, 'G2', 2]],
  [[0, 'A2', 2], [8, 'E2', 2], [12, 'A2', 1], [14, 'C#3', 1]],
];
function battleStabs() {
  const out = [];
  BATTLE_CH.forEach((ch, b) => {
    out.push([b * 16 + 4, BCH[ch], 1, 1], [b * 16 + 12, BCH[ch], 1, 0.9]);
    if (b >= 8) out.push([b * 16 + 14, BCH[ch], 1, 0.45]);
  });
  return out;
}
const NOFILL = range(0, 16).filter((b) => b !== 7 && b !== 15);
const BATTLE = {
  bpm: 128,
  gain: 1.3,
  steps: 256,
  loop: true,
  swing: 0,
  echo: { time: 0.35, fb: 0.2, wet: 0.45 },
  parts: [
    { i: 'toy', v: 1, send: 0.15, n: bars(BATTLE_LEAD) },
    { i: 'pizz', v: 1, n: bars(BATTLE_BASS) },
    { i: 'stab', v: 1, layer: 1, n: battleStabs() },
    { i: 'kick', v: 0.8, layer: 1, n: perc(range(0, 16), [[0, 1], [8, 0.85]]) },
    { i: 'snare', v: 0.8, layer: 1, n: [...perc(NOFILL, [[4, 0.9], [12, 1]]), ...perc([7, 15], [[4, 0.9], [12, 0.55], [13, 0.6], [14, 0.75], [15, 0.95]])] },
    { i: 'hat', v: 1, layer: 1, n: perc(range(0, 16), [[0, 0.35], [2, 0.7], [4, 0.35], [6, 0.7], [8, 0.35], [10, 0.7], [12, 0.35], [14, 0.7]]) },
    { i: 'shaker', v: 0.8, layer: 2, n: perc(range(0, 16), [[1, 0.3], [3, 0.4], [5, 0.3], [7, 0.4], [9, 0.3], [11, 0.4], [13, 0.3], [15, 0.4]]) },
    { i: 'crash', v: 0.6, layer: 2, n: [[0, 0, 1, 0.8], [128, 0, 1, 1]] },
  ],
  hit: 'crash',
};

/*
 * ---- SEASONAL BATTLE TRACKS ----
 * All four share one 34-bar form: a 2-bar intro heard once, then a 32-bar loop
 *   A (8) · A' (8, new ending) · B (8, legato contrast) · C (4, half-time breakdown) · T (4, build back to A).
 * Layers (Sound.intensity): 0 = lead, bass, light texture · 1 = drums, chords, counter-melody ·
 * 2 = extra percussion, crashes, lead octave doubling.
 */
const SEC = { intro: [0, 1], a: range(2, 18), b: range(18, 26), c: range(26, 30), t: range(30, 34), loop: range(2, 34) };
const FILLS = [9, 17, 25]; // last bar of A, A', B
const CRASH_BARS = [2, 10, 18, 30];
const notIn = (list, ex) => list.filter((b) => ex.indexOf(b) < 0);
const EIGHTHS = [0, 2, 4, 6, 8, 10, 12, 14];
const HAT8 = EIGHTHS.map((s) => [s, s % 4 ? 0.7 : 0.35]);
const HAT16 = range(0, 16).map((s) => [s, s % 2 ? 0.25 : s % 4 ? 0.5 : 0.35]);
const FILL = [[4, 0.9], [10, 0.5], [12, 0.6], [13, 0.65], [14, 0.8], [15, 0.95]];
const ROLL = [[0, 0.35], [2, 0.4], [4, 0.45], [6, 0.5], [8, 0.55], [9, 0.55], [10, 0.62], [11, 0.66], [12, 0.74], [13, 0.8], [14, 0.88], [15, 1]];
/** The shared drum kit for one track: o = { kick, snare, hat } patterns for the main sections. */
function kit(o) {
  const main = notIn([...SEC.a, ...SEC.b], FILLS);
  return [
    { i: 'kick', v: o.kv || 0.8, layer: 1, tight: 1, n: [...perc([0], [[0, 1]]), ...perc([1, ...main, ...FILLS], o.kick), ...perc(SEC.c, [[0, 1], [10, 0.5]]), ...perc(SEC.t, [[0, 1], [4, 0.8], [8, 0.9], [12, 0.8]])] },
    { i: o.sn || 'snare', v: o.sv || 0.7, layer: 1, n: [...perc([1], [[8, 0.5], [10, 0.6], [12, 0.75], [13, 0.8], [14, 0.9], [15, 1]]), ...perc(main, o.snare), ...perc(FILLS, FILL), ...perc(SEC.c, [[12, 0.85]]), ...perc(range(30, 33), [[4, 0.85], [12, 1]]), ...perc([33], ROLL)] },
    { i: 'hat', v: o.hv || 0.8, layer: 1, n: [...perc([...SEC.a, ...SEC.b, ...SEC.t], o.hat || HAT8), ...perc(SEC.c, [[0, 0.4], [4, 0.6], [8, 0.4], [12, 0.6]])] },
    { i: 'crash', v: 0.55, layer: 2, n: perc(CRASH_BARS, [[0, 1]]) },
  ];
}

/* ---- SPRING: bright, bouncy G major, 118 BPM. Uke-pluck lead, glock sparkle, marimba counter ---- */
const SPRING_PROG = prog('G D7 | G C D G Em C A7 D7 | G C D B7 Em C D7 G | C D Bm Em Am D G B7 | Em C G D | C D C D7');
const SPC = ctab({
  G: 'G2 D3 | G3 B3 D4 G4 | G4 B4 D5 B4 | B5 D6',
  C: 'C3 G2 | G3 C4 E4 G4 | E4 G4 C5 G4 | C6 E6',
  D: 'D3 A2 | F#3 A3 D4 F#4 | F#4 A4 D5 A4 | A5 D6',
  D7: 'D3 A2 | F#3 C4 D4 F#4 | F#4 A4 C5 A4 | A5 C6',
  Em: 'E3 B2 | G3 B3 E4 G4 | E4 G4 B4 G4 | G5 B5',
  A7: 'A2 E3 | G3 C#4 E4 A4 | E4 G4 C#5 G4 | C#6 E6',
  B7: 'B2 F#2 | F#3 A3 B3 D#4 | D#4 F#4 A4 F#4 | B5 D#6',
  Bm: 'B2 F#2 | F#3 B3 D4 F#4 | D4 F#4 B4 F#4 | B5 D6',
  Am: 'A2 E3 | A3 C4 E4 A4 | E4 A4 C5 A4 | A5 C6',
});
const SPRING_LEAD = ph(
  '-:16 | -:8 A4 B4 C5 C#5 |' + // intro pickup
  'D5 G5 B5:3 A5:1 G5 D5 E5 G5 | E5 G5 C6:3 B5:1 A5 G5 E5:4 | F#5 A5 D6:3 C6:1 B5 A5 F#5 A5 | G5:3 F#5:1 G5 B5 D5:4 -:2 D5:1 E5:1 |' + // A
  'G5 B5 E6:3 D6:1 B5 G5 E5 G5 | A5 G5 E5 C5 E5 G5 C6:4 | C#6 B5:1 A5:1 G5 E5 C#5 E5 A5 G5 | F#5:3 E5:1 D5 C5 A4 F#4 A4:1 B4:1 C5:1 C#5:1 |' +
  'D5 G5 B5:3 A5:1 G5 D5 E5 G5 | E5 G5 C6:3 B5:1 A5 G5 E5:4 | F#5 A5 D6:3 C6:1 B5 A5 F#5:4 | D#5 F#5 B5:3 A5:1 F#5 D#5 B4 D#5 |' + // A'
  'E5:3 G5:1 B5 E6 D6 B5 G5 E5 | C6:3 B5:1 A5 G5 A5 C6 E6:4 | D6 C6:1 B5:1 A5 F#5 A5 C6 B5 A5 | G5:4 D5 G5 B5:4 -:2 G5:1 A5:1 |' +
  'B5:4 C6 E6:6 D6 C6 | D6:4 A5 F#5:6 E5 F#5 | F#5:4 B5 D6:6 C#6 B5 | B5:6 G5 E5:8 |' + // B
  'C6:4 B5 A5:6 G5 A5 | F#5:4 G5 A5:6 D6 C6 | B5:4 A5 G5:4 D5 G5 B5 | A5 F#5 D#5 F#5 B5:6 -:2 |' +
  'E5 - G5 - B5:4 A5 G5 | E5 - G5 - C6:4 B5 A5 | B5 - A5 - G5:4 F#5 G5 | A5:6 -:2 D5:1 E5:1 F#5:1 G5:1 A5 B5 |' + // C
  'C6 G5 E5 G5 C6 G5 E6:4 | D6 A5 F#5 A5 D6 A5 F#6:4 | E6 D6 C6 B5 A5 G5 F#5 E5 | D5 F#5 A5 C6 B5:1 A5:1 G5:1 F#5:1 E5:1 D5:1 C5:1 C#5:1' // T
);
const BATTLE_SPRING = {
  bpm: 118,
  gain: 1.12,
  steps: 34 * 16,
  intro: 32,
  loop: true,
  swing: 0.06,
  hum: 0.07,
  jit: 0.004,
  rev: 0.6,
  echo: { beats: 0.75, fb: 0.22, wet: 0.35 },
  hit: 'crash',
  parts: [
    // layer 0
    { i: 'pluck', v: 1, send: 0.22, n: SPRING_LEAD },
    { i: 'sbass', v: 0.62, n: [...comp(SPRING_PROG, SPC, [0, 1, ...SEC.a, ...SEC.b], [[0, 'r', 3, 1], [6, 'r', 1, 0.55], [8, 'f', 3, 0.9], [12, 'o', 2, 0.6], [14, 'f', 2, 0.6]]), ...comp(SPRING_PROG, SPC, SEC.c, [[0, 'r', 6, 1], [8, 'f', 6, 0.8]]), ...comp(SPRING_PROG, SPC, SEC.t, EIGHTHS.map((s) => [s, s % 4 ? 'o' : s === 12 ? 'f' : 'r', 2, s % 4 ? 0.6 : 0.9]))] },
    { i: 'glock', v: 0.65, send: 0.35, n: [...ph('G5 B5 D6 G6:6 -:4'), ...comp(SPRING_PROG, SPC, [...SEC.a, ...SEC.b], [[3, 'h.0', 2, 0.7], [11, 'h.1', 2, 0.6]]), ...comp(SPRING_PROG, SPC, SEC.c, [[2, 'h.0', 2, 0.8], [6, 'h.1', 2, 0.7]])] },
    { i: 'shaker', v: 1.6, n: perc(SEC.loop, [[2, 0.5], [6, 0.4], [10, 0.5], [14, 0.4]]) },
    { i: 'pad', v: 0.5, send: 0.3, n: comp(SPRING_PROG, SPC, SEC.c, [[0, 'v', 16, 1]]) },
    // layer 1
    { i: 'uke', v: 0.6, layer: 1, n: [...comp(SPRING_PROG, SPC, [0, 1, ...SEC.a, ...SEC.b], [[0, 'v', 2, 0.8], [4, 'v', 1, 0.5], [6, 'v', 2, 0.7], [10, 'v', 2, 0.6], [12, 'v', 1, 0.5], [14, 'v', 2, 0.7]]), ...comp(SPRING_PROG, SPC, SEC.c, [[0, 'v', 8, 0.7], [8, 'v', 8, 0.55]]), ...comp(SPRING_PROG, SPC, SEC.t, EIGHTHS.map((s) => [s, 'v', 2, s % 4 ? 0.5 : 0.75]))] },
    { i: 'mari', v: 0.85, send: 0.15, layer: 1, n: [...comp(SPRING_PROG, SPC, SEC.a, [[2, 'a.0', 2, 0.7], [6, 'a.1', 2, 0.6], [10, 'a.2', 2, 0.75], [14, 'a.3', 2, 0.6]]), ...comp(SPRING_PROG, SPC, [...SEC.b, ...SEC.t], EIGHTHS.map((s, i) => [s, 'a.' + [0, 1, 2, 1, 0, 1, 2, 3][i], 2, s % 4 ? 0.45 : 0.6]))] },
    ...kit({ kick: [[0, 1], [8, 0.85]], snare: [[4, 0.9], [12, 1]] }),
    // layer 2
    { i: 'glock', v: 0.5, send: 0.2, layer: 2, n: oct(SPRING_LEAD, 12) },
    { i: 'clap', v: 1, layer: 2, n: perc([...SEC.a, ...SEC.b, ...SEC.t], [[4, 0.9], [12, 1]]) },
    { i: 'sleigh', v: 0.7, layer: 2, n: perc(SEC.loop, HAT16.filter(([st]) => st % 2)) },
  ],
};

/* ---- SUMMER: sunny calypso in F, 124 BPM. Steelpan lead, syncopated bass, marimba, bongos ---- */
const SUMMER_PROG = prog('F C7 | F Bb C7 F F Dm G7 C7 | F Bb C7 F Dm Gm,C7 F F | Bb C Am Dm Bb C7 F D7 | Gm C Am D7 | Bb C7 Bb,C C7');
const SUC = ctab({
  F: 'F2 C3 | A3 C4 F4 | F4 A4 C5 A4 | A5 C6',
  Bb: 'Bb2 F2 | Bb3 D4 F4 | F4 Bb4 D5 Bb4 | Bb5 D6',
  C7: 'C3 G2 | G3 Bb3 E4 | E4 G4 Bb4 G4 | G5 Bb5',
  C: 'C3 G2 | G3 C4 E4 | E4 G4 C5 G4 | G5 C6',
  Dm: 'D3 A2 | A3 D4 F4 | D4 F4 A4 F4 | F5 A5',
  G7: 'G2 D3 | B3 D4 F4 | D4 F4 B4 F4 | B5 D6',
  Am: 'A2 E3 | A3 C4 E4 | E4 A4 C5 A4 | A5 C6',
  Gm: 'G2 D3 | Bb3 D4 G4 | D4 G4 Bb4 G4 | Bb5 D6',
  D7: 'D3 A2 | F#3 C4 D4 | D4 F#4 A4 C5 | F#5 A5',
});
const SUMMER_LEAD = ph(
  '-:8 C5:1 D5:1 E5:1 F5:1 G5:1 A5:1 Bb5:1 B5:1 | C6:3 A5:3 G5 E5:3 C5:3 -:2 |' + // intro run
  'A5:3 F5:3 A5 C6:3 A5:3 F5 | D6:3 Bb5:3 F5 G5 A5 Bb5:4 | C6:3 G5:3 E5 G5 Bb5 A5 G5 | A5:4 F5 C5 F5:6 -:2 |' + // A
  'C5 F5:1 G5:1 A5 C6:3 D6:3 C6 A5 | D6:3 C6:3 A5 F5:3 D5:3 F5 | G5:3 F5:1 G5 B5 D6:3 B5:3 G5 | C6 Bb5 G5 E5 C5:4 -:2 C5:1 E5:1 |' +
  'A5:3 F5:3 A5 C6:3 A5:3 F5 | D6:3 Bb5:3 F5 G5 A5 Bb5:4 | C6:3 G5:3 E5 G5 Bb5 A5 G5 | A5 C6 F6:4 C6 A5 F5:4 |' + // A'
  'F5:3 A5:3 D6 C6 A5 F5 D5 | G5:3 Bb5:3 D6 C6:3 Bb5:3 G5 | A5:3 G5:3 F5:4 -:2 F5:1 G5:1 A5 | F5:4 -:4 D5 F5 G5 A5 |' +
  'Bb5:6 A5 Bb5 D6:6 | C6:6 Bb5 A5 G5:6 | A5:6 G5 A5 C6:6 | D6:4 C6 A5 F5:6 -:2 |' + // B
  'F5 Bb5 D6:4 F6:4 D6 Bb5 | E6:4 D6 C6 Bb5:4 G5:4 | A5:3 C6:3 F6 E6 D6 C6 A5 | F#5:3 A5:3 C6 D6:6 -:2 |' +
  'G5 -:1 G5:1 Bb5 - D6:4 -:4 | E6 -:1 E6:1 D6 - C6:4 -:4 | C6 -:1 C6:1 A5 - E5:4 -:4 | F#5 -:1 F#5:1 A5 - C6 D6 C6 A5 |' + // C
  'D6:3 Bb5:3 F5 D6:3 Bb5:3 F5 | E6:3 C6:3 G5 E6:3 C6:3 G5 | F6:3 D6:3 Bb5 G6:3 E6:3 C6 | Bb5 G5 E5 C5 -:4 C5:1 E5:1 G5:1 Bb5:1' // T
);
const CALYPSO_BASS = [[0, 'r', 3, 1], [6, 'f', 2, 0.8], [8, 'r', 3, 0.9], [11, 'f', 1, 0.55], [12, 'o', 2, 0.7], [14, 'f', 2, 0.65]];
const BATTLE_SUMMER = {
  bpm: 124,
  gain: 1.06,
  steps: 34 * 16,
  intro: 32,
  loop: true,
  swing: 0.05,
  hum: 0.07,
  jit: 0.004,
  rev: 0.55,
  echo: { beats: 0.75, fb: 0.2, wet: 0.35 },
  hit: 'crash',
  parts: [
    // layer 0
    { i: 'steel', v: 1, send: 0.22, n: SUMMER_LEAD },
    { i: 'sbass', v: 0.62, n: [...comp(SUMMER_PROG, SUC, [0, 1, ...SEC.a, ...SEC.b], CALYPSO_BASS), ...comp(SUMMER_PROG, SUC, SEC.c, [[0, 'r', 6, 1], [10, 'f', 2, 0.7], [12, 'r', 4, 0.8]]), ...comp(SUMMER_PROG, SUC, SEC.t, [[0, 'r', 2, 1], [3, 'r', 1, 0.5], [4, 'f', 2, 0.85], [6, 'o', 2, 0.6], [8, 'r', 2, 0.95], [11, 'r', 1, 0.5], [12, 'f', 2, 0.85], [14, 'o', 2, 0.65]])] },
    { i: 'shaker', v: 1.5, n: perc(SEC.loop, [[0, 0.35], [2, 0.6], [3, 0.2], [4, 0.35], [6, 0.6], [7, 0.2], [8, 0.35], [10, 0.6], [11, 0.2], [12, 0.35], [14, 0.6], [15, 0.25]]) },
    { i: 'glock', v: 0.45, send: 0.35, n: comp(SUMMER_PROG, SUC, SEC.c, [[10, 'h.0', 2, 0.7], [12, 'h.1', 2, 0.7]]) },
    { i: 'pad', v: 0.55, send: 0.3, n: comp(SUMMER_PROG, SUC, SEC.c, [[0, 'v', 16, 1]]) },
    // layer 1
    { i: 'uke', v: 0.6, layer: 1, n: [...comp(SUMMER_PROG, SUC, [...SEC.a, ...SEC.b], [[2, 'v', 1, 0.7], [3, 'v', 1, 0.4], [6, 'v', 2, 0.75], [10, 'v', 1, 0.7], [11, 'v', 1, 0.4], [14, 'v', 2, 0.75]]), ...comp(SUMMER_PROG, SUC, SEC.c, [[0, 'v', 8, 0.6], [8, 'v', 8, 0.5]]), ...comp(SUMMER_PROG, SUC, SEC.t, EIGHTHS.map((s) => [s, 'v', 2, s % 4 ? 0.7 : 0.5]))] },
    { i: 'mari', v: 0.85, send: 0.15, layer: 1, n: [...comp(SUMMER_PROG, SUC, SEC.a, [[2, 'a.0', 2, 0.6], [5, 'a.1', 1, 0.5], [6, 'a.2', 2, 0.65], [10, 'a.1', 2, 0.6], [13, 'a.2', 1, 0.5], [14, 'a.3', 2, 0.6]]), ...comp(SUMMER_PROG, SUC, [...SEC.b, ...SEC.t], EIGHTHS.map((s, i) => [s, 'a.' + [0, 1, 2, 3, 2, 1, 0, 1][i], 2, s % 4 ? 0.45 : 0.6]))] },
    ...kit({ kick: [[0, 1], [8, 0.9]], sn: 'rim', sv: 1.1, snare: [[4, 0.8], [12, 1], [14, 0.4]] }),
    { i: 'snare', v: 0.6, layer: 1, n: perc(FILLS, [[12, 0.6], [13, 0.65], [14, 0.8], [15, 0.95]]) },
    // layer 2
    { i: 'pluck', v: 0.4, layer: 2, n: oct(SUMMER_LEAD, -12) },
    { i: 'bongo', v: 0.8, layer: 2, n: perc(SEC.loop, [[2, 0.7, 'A4'], [3, 0.5, 'A4'], [6, 0.8, 'E4'], [10, 0.7, 'A4'], [11, 0.5, 'A4'], [14, 0.8, 'E4'], [15, 0.5, 'A4']]) },
    { i: 'sleigh', v: 0.5, layer: 2, n: perc(SEC.loop, EIGHTHS.map((s) => [s, s % 4 ? 0.8 : 0.4])) },
  ],
};

/* ---- AUTUMN: folksy, sneaky A minor / C major, 112 BPM. Accordion lead, pizzicato bass, woodblock ---- */
const AUTUMN_PROG = prog('Am E7 | Am E7 Am E7 Am Dm E7 Am | Am E7 Am G7 C Dm E7 Am | F G C Am Dm G7 C E7 | Dm Am Dm E7 | F E7 F E7');
const AUC = ctab({
  Am: 'A2 E2 | C4 E4 A4 | A3 C4 E4 C4',
  E7: 'E2 B2 | B3 D4 G#4 | G#3 B3 D4 B3',
  Dm: 'D3 A2 | A3 D4 F4 | F3 A3 D4 A3',
  G7: 'G2 D3 | B3 D4 F4 | G3 B3 D4 F4',
  C: 'C3 G2 | C4 E4 G4 | G3 C4 E4 C4',
  F: 'F2 C3 | A3 C4 F4 | A3 C4 F4 C4',
  G: 'G2 D3 | B3 D4 G4 | G3 B3 D4 B3',
});
const AUTUMN_LEAD = ph(
  '-:8 E4:1 -:1 E4:1 -:1 E4:1 F4:1 F#4:1 G#4:1 | B4:1 -:1 B4:1 -:1 G#4 - E4 - D5:1 C5:1 B4:1 G#4:1 |' + // intro tiptoe
  'A4:1 -:1 C5:1 -:1 E5 - D#5:1 E5:1 F5:1 E5:1 C5 A4 | G#4:1 -:1 B4:1 -:1 D5 - C#5:1 D5:1 E5:1 D5:1 B4 G#4 | A4:1 -:1 C5:1 -:1 E5 A5 G#5:1 A5:1 B5:1 A5:1 E5 C5 | B4 D5 G#4 B4 E4:4 - E5:1 D#5:1 |' + // A
  'E5:3 C5:1 A4 C5 E5 A5 G#5 A5 | F5:3 D5:1 A4 D5 F5 A5 G#5:1 A5:1 F5 | E5 D5:1 C5:1 B4 G#4 E4 G#4 B4 D5 | A4:4 - E4:1 -:1 A4:1 -:1 C5:1 -:1 E5 - |' +
  'A4:1 -:1 C5:1 -:1 E5 - D#5:1 E5:1 F5:1 E5:1 C5 A4 | G#4:1 -:1 B4:1 -:1 D5 - C#5:1 D5:1 E5:1 D5:1 B4 G#4 | A4:1 -:1 C5:1 -:1 E5 A5 G#5:1 A5:1 B5:1 A5:1 E5 C5 | B4 D5 G5 F5 D5:4 - B4:1 G4:1 |' + // A'
  'C5:1 -:1 E5:1 -:1 G5 - F#5:1 G5:1 A5:1 G5:1 E5 C5 | D5:1 -:1 F5:1 -:1 A5 - G#5:1 A5:1 B5:1 A5:1 F5 D5 | B4 D5 E5 G#5 B5:3 A5:1 G#5 E5 | A5:4 E5 C5 A4:4 - G4:1 G#4:1 |' +
  'A4 C5 F5:6 E5 F5 A5 | G5:6 F5 E5 D5 B4:4 | C5 E5 G5:6 F5 G5 C6 | A5:6 G5 E5 C5 A4:4 |' + // B
  'D5 F5 A5:6 G5 F5 A5 | B5:6 A5 G5 F5 D5:4 | E5 G5 C6:4 B5 G5 E5:4 | G#5 E5 D5 B4 G#4:4 - E4:1 -:1 |' +
  'D5:1 -:3 E5:1 -:1 F5:1 -:3 F#5:1 -:1 G5:1 -:1 G#5:1 -:1 | A5 - E5:1 -:1 C5:1 -:1 A4 -:6 | D5:1 -:3 F5:1 -:1 A5:1 -:3 G#5:1 -:1 A5:1 -:1 F5:1 -:1 | E5 - D5:1 -:1 B4:1 -:1 G#4 - G#4:1 A4:1 B4:1 C5:1 |' + // C
  'C5 F5 A5 C6 A5 F5 C5 A4 | B4 E5 G#5 B5 G#5 E5 B4 G#4 | A4:1 C5:1 F5:1 A5:1 C6:4 A5:1 F5:1 C5:1 A4:1 F4 - | G#4:1 B4:1 E5:1 G#5:1 B5:4 - B4:1 -:1 G#4:1 -:1 E4:1 G#4:1' // T
);
const BATTLE_AUTUMN = {
  bpm: 112,
  gain: 1.25,
  steps: 34 * 16,
  intro: 32,
  loop: true,
  swing: 0.1,
  hum: 0.08,
  jit: 0.005,
  rev: 0.65,
  echo: { beats: 0.5, fb: 0.18, wet: 0.3 },
  hit: 'crash',
  parts: [
    // layer 0
    { i: 'reed', v: 1.15, send: 0.2, n: AUTUMN_LEAD },
    { i: 'upright', v: 1, n: [...comp(AUTUMN_PROG, AUC, [0, 1, ...SEC.a], [[0, 'r', 2, 1], [8, 'f', 2, 0.85], [14, 'f', 1, 0.45]]), ...comp(AUTUMN_PROG, AUC, SEC.b, [[0, 'r', 2, 1], [4, 'o', 2, 0.7], [8, 'f', 2, 0.85], [12, 'o', 2, 0.65]]), ...comp(AUTUMN_PROG, AUC, SEC.c, [[0, 'r', 1, 1], [4, 'r', 1, 0.6], [8, 'f', 1, 0.8], [12, 'f', 1, 0.6]]), ...comp(AUTUMN_PROG, AUC, SEC.t, EIGHTHS.map((s) => [s, s % 4 ? 'o' : s === 12 ? 'f' : 'r', 2, s % 4 ? 0.6 : 0.9]))] },
    { i: 'pad', v: 0.55, send: 0.3, n: comp(AUTUMN_PROG, AUC, SEC.c, [[0, 'v', 16, 1]]) },
    { i: 'block', v: 0.9, n: [...perc([...SEC.a, ...SEC.b, ...SEC.t], [[4, 0.55, 'B5'], [12, 0.5, 'F#5']]), ...perc(SEC.c, [[6, 0.6, 'B5'], [10, 0.5, 'F#5'], [14, 0.6, 'B5']])] },
    // layer 1
    { i: 'reed', v: 0.85, layer: 1, n: [...comp(AUTUMN_PROG, AUC, [0, 1, ...SEC.a], [[4, 'v', 1, 0.8], [12, 'v', 1, 0.8]]), ...comp(AUTUMN_PROG, AUC, SEC.b, [[2, 'v', 1, 0.55], [4, 'v', 2, 0.8], [10, 'v', 1, 0.55], [12, 'v', 2, 0.8]]), ...comp(AUTUMN_PROG, AUC, SEC.c, [[4, 'v', 1, 0.6]]), ...comp(AUTUMN_PROG, AUC, SEC.t, EIGHTHS.map((s) => [s + 1, 'v', 1, 0.6]))] },
    { i: 'pluck', v: 0.7, send: 0.15, layer: 1, n: [...comp(AUTUMN_PROG, AUC, SEC.a, [[2, 'a.0', 1, 0.7], [6, 'a.1', 1, 0.6], [10, 'a.2', 1, 0.7], [14, 'a.3', 1, 0.6]]), ...comp(AUTUMN_PROG, AUC, [...SEC.b, ...SEC.t], EIGHTHS.map((s, i) => [s, 'a.' + [0, 1, 2, 3, 2, 1, 0, 1][i], 2, s % 4 ? 0.45 : 0.6]))] },
    ...kit({ kick: [[0, 1], [8, 0.85]], snare: [[4, 0.75], [12, 0.9]], sv: 0.55, hv: 0.6 }),
    // layer 2
    { i: 'toy', v: 0.45, send: 0.15, layer: 2, n: oct(AUTUMN_LEAD, 12) },
    { i: 'sleigh', v: 0.6, layer: 2, n: perc(SEC.loop, EIGHTHS.map((s) => [s, s % 4 ? 0.8 : 0.45])) },
    { i: 'clap', v: 0.9, layer: 2, n: perc([...SEC.a, ...SEC.b], [[4, 0.8], [12, 1]]) },
  ],
};

/* ---- WINTER: crisp, sparkly D major, 108 BPM. Celesta lead, soft pads, sleigh bells, harp-pluck arps ---- */
const WINTER_PROG = prog('D A7 | D Bm G A D Bm Em A7 | D F#m G A Bm G A7 D | G A F#m Bm Em A7 D D7 | G Gm D B7 | Em A7 G A7');
const WIC = ctab({
  D: 'D3 A2 | A3 D4 F#4 | D4 F#4 A4 D5',
  A: 'A2 E3 | A3 C#4 E4 | A3 C#4 E4 A4',
  A7: 'A2 E3 | G3 C#4 E4 | A3 C#4 E4 G4',
  Bm: 'B2 F#2 | B3 D4 F#4 | B3 D4 F#4 B4',
  G: 'G2 D3 | B3 D4 G4 | G3 B3 D4 G4',
  Em: 'E2 B2 | B3 E4 G4 | B3 E4 G4 B4',
  'F#m': 'F#2 C#3 | A3 C#4 F#4 | F#3 A3 C#4 F#4',
  D7: 'D3 A2 | C4 F#4 A4 | D4 F#4 A4 C5',
  Gm: 'G2 D3 | Bb3 D4 G4 | G3 Bb3 D4 G4',
  B7: 'B2 F#2 | A3 D#4 F#4 | B3 D#4 F#4 A4',
});
const WINTER_LEAD = ph(
  'A6:1 F#6:1 D6:1 A5:1 F#5:1 D5:1 A4 -:8 | -:4 E5 - A4 C#5 E5 G5 |' + // intro twinkle
  'F#5:3 A5:1 D6 A5 F#5 E5 D5 F#5 | F#5:3 D5:1 B4 D5 F#5:4 E5 D5 | G5:3 B5:1 D6 B5 G5 F#5 E5 G5 | A5:6 G5 E5:4 - C#5:1 E5:1 |' + // A
  'F#5:3 A5:1 D6 F#6 E6 D6 A5 F#5 | B5:3 A5:1 F#5 D5 B4:4 C#5 D5 | E5 G5 B5 E6 D6 B5 G5 E5 | C#6:4 B5 A5 G5 E5 C#5 A4 |' +
  'F#5:3 A5:1 D6 A5 F#5 E5 D5 F#5 | F#5:3 C#5:1 A4 C#5 F#5 A5 F#5 E5 | G5:3 B5:1 D6 B5 G5 F#5 E5 G5 | A5:3 C#6:1 E6 C#6 A5:4 - A5:1 B5:1 |' + // A'
  'B5:3 C#6:1 D6 F#6 E6 D6 C#6 B5 | D6:3 B5:1 G5 B5 D6 G6:4 F#6 | E6 C#6 A5 G5 E5 G5 C#6 E6 | D6:4 A5 F#5 D5:4 - D5:1 E5:1 |' +
  'D5 G5 B5:8 A5 G5 | A5 C#6 E6:8 D6 C#6 | C#6:6 A5 F#5:6 E5 | F#5:4 B5:4 D6:6 C#6 |' + // B
  'B5 G5 E5:4 G5 B5 E6:4 | E6:4 C#6 A5 G5:4 E5:4 | F#5 A5 D6:6 F#6 E6 D6 | C6:4 A5 F#5 D5:4 -:4 |' +
  'B5:6 A5 G5:8 | Bb5:6 A5 G5:8 | F#5:4 A5:4 D6:8 | D#6:4 C#6 B5 A5:4 F#5:4 |' + // C
  'E5 G5 B5 E6 B5 G5 E5 G5 | C#5 E5 A5 C#6 A5 E5 C#5 E5 | D5 G5 B5 D6 G6:4 F#6 E6 | C#6 A5 E5 C#5 A4 C#5 E5 G5' // T
);
const BATTLE_WINTER = {
  bpm: 108,
  gain: 1.06,
  steps: 34 * 16,
  intro: 32,
  loop: true,
  swing: 0,
  hum: 0.07,
  jit: 0.004,
  rev: 0.7,
  echo: { beats: 0.75, fb: 0.25, wet: 0.4 },
  hit: 'crash',
  parts: [
    // layer 0
    { i: 'celesta', v: 1, send: 0.28, n: WINTER_LEAD },
    { i: 'sbass', v: 0.62, n: [...comp(WINTER_PROG, WIC, [0, 1, ...SEC.a], [[0, 'r', 3, 1], [3, 'r', 1, 0.5], [6, 'f', 2, 0.8], [8, 'r', 3, 0.9], [11, 'r', 1, 0.5], [14, 'f', 2, 0.75]]), ...comp(WINTER_PROG, WIC, SEC.b, [[0, 'r', 4, 1], [6, 'f', 2, 0.7], [8, 'o', 4, 0.85], [14, 'f', 2, 0.6]]), ...comp(WINTER_PROG, WIC, SEC.c, [[0, 'r', 8, 1], [8, 'f', 8, 0.8]]), ...comp(WINTER_PROG, WIC, SEC.t, EIGHTHS.map((s) => [s, s % 4 ? 'o' : s === 12 ? 'f' : 'r', 2, s % 4 ? 0.6 : 0.9]))] },
    { i: 'pad', v: 0.6, send: 0.3, n: comp(WINTER_PROG, WIC, range(0, 34), [[0, 'v', 16, 1]]) },
    { i: 'sleigh', v: 0.8, n: perc(SEC.loop, [[0, 0.45], [4, 0.6], [8, 0.45], [12, 0.6]]) },
    // layer 1
    { i: 'sleigh', v: 0.8, layer: 1, n: perc([...SEC.a, ...SEC.b, ...SEC.t], [[2, 0.6], [6, 0.55], [10, 0.6], [14, 0.55]]) },
    { i: 'pluck', v: 0.6, send: 0.2, layer: 1, n: [...comp(WINTER_PROG, WIC, SEC.a, EIGHTHS.map((s, i) => [s, 'a.' + [0, 1, 2, 3, 2, 1, 2, 1][i], 2, s % 4 ? 0.45 : 0.65])), ...comp(WINTER_PROG, WIC, SEC.b, [[0, 'a.0', 3, 0.65], [3, 'a.1', 3, 0.5], [6, 'a.2', 2, 0.55], [8, 'a.3', 3, 0.6], [11, 'a.2', 3, 0.5], [14, 'a.1', 2, 0.5]]), ...comp(WINTER_PROG, WIC, SEC.t, EIGHTHS.map((s, i) => [s, 'a.' + [0, 1, 2, 3, 0, 1, 2, 3][i], 2, 0.4 + i * 0.05]))] },
    ...kit({ kick: [[0, 1], [8, 0.85], [10, 0.35]], snare: [[4, 0.85], [12, 1]], sv: 0.65 }),
    // layer 2
    { i: 'glock', v: 0.48, send: 0.2, layer: 2, n: oct(WINTER_LEAD, 12) },
    { i: 'hat', v: 0.6, layer: 2, n: perc(SEC.loop, HAT16) },
    { i: 'timp', v: 0.6, layer: 2, n: [...comp(WINTER_PROG, WIC, CRASH_BARS, [[0, 'r', 2, 1]]), ...comp(WINTER_PROG, WIC, [33], [[8, 'r', 1, 0.6], [12, 'r', 1, 0.8], [14, 'r', 1, 1]])] },
  ],
};

/* ---- VICTORY: ~4 s brassy fanfare, no loop ---- */
const VICTORY = {
  bpm: 120,
  gain: 0.9,
  steps: 32,
  loop: false,
  swing: 0,
  tail: 1.2,
  echo: { time: 0.25, fb: 0.2, wet: 0.35 },
  parts: [
    {
      i: 'brass', v: 1, send: 0.2,
      n: [[0, 'G4', 1], [1, 'C5', 1], [2, 'E5', 1], [3, 'G5', 3], [6, 'E5', 1], [7, 'G5', 1], [8, 'A5', 3], [11, 'A5', 1], [12, 'B5', 2], [14, 'B5', 1], [15, 'D6', 1], [16, 'C6', 12]],
    },
    {
      i: 'brass', v: 0.5,
      n: [[3, 'C4 E4 G4', 3], [6, 'C4 E4 G4', 2], [8, 'C4 F4 A4', 3], [11, 'C4 F4 A4', 1], [12, 'D4 G4 B4', 2], [14, 'D4 G4 B4', 2], [16, 'C4 E4 G4 C5', 12]],
    },
    { i: 'tuba', v: 1, n: [[0, 'C3', 3], [3, 'C3', 3], [8, 'F2', 4], [12, 'G2', 4], [16, 'C3', 12]] },
    { i: 'timp', v: 1, n: [[0, 'C3', 1, 0.7], [3, 'C3', 1, 1], [8, 'C3', 1, 0.8], [12, 'G2', 1, 0.8], [14, 'G2', 1, 0.6], [15, 'G2', 1, 0.8], [16, 'C3', 1, 1.1]] },
    { i: 'snare', v: 0.5, n: [[12, 0, 1, 0.4], [13, 0, 1, 0.5], [14, 0, 1, 0.6], [15, 0, 1, 0.8]] },
    { i: 'crash', v: 1, n: [[16, 0, 1, 1]] },
    { i: 'glock', v: 1, send: 0.3, n: [[16, 'E6', 2], [17, 'G6', 2], [18, 'C7', 4], [20, 'G6', 2], [21, 'C7', 6]] },
  ],
};

const TRACKS = {
  menu: MENU,
  battle: BATTLE,
  battle_spring: BATTLE_SPRING,
  battle_summer: BATTLE_SUMMER,
  battle_autumn: BATTLE_AUTUMN,
  battle_winter: BATTLE_WINTER,
  victory: VICTORY,
};

function toHz(n) {
  if (typeof n === 'number') return n > 0 ? mtof(n) : 0;
  if (typeof n !== 'string') return 0;
  return n.indexOf(' ') >= 0 ? n.split(' ').map((x) => mtof(nm(x))) : mtof(nm(n));
}
(function compileTracks() {
  for (const k in TRACKS) {
    const T = TRACKS[k];
    T.sd = 60 / T.bpm / 4;
    T.ev = new Array(T.steps);
    T.layered = T.parts.some((p) => p.layer);
    if (T.echo && T.echo.beats) T.echo.time = (T.echo.beats * 60) / T.bpm;
    T.parts.forEach((part, pi) => {
      part.n.forEach(([s, n, len, vel]) => {
        if (s < 0 || s >= T.steps) return;
        // humanize: small velocity wobble + timing jitter, hashed from (part, step) so every loop matches
        (T.ev[s] || (T.ev[s] = [])).push({
          i: part.i,
          f: toHz(n),
          len: len || 1,
          vel: (vel != null ? vel : 1) * (part.v != null ? part.v : 1) * (1 + hum(pi, s) * (T.hum || 0)),
          send: part.send || 0,
          l: part.layer || 0,
          p: pi,
          dt: part.tight ? 0 : hum(pi + 97, s) * (T.jit || 0),
        });
      });
    });
  }
})();

/* ------------------------------------------------------------------------ */
/* Music player / scheduler                                                  */
/* ------------------------------------------------------------------------ */

function makePlayer(ch, name, startTime, lvl = musicLvl) {
  const c = ch.c;
  const def = TRACKS[name];
  const bus = c.createGain();
  bus.gain.value = 0;
  bus.connect(ch.music);
  // the reverb feed has its own fader so a crossfade also fades what goes into the shared convolver
  const rvBus = c.createGain();
  rvBus.gain.value = 0;
  rvBus.connect(ch.mRev || ch.music);
  const rv = c.createGain();
  rv.gain.value = def.rev || 0;
  rv.connect(rvBus);
  const shelf = c.createBiquadFilter();
  shelf.type = 'highshelf';
  shelf.frequency.value = 3200;
  shelf.gain.value = 0;
  shelf.connect(bus);
  const e = def.echo || {};
  const dIn = c.createGain();
  const dl = c.createDelay(1.5);
  dl.delayTime.value = e.time || 0.3;
  const fb = c.createGain();
  fb.gain.value = e.fb != null ? e.fb : 0.25;
  const dlp = c.createBiquadFilter();
  dlp.type = 'lowpass';
  dlp.frequency.value = 2400;
  const wet = c.createGain();
  wet.gain.value = e.wet != null ? e.wet : 0.4;
  dIn.connect(dl);
  dl.connect(dlp);
  dlp.connect(fb);
  fb.connect(dl);
  dlp.connect(wet);
  wet.connect(bus);
  const fx = [bus, rvBus, rv, shelf, dIn, dl, fb, dlp, wet];
  // per-layer dry + send buses: intensity ramps these, notes are never cut
  const lay = [];
  for (let k = 0; k < LAYERS; k++) {
    const dry = c.createGain();
    dry.connect(shelf);
    const snd = c.createGain();
    snd.connect(dIn);
    snd.connect(rv);
    lay.push({ dry, snd, r: { v0: 1, t0: 0, v1: 1, t1: 0 }, on: true, until: 0 });
    fx.push(dry, snd);
  }
  const pl = { name, def, ch, bus, faders: [bus.gain, rvBus.gain], shelf, shelfR: { v0: 0, t0: 0, v1: 0, t1: 0 }, lay, lvl: -1, t0: startTime, fx, step: 0, next: startTime, stopAt: Infinity, ended: false, all: false, only: null };
  setLevel(pl, lvl, startTime, true);
  return pl;
}

/**
 * Ramp params (all following ramp record r) to g over [t, t + dur]. The ramp is anchored at its true
 * value at t, computed from r: a bare linearRamp would start from the previous event (possibly long
 * ago) and jump, and cancelAndHoldAtTime alone adds no anchor when no ramp spans t.
 */
function rampTo(params, r, g, t, dur) {
  const cur = t >= r.t1 ? r.v1 : t <= r.t0 ? r.v0 : r.v0 + ((r.v1 - r.v0) * (t - r.t0)) / (r.t1 - r.t0);
  params.forEach((p) => {
    holdParam(p, t);
    p.setValueAtTime(cur, t);
    p.linearRampToValueAtTime(g, t + dur);
  });
  r.v0 = cur;
  r.t0 = t;
  r.v1 = g;
  r.t1 = t + dur;
}

/**
 * Move a player's layer buses to intensity `lvl` at time t (ramped; `instant` for a fresh player).
 * Unlayered tracks (menu, victory) always sit at the normal mix.
 */
function setLevel(pl, lvl, t, instant) {
  const L = pl.def.layered ? lvl : 1;
  if (L === pl.lvl) return;
  const mix = LAYER_MIX[L];
  pl.lay.forEach((ly, k) => {
    const g = mix[k];
    const dur = g > ly.r.v1 ? LAYER_UP : LAYER_DOWN;
    if (instant) {
      ly.dry.gain.value = ly.snd.gain.value = g;
      ly.r = { v0: g, t0: t, v1: g, t1: t };
    } else rampTo([ly.dry.gain, ly.snd.gain], ly.r, g, t, dur);
    ly.on = g > 0;
    ly.until = instant ? 0 : t + dur + 0.05;
  });
  if (instant) {
    pl.shelf.gain.value = LAYER_SHELF[L];
    pl.shelfR = { v0: LAYER_SHELF[L], t0: t, v1: LAYER_SHELF[L], t1: t };
  } else rampTo([pl.shelf.gain], pl.shelfR, LAYER_SHELF[L], t, LAYER_DOWN);
  // a big moment: the band answers with a crash on the next beat
  if (!instant && L === 2 && pl.lvl < 2 && pl.def.hit && INST[pl.def.hit]) {
    const beat = pl.def.sd * 4;
    const at = pl.t0 + Math.ceil((t + 0.03 - pl.t0) / beat) * beat;
    INST[pl.def.hit](new Voice(pl.ch, pl.lay[0].dry, at, 1, null), 0, beat, 0.75);
  }
  pl.lvl = L;
}

function playStep(pl, s, time) {
  const evs = pl.def.ev[s];
  if (!evs) return;
  for (let i = 0; i < evs.length; i++) {
    const e = evs[i];
    const fn = INST[e.i];
    if (!fn) continue;
    const ly = pl.lay[e.l];
    const t = time + e.dt;
    // a muted layer schedules nothing once its fade-out is over (saves voices while calm)
    if (!pl.all && !ly.on && t > ly.until) continue;
    if (pl.only && pl.only.indexOf(e.p) < 0) continue;
    const v = new Voice(pl.ch, ly.dry, t, 1, null);
    fn(v, e.f, e.len * pl.def.sd, e.vel);
    if (e.send) {
      const sg = v.gain(e.send);
      v.out.connect(sg);
      sg.connect(ly.snd);
    }
  }
}

/** Schedule every step of `pl` whose time falls before `horizon`. */
function advance(pl, horizon, t) {
  const def = pl.def;
  const sd = def.sd;
  if (pl.next < t - 0.08) {
    // fell behind (throttled timer / background tab): skip ahead, keep musical position
    const skip = Math.ceil((t - pl.next) / sd);
    pl.step += skip;
    pl.next += skip * sd;
  }
  while (!pl.ended && pl.next < horizon && pl.next < pl.stopAt) {
    if (pl.step >= def.steps) {
      // loop back past the intro (heard once)
      if (def.loop) pl.step = (def.intro || 0) + ((pl.step - (def.intro || 0)) % (def.steps - (def.intro || 0)));
      else {
        pl.ended = true;
        pl.stopAt = Math.min(pl.stopAt, pl.next + (def.tail || 1));
        break;
      }
    }
    const s = pl.step;
    playStep(pl, s, pl.next + (s & 1 ? def.swing * sd : 0));
    pl.step++;
    pl.next += sd;
  }
}

function disposePlayer(pl) {
  pl.fx.forEach((n) => quiet(() => n.disconnect()));
  if (pl.name === 'victory' && pl.ended && wantTrack === 'victory') wantTrack = null;
}

function pump() {
  timer = 0;
  if (!ctx || paused) return;
  try {
    const t = ctx.currentTime;
    for (let i = players.length - 1; i >= 0; i--) {
      const pl = players[i];
      advance(pl, t + LOOKAHEAD, t);
      if (t > pl.stopAt + 0.1) {
        players.splice(i, 1);
        disposePlayer(pl);
      }
    }
  } catch (e) {
    /* keep going */
  }
  if (players.length) timer = setTimeout(pump, TICK_MS);
}

function ensureTimer() {
  if (!timer && players.length && ctx && !paused) timer = setTimeout(pump, 0);
}

function holdParam(param, t) {
  if (param.cancelAndHoldAtTime) {
    param.cancelAndHoldAtTime(t);
  } else {
    const cur = param.value;
    param.cancelScheduledValues(t);
    param.setValueAtTime(cur, t);
  }
}

function fadeOutPlayer(pl, dur) {
  const t = ctx.currentTime;
  if (pl.stopAt <= t + dur) return;
  quiet(() =>
    pl.faders.forEach((p) => {
      holdParam(p, t);
      p.linearRampToValueAtTime(0, t + dur);
    })
  );
  pl.stopAt = t + dur + 0.02;
}

/* Recorded music: one tune at a time, crossfaded; the synthesized tracks stand in if it can't load. */
const REC_LEVEL = 1.55; // against the synthesized tracks (both go through the same bus)
const REC_MIX = [[0.72, 2600], [1, 18000], [1.18, 18000]]; // per intensity: fader, low-pass
let recNow = null, recAsk = 0, recWant = null; // recWant: the tune playing or on its way
function recFade(r, dur) {
  if (!r) return;
  const t = ctx.currentTime;
  quiet(() => { holdParam(r.g.gain, t); r.g.gain.linearRampToValueAtTime(0, t + dur); r.src.stop(t + dur + 0.05); });
}
function recLevel(lvl, dur) {
  if (!recNow) return;
  const t = ctx.currentTime, [g, f] = recNow.loops ? REC_MIX[lvl] : REC_MIX[1];
  quiet(() => {
    holdParam(recNow.g.gain, t);
    recNow.g.gain.linearRampToValueAtTime(g * REC_LEVEL, t + dur);
    recNow.lp.frequency.setTargetAtTime(f, t, dur / 3);
  });
}
function switchTo(track) {
  if (!ctx || !chain) return;
  const want = track && musicEnabled ? track : null;
  if (want && want === recWant && /^(menu|battle)/.test(want)) return;
  const ask = ++recAsk, last = recNow, sting = want && !/^(menu|battle)/.test(want);
  recNow = null;
  recWant = want && Rec.hasTune(want) ? want : null;
  recFade(last, sting ? 0.25 : XFADE);
  if (!want || !Rec.hasTune(want)) return switchSynth(track);
  switchSynth(null);
  Rec.tune(ctx, chain.music, want).then((r) => {
    if (ask !== recAsk) return; // something else was asked for meanwhile
    if (!r) { recWant = null; return switchSynth(TRACKS[track] ? track : null); }
    recNow = r;
    r.src.start(ctx.currentTime + 0.03);
    recLevel(musicLvl, sting ? 0.02 : 0.6);
  });
}
function switchSynth(track) {
  if (!ctx || !chain) return;
  const t = ctx.currentTime;
  const live = players.filter((p) => p.stopAt === Infinity);
  if (track && live.length === 1 && live[0].name === track) return; // already playing
  const isFanfare = track === 'victory';
  live.forEach((p) => fadeOutPlayer(p, isFanfare ? 0.35 : XFADE));
  if (track && musicEnabled) {
    const pl = makePlayer(chain, track, t + (isFanfare ? 0.12 : 0.06));
    const lvl = pl.def.gain || 1;
    pl.faders.forEach((p) => {
      p.setValueAtTime(isFanfare ? lvl : 0, t);
      if (!isFanfare) p.linearRampToValueAtTime(lvl, t + XFADE);
    });
    players.push(pl);
  }
  ensureTimer();
}

/* ------------------------------------------------------------------------ */
/* Slingshot stretch creak (persistent nodes while dragging)                  */
/* ------------------------------------------------------------------------ */

function stretchStart() {
  const c = ctx;
  const t = c.currentTime;
  const out = c.createGain();
  out.gain.value = 0;
  out.connect(chain.sfx);
  // creak: low sawtooth pulse train ringing a resonant band-pass (stick-slip rubber)
  const co = c.createOscillator();
  co.type = 'sawtooth';
  co.frequency.value = 24;
  const cbp = c.createBiquadFilter();
  cbp.type = 'bandpass';
  cbp.frequency.value = 800;
  cbp.Q.value = 7;
  const cg = c.createGain();
  cg.gain.value = 0;
  co.connect(cbp);
  cbp.connect(cg);
  cg.connect(out);
  // rubbery friction hiss
  const ns = c.createBufferSource();
  ns.buffer = buffers(c).p;
  ns.loop = true;
  const nbp = c.createBiquadFilter();
  nbp.type = 'bandpass';
  nbp.frequency.value = 2000;
  nbp.Q.value = 1.5;
  const ng = c.createGain();
  ng.gain.value = 0;
  ns.connect(nbp);
  nbp.connect(ng);
  ng.connect(out);
  // faint tension hum
  const to = c.createOscillator();
  to.type = 'triangle';
  to.frequency.value = 100;
  const tlp = c.createBiquadFilter();
  tlp.type = 'lowpass';
  tlp.frequency.value = 900;
  const tg = c.createGain();
  tg.gain.value = 0;
  to.connect(tlp);
  tlp.connect(tg);
  tg.connect(out);
  co.start(t);
  ns.start(t, Math.random());
  to.start(t);
  out.gain.setTargetAtTime(1, t, 0.02);
  return { out, co, cbp, cg, ns, nbp, ng, to, tg, nodes: [out, co, cbp, cg, ns, nbp, ng, to, tlp, tg], lastT: null, lastMs: 0, speed: 0 };
}

function stretchStop() {
  const S = stretchState;
  stretchState = null;
  if (!S || !ctx) return;
  const t = ctx.currentTime;
  quiet(() => {
    S.out.gain.cancelScheduledValues(t);
    S.out.gain.setTargetAtTime(0, t, 0.02);
  });
  [S.co, S.ns, S.to].forEach((s) => quiet(() => s.stop(t + 0.15)));
  S.co.onended = () => S.nodes.forEach((n) => quiet(() => n.disconnect()));
}

function stretchUpdate(t01) {
  if (!stretchState) stretchState = stretchStart();
  const S = stretchState;
  const n = ctx.currentTime;
  const ms = nowMs();
  if (S.lastT == null) {
    S.lastT = t01;
    S.lastMs = ms;
  }
  const dt = Math.max(8, ms - S.lastMs) / 1000;
  const vel = Math.min(1, Math.abs(t01 - S.lastT) / dt / 2.5);
  S.speed += (vel - S.speed) * (vel > S.speed ? 0.5 : 0.15);
  S.lastT = t01;
  S.lastMs = ms;
  const k = 0.035;
  const t = t01;
  S.co.frequency.setTargetAtTime((20 + 42 * t) * (0.88 + Math.random() * 0.24), n, 0.02);
  S.cbp.frequency.setTargetAtTime(650 + 1500 * t, n, k);
  S.cg.gain.setTargetAtTime(Math.min(0.6, (0.12 + 0.2 * t) * (0.2 + S.speed * 1.6)), n, k);
  S.nbp.frequency.setTargetAtTime(1600 + 2600 * t, n, k);
  S.ng.gain.setTargetAtTime(0.01 + 0.09 * S.speed * (0.4 + t), n, k);
  S.to.frequency.setTargetAtTime(95 + 230 * t, n, k);
  S.tg.gain.setTargetAtTime(0.008 + 0.03 * t * t, n, 0.08);
}

/* ------------------------------------------------------------------------ */
/* Context lifecycle                                                         */
/* ------------------------------------------------------------------------ */

const GESTURES = ['pointerdown', 'touchstart', 'touchend', 'mousedown', 'keydown', 'click'];
function onGesture() {
  if (!ctx || paused) return;
  if (ctx.state !== 'running') kick();
  else unhookGestures();
}
function hookGestures() {
  if (gesturesHooked || typeof document === 'undefined') return;
  gesturesHooked = true;
  GESTURES.forEach((e) => document.addEventListener(e, onGesture, { capture: true, passive: true }));
}
function unhookGestures() {
  if (!gesturesHooked || typeof document === 'undefined') return;
  gesturesHooked = false;
  GESTURES.forEach((e) => document.removeEventListener(e, onGesture, true));
}

/** Resume the context and (once) play a silent buffer: the classic iOS unlock. */
function kick() {
  if (!ctx) return;
  resumeReqAt = nowMs();
  if (ctx.state !== 'running' && ctx.resume) quiet(() => ctx.resume());
  if (!silentKicked) {
    silentKicked = true;
    quiet(() => {
      const b = ctx.createBuffer(1, 1, ctx.sampleRate);
      const s = ctx.createBufferSource();
      s.buffer = b;
      s.connect(ctx.destination);
      s.onended = () => quiet(() => s.disconnect());
      s.start(0);
    });
  }
}

function create() {
  if (ctx || failed) return !!ctx;
  if (!ACtor) {
    failed = true;
    return false;
  }
  try {
    ctx = new ACtor();
    chain = buildChain(ctx);
    buffers(ctx);
    pulseWave(ctx);
    ctx.onstatechange = () => {
      if (!ctx) return;
      if (ctx.state === 'running') {
        unhookGestures();
        ensureTimer();
      } else if (ctx.state !== 'closed' && !paused) {
        hookGestures(); // e.g. iOS 'interrupted' after a phone call
      }
    };
    hookGestures();
    return true;
  } catch (e) {
    quiet(() => ctx && ctx.close());
    ctx = null;
    chain = null;
    failed = true;
    return false;
  }
}

function init() {
  try {
    const fresh = !ctx;
    if (!create()) return false;
    if (fresh) Rec.loadSheet(ctx);
    paused = false;
    kick();
    if (wantTrack && musicEnabled && recWant !== wantTrack && !players.some((p) => p.stopAt === Infinity && p.name === wantTrack)) switchTo(wantTrack);
    ensureTimer();
    return true;
  } catch (e) {
    return false;
  }
}

function canPlay() {
  if (!ctx || !chain || paused) return false;
  if (ctx.state === 'running') return true;
  // allow scheduling right after a resume() request inside a gesture; otherwise don't queue up sounds
  return ctx.state === 'suspended' && nowMs() - resumeReqAt < 600;
}

/* ------------------------------------------------------------------------ */
/* Voice allocation                                                          */
/* ------------------------------------------------------------------------ */

function onVoiceDone(v) {
  const i = voices.indexOf(v);
  if (i >= 0) voices.splice(i, 1);
}
function steal(v) {
  onVoiceDone(v);
  v.kill();
}
function claim(name, pr, max) {
  let same = 0;
  let oldestSame = null;
  for (let i = 0; i < voices.length; i++) {
    if (voices[i].name === name) {
      same++;
      if (!oldestSame) oldestSame = voices[i];
    }
  }
  if (same >= max && oldestSame) steal(oldestSame);
  if (voices.length < MAX_VOICES) return true;
  for (let i = 0; i < voices.length; i++) {
    if (voices[i].pr <= pr) {
      steal(voices[i]);
      return true;
    }
  }
  return false;
}

/* ------------------------------------------------------------------------ */
/* Offline rendering (dev/testing only)                                      */
/* ------------------------------------------------------------------------ */

function offlineCtx(seconds) {
  const OAC = HAS_WIN && (window.OfflineAudioContext || window.webkitOfflineAudioContext);
  if (!OAC) return null;
  return new OAC(2, Math.ceil(44100 * seconds), 44100);
}

/* ------------------------------------------------------------------------ */
/* Public API                                                                */
/* ------------------------------------------------------------------------ */

function play(name, opts) {
  try {
    if (!sfxEnabled || !canPlay()) return;
    const d = SFX[name];
    if (!d) return;
    const ms = nowMs();
    const last = lastPlay[name];
    if (last !== undefined && ms - last < RATE_LIMIT_MS) return;
    const o = opts || {};
    const vol = clamp(fin(o.vol, 1), 0, 2);
    if (vol <= 0.001) return;
    if (!claim(name, d.pr, d.max)) return;
    lastPlay[name] = ms;
    let p = clamp(fin(o.pitch, 1), 0.25, 4);
    if (d.j) p *= 1 + (Math.random() * 2 - 1) * d.j;
    const pan = clamp(fin(o.pan, 0), -1, 1);
    let dest = chain.sfx;
    let panner = null;
    if (pan && ctx.createStereoPanner) {
      panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      panner.connect(chain.sfx);
      dest = panner;
    }
    if (Rec.hasEffect(name)) {
      const v = { name, pr: d.pr, kill() { quiet(() => { v.n.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.01); v.n.src.stop(ctx.currentTime + 0.05); }); } };
      v.n = Rec.effect(ctx, dest, name, vol, p, () => { onVoiceDone(v); quiet(() => { v.n.gain.disconnect(); if (panner) panner.disconnect(); }); });
      voices.push(v);
      if (d.duck) duck(d.duck[0], d.duck[1]);
      return;
    }
    const v = new Voice(chain, dest, ctx.currentTime + 0.003, p, onVoiceDone);
    if (panner) v.nodes.push(panner);
    v.name = name;
    v.pr = d.pr;
    v.out.gain.value = d.g * vol;
    d.fn(v);
    voices.push(v);
    if (d.duck) duck(d.duck[0], d.duck[1]);
  } catch (e) {
    /* never throw into game code */
  }
}

function stretch(t) {
  try {
    if (t == null || !sfxEnabled || !canPlay() || !isFinite(t)) {
      if (stretchState) stretchStop();
      return;
    }
    stretchUpdate(clamp(+t, 0, 1));
  } catch (e) {
    /* ignore */
  }
}

function music(track) {
  try {
    if (track != null && !TRACKS[track] && !Rec.hasTune(track)) return;
    wantTrack = track || null;
    if (!ctx || !chain) return;
    switchTo(wantTrack);
  } catch (e) {
    /* ignore */
  }
}

/** Adaptive music: 0 calm (aiming), 1 normal (shot in flight), 2 high (big hit / K.O.). Safe any time. */
function intensity(level) {
  try {
    musicLvl = clamp(Math.round(fin(+level, 1)), 0, 2);
    if (!ctx || !chain) return;
    const t = ctx.currentTime;
    recLevel(musicLvl, musicLvl ? 0.35 : 0.9);
    players.forEach((p) => {
      if (p.stopAt === Infinity) setLevel(p, musicLvl, t, false);
    });
  } catch (e) {
    /* ignore */
  }
}

const hasTrack = (name) => typeof name === 'string' && (Rec.hasTune(name) || Object.prototype.hasOwnProperty.call(TRACKS, name));

// the duck gain's planned shape: from v0 at t0 down to lvl in 40 ms, held until `hold`, back to 1 in 0.45 s
let duckShape = null;
function duckValueAt(t) {
  const d = duckShape;
  if (!d) return 1;
  if (t <= d.t0) return d.v0;
  if (t < d.t0 + 0.04) return d.v0 + ((d.lvl - d.v0) * (t - d.t0)) / 0.04;
  if (t < d.hold) return d.lvl;
  if (t < d.hold + 0.45) return d.lvl + ((1 - d.lvl) * (t - d.hold)) / 0.45;
  return 1;
}

function duck(amount = 0.4, seconds = 0.6) {
  try {
    if (!ctx || !chain) return;
    const t = ctx.currentTime;
    const lvl = clamp(1 - fin(amount, 0.4), 0, 1);
    const secs = clamp(fin(seconds, 0.6), 0, 30);
    const active = t < duckUntil;
    duckLevel = active ? Math.min(duckLevel, lvl) : lvl;
    duckUntil = Math.max(active ? duckUntil : 0, t + secs);
    const p = chain.duckG.gain;
    // anchor the dip at the level the gain really has now (cancelAndHoldAtTime adds no anchor
    // when nothing is ramping, and a bare ramp would start from a stale event and snap)
    const cur = duckValueAt(t);
    holdParam(p, t);
    p.setValueAtTime(cur, t);
    p.linearRampToValueAtTime(duckLevel, t + 0.04);
    p.setValueAtTime(duckLevel, Math.max(t + 0.04, duckUntil));
    p.linearRampToValueAtTime(1, duckUntil + 0.45);
    duckShape = { t0: t, v0: cur, lvl: duckLevel, hold: Math.max(t + 0.04, duckUntil) };
  } catch (e) {
    /* ignore */
  }
}

function setSfx(on) {
  sfxEnabled = !!on;
  try {
    if (!sfxEnabled && stretchState) stretchStop();
    if (!ctx || !chain) return;
    const t = ctx.currentTime;
    holdParam(chain.sfx.gain, t);
    chain.sfx.gain.linearRampToValueAtTime(sfxEnabled ? 1 : 0, t + 0.05);
  } catch (e) {
    /* ignore */
  }
}

function setMusic(on) {
  musicEnabled = !!on;
  try {
    if (!ctx || !chain) return;
    const t = ctx.currentTime;
    holdParam(chain.music.gain, t);
    chain.music.gain.linearRampToValueAtTime(musicEnabled ? MUSIC_LEVEL : 0, t + 0.25);
    if (!musicEnabled) {
      players.forEach((p) => fadeOutPlayer(p, 0.3));
      recAsk++;
      recWant = null;
      recFade(recNow, 0.3);
      recNow = null;
    } else if (wantTrack && wantTrack !== 'victory') {
      switchTo(wantTrack);
    }
  } catch (e) {
    /* ignore */
  }
}

function pause() {
  try {
    paused = true;
    if (stretchState) stretchStop();
    if (timer) {
      clearTimeout(timer);
      timer = 0;
    }
    if (ctx && ctx.state === 'running' && ctx.suspend) quiet(() => ctx.suspend());
  } catch (e) {
    /* ignore */
  }
}

function resume() {
  try {
    paused = false;
    if (!ctx) return;
    kick();
    ensureTimer();
  } catch (e) {
    /* ignore */
  }
}

export const Sound = {
  init,
  unlock: init,
  setSfx,
  setMusic,
  get sfxOn() {
    return sfxEnabled;
  },
  get musicOn() {
    return musicEnabled;
  },
  play,
  stretch,
  music,
  hasTrack,
  intensity,
  get level() {
    return musicLvl;
  },
  duck,
  pause,
  resume,

  /* ---- dev / test helpers (not part of the game API) ---- */
  get _names() {
    return Object.keys(SFX);
  },
  get _tracks() {
    return Object.keys(TRACKS);
  },
  _debug() {
    return {
      state: ctx ? ctx.state : 'none',
      voices: voices.length,
      players: players.map((p) => ({ name: p.name, step: p.step, fading: p.stopAt !== Infinity })),
      wantTrack,
      intensity: musicLvl,
      stretching: !!stretchState,
      paused,
    };
  },
  /** Analyser tapped after the master gain (for meters). */
  _analyser() {
    if (!ctx || !chain) return null;
    if (!chain.an) {
      chain.an = ctx.createAnalyser();
      chain.an.fftSize = 2048;
      chain.out.connect(chain.an);
    }
    return chain.an;
  },
  /** Render one sfx through the full master chain offline. Resolves to an AudioBuffer. */
  _render(name, opts = {}, seconds = 3) {
    const c = offlineCtx(seconds);
    const d = SFX[name];
    if (!c || !d) return Promise.reject(new Error('cannot render ' + name));
    const ch = buildChain(c);
    ch.sfx.gain.value = 1;
    const p = clamp(fin(opts.pitch, 1), 0.25, 4);
    const v = new Voice(ch, ch.sfx, 0.01, p, null);
    v.out.gain.value = d.g * clamp(fin(opts.vol, 1), 0, 2);
    d.fn(v);
    return c.startRendering();
  },
  /**
   * Render `seconds` of a music track offline through the full chain (music bus level included).
   * opts: { intensity: 0..2 (default 1), changes: [[time, level], ...] mid-render switches, only: [part index] }
   */
  _renderMusic(track, seconds = 8, opts = {}) {
    const c = offlineCtx(seconds);
    if (!c || !hasTrack(track)) return Promise.reject(new Error('cannot render ' + track));
    const ch = buildChain(c);
    ch.music.gain.value = MUSIC_LEVEL;
    const lv = (x) => clamp(Math.round(fin(x, 1)), 0, 2);
    const pl = makePlayer(ch, track, 0.05, lv(opts.intensity));
    pl.faders.forEach((p) => (p.value = pl.def.gain || 1));
    const changes = opts.changes || [];
    pl.all = changes.length > 0; // everything is scheduled up front, so let the buses do all the gating
    pl.only = opts.only || null;
    advance(pl, seconds, 0);
    changes.forEach(([t, l]) => setLevel(pl, lv(l), t, false));
    return c.startRendering();
  },
  /** Timing of a track: intro / loop length in seconds and its parts (for offline checks). */
  _trackInfo(track) {
    const T = TRACKS[track];
    if (!T) return null;
    const intro = T.intro || 0;
    return { bpm: T.bpm, bars: T.steps / 16, introSec: intro * T.sd, loopSec: (T.steps - intro) * T.sd, startAt: 0.05, parts: T.parts.map((p, i) => ({ i, inst: p.i, layer: p.layer || 0 })) };
  },
};

export default Sound;
