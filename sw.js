// Network-first service worker so the game works offline after first load.
const CACHE = 'cta-v10';
const ASSETS = ['./', 'index.html', 'play.html', 'assets/cover.webp', 'assets/cockstar.webp', 'assets/cockstar-128.png', 'style.css', 'js/zones.js', 'js/render3d.js', 'js/game.js', 'icon.svg', 'manifest.webmanifest'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then((res) => {
    const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {}); return res;
  }).catch(() => caches.match(e.request)));
});
