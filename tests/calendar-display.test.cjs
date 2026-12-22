const test=require('node:test'),assert=require('node:assert/strict'),{fixture}=require('./helpers/portal-fixture.cjs');
async function infoFixture(){const f=await fixture({now:Date.parse('2026-06-15T12:00Z')}),row=f.sql.prepare('SELECT * FROM portal_calendar').get(),cal=await f.L.open(f.env,row.payload,'portal-calendar');cal.events[0].title='INFO: Probe Geburtstag Testperson 1 Einsatz';cal.events[0].description='Treffpunkt <b>Hof</b><script>alert(1)</script>\nBitte beachten.';f.sql.prepare('UPDATE portal_calendar SET payload=?').run(await f.L.seal(f.env,cal,'portal-calendar'));return f;}
test('INFO erzwingt reine Information trotz alter Probefreigabe, Geburtstag und Gruppenwörtern',async()=>{
 const f=await infoFixture(),cal=(await f.call('list',{},null,true)).value,e=cal.events[0];assert.equal(e.kind,'info');assert.equal(e.approved,false);assert.equal(e.memberId,null);assert.deepEqual(e.groupIds,[]);assert.equal(e.note,'Treffpunkt Hof\nBitte beachten.');assert.equal(e.infoVisible,false);assert.equal((await f.call('list')).value.events.length,0);
 assert.equal((await f.call('reply',{eventId:e.id,status:'yes',expectedVersion:0,requestId:crypto.randomUUID()})).status,404);assert.equal((await f.call('classify',{eventId:e.id,kind:'probe',approved:true,expectedVersion:cal.rulesVersion},null,true)).status,400);assert.equal((await f.call('remind',{eventId:e.id,requestId:crypto.randomUUID()},null,true)).status,404);
 await f.c.PortalService.scheduled(f.env);assert.equal(f.sends.length,0);assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM portal_birthdays').get().n,0);assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM portal_replies').get().n,0);
});
test('Zusatzinfos sind verschlüsselt, versioniert und ändern keine funktionalen Regeln',async()=>{
 const f=await fixture(),before=f.sql.prepare('SELECT * FROM portal_rules').get(),e=(await f.call('list',{},null,true)).value.events[0],data={eventId:e.id,note:'<b>Eigener Hinweis</b>',infoVisible:false,recipientIds:null,expectedVersion:0};assert.equal((await f.call('display',data,null,true)).status,200);assert.equal((await f.call('display',data,null,true)).status,409);assert.deepEqual(f.sql.prepare('SELECT * FROM portal_rules').get(),before);assert.ok(!f.sql.prepare('SELECT payload FROM portal_calendar_display').get().payload.includes('Eigener Hinweis'));assert.equal((await f.call('list')).value.events[0].note,'Eigener Hinweis');assert.equal((await f.call('display',data)).status,404);
});
test('INFO bleibt standardmäßig privat und wird nur ausdrücklich ausgewählten Personen im Jahresplan gezeigt',async()=>{
 const f=await infoFixture(),e=(await f.call('list',{},null,true)).value.events[0],row=f.sql.prepare('SELECT * FROM portal_calendar').get(),raw=await f.L.open(f.env,row.payload,'portal-calendar');
 // The annual endpoint uses the same Google identities independently of the rolling cache.
 f.raw('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:test-event\r\nDTSTART:20260616T115930Z\r\nDTEND:20260616T125930Z\r\nSUMMARY:'+raw.events[0].title+'\r\nDESCRIPTION:Google Hinweis\r\nEND:VEVENT\r\nEND:VCALENDAR');
 assert.equal((await f.call('year',{year:2026})).value.events.length,0);const data={eventId:e.id,note:null,infoVisible:true,recipientIds:['member-2'],expectedVersion:0};assert.equal((await f.call('display',data,null,true)).status,200);
 assert.equal((await f.call('year',{year:2026})).value.events.length,0);const own=(await f.call('year',{year:2026},f.people[1])).value.events;assert.equal(own.length,1);assert.equal(own[0].kind,'info');assert.equal(own[0].note,'Google Hinweis');assert.ok(!('recipientIds' in own[0]));assert.equal((await f.call('list',{},f.people[1])).value.events.length,0);
 assert.equal((await f.call('display',{...data,expectedVersion:1,recipientIds:[]},null,true)).status,400);
 const response=await f.c.worker.fetch(new Request('https://test.example/calendar/public?year=2026'),f.env);assert.ok(!JSON.stringify(await response.json()).includes('Google Hinweis'));
});
function infoIcs(description,title='Testcontainer'){
 return 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:info-google-test\r\nDTSTART;VALUE=DATE:20260713\r\nDTEND;VALUE=DATE:20260724\r\nSUMMARY:'+title+'\r\nDESCRIPTION:'+description.replace(/\n/g,'\\n')+'\r\nEND:VEVENT\r\nEND:VCALENDAR';
}
const googleInfoDescription='Terminart: Information\nKleidung: Einsatzkleidung\nGruppen: Atemschutz\nFreigabe: Ja';
async function explicitInfoFixture(description=googleInfoDescription,title){
 const f=await fixture({now:Date.parse('2026-06-15T12:00Z')});
 await f.call('roster',{members:f.people.map((p,i)=>({id:p.memberId,name:'Testperson '+(i+1),leader:i===0,agt:i<2,committeeMember:i===2}))},null,true);
 f.raw(infoIcs(description,title));await f.call('list',{force:true},null,true);return f;
}
test('Ganztägige Google-Information mit Gruppe und Freigabe Ja erscheint nur für diese Gruppe im Jahresplan',async()=>{
 const f=await explicitInfoFixture(),year=(await f.call('year',{year:2026},null,true)).value,e=year.events[0];
 assert.equal(e.kind,'info');assert.equal(e.approved,false);assert.equal(e.infoVisible,true);assert.equal(e.infoVisibilityMode,'google');assert.deepEqual(e.recipientIds,['member-1','member-2']);assert.equal(e.allDay,true);assert.equal(e.end-e.start,11*86400000);
 for(const person of f.people.slice(0,2)){const list=(await f.call('year',{year:2026},person)).value.events;assert.equal(list.length,1);assert.equal(list[0].title,'Testcontainer');assert.equal(list[0].kind,'info');assert.equal(list[0].allDay,true);assert.ok(!('recipientIds' in list[0]));assert.ok(!('groupIds' in list[0]));assert.equal((await f.call('list',{},person)).value.events.length,0);}
 assert.equal((await f.call('year',{year:2026},f.people[2])).value.events.length,0);
 assert.equal((await f.call('reply',{eventId:e.id,status:'yes',expectedVersion:0,requestId:crypto.randomUUID()})).status,404);
 await f.c.PortalService.scheduled(f.env);assert.equal(f.sends.length,0);assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM portal_replies').get().n,0);
});
async function setInfoObservers(f,ids){
 const state=(await f.call('groups',{},null,true)).value;
 assert.equal((await f.call('groups',{groups:state.groups,observerIds:ids,expectedVersion:state.version},null,true)).status,200);
}
test('Globale Beobachter sehen freigegebene Google-Informationen nur im persönlichen Jahresplan',async()=>{
 const f=await explicitInfoFixture(),observer=f.people[2];
 await setInfoObservers(f,[observer.memberId]);
 const admin=(await f.call('year',{year:2026},null,true)).value.events[0];assert.deepEqual(admin.recipientIds,['member-1','member-2']);assert.deepEqual(admin.observerIds,[observer.memberId]);
 const visible=(await f.call('year',{year:2026},observer)).value.events;assert.equal(visible.length,1);assert.equal(visible[0].kind,'info');assert.equal(visible[0].title,'Testcontainer');assert.equal(visible[0].allDay,true);
 for(const field of ['recipientIds','observerIds','groupIds','canReply','approved'])assert.equal(visible[0][field],undefined);
 assert.equal((await f.call('year',{year:2026},f.people[3])).value.events.length,0);
 const list=(await f.call('list',{widget:true},observer)).value;assert.equal(list.events.length,0);assert.equal(list.widgetReply,null);
 assert.equal((await f.call('reply',{eventId:admin.id,status:'yes',expectedVersion:0,requestId:crypto.randomUUID()},observer)).status,404);
 const pub=await f.c.worker.fetch(new Request('https://test.example/calendar/public?year=2026'),f.env);assert.doesNotMatch(JSON.stringify(await pub.json()),/Testcontainer/);
 await f.c.PortalService.scheduled(f.env);assert.equal(f.sends.length,0);assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM portal_replies').get().n,0);
 await setInfoObservers(f,[]);assert.equal((await f.call('year',{year:2026},observer)).value.events.length,0);
 assert.equal((await f.call('year',{year:2026},f.people[0])).value.events.length,1);
});
test('Manuell eingeschränkte oder ausgeblendete Informationen bleiben auch für Beobachter verborgen',async()=>{
 const f=await explicitInfoFixture(),observer=f.people[2];await setInfoObservers(f,[observer.memberId]);
 const event=(await f.call('list',{},null,true)).value.events[0];
 const save=(infoVisible,recipientIds,expectedVersion)=>f.call('display',{eventId:event.id,note:null,infoVisible,recipientIds,expectedVersion},null,true);
 assert.equal((await save(false,null,0)).status,200);assert.equal((await f.call('year',{year:2026},observer)).value.events.length,0);
 assert.equal((await save(true,['member-1'],1)).status,200);assert.equal((await f.call('year',{year:2026},observer)).value.events.length,0);
 assert.equal((await save(null,null,2)).status,200);assert.equal((await f.call('year',{year:2026},observer)).value.events.length,1);
 f.raw(infoIcs(googleInfoDescription.replace('Freigabe: Ja','Freigabe: Nein')));assert.equal((await f.call('year',{year:2026,force:true},observer)).value.events.length,0);
});
test('Google-Informationen bleiben ohne explizite gültige Gruppe und Freigabe vertraulich',async()=>{
 for(const description of ['Terminart: Information\nFreigabe: Ja','Terminart: Information\nGruppen: Unbekannt\nFreigabe: Ja','Terminart: Information\nGruppen: Atemschutz\nFreigabe: Nein','Terminart: Information\nGruppen: Atemschutz','Terminart: Information\nGruppen: Atemschutz\nGruppen: Ausschuss\nFreigabe: Ja']){
  const f=await explicitInfoFixture(description);await setInfoObservers(f,[f.people[2].memberId]);const admin=(await f.call('year',{year:2026},null,true)).value;assert.equal(admin.events[0].infoVisible,false,description);assert.deepEqual(admin.events[0].observerIds,[],description);assert.equal((await f.call('year',{year:2026})).value.events.length,0,description);assert.equal((await f.call('year',{year:2026},f.people[2])).value.events.length,0,description);
 }
});
test('Manuelle INFO-Sichtbarkeit gewinnt; Wie in Google stellt Gruppe und Freigabe wieder her',async()=>{
 const f=await explicitInfoFixture(),event=(await f.call('list',{},null,true)).value.events[0];
 const post=(infoVisible,recipientIds,expectedVersion)=>f.call('display',{eventId:event.id,note:null,infoVisible,recipientIds,expectedVersion},null,true);
 assert.equal((await post(false,null,0)).status,200);assert.equal((await f.call('year',{year:2026})).value.events.length,0);
 assert.equal((await post(true,['member-3'],1)).status,200);assert.equal((await f.call('year',{year:2026})).value.events.length,0);assert.equal((await f.call('year',{year:2026},f.people[2])).value.events.length,1);
 assert.equal((await post(null,['member-3'],2)).status,400);
 assert.equal((await post(null,null,2)).status,200);assert.equal((await f.call('year',{year:2026})).value.events.length,1);assert.equal((await f.call('year',{year:2026},f.people[2])).value.events.length,0);
 f.raw(infoIcs(googleInfoDescription.replace('Freigabe: Ja','Freigabe: Nein')));assert.equal((await f.call('year',{year:2026,force:true})).value.events.length,0);
});
test('Zentrale Terminfarben sind streng validiert, versioniert und rein gestalterisch',async()=>{
 const f=await fixture(),before=f.sql.prepare('SELECT * FROM portal_rules').get(),design=(await f.call('colors',{},null,true)).value;assert.ok(!('einsatz' in design.colors));const colors={...design.colors,general:'#aabbcc'};assert.equal((await f.call('colors',{colors,expectedVersion:0},null,true)).value.colors.general,'#AABBCC');assert.equal((await f.call('colors',{colors,expectedVersion:0},null,true)).status,409);assert.equal((await f.call('colors',{colors:{...colors,info:'red'},expectedVersion:1},null,true)).status,400);assert.deepEqual(f.sql.prepare('SELECT * FROM portal_rules').get(),before);assert.equal((await f.call('year',{year:2026})).value.colors.general,'#AABBCC');
});

