(function(g){
 'use strict';const M=g.TheaterModel,$=id=>document.getElementById('theater-phone-'+id),node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};let event=null,counts={},pending=null,busy=false,key='',epoch=0,cancellation=false;let previous=null,lastOrder=null,refreshTimer=null,catalogLoading=false,catalogNotice='',needsReload=false;
 // Keep each word intact; shrink only names whose longest word exceeds the card.
 let nameFrame=0,categoryFrame=0,visibleCategories=[],currentCategory=null,categoryJump=null,cartOpen=false,shownLastOrder=null;
 function markCategory(current,follow=false){
  if(current===currentCategory)return;
  currentCategory=current;
  for(const entry of visibleCategories){
   if(entry===current)entry.tab.setAttribute('aria-current','location');
   else entry.tab.removeAttribute('aria-current');
  }
  if(!current||!follow)return;
  const nav=$('categories'),bar=nav.getBoundingClientRect(),tab=current.tab.getBoundingClientRect();
  if(tab.left<bar.left)nav.scrollLeft+=tab.left-bar.left-4;
  if(tab.right>bar.right)nav.scrollLeft+=tab.right-bar.right+4;
 }
 function syncCategory(){
  if(!visibleCategories.length||document.getElementById('portal-page-theater').hidden)return;
  const scroller=document.getElementById('deckel-main');
  if(categoryJump&&Math.abs(categoryJump.top-scroller.scrollTop)<1){markCategory(categoryJump.entry,true);return;}
  categoryJump=null;
  const edge=$('categories').getBoundingClientRect().bottom+18;
  let active=visibleCategories[0];
  for(const entry of visibleCategories){if(entry.section.getBoundingClientRect().top<=edge)active=entry;else break;}
  if(scroller.scrollTop>0&&scroller.scrollHeight-scroller.clientHeight-scroller.scrollTop<=2)active=visibleCategories.at(-1);
  markCategory(active,true);
 }
 function scheduleCategory(){
  if(categoryFrame||!g.requestAnimationFrame)return;
  categoryFrame=g.requestAnimationFrame(()=>{categoryFrame=0;syncCategory();});
 }
 function paintLastOrder(){
  const last=$('last');
  if(!last)return;
  const order=lastOrder?.eventId===event?.id?lastOrder:null;
  last.hidden=!order;
  if(shownLastOrder===order)return;
  shownLastOrder=order;last.open=false;
  const lines=$('last-lines');lines.replaceChildren();
  $('last-summary').textContent=order?'Zuletzt '+(order.cancellation?'storniert':'gesendet')+' · '+new Date(order.at).toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})+' · '+M.money(M.total(order.lines)):'';
  if(order)for(const p of order.lines)lines.append(node('li',Math.abs(p.quantity)+' × '+p.name));
 }
 function fitNames(){
  const names=$('items')?.querySelectorAll?.('.theater-product-add strong');if(!names||!g.getComputedStyle)return;
  for(const name of names){
   name.style.removeProperty('--article-name-size');
   const width=name.clientWidth;if(!width)continue;
   const base=parseFloat(g.getComputedStyle(name).fontSize);
   const longest=Math.max(0,...Array.from(name.children,word=>word.getBoundingClientRect().width));
   if(longest>width)name.style.setProperty('--article-name-size',(Math.floor(base*(width-1)/longest*10)/10)+'px');
  }
 }
 function scheduleNames(){if(!g.requestAnimationFrame)return;g.cancelAnimationFrame(nameFrame);nameFrame=g.requestAnimationFrame(fitNames);}
 function status(text){const el=$('status');el.textContent=text;el.dataset.state=text.startsWith('✓')?'success':text.startsWith('⚠')||pending&&!busy||/nicht|unterbrochen|ungültig|fehler|bitte erneut/i.test(text)?'warning':'info';}
 function reviewCatalog(next){
  const before=event,hadSelection=selection(),same=before?.id===next?.id;
  if(!same){counts={};lastOrder=null;if(hadSelection)catalogNotice='Veranstaltung geändert. Die bisherige Auswahl wurde verworfen.';else catalogNotice='';}
  else if(next&&before.version!==next.version){
   const removed=[],changed=[];
   for(const [id,q] of Object.entries(counts)){
    const old=before.items.find(p=>p.id===id),fresh=next.items.find(p=>p.id===id);
    if(!fresh?.active){removed.push(Math.abs(q)+' × '+(old?.name||id));delete counts[id];}
    else if(old&&(old.cents!==fresh.cents||old.name!==fresh.name))changed.push(fresh.name);
   }
   if(removed.length||changed.length){
    catalogNotice=[catalogNotice,removed.length?'Nicht mehr verfügbar, aus Auswahl entfernt: '+removed.join(', ')+'.':'',changed.length?'Preis/Artikel geändert: '+changed.join(', ')+'.':'','Bitte Auswahl und Summe prüfen.'].filter(Boolean).join(' ');
    cartOpen=selection();
   }
  }
  event=next;previous=null;needsReload=false;
 }
 function acknowledgeCatalog(){if(busy||pending)return;catalogNotice='';status('');paint();try{remember();}catch(e){status(e.message);}}

 function remember(){try{sessionStorage.setItem(key,JSON.stringify({event,counts,pending,cancellation,lastOrder,catalogNotice,needsReload}));}catch{throw Error('Bestellung kann auf diesem Handy nicht zwischengespeichert werden. Bitte Speicherzugriff erlauben.');}}
 function connect(access){const next=access.origin+':'+access.alias+':'+access.revision;if(key==='theater:'+next)return;clear();key='theater:'+next;try{const old=JSON.parse(sessionStorage.getItem(key)||'null');if(old){event=old.event;counts=old.counts||{};pending=old.pending;catalogNotice=old.catalogNotice||'';needsReload=old.needsReload===true;lastOrder=old.lastOrder||null;cancellation=old.cancellation===true||Object.values(counts).some(n=>n<0);}}catch{}paint();if(!document.getElementById('portal-page-theater').hidden)load();}
 function clear(){catalogLoading=false;g.clearTimeout?.(refreshTimer);previous=null;catalogNotice='';needsReload=false;lastOrder=null;cartOpen=false;$('options').open=false;epoch++;event=null;counts={};pending=null;busy=false;key='';cancellation=false;if($('search'))$('search').value='';status('');$('refresh').hidden=true;if($('items'))paint();}
 function selection(){return Object.values(counts).some(n=>n!==0);}
 function summary(){
  $('title').textContent=event?.title||'Theater';$('confirm').textContent=pending?'Übertragung erneut prüfen':cancellation?'Storno senden':'Senden';$('confirm').setAttribute('aria-label',pending?'Übertragung erneut prüfen':cancellation?'Storno senden':'Bestellung senden');
  $('confirm').disabled=busy||!event||(!pending&&(!selection()||!!catalogNotice||needsReload));$('refresh').disabled=busy||!!pending;const notice=$('catalog-notice');notice.hidden=!catalogNotice;$('catalog-message').textContent=catalogNotice;$('catalog-ack').disabled=busy||!!pending;
  $('mode').disabled=busy||!!pending;$('mode').setAttribute('aria-pressed',String(cancellation));$('mode').textContent=cancellation?'Storno beenden':'Storno';
  $('mode-note').textContent=cancellation?'Storno aktiv: Artikel antippen, um eine Rückgabe vorzumerken. Minus nimmt sie wieder zurück.':'';
  $('mode-note').dataset.state=cancellation?'cancellation':'normal';
  const pieces=Object.values(counts).reduce((sum,q)=>sum+Math.abs(q),0);if(pieces&&!pending&&$('status').dataset.state==='success')status('');
  $('total').textContent=(pieces?(cancellation?'Storno · ':'')+pieces+' Artikel · ':(cancellation?'Storno gesamt: ':'Gesamt: '))+M.money(event?event.items.reduce((n,p)=>n+p.cents*(counts[p.id]||0),0):0);
  $('discard').hidden=!pieces||!!pending;$('discard').disabled=busy||!!pending;
  const undo=$('undo');if(undo){undo.hidden=!previous;undo.disabled=busy||!!pending;}
  const section=$('section');if(section)section.dataset.mode=cancellation?'cancellation':'normal';
  paintLastOrder();
  paintSelection(pieces);paintQuick();
 }
 function paintSelection(pieces){
  const panel=$('selection'),root=$('selection-items'),cart=$('cart');
  const available=!!pieces||!!previous;
  if(!available)cartOpen=false;
  cart.disabled=!available;
  cart.setAttribute('aria-expanded',String(cartOpen));
  cart.setAttribute('aria-label',$('total').textContent+(available?(cartOpen?' · Auswahl schließen':' · Auswahl prüfen'):''));
  panel.hidden=!cartOpen;
  root.hidden=!pieces;
  const focused=document.activeElement,focusedId=root.contains?.(focused)?focused.dataset.item:null,focusedDelta=focusedId?focused.dataset.delta:null;
  const chosen=event?.items.filter(p=>counts[p.id])||[];
  root.replaceChildren();
  let restoreFocus=null;
  for(const p of chosen){
   const q=counts[p.id],row=node('div'),name=node('div'),controls=node('div'),minus=node('button','−'),plus=node('button','+');
   row.className='theater-selection-row';name.className='theater-selection-name';controls.className='theater-selection-controls';
   name.append(node('strong',p.name),node('small',M.money(p.cents*Math.abs(q))));
   minus.type=plus.type='button';minus.className='theater-selection-minus';plus.className='theater-selection-plus';
   minus.setAttribute('aria-label',p.name+': ein Stück aus der Auswahl entfernen');
   plus.setAttribute('aria-label',p.name+': ein weiteres Stück vormerken');
   minus.disabled=busy||!!pending;plus.disabled=busy||!!pending||Math.abs(q)>=99;
   minus.onclick=()=>adjustSelection(p.id,-1);plus.onclick=()=>adjustSelection(p.id,1);
   minus.dataset.item=plus.dataset.item=p.id;minus.dataset.delta='-1';plus.dataset.delta='1';
   if(focusedId===p.id)restoreFocus=focusedDelta==='-1'?minus:plus;
   controls.append(minus,node('span',String(Math.abs(q))+' ×'),plus);row.append(name,controls);root.append(row);
  }
  if(focusedId)(!restoreFocus||restoreFocus.disabled?cart:restoreFocus).focus?.({preventScroll:true});
 }
 function adjustSelection(id,delta){
  if(busy||pending)return;const q=counts[id]||0;
  if(!q||delta>0&&Math.abs(q)>=99)return;
  previous={...counts};const next=q+Math.sign(q)*delta;
  if(next)counts[id]=next;else delete counts[id];
  paint();try{remember();}catch(e){status(e.message);}
 }
 function changeMode(){if(busy||pending)return;$('options').open=false;$('options').querySelector?.('summary')?.focus({preventScroll:true});if(selection()){status('Bitte zuerst die aktuelle Auswahl senden oder mit Minus auf null setzen. Danach kannst du den Modus wechseln.');return;}previous=null;cancellation=!cancellation;paint();try{remember();}catch(e){status(e.message);}}
 function discard(){
  if(busy||pending||!selection())return;
  if(!confirm('Die gesamte noch nicht gesendete Auswahl leeren?'))return;
  previous=null;counts={};status('Auswahl geleert.');paint();try{remember();}catch(e){status(e.message);}
 }
 function undoTap(){if(busy||pending||!previous)return;counts=previous;previous=null;paint();try{remember();}catch(e){status(e.message);}}
 const vesselPaths={
  Glas:'M4 3h16l-2.5 17h-11L4 3Zm2 7h12',
  Tasse:'M4 6h12v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V6Zm12 2h2a2 2 0 0 1 0 4h-2M3 21h16'
 };
 function servingTag({container,size},product=false){
  const tag=node('span');tag.className=product?'theater-serving-tag theater-product-serving':'theater-serving-tag';
  const d=vesselPaths[container];
  if(container)tag.dataset.vessel=container.toLowerCase();
  if(d){
   const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
   svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
   path.setAttribute('d',d);svg.append(path);tag.append(svg);
  }
  tag.append(node('span',container||'Gefäß offen'));
  if(size){const volume=node('span',size);volume.className='theater-serving-volume';tag.append(volume);}
  return tag;
 }
 function pairServings(items){
  const articleKey=p=>p.article.normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('de');
  const shown=items.map(item=>({item,presentation:M.itemPresentation(item)})),used=new Set();
  return shown.flatMap((entry,index)=>{
   if(used.has(index))return [];
   used.add(index);
   const p=entry.presentation,opposite=p.container==='Glas'?'Flasche':p.container==='Flasche'?'Glas':'';
   const partner=opposite?shown.findIndex((other,j)=>!used.has(j)&&other.presentation.container===opposite&&M.categoryName(other.item.category)===M.categoryName(entry.item.category)&&articleKey(other.presentation)===articleKey(p)):-1;
   if(partner<0)return [[entry]];
   used.add(partner);
   return [p.container==='Glas'?[entry,shown[partner]]:[shown[partner],entry]];
  });
 }
 function paintQuick(){
  const root=$('quick');if(!root)return;root.replaceChildren();
  const active=event?.items||[],query=String($('search').value||'').trim();root.hidden=!active.length||!!query;if(root.hidden)return;
  root.append(node('h3','Schnellzugriff'),node('p','Feste Plätze · Reihenfolge der Preisliste'));
  const list=node('div');list.className='theater-quick-buttons';
  const popular=active.slice(0,4);
  for(const servings of pairServings(popular)){
   const row=servings.length===2?node('div'):list;
   if(row!==list){row.className='theater-quick-pair';list.append(row);}
   for(const {item:p,presentation} of servings){
    const b=node('button'),amount=counts[p.id]?' · '+Math.abs(counts[p.id])+' ×':'';
    b.type='button';b.disabled=busy||!!pending||!p.active||Math.abs(counts[p.id]||0)>=99;b.dataset.item=p.id;b.dataset.available=String(p.active);
    if(presentation.container){
     const article=node('strong',presentation.article),detail=node('span'),price=node('span',(p.active?M.money(p.cents)+amount:'Ausverkauft'));
     article.className='theater-quick-article';detail.className='theater-quick-detail';
     detail.append(servingTag(presentation),price);b.append(article,detail);
    }else b.textContent=p.name+' · '+(p.active?M.money(p.cents)+amount:'Ausverkauft');
    b.setAttribute('aria-label',p.name+' · '+(p.active?M.money(p.cents)+amount:'Ausverkauft'));
    b.onclick=()=>{if(busy||pending||!p.active||Math.abs(counts[p.id]||0)>=99)return;previous={...counts};counts[p.id]=(counts[p.id]||0)+(cancellation?-1:1);paint();try{remember();}catch(e){status(e.message);}};row.append(b);
   }
  }root.append(list);
 }
 function scheduleRefresh(){g.clearTimeout?.(refreshTimer);if(g.setTimeout&&!document.hidden&&!document.getElementById('portal-page-theater').hidden)refreshTimer=g.setTimeout(refreshCatalog,15000);}
 function tapFeedback(card){
  if(!card.animate||g.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
  card.getAnimations?.().forEach(animation=>animation.cancel());
  card.animate([{filter:'brightness(1)'},{filter:'brightness(1.25)'},{filter:'brightness(1)'}],{duration:180});
 }
 function paint(){
  const root=$('items'),nav=$('categories');if(!root)return;root.replaceChildren();nav.replaceChildren();visibleCategories=[];currentCategory=categoryJump=null;nav.hidden=true;summary();
  if(!event)return;const query=String($('search').value||'').trim().toLocaleLowerCase('de');
  const active=event.items,categories=[...new Set(active.map(p=>M.categoryName(p.category)))];let shown=0;
  for(const [index,category] of categories.entries()){
   const items=active.filter(p=>M.categoryName(p.category)===category&&(!query||(p.name+' '+category).toLocaleLowerCase('de').includes(query)));if(!items.length)continue;shown+=items.length;
   const color=M.categoryColor(category,event.items),section=node('section'),heading=node('h3',category),grid=node('div'),tab=node('button',category);
   section.className='theater-product-group';section.id='theater-product-group-'+index;section.style.setProperty('--category-color',color);grid.className='theater-product-grid';
   tab.type='button';tab.style.setProperty('--category-color',color);tab.setAttribute('aria-controls',section.id);const entry={tab,section};visibleCategories.push(entry);
   tab.onclick=()=>{section.scrollIntoView({block:'start',behavior:'instant'});categoryJump={entry,top:document.getElementById('deckel-main').scrollTop};markCategory(entry,true);};
   nav.append(tab);section.append(heading,grid);
   for(const group of M.servingGroups(items)){
    if(group.label){const subheading=node('h4',group.label);subheading.className='theater-serving-heading';grid.append(subheading);}
    for(const {item:p,presentation} of group.entries){
     const card=node('div'),add=node('button'),minus=node('button','−'),quantity=node('span'),price=node('span',p.active?M.money(p.cents):'Ausverkauft'),name=node('strong');
     for(const word of presentation.article.trim().split(/\s+/)){const part=node('span',word);part.className='theater-product-word';name.append(part);}
     card.className='theater-product';card.dataset.item=p.id;card.dataset.available=String(p.active);add.type=minus.type='button';add.className='theater-product-add';minus.className='theater-product-minus';price.className='theater-product-price';quantity.className='theater-product-quantity';quantity.setAttribute('aria-live','polite');
     add.append(name,price,quantity);if(!presentation.food)add.insertBefore(servingTag(presentation,true),price);card.append(add,minus);grid.append(card);
     const update=()=>{const q=counts[p.id]||0;card.dataset.state=q<0?'cancellation':q>0?'selected':'empty';quantity.textContent=q<0?'Storno: '+Math.abs(q):q+' ×';quantity.hidden=q===0;minus.hidden=q===0;minus.disabled=busy||!!pending||q===0;add.disabled=busy||!!pending||!p.active||Math.abs(q)>=99;add.setAttribute('aria-label',p.name+', '+(!p.active?'Ausverkauft':M.money(p.cents)+(cancellation?', ein Stück stornieren':', ein Stück hinzufügen')));minus.setAttribute('aria-label',p.name+': ein vorgemerktes Stück zurücknehmen');};
     const change=remove=>{if(busy||pending||!p.active)return;const q=counts[p.id]||0,direction=q?Math.sign(q):(cancellation?-1:1);previous={...counts};counts[p.id]=remove?q-Math.sign(q):Math.max(-99,Math.min(99,q+direction));if(!counts[p.id])delete counts[p.id];update();summary();tapFeedback(card);try{remember();}catch(e){status(e.message);}};
     add.onclick=()=>change(false);minus.onclick=()=>change(true);update();
    }
   }root.append(section);
  }
  if(!shown)root.append(node('p',query?'Keine passenden Artikel. Bitte Suche ändern.':'Keine aktiven Artikel vorhanden.'));
  nav.hidden=!shown;
  if(visibleCategories.length)markCategory(visibleCategories[0]);
  scheduleNames();scheduleCategory();
 }
 async function refreshCatalog(){
  if(busy||pending||catalogLoading){scheduleRefresh();return;}
  catalogLoading=true;const generation=epoch;
  try{
   const result=await g.H2OPortal.api('theater/events');if(generation!==epoch||busy||pending)return;
   const next=result.events[0]||null;
   if(needsReload||next?.id!==event?.id||next?.version!==event?.version){
    reviewCatalog(next);$('refresh').hidden=true;paint();remember();status(event?(catalogNotice?'Preisliste geändert.':'Preisliste aktualisiert.'):'Zurzeit ist keine Theater-Veranstaltung geöffnet.');
   }
  }catch(e){if(generation===epoch){status('Preisliste konnte nicht aktualisiert werden. '+e.message);$('refresh').hidden=false;}}
  finally{if(generation===epoch){catalogLoading=false;scheduleRefresh();}}
 }
 async function load(){if(busy||pending){scheduleRefresh();return;}const generation=epoch;busy=true;$('refresh').hidden=true;paint();status('Preisliste wird geladen …');try{const result=await g.H2OPortal.api('theater/events');if(generation!==epoch)return;const next=result.events[0]||null;const changed=event&&next&&event.version!==next.version;reviewCatalog(next);remember();status(event?(changed?(catalogNotice?'Preisliste geändert.':'Preisliste aktualisiert.'):''):'Zurzeit ist keine Theater-Veranstaltung geöffnet.');}catch(e){if(generation===epoch){$('refresh').hidden=false;status(e.message+' Bitte erneut laden.');}}finally{if(generation===epoch){busy=false;paint();scheduleRefresh();}}}
 async function submit(){if(busy||!event||!pending&&(catalogNotice||needsReload))return;const generation=++epoch;catalogLoading=false;if(!pending){const lines=Object.entries(counts).filter(([,q])=>q!==0).map(([id,quantity])=>({id,quantity}));if(!lines.length)return;if(lines.some(p=>p.quantity<0)&&!confirm('Minusmengen als Storno senden?\n'+lines.filter(p=>p.quantity<0).map(p=>p.quantity+' × '+event.items.find(i=>i.id===p.id).name).join('\n')))return;pending={eventId:event.id,version:event.version,requestId:crypto.randomUUID(),lines};try{remember();}catch(e){pending=null;status(e.message);return;}}busy=true;paint();status('Bestellung wird übertragen …');try{const result=await g.H2OPortal.api('theater/order',pending);if(generation!==epoch)return;if(result.ok!==true||result.id!==pending.requestId)throw Error('Übertragung nicht eindeutig bestätigt.');lastOrder={eventId:event.id,at:Date.now(),cancellation,lines:pending.lines.map(line=>({...event.items.find(p=>p.id===line.id),quantity:line.quantity}))};
 pending=null;counts={};previous=null;cartOpen=false;cancellation=false;catalogNotice='';needsReload=false;$('search').value='';
 try{remember();}catch(e){status('✓ Bestellung gespeichert · für die Kasse bereit. '+e.message);return;}
 status('✓ '+(lastOrder.cancellation?'Storno gespeichert':'Bestellung gespeichert')+' · für die Kasse bereit.');$('section')?.scrollIntoView({block:'start',behavior:'instant'});}catch(e){if(generation===epoch){$('refresh').hidden=!!pending;if([400,401,403,409].includes(e.status)){pending=null;needsReload=true;$('refresh').hidden=false;try{remember();}catch{}}status((pending?'⚠ Noch nicht bestätigt: ':'⚠ Nicht gesendet: ')+e.message+(pending?' Bitte „Übertragung erneut prüfen“ wählen.':' Bitte erneut laden.'));}}finally{if(generation===epoch){busy=false;paint();scheduleRefresh();}}}
 function init(){
  const scroller=document.getElementById('deckel-main'),options=$('options'),footer=$('footer');
  scroller.addEventListener?.('scroll',scheduleCategory,{passive:true});
  g.addEventListener('resize',()=>{categoryJump=null;scheduleCategory();},{passive:true});
  $('cart').onclick=()=>{if(!$('cart').disabled){cartOpen=!cartOpen;paintSelection(Object.values(counts).reduce((sum,q)=>sum+Math.abs(q),0));}};
  document.addEventListener?.('click',e=>{if(options.open&&!options.contains(e.target))options.open=false;});
  $('section').addEventListener?.('keydown',e=>{
   if(e.key!=='Escape')return;
   if(options.open){options.open=false;options.querySelector('summary').focus();e.preventDefault();}
   else if(cartOpen){$('cart').click();$('cart').focus();e.preventDefault();}
  });
  if(g.ResizeObserver){
   let layoutFrame=0;
   const observer=new g.ResizeObserver(()=>{
    // Reopening the virtual page changes all three sizes at once. Defer
    // CSS writes to the next frame so WebKit can deliver every observation.
    if(layoutFrame)return;
    layoutFrame=g.requestAnimationFrame(()=>{
     layoutFrame=0;
     if(document.getElementById('portal-page-theater').hidden)return;
     const sizes=[ [document.documentElement,'--theater-footer-space',Math.ceil(footer.getBoundingClientRect().height+24)+'px'],
      [$('section'),'--theater-header-height',Math.ceil($('header').getBoundingClientRect().height)+'px'],
      [$('section'),'--theater-category-height',Math.ceil($('categories').getBoundingClientRect().height)+'px'] ];
     for(const [element,name,value] of sizes)if(element.style.getPropertyValue(name)!==value)element.style.setProperty(name,value);
     scheduleCategory();
    });
   });
   for(const el of [footer,$('header'),$('categories')])observer.observe(el);let lastWidth=-1;new g.ResizeObserver(entries=>{const width=entries[0].contentRect.width;if(width!==lastWidth){lastWidth=width;scheduleNames();}}).observe($('items'));}else g.addEventListener('resize',scheduleNames);document.fonts?.ready?.then(scheduleNames);if($('undo'))$('undo').onclick=undoTap;$('catalog-ack').onclick=acknowledgeCatalog;$('discard').onclick=discard;$('search').oninput=paint;$('mode').onclick=changeMode;$('refresh').onclick=()=>load();$('confirm').onclick=submit;$('open').onclick=()=>g.DeckelMobile.jump('theater-phone-section');$('close').onclick=()=>g.DeckelMobile.jump('deckel-more');g.addEventListener('portal-pagechange',e=>{if(e.detail.page==='theater-phone-section'){if(pending){paint();status('Eine Übertragung ist noch unbestätigt. Bitte erneut prüfen.');}else load();}else{g.clearTimeout?.(refreshTimer);options.open=false;cartOpen=false;}});document.addEventListener?.('visibilitychange',()=>{if(document.hidden)g.clearTimeout?.(refreshTimer);else if(!document.getElementById('portal-page-theater').hidden)load();});g.addEventListener('beforeunload',e=>{if(pending){e.preventDefault();e.returnValue='';}});}
 g.TheaterPhone={connect,clear,beforeLeave:()=>confirm('Bestellansicht wirklich schließen? Deine aktuelle Auswahl und eine ausstehende Übertragung bleiben erhalten.'),hasUnsaved:()=>!!pending||Object.values(counts).some(n=>n!==0)};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})(globalThis);
