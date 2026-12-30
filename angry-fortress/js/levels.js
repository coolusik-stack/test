// Forest map themes (look + landscape layout), fort blueprints and neutral props.

import { WORLD_THEMES, WORLD_ORDER } from './worlds.js';

const PAL = {
  // shared soil tones, tweaked per theme below
  soil: { dirt: '#7a4a26', dirtLight: '#96603a', dirtDark: '#4f2c14', root: '#3e2210', pebble: '#b59a7a', pebble2: '#8c7358', pebbleDark: '#2e1a0c', outline: '#2e1a0c' },
};

export const THEMES = {
  oak: {
    id: 'oak',
    season: 'spring',
    name: '도토리 숲',
    desc: '언덕 하나를 사이에 두고. 낮은 풀밭의 도토리 나무냐, 높은 언덕 어깨냐',
    layout: { fixed: 'oak' },
    sky: ['#5fb6ea', '#a8dcf5', '#e9f8e8'],
    sun: { x: 0.78, y: 0.16, color: '#fff7cf', glow: 'rgba(255,246,200,0.6)' },
    rays: 'rgba(255,250,215,0.10)',
    clouds: 5,
    cloud: 'rgba(255,255,255,0.95)',
    cloudShade: 'rgba(200,228,240,0.9)',
    far: '#9cc9a0', // distant forest line
    mid: ['#6fae76', '#86c38a'], // mid trees: body, highlight
    near: ['#94c49b', '#7d9272'], // big background trunks: canopy, trunk
    mist: 'rgba(235,250,235,0.35)',
    trees: ['oak', 'oak', 'chestnut'],
    ambient: 'pollen',
    leaf: ['rgba(120,200,80,0.75)', 'rgba(170,215,90,0.7)'],
    sea: { top: 'rgba(70,170,200,0.78)', bottom: 'rgba(26,92,120,0.95)', foam: '#e8fbff', reed: '#5d8f3a' },
    abyss: { cloud: '#ffffff', shade: '#d6ebf7', deep: '#8fb9d8', water: 'rgba(225,245,255,0.85)' },
    ground: {
      ...PAL.soil,
      grass: '#67c23a', grassDark: '#3b8f27', grassLight: '#b9ee72',
      deep: 'rgba(30,12,2,0.5)', bevel: 'rgba(35,15,4,0.22)', scorch: 'rgba(40,20,8,0.8)', cave: 'rgba(40,20,8,0.92)',
      decor: ['fern', 'bush', 'clover', 'mushroom', 'flower'],
      flowers: ['#ff7aa8', '#ffffff', '#ffd24d', '#b38cff'],
      mushrooms: ['#e5452f', '#c98a4a'],
    },
  },
  maple: {
    id: 'maple',
    season: 'autumn',
    name: '단풍 협곡',
    desc: '협곡을 잇는 얇은 흙다리 하나. 건널까, 끊을까',
    layout: { fixed: 'maple' },
    sky: ['#f39b5c', '#ffcf94', '#fff1d6'],
    sun: { x: 0.24, y: 0.22, color: '#fff3d0', glow: 'rgba(255,214,140,0.6)' },
    rays: 'rgba(255,225,170,0.12)',
    clouds: 4,
    cloud: 'rgba(255,244,228,0.9)',
    cloudShade: 'rgba(255,212,170,0.85)',
    far: '#e0a078',
    mid: ['#cf6d45', '#e8925a'],
    near: ['#dd9166', '#9a6a4c'],
    mist: 'rgba(255,230,200,0.35)',
    trees: ['maple', 'maple', 'oak'],
    ambient: 'leaf',
    leaf: ['rgba(230,110,40,0.85)', 'rgba(245,170,50,0.85)', 'rgba(205,60,40,0.8)'],
    sea: { top: 'rgba(70,175,190,0.8)', bottom: 'rgba(24,100,120,0.95)', foam: '#eafffb', reed: '#8a7a3a' },
    abyss: { cloud: '#fff4e6', shade: '#ffd3ad', deep: '#d98a6a', water: 'rgba(235,250,250,0.85)' },
    ground: {
      ...PAL.soil,
      dirt: '#8a4f2a', dirtLight: '#a8683d', dirtDark: '#5a3016',
      grass: '#d9a03a', grassDark: '#a8661f', grassLight: '#ffd27a',
      deep: 'rgba(60,20,2,0.45)', bevel: 'rgba(80,30,5,0.2)', scorch: 'rgba(60,24,6,0.75)', cave: 'rgba(60,26,8,0.92)',
      decor: ['leaves', 'bush', 'mushroom', 'leaves'],
      leaves: ['#e0662a', '#f2a33a', '#c9432b', '#f6c44f'],
      mushrooms: ['#c98a4a', '#e5452f'],
    },
  },
  pine: {
    id: 'pine',
    season: 'autumn',
    name: '소나무 절벽',
    desc: '6m 절벽 위에서 내려다볼까, 절벽 밑 소나무 명당을 차지할까',
    layout: { fixed: 'pine' },
    sky: ['#86b4cf', '#c3dde6', '#eef6ef'],
    sun: { x: 0.7, y: 0.2, color: '#fffbe8', glow: 'rgba(255,250,230,0.5)' },
    rays: 'rgba(255,255,240,0.09)',
    clouds: 3,
    cloud: 'rgba(255,255,255,0.85)',
    cloudShade: 'rgba(210,225,232,0.85)',
    far: '#9fbcb8',
    mid: ['#5e8c7c', '#76a291'],
    near: ['#7ea396', '#6a5a4a'],
    mist: 'rgba(240,248,245,0.55)',
    trees: ['pine', 'pine', 'chestnut'],
    ambient: 'mist',
    leaf: ['rgba(90,140,90,0.7)'],
    sea: { top: 'rgba(90,160,180,0.8)', bottom: 'rgba(30,80,100,0.95)', foam: '#f2fbff', reed: '#6b7f3f' },
    abyss: { cloud: '#f7fafa', shade: '#d3e0e3', deep: '#8fa7b0', water: 'rgba(235,245,250,0.85)' },
    ground: {
      ...PAL.soil,
      dirt: '#6d4a33', dirtLight: '#86604a', dirtDark: '#452c1c',
      grass: '#5aa05a', grassDark: '#2f6e3c', grassLight: '#a6d98a',
      deep: 'rgba(20,14,6,0.5)', bevel: 'rgba(25,18,8,0.22)', scorch: 'rgba(30,20,10,0.8)', cave: 'rgba(30,20,12,0.92)',
      decor: ['fern', 'needles', 'mushroom', 'fern', 'clover'],
      mushrooms: ['#c98a4a', '#e8dcc0'],
    },
  },
  night: {
    id: 'night',
    season: 'summer',
    name: '반딧불 징검다리',
    desc: '버섯 트램펄린으로 떠 있는 돌섬을 건너뛰기',
    layout: { fixed: 'night' },
    sky: ['#101a3c', '#233a6b', '#3e5f8a'],
    sun: { x: 0.62, y: 0.16, color: '#fff4d6', glow: 'rgba(200,220,255,0.28)', moon: true },
    rays: null,
    clouds: 3,
    cloud: 'rgba(120,140,190,0.55)',
    cloudShade: 'rgba(70,85,140,0.6)',
    far: '#2a3d5f',
    mid: ['#223452', '#2d4468'],
    near: ['#2a3f62', '#2c2a36'],
    mist: 'rgba(120,150,210,0.18)',
    night: true,
    trees: ['chestnut', 'oak', 'chestnut'],
    ambient: 'firefly',
    leaf: ['rgba(120,170,140,0.5)'],
    sea: { top: 'rgba(60,100,160,0.8)', bottom: 'rgba(12,28,60,0.97)', foam: '#bfd6ff', reed: '#2f4a3a' },
    abyss: { cloud: '#8fa2d6', shade: '#5b6aa6', deep: '#141c3d', water: 'rgba(190,215,255,0.75)' },
    ground: {
      ...PAL.soil,
      dirt: '#4a3a3a', dirtLight: '#5e4a48', dirtDark: '#2c2124',
      grass: '#3f8a6a', grassDark: '#245a48', grassLight: '#7fd0a8',
      deep: 'rgba(5,4,12,0.55)', bevel: 'rgba(0,0,0,0.25)', scorch: 'rgba(10,8,14,0.8)', cave: 'rgba(12,10,18,0.94)',
      decor: ['fern', 'glowshroom', 'bush', 'glowshroom'],
      mushrooms: ['#7ff0e0', '#b9a2ff'],
    },
  },

  // ---- spring
  blossom: {
    id: 'blossom',
    season: 'spring',
    name: '벚꽃 분지',
    desc: '벚꽃이 핀 분지 바닥으로 내려갈까, 가장자리에서 버틸까',
    layout: { fixed: 'blossom' },
    sky: ['#7cc4ee', '#c5e6f7', '#fff0f4'],
    sun: { x: 0.72, y: 0.15, color: '#fffbea', glow: 'rgba(255,240,245,0.6)' },
    rays: 'rgba(255,240,245,0.12)',
    clouds: 5,
    cloud: 'rgba(255,255,255,0.95)',
    cloudShade: 'rgba(240,215,230,0.9)',
    far: '#e8bfd2',
    mid: ['#e99bbd', '#f8c6da'],
    near: ['#f2b3cb', '#7a5658'],
    mist: 'rgba(255,235,242,0.38)',
    trees: ['blossom', 'blossom', 'oak'],
    ambient: 'petal',
    leaf: ['rgba(255,190,214,0.85)'],
    sea: { top: 'rgba(90,180,210,0.78)', bottom: 'rgba(30,100,130,0.95)', foam: '#fff4f8', reed: '#6aa04a' },
    abyss: { cloud: '#fff6fa', shade: '#f6d6e4', deep: '#c4a0c8', water: 'rgba(250,240,250,0.85)' },
    ground: {
      ...PAL.soil,
      dirt: '#7a4c34', dirtLight: '#9a6646', dirtDark: '#4e2e1c',
      grass: '#7fd04e', grassDark: '#4a9a30', grassLight: '#c8f08a',
      deep: 'rgba(40,14,10,0.45)', bevel: 'rgba(40,16,8,0.2)', scorch: 'rgba(50,22,12,0.78)', cave: 'rgba(46,22,14,0.92)',
      decor: ['flower', 'leaves', 'clover', 'flower', 'bush'],
      flowers: ['#ffd0e0', '#ffffff', '#ff9cc0', '#fff1a8'],
      leaves: ['#ffc6da', '#ffe2ec', '#ff9fc0'],
      mushrooms: ['#e5452f', '#c98a4a'],
    },
  },
  mole: {
    id: 'mole',
    season: 'spring',
    name: '두더지 굴 산',
    desc: '산 밑을 뚫은 굴에 숨을까, 트램펄린 타고 꼭대기로',
    layout: { fixed: 'mole' },
    sky: ['#6fbde8', '#b6e0f2', '#eefae0'],
    sun: { x: 0.3, y: 0.17, color: '#fffbe0', glow: 'rgba(255,250,215,0.55)' },
    rays: 'rgba(255,250,220,0.1)',
    clouds: 6,
    cloud: 'rgba(255,255,255,0.95)',
    cloudShade: 'rgba(205,232,238,0.9)',
    far: '#a8d4a0',
    mid: ['#7cc06a', '#9fd884'],
    near: ['#a6d48e', '#7a6448'],
    mist: 'rgba(240,255,230,0.32)',
    trees: ['blossom', 'oak', 'chestnut'],
    ambient: 'pollen',
    leaf: ['rgba(140,210,90,0.75)'],
    sea: { top: 'rgba(70,175,200,0.78)', bottom: 'rgba(26,96,120,0.95)', foam: '#effffb', reed: '#5d9a3a' },
    abyss: { cloud: '#ffffff', shade: '#d8f0e6', deep: '#9cc8b4', water: 'rgba(230,250,245,0.85)' },
    ground: {
      ...PAL.soil,
      dirt: '#7c5232', dirtLight: '#9a6c46', dirtDark: '#4e3018',
      grass: '#6fcc40', grassDark: '#3c9426', grassLight: '#c2f27a',
      deep: 'rgba(30,14,4,0.5)', bevel: 'rgba(35,15,4,0.22)', scorch: 'rgba(40,20,8,0.8)', cave: 'rgba(36,20,10,0.94)',
      decor: ['flower', 'clover', 'fern', 'flower', 'mushroom'],
      flowers: ['#ffe14d', '#ffffff', '#ff8fb0', '#9fd0ff'],
      mushrooms: ['#e5452f', '#c98a4a'],
    },
  },
  // ---- summer
  sunflower: {
    id: 'sunflower',
    season: 'summer',
    name: '해바라기 비탈',
    desc: '한쪽으로 기운 섬. 높은 끝은 얇고, 낮은 쪽은 두꺼워요',
    layout: { fixed: 'sunflower' },
    sky: ['#3ea8f0', '#8fd2fa', '#e6f8ff'],
    sun: { x: 0.8, y: 0.12, color: '#fff6c2', glow: 'rgba(255,240,170,0.7)' },
    rays: 'rgba(255,245,200,0.14)',
    clouds: 6,
    cloud: 'rgba(255,255,255,0.98)',
    cloudShade: 'rgba(200,228,246,0.9)',
    far: '#8ec88a',
    mid: ['#5aae4a', '#7cc864'],
    near: ['#86c46c', '#7a5e3a'],
    mist: 'rgba(240,255,235,0.25)',
    trees: ['oak', 'chestnut', 'oak'],
    ambient: 'pollen',
    leaf: ['rgba(120,200,80,0.75)'],
    sea: { top: 'rgba(60,170,215,0.8)', bottom: 'rgba(20,90,130,0.95)', foam: '#effaff', reed: '#5d9a3a' },
    abyss: { cloud: '#ffffff', shade: '#d4ecfa', deep: '#86b8dc', water: 'rgba(225,245,255,0.85)' },
    ground: {
      ...PAL.soil,
      dirt: '#86552c', dirtLight: '#a8703e', dirtDark: '#583418',
      grass: '#5cc23a', grassDark: '#2f8e22', grassLight: '#b4ee6c',
      deep: 'rgba(36,16,4,0.48)', bevel: 'rgba(40,18,4,0.22)', scorch: 'rgba(44,22,8,0.8)', cave: 'rgba(40,22,10,0.92)',
      decor: ['sunflower', 'clover', 'sunflower', 'bush', 'flower'],
      flowers: ['#ffd24d', '#ffffff', '#ff8a5c'],
      mushrooms: ['#e5452f', '#c98a4a'],
    },
  },
  arch: {
    id: 'arch',
    season: 'summer',
    name: '무지개 하늘다리',
    desc: '하늘에 뜬 돌다리가 가운데를 가려요. 밑으로 쏠까, 위로 넘길까',
    layout: { fixed: 'arch' },
    sky: ['#2f9ee8', '#86cdf6', '#e8fbff'],
    sun: { x: 0.18, y: 0.14, color: '#fff8d0', glow: 'rgba(255,245,190,0.65)' },
    rays: 'rgba(255,248,210,0.13)',
    rainbow: true,
    clouds: 5,
    cloud: 'rgba(255,255,255,0.98)',
    cloudShade: 'rgba(195,226,246,0.9)',
    far: '#84c4b8',
    mid: ['#4fae7a', '#74c894'],
    near: ['#7cc4a0', '#6e5a44'],
    mist: 'rgba(235,255,250,0.28)',
    trees: ['oak', 'chestnut', 'oak'],
    ambient: 'pollen',
    leaf: ['rgba(120,200,80,0.75)'],
    sea: { top: 'rgba(40,170,210,0.8)', bottom: 'rgba(12,84,128,0.95)', foam: '#f0fcff', reed: '#5d9a3a' },
    abyss: { cloud: '#ffffff', shade: '#cfeaf8', deep: '#6aa8d8', water: 'rgba(220,245,255,0.88)' },
    ground: {
      ...PAL.soil,
      dirt: '#8a6a52', dirtLight: '#a8866a', dirtDark: '#5a4232', pebble: '#c8b8a4', pebble2: '#a8988a',
      grass: '#58c03c', grassDark: '#2c8a26', grassLight: '#b0ec6e',
      deep: 'rgba(30,20,10,0.45)', bevel: 'rgba(35,22,10,0.2)', scorch: 'rgba(40,24,10,0.78)', cave: 'rgba(36,24,14,0.92)',
      decor: ['flower', 'fern', 'clover', 'bush', 'flower'],
      flowers: ['#ffffff', '#ffd24d', '#ff7aa8', '#7ac8ff'],
      mushrooms: ['#e5452f', '#c98a4a'],
    },
  },
  // ---- autumn
  ginkgo: {
    id: 'ginkgo',
    season: 'autumn',
    name: '은행나무 참호',
    desc: '내 언덕 뒤에 숨어서 쏘기. 깊은 참호냐, 높은 집이냐',
    layout: { fixed: 'ginkgo' },
    sky: ['#5aa6dc', '#a9d4ec', '#fff3d0'],
    sun: { x: 0.68, y: 0.2, color: '#fff2c4', glow: 'rgba(255,226,150,0.55)' },
    rays: 'rgba(255,236,180,0.12)',
    clouds: 4,
    cloud: 'rgba(255,252,240,0.92)',
    cloudShade: 'rgba(240,226,190,0.85)',
    far: '#e3c372',
    mid: ['#e2a822', '#f4cc4a'],
    near: ['#ecc24a', '#7e6448'],
    mist: 'rgba(255,244,210,0.32)',
    trees: ['ginkgo', 'ginkgo', 'maple'],
    ambient: 'leaf',
    leaf: ['rgba(245,196,40,0.9)', 'rgba(255,220,90,0.85)', 'rgba(230,160,30,0.85)'],
    sea: { top: 'rgba(70,170,190,0.8)', bottom: 'rgba(24,96,118,0.95)', foam: '#f6fff8', reed: '#a08a3a' },
    abyss: { cloud: '#fffbea', shade: '#f2e2b4', deep: '#d4b46a', water: 'rgba(245,250,240,0.85)' },
    ground: {
      ...PAL.soil,
      dirt: '#86542c', dirtLight: '#a66e3c', dirtDark: '#583216',
      grass: '#c8b23a', grassDark: '#8e7a1e', grassLight: '#f0de78',
      deep: 'rgba(50,24,2,0.45)', bevel: 'rgba(60,30,5,0.2)', scorch: 'rgba(56,26,6,0.75)', cave: 'rgba(56,28,8,0.92)',
      decor: ['leaves', 'bush', 'leaves', 'mushroom'],
      leaves: ['#f6c42a', '#ffdc5a', '#e8a01c', '#fff0a0'],
      mushrooms: ['#c98a4a', '#e5452f'],
    },
  },
  // ---- winter
  snowcliff: {
    id: 'snowcliff',
    season: 'winter',
    name: '살얼음 두 섬',
    desc: '차로는 못 건너는 두 섬. 틈새 얼음 조각을 밟고 튀어 넘어갈까',
    layout: { fixed: 'snowcliff' },
    sky: ['#8fb6d8', '#c9dcec', '#f2f6fa'],
    sun: { x: 0.25, y: 0.2, color: '#ffffff', glow: 'rgba(255,255,255,0.5)' },
    rays: 'rgba(255,255,255,0.08)',
    clouds: 5,
    cloud: 'rgba(255,255,255,0.95)',
    cloudShade: 'rgba(205,218,232,0.92)',
    far: '#c6d6e4',
    mid: ['#8eaabf', '#e8f0f7'],
    near: ['#b8cad8', '#5e5a5c'],
    mist: 'rgba(245,250,255,0.5)',
    trees: ['snowpine', 'snowpine', 'snowoak'],
    ambient: 'snow',
    leaf: ['rgba(255,255,255,0.9)'],
    sea: { top: 'rgba(130,180,215,0.8)', bottom: 'rgba(50,90,130,0.95)', foam: '#ffffff', reed: '#7a8a8a' },
    abyss: { cloud: '#ffffff', shade: '#dde8f2', deep: '#9fb4c8', water: 'rgba(240,248,255,0.88)' },
    ground: {
      ...PAL.soil,
      drip: 'ice', // icicles hang under the islands
      dirt: '#6e5446', dirtLight: '#8a6e5e', dirtDark: '#463228',
      pebble: '#c4c0bc', pebble2: '#9a948e',
      grass: '#f4f8ff', grassDark: '#b4c8de', grassLight: '#ffffff',
      deep: 'rgba(20,24,40,0.45)', bevel: 'rgba(20,24,40,0.2)', scorch: 'rgba(30,26,30,0.75)', cave: 'rgba(30,32,48,0.92)',
      decor: ['bush', 'needles', 'bush', 'fern'],
      mushrooms: ['#c98a4a', '#e8dcc0'],
    },
  },
  igloo: {
    id: 'igloo',
    season: 'winter',
    name: '이글루 눈처마',
    desc: '높은 눈처마 끝이냐, 이글루 지붕 밑이냐',
    layout: { fixed: 'igloo' },
    sky: ['#9ec4e4', '#d2e4f2', '#f6f9fc'],
    sun: { x: 0.74, y: 0.18, color: '#ffffff', glow: 'rgba(255,255,250,0.55)' },
    rays: 'rgba(255,255,250,0.1)',
    clouds: 4,
    cloud: 'rgba(255,255,255,0.95)',
    cloudShade: 'rgba(210,222,236,0.92)',
    far: '#c8d8e6',
    mid: ['#7e9cb2', '#e6eef6'],
    near: ['#b2c6d6', '#5a5658'],
    mist: 'rgba(248,252,255,0.45)',
    trees: ['snowpine', 'snowpine', 'snowoak'],
    ambient: 'snow',
    leaf: ['rgba(255,255,255,0.9)'],
    sea: { top: 'rgba(130,180,215,0.8)', bottom: 'rgba(50,90,130,0.95)', foam: '#ffffff', reed: '#7a8a8a' },
    abyss: { cloud: '#ffffff', shade: '#e0eaf4', deep: '#a8bcd0', water: 'rgba(240,248,255,0.88)' },
    ground: {
      ...PAL.soil,
      drip: 'ice', // icicles hang under the islands
      dirt: '#6a5448', dirtLight: '#866e60', dirtDark: '#44322a',
      pebble: '#c4c0bc', pebble2: '#9a948e',
      grass: '#f6faff', grassDark: '#b8cce2', grassLight: '#ffffff',
      deep: 'rgba(20,24,40,0.42)', bevel: 'rgba(20,24,40,0.2)', scorch: 'rgba(30,26,30,0.75)', cave: 'rgba(40,52,74,0.9)',
      decor: ['bush', 'needles', 'bush'],
      mushrooms: ['#c98a4a', '#e8dcc0'],
    },
  },
  aurora: {
    id: 'aurora',
    season: 'winter',
    name: '오로라 호수',
    desc: '얇게 언 호수. 한 방이면 얼음에 구멍이 나요',
    layout: { fixed: 'aurora' },
    sky: ['#0c1636', '#1c3060', '#3a5a86'],
    sun: { x: 0.18, y: 0.14, color: '#f4f6ff', glow: 'rgba(200,220,255,0.25)', moon: true },
    rays: null,
    clouds: 3,
    cloud: 'rgba(150,170,210,0.5)',
    cloudShade: 'rgba(90,110,160,0.55)',
    far: '#30466c',
    mid: ['#2c4468', '#c8d8ec'],
    near: ['#3a5276', '#2c2a36'],
    mist: 'rgba(160,200,255,0.16)',
    night: true,
    aurora: true,
    trees: ['snowpine', 'snowoak', 'snowpine'],
    ambient: 'snow',
    leaf: ['rgba(255,255,255,0.85)'],
    sea: { top: 'rgba(80,120,180,0.8)', bottom: 'rgba(14,30,64,0.97)', foam: '#d6e6ff', reed: '#40505a' },
    abyss: { cloud: '#a8b8e0', shade: '#6a7ab4', deep: '#16204a', water: 'rgba(200,225,255,0.75)' },
    ground: {
      ...PAL.soil,
      drip: 'ice', // icicles hang under the islands
      dirt: '#4e4450', dirtLight: '#62566a', dirtDark: '#2e2834',
      pebble: '#9aa2b8', pebble2: '#7a8098',
      grass: '#dfe9f8', grassDark: '#8fa4c4', grassLight: '#ffffff',
      deep: 'rgba(6,8,20,0.55)', bevel: 'rgba(0,0,10,0.25)', scorch: 'rgba(10,10,20,0.8)', cave: 'rgba(10,12,26,0.94)',
      decor: ['bush', 'glowshroom', 'needles', 'bush'],
      mushrooms: ['#7ff0e0', '#b9a2ff'],
    },
  },
};

