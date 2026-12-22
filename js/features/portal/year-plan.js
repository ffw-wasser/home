/* A read-only annual projection of the existing Google calendar. Private data stays in memory. */
(function(g){
 'use strict';
 const portal=Boolean(document.getElementById('more-year-plan'));
 const $=id=>document.getElementById('year-plan-'+id),node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 const format=(ms,options)=>new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',...options}).format(new Date(ms));
 const dayKey=ms=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ms));
 let year=Number(dayKey(Date.now()).slice(0,4)),events=[],legendColors={},generation=0,privateData=false,loaded=false,loadedYear=null,source='',message='',returnPage='deckel-more';
 function authorized(){return portal?g.H2OPortal?.hasAccess()===true:typeof oneDriveAdministrationReady==='function'&&oneDriveAdministrationReady();}
 function accessCurrent(){return authorized()&&(portal||source===g.DrinksStore.sourceKey());}
 // Clip all-day INFO periods to each month; keep three independent lanes.
 // Further overlaps retain a dated written note rather than covering events.
 function monthRanges(ranges,prefix,days){
  const first=prefix+'-01',last=prefix+'-'+String(days).padStart(2,'0'),ends=[0,0,0];
  return ranges.filter(range=>range.from<=last&&range.to>=first).map(range=>({
   title:range.title,note:range.note,from:range.from,to:range.to,first:Number((range.from<first?first:range.from).slice(-2)),last:Number((range.to>last?last:range.to).slice(-2))
  })).sort((a,b)=>a.first-b.first||b.last-a.last||a.title.localeCompare(b.title,'de')).map(range=>{
   const lane=ends.findIndex(end=>end<range.first);if(lane>=0)ends[lane]=range.last;
   return {...range,lane,labelInDay:lane<0||range.last-range.first+1<5||range.title.length>2.7*(range.last-range.first+1)};
  });
 }
 function render(){
  if(!$('months'))return;
  g.YearPlanPdf?.clear();$('print').disabled=!loaded||!privateData;
  $('heading-year').textContent=year;$('year').value=year;$('prev').disabled=year<=2000;$('next').disabled=year>=2100;
  $('status').textContent=message;
  $('holiday-status').textContent=g.SchoolHolidays.complete(year)?'Landesweite Ferien für '+year+' vollständig erfasst.':'Für '+year+' liegen keine vollständigen Feriendaten vor. Einzelne bekannte Zeiträume werden angezeigt.';
  const observances=new Map();for(const item of g.PublicHolidays.observancesForYear(year)){if(!observances.has(item.date))observances.set(item.date,[]);observances.get(item.date).push(item.name);}
  const today=dayKey(Date.now()),filter=$('filter').value;
  const visible=(portal?events:g.PortalCalendar.withoutDeleted(events,g.DrinksStore.sourceKey())).filter(e=>e.kind!=='birthday'&&(filter==='all'||e.kind===filter));
  const legend=document.querySelector('.year-plan-legend');
  if(legend){legend.replaceChildren(node('span','Ferien hellgelb · Sonntage orange · Feiertage grün'),node('strong','Gruppenfarben:'));for(const group of g.CalendarPresentation.yearLegendStyles(visible,false,legendColors)){const chip=node('span',group.label),swatch=node('i');swatch.style.backgroundColor=group.color;swatch.setAttribute('aria-hidden','true');chip.className='year-plan-legend-chip';chip.prepend(swatch);legend.append(chip);}}
  const next=events.filter(e=>e.kind==='probe'&&e.end>Date.now()).sort((a,b)=>a.start-b.start)[0];
  // Index each event once; mobile must not format every event for every day.
  const byDay=new Map(),ranges=[],first=year+'-01-01',last=year+'-12-31';
  for(const event of visible){
   const starts=dayKey(event.start),ends=dayKey(Math.max(event.start,event.end-1));
   const from=starts<first?first:starts,to=ends>last?last:ends;
   if(event.kind==='info'&&event.allDay===true&&starts<ends&&from<=to){
    ranges.push({from:starts,to:ends,title:String(event.title||'').replace(/^\s*INFO\s*:\s*/i,'').trim()||'Information',note:event.note||''});continue;
   }
   const time=event.allDay?'Ganztägig':format(event.start,{hour:'2-digit',minute:'2-digit'})+' Uhr';
   for(let stamp=Date.parse(from+'T12:00:00Z');Number.isFinite(stamp)&&stamp<=Date.parse(to+'T12:00:00Z');stamp+=86400000){
    const key=new Date(stamp).toISOString().slice(0,10);if(!byDay.has(key))byDay.set(key,[]);byDay.get(key).push({event,starts,time});
   }
  }
  if(legend&&ranges.length){const chip=node('span','INFO-Zeitraum'),swatch=node('i');swatch.style.backgroundColor='#F5CD64';swatch.setAttribute('aria-hidden','true');chip.className='year-plan-legend-chip';chip.prepend(swatch);legend.append(chip);}
  $('months').hidden=portal&&!loaded;$('months').replaceChildren();
  for(let half=0;half<2;half++){
   const grid=node('div');grid.className='year-plan-half';$('months').append(grid);
   for(let month=half*6;month<half*6+6;month++){
    const prefix=year+'-'+String(month+1).padStart(2,'0'),card=node('section');card.className='year-plan-month';card.id='year-plan-month-'+month;
    const current=prefix===today.slice(0,7);if(current)card.classList.add('is-current');
    const heading=node('h2',format(Date.UTC(year,month,15),{month:'long'})+(current?' · aktuell':''));card.append(heading);grid.append(card);
    const days=new Date(Date.UTC(year,month+1,0)).getUTCDate(),segments=monthRanges(ranges,prefix,days),lanes=Math.max(0,...segments.map(range=>range.lane+1));
    card.dataset.infoRanges=JSON.stringify(segments.map(({note,...range})=>range));
    const dayContainer=lanes?node('div'):card;
    if(lanes){dayContainer.className='year-plan-info-grid';dayContainer.style.setProperty('--info-lanes',String(lanes));card.append(dayContainer);}

    for(let day=1;day<=days;day++){
     const key=prefix+'-'+String(day).padStart(2,'0'),noon=Date.parse(key+'T12:00:00Z'),row=node('div');row.className='year-plan-day';
     if(new Date(noon).getUTCDay()===0)row.classList.add('is-sunday');if(key===today)row.classList.add('is-today');
     const date=node('span',day+' '+format(noon,{weekday:'short'}));date.className='year-plan-date';const content=node('div');row.append(date,content);if(lanes)row.style.gridRow=String(day);if(day===days)row.classList.add('is-last-day');dayContainer.append(row);
     if($('holidays').checked)for(const holiday of g.SchoolHolidays.forDay(key)){row.classList.add('is-holiday');if(holiday.start===key||key===year+'-01-01'){const label=node('small',holiday.name);label.className='year-plan-holiday';label.dataset.holidayStart='true';content.append(label);}}
     for(const holiday of g.PublicHolidays.forDay(key)){row.classList.add('is-public-holiday');const label=node('small',holiday.name);label.className='year-plan-public-holiday';content.append(label);}
     for(const name of observances.get(key)||[]){const label=node('small',name);label.className='year-plan-observance';content.append(label);}
     for(const segment of segments.filter(range=>range.first===day&&(range.labelInDay||range.note))){
      const title=segment.title+' · bis '+segment.to.slice(8,10)+'.'+segment.to.slice(5,7)+'.';
      if(segment.note){const details=node('details');details.className='year-plan-info-label';details.append(node('summary',title),node('p',segment.note));content.append(details);}
      else{const label=node('small',title);label.className='year-plan-info-label';content.append(label);}
     }
     for(const {event:e,starts,time:clock} of byDay.get(key)||[]){
      const details=node('details');details.className='year-plan-event '+(e.kind==='probe'?'is-probe':'is-other');
      const time=e.allDay?'Ganztägig':starts<key?'Fortsetzung':clock;
      const groups=g.CalendarPresentation.yearGroupStyles(e.yearGroups,false,e.yearGroupColors,legendColors),stripe=groups.map((group,i)=>group.color+' '+(i*100/groups.length)+'% '+((i+1)*100/groups.length)+'%').join(', ');
      details.style.setProperty('--event-stripe','linear-gradient(to bottom,'+stripe+(groups.length===1?','+groups[0].color:'')+')');
      details.style.setProperty('--event-bg',groups.length===1?groups[0].color+'16':'#f3f6f8');details.dataset.yearGroups=(e.yearGroups||groups.map(group=>group.id).filter(Boolean)).join(',');details.dataset.yearGroupColors=JSON.stringify(groups.map(({label,color,paletteKey})=>({label,color,...(paletteKey?{paletteKey}:{})})));
      details.setAttribute('aria-label',groups.map(group=>group.label).join(' / ')+': '+e.title);
      const summary=node('summary',time+' · '+e.title);details.append(summary);
      if(groups.length>1){const groupLabel=node('small',groups.map(group=>group.label).join(' · '));groupLabel.className='year-plan-event-groups';summary.append(groupLabel);}
      if(e.id===next?.id){details.classList.add('is-next');summary.append(node('small',' · Nächster Termin'));}
      for(const value of [e.location,e.clothing,e.note].filter(Boolean))details.append(node('p',value));details.dataset.note=e.note||'';
      content.append(details);
     }
    }
    for(const segment of segments.filter(range=>range.lane>=0)){
     const bar=node('div');bar.className='year-plan-info-bar';bar.style.gridColumn=String(segment.lane+2);bar.style.gridRow=segment.first+' / '+(segment.last+1);
     bar.dataset.first=String(segment.first);bar.dataset.last=String(segment.last);bar.dataset.title=segment.title;
     bar.title=segment.title+' · '+format(Date.parse(segment.from+'T12:00:00Z'),{day:'2-digit',month:'2-digit'})+' bis '+format(Date.parse(segment.to+'T12:00:00Z'),{day:'2-digit',month:'2-digit'});
     bar.setAttribute('role','img');bar.setAttribute('aria-label',bar.title);
     if(!segment.labelInDay)bar.append(node('span',segment.title));
     dayContainer.append(bar);
    }
   }
  }
 }
 function updateToolsOffset(){
  if(portal)return;const controls=document.querySelector('#yearPlanView>.year-plan-controls'),nav=document.querySelector('.top-nav');
  if(controls&&nav){const position=getComputedStyle(nav).position,offset=['sticky','fixed'].includes(position)?nav.getBoundingClientRect().height:0;controls.style.setProperty('--year-plan-nav-height',offset+'px');}
 }
 function jump(month=Number($('month')?.value||0)){
  updateToolsOffset();const epoch=generation,selected=year;
  requestAnimationFrame(()=>{
   if(epoch!==generation||selected!==year||document.getElementById(portal?'portal-page-more-year-plan':'yearPlanView')?.hidden)return;
   if($('month'))$('month').value=month;
   const card=document.getElementById('year-plan-month-'+month);if(!card)return;
   if(!portal){const tools=document.querySelector('#yearPlanView>.year-plan-controls'),offset=parseFloat(getComputedStyle(tools).top)||0;card.style.scrollMarginTop=(tools.getBoundingClientRect().height+offset+16)+'px';}
   card.scrollIntoView({block:'start',behavior:'auto'});
  });
 }
 async function load(scroll=false,{openPdfOnLoad=false,force=false}={}){
  if(scroll){const today=dayKey(Date.now());year=Number(today.slice(0,4));if($('month'))$('month').value=Number(today.slice(5,7))-1;}
  const directPdf=portal&&openPdfOnLoad,section=document.getElementById('more-year-plan');section?.classList.toggle('year-plan-opening',directPdf);
  const epoch=++generation,selected=year,keep=loaded&&loadedYear===year&&privateData&&accessCurrent();
  if(!keep){events=[];legendColors={};privateData=false;loaded=false;}
  message=keep?'Vorhandene Termine werden angezeigt · Kalender wird aktualisiert …':'Jahresplan wird geladen …';render();
  if(!portal)jump();
  try{
   const privateAccess=authorized(),deadline=Date.now()+35000;let result;
   const remaining=()=>{const ms=deadline-Date.now();if(ms<=0)throw Object.assign(Error('Die Kalenderaktualisierung hat zu lange gedauert. Bitte erneut versuchen.'),{name:'TimeoutError'});return ms;};
   if(portal){
    if(!privateAccess)throw Error('Bitte mit deinem persönlichen H₂O-Zugang anmelden.');
    result=await g.H2OPortal.api('year',{year:selected,background:true,force},{signal:AbortSignal.timeout(remaining())});
    if(epoch!==generation)return;if(!authorized())throw Error('Der Portalzugang wurde gesperrt.');
   }else{
    if(!privateAccess)throw Error('Bitte die vorhandene Cloudflare-Verbindung des Gerätehauses herstellen und den Jahresplan aktualisieren. Eine Verwaltungs-PIN ist nicht erforderlich.');
    const c=await g.DrinksCentral.connection();if(!c)throw Error('Bitte den Kontodienst verbinden.');source=g.DrinksStore.sourceKey();
    if(c.source!==source)throw Error('Der Datenordner wurde gewechselt.');
    // This read-only view uses the configured device connection independently
    // of the administration PIN. Never fall back to the reduced public feed.
    for(let attempt=0;attempt<2;attempt++){
     if(epoch!==generation)return;
     if(!authorized()||source!==g.DrinksStore.sourceKey())throw Error('Die Gerätehaus-Verbindung oder der Datenordner wurde geändert. Bitte erneut laden.');
     try{result=await g.DrinksPush.request(c,'/admin/portal/year',{source:c.source,year:selected,background:true,force},remaining());break;}
     catch(e){const network=e instanceof TypeError||['AbortError','TimeoutError'].includes(e?.name)||/load failed|failed to fetch|networkerror|network request failed/i.test(e?.message||'');if(attempt||!network)throw e;}
    }
    if(epoch!==generation)return;if(!authorized()||source!==g.DrinksStore.sourceKey())throw Error('Die Gerätehaus-Verbindung oder der Datenordner wurde geändert. Bitte erneut laden.');
   }
   if(epoch!==generation)return;
   if(result.year!==selected||!Array.isArray(result.events))throw Error('Für den Jahresplan bitte den aktualisierten Kalenderdienst bereitstellen.');
   const apply=result=>{
    legendColors=result.yearLegendColors||{};events=(portal?result.events:g.PortalCalendar.withoutDeleted(result.events,source)).filter(e=>e.kind!=='birthday'&&Number.isFinite(e.start)&&Number.isFinite(e.end));privateData=privateAccess;loaded=true;loadedYear=selected;
    message=!result.configured?'Google-Kalender noch nicht eingerichtet.':(result.stale?'Kalenderstand veraltet. ':'')+(portal?'Deine freigegebenen Proben und Kalenderinformationen. ':'Vollständiger Jahresplan für das Gerätehaus. ')+(result.fetchedAt?'Stand: '+format(result.fetchedAt,{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}):'');
    render();
   };
   apply(result);if(directPdf)await openPdf();if(!portal||scroll)jump();
   if(result.refreshing){
    message='Vorhandene Termine werden angezeigt · Google-Kalender wird aktualisiert …';$('status').textContent=message;
    const fresh=portal?await g.H2OPortal.api('year',{year:selected,background:false},{signal:AbortSignal.timeout(remaining())}):await g.DrinksCentral.connection().then(c=>{if(!c||c.source!==source)throw Error('Der Datenordner wurde gewechselt.');return g.DrinksPush.request(c,'/admin/portal/year',{source:c.source,year:selected,background:false},remaining());});
    if(epoch!==generation)return;if(!accessCurrent())return lock();
    if(fresh.year!==selected||!Array.isArray(fresh.events))throw Error('Jahresplan konnte nicht aktualisiert werden.');
    apply(fresh);
   }
  }catch(e){if(epoch!==generation)return;if(!authorized()||!portal&&source!==g.DrinksStore.sourceKey()||[401,403].includes(e.status)){lock();message=g.ConnectionStatus?.message(e)||e.message;render();return;}
   if(loaded&&loadedYear===selected){message='Aktualisierung nicht möglich · Zuletzt geladene Termine werden angezeigt. '+(g.ConnectionStatus?.message(e)||e.message);$('status').textContent=message;}else{events=[];legendColors={};privateData=false;message=g.ConnectionStatus?.message(e)||e.message;render();if(!portal)jump();}}finally{if(epoch===generation)section?.classList.remove('year-plan-opening');}
 }
 function eventDeleted(){if(!portal&&loaded&&accessCurrent()){events=g.PortalCalendar.withoutDeleted(events,g.DrinksStore.sourceKey());render();}}
 function lock(){document.getElementById('more-year-plan')?.classList.remove('year-plan-opening');generation++;events=[];legendColors={};privateData=false;loaded=false;loadedYear=null;source='';message=portal?'Bitte den persönlichen Portalzugang erneut öffnen.':'Bitte den Jahresplan über die Gerätehaus-Verbindung erneut laden.';render();}
 function afterView(view){
  const settings=document.getElementById('settingsView'),tab=document.getElementById('settingsTab');
  if(tab){const active=view.startsWith('settings')||view==='adminLoginView';tab.classList.toggle('active',active);if(active)tab.setAttribute('aria-current','page');else tab.removeAttribute('aria-current');}
  if(view==='attendanceView')g.CalendarSidebar?.refresh();else g.CalendarSidebar?.hide();
  if(view==='yearPlanView')load(true);
  else if(privateData||message==='Jahresplan wird geladen …')lock();
 }
 async function openPdf(){
   if(privateData&&!accessCurrent())return lock();
   if(!loaded||!privateData)return;
   const epoch=generation,months=[...$('months').querySelectorAll('.year-plan-month')].map(month=>({title:month.querySelector('h2').textContent.replace(' · aktuell',''),ranges:JSON.parse(month.dataset.infoRanges||'[]'),days:[...month.querySelectorAll('.year-plan-day')].map(row=>({date:row.querySelector('.year-plan-date').textContent,sunday:row.classList.contains('is-sunday'),holiday:row.classList.contains('is-holiday'),publicHoliday:row.classList.contains('is-public-holiday'),holidays:[...row.querySelectorAll('.year-plan-holiday,.year-plan-public-holiday')].map(n=>n.textContent),compactHolidays:[...row.querySelectorAll('.year-plan-public-holiday,.year-plan-holiday[data-holiday-start="true"]')].map(n=>n.textContent),observances:[...row.querySelectorAll('.year-plan-observance')].map(n=>n.textContent),events:[...row.querySelectorAll('.year-plan-event')].map(event=>({title:event.querySelector('summary').firstChild.textContent,details:[...event.querySelectorAll('p')].map(n=>n.textContent).filter(t=>t!==event.dataset.note).join(' · '),note:event.dataset.note||'',yearGroups:event.dataset.yearGroups.split(','),yearGroupColors:JSON.parse(event.dataset.yearGroupColors||'[]')}))}))}));
   return g.YearPlanPdf.open({year,months,legendColors,isCurrent:()=>epoch===generation&&loaded&&privateData&&accessCurrent()});

 }
 function init(){
  if(!$('months'))return;
  if(!portal){const nav=document.querySelector('.top-nav');if(nav&&typeof ResizeObserver==='function')new ResizeObserver(updateToolsOffset).observe(nav);g.addEventListener('resize',updateToolsOffset);updateToolsOffset();document.getElementById('yearPlanTab').onclick=()=>showView('yearPlanView');document.getElementById('plansTab').onclick=()=>showView('plansView');}
  const change=next=>{if(!Number.isInteger(next)||next<2000||next>2100){$('year').value=year;return;}year=next;load();};
  $('prev').onclick=()=>change(year-1);$('next').onclick=()=>change(year+1);$('year').onchange=()=>change(Number($('year').value));
  $('today').onclick=()=>{const today=dayKey(Date.now()),currentYear=Number(today.slice(0,4)),month=Number(today.slice(5,7))-1;if(year!==currentYear){load(true);return;}jump(month);};$('reload').onclick=()=>load(false,{force:true});
  $('print').textContent='Als PDF ansehen';$('print').onclick=openPdf;
  for(const id of ['filter','holidays'])if($(id))$(id).onchange=()=>{if(privateData&&!accessCurrent())return lock();render();};
  const monthLabel=node('label','Monat '),monthSelect=node('select');monthLabel.className='year-plan-month-jump';monthSelect.id='year-plan-month';monthSelect.setAttribute('aria-label','Zum Monat springen');
  for(let month=0;month<12;month++){const option=node('option',format(Date.UTC(2026,month,15),{month:'long'}));option.value=month;monthSelect.append(option);}monthSelect.value=Number(dayKey(Date.now()).slice(5,7))-1;monthLabel.append(monthSelect);$('today').before(monthLabel);
  monthSelect.onchange=()=>jump(Number(monthSelect.value));
  if(portal){
   $('reload').setAttribute('aria-label','Jahresplan aktualisieren');$('print').textContent='Als PDF ansehen';
   // The personal portal has its own authentication and scrolling lifecycle.
   g.addEventListener('portal-pagechange',e=>{if(e.detail?.page==='more-year-plan'){if(e.detail.previousPage&&e.detail.previousPage!=='more-year-plan')returnPage=e.detail.previousPage;load();}else if(privateData||message==='Jahresplan wird geladen …')lock();});
   const other=$('filter').querySelector('option[value="other"]');if(other)other.remove();
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&privateData&&!accessCurrent())lock();});
  setInterval(()=>{if(privateData&&!accessCurrent())lock();},1000);
  let printClosed=[];
  g.addEventListener('beforeprint',()=>{if(privateData&&!accessCurrent())lock();printClosed=[...document.querySelectorAll('.year-plan details:not([open])')];for(const detail of printClosed)detail.open=true;});
  g.addEventListener('afterprint',()=>{for(const detail of printClosed)detail.open=false;printClosed=[];});
  if(portal){render();return;}
  const help=document.getElementById('helpView');if(help){const back=node('button','← Zum Termin');back.type='button';back.className='outline-button';back.onclick=()=>showView('attendanceView');help.prepend(back);}
  render();
 }
 if(portal)g.PortalYearPlan={load,lock,dayKey};else g.YearPlan={load,lock,afterView,dayKey,eventDeleted};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})(globalThis);
