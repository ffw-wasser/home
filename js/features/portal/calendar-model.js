/* RFC 5545 calendar projection. Identity follows UID / original recurrence, never title. */
(function(g){
 'use strict';
 let berlinFormatter;
 function parse(raw,now=Date.now(),range=null){
  if(typeof raw!=='string'||raw.length>2000000||!raw.trimStart().startsWith('BEGIN:VCALENDAR'))throw Error('Keine gültige iCal-Kalenderdatei.');
  const I=g.ICAL,root=new I.Component(I.parse(raw)),from=range?.from??now-366*86400000,to=range?.to??now+370*86400000,events=[],groups=new Map();let steps=0;
  if(!Number.isFinite(from)||!Number.isFinite(to)||to<=from||to-from>740*86400000)throw Error('Ungültiger Kalenderzeitraum.');
  I.TimezoneService.reset();
  for(const c of root.getAllSubcomponents('vtimezone'))I.TimezoneService.register(new I.Timezone(c));
  const components=root.getAllSubcomponents('vevent');if(components.length>10000)throw Error('Der Kalender enthält zu viele Einträge.');
  for(const c of components){const uid=c.getFirstPropertyValue('uid');if(!uid)throw Error('Kalendereintrag ohne feste Kennung.');if(!groups.has(uid))groups.set(uid,[]);groups.get(uid).push(c);}
  const localTimes=new Map(),wallTime=t=>Date.UTC(t.year,t.month-1,t.day,t.hour||0,t.minute||0,t.second||0);
  const timestamp=t=>{
   if(t.zone===I.Timezone.localTimezone){
    // Floating/date-only Google entries use the brigade's Berlin timezone.
    const wall=wallTime(t);if(localTimes.has(wall))return localTimes.get(wall);let guess=wall;
    berlinFormatter??=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
    for(let i=0;i<3;i++){const parts=berlinFormatter.formatToParts(new Date(guess)),v=Object.fromEntries(parts.map(p=>[p.type,p.value])),next=wall-(Date.UTC(+v.year,+v.month-1,+v.day,+v.hour,+v.minute,+v.second)-guess);if(next===guess)break;guess=next;}localTimes.set(wall,guess);return guess;
   }
   return t.toJSDate().getTime();
  };
  function add(uid,event,original,start,end,recurring){
   if(event.component.getFirstPropertyValue('status')==='CANCELLED')return;
   // Berlin floating dates cannot cross more than a day relative to UTC.
   // Reject old series instances before doing any timezone formatting.
   if(start.zone===I.Timezone.localTimezone&&end.zone===I.Timezone.localTimezone&&(wallTime(end)<from-86400000||wallTime(start)>to+86400000))return;
   const ms=timestamp(start),finish=timestamp(end);if(!Number.isFinite(ms)||!Number.isFinite(finish))throw Error('Ungültige Terminzeit.');if((range?finish<=from:ms<from)||ms>=to)return;
   events.push({googleUid:uid,googleOccurrence:recurring?(original.isDate?original.toString():original.toUnixTime()*1000):null,seriesKey:uid,birthdayHint:/geburtstag|birthday|\bgeb\.|🎂/i.test(String(event.summary||'')+' '+String(event.component.getFirstPropertyValue('categories')||'')),key:uid+(recurring?'\n'+original.toString():''),description:g.CalendarPresentation?g.CalendarPresentation.plain(event.description):String(event.description||'').slice(0,4000),title:String(event.summary||'Termin').slice(0,240),location:String(event.location||'').slice(0,300),start:ms,end:finish,allDay:start.isDate});if(events.length>500)throw Error('Zu viele Termine im Vorschauzeitraum.');
  }
  for(const [uid,items] of groups){
   const main=items.find(c=>!c.hasProperty('recurrence-id'));
   if(!main){for(const c of items){const e=new I.Event(c);add(uid,e,e.recurrenceId,e.startDate,e.endDate,true);}continue;}
   const event=new I.Event(main),recurring=event.isRecurring();if(main.getFirstPropertyValue('status')==='CANCELLED')continue;
   for(const c of items.filter(c=>c!==main))event.relateException(new I.Event(c));
   if(!recurring){add(uid,event,event.startDate,event.startDate,event.endDate,false);continue;}
   let anchor;
   const rules=main.getAllProperties('rrule');
   // A simple unbounded annual date has the same anchor every year. Start near
   // the requested year instead of walking through decades of old birthdays.
   // Counts, complex rules, RDATEs and moved exceptions retain the full iterator.
   if(items.length===1&&event.startDate.isDate&&event.duration.toSeconds()>0&&event.duration.toSeconds()<=172800&&rules.length===1&&!main.hasProperty('rdate')){
    const rule=rules[0].getFirstValue(),start=event.startDate;
    if(rule.freq==='YEARLY'&&rule.interval===1&&!rule.count&&!Object.keys(rule.parts).length){
     let near=Math.max(start.year,new Date(from).getUTCFullYear()-2);
     if(start.month===2&&start.day===29)while(near>start.year&&new Date(Date.UTC(near,1,29)).getUTCMonth()!==1)near--;
     if(near>start.year){anchor=start.clone();anchor.year=near;}
    }
   }
   const it=event.iterator(anchor);let occurrence;while((occurrence=it.next())){
    if(++steps>50000)throw Error('Die Terminserie ist zu umfangreich. Bitte Kalender eingrenzen.');
    if(occurrence.zone===I.Timezone.localTimezone?wallTime(occurrence)>to+371*86400000:timestamp(occurrence)>to+370*86400000)break;
    const details=event.getOccurrenceDetails(occurrence);add(uid,details.item,occurrence,details.startDate,details.endDate,true);
   }
  }
  const unique=new Map(events.map(e=>[e.key,e]));return [...unique.values()].sort((a,b)=>a.start-b.start);
 }
 // Confirmed Google deletions override delayed calendar snapshots on this device.
 // Keep opaque IDs in memory only, scoped to the connected data folder.
 let deletionSource='',deleted=new Set();
 function rememberDeletion(id,source){if(typeof id!=='string'||!id||!source)return false;if(source!==deletionSource){deletionSource=source;deleted.clear();}deleted.add(id);return true;}
 function withoutDeleted(events,source){return source&&source===deletionSource?events.filter(event=>!deleted.has(event.id)):events;}
 function forgetDeletions(){deletionSource='';deleted.clear();}
 g.PortalCalendar={parse,rememberDeletion,withoutDeleted,forgetDeletions};
})(globalThis);