test('Google-Beschreibung und mehrtägige INFO bleiben Klartext mit exklusivem Enddatum',async()=>{
 const f=await fixture({now:Date.parse('2026-06-15T12:00Z')});f.raw('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:multi-info\r\nDTSTART;VALUE=DATE:20260701\r\nDTEND;VALUE=DATE:20260704\r\nSUMMARY:INFO: Sommerhinweis\r\nDESCRIPTION:<p>Hinweis</p><script>secret()</script>\r\nEND:VEVENT\r\nEND:VCALENDAR');const year=(await f.call('year',{year:2026},null,true)).value,e=year.events[0];assert.equal(e.kind,'info');assert.equal(e.note,'Hinweis');assert.equal(e.allDay,true);assert.equal(e.end-e.start,3*86400000);assert.equal(e.approved,false);
});

test('Explizite Terminart bestimmt ihre Farbe unabhängig von der bisherigen Probe-Einordnung',async()=>{const f=await fixture();assert.equal(f.c.CalendarPresentation.key({kind:'probe',sessionType:'Probe',attendanceType:'Sonderprobe'}),'special');assert.equal(f.c.CalendarPresentation.key({kind:'probe',sessionType:'Sonderprobe',attendanceType:'Allgemeine Probe'}),'general');});

async function googleFixture(description,title='Sonderprobe Atemschutz',manual=false){const f=await fixture({now:Date.parse('2026-06-15T12:00Z')});await f.call('roster',{members:f.people.map((p,i)=>({id:p.memberId,name:'Testperson '+(i+1),leader:i===0,agt:i<2,committeeMember:i===2}))},null,true);if(!manual)f.sql.prepare('DELETE FROM portal_rules').run();const row=f.sql.prepare('SELECT * FROM portal_calendar').get(),cal=await f.L.open(f.env,row.payload,'portal-calendar');Object.assign(cal.events[0],{title,description,location:'Google Treffpunkt'});f.sql.prepare('UPDATE portal_calendar SET payload=?').run(await f.L.seal(f.env,cal,'portal-calendar'));if(manual){const current=(await f.call('list',{},null,true)).value;await f.call('classify',{eventId:current.events[0].id,kind:'probe',approved:true,sessionType:'Probe',attendanceType:'Allgemeine Probe',recipientMode:'manual',recipientIds:['member-3'],clothing:'Zivil',location:'Webseiten Ort',expectedVersion:current.rulesVersion},null,true);}return f;}
test('Google-Steuerzeilen setzen Terminart, Gruppe, Kleidung und Freigabe ohne sichtbare Steuertexte',async()=>{const f=await googleFixture('Bitte Funkgerät mitbringen.\nTerminart: Unterricht\nGruppe: Atemschutz\nKleidung: Tagesdienst\nFreigabe: Ja');const cal=(await f.call('list',{},null,true)).value,e=cal.events[0];assert.equal(e.attendanceType,'Unterricht');assert.equal(e.approved,true);assert.equal(e.clothing,'Tagesdienst');assert.equal(e.location,'Google Treffpunkt');assert.equal(e.note,'Bitte Funkgerät mitbringen.');assert.equal(e.description,e.note);assert.deepEqual(e.recipientIds,['member-1','member-2']);assert.equal((await f.call('list',{},f.people[2])).value.events.length,0);const own=(await f.call('list',{},f.people[0])).value.events[0];assert.ok(own);assert.ok(!('googleIssues' in own));assert.ok(!('googleManaged' in own));});
test('Ungültige oder doppelte Google-Angaben geben keine Anmeldung frei und weiten keine Gruppe aus',async()=>{for(const extra of ['Gruppe: Unbekannt','Gruppe: Atemschutz\nGruppe: Ausschuss','Terminart: Einsatz','Freigabe: Vielleicht','Kleidung:']){const f=await googleFixture('Terminart: Sonderprobe\nFreigabe: Ja\n'+extra),e=(await f.call('list',{},null,true)).value.events[0];assert.equal(e.approved,false,extra);assert.ok(e.googleIssues.length,extra);assert.equal((await f.call('list')).value.events.length,0);}const f=await googleFixture('Freigabe: Ja','Beliebiger Titel');assert.equal((await f.call('list',{},null,true)).value.events[0].approved,true);});
test('Google-INFO bleibt funktionslos; Unterricht und Ausschusssitzung werden aus dem Titel erkannt',async()=>{const f=await googleFixture('Terminart: Unterricht\nGruppe: Atemschutz\nFreigabe: Ja','INFO: Geräteprüfung'),info=(await f.call('list',{},null,true)).value.events[0];assert.equal(info.kind,'info');assert.equal(info.approved,false);assert.equal(info.infoVisible,false);assert.equal((await f.call('list')).value.events.length,0);for(const title of ['Unterricht Funk','Ausschusssitzung']){const f=await googleFixture('Freigabe: Ja',title),e=(await f.call('list',{},null,true)).value.events[0];assert.equal(e.attendanceType,title.startsWith('Unterricht')?'Unterricht':'Ausschuss Sitzung');assert.equal(e.approved,true);}});
test('Manuelle Webseiten-Ausnahmen bleiben erhalten; Google-Übernahme ist ausdrücklich und versioniert',async()=>{const f=await googleFixture('Terminart: Unterricht\nGruppe: Atemschutz\nKleidung: Uniform\nFreigabe: Nein','Unterricht Funk',true);let cal=(await f.call('list',{},null,true)).value,e=cal.events[0];assert.equal(e.googleManaged,false);assert.equal(e.approved,true);assert.equal(e.attendanceType,'Allgemeine Probe');assert.equal((await f.call('classify',{eventId:e.id,kind:'probe',approved:true,followGoogle:true,expectedVersion:cal.rulesVersion+1,expectedGroupsVersion:cal.groupsVersion},null,true)).status,409);assert.equal((await f.call('classify',{eventId:e.id,kind:'probe',approved:true,followGoogle:true,expectedVersion:cal.rulesVersion,expectedGroupsVersion:cal.groupsVersion},null,true)).value.googleManaged,true);e=(await f.call('list',{},null,true)).value.events[0];assert.equal(e.approved,false);assert.equal(e.attendanceType,'Unterricht');assert.equal(e.clothing,'Uniform');assert.equal(e.googleManaged,true);});