// 층층 구름섬 wears the summer sky of 무지개 하늘다리 (its own map, the arch's colours).
THEMES.tiers = { ...THEMES.arch, id: 'tiers', name: '층층 구름섬', desc: '세 층으로 쌓인 섬. 맨 위에서 쏠까, 아래층에 숨을까', layout: { fixed: 'tiers' }, rainbow: false };

// 다랑이 논 wears the spring sky of 벚꽃 분지.
THEMES.paddy = { ...THEMES.blossom, id: 'paddy', name: '다랑이 논', desc: '계단처럼 쌓인 논. 물이 층층이 흘러내려요. 얇은 논은 한 방에 깨져요', layout: { fixed: 'paddy' } };

// 단풍 벼랑 선반 wears the autumn of 단풍 협곡.
THEMES.cliffs = { ...THEMES.maple, id: 'cliffs', name: '단풍 벼랑 선반', desc: '두 벼랑에 매달린 선반. 상대 선반을 깨서 아래로 떨어뜨려요', layout: { fixed: 'cliffs' } };

// 얼음 누각 wears the winter day of 살얼음 두 섬.
THEMES.pavilion = { ...THEMES.snowcliff, id: 'pavilion', name: '얼음 누각', desc: '가운데 떠 있는 3층 얼음 누각. 위층일수록 받쳐 줄 층이 많아요', layout: { fixed: 'pavilion' } };

