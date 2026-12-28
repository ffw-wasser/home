const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function fixture(events=[],handler=null){
 const nodes=new Map();class Node{constructor(){this.children=[];this.dataset={};this.hidden=false;this.value='';this.attrs={};this.style={setProperty(){}};}replaceChildren(...n){this.children=n;}append(...n){this.children.push(...n);}insertBefore(n,b){this.children.splice(this.children.indexOf(b),0,n);}setAttribute(k,v){this.attrs[k]=v;}removeAttribute(k){delete this.attrs[k];}scrollIntoView(){this.scrolled=true;}}
 const get=id=>{if(!nodes.has(id))nodes.set(id,new Node());return nodes.get(id);};
 const timers=new Map();let timerId=0;const c=vm.createContext({setTimeout:fn=>{timers.set(++timerId,fn);return timerId;},clearTimeout:id=>timers.delete(id),document:{readyState:'complete',getElementById:get,createElement:()=>new Node(),createElementNS:()=>new Node()},addEventListener(){},sessionStorage:{setItem(){},getItem(){return null;}},H2OPortal:{api:async(path,data)=>handler?handler(path,data):({events})},crypto:require('node:crypto').webcrypto,Intl,confirm:()=>true});
 vm.runInContext(fs.readFileSync('js/features/theater/theater-model.js','utf8'),c);
 vm.runInContext(fs.readFileSync('js/features/theater/theater-phone.js','utf8'),c);
 return {get,load:()=>get('theater-phone-refresh').onclick(),tick:async()=>{const callbacks=[...timers.values()];timers.clear();for(const fn of callbacks)await fn();}};
}
test('Leere Theaterliste bleibt auch beim wiederholten Laden ein gültiger Leerzustand',async()=>{
 const f=fixture();for(let n=0;n<2;n++){await f.load();assert.match(f.get('theater-phone-status').textContent,/keine Theater-Veranstaltung geöffnet/);assert.equal(f.get('theater-phone-confirm').disabled,true);}
});
const catalog={id:'test-event',version:1,title:'Testveranstaltung',items:[{id:'test-item',name:'Testartikel',category:'Getränke',cents:150,active:true},{id:'food',name:'Testessen',category:'Essen',cents:500,active:true}]};
const card=f=>f.get('theater-phone-items').children[0].children[1].children.find(n=>n.className==='theater-product');
test('Kachel addiert, Minus stoppt bei null, Suche erhält die Menge',async()=>{
 const f=fixture([catalog]);await f.load();let row=card(f);assert.equal(row.children[1].disabled,true);row.children[1].onclick();assert.equal(row.dataset.state,'empty');
 row.children[0].onclick();row.children[0].onclick();assert.equal(row.children[0].children[3].textContent,'2 ×');
 f.get('theater-phone-search').value='essen';f.get('theater-phone-search').oninput();assert.equal(f.get('theater-phone-total').textContent,'2 Artikel · 3,00 €');
 f.get('theater-phone-search').value='';f.get('theater-phone-search').oninput();row=card(f);row.children[1].onclick();row.children[1].onclick();row.children[1].onclick();assert.equal(f.get('theater-phone-total').textContent,'Gesamt: 0,00 €');
});
test('Storno erfordert eigenen Modus und lässt sich bis null zurücknehmen',async()=>{
 const f=fixture([catalog]);await f.load();f.get('theater-phone-mode').onclick();let row=card(f);row.children[0].onclick();assert.equal(row.dataset.state,'cancellation');assert.equal(f.get('theater-phone-total').textContent,'Storno · 1 Artikel · -1,50 €');
 f.get('theater-phone-mode').onclick();assert.equal(f.get('theater-phone-mode').attrs['aria-pressed'],'true');assert.match(f.get('theater-phone-status').textContent,/zuerst die aktuelle Auswahl/);
 row.children[1].onclick();f.get('theater-phone-mode').onclick();assert.equal(f.get('theater-phone-mode').attrs['aria-pressed'],'false');
});
test('Unklare Übertragung sperrt Kacheln und wiederholt dieselbe Bestellkennung',async()=>{
 const requests=[];const f=fixture([catalog],async(path,data)=>{if(path==='theater/events')return {events:[catalog]};requests.push(data);if(requests.length===1)throw Error('Verbindung unterbrochen');return {ok:true,id:data.requestId};});
 await f.load();card(f).children[0].onclick();await f.get('theater-phone-confirm').onclick();assert.equal(card(f).children[0].disabled,true);assert.equal(f.get('theater-phone-mode').disabled,true);
 await f.get('theater-phone-confirm').onclick();assert.equal(requests.length,2);assert.equal(requests[0].requestId,requests[1].requestId);assert.equal(f.get('theater-phone-total').textContent,'Gesamt: 0,00 €');
});
test('Kassenmeldungen erreichen auch den Vollbildstatus',()=>{
 const source=fs.readFileSync('js/features/theater/theater-admin.js','utf8'),nodes={status:{},'manage-status':{},'cash-status':{}};
 const message=vm.runInNewContext(source.slice(source.indexOf(' function message('),source.indexOf(' function guard('))+';message',{$:id=>nodes[id],updateUnsaved(){}});
 message('Verbindung unterbrochen.');for(const node of Object.values(nodes))assert.equal(node.textContent,'Verbindung unterbrochen.');
});

