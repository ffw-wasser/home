/* Members portal. Reuses scoped member credentials; all private payloads encrypted. */
(function(g){
 'use strict';const L=g.CentralLedger,DAY=86400000,fail=(message,status=409)=>{throw Object.assign(Error(message),{status});},checks=new WeakSet(),loads=new WeakMap(),yearLoads=new WeakMap(),yearSources=new WeakMap();
 const DEFAULT_FITNESS_MINIMUM=5;
 const ddl=[
  'CREATE TABLE IF NOT EXISTS portal_fitness_meta (id INTEGER PRIMARY KEY CHECK(id=1),activated_at INTEGER NOT NULL)',
  'INSERT OR IGNORE INTO portal_fitness_meta(id,activated_at) VALUES(1,'+Date.now()+')',
  'CREATE TABLE IF NOT EXISTS portal_fitness_history (event TEXT PRIMARY KEY,start INTEGER NOT NULL,payload TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS portal_reminder_policy (id INTEGER PRIMARY KEY CHECK(id=1),payload TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1)',
  'CREATE TABLE IF NOT EXISTS portal_event_reminders (event TEXT PRIMARY KEY,reminded_at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS portal_groups (id INTEGER PRIMARY KEY CHECK(id=1),payload TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1)',
  ...g.PortalEvidence.schema,
  ...(g.PortalBrezelResults?.schema||[]),
  ...(g.CalendarInvitations?.schema||[]),
  ...(g.PortalCalendarSubscriptions?.schema||[]),
  ...(g.CalendarGroupAccess?.schema||[]),
  ...g.PortalHydrants.schema,
  ...(g.WhatsAppPasskeys?.schema||[]),
  'CREATE TABLE IF NOT EXISTS portal_bonus_policy (id INTEGER PRIMARY KEY CHECK(id=1),payload TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1)',
  'CREATE TABLE IF NOT EXISTS portal_seat_plans (event TEXT NOT NULL, source TEXT NOT NULL, expires_at INTEGER NOT NULL, payload TEXT NOT NULL, version INTEGER NOT NULL, PRIMARY KEY(event,source))',
  'CREATE TABLE IF NOT EXISTS portal_rules (id INTEGER PRIMARY KEY CHECK(id=1),payload TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1)',
  'CREATE TABLE IF NOT EXISTS portal_birthdays (member TEXT NOT NULL,year INTEGER NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(member,year))',
  'CREATE TABLE IF NOT EXISTS portal_checkin_windows (id TEXT PRIMARY KEY, source TEXT NOT NULL, type TEXT NOT NULL, expires_at INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS portal_checkin_windows_expires ON portal_checkin_windows(expires_at)',
  "CREATE TABLE IF NOT EXISTS portal_checkin_requests (window TEXT NOT NULL REFERENCES portal_checkin_windows(id) ON DELETE CASCADE, member TEXT NOT NULL, payload TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'pending', PRIMARY KEY(window,member))",
  'CREATE TABLE IF NOT EXISTS portal_devices (id TEXT PRIMARY KEY)',
  'CREATE TABLE IF NOT EXISTS portal_roster (id INTEGER PRIMARY KEY CHECK(id=1),payload TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS portal_regulations (id INTEGER PRIMARY KEY CHECK(id=1),payload TEXT NOT NULL,version INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS portal_training (id INTEGER PRIMARY KEY CHECK(id=1),payload TEXT NOT NULL,version INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS portal_contacts (id INTEGER PRIMARY KEY CHECK(id=1),payload TEXT NOT NULL,updated_at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS portal_config (id INTEGER PRIMARY KEY CHECK(id=1),payload TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1)',
  'CREATE TABLE IF NOT EXISTS portal_calendar (id INTEGER PRIMARY KEY CHECK(id=1),payload TEXT NOT NULL,fetched_at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS portal_calendar_display (event TEXT PRIMARY KEY,payload TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1)',
  'CREATE TABLE IF NOT EXISTS portal_calendar_colors (id INTEGER PRIMARY KEY CHECK(id=1),payload TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1)',
  'CREATE TABLE IF NOT EXISTS portal_calendar_year (year INTEGER PRIMARY KEY,payload TEXT NOT NULL,fetched_at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS portal_replies (event TEXT NOT NULL,member TEXT NOT NULL,payload TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1,updated_at INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(event,member))',
  "CREATE TABLE IF NOT EXISTS portal_sends (id TEXT PRIMARY KEY,event TEXT NOT NULL,member TEXT NOT NULL,payload TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',campaign TEXT NOT NULL DEFAULT '',created_at INTEGER NOT NULL)",
  'CREATE INDEX IF NOT EXISTS portal_sends_created ON portal_sends(created_at)',
   'CREATE TABLE IF NOT EXISTS portal_browser_pairs (code_hash TEXT PRIMARY KEY,alias TEXT NOT NULL,revision TEXT NOT NULL,expires_at INTEGER NOT NULL,consumed INTEGER NOT NULL DEFAULT 0)',
   'CREATE INDEX IF NOT EXISTS portal_browser_pairs_alias ON portal_browser_pairs(alias)',
   'CREATE TABLE IF NOT EXISTS portal_browser_sessions (token_hash TEXT PRIMARY KEY,alias TEXT NOT NULL,revision TEXT NOT NULL,expires_at INTEGER NOT NULL)',
   'CREATE INDEX IF NOT EXISTS portal_browser_sessions_alias ON portal_browser_sessions(alias,revision)'
 ];
 async function ready(env){if(checks.has(env.DB))return;await env.DB.batch(ddl.map(sql=>env.DB.prepare(sql)));checks.add(env.DB);}
 const open=(env,row,purpose)=>row?L.open(env,row.payload,purpose):null;
 async function config(env){const c=await open(env,await env.DB.prepare('SELECT * FROM portal_config WHERE id=1').first(),'portal-config');return c?{...c,reminders:false}:null;}
 function calendarURL(value){let u;try{u=new URL(value);}catch{fail('Bitte den öffentlichen Google-iCal-Link eingeben.',400);}if(u.origin!=='https://calendar.google.com'||!/^\/calendar\/ical\/[^/]+\/public\/basic\.ics$/.test(u.pathname)||u.search||u.hash||u.username||u.password)fail('Bitte die öffentliche iCal-Adresse aus Google Kalender verwenden.',400);return u.href;}
 // Keep the legacy public URL as the identity, independently of the read credential.
 function privateCalendarURL(value,identity){
  if(typeof value!=='string'||value.length>2048)fail('Bitte die geheime iCal-Adresse des bestehenden Google-Kalenders eingeben.',400);
  let u,match,id;try{u=new URL(value);match=/^\/calendar\/ical\/([^/]+)\/private-([A-Za-z0-9_-]{16,128})\/basic\.ics$/.exec(u.pathname);id=match&&decodeURIComponent(match[1]);}catch{}
  if(!u||u.origin!=='https://calendar.google.com'||u.username||u.password||u.search||u.hash||!match||!id||id.length>1024||/[\s/\\\x00-\x1f]/.test(id)||id==='primary')fail('Bitte die geheime iCal-Adresse des bestehenden Google-Kalenders eingeben.',400);
  const canonical='https://calendar.google.com/calendar/ical/'+encodeURIComponent(id)+'/public/basic.ics';
  if(identity){let known;try{known=decodeURIComponent(new URL(calendarURL(identity)).pathname.split('/')[3]);}catch{}if(known!==id)fail('Die geheime Adresse gehört nicht zum bestehenden Kalender. Die Terminzuordnung bleibt unverändert.',409);}
  return {url:u.href,identity:identity||canonical};
 }
 const sourceKey=c=>c?c.calendarUrl+'|'+(c.privateCalendarRevision||''):'';
 const sourceRevision=c=>c?.privateCalendarRevision||'';
 async function sourceProjection(c,range=null,db=null,force=false){
  try{
   if(!db)return await projection(c.calendarUrl,range,c.privateCalendarUrl||c.calendarUrl);
   const key=sourceKey(c)+'|'+(c.privateCalendarUrl||''),previous=yearSources.get(db);
   let entry=previous;
   if(!entry||entry.key!==key||!entry.pending&&(force||entry.fetchedAt<=Date.now()-60000)){
    entry={key,fetchedAt:0,raw:null,pending:null};yearSources.set(db,entry);
    entry.pending=download(c.privateCalendarUrl||c.calendarUrl).then(raw=>{entry.raw=raw;entry.fetchedAt=Date.now();return raw;}).catch(error=>{if(yearSources.get(db)===entry)yearSources.delete(db);throw error;}).finally(()=>{entry.pending=null;});
   }
   const raw=entry.pending?await entry.pending:entry.raw;
   return await projection(c.calendarUrl,range,c.privateCalendarUrl||c.calendarUrl,raw);
  }catch(error){if(c.privateCalendarUrl)fail('Privater Google-Kalender konnte nicht gelesen werden. Geheime iCal-Adresse und Google-Freigabe prüfen. Die gespeicherte Verbindung bleibt erhalten.',503);throw error;}
 }
 async function saveCalendarConnection(env,row,c,events){
  const payload=await L.seal(env,c,'portal-config'),cal=await L.seal(env,{events,sourceRevision:sourceRevision(c)},'portal-calendar'),fetchedAt=Date.now();
  const update=row?env.DB.prepare('UPDATE portal_config SET payload=?,version=version+1 WHERE id=1 AND version=?').bind(payload,row.version):env.DB.prepare('INSERT INTO portal_config(id,payload) SELECT 1,? WHERE NOT EXISTS(SELECT 1 FROM portal_config WHERE id=1)').bind(payload);
  const results=await env.DB.batch([update,env.DB.prepare('INSERT INTO portal_calendar(id,payload,fetched_at) SELECT 1,?,? WHERE EXISTS(SELECT 1 FROM portal_config WHERE id=1 AND payload=?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,fetched_at=excluded.fetched_at').bind(cal,fetchedAt,payload)]);
  if(!results[0].meta.changes)fail('Kalenderverbindung wurde gleichzeitig geändert. Bitte neu laden.',409);
  yearLoads.delete(env.DB);yearSources.delete(env.DB);return {ok:true,count:events.length,version:row?row.version+1:1,private:!!c.privateCalendarUrl,checkedAt:fetchedAt};
 }
 async function download(url){
  let response;try{response=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(20000),headers:{Accept:'text/calendar'}});}catch{fail('Google-Kalender derzeit nicht erreichbar. Bitte später erneut prüfen.',503);}if(!response.ok)throw Object.assign(Error('Google-Kalender derzeit nicht erreichbar. Bitte später erneut prüfen.'),{status:503,googleStatus:response.status});
  if(Number(response.headers.get('content-length'))>2000000)fail('Der Kalender ist zu groß.',400);
  const reader=response.body.getReader(),chunks=[];let size=0;try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>2000000)fail('Der Kalender ist zu groß.',400);chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}return new TextDecoder().decode(bytes);
 }
 async function publicReadability(url){
  try{const raw=await download(url);return raw.trimStart().startsWith('BEGIN:VCALENDAR')&&/BEGIN:VEVENT/.test(raw)?'readable':'unknown';}
  catch(error){return [401,403,404,410].includes(error.googleStatus)?'blocked':'unknown';}
 }
 async function projection(url,range=null,readUrl=url,raw=null){raw=raw??await download(readUrl);const items=g.PortalCalendar.parse(raw,Date.now(),range),events=[],series=new Map();for(const item of items){const {key,seriesKey,...rest}=item;if(!series.has(seriesKey))series.set(seriesKey,await hash('h2o-series/v1:'+url+':'+seriesKey));events.push({id:await hash('h2o-event/v1:'+url+':'+key),seriesId:series.get(seriesKey),...rest});}return events;}
 async function yearCalendar(env,year,ctx,background=false,force=false,annualDisplay=false){
  if(!Number.isInteger(year)||year<2000||year>2100)fail('Bitte ein Jahr von 2000 bis 2100 wählen.',400);
  const c=await config(env);if(!c)return {year,configured:false,events:[],fetchedAt:null,stale:true};
  const range={from:Date.parse(year+'-01-01T00:00:00+01:00'),to:Date.parse((year+1)+'-01-01T00:00:00+01:00')};
  // Keep only raw projections in this bounded, per-database memory cache.
  // Rules, roster and recipient restrictions are applied afresh on every read.
  let years=yearLoads.get(env.DB);if(!years){years=new Map();yearLoads.set(env.DB,years);}
  for(const [key,value] of years)if(value.source!==sourceKey(c))years.delete(key);
  let entry=years.get(year);
  if(!entry||!entry.pending&&(force||entry.fetchedAt<=Date.now()-300000)){
   const previous=entry;entry={source:sourceKey(c),fetchedAt:0,pending:null,fallback:null};let snapshotReady;entry.snapshotReady=new Promise(resolve=>snapshotReady=resolve);years.set(year,entry);
   while(years.size>3)years.delete(years.keys().next().value);
   entry.pending=(async()=>{let fallback=previous?.events?{events:previous.events,fetchedAt:previous.fetchedAt}:null;
    try{
     // Encrypted snapshots also serve cold isolates without recalculating every
     // historical series. They never contain recipient decisions or reply data.
     const row=await env.DB.prepare('SELECT * FROM portal_calendar_year WHERE year=?').bind(year).first(),saved=await open(env,row,'portal-calendar-year:'+year);if(saved?.calendarUrl===c.calendarUrl&&(saved.sourceRevision||'')===sourceRevision(c)&&Array.isArray(saved.events)&&(!fallback||row.fetched_at>fallback.fetchedAt))fallback={events:saved.events,fetchedAt:row.fetched_at};
     entry.fallback=fallback;snapshotReady();
     if(!force&&fallback&&fallback.fetchedAt>Date.now()-300000){entry.events=fallback.events;entry.fetchedAt=fallback.fetchedAt;return {events:entry.events,fetchedAt:entry.fetchedAt,stale:false};}
     const events=await sourceProjection(c,range,env.DB,force),fetchedAt=Date.now();
     const currentRow=await env.DB.prepare('SELECT * FROM portal_config WHERE id=1').first();if(sourceKey(await open(env,currentRow,'portal-config'))!==sourceKey(c))fail('Kalenderverbindung wurde geändert. Bitte aktualisieren.');
     const payload=await L.seal(env,{calendarUrl:c.calendarUrl,sourceRevision:sourceRevision(c),events},'portal-calendar-year:'+year);
     const written=await env.DB.prepare('INSERT INTO portal_calendar_year(year,payload,fetched_at) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM portal_config WHERE id=1 AND payload=?) ON CONFLICT(year) DO UPDATE SET payload=excluded.payload,fetched_at=excluded.fetched_at WHERE portal_calendar_year.fetched_at<=excluded.fetched_at').bind(year,payload,fetchedAt,currentRow.payload).run();if(!written.meta.changes)fail('Kalenderverbindung wurde geändert. Bitte aktualisieren.');
     entry.events=events;entry.fetchedAt=fetchedAt;return {events,fetchedAt,stale:false};
    }
    catch(error){if(fallback){entry.events=fallback.events;entry.fetchedAt=fallback.fetchedAt;return {events:entry.events,fetchedAt:entry.fetchedAt,stale:true};}if(years.get(year)===entry)years.delete(year);throw error;}
    finally{snapshotReady();entry.pending=null;entry.fallback=null;}})();
  }
  let cal;
  if(background&&ctx?.waitUntil&&entry.pending){
   const pending=entry.pending;await entry.snapshotReady;
   if(entry.pending&&entry.fallback&&(force||entry.fallback.fetchedAt<=Date.now()-300000)){
    // Return the encrypted snapshot before Google; apply current rules below.
    ctx.waitUntil(pending.catch(()=>{}));cal={events:entry.fallback.events,fetchedAt:entry.fallback.fetchedAt,stale:true,refreshing:true};
   }else cal=await pending;
  }else cal=entry.pending?await entry.pending:{events:entry.events,fetchedAt:entry.fetchedAt,stale:false};
  if(sourceKey(await config(env))!==sourceKey(c))fail('Kalenderverbindung wurde geändert. Bitte aktualisieren.');
  return {year,...await decorate(env,{configured:true,...cal},c,ctx,true,true,annualDisplay)};
 }
 async function calendar(env,force=false,configuration){
  const c=configuration===undefined?await config(env):configuration;if(!c)return {configured:false,events:[],fetchedAt:null,stale:true};
  const row=await env.DB.prepare('SELECT * FROM portal_calendar WHERE id=1').first(),snapshot=await open(env,row,'portal-calendar'),old=snapshot&&(snapshot.sourceRevision||'')===sourceRevision(c)?row:null;if(old&&!force&&old.fetched_at>Date.now()-60000)return {...snapshot,configured:true,fetchedAt:old.fetched_at,stale:false};
  const running=loads.get(env.DB);if(running?.source===sourceKey(c))return running.promise;
  const promise=(async()=>{try{const events=await sourceProjection(c,null,env.DB,force),fetchedAt=Date.now(),payload=await L.seal(env,{events,sourceRevision:sourceRevision(c)},'portal-calendar');
    // A concurrent administrator change cannot publish the previous calendar.
    const currentRow=await env.DB.prepare('SELECT * FROM portal_config WHERE id=1').first(),current=await open(env,currentRow,'portal-config');if(sourceKey(current)!==sourceKey(c))fail('Kalenderverbindung wurde geändert. Bitte aktualisieren.');
    const saved=await env.DB.prepare('INSERT INTO portal_calendar(id,payload,fetched_at) SELECT 1,?,? WHERE EXISTS(SELECT 1 FROM portal_config WHERE id=1 AND payload=?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,fetched_at=excluded.fetched_at').bind(payload,fetchedAt,currentRow.payload).run();if(!saved.meta.changes)fail('Kalenderverbindung wurde geändert. Bitte aktualisieren.');return {configured:true,events,fetchedAt,stale:false};
   }catch(e){if(!old||sourceKey(await config(env))!==sourceKey(c))throw e;return {...await open(env,old,'portal-calendar'),configured:true,fetchedAt:old.fetched_at,stale:true};}})();loads.set(env.DB,{source:sourceKey(c),promise});try{return await promise;}finally{if(loads.get(env.DB)?.promise===promise)loads.delete(env.DB);}
 }
 function nameKey(value){return String(value).toLocaleLowerCase('de-DE').replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue').replace(/ß/g,'ss').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').match(/[a-z]+/g)?.sort().join(' ')||'';}
 function detected(e,roster){
  if(g.CalendarPresentation.isInfo(e.title))return {kind:'info',sessionType:null,memberId:null};
  if(e.birthdayHint){const title=e.title.replace(/geburtstag|birthday|geb\.|🎂/gi,' ').replace(/\b(?:von|happy)\b/gi,' '),key=nameKey(title),matches=(roster?.members||[]).filter(m=>nameKey(m.name)===key);return {kind:'birthday',sessionType:null,memberId:matches.length===1?matches[0].id:null};}
  if(/(?:^|[\s:-])veranstaltung(?:$|[\s:,-])/i.test(e.title))return {kind:'probe',sessionType:'Veranstaltung',attendanceType:'Veranstaltung',memberId:null};
  if(/(?:^|[\s:-])fitness(?:$|[\s:,-])/i.test(e.title))return {kind:'probe',sessionType:'Fitness',attendanceType:'Fitness',memberId:null};
  if(/(?:^|[\s:-])unterricht(?:$|[\s:,-])/i.test(e.title))return {kind:'probe',sessionType:'Sonderprobe',attendanceType:'Unterricht',memberId:null};
  if(/ausschuss[\s-]*sitzung/i.test(e.title))return {kind:'probe',sessionType:'Sonderprobe',attendanceType:'Ausschuss Sitzung',memberId:null};
  return {kind:'probe',sessionType:!/sonderprobe/i.test(e.title)&&/(?:^|[\s-])probe(?:$|[\s:,-])|gesamtprobe|hauptprobe|übungsprobe/i.test(e.title)?'Probe':'Sonderprobe',memberId:null};
 }
 async function audienceGroups(env){
  const row=await env.DB.prepare('SELECT * FROM portal_groups WHERE id=1').first();
  const value=row?await open(env,row,'portal-groups'):{groups:g.PortalGroups.defaults()};
  // Corrupt or missing persisted groups must never turn a restricted audience into everyone.
  if(!value||!Array.isArray(value.groups))fail('Gruppendaten konnten nicht sicher gelesen werden.',503);
  const groups=g.PortalGroups.validate(value.groups);
  if(!groups.some(group=>g.PortalGroups.normalize(group.name)==='fitness'))groups.push({...g.PortalGroups.defaults().find(group=>group.id==='fitness'),id:groups.some(group=>group.id==='fitness')?'fitness-default': 'fitness'});
  if(!groups.some(group=>group.id==='events'))groups.push(g.PortalGroups.defaults().find(group=>group.id==='events'));
  const observerIds=value.observerIds??[];
  if(!Array.isArray(observerIds)||observerIds.length>500||new Set(observerIds).size!==observerIds.length||observerIds.some(id=>typeof id!=='string'||!id||id.length>200))fail('Beobachter konnten nicht sicher gelesen werden.',503);
  return {groups,observerIds,version:row?.version||0};
 }
 async function groupData(env){const current=await audienceGroups(env),row=await env.DB.prepare('SELECT * FROM portal_roster WHERE id=1').first(),roster=await open(env,row,'portal-roster');return {...current,rosterPayload:row?.payload||null,rosterUpdatedAt:roster?.updatedAt||null,members:(roster?.members||[]).map(({id,name})=>({id,name}))};}
 // Reply validation needs current rules, audiences and completion state, never presentation colours.
 async function decorate(env,cal,configuration,ctx,includeColors=true,includeYearGroups=false,annualDisplay=false){
  const row=await env.DB.prepare('SELECT * FROM portal_rules WHERE id=1').first(),rules=await open(env,row,'portal-rules')||{},roster=await open(env,await env.DB.prepare('SELECT * FROM portal_roster WHERE id=1').first(),'portal-roster'),groups=await audienceGroups(env);
  const reminded=new Map((await env.DB.prepare('SELECT event,reminded_at FROM portal_event_reminders').all()).results.map(r=>[r.event,r.reminded_at]));
  const fitnessGroup=groups.groups.find(group=>g.PortalGroups.normalize(group.name)==='fitness');
  const resolveAudience=g.PortalGroups.resolver(groups.groups,roster),design=includeColors?await calendarColors(env):{colors:{},version:0},googleColors=includeColors?await g.GoogleCalendarColors.read(env,configuration===undefined?await config(env):configuration,cal.events,ctx):{status:'not-requested',colors:new Map()},display=new Map();for(const item of (await env.DB.prepare('SELECT * FROM portal_calendar_display').all()).results)display.set(item.event,{...await open(env,item,'calendar-display:'+item.event),version:item.version});
  return {...cal,...(includeYearGroups?{yearLegendColors:g.CalendarPresentation.yearLegendColors(groups.groups,annualDisplay)}:{}),googleColorStatus:googleColors.status,colors:design.colors,colorVersion:design.version,displayFeatureVersion:1,rulesVersion:row?.version||0,groupsVersion:groups.version,rosterUpdatedAt:roster?.updatedAt||null,events:cal.events.map(e=>{
   const rule=rules[e.id]||rules[e.seriesId],source=g.CalendarPresentation.instructions(e.description),fields=source.fields,issues=[...source.issues],auto=detected(e,roster);
   const controlled=auto.kind!=='info'&&auto.kind!=='birthday';
   if(controlled&&fields.type){auto.kind=['other','info'].includes(fields.type)?fields.type:'probe';auto.attendanceType=auto.kind==='probe'?fields.type:null;auto.sessionType=auto.kind==='probe'?(['Fitness','Veranstaltung'].includes(fields.type)?fields.type:fields.type==='Allgemeine Probe'?'Probe':'Sonderprobe'):null;}
   const kind=g.CalendarPresentation.isInfo(e.title)?'info':rule?.kind||auto.kind,sessionType=kind==='probe'?(rule?.sessionType||auto.sessionType||'Sonderprobe'):null;
   // Mobile Google entries need no desktop add-on step. Explicit groups and local rules still win.
   const defaultAudience=!rule&&fields.group===undefined,activeGroups=groups.groups.filter(group=>group.enabled&&group.source==='active');
   let automaticAudience=kind!=='probe'?{recipientIds:[],groupIds:[]}:defaultAudience?{
    recipientIds:[...new Set(activeGroups.flatMap(group=>g.PortalGroups.members(group,roster)))],
    groupIds:activeGroups.map(group=>group.id)
   }:resolveAudience(['Fitness','Veranstaltung'].includes(auto.attendanceType)?auto.attendanceType:e.title);
   if((kind==='probe'||kind==='info')&&fields.group!==undefined){
    const enabled=groups.groups.filter(group=>group.enabled),find=name=>enabled.find(group=>g.PortalGroups.normalize(group.name)===g.PortalGroups.normalize(name));
    const exact=find(fields.group),names=exact?[fields.group]:fields.group.split(';').map(value=>value.trim()),selected=names.map(find);
    if(!roster||selected.some(group=>!group)){issues.push('Gruppe unbekannt, deaktiviert oder Mitgliederstand fehlt: '+fields.group);automaticAudience={recipientIds:[],groupIds:[]};}
    else automaticAudience={recipientIds:[...new Set(selected.flatMap(group=>g.PortalGroups.members(group,roster)))],groupIds:selected.map(group=>group.id)};
   }
   const recipientMode=rule?(rule.recipientMode||'legacy'):'automatic',meta=display.get(e.id)||{};
   // Information is not an appointment. A Google release requires an explicit,
   // resolvable group (never the default audience). Existing local visibility
   // decisions continue to take precedence, including an explicit hidden state.
   const infoFromGoogle=kind==='info'&&(meta.infoVisible===undefined||meta.infoVisible===null);
   if(kind==='info'&&g.CalendarPresentation.isInfo(e.title)&&fields.type!=null&&fields.type!=='info')issues.push('INFO-Titel und Terminart widersprechen sich.');
   if(infoFromGoogle&&fields.release===true&&fields.group===undefined)issues.push('Für die Informationsfreigabe in Google bitte eine Gruppe angeben.');
   const infoVisible=kind==='info'&&(infoFromGoogle?fields.release===true&&fields.group!==undefined&&issues.length===0&&automaticAudience.recipientIds.length>0:meta.infoVisible===true);

   let groupRecipients=[];if(recipientMode==='groups')try{groupRecipients=g.PortalGroups.selection(rule.groupIds,rule.includeIds||[],rule.excludeIds||[],groups.groups,roster);}catch{issues.push('Gruppen-Auswahl bitte erneut prüfen.');}
   const individual=recipientMode==='individual';
   const selectedGroupIds=recipientMode==='groups'?rule.groupIds:individual?[]:automaticAudience.groupIds;
   let yearAssigned=[];
   if(includeYearGroups){
    yearAssigned=groups.groups.filter(group=>selectedGroupIds.includes(group.id));
    if(kind==='probe'&&individual&&fields.group!==undefined)yearAssigned=groups.groups.filter(group=>automaticAudience.groupIds.includes(group.id));
    if(kind==='probe'&&fields.group===undefined&&recipientMode!=='groups'&&yearAssigned.every(group=>group.general)){
     // Older calendar entries can contain just the established OR abbreviation.
     // This is a purely visual fallback: recipient IDs and replies never change.
     const title=' '+g.PortalGroups.normalize(e.title)+' ',councils=groups.groups.filter(group=>group.enabled&&g.CalendarPresentation.yearGroupKeys([group.name])[0]==='or');
     if(councils.length===1&&(/(?:^| )or(?: |$)|(?:^| )ortschaftsrat(?: |$)/.test(title)))yearAssigned=councils;
    }
   }

   const selectedIndividuals=individual?(rule.recipientIds||[]).filter(id=>roster?.members.some(member=>member.id===id&&member.fitnessTrainer!==true)):null;
   const recipientIds=kind==='info'?(infoFromGoogle?automaticAudience.recipientIds:(meta.recipientIds??null)):individual?selectedIndividuals:kind!=='probe'?null:recipientMode==='groups'?groupRecipients:recipientMode==='automatic'?(rule&&((rule.groupsVersion>0&&!groups.version)||!roster)?[]:automaticAudience.recipientIds):Array.isArray(rule?.recipientIds)?rule.recipientIds:null;
   if(!rule&&fields.release!==false&&kind==='probe'&&!automaticAudience.recipientIds.length)issues.push('Keine Mitglieder für die Freigabe zugeordnet.');
   const clothingValue=rule?.clothing??fields.clothing??(kind==='probe'?(sessionType==='Fitness'?'Sportkleidung':sessionType==='Probe'?'Einsatzkleidung':'Tagesdienst'):'');
   const attendanceType=kind==='probe'?(rule?.attendanceType||auto.attendanceType||(sessionType==='Probe'?'Allgemeine Probe':'Sonderprobe')):null;
   const fitness=attendanceType==='Fitness'||sessionType==='Fitness';
   if(annualDisplay){
    // Historical Fitness entries without a specific group use the Fitness
    // display setting; never change their actual recipients or replies.
    if(fitness&&fitnessGroup&&fields.group===undefined&&recipientMode!=='groups'&&yearAssigned.every(group=>group.general))yearAssigned=[fitnessGroup];
    if(yearAssigned.length){
     yearAssigned=yearAssigned.filter(g.PortalGroups.yearPlanVisible);
     if(!yearAssigned.length)return null;
    }
   }
   const configuredMinimum=fitnessGroup?.minimumParticipation??fields.minimumParticipation??DEFAULT_FITNESS_MINIMUM;
   const maximumParticipation=fitnessGroup?.maximumParticipation??Math.max(configuredMinimum,g.PortalGroups.DEFAULT_FITNESS_MAXIMUM);
   const minimumParticipation=Math.min(configuredMinimum,maximumParticipation);
   const tacticalStaffing=attendanceType==='Allgemeine Probe'&&groups.groups.some(group=>group.enabled&&group.general&&selectedGroupIds.includes(group.id));
   const attendanceRequiredOverride=typeof rule?.attendanceRequiredOverride==='boolean'?rule.attendanceRequiredOverride:null;
   // For mixed groups capture is required if any assigned group requires it.
   // Legacy, individual and manually chosen audiences keep the capture default.
   const assignedGroups=['groups','automatic'].includes(recipientMode)?selectedGroupIds:[];
   const groupAttendanceRequired=!assignedGroups.length||assignedGroups.some(id=>groups.groups.find(group=>group.id===id&&group.enabled)?.attendanceRequired!==false);
   const attendanceRequired=attendanceRequiredOverride??groupAttendanceRequired;
   const staffingRequirements=kind==='probe'&&attendanceType!=='Fitness'?rule?.staffingRequirements??null:null;
   const organizerId=kind==='probe'&&attendanceType!=='Fitness'&&roster?.members.some(member=>member.id===rule?.organizerId&&member.leader===true&&member.fitnessTrainer!==true)?rule.organizerId:null;
   return {...e,...(includeYearGroups?{yearGroups:g.CalendarPresentation.yearGroupKeys(yearAssigned.map(group=>group.name)),yearGroupColors:g.CalendarPresentation.yearGroupColors(yearAssigned)}:{}),...(kind==='probe'?{attendanceRequired,attendanceRequiredOverride}:{}),staffingRequirements,tacticalStaffing,organizerId,...(fitness?{minimumParticipation,maximumParticipation}:{}),observerIds:(kind==='probe'&&!individual||kind==='info'&&infoFromGoogle&&infoVisible)?(groups.observerIds||[]).filter(id=>roster?.members.some(member=>member.id===id&&member.fitnessTrainer!==true)):[],completedAt:meta.completedStart===e.start&&Number.isSafeInteger(meta.completedAt)?meta.completedAt:null,remindedAt:reminded.get(e.id)||null,...(googleColors.colors.get(g.GoogleCalendarColors.eventKey(e))?{googleColor:googleColors.colors.get(g.GoogleCalendarColors.eventKey(e)).color}:{}),description:source.note,note:g.CalendarPresentation.plain(meta.note??source.note),noteOverride:meta.note!=null,displayVersion:meta.version||0,infoVisible,...(kind==='info'?{infoVisibilityMode:infoFromGoogle?'google':'manual'}:{}),location:kind==='info'?'':rule?.location??(e.location||'GH Wasser'),kind,sessionType:kind==='probe'&&['Fitness','Veranstaltung'].includes(rule?.attendanceType||auto.attendanceType)?(rule?.attendanceType||auto.attendanceType):sessionType,clothing:clothingValue==='Tagdienst'?'Tagesdienst':clothingValue==='Einsatz'?'Einsatzkleidung':clothingValue,automatic:!rule,googleManaged:!rule,googleIssues:issues,approved:kind==='probe'&&(rule?rule.kind==='probe'&&rule.approved===true:fields.release!==false&&!issues.length),memberId:kind==='birthday'?(rule?rule.memberId||null:auto.memberId):null,recipientIds,recipientMode,groupIds:selectedGroupIds,...(recipientMode==='groups'?{includeIds:rule.includeIds||[],excludeIds:rule.excludeIds||[]}:{}),automaticRecipientIds:automaticAudience.recipientIds,attendanceType};
  }).filter(Boolean)};
 }
 async function calendarColors(env,data={}){
  const row=await env.DB.prepare('SELECT * FROM portal_calendar_colors WHERE id=1').first(),current=row?await open(env,row,'calendar-colors'):g.CalendarPresentation.defaults();
  if(data.colors===undefined)return {colors:current,version:row?.version||0};
  let colors;try{colors=g.CalendarPresentation.validate(data.colors);}catch(e){fail(e.message,400);}
  if(data.expectedVersion!==(row?.version||0))fail('Farben wurden inzwischen geändert. Bitte neu laden.');
  const payload=await L.seal(env,colors,'calendar-colors'),saved=row?await env.DB.prepare('UPDATE portal_calendar_colors SET payload=?,version=version+1 WHERE id=1 AND version=?').bind(payload,row.version).run():await env.DB.prepare('INSERT OR IGNORE INTO portal_calendar_colors(id,payload) VALUES(1,?)').bind(payload).run();
  if(!saved.meta.changes)fail('Farben wurden gleichzeitig geändert. Bitte neu laden.');return {colors,version:(row?.version||0)+1};
 }
 async function saveCalendarDisplay(env,data,cal,roster){
  const event=cal.events.find(e=>e.id===data.eventId);if(!event)fail('Kalendereintrag nicht mehr vorhanden.',404);if(cal.stale)fail('Kalenderstand bitte zuerst aktualisieren.',503);
  if(data.note!==null&&(typeof data.note!=='string'||data.note.length>4000))fail('Zusatzinfo darf höchstens 4000 Zeichen enthalten.',400);
  const googleInfo=event.kind==='info'&&data.infoVisible===null;
  if((typeof data.infoVisible!=='boolean'&&!googleInfo)||event.kind!=='info'&&data.infoVisible||googleInfo&&data.recipientIds!==null)fail('Ungültige Informationsfreigabe.',400);
  if(data.recipientIds!==null&&(!Array.isArray(data.recipientIds)||data.recipientIds.length>500||new Set(data.recipientIds).size!==data.recipientIds.length||data.recipientIds.some(id=>!roster?.members.some(m=>m.id===id))))fail('Bitte gültige Mitglieder wählen.',400);
  if(event.kind==='info'&&data.infoVisible&&Array.isArray(data.recipientIds)&&!data.recipientIds.length)fail('Bitte mindestens eine Person wählen oder die H2O-Anzeige ausschalten.',400);
  const row=await env.DB.prepare('SELECT * FROM portal_calendar_display WHERE event=?').bind(event.id).first();if(data.expectedVersion!==(row?.version||0))fail('Zusatzinfo wurde inzwischen geändert. Bitte neu laden.');
  const before=await open(env,row,'calendar-display:'+event.id)||{};
  const value={...before,note:data.note===null?null:g.CalendarPresentation.plain(data.note),...(event.kind==='info'?{infoVisible:data.infoVisible,recipientIds:data.recipientIds}:{})},payload=await L.seal(env,value,'calendar-display:'+event.id);
  const saved=row?await env.DB.prepare('UPDATE portal_calendar_display SET payload=?,version=version+1 WHERE event=? AND version=?').bind(payload,event.id,row.version).run():await env.DB.prepare('INSERT OR IGNORE INTO portal_calendar_display(event,payload) VALUES(?,?)').bind(event.id,payload).run();
  if(!saved.meta.changes)fail('Zusatzinfo wurde gleichzeitig geändert. Bitte neu laden.');return {...value,version:(row?.version||0)+1};
 }
 async function completeAttendance(env,data,cal){
  const event=cal.events.find(e=>e.id===data.eventId&&e.kind==='probe');
  if(!event)fail('Kalendertermin nicht mehr vorhanden.',404);
  if(cal.stale)fail('Kalenderstand vor Abschluss bitte aktualisieren.',503);
  if(data.eventStart!==event.start)fail('Kalendertermin wurde verschoben. Bitte neu laden.',409);
  if(event.start>Date.now())fail('Ein zukünftiger Termin kann noch nicht abgeschlossen werden.',400);
  if(typeof data.sessionId!=='string'||!data.sessionId||data.sessionId.length>200||/[\x00-\x1f\x7f]/.test(data.sessionId))fail('Ungültige Erfassungskennung.',400);
  const row=await env.DB.prepare('SELECT * FROM portal_calendar_display WHERE event=?').bind(event.id).first(),before=await open(env,row,'calendar-display:'+event.id)||{};
  if(before.completedStart===event.start&&Number.isSafeInteger(before.completedAt))return {ok:true,completedAt:before.completedAt};
  const completedAt=Date.now(),payload=await L.seal(env,{...before,completedAt,completedStart:event.start,completedSessionId:data.sessionId},'calendar-display:'+event.id);
  const saved=row?await env.DB.prepare('UPDATE portal_calendar_display SET payload=?,version=version+1 WHERE event=? AND version=?').bind(payload,event.id,row.version).run():await env.DB.prepare('INSERT OR IGNORE INTO portal_calendar_display(event,payload) VALUES(?,?)').bind(event.id,payload).run();
  if(!saved.meta.changes)fail('Kalenderstand wurde gleichzeitig geändert. Abschluss erneut prüfen.',409);
  return {ok:true,completedAt};
 }
 function isRecipient(event,memberId){return !Array.isArray(event.recipientIds)||event.recipientIds.includes(memberId);}
 const tacticalRoles=g.TacticsEngine.GROUP_ROLES;
 function validStaffingProfile(profile){
  const validNumbers=(values,max)=>values&&typeof values==='object'&&!Array.isArray(values)&&Object.entries(values).every(([role,value])=>tacticalRoles.includes(role)&&Number.isInteger(value)&&value>=0&&value<=max);
  return profile&&Number.isInteger(profile.year)&&profile.year>=2000&&profile.year<=2100&&
   Array.isArray(profile.roles)&&profile.roles.length<=tacticalRoles.length&&profile.roles.every(role=>tacticalRoles.includes(role)&&role!=='Maschinist')&&
   Array.isArray(profile.vehicles)&&profile.vehicles.length<=2&&profile.vehicles.every(vehicle=>['LF','TSF'].includes(vehicle))&&
   validNumbers(profile.actuals,100000)&&validNumbers(profile.targets,99);
 }
 function staffingCandidates(people,year){
  return people.map(member=>{
   const profile=member.staffingProfile;
   const roles=g.TacticsEngine.crewRoles(profile?.roles||member.replyRoles?.filter(role=>role==='ATF')||[],false).filter(role=>role!=='GF');
   if(member.leader)roles.push('GF');
   const candidate={...member,machinistVehicles:profile?.vehicles||[]};
   if(candidate.machinistVehicles.length||member.replyRoles?.includes('Maschinist'))roles.push('Maschinist');
   const options=roles.map(role=>{
    const actual=profile?.year===year?profile.actuals[role]||0:0,target=profile?.targets[role]||0;
    return {role,score:g.TacticsEngine.roleScore(Math.max(0,target-actual),actual,target)};
   }).sort((a,b)=>b.score-a.score||a.role.localeCompare(b.role,'de'));
   return {member:candidate,name:member.name,breathingActive:member.agt===true&&member.ageDepartment!==true,options,preferred:options[0]};
  });
 }
 function staffingProposalAssignments(assignments,people){
  const byId=new Map(people.map(member=>[member.id,member]));
  const surnamesByFirstName=new Map();
  const records=assignments.map(assignment=>{
   const firstName=byId.get(assignment.memberId)?.firstName?.trim();
   const fullName=assignment.name.trim();
   if(!firstName||!fullName.endsWith(' '+firstName))return {assignment};
   const surname=fullName.slice(0,-firstName.length).trim().normalize('NFC');
   const key=firstName.normalize('NFC').toLocaleLowerCase('de');
   const surnameLetters=Array.from(surname);
   const letters=Array.from(surname.toLocaleLowerCase('de'));
   if(!surnamesByFirstName.has(key))surnamesByFirstName.set(key,[]);
   const peers=surnamesByFirstName.get(key);
   peers.push(letters);
   return {assignment,firstName,surnameLetters,letters,peers};
  });
  return records.map(({assignment:{memberId,...assignment},firstName,surnameLetters,letters,peers})=>{
   if(!firstName)return assignment;
   let length=1;
   for(const peer of peers){
    if(peer===letters)continue;
    let shared=0;
    while(shared<letters.length&&letters[shared]===peer[shared])shared++;
    length=Math.max(length,shared+1);
   }
   const shortName=firstName+' '+surnameLetters.slice(0,length).join('')+(length<surnameLetters.length?'.':'');
   return {...assignment,shortName};
  });
 }
 function staffingSeatIssue(person,{role,requirement,vehicle}){
  const {member,options}=person,stored=member.staffingProfile?.roles||[];
  if(vehicle&&(role==='Maschinist'||requirement==='Maschinist')&&!g.TacticsEngine.canDriveVehicle(member,vehicle))return 'Fahrberechtigung für '+vehicle+' fehlt.';
  if(tacticalRoles.includes(role)&&!options.some(option=>option.role===role))return g.CalendarPresentation.crewRoleLabel(role)+' nicht hinterlegt.';
  if(requirement==='AGT')return member.agt===true?'':'Atemschutzqualifikation nicht hinterlegt.';
  if(requirement==='TF')return ['ATF','WTF','STF'].some(role=>stored.includes(role))||member.replyRoles?.includes('ATF')?'':'Truppführerqualifikation nicht hinterlegt.';
  return !requirement||options.some(option=>option.role===requirement)?'':g.CalendarPresentation.crewRoleLabel(requirement)+' nicht hinterlegt.';
 }
 function staffingAssignment(person,{role,requirement,vehicle}){
  const additionalRoles=['GF','Maschinist','AGT'].filter(extra=>extra!==role&&(extra==='AGT'?person.breathingActive:person.options.some(option=>option.role===extra)));
  return {memberId:person.member.id,role,name:person.name,...(vehicle?{vehicle}:{}),
   ...(requirement&&requirement!==role?{requirement}:{}),...(additionalRoles.length?{additionalRoles}:{}),
   ...(g.TacticsEngine.STANDARD_CREW_ROLES.includes(role)?{withoutBreathing:!person.breathingActive}:{})};
 }
 function staffingLevel(people,required,roles,standard=[],vehicle=null,addStaffel=false){
  const standardCrew=g.TacticsEngine.STANDARD_CREW_ROLES;
  const vehicleSlots=(crew,vehicle)=>crew.map(role=>({role,vehicle,requirement:standardCrew.includes(role)?null:role}));
  const slots=vehicleSlots(standard,vehicle);
  for(const [role,count] of Object.entries(roles)){
   const covered=slots.filter(slot=>slot.requirement===role||role==='TF'&&slot.requirement==='STF').length;
   for(let i=covered;i<count;i++){
    const flexible=slots.find(slot=>!slot.requirement&&(role!=='TF'||['ATF','WTF'].includes(slot.role)));
    if(flexible)flexible.requirement=role;
    else slots.push({role,vehicle:null,requirement:role});
   }
  }
  if(addStaffel)slots.push(...vehicleSlots(g.TacticsEngine.STAFF_REQUIRED_ROLES,'TSF'));
  const crew=g.TacticsEngine.assignCrew(slots,people,(person,slot)=>!staffingSeatIssue(person,slot),(a,b,slot)=>g.TacticsEngine.compareCrewCandidates(a,b,slot.role,slot.vehicle,Boolean(slot.vehicle)),slot=>Boolean(slot.requirement));
  const missing=new Map(),assignments=[];
  for(const [index,{role,requirement,vehicle}] of slots.entries()){
   const person=crew[index];
   if(person)assignments.push(staffingAssignment(person,{role,requirement,vehicle}));
   else if(requirement)missing.set(requirement,(missing.get(requirement)||0)+1);
  }
  const shortfall=Math.max(0,Math.max(required,slots.length)-people.length);
  return {summary:{ready:!shortfall&&!missing.size,shortfall,missing:[...missing].map(([role,count])=>({role,count}))},assignments};
 }
 function personalStaffingRole(assignment){
  if(!assignment)return null;
  const {role,vehicle,requirement,withoutBreathing}=assignment;
  return {role,...(vehicle?{vehicle}:{}),...(requirement?{requirement}:{}),...(withoutBreathing!==undefined?{withoutBreathing}:{})};
 }
 function staffingSummary(event,people,{includeProposal=false,includeSeatPlan=false,memberId}){
  const {minimum=0,roles={}}=event.staffingRequirements||{};
  const candidates=staffingCandidates(people,Number(berlinDay(event.start).slice(0,4)));
  const level=(posts,vehicle,extra=false)=>staffingLevel(candidates,minimum,roles,posts,vehicle,extra);
  const staffRoles=g.TacticsEngine.STAFF_REQUIRED_ROLES;
  const first=event.tacticalStaffing?level(staffRoles,'LF10'):level([]);
  const goal=event.tacticalStaffing?level(tacticalRoles,'LF10'):null;
  let planned=goal?.summary.ready?goal:first,unit=goal?.summary.ready?'Gruppe':goal?'Staffel':null;
  const minimumTsfRoles=g.TacticsEngine.MINIMUM_UNIT_ROLES;
  if(goal?.summary.ready&&people.length>=goal.assignments.length+minimumTsfRoles.length){
   const tsfReady=assignments=>minimumTsfRoles.every(role=>assignments.some(assignment=>assignment.role===role));
   const combined=level(tacticalRoles,'LF10',true);
   const primary=combined.assignments.filter(assignment=>assignment.vehicle!=='TSF');
   const breathingCount=assignments=>assignments.filter(assignment=>assignment.vehicle==='LF10'&&assignment.withoutBreathing===false).length;
   if(primary.length===goal.assignments.length&&(combined.summary.ready||breathingCount(primary)>=breathingCount(goal.assignments))){
    const tsf=combined.assignments.filter(assignment=>assignment.vehicle==='TSF');
    if(tsfReady(tsf)){
     planned=combined;
     if(combined.summary.ready)unit='Gruppe + Staffel';
    }
   }else{
    const primaryIds=new Set(goal.assignments.map(assignment=>assignment.memberId));
    const remaining=candidates.filter(candidate=>!primaryIds.has(candidate.member.id));
    const extra=staffingLevel(remaining,0,{},staffRoles,'TSF');
    if(tsfReady(extra.assignments)){
     planned={...goal,assignments:[...goal.assignments,...extra.assignments]};
     if(extra.summary.ready)unit='Gruppe + Staffel';
    }
   }
  }
  const own=memberId&&planned.assignments.find(assignment=>assignment.memberId===memberId);
  const ownRole=own?personalStaffingRole(own):
   memberId&&event.tacticalStaffing&&people.some(person=>person.id===memberId)?{role:'Reserve'}:null;
  return {confirmed:people.length,state:first.summary.ready?'ready':'pending',minimum:first.summary,
   ...(goal?{goal:goal.summary}:{}),...(ownRole?{ownRole}:{}),
   ...(includeProposal?{proposal:{unit,assignments:staffingProposalAssignments(planned.assignments,people)}}:{}),
   ...(includeSeatPlan&&event.tacticalStaffing?{seatInput:{unit,candidates,assignments:planned.assignments}}:{})};
 }
 // The stored permutation is bound to the exact event, confirmed crew and current qualifications.
 // Keep raw member identifiers in the encrypted record and the Gerätehaus response only.
 async function seatPlan(env,source,event,input,{change=null,editable=false,station=false,memberId,personalRow}={}){
  if(!input?.assignments.some(x=>x.vehicle))return null;
  const {unit,candidates,assignments}=input,byId=new Map(candidates.map(x=>[x.member.id,x]));
  const assigned=new Set(assignments.map(x=>x.memberId));
  const seats=assignments.filter(x=>x.vehicle).map(x=>({key:x.vehicle+':'+x.role,vehicle:x.vehicle,role:x.role,requirement:x.requirement,original:x.memberId}));
  const reserve=candidates.filter(x=>!assigned.has(x.member.id)).sort((a,b)=>a.member.id.localeCompare(b.member.id));
  for(const [i,x] of reserve.entries())seats.push({key:'R:'+i,role:'Reserve',original:x.member.id});
  const base=await hash(JSON.stringify([event.start,event.end,unit,seats.map(x=>[x.key,x.requirement,x.original]),
   [...byId].sort(([a],[b])=>a.localeCompare(b)).map(([id,x])=>[id,x.breathingActive,x.member.agt,x.member.machinistVehicles,x.member.staffingProfile?.roles,x.member.replyRoles,x.options.map(o=>o.role).sort()])]));
  const tag='portal-seat-plan:'+source+':'+event.id;
  const old=personalRow??await env.DB.prepare('SELECT * FROM portal_seat_plans WHERE event=? AND source=?').bind(event.id,source).first();
  const saved=await open(env,old,tag),valid=saved?.base===base;
  const original=seats.map(x=>x.original),occupants=valid?[...saved.occupants]:original.slice();
  const version=old?.version||0,slotIssue=(person,seat,previous)=>{
   if(!seat.vehicle)return '';
   const issue=staffingSeatIssue(person,seat);if(issue)return issue;
   if(['ATF','ATM'].includes(seat.role)&&previous.breathingActive&&!person.breathingActive)return 'Der Angriffstrupp soll seine Atemschutzbesetzung behalten.';
   return '';
  };
  if(change){
   if(!editable)fail('Dieser Besetzungsvorschlag kann nicht mehr geändert werden.',409);
   if(change.version!==version||change.base!==base)fail('Besetzung oder Zusagen haben sich geändert. Bitte neu laden.',409);
   const from=seats.findIndex(s=>s.key===change.from),to=seats.findIndex(s=>s.key===change.to);
   if(from<0||to<0||from===to||!seats[from].vehicle&&!seats[to].vehicle)fail('Bitte zwei gültige Tauschplätze wählen.',400);
   const first=byId.get(occupants[from]),second=byId.get(occupants[to]);
   const issue=slotIssue(first,seats[to],second)||slotIssue(second,seats[from],first);if(issue)fail(issue,409);
   [occupants[from],occupants[to]]=[occupants[to],occupants[from]];
   const payload=await L.seal(env,{base,occupants},tag),expiry=event.end+2*DAY;
   const update=old
    ?env.DB.prepare('UPDATE portal_seat_plans SET payload=?,expires_at=?,version=version+1 WHERE event=? AND source=? AND version=?').bind(payload,expiry,event.id,source,version)
    :env.DB.prepare('INSERT OR IGNORE INTO portal_seat_plans(event,source,expires_at,payload,version) VALUES(?,?,?,?,1)').bind(event.id,source,expiry,payload);
   if(!(await update.run()).meta.changes)fail('Besetzung wurde gerade geändert. Bitte neu laden.',409);
  }
  // Use the same validated occupants as the vehicle plan, never the displayed names.
  const assignmentAt=i=>staffingAssignment(byId.get(occupants[i]),seats[i]);
  const ownIndex=memberId?occupants.indexOf(memberId):-1;
  const ownAssignment=ownIndex>=0?(seats[ownIndex].vehicle?assignmentAt(ownIndex):{role:'Reserve'}):
   assignments.find(x=>x.memberId===memberId);
  const ownRole=personalStaffingRole(ownAssignment);
  if(personalRow)return ownRole;
  const changed=seats.map((slot,i)=>({slot,id:occupants[i]})).filter(({slot,id})=>slot.original!==id);
  if(station)return {changed:changed.filter(x=>x.slot.vehicle).map(({slot,id})=>({vehicle:slot.vehicle,role:slot.role,memberId:id,previousMemberId:slot.original})),
   reserve:changed.filter(x=>!x.slot.vehicle).map(x=>x.id),invalidated:Boolean(saved&&!valid)};
  const proposals=seats.map((slot,i)=>slot.vehicle?assignmentAt(i):null).filter(Boolean);
  proposals.push(...assignments.filter(x=>!x.vehicle));
  const display=staffingProposalAssignments(proposals,candidates.map(x=>x.member));
  const rows=seats.map((slot,i)=>({key:slot.key,role:slot.role,...(slot.vehicle?{vehicle:slot.vehicle}:{name:byId.get(occupants[i]).name}),changed:slot.original!==occupants[i]}));
  if(editable)for(const [i,row] of rows.entries()){
   const first=byId.get(occupants[i]);row.targets={};
   for(const [j,to] of seats.entries())if(i!==j&&(seats[i].vehicle||to.vehicle)){
    const second=byId.get(occupants[j]);row.targets[to.key]=slotIssue(first,to,second)||slotIssue(second,seats[i],first);
   }
  }
  return {unit,assignments:display,...(memberId?{ownRole}:{}),swap:{editable,base,version:version+(change?1:0),rows,invalidated:Boolean(saved&&!valid&&!change),changed:changed.length>0}};
 }
 function hasParticipationRules(event){
  return Boolean(event.minimumParticipation||event.tacticalStaffing||event.staffingRequirements);
 }
 function fitnessParticipant(event,memberId,members,trainers){
  return members.has(memberId)&&isRecipient(event,memberId)&&!trainers.has(memberId);
 }
 function fitnessTrainers(groups){
  return new Set(groups.find(group=>g.PortalGroups.normalize(group.name)==='fitness')?.trainerIds||[]);
 }
 async function fitnessCapacityGuard(env,event,roster,trainers){
  const rows=(await env.DB.prepare('SELECT * FROM portal_replies WHERE event=?').bind(event.id).all()).results;
  const members=new Set(roster.members.map(member=>member.id));
  let confirmed=0;
  for(const row of rows){
   if(row.updated_at>=event.start||!fitnessParticipant(event,row.member,members,trainers))continue;
   if((await open(env,row,'portal-reply:'+event.id+':'+row.member)).status==='yes')confirmed++;
  }
  if(confirmed>=event.maximumParticipation)fail('Dieser Fitnesstermin ist ausgebucht.',409);
  // Reply statuses are encrypted. Compare the snapshot in the write itself so
  // that two requests reading the last available place cannot both claim it.
  return {count:rows.length,versions:JSON.stringify(Object.fromEntries(rows.map(row=>[row.member,row.version])))};
 }
 async function eventParticipation(env,events,roster,now=Date.now(),options={}){
  const tracked=new Map(events.filter(event=>options.includeCounts||hasParticipationRules(event)).map(event=>[event.id,event]));
  const replies=new Map([...tracked.keys()].map(id=>[id,[]]));
  const members=new Map((roster?.members||[]).map(person=>[person.id,person]));
  const groups=events.some(event=>event.minimumParticipation)?(await audienceGroups(env)).groups:[];
  const trainers=fitnessTrainers(groups);
  const ids=[...tracked.keys()];
  for(let offset=0;offset<ids.length;offset+=75){
   const batch=ids.slice(offset,offset+75);
   const rows=(await env.DB.prepare('SELECT * FROM portal_replies WHERE event IN ('+batch.map(()=>'?').join(',')+')').bind(...batch).all()).results;
   for(const row of rows){
    const event=tracked.get(row.event),member=members.get(row.member);
    if(row.updated_at>=event.start)continue;
    if(event.minimumParticipation?!fitnessParticipant(event,row.member,members,trainers):!member||!isRecipient(event,row.member)||member.fitnessTrainer===true||row.member===event.organizerId)continue;
    const reply=await open(env,row,'portal-reply:'+row.event+':'+row.member);
    if(reply.status==='yes')replies.get(row.event).push(member);
   }
  }
  // Only confirmed members need this lookup. Fetch saved plans in batches;
  // ordinary appointments (or tactical appointments without a swap) stay cheap.
  const personalPlans=new Map();
  if(options.personalSource&&options.memberId){
   const tactical=[...tracked.values()].filter(e=>e.tacticalStaffing&&!e.minimumParticipation&&replies.get(e.id).some(p=>p.id===options.memberId)).map(e=>e.id);
   for(let offset=0;offset<tactical.length;offset+=75){
    const batch=tactical.slice(offset,offset+75);
    const rows=(await env.DB.prepare('SELECT * FROM portal_seat_plans WHERE source=? AND event IN ('+batch.map(()=>'?').join(',')+')').bind(options.personalSource,...batch).all()).results;
    for(const row of rows)personalPlans.set(row.event,row);
   }
  }
  const summaries=new Map();
  for(const [id,event] of tracked){
   const people=replies.get(id);
   if(!hasParticipationRules(event)){summaries.set(id,{confirmed:people.length});continue;}
   if(!event.minimumParticipation){
    const row=personalPlans.get(id);
    const summary=staffingSummary(event,people,row?{...options,includeSeatPlan:true}:options);
    if(row){
     const {seatInput,...personal}=summary;
     const ownRole=await seatPlan(env,options.personalSource,event,seatInput,{memberId:options.memberId,personalRow:row});
     if(ownRole)personal.ownRole=ownRole;
     summaries.set(id,personal);
    }else summaries.set(id,summary);
    continue;
   }
   const required=event.minimumParticipation,confirmed=people.length,enough=confirmed>=required;
   const state=now<event.start?(enough?'ready':'pending'):(enough?'confirmed':'cancelled');
   summaries.set(id,{required,maximum:event.maximumParticipation,confirmed,state,...(trainers.has(options.memberId)?{capacityExempt:true}:{})});
  }
  return summaries;
 }
 function isObserver(event,memberId){return event.kind==='probe'&&(event.organizerId===memberId||event.observerIds?.includes(memberId)===true);}
 function canView(event,memberId){return isRecipient(event,memberId)||isObserver(event,memberId);}
 function guestRecipient(event,memberId){
  return event.attendanceType==='Fitness'&&Array.isArray(event.recipientIds)&&event.recipientIds.includes(memberId);
 }
 function pendingReplyMembers(event,roster){
  // Older approvals without a saved selection still carry the resolved calendar groups.
  const ids=event.recipientIds??(event.recipientMode==='legacy'?event.automaticRecipientIds:null);
  const assigned=Array.isArray(ids)?new Set(ids):null;
  return (roster?.members||[]).filter(member=>(!assigned||assigned.has(member.id))&&
   (member.fitnessTrainer!==true||guestRecipient(event,member.id)));
 }
 async function fitnessAccess(env,roster,memberId){
  const group=(await audienceGroups(env)).groups.find(group=>group.enabled&&g.PortalGroups.normalize(group.name)==='fitness'&&group.trainerIds?.includes(memberId));
  const members=new Set(group?g.PortalGroups.members(group,roster):[]);
  const manages=event=>!!group&&event.attendanceType==='Fitness'&&event.groupIds?.length===1&&event.groupIds[0]===group.id&&Array.isArray(event.recipientIds)&&event.recipientIds.every(id=>members.has(id));
  const guest=roster?.members.find(person=>person.id===memberId)?.fitnessTrainer===true;
  return {manages,visible:event=>manages(event)||(guest?guestRecipient(event,memberId):canView(event,memberId))};
 }
 function memberEvent(event,memberId){const {staffingRequirements,tacticalStaffing,organizerId,observerIds,recipientIds,automaticRecipientIds,groupIds,includeIds,excludeIds,googleUid,googleOccurrence,recipientMode,googleIssues,googleManaged,yearGroups,yearGroupColors,...visible}=event;return {...visible,audienceRestricted:Array.isArray(recipientIds),...(memberId?{canReply:isRecipient(event,memberId),observerOnly:!isRecipient(event,memberId)&&isObserver(event,memberId),...(organizerId===memberId?{organizes:true}:{})}:{})};}
 async function classify(env,data,cal,roster){
  if(data.sessionType!==undefined&&!['Probe','Sonderprobe','Fitness','Veranstaltung'].includes(data.sessionType))fail('Ungültige Terminart.',400);if(!['probe','birthday','other'].includes(data.kind)||typeof data.approved!=='boolean'||!Number.isSafeInteger(data.expectedVersion)||data.expectedVersion<0)fail('Ungültige Terminfreigabe.',400);const event=cal.events.find(e=>e.id===data.eventId);if(!event)fail('Termin nicht mehr verfügbar.',404);if(cal.stale)fail('Kalender konnte nicht aktuell geprüft werden.',503);
  if(event.kind==='info')fail('INFO-Einträge sind reine Kalenderinformationen. Bitte nur Darstellung und Sichtbarkeit bearbeiten.',400);
  if(data.followGoogle!==undefined&&typeof data.followGoogle!=='boolean')fail('Ungültige Google-Übernahme.',400);
  if(data.followGoogle===true){
   if(event.kind==='birthday'||data.kind==='birthday')fail('Geburtstagszuordnungen bitte gesondert pflegen.',400);
   if(data.expectedGroupsVersion!==cal.groupsVersion)fail('Gruppen wurden inzwischen geändert. Bitte neu laden.');
   const old=await env.DB.prepare('SELECT * FROM portal_rules WHERE id=1').first(),rules=await open(env,old,'portal-rules')||{};
   if((old?.version||0)!==data.expectedVersion)fail('Terminfreigaben wurden inzwischen geändert. Bitte neu laden.');
   delete rules[event.id];
   const payload=await L.seal(env,rules,'portal-rules'),result=old?await env.DB.prepare('UPDATE portal_rules SET payload=?,version=version+1 WHERE id=1 AND version=? AND COALESCE((SELECT version FROM portal_groups WHERE id=1),0)=?').bind(payload,old.version,cal.groupsVersion).run():await env.DB.prepare('INSERT OR IGNORE INTO portal_rules(id,payload) SELECT 1,? WHERE COALESCE((SELECT version FROM portal_groups WHERE id=1),0)=?').bind(payload,cal.groupsVersion).run();
   if(!result.meta.changes)fail('Freigabe wurde gleichzeitig geändert. Bitte neu laden.');return {ok:true,version:data.expectedVersion+1,googleManaged:true};
  }
  if(data.kind==='birthday'&&data.memberId&&!roster?.members.some(m=>m.id===data.memberId))fail('Bitte den Geburtstag einem aktuellen Mitglied zuordnen.',400);
  const targetType=data.kind==='probe'?(data.sessionType||event.sessionType||'Sonderprobe'):null;
  if(data.clothing!==undefined&&(typeof data.clothing!=='string'||data.clothing.trim().length>120||/[\x00-\x1f\x7f]/.test(data.clothing)))fail('Bitte Kleidung als Text mit höchstens 120 Zeichen eingeben.',400);
  if(data.location!==undefined&&(typeof data.location!=='string'||!data.location.trim()||data.location.trim().length>300||/[\x00-\x1f\x7f]/.test(data.location)))fail('Bitte einen Ort mit 1 bis 300 Zeichen eingeben.',400);
  const location=data.location===undefined?(event.location||'GH Wasser'):data.location.trim();
  const clothingInput=data.kind==='birthday'?'':data.clothing===undefined?(event.clothing??(targetType==='Probe'?'Einsatzkleidung':targetType==='Sonderprobe'?'Tagesdienst':'')):data.clothing.trim();
  const clothing=clothingInput==='Tagdienst'?'Tagesdienst':clothingInput==='Einsatz'?'Einsatzkleidung':clothingInput;
  const attendanceType=data.kind==='probe'?(data.attendanceType||event.attendanceType||(targetType==='Probe'?'Allgemeine Probe':'Sonderprobe')):null;
  if(data.attendanceType!==undefined&&data.kind!=='probe')fail('Eine iPad-Terminart kann nur Proben und Sonderproben zugeordnet werden.',400);
  if(data.kind==='probe'&&!['Allgemeine Probe','Sonderprobe','Unterricht','Ausschuss Sitzung','Fitness','Veranstaltung'].includes(attendanceType))fail('Ungültige iPad-Terminart.',400);
  if(data.attendanceRequiredOverride!==undefined&&(data.kind!=='probe'||data.attendanceRequiredOverride!==null&&typeof data.attendanceRequiredOverride!=='boolean'))fail('Ungültige Einstellung für die Gerätehaus-Anwesenheit.',400);
  const attendanceRequiredOverride=data.attendanceRequiredOverride===undefined?event.attendanceRequiredOverride:data.attendanceRequiredOverride;
  if(data.recipientMode!==undefined&&!['automatic','manual','legacy','groups','individual'].includes(data.recipientMode))fail('Ungültige Mitgliederauswahl.',400);
  const previousMode=event.recipientMode;
  if(data.recipientMode==='legacy'&&previousMode!=='legacy')fail('Ungültige bisherige Auswahl.',400);
  const recipientMode=data.kind==='probe'?(data.recipientMode||(data.recipientIds!==undefined?(previousMode==='individual'?'individual':'manual'):previousMode==='automatic'?(event.automatic?'legacy':'manual'):previousMode)):'legacy';
  if(recipientMode==='groups'){
   if(data.expectedGroupsVersion!==cal.groupsVersion)fail('Gruppen wurden inzwischen geändert. Bitte neu laden.');
   const groups=await audienceGroups(env);try{data.recipientIds=g.PortalGroups.selection(data.groupIds,data.includeIds||[],data.excludeIds||[],groups.groups,roster);}catch(e){fail(e.message,400);}
  }else if(recipientMode==='automatic'){
   if(data.expectedGroupsVersion!==cal.groupsVersion)fail('Schlagwort-Gruppen wurden inzwischen geändert. Bitte neu laden.');
   // New rules may use the defaults before the first explicit group save.
   data.recipientIds=event.automaticRecipientIds;
  }else if(data.recipientIds===undefined)data.recipientIds=data.kind==='probe'&&(previousMode!=='automatic'||!event.automatic)?event.recipientIds:null;
  if(data.recipientIds!==undefined&&data.recipientIds!==null){
   if(data.kind!=='probe'||!Array.isArray(data.recipientIds)||(recipientMode!=='automatic'&&!['Fitness','Veranstaltung'].includes(attendanceType)&&!data.recipientIds.length)||data.recipientIds.length>500||new Set(data.recipientIds).size!==data.recipientIds.length||!roster?.members||data.recipientIds.some(id=>typeof id!=='string'||!roster.members.some(m=>m.id===id)))fail('Bitte gültige Mitglieder für diesen Termin auswählen.',400);
  }
  if(recipientMode==='individual'&&(attendanceType==='Fitness'||!Array.isArray(data.recipientIds)||!data.recipientIds.length||data.recipientIds.some(id=>!roster?.members.some(member=>member.id===id&&member.fitnessTrainer!==true))))fail('Bitte mindestens ein Feuerwehrmitglied auswählen. Gäste sind bei Einzelterminen ausgeschlossen.',400);
  const organizerId=attendanceType&&attendanceType!=='Fitness'?(data.organizerId===undefined?event.organizerId:data.organizerId):null;
  if(organizerId!==null&&!roster?.members.some(member=>member.id===organizerId&&member.leader===true&&member.fitnessTrainer!==true))fail('Bitte einen Gruppenführer als Organisator auswählen.',400);
  let staffingRequirements=attendanceType&&attendanceType!=='Fitness'?(data.staffingRequirements===undefined?event.staffingRequirements:data.staffingRequirements):null;
  if(staffingRequirements!==null){
   const {minimum,roles}=staffingRequirements||{};
   if(!Number.isInteger(minimum)||minimum<0||minimum>500||!roles||typeof roles!=='object'||Array.isArray(roles)||Object.entries(roles).some(([role,count])=>!Object.hasOwn(g.CalendarPresentation.staffingRoles,role)||!Number.isInteger(count)||count<1||count>500)||Object.values(roles).reduce((sum,count)=>sum+count,0)>500)fail('Bitte gültige Teilnehmer- und Funktionszahlen eingeben (höchstens 500).',400);
   staffingRequirements=minimum||Object.keys(roles).length?{minimum,roles}:null;
  }
  const old=await env.DB.prepare('SELECT * FROM portal_rules WHERE id=1').first(),rules=await open(env,old,'portal-rules')||{};if((old?.version||0)!==data.expectedVersion)fail('Terminfreigaben wurden inzwischen geändert. Bitte neu laden.');
  if(data.kind==='birthday'){rules[event.seriesId]={kind:'birthday',memberId:data.memberId||null};delete rules[event.id];}else rules[event.id]={kind:data.kind,approved:data.kind==='probe'&&data.approved,expiresAt:event.end,location,clothing,...(data.kind==='probe'?{sessionType:targetType,attendanceType,...(typeof attendanceRequiredOverride==='boolean'?{attendanceRequiredOverride}:{}),recipientMode,staffingRequirements,organizerId,groupsVersion:cal.groupsVersion,groupIds:recipientMode==='groups'?data.groupIds:event.groupIds,...(recipientMode==='groups'?{includeIds:data.includeIds||[],excludeIds:data.excludeIds||[]}:{}),...(Array.isArray(data.recipientIds)?{recipientIds:data.recipientIds}:{} )}:{})};
  const payload=await L.seal(env,rules,'portal-rules'),result=old?await env.DB.prepare('UPDATE portal_rules SET payload=?,version=version+1 WHERE id=1 AND version=? AND COALESCE((SELECT version FROM portal_groups WHERE id=1),0)=?').bind(payload,old.version,cal.groupsVersion).run():await env.DB.prepare('INSERT OR IGNORE INTO portal_rules(id,payload) SELECT 1,? WHERE COALESCE((SELECT version FROM portal_groups WHERE id=1),0)=?').bind(payload,cal.groupsVersion).run();if(!result.meta.changes)fail('Freigabe wurde gleichzeitig geändert. Bitte neu laden.');if(['Fitness','Veranstaltung'].includes(attendanceType))await env.DB.prepare('DELETE FROM portal_fitness_history WHERE event=?').bind(event.id).run();return {ok:true,version:data.expectedVersion+1,recipientFeatureVersion:2,locationVersion:1,clothingVersion:1,attendanceTypeVersion:1,staffingVersion:1,staffingRequirements,organizerId,attendanceType,recipientMode,recipientIds:data.kind==='probe'&&Array.isArray(data.recipientIds)?data.recipientIds:null};
 }
 async function birthdayPolicy(env){const row=await env.DB.prepare('SELECT * FROM portal_bonus_policy WHERE id=1').first();return {row,value:await open(env,row,'portal-birthday-policy')||{revision:'birthday-default-v1',awardUnits:150}};}
 async function saveBirthdayPolicy(env,data){
  if(!REV.test(data.revision||'')||!Number.isSafeInteger(data.awardUnits)||data.awardUnits<150||data.awardUnits>15000||data.awardUnits%150)fail('Bitte 1 bis 100 ganze Geburtstagspunkte eingeben.',400);const old=await birthdayPolicy(env);
  if(old.value.revision===data.revision){if(old.value.awardUnits!==data.awardUnits)fail('Diese Bonusversion wurde bereits anders verwendet.');return {birthdayPolicy:old.value};}
  if(data.expectedRevision!==old.value.revision)fail('Geburtstagspunkte wurden inzwischen geändert. Bitte neu laden.');const policy={revision:data.revision,awardUnits:data.awardUnits},payload=await L.seal(env,policy,'portal-birthday-policy'),result=old.row?await env.DB.prepare('UPDATE portal_bonus_policy SET payload=?,version=version+1 WHERE id=1 AND version=?').bind(payload,old.row.version).run():await env.DB.prepare('INSERT OR IGNORE INTO portal_bonus_policy(id,payload) VALUES(1,?)').bind(payload).run();if(!result.meta.changes)fail('Geburtstagspunkte wurden gleichzeitig geändert. Bitte erneut prüfen.');return {birthdayPolicy:policy};
 }
 let berlinDayFormatter;
 const berlinDay=ms=>(berlinDayFormatter??=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'})).format(new Date(ms));
 async function awardBirthdays(env,cal){
  if(g.H2OFeatures?.rewards===false)return 0;
  const today=berlinDay(Date.now()),birthdays=cal.events.filter(e=>e.kind==='birthday'&&e.memberId&&berlinDay(e.start)===today);
  if(!birthdays.length)return 0; // Ordinary minutes need no birthday database reads or decryption.
  const year=Number(today.slice(0,4)),rosterRow=await env.DB.prepare('SELECT * FROM portal_roster WHERE id=1').first(),roster=await open(env,rosterRow,'portal-roster'),ruleRow=await env.DB.prepare('SELECT * FROM portal_rules WHERE id=1').first();if(!roster||!ruleRow)return 0;
  const policy=await birthdayPolicy(env);const awarded=new Set((await env.DB.prepare('SELECT member FROM portal_birthdays WHERE year=?').bind(year).all()).results.map(r=>r.member));let processed=0;
  for(const e of birthdays){if(awarded.has(e.memberId)||!roster.members.some(m=>m.id===e.memberId))continue;if(processed>=2)break;
   const m=await L.meta(env);L.active(m);const current=await L.read(env,e.memberId),booking={id:'birthday-'+year,type:'birthday-reward',confirmation:'birthday',year,cents:policy.value.awardUnits,createdAt:new Date(Date.now()).toISOString()},next=g.DrinksModel.appendBirthdayReward(current.account,booking),marker=await L.seal(env,{eventId:e.id,awardUnits:policy.value.awardUnits,awardedAt:Date.now()},'birthday:'+e.memberId+':'+year),payload=await L.seal(env,next,'ledger:'+e.memberId),guard='EXISTS(SELECT 1 FROM portal_birthdays WHERE member=? AND year=? AND payload=?)';
   const first=env.DB.prepare("INSERT OR IGNORE INTO portal_birthdays(member,year,payload) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM ledger_meta WHERE id=1 AND seq=? AND state='active') AND EXISTS(SELECT 1 FROM portal_rules WHERE id=1 AND payload=?) AND EXISTS(SELECT 1 FROM portal_roster WHERE id=1 AND payload=?) AND "+(policy.row?'EXISTS(SELECT 1 FROM portal_bonus_policy WHERE id=1 AND payload=?)':'NOT EXISTS(SELECT 1 FROM portal_bonus_policy WHERE id=1)')+' AND '+(current.version?'EXISTS(SELECT 1 FROM ledgers WHERE member=? AND version=?)':'NOT EXISTS(SELECT 1 FROM ledgers WHERE member=?)')).bind(e.memberId,year,marker,m.seq,ruleRow.payload,rosterRow.payload,...(policy.row?[policy.row.payload]:[]),e.memberId,...(current.version?[current.version]:[]));
   const write=current.version?env.DB.prepare('UPDATE ledgers SET payload=?,version=version+1 WHERE member=? AND '+guard).bind(payload,e.memberId,e.memberId,year,marker):env.DB.prepare('INSERT INTO ledgers(member,payload,version) SELECT ?,?,1 WHERE '+guard).bind(e.memberId,payload,e.memberId,year,marker);
   const results=await env.DB.batch([first,write,env.DB.prepare('UPDATE ledger_meta SET seq=seq+1 WHERE id=1 AND '+guard).bind(e.memberId,year,marker)]);if(results[0].meta.changes){processed++;awarded.add(e.memberId);}
  }return processed;
 }

 async function assertMember(env,record,allowGuest=true){
  await ready(env);
  const roster=await open(env,await env.DB.prepare('SELECT * FROM portal_roster WHERE id=1').first(),'portal-roster');
  const person=roster?.members?.find(m=>m.id===record.memberId);
  if(!person)fail('Dieser Portalzugang ist nicht mehr freigegeben.',403);
  if(!allowGuest&&person.fitnessTrainer===true)fail('Diese Funktion ist für Gäste gesperrt.',403);
  return person;
 }
 async function assertAlias(env,alias,allowGuest=true){
  if((await L.meta(env))?.state!=='active')return; // Preserve pre-central reminder mode.
  const row=await env.DB.prepare('SELECT a.* FROM ledger_access a JOIN accounts c ON c.alias=a.alias AND c.revision=a.revision WHERE a.alias=?').bind(alias).first();
  if(!row)fail('Handyzugang wurde gesperrt oder ersetzt.',401);
  const record=await L.open(env,row.payload,'access:'+alias);
  await assertMember(env,record,allowGuest);
  return record;
 }
  async function actor(env,data,auth,path){
  if(!ALIAS.test(data.alias||'')||!REV.test(data.revision||''))fail('Ungültiger Portalzugang.',400);
  const row=await env.DB.prepare('SELECT a.* FROM ledger_access a JOIN accounts c ON c.alias=a.alias AND c.revision=a.revision WHERE a.alias=? AND a.revision=?').bind(data.alias,data.revision).first();
  if(!row)fail('Portalzugang wurde geändert. Bitte erneut in H₂O anmelden.',401);
   const identity=await g.WhatsAppPasskeys?.session(env,auth);
   if(identity){if(identity.record.alias!==data.alias||identity.record.revision!==data.revision)fail('Falsches Mitglied.',401);return identity.record;}
   fail('Bitte mit deinem H₂O-Passkey anmelden.',401);
 }
 const CHECKIN_LEASE=20000,CHECKIN_SLOT=60000,CHECKIN_RETENTION=300000;
 const checkinWindow=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
 const checkinStates=new Set(['recorded','manual']);
 const checkinMember=(window,member)=>hash('attendance-request-v1:'+window+':'+member);
 const checkinEligible=(person,type)=>person&&person.fitnessTrainer!==true&&(type!=='Einsatz'||!person.ageDepartment)&&(type!=='Ausschuss Sitzung'||person.committeeMember);
 function purgeCheckins(env){return env.DB.prepare('DELETE FROM portal_checkin_windows WHERE expires_at<=?').bind(Date.now()-CHECKIN_RETENTION).run();}
 async function adminCheckin(action,data,env,source,roster){
  const now=Date.now(),db=env.DB;
  if(action==='checkin-open'){
   if(!roster?.members.length)fail('Bitte zuerst die Mitglieder synchronisieren.',409);
   if(typeof data.type!=='string'||!data.type||data.type.length>80)fail('Terminart fehlt.',400);
   const window=crypto.randomUUID();
   await db.prepare('INSERT INTO portal_checkin_windows(id,source,type,expires_at) VALUES(?,?,?,?)').bind(window,source,data.type,now+CHECKIN_LEASE).run();
   return {window};
  }
  const {window}=data;
  if(!checkinWindow.test(window||''))fail('Ungültiger Check-in.',400);
  const receipts=data.receipts??[];
  if(!Array.isArray(receipts)||receipts.length>20||receipts.some(r=>!r||!/^[A-Za-z0-9_-]{43}$/.test(r.member||'')||!checkinStates.has(r.state)))fail('Ungültige Check-in-Bestätigung.',400);
  // Confirm locally saved rows even when the window has just closed or expired.
  const receipt=({member,state})=>db.prepare("UPDATE portal_checkin_requests SET state=? WHERE window=? AND member=? AND state='pending' AND EXISTS(SELECT 1 FROM portal_checkin_windows WHERE id=? AND source=?)").bind(state,window,member,window,source);
  if(action==='checkin-close'){
   const close=db.prepare('UPDATE portal_checkin_windows SET expires_at=MIN(expires_at,?) WHERE id=? AND source=?').bind(now,window,source);
   await db.batch([close,...receipts.map(receipt)]);
   return {ok:true};
  }
  const renew=db.prepare('UPDATE portal_checkin_windows SET expires_at=MAX(expires_at,?) WHERE id=? AND source=? AND expires_at>?').bind(now+CHECKIN_LEASE,window,source,now);
  const [active]=receipts.length?await db.batch([renew,...receipts.map(receipt)]):[await renew.run()];
  if(!active.meta.changes)fail('Check-in beendet. Bitte einen neuen Code anzeigen.',410);
  const rows=(await db.prepare("SELECT member,payload FROM portal_checkin_requests WHERE window=? AND state='pending' LIMIT 20").bind(window).all()).results;
  const requests=await Promise.all(rows.map(async row=>{
   const ticket=await L.open(env,row.payload,'attendance-request:'+window+':'+row.member);
   const access=await db.prepare('SELECT a.alias FROM ledger_access a JOIN accounts c ON c.alias=a.alias AND c.revision=a.revision WHERE a.alias=? AND a.revision=?').bind(ticket.alias,ticket.revision).first();
   return {member:row.member,memberId:access&&roster?.members.some(person=>person.id===ticket.memberId&&person.fitnessTrainer!==true)?ticket.memberId:null};
  }));
  const slot=String(Math.floor(now/CHECKIN_SLOT)),signature=await capability(env,window,slot,'attendance-window');
  return {code:window+'.'+slot+'.'+signature,requests};
 }
 async function memberCheckin(action,data,env,source,record,person){
  const now=Date.now(),db=env.DB;
  if(!person)fail('Dieser Portalzugang ist nicht mehr freigegeben.',403);
  if(action==='checkin-status'){
   if(!checkinWindow.test(data.window||''))fail('Ungültiger Check-in.',400);
   const member=await checkinMember(data.window,record.memberId);
   const row=await db.prepare('SELECT r.state,w.expires_at FROM portal_checkin_requests r JOIN portal_checkin_windows w ON w.id=r.window WHERE r.window=? AND r.member=? AND w.source=?').bind(data.window,member,source).first();
   return {state:!row||row.state==='pending'&&row.expires_at<=now?'closed':row.state};
  }
  const parsed=typeof data.code==='string'&&/^([\da-f-]{36})\.(\d{1,10})\.([\w-]{43})$/.exec(data.code);
  if(!parsed||!checkinWindow.test(parsed[1]))fail('Bitte den QR-Code am Gerätehaus scannen.',400);
  const [,window,slot,signature]=parsed,currentSlot=Math.floor(now/CHECKIN_SLOT);
  if(![currentSlot,currentSlot-1].includes(Number(slot))||!equal(signature,await capability(env,window,slot,'attendance-window')))fail('QR-Code abgelaufen oder ungültig. Bitte den aktuellen Gerätehaus-Code scannen.',410);
  const active=await db.prepare('SELECT type FROM portal_checkin_windows WHERE id=? AND source=? AND expires_at>?').bind(window,source,now).first();
  if(!active)fail('Check-in beendet. Bitte den aktuellen Gerätehaus-Code scannen.',410);
  if(!checkinEligible(person,active.type))return {window,state:'manual'};
  const member=await checkinMember(window,record.memberId),payload=await L.seal(env,{memberId:record.memberId,alias:record.alias,revision:record.revision},'attendance-request:'+window+':'+member);
  await db.prepare('INSERT OR IGNORE INTO portal_checkin_requests(window,member,payload) SELECT id,?,? FROM portal_checkin_windows WHERE id=? AND source=? AND expires_at>?').bind(member,payload,window,source,Date.now()).run();
  return {window,...await memberCheckin('checkin-status',{window},env,source,record,person)};
 }
 // A widget receives a sealed, session-bound grant for at most three visible appointments.
 // It is not an identity session and cannot authorize list, administration or other APIs.
 async function widgetGrant(env,auth,events){
  const identity=await g.WhatsAppPasskeys.session(env,auth);if(!identity)return null;
  const ids=events.filter(e=>e.canReply&&e.start>Date.now()).slice(0,3).map(e=>e.id);
  if(!ids.length)return null;
  const expiresAt=Math.min(identity.row.expires_at,Date.now()+12*60*60*1000);
  const value=await L.seal(env,{session:identity.row.token_hash,events:ids,expiresAt},'portal-widget-reply-v1');
  return {token:btoa(value).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''),expiresAt};
 }
 async function widgetActor(env,auth,data){
  if(typeof auth!=='string'||auth.length>3000||!/^[A-Za-z0-9_-]+$/.test(auth))fail('Widgetzugang abgelaufen. Bitte H₂O öffnen.',401);
  let grant;try{grant=await L.open(env,atob(auth.replace(/-/g,'+').replace(/_/g,'/')),'portal-widget-reply-v1');}catch{fail('Widgetzugang ungültig. Bitte H₂O öffnen.',401);}
  if(!Number.isFinite(grant.expiresAt)||grant.expiresAt<=Date.now()||!Array.isArray(grant.events)||grant.events.length>3||!grant.events.includes(data.eventId))fail('Widgetzugang abgelaufen oder anderer Termin. Bitte H₂O öffnen.',401);
  const identity=await g.WhatsAppPasskeys.sessionHash(env,grant.session);if(!identity)fail('Bitte erneut in H₂O anmelden.',401);
  return {...identity.record,widgetSession:identity.row.token_hash};
 }
 async function replyFor(env,event,member){const row=await env.DB.prepare('SELECT * FROM portal_replies WHERE event=? AND member=?').bind(event,member).first();return {status:row?(await open(env,row,'portal-reply:'+event+':'+member)).status:'open',version:row?.version||0};}
 async function recipients(env){const rows=(await env.DB.prepare('SELECT a.* FROM ledger_access a JOIN accounts c ON c.alias=a.alias AND c.revision=a.revision WHERE EXISTS(SELECT 1 FROM devices d JOIN portal_devices p ON p.id=d.id WHERE d.alias=a.alias AND d.revision=a.revision)').all()).results,result=new Map();for(const row of rows){const record=await L.open(env,row.payload,'access:'+row.alias);if(!result.has(record.memberId))result.set(record.memberId,[]);result.get(record.memberId).push(record);}return result;}
 async function pushFailure(transport,response,error){
  // Never record endpoints, tokens, provider messages, member or appointment data.
  const diagnostic={transport};
  if(response){
   diagnostic.httpStatus=response.status;
   try{
    const value=await response.json(),known=['BadDeviceToken','DeviceTokenNotForTopic','BadTopic','TopicDisallowed','BadCertificate','BadCertificateEnvironment','ExpiredProviderToken','InvalidProviderToken','MissingProviderToken','BadAuthorizationHeader','BadJwtToken','BadVapidPublicKey','BadTtl','BadUrgency','BadCryptoKey','BadEncryption','BadContentEncoding','BadRequest','PayloadTooLarge','ExpiredToken','Unregistered','NotFound','Forbidden','TooManyRequests','UNREGISTERED','SENDER_ID_MISMATCH','THIRD_PARTY_AUTH_ERROR','INVALID_ARGUMENT','UNAVAILABLE','INTERNAL','QUOTA_EXCEEDED','UNAUTHENTICATED','PERMISSION_DENIED','NOT_FOUND'];
    const reasons=[value?.reason,...(Array.isArray(value?.error?.details)?value.error.details.map(item=>item?.errorCode):[]),value?.error?.status];
    const reason=reasons.find(item=>known.includes(item));if(reason)diagnostic.reason=reason;
   }catch{}
  }else{
   const known=['Error','TypeError','SyntaxError','DataError','OperationError','InvalidAccessError','NotSupportedError','TimeoutError','AbortError'];
   diagnostic.error=known.includes(error?.name)?error.name:'unknown';
   if(['Apple-Mitteilungsdienst noch nicht eingerichtet.','Android-Mitteilungsdienst noch nicht eingerichtet.'].includes(error?.message))diagnostic.reason='NotConfigured';
   if(error?.message==='Android-Mitteilungsdienst konnte sich nicht anmelden.')diagnostic.reason='AuthorizationFailed';
  }
  console.warn('H2O-Push fehlgeschlagen',JSON.stringify(diagnostic));
  return diagnostic;
 }
 async function send(env,event,requestId,automatic=false){
  const remindedAt=Date.now();let marked=false;const mark=async()=>{if(marked)return;await env.DB.prepare('INSERT INTO portal_event_reminders(event,reminded_at) VALUES(?,?) ON CONFLICT(event) DO UPDATE SET reminded_at=excluded.reminded_at').bind(event.id,remindedAt).run();marked=true;};if(!automatic)await mark();
  const failures=new Map(),rememberFailure=detail=>{const key=JSON.stringify(detail),old=failures.get(key);if(old)old.count++;else failures.set(key,{...detail,count:1});};
  let accepted=0,failed=0,excused=0,duplicate=0,processed=0;const people=await recipients(env),campaign=requestId,already=new Set((await env.DB.prepare('SELECT member FROM portal_sends WHERE event=? AND campaign=?').bind(event.id,campaign).all()).results.map(r=>r.member)),roster=await open(env,await env.DB.prepare('SELECT * FROM portal_roster WHERE id=1').first(),'portal-roster');let remaining=0;const replyRows=(await env.DB.prepare('SELECT * FROM portal_replies WHERE event=?').bind(event.id).all()).results,statuses=new Map();for(const row of replyRows)statuses.set(row.member,(await open(env,row,'portal-reply:'+event.id+':'+row.member)).status);
  for(const [member,records] of people){
   const person=roster?.members.find(m=>m.id===member);
   if(roster&&!person||!isRecipient(event,member)||person?.fitnessTrainer===true&&!guestRecipient(event,member))continue;
   if(already.has(member)){duplicate++;continue;}
   if(statuses.get(member)==='excused'){excused++;continue;}if(processed>=2){remaining++;continue;}processed++;
   const id=await hash('portal-send:'+event.id+':'+member+':'+requestId),now=Date.now(),payload=await L.seal(env,{event:memberEvent(event),status:'reminder'},'portal-send:'+id);
   // Claim before delivery: ambiguous network responses are never sent a second time.
   const claim=await env.DB.prepare("INSERT OR IGNORE INTO portal_sends(id,event,member,payload,status,campaign,created_at) SELECT ?,?,?,?,'pending',?,? WHERE NOT EXISTS(SELECT 1 FROM portal_sends WHERE member=? AND created_at>?) AND EXISTS(SELECT 1 FROM accounts WHERE alias IN (SELECT value FROM json_each(?)))").bind(id,event.id,member,payload,campaign,now,member,now-60000,JSON.stringify(records.map(record=>record.alias))).run();if(!claim.meta.changes){duplicate++;continue;}
   if(automatic)await mark();let a=0,f=0;
   for(const record of records){const devices=(await env.DB.prepare('SELECT d.id,d.endpoint FROM devices d JOIN portal_devices p ON p.id=d.id WHERE alias=? AND revision=? LIMIT 5').bind(record.alias,record.revision).all()).results;
    for(const device of devices){
     if((await replyFor(env,event.id,member)).status==='excused')continue;
     const url=device.endpoint,transport=g.AndroidPush?.isEndpoint(url)?'android':g.NativePush?.isEndpoint(url)?'ios':'web';
     try{const res=transport==='android'?await g.AndroidPush.send(env,url):transport==='ios'?await g.NativePush.send(env,url):await fetch(endpoint(url),{method:'POST',headers:{Authorization:await vapid(env,url),TTL:String(Math.max(60,Math.min(86400,Math.floor((event.start-Date.now())/1000)))),Urgency:'normal',Topic:'h2o-portal'},body:null,redirect:'manual',signal:AbortSignal.timeout(8000)});if(res.ok)a++;else{f++;rememberFailure(await pushFailure(transport,res));if([404,410].includes(res.status))await env.DB.prepare('DELETE FROM devices WHERE id=? AND alias=?').bind(device.id,record.alias).run();}}catch(error){f++;rememberFailure(await pushFailure(transport,null,error));}
    }
   }
   await env.DB.prepare('UPDATE portal_sends SET status=? WHERE id=?').bind(a?'accepted':f?'failed':'skipped',id).run();accepted+=a;failed+=f;
  }
  if(processed)console.info('H2O-Push Versandlauf',JSON.stringify({automatic,accepted,failed,excused,remaining}));
  return {accepted,failed,excused,duplicate,remaining,remindedAt,...(failures.size?{failures:[...failures.values()]}:{}),...(automatic?{processed}:{})};
 }
 // Completed calendar events are no longer managed in H₂O. Keep their replies
 // for six hours after the end so an ongoing iPad attendance session can
 // finish. Never remove recurring birthday assignments or the Google source.
 async function pruneFinishedEvents(env,cal,now=Date.now()){
  const cutoff=now-6*3600000,ruleCutoff=now-31*DAY,currentEvents=new Map(cal.events.map(e=>[e.id,e]));
  const expired=cal.events.filter(e=>e.kind!=='birthday'&&Number.isFinite(e.end)&&e.end<=cutoff).slice(0,100);
  for(const event of expired.filter(e=>['Fitness','Veranstaltung'].includes(e.attendanceType)&&e.approved))await fitnessSummary(env,event);
  const obsoleteIds=new Set(expired.map(e=>e.id));
  const row=await env.DB.prepare('SELECT * FROM portal_rules WHERE id=1').first();
  if(row){
   const rules=await open(env,row,'portal-rules')||{};
   let changed=false;
   for(const [id,rule] of Object.entries(rules)){
    if(!rule||rule.kind==='birthday'||['Fitness','Veranstaltung'].includes(rule.attendanceType))continue; // Series-wide birthdays remain valid for coming years.
    // A moved event keeps its identity; its current end supersedes the saved expiry.
    const expiresAt=currentEvents.has(id)?currentEvents.get(id).end:rule.expiresAt;
    if(Number.isFinite(expiresAt)&&expiresAt<=ruleCutoff){
     delete rules[id];changed=true;
    }
   }
   if(changed){
    const payload=await L.seal(env,rules,'portal-rules');
    // If another administrator saved rules concurrently, preserve their edits.
    // The next Cron pass will retry cleanup using the newest version.
    const result=await env.DB.prepare('UPDATE portal_rules SET payload=?,version=version+1 WHERE id=1 AND version=?').bind(payload,row.version).run();
    if(!result.meta.changes)return;
   }
  }
  for(const id of obsoleteIds){if(!['Fitness','Veranstaltung'].includes(currentEvents.get(id)?.attendanceType))await env.DB.prepare('DELETE FROM portal_replies WHERE event=?').bind(id).run();await env.DB.prepare('DELETE FROM portal_event_reminders WHERE event=?').bind(id).run();}
 }

 async function fitnessSummary(env,event){
  const old=await env.DB.prepare('SELECT * FROM portal_fitness_history WHERE event=?').bind(event.id).first();if(old)return {...await open(env,old,'fitness-summary:'+event.id),available:true};
  const activated=(await env.DB.prepare('SELECT activated_at FROM portal_fitness_meta WHERE id=1').first()).activated_at;if(event.end<activated)return {yes:0,excused:0,maybe:0,open:0,eligible:0,available:false};
  const roster=await open(env,await env.DB.prepare('SELECT * FROM portal_roster WHERE id=1').first(),'portal-roster'),rows=(await env.DB.prepare('SELECT * FROM portal_replies WHERE event=?').bind(event.id).all()).results,statuses=new Map();
  for(const row of rows)statuses.set(row.member,(await open(env,row,'portal-reply:'+event.id+':'+row.member)).status);
  const counts={yes:0,excused:0,maybe:0,open:0,eligible:0};
  for(const person of roster?.members||[]){if(!isRecipient(event,person.id))continue;const status=statuses.get(person.id)||'open';if(status==='Betrifft nicht'||status==='not-applicable')continue;counts.eligible++;counts[Object.hasOwn(counts,status)&&status!=='eligible'?status:'open']++;}
  if(event.end<=Date.now())await env.DB.prepare('INSERT OR IGNORE INTO portal_fitness_history(event,start,payload) VALUES(?,?,?)').bind(event.id,event.start,await L.seal(env,counts,'fitness-summary:'+event.id)).run();
  return {...counts,available:true};
 }
 async function fitnessStatistics(env,year,type='Fitness'){
  const cal=await yearCalendar(env,year);if(cal.stale)fail('Kalender konnte für die Fitnessstatistik nicht aktuell geprüft werden.',503);
  const events=[];for(const event of cal.events.filter(event=>event.kind==='probe'&&event.approved&&event.attendanceType===type))events.push({id:event.id,start:event.start,end:event.end,...await fitnessSummary(env,event)});
  const months=Array.from({length:12},(_,i)=>({month:i+1,offered:0,yes:0,excused:0,maybe:0,open:0,eligible:0,quoteSum:0,quoteEvents:0,evaluated:0}));
  for(const event of events){const month=Number(new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',month:'2-digit'}).format(new Date(event.start))),row=months[month-1];row.offered++;if(event.available)row.evaluated++;for(const key of ['yes','excused','maybe','open','eligible'])row[key]+=event[key];if(event.eligible){row.quoteSum+=event.yes/event.eligible;row.quoteEvents++;}}
  const totals=months.reduce((a,row)=>{for(const key of Object.keys(a))a[key]+=row[key];return a;},{offered:0,yes:0,excused:0,maybe:0,open:0,eligible:0,quoteSum:0,quoteEvents:0,evaluated:0});
  return {year,events,months,totals,fetchedAt:cal.fetchedAt,stale:false};
 }
 async function reminderPolicy(env){
  const row=await env.DB.prepare('SELECT * FROM portal_reminder_policy WHERE id=1').first();
  return {value:row?await open(env,row,'portal-reminder-policy'):{enabled:false,daysBefore:1,time:'19:30',enabledAt:Date.now()},version:row?.version||0};
 }
 const berlinClock=ms=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(ms)).replace(' ','T');
 async function automaticReminders(env,cal){
  const policy=(await reminderPolicy(env)).value;if(!policy.enabled)return;L.active(await L.meta(env));
  const now=berlinClock(Date.now()),enabled=berlinClock(policy.enabledAt);
  for(const event of cal.events){
   if(event.kind!=='probe'||event.completedAt||!event.approved||event.start<=Date.now())continue;
   const day=new Date(Date.parse(berlinDay(event.start)+'T12:00:00Z')-policy.daysBefore*DAY).toISOString().slice(0,10),due=day+'T'+policy.time;
   // Never backfill past dates or reminders already due when the policy was changed.
   if(day!==now.slice(0,10)||due>now||due<enabled)continue;
   const result=await send(env,event,'automatic:'+event.id,true);if(result.processed)break;
  }
 }
 async function scheduled(env){
  await ready(env);await env.DB.prepare('DELETE FROM portal_seat_plans WHERE expires_at<=?').bind(Date.now()).run();await purgeCheckins(env);await g.PortalBrezelResults.purgeCelebrations(env);const c=await config(env);if(!c)return;const cal=await decorate(env,await calendar(env,false,c),null);if(cal.stale)return;
  await pruneFinishedEvents(env,cal);
  await env.DB.prepare('DELETE FROM portal_sends WHERE created_at<?').bind(Date.now()-30*DAY).run();
  await env.DB.prepare('DELETE FROM portal_replies WHERE updated_at<?').bind(Date.now()-400*DAY).run();
  await awardBirthdays(env,cal);
  await automaticReminders(env,cal);
 }
 async function trainingMaterial(value){
  const text=(v,max=1200)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v);
  if(!value||value.schemaVersion!==1||!text(value.title,120)||!Array.isArray(value.steps)||value.steps.length!==6||!value.steps.every(v=>text(v))||!Array.isArray(value.groups)||value.groups.length>24||!value.groups.every(v=>v&&['TMO','DMO'].includes(v.mode)&&text(v.code,80)&&text(v.label,160))||!Array.isArray(value.notes)||value.notes.length>8||!value.notes.every(v=>text(v)))fail('Ungültiges Funk-Importpaket.',400);
  const image=value.image;
  if(!image||image.mime!=='image/jpeg'||typeof image.base64!=='string'||image.base64.length>700000||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(image.base64)||!/^[a-f0-9]{64}$/.test(image.sha256))fail('Ungültiges Anleitungsbild.',400);
  const raw=atob(image.base64),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
  if(bytes.length<5||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255||bytes.at(-2)!==255||bytes.at(-1)!==217||Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('')!==image.sha256)fail('Anleitungsbild konnte nicht geprüft werden.',400);
  let library;if(value.library!==undefined){
   const allowed=new Set(['more-training','training-breathing','breathing-basics','breathing-emergency','training-competition','competition-bronze','competition-silver','competition-gold','training-radio','radio-device','radio-status','radio-examples']);
   if(!value.library||typeof value.library!=='object'||Array.isArray(value.library)||Object.keys(value.library).length!==allowed.size||Object.entries(value.library).some(([key,html])=>!allowed.has(key)||typeof html!=='string'||html.length>100000||/<(?:script|iframe|object|embed|form)\b|\son[a-z]+\s*=|javascript:/i.test(html)))fail('Ungültige Ausbildungsbibliothek.',400);library=value.library;
  }
  return {schemaVersion:1,...(library?{library,edition:typeof value.edition==='string'?value.edition.slice(0,50):''}:{}),title:value.title,steps:value.steps,groups:value.groups.map(({mode,code,label})=>({mode,code,label})),notes:value.notes,image:{mime:'image/jpeg',base64:image.base64,sha256:image.sha256}};
 }
 async function route(path,data,env,auth,clientIP='unknown',ctx){
  await ready(env);const m=await L.meta(env);L.active(m);const admin=path.startsWith('/admin/');
   if(path==='/admin/portal/identity-ticket'){L.source(m,data);return g.WhatsAppPasskeys.admin(env,data);}
   if(path.startsWith('/portal/passkey/')){if(/\/(options|verify|info)$/.test(path)||path.includes('/password/'))await g.WhatsAppPasskeys.limit(env,clientIP);const action=path.slice('/portal/passkey/'.length);if(action.startsWith('portal/')||action.startsWith('enroll/')||action.startsWith('password/')||['session','logout','devices','remove','sessions/revoke','account/delete'].includes(action))return g.WhatsAppPasskeys.identity(action,data,env,auth);fail('Bitte die zentrale H₂O-Passkey-Anmeldung verwenden.',401);}
   if(path.startsWith('/portal/browser/'))fail('Bitte die zentrale H₂O-Passkey-Anmeldung verwenden.',401);
   if(path.startsWith('/portal/calendar-bridge/'))return g.CalendarInvitations.bridge(path.slice('/portal/calendar-bridge/'.length),data,env,auth);
   if(path==='/portal/calendar-addon/groups')return g.CalendarGroupAccess.route(env,data,auth,m.source);
   const widgetReply=path==='/portal/widget-reply',widgetRead=path==='/portal/widget-status';
   let record;if(admin)L.source(m,data);else record=(widgetReply||widgetRead)?await widgetActor(env,auth,data):await actor(env,data,auth,path);
   if(widgetReply)path='/portal/reply';
  const accessRoster=admin?null:await open(env,await env.DB.prepare('SELECT * FROM portal_roster WHERE id=1').first(),'portal-roster');
  const guest=!admin&&accessRoster?.members.find(person=>person.id===record.memberId)?.fitnessTrainer===true;
  const fitnessScope=['/portal/list','/portal/year','/portal/overview','/portal/staffing-swap','/portal/remind','/portal/reply','/portal/widget-status','/portal/notification'].includes(path);
  const {manages:trainerEvent,visible:visibleEvent}=!admin&&fitnessScope?await fitnessAccess(env,accessRoster,record.memberId):{};
  const leader=!guest&&accessRoster?.members.some(person=>person.id===record.memberId&&person.leader===true)===true;
  const canManage=event=>leader||trainerEvent(event);
  if(guest&&!fitnessScope&&!['/portal/calendar-subscription','/portal/native-push','/portal/push-devices','/portal/subscribe','/portal/unsubscribe'].includes(path))fail('Diese Funktion ist für Gäste gesperrt.',403);
  if(path.startsWith('/portal/passkey/'))return g.WhatsAppPasskeys.route(path.slice('/portal/passkey/'.length),data,env,record);
  if(path==='/portal/brezel/publish'||path==='/portal/brezel/celebrate'){
   if(!accessRoster?.members.some(person=>person.id===record.memberId&&person.fitnessTrainer!==true))fail('Nur verifizierte Mitglieder können Brezel-Ergebnisse melden.',403);
   return path.endsWith('/publish')?g.PortalBrezelResults.publish(env,m.source,record.memberId,data.summary):
    g.PortalBrezelResults.celebrate(env,m.source,record.memberId,data);
  }
  if(path==='/admin/portal/brezel/list')return g.PortalBrezelResults.list(env,m.source);
  if(path==='/admin/portal/brezel/reset')return g.PortalBrezelResults.reset(env,m.source,data.confirmReset);
  if(path==='/admin/portal/brezel/celebrations')return g.PortalBrezelResults.celebrations(env,m.source,data.after,data.withPoints);
  if(path==='/admin/portal/reminder-policy'){
   const policy=await reminderPolicy(env);
   if(data.enabled===undefined)return policy;
   if(typeof data.enabled!=='boolean'||!Number.isInteger(data.daysBefore)||data.daysBefore<0||data.daysBefore>7||typeof data.time!=='string'||data.time.length!==5||!/^([01]\d|2[0-3]):[0-5]\d$/.test(data.time)||!Number.isSafeInteger(data.expectedVersion))fail('Bitte gültige Erinnerungseinstellungen wählen.',400);
   if(data.expectedVersion!==policy.version)fail('Erinnerungseinstellungen wurden geändert. Bitte neu laden.',409);
   const value={enabled:data.enabled,daysBefore:data.daysBefore,time:data.time,enabledAt:Date.now()},payload=await L.seal(env,value,'portal-reminder-policy');
   const saved=policy.version?await env.DB.prepare('UPDATE portal_reminder_policy SET payload=?,version=version+1 WHERE id=1 AND version=?').bind(payload,policy.version).run():await env.DB.prepare('INSERT OR IGNORE INTO portal_reminder_policy(id,payload,version) VALUES(1,?,1)').bind(payload).run();
   if(!saved.meta.changes)fail('Erinnerungseinstellungen wurden geändert. Bitte neu laden.',409);
   return {value,version:policy.version+1};
  }
  if(path==='/admin/portal/google-group-access')return g.CalendarGroupAccess.admin(env,data,m.source);
  if(path==='/admin/portal/calendar-invitations'||path==='/admin/portal/request-responses')fail('Diese Kalender-Einrichtung ist entfallen. Rückmeldungen sind direkt möglich; Erinnerungen werden am Termin gesendet.',410);
  if(/^\/(?:admin\/)?portal\/whatsapp-/.test(path))fail('WhatsApp-Erinnerungen sind entfallen. Bitte H₂O-Erinnerungen verwenden.',410);
  if(path==='/portal/calendar-subscription')return g.PortalCalendarSubscriptions.subscription(env,data,record);
  if(path==='/portal/calendar-preference')return g.CalendarInvitations.preference(env,data,record);
  if(path==='/portal/training/video'){
   await assertMember(env,record,false);
   const video=await env.MIGRATION_FILES?.get('training/Funkstatus-0-bis-9.mp4');
   if(!video?.body)fail('Das Lernvideo ist derzeit nicht verfügbar.',404);
   return new Response(video.body,{headers:{'Content-Type':'video/mp4'}});
  }
  if(path==='/portal/training'||path==='/admin/portal/training'){
   if(!admin)await assertMember(env,record);
   const row=await env.DB.prepare('SELECT * FROM portal_training WHERE id=1').first();
   if(admin){
    if(data.material===undefined)return {version:row?.version||0,configured:!!row,edition:row?(await L.open(env,row.payload,'portal-training')).edition||'':''};
    if(!Number.isSafeInteger(data.expectedVersion)||data.expectedVersion!==(row?.version||0))fail('Die Funkunterlagen wurden geändert. Bitte erneut bereitstellen.',409);
    const material=await trainingMaterial(data.material),payload=await L.seal(env,material,'portal-training');
    const saved=row?await env.DB.prepare('UPDATE portal_training SET payload=?,version=version+1 WHERE id=1 AND version=?').bind(payload,row.version).run():await env.DB.prepare('INSERT OR IGNORE INTO portal_training(id,payload,version) VALUES(1,?,1)').bind(payload).run();
    if(!saved.meta.changes)fail('Die Funkunterlagen wurden geändert. Bitte erneut bereitstellen.',409);
    return {ok:true,version:(row?.version||0)+1};
   }
   if(!row)fail('Die örtlichen Funkunterlagen wurden noch nicht bereitgestellt.',404);
   return {material:await L.open(env,row.payload,'portal-training'),version:row.version};
  }
  if(path.startsWith('/portal/hydrants/')||path.startsWith('/admin/portal/hydrants/'))return g.PortalHydrants.route(path,data,env,admin);
  const rosterRow=await env.DB.prepare('SELECT * FROM portal_roster WHERE id=1').first(),roster=await open(env,rosterRow,'portal-roster');
  if(path==='/admin/portal/subscriptions')return g.PortalCalendarSubscriptions.overview(env,roster,m.source);
  if(['/admin/portal/checkin-open','/admin/portal/checkin-poll','/admin/portal/checkin-close'].includes(path))return adminCheckin(path.split('/').pop(),data,env,m.source,roster);
  if(path==='/portal/checkin-submit'||path==='/portal/checkin-status')return memberCheckin(path.split('/').pop(),data,env,m.source,record,roster?.members.find(person=>person.id===record.memberId));
  if(path.startsWith('/portal/theater/')||path.startsWith('/admin/portal/theater/'))return g.TheaterService.route(path,data,env,admin,record,roster);
  if(path==='/admin/portal/groups'){
   const current=await audienceGroups(env);
   if(data.groups===undefined)return {...current,attendanceModeVersion:1,yearColorVersion:1,yearAbbreviationVersion:1,yearVisibilityVersion:1,rosterUpdatedAt:roster?.updatedAt||null,members:(roster?.members||[]).map(({id,name,agt,leader,ageDepartment,committeeMember,fitnessTrainer})=>({id,name,agt,leader,ageDepartment,committeeMember,fitnessTrainer}))};
   if(!Number.isSafeInteger(data.expectedVersion)||data.expectedVersion!==current.version)fail('Gruppen wurden inzwischen geändert. Bitte neu laden.');
   let groups;try{groups=g.PortalGroups.validate(data.groups);}catch(e){fail(e.message,400);}
   // Old clients that do not yet edit colours may still save group attendance
   // and membership. Only an explicit null restores the annual-plan default.
   for(const group of groups){const prior=current.groups.find(item=>item.id===group.id);if(group.yearColor===undefined&&prior?.yearColor!==undefined)group.yearColor=prior.yearColor;if(group.yearAbbreviation===undefined&&prior?.yearAbbreviation!==undefined)group.yearAbbreviation=prior.yearAbbreviation;if(group.yearPlanVisible===undefined&&prior?.yearPlanVisible!==undefined)group.yearPlanVisible=prior.yearPlanVisible;}
   for(const group of groups)if(group.trainerIds?.some(id=>!roster?.members.some(person=>person.id===id)))fail('Bitte nur vorhandene Mitglieder als Trainer zuordnen.',400);
   const oldIds=new Set(current.groups.flatMap(group=>group.memberIds));
   if(groups.some(group=>group.memberIds.some(id=>!roster?.members.some(m=>m.id===id)&&!oldIds.has(id))))fail('Mitglied nicht mehr vorhanden. Bitte neu laden.',400);
   const observerIds=data.observerIds===undefined?current.observerIds:data.observerIds;
   if(!Array.isArray(observerIds)||observerIds.length>500||new Set(observerIds).size!==observerIds.length||observerIds.some(id=>typeof id!=='string'||!roster?.members.some(person=>person.id===id&&person.fitnessTrainer!==true)))fail('Bitte gültige Feuerwehrmitglieder als Beobachter wählen.',400);
   const payload=await L.seal(env,{groups,observerIds},'portal-groups');
   const result=current.version?await env.DB.prepare('UPDATE portal_groups SET payload=?,version=version+1 WHERE id=1 AND version=?').bind(payload,current.version).run():await env.DB.prepare('INSERT OR IGNORE INTO portal_groups(id,payload) VALUES(1,?)').bind(payload).run();
   if(!result.meta.changes)fail('Gruppen wurden gleichzeitig geändert. Bitte neu laden.');
   return {ok:true,version:current.version+1};
  }
  if(path==='/portal/regulations/pdf'){
   const url=g.RegulationsModel.pdfUrl(data.url);if(!url)fail('Kein gültiger offizieller PDF-Link.',400);
   const row=await env.DB.prepare('SELECT * FROM portal_regulations WHERE id=1').first(),items=row?g.RegulationsModel.selection(await open(env,row,'portal-regulations')):g.RegulationsModel.defaults();
   if(!items.some(item=>item.url===url))fail('Diese Vorschrift ist nicht in der freigegebenen Auswahl.',404);
   const upstream=await fetch(url,{redirect:'error',headers:{Accept:'application/pdf'},signal:AbortSignal.timeout(60000),cf:{cacheTtl:86400,cacheEverything:true}});
   if(!upstream.ok||!upstream.body)fail('Die Original-PDF ist derzeit nicht erreichbar.',502);
   const max=30*1024*1024;if(Number(upstream.headers.get('Content-Length'))>max){await upstream.body.cancel();fail('Die PDF ist zu groß für die Buchansicht. Bitte das Original öffnen.',413);}
   const reader=upstream.body.getReader();let prefix=new Uint8Array(0),size=0;
   try{while(prefix.length<5){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>max)fail('Die PDF ist zu groß.',413);const next=new Uint8Array(prefix.length+part.value.length);next.set(prefix);next.set(part.value,prefix.length);prefix=next;}
    if(new TextDecoder().decode(prefix.slice(0,5))!=='%PDF-')fail('Die Quelle hat keine gültige PDF geliefert.',502);
   }catch(error){await reader.cancel().catch(()=>{});throw error;}
   let first=true;
   const stream=new ReadableStream({async pull(controller){try{if(first){first=false;controller.enqueue(prefix);return;}const part=await reader.read();if(part.done){controller.close();return;}size+=part.value.length;if(size>max){await reader.cancel();controller.error(Error('PDF überschreitet die maximale Größe.'));return;}controller.enqueue(part.value);}catch(error){await reader.cancel().catch(()=>{});controller.error(error);}},cancel(reason){return reader.cancel(reason);}});
   return new Response(stream,{headers:{'Content-Type':'application/pdf'}});
  }
  if(path==='/portal/regulations'||path==='/admin/portal/regulations'){
   const row=await env.DB.prepare('SELECT * FROM portal_regulations WHERE id=1').first();
   if(admin&&Object.prototype.hasOwnProperty.call(data,'items')){
    let items;try{items=g.RegulationsModel.validate(data.items);}catch(e){fail(e.message,400);}
    if(!Number.isInteger(data.expectedVersion)||data.expectedVersion!==(row?.version||0))fail('Die Auswahl wurde zwischenzeitlich geändert. Bitte erneut laden.',409);
    const payload=await L.seal(env,{items,catalogueVersion:1},'portal-regulations'),version=data.expectedVersion+1;
    const saved=await env.DB.prepare('INSERT INTO portal_regulations(id,payload,version) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,version=excluded.version WHERE portal_regulations.version=?').bind(payload,version,data.expectedVersion).run();
    if(!saved.meta.changes)fail('Die Auswahl wurde zwischenzeitlich geändert. Bitte erneut laden.',409);
    return {items,version};
   }
   return {items:row?g.RegulationsModel.selection(await open(env,row,'portal-regulations')):g.RegulationsModel.defaults(),version:row?.version||0};
  }
  if(path==='/admin/portal/contacts'){
   const contacts=data.contacts;
   if(!contacts||contacts.schemaVersion!==1||!Array.isArray(contacts.groups)||contacts.groups.length>12||JSON.stringify(contacts).length>16000)fail('Ungültiges Kontaktverzeichnis.',400);
   const safe=v=>typeof v==='string'&&v.length<=180&&!/[\x00-\x1f<>]/.test(v);
   if(!safe(contacts.title)||!safe(contacts.businessHours)||!safe(contacts.sourceDate)||contacts.groups.some(group=>!safe(group.title)||!Array.isArray(group.contacts)||group.contacts.length>25||group.contacts.some(p=>!safe(p.name)||!safe(p.role||'')||['phone','mobile','email'].some(k=>p[k]!==undefined&&!safe(p[k])))))fail('Kontaktdaten nicht gültig.',400);
   const payload=await L.seal(env,contacts,'portal-contacts');
   await env.DB.prepare('INSERT INTO portal_contacts(id,payload,updated_at) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,updated_at=excluded.updated_at').bind(payload,Date.now()).run();
   return {ok:true,updatedAt:Date.now()};
  }
  if(path==='/portal/contacts'){
   const row=await env.DB.prepare('SELECT * FROM portal_contacts WHERE id=1').first();
   return {contacts:await open(env,row,'portal-contacts'),updatedAt:row?.updated_at||null};
  }
  if(path==='/admin/portal/roster'){
   if(data.replyFunctionsVersion!==undefined&&data.replyFunctionsVersion!==1)fail('Ungültige Funktionsversion.',400);
   if(!Array.isArray(data.members)||data.members.length>500||new Set(data.members.map(m=>m.id)).size!==data.members.length||data.members.some(m=>typeof m.id!=='string'||!m.id||m.id.length>200||typeof m.name!=='string'||!m.name.trim()||m.name.length>200||typeof m.leader!=='boolean'||(data.replyFunctionsVersion===1||m.replyRoles!==undefined)&&(!Array.isArray(m.replyRoles)||m.replyRoles.length>2||new Set(m.replyRoles).size!==m.replyRoles.length||m.replyRoles.some(role=>!['ATF','Maschinist'].includes(role)))||['ageDepartment','committeeMember','fitnessTrainer'].some(k=>m[k]!==undefined&&typeof m[k]!=='boolean')||m.agt!==undefined&&m.agt!==null&&typeof m.agt!=='boolean'))fail('Ungültige Mitgliederfreigabe.',400);
   if(data.members.some(member=>member.staffingProfile!==undefined&&!validStaffingProfile(member.staffingProfile)))fail('Ungültige Qualifikation für die Terminbesetzung.',400);
   let people;try{people=data.members.map(m=>({id:m.id,name:m.name,ageDepartment:m.ageDepartment===undefined?roster?.members.find(p=>p.id===m.id)?.ageDepartment===true:m.ageDepartment===true,committeeMember:m.committeeMember===undefined?roster?.members.find(p=>p.id===m.id)?.committeeMember===true:m.committeeMember===true,fitnessTrainer:m.fitnessTrainer===undefined?roster?.members.find(p=>p.id===m.id)?.fitnessTrainer===true:m.fitnessTrainer===true,firstName:typeof m.firstName==='string'?m.firstName.slice(0,100):'',leader:m.leader,...(Array.isArray(m.replyRoles)?{replyRoles:[...m.replyRoles]}:{}),staffingProfile:m.staffingProfile??roster?.members.find(p=>p.id===m.id)?.staffingProfile,agt:m.agt===true?true:m.agt===false?false:null,...(m.evidence!==undefined?{evidence:g.MemberEvidence.validate(m.evidence),evidenceUpdatedAt:Date.now()}:(()=>{const old=roster?.members.find(p=>p.id===m.id);return old?.evidence?{evidence:old.evidence,evidenceUpdatedAt:old.evidenceUpdatedAt||null}:{};})())}));}catch(e){fail(e.message,400);}people=people.map(person=>({...person,evidenceRevisions:g.PortalEvidence.revisions(person,roster?.members.find(old=>old.id===person.id))}));const payload=await L.seal(env,{members:people,updatedAt:Date.now(),replyFunctionsVersion:data.replyFunctionsVersion===1?1:0,agtSource:data.agtSource==='member-checkbox'?'member-checkbox':null},'portal-roster');
   // A roster change and every credential revocation are one transaction.
   // The sequence CAS also invalidates ledger/game writes started before removal.
   const marker='EXISTS(SELECT 1 FROM portal_roster WHERE id=1 AND payload=?)';
   const statements=[env.DB.prepare('INSERT INTO portal_roster(id,payload) SELECT 1,? WHERE EXISTS(SELECT 1 FROM ledger_meta WHERE id=1 AND seq=?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(payload,m.seq)];
   const activeMembers=new Set(people.map(p=>p.id));
   const removed=new Set((roster?.members||[]).map(p=>p.id).filter(id=>!activeMembers.has(id)));
   if(removed.size)statements.push(env.DB.prepare('DELETE FROM portal_calendar_usage WHERE member IN (SELECT value FROM json_each(?)) AND '+marker).bind(JSON.stringify([...removed]),payload));
   if(removed.size)statements.push(env.DB.prepare('DELETE FROM portal_calendar_subscriptions WHERE member IN (SELECT value FROM json_each(?)) AND '+marker).bind(JSON.stringify([...removed]),payload));
   if(removed.size)statements.push(env.DB.prepare("UPDATE portal_calendar_profiles SET email_hash=NULL,payload='',version=version+1 WHERE member IN (SELECT value FROM json_each(?)) AND "+marker).bind(JSON.stringify([...removed]),payload));
   const linked=(await env.DB.prepare('SELECT alias,revision,payload FROM ledger_access').all()).results;
   const revoked=[];
   for(const row of linked){
    const owner=await L.open(env,row.payload,'access:'+row.alias);
    if(activeMembers.has(owner.memberId))continue;
    // Include orphaned aliases even when an older roster was missing.
    removed.add(owner.memberId);
    revoked.push(row.alias);
   }
   if(removed.size)statements.push(env.DB.prepare('DELETE FROM portal_evidence_consents WHERE member IN (SELECT value FROM json_each(?)) AND '+marker).bind(JSON.stringify([...removed]),payload));
   if(revoked.length){
    // One JSON parameter keeps even bulk removals within D1 bind/query limits.
    const aliases=JSON.stringify(revoked),scope='alias IN (SELECT value FROM json_each(?)) AND '+marker;
    for(const table of ['accounts','ledger_access'])statements.push(env.DB.prepare('INSERT OR IGNORE INTO retired(alias,revision) SELECT alias,revision FROM '+table+' WHERE '+scope).bind(aliases,payload));
    for(const table of ['portal_identity_sessions','portal_identity_grants','portal_identity_tickets','portal_passwords','portal_passkeys','portal_passkey_challenges','portal_browser_sessions','portal_browser_pairs','devices','ledger_access','accounts'])statements.push(env.DB.prepare('DELETE FROM '+table+' WHERE '+scope).bind(aliases,payload));
    statements.push(env.DB.prepare("UPDATE commands SET status='rejected',result='accessChanged',envelope='' WHERE status='pending' AND "+scope).bind(aliases,payload));
   }
   statements.push(env.DB.prepare('UPDATE ledger_meta SET seq=seq+1 WHERE id=1 AND seq=? AND '+marker).bind(m.seq,payload));
   const result=await env.DB.batch(statements);
   if(!result[0].meta.changes)fail('Mitglieder oder Konten wurden gleichzeitig geändert. Bitte erneut synchronisieren.',409);
   return {ok:true,evidenceVersion:1,replyFunctionsVersion:data.replyFunctionsVersion===1?1:0,staffingVersion:1,removedBrowserMembers:removed.size};
  }
  if(path==='/portal/gf-breathing'){
    if(!roster?.members?.some(m=>m.id===record.memberId&&m.leader===true))fail('Diese Übersicht ist nur für Gruppenführer freigegeben.',403);
    const now=Date.now(),people=[],uncertain=[],limit=now-7*DAY;
    const evidenceRows=await g.PortalEvidence.rows(env),approvals=await g.PortalEvidence.consents(env);
    // Older projections could infer membership from roles. Require a fresh checkbox-only projection.
    if(roster.agtSource!=='member-checkbox')return {people,uncertain,stale:true,assignmentSyncRequired:true,syncedAt:roster.updatedAt||null,servedAt:now};
    for(const member of roster.members){
     if(member.agt!==true||member.fitnessTrainer===true)continue;
     if(!approvals.get(member.id)?.granted){uncertain.push({name:member.name,reason:'g26-consent'});continue;}
     const merged=await g.PortalEvidence.view(env,member,roster,evidenceRows),e=merged.evidence?.breathing,details={version:1,medical:{g262:'',g263:e?.g263||''},breathing:{g263:e?.g263||'',instruction:e?.instruction||'',ffi:e?.ffi||''},driver:null};
     const assessment=g.MemberEvidence.assess(details,now).find(group=>group.title==='Atemschutz');
     const keys=['g263','instruction','ffi'],items=assessment.items.map((item,i)=>({label:item.label,until:item.until,status:item.status,source:merged.entries[keys[i]].source,updatedAt:merged.entries[keys[i]].updatedAt}));
     const status=items.some(item=>['expired','missing'].includes(item.status))?'check':items.some(item=>item.status==='soon')?'soon':'valid';
     people.push({name:member.name,status,items,_member:member.id,_consentVersion:approvals.get(member.id).version});
    }
    const stale=!roster.updatedAt||roster.updatedAt<limit||roster.members.some(member=>member.agt===true&&(!member.evidenceUpdatedAt||member.evidenceUpdatedAt<limit));
    const latest=await g.PortalEvidence.consents(env),visible=[];
    for(const person of people){if(!latest.get(person._member)?.granted||latest.get(person._member).version!==person._consentVersion){uncertain.push({name:person.name,reason:'g26-consent'});continue;}const {_member,_consentVersion,...item}=person;visible.push(item);}
    return {people:visible,uncertain,stale,syncedAt:roster.updatedAt||null,servedAt:now};
   }
   if(path==='/portal/evidence/consent'){const identity=await g.WhatsAppPasskeys.session(env,auth);return g.PortalEvidence.setConsent(env,record,roster,data,m,identity?.row.token_hash);}
   if(path==='/portal/evidence'||path==='/portal/evidence/report'){
    const own=roster?.members.find(member=>member.id===record.memberId);
    return path.endsWith('/report')?g.PortalEvidence.write(env,own,roster,data,false,m):g.PortalEvidence.portalRead(env,own,roster);
   }
   if(path==='/admin/portal/evidence/overview')return g.PortalEvidence.overview(env,roster);
   if(path==='/admin/portal/evidence'||path==='/admin/portal/evidence/review'){
    const member=roster?.members.find(person=>person.id===data.memberId);
    return path.endsWith('/review')?g.PortalEvidence.write(env,member,roster,data,true,m):g.PortalEvidence.read(env,member,roster);
   }
  if(path==='/admin/portal/birthday-status')return {birthdayPolicy:(await birthdayPolicy(env)).value};
  if(path==='/admin/portal/birthday-policy'){if(g.H2OFeatures?.rewards===false)fail('Treuepunkte sind vorerst pausiert.');return saveBirthdayPolicy(env,data);}
  if(path.startsWith('/admin/portal/google-oauth/'))return g.GoogleCalendarOAuth.route(path.slice('/admin/portal/google-oauth/'.length),data,env,m.source);
  if(path.startsWith('/admin/portal/google-api/')){
   const action=path.slice('/admin/portal/google-api/'.length);
   if(action==='resolve'){
    if(!/^[A-Za-z0-9_-]{43}$/.test(data.eventId||''))fail('Ungültiger Kalendertermin.',400);
    let cal=await calendar(env),event=cal.events.find(e=>e.id===data.eventId);if(!event?.googleUid){cal=await calendar(env,true);event=cal.events.find(e=>e.id===data.eventId);}
    if(cal.stale||!event?.googleUid)fail('Google-Termin bitte zuerst im Kalender aktualisieren.',409);
    data={...data,googleUid:event.googleUid,googleOccurrence:event.googleOccurrence,from:event.start-86400000,to:event.end+86400000};
   }
   return g.GoogleCalendarAPI.route(action,data,env,await config(env));
  }
  if(path==='/admin/portal/google-colors'){
   const row=await env.DB.prepare('SELECT * FROM portal_config WHERE id=1').first(),c=await open(env,row,'portal-config');if(!c)fail('Bitte zuerst den Google-Kalender verbinden.',400);
   if(data.enabled===undefined)return {configured:!!c.googleColorBridge,endpoint:c.googleColorBridge?.endpoint||'',version:row.version};
   if(typeof data.enabled!=='boolean'||data.expectedVersion!==row.version)fail('Kalenderverbindung wurde geändert. Bitte neu laden.',409);
   if(data.enabled){try{c.googleColorBridge=g.GoogleCalendarColors.validate(data.endpoint,data.secret||c.googleColorBridge?.secret);}catch(e){fail(e.message,400);}}else delete c.googleColorBridge;
   const payload=await L.seal(env,c,'portal-config'),saved=await env.DB.prepare('UPDATE portal_config SET payload=?,version=version+1 WHERE id=1 AND version=?').bind(payload,row.version).run();if(!saved.meta.changes)fail('Kalenderverbindung wurde gleichzeitig geändert.',409);
   return {configured:!!c.googleColorBridge,endpoint:c.googleColorBridge?.endpoint||'',version:row.version+1};
  }
  if(path==='/admin/portal/colors')return calendarColors(env,data);
  if(path==='/admin/portal/event-statistics')return fitnessStatistics(env,data.year,'Veranstaltung');
  if(path==='/admin/portal/fitness-statistics')return fitnessStatistics(env,data.year);
  if(path==='/admin/portal/year')return yearCalendar(env,data.year,ctx,data.background===true,data.force===true,data.view!=='agenda');
  if(path==='/portal/year'){
   const cal=await yearCalendar(env,data.year,ctx,data.background===true,data.force===true,true);
   // Preserve the same audience as the personal appointment list. Other people's
   // birthdays, unapproved entries and administration metadata stay private.
   return {year:cal.year,configured:cal.configured,fetchedAt:cal.fetchedAt,stale:cal.stale,refreshing:cal.refreshing===true,colors:cal.colors,colorVersion:cal.colorVersion,yearLegendColors:guest?Object.fromEntries(Object.entries(cal.yearLegendColors||{}).filter(([,color])=>color===null)):cal.yearLegendColors||{},
    events:cal.events.filter(e=>e.kind==='probe'&&e.approved&&visibleEvent(e)||!guest&&e.kind==='birthday'&&e.memberId===record.memberId||!guest&&e.kind==='info'&&e.infoVisible&&(isRecipient(e,record.memberId)||e.observerIds?.includes(record.memberId)===true)).map(e=>({
     id:e.id,calendarManaged:false,calendarLinkOnly:true,title:e.kind==='birthday'?'Dein Geburtstag':e.title,start:e.start,end:e.end,allDay:e.allDay===true,kind:e.kind,yearGroups:e.yearGroups||[],yearGroupColors:e.yearGroupColors||[],...(e.googleColor?{googleColor:e.googleColor}:{}),
     ...(e.kind==='probe'?{canReply:isRecipient(e,record.memberId),observerOnly:!isRecipient(e,record.memberId)&&isObserver(e,record.memberId),sessionType:e.sessionType,attendanceType:e.attendanceType,location:e.location,clothing:e.clothing,note:e.note,approved:true}:e.kind==='info'?{note:e.note}:{})
    }))};
  }
  if(path==='/admin/portal/config'){
   const c=await config(env),safe=c?{...c}:c;if(safe){delete safe.googleColorBridge;delete safe.privateCalendarUrl;}return {configured:!!c,config:safe||null,privateCalendar:!!c?.privateCalendarUrl};
  }
  if(path==='/admin/portal/private-calendar'){
   const row=await env.DB.prepare('SELECT * FROM portal_config WHERE id=1').first(),old=await open(env,row,'portal-config');
   if(data.privateUrl===undefined&&data.check!==true)return {private:!!old?.privateCalendarUrl,version:row?.version||0,checkedAt:old?.privateCalendarCheckedAt||null};
   if(!Number.isSafeInteger(data.expectedVersion)||data.expectedVersion!==(row?.version||0))fail('Kalenderverbindung wurde geändert. Bitte neu laden.',409);
   if(data.check===true){
    if(!old?.privateCalendarUrl||data.privateUrl!==undefined)fail('Bitte zuerst den privaten Kalender einrichten.',400);
    const cal=await calendar(env,true,old);if(cal.stale)fail('Der gespeicherte private Kalenderzugriff konnte nicht bestätigt werden. Geheime Adresse prüfen und bei Bedarf ersetzen.',503);
    const publicAccess=await publicReadability(old.calendarUrl);if(sourceKey(await config(env))!==sourceKey(old))fail('Kalenderverbindung wurde geändert. Bitte neu laden.',409);
    return {ok:true,private:true,count:cal.events.length,version:row.version,checkedAt:cal.fetchedAt,publicAccess};
   }
   const read=privateCalendarURL(data.privateUrl,old?.calendarUrl),c={...old,calendarUrl:read.identity,privateCalendarUrl:read.url,privateCalendarRevision:crypto.randomUUID(),privateCalendarCheckedAt:Date.now(),reminders:false,leadHours:old?.leadHours||24};
   const events=await sourceProjection(c);c.privateCalendarCheckedAt=Date.now();return saveCalendarConnection(env,row,c,events);
  }
  if(path==='/admin/portal/configure'){
   const url=calendarURL(data.calendarUrl);if(![1,2,6,12,24,48].includes(data.leadHours))fail('Ungültige Erinnerungseinstellungen.',400);
   const row=await env.DB.prepare('SELECT * FROM portal_config WHERE id=1').first(),old=await open(env,row,'portal-config');if(old&&old.calendarUrl!==url)fail('Ein Kalenderwechsel würde die Terminzuordnung ändern. Bitte den vorhandenen Kalender weiterverwenden.');
   const c={...old,calendarUrl:url,reminders:false,leadHours:data.leadHours},events=await sourceProjection(c);return saveCalendarConnection(env,row,c,events);
  }
  if(path==='/portal/native-push'){
   const platform=data.platform||'ios';
   if(!['ios','android'].includes(platform))fail('Ungültige Geräteplattform.',400);
   const transport=platform==='android'?g.AndroidPush:g.NativePush,action=data.action||'status';
   if(!['status','subscribe','unsubscribe'].includes(action))fail('Ungültige Mitteilungsaktion.',400);
   const url=data.deviceToken===undefined?null:transport?.endpoint(data.deviceToken);
   if(data.deviceToken!==undefined&&!url)fail('Ungültiges Mitteilungsgerät.',400);
   if(action!=='status'&&!url)fail('Mitteilungsgerät fehlt.',400);
   const id=url?await hash(url):null;
   if(action==='unsubscribe')await env.DB.batch([
    env.DB.prepare('DELETE FROM portal_devices WHERE id=? AND EXISTS(SELECT 1 FROM devices WHERE id=? AND alias=?)').bind(id,id,record.alias),
    env.DB.prepare('DELETE FROM devices WHERE id=? AND alias=?').bind(id,record.alias)
   ]);
   if(action==='subscribe'){
    if(!transport?.ready(env))fail('Mitteilungsdienst noch nicht eingerichtet.',503);
    const old=await env.DB.prepare('SELECT alias FROM devices WHERE id=?').bind(id).first();
    if(old&&old.alias!==record.alias)fail('Auf diesem Gerät zuerst die Mitteilungen des anderen Mitglieds deaktivieren.');
    const result=await env.DB.prepare('INSERT INTO devices(id,alias,revision,endpoint) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM accounts WHERE alias=? AND revision=?) AND ((SELECT COUNT(*) FROM devices WHERE alias=?)<5 OR EXISTS(SELECT 1 FROM devices WHERE id=? AND alias=?)) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision WHERE devices.alias=excluded.alias').bind(id,record.alias,record.revision,url,record.alias,record.revision,record.alias,id,record.alias).run();
    if(!result.meta.changes)fail('Maximal fünf Geräte pro Mitglied.');
    await env.DB.prepare('INSERT OR IGNORE INTO portal_devices(id) SELECT ? WHERE EXISTS(SELECT 1 FROM devices WHERE id=? AND alias=? AND revision=?)').bind(id,id,record.alias,record.revision).run();
   }
   const registered=!!(id&&await env.DB.prepare('SELECT id FROM devices WHERE id=? AND alias=? AND revision=?').bind(id,record.alias,record.revision).first());
   return {ok:true,ready:!!transport?.ready(env),registered};
  }
  if(path==='/portal/push-devices'){
   const deviceURL=data.endpoint===undefined?null:endpoint(data.endpoint);
   if(data.reset!==undefined&&typeof data.reset!=='boolean')fail('Ungültige Geräteaktion.',400);
   if(data.reset===true)await env.DB.batch([
    env.DB.prepare('DELETE FROM portal_devices WHERE id IN (SELECT id FROM devices WHERE alias=?) AND EXISTS(SELECT 1 FROM accounts WHERE alias=? AND revision=?)').bind(record.alias,record.alias,record.revision),
    env.DB.prepare('DELETE FROM devices WHERE alias=? AND EXISTS(SELECT 1 FROM accounts WHERE alias=? AND revision=?)').bind(record.alias,record.alias,record.revision)
   ]);
   const count=(await env.DB.prepare('SELECT COUNT(*) n FROM devices WHERE alias=?').bind(record.alias).first()).n;
   const registered=deviceURL?!!await env.DB.prepare('SELECT id FROM devices WHERE alias=? AND revision=? AND endpoint=?').bind(record.alias,record.revision,deviceURL).first():false;
   const renewable=deviceURL?!!await env.DB.prepare('SELECT id FROM devices WHERE alias=? AND endpoint=?').bind(record.alias,deviceURL).first():false;
   return {ok:true,count,limit:5,registered,renewable};
  }
  if(path==='/portal/subscribe'||path==='/portal/unsubscribe'){
   const url=endpoint(data.endpoint),id=await hash(url);if(path.endsWith('/unsubscribe')){await env.DB.prepare('DELETE FROM devices WHERE id=? AND alias=?').bind(id,data.alias).run();return {ok:true};}
   const old=await env.DB.prepare('SELECT alias FROM devices WHERE id=?').bind(id).first();if(old&&old.alias!==data.alias)fail('Auf diesem Handy zuerst die Erinnerungen des anderen Mitglieds deaktivieren.');
   const saved=await env.DB.prepare('INSERT INTO devices(id,alias,revision,endpoint) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM accounts WHERE alias=? AND revision=?) AND ((SELECT COUNT(*) FROM devices WHERE alias=?)<5 OR EXISTS(SELECT 1 FROM devices WHERE id=? AND alias=?)) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision WHERE devices.alias=excluded.alias').bind(id,data.alias,data.revision,url,data.alias,data.revision,data.alias,id,data.alias).run();if(!saved.meta.changes)fail('Maximal fünf Geräte pro Mitglied.');await env.DB.prepare('INSERT OR IGNORE INTO portal_devices(id) SELECT ? WHERE EXISTS(SELECT 1 FROM devices WHERE id=? AND alias=? AND revision=?)').bind(id,id,record.alias,record.revision).run();return {ok:true};
  }
  if(path==='/portal/notification'){
   const row=await env.DB.prepare("SELECT * FROM portal_sends WHERE member=? AND status IN ('pending','accepted') AND created_at>? ORDER BY created_at DESC LIMIT 1").bind(record.memberId,Date.now()-DAY).first();if(!row)return {event:null};const value=await open(env,row,'portal-send:'+row.id),cal=await decorate(env,await calendar(env)),event=cal.events.find(e=>e.id===value.event.id&&!e.completedAt&&e.approved&&e.kind==='probe'&&visibleEvent(e)&&(guest?guestRecipient(e,record.memberId):isRecipient(e,record.memberId)));
   return {event:event&&event.start>Date.now()&&(await replyFor(env,event.id,record.memberId)).status!=='excused'?memberEvent(event):null};
  }
  // A manual administration reload must bypass the saved snapshot. Normal and
  // annual imports share the same in-flight Google download via sourceProjection.
  // Optional colours run in the background for administration reads as well.
  const cal=await decorate(env,await (path==='/admin/portal/list'&&data.force===true?calendar(env,true):['/portal/list','/admin/portal/list','/portal/reply','/portal/overview','/portal/widget-status','/admin/portal/replies'].includes(path)?cachedCalendar(env,15*60*1000,path==='/portal/list',ctx):calendar(env)),undefined,ctx,path!=='/portal/reply'&&path!=='/portal/widget-status',path==='/portal/list');
  if(path==='/admin/portal/complete')return completeAttendance(env,data,cal);
  if(path==='/admin/portal/display')return saveCalendarDisplay(env,data,cal,roster);
  if(path==='/admin/portal/classify')return classify(env,data,cal,roster);
  if(path==='/portal/list'){
   const ownBirthday=!guest&&cal.events.some(e=>e.kind==='birthday'&&e.memberId===record.memberId&&berlinDay(e.start)===berlinDay(Date.now())),birthdayRow=ownBirthday?await env.DB.prepare('SELECT * FROM portal_birthdays WHERE member=? AND year=?').bind(record.memberId,Number(berlinDay(Date.now()).slice(0,4))).first():null,birthday=ownBirthday?{today:true,awarded:!!birthdayRow,awardUnits:birthdayRow?(await open(env,birthdayRow,'birthday:'+record.memberId+':'+berlinDay(Date.now()).slice(0,4))).awardUnits:(await birthdayPolicy(env)).value.awardUnits}:null;const replies=(await env.DB.prepare('SELECT * FROM portal_replies WHERE member=?').bind(record.memberId).all()).results,map=new Map();for(const row of replies)map.set(row.event,{status:(await open(env,row,'portal-reply:'+row.event+':'+record.memberId)).status,version:row.version,updatedAt:row.updated_at||null});const requestedId=typeof data.eventId==='string'&&/^[A-Za-z0-9_-]{43}$/.test(data.eventId)?data.eventId:null;const requestedEvent=requestedId?cal.events.find(e=>e.id===requestedId):null;const eventLinkStatus=!requestedId?null:!requestedEvent?.completedAt&&requestedEvent?.approved&&requestedEvent.kind==='probe'&&requestedEvent.end>Date.now()?(visibleEvent(requestedEvent)?null:'not-relevant'):'unavailable';const now=Date.now(),events=cal.events.filter(e=>!e.completedAt&&e.approved&&e.kind==='probe'&&e.end>now&&visibleEvent(e));
   const participation=await eventParticipation(env,events,roster,now,{memberId:record.memberId,includeCounts:true,personalSource:m.source});
   const {yearLegendColors,...listCalendar}=cal;
   const result={...listCalendar,eventLinkStatus,memberName:roster?.members.find(m=>m.id===record.memberId)?.name||'',uncertainReplies:true,birthday:guest?null:birthday,fitnessTrainer:guest,leader,events:events.map(event=>{
    const stats=participation.get(event.id),recipient=isRecipient(event,record.memberId),organizes=event.organizerId===record.memberId,manage=canManage(event);
    const showCount=recipient||organizes||manage;
    const showParticipation=hasParticipationRules(event)&&(!stats.minimum||showCount);
    const calendarAccentColors=[...new Set(g.CalendarPresentation.yearGroupStyles(event.yearGroups,false,event.yearGroupColors,yearLegendColors).map(group=>group.color))];
    return {...memberEvent(event,record.memberId),calendarAccentColors,...(showCount?{confirmedCount:stats.confirmed}:{}),
     ...(showParticipation?{participation:stats}:{}),canReply:recipient&&stats.state!=='cancelled',canManage:manage,
     calendarManaged:false,calendarLinkOnly:true,...(recipient&&map.get(event.id)||{status:'open',version:0})};
   })};
   if(data.widget===true){const upcoming=g.CalendarPresentation.widgetEvents(result.events);result.widgetReply=await widgetGrant(env,auth,upcoming);}
   return result;
  }
  if(path==='/admin/portal/list')return {...cal,attendanceModeVersion:1,calendarLinkOnly:true,googleInstructionVersion:1,recipientFeatureVersion:2,locationVersion:1,clothingVersion:1,attendanceTypeVersion:1,staffingVersion:1};
  const event=cal.events.find(e=>e.id===data.eventId&&(!e.completedAt&&e.approved&&e.kind==='probe')&&(admin||visibleEvent?.(e)));if(!event)fail('Termin wurde abgesagt oder ist nicht mehr im Kalender.',404);
  if(path==='/portal/widget-status'){
   if(cal.stale)fail('Kalenderstand veraltet. Bitte H₂O öffnen.',503);
   const participant=isRecipient(event,record.memberId);
   return {ok:true,...(participant?await replyFor(env,event.id,record.memberId):{status:'open',version:0}),reminded:participant&&!!event.remindedAt,canReply:participant};
  }
  if(path==='/portal/staffing-swap'){
   if(!leader)fail('Nur Gruppenführer können Plätze tauschen.',403);
   if(cal.stale)fail('Kalenderstand veraltet. Bitte erneut laden.',503);
   const current=(await eventParticipation(env,[event],roster,Date.now(),{includeSeatPlan:true})).get(event.id);
   const proposal=await seatPlan(env,m.source,event,current?.seatInput,{change:data,editable:event.end>Date.now(),memberId:record.memberId});
   if(!proposal)fail('Für diesen Termin gibt es keine tauschbare Fahrzeugbesetzung.',409);
   const {ownRole,...staffingProposal}=proposal;
   return {staffingProposal,ownRole};
  }
  if(path==='/admin/portal/staffing-plan'){
   if(cal.stale)fail('Kalenderstand veraltet. Bitte erneut laden.',503);
   const current=(await eventParticipation(env,[event],roster,Date.now(),{includeSeatPlan:true})).get(event.id);
   const plan=await seatPlan(env,m.source,event,current?.seatInput,{station:true});
   return {eventId:event.id,plan};
  }
  if(path==='/portal/overview'){
   if(!canManage(event))fail('Diese Übersicht ist nur für Gruppenführer und zugeordnete Fitnesstrainer freigegeben.',403);
   const rows=(await env.DB.prepare('SELECT * FROM portal_replies WHERE event=?').bind(event.id).all()).results,replies=new Map();for(const row of rows)replies.set(row.member,{status:(await open(env,row,'portal-reply:'+event.id+':'+row.member)).status,updatedAt:row.updated_at});
   const grouped=!guest&&event.sessionType!=='Fitness'&&!['Fitness','Veranstaltung'].includes(event.attendanceType)&&roster.replyFunctionsVersion===1,pendingIds=new Set(pendingReplyMembers(event,roster).map(m=>m.id)),recipients=roster.members.filter(m=>isRecipient(event,m.id)&&((replies.get(m.id)?.status||'open')!=='open'||pendingIds.has(m.id))),breathing=new Set(),confirmedBreathing=new Set(),now=Date.now(),limit=now-7*DAY;
   // Only the remaining accepted AGT candidates need an assessment. Medical details stay server-side.
   const candidates=grouped&&roster.agtSource==='member-checkbox'?recipients.filter(m=>replies.get(m.id)?.status==='yes'&&!m.leader&&!m.replyRoles?.includes('Maschinist')&&m.agt===true&&!m.ageDepartment&&!m.fitnessTrainer):[];
   if(candidates.length){
    const evidenceRows=await g.PortalEvidence.rows(env),approvals=await g.PortalEvidence.consents(env);
    for(const member of candidates){
     breathing.add(member.id);
     if(roster.updatedAt<limit||!member.evidenceUpdatedAt||member.evidenceUpdatedAt<limit||!approvals.get(member.id)?.granted)continue;
     const merged=await g.PortalEvidence.view(env,member,roster,evidenceRows),assessment=merged.evidence&&g.MemberEvidence.assess(merged.evidence,now).find(group=>group.title==='Atemschutz');
     if(assessment&&['valid','soon'].includes(assessment.status))confirmedBreathing.add(member.id);
    }
    const latest=await g.PortalEvidence.consents(env);
    for(const id of confirmedBreathing)if(!latest.get(id)?.granted||latest.get(id).version!==approvals.get(id).version)confirmedBreathing.delete(id);
   }
   const calculated=(await eventParticipation(env,[event],roster,now,{includeProposal:leader,includeSeatPlan:leader})).get(event.id);
   const {proposal,seatInput,...participation}=calculated||{};
   const planned=seatInput?await seatPlan(env,m.source,event,seatInput,{editable:!cal.stale&&event.end>now}):null;
   return {event:{...memberEvent(event),...(calculated?{participation}:{})},...((planned||proposal)?{staffingProposal:planned||proposal}:{}),stale:cal.stale,functionsVersion:grouped?2:0,members:recipients.map(m=>{const reply=replies.get(m.id),status=reply?.status||'open',updatedAt=reply?.updatedAt;return {name:m.name,status,...(status!=='open'&&Number.isSafeInteger(updatedAt)&&updatedAt>0?{updatedAt}:{}),...(status==='yes'&&grouped?{functions:m.leader?['GF']:m.replyRoles?.includes('Maschinist')?['Maschinist']:breathing.has(m.id)?['AGT']:[],...(breathing.has(m.id)?{breathingNeedsCheck:!confirmedBreathing.has(m.id)}:{})}:{})};})};
  }
  if(path==='/admin/portal/replies'){
   const rows=(await env.DB.prepare('SELECT * FROM portal_replies WHERE event=?').bind(event.id).all()).results,replies=[];for(const row of rows)if(isRecipient(event,row.member))replies.push({memberId:row.member,...await open(env,row,'portal-reply:'+row.event+':'+row.member)});return {event,replies,pendingReplyMemberIds:pendingReplyMembers(event,roster).map(m=>m.id),stale:cal.stale,fetchedAt:cal.fetchedAt};
  }
  if(cal.stale)fail('Kalender konnte nicht aktuell geprüft werden. Bitte später erneut versuchen.',503);
  if(event.start<=Date.now())fail('Der Termin hat bereits begonnen. Änderungen bitte am Gerätehaus-iPad erfassen.');
  if(path==='/portal/remind'){
   if(!canManage(event))fail('Erinnerungen sind nur für Gruppenführer und zugeordnete Fitnesstrainer freigegeben.',403);
   if(!REV.test(data.requestId||''))fail('Ungültige Versandkennung.',400);
   return send(env,event,data.requestId);
  }
  if(path==='/admin/portal/remind'){
   if(!REV.test(data.requestId||''))fail('Ungültige Versandkennung.',400);return send(env,event,data.requestId);
  }
  if(path==='/portal/reply'){
   if(!isRecipient(event,record.memberId))fail('Dieser Termin betrifft dich nicht.',403);
   if(!['yes','excused','maybe','open'].includes(data.status)||!REV.test(data.requestId||'')||!Number.isSafeInteger(data.expectedVersion)||data.expectedVersion<0)fail('Ungültige Rückmeldung.',400);
   const replyResult=async(status,version,updatedAt)=>{
    const participation=(await eventParticipation(env,[event],roster,Date.now(),{memberId:event.minimumParticipation||status==='yes'?record.memberId:undefined,includeCounts:true,personalSource:m.source})).get(event.id);
    return {ok:true,status,version,updatedAt,confirmedCount:participation.confirmed,...(hasParticipationRules(event)?{participation}:{})};
   };
   const old=await env.DB.prepare('SELECT * FROM portal_replies WHERE event=? AND member=?').bind(event.id,record.memberId).first(),previous=await open(env,old,'portal-reply:'+event.id+':'+record.memberId);
   if(previous?.requestId===data.requestId){if(previous.status!==data.status)fail('Vorgangsnummer wurde bereits anders verwendet.');return replyResult(previous.status,old.version,old.updated_at||null);}
   if((old?.version||0)!==data.expectedVersion){
    const error=Object.assign(Error('Deine Rückmeldung wurde inzwischen geändert. Bitte aktualisieren.'),{status:409});
    // Only the already-authorized widget reply receives its own current answer.
    // No new grant, session, calendar lifetime or write is issued by recovery.
    if(record.widgetSession)error.widgetReply={status:previous?.status||'open',version:old?.version||0};
    throw error;
   }
   const updatedAt=Date.now();
   if(event.minimumParticipation&&updatedAt>=event.start)fail('Die Rückmeldefrist für diesen Fitnesstermin ist abgelaufen.');
   const payload=await L.seal(env,{status:data.status,source:'h2o',requestId:data.requestId,updatedAt},'portal-reply:'+event.id+':'+record.memberId);
   const guard='EXISTS(SELECT 1 FROM accounts WHERE alias=? AND revision=?)'+(record.widgetSession?' AND EXISTS(SELECT 1 FROM portal_identity_sessions WHERE token_hash=? AND expires_at>?)':''),proof=[record.alias,record.revision,...(record.widgetSession?[record.widgetSession,Date.now()]:[])];
   const save=(condition,bindings)=>old
    ?env.DB.prepare('UPDATE portal_replies SET payload=?,updated_at=?,version=version+1 WHERE event=? AND member=? AND version=? AND '+condition).bind(payload,updatedAt,event.id,record.memberId,old.version,...bindings).run()
    :env.DB.prepare('INSERT OR IGNORE INTO portal_replies(event,member,payload,updated_at) SELECT ?,?,?,? WHERE '+condition).bind(event.id,record.memberId,payload,updatedAt,...bindings).run();
   if(event.maximumParticipation&&data.status==='yes'&&previous?.status!=='yes'){
    const groups=await audienceGroups(env);
    if(groups.version!==cal.groupsVersion)fail('Die Fitnessgruppe wurde geändert. Bitte aktualisieren.',409);
    const trainers=fitnessTrainers(groups.groups);
    const groupGuard=guard+' AND COALESCE((SELECT version FROM portal_groups WHERE id=1),0)=?';
    if(trainers.has(record.memberId)){
     if((await save(groupGuard,[...proof,groups.version])).meta.changes)return replyResult(data.status,data.expectedVersion+1,updatedAt);
    }else{
     const capacityGuard=groupGuard+' AND (SELECT COUNT(*) FROM portal_replies WHERE event=?)=?'
      +' AND NOT EXISTS(SELECT 1 FROM json_each(?) snapshot LEFT JOIN portal_replies current ON current.event=? AND current.member=snapshot.key AND current.version=snapshot.value WHERE current.member IS NULL)';
     for(let attempt=0;attempt<3;attempt++){
      const snapshot=await fitnessCapacityGuard(env,event,roster,trainers);
      const result=await save(capacityGuard,[...proof,groups.version,event.id,snapshot.count,snapshot.versions,event.id]);
      if(result.meta.changes)return replyResult(data.status,data.expectedVersion+1,updatedAt);
      const current=await replyFor(env,event.id,record.memberId);
      if(current.version!==data.expectedVersion)break;
     }
    }
   }else if((await save(guard,proof)).meta.changes)return replyResult(data.status,data.expectedVersion+1,updatedAt);
   fail('Rückmeldung wurde gleichzeitig geändert. Bitte aktualisieren.');
  }
  fail('Nicht gefunden.',404);
 }
 // Use the synchronized snapshot for reads and replies with the same freshness limit.
 // Member reads return the saved snapshot while waitUntil refreshes Google.
 // Without an execution context, preserve the synchronous refresh fallback.
 // Reply and overview requests never wait for Google.
 async function cachedCalendar(env,maxAgeMs=15*60*1000,refreshExpired=false,ctx){
  const c=await config(env);
  if(!c)return {configured:false,events:[],fetchedAt:null,stale:true};
  const row=await env.DB.prepare('SELECT * FROM portal_calendar WHERE id=1').first();
  if(!row)return calendar(env,false,c);
  const snapshot=await open(env,row,'portal-calendar');if((snapshot?.sourceRevision||'')!==sourceRevision(c))return calendar(env,true,c);
  // Refresh personal appointments after one minute; retain the independent
  // fifteen-minute safety limit used by replies during an upstream outage.
  if(refreshExpired&&(!row.fetched_at||row.fetched_at<Date.now()-60000)){
   if(ctx?.waitUntil)ctx.waitUntil(calendar(env,false,c).catch(()=>{}));
   else{const fresh=await calendar(env,false,c);if(!fresh.stale)return fresh;}
  }
  return {...await open(env,row,'portal-calendar'),configured:true,fetchedAt:row.fetched_at,
   stale:!row.fetched_at||row.fetched_at<Date.now()-maxAgeMs};
 }
 async function personalCalendar(env,record){
  const roster=await open(env,await env.DB.prepare('SELECT * FROM portal_roster WHERE id=1').first(),'portal-roster');
  if(!roster?.members?.some(person=>person.id===record.memberId))fail('Dieser Portalzugang ist nicht mehr freigegeben.',403);
  const {visible}=await fitnessAccess(env,roster,record.memberId);
  const cal=await decorate(env,await calendar(env));
  if(!cal.configured||cal.stale)fail('Kalender derzeit nicht erreichbar. Bitte später erneut versuchen.',503);
  return {fetchedAt:cal.fetchedAt,events:cal.events.filter(e=>!e.completedAt&&e.kind==='probe'&&e.approved&&e.end>Date.now()&&visible(e)).map(e=>memberEvent(e,record.memberId))};
 }
 async function publicCalendar(env,year=null){
  if(year!==null&&(!Number.isInteger(year)||year<2000||year>2100))fail('Bitte ein Jahr von 2000 bis 2100 wählen.',400);
  await ready(env);
  const hidden=()=>({configured:true,private:true,fetchedAt:null,stale:false,...(year===null?{}:{year}),events:[]});
  if((await config(env))?.privateCalendarUrl)return hidden();
  const cal=year===null?await decorate(env,await cachedCalendar(env)):await yearCalendar(env,year);
  if((await config(env))?.privateCalendarUrl)return hidden();
  // Show all approved probe dates, including selected-member appointments. Never expose the recipient list, member names, birthdays, replies, or the private iCal URL.
  return {configured:cal.configured===true,fetchedAt:cal.fetchedAt||null,stale:cal.stale===true,
   ...(year===null?{}:{year}),events:cal.events.filter(e=>e.approved===true&&e.kind==='probe'&&(year!==null||e.end>Date.now())).map(e=>({
    id:e.id,title:e.sessionType==='Probe'?'Probe':'Sonderprobe',start:e.start,end:e.end,
    allDay:e.allDay===true,sessionType:['Fitness','Veranstaltung'].includes(e.attendanceType)?e.attendanceType:e.sessionType==='Probe'?'Probe':'Sonderprobe',attendanceType:e.attendanceType,kind:'probe',approved:true,
    audienceRestricted:Array.isArray(e.recipientIds)
   }))};
 }
 g.PortalService={groupData,personalCalendar,calendar,config,assertMember,assertAlias,route,scheduled,ready,calendarURL,projection,send,decorate,awardBirthdays,publicCalendar};
})(globalThis);
