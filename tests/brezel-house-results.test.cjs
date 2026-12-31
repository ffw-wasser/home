'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const {validate,publish,list}=require('../cloudflare/push/brezel-results');
const {recordResult,houseSummary,berlinDay,dailyEntries,restoreHistory}=require('../js/features/portal/portal-brezel');
const id='c5703964-45e6-4402-8ab2-9204fd569205';
const fixture={id,day:berlinDay(),name:'Spielgruppe A',ranking:[{name:'Ada',pretzels:1,place:3,scores:[9]}],bestRounds:[{order:'lowest',points:0,names:['Ada'],rounds:[1]}]};
test('Nur Ergebnisse der gewählten Spielgruppe exportieren, ohne Würfe oder Rechenwege',()=>{
 const player=(name,score)=>({name,scores:[score]});
 const make=(people,order='highest')=>({finished:true,rounds:1,order,players:people});
 const history=[];
 recordResult(history,make([player('Ada',8),player('Ben',2)]),null,id);
 recordResult(history,make([player('Nur am anderen Tisch',99)]),null,'1b9de067-6c8c-4365-af84-9dff638356ab');
 const summary=houseSummary(history,{id,name:'Tisch 1'});
 assert.deepEqual(summary,{id,day:berlinDay(),name:'Tisch 1',ranking:[{place:1,name:'Ada',pretzels:1},{place:2,name:'Ben',pretzels:0}],bestRounds:[{order:'highest',points:8,names:['Ada']}],highestRound:{points:8,names:['Ada']},milestones:[{order:'highest',hits:[],bestSet:{points:8,holders:[{name:'Ada',rounds:1}]}}]});
 assert.equal(houseSummary(history,{id:'6cab5c89-210f-4fe9-9b26-297d254598c9',name:'Tisch 2'}),null);
});
test('Absoluter Höchstwert mit Gleichstand zählt auch aus Niedrigstwert-Partien',()=>{
 const make=(order,players)=>({finished:true,rounds:1,order,players:players.map(([name,score])=>({name,scores:[score]}))});
 const history=[];
 recordResult(history,make('lowest',[['Ada',3],['Ben',28],['Cem',28]]),null,id);
 recordResult(history,make('highest',[['Ada',22],['Ben',4],['Cem',1]]),null,id);
 const value=houseSummary(history,{id,name:'Tisch 1'});
 assert.deepEqual(value.highestRound,{points:28,names:['Ben','Cem']});
 assert.deepEqual(value.bestRounds.map(x=>x.points),[22,3]);
 assert.deepEqual(validate({...value,highestRound:{...value.highestRound,rounds:[28,28]}}).highestRound,value.highestRound);
 assert.throws(()=>validate({...value,highestRound:{points:'28',names:['Ben']}}),{status:400});
});
test('Übertragung whitelisted Felder, setzt Ränge selbst, grenzt Gruppen und Besitzer ab',async()=>{
 const rows=new Map();
 global.CentralLedger={seal:async(_e,value,aad)=>({value,aad}),open:async(_e,result,aad)=>{assert.equal(result.aad,aad);return result.value;}};
 const env={DB:{prepare:sql=>({bind(...args){return{
  async run(){assert.match(sql,/ON CONFLICT\(source,owner,group_id\)/);const [source,owner,group_id,updated_at,payload]=args;rows.set(JSON.stringify([source,owner,group_id]),{source,owner,group_id,updated_at,payload});},
  async all(){return {results:[...rows.values()].filter(r=>r.source===args[0]&&r.updated_at>=args[1]&&r.group_id.endsWith(args[2]))};}
 };}})}};
 assert.deepEqual(validate(fixture),{id,name:'Spielgruppe A',ranking:[{place:1,name:'Ada',pretzels:1}],bestRounds:[{order:'lowest',points:0,names:['Ada']}]});
 assert.throws(()=>validate({...fixture,ranking:[{name:'Ada',pretzels:-1}]}),{status:400});
 await assert.rejects(publish(env,'site','',fixture),{status:403});
 await publish(env,'site','memberA',fixture);
 await publish(env,'site','memberA',{...fixture,name:'Gruppe aktualisiert'});
 await publish(env,'site','memberB',fixture);
 assert.deepEqual((await list(env,'site')).groups.map(x=>x.name),['Gruppe aktualisiert','Spielgruppe A']);
 assert.deepEqual(await list(env,'other'),{groups:[]});
});
test('Der echte Worker erlaubt Upload nur Mitgliedern und Abruf nur der Gerätehaus-Verwaltung',async()=>{
 const record={points:14,names:['Ada']};
 const {fixture:portal}=require('./helpers/portal-fixture.cjs');
 const f=await portal();
 assert.equal((await f.call('brezel/publish',{summary:{...fixture,highestRound:record}})).status,200);
 assert.equal((await f.call('brezel/list')).status,404);
 assert.equal((await f.call('brezel/list',{source:'wrong'},null,true)).status,409);
 const admin=await f.call('brezel/list',{},null,true);
 assert.equal(admin.status,200);
 assert.equal(admin.value.groups[0].name,fixture.name);
 assert.deepEqual(admin.value.groups[0].highestRound,record);
 const row=f.sql.prepare('SELECT payload FROM portal_brezel_results').get();
 assert.ok(!row.payload.includes(fixture.name),'the group label is encrypted at rest');
 assert.equal((await f.call('roster',{members:f.people.map((p,i)=>({id:p.memberId,name:'Testperson '+i,leader:false,fitnessTrainer:i===1}))},null,true)).status,200);
 assert.equal((await f.call('brezel/publish',{summary:fixture},f.people[1])).status,403);
 assert.equal((await f.call('brezel/publish',{summary:fixture},{...f.people[0],testToken:'wrong'})).status,401);
});

