// The other worlds: twelve battlefields that are not one more island over the clouds. Each is a
// place of its own (what it is made of, what lies under it, what hangs in its sky) and each has ONE
// law that changes how you have to shoot. The engine side is laws.js (gravity, currents, planets,
// mirrors, jelly) and gadgets.js (balloons, sinking ships, riding islands, a clock's hands); hard and
// soft ground and a rising floor are terrain.js and game.js.
//
//   달나라 절구터    everything falls slowly: long, high, floating shots
//   불꽃 화산        the lava climbs a step every turn: so must you
//   모래바다 피라미드 sand digs away in heaps, the pyramid not at all; a tomb passage runs right through it
//   해적선 한판      two ships: shoot a hull away and it settles into the sea
//   태엽 시계탑      a great clock's hands swing round every turn and stop whatever hits them
//   거울 저택        a wall no nut can clear: the ways across are the mirrors
//   과자 나라        jelly ground: nuts bounce twice before they land
//   용궁 앞바다      under water: slow nuts, and two currents that run opposite ways
//   꼬마 별          a little planet in the middle bends every shot
//   시소 놀이공원    one island goes up as the other comes down
//   벌집 성          a castle of honeycomb: hit by hit you fall a floor, toward rising honey
//   열기구 나루      islands hanging from balloons: pop all three and it falls
//
// The format is maps.js's, with a few more fields: laws, hard, lifts, gadgets, sea (the height of
// what lies below), flood { from, step, text }, soft (how much more a hole takes), tough (how much of a hit a
// captain feels: less where the ground is the real target), events (the weather it can have), drop (false: no supply basket), props (what stands about, looks only).
import { crag, ledge, arc, box, disc, hex } from './mapkit.js';

const land = (under = 0) => [{ a: 0, b: 72, under: [[0, under], [72, under]], calm: [0, 72] }];
const home = (x, f) => ({ back: x - f * 6.6, facing: f });
const teeth = (x, y, r, n, t = 0.7) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return disc(x + Math.cos(a) * (r + 0.25), y + Math.sin(a) * (r + 0.25), t); });

