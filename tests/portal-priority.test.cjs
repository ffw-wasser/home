const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('js/features/portal/portal-member.js','utf8');
class Node{
 constructor(tag='div',text=''){this.tagName=tag;this.textContent=text;this.children=[];this.dataset={};this.open=false;this.hidden=false;}
 get childElementCount(){return this.children.length;}
 append(...nodes){for(const node of nodes)node.parentElement=this;this.children.push(...nodes);}replaceChildren(...nodes){this.children=nodes;}
 setAttribute(name,value){(this.attributes??={})[name]=value;}
 hasAttribute(name){return Object.hasOwn(this.attributes||{},name);}
 toggleAttribute(name,on){if(on)this.setAttribute(name,'');else if(this.attributes)delete this.attributes[name];}focus(){this.focused=true;}scrollIntoView(){this.scrolled=true;}
 querySelectorAll(tag){return this.children.flatMap(n=>[...((n.tagName===tag||tag.startsWith('.')&&n.className?.split(' ').includes(tag.slice(1).replace('[open]',''))&&(!tag.endsWith('[open]')||n.hasAttribute('open')))?[n]:[]),...n.querySelectorAll(tag)]);}
 querySelector(tag){return this.querySelectorAll(tag)[0];}
}
function fixture(search=''){
 const nodes=new Map(),events=new Node(),find=id=>[events,...events.querySelectorAll('details'),...events.querySelectorAll('article')].find(n=>n.id===id)||nodes.get(id);
 for(const id of ['portal-events','portal-birthday','portal-priority','portal-priority-text'])nodes.set(id,id==='portal-events'?events:new Node());
 const c=vm.createContext({latestResult:null,Date,Intl,URL,URLSearchParams,location:{search,href:'https://ffw-wasser.github.io/home/deckel.html'+search+'#example'},history:{state:{portalPage:'portal-section'},replaceState(state,_,url){this.state=state;this.url=url;}},deepLinkDone:false,busy:false,pending:null,$:id=>find('portal-'+id),node:(tag,text)=>new Node(tag,text),document:{getElementById:find}});
 vm.runInContext(source.slice(source.indexOf(' const evidenceDate'),source.indexOf(' async function refreshEvidence')),c);
 vm.runInContext(source.slice(source.indexOf(' const date='),source.indexOf(' async function api')),c);
 vm.runInContext(source.slice(source.indexOf(' function responseBadge('),source.indexOf(' async function reply')),c);
 return {c,nodes,events};
}
const event=(id,start,status='open')=>({id,title:'Testtermin '+id,start,end:start+60000,status,sessionType:'Sonderprobe'});
test('Alle Termine bleiben unabhängig von der Antwort chronologisch; abgelaufene entfallen',()=>{
 const {c}=fixture(),now=Date.now(),list=[event('yes',now+30000,'yes'),event('later',now+50000),event('next',now+10000,'excused'),event('open',now+40000),event('old',now-90000)];
 const sections=c.eventSections(list,now);assert.equal(sections[0].id,'next');assert.deepEqual(Array.from(sections,e=>e.id),['next','yes','open','later']);assert.equal(list[0].id,'yes');
});
test('Zusage, Entschuldigung und erneutes Antippen verschieben oder verstecken keine Karte',()=>{
 const f=fixture(),now=Date.now(),result={events:[event('next',now+10000),event('reply',now+20000),event('later',now+30000)]};
 for(const answer of ['open','yes','excused','maybe','open']){result.events[1].status=answer;f.c.paint(result);const cards=f.events.querySelectorAll('article');assert.deepEqual(cards.map(c=>c.id),['portal-event-next','portal-event-reply','portal-event-later']);assert.equal(cards[1].dataset.status,answer);assert.equal(f.events.querySelectorAll('.portal-agenda-entry').length,3);assert.equal(cards[1].parentElement.hasAttribute('open'),false);assert.equal(cards[1].querySelectorAll('button').filter(b=>b.dataset.reply).length,3);}
});
test('Erneutes Tippen nimmt nur die ausgewählte Antwort zurück und bietet keine eigene Zurücknehmen-Taste',()=>{
 const f=fixture(),e=event('reply',Date.now()+60000,'yes'),writes=[];f.c.reply=(ev,value)=>writes.push([ev.id,value]);
 const result={uncertainReplies:true,events:[e]};f.c.paint(result);
 let buttons=f.events.querySelector('article').querySelectorAll('button').filter(b=>b.dataset.reply);
 assert.deepEqual(buttons.map(b=>b.dataset.reply),['yes','excused','maybe']);
 buttons.find(b=>b.dataset.reply==='yes').onclick();
 buttons.find(b=>b.dataset.reply==='excused').onclick();
 e.status='maybe';f.c.paint(result);buttons=f.events.querySelector('article').querySelectorAll('button').filter(b=>b.dataset.reply);
 buttons.find(b=>b.dataset.reply==='maybe').onclick();
 assert.deepEqual(writes,[['reply','open'],['reply','excused'],['reply','open']]);
});
test('Zugeklappte Terminkarte wechselt die Rückmeldung im Kreis, der Pfeil öffnet separat',()=>{
 const f=fixture(),e=event('reply',Date.now()+60000,'yes'),writes=[];
 f.c.reply=(ev,value)=>{writes.push(value);ev.status=value;};
 const result={uncertainReplies:true,events:[e]};f.c.paint(result);
 const entry=f.events.querySelector('.portal-agenda-entry'),status=entry.querySelector('.portal-agenda-status'),toggle=entry.querySelector('.portal-agenda-toggle');
 for(let i=0;i<3;i++){status.onclick();assert.equal(entry.hasAttribute('open'),false);}
 assert.deepEqual(writes,['excused','maybe','yes']);
 toggle.onclick();assert.equal(toggle.attributes['aria-expanded'],'true');
 toggle.onclick();assert.equal(toggle.attributes['aria-expanded'],'false');
 e.status='maybe';e.participation={maximum:5,confirmed:5};
 assert.equal(f.c.nextAgendaReply(e,result),'excused','ausgebuchte Termine überspringen die Zusage');
 for(const info of [{observerOnly:true},{organizes:true},{canReply:false},{participation:{state:'cancelled'}}]){
  f.c.paint({events:[{...e,...info}]});
  assert.equal(f.events.querySelector('.portal-agenda-status').tagName,'span');
 }
});
test('Erste Rückmeldung öffnet nur eine Auswahl und speichert erst die gewählte Antwort',()=>{
 const f=fixture(),e=event('reply',Date.now()+60000),writes=[];
 f.c.reply=(ev,value)=>writes.push(value);
 f.c.paint({events:[e],uncertainReplies:true});
 const entry=f.events.querySelector('.portal-agenda-entry'),trigger=entry.querySelector('.portal-agenda-status'),chooser=entry.querySelector('.portal-agenda-first-reply');
 assert.equal(trigger.textContent,'Antwort wählen');
 assert.equal(chooser.hidden,true);
 trigger.onclick();assert.equal(chooser.hidden,false);assert.deepEqual(writes,[]);
 assert.equal(entry.hasAttribute('open'),false);
 chooser.querySelectorAll('button')[1].onclick();assert.deepEqual(writes,['excused']);
 entry.querySelector('.portal-agenda-toggle').onclick();assert.equal(chooser.hidden,true);
 f.c.paint({events:[{...e,participation:{maximum:5,confirmed:5}}],uncertainReplies:false});
 const options=f.events.querySelector('.portal-agenda-first-reply').querySelectorAll('button');
 assert.deepEqual(options.map(x=>x.dataset.reply),['yes','excused']);
 assert.equal(options[0].dataset.full,'true');options[0].onclick();assert.deepEqual(writes,['excused']);
});
test('Terminlink scrollt zur Terminkarte und lässt sie geschlossen',()=>{
 const id='x'.repeat(43),now=Date.now();
 for(const status of ['yes','excused','maybe','open']){
  const f=fixture('?event='+id);
  f.c.paint({events:[event('next',now+10000),event(id,now+20000,status)]});
  const entry=f.events.querySelectorAll('.portal-agenda-entry')[1];
  assert.equal(entry.hasAttribute('open'),false,status);
  assert.equal(entry.querySelector('.portal-agenda-summary').scrolled,true);
  assert.equal(f.c.history.url,'/home/deckel.html#example');
  assert.equal(f.c.history.state.portalPage,'portal-section');
 }
});
test('Heutige Termine stehen oben und kommende Termine werden nach Monat gruppiert',()=>{
 const f=fixture(),now=Date.parse('2026-11-28T14:00:00+01:00');
 f.c.Date=class extends Date{static now(){return now;}};
 const result={uncertainReplies:true,events:[event('next',now+10000,'maybe'),event('tomorrow',now+86400000),event('december',now+4*86400000)]};
 f.c.paint(result);
 assert.equal(f.events.children[0].className,'portal-agenda-today');
 assert.equal(f.events.children[1].children[0].textContent,'Demnächst');
 assert.deepEqual(f.events.children[1].children.slice(1).map(group=>group.children[0].textContent),['November 2026','Dezember 2026']);
 assert.ok(f.events.querySelector('.portal-agenda-summary').querySelector('.portal-agenda-status').textContent==='Unsicher');
 f.events.querySelector('.portal-agenda-toggle').onclick();f.c.paint(result);
 assert.equal(f.events.querySelector('.portal-agenda-entry').hasAttribute('open'),true);
 const card=f.events.querySelector('article');assert.equal(card.dataset.status,'maybe');assert.equal(card.querySelectorAll('strong').find(n=>n.className.startsWith('portal-answer')).textContent,'');assert.equal(card.querySelectorAll('button').find(b=>b.dataset.reply==='maybe').textContent,'Unsicher');
});
test('Beim erneuten App-Start schließen beantwortete Karten, auch nach einer externen Rückmeldung',()=>{
 const f=fixture(),start=Date.now()+60000;
 const next=event('next',start,'yes'),later=event('later',start+60000);
 const result={events:[next,later]};
 f.c.paint(result);
 for(const toggle of f.events.querySelectorAll('.portal-agenda-toggle'))toggle.onclick();
 f.c.collapseAnsweredCards();
 assert.deepEqual(f.events.querySelectorAll('.portal-agenda-entry').map(entry=>entry.hasAttribute('open')),[false,true]);
 later.status='excused';
 f.c.paint(result);
 assert.deepEqual(f.events.querySelectorAll('.portal-agenda-entry').map(entry=>entry.hasAttribute('open')),[false,false]);
});
test('Kurze Beschriftung der Rückmeldeübersicht behält die Gruppenführer-Berechtigung',()=>{
 const f=fixture(),events=[event('next',Date.now()+10000)];f.c.paint({events,leader:false});assert.equal(f.events.querySelectorAll('button').some(n=>n.className==='portal-overview-open'),false);
 f.c.paint({events,leader:true});assert.equal(f.events.querySelectorAll('button').find(n=>n.className==='portal-overview-open').querySelector('span').textContent,'Rückmeldungen ansehen');
});