// 삼층 다리 wears the summer of 해바라기 비탈.
THEMES.decks = { ...THEMES.sunflower, id: 'decks', name: '삼층 다리', desc: '세 층으로 놓인 긴 다리. 같은 층끼리는 곧장 쏘고, 다른 층은 틈으로 넘겨요', layout: { fixed: 'decks' } };

// 낙엽 우물 wears the autumn of 은행나무 참호.
THEMES.well = { ...THEMES.ginkgo, id: 'well', name: '낙엽 우물', desc: '가운데 깊은 우물. 벽에 매달린 선반을 따라 바닥의 명당까지', layout: { fixed: 'well' } };

// 빙하 틈새 wears the winter day of 이글루 눈처마.
THEMES.crevasse = { ...THEMES.igloo, id: 'crevasse', name: '빙하 틈새', desc: '끝없는 얼음 틈 속 다리 두 층. 아래 다리가 깨지면 끝이에요', layout: { fixed: 'crevasse' } };

// 왕버섯 숲 wears the spring of 도토리 숲.
THEMES.shrooms = { ...THEMES.oak, id: 'shrooms', name: '왕버섯 숲', desc: '키가 다른 버섯 갓 위에서 쏘기. 가운데 왕버섯은 높지만 밑이 구름이에요', layout: { fixed: 'shrooms' } };

