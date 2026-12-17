// One-Line app shell cache. Keep the root scope so already-installed apps update in place.
const CACHE = 'one-line-catalogue-v253';
const PAGES = [
  'index', 'admin', 'staff', 'management', 'b2b', 'print-guide',
  'custom-t-shirts-kerala', 'jersey-customisation-kerala', 'polo-t-shirts-malappuram',
  't-shirt-customisation-kozhikode', 't-shirt-wholesale-kerala', 'uniform-customisation-kerala'
];
const CORE = [
  '/', ...PAGES.map(page => '/' + page + '.html'),
  '/css/site.css', '/css/admin.css', '/js/pwa.js',
  '/js/bulk-quotation-pdf.js', '/js/order-pdf.js', '/js/order-documents.js',
  '/js/config.js', '/js/data.js', '/js/msg91-widget.js', '/js/backend.js',
  '/js/designer.js', '/js/app.js', '/js/admin.js',
  '/one-line-logo.webp', '/share-logo-white.png', '/share-logo-white-v166.png',
  '/favicon.png', '/icon-192.png', '/icon-512.png', '/manifest.webmanifest',
  '/assets/product-placeholder.svg', '/assets/category-placeholder.svg',
  '/assets/contact-support.webp'
];
const VERSIONED = [
  '/css/admin.css?v=252', '/css/admin.css?v=241', '/css/site.css?v=245', '/js/admin.js?v=253', '/js/admin.js?v=252', '/js/admin.js?v=251', '/js/admin.js?v=249', '/js/admin.js?v=248',
  '/js/app.js?v=250', '/js/backend.js?v=249', '/js/backend.js?v=250', '/js/bulk-quotation-pdf.js?v=248',
  '/js/config.js?v=136', '/js/data.js?v=248', '/js/designer.js?v=173',
  '/js/msg91-widget.js?v=136', '/js/order-documents.js?v=248',
  '/js/order-pdf.js?v=214', '/js/pwa.js?v=236'
];
const PRIVATE = /^\/(?:api|media|share|functions|auth|storage|rest|supabase)(?:\/|$)/;

// Dedicated public catalogue image cache, intentionally independent of the app
// build number. Do not cache customer artwork, signed URLs or ID card photos.
const MEDIA_CACHE = 'one-line-public-catalogue-images-v2';
const MEDIA_MAX_ENTRIES = 240;
const MEDIA_MAX_BYTES = 64 * 1024 * 1024;
const MEDIA_MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const MEDIA_DAY = 24 * 60 * 60 * 1000;
const MEDIA_UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(?:jpe?g|png|webp|avif|gif)$/i;
const MEDIA_FOLDERS = new Set(['custom-catalog','catalog','categories','variants','products']);
const mediaTouches = new Map();
let lastMediaTouch = 0;
function touchMedia(url) { lastMediaTouch=Math.max(Date.now(), lastMediaTouch+1); mediaTouches.set(url,lastMediaTouch); }
let mediaIndex = null, mediaWriteQueue = Promise.resolve();
const mediaRefreshes = new Map();

