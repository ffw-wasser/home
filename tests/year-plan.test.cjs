const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {fixture,berlinYear}=require('./helpers/portal-fixture.cjs');
const ics=items=>'BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'+items.join('\r\n')+'\r\nEND:VCALENDAR\r\n';
const event=(id,date,title,extra='')=>`BEGIN:VEVENT\r\nUID:${id}\r\nDTSTART;VALUE=DATE:${date}\r\nDTEND;VALUE=DATE:${date.slice(0,6)+String(Number(date.slice(6))+1).padStart(2,'0')}\r\nSUMMARY:${title}\r\n${extra}\r\nEND:VEVENT`;
test('Jahresabruf enthält vergangene Monate und Serien, verändert weder Arbeitskalender noch Geburtstagsmarker',async()=>{
 const f=await fixture({now:Date.parse('2026-10-23T10:00:00Z')});
 f.raw(ics([event('past','20260102','Probe Januar'),event('birthday','20260202','Geburtstag Testperson'),event('annual','20260302','Probe Serie','RRULE:FREQ=MONTHLY;COUNT=10')]));
 const before=f.sql.prepare('SELECT * FROM portal_calendar').get(),markers=f.sql.prepare('SELECT COUNT(*) n FROM portal_birthdays').get().n;
 const annual=await f.call('year',{year:2026},null,true);assert.equal(annual.status,200);assert.equal(annual.value.year,2026);assert.equal(annual.value.events.length,12);assert(annual.value.events.some(e=>e.title==='Probe Januar'));assert(annual.value.events.some(e=>e.kind==='birthday'));
 assert.deepEqual(f.sql.prepare('SELECT * FROM portal_calendar').get(),before);assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM portal_birthdays').get().n,markers);
 assert.equal((await f.call('year',{year:1999},null,true)).status,400);assert.equal((await f.call('year',{year:2026.5},null,true)).status,400);
});
test('Öffentliche Jahresansicht veröffentlicht keine Geburtstage, Namen, Orte, Zuordnungen oder private URLs',async()=>{
 const f=await fixture({now:Date.parse('2026-12-30T23:40:00Z')});assert.equal(berlinYear(f.start),2027);const normal=(await f.call('list',{},null,true)).value.events[0];
 const before=f.sql.prepare('SELECT * FROM portal_calendar').get();
 const response=await f.c.worker.fetch(new Request('https://test.example/calendar/public?year='+berlinYear(f.start)),f.env);
 assert.equal(response.status,200);const data=await response.json();assert(data.events.length>0);assert(data.events.every(e=>e.kind==='probe'&&['Probe','Sonderprobe'].includes(e.title)));assert.equal(JSON.stringify(data).includes(normal.title),false);
 for(const e of data.events)for(const key of ['memberId','seriesId','location','clothing','recipientIds','calendarUrl','automaticRecipientIds'])assert.equal(e[key],undefined);
 assert.match(response.headers.get('Cache-Control'),/no-store/);assert.deepEqual(f.sql.prepare('SELECT * FROM portal_calendar').get(),before);
 const denied=await f.c.worker.fetch(new Request('https://test.example/admin/portal/year',{method:'POST',headers:{Authorization:'Bearer invalid','Content-Type':'application/json'},body:JSON.stringify({year:2026,source:'test-source'})}),f.env);assert.equal(denied.status,401);
 assert.equal((await f.call('year',{year:2026,source:'wrong-source'},null,true)).status,409);
});
test('Jahresprojektion berücksichtigt Berliner Jahresgrenzen, Serienausnahmen und exklusive Ganztagsenden',()=>{
 const c=vm.createContext({Intl,Date});vm.runInContext(fs.readFileSync('js/vendor/ical.js','utf8'),c);vm.runInContext(fs.readFileSync('js/features/portal/calendar-model.js','utf8'),c);
 const raw=ics(['BEGIN:VEVENT\r\nUID:berlin\r\nDTSTART:20251231T233000Z\r\nDTEND:20260101T003000Z\r\nSUMMARY:Probe Jahreswechsel\r\nEND:VEVENT',event('series','20260105','Probe Serie','RRULE:FREQ=MONTHLY;COUNT=3\r\nEXDATE;VALUE=DATE:20260205'),event('outside','20270102','Außerhalb')]);
 const result=c.PortalCalendar.parse(raw,Date.parse('2026-10-23T00:00:00Z'),{from:Date.parse('2026-01-01T00:00:00+01:00'),to:Date.parse('2027-01-01T00:00:00+01:00')});
 assert.equal(result.length,3);assert(result.some(e=>e.title==='Probe Jahreswechsel'));assert.equal(result.filter(e=>e.title==='Probe Serie').length,2);assert.equal(result.filter(e=>e.allDay)[0].end-result.filter(e=>e.allDay)[0].start,86400000);
});
test('Ferien schließen beide Grenztage ein, laufen über den Jahreswechsel und weisen fehlende Jahre aus',()=>{
 const c=vm.createContext({});vm.runInContext(fs.readFileSync('js/features/portal/school-holidays.js','utf8'),c);const h=c.SchoolHolidays;
 assert.equal(h.forDay('2026-01-05')[0].name,'Weihnachtsferien');assert.equal(h.forDay('2026-01-06').length,0);assert.equal(h.forDay('2027-01-09')[0].name,'Weihnachtsferien');assert.equal(h.forDay('2027-01-10').length,0);assert.equal(h.complete(2026),true);assert.equal(h.complete(2030),false);
});