test('Nachweishinweis zeigt nur Handlungsbedarf und kennzeichnet einen nicht bestätigten Datenstand',()=>{
 const f=fixture(),box=f.nodes.get('portal-priority'),content=f.nodes.get('portal-priority-text');f.c.evidencePriority([{items:[{label:'G26.3',status:'valid',until:'2099-01-01'}]}]);assert.equal(box.hidden,true);
 f.c.evidencePriority([{items:[{label:'G26.3',status:'expired',until:'2020-01-01'},{label:'FFI',status:'missing'},{label:'Unterweisung AGT',status:'soon',until:'2026-11-01'}]}]);assert.equal(box.hidden,false);assert.equal(box.dataset.state,'expired');assert.equal(content.children.length,3);assert.match(content.children[0].textContent,/Abgelaufen/);assert.match(content.children[1].textContent,/fehlt/);assert.match(content.children[2].textContent,/Bald fällig/);
 f.c.evidencePriority([],'Stand nicht bestätigt');assert.equal(box.dataset.state,'unknown');assert.equal(content.children.length,1);assert.equal(content.children[0].textContent,'Stand nicht bestätigt');f.c.evidencePriority([]);assert.equal(box.hidden,true);assert.equal(content.children.length,0);
});
test('Laufende Termine zeigen keine wirkungslosen Rückmeldeaktionen mehr',()=>{const f=fixture(),now=Date.now();f.c.paint({events:[event('running',now-1000)]});assert.equal(f.events.querySelector('article').querySelectorAll('button').filter(b=>b.dataset.reply).length,0);assert.match(f.events.querySelectorAll('strong').find(n=>n.className.startsWith('portal-answer')).textContent,/geschlossen/);});

