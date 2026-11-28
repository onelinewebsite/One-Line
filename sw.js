const CACHE='one-line-catalogue-v235';
const CORE=[
  './index.html','./print-guide.html','./404.html','./admin.html','./staff.html','./management.html',
  './css/site.css','./css/admin.css',
  './js/bulk-quotation-pdf.js','./js/order-pdf.js','./js/order-documents.js','./js/config.js','./js/data.js','./js/msg91-widget.js','./js/backend.js','./js/designer.js','./js/app.js','./js/admin.js',
  './one-line-logo.webp','./share-logo-white.png','./share-logo-white-v166.png','./favicon.png','./icon-192.png','./icon-512.png','./manifest.webmanifest',
  './assets/product-placeholder.svg','./assets/category-placeholder.svg','./assets/contact-support.webp','./assets/bulk-enquiry-discount.png'
];
const VERSIONED=['./css/admin.css?v=230',
  './css/site.css?v=235',
  './js/admin.js?v=231',
  './js/app.js?v=235',
  './js/backend.js?v=231',
  './js/bulk-quotation-pdf.js?v=229',
  './js/config.js?v=136',
  './js/data.js?v=231',
  './js/designer.js?v=172',
  './js/designer.js?v=173',
  './js/msg91-widget.js?v=136',
  './js/order-documents.js?v=215',
  './js/order-pdf.js?v=136',
  './js/order-pdf.js?v=214'];
self.addEventListener('install',event=>{self.skipWaiting();event.waitUntil((async()=>{const cache=await caches.open(CACHE);await Promise.all([...CORE,...VERSIONED].map(async url=>{try{const request=new Request(url,{cache:'reload'}),response=await fetch(request);if(response&&response.ok)await cache.put(request,response.clone());}catch(_){}}));})());});
self.addEventListener('activate',event=>{event.waitUntil((async()=>{const keys=await caches.keys();const older=keys.filter(key=>key.startsWith('one-line-catalogue-')&&key!==CACHE).sort((a,b)=>Number(b.match(/v(\d+)$/)?.[1]||0)-Number(a.match(/v(\d+)$/)?.[1]||0));await Promise.all(older.slice(1).map(key=>caches.delete(key)));await self.clients.claim();})());});
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return;
  const request=event.request,url=new URL(request.url);if(url.origin!==self.location.origin)return;
  // Never cache API, protected media, customer data, or authentication traffic.
  if(/^\/(?:api|media|share|functions|auth|storage|rest)(?:\/|$)/.test(url.pathname))return;
  const navigate=request.mode==='navigate',code=/\.(?:js|css|html|webmanifest)$/.test(url.pathname),pinned=!navigate&&/\.(?:js|css)$/.test(url.pathname)&&/^\d+$/.test(url.searchParams.get('v')||'');
  if(pinned){
    event.respondWith((async()=>{const cache=await caches.open(CACHE),cached=await cache.match(request);if(cached)return cached;
      const response=await fetch(request,{cache:'no-cache'});if(response.ok)await cache.put(request,response.clone());return response;
    })());return;
  }
  // HTML remains fresh and selects the latest versioned assets. Unversioned code
  // is revalidated; offline fallback uses only the current release cache.
  if(navigate||code){event.respondWith((async()=>{const cache=await caches.open(CACHE);try{const response=await fetch(request,{cache:'no-cache'});if(response&&response.ok){await cache.put(request,response.clone());return response;}}catch(_){}
    return(await cache.match(request))||(navigate?await cache.match('./index.html'):undefined)||Response.error();
  })());return;}
  // Only cache public static files, not arbitrary same-origin requests.
  if(/\.(?:png|jpe?g|webp|svg|ico|avif|gif|woff2?)$/i.test(url.pathname)){event.respondWith((async()=>{const cache=await caches.open(CACHE),cached=await cache.match(request);if(cached)return cached;const response=await fetch(request);if(response.ok)await cache.put(request,response.clone());return response;})());}
});
