/* Health Buddy – Service Worker
 * Strategie: App-Shell wird beim Installieren vorgeladen (cache-first), damit die App
 * offline läuft. version.json wird immer zuerst übers Netz geholt (Update-Check).
 * Externe Anfragen (Open Food Facts, GitHub) werden NICHT abgefangen.
 * Die Daten selbst liegen in IndexedDB und werden hier nie angefasst.
 * Beim Versionssprung: VERSION hier UND APP_VERSION in app.js UND version.json anheben. */
const VERSION = '1.0.0';
const CACHE = 'health-buddy-' + VERSION;
const ASSETS = [
  './', 'index.html', 'styles.css', 'app.js', 'manifest.json',
  'vendor/dexie.min.js', 'vendor/html5-qrcode.min.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/icon.svg'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      // cache:'reload' umgeht den HTTP-Cache, damit wirklich die neuen Dateien landen
      .then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  // Update-Check: immer frisch, nur offline aus dem Cache
  if (url.pathname.endsWith('/version.json')) {
    e.respondWith(fetch(req, { cache: 'no-store' }).catch(() => caches.match(req, { ignoreSearch: true })));
    return;
  }
  // Alles andere: Cache zuerst, sonst Netz (und nachcachen)
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => req.mode === 'navigate' ? caches.match('index.html') : Response.error()))
  );
});

// Klick auf eine Erinnerung öffnet/fokussiert die App
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((list) => {
    for (const c of list) if ('focus' in c) return c.focus();
    return self.clients.openWindow('./');
  }));
});