test('Fehlender Abgleich und Abruffehler werden im Überblick sichtbar, alte Nachweise bleiben beim Fehler erhalten',async()=>{
 const f=fixture();for(const id of ['portal-evidence','portal-evidence-status','portal-evidence-details'])f.nodes.set(id,new Node());
 f.c.generation=1;f.c.navigator={onLine:true};f.c.api=async()=>({evidence:null});
 vm.runInContext(source.slice(source.indexOf(' async function refreshEvidence'),source.indexOf(' async function refresh(')),f.c);
 await f.c.refreshEvidence(1);assert.equal(f.nodes.get('portal-priority').hidden,false);assert.match(f.nodes.get('portal-priority-text').children[0].textContent,/Mitgliederabgleich/);
 const previous=new Node('details');f.nodes.get('portal-evidence-details').append(previous);f.c.api=async()=>{throw Error('Offline');};await f.c.refreshEvidence(1);assert.equal(f.nodes.get('portal-evidence-details').children[0],previous);assert.equal(f.nodes.get('portal-priority').dataset.state,'unknown');assert.match(f.nodes.get('portal-evidence-status').textContent,/zuletzt geladene/);
});
test('Verspätete Nachweise eines alten Zugangs erscheinen nicht im neuen Überblick',async()=>{
 const f=fixture();for(const id of ['portal-evidence','portal-evidence-status','portal-evidence-details'])f.nodes.set(id,new Node());let release;f.c.generation=1;f.c.api=()=>new Promise(r=>release=r);
 vm.runInContext(source.slice(source.indexOf(' async function refreshEvidence'),source.indexOf(' async function refresh(')),f.c);
 const waiting=f.c.refreshEvidence(1);f.c.generation=2;f.c.evidencePriority([]);release({evidence:null});await waiting;assert.equal(f.nodes.get('portal-priority').hidden,true);assert.equal(f.nodes.get('portal-evidence-details').children.length,0);
});

