/* Branded A4 bulk quotation. Canvas preserves product photos and Unicode text;
   a small PDF encoder embeds the pages without relying on a third-party CDN. */
(function(){
  'use strict';
  const W=1240,H=1754,M=76,R=W-M,CONTENT_W=W-M*2;
  const ink='#241c29',muted='#625b68',purple='#782782',rule='#e7ddea',pale='#f7f1f8';
  const formatMoney=n=>'INR '+Number(n).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
  const money=n=>formatMoney(n);
  function image(source){
    return new Promise((resolve,reject)=>{
      const im=new Image();im.crossOrigin='anonymous';
      const timer=setTimeout(()=>{im.onload=null;im.onerror=null;reject(new Error('Image load timed out.'));},7500);
      im.onload=()=>{clearTimeout(timer);resolve(im);};
      im.onerror=()=>{clearTimeout(timer);reject(new Error('Image could not load.'));};
      im.src=new URL(source,document.baseURI).href;
    });
  }
  async function catalogueImage(source){
    const optimized=window.OneLineStore?.cdnImageUrl?.(source)||source;
    try{return await image(optimized);}catch(err){if(optimized!==source)return image(source);throw err;}
  }
  function contain(ctx,im,x,y,w,h){
    const ratio=Math.min(w/im.naturalWidth,h/im.naturalHeight);
    const iw=im.naturalWidth*ratio,ih=im.naturalHeight*ratio;
    ctx.drawImage(im,x+(w-iw)/2,y+(h-ih)/2,iw,ih);
  }
  // PDF 1.4: each A4 page is a high-resolution JPEG XObject. Offsets are in bytes.
  function pdfBlob(canvases){
    const encoder=new TextEncoder(),chunks=[],offsets=[0];let cursor=0;
    const put=value=>{const bytes=typeof value==='string'?encoder.encode(value):value;chunks.push(bytes);cursor+=bytes.byteLength;};
    const object=(id,body)=>{offsets[id]=cursor;put(id+' 0 obj\n');put(body);put('\nendobj\n');};
    put('%PDF-1.4\n%One-Line\n');
    object(1,'<< /Type /Catalog /Pages 2 0 R >>');
    object(2,'<< /Type /Pages /Count '+canvases.length+' /Kids ['+canvases.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>');
    canvases.forEach((canvas,i)=>{
      const page=3+i*3,photo=page+1,content=page+2;
      object(page,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Pg '+photo+' 0 R >> >> /Contents '+content+' 0 R >>');
      const jpg=Uint8Array.from(atob(canvas.toDataURL('image/jpeg',0.94).split(',')[1]),c=>c.charCodeAt(0));
      offsets[photo]=cursor;put(photo+' 0 obj\n<< /Type /XObject /Subtype /Image /Width '+W+' /Height '+H+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpg.byteLength+' >>\nstream\n');put(jpg);put('\nendstream\nendobj\n');
      const stream='q\n595.28 0 0 841.89 0 0 cm\n/Pg Do\nQ\n';
      object(content,'<< /Length '+encoder.encode(stream).byteLength+' >>\nstream\n'+stream+'endstream');
    });
    const start=cursor;
    put('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
    for(let i=1;i<offsets.length;i++)put(String(offsets[i]).padStart(10,'0')+' 00000 n \n');
    put('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n');
    return new Blob(chunks,{type:'application/pdf'});
  }
  async function makeQuotation(data){
    const validLine=line=>Number.isSafeInteger(line?.qty)&&line.qty>=1&&Number.isFinite(line.rate)&&line.rate>=0&&Number.isFinite(line.total)&&Math.abs(line.qty*line.rate-line.total)<0.0001;
    const lines=Array.isArray(data?.lines)?data.lines:[];
    const multi=lines.length>0;
    const validMulti=multi&&lines.every(validLine)&&lines.reduce((sum,line)=>sum+line.qty,0)===data.qty&&Math.abs(lines.reduce((sum,line)=>sum+line.total,0)-data.total)<0.0001;
    if(!data||!Number.isSafeInteger(data.qty)||data.qty<1||!Number.isFinite(data.total)||!(multi?validMulti:validLine(data)))throw new Error('Please enter a valid quantity and price.');
    let logo;
    try{logo=await image('one-line-logo.webp');}catch(_){throw new Error('One-Line logo could not load. Please retry.');}
    // Include the selected variant photo first, then the regular item photo.
    const sources=[...new Set((data.images||[]).filter(Boolean))];
    const selectedSources=[...new Set((data.variants||[]).flatMap(v=>v.images||[v.image_url]).filter(Boolean))];
    let primary=null,primarySource='';
    for(const source of sources){
      try{primary=await catalogueImage(source);primarySource=source;break;}catch(_){}
    }
    if(sources.length&&!primary)throw new Error('The product image could not load. Please check your connection and try again.');
    const extraSources=selectedSources.filter(src=>src!==primarySource);
    const extraPhotos=await Promise.all(extraSources.map(async src=>{try{return {src,img:await catalogueImage(src)};}catch(_){return null;}}));
    const date=new Date(),stamp=date.toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:true})+' IST';
    const reference='OL-Q-'+date.getTime().toString(36).toUpperCase();
    let canvas,ctx,y;const pages=[];
    function font(size,bold=false){ctx.font=(bold?'700 ':'400 ')+size+'px Arial, sans-serif';}
    function text(value,x,baseline,size=25,bold=false,color=ink,align='left'){
      font(size,bold);ctx.fillStyle=color;ctx.textAlign=align;ctx.fillText(String(value??''),x,baseline);
    }
    function rect(x,y,w,h,color){ctx.fillStyle=color;ctx.fillRect(x,y,w,h);}
    function line(at){rect(M,at,CONTENT_W,2,rule);}
    function page(){
      canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
      ctx=canvas.getContext('2d',{alpha:false});rect(0,0,W,H,'#fff');pages.push(canvas);
      rect(0,0,W,15,purple);contain(ctx,logo,M,45,101,101);
      text('One-Line',M+116,91,43,true);text('TOUCH SHOPPING',M+118,124,20,true,muted);
      text('QUOTATION',R,89,42,true,purple,'right');text(reference,R,124,20,false,muted,'right');
      line(164);text('Created: '+stamp,M,204,21,false,muted);
      y=222;
    }
    function footer(){
      line(1610);
      text('One-Line Touch Shopping',M,1647,24,true);
      text('Omanoor PO, Parappalliyali, Malappuram Dt, Kerala - India 673645',M,1682,21,false,muted);
      text('Contact: +91 95628 86916  /  +91 95628 86917',M,1716,21,true,ink);
      text('Page '+pages.length,R,1716,19,false,muted,'right');
    }
    function ensure(height){if(y+height>1575){footer();page();}}
    function wrap(value,width,size,bold){
      font(size,bold);
      const lines=[];
      for(const paragraph of String(value??'').split(/\r?\n/)){
        if(!paragraph.trim()){lines.push('');continue;}
        let current='';
        for(const word of paragraph.trim().split(/\s+/)){
          const proposed=current?current+' '+word:word;
          if(ctx.measureText(proposed).width<=width){current=proposed;continue;}
          if(current){lines.push(current);current='';}
          // Long identifiers/words must wrap too.
          for(const ch of Array.from(word)){
            if(current&&ctx.measureText(current+ch).width>width){lines.push(current);current='';}
            current+=ch;
          }
        }
        if(current)lines.push(current);
      }
      return lines;
    }
    function paragraph(value,size=25,bold=false,color=ink,width=CONTENT_W,x=M){
      if(!String(value??'').trim())return;
      const step=Math.round(size*1.28);
      for(const row of wrap(value,width,size,bold)){
        ensure(step);text(row,x,y+size,size,bold,color);y+=step;
      }
      y+=5;
    }
    function heading(value){ensure(80);y+=12;line(y);y+=10;paragraph(value,27,true,purple);}
    function pair(label,value){
      if(!String(value??'').trim())return;
      paragraph(label+': '+value,25,false,ink);
    }
    page();
    paragraph(data.title,40,true);
    paragraph(data.category+'  |  Item ID: '+data.itemId,23,false,muted);
    ensure(194);
    // Totals are deliberately above long product details and remain visible on page 1.
    rect(M,y,CONTENT_W,177,pale);
    const top=y;
    text('QUANTITY',M+28,top+34,21,true,muted);text(multi?'SELECTED VARIANTS':'UNIT PRICE',M+CONTENT_W/2,top+34,21,true,muted,'center');text('TOTAL QUOTATION',R-28,top+34,21,true,purple,'right');
    function fit(value,target,maxWidth){let size=target;font(size,true);while(size>18&&ctx.measureText(value).width>maxWidth){size--;font(size,true);}return size;}
    const qtyLabel=data.qty.toLocaleString('en-IN')+' pcs',rateLabel=multi?String(lines.length):money(data.rate);
    text(qtyLabel,M+28,top+76,fit(qtyLabel,34,CONTENT_W*.24),true);
    text(rateLabel,M+CONTENT_W/2,top+76,fit(rateLabel,34,CONTENT_W*.29),true,ink,'center');
    // Reduce large amounts if necessary, avoiding overlapping columns.
    const size=fit(money(data.total),40,CONTENT_W*.29);
    text(money(data.total),R-28,top+76,size,true,purple,'right');
    rect(M+28,top+100,CONTENT_W-56,2,rule);text(multi?'Independent quantity and rate for each variant':data.flat?'Fixed variant rate · Any quantity':'Applicable bulk slab: '+data.tier+' pieces',M+28,top+141,26,true);
    y+=198;
    if(multi){
      heading('Quotation breakdown');
      for(const row of lines){
        ensure(115);
        paragraph(row.name,27,true);
        paragraph(row.qty.toLocaleString('en-IN')+' pcs × '+money(row.rate)+' = '+money(row.total),25,true,purple);
        paragraph(row.flat?'Fixed variant rate':'Applicable bulk slab: '+row.tier+' pieces',21,false,muted);
      }
      ensure(55);line(y);y+=8;paragraph('Total: '+money(data.total),31,true,purple);
    }
    // Place the main photo and up to two additional variant views side-by-side.
    // Keep the price and product details on one page for ordinary quotations.
    const displayedSources=new Set(primarySource?[primarySource]:[]);
    if(primary){
      const shown=[{src:primarySource,img:primary},...extraPhotos.filter(Boolean).slice(0,2)];
      shown.forEach(p=>displayedSources.add(p.src));
      ensure(328);
      const gap=12,cell=(CONTENT_W-gap*(shown.length-1))/shown.length;
      shown.forEach((photo,index)=>{const x=M+index*(cell+gap);rect(x,y,cell,308,'#faf9fa');contain(ctx,photo.img,x+12,y+12,cell-24,284);});
      y+=325;
    }else paragraph('No product image has been uploaded.',22,false,muted);
    if(data.description){heading('Item description');paragraph(data.description);}
    if(data.highlights?.length){heading('Item details');for(const detail of data.highlights)pair(detail.name,detail.value);}
    if(data.variants?.length){
      heading('Selected variants');
      for(const v of data.variants){
        pair(v.title,v.value);
        if(v.description)paragraph(v.description,23,false,muted);
        if(v.mrp!==null&&v.mrp!==undefined)pair('MRP per piece',money(v.mrp));
        for(const h of v.highlights||[])pair(h.name,h.value);
        for(const src of (v.images||[v.image_url]).filter(Boolean)){
          if(displayedSources.has(src))continue;
          const photo=extraPhotos.find(p=>p?.src===src);
          if(photo){ensure(230);rect(M,y,220,210,'#faf9fa');contain(ctx,photo.img,M+8,y+8,204,194);y+=225;}
          else paragraph('Variant photo unavailable.',20,false,muted);
        }
      }
    }
    function rateSchedule(tiers,activeTier,title){
      if(!tiers?.length)return;
      ensure(180);heading(title);
      ensure(94);rect(M,y,CONTENT_W,45,pale);text('Quantity range',M+18,y+31,22,true);text('Price per piece',R-18,y+31,22,true,ink,'right');y+=49;
      for(const tier of tiers){
        ensure(49);
        const current=tier.range===activeTier;
        if(current)rect(M,y,CONTENT_W,44,pale);
        text(tier.flat?'Any quantity':tier.range+' pieces',M+18,y+31,24,current,current?purple:ink);
        text(money(tier.rate),R-18,y+31,24,current,current?purple:ink,'right');y+=45;
      }
    }
    if(multi){for(const row of lines)rateSchedule(row.tiers,row.tier,row.name+' · Bulk rate schedule');}
    else rateSchedule(data.tiers,data.tier,'Bulk rate schedule');
    y+=12;paragraph('This is a quantity-based price quotation, not an order confirmation.',21,false,muted);
    footer();
    return {blob:pdfBlob(pages),filename:'One-Line-Quotation-'+String(data.itemId||'item').replace(/[^a-zA-Z0-9_-]/g,'-').slice(0,65)+'-'+reference+'.pdf'};
  }
  window.OneLineBulkQuotationPdf=async function(data){
    const {blob,filename}=await makeQuotation(data);
    const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=filename;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
  };
})();