// The four shapes the other maps don't have (distance, height, a ceiling):
// 외딴 꽃섬 wears the spring of 벚꽃 분지.
THEMES.islet = { ...THEMES.blossom, id: 'islet', name: '외딴 꽃섬', desc: '작은 섬 하나에 둘이. 가까워서 한 방 한 방이 크고, 섬 끝이 바로 뒤예요', layout: { fixed: 'islet' } };
// 하늘 기둥 wears the summer of 해바라기 비탈.
THEMES.pillars = { ...THEMES.sunflower, id: 'pillars', name: '하늘 기둥', desc: '멀리 떨어진 두 돌기둥. 바람을 읽어야 닿아요. 낮은 징검돌로 내려가면 가까워져요', layout: { fixed: 'pillars' } };
// 천년 참나무 wears the summer sky of 무지개 하늘다리 (without its rainbow).
THEMES.bigtree = { ...THEMES.arch, id: 'bigtree', name: '천년 참나무', desc: '가운데 거대한 나무. 넘겨 쏠까, 옹이 구멍으로 낮게 쏠까, 가지를 타고 오를까', layout: { fixed: 'bigtree' }, rainbow: false };
// 포개진 벼랑 wears the autumn of 소나무 절벽.
THEMES.overhang = { ...THEMES.pine, id: 'overhang', name: '포개진 벼랑', desc: '높은 섬이 낮은 섬 위로 뻗어 있어요. 위는 내려다보고, 아래는 처마 밑에 숨어요', layout: { fixed: 'overhang' } };
// 고리 바위 wears the autumn of 단풍 협곡.
THEMES.ring = { ...THEMES.maple, id: 'ring', name: '고리 바위', desc: '가운데 떠 있는 고리 모양 바위. 넘겨 쏘거나, 꼭대기에 오르거나, 고리 속에 숨어요', layout: { fixed: 'ring' } };
// 고드름 동굴 wears the winter day of 살얼음 두 섬.
THEMES.icecave = { ...THEMES.snowcliff, id: 'icecave', name: '고드름 동굴', desc: '동굴 천장 아래에선 낮게만 쏠 수 있어요. 지붕에 올라가면 높이 쏘지만 훤히 보여요', layout: { fixed: 'icecave' } };