test('Fällige Nachweise erhalten eine sichtbare Anzahl im Menü und einen verständlichen zugänglichen Titel',()=>{
 const f=fixture(),badge=new Node(),heading=new Node(),tab={attributes:{},setAttribute(k,v){this.attributes[k]=v;},removeAttribute(k){delete this.attributes[k];}};
 f.nodes.set('portal-evidence-count',badge);f.nodes.set('portal-priority-heading',heading);f.c.document.querySelector=()=>tab;
 f.c.evidencePriority([{items:[{label:'FFI',status:'soon',until:'2026-11-01'},{label:'G26.3',status:'missing'}]}]);assert.equal(badge.hidden,false);assert.equal(badge.textContent,'2');assert.equal(badge.dataset.state,'missing');assert.equal(heading.textContent,'2 Nachweise prüfen');assert.match(tab.attributes['aria-label'],/2 Nachweise/);assert.match(f.nodes.get('portal-priority-text').children[0].textContent,/G26.3/);
 f.c.evidencePriority([],'Stand unbekannt');assert.equal(badge.textContent,'!');assert.match(heading.textContent,/nicht aktuell geprüft/);
 f.c.evidencePriority([]);assert.equal(badge.hidden,true);assert.equal(tab.attributes['aria-label'],undefined);
});
test('Nachweishinweis öffnet aus anderen Seiten die Nachweisseite und die betroffenen Details',()=>{
 const f=fixture(),calls=[],evidence=new Node('section'),details=new Node(),heading=new Node('h2'),urgent=new Node('section'),valid=new Node('section');urgent.dataset.state='missing';valid.dataset.state='valid';details.append(urgent,valid);details.querySelector=()=>urgent;
 f.nodes.set('portal-evidence',evidence);f.nodes.set('portal-evidence-details',details);f.nodes.set('portal-evidence-heading',heading);f.c.g={DeckelMobile:{jump:id=>calls.push(id)}};f.c.matchMedia=()=>({matches:true});f.c.openEvidence();assert.deepEqual(calls,['portal-evidence']);assert.equal(urgent.scrolled,true);assert.equal(heading.focused,true);
});

test('Automatische Aktualisierung läuft auch auf der eigenen Nachweisseite und pausiert auf dem Deckel',()=>{
 const views=new Map([['portal-page-terms',{hidden:true}],['portal-page-evidence',{hidden:false}]]);let scheduled=0;
 const c=vm.createContext({timer:null,visible:true,document:{hidden:false,getElementById:id=>views.get(id)},clearTimeout(){},refresh(){},setTimeout:(_,delay)=>{assert.equal(delay,60000);scheduled++;return scheduled;}});
 vm.runInContext(source.slice(source.indexOf(' function schedule()'),source.indexOf(' const evidenceDate')),c);c.schedule();assert.equal(scheduled,1);views.get('portal-page-evidence').hidden=true;c.schedule();assert.equal(scheduled,1);
});

