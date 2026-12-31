/* Each game group explicitly sends only a read-only summary to the station. */
(function(g){
 'use strict';
 const scoreModel=g.BrezelScoreModel??(typeof module!=='undefined'&&module.exports?require('../../js/features/portal/brezel-score-model'):null);
 const schema=['CREATE TABLE IF NOT EXISTS portal_brezel_results (source TEXT NOT NULL, owner TEXT NOT NULL, group_id TEXT NOT NULL, updated_at INTEGER NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(source,owner,group_id))',
  'CREATE INDEX IF NOT EXISTS portal_brezel_results_updated ON portal_brezel_results(source,updated_at)',
  'CREATE TABLE IF NOT EXISTS portal_brezel_celebrations (seq INTEGER PRIMARY KEY AUTOINCREMENT, source TEXT NOT NULL, owner TEXT NOT NULL, event_id TEXT NOT NULL, created_at INTEGER NOT NULL, payload TEXT NOT NULL, UNIQUE(source,owner,event_id))',
  'CREATE INDEX IF NOT EXISTS portal_brezel_celebrations_recent ON portal_brezel_celebrations(source,created_at)',
  'CREATE INDEX IF NOT EXISTS portal_brezel_celebrations_expiry ON portal_brezel_celebrations(created_at)'];
 const dayFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'});
 const berlinDay=(now=Date.now())=>dayFormat.format(now);
 function requireToday(day){if(day!==berlinDay())fail('Nur Ergebnisse vom heutigen Spieltag können übertragen werden.',409);}
 const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
 const text=(x,max)=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=max;
 const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
 const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};
 function cleanRecord(record,verified=false){
  if(!integer(record?.points,-999999,999999)||!Array.isArray(record.names)||!record.names.length||
     record.names.length>100||!record.names.every(name=>text(name,90))||verified&&!scoreModel.validThrow(record.points))fail('Ungültiger Einzelwert.');
  return {points:record.points,names:[...new Set(record.names.map(name=>name.trim()))]};
 }
 function cleanMilestones(entries,verified=false){
  if(!Array.isArray(entries)||entries.length>2)fail('Ungültige Brezel-Bestenliste.');
  const orders=new Set();
  return entries.map(entry=>{
   if(!['highest','lowest'].includes(entry?.order)||orders.has(entry.order)||!Array.isArray(entry.hits)||entry.hits.length>100)fail('Ungültige Brezel-Bestenliste.');
   orders.add(entry.order);
   const names=new Set();
   const hits=entry.hits.map(row=>{
    if(!text(row?.name,90)||!integer(row.count,1,999999))fail('Ungültige Trefferzahl.');
    const name=row.name.trim(),key=name.normalize('NFC').replace(/\s+/g,' ').toLocaleLowerCase('de');
    if(names.has(key))fail('Ungültige Trefferzahl.');
    names.add(key);
    return {name,count:row.count};
   });
   const result={order:entry.order,hits};
   if(entry.bestSet!==undefined){
    const best=entry.bestSet;
    if(!Array.isArray(best?.holders)||!best.holders.length||best.holders.length>100||
       !best.holders.every(row=>text(row?.name,90)&&integer(row.rounds,1,99)&&integer(best.points,-999999*row.rounds,999999*row.rounds)&&(!verified||scoreModel.validTotal(best.points,row.rounds))))fail('Ungültiger Satzrekord.');
    result.bestSet={points:best.points,holders:best.holders.map(row=>({name:row.name.trim(),rounds:row.rounds}))};
   }
   if(verified){
    if(!Array.isArray(entry.setRecords)||entry.setRecords.length>99)fail('Ungültiger Satzrekord.');
    const roundsSeen=new Set();
    result.setRecords=entry.setRecords.map(record=>{
     if(!integer(record?.rounds,1,99)||roundsSeen.has(record.rounds)||!scoreModel.validTotal(record.points,record.rounds)||!Array.isArray(record.holders)||!record.holders.length||record.holders.length>100||!record.holders.every(row=>text(row?.name,90)&&row.rounds===record.rounds))fail('Ungültiger Satzrekord.');
     roundsSeen.add(record.rounds);
     return {rounds:record.rounds,points:record.points,holders:record.holders.map(row=>({name:row.name.trim(),rounds:row.rounds}))};
    });
   }
   return result;
  });
 }
 function validate(data){
  const verified=data?.rulesVersion===3;
  if(data?.rulesVersion!==undefined&&!verified)fail('Ungültige Ergebnisversion.');
  if(!idPattern.test(data?.id||'')||!text(data.name,60)||!Array.isArray(data.ranking)||(!data.ranking.length&&!data.progress)||data.ranking.length>100||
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
   return {order:r.order,...cleanRecord(r,verified)};
  });
  const result={id:data.id,name:data.name.trim(),ranking:rank,bestRounds};
  if(verified){
   if(!integer(data.invalidSets,0,999999))fail('Ungültige Prüfmeldung.');
   result.rulesVersion=3;result.invalidSets=data.invalidSets;
   if(data.preliminaryPoints!==undefined){
    const value=data.preliminaryPoints;
    if(!value||typeof value!=='object'||Object.keys(value).length!==2)fail('Ungültige Vorrundenpunkte.');
    result.preliminaryPoints={};
    for(const mode of ['highest','lowest']){
     const entry=value[mode];
     if(!integer(entry?.throws,0,9999999)||!integer(entry.points,6*entry.throws,300*entry.throws))fail('Ungültige Vorrundenpunkte.');
     if(entry.throws<=99&&!scoreModel.validTotal(entry.points,entry.throws))fail('Unmögliche Vorrundenpunkte.');
     result.preliminaryPoints[mode]={points:entry.points,throws:entry.throws};
    }
   }
  }
  if(data.progress!==undefined){
   const p=data.progress;
   if(!integer(p?.setCount,1,20)||!integer(p.setsRemaining,0,p.setCount)||p.cancelled!==undefined&&(p.cancelled!==true||p.setsRemaining!==0))fail('Ungültiger Satzstand.');
   result.progress={setCount:p.setCount,setsRemaining:p.setsRemaining,...(p.cancelled?{cancelled:true}:{})};
  }
  if(data.liveSet!==undefined){
   const current=data.liveSet,p=result.progress;
   if(!p||p.cancelled||!p.setsRemaining||current?.setIndex!==p.setCount-p.setsRemaining+1||
      !integer(current.rounds,1,99)||!['highest','lowest'].includes(current.order)||
      !Array.isArray(current.rows)||current.rows.length>30)fail('Ungültiger Zwischenstand.');
   const seen=new Set(),rows=current.rows.map(row=>{
    if(!text(row?.name,40)||!integer(row.entered,1,current.rounds)||
       !integer(row.points,-999999*row.entered,999999*row.entered)||verified&&!scoreModel.validTotal(row.points,row.entered))fail('Ungültiger Punktestand.');
    const name=row.name.trim(),key=name.normalize('NFC').replace(/\s+/g,' ').toLocaleLowerCase('de');
    if(seen.has(key))fail('Ungültiger Punktestand.');
    seen.add(key);
    return {name,points:row.points,entered:row.entered};
   }).sort((a,b)=>(current.order==='lowest'?a.points-b.points:b.points-a.points)||a.name.localeCompare(b.name,'de'));
   result.liveSet={setIndex:current.setIndex,rounds:current.rounds,order:current.order,rows};
   if(verified){
    if(!integer(current.playerCount,1,30)||current.playerCount<rows.length||!integer(current.invalidThrows,0,current.playerCount*current.rounds))fail('Ungültiger Zwischenstand.');
    Object.assign(result.liveSet,{playerCount:current.playerCount,invalidThrows:current.invalidThrows});
   }
  }
  // Empty completed rankings are valid only when explicitly marked as no eligible players.
  const noEligible=data.noEligiblePlayers===true;
  if(data.noEligiblePlayers!==undefined&&(!noEligible||rank.length||!result.progress))fail('Ungültiger leerer Satzstand.');
  if(!rank.length&&(((!verified||!noEligible)&&(bestRounds.length||data.highestRound!==undefined))||(!noEligible&&!result.progress?.cancelled&&result.progress?.setsRemaining!==result.progress?.setCount)))fail('Ungültiger leerer Satzstand.');
  if(noEligible)result.noEligiblePlayers=true;
  if(data.highestRound!==undefined)result.highestRound=cleanRecord(data.highestRound,verified);
  if(data.milestones!==undefined)result.milestones=cleanMilestones(data.milestones,verified);
  return result;
 }
 const purpose=(source,owner,id)=>'brezel-summary:'+JSON.stringify([source,owner,id]);
 async function publish(env,source,owner,data){
  if(!owner)fail('Kein Mitgliedszugang.',403);
  const summary=validate(data),L=g.CentralLedger;
  requireToday(data.day);summary.day=data.day;
  const storedId=summary.id+'@'+summary.day;
  const payload=await L.seal(env,summary,purpose(source,owner,storedId)),updatedAt=Date.now();
  requireToday(summary.day);
  await env.DB.prepare('INSERT INTO portal_brezel_results(source,owner,group_id,updated_at,payload) VALUES(?,?,?,?,?) ON CONFLICT(source,owner,group_id) DO UPDATE SET updated_at=excluded.updated_at,payload=excluded.payload')
   .bind(source,owner,storedId,updatedAt,payload).run();
  return {saved:true,updatedAt,...(summary.milestones?{milestones:true}:{}),...(summary.rulesVersion===3?{rulesVersion:3}:{}),...(summary.preliminaryPoints?{preliminaryPoints:true}:{})};
 }
 async function list(env,source){
  const day=berlinDay();
  const found=await env.DB.prepare('SELECT owner,group_id,updated_at,payload FROM portal_brezel_results WHERE source=? AND updated_at>=? AND substr(group_id,-11)=? ORDER BY updated_at DESC LIMIT 100').bind(source,Date.now()-26*3600000,'@'+day).all();
  const groups=await Promise.all(found.results.map(async row=>({...await g.CentralLedger.open(env,row.payload,purpose(source,row.owner,row.group_id)),updatedAt:row.updated_at})));
  return {groups:groups.filter(group=>group.day===day&&day===berlinDay())};
 }
 // Preserve the encryption context for existing 300-point events.
 const celebrationPurpose=(source,owner,id)=>'brezel-300:'+JSON.stringify([source,owner,id]);
 async function celebrate(env,source,owner,data){
  const [party,round,player,extra]=typeof data.id==='string'&&data.id.length<48?data.id.split('.'):[];
  const low=data.points===6&&data.order==='lowest',high=data.points===300&&(data.order===undefined||data.order==='highest');
  if(!owner||!idPattern.test(party||'')||!/^\d{1,2}$/.test(round??'')||!/^\d{1,2}$/.test(player??'')||
     Number(round)>98||Number(player)>29||extra!==undefined||!(low||high)||!text(data.name,40)||
     /[\u0000-\u001f\u007f]/.test(data.name))fail('Ungültige Brezel-Meldung.');
  requireToday(data.day);
  const at=Date.now(),id=data.id;
  const payload=await g.CentralLedger.seal(env,{name:data.name.trim(),...(low?{points:6}:{})},celebrationPurpose(source,owner,id));
  const result=await env.DB.prepare('INSERT OR IGNORE INTO portal_brezel_celebrations(source,owner,event_id,created_at,payload) SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM portal_brezel_celebrations WHERE source=? AND owner=? AND created_at>=?)<12')
   .bind(source,owner,id,at,payload,source,owner,at-60000).run();
  if(!result.meta.changes&&!await env.DB.prepare('SELECT seq FROM portal_brezel_celebrations WHERE source=? AND owner=? AND event_id=?').bind(source,owner,id).first())
   fail('Zu viele Brezel-Meldungen.',429);
  return {accepted:true};
 }
 async function celebrations(env,source,after,withPoints){
  if(!Number.isSafeInteger(after)||after<0)fail('Ungültiger Stand der Brezel-Meldungen.');
  const recent=Date.now()-(after===0?8000:25000),day=berlinDay();
  const rows=await env.DB.prepare('SELECT seq,owner,event_id,created_at,payload FROM portal_brezel_celebrations WHERE source=? AND created_at>=? AND seq>? ORDER BY seq LIMIT 32').bind(source,recent,after).all();
  const events=await Promise.all(rows.results.filter(row=>berlinDay(row.created_at)===day).map(async row=>({id:row.seq,...await g.CentralLedger.open(env,row.payload,celebrationPurpose(source,row.owner,row.event_id))})));
  // Older Gerätehaus pages label every notification as 300.
  return {events:withPoints===true?events.map(event=>({...event,points:event.points??300})):events.filter(event=>event.points!==6)};
 }
 async function purgeCelebrations(env){
  await env.DB.prepare('DELETE FROM portal_brezel_celebrations WHERE created_at<?').bind(Date.now()-60000).run();
 }
 async function reset(env,source,confirmed){
  if(confirmed!==true)fail('Bitte das Zurücksetzen bestätigen.');
  await env.DB.batch([
   env.DB.prepare('DELETE FROM portal_brezel_results WHERE source=?').bind(source),
   env.DB.prepare('DELETE FROM portal_brezel_celebrations WHERE source=?').bind(source)
  ]);
  return {reset:true};
 }
 g.PortalBrezelResults={schema,publish,list,celebrate,celebrations,purgeCelebrations,reset};
 if(typeof module!=='undefined'&&module.exports)module.exports={validate,publish,list};
})(globalThis);
