/*
 * Hostimet service worker.
 *
 * Strategy, chosen so panel updates are never masked by a stale shell:
 * - Navigations (HTML): network-first, falling back to the honest offline
 *   page. The HTML itself is never cached, so a new deploy is picked up on
 *   the next load.
 * - Hashed build assets under /assets/ and the PWA icons: cache-first.
 *   Filenames carry a content hash, so a cached copy can never be stale
 *   for its URL; old entries are dropped when the cache version changes.
 * - API and everything else: network-only. No server data is ever cached,
 *   so the panel never shows fake offline data.
 *
 * Bump CACHE_VERSION when this file's logic changes; activation deletes
 * every older cache.
 */
const CACHE_VERSION = 'hostimet-v1';
const OFFLINE_URL = '/offline.html';
const PRECACHE = [OFFLINE_URL, '/manifest.webmanifest', '/assets/pwa/icon-192.png', '/assets/pwa/icon-512.png'];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches
            .open(CACHE_VERSION)
            .then((cache) => cache.addAll(PRECACHE))
            .catch(() => undefined)
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches
            .keys()
            .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_VERSION).map((key) => caches.delete(key))))
            .then(() => self.clients.claim())
    );
});

// The page asks the waiting worker to take over when the user accepts the
// update prompt; without that, a new worker waits for all tabs to close.
self.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') {
        return;
    }

    const url = new URL(request.url);
    if (url.origin !== self.location.origin) {
        return;
    }

    // API: network-only, never cached.
    if (url.pathname.startsWith('/api/')) {
        return;
    }

    // Navigations: network-first so deploys apply immediately; offline
    // shows the honest offline page instead of a stale shell.
    if (request.mode === 'navigate') {
        event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
        return;
    }

    // Hashed static assets and icons: cache-first.
    if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/favicons/')) {
        event.respondWith(
            caches.match(request).then(
                (cached) =>
                    cached ||
                    fetch(request).then((response) => {
                        if (response.ok) {
                            const copy = response.clone();
                            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
                        }
                        return response;
                    })
            )
        );
    }
});