test('Nachweiskarten zeigen den Status in der Übersicht und die Frist beim Öffnen',async()=>{
 const f=fixture();for(const id of ['portal-evidence','portal-evidence-status','portal-evidence-details'])f.nodes.set(id,new Node());

 const E=require('../js/features/portal/member-evidence.js');f.c.G26Consent=require('../js/features/portal/g26-consent.js');f.c.generation=1;f.c.g={MemberEvidence:E};f.c.api=async()=>({consent:{granted:true,textVersion:f.c.G26Consent.version},evidence:E.project({g263ValidUntil:'2035-12-31',machinistVehicles:['LF','TSF'],driverLicenseCheckedOn:'2019-01-01',driverLicenseIntervalMonths:12}),syncedAt:1792148400000});f.c.navigator={onLine:true};
 vm.runInContext(source.slice(source.indexOf(' async function refreshEvidence'),source.indexOf(' async function refresh(')),f.c);await f.c.refreshEvidence(1);
 assert.match(f.nodes.get('portal-evidence-status').textContent,/Datenstand: [^\n]+\nVorwarnung: 60 Tage\./);
 const area=f.nodes.get('portal-evidence-details'),sections=area.querySelectorAll('details');assert.equal(sections.length,2);assert.equal(sections[0].dataset.group,'Führerscheinkontrolle');assert.equal(area.querySelectorAll('article').length,3);assert.ok(area.querySelectorAll('p').some(n=>n.textContent==='Eine gültige G26.3 ersetzt die zusätzliche G26.2.'));
 const driver=sections[0],summary=driver.querySelector('summary');assert.equal(driver.open,false);
 assert.ok(summary.querySelectorAll('span').some(n=>n.textContent==='× Abgelaufen'));assert.equal(summary.querySelectorAll('p').length,0);
 const notes=driver.querySelectorAll('p').map(n=>n.textContent);assert.ok(notes.some(t=>/Abgelaufen am 01.01.2020/.test(t)));assert.ok(notes.some(t=>/Letzte bestätigte Kontrolle: 01.01.2019/.test(t)));assert.ok(notes.some(t=>/Kontrollintervall: 12 Monate/.test(t)));assert.ok(notes.some(t=>/LF · TSF/.test(t)));
 assert.ok(area.querySelectorAll('span').some(n=>n.textContent==='× Abgelaufen'));assert.ok(area.querySelectorAll('span').some(n=>n.textContent==='✓ Gültig'));assert.equal(sections[0].querySelectorAll('h4').length,0);assert.equal(f.nodes.get('portal-priority').dataset.state,'expired');
});

test('Terminkarte ordnet Thema vor Datum an und zeigt Ort und Kleidung kompakt',()=>{
 const f=fixture();f.c.paint({events:[{...event('test',Date.now()+60000),title:'Technische Hilfe',location:'GH Wasser',clothing:'Einsatz'}]});
 const info=f.events.querySelector('article').querySelector('div');
 assert.equal(info.children[0].className,'portal-event-badges');assert.equal(info.children[1].tagName,'h3');assert.equal(info.children[1].textContent,'Technische Hilfe');assert.equal(info.children[2].className,'portal-event-date');
 const rows=info.querySelectorAll('p').filter(n=>n.className==='portal-event-meta');assert.deepEqual(rows.map(n=>n.children[1].children[0]?.textContent||n.children[1].textContent),['GH Wasser','Einsatzkleidung']);
});
test('Rückmeldungsdialog bleibt getrennt und verwirft verspätete Antworten nach Schließen',async()=>{
 const body=new Node(),make=(tag,text)=>{const n=new Node(tag,text);n.addEventListener=()=>{};n.showModal=()=>{n.open=true;};n.close=()=>{n.open=false;};return n;};
 let resolve;const c=vm.createContext({node:make,document:{body},generation:1,g:{},latestResult:null,date:()=> 'Freitag · 19:30 Uhr',api:()=>new Promise(r=>resolve=r)});
 vm.runInContext(source.slice(source.indexOf(' let overviewDialog='),source.indexOf(' function paint(')),c);
 const first=c.showOverview({id:'test',title:'Testprobe'}),dialog=body.children[0];assert.equal(dialog.open,true);c.closeOverview();resolve({members:[{status:'yes',name:'Testperson'}]});await first;assert.equal(dialog.open,false);assert.equal(dialog.querySelectorAll('h3').length,0);
 const second=c.showOverview({id:'test',title:'Testprobe'});resolve({members:[{status:'yes',name:'Testperson'}]});await second;
 assert.equal(body.children.length,1);assert.equal(dialog.querySelectorAll('h3')[0].textContent,'Zugesagt');assert.equal(dialog.querySelectorAll('h3')[0].children[0].textContent,'1');assert.ok(dialog.querySelectorAll('span').some(n=>n.textContent==='Testperson'));
 const fitness=c.showOverview({id:'fitness',title:'Training'});resolve({event:{sessionType:'Fitness'},functionsVersion:2,members:[{status:'yes',name:'Testperson',functions:['GF']}]});await fitness;
 assert.equal(dialog.querySelectorAll('h4').length,0);
 assert.ok(dialog.querySelectorAll('span').some(n=>n.textContent==='Testperson'));

});