export const WORLD_MAPS = {
  moon: () => ({
    top: [[0, 0.4], [2.4, 13.2], [4, 14.2], [13.4, 14.2], [16.4, 15.8], [18.2, 16], [21.5, 12], [27, 7.8], [36, 6.2], [45, 8], [50, 12.6], [53.2, 17], [55.4, 17.2], [58, 15], [59.6, 14.6], [68, 14.6], [69.8, 13.4], [72, 0.4]],
    flat: [[4, 13.4], [59.6, 68]],
    islands: land(),
    bases: [10.6, 62.2],
    forts: [home(10.6, 1), home(62.2, -1)],
    ops: [...ledge(28.8, 21.6, 6, { deep: 2.8 }), ...ledge(43.6, 22, 5.4, { deep: 2.4 }), disc(25, 10.2, 1.7, 'sub'), disc(47.4, 11.2, 1.5, 'sub'), disc(36, 6.8, 1.4, 'sub'), disc(20, 15.6, 1.6, 'sub')],
    spots: [],
    laws: { grav: 6 },
    events: ['acornrain'],
    props: [{ kind: 'mortar', x: 33 }, { kind: 'flag', x: 40.6 }, { kind: 'lander', x: 5.2, z: -3 }, { kind: 'moonrock', x: 16 }, { kind: 'moonrock', x: 57 }, { kind: 'rover', x: 66.4, z: -3 }],
  }),

  volcano: () => ({
    top: [[0, 0.4], [2.4, 8.4], [4, 9.4], [13.6, 9.4], [19.6, 12], [21.6, 12], [27, 14.8], [28.8, 14.8], [31.6, 18.4], [33, 20.6], [34.4, 20], [36, 17.4], [37.6, 20], [39, 20.6], [40.4, 18.6], [43.4, 16.4], [45.2, 16.4], [50.4, 13.8], [52.6, 13.8], [58, 11.2], [68, 11.2], [69.6, 10.2], [72, 0.4]],
    flat: [[4, 13.6], [19.6, 21.6], [27, 28.8], [43.4, 45.2], [50.4, 52.6], [58, 68]],
    islands: land(),
    bases: [10.6, 61.4],
    forts: [home(10.6, 1), home(61.4, -1)],
    ops: [disc(24.5, 9.4, 1.3, 'sub'), disc(47.8, 10.2, 1.5, 'sub')],
    spots: [],
    sea: 3,
    tough: 0.75,
    flood: { from: 2, step: 0.9, text: '용암이 차오른다! 위로 올라가요!' },
    events: ['acornrain'],
    props: [{ kind: 'vent', x: 36 }, { kind: 'spike', x: 16.4 }, { kind: 'spike', x: 55.6 }, { kind: 'spike', x: 24 }, { kind: 'spike', x: 48, z: -3.4 }],
  }),

  desert: () => ({
    top: [[0, 0.4], [2.6, 10.6], [5, 12.2], [14.4, 12.2], [18.6, 14.2], [22.6, 11.2], [25, 10.4], [47, 10.4], [49.6, 11.4], [53.6, 15.2], [57.6, 13.4], [68, 13.4], [69.8, 11.8], [72, 0.4]],
    flat: [[5, 14.4], [25, 47], [57.6, 68]],
    islands: land(),
    bases: [11, 61.6],
    forts: [home(11, 1), home(61.6, -1)],
    ops: [box(36, 10.4, 11, 2.3), box(36, 12.4, 8.8, 2.6), box(36, 14.4, 6.6, 2.9), box(36, 16.6, 4.4, 2.9), box(36, 18.6, 2.2, 3), box(36, 11.95, 13, 1.5, 'sub'), box(36, 11.8, 0.95, 1.8)], // (a drift of sand stops the passage up: somebody has to dig it open first)
    hard: [{ box: [24.6, 8, 47.4, 23] }, { box: [34.9, 10.4, 37.1, 13.5], soft: true }],
    paints: [{ kind: 'sand', box: [34.7, 10.2, 37.3, 13.6] }, { kind: 'block', box: [24.6, 7.8, 47.4, 23] }],
    backs: [{ x0: 27, x1: 45, y0: 10.4, y1: 13.4 }],
    spots: [],
    soft: 1.4,
    events: ['gust'],
    props: [{ kind: 'sphinx', x: 51.6, z: -3.4 }, { kind: 'palm', x: 20.6 }, { kind: 'palm', x: 66.6 }, { kind: 'palm', x: 4.6, z: -3.2 }, { kind: 'cactus', x: 15.4 }, { kind: 'cactus', x: 56.4 }, { kind: 'torch', x: 26.4, z: 2.4 }, { kind: 'torch', x: 45.6, z: 2.4 }],
  }),

  ships: () => ({
    top: [[4.6, 13], [9.4, 13], [12.8, 11.2], [24.6, 11.2], [28.6, 12.6], [31.4, 13.4], [40.4, 14.4], [43.4, 13.4], [47, 12.2], [58.6, 12.2], [62.4, 14.2], [67.4, 14.2]],
    flat: [[4.6, 31.4], [40.4, 67.4]],
    islands: [
      { a: 4.7, b: 31.3, calm: [0, 72], under: [[4.7, 11.8], [5.4, 9], [6.6, 5.4], [9, 2.9], [12, 2.1], [22, 2.1], [26, 3.4], [29, 6.6], [31.3, 12.6]] },
      { a: 40.5, b: 67.3, calm: [0, 72], under: [[40.5, 13.6], [43, 6.8], [46, 3.4], [50, 2.1], [60, 2.1], [63, 3], [65.4, 5.6], [66.6, 9.4], [67.3, 13]] },
    ],
    bases: [16.6, 55.2],
    forts: [{ back: 7.2, facing: 1 }, { back: 64.8, facing: -1 }],
    ops: [box(18.6, 7.4, 5.6, 1.5, 'sub'), box(52.8, 8.2, 5.8, 1.6, 'sub')],
    paints: [{ kind: 'plank', box: [0, 0, 36, 16] }, { kind: 'plank2', box: [36, 0, 72, 17] }],
    spots: [],
    sea: 4,
    tough: 0.6,
    lifts: [{ box: [2, 0, 34, 20], team: 0, sink: 0.066 }, { box: [38, 0, 70, 21], team: 1, sink: 0.082 }],
    events: ['gust', 'rain'],
    props: [{ kind: 'mast', x: 12.4, z: -2.2, team: 0 }, { kind: 'mast', x: 22.6, z: -2.2, s: 0.86, team: 0 }, { kind: 'mast', x: 50, z: -2.2, s: 0.9, team: 1 }, { kind: 'mast', x: 60, z: -2.2, team: 1 }, { kind: 'wheel', x: 8.4, z: -1 }, { kind: 'wheel', x: 63.8, z: -1 }, { kind: 'cannon', x: 19.4, z: 2.3 }, { kind: 'cannon', x: 24.4, z: 2.3 }, { kind: 'cannon', x: 48.4, z: 2.3 }, { kind: 'cannon', x: 52.4, z: 2.3 }, { kind: 'barrel', x: 26.4, z: -2 }, { kind: 'barrel', x: 45.4, z: -2 }],
  }),

  clock: () => ({
    top: [[1.8, 13], [19.4, 13], [52.6, 16.4], [70.2, 16.4]],
    flat: [[1.8, 19.4], [52.6, 70.2]],
    islands: [{ a: 1.9, b: 19.3, calm: [0, 72], under: [[1.9, 0], [19.3, 0]] }, { a: 52.7, b: 70.1, calm: [0, 72], under: [[52.7, 0], [70.1, 0]] }],
    bases: [11, 61.6],
    forts: [home(11, 1), home(61.6, -1)],
    ops: [
      box(10.6, 12.2, 9.8, 0.7), box(61.4, 15.6, 9.8, 0.7), box(10.6, 7, 9.2, 0.5), box(61.4, 8.6, 9.2, 0.5),
      disc(27, 7.6, 3.9), ...teeth(27, 7.6, 3.9, 12), disc(27, 7.6, 1.1, 'sub'),
      disc(44.6, 9.4, 4.6), ...teeth(44.6, 9.4, 4.6, 14), disc(44.6, 9.4, 1.3, 'sub'),
      disc(35.6, 5.2, 2.6), ...teeth(35.6, 5.2, 2.6, 9, 0.6),
    ],
    hard: [{ x: 27, y: 7.6, rx: 5.2, ry: 5.2 }, { x: 44.6, y: 9.4, rx: 6, ry: 6 }, { x: 35.6, y: 5.2, rx: 3.7, ry: 3.7 }],
    rounds: [{ x: 27, y: 7.6, r: 5.2, z: 1.1 }, { x: 44.6, y: 9.4, r: 6, z: 1.2 }, { x: 35.6, y: 5.2, r: 3.6, z: 1.5 }],
    paints: [{ kind: 'brass', x: 27, y: 7.6, rx: 5, ry: 5 }, { kind: 'brass', x: 44.6, y: 9.4, rx: 5.8, ry: 5.8 }, { kind: 'brass', x: 35.6, y: 5.2, rx: 3.6, ry: 3.6 }, { kind: 'brick', box: [0, 0, 20.6, 12.2] }, { kind: 'brick', box: [51.4, 0, 72, 15.6] }],
    spots: [],
    gadgets: { hands: [{ x: 36, y: 21, len: 9.4, tail: 1.4, w: 0.9, a0: 90, step: -60 }, { x: 36, y: 21, len: 6.6, tail: 1.2, w: 1.1, a0: 210, step: -30 }] },
    events: ['gust', 'acornrain'],
    props: [{ kind: 'dial', x: 36, y: 21, z: -2.6 }, { kind: 'lamppost', x: 17.6 }, { kind: 'lamppost', x: 54.4 }, { kind: 'cog', x: 3.4, z: -2.6 }, { kind: 'cog', x: 68.8, z: -2.6 }],
  }),

  mirror: () => ({
    top: [[1.8, 12], [15.4, 12], [19.4, 10.4], [33, 10.4], [39, 11.6], [52, 11.6], [57, 14], [70.2, 14]],
    flat: [[1.8, 15.4], [19.4, 33], [39, 52], [57, 70.2]],
    islands: [{ a: 1.9, b: 70.1, under: [[1.9, 11], [4, 7.6], [12, 5.6], [24, 4], [36, 2.6], [48, 4.6], [60, 7.4], [68, 9.4], [70.1, 13]] }],
    bases: [10.4, 62.2],
    forts: [home(10.4, 1), home(62.2, -1)],
    ops: [...crag(20, 4.4, 1.2), ...crag(36, 3.2, 1.6), ...crag(52, 5.4, 1.1), box(36, 21.6, 2, 13), box(36, 34.6, 2.7, 0.7), box(36, 36, 1.5, 1.6), box(36, 37.8, 0.7, 1.4), box(36, 11, 2.6, 1.6), disc(33.4, 14.8, 1.3, 'sub'), disc(38.6, 14.8, 1.3, 'sub')],
    hard: [{ box: [33, 16.6, 39, 40] }],
    paints: [{ kind: 'bricks', box: [33.2, 10.6, 38.8, 40] }],
    rounds: [{ x: 36, y: 27, box: [3.6, 13.2], z: 1.9 }],
    spots: [],
    laws: { doors: [{ a: [24.6, 19.4], b: [47.4, 26], r: 2.1 }, { a: [29.2, 27], b: [43, 18.4], r: 2.1 }] },
    events: ['gust'],
    drop: false,
    props: [{ kind: 'gothic', x: 36, y: 17, z: 1.95 }, { kind: 'gothic', x: 36, y: 22.6, z: 1.95 }, { kind: 'gothic', x: 36, y: 28.2, z: 1.95 }, { kind: 'candelabra', x: 21.6, z: -2.6 }, { kind: 'candelabra', x: 50, z: -2.6 }, { kind: 'grave', x: 15, z: -2.8 }, { kind: 'grave', x: 57.6, z: -2.8 }, { kind: 'deadtree', x: 27.4, z: -3.2 }, { kind: 'deadtree', x: 45, z: -3.2 }],
  }),

  candy: () => ({
    top: [[0, 0.4], [2.2, 9.6], [4, 12.9], [15.6, 12.9], [18.4, 10], [23, 8.6], [29, 9], [43, 9], [49, 9.4], [51.4, 11.6], [53.4, 11.8], [55.4, 14.2], [68.2, 14.2], [70, 11], [72, 0.4]],
    flat: [[4, 15.6], [55.4, 68.2]],
    islands: land(),
    bases: [11, 62],
    forts: [home(11, 1), home(62, -1)],
    ops: [...arc(36, 14.2, 4.7, 2.7, 0, 360), disc(24.6, 9.4, 2.3), disc(46.6, 9.6, 2)],
    rounds: [{ kind: 'tube', x: 36, y: 14.2, r: 6.4, ring: 4.7, w: 1.45, z: 1.5 }, { kind: 'ball', x: 24.6, y: 9.4, r: 2.45, z: 2.4 }, { kind: 'ball', x: 46.6, y: 9.6, r: 2.15, z: 2.1 }],
    paints: [{ kind: 'donut', x: 36, y: 14.2, rx: 6.3, ry: 6.3 }, { kind: 'cream', x: 24.6, y: 9.6, rx: 2.4, ry: 2.4 }, { kind: 'choco', x: 46.6, y: 9.8, rx: 2.1, ry: 2.1 }],
    spots: [],
    laws: { bounce: 2 },
    events: ['acornrain'],
    props: [{ kind: 'lollipop', x: 17.2, z: -2.6 }, { kind: 'lollipop', x: 52.4, z: -2.6, s: 1.2 }, { kind: 'cane', x: 4.4, z: -2.6 }, { kind: 'cane', x: 28.6, z: -2.8 }, { kind: 'cane', x: 67.8, z: -2.6 }, { kind: 'gumdrop', x: 21, z: 2.4 }, { kind: 'gumdrop', x: 43.6, z: 2.4 }, { kind: 'gumdrop', x: 58, z: 2.4 }, { kind: 'cookie', x: 30.4, z: -3 }, { kind: 'cookie', x: 49.4, z: -3 }],
  }),

  palace: () => ({
    top: [[0, 0.4], [2.6, 9.8], [5, 11.5], [14.4, 11.5], [18.4, 8.8], [23.6, 4.8], [28, 4.8], [31, 7.6], [41, 7.6], [44, 4.8], [49.4, 5], [54.4, 9.4], [58, 12], [68, 12], [69.8, 10.4], [72, 0.4]],
    flat: [[5, 14.4], [31, 41], [58, 68]],
    islands: land(),
    bases: [11, 61.8],
    forts: [home(11, 1), home(61.8, -1)],
    ops: [box(32.6, 11, 0.7, 4), box(39.4, 11, 0.7, 4), box(36, 15.2, 5.6, 0.7), box(36, 16.6, 3.4, 0.7), ...arc(22, 8, 4.6, 1.5, 25, 165), ...arc(49.6, 8, 4.2, 1.4, 10, 150)],
    hard: [{ box: [30, 8.4, 42, 18] }],
    rounds: [{ x: 32.6, y: 11, box: [1.3, 3.4], z: 0.75 }, { x: 39.4, y: 11, box: [1.3, 3.4], z: 0.75 }, { x: 36, y: 16, box: [6.4, 1.6], z: 2.7 }, { kind: 'tube', x: 22, y: 8, r: 5.6, ring: 4.6, w: 0.95, z: 0.95 }, { kind: 'tube', x: 49.6, y: 8, r: 5.2, ring: 4.2, w: 0.9, z: 0.9 }],
    paints: [{ kind: 'jade', box: [30, 14.3, 42, 17.6] }, { kind: 'pillar', box: [31.6, 7.6, 40.4, 14.4] }, { kind: 'coral', x: 22, y: 9, rx: 6, ry: 5 }, { kind: 'coral2', x: 49.6, y: 9, rx: 5.6, ry: 4.6 }],
    spots: [],
    laws: { grav: 8, drag: 0.16, winds: [{ box: [-9, 17, 81, 70], ax: 3.4, ay: 0, turns: 2 }, { box: [-9, 0, 81, 17], ax: -3.4, ay: 0, turns: 2 }] },
    events: [],
    props: [{ kind: 'coral', x: 17, z: -2.6 }, { kind: 'coral', x: 27, z: -3 }, { kind: 'coral', x: 45.4, z: -3, s: 1.3 }, { kind: 'coral', x: 55.4, z: -2.6 }, { kind: 'kelp', x: 4.6, z: -2.8 }, { kind: 'kelp', x: 25.6, z: 2.3 }, { kind: 'kelp', x: 47.2, z: -2.8 }, { kind: 'kelp', x: 66.8, z: -2.8 }, { kind: 'shell', x: 15, z: 2.5 }, { kind: 'shell', x: 57, z: 2.5 }, { kind: 'lantern', x: 31.4, y: 13.6, z: 0.9 }, { kind: 'lantern', x: 40.6, y: 13.6, z: 0.9 }],
  }),

  planet: () => ({
    top: [[0, 0], [72, 0]],
    flat: [[0, 72]],
    islands: [],
    bases: [11.4, 60.6],
    forts: null,
    ops: [disc(11, 9.4, 8.4), disc(61, 11.2, 8.4), // (their tops are flattened, with a rim that catches a cart)
      box(11, 16.6, 6.2, 1.2), disc(5.2, 17.5, 0.95), disc(16.8, 17.5, 0.95), box(61, 18.4, 6.2, 1.2), disc(55.2, 19.3, 0.95), disc(66.8, 19.3, 0.95),
      disc(36, 19, 4.6), disc(26.4, 8, 1.9), disc(46.4, 9.6, 2.3)],
    rounds: [{ x: 11, y: 17, box: [6.9, 1.7], z: 2.8 }, { x: 61, y: 18.8, box: [6.9, 1.7], z: 2.8 }, { kind: 'ball', x: 36, y: 19, r: 4.75, z: 4.3 }, { kind: 'ball', x: 11, y: 9.4, r: 8.6, z: 4.0, stand: 2.5 }, { kind: 'ball', x: 61, y: 11.2, r: 8.6, z: 4.0, stand: 2.5 }, { kind: 'ball', x: 26.4, y: 8, r: 2, z: 1.9 }, { kind: 'ball', x: 46.4, y: 9.6, r: 2.4, z: 2.3 }],
    paints: [{ kind: 'pad', box: [3.8, 15.5, 18.2, 19] }, { kind: 'pad', box: [53.8, 17.3, 68.2, 21] }, { kind: 'pinkstar', x: 36, y: 19, rx: 5, ry: 5 }, { kind: 'mint', x: 61, y: 11.2, rx: 8.8, ry: 8.8 }, { kind: 'moonlet', x: 26.4, y: 8, rx: 2.3, ry: 2.3 }, { kind: 'moonlet', x: 46.4, y: 9.6, rx: 2.7, ry: 2.7 }],
    spots: [],
    laws: { grav: 8, wells: [{ x: 36, y: 19, r0: 4.6, r: 17, pull: 15 }] },
    events: ['acornrain'],
    props: [{ kind: 'ring', x: 36, y: 19, z: 0, r: 7.6 }, { kind: 'telescope', x: 7.4, z: -2 }, { kind: 'rocket', x: 65, z: -2.2 }, { kind: 'starflower', x: 14.4, z: -2.2 }, { kind: 'starflower', x: 57.4, z: -2.2 }],
  }),

  park: () => ({
    top: [[4, 14], [20.6, 14], [28.4, 9], [31, 10.4], [41, 10.4], [43.6, 9], [51.4, 14], [68, 14]],
    flat: [[4, 20.6], [31, 41], [51.4, 68]],
    islands: [
      { a: 4.1, b: 20.5, under: [[4.1, 13], [6, 11], [12, 9.8], [18, 10.8], [20.5, 13]] },
      { a: 28.5, b: 43.5, under: [[28.5, 8], [31, 5.4], [36, 3.4], [41, 5.4], [43.5, 8]] },
      { a: 51.5, b: 67.9, under: [[51.5, 13], [54, 10.8], [60, 9.8], [66, 11], [67.9, 13]] },
    ],
    bases: [13.4, 58.6],
    forts: [{ back: 5.4, facing: 1 }, { back: 66.6, facing: -1 }],
    ops: [...crag(36, 4.2, 1.2)],
    spots: [],
    features: { bounce: [{ x: 33 }, { x: 39.4 }] },
    lifts: [{ box: [2, 5, 23, 24], team: 0, swing: [0, 4, 0, -4], every: 2 }, { box: [49, 5, 70, 24], team: 1, swing: [0, -4, 0, 4], every: 2 }],
    events: ['gust', 'acornrain'],
    props: [{ kind: 'ferris', x: 36, z: -5.4, y: 10 }, { kind: 'tent', x: 7.4, z: -3 }, { kind: 'tent', x: 64.6, z: -3 }, { kind: 'bunting', x: 13, z: -3 }, { kind: 'bunting', x: 59, z: -3 }, { kind: 'piston', x: 12.4, z: 0 }, { kind: 'piston', x: 59.6, z: 0 }],
  }),

  comb: () => {
    const top = [[4.6, 14.2], [17.4, 14.2], [22, 13], [28, 10.7], [42, 10.7], [48, 13.4], [54.4, 17.7], [67.4, 17.7]];
    const at = (x) => { for (let i = 1; i < top.length; i++) if (x <= top[i][0]) { const [a, b] = top[i - 1], [c, d] = top[i], u = Math.max(0, (x - a) / (c - a)); return b + ((d - b) * (1 - Math.cos(u * Math.PI))) / 2; } return 17.7; };
    const cells = [];
    for (let j = 0; j < 6; j++) for (let i = 0; i < 16; i++) {
      const x = 7.2 + i * 4.1 + (j % 2) * 2.05, y = 3.4 + j * 3.52;
      if (x > 5.8 && x < 66.2 && y + 1.87 < Math.min(at(x - 1.4), at(x + 1.4)) - 1.2) cells.push(hex(x, y, 1.62));
    }
    return {
      top, flat: [[4.6, 17.4], [28, 42], [54.4, 67.4]],
      islands: [{ a: 4.7, b: 67.3, calm: [0, 72], under: [[4.7, 3.4], [6, 1.9], [36, 1.7], [66, 1.9], [67.3, 3.4]] }],
      bases: [11.3, 62.55],
      forts: [{ back: 5, facing: 1 }, { back: 67, facing: -1 }],
      ops: [...cells, disc(5.6, 14.6, 0.9), disc(66.4, 18.1, 0.9)],
      spots: [],
      events: ['gust', 'acornrain'],
      tough: 0.7,
      flood: { from: 8, step: 1, text: '꿀이 차오른다! 떨어지면 큰일!' },
      props: [{ kind: 'honeypot', x: 33, z: -2.4 }, { kind: 'honeypot', x: 39, z: 2.2 }, { kind: 'bee', x: 26, y: 20 }, { kind: 'bee', x: 44, y: 23 }, { kind: 'bee', x: 35, y: 27 }, { kind: 'drip', x: 20 }, { kind: 'drip', x: 52 }],
    };
  },

  balloons: () => ({
    top: [[4.6, 16], [20, 16], [29.4, 9.6], [33, 11.4], [39, 11.4], [42.6, 9.6], [52, 18], [67.4, 18]],
    flat: [[4.6, 20], [52, 67.4]],
    islands: [
      { a: 4.7, b: 19.9, calm: [0, 72], under: [[4.7, 14.6], [6, 13.4], [12, 12.9], [18.4, 13.4], [19.9, 14.6]] },
      { a: 29.5, b: 42.5, under: [[29.5, 8.4], [32, 5.6], [36, 3.6], [40, 5.6], [42.5, 8.4]] },
      { a: 52.1, b: 67.3, calm: [0, 72], under: [[52.1, 16.6], [53.6, 15.4], [60, 14.9], [66, 15.4], [67.3, 16.6]] },
    ],
    bases: [13.2, 58.8],
    forts: [{ back: 5.6, facing: 1 }, { back: 66.4, facing: -1 }],
    ops: [...crag(36, 4.4, 1.2)],
    paints: [{ kind: 'plank', box: [3, 11, 21.6, 15.4] }, { kind: 'plank2', box: [50.4, 13, 69, 17.4] }],
    spots: [],
    tough: 0.6,
    lifts: [{ box: [2, 9, 23, 24], team: 0 }, { box: [49, 11, 70, 26], team: 1 }],
    gadgets: {
      balloons: [
        { x: 7, y: 25, r: 1.9, lift: 0, team: 0, drop: 3.5, color: '#ff6a4a' }, { x: 12.4, y: 27.6, r: 2.2, lift: 0, team: 0, drop: 3.5, color: '#ffc23c' }, { x: 17.8, y: 25, r: 1.9, lift: 0, team: 0, drop: 3.5, color: '#ff8fb4' },
        { x: 54.2, y: 27, r: 1.9, lift: 1, team: 1, drop: 3.5, color: '#58b8f0' }, { x: 59.6, y: 29.6, r: 2.2, lift: 1, team: 1, drop: 3.5, color: '#7ce0a0' }, { x: 65, y: 27, r: 1.9, lift: 1, team: 1, drop: 3.5, color: '#a88cf0' },
      ],
    },
    events: ['gust'],
    props: [{ kind: 'windsock', x: 36, z: -2 }],
  }),
};

