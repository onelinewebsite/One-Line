// One-Line v131 customer-account - standalone Supabase Dashboard deployment.
// The shared helpers are included here so this file requires no ../_shared.ts.
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-one-line-public',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'content-type': 'application/json' },
  })

const secretKey = () => {
  const packed = Deno.env.get('SUPABASE_SECRET_KEYS')
  if (packed) {
    try {
      const obj = JSON.parse(packed)
      if (obj.default) return String(obj.default)
      const first = Object.values(obj)[0]
      if (first) return String(first)
    } catch { /* Fall back to service role key. */ }
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
}
const admin = () => createClient(
  Deno.env.get('SUPABASE_URL')!,
  secretKey(),
  { auth: { persistSession: false, autoRefreshToken: false } },
)
const hashToken = async (token: string) => {
  const bytes = new TextEncoder().encode(token)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('')
}
async function resolveCustomerSession(token: string) {
  const db = admin()
  const hash = await hashToken(token)
  const { data, error } = await db.from('customer_sessions')
    .select('customer_id,expires_at,customers(id,phone,name,business_name,job_title)')
    .eq('token_hash', hash)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle()
  if (error || !data) return null
  return data
}


const text=(v:unknown,max=120)=>String(v||'').trim().slice(0,max)
const nowIso=()=>new Date().toISOString()

function customerJson(c:any){
  return {
    id:c?.id||'',phone:c?.phone||'',name:c?.name||'',
    businessName:c?.business_name||'',jobTitle:c?.job_title||'',
    professionalDashboard:!!c?.professional_dashboard_enabled,professionalCategoryId:c?.professional_dashboard_category_id||'',
    createdAt:c?.created_at||'',updatedAt:c?.updated_at||'',lastSeenAt:c?.last_seen_at||''
  }
}
function cartJson(c:any){
  return c?{
    items:Array.isArray(c.items)?c.items:[],pieceCount:Number(c.piece_count||0),
    total:Number(c.total||0),version:Number(c.version||0),updatedAt:c.updated_at||''
  }:{items:[],pieceCount:0,total:0,version:0,updatedAt:''}
}
async function ordersMeta(db:any,customerId:string){
  const q=await db.from('orders').select('updated_at',{count:'exact'}).eq('customer_id',customerId).order('updated_at',{ascending:false}).limit(1)
  if(q.error)throw q.error
  return {count:Number(q.count||0),updatedAt:q.data?.[0]?.updated_at||''}
}
async function enquiriesMeta(db:any,customerId:string){
  const q=await db.from('customer_activity').select('created_at',{count:'exact'}).eq('customer_id',customerId).eq('event_type','custom_catalog_enquiry').order('created_at',{ascending:false}).limit(1)
  if(q.error)throw q.error
  return {count:Number(q.count||0),updatedAt:q.data?.[0]?.created_at||''}
}

Deno.serve(async(req)=>{
  if(req.method==='OPTIONS')return new Response('ok',{headers:cors})
  try{
    const body=await req.json(),token=String(body?.token||''),action=String(body?.action||'get')
    const s=await resolveCustomerSession(token)
    if(!s)return json({error:'Session expired. Verify your number again.'},401)
    const db=admin(),customerId=String(s.customer_id)

    // Store each photo privately instead of embedding all photos in the cart/order
    // JSON. Individual requests stay small regardless of how many cards are entered.
    if(action==='id_card_upload_photo'){
      const value=String(body?.photo||'');
      if(value.length>340000||!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/=]+$/.test(value))return json({error:'Choose a valid JPEG photo.'},400);
      let bytes:Uint8Array;
      try{bytes=Uint8Array.from(atob(value.slice('data:image/jpeg;base64,'.length)),c=>c.charCodeAt(0));}catch(_){return json({error:'Invalid photo.'},400);}
      if(bytes.length<4||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255||bytes[bytes.length-2]!==255||bytes[bytes.length-1]!==217)return json({error:'Invalid JPEG photo.'},400);
      const path=customerId+'/'+crypto.randomUUID()+'.jpg';
      const upload=await db.storage.from('id-card-photos').upload(path,bytes,{contentType:'image/jpeg',cacheControl:'0',upsert:false});
      if(upload.error)throw new Error('Could not upload ID card photo. Please retry.');
      return json({ok:true,photoRef:'id-card-photo:'+path});
    }
    if(action==='id_card_photo_urls'){
      const paths=[...new Set<string>((Array.isArray(body?.paths)?body.paths:[]).map((path:any)=>String(path)))];
      if(paths.length>100||paths.some(path=>!path.startsWith(customerId+'/')||!/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/i.test(path)))return json({error:'Invalid photo request.'},400);
      if(!paths.length)return json({ok:true,urls:{}});
      const signed=await db.storage.from('id-card-photos').createSignedUrls(paths,300);
      if(signed.error)throw new Error('Could not load private ID card photos.');
      return json({ok:true,urls:Object.fromEntries((signed.data||[]).filter((x:any)=>x.path&&x.signedUrl&&!x.error).map((x:any)=>[x.path,x.signedUrl]))});
    }
    if(action==='update'){
      const patch={
        name:text(body?.profile?.name,120),
        business_name:text(body?.profile?.businessName,160),
        job_title:text(body?.profile?.jobTitle,120),
        updated_at:nowIso(),last_seen_at:nowIso()
      }
      if(patch.name.length<2)return json({error:'Enter your name.'},400)
      const q=await db.from('customers').update(patch).eq('id',customerId).select('*').single()
      if(q.error)throw q.error
      await db.from('customer_activity').insert({customer_id:customerId,event_type:'profile_updated',payload:{businessName:patch.business_name,jobTitle:patch.job_title}})
      return json({ok:true,customer:customerJson(q.data)})
    }

    if(action==='professional_preferences'){
      const enabled=body?.enabled===true
      const selected=String(body?.categoryId||'').trim()
      if(selected&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(selected))return json({error:'Choose a valid category.'},400)
      if(selected){
        const cat=await db.from('custom_catalog_categories').select('id,active,catalogue_section').eq('id',selected).maybeSingle()
        if(cat.error)throw cat.error
        if(!cat.data||cat.data.active===false||cat.data.catalogue_section==='ready')return json({error:'That Custom Catalogue category is unavailable.'},400)
        const restrictions=await db.from('custom_catalog_categories').select('access_restricted').eq('id',selected).single()
        if(restrictions.error)throw restrictions.error
        if(restrictions.data?.access_restricted){
          const grant=await db.from('customer_category_access').select('category_id').eq('category_id',selected).eq('customer_id',customerId).maybeSingle()
          if(grant.error)throw grant.error
          if(!grant.data)return json({error:'That category is not available for your account.'},403)
        }
      }
      const updated=await db.from('customers').update({professional_dashboard_enabled:enabled,professional_dashboard_category_id:selected||null,updated_at:nowIso()}).eq('id',customerId).select('*').single()
      if(updated.error)throw updated.error
      return json({ok:true,customer:customerJson(updated.data)})
    }

    if(action==='professional_orders'){
      const page=Math.max(0,Math.min(9999,Math.floor(Number(body?.page||0)||0)))
      const pageSize=50
      const from=page*pageSize
      const q=await db.from('orders').select('*,order_items(*)',{count:'exact'})
        .eq('customer_id',customerId).order('created_at',{ascending:false}).order('id',{ascending:false})
        .range(from,from+pageSize-1)
      if(q.error)throw q.error
      const totalCount=Number(q.count||0)
      return json({ok:true,orders:q.data||[],totalCount,nextPage:from+pageSize<totalCount?page+1:null})
    }

    if(action==='custom_catalog_enquiry'){
      const safePayload=body?.payload&&typeof body.payload==='object'&&!Array.isArray(body.payload)?body.payload:{}
      const itemId=text((safePayload as any)?.itemId,180)
      const itemTitle=text((safePayload as any)?.itemTitle,240)
      if(!itemId&&!itemTitle)return json({error:'Custom Catalogue item is required.'},400)
      const payloadSize=new TextEncoder().encode(JSON.stringify(safePayload)).byteLength
      if(payloadSize>1_000_000)return json({error:'This Custom Catalogue enquiry is too large. Please try again.'},413)
      const q=await db.from('customer_activity').insert({
        customer_id:customerId,
        event_type:'custom_catalog_enquiry',
        payload:safePayload
      }).select('id,created_at').single()
      if(q.error)throw q.error
      await db.from('customers').update({last_seen_at:nowIso()}).eq('id',customerId)
      return json({ok:true,enquiry:{id:q.data.id,createdAt:q.data.created_at}})
    }

    if(['address_create','address_update','address_delete'].includes(action)){
      const id=String(body?.id||'')
      if(action==='address_delete'){
        if(!id)return json({error:'Address is required.'},400)
        const removed=await db.from('customer_addresses').delete().eq('customer_id',customerId).eq('id',id).select('id')
        if(removed.error)throw removed.error
        if(!removed.data?.length)return json({error:'Address not found.'},404)
      }else{
        const a=body?.address||{}
        const row={label:text(a.label,30)||'Home',recipient_name:text(a.recipientName,120),phone:text(a.phone,20),line1:text(a.line1,1500),business_name:text(a.businessName,160),line2:text(a.line2,200),city:text(a.city,100),district:text(a.district,100),state:text(a.state,100),postal_code:text(a.postalCode,12),landmark:text(a.landmark,200),is_default:!!a.isDefault,updated_at:nowIso()}
        if(row.recipient_name.length<2||row.line1.length<4||row.phone.replace(/\D/g,'').length<10||!/^\d{6}$/.test(row.postal_code))return json({error:'Enter name, phone number, six-digit PIN code and full address.'},400)
        if(row.is_default){const q=await db.from('customer_addresses').update({is_default:false}).eq('customer_id',customerId);if(q.error)throw q.error}
        if(action==='address_create'){
          const q=await db.from('customer_addresses').insert({...row,customer_id:customerId}).select('id').single();if(q.error)throw q.error
        }else{
          if(!id)return json({error:'Address is required.'},400)
          const q=await db.from('customer_addresses').update(row).eq('customer_id',customerId).eq('id',id).select('id')
          if(q.error)throw q.error
          if(!q.data?.length)return json({error:'Address not found.'},404)
        }
      }
      const addresses=await db.from('customer_addresses').select('*').eq('customer_id',customerId).order('created_at',{ascending:true})
      if(addresses.error)throw addresses.error
      return json({ok:true,addresses:addresses.data||[]})
    }

    if(action==='cart_mutate'){
      const operation=String(body?.operation||'').toLowerCase()
      if(!['upsert','remove','clear'].includes(operation))return json({error:'Invalid cart operation.'},400)
      const item=body?.item&&typeof body.item==='object'?body.item:null
      const itemKey=text(body?.itemKey||item?.key,180)
      if(operation!=='clear'&&!itemKey)return json({error:'Cart item key is required.'},400)
      if(operation==='upsert'){
        if(!item)return json({error:'Cart item is required.'},400)
        ;(item as any).key=itemKey
        const size=new TextEncoder().encode(JSON.stringify(item)).byteLength
        if(size>8_000_000)return json({error:'This cart item is too large to sync. Reduce the uploaded artwork size and try again.'},413)
      }
      const q=await db.rpc('customer_cart_mutate',{p_customer_id:customerId,p_operation:operation,p_item_key:itemKey||null,p_item:item})
      if(q.error)throw q.error
      const row=Array.isArray(q.data)?q.data[0]:q.data
      await db.from('customers').update({last_seen_at:nowIso()}).eq('id',customerId)
      return json({ok:true,cart:cartJson(row)})
    }

    if(action==='sync'){
      const [customerQ,cartQ,meta,enquiryMeta]=await Promise.all([
        db.from('customers').select('*').eq('id',customerId).single(),
        db.from('customer_carts').select('piece_count,total,version,updated_at').eq('customer_id',customerId).maybeSingle(),
        ordersMeta(db,customerId),
        enquiriesMeta(db,customerId)
      ])
      if(customerQ.error)throw customerQ.error
      if(cartQ.error)throw cartQ.error
      const c=customerQ.data
      if(Date.now()-new Date(c.last_seen_at||0).getTime()>60000){
        await db.from('customers').update({last_seen_at:nowIso()}).eq('id',customerId)
      }
      const cart=cartQ.data?{pieceCount:Number(cartQ.data.piece_count||0),total:Number(cartQ.data.total||0),version:Number(cartQ.data.version||0),updatedAt:cartQ.data.updated_at||''}:{pieceCount:0,total:0,version:0,updatedAt:''}
      return json({ok:true,customer:customerJson(c),cart,ordersMeta:meta,enquiriesMeta:enquiryMeta})
    }

    const [customerQ,cartQ,ordersQ,enquiriesQ,addressesQ]=await Promise.all([
      db.from('customers').select('*').eq('id',customerId).single(),
      db.from('customer_carts').select('*').eq('customer_id',customerId).maybeSingle(),
      db.from('orders').select('*,order_items(*)').eq('customer_id',customerId).order('created_at',{ascending:false}).limit(100),
      db.from('customer_activity').select('id,event_type,payload,created_at').eq('customer_id',customerId).eq('event_type','custom_catalog_enquiry').order('created_at',{ascending:false}).limit(100),
      db.from('customer_addresses').select('*').eq('customer_id',customerId).order('created_at',{ascending:true})
    ])
    if(customerQ.error)throw customerQ.error
    if(cartQ.error)throw cartQ.error
    if(ordersQ.error)throw ordersQ.error
    if(enquiriesQ.error)throw enquiriesQ.error
    if(addressesQ.error)throw addressesQ.error
    const latest=(ordersQ.data||[]).reduce((m:any,o:any)=>String(o.updated_at||'')>m?String(o.updated_at||''):m,'')
    const latestEnquiry=(enquiriesQ.data||[]).reduce((m:any,e:any)=>String(e.created_at||'')>m?String(e.created_at||''):m,'')
    await db.from('customers').update({last_seen_at:nowIso()}).eq('id',customerId)
    return json({
      ok:true,customer:customerJson(customerQ.data),cart:cartJson(cartQ.data),
      addresses:addressesQ.data||[],orders:ordersQ.data||[],ordersMeta:{count:(ordersQ.data||[]).length,updatedAt:latest},
      enquiries:enquiriesQ.data||[],enquiriesMeta:{count:(enquiriesQ.data||[]).length,updatedAt:latestEnquiry}
    })
  }catch(e){return json({error:e instanceof Error?e.message:'Could not load customer account.'},500)}
})