test('Ärztliche Untersuchungen erscheinen getrennt; gültige G26.3 erzeugt keinen zusätzlichen G26.2-Alarm',()=>{
 const f=fixture(),E=require('../js/features/portal/member-evidence.js'),now=Date.parse('2026-10-18T12:00:00Z');f.c.g={MemberEvidence:E};
 const e=E.project({breathingQualified:true,g263ValidUntil:'2027-10-31',agtInstructionValidUntil:'2027-01-01',ffiValidUntil:'2027-02-01'}),before=JSON.stringify(e),groups=f.c.evidenceGroups(e,now);
 assert.equal(groups[0].title,'Ärztliche Untersuchung');assert.equal(groups[0].items.length,2);
 assert.deepEqual(Array.from(groups[0].items,i=>i.label),['G26.2 – ohne Belastungstest','G26.3 – mit Belastungstest']);
 assert.equal(groups[0].items[0].status,'covered');assert.equal(groups[0].items[1].status,'valid');
 assert.match(groups[1].items[0].label,/Sicherheitsunterweisung/);assert.match(groups[1].items[1].label,/FitFirefighterIndex/);
 for(const item of groups[1].items){assert.match(item.description,/Emmendingen/);assert.match(item.description,/einmal jährlich/);}
 f.c.evidencePriority(groups);assert.equal(f.nodes.get('portal-priority').hidden,true);assert.equal(JSON.stringify(e),before);
});
test('G26.2 reicht weiterhin nicht für Atemschutz; optionale G26.3 erzeugt bei anderen keinen Fehlalarm',()=>{
 const f=fixture(),E=require('../js/features/portal/member-evidence.js'),now=Date.parse('2026-10-18T12:00:00Z');f.c.g={MemberEvidence:E};
 let groups=f.c.evidenceGroups(E.project({breathingQualified:true,g262ValidUntil:'2028-01-01'}),now);
 assert.equal(groups[0].status,'missing');assert.equal(groups[0].items[1].status,'missing');
 groups=f.c.evidenceGroups(E.project({breathingQualified:false,g262ValidUntil:'2028-01-01'}),now);
 assert.equal(groups[0].status,'valid');assert.equal(groups[0].items[1].status,'optional');f.c.evidencePriority(groups);assert.equal(f.nodes.get('portal-priority').hidden,true);
 groups=f.c.evidenceGroups(E.project({}),now);assert.equal(groups[0].items[0].status,'missing');assert.equal(groups[0].items[1].status,'optional');
});

test('Heutige Termine zeigen Heute und behalten Uhrzeit beziehungsweise ganztägig',()=>{
 const f=fixture(),Base=Date;f.c.Date=class extends Base{static now(){return Base.parse('2026-10-19T08:00:00Z');}};
 const today={...event('today',Date.parse('2026-10-19T17:00:00Z'))};f.c.paint({events:[today]});
 const when=f.events.querySelector('article').querySelector('div').children[2];assert.match(when.children[0].children[0].children[0].textContent,/^Heute · /);assert.equal(f.events.querySelectorAll('strong').find(n=>n.className==='portal-event-clock').textContent,'19:00 Uhr');
 assert.equal(f.events.querySelector('.portal-agenda-summary').querySelector('time').textContent,'Heute · 19:00');
 f.c.testEvent={...today,allDay:true};assert.equal(vm.runInContext('date(testEvent)',f.c),'Heute · ganztägig');
});
test('Nur der oberste Termin wird hervorgehoben und zeigt Morgen oder das Datum',()=>{
 const f=fixture(),Base=Date;f.c.Date=class extends Base{static now(){return Base.parse('2026-10-24T20:00:00Z');}};
 const tomorrow=event('tomorrow',Date.parse('2026-10-25T18:30:00Z'));
 const later=event('later',Date.parse('2026-10-26T18:30:00Z'));
 f.c.paint({events:[tomorrow,later]});
 const entries=f.events.querySelectorAll('.portal-agenda-entry').filter(n=>n.dataset.eventId);
 assert.equal(entries[0].className,'portal-agenda-entry portal-agenda-featured');
 assert.equal(f.events.children[0],entries[0]);
 assert.equal(f.events.children[1].children[0].textContent,'Demnächst');
 assert.equal(entries[1].className,'portal-agenda-entry');
 assert.equal(entries[0].querySelector('time').textContent,'Morgen · 19:30');
 f.c.paint({events:[later]});
 assert.equal(f.events.querySelector('.portal-agenda-summary').querySelector('time').textContent,'Mo., 26. Okt. · 19:30');
});
test('Heute richtet sich nach dem Berliner Kalendertag, auch über die UTC-Tagesgrenze',()=>{
 const f=fixture(),Base=Date;
 for(const [now,today,next] of [['2026-10-18T22:30:00Z','2026-10-19T21:30:00Z','2026-10-19T22:00:00Z'],['2026-12-18T23:30:00Z','2026-12-19T22:30:00Z','2026-12-19T23:00:00Z']]){
  f.c.Date=class extends Base{static now(){return Base.parse(now);}};
  assert.equal(f.c.eventDayLabel({start:Base.parse(today)}),'Heute');assert.notEqual(f.c.eventDayLabel({start:Base.parse(next)}),'Heute');
 }
});
test('Nach Tageswechsel zeigt derselbe Termin wieder sein Datum',()=>{
 const f=fixture(),Base=Date,termin={start:Base.parse('2026-10-19T17:00:00Z')};
 f.c.Date=class extends Base{static now(){return Base.parse('2026-10-19T20:00:00Z');}};assert.equal(f.c.eventDayLabel(termin),'Heute');
 f.c.Date=class extends Base{static now(){return Base.parse('2026-10-19T22:01:00Z');}};assert.match(f.c.eventDayLabel(termin),/19.10.2026/);
});