test('Baden-Württemberg: zwölf gesetzliche Feiertage, feste Tage und Osterverschiebung',()=>{
 const c=vm.createContext({});vm.runInContext(fs.readFileSync('js/features/portal/public-holidays.js','utf8'),c);const h=c.PublicHolidays;
 const dates=year=>Object.fromEntries(h.forYear(year).map(p=>[p.name,p.date]));
 assert.equal(h.forYear(2026).length,12);assert.equal(dates(2026)['Heilige Drei Könige'],'2026-01-06');
 for(const [name,date] of [['Karfreitag','2026-04-03'],['Ostermontag','2026-04-06'],['Christi Himmelfahrt','2026-05-14'],['Pfingstmontag','2026-05-25'],['Fronleichnam','2026-06-04']])assert.equal(dates(2026)[name],date);
 assert.equal(dates(2027)['Karfreitag'],'2027-03-26');assert.equal(dates(2038)['Ostermontag'],'2038-04-26');assert.equal(h.forDay('2026-11-01')[0].name,'Allerheiligen');assert.equal(h.forDay('2026-08-15').length,0);
 for(let year=2000;year<=2100;year++){const items=h.forYear(year);assert.equal(items.length,12);assert(new Set(items.map(p=>p.date)).size>=11);assert(items.every(p=>Number.isFinite(Date.parse(p.date))&&p.date.startsWith(year+'-')));}
 assert.equal(h.forDay('2008-05-01').length,2,'Ascension can coincide with Labour Day');
 assert.equal(h.forYear(1999).length,0);assert.equal(h.forYear(2026.5).length,0);
});
test('Persönlicher Jahresplan wahrt Empfängergrenzen und zeigt ausschließlich den eigenen Geburtstag',async()=>{
 const f=await fixture({now:Date.parse('2026-06-15T12:00:00Z')});
 f.raw(ics([event('allowed','20260620','Probe Allgemein'),event('restricted','20260710','Probe Vertraulich'),event('unapproved','20260801','Probe Noch nicht freigegeben').replace('END:VEVENT','DESCRIPTION:Freigabe: Nein\r\nEND:VEVENT'),event('own-birthday','20260910','Geburtstag Eigene Testperson'),event('other-birthday','20260911','Geburtstag Andere Testperson')]));
 f.clock.now+=301000;await f.c.PortalService.scheduled(f.env);
 for(const [title,kind,memberId,recipientIds] of [['Probe Allgemein','probe',null,null],['Probe Vertraulich','probe',null,[f.people[1].memberId]],['Geburtstag Eigene Testperson','birthday',f.people[0].memberId],['Geburtstag Andere Testperson','birthday',f.people[1].memberId]]){
  const cal=(await f.call('list',{},null,true)).value,e=cal.events.find(e=>e.title===title);
  assert.equal((await f.call('classify',{eventId:e.id,kind,approved:kind==='probe',memberId,expectedVersion:cal.rulesVersion,...(kind==='probe'?{recipientIds}:{})},null,true)).status,200);
 }
 const full=await f.call('year',{year:2026},null,true);assert.equal(full.status,200);assert.deepEqual(full.value.events.map(e=>e.title),['Probe Allgemein','Probe Vertraulich','Probe Noch nicht freigegeben','Geburtstag Eigene Testperson','Geburtstag Andere Testperson'],'Gerätehaus projection contains all appointments and birthdays');
 const response=await f.call('year',{year:2026});assert.equal(response.status,200);assert.deepEqual(response.value.events.map(e=>e.title),['Probe Allgemein','Dein Geburtstag']);
 for(const e of response.value.events)for(const key of ['memberId','seriesId','recipientIds','automaticRecipientIds','recipientMode','groupIds'])assert.equal(e[key],undefined);
 const other=await f.call('year',{year:2026},f.people[1]);assert.deepEqual(other.value.events.map(e=>e.title),['Probe Allgemein','Probe Vertraulich','Dein Geburtstag']);
 assert.equal((await f.call('year',{year:2026}, {...f.people[0],testToken:'invalid'})).status,401);
 f.sql.prepare('DELETE FROM portal_roster').run();assert.equal((await f.call('year',{year:2026})).status,403);
});