test('Leere Karten zeigen weder Menge noch Minus; Leeren entfernt nur die ungesendete Auswahl',async()=>{
 const f=fixture([catalog]);await f.load();let row=card(f);
 assert.equal(row.children[1].hidden,true);assert.equal(row.children[0].children[3].hidden,true);assert.equal(f.get('theater-phone-discard').hidden,true);
 row.children[0].onclick();row.children[0].onclick();assert.equal(row.children[1].hidden,false);assert.equal(row.children[0].children[3].hidden,false);assert.equal(f.get('theater-phone-total').textContent,'2 Artikel · 3,00 €');
 f.get('theater-phone-discard').onclick();row=card(f);assert.equal(row.dataset.state,'empty');assert.equal(f.get('theater-phone-confirm').disabled,true);assert.equal(f.get('theater-phone-discard').hidden,true);
});
test('Unbestätigte Bestellung kann auch durch direkten Aufruf nicht geleert werden',async()=>{
 const f=fixture([catalog],async(path)=>{if(path==='theater/events')return {events:[catalog]};throw Error('Offline');});await f.load();card(f).children[0].onclick();await f.get('theater-phone-confirm').onclick();
 assert.equal(f.get('theater-phone-discard').hidden,true);f.get('theater-phone-discard').onclick();assert.equal(f.get('theater-phone-total').textContent,'1 Artikel · 1,50 €');assert.equal(f.get('theater-phone-confirm').textContent,'Übertragung erneut prüfen');
});

test('Getränkekarte trennt Artikel, Gefäß und Größe; Essen hat keine Gebindezeile',async()=>{const f=fixture([{...catalog,items:[{...catalog.items[0],name:'Testwasser · Flasche · 0,5 l'},catalog.items[1]]}]);await f.load();const drink=card(f).children[0];assert.equal(drink.children[0].children[0].textContent,'Testwasser');assert.equal(drink.children[1].dataset.vessel,'flasche');assert.deepEqual(drink.children[1].children.map(el=>el.textContent),['Flasche','0,5 l']);const food=f.get('theater-phone-items').children[1].children[1].children[0].children[0];assert.equal(food.children.length,3);});

test('Mobile Bestellübersicht korrigiert die Mengen vor dem Absenden',async()=>{
 const f=fixture([catalog]);await f.load();
 assert.equal(f.get('theater-phone-selection').hidden,true);
 card(f).children[0].onclick();card(f).children[0].onclick();
 assert.equal(f.get('theater-phone-selection').hidden,true);
 f.get('theater-phone-cart').onclick();
 assert.equal(f.get('theater-phone-selection').hidden,false);
 assert.equal(f.get('theater-phone-cart').attrs['aria-expanded'],'true');
 let row=f.get('theater-phone-selection-items').children[0];
 assert.equal(row.children[1].children[1].textContent,'2 ×');
 row.children[1].children[0].onclick();
 assert.equal(f.get('theater-phone-total').textContent,'1 Artikel · 1,50 €');
 row=f.get('theater-phone-selection-items').children[0];
 row.children[1].children[2].onclick();
 assert.equal(f.get('theater-phone-total').textContent,'2 Artikel · 3,00 €');
 row=f.get('theater-phone-selection-items').children[0];
 row.children[1].children[0].onclick();
 f.get('theater-phone-selection-items').children[0].children[1].children[0].onclick();
 assert.equal(f.get('theater-phone-selection-items').hidden,true);
 assert.equal(f.get('theater-phone-undo').hidden,false);
 assert.equal(f.get('theater-phone-confirm').disabled,true);
});


