// One-Line app shell cache. Keep the root scope so already-installed apps update in place.
const CACHE = 'one-line-catalogue-v236';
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
  '/assets/contact-support.webp', '/assets/bulk-enquiry-discount.png'
];
const VERSIONED = [
  '/css/admin.css?v=230', '/css/site.css?v=235', '/js/admin.js?v=231',
  '/js/app.js?v=236', '/js/backend.js?v=231', '/js/bulk-quotation-pdf.js?v=229',
  '/js/config.js?v=136', '/js/data.js?v=231', '/js/designer.js?v=173',
  '/js/msg91-widget.js?v=136', '/js/order-documents.js?v=215',
  '/js/order-pdf.js?v=214', '/js/pwa.js?v=236'
];
const PRIVATE = /^\/(?:api|media|share|functions|auth|storage|rest|supabase)(?:\/|$)/;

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
    await Promise.all([...CORE, ...VERSIONED].map(async path => {
      try {
        const request = new Request(new URL(path, self.location.origin), { cache: 'reload' });
        const response = await fetch(request);
        const pathname = new URL(request.url).pathname;
        if (validResponse(response, pathname, !!shellPath(pathname))) {
          await cache.put(request, response);
        }
      } catch (_) { /* Optional precache failure must not prevent online launches. */ }
    }));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    // Remove obsolete app-shell caches only, not any account or other origin data.
    await Promise.all(keys.filter(key => key.startsWith('one-line-catalogue-') && key !== CACHE)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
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
