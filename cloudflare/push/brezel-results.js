/* Each game group explicitly sends only a read-only summary to the station. */
(function(g){
 'use strict';
 const schema=['CREATE TABLE IF NOT EXISTS portal_brezel_results (source TEXT NOT NULL, owner TEXT NOT NULL, group_id TEXT NOT NULL, updated_at INTEGER NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(source,owner,group_id))',
  'CREATE INDEX IF NOT EXISTS portal_brezel_results_updated ON portal_brezel_results(source,updated_at)'];
 const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
 const text=(x,max)=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=max;
 const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
 const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};
 function cleanRecord(record){
  if(!integer(record?.points,-999999,999999)||!Array.isArray(record.names)||!record.names.length||
     record.names.length>100||!record.names.every(name=>text(name,90)))fail('Ungültiger Einzelwert.');
  return {points:record.points,names:[...new Set(record.names.map(name=>name.trim()))]};
 }
 function validate(data){
  if(!idPattern.test(data?.id||'')||!text(data.name,60)||!Array.isArray(data.ranking)||!data.ranking.length||data.ranking.length>100||
     !Array.isArray(data.bestRounds)||data.bestRounds.length>2)fail('Ungültige Brezel-Rangliste.');
  let place=0,previous=Infinity;
  const rank=data.ranking.map((r,i)=>{
   if(!text(r?.name,90)||!integer(r.pretzels,0,999999)||r.pretzels>previous)fail('Ungültige Brezel-Wertung.');
   if(r.pretzels!==previous)place=i+1;
   previous=r.pretzels;
   return {place,name:r.name.trim(),pretzels:r.pretzels};
  });
  const orders=new Set();
  const bestRounds=data.bestRounds.map(r=>{
   if(!['lowest','highest'].includes(r?.order)||orders.has(r.order))fail('Ungültiger Einzelwert.');
   orders.add(r.order);
   return {order:r.order,...cleanRecord(r)};
  });
  const result={id:data.id,name:data.name.trim(),ranking:rank,bestRounds};
  if(data.highestRound!==undefined)result.highestRound=cleanRecord(data.highestRound);
  return result;
 }
 const purpose=(source,owner,id)=>'brezel-summary:'+JSON.stringify([source,owner,id]);
 async function publish(env,source,owner,data){
  if(!owner)fail('Kein Mitgliedszugang.',403);
  const summary=validate(data),L=g.CentralLedger;
  const payload=await L.seal(env,summary,purpose(source,owner,summary.id)),updatedAt=Date.now();
  await env.DB.prepare('INSERT INTO portal_brezel_results(source,owner,group_id,updated_at,payload) VALUES(?,?,?,?,?) ON CONFLICT(source,owner,group_id) DO UPDATE SET updated_at=excluded.updated_at,payload=excluded.payload')
   .bind(source,owner,summary.id,updatedAt,payload).run();
  return {saved:true,updatedAt};
 }
 async function list(env,source){
  const found=await env.DB.prepare('SELECT owner,group_id,updated_at,payload FROM portal_brezel_results WHERE source=? ORDER BY updated_at DESC LIMIT 100').bind(source).all();
  return {groups:await Promise.all(found.results.map(async row=>({...await g.CentralLedger.open(env,row.payload,purpose(source,row.owner,row.group_id)),updatedAt:row.updated_at})))};
 }
 g.PortalBrezelResults={schema,publish,list};
 if(typeof module!=='undefined'&&module.exports)module.exports={validate,publish,list};
})(globalThis);
