// アプリとして入れたときの、ファイルのしまい場所（サービスワーカー）。
// - はじめて開いたときに、部屋に要るファイルを全部しまっておく。だから、通信がない所でも開ける。
// - ふだんは通信から新しいものを取り（3秒たっても来なければ、しまってある方を使う）、しまい直す。直した版は、次に開いたときに出る。
// - FILES と VERSION は tools/app/build.py が書く。手で直さない。
// - セーブデータ（localStorage）には触れない。
const VERSION = '525e8ac7d990';
const FILES = ["./", "index.html", "style.css", "manifest.webmanifest", "src/audio/ambient.js", "src/audio/chime.js", "src/audio/context.js", "src/audio/music.js", "src/audio/samples.js", "src/camera/controls.js", "src/characters/accessory.js", "src/characters/actions.js", "src/characters/activities.js", "src/characters/build.js", "src/characters/face.js", "src/characters/idle.js", "src/characters/life.js", "src/characters/model/bodies.js", "src/characters/model/body.js", "src/characters/model/cast.js", "src/characters/model/ears.js", "src/characters/model/hair.js", "src/characters/model/kit.js", "src/characters/model/snout.js", "src/characters/model/wardrobe.js", "src/characters/props.js", "src/characters/skin.js", "src/core/app.js", "src/core/book.js", "src/core/cheat.js", "src/core/dates.js", "src/core/lowpoly.js", "src/core/stage.js", "src/core/surface.js", "src/core/wakeLock.js", "src/decor/editor.js", "src/furniture/aquarium.js", "src/furniture/catalog.js", "src/furniture/contact.js", "src/furniture/cover.js", "src/furniture/extras.js", "src/furniture/fire.js", "src/furniture/grid.js", "src/furniture/kotatsu.js", "src/furniture/models.js", "src/furniture/placement.js", "src/furniture/thumbnails.js", "src/furniture/tints.js", "src/furniture/touch.js", "src/furniture/wall.js", "src/furniture/wallShade.js", "src/furniture/window.js", "src/main.js", "src/room/corners.js", "src/room/palettes.js", "src/room/room.js", "src/room/sizes.js", "src/room/sky.js", "src/room/view.js", "src/room/weather.js", "src/state/backup.js", "src/state/defaults.js", "src/state/save.js", "src/state/visits.js", "src/timer/timer.js", "src/ui/backupPanel.js", "src/ui/carousel.js", "src/ui/cheatPanel.js", "src/ui/colorDots.js", "src/ui/decorPanel.js", "src/ui/dressingStage.js", "src/ui/layout.js", "src/ui/logbook.js", "src/ui/panels.js", "src/ui/shopPanel.js", "src/ui/soundPanel.js", "src/ui/timerPanel.js", "src/ui/wardrobePanel.js", "assets/characters/hana.png", "assets/characters/hige.png", "assets/characters/kinako.png", "assets/characters/kuri.png", "assets/characters/mame.png", "assets/characters/mikan.png", "assets/characters/mugi.png", "assets/characters/nori.png", "assets/characters/okoge.png", "assets/characters/sumi.png", "assets/icons/apple-touch-icon.png", "assets/icons/favicon-64.png", "assets/icons/icon-192.png", "assets/icons/icon-512.png", "assets/icons/maskable-512.png", "assets/models/andon.glb", "assets/models/armchair.glb", "assets/models/beanbag.glb", "assets/models/bed.glb", "assets/models/bookshelf.glb", "assets/models/cactus.glb", "assets/models/calendar.glb", "assets/models/chair.glb", "assets/models/clock.glb", "assets/models/closet.glb", "assets/models/coatrack.glb", "assets/models/cushion.glb", "assets/models/desk.glb", "assets/models/dresser.glb", "assets/models/fireplace.glb", "assets/models/fishbowl.glb", "assets/models/flowers.glb", "assets/models/garland.glb", "assets/models/globe.glb", "assets/models/globelamp.glb", "assets/models/kotatsu.glb", "assets/models/lamp.glb", "assets/models/lowshelf.glb", "assets/models/lowtable.glb", "assets/models/mirror.glb", "assets/models/piano.glb", "assets/models/picture.glb", "assets/models/pictures.glb", "assets/models/plant.glb", "assets/models/recordplayer.glb", "assets/models/rockingchair.glb", "assets/models/roundtable.glb", "assets/models/rug.glb", "assets/models/screen.glb", "assets/models/sidetable.glb", "assets/models/sofa.glb", "assets/models/squarerug.glb", "assets/models/stool.glb", "assets/models/stove.glb", "assets/models/tatami.glb", "assets/models/wallshelf.glb", "assets/sounds/bowl/bowl.mp3", "assets/sounds/fire/fire.mp3", "assets/sounds/rain/rain.mp3", "assets/sounds/waves/waves.mp3"];
const CDN = ["https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js", "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/geometries/RoundedBoxGeometry.js", "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/loaders/GLTFLoader.js", "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/objects/MarchingCubes.js", "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/utils/BufferGeometryUtils.js"];
const CACHE = 'heya-files';
const SLOW = 3000;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // まだしまっていないものだけ取る（直したファイルは、開いたときに通信から入れ替わる）
    const missing = [];
    for (const url of FILES) if (!(await cache.match(url))) missing.push(url);
    await cache.addAll(missing);
    // three.js（よそのサーバー）は、取れなくても入れ直しを止めない。開いたときにも、しまう
    await Promise.all(CDN.map((url) => cache.match(url).then((hit) => hit || cache.add(url)).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith('heya-') && key !== CACHE) await caches.delete(key);
    // もう使わないファイルを捨てる（FILES にないもの。three.js は残す）
    const cache = await caches.open(CACHE);
    const keep = new Set(FILES.map((url) => new URL(url, self.location).href));
    for (const request of await cache.keys()) {
      const url = new URL(request.url);
      if (url.origin === self.location.origin && !keep.has(url.href)) await cache.delete(request);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin && url.host !== 'cdn.jsdelivr.net') return;
  event.respondWith(answer(request, request.mode === 'navigate'));
});

async function answer(request, page) {
  const cache = await caches.open(CACHE);
  // 部屋のページは、?hour=… などがついていても同じもの
  const hit = await cache.match(page ? './' : request, { ignoreSearch: page });
  const network = fetch(request).then((response) => {
    if (response.status === 200) cache.put(page ? './' : request, response.clone());
    return response;
  });
  network.catch(() => {});
  try {
    if (!hit) return await network;
    return await Promise.race([network, new Promise((resolve) => setTimeout(() => resolve(hit), SLOW))]);
  } catch (error) {
    if (hit) return hit;
    throw error;
  }
}