test('300-Punkte-Meldung ist verschlüsselt, einmalig, zeitlich begrenzt und nur für die Verwaltung lesbar',async()=>{
 const {fixture:portal}=require('./helpers/portal-fixture.cjs');
 const f=await portal();
 const data={id:id+'.0.0',name:'Spieler Test',points:300,day:berlinDay(),scores:[300,450],group:'Nicht übertragen'};
 assert.equal((await f.call('brezel/celebrate',{...data,points:3000})).status,400);
 assert.equal((await f.call('brezel/celebrations',{after:0})).status,404);
 assert.equal((await f.call('brezel/celebrate',data)).status,200);
 assert.equal((await f.call('brezel/celebrate',data)).status,200);
 assert.equal((await f.call('brezel/celebrations',{source:'wrong',after:0},null,true)).status,409);
 const {value}=await f.call('brezel/celebrations',{after:0},null,true);
 assert.equal(value.events.length,1);
 assert.deepEqual(value.events[0],{id:1,name:'Spieler Test'});
 assert.deepEqual((await f.call('brezel/celebrations',{after:1},null,true)).value.events,[]);
 const row=f.sql.prepare('SELECT payload FROM portal_brezel_celebrations').get();
 assert.ok(!row.payload.includes(data.name));
 f.sql.exec('UPDATE portal_brezel_celebrations SET created_at=1');
 assert.deepEqual((await f.call('brezel/celebrations',{after:0},null,true)).value.events,[]);
 await f.c.PortalBrezelResults.purgeCelebrations(f.env);
 assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM portal_brezel_celebrations').get().n,0);
 assert.equal((await f.call('roster',{members:f.people.map((p,i)=>({id:p.memberId,name:'Testperson '+i,leader:false,fitnessTrainer:i===1}))},null,true)).status,200);
 assert.equal((await f.call('brezel/celebrate',data,f.people[1])).status,403);
});

test('Eine 6 feiert nur Niedrigstwertung und erscheint korrekt auf aktuellen Gerätehaus-Seiten',async()=>{
 const {fixture:portal}=require('./helpers/portal-fixture.cjs');
 const f=await portal();
 const low={id:id+'.0.0',name:'Testname',points:6,order:'lowest',day:berlinDay()};
 assert.equal((await f.call('brezel/celebrate',{...low,order:'highest'})).status,400);
 assert.equal((await f.call('brezel/celebrate',{...low,points:300})).status,400);
 assert.equal((await f.call('brezel/celebrate',{...low,order:undefined})).status,400);
 assert.equal((await f.call('brezel/celebrate',low)).status,200);
 assert.equal((await f.call('brezel/celebrate',low)).status,200);
 assert.equal((await f.call('brezel/celebrate',{...low,id:id+'.0.1',points:300,order:'highest'})).status,200);
 assert.deepEqual((await f.call('brezel/celebrations',{after:0},null,true)).value.events,[{id:3,name:low.name}]);
 assert.deepEqual((await f.call('brezel/celebrations',{after:0,withPoints:true},null,true)).value.events,[{id:1,name:low.name,points:6},{id:3,name:low.name,points:300}]);
});

