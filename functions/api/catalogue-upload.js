// Public catalogue images only. Never use this route for customer artwork or ID photos.
const SUPABASE = 'https://eiozlrnrvlfyflddemla.supabase.co';
const PUBLIC_KEY = 'sb_publishable_4HZYrBsMHgwYufbl9f4DRw_468UKnb_';
const SITE = 'https://onelinesmart.com';
const FOLDERS = new Set(['catalog','categories','variants','products','products/card-images','custom-catalog/categories','custom-catalog/items','custom-catalog/card-images','custom-catalog/variants','custom-catalog/kids-uniform','custom-catalog/bulk-variants']);
const EXT = {'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','image/avif':'avif'};
const MAX = 10 * 1024 * 1024;
function json(data,status=200){return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});}
function matches(bytes,type){
  const str=(i,n)=>String.fromCharCode(...bytes.subarray(i,i+n));
  if(type==='image/jpeg')return bytes.length>3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
  if(type==='image/png')return bytes.length>8&&[137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n);
  if(type==='image/webp')return bytes.length>=16&&str(0,4)==='RIFF'&&str(8,4)==='WEBP';
  if(type==='image/gif')return bytes.length>=13&&['GIF87a','GIF89a'].includes(str(0,6));
  if(type==='image/avif')return bytes.length>=16&&str(4,4)==='ftyp'&&['avif','avis'].includes(str(8,4));
  return false;
}
async function readLimited(request){
  const reader=request.body?.getReader();if(!reader)return null;
  const chunks=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX){await reader.cancel();return null;}chunks.push(value);}}finally{reader.releaseLock();}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}return bytes;
}
export async function onRequestPost({request,env}){
  const url=new URL(request.url);
  // Preview deployments must not write live catalogue objects or persist preview URLs.
  if(url.origin!==SITE||request.headers.get('Origin')!==SITE)return json({error:'Use the live One-Line admin portal.'},403);
  const auth=request.headers.get('Authorization')||'';
  if(!/^Bearer [^\s]+$/i.test(auth))return json({error:'Sign in to the portal first.'},401);
  const folder=url.searchParams.get('folder')||'',type=(request.headers.get('Content-Type')||'').toLowerCase();
  if(!FOLDERS.has(folder))return json({error:'Invalid catalogue folder.'},400);
  if(!Object.hasOwn(EXT,type))return json({error:'Use a JPG, PNG, WebP, GIF or AVIF image.'},415);
  if(Number(request.headers.get('Content-Length')||0)>MAX)return json({error:'Image must be 10 MB or smaller.'},413);
  if(!env?.CATALOGUE_IMAGES)return json({error:'R2 storage is not configured.'},503);
  // Validate the token on Supabase Auth and read the live, RLS-protected own profile.
  const headers={apikey:PUBLIC_KEY,Authorization:auth,Accept:'application/json'};
  try{
    const userResponse=await fetch(SUPABASE+'/auth/v1/user',{headers});
    if(!userResponse.ok)return json({error:'Could not verify your portal session. Sign in again.'},userResponse.status===401||userResponse.status===403?401:503);
    const user=await userResponse.json();
    if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(user?.id||''))return json({error:'Invalid portal session.'},401);
    const profileURL=new URL(SUPABASE+'/rest/v1/profiles');
    profileURL.search=new URLSearchParams({select:'id,role,active',id:'eq.'+user.id,limit:'1'});
    const profileResponse=await fetch(profileURL,{headers});
    if(!profileResponse.ok)return json({error:'Unable to check upload permissions.'},503);
    const rows=await profileResponse.json(),profile=Array.isArray(rows)?rows[0]:null;
    if(!profile||profile.id!==user.id||profile.active!==true||!['admin','management'].includes(profile.role))return json({error:'You do not have permission to upload catalogue images.'},403);
  }catch(_){return json({error:'Could not verify upload permissions.'},503);}
  let bytes;try{bytes=await readLimited(request);}catch(_){return json({error:'Could not read image.'},400);}
  if(!bytes)return json({error:'Image must be 10 MB or smaller.'},413);
  if(!matches(bytes,type))return json({error:'Image file does not match its format.'},415);
  const key=folder+'/'+crypto.randomUUID()+'.'+EXT[type];
  try{
    const result=await env.CATALOGUE_IMAGES.put(key,bytes,{httpMetadata:{contentType:type},onlyIf:{etagDoesNotMatch:'*'}});
    if(!result)return json({error:'Upload could not be saved. Retry.'},503);
  }catch(_){return json({error:'R2 upload failed. Retry.'},503);}
  return json({url:SITE+'/media/'+key,key,source:'r2'},201);
}