test('Google-Farbanbindung ist geschützt, verschlüsselt und übernimmt ausschließlich passende Farben',async()=>{const f=await googleFixture('Terminart: Sonderprobe\nGruppe: Atemschutz\nFreigabe: Ja'),endpoint='https://script.google.com/macros/s/test-bridge-id1234567890123456/exec',secret='test-colour-key-'.padEnd(64,'x'),state=(await f.call('google-colors',{},null,true)).value;assert.equal(state.configured,false);assert.equal((await f.call('google-colors')).status,404);assert.equal((await f.call('google-colors',{enabled:true,endpoint:'https://example.com/exec',secret,expectedVersion:state.version},null,true)).status,400);const saved=await f.call('google-colors',{enabled:true,endpoint,secret,expectedVersion:state.version},null,true);assert.equal(saved.status,200);assert.ok(!JSON.stringify(saved.value).includes(secret));assert.ok(!f.sql.prepare('SELECT payload FROM portal_config').get().payload.includes(secret));assert.ok(!JSON.stringify((await f.call('config',{},null,true)).value).includes(secret));const prior=f.c.fetch;let calls=0;f.c.fetch=async(url,options)=>{if(url!==endpoint)return prior(url,options);calls++;assert.equal(JSON.parse(options.body).secret,secret);return new Response(JSON.stringify({version:1,calendarId:'test-calendar',events:[{uid:'test-event',start:f.start,color:'#F4511E',recipientIds:['member-5']},{uid:'other-event',start:f.start,color:'#112233'}]}));};let e=(await f.call('list',{},null,true)).value.events[0];assert.equal(e.googleColor,'#F4511E');assert.equal(f.c.CalendarPresentation.style(e).accent,'#F4511E');assert.deepEqual(e.recipientIds,['member-1','member-2']);await f.call('list',{},null,true);assert.equal(calls,1,'cached optional colour lookup');f.clock.now+=310000;f.c.fetch=async url=>{if(url===endpoint)throw Error('offline');return prior(url);};const fallback=(await f.call('list',{},null,true)).value;assert.equal(fallback.googleColorStatus,'fallback');assert.equal(fallback.events[0].googleColor,undefined);assert.equal(fallback.events[0].approved,true);assert.deepEqual(fallback.events[0].recipientIds,['member-1','member-2']);});
test('Google-Farben ändern keine Terminartregeln; Apps Script liefert weder Namen noch Beschreibungen',()=>{const fs=require('node:fs'),vm=require('node:vm'),values={H2O_SECRET:'test-secret-'.padEnd(64,'x'),H2O_CALENDAR_ID:'test-calendar'},c=vm.createContext({PropertiesService:{getScriptProperties:()=>({getProperty:key=>values[key]})},ContentService:{MimeType:{JSON:'json'},createTextOutput:text=>({text,setMimeType(){return this;}})},Calendar:{Colors:{get:()=>({calendar:{},event:{1:{background:'#111111'}}})},Calendars:{get:()=>({labelProperties:{eventLabels:[{id:'custom',backgroundColor:'#123456'}]}})},CalendarList:{get:()=>({backgroundColor:'#333333'})},Events:{list:()=>({items:[{iCalUID:'test-event',summary:'Privater Titel',description:'Privater Text',eventLabelId:'custom',start:{date:'2026-06-16'}}]})}}});vm.runInContext(fs.readFileSync('docs/google-calendar-colors/Code.gs','utf8'),c);const run=secret=>JSON.parse(c.doPost({postData:{contents:JSON.stringify({secret,calendarId:'test-calendar',from:'2026-01-01',to:'2027-01-01'})}}).text);assert.ok(run('wrong').error);const data=run(values.H2O_SECRET);assert.equal(data.events[0].color,'#123456');assert.equal(data.events[0].day,'2026-06-16');assert.ok(!JSON.stringify(data).includes('Privater'));assert.deepEqual(Object.keys(data.events[0]).sort(),['color','day','uid']);const manifest=JSON.parse(fs.readFileSync('docs/google-calendar-colors/appsscript.json'));assert.deepEqual(manifest.oauthScopes,['https://www.googleapis.com/auth/calendar.readonly']);});

