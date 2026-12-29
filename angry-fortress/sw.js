// Offline cache for the game shell. Bump VERSION when files change (the web build stamps its own
// copy with the version and commit, see scripts/build-www.mjs).
const VERSION = 'af-v34';
const SHELL = [
  './',
  './index.html',
  './css/style.css',
  './vendor/planck.min.js',
  './vendor/peerjs.min.js',
  './vendor/three.module.min.js',
  './vendor/GLTFLoader.js',
  './vendor/BufferGeometryUtils.js',
  './vendor/SkeletonUtils.js',
  './js/main.js',
  './js/game.js',
  './js/terrain.js',
  './js/maps.js',
  './js/scene.js',
  './js/fx.js',
  './js/camera.js',
  './js/ai.js',
  './js/art.js',
  './js/audio.js',
  './js/levels.js',
  './js/obstacles.js',
  './js/net.js',
  './js/online.js',
  './js/haptics.js',
  './js/events.js',
  './js/crew.js',
  './js/demo.js',
  './js/recordings.js',
  './js/side.js',
  './js/spots.js',
  './js/config.js',
  './js/version.js',
  './js/site.js',
  './js/coach.js',
  './js/looks.js',
  './js/campaign.js',
  './js/card.js',
  './js/shop.js',
  './js/world3d/assets.js',
  './js/world3d/director.js',
  './js/world3d/folk.js',
  './js/world3d/fx.js',
  './js/world3d/land.js',
  './js/world3d/plants.js',
  './js/world3d/portrait.js',
  './js/world3d/sky.js',
  './js/world3d/style.js',
  './js/world3d/things.js',
  './js/world3d/view.js',
  './site.json',
  './js/util.js',
  './manifest.webmanifest',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/fonts/BlackHanSans.woff2',
  './assets/fonts/Jua.woff2',
  './assets/audio/autumn.mp3',
  './assets/audio/boss.mp3',
  './assets/audio/defeat.mp3',
  './assets/audio/menu.mp3',
  './assets/audio/sfx.mp3',
  './assets/audio/spring.mp3',
  './assets/audio/summer.mp3',
  './assets/audio/victory.mp3',
  './assets/audio/winter.mp3',
  './assets/3d/bambo.glb',
  './assets/3d/blocks.glb',
  './assets/3d/cart.glb',
  './assets/3d/clouds.webp',
  './assets/3d/crowns.glb',
  './assets/3d/dart.glb',
  './assets/3d/grass.webp',
  './assets/3d/ground.webp',
  './assets/3d/groundn.webp',
  './assets/3d/hats.glb',
  './assets/3d/isles.glb',
  './assets/3d/leaves.webp',
  './assets/3d/nuts.glb',
  './assets/3d/plants.glb',
  './assets/3d/props.glb',
  './assets/3d/puffs.webp',
  './assets/3d/rocks.glb',
  './assets/3d/tori.glb',
  './assets/3d/trees.glb',
  './assets/sky/arch.webp',
  './assets/sky/aurora.webp',
  './assets/sky/bigtree.webp',
  './assets/sky/blossom.webp',
  './assets/sky/cliffs.webp',
  './assets/sky/crevasse.webp',
  './assets/sky/decks.webp',
  './assets/sky/ginkgo.webp',
  './assets/sky/icecave.webp',
  './assets/sky/igloo.webp',
  './assets/sky/islet.webp',
  './assets/sky/maple.webp',
  './assets/sky/mole.webp',
  './assets/sky/night.webp',
  './assets/sky/oak.webp',
  './assets/sky/overhang.webp',
  './assets/sky/paddy.webp',
  './assets/sky/pavilion.webp',
  './assets/sky/pillars.webp',
  './assets/sky/pine.webp',
  './assets/sky/ring.webp',
  './assets/sky/shrooms.webp',
  './assets/sky/snowcliff.webp',
  './assets/sky/sunflower.webp',
  './assets/sky/tiers.webp',
  './assets/sky/well.webp',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

// Network first for our own files (so updates show up), cache as fallback offline.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res && (res.ok || res.type === 'opaque')) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || (req.mode === 'navigate' ? caches.match('./index.html') : undefined))),
  );
});