// Card text must not change the actual event, shared links or calendar export.
test('Terminkarten kürzen nur eine wiederholte Terminart vor dem Thema',()=>{
 const f=fixture();
 for(const [type,title,expected] of [
  ['Sonderprobe','Sonderprobe GF + Ausschuss','GF + Ausschuss'],
  ['Probe','Allgemeine Probe · Technische Hilfe','Technische Hilfe'],
  ['Sonderprobe','Sonderprobe – Sonderprobe: Atemschutz','Atemschutz'],
  ['Probe','Probe mit Emmendingen','Probe mit Emmendingen'],
  ['Probe','Probe Löschangriff','Probe Löschangriff'],
  ['Probe','Probe','Probe'],
  ['Probe','   ','Probe'],
  ['','   ','Termin'],
  ['Probe','Allgemeine Probe','Probe'],
  ['Probe','Probebetrieb der Pumpe','Probebetrieb der Pumpe'],
  ['Probe','Funkprobe und Nachbesprechung','Funkprobe und Nachbesprechung'],
  ['Unterricht','Unterricht: Funk','Funk'],
  ['Anderes','Probe: Funk','Probe: Funk']
 ]){const e={...event('topic',Date.now()+60000),sessionType:type,title};f.c.paint({events:[e]});assert.equal(f.events.querySelector('article').querySelector('h3').textContent,expected);assert.equal(e.title,title);}
 f.c.paint({events:[{...event('simple',Date.now()+60000),sessionType:'Probe',title:'Probe'}]});
 assert.equal(f.events.querySelectorAll('div').filter(n=>n.className==='portal-event-badges').length,1);
});


test('Wochenblatt markiert nur weitere persönliche Termine derselben Berliner Woche, auch am selben Tag',()=>{
 const {c}=fixture(),current=event('current',Date.parse('2026-10-25T09:00:00Z')),others=[current,event('same',Date.parse('2026-10-25T10:00:00Z')),event('monday',Date.parse('2026-10-18T22:30:00Z')),event('outside',Date.parse('2026-10-25T23:30:00Z'))],week=c.calendarWeek(current,others);
 assert.deepEqual(Array.from(week.days,d=>d.iso),['2026-10-19','2026-10-20','2026-10-21','2026-10-22','2026-10-23','2026-10-24','2026-10-25']);assert.equal(week.days[6].selected,true);assert.equal(week.days[6].otherCount,1);assert.equal(week.days[0].otherCount,1);assert.equal(week.otherCount,2);assert.equal(c.calendarWeek(current,[current]).otherCount,0);
});
test('Wochenblatt bleibt am Jahreswechsel und beim Beginn der Sommerzeit korrekt',()=>{
 const {c}=fixture();for(const [stamp,first,last] of [['2027-01-01T09:00Z','2026-12-28','2027-01-03'],['2026-03-29T09:00Z','2026-03-23','2026-03-29']]){const e=event('test',Date.parse(stamp)),w=c.calendarWeek(e,[e]);assert.equal(w.days[0].iso,first);assert.equal(w.days[6].iso,last);assert.equal(w.days.filter(d=>d.selected).length,1);}
});