test('Gerätehaus-Reset ist bestätigt, atomar, serverseitig geschützt und auf diese Brezel-Anzeige begrenzt',async()=>{
 const {fixture:portal}=require('./helpers/portal-fixture.cjs');
 const f=await portal();
 const data={id:id+'.0.0',name:'Testname',points:300,day:berlinDay()};
 assert.equal((await f.call('brezel/publish',{summary:fixture})).status,200);
 assert.equal((await f.call('brezel/celebrate',data)).status,200);
 await f.c.PortalBrezelResults.publish(f.env,'other-source','member-1',fixture);
 await f.c.PortalBrezelResults.celebrate(f.env,'other-source','member-1',data);
 const req=await f.c.worker.fetch(new Request('https://test.example/admin/portal/brezel/reset',{method:'POST',
  headers:{Origin:'https://ffw-wasser.github.io','Content-Type':'application/json'},
  body:JSON.stringify({source:'test-source',confirmReset:true})}),f.env);
 assert.equal(req.status,401);
 assert.equal((await f.call('brezel/reset',{confirmReset:true})).status,404);
 assert.equal((await f.call('brezel/reset',{confirmReset:true,source:'other-source'},null,true)).status,409);
 assert.equal((await f.call('brezel/reset',{},null,true)).status,400);
 f.failBatch();
 assert.equal((await f.call('brezel/reset',{confirmReset:true},null,true)).status,503);
 assert.equal((await f.call('brezel/list',{},null,true)).value.groups.length,1);
 assert.equal((await f.call('brezel/celebrations',{after:0},null,true)).value.events.length,1);
 assert.deepEqual((await f.call('brezel/reset',{confirmReset:true},null,true)).value,{reset:true});
 assert.deepEqual((await f.call('brezel/list',{},null,true)).value,{groups:[]});
 assert.deepEqual((await f.call('brezel/celebrations',{after:0},null,true)).value,{events:[]});
 assert.equal((await f.c.PortalBrezelResults.list(f.env,'other-source')).groups.length,1);
 assert.equal((await f.c.PortalBrezelResults.celebrations(f.env,'other-source',0)).events.length,1);
 assert.equal((await f.call('brezel/publish',{summary:fixture})).status,200,'Neue Übertragung nach dem Reset möglich');
});

test('Berliner Kalendertag: ältere und undatierte Partien bleiben erhalten, zählen aber nicht',()=>{
 const old='2026-07-14', today='2026-07-15';
 assert.equal(berlinDay(Date.parse('2026-07-14T21:59:59.999Z')),old);
 assert.equal(berlinDay(Date.parse('2026-07-14T22:00:00Z')),today);
 assert.equal(berlinDay(Date.parse('2026-12-05T23:00:00Z')),'2026-12-06');
 const game=(name,score)=>({finished:true,rounds:1,order:'highest',players:[{name,scores:[score]}]});
 const history=[];
 const first=recordResult(history,game('Gestern',900),null,id,old);
 recordResult(history,game('Unbekannt',500),null,id,null);
 recordResult(history,game('Heute',10),null,id,today);
 recordResult(history,game('Gestern',950),first,id,today);
 assert.equal(restoreHistory(history).length,3);
 assert.deepEqual(dailyEntries(history,today).map(x=>x.players[0].name),['Heute']);
 const results=houseSummary(history,{id,name:'Tisch 1'},today);
 assert.deepEqual(results.ranking,[{place:1,name:'Heute',pretzels:1}]);
 assert.equal(results.highestRound.points,10);
 assert.equal(houseSummary(history,{id,name:'Tisch 1'},'2026-07-16'),null);
});
test('Worker blendet alte Übersichten nach Berliner Mitternacht aus und lehnt verspätete Übertragungen ab',async()=>{
 const {fixture:portal}=require('./helpers/portal-fixture.cjs');
 const f=await portal({now:Date.parse('2026-07-14T21:59:56Z')});
 const summary={...fixture,day:'2026-07-14'};
 const alert={id:id+'.0.0',name:'Testname',points:300,day:summary.day};
 assert.equal((await f.call('brezel/publish',{summary})).status,200);
 assert.equal((await f.call('brezel/list',{},null,true)).value.groups.length,1);
 assert.equal((await f.call('brezel/celebrate',alert)).status,200);
 f.clock.now+=4500;
 assert.deepEqual((await f.call('brezel/list',{},null,true)).value,{groups:[]});
 assert.deepEqual((await f.call('brezel/celebrations',{after:0},null,true)).value,{events:[]});
 assert.equal((await f.call('brezel/publish',{summary})).status,409);
 assert.equal((await f.call('brezel/celebrate',alert)).status,409);
 assert.equal((await f.call('brezel/publish',{summary:{...summary,day:undefined}})).status,409);
 assert.equal((await f.call('brezel/publish',{summary:{...summary,day:'2026-07-15',name:'Heute'}})).status,200);
 assert.deepEqual((await f.call('brezel/list',{},null,true)).value.groups.map(x=>x.name),['Heute']);
 assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM portal_brezel_results').get().n,2,'Ältere Ergebnisse bleiben gespeichert.');
});