test('Fastnacht und Zeitumstellung sind jahresabhängige Kalenderhinweise, keine gesetzlichen Feiertage',()=>{
 const c=vm.createContext({});vm.runInContext(fs.readFileSync('js/features/portal/public-holidays.js','utf8'),c);const h=c.PublicHolidays;
 const dates=year=>Object.fromEntries(h.observancesForYear(year).map(p=>[p.name,p.date]));
 assert.equal(h.observancesForYear(2027).length,9);
 assert.equal(dates(2027)['Schmutziger Donnerstag'],'2027-02-04');assert.equal(dates(2027).Rosenmontag,'2027-02-08');assert.equal(dates(2027).Aschermittwoch,'2027-02-10');
 assert.equal(dates(2027)['Sommerzeit (+1 Std.)'],'2027-03-28');assert.equal(dates(2027)['Winterzeit (−1 Std.)'],'2027-10-31');
 assert.equal(dates(2026).Rosenmontag,'2026-02-16');assert.equal(h.forDay('2027-02-08').length,0);
});
test('Jahresansicht liefert nur feste Farbgruppen der freigegebenen Termine; keine Gruppen-IDs',async()=>{
 const f=await fixture({now:Date.parse('2026-06-15T12:00Z')});
 const groups=(await f.call('groups',{},null,true)).value;
 for(const [id,name] of [['custom-or','OR'],['custom-seg','SEG'],['custom-abc','ABC']])groups.groups.push({id,name,keywords:[name],source:'manual',memberIds:[f.people[0].memberId],enabled:true,general:false});
 assert.equal((await f.call('groups',{groups:groups.groups,expectedVersion:groups.version},null,true)).status,200);
 f.raw(ics(['BEGIN:VEVENT\r\nUID:or-term\r\nDTSTART:20260616T180000Z\r\nDTEND:20260616T190000Z\r\nSUMMARY:Unterricht\r\nDESCRIPTION:Gruppen: OR; SEG; ABC\r\nEND:VEVENT']));
 const admin=(await f.call('year',{year:2026},null,true)).value,own=(await f.call('year',{year:2026})).value;
 assert.deepEqual(admin.events[0].yearGroups,['or','seg','abc']);assert.deepEqual(own.events[0].yearGroups,['or','seg','abc']);assert.equal(own.events[0].groupIds,undefined);assert.equal(own.events[0].recipientIds,undefined);
 assert.equal((await f.call('year',{year:2026},f.people[1])).value.events.length,0);
});
test('Feuerrot ist die neue Standardfarbe im Jahresplan, gespeicherte Farben bleiben unverändert',async()=>{
 const f=await fixture({now:Date.parse('2026-06-15T12:00Z')});const get=async()=>(await f.call('groups',{},null,true)).value;
 f.raw(ics(['BEGIN:VEVENT\r\nUID:water-red\r\nDTSTART:20260616T180000Z\r\nDTEND:20260616T190000Z\r\nSUMMARY:Probe\r\nEND:VEVENT']));
 const year=async()=> (await f.call('year',{year:2026})).value.events[0];
 assert.deepEqual((await year()).yearGroupColors,[{label:'Abt. Wasser',color:'#A72920'}]);
 let state=await get();state.groups.find(g=>g.id==='active').yearColor='#000000';assert.equal((await f.call('groups',{groups:state.groups,expectedVersion:state.version},null,true)).status,200);
 assert.equal((await year()).yearGroupColors[0].color,'#000000','explicit black is not a default and is preserved');
 state=await get();state.groups.find(g=>g.id==='active').yearColor=null;assert.equal((await f.call('groups',{groups:state.groups,expectedVersion:state.version},null,true)).status,200);
 assert.deepEqual((await year()).yearGroupColors,[{label:'Abt. Wasser',color:'#A72920'}]);
 assert.equal(f.c.CalendarPresentation.yearGroupDesign({name:'OR'}).color,'#86552F');
});
test('Persönliche Terminkarte erhält dieselben Gruppenfarben wie der Jahresplan, ohne Gruppendaten',async()=>{
 const f=await fixture({now:Date.parse('2026-06-15T12:00Z')});const get=async()=>(await f.call('groups',{},null,true)).value;
 let state=await get();for(const [id,name,color] of [['council','Ortschaftsrat','#00AA77'],['seg','SEG','#123456']])state.groups.push({id,name,keywords:[],source:'manual',memberIds:[f.people[0].memberId],enabled:true,general:false,yearColor:color});
 const save=async state=>f.call('groups',{groups:state.groups,expectedVersion:state.version},null,true);assert.equal((await save(state)).status,200);
 f.raw(ics(['BEGIN:VEVENT\r\nUID:or-term\r\nDTSTART:20260616T180000Z\r\nDTEND:20260616T190000Z\r\nSUMMARY:OR Sitzung\r\nDESCRIPTION:Gruppen: Ortschaftsrat; SEG\r\nEND:VEVENT']));
 await f.call('list',{force:true},null,true);
 const member=(await f.call('list',{},f.people[0])).value,annual=(await f.call('year',{year:2026},f.people[0])).value;
 assert.deepEqual(member.events[0].calendarAccentColors,annual.events[0].yearGroupColors.map(g=>g.color));assert.deepEqual(member.events[0].calendarAccentColors,['#00AA77','#123456']);assert.equal(member.yearLegendColors,undefined);
 for(const field of ['yearGroups','yearGroupColors','groupIds','recipientIds'])assert.equal(member.events[0][field],undefined);
 assert.equal((await f.call('list',{},f.people[1])).value.events.length,0);
 state=await get();state.groups.find(g=>g.id==='council').yearColor='#AA00BB';assert.equal((await save(state)).status,200);
 assert.deepEqual((await f.call('list',{},f.people[0])).value.events[0].calendarAccentColors,['#AA00BB','#123456']);
});
test('OR-Legende nutzt die gespeicherte Farbe auch ohne sichtbaren OR-Termin, Titelkürzel bleiben reine Darstellung',async()=>{
 const f=await fixture({now:Date.parse('2026-06-15T12:00Z')});const get=async()=>(await f.call('groups',{},null,true)).value;
 let state=await get();state.groups.push({id:'council',name:'Ortschaftsrat',keywords:[],source:'manual',memberIds:[f.people[0].memberId],enabled:true,general:false,yearColor:'#00aa77'});
 assert.equal((await f.call('groups',{groups:state.groups,expectedVersion:state.version},null,true)).status,200);
 f.raw(ics([event('or-private','20260618','OR Sitzung','DESCRIPTION:Gruppen: Ortschaftsrat'),event('water','20260620','Probe Wasser')]));
 const personal=(await f.call('year',{year:2026},f.people[1])).value;assert.equal(personal.events.some(e=>e.title==='OR Sitzung'),false);assert.equal(personal.yearLegendColors.or,'#00AA77');
 assert.ok(!JSON.stringify(personal.yearLegendColors).includes('Ortschaftsrat'));assert.ok(!JSON.stringify(personal.yearLegendColors).includes('council'));
 assert.equal(f.c.CalendarPresentation.yearLegendStyles(personal.events,false,personal.yearLegendColors).find(g=>g.label==='OR').color,'#00AA77');
 const admin=(await f.call('year',{year:2026},null,true)).value;assert.equal(admin.yearLegendColors.or,'#00AA77');
 const publicResult=await f.c.worker.fetch(new Request('https://test.example/calendar/public?year=2026'),f.env);assert.equal((await publicResult.json()).yearLegendColors,undefined);
 f.raw(ics([event('or-title','20260620','OR Sitzung'),event('water','20260621','Probe Wasser')]));
 const updated=(await f.call('year',{year:2026,force:true},f.people[1])).value,or=updated.events.find(e=>e.title==='OR Sitzung');assert.ok(or);assert.equal(or.canReply,true,'display-only fallback must never change existing recipients');assert.deepEqual(or.yearGroupColors,[{label:'OR',color:'#00AA77'}]);
 assert.deepEqual(updated.events.find(e=>e.title==='Probe Wasser').yearGroupColors,[{label:'Abt. Wasser',color:'#A72920'}]);
 state=await get();state.groups.at(-1).yearColor='#123456';assert.equal((await f.call('groups',{groups:state.groups,expectedVersion:state.version},null,true)).status,200);
 const refreshed=(await f.call('year',{year:2026},f.people[1])).value;assert.equal(refreshed.yearLegendColors.or,'#123456');assert.equal(refreshed.events.find(e=>e.title==='OR Sitzung').yearGroupColors[0].color,'#123456');
});
test('Ortschaftsrat verwendet OR und die konfigurierte Farbe in Jahresplan und Legende',async()=>{
 const f=await fixture({now:Date.parse('2026-06-15T12:00Z')});const get=async()=>(await f.call('groups',{},null,true)).value;
 let state=await get();state.groups.push({id:'council',name:'Ortschaftsrat',keywords:[],source:'manual',memberIds:[f.people[0].memberId],enabled:true,general:false,yearColor:'#00aa77'});
 const save=async state=>f.call('groups',{groups:state.groups,expectedVersion:state.version},null,true);
 assert.equal((await save(state)).status,200);state=await get();assert.equal(state.yearAbbreviationVersion,1);assert.equal(state.groups.at(-1).yearColor,'#00AA77');
 f.raw(ics(['BEGIN:VEVENT\r\nUID:or-term\r\nDTSTART:20260616T180000Z\r\nDTEND:20260616T190000Z\r\nSUMMARY:OR Sitzung\r\nDESCRIPTION:Gruppen: Ortschaftsrat\r\nEND:VEVENT']));
 const year=async()=> (await f.call('year',{year:2026})).value.events[0];
 let entry=await year();assert.deepEqual(entry.yearGroups,['or']);assert.deepEqual(entry.yearGroupColors,[{label:'OR',color:'#00AA77'}]);
 const legend=f.c.CalendarPresentation.yearLegendStyles([entry],false);assert.equal(legend.filter(g=>g.label==='OR').length,1);assert.equal(legend.find(g=>g.label==='OR').color,'#00AA77');assert.equal(legend.some(g=>g.label==='Ortschaftsrat'),false);
 assert.equal((await f.call('year',{year:2026},f.people[1])).value.events.length,0);
 state.groups.at(-1).yearAbbreviation='Rat';assert.equal((await save(state)).status,200);state=await get();assert.equal(state.groups.at(-1).yearAbbreviation,'Rat');entry=await year();assert.deepEqual(entry.yearGroupColors,[{label:'Rat',color:'#00AA77',paletteKey:'or'}]);assert.equal(f.c.CalendarPresentation.yearLegendStyles([entry],false).some(g=>g.label==='OR'),false);
 delete state.groups.at(-1).yearAbbreviation;assert.equal((await save(state)).status,200);state=await get();assert.equal(state.groups.at(-1).yearAbbreviation,'Rat','legacy UI preserves abbreviation');
 assert.equal(state.groups.at(-1).name,'Ortschaftsrat');assert.deepEqual(state.groups.at(-1).memberIds,[f.people[0].memberId]);
 for(const invalid of ['<OR>','x'.repeat(17),'\u007fOR']){state.groups.at(-1).yearAbbreviation=invalid;assert.equal((await save(state)).status,400);}
 state=await get();state.groups.at(-1).yearAbbreviation=null;state.groups.at(-1).yearColor=null;assert.equal((await save(state)).status,200);assert.deepEqual((await year()).yearGroupColors,[{label:'OR',color:'#86552F'}]);
});
test('Eigene Gruppenfarbe: nur Verwaltung speichert, alte Clients behalten Farbe, persönliche Jahresansicht erhält sichtbare Farbe',async()=>{
 const f=await fixture({now:Date.parse('2026-06-15T12:00Z')});const get=async()=>(await f.call('groups',{},null,true)).value;
 let state=await get();state.groups.push({id:'custom-or',name:'OR',keywords:['OR'],source:'manual',memberIds:[f.people[0].memberId],enabled:true,general:false,yearColor:'#aa00bb'});
 const save=async state=>f.call('groups',{groups:state.groups,expectedVersion:state.version},null,true);
 assert.equal((await save(state)).status,200);state=await get();assert.equal(state.yearColorVersion,1);assert.equal(state.groups.at(-1).yearColor,'#AA00BB');
 delete state.groups.at(-1).yearColor;assert.equal((await save(state)).status,200);state=await get();assert.equal(state.groups.at(-1).yearColor,'#AA00BB','old UI must not discard color');
 state.groups.at(-1).yearColor='not-a-color';assert.equal((await save(state)).status,400);
 f.raw(ics(['BEGIN:VEVENT\r\nUID:or-term\r\nDTSTART:20260616T180000Z\r\nDTEND:20260616T190000Z\r\nSUMMARY:Übung OR\r\nDESCRIPTION:Gruppe: OR\r\nEND:VEVENT']));
 const own=(await f.call('year',{year:2026})).value;assert.deepEqual(own.events[0].yearGroupColors,[{label:'OR',color:'#AA00BB'}]);assert.equal((await f.call('year',{year:2026},f.people[1])).value.events.length,0);
 state=await get();state.groups.at(-1).yearColor=null;assert.equal((await save(state)).status,200);
 const reverted=(await f.call('year',{year:2026})).value;assert.deepEqual(reverted.events[0].yearGroupColors,[{label:'OR',color:'#86552F'}]);
});
test('Gruppensichtbarkeit filtert nur Jahresplan und PDF, Fitness standardmäßig verborgen',async()=>{
 const f=await fixture({now:Date.parse('2026-06-15T12:00Z')});const get=async()=>(await f.call('groups',{},null,true)).value;
 const save=async state=>f.call('groups',{groups:state.groups,expectedVersion:state.version},null,true);
 let state=await get();assert.equal(state.yearVisibilityVersion,1);
 const fitness=state.groups.find(g=>g.id==='fitness');fitness.memberIds=[f.people[0].memberId];
 state.groups.push({id:'council',name:'Ortschaftsrat',keywords:[],source:'manual',memberIds:[f.people[0].memberId],enabled:true,general:false,yearPlanVisible:false});
 assert.equal((await save(state)).status,200);
 f.raw(ics([event('fitness','20260618','Indoor Cycling','DESCRIPTION:Terminart: Fitness\\nGruppe: Fitness'),event('legacy','20260619','Fitness Training'),event('water','20260620','Probe Wasser'),event('mixed','20260621','Probe Gemeinsam','DESCRIPTION:Gruppen: Fitness; Alle aktiven Mitglieder'),event('or','20260622','OR Sitzung','DESCRIPTION:Gruppe: Ortschaftsrat')]));
 await f.call('list',{force:true},null,true);
 const adminYear=async()=>(await f.call('year',{year:2026},null,true)).value,ownYear=async()=>(await f.call('year',{year:2026})).value;
 for(const plan of [await adminYear(),await ownYear()]){
  assert.deepEqual(plan.events.map(e=>e.title),['Probe Wasser','Probe Gemeinsam']);
  assert.deepEqual(plan.events[1].yearGroups,['wasser']);
  assert.equal(plan.yearLegendColors.fitness,null);assert.equal(plan.yearLegendColors.or,null);
  assert.equal(f.c.CalendarPresentation.yearLegendStyles(plan.events,false,plan.yearLegendColors).some(g=>['OR','Fitness'].includes(g.label)),false);
 }
 const agenda=(await f.call('year',{year:2026,view:'agenda'},null,true)).value;assert.ok(agenda.events.some(e=>e.title==='Indoor Cycling'));assert.ok(agenda.events.some(e=>e.title==='OR Sitzung'));
 const normal=(await f.call('list')).value;assert.ok(normal.events.some(e=>e.title==='Indoor Cycling'&&e.canReply));assert.ok(normal.events.some(e=>e.title==='OR Sitzung'));
 assert.equal((await f.call('fitness-statistics',{year:2026},null,true)).value.totals.offered,2,'fitness statistics are unaffected');
 state=await get();state.groups.find(g=>g.id==='fitness').yearPlanVisible=true;assert.equal((await save(state)).status,200);
 assert.ok((await ownYear()).events.some(e=>e.title==='Indoor Cycling'),'settings take effect even with cached raw calendar');
 state=await get();delete state.groups.find(g=>g.id==='fitness').yearPlanVisible;assert.equal((await save(state)).status,200);assert.equal((await get()).groups.find(g=>g.id==='fitness').yearPlanVisible,true,'old client keeps explicit preference');
 state=await get();state.groups.find(g=>g.id==='fitness').yearPlanVisible='false';assert.equal((await save(state)).status,400);
 state=await get();state.groups.find(g=>g.id==='fitness').yearPlanVisible=false;assert.equal((await save(state)).status,200);
 assert.equal((await ownYear()).events.some(e=>e.title==='Indoor Cycling'),false);
 assert.equal((await f.call('groups',{},f.people[0])).status,404);
});