// What each map's ground is made of (see makeRockPattern in terrain.js): the rock under the topsoil,
// the soil's colours and the stones in it. All drawn at load, so a new material costs no download.
// A map not listed keeps its season's loam over round boulders.
const MATERIALS = {
  // warm layered sandstone
  sandstone: { under: 'soft', rock: 'strata', dirt: '#a8703e', dirtLight: '#c48a52', dirtDark: '#7a4c26', pebble: '#ecd2a8', pebble2: '#d8b282', pebbleDark: '#6e4420', root: '#5a3214',
    rockTones: ['#c88a50', '#b07440', '#d8a368', '#a06838', '#e2b57e', '#bb7e48'], joint: '#6a3c1c', outline: '#3e200c' },
  // red clay, laid in flat slabs
  redclay: { under: 'stone', rock: 'slabs', dirt: '#9a5434', dirtLight: '#b66a44', dirtDark: '#6e3820', pebble: '#e0b08a', pebble2: '#c98e6a', pebbleDark: '#5a2a16', root: '#4a2210',
    rockTones: ['#9a4e30', '#b2603c', '#86422a', '#c47048', '#a85836'], joint: '#3e1a0c', outline: '#3a1608' },
  // blue-grey slate
  slate: { under: 'stone', rock: 'slabs', dirt: '#6a5646', dirtLight: '#806a58', dirtDark: '#463830', pebble: '#b8bcc4', pebble2: '#9ea4ae', pebbleDark: '#3e424c', root: '#3a2a1e',
    rockTones: ['#6a7280', '#5a6270', '#7c8494', '#646c7c', '#56606e'], joint: '#262a32', outline: '#22262e' },
  // pale chalk and limestone
  chalk: { under: 'soft', rock: 'boulders', dirt: '#b8a080', dirtLight: '#d0bc9c', dirtDark: '#8e7a5e', pebble: '#f6efe2', pebble2: '#e6dcc8', pebbleDark: '#7a6a52', root: '#6a5038',
    rockTones: ['#d8ccb6', '#c8bba2', '#e6dcc8', '#bfb096'], joint: '#8a7c64', outline: '#4a3e2c' },
  // dark, rooty humus
  humus: { under: 'beard', rock: 'roots', dirt: '#5e4430', dirtLight: '#765638', dirtDark: '#3a2818', pebble: '#9a8a76', pebble2: '#b09a82', pebbleDark: '#2a1e12', root: '#8a5c36',
    rockTones: ['#6a5a4e', '#766454', '#5c4e44'], joint: '#3a2c20', outline: '#22160c', deep: 'rgba(30,14,4,0.3)' },
  // glacier ice
  glacier: { rock: 'shards', dirt: '#9fbad4', dirtLight: '#c4dcef', dirtDark: '#7896b6', pebble: '#eef6ff', pebble2: '#d8e8f6', pebbleDark: '#5e7ea0', root: '#6a8cb0',
    rockTones: ['#b6d2ea', '#c8e0f2', '#a2c4e2', '#d6eaf8', '#aacbe6'], joint: '#7a9cc2', outline: '#3a5678', deep: 'rgba(20,50,100,0.28)', cave: 'rgba(16,30,58,0.92)' },
};
const MATERIAL_OF = {
  blossom: 'chalk', paddy: 'humus', shrooms: 'humus', islet: 'sandstone',
  sunflower: 'sandstone', pillars: 'sandstone', bigtree: 'humus', arch: 'redclay', tiers: 'chalk', decks: 'slate',
  maple: 'redclay', cliffs: 'sandstone', well: 'humus', overhang: 'slate', ring: 'chalk',
  pavilion: 'glacier', crevasse: 'glacier', icecave: 'slate',
};
for (const [id, m] of Object.entries(MATERIAL_OF)) THEMES[id] = { ...THEMES[id], ground: { ...THEMES[id].ground, ...MATERIALS[m] }, material: m };

