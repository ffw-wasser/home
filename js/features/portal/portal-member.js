/* Calendar replies are absolute, versioned choices. Failed writes are never shown as saved. */
(function(g){
 'use strict';const $=id=>document.getElementById('portal-'+id);let access=null,generation=0,busy=false,pending=null,timer=null,loaded=false,visible=false,deepLinkDone=false,linkedPaintReady=false,latestResult=null,staffingRevision=0,startupReplyRequest=null,agendaSignature=null,agendaTouch=false,agendaScrollAt=-Infinity,agendaGestureUntil=-Infinity;
 const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 const date=event=>eventIsToday(event)?'Heute · '+(event.allDay?'ganztägig':new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit'}).format(new Date(event.start))+' Uhr'):new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',weekday:'long',day:'2-digit',month:'2-digit',year:'numeric',...(event.allDay?{}:{hour:'2-digit',minute:'2-digit'})}).format(new Date(event.start))+(event.allDay?' · ganztägig':' Uhr');
 function eventIsToday(event){return calendarDay(event.start)===calendarDay(Date.now());}
 // Anchor Berlin calendar dates at UTC noon so weeks stay stable across DST changes.
 function calendarDay(stamp){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(stamp));}
 const agendaDayLength=86400000;
 const agendaNoon=day=>Date.parse(day+'T12:00:00Z');
 const agendaDateFormat=new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',dateStyle:'full'});
 const agendaMonthFormat=new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',month:'long',year:'numeric'});
 const agendaWeekdayFormat=new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',weekday:'short'});
 const agendaClockFormat=new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit'});
 function agendaStatus(event){
  if(event.participation?.state==='cancelled')return ['info','Abgesagt'];
  if(event.observerOnly&&!event.organizes)return ['info','Nur zur Information'];
  if(event.organizes)return ['info','Du organisierst'];
  if(event.status==='yes')return ['yes','✓ Dabei'];
  if(event.status==='excused')return ['excused','Absage'];
  if(event.status==='maybe')return ['maybe','Unsicher'];
  if(event.start<=Date.now()&&!event.observerOnly)return ['info','Rückmeldung geschlossen'];
  if(event.canReply===false)return ['info',''];
  return ['open','Rückmeldung offen'];
 }
 function paintAgendaStatus(target,event,result){
  if(!target)return;
  const [state,label]=agendaStatus(event);
  target.dataset.state=state;
  target.textContent=label;
  target.hidden=!label;
  if(target.dataset.replyCycle){
   target.dataset.locked=String(result.stale===true||state==='info');
   if(state==='open')target.textContent='Antwort wählen';
   target.setAttribute('aria-controls',target.dataset.firstReply);
   if(!target.hasAttribute('aria-expanded'))target.setAttribute('aria-expanded','false');
   target.setAttribute('aria-label',(state==='open'?'Antwort wählen':label+' – Rückmeldung ändern')+': '+eventTopic(event));
  }
 }
 function paintAgendaCount(target,event){
  const count=event.confirmedCount;
  target.hidden=!Number.isSafeInteger(count)||count<0;
  target.textContent=target.hidden?'':count+(count===1?' Zusage':' Zusagen');
  if(target.tagName==='BUTTON'){
   target.setAttribute('aria-label',target.textContent+' – Rückmeldungen ansehen: '+eventTopic(event));
   const ns='http://www.w3.org/2000/svg',icon=document.createElementNS?.(ns,'svg');
   if(icon){icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');icon.setAttribute('class','portal-agenda-count-symbol');const path=document.createElementNS(ns,'path');path.setAttribute('d','M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75');const circle=document.createElementNS(ns,'circle');circle.setAttribute('cx','9');circle.setAttribute('cy','7');circle.setAttribute('r','4');icon.append(path,circle);target.prepend(icon);}
  }
 }
 function setFirstReply(entry,open){
  const chooser=entry.querySelector('.portal-agenda-first-reply'),trigger=entry.querySelector('.portal-agenda-status');
  if(!chooser||!trigger)return;
  chooser.hidden=!open;
  trigger.setAttribute('aria-expanded',String(open));
 }
 function confirmAgendaReplyHaptic(status){
  if(document.hidden||!['yes','excused'].includes(status))return;
  try{g.webkit?.messageHandlers?.h2oHaptics?.postMessage({action:'threshold'});}catch{}
 }
 function agendaIcon(kind){
  const paths={clock:['M12 6v6l4 2'],place:['M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0z','M12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'],shirt:['M8 3 3 6l-2 5 5 2v8h12v-8l5-2-2-5-5-3a4 4 0 0 1-8 0z'],calendar:['M4 5h16v16H4z','M8 3v4m8-4v4M4 10h16m-8 3v5m-2.5-2.5h5']};
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS?.(ns,'svg');
  if(!svg)return node('span','');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('class','portal-agenda-line-icon');
  if(kind==='clock'){const circle=document.createElementNS(ns,'circle');circle.setAttribute('cx','12');circle.setAttribute('cy','12');circle.setAttribute('r','9');svg.append(circle);}
  for(const d of paths[kind]){const p=document.createElementNS(ns,'path');p.setAttribute('d',d);svg.append(p);}
  return svg;
 }
 function agendaEntry(event,card,result,{featured,date}){
  const entry=node('div');
  entry.className=featured?'portal-agenda-entry portal-agenda-featured':'portal-agenda-entry';
  entry.dataset.eventId=event.id;
  // Use only validated presentation colours; reply states keep their own colours.
  const accents=[...new Set((Array.isArray(event.calendarAccentColors)?event.calendarAccentColors:[]).filter(color=>typeof color==='string'&&/^#[0-9a-f]{6}$/i.test(color)).map(color=>color.toUpperCase()))];
  if(accents.length){entry.style?.setProperty('--agenda-group-accent',accents[0]);if(accents.length>1){entry.dataset.groupColors='multiple';entry.style?.setProperty('--agenda-group-stripe','linear-gradient(to right,'+accents.map((color,i)=>color+' '+(i*100/accents.length)+'% '+((i+1)*100/accents.length)+'%').join(', ')+')');}}
  const summary=node('div');
  summary.className='portal-agenda-summary';
  const content=node('span');
  content.className='portal-agenda-content';
  const clock=event.allDay?'Ganztägig':agendaClockFormat.format(event.start)+' Uhr';
  const topic=node('strong',eventTopic(event));
  topic.className='portal-agenda-topic';
  const currentEvent=()=>latestResult?.events?.find(e=>e.id===event.id);
  const canCycle=event.canReply!==false&&event.start>Date.now()&&agendaStatus(event)[0]!=='info';
  const canOverview=event.canManage===true||result.leader;
  const response=node('span'),status=node(canCycle?'button':'span'),count=node(canOverview?'button':'span');
  if(canOverview){count.type='button';count.setAttribute('aria-haspopup','dialog');count.onclick=()=>{const current=latestResult?.events?.find(e=>e.id===event.id);if(current&&(current.canManage===true||latestResult.leader))showOverview(current,count);};}
  let chooser;
  if(canCycle){
   chooser=node('span');
   chooser.id=card.id+'-first-reply';chooser.hidden=true;
   chooser.className='portal-agenda-first-reply';chooser.setAttribute('role','group');
   chooser.setAttribute('aria-label','Deine Rückmeldung wählen');
   for(const [value,label] of [['yes','Dabei'],['excused','Absage'],['maybe','Unsicher']]){
    if(value==='maybe'&&!result.uncertainReplies)continue;
    const option=node('button',label);option.type='button';option.dataset.reply=value;
    option.dataset.locked=String(result.stale===true);
    option.dataset.full=String(value==='yes'&&event.status!=='yes'&&fitnessFull(event));
    option.setAttribute('aria-pressed',String(event.status===value));
    if(option.dataset.full==='true')option.textContent='Dabei (voll)';
    option.onclick=()=>{
     const current=currentEvent();
     if(busy||pending||!current||latestResult.stale||current.canReply===false||current.start<=Date.now()||agendaStatus(current)[0]==='info'||(value==='yes'&&current.status!=='yes'&&fitnessFull(current)))return;
     if(current.status===value){setFirstReply(entry,false);status.focus({preventScroll:true});return;}
     reply(current,value);
    };
    chooser.append(option);
   }
   status.type='button';
   status.dataset.replyCycle='true';status.dataset.firstReply=chooser.id;
   status.onclick=()=>{
    const current=currentEvent();if(busy||pending||!current||status.dataset.locked==='true'||latestResult.stale||current.canReply===false||current.start<=Date.now()||agendaStatus(current)[0]==='info')return;
    setFirstReply(entry,chooser.hidden);
   };
  }
  response.className='portal-agenda-response';
  status.className='portal-agenda-status';
  count.className='portal-agenda-confirmed';
  paintAgendaStatus(status,event,result);
  paintAgendaCount(count,event);
  response.append(status,count);
  if(chooser)response.append(chooser);
  if(canCycle){
   const feedback=node('span'),notice=node('span'),check=node('button','Erneut prüfen');
   feedback.className='portal-agenda-reply-feedback';feedback.hidden=true;
   notice.id=card.id+'-reply-feedback';
   status.setAttribute('aria-describedby',notice.id);
   check.type='button';check.className='portal-agenda-reply-retry';check.dataset.replyRetry='true';
   check.setAttribute('aria-describedby',notice.id);check.hidden=true;check.onclick=()=>retry();
   feedback.append(notice,check);response.append(feedback);
  }
  const meta=node('span');
  meta.className='portal-agenda-meta';
  const timing=node('time');
  timing.className='portal-agenda-timing';
  timing.dateTime=event.allDay?calendarDay(event.start):new Date(event.start).toISOString();
  const running=featured&&event.start<=Date.now();
  const calendar=node('button');calendar.append(agendaIcon('calendar'));
  calendar.type='button';calendar.className='portal-agenda-calendar';
  calendar.setAttribute('aria-label',(running?'Läuft bereits · ':'')+clock+' – Kalender öffnen');
  calendar.setAttribute('aria-haspopup','dialog');calendar.onclick=()=>{const current=currentEvent();if(current)g.H2OCalendar.show(current);};
  timing.append(agendaIcon('clock'),node('span',running?'Läuft bereits':clock));
  const place=node('span');place.append(agendaIcon('place'),node('span',event.location||'GH Wasser'));
  place.className='portal-agenda-place';
  meta.append(timing,place);
  const header=node('span');header.className='portal-agenda-card-header';
  if(date)header.append(date);
  const heading=node('span');heading.className='portal-agenda-card-heading';
  if(featured){const nextLabel=node('span','HEUTE · NÄCHSTER TERMIN');nextLabel.className='portal-agenda-next-label';heading.append(nextLabel);}
  heading.append(topic);header.append(heading,calendar);content.append(header,meta);
  const clothing=event.clothing==='Einsatz'?'Einsatzkleidung':event.clothing;
  const type=String(event.sessionType||'').trim();
  const showType=type&&type!==topic.textContent;
  if(clothing||showType){
   const details=node('span');
   details.className='portal-agenda-details';
   if(clothing){const label=node('span');label.className='portal-agenda-clothing';label.append(agendaIcon('shirt'),node('span',clothing));details.append(label);}
   if(showType){const label=node('span',type);label.className='portal-agenda-type';details.append(label);}
   content.append(details);
  }
  content.setAttribute('tabindex','-1');
  summary.append(content,response);
  entry.append(summary,card);
  card.hidden=true;
  const participation=card.querySelector('.portal-event-participation');
  if(participation){card.hidden=false;card.className+=' portal-agenda-extra';}
  if(canOverview&&count.hidden){count.hidden=false;count.textContent='Rückmeldungen';count.setAttribute('aria-label','Rückmeldungen ansehen: '+eventTopic(event));}
  return entry;
 }

 // Use the topic in cards and native widgets, preserving calendar and export titles.
 function eventTopic(event){
  const type=String(event.sessionType||'').trim(),raw=String(event.title||'').trim()||type||'Termin';
  const prefix={Probe:/^(?:Allgemeine\s+)?Probe(?:$|\s*[:·|–—-]\s*)/i,Sonderprobe:/^Sonderprobe(?=$|[\s:·|–—-])[\s:·|–—-]*/i,Unterricht:/^Unterricht(?=$|[\s:·|–—-])[\s:·|–—-]*/i,Veranstaltung:/^Veranstaltung(?=$|[\s:·|–—-])[\s:·|–—-]*/i}[type];
  let title=raw;if(prefix)while(prefix.test(title)){const next=title.replace(prefix,'').trim();if(!next){title=type;break;}title=next;}
  return title;
 }
 async function api(path,data={},options={}){if(!access)throw Error('Bitte den persönlichen Portalzugang öffnen.');const c=access,response=await fetch(c.origin+'/portal/'+path,{method:'POST',headers:{Authorization:'Bearer '+c.capability,'Content-Type':'application/json'},body:JSON.stringify({alias:c.alias,revision:c.revision,...data}),cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:options.signal||AbortSignal.timeout(path==='regulations/pdf'||path==='training/video'?65000:path==='reply'?12000:path==='year'?35000:25000)});if(path==='training/video'&&response.ok){if(response.headers.get('Content-Type')!=='video/mp4')throw Error('Keine Video-Antwort erhalten.');return response.blob();}if(path==='regulations/pdf'&&response.ok){if(!response.headers.get('Content-Type')?.startsWith('application/pdf'))throw Error('Keine PDF-Antwort erhalten.');return new Uint8Array(await response.arrayBuffer());}const value=await response.json();if(!response.ok&&[401,403].includes(response.status)){const session=globalThis.H2OIdentity?.session?.();if(access===c||!access&&session?.alias===c.alias&&session.revision===c.revision)syncNativeWidget(null);}if(!response.ok)throw Object.assign(Error(response.status===404&&value.error==='Nicht gefunden.'?'Das H₂O Portal wird noch eingerichtet. Bitte die Verwaltung informieren.':value.error||'Portal nicht erreichbar.'),{status:response.status});return value;}
 function controls(){
  if($('events'))for(const b of $('events').querySelectorAll('button')){
   if(b.dataset.reply||b.dataset.replyCycle){const locked=b.dataset.locked==='true'||b.dataset.full==='true';b.setAttribute('aria-disabled',String(busy||!!pending||locked));b.disabled=locked;}
   else if(b.dataset.replyRetry==='true')b.setAttribute('aria-disabled',String(busy));
  }
  if($('retry')){
   // The footer is a fallback only if the appointment card is no longer present.
   $('retry').hidden=!pending||!!document.getElementById('portal-event-'+pending.eventId);
   $('retry').disabled=busy;
  }
  if($('refresh'))$('refresh').disabled=busy||!!pending;
 }
 function replyFeedback(eventId,text,state){
  const card=document.getElementById('portal-event-'+eventId);if(!card)return;
  const entry=card.parentElement,uncertain=state==='uncertain';
  const compact=entry.querySelector('.portal-agenda-reply-feedback');
  if(state==='saving'){
   const previous=$('events').querySelectorAll('.portal-agenda-reply-feedback:not([hidden])');
   for(const feedback of previous)if(feedback!==compact){feedback.hidden=true;feedback.firstElementChild.textContent='';feedback.lastElementChild.hidden=true;}
  }
  card.setAttribute('aria-busy',String(busy));
  const status=card.querySelector('.portal-answer');if(status){status.textContent=text;status.setAttribute('role','status');status.setAttribute('aria-live','polite');}
  const keepDuringRetry=button=>state==='saving'&&!button.hidden;
  const setRetry=button=>{
   const hadFocus=button===document.activeElement;
   button.hidden=!uncertain&&!keepDuringRetry(button);
   button.setAttribute('aria-disabled',String(busy));
   if(hadFocus&&button.hidden){
    const cycle=entry.querySelector('[data-reply-cycle]');
    const next=cycle&&!cycle.disabled?cycle:entry.querySelector('.portal-agenda-content');
    next?.focus();
   }
  };
  if(compact){
   compact.hidden=false;compact.dataset.state=state;
   compact.firstElementChild.textContent={saving:'Speichert …',saved:'Gespeichert',uncertain:'Nicht bestätigt',failed:'Nicht gespeichert. Bitte aktualisieren.'}[state];
   setRetry(compact.lastElementChild);
  }
  let button=card.querySelector('[data-reply-retry]');
  if(uncertain&&!button&&!compact){button=node('button','Speicherung erneut prüfen');button.type='button';button.dataset.replyRetry='true';button.className='portal-reply-retry';button.onclick=retry;card.append(button);}
  if(button)setRetry(button);
 }
 function agendaNow(){return g.performance?.now?.()??Date.now();}
 function agendaMoving(){return !document.getElementById('portal-page-terms')?.hidden&&(agendaTouch||agendaNow()-agendaScrollAt<450);}
 function scheduledRefresh(){
  if(!visible||document.hidden)return;
  // Don't rebuild the agenda during a touch gesture or kinetic scrolling.
  if(agendaMoving()){timer=setTimeout(scheduledRefresh,500);return;}
  return refresh(undefined,{automatic:true});
 }
 function schedule(){clearTimeout(timer);if(visible&&!document.hidden&&(!document.getElementById('portal-page-terms')?.hidden||!document.getElementById('portal-page-evidence')?.hidden))timer=setTimeout(scheduledRefresh,startupReplyRequest&&Date.now()<startupReplyRequest.until?4000:60000);}
 const evidenceDate=(value,medical=false)=>!value?'':medical&&globalThis.MemberEvidence?.displayMonth?globalThis.MemberEvidence.displayMonth(value):new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date(value+'T12:00:00Z'));
 const evidenceOrder={expired:0,missing:1,soon:2,valid:3,covered:4,optional:5};
 const evidenceItemLabel={covered:'✓ Abgedeckt',optional:'Optional',valid:'✓ Gültig',soon:'! Bald fällig',expired:'× Abgelaufen',missing:'? Fehlt'};
 function evidenceText(item){if(item.status==='covered')return 'Eine gültige G26.3 ersetzt die zusätzliche G26.2.';if(item.status==='optional')return item.until?'Hinterlegte Gültigkeit: '+evidenceDate(item.until,true):'Kein zusätzlicher Nachweis erforderlich.';if(item.invalidFuture)return 'Kontrolldatum liegt in der Zukunft – bitte korrigieren lassen.';if(item.status==='missing')return item.label==='Führerscheinkontrolle'?'Kontrolle nicht hinterlegt':'Nachweis fehlt';return (item.status==='expired'?'Abgelaufen am ':item.label==='Führerscheinkontrolle'?'Nächste Kontrolle bis ':'Gültig bis ')+evidenceDate(item.until,item.label!=='Führerscheinkontrolle');}
 // Portal grouping only: keep the shared clearance assessment and stored expiry dates intact.
 function evidenceGroups(e,now=Date.now()){
  const E=g.MemberEvidence,groups=E.assess(e,now),today=E.day(now),breathing=groups.find(group=>group.title==='Atemschutz'),medical=groups.find(group=>group.title==='Feuerwehrmedizinische Eignung');
  const g263=e.breathing?e.breathing.g263:e.medical.g263,higher=g263&&g263>=today,required=e.breathing?'g263':higher?'g263':e.medical.g262?'g262':'g263';
  const original=breathing?breathing.items[0]:medical.items[0],items=['g262','g263'].map(key=>{
   const isRequired=key===required,covered=key==='g262'&&higher;
   return {field:key,label:key==='g262'?'G26.2 – ohne Belastungstest':'G26.3 – mit Belastungstest',until:key==='g263'?g263:e.medical.g262,status:isRequired?original.status:covered?'covered':'optional',description:key==='g262'&&e.breathing?'Für Atemschutz ist die G26.3 erforderlich.':'',substitution:isRequired?original.substitution:undefined};
  });
  // No recorded examination: G26.2 is the minimum for members without breathing duties.
  if(!e.breathing&&!e.medical.g262&&!e.medical.g263){items[0].status='missing';items[1].status='optional';}
  const result=[{title:'Ärztliche Untersuchung',items,status:original.status}];
  if(breathing)result.push({...breathing,items:breathing.items.slice(1).map((item,index)=>({...item,field:index===0?'instruction':'ffi',label:index===0?'Unterricht – Sicherheitsunterweisung':'FFI – FitFirefighterIndex',description:index===0?'Sicherheitsunterweisung bei der Feuerwehr Emmendingen · einmal jährlich.':'Atemschutzdurchgang bei der Feuerwehr Emmendingen / Übungsstrecke · einmal jährlich.'})),status:breathing.items.slice(1).some(i=>i.status==='expired')?'expired':breathing.items.slice(1).some(i=>i.status==='missing')?'missing':breathing.items.slice(1).some(i=>i.status==='soon')?'soon':'valid'});
  return result.concat(groups.filter(group=>group.title==='Führerscheinkontrolle').map(group=>({...group,items:group.items.map(item=>({...item,field:'driver'}))})));
 }
 function evidencePriority(groups,message=''){
  const box=$('priority'),content=$('priority-text');if(!box||!content)return;
  const issues=groups.flatMap(group=>group.items.filter(item=>['missing','expired','soon'].includes(item.status))).sort((a,b)=>(evidenceOrder[a.status]??3)-(evidenceOrder[b.status]??3));
  content.replaceChildren();
  for(const item of issues)content.append(node('p',item.label+': '+(item.status==='soon'?'Bald fällig · ':'')+evidenceText(item)));
  if(message)content.append(node('p',message));
  box.hidden=!issues.length&&!message;
  box.dataset.state=message?'unknown':issues.some(item=>item.status==='expired')?'expired':issues.some(item=>item.status==='missing')?'missing':'soon';
  const title=message?'Nachweise nicht aktuell geprüft':issues.length+' Nachweis'+(issues.length===1?'':'e')+' prüfen';
  if($('priority-heading'))$('priority-heading').textContent=title;
  const badge=$('evidence-count'),tab=document.querySelector?.('[data-portal-tile="portal-evidence"]');
  if(badge){badge.hidden=box.hidden;badge.textContent=message?'!':String(issues.length);badge.dataset.state=box.dataset.state;}
  if(tab){if(box.hidden)tab.removeAttribute('aria-label');else tab.setAttribute('aria-label','Meine Nachweise · '+title);}
 }
 function openEvidence(){
  g.DeckelMobile?.jump('portal-evidence');
  const evidence=$('evidence');if(!evidence)return;
  const target=$('evidence-details').querySelector('.portal-evidence-group[data-state=expired],.portal-evidence-group[data-state=missing],.portal-evidence-group[data-state=soon]')||evidence;
  target.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
  $('evidence-heading').focus({preventScroll:true});
 }
 function eventSections(events,now=Date.now()){
  return events.filter(e=>Number.isFinite(e.start)&&Number.isFinite(e.end)&&e.end>now).sort((a,b)=>a.start-b.start);
 }
 let evidenceRequest=0;
 async function refreshEvidence(version){
  if(!$('evidence')||latestResult?.fitnessTrainer===true||globalThis.PortalEvidenceEditor?.hasUnsaved())return;const request=++evidenceRequest,box=$('evidence'),status=$('evidence-status'),details=$('evidence-details');box.hidden=false;status.textContent='Nachweise werden aktualisiert …';
  try{const result=await api('evidence');if(version!==generation||request!==evidenceRequest||latestResult?.fitnessTrainer===true)return;
   if(!result.evidence){details.replaceChildren();globalThis.PortalEvidenceEditor?.consent?.(result,details);evidencePriority([],'Noch keine persönlichen Nachweisdaten übertragen. Bitte die Verwaltung um einen Mitgliederabgleich bitten.');status.textContent='Noch keine persönlichen Nachweisdaten übertragen. Bitte die Verwaltung um einen Mitgliederabgleich bitten.';return;}
   const medicalAllowed=result.consent?.granted===true&&result.consent.textVersion===globalThis.G26Consent?.version;
   const groups=evidenceGroups(result.evidence).map(group=>{if(medicalAllowed)return group;const items=group.items.filter(item=>!/^G26/.test(item.label));return {...group,items,status:items.some(item=>item.status==='expired')?'expired':items.some(item=>item.status==='missing')?'missing':items.some(item=>item.status==='soon')?'soon':'valid'};}).filter(group=>group.items.length).sort((a,b)=>evidenceOrder[a.status]-evidenceOrder[b.status]);evidencePriority(groups);
   const openGroups=new Set([...details.querySelectorAll('.portal-evidence-group[open]')].map(card=>card.dataset.group));
   const consentOpen=Boolean(details.querySelector('#g26-consent[open]'));
   details.replaceChildren();if(!medicalAllowed)globalThis.PortalEvidenceEditor?.consent?.(result,details);
   for(const group of groups){
    const section=node('details');section.className='portal-evidence-group';section.dataset.group=group.title;section.dataset.state=group.status;section.open=openGroups.has(group.title);
    const summary=node('summary'),heading=node('h3'),title=node('span',group.title),badge=node('span',evidenceItemLabel[group.status]);
    badge.className='portal-evidence-item-status';badge.dataset.state=group.status;
    heading.append(title,badge);summary.append(heading);section.append(summary);
    const extra=node('div');extra.className='portal-evidence-extra';
    for(const item of [...group.items].sort((a,b)=>evidenceOrder[a.status]-evidenceOrder[b.status])){
     const card=node('article');card.className='portal-evidence-item';card.dataset.state=item.status;
     const row=node('div');row.className='portal-evidence-item-heading';
     if(item.label!==group.title)row.append(node('h4',item.label));
     if(group.items.length>1){const state=node('span',evidenceItemLabel[item.status]);state.className='portal-evidence-item-status';state.dataset.state=item.status;row.append(state);}
     if(row.childElementCount)card.append(row);
     const until=node('p',evidenceText(item));until.className='portal-evidence-date';card.append(until);
     for(const text of [item.description,item.checkedOn?'Letzte bestätigte Kontrolle: '+evidenceDate(item.checkedOn):'',item.intervalMonths?'Kontrollintervall: '+item.intervalMonths+' Monate':''].filter(Boolean)){
      const meta=node('p',text);meta.className='portal-evidence-meta';card.append(meta);
     }
     const entry=result.entries?.[item.field];
     if(entry){
      const origin=node('p',globalThis.PortalEvidenceEditor?.source(entry)||'Verwaltung');origin.className='portal-evidence-source';card.append(origin);
      if(entry.checkedOn&&(['reported','pending','rejected'].includes(entry.status)||item.field!=='driver')){
       const dateLabel=entry.source==='self'||entry.status==='rejected'?'Gemeldetes Datum: ':'Durchgeführt am ';
       const report=node('p',dateLabel+evidenceDate(entry.checkedOn)+(entry.controller?' · Kontrolle durch '+entry.controller:''));report.className='portal-evidence-meta';card.append(report);
      }
     }
     extra.append(card);
    }
    if(group.vehicles){const vehicles=node('p','Hinterlegte Fahrberechtigung: '+group.vehicles.join(' · '));vehicles.className='portal-evidence-meta';extra.append(vehicles);}
    if(medicalAllowed&&group.items.some(item=>item.field==='g263'))globalThis.PortalEvidenceEditor?.consent?.(result,extra,{open:consentOpen});
    section.append(extra);
    details.append(section);
   }
   globalThis.PortalEvidenceEditor?.render(result,details);
   if(!groups.length)details.append(node('p',medicalAllowed?'Für dich sind derzeit weder Atemschutz noch Fahrzeugberechtigungen hinterlegt.':'G26-Fristen werden erst nach deiner freiwilligen Einwilligung angezeigt.'));
   status.textContent='Datenstand: '+(result.syncedAt?new Date(result.syncedAt).toLocaleString('de-DE',{timeZone:'Europe/Berlin'}):'nicht hinterlegt')+'\nVorwarnung: 60 Tage.';
   if(groups.some(group=>group.title==='Atemschutz'))details.append(node('p','Angezeigt werden die hinterlegten Nachweise. Die konkrete Einsatzfreigabe prüft die verantwortliche Führungskraft.'));
  }catch(e){if(version===generation){evidencePriority([],'Nachweise konnten nicht aktuell geprüft werden. Bitte den Datenstand unter „Meine Nachweise“ beachten.');status.textContent=e.status===404?'Die Nachweisanzeige benötigt das aktuelle Portal-Update. Bitte die Verwaltung informieren.':(navigator.onLine===false?'Offline. ':'')+'Nachweise konnten nicht aktuell geprüft werden. '+(details.children.length?'Angezeigt bleibt der zuletzt geladene Stand.':'Bitte erneut aktualisieren.');}}
 }
 async function refresh(onReady,{automatic=false}={}){if(!access||busy||pending||document.hidden)return;const version=generation;busy=true;controls();let evidence,readyResult;$('status').textContent=loaded?'Termine werden aktualisiert …':'Kalender wird geladen …';try{
  // Do not repaint an old list if a swap was confirmed while it was loading.
  let result,requestedStaffing;
  do{
   requestedStaffing=staffingRevision;
   result=await api('list',globalThis.webkit?.messageHandlers?.h2oWidget?{widget:true}:{});
   if(version!==generation)return;
   if(automatic&&latestResult&&result.fitnessTrainer===latestResult.fitnessTrainer&&result.leader===latestResult.leader&&result.stale!==true&&result.configured!==false){
    const until=agendaNow()+2000;
    while(agendaMoving()&&agendaNow()<until){await new Promise(resolve=>setTimeout(resolve,150));if(version!==generation||document.hidden)return;}
   }
  }while(requestedStaffing!==staffingRevision);
  loaded=true;paint(result);readyResult=result;if(result.fitnessTrainer!==true)evidence=refreshEvidence(version);$('status').textContent=!result.configured?'Der Kalender wird von der Verwaltung noch verbunden.':(result.stale?'Kalender konnte nicht aktuell geprüft werden. Angezeigt bleibt der letzte Stand. ':'')+'Zuletzt aktualisiert: '+new Date(result.fetchedAt).toLocaleString('de-DE')+'.';}catch(e){if(version===generation){if([401,403].includes(e.status)){startupReplyRequest=null;if(typeof syncNativeWidget==='function')syncNativeWidget(null);}const network=e.name==='TimeoutError'||e.name==='AbortError'||e instanceof TypeError||/abort|load failed|fetch/i.test(e.message||'');$('status').textContent=(navigator.onLine===false?'Offline. ':network?(g.ConnectionStatus?.message(e)||'Die Kalenderverbindung wurde unterbrochen. Bitte erneut versuchen.')+' ':e.message)+(loaded?' Der zuletzt geladene Stand bleibt angezeigt.':'');}}finally{if(version===generation){busy=false;controls();if(typeof onReady==='function')onReady(readyResult);checkStartupReply(readyResult);schedule();}await evidence;}}
 let overviewDialog=null,overviewRequest=0,overviewOpener=null;
 function closeOverview(event){
  const opener=overviewOpener;
  overviewOpener=null;overviewRequest++;
  overviewDialog?.close();
  if(!event||!opener)return;
  // Touch does not always focus the opener before showModal (e.g. on iOS).
  const button=opener.button.isConnected?opener.button:document.getElementById('portal-event-'+opener.eventId)?.parentElement?.querySelector('button.portal-agenda-confirmed');
  if(!button)return;
  if(event.type==='click'&&event.detail>0){
   const reset=()=>{
    delete button.dataset.overviewPointerReturn;
    button.removeEventListener('blur',reset);
    button.removeEventListener('keydown',reset);
   };
   button.dataset.overviewPointerReturn='true';
   button.addEventListener('blur',reset);
   button.addEventListener('keydown',reset);
  }
  button.focus({preventScroll:true});
 }
 function staffingSeat(assignment,compact=false){
  const additions=assignment.additionalRoles||[];
  const {role,withoutBreathing}=g.CalendarPresentation.crewAssignmentParts({
   ...assignment,requirement:additions.includes(assignment.requirement)?undefined:assignment.requirement
  });
  const shortRole=compact&&['ATF','ATM','WTF','WTM','STF','STM'].includes(assignment.role)&&!assignment.requirement;
  const seat=node('div'),post=node('dt'),person=node('dd'),name=node('strong',assignment.shortName||assignment.name||'Offen');
  if(shortRole){
   const full=node('span',role),short=node('span',assignment.role);
   full.className='portal-staffing-role-full';
   short.className='portal-staffing-role-short';
   short.setAttribute('aria-hidden','true');
   post.append(full,short);
  }else post.textContent=role;
  if(assignment.shortName)name.title=assignment.name;
  seat.className='portal-staffing-seat';
  seat.dataset.role=assignment.role;
  if(!assignment.name)seat.dataset.open='true';
  person.append(name);
  if(additions.length){
   const badges=node('span');
   badges.className='portal-staffing-additions';
   for(const extra of additions)badges.append(node('span','+ '+extra));
   person.append(badges);
  }
  if(assignment.name&&withoutBreathing){
   const note=node('span','Ohne Atemschutz');
   note.className='portal-staffing-warning';
   person.append(note);
  }
  seat.append(post,person);
  return seat;
 }
 function staffingProposal({unit,assignments,swap},event){
  const buttons=new Map();let selecting=false,selected=null,saving=false;
  const toolbar=node('div'),action=node('button','Plätze tauschen'),status=node('p'),reload=node('button','Neu laden');
  const reserveRows=(swap?.rows||[]).filter(row=>!row.vehicle);
  toolbar.className='portal-swap-tools';action.type=reload.type='button';status.setAttribute('role','status');reload.hidden=true;reload.onclick=()=>showOverview(event);
  const title=row=>row.vehicle?(row.vehicle==='LF10'?'LF 10':'TSF')+' · '+g.CalendarPresentation.crewAssignmentParts(row).role:'Reserve';
  const firstSeatHint='Besetzten Platz oder Reserve antippen.';
  const noSwapTarget='Für diese beiden Plätze ist kein Tausch möglich.';
  const swapHint=()=>swap?.invalidated?'Zusagen oder Qualifikationen haben sich geändert. Frühere Tauschplätze werden nicht übernommen.':swap?.changed?'Tausch gespeichert. Im Gerätehaus können die Plätze beim Abschluss übernommen werden.':'';
  function paintSwap(){
   toolbar.classList.toggle('portal-swap-active',selecting);
   action.textContent=selecting?'Tausch abbrechen':'Plätze tauschen';action.disabled=saving;
   const source=swap?.rows.find(x=>x.key===selected);
   for(const [key,{button,seat}] of buttons){
    button.hidden=!selecting;button.disabled=saving;
    button.setAttribute('aria-pressed',String(key===selected));
    const fit=source&&key!==selected?(source.targets?.[key]??noSwapTarget):undefined;
    button.setAttribute('aria-description',fit===undefined?'':fit||'Passender Tauschplatz, antippen zum Tauschen');
    seat.dataset.swap=key===selected?'selected':fit===undefined?'':fit===''?'fit':'blocked';
   }
  }
  action.onclick=()=>{
   selecting=!selecting;selected=null;reload.hidden=true;status.textContent=selecting?firstSeatHint:swapHint();paintSwap();
   if(selecting)buttons.values().next().value?.button.focus({preventScroll:true});
  };
  function addSwapControl(seat,key,name){
   if(!swap?.editable||!key||!name)return;
   const row=swap.rows.find(x=>x.key===key);if(!row)return;
   const button=node('button');button.type='button';button.className='portal-swap-seat';button.setAttribute('aria-label',name+' · '+title(row));button.hidden=true;
   button.onclick=async()=>{
    if(saving||!selecting)return;
    reload.hidden=true;
    if(!selected||selected===key){
     selected=selected===key?null:key;
     const canSwap=Object.values(row.targets||{}).includes('');
     status.textContent=selected?name+' ausgewählt. '+(canSwap?'Passenden Platz antippen. Er ist grün markiert.':'Kein passender Tauschplatz. Erneut antippen und eine andere Person wählen.'):firstSeatHint;
     paintSwap();return;
    }
    const source=swap.rows.find(x=>x.key===selected),issue=source.targets?.[key]??noSwapTarget;
    if(issue!==''){status.textContent=issue;return;}
    const first=buttons.get(selected).name;
    if(!confirm(first+' ('+title(source)+') und '+name+' ('+title(row)+') tauschen?'))return;
    const swapGeneration=generation;
    saving=true;status.textContent='Tausch wird gespeichert …';paintSwap();
    try{
     const result=await api('staffing-swap',{eventId:event.id,from:selected,to:key,version:swap.version,base:swap.base});
     if(swapGeneration!==generation)return;
     // This is the server-confirmed role of the signed-in member, not the
     // selected seat. Update the card without collapsing or refocusing it.
     const current=latestResult?.events.find(item=>item.id===event.id);
     if(Object.hasOwn(result,'ownRole'))staffingRevision++;
     if(current?.participation&&Object.hasOwn(result,'ownRole')){
      agendaSignature=null;
      if(result.ownRole&&current.status==='yes')current.participation.ownRole=result.ownRole;
      else delete current.participation.ownRole;
      paintEventParticipation(document.getElementById('portal-event-'+event.id)?.querySelector('.portal-event-participation'),current);
     }
     if(!proposal.isConnected)return;
     const replacement=staffingProposal(result.staffingProposal,event);replacement.open=true;proposal.replaceWith(replacement);replacement.querySelector('.portal-swap-tools button')?.focus({preventScroll:true});
    }catch(error){status.textContent=error.message||'Tausch konnte nicht bestätigt werden.';reload.hidden=false;}
    finally{saving=false;paintSwap();}
   };
   seat.classList.add('portal-swap-position');seat.append(button);buttons.set(key,{button,seat,name});
  }

  const proposal=node('details');
  proposal.className='portal-overview-note portal-staffing-proposal';
  proposal.append(node('summary','Besetzungsvorschlag'+(unit?' · '+unit:'')));
  if(swap?.editable||swap?.changed||swap?.invalidated){
   status.textContent=swapHint();
   if(swap?.editable)toolbar.append(action,reload);
   toolbar.append(status);proposal.append(toolbar);
  }
  const unassigned=assignments.filter(assignment=>!assignment.vehicle);
  const vehicles=['LF10','TSF'].filter(vehicle=>assignments.some(assignment=>assignment.vehicle===vehicle));
  if(vehicles.length){
   const caption=node('p','Draufsicht ohne Dach · Fahrzeugfront oben');
   caption.className='portal-staffing-caption';
   proposal.append(caption);
  }
  for(const vehicle of vehicles){
   const crew=assignments.filter(assignment=>assignment.vehicle===vehicle);
   const group=vehicle==='LF10'&&(unit==='Gruppe'||unit==='Gruppe + Staffel');
   const section=node('section'),body=node('div'),seats=node('div'),equipment=node('div','Geräteraum');
   section.className='portal-staffing-vehicle';
   section.dataset.vehicle=vehicle;
   body.className='portal-staffing-vehicle-body';
   seats.className='portal-staffing-seats';
   equipment.className='portal-staffing-equipment';
   body.append(seats,equipment);
   const crewRows=group?[['ATF','Melder','ATM'],['STF','WTF','WTM','STM']]:
    [vehicle==='LF10'?['ATF','WTF','WTM','ATM']:['ATF','ATM','WTF','WTM']];
   const rows=[['Maschinist','GF'],...crewRows];
   const capacity=rows.flat().length;
   const progress=crew.length<capacity?' · '+crew.length+' von '+capacity+' besetzt':'';
   section.append(node('h4',(vehicle==='LF10'?'LF 10':'TSF')+' · '+(group?'Gruppe':'Staffel')+progress),body);
   for(const [index,roles] of rows.entries()){
    const row=node('dl');
    row.className='portal-staffing-row';
    row.classList.add('portal-staffing-row-'+roles.length);
    if(index===0)row.dataset.position='front';
    if(vehicle==='LF10'&&roles.length===4)row.dataset.position='rear-center';
    for(const role of roles){
     const assignment=crew.find(item=>item.role===role)||{role};
     const seat=staffingSeat(assignment,index>0);
     if(swap?.rows.find(item=>item.key===vehicle+':'+role)?.changed)seat.classList.add('portal-swap-changed');
     addSwapControl(seat,vehicle+':'+role,assignment.name);row.append(seat);
    }
    seats.append(row);
   }
   proposal.append(section);
  }
  if(vehicles.length){
   const legend=node('p','AT Angriffstrupp · WT Wassertrupp'+(unit==='Gruppe'||unit==='Gruppe + Staffel'?' · ST Schlauchtrupp':''));
   legend.className='portal-staffing-caption portal-staffing-legend';
   proposal.append(legend);
  }
  if(reserveRows.length){
   const list=node('dl');list.className='portal-staffing-functions portal-swap-reserve';
   for(const row of reserveRows){const seat=staffingSeat({role:'Reserve',name:row.name});if(row.changed)seat.classList.add('portal-swap-changed');addSwapControl(seat,row.key,row.name);list.append(seat);}
   proposal.append(node('h4','Reserve'),list);
  }
  if(unassigned.length){
   const list=node('dl');
   list.className='portal-staffing-functions';
   for(const assignment of unassigned)list.append(staffingSeat(assignment));
   if(vehicles.length)proposal.append(node('h4','Weitere Posten'));
   proposal.append(list);
  }
  return proposal;
 }
 const replyDateFormat=new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',day:'2-digit',month:'2-digit'});
 function overviewMember(member,{today,yesterday},checkBreathing=false){
  const row=node('div'),name=node('span',member.name);
  row.className='portal-overview-person';name.className='portal-overview-name';row.append(name);
  if(checkBreathing){name.classList.add('portal-reply-breathing-check');name.title='Atemschutz-Nachweise prüfen';name.setAttribute('aria-label',member.name+' · Atemschutz-Nachweise prüfen');}
  const when=member.updatedAt;
  if(member.status!=='open'&&Number.isSafeInteger(when)&&when>0&&when<=8640000000000000){
   const day=calendarDay(when);
   const label=day===today?'Heute':day===yesterday?'Gestern':replyDateFormat.format(when);
   const time=node('time',label+' · '+agendaClockFormat.format(when));
   time.dateTime=new Date(when).toISOString();time.title='Letzte gespeicherte Rückmeldung';row.append(time);
  }
  return row;
 }
 async function showOverview(event,opener){
  if(opener)overviewOpener={button:opener,eventId:event.id};
  if(!overviewDialog){overviewDialog=node('dialog');overviewDialog.className='portal-calendar-dialog portal-overview-dialog';overviewDialog.setAttribute('aria-labelledby','portal-overview-title');document.body.append(overviewDialog);overviewDialog.addEventListener('close',()=>{if(!overviewDialog.open)overviewRequest++;});overviewDialog.addEventListener('cancel',event=>{event.preventDefault();closeOverview(event);});}
  const request=++overviewRequest,version=generation,heading=node('h2','Rückmeldungen'),title=node('p',event.title),content=node('div','Rückmeldungen werden geladen …'),close=node('button','Schließen');heading.id='portal-overview-title';close.type='button';close.className='portal-overview-close';close.textContent='×';close.setAttribute('aria-label','Schließen');close.onclick=closeOverview;const header=node('div');header.className='portal-overview-heading';header.append(heading,close);title.className='portal-overview-topic';const meta=node('p',date(event));meta.className='portal-overview-date';overviewDialog.replaceChildren(header,title,meta,content);if(!overviewDialog.open)overviewDialog.showModal();
  try{const result=await api('overview',{eventId:event.id});if(request!==overviewRequest||version!==generation||!overviewDialog.open)return;content.replaceChildren();
   const summary=node('div');summary.className='portal-overview-summary';content.append(summary);
   const currentEvent=result.event||event;
   const today=calendarDay(Date.now());
   const replyDays={today,yesterday:new Date(agendaNoon(today)-agendaDayLength).toISOString().slice(0,10)};
   if(currentEvent.participation){const notice=node('p');paintParticipation(notice,currentEvent);summary.append(notice);}
   if(result.staffingProposal?.assignments.length)summary.append(staffingProposal(result.staffingProposal,currentEvent));
   const groupByFunction=result.functionsVersion===2&&currentEvent.attendanceType!=='Fitness'&&currentEvent.sessionType!=='Fitness';
   if(result.stale)summary.append(node('p','Die Terminangaben konnten gerade nicht aktualisiert werden. Die Rückmeldungen sind aktuell.'));
   for(const [value,label] of [['yes','Zugesagt'],['excused','Absage'],['maybe','Noch unsicher'],['open','Ohne Rückmeldung']]){
    const people=result.members.filter(m=>m.status===value).sort((a,b)=>a.name.localeCompare(b.name,'de'));const section=node('section'),heading=node('h3',label),count=node('span',String(people.length));section.className='portal-overview-status';section.dataset.status=value;count.className='portal-overview-count';heading.append(count);section.append(heading);summary.append(section);
    if(value!=='yes'||!people.length||!groupByFunction){const names=node('div');names.className='portal-overview-names';for(const member of people)names.append(overviewMember(member,replyDays));if(!people.length)names.append(node('span','Keine'));section.append(names);continue;}
    const groups=node('div');groups.className='portal-reply-functions';
    for(const [role,label] of [['GF','Gruppenführer'],['AGT','Atemschutz'],['Maschinist','Maschinist'],['other','Weitere Zusagen']]){
     const list=people.filter(m=>(['GF','Maschinist','AGT'].find(r=>m.functions?.includes(r))||'other')===role),section=node('section'),names=node('div');names.className='portal-overview-names';
     for(const member of list)names.append(overviewMember(member,replyDays,role==='AGT'&&member.breathingNeedsCheck!==false));
     if(!list.length)names.textContent='Keine';section.dataset.replyFunction=role;section.append(node('h4',label+' ('+list.length+')'),names);groups.append(section);
    }
    const note=node('details'),noteHeading=node('summary','Hinweise zur Einteilung');note.className='portal-overview-note';note.append(noteHeading,node('p','Jede Person einmal · Gruppenführer und Maschinisten stehen in ihrer eigenen Rubrik. Atemschutz: übrige Zusagen mit Atemschutz-Häkchen. Orange: Nachweise fehlen, sind abgelaufen oder nicht aktuell prüfbar. Keine feste Einteilung.'));section.append(groups,note);
   }
   if(latestResult?.leader===true&&latestResult?.fitnessTrainer!==true){
    const tools=node('div');tools.className='portal-overview-actions';
    tools.append(whatsappShareButton(currentEvent));content.append(tools);
   }

  }catch(error){if(request!==overviewRequest||version!==generation||!overviewDialog.open)return;const retry=node('button','Erneut laden');retry.type='button';retry.onclick=()=>showOverview(event);content.replaceChildren(node('p',g.ConnectionStatus?.message(error)||error.message),retry);}
 }
 function responseBadge(events=[]){
  const count=events.filter(event=>event.canReply!==false&&!!event.remindedAt&&event.start>Date.now()&&['open','maybe'].includes(event.status||'open')).length;
  const badge=$('response-count'),tile=document.querySelector?.('[data-portal-tile="portal-section"]');
  if(badge){badge.hidden=count===0;badge.textContent=count?String(count):'';}
  if(tile)tile.setAttribute('aria-label',count?'Termine · '+count+' Rückmeldung'+(count===1?'':'en')+' offen oder unsicher':'Termine');
 }
 // Only the three next authorized appointments and their scoped reply grant cross this bridge.
 // Full sessions, passkeys, personal calendar URLs and member names never cross it.
 function syncNativeWidget(result){
  const bridge=globalThis.webkit?.messageHandlers?.h2oWidget;if(!bridge)return;
  if(!result){bridge.postMessage({action:'clear'});return;}
  const now=Date.now(),day=86400000;
  // The installed iPhone bridge rejects an entire batch if one event has
  // unsupported dates or control characters in a display field.
  const selected=g.CalendarPresentation.widgetEvents(Array.isArray(result.events)?result.events:[],now).filter(event=>{
   const start=Number(event.start),end=Number(event.end);
   return Number.isFinite(start)&&Number.isFinite(end)&&start>0&&(end>start||(!event.allDay&&end===start))&&end>now&&end-start<7*day&&start<now+366*day;
  });
  if(!selected.length){bridge.postMessage({action:'empty',stale:!!result.stale});return;}
  const widgetText=(value,limit)=>String(value).replace(/[\p{Cc}\p{Cf}]+/gu,' ').replace(/\s+/gu,' ').trim().slice(0,limit).replace(/[\uD800-\uDBFF]$/u,'');
  const events=selected.map(event=>({
   id:typeof event.id==='string'?event.id:'',version:Number.isSafeInteger(event.version)?event.version:0,
   canReply:event.canReply!==false,reminded:!!event.remindedAt,
   title:widgetText(eventTopic(event),100)||'Termin',start:Number(event.start),allDay:!!event.allDay,
   // The installed bridges require a positive interval. Only the widget payload is padded.
   end:Number(event.end)===Number(event.start)?Number(event.start)+1:Number(event.end),
   location:widgetText(event.location||'GH Wasser',100)||'GH Wasser',
   clothing:widgetText(event.clothing==='Einsatz'?'Einsatzkleidung':event.clothing||'',80),
   status:['yes','excused','maybe'].includes(event.status)?event.status:'open'
  }));
  bridge.postMessage({action:'update',stale:!!result.stale,event:events[0],events,reply:result.widgetReply||null});
 }
 // Share only displayed appointment data and its public, non-authorizing response link.
 function whatsappTermLink(event){
  if(!/^[A-Za-z0-9_-]{43}$/.test(event.id||'')||!Number.isFinite(event.start))throw Error('Ungültiger Termin.');
  const day=new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',day:'2-digit',month:'2-digit'}).format(new Date(event.start));
  const time=event.allDay?'ganztägig':new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(event.start)).replace(/:00$/,'')+' Uhr';
  const text=['📅 *'+(event.title||event.sessionType||'Termin')+'* · '+day+', '+time,'Noch nicht abgestimmt? Bitte hier antworten. 👇','https://ffw-wasser.github.io/home/termin.html?event='+event.id+'&v=2'].join('\n');
  return 'https://wa.me/?text='+encodeURIComponent(text);
 }
 function whatsappShareButton(event){
  const share=node('button','In WhatsApp teilen');share.type='button';share.className='portal-whatsapp-share';
  const shareIcon=document.createElementNS('http://www.w3.org/2000/svg','svg');shareIcon.setAttribute('viewBox','0 0 24 24');shareIcon.setAttribute('aria-hidden','true');shareIcon.setAttribute('focusable','false');
  const sharePath=document.createElementNS('http://www.w3.org/2000/svg','path');sharePath.setAttribute('d','M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.47 0 .11 5.36.1 11.95c0 2.11.55 4.17 1.6 5.99L0 24l6.23-1.63a11.97 11.97 0 0 0 5.83 1.49h.01C18.66 23.86 24 18.5 24 11.91c0-3.19-1.24-6.18-3.48-8.43ZM12.07 21.84a9.9 9.9 0 0 1-5.04-1.38l-.36-.21-3.7.97.99-3.61-.24-.37a9.89 9.89 0 0 1-1.51-5.29c0-5.48 4.46-9.94 9.94-9.94a9.87 9.87 0 0 1 7.03 2.92 9.88 9.88 0 0 1 2.91 7.03c0 5.48-4.46 9.88-9.94 9.88Zm5.45-7.43c-.3-.15-1.77-.87-2.04-.97-.28-.1-.48-.15-.68.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.49s1.07 2.89 1.22 3.09c.15.2 2.11 3.22 5.11 4.51.71.31 1.26.49 1.69.62.71.23 1.36.2 1.87.12.57-.08 1.77-.72 2.02-1.42.25-.69.25-1.29.17-1.42-.07-.12-.27-.19-.57-.34Z');shareIcon.append(sharePath);share.prepend(shareIcon);
  share.setAttribute('aria-label','Termin in WhatsApp teilen: '+event.title);share.onclick=()=>g.open(whatsappTermLink(event),'_blank','noopener,noreferrer');return share;
 }
 function fitnessFull(event){
  const capacity=event.participation;
  return !!capacity?.maximum&&capacity.confirmed>=capacity.maximum&&!capacity.capacityExempt;
 }
 function paintParticipation(notice,event){
  const participation=event.participation;
  if(!notice||!participation)return;
  const {state,required,confirmed,maximum}=participation;
  notice.className='portal-fitness-participation';
  notice.dataset.state=state;
  if(participation.minimum){
   notice.textContent=g.CalendarPresentation.participationText(participation);
   return;
  }
  const upcoming=state==='pending'||state==='ready';
  const free=maximum?Math.max(0,maximum-confirmed):null;
  const full=upcoming&&free===0;
  const missing=Math.max(0,required-confirmed);
  const headline=full?'Ausgebucht':{
   pending:'Noch '+missing+(missing===1?' Zusage nötig':' Zusagen nötig'),
   ready:'Mindestzahl erreicht',confirmed:'Findet statt',cancelled:'Fällt aus'
  }[state];
  if(!headline)return;
  if(full)notice.dataset.state='full';
  notice.dataset.fitness='';
  const count=confirmed+(confirmed===1?' Zusage':' Zusagen');
  const details=full?confirmed+' von '+maximum+' Plätzen belegt'
   :upcoming&&free!==null?count+' · '+free+(free===1?' Platz frei':' Plätze frei')
   :count;
  notice.append(node('strong',headline),node('span',details));
 }
 function paintEventParticipation(box,event){
  if(!box||!event.participation)return;
  const notice=node('p');
  paintParticipation(notice,event);
  if(event.participation.minimum){
   box.dataset.staffing='';
   const [headline,...details]=notice.textContent.split(' · ');
   notice.replaceChildren(node('strong',headline));
   if(details.length)notice.append(node('span',' · '+details.join(' · ')));
  }else delete box.dataset.staffing;
  box.replaceChildren(notice);
  if(event.status==='yes'&&event.participation.ownRole){
   const assignment=node('p');assignment.className='portal-own-role';
   assignment.append(node('strong','Für dich vorgesehen'),node('span',' · '),node('span',g.CalendarPresentation.crewAssignmentLabel(event.participation.ownRole)));
   box.append(assignment);
  }
 }

 function scrollLinkedEvent(id){
  const target=document.getElementById('portal-event-'+id);
  if(!target||document.hidden||document.getElementById('portal-page-terms')?.hidden)return false;
  const destination=target.parentElement?.querySelector('.portal-agenda-summary')||target;
  if(destination.getClientRects&&!destination.getClientRects().length)return false;
  if(document.activeElement?.dataset.today==='true')document.activeElement.blur?.();
  destination.scrollIntoView({block:'center',behavior:'instant'});
  return true;
 }
 function focusLinkedEvent(id,{preview=false}={}){
  // A scroll while the startup cover is hiding or locking the page is not
  // a completed widget navigation: retry once the real agenda is interactive.
  if(document.getElementById('deckel-main')?.inert||globalThis.DeckelStartup?.isActive?.())return false;
  if(!scrollLinkedEvent(id))return false;
  if(preview)return true;
  deepLinkDone=true;
  const url=new URL(location.href);
  url.searchParams.delete('event');
  history.replaceState(history.state,'',url.pathname+url.search+url.hash);
  return true;
 }
 function finishLinkedEvent(){
  const id=new URLSearchParams(location.search).get('event');
  if(deepLinkDone||!id||!/^[A-Za-z0-9_-]{43}$/.test(id))return false;
  focusLinkedEvent(id,{preview:!linkedPaintReady});
  // A valid navigation request takes precedence even if its event is still loading.
  return true;
 }
 function collapseAnsweredCards(){for(const event of latestResult?.events||[]){const entry=document.getElementById('portal-event-'+event.id)?.parentElement;if(entry)setFirstReply(entry,false);}}
 function agendaDayGroups(events,today){
  const byDay=new Map(),start=agendaNoon(today);
  // One visible week even with no events. The regular calendar feed is bounded
  // to roughly one year; preserve all returned appointments without reordering.
  let end=start+6*agendaDayLength;
  for(const event of events){
   const day=calendarDay(event.start),shownDay=day<today?today:day;
   if(!byDay.has(shownDay))byDay.set(shownDay,[]);
   byDay.get(shownDay).push(event);
   end=Math.max(end,agendaNoon(shownDay));
  }
  const days=[];
  for(let stamp=start;stamp<=end;stamp+=agendaDayLength){
   const day=new Date(stamp).toISOString().slice(0,10);
   days.push({day,stamp,events:byDay.get(day)||[]});
  }
  return days;
 }
 function agendaDayRow(day,stamp,isToday,hasEvents,stale){
  const row=node('div'),date=node('time'),content=node('div');
  row.className='portal-agenda-day-row';
  row.dataset.day=day;
  date.className='portal-agenda-day';
  date.dateTime=day;
  const holidays=globalThis.PublicHolidays?.forDay(day)??[];
  const breaks=globalThis.SchoolHolidays?.forDay(day)??[];
  const schoolLabels=breaks.filter(period=>isToday||period.start===day||period.end===day||day.endsWith('-01-01'));
  const holidayDate=value=>new Intl.DateTimeFormat('de-DE',{day:'numeric',month:'long',timeZone:'UTC'}).format(agendaNoon(value));
  if(holidays.length)row.dataset.publicHoliday='true';
  if(breaks.length)row.dataset.schoolHoliday='true';
  const dateLabel=[agendaDateFormat.format(stamp),...holidays.map(h=>h.name),...breaks.map(h=>h.name)].join(' · ');
  date.setAttribute('aria-label',dateLabel);
  if(holidays.length||breaks.length)date.title=dateLabel;
  date.append(node('span',agendaWeekdayFormat.format(stamp).replace(/\.$/,'')),node('strong',day.slice(-2)));
  content.className='portal-agenda-day-content';
  if(isToday){
   row.dataset.today='true';row.setAttribute('tabindex','-1');row.setAttribute('aria-label','Heute · '+dateLabel);
   date.setAttribute('aria-current','date');
   const today=node('span','Heute');today.className='portal-agenda-today-label';content.append(today);
  }
  if(holidays.length||schoolLabels.length){
   const marks=node('div');marks.className='portal-agenda-day-marks';
   for(const [items,type] of [[holidays,'public'],[schoolLabels,'school']])for(const item of items){
    const mark=node('span',item.name);mark.className='portal-agenda-day-mark';mark.dataset.kind=type;
    if(type==='school'&&(item.start===day||item.end===day)){
     mark.dataset.boundary=item.start===day?'start':'end';
     mark.textContent=(item.start===day?'Beginn: ':'Ende: ')+item.name;
     if(item.start===day){const range=node('span',holidayDate(item.start)+' – '+holidayDate(item.end));range.className='portal-agenda-holiday-range';mark.append(range);}
    }
    marks.append(mark);
   }
   content.append(marks);
  }
  if(!hasEvents){
   const empty=node('span',stale?'Kein Termin im letzten Stand':'Kein Termin');
   empty.className='portal-agenda-empty-day';
   if(!isToday)row.className+=' portal-agenda-day-quiet';
   content.className+=' portal-agenda-empty-row';
   content.append(empty);
  }
  row.append(date,content);
  return {row,content,date};
 }
 function agendaAnchor(list,scroller){
  if(!scroller?.getBoundingClientRect||scroller.scrollTop<=0)return null;
  const edge=scroller.getBoundingClientRect().top+(list.querySelector('.portal-agenda-month-bar')?.getBoundingClientRect?.().height||0);
  for(const row of list.querySelectorAll('.portal-agenda-day-row')){
   const rect=row.getBoundingClientRect?.();if(!rect||rect.bottom<=edge)continue;
   const entry=Array.from(row.querySelectorAll('.portal-agenda-entry')).find(item=>item.getBoundingClientRect().bottom>edge),target=entry||row;
   return {id:entry?.dataset.eventId,day:row.dataset.day,eventOffset:target.getBoundingClientRect().top-scroller.getBoundingClientRect().top,dayOffset:rect.top-scroller.getBoundingClientRect().top};
  }
  return null;
 }
 function restoreAgendaAnchor(list,scroller,anchor,previousScroll){
  if(!scroller||previousScroll===undefined)return;
  const card=anchor?.id&&document.getElementById('portal-event-'+anchor.id)?.parentElement,
   day=anchor?.day&&Array.from(list.querySelectorAll('.portal-agenda-day-row')).find(row=>row.dataset.day===anchor.day),
   target=card||day;
  const top=target?scroller.scrollTop+target.getBoundingClientRect().top-scroller.getBoundingClientRect().top-(card?anchor.eventOffset:anchor.dayOffset):previousScroll;
  // scrollTop assignment respects CSS scroll-behavior:smooth on this surface.
  // Restore immediately, never start an animation fighting the user's swipe.
  if(Math.abs(scroller.scrollTop-top)>1)scroller.scrollTo?.({top:Math.max(0,top),left:0,behavior:'instant'});
 }
 function paint(result){latestResult=result;globalThis.DeckelMobile?.sync();
  for(const target of ['portal-evidence','account','portal-points','more-year-plan','more-breathing','more-hydrants','more-regulations','more-training','more-contacts','more-water','theater-phone-section'])for(const tile of (document.querySelectorAll?.('[data-deckel-target="'+target+'"],[data-portal-tile="'+target+'"]')||[]))tile.hidden=result.fitnessTrainer===true;
  if(result.fitnessTrainer===true){if($('evidence'))$('evidence').hidden=true;evidencePriority([]);g.PortalEvidenceEditor?.clear();}
 syncNativeWidget(result);responseBadge(result.events);globalThis.H2OIdentity?.setMemberName?.(result.memberName||'');const gfTile=document.getElementById('portal-more-breathing-tile');if(gfTile)gfTile.hidden=result.leader!==true;$('birthday').hidden=globalThis.H2OFeatures?.rewards===false||!result.birthday?.today;$('birthday').textContent=result.birthday?.today?'🎂 Alles Gute zum Geburtstag! '+(result.birthday.awarded?'Dein Geburtstagsbonus wurde gutgeschrieben: ':'Dein Geburtstagsbonus wird heute gutgeschrieben: ')+(result.birthday.awardUnits/150).toLocaleString('de-DE')+' Treuepunkt'+(result.birthday.awardUnits===150?'':'e')+'.':'';
 const list=$('events'),now=Date.now(),upcoming=eventSections(result.events,now),today=calendarDay(now);
 // A fresh server timestamp alone must never replace the whole scrollable DOM.
 // Include every event field and time boundary, plus the role/interaction flags.
 const signature=JSON.stringify([today,result.configured,result.stale,result.leader,result.fitnessTrainer,result.uncertainReplies,upcoming,upcoming.map(event=>event.start<=now)]);
 if(signature===agendaSignature&&list.childElementCount){
  linkedPaintReady=result.stale!==true;finishLinkedEvent();
  if(typeof g.CustomEvent==='function')g.dispatchEvent?.(new g.CustomEvent('portal-agenda-ready'));
  return;
 }
 const scroller=document.getElementById('deckel-main'),agendaVisible=!document.getElementById('portal-page-terms')?.hidden,previousScroll=agendaVisible&&list.childElementCount?scroller?.scrollTop:undefined;
 const anchor=agendaVisible?agendaAnchor(list,scroller):null;
 const focused=document.activeElement,focusedBounds=focused?.getBoundingClientRect?.(),viewportBounds=scroller?.getBoundingClientRect?.();
 // A focused Today row can be far above the screen after a swipe. Never
 // focus it again on a background refresh unless it is still visible.
 const restoreTodayFocus=focused?.dataset?.today==='true'&&(!focusedBounds||!viewportBounds||(focusedBounds.bottom>viewportBounds.top&&focusedBounds.top<viewportBounds.bottom));
 const restoreAutomaticFocus=restoreTodayFocus&&focused?.dataset.agendaAutoFocus==='true';
 const openChoices=new Set(agendaVisible?Array.from(list.querySelectorAll('.portal-agenda-status[aria-expanded="true"]'),button=>button.closest('.portal-agenda-entry')?.dataset.eventId):[]);
 if(result.configured===false){agendaSignature=signature;list.replaceChildren();return;}
 // Build off-screen; a temporary empty agenda can clamp scrollTop to zero.
 const fragment=document.createDocumentFragment?.()||node('div');
 const next=upcoming[0],featuredToday=upcoming.find(event=>calendarDay(event.start)===today);
 if(next&&agendaNoon(calendarDay(next.start))-agendaNoon(today)>=7*agendaDayLength){
  const jump=node('button','Zum nächsten Termin');jump.type='button';jump.className='portal-agenda-next';
  jump.onclick=()=>{
   const toggle=document.getElementById('portal-event-'+next.id)?.parentElement?.querySelector('.portal-agenda-content');
   toggle?.focus({preventScroll:true});toggle?.scrollIntoView({block:'center',behavior:'instant'});
  };
  fragment.append(jump);
 }
 // One action for the whole agenda, independent of the scrolling month headings.
 const tools=node('div');tools.className='portal-agenda-tools';
 const jumpToday=node('button','Heute');jumpToday.type='button';jumpToday.className='portal-agenda-jump-today';
 jumpToday.setAttribute('aria-label','Zu heute springen');
 jumpToday.onclick=()=>{
  const todayRow=list.querySelector('.portal-agenda-day-row[data-today="true"]');
  todayRow?.scrollIntoView({block:'start',inline:'nearest',behavior:'instant'});
  if(todayRow){delete todayRow.dataset.agendaAutoFocus;todayRow.focus({preventScroll:true});}
 };
 tools.append(jumpToday);fragment.append(tools);
 let monthGroup,monthKey;
 for(const {day,stamp,events} of agendaDayGroups(upcoming,today)){
  if(day.slice(0,7)!==monthKey){
   monthKey=day.slice(0,7);
   monthGroup=node('div');
   monthGroup.className='portal-agenda-month';
   const panel=node('section');
   panel.className='portal-agenda-group';
   const heading=node('h2',agendaMonthFormat.format(stamp));
   heading.id='portal-agenda-month-'+monthKey;panel.setAttribute('aria-labelledby',heading.id);
   const bar=node('div');bar.className='portal-agenda-month-bar';
   bar.append(heading);panel.append(bar,monthGroup);fragment.append(panel);
  }
  const {row,content,date}=agendaDayRow(day,stamp,day===today,events.length>0,result.stale);
  monthGroup.append(row);
  for(const event of events){
   const featured=event===featuredToday;
   const card=node('article');card.className='portal-event'+(event.observerOnly===true?' portal-event-observer':'');card.dataset.status=event.participation?.state!=='cancelled'&&['yes','excused','maybe'].includes(event.status)?event.status:'open';card.id='portal-event-'+event.id;const info=node('div');info.className='portal-event-content';info.setAttribute('aria-label','Termininformationen');card.append(info);const badges=node('div');badges.className='portal-event-badges';const topic=eventTopic(event);if(event.start<=now)badges.append(node('span','Läuft bereits'));else if(featured)badges.append(node('span','Heute'));if(String(event.sessionType||'').trim()){badges.append(node('span',event.sessionType));}if(event.organizes)badges.append(node('span','Du organisierst'));if(badges.childElementCount)info.append(badges);info.append(node('h3',topic));
   if(event.attendanceType==='Fitness'||event.sessionType==='Fitness')card.className+=' portal-event-fitness';
   const clock=node('strong',event.allDay?'Ganztägig':agendaClockFormat.format(new Date(event.start))+' Uhr');clock.className='portal-event-clock';

   if(event.participation){const box=node('div');box.className='portal-event-participation';box.setAttribute('role','status');paintEventParticipation(box,event);info.append(box);}
   const details=node('div');details.className='portal-event-details';const practical=node('div');practical.className='portal-event-practical';details.append(practical);info.append(details);
   const clockRow=node('button'),clockIcon=node('span','◷');clockRow.type='button';clockRow.className='portal-event-meta portal-event-time';clockIcon.setAttribute('aria-hidden','true');clockRow.setAttribute('aria-label',clock.textContent+' – Kalender öffnen');clockRow.setAttribute('aria-haspopup','dialog');clockRow.onclick=()=>{const current=latestResult?.events?.find(e=>e.id===event.id);if(current)g.H2OCalendar.show(current);};clockRow.append(clockIcon,clock);practical.append(clockRow);
   for(const [symbol,label,value] of [['📍','Ort',event.location||'GH Wasser'],['👕','Kleidung',event.clothing==='Einsatz'?'Einsatzkleidung':event.clothing]]){if(!value)continue;const row=node('p'),icon=node('span',symbol),text=node('span',value);row.className='portal-event-meta';icon.setAttribute('aria-hidden','true');row.setAttribute('aria-label',label+': '+value);if(label==='Kleidung'&&['Einsatzkleidung','Tagesdienst'].includes(value)){text.className='portal-clothing-label';text.dataset.clothing=value;text.title=value;const full=node('span',value),short=node('span',value==='Einsatzkleidung'?'Einsatzkl.':'Tagesd.');full.className='portal-clothing-full';short.className='portal-clothing-short';short.setAttribute('aria-hidden','true');text.textContent='';text.append(full,short);}row.append(icon,text);practical.append(row);}
   if(event.observerOnly===true&&!event.organizes){
    const marker=node('div');marker.className='portal-observer-info';marker.setAttribute('role','img');marker.setAttribute('aria-label','Nur zur Information');marker.title='Nur zur Information';
    const ns='http://www.w3.org/2000/svg',icon=document.createElementNS?.(ns,'svg');
    if(icon){icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');const circle=document.createElementNS(ns,'circle'),path=document.createElementNS(ns,'path');circle.setAttribute('cx','12');circle.setAttribute('cy','12');circle.setAttribute('r','9');path.setAttribute('d','M12 11.5v5m0-9h.01');icon.append(circle,path);marker.append(icon);}
    details.append(marker);
   }

   const status=node('strong');status.setAttribute('role','status');if(!event.observerOnly&&event.start<=Date.now())status.textContent='Rückmeldung geschlossen';status.className='portal-answer portal-answer-'+event.status;card.append(status);

   const cardDate=node('time');cardDate.className=date.className;cardDate.dateTime=date.dateTime;cardDate.setAttribute('aria-label',[agendaDateFormat.format(stamp),...(globalThis.PublicHolidays?.forDay(day)??[]).map(h=>h.name),...(globalThis.SchoolHolidays?.forDay(day)??[]).map(h=>h.name)].join(' · '));if(day===today)cardDate.setAttribute('aria-current','date');cardDate.append(node('span',agendaWeekdayFormat.format(stamp).replace(/\.$/,'')),node('strong',day.slice(-2)));
   const entry=agendaEntry(event,card,result,{featured,date:cardDate});
   if(openChoices.has(event.id)&&entry.querySelector('.portal-agenda-status')?.dataset.locked==='false')setFirstReply(entry,true);
   content.append(entry);
  }
 }
 // Swap the complete tree once, then retain the visible event/day and its offset.
 if(fragment.nodeType===11)list.replaceChildren(fragment);else list.replaceChildren(...fragment.children);
 agendaSignature=signature;
 linkedPaintReady=result.stale!==true;
 const requestedLink=finishLinkedEvent();
 if(!requestedLink&&!document.getElementById('portal-page-terms')?.hidden){
  if(restoreTodayFocus&&!agendaMoving()){const row=list.querySelector?.('.portal-agenda-day-row[data-today="true"]');if(row){if(restoreAutomaticFocus)row.dataset.agendaAutoFocus='true';row.focus?.({preventScroll:true});}}
  restoreAgendaAnchor(list,scroller,anchor,previousScroll);
 }
 if(typeof globalThis.CustomEvent==='function')globalThis.dispatchEvent?.(new globalThis.CustomEvent('portal-agenda-ready'));
 }
 // Update confirmed replies in place so the rest of the agenda keeps its state.
 function updateReplyCard(event){
  agendaSignature=null;
  responseBadge(latestResult?.events);
  const card=document.getElementById('portal-event-'+event.id);if(!card)return;
  card.dataset.status=event.participation?.state!=='cancelled'&&['yes','excused','maybe'].includes(event.status)?event.status:'open';
  const entry=card.parentElement;
  const trigger=entry.querySelector('.portal-agenda-status'),chooser=entry.querySelector('.portal-agenda-first-reply');
  const focusInChoice=chooser?.contains(document.activeElement);
  paintAgendaStatus(trigger,event,latestResult);
  if(chooser){
   setFirstReply(entry,false);
   const yes=Array.from(chooser.querySelectorAll('button')).find(b=>b.dataset.reply==='yes');
   if(yes){const full=event.status!=='yes'&&fitnessFull(event);yes.dataset.full=String(full);yes.textContent=full?'Dabei (voll)':'Dabei';}
   for(const option of chooser.querySelectorAll('button'))option.setAttribute('aria-pressed',String(option.dataset.reply===event.status));
   if(focusInChoice)trigger.focus({preventScroll:true});
  }
  const count=entry.querySelector('.portal-agenda-confirmed');paintAgendaCount(count,event);
  if(count.tagName==='BUTTON'&&count.hidden){count.hidden=false;count.textContent='Rückmeldungen';count.setAttribute('aria-label','Rückmeldungen ansehen: '+eventTopic(event));}
  paintEventParticipation(card.querySelector('.portal-event-participation'),event);
  const answer=card.querySelector('.portal-answer');if(answer)answer.className='portal-answer portal-answer-'+event.status;

 }
 async function reply(event,status){if(busy||pending||event.status===status)return;pending={eventId:event.id,status,expectedVersion:event.version,requestId:crypto.randomUUID()};await retry();}
 async function retry(){
  if(!pending||busy)return;
  const version=generation,job=pending;
  let outcome='failed';
  busy=true;controls();
  $('status').textContent='Rückmeldung wird gespeichert …';
  replyFeedback(job.eventId,$('status').textContent,'saving');
  try{
   const saved=await api('reply',job);if(version!==generation)return;
   if(saved.ok!==true||saved.status!==job.status||!Number.isSafeInteger(saved.version)||saved.version<job.expectedVersion)throw Error('Der Dienst hat die Speicherung nicht eindeutig bestätigt.');
   pending=null;
   if(latestResult){
    const event=latestResult.events.find(e=>e.id===job.eventId);
    if(event){event.status=saved.status;event.version=saved.version;event.confirmedCount=saved.confirmedCount;if(saved.participation)event.participation=saved.participation;updateReplyCard(event);if(typeof syncNativeWidget==='function')syncNativeWidget(latestResult);}
   }else loaded=false;
   outcome='saved';$('status').textContent='✓ Rückmeldung gespeichert.';confirmAgendaReplyHaptic(saved.status);
  }catch(e){
   if(version===generation){
    if([400,401,403,404,409,423].includes(e.status))pending=null;
    outcome=pending?'uncertain':'failed';
    $('status').textContent=(g.ConnectionStatus?.message(e)||e.message)+(pending?' Speicherung noch nicht bestätigt. Bitte erneut prüfen.':' Bitte aktualisieren.');
   }
  }finally{
   if(version===generation){busy=false;replyFeedback(job.eventId,$('status').textContent,outcome);controls();if(!pending)schedule();}
  }
 }
 // The first upcoming *personal* appointment determines the startup prompt.
 // An answered appointment must not be bypassed to prompt for a later one.
 function startupReplyCandidate(result,now=Date.now()){
  if(!result||result.configured!==true||result.stale===true||!Array.isArray(result.events))return null;
  const event=eventSections(result.events,now).find(e=>e.start>now&&e.canReply!==false&&!e.observerOnly&&!e.organizes&&e.participation?.state!=='cancelled');
  return event&&(!event.status||event.status==='open')?event:null;
 }
 let startupReplyDialog=null;
 function closeStartupReply(){if(startupReplyDialog?.open)startupReplyDialog.close();startupReplyDialog?.remove();startupReplyDialog=null;}
 // Keep the opening request until the first usable calendar response. The
 // production Worker may return an old snapshot while refreshing Google.
 function requestStartupReply(target=''){startupReplyRequest={target,until:Date.now()+45000};}
 function checkStartupReply(result){
  const request=startupReplyRequest;if(!request)return;
  if(Date.now()>request.until||!access||document.hidden||location.hash.startsWith('#checkin=')||g.DeckelMobile?.isResources?.()||document.getElementById('portal-page-terms')?.hidden!==false){startupReplyRequest=null;return;}
  if(!result||result.stale===true)return;
  startupReplyRequest=null;
  if(busy||pending||result!==latestResult||document.querySelector('dialog[open]'))return;
  const event=startupReplyCandidate(result);
  // A widget/calendar link to a different appointment keeps its destination.
  if(!event||(request.target&&event.id!==request.target))return;
  offerStartupReply(result,event,request.target);
 }
 function offerStartupReply(result,event,linkedEvent){
  const dialog=node('dialog'),heading=node('h2','Kannst du dabei sein?'),eyebrow=node('p','Rückmeldung offen'),intro=node('p','Bitte gib uns noch deine Rückmeldung.');
  heading.id='portal-start-reply-title';heading.tabIndex=-1;heading.setAttribute('autofocus','');
  dialog.className='portal-start-reply-dialog';dialog.id='portal-start-reply';dialog.setAttribute('aria-labelledby',heading.id);
  eyebrow.className='portal-start-reply-eyebrow';intro.className='portal-start-reply-intro';
  const details=node('div'),when=node('p',date(event)),title=node('h3',eventTopic(event)),place=node('p',event.location||'GH Wasser');
  details.className='portal-start-reply-event';when.className='portal-start-reply-date';place.className='portal-start-reply-place';
  details.append(when,title,place);
  const choices=node('div'),feedback=node('p'),retryButton=node('button','Erneut prüfen'),fallback=node('button','Zu den Terminen');
  choices.className='portal-start-reply-choices';choices.setAttribute('role','group');choices.setAttribute('aria-label','Deine Rückmeldung wählen');
  feedback.className='portal-start-reply-feedback';feedback.setAttribute('role','status');feedback.hidden=true;
  retryButton.type='button';retryButton.className='portal-start-reply-retry';retryButton.hidden=true;
  fallback.type='button';fallback.className='portal-start-reply-fallback';fallback.hidden=true;
  let saving=false;
  const options=[];
  const setSaving=value=>{saving=value;fallback.disabled=value;retryButton.disabled=value;for(const option of options)option.disabled=value||option.dataset.full==='true'||!!pending;};
  const dismiss=()=>{closeStartupReply();if(linkedEvent){scrollLinkedEvent(linkedEvent);return;}const today=$('events')?.querySelector('.portal-agenda-day-row[data-today="true"]');if(today){today.scrollIntoView({block:'start',inline:'nearest',behavior:'instant'});today.dataset.agendaAutoFocus='true';today.focus({preventScroll:true});}else document.getElementById('portal-menu-title')?.focus({preventScroll:true});};
  const submit=async(status,again=false)=>{
   if(saving||busy||startupReplyDialog!==dialog)return;
   const current=latestResult?.events?.find(e=>e.id===event.id);
   if(!again&&(pending||startupReplyCandidate(latestResult)?.id!==event.id||!current||(status==='yes'&&fitnessFull(current)))){feedback.hidden=false;feedback.textContent='Der Termin hat sich geändert. Bitte in den Terminen prüfen.';fallback.hidden=false;return;}
   if(again&&pending?.eventId!==event.id)return;
   const requested=again?pending.status:status;
   setSaving(true);feedback.hidden=false;feedback.textContent='Rückmeldung wird gespeichert …';retryButton.hidden=true;fallback.hidden=true;
   if(again)await retry();else await reply(current,requested);
   if(startupReplyDialog!==dialog)return;
   const saved=latestResult?.events?.find(e=>e.id===event.id);
   if(!pending&&saved?.status===requested){dismiss();return;}
   setSaving(false);feedback.textContent=$('status').textContent;
   retryButton.hidden=pending?.eventId!==event.id;fallback.hidden=false;
   // A definite conflict requires a fresh list before another reply; allow leaving.
   if(!pending)for(const option of options)option.disabled=true;
  };
  for(const [status,label,symbol] of [['yes','Dabei','✓'],['excused','Absage','×'],['maybe','Unsicher','?']]){
   if(status==='maybe'&&!result.uncertainReplies)continue;
   const option=node('button'),icon=node('span',symbol),text=node('span',label);
   option.type='button';option.dataset.reply=status;option.dataset.full=String(status==='yes'&&fitnessFull(event));option.disabled=option.dataset.full==='true';
   if(option.disabled)text.textContent='Dabei (voll)';
   icon.className='portal-start-reply-icon';icon.setAttribute('aria-hidden','true');option.append(icon,text);option.onclick=()=>submit(status);choices.append(option);options.push(option);
  }
  retryButton.onclick=()=>submit(null,true);fallback.onclick=dismiss;
  dialog.addEventListener('cancel',e=>{e.preventDefault();if(!saving)dismiss();});
  dialog.append(eyebrow,heading,intro,details,choices,feedback,retryButton,fallback);
  if(typeof dialog.showModal!=='function')return;
  document.body.append(dialog);startupReplyDialog=dialog;try{dialog.showModal();}catch{closeStartupReply();}
 }
 function clear({preserveNativeState=false}={}){agendaSignature=null;agendaTouch=false;agendaScrollAt=-Infinity;agendaGestureUntil=-Infinity;startupReplyRequest=null;closeStartupReply();if(!preserveNativeState&&typeof syncNativeWidget==='function')syncNativeWidget(null);responseBadge();g.DeckelPush?.clear({unsubscribeNative:!preserveNativeState});g.PortalYearPlan?.lock();g.PortalHydrantsView?.clear();g.PortalTraining?.clear();globalThis.PortalEvidenceEditor?.clear();globalThis.H2OIdentity?.setMemberName?.('');const gfTile=document.getElementById('portal-more-breathing-tile');if(gfTile)gfTile.hidden=true;g.H2OGFBreathing?.clear();closeOverview();g.TheaterPhone?.clear();generation++;evidencePriority([]);if($('evidence'))$('evidence').hidden=true;$('evidence-details')?.replaceChildren();if($('evidence-status'))$('evidence-status').textContent='';access=null;busy=false;pending=null;loaded=false;visible=false;deepLinkDone=false;linkedPaintReady=false;latestResult=null;clearTimeout(timer);if($('section'))$('section').hidden=true;$('events')?.replaceChildren();if($('birthday')){$('birthday').hidden=true;$('birthday').textContent='';}if($('status'))$('status').textContent='';g.DeckelMobile?.sync();}
 async function render(snapshot,{onReady,startupReply=false}={}){const p=new URLSearchParams(location.hash.slice(1)),next=snapshot.actions?{...snapshot.actions,alias:g.H2OIdentity?.credentials()?.alias||p.get('a')}:null;if(!next?.central){clear();$('section').hidden=false;$('evidence').hidden=false;$('evidence-status').textContent='Für persönliche Nachweise bitte die Verwaltung um einen verbundenen Portalzugang bitten.';visible=true;$('status').textContent='Für Proben und Termine muss die Verwaltung deinen Portalzugang mit dem Kontodienst verbinden.';g.DeckelMobile?.sync();onReady?.();return;}const changed=next.alias!==access?.alias||next.revision!==access?.revision||next.origin!==access?.origin;if(changed)clear();access=next;if(startupReply)requestStartupReply(new URLSearchParams(location.search).get('event')||'');g.TheaterPhone?.connect(next);$('section').hidden=false;visible=true;g.DeckelMobile?.sync();g.DeckelPush?.render(next);await refresh(onReady);}
 function init(){
  const scroller=document.getElementById('deckel-main'),endTouch=()=>{if(agendaTouch)agendaGestureUntil=agendaNow()+500;agendaTouch=false;agendaScrollAt=agendaNow();};
  scroller?.addEventListener('touchstart',()=>{if(!document.getElementById('portal-page-terms')?.hidden)agendaTouch=true;},{passive:true});
  scroller?.addEventListener('touchend',endTouch,{passive:true});scroller?.addEventListener('touchcancel',endTouch,{passive:true});
  scroller?.addEventListener('wheel',()=>{if(!document.getElementById('portal-page-terms')?.hidden)agendaGestureUntil=agendaNow()+500;},{passive:true});
  scroller?.addEventListener('scroll',()=>{
   if(document.getElementById('portal-page-terms')?.hidden)return;
   agendaScrollAt=agendaNow();
   if(agendaTouch||agendaScrollAt<agendaGestureUntil){
    // Navigation initiated by the member wins over a delayed opening hint.
    startupReplyRequest=null;g.DeckelMobile?.cancelAutomaticFocus?.();
   }
  },{passive:true});
  if($('priority-open'))$('priority-open').onclick=openEvidence;$('refresh').onclick=refresh;g.addEventListener('portal-pagechange',event=>{closeOverview();if(event.detail.page!=='portal-section'||event.detail.previousPage!=='portal-section'){startupReplyRequest=null;closeStartupReply();}if(['portal-section','portal-evidence'].includes(event.detail.page)){refresh();schedule();}else clearTimeout(timer);});$('retry').onclick=retry;document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(timer);else{refresh();schedule();}});g.addEventListener('hashchange',clear);}
 function openEvent(id){
  if(typeof id!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(id))return;
  startupReplyRequest=null;closeStartupReply();const url=new URL(location.href);url.searchParams.set('event',id);history.replaceState(history.state,'',url.pathname+url.search+url.hash);deepLinkDone=false;linkedPaintReady=false;
  // A refresh rebuilds the list. Do not consume the destination on old cards.
  g.DeckelMobile?.jump('portal-section');focusLinkedEvent(id,{preview:true});if(access){requestStartupReply(id);refresh();}
 }
 g.H2OPortal={openEvent,finishLinkedEvent,collapseAnsweredCards,hasFocusedEvent:()=>deepLinkDone,isFitnessTrainer:()=>latestResult?.fitnessTrainer===true,render,clear,api,hasAccess:()=>Boolean(access),audiencePending:()=>Boolean(access&&!latestResult),canCheckIn:()=>Boolean(access&&latestResult&&latestResult.fitnessTrainer!==true),refreshEvidence:()=>refreshEvidence(generation),hasUnsaved:()=>!!pending||!!g.TheaterPhone?.hasUnsaved()||!!globalThis.PortalEvidenceEditor?.hasUnsaved()};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})(globalThis);