test('Alte jährliche Geburtstage benötigen nur einen Zeitzonenformatierer und behalten Schaltjahre',()=>{
 let constructed=0;const c=vm.createContext({Date,Intl:{DateTimeFormat:class extends Intl.DateTimeFormat{constructor(...args){super(...args);constructed++;}}}});
 for(const file of ['js/vendor/ical.js','js/features/portal/calendar-model.js'])vm.runInContext(fs.readFileSync(file,'utf8'),c);
 const entries=Array.from({length:80},(_,i)=>event('old-'+i,'1960'+String(i%12+1).padStart(2,'0')+String(i%27+1).padStart(2,'0'),'Geburtstag Testperson '+i,'RRULE:FREQ=YEARLY'));
 entries.push('BEGIN:VEVENT\r\nUID:leap\r\nDTSTART;VALUE=DATE:19600229\r\nDURATION:P1D\r\nRRULE:FREQ=YEARLY\r\nSUMMARY:Geburtstag Schalttag\r\nEND:VEVENT');
 const raw=ics(entries),range=year=>({from:Date.parse(year+'-01-01T00:00:00+01:00'),to:Date.parse((year+1)+'-01-01T00:00:00+01:00')});
 const normal=c.PortalCalendar.parse(raw,Date.now(),range(2026));assert.equal(normal.length,81);assert.equal(constructed,1);assert.equal(new Date(normal.find(e=>e.title==='Geburtstag Schalttag').start).toISOString(),'2026-02-28T23:00:00.000Z');
 const leap=c.PortalCalendar.parse(raw,Date.now(),range(2028));assert.equal(leap.length,81);assert.equal(constructed,1);assert.equal(new Date(leap.find(e=>e.title==='Geburtstag Schalttag').start).toISOString(),'2028-02-28T23:00:00.000Z');
 const counted=c.PortalCalendar.parse(ics([event('counted','19600102','Begrenzte Serie','RRULE:FREQ=YEARLY;COUNT=3')]),Date.now(),range(2026));assert.equal(counted.length,0,'COUNT must not restart near the requested year');
});