// What each map sees in the distance (scene.js draws it): the shape of the far islands, the colour
// they fade to, where the sun hangs and the time of day. Maps that share a season's sky still get
// their own horizon. shape: round | pine trees, mesa (sandstone buttes), spire (rock needles),
// shroom (giant mushrooms), bigtree (giant trees), arch (stone arches), peak (snowy peaks),
// terrace (stepped paddies). sun: [x, y] as a share of the screen. tint: morning | noon | evening |
// haze (leans the season's sky that way). far/mid: the distant colours, as in THEMES.
const BACKDROP = {
  oak: { shape: 'round' },
  blossom: { shape: 'round', tint: 'morning' },
  paddy: { shape: 'terrace', sun: [0.22, 0.2], far: '#b2d3a6', mid: ['#8cbc7c', '#c6e6a6'] },
  shrooms: { shape: 'shroom', sun: [0.3, 0.19], tint: 'haze', far: '#c8b4a6', mid: ['#c07c62', '#f2d0b8'] },
  islet: { shape: 'arch', sun: [0.34, 0.13], tint: 'noon', far: '#d8c0b0', mid: ['#d49a7c', '#f4c8b0'] },
  mole: { shape: 'round', sun: [0.62, 0.18] },
  sunflower: { shape: 'mesa', far: '#dcc394', mid: ['#cf9a5c', '#f0c88a'] },
  night: { shape: 'round' },
  pillars: { shape: 'spire', sun: [0.5, 0.1], tint: 'evening', far: '#d8b58e', mid: ['#b9845a', '#e8b07a'] },
  bigtree: { shape: 'bigtree', sun: [0.64, 0.14], tint: 'noon' },
  arch: { shape: 'arch', far: '#d9b8a0', mid: ['#c4805e', '#eaa882'] },
  tiers: { shape: 'round', sun: [0.84, 0.2], tint: 'morning' },
  decks: { shape: 'spire', sun: [0.3, 0.22], tint: 'evening', far: '#a9b4c2', mid: ['#7f8c9e', '#b4c0d0'] },
  maple: { shape: 'mesa', far: '#dba486', mid: ['#bd6c48', '#e69466'] },
  cliffs: { shape: 'mesa', sun: [0.82, 0.24], tint: 'evening', far: '#e2b08a', mid: ['#c87c4c', '#eeaa76'] },
  well: { shape: 'round', sun: [0.42, 0.12], tint: 'haze' },
  overhang: { shape: 'spire', sun: [0.2, 0.17], far: '#9fb0b8', mid: ['#6c7f88', '#93a6ae'] },
  ring: { shape: 'arch', sun: [0.56, 0.12], tint: 'noon', far: '#e2d0bc', mid: ['#c8b096', '#ede0cc'] },
  ginkgo: { shape: 'round' },
  pine: { shape: 'pine' },
  snowcliff: { shape: 'peak', far: '#cfdbe8', mid: ['#93abc2', '#ffffff'] },
  igloo: { shape: 'pine' },
  pavilion: { shape: 'peak', sun: [0.62, 0.15], tint: 'morning', far: '#d6dcea', mid: ['#9aa8c6', '#ffffff'] },
  crevasse: { shape: 'peak', sun: [0.36, 0.2], tint: 'noon', far: '#c4d8ec', mid: ['#7c9cc0', '#ffffff'] },
  icecave: { shape: 'peak', sun: [0.86, 0.22], tint: 'haze', far: '#d0dae4', mid: ['#8fa2b6', '#f4f8fc'] },
  aurora: { shape: 'peak', far: '#34507a', mid: ['#2c4468', '#c8d8ec'] },
};
// leans a sky toward a time of day: [top, middle, bottom] targets and how far
const TINTS = {
  morning: [['#7cbcef', 0.15], ['#ffd8cc', 0.3], ['#ffe8d8', 0.45]],
  noon: [['#2a86de', 0.3], ['#78c2f0', 0.2], ['#e8f6ff', 0.2]],
  evening: [['#5a8fd0', 0.2], ['#ffd29a', 0.35], ['#ffc884', 0.5]],
  haze: [['#a8c0d0', 0.35], ['#dce4e8', 0.3], ['#eef0ee', 0.3]],
};
const hexMix = (a, b, t) => {
  const p = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
};
for (const [id, b] of Object.entries(BACKDROP)) {
  const t = THEMES[id];
  const tint = TINTS[b.tint];
  THEMES[id] = {
    ...t,
    backdrop: b.shape,
    tint: b.tint,
    sun: b.sun ? { ...t.sun, x: b.sun[0], y: b.sun[1] } : t.sun,
    sky: tint ? t.sky.map((c, i) => hexMix(c, tint[i][0], tint[i][1])) : t.sky,
    far: b.far || t.far,
    mid: b.mid || t.mid,
  };
}

