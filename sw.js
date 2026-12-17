// 2D Arrow service worker. Bump VERSION on every deploy.
const VERSION = '2darrow-v10';
const SHELL = [
  './', 'index.html', 'css/style.css', 'manifest.webmanifest',
  'js/main.js', 'js/game.js', 'js/board.js', 'js/generator.js', 'js/pictures.js', 'js/render.js',
  'js/rng.js', 'js/sound.js', 'js/quotes.js', 'js/patterns.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
];

// Fill the offline copy in the background; nothing waits on it, so a slow
// download can never hold back an update.
async function precache() {
  const c = await caches.open(VERSION);
  await Promise.allSettled(SHELL.map(async (u) => {
    const res = await fetch(u, { cache: 'no-cache' });
    if (res.ok) await c.put(u, res);
  }));
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(() => Promise.race([precache(), new Promise((r) => setTimeout(r, 8000))]))
      .catch(() => {}),
  );
});

// The app's own files: the newest copy when online, the saved copy when not.
async function fresh(req, key) {
  const c = await caches.open(VERSION);
  try {
    const res = await fetch(req.url, { cache: 'no-cache' });
    if (res.ok) c.put(key, res.clone()).catch(() => {});
    return res;
  } catch (err) {
    const hit = await c.match(key, { ignoreSearch: true });
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // The music streams in pieces (range requests); leave it to the browser.
  if (url.pathname.endsWith('.mp3')) return;
  if (req.mode === 'navigate') {
    e.respondWith(fresh(req, 'index.html'));
    return;
  }
  e.respondWith(fresh(req, url.pathname.slice(new URL(self.registration.scope).pathname.length) || './'));
});