test('Satzfortschritt ist gruppenbezogen, validiert und vor dem ersten Ergebnis ohne Spielernamen möglich',async()=>{
 const {fixture:portal}=require('./helpers/portal-fixture.cjs');
 const f=await portal();
 const group={id,name:'Spielgruppe A'};
 const pending=houseSummary([],group,fixture.day,{setCount:3,setsRemaining:3});
 assert.deepEqual(pending.ranking,[]);
 assert.equal((await f.call('brezel/publish',{summary:pending})).status,200);
 assert.deepEqual((await f.call('brezel/list',{},null,true)).value.groups[0].progress,{setCount:3,setsRemaining:3});
 assert.equal((await f.call('brezel/publish',{summary:{...pending,progress:{setCount:3,setsRemaining:2}}})).status,400);
 assert.equal((await f.call('brezel/publish',{summary:{...fixture,progress:{setCount:3,setsRemaining:4}}})).status,400);
 const history=[],game={finished:true,rounds:1,order:'highest',players:[{name:'Ada',scores:[10]},{name:'Ben',scores:[3]}],setCount:3};
 recordResult(history,{...game,setIndex:1},null,id);
 recordResult(history,{...game,setIndex:2},null,id);
 const next=houseSummary(history,group,fixture.day,{setCount:3,setsRemaining:1});
 assert.deepEqual(next.ranking,[{place:1,name:'Ada',pretzels:2},{place:2,name:'Ben',pretzels:0}]);
 assert.equal((await f.call('brezel/publish',{summary:next})).status,200);
 const listed=(await f.call('brezel/list',{},null,true)).value.groups;
 assert.equal(listed.length,1);
 assert.deepEqual(listed[0].progress,{setCount:3,setsRemaining:1});
 assert.deepEqual(listed[0].ranking,next.ranking);
});

test('Der Worker speichert nur freigegebene Summen und ersetzt laufende Zwischenstände und Endstände',async()=>{
 const {fixture:portal}=require('./helpers/portal-fixture.cjs');
 const f=await portal();
 const summary={id,name:'Spielgruppe',day:berlinDay(),ranking:[],bestRounds:[],progress:{setCount:1,setsRemaining:1},liveSet:{setIndex:1,rounds:3,order:'lowest',rows:[{name:'Testname',points:7,entered:1,scores:[7]}]}};
 assert.equal((await f.call('brezel/publish',{summary})).status,200);
 const read=async()=> (await f.call('brezel/list',{},null,true)).value.groups[0];
 const first=await read();
 assert.deepEqual(first.liveSet.rows,[{name:'Testname',points:7,entered:1}]);
 assert.deepEqual(first.ranking,[]);
 assert.equal((await f.call('brezel/publish',{summary:{...summary,liveSet:{...summary.liveSet,setIndex:2}}})).status,400);
 summary.liveSet.rows[0].points=3;
 assert.equal((await f.call('brezel/publish',{summary})).status,200);
 assert.equal((await read()).liveSet.rows[0].points,3);
 delete summary.liveSet;summary.progress.setsRemaining=0;summary.ranking=[{name:'Testname',pretzels:1}];
 assert.equal((await f.call('brezel/publish',{summary})).status,200);
 assert.equal((await read()).liveSet,undefined);
 assert.equal((await read()).ranking[0].pretzels,1);
});

