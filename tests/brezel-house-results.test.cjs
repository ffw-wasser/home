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
 assert.deepEqual([...comparableLiveLeaders({order:'lowest',playerCount:3,rows:[a.live,b.live,c.live]},[a,b,c])],[a.live,c.live]);
 assert.deepEqual([...comparableLiveLeaders({order:'highest',playerCount:3,rows:[a.live,b.live,c.live]},[a,b,c])],[b.live]);
 assert.equal(comparableLiveLeaders({order:'lowest'},[a,{live:{points:6,entered:2}}]).size,0);
 assert.equal(comparableLiveLeaders({order:'highest'},[a,{}]).size,0);
 assert.equal(comparableLiveLeaders({order:'highest'},[a]).size,0);
});

test('Plausibilitätsprüfung für drei echte Würfel, 300 pro Wurf und exakte Satzsummen',()=>{
 const model=require('../js/features/portal/brezel-score-model');
 const {checkedGroups,comparableSetRecords,comparableLiveLeaders}=require('../js/features/theater/brezel-house');
 for(const n of [0,1,76,301,900,-6])assert.equal(model.validThrow(n),false);
 for(const n of [6,7,64,100+2+2,300])assert.equal(model.validThrow(n),true);
 assert.equal(model.validTotal(900,3),true);
 assert.equal(model.validTotal(901,3),false);
 assert.equal(model.validTotal(76,1),false);
 assert.equal(model.validTotal(11,2),false);
 assert.equal(model.validTotal(12,2),true);
 const raw={name:'Alte Spielgruppe',ranking:[{name:'Ada',pretzels:2}],bestRounds:[{order:'highest',points:400,names:['Ada']}]};
 assert.equal(checkedGroups([raw])[0].invalidGroup,true);
 assert.equal(raw.ranking[0].pretzels,2,'stored legacy score is untouched');
 assert.deepEqual(checkedGroups([raw])[0].ranking,[]);
 const a={live:{name:'A',points:6,entered:1}},b={live:{name:'B',points:7,entered:1}};
 assert.equal(comparableLiveLeaders({order:'lowest',playerCount:3,rows:[a.live,b.live]},[a,b]).size,0);
 assert.equal(comparableLiveLeaders({order:'lowest',playerCount:2,rows:[a.live,b.live]},[a,b]).size,1);
 const records=comparableSetRecords([{group:'Tisch 1',bestSet:{points:12,holders:[{name:'A',rounds:1}]}},{group:'Tisch 2',bestSet:{points:18,holders:[{name:'B',rounds:3}]}}],'lowest');
 assert.deepEqual(records.map(r=>[r.rounds,r.points]),[[1,12],[3,18]]);
});
test('Version 3: fairer Tiefsatz, ungültige Altdaten quarantänisiert, valide Einzelrekorde erhalten',()=>{
 const group={id,name:'Spielgruppe A'},day=berlinDay(),history=[];
 const make=(order,players)=>({finished:true,rounds:2,order,players});
 recordResult(history,make('lowest',[{name:'Ada',scores:[6,0],missed:[1]},{name:'Ben',scores:[6,6]}]),null,id,day);
 recordResult(history,make('highest',[{name:'Ada',scores:[400,6]},{name:'Ben',scores:[300,300]}]),null,id,day);
 const summary=houseSummary(history,group,day,{setCount:2,setsRemaining:0},undefined,undefined,undefined,true);
 assert.equal(history[1].players[0].scores[0],400);
 assert.equal(summary.invalidSets,1);assert.equal(summary.rulesVersion,3);
 assert.deepEqual(summary.ranking,[{name:'Ben',pretzels:1,place:1}]);
 assert.equal(summary.highestRound.points,6);
 assert.deepEqual(summary.milestones[0].setRecords,[{rounds:2,points:12,holders:[{name:'Ben',rounds:2}]}]);
 assert.equal(validate(summary).invalidSets,1);
 assert.throws(()=>validate({...summary,highestRound:{points:301,names:['Ben']}}),{status:400});
 assert.throws(()=>validate({...summary,bestRounds:[{order:'highest',points:76,names:['Ben']}]}),{status:400});
 const live={...summary,progress:{setCount:2,setsRemaining:1},liveSet:{setIndex:2,rounds:2,order:'highest',playerCount:3,invalidThrows:0,rows:[{name:'Ben',points:600,entered:2}]}};
 assert.equal(validate(live).liveSet.playerCount,3);
 assert.throws(()=>validate({...live,liveSet:{...live.liveSet,rows:[{name:'Ben',points:601,entered:2}]}}),{status:400});
});
test('Turnier: zwei beste Tische, Stechen am Cutoff und exakt vergleichbarer Mannschaftsdurchschnitt',()=>{
 const {finalists,finalResult,restoreFinal}=require('../js/features/theater/brezel-house');
 const ranked=[300,260,260,180].map((points,i)=>({name:'Tisch '+(i+1),ranking:[{name:'Test',pretzels:i*50}],preliminaryPoints:{highest:{points,throws:1},lowest:{points:0,throws:0}}}));
 assert.equal(finalists(ranked).tie,true);
 assert.deepEqual(finalists(ranked).eligible.map(x=>x.entry.name),['Tisch 1','Tisch 2','Tisch 3']);
 assert.deepEqual(finalists(ranked).locked.map(x=>x.entry.name),['Tisch 1']);
 assert.equal(finalists(ranked.slice(0,2)).tie,false);
 const t=(name,points)=>({name,players:points.map((points,i)=>({name:'Test '+i,points}))});
 const match={rounds:1,order:'highest',teams:[t('A',[300]),t('B',[260,260,260])],finished:true};
 assert.equal(finalResult(match).winner,0,'more players does not yield an advantage');
 assert.equal(finalResult({...match,order:'lowest'}).winner,1);
 assert.equal(finalResult({...match,teams:[t('A',[64]),t('B',[64,64,64])]}).tie,true);
 assert.equal(restoreFinal({...match,teams:[t('A',[301]),t('B',[64])]}),null);
 assert.equal(finalResult({...match,teams:[t('A',[null]),t('B',[64])]}).complete,false);
});
test('Worker Version 3: Regeln werden im tatsächlichen Worker angewendet und zurückgemeldet',async()=>{
 const {fixture:portal}=require('./helpers/portal-fixture.cjs');
 const f=await portal();
 const group={id,name:'Spielgruppe A'},day=berlinDay(),history=[];
 recordResult(history,{finished:true,rounds:2,order:'highest',players:[{name:'Ada',scores:[300,300]}]},null,id,day);
 const summary=houseSummary(history,group,day,{setCount:1,setsRemaining:0},undefined,undefined,undefined,true);
 const sent=await f.call('brezel/publish',{summary});
 assert.equal(sent.status,200);assert.equal(sent.value.rulesVersion,3);assert.equal(sent.value.preliminaryPoints,true);
 const list=await f.call('brezel/list',{},null,true);
 assert.equal(list.status,200);assert.equal(list.value.groups[0].highestRound.points,300);
 assert.equal(list.value.groups[0].milestones[0].setRecords[0].points,600);
 assert.deepEqual(list.value.groups[0].preliminaryPoints,{highest:{points:600,throws:2},lowest:{points:0,throws:0}});
 assert.equal((await f.call('brezel/publish',{summary:{...summary,highestRound:{points:301,names:['Ada']}}})).status,400);
});
test('Finalqualifikation nach Punkten: hohe und niedrige Würfe fair, Brezelzahl ohne Einfluss',()=>{
 const {finalists,qualificationRanking}=require('../js/features/theater/brezel-house');
 const {preliminaryPoints}=require('../js/features/portal/portal-brezel');
 const table=(name,h,l,b)=>({name,ranking:[{name:'Test',pretzels:b}],preliminaryPoints:{highest:h,lowest:l}});
 const a=table('A',{points:300,throws:1},{points:0,throws:0},0);
 const b=table('B',{points:0,throws:0},{points:6,throws:1},1);
 const c=table('C',{points:600,throws:3},{points:0,throws:0},999);
 assert.deepEqual(finalists([a,b,c]).eligible.map(x=>x.entry.name),['C','A']);
 assert.deepEqual(finalists([a,b,c],'balanced').eligible,[],'no shared mode cannot be compared fairly');
 const both=(table,h,l)=>({...table,preliminaryPoints:{highest:{points:h,throws:1},lowest:{points:l,throws:1}}});
 assert.deepEqual(finalists([both(a,300,7),both(b,260,6),both(c,180,64)],'balanced').eligible.map(x=>x.entry.name),['A','B']);
 assert.deepEqual(finalists([a,b,c],'sum').eligible.map(x=>x.entry.name),['C','A']);
 assert.deepEqual(finalists([a,b,c],'highest').eligible.map(x=>x.entry.name),['A','C']);
 assert.equal(finalists([a,b,{name:'Alt',ranking:[]}]).pending.length,1);
 assert.deepEqual(finalists([a,b,{name:'Alt',ranking:[]}]).eligible,[]);
 const high={finished:true,rounds:2,order:'highest',players:[{name:'A',scores:[300,6]},{name:'B',scores:[6,0],missed:[1]}]};
 const low={finished:true,rounds:2,order:'lowest',players:[{name:'A',scores:[6,7]}]};
 assert.deepEqual(preliminaryPoints([high,low]),{highest:{points:306,throws:2},lowest:{points:13,throws:2}});
});
test('Eine Final-Brezel ausschließlich für den Spieler mit den wenigsten in der Siegergruppe',()=>{
 const {restoreFinal,finalResult,prizeCandidates,awardFinal,withFinalPrize,finalPrize}=require('../js/features/theater/brezel-house');
 const f=restoreFinal({finished:true,rounds:1,order:'highest',teams:[
  {id:'a',name:'Tisch A',players:[{name:'Anna',points:300,pretzels:2},{name:'Ben',points:300,pretzels:0},{name:'Cem',points:260,pretzels:0}]},
  {id:'b',name:'Tisch B',players:[{name:'Ben',points:6,pretzels:0}]}]});
 assert.equal(finalResult(f).winner,0);
 assert.deepEqual(prizeCandidates(f).map(p=>p.name),['Ben','Cem']);
 assert.equal(awardFinal(f,'Anna'),false);
 assert.equal(awardFinal(f,'Ben'),true);
 const values=[{id:'a',name:'Tisch A',ranking:[{name:'Anna',pretzels:2,place:1},{name:'Ben',pretzels:0,place:2},{name:'Cem',pretzels:0,place:2}]},{id:'b',name:'Tisch B',ranking:[{name:'Ben',pretzels:0,place:1}]}];
 const out=withFinalPrize(values,f);
 assert.deepEqual(out[0].ranking.map(x=>[x.name,x.pretzels]),[['Anna',2],['Ben',1],['Cem',0]]);
 assert.equal(out[1].ranking[0].pretzels,0);
 assert.equal(values[0].ranking[1].pretzels,0);
 assert.deepEqual(withFinalPrize(values,restoreFinal(JSON.parse(JSON.stringify(f)))),out);
 f.finished=false;assert.equal(finalPrize(f),null);assert.deepEqual(withFinalPrize(values,f),values);
});