test('Schnellzugriff und Rücknahme wirken nur auf die ungesendete Auswahl',async()=>{
 const f=fixture([catalog]);await f.load();
 f.get('theater-phone-quick').children[2].children[0].onclick();
 assert.equal(f.get('theater-phone-total').textContent,'1 Artikel · 1,50 €');
 f.get('theater-phone-undo').onclick();assert.equal(f.get('theater-phone-total').textContent,'Gesamt: 0,00 €');
 assert.equal(f.get('theater-phone-undo').hidden,true);
});
test('Quittung zeigt bestätigte Originalpreise; nächste Auswahl beginnt oben und behält feste Schnellzugriffplätze',async()=>{
 const f=fixture([catalog],async(path,data)=>path==='theater/events'?{events:[catalog]}:{ok:true,id:data.requestId});await f.load();
 f.get('theater-phone-quick').children[2].children[1].onclick();await f.get('theater-phone-confirm').onclick();
 assert.match(f.get('theater-phone-last-summary').textContent,/Zuletzt gesendet.*5,00/);
 assert.equal(f.get('theater-phone-last').open,false);
 assert.equal(f.get('theater-phone-last-lines').children[0].textContent,'1 × Testessen');
 assert.match(f.get('theater-phone-status').textContent,/gespeichert · für die Kasse bereit/);
 assert.equal(f.get('theater-phone-section').scrolled,true);
 assert.match(f.get('theater-phone-quick').children[2].children[0].textContent,/Testartikel/);
 card(f).children[0].onclick();assert.equal(f.get('theater-phone-status').textContent,'','confirmation must not refer to a new unsent order');f.get('theater-phone-undo').onclick();
 assert.equal(f.get('theater-phone-undo').hidden,true);f.get('theater-phone-undo').onclick();assert.equal(f.get('theater-phone-total').textContent,'Gesamt: 0,00 €');
});
test('Unbestätigte Übertragung sperrt auch Rücknahme und Schnellzugriff',async()=>{
 const f=fixture([catalog],async(path)=>{if(path==='theater/events')return {events:[catalog]};throw Error('Offline');});await f.load();card(f).children[0].onclick();await f.get('theater-phone-confirm').onclick();
 assert.equal(f.get('theater-phone-undo').disabled,true);f.get('theater-phone-undo').onclick();assert.equal(f.get('theater-phone-total').textContent,'1 Artikel · 1,50 €');
 assert.equal(f.get('theater-phone-quick').children[2].children[0].disabled,true);
});
test('Automatischer Preislistenabgleich entfernt Ausverkauftes, bewahrt andere Mengen und warnt',async()=>{
 let latest=catalog;const f=fixture([],async()=>({events:[latest]}));await f.load();card(f).children[0].onclick();f.get('theater-phone-quick').children[2].children[1].onclick();
 latest={...catalog,version:2,items:catalog.items.map((p,i)=>({...p,active:i!==0}))};await f.tick();
 assert.equal(f.get('theater-phone-total').textContent,'1 Artikel · 5,00 €');assert.match(f.get('theater-phone-status').textContent,/Preisliste geändert/);
 assert.equal(f.get('theater-phone-undo').hidden,true);assert.equal(f.get('theater-phone-quick').children[2].children.length,2);
 assert.equal(f.get('theater-phone-quick').children[2].children[0].disabled,true);
 assert.match(f.get('theater-phone-quick').children[2].children[0].textContent,/Ausverkauft/);
 assert.equal(card(f).children[0].disabled,true);
 assert.match(f.get('theater-phone-catalog-message').textContent,/1 × Testartikel/);
 assert.equal(f.get('theater-phone-confirm').disabled,true);
 f.get('theater-phone-catalog-ack').onclick();
 assert.equal(f.get('theater-phone-confirm').disabled,false);
});
test('Später Preislistenabruf überschreibt keine bestätigte Bestellung',async()=>{
 let calls=0,finish;const f=fixture([],async(path,data)=>{if(path==='theater/order')return {ok:true,id:data.requestId};if(++calls===1)return {events:[catalog]};return new Promise(resolve=>finish=resolve);});await f.load();
 const refresh=f.tick();card(f).children[0].onclick();await f.get('theater-phone-confirm').onclick();finish({events:[]});await refresh;
 assert.match(f.get('theater-phone-last-lines').children[0].textContent,/Testartikel/);assert.equal(f.get('theater-phone-quick').hidden,false);
});