/* Audience rules are independent of calendar kind / attendance type. Shared by Worker and admin. */
(function(g){
 'use strict';
 const normalize=value=>String(value).toLocaleLowerCase('de').replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue').replace(/ß/g,'ss').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/ae/g,'a').replace(/oe/g,'o').replace(/ue/g,'u').replace(/[^a-z0-9]+/g,' ').trim();
 const DEFAULT_FITNESS_MAXIMUM=14;
 // A display preference only; existing Fitness groups default to hidden.
 const yearPlanVisible=group=>group.yearPlanVisible??(normalize(group.name)!=='fitness');
 const defaults=()=>[
  {id:'active',name:'Alle aktiven Mitglieder',keywords:['Probe'],source:'active',memberIds:[],enabled:true,general:true},
  {id:'agt',name:'Atemschutz',keywords:['Atemschutz','AGT','AS-Probe'],source:'agt',memberIds:[],enabled:true,general:false},
  {id:'gf',name:'Gruppenführer',keywords:['Gruppenführer','GF'],source:'leader',memberIds:[],enabled:true,general:false},
  {id:'committee',name:'Ausschuss',keywords:['Ausschuss','Ausschusssitzung'],source:'committee',memberIds:[],enabled:true,general:false},
  {id:'events',name:'Veranstaltung',keywords:['Veranstaltung'],source:'manual',memberIds:[],enabled:true,general:false},
  {id:'fitness',name:'Fitness',keywords:['Fitness'],source:'manual',memberIds:[],trainerIds:[],minimumParticipation:5,maximumParticipation:DEFAULT_FITNESS_MAXIMUM,enabled:true,general:false},
  {id:'age',name:'Alterskameraden',keywords:['Alterskameraden','Altersabteilung'],source:'age',memberIds:[],enabled:true,general:false}
 ];
 function validate(groups){
  const safe=(s,n)=>typeof s==='string'&&s.trim()&&s.length<=n&&!/[\x00-\x1f<>]/.test(s);
  if(!Array.isArray(groups)||groups.length>100)throw Error('Höchstens 100 Gruppen erlaubt.');
  const ids=new Set(),words=new Set(),names=new Set();let total=0;
  return groups.map(group=>{
   if(!group||!safe(group.id,80)||ids.has(group.id)||!safe(group.name,80)||names.has(normalize(group.name))||!['active','agt','leader','age','committee','manual'].includes(group.source)||typeof group.enabled!=='boolean'||typeof group.general!=='boolean'||!Array.isArray(group.keywords)||group.keywords.length>200||!Array.isArray(group.memberIds)||group.memberIds.length>500||group.memberIds.some(id=>!safe(id,200))||new Set(group.memberIds).size!==group.memberIds.length)throw Error('Gruppenname, Kennzeichen oder Mitgliederauswahl ungültig oder doppelt.');
   if(group.yearColor!==undefined&&group.yearColor!==null&&(typeof group.yearColor!=='string'||!/^#[0-9a-f]{6}$/i.test(group.yearColor)))throw Error('Ungültige Jahresplanfarbe der Gruppe.');
   if(group.yearAbbreviation!==undefined&&group.yearAbbreviation!==null&&(!safe(group.yearAbbreviation,16)||/\x7f/.test(group.yearAbbreviation)))throw Error('Jahresplankürzel: höchstens 16 Zeichen, ohne Sondersteuerzeichen.');
   if(group.yearPlanVisible!==undefined&&typeof group.yearPlanVisible!=='boolean')throw Error('Ungültige Jahresplan-Sichtbarkeit der Gruppe.');
   if(group.attendanceRequired!==undefined&&typeof group.attendanceRequired!=='boolean')throw Error('Ungültige Anwesenheitseinstellung der Gruppe.');
   if(group.trainerIds!==undefined&&(!Array.isArray(group.trainerIds)||group.trainerIds.length>50||new Set(group.trainerIds).size!==group.trainerIds.length||group.trainerIds.some(id=>!safe(id,200))))throw Error('Ungültige Fitnesstrainer-Zuordnung.');
   if(group.trainerIds?.length&&normalize(group.name)!=='fitness')throw Error('Fitnesstrainer sind ausschließlich der Fitnessgruppe zugeordnet.');
   if(group.minimumParticipation!==undefined&&(!Number.isInteger(group.minimumParticipation)||group.minimumParticipation<1||group.minimumParticipation>500))throw Error('Mindestteilnahme der Fitnessgruppe muss eine ganze Zahl von 1 bis 500 sein.');
   if(group.maximumParticipation!==undefined&&(!Number.isInteger(group.maximumParticipation)||group.maximumParticipation<(group.minimumParticipation??5)||group.maximumParticipation>500))throw Error('Die Höchstteilnahme muss eine ganze Zahl zwischen Mindestteilnahme und 500 sein.');
   ids.add(group.id);names.add(normalize(group.name));
   const keywords=group.keywords.map(word=>{const key=normalize(word);if(!safe(word,80)||!key||words.has(key))throw Error('Schlagwort ungültig oder mehrfach vergeben: '+String(word).slice(0,80));words.add(key);return word.trim();});
   total+=keywords.length;if(total>2000)throw Error('Höchstens 2000 Schlagwörter insgesamt erlaubt.');
   return {id:group.id,name:group.name.trim(),source:group.source,enabled:group.enabled,general:group.general,keywords,memberIds:[...group.memberIds],...(group.yearColor!==undefined?{yearColor:group.yearColor===null?null:group.yearColor.toUpperCase()}:{}),...(group.yearAbbreviation!==undefined?{yearAbbreviation:group.yearAbbreviation===null?null:group.yearAbbreviation.trim()}:{}),...(group.yearPlanVisible!==undefined?{yearPlanVisible:group.yearPlanVisible}:{}),...(group.attendanceRequired!==undefined?{attendanceRequired:group.attendanceRequired}:{}),...(group.trainerIds!==undefined?{trainerIds:[...group.trainerIds]}:{}),...(group.minimumParticipation!==undefined?{minimumParticipation:group.minimumParticipation}:{}),...(group.maximumParticipation!==undefined?{maximumParticipation:group.maximumParticipation}:{})};
  });
 }
 function members(group,roster){const selected=group.source==='manual'?new Set(group.memberIds):null;return (roster?.members||[]).filter(m=>group.source==='manual'?selected.has(m.id):m.fitnessTrainer===true?false:group.source==='agt'?m.agt===true:group.source==='leader'?m.leader===true:group.source==='committee'?m.committeeMember===true:group.source==='age'?m.ageDepartment===true:m.ageDepartment!==true).map(m=>m.id);}
 function selection(groupIds,includeIds,excludeIds,groups,roster){
  const valid=(ids,known)=>Array.isArray(ids)&&ids.length<=500&&new Set(ids).size===ids.length&&ids.every(id=>typeof id==='string'&&known.has(id));
  const enabled=new Map(groups.filter(group=>group.enabled).map(group=>[group.id,group])),people=new Set((roster?.members||[]).map(m=>m.id));
  if(!roster||!valid(groupIds,new Set(enabled.keys()))||!valid(includeIds,people)||!valid(excludeIds,people))throw Error('Gruppen oder Mitglieder wurden geändert. Bitte die Auswahl erneut prüfen.');
  const result=new Set(groupIds.flatMap(id=>members(enabled.get(id),roster)));for(const id of includeIds)result.add(id);for(const id of excludeIds)result.delete(id);
  return [...result];
 }
 function resolver(groups,roster){
  const index=new Map(),cache=new Map(),people=new Map(),fallback=(roster?.members||[]).filter(m=>m.ageDepartment!==true&&m.fitnessTrainer!==true).map(m=>m.id);let longest=1;
  const add=(word,group)=>{if(!index.has(word))index.set(word,new Set());index.get(word).add(group);};
  for(const group of groups){if(!group.enabled)continue;people.set(group.id,members(group,roster));for(const keyword of group.keywords){const key=normalize(keyword);add(key,group);longest=Math.max(longest,key.split(' ').length);
   if(!key.includes(' ')&&key.length>2)for(const word of [key+'probe',key+'ubung',key+'ausbildung','sonderprobe'+key,'probe'+key])add(word,group);
  }}
  return title=>{
   const normalized=normalize(title);if(cache.has(normalized))return cache.get(normalized);
   const words=normalized.split(' '),hits=new Set();
   for(let i=0;i<words.length;i++){let phrase='';for(let j=i;j<Math.min(words.length,i+longest);j++){phrase+=(j===i?'':' ')+words[j];for(const group of index.get(phrase)||[])hits.add(group);}}
   const specific=[...hits].filter(group=>!group.general),selected=specific.length?specific:[...hits];
   if(/(?:^| )fitness(?:$| )/.test(normalized)&&!selected.length){const result={recipientIds:[],groupIds:[]};cache.set(normalized,result);return result;}
   const result={recipientIds:[...new Set(selected.length?selected.flatMap(group=>people.get(group.id)):fallback)],groupIds:selected.map(group=>group.id)};cache.set(normalized,result);return result;
  };
 }
 function resolve(title,groups,roster){return resolver(groups,roster)(title);}
 g.PortalGroups={DEFAULT_FITNESS_MAXIMUM,normalize,defaults,validate,yearPlanVisible,members,selection,resolve,resolver};
})(globalThis);
