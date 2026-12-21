const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('js/features/portal/portal-member.js','utf8');
function widgetFixture(){
 const messages=[],c=vm.createContext({webkit:{messageHandlers:{h2oWidget:{postMessage:value=>messages.push(value)}}}});
 c.g=c;
 vm.runInContext(fs.readFileSync('js/features/portal/calendar-presentation.js','utf8'),c);
 vm.runInContext(source.slice(source.indexOf(' function eventTopic('),source.indexOf(' async function api(')),c);
 vm.runInContext(source.slice(source.indexOf(' function syncNativeWidget('),source.indexOf(' function paint(')),c);
 return {c,messages};
}
test('Apple und Android erhalten das konkrete Terminthema statt einer allgemeinen Probenüberschrift',()=>{
 const {c,messages}=widgetFixture();
 for(const [title,sessionType,expected] of [
  ['Probe · Löschangriff','Probe','Löschangriff'],
  ['Allgemeine Probe: Technische Hilfeleistung','Probe','Technische Hilfeleistung'],
  ['Sonderprobe – Atemschutz','Sonderprobe','Atemschutz'],
  ['Kameradschaftsabend','Veranstaltung','Kameradschaftsabend'],
  ['Probe mit Emmendingen','Probe','Probe mit Emmendingen'],
  ['Probe Löschangriff','Probe','Probe Löschangriff'],
  ['Probe','Probe','Probe'],['','Probe','Probe']
 ]){
  const event={title,sessionType,start:Date.now()+60000,end:Date.now()+120000,status:'yes'};
  c.syncNativeWidget({events:[event]});
  assert.equal(messages.at(-1).event.title,expected);
  assert.equal(event.title,title,'Kalendertitel bleibt unverändert');
  assert.equal(messages.at(-1).event.status,'yes');
 }
 c.syncNativeWidget({events:[]});assert.equal(messages.at(-1).action,'empty');
 c.syncNativeWidget(null);assert.equal(messages.at(-1).action,'clear');
});
test('Widget behält gültige Termine, wenn andere Kalendereinträge nicht ins native Format passen',()=>{
 const {c,messages}=widgetFixture(),now=Date.now();
 const make=(offset,extra)=>({start:now+offset,end:now+offset+60000,status:'yes',...extra});
 const valid=make(60000,{id:'a'.repeat(43),title:'Training',location:'Studio\nEmmendingen\u200e',clothing:'Sport\tKleidung'});
 const long=make(120000,{title:'Mehrwöchige Information',end:now+20*86400000,allDay:true});
 const next=make(240000,{id:'b'.repeat(43),title:'Nächster Termin',location:'GH Wasser'});
 const grant={token:'synthetic',expiresAt:now+60000};
 c.syncNativeWidget({events:[valid,long,next],widgetReply:grant});
 const message=messages.at(-1);
 assert.equal(message.action,'update');
 assert.deepEqual(Array.from(message.events,e=>e.title),['Training','Nächster Termin']);
 assert.equal(message.event.location,'Studio Emmendingen');
 assert.equal(message.event.clothing,'Sport Kleidung');
 assert.equal(message.event.status,'yes');
 assert.equal(message.reply,grant);
 assert.equal(valid.location,'Studio\nEmmendingen\u200e','Kalenderdaten bleiben unverändert');
});
test('Widget übernimmt Termine ohne Dauer vor dem Jahreswechsel, ohne Kalenderdaten zu ändern',()=>{
 const {c,messages}=widgetFixture();
 const now=Date.parse('2026-12-22T09:00:00+01:00');
 c.Date=class extends Date{static now(){return now;}};
 const start=Date.parse('2026-12-31T14:00:00+01:00');
 const point=Object.freeze({id:'a'.repeat(43),title:'Brezelwürfeln',start,end:start,allDay:false,status:'yes',version:2,canReply:true});
 const next={id:'b'.repeat(43),title:'Aufbau Theater',start:Date.parse('2027-01-05T18:00:00+01:00'),end:Date.parse('2027-01-05T20:00:00+01:00')};
 const grant={token:'synthetic',expiresAt:now+60000};
 c.syncNativeWidget({events:[next,point],widgetReply:grant});
 const message=messages.at(-1),first=message.event;
 assert.deepEqual(Array.from(message.events,e=>e.title),['Brezelwürfeln','Aufbau Theater']);
 assert.equal(first.start,start);
 assert.equal(first.end,start+1,'installed widgets require a strictly positive interval');
 assert.equal(first.id,point.id);
 assert.equal(first.status,'yes');
 assert.equal(first.version,2);
 assert.equal(first.canReply,true);
 assert.equal(message.reply,grant);
 assert.equal(point.end,start,'calendar end is not rewritten');
 for(const bad of [{...point,end:start-1},{...point,allDay:true},{...point,start:now-60000,end:now-60000}]){
  c.syncNativeWidget({events:[bad,next]});
  assert.equal(messages.at(-1).event.id,next.id,'invalid or expired intervals remain excluded');
 }
});
function fixture(status,{replaceAccess=false,network=false,background=false,otherIdentity=false}={}){
 const messages=[],access={origin:'https://synthetic.invalid',capability:'synthetic',alias:'synthetic',revision:'synthetic'};
 const c=vm.createContext({access,AbortSignal,H2OIdentity:{session:()=>({...access,...(otherIdentity?{alias:'other-identity'}:{})})},syncNativeWidget:value=>messages.push(value),fetch:async()=>{if(replaceAccess)c.access={...access};if(background)c.access=null;if(network)throw new TypeError('Load failed');return {ok:false,status,json:async()=>({error:'Synthetic failure'})};}});
 vm.runInContext(source.slice(source.indexOf(' async function api('),source.indexOf(' function controls(')),c);
 return {c,messages};
}
for(const status of [401,403])test('Widgetdaten bei erkanntem Zugriffsverlust löschen: '+status,async()=>{
 const f=fixture(status);await assert.rejects(f.c.api('reply'),e=>e.status===status);assert.deepEqual(f.messages,[null]);
});
for(const status of [409,503])test('Konflikt oder Dienstausfall löscht keinen bestätigten Widgetstand: '+status,async()=>{
 const f=fixture(status);await assert.rejects(f.c.api('reply'));assert.deepEqual(f.messages,[]);
});
test('Eine alte fehlgeschlagene Anfrage löscht keine neue Mitgliedersitzung',async()=>{
 const f=fixture(401,{replaceAccess:true});await assert.rejects(f.c.api('list'));assert.deepEqual(f.messages,[]);
});
test('Ein Netzfehler bewahrt den zeitlich begrenzten Widgetstand',async()=>{
 const f=fixture(0,{network:true});await assert.rejects(f.c.api('list'));assert.deepEqual(f.messages,[]);
});

for(const status of [401,403])test('Zugriffsverlust nach Home-Wechsel löscht den Stand derselben Identität: '+status,async()=>{
 const f=fixture(status,{background:true});await assert.rejects(f.c.api('list'));assert.deepEqual(f.messages,[null]);
});
test('Verspäteter Zugriffsverlust überschreibt keine andere Identität im Hintergrund',async()=>{
 const f=fixture(401,{background:true,otherIdentity:true});await assert.rejects(f.c.api('list'));assert.deepEqual(f.messages,[]);
});
