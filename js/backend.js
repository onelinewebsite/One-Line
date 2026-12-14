(function(){
  "use strict";
  const C=window.ONE_LINE_CONFIG||{};
  const S=window.OneLineStore;
  let client=null,readyPromise=null,portalProducts=[];
  try{
    if(localStorage.getItem('one-line-production-reset-v43')!=='1'){
      ['custom-store-products-v3','custom-store-categories-v3','custom-store-orders-v3','custom-store-cart-v3','one-line-v21-products-migrated','one-line-v24-uniforms-migrated','one-line-v21-categories-migrated'].forEach(k=>localStorage.removeItem(k));
      localStorage.setItem('one-line-production-reset-v43','1');
    }
    // v41: cart, order history and customer profile are server-authoritative.
    // Remove old device snapshots so they can never overwrite another device.
    localStorage.removeItem('custom-store-cart-v3');
    localStorage.removeItem('custom-store-orders-v3');
  }catch(_){}
  function local(key,value){const writing=arguments.length===2;try{if(writing){const serialized=JSON.stringify(value);if(localStorage.getItem(key)===serialized)return value;localStorage.setItem(key,serialized);window.dispatchEvent(new CustomEvent('one-line-change',{detail:{key}}));return value;}return JSON.parse(localStorage.getItem(key)||'null');}catch(_){return writing?value:null;}}
  const configured=()=>!!(C.SUPABASE_URL&&C.SUPABASE_PUBLISHABLE_KEY&&window.supabase?.createClient);
  const supa=()=>{if(!configured())return null;if(!client)client=window.supabase.createClient(C.SUPABASE_URL,C.SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});return client;};
  const cleanPhone=v=>{let n=String(v||'').replace(/\D/g,'');if(n.length===10)n='91'+n;return n;};
  const session=()=>{
    const key=C.CUSTOMER_SESSION_KEY||'one-line-customer-session-v1',v=local(key);if(!v?.token)return null;
    const safe={token:String(v.token),customerId:v.customerId||null,phone:v.phone||'',expiresAt:v.expiresAt||''};
    try{if(Object.keys(v).some(k=>!['token','customerId','phone','expiresAt'].includes(k)))localStorage.setItem(key,JSON.stringify(safe));}catch(_){}
    return safe;
  };
  const setSession=v=>{
    if(!v?.token)return null;
    // Persist only the credential / stable identifiers. Profile, cart and orders
    // always come from Supabase so a second device never sees stale account data.
    const safe={token:String(v.token),customerId:v.customerId||null,phone:v.phone||'',expiresAt:v.expiresAt||''};
    return local(C.CUSTOMER_SESSION_KEY||'one-line-customer-session-v1',safe);
  };
  const clearSession=()=>localStorage.removeItem(C.CUSTOMER_SESSION_KEY||'one-line-customer-session-v1');
  async function invokePublicDirect(name,body){
    const base=String(C.SUPABASE_URL||'').replace(/\/$/,'');
    if(!base)throw new Error('Supabase is not configured yet.');
    const url=base+'/functions/v1/'+encodeURIComponent(name);
    // text/plain keeps this request CORS-simple, so the browser does not have
    // to complete an OPTIONS preflight before public Edge Functions.
    const response=await fetch(url,{method:'POST',mode:'cors',credentials:'omit',cache:'no-store',headers:{'content-type':'text/plain;charset=UTF-8','accept':'application/json'},body:JSON.stringify(body||{})});
    const raw=await response.text();let data={};
    try{data=raw?JSON.parse(raw):{};}catch(_){data={error:raw||('Edge Function '+name+' returned an invalid response.')}}
    if(!response.ok||data?.error){const err=new Error(String(data?.error||data?.message||('Edge Function '+name+' failed ('+response.status+').')));err.fromServer=true;err.status=response.status;throw err;}
    return data;
  }
  const invoke=async(name,body,auth=true)=>{
    const sb=supa();if(!sb)throw new Error('Supabase is not configured yet.');
    if(!auth){
      let directError=null;
      try{return await invokePublicDirect(name,body);}catch(err){if(err?.fromServer)throw err;if(name==='place-order')throw new Error(body?.guestIdCard?'Order status is uncertain because the network disconnected. Contact One-Line before trying again to avoid a duplicate order.':'Order status is uncertain because the network disconnected. Check My Orders before trying again.');directError=err;}
      try{
        const {data,error}=await sb.functions.invoke(name,{body});
        if(error)throw error;if(data?.error)throw new Error(data.error);return data;
      }catch(err){
        const first=String(directError?.message||'').trim(),second=String(err?.message||'').trim();
        if(/failed to fetch|networkerror|load failed|failed to send a request/i.test(first+' '+second)){
          throw new Error('Could not connect to the One-Line verification server. The OTP itself was received, but the Supabase Edge Function is not reachable. Deploy the latest otp-session function and try again.');
        }
        throw directError||err;
      }
    }
    const {data,error}=await sb.functions.invoke(name,{body});if(error)throw error;if(data?.error)throw new Error(data.error);return data;
  };
  const values=(rows,key)=>[...new Set((rows||[]).map(x=>String(x?.[key]||'').trim()).filter(Boolean))];
  function cleanHighlights(value){return (Array.isArray(value)?value:[]).slice(0,30).map(row=>({name:String(row?.name||'').trim().slice(0,80),value:String(row?.value||'').trim().slice(0,160)}));}
  function mapData(data,includeInactive=false){
    const cats=data.categories||[],subs=data.subcategories||[],variants=data.product_variants||[];
    // Linear-time join; filtering every variant for every product becomes O(products * variants).
    const variantsByProduct=new Map();
    for(const variant of variants){const key=String(variant.product_id),group=variantsByProduct.get(key);if(group)group.push(variant);else variantsByProduct.set(key,[variant]);}
    const catMap=new Map(cats.map(c=>[c.id,c])),subMap=new Map(subs.map(s=>[s.id,s]));
    const products=(data.products||[]).filter(p=>includeInactive||p.active!==false).map(p=>{
      const vv=(variantsByProduct.get(String(p.id))||[]).filter(v=>includeInactive||v.active!==false).sort((a,b)=>Number(a.sort_order||0)-Number(b.sort_order||0)||String(a.created_at||'').localeCompare(String(b.created_at||''))||String(a.id||'').localeCompare(String(b.id||'')));
      const cat=catMap.get(p.category_id),sub=subMap.get(p.subcategory_id);
      const colors=values(vv,'color'),sizes=values(vv,'size');
      const colorVariants=colors.map(color=>{const rows=vv.filter(v=>v.color===color);return{color,image:rows.find(v=>v.image_url)?.image_url||'',sizes:values(rows,'size')};});
      return {id:p.id,createdAt:p.created_at||'',code:p.code||'',sku:p.code||'',barcode:p.barcode||'',audience:'retail',name:p.name||'',description:p.description||'',badgeText:p.badge_text||'',highlights:cleanHighlights(p.highlights),category:cat?.name||'',categoryId:p.category_id||'',subcategory:sub?.name||'',subcategoryId:p.subcategory_id||'',price:Number(p.price||0),mrp:Number(p.mrp||0),image:(p.images||[])[0]||'',cardImage:p.card_image_url||'',images:p.images||[],type:p.product_type||'Simple',optionTitle:p.option_title||'Size',colors,sizes,colorVariants,variants:vv.map(v=>({id:v.id,color:v.color||'',size:v.size||'',stock:Number(v.stock||0),price:Number(v.price??p.price??0),mrp:v.mrp===null||v.mrp===undefined?null:Number(v.mrp),barcode:v.barcode||'',highlights:cleanHighlights(v.highlights),image:v.image_url||'',active:v.active!==false})),stock:vv.length?vv.reduce((n,v)=>n+Number(v.stock||0),0):Number(p.stock||0),active:p.active!==false,customerVisible:p.customer_visible!==false,askForPrice:!!p.ask_for_price};
    });
    const categories=cats.filter(c=>c.active!==false).sort((a,b)=>Number(a.sort_order||0)-Number(b.sort_order||0)).map(c=>({id:c.id,name:c.name,image:c.image_url||'',sub:subs.filter(s=>s.category_id===c.id&&s.active!==false).sort((a,b)=>Number(a.sort_order||0)-Number(b.sort_order||0)).map(s=>s.name).join(' · ')||c.subtitle||'',active:true}));
    return{products,categories,orders:data.orders||[],settings:data.settings||{},prints:data.print_types||null,delivery:data.delivery_methods||null};
  }
  // Public-only persistent snapshot. No customer, cart, authentication or order data
  // is ever written to this IndexedDB database.
  const PUBLIC_CACHE_DB='one-line-public-catalogue-v222';
  const PUBLIC_CACHE_FIELDS=[
    ['products','custom-store-products-v3'],
    ['categories','custom-store-categories-v3'],
    ['customCategories','one-line-custom-catalog-categories-v1'],
    ['customItems','one-line-custom-catalog-items-v1'],
    ['customFabrics','one-line-custom-catalog-fabrics-v1'],
    ['customSportswearFabrics','one-line-custom-sportswear-fabrics-v1'],
    ['customSportswearTypes','one-line-custom-sportswear-types-v1'],
    ['customPrintTypes','one-line-custom-print-types-v155']
  ];
  let snapshotSignature=null,publicRevision=0;
  function openPublicDB(){return new Promise((resolve,reject)=>{
    if(!('indexedDB' in window))return resolve(null);
    const request=indexedDB.open(PUBLIC_CACHE_DB,1);
    request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('snapshots'))request.result.createObjectStore('snapshots');};
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });}
  async function getPublicSnapshot(){let db;try{
    db=await openPublicDB();if(!db)return null;
    return await new Promise(resolve=>{const tx=db.transaction('snapshots','readonly'),r=tx.objectStore('snapshots').get('public');r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>resolve(null);});
  }catch(_){return null;}finally{db?.close();}}
  async function setPublicSnapshot(snapshot){let db;try{
    db=await openPublicDB();if(!db)return;
    await new Promise(resolve=>{const tx=db.transaction('snapshots','readwrite');tx.objectStore('snapshots').put(snapshot,'public');tx.oncomplete=resolve;tx.onerror=resolve;tx.onabort=resolve;});
  }catch(_){/* Cache is an optimization; never prevent live browsing. */}finally{db?.close();}}
  function currentPublicSnapshot(){const getters={
    products:S.getProducts,categories:S.getCategories,customCategories:S.getCustomCatalogCategories,
    customItems:S.getCustomCatalogItems,customFabrics:S.getCustomCatalogFabrics,
    customSportswearFabrics:S.getCustomSportswearFabrics,customSportswearTypes:S.getCustomSportswearTypes,
    customPrintTypes:S.getCustomPrintTypes
  };const result={updatedAt:Date.now()};for(const [field] of PUBLIC_CACHE_FIELDS)result[field]=getters[field]?.()||[];return result;}
  function applyPublicSnapshot(snapshot){
    if(!snapshot||!Array.isArray(snapshot.products)||!Array.isArray(snapshot.customItems))return false;
    // A previously cached catalogue must remain visible while network requests run.
    for(const [field,key] of PUBLIC_CACHE_FIELDS){if(!Array.isArray(snapshot[field]))continue;
      if(field==='products'||field==='customItems')S.setCatalogueCache(key,field==='customItems'?snapshot[field].filter(i=>!S.idCardLinkOnly(i)):snapshot[field]);
      else local(key,snapshot[field]);
    }
    snapshotSignature=JSON.stringify(PUBLIC_CACHE_FIELDS.map(([field])=>snapshot[field]||[]));
    return true;
  }
  async function restorePublicSnapshot(){if(cataloguePortal())return false;
    const snapshot=await getPublicSnapshot();return applyPublicSnapshot(snapshot);
  }
  function finishPublicRefresh(){if(cataloguePortal())return;
    const snapshot=currentPublicSnapshot();const signature=JSON.stringify(PUBLIC_CACHE_FIELDS.map(([field])=>snapshot[field]||[]));
    if(signature===snapshotSignature)return; // unchanged catalogue: keep rendered cards mounted
    snapshotSignature=signature;
    publicRevision++;
    void setPublicSnapshot(snapshot);
    window.dispatchEvent(new CustomEvent('one-line-public-updated'));
  }
  let catalogueFlight=null,catalogueCache=null,catalogueCachedAt=0;
  const CATALOGUE_TTL=120000;
  const CATALOGUE_PAGE_SIZE=350;
  const CATALOGUE_MAX_PAGES=80; // 28,000 rows per table; never silently return only the first 1,000.
  const cataloguePortal=()=>!!document.body.dataset.portalRole;
  async function directCataloguePage(sb,table,page,columns='*'){
    const orderBy=table==='catalogue_internal_details'?'item_id':'id';
    const from=page*CATALOGUE_PAGE_SIZE;
    let query=sb.from(table).select(columns);
    // The unlisted ID cards are fetched only from a direct item URL. Admin
    // and management retain the complete catalogue for editing and orders.
    if(table==='custom_catalog_items'&&!cataloguePortal())query=query.or('fabric_options->>id_card_link_only.is.null,fabric_options->>id_card_link_only.neq.true');
    const res=await query.order(orderBy,{ascending:true}).range(from,from+CATALOGUE_PAGE_SIZE-1);
    if(res.error)throw res.error;
    return res.data||[];
  }
  let publicProxyRetryAfter=0;
  async function cataloguePage(sb,table,page,columns='*'){
    // Staff/admin bypass the public Cloudflare cache to preserve role-filtered records.
    if(!cataloguePortal()&&Date.now()>publicProxyRetryAfter){
      try{
        const query=new URLSearchParams({table,page:String(page)});
        const response=await fetch('/api/public-catalogue?'+query,{credentials:'omit',headers:{accept:'application/json'}});
        if(response.ok){const rows=await response.json();if(Array.isArray(rows))return rows;}
        if(response.status>=500)publicProxyRetryAfter=Date.now()+90_000;
        // Fail over to Supabase public RLS data when the Cloudflare route fails.
      }catch(_){publicProxyRetryAfter=Date.now()+90_000;}
    }
    return directCataloguePage(sb,table,page,columns);
  }
  async function catalogueRows(sb,table,columns='*'){
    // Most configuration tables fit in one page; don't issue two extra requests for them.
    const first=await cataloguePage(sb,table,0,columns),rows=[...first];
    if(first.length<CATALOGUE_PAGE_SIZE)return rows;
    for(let page=1;page<CATALOGUE_MAX_PAGES;page++){
      const batch=await cataloguePage(sb,table,page,columns);
      rows.push(...batch);if(batch.length<CATALOGUE_PAGE_SIZE)return rows;
    }
    throw new Error('Catalogue exceeded the supported row limit; contact the developer to expand paging.');
  }
  function cachePublished(key,value){
    if(S?.setCatalogueCache)S.setCatalogueCache(key,value);
    else local(key,value);
  }
  function hydrate(options={}){
    if(catalogueFlight)return catalogueFlight;
    if(!options.force&&catalogueCache&&Date.now()-catalogueCachedAt<CATALOGUE_TTL)return Promise.resolve(catalogueCache);
    catalogueFlight=hydrateFresh().then(data=>{catalogueCache=data;catalogueCachedAt=Date.now();return data;}).finally(()=>{catalogueFlight=null;});
    return catalogueFlight;
  }
  function patchCatalogue(kind,row){
    const key=kind==='items'?'customItems':'customCategories',storage=kind==='items'?'one-line-custom-catalog-items-v1':'one-line-custom-catalog-categories-v1';
    const rows=catalogueCache?.[key]||JSON.parse(localStorage.getItem(storage)||'[]'),index=rows.findIndex(x=>String(x.id)===String(row.id));
    if(index<0)rows.push(row);else rows[index]=row;
    if(catalogueCache)catalogueCache[key]=rows;
    local(storage,rows);
  }
  async function hydrateFresh(){
    if(!configured())return{configured:false};
    const sb=supa();
    const customQueries=()=>Promise.allSettled([
        catalogueRows(sb,'custom_catalog_categories'),
        catalogueRows(sb,'custom_catalog_items'),
        catalogueRows(sb,'custom_catalog_fabrics'),
        catalogueRows(sb,'custom_sportswear_fabrics'),
        catalogueRows(sb,'custom_sportswear_types'),
        catalogueRows(sb,'custom_print_types')
      ]);
    const customPromise=customQueries();
    const queries=await Promise.allSettled([
      catalogueRows(sb,'categories'),
      catalogueRows(sb,'subcategories'),
      catalogueRows(sb,'products'),
      catalogueRows(sb,'product_variants'),
      sb.from('store_settings').select('*').limit(1).maybeSingle(),
      catalogueRows(sb,'print_types'),
      catalogueRows(sb,'delivery_methods')
    ]);
    // Reuse the original mapping while making each paginated list resemble a Supabase result.
    const settled=queries.map(q=>q.status==='fulfilled'?(Array.isArray(q.value)?{data:q.value,error:null}:q.value):{data:null,error:q.reason});
    const firstError=settled.find(q=>q.error)?.error;if(firstError)throw firstError;
    const rawData={categories:settled[0].data,subcategories:settled[1].data,products:settled[2].data,product_variants:settled[3].data,settings:settled[4].data||{},print_types:settled[5].data,delivery_methods:settled[6].data};
    const publicMapped=mapData(rawData),mapped=document.body.dataset.portalRole?mapData(rawData,true):publicMapped;portalProducts=mapped.products;
    cachePublished('custom-store-products-v3',publicMapped.products);local('custom-store-categories-v3',mapped.categories);
    if(mapped.settings&&Object.keys(mapped.settings).length){const prev=S?.getSettings?.()||{};local('custom-store-settings-v3',{...prev,...mapped.settings,whatsapp:mapped.settings.whatsapp||prev.whatsapp||''});}
    if(mapped.prints?.length)local('custom-store-print-types-v3',mapped.prints.map(x=>({name:x.name,price:Number(x.price||0),largePrice:Number(x.large_price??x.price??0),note:x.note||'',lightOnly:!!x.light_only,active:x.active!==false})));
    if(mapped.delivery?.length)local('custom-store-delivery-v3',mapped.delivery.map(x=>({name:x.name,note:x.note||'',active:x.active!==false})));
    // Custom Catalogue stays separate from Ready Made. Keep older databases from breaking if those tables are unavailable.
    // Never let an optional catalogue table break the existing storefront.
    let customCategories=[],customItems=[],customFabrics=[],customSportswearFabrics=[],customSportswearTypes=[],customPrintTypes=[],customSchemaReady=false,sportswearSchemaReady=false;
    try{
      const cqSettled=await customPromise;
      const cq=cqSettled.map(q=>q.status==='fulfilled'?{data:q.value,error:null}:{data:null,error:q.reason});
      customSchemaReady=!cq[0].error&&!cq[1].error&&!cq[2].error;sportswearSchemaReady=!cq[3].error&&!cq[4].error;
      if(!cq[0].error&&!cq[1].error){
        customCategories=cq[0].data||[];customItems=cq[1].data||[];if(!cataloguePortal())customItems=customItems.filter(i=>!S.idCardLinkOnly(i));
        // Optional public read of explicitly published details (Admin updates use separate, protected table).
        try{
          const publicDetails={data:await catalogueRows(sb,'catalogue_internal_details','item_id,detail_1,detail_2'),error:null};
          if(!publicDetails.error){
            const detailsById=new Map((publicDetails.data||[]).map(d=>[String(d.item_id),d]));
            customItems=customItems.map(item=>{const detail=detailsById.get(String(item.id));return {...item,customer_detail_1:detail?.detail_1||'',customer_detail_2:detail?.detail_2||''};});
          }
        }catch(_){}
        local('one-line-custom-catalog-categories-v1',customCategories);cachePublished('one-line-custom-catalog-items-v1',customItems);
      }
      if(!cq[2].error){customFabrics=cq[2].data||[];local('one-line-custom-catalog-fabrics-v1',customFabrics);}
      if(!cq[3].error){customSportswearFabrics=cq[3].data||[];local('one-line-custom-sportswear-fabrics-v1',customSportswearFabrics);}
      if(!cq[4].error){customSportswearTypes=cq[4].data||[];local('one-line-custom-sportswear-types-v1',customSportswearTypes);}
      if(!cq[5].error){customPrintTypes=cq[5].data||[];local('one-line-custom-print-types-v155',customPrintTypes);}
    }catch(_){}
    finishPublicRefresh();
    return{configured:true,...mapped,customCategories,customItems,customFabrics,customSportswearFabrics,customSportswearTypes,customPrintTypes,customSchemaReady,sportswearSchemaReady,rawCategories:settled[0].data||[],rawSubcategories:settled[1].data||[]};
  }
  function ready(){if(!readyPromise)readyPromise=(async()=>{
    const restored=await restorePublicSnapshot();
    if(restored){
      // Show last successful public catalogue immediately; refresh in background.
      void hydrate().catch(()=>{});
      return {configured:configured(),fromCache:true};
    }
    return hydrate().catch(error=>({configured:true,error}));
  })();return readyPromise;}
  async function createCustomerSession(phone,accessToken,name){
    const data=await invoke('otp-session',{phone:cleanPhone(phone),accessToken:String(accessToken||''),name:String(name||'').trim()},false);
    if(data?.session)setSession(data.session);
    return data;
  }
  async function requestOtp(phone){
    if(!window.OneLineOTP)throw new Error('OTP service is not available.');
    const mobile=cleanPhone(phone);
    // Keep the customer flow explicit: number -> OTP -> name. A verified
    // customer session is created only after verifyOtp() succeeds.
    return window.OneLineOTP.send(mobile);
  }
  async function retryOtp(){
    if(!window.OneLineOTP)throw new Error('OTP service is not available.');
    return window.OneLineOTP.retry();
  }
  async function verifyOtp(phone,otp,name){
    if(!window.OneLineOTP)throw new Error('OTP service is not available.');
    const verified=await window.OneLineOTP.verify(String(otp||'').trim());
    return createCustomerSession(phone,verified.accessToken,name);
  }
  async function customerEvent(event_type,payload){const s=session();if(!s?.token)return null;return invoke('customer-event',{token:s.token,event_type,payload},false).catch(()=>null);}
  async function customerEnquiry(payload){
    const s=session();
    if(!s?.token)throw new Error('Please verify your phone number first.');
    // Save Custom Catalogue enquiries through customer-event, the same verified
    // activity endpoint used by the working enquiry flow. Do not swallow errors:
    // the customer only sees success after Supabase confirms the insert.
    const data=await invoke('customer-event',{token:s.token,event_type:'custom_catalog_enquiry',payload:payload||{}},false);
    if(!data?.ok)throw new Error('Could not save the Custom Catalogue enquiry.');
    return data;
  }
  async function customerTeamEnquiry(payload){const s=session();if(!s?.token)throw new Error('Please verify your phone number first.');return invoke('customer-event',{token:s.token,event_type:'team_design_enquiry',payload:payload||{}},false);}
  async function uploadIdCardPhoto(photo){
    const s=session();if(!s?.token)throw new Error('Sign in to upload ID card photos.');
    const result=await invoke('customer-account',{token:s.token,action:'id_card_upload_photo',photo},false);
    if(!S.idCardPhotoRef(result?.photoRef))throw new Error('Private ID card photo uploads are not available. Contact support.');
    return result.photoRef;
  }
  async function customerIdCardPhotoUrls(paths){
    const s=session();if(!s?.token)return {};
    const result=await invoke('customer-account',{token:s.token,action:'id_card_photo_urls',paths},false);
    return result?.urls||{};
  }
  async function customerAccount(){const s=session();if(!s?.token)return null;return invoke('customer-account',{token:s.token,action:'get'},false);}
  async function customerAddress(action,address,id){const s=session();if(!s?.token)throw new Error('Sign in to manage addresses.');return invoke('customer-account',{token:s.token,action,address:address||{},id:id||''},false);}
  async function updateProfessionalPreferences(enabled,categoryId){
    const s=session();if(!s?.token)throw new Error('Sign in to use Professional Dashboard.');
    const requested=enabled===true,selected=requested?String(categoryId||''):'';
    const data=await invoke('customer-account',{token:s.token,action:'professional_preferences',enabled:requested,categoryId:selected},false);
    // Older customer-account deployments silently treat an unknown action as 'get'.
    // A 200 OK from that older endpoint does NOT mean the preference was saved.
    if(data?.ok!==true||typeof data?.customer?.professionalDashboard!=='boolean'){
      throw new Error('Professional Dashboard is not available yet. Please contact One-Line support.');
    }
    if(data.customer.professionalDashboard!==requested||(selected&&String(data.customer.professionalCategoryId||'')!==selected)){
      throw new Error('Professional Dashboard setting was not saved. Please try again or contact support.');
    }
    return data.customer;
  }
  async function professionalOrdersPage(page=0){const s=session();if(!s?.token)throw new Error('Sign in to view orders.');return invoke('customer-account',{token:s.token,action:'professional_orders',page:Math.max(0,Math.floor(Number(page)||0))},false);}
  async function customerSync(){const s=session();if(!s?.token)return null;return invoke('customer-account',{token:s.token,action:'sync'},false);}
  async function updateCustomerProfile(profile){const s=session();if(!s?.token)throw new Error('Please verify your phone number first.');const data=await invoke('customer-account',{token:s.token,action:'update',profile:profile||{}},false);return data?.customer||null;}
  async function mutateCustomerCart(operation,itemKey,item){
    const s=session();if(!s?.token)throw new Error('Please verify your phone number first.');
    return invoke('customer-account',{token:s.token,action:'cart_mutate',operation:String(operation||''),itemKey:String(itemKey||item?.key||''),item:item||null},false);
  }
  async function validateRedeem(redeemCode,subtotal){const s=session();if(!s?.token)throw new Error('Verify your number first.');return invoke('place-order',{action:'validate_redeem',token:s.token,redeemCode,subtotal},false);}
  async function placeOrder(payload){const s=session();if(payload?.guestIdCard===true){const items=payload.items;if(!payload.directOrder||!Array.isArray(items)||items.length!==1||items[0]?.itemType!=='uniform_order'||items[0]?.design?.kind!=='id_card_order')throw new Error('Guest checkout is only available for ID cards.');const data=await invoke('place-order',{guestIdCard:true,directOrder:true,items},false);if(!data?.ok||!data?.order?.orderCode)throw new Error('Order confirmation was not received. Contact One-Line before trying again.');return data.order;}if(!s?.token)throw new Error('Please verify your phone number first.');const data=await invoke('place-order',{token:s.token,...payload},false);return data?.order||data;}
  async function customerAssignedCatalogue(){const s=session();if(!s?.token)return {categories:[],items:[]};return invoke('customer-catalogue',{token:s.token},false);}
  async function customerLoginWithId(loginId){
    const data=await invoke('customer-login-id',{loginId:String(loginId||'').trim()},false);
    if(!data?.session?.token)throw new Error('Login could not be verified.');
    setSession(data.session);return data;
  }
  async function adminCreateCustomerLogin(payload){return invoke('admin-user',{action:'customer_login_create',...payload});}
  async function adminListCustomerLogins(){return invoke('admin-user',{action:'customer_login_list'});}
  async function adminListCategoryAccess(){return invoke('admin-user',{action:'customer_category_access_list'});}
  async function adminSaveCategoryAccess(categoryId,customerIds){return invoke('admin-user',{action:'customer_category_access_save',categoryId,customerIds});}
  async function adminRevokeCustomerLogin(id){return invoke('admin-user',{action:'customer_login_revoke',id});}
  async function staffSignIn(username,password){const sb=supa();if(!sb)throw new Error('Supabase is not configured yet.');const clean=String(username||'').trim().toLowerCase().replace(/[^a-z0-9._-]/g,'');if(!clean)throw new Error('Enter username.');const email=clean+'@staff.oneline.local';const {data,error}=await sb.auth.signInWithPassword({email,password});if(error)throw error;const {data:profile,error:pe}=await sb.from('profiles').select('*').eq('id',data.user.id).single();if(pe)throw pe;if(!profile.active){await sb.auth.signOut();throw new Error('This account is suspended.');}return profile;}
  async function staffProfile(){
    const sb=supa();if(!sb)return null;
    const {data:sessionData,error:sessionError}=await sb.auth.getSession();if(sessionError)throw sessionError;if(!sessionData?.session)return null;
    const {data:{user},error}=await sb.auth.getUser();if(error)throw error;if(!user)return null;
    const {data:profile,error:profileError}=await sb.from('profiles').select('*').eq('id',user.id).maybeSingle();if(profileError)throw profileError;
    if(!profile)throw new Error('No portal profile is linked to this account. Ask an administrator to check your account.');
    if(!profile.active){await sb.auth.signOut();throw new Error('This account is suspended.');}return profile;
  }
  async function staffSignOut(){lastAdminFeed=null;const sb=supa();if(sb)await sb.auth.signOut();}
  async function adminCreateAccount(payload){return invoke('admin-user',{action:'create',...payload});}
  async function adminUpdateAccount(payload){return invoke('admin-user',{action:'update',...payload});}
  let lastAdminFeed=null,adminFeedFlight=null;
  async function adminFeed(){if(adminFeedFlight)return adminFeedFlight;adminFeedFlight=invoke('admin-user',{action:'admin_feed',syncToken:lastAdminFeed?.syncToken||''}).then(data=>{if(data?.unchanged&&lastAdminFeed)return lastAdminFeed;lastAdminFeed=data;return data;}).finally(()=>{adminFeedFlight=null;});return adminFeedFlight;}
  async function listProfiles(){const sb=supa();if(!sb)return[];const {data,error}=await sb.from('profiles').select('*').order('created_at',{ascending:false});if(error)throw error;return data||[];}

  
  
  
  
  
  async function catalogueImage(file,folder){
    // Catalogue media only; original customer artwork and downloads remain untouched.
    if(!/^(custom-catalog|catalog|categories|variants|products)(\/|$)/.test(folder)||!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size<100000)return file;
    let bitmap,objectUrl='';
    try{
      // createImageBitmap is fast; older mobile browsers can decode with Image.
      try{if(window.createImageBitmap)bitmap=await createImageBitmap(file);}catch(_){}
      if(!bitmap){objectUrl=URL.createObjectURL(file);bitmap=await new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=reject;image.src=objectUrl;});}
      const width=bitmap.naturalWidth||bitmap.width,height=bitmap.naturalHeight||bitmap.height;
      const limit=/\/(?:card-images|categories)$/.test(folder)||folder==='categories'?960:1400,scale=Math.min(1,limit/Math.max(width,height));
      const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
      const ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const encode=quality=>new Promise(resolve=>canvas.toBlob(resolve,'image/webp',quality));
      let blob=await encode(.87);
      // Only very large results get the second compression pass; retain clarity
      // for product detail and small lettering, never touch customer artwork.
      if(blob?.size>350000){const smaller=await encode(.80);if(smaller?.type==='image/webp'&&smaller.size<blob.size)blob=smaller;}
      return blob&&blob.type==='image/webp'&&blob.size<file.size?new File([blob],file.name.replace(/\.[^.]+$/,'')+'.webp',{type:'image/webp'}):file;
    }catch(_){return file;}finally{bitmap?.close?.();if(objectUrl)URL.revokeObjectURL(objectUrl);}
  }
  async function uploadImage(file,folder='catalog'){
    const sb=supa();if(!sb)throw new Error('Supabase is not configured yet.');if(!file)return '';
    file=await catalogueImage(file,folder);
    if(file.size>10*1024*1024)throw new Error('Image must be 10 MB or smaller.');
    const {data,error}=await sb.auth.getSession();if(error)throw error;
    const token=data?.session?.access_token;if(!token)throw new Error('Sign in to upload catalogue images.');
    const response=await fetch('/api/catalogue-upload?folder='+encodeURIComponent(folder),{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':file.type||'application/octet-stream'},body:file,cache:'no-store'});
    const result=await response.json().catch(()=>null);
    if(!response.ok||result?.source!=='r2'||!String(result.url||'').startsWith('https://onelinesmart.com/media/'))throw new Error(result?.error||'Catalogue image upload failed. Check the R2 deployment and try again.');
    return result.url;
  }
  // Resolve only immutable catalogue image paths, including legacy Supabase URLs.
  const cleanupKeyPattern=/^(?:catalog|categories|variants|products|products\/card-images|custom-catalog\/(?:categories|items|card-images|variants|kids-uniform|bulk-variants))\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(?:jpe?g|png|webp|gif|avif)$/i;
  function catalogueImageKeys(value){
    const keys=new Set();
    function walk(v){
      if(typeof v==='string'){
        const raw=String(window.OneLineStore.cdnImageUrl(v)||'');
        if(!raw.startsWith('/media/'))return;
        try{const key=decodeURIComponent(new URL(raw,location.origin).pathname.slice(7));if(cleanupKeyPattern.test(key))keys.add(key);}catch(_){}
      }else if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object')Object.values(v).forEach(walk);
    }
    walk(value);return [...keys];
  }
  async function deleteImages(urls){
    const keys=catalogueImageKeys(urls);if(!keys.length)return {deleted:[],retained:[]};
    const {data,error}=await supa().auth.getSession();if(error)throw error;
    const token=data?.session?.access_token;if(!token)throw new Error('Sign in again for R2 cleanup.');
    const deleted=[],retained=[],failed=[];
    for(let i=0;i<keys.length;i+=25){
      const chunk=keys.slice(i,i+25);
      const response=await fetch('/api/catalogue-delete',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({keys:chunk}),cache:'no-store'});
      const result=await response.json().catch(()=>null);
      if(!response.ok||!Array.isArray(result?.deleted)||!Array.isArray(result?.retained)||!Array.isArray(result?.failed))throw new Error(result?.error||'R2 cleanup failed. The catalogue change was saved.');
      deleted.push(...result.deleted);retained.push(...result.retained);failed.push(...result.failed);
    }
    // Remove this browser's cached copies; other clients expire independently.
    if(deleted.length&&typeof caches!=='undefined')try{const cache=await caches.open('one-line-public-catalogue-images-v2');await Promise.all(deleted.map(k=>cache.delete('/media/'+k)));}catch(_){}
    if(failed.length)throw new Error('Some R2 files could not be removed. Catalogue change was saved.');
    return {deleted,retained};
  }
  async function deleteImage(url){return deleteImages([url]);}
  async function cleanupRemovedImages(before,after){
    const keep=new Set(catalogueImageKeys(after));
    return deleteImages(catalogueImageKeys(before).filter(k=>!keep.has(k)).map(k=>'/media/'+k));
  }
  async function upsertCategory(row){const sb=supa();const payload={id:row.id||undefined,name:row.name,image_url:row.image||'',subtitle:row.sub||'',active:row.active!==false,sort_order:Number(row.sort_order||0)};const {data,error}=await sb.from('categories').upsert(payload).select().single();if(error)throw error;await hydrate({force:true});return data;}
  async function upsertProduct(p){
    const sb=supa();if(!sb)throw new Error('Supabase is not configured yet.');
    const base={id:p.id||undefined,code:p.code||p.sku||'',barcode:p.barcode||null,name:p.name||'',description:p.description||'',badge_text:String(p.badgeText||'').trim().slice(0,50),highlights:cleanHighlights(p.highlights),category_id:p.categoryId||null,subcategory_id:p.subcategoryId||null,price:Number(p.price||0),mrp:Number(p.mrp||0),product_type:p.type||'Simple',option_title:p.optionTitle||'Size',images:Array.isArray(p.images)?p.images:[p.image].filter(Boolean),card_image_url:p.cardImage||null,active:p.active!==false,customer_visible:true,ask_for_price:!!p.askForPrice,stock:Number(p.stock||0)};
    const {data,error}=await sb.from('products').upsert(base).select().single();if(error)throw error;
    if(Array.isArray(p.variants)){const removed=await sb.from('product_variants').delete().eq('product_id',data.id);if(removed.error)throw removed.error;if(p.variants.length){const rows=p.variants.map((v,index)=>({product_id:data.id,color:v.color||'',size:v.size||'',stock:Number(v.stock||0),price:Number(v.price??p.price??0),mrp:v.mrp===null||v.mrp===undefined||v.mrp===''?null:Number(v.mrp),barcode:v.barcode||null,highlights:cleanHighlights(v.highlights),image_url:v.image||'',active:v.active!==false,sort_order:index}));const r=await sb.from('product_variants').insert(rows);if(r.error)throw r.error;}}
    await hydrate({force:true});return data;
  }
  async function deleteProduct(id){const sb=supa();const {error}=await sb.from('products').delete().eq('id',id);if(error)throw error;await hydrate({force:true});}
  window.OneLineBackend={uploadIdCardPhoto,customerIdCardPhotoUrls,publicRevision:()=>publicRevision,portalProducts:()=>portalProducts,configured,supa,ready,hydrate,patchCatalogue,requestOtp,retryOtp,verifyOtp,customerSession:session,setCustomerSession:setSession,clearCustomerSession:clearSession,customerEvent,customerEnquiry,customerTeamEnquiry,customerAccount,customerSync,customerAddress,customerAssignedCatalogue,customerLoginWithId,adminCreateCustomerLogin,adminListCustomerLogins,adminListCategoryAccess,adminSaveCategoryAccess,adminRevokeCustomerLogin,updateCustomerProfile,updateProfessionalPreferences,professionalOrdersPage,mutateCustomerCart,placeOrder,validateRedeem,staffSignIn,staffProfile,staffSignOut,adminCreateAccount,adminUpdateAccount,adminFeed,listProfiles,uploadImage,deleteImage,deleteImages,catalogueImageKeys,cleanupRemovedImages,upsertCategory,upsertProduct,deleteProduct,cleanPhone};
})();