// Every map's distance is one painted picture (assets/sky/<id>.webp, made from the BACKDROP idea
// above) instead of the drawn sky, sun and two layers of far islands. scene.js falls back to the
// drawn backdrop until the picture has loaded, or if it can't.
for (const id of Object.keys(THEMES)) THEMES[id] = { ...THEMES[id], skyArt: `assets/sky/${id}.webp` };

Object.assign(THEMES, WORLD_THEMES);

// Menu order: the other worlds first, then through the year, spring to winter.
export { WORLD_ORDER };
export const THEME_ORDER = [...WORLD_ORDER, 'oak', 'blossom', 'paddy', 'shrooms', 'islet', 'mole', 'sunflower', 'night', 'pillars', 'bigtree', 'arch', 'tiers', 'decks', 'maple', 'cliffs', 'well', 'overhang', 'ring', 'ginkgo', 'pine', 'snowcliff', 'igloo', 'pavilion', 'crevasse', 'icecave', 'aurora'];
export const SEASONS = { spring: '봄', summer: '여름', autumn: '가을', winter: '겨울' };

// Fort blueprints. x is measured from the fort's back edge toward the enemy,
// y from the ground to the block centre. Units: meters.
const P = 0.26; // plank thickness
// Forts sit 3 m in front of the captain and stay under ~2.6 m, so lobs above ~35°
// clear your own wall while flat shots from the enemy get blocked.
export const FORTS = [
  {
    name: 'gate',
    blocks: [
      { m: 'wood', x: 0.13, y: 0.85, w: P, h: 1.7 },
      { m: 'wood', x: 1.87, y: 0.85, w: P, h: 1.7 },
      { m: 'wood', x: 1.0, y: 1.7 + P / 2, w: 2.3, h: P },
      { m: 'stone', x: 1.0, y: 0.36, w: 0.72, h: 0.72 },
      { m: 'leaf', x: 0.6, y: 1.7 + P + 0.3, w: 0.6, h: 0.6, swap: true },
      { m: 'leaf', x: 1.4, y: 1.7 + P + 0.3, w: 0.6, h: 0.6, swap: true },
    ],
  },
  {
    name: 'tower',
    blocks: [
      { m: 'stone', x: 0.45, y: 0.4, w: 0.8, h: 0.8 },
      { m: 'stone', x: 1.35, y: 0.4, w: 0.8, h: 0.8 },
      { m: 'wood', x: 0.9, y: 0.8 + P / 2, w: 2.0, h: P },
      { m: 'leaf', x: 0.2, y: 0.8 + P + 0.5, w: P, h: 1.0 },
      { m: 'leaf', x: 1.6, y: 0.8 + P + 0.5, w: P, h: 1.0 },
      { m: 'wood', x: 0.9, y: 0.8 + P + 1.0 + P / 2, w: 2.0, h: P },
    ],
  },
  {
    name: 'bunker',
    blocks: [
      { m: 'wood', x: 0.15, y: 0.7, w: P, h: 1.4 },
      { m: 'wood', x: 1.05, y: 0.7, w: P, h: 1.4 },
      { m: 'wood', x: 1.95, y: 0.7, w: P, h: 1.4 },
      { m: 'stone', x: 1.05, y: 1.4 + P / 2, w: 2.4, h: P },
      { m: 'hive', x: 0.6, y: 0.35, w: 0.7, h: 0.7 },
      { m: 'mushroom', x: 1.05, y: 1.4 + P + 0.3, w: 0.7, h: 0.6 },
    ],
  },
  {
    name: 'stack',
    blocks: [
      { m: 'wood', x: 0.4, y: 0.4, w: 0.8, h: 0.8 },
      { m: 'wood', x: 1.3, y: 0.4, w: 0.8, h: 0.8 },
      { m: 'stone', x: 0.85, y: 0.8 + 0.4, w: 0.8, h: 0.8 },
      { m: 'leaf', x: 0.85, y: 1.6 + 0.35, w: 0.7, h: 0.7, swap: true },
      { m: 'mushroom', x: 1.75, y: 0.3, w: 0.6, h: 0.6 },
    ],
  },
  {
    name: 'logwall',
    blocks: [
      { m: 'log', x: 1.1, y: 0.28, w: 2.2, h: 0.56 },
      { m: 'log', x: 1.1, y: 0.84, w: 2.0, h: 0.56 },
      { m: 'wood', x: 0.35, y: 1.12 + 0.5, w: P, h: 1.0 },
      { m: 'wood', x: 1.85, y: 1.12 + 0.5, w: P, h: 1.0 },
      { m: 'leaf', x: 1.1, y: 2.12 + P / 2, w: 2.0, h: P },
    ],
  },
  {
    name: 'hut',
    blocks: [
      { m: 'leaf', x: 0.2, y: 0.6, w: 0.4, h: 1.2 },
      { m: 'leaf', x: 1.6, y: 0.6, w: 0.4, h: 1.2 },
      { m: 'wood', x: 0.9, y: 1.2 + P / 2, w: 2.0, h: P },
      { m: 'stone', x: 0.9, y: 0.35, s: 'circle', r: 0.35 },
      { m: 'hive', x: 0.9, y: 1.2 + P + 0.33, w: 0.66, h: 0.66 },
    ],
  },
];