test('Treffer und Satzrekord werden validiert und ohne Spielzettel gespeichert',async()=>{
 const {fixture:portal}=require('./helpers/portal-fixture.cjs');
 const f=await portal();
 const summary={id,name:'Spielgruppe',day:berlinDay(),ranking:[{name:'Testname',pretzels:1}],bestRounds:[]};
 const data={...summary,milestones:[{order:'highest',hits:[{name:'Testname',count:3,scores:[300]}],bestSet:{points:900,holders:[{name:'Testname',rounds:3}]}}]};
 const saved=await f.call('brezel/publish',{summary:data});
 assert.equal(saved.status,200);assert.equal(saved.value.milestones,true);
 const result=(await f.call('brezel/list',{},null,true)).value.groups[0];
 assert.deepEqual(result.milestones,[{order:'highest',hits:[{name:'Testname',count:3}],bestSet:{points:900,holders:[{name:'Testname',rounds:3}]}}]);
 for(const milestone of [{order:'highest',hits:[{name:'Testname',count:0}]},{order:'highest',hits:[],bestSet:{points:1,holders:[{name:'Testname',rounds:0}]}},{order:'highest',hits:[{name:'Testname',count:2},{name:'testname',count:1}]}]){
  assert.equal((await f.call('brezel/publish',{summary:{...summary,milestones:[milestone]}})).status,400);
 }
});

test('Abgeschlossener Niedrig-Satz ohne gewertete Spieler bleibt ohne Sieger im Gerätehaus',async()=>{
 const {fixture:portal}=require('./helpers/portal-fixture.cjs');
 const f=await portal();
 const summary={id,name:'Spielgruppe',day:berlinDay(),ranking:[],bestRounds:[],progress:{setCount:1,setsRemaining:0},noEligiblePlayers:true,milestones:[{order:'lowest',hits:[]}]};
 assert.equal((await f.call('brezel/publish',{summary})).status,200);
 assert.equal((await f.call('brezel/list',{},null,true)).value.groups[0].noEligiblePlayers,true);
 const {noEligiblePlayers,...unmarked}=summary;
 assert.equal((await f.call('brezel/publish',{summary:unmarked})).status,400);
 assert.equal((await f.call('brezel/publish',{summary:{...summary,ranking:[{name:'Test',pretzels:1}]}})).status,400);
});

test('Gewinnbaum: Brezelsiege je Spieler und Tisch, gleichnamige Spieler getrennt, Gleichstände und Nullplätze',()=>{
 const {individualBrezelRanking}=require('../js/features/theater/brezel-house');
 const result=individualBrezelRanking([{id:'a',name:'Tisch 1',ranking:[{name:'Anna',pretzels:3},{name:'Ben',pretzels:0}]},{id:'b',name:'Tisch 2',ranking:[{name:'Anna',pretzels:2},{name:'Cem',pretzels:5}]},{id:'c',name:'Tisch 3',ranking:[{name:'Dora',pretzels:5}]}]);
 assert.deepEqual(result.map(x=>[x.name,x.group,x.pretzels,x.place]),[['Cem','Tisch 2',5,1],['Dora','Tisch 3',5,1],['Anna','Tisch 1',3,3],['Anna','Tisch 2',2,4]]);
 assert.deepEqual(individualBrezelRanking([{id:'a',name:'Tisch 1',ranking:[{name:'Anna',pretzels:0}]}]),[]);
});

test('Live-Führung ist nur bei gleich vielen bestätigten Einträgen vergleichbar und ergibt keinen Brezelsieg',()=>{
 const {comparableLiveLeaders}=require('../js/features/theater/brezel-house');
 const a={live:{points:8,entered:1}},b={live:{points:12,entered:1}},c={live:{points:8,entered:1}};
 assert.deepEqual([...comparableLiveLeaders({order:'lowest'},[a,b,c])],[a.live,c.live]);
 assert.deepEqual([...comparableLiveLeaders({order:'highest'},[a,b,c])],[b.live]);
 assert.equal(comparableLiveLeaders({order:'lowest'},[a,{live:{points:6,entered:2}}]).size,0);
 assert.equal(comparableLiveLeaders({order:'highest'},[a,{}]).size,0);
 assert.equal(comparableLiveLeaders({order:'highest'},[a]).size,0);
});