function catalogueMediaRequest(request, url) {
  if (request.destination !== 'image' || url.origin !== self.location.origin ||
      url.search || request.headers.has('Authorization') || request.headers.has('Range') ||
      !url.pathname.startsWith('/media/')) return false;
  let parts;
  try { parts = url.pathname.slice(7).split('/').map(decodeURIComponent); } catch (_) { return false; }
  return parts.length >= 2 && parts.length <= 8 && MEDIA_FOLDERS.has(parts[0]) &&
    parts.every(p => /^[\w. -]{1,120}$/.test(p) && p !== '.' && p !== '..') &&
    /\.(?:jpe?g|png|webp|avif|gif)$/i.test(parts.at(-1));
}
function cacheableMedia(response) {
  return response && response.status === 200 && !response.redirected &&
    response.type !== 'opaque' && /^image\/(?:jpeg|png|webp|avif|gif)(?:;|$)/i.test(response.headers.get('content-type') || '') &&
    /(?:^|,)\s*public(?:\s*,|\s*$)/i.test(response.headers.get('cache-control') || '') &&
    !/(?:^|,)\s*(?:no-store|private)(?:\s*[=,]|\s*$)/i.test(response.headers.get('cache-control') || '');
}
function mediaAge(response) {
  const stored = Number(response.headers.get('x-one-line-cached-at') || 0);
  return stored > 0 ? Math.max(0, Date.now() - stored) : Infinity;
}
function mediaTTL(url) {
  // Catalogue uploads use new UUID filenames, so keeping them longer cannot
  // mask a replacement. Legacy names are refreshed more frequently.
  return 60 * 60 * 1000;
}
async function mediaMetadata(cache) {
  if (mediaIndex) return mediaIndex;
  const records = new Map();
  for (const key of await cache.keys()) {
    const saved = await cache.match(key);
    if (!saved) continue;
    const bytes = Number(saved.headers.get('x-one-line-image-bytes') || 0);
    const at = Number(saved.headers.get('x-one-line-cached-at') || 0);
    if (!bytes || bytes > MEDIA_MAX_IMAGE_BYTES || !at) { await cache.delete(key); continue; }
    records.set(key.url, { bytes, at });
  }
  mediaIndex = records;
  return records;
}
function queueMediaWrite(action) {
  const job = mediaWriteQueue.catch(() => {}).then(action);
  mediaWriteQueue = job.catch(() => {});
  return job;
}
async function pruneMedia(cache, records, incomingBytes, replacingURL) {
  const existing = records.get(replacingURL);
  let total = incomingBytes - (existing?.bytes || 0);
  for (const record of records.values()) total += record.bytes;
  let count = records.size + (existing ? 0 : 1);
  const oldest = [...records.entries()].filter(([key]) => key !== replacingURL)
    .sort((a,b) => (mediaTouches.get(a[0]) || a[1].at) - (mediaTouches.get(b[0]) || b[1].at));
  for (const [url, record] of oldest) {
    if (count <= MEDIA_MAX_ENTRIES && total <= MEDIA_MAX_BYTES) break;
    await cache.delete(url);
    records.delete(url); mediaTouches.delete(url);
    count--; total -= record.bytes;
  }
}
async function boundedImageBlob(response) {
  const length = Number(response.headers.get('content-length') || 0);
  if (length > MEDIA_MAX_IMAGE_BYTES) { void response.body?.cancel().catch(() => {}); return null; }
  if (!response.body) return null;
  // Read only the cache-copy stream and stop at the size cap. The network
  // response is already being rendered by the browser.
  const reader = response.body.getReader(), chunks = [];
  let size = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MEDIA_MAX_IMAGE_BYTES) { void reader.cancel().catch(() => {}); return null; }
      chunks.push(value);
    }
    return size ? new Blob(chunks, {type: response.headers.get('content-type')}) : null;
  } finally { try { reader.releaseLock(); } catch (_) {} }
}
async function saveMedia(cache, request, response) {
  try {
    if (!cacheableMedia(response)) return;
    const blob = await boundedImageBlob(response);
    if (!blob) return;
    const at = Date.now();
    const headers = new Headers(response.headers);
    // The stored body is decoded by fetch, not the original wire encoding.
    headers.delete('content-encoding'); headers.delete('content-length');
    headers.set('x-one-line-cached-at', String(at));
    headers.set('x-one-line-image-bytes', String(blob.size));
    await queueMediaWrite(async () => {
      const records = await mediaMetadata(cache);
      await pruneMedia(cache, records, blob.size, request.url);
      await cache.put(request, new Response(blob, {status:200, headers}));
      records.set(request.url, {bytes:blob.size, at}); touchMedia(request.url);
    });
  } catch (_) { /* Cache disabled/full: always allow the live image to load. */ }
}
async function removeMedia(cache, request) {
  try { await queueMediaWrite(async () => {
    await cache.delete(request);
    mediaIndex?.delete(request.url); mediaTouches.delete(request.url);
  }); } catch (_) {}
}
function refreshMedia(cache, request) {
  if (mediaRefreshes.has(request.url)) return mediaRefreshes.get(request.url);
  const refresh = (async () => {
    try {
      const response = await fetch(request, {cache:'no-cache'});
      if (response.status === 404 || response.status === 410) await removeMedia(cache, request);
      else if (cacheableMedia(response)) await saveMedia(cache, request, response);
      else void response.body?.cancel().catch(() => {});
    } catch (_) { /* Keep the previously cached image available offline. */ }
  })().finally(() => mediaRefreshes.delete(request.url));
  mediaRefreshes.set(request.url, refresh);
  return refresh;
}
async function mediaResponse(request, url) {
  let cache;
  try { cache = await caches.open(MEDIA_CACHE); } catch (_) {}
  if (cache) {
    let cached;
    try { cached = await cache.match(request); } catch (_) {}
    if (cached && cacheableMedia(cached)) {
      touchMedia(request.url);
      return {response:cached, background:mediaAge(cached) >= mediaTTL(url) ? refreshMedia(cache, request) : null};
    }
  }
  // First request: send the streamed network image straight to the browser.
  const response = await fetch(request);
  return {response, background:cache && cacheableMedia(response) ? saveMedia(cache,request,response.clone()) : null};
}

