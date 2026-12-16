(function(){
  "use strict";
  const S=window.OneLineStore,B=window.OneLineBackend,I=window.OneLineStore.icon;
  let root=document.getElementById('admin-app');
  const requested=(document.body.dataset.portalRole||'admin').toLowerCase();
  const esc=S.esc,money=S.money;
  const state={profile:null,view:'customCatalog',loading:true,error:'',toast:'',menu:false,products:[],categories:[],subcategories:[],orders:[],orderItems:[],idCardOrders:[],idCardOrderItems:[],idCardOrdersLoaded:false,idCardOrdersLoading:false,idCardOrdersError:'',idCardOrderFilter:'All',idCardExportBusy:false,activity:[],customers:[],customerAddresses:[],customerDataLoaded:false,customerDataLoading:false,customerDataError:'',carts:[],profiles:[],customerLoginKeys:[],customerLoginLoading:false,categoryAccessGrants:{},categoryAccessLoaded:false,categoryAccessLoading:false,newCustomerLoginId:'',customCatalogCategories:[],customCatalogItems:[],customCatalogFabrics:[],customSportswearFabrics:[],customSportswearTypes:[],customPrintTypes:[],redeemCodes:[],enquiries:[],settings:S.getSettings?.()||{},customSchemaReady:true,sportswearSchemaReady:true,editor:null,editSections:{},editFields:{},categoryEditor:null,categoryType:'custom',customCategoryEditor:null,customItemEditor:null,query:'',orderQuery:'',orderFilter:'All',orderStatusFilter:'All',customerQuery:'',customerSearchOpen:false,enquiryQuery:'',catalogEnquiryQuery:'',customCatalogQuery:'',customCatalogSearchOpen:false,customCatalogCategoryOpen:'',adminCatalogueShown:{},productCategoryFilter:'',staffStockMode:'sold',detailOrderId:'',detailEnquiryId:''};
  const portalBusyEnabled=['admin','management','staff'].includes(requested);
  const portalBusy={pending:0,session:false,armUntil:0,hideTimer:null};
  function portalBusyElement(){
    let el=document.getElementById('portalActionLoader');
    if(!el){
      el=document.createElement('div');
      el.id='portalActionLoader';
      el.className='portal-action-loader';
      el.setAttribute('aria-hidden','true');
      el.innerHTML='<div class="one-line-loader" role="status" aria-label="Processing"><img src="one-line-logo.webp" alt=""></div>';
      document.body.appendChild(el);
    }
    return el;
  }
  function armPortalBusy(){if(portalBusyEnabled)portalBusy.armUntil=Date.now()+700;}
  function showPortalBusy(){
    if(!portalBusyEnabled)return;
    clearTimeout(portalBusy.hideTimer);
    const el=portalBusyElement();
    el.classList.add('active');
    el.setAttribute('aria-hidden','false');
    document.body.classList.add('portal-operation-busy');
  }
  function schedulePortalBusyHide(){
    if(!portalBusyEnabled)return;
    clearTimeout(portalBusy.hideTimer);
    portalBusy.hideTimer=setTimeout(()=>{
      if(portalBusy.pending>0)return;
      portalBusy.session=false;
      const el=document.getElementById('portalActionLoader');
      el?.classList.remove('active');
      el?.setAttribute('aria-hidden','true');
      document.body.classList.remove('portal-operation-busy');
    },260);
  }
  if(portalBusyEnabled&&typeof window.fetch==='function'&&!window.__oneLinePortalBusyFetch){
    window.__oneLinePortalBusyFetch=true;
    const nativeFetch=window.fetch.bind(window);
    window.fetch=async function(input,init){
      const method=String(init?.method||(typeof Request!=='undefined'&&input instanceof Request?input.method:'GET')||'GET').toUpperCase();
      const track=portalBusy.session||Date.now()<=portalBusy.armUntil; // No full-screen loader for background sync.
      if(!track)return nativeFetch(input,init);
      portalBusy.session=true;portalBusy.pending++;showPortalBusy();
      try{return await nativeFetch(input,init);}
      finally{portalBusy.pending=Math.max(0,portalBusy.pending-1);if(portalBusy.pending===0)schedulePortalBusyHide();}
    };
    document.addEventListener('submit',armPortalBusy,true);
    document.addEventListener('click',e=>{if(e.target.closest('button,[data-action],[data-edit-fabric],[data-stock]'))armPortalBusy();},true);
    document.addEventListener('change',e=>{if(e.target.matches('input[type="file"],select[data-order-status]'))armPortalBusy();},true);
  }
  const sb=()=>B?.supa?.();
  const img=(src,alt='')=>{
    const original=String(src||'assets/product-placeholder.svg'),proxy=S.cdnImageUrl?.(original)||original;
    // Only catalogue pictures use the persistent public-media path, never an order photo.
    const optimized=/^\/media\/(?:custom-catalog|catalog|categories|variants|products)\//.test(proxy)?proxy:original;
    return '<img src="'+esc(optimized)+'" data-origin-src="'+esc(optimized)+'" alt="'+esc(alt)+'" loading="'+(original==='one-line-logo.webp'?'eager':'lazy')+'" decoding="async" onerror="if(!this.dataset.originRetried&&this.dataset.originSrc!==this.getAttribute(\'src\')){this.dataset.originRetried=\'1\';this.src=this.dataset.originSrc;return;}this.onerror=null;this.src=\'assets/product-placeholder.svg\'">';
  };
  const adminLoader=(label='Loading')=>'<div class="admin-loading"><div class="one-line-loader" role="status" aria-label="'+esc(label)+'"><img src="one-line-logo.webp" alt=""></div></div>';
  function canonicalEnquiry(row){
    if(!row||typeof row!=='object')return null;
    const p=row.payload&&typeof row.payload==='object'?row.payload:{};
    const type=String(row.event_type||'').trim().toLowerCase();
    const team=type==='team_design_enquiry'||type==='team_enquiry'||(Array.isArray(p.roster)&&p.design);
    const catalogue=type==='custom_catalog_enquiry'||type==='custom_catalogue_enquiry'||type==='catalog_enquiry'||type==='catalogue_enquiry'||String(p.source||'').toLowerCase()==='customization_catalogue'||(!!p.itemId&&!!(p.itemTitle||p.categoryName));
    if(!team&&!catalogue)return null;
    return {...row,event_type:team?'team_design_enquiry':'custom_catalog_enquiry'};
  }
  function mergeEnquiries(...sets){
    const rows=new Map();
    for(const set of sets)for(const raw of (Array.isArray(set)?set:[])){
      const row=canonicalEnquiry(raw);if(!row)continue;
      const orderRef=String(row.payload?.orderId||row.payload?.order_id||row.order_id||'').trim();
      const key=orderRef?'order:'+orderRef:String(row.id||[row.event_type,row.created_at,JSON.stringify(row.payload||{})].join(':'));
      if(!rows.has(key))rows.set(key,row);
    }
    return [...rows.values()].sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||'')));
  }
  function isCatalogEnquiryOrder(order){
    if(!order)return false;
    if(order.metadata?.custom_catalog_enquiry===true||String(order.status||'').toLowerCase()==='enquiry')return true;
    return state.orderItems.some(line=>String(line.order_id)===String(order.id)&&String(line.item_type)==='custom_catalog_enquiry');
  }
  function orderBackedCatalogEnquiries(orders,items){
    const linesByOrder=new Map();
    for(const line of (items||[])){const key=String(line.order_id||'');if(!linesByOrder.has(key))linesByOrder.set(key,[]);linesByOrder.get(key).push(line);}
    return (orders||[]).filter(o=>o?.metadata?.custom_catalog_enquiry===true||(linesByOrder.get(String(o.id))||[]).some(l=>String(l.item_type)==='custom_catalog_enquiry')).map(o=>{
      const line=(linesByOrder.get(String(o.id))||[]).find(l=>String(l.item_type)==='custom_catalog_enquiry')||(linesByOrder.get(String(o.id))||[])[0]||{};
      const saved=(o.metadata?.enquiry_payload&&typeof o.metadata.enquiry_payload==='object')?o.metadata.enquiry_payload:((line.design_json&&typeof line.design_json==='object')?line.design_json:{});
      const payload={...saved,orderId:o.id,orderCode:o.order_code};
      return {id:'order-'+o.id,event_type:'custom_catalog_enquiry',customer_id:o.customer_id,payload,created_at:o.created_at,customers:{id:o.customer_id||'',name:o.customer_name||'',phone:o.phone||'',business_name:o.business||'',job_title:''}};
    });
  }
  async function directAdminEnquiries(client){
    try{
      const [activityQ,customersQ]=await Promise.all([
        client.from('customer_activity').select('*').order('created_at',{ascending:false}).limit(1000),
        client.from('customers').select('id,name,phone,business_name,job_title,created_at,last_seen_at').limit(2000)
      ]);
      if(activityQ.error)throw activityQ.error;
      if(customersQ.error)throw customersQ.error;
      const customerMap=new Map((customersQ.data||[]).map(c=>[String(c.id),c]));
      return (activityQ.data||[]).map(row=>({...row,customers:customerMap.get(String(row.customer_id||''))||null}));
    }catch(_){return[];}
  }
  const roles=['admin','management','staff'];
  const labels={admin:'Admin',management:'Management',staff:'Staff'};
  const roleLink=(role)=>'<a class="portal-role-choice '+(role===requested?'selected':'')+'" href="'+role+'.html" '+(role===requested?'aria-current="page"':'')+'><span class="portal-role-choice-icon">'+(role==='admin'?'A':role==='management'?'M':'S')+'</span><span>'+labels[role]+'</span></a>';
  const roleSwitcher=()=>'<div class="portal-role-switcher"><small>SELECT PORTAL</small><div class="portal-role-choices">'+roles.map(roleLink).join('')+'</div></div>';
  function notify(msg){state.toast=msg;renderToast();clearTimeout(notify.t);notify.t=setTimeout(()=>{state.toast='';renderToast();},2400);}
  // Portal navigation keeps a short history of visible screens, not form edits.
  // This prevents the phone's Back button from leaving the Admin/Management/Staff PWA.
  const portalNav={ready:false,restoring:false,position:0,lastKey:'',screens:new Map()};
  function portalScreen(){
    return {view:state.view,category:state.customCatalogCategoryOpen||'',categorySettings:state.customCatalogCategorySettings||'',
      customEditor:state.customItemEditor||null,productEditor:state.editor||null,
      categoryEditor:state.categoryEditor||'',customCategoryEditor:state.customCategoryEditor||'',
      order:state.detailOrderId||'',enquiry:state.detailEnquiryId||''};
  }
  function portalScreenKey(s){
    return [s.view,s.category,s.categorySettings,s.customEditor?('item:'+String(s.customEditor.id||'new')):'',
      s.productEditor?('product:'+String(s.productEditor.id||'new')):'',s.categoryEditor,s.customCategoryEditor,s.order,s.enquiry].join('|');
  }
  function applyPortalScreen(s){
    if(!s)return;
    state.view=allowed(s.view)?s.view:(requested==='staff'?'stock':'customCatalog');
    state.customCatalogCategoryOpen=s.category;
    state.customCatalogCategorySettings=s.categorySettings;
    state.customItemEditor=s.customEditor;
    state.editor=s.productEditor;
    state.categoryEditor=s.categoryEditor;
    state.customCategoryEditor=s.customCategoryEditor;
    state.detailOrderId=s.order;state.detailEnquiryId=s.enquiry;
    state.menu=false;state.editFields={};
  }
  function rememberPortalScreen(){
    if(portalNav.restoring||!state.profile||!roleOkay()||state.loading)return;
    const screen=portalScreen(),key=portalScreenKey(screen);
    if(!portalNav.ready){
      portalNav.ready=true;portalNav.position=1;portalNav.lastKey=key;
      portalNav.screens.set(0,{...screen,category:'',categorySettings:'',customEditor:null,productEditor:null,categoryEditor:'',customCategoryEditor:'',order:'',enquiry:''});
      portalNav.screens.set(1,screen);
      try{
        history.replaceState({...history.state,oneLinePortal:true,portalRole:requested,portalPosition:0},'',location.href);
        history.pushState({oneLinePortal:true,portalRole:requested,portalPosition:1},'',location.href);
      }catch(_){}
      return;
    }
    if(key===portalNav.lastKey){portalNav.screens.set(portalNav.position,screen);return;}
    portalNav.position++;
    portalNav.lastKey=key;
    portalNav.screens.set(portalNav.position,screen);
    // Keep only recent screen objects; no images or server data are duplicated.
    if(portalNav.screens.size>45){for(const id of portalNav.screens.keys()){if(id>0&&id<portalNav.position-35)portalNav.screens.delete(id);}}
    try{history.pushState({oneLinePortal:true,portalRole:requested,portalPosition:portalNav.position},'',location.href);}catch(_){}
  }
  function backInsidePortal(fallback){
    if(portalNav.ready&&portalNav.position>1){history.back();return;}
    fallback();
  }
  window.addEventListener('popstate',event=>{
    if(!portalNav.ready||!state.profile||!roleOkay())return;
    const entry=event.state;
    if(entry?.oneLinePortal&&entry.portalRole===requested&&Number.isInteger(entry.portalPosition)){
      const position=entry.portalPosition;
      const next=portalNav.screens.get(position)||portalNav.screens.get(0);
      portalNav.restoring=true;applyPortalScreen(next);
      if(position===0){
        // Re-arm a portal home entry, so another Back doesn't exit the PWA.
        portalNav.position=1;
        portalNav.lastKey=portalScreenKey(portalScreen());
        portalNav.screens.set(1,portalScreen());
        try{history.pushState({oneLinePortal:true,portalRole:requested,portalPosition:1},'',location.href);}catch(_){}
      }else{
        portalNav.position=position;
        portalNav.lastKey=portalScreenKey(portalScreen());
      }
      render();portalNav.restoring=false;if(state.view==='idCardOrders'&&!state.idCardOrdersLoaded)void loadIdCardOrders();
      window.scrollTo(0,0);
    }
  });
  const idCardPhotoRequest=requested==='admin'?new URLSearchParams(location.hash.slice(1)):null;
  const isIdCardPhotoPage=!!idCardPhotoRequest?.has('idCardPhoto');
  let photoPageAttempted=false,photoPageBusy=false,photoPageMessage='';
  function renderIdCardPhotoPage(){
    root.innerHTML='<main class="portal-gate"><section class="portal-gate-card"><img src="one-line-logo.webp" alt="One-Line"><h1>Download ID card photo</h1><p aria-live="polite" id="idCardPhotoMessage">'+esc(photoPageMessage||'Preparing private photo…')+'</p><button class="primary-btn" type="button" id="idCardPhotoRetry" '+(photoPageBusy?'disabled':'')+'>Download photo</button><a class="portal-back" href="/admin.html">Open admin portal</a></section></main>';
    root.querySelector('#idCardPhotoRetry')?.addEventListener('click',()=>void downloadLinkedIdCardPhoto());
    if(!photoPageAttempted){photoPageAttempted=true;void downloadLinkedIdCardPhoto();}
  }
  async function downloadLinkedIdCardPhoto(){
    if(photoPageBusy||requested!=='admin'||state.profile?.role!=='admin')return;
    const owner=state.profile;photoPageBusy=true;photoPageMessage='Preparing private photo…';renderIdCardPhotoPage();
    try{
      const id=idCardPhotoRequest.get('idCardPhoto'),rowRaw=idCardPhotoRequest.get('row'),fieldRaw=idCardPhotoRequest.get('field');
      if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id||'')||!/^\d+$/.test(rowRaw||'')||!/^\d+$/.test(fieldRaw||''))throw new Error('Invalid ID card photo link.');
      const result=await sb().from('order_items').select('id,design_json').eq('id',id).maybeSingle();
      if(result.error)throw result.error;
      const d=result.data?.design_json,rowIndex=Number(rowRaw),fieldIndex=Number(fieldRaw),fields=d?.idCardFields||[],rows=d?.idCardEntries||[],field=fields[fieldIndex],src=rows[rowIndex]?.[field?.id];
      if(d?.kind!=='id_card_order'||field?.type!=='image'||!(S.idCardPhotoRef(src)||S.idCardPhoto(src)))throw new Error('Photo not found or order no longer available.');
      const blob=await sourceBlob(src),name=S.idCardPhotoFileNames(fields,rows)[rowIndex]?.[field.id];
      if(state.profile!==owner||state.profile?.role!=='admin')throw new Error('Admin session changed. Sign in again.');
      downloadBlob(blob,name+'.'+idCardImageExtension(blob));photoPageMessage='Photo ready: '+name+'.'+idCardImageExtension(blob)+'. If it did not download, tap Download photo.';
    }catch(err){photoPageMessage=err.message||'Could not download photo. Please try again.';}
    finally{photoPageBusy=false;if(state.profile===owner)renderIdCardPhotoPage();}
  }
  function render(){
    if(!B?.configured?.()){root.innerHTML=setupScreen();return;}
    if(state.loading&&!state.profile){root.innerHTML=adminLoader('Loading portal');return;}
    if(!state.profile){root.innerHTML=loginScreen();bind();return;}
    if(!roleOkay()){root.innerHTML=wrongPortal();bind();return;}
    if(state.loading){root.innerHTML=adminLoader('Loading live data');return;}
    if(isIdCardPhotoPage){renderIdCardPhotoPage();return;}
    root.innerHTML=shell();bind();renderToast();rememberPortalScreen();
  }
  // Search results update without replacing the focused input. Replacing root.innerHTML
  // on every keystroke dismisses the mobile soft keyboard, even when focus is
  // restored on the following animation frame.
  function refreshSearchResults(searchId){
    if(!root.querySelector('#'+searchId))return;
    const nextRoot=document.createElement('div');
    nextRoot.innerHTML=shell();
    // Attach the existing actions to new result elements, not the live input.
    // Their handlers still use the active portal root when clicked.
    const currentRoot=root;
    try{root=nextRoot;bind();}finally{root=currentRoot;}
    const replace=selector=>{
      const previous=currentRoot.querySelector(selector),next=nextRoot.querySelector(selector);
      if(previous&&next)previous.replaceWith(next);
      else if(previous&&!next)previous.remove();
      return next;
    };
    if(searchId==='productSearch'){
      replace('.admin-product-list');
      const previous=currentRoot.querySelector('.ready-list-controls > span');
      const next=nextRoot.querySelector('.ready-list-controls > span');
      if(previous&&next)previous.textContent=next.textContent;
    }else if(searchId==='customCatalogSearch'){
      replace('.custom-catalog-category-items-view');
      replace('.custom-catalog-category-only-grid');
    }else if(searchId==='customerSearch'){
      replace('.customer-admin-list');
      const previous=currentRoot.querySelector('.list-controls > span');
      const next=nextRoot.querySelector('.list-controls > span');
      if(previous&&next)previous.textContent=next.textContent;
    }else if(searchId==='orderSearch'){
      replace('.portal-summary-list');
      replace('.order-result-count');
    }else if(searchId==='enquirySearch'){
      replace('.portal-summary-list');
      const previous=currentRoot.querySelector('.list-controls > span');
      const next=nextRoot.querySelector('.list-controls > span');
      if(previous&&next)previous.textContent=next.textContent;
    }else if(searchId==='stockSearch'){
      const liveArea=currentRoot.querySelector('.staff-stock-search');
      const nextArea=nextRoot.querySelector('.staff-stock-search');
      if(liveArea&&nextArea){
        const oldBadge=liveArea.querySelector('.staff-stock-results');
        const newBadge=nextArea.querySelector('.staff-stock-results');
        if(oldBadge)oldBadge.remove();
        if(newBadge)liveArea.append(newBadge);
        // Only replace the results and hint below the search row, never its input.
        for(const selector of ['.staff-stock-list','.staff-search-hint']){
          const oldNode=currentRoot.querySelector(selector);
          if(oldNode)oldNode.remove();
        }
        const nextResults=nextRoot.querySelector('.staff-stock-list, .staff-search-hint');
        if(nextResults)liveArea.insertAdjacentElement('afterend',nextResults);
      }else{
        replace('.stock-table');
      }
    }
  }
  function allowed(v){
    const r=requested;
    if(r==='staff')return ['stock','settings'].includes(v);
    if(r==='management')return ['products','categories','customCatalog','readyMade','customOptions','settings'].includes(v);
    return ['products','categories','customCatalog','readyMade','customOptions','customisable','catalogEnquiries','orders','idCardOrders','accounts','settings'].includes(v);
  }
  function canEditCatalog(){return requested==='admin'||requested==='management';}
  function canDeleteProduct(){return requested==='admin';}
  function canOrderStatus(){return requested==='admin';}
  function canManageStructure(){return requested==='admin'||requested==='management';}
  function canDeleteStructure(){return requested==='admin';}
  function nav(v,label){return allowed(v)?'<button data-view="'+v+'" class="'+(state.view===v?'active':'')+'">'+label+'</button>':'';}
  function roleOkay(){return state.profile&&(state.profile.role===requested||state.profile.role==='admin');}
  function setupScreen(){return '<main class="portal-gate"><section class="portal-gate-card setup"><img src="one-line-logo.webp" alt="One-Line"><span class="portal-kicker">PRODUCTION SETUP</span><h1>Connect the client Supabase project</h1><p>This build intentionally contains no demo catalogue or secret credentials.</p><div class="setup-list"><b>1. Run <code>supabase/schema.sql</code> in the client Supabase SQL editor.</b><b>2. Supabase URL, publishable key and MSG91 Widget client values are already configured in <code>js/config.js</code>.</b><b>3. Deploy the Edge Functions in <code>supabase/functions</code>.</b><b>4. Add the account-level MSG91_AUTH_KEY as an Edge Function secret.</b><b>5. Create the first admin Auth user and matching profile row using <code>supabase/SETUP.md</code>.</b></div><a class="primary-btn" href="index.html">Open customer site</a></section></main>';}
  function loginScreen(){return '<main class="portal-gate"><section class="portal-gate-card"><img src="one-line-logo.webp" alt="One-Line"><span class="portal-kicker">'+esc(labels[requested]||'Portal').toUpperCase()+'</span><h1>Portal login</h1><p>Use the username and password created by an administrator.</p>'+roleSwitcher()+'<form id="portalLogin"><label>Username<input name="username" autocomplete="username" required></label><label>Password<input type="password" name="password" autocomplete="current-password" required></label>'+(state.error?'<p class="portal-error">'+esc(state.error)+'</p>':'')+'<button class="primary-btn" type="submit">Sign in</button></form><a class="portal-back" href="index.html">← Back to store</a></section></main>';}
  function wrongPortal(){return '<main class="portal-gate"><section class="portal-gate-card portal-wrong-role"><img src="one-line-logo.webp" alt="One-Line"><span class="portal-kicker">SWITCH ACCOUNT</span><h1>Signed in as '+esc(labels[state.profile.role]||state.profile.role)+'</h1><p>Choose the matching portal below, or sign out to log in with a different account.</p>'+roleSwitcher()+'<button class="portal-signout-choice" type="button" data-action="logout">Sign out &amp; switch account</button><a class="portal-back" href="index.html">Back to customer site</a></section></main>';}
  function shell(){
    if(!allowed(state.view))state.view=requested==='staff'?'stock':'products';
    const profileIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm7 8a7 7 0 0 0-14 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
    const roleNav=requested==='admin'
      ?nav('customCatalog','Custom Catalogue')+nav('readyMade','Ready Made')+nav('customOptions','Custom Options')+nav('categories','Categories')+nav('orders','Orders')+nav('idCardOrders','ID Card Orders')+nav('customers','Users')+nav('accounts','Accounts')+nav('settings','Settings')
      :requested==='management'
        ?nav('customCatalog','Custom Catalogue')+nav('readyMade','Ready Made')+nav('customOptions','Custom Options')+nav('categories','Categories')+nav('settings','Settings')
        :nav('stock','Stock')+nav('settings','Account');
    const readyCount=state.products.length;
    const summary=requested==='admin'
      ?state.customCatalogItems.length+' Custom'
      :requested==='management'
        ?state.customCatalogItems.length+' Custom'
        :requested==='staff'?'Search inventory and add quantities safely':'';
    return '<div class="admin-shell portal-'+requested+'"><header class="admin-head"><a class="admin-logo" href="index.html">'+img('one-line-logo.webp','One-Line')+'<span><b>ONE-LINE</b><small>'+esc(labels[requested])+'</small></span></a><button class="menu-toggle" data-action="menu" aria-label="Open menu">☰</button><nav class="admin-menu '+(state.menu?'open':'')+'">'+roleNav+'</nav><button class="portal-profile-button" data-view="settings" aria-label="Open portal settings">'+profileIcon+'</button></header><main class="admin-main">'+(state.error?'<div class="portal-error portal-data-error" role="alert">'+esc(state.error)+' <button data-action="refresh-data">Retry</button></div>':'')+view()+'</main><div class="portal-credit">Developed by <a href="https://quartzwebsolutions.com" target="_blank" rel="noopener noreferrer">Quartz Web Solutions</a></div><div class="toast" id="adminToast"></div></div>';
  }
  function view(){if(state.view==='products')return customCatalogView();if(state.view==='stock')return stockView();return({dashboard:dashboardView,products:productsView,categories:categoriesView,customCatalog:customCatalogView,readyMade:readyMadeView,customOptions:customOptionsView,customisable:customisableView,catalogEnquiries:catalogEnquiriesView,stock:stockView,orders:ordersView,idCardOrders:idCardOrdersView,customers:customersView,carts:cartsView,activity:activityView,accounts:accountsView,settings:settingsView})[state.view]?.()||((requested==='admin'||requested==='management')?customCatalogView():customCatalogView());}
  function dashboardView(){
    const today=new Date().toDateString(),todayOrders=state.orders.filter(o=>!isCatalogEnquiryOrder(o)&&new Date(o.created_at).toDateString()===today),low=stockRows().filter(x=>x.stock<=5),activeCarts=state.carts.filter(c=>Number(c.piece_count||0)>0),recentCustomers=state.customers.filter(c=>Date.now()-new Date(c.last_seen_at||c.created_at).getTime()<86400000).length;
    return '<section class="portal-overview"><div class="panel-head"><div><p class="tag">LIVE OVERVIEW</p><h1>'+esc(labels[requested])+'</h1><p>Catalogue, customers, live carts, stock and orders in one place.</p></div><button class="ghost-btn" data-action="refresh-data">Refresh</button></div><div class="metric-grid admin-metric-grid"><article><span>Ready Made</span><b>'+state.products.length+'</b><small>Stock catalogue items</small></article><article><span>Orders today</span><b>'+todayOrders.length+'</b><small>'+money(todayOrders.reduce((n,o)=>n+Number(o.total||0),0))+'</small></article><article><span>Customers</span><b>'+state.customers.length+'</b><small>'+recentCustomers+' active in 24h</small></article><article><span>Live carts</span><b>'+activeCarts.length+'</b><small>'+activeCarts.reduce((n,c)=>n+Number(c.piece_count||0),0)+' pieces selected</small></article><article><span>Low stock</span><b>'+low.length+'</b><small>Options with 5 or fewer</small></article><article><span>Enquiries</span><b>'+state.enquiries.length+'</b><small>Customization catalogue requests</small></article></div><div class="admin-quick-actions">'+(canEditCatalog()?'<button data-action="new-product">+ Ready Made</button><button data-action="new-custom-item" '+(!state.customCatalogCategories.length?'disabled':'')+'>+ Customize item</button>':'')+'<button data-view="orders">Orders</button>'+(requested==='admin'?'<button data-view="catalogEnquiries">View enquiries</button><button data-view="customisable">Customisable</button><button data-view="customCatalog">Custom catalogue</button>':'')+''+((requested==='admin'||requested==='management')?'<button data-view="carts">View live carts</button><button data-view="customers">Customers</button>':'')+'</div>'+(low.length?'<div class="clean-card"><div class="panel-head"><div><p class="tag">ATTENTION</p><h2>Low stock</h2></div><button data-view="stock">Open stock desk</button></div><div class="compact-table">'+low.slice(0,8).map(r=>'<div><b>'+esc(r.name)+'</b><span>'+esc(r.option)+'</span><strong>'+r.stock+'</strong></div>').join('')+'</div></div>':'')+'</section>';
  }
  // Search all text fields of an item, including nested variant details and highlights.
  // Exclude image/data URLs so catalogue searches remain responsive.
  function itemSearchText(...sources){
    const tokens=[],seen=new WeakSet();
    const collect=(value,depth=0)=>{
      if(value===null||value===undefined||depth>12)return;
      if(typeof value==='string'){
        if(value.length<=10000&&!/^(?:data:|blob:|https?:\/\/)/i.test(value))tokens.push(value);
        return;
      }
      if(typeof value==='number') {tokens.push(String(value));return;}
      if(typeof value!=='object'||seen.has(value))return;
      seen.add(value);
      if(Array.isArray(value)){value.forEach(v=>collect(v,depth+1));return;}
      for(const [key,entry] of Object.entries(value)){
        if(/image|photo|thumbnail|asset|base64|url|composite|preview|src/i.test(key))continue;
        collect(entry,depth+1);
      }
    };
    sources.forEach(v=>collect(v));
    return tokens.join(' ').toLowerCase();
  }
  function itemSearchMatches(text,query){return query.split(/\s+/).filter(Boolean).every(term=>text.includes(term));}
  function productSearchList(){
    const q=state.query.trim().toLowerCase(),cat=state.productCategoryFilter;
    return [...state.products].sort((a,b)=>(Date.parse(b.createdAt||b.created_at||'')||0)-(Date.parse(a.createdAt||a.created_at||'')||0)).filter(p=>{
      if(cat&&p.categoryId!==cat)return false;
      return !q||itemSearchMatches(itemSearchText(p),q);
    });
  }
  function productsView(){
    if(state.editor)return productEditorView();const list=productSearchList();
    return '<section class="clean-card simple-workspace"><div class="panel-head"><div><p class="tag">READY MADE</p><h1>Ready Made products</h1><p>Stock products with exact variants. Custom Catalogue items are managed separately.</p></div>'+(canEditCatalog()?'<button class="submit-small" data-action="new-product">+ Add Ready Made</button>':'')+'</div><div class="list-controls ready-list-controls"><select id="productCategoryFilter"><option value="">All categories</option>'+state.categories.map(c=>'<option value="'+c.id+'" '+(state.productCategoryFilter===c.id?'selected':'')+'>'+esc(c.name)+'</option>').join('')+'</select><input id="productSearch" type="search" value="'+esc(state.query)+'" placeholder="Search name, item code, barcode, colour or size"><span>'+list.length+' item'+(list.length===1?'':'s')+'</span></div><div class="admin-product-list">'+(list.length?list.map(p=>'<article class="admin-product"><div class="admin-list-image image-loading-shell">'+img(p.image||p.images?.[0],p.name)+'</div><div class="admin-product-copy"><span class="audience-pill">READY MADE</span><b>'+esc(p.name||'Unnamed item')+'</b><small>'+esc(p.category||'')+(p.subcategory?' · '+esc(p.subcategory):'')+' · '+(p.variants?.length||0)+' option'+((p.variants?.length||0)===1?'':'s')+'</small></div><div class="admin-product-meta"><b>'+esc(p.code||'------')+'</b><small>'+esc(p.barcode||'No barcode')+'</small></div><div class="admin-product-price"><b>'+money(p.price||0)+'</b><small>'+productStockSummary(p).count+' total stock</small></div><div class="row-actions">'+(canEditCatalog()?'<button data-action="edit-product" data-id="'+esc(p.id)+'">'+I('edit')+' Edit</button>':'')+'</div></article>').join(''):'<div class="empty-admin">No Ready Made products yet.</div>')+'</div></section>';
  }
  function blankProduct(){return{id:'',name:'',description:'',badgeText:'',code:'',barcode:'',categoryId:state.categories[0]?.id||'',subcategoryId:'',audience:'retail',price:0,mrp:0,type:'Colour + Option',optionTitle:'Size',stock:0,images:[],variants:[{color:'',size:'',stock:0,price:0,mrp:null,barcode:'',image:'',active:true}],active:true};}
  function beginProduct(p){const row=p?structured(p):blankProduct();state.editor=row;state.editSections={};state.view='products';render();}
  function structured(v){return typeof structuredClone==='function'?structuredClone(v):JSON.parse(JSON.stringify(v));}
  // All fields stay directly editable. One Save for the complete product form.
  function sectionBox(key,title,desc,body){
    return '<section class="portal-edit-section"><header><div><b>'+title+'</b><small>'+desc+'</small></div></header><fieldset>'+body+'</fieldset></section>';
  }
  // v205: Product and Custom Catalogue image order follows existing array order.
  function moveImageInList(list,index,direction){
    const next=index+(direction==='up'?-1:1);
    if(!Array.isArray(list)||!Number.isInteger(index)||index<0||next<0||next>=list.length)return false;
    [list[index],list[next]]=[list[next],list[index]];
    return true;
  }
  function imageMoveControls(kind,index,total,variantId=''){
    return '<div class="admin-image-move-controls"><span class="admin-image-position">'+(index+1)+' / '+total+'</span>'+
      '<button type="button" data-image-reorder="'+kind+'" data-image-index="'+index+'" data-direction="up" data-variant-id="'+esc(variantId)+'" aria-label="Move image '+(index+1)+' earlier" title="Move up" '+(index===0?'disabled':'')+'>↑</button>'+
      '<button type="button" data-image-reorder="'+kind+'" data-image-index="'+index+'" data-direction="down" data-variant-id="'+esc(variantId)+'" aria-label="Move image '+(index+1)+' later" title="Move down" '+(index===total-1?'disabled':'')+'>↓</button></div>';
  }
  // v216: reorder sizes without changing their stock/rates or deleting any size.
  function sizeReorderButtons(kind,index,total,id=''){
    const data=kind==='uniform'?' data-uniform-id="'+esc(id)+'"':'';
    return '<button type="button" class="size-order-arrow" data-size-reorder="'+kind+'" data-index="'+index+'" data-direction="up"'+data+' aria-label="Move size '+(index+1)+' up" title="Move size up" '+(index===0?'disabled':'')+'>↑</button>'+ 
      '<button type="button" class="size-order-arrow" data-size-reorder="'+kind+'" data-index="'+index+'" data-direction="down"'+data+' aria-label="Move size '+(index+1)+' down" title="Move size down" '+(index===total-1?'disabled':'')+'>↓</button>';
  }
  function productStockSummary(p){
    const rows=Array.isArray(p?.variants)?p.variants:[];
    const usingVariants=p?.type!=='Simple'&&rows.length>0;
    const count=usingVariants?rows.reduce((n,v)=>n+Math.max(0,Number(v.stock)||0),0):Math.max(0,Number(p?.stock)||0);
    return {count:Math.floor(count),label:usingVariants?'Total variant stock':'Total stock'};
  }
  function catalogueStockSummary(item){
    if(isIdCardItem(item))return null;
    if(!item)return null;
    if(usesVariantEditor(item)){const variants=uniformAllVariants(uniformConfig(item));const sizes=variants.flatMap(v=>v.sizes||[]).filter(r=>String(r.size||'').trim());return {count:sizes.reduce((n,r)=>n+(r.unlimited?0:Math.max(0,Math.floor(Number(r.stock)||0))),0),unlimited:sizes.filter(r=>r.unlimited).length,label:'Total variant stock'};}
    if(isPrintableCategory(item.category_id)){const rows=sportswearItemSizes(item).filter(r=>r.size);return {count:rows.reduce((n,r)=>n+(r.unlimited?0:Math.max(0,Math.floor(Number(r.stock)||0))),0),unlimited:rows.filter(r=>r.unlimited).length,label:'Total size stock'};}
    return null; // Fabrics and jerseys do not have stock records: do not display a misleading zero.
  }
  function stockBadge(summary){return summary?'<span class="admin-total-stock" aria-label="'+esc(summary.label)+'"><strong>'+esc(summary.label)+': '+(summary.unlimited&&!summary.count?'Unlimited':summary.count)+'</strong>'+(summary.unlimited&&summary.count?' <span>+ '+summary.unlimited+' unlimited</span>':'')+'</span>':'';}
  function editorCornerImage(item,custom=false){
    const cfg=custom&&usesVariantEditor(item)?uniformConfig(item):null;
    const firstVariant=cfg?uniformAllVariants(cfg).flatMap(v=>v.images||[])[0]:null;
    const src=(custom?item.card_image_url:item.cardImage)||item.images?.[0]||firstVariant||(!custom?item.variants?.find(v=>v.image)?.image:'')||'';
    // Show only a real item image; desktop CSS hides this completely on touch-size layouts.
    return src?'<aside class="editor-corner-photo" aria-label="Item being edited">'+img(src,'Current item image')+'</aside>':'';
  }
  function tidyHighlights(value){return (Array.isArray(value)?value:[]).slice(0,30).map(h=>({name:String(h?.name||'').trim().slice(0,80),value:String(h?.value||'').trim().slice(0,160)}));}
  // Move a saved Name/Value pair together; order is persisted by the existing Save action.
  function reorderHighlights(rows,index,direction){
    const next=direction==='up'?index-1:index+1;
    if(!Array.isArray(rows)||index<0||index>=rows.length||next<0||next>=rows.length)return false;
    [rows[index],rows[next]]=[rows[next],rows[index]];
    return true;
  }
  function highlightArrows(kind,index,total,attrs=''){
    return '<span class="highlight-order-controls">'+
      '<button type="button" data-'+kind+'-move="'+index+'" data-direction="up"'+attrs+' aria-label="Move highlight up" title="Move up" '+(index===0?'disabled':'')+'>↑</button>'+
      '<button type="button" data-'+kind+'-move="'+index+'" data-direction="down"'+attrs+' aria-label="Move highlight down" title="Move down" '+(index===total-1?'disabled':'')+'>↓</button></span>';
  }
  function highlightEditorRows(rows,prefix,variantIndex=''){
    const attrs=variantIndex===''?'':' data-highlight-variant="'+esc(variantIndex)+'"';
    return rows.map((h,n)=>'<div class="ready-stock-highlight-admin-row" data-'+prefix+'-row="'+n+'"'+attrs+'><label>Name<input type="text" data-'+prefix+'-name maxlength="80" value="'+esc(h.name)+'"></label><label>Value<input type="text" data-'+prefix+'-value maxlength="160" value="'+esc(h.value)+'"></label>'+highlightArrows(prefix,n,rows.length,attrs)+'<button type="button" data-'+prefix+'-remove="'+n+'"'+attrs+' aria-label="Remove highlight">×</button></div>').join('');
  }
  function highlightRowsFromDom(host,prefix){return [...(host?.querySelectorAll('[data-'+prefix+'-row]')||[])].slice(0,30).map(el=>({name:String(el.querySelector('[data-'+prefix+'-name]')?.value||'').trim().slice(0,80),value:String(el.querySelector('[data-'+prefix+'-value]')?.value||'').trim().slice(0,160)}));}
  function readyMadeHighlightsHtml(rows,variantIndex=''){
    const variant=variantIndex!=='';const prefix=variant?'rm-variant-highlight':'rm-item-highlight';
    return '<section class="ready-stock-highlights-admin all-item-highlights-admin"><div class="kids-uniform-section-title"><b>Details</b></div><div class="ready-stock-highlights-admin-list" data-'+prefix+'-list'+(variant?'="'+variantIndex+'"':'')+'>'+highlightEditorRows(tidyHighlights(rows),prefix,variantIndex)+'</div><button type="button" class="kids-uniform-add-size" data-'+prefix+'-add'+(variant?'="'+variantIndex+'"':'')+'>+ Add highlight</button></section>';
  }
  function uniformVariantHighlightsHtml(v){const prefix='uniform-highlight',rows=tidyHighlights(v.highlights);return '<div class="uniform-variant-highlights all-item-highlights-admin"><div class="kids-uniform-section-title"><b>Variant details</b></div><div class="ready-stock-highlights-admin-list" data-uniform-highlight-list="'+esc(v.id)+'">'+rows.map((h,n)=>'<div class="ready-stock-highlight-admin-row" data-uniform-highlight-row="'+n+'"><label>Name<input type="text" data-uniform-highlight-name maxlength="80" value="'+esc(h.name)+'"></label><label>Value<input type="text" data-uniform-highlight-value maxlength="160" value="'+esc(h.value)+'"></label>'+highlightArrows('uniform-highlight',n,rows.length,' data-uniform-id="'+esc(v.id)+'"')+'<button type="button" data-uniform-highlight-remove="'+n+'" data-uniform-id="'+esc(v.id)+'" aria-label="Remove highlight">×</button></div>').join('')+'</div><button type="button" class="kids-uniform-add-size" data-uniform-highlight-add="'+esc(v.id)+'">+ Add highlight</button></div>';}
  function variantRowsHtml(p,variants){
    if(p.type==='Simple')return '<div class="variant-empty-note"><b>Simple product</b><span>Stock uses the Simple stock field above. Change Product type to add exact options.</span></div>';
    return '<div class="variant-quick-builder"><div class="variant-quick-copy"><b>Quick add options</b><small>Wellone-style builder: add many exact options at once, then fine-tune rate, quantity, visibility and image below.</small></div><div class="variant-quick-grid">'+(p.type==='Colour + Option'?'<label>Colour<input id="variantQuickColor" placeholder="Black / Blue"></label>':'')+'<label>'+esc(p.optionTitle||'Option')+' values<input id="variantQuickValues" placeholder="S, M, L, XL"></label><label>Qty each<input id="variantQuickQty" type="number" min="0" value="0"></label><label>Rate each<input id="variantQuickPrice" type="number" min="0" step="0.01" value="'+Number(p.price||0)+'"></label><button type="button" data-action="quick-add-variants">Add options</button></div></div><div class="variant-admin-list enhanced">'+(variants.length?variants.map((v,i)=>'<article class="enhanced-variant-row"><div class="enhanced-variant-title"><b>'+esc([v.color,v.size].filter(Boolean).join(' · ')||('Option '+(i+1)))+'</b><div class="admin-option-move">'+sizeReorderButtons('product',i,variants.length)+'<button type="button" data-remove-variant="'+i+'">Remove</button></div></div><div class="enhanced-variant-fields">'+(p.type==='Colour + Option'?'<label>Colour<input data-v="color" data-i="'+i+'" value="'+esc(v.color||'')+'" placeholder="Black"></label>':'<input type="hidden" data-v="color" data-i="'+i+'" value="">')+'<label>'+esc(p.optionTitle||'Option')+'<input data-v="size" data-i="'+i+'" value="'+esc(v.size||'')+'" placeholder="M / 500ml"></label><label>Quantity<input data-v="stock" data-i="'+i+'" type="number" min="0" value="'+Number(v.stock||0)+'"></label><label>MRP (optional)<input data-v="mrp" data-i="'+i+'" type="number" min="0" step="0.01" value="'+esc(v.mrp??'')+'" placeholder="Optional"></label><label>Final rate<input data-v="price" data-i="'+i+'" type="number" min="0" step="0.01" value="'+Number(v.price??p.price??0)+'"></label><label>Barcode<input data-v="barcode" data-i="'+i+'" value="'+esc(v.barcode||'')+'" placeholder="Optional"></label></div><div class="variant-image-visibility"><label class="variant-active-toggle"><input type="checkbox" data-v-active="'+i+'" '+(v.active!==false?'checked':'')+'><span><b>Available</b><small>Turn off to hide this exact option.</small></span></label><div class="variant-image-picker">'+(v.image?img(v.image,[v.color,v.size].filter(Boolean).join(' ')):'<div class="variant-image-placeholder">No separate image</div>')+'<label><span>'+(v.image?'Replace image':'Add option image')+'</span><input type="file" accept="image/*" data-variant-image-upload="'+i+'"></label>'+(v.image?'<button type="button" data-clear-variant-image="'+i+'">Use main image</button>':'')+'</div>'+readyMadeHighlightsHtml(v.highlights,i)+'</div></article>').join(''):'<div class="variant-empty-note"><b>No exact options yet</b><span>Use Quick add or Add one option.</span></div>')+'</div><button class="add-single-variant" type="button" data-action="add-variant">+ Add one option</button>';
  }
  function productEditorView(){
    const p=state.editor,subs=state.subcategories.filter(s=>!p.categoryId||s.category_id===p.categoryId),variants=p.variants||[];
    const basic='<div class="editor-grid"><label>Product name<input data-p="name" value="'+esc(p.name||'')+'" required></label><label>Image badge (optional)<input data-p="badgeText" maxlength="50" placeholder="e.g. New Arrival, Offer" value="'+esc(p.badgeText||'')+'"></label><label>Item code<input data-p="code" value="'+esc(p.code||'')+'" maxlength="40" placeholder="Auto ID: ONE-00101, ONE-00102…"></label><label>Barcode<input data-p="barcode" value="'+esc(p.barcode||'')+'" placeholder="If entered, barcode becomes item code"></label><label>Category<select data-p="categoryId"><option value="">Select category</option>'+state.categories.map(c=>'<option value="'+c.id+'" '+(p.categoryId===c.id?'selected':'')+'>'+esc(c.name)+'</option>').join('')+'</select></label><label>Subcategory<select data-p="subcategoryId"><option value="">No subcategory</option>'+subs.map(s=>'<option value="'+s.id+'" '+(p.subcategoryId===s.id?'selected':'')+'>'+esc(s.name)+'</option>').join('')+'</select></label></div>';
    const media='<div class="retail-card-cover-editor"><label>Card image (3:4)<input id="productCardImage" type="file" accept="image/*"></label>'+(p.cardImage?'<img src="'+esc(S.cdnImageUrl(p.cardImage))+'" alt="Card image"><button type="button" data-remove-product-cover>Remove</button>':'<small>No separate card cover</small>')+'</div><div class="upload-zone"><input id="productImages" type="file" accept="image/*" multiple><div><b>Upload product images</b><small>Multiple images supported. Exact options can also have their own image.</small></div></div><div class="image-preview-grid">'+(p.images||[]).map((src,i)=>'<div class="image-chip reorderable-image-chip">'+img(src,p.name)+imageMoveControls('product',i,(p.images||[]).length)+'<button type="button" data-remove-product-image="'+i+'" aria-label="Remove image">×</button></div>').join('')+'</div>';
    const pricing='<div class="editor-grid"><label>Base price<input data-p="price" type="number" min="0" step="0.01" value="'+Number(p.price||0)+'"></label><label>MRP<input data-p="mrp" type="number" min="0" step="0.01" value="'+Number(p.mrp||0)+'"></label><label>Simple stock<input data-p="stock" type="number" min="0" value="'+Number(p.stock||0)+'"><small>Used only for Simple product.</small></label><label>Product type<select data-p="type"><option '+(p.type==='Simple'?'selected':'')+'>Simple</option><option '+(p.type==='One Option'?'selected':'')+'>One Option</option><option '+(p.type==='Colour + Option'?'selected':'')+'>Colour + Option</option></select></label><label>Option title<input data-p="optionTitle" value="'+esc(p.optionTitle||'Size')+'" placeholder="Size / ml / Pack"></label></div>';
    const variant=variantRowsHtml(p,variants);
    return '<section class="clean-card editor-page classic-v203-ready-editor"><div class="panel-head"><div><p class="tag">'+(p.id?'EDIT READY MADE':'NEW READY MADE')+'</p><h1>'+esc(p.name||'Add ready-made product')+'</h1><p></p>'+stockBadge(productStockSummary(p))+'</div><button class="ghost-btn" data-action="cancel-product">Back</button></div>'+editorCornerImage(p)+'<form id="productEditor">'+sectionBox('basic','Basic details','Name, searchable code, barcode and normal store category.',basic)+sectionBox('media','Product images','Main catalogue images inherited by options unless an option image is added.',media)+sectionBox('pricing','Pricing & product type','Choose Simple, One Option or Colour + Option.',pricing)+sectionBox('variants','Exact options','Quick-add options, then set exact quantity, rate, barcode, visibility and image.',variant)+readyMadeHighlightsHtml(p.highlights)+(p.id?'<div class="editor-savebar editor-floating-close"><button class="primary-btn" type="submit" data-product-save>Save changes</button><button type="button" class="ghost-btn" data-action="cancel-product">Close</button></div>'+(canDeleteProduct()?'<div class="admin-editor-delete-footer"><button type="button" class="danger-btn admin-item-delete-bottom" data-action="delete-product" data-id="'+esc(p.id)+'">Delete item</button></div>':''):'<div class="editor-savebar"><button type="button" class="ghost-btn" data-action="cancel-product">Cancel</button><button class="primary-btn" type="submit">Create ready-made product</button></div>')+'</form></section>';
  }
  // v123: The saved sort_order is authoritative. For old rows that share the
  // default rank, use creation time so older categories stay ahead of new ones.
  function orderedCategoryRows(rows){
    return [...(rows||[])].sort((a,b)=>Number(a.sort_order||0)-Number(b.sort_order||0)||
      (Date.parse(a.created_at||'')||0)-(Date.parse(b.created_at||'')||0)||
      String(a.id||'').localeCompare(String(b.id||'')));
  }
  function nextCategoryOrder(rows){
    return Math.max(0,...(rows||[]).map(c=>Number(c.sort_order)||0))+10;
  }
  function categoryMoveButtons(type,id,index,count){
    return '<div class="category-order-controls" aria-label="Category position">'+
      '<button type="button" data-category-move="up" data-category-type="'+type+'" data-id="'+esc(id)+'" aria-label="Move category up" title="Move up" '+(index===0?'disabled':'')+'>↑</button>'+
      '<button type="button" data-category-move="down" data-category-type="'+type+'" data-id="'+esc(id)+'" aria-label="Move category down" title="Move down" '+(index===count-1?'disabled':'')+'>↓</button></div>';
  }
  let categoryReordering=false;
  async function moveCategory(type,id,direction){
    if(categoryReordering)return;
    const custom=type==='custom',rows=orderedCategoryRows(custom?state.customCatalogCategories:state.categories);
    const index=rows.findIndex(c=>String(c.id)===String(id));
    const dest=index+(direction==='up'?-1:1);
    if(index<0||dest<0||dest>=rows.length)return;
    [rows[index],rows[dest]]=[rows[dest],rows[index]];
    categoryReordering=true;
    try{
      // Normalize all ranks because earlier versions saved multiple categories at 0.
      const table=custom?'custom_catalog_categories':'categories';
      const results=await Promise.all(rows.map((c,i)=>sb().from(table).update({sort_order:(i+1)*10}).eq('id',c.id)));
      const failure=results.find(r=>r.error);
      if(failure)throw failure.error;
      await loadAll(true);
      notify('Category position saved.');
    }catch(err){
      await loadAll(true);
      notify(err.message||'Could not save category order.');
    }finally{categoryReordering=false;}
  }
  function customerCategoryAudienceHtml(categoryId=''){
    if(requested!=='admin')return '';
    const rows=state.customerLoginKeys||[], selected=new Set(state.categoryAccessGrants[String(categoryId)]||[]);
    const unique=new Map();
    for(const key of rows){const id=String(key.customer_id||key.customers?.id||'');if(!id)continue;
      const prev=unique.get(id);if(!prev||(!prev.active&&key.active))unique.set(id,key);}
    const all=[...unique.values()];
    return '<fieldset class="category-audience-fieldset"><legend>Category access — Admin-created users</legend>'+
      '<p class="category-audience-intro">Tick users who can see this category. If none are selected, the category stays public. Selected users can see it only after signing in.</p>'+
      (!state.categoryAccessLoaded?'<p class="category-audience-info">Loading customer access…</p>':
       !all.length?'<p class="category-audience-info">No Login ID users yet. Create a customer in Admin → Accounts first.</p>':
       '<div class="category-audience-grid">'+all.map(row=>{const id=String(row.customer_id||row.customers?.id||'');
        return '<label class="category-audience-user"><input type="checkbox" name="category_customer_ids" value="'+esc(id)+'" '+(selected.has(id)?'checked ':'')+(row.active?'':'disabled ')+'> <span><b>'+esc(row.customers?.name||'Customer')+'</b><small>'+esc(row.customers?.phone||'')+(row.active?'':' · Login revoked')+'</small></span></label>';
       }).join('')+'</div>')+
      '</fieldset>';
  }
  async function refreshCategoryAudience(){
    if(requested!=='admin'||state.categoryAccessLoading)return;
    state.categoryAccessLoading=true;
    try{
      const results=await Promise.all([B.adminListCustomerLogins(),B.adminListCategoryAccess()]);
      state.customerLoginKeys=results[0].credentials||[];
      const grants={};for(const row of (results[1].grants||[])){(grants[String(row.category_id)]??=[]).push(String(row.customer_id));}
      state.categoryAccessGrants=grants;state.categoryAccessLoaded=true;
    }catch(err){state.categoryAccessLoaded=false;notify(err.message||'Could not load category users. Deploy v222 backend first.');}
    finally{state.categoryAccessLoading=false;}
    if(['categories','customCatalog','readyMade'].includes(state.view))render();
  }
  async function saveCategoryAudience(id,form){
    if(requested!=='admin')return;
    if(!state.categoryAccessLoaded)throw new Error('Customer access list not loaded. Open Categories again after deploying v222.');
    const ids=[...new Set(new FormData(form).getAll('category_customer_ids').map(x=>String(x)).filter(Boolean))];
    const changed=await B.adminSaveCategoryAccess(id,ids);
    if(!changed?.ok)throw new Error('Failed to save assigned users');
    state.categoryAccessGrants[String(id)]=ids;
  }
  function categoriesView(){
    const readyEdit=state.categoryEditor?state.categories.find(c=>c.id===state.categoryEditor):null;
    const customEdit=state.customCategoryEditor?state.customCatalogCategories.find(c=>c.id===state.customCategoryEditor):null;
    const editing=readyEdit||customEdit,type=customEdit?(customEdit.catalogue_section||'custom'):readyEdit?'ready':state.categoryType||'custom';
    const currentImage=customEdit?.image_url||readyEdit?.image_url||'';
    const editControl='';
    const formHead=editing?'<div class="category-editor-head"><div><b>'+esc(editing.name)+'</b><small>'+(type==='custom'?'Customizable category':'Ready Made category')+'</small></div>'+editControl+'</div>':'';
    const typePicker='<div class="editor-grid"><label>Category section<select name="category_type" '+(editing?'disabled':'')+'><option value="custom" '+(type==='custom'?'selected':'')+'>Custom Catalogue</option><option value="ready" '+(type==='ready'?'selected':'')+'>Ready Made</option></select></label></div>';
    const imagePreview=currentImage?'<div class="category-current-image"><div>'+img(currentImage,editing?.name||'Category')+'</div><button type="button" data-remove-category-image="custom" data-id="'+esc(editing?.id||'')+'" aria-label="Remove category image">×</button></div>':'';
    const customAccessFields=true?'<label class="category-access-check"><span>Show publicly</span><input name="active" type="checkbox" '+(customEdit?.active===false?'':'checked')+'></label><small class="category-access-note">Switch off to disable this category. When selected users are assigned below, only those accounts can see it.</small>':'';const fields='<div class="editor-grid category-create-grid"><label>Category name<input name="name" value="'+esc(editing?.name||'')+'" placeholder="Category name" required></label><label class="span2">Short description<input name="description" value="'+esc(customEdit?.description||readyEdit?.subtitle||'')+'" placeholder="Short description"></label><label>Category image<input name="image" type="file" accept="image/*"></label>'+customAccessFields+(type==='custom'?categoryModeSelect(customEdit?categoryMode(customEdit):'auto'):type==='ready'?'<div class="ready-mode-help"><b>Uniform-style item builder</b><small>Ready Made items always have configurable variants, individual sizes, stock, images, final rates and descriptions.</small></div>':'')+'</div>'+imagePreview+((type==='custom'||type==='ready')?customerCategoryAudienceHtml(customEdit?.id||''):'');
    const formActions=!editing?'<div class="category-form-actions"><button class="primary-btn" type="submit">Add category</button></div>':'<div class="category-form-actions"><button class="primary-btn" type="submit">Save category</button><button type="button" class="ghost-btn" data-action="cancel-unified-category-edit">Close</button></div>';
    return '<section class="clean-card simple-workspace category-manager-page"><div class="panel-head"><div><p class="tag">CATEGORY MANAGER</p><h1>Categories</h1><p>Create categories here. Open a category, edit its fields, then click Save category.</p></div></div><form id="unifiedCategoryForm" class="category-type-form">'+formHead+'<fieldset>'+typePicker+fields+'</fieldset>'+formActions+'</form><div class="category-section-split"><section><div class="simple-subheading"><div><b>Catalogue categories</b><span>'+state.customCatalogCategories.length+' categories</span></div></div><div class="custom-admin-category-grid simple-category-grid">'+(state.customCatalogCategories.length?orderedCategoryRows(state.customCatalogCategories).map((c,index,rows)=>{const items=state.customCatalogItems.filter(i=>i.category_id===c.id);return '<article class="custom-admin-category-card"><div class="custom-admin-category-image image-loading-shell">'+img(c.image_url,c.name)+'</div><div class="custom-admin-category-copy"><b>'+esc(c.name)+'</b><small>'+esc(c.catalogue_section==='ready'?'Ready Made':'Custom Catalogue')+' · '+esc(S.isIdCardCategory(c)?'ID Card · customer fields':categoryModeLabel(categoryMode(c)))+' · '+esc(c.description||'No description')+'</small><span>'+items.length+' item'+(items.length===1?'':'s')+'</span></div><div class="row-actions">'+categoryMoveButtons('custom',c.id,index,rows.length)+'<button data-action="edit-custom-category" data-id="'+c.id+'">'+I('edit')+' Edit</button>'+(canDeleteStructure()?'<button class="danger-link" data-action="delete-custom-category" data-id="'+c.id+'">Delete</button>':'')+'</div></article>';}).join(''):'<div class="empty-admin">No Customizable categories yet.</div>')+'</div></section></div></section>';
  }
  // These four workflows are separate. The database's category item_editor_type wins,
  // with legacy name recognition retained so old sites work before the SQL upgrade.
  function inferCatalogueMode(name){
    const n=String(name||'').toLowerCase().replace(/[-_]+/g,' ').replace(/\s+/g,' ').trim();
    // Restore these two legacy categories regardless of a stale saved editor mode.
    if(n==='ready stock printable items')return'printable';
    if(n==='full sublimation jerseys')return'jersey';
    if(/\buniforms?\b/.test(n))return'uniform';
    if(/\b(t shirts?|tshirts?|tee shirts?)\b/.test(n))return'tshirt';
    if(/\b(jerseys?|sportswear|sports wear|sports kit)\b/.test(n))return'jersey';
    return'catalogue';
  }
  function categoryMode(categoryOrId){
    const c=typeof categoryOrId==='object'?categoryOrId:state.customCatalogCategories.find(x=>String(x.id)===String(categoryOrId));
    if(!c)return'catalogue';
    if(S.isIdCardCategory(c))return 'catalogue';
    // Ready Made always uses the same editable variant/size/stock flow as Uniforms.
    if((c.catalogue_section||'custom')==='ready')return 'uniform';
    const named=String(c.name||'').toLowerCase().replace(/[-_]+/g,' ').replace(/\s+/g,' ').trim();
    if(named==='ready stock printable items'||named==='full sublimation jerseys')return inferCatalogueMode(c.name);
    const type=String(c.item_editor_type||'auto').toLowerCase();
    return ['catalogue','tshirt','jersey','uniform','printable','bulk_rates'].includes(type)?type:inferCatalogueMode(c.name);
  }
  function categoryModeLabel(mode){return({catalogue:'Normal Custom Catalogue',tshirt:'T-Shirt fabrics & qualities',printable:'Ready Stock Printable · printing & sizes',jersey:'Full Sublimation Jersey styles & fabrics',uniform:'Uniform variants & stock',bulk_rates:'Bulk Rates · pricing calculator'})[mode]||'Normal Custom Catalogue';}
  function categoryModeSelect(current,field='item_editor_type'){
    return '<label>Item editor / customer options<select name="'+field+'">'+[['auto','Auto-detect from category name'],...['catalogue','tshirt','printable','jersey','uniform','bulk_rates'].map(mode=>[mode,categoryModeLabel(mode)])].map(([mode,label])=>'<option value="'+mode+'" '+(mode===current?'selected':'')+'>'+label+'</option>').join('')+'</select><small>Ready Stock Printable uses printing and garment sizes with a base rate, without fabric/quality selection. T-Shirt, Jersey, and Uniform names use their matching editors; other categories use Normal Custom Catalogue. You can also choose the mode explicitly.</small></label>';
  }
  function tshirtCategory(){return state.customCatalogCategories.find(c=>categoryMode(c)==='tshirt')||null;}
  function isCorporateTeeCategory(id){const c=state.customCatalogCategories.find(x=>String(x.id)===String(id));return !!c&&(c.catalogue_section||'custom')!=='ready'&&String(c.name||'').toLowerCase().replace(/[-_]+/g,' ').replace(/\s+/g,' ').trim()==='corporate tee shirt';}
  function isPrintableCategory(id){return categoryMode(id)==='printable';}
  function isTshirtCategory(id){return ['tshirt','printable'].includes(categoryMode(id));}
  function isSportswearCategory(id){return categoryMode(id)==='jersey';}
  function isUniformCategory(id){return categoryMode(id)==='uniform';}
  function isBulkRatesCategory(id){return categoryMode(id)==='bulk_rates';}
  function isIdCardItem(item){return S.isIdCardCategory(state.customCatalogCategories.find(c=>String(c.id)===String(item?.category_id)));}
  function usesVariantEditor(item){if(isIdCardItem(item))return true;return !isTshirtCategory(item?.category_id)&&!isSportswearCategory(item?.category_id)&&(isUniformCategory(item?.category_id)||categoryMode(item?.category_id)==='catalogue');}
  // UI measurements are inches; stored numeric *_cm values remain compatible with existing orders.
  function adminInches(value){return value===null||value===undefined||value===''?'':Math.round(Number(value)/2.54*100)/100;}
  function adminCentimeters(value){return value===null||String(value).trim()===''?null:Math.round(Math.max(0,Number(value))*2.54*1000)/1000;}
  function normalizeUniformSize(row,index){const value=typeof row==='string'?row:String(row?.size||''),stock=typeof row==='object'&&row!==null?Math.max(0,Math.floor(Number(row.stock||0))):0,rate=typeof row==='object'&&row!==null&&row.rate!==undefined&&row.rate!==null&&row.rate!==''?Math.max(0,Number(row.rate)):null;return{id:String(row?.id||('size-'+index)),size:value.trim(),stock,rate:Number.isFinite(rate)?rate:null,mrp:row?.mrp!==undefined&&row?.mrp!==null&&row?.mrp!==''&&Number.isFinite(Number(row.mrp))?Math.max(0,Number(row.mrp)):null,unlimited:row?.unlimited===true,length_cm:row?.length_cm===null||row?.length_cm===undefined||row?.length_cm===''?null:Math.max(0,Number(row.length_cm)),width_cm:row?.width_cm===null||row?.width_cm===undefined||row?.width_cm===''?null:Math.max(0,Number(row.width_cm))};}
  function defaultUniformVariant(id,name){return{id,name,enabled:false,images:[],mrp:null,rate:null,detail_title:'',detail_description:'',sizes:[]};}
  function defaultUniformConfig(){return{display_id:'',default_mrp:null,rate_unit:'Set',options_customized:true,variant_order:[],top:[],bottom:[],description_blocks:[]};}
  const RATE_UNIT_OPTIONS=['Piece','Pair','Set','kg','metre','Onwards'];
  function legacyVariantSizes(row,common){
    const ownSource=Array.isArray(row?.sizes)?row.sizes:null;
    const own=ownSource?ownSource.map((x,i)=>normalizeUniformSize(x,i)):[];
    // Keep blank rows while editing so "+ Add size" immediately renders an editable row.
    // Empty size names are still removed by uniformConfigForSave before Supabase persistence.
    if(ownSource&&ownSource.length)return own;
    const commonRows=(Array.isArray(common)?common:[]).map((x,i)=>normalizeUniformSize(x,i)).filter(x=>x.size),limit=Math.max(0,Math.floor(Number(row?.stock||0)));
    if(!commonRows.length)return[];
    if(!Number.isFinite(limit)||limit<=0)return commonRows.map((x,i)=>({...x,id:'size-'+i,stock:0}));
    let left=limit;return commonRows.map((x,i)=>{const stock=Math.min(Math.max(0,Number(x.stock||0)),left);left=Math.max(0,left-stock);return{...x,id:'size-'+i,stock};});
  }
  function normalizeUniformVariant(raw,id,name,common=[]){const row=raw&&typeof raw==='object'?raw:{},images=Array.isArray(row.images)?row.images.filter(Boolean):(row.image?[String(row.image)]:[]),sizes=legacyVariantSizes(row,common),stock=sizes.reduce((n,x)=>n+Math.max(0,Math.floor(Number(x.stock||0))),0),mrp=row.mrp!==undefined&&row.mrp!==null&&row.mrp!==''?Math.max(0,Number(row.mrp)):null,rate=row.rate!==undefined&&row.rate!==null&&row.rate!==''?Math.max(0,Number(row.rate)):null,hasLegacy=!!(images.length||stock||sizes.some(x=>x.size)||mrp!==null||rate!==null);return{id:String(row.id||id),name:String(typeof row.name==='string'?row.name:name).trim(),enabled:row.enabled===true||(row.enabled===undefined&&hasLegacy),images,mrp:Number.isFinite(mrp)?mrp:null,rate:Number.isFinite(rate)?rate:null,detail_title:String(row.detail_title||'').trim(),detail_description:String(row.detail_description||'').trim(),highlights:tidyHighlights(row.highlights),sizes};}
  function uniformConfig(item){
    const raw=item?.fabric_options?.uniform_config,base=defaultUniformConfig();
    if(raw&&typeof raw==='object'&&!Array.isArray(raw)){
      if(Array.isArray(raw.top)||Array.isArray(raw.bottom)){
        const topRows=raw.top||[],bottomRows=raw.bottom||[],common=Array.isArray(raw.sizes)?raw.sizes:[];
        // Persist exactly the stored options. Never auto-insert T-Shirt, Woven, Shorts, Skirt or Track Pant.
        base.top=topRows.filter(v=>v&&v.id).map(v=>normalizeUniformVariant(v,v.id,v.name||'Variant',common));
        base.bottom=bottomRows.filter(v=>v&&v.id).map(v=>normalizeUniformVariant(v,v.id,v.name||'Variant',common));
        base.options_customized=true;
      }else if(Array.isArray(raw.items)){
        // Load older uniform items without inventing any additional variants.
        base.top=raw.items.filter(v=>v&&v.id).map(v=>normalizeUniformVariant(v,v.id,v.name||v.title||'Variant'));
        base.options_customized=true;
      }
      base.variant_order=Array.isArray(raw.variant_order)?raw.variant_order.map(String):uniformAllVariants(base).map(v=>String(v.id));
      base.display_id=String(raw.display_id||raw.item_id||'').trim();base.rate_unit=RATE_UNIT_OPTIONS.includes(raw.rate_unit)?raw.rate_unit:'Set';
      const defaultMrp=raw.default_mrp!==undefined&&raw.default_mrp!==null&&raw.default_mrp!==''?Math.max(0,Number(raw.default_mrp)):null;base.default_mrp=Number.isFinite(defaultMrp)?defaultMrp:null;
      base.description_blocks=(Array.isArray(raw.description_blocks)?raw.description_blocks:[]).map((b,i)=>({id:String(b?.id||('block-'+i)),heading:String(b?.heading||'').trim(),points:String(b?.points||'').trim()}));
      return base;
    }
    const legacy=item?.fabric_options?.uniform_features;if(legacy){const text=Object.values(legacy).filter(Boolean).join(', ');if(text)base.description_blocks=[{id:'legacy-details',heading:'Uniform details',points:text}];}
    return base;
  }
  function uniformAllVariants(cfg){const all=[...(cfg?.top||[]),...(cfg?.bottom||[])],rank=new Map((cfg?.variant_order||[]).map((id,i)=>[String(id),i]));return all.sort((a,b)=>(rank.get(String(a.id))??100000)-(rank.get(String(b.id))??100000));}
  function uniformVariantStock(v){return (v?.sizes||[]).reduce((n,x)=>n+Math.max(0,Math.floor(Number(x?.stock||0))),0);}
  function uniformVariantAdded(v){return v?.enabled===true;}
  function uniformStockStats(source){const cfg=source?.top?source:uniformConfig(source),rows=uniformAllVariants(cfg).filter(uniformVariantAdded),sizes=rows.flatMap(v=>v.sizes||[]).filter(x=>String(x?.size||'').trim());return{total:sizes.reduce((n,x)=>n+(x.unlimited?0:Math.max(0,Math.floor(Number(x?.stock||0)))),0),unlimited:sizes.filter(x=>x.unlimited).length,items:rows.length,low:sizes.filter(x=>!x.unlimited&&Number(x.stock)>0&&Number(x.stock)<=5).length,out:sizes.filter(x=>!x.unlimited&&Number(x.stock)<=0).length};}
  function uniformFeatures(item){const cfg=uniformConfig(item),names=uniformAllVariants(cfg).filter(uniformVariantAdded).map(v=>v.name),sizes=[...new Set(uniformAllVariants(cfg).filter(uniformVariantAdded).flatMap(v=>(v.sizes||[]).map(x=>x.size).filter(Boolean)))];return[{label:'Options',value:names.join(' / ')},{label:'Sizes',value:sizes.join(' / ')}].filter(x=>x.value);}
  function uniformConfigForSave(item){const cfg=uniformConfig(item);cfg.variant_order=uniformAllVariants(cfg).map(v=>String(v.id));cfg.display_id=String(cfg.display_id||'').trim();cfg.rate_unit=RATE_UNIT_OPTIONS.includes(cfg.rate_unit)?cfg.rate_unit:'Set';cfg.default_mrp=cfg.default_mrp===null||cfg.default_mrp===undefined||cfg.default_mrp===''?null:Math.max(0,Number(cfg.default_mrp));for(const group of ['top','bottom'])cfg[group]=(cfg[group]||[]).map(v=>({...v,mrp:v.mrp===null||v.mrp===undefined||v.mrp===''?null:Math.max(0,Number(v.mrp)),enabled:v.enabled===true,images:Array.isArray(v.images)?v.images.filter(Boolean):[],sizes:[...new Map((v.sizes||[]).map((x,i)=>normalizeUniformSize(x,i)).filter(x=>x.size).map(x=>[x.size.toLowerCase(),x])).values()]}));const last=(cfg.description_blocks||[]).slice(-1)[0]||null;cfg.description_blocks=last?[{id:String(last.id||'final-description'),heading:String(last.heading||'').trim().replace(/^[-\s]+|[-\s]+$/g,''),points:String(last.points||'').trim()}].filter(b=>b.heading||b.points):[];return cfg;}
  function applyUniformConfig(item,cfg){const clean=(cfg?.top&&cfg?.bottom)?cfg:uniformConfig(item),names=uniformAllVariants(clean).filter(uniformVariantAdded).map(v=>v.name),sizes=[...new Set(uniformAllVariants(clean).filter(uniformVariantAdded).flatMap(v=>(v.sizes||[]).map(x=>x.size).filter(Boolean)))];item.fabric_options={...(item.fabric_options||{}),uniform_config:clean,uniform_features:{options:names.join(' / '),top:clean.top.filter(uniformVariantAdded).map(v=>v.name).join(' / '),bottom:clean.bottom.filter(uniformVariantAdded).map(v=>v.name).join(' / '),sizes:sizes.join(' / ')}};return clean;}
  function fabricQualities(f){return [['Premium','premium_rate'],['Standard','standard_rate'],['Budget','budget_rate']].filter(([,k])=>f?.[k]!==null&&f?.[k]!==undefined&&f?.[k]!=='');}
  function allDefaultFabricOptions(){const out={};state.customCatalogFabrics.filter(f=>f.active!==false).forEach(f=>{const qs=fabricQualities(f).map(([q])=>q);if(qs.length)out[String(f.id)]=qs;});return out;}
  function allDefaultSportswearOptions(){const fabrics={};state.customSportswearFabrics.filter(f=>f.active!==false).forEach(f=>{const qs=fabricQualities(f).map(([q])=>q);if(qs.length)fabrics[String(f.id)]=qs;});return{types:state.customSportswearTypes.filter(t=>t.active!==false).map(t=>String(t.id)),fabrics};}
  function itemFabricOptions(item){if(!isTshirtCategory(item?.category_id))return{};const raw=item?.fabric_options;if(raw?.selection_mode==='custom'&&!raw.uniform_config)return structured(raw);return allDefaultFabricOptions();}
  function itemSportswearOptions(item){if(!isSportswearCategory(item?.category_id))return{types:[],fabrics:{}};const raw=item?.fabric_options;if(raw?.selection_mode==='custom'&&Array.isArray(raw.types)&&raw.fabrics&&typeof raw.fabrics==='object'&&!Array.isArray(raw.fabrics))return structured(raw);return allDefaultSportswearOptions();}
  function customFabricCount(item){const o=itemFabricOptions(item);return Object.values(o).filter(v=>Array.isArray(v)&&v.length).length;}
  function sportswearOptionSummary(item){const o=itemSportswearOptions(item),fabrics=Object.values(o.fabrics||{}).filter(v=>Array.isArray(v)&&v.length).length,types=(o.types||[]).length;return types+' types · '+fabrics+' fabrics';}
  function customItemDefaults(categoryId){
    if(isBulkRatesCategory(categoryId))return {title:'Bulk Price Item',description:''};
    if(isTshirtCategory(categoryId))return {
      title:'Customized T Shirt',
      description:'Create it your way. Choose your style, color, fabric, and add custom text or designs to make every T-shirt truly yours.'
    };
    if(isSportswearCategory(categoryId))return {
      title:'Customized Sportswear',
      description:'Create your team’s look. Choose your sportswear style, fabric, and colors, then add your team logo, player names, and numbers.'
    };
    if(isUniformCategory(categoryId))return {
      title:'Customized Uniform',
      description:''
    };
    const category=state.customCatalogCategories.find(c=>String(c.id)===String(categoryId));
    const name=String(category?.name||'').trim();
    return {
      title:name?'Customized '+name:'Customized Item',
      description:name?'Make your '+name.toLowerCase()+' your own with custom colors, text, logos, and designs.':'Create it your way with custom colors, text, logos, and designs.'
    };
  }
  function updateCustomItemDefaults(previousCategoryId){
    const item=state.customItemEditor;
    if(!item||item.id||item.category_id===previousCategoryId)return;
    const previous=customItemDefaults(previousCategoryId),next=customItemDefaults(item.category_id);
    for(const field of ['title','description']){
      const value=String(item[field]||'').trim();
      if(!value||value===previous[field])item[field]=next[field];
    }
  }
  function sectionCategories(){return state.customCatalogCategories.filter(c=>(c.catalogue_section||'custom')===(state.view==='readyMade'?'ready':'custom'));}
  function readyMadeView(){return customCatalogView().replace(/CUSTOM CATALOGUE/g,'READY MADE').replace(/Custom Catalogue/g,'Ready Made').replace(/Customizable/g,'Ready Made').replace(/Add Custom Item/g,'Add Item');}
  function blankCustomItem(){const cat=sectionCategories()[0]||null,mode=categoryMode(cat);return{id:'',category_id:cat?.id||'',...customItemDefaults(cat?.id||''),badge_text:'',rate:null,images:[],card_image_url:'',active:true,sort_order:nextCategoryOrder(state.customCatalogItems),fabric_options:mode==='bulk_rates'?{bulk_rate_tiers:[]}:(['tshirt','jersey','printable'].includes(mode))?{selection_mode:'all',...(mode==='printable'?{sportswear_sizes:[]}:{})}:{uniform_config:defaultUniformConfig()}};}
  function fabricManagerHtml(){
    const rows=state.customCatalogFabrics||[];
    const cards=rows.length?rows.map(f=>{const key='fabric:'+f.id,editing=true,budget=f.budget_rate!==null&&f.budget_rate!==undefined;return '<article class="fabric-admin-card '+(f.active===false?'inactive':'')+'" data-fabric-row="'+f.id+'"><div class="fabric-admin-main"><label>Fabric<input data-fabric-name="'+f.id+'" value="'+esc(f.name||'')+'" '+(editing?'':'disabled')+'></label><label>Premium ₹<input data-fabric-premium="'+f.id+'" type="number" min="0" step="1" value="'+Number(f.premium_rate||0)+'" '+(editing?'':'disabled')+'></label><label>Standard ₹<input data-fabric-standard="'+f.id+'" type="number" min="0" step="1" value="'+Number(f.standard_rate||0)+'" '+(editing?'':'disabled')+'></label><div class="fabric-budget-control"><label class="fabric-check"><input data-fabric-budget-enabled="'+f.id+'" type="checkbox" '+(budget?'checked':'')+' '+(editing?'':'disabled')+'><span>Budget</span></label><input data-fabric-budget="'+f.id+'" type="number" min="0" step="1" value="'+(budget?Number(f.budget_rate||0):'')+'" placeholder="Not available" '+(editing&&budget?'':'disabled')+'></div><label class="fabric-check active-check"><input data-fabric-active="'+f.id+'" type="checkbox" '+(f.active!==false?'checked':'')+' '+(editing?'':'disabled')+'><span>Visible</span></label></div><button type="button" class="manager-save-button" data-edit-fabric="'+f.id+'">'+'Save'+'</button></article>';}).join(''):'<div class="empty-admin">No fabrics added yet.</div>';
    return '<section class="fabric-pricing-admin"><div class="fabric-pricing-head"><div><span class="audience-pill">T SHIRTS</span><h2>Fabric & quality pricing</h2><p>These prices are used for T-Shirt Custom Catalogue enquiries. Budget can be unavailable for a fabric.</p></div></div><div class="fabric-admin-list">'+cards+'</div><form id="newFabricForm" class="new-fabric-form"><div><b>Add fabric</b><small>Premium, Standard and optional Budget pricing.</small></div><input name="name" placeholder="Fabric name" required><input name="premium_rate" type="number" min="0" step="1" placeholder="Premium ₹" required><input name="standard_rate" type="number" min="0" step="1" placeholder="Standard ₹" required><input name="budget_rate" type="number" min="0" step="1" placeholder="Budget ₹ (optional)"><button class="submit-small" type="submit">+ Add Fabric</button></form></section>';
  }
  function sportswearManagerHtml(){
    if(!state.sportswearSchemaReady)return '<section class="fabric-pricing-admin sportswear-pricing-admin"><div class="fabric-pricing-head"><div><span class="audience-pill">SPORTSWEAR</span><h2>Sportswear pricing setup</h2><p>The Sportswear database setup is not installed in Supabase yet. Apply the current Sportswear database setup, then refresh. Existing Custom Catalogue data is not changed.</p></div><button type="button" class="ghost-btn" data-action="refresh-data">Refresh</button></div></section>';
    const types=state.customSportswearTypes||[],fabrics=state.customSportswearFabrics||[];
    const typeCards=types.length?types.map(t=>{const key='sportsType:'+t.id,editing=true,base=!!t.is_base,adj=Number(t.price_adjustment||0);return '<article class="fabric-admin-card sportswear-type-admin-card '+(t.active===false?'inactive':'')+'" data-sportswear-type-row="'+t.id+'"><div class="fabric-admin-main sportswear-type-admin-main"><label>Type<input data-sportswear-type-name value="'+esc(t.name||'')+'" '+(editing?'':'disabled')+'></label><label>'+(base?'Round Neck rate ₹':'Fabric rate adjustment ₹')+'<input data-sportswear-type-adjustment type="number" '+(base?'min="0" ':'')+'step="0.01" value="'+(base?Math.max(0,adj):adj)+'" '+(editing?'':'disabled')+'></label><label class="fabric-check active-check"><input data-sportswear-type-active type="checkbox" '+(t.active!==false?'checked':'')+' '+(editing?'':'disabled')+'><span><b>Visible</b><small>'+(base?'Default garment type':'Customer selectable')+'</small></span></label></div><button type="button" class="manager-save-button" data-edit-sportswear-type="'+t.id+'">'+'Save'+'</button></article>';}).join(''):'<div class="empty-admin">No sportswear types yet.</div>';
    const fabricCards=fabrics.length?fabrics.map(f=>{const key='sportsFabric:'+f.id,editing=true;return '<article class="fabric-admin-card '+(f.active===false?'inactive':'')+'" data-sportswear-fabric-row="'+f.id+'"><div class="fabric-admin-main"><label>Fabric<input data-sportswear-fabric-name value="'+esc(f.name||'')+'" '+(editing?'':'disabled')+'></label><label>Premium ₹<input data-sportswear-fabric-premium type="number" min="0" step="1" value="'+Number(f.premium_rate||0)+'" '+(editing?'':'disabled')+'></label><label>Standard ₹<input data-sportswear-fabric-standard type="number" min="0" step="1" value="'+Number(f.standard_rate||0)+'" '+(editing?'':'disabled')+'></label><label>Budget ₹<input data-sportswear-fabric-budget type="number" min="0" step="1" value="'+Number(f.budget_rate||0)+'" '+(editing?'':'disabled')+'></label><label class="fabric-check active-check"><input data-sportswear-fabric-active type="checkbox" '+(f.active!==false?'checked':'')+' '+(editing?'':'disabled')+'><span>Visible</span></label></div><button type="button" class="manager-save-button" data-edit-sportswear-fabric="'+f.id+'">'+'Save'+'</button></article>';}).join(''):'<div class="empty-admin">No sportswear fabrics yet.</div>';
    return '<section class="fabric-pricing-admin sportswear-pricing-admin"><div class="fabric-pricing-head"><div><span class="audience-pill">SPORTSWEAR</span><h2>Sportswear type & fabric pricing</h2><p>Round Neck uses the exact rate entered below (default ₹0). Other types use their selected fabric price plus the adjustment.</p></div></div><div class="sportswear-admin-subhead"><b>Garment types</b><small>Round Neck has a direct garment rate. Other garment types retain their fabric-based adjustments. Explicit size rates override the garment rate.</small></div><div class="fabric-admin-list">'+typeCards+'</div><form id="newSportswearTypeForm" class="new-fabric-form sportswear-type-form"><div><b>Add sportswear type</b><small>Enter its price difference from the fabric rate.</small></div><input name="name" placeholder="Type name" required><input name="price_adjustment" type="number" step="0.01" placeholder="Adjustment ₹" required><button class="submit-small" type="submit">+ Add Type</button></form><div class="sportswear-admin-subhead sportswear-fabric-head"><b>Fabrics &amp; base rates</b><small>Premium, Standard and Budget are available for every visible sportswear fabric.</small></div><div class="fabric-admin-list">'+fabricCards+'</div><form id="newSportswearFabricForm" class="new-fabric-form"><div><b>Add sportswear fabric</b><small>Set the base fabric price for all three qualities.</small></div><input name="name" placeholder="Fabric name" required><input name="premium_rate" type="number" min="0" step="1" placeholder="Premium ₹" required><input name="standard_rate" type="number" min="0" step="1" placeholder="Standard ₹" required><input name="budget_rate" type="number" min="0" step="1" placeholder="Budget ₹" required><button class="submit-small" type="submit">+ Add Fabric</button></form></section>';
  }
  function adminPrintSizes(type){
    const rows=(Array.isArray(type?.sizes)?type.sizes:[]).filter(x=>x&&String(x.id||'').trim());
    const slots=[['Standard','Logo Size',10],['Large','Name Size',20],['Number','Number Size',30]];
    return slots.map(([id,name,defaultRate])=>{
      const found=rows.find(x=>String(x.id)===id)||rows.find(x=>id==='Standard'?/logo|standard/i.test(x.name):id==='Large'?/name|letter|large/i.test(x.name):/number/i.test(x.name));
      return {id:found?String(found.id):id,name,rate:found&&Number.isFinite(Number(found.rate))?Number(found.rate):defaultRate};
    });
  }
  function adminPrintSizeRow(row,editing){
    return '<div class="print-admin-size-row" data-print-size-row="'+esc(row.id)+'"><label>'+esc(row.name)+'</label><label>Rate ₹<input data-print-size-rate type="number" min="0" step="0.01" value="'+Number(row.rate||0)+'" '+(editing?'':'disabled')+'></label></div>';
  }
  function printablePrintManagerHtml(){
    const cards=(state.customPrintTypes||[]).map(p=>{const editing=true,sizes=adminPrintSizes(p);return '<article class="fabric-admin-card printable-admin-row" data-print-row="'+esc(p.id)+'"><div class="print-admin-title-row"><label>Print type<input data-print-name value="'+esc(p.name)+'" '+(editing?'':'disabled')+'></label><label class="fabric-check active-check"><input data-print-active type="checkbox" '+(p.active!==false?'checked':'')+' '+(editing?'':'disabled')+'><span>Visible</span></label><button type="button" class="manager-save-button" data-edit-print="'+esc(p.id)+'">'+'Save'+'</button>'+(state.profile?.role==='admin'?'<button type="button" class="print-admin-delete-type" data-delete-print="'+esc(p.id)+'">'+I('trash')+' Delete type</button>':'')+'</div><div class="print-admin-sizes-head"><b>Logo Size, Name Size, Number Size</b><small>Set a rate for each size.</small></div><div class="print-admin-sizes" data-print-size-list="'+esc(p.id)+'">'+sizes.map(x=>adminPrintSizeRow(x,editing)).join('')+'</div>'+'</article>';}).join('');
    return '<section class="fabric-pricing-admin printable-pricing-admin"><div class="fabric-pricing-head"><div><span class="audience-pill">CORPORATE & READY STOCK</span><h2>Printing rates</h2><p></p></div></div><div class="fabric-admin-list">'+(cards||'<div class="empty-admin">Add a print type to begin.</div>')+'</div><form id="newCustomPrintForm" class="new-fabric-form"><div><b>Add print type</b><small></small></div><input name="name" placeholder="Print type name" required><input name="standard_rate" type="number" min="0" step="0.01" placeholder="Logo Size rate ₹" value="10" required><input name="large_rate" type="number" min="0" step="0.01" placeholder="Name Size rate ₹" value="20" required><input name="number_rate" type="number" min="0" step="0.01" placeholder="Number Size rate ₹" value="30" required><button type="submit" class="submit-small">+ Add Print</button></form></section>';
  }
  function customOptionsView(){
    if(!state.customSchemaReady)return '<section class="clean-card"><div class="panel-head"><div><p class="tag">CUSTOM OPTIONS</p><h1>Database update required</h1><p>Run the Custom Catalogue database setup in <code>supabase/schema.sql</code>, then refresh.</p></div><button class="ghost-btn" data-action="refresh-data">Refresh</button></div></section>';
    return '<section class="clean-card custom-catalog-admin simple-workspace"><div class="panel-head"><div><p class="tag">CUSTOM OPTIONS</p><h1>Custom Catalogue options</h1><p>Manage T-Shirt fabrics, Sportswear types, Sportswear fabric pricing and Printable print types here. Normal Custom Catalogue and Uniform variant images, sizes and stock stay inside their own items.</p></div></div>'+fabricManagerHtml()+sportswearManagerHtml()+printablePrintManagerHtml()+'</section>';
  }
  function idCardVisibility(item){return item.active===false?'disabled':S.idCardLinkOnly(item)?'link':'public';}
  function applyIdCardVisibility(item,value){
    const v=['public','link','disabled'].includes(value)?value:idCardVisibility(item);
    item.active=v!=='disabled';
    item.fabric_options={...(item.fabric_options||{}),id_card_link_only:v==='link'};
  }
  function idCardCropModeHtml(item){
    const enabled=S.idCardCropEnabled(item);
    return '<select data-ci="id_card_crop_mode" aria-label="Customer photo cropping"><option value="on" '+(enabled?'selected':'')+'>On — square (1:1)</option><option value="off" '+(!enabled?'selected':'')+'>Off — full photo</option></select>';
  }
  function applyIdCardCropMode(item,mode){
    const enabled=mode==='on'?true:mode==='off'?false:S.idCardCropEnabled(item);
    item.fabric_options={...(item.fabric_options||{}),id_card_crop_enabled:enabled};
  }
  function idCardItemShareUrl(id){return new URL('/share/item/'+encodeURIComponent(String(id||''))+'?v=241',location.origin).toString();}
  function idCardVisibilityHtml(item){
    const visibility=idCardVisibility(item);
    return '<select data-ci="id_card_visibility" aria-label="ID card visibility"><option value="public" '+(visibility==='public'?'selected':'')+'>Public</option><option value="link" '+(visibility==='link'?'selected':'')+'>Link only (hidden)</option><option value="disabled" '+(visibility==='disabled'?'selected':'')+'>Disabled (no orders)</option></select>';
  }
  function idCardSharingHtml(item){
    if(!isIdCardItem(item))return '';
    const url=item.id?idCardItemShareUrl(item.id):'';
    return '<section class="id-card-sharing-settings"><b>Item sharing link</b><small>Link only hides the item from catalogue and search. Anyone with the link can open and order it. Save your visibility setting before sharing.</small>'+(url?'<div class="custom-category-share-link"><input readonly aria-label="Item sharing link" value="'+esc(url)+'"><button type="button" data-copy-id-card-item-link data-url="'+esc(url)+'" aria-label="Copy item link">'+I('copy')+' Copy</button></div>':'<small>Save the item to create its sharing link.</small>')+'</section>';
  }
  function customCategoryPublicUrl(id){
    return new URL('/share/category/'+encodeURIComponent(String(id||''))+'?v=176',location.origin).toString();
  }
  // Dedicated settings page: catalogue grid stays clean and category settings remain editable.
  function customCatalogCategorySettingsView(){
    const c=state.customCatalogCategories.find(row=>String(row.id)===String(state.customCatalogCategorySettings));
    if(!c){state.customCatalogCategorySettings='';return customCatalogView();}
    const ordered=orderedCategoryRows(state.customCatalogCategories);
    const rank=ordered.findIndex(row=>String(row.id)===String(c.id));
    const url=customCategoryPublicUrl(c.id);
    return '<section class="clean-card simple-workspace custom-category-settings-page">'+
      '<div class="panel-head"><div><p class="tag">CUSTOM CATALOGUE</p><h1>Edit '+esc(c.name)+'</h1></div><button type="button" class="ghost-btn" data-action="close-custom-category-settings">Close</button></div>'+
      '<form id="customCatalogCategorySettingsForm" class="custom-category-settings-form">'+
      '<label>Category name<input type="text" name="name" required value="'+esc(c.name||'')+'"></label>'+
      '<label>Description<textarea name="description" rows="3" placeholder="Optional description">'+esc(c.description||'')+'</textarea></label>'+(c.catalogue_section==='ready'?'<div class="ready-mode-help"><b>Uniform-style variant editor</b><small>Ready Made items use separate variants, sizes, stock and rates.</small></div>':categoryModeSelect(categoryMode(c)))+
      '<label>Category image<input type="file" accept="image/*" name="image"></label>'+
      '<div class="custom-category-settings-image image-loading-shell">'+img(c.image_url,c.name)+'</div>'+
      '<label class="custom-category-settings-visibility"><span><b>Show publicly</b><small>Switch off to disable the category. When users are assigned below, the category and its links are private to those accounts.</small></span><input type="checkbox" name="active" '+(c.active!==false?'checked':'')+'></label>'+
      '<div class="custom-category-settings-link"><span>Category sharing link</span><div class="custom-category-share-link"><input readonly aria-label="Category sharing link" value="'+esc(url)+'"><button type="button" data-copy-custom-category-link data-id="'+esc(c.id)+'" data-url="'+esc(url)+'" aria-label="Copy category link">'+I('copy')+'</button></div></div>'+
      customerCategoryAudienceHtml(c.id)+
      '<div class="custom-category-settings-order"><span>Category position</span>'+categoryMoveButtons('custom',c.id,rank,ordered.length)+'</div>'+
      '<div class="custom-category-settings-actions"><button type="button" class="ghost-btn" data-action="close-custom-category-settings">Cancel</button><button class="primary-btn" type="submit">Save category</button></div>'+
      '</form>'+(canDeleteStructure()?'<div class="admin-editor-delete-footer"><button type="button" class="danger-btn" data-action="delete-custom-category" data-id="'+esc(c.id)+'">Delete category</button></div>':'')+'</section>';
  }
  function customCatalogView(){
    if(!state.customSchemaReady)return '<section class="clean-card"><div class="panel-head"><div><p class="tag">CUSTOM CATALOGUE</p><h1>Database update required</h1><p>Run the Custom Catalogue database setup in <code>supabase/schema.sql</code>, then refresh.</p></div><button class="ghost-btn" data-action="refresh-data">Refresh</button></div></section>';
    if(state.customItemEditor)return customItemEditorView();
    if(state.customCatalogCategorySettings)return customCatalogCategorySettingsView();
    const sectionCats=sectionCategories(),sectionIds=new Set(sectionCats.map(c=>String(c.id))),sectionItems=state.customCatalogItems.filter(i=>sectionIds.has(String(i.category_id)));
    const searchSvg='<svg class="custom-search-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-4-4"></path></svg>';
    const backSvg='<svg class="custom-back-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"></path></svg>';
    const query=String(state.customCatalogQuery||'').trim().toLowerCase();
    const searchable=item=>{const category=sectionCats.find(c=>String(c.id)===String(item.category_id));return itemSearchMatches(itemSearchText(item,category?.name),query);};
    const newestFirst=(a,b)=>Number(a.sort_order||0)-Number(b.sort_order||0)||(Date.parse(b.created_at||'')||0)-(Date.parse(a.created_at||'')||0)||String(a.id).localeCompare(String(b.id));
    const searchOpen=state.customCatalogSearchOpen||!!query;
    const searchRow=searchOpen?'<div class="custom-catalog-search-row"><span>'+searchSvg+'</span><input id="customCatalogSearch" type="search" value="'+esc(state.customCatalogQuery||'')+'" placeholder="Search name, description, variants, highlights or ID" autocomplete="off"></div>':'';
    const itemCard=i=>{const c=sectionCats.find(x=>String(x.id)===String(i.category_id)),uniform=usesVariantEditor(i),cfg=uniform?uniformConfig(i):null,displayId=String(i.display_id||cfg?.display_id||'').trim(),date=i.created_at?new Date(i.created_at):null,dateText=date&&!Number.isNaN(date.getTime())?date.toLocaleDateString('en-IN',{day:'2-digit',month:'short'}):'';return '<article class="custom-catalog-mini-item">'+itemMoveButtons(i)+'<div class="custom-catalog-mini-image image-loading-shell">'+img(i.card_image_url||i.images?.[0],i.title)+'</div><div class="custom-catalog-mini-copy"><b>'+esc(i.title||'Untitled')+'</b><small>'+esc(displayId?('ID '+displayId):(c?.name||'Custom item'))+'</small>'+(dateText?'<span>Added '+esc(dateText)+'</span>':'')+(isIdCardItem(i)?'<span class="id-card-visibility-badge '+idCardVisibility(i)+'">'+({public:'Public',link:'Link only',disabled:'Disabled'})[idCardVisibility(i)]+'</span>':'')+stockBadge(catalogueStockSummary(i))+'</div><button type="button" class="custom-catalog-mini-edit" data-action="edit-custom-item" data-id="'+esc(i.id)+'">'+I('edit')+'<span>Edit</span></button></article>';};

    const openId=String(state.customCatalogCategoryOpen||'');
    const openCategory=sectionCats.find(c=>String(c.id)===openId)||null;
    if(openCategory){
      const allItems=sectionItems.filter(i=>String(i.category_id)===String(openCategory.id)).slice().sort(newestFirst);
      const visibleItems=query?allItems.filter(searchable):allItems;
      const batchKey=String(openCategory.id)+':'+query,shown=Math.max(48,Number(state.adminCatalogueShown[batchKey]||48)),displayItems=visibleItems.slice(0,shown);
      const moreButton=visibleItems.length>displayItems.length?'<div class="admin-catalogue-more"><button type="button" class="ghost-btn" data-admin-more-items>Load more ('+(visibleItems.length-displayItems.length)+' remaining)</button></div>':'';
      return '<section class="clean-card custom-catalog-admin simple-workspace"><div class="panel-head custom-catalog-head custom-catalog-open-head"><div class="custom-catalog-open-title"><button type="button" class="custom-catalog-back" data-action="custom-catalog-back-categories" aria-label="Back to categories">'+backSvg+'</button><div class="custom-catalog-category-thumb image-loading-shell">'+img(openCategory.image_url,openCategory.name)+'</div><div><p class="tag">CUSTOM CATALOGUE</p><h1>'+esc(openCategory.name||'Category')+'</h1><span>'+allItems.length+' item'+(allItems.length===1?'':'s')+'</span></div></div><div class="custom-catalog-head-actions"><button type="button" class="custom-catalog-search-toggle '+(searchOpen?'active':'')+'" data-action="toggle-custom-catalog-search" aria-label="Search Custom Catalogue">'+searchSvg+'</button><button class="submit-small" data-action="new-custom-item">+ Add Item</button></div></div>'+searchRow+'<div class="custom-catalog-category-items-view"><div class="custom-catalog-mini-grid">'+(visibleItems.length?displayItems.map(itemCard).join(''):'<div class="empty-admin">'+(query?'No matching items in this category.':'No items in this category yet.')+'</div>')+'</div>'+moreButton+'</div></section>';
    }

    const known=new Set(sectionCats.map(c=>String(c.id)));
    const categoryRows=orderedCategoryRows(sectionCats).map(c=>{
      const all=sectionItems.filter(i=>String(i.category_id)===String(c.id)).slice().sort(newestFirst);
      const categoryMatch=String(c.name||'').toLowerCase().includes(query)||String(c.description||'').toLowerCase().includes(query);
      const matches=query?(categoryMatch?all:all.filter(searchable)):all;
      return{category:c,all,matches,newest:all[0]||null,visible:!query||categoryMatch||matches.length>0};
    }).filter(g=>g.visible);
    const uncategorizedAll=sectionItems.filter(i=>!known.has(String(i.category_id))).slice().sort(newestFirst);
    if(uncategorizedAll.length){
      const matches=query?uncategorizedAll.filter(searchable):uncategorizedAll;
      if(!query||matches.length)categoryRows.push({category:{id:'__uncategorized__',name:'Uncategorized',image_url:'',description:''},all:uncategorizedAll,matches,newest:uncategorizedAll[0]||null,visible:true});
    }
    // No auto-reordering by newly created/edited items: only Up/Down changes categories.
    const categoryCards=categoryRows.length?categoryRows.map(g=>{
      const count=query?g.matches.length:g.all.length;
      const latest=g.newest?.created_at?new Date(g.newest.created_at):null;
      const latestText=latest&&!Number.isNaN(latest.getTime())?latest.toLocaleDateString('en-IN',{day:'2-digit',month:'short'}):'';
      const canOpen=g.category.id!=='__uncategorized__',visible=g.category.active!==false,shareable=g.category.shareable!==false,shareUrl=canOpen?customCategoryPublicUrl(g.category.id):'';
      return '<article class="custom-catalog-category-only-shell '+(visible?'':'public-hidden')+'"><button type="button" class="custom-catalog-category-only-card" '+(canOpen?'data-action="open-custom-catalog-category" data-id="'+esc(g.category.id)+'"':'disabled')+'><div class="custom-catalog-category-only-image image-loading-shell">'+img(g.category.image_url,g.category.name)+'</div><div class="custom-catalog-category-only-copy"><b>'+esc(g.category.name||'Uncategorized')+'</b><span>'+count+' item'+(count===1?'':'s')+'</span></div><span class="custom-catalog-category-chevron" aria-hidden="true">›</span></button>'+(canOpen?'<button class="custom-catalog-category-edit-text" type="button" data-action="custom-catalog-edit-category" data-id="'+esc(g.category.id)+'" aria-label="Edit '+esc(g.category.name)+' category">Edit</button>':'')+'</article>';
    }).join(''):'<div class="empty-admin">'+(query?'No matching Custom Catalogue categories or items.':'No Custom Catalogue categories yet.')+'</div>';

    return '<section class="clean-card custom-catalog-admin simple-workspace"><div class="panel-head custom-catalog-head"><div><p class="tag">CUSTOM CATALOGUE</p><h1>Custom Catalogue</h1></div><div class="custom-catalog-head-actions"><button type="button" class="custom-catalog-search-toggle '+(searchOpen?'active':'')+'" data-action="toggle-custom-catalog-search" aria-label="Search Custom Catalogue">'+searchSvg+'</button><button class="submit-small" data-action="new-custom-item" '+(!sectionCats.length?'disabled':'')+'>+ Add Custom Item</button></div></div>'+searchRow+(!sectionCats.length?'<div class="simple-callout"><b>Add a Customizable category first.</b><button data-view="categories">Open Categories</button></div>':'')+'<div class="custom-catalog-category-only-grid">'+categoryCards+'</div></section>';
  }

  function customField(key,label,control,existing,extraClass=''){
    return '<label class="custom-field-row '+extraClass+'"><span class="custom-field-label">'+label+'</span><span class="custom-field-control">'+control+'</span></label>';
  }

  function idCardFieldEditor(item,id=''){
    const fields=id?S.idCardVariantFields(item,id):S.idCardTemplate(item),custom=id&&Object.hasOwn(item.fabric_options?.id_card_variant_fields||{},id);
    const toggle=id?'<label class="id-card-inherit"><input type="checkbox" data-id-card-custom="'+esc(id)+'" '+(custom?'checked':'')+'> Customize fields for this variant</label>':'';
    if(id&&!custom)return '<div class="id-card-admin-fields">'+toggle+'<small>Uses the shared fields ('+fields.length+'). Changes to the shared template apply automatically.</small></div>';
    return '<div class="id-card-admin-fields" data-id-card-field-editor="'+esc(id)+'">'+toggle+'<div class="id-card-field-list">'+fields.map((f,i)=>'<div class="id-card-admin-field" data-id-card-row="'+esc(f.id)+'"><label>Field title<input data-id-card-title maxlength="80" value="'+esc(f.title)+'" placeholder="e.g. Name"></label><label>Input type<select data-id-card-type>'+Object.entries(S.ID_CARD_FIELD_TYPES).map(([k,label])=>'<option value="'+k+'" '+(f.type===k?'selected':'')+'>'+esc(label)+'</option>').join('')+'</select></label><label class="id-card-required"><input type="checkbox" data-id-card-required '+(f.required?'checked':'')+'> Required</label><div class="id-card-field-actions"><button type="button" data-id-card-field-action="up" data-index="'+i+'" '+(!i?'disabled':'')+' aria-label="Move field up">↑</button><button type="button" data-id-card-field-action="down" data-index="'+i+'" '+(i===fields.length-1?'disabled':'')+' aria-label="Move field down">↓</button><button type="button" data-id-card-field-action="remove" data-index="'+i+'" aria-label="Remove field">×</button></div><label class="id-card-options" '+(f.type==='select'?'':'hidden')+'>Dropdown choices (one per line)<textarea data-id-card-options rows="3">'+esc(f.options.join('\n'))+'</textarea></label></div>').join('')+'</div>'+(fields.length?'':'<small>No fields yet. Add the information customers should provide.</small>')+'<button type="button" class="kids-uniform-add-size" data-id-card-field-action="add">+ Add field</button></div>';
  }
  function syncIdCardFields(item){
    if(!isIdCardItem(item))return;
    const fo=item.fabric_options={...(item.fabric_options||{})},overrides={...(fo.id_card_variant_fields||{})};
    root.querySelectorAll('[data-id-card-field-editor]').forEach(el=>{
      const id=el.dataset.idCardFieldEditor,fields=S.idCardFields([...el.querySelectorAll('[data-id-card-row]')].map(row=>({id:row.dataset.idCardRow,title:row.querySelector('[data-id-card-title]').value,type:row.querySelector('[data-id-card-type]').value,required:row.querySelector('[data-id-card-required]').checked,options:row.querySelector('[data-id-card-options]').value.split(/\r?\n/)})));
      if(id)overrides[id]=fields;else fo.id_card_fields=fields;
    });fo.id_card_variant_fields=overrides;
  }
  function bindIdCardAdmin(){
    root.querySelectorAll('[data-id-card-type]').forEach(el=>el.addEventListener('change',()=>{el.closest('[data-id-card-row]').querySelector('.id-card-options').hidden=el.value!=='select';}));
    root.querySelectorAll('[data-id-card-custom]').forEach(el=>el.addEventListener('change',()=>{
      syncCustomItemEditor();const item=state.customItemEditor,fo=item.fabric_options,id=el.dataset.idCardCustom,overrides={...(fo.id_card_variant_fields||{})};
      if(el.checked)overrides[id]=S.idCardTemplate(item);else{if(!confirm('Use the shared fields instead of the customized fields for this variant?')){el.checked=true;return;}delete overrides[id];}
      fo.id_card_variant_fields=overrides;render();
    }));
    root.querySelectorAll('[data-id-card-field-action]').forEach(btn=>btn.addEventListener('click',()=>{
      const editor=btn.closest('[data-id-card-field-editor]');if(!editor)return;syncCustomItemEditor();
      const item=state.customItemEditor,id=editor.dataset.idCardFieldEditor,fields=id?S.idCardVariantFields(item,id):S.idCardTemplate(item),action=btn.dataset.idCardFieldAction,index=Number(btn.dataset.index);
      if(action==='add'){if(fields.length>=24){notify('Maximum 24 fields per variant.');return;}fields.push({id:'field-'+crypto.randomUUID(),title:'',type:'text',required:true,options:[]});}
      else if(action==='remove')fields.splice(index,1);else{const next=index+(action==='up'?-1:1);if(next<0||next>=fields.length)return;[fields[index],fields[next]]=[fields[next],fields[index]];}
      if(id)item.fabric_options.id_card_variant_fields={...(item.fabric_options.id_card_variant_fields||{}),[id]:fields};else item.fabric_options.id_card_fields=fields;
      render();
    }));
  }
  function validateIdCardAdmin(item,cfg,enabled){
    const shared=S.idCardTemplate(item),overrides=item.fabric_options?.id_card_variant_fields||{},clean={};
    function valid(fields,label){if(!fields.length){notify(label+': add at least one customer field.');return false;}const names=new Set();for(const f of fields){const name=f.title.toLowerCase();if(!name||names.has(name)){notify(label+': enter a unique title for every field.');return false;}names.add(name);if(f.type==='select'&&!f.options.length){notify(label+': add dropdown choices for '+f.title+'.');return false;}}return true;}
    if(!valid(shared,'Shared ID card fields'))return false;
    for(const v of uniformAllVariants(cfg)){if(Object.hasOwn(overrides,v.id)){const fields=S.idCardVariantFields(item,v.id);if(!valid(fields,v.name))return false;clean[v.id]=fields;}if(v.enabled&&S.idCardRate(item,v)===null){notify(v.name+': set a final price per card.');return false;}
      // Made-to-order cards use one internal, unlimited unit for the existing atomic checkout RPC.
      // Keep legacy size data intact, but never show or use it in the ID Card workflow.
      v.sizes=[...(v.sizes||[]).filter(r=>r.size!=='ID Card'),{id:'id-card-unit',size:'ID Card',stock:0,unlimited:true,rate:null,mrp:null,length_cm:null,width_cm:null}];
    }
    item.fabric_options={...(item.fabric_options||{}),id_card_fields:shared,id_card_variant_fields:clean};return true;
  }
  function uniformVariantAdminCard(v,part,idCard=false){
    const total=uniformVariantStock(v),images=Array.isArray(v.images)?v.images:[],sizes=Array.isArray(v.sizes)?v.sizes:[],baseMrp=v.mrp===null||v.mrp===undefined||v.mrp===''?'':Number(v.mrp),baseRate=v.rate===null||v.rate===undefined||v.rate===''?'':Number(v.rate);
    return '<article class="kids-uniform-admin-card '+(v.enabled?'enabled':'empty')+'"><div class="kids-uniform-admin-head"><label class="kids-uniform-toggle"><input type="checkbox" data-uniform-enabled data-uniform-id="'+esc(v.id)+'" '+(v.enabled?'checked':'')+'><span><b>'+esc(v.name)+'</b><small>'+esc(part)+' option</small></span></label><span class="kids-uniform-stock-pill">'+(idCard?'Made to order':((v.sizes||[]).some(x=>x.unlimited)?(total?'Unlimited · '+total+' tracked':'Unlimited'):total+' stock'))+'</span></div><div class="uniform-variant-inline-edit"><input type="text" maxlength="80" data-uniform-option-title data-uniform-id="'+esc(v.id)+'" value="'+esc(v.name)+'" placeholder="Variant name" aria-label="Edit variant name"><button type="button" data-uniform-move="up" data-uniform-id="'+esc(v.id)+'" aria-label="Move variant up">↑</button><button type="button" data-uniform-move="down" data-uniform-id="'+esc(v.id)+'" aria-label="Move variant down">↓</button><button type="button" class="uniform-inline-delete" data-uniform-remove-option data-uniform-id="'+esc(v.id)+'" aria-label="Remove variant">Remove</button></div><div class="kids-uniform-option-rate uniform-price-pair"><label><span>'+esc(v.name)+' MRP</span><input type="number" min="0" step="1" data-uniform-variant-mrp data-uniform-id="'+esc(v.id)+'" value="'+esc(baseMrp)+'" placeholder="Optional MRP"></label><label><span>'+esc(v.name)+' Final Rate</span><input type="number" min="0" step="1" data-uniform-variant-rate data-uniform-id="'+esc(v.id)+'" value="'+esc(baseRate)+'" placeholder="Optional final rate"></label><small>'+(idCard?'Price per card. The item-level final rate is the fallback.':'Both are optional. Size rate below overrides only the Final Rate.')+'</small></div>'+uniformVariantHighlightsHtml(v)+'<div class="kids-uniform-multi-images"><div class="kids-uniform-image-strip">'+(images.length?images.map((src,idx)=>'<div class="kids-uniform-image-chip reorderable-image-chip">'+img(src,v.name)+imageMoveControls('uniform',idx,images.length,v.id)+'<button type="button" data-uniform-image-remove data-uniform-id="'+esc(v.id)+'" data-image-index="'+idx+'" aria-label="Remove variant image">×</button></div>').join(''):'<span class="kids-uniform-no-images">Uses default images</span>')+'</div><label class="kids-uniform-upload-images"><input type="file" accept="image/*" multiple data-uniform-images-upload data-uniform-id="'+esc(v.id)+'"><span>+ Add separate images</span></label></div>'+(idCard?idCardFieldEditor(state.customItemEditor,v.id):'<div class="kids-uniform-variant-sizes"><div class="kids-uniform-section-title"><b>Sizes, stock & rate</b><small>Final Rate is optional for each size.</small></div><div class="uniform-size-columns" aria-hidden="true"><span>Size</span><span>Stock</span><span>Unlimited</span><span>Width (in)</span><span>Length (in)</span><span>MRP ₹</span><span>Final rate ₹</span><span></span></div><div class="kids-uniform-size-list">'+(sizes.length?sizes.map((row,idx)=>'<div class="kids-uniform-size-row simple rate-enabled"><input data-uniform-variant-size="'+idx+'" data-uniform-id="'+esc(v.id)+'" value="'+esc(row.size||'')+'" placeholder="Size"><input type="number" min="0" step="1" data-uniform-variant-stock="'+idx+'" data-uniform-id="'+esc(v.id)+'" value="'+(row.unlimited?'':Number(row.stock||0))+'" placeholder="'+(row.unlimited?'Unlimited':'Stock')+'" '+(row.unlimited?'disabled':'')+'><label class="uniform-unlimited-toggle"><input type="checkbox" data-uniform-variant-unlimited="'+idx+'" data-uniform-id="'+esc(v.id)+'" '+(row.unlimited?'checked':'')+'><span>Unlimited</span></label><input type="number" min="0" step="0.1" data-uniform-size-width="'+idx+'" data-uniform-id="'+esc(v.id)+'" value="'+esc(adminInches(row.width_cm))+'" placeholder="Width in" aria-label="Width in inches"><input type="number" min="0" step="0.1" data-uniform-size-length="'+idx+'" data-uniform-id="'+esc(v.id)+'" value="'+esc(adminInches(row.length_cm))+'" placeholder="Length in" aria-label="Length in inches"><input type="number" min="0" step="0.01" data-uniform-size-mrp="'+idx+'" data-uniform-id="'+esc(v.id)+'" value="'+esc(row.mrp??'')+'" placeholder="MRP (optional)"><input type="number" min="0" step="1" data-uniform-size-rate="'+idx+'" data-uniform-id="'+esc(v.id)+'" value="'+esc(row.rate===null||row.rate===undefined?'':Number(row.rate))+'" placeholder="Final rate"><div class="admin-size-row-actions">'+sizeReorderButtons('uniform',idx,sizes.length,v.id)+'<button type="button" data-uniform-remove-size="'+idx+'" data-uniform-id="'+esc(v.id)+'" aria-label="Remove size">×</button></div></div>').join(''):'<div class="kids-uniform-no-sizes">No sizes added.</div>')+'</div><button type="button" class="kids-uniform-add-size" data-uniform-add-size data-uniform-id="'+esc(v.id)+'">+ Add size</button></div>')+'</article>';
  }
  function uniformDescriptionAdmin(cfg){const b=(cfg.description_blocks||[]).slice(-1)[0]||{heading:'',points:''};return '<div class="kids-uniform-description-editor"><div class="kids-uniform-section-title"><b>Final title & points</b><small>Shown only at the bottom of the item page. Separate points with commas.</small></div><div class="kids-uniform-desc-row"><input data-uniform-final-title value="'+esc(b.heading||'')+'" placeholder="Title"><input data-uniform-final-description value="'+esc(b.points||'')+'" placeholder="Point one, Point two, Point three"><span></span></div></div>';}
  function uniformItemSelectionHtml(i,existing){const idCard=isIdCardItem(i),cfg=uniformConfig(i);applyUniformConfig(i,cfg);const st=uniformStockStats(cfg);return '<section class="portal-edit-section kids-uniform-editor"><header><div><b>'+(idCard?'ID Card variants & customer fields':'Variants, sizes & stock')+'</b><small>'+(idCard?'Define each card design, price and images. All variants use the shared customer fields unless customized.':'Add and name every variant yourself. Nothing is added by default.')+'</small></div></header><fieldset><div class="uniform-inline-create"><label for="uniformNewOptionTitle">Add a variant</label><div><input id="uniformNewOptionTitle" type="text" maxlength="80" data-uniform-new-option-title placeholder="Type a variant name, colour, style, etc."><button type="button" data-uniform-add-option>+ Add variant</button></div></div>'+(idCard?'<div class="id-card-shared-template"><h3>Shared customer fields</h3><p>Create the fields for your first variant here. Other variants use the same template automatically, unless customized below.</p>'+idCardFieldEditor(i)+'</div>':'<div class="kids-uniform-stock-analysis four"><span><small>Tracked stock</small><b>'+st.total+(st.unlimited?' + unlimited':'')+'</b></span><span><small>Variants</small><b>'+st.items+'</b></span><span><small>Low sizes</small><b>'+st.low+'</b></span><span><small>Out sizes</small><b>'+st.out+'</b></span></div>')+'<div class="kids-uniform-part-block"><div class="kids-uniform-section-title"><b>Variant details</b><small>'+(idCard?'Rename, reorder, set images, prices and optional custom fields':'Rename, reorder, add images, stock, prices and details here')+'</small></div>'+(uniformAllVariants(cfg).length?'<div class="kids-uniform-admin-grid">'+uniformAllVariants(cfg).map(v=>uniformVariantAdminCard(v,'Custom',idCard)).join('')+'</div>':'<p class="uniform-inline-empty">No variants yet. Type a variant title above and press Add variant to begin.</p>')+'</div>'+'</fieldset></section>';}

  function uniformVariantByEditor(id){const cfg=uniformConfig(state.customItemEditor),v=uniformAllVariants(cfg).find(x=>String(x.id)===String(id));return{cfg,v};}
  function uniformDomControl(selector,id,indexKey,index){return [...root.querySelectorAll(selector)].find(el=>String(el.dataset.uniformId||'')===String(id)&&(indexKey===undefined||String(el.dataset[indexKey]||'')===String(index)));}
  function syncUniformEditorFromDom(){if(!state.customItemEditor||!usesVariantEditor(state.customItemEditor))return null;syncIdCardFields(state.customItemEditor);const cfg=uniformConfig(state.customItemEditor),displayId=root.querySelector('[data-uniform-display-id]'),defaultMrp=root.querySelector('[data-uniform-default-mrp]');cfg.display_id=displayId?String(displayId.value||'').trim():String(cfg.display_id||'').trim();if(defaultMrp)cfg.default_mrp=String(defaultMrp.value||'').trim()===''?null:Math.max(0,Number(defaultMrp.value||0));const rateUnit=root.querySelector('[data-uniform-rate-unit]');if(rateUnit)cfg.rate_unit=RATE_UNIT_OPTIONS.includes(rateUnit.value)?rateUnit.value:'Set';for(const v of uniformAllVariants(cfg)){const optionTitle=uniformDomControl('[data-uniform-option-title]',v.id);if(optionTitle)v.name=String(optionTitle.value||'').trim();const enabled=uniformDomControl('[data-uniform-enabled]',v.id),variantMrp=uniformDomControl('[data-uniform-variant-mrp]',v.id),variantRate=uniformDomControl('[data-uniform-variant-rate]',v.id),variantTitle=uniformDomControl('[data-uniform-variant-title]',v.id),variantDescription=uniformDomControl('[data-uniform-variant-description]',v.id);if(variantTitle)v.detail_title=String(variantTitle.value||'').trim();if(variantDescription)v.detail_description=String(variantDescription.value||'').trim();const highlightList=[...root.querySelectorAll('[data-uniform-highlight-list]')].find(el=>String(el.dataset.uniformHighlightList)===String(v.id));if(highlightList)v.highlights=tidyHighlights([...highlightList.querySelectorAll('[data-uniform-highlight-row]')].map(row=>({name:row.querySelector('[data-uniform-highlight-name]')?.value||'',value:row.querySelector('[data-uniform-highlight-value]')?.value||''})));if(enabled)v.enabled=!!enabled.checked;if(variantMrp)v.mrp=String(variantMrp.value||'').trim()===''?null:Math.max(0,Number(variantMrp.value||0));if(variantRate)v.rate=String(variantRate.value||'').trim()===''?null:Math.max(0,Number(variantRate.value||0));v.sizes=(v.sizes||[]).map((row,i)=>{const size=uniformDomControl('[data-uniform-variant-size]',v.id,'uniformVariantSize',i),stock=uniformDomControl('[data-uniform-variant-stock]',v.id,'uniformVariantStock',i),rate=uniformDomControl('[data-uniform-size-rate]',v.id,'uniformSizeRate',i);return{...row,size:size?String(size.value||'').trim():row.size,stock:stock?Math.max(0,Math.floor(Number(stock.value||0))):Math.max(0,Math.floor(Number(row.stock||0))),rate:rate&&String(rate.value||'').trim()!==''?Math.max(0,Number(rate.value||0)):(rate?null:(row.rate??null)),mrp:(()=>{const el=uniformDomControl('[data-uniform-size-mrp]',v.id,'uniformSizeMrp',i);return el?(el.value.trim()===''?null:Math.max(0,Number(el.value))):(row.mrp??null);})(),length_cm:(()=>{const el=uniformDomControl('[data-uniform-size-length]',v.id,'uniformSizeLength',i);return el?(el.value.trim()===''?null:adminCentimeters(el.value)):(row.length_cm??null);})(),width_cm:(()=>{const el=uniformDomControl('[data-uniform-size-width]',v.id,'uniformSizeWidth',i);return el?(el.value.trim()===''?null:adminCentimeters(el.value)):(row.width_cm??null);})(),unlimited:uniformDomControl('[data-uniform-variant-unlimited]',v.id,'uniformVariantUnlimited',i)?.checked??row.unlimited};});}applyUniformConfig(state.customItemEditor,cfg);return cfg;}
  // Stored within the existing custom_catalog_items.fabric_options JSONB column.
  const CORPORATE_DEFAULT_SIZES=['XS','S','M','L','XL','XXL'];
  function sportswearItemSizes(item){
    const raw=item?.fabric_options?.sportswear_sizes;
    const rows=Array.isArray(raw)?raw:(isCorporateTeeCategory(item?.category_id)?CORPORATE_DEFAULT_SIZES.map(size=>({size,rate:null,length_cm:null,width_cm:null})):[]);
    return rows.map(v=>typeof v==='string'?{size:v,rate:null,length_cm:null,width_cm:null,stock:null,unlimited:true}:{size:String(v?.size||''),rate:v?.rate===null||v?.rate===undefined||v?.rate===''?null:Math.max(0,Number(v.rate)),mrp:v?.mrp===null||v?.mrp===undefined||v?.mrp===''?null:Math.max(0,Number(v.mrp)),length_cm:v?.length_cm===null||v?.length_cm===undefined||v?.length_cm===''?null:Math.max(0,Number(v.length_cm)),width_cm:v?.width_cm===null||v?.width_cm===undefined||v?.width_cm===''?null:Math.max(0,Number(v.width_cm)),stock:v?.stock===null||v?.stock===undefined||v?.stock===''?null:Math.max(0,Math.floor(Number(v.stock)||0)),unlimited:v?.unlimited===true||v?.stock===null||v?.stock===undefined||v?.stock===''});
  }
  // v201: Ready Stock uses the same compact visual language as other catalogue editors.
  // Only NEW Ready Stock items start with an empty list. Saved sizes remain unchanged.
  function readyStockSizeEditorHtml(item){
    const sizes=sportswearItemSizes(item);
    const cards=sizes.map((v,i)=>'<div class="jersey-admin-size-row ready-stock-inline-size" data-jersey-size-row="'+i+'">'+
      '<label>Size<input data-jersey-size-name maxlength="24" value="'+esc(v.size)+'" placeholder="e.g. XL"></label>'+
      '<label>Width (in)<input data-jersey-size-width type="number" min="0" step="0.1" value="'+esc(adminInches(v.width_cm))+'" placeholder="Optional"></label>'+
      '<label>Length (in)<input data-jersey-size-length type="number" min="0" step="0.1" value="'+esc(adminInches(v.length_cm))+'" placeholder="Optional"></label>'+
      '<label>MRP ₹ (optional)<input data-jersey-size-mrp type="number" min="0" step="0.01" value="'+esc(v.mrp??'')+'" placeholder="Optional"></label>'+
      '<label>Final rate ₹<input data-jersey-size-rate type="number" min="0" step="0.01" value="'+esc(v.rate??'')+'" placeholder="Use garment rate"></label>'+
      '<label>Stock<input data-jersey-size-stock type="number" min="0" step="1" value="'+esc(v.unlimited?'':(v.stock??0))+'" placeholder="'+(v.unlimited?'Unlimited':'0')+'" '+(v.unlimited?'disabled':'')+'></label>'+
      '<label class="ready-stock-unlimited"><input data-jersey-size-unlimited type="checkbox" '+(v.unlimited?'checked':'')+'><span>Unlimited</span></label>'+
      '<div class="admin-size-row-actions">'+sizeReorderButtons('jersey',i,sizes.length)+'<button type="button" class="ready-stock-size-remove" data-remove-jersey-size="'+i+'" aria-label="Remove size '+esc(v.size||'new')+'"><span aria-hidden="true">&times;</span></button></div></div>').join('');
    return '<section class="portal-edit-section jersey-size-admin-section ready-stock-size-section"><header><div><b>Garment sizes &amp; measurements</b><small>Only add the sizes you sell. Optional measurements are in inches; a size rate overrides the garment rate.</small></div></header><fieldset><div class="jersey-admin-size-list ready-stock-inline-list">'+(cards||'<p class="ready-stock-sizes-empty">No sizes yet. Select Add size below to create one.</p>')+'</div><button type="button" class="kids-uniform-add-size ready-stock-add-size" data-add-jersey-size>'+I('plus')+' Add size</button></fieldset></section>';
  }
  function jerseySizesEditorHtml(item){
    if(isPrintableCategory(item.category_id))return readyStockSizeEditorHtml(item);
    const printable=isPrintableCategory(item.category_id);
    const headerControl='';
    return '<section class="portal-edit-section jersey-size-admin-section"><header><div><b>Garment sizes & measurements</b><small>Add or customize garment sizes, optional width/length (inches) and individual final rates. Corporate Tee Shirt starts with XS–XXL; other categories start empty.</small></div>'+headerControl+'</header><fieldset><div class="jersey-admin-size-list">'+sportswearItemSizes(item).map((v,i)=>'<div class="jersey-admin-size-row" data-jersey-size-row="'+i+'"><label>Size<input data-jersey-size-name value="'+esc(v.size)+'" placeholder="Size"></label><label>Width in<input data-jersey-size-width type="number" min="0" step="0.1" value="'+esc(adminInches(v.width_cm))+'" placeholder="Optional"></label><label>Length in<input data-jersey-size-length type="number" min="0" step="0.1" value="'+esc(adminInches(v.length_cm))+'" placeholder="Optional"></label><label>MRP ₹ (optional)<input data-jersey-size-mrp type="number" min="0" step="0.01" value="'+esc(v.mrp??'')+'" placeholder="Optional"></label><label>Separate final rate ₹<input data-jersey-size-rate type="number" min="0" step="1" value="'+esc(v.rate??'')+'" placeholder="Use item rate"></label>'+(printable?'<label>Available stock<input data-jersey-size-stock type="number" min="0" step="1" value="'+esc(v.unlimited?'':(v.stock??0))+'" placeholder="'+(v.unlimited?'Unlimited':'0')+'" '+(v.unlimited?'disabled':'')+'></label><label class="printable-unlimited-toggle"><input data-jersey-size-unlimited type="checkbox" '+(v.unlimited?'checked':'')+'> Unlimited</label>':'')+'<div class="admin-size-row-actions">'+sizeReorderButtons('jersey',i,sportswearItemSizes(item).length)+'<button type="button" data-remove-jersey-size="'+i+'" aria-label="Remove size">×</button></div></div>').join('')+'</div><button type="button" class="kids-uniform-add-size" data-add-jersey-size>+ Add size</button><small>Only sizes with a separate rate display a rate label on the customer size selector.</small></fieldset></section>';
  }
  function syncJerseySizesFromDom(){
    if(!state.customItemEditor||!(isSportswearCategory(state.customItemEditor.category_id)||isPrintableCategory(state.customItemEditor.category_id)||isCorporateTeeCategory(state.customItemEditor.category_id)))return;
    const rows=[...root.querySelectorAll('[data-jersey-size-row]')].map(row=>{
      const num=sel=>{const value=row.querySelector(sel)?.value?.trim()??'';return value===''?null:Math.max(0,Number(value));};
      const previous=sportswearItemSizes(state.customItemEditor).find(r=>r.size===String(row.querySelector('[data-jersey-size-name]')?.value||'').trim());const unlimitedBox=row.querySelector('[data-jersey-size-unlimited]');const unlimited=unlimitedBox?unlimitedBox.checked:previous?.unlimited===true;const stockInput=row.querySelector('[data-jersey-size-stock]');return{size:String(row.querySelector('[data-jersey-size-name]')?.value||'').trim(),length_cm:adminCentimeters(row.querySelector('[data-jersey-size-length]')?.value??''),width_cm:adminCentimeters(row.querySelector('[data-jersey-size-width]')?.value??''),rate:num('[data-jersey-size-rate]'),mrp:num('[data-jersey-size-mrp]'),...(isPrintableCategory(state.customItemEditor.category_id)?{stock:unlimited?null:(stockInput?Math.max(0,Math.floor(Number(stockInput.value)||0)):(previous?.stock??0)),unlimited}:{})};
    });
    state.customItemEditor.fabric_options={...(state.customItemEditor.fabric_options||{}),sportswear_sizes:rows};
  }
  function bindJerseySizeEditor(){
    root.querySelectorAll('[data-jersey-size-unlimited]').forEach(box=>box.addEventListener('change',()=>{
      const stock=box.closest('[data-jersey-size-row]')?.querySelector('[data-jersey-size-stock]');
      if(stock)stock.disabled=box.checked;
    }));
    root.querySelector('[data-add-jersey-size]')?.addEventListener('click',()=>{
      syncCustomItemEditor();
      const rows=state.customItemEditor.fabric_options.sportswear_sizes||[];
      rows.push({size:'',length_cm:null,width_cm:null,rate:null,mrp:null,...(isPrintableCategory(state.customItemEditor.category_id)?{stock:0,unlimited:false}:{})});
      render();
      const fields=root.querySelectorAll('[data-jersey-size-name]');fields[fields.length-1]?.focus();
    });
    root.querySelectorAll('[data-remove-jersey-size]').forEach(button=>button.addEventListener('click',()=>{
      if(!confirm('Remove this garment size? Click Save to apply the change.'))return;
      syncCustomItemEditor();
      state.customItemEditor.fabric_options.sportswear_sizes.splice(Number(button.dataset.removeJerseySize),1);
      render();
    }));
  }

  function itemFabricSelectionHtml(i,existing){
    if(isPrintableCategory(i.category_id))return jerseySizesEditorHtml(i);
    if(!usesVariantEditor(i)&&isTshirtCategory(i.category_id)){
      const opts=itemFabricOptions(i),custom=i.fabric_options?.selection_mode==='custom';
      const cards=state.customCatalogFabrics.map(f=>{const key='itemfabric:'+f.id,editing=custom,selected=Array.isArray(opts[String(f.id)])?opts[String(f.id)]:[],enabled=selected.length>0,qs=fabricQualities(f);return '<article class="item-fabric-card '+(enabled?'selected':'')+' '+(f.active===false?'inactive':'')+'" data-item-fabric-row="'+f.id+'"><div class="item-fabric-top"><label class="fabric-check"><input type="checkbox" data-item-fabric-enable="'+f.id+'" '+(enabled?'checked':'')+' '+(editing?'':'disabled')+'><span><b>'+esc(f.name)+'</b><small>'+(f.active===false?'Hidden globally':'Available for this item')+'</small></span></label>'+''+'</div><div class="item-fabric-qualities">'+qs.map(([q,k])=>'<label><input type="checkbox" data-item-fabric-quality="'+f.id+'" data-quality="'+q+'" '+(selected.includes(q)?'checked':'')+' '+(editing&&enabled?'':'disabled')+'><span><b>'+q+'</b><small>'+money(f[k])+'</small></span></label>').join('')+'</div></article>';}).join('');
      return '<section class="portal-edit-section custom-fabric-selection-section"><header><div><b>T-Shirt fabrics & qualities</b><small>Live Admin pricing, visibility and newly added fabrics are shown to customers automatically unless you enable item-specific restrictions.</small></div></header><label class="catalog-options-mode"><input type="checkbox" data-item-customize-options '+(custom?'checked':'')+'><span><b>Limit fabrics / qualities for this item</b><small>'+(custom?'Choose below which options this item offers.':'Off — show every visible Admin fabric and available quality, including newly added ones.')+'</small></span></label><fieldset><div class="item-fabric-selection-grid">'+cards+'</div></fieldset></section>'+((isPrintableCategory(i.category_id)||isCorporateTeeCategory(i.category_id))?jerseySizesEditorHtml(i):'');
    }
    if(usesVariantEditor(i))return uniformItemSelectionHtml(i,existing);
    if(!usesVariantEditor(i)&&isSportswearCategory(i.category_id)){
      const opts=itemSportswearOptions(i),custom=i.fabric_options?.selection_mode==='custom',typeIds=new Set((opts.types||[]).map(String)),fabricOpts=opts.fabrics||{};
      const typeCards=(state.customSportswearTypes||[]).map(t=>{const key='itemsportstype:'+t.id,editing=custom,enabled=typeIds.has(String(t.id)),adj=Number(t.price_adjustment||0),adjText=t.is_base?money(Math.max(0,adj))+' · Direct rate':(adj>=0?'+':'−')+money(Math.abs(adj))+' from fabric rate';return '<article class="item-fabric-card sportswear-item-type-card '+(enabled?'selected':'')+' '+(t.active===false?'inactive':'')+'" data-item-sports-type-row="'+t.id+'"><div class="item-fabric-top"><label class="fabric-check"><input type="checkbox" data-item-sports-type-enable="'+t.id+'" '+(enabled?'checked':'')+' '+(editing?'':'disabled')+'><span><b>'+esc(t.name)+'</b><small>'+esc(adjText)+(t.active===false?' · Hidden globally':'')+'</small></span></label>'+''+'</div></article>';}).join('');
      const fabricCards=(state.customSportswearFabrics||[]).map(f=>{const key='itemsportsfabric:'+f.id,editing=custom,selected=Array.isArray(fabricOpts[String(f.id)])?fabricOpts[String(f.id)]:[],enabled=selected.length>0,qs=fabricQualities(f);return '<article class="item-fabric-card '+(enabled?'selected':'')+' '+(f.active===false?'inactive':'')+'" data-item-sports-fabric-row="'+f.id+'"><div class="item-fabric-top"><label class="fabric-check"><input type="checkbox" data-item-sports-fabric-enable="'+f.id+'" '+(enabled?'checked':'')+' '+(editing?'':'disabled')+'><span><b>'+esc(f.name)+'</b><small>'+(f.active===false?'Hidden globally':'Available for this item · Round Neck base rates')+'</small></span></label>'+''+'</div><div class="item-fabric-qualities">'+qs.map(([q,k])=>'<label><input type="checkbox" data-item-sports-fabric-quality="'+f.id+'" data-quality="'+q+'" '+(selected.includes(q)?'checked':'')+' '+(editing&&enabled?'':'disabled')+'><span><b>'+q+'</b><small>'+money(f[k])+'</small></span></label>').join('')+'</div></article>';}).join('');
      return '<section class="portal-edit-section custom-fabric-selection-section sportswear-item-selection-section"><header><div><b>'+(isCorporateTeeCategory(i.category_id)?'Corporate Tee Shirt fabrics & qualities':'Jersey styles, fabrics & qualities')+'</b><small></small></div></header><label class="catalog-options-mode"><input type="checkbox" data-item-customize-options '+(custom?'checked':'')+'><span><b>'+(isCorporateTeeCategory(i.category_id)?'Limit fabrics / qualities for this item':'Limit types / fabrics / qualities for this item')+'</b><small>'+(custom?'Choose allowed options below.':'Off — all visible Admin types and fabrics, including future additions, are available.')+'</small></span></label><fieldset><div '+(isCorporateTeeCategory(i.category_id)?'hidden ':'')+'class="sportswear-item-type-controls"><div class="sportswear-item-option-heading"><b>Types</b><small>Choose which garment types customers can select.</small></div><div class="item-fabric-selection-grid sportswear-item-type-grid">'+typeCards+'</div></div><div class="sportswear-item-option-heading"><b>Fabrics & qualities</b><small>Choose allowed fabrics and qualities. Rates work the same way as the T-Shirt selection.</small></div><div class="item-fabric-selection-grid">'+fabricCards+'</div></fieldset></section>'+jerseySizesEditorHtml(i);
    }
    return'';
  }
  // Item details stay in their separate table; public reading of two published fields is controlled by RLS.
  function itemInternalEditorHtml(item){
    const fields=[['detail_1','Private detail 1','internal_detail_1'],['detail_2','Private detail 2','internal_detail_2']];
    return '<section class="portal-edit-section catalogue-private-section"><fieldset><div class="editor-grid catalogue-private-grid custom-field-grid">'+fields.map(([key,label,prop])=>
      '<label class="custom-field-row"><span class="custom-field-label">'+label+'</span><span class="custom-field-control"><input data-internal-detail="'+key+'" maxlength="8" pattern="[^\\s]{0,8}" autocomplete="off" value="'+esc(item?.[prop]||'')+'" placeholder="'+label+'"></span></label>'
    ).join('')+'</div></fieldset></section>';
  }

  function syncItemInternalFields(){
    const item=state.customItemEditor;if(!item)return;
    for(const key of ['detail_1','detail_2']){const input=root.querySelector('[data-internal-detail="'+key+'"]');if(input)item['internal_'+key]=String(input.value||'').replace(/\s/g,'').slice(0,8);}
  }
  async function loadItemInternalFields(item){
    if(!item?.id)return item;
    const res=await sb().from('catalogue_internal_details').select('detail_1,detail_2').eq('item_id',item.id).maybeSingle();
    if(res.error)throw new Error('Private details could not load. Run the v152 SQL before editing: '+res.error.message);
    item.internal_detail_1=res.data?.detail_1||'';item.internal_detail_2=res.data?.detail_2||'';
    return item;
  }
  async function writeItemInternalFields(item){
    if(!item?.id)throw new Error('Create the item before saving private details.');
    const payload={item_id:item.id,detail_1:String(item.internal_detail_1||'').replace(/\s/g,'').slice(0,8),detail_2:String(item.internal_detail_2||'').replace(/\s/g,'').slice(0,8),updated_at:new Date().toISOString()};
    const res=await sb().from('catalogue_internal_details').upsert(payload,{onConflict:'item_id'});
    if(res.error)throw new Error('Private details could not save. Run the v152 SQL: '+res.error.message);
    return true;
  }
  function itemOptionsEditHtml(item,existing,separateVariants=''){
    if(isBulkRatesCategory(item?.category_id))return bulkVariantEditorHtml(item);
    const content=separateVariants+itemFabricSelectionHtml(item,existing);
    if(isPrintableCategory(item.category_id)||isCorporateTeeCategory(item.category_id))return content;
    return '<section class="portal-edit-section custom-item-options-edit"><header><div><b>Variants &amp; item options</b></div></header><fieldset>'+content+'</fieldset></section>';
  }

  // Ready Stock Printable only: details use existing fabric_options JSONB.
  // New items get four editable labels. Preserve custom saved highlights.
  const READY_STOCK_DEFAULT_HIGHLIGHT_NAMES=['Fabric','Colour','GSM','Quality'];
  function readyStockHighlights(item){
    const entries=item?.fabric_options?.highlights;
    const defaults=()=>READY_STOCK_DEFAULT_HIGHLIGHT_NAMES.map(name=>({name,value:''}));
    if(!Array.isArray(entries))return isPrintableCategory(item?.category_id)?defaults():[];
    const rows=entries.slice(0,30).map(row=>({name:String(row?.name||'').slice(0,80),value:String(row?.value||'').slice(0,160)}));
    // Upgrade unchanged v209 seven-row presets only. Never discard entered values.
    const legacy=['Fabric','Colour','Quality','GasM','Properties','Corn','Quality'];
    if(rows.length===legacy.length&&rows.every((row,i)=>row.name===legacy[i])){
      const updated=defaults();
      updated[0].value=rows[0].value;updated[1].value=rows[1].value;
      updated[2].value=rows[3].value;
      updated[3].value=rows[2].value||rows[6].value;
      if(rows[2].value&&rows[6].value&&rows[2].value!==rows[6].value)updated.push(rows[6]);
      for(const index of [4,5])if(rows[index].value)updated.push(rows[index]);
      return updated;
    }
    return rows;
  }
  function readyStockHighlightsEditorHtml(item){
    const rows=readyStockHighlights(item).map((row,index)=>
      '<div class="ready-stock-highlight-admin-row" data-ready-stock-highlight-row="'+index+'">'+
      '<label>Name<input type="text" data-highlight-name maxlength="80" value="'+esc(row.name)+'"></label>'+
      '<label>Value<input type="text" data-highlight-value maxlength="160" value="'+esc(row.value)+'"></label>'+
      highlightArrows('highlight',index,readyStockHighlights(item).length)+'<button type="button" data-remove-highlight="'+index+'" aria-label="Remove highlight" title="Remove highlight">&times;</button></div>'
    ).join('');
    return '<section class="portal-edit-section ready-stock-highlights-admin"><header><div><b>Details</b></div></header><fieldset><div class="ready-stock-highlights-admin-list">'+(rows||'<p class="ready-stock-highlights-empty">No highlights added.</p>')+'</div><button type="button" class="kids-uniform-add-size" data-add-highlight>+ Add highlight</button></fieldset></section>';
  }
  function syncReadyStockHighlightsFromDom(){
    if(!state.customItemEditor)return;
    const list=root.querySelector('.ready-stock-highlights-admin:not(.all-item-highlights-admin) .ready-stock-highlights-admin-list');
    if(!list)return; // Don't clear saved highlights when another editor/category is on screen.
    const highlights=[...list.querySelectorAll('[data-ready-stock-highlight-row]')].slice(0,30).map(row=>({
      name:String(row.querySelector('[data-highlight-name]')?.value||'').trim().slice(0,80),
      value:String(row.querySelector('[data-highlight-value]')?.value||'').trim().slice(0,160)
    }));
    state.customItemEditor.fabric_options={...(state.customItemEditor.fabric_options||{}),highlights};
  }

  function bulkVariants(item){return S.bulkVariants(item);}
  function blankBulkVariant(name=''){
    return {id:'bulk-'+crypto.randomUUID(),name,enabled:true,mrp:null,rate:null,description:'',images:[],highlights:[],bulk_rate_tiers:[]};
  }
  function bulkVariantTierRows(v){
    const tiers=v.bulk_rate_tiers||[];
    return tiers.map((t,i)=>'<div class="bulk-rate-admin-row bulk-variant-tier-row" data-bulk-variant-tier="'+i+'"><label>From qty<input type="number" min="1" max="1000000" step="1" data-bulk-variant-min value="'+esc(t.min_qty??'')+'" required></label><label>To qty<input type="number" min="1" max="1000000" step="1" data-bulk-variant-max value="'+esc(t.max_qty??'')+'" placeholder="No limit"></label><label>Unit rate ₹<input type="number" min="0" step="0.01" data-bulk-variant-price value="'+esc(t.unit_price??'')+'" required></label><button type="button" data-remove-bulk-variant-tier="'+i+'" aria-label="Remove rate">×</button></div>').join('');
  }
  function bulkVariantCard(v,index,total){
    const name=esc(v.name||'Variant'),id=esc(v.id),images=v.images||[],highlights=tidyHighlights(v.highlights);
    return '<article class="kids-uniform-admin-card bulk-variant-card '+(v.enabled?'enabled':'empty')+'" data-bulk-variant-card="'+id+'">'+
      '<div class="kids-uniform-admin-head"><label class="kids-uniform-toggle"><input type="checkbox" data-bulk-variant-enabled '+(v.enabled?'checked':'')+'><span><b>'+name+'</b><small>Bulk option</small></span></label><span class="kids-uniform-stock-pill">'+(index+1)+' / '+total+'</span></div>'+
      '<div class="uniform-variant-inline-edit"><input data-bulk-variant-name maxlength="80" value="'+esc(v.name)+'" placeholder="Variant name" aria-label="Edit variant name"><button type="button" data-bulk-variant-move="up" aria-label="Move variant up" '+(index===0?'disabled':'')+'>↑</button><button type="button" data-bulk-variant-move="down" aria-label="Move variant down" '+(index===total-1?'disabled':'')+'>↓</button><button type="button" class="uniform-inline-delete" data-remove-bulk-variant>Remove</button></div>'+
      '<div class="kids-uniform-option-rate uniform-price-pair"><label><span>'+name+' MRP</span><input data-bulk-variant-mrp type="number" min="0" step="0.01" value="'+esc(v.mrp??'')+'" placeholder="Optional MRP"></label><label><span>'+name+' Final Rate</span><input data-bulk-variant-rate type="number" min="0" step="0.01" value="'+esc(v.rate??'')+'" placeholder="Optional final rate"></label><small>Variant slabs override the final rate. When neither is entered, common bulk rates apply.</small></div>'+
      '<div class="bulk-variant-slabs"><div class="kids-uniform-section-title"><b>Quantity-based rates</b><small>Optional: set separate bulk slabs for this variant.</small></div><div class="bulk-variant-tier-list">'+bulkVariantTierRows(v)+'</div><button type="button" class="kids-uniform-add-size" data-add-bulk-variant-tier>+ Add rate</button></div>'+
      '<div class="uniform-variant-highlights all-item-highlights-admin"><div class="kids-uniform-section-title"><b>Variant details</b></div><label class="bulk-variant-description-label">Description (optional)<textarea data-bulk-variant-description rows="2" maxlength="1000" placeholder="Variant details">'+esc(v.description||'')+'</textarea></label><div class="ready-stock-highlights-admin-list">'+highlightEditorRows(highlights,'bulk-highlight')+'</div><button type="button" class="kids-uniform-add-size" data-bulk-highlight-add>+ Add highlight</button></div>'+
      '<div class="kids-uniform-multi-images"><div class="kids-uniform-image-strip">'+(images.length?images.map((src,i)=>'<div class="kids-uniform-image-chip reorderable-image-chip">'+img(src,v.name)+'<div class="admin-image-move-controls"><span class="admin-image-position">'+(i+1)+' / '+images.length+'</span><button type="button" data-bulk-image-move="up" data-index="'+i+'" aria-label="Move image up" '+(i===0?'disabled':'')+'>↑</button><button type="button" data-bulk-image-move="down" data-index="'+i+'" aria-label="Move image down" '+(i===images.length-1?'disabled':'')+'>↓</button></div><button type="button" data-bulk-image-remove="'+i+'" aria-label="Remove variant image">×</button></div>').join(''):'<span class="kids-uniform-no-images">Uses default images</span>')+'</div><label class="kids-uniform-upload-images"><input type="file" accept="image/*" multiple data-bulk-images-upload><span>+ Add separate images</span></label></div></article>';
  }
  function bulkVariantEditorHtml(item){
    const variants=bulkVariants(item);
    return '<section class="portal-edit-section kids-uniform-editor bulk-variant-admin-section"><header><div><b>Variants &amp; item options</b><small>Add and name every variant yourself. Each variant has independent prices, photos and details.</small></div></header><fieldset>'+
      '<div class="uniform-inline-create"><label for="bulkNewVariantName">Add a variant</label><div><input id="bulkNewVariantName" data-bulk-new-name maxlength="80" placeholder="Type a variant name, colour, size, style, etc."><button type="button" data-add-bulk-variant>+ Add variant</button></div></div>'+
      '<div class="kids-uniform-part-block"><div class="kids-uniform-section-title"><b>Variant details</b><small>Rename, reorder, add images, prices and details</small></div>'+(variants.length?'<div class="kids-uniform-admin-grid bulk-variant-admin-list">'+variants.map((v,i)=>bulkVariantCard(v,i,variants.length)).join('')+'</div>':'<p class="uniform-inline-empty">No variants yet. Type a variant name and select Add variant.</p>')+'</div></fieldset></section>';
  }
  function syncBulkVariantsFromDom(){
    if(!state.customItemEditor||!isBulkRatesCategory(state.customItemEditor.category_id))return;
    const section=root.querySelector('.bulk-variant-admin-section');if(!section)return;
    const previous=bulkVariants(state.customItemEditor);
    const variants=[...section.querySelectorAll('[data-bulk-variant-card]')].map(row=>{
      const id=row.dataset.bulkVariantCard,old=previous.find(v=>v.id===id)||{};
      const get=sel=>row.querySelector(sel)?.value.trim()??'';
      return {...old,id,name:get('[data-bulk-variant-name]'),enabled:!!row.querySelector('[data-bulk-variant-enabled]')?.checked,mrp:get('[data-bulk-variant-mrp]'),rate:get('[data-bulk-variant-rate]'),description:get('[data-bulk-variant-description]'),highlights:highlightRowsFromDom(row,'bulk-highlight'),bulk_rate_tiers:[...row.querySelectorAll('[data-bulk-variant-tier]')].map(t=>({min_qty:t.querySelector('[data-bulk-variant-min]').value.trim(),max_qty:t.querySelector('[data-bulk-variant-max]').value.trim(),unit_price:t.querySelector('[data-bulk-variant-price]').value.trim()}))};
    });
    state.customItemEditor.fabric_options={...(state.customItemEditor.fabric_options||{}),bulk_variants:variants};
  }
  function changeBulkVariants(change){
    if(!state.customItemEditor||!isBulkRatesCategory(state.customItemEditor.category_id))return;
    syncCustomItemEditor();
    const variants=bulkVariants(state.customItemEditor);
    if(change(variants)===false)return;
    state.customItemEditor.fabric_options={...(state.customItemEditor.fabric_options||{}),bulk_variants:variants};
    render();
  }
  function bulkValidatedTiers(raw,label){
    const tiers=[];
    for(const row of raw||[]){
      const min=Number(row.min_qty),max=row.max_qty===null||row.max_qty===undefined||row.max_qty===''?null:Number(row.max_qty),rate=Number(row.unit_price);
      if(!Number.isSafeInteger(min)||min<1||min>1000000||max!==null&&(!Number.isSafeInteger(max)||max<min||max>1000000)||row.unit_price===null||row.unit_price===undefined||row.unit_price===''||!Number.isFinite(rate)||rate<0||rate>9999999999.99){notify(label+': use valid whole-number quantities and non-negative unit prices.');return null;}
      tiers.push({min_qty:min,max_qty:max,unit_price:Math.round(rate*100)/100});
    }
    tiers.sort((a,b)=>a.min_qty-b.min_qty);
    for(let n=1;n<tiers.length;n++)if(tiers[n-1].max_qty===null||tiers[n].min_qty<=tiers[n-1].max_qty){notify(label+': quantity ranges must not overlap.');return null;}
    return tiers;
  }
  function bulkRateEditorHtml(item){
    if(!isBulkRatesCategory(item?.category_id))return '';
    const tiers=Array.isArray(item?.fabric_options?.bulk_rate_tiers)?item.fabric_options.bulk_rate_tiers:[];
    return '<section class="portal-edit-section bulk-rate-admin-section"><header><div><b>Common bulk quantity rates</b><small>Used if no variant-specific price is set. Ranges include both endpoints. For example, use 10–49 at ₹400 and 50–100 at ₹350. Leave Max blank for an unlimited last tier.</small></div></header><fieldset><div class="bulk-rate-admin-list">'+
      (tiers.length?tiers.map((tier,index)=>'<div class="bulk-rate-admin-row" data-bulk-admin-row="'+index+'"><label>From quantity<input type="number" min="1" step="1" data-bulk-min value="'+esc(tier.min_qty??'')+'" required></label><label>To quantity (optional)<input type="number" min="1" step="1" data-bulk-max value="'+esc(tier.max_qty??'')+'" placeholder="No limit"></label><label>Price per piece ₹<input type="number" min="0" step="0.01" data-bulk-price value="'+esc(tier.unit_price??'')+'" required></label><button type="button" data-remove-bulk-rate="'+index+'" aria-label="Remove bulk quantity rate">×</button></div>').join(''):'<p class="ready-stock-highlights-empty">No quantity rates yet. Select Add rate below.</p>')+
      '</div><button type="button" class="kids-uniform-add-size" data-add-bulk-rate>+ Add rate</button></fieldset></section>';
  }
  function syncBulkRateEditorFromDom(){
    if(!state.customItemEditor||!isBulkRatesCategory(state.customItemEditor.category_id))return;
    const list=root.querySelector('.bulk-rate-admin-list');if(!list)return;
    const rows=[...list.querySelectorAll('[data-bulk-admin-row]')].map(row=>({
      min_qty:row.querySelector('[data-bulk-min]')?.value.trim()??'',
      max_qty:row.querySelector('[data-bulk-max]')?.value.trim()??'',
      unit_price:row.querySelector('[data-bulk-price]')?.value.trim()??''
    }));
    state.customItemEditor.fabric_options={...(state.customItemEditor.fabric_options||{}),bulk_rate_tiers:rows};
  }
  function customItemEditorView(){
    const i=state.customItemEditor,rate=i.rate===null||i.rate===undefined?'':i.rate,existing=!!i.id,uniform=usesVariantEditor(i),bulk=isBulkRatesCategory(i.category_id),tshirt=!uniform&&isTshirtCategory(i.category_id),sportswear=!uniform&&isSportswearCategory(i.category_id);
    const titleControl='<input data-ci="title" value="'+esc(i.title||'')+'" required>';
    const categoryControl='<select data-ci="category_id" required><option value="">Select category</option>'+sectionCategories().map(c=>'<option value="'+c.id+'" '+(i.category_id===c.id?'selected':'')+'>'+esc(c.name)+'</option>').join('')+'</select>';
    const rateControl='<input data-ci="rate" type="number" min="0" step="0.01" value="'+esc(rate)+'" '+(isPrintableCategory(i.category_id)?'required':'')+' placeholder="'+(isPrintableCategory(i.category_id)?'Set this item price':'Leave blank to hide rate')+'">';
    const visibleControl=isIdCardItem(i)?idCardVisibilityHtml(i):'<input data-ci="active" type="checkbox" '+(i.active!==false?'checked':'')+'>';
    const customDefaultMrp=i.fabric_options?.default_mrp===null||i.fabric_options?.default_mrp===undefined?'':i.fabric_options.default_mrp;const generalMrpControl='<input data-item-default-mrp type="number" min="0" step="0.01" value="'+esc(customDefaultMrp)+'" placeholder="Optional">';
    const uniformCfg=uniform?uniformConfig(i):null,uniformIdControl='<input data-ci="display_id" type="text" maxlength="60" value="'+esc(i.display_id||'')+'" placeholder="Auto: ONE-00101 (or type a unique ID)" aria-label="Unique item ID">',uniformDefaultMrp=uniformCfg?.default_mrp===null||uniformCfg?.default_mrp===undefined?'':Number(uniformCfg.default_mrp),uniformMrpControl=uniform?'<input data-uniform-default-mrp type="number" min="0" step="0.01" value="'+esc(uniformDefaultMrp)+'" placeholder="Optional MRP">':'',uniformRateUnitControl=uniform?'<select data-uniform-rate-unit aria-label="Display rate per unit">'+RATE_UNIT_OPTIONS.map(u=>'<option value="'+u+'" '+((uniformCfg?.rate_unit||'Set')===u?'selected':'')+'>'+ (u==='Onwards'?'Onwards':'/'+u)+'</option>').join('')+'</select>':'';
    const details='<div class="editor-grid custom-field-grid">'+customField('title','Item name',titleControl,existing)+customField('badge_text','Image badge (optional)','<input data-ci="badge_text" maxlength="50" placeholder="e.g. New Arrival, Offer" value="'+esc(i.badge_text||'')+'">',existing)+(bulk?customField('description','Description','<textarea data-ci="description" rows="3" placeholder="Item details">'+esc(i.description||'')+'</textarea>',existing):'')+customField('category_id','Category',categoryControl,existing)+(bulk?'':((sportswear||(tshirt&&!isPrintableCategory(i.category_id)))?'':(uniform?customField('uniform_default_mrp','Default MRP (optional)',uniformMrpControl,existing)+customField('rate','Default Final Rate (optional)',rateControl,existing)+customField('uniform_rate_unit','Displayed rate unit',uniformRateUnitControl,existing):customField('rate',isPrintableCategory(i.category_id)?'This item garment rate ₹ (required)':'Rate',rateControl,existing))))+(uniform||bulk?'':customField('item_default_mrp','MRP (optional)',generalMrpControl,existing))+customField('display_id','Unique Item ID',uniformIdControl,existing)+customField('active',isIdCardItem(i)?'Visibility':'Visible',visibleControl,existing,isIdCardItem(i)?'':'admin-check-label')+(isIdCardItem(i)?customField('id_card_crop_mode','Customer photo cropping',idCardCropModeHtml(i),existing):'')+'</div>';
    const media='<div class="custom-dual-media">'+
      '<div class="custom-media-card"><label class="upload-zone custom-upload-zone"><input id="customCardImage" type="file" accept="image/*"><div><b>Card image (3:4)</b><small>Only used on catalogue item cards.</small></div></label><div class="custom-cover-preview">'+(i.card_image_url?'<img src="'+esc(S.cdnImageUrl(i.card_image_url))+'" alt="Card cover">':'<div>No card image yet</div>')+'</div>'+(i.card_image_url?'<button type="button" class="ghost-btn" data-remove-custom-cover>Remove card image</button>':'')+'</div>'+
      '<div class="custom-media-detail"><label class="upload-zone custom-upload-zone"><input id="customItemImages" type="file" accept="image/*" multiple><div><b>Default images</b><small>'+(bulk?'Shown in the Bulk Rates item gallery.':'Shared by every variant unless that variant has its own images.')+'</small></div></label><div class="image-preview-grid custom-image-preview-grid">'+(i.images||[]).map((src,n)=>'<div class="image-chip reorderable-image-chip">'+img(src,i.title)+imageMoveControls('custom',n,(i.images||[]).length)+'<button type="button" data-remove-custom-image="'+n+'" aria-label="Remove image">×</button></div>').join('')+'</div></div></div>';
    const detailsSection='<section class="portal-edit-section custom-field-section"><header><div><b>Item details</b><small>'+'Name, category and description. Save the item below.'+'</small></div></header><fieldset>'+details+'</fieldset></section>';
    const separateVariants='<label class="separate-variants-upload"><span class="separate-variants-copy"><span class="separate-variants-symbol">+</span><span><b>Separate variants</b><small>'+(isIdCardItem(i)?'Choose multiple images: each image creates one editable ID card variant. Set names, prices and fields below.':'Choose multiple images: each image creates one editable variant. Set names, sizes, stock and details below.')+'</small></span></span><span class="separate-variants-picker"><span aria-hidden="true">↑</span> Choose images</span><span class="separate-variants-hint">Select one or multiple images</span><input class="separate-variants-file-input" type="file" data-separate-variants accept="image/*" multiple aria-label="Choose variant images"></label>';
    const mediaSection='<section class="portal-edit-section custom-media-section"><header><div><b>Item images</b><small>'+(bulk?'Card cover and item photos.':'Card cover and default product photos. Variants can have their own photos.')+'</small></div></header><fieldset>'+media+'</fieldset></section>';
    return '<section class="clean-card editor-page simple-workspace '+(isPrintableCategory(i.category_id)?'ready-stock-admin-editor':'')+' '+(!isCorporateTeeCategory(i.category_id)&&!isPrintableCategory(i.category_id)&&!isSportswearCategory(i.category_id)?'mec7-classic-editor classic-v203-item-editor':'')+'"><div class="panel-head"><div><p class="tag">'+(existing?(state.view==='readyMade'?'EDIT READY MADE':'EDIT CUSTOM ITEM'):(state.view==='readyMade'?'NEW READY MADE':'NEW CUSTOM ITEM'))+'</p><h1>'+esc(i.title||(state.view==='readyMade'?'Ready Made item':'Custom catalogue item'))+'</h1><p>'+''+'</p>'+stockBadge(catalogueStockSummary(i))+'</div><button class="ghost-btn" data-action="close-custom-item">Back</button></div>'+editorCornerImage(i,true)+'<form id="customItemEditor">'+detailsSection+idCardSharingHtml(i)+((uniform||bulk)?mediaSection+itemOptionsEditHtml(i,existing,uniform?separateVariants:''):itemOptionsEditHtml(i,existing)+mediaSection)+bulkRateEditorHtml(i)+readyStockHighlightsEditorHtml(i)+('<div class="editor-savebar editor-floating-close"><button type="submit" class="primary-btn" data-custom-item-save>Save</button></div>'+(existing&&canDeleteStructure()?'<div class="admin-editor-delete-footer"><button type="button" class="danger-btn admin-item-delete-bottom" data-action="delete-custom-item" data-id="'+esc(i.id)+'">Delete item</button></div>':''))+'</form></section>';
  }

  function syncCustomItemEditor(){if(!state.customItemEditor)return;const highlightList=root.querySelector('.ready-stock-highlights-admin:not(.all-item-highlights-admin) .ready-stock-highlights-admin-list');const preservedHighlights=highlightList?[...highlightList.querySelectorAll('[data-ready-stock-highlight-row]')].slice(0,30).map(row=>({name:String(row.querySelector('[data-highlight-name]')?.value||'').trim().slice(0,80),value:String(row.querySelector('[data-highlight-value]')?.value||'').trim().slice(0,160)})):null;syncJerseySizesFromDom();const before=state.customItemEditor.category_id;root.querySelectorAll('[data-ci]').forEach(el=>{let v=el.type==='checkbox'?el.checked:el.value;if(el.dataset.ci==='sort_order')v=Number(v||0);if(el.dataset.ci==='rate')v=String(v).trim()===''?null:Number(v);state.customItemEditor[el.dataset.ci]=v;});updateCustomItemDefaults(before);if(!usesVariantEditor(state.customItemEditor)&&isTshirtCategory(state.customItemEditor.category_id)){if(before!==state.customItemEditor.category_id||state.customItemEditor.fabric_options===null||state.customItemEditor.fabric_options===undefined||Array.isArray(state.customItemEditor.fabric_options?.types)||!!state.customItemEditor.fabric_options?.uniform_config)state.customItemEditor.fabric_options={selection_mode:'all',...((isPrintableCategory(state.customItemEditor.category_id)||isCorporateTeeCategory(state.customItemEditor.category_id))?{sportswear_sizes:sportswearItemSizes(state.customItemEditor)}:{})};if(before===state.customItemEditor.category_id&&state.customItemEditor.fabric_options?.selection_mode==='custom')syncItemFabricSelections();}else if(!usesVariantEditor(state.customItemEditor)&&isSportswearCategory(state.customItemEditor.category_id)){if(before!==state.customItemEditor.category_id||state.customItemEditor.fabric_options===null||state.customItemEditor.fabric_options===undefined||!Array.isArray(state.customItemEditor.fabric_options?.types))state.customItemEditor.fabric_options={selection_mode:'all',sportswear_sizes:state.customItemEditor.fabric_options?.sportswear_sizes||sportswearItemSizes(state.customItemEditor)};if(before===state.customItemEditor.category_id&&state.customItemEditor.fabric_options?.selection_mode==='custom')syncItemSportswearSelections();}else if(usesVariantEditor(state.customItemEditor)){const cfg=syncUniformEditorFromDom()||uniformConfig(state.customItemEditor);cfg.display_id=String(state.customItemEditor.display_id||'').trim();applyUniformConfig(state.customItemEditor,cfg);}else if(isBulkRatesCategory(state.customItemEditor.category_id)){state.customItemEditor.fabric_options={...(state.customItemEditor.fabric_options||{}),bulk_rate_tiers:state.customItemEditor.fabric_options?.bulk_rate_tiers||[]};syncBulkRateEditorFromDom();syncBulkVariantsFromDom();}else state.customItemEditor.fabric_options=null;const mrpInput=root.querySelector('[data-item-default-mrp]');if(mrpInput){const value=mrpInput.value.trim();state.customItemEditor.fabric_options={...(state.customItemEditor.fabric_options||{}),default_mrp:value===''?null:Math.max(0,Number(value))};}syncReadyStockHighlightsFromDom();if(preservedHighlights!==null)state.customItemEditor.fabric_options={...(state.customItemEditor.fabric_options||{}),highlights:preservedHighlights};
    const item=state.customItemEditor;
    if(isIdCardItem(item)){
      applyIdCardVisibility(item,item.id_card_visibility);
      applyIdCardCropMode(item,item.id_card_crop_mode);
    }else{
      delete item.id_card_visibility;delete item.id_card_crop_mode;
      if(item.fabric_options){delete item.fabric_options.id_card_link_only;delete item.fabric_options.id_card_crop_enabled;}
    }
  }

  function customItemPayload(){syncCustomItemEditor();const i=state.customItemEditor;if(!i)return null;const itemHighlights=tidyHighlights(i.fabric_options?.highlights).filter(h=>h.name&&h.value);if(!String(i.title||'').trim()){notify('Item name is required.');return null;}if(!i.category_id){notify('Select a category.');return null;}if(isPrintableCategory(i.category_id)&&!(i.rate!==null&&i.rate!==undefined&&i.rate!==''&&Number.isFinite(Number(i.rate))&&Number(i.rate)>=0)){notify('Set a garment rate for this Ready Stock item. Each item has its own price.');return null;}if(!usesVariantEditor(i)&&isTshirtCategory(i.category_id)){if(isPrintableCategory(i.category_id)){i.fabric_options={...i.fabric_options,selection_mode:'all',sportswear_sizes:sportswearItemSizes(i)};}else if(i.fabric_options?.selection_mode==='custom'){const opts=i.fabric_options;for(const [fid,qs] of Object.entries(opts)){if(fid==='selection_mode'||fid==='sportswear_sizes')continue;if(!Array.isArray(qs)||!qs.length){delete opts[fid];continue;}const fabric=state.customCatalogFabrics.find(f=>String(f.id)===String(fid));if(!fabric)delete opts[fid];}if(!Object.keys(opts).some(fid=>Array.isArray(opts[fid])&&opts[fid].length)){notify('Select at least one fabric and quality for this T-Shirt item.');return null;}}else if(!isPrintableCategory(i.category_id))i.fabric_options={selection_mode:'all',...((isPrintableCategory(i.category_id)||isCorporateTeeCategory(i.category_id))?{sportswear_sizes:sportswearItemSizes(i)}:{})};if(isPrintableCategory(i.category_id)||isCorporateTeeCategory(i.category_id)){const sz=sportswearItemSizes(i).filter(r=>r.size);if(!sz.length||new Set(sz.map(r=>r.size.toLowerCase())).size!==sz.length){notify('Add unique Printable sizes in Admin.');return null;}i.fabric_options.sportswear_sizes=sz;}}if(!usesVariantEditor(i)&&isSportswearCategory(i.category_id)){if(i.fabric_options?.selection_mode==='custom'){const opts=itemSportswearOptions(i),validTypes=(opts.types||[]).filter(id=>state.customSportswearTypes.some(t=>String(t.id)===String(id))),validFabrics={};for(const [fid,qs] of Object.entries(opts.fabrics||{})){if(!Array.isArray(qs)||!qs.length)continue;const fabric=state.customSportswearFabrics.find(f=>String(f.id)===String(fid));if(fabric)validFabrics[fid]=qs.filter(q=>fabricQualities(fabric).some(([name])=>name===q));}i.fabric_options={selection_mode:'custom',types:validTypes,fabrics:validFabrics,sportswear_sizes:sportswearItemSizes(i)};if(!validTypes.length){notify('Select at least one Sportswear type for this item.');return null;}if(!Object.keys(validFabrics).length){notify('Select at least one Sportswear fabric and quality for this item.');return null;}}else i.fabric_options={selection_mode:'all',sportswear_sizes:sportswearItemSizes(i)};const sizes=sportswearItemSizes(i).filter(s=>s.size);if(!sizes.length){notify('Add at least one Jersey size.');return null;}if(new Set(sizes.map(s=>s.size.toLowerCase())).size!==sizes.length){notify('Jersey sizes must be unique.');return null;}i.fabric_options.sportswear_sizes=sizes;}if(isBulkRatesCategory(i.category_id)){
      const tiers=bulkValidatedTiers(i.fabric_options?.bulk_rate_tiers||[],'Common bulk rates');
      if(tiers===null)return null;
      const variants=bulkVariants(i),names=new Set();
      if(variants.length&&!variants.some(v=>v.enabled)){notify('Enable at least one variant, or remove all variants.');return null;}
      if(!variants.length&&!tiers.length){notify('Add at least one bulk quantity rate.');return null;}
      for(const v of variants){
        const name=v.name.trim(),key=name.toLowerCase();
        if(!name||names.has(key)){notify('Every variant needs a unique name.');return null;}names.add(key);
        for(const field of ['mrp','rate']){
          const value=v[field];
          if(value===null||value===undefined||value==='')v[field]=null;
          else if(!Number.isFinite(Number(value))||Number(value)<0||Number(value)>9999999999.99){notify(name+': enter a valid '+(field==='mrp'?'MRP':'final rate')+'.');return null;}
          else v[field]=Math.round(Number(value)*100)/100;
        }
        const own=bulkValidatedTiers(v.bulk_rate_tiers,name);
        if(own===null)return null;
        v.bulk_rate_tiers=own;v.highlights=tidyHighlights(v.highlights).filter(h=>h.name&&h.value);
        if(v.enabled&&!own.length&&v.rate===null&&!tiers.length){notify(name+': add a final rate or quantity rates.');return null;}
      }
      i.fabric_options={...(i.fabric_options||{}),bulk_rate_tiers:tiers,bulk_variants:variants};
      i.rate=null;
    }
    if(usesVariantEditor(i)){const cfg=uniformConfigForSave(i),optionNames=uniformAllVariants(cfg).map(v=>String(v.name||'').trim());if(optionNames.some(name=>!name)){notify('Every variant needs a title.');return null;}if(new Set(optionNames.map(name=>name.toLowerCase())).size!==optionNames.length){notify('Variant titles must be unique.');return null;}if(!(i.images||[])[0]&&!i.card_image_url&&!uniformAllVariants(cfg).some(v=>(v.images||[]).length)){notify('Add default images, a card image or a variant image first.');return null;}const enabled=uniformAllVariants(cfg).filter(v=>v.enabled);if(!enabled.length){notify('Add at least one variant and enable it.');return null;}if(isIdCardItem(i)){if(!validateIdCardAdmin(i,cfg,enabled))return null;}else if(!enabled.some(v=>(v.sizes||[]).some(x=>String(x.size||'').trim()))){notify('Add at least one size to an enabled variant.');return null;}applyUniformConfig(i,cfg);}i.fabric_options={...(i.fabric_options||{}),highlights:itemHighlights};const uniformItem=usesVariantEditor(i),tshirtItem=!uniformItem&&isTshirtCategory(i.category_id),sportswearItem=!uniformItem&&isSportswearCategory(i.category_id),special=tshirtItem||sportswearItem||uniformItem;return{id:i.id||undefined,display_id:String(i.display_id||'').trim()||null,category_id:i.category_id,title:String(i.title).trim(),description:String(i.description||'').trim(),badge_text:String(i.badge_text||'').trim().slice(0,50),rate:((tshirtItem&&!isPrintableCategory(i.category_id))||sportswearItem)?null:((i.rate===null||i.rate===undefined||i.rate==='')?null:Number(i.rate)),fabric_options:(i.fabric_options&&Object.keys(i.fabric_options).length)?i.fabric_options:null,images:i.images||[],card_image_url:String(i.card_image_url||'').trim()||null,active:i.active!==false,sort_order:i.id?Number(i.sort_order||0):Math.min(0,...state.customCatalogItems.filter(row=>String(row.category_id)===String(i.category_id)).map(row=>Number(row.sort_order)||0))-10,updated_at:new Date().toISOString()};}

  async function persistCustomItem(closeAfter=false){const payload=customItemPayload();if(!payload)return false;const original=state.customItemEditor,internal_1=String(original?.internal_detail_1||''),internal_2=String(original?.internal_detail_2||'');try{const r=await sb().from('custom_catalog_items').upsert(payload).select().single();if(r.error)throw r.error;const row=r.data;const at=state.customCatalogItems.findIndex(x=>String(x.id)===String(row.id));const previous=at>=0?state.customCatalogItems[at]:null;if(at>=0)state.customCatalogItems[at]=row;else state.customCatalogItems.push(row);state.customCatalogItems.sort((a,b)=>Number(a.sort_order||0)-Number(b.sort_order||0));B.patchCatalogue?.('items',row);state.customItemEditor={...structured(row),images:[...(row.images||[])],internal_detail_1:internal_1,internal_detail_2:internal_2};if(closeAfter)state.customItemEditor=null;state.editSections={};state.editFields={};render();const warning=await cleanupSavedImages(previous,row);notify(warning||(closeAfter?'Catalogue item created.':'Item saved.'));return true;}catch(err){render();notify(err.message||'Could not save catalogue item');return false;}}
  let customItemSaving=false;
  async function saveCustomItem(e){
    e.preventDefault();
    if(customItemSaving||!state.customItemEditor)return;
    customItemSaving=true;
    const button=e.currentTarget.querySelector('[data-custom-item-save]');
    const creating=!state.customItemEditor.id;
    if(button){button.disabled=true;button.textContent='Saving…';button.setAttribute('aria-busy','true');}
    try{await persistCustomItem(creating);}
    finally{
      customItemSaving=false;
      if(button?.isConnected){button.disabled=false;button.textContent='Save';button.removeAttribute('aria-busy');}
    }
  }
  function renderToast(){const el=document.getElementById('adminToast');if(el){el.textContent=state.toast;el.classList.toggle('show',!!state.toast);el.setAttribute('role','status');}}
  function selectedFabricOptions(enableAttr,qualityAttr){
    const options={};
    root.querySelectorAll('['+enableAttr+']').forEach(input=>{
      if(!input.checked)return;const id=input.getAttribute(enableAttr);
      options[id]=[...root.querySelectorAll('['+qualityAttr+']')].filter(q=>q.getAttribute(qualityAttr)===id&&q.checked).map(q=>q.dataset.quality);
    });
    return options;
  }
  function syncItemFabricSelections(){if(state.customItemEditor&&isTshirtCategory(state.customItemEditor.category_id)&&state.customItemEditor.fabric_options?.selection_mode==='custom')state.customItemEditor.fabric_options={...state.customItemEditor.fabric_options,...selectedFabricOptions('data-item-fabric-enable','data-item-fabric-quality'),selection_mode:'custom'};}
  function syncItemSportswearSelections(){if(state.customItemEditor&&isSportswearCategory(state.customItemEditor.category_id)&&state.customItemEditor.fabric_options?.selection_mode==='custom')state.customItemEditor.fabric_options={...state.customItemEditor.fabric_options,selection_mode:'custom',types:[...root.querySelectorAll('[data-item-sports-type-enable]:checked')].map(x=>x.dataset.itemSportsTypeEnable),fabrics:selectedFabricOptions('data-item-sports-fabric-enable','data-item-sports-fabric-quality')};}
  
  
  
  
  
  
  
  // Show one account's item-specific pricing at a time. Inputs from the current account
  // are synchronised before changing accounts, so no typed values are lost.
  
  
  function teamEnquiryById(id){return state.enquiries.find(e=>String(e.id)===String(id));}
  function teamDesignSource(side,kind='composite'){return kind==='background'?(side?.backgroundUrl||side?.backgroundDataUrl||''):(side?.compositeUrl||side?.compositeDataUrl||side?.backgroundUrl||side?.backgroundDataUrl||'');}
  function teamLogoSource(layer){return layer?.originalImageUrl||layer?.originalDataUrl||layer?.imageUrl||layer?.imageDataUrl||layer?.src||'';}
  function teamLogoDownloadName(layer,side,index){const name=String(layer?.originalName||layer?.assetName||'logo').replace(/\.[^.]+$/,'').replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,70);const source=teamLogoSource(layer);const mime=source.startsWith('data:')?source.slice(5,source.indexOf(';')):layer?.originalType;const ext=({'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/svg+xml':'svg','image/gif':'gif'})[mime]||source.split('?')[0].match(/\.([a-zA-Z0-9]{2,5})$/)?.[1]||'png';return side+'-logo-'+(index+1)+'-'+name+'.'+ext;}
  function teamRosterText(payload){return ['Name\tNumber\tSize',...(payload?.roster||[]).map(r=>[r.name||'',r.number||'',r.size||''].join('\t'))].join('\n');}
  function teamLogoGallery(front,back,context){
    const cards=[];for(const [side,data] of [['front',front],['back',back]])(data?.layers||[]).forEach((layer,index)=>{const src=teamLogoSource(layer);if(layer.type!=='image'||!src)return;const attrs=context.orderId?'data-team-order-logo="'+esc(context.orderId)+'" data-line-id="'+esc(context.lineId)+'"':'data-team-download-logo="'+esc(context.enquiryId)+'"';cards.push('<article class="team-admin-logo-card"><div class="team-admin-logo-preview">'+img(src,'Uploaded logo')+'</div><div class="team-admin-logo-copy"><b>'+esc(layer.originalName||layer.assetName||'Logo')+'</b><small>'+esc(side)+'</small><button type="button" '+attrs+' data-team-side="'+side+'" data-team-layer-index="'+index+'">Download original</button></div></article>');});
    return cards.length?'<section class="team-admin-logo-assets"><div class="team-admin-logo-head"><h3>Uploaded logos</h3></div><div class="team-admin-logo-grid">'+cards.join('')+'</div></section>':'';
  }
  async function sourceBlob(src){if(!src)throw new Error('Image file is missing.');const cardPath=S.idCardPhotoRef(src);if(cardPath){const result=await sb().storage.from('id-card-photos').download(cardPath);if(result.error||!result.data)throw new Error('Could not download private ID card photo.');return result.data;}const response=await fetch(S.cdnImageUrl(src));if(!response.ok)throw new Error('Could not download image ('+response.status+').');return response.blob();}
  function downloadBlob(blob,name){const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  async function sourceToPngData(src){const blob=await sourceBlob(src),url=URL.createObjectURL(blob);try{const im=new Image();await new Promise((resolve,reject)=>{im.onload=resolve;im.onerror=()=>reject(new Error('Could not open design image.'));im.src=url;});const canvas=document.createElement('canvas');canvas.width=im.naturalWidth;canvas.height=im.naturalHeight;canvas.getContext('2d').drawImage(im,0,0);return {data:canvas.toDataURL('image/png'),width:canvas.width,height:canvas.height};}finally{URL.revokeObjectURL(url);}}
  function safeFileName(value){return String(value||'file').replace(/[^a-zA-Z0-9_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,80)||'file';}
  function idCardNames(lines){
    return lines.flatMap(l=>{const d=l.design_json||{};return d.kind==='id_card_order'?(d.idCardEntries||[]).map((row,i)=>S.idCardPersonName(d.idCardFields||[],row,i)):[];});
  }
  function idCardOnlyLines(lines){return lines.length>0&&lines.every(l=>l.design_json?.kind==='id_card_order');}
  function orderPersonName(o,lines=orderLines(o.id)){
    const names=idCardNames(lines);return names[0]||o.customer_name||o.business||'Customer';
  }
  function personFileBase(value,fallback='Card'){
    let name=Array.from(String(value||'').normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').replace(/^[. ]+|[. ]+$/g,'')).slice(0,80).join('').replace(/[. ]+$/g,'');
    if(/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name))name='_'+name;
    return name||fallback;
  }
  function orderPersonFile(o,lines=orderLines(o.id)){return idCardOnlyLines(lines)?personFileBase(orderPersonName(o,lines),'Card'):'';}
  function idCardDocumentOrder(o,lines){
    if(!idCardOnlyLines(lines))return o;
    const name=orderPersonName(o,lines);
    return {...o,customer_name:name,metadata:{...(o.metadata||{}),deliveryRecipient:{...(o.metadata?.deliveryRecipient||{}),name}}};
  }
  function cardPersonFiles(fields,rows){
    const used=new Set();
    return rows.map((row,i)=>{const base=personFileBase(S.idCardPersonName(fields,row,i),'Card '+(i+1));let name=base,n=2;while(used.has(name.toLocaleLowerCase()))name=base+' ('+(n++)+')';used.add(name.toLocaleLowerCase());return name;});
  }
  function idCardImageExtension(blob){return ({'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif'})[blob.type]||'jpg';}
  const ID_CARD_LINK=Symbol('private ID card image link');
  function idCardPhotoLink(line,rowIndex,fieldIndex){
    const url=new URL('/admin.html',location.origin);
    url.hash=new URLSearchParams({idCardPhoto:String(line.id),row:String(rowIndex),field:String(fieldIndex)}).toString();
    return {[ID_CARD_LINK]:url.href};
  }
  function downloadText(text,name,type='application/json'){downloadBlob(new Blob([text],{type:type+';charset=utf-8'}),name);}
  function orderById(id){return (state.view==='idCardOrders'?state.idCardOrders:state.orders).find(o=>String(o.id)===String(id));}
  function enquiryById(id){return state.enquiries.find(e=>String(e.id)===String(id));}
  // Types are inferred from saved order_items; legacy orders need no migration.
  const ORDER_TYPE_LABELS={designer:'01 Customize Your Apparel',catalogue:'Custom Catalogue',uniform:'Uniform',idCard:'ID Card',team:'Team Customisable',ready:'Ready Made',mixed:'Mixed Orders',enquiries:'Enquiries'};
  const isNewOrder=o=>['confirmed','new','pending'].includes(String(o?.status||'Confirmed').toLowerCase())&&!isCatalogEnquiryOrder(o);
  function orderTypeKeys(o){
    if(isCatalogEnquiryOrder(o))return ['enquiries'];
    const keys=new Set();
    for(const line of orderLines(o.id)){
      if(line.design_json?.kind==='id_card_order')keys.add('idCard');
      else if(line.item_type==='custom_design')keys.add('designer');
      else if(line.item_type==='uniform_order'){const d=line.design_json||{};keys.add(d.catalogueSection==='ready'?'ready':d.categoryMode==='uniform'||(!d.categoryMode&&/uniform/i.test(d.categoryName||''))?'uniform':'catalogue');}
      else if(line.item_type==='printable_order')keys.add('catalogue');
      else if(line.item_type==='team_design')keys.add('team');
      else if(line.item_type==='custom_catalog_enquiry')keys.add('enquiries');
      else keys.add('ready');
    }
    return keys.size?[...keys]:['ready'];
  }
  function orderTypeKey(o){const types=orderTypeKeys(o);return types.length===1?types[0]:'mixed';}
  function orderTypeLabel(o){const types=orderTypeKeys(o);return types.length===1?ORDER_TYPE_LABELS[types[0]]:types.map(t=>ORDER_TYPE_LABELS[t]).join(' / ');}
  function orderLineLabel(l){if(l.design_json?.kind==='id_card_order')return 'ID Card';if(l.item_type==='printable_order')return 'Ready Stock Printable';if(l.design_json?.catalogueSection==='ready')return 'Ready Made';if(l.item_type==='uniform_order'){const d=l.design_json||{};return ORDER_TYPE_LABELS[d.categoryMode==='uniform'||(!d.categoryMode&&/uniform/i.test(d.categoryName||''))?'uniform':'catalogue'];}return ORDER_TYPE_LABELS[({custom_design:'designer',team_design:'team',custom_catalog_enquiry:'enquiries',product:'ready'})[String(l.item_type||'')]]||'Ready Made';}
  function orderExportObject(order){const lines=orderLines(order.id);return {...order,...(idCardNames(lines).length?{ordered_person_name:orderPersonName(order,lines),cardholder_names:idCardNames(lines)}:{}),order_type:orderTypeLabel(order),order_items:lines.map(line=>({...line,order_type:orderLineLabel(line)}))};}
  function enquiryExportObject(e){return {...e};}
  function pdfLines(doc,lines,startY=20){let y=startY;doc.setFont('helvetica','normal');doc.setFontSize(9);for(const raw of lines){const parts=doc.splitTextToSize(String(raw??''),180);if(y+parts.length*5>282){doc.addPage();y=18;}doc.text(parts,14,y);y+=Math.max(5,parts.length*5);}return y;}
  function customFinalSource(d,side){return side==='back'?(d?.backCompositeUrl||d?.backCompositeDataUrl||''):(d?.frontCompositeUrl||d?.frontCompositeDataUrl||'');}
  function customLayerSource(layer){return layer?.originalImageUrl||layer?.originalDataUrl||layer?.imageUrl||layer?.imageDataUrl||layer?.src||'';}
  function customLayerDownloadName(layer,side,index){const base=String(layer?.originalName||layer?.assetName||'customer-image').replace(/\.[^.]+$/,'').replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,70)||'customer-image',src=customLayerSource(layer),mime=src.startsWith('data:')?src.slice(5,src.indexOf(';')):layer?.originalType,ext=({'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/svg+xml':'svg','image/gif':'gif'})[mime]||src.split('?')[0].match(/\.([a-zA-Z0-9]{2,5})$/)?.[1]||'png';return side+'-customer-image-'+(index+1)+'-'+base+'.'+ext;}
  function customImageAssets(d){const out=[];for(const side of ['front','back','rightSleeve','leftSleeve']){const surface=d?.surfaceDesigns?.[side]||{};(surface.layers||[]).forEach((layer,index)=>{if(layer?.type!=='image')return;const src=customLayerSource(layer);if(src)out.push({side,index,layer,src,name:customLayerDownloadName(layer,side,index)});});}return out;}
  function adminAssetUrl(src){const value=String(S.cdnImageUrl(src)||'').trim();if(!value)return'';try{return new URL(value,location.href).href;}catch(_){return value;}}
  async function loadAdminImage(src){const value=adminAssetUrl(src);if(!value)throw new Error('Image source is missing.');return await new Promise((resolve,reject)=>{const im=new Image();im.decoding='async';im.crossOrigin='anonymous';im.onload=()=>resolve(im);im.onerror=()=>reject(new Error('Could not load design image.'));im.src=value;});}
  async function renderStoredCustomSide(design,side){const garment=side==='back'?(design?.garmentBackImage||design?.garmentImage):design?.garmentImage;if(!garment)return'';const im=await loadAdminImage(garment),size=1000,canvas=document.createElement('canvas');canvas.width=size;canvas.height=size;const ctx=canvas.getContext('2d',{alpha:true});ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';const ratio=Math.min(size/im.naturalWidth,size/im.naturalHeight),dw=im.naturalWidth*ratio,dh=im.naturalHeight*ratio,dx=(size-dw)/2,dy=(size-dh)/2;ctx.save();ctx.filter='grayscale(1)';ctx.drawImage(im,dx,dy,dw,dh);ctx.restore();const tint=document.createElement('canvas');tint.width=size;tint.height=size;const tx=tint.getContext('2d',{alpha:true});tx.drawImage(im,dx,dy,dw,dh);tx.globalCompositeOperation='source-in';tx.fillStyle=S.palette?.[design?.garmentColor]||design?.garmentColor||'#192a45';tx.fillRect(0,0,size,size);ctx.save();ctx.globalAlpha=.88;ctx.globalCompositeOperation='multiply';ctx.drawImage(tint,0,0);ctx.restore();const surface=S.surfaceDesign?.(design,side)||{},layers=Array.isArray(surface.layers)?surface.layers:[],zone=side==='back'?{cx:.5,cy:.47,w:.33,h:.45}:{cx:.5,cy:.47,w:.31,h:.43},zw=size*zone.w,zh=size*zone.h,zx=size*zone.cx-zw/2,zy=size*zone.cy-zh/2;for(const layer of layers){const pos=layer?.position||{x:50,y:50},x=zx+zw*(Number(pos.x||0)/100),y=zy+zh*(Number(pos.y||0)/100),rotation=Number(layer?.rotation||0)*Math.PI/180,displayPct=Number(layer?.displaySizePct||0),pricedPct=Number(layer?.pricingWidthPct||0);ctx.save();ctx.translate(x,y);ctx.rotate(rotation);if(layer?.type==='image'){const src=layer.imageUrl||layer.src||layer.originalImageUrl||'';if(src)try{const art=await loadAdminImage(src),width=displayPct>0?size*displayPct/100:pricedPct>0?size*pricedPct/100:zw*Math.max(.01,Number(layer.scale||38))/100,height=width*(art.naturalHeight/Math.max(1,art.naturalWidth));ctx.drawImage(art,-width/2,-height/2,width,height);}catch(_){}}else if(layer?.type==='text'){let fontSize=displayPct>0?size*displayPct/100:Math.max(6,zw*Math.max(.01,Number(layer.scale||18))/100);ctx.fillStyle=layer.color||'#fff';ctx.font='900 '+fontSize+'px '+JSON.stringify(layer.font||'Impact');if(!(displayPct>0)&&pricedPct>0){const measured=Math.max(1,ctx.measureText(String(layer.value||'')).width),target=size*pricedPct/100;fontSize=Math.max(6,fontSize*(target/measured));ctx.font='900 '+fontSize+'px '+JSON.stringify(layer.font||'Impact');}ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(String(layer.value||''),0,0);}ctx.restore();}return canvas.toDataURL('image/webp',.92);}
  function webAssetUrl(src){const value=String(src||'');return /^https?:\/\//i.test(value)?value:'';}
  async function hydrateAccurateCustomOrderPreviews(){for(const node of root.querySelectorAll('[data-custom-accurate-preview]')){const found=teamOrderLineByIds(node.dataset.customAccuratePreview,node.dataset.lineId),d=found.line?.design_json||{},side=node.dataset.customSide||'front';if(found.line?.item_type!=='custom_design')continue;try{const src=await renderStoredCustomSide(d,side);if(src)node.src=src;}catch(_){}}}
  function orderDetailsText(o){const lines=orderLines(o.id),rows=[`ORDER #${o.order_code||o.id}`,...(idCardNames(lines).length?[`Ordered person: ${orderPersonName(o,lines)}`]:[]),`Account: ${o.metadata?.account?.name||o.customer_name||'Customer'}`,`Account phone: ${o.metadata?.account?.phone||o.phone||''}`,`Recipient: ${o.metadata?.deliveryRecipient?.name||o.customer_name||''}`,`Delivery phone: ${o.metadata?.deliveryRecipient?.phone||o.phone||''}`,`Date: ${new Date(o.created_at).toLocaleString()}`,`Status: ${o.status||''}`,`Order type: ${orderTypeLabel(o)}`,`Delivery: ${o.delivery||''}`,`Payment: ${o.payment||''}`,`Address: ${o.address||''}`,`Total: ${money(o.total||0)}`,...(o.metadata?.redeem?.code?[`Redeem code: ${o.metadata.redeem.code}`,`Discount: -${money(o.metadata.redeem.discount||0)}`,`Before discount: ${money(o.metadata.redeem.subtotal||0)}`]:[]),'','ITEMS'];for(const [i,l] of lines.entries()){rows.push(`${i+1}. ${l.item_name||'Item'} | ${l.item_code||''} | Qty ${Number(l.qty||1)} | ${money(l.item_type==='printable_order'?Number(l.design_json?.totalAmount||0):Number(l.unit_price||0)*Number(l.qty||0))}`);const d=l.design_json||{};if(l.item_type==='custom_design'){rows.push(`   Garment: ${d.garmentType||d.model||''} | Cloth: ${d.materialQuality||''} | Colour: ${d.garmentColor||''} | Print: ${d.printType||''}`);const sizes=Object.entries(d.sizeQuantities||{}).filter(([,q])=>Number(q)>0).map(([sz,q])=>`${sz} x ${q}`).join(', ');if(sizes)rows.push('   Sizes: '+sizes);}if(l.item_type==='jersey_order'&&Array.isArray(d.selectedPrints)&&d.selectedPrints.length){rows.push(`   Fabric: ${d.fabricName||''} | Quality: ${d.quality||''}`);for(const z of d.jerseySizes||[])rows.push(`   Size ${z.size} x ${z.qty} @ ${money(z.rate)}`);for(const v of d.selectedPrints)rows.push(`   Print ${v.name} / ${v.sizeLabel} x ${v.qty}${d.printsPerGarment!==undefined?' per garment':''} @ ${money(v.rate)}`);rows.push(`   Garments ${money(d.garmentTotal||0)} + Prints ${money(d.printsTotal||0)} = ${money(d.totalAmount||0)}`);}if(l.item_type==='printable_order'){rows.push(`   Fabric: ${d.fabricName||''} | Quality: ${d.quality||''}`);for(const z of d.printableSizes||[])rows.push(`   Size ${z.size} x ${z.qty} @ ${money(z.rate||0)}${z.width_cm!==null&&z.width_cm!==undefined?' | Width '+adminInches(z.width_cm)+' in':''}${z.length_cm!==null&&z.length_cm!==undefined?' | Length '+adminInches(z.length_cm)+' in':''}`);for(const v of d.selectedPrints||[])rows.push(`   Print ${v.name} / ${v.sizeLabel||(v.size==='Standard'?'Logo Size':'Name Size')} x ${v.qty}${d.printsPerGarment!==undefined?' per garment':''} @ ${money(v.rate)}`);rows.push(`   Garments ${money(d.garmentTotal||0)} + Prints ${money(d.printsTotal||0)} = ${money(d.totalAmount||0)}`);}if(l.item_type==='team_design'){rows.push(`   Team players: ${(d.roster||[]).length}`);}if(d.kind==='id_card_order'){rows.push('   ID Card variant: '+(d.variantName||''));for(const [i,row] of (d.idCardEntries||[]).entries()){rows.push('   Card '+(i+1)+': '+S.idCardPersonName(d.idCardFields||[],row,i));for(const field of d.idCardFields||[]){const val=row[field.id]||'';rows.push('     '+field.title+': '+(field.type==='image'?(val?'Photo included in order files':'—'):(val||'—')));}}}else if(l.item_type==='uniform_order'){const items=(d.selectedItems||[]);if(items.length){rows.push('   Uniform items: '+items.map(x=>x.name).filter(Boolean).join(' + '));for(const x of items){const sizes=Object.entries(x.sizeQuantities||{}).filter(([,q])=>Number(q)>0).map(([sz,q])=>`${sz} x ${q}`).join(', ');if(sizes)rows.push(`   ${x.name||'Item'} sizes: ${sizes}`);if(x.detailTitle)rows.push('   Title: '+x.detailTitle);if(x.detailDescription)rows.push('   Description: '+x.detailDescription);}}}}return rows.join('\n');}
  function ensurePdfSpace(doc,y,need=12){if(y+need>282){doc.addPage();return 18;}return y;}
  function pdfLink(doc,label,url,y){const target=webAssetUrl(url);if(!target)return y;doc.setFont('helvetica','normal');doc.setFontSize(8);doc.setTextColor(100,17,111);doc.textWithLink(label,14,y,{url:target});doc.setTextColor(0,0,0);return y+5;}
  async function addPdfImage(doc,label,src,x,y,maxW=82,maxH=92){if(!src)return null;try{const im=await sourceToPngData(src),ratio=Math.min(maxW/im.width,maxH/im.height),w=im.width*ratio,h=im.height*ratio;doc.setFont('helvetica','bold');doc.setFontSize(9);doc.text(label,x,y);doc.addImage(im.data,'PNG',x,y+4,w,h);return {width:w,height:h};}catch(_){return null;}}
  async function buildOrderPdf(id){const o=orderById(id);if(!o)throw new Error('Order not found.');const lines=orderLines(o.id),doc=await window.OneLineShippingPdf(idCardDocumentOrder(o,lines),lines);return{doc,order:o,filename:(orderPersonFile(o)||'shipping-label-'+safeFileName(o.order_code||o.id))+'.pdf'};}
  async function buildQuotationPdf(id){
    const order=orderById(id);
    if(!order)throw new Error('Order not found.');
    if(typeof window.OneLineCustomerPdf!=='function')throw new Error('Customer order PDF is unavailable. Refresh and try again.');
    // Exactly the same A4 document generator used for customer Download / Share.
    const lines=orderLines(order.id),doc=await window.OneLineCustomerPdf(idCardDocumentOrder(order,lines),lines);
    return {doc,order,filename:(orderPersonFile(order)?orderPersonFile(order)+'-quotation':'one-line-quotation-'+safeFileName(order.order_code||order.id))+'.pdf'};
  }
  async function shareQuotationPdf(id){
    const built=await buildQuotationPdf(id),blob=built.doc.output('blob');
    if(typeof File!=='undefined'&&navigator.share){
      const file=new File([blob],built.filename,{type:'application/pdf'});
      if(!navigator.canShare||navigator.canShare({files:[file]})){
        await navigator.share({title:'One-Line order '+String(built.order.order_code||built.order.id),files:[file]});
        return true;
      }
    }
    downloadBlob(blob,built.filename);return false;
  }
  async function downloadOrderPdf(id){const built=await buildOrderPdf(id);built.doc.save(built.filename);}
  async function shareOrderPdf(id){const built=await buildOrderPdf(id),blob=built.doc.output('blob'),file=new File([blob],built.filename,{type:'application/pdf'});if(navigator.share&&(!navigator.canShare||navigator.canShare({files:[file]}))){await navigator.share({title:'One-Line order '+String(built.order.order_code||built.order.id),files:[file]});return true;}downloadBlob(blob,built.filename);return false;}
  async function downloadEnquiryPdf(id){
    const e=enquiryById(id);if(!e)throw new Error('Enquiry not found.');if(e.event_type==='team_design_enquiry')return downloadTeamPdf(id);if(!window.jspdf?.jsPDF)throw new Error('PDF tool did not load. Refresh and try again.');
    const p=e.payload||{},u=p.uniformSelection||null,doc=new window.jspdf.jsPDF({unit:'mm',format:'a4'});doc.setFont('helvetica','bold');doc.setFontSize(18);doc.text('One-Line Touch Shopping',14,16);doc.setFontSize(10);doc.text('Customer enquiry',14,22);doc.setFont('helvetica','normal');doc.setFontSize(9);
    const sizeQty=u?.sizeQuantities&&typeof u.sizeQuantities==='object'?Object.entries(u.sizeQuantities).filter(([,q])=>Number(q)>0).map(([sz,q])=>`${sz} × ${q}`).join(', '):u?.size||'',opts=enquiryOptionText(p),uniformLines=u?[`Size quantities: ${sizeQty||'—'}`,`Total requested: ${u.totalQty??'—'}`,`Top stock at enquiry: ${u.top?.availableStock??'—'}`,`Bottom stock at enquiry: ${u.bottom?.availableStock??'—'}`,`Ready now: ${u.readyNowQty??u.completeSetStock??'—'}`,`To make: ${u.productionQty??'—'}`,`Stock verified: ${u.stockVerifiedAt?new Date(u.stockVerifiedAt).toLocaleString():'—'}`]:[];pdfLines(doc,[`Reference: ${String(e.id||'')}`,`Customer: ${e.customers?.name||'Customer'}`,`Mobile: ${e.customers?.phone||''}`,`Submitted: ${new Date(e.created_at).toLocaleString()}`,`Item: ${p.itemTitle||p.title||'Custom Catalogue enquiry'}`,`Category: ${p.categoryName||''}`,`Selected: ${opts||'—'}`,...uniformLines,`Rate: ${p.itemRate!==null&&p.itemRate!==undefined?money(p.itemRate):'Quote'}`,`Description: ${p.itemDescription||p.description||''}`,`Details: ${JSON.stringify(p)}`],25);doc.save('enquiry-'+safeFileName(e.id)+'.pdf');
  }
  async function downloadOrderFiles(id){
    const o=orderById(id);if(!o)throw new Error('Order not found.');if(!window.JSZip)throw new Error('Download tool did not load. Refresh and try again.');const lines=orderLines(o.id),person=orderPersonFile(o,lines);if(person){const {zip,missing}=await buildIdCardOrdersZip([{order:o,lines}]);zip.file(person+'.json',JSON.stringify(orderExportObject(o),null,2));zip.file(person+'.txt',orderDetailsText(o));try{const built=await buildOrderPdf(id);zip.file(built.filename,built.doc.output('blob'));}catch(_){}downloadBlob(await zip.generateAsync({type:'blob'}),person+'.zip');if(missing)throw new Error('Order downloaded; '+missing+' photo(s) unavailable. See MISSING-PHOTOS.txt.');return;}const zip=new window.JSZip();zip.file('order-details.json',JSON.stringify(orderExportObject(o),null,2));zip.file('order-details.txt',orderDetailsText(o));
    try{const built=await buildOrderPdf(id);zip.file(built.filename,built.doc.output('blob'));}catch(_){}
    for(let n=0;n<lines.length;n++){const l=lines[n],d=l.design_json||{},base=String(n+1).padStart(2,'0')+'-'+safeFileName(l.item_name||'item');if(Object.keys(d).length)zip.file(base+'-production-data.json',JSON.stringify(d,null,2));if(l.item_type==='team_design'){const sides=d.design||d;for(const sideName of ['front','back']){const side=sides?.[sideName]||{};for(const kind of ['composite','background']){const src=teamDesignSource(side,kind);if(src)try{zip.file(base+'-'+sideName+'-'+kind+'.png',await sourceBlob(src));}catch(_){}}for(const [i,layer] of (side.layers||[]).entries()){const src=teamLogoSource(layer);if(layer?.type==='image'&&src)try{zip.file(base+'-'+teamLogoDownloadName(layer,sideName,i),await sourceBlob(src));}catch(_){}}}}else if(l.item_type==='custom_design'){for(const sideName of ['front','back']){const src=customFinalSource(d,sideName)||await renderStoredCustomSide(d,sideName);if(src)try{zip.file(base+'-'+sideName+'-final.webp',await sourceBlob(src));}catch(_){}}for(const asset of customImageAssets(d)){try{zip.file(base+'-'+asset.name,await sourceBlob(asset.src));}catch(_){}}}else if(l.item_type==='uniform_order'){
        // Keep the actual saved variant/customer images together with its production JSON and PDF.
        if(d.kind==='id_card_order'){
          const {zip:cardZip}=await buildIdCardOrdersZip([{order:o,lines:[l]}]);zip.file(base+'-id-cards.zip',await cardZip.generateAsync({type:'blob'}));
        }
      const images=[...(d.images||[]),...(d.selectedItems||[]).flatMap(v=>v.images||[])].filter(Boolean);
        for(const [i,src] of [...new Set(images)].entries()){
          try{const blob=await sourceBlob(src),ext=blob.type==='image/png'?'png':blob.type==='image/jpeg'?'jpg':blob.type==='image/webp'?'webp':'bin';zip.file(base+'-variant-image-'+String(i+1).padStart(2,'0')+'.'+ext,blob);}catch(_){}
        }
      }else if(d.artworkUrl){try{zip.file(base+'-artwork',await sourceBlob(d.artworkUrl));}catch(_){}}
    }
    downloadBlob(await zip.generateAsync({type:'blob'}),'order-'+safeFileName(o.order_code||o.id)+'-files.zip');
  }
  async function downloadEnquiryFiles(id){
    const e=enquiryById(id);if(!e)throw new Error('Enquiry not found.');if(e.event_type==='team_design_enquiry')return downloadTeamZip(id);if(!window.JSZip)throw new Error('Download tool did not load. Refresh and try again.');const p=e.payload||{},zip=new window.JSZip();zip.file('enquiry-details.json',JSON.stringify(enquiryExportObject(e),null,2));const images=Array.isArray(p.images)?p.images.filter(Boolean):(p.image?[p.image]:[]);for(let i=0;i<images.length;i++){try{zip.file('item-image-'+(i+1),await sourceBlob(images[i]));}catch(_){}}downloadBlob(await zip.generateAsync({type:'blob'}),'enquiry-'+safeFileName(e.id)+'-files.zip');
  }
  function enquiryOptionText(p){if(String(p?.categoryName||'').toLowerCase().replace(/[-_]+/g,' ').replace(/\s+/g,' ').trim()==='corporate tee shirt'&&p?.jerseySizes){const sizes=Object.entries(p.jerseySizes.sizeQuantities||{}).filter(([,qty])=>Number(qty)>0).map(([size,qty])=>size+' × '+qty).join(', ');return [p.fabricName,p.fabricQuality,sizes&&('Sizes: '+sizes),p.jerseySizes.totalQty&&('Total: '+p.jerseySizes.totalQty+' pcs'),...(p.selectedPrints||[]).map(v=>'Print: '+v.name+' / '+v.sizeLabel+' × '+v.qty)].filter(Boolean).join(' · ');}if(p?.uniformSelection){const rows=Array.isArray(p.uniformSelection.items)?p.uniformSelection.items:[];if(rows.length)return rows.map(x=>x.name+(x.size?' / '+x.size:'')).join(' · ');const u=p.uniformSelection,t=u.top,b=u.bottom,sizeText=u.sizeQuantities&&typeof u.sizeQuantities==='object'?Object.entries(u.sizeQuantities).filter(([,q])=>Number(q)>0).map(([sz,q])=>sz+' × '+q).join(', '):u.size;return [t&&('Top: '+t.name),b&&('Bottom: '+b.name),sizeText&&('Sizes: '+sizeText),u.totalQty&&('Total: '+u.totalQty)].filter(Boolean).join(' · ');}return [p.garmentTypeName,p.fabricName,p.fabricQuality].filter(Boolean).join(' · ');}
  function enquiryDetailModal(e){
    if(!e)return'';const p=e.payload||{},team=e.event_type==='team_design_enquiry',front=p.design?.front||{},back=p.design?.back||{},images=Array.isArray(p.images)?p.images.filter(Boolean):(p.image?[p.image]:[]),opts=enquiryOptionText(p),rate=p.itemRate!==null&&p.itemRate!==undefined?money(p.itemRate):'Quote',u=p.uniformSelection||null;
    const uniformSizeText=u?.sizeQuantities&&typeof u.sizeQuantities==='object'?Object.entries(u.sizeQuantities).filter(([,q])=>Number(q)>0).map(([sz,q])=>sz+' × '+q).join(', '):u?.size||'—';
    const uniformStock=u?'<span><b>Sizes</b>'+esc(uniformSizeText)+'</span><span><b>Total requested</b>'+esc(String(u.totalQty??'—'))+' pcs</span><span><b>Top ready stock</b>'+esc(String(u.top?.availableStock??'—'))+' pcs</span><span><b>Bottom ready stock</b>'+esc(String(u.bottom?.availableStock??'—'))+' pcs</span><span><b>Ready now</b>'+esc(String(u.readyNowQty??u.completeSetStock??'—'))+' sets</span><span><b>To make</b>'+esc(String(u.productionQty??'—'))+' sets</span>':'';
    const body=team?'<div class="team-admin-designs">'+[['front',front],['back',back]].map(([side,d])=>'<div class="team-admin-design-card"><b>'+side+'</b>'+img(teamDesignSource(d),side)+(teamDesignSource(d)?'<button type="button" data-team-download-asset="'+esc(e.id)+'" data-team-side="'+side+'" data-team-kind="composite">Download final</button>':'')+(teamDesignSource(d,'background')?'<button type="button" data-team-download-asset="'+esc(e.id)+'" data-team-side="'+side+'" data-team-kind="background">Download original</button>':'')+'</div>').join('')+'</div><div class="team-admin-roster"><div class="team-admin-roster-head"><h3>Player list</h3><span>'+Number((p.roster||[]).length)+' players</span></div><pre class="detail-roster">'+esc(teamRosterText(p))+'</pre></div>'+teamLogoGallery(front,back,{enquiryId:e.id}):'<div class="detail-enquiry-grid">'+(images.length?'<div class="detail-image-grid">'+images.slice(0,8).map(src=>img(src,p.itemTitle||'Enquiry')).join('')+'</div>':'')+'<div class="detail-kv"><span><b>Item</b>'+esc(p.itemTitle||p.title||'Custom Catalogue')+'</span><span><b>Category</b>'+esc(p.categoryName||'—')+'</span><span><b>Selected</b>'+esc(opts||'—')+'</span><span><b>Rate</b>'+esc(rate)+'</span>'+(Array.isArray(p.selectedPrints)&&p.selectedPrints.length?'<span class="wide"><b>Prints</b>'+p.selectedPrints.map(v=>esc([v.name,v.sizeLabel,'× '+v.qty,'@ '+money(v.rate)].filter(Boolean).join(' · '))).join(' | ')+'</span><span><b>Print subtotal</b>'+money(p.printsTotal||0)+'</span><span><b>Total</b>'+money(p.totalAmount||0)+'</span>':'')+uniformStock+'<span class="wide"><b>Description</b>'+esc(p.itemDescription||p.description||'—')+'</span></div></div>';
    return '<div class="portal-detail-backdrop" data-close-detail><section class="portal-detail-sheet" role="dialog" aria-modal="true"><header class="portal-detail-head"><div><span>ENQUIRY</span><h2>'+esc(team?'Team design':p.itemTitle||p.title||'Custom Catalogue')+'</h2><small>'+esc(e.customers?.name||'Customer')+' · '+esc(e.customers?.phone||'')+' · '+esc(new Date(e.created_at).toLocaleString())+'</small></div><button type="button" class="detail-close" data-close-detail>×</button></header><div class="detail-actions"><button type="button" data-enquiry-pdf="'+esc(e.id)+'">'+I('download')+' PDF</button><button type="button" data-enquiry-json="'+esc(e.id)+'">'+I('download')+' Details</button>'+'<button type="button" data-enquiry-files="'+esc(e.id)+'">'+I('download')+' All files</button>'+(team?'<button type="button" data-team-copy-roster="'+esc(e.id)+'">Copy player list</button>':'')+'</div><div class="portal-detail-body">'+body+'<details class="order-design-raw"><summary>Full saved data</summary><pre>'+esc(JSON.stringify(p,null,2))+'</pre></details></div></section></div>';
  }
  function enquirySectionView(kind){
    const catalogue=kind==='catalogue',eventType=catalogue?'custom_catalog_enquiry':'team_design_enquiry',queryKey=catalogue?'catalogEnquiryQuery':'enquiryQuery',q=String(state[queryKey]||'').trim().toLowerCase();
    const list=state.enquiries.filter(e=>e.event_type===eventType).filter(e=>!q||JSON.stringify([e.customers,e.payload]).toLowerCase().includes(q));
    const selected=enquiryById(state.detailEnquiryId);const selectedHere=selected?.event_type===eventType?selected:null;
    const cards=list.map(e=>{const p=e.payload||{},team=e.event_type==='team_design_enquiry',title=team?'Team design':p.itemTitle||p.title||'Custom Catalogue',summary=team?((p.roster||[]).length+' players'):enquiryOptionText(p)||p.categoryName||'Custom catalogue enquiry';return '<article class="portal-summary-card" data-open-enquiry="'+esc(e.id)+'" tabindex="0"><div class="summary-main"><span>ENQUIRY</span><b>'+esc(title)+'</b><small>'+esc(e.customers?.name||'Customer')+' · '+esc(e.customers?.phone||'')+'</small></div><div class="summary-meta"><b>'+esc(summary)+'</b><small>'+esc(new Date(e.created_at).toLocaleString())+'</small></div><button type="button" class="summary-open" data-open-enquiry="'+esc(e.id)+'">View</button></article>';}).join('');
    const title=catalogue?'Enquiry':'Customisable',tag=catalogue?'CUSTOM CATALOGUE ENQUIRIES':'CUSTOMISABLE REQUESTS',copy=catalogue?'All Custom Catalogue item enquiries appear here. Click one for full details and downloads.':'Team/customisable design requests appear here. Click one for full details and downloads.';
    return '<section class="clean-card compact-portal-section"><div class="panel-head"><div><p class="tag">'+tag+'</p><h1>'+title+'</h1><p>'+copy+'</p></div><button class="ghost-btn" data-action="refresh-data">Refresh</button></div><div class="list-controls compact-controls"><input id="enquirySearch" data-enquiry-kind="'+kind+'" value="'+esc(state[queryKey]||'')+'" placeholder="Search customer, phone or item"><span>'+list.length+' enquir'+(list.length===1?'y':'ies')+'</span></div><div class="portal-summary-list">'+(cards||'<div class="empty-admin">No matching enquiries.</div>')+'</div></section>'+enquiryDetailModal(selectedHere);
  }
  function customisableView(){return enquirySectionView('customisable');}
  function catalogEnquiriesView(){return enquirySectionView('catalogue');}
  async function downloadTeamPdf(id){const e=teamEnquiryById(id);if(!e)throw new Error('Enquiry not found.');await createTeamPdf(e.payload||{},{code:String(e.id),name:e.customers?.name,phone:e.customers?.phone,created:e.created_at},'team-enquiry-'+e.id+'.pdf');}
  async function downloadTeamZip(id){
    const e=teamEnquiryById(id);if(!e)throw new Error('Enquiry not found.');if(!window.JSZip)throw new Error('Download tool did not load. Refresh and try again.');
    const zip=new window.JSZip();zip.file('player-list.tsv',teamRosterText(e.payload||{}));zip.file('design.json',JSON.stringify(e.payload||{},null,2));
    for(const [side,d] of Object.entries(e.payload?.design||{})){for(const kind of ['composite','background']){const src=teamDesignSource(d,kind);if(src){const im=await sourceToPngData(src);zip.file(side+'-'+kind+'.png',im.data.split(',')[1],{base64:true});}}for(const [i,layer] of (d.layers||[]).entries()){if(layer.type==='image'&&teamLogoSource(layer))zip.file(teamLogoDownloadName(layer,side,i),await sourceBlob(teamLogoSource(layer)));}}
    downloadBlob(await zip.generateAsync({type:'blob'}),'team-enquiry-'+id+'.zip');
  }
  async function createTeamPdf(d,customer,filename){
    if(!window.jspdf?.jsPDF)throw new Error('PDF tool did not load. Refresh and try again.');
    const front=d.design?.front||d.front||{},back=d.design?.back||d.back||{},rows=d.roster||[],doc=new window.jspdf.jsPDF({unit:'mm',format:'a4'});
    doc.setFont('helvetica','bold');doc.setFontSize(18);doc.text('One-Line Touch Shopping',14,16);doc.setFont('helvetica','normal');doc.setFontSize(9);doc.text('Team design / Reference: '+String(customer.code||''),14,23);doc.text('Customer: '+String(customer.name||'')+'   Mobile: '+String(customer.phone||''),14,29);doc.text('Submitted: '+new Date(customer.created).toLocaleString(),14,35);
    let x=14;for(const [label,src] of [['Front final design',teamDesignSource(front)],['Back final design',teamDesignSource(back)]]){if(!src)continue;const im=await sourceToPngData(src),ratio=Math.min(86/im.width,96/im.height);doc.setFontSize(10);doc.text(label,x,44);doc.addImage(im.data,'PNG',x,48,im.width*ratio,im.height*ratio);x+=96;}
    doc.addPage();doc.setFontSize(16);doc.text('Player list',14,16);doc.setFontSize(9);let y=25;for(let i=0;i<rows.length;i++){if(y>282){doc.addPage();y=18;}doc.text(String(i+1),14,y);doc.text(String(rows[i].name||'').slice(0,44),25,y);doc.text(String(rows[i].number||''),125,y);doc.text(String(rows[i].size||''),165,y);y+=7;}doc.save(filename);
  }

  function stockRows(){
    const rows=[];
    state.products.forEach(p=>{
      const base={name:p.name,code:p.code||'',itemBarcode:p.barcode||'',category:p.category||'',subcategory:p.subcategory||'',image:p.image||p.images?.[0]||''};
      if(p.variants?.length)p.variants.forEach(v=>rows.push({...base,kind:'product-variant',id:v.id,variantBarcode:v.barcode||'',option:[v.color,v.size].filter(Boolean).join(' · ')||'Option',stock:Number(v.stock||0)}));
      else rows.push({...base,kind:'product',id:p.id,variantBarcode:'',option:'Simple product',stock:Number(p.stock||0)});
    });
    // Catalogue variants are tracked in fabric_options.uniform_config; keep
    // every size distinct, and use the same item/variant/size IDs as checkout.
    state.customCatalogItems.filter(item=>item.active!==false&&!isIdCardItem(item)).forEach(item=>{
      const config=item.fabric_options?.uniform_config;
      if(!config||typeof config!=='object')return;
      const category=state.customCatalogCategories.find(c=>String(c.id)===String(item.category_id));
      [...(config.top||[]),...(config.bottom||[]),...(config.items||[])].filter(v=>v&&v.enabled!==false).forEach(variant=>{
        (variant.sizes||[]).forEach(size=>{
          if(!size||!String(size.size||'').trim()||size.stock===undefined||size.stock===null)return;
          const stock=Math.max(0,Math.floor(Number(size.stock)));
          if(!Number.isFinite(stock))return;
          const name=String(size.size).trim(),vid=String(variant.id||'');
          if(!vid)return;
          rows.push({kind:'custom-size',id:[item.id,vid,name].join('|'),itemId:item.id,variantId:vid,size:name,
            name:item.title||'Catalogue item',code:item.display_id||config.display_id||'',
            category:category?.name||'Catalogue',subcategory:category?.catalogue_section==='ready'?'Ready Made':'Custom Catalogue',
            itemBarcode:'',variantBarcode:'',option:[variant.name,name].filter(Boolean).join(' · '),
            image:(variant.images||[])[0]||(item.images||[])[0]||'',stock,unlimited:size.unlimited===true});
        });
      });
    });
    // Printable stock uses the category's editor mode, not its display name.
    // This includes renamed/custom printable categories such as Ready Items.
    // Only staff uses these rows; admin +/- remains unchanged.
    if(requested==='staff')state.customCatalogItems.filter(item=>{
      return item.active!==false&&!isIdCardItem(item)&&!isCorporateTeeCategory(item.category_id)&&isPrintableCategory(item.category_id);
    }).forEach(item=>{
      const category=state.customCatalogCategories.find(c=>String(c.id)===String(item.category_id));
      const sizes=Array.isArray(item.fabric_options?.sportswear_sizes)?item.fabric_options.sportswear_sizes:[];
      sizes.forEach(size=>{
        const label=String(typeof size==='string'?size:size?.size||'').trim();
        if(!label||typeof size==='string')return;
        const unlimited=size.unlimited===true||size.stock===null||size.stock===undefined||size.stock==='';
        const stock=unlimited?0:Number(size.stock);
        if(!unlimited&&(!Number.isSafeInteger(stock)||stock<0))return;
        rows.push({kind:'printable-size',id:[item.id,label].join('|'),itemId:item.id,size:label,
          name:item.title||'Ready Stock Printable',code:item.display_id||'',category:category?.name||'Ready Stock Printable Items',
          subcategory:'Ready Stock',itemBarcode:'',variantBarcode:'',option:label,
          image:item.card_image_url||item.images?.[0]||'',stock,unlimited});
      });
    });
    return rows;
  }
  function stockView(){
    const q=state.query.trim().toLowerCase();
    // Staff use a search-only desk: an empty search never renders inventory rows.
    if(requested==='staff'){
      const rows=q?stockRows().filter(r=>itemSearchMatches([r.name,r.code,r.itemBarcode,r.variantBarcode,r.option,r.category,r.subcategory].join(' ').toLowerCase(),q)):[];
      const receiving=state.staffStockMode==='add';
      const title=receiving?'Add Stock':'Mark as Sold';
      const description=receiving?'Received quantities are ADDED to the current stock.':'Sold quantities are DEDUCTED from the current stock.';
      const resultMarkup=rows.map(r=>{
        const unavailable=r.unlimited||(!receiving&&r.stock<1),max=receiving?10000:Math.min(10000,r.stock);
        const stockLabel=r.unlimited?'Unlimited':String(r.stock),buttonLabel=r.unlimited?'Unlimited stock':(!receiving&&r.stock<1?'Out of stock':title);
        return '<article class="staff-stock-item" data-staff-stock-row="'+esc(r.id)+'">'
          +'<div class="staff-stock-item-photo">'+img(r.image,r.name)+'</div>'
          +'<div class="staff-stock-main"><b>'+esc(r.name)+'</b><strong class="staff-stock-option">'+esc(r.option)+'</strong><small>'+esc([r.code,r.variantBarcode||r.itemBarcode,r.category,r.subcategory].filter(Boolean).join(' · '))+'</small></div>'
          +'<div class="staff-stock-count"><small>Current stock</small><strong class="'+(!r.unlimited&&r.stock<=5?'low':'')+'">'+stockLabel+'</strong></div>'
          +'<div class="staff-sold-action"><div class="staff-stock-qty-block"><span class="staff-stock-qty-label">Quantity</span><div class="staff-stock-quantity">'
          +'<button type="button" class="staff-stock-minus" data-stock-minus="'+esc(r.id)+'" aria-label="Decrease quantity for '+esc(r.name)+'" '+(unavailable?'disabled':'')+'>−</button>'
          +'<input aria-label="'+(receiving?'Quantity to add':'Quantity sold')+' for '+esc(r.name)+'" type="number" inputmode="numeric" min="1" max="'+max+'" step="1" value="1" data-stock-amount="'+esc(r.id)+'" '+(unavailable?'disabled':'')+'>'
          +'<button type="button" class="staff-stock-plus" data-stock-plus="'+esc(r.id)+'" aria-label="Increase quantity for '+esc(r.name)+'" '+(unavailable?'disabled':'')+'>+</button>'
          +'</div></div><button type="button" class="staff-stock-confirm '+(receiving?'is-receiving':'is-selling')+'" data-stock-submit="'+esc(r.id)+'" '+(unavailable?'disabled':'')+'>'+buttonLabel+'</button></div>'
          +'</article>';
      }).join('');
      return '<section class="clean-card staff-stock-card">'
        +'<div class="panel-head staff-stock-head"><div><p class="tag">STAFF INVENTORY</p><h1>'+title+'</h1><p>'+description+'</p></div>'
        +'<button type="button" class="staff-stock-top-add" data-action="toggle-stock-mode" aria-label="Switch to '+(receiving?'Mark as Sold':'Add Stock')+'">'+I(receiving?'check':'plus')+' '+(receiving?'Mark as Sold':'Add Stock')+'</button></div>'
        +'<div class="staff-stock-mode-note '+(receiving?'is-receiving':'is-selling')+'" role="status">'+(receiving?'Receiving mode — quantities increase.':'Selling mode — quantities decrease.')+' Every change needs your confirmation.</div>'
        +'<div class="list-controls staff-stock-search"><label class="staff-stock-search-field"><span>Find an item or size</span><input id="stockSearch" type="search" value="'+esc(state.query)+'" placeholder="Search name, code, barcode, size…" aria-label="Search stock items" autocomplete="off"></label>'+(q?'<span class="staff-stock-results">'+rows.length+' result'+(rows.length===1?'':'s')+'</span>':'')+'</div>'
        +(q?'<div class="staff-stock-list">'+(rows.length?resultMarkup:'<div class="empty-admin">No matching item or size. Try another name or code.</div>')+'</div>':'<p class="staff-search-hint">Search for a product or size to '+(receiving?'add received stock.':'mark sold stock.')+'</p>')
        +'</section>';
    }
    const rows=stockRows().filter(r=>!q||[r.name,r.code,r.itemBarcode,r.variantBarcode,r.option,r.category,r.subcategory].join(' ').toLowerCase().includes(q));
    return '<section class="clean-card"><div class="panel-head"><div><p class="tag">LIVE INVENTORY</p><h1>Stock desk</h1><p>Admin adjustments are written to stock movement history.</p></div></div><div class="list-controls"><input id="stockSearch" type="search" value="'+esc(state.query)+'" placeholder="Search name, code, barcode, colour or size"></div><div class="stock-table"><div class="stock-row head"><span>Item</span><span>Option</span><span>Stock</span><span>Adjust</span></div>'+rows.map(r=>'<div class="stock-row"><span><b>'+esc(r.name)+'</b><small>'+esc([r.code,r.variantBarcode||r.itemBarcode].filter(Boolean).join(' · '))+'</small></span><span>'+esc(r.option)+'</span><strong class="'+(!r.unlimited&&r.stock<=5?'low':'')+'">'+(r.unlimited?'Unlimited':r.stock)+'</strong><span class="stock-adjust">'+(r.unlimited?'<small>Stock not tracked</small>':'<input type="number" min="1" value="1" data-stock-amount="'+esc(r.id)+'"><button data-stock-change="'+esc(r.id)+'" data-kind="'+r.kind+'" data-sign="1">+</button><button data-stock-change="'+esc(r.id)+'" data-kind="'+r.kind+'" data-sign="-1">−</button>')+'</span></div>').join('')+'</div></section>';
  }
  function orderLines(id){return (state.view==='idCardOrders'?state.idCardOrderItems:state.orderItems).filter(i=>String(i.order_id)===String(id));}
  function teamOrderLineByIds(orderId,lineId){return {order:state.orders.find(o=>String(o.id)===String(orderId)),line:state.orderItems.find(i=>String(i.id)===String(lineId)&&String(i.order_id)===String(orderId))};}
  async function downloadTeamOrderPdf(orderId,lineId){
    const {order:o,line:l}=teamOrderLineByIds(orderId,lineId);if(!o||!l)throw new Error('Team order not found.');
    // Dedicated Team PDF includes front/back artwork and the complete player-size list.
    const d=l.design_json||{};
    await createTeamPdf(d,{code:o.order_code||o.id,name:o.customer_name||'',phone:o.phone||'',created:o.created_at},'team-order-'+safeFileName(o.order_code||o.id)+'.pdf');
  }
  // Order photo comes from the saved line snapshot, not the current product table.
  function savedOrderItemImage(line){
    const d=line?.design_json||{},selected=(d.selectedItems||[]).flatMap(v=>v.images||[]);
    return selected.find(Boolean)||(d.images||[]).find(Boolean)||d.cardImage||d.frontCompositeUrl||d.design?.front?.compositeUrl||d.front?.compositeUrl||'';
  }
  function customOrderDesignHtml(line,order){
    const d=line?.design_json;if(!d)return'';
    if(d.kind==='id_card_order'){const fields=d.idCardFields||[],rows=d.idCardEntries||[],photoNames=S.idCardPhotoFileNames(fields,rows);return '<details class="custom-order-design id-card-order-admin" open><summary>ID Card order · '+rows.length+' card(s)</summary><div class="custom-order-design-meta"><span><b>Variant</b>'+esc(d.variantName||'—')+'</span><span><b>Rate per card</b>'+money(d.unitRate||0)+'</span><span><b>Total</b>'+money(d.totalAmount||0)+'</span></div><div class="id-card-order-table"><table><thead><tr><th>Ordered person</th>'+fields.map(f=>'<th>'+esc(f.title)+'</th>').join('')+'</tr></thead><tbody>'+rows.map((row,i)=>'<tr><td>'+(i+1)+' · '+esc(S.idCardPersonName(fields,row,i))+'</td>'+fields.map(f=>{const value=row[f.id]||'';return '<td>'+(f.type==='image'&&S.idCardPhoto(value)?'<img loading="lazy" src="'+esc(value)+'" alt="'+esc(f.title)+'"><a download="'+esc(photoNames[i][f.id]+'.jpg')+'" href="'+esc(value)+'">Download</a>':f.type==='image'&&S.idCardPhotoRef(value)?'<img loading="lazy" data-id-card-admin-path="'+esc(S.idCardPhotoRef(value))+'" alt="'+esc(f.title)+'"><button type="button" class="ghost-btn" data-id-card-download="'+esc(value)+'" data-id-card-name="'+esc(photoNames[i][f.id]+'.jpg')+'">Download</button>':esc(value||'—'))+'</td>';}).join('')+'</tr>').join('')+'</tbody></table></div></details>';}
    if(line.item_type==='uniform_order'){const items=d.selectedItems||[],images=(items.flatMap(x=>x.images||[]).filter(Boolean).length?items.flatMap(x=>x.images||[]).filter(Boolean):(d.images||[]).filter(Boolean)).filter((x,i,a)=>a.indexOf(x)===i);return '<details class="custom-order-design uniform-order-design" open><summary>'+esc(d.catalogueSection==='ready'?'Ready Made order':d.categoryMode==='uniform'||(!d.categoryMode&&/uniform/i.test(d.categoryName||''))?'Uniform order':'Custom Catalogue order')+'</summary><div class="custom-order-design-meta"><span class="wide"><b>Selected items</b>'+esc(items.map(x=>x.name).filter(Boolean).join(' + ')||'—')+'</span><span><b>Total pieces</b>'+Number(d.totalPieces||line.qty||0)+'</span></div><div class="uniform-order-size-admin">'+items.flatMap(item=>Object.entries(item.sizeQuantities||{}).filter(([,q])=>Number(q)>0).map(([size,qty])=>{const snapshot=(item.sizeStocks||[]).find(x=>String(x.size)===String(size)),stock=snapshot?.stock;return '<span><b>'+esc((item.name||'Item')+' · '+size)+'</b><strong>× '+Number(qty||0)+'</strong><small>'+(stock===undefined||snapshot?.unlimited?'':esc(String(stock))+' stock at order')+'</small></span>';})).join('')+'</div>'+(images.length?'<div class="team-admin-logo-grid uniform-order-images">'+images.map((src,i)=>'<article class="team-admin-logo-card"><div class="team-admin-logo-preview">'+img(src,i===0?'Uniform card image':'Uniform option image')+'</div><div class="team-admin-logo-copy"><b>'+(i===0?'Card image':'Option image '+i)+'</b><a href="'+esc(src)+'" target="_blank" rel="noopener">Open image</a></div></article>').join('')+'</div>':'')+'<details class="order-design-raw"><summary>Order data</summary><pre>'+esc(JSON.stringify(d,null,2))+'</pre></details></details>';}
    if(line.item_type==='team_design'){const front=d.design?.front||d.front||{},back=d.design?.back||d.back||{},rows=d.roster||[],frontSrc=teamDesignSource(front),backSrc=teamDesignSource(back),logos=teamLogoGallery(front,back,{orderId:order?.id||'',lineId:line.id||''});return '<details class="team-order-design custom-order-design" open><summary>Team enquiry · '+rows.length+' player'+(rows.length===1?'':'s')+'</summary><div class="team-order-design-actions"><button type="button" data-team-order-pdf="'+esc(order?.id||'')+'" data-line-id="'+esc(line.id||'')+'">'+I('download')+' Download full PDF</button></div><div class="team-order-design-grid"><div class="team-admin-designs"><div class="team-admin-design-card"><b>Front final design</b>'+(frontSrc?'<img src="'+esc(frontSrc)+'" alt="Front final team design"><button type="button" data-team-order-asset="'+esc(order?.id||'')+'" data-line-id="'+esc(line.id||'')+'" data-team-side="front" data-team-kind="composite">Download front</button>':'<span>No front preview</span>')+'</div><div class="team-admin-design-card"><b>Back final design</b>'+(backSrc?'<img src="'+esc(backSrc)+'" alt="Back final team design"><button type="button" data-team-order-asset="'+esc(order?.id||'')+'" data-line-id="'+esc(line.id||'')+'" data-team-side="back" data-team-kind="composite">Download back</button>':'<span>No back preview</span>')+'</div></div><div class="team-admin-roster"><div class="team-admin-roster-head"><h3>Player list</h3><span>Saved with this order</span></div><div class="team-admin-roster-scroll"><table><thead><tr><th>#</th><th>Name</th><th>Number</th><th>Size</th></tr></thead><tbody>'+rows.map((r,i)=>'<tr><td>'+(i+1)+'</td><td>'+esc(r.name||'')+'</td><td>'+esc(r.number||'')+'</td><td>'+esc(r.size||'')+'</td></tr>').join('')+'</tbody></table></div></div></div>'+logos+'<details class="order-design-raw"><summary>Production data</summary><pre>'+esc(JSON.stringify(d,null,2))+'</pre></details></details>';}
    if(line.item_type==='product'){const picture=(d.images||[])[0]||d.cardImage||'';return picture?'<div class="team-admin-logo-grid"><div class="team-admin-logo-card"><div class="team-admin-logo-preview">'+img(picture,line.item_name||'Ordered product')+'</div><div class="team-admin-logo-copy"><b>Exact product image at checkout</b></div></div></div>':'';}
    if(line.item_type==='jersey_order'&&Array.isArray(d.selectedPrints)&&d.selectedPrints.length){return '<section class="printable-admin-order-info"><h3>Corporate Tee Shirt · full specifications</h3><div class="custom-order-design-meta"><span><b>Fabric</b>'+esc(d.fabricName||'—')+'</span><span><b>Quality</b>'+esc(d.quality||'—')+'</span><span><b>Garments</b>'+money(d.garmentTotal||0)+'</span><span><b>Prints</b>'+money(d.printsTotal||0)+'</span><span><b>Total</b>'+money(d.totalAmount||0)+'</span></div><h4>Sizes &amp; quantities</h4><div>'+(d.jerseySizes||[]).map(v=>'<p>'+esc(v.size)+' × '+Number(v.qty||0)+' · '+money(v.rate||0)+'</p>').join('')+'</div><h4>Selected prints</h4><div>'+d.selectedPrints.map(v=>'<p>'+esc(v.name)+' / '+esc(v.sizeLabel||'')+' × '+Number(v.qty||0)+' @ '+money(v.rate||0)+'</p>').join('')+'</div><details class="order-design-raw"><summary>Production data</summary><pre>'+esc(JSON.stringify(d,null,2))+'</pre></details></section>';}
    if(line.item_type==='printable_order'){const sizes=(d.printableSizes||[]),prints=(d.selectedPrints||[]);return '<section class="printable-admin-order-info"><h3>Printable item · full specifications</h3><div class="custom-order-design-meta"><span><b>Fabric</b>'+esc(d.fabricName||'—')+'</span><span><b>Quality</b>'+esc(d.quality||'—')+'</span><span><b>Garment subtotal</b>'+money(d.garmentTotal||0)+'</span><span><b>Print subtotal</b>'+money(d.printsTotal||0)+'</span><span><b>Total</b>'+money(d.totalAmount||0)+'</span></div><h4>Sizes & quantity</h4><div>'+sizes.map(v=>'<p>'+esc(v.size)+' × '+Number(v.qty||0)+' · '+money(v.rate||0)+(v.width_cm!==null&&v.width_cm!==undefined?' · Width '+esc(adminInches(v.width_cm))+' in':'')+(v.length_cm!==null&&v.length_cm!==undefined?' · Length '+esc(adminInches(v.length_cm))+' in':'')+'</p>').join('')+'</div><h4>Selected prints</h4><div>'+(prints.length?prints.map(v=>'<p>'+esc(v.name)+' / '+esc(v.sizeLabel||(v.size==='Standard'?'Name / Logo Size':'Large Size'))+' × '+Number(v.qty||0)+' @ '+money(v.rate||0)+'</p>').join(''):'<p>No prints added</p>')+'</div><details class="order-design-raw"><summary>Production data</summary><pre>'+esc(JSON.stringify(d,null,2))+'</pre></details></section>'; }if(line.item_type!=='custom_design')return '<details class="order-design-raw"><summary>Design / roster</summary><pre>'+esc(JSON.stringify(d,null,2))+'</pre></details>';
    const faces=S.designedSurfaces?.(d)||[],sizes=Object.entries(d.sizeQuantities||{}).filter(([,qty])=>Number(qty)>0).map(([size,qty])=>size+' × '+qty).join(' · '),front=customFinalSource(d,'front'),back=customFinalSource(d,'back'),assets=customImageAssets(d);
    const finalHtml='<div class="custom-final-designs team-admin-designs">'+[['front',front],['back',back]].map(([side,src])=>'<div class="team-admin-design-card"><b>'+side.charAt(0).toUpperCase()+side.slice(1)+' final ordered item</b>'+'<img src="'+esc(S.cdnImageUrl(src||((side==='back'?(d.garmentBackImage||d.garmentImage):d.garmentImage)||'assets/product-placeholder.svg')))+'" alt="'+side+' final ordered item" data-custom-accurate-preview="'+esc(order?.id||'')+'" data-line-id="'+esc(line.id||'')+'" data-custom-side="'+side+'">'+'<button type="button" data-custom-final-download="'+esc(order?.id||'')+'" data-line-id="'+esc(line.id||'')+'" data-custom-side="'+side+'">Download '+side+'</button></div>').join('')+'</div>';
    const assetHtml=assets.length?'<section class="team-admin-logo-assets custom-upload-assets"><div class="team-admin-logo-head"><h3>Customer uploaded images</h3><span>Separate production files</span></div><div class="team-admin-logo-grid">'+assets.map(a=>'<article class="team-admin-logo-card"><div class="team-admin-logo-preview">'+img(a.src,'Customer uploaded image')+'</div><div class="team-admin-logo-copy"><b>'+esc(a.layer.originalName||('Image '+(a.index+1)))+'</b><small>'+esc(a.side.replace('Sleeve',' sleeve'))+'</small><button type="button" data-custom-layer-download="'+esc(order?.id||'')+'" data-line-id="'+esc(line.id||'')+'" data-custom-side="'+esc(a.side)+'" data-custom-layer-index="'+a.index+'">Download image</button></div></article>').join('')+'</div></section>':'';
    return '<details class="custom-order-design" open><summary>Exact customer customization</summary><div class="custom-order-design-meta"><span><b>Garment</b>'+esc(d.garmentType||d.model||'Custom')+'</span><span><b>Cloth</b>'+esc(d.materialQuality||'Budget')+'</span><span><b>Colour</b>'+esc(d.garmentColor||'—')+'</span><span><b>Print</b>'+esc(d.printType||'—')+'</span><span class="wide"><b>Sizes</b>'+esc(sizes||'—')+'</span></div>'+finalHtml+assetHtml+'<details class="order-design-raw"><summary>Production data</summary><pre>'+esc(JSON.stringify(d,null,2))+'</pre></details></details>';
  }
  function orderPhoneContact(raw,label){
    const shown=String(raw||'').trim(),digits=shown.replace(/\D/g,'');
    if(digits.length<7||digits.length>15)return esc(shown||'—');
    const international=digits.length===10?'91'+digits:digits;
    const telephone='+'+international;
    return '<span class="order-phone-contact">'+
      '<button type="button" class="order-phone-number" data-order-phone-toggle aria-expanded="false" aria-label="Contact '+esc(label)+' '+esc(shown)+'">'+esc(shown)+'</button>'+
      '<span class="order-phone-options" hidden><a href="tel:'+esc(telephone)+'" aria-label="Call '+esc(shown)+'">'+I('phone')+' Call</a>'+
      '<a href="https://wa.me/'+esc(international)+'" target="_blank" rel="noopener noreferrer" aria-label="WhatsApp '+esc(shown)+'">WhatsApp</a></span></span>';
  }
  function orderDetailModal(o){
    if(!o)return'';const statuses=['Confirmed','Processing','Ready','Dispatched','Completed','Cancelled'],lines=orderLines(o.id);
    return '<div class="portal-detail-backdrop" data-close-detail><section class="portal-detail-sheet order-detail-sheet" role="dialog" aria-modal="true"><header class="portal-detail-head"><div><span>ORDER #'+esc(o.order_code)+' · '+esc(orderTypeLabel(o))+'</span><h2>'+esc(orderPersonName(o,lines))+'</h2><small>'+esc(o.phone||'')+' · '+esc(new Date(o.created_at).toLocaleString())+'</small></div><button type="button" class="detail-close" data-close-detail>×</button></header><div class="detail-actions"><button type="button" data-order-pdf="'+esc(o.id)+'">'+I('download')+' PDF</button><button type="button" data-order-share-pdf="'+esc(o.id)+'">'+I('share')+' Share PDF</button><button type="button" data-order-share-quotation="'+esc(o.id)+'">'+I('share')+' Share Quotation</button><button type="button" data-order-json="'+esc(o.id)+'">'+I('download')+' Full details</button><button type="button" data-order-files="'+esc(o.id)+'">'+I('download')+' All files</button></div><div class="portal-detail-body"><div class="order-detail-customer">'+(idCardNames(lines).length?'<span><b>Ordered person</b>'+esc(orderPersonName(o,lines))+'</span>':'')+'<span><b>Account owner</b>'+esc((state.customers||[]).find(c=>String(c.id)===String(o.customer_id))?.name||o.metadata?.account?.name||(o.customer_id?o.customer_name:'')||'—')+'</span><span><b>Account phone</b>'+orderPhoneContact((state.customers||[]).find(c=>String(c.id)===String(o.customer_id))?.phone||o.metadata?.account?.phone||o.phone,'Account phone')+'</span><span><b>Delivery recipient</b>'+esc(o.metadata?.deliveryRecipient?.name||o.customer_name||'—')+'</span><span><b>Delivery phone</b>'+orderPhoneContact(o.metadata?.deliveryRecipient?.phone||o.phone,'Delivery phone')+'</span><span><b>Delivery address</b>'+esc(o.metadata?.deliveryRecipient?.address||o.address||'—')+'</span><span><b>Total</b>'+money(o.total||0)+'</span>'+(o.metadata?.redeem?.code?'<span><b>Redeem</b>'+esc(o.metadata.redeem.code)+' · −'+money(o.metadata.redeem.discount||0)+'</span>':'')+(o.metadata?.remarks?'<span class="order-remarks"><b>Remarks</b>'+esc(o.metadata.remarks)+'</span>':'')+'<span><b>Delivery</b>'+esc(o.delivery||'—')+'</span><span><b>Payment</b>'+esc(o.payment||'—')+'</span><span><b>Address</b>'+esc(o.address||'—')+'</span><div class="order-expected-delivery"><label><b>Expected delivery date</b><input type="date" data-expected-date-input="'+esc(o.id)+'" value="'+esc(o.metadata?.expected_delivery_date||'')+'" disabled></label><button type="button" data-order-delivery-save="'+esc(o.id)+'">Edit</button></div><label><b>Status</b><select data-order-status="'+esc(o.id)+'">'+statuses.map(s=>'<option '+(o.status===s?'selected':'')+'>'+s+'</option>').join('')+'</select></label></div><div class="order-detail-lines">'+lines.map(l=>'<article class="order-detail-line"><div class="order-detail-line-head">'+(savedOrderItemImage(l)?'<img class="historical-order-line-image" src="'+esc(S.cdnImageUrl(savedOrderItemImage(l)))+'" alt="Ordered item photo" loading="lazy">':'')+'<div><b>'+esc(l.item_name)+'</b><small>'+esc([l.item_code,l.color,l.size,orderLineLabel(l)].filter(Boolean).join(' · '))+'</small></div><span>× '+Number(l.qty||1)+'</span><strong>'+money(l.item_type==='printable_order'?Number(l.design_json?.totalAmount||0):Number(l.unit_price||0)*Number(l.qty||0))+'</strong></div>'+customOrderDesignHtml(l,o)+'</article>').join('')+'</div><details class="order-design-raw"><summary>Full order data</summary><pre>'+esc(JSON.stringify(orderExportObject(o),null,2))+'</pre></details></div></section></div>';
  }
  // A separate admin-only inbox reads confirmed order lines from the database,
  // rather than the recent-order feed or any customer's unsubmitted draft.
  const isIdCardOrderLine=line=>line?.design_json?.kind==='id_card_order';
  function idCardOrderItemKey(line){
    const d=line.design_json||{};
    return d.itemId?'id:'+String(d.itemId):'legacy:'+String(line.item_code||d.itemTitle||line.item_name||'ID Card');
  }
  function idCardOrderItemTitle(line){
    const d=line.design_json||{},current=state.customCatalogItems.find(i=>String(i.id)===String(d.itemId));
    return String(current?.title||d.itemTitle||line.item_name||'ID Card');
  }
  function idCardOrderGroups(){
    const groups=new Map();
    for(const line of state.idCardOrderItems){
      const key=idCardOrderItemKey(line);
      if(!groups.has(key))groups.set(key,{key,title:idCardOrderItemTitle(line),code:line.item_code||'',orderIds:new Set(),cards:0});
      const g=groups.get(key);g.orderIds.add(String(line.order_id));g.cards+=Number(line.qty||0);
    }
    return [...groups.values()].sort((a,b)=>a.title.localeCompare(b.title)||a.code.localeCompare(b.code)||a.key.localeCompare(b.key));
  }
  function receivedOrderCompare(a,b){
    const at=Date.parse(a?.created_at||'')||0,bt=Date.parse(b?.created_at||'')||0;
    return bt-at||String(b?.id||'').localeCompare(String(a?.id||''));
  }
  function receivedOrderNumber(n){return String(n).padStart(2,'0');}
  function receivedOrderLabel(n){return '<strong class="order-received-number" aria-label="Received order number '+n+'">'+receivedOrderNumber(n)+'</strong> · ';}
  function numberedIdCardSelection(records){
    return [...records].sort((a,b)=>receivedOrderCompare(a.order,b.order)).map((record,index,all)=>({...record,number:all.length-index}));
  }
  function idCardOrderSelection(filter=state.idCardOrderFilter){
    const byOrder=new Map();
    for(const line of state.idCardOrderItems){
      if(filter!=='All'&&idCardOrderItemKey(line)!==filter)continue;
      const id=String(line.order_id);if(!byOrder.has(id))byOrder.set(id,[]);byOrder.get(id).push(line);
    }
    return numberedIdCardSelection(state.idCardOrders.flatMap(order=>{const lines=byOrder.get(String(order.id));return lines?.length?[{order,lines}]:[];}));
  }
  function idCardOrdersView(){
    const groups=idCardOrderGroups(),selection=idCardOrderSelection(),cards=selection.reduce((sum,r)=>sum+r.lines.reduce((n,l)=>n+Number(l.qty||0),0),0);
    const busy=state.idCardOrdersLoading,ready=state.idCardOrdersLoaded&&!state.idCardOrdersError;
    const items=selection.map(({order:o,lines,number})=>{
      const pieces=lines.reduce((n,l)=>n+Number(l.qty||0),0),total=lines.reduce((n,l)=>n+Number(l.unit_price||0)*Number(l.qty||0),0);
      return '<article class="portal-summary-card order-inbox-card" data-open-order="'+esc(o.id)+'"><div class="summary-main"><span>'+receivedOrderLabel(number)+'#'+esc(o.order_code||o.id)+' · ID Card</span><b>'+esc(orderPersonName(o,lines))+'</b><small>'+esc(o.phone||'')+'</small><div class="id-card-order-line-names">'+lines.map(l=>'<small>'+esc(l.design_json?.itemTitle||l.item_name||'ID Card')+' · '+esc(l.design_json?.variantName||'Variant')+' × '+Number(l.qty||0)+'</small>').join('')+'</div></div><div class="summary-meta"><b>'+pieces+' card'+(pieces===1?'':'s')+'</b><small>'+esc(new Date(o.created_at).toLocaleString())+'</small></div><div class="summary-status"><b>'+money(total)+'</b><span>'+esc(o.status||'Confirmed')+'</span></div><button type="button" class="summary-open" data-open-order="'+esc(o.id)+'">View details</button></article>';
    }).join('');
    return '<section class="clean-card compact-portal-section unified-order-inbox id-card-orders-inbox"><div class="panel-head"><div><p class="tag">ID CARD PRODUCTION</p><h1>ID Card Orders</h1><p>All received ID card orders, grouped and exportable by catalogue item.</p></div><button class="ghost-btn" data-action="refresh-data" '+(busy?'disabled':'')+'>Refresh</button></div><div class="id-card-order-toolbar"><label><span>Filter by item</span><select id="idCardOrderFilter" '+(!ready?'disabled':'')+'><option value="All">All ID card items</option>'+groups.map(g=>'<option value="'+esc(g.key)+'" '+(state.idCardOrderFilter===g.key?'selected':'')+'>'+esc(g.title+(g.code?' · '+g.code:'')+' ('+g.orderIds.size+' orders)')+'</option>').join('')+'</select></label><button type="button" class="submit-small" data-action="download-id-card-orders" '+(!ready||busy||!selection.length||state.idCardExportBusy?'disabled':'')+'>'+I('download')+' '+(state.idCardExportBusy==='zip'?'Preparing ZIP…':'Download '+(state.idCardOrderFilter==='All'?'all ID card orders':'item orders')+' (ZIP)')+'</button><button type="button" class="submit-small" data-action="download-id-card-list-pdf" '+(!ready||busy||!selection.length||state.idCardExportBusy?'disabled':'')+'>'+I('download')+' '+(state.idCardExportBusy==='pdf'?'Preparing PDF…':'Download list (PDF)')+'</button></div><p class="id-card-order-count" aria-live="polite">'+(ready?selection.length+' order'+(selection.length===1?'':'s')+' · '+cards+' card'+(cards===1?'':'s'):'')+'</p>'+(state.idCardOrdersError?'<div class="portal-error" role="alert">Could not load all ID card orders: '+esc(state.idCardOrdersError)+'. Refresh to retry.</div>':!state.idCardOrdersLoaded?adminLoader('Loading ID card orders'):'<div class="portal-summary-list">'+(items||'<div class="empty-admin">No ID card orders for this item yet.</div>')+'</div>')+'</section>'+orderDetailModal(orderById(state.detailOrderId));
  }
  let idCardLoadPromise=null;
  function loadIdCardOrders(silent=false){
    if(requested!=='admin'||state.profile?.role!=='admin')return Promise.resolve();
    if(idCardLoadPromise)return idCardLoadPromise;
    const owner=state.profile;
    state.idCardOrdersLoading=true;state.idCardOrdersError='';
    if(!silent&&state.view==='idCardOrders')render();
    const job=(async()=>{
      try{
        const client=sb(),lines=[],pageSize=500;
        // UUID keyset pagination: no recent-order limit or offset drift.
        let lastId='';
        while(true){
          let query=client.from('order_items').select('*').eq('design_json->>kind','id_card_order').order('id',{ascending:true}).limit(pageSize);
          if(lastId)query=query.gt('id',lastId);
          const result=await query;if(result.error)throw result.error;
          const page=result.data||[];lines.push(...page.filter(isIdCardOrderLine));
          if(page.length<pageSize)break;
          const nextId=String(page[page.length-1].id);if(nextId===lastId)throw new Error('Order pagination did not advance.');lastId=nextId;
        }
        const orders=[],ids=[...new Set(lines.map(l=>String(l.order_id)))];
        for(let i=0;i<ids.length;i+=100){
          const result=await client.from('orders').select('*').in('id',ids.slice(i,i+100));
          if(result.error)throw result.error;
          orders.push(...(result.data||[]).filter(o=>!o.metadata?.unit_transfer&&!isCatalogEnquiryOrder(o)));
        }
        if(state.profile!==owner)return;
        const valid=new Set(orders.map(o=>String(o.id)));
        state.idCardOrders=orders.sort(receivedOrderCompare);
        state.idCardOrderItems=lines.filter(l=>valid.has(String(l.order_id)));
        state.idCardOrdersLoaded=true;
        if(state.idCardOrderFilter!=='All'&&!idCardOrderGroups().some(g=>g.key===state.idCardOrderFilter))state.idCardOrderFilter='All';
      }catch(err){if(state.profile===owner)state.idCardOrdersError=err.message||String(err);}
      finally{if(state.profile===owner){state.idCardOrdersLoading=false;if(state.view==='idCardOrders'&&(!silent||!state.detailOrderId))render();}}
    })();
    idCardLoadPromise=job;
    return job.finally(()=>{if(idCardLoadPromise===job)idCardLoadPromise=null;});
  }
  function clearIdCardOrderInbox(){
    idCardLoadPromise=null;
    Object.assign(state,{idCardOrders:[],idCardOrderItems:[],idCardOrdersLoaded:false,idCardOrdersLoading:false,idCardOrdersError:'',idCardOrderFilter:'All',idCardExportBusy:false});
  }
  function idCardExportCsv(rows){
    const cell=v=>{
      if(v&&typeof v==='object'&&v[ID_CARD_LINK]){const url=String(v[ID_CARD_LINK]).replace(/"/g,'""');return '"'+('=HYPERLINK("'+url+'","Download photo")').replace(/"/g,'""')+'"';}
      const value=String(v??'');return '"'+(/^[\s\u0000-\u001f]*[=+@-]|^[\t\r\n]/.test(value)?"'"+value:value).replace(/"/g,'""')+'"';};
    return '\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n');
  }
  function idCardOrderExportRow(o,l){
    const d=l.design_json||{},m=o.metadata||{},recipient=m.deliveryRecipient||{},account=m.account||{};
    return [o.order_code||o.id,o.id,l.id,o.created_at,o.status,d.itemId||'',l.item_code,d.itemTitle||l.item_name,d.variantId||'',d.variantName||'',Number(l.qty||0),Number(l.unit_price||0),Number(l.qty||0)*Number(l.unit_price||0),orderPersonName(o,[l]),account.name||o.customer_name,account.phone||o.phone,recipient.name||o.customer_name,recipient.phone||o.phone,recipient.address||o.address,o.business,o.delivery,o.payment,m.remarks||'',m.redeem?.code||'',m.redeem?.discount??'',o.total];
  }
  async function buildIdCardOrdersZip(selection,owner=state.profile){
    if(!window.JSZip)throw new Error('Download tool did not load. Refresh and try again.');
    const zip=new window.JSZip(),items=new Map(),warnings=[];
    for(const {order,lines,number} of numberedIdCardSelection(selection))for(const line of lines){
      const key=idCardOrderItemKey(line);
      if(!items.has(key))items.set(key,{title:idCardOrderItemTitle(line),records:[]});
      items.get(key).records.push({order,line,number});
    }
    const orderHeaders=['No.','Order code','Order ID','Line ID','Ordered at','Status','Item ID','Item code','Item name','Variant ID','Variant','Cards','Unit price','Item amount','Ordered person','Account name','Account phone','Delivery recipient','Delivery phone','Delivery address','Business / institution','Delivery method','Payment method','Remarks','Redeem code','Order discount','Full order total'];
    let itemNo=0;
    for(const [,group] of items){
      const folder=zip.folder(String(++itemNo).padStart(2,'0')+'-'+safeFileName(group.title)),orders=[orderHeaders],columns=new Map(),cardRows=[],byOrder=new Map();
      // Different variants/historical forms may have different fields.
      for(const {line} of group.records)for(const f of line.design_json?.idCardFields||[]){
        const key=JSON.stringify([String(f.id),String(f.title||f.id),String(f.type||'text')]);
        if(!columns.has(key))columns.set(key,String(f.title||f.id));
      }
      for(const {order:o,line:l,number} of group.records){
        if(state.profile!==owner)throw new Error('Admin session changed. Download cancelled.');
        const d=l.design_json||{},fields=d.idCardFields||[],rows=d.idCardEntries||[],photoNames=S.idCardPhotoFileNames(fields,rows),personNames=cardPersonFiles(fields,rows);
        const csvRow=[receivedOrderNumber(number),...idCardOrderExportRow(o,l)];orders.push(csvRow);
        const orderDir=byOrder.get(o.id)?.dir||'orders/'+personFileBase(orderPersonName(o,[l]))+'-'+safeFileName(o.order_code||o.id)+'-'+safeFileName(o.id);
        if(!byOrder.has(o.id))byOrder.set(o.id,{order:o,dir:orderDir,lines:[]});
        byOrder.get(o.id).lines.push(l);
        const lineDir=orderDir+'/line-'+safeFileName(l.id),localRows=[['Card','Ordered person',...fields.map(f=>f.title||f.id)]];
        for(const [index,row] of rows.entries()){
          const values=new Map(),localValues=[],person=S.idCardPersonName(fields,row,index),personDir=lineDir+'/people/'+personNames[index];
          for(const [fieldIndex,f] of fields.entries()){
            const key=JSON.stringify([String(f.id),String(f.title||f.id),String(f.type||'text')]);let value=row[f.id]??'',localValue=value;
            if(f.type==='image'&&value){
              const photoBase=photoNames[index][f.id];
              try{
                const blob=await sourceBlob(value);
                if(state.profile!==owner)throw new Error('Admin session changed.');
                const ext=idCardImageExtension(blob);
                const name=photoBase+'.'+ext;folder.file(personDir+'/'+name,blob);value=localValue=idCardPhotoLink(l,index,fieldIndex);
              }catch(err){warnings.push(String(o.order_code||o.id)+' / '+String(l.item_name)+' / card '+(index+1)+' / '+String(f.title||f.id)+': '+(err.message||'Photo unavailable'));value=localValue=idCardPhotoLink(l,index,fieldIndex);}
            }
            values.set(key,value);localValues.push(localValue);
          }
          cardRows.push({base:[...csvRow.slice(0,14),person,...csvRow.slice(15),index+1],values});localRows.push([index+1,person,...localValues]);
          const personHeader=['Card','Ordered person',...fields.map(f=>f.title||f.id)];
          folder.file(personDir+'/'+personNames[index]+'.csv',idCardExportCsv([personHeader,[index+1,person,...localValues]]));
          folder.file(personDir+'/'+personNames[index]+'.json',JSON.stringify({order_code:o.order_code||o.id,person_name:person,item:d.itemTitle||l.item_name,variant:d.variantName||'',fields,details:row},null,2));
        }
        folder.file(lineDir+'/'+(personNames[0]||'cards')+'-details.csv',idCardExportCsv(localRows));
      }
      const keys=[...columns.keys()],titles=[...columns.values()],headerNames=titles.map((title,i)=>titles.filter(t=>t===title).length>1?title+' ['+(i+1)+']':title);
      folder.file('orders.csv',idCardExportCsv(orders));
      folder.file('cards.csv',idCardExportCsv([[...orderHeaders,'Card',...headerNames],...cardRows.map(r=>[...r.base,...keys.map(key=>r.values.get(key)??'')])]));
      for(const {order,dir,lines} of byOrder.values())folder.file(dir+'/'+personFileBase(orderPersonName(order,lines))+'.json',JSON.stringify({...order,ordered_person_name:orderPersonName(order,lines),cardholder_names:idCardNames(lines),order_items:lines},null,2));
    }
    zip.file('READ-ME.txt','Private customer ID card production data. Each item folder contains orders.csv (one row per ordered variant), cards.csv (one row for every submitted card), and per-order JSON, individual card CSVs and uploaded photos. Click Download photo in Excel or another spreadsheet app that supports HYPERLINK formulas. It opens the private admin download page; sign in as admin if asked. The downloaded photo is named for the cardholder. Offline copies are also included beside the CSVs. Each person has a named CSV and JSON under people/. The item amount is before any order-level discount; full order total may include other items. Keep this archive private.');
    if(warnings.length)zip.file('MISSING-PHOTOS.txt',warnings.join('\r\n'));
    if(state.profile!==owner)throw new Error('Admin session changed. Download cancelled.');
    return {zip,missing:warnings.length};
  }
  async function downloadIdCardOrders(){
    if(requested!=='admin'||state.profile?.role!=='admin'||state.idCardExportBusy||!state.idCardOrdersLoaded||state.idCardOrdersError||state.idCardOrdersLoading)return;
    const selected=idCardOrderSelection(),owner=state.profile;if(!selected.length)return;
    const title=state.idCardOrderFilter==='All'?'all-items':idCardOrderGroups().find(g=>g.key===state.idCardOrderFilter)?.title||'item';
    state.idCardExportBusy='zip';render();
    try{
      const {zip,missing}=await buildIdCardOrdersZip(selected,owner),blob=await zip.generateAsync({type:'blob'});
      if(state.profile!==owner)return;
      downloadBlob(blob,(selected.length===1?personFileBase(orderPersonName(selected[0].order,selected[0].lines)):'id-card-orders-'+safeFileName(title)+'-'+new Date().toISOString().slice(0,10))+'.zip');
      notify(missing?'Downloaded with '+missing+' unavailable photo(s). See MISSING-PHOTOS.txt.':'ID card orders downloaded.');
    }catch(err){if(state.profile===owner)notify(err.message||'Could not download ID card orders.');}
    finally{if(state.profile===owner){state.idCardExportBusy=false;if(state.view==='idCardOrders')render();}}
  }
  // A4 production list: text remains searchable where Helvetica supports it.
  // A browser-rendered text line preserves Malayalam and other Unicode scripts.
  async function buildIdCardListPdf(selection,title,owner=state.profile){
    if(!window.jspdf?.jsPDF)throw new Error('PDF tool did not load. Refresh and try again.');
    const records=numberedIdCardSelection(selection),doc=new window.jspdf.jsPDF({unit:'mm',format:'a4',compress:true});
    const left=12,right=198,pageBottom=280,width=right-left;
    const ink=[25,25,25],muted=[90,90,90],linkColor=[18,82,160];
    const dateText=value=>{const date=new Date(value);return Number.isFinite(date.getTime())?date.toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})+' IST':String(value||'—');};
    const cash=value=>'INR '+Number(value||0).toFixed(2);
    const textVal=value=>String(value??'').replace(/\r\n?/g,'\n').replace(/\t/g,' ').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').trim()||'—';
    const logo=await sourceToPngData('/one-line-logo.webp');
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d'),scale=4,pxPerMm=96/25.4*scale;
    const fontFor=(size,bold)=>(bold?'700 ':'400 ')+(size*96/72*scale)+'px Arial, "Noto Sans Malayalam", "Nirmala UI", "Noto Sans", sans-serif';
    const unicode=value=>/[^\x20-\x7e]/.test(value);
    const totalCards=records.reduce((count,record)=>count+record.lines.reduce((n,l)=>n+(l.design_json?.idCardEntries?.length||Number(l.qty||0)),0),0);
    const graphemes=value=>typeof Intl.Segmenter==='function'?[...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(value)].map(p=>p.segment):Array.from(value);
    let y=0,activeOrder='',activeCard='';
    function setFont(size,bold,color){doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size);doc.setTextColor(...color);}
    function wrap(value,maxWidth,size,bold){
      const text=textVal(value);setFont(size,bold,ink);
      if(!unicode(text))return doc.splitTextToSize(text,maxWidth);
      ctx.font=fontFor(size,bold);
      const maxPx=maxWidth*pxPerMm,lines=[];
      for(const paragraph of text.split('\n')){
        let current='';
        for(const part of paragraph.split(/(\s+)/)){
          if(!part)continue;
          if(ctx.measureText(current+part).width<=maxPx){current+=part;continue;}
          if(current.trim())lines.push(current.trimEnd());current='';
          if(!part.trim())continue;
          for(const cluster of graphemes(part)){
            if(current&&ctx.measureText(current+cluster).width>maxPx){lines.push(current);current='';}
            current+=cluster;
          }
        }
        lines.push(current.trimEnd());
      }
      return lines;
    }
    function drawLine(value,x,top,maxWidth,size,bold,color,url=''){
      const h=size*0.352778*1.55;
      if(unicode(value)){
        ctx.font=fontFor(size,bold);
        const w=Math.max(1,Math.min(Math.ceil(maxWidth*pxPerMm),Math.ceil(ctx.measureText(value).width+2)));
        canvas.width=w;canvas.height=Math.ceil(h*pxPerMm);ctx.font=fontFor(size,bold);
        ctx.textBaseline='middle';ctx.fillStyle='rgb('+color.join(',')+')';ctx.fillText(value,0,canvas.height/2);
        doc.addImage(canvas.toDataURL('image/png'),'PNG',x,top,w/pxPerMm,canvas.height/pxPerMm);
        if(url)doc.link(x,top,Math.max(1,w/pxPerMm),h,{url});
      }else{
        setFont(size,bold,color);
        doc.text(value,x,top+size*0.352778*1.1);
        if(url)doc.link(x,top,Math.max(1,Math.min(maxWidth,doc.getTextWidth(value))),h,{url});
      }
      return h;
    }
    function header(){
      const ratio=Math.min(25/logo.width,18/logo.height);
      doc.addImage(logo.data,'PNG',left,9,logo.width*ratio,logo.height*ratio,'ONE_LINE_LIST_LOGO');
      setFont(15,true,ink);doc.text('ID Card Order List',45,16);
      setFont(9,false,muted);doc.text(records.length+' orders  |  '+totalCards+' cards',45,23);
      doc.setDrawColor(185,185,185);doc.setLineWidth(.25);doc.line(left,30,right,30);y=34;
    }
    function ensure(height){if(y+height>pageBottom){
      doc.addPage();header();
      if(activeOrder){const context='Continued: '+activeOrder+(activeCard?' / '+activeCard:'');for(const line of wrap(context,width,9,true))y+=drawLine(line,left,y,width,9,true,muted);y+=2;}
    }}
    function write(value,{x=left,maxWidth=right-x,size=10,bold=false,color=ink,url='',gap=0.8}={}){
      for(const line of wrap(value,maxWidth,size,bold)){
        const h=size*.352778*1.55;ensure(h);y+=drawLine(line,x,y,maxWidth,size,bold,color,url);
      }
      y+=gap;
    }
    function field(label,value,opts={}){write(label+': '+textVal(value),opts);}
    function rule(){if(y+4>pageBottom)return;doc.setDrawColor(205,205,205);doc.setLineWidth(.2);doc.line(left,y,right,y);y+=4;}
    header();write(title,{size:11,bold:true});write('Exported: '+dateText(new Date()),{size:9,color:muted,gap:3});
    write('Photo links require an active One-Line admin session.',{size:9,color:muted,gap:4});
    for(const {order:o,lines,number} of records){
      if(state.profile!==owner)throw new Error('Admin session changed. Download cancelled.');
      activeOrder='';activeCard='';ensure(27);activeOrder='Order '+receivedOrderNumber(number)+' / '+(o.order_code||o.id);
      const pieces=lines.reduce((n,l)=>n+Number(l.qty||0),0),amount=lines.reduce((n,l)=>n+Number(l.qty||0)*Number(l.unit_price||0),0),m=o.metadata||{},recipient=m.deliveryRecipient||{},account=m.account||{};
      write(receivedOrderNumber(number)+'. '+orderPersonName(o,lines),{bold:true,size:12,gap:1});
      write('Order: '+(o.order_code||o.id)+'  |  '+dateText(o.created_at)+'  |  '+(o.status||'Confirmed'),{size:9,color:muted});
      write('Cards: '+pieces+'  |  Selected item amount: '+cash(amount)+'  |  Full order total: '+cash(o.total),{size:9});
      for(const [label,val] of [['Account name',account.name||(o.customer_id?o.customer_name:'')],['Account phone',account.phone||o.phone],['Delivery recipient',recipient.name],['Delivery phone',recipient.phone],['Address',recipient.address||o.address],['Business / institution',o.business||account.businessName],['Delivery method',o.delivery],['Payment method',o.payment],['Remarks',m.remarks],['Redeem code',m.redeem?.code],['Discount',m.redeem?.discount!==undefined?cash(m.redeem.discount):'']]){
        if(val!==null&&val!==undefined&&String(val).trim())field(label,val,{size:9});
      }
      let cardNo=0;
      for(const l of lines){
        activeCard='';const d=l.design_json||{},fields=d.idCardFields||[],rows=d.idCardEntries||[];
        ensure(20);
        const variant=[d.itemTitle||l.item_name||'ID Card',d.variantName,l.item_code?'Code '+l.item_code:''].filter(Boolean).join(' / ');
        write(variant,{size:10,bold:true,gap:.5});
        write('Quantity: '+Number(l.qty||0)+'  |  Unit rate: '+cash(l.unit_price)+'  |  Amount: '+cash(Number(l.qty||0)*Number(l.unit_price||0)),{size:9,color:muted});
        for(const [index,row] of rows.entries()){
          activeCard='';ensure(17);activeCard='Card '+receivedOrderNumber(++cardNo);
          write(activeCard+' - '+S.idCardPersonName(fields,row,index),{x:left+3,maxWidth:width-3,size:10,bold:true,gap:.4});
          for(const [fieldIndex,f] of fields.entries()){
            const value=row[f.id]??'',label=f.title||f.id;
            if(f.type==='image'&&value){
              const url=idCardPhotoLink(l,index,fieldIndex)[ID_CARD_LINK];
              write(label+': Download image',{x:left+6,maxWidth:width-6,size:10,color:linkColor,url});
            }else field(label,value,{x:left+6,maxWidth:width-6,size:10});
          }
          if(!fields.length)write('No saved form fields.',{x:left+6,color:muted,size:9});
          y+=2;
        }
        if(!rows.length)write('No saved card entries.',{x:left+3,color:muted,size:9});
      }
      activeCard='';activeOrder='';rule();
    }
    const pages=doc.getNumberOfPages();
    for(let page=1;page<=pages;page++){doc.setPage(page);setFont(9,false,muted);doc.text('Page '+page+' / '+pages,right,289,{align:'right'});}
    if(state.profile!==owner)throw new Error('Admin session changed. Download cancelled.');
    return doc;
  }
  async function downloadIdCardListPdf(){
    if(requested!=='admin'||state.profile?.role!=='admin'||state.idCardExportBusy||!state.idCardOrdersLoaded||state.idCardOrdersError||state.idCardOrdersLoading)return;
    const selection=idCardOrderSelection(),owner=state.profile;
    if(!selection.length)return;
    const title=state.idCardOrderFilter==='All'?'All ID card items':idCardOrderGroups().find(g=>g.key===state.idCardOrderFilter)?.title||'ID card item';
    state.idCardExportBusy='pdf';render();
    try{
      const doc=await buildIdCardListPdf(selection,title,owner);
      if(state.profile!==owner)return;
      doc.save(personFileBase(title)+' - Order List.pdf');notify('ID card order list downloaded.');
    }catch(err){if(state.profile===owner)notify(err.message||'Could not download ID card list.');}
    finally{if(state.profile===owner){state.idCardExportBusy=false;if(state.view==='idCardOrders')render();}}
  }
  function ordersView(){
    // Unified order inbox: designer, catalogue and team orders plus customer enquiries.
    const allOrders=state.orders.filter(o=>!isCatalogEnquiryOrder(o)).sort(receivedOrderCompare),receivedNumbers=new Map(allOrders.map((o,i)=>[String(o.id),allOrders.length-i]));
    const allEnquiries=state.enquiries;
    // A team order can also emit an enquiry event: show it in Enquiries, but not twice in All.
    const standaloneEnquiries=allEnquiries.filter(e=>!allOrders.some(o=>String(o.id)===String(e.payload?.orderId||e.payload?.order_id||'')));
    const fresh=allOrders.filter(isNewOrder);
    const filter=state.orderFilter||'All',status=state.orderStatusFilter||'All';
    const q=String(state.orderQuery||'').trim().toLowerCase();
    const categoryDefs=[['All','All'],['New','New Orders'],['designer','01 Customize Your Apparel'],['catalogue','Custom Catalogue'],['uniform','Uniform'],['idCard','ID Card'],['team','Team Customisable'],['ready','Ready Made'],['enquiries','Enquiries']];
    if(allOrders.some(o=>orderTypeKey(o)==='mixed'))categoryDefs.splice(categoryDefs.length-1,0,['mixed','Mixed Orders']);
    const counts={All:allOrders.length+standaloneEnquiries.length,New:fresh.length,designer:0,catalogue:0,uniform:0,idCard:0,team:0,ready:0,mixed:0,enquiries:allEnquiries.length};
    allOrders.forEach(o=>{orderTypeKeys(o).forEach(k=>counts[k]=(counts[k]||0)+1);if(orderTypeKey(o)==='mixed')counts.mixed++;});
    const queryOrder=o=>[o.order_code,o.customer_name,...idCardNames(orderLines(o.id)),o.phone,o.business,o.address,orderTypeLabel(o),...orderLines(o.id).map(l=>[l.item_name,l.item_code,l.item_type].join(' '))].join(' ').toLowerCase().includes(q);
    const queryEnquiry=e=>[e.id,e.customers?.name,e.customers?.phone,e.payload?.itemTitle,e.payload?.categoryName,e.payload?.title,JSON.stringify(e.payload||{})].join(' ').toLowerCase().includes(q);
    const selectedOrders=allOrders.filter(o=>(filter==='All'||filter==='New'&&isNewOrder(o)||filter==='mixed'&&orderTypeKey(o)==='mixed'||orderTypeKeys(o).includes(filter))&&(status==='All'||o.status===status)&&(!q||queryOrder(o)));
    const selectedEnquiries=(['All','enquiries'].includes(filter)&&status==='All')?(filter==='All'?standaloneEnquiries:allEnquiries).filter(e=>!q||queryEnquiry(e)):[];
    const cards=[...selectedOrders.map(o=>({kind:'order',created_at:o.created_at,record:o})),...selectedEnquiries.map(e=>({kind:'enquiry',created_at:e.created_at,record:e}))].sort((a,b)=>receivedOrderCompare(a.record,b.record));
    const html=cards.map(row=>{
      if(row.kind==='enquiry'){
        const e=row.record,p=e.payload||{},team=e.event_type==='team_design_enquiry',title=team?'Team design enquiry':p.itemTitle||p.title||'Custom Catalogue enquiry';
        return '<article class="portal-summary-card order-inbox-card" data-open-enquiry="'+esc(e.id)+'" tabindex="0"><div class="summary-main"><span class="order-type-tag">Enquiry</span><b>'+esc(title)+'</b><small>'+esc(e.customers?.name||'Customer')+' · '+esc(e.customers?.phone||'')+'</small></div><div class="summary-meta"><b>'+esc(team?'Team Customisable':'Custom Catalogue')+'</b><small>'+esc(new Date(e.created_at).toLocaleString())+'</small></div><div class="summary-status"><span>Enquiry</span></div><button type="button" class="summary-open" data-open-enquiry="'+esc(e.id)+'">View</button></article>';
      }
      const o=row.record,lines=orderLines(o.id),pieces=lines.reduce((n,l)=>n+Number(l.qty||0),0);
      return '<article class="portal-summary-card order-inbox-card" data-open-order="'+esc(o.id)+'" tabindex="0"><div class="summary-main"><span>'+receivedOrderLabel(receivedNumbers.get(String(o.id)))+'#'+esc(o.order_code||o.id)+' · '+esc(orderTypeLabel(o))+'</span><b>'+esc(orderPersonName(o,lines))+'</b><small>'+esc(o.phone||'')+'</small>'+(lines.length?'<span class="historical-order-mini">'+(savedOrderItemImage(lines[0])?'<img src="'+esc(S.cdnImageUrl(savedOrderItemImage(lines[0])))+'" alt="Ordered item" loading="lazy">':'')+'<small>'+esc(lines[0].item_name||'Ordered item')+(lines.length>1?' + '+(lines.length-1)+' more':'')+'</small></span>':'')+'</div><div class="summary-meta"><b>'+pieces+' pcs · '+lines.length+' item'+(lines.length===1?'':'s')+'</b><small>'+esc(new Date(o.created_at).toLocaleString())+'</small></div><div class="summary-status"><b>'+money(o.total||0)+'</b><span>'+esc(o.status||'Confirmed')+'</span></div><button type="button" class="summary-open" data-open-order="'+esc(o.id)+'">View details</button></article>';
    }).join('');
    const statuses=['All','Confirmed','Processing','Ready','Dispatched','Completed','Cancelled'];
    return '<section class="clean-card compact-portal-section unified-order-inbox"><div class="panel-head"><div><p class="tag">ORDER MANAGEMENT</p><h1>Orders</h1><p>All customer orders and enquiries, separated by their actual order source.</p></div><button class="ghost-btn" data-action="refresh-data">Refresh</button></div>'+
      '<button type="button" class="new-orders-card '+(filter==='New'?'active':'')+'" data-order-filter="New" aria-label="View '+fresh.length+' new orders"><span class="new-orders-label">New Orders</span><strong>'+fresh.length+'</strong><small>Tap to view new orders and open their full details</small></button>'+
      '<div class="order-toolbar"><label class="order-search-label"><span>Search orders</span><input id="orderSearch" type="search" value="'+esc(state.orderQuery)+'" placeholder="Order code, customer, item or phone"></label><div class="order-type-filters" role="group" aria-label="Filter by order type">'+categoryDefs.map(([key,title])=>'<button type="button" data-order-filter="'+key+'" aria-pressed="'+(filter===key?'true':'false')+'" class="'+(filter===key?'active':'')+'">'+esc(title)+' <small>'+Number(counts[key]||0)+'</small></button>').join('')+'</div><div class="order-status-filters" role="group" aria-label="Filter by order status">'+statuses.map(st=>'<button type="button" data-order-status-filter="'+st+'" class="'+(status===st?'active':'')+'">'+(st==='All'?'All statuses':st)+'</button>').join('')+'</div></div><div class="order-result-count">'+selectedOrders.length+' received order'+(selectedOrders.length===1?'':'s')+' · '+cards.length+' result'+(cards.length===1?'':'s')+'</div><div class="portal-summary-list">'+(html||'<div class="empty-admin">No orders or enquiries match this filter.</div>')+'</div></section>'+
      orderDetailModal(orderById(state.detailOrderId))+enquiryDetailModal(enquiryById(state.detailEnquiryId));
  }
  async function loadCustomerDirectory(force=false){
    if(requested!=='admin'||state.customerDataLoading||(state.customerDataLoaded&&!force))return;
    state.customerDataLoading=true;state.customerDataError='';render();
    try{
      const client=sb(),people=[],addresses=[],orderAddresses=[];
      // Fetch with page boundaries: Supabase defaults to a 1,000-row response cap.
      for(let start=0;;start+=500){const r=await client.from('customers').select('id,name,phone,business_name,job_title,created_at,last_seen_at').order('created_at',{ascending:false}).range(start,start+499);if(r.error)throw r.error;people.push(...(r.data||[]));if((r.data||[]).length<500)break;}
      for(let start=0;;start+=500){const r=await client.from('customer_addresses').select('id,customer_id,label,recipient_name,phone,business_name,line1,line2,landmark,city,district,state,postal_code,is_default,created_at').order('created_at',{ascending:false}).range(start,start+499);if(r.error)throw r.error;addresses.push(...(r.data||[]));if((r.data||[]).length<500)break;}
      // This projection is read only when Users is opened. It never fetches order items/images.
      for(let start=0;;start+=500){const r=await client.from('orders').select('customer_id,customer_name,phone,address,order_code,created_at,metadata').order('created_at',{ascending:false}).range(start,start+499);if(r.error)throw r.error;for(const o of r.data||[]){if(!o.customer_id||!String(o.address||'').trim())continue;const rec=o.metadata?.deliveryRecipient||{};orderAddresses.push({customer_id:o.customer_id,address:String(o.address),recipient_name:rec.name||o.customer_name||'',phone:rec.phone||o.phone||'',order_code:o.order_code||'',created_at:o.created_at});}if((r.data||[]).length<500)break;}
      state.customerOrderedAddresses=orderAddresses;
      state.customers=people;state.customerAddresses=addresses;state.customerDataLoaded=true;
    }catch(e){state.customerDataError=e.message||'Could not load customers and addresses. Run the v185 SQL migration.';}
    finally{state.customerDataLoading=false;render();}
  }
  function customerAddressText(a){return [a.line1,a.line2,a.landmark,a.city,a.district,a.state,a.postal_code].filter(Boolean).join(', ');}
  function customersView(){
    const q=state.customerQuery.trim().toLowerCase(),list=state.customers.filter(c=>!q||[c.name,...state.customerAddresses.filter(a=>String(a.customer_id)===String(c.id)).map(a=>a.recipient_name),...(state.customerOrderedAddresses||[]).filter(a=>String(a.customer_id)===String(c.id)).map(a=>a.recipient_name)].some(name=>String(name||'').toLowerCase().includes(q)));
    return '<section class="clean-card"><div class="panel-head"><div><p class="tag">CUSTOMER ACCOUNTS</p><h1>Users & addresses</h1><p>All customer accounts, with saved and ordered delivery addresses grouped by account.</p></div><button class="ghost-btn" data-action="refresh-data">Refresh</button></div><div class="list-controls"><button type="button" class="admin-address-search-toggle" data-toggle-customer-search aria-label="Search addresses" aria-expanded="'+(state.customerSearchOpen?'true':'false')+'" title="Search addresses">'+I('search')+'</button>'+(state.customerSearchOpen||state.customerQuery?'<input id="customerSearch" type="search" value="'+esc(state.customerQuery)+'" placeholder="Search by name" aria-label="Search addresses">':'')+'<span>'+list.length+' customers · '+state.customerAddresses.length+' saved addresses · '+(state.customerOrderedAddresses||[]).length+' order address records</span><button type="button" data-action="customer-refresh">Refresh customers</button></div>'+(state.customerDataError?'<p class="customer-data-error">'+esc(state.customerDataError)+'</p>':'')+(state.customerDataLoading?'<p>Loading customers & addresses…</p>':'')+'<div class="customer-admin-list">'+(list.length?list.map(c=>{const cart=customerCart(c.id),orders=customerOrderCount(c.id);return '<article class="customer-admin-card"><div class="customer-avatar">'+esc((c.name||'?').slice(0,1).toUpperCase())+'</div><div class="customer-main"><b>'+esc(c.name||'Name not set')+'</b><span>'+esc(c.phone||'')+'</span><small>User ID: '+esc(window.OneLineUserId(c.id))+'</small><small>'+esc([c.job_title,c.business_name].filter(Boolean).join(' · ')||'No business details')+'</small></div><div class="customer-stats"><span><b>'+orders+'</b><small>orders</small></span><span><b>'+Number(cart?.piece_count||0)+'</b><small>cart pcs</small></span></div><div class="customer-time"><small>Last seen</small><b>'+new Date(c.last_seen_at||c.created_at).toLocaleString()+'</b><small>Joined '+new Date(c.created_at).toLocaleDateString()+'</small></div><div class="customer-address-list">'+('<div class="customer-address-group-label">Saved addresses</div>'+(state.customerAddresses.filter(a=>String(a.customer_id)===String(c.id)).map(a=>'<div class="customer-address-card"><b>'+esc(a.label||'Address')+(a.is_default?' · Default':'')+'</b><span>'+esc(a.recipient_name||c.name||'')+' · '+esc(a.phone||c.phone||'')+'</span><p>'+esc(customerAddressText(a))+'</p></div>').join('')||'<small>No saved addresses</small>')+'<div class="customer-address-group-label">Ordered addresses</div>'+(state.customerOrderedAddresses||[]).filter(a=>String(a.customer_id)===String(c.id)).filter((a,i,rows)=>rows.findIndex(x=>x.address.trim().toLowerCase()===a.address.trim().toLowerCase())===i).map(a=>'<div class="customer-address-card"><b>Used for order '+esc(a.order_code||'')+'</b><span>'+esc(a.recipient_name||c.name||'')+' · '+esc(a.phone||c.phone||'')+'</span><p>'+esc(a.address)+'</p></div>').join('')||'<small>No ordered addresses</small>')+'</div></article>';}).join(''):'<div class="empty-admin">No customers yet.</div>')+'</div></section>';
  }
  function cartItemSummary(item){const opts=[];(item.bulkLines||[]).forEach(l=>{if(Number(l.qty||0)>0)opts.push([l.color,l.size].filter(Boolean).join(' · ')+' × '+l.qty)});if(item.sizeQuantities)Object.entries(item.sizeQuantities).forEach(([size,qty])=>{if(Number(qty)>0)opts.push(size+' × '+qty)});return '<div class="live-cart-item"><div><b>'+esc(item.name||'Item')+'</b><small>'+esc([item.code,item.detail].filter(Boolean).join(' · '))+'</small>'+(opts.length?'<em>'+opts.slice(0,10).map(esc).join(' / ')+'</em>':'')+'</div><span>× '+Number(item.qty||1)+'</span><strong>'+money(item.total||0)+'</strong></div>';}
  function cartsView(){
    const list=state.carts.filter(c=>Number(c.piece_count||0)>0);
    return '<section class="clean-card"><div class="panel-head"><div><p class="tag">LIVE CUSTOMER CARTS</p><h1>Who added what</h1><p>Shows the latest saved cart for each verified customer. Updates automatically while the portal is open.</p></div><button class="ghost-btn" data-action="refresh-data">Refresh now</button></div><div class="live-cart-list">'+(list.length?list.map(c=>'<article class="live-cart-card"><header><div><b>'+esc(c.customers?.name||'Customer')+'</b><span>'+esc(c.customers?.phone||'')+'</span><small>'+esc([c.customers?.job_title,c.customers?.business_name].filter(Boolean).join(' · '))+'</small></div><div><strong>'+Number(c.piece_count||0)+' pcs</strong><b>'+money(c.total||0)+'</b><small>'+new Date(c.updated_at).toLocaleString()+'</small></div></header><div class="live-cart-items">'+((c.items||[]).length?(c.items||[]).map(cartItemSummary).join(''):'<div class="empty-admin">Cart has no item details.</div>')+'</div></article>').join(''):'<div class="empty-admin">No verified customer has items in cart right now.</div>')+'</div></section>';
  }
  function activityView(){return '<section class="clean-card"><div class="panel-head"><div><p class="tag">VERIFIED CUSTOMER ACTIVITY</p><h1>Customer activity</h1><p>Login, cart, checkout, profile and order actions recorded after OTP verification.</p></div><button class="ghost-btn" data-action="refresh-data">Refresh</button></div><div class="activity-list">'+(state.activity.length?state.activity.map(a=>'<article><div><b>'+esc(a.event_type.replaceAll('_',' '))+'</b><small>'+new Date(a.created_at).toLocaleString()+'</small></div><span>'+esc(a.customers?.name||'')+'<small>'+esc(a.customers?.phone||'')+'</small></span><pre>'+esc(JSON.stringify(a.payload||{},null,2))+'</pre></article>').join(''):'<div class="empty-admin">No verified customer activity yet.</div>')+'</div></section>';}
  function customerLoginsView(){
    const rows=state.customerLoginKeys||[];
    return '<section class="clean-card admin-customer-login"><div class="panel-head"><div><p class="tag">CUSTOMER ACCESS</p><h1>Customer Login IDs</h1><p>Create customer access with a name, phone and description. One private Login ID signs them in without OTP. The ID is displayed only once.</p></div><button type="button" class="ghost-btn" data-action="refresh-customer-logins">Refresh</button></div>'+
      '<form id="customerLoginCreate" class="account-create"><label>Customer name<input name="name" maxlength="120" autocomplete="off" required></label><label>Phone number<input name="phone" inputmode="tel" maxlength="13" pattern="[0-9+ ]{10,13}" required></label><label>Description (admin note)<textarea name="description" rows="2" maxlength="1000"></textarea></label><button type="submit" class="primary-btn">Create Login ID</button></form>'+
      (state.newCustomerLoginId?'<div class="new-customer-login-secret" role="status"><b>Copy the new Login ID now — it will not be shown again.</b><code>'+esc(state.newCustomerLoginId)+'</code><button type="button" data-action="copy-customer-login-id" class="primary-btn">Copy Login ID</button></div>':'')+
      '<div class="customer-login-list">'+(rows.length?rows.map(c=>'<article class="customer-login-row"><div><b>'+esc(c.customers?.name||'Customer')+'</b><small>'+esc(c.customers?.phone||'')+'</small><p>'+esc(c.description||'No description')+'</p><small>Issued '+esc(new Date(c.created_at).toLocaleDateString())+(c.last_used_at?' · Last used '+esc(new Date(c.last_used_at).toLocaleDateString()):' · Not used yet')+'</small></div><div><span class="customer-login-status '+(c.active?'is-active':'')+'">'+(c.active?'Active':'Revoked')+'</span>'+(c.active?'<button type="button" data-revoke-customer-login="'+esc(c.id)+'" class="ghost-btn">Revoke</button>':'')+'</div></article>').join(''):'<p class="empty-admin">No admin-issued Login IDs yet.</p>')+'</div></section>';
  }
  async function refreshCustomerLogins(){if(state.customerLoginLoading)return;state.customerLoginLoading=true;try{const data=await B.adminListCustomerLogins();state.customerLoginKeys=data.credentials||[];}catch(e){notify(e.message||'Could not load Login IDs. Run v221 SQL and deploy admin-user.');}finally{state.customerLoginLoading=false;}}
  function accountsView(){
    return customerLoginsView()+'<section class="clean-card"><div class="panel-head"><div><p class="tag">ACCESS CONTROL</p><h1>Staff &amp; management accounts</h1><p>Change an account below and select Save account to apply. Password is optional when editing.</p></div></div>'+ 
      '<form id="accountCreate" class="account-create"><label>Name<input name="name" required></label><label>Username<input name="username" required></label><label>Role<select name="role">'+roles.map(r=>'<option value="'+r+'">'+labels[r]+'</option>').join('')+'</select></label><label>Password<input type="password" name="password" minlength="12" maxlength="128" autocomplete="new-password" required></label><button class="primary-btn">Create account</button></form>'+ 
      '<div class="account-list">'+state.profiles.map(p=>'<article class="account-row-direct">'+
        '<div class="account-identity-fields"><label>Name<input data-account-name="'+p.id+'" value="'+esc(p.name)+'" aria-label="Account name"></label><label>Username<input data-account-username="'+p.id+'" value="'+esc(p.username)+'" aria-label="Username"></label><small>User ID: '+esc(window.OneLineUserId(p.id,'STAFF'))+'</small></div>'+
        '<label>Role<select data-account-role="'+p.id+'" aria-label="Account role">'+roles.map(r=>'<option value="'+r+'" '+(p.role===r?'selected':'')+'>'+labels[r]+'</option>').join('')+'</select></label>'+
        '<label class="account-active"><input type="checkbox" data-account-active="'+p.id+'" '+(p.active?'checked':'')+'> Active</label>'+
        '<label>New password<input type="password" data-account-password="'+p.id+'" minlength="12" maxlength="128" autocomplete="new-password" placeholder="Keep current password"></label>'+
        '<button type="button" class="manager-save-button" data-action="save-account" data-id="'+p.id+'">Save account</button></article>').join('')+'</div></section>';
  }

  function localRedeemDate(input){if(!input)return '';const d=new Date(input),pad=n=>String(n).padStart(2,'0');return Number.isNaN(d.getTime())?'':d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes());}
  function redeemCodesView(){
    if(requested!=='admin')return '';
    const codeRows=(state.redeemCodes||[]).map(v=>'<form class="redeem-admin-row" data-redeem-edit="'+esc(v.id)+'"><div><b>'+esc(v.code)+'</b><small>'+Number(v.used_count||0)+' redeemed</small></div><label>Discount ₹<input name="amount" type="number" min="1" step="0.01" required value="'+esc(v.amount)+'"></label><label>Minimum ₹<input name="min_order_total" type="number" min="0" step="0.01" value="'+esc(v.min_order_total||0)+'"></label><label>Max uses<input name="max_uses" type="number" min="1" step="1" placeholder="No limit" value="'+esc(v.max_uses??'')+'"></label><label>Expiry<input name="expires_at" type="datetime-local" value="'+esc(v.expires_at?localRedeemDate(v.expires_at):'')+'"></label><label class="redeem-admin-active"><input type="checkbox" name="active" '+(v.active!==false?'checked':'')+'> Active</label><button type="submit" class="primary-btn">Save</button></form>').join('');
    return '<section class="clean-card redeem-admin-section"><div class="panel-head"><div><p class="tag">DISCOUNTS</p><h1>Redeem codes</h1></div></div><form id="newRedeemCode" class="redeem-admin-create"><label>Code<input name="code" required maxlength="32" placeholder="ONE03X001" pattern="[A-Za-z0-9_-]{3,32}"></label><label>Discount ₹<input name="amount" type="number" min="1" step="0.01" required placeholder="50"></label><label>Minimum order ₹<input name="min_order_total" type="number" min="0" step="0.01" value="0"></label><label>Max uses<input name="max_uses" type="number" min="1" step="1" placeholder="Optional"></label><label>Expires (optional)<input type="datetime-local" name="expires_at"></label><button class="primary-btn" type="submit">Create code</button></form><div class="redeem-admin-list">'+(codeRows||'<p>No redeem codes yet.</p>')+'</div></section>';
  }
  function settingsView(){
    const shortcuts='<div class="settings-portal-strip"><span>Portals</span><div>'+roles.map(role=>'<a class="settings-portal-chip '+(role===requested?'active':'')+'" href="'+role+'.html">'+labels[role]+'</a>').join('')+'</div></div>';
    const cfg=Object.assign({},S.designerPricingDefaults||{},state.settings||{}),num=k=>Number(cfg[k]??0),t2=Math.max(2,num('custom_qty_tier2_min')),t3=Math.max(t2+1,num('custom_qty_tier3_min')),t4=Math.max(t3+1,num('custom_qty_tier4_min'));
    const pricing=requested==='admin'?'<section class="clean-card customizer-pricing-card"><div class="panel-head"><div><p class="tag">CUSTOMIZATION PAGE SETTINGS</p><h1>All customizer pricing values</h1><p>Admin controls every live price, cloth addition, quantity tier, print-size threshold and printing charge used by the customer customizer. Budget cloth always equals the selected garment base price.</p></div></div><form id="designerPricingForm" class="pricing-settings-form">'+
      '<div class="pricing-settings-group"><div><b>Garment base prices</b><small>Budget = base price.</small></div><div class="pricing-settings-grid"><label>T-Shirt base ₹<input name="custom_tshirt_base_price" type="number" min="0" step="1" value="'+num('custom_tshirt_base_price')+'"></label><label>Polo base ₹<input name="custom_polo_base_price" type="number" min="0" step="1" value="'+num('custom_polo_base_price')+'"></label><label>Standard extra ₹<input name="custom_standard_extra" type="number" min="0" step="1" value="'+num('custom_standard_extra')+'"></label><label>Premium extra ₹<input name="custom_premium_extra" type="number" min="0" step="1" value="'+num('custom_premium_extra')+'"></label></div></div>'+
      '<div class="pricing-settings-group"><div><b>Quantity discounts</b><small>Discount is subtracted from each piece. Tier 1 has no discount.</small></div><div class="pricing-settings-grid"><label>Tier 2 starts at<input name="custom_qty_tier2_min" type="number" min="2" step="1" value="'+num('custom_qty_tier2_min')+'"></label><label>Tier 2 discount ₹<input name="custom_qty_11_50_discount" type="number" min="0" step="1" value="'+num('custom_qty_11_50_discount')+'"></label><label>Tier 3 starts at<input name="custom_qty_tier3_min" type="number" min="3" step="1" value="'+num('custom_qty_tier3_min')+'"></label><label>Tier 3 discount ₹<input name="custom_qty_51_100_discount" type="number" min="0" step="1" value="'+num('custom_qty_51_100_discount')+'"></label><label>Tier 4 starts at<input name="custom_qty_tier4_min" type="number" min="4" step="1" value="'+num('custom_qty_tier4_min')+'"></label><label>Tier 4 discount ₹<input name="custom_qty_101_plus_discount" type="number" min="0" step="1" value="'+num('custom_qty_101_plus_discount')+'"></label></div><p class="pricing-tier-preview">Current: 1–'+(t2-1)+' = ₹0 off · '+t2+'–'+(t3-1)+' = '+money(num('custom_qty_11_50_discount'))+' off · '+t3+'–'+(t4-1)+' = '+money(num('custom_qty_51_100_discount'))+' off · '+t4+'+ = '+money(num('custom_qty_101_plus_discount'))+' off.</p></div>'+
      '<div class="pricing-settings-group"><div><b>Print size rule</b><small>A print becomes large when its rendered width is above this percentage of the shirt width.</small></div><div class="pricing-settings-grid"><label>Large print threshold %<input name="custom_large_print_threshold_pct" type="number" min="1" max="100" step="1" value="'+num('custom_large_print_threshold_pct')+'"></label></div></div>'+
      '<div class="pricing-settings-group"><div><b>Printing charges / piece</b><small>Each text or uploaded image layer is one print.</small></div><div class="print-pricing-table"><div class="print-pricing-row head"><span>Method</span><span>Small ₹</span><span>Large ₹</span></div>'+[
        ['DTF Print','dtf'],['Screen Print','screen'],['Embroidery','embroidery'],['Sublimation','sublimation']
      ].map(([label,key])=>'<div class="print-pricing-row"><b>'+label+'</b><input aria-label="'+label+' small rate" name="custom_'+key+'_small" type="number" min="0" step="1" value="'+num('custom_'+key+'_small')+'"><input aria-label="'+label+' large rate" name="custom_'+key+'_large" type="number" min="0" step="1" value="'+num('custom_'+key+'_large')+'"></div>').join('')+'</div></div>'+
      '<div class="pricing-settings-save"><span>Changes apply to new/customizer pricing after save.</span><button class="primary-btn" type="submit">Save all customization values</button></div></form></section>':'';
    return '<section class="clean-card portal-settings simple-workspace"><div class="panel-head"><div><p class="tag">SETTINGS</p><h1>Account</h1></div></div><div class="settings-profile-card"><div class="settings-avatar">'+esc((state.profile?.name||state.profile?.username||'?').slice(0,1).toUpperCase())+'</div><div><b>'+esc(state.profile?.name||labels[requested])+'</b><span>@'+esc(state.profile?.username||'')+'</span><small>'+esc(labels[state.profile?.role]||state.profile?.role||'')+'</small></div></div>'+shortcuts+'<div class="settings-actions"><button class="settings-action-button refresh-action" data-action="refresh-data">'+I('rotate')+'<span>Refresh data</span></button><button class="settings-action-button store-action" data-action="open-store">'+I('arrow')+'<span>Open customer site</span></button><button class="danger-settings-btn" data-action="logout">Sign out</button></div></section>'+redeemCodesView()+pricing;
  }

  async function loadOrders(client){
    const raw=await client.from('orders').select('*').order('created_at',{ascending:false}).limit(500);if(raw.error)throw raw.error;
    const filtered=(raw.data||[]).filter(o=>o.metadata?.unit_transfer!==true),ids=filtered.map(o=>o.id),rows=[];
    if(ids.length){for(let offset=0;;offset+=500){const page=await client.from('order_items').select('*').in('order_id',ids).order('created_at',{ascending:true}).order('id').range(offset,offset+499);if(page.error)throw page.error;rows.push(...(page.data||[]));if((page.data||[]).length<500)break;}}
    return {orders:{data:filtered,error:null},items:{data:rows,error:null}};
  }
  let loadPromise=null;
  function loadAll(silent=false,reuseCatalogue=false){
    if(loadPromise)return loadPromise;
    loadPromise=loadPortalData(silent,reuseCatalogue).finally(()=>{loadPromise=null;});return loadPromise;
  }
  async function loadPortalData(silent=false,reuseCatalogue=false){
    if(!silent){state.loading=true;render();}state.error='';try{
      const client=sb();
      // Requests below do not depend on the catalogue; issue them in parallel.
      const refreshAdminFeed=requested==='admin'&&!(reuseCatalogue&&['stock','customisable'].includes(state.view));
      const backgroundAdmin=refreshAdminFeed?Promise.allSettled([
        client.from('redeem_codes').select('*').order('created_at',{ascending:false}),
        B.listProfiles(),B.adminFeed?.()
      ]):null;
      if(requested==='staff'){
        const catalog=await B.hydrate({force:!reuseCatalogue});state.settings=catalog.settings||S.getSettings?.()||{};state.products=catalog.products;state.categories=[];state.subcategories=[];state.customCatalogCategories=catalog.customCategories||[];state.customCatalogItems=catalog.customItems||[];state.customCatalogFabrics=[];state.customSportswearFabrics=[];state.customSportswearTypes=[];state.customPrintTypes=[];
      }else{
        const catalog=await B.hydrate({force:!reuseCatalogue});
        state.settings=S.getSettings?.()||{};state.products=catalog.products;state.categories=catalog.rawCategories;state.subcategories=catalog.rawSubcategories;
        state.customSchemaReady=catalog.customSchemaReady;state.sportswearSchemaReady=catalog.sportswearSchemaReady;
        const rawCustomCategories=catalog.customCategories||[];state.customCatalogCategories=rawCustomCategories.map(c=>String(c.name||'').trim().toLowerCase()==='kids uniform'?{...c,name:'Uniform',description:String(c.description||'').replace(/Kids uniform/gi,'Uniform')}:c);state.customCatalogItems=catalog.customItems;state.customCatalogFabrics=catalog.customFabrics;state.customSportswearFabrics=catalog.customSportswearFabrics;state.customSportswearTypes=catalog.customSportswearTypes;state.customPrintTypes=catalog.customPrintTypes||[];
        if(refreshAdminFeed){
          const [redeemResult,profileResult,feedResult]=await backgroundAdmin;
          if(redeemResult.status==='fulfilled'&&!redeemResult.value?.error)state.redeemCodes=redeemResult.value?.data||[];
          if(profileResult.status==='fulfilled')state.profiles=profileResult.value||[];
          const feed=feedResult.status==='fulfilled'?feedResult.value:null;
          // Read enquiry activity from both paths and merge it. This keeps the
          // Enquiry menu working even when the deployed admin-user function is
          // older or a historic Custom Catalogue event used a different name.
          const directEnquiries=Array.isArray(feed?.enquiries)?[]:await directAdminEnquiries(client);
          if(feed?.orders&&feed?.orderItems){
            state.orders=feed.orders||[];state.orderItems=feed.orderItems||[];
          }else{
            const orderData=await loadOrders(client),{orders,items}=orderData;if(orders.error)throw orders.error;if(items.error)throw items.error;state.orders=orders.data||[];state.orderItems=items.data||[];
          }
          // Custom Catalogue enquiries are now saved in the same orders/order_items
          // system as customer orders. Build the Enquiry menu from those rows too,
          // so it works even if an older admin-user feed does not return activity.
          state.enquiries=mergeEnquiries(feed?.enquiries||[],directEnquiries,orderBackedCatalogEnquiries(state.orders,state.orderItems));
        }
      }
    }catch(e){state.error=e.message||String(e);}finally{state.loading=false;render();}
  }
  function syncReadyMadeHighlights(){if(!state.editor)return;const main=root.querySelector('[data-rm-item-highlight-list]');if(main)state.editor.highlights=highlightRowsFromDom(main,'rm-item-highlight');root.querySelectorAll('[data-rm-variant-highlight-list]').forEach(list=>{const n=Number(list.dataset.rmVariantHighlightList);if(state.editor.variants?.[n])state.editor.variants[n].highlights=highlightRowsFromDom(list,'rm-variant-highlight');});}
  function bindReadyMadeHighlights(){
    root.querySelector('[data-rm-item-highlight-add]')?.addEventListener('click',()=>{syncProductEditor();state.editor.highlights=tidyHighlights(state.editor.highlights);if(state.editor.highlights.length>=30){notify('Maximum 30 details.');return;}state.editor.highlights.push({name:'',value:''});render();});
    root.querySelectorAll('[data-rm-item-highlight-remove]').forEach(b=>b.addEventListener('click',()=>{syncProductEditor();state.editor.highlights.splice(Number(b.dataset.rmItemHighlightRemove),1);render();}));
    root.querySelectorAll('[data-rm-variant-highlight-add]').forEach(b=>b.addEventListener('click',()=>{syncProductEditor();const v=state.editor.variants[Number(b.dataset.rmVariantHighlightAdd)];if(!v)return;v.highlights=tidyHighlights(v.highlights);if(v.highlights.length>=30){notify('Maximum 30 variant details.');return;}v.highlights.push({name:'',value:''});render();}));
    root.querySelectorAll('[data-rm-variant-highlight-remove]').forEach(b=>b.addEventListener('click',()=>{syncProductEditor();const v=state.editor.variants[Number(b.dataset.highlightVariant)];if(!v)return;v.highlights=tidyHighlights(v.highlights);v.highlights.splice(Number(b.dataset.rmVariantHighlightRemove),1);render();}));
    root.querySelectorAll('[data-rm-item-highlight-move],[data-rm-variant-highlight-move]').forEach(b=>b.addEventListener('click',()=>{syncProductEditor();const variant=b.hasAttribute('data-rm-variant-highlight-move'),index=Number(variant?b.dataset.rmVariantHighlightMove:b.dataset.rmItemHighlightMove),row=variant?state.editor?.variants?.[Number(b.dataset.highlightVariant)]:state.editor;if(!row)return;row.highlights=tidyHighlights(row.highlights);if(reorderHighlights(row.highlights,index,b.dataset.direction))render();}));
  }
  function syncProductEditor(){if(!state.editor)return;root.querySelectorAll('[data-p]').forEach(el=>{let v=el.type==='checkbox'?el.checked:el.value;if(['price','mrp','stock'].includes(el.dataset.p))v=Number(v||0);state.editor[el.dataset.p]=v;});root.querySelectorAll('[data-v]').forEach(el=>{const i=Number(el.dataset.i);if(!state.editor.variants[i])return;let v=el.value;if(['stock','price'].includes(el.dataset.v))v=Number(v||0);if(el.dataset.v==='mrp')v=String(v).trim()===''?null:Number(v);state.editor.variants[i][el.dataset.v]=v;});root.querySelectorAll('[data-v-active]').forEach(el=>{const i=Number(el.dataset.vActive);if(state.editor.variants[i])state.editor.variants[i].active=el.checked;});syncReadyMadeHighlights();}
  async function persistProduct(closeAfter=false){syncProductEditor();const p=state.editor;if(!p)return false;if(!String(p.name||'').trim()||!p.categoryId){notify('Enter a product name and select a category.');return false;}try{const previous=state.products.find(x=>String(x.id)===String(p.id));const saved=await B.upsertProduct({...p,audience:'retail'});const catalog=await B.hydrate();state.products=catalog.products||B.portalProducts?.()||S.getProducts();const mapped=state.products.find(x=>String(x.id)===String(saved.id))||{...p,id:saved.id};if(closeAfter)state.editor=null;else state.editor=structured(mapped);state.editSections={};render();const warning=await cleanupSavedImages(previous,mapped);notify(warning||(closeAfter?'Ready Made item created.':'Product saved.'));return true;}catch(err){notify(err.message||'Could not save product');return false;}}
  async function saveProduct(e){e.preventDefault();const button=e.currentTarget.querySelector('[type=submit]');if(button){button.disabled=true;button.setAttribute('aria-busy','true');}try{await persistProduct(!state.editor?.id);}finally{if(button?.isConnected){button.disabled=false;button.removeAttribute('aria-busy');}}}
  async function uploadMany(files,folder){const out=[];for(const f of files)out.push(await B.uploadImage(f,folder));return out;}
  async function cleanupSavedImages(before,after){try{await B.cleanupRemovedImages(before,after);return '';}catch(e){return 'Saved, but R2 cleanup failed: '+(e.message||'retry needed');}}
  async function removeOwnedImage(url){if(!url)return;const key=B.catalogueImageKeys(url)[0];if(key&&B.catalogueImageKeys(state.editor||state.customItemEditor).includes(key))return;try{await B.deleteImage?.(url);}catch(err){throw new Error(err.message||'Could not remove image from storage');}}
  const stockPending=new Set();
  async function adjustStock(id,kind,delta){if(stockPending.has(id))return;stockPending.add(id);const button=[...root.querySelectorAll('[data-stock-change]')].find(el=>el.dataset.stockChange===id);if(button)button.disabled=true;try{const client=sb();const reason=requested==='staff'?'Staff marked as sold':'Admin stock adjustment';let r;if(kind==='custom-size'){const row=stockRows().find(x=>x.kind==='custom-size'&&x.id===id);if(!row)throw new Error('This option is no longer available.');if(delta>=0)throw new Error('Only sold quantities can be deducted.');r=await client.rpc('mark_custom_variant_sold',{p_item:row.itemId,p_variant:row.variantId,p_size:row.size,p_quantity:-delta});}else if(kind==='product-variant')r=await client.rpc('adjust_stock',{p_variant:id,p_delta:delta,p_reason:reason});else r=await client.rpc('adjust_product_stock',{p_product:id,p_delta:delta,p_reason:reason});if(r.error)throw r.error;await loadAll();notify(requested==='staff'?'Marked as sold. Stock updated on server.':'Stock updated.');}catch(e){notify(e.message||'Stock update failed');}finally{stockPending.delete(id);if(button?.isConnected)button.disabled=false;}}

  let orderCacheSource=null,orderCache=new Map();
  function itemMoveButtons(item){
    if(requested==='staff')return '';
    if(orderCacheSource!==state.customCatalogItems){
      orderCacheSource=state.customCatalogItems;orderCache=new Map();
      for(const row of state.customCatalogItems){const key=String(row.category_id),rows=orderCache.get(key);if(rows)rows.push(row);else orderCache.set(key,[row]);}
      for(const rows of orderCache.values())rows.sort((a,b)=>Number(a.sort_order||0)-Number(b.sort_order||0)||(Date.parse(b.created_at||'')||0)-(Date.parse(a.created_at||'')||0)||String(a.id).localeCompare(String(b.id)));
    }
    const rows=orderCache.get(String(item.category_id))||[],n=rows.findIndex(x=>String(x.id)===String(item.id));
    return '<div class="category-order-controls"><button type="button" data-item-move="up" data-id="'+esc(item.id)+'" '+(n<=0?'disabled':'')+' aria-label="Move item up">↑</button><button type="button" data-item-move="down" data-id="'+esc(item.id)+'" '+(n===rows.length-1?'disabled':'')+' aria-label="Move item down">↓</button></div>';
  }
  let itemMoving=false;
  async function moveItem(id,direction){if(itemMoving)return;const item=state.customCatalogItems.find(x=>x.id===id);if(!item)return;const rows=state.customCatalogItems.filter(x=>x.category_id===item.category_id).slice().sort((a,b)=>Number(a.sort_order||0)-Number(b.sort_order||0)||String(a.id).localeCompare(String(b.id))),n=rows.findIndex(x=>x.id===id),to=n+(direction==='up'?-1:1);if(to<0||to>=rows.length)return;[rows[n],rows[to]]=[rows[to],rows[n]];itemMoving=true;try{const r=await sb().rpc('reorder_custom_items',{p_category:item.category_id,p_ids:rows.map(x=>x.id)});if(r.error)throw r.error;await loadAll(true);notify('Card position saved.');}catch(e){notify(e.message||'Could not move card.');}finally{itemMoving=false;}}
  async function addStaffStock(id){
    if(requested!=='staff'||stockPending.has(id))return;
    const row=stockRows().find(r=>r.id===id);
    if(!row){notify('Item not found. Search again.');return;}
    if(row.unlimited){notify('Unlimited stock does not need adjustment.');return;}
    const input=[...root.querySelectorAll('[data-stock-amount]')].find(el=>el.dataset.stockAmount===id);
    const quantity=Number(input?.value);
    if(!Number.isSafeInteger(quantity)||quantity<1||quantity>10000){notify('Enter a whole number from 1 to 10,000.');return;}
    if(!window.confirm('Add '+quantity+' to stock for '+row.name+' ('+row.option+')?\nCurrent: '+row.stock+'  →  New: '+(row.stock+quantity)+'\n\nConfirm to update inventory.'))return;
    stockPending.add(id);
    const button=[...root.querySelectorAll('[data-stock-submit]')].find(el=>el.dataset.stockSubmit===id);
    if(button)button.disabled=true;
    try{
      const result=await sb().rpc('staff_add_stock',{
        p_kind:row.kind,p_id:row.itemId||row.id,p_option:row.variantId||null,p_size:row.size||null,p_quantity:quantity
      });
      if(result.error)throw result.error;
      await loadAll(false,false);
      notify('Added '+quantity+' to stock successfully.');
    }catch(error){
      notify(error.message||'Could not add stock. Confirm the v202 SQL migration was installed.');
    }finally{stockPending.delete(id);if(button?.isConnected)button.disabled=false;}
  }
  async function markStaffSold(id){
    if(requested!=='staff'||stockPending.has(id))return;
    const row=stockRows().find(r=>r.id===id);
    if(!row){notify('Item not found. Search again.');return;}
    if(row.unlimited){notify('Unlimited stock does not need stock deduction.');return;}
    const input=[...root.querySelectorAll('[data-stock-amount]')].find(el=>el.dataset.stockAmount===id);
    const quantity=Number(input?.value);
    if(!Number.isSafeInteger(quantity)||quantity<1||quantity>10000){notify('Enter a whole number from 1 to 10,000.');return;}
    if(quantity>row.stock){notify('Only '+row.stock+' available.');return;}
    if(!window.confirm('Mark '+quantity+' as sold for '+row.name+' ('+row.option+')?\nCurrent: '+row.stock+'  →  Remaining: '+(row.stock-quantity)+'\n\nConfirm to deduct stock.'))return;
    if(row.kind!=='printable-size'){
      await adjustStock(id,row.kind,-quantity);
      return;
    }
    stockPending.add(id);
    const button=[...root.querySelectorAll('[data-stock-submit]')].find(el=>el.dataset.stockSubmit===id);
    if(button)button.disabled=true;
    try{
      const result=await sb().rpc('staff_mark_printable_sold',{p_item:row.itemId,p_size:row.size,p_quantity:quantity});
      if(result.error)throw result.error;
      await loadAll(false,false);
      notify('Marked '+quantity+' as sold. Stock updated.');
    }catch(error){notify(error.message||'Unable to mark as sold. Install v204 printable sold SQL.');}
    finally{stockPending.delete(id);if(button?.isConnected)button.disabled=false;}
  }
  function bind(){
    bindIdCardAdmin();
    root.querySelectorAll('[data-item-move]').forEach(b=>b.addEventListener('click',()=>moveItem(b.dataset.id,b.dataset.itemMove)));
    root.querySelector('[data-separate-variants]')?.addEventListener('change',async e=>{const files=[...e.target.files||[]];if(!files.length)return;syncCustomItemEditor();const editor=state.customItemEditor,cfg=uniformConfig(editor);e.target.disabled=true;let count=0;try{for(const file of files){const url=await B.uploadImage(file,'custom-catalog/variants'),id='custom-'+crypto.randomUUID(),base=file.name.replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').trim()||'Variant';let name=base,n=2;while(uniformAllVariants(cfg).some(v=>v.name.toLowerCase()===name.toLowerCase()))name=base+' '+n++;cfg.top.push({...defaultUniformVariant(id,name),enabled:true,images:[url]});cfg.variant_order.push(id);count++;applyUniformConfig(editor,cfg);}notify(count+' variants added. Set sizes and stock, then save.');}catch(err){notify(count+' variants added. '+(err.message||'Upload failed; retry remaining images.'));}finally{render();}});

    root.querySelector('#portalLogin')?.addEventListener('submit',async e=>{e.preventDefault();const button=e.currentTarget.querySelector('button[type="submit"]');if(button.disabled)return;button.disabled=true;button.textContent='Signing in…';state.error='';const fd=new FormData(e.currentTarget);try{state.profile=await B.staffSignIn(fd.get('username'),fd.get('password'));if(!roleOkay()||isIdCardPhotoPage){render();return;}await loadAll();if(state.view==='idCardOrders')void loadIdCardOrders();}catch(err){state.error=err.message||'Login failed';render();}});
    root.querySelectorAll('[data-view]').forEach(x=>x.addEventListener('click',()=>{const previousView=state.view;state.view=x.dataset.view;state.menu=false;state.editor=null;state.customItemEditor=null;state.customCatalogCategoryOpen='';state.customCatalogCategorySettings='';state.categoryEditor=null;state.customCategoryEditor=null;state.detailOrderId='';state.detailEnquiryId='';state.query='';render();if(state.view==='idCardOrders')void loadIdCardOrders();if(requested==='admin'&&['stock','customisable'].includes(previousView)&&['dashboard','orders','carts','activity','catalogEnquiries'].includes(state.view))void loadAll(true,true);if(state.view==='customers')void loadCustomerDirectory();if(state.view==='categories'&&requested==='admin')void refreshCategoryAudience();if(state.view==='accounts')void refreshCustomerLogins().then(()=>{if(state.view==='accounts')render();});else state.newCustomerLoginId='';window.scrollTo(0,0);}));
    root.querySelector('[data-action="menu"]')?.addEventListener('click',()=>{state.menu=!state.menu;render();});
    root.querySelectorAll('[data-action="logout"]').forEach(x=>x.addEventListener('click',async()=>{await B.staffSignOut();state.profile=null;clearIdCardOrderInbox();render();}));
    root.querySelector('#idCardOrderFilter')?.addEventListener('change',e=>{state.idCardOrderFilter=e.target.value;state.detailOrderId='';render();});
    root.querySelector('[data-action="download-id-card-orders"]')?.addEventListener('click',()=>void downloadIdCardOrders());
    root.querySelector('[data-action="download-id-card-list-pdf"]')?.addEventListener('click',()=>void downloadIdCardListPdf());
    root.querySelector('[data-action="open-store"]')?.addEventListener('click',()=>location.href='index.html');
    root.querySelectorAll('[data-action="refresh-data"]').forEach(x=>x.addEventListener('click',()=>state.view==='idCardOrders'?loadIdCardOrders():state.view==='customers'?loadCustomerDirectory(true):loadAll(false)));root.querySelector('[data-action="customer-refresh"]')?.addEventListener('click',()=>loadCustomerDirectory(true));
    root.querySelector('#newRedeemCode')?.addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget;if(!form.reportValidity())return;const fd=new FormData(form),code=String(fd.get('code')||'').trim().toUpperCase(),amount=Number(fd.get('amount')),min_order_total=Number(fd.get('min_order_total')||0),max_uses=fd.get('max_uses')?Number(fd.get('max_uses')):null,expires_at=fd.get('expires_at')?new Date(fd.get('expires_at')).toISOString():null;if(!/^[A-Z0-9_-]{3,32}$/.test(code)||!(amount>0)){notify('Enter a valid code and discount.');return;}const button=form.querySelector('[type=submit]');button.disabled=true;try{const q=await sb().from('redeem_codes').insert({code,amount,min_order_total,max_uses,expires_at,active:true});if(q.error)throw q.error;const list=await sb().from('redeem_codes').select('*').order('created_at',{ascending:false});if(list.error)throw list.error;state.redeemCodes=list.data||[];render();notify('Redeem code created.');}catch(err){button.disabled=false;notify(err.message||'Could not create code. Run v164 SQL first.');}});
    root.querySelectorAll('[data-redeem-edit]').forEach(form=>form.addEventListener('submit',async e=>{e.preventDefault();if(!form.reportValidity())return;const fd=new FormData(form),amount=Number(fd.get('amount')),min_order_total=Number(fd.get('min_order_total')||0),max_uses=fd.get('max_uses')?Number(fd.get('max_uses')):null,expires_at=fd.get('expires_at')?new Date(fd.get('expires_at')).toISOString():null,active=fd.get('active')==='on';if(!(amount>0)){notify('Enter a valid discount amount.');return;}const button=form.querySelector('[type=submit]');button.disabled=true;try{const q=await sb().from('redeem_codes').update({amount,min_order_total,max_uses,expires_at,active,updated_at:new Date().toISOString()}).eq('id',form.dataset.redeemEdit);if(q.error)throw q.error;const list=await sb().from('redeem_codes').select('*').order('created_at',{ascending:false});if(list.error)throw list.error;state.redeemCodes=list.data||[];render();notify('Redeem code saved.');}catch(err){button.disabled=false;notify(err.message||'Could not save code.');}}));
    root.querySelector('#designerPricingForm')?.addEventListener('submit',async e=>{e.preventDefault();if(requested!=='admin')return;const fd=new FormData(e.currentTarget),payload={id:1,updated_at:new Date().toISOString()};for(const [key,value] of fd.entries()){const n=Number(value);if(!Number.isFinite(n)||n<0){notify('Enter valid pricing values.');return;}payload[key]=n;}const t2=Number(payload.custom_qty_tier2_min),t3=Number(payload.custom_qty_tier3_min),t4=Number(payload.custom_qty_tier4_min);if(!(t2>=2&&t3>t2&&t4>t3)){notify('Quantity tier start values must increase in order.');return;}if(Number(payload.custom_large_print_threshold_pct)<1||Number(payload.custom_large_print_threshold_pct)>100){notify('Large print threshold must be between 1% and 100%.');return;}try{const r=await sb().from('store_settings').upsert(payload).select().single();if(r.error)throw r.error;await B.hydrate({force:true});state.settings=S.getSettings?.()||{};state.editSections['pricing-settings']=false;render();notify('Customizer pricing saved.');}catch(err){notify((err.message||'Could not save pricing')+' The required pricing columns are not installed in Supabase yet.');}});
    root.querySelectorAll('[name="category_type"]').forEach(x=>x.addEventListener('change',()=>{state.categoryType=x.value;render();}));
    root.querySelector('#unifiedCategoryForm')?.addEventListener('submit',async e=>{e.preventDefault();const fd=new FormData(e.currentTarget),type=state.customCategoryEditor?(state.customCatalogCategories.find(c=>c.id===state.customCategoryEditor)?.catalogue_section||'custom'):String(fd.get('category_type')||state.categoryType||'custom'),name=String(fd.get('name')||'').trim(),description=String(fd.get('description')||'').trim(),file=fd.get('image'),wasEditing=!!(state.categoryEditor||state.customCategoryEditor);if(!name){notify('Category name is required.');return;}try{let oldUrl='',newUrl='';if(type==='custom'||type==='ready'){const old=state.customCatalogCategories.find(c=>c.id===state.customCategoryEditor);oldUrl=old?.image_url||'';newUrl=file?.size?await B.uploadImage(file,'custom-catalog/categories'):oldUrl;const payload={id:old?.id||undefined,catalogue_section:type,name,description,item_editor_type:type==='ready'?'uniform':String(fd.get('item_editor_type')||categoryMode(old||{name})),image_url:newUrl,sort_order:old?Number(old.sort_order||0):nextCategoryOrder(state.customCatalogCategories),active:fd.get('active')==='on',shareable:true,updated_at:new Date().toISOString()};const r=await sb().from('custom_catalog_categories').upsert(payload).select().single();if(r.error)throw r.error;await saveCategoryAudience(r.data.id,e.currentTarget);}else{const old=state.categories.find(c=>c.id===state.categoryEditor);oldUrl=old?.image_url||'';newUrl=file?.size?await B.uploadImage(file,'categories'):oldUrl;await B.upsertCategory({id:old?.id||undefined,name,image:newUrl,sub:description,active:true,sort_order:old?Number(old.sort_order||0):nextCategoryOrder(state.categories)});}const cleanupWarning=file?.size&&oldUrl&&oldUrl!==newUrl?await cleanupSavedImages(oldUrl,newUrl):'';state.categoryEditor=null;state.customCategoryEditor=null;state.categoryType='custom';state.editSections={};await loadAll();notify(cleanupWarning||(wasEditing?'Category updated.':'Category added.'));}catch(err){notify(err.message||'Could not save category');}});
    root.querySelector('[data-action="cancel-unified-category-edit"]')?.addEventListener('click',()=>{state.categoryEditor=null;state.customCategoryEditor=null;render();});
    root.querySelector('[data-remove-category-image]')?.addEventListener('click',async e=>{const btn=e.currentTarget,type=btn.dataset.removeCategoryImage,id=btn.dataset.id;if(!id)return;try{if(type==='custom'){const row=state.customCatalogCategories.find(c=>String(c.id)===String(id)),url=row?.image_url||'';const r=await sb().from('custom_catalog_categories').update({image_url:'',updated_at:new Date().toISOString()}).eq('id',id);if(r.error)throw r.error;if(row)row.image_url='';await removeOwnedImage(url);}else{const row=state.categories.find(c=>String(c.id)===String(id)),url=row?.image_url||'';await B.upsertCategory({id:row.id,name:row.name,image:'',sub:row.subtitle||'',active:row.active!==false,sort_order:Number(row.sort_order||0)});if(row)row.image_url='';await removeOwnedImage(url);}await loadAll(true);notify('Category image removed from website. Saved order images are retained.');}catch(err){notify(err.message||'Could not remove category image');}});
    root.querySelector('[data-action="new-product"]')?.addEventListener('click',()=>beginProduct(null));
    root.querySelectorAll('[data-action="edit-product"]').forEach(x=>x.addEventListener('click',()=>beginProduct(state.products.find(p=>p.id===x.dataset.id))));
    root.querySelector('[data-action="cancel-product"]')?.addEventListener('click',()=>{state.editor=null;render();});
    root.querySelector('#productEditor')?.addEventListener('submit',saveProduct);
    if(state.editor)bindReadyMadeHighlights();
    root.querySelectorAll('[data-p]').forEach(x=>x.addEventListener('change',()=>{syncProductEditor();if(x.dataset.p==='categoryId')state.editor.subcategoryId='';if(['categoryId','type','optionTitle'].includes(x.dataset.p))render();}));
    root.querySelector('[data-action="add-variant"]')?.addEventListener('click',()=>{syncProductEditor();state.editor.variants.push({color:'',size:'',stock:0,price:Number(state.editor.price||0),barcode:'',image:'',active:true});render();});
    root.querySelector('[data-action=\"quick-add-variants\"]')?.addEventListener('click',()=>{syncProductEditor();const values=String(root.querySelector('#variantQuickValues')?.value||'').split(/[,\n|]+/).map(v=>v.trim()).filter(Boolean);if(!values.length){notify('Enter one or more option values.');return;}const color=state.editor.type==='Colour + Option'?String(root.querySelector('#variantQuickColor')?.value||'').trim():'';if(state.editor.type==='Colour + Option'&&!color){notify('Enter the colour for these options.');return;}const qty=Math.max(0,Number(root.querySelector('#variantQuickQty')?.value||0)),price=Number(root.querySelector('#variantQuickPrice')?.value||state.editor.price||0);values.forEach(size=>{const exists=state.editor.variants.some(v=>String(v.color||'').trim().toLowerCase()===color.toLowerCase()&&String(v.size||'').trim().toLowerCase()===size.toLowerCase());if(!exists)state.editor.variants.push({color,size,stock:qty,price,mrp:null,barcode:'',image:'',active:true});});render();});
    root.querySelectorAll('[data-remove-variant]').forEach(x=>x.addEventListener('click',()=>{syncProductEditor();state.editor.variants.splice(Number(x.dataset.removeVariant),1);render();}));
    root.querySelectorAll('[data-size-reorder]').forEach(button=>button.addEventListener('click',event=>{
      event.preventDefault();event.stopPropagation();
      const kind=button.dataset.sizeReorder,index=Number(button.dataset.index),direction=button.dataset.direction;
      if(kind==='product'){
        if(!state.editor)return;
        syncProductEditor();
        if(moveImageInList(state.editor.variants,index,direction))render();
      }else if(kind==='uniform'){
        if(!state.customItemEditor)return;
        const cfg=syncUniformEditorFromDom()||uniformConfig(state.customItemEditor);
        const variant=uniformAllVariants(cfg).find(row=>String(row.id)===String(button.dataset.uniformId));
        if(variant&&moveImageInList(variant.sizes,index,direction)){applyUniformConfig(state.customItemEditor,cfg);render();}
      }else if(kind==='jersey'){
        if(!state.customItemEditor)return;
        syncCustomItemEditor();
        const sizes=state.customItemEditor.fabric_options?.sportswear_sizes;
        if(moveImageInList(sizes,index,direction))render();
      }
    }));

    root.querySelectorAll('[data-image-reorder]').forEach(button=>button.addEventListener('click',event=>{
      event.preventDefault();
      const index=Number(button.dataset.imageIndex),direction=button.dataset.direction,kind=button.dataset.imageReorder;
      if(kind==='product'){
        if(!state.editor)return;syncProductEditor();
        if(moveImageInList(state.editor.images,index,direction))render();
      }else if(kind==='custom'){
        if(!state.customItemEditor)return;syncCustomItemEditor();
        if(moveImageInList(state.customItemEditor.images,index,direction))render();
      }else if(kind==='uniform'){
        if(!state.customItemEditor)return;syncCustomItemEditor();
        const {cfg,v}=uniformVariantByEditor(button.dataset.variantId);
        if(v&&moveImageInList(v.images,index,direction)){
          applyUniformConfig(state.customItemEditor,cfg);render();
        }
      }
    }));
    root.querySelectorAll('[data-remove-product-image]').forEach(x=>x.addEventListener('click',async()=>{syncProductEditor();const i=Number(x.dataset.removeProductImage),url=state.editor.images?.[i];if(!url)return;state.editor.images.splice(i,1);if(state.editor.id){const ok=await persistProduct(false);if(!ok){state.editor.images.splice(i,0,url);render();return;}}else render();try{await removeOwnedImage(url);notify('Image removed; any still-referenced R2 file is retained.');}catch(err){notify(err.message||'Image removed from item, but storage cleanup failed.');}}));
    root.querySelector('#productCardImage')?.addEventListener('change',async e=>{syncProductEditor();const file=e.currentTarget.files?.[0];if(!file)return;try{state.editor.cardImage=await B.uploadImage(file,'products/card-images');if(state.editor.id)await persistProduct(false);else render();}catch(err){notify(err.message||'Card image upload failed');}});
    root.querySelector('[data-remove-product-cover]')?.addEventListener('click',async()=>{syncProductEditor();const old=state.editor.cardImage;state.editor.cardImage='';if(state.editor.id)await persistProduct(false);else{render();try{await removeOwnedImage(old);}catch(e){notify(e.message);}}});
    root.querySelector('#productImages')?.addEventListener('change',async e=>{syncProductEditor();try{const urls=await uploadMany([...e.target.files],'products');state.editor.images.push(...urls);render();}catch(err){notify(err.message||'Upload failed');}});
    root.querySelectorAll('[data-variant-image-upload]').forEach(x=>x.addEventListener('change',async e=>{syncProductEditor();const i=Number(x.dataset.variantImageUpload),file=e.target.files?.[0];if(!file)return;try{const url=await B.uploadImage(file,'variants'),color=String(state.editor.variants[i]?.color||'').trim();if(state.editor.type==='Colour + Option'&&color)state.editor.variants.forEach(v=>{if(String(v.color||'').trim().toLowerCase()===color.toLowerCase())v.image=url;});else state.editor.variants[i].image=url;render();}catch(err){notify(err.message||'Option image upload failed');}}));
    root.querySelectorAll('[data-clear-variant-image]').forEach(x=>x.addEventListener('click',async()=>{syncProductEditor();const i=Number(x.dataset.clearVariantImage),url=state.editor.variants[i]?.image||'',color=String(state.editor.variants[i]?.color||'').trim();if(!url)return;const affected=[];state.editor.variants.forEach((v,n)=>{if((state.editor.type==='Colour + Option'&&color&&String(v.color||'').trim().toLowerCase()===color.toLowerCase())||n===i){if(v.image===url){affected.push(n);v.image='';}}});if(state.editor.id){const ok=await persistProduct(false);if(!ok){affected.forEach(n=>{if(state.editor.variants[n])state.editor.variants[n].image=url;});render();return;}}else render();try{await removeOwnedImage(url);notify('Option image removed; any still-referenced R2 file is retained.');}catch(err){notify(err.message||'Image reference removed, but storage cleanup failed.');}}));
    root.querySelectorAll('[data-action="delete-product"]').forEach(x=>x.addEventListener('click',async()=>{const p=state.products.find(v=>v.id===x.dataset.id);if(!p||!confirm('Delete '+p.name+'?'))return;const files=p;try{await B.deleteProduct(p.id);const warning=await cleanupSavedImages(files,null);state.editor=null;await loadAll();notify(warning||'Item removed; unused R2 images deleted. Referenced images retained.');}catch(e){notify(e.message||'Delete failed');}}));
    root.querySelector('#productCategoryFilter')?.addEventListener('change',e=>{state.productCategoryFilter=e.target.value;render();});
    root.querySelector('#productSearch')?.addEventListener('input',e=>{state.query=e.target.value;refreshSearchResults('productSearch');});
    root.querySelector('#stockSearch')?.addEventListener('input',e=>{state.query=e.target.value;refreshSearchResults('stockSearch');});
    root.querySelector('[data-toggle-customer-search]')?.addEventListener('click',()=>{state.customerSearchOpen=!state.customerSearchOpen;if(!state.customerSearchOpen)state.customerQuery='';render();if(state.customerSearchOpen)root.querySelector('#customerSearch')?.focus();});
    root.querySelector('#customerSearch')?.addEventListener('input',e=>{state.customerQuery=e.target.value;refreshSearchResults('customerSearch');});
    root.querySelectorAll('[data-stock-change]').forEach(x=>x.addEventListener('click',()=>{const amount=Math.max(1,Number(root.querySelector('[data-stock-amount="'+x.dataset.stockChange+'"]')?.value||1));adjustStock(x.dataset.stockChange,x.dataset.kind,amount*Number(x.dataset.sign));}));
    root.querySelector('[data-action="toggle-stock-mode"]')?.addEventListener('click',()=>{
      state.staffStockMode=state.staffStockMode==='sold'?'add':'sold';
      render();
      root.querySelector('#stockSearch')?.focus();
    });
    root.querySelectorAll('[data-stock-plus],[data-stock-minus]').forEach(button=>button.addEventListener('click',()=>{
      const id=button.dataset.stockPlus||button.dataset.stockMinus;
      const input=[...root.querySelectorAll('[data-stock-amount]')].find(el=>el.dataset.stockAmount===id);
      if(!input||input.disabled)return;
      const current=Number(input.value),valid=Number.isSafeInteger(current)&&current>=1?current:1;
      const row=stockRows().find(r=>r.id===id);
      const max=state.staffStockMode==='add'?10000:Math.min(10000,Math.max(1,Number(row?.stock)||1));
      input.value=String(Math.min(max,Math.max(1,valid+(button.hasAttribute('data-stock-plus')?1:-1))));
    }));
    if(requested==='staff')root.querySelectorAll('[data-stock-amount]').forEach(input=>input.addEventListener('change',()=>{
      const row=stockRows().find(r=>r.id===input.dataset.stockAmount);
      const max=state.staffStockMode==='add'?10000:Math.min(10000,Math.max(1,Number(row?.stock)||1));
      const value=Number(input.value);
      input.value=String(Number.isSafeInteger(value)?Math.max(1,Math.min(max,value)):1);
    }));
    root.querySelectorAll('[data-stock-submit]').forEach(button=>button.addEventListener('click',()=>{
      if(state.staffStockMode==='add')void addStaffStock(button.dataset.stockSubmit);
      else void markStaffSold(button.dataset.stockSubmit);
    }));

    root.querySelectorAll('[data-category-move]').forEach(button=>button.addEventListener('click',async e=>{
      e.preventDefault();e.stopPropagation();
      if(button.disabled)return;
      await moveCategory(button.dataset.categoryType,button.dataset.id,button.dataset.categoryMove);
    }));
    root.querySelectorAll('[data-action="edit-category"]').forEach(x=>x.addEventListener('click',()=>{state.categoryEditor=x.dataset.id;state.customCategoryEditor=null;state.categoryType='custom';state.editSections={category:false};state.view='categories';render();}));
    
    root.querySelectorAll('[data-subcategory-form]').forEach(f=>f.addEventListener('submit',async e=>{e.preventDefault();const name=new FormData(f).get('name');try{const r=await sb().from('subcategories').insert({category_id:f.dataset.subcategoryForm,name:String(name).trim()});if(r.error)throw r.error;await loadAll();notify('Subcategory added.');}catch(err){notify(err.message||'Could not add subcategory');}}));
    root.querySelectorAll('[data-action="delete-category"]').forEach(x=>x.addEventListener('click',async()=>{if(!confirm('Delete this category? Products will remain but lose their category.'))return;const cat=state.categories.find(c=>String(c.id)===String(x.dataset.id)),files=[cat?.image_url].filter(Boolean);const r=await sb().from('categories').delete().eq('id',x.dataset.id);if(r.error)notify(r.error.message);else{const warning=await cleanupSavedImages(files,null);await loadAll();notify(warning||'Category removed; unused R2 images deleted. Referenced images retained.');}}));
    root.querySelectorAll('[data-action="delete-subcategory"]').forEach(x=>x.addEventListener('click',async()=>{const r=await sb().from('subcategories').delete().eq('id',x.dataset.id);if(r.error)notify(r.error.message);else await loadAll();}));

    root.querySelectorAll('[data-action="edit-custom-category"]').forEach(x=>x.addEventListener('click',()=>{state.customCategoryEditor=x.dataset.id;state.categoryEditor=null;state.categoryType='custom';state.editSections={category:false};state.view='categories';render();if(requested==='admin')void refreshCategoryAudience();}));
    
    root.querySelectorAll('[data-action="delete-custom-category"]').forEach(x=>x.addEventListener('click',async()=>{if(!confirm('Delete this customization category and all its items?'))return;const cat=state.customCatalogCategories.find(c=>String(c.id)===String(x.dataset.id)),items=state.customCatalogItems.filter(i=>String(i.category_id)===String(x.dataset.id)),files=[cat,...items];const r=await sb().from('custom_catalog_categories').delete().eq('id',x.dataset.id);if(r.error)notify(r.error.message);else{const warning=await cleanupSavedImages(files,null);state.customCategoryEditor=null;state.customCatalogCategorySettings='';await loadAll();notify(warning||'Category removed; unused R2 images deleted. Referenced images retained.');}}));
    root.querySelectorAll('[data-action="custom-catalog-edit-category"]').forEach(button=>button.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();state.customCatalogCategorySettings=String(button.dataset.id||'');state.customCatalogCategoryOpen='';render();if(requested==='admin')void refreshCategoryAudience();window.scrollTo(0,0);}));
    root.querySelectorAll('[data-action="close-custom-category-settings"]').forEach(button=>button.addEventListener('click',()=>backInsidePortal(()=>{state.customCatalogCategorySettings='';render();window.scrollTo(0,0);})));
    root.querySelector('#customCatalogCategorySettingsForm')?.addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget,fd=new FormData(form),id=String(state.customCatalogCategorySettings||''),current=state.customCatalogCategories.find(x=>String(x.id)===id),name=String(fd.get('name')||'').trim(),file=fd.get('image');if(!current)return;if(!name){notify('Category name is required.');return;}const saveButton=form.querySelector('[type="submit"]');if(saveButton)saveButton.disabled=true;try{const oldUrl=current.image_url||'',nextUrl=file?.size?await B.uploadImage(file,'custom-catalog/categories'):oldUrl;const payload={name,description:String(fd.get('description')||'').trim(),item_editor_type:String(fd.get('item_editor_type')||categoryMode(current)),image_url:nextUrl,active:fd.get('active')==='on',shareable:true,updated_at:new Date().toISOString()};const result=await sb().from('custom_catalog_categories').update(payload).eq('id',id);if(result.error)throw result.error;await saveCategoryAudience(id,form);const cleanupWarning=file?.size&&oldUrl&&oldUrl!==nextUrl?await cleanupSavedImages(oldUrl,nextUrl):'';state.customCatalogCategorySettings='';await loadAll();notify(cleanupWarning||'Category saved.');}catch(err){notify(err.message||'Could not save category.');if(saveButton)saveButton.disabled=false;}});
    root.querySelectorAll('[data-action="open-custom-catalog-category"]').forEach(x=>x.addEventListener('click',()=>{state.customCatalogCategoryOpen=String(x.dataset.id||'');state.customCatalogQuery='';state.customCatalogSearchOpen=false;render();window.scrollTo(0,0);}));
    root.querySelectorAll('[data-custom-category-visible]').forEach(x=>x.addEventListener('change',async e=>{e.stopPropagation();const id=String(x.dataset.id||''),value=!!x.checked;try{const r=await sb().from('custom_catalog_categories').update({active:value,shareable:true,updated_at:new Date().toISOString()}).eq('id',id);if(r.error)throw r.error;const c=state.customCatalogCategories.find(v=>String(v.id)===id);if(c){c.active=value;c.shareable=true;}render();notify(value?'Category visible in public catalogue.':'Category hidden from public catalogue, accessible by its normal category link.');}catch(err){x.checked=!value;notify(err.message||'Could not update category visibility');}}));
    root.querySelectorAll('[data-copy-custom-category-link]').forEach(x=>x.addEventListener('click',async e=>{e.preventDefault();e.stopPropagation();const url=String(x.dataset.url||''),id=String(x.dataset.id||'');if(!url)return;const c=state.customCatalogCategories.find(v=>String(v.id)===id);if(c&&c.shareable===false){try{const r=await sb().from('custom_catalog_categories').update({shareable:true,updated_at:new Date().toISOString()}).eq('id',id);if(r.error)throw r.error;c.shareable=true;}catch(err){notify(err.message||'Could not enable the shared link.');return;}}try{await navigator.clipboard.writeText(url);notify('Normal category page link copied.');}catch(_){const input=x.closest('.custom-category-share-link')?.querySelector('input');input?.select?.();notify('Select and copy the category link.');}}));
    root.querySelector('[data-admin-more-items]')?.addEventListener('click',()=>{const key=String(state.customCatalogCategoryOpen)+':'+String(state.customCatalogQuery||'').trim().toLowerCase();state.adminCatalogueShown[key]=(state.adminCatalogueShown[key]||48)+48;render();});
    root.querySelector('[data-action="custom-catalog-back-categories"]')?.addEventListener('click',()=>backInsidePortal(()=>{state.customCatalogCategoryOpen='';state.customCatalogQuery='';state.customCatalogSearchOpen=false;render();window.scrollTo(0,0);}));
    root.querySelector('[data-action="new-custom-item"]')?.addEventListener('click',()=>{if(!sectionCategories().length){state.categoryType=state.view==='readyMade'?'ready':'custom';state.editor=null;state.view='categories';render();notify('Add a Customizable category first.');return;}state.editor=null;const item=blankCustomItem(),openCategory=state.customCatalogCategories.find(c=>String(c.id)===String(state.customCatalogCategoryOpen||''));if(openCategory){item.category_id=openCategory.id;Object.assign(item,customItemDefaults(openCategory.id));const mode=categoryMode(openCategory);item.fabric_options=mode==='bulk_rates'?{bulk_rate_tiers:[]}:(['tshirt','jersey','printable'].includes(mode))?{selection_mode:'all',...(mode==='printable'?{sportswear_sizes:[]}:{})}:{uniform_config:defaultUniformConfig()};}state.customItemEditor=item;state.uniformOptionsOpen=false;state.editSections={};state.editFields={};render();});
    root.querySelectorAll('[data-action="edit-custom-item"]').forEach(x=>x.addEventListener('click',async()=>{const raw=state.customCatalogItems.find(v=>v.id===x.dataset.id);if(!raw)return;const editor={...structured(raw),images:[...(raw.images||[])]};state.customCatalogCategoryOpen=String(raw.category_id||state.customCatalogCategoryOpen||'');state.customItemEditor=editor;state.uniformOptionsOpen=false;if(isTshirtCategory(raw.category_id)&&(raw.fabric_options==null||raw.fabric_options.uniform_config||Array.isArray(raw.fabric_options.types)))state.customItemEditor.fabric_options={selection_mode:'all'};if(isSportswearCategory(raw.category_id)&&(raw.fabric_options==null||raw.fabric_options.uniform_config))state.customItemEditor.fabric_options={selection_mode:'all'};state.editSections={};state.editFields={};render();}));
    root.querySelector('[data-action="toggle-custom-catalog-search"]')?.addEventListener('click',()=>{state.customCatalogSearchOpen=!state.customCatalogSearchOpen;if(!state.customCatalogSearchOpen)state.customCatalogQuery='';render();if(state.customCatalogSearchOpen)requestAnimationFrame(()=>root.querySelector('#customCatalogSearch')?.focus());});
    root.querySelector('#customCatalogSearch')?.addEventListener('input',e=>{state.customCatalogQuery=e.target.value;refreshSearchResults('customCatalogSearch');});
    root.querySelectorAll('[data-action="close-custom-item"]').forEach(x=>x.addEventListener('click',e=>{e.preventDefault();backInsidePortal(()=>{state.customItemEditor=null;state.editFields={};render();});}));
    root.querySelector('#customItemEditor')?.addEventListener('submit',saveCustomItem);
    root.querySelectorAll('[data-internal-detail]').forEach(input=>input.addEventListener('input',()=>syncItemInternalFields()));
    root.querySelectorAll('[data-copy-id-card-item-link]').forEach(button=>button.addEventListener('click',async()=>{
      const url=button.dataset.url;if(!url)return;
      try{await navigator.clipboard.writeText(url);notify('Item link copied.');}
      catch(_){const input=button.parentElement.querySelector('input');input?.focus();input?.select();try{if(document.execCommand('copy'))notify('Item link copied.');else notify('Select and copy the item link.');}catch(__){notify('Select and copy the item link.');}}
    }));
    root.querySelectorAll('[data-ci]').forEach(x=>x.addEventListener('change',()=>{const isCat=x.dataset.ci==='category_id';syncCustomItemEditor();if(isCat)render();}));
    root.querySelectorAll('[data-remove-custom-image]').forEach(x=>x.addEventListener('click',async()=>{syncCustomItemEditor();const i=Number(x.dataset.removeCustomImage),url=state.customItemEditor.images?.[i];if(!url)return;state.customItemEditor.images.splice(i,1);if(state.customItemEditor.id){const ok=await persistCustomItem(false);if(!ok){state.customItemEditor.images.splice(i,0,url);render();return;}}else render();try{const sharedByOption=usesVariantEditor(state.customItemEditor)&&uniformAllVariants(uniformConfig(state.customItemEditor)).some(v=>(v.images||[]).includes(url));const stillUsed=(state.customItemEditor.images||[]).includes(url)||state.customItemEditor.card_image_url===url||sharedByOption;if(!stillUsed)await removeOwnedImage(url);notify(stillUsed?'Default image removed; other uses are preserved.':'Default image removed. Historical order images are retained.');}catch(err){notify(err.message||'Image reference removed, but storage cleanup failed.');}}));
    root.querySelector('#customCardImage')?.addEventListener('change',async e=>{
      syncCustomItemEditor();const file=e.currentTarget.files?.[0];if(!file)return;
      const old=state.customItemEditor.card_image_url||'';
      try{const url=await B.uploadImage(file,'custom-catalog/card-images');state.customItemEditor.card_image_url=url;
        if(state.customItemEditor.id){if(!(await persistCustomItem(false))){state.customItemEditor.card_image_url=old;return;}}else render();
        if(!state.customItemEditor.id&&old&&old!==url)await removeOwnedImage(old);
      }catch(err){state.customItemEditor.card_image_url=old;notify(err.message||'Card image upload failed.');}
    });
    root.querySelector('[data-remove-custom-cover]')?.addEventListener('click',async()=>{
      syncCustomItemEditor();const old=state.customItemEditor.card_image_url||'';state.customItemEditor.card_image_url='';
      if(state.customItemEditor.id){if(!(await persistCustomItem(false))){state.customItemEditor.card_image_url=old;return;}}else{render();try{await removeOwnedImage(old);}catch(e){notify(e.message);}}
    });
    root.querySelector('#customItemImages')?.addEventListener('change',async e=>{syncCustomItemEditor();try{const files=[...e.target.files];if(!files.length)return;const urls=await uploadMany(files,'custom-catalog/items');state.customItemEditor.images=[...(state.customItemEditor.images||[]),...urls];if(state.customItemEditor.id)await persistCustomItem(false);else render();}catch(err){notify(err.message||'Upload failed');}});

    root.querySelector('[data-uniform-add-option]')?.addEventListener('click',e=>{e.preventDefault();const title=String(root.querySelector('[data-uniform-new-option-title]')?.value||'').trim(),cfg=syncUniformEditorFromDom()||uniformConfig(state.customItemEditor);if(!title){notify('Enter an option title first.');root.querySelector('[data-uniform-new-option-title]')?.focus();return;}if(uniformAllVariants(cfg).some(v=>v.name.toLowerCase()===title.toLowerCase())){notify('That option title already exists.');return;}const id='custom-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);cfg.top.push({...defaultUniformVariant(id,title),enabled:true});cfg.options_customized=true;cfg.variant_order=[...uniformAllVariants(cfg).map(v=>String(v.id))].filter((v,i,a)=>a.indexOf(v)===i);applyUniformConfig(state.customItemEditor,cfg);render();root.querySelector('[data-uniform-new-option-title]')?.focus();});
    root.querySelectorAll('[data-uniform-move]').forEach(button=>button.addEventListener('click',e=>{e.preventDefault();const cfg=syncUniformEditorFromDom()||uniformConfig(state.customItemEditor),order=uniformAllVariants(cfg).map(v=>String(v.id)),idx=order.indexOf(String(button.dataset.uniformId)),next=idx+(button.dataset.uniformMove==='up'?-1:1);if(idx<0||next<0||next>=order.length)return;[order[idx],order[next]]=[order[next],order[idx]];cfg.options_customized=true;cfg.variant_order=order;applyUniformConfig(state.customItemEditor,cfg);render();}));
    root.querySelectorAll('[data-uniform-remove-option]').forEach(button=>button.addEventListener('click',e=>{e.preventDefault();const cfg=syncUniformEditorFromDom()||uniformConfig(state.customItemEditor),v=uniformAllVariants(cfg).find(row=>String(row.id)===String(button.dataset.uniformId));if(!v)return;const hasDetails=Object.hasOwn(state.customItemEditor.fabric_options?.id_card_variant_fields||{},v.id)||(v.sizes||[]).some(r=>String(r.size||'').trim()||Number(r.stock)>0)||(v.images||[]).length>0;if(hasDetails&&!confirm('Remove '+v.name+' and its sizes, images and rates from this item?'))return;cfg.top=cfg.top.filter(row=>String(row.id)!==String(v.id));cfg.bottom=cfg.bottom.filter(row=>String(row.id)!==String(v.id));cfg.variant_order=uniformAllVariants(cfg).map(row=>String(row.id));cfg.options_customized=true;applyUniformConfig(state.customItemEditor,cfg);render();}));
    root.querySelectorAll('[data-uniform-highlight-add]').forEach(button=>button.addEventListener('click',()=>{const cfg=syncUniformEditorFromDom()||uniformConfig(state.customItemEditor),v=uniformAllVariants(cfg).find(x=>String(x.id)===String(button.dataset.uniformHighlightAdd));if(!v)return;v.highlights=tidyHighlights(v.highlights);if(v.highlights.length>=30){notify('Maximum 30 variant details.');return;}v.highlights.push({name:'',value:''});applyUniformConfig(state.customItemEditor,cfg);syncReadyStockHighlightsFromDom();render();}));
    root.querySelectorAll('[data-uniform-highlight-remove]').forEach(button=>button.addEventListener('click',()=>{const cfg=syncUniformEditorFromDom()||uniformConfig(state.customItemEditor),v=uniformAllVariants(cfg).find(x=>String(x.id)===String(button.dataset.uniformId));if(!v)return;v.highlights=tidyHighlights(v.highlights);v.highlights.splice(Number(button.dataset.uniformHighlightRemove),1);applyUniformConfig(state.customItemEditor,cfg);syncReadyStockHighlightsFromDom();render();}));
    root.querySelectorAll('[data-uniform-highlight-move]').forEach(button=>button.addEventListener('click',()=>{const cfg=syncUniformEditorFromDom()||uniformConfig(state.customItemEditor),v=uniformAllVariants(cfg).find(x=>String(x.id)===String(button.dataset.uniformId));if(!v)return;v.highlights=tidyHighlights(v.highlights);if(!reorderHighlights(v.highlights,Number(button.dataset.uniformHighlightMove),button.dataset.direction))return;applyUniformConfig(state.customItemEditor,cfg);syncReadyStockHighlightsFromDom();render();}));
    root.querySelectorAll('[data-uniform-option-title]').forEach(input=>input.addEventListener('input',()=>syncUniformEditorFromDom()));
    root.querySelector('[data-uniform-new-option-title]')?.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();root.querySelector('[data-uniform-add-option]')?.click();}});
    root.querySelectorAll('[data-uniform-default-mrp],[data-uniform-variant-size],[data-uniform-variant-stock],[data-uniform-variant-mrp],[data-uniform-variant-rate],[data-uniform-variant-title],[data-uniform-variant-description],[data-uniform-size-rate],[data-uniform-size-length],[data-uniform-size-width],[data-uniform-final-title],[data-uniform-final-description]').forEach(x=>x.addEventListener('input',()=>{syncUniformEditorFromDom();}));
    root.querySelectorAll('[data-uniform-enabled]').forEach(x=>x.addEventListener('change',()=>{syncUniformEditorFromDom();}));
    root.querySelectorAll('[data-uniform-variant-unlimited]').forEach(box=>box.addEventListener('change',()=>{const stock=uniformDomControl('[data-uniform-variant-stock]',box.dataset.uniformId,'uniformVariantStock',box.dataset.uniformVariantUnlimited);if(stock)stock.disabled=box.checked;syncUniformEditorFromDom();}));
    root.querySelectorAll('[data-uniform-add-size]').forEach(x=>x.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(!state.customItemEditor)return;const cfg=syncUniformEditorFromDom()||uniformConfig(state.customItemEditor),v=uniformAllVariants(cfg).find(row=>String(row.id)===String(x.dataset.uniformId));if(!v){notify('Could not find that uniform option.');return;}v.sizes=Array.isArray(v.sizes)?v.sizes:[];v.sizes.push({id:'size-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,6),size:'',stock:0,rate:null});v.enabled=true;applyUniformConfig(state.customItemEditor,cfg);render();requestAnimationFrame(()=>{const rows=root.querySelectorAll('[data-uniform-variant-size][data-uniform-id="'+x.dataset.uniformId+'"]');rows[rows.length-1]?.focus?.();});}));
    root.querySelectorAll('[data-uniform-remove-size]').forEach(x=>x.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(!state.customItemEditor)return;const cfg=syncUniformEditorFromDom()||uniformConfig(state.customItemEditor),v=uniformAllVariants(cfg).find(row=>String(row.id)===String(x.dataset.uniformId));if(!v)return;v.sizes.splice(Number(x.dataset.uniformRemoveSize||0),1);applyUniformConfig(state.customItemEditor,cfg);render();}));
    root.querySelectorAll('[data-uniform-images-upload]').forEach(x=>x.addEventListener('change',async e=>{syncUniformEditorFromDom();const {cfg,v}=uniformVariantByEditor(x.dataset.uniformId);const files=[...(e.target.files||[])];if(!v||!files.length)return;try{const urls=await uploadMany(files,'custom-catalog/kids-uniform');v.images=[...(v.images||[]),...urls.filter(Boolean)];v.enabled=true;applyUniformConfig(state.customItemEditor,cfg);if(state.customItemEditor.id)await persistCustomItem(false);else render();}catch(err){notify(err.message||'Image upload failed');}}));
    root.querySelectorAll('[data-uniform-image-remove]').forEach(x=>x.addEventListener('click',async()=>{syncUniformEditorFromDom();const {cfg,v}=uniformVariantByEditor(x.dataset.uniformId);if(!v)return;const idx=Number(x.dataset.imageIndex||0),old=v.images?.[idx]||'';if(!old)return;v.images.splice(idx,1);applyUniformConfig(state.customItemEditor,cfg);if(state.customItemEditor.id){const ok=await persistCustomItem(false);if(!ok){v.images.splice(idx,0,old);render();return;}}else render();try{const item=state.customItemEditor,shared=(item.images||[]).includes(old)||item.card_image_url===old||uniformAllVariants(uniformConfig(item)).some(row=>(row.images||[]).includes(old));if(!shared)await removeOwnedImage(old);}catch(_){}}));
    root.querySelectorAll('[data-action="delete-custom-item"]').forEach(x=>x.addEventListener('click',async()=>{if(!confirm('Delete this customization catalogue item?'))return;const item=state.customCatalogItems.find(v=>String(v.id)===String(x.dataset.id)),files=item;const r=await sb().from('custom_catalog_items').delete().eq('id',x.dataset.id);if(r.error)notify(r.error.message);else{const warning=await cleanupSavedImages(files,null);state.customItemEditor=null;state.editFields={};await loadAll();notify(warning||'Item removed; unused R2 images deleted. Referenced images retained.');}}));
    root.querySelector('#newFabricForm')?.addEventListener('submit',async e=>{e.preventDefault();const fd=new FormData(e.currentTarget),name=String(fd.get('name')||'').trim(),premium=Number(fd.get('premium_rate')||0),standard=Number(fd.get('standard_rate')||0),budgetRaw=String(fd.get('budget_rate')||'').trim();if(!name){notify('Fabric name is required.');return;}try{const r=await sb().from('custom_catalog_fabrics').insert({name,premium_rate:premium,standard_rate:standard,budget_rate:budgetRaw===''?null:Number(budgetRaw),active:true,sort_order:(state.customCatalogFabrics.length+1)*10}).select().single();if(r.error)throw r.error;await loadAll();notify('Fabric added.');}catch(err){notify(err.message||'Could not add fabric');}});
    root.querySelectorAll('[data-edit-fabric]').forEach(btn=>btn.addEventListener('click',async()=>{const id=btn.dataset.editFabric,key='fabric:'+id;const row=root.querySelector('[data-fabric-row="'+id+'"]'),budgetEnabled=!!row?.querySelector('[data-fabric-budget-enabled]')?.checked;const payload={name:String(row?.querySelector('[data-fabric-name]')?.value||'').trim(),premium_rate:Number(row?.querySelector('[data-fabric-premium]')?.value||0),standard_rate:Number(row?.querySelector('[data-fabric-standard]')?.value||0),budget_rate:budgetEnabled?Number(row?.querySelector('[data-fabric-budget]')?.value||0):null,active:!!row?.querySelector('[data-fabric-active]')?.checked,updated_at:new Date().toISOString()};if(!payload.name){notify('Fabric name is required.');return;}try{const r=await sb().from('custom_catalog_fabrics').update(payload).eq('id',id);if(r.error)throw r.error;state.editFields={};await loadAll();notify('Fabric pricing updated.');}catch(err){notify(err.message||'Could not update fabric');}}));
    root.querySelector('#newSportswearTypeForm')?.addEventListener('submit',async e=>{e.preventDefault();const fd=new FormData(e.currentTarget),name=String(fd.get('name')||'').trim(),adjustment=Number(fd.get('price_adjustment')||0);if(!name){notify('Sportswear type name is required.');return;}try{const r=await sb().from('custom_sportswear_types').insert({name,price_adjustment:adjustment,is_base:false,active:true,sort_order:(state.customSportswearTypes.length+1)*10}).select().single();if(r.error)throw r.error;await loadAll();notify('Sportswear type added.');}catch(err){notify(err.message||'Could not add sportswear type');}});
    root.querySelectorAll('[data-edit-sportswear-type]').forEach(btn=>btn.addEventListener('click',async()=>{const id=btn.dataset.editSportswearType,key='sportsType:'+id;const row=root.querySelector('[data-sportswear-type-row="'+id+'"]'),current=state.customSportswearTypes.find(t=>String(t.id)===String(id)),payload={name:String(row?.querySelector('[data-sportswear-type-name]')?.value||'').trim(),price_adjustment:Number(row?.querySelector('[data-sportswear-type-adjustment]')?.value||0),active:!!row?.querySelector('[data-sportswear-type-active]')?.checked,updated_at:new Date().toISOString()};if(!payload.name){notify('Sportswear type name is required.');return;}if(!Number.isFinite(payload.price_adjustment)||(current?.is_base&&payload.price_adjustment<0)){notify('Enter a valid garment rate. Round Neck cannot be negative.');return;}try{const r=await sb().from('custom_sportswear_types').update(payload).eq('id',id);if(r.error)throw r.error;state.editFields={};await loadAll();notify('Sportswear type updated.');}catch(err){notify(err.message||'Could not update sportswear type');}}));
    root.querySelector('#newSportswearFabricForm')?.addEventListener('submit',async e=>{e.preventDefault();const fd=new FormData(e.currentTarget),name=String(fd.get('name')||'').trim(),premium=Number(fd.get('premium_rate')||0),standard=Number(fd.get('standard_rate')||0),budget=Number(fd.get('budget_rate')||0);if(!name){notify('Sportswear fabric name is required.');return;}try{const r=await sb().from('custom_sportswear_fabrics').insert({name,premium_rate:premium,standard_rate:standard,budget_rate:budget,active:true,sort_order:(state.customSportswearFabrics.length+1)*10}).select().single();if(r.error)throw r.error;await loadAll();notify('Sportswear fabric added.');}catch(err){notify(err.message||'Could not add sportswear fabric');}});
    root.querySelectorAll('[data-edit-sportswear-fabric]').forEach(btn=>btn.addEventListener('click',async()=>{const id=btn.dataset.editSportswearFabric,key='sportsFabric:'+id;const row=root.querySelector('[data-sportswear-fabric-row="'+id+'"]'),payload={name:String(row?.querySelector('[data-sportswear-fabric-name]')?.value||'').trim(),premium_rate:Number(row?.querySelector('[data-sportswear-fabric-premium]')?.value||0),standard_rate:Number(row?.querySelector('[data-sportswear-fabric-standard]')?.value||0),budget_rate:Number(row?.querySelector('[data-sportswear-fabric-budget]')?.value||0),active:!!row?.querySelector('[data-sportswear-fabric-active]')?.checked,updated_at:new Date().toISOString()};if(!payload.name){notify('Sportswear fabric name is required.');return;}try{const r=await sb().from('custom_sportswear_fabrics').update(payload).eq('id',id);if(r.error)throw r.error;state.editFields={};await loadAll();notify('Sportswear fabric pricing updated.');}catch(err){notify(err.message||'Could not update sportswear fabric');}}));
    root.querySelectorAll('[data-fabric-budget-enabled]').forEach(x=>x.addEventListener('change',()=>{const input=root.querySelector('[data-fabric-budget="'+x.dataset.fabricBudgetEnabled+'"]');if(input)input.disabled=!x.checked;}));
    root.querySelector('#newCustomPrintForm')?.addEventListener('submit',async e=>{
      e.preventDefault();const f=new FormData(e.currentTarget),name=String(f.get('name')||'').trim(),standard_rate=Number(f.get('standard_rate')),large_rate=Number(f.get('large_rate')),number_rate=Number(f.get('number_rate'));
      if(!name||!Number.isFinite(standard_rate)||standard_rate<0||!Number.isFinite(large_rate)||large_rate<0||!Number.isFinite(number_rate)||number_rate<0){notify('Enter a name and valid prices.');return;}
      const sizes=[{id:'Standard',name:'Logo Size',rate:standard_rate},{id:'Large',name:'Name Size',rate:large_rate},{id:'Number',name:'Number Size',rate:number_rate}];
      try{const result=await sb().from('custom_print_types').insert({name,standard_rate,large_rate,sizes,active:true,sort_order:(state.customPrintTypes.length+1)*10});if(result.error)throw result.error;await loadAll();notify('Print type added.');}catch(err){notify(err.message||'Could not add print type');}
    });
    root.querySelectorAll('[data-edit-print]').forEach(button=>button.addEventListener('click',async()=>{
      const id=button.dataset.editPrint,key='print:'+id;
      
      const row=root.querySelector('[data-print-row="'+id+'"]'),name=String(row?.querySelector('[data-print-name]')?.value||'').trim(),active=!!row?.querySelector('[data-print-active]')?.checked;
      const sizes=[...(row?.querySelectorAll('[data-print-size-row]')||[])].map((el,index)=>({id:String(el.dataset.printSizeRow),name:['Logo Size','Name Size','Number Size'][index]||'',rate:Number(el.querySelector('[data-print-size-rate]')?.value)}));
      if(!name||!sizes.length||sizes.some(v=>!v.name||v.name.length>90||!Number.isFinite(v.rate)||v.rate<0)||new Set(sizes.map(v=>v.name.toLowerCase())).size!==sizes.length){notify('Add at least one size with a unique name and valid rate.');return;}
      const existing=state.customPrintTypes.find(v=>String(v.id)===id),payload={name,active,sizes,standard_rate:Number(sizes.find(v=>v.id==='Standard')?.rate??existing?.standard_rate??0),large_rate:Number(sizes.find(v=>v.id==='Large')?.rate??existing?.large_rate??0),updated_at:new Date().toISOString()};
      try{const result=await sb().from('custom_print_types').update(payload).eq('id',id);if(result.error)throw result.error;state.editFields={};await loadAll();notify('Print type and sizes updated.');}catch(err){notify(err.message||'Could not update print options');}
    }));
    root.querySelectorAll('[data-delete-print]').forEach(btn=>btn.addEventListener('click',async()=>{
      if(state.profile?.role!=='admin'){notify('Only an Admin can delete print types.');return;}
      const id=btn.dataset.deletePrint,record=state.customPrintTypes.find(x=>String(x.id)===String(id));
      if(!window.confirm('Delete print type "'+(record?.name||'')+'" and all its print sizes? This cannot be undone.'))return;
      try{const result=await sb().from('custom_print_types').delete().eq('id',id);if(result.error)throw result.error;await loadAll();notify('Print type deleted.');}catch(err){notify(err.message||'Could not delete print type');}
    }));
    root.querySelector('[data-add-bulk-variant]')?.addEventListener('click',()=>{
      const name=String(root.querySelector('[data-bulk-new-name]')?.value||'').trim();
      if(!name){notify('Enter a variant name.');return;}
      changeBulkVariants(rows=>{
        if(rows.length>=100){notify('Maximum 100 variants per item.');return false;}
        if(rows.some(v=>v.name.toLowerCase()===name.toLowerCase())){notify('Variant name already exists.');return false;}
        rows.push(blankBulkVariant(name));
      });
    });
    root.querySelector('[data-bulk-new-name]')?.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();root.querySelector('[data-add-bulk-variant]')?.click();}});
    const bulkId=el=>el.closest('[data-bulk-variant-card]')?.dataset.bulkVariantCard;
    const editBulk=(el,edit)=>{const id=bulkId(el);changeBulkVariants(rows=>{const index=rows.findIndex(v=>v.id===id);if(index<0)return false;return edit(rows[index],rows,index);});};
    root.querySelectorAll('[data-remove-bulk-variant]').forEach(el=>el.addEventListener('click',()=>editBulk(el,(v,rows,i)=>{rows.splice(i,1);})));
    root.querySelectorAll('[data-bulk-variant-move]').forEach(el=>el.addEventListener('click',()=>editBulk(el,(v,rows,i)=>moveImageInList(rows,i,el.dataset.bulkVariantMove))));
    root.querySelectorAll('[data-add-bulk-variant-tier]').forEach(el=>el.addEventListener('click',()=>editBulk(el,v=>{if(v.bulk_rate_tiers.length>=25){notify('Maximum 25 ranges per variant.');return false;}v.bulk_rate_tiers.push({min_qty:'',max_qty:'',unit_price:''});})));
    root.querySelectorAll('[data-remove-bulk-variant-tier]').forEach(el=>el.addEventListener('click',()=>editBulk(el,v=>{v.bulk_rate_tiers.splice(Number(el.dataset.removeBulkVariantTier),1);})));
    root.querySelectorAll('[data-bulk-highlight-add]').forEach(el=>el.addEventListener('click',()=>editBulk(el,v=>{if(v.highlights.length>=30){notify('Maximum 30 highlights.');return false;}v.highlights.push({name:'',value:''});})));
    root.querySelectorAll('[data-bulk-highlight-remove]').forEach(el=>el.addEventListener('click',()=>editBulk(el,v=>{v.highlights.splice(Number(el.dataset.bulkHighlightRemove),1);})));
    root.querySelectorAll('[data-bulk-highlight-move]').forEach(el=>el.addEventListener('click',()=>editBulk(el,v=>reorderHighlights(v.highlights,Number(el.dataset.bulkHighlightMove),el.dataset.direction))));
    root.querySelectorAll('[data-bulk-image-move]').forEach(el=>el.addEventListener('click',()=>editBulk(el,v=>moveImageInList(v.images,Number(el.dataset.index),el.dataset.bulkImageMove))));
    root.querySelectorAll('[data-bulk-image-remove]').forEach(el=>el.addEventListener('click',async()=>{let old='';editBulk(el,v=>{old=v.images.splice(Number(el.dataset.bulkImageRemove),1)[0]||'';});if(!state.customItemEditor?.id)try{await removeOwnedImage(old);}catch(e){notify(e.message);}}));
    root.querySelectorAll('[data-bulk-images-upload]').forEach(input=>input.addEventListener('change',async()=>{
      const files=[...(input.files||[])];if(!files.length)return;
      const id=bulkId(input),editor=state.customItemEditor;syncCustomItemEditor();input.disabled=true;
      const uploaded=[];
      try{for(const file of files){uploaded.push(await B.uploadImage(file,'custom-catalog/bulk-variants'));}}
      catch(err){notify(err.message||'Some variant images could not be uploaded.');}
      finally{
        if(state.customItemEditor===editor&&uploaded.length){changeBulkVariants(rows=>{const v=rows.find(v=>v.id===id);if(!v)return false;v.images.push(...uploaded);});}
        if(input.isConnected){input.disabled=false;input.value='';}
      }
    }));
    root.querySelector('[data-add-bulk-rate]')?.addEventListener('click',()=>{
      if(!state.customItemEditor)return;
      syncCustomItemEditor();
      const rows=[...(state.customItemEditor.fabric_options?.bulk_rate_tiers||[])];
      if(rows.length>=25){notify('Maximum 25 bulk price ranges.');return;}
      rows.push({min_qty:'',max_qty:'',unit_price:''});
      state.customItemEditor.fabric_options={...(state.customItemEditor.fabric_options||{}),bulk_rate_tiers:rows};
      render();
      root.querySelectorAll('[data-bulk-min]')[rows.length-1]?.focus();
    });
    root.querySelectorAll('[data-remove-bulk-rate]').forEach(button=>button.addEventListener('click',()=>{
      if(!state.customItemEditor)return;
      syncCustomItemEditor();
      const rows=[...(state.customItemEditor.fabric_options?.bulk_rate_tiers||[])];
      rows.splice(Number(button.dataset.removeBulkRate),1);
      state.customItemEditor.fabric_options={...(state.customItemEditor.fabric_options||{}),bulk_rate_tiers:rows};
      render();
    }));
    root.querySelector('[data-add-highlight]')?.addEventListener('click',()=>{
      if(!state.customItemEditor)return;
      syncCustomItemEditor();
      const rows=readyStockHighlights(state.customItemEditor);
      if(rows.length>=30){notify('Maximum 30 highlights per item.');return;}
      state.customItemEditor.fabric_options={...(state.customItemEditor.fabric_options||{}),highlights:[...rows,{name:'',value:''}]};
      render();
      const inputs=root.querySelectorAll('[data-highlight-name]');inputs[inputs.length-1]?.focus();
    });
    root.querySelectorAll('[data-remove-highlight]').forEach(btn=>btn.addEventListener('click',()=>{
      if(!state.customItemEditor)return;
      syncCustomItemEditor();
      const rows=readyStockHighlights(state.customItemEditor);
      rows.splice(Number(btn.dataset.removeHighlight),1);
      state.customItemEditor.fabric_options={...(state.customItemEditor.fabric_options||{}),highlights:rows};
      render();
    }));
    root.querySelectorAll('[data-highlight-move]').forEach(btn=>btn.addEventListener('click',()=>{if(!state.customItemEditor)return;syncCustomItemEditor();const rows=readyStockHighlights(state.customItemEditor);if(!reorderHighlights(rows,Number(btn.dataset.highlightMove),btn.dataset.direction))return;state.customItemEditor.fabric_options={...(state.customItemEditor.fabric_options||{}),highlights:rows};render();}));
    bindJerseySizeEditor();
    root.querySelector('[data-item-customize-options]')?.addEventListener('change',e=>{if(!state.customItemEditor)return;syncJerseySizesFromDom();const custom=!!e.currentTarget.checked,sportswear=isSportswearCategory(state.customItemEditor.category_id),sized=sportswear||isPrintableCategory(state.customItemEditor.category_id)||isCorporateTeeCategory(state.customItemEditor.category_id),savedSizes=sized?sportswearItemSizes(state.customItemEditor):null;const existingMrpInput=root.querySelector('[data-item-default-mrp]');const itemMrp=existingMrpInput?(existingMrpInput.value.trim()===''?null:Number(existingMrpInput.value)):state.customItemEditor.fabric_options?.default_mrp;state.customItemEditor.fabric_options={...(custom?{...(sportswear?allDefaultSportswearOptions():allDefaultFabricOptions()),selection_mode:'custom'}:{selection_mode:'all'}),...(sized?{sportswear_sizes:savedSizes}:{}),default_mrp:itemMrp,highlights:tidyHighlights(state.customItemEditor.fabric_options?.highlights)};state.editFields={};render();});
    root.querySelectorAll('[data-item-fabric-enable]').forEach(x=>x.addEventListener('change',()=>{syncJerseySizesFromDom();const id=String(x.dataset.itemFabricEnable),opts={...itemFabricOptions(state.customItemEditor),selection_mode:'custom',...((isPrintableCategory(state.customItemEditor.category_id)||isCorporateTeeCategory(state.customItemEditor.category_id))?{sportswear_sizes:sportswearItemSizes(state.customItemEditor)}:{})};if(x.checked){const f=state.customCatalogFabrics.find(v=>String(v.id)===id);opts[id]=fabricQualities(f).map(([q])=>q);}else delete opts[id];state.customItemEditor.fabric_options=opts;render();}));
    root.querySelectorAll('[data-item-fabric-quality]').forEach(x=>x.addEventListener('change',syncItemFabricSelections));
    root.querySelectorAll('[data-item-sports-type-enable]').forEach(x=>x.addEventListener('change',()=>{const id=String(x.dataset.itemSportsTypeEnable),opts=itemSportswearOptions(state.customItemEditor),types=new Set((opts.types||[]).map(String));if(x.checked)types.add(id);else types.delete(id);state.customItemEditor.fabric_options={...opts,selection_mode:'custom',types:[...types]};render();}));
    root.querySelectorAll('[data-item-sports-fabric-enable]').forEach(x=>x.addEventListener('change',()=>{const id=String(x.dataset.itemSportsFabricEnable),opts=itemSportswearOptions(state.customItemEditor),fabrics=structured(opts.fabrics||{});if(x.checked){const f=state.customSportswearFabrics.find(v=>String(v.id)===id);fabrics[id]=fabricQualities(f).map(([q])=>q);}else delete fabrics[id];state.customItemEditor.fabric_options={...opts,selection_mode:'custom',fabrics};render();}));
    root.querySelectorAll('[data-item-sports-fabric-quality]').forEach(x=>x.addEventListener('change',syncItemSportswearSelections));
    root.querySelector('#enquirySearch')?.addEventListener('input',e=>{const key=e.target.dataset.enquiryKind==='catalogue'?'catalogEnquiryQuery':'enquiryQuery';state[key]=e.target.value;refreshSearchResults('enquirySearch');});
    root.querySelectorAll('[data-open-enquiry]').forEach(el=>el.addEventListener('click',ev=>{if(ev.target.closest('button,select,input,a'))return;state.detailEnquiryId=el.dataset.openEnquiry;render();}));
    root.querySelectorAll('[data-open-enquiry].summary-open').forEach(el=>el.addEventListener('click',ev=>{ev.stopPropagation();state.detailEnquiryId=el.dataset.openEnquiry;render();}));
    root.querySelectorAll('[data-open-order]').forEach(el=>el.addEventListener('click',ev=>{if(ev.target.closest('button,select,input,a'))return;state.detailOrderId=el.dataset.openOrder;render();}));
    root.querySelectorAll('[data-open-order].summary-open').forEach(el=>el.addEventListener('click',ev=>{ev.stopPropagation();state.detailOrderId=el.dataset.openOrder;render();}));
    root.querySelectorAll('[data-close-detail]').forEach(el=>el.addEventListener('click',()=>{state.detailOrderId='';state.detailEnquiryId='';render();}));
    root.querySelectorAll('.portal-detail-sheet').forEach(el=>el.addEventListener('click',ev=>ev.stopPropagation()));
    root.querySelectorAll('[data-order-pdf]').forEach(btn=>btn.addEventListener('click',async()=>{btn.disabled=true;try{await downloadOrderPdf(btn.dataset.orderPdf);notify('Order PDF downloaded.');}catch(err){notify(err.message||'Could not create order PDF');}finally{btn.disabled=false;}}));
    root.querySelectorAll('[data-order-share-pdf]').forEach(btn=>btn.addEventListener('click',async()=>{btn.disabled=true;try{const shared=await shareOrderPdf(btn.dataset.orderSharePdf);notify(shared?'Share sheet opened.':'Sharing is not supported here, so the PDF was downloaded.');}catch(err){if(err?.name!=='AbortError')notify(err.message||'Could not share order PDF');}finally{btn.disabled=false;}}));
    root.querySelectorAll('[data-order-share-quotation]').forEach(btn=>btn.addEventListener('click',async()=>{
      btn.disabled=true;
      try{const shared=await shareQuotationPdf(btn.dataset.orderShareQuotation);notify(shared?'Quotation share sheet opened.':'Quotation PDF downloaded — attach it to WhatsApp or another app to share.');}
      catch(err){if(err?.name!=='AbortError')notify(err.message||'Could not share quotation PDF');}
      finally{btn.disabled=false;}
    }));
    root.querySelectorAll('[data-order-json]').forEach(btn=>btn.addEventListener('click',()=>{const o=orderById(btn.dataset.orderJson);if(!o)return;downloadText(JSON.stringify(orderExportObject(o),null,2),(orderPersonFile(o)||'order-'+safeFileName(o.order_code||o.id)+'-details')+'.json');downloadText(orderDetailsText(o),(orderPersonFile(o)||'order-'+safeFileName(o.order_code||o.id)+'-details')+'.txt','text/plain');notify('Full order details downloaded.');}));
    root.querySelectorAll('[data-order-files]').forEach(btn=>btn.addEventListener('click',async()=>{btn.disabled=true;try{await downloadOrderFiles(btn.dataset.orderFiles);notify('Order files downloaded.');}catch(err){notify(err.message||'Could not download order files');}finally{btn.disabled=false;}}));
    root.querySelectorAll('[data-enquiry-pdf]').forEach(btn=>btn.addEventListener('click',async()=>{btn.disabled=true;try{await downloadEnquiryPdf(btn.dataset.enquiryPdf);notify('Enquiry PDF downloaded.');}catch(err){notify(err.message||'Could not create enquiry PDF');}finally{btn.disabled=false;}}));
    root.querySelectorAll('[data-enquiry-json]').forEach(btn=>btn.addEventListener('click',()=>{const e=enquiryById(btn.dataset.enquiryJson);if(!e)return;downloadText(JSON.stringify(enquiryExportObject(e),null,2),'enquiry-'+safeFileName(e.id)+'-details.json');notify('Enquiry details downloaded.');}));
    root.querySelectorAll('[data-enquiry-files]').forEach(btn=>btn.addEventListener('click',async()=>{btn.disabled=true;try{await downloadEnquiryFiles(btn.dataset.enquiryFiles);notify('Enquiry files downloaded.');}catch(err){notify(err.message||'Could not download enquiry files');}finally{btn.disabled=false;}}));
    root.querySelectorAll('[data-team-copy-roster]').forEach(btn=>btn.addEventListener('click',async()=>{const e=teamEnquiryById(btn.dataset.teamCopyRoster);if(!e)return;try{await navigator.clipboard.writeText(teamRosterText(e.payload||{}));notify('Player list copied.');}catch(_){notify('Could not copy roster.');}}));
    root.querySelectorAll('[data-team-pdf]').forEach(btn=>btn.addEventListener('click',async()=>{btn.disabled=true;try{await downloadTeamPdf(btn.dataset.teamPdf);notify('Team enquiry PDF downloaded.');}catch(err){notify(err.message||'Could not create PDF');}finally{btn.disabled=false;}}));
    root.querySelectorAll('[data-team-order-pdf]').forEach(btn=>btn.addEventListener('click',async()=>{btn.disabled=true;try{await downloadTeamOrderPdf(btn.dataset.teamOrderPdf,btn.dataset.lineId);notify('Team order PDF downloaded.');}catch(err){notify(err.message||'Could not create PDF');}finally{btn.disabled=false;}}));
    root.querySelectorAll('[data-team-zip]').forEach(btn=>btn.addEventListener('click',async()=>{btn.disabled=true;try{await downloadTeamZip(btn.dataset.teamZip);notify('All design files downloaded.');}catch(err){notify(err.message||'Could not download design files');}finally{btn.disabled=false;}}));
    root.querySelectorAll('[data-team-download-asset]').forEach(btn=>btn.addEventListener('click',async()=>{const e=teamEnquiryById(btn.dataset.teamDownloadAsset),side=e?.payload?.design?.[btn.dataset.teamSide]||{},src=teamDesignSource(side,btn.dataset.teamKind||'composite');if(!src){notify('Design file not found.');return;}try{downloadBlob(await sourceBlob(src),'team-'+btn.dataset.teamSide+'-'+e.id+'.webp');}catch(err){notify(err.message||'Could not download design');}}));
    root.querySelectorAll('[data-team-download-logo]').forEach(btn=>btn.addEventListener('click',async()=>{const e=teamEnquiryById(btn.dataset.teamDownloadLogo),sideName=btn.dataset.teamSide||'front',side=e?.payload?.design?.[sideName]||{},index=Number(btn.dataset.teamLayerIndex),layer=(side.layers||[])[index],src=teamLogoSource(layer);if(!src){notify('Original logo file not found.');return;}btn.disabled=true;try{downloadBlob(await sourceBlob(src),teamLogoDownloadName(layer,sideName,index));notify('Original logo downloaded.');}catch(err){notify(err.message||'Could not download logo');}finally{btn.disabled=false;}}));
    root.querySelectorAll('[data-team-order-logo]').forEach(btn=>btn.addEventListener('click',async()=>{const found=teamOrderLineByIds(btn.dataset.teamOrderLogo,btn.dataset.lineId),d=found.line?.design_json||{},sideName=btn.dataset.teamSide||'front',side=(d.design?.[sideName]||d[sideName]||{}),index=Number(btn.dataset.teamLayerIndex),layer=(side.layers||[])[index],src=teamLogoSource(layer);if(!src){notify('Original logo file not found.');return;}btn.disabled=true;try{downloadBlob(await sourceBlob(src),teamLogoDownloadName(layer,sideName,index));notify('Original logo downloaded.');}catch(err){notify(err.message||'Could not download logo');}finally{btn.disabled=false;}}));
    root.querySelectorAll('[data-team-order-asset]').forEach(btn=>btn.addEventListener('click',async()=>{const found=teamOrderLineByIds(btn.dataset.teamOrderAsset,btn.dataset.lineId),d=found.line?.design_json||{},sideName=btn.dataset.teamSide||'front',side=(d.design?.[sideName]||d[sideName]||{}),src=teamDesignSource(side,btn.dataset.teamKind||'composite');if(!src){notify('Final design image not found.');return;}btn.disabled=true;try{downloadBlob(await sourceBlob(src),sideName+'-final-design.png');notify('Final design downloaded.');}catch(err){notify(err.message||'Could not download final design');}finally{btn.disabled=false;}}));
    root.querySelectorAll('[data-custom-final-download]').forEach(btn=>btn.addEventListener('click',async()=>{const found=teamOrderLineByIds(btn.dataset.customFinalDownload,btn.dataset.lineId),d=found.line?.design_json||{},side=btn.dataset.customSide||'front',src=await renderStoredCustomSide(d,side)||customFinalSource(d,side);if(!src){notify('Final ordered item image not found.');return;}btn.disabled=true;try{downloadBlob(await sourceBlob(src),side+'-final-ordered-item.webp');notify('Final ordered item image downloaded.');}catch(err){notify(err.message||'Could not download final image');}finally{btn.disabled=false;}}));
    root.querySelectorAll('[data-custom-layer-download]').forEach(btn=>btn.addEventListener('click',async()=>{const found=teamOrderLineByIds(btn.dataset.customLayerDownload,btn.dataset.lineId),d=found.line?.design_json||{},sideName=btn.dataset.customSide||'front',surface=d.surfaceDesigns?.[sideName]||{},index=Number(btn.dataset.customLayerIndex),layer=(surface.layers||[])[index],src=customLayerSource(layer);if(!src){notify('Customer image file not found.');return;}btn.disabled=true;try{downloadBlob(await sourceBlob(src),customLayerDownloadName(layer,sideName,index));notify('Customer image downloaded.');}catch(err){notify(err.message||'Could not download customer image');}finally{btn.disabled=false;}}));

    root.querySelector('#orderSearch')?.addEventListener('input',e=>{state.orderQuery=e.target.value;refreshSearchResults('orderSearch');});
    root.querySelectorAll('[data-order-filter]').forEach(x=>x.addEventListener('click',()=>{state.orderFilter=x.dataset.orderFilter;state.orderStatusFilter='All';state.detailOrderId='';state.detailEnquiryId='';render();}));
    root.querySelectorAll('[data-order-status-filter]').forEach(x=>x.addEventListener('click',()=>{state.orderStatusFilter=x.dataset.orderStatusFilter;render();}));
    root.querySelectorAll('[data-order-phone-toggle]').forEach(button=>button.addEventListener('click',()=>{
      const panel=button.parentElement?.querySelector('.order-phone-options');if(!panel)return;
      const opening=panel.hidden;
      root.querySelectorAll('.order-phone-options').forEach(other=>{other.hidden=true;other.parentElement?.querySelector('[data-order-phone-toggle]')?.setAttribute('aria-expanded','false');});
      panel.hidden=!opening;button.setAttribute('aria-expanded',String(opening));
    }));
    root.querySelectorAll('[data-order-delivery-save]').forEach(button=>button.addEventListener('click',async()=>{
      const id=button.dataset.orderDeliverySave,order=orderById(id),input=root.querySelector('[data-expected-date-input="'+id+'"]');
      if(!order||!input)return;
      if(!button.dataset.editing){button.dataset.editing='1';input.disabled=false;button.textContent='Done';input.focus();return;}
      const date=String(input.value||'').trim();
      if(date&&!/^\d{4}-\d{2}-\d{2}$/.test(date)){notify('Choose a valid delivery date.');return;}
      button.disabled=true;
      try{
        // Read the latest metadata at Save time so a concurrent order update is not overwritten by stale portal data.
        const latest=await sb().from('orders').select('metadata').eq('id',id).single();
        if(latest.error)throw latest.error;
        const metadata={...(latest.data?.metadata||{})};
        if(date)metadata.expected_delivery_date=date;else delete metadata.expected_delivery_date;
        const result=await sb().from('orders').update({metadata,updated_at:new Date().toISOString()}).eq('id',id).select('metadata,updated_at').single();
        if(result.error)throw result.error;
        order.metadata=result.data?.metadata||metadata;
        order.updated_at=result.data?.updated_at||order.updated_at;
        input.disabled=true;button.dataset.editing='';button.textContent='Edit';notify(date?'Expected delivery date saved.':'Expected delivery date cleared.');
      }catch(err){notify(err.message||'Could not save expected delivery date.');}
      finally{button.disabled=false;}
    }));
    root.querySelectorAll('[data-order-status]').forEach(x=>x.addEventListener('change',async()=>{const previous=orderById(x.dataset.orderStatus)?.status||'Confirmed',next=x.value;x.disabled=true;try{const r=await sb().from('orders').update({status:next,updated_at:new Date().toISOString()}).eq('id',x.dataset.orderStatus).select('id,status,updated_at').single();if(r.error)throw r.error;for(const record of [...state.orders,...state.idCardOrders])if(String(record.id)===String(x.dataset.orderStatus)){record.status=r.data.status;record.updated_at=r.data.updated_at;}
      x.disabled=false;notify(next==='Cancelled'?'Order cancelled. Tracked stock restored.':'Order status updated.');
      // Do not trigger a full orders/catalogue reload here; periodic sync handles it.
      }catch(err){x.disabled=false;x.value=previous;notify(err.message||'Could not update order status.');}}));
    hydrateAccurateCustomOrderPreviews();
    const cardPhotos=[...root.querySelectorAll('[data-id-card-admin-path]')];if(cardPhotos.length)void (async()=>{
      const paths=[...new Set(cardPhotos.map(node=>node.dataset.idCardAdminPath))];
      for(let i=0;i<paths.length;i+=100)try{const q=await sb().storage.from('id-card-photos').createSignedUrls(paths.slice(i,i+100),300);if(q.error)continue;const urls=new Map((q.data||[]).filter(row=>row.signedUrl&&!row.error).map(row=>[row.path,row.signedUrl]));for(const node of cardPhotos)if(node.isConnected&&urls.has(node.dataset.idCardAdminPath))node.src=urls.get(node.dataset.idCardAdminPath);}catch(_){}
    })();
    root.querySelectorAll('[data-id-card-download]').forEach(btn=>btn.addEventListener('click',async()=>{try{downloadBlob(await sourceBlob(btn.dataset.idCardDownload),btn.dataset.idCardName||'id-card-photo.jpg');}catch(err){notify(err.message||'Could not download photo.');}}));

    root.querySelector('#customerLoginCreate')?.addEventListener('submit',async e=>{
      e.preventDefault();const form=e.currentTarget,button=form.querySelector('button[type=submit]');if(button?.disabled)return;
      button.disabled=true;button.textContent='Creating…';
      try{const fd=new FormData(form);const data=await B.adminCreateCustomerLogin(Object.fromEntries(fd.entries()));state.newCustomerLoginId=data.loginId;await refreshCustomerLogins();render();notify('Login ID created. Copy it now.');}
      catch(err){notify(err.message||'Could not create customer Login ID');if(button?.isConnected){button.disabled=false;button.textContent='Create Login ID';}}
    });
    root.querySelector('[data-action="copy-customer-login-id"]')?.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(state.newCustomerLoginId);notify('Login ID copied. Store and share it securely.');}catch(_){notify('Select and manually copy the ID above.');}});
    root.querySelector('[data-action="refresh-customer-logins"]')?.addEventListener('click',async()=>{await refreshCustomerLogins();render();});
    root.querySelectorAll('[data-revoke-customer-login]').forEach(button=>button.addEventListener('click',async()=>{
      if(!confirm('Revoke this Login ID and sign out sessions created with it?'))return;
      button.disabled=true;try{await B.adminRevokeCustomerLogin(button.dataset.revokeCustomerLogin);await refreshCustomerLogins();render();notify('Login ID revoked.');}catch(err){notify(err.message||'Could not revoke Login ID');if(button.isConnected)button.disabled=false;}
    }));
    root.querySelector('#accountCreate')?.addEventListener('submit',async e=>{e.preventDefault();const fd=new FormData(e.currentTarget);try{await B.adminCreateAccount(Object.fromEntries(fd.entries()));state.profiles=await B.listProfiles();render();notify('Account created.');}catch(err){notify(err.message||'Could not create account');}});
    root.querySelectorAll('[data-action="save-account"]').forEach(x=>x.addEventListener('click',async()=>{if(x.disabled)return;x.disabled=true;const id=x.dataset.id;const existing=state.profiles.find(p=>String(p.id)===String(id)),name=root.querySelector('[data-account-name="'+id+'"]')?.value?.trim()||existing?.name||'',username=root.querySelector('[data-account-username="'+id+'"]')?.value?.trim()||existing?.username||'',role=root.querySelector('[data-account-role="'+id+'"]')?.value,active=root.querySelector('[data-account-active="'+id+'"]')?.checked,password=root.querySelector('[data-account-password="'+id+'"]')?.value||'';try{await B.adminUpdateAccount({id,name,username,role,active,...(password?{password}:{})});state.profiles=await B.listProfiles();state.editSections={};render();notify('Account updated.');}catch(err){notify(err.message||'Could not update account');}finally{if(x.isConnected)x.disabled=false;}}));
  }
  async function init(){
    if(!B?.configured?.()){state.loading=false;render();return;}
    render();try{state.profile=await B.staffProfile();}catch(err){state.error=err.message||'Could not load your account. Please try signing in again.';}
    state.loading=false;if(state.profile&&roleOkay()&&!isIdCardPhotoPage)await loadAll(true);else render();
  }
  init();
  setInterval(()=>{const live=(requested==='admin'&&['dashboard','orders','carts','activity','stock','customisable','catalogEnquiries'].includes(state.view))||(requested==='staff'&&state.view==='stock');if(!document.hidden&&state.profile&&roleOkay()&&state.view==='idCardOrders'&&!state.detailOrderId&&!state.idCardExportBusy){void loadIdCardOrders(true);return;}if(!document.hidden&&state.profile&&roleOkay()&&!state.loading&&!state.customItemEditor&&!state.editor&&!state.categoryEditor&&!state.customCategoryEditor&&live)loadAll(true,true);},60000);
})();