// Neutral props scattered over the middle of the map. `slope` = how much tilt they tolerate.
export const PROPS = [
  {
    name: 'hive-pile',
    weight: 2,
    blocks: [
      { m: 'hive', x: 0.4, y: 0.35, w: 0.7, h: 0.7 },
      { m: 'wood', x: 0.4, y: 0.7 + P / 2, w: 1.4, h: P },
      { m: 'leaf', x: 0.4, y: 0.7 + P + 0.3, s: 'circle', r: 0.3 },
    ],
  },
  {
    name: 'pillars',
    weight: 1,
    blocks: [
      { m: 'stone', x: 0.2, y: 0.9, w: 0.34, h: 1.8 },
      { m: 'stone', x: 1.6, y: 0.9, w: 0.34, h: 1.8 },
      { m: 'wood', x: 0.9, y: 1.8 + P / 2, w: 2.0, h: P },
      { m: 'hive', x: 0.9, y: 1.8 + P + 0.33, w: 0.66, h: 0.66 },
    ],
  },
  {
    name: 'boulders',
    weight: 1,
    blocks: [
      { m: 'stone', x: 0.4, y: 0.45, s: 'circle', r: 0.45 },
      { m: 'mushroom', x: 1.35, y: 0.35, w: 0.7, h: 0.7 },
    ],
  },
  {
    name: 'logs',
    weight: 2,
    blocks: [
      { m: 'log', x: 0.5, y: 0.5, s: 'circle', r: 0.5 },
      { m: 'log', x: 1.6, y: 0.45, s: 'circle', r: 0.45 },
    ],
  },
  {
    name: 'logpile',
    weight: 1,
    blocks: [
      { m: 'log', x: 1.1, y: 0.28, w: 2.2, h: 0.56 },
      { m: 'leaf', x: 0.6, y: 0.56 + 0.3, w: 0.6, h: 0.6 },
      { m: 'mushroom', x: 1.5, y: 0.56 + 0.3, w: 0.6, h: 0.6 },
    ],
  },
  {
    name: 'mushrooms',
    weight: 1,
    blocks: [
      { m: 'mushroom', x: 0.4, y: 0.45, w: 0.9, h: 0.9 },
      { m: 'mushroom', x: 1.3, y: 0.3, w: 0.6, h: 0.6 },
    ],
  },
];

// The nut supply basket: breaking it gives the shooter a bonus special nut.
export const CRATE = { name: 'crate', blocks: [{ m: 'crate', x: 0.38, y: 0.3, w: 0.76, h: 0.6 }] };
