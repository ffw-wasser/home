'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const {validate,publish,list}=require('../cloudflare/push/brezel-results');
const {recordResult,houseSummary}=require('../js/features/portal/portal-brezel');
const id='c5703964-45e6-4402-8ab2-9204fd569205';
const fixture={id,name:'Spielgruppe A',ranking:[{name:'Ada',pretzels:1,place:3,scores:[9]}],bestRounds:[{order:'lowest',points:0,names:['Ada'],rounds:[1]}]};
test('Nur Ergebnisse der gewählten Spielgruppe exportieren, ohne Würfe oder Rechenwege',()=>{
 const player=(name,score)=>({name,scores:[score]});
 const make=(people,order='highest')=>({finished:true,rounds:1,order,players:people});
 const history=[];
 recordResult(history,make([player('Ada',8),player('Ben',2)]),null,id);
 recordResult(history,make([player('Nur am anderen Tisch',99)]),null,'1b9de067-6c8c-4365-af84-9dff638356ab');
 const summary=houseSummary(history,{id,name:'Tisch 1'});
 assert.deepEqual(summary,{id,name:'Tisch 1',ranking:[{place:1,name:'Ada',pretzels:1},{place:2,name:'Ben',pretzels:0}],bestRounds:[{order:'highest',points:8,names:['Ada']}],highestRound:{points:8,names:['Ada']}});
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
  async all(){return {results:[...rows.values()].filter(r=>r.source===args[0])};}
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
 const data={id:id+'.0.0',name:'Spieler Test',points:300,scores:[300,450],group:'Nicht übertragen'};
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