test('Jahresprojektionen werden geteilt, verschlüsselt gespeichert und nach Neustart ohne Google neu gelesen',async()=>{
 const f=await fixture({now:Date.parse('2026-06-15T12:00Z')});f.raw(ics([event('annual','20260102','Probe Jahrescache')]));const before=f.calendarFetches();
 const result=await Promise.all([f.call('year',{year:2026},null,true),f.call('year',{year:2026},null,true)]);assert(result.every(r=>r.status===200));assert.equal(f.calendarFetches(),before+1);
 const row=f.sql.prepare('SELECT * FROM portal_calendar_year WHERE year=2026').get();assert.ok(row);assert.ok(!row.payload.includes('Probe Jahrescache'));
 const coldEnv={...f.env,DB:{...f.DB}},response=await f.c.worker.fetch(new Request('https://test.example/admin/portal/year',{method:'POST',headers:{Authorization:'Bearer '+f.env.ADMIN_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({source:'test-source',year:2026})}),coldEnv);
 assert.equal(response.status,200);assert.equal((await response.json()).events[0].title,'Probe Jahrescache');assert.equal(f.calendarFetches(),before+1);
 f.clock.now+=301000;f.offline(true);const stale=await f.call('year',{year:2026},null,true);assert.equal(stale.status,200);assert.equal(stale.value.stale,true);assert.equal(stale.value.events[0].title,'Probe Jahrescache');
});

test('Auch mit Jahrescache werden geänderte Empfänger sofort angewendet; andere Kalenderquellen erhalten keinen alten Plan',async()=>{
 const f=await fixture({now:Date.parse('2026-06-15T12:00Z')}),id=(await f.call('list',{},null,true)).value.events[0].id;
 assert.equal((await f.call('year',{year:2026})).value.events.length,1);const before=f.calendarFetches(),cal=(await f.call('list',{},null,true)).value;
 assert.equal((await f.call('classify',{eventId:id,kind:'probe',approved:true,recipientIds:[f.people[1].memberId],expectedVersion:cal.rulesVersion},null,true)).status,200);
 assert.equal((await f.call('year',{year:2026})).value.events.length,0);assert.equal((await f.call('year',{year:2026},f.people[1])).value.events.length,1);assert.equal(f.calendarFetches(),before);
 const configRow=f.sql.prepare('SELECT * FROM portal_config WHERE id=1').get(),config=await f.L.open(f.env,configRow.payload,'portal-config');config.calendarUrl='https://calendar.google.com/calendar/ical/other-test-calendar/public/basic.ics';f.sql.prepare('UPDATE portal_config SET payload=? WHERE id=1').run(await f.L.seal(f.env,config,'portal-config'));f.offline(true);
 assert.equal((await f.call('year',{year:2026},null,true)).status,503,'a snapshot from a different Google source must never be returned');
 const jobs=[];assert.equal((await f.call('year',{year:2026,background:true},null,true,{waitUntil:job=>jobs.push(job)})).status,503,'fast loading must not return a different source either');await Promise.all(jobs);
});

async function withoutGoogleWait(promise){
 let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Kalender wartet auf den absichtlich angehaltenen Google-Abruf.')),2000);})]);}finally{clearTimeout(timer);}
}
test('Hauptkalender zeigt abgelaufenen verschlüsselten Jahresstand auch nach Neustart vor Google und übernimmt aktuelle Regeln',async()=>{
 const f=await fixture({now:Date.parse('2026-06-15T12:00Z')}),warm=(await f.call('year',{year:2026},null,true)).value,id=warm.events[0].id;
 const rulesRow=f.sql.prepare('SELECT * FROM portal_rules WHERE id=1').get(),rules=await f.L.open(f.env,rulesRow.payload,'portal-rules');rules[id].approved=false;f.sql.prepare('UPDATE portal_rules SET payload=?,version=version+1 WHERE id=1').run(await f.L.seal(f.env,rules,'portal-rules'));
 f.clock.now+=301000;f.raw(ics([event('new','20260616','Probe Neu')]));
 let release,googleCalls=0;const gate=new Promise(resolve=>release=resolve),fetch=f.c.fetch,jobs=[],ctx={waitUntil:job=>jobs.push(job)},env={...f.env,DB:{...f.DB}};
 f.c.fetch=async(url,options)=>{if(String(url).startsWith('https://calendar.google.com/')){googleCalls++;await gate;}return fetch(url,options);};
 const read=async background=>{const response=await f.c.worker.fetch(new Request('https://test.example/admin/portal/year',{method:'POST',headers:{Authorization:'Bearer '+f.env.ADMIN_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({source:'test-source',year:2026,background})}),env,ctx);return {status:response.status,value:await response.json()};};
 try{
  const quick=await withoutGoogleWait(read(true));assert.equal(quick.status,200);assert.equal(quick.value.stale,true);assert.equal(quick.value.refreshing,true);assert.equal(quick.value.fetchedAt,warm.fetchedAt);assert.equal(quick.value.events[0].title,warm.events[0].title);assert.equal(quick.value.events[0].approved,false,'revoked approval applies to the cached raw snapshot immediately');assert.equal(jobs.length,1);assert.equal(googleCalls,1);
  let completed=false;const current=read(false).then(result=>{completed=true;return result;});await new Promise(setImmediate);assert.equal(completed,false,'the joined refresh waits without blocking the initial snapshot');release();const fresh=await current;assert.equal(fresh.status,200);assert.equal(fresh.value.stale,false);assert.equal(fresh.value.events[0].title,'Probe Neu');assert.equal(googleCalls,1,'the foreground refresh joins the existing import');
 }finally{release();await Promise.all(jobs);}
});
test('Optionale Google-Farben halten den Hauptkalender auch bei kaltem Farbcache nicht auf',async()=>{
 const f=await fixture({now:Date.parse('2026-06-15T12:00Z')});await f.call('year',{year:2026},null,true);
 const row=f.sql.prepare('SELECT * FROM portal_config WHERE id=1').get(),config=await f.L.open(f.env,row.payload,'portal-config');config.googleColorBridge={endpoint:'https://script.google.com/macros/s/'+'a'.repeat(25)+'/exec',secret:'s'.repeat(32)};f.sql.prepare('UPDATE portal_config SET payload=? WHERE id=1').run(await f.L.seal(f.env,config,'portal-config'));
 let release,bridgeCalls=0;const gate=new Promise(resolve=>release=resolve),fetch=f.c.fetch,jobs=[];f.c.fetch=async(url,options)=>{if(String(url).startsWith('https://script.google.com/')){bridgeCalls++;await gate;throw Error('Synthetischer Farbfehler');}return fetch(url,options);};
 try{const result=await withoutGoogleWait(f.call('year',{year:2026,background:true},null,true,{waitUntil:job=>jobs.push(job)}));assert.equal(result.status,200);assert(result.value.events.length>0);assert.equal(result.value.googleColorStatus,'fallback');assert.equal(bridgeCalls,1);assert.equal(jobs.length,1);}finally{release();await Promise.all(jobs);}
});

test('Verschiedene Jahre teilen denselben Google-Download und lesen Regeln weiterhin aktuell',async()=>{
 const f=await fixture({now:Date.parse('2026-06-15T12:00Z')});
 f.raw(ics([2025,2026,2027,2028].map(year=>event('year-'+year,year+'0602','Probe '+year))));
 const before=f.calendarFetches();
 const results=await Promise.all([2025,2026].map(year=>f.call('year',{year},null,true)));
 for(let i=0;i<results.length;i++){assert.equal(results[i].status,200);assert.equal(results[i].value.events[0].title,'Probe '+(2025+i));}
 assert.equal(f.calendarFetches(),before+1,'two annual projections download the full ICS once');
 assert.equal((await f.call('year',{year:2027},null,true)).value.events[0].title,'Probe 2027');
 assert.equal(f.calendarFetches(),before+1,'a quick year switch reuses the same source');
 f.clock.now+=61000;
 assert.equal((await f.call('year',{year:2028},null,true)).value.events[0].title,'Probe 2028');
 assert.equal(f.calendarFetches(),before+2,'raw source expires after one minute');
});

test('Persönlicher Jahresplan liefert den erlaubten gespeicherten Stand vor Google und lädt frisch nach',async()=>{
 const f=await fixture({now:Date.parse('2026-06-15T12:00Z')}),warm=(await f.call('year',{year:2026})).value;
 f.clock.now+=301000;f.raw(ics([event('new','20260616','Probe Neu')]));
 const rulesRow=f.sql.prepare('SELECT * FROM portal_rules WHERE id=1').get(),rules=await f.L.open(f.env,rulesRow.payload,'portal-rules');
 rules[warm.events[0].id].approved=false;
 f.sql.prepare('UPDATE portal_rules SET payload=?,version=version+1 WHERE id=1').run(await f.L.seal(f.env,rules,'portal-rules'));
 let release,calls=0;const gate=new Promise(resolve=>release=resolve),fetch=f.c.fetch,jobs=[];
 f.c.fetch=async(url,options)=>{if(String(url).startsWith('https://calendar.google.com/')){calls++;await gate;}return fetch(url,options);};
 try{
  const quick=await withoutGoogleWait(f.call('year',{year:2026,background:true},f.people[0],false,{waitUntil:job=>jobs.push(job)}));
  assert.equal(quick.status,200);assert.equal(quick.value.refreshing,true);assert.equal(quick.value.stale,true);
  assert.equal(quick.value.events.length,0,'revoked events are excluded even from the old snapshot');
  release();await Promise.all(jobs);
  const fresh=await f.call('year',{year:2026,background:false});
  assert.equal(fresh.status,200);assert.equal(fresh.value.refreshing,false);assert.equal(fresh.value.events[0].title,'Probe Neu');assert.equal(calls,1);
 }finally{release();await Promise.all(jobs);}
});

test('Fehlgeschlagener gemeinsamer Google-Abruf kann ohne Warten erneut versucht werden',async()=>{
 const f=await fixture({now:Date.parse('2026-06-15T12:00Z')});f.offline(true);
 const failed=await Promise.all([2024,2025].map(year=>f.call('year',{year},null,true)));
 assert(failed.every(result=>result.status===503));
 f.offline(false);f.raw(ics([event('retry','20240102','Probe Erneut')]));
 const result=await f.call('year',{year:2024},null,true);assert.equal(result.status,200);assert.equal(result.value.events[0].title,'Probe Erneut');
});

test('Manuelles Aktualisieren umgeht beide Jahres-Zwischenspeicher sofort',async()=>{
 const f=await fixture({now:Date.parse('2026-06-15T12:00Z')});
 f.raw(ics([event('old','20260616','Probe Bisher')]));
 await f.call('year',{year:2026},null,true);const before=f.calendarFetches();
 f.raw(ics([event('new','20260616','Probe Direkt aktualisiert')]));
 const cached=await f.call('year',{year:2026},null,true);assert.equal(cached.value.events[0].title,'Probe Bisher');
 const refreshed=await f.call('year',{year:2026,force:true},null,true);
 assert.equal(refreshed.status,200);assert.equal(refreshed.value.events[0].title,'Probe Direkt aktualisiert');assert.equal(f.calendarFetches(),before+1);
});

test('Persönliches Aktualisieren liest Google neu, gebündelt bei gleichzeitigem Gerätehaus-Abruf',async()=>{
 const f=await fixture({now:Date.parse('2026-06-15T12:00Z')});await f.call('year',{year:2026});const before=f.calendarFetches();
 f.raw(ics([event('new','20260616','Probe Mitglied aktualisiert')]));
 let release;const gate=new Promise(resolve=>release=resolve),fetch=f.c.fetch;
 f.c.fetch=async(url,options)=>{if(String(url).startsWith('https://calendar.google.com/'))await gate;return fetch(url,options);};
 try{
  const member=f.call('year',{year:2026,force:true}),device=f.call('year',{year:2026,force:true},null,true);
  await new Promise(resolve=>setTimeout(resolve,100));release();const results=await Promise.all([member,device]);
  for(const result of results){assert.equal(result.status,200);assert.equal(result.value.events[0].title,'Probe Mitglied aktualisiert');}
  assert.equal(f.calendarFetches(),before+1);
 }finally{release();}
});

test('Manueller Google-Abgleich zeigt auch einen erst Sekunden alten Jahresstand sofort',async()=>{
 const f=await fixture({now:Date.parse('2026-06-15T12:00Z')});await f.call('year',{year:2026});
 let release;const gate=new Promise(resolve=>release=resolve),fetch=f.c.fetch,jobs=[];
 f.c.fetch=async(url,options)=>{if(String(url).startsWith('https://calendar.google.com/'))await gate;return fetch(url,options);};
 try{
  const response=await withoutGoogleWait(f.call('year',{year:2026,force:true,background:true},f.people[0],false,{waitUntil:job=>jobs.push(job)}));
  assert.equal(response.status,200);assert.equal(response.value.refreshing,true);assert.equal(response.value.events.length,1);assert.equal(jobs.length,1);
 }finally{release();await Promise.all(jobs);}
});

test('Normaler Kalender und Jahresansicht teilen den laufenden Google-Abruf bei manueller Aktualisierung',async()=>{
 const f=await fixture({now:Date.parse('2026-06-15T12:00Z')});await f.call('year',{year:2026},null,true);
 f.raw(ics([event('shared-normal-year','20260617','Probe gemeinsamer Import')]));
 const fetch=f.c.fetch,jobs=[];let release,entered,calls=0;const gate=new Promise(resolve=>release=resolve),started=new Promise(resolve=>entered=resolve);
 f.c.fetch=async(url,options)=>{if(String(url).startsWith('https://calendar.google.com/')){calls++;entered();await gate;}return fetch(url,options);};
 const normal=f.call('list',{force:true},null,true);
 try{
  await started;
  // The background response acknowledges joining the pending source import;
  // no arbitrary event-loop delay is needed before releasing the Google gate.
  const annual=await f.call('year',{year:2026,force:true,background:true},null,true,{waitUntil:job=>jobs.push(job)});
  assert.equal(annual.value.refreshing,true);assert.equal(calls,1);release();const result=await normal;await Promise.all(jobs);
  const fresh=await f.call('year',{year:2026},null,true);
  for(const r of [result,fresh]){assert.equal(r.status,200);assert.equal(r.value.stale,false);assert(r.value.events.some(e=>e.title==='Probe gemeinsamer Import'));}
  assert.equal(calls,1,'normaler Import und Jahresimport laden dieselbe ICS-Datei nur einmal');
 }finally{release();await normal;await Promise.all(jobs);}
});

test('Verwaltungsaktualisierung wartet nach neuen Terminen nicht auf den optionalen Google-Farbdienst',async()=>{
 const f=await fixture({now:Date.parse('2026-06-15T12:00Z')}),row=f.sql.prepare('SELECT * FROM portal_config WHERE id=1').get(),config=await f.L.open(f.env,row.payload,'portal-config');
 config.googleColorBridge={endpoint:'https://script.google.com/macros/s/'+'a'.repeat(25)+'/exec',secret:'s'.repeat(32)};
 f.sql.prepare('UPDATE portal_config SET payload=? WHERE id=1').run(await f.L.seal(f.env,config,'portal-config'));
 f.raw(ics([event('admin-fresh','20260618','Probe frisch importiert')]));
 const fetch=f.c.fetch,jobs=[];let release,calls=0;const gate=new Promise(resolve=>release=resolve);
 f.c.fetch=async(url,options)=>{if(String(url).startsWith('https://script.google.com/')){calls++;await gate;throw Error('Synthetischer Farbfehler');}return fetch(url,options);};
 try{
  const result=await withoutGoogleWait(f.call('list',{force:true},null,true,{waitUntil:job=>jobs.push(job)}));
  assert.equal(result.status,200);assert.equal(result.value.stale,false);assert.equal(result.value.events[0].title,'Probe frisch importiert');
  assert.equal(result.value.googleColorStatus,'fallback');assert.equal(calls,1);assert.equal(jobs.length,1);
 }finally{release();await Promise.all(jobs);}
});
