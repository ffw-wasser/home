/* Calendar overview and explicit event selection; starting attendance stays a separate action. */
(function(g){
 'use strict';
 const host=()=>document.getElementById('calendar-sidebar'),node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 const dateLabel=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}),monthLabel=new Intl.DateTimeFormat('de-DE',{month:'long',timeZone:'UTC'}),weekdayLabel=new Intl.DateTimeFormat('de-DE',{weekday:'short',timeZone:'UTC'}),clockLabel=new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit'});
 let expanded=false,monthOffset=0,paintedKey='',paintedPeriod='',paintedLoading=false;
 let generation=0,source='',loadedAt=0,pending=false,cached=null,refreshRequested=false,googleForceRequested=false,latestTiming={},timings=[],archiveVerified=false,archiveLoading=null;
 const eventKey=e=>JSON.stringify([e.id||e.title,e.start,e.end]);
 const now=()=>g.performance?.now?.()??Date.now();
 function recordTiming(values){latestTiming={...latestTiming,...values};timings.push({...latestTiming});if(timings.length>20)timings.shift();}
 function status(message,retry=false){
  if(!host()||host().hidden)return;let box=host().querySelector('.calendar-sidebar-load-status');
  if(!box){box=node('div');box.className='calendar-sidebar-load-status';box.setAttribute('role','status');const header=host().querySelector('.calendar-sidebar-heading');if(header)header.insertBefore(box,header.querySelector('button'));else host().append(box);}
  const label=retry?'Google erneut prüfen':'Google aktualisieren',hasButton=retry||(!pending&&loadedAt);
  if(box.querySelector('small')?.textContent===message&&Boolean(box.querySelector('button'))===Boolean(hasButton)&&(!hasButton||box.querySelector('button').getAttribute('aria-label')===label))return;
  box.replaceChildren(node('small',message));if(hasButton){const button=node('button','↻');button.type='button';button.className='outline-button';button.setAttribute('aria-label',label);button.title=label;button.onclick=()=>{googleForceRequested=true;refreshRequested=true;void refresh();};box.append(button);}
 }
 function setFooterLoading(loading){
  const indicator=document.getElementById('calendarFooterStatus');
  const text=loading?'Kalender wird geladen …':'';
  if(indicator&&indicator.textContent!==text)indicator.textContent=text;
 }
 function stand(){return loadedAt?'Stand '+new Date(Number(cached?.fetchedAt)||loadedAt).toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'}):'';}
 function mountDiagnostics(){
  const help=document.querySelector('#help-connection-recovery > div')||document.getElementById('privacyHelpView');if(!help||document.getElementById('calendar-load-help'))return;
  const box=node('details');box.id='calendar-load-help';box.className='guide-diagnostics';box.append(node('summary','Kalender-Ladezeit prüfen'),node('p','Die letzte Messung bleibt auf diesem Gerät und enthält keine Termin- oder Mitgliederdaten.'));
  const output=node('p'),button=node('button','Messung anzeigen');output.setAttribute('role','status');button.type='button';button.className='outline-button';
  button.onclick=()=>{const t=[...timings].reverse().find(t=>Number.isFinite(t.fetchMs));output.textContent=t?'Letzter Kalenderabruf: '+(t.fetchMs/1000).toLocaleString('de-DE',{maximumFractionDigits:2})+' Sekunden · Aufbereitung: '+t.indexMs+' ms · Darstellung: '+t.renderMs+' ms.':'Noch keine Messung. Öffne zuerst die Kalenderübersicht auf der Gerätehaus-Startseite.';};
  box.append(button,output);help.append(box);
 }
 const day=ms=>dateLabel.format(ms),authorized=()=>typeof oneDriveAdministrationReady==='function'&&oneDriveAdministrationReady(),active=()=>!document.getElementById('attendanceView')?.hidden&&document.getElementById('attendanceView').classList.contains('workflow-stage-1')&&authorized();
 function focusToday(){const scroll=host()?.querySelector('.calendar-sidebar-scroll'),today=day(Date.now());if(!scroll)return;const row=expanded?scroll.querySelector('.is-today'):[...scroll.querySelectorAll('.has-events')].find(n=>n.dataset.date>=today)||scroll.querySelector('.has-events');if(!row)return;const container=expanded&&g.matchMedia('(min-width:761px)').matches?row.parentElement:scroll,heading=expanded?row.parentElement.querySelector('h3'):null;container.scrollTop+=row.getBoundingClientRect().top-container.getBoundingClientRect().top-(heading?.getBoundingClientRect().height||0);}
 function fitExpanded(){
  const box=host();if(!expanded||!box||box.hidden)return;
  const nav=document.querySelector('.top-nav'),bounds=document.getElementById('attendanceView').getBoundingClientRect();
  box.style.setProperty('--calendar-expanded-top',Math.max(8,(nav?.getBoundingClientRect().bottom||0)+8)+'px');
  box.style.setProperty('--calendar-expanded-left',Math.max(8,bounds.left)+'px');
  box.style.setProperty('--calendar-expanded-right',Math.max(8,g.innerWidth-bounds.right)+'px');
 }
 function hide(){paintedKey='';paintedPeriod='';expanded=false;host()?.classList.remove('is-expanded');host()?.replaceChildren();if(host())host().hidden=true;}
 function clear(){generation++;pending=false;setFooterLoading(false);hide();source='';loadedAt=0;cached=null;refreshRequested=false;googleForceRequested=false;latestTiming={};timings=[];archiveVerified=false;archiveLoading=null;}
 function eventDeleted(){if(cached){cached={...cached,events:g.PortalCalendar.withoutDeleted(cached.events,g.DrinksStore.sourceKey())};if(active())paint(cached,cached.year);}}
 async function verifyArchive(){
  if(archiveLoading)return archiveLoading;
  if(!authorized()||typeof g.loadOneDriveHistory!=="function")return false;
  const epoch=generation,origin=source;
  archiveLoading=(async()=>{
    const ok=await g.loadOneDriveHistory()===true;
    if(epoch!==generation||origin!==source||!authorized())return false;
    archiveVerified=ok;
    if(active()&&cached)paint(cached,cached.year);
    return ok;
  })().finally(()=>{archiveLoading=null;});
  return archiveLoading;
 }
 function archiveStatus(e){
  if(e.completedAt)return "completed";
  if(e.end>Date.now())return "future";
  if(!archiveVerified)return "unknown";
  return g.CalendarArchiveStatus?.forEvent?.(e,typeof csvArchive!=="undefined"?csvArchive:null)||"unknown";
 }
 function paint(cal,year){
  const todayKey=day(Date.now()),period=year+':'+monthOffset+':'+todayKey;
  const events=g.PortalCalendar.withoutDeleted(cal.events,g.DrinksStore.sourceKey());
  // Transport timestamps and refresh flags do not change the appointment cards.
  const key=JSON.stringify([period,cal.colors,Boolean(cal.stale),Boolean(cal.loading),Boolean(cal.stale&&!cal.refreshing),events.map(e=>[e,archiveStatus(e),cal.confirmedAt?.has(eventKey(e))])]);
  if(paintedKey===key&&host().querySelector('.calendar-sidebar-scroll')){host().hidden=false;syncSelection();status(cal.loading?'Termine werden geladen …':stand()+(cal.refreshing?' · Wird aktualisiert …':cal.stale?' · Aktualisierung nicht bestätigt':''));return;}
  const previousScroll=host().querySelector('.calendar-sidebar-scroll'),retainPosition=paintedPeriod===period&&previousScroll&&!paintedLoading;
  const scrollTop=previousScroll?.scrollTop||0,monthScroll=[...(previousScroll?.querySelectorAll('section')||[])].map(n=>n.scrollTop);
  const focused=host().contains(document.activeElement)?document.activeElement:null;
  const focusKey=focused?.dataset.calendarEvent,focusLabel=focused?.getAttribute('aria-label');
  const renderStarted=now(),contentRoot=document.createDocumentFragment();host().hidden=false;const header=node('div'),todayButton=node('button','Heute');header.className='calendar-sidebar-heading';todayButton.type='button';todayButton.className='outline-button';todayButton.setAttribute('aria-label','Heute · heutigen Tag anzeigen');const expandButton=node('button'),expandIcon=node('span'),expandLabel=node('span','Kalender vergrößern');expandButton.type='button';expandButton.className='calendar-expand';expandIcon.className='calendar-expand-icon';expandIcon.setAttribute('aria-hidden','true');expandButton.append(expandIcon,expandLabel);expandButton.setAttribute('aria-expanded',String(expanded));expandButton.setAttribute('aria-label',expanded?'Kalender zuklappen':'Kalender vergrößern');header.append(node('h2','Kalender '+year),todayButton,expandButton);contentRoot.append(header);if(cal.stale&&!cal.refreshing)contentRoot.append(node('p','Veralteter Kalenderstand.'));const scroll=node('div');scroll.className='calendar-sidebar-scroll';scroll.id='calendar-sidebar-months';expandButton.setAttribute('aria-controls',scroll.id);contentRoot.append(scroll);const today=day(Date.now()),firstMonth=new Date(Date.UTC(Number(today.slice(0,4)),Number(today.slice(5,7))-1+monthOffset,15)).getUTCMonth(),lastYear=new Date(Date.UTC(year,firstMonth+2,1)).getUTCFullYear(),fromMonth=Date.UTC(year,firstMonth,1,12),toMonth=Date.UTC(year,firstMonth+3,0,12);header.querySelector('h2').textContent='Kalender '+year+(lastYear!==year?' / '+lastYear:'');
   const headingGroup=node('div'),range=node('small',monthLabel.format(fromMonth)+' '+year+' – '+monthLabel.format(toMonth)+' '+lastYear);headingGroup.className='calendar-heading-copy';range.className='calendar-list-period';header.prepend(headingGroup);headingGroup.append(header.querySelector('h2'),range);
   const indexed=new Map();for(const e of g.PortalCalendar.withoutDeleted(cal.events,g.DrinksStore.sourceKey())){if(e.kind==='birthday'||!Number.isFinite(e.start)||!Number.isFinite(e.end))continue;const from=day(e.start),to=day(Math.max(e.start,e.end-1));for(let t=Math.max(Date.parse(from+'T12:00Z'),fromMonth);t<=Math.min(Date.parse(to+'T12:00Z'),toMonth);t+=86400000){const key=new Date(t).toISOString().slice(0,10);if(!indexed.has(key))indexed.set(key,[]);indexed.get(key).push(e);}}
   const indexedAt=now();for(let offset=0;offset<3;offset++){const stamp=new Date(Date.UTC(year,firstMonth+offset,15)),month=stamp.getUTCMonth(),monthYear=stamp.getUTCFullYear(),section=node('section'),heading=node('h3',monthLabel.format(stamp)+(monthYear!==year?' '+monthYear:''));section.setAttribute('aria-label',monthLabel.format(stamp)+' '+monthYear);section.append(heading);scroll.append(section);
    for(let d=1;d<=new Date(Date.UTC(monthYear,month+1,0)).getUTCDate();d++){const key=monthYear+'-'+String(month+1).padStart(2,'0')+'-'+String(d).padStart(2,'0'),stamp=Date.parse(key+'T12:00Z'),row=node('div');row.className='calendar-sidebar-day';row.dataset.date=key;if(indexed.has(key))row.classList.add('has-events');if(new Date(stamp).getUTCDay()===0)row.classList.add('is-sunday');if(key===today)row.classList.add('is-today');row.append(node('strong',d+' '+weekdayLabel.format(stamp)));
     const content=node('div');for(const holiday of g.SchoolHolidays.forDay(key)){row.classList.add('is-holiday');content.append(node('small',holiday.name));}for(const holiday of g.PublicHolidays.forDay(key)){const label=node('small',holiday.name);label.className='year-plan-public-holiday';content.append(label);}for(const e of indexed.get(key)||[]){const time=e.allDay?'Ganztägig':clockLabel.format(e.start)+' Uhr',selectable=e.approved===true&&e.kind==='probe'&&(e.attendanceRequired!==false||e.completedAt)&&cal.confirmedAt?.has(eventKey(e)),recordState=archiveStatus(e),completed=recordState==='completed',overdue=selectable&&recordState==='open',review=selectable&&recordState==='review',unknown=selectable&&recordState==='unknown',item=node(selectable?'button':'div'),style=g.CalendarPresentation.style(e,cal.colors);item.className='calendar-sidebar-event';if(overdue)item.classList.add('is-past-unrecorded');if(review||unknown)item.classList.add('is-past-review');if(selectable){item.type='button';item.dataset.calendarEvent=e.id;item.setAttribute('aria-label',(completed?'Abgeschlossenen Termin korrigieren: ':overdue?'Vergangenen Termin nachtragen: ':review?'Vergangenen Termin in Historie prüfen: ':'Termin erfassen: ')+e.title);item.onclick=async()=>{if(!active()||source!==g.DrinksStore.sourceKey())return;if(e.end<=Date.now()){
      if(e.completedAt){await g.openCompletedCalendarEvent?.(e);return;}
      const checked=await verifyArchive();
      if(!checked){if(typeof showToast==="function")showToast("Cloudflare-Historie nicht geprüft. Nachtragen zum Schutz vor Doppelberichten gesperrt.","error");return;}
      const state=archiveStatus(e);
      if(state==="completed"){await g.openCompletedCalendarEvent?.(e);return;}
      if(state==="review"){if(typeof showToast==="function")showToast("Für diesen Tag gibt es einen möglicherweise passenden Bericht. Bitte zuerst in der Historie prüfen.","info");return;}
      if(state!=="open")return;
     }
     const confirmedAt=cached?.confirmedAt.get(eventKey(e));
     if(confirmedAt&&active()&&source===g.DrinksStore.sourceKey()&&g.PortalAdmin?.selectCalendarEvent(e.id,e,confirmedAt)){expanded=false;layout();focusToday();if(e.end<=Date.now()&&typeof continueToAttendance==='function')continueToAttendance();else document.getElementById('continueToAttendanceButton')?.focus();}};}item.style.borderColor=style.accent;item.style.background=style.background;
     const sheet=node('span'),sheetMonth=node('span',new Intl.DateTimeFormat('de-DE',{month:'short',timeZone:'UTC'}).format(stamp).replace('.','').toLocaleUpperCase('de-DE')),sheetDay=node('strong',String(d));sheet.className='calendar-date-sheet';sheetMonth.className='calendar-date-month';sheetDay.className='calendar-date-number';sheet.append(sheetMonth,sheetDay);sheet.setAttribute('aria-hidden','true');
     const titleParts=e.title.split(' · '),copy=node('span'),title=node('strong',titleParts[0]+(completed?' · Abgeschlossen · Korrigieren':'')),detail=node('span',new Intl.DateTimeFormat('de-DE',{weekday:'long',timeZone:'UTC'}).format(stamp)+' · '+[titleParts.slice(1).join(' · '),e.location,e.clothing,e.attendanceRequired===false&&!completed?'Nur Rückmeldung':''].filter(Boolean).join(' · '));copy.className='calendar-event-copy';detail.className='calendar-event-detail';copy.append(title,detail);const timeNode=node('span',time);timeNode.className='calendar-event-time';item.append(sheet,copy,timeNode);item.setAttribute('aria-label',(item.getAttribute('aria-label')||e.title)+' · '+d+'. '+monthLabel.format(stamp)+' '+monthYear+' · '+time);if(overdue||review||unknown){const hint=node('small',overdue?'Erfassung offen · Nachtragen':review?'Bericht prüfen · Historie':'Abschluss wird geprüft');hint.className='calendar-past-status';copy.append(hint);}if(e.note)copy.append(node('p',e.note));content.append(item);}row.append(content);section.append(row);}
   }const months=[...scroll.querySelectorAll('section')];const empty=node('p','Keine Termine in diesem Zeitraum. Die 3-Monatsansicht zeigt auch Feiertage und Ferien.');empty.className='calendar-list-empty';empty.hidden=indexed.size>0;scroll.append(empty);
   function layout(){range.hidden=expanded;header.querySelector('h2').textContent=expanded?'Kalender '+year+(lastYear!==year?' / '+lastYear:''):'Die nächsten Termine';host().classList.toggle('is-expanded',expanded);fitExpanded();expandIcon.innerHTML='<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="'+(expanded?'M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5':'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5')+'"/></svg>';expandLabel.textContent=expanded?'Terminliste':'3 Monate';expandButton.setAttribute('aria-expanded',String(expanded));expandButton.setAttribute('aria-label',expanded?'Kalender zuklappen':'Kalender vergrößern');expandButton.title=expanded?'Kalender zuklappen':'Kalender vergrößern';months.forEach(section=>{section.tabIndex=expanded?0:-1;section.scrollTop=0;});scroll.scrollTop=0;}

   expandButton.onclick=()=>{expanded=!expanded;layout();focusToday();};const previous=node('button','‹'),next=node('button','›');for(const [button,delta,label] of [[previous,-1,'Vorheriger Monat'],[next,1,'Nächster Monat']]){button.type='button';button.className='outline-button';button.setAttribute('aria-label',label);button.dataset.calendarMonth=String(delta);button.disabled=pending||cal.loading===true;button.onclick=()=>{if(pending)return;monthOffset+=delta;cached=null;loadedAt=0;refreshRequested=true;refresh();};}header.insertBefore(previous,todayButton);header.insertBefore(next,expandButton);todayButton.onclick=()=>{if(monthOffset){monthOffset=0;cached=null;loadedAt=0;refreshRequested=true;refresh();}else focusToday();};host().replaceChildren(contentRoot);layout();
   if(retainPosition){scroll.scrollTop=scrollTop;months.forEach((section,i)=>section.scrollTop=monthScroll[i]||0);}else focusToday();
   if(focused){const replacement=[...host().querySelectorAll('button')].find(n=>focusKey?n.dataset.calendarEvent===focusKey:focusLabel&&n.getAttribute('aria-label')===focusLabel);replacement?.focus({preventScroll:true});}
   paintedKey=key;paintedPeriod=period;paintedLoading=Boolean(cal.loading);syncSelection();recordTiming({indexMs:Math.round(indexedAt-renderStarted),renderMs:Math.round(now()-indexedAt)});status(cal.loading?'Termine werden geladen …':stand()+(cal.refreshing?' · Wird aktualisiert …':cal.stale?' · Aktualisierung nicht bestätigt':''));}
 function syncSelection(){
  const selected=g.PortalAdmin?.selectedEvent?.()?.id;
  host()?.querySelectorAll('[data-calendar-event]').forEach(button=>{const active=button.dataset.calendarEvent===selected;button.classList.toggle('is-selected',active);button.setAttribute('aria-pressed',String(active));});
 }
 async function refresh(){
  if(!host())return;fitExpanded();
  if(!authorized()){clear();return;}
  if(!active()){hide();return;}
  const todayKey=day(Date.now()),reference=new Date(Date.UTC(Number(todayKey.slice(0,4)),Number(todayKey.slice(5,7))-1+monthOffset,15)),key=g.DrinksStore.sourceKey(),monthKey=reference.toISOString().slice(0,7),year=Number(monthKey.slice(0,4)),lastYear=new Date(Date.UTC(year,Number(monthKey.slice(5,7))+1,1)).getUTCFullYear();
  if(source&&key!==source)clear();source=key;
  if(cached&&cached.monthKey!==monthKey){cached=null;loadedAt=0;}
  // Retain authorized data only in memory across navigation, never on disk.
  // A known calendar appears immediately while an expired snapshot refreshes.
  if(cached&&host().hidden)paint(cached,year);
  if(pending){if(host().hidden)paint({year,events:[],loading:true},year);if(cached)status(stand()+' · Wird aktualisiert …');return;}if(cached&&!refreshRequested&&Date.now()-loadedAt<300000){status(stand()+(cached.refreshing?' · Wird aktualisiert …':cached.stale?' · Aktualisierung nicht bestätigt':''),cached.stale&&!cached.refreshing);return;}
  const forceGoogle=googleForceRequested;googleForceRequested=false;let displayError=false;const epoch=++generation;pending=true;setFooterLoading(true);refreshRequested=false;host().hidden=false;
  if(!cached)paint({year,events:[],loading:true},year);
  else status(stand()+' · Wird aktualisiert …');
  const requestStarted=now();latestTiming={};
  const current=()=>epoch===generation&&authorized()&&source===g.DrinksStore.sourceKey()&&day(Date.now()).slice(0,7)===todayKey.slice(0,7);
  try{
   const c=await g.DrinksCentral.connection();
   // Resolving the device connection initializes DrinksStore on a cold start.
   // Adopt only that first source; a known source change or cleared generation
   // must still discard the response, including after logout.
   if(!key&&!source&&epoch===generation&&authorized()&&c?.source&&c.source===g.DrinksStore.sourceKey())source=c.source;
   if(!current())return;if(!c||c.source!==source)throw Object.assign(Error('Bitte Gerätehaus-Verbindung prüfen.'),{status:403});
   const years=lastYear===year?[year]:[year,lastYear];
   const snapshots=new Map();
   function publish(refreshing=false){
    const loaded=years.flatMap(year=>snapshots.has(year)?[snapshots.get(year)]:[]);
    const unique=new Map(),confirmedAt=new Map();
    for(const snapshot of loaded){
     const stamp=snapshot.stale?0:Number(snapshot.fetchedAt)||Date.now();
     for(const event of snapshot.events){
      const key=eventKey(event);
      if(!unique.has(key)||(stamp>0&&stamp>=(confirmedAt.get(key)??0)))unique.set(key,event);
      if(stamp>(confirmedAt.get(key)??0))confirmedAt.set(key,stamp);
     }
    }
    const cal={...loaded[0],year,monthKey,events:[...unique.values()],confirmedAt,stale:loaded.some(cal=>cal.stale),refreshing:refreshing||loaded.some(cal=>cal.refreshing)};
    latestTiming.fetchMs=Math.round(now()-requestStarted);
    cached=cal;loadedAt=Date.now();if(active())paint(cal,year);if(!archiveVerified&&!archiveLoading)void verifyArchive();
   }
   async function read(year,background,force=false){
    const snapshot=await g.DrinksPush.request(c,'/admin/portal/year',{source:c.source,year,background,force,view:'agenda'},35000);
    if(!current())return;
    if(snapshot.year!==year||!Array.isArray(snapshot.events))throw Error('Kalender bitte aktualisieren.');
    snapshots.set(year,snapshot);
   }
   // Show the first confirmed year while the other is still loading. During
   // a refresh keep the existing complete view until the responses arrive.
   const showPartial=!cached&&years.length>1;
   await Promise.all(years.map(async year=>{
    await read(year,!forceGoogle,forceGoogle);
    if(current()&&showPartial&&snapshots.size===1&&!displayError)publish(true);
   }));
   if(!current())return;
   publish();
   const updating=years.filter(year=>snapshots.get(year).refreshing);
   if(updating.length){
    // The Worker has already started these refreshes. Join only those years.
    await Promise.all(updating.map(year=>read(year,false)));
    if(!current())return;
    publish();
   }
   if(forceGoogle){const updated=await g.PortalAdmin?.refreshAttendance?.(true,true);if(updated===false){displayError=true;status('Google-Kalender teilweise aktualisiert. Die Erfassungsliste konnte nicht bestätigt werden.',true);}}
  }catch(e){displayError=true;if(current()&&[401,403].includes(Number(e.status))){clear();if(active()){host().hidden=false;host().replaceChildren(node('h2','Kalender'),node('p',g.ConnectionStatus?.message(e)||e.message));}}else if(current()&&active()){if(cached){if(cached.refreshing)refreshRequested=true;cached.refreshing=false;}const message=node('p',g.ConnectionStatus?.message(e)||e.message);if(!cached)host().replaceChildren(node('h2','Kalender'));status((cached?stand()+' · ':'')+message.textContent,true);}}
  finally{if(epoch===generation){pending=false;if(!googleForceRequested||!active())setFooterLoading(false);host()?.querySelectorAll('[data-calendar-month]').forEach(button=>button.disabled=false);if(active()&&cached&&!displayError)status(stand()+(cached.stale?' · Aktualisierung nicht bestätigt':''),cached.stale);if(googleForceRequested&&active()){refreshRequested=true;void refresh();}}}
 }
 g.CalendarSidebar={refresh,hide,clear,eventDeleted,syncSelection,diagnostics:()=>timings.map(t=>({...t}))};g.addEventListener('resize',refresh);document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(cached&&active()){paint(cached,cached.year);focusToday();}refresh();}});setInterval(refresh,60000);setInterval(()=>{if(!authorized()){g.PortalCalendar.forgetDeletions();if(source)clear();}else if(source&&source!==g.DrinksStore.sourceKey()){g.PortalCalendar.forgetDeletions();clear();}else if(source&&!active()&&!host()?.hidden)hide();},1000);document.addEventListener('DOMContentLoaded',()=>{mountDiagnostics();const nav=document.querySelector('.top-nav');if(nav&&g.ResizeObserver)new ResizeObserver(fitExpanded).observe(nav);g.visualViewport?.addEventListener('resize',fitExpanded);refresh();},{once:true});
})(globalThis);
