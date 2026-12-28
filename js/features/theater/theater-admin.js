(function(g){
 'use strict';const M=g.TheaterModel,$=id=>document.getElementById('theater-'+id),node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};let events=[],current=null,orders=[],busy=false,loading=false,timer=null,epoch=0,mode='manage',draft=null,dirty=false,connection=null,selectedMember=null;
 const stateName={open:'Noch offen',reserved:'In Kasseneingabe',done:'In Kasse erfasst'};
 let soundContext=null,soundEnabled=false,observedEventId=null,knownOrderIds=null;
 const cashCards=new Map();let cashOrder=[],cashEventId=null,detailSignature='';let lastLiveAt=0,cashStale=true,expandedItemId=null;
 function soundControls(note=''){
  const toggle=$('sound'),status=$('sound-status'),cashToggle=$('cash-sound');if(!toggle||!status)return;
  if(cashToggle){cashToggle.setAttribute('aria-pressed',String(soundEnabled));cashToggle.textContent=soundEnabled?'🔔 Ton aktiv':'🔕 Ton aus';}
  toggle.setAttribute('aria-pressed',String(soundEnabled));
  toggle.textContent=soundEnabled?'🔔 Ton ausschalten':'🔔 Ton einschalten';
  status.textContent=note||(soundEnabled?'Ton aktiv · Neue Bestellungen werden mit einem Signal gemeldet.':'Ton aus · Zum Einschalten einmal antippen.');
 }
 function playNewOrderTone(preview=false){
  if(!soundEnabled||document.hidden||document.getElementById('theaterView').hidden)return;
  if(!soundContext||soundContext.state!=='running'){soundEnabled=false;soundControls('Ton pausiert · Bitte erneut auf „Ton einschalten“ tippen.');return;}
  try{
   const start=soundContext.currentTime+0.02;
   for(const [index,frequency] of [880,1175,1480,880,1175,1480].entries()){
    const at=start+index*0.18,osc=soundContext.createOscillator(),volume=soundContext.createGain();
    osc.type='square';osc.frequency.setValueAtTime(frequency,at);
    volume.gain.setValueAtTime(0,at);
    volume.gain.linearRampToValueAtTime(0.27,at+0.012);
    volume.gain.setValueAtTime(0.27,at+0.115);
    volume.gain.linearRampToValueAtTime(0,at+0.155);
    osc.connect(volume);volume.connect(soundContext.destination);osc.start(at);osc.stop(at+0.165);
   }
   soundControls(preview?'✓ Testton abgespielt · Alarm ist aktiv.':'🔔 Neue Bestellung eingegangen!');
  }catch(e){soundEnabled=false;soundControls('Ton konnte nicht abgespielt werden. Bitte erneut einschalten.');}
 }
 function noticeIncomingOrders(eventId,next){
  const incoming=observedEventId===eventId&&knownOrderIds&&next.some(o=>!knownOrderIds.has(o.id)&&o.state==='open'&&!o.cancels&&o.lines?.some(line=>line.quantity>0));
  observedEventId=eventId;knownOrderIds=new Set(next.map(o=>o.id));
  if(incoming)playNewOrderTone();
 }
 async function toggleSound(){
  if(soundEnabled){soundEnabled=false;soundControls();return;}
  const Ctor=g.AudioContext||g.webkitAudioContext;
  if(!Ctor){soundControls('Dieses Gerät unterstützt keine Browser-Töne.');return;}
  try{
   if(!soundContext)soundContext=new Ctor();
   if(soundContext.state!=='running')await soundContext.resume();
   if(soundContext.state!=='running')throw Error('Audiowiedergabe nicht freigegeben.');
   soundEnabled=true;soundControls();playNewOrderTone(true);
  }catch(e){soundEnabled=false;soundControls('Ton blockiert · Bitte iPad-Lautstärke prüfen und erneut tippen.');}
 }

 function updateUnsaved(){const hint=$('unsaved');if(hint){hint.textContent=dirty?'● Ungespeicherte Änderungen':'✓ Alle Änderungen gespeichert';hint.dataset.state=dirty?'dirty':'saved';}}
 function paintLaunch(){const status=$('launch-status');if(status)status.textContent=current?(current.title+' · '+(current.open?'Bestellannahme aktiv':'Bestellannahme geschlossen')):'';}
 function message(text){$('status').textContent=text;if($('manage-status'))$('manage-status').textContent=text;if($('cash-status'))$('cash-status').textContent=text;updateUnsaved();}
 function liveState(ok){const el=$('cash-connection');if(!el)return;cashStale=!ok;if(ok)lastLiveAt=Date.now();el.dataset.state=ok?'live':'offline';el.textContent=(ok?'● Live verbunden':'⚠ Verbindung unterbrochen')+(lastLiveAt?' · letzter Stand '+new Date(lastLiveAt).toLocaleTimeString('de-DE'):' · noch kein bestätigter Stand');controls();}
 function guard(){if(!g.eventDeviceReady())throw Error('Bitte dieses Gerätehaus-Gerät mit Cloudflare verbinden und synchronisieren.');}
 async function api(action,data={}){guard();const c=connection||await g.DrinksCentral.connection();if(!c)throw Error('Bitte zuerst den Kontodienst unter Getränkeverwaltung verbinden.');guard();connection=c;try{return await g.DrinksPush.request(c,'/admin/portal/theater/'+action,{source:c.source,...data});}catch(e){if(mode==='cash')liveState(false);throw e;}}
 function button(label,fn){const b=node('button',label);b.type='button';b.onclick=fn;return b;}
 function schedule(){clearTimeout(timer);if(!document.getElementById('theaterView').hidden&&!document.hidden&&mode!=='manage')timer=setTimeout(()=>load(false),5000);}
 function moveTarget(id,direction){const items=draft?.items||[],from=items.findIndex(p=>p.id===id);if(from<0)return -1;for(let i=from+direction;i>=0&&i<items.length;i+=direction)if(M.categoryName(items[i].category)===M.categoryName(items[from].category))return i;return -1;}
 function controls(){updateUnsaved();for(const b of document.querySelectorAll('#theater-manage button,#theater-manage input,#theater-manage select,#theater-cards button,#theater-cash-detail button'))b.disabled=busy||cashStale&&!!b.dataset.cashWrite||!!b.dataset.moveItem&&moveTarget(b.dataset.moveItem,Number(b.dataset.direction))<0;$('refresh').disabled=busy||loading;$('event').disabled=busy||loading;}
 function moveItem(id,direction){if(busy)return;const to=moveTarget(id,direction);if(to<0)return;const from=draft.items.findIndex(p=>p.id===id);[draft.items[from],draft.items[to]]=[draft.items[to],draft.items[from]];dirty=true;paintEditor();const row=[...$('editor').querySelectorAll('.theater-edit-row')].find(r=>r.dataset.itemId===id);row?.querySelector('button:not(:disabled)')?.focus({preventScroll:true});row?.scrollIntoView({block:'nearest',behavior:'instant'});message('Reihenfolge geändert. Mit „Alles speichern“ auf die Handys übernehmen.');}
 // Reads never lock navigation or editing. A write invalidates older read responses.
 async function run(fn,{read=false}={}){if(busy||read&&loading)return;if(read)loading=true;else{epoch++;loading=false;busy=true;}const generation=epoch;controls();try{await fn(generation);}catch(e){if(generation===epoch){if(mode==='cash')liveState(false);message(e.message);}}finally{if(generation===epoch){if(read)loading=false;else busy=false;controls();schedule();}}}
 async function load(first=true){if(document.getElementById('theaterView').hidden||document.hidden)return;return run(async generation=>{if(first){connection=null;const r=await api('events');if(generation!==epoch)return;events=r.events;const selected=$('event').value||current?.id;const next=events.find(e=>e.id===selected)||events.find(e=>e.open)||events[0]||null;if(next?.id!==current?.id){orders=[];cashStale=true;selectedMember=null;cashCards.clear();cashOrder=[];cashEventId=null;detailSignature='';}current=next;paintSelect();}
  if(current){const r=await api('list',{eventId:current.id});if(generation!==epoch)return;current=r.event;orders=r.orders;liveState(true);noticeIncomingOrders(current.id,orders);paintCash();paintStats();message(mode==='cash'?(current.open?'Bestellannahme geöffnet':'Bestellannahme geschlossen'):(current.open?'Geöffnet':'Geschlossen')+' · Stand '+new Date(r.servedAt).toLocaleTimeString('de-DE'));}else{orders=[];paintCash();paintStats();message('Noch keine Veranstaltung angelegt. Unter Verwaltung starten.');}if(mode==='manage'&&!dirty)edit();paintLaunch();},{read:true});}
 function paintSelect(){paintLaunch();const select=$('event');select.replaceChildren();for(const event of events){const opt=node('option',event.title+(event.open?' · geöffnet':''));opt.value=event.id;select.append(opt);}select.value=current?.id||'';}
 // Display immutable booking lines in catalogue/category order; do not net positive and negative entries.
 function cashLines(orders,catalog){
  const rank=new Map(),categories=[...new Set(catalog.map(p=>M.categoryName(p.category)))];
  let index=0;for(const category of categories)for(const p of catalog)if(M.categoryName(p.category)===category)rank.set(p.id,index++);
  const group=sign=>M.summarize(orders.map(o=>({...o,lines:o.lines.filter(p=>Math.sign(p.quantity)===sign)}))).sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity)||a.name.localeCompare(b.name,'de')||a.cents-b.cents);
  return {positive:group(1),negative:group(-1)};
 }
 function lines(root,orders){
  const groups=cashLines(orders,current?.items||[]);
  for(const [label,items] of [['Bestellung',groups.positive],['Storno / Rückgabe',groups.negative]]){
   if(!items.length)continue;
   const section=node('div');section.className='theater-cash-lines-group';section.dataset.kind=label==='Bestellung'?'positive':'negative';
   if(groups.negative.length)section.append(node('h5',label));
   const list=node('ul');list.className='theater-lines';
   for(const p of items){const li=node('li'),count=node('strong',p.quantity+' ×'),name=node('span',p.name),amount=node('span',M.money(p.quantity*p.cents));count.className='theater-cash-line-quantity';name.className='theater-cash-line-name';amount.className='theater-cash-line-amount';li.append(count,name,amount);list.append(li);}
   section.append(list);root.append(section);
  }
  const total=node('p','Summe: '+M.money(M.total(orders.flatMap(o=>o.lines))));total.className='theater-cash-package-total';root.append(total);
 }
 function cashButton(label,fn){const b=button(label,fn);b.dataset.cashWrite='true';return b;}
 function selectCash(member){if(busy)return;selectedMember=member;paintCash();$('cash-back')?.focus({preventScroll:true});}
 function orderTime(order){const raw=order?.createdAt;const time=typeof raw==='number'?raw:/^\d+$/.test(String(raw))?Number(raw):Date.parse(String(raw));return Number.isFinite(time)&&time>0?time:0;}
 function orderAge(time,now=Date.now()){if(!time)return 'Zeit unbekannt';const minutes=Math.max(0,Math.floor((now-time)/60000));if(minutes<1)return 'gerade eben';if(minutes<60)return 'vor '+minutes+' Min.';const hours=Math.floor(minutes/60);return hours<24?'vor '+hours+' Std.':'vor '+Math.floor(hours/24)+' Tagen';}
 function boardMembers(items){
  const people=new Map();for(const order of items){
   if(order.state!=='open'&&order.state!=='reserved')continue;
   const person=people.get(order.member)||{member:order.member,name:order.name||order.member,hasOpen:false,oldOpen:Infinity,oldReserved:Infinity};person.name=order.name||person.name;
   const t=orderTime(order)||Infinity;if(order.state==='open'){person.hasOpen=true;person.oldOpen=Math.min(person.oldOpen,t);}else person.oldReserved=Math.min(person.oldReserved,t);people.set(order.member,person);
  }
  return [...people.values()].sort((a,b)=>Number(b.hasOpen)-Number(a.hasOpen)||(a.hasOpen?a.oldOpen-b.oldOpen:a.oldReserved-b.oldReserved)||a.name.localeCompare(b.name,'de')).map(person=>person.member);
 }
 function paintCash(){
  const root=$('cards'),detail=$('cash-detail-content'),screen=$('cash-detail'),board=$('cash-board');
  const desired=boardMembers(orders);
  if(cashEventId!==current?.id){cashCards.clear();cashOrder=[];detailSignature='';cashEventId=current?.id;}
  // Existing live cards retain their DOM nodes and positions while polling every five seconds.
  const members=[...cashOrder.filter(id=>desired.includes(id)),...desired.filter(id=>!cashOrder.includes(id))];
  const orderChanged=members.length!==cashOrder.length||members.some((id,i)=>cashOrder[i]!==id);
  cashOrder=members;
  for(const id of [...cashCards.keys()])if(!members.includes(id))cashCards.delete(id);
  const eventName=$('cash-event-name');if(eventName)eventName.textContent=current?.title||'';const count=$('cash-count');if(count)count.textContent=members.length===0?'Keine offenen Karten':members.length+' offene Karte'+(members.length===1?'':'n');
  for(const member of members){
   const own=orders.filter(o=>o.member===member),open=own.filter(o=>o.state==='open'),reserved=own.filter(o=>o.state==='reserved');
   const name=own.at(-1).name,card=cashCards.get(member)||button(name,()=>selectCash(member));
   const flagText=reserved.length?(open.length?'● Reserviert · neue Bestellung':'● In Kasseneingabe'):'● Offen';
   const amount=M.money(own.filter(o=>o.state==='open'||o.state==='reserved').reduce((sum,o)=>sum+M.total(o.lines),0));
   const latest=(open.length?open:reserved).reduce((time,order)=>Math.max(time,orderTime(order)),0);
   const oldest=own.filter(o=>o.state==='open'||o.state==='reserved').reduce((time,o)=>{const t=orderTime(o);return t?Math.min(time,t):time;},Infinity);
   const waiting=Number.isFinite(oldest)&&Date.now()-oldest>=5*60000;const ageText=(waiting?'⚠ Wartet seit ':'')+(waiting?orderAge(oldest).replace(/^vor /,''):orderAge(Number.isFinite(oldest)?oldest:latest));
   const countText=open.length?(open.length+' offen'+(reserved.length?' · '+reserved.length+' reserviert':'')):(reserved.length+' reserviert');
   const hasStorno=own.some(o=>(o.state==='open'||o.state==='reserved')&&o.lines.some(p=>p.quantity<0));const signature=JSON.stringify([name,flagText,amount,latest,countText,hasStorno]);card.dataset.waiting=String(waiting);const query=String($('cash-search')?.value||'').trim().toLocaleLowerCase('de');card.hidden=!!query&&!name.toLocaleLowerCase('de').includes(query);
   if(card.dataset.signature!==signature){
    card.className='theater-board-card';card.dataset.member=member;card.dataset.state=reserved.length?'reserved':'new';card.dataset.signature=signature;
    const flag=node('span',flagText);flag.className='theater-board-flag';
    const label=node('strong',name);label.className='theater-board-name';
    const value=node('span',amount);value.className='theater-board-value';
    const age=node('span',ageText);age.className='theater-board-age';
    card.replaceChildren(flag,label,value,age,node('span',countText));if(hasStorno){const correction=node('span','↩ Storno enthalten');correction.className='theater-storno-flag';card.append(correction);}card.append(node('span','Zur Kassenübertragung ›'));
   }
   const ageLabel=card.querySelector?.('.theater-board-age');if(ageLabel)ageLabel.textContent=ageText;
   cashCards.set(member,card);
  }
  if(orderChanged||(!members.length&&root.querySelector?.('.theater-board-card'))||!root.firstChild){
   if(members.length)root.replaceChildren(...members.map(member=>cashCards.get(member)));
   else root.replaceChildren(node('p',current?.open?'Noch keine offenen Bestellungen. Neue Karten erscheinen automatisch.':'Keine offenen Kassenkarten. Veranstaltung gegebenenfalls unter Verwaltung öffnen.'));
  }
  const shown=members.filter(id=>!cashCards.get(id).hidden).length;if(count&&shown!==members.length)count.textContent=shown+' von '+members.length+' offenen Karten';
  const empty=$('cash-empty-search');if(empty)empty.hidden=!members.length||shown>0;
  if(selectedMember&&!members.includes(selectedMember))selectedMember=null;
  board.hidden=!!selectedMember;screen.hidden=!selectedMember;
  if(!selectedMember){detailSignature='';detail.dataset.reservedSignature='';return;}
  const newSignature=JSON.stringify([selectedMember,current?.id,current?.version,orders.filter(o=>o.member===selectedMember)]);
  if(detailSignature===newSignature)return;
  detailSignature=newSignature;
  const own=orders.filter(o=>o.member===selectedMember),open=own.filter(o=>o.state==='open'),reserved=own.filter(o=>o.state==='reserved');
  // A new order must not replace the transfer button or the fixed reservation while it is being typed into the cash register.
  const reservationSignature=reserved.length?JSON.stringify([current?.id,current?.version,selectedMember,reserved]):'';
  const keepReserved=!!reservationSignature&&detail.dataset.reservedSignature===reservationSignature;
  if(keepReserved){detail.querySelector('.theater-new-order')?.remove();}
  else{detail.replaceChildren();detail.dataset.reservedSignature=reservationSignature;
  detail.append(node('h3',own.at(-1).name));const batch=reserved.length?reserved:open.slice(0,60);const total=M.money(batch.reduce((sum,o)=>sum+M.total(o.lines),0));const summary=node('div');summary.className='theater-detail-total';summary.append(node('span',reserved.length?'Jetzt in die Kasse übertragen':'Nächstes Kassenpaket'),node('strong',total));detail.append(summary);
  if(reserved.length){
   const block=node('section');block.className='theater-reserved';block.append(node('h4','Für die Kasse bereit'));lines(block,reserved);
   block.append(cashButton('✓ In Kasse übertragen',()=>mutate('complete',{batchId:reserved[0].reservation})),cashButton('Reservierung freigeben',()=>mutate('release',{batchId:reserved[0].reservation})));
   detail.append(block);
  }}
  if(open.length){
   const block=node('section');block.className='theater-new-order';block.append(node('h4',reserved.length?'Neu eingegangen':'Offene Bestellungen'));lines(block,reserved.length?open:open.slice(0,60));
   block.append(node('p',open.length+' Bestellung(en) · zuletzt '+new Date(open.at(-1).createdAt).toLocaleTimeString('de-DE')));
   if(reserved.length)block.append(node('p','Diese neuen Bestellungen können nach Abschluss oder Freigabe des laufenden Pakets übernommen werden.'));
   else block.append(cashButton('Für Kasse reservieren',()=>mutate('reserve',{batchId:crypto.randomUUID(),memberId:selectedMember,orderIds:open.slice(0,60).map(o=>o.id)})));
   if(open.length>60)block.append(node('p','Pro Paket werden die ältesten 60 Bestellungen reserviert.'));
   detail.append(block);
  }
  controls();
 }
 async function mutate(action,data){if(cashStale){message('⚠ Erst auf die bestätigte Verbindung warten.');return;}await run(async generation=>{await api(action,{eventId:current.id,...data});if(generation!==epoch)return;const r=await api('list',{eventId:current.id});if(generation!==epoch)return;orders=r.orders;liveState(true);noticeIncomingOrders(current.id,orders);if(action==='complete'||action==='release')selectedMember=null;
 if(action==='complete'&&$('cash-next')?.checked){const candidates=boardMembers(orders);selectedMember=candidates.find(id=>{const q=String($('cash-search')?.value||'').trim().toLocaleLowerCase('de');return orders.some(o=>o.member===id&&(o.state==='open'||o.state==='reserved')&&(o.name||id).toLocaleLowerCase('de').includes(q));})||null;}
 paintCash();paintStats();message('✓ '+({reserve:'Bestellpaket reserviert. Neue Bestellungen laufen separat weiter.',complete:'Paket als in Kasse erfasst markiert.',release:'Reservierung freigegeben.'})[action]);if(action==='complete'&&selectedMember){$('cash-detail')?.scrollIntoView({block:'start',behavior:'instant'});$('cash-back')?.focus({preventScroll:true});}});}
 function table(root,title,headers,rows){root.append(node('h3',title));const wrapper=node('div');wrapper.className='theater-table-scroll';const t=node('table'),head=node('thead'),tr=node('tr');for(const h of headers)tr.append(node('th',h));head.append(tr);t.append(head);const body=node('tbody');for(const row of rows){const r=node('tr');for(const value of row)r.append(node('td',value));body.append(r);}t.append(body);wrapper.append(t);root.append(wrapper);}
 function paintStats(){const root=$('stats-content');root.replaceChildren();const s=M.statistics(orders);
  const summary=node('div');summary.className='theater-kpis';
  for(const [label,value] of [['Bestellwert',M.money(s.cents)],['Bestellungen',String(s.count)],['Noch offen',M.money(s.states.find(r=>r.name==='open')?.cents||0)]]){
   const card=node('div');card.className='theater-kpi';card.append(node('span',label),node('strong',value));summary.append(card);
  }
  root.append(summary,node('p',orders.filter(o=>o.lines.some(p=>p.quantity<0)).length+' Storno-/Korrekturbuchungen'));table(root,'Kassenstand',['Status','Bestellungen','Betrag'],['open','reserved','done'].map(state=>{const r=s.states.find(r=>r.name===state);return [stateName[state],r?.orders||0,M.money(r?.cents||0)];}));table(root,'Artikel',['Artikel','Rubrik','Menge','Betrag'],s.items.map(p=>[p.name,p.category,p.quantity,M.money(p.cents*p.quantity)]));const cats=new Map();for(const p of s.items){const r=cats.get(p.category)||{q:0,c:0};r.q+=p.quantity;r.c+=p.quantity*p.cents;cats.set(p.category,r);}table(root,'Rubriken',['Rubrik','Menge','Betrag'],[...cats].map(([k,v])=>[k,v.q,M.money(v.c)]));table(root,'Personen',['Name','Bestellungen','Betrag'],s.people.map(r=>[r.name,r.orders,M.money(r.cents)]));table(root,'Zeitverlauf (Europe/Berlin)',['Stunde','Bestellungen','Betrag'],s.hours.map(r=>[r.name,r.orders,M.money(r.cents)]));}
 function exportCSV(){if(!current){message('Bitte zuerst eine Veranstaltung auswählen.');return;}const rows=[['Veranstaltung','Bestellkennung','Zeit','Person','Status','Artikel','Rubrik','Menge','Einzelpreis EUR','Betrag EUR','Buchungsart','Storno zu Bestellung']];for(const o of orders)for(const p of o.lines)rows.push([current.title,o.id,new Date(o.createdAt).toLocaleString('de-DE',{timeZone:'Europe/Berlin'}),o.name,stateName[o.state],p.name,p.category,p.quantity,(p.cents/100).toFixed(2).replace('.',','),(p.cents*p.quantity/100).toFixed(2).replace('.',','),o.cancels?'Storno Kasseneingabe':o.lines.some(p=>p.quantity<0)?'Korrektur Handy':'Bestellung',o.cancels||'']);const cell=v=>'"'+String(v).replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"';const blob=new Blob(['\uFEFF'+rows.map(r=>r.map(cell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=node('a');a.href=url;a.download='Theater-Auswertung.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 function edit(fresh=false){const former=draft?.id;if($('item-search'))$('item-search').value='';draft=fresh?{id:crypto.randomUUID(),version:0,title:'Theaternachmittag '+new Date().getFullYear(),open:false,items:current?current.items.map(p=>({...p})):[]} :current?structuredClone(current):{id:crypto.randomUUID(),version:0,title:'Theaternachmittag '+new Date().getFullYear(),open:false,items:[]};if(fresh||draft.id!==former)expandedItemId=null;dirty=fresh;$('title').value=draft.title;$('open').checked=draft.open;paintEditor();updateUnsaved();}
 function paintCategoryColors(){const root=$('category-colors');if(!root||!draft)return;root.replaceChildren();const categories=[...new Set(draft.items.map(p=>M.categoryName(p.category)).filter(Boolean))];if(!categories.length)return;root.append(node('h4','Rubrikfarben auf dem Handy'));for(const category of categories){const label=node('label',category),select=node('select');select.setAttribute('aria-label','Farbe für '+category);for(const [name,color] of M.palette){const option=node('option',name);option.value=color;select.append(option);}select.value=M.categoryColor(category,draft.items);label.style.setProperty('--category-color',select.value);select.onchange=()=>{if(busy)return;for(const item of draft.items)if(M.categoryName(item.category)===category)item.categoryColor=select.value;dirty=true;label.style.setProperty('--category-color',select.value);for(const group of $('editor').querySelectorAll('.theater-editor-group'))if(group.dataset.category===category)group.style.setProperty('--category-color',select.value);message('Rubrikfarbe geändert. Bitte alles speichern.');};label.append(select);root.append(label);}}
 function addItem(category='Getränke'){
  if(busy||!draft)return;
  if($('item-search'))$('item-search').value='';
  const item={id:crypto.randomUUID(),name:'Neuer Artikel',category,cents:0,active:true};
  draft.items.push(item);dirty=true;expandedItemId=item.id;paintEditor();
  const row=[...$('editor').querySelectorAll('.theater-edit-row')].find(r=>r.dataset.itemId===item.id);
  row?.querySelector('input')?.focus();row?.scrollIntoView({block:'nearest',behavior:'instant'});
 }
 function filterEditor(){
  const search=$('item-search');if(!search)return;
  const query=search.value.trim().toLocaleLowerCase('de');let count=0,total=0;
  for(const group of $('editor').querySelectorAll('.theater-editor-group')){
   let visible=0;
   for(const row of group.querySelectorAll('.theater-edit-row')){
    const item=draft.items.find(p=>p.id===row.dataset.itemId),terms=[group.dataset.category,item?.name,item?.centsRaw??(item?.cents/100).toFixed(2).replace('.',',')].join(' ').toLocaleLowerCase('de');
    row.hidden=!!query&&!terms.includes(query);total++;if(!row.hidden){visible++;count++;}
   }
   group.hidden=!!query&&!visible;
  }
  $('item-count').textContent=query?(count?count+' von '+total+' Artikeln':'Keine passenden Artikel'):total+' Artikel';
  $('item-search-clear').hidden=!query;
 }
 function syncEditorExpansion(){
  for(const row of $('editor').querySelectorAll('.theater-edit-row')){
   const open=row.dataset.itemId===expandedItemId;
   row.dataset.expanded=String(open);row.querySelector('.theater-edit-toggle').setAttribute('aria-expanded',String(open));
   row.querySelector('.theater-edit-details').hidden=!open;
  }
 }
 function paintEditor(){
  paintCategoryColors();const root=$('editor');root.replaceChildren();
  const categories=[...new Set(draft.items.map(p=>M.categoryName(p.category)))],groups=new Map();
  // Missing assignments from imported lists are visible at the top without changing saved article order.
  const displayCategories=categories.slice().sort((a,b)=>Number(b==='Noch zuordnen')-Number(a==='Noch zuordnen'));
  for(const category of displayCategories){
   const group=node('section'),heading=node('div'),count=draft.items.filter(p=>M.categoryName(p.category)===category).length;
   group.className='theater-editor-group';group.dataset.category=category;group.style.setProperty('--category-color',category==='Noch zuordnen'?'#a94b00':M.categoryColor(category,draft.items));
   heading.className='theater-editor-heading';heading.append(node('h4',(category||'Noch zuordnen')+' · '+count),button('+ Artikel',()=>addItem(category||'Noch zuordnen')));
   group.append(heading);groups.set(category,group);root.append(group);
  }
  if(!categories.length){const empty=node('p','Noch keine Artikel. Excel/CSV importieren oder einen Artikel hinzufügen.');empty.className='theater-editor-empty';root.append(empty);}
  $('categories').replaceChildren(...categories.filter(c=>c!=='Noch zuordnen').map(c=>{const o=node('option');o.value=c;return o;}));
  for(const p of draft.items){
   const row=node('div'),toggle=button('',()=>{if(busy)return;expandedItemId=expandedItemId===p.id?null:p.id;syncEditorExpansion();}),headline=node('div'),nameLabel=node('strong'),meta=node('small'),priceLabel=node('span'),chevron=node('span','›'),fields=node('div'),details=node('div');
   row.className='theater-edit-row';row.dataset.itemId=p.id;
   toggle.className='theater-edit-toggle';toggle.setAttribute('aria-controls','theater-edit-'+p.id);
   headline.className='theater-edit-headline';nameLabel.className='theater-edit-name';meta.className='theater-edit-meta';priceLabel.className='theater-edit-price';chevron.className='theater-edit-chevron';chevron.setAttribute('aria-hidden','true');
   headline.append(nameLabel,meta);toggle.append(headline,priceLabel,chevron);
   details.className='theater-edit-details';details.id='theater-edit-'+p.id;fields.className='theater-edit-fields';
   const presentation=M.itemPresentation(p);let article=presentation.article,container=presentation.container,size=presentation.size;
   const updateSummary=()=>{
    nameLabel.textContent=article||'Artikelname fehlt';meta.textContent=presentation.food?'':[container,size].filter(Boolean).join(' · ');
    meta.hidden=!meta.textContent;
    try{priceLabel.textContent=M.money(p.centsRaw===undefined?p.cents:M.price(p.centsRaw));priceLabel.dataset.invalid='false';}catch{priceLabel.textContent='Preis prüfen';priceLabel.dataset.invalid='true';}
    toggle.setAttribute('aria-label',(article||'Artikel')+' '+(meta.textContent||'')+' '+priceLabel.textContent+' bearbeiten');
   };
   const syncName=()=>{p.name=presentation.food?article:M.itemName(article,container,size);dirty=true;updateSummary();};
   for(const [field,label,value,type] of [['name','Artikel',article,'text'],['category','Rubrik',p.category,'text'],['cents','Preis €',p.centsRaw??(p.cents/100).toFixed(2).replace('.',','),'text']]){
    const l=node('label',label),input=node('input');input.value=value;input.type=type;
    if(field==='category'){
     input.setAttribute('list','theater-categories');
     input.onchange=()=>{p.category=M.categoryName(input.value);input.value=p.category;p.categoryColor=M.categoryColor(p.category,draft.items.filter(q=>q!==p));dirty=true;expandedItemId=p.id;paintEditor();};
    }
    if(field==='cents')input.inputMode='decimal';
    input.oninput=()=>{dirty=true;if(field==='cents'){p.centsRaw=input.value;updateSummary();}else if(field==='name'){article=input.value;syncName();}else p[field]=input.value;if(field==='category')controls();};
    l.append(input);fields.append(l);
   }
   const l=node('label'),check=node('input'),availability=node('span');l.className='theater-edit-availability';check.type='checkbox';check.checked=p.active;
   const updateAvailability=()=>{row.dataset.available=String(p.active);availability.textContent=p.active?'Verfügbar':'Ausverkauft';check.setAttribute('aria-label',p.name+': verfügbar');};
   check.onchange=()=>{dirty=true;p.active=check.checked;updateAvailability();message('');};l.append(check,availability);
   const actions=node('div');actions.className='theater-item-actions';
   for(const [direction,label] of [[-1,'↑ Nach oben'],[1,'↓ Nach unten']]){
    const b=button(label,()=>moveItem(p.id,direction));b.dataset.moveItem=p.id;b.dataset.direction=String(direction);b.setAttribute('aria-label',p.name+' innerhalb der Rubrik '+(direction<0?'nach oben':'nach unten'));actions.append(b);
   }
   const remove=button('Entfernen',()=>{if(!confirm('„'+p.name+'“ aus der Preisliste entfernen? Bereits gesendete Bestellungen bleiben erhalten.'))return;draft.items=draft.items.filter(q=>q!==p);if(expandedItemId===p.id)expandedItemId=null;dirty=true;paintEditor();});remove.className='theater-edit-remove';actions.append(remove);
   details.append(fields);
   if(!presentation.food){
    const serving=node('div');serving.className='theater-edit-serving';const vesselLabel=node('label','Gefäß'),vessel=node('select');
    for(const value of ['', 'Glas','Flasche','Tasse']){const option=node('option',value||'Bitte wählen');option.value=value;vessel.append(option);}
    vessel.value=container;vessel.onchange=()=>{container=vessel.value;syncName();};vesselLabel.append(vessel);
    const sizeLabel=node('label','Gebindegröße'),sizeInput=node('input');sizeInput.type='text';sizeInput.placeholder='z. B. 0,5 l';sizeInput.maxLength=30;sizeInput.value=size;sizeInput.oninput=()=>{size=sizeInput.value;syncName();};sizeLabel.append(sizeInput);serving.append(vesselLabel,sizeLabel);details.append(serving);
   }
   details.append(actions);row.append(toggle,details,l);updateSummary();updateAvailability();groups.get(M.categoryName(p.category)).append(row);
  }
  syncEditorExpansion();filterEditor();controls();
 }
 function preview(){
  if(busy||!draft)return;const root=$('preview-items');root.replaceChildren();
  try{
   const catalog=M.catalog({title:$('title').value,open:false,items:draft.items.map(p=>({...p,cents:p.centsRaw===undefined?p.cents:M.price(p.centsRaw)}))});
   root.append(node('h2',catalog.title));
   for(const category of [...new Set(catalog.items.map(p=>p.category))]){
    const section=node('section'),grid=node('div');section.className='theater-product-group';section.style.setProperty('--category-color',M.categoryColor(category,catalog.items));grid.className='theater-product-grid';section.append(node('h3',category),grid);
    for(const group of M.servingGroups(catalog.items.filter(p=>p.category===category))){
     if(group.label){const subheading=node('h4',group.label);subheading.className='theater-serving-heading';grid.append(subheading);}
     for(const {item:p,presentation} of group.entries){
     const card=node('div'),content=node('div');card.className='theater-product';card.dataset.available=String(p.active);content.className='theater-product-add';content.append(node('strong',presentation.article));if(!presentation.food){const serving=node('span',[presentation.container||'Gefäß offen',presentation.size||'Größe offen'].join(' · '));serving.className='theater-product-serving';content.append(serving);}content.append(node('span',p.active?M.money(p.cents):'Ausverkauft'));card.append(content);grid.append(card);
     }
    }root.append(section);
   }
   if(!catalog.items.some(p=>p.active))root.append(node('p','Keine verfügbaren Artikel.'));
   $('preview').showModal();
  }catch(e){message(e.message);}
 }
 async function save(){await run(async generation=>{const catalog=M.catalog({title:$('title').value,open:$('open').checked,items:draft.items.map(p=>({...p,categoryColor:M.categoryColor(p.category,draft.items),cents:p.centsRaw===undefined?p.cents:M.price(p.centsRaw)}))});if(catalog.items.some(p=>p.category==='Noch zuordnen'))throw Error('Bitte allen importierten Artikeln eine Rubrik geben.');const r=await api('save',{eventId:draft.id,expectedVersion:draft.version,catalog});if(generation!==epoch)return;current=r.event;events=events.filter(e=>e.id!==current.id);events.unshift(current);paintSelect();dirty=false;expandedItemId=null;edit();message(catalog.items.every(p=>r.event.items.find(q=>q.id===p.id)?.categoryColor===p.categoryColor)?'✓ Veranstaltung, Preisliste und Rubrikfarben gespeichert.':'Preisliste gespeichert. Rubrikfarben benötigen noch das aktuelle Cloudflare-Update; danach Farben erneut speichern.');});}
 async function resetEvent(){
  if(!current||dirty||busy||loading){message('Bitte zuerst alle Änderungen speichern und den aktuellen Datenstand laden.');return;}
  const name=current.title,amount=orders.length;
  if(!confirm('Alle '+amount+' Bestellungen und Kassenstände der Veranstaltung „'+name+'“ endgültig löschen? Die Preisliste bleibt erhalten; die Veranstaltung wird geschlossen. Vorher gegebenenfalls CSV exportieren.'))return;
  await run(async generation=>{
   const result=await api('reset',{eventId:current.id,expectedVersion:current.version,confirmation:'ZURÜCKSETZEN'});
   if(generation!==epoch)return;
   current=result.event;events=events.map(e=>e.id===current.id?current:e);orders=[];observedEventId=current.id;knownOrderIds=new Set();selectedMember=null;paintSelect();paintCash();paintStats();dirty=false;edit();
   message('✓ Theater-Bestellungen zurückgesetzt. Veranstaltung geschlossen; Preisliste erhalten.');
  });
 }
 async function importCatalog(e){
  const file=e.target.files[0];if(!file||busy)return;
  try{await run(async generation=>{
   const target=draft;
   const items=await g.TheaterImport.read(file);
   if(generation!==epoch||draft!==target)return;
   if(draft.items.length&&!confirm('Die aktuelle Artikelliste in der Vorschau ersetzen?'))return;
   draft.items=items;dirty=true;expandedItemId=null;if($('item-search'))$('item-search').value='';if($('price-section'))$('price-section').open=true;paintEditor();
   const unassigned=items.filter(p=>p.category==='Noch zuordnen').length;message(items.length+' Artikel eingelesen'+(unassigned?' · '+unassigned+' noch zuordnen':'')+'.');
  });}finally{$('import').value='';}
 }
 function beforeView(id){
  if(id==='theaterView')return true;
  if(busy){message('Vorgang läuft. Bitte kurz warten.');return false;}
  if(dirty&&!confirm('Ungespeicherte Theater-Änderungen verwerfen?'))return false;
  dirty=false;return true;
 }
 function route(next=mode){return {cash:'theaterCashView',stats:'theaterStatsView',manage:'theaterManageView'}[next];}
 function openTab(next){const target=route(next);return target?g.showView?.(target)===true:false;}
 function setMode(next){
  if(!route(next))return false;
  if(busy){message('Vorgang läuft. Bitte kurz warten.');return false;}
  if(mode==='manage'&&dirty&&next!=='manage'&&!confirm('Ungespeicherte Änderungen verwerfen?'))return false;
  if(next!=='cash')selectedMember=null;
  else{cashStale=true;const el=$('cash-connection');el.dataset.state='checking';el.textContent='Verbindung wird geprüft …';controls();}
  mode=next;
  document.getElementById('theaterView').dataset.theaterMode=mode;
  if($('workspace-title'))$('workspace-title').textContent=mode==='manage'?'Verwaltung':mode==='stats'?'Auswertung':'Kasseneingabe';
  for(const name of ['cash','stats','manage'])$(name).hidden=name!==mode;
  if(mode==='manage'){clearTimeout(timer);if(!dirty)edit();}else dirty=false;
  document.getElementById('theaterView').classList.toggle('theater-cash-fullscreen',mode==='cash');
  return true;
 }
 function lock(){expandedItemId=null;lastLiveAt=0;cashStale=true;$('preview')?.close();$('preview-items')?.replaceChildren();if($('cash-search'))$('cash-search').value='';cashCards.clear();cashOrder=[];cashEventId=null;detailSignature='';epoch++;clearTimeout(timer);connection=null;events=[];current=null;orders=[];draft=null;dirty=false;busy=false;loading=false;selectedMember=null;observedEventId=null;knownOrderIds=null;soundEnabled=false;mode='manage';for(const name of ['cash','stats','manage'])$(name).hidden=name!=='manage';document.getElementById('theaterView').classList.remove('theater-cash-fullscreen');soundContext?.suspend?.().catch(()=>{});soundControls();$('cards')?.replaceChildren();$('editor')?.replaceChildren();$('category-colors')?.replaceChildren();$('stats-content')?.replaceChildren();if($('title'))$('title').value='';$('event')?.replaceChildren();controls();}
 function init(){if($('preview-open'))$('preview-open').onclick=preview;if($('preview-close'))$('preview-close').onclick=()=>$('preview').close();if($('cash-search'))$('cash-search').oninput=paintCash;g.addEventListener('offline',()=>liveState(false));g.addEventListener('online',()=>{if(!document.getElementById('theaterView').hidden)load(false);});if($('item-search'))$('item-search').oninput=filterEditor;if($('item-search-clear'))$('item-search-clear').onclick=()=>{$('item-search').value='';filterEditor();$('item-search').focus();};$('sound').onclick=toggleSound;if($('cash-sound'))$('cash-sound').onclick=toggleSound;$('cash-close').onclick=()=>g.showView('theaterMenuView');soundControls();$('refresh').onclick=()=>load(true);$('event').onchange=()=>{if(dirty&&!confirm('Ungespeicherte Änderungen verwerfen?')){$('event').value=current.id;return;}dirty=false;selectedMember=null;orders=[];cashStale=true;current=events.find(e=>e.id===$('event').value);paintCash();controls();load(false);};$('save').onclick=save;$('reset').onclick=resetEvent;$('cash-back').onclick=()=>{selectedMember=null;paintCash();};$('new').onclick=()=>{if(dirty&&!confirm('Ungespeicherte Änderungen verwerfen?'))return;edit(true);$('name-section').open=true;$('title').focus();};$('add').onclick=()=>addItem(draft?.items[0]?.category||'Getränke');if($('import-open'))$('import-open').onclick=()=>$('import').click();$('title').oninput=$('open').onchange=()=>{dirty=true;updateUnsaved();};
  $('manage')?.addEventListener('input',updateUnsaved);$('manage')?.addEventListener('change',updateUnsaved);$('import').onchange=importCatalog;$('export').onclick=exportCSV;document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(timer);else if(!document.getElementById('theaterView').hidden)load(false);});new MutationObserver(()=>{if(document.getElementById('theaterView').hidden){clearTimeout(timer);document.getElementById('theaterView').classList.remove('theater-cash-fullscreen');}}).observe(document.getElementById('theaterView'),{attributes:true,attributeFilter:['hidden']});}
 g.TheaterAdmin={load,lock,openTab,route,setMode,beforeView,hasUnsaved:()=>dirty||busy};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})(globalThis);
