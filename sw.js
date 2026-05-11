// ════════════════════════════════════════════════
//  CONVERGENCE — Service Worker
//  Cache-first strategy with network fallback
// ════════════════════════════════════════════════

const CACHE_NAME = 'convergence-v1';
const OFFLINE_URL = '/index.html';

// Assets to pre-cache on install
const PRECACHE_ASSETS = [
  '/index.html',
  '/manifest.json',
  '/icons/icon-192x192.png',
  '/icons/icon-512x512.png',
];

// ── Install ──────────────────────────────────────
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      return cache.addAll(PRECACHE_ASSETS);
    }).then(() => self.skipWaiting())
  );
});

// ── Activate ─────────────────────────────────────
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(cacheNames =>
      Promise.all(
        cacheNames
          .filter(name => name !== CACHE_NAME)
          .map(name => caches.delete(name))
      )
    ).then(() => self.clients.claim())
  );
});

// ── Fetch ─────────────────────────────────────────
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  // Pass through non-GET and cross-origin requests (e.g. Datamuse API, Google Fonts)
  if (request.method !== 'GET' || !url.origin.includes(self.location.origin.split('//')[1].split('/')[0])) {
    // For Datamuse and Fonts — network only, no caching
    if (url.hostname !== self.location.hostname) {
      event.respondWith(
        fetch(request).catch(() => new Response('', { status: 503 }))
      );
      return;
    }
  }

  // For same-origin navigation requests — serve app shell
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(response => {
          const clone = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, clone));
          return response;
        })
        .catch(() => caches.match(OFFLINE_URL))
    );
    return;
  }

  // Cache-first for everything else
  event.respondWith(
    caches.match(request).then(cached => {
      if (cached) return cached;

      return fetch(request).then(response => {
        if (!response || response.status !== 200 || response.type === 'opaque') {
          return response;
        }
        const clone = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(request, clone));
        return response;
      }).catch(() => {
        // Return nothing useful for non-critical assets
        return new Response('', { status: 503, statusText: 'Offline' });
      });
    })
  );
});

// ── Background sync placeholder ───────────────────
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