test('Zusage wird allein durch Auswahl angezeigt; die Uhrzeit bleibt die Startzeit der jeweiligen Karte',()=>{
 const f=fixture(),start=Date.now()+86400000,events=[event('one',start,'yes'),event('two',start+3*3600000,'excused')];f.c.paint({events});const cards=f.events.querySelectorAll('article');const rows=cards[0].querySelectorAll('p').filter(n=>n.className==='portal-event-meta'||n.className==='portal-event-meta portal-event-time');assert.equal(rows[0].children[1].textContent,'GH Wasser');assert.equal(rows[1].className,'portal-event-meta portal-event-time');assert.equal(cards[0].querySelectorAll('strong').find(n=>n.className==='portal-answer portal-answer-yes').textContent,'');for(let i=0;i<events.length;i++){const expected=new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit'}).format(new Date(events[i].start))+' Uhr';assert.equal(cards[i].querySelectorAll('strong').find(n=>n.className==='portal-event-clock').textContent,expected);}
});


test('Wochenblatt zeigt wieder den Wochenzeitraum und hebt genau einen Termintag ohne Zusatzbeschriftung hervor',()=>{
 const {c}=fixture(),current=event('current',Date.parse('2026-11-24T15:30:00Z'));
 c.Date=class extends Date{static now(){return Date.parse('2026-11-23T08:00Z');}};
 const others=[current,event('monday',Date.parse('2026-11-23T18:00:00Z')),event('saturday',Date.parse('2026-11-28T18:00:00Z'))];
 for(const status of ['open','yes','excused','maybe']){
  current.status=status;const {day}=c.weekView(current,others),heading=day.children[0],cells=day.children[1].children;
  assert.equal(heading.textContent,c.calendarWeek(current,others).heading);
  assert.equal(heading.dataset.compact,c.calendarWeek(current,others).compact);
  assert.equal(day.children[2].textContent,'Dienstag, 24. November 2026');
  assert.equal(cells.filter(cell=>cell.className.includes('is-event-day')).length,1);
  assert.equal(cells[1].querySelector('strong').textContent,'24');
  assert.equal(cells[1].children.length,2);assert.equal(day.querySelectorAll('span').some(n=>n.className==='portal-calendar-event-marker'),false);
  assert.equal(cells[0].children.length,2);assert.equal(cells[5].children.length,2);
 }
});


test('Monatsmarke zeigt den Berliner Monat des Termins, auch an Monatsgrenzen',()=>{
 const {c}=fixture();for(const [start,label] of [['2026-10-26T18:00:00Z','Okt'],['2026-10-31T23:30:00Z','Nov'],['2026-12-31T23:30:00Z','Jan']])assert.equal(c.eventMonthLabel(event('month',Date.parse(start))),label);
});

test('Terminmarkierung zählt nur nach Erinnerung offene Antworten und verschwindet nach Bestätigung oder Terminbeginn',()=>{
 const f=fixture(),badge=new Node(),tile={attributes:{},setAttribute(k,v){this.attributes[k]=v;}};f.nodes.set('portal-response-count',badge);f.c.document.querySelector=()=>tile;
 const future=Date.now()+60000,events=[{...event('open',future),remindedAt:Date.now()},{...event('maybe',future,'maybe'),remindedAt:Date.now()},{...event('yes',future,'yes'),remindedAt:Date.now()},{...event('no',future,'excused'),remindedAt:Date.now()},{...event('not-requested',future),remindedAt:null},{...event('old-client',future)},{...event('started',Date.now()-1),remindedAt:Date.now()}];
 f.c.responseBadge(events);assert.equal(badge.hidden,false);assert.equal(badge.textContent,'2');assert.match(tile.attributes['aria-label'],/2 Rückmeldungen/);
 events[0].status='yes';f.c.responseBadge(events);assert.equal(badge.textContent,'1');assert.match(tile.attributes['aria-label'],/1 Rückmeldung offen/);
 events[1].status='excused';f.c.responseBadge(events);assert.equal(badge.hidden,true);assert.equal(tile.attributes['aria-label'],'Termine');
 events[0].status='open';f.c.responseBadge(events);assert.equal(badge.hidden,false);f.c.responseBadge();assert.equal(badge.hidden,true);assert.equal(badge.textContent,'');
});
test('Beobachter sehen Information ohne Abstimmung und ohne Rückmeldungs-Badge; Teilnehmer behalten ihre Auswahl',()=>{
 const f=fixture(),e={...event('observer',Date.now()+60000),observerOnly:true,canReply:false,remindedAt:Date.now(),status:'open'};
 f.c.paint({events:[e]});const card=f.events.querySelector('article');
 assert.equal(card.querySelectorAll('button').filter(button=>button.dataset.reply).length,0);
 assert.match(card.className,/portal-event-observer/);
 assert.equal(card.querySelectorAll('div').find(n=>n.className==='portal-observer-info').attributes['aria-label'],'Nur zur Information');
 f.c.paint({events:[{...e,observerOnly:false,canReply:true}]});
 assert.equal(f.events.querySelector('article').querySelectorAll('button').filter(button=>button.dataset.reply).length,3);
});
