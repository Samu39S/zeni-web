const CACHE_NAME = 'zeni-pwa-v203';
const BASE_PATH = (() => {
  try {
    const scopePath = self.registration?.scope
      ? new URL(self.registration.scope).pathname
      : '/zeni-web/';
    return scopePath.endsWith('/') ? scopePath : `${scopePath}/`;
  } catch {
    return '/zeni-web/';
  }
})();
const INDEX_URL = `${BASE_PATH}index.html`;

const PRECACHE_URLS = [
  BASE_PATH,
  INDEX_URL,
  `${BASE_PATH}manifest.json`,
  `${BASE_PATH}icon-192.png`,
  `${BASE_PATH}icon-512.png`,
  `${BASE_PATH}apple-touch-icon.png`,
];

const IGNORED_HOST_SUFFIXES = [
  'googleapis.com',
  'generativelanguage.googleapis.com',
  'accounts.google.com',
  'supabase.co',
];

const STATIC_ASSET_EXT_RE = /\.(?:js|mjs|css|png|jpg|jpeg|webp|gif|svg|ico|woff2?|ttf|otf|eot)$/i;

function isIgnoredHost(hostname) {
  return IGNORED_HOST_SUFFIXES.some(
    (suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`)
  );
}

function isCacheFirstAsset(request, url) {
  if (url.pathname === `${BASE_PATH}sw.js`) {
    return false;
  }
  if (
    url.pathname.startsWith(`${BASE_PATH}_expo/static/`) ||
    url.pathname.startsWith(`${BASE_PATH}assets/`)
  ) {
    return true;
  }
  if (request.destination === 'image' || request.destination === 'font') {
    return true;
  }
  return STATIC_ASSET_EXT_RE.test(url.pathname);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('zeni-pwa-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;

  // Ignore non-GET requests
  if (req.method !== 'GET') {
    return;
  }

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  // Only handle http(s) requests
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return;
  }

  // Ignore all external origins and known API hosts
  if (url.origin !== self.location.origin || isIgnoredHost(url.hostname)) {
    return;
  }

  // Do not cache or intercept the service worker script itself
  if (url.pathname === `${BASE_PATH}sw.js`) {
    return;
  }

  // Network-First with offline fallback to cached /zeni-web/index.html for navigations
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(INDEX_URL, copy));
          }
          return response;
        })
        .catch(async () => {
          const cachedIndex = await caches.match(INDEX_URL);
          if (cachedIndex) {
            return cachedIndex;
          }
          const cachedShell = await caches.match(BASE_PATH);
          if (cachedShell) {
            return cachedShell;
          }
          return new Response('Sin conexión y sin copia en caché.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
        })
    );
    return;
  }

  // Cache-First for same-origin hashed/static assets, images, and fonts
  if (isCacheFirstAsset(req, url)) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) {
          return cached;
        }
        return fetch(req).then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return response;
        });
      })
    );
  }
});