// ---------------------------------------------------------------- how they look
const SOIL = { root: '#5a3a20', pebble: '#c8b8a4', pebble2: '#a89884', pebbleDark: '#3a2c20', outline: '#2e2018', joint: '#3a2c20', deep: 'rgba(30,14,4,0.4)', bevel: 'rgba(35,15,4,0.2)', scorch: 'rgba(40,20,8,0.8)', cave: 'rgba(40,20,8,0.92)', decor: [], flowers: ['#ffffff'], mushrooms: ['#e5452f'], tufts: false, under: 'stone', rock: 'boulders', smooth: 0 };
const world = (id, name, desc, o) => ({
  id, name, desc, world: true, season: 'summer', layout: { fixed: id },
  sun: { x: 0.74, y: 0.18, color: '#fff7cf', glow: 'rgba(255,246,200,0.55)' }, rays: 'rgba(255,250,215,0.08)',
  clouds: 0, cloud: 'rgba(255,255,255,0.9)', cloudShade: 'rgba(210,220,235,0.9)', mist: 'rgba(235,240,250,0.25)', trees: ['oak'], ambient: 'pollen', leaf: ['rgba(255,255,255,0.7)'],
  sea: { top: 'rgba(70,170,200,0.78)', bottom: 'rgba(26,92,120,0.95)', foam: '#e8fbff', reed: '#5d8f3a' },
  skyArt: `assets/sky/${id}.webp`,
  ...o,
  ground: { ...SOIL, ...o.ground },
});