function shellPath(path) {
  if (path === '/' || path === '/index' || path === '/index.html' ||
      path === '/catalog' || path.startsWith('/catalog/')) return '/index.html';
  const match = path.match(/^\/([^/]+?)(?:\.html)?$/);
  return match && PAGES.includes(match[1]) ? '/' + match[1] + '.html' : null;
}
function publicCode(path) {
  return /^\/(?:js\/[^/]+\.js|css\/[^/]+\.css|manifest\.webmanifest)$/.test(path);
}
function publicImage(path) {
  return /^(?:\/assets\/|\/[^/]+$)/.test(path) &&
    /\.(?:png|jpe?g|webp|svg|ico|avif|gif|woff2?)$/i.test(path);
}
function validResponse(response, path, html = false) {
  if (!response || !response.ok || response.type === 'opaqueredirect' || response.redirected) return false;
  const type = response.headers.get('content-type') || '';
  if (html) return /text\/html/i.test(type);
  if (/\.js$/.test(path)) return /(?:java|ecma)script/i.test(type);
  if (/\.css$/.test(path)) return /text\/css/i.test(type);
  if (/\.webmanifest$/.test(path)) return /json|manifest/i.test(type);
  return !/text\/html/i.test(type);
}
function unavailable() {
  return new Response(
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>One-Line offline</title><body style="font:16px system-ui;padding:32px"><h1>One-Line is offline</h1><p>Please reconnect to the internet and try again.</p><button onclick="location.reload()">Try again</button></body></html>',
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
  );
}
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const pinnedPaths = new Set(VERSIONED.map(path=>path.split('?')[0]));
    const paths = [...VERSIONED, ...CORE.filter(path=>!pinnedPaths.has(path))];
    // Keep install fetches modest so they do not starve the visible catalogue.
    let next = 0;
    await Promise.all(Array.from({length:5},async () => {
      while (next < paths.length) {
        const path = paths[next++];
      try {
        const request = new Request(new URL(path, self.location.origin), { cache: 'reload' });
        const response = await fetch(request);
        const pathname = new URL(request.url).pathname;
        if (validResponse(response, pathname, !!shellPath(pathname))) {
          if (path.includes('?v=')) await cache.put(pathname, response.clone());
          await cache.put(request, response);
        }
      } catch (_) { /* Optional precache failure must not prevent online launches. */ }
      }
    }));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    // Remove obsolete app-shell caches only, not any account or other origin data.
    await Promise.all(keys.filter(key => (key.startsWith('one-line-catalogue-') && key !== CACHE) || key === 'one-line-public-catalogue-images-v1')
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (catalogueMediaRequest(request, url)) {
    const task = mediaResponse(request, url);
    event.respondWith(task.then(result => result.response).catch(() => Response.error()));
    event.waitUntil(task.then(result => result.background).catch(() => {}));
    return;
  }
  if (url.origin !== self.location.origin || PRIVATE.test(url.pathname)) return;

  const path = url.pathname;
  const navigate = request.mode === 'navigate';
  const shell = shellPath(path);

  if (navigate) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const response = await fetch(request, { cache: 'no-cache' });
        // A navigation uses redirect:manual. Return opaque redirects to the browser;
        // treating them as failures breaks installed /index.html and portal links.
        if (response.type === 'opaqueredirect' || response.status >= 300 && response.status < 400) return response;
        if (shell && validResponse(response, path, true)) {
          // Cache the public shell under the normalized page URL; never cache account data.
          try { await cache.put(shell, response.clone()); } catch (_) {}
        }
        return response;
      } catch (_) {
        // Offline fallback is page-specific. Never serve the storefront for a portal
        // or for an unknown URL, and never substitute one portal for another.
        return (shell && (await cache.match(shell) ||
          (shell === '/index.html' ? await cache.match('/') : undefined))) || unavailable();
      }
    })());
    return;
  }

  const code = publicCode(path);
  const image = publicImage(path);
  if (!code && !image) return;
  const pinned = code && /\.(?:js|css)$/.test(path) && /^\d+$/.test(url.searchParams.get('v') || '');
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(request);
    if ((pinned || image) && cached) return cached;
    try {
      const response = await fetch(request, code ? { cache: 'no-cache' } : undefined);
      if (validResponse(response, path)) {
        try { await cache.put(request, response.clone()); } catch (_) {}
      }
      return response;
    } catch (_) {
      return cached || Response.error();
    }
  })());
});
