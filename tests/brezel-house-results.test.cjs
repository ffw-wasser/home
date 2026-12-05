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
 assert.deepEqual(summary,{id,name:'Tisch 1',ranking:[{place:1,name:'Ada',pretzels:1},{place:2,name:'Ben',pretzels:0}],bestRounds:[{order:'highest',points:8,names:['Ada']}]});
 assert.equal(houseSummary(history,{id:'6cab5c89-210f-4fe9-9b26-297d254598c9',name:'Tisch 2'}),null);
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
 const {fixture:portal}=require('./helpers/portal-fixture.cjs');
 const f=await portal();
 assert.equal((await f.call('brezel/publish',{summary:fixture})).status,200);
 assert.equal((await f.call('brezel/list')).status,404);
 assert.equal((await f.call('brezel/list',{source:'wrong'},null,true)).status,409);
 const admin=await f.call('brezel/list',{},null,true);
 assert.equal(admin.status,200);
 assert.equal(admin.value.groups[0].name,fixture.name);
 const row=f.sql.prepare('SELECT payload FROM portal_brezel_results').get();
 assert.ok(!row.payload.includes(fixture.name),'the group label is encrypted at rest');
 assert.equal((await f.call('roster',{members:f.people.map((p,i)=>({id:p.memberId,name:'Testperson '+i,leader:false,fitnessTrainer:i===1}))},null,true)).status,200);
 assert.equal((await f.call('brezel/publish',{summary:fixture},f.people[1])).status,403);
 assert.equal((await f.call('brezel/publish',{summary:fixture},{...f.people[0],testToken:'wrong'})).status,401);
});