export const WORLD_THEMES = {
  moon: world('moon', '달나라 절구터', '모든 게 천천히 떨어져요. 살살, 아주 높이 쏘세요', {
    law: { icon: '🌙', name: '낮은 중력', text: '견과가 둥실둥실, 아주 멀리 날아가요' },
    season: 'winter', night: true, still: true, sky: ['#070a1e', '#141a3e', '#2c3468'], far: '#3a4270', mid: ['#4a5284', '#7a84b4'], near: ['#5a6294', '#3a4070'],
    abyss: { kind: 'dust', word: '달먼지', cloud: '#aab2cc', shade: '#6e769a', deep: '#343c60', water: 'rgba(200,210,240,0.5)' }, isles: false,
    day: { sun: '#fff4de', k: 3.2, sky: '#6a7ab8', ground: '#3a3e5c', h: 1.35, up: 0.75 }, homes: 'dome',
    eventInfo: { acornrain: { name: '별똥별 비', desc: '쏠 때마다 별똥별이 쏟아져요' } }, rain: 'star',
    ground: { shape: 'hill', dirt: '#8e92a4', dirtLight: '#a8acbc', dirtDark: '#5c6078', grass: '#c2c6d4', grassDark: '#9296ac', grassLight: '#eef0f8', pebble: '#d8dae6', rockTones: ['#8a8ea2', '#777b92', '#9ea2b4'] },
  }),
  volcano: world('volcano', '불꽃 화산', '세 번째 차례부터 용암이 차올라요. 위로, 위로!', {
    law: { icon: '🌋', name: '차오르는 용암', text: '3번째 차례부터 용암이 올라와요. 높은 데로!' },
    season: 'autumn', tint: 'evening', sky: ['#2a1420', '#7c2a24', '#f08a3c'], far: '#5a2a2c', mid: ['#4a2226', '#8a3c30'], near: ['#6a3030', '#3a1c20'], ambient: 'ember', leaf: ['rgba(255,160,60,0.9)', 'rgba(255,90,40,0.9)'],
    abyss: { kind: 'lava', word: '용암', cloud: '#ffb04a', shade: '#e8501c', deep: '#7a1808', water: 'rgba(255,170,80,0.8)' }, isles: false,
    day: { sun: '#ffd0a4', k: 4.4, sky: '#e8907c', ground: '#ff7a3a', h: 2.7, up: 0.95 }, homes: 'hut',
    eventInfo: { acornrain: { name: '화산 폭발', desc: '쏠 때마다 불덩이가 쏟아져요' } }, rain: 'lava',
    ground: { shape: 'hill', dirt: '#6a5452', dirtLight: '#806862', dirtDark: '#403032', grass: '#8a7a76', grassDark: '#5c4e4e', grassLight: '#b8a69e', pebble: '#a08e88', rockTones: ['#6a585a', '#56464a', '#7e6a68'] },
  }),
  desert: world('desert', '모래바다 피라미드', '모래는 푹푹 파이고 피라미드는 꿈쩍 않아요. 모래로 막힌 무덤 통로를 뚫으면 지름길!', {
    law: { icon: '🏜️', name: '무른 모래, 단단한 돌', text: '모래는 크게 파여요. 피라미드는 안 부서져요' },
    season: 'summer', tint: 'noon', sky: ['#4aa4dc', '#a8d8e8', '#ffe8b8'], far: '#e0b87c', mid: ['#d0a060', '#f0cc90'], near: ['#d8ac70', '#b08850'],
    abyss: { kind: 'sand', word: '모래', cloud: '#f8dca4', shade: '#e0b468', deep: '#b8843c', water: 'rgba(255,235,190,0.6)' }, isles: false, homes: 'tent',
    day: { sun: '#fff0cc', k: 3.6, sky: '#cfe4f4', ground: '#d8a868', h: 1.8, up: 1.1 },
    eventInfo: { gust: { name: '모래폭풍', desc: '바람이 두 배로 세져요' } },
    ground: { shape: 'hill', pattern: 'block', dirt: '#dcae68', dirtLight: '#ecc484', dirtDark: '#b88644', grass: '#f2d092', grassDark: '#d8ae68', grassLight: '#fff0c4', pebble: '#f6e0b4', rock: 'strata', rockTones: ['#d8a860', '#c89450', '#e8be7c'], under: 'soft', outline: '#7a5424' },
  }),
  ships: world('ships', '해적선 한판', '선체를 부술수록 배가 가라앉아요. 대장을 노릴까, 배를 노릴까', {
    law: { icon: '🏴‍☠️', name: '가라앉는 배', text: '배에 구멍이 날수록 바다로 내려앉아요' },
    season: 'summer', sky: ['#3a94dc', '#8ed0f0', '#e8f8f4'], far: '#8ab8c8', mid: ['#6aa0b4', '#a8d0d8'], near: ['#7ab0c0', '#5888a0'],
    abyss: { kind: 'sea', word: '바닷물', cloud: '#e8fbff', shade: '#3ca4c8', deep: '#14608c', water: 'rgba(225,245,255,0.85)' }, isles: false, homes: 'none',
    eventInfo: { gust: { name: '바닷바람', desc: '바람이 두 배로 세져요' } },
    ground: { shape: 'hull', smooth: 0.25, pattern: 'plank', dirt: '#8a5a34', dirtLight: '#a87044', dirtDark: '#5a381e', grass: '#c0905a', grassDark: '#8e6236', grassLight: '#e0b880', pebble: '#a87a4c', rockTones: ['#7a4e2c', '#6a4224', '#8e5e36'], outline: '#3a2210' },
  }),
  clock: world('clock', '태엽 시계탑', '시곗바늘이 차례마다 돌아요. 막히면 돌아가고, 열리면 뚫고', {
    law: { icon: '🕰️', name: '도는 시곗바늘', text: '차례마다 바늘이 돌아 길을 막아요' },
    season: 'autumn', tint: 'evening', sky: ['#4a5a94', '#c890a0', '#ffd49a'], far: '#a08aa0', mid: ['#8a6a80', '#d0a090'], near: ['#a07a80', '#6a5064'],
    abyss: { cloud: '#ffe4cc', shade: '#e0a48c', deep: '#8a5a70', water: 'rgba(255,235,220,0.7)' }, homes: 'none',
    ground: { shape: 'wall', smooth: 0.2, pattern: 'brick', dirt: '#a85a40', dirtLight: '#c07050', dirtDark: '#74382a', grass: '#d8c4a4', grassDark: '#a08a70', grassLight: '#f4e8d0', pebble: '#d8a888', rock: 'slabs', rockTones: ['#a4553c', '#904830', '#b8664a'], under: 'stone' },
  }),
  mirror: world('mirror', '거울 저택', '벽은 넘을 수 없어요. 요술 거울로 쏘거나 창문을 부수세요', {
    law: { icon: '🪞', name: '요술 거울', text: '거울에 쏘면 같은 색 거울에서 튀어나와요' },
    season: 'autumn', night: true, sky: ['#120c2c', '#2c1c54', '#6a4a8c'], far: '#3c2c60', mid: ['#30224e', '#5a4684'], near: ['#483468', '#2a1c44'], ambient: 'firefly',
    abyss: { cloud: '#9c86c8', shade: '#5c4690', deep: '#241844', water: 'rgba(200,180,255,0.6)' }, homes: 'none',
    day: { sun: '#d4c8ff', k: 2.9, sky: '#9a88e0', ground: '#5a4a80', h: 2.1, up: 0.95 },
    ground: { pattern: 'brick', dirt: '#7a6884', dirtLight: '#94829e', dirtDark: '#54466a', grass: '#7cb084', grassDark: '#4e8064', grassLight: '#b4e0a4', pebble: '#c4bad4', rockTones: ['#7c6e96', '#685c84', '#9084ac'], decor: ['fern', 'glowshroom', 'mushroom'], mushrooms: ['#b08cff', '#7ce8ff'], under: 'beard', tufts: true },
  }),
  candy: world('candy', '과자 나라', '땅이 젤리예요! 견과가 두 번 통통 튄 다음에 터져요', {
    law: { icon: '🍭', name: '통통 젤리', text: '땅에 맞으면 두 번 튀어요. 조준선이 튀는 길을 보여 줘요' },
    season: 'spring', tint: 'morning', sky: ['#8ad4f4', '#ffd0e4', '#fff4dc'], far: '#f4b0d0', mid: ['#f090bc', '#ffd8ea'], near: ['#f8b8d4', '#d890b8'], ambient: 'petal',
    abyss: { kind: 'choco', word: '초콜릿', cloud: '#c88a5c', shade: '#8a4e2c', deep: '#4e2814', water: 'rgba(255,230,240,0.8)' }, isles: false, homes: 'cake',
    eventInfo: { acornrain: { name: '사탕 비', desc: '쏠 때마다 사탕이 쏟아져요' } }, rain: 'candy',
    ground: { shape: 'hill', smooth: 0.4, gloss: 0.6, dirt: '#f0c890', dirtLight: '#ffdcaa', dirtDark: '#c88e58', grass: '#ff9ccc', grassDark: '#f070b0', grassLight: '#ffe4f2', pebble: '#fff0dc', rock: 'strata', rockTones: ['#f4c88c', '#fff0d8', '#e89a70'], under: 'soft', outline: '#a05a40' },
  }),
  palace: world('palace', '용궁 앞바다', '물속이라 느리고, 위와 아래 물살이 반대로 흘러요', {
    law: { icon: '🐚', name: '두 갈래 물살', text: '위와 아래 물살이 반대예요. 두 차례마다 바뀌어요' },
    season: 'spring', still: true, tint: 'haze', sky: ['#0c5a8c', '#1c8cb4', '#5ccccc'], far: '#2a86a4', mid: ['#1c6a8c', '#5ab4c0'], near: ['#3a94ac', '#1a5a78'], ambient: 'bubble',
    abyss: { kind: 'seabed', word: '물', cloud: '#bfe8dc', shade: '#6ab8b8', deep: '#1c6a84', water: 'rgba(200,255,250,0.5)' }, isles: false, homes: 'shellhouse',
    day: { sun: '#c8fff4', k: 2.5, sky: '#6ad0e0', ground: '#3a8a94', h: 2.0, up: 1.2 },
    ground: { shape: 'hill', dirt: '#c8b48c', dirtLight: '#dccca4', dirtDark: '#8a7a64', grass: '#ecdcb0', grassDark: '#c4b088', grassLight: '#fff4d4', pebble: '#f0e4cc', rockTones: ['#8a9a98', '#748686', '#a4b0a8'], under: 'soft' },
  }),
  planet: world('planet', '꼬마 별', '가운데 별이 견과를 끌어당겨요. 휘어 쏘는 재미!', {
    law: { icon: '🪐', name: '끌어당기는 별', text: '가운데 별 가까이 가면 견과가 휘어요' },
    season: 'winter', night: true, still: true, sky: ['#100c34', '#3a1c64', '#a8508c'], far: '#5a3478', mid: ['#4a2a6c', '#a070b0'], near: ['#5a3a80', '#30205a'], ambient: 'stardust',
    abyss: { kind: 'space', word: '우주', cloud: '#a878d8', shade: '#5a3a94', deep: '#1c1040', water: 'rgba(220,200,255,0.5)' }, isles: false, homes: 'none',
    day: { sun: '#ffe8c8', k: 3.0, sky: '#8a78d8', ground: '#5a3a80', h: 1.7, up: 0.8 },
    eventInfo: { acornrain: { name: '별똥별 비', desc: '쏠 때마다 별똥별이 쏟아져요' } }, rain: 'star',
    ground: { smooth: 0.5, dirt: '#c88a4c', dirtLight: '#e0a868', dirtDark: '#8a5830', grass: '#ffc85c', grassDark: '#e09a34', grassLight: '#fff0a4', pebble: '#ffe0a4', rockTones: ['#d09050', '#b87a40', '#e4aa6c'], under: 'soft' },
  }),
  park: world('park', '시소 놀이공원', '한쪽이 올라가면 한쪽이 내려가요. 지난번 각도는 잊으세요', {
    law: { icon: '🎡', name: '오르내리는 섬', text: '두 차례마다 섬이 오르내려요. 높이를 다시 재세요' },
    season: 'spring', tint: 'noon', sky: ['#48b0f0', '#a4dcf8', '#fff0d4'], far: '#a8d4e8', mid: ['#f0b0a8', '#ffe0c0'], near: ['#90ccd8', '#7090b0'], ambient: 'confetti',
    abyss: { cloud: '#ffffff', shade: '#d4ecfa', deep: '#84b8dc', water: 'rgba(225,245,255,0.85)' }, homes: 'none',
    ground: { dirt: '#c86a5a', dirtLight: '#e08a74', dirtDark: '#8a3e3c', grass: '#58cc80', grassDark: '#2f9c5c', grassLight: '#b0f4b4', pebble: '#ffe0b8', rockTones: ['#d8786a', '#f0c088', '#5aa0c8'], rock: 'strata', decor: ['flower', 'clover'], flowers: ['#ff6a9a', '#ffd24d', '#6ab8ff', '#ffffff'], tufts: true, under: 'soft' },
  }),
  comb: world('comb', '벌집 성', '발밑이 온통 빈 방! 맞을 때마다 한 층씩 떨어져요', {
    law: { icon: '🐝', name: '빈 방 가득한 성', text: '얇은 벽이라 맞으면 아래층으로 떨어져요' },
    season: 'summer', tint: 'evening', sky: ['#f0a83c', '#ffd47c', '#fff4cc'], far: '#e4b45c', mid: ['#d09838', '#f8d884'], near: ['#d8a84c', '#a87828'],
    abyss: { kind: 'honey', word: '꿀', cloud: '#ffe49a', shade: '#f0b040', deep: '#b87418', water: 'rgba(255,220,120,0.85)' }, homes: 'none',
    ground: { shape: 'wall', smooth: 0.35, gloss: 0.5, dirt: '#eeb040', dirtLight: '#ffcc64', dirtDark: '#b87820', grass: '#ffdc7c', grassDark: '#e8a838', grassLight: '#fff4c0', pebble: '#fff0b8', rockTones: ['#f0b040', '#dc9830', '#ffc85c'], rock: 'wax', under: 'soft', outline: '#8a5414', decor: ['flower'], flowers: ['#ffffff', '#ff9a5c'] },
  }),
  balloons: world('balloons', '열기구 나루', '섬이 풍선 세 개에 매달려 있어요. 셋 다 터뜨리면 추락!', {
    law: { icon: '🎈', name: '풍선에 매달린 섬', text: '상대 풍선을 쏘면 섬이 내려앉고, 셋 다 터지면 떨어져요' },
    season: 'spring', tint: 'morning', sky: ['#6cc0f0', '#ffd8c4', '#fff0d8'], far: '#b0cce0', mid: ['#a0b8d4', '#e0ecf4'], near: ['#a8c4d8', '#7898b8'], ambient: 'pollen',
    abyss: { cloud: '#fff8f0', shade: '#f4d4cc', deep: '#a8a4d0', water: 'rgba(240,240,255,0.85)' }, homes: 'none',
    ground: { smooth: 0.4, pattern: 'plank', dirt: '#9a6a42', dirtLight: '#b88456', dirtDark: '#684426', grass: '#80c854', grassDark: '#4e9638', grassLight: '#c8f090', pebble: '#d8bc98', rockTones: ['#a87c58', '#94683e', '#bc9068'], decor: ['flower', 'fern', 'clover'], flowers: ['#ffffff', '#ffd24d', '#ff8ab0'], tufts: true, under: 'loam' },
  }),
};
export const WORLD_ORDER = ['moon', 'volcano', 'ships', 'candy', 'palace', 'balloons', 'desert', 'clock', 'comb', 'planet', 'park', 'mirror'];