test('Mehrere Google-Gruppen benötigen vollständige Namen und Semikolon; unklare Verknüpfungen geben niemanden frei',async()=>{const invalid=await googleFixture('Terminart: Sonderprobe\nGruppe: GF und Ausschuss\nFreigabe: Ja','Sonderprobe GF + Ausschuss'),bad=(await invalid.call('list',{},null,true)).value.events[0];assert.equal(bad.approved,false);assert.deepEqual(bad.recipientIds,[]);const valid=await googleFixture('Terminart: Sonderprobe\nGruppen: Gruppenführer; Ausschuss\nFreigabe: Ja','Sonderprobe GF + Ausschuss'),good=(await valid.call('list',{},null,true)).value.events[0];assert.equal(good.approved,true);assert.deepEqual(good.recipientIds,['member-1','member-3']);});


test('Mobile Google-Termine ohne Steuerzeilen sind für Alle aktiven Mitglieder freigegeben; Alter und Gäste bleiben ausgenommen',async()=>{
 const f=await googleFixture('', 'Probe mit Emmendingen');
 await f.call('roster',{members:f.people.map((p,i)=>({id:p.memberId,name:'Testperson '+(i+1),leader:i===0,ageDepartment:i===3,fitnessTrainer:i===4}))},null,true);
 const e=(await f.call('list',{},null,true)).value.events[0];
 assert.equal(e.approved,true);assert.equal(e.sessionType,'Probe');assert.equal(e.title,'Probe mit Emmendingen');
 assert.deepEqual(e.recipientIds,['member-1','member-2','member-3']);assert.deepEqual(e.groupIds,['active']);
 assert.equal((await f.call('list',{},f.people[3])).value.events.length,0);
 assert.equal((await f.call('list',{},f.people[4])).value.events.length,0);
 assert.equal((await f.call('reply',{eventId:e.id,status:'yes',expectedVersion:0,requestId:crypto.randomUUID()},f.people[4])).status,404);
});
test('Mobile Standardfreigabe respektiert Nein, explizite Gruppen, fehlerhafte Angaben und lokale Ausnahmen',async()=>{
 for(const [description,approved,ids] of [
  ['Freigabe: Nein',false,['member-1','member-2','member-3','member-4','member-5']],
  ['Gruppen: Atemschutz',true,['member-1','member-2']],
  ['Gruppen: Unbekannt',false,[]],
  ['Freigabe: vielleicht',false,['member-1','member-2','member-3','member-4','member-5']]
 ]){const f=await googleFixture(description),e=(await f.call('list',{},null,true)).value.events[0];assert.equal(e.approved,approved,description);assert.deepEqual(e.recipientIds,ids,description);}
 const f=await googleFixture('', 'Sonderprobe Atemschutz',true),e=(await f.call('list',{},null,true)).value.events[0];assert.deepEqual(e.recipientIds,['member-3']);
});
test('Mobile Vorgabe erweitert keine deaktivierte Aktivengruppe und gibt ohne Mitgliederstand niemanden frei',async()=>{
 for(const missing of ['roster','active']){
  const f=await googleFixture('');
  if(missing==='roster')f.sql.prepare('DELETE FROM portal_roster').run();
  else {const state=(await f.call('groups',{},null,true)).value;await f.call('groups',{groups:state.groups.map(group=>({...group,enabled:group.source==='active'?false:group.enabled})),expectedVersion:state.version},null,true);}
  const e=(await f.call('list',{},null,true)).value.events[0];assert.equal(e.approved,false,missing);assert.deepEqual(e.recipientIds,[],missing);
 }
});
