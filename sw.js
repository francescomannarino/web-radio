/* ============================================================
   Web Radio — Service Worker
   Cache-first per asset statici, network-only per stream audio
   ============================================================ */

'use strict';

const CACHE_NAME    = 'web-radio-v1';
const OFFLINE_PAGE  = './index.html';

const STATIC_ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.json',
  './stations.json',
  './icon-192.svg',
  './icon-512.svg',
];

/* ── Install: precache asset statici ─────────────────────── */
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      cache.addAll(STATIC_ASSETS)
    ).then(() => self.skipWaiting())
  );
});

/* ── Activate: pulizia cache vecchie ─────────────────────── */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

/* ── Fetch: strategia per tipo di risorsa ────────────────── */
self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Ignora metodi non-GET
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Ignora schemi non supportati dalla Cache API (es. chrome-extension://)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // ── Stream audio: Network-only (mai in cache)
  const isAudioStream = isAudioRequest(request, url);
  if (isAudioStream) {
    event.respondWith(
      fetch(request).catch(() =>
        new Response(
          JSON.stringify({ error: 'Stream non disponibile offline' }),
          {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          }
        )
      )
    );
    return;
  }

  // ── Asset statici: Cache-first con fallback network
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;

      return fetch(request)
        .then((response) => {
          // Cache solo risposte valide dello stesso origin o CORS ok
          if (
            response.ok &&
            (url.origin === self.location.origin ||
              response.type === 'basic')
          ) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, clone);
            });
          }
          return response;
        })
        .catch(() => {
          // Offline fallback per documenti HTML
          if (request.destination === 'document') {
            return caches.match(OFFLINE_PAGE);
          }
          return new Response('', { status: 408 });
        });
    })
  );
});

/* ── Helper: riconosce richieste di stream audio ─────────── */
function isAudioRequest(request, url) {
  // Range requests tipiche degli stream
  if (request.headers.get('Range')) return true;

  // Estensioni audio note
  const audioExts = /\.(mp3|aac|ogg|opus|flac|m4a|m3u8|pls|asx|xspf)(\?.*)?$/i;
  if (audioExts.test(url.pathname)) return true;

  // Fetch destination audio
  if (request.destination === 'audio') return true;

  // URL di provider di streaming comuni
  const streamingDomains = [
    'shoutcast.com',
    'icecast',
    'akamaihd.net',
    'somafm.com',
    'di.fm',
    '181fm.com',
    'unitedradio.it',
    'liveradio',
    'stream',
  ];
  return streamingDomains.some((d) => url.hostname.includes(d));
}
