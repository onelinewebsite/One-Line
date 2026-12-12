// Never delete private uploads or original Supabase objects. R2 catalogue only.
const SITE='https://onelinesmart.com';
const SUPABASE='https://eiozlrnrvlfyflddemla.supabase.co';
const PUBLIC_KEY='sb_publishable_4HZYrBsMHgwYufbl9f4DRw_468UKnb_';
const KEY=/^(?:catalog|categories|variants|products|products\/card-images|custom-catalog\/(?:categories|items|card-images|variants|kids-uniform|bulk-variants))\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(?:jpe?g|png|webp|gif|avif)$/i;
const marker=key=>'_deleted/'+key;
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});}
export async function onRequestPost({request,env}){
  if(new URL(request.url).origin!==SITE||request.headers.get('Origin')!==SITE)return json({error:'Use the live portal.'},403);
  const auth=request.headers.get('Authorization')||'';
  if(!/^Bearer [^\s]+$/i.test(auth))return json({error:'Sign in again.'},401);
  if(!env?.CATALOGUE_IMAGES)return json({error:'R2 binding missing.'},503);
  let keys;
  try{
    if(Number(request.headers.get('Content-Length')||0)>12000)return json({error:'Request too large.'},413);
    const reader=request.body?.getReader();if(!reader)return json({error:'Invalid request.'},400);
    const decoder=new TextDecoder();let raw='',total=0;
    try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>12000){await reader.cancel();return json({error:'Request too large.'},413);}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}finally{reader.releaseLock();}
    keys=JSON.parse(raw).keys;
  }catch(_){return json({error:'Invalid request.'},400);}
  if(!Array.isArray(keys)||!keys.length||keys.length>25||keys.some(k=>typeof k!=='string'||!KEY.test(k)))return json({error:'Invalid catalogue keys.'},400);
  keys=[...new Set(keys)];
  // Supabase validates the JWT, and the SECURITY DEFINER RPC checks the active role
  // and all references, including rows that normal portal RLS might hide.
  let allowed;
  try{
    const res=await fetch(SUPABASE+'/rest/v1/rpc/catalogue_unused_r2_keys',{method:'POST',headers:{apikey:PUBLIC_KEY,Authorization:auth,'Content-Type':'application/json'},body:JSON.stringify({p_keys:keys}),cache:'no-store'});
    if(!res.ok)return json({error:'Reference check failed. Run v249 SQL and check portal permissions.'},[401,403].includes(res.status)?res.status:503);
    allowed=await res.json();
    if(!Array.isArray(allowed)||allowed.some(k=>!keys.includes(k)))return json({error:'Invalid reference check response.'},503);
  }catch(_){return json({error:'Could not verify image references.'},503);}
  const deleted=[],failed=[],retained=keys.filter(k=>!allowed.includes(k));
  for(const key of allowed){
    try{
      // Record a tiny permanent tombstone before removal, so an old Supabase
      // URL cannot lazily recreate the object. No original Supabase file is touched.
      await env.CATALOGUE_IMAGES.put(marker(key),new Uint8Array(0));
      await env.CATALOGUE_IMAGES.delete(key);
      deleted.push(key);
      // Cache API invalidation is local to the serving data centre, not global.
      const path=SITE+'/media/'+key.split('/').map(encodeURIComponent).join('/');
      try{await Promise.all(['','?media-version=r2-v3','?media-version=r2-v4'].map(s=>caches.default.delete(new Request(path+s))));}catch(_){}
    }catch(_){failed.push(key);}
  }
  return json({deleted,retained,failed});
}
