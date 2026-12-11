(function(g){
 'use strict';
 const origin='https://feuerwehr-wasser-deckel-push.522dn4fc5f.workers.dev';
 const presets=[['standard','Standard'],['digitalfunk','Digitalfunk'],['atemschutz','Atemschutz'],['fahrzeugkunde','Fahrzeugkunde'],['brezelwuerfeln','Brezelwürfeln'],['theaternachmittag','Theaternachmittag'],['indoorcycling','Indoor Cycling'],['scheibenschlagen','Scheibenschlagen']];
 const photoMotifs=new Set(['digitalfunk','brezelwuerfeln','theaternachmittag','indoorcycling','scheibenschlagen']);
 const validId=id=>/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id||'');
 const node=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
 const button=(text,action)=>{const n=node('button',text);n.type='button';n.onclick=action;return n;};
 const renderDate=new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',weekday:'long',day:'numeric',month:'long',year:'numeric'});
 function suggested(title){
  if(/brezel[\s-]*w(?:ü|ue)rfeln/i.test(title))return 'brezelwuerfeln';
  if(/theater[\s-]*nachmittag/i.test(title))return 'theaternachmittag';
  if(/indoor[\s-]*cycling|spinning/i.test(title))return 'indoorcycling';
  if(/scheiben[\s-]*(?:schlagen|feuer)/i.test(title))return 'scheibenschlagen';
  if(/funk|sprechfunk/i.test(title))return 'digitalfunk';
  if(/atemschutz|agt/i.test(title))return 'atemschutz';
  if(/fahrzeug|maschinist/i.test(title))return 'fahrzeugkunde';
  return 'standard';
 }
 function url(event,id){
  return /^[A-Za-z0-9_-]{43}$/.test(event.id||'')&&validId(id)?origin+'/terminvorschau/'+event.id+'/'+id:null;
 }
 function card(event){
  const href=url(event,event.whatsappPreview?.id);if(!href)return null;
  const image=node('img');image.alt='';image.className='portal-motif-card';image.loading='lazy';image.decoding='async';image.src=href+'.jpg';image.referrerPolicy='no-referrer';
  image.onerror=()=>image.remove();return image;
 }
 function imageFromBlob(blob){
  const local=URL.createObjectURL(blob);
  return new Promise((resolve,reject)=>{
   const image=new Image();
   image.onload=()=>{URL.revokeObjectURL(local);resolve(image);};
   image.onerror=()=>{URL.revokeObjectURL(local);reject(Error('Das Bild konnte nicht geöffnet werden.'));};
   image.src=local;
  });
 }
 function decode(value){
  const bytes=Uint8Array.from(atob(value),c=>c.charCodeAt(0));
  return imageFromBlob(new Blob([bytes],{type:'image/jpeg'}));
 }
 const art=new Map();
 function builtInPhoto(key){
  if(!art.has(key))art.set(key,new Promise(resolve=>{
   const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>{art.delete(key);resolve(null);};
   image.src='assets/portal/whatsapp-'+key+'.webp';
  }));
  return art.get(key);
 }
 function cover(ctx,image,w,h){
  const scale=Math.max(w/image.naturalWidth,h/image.naturalHeight);
  const W=image.naturalWidth*scale,H=image.naturalHeight*scale;
  ctx.drawImage(image,(w-W)/2,(h-H)/2,W,H);
 }
 function jpeg(canvas){
  for(const quality of [.84,.72,.56,.42,.3,.2]){
   const value=canvas.toDataURL('image/jpeg',quality).split(',')[1];
   if(value?.length<=225000)return value;
  }
  throw Error('Das Motiv ist zu groß. Bitte ein anderes Bild wählen.');
 }
 function marks(ctx,key){
  ctx.strokeStyle='#9fdcff';ctx.lineWidth=13;ctx.lineJoin='round';ctx.lineCap='round';
  ctx.save();ctx.translate(975,310);const line=(points)=>{ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();};
  if(key==='digitalfunk'){
   ctx.beginPath();ctx.roundRect(-74,-72,148,222,21);ctx.stroke();line([[-50,-72],[-50,-171]]);
   ctx.beginPath();ctx.roundRect(-49,-42,98,57,9);ctx.stroke();line([[-31,63],[31,63]]);line([[-31,94],[31,94]]);
   for(const r of [48,76,108]){ctx.beginPath();ctx.arc(4,-163,r,-1.37,-.13);ctx.stroke();}
  }else if(key==='atemschutz'){
   ctx.beginPath();ctx.ellipse(0,-12,111,133,0,0,2*Math.PI);ctx.stroke();
   ctx.beginPath();ctx.roundRect(-77,-74,154,91,31);ctx.stroke();ctx.beginPath();ctx.arc(0,68,31,0,Math.PI*2);ctx.stroke();
  }else if(key==='fahrzeugkunde'){
   line([[-143,65],[-143,-74],[-16,-74],[-16,-96],[68,-96],[123,-19],[123,65],[-143,65]]);
   line([[3,-63],[56,-63],[88,-16],[3,-16],[3,-63]]);
   for(const x of [-90,74]){ctx.beginPath();ctx.fillStyle='#153552';ctx.arc(x,70,26,0,Math.PI*2);ctx.fill();ctx.stroke();}
  }else{
   ctx.beginPath();ctx.roundRect(-112,-96,224,202,26);ctx.stroke();line([[-110,-39],[110,-39]]);line([[-58,32],[-20,65],[65,-1]]);line([[-55,-121],[-55,-67]]);line([[55,-121],[55,-67]]);
  }
  ctx.restore();
 }
 function fit(ctx,value,max,size){
  const label=String(value||'Termin').replace(/\s+/g,' ').trim().slice(0,110);
  for(;size>44;size-=2){ctx.font='bold '+size+'px system-ui,sans-serif';if(ctx.measureText(label).width<=max)return label;}
  ctx.font='bold 44px system-ui,sans-serif';
  let text=label;while(text.length>1&&ctx.measureText(text+'…').width>max)text=text.slice(0,-1);
  return text+'…';
 }
 function render(canvas,event,key,image,includeDetails){
  canvas.width=1200;canvas.height=630;const ctx=canvas.getContext('2d');
  const gradient=ctx.createLinearGradient(0,0,1200,630);gradient.addColorStop(0,'#081e35');gradient.addColorStop(1,'#174972');ctx.fillStyle=gradient;ctx.fillRect(0,0,1200,630);
  if(image){
   if(key==='scheibenschlagen'){
    ctx.save();ctx.translate(610,0);ctx.beginPath();ctx.rect(0,0,590,630);ctx.clip();cover(ctx,image,590,630);ctx.restore();
   }else cover(ctx,image,1200,630);
   const overlay=ctx.createLinearGradient(0,0,1200,0);overlay.addColorStop(0,'#06182df5');overlay.addColorStop(.58,'#06182dbe');overlay.addColorStop(1,'#06182d18');ctx.fillStyle=overlay;ctx.fillRect(0,0,1200,630);
  }else marks(ctx,key);
  ctx.fillStyle='#abdfff';ctx.font='bold 31px system-ui,sans-serif';ctx.fillText('H₂O · Feuerwehr Wasser',66,107);
  ctx.fillStyle='#fff';const title=fit(ctx,includeDetails?(event.title||event.sessionType):'Terminrückmeldung',750,78);ctx.fillText(title,66,300);
  if(includeDetails){ctx.fillStyle='#b8e3ff';ctx.font='38px system-ui,sans-serif';ctx.fillText(renderDate.format(event.start),66,384);}
  ctx.fillStyle='#fff';ctx.font='34px system-ui,sans-serif';ctx.fillText('Jetzt Rückmeldung geben',66,507);
  if(image&&key==='scheibenschlagen'){
   ctx.fillStyle='#08192be8';ctx.fillRect(0,548,1200,82);
   ctx.fillStyle='#fff';ctx.font='21px system-ui,sans-serif';
   ctx.fillText('Foto: Willy Pragher · Landesarchiv Baden-Württemberg, Staatsarchiv Freiburg · W 134 Nr. 026397d',30,580);
   ctx.fillText('Emmendingen, 1959 · Ausschnitt · CC BY 4.0 · creativecommons.org/licenses/by/4.0',30,606);
  }
 }
 async function picture(file){
  if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>10*1024*1024)throw Error('Bitte JPEG, PNG oder WebP mit höchstens 10 MB wählen.');
  const image=await imageFromBlob(file),canvas=node('canvas');canvas.width=1200;canvas.height=630;
  cover(canvas.getContext('2d'),image,1200,630);
  return jpeg(canvas); // New JPEG strips file metadata.
 }
 function panel(event,{api,shareURL,onSaved}){
  const box=node('section');box.className='portal-motif-tools';
  const heading=node('h3','WhatsApp-Vorschau'),select=node('select'),label=node('label','Motiv'),canvas=node('canvas'),status=node('p'),publicNote=node('p','Das Bild ist über den Link sichtbar. Rückmeldungen bleiben geschützt.');
  label.append(select);status.setAttribute('role','status');canvas.setAttribute('role','img');canvas.setAttribute('aria-label','Vorschau der WhatsApp-Linkkarte');
  const detail=node('input');detail.type='checkbox';detail.checked=true;const detailsLabel=node('label');detailsLabel.className='portal-motif-checkbox';detailsLabel.append(detail,node('span','Titel und Datum im Bild anzeigen'));
  const anchor=node('a','In WhatsApp teilen');anchor.className='portal-motif-primary';anchor.target='_blank';anchor.rel='noopener noreferrer';anchor.hidden=true;
  const plain=node('a','Ohne Bild teilen');plain.href=shareURL();plain.target='_blank';plain.rel='noopener noreferrer';
  let revision=0,painted=0,selectedImage=null,savedId=event.whatsappPreview?.id,motifs=[],working=false;
  const prepare=button('Motiv speichern & Link vorbereiten',async()=>{
   if(working||painted!==revision)return;
   working=true;prepare.disabled=true;select.disabled=true;detail.disabled=true;anchor.hidden=true;status.textContent='Link wird vorbereitet …';
   try{
    const result=await api('whatsapp/prepare',{eventId:event.id,start:event.start,motif:select.value,image:jpeg(canvas)});
    const href=url(event,result.id);if(!href)throw Error('Der Vorschaulink konnte nicht bestätigt werden.');
    savedId=result.id;anchor.href=shareURL(href);anchor.hidden=false;prepare.hidden=true;status.textContent='Motiv gespeichert. Der Link ist bereit.';onSaved(result);clear.hidden=false;anchor.focus({preventScroll:true});
   }catch(error){status.textContent=error.message||'Link nicht vorbereitet. Du kannst weiterhin ohne Bild teilen.';}
   finally{working=false;prepare.disabled=false;select.disabled=false;detail.disabled=false;}
  });
  const clear=button('Motiv vom Termin entfernen',async()=>{
   if(working||!savedId)return;
   try{await api('whatsapp/clear',{eventId:event.id});savedId=null;clear.hidden=true;anchor.hidden=true;prepare.hidden=false;onSaved(null);status.textContent='Motiv vom Termin entfernt.';}
   catch(error){status.textContent=error.message;}
  });clear.hidden=!savedId;
  async function draw(){
   const current=++revision,key=select.value;painted=0;selectedImage=null;anchor.hidden=true;prepare.hidden=false;prepare.disabled=true;status.textContent='';
   try{
    if(validId(key)){
     status.textContent='Motiv wird geladen …';
     const item=await api('whatsapp/motif',{id:key});
     const image=await decode(item.image);if(current!==revision)return;
     selectedImage=image;
    }else if(photoMotifs.has(key)){const image=await builtInPhoto(key);if(current!==revision)return;selectedImage=image;}
    if(current!==revision)return;
    render(canvas,event,key,selectedImage,detail.checked);painted=current;prepare.disabled=false;status.textContent='';
   }catch(error){if(current===revision)status.textContent=error.message;}
  }
  function options(desired){
   select.replaceChildren();
   for(const [id,name] of [...presets,...motifs.map(item=>[item.id,item.label])]){
    const option=node('option',name);option.value=id;select.append(option);
   }
   select.value=Array.from(select.options).some(option=>option.value===desired)?desired:suggested(event.title||'');
  }
  const add=node('details'),file=node('input'),name=node('input');
  file.type='file';file.accept='image/jpeg,image/png,image/webp';name.maxLength=50;name.placeholder='z. B. Digitalfunk Motiv';
  const fileLabel=node('label','Bilddatei');fileLabel.append(file);
  const nameLabel=node('label','Name im Katalog');nameLabel.append(name);
  const addButton=button('In den Katalog aufnehmen',async()=>{
   if(addButton.disabled)return;
   addButton.disabled=true;
   try{
    if(!name.value.trim())throw Error('Bitte einen Namen für das Motiv eingeben.');
    const image=await picture(file.files?.[0]),item=await api('whatsapp/add',{label:name.value,image});
    motifs.unshift(item);options(item.id);name.value='';file.value='';add.open=false;await draw();if(painted)status.textContent='Motiv im Katalog gespeichert.';
   }catch(error){status.textContent=error.message;}
   finally{addButton.disabled=false;}
  });
  const remove=button('Eigenes ausgewähltes Motiv aus Katalog löschen',async()=>{
   const id=select.value;if(!validId(id)||!confirm('Das gewählte Motiv aus dem Katalog löschen? Bereits gespeicherte Terminbilder bleiben erhalten.'))return;
   try{await api('whatsapp/delete',{id});motifs=motifs.filter(m=>m.id!==id);options();await draw();remove.hidden=true;}
   catch(error){status.textContent=error.message;}
  });
  const readyCatalog=button('Katalog erneut laden',loadCatalog);readyCatalog.hidden=true;
  async function loadCatalog(){
   try{
    const result=await api('whatsapp/catalog'),desired=revision?select.value:event.whatsappPreview?.motif;
    motifs=result.motifs;options(desired);remove.hidden=!validId(select.value);readyCatalog.hidden=true;await draw();
   }catch(error){readyCatalog.hidden=false;status.textContent='Eigene Motive sind gerade nicht verfügbar. Standardmotive bleiben auswählbar.';}
  }
  remove.hidden=true;
  add.append(node('summary','Eigenes Motiv hinzufügen'),node('p','Ohne festes Datum hochladen, damit du das Bild wiederverwenden kannst.'),nameLabel,fileLabel,addButton,remove);
  select.onchange=()=>{remove.hidden=!validId(select.value);return draw();};
  detail.onchange=()=>draw();
  const more=node('details'),actions=node('div');
  more.className='portal-motif-options';more.append(node('summary','Bildoptionen'),detailsLabel,add,clear);
  actions.className='portal-motif-actions';prepare.classList.add('portal-motif-primary');plain.className='portal-motif-plain';
  actions.append(prepare,anchor,plain);
  box.append(heading,label,canvas,publicNote,actions,more,readyCatalog,status);
  options();draw();loadCatalog();return box;
 }
 g.PortalWhatsAppPreview={panel,card};
})(globalThis);