test('Preisänderung blockiert Senden bis die geänderte Auswahl ausdrücklich geprüft ist',async()=>{
 let latest=catalog,submitted=0;const f=fixture([],async(path,data)=>path==='theater/events'?{events:[latest]}:(submitted++,{ok:true,id:data.requestId}));
 await f.load();card(f).children[0].onclick();
 latest={...catalog,version:2,items:[{...catalog.items[0],cents:200},catalog.items[1]]};await f.tick();
 assert.equal(f.get('theater-phone-total').textContent,'1 Artikel · 2,00 €');
 assert.match(f.get('theater-phone-catalog-message').textContent,/Preis\/Artikel geändert: Testartikel/);
 assert.equal(f.get('theater-phone-confirm').disabled,true);await f.get('theater-phone-confirm').onclick();assert.equal(submitted,0);
 f.get('theater-phone-catalog-ack').onclick();await f.get('theater-phone-confirm').onclick();assert.equal(submitted,1);
});
test('Unklare Übertragung bleibt mit derselben Kennung gesperrt und deutlich markiert',async()=>{
 const f=fixture([catalog],async(path)=>{if(path==='theater/events')return {events:[catalog]};throw Error('Offline');});
 await f.load();card(f).children[0].onclick();await f.get('theater-phone-confirm').onclick();
 assert.match(f.get('theater-phone-status').textContent,/Noch nicht bestätigt/);
 assert.equal(f.get('theater-phone-status').dataset.state,'warning');
});

test('Getränkebereiche trennen Gefäße, behalten Preise, Artikel und feste Reihenfolge bei',async()=>{
 const items=[
  {id:'bottle',name:'Wasser · Flasche · 0,5 l',category:'Getränke',cents:250,active:false},
  {id:'coffee',name:'Kaffee · Tasse',category:'Getränke',cents:200,active:true},
  {id:'glass',name:'Wasser · Glas · 0,2 l',category:'Getränke',cents:150,active:true},
  {id:'other',name:'Saft',category:'Getränke',cents:100,active:true},
  catalog.items[1]
 ];
 const f=fixture([{...catalog,items}]);await f.load();
 const grid=()=>f.get('theater-phone-items').children[0].children[1].children;
 const labels=()=>grid().map(n=>n.className==='theater-serving-heading'?n.textContent:n.dataset.item);
 assert.deepEqual(labels(),['Glas & Tasse','coffee','glass','Flaschen','bottle','Weitere Artikel','other']);
 assert.equal(grid().find(n=>n.dataset.item==='bottle').children[0].disabled,true);
 grid().find(n=>n.dataset.item==='glass').children[0].onclick();
 assert.equal(f.get('theater-phone-total').textContent,'1 Artikel · 1,50 €');
 f.get('theater-phone-search').value='Flasche';f.get('theater-phone-search').oninput();
 assert.deepEqual(labels(),['Flaschen','bottle']);
 f.get('theater-phone-search').value='';f.get('theater-phone-search').oninput();
 assert.deepEqual(labels(),['Glas & Tasse','coffee','glass','Flaschen','bottle','Weitere Artikel','other']);
 assert.equal(grid().find(n=>n.dataset.item==='glass').dataset.state,'selected');
 assert.equal(f.get('theater-phone-items').children[1].children[1].children.length,1);
});
