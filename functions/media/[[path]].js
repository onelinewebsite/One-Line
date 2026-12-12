// One-Line public catalogue media: R2 first, original Supabase as fallback.
// Never change existing database URLs or copy private customer buckets.
const ORIGIN = 'https://eiozlrnrvlfyflddemla.supabase.co/storage/v1/object/public/product-images/';
const FOLDERS = new Set(['custom-catalog','catalog','categories','variants','products']);
const IMAGE_TYPE = /^image\/(?:jpeg|png|webp|avif|gif)(?:;|$)/i;
const EXT_TYPE = {jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',avif:'image/avif',gif:'image/gif'};
const UUID_IMAGE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(?:jpe?g|png|webp|avif|gif)$/i;
const MAX_COPY = 10 * 1024 * 1024;
function response(body,type,source,ttl=86400){return new Response(body,{headers:{'Content-Type':type,'Cache-Control':`public, max-age=${ttl}, s-maxage=${ttl}`,'X-Content-Type-Options':'nosniff','X-One-Line-Media-Source':source}});}
function failure(message,status){return new Response(message,{status,headers:{'Cache-Control':'no-store'}});}
export async function onRequestGet(context){
  const {request,params,env}=context;
  const pieces=Array.isArray(params.path)?params.path:[params.path];
  if(!pieces.length||pieces.length>8||pieces.some(p=>typeof p!=='string'||!/^[\w. -]{1,120}$/.test(p)||p==='.'||p==='..'))return failure('Not found',404);
  const filename=pieces.at(-1),type=EXT_TYPE[filename.split('.').at(-1).toLowerCase()];
  if(!type)return failure('Not found',404);
  const key=pieces.join('/'),encoded=pieces.map(encodeURIComponent).join('/');
  const eligible=pieces.length>=2&&FOLDERS.has(pieces[0]);
  const bucket=eligible?env?.CATALOGUE_IMAGES:null;
  const immutable=UUID_IMAGE.test(filename);
  const cacheKey=new Request(new URL(request.url).origin+'/media/'+encoded+'?media-version=r2-v4');
  const cache=caches.default;
  try{const hit=await cache.match(cacheKey);if(hit)return hit;}catch(_){}
  const remember=result=>{
    try{const copy=result.clone();context.waitUntil(Promise.resolve().then(()=>cache.put(cacheKey,copy)).catch(()=>{}));}catch(_){}
    return result;
  };
  // Restrict R2 access to the same public catalogue folders used by the app.
  if(bucket){try{
    const obj=await bucket.get(key);
    if(obj){const stored=obj.httpMetadata?.contentType||type;
      // Some S3 migration tools use application/octet-stream for images.
      const mime=IMAGE_TYPE.test(stored)?stored:stored==='application/octet-stream'?type:null;
      if(mime)return remember(response(obj.body,mime,'r2',3600));
      try{await obj.body?.cancel();}catch(_){}
    }
  }catch(_){/* R2 unavailable: keep original public URL working. */}}
  // A removed catalogue object must not be restored from the legacy origin.
  // On an R2 error fail closed for the marker check instead of repopulating.
  if(bucket){try{if(await bucket.head('_deleted/'+key))return failure('Image removed',410);}catch(_){return failure('Image unavailable',503);}}
  let upstream;
  try{upstream=await fetch(ORIGIN+encoded,{headers:{accept:'image/avif,image/webp,image/*,*/*;q=0.8'}});}catch(_){return failure('Image unavailable',503);}
  if(!upstream.ok)return failure('Image unavailable',upstream.status);
  const actual=upstream.headers.get('content-type')||'';
  if(!IMAGE_TYPE.test(actual))return failure('Invalid image',502);
  // UUID names are generated afresh by the uploader. Copy only these immutable
  // objects on first use, never overwrite an existing R2 object or delete Supabase data.
  const length=Number(upstream.headers.get('content-length')||0);
  if(bucket&&immutable&&length<=MAX_COPY&&upstream.body){
    // Return the original stream to the visitor; bounded background copy also
    // handles responses without Content-Length. Never overwrite an existing key.
    try{
      const reader=upstream.clone().body.getReader();
      const copy=async()=>{
        const chunks=[];let total=0;
        try{
          while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_COPY){void reader.cancel().catch(()=>{});return;}chunks.push(value);}
          if(!total)return;
          const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
          if(await bucket.head('_deleted/'+key))return;
          await bucket.put(key,bytes,{httpMetadata:{contentType:actual},onlyIf:{etagDoesNotMatch:'*'}});
          // Handle a deletion racing with an in-flight lazy copy.
          if(await bucket.head('_deleted/'+key))await bucket.delete(key);
        }catch(_){}finally{try{reader.releaseLock();}catch(_){}}
      };
      context.waitUntil(copy());
    }catch(_){}
  }
  return remember(response(upstream.body,actual,'supabase',300));
}
