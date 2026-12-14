const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function fixture(allowed){
 const nodes=new Map(),requests=[];const get=id=>{if(!nodes.has(id))nodes.set(id,{children:[],dataset:{},classList:{toggle(){}},setAttribute(){},removeAttribute(){},hidden:true,textContent:'',value:'',disabled:false,querySelector:()=>get('submit'),replaceChildren(...children){this.children=children;this.firstChild=children[0];},append(child){this.children.push(child);}});return nodes.get(id);};
 get('settingsCalendarView').hidden=false;get('portal-calendar-admin-open').hidden=false;
 const c=vm.createContext({document:{readyState:'loading',addEventListener(){},getElementById:get,querySelectorAll:()=>[],createElement:()=>({dataset:{},append(){}})},requireAdmin:()=>allowed,oneDriveAdministrationReady:()=>true,oneDriveReadState:async()=>({members:[]}),DrinksCentral:{connection:async()=>({origin:'https://test.example.workers.dev',source:'test'})},DrinksPush:{validOrigin:()=>true,request:async(_,path)=>{requests.push(path);return path.endsWith('/list')?{events:[],recipientFeatureVersion:1}: {configured:true,evidenceVersion:1,replyFunctionsVersion:1,config:{calendarUrl:'https://example.invalid/test.ics'}};}},DrinksStore:{sourceKey:()=> 'test'},localStorage:{setItem(){}},Intl,Date});
 vm.runInContext(fs.readFileSync('js/features/portal/calendar-model.js','utf8'),c);
 vm.runInContext(fs.readFileSync('js/features/portal/portal-admin.js','utf8'),c);return {c,get,requests};
}
test('Kalenderverwaltung bleibt ohne Freigabe verborgen und ruft keine privaten Daten ab',async()=>{const f=fixture(false);await f.c.PortalAdmin.loadCalendar();assert.equal(f.get('portal-calendar-administration').hidden,true);assert.equal(f.requests.length,0);});
test('Kalenderverwaltung öffnet geschützt und entfernt private Inhalte beim Sperren',async()=>{const f=fixture(true);await f.c.PortalAdmin.loadCalendar();assert.equal(f.get('portal-calendar-administration').hidden,false);assert.equal(f.get('portal-admin-review-events').children.length,0);f.c.PortalAdmin.lock();assert.equal(f.get('portal-calendar-administration').hidden,true);assert.equal(f.get('portal-calendar-admin-open').hidden,false);});
test('Mitgliedsauswahl lädt unabhängig vom Kalender und zeigt keine doppelte Anleitung',async()=>{
 const f=fixture(true);f.get('settingsCalendarView').hidden=true;
 f.c.oneDriveReadState=async()=>({members:[{id:'beispiel-1',firstName:'Anna',lastName:'Beispiel'}]});
 await f.c.PortalAdmin.load();
 assert.equal(f.requests.length,0);
 const select=f.get('portal-admin-member');
 assert.equal(select.children.length,2);
 assert.equal(select.firstChild.textContent,'Mitglied auswählen');
 assert.equal(select.children[1].value,'beispiel-1');
 assert.equal(f.get('portal-admin-status').textContent,'');
});

for(const reason of ['Sperren','Quellenwechsel'])test('Verspäteter Kalenderabruf nach '+reason+' stellt keine privaten Inhalte wieder her',async()=>{
 const f=fixture(true),request=f.c.DrinksPush.request;let release,started;const pending=new Promise(r=>release=r),waiting=new Promise(r=>started=r);
 f.c.DrinksPush.request=async(...args)=>{if(args[1].endsWith('/list')){started();await pending;}return request(...args);};
 const opening=f.c.PortalAdmin.loadCalendar();await waiting;
 if(reason==='Sperren')f.c.PortalAdmin.lock();else f.c.DrinksStore.sourceKey=()=> 'different-source';
 release();await opening;
 assert.equal(f.get('portal-calendar-administration').hidden,true);assert.equal(f.get('portal-admin-review-events').children.length,0);assert.equal(f.get('portal-keyword-groups').children.length,0);
});

test('Kalender öffnet direkt über dieselbe Zugangskontrolle wie die Mitgliederverwaltung',()=>{
 const targets=[];const c=vm.createContext({window:{},requireAdmin:target=>{targets.push(target);return false;}});
 const source=fs.readFileSync('js/core/ui.js','utf8');
 vm.runInContext(source.slice(source.indexOf('function showView('),source.indexOf('\nfunction renderSessionType')),c);
 assert.equal(c.showView('settingsCalendarView'),false);
 assert.deepEqual(targets,['settingsCalendarView']);
});
