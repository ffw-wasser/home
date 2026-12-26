/* iPad administration and attendance projection. RSVP never creates attendance records. */
(function(g){
 'use strict';const VIEW='settingsPortalView',CALENDAR='settingsCalendarView',$=id=>document.getElementById(id==='status'&&!document.getElementById(CALENDAR).hidden?'portal-calendar-admin-status':'portal-admin-'+id),node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};let generation=0,busy=false,list=[],selected=null,selectedYearFetchedAt=0,manualNoCalendar=false,replyData=null,lastLoad=0,loading=false,attendanceRefreshPending=false,attendanceForcePending=false,attendanceAccess=null,attendanceEpoch=0,manual=null,rosterKey=null,rosterBusy=false,rosterStatus={kind:"pending",text:"Mitglieder noch nicht mit dem Handyportal abgeglichen."},rosterSyncedAt=null,rosterResyncRequested=false,calendarGeneration=0,calendarInitialized=false,reviewLoading=false,reviewLastLoad=0,reviewSnapshot=null,reviewShowSaved=true,reviewEdited=new Set(),reviewFilter='all',reviewQuery='',reviewOpen=new Set(),reviewPinned=new Set();
 const editRequest=/(?:^\?|&)editEvent=([A-Za-z0-9_-]{43})(?:&|$)/.exec(g.location?.search||'')?.[1],editEvent=/^[A-Za-z0-9_-]{43}$/.test(editRequest||'')?editRequest:null;let editOpened=false;
 const date=e=>new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',day:'2-digit',month:'2-digit',year:'numeric',...(e.allDay?{}:{hour:'2-digit',minute:'2-digit'})}).format(new Date(e.start));
 function admin(){if(!requireAdmin(!document.getElementById(CALENDAR).hidden?CALENDAR:VIEW))throw Error('Bitte die Administration entsperren.');}
 async function connection(){const c=await g.DrinksCentral.connection();if(!c)throw Error('Bitte zuerst den bestehenden Kontodienst verbinden.');return c;}
 async function request(path,data={},options={}){
  const version=generation,source=g.DrinksStore.sourceKey(),c=await connection();
  const current=()=>{if(version!==generation)throw Error('Zugang wurde geändert. Bitte erneut öffnen.');if(source!==c.source||g.DrinksStore.sourceKey()!==source){lock();throw Error('Mitgliederordner wurde geändert. Bitte erneut öffnen.');}};
  const send=()=>{current();return g.DrinksPush.request(c,'/admin/portal/'+path,{source:c.source,...data});};
  const retryableRead=['config','groups','list'].includes(path)&&!Object.keys(data).length;
  try{
   let result;
   try{result=await send();}
   catch(error){
    const networkError=error instanceof TypeError||['NetworkError','TimeoutError','AbortError'].includes(error.name);
    if(!retryableRead||g.navigator?.onLine===false||(!networkError&&![502,503,504].includes(error.status)))throw error;
    await new Promise(resolve=>setTimeout(resolve,350));
    result=await send();
   }
   current();if(Array.isArray(result.events))result.events=g.PortalCalendar.withoutDeleted(result.events,source);if((['private-calendar','classify','groups','colors','google-colors','display'].includes(path)&&Object.keys(data).length>0)||(path==='list'&&data.force===true&&!options.keepSidebar))g.CalendarSidebar?.clear();return result;}
  catch(e){if(e.status===404&&e.message==='Nicht gefunden.')throw Error('Bitte zuerst den bestehenden Cloudflare-Worker für das H₂O Portal aktualisieren.');throw Object.assign(Error(g.ConnectionStatus?.message(e)||e.message),{status:e.status});}
 }

 let groupSnapshot=null,groupDraft=null,groupsDirty=false,groupEditing=null,calendarSection='events';
 const reviewEditors=new Map(),reviewSelection=new Set(),expandedGroups=new Set();let selectingEvents=false,expiryTimer=null;
 const currentEvent=e=>Number.isFinite(e.end)&&e.end>Date.now();
 const needsReview=e=>!!e.googleIssues?.length||e.kind!=='info'&&e.automatic!==false&&!e.approved||e.kind==='birthday'&&!e.memberId||e.kind==='probe'&&(!e.approved||Array.isArray(e.recipientIds)&&!e.recipientIds.length);
 const sortedPeople=people=>[...people].sort((a,b)=>String(a.name).localeCompare(String(b.name),'de'));
 function nameList(ids,roster){
  const known=new Map((roster||[]).map(p=>[p.id,p]));const people=ids===null?[...known.values()]:[...new Set(ids)].map(id=>known.get(id)||{id,name:'Zuordnung nicht im aktuellen Mitgliederstand gefunden'});
  const list=node('ul');list.className='portal-name-list';for(const person of sortedPeople(people)){const item=node('li',person.name);item.dataset.memberId=person.id;list.append(item);}return list;
 }
 function cancelChanges(){
  if(g.GoogleCalendarAdmin&&!g.GoogleCalendarAdmin.cancel())return false;
  if(g.CalendarDisplayAdmin&&!g.CalendarDisplayAdmin.cancel())return false;
  if(busy){showToast('Bitte warten, bis die Speicherung abgeschlossen ist.','error');return false;}
  if((reminderDirty||groupsDirty||reviewEdited.size)&&!confirm('Ungespeicherte Änderungen verwerfen?'))return false;
  if(reminderDirty){reminderDirty=false;void loadReminderPolicy();}
  for(const editor of reviewEditors.values())editor.close();
  if(groupsDirty||groupEditing){groupsDirty=false;groupEditing=null;groupDraft=groupSnapshot?structuredClone(groupSnapshot.groups):null;paintGroups();}
  return true;
 }
 function beforeView(view){if(view!==CALENDAR){g.CalendarGroupAccessAdmin?.forget();g.CalendarPrivateSourceAdmin?.forget();}return view===CALENDAR||view==='adminLoginView'||document.getElementById(CALENDAR).hidden?true:cancelChanges();}
 function showCalendarSection(section,force=false){
  if(!force&&section!==calendarSection&&!cancelChanges())return false;
  calendarSection=section;if(section!=='connection'){g.CalendarGroupAccessAdmin?.forget();g.CalendarPrivateSourceAdmin?.forget();}
  for(const key of ['events','groups','connection']){
   const panel=document.getElementById('portal-calendar-'+key),button=document.getElementById('portal-calendar-nav-'+key);
   if(panel)panel.hidden=key!==section;if(button)button.setAttribute('aria-pressed',String(key===section));
  }
  if(reviewSnapshot)reviewControls();
  return true;
 }
 const groupSources={active:'Kennzeichen: aktive Mitglieder',agt:'Kennzeichen: Atemschutz',leader:'Kennzeichen: Gruppenführer',age:'Kennzeichen: Altersabteilung',committee:'Kennzeichen: Ausschuss',manual:'Manuell hinterlegte Mitglieder'};
 function paintHelpGroups(){
  const host=document.getElementById('calendar-help-groups');if(!host)return;host.replaceChildren();
  const groups=(groupSnapshot?.groups||[]).filter(group=>group.enabled);
  if(!groups.length){host.append(node('p','Noch keine aktiven Gruppen gespeichert. Mit „Neue Gruppe“ eine Gruppe anlegen.'));return;}
  for(const group of groups){const card=node('article'),title=node('h4',group.name);card.className='calendar-help-group';card.setAttribute('role','listitem');card.append(title,node('p',g.PortalGroups.members(group,{members:groupSnapshot.members}).length+' zugeordnete Personen'));host.append(card);}
 }
 async function loadGroups(){
  if(groupsDirty)return;
  const version=generation,data=await request('groups');if(version!==generation||groupsDirty)return;admin();groupSnapshot=data;groupDraft=structuredClone(data.groups);paintGroups();paintHelpGroups();
 }
 function paintGroups(){
  const host=document.getElementById('portal-keyword-groups');if(!host||!groupSnapshot||!groupDraft)return;
  host.replaceChildren();
  const toolbar=node('div');toolbar.className='portal-calendar-actions';
  const add=node('button','Neue Gruppe'),reload=node('button','Erneut laden');add.type=reload.type='button';add.className='primary-button';reload.className='outline-button';toolbar.append(add,reload);host.append(toolbar);
  const status=node('p',groupsDirty?'Änderungen noch nicht gespeichert.':'Gespeicherte Gruppen · '+(groupSnapshot.rosterUpdatedAt?'Mitgliederstand: '+new Date(groupSnapshot.rosterUpdatedAt).toLocaleString('de-DE'):'Mitgliederstand geladen'));
  status.setAttribute('role','status');host.append(status);
  const mark=()=>{groupsDirty=true;status.textContent='Änderungen noch nicht gespeichert.';};
  const beginEdit=id=>{if(groupEditing===id)return;if(!cancelChanges())return;groupEditing=id;paintGroups();};
  add.onclick=()=>{if(!cancelChanges())return;const id=crypto.randomUUID();groupDraft.push({id,name:'Neue Gruppe',keywords:[],source:'manual',memberIds:[],enabled:true,general:false});groupEditing=id;mark();paintGroups();};
  reload.onclick=()=>{if(!cancelChanges())return;return run(async()=>{await loadGroups();await reviewCalendar();},status);};
  const observers=node('details'),observerSummary=node('summary','Beobachter für alle Gruppen'),observerList=node('div'),observerStatus=node('p');
  observers.id='portal-global-observers';observerList.className='portal-recipient-list';observerStatus.setAttribute('role','status');
  observers.append(observerSummary,node('p','Beobachter sehen alle freigegebenen Gruppentermine zur Information. Sind sie selbst als Teilnehmer zugeordnet, können sie abstimmen. Beobachten allein erlaubt keine Rückmeldung oder Erinnerung.'),observerList);
  const observerChecks=[];
  for(const person of sortedPeople(groupSnapshot.members).filter(person=>person.fitnessTrainer!==true)){
   const label=node('label'),check=node('input');check.type='checkbox';check.value=person.id;check.checked=groupSnapshot.observerIds?.includes(person.id)===true;label.append(check,node('span',person.name));observerList.append(label);observerChecks.push(check);
  }
  const observerSave=node('button','Beobachter speichern');observerSave.type='button';observerSave.className='primary-button';
  observerSave.onclick=()=>{const selected=observerChecks.filter(check=>check.checked).map(check=>check.value);if(!cancelChanges())return;return run(async()=>{
   const result=await request('groups',{groups:groupSnapshot.groups,observerIds:selected,expectedVersion:groupSnapshot.version});if(result.version!==groupSnapshot.version+1)throw Error('Beobachter wurden nicht bestätigt. Bitte neu laden.');await loadGroups();await reviewCalendar();
  },observerStatus);};observers.append(observerSave,observerStatus);host.append(observers);
  for(const group of groupDraft){
   const box=node('details');box.className='portal-keyword-card';box.open=expandedGroups.has(group.id)||groupEditing===group.id;box.ontoggle=()=>{if(box.open)expandedGroups.add(group.id);else expandedGroups.delete(group.id);};box.dataset.groupId=group.id;
   const summary=node('summary'),heading=node('h4',group.name),count=node('span'),sourceNote=node('p'),peopleArea=node('div');
   const colorPreview=node('span');colorPreview.className='portal-group-color-preview';colorPreview.setAttribute('aria-hidden','true');
   const refreshColor=()=>{colorPreview.style.backgroundColor=g.CalendarPresentation.yearGroupDesign(group).color;};
   refreshColor();summary.append(colorPreview,heading,count);count.className='portal-group-count';sourceNote.className='portal-review-meta';
   const namesTitle=node('h5'),search=node('input'),names=node('div'),empty=node('p');
   search.type='search';search.className='text-input';search.placeholder='Person in dieser Gruppe suchen';search.setAttribute('aria-label','Person in '+group.name+' suchen');
   const filter=()=>{let shown=0;const query=search.value.trim().toLocaleLowerCase('de');for(const li of names.querySelectorAll('li')){li.hidden=!li.textContent.toLocaleLowerCase('de').includes(query);if(!li.hidden)shown++;}empty.textContent=query&&!shown?'Keine passenden Personen.':'';empty.hidden=!empty.textContent;};
   search.oninput=filter;peopleArea.append(namesTitle,search,names,empty);peopleArea.className='portal-group-people';
   const recount=()=>{
    const ids=g.PortalGroups.members(group,{members:groupSnapshot.members});heading.textContent=group.name;count.textContent=ids.length+' Personen';
    const minimum=group.minimumParticipation??5,maximum=group.maximumParticipation??Math.max(minimum,g.PortalGroups.DEFAULT_FITNESS_MAXIMUM);
    sourceNote.textContent=(group.enabled?'Aktiv':'Deaktiviert')+' · '+groupSources[group.source]+(groupSnapshot.attendanceModeVersion===1?' · '+(group.attendanceRequired===false?'Nur Rückmeldung':'Anwesenheit erfassen'):'')+(groupSnapshot.yearVisibilityVersion===1&&!g.PortalGroups.yearPlanVisible(group)?' · Jahresplan ausgeblendet':'')+(group.general?' · Bei Allgemeinen Proben: Staffel als Mindestbesetzung, Gruppe als Ziel':'')+(g.PortalGroups.normalize(group.name)==='fitness'?' · '+minimum+' bis '+maximum+' Teilnehmende ohne Trainer':'');
    namesTitle.textContent='Zugeordnete Personen ('+ids.length+')';names.replaceChildren(nameList(ids,groupSnapshot.members));search.hidden=ids.length<8;
    filter();if(!ids.length){empty.hidden=false;empty.textContent='Keine Personen zugeordnet.';}
   };
   const edit=node('button','Gruppe bearbeiten');edit.type='button';edit.className='outline-button';edit.onclick=()=>beginEdit(group.id);edit.hidden=groupEditing===group.id;
   box.append(summary,sourceNote,peopleArea,edit);
   if(groupEditing===group.id){
    const form=node('div');form.className='portal-group-editor';
    const field=(label,control)=>{const line=node('label',label);line.append(control);form.append(line);return control;};
    const name=field('Gruppenname',node('input'));name.className='text-input';name.maxLength=80;name.value=group.name;
    let syncColor=refreshColor,abbreviation;
    if(groupSnapshot.yearVisibilityVersion===1){
     const visibility=field('Im Jahresplan anzeigen',node('select'));visibility.className='text-input';visibility.setAttribute('aria-label','Im Jahresplan anzeigen');
     for(const [value,label] of [['show','Ja'],['hide','Nein']]){const option=node('option',label);option.value=value;visibility.append(option);}
     visibility.value=g.PortalGroups.yearPlanVisible(group)?'show':'hide';
     visibility.onchange=()=>{group.yearPlanVisible=visibility.value==='show';mark();};
     form.append(node('p','Nur Jahresplan und PDF. Rückmeldungen bleiben unverändert.'));
    }
    if(groupSnapshot.yearAbbreviationVersion===1){
     abbreviation=field('Kürzel im Jahresplan (optional)',node('input'));abbreviation.type='text';abbreviation.className='text-input';abbreviation.maxLength=16;abbreviation.value=group.yearAbbreviation??'';
     abbreviation.placeholder=g.CalendarPresentation.yearGroupDesign({...group,yearAbbreviation:null}).label;
     const changeAbbreviation=()=>{group.yearAbbreviation=abbreviation.value.trim()||null;mark();};abbreviation.oninput=abbreviation.onchange=changeAbbreviation;
    }

    if(groupSnapshot.yearColorVersion===1){
    const color=field('Farbe im Jahresplan',node('input'));color.type='color';color.className='portal-group-color-input';color.parentElement.className='portal-group-color-field';color.setAttribute('aria-label','Farbe im Jahresplan');
    const resetColor=node('button','Standardfarbe verwenden');resetColor.type='button';resetColor.className='outline-button';form.append(resetColor);
    syncColor=()=>{color.value=g.CalendarPresentation.yearGroupDesign(group).color;resetColor.hidden=group.yearColor==null;refreshColor();};
    syncColor();
    const rememberColor=()=>{group.yearColor=color.value.toUpperCase();mark();syncColor();};color.oninput=rememberColor;color.onchange=()=>{if(color.value.toUpperCase()!==g.CalendarPresentation.yearGroupDesign(group).color)rememberColor();};
    resetColor.onclick=()=>{group.yearColor=null;mark();syncColor();};
    form.append(node('p','Kürzel und Farbe gelten nur für Jahresplan und PDF. Der Gruppenname bleibt für Google bestehen.'));
    }
    name.oninput=()=>{group.name=name.value;mark();heading.textContent=name.value||'Neue Gruppe';if(abbreviation)abbreviation.placeholder=g.CalendarPresentation.yearGroupDesign({...group,yearAbbreviation:null}).label;syncColor();};
    const source=field('Personen zuordnen über',node('select'));source.className='text-input';for(const [value,label] of Object.entries(groupSources)){const opt=node('option',label);opt.value=value;source.append(opt);}source.value=group.source;
    const manual=node('div');manual.className='portal-recipient-list';manual.hidden=group.source!=='manual';
    for(const person of sortedPeople(groupSnapshot.members)){
     const label=node('label'),check=node('input');check.type='checkbox';check.value=person.id;check.checked=group.memberIds.includes(person.id);label.append(check,node('span',person.name));manual.append(label);
     check.onchange=()=>{group.memberIds=group.memberIds.filter(id=>id!==person.id);if(check.checked)group.memberIds.push(person.id);mark();recount();};
    }
    const memberSearch=node('input');memberSearch.type='search';memberSearch.className='text-input';memberSearch.placeholder='Person zur Auswahl suchen';memberSearch.setAttribute('aria-label','Manuelle Gruppenmitglieder suchen');memberSearch.hidden=group.source!=='manual';memberSearch.oninput=()=>{const q=memberSearch.value.trim().toLocaleLowerCase('de');for(const label of manual.children)label.hidden=!label.textContent.toLocaleLowerCase('de').includes(q);};
    source.onchange=()=>{if(source.value==='manual'&&group.source!=='manual'){group.memberIds=g.PortalGroups.members(group,{members:groupSnapshot.members});for(const check of manual.querySelectorAll('input'))check.checked=group.memberIds.includes(check.value);}group.source=source.value;manual.hidden=memberSearch.hidden=group.source!=='manual';mark();recount();};
    form.append(memberSearch,manual,node('p','Automatische Gruppen folgen den hinterlegten Mitgliederkennzeichen. Für eine eigene Auswahl „Manuell hinterlegte Mitglieder“ wählen.'));
    if(g.PortalGroups.normalize(group.name)==='fitness'){
     group.minimumParticipation??=5;
     group.maximumParticipation??=Math.max(group.minimumParticipation,g.PortalGroups.DEFAULT_FITNESS_MAXIMUM);
     for(const [key,label] of [['minimumParticipation','Mindestteilnahme ohne Trainer'],['maximumParticipation','Höchstteilnahme ohne Trainer']]){
      const input=field(label,node('input'));input.type='number';input.className='text-input';input.min='1';input.max='500';input.step='1';input.required=true;input.value=String(group[key]);
      input.oninput=()=>{group[key]=input.valueAsNumber;mark();recount();};
     }
     form.append(node('p','Gilt für alle Fitnesstermine. Zugeordnete Trainer zählen nicht mit.'));
     const trainers=node('fieldset');trainers.append(node('legend','Trainer · nur diese Fitnessgruppe'));for(const person of sortedPeople(groupSnapshot.members)){const label=node('label'),check=node('input');check.type='checkbox';check.checked=group.trainerIds?.includes(person.id)===true;label.append(check,node('span',person.name));trainers.append(label);check.onchange=()=>{group.trainerIds=(group.trainerIds||[]).filter(id=>id!==person.id);if(check.checked)group.trainerIds.push(person.id);mark();};}trainers.append(node('p','Trainerrechte ausschließlich in dieser Fitnessgruppe vergeben. Das Kennzeichen „Gast“ wird unabhängig davon in der Mitgliederakte verwaltet.'));form.append(trainers);}
    if(groupSnapshot.attendanceModeVersion===1){
     const mode=field('Gerätehaus-Anwesenheit',node('select'));mode.className='text-input';mode.setAttribute('aria-label','Gerätehaus-Anwesenheit');
     for(const [value,label] of [['required','Anwesenheit erfassen'],['reply','Nur Rückmeldung']]){
      const option=node('option',label);option.value=value;mode.append(option);
     }
     mode.value=group.attendanceRequired===false?'reply':'required';
     mode.onchange=()=>{group.attendanceRequired=mode.value==='required';mark();recount();};
    }
    const enabled=node('input');enabled.type='checkbox';enabled.checked=group.enabled;field('Gruppe zur Auswahl anbieten ',enabled);enabled.onchange=()=>{group.enabled=enabled.checked;mark();recount();};
    const save=node('button','Gruppe speichern'),cancel=node('button','Abbrechen'),remove=node('button','Gruppe löschen');for(const b of [save,cancel,remove])b.type='button';save.className='primary-button';cancel.className=remove.className='outline-button';remove.className+=' portal-delete-group';
    const feedback=node('p');feedback.setAttribute('role','status');
    const persist=async groups=>{const result=await request('groups',{groups:g.PortalGroups.validate(groups),expectedVersion:groupSnapshot.version});if(result.version!==groupSnapshot.version+1)throw Error('Speicherung nicht bestätigt. Bitte den gespeicherten Stand prüfen.');admin();groupsDirty=false;groupEditing=null;await loadGroups();await reviewCalendar();await refreshAttendance(true);};
    save.onclick=()=>run(()=>persist(groupDraft),feedback);cancel.onclick=()=>{if(cancelChanges())paintGroups();};
    remove.onclick=()=>{if(!confirm('Gruppe „'+group.name+'“ löschen? Die automatische Zuordnung kommender Termine kann sich dadurch ändern.'))return;return run(()=>persist(groupDraft.filter(g=>g.id!==group.id)),feedback);};
    const actions=node('div');actions.className='portal-calendar-actions';actions.append(save,cancel);form.append(actions,feedback,remove);box.append(form);
   }
   recount();host.append(box);
  }

 }
 function renderSyncStatus(){const status=document.getElementById('memberEvidenceSyncStatus');if(status){status.textContent=rosterStatus.text;status.dataset.state=rosterStatus.kind;}const button=document.getElementById('memberEvidenceSync');if(button){button.hidden=!['pending','error'].includes(rosterStatus.kind);button.disabled=rosterBusy||!oneDriveAdministrationReady()||typeof oneDriveStateConfirmed!=='undefined'&&!oneDriveStateConfirmed;}}
 function syncStatus(kind,text){rosterStatus={kind,text};renderSyncStatus();}
 function storageChanged(){g.PortalSubscriptionAdmin?.storageChanged();g.PortalEvidenceAdmin?.storageChanged?.();g.CalendarSidebar?.refresh();
  const access=oneDriveAdministrationReady(),changed=access!==attendanceAccess;
  if(changed){attendanceAccess=access;attendanceEpoch++;}
  const refresh=changed?refreshAttendance(true):Promise.resolve();
  if(typeof oneDriveStateConfirmed!=='undefined'&&!oneDriveStateConfirmed){syncStatus('pending','Auf diesem Gerät gespeichert · Cloudflare-Speicherung noch nicht bestätigt. Handyportal noch nicht aktualisiert.');return refresh;}
  if(!access){syncStatus('pending','Für den Handyabgleich bitte Cloudflare verbinden.');return refresh;}
  if(rosterBusy){rosterResyncRequested=true;return refresh;}
  return Promise.all([refresh,syncRoster().catch(()=>{})]); // Both operations expose failures in their status cards.
 }
 async function syncRoster(force=false){
  if(rosterBusy){rosterResyncRequested=true;return false;}
  if(!oneDriveAdministrationReady()||typeof oneDriveStateConfirmed!=='undefined'&&!oneDriveStateConfirmed){storageChanged();return false;}
  rosterBusy=true;syncStatus('syncing','In Cloudflare gespeichert · Handyportal wird abgeglichen …');
  try{
   const c=await connection(),state=await g.oneDriveReadState();
   const year=new Intl.DateTimeFormat('sv-SE',{year:'numeric',timeZone:'Europe/Berlin'}).format(Date.now());
   const counts=typeof tacticsYearRoleCounts==='function'?tacticsYearRoleCounts(year):new Map();
   const targets=state.roleTargets||{},tacticalRoles=g.TacticsEngine?.GROUP_ROLES||[];
   const staffingProfile=member=>({
    roles:tacticalRoles.filter(role=>role!=='Maschinist'&&Array.isArray(member.roles)&&member.roles.includes(role)),
    vehicles:['LF','TSF'].filter(vehicle=>Array.isArray(member.machinistVehicles)&&member.machinistVehicles.includes(vehicle)),
    year:Number(year),
    actuals:Object.fromEntries(tacticalRoles.filter(role=>counts.has(nameForStorage(member)+'|||'+role)).map(role=>[role,counts.get(nameForStorage(member)+'|||'+role)])),
    targets:Object.fromEntries(tacticalRoles.filter(role=>Number.isInteger(targets[role])&&targets[role]>0&&targets[role]<=99).map(role=>[role,targets[role]]))
   });
   const people=state.members.map(m=>({id:String(m.id),name:[m.lastName,m.firstName].filter(Boolean).join(' '),firstName:m.firstName||'',ageDepartment:m.ageDepartment===true,committeeMember:m.committeeMember===true,fitnessTrainer:m.fitnessTrainer===true,leader:Array.isArray(m.roles)&&m.roles.includes('GF'),replyRoles:[...(Array.isArray(m.roles)&&m.roles.includes('ATF')?['ATF']:[]),...(Array.isArray(m.machinistVehicles)&&m.machinistVehicles.some(v=>['LF','TSF'].includes(v))?['Maschinist']:[])],...(g.TacticsEngine?{staffingProfile:staffingProfile(m)}:{}),agt:m.breathingQualified===true||typeof m.breathingQualified!=='boolean'&&g.MemberEvidence.breathingRelevant(m),evidence:g.MemberEvidence.project({...m,breathingQualified:m.breathingQualified===true||typeof m.breathingQualified!=='boolean'&&g.MemberEvidence.breathingRelevant(m)})})),key=c.origin+':'+c.source+':'+JSON.stringify(people);
   if(key!==rosterKey||force){
    if(g.DrinksStore.sourceKey()!==c.source)throw Error('Mitgliederordner wurde geändert.');
    const saved=await g.DrinksPush.request(c,'/admin/portal/roster',{source:c.source,members:people,agtSource:'member-checkbox',replyFunctionsVersion:1});
    if(saved.evidenceVersion!==1||saved.replyFunctionsVersion!==1)throw Error('Der H₂O-Dienst muss für Nachweise und Funktionsgruppen aktualisiert werden. Danach erneut abgleichen.');
    if(g.DrinksStore.sourceKey()!==c.source)throw Error('Mitgliederordner wurde geändert. Bitte erneut abgleichen.');
    rosterKey=key;rosterSyncedAt=Date.now();
   }
   if(typeof oneDriveStateConfirmed!=='undefined'&&!oneDriveStateConfirmed){syncStatus('pending','Weitere Änderungen warten auf Cloudflare und Handyabgleich.');return false;}
   syncStatus('success','In Cloudflare gespeichert · Handyportal abgeglichen am '+new Date(rosterSyncedAt).toLocaleString('de-DE')+'. Auf dem Handy „Aktualisieren“ wählen.');return true;
  }catch(e){syncStatus('error','Handyportal noch nicht aktualisiert. '+(g.ConnectionStatus?.message(e)||e.message)+' Mit „Nachweise fürs Handy aktualisieren“ erneut versuchen.');throw e;
  }finally{rosterBusy=false;renderSyncStatus();const again=rosterResyncRequested;rosterResyncRequested=false;if(again)storageChanged();}
 }
 async function run(fn,feedback=null){
  if(busy)return;busy=true;const version=generation,buttons=[...document.querySelectorAll('#portal-admin-invite,#portal-admin-restore,#portal-admin-identity-recover,#portal-calendar-administration button,#portal-calendar-administration select,#portal-calendar-administration input,#portal-calendar-administration textarea')].map(button=>[button,button.disabled]);
  for(const [button] of buttons)button.disabled=true;
  try{admin();if(feedback)feedback.textContent='Wird gespeichert …';await fn();}
  catch(e){if(version===generation){const inline=feedback&&feedback.isConnected!==false;$('status').textContent=inline?'':e.message;if(inline)feedback.textContent=e.message;const review=$('review-status');if(!inline&&review&&!document.getElementById(CALENDAR).hidden){review.textContent=e.message;$('review-load').hidden=false;}}}
  finally{busy=false;for(const [button,disabled] of buttons)if(button.isConnected)button.disabled=disabled;document.getElementById('portal-reminder-save').disabled=version!==generation||reminderVersion===null;if(reviewSnapshot)reviewControls();}
 }
 function calendarCategory(e){return e.kind==='probe'?(e.sessionType==='Probe'?'probe':'special'):e.kind==='birthday'?'birthday':e.kind==='info'?'info':'other';}
 function reviewOverview(){
  if(!adminUnlocked||!oneDriveAdministrationReady())return null;
  if(!reviewSnapshot||reviewSnapshot.overviewSource!==g.DrinksStore.sourceKey())return {known:false};
  const events=reviewSnapshot.events.filter(currentEvent);
  return {known:true,count:events.filter(needsReview).length,groups:events.filter(e=>e.googleIssues?.length).length,stale:reviewSnapshot.stale===true,checkedAt:reviewLastLoad};
 }
 function openReview(){
  if(showView(CALENDAR)===false)return;
  reviewShowSaved=false;reviewPinned.clear();reviewFilter='all';reviewQuery='';$('review-search').value='';reviewControls();
  document.getElementById('portal-calendar-nav-events')?.click();
 }
 function matchesReview(e){return currentEvent(e)&&(reviewShowSaved||needsReview(e)||reviewPinned.has(e.id))&&(reviewFilter==='all'||calendarCategory(e)===reviewFilter)&&(!reviewQuery||[e.title,e.location,date(e),e.sessionType,e.attendanceType,e.clothing].filter(Boolean).join(' ').toLocaleLowerCase('de').includes(reviewQuery));}
 function canRelease(e){return currentEvent(e)&&e.start>Date.now()&&e.kind==='probe'&&!e.approved&&(!Array.isArray(e.recipientIds)||e.recipientIds.length>0);}
 function automaticCandidates(){return (reviewSnapshot?.events||[]).filter(e=>matchesReview(e)&&canRelease(e)&&reviewSelection.has(e.id)&&!reviewEdited.has(e.id));}
 function reviewControls(){
  const all=(reviewSnapshot?.events||[]).filter(currentEvent),count=automaticCandidates().length;
  const countsKnown=reviewSnapshot&&(!reviewSnapshot.stale||all.length>0);
  for(const id of reviewSelection)if(!all.some(e=>e.id===id&&matchesReview(e)&&canRelease(e)))reviewSelection.delete(id);
  $('review-auto').hidden=!selectingEvents;$('review-auto').disabled=!count||reviewSnapshot?.stale===true||reviewEdited.size>0||busy;
  $('review-auto').textContent=count+' ausgewählte Termine freigeben';
  $('review-toggle').textContent=countsKnown?'Zu prüfen ('+all.filter(needsReview).length+')':'Zu prüfen';$('review-toggle').setAttribute('aria-pressed',String(!reviewShowSaved));
  $('review-all').textContent=countsKnown?'Alle ('+all.length+')':'Alle';$('review-all').setAttribute('aria-pressed',String(reviewShowSaved));
  $('review-select').setAttribute('aria-pressed',String(selectingEvents));$('review-select').textContent=selectingEvents?'Auswahl beenden':'Mehrere freigeben';$('review-select').hidden=!selectingEvents&&!all.some(e=>matchesReview(e)&&canRelease(e));
  $('review-filter').value=reviewFilter;let shown=0;
  for(const card of $('review-events').children){
   const event=reviewSnapshot.events.find(e=>e.id===card.dataset.eventId);if(!event)continue;
   card.hidden=reviewOpen.has(event.id)?false:!matchesReview(event);if(!card.hidden)shown++;
   const selection=card.querySelector('.portal-release-selection');if(selection){selection.hidden=!selectingEvents||!canRelease(event);const check=selection.querySelector('input');check.checked=reviewSelection.has(event.id);check.disabled=busy||reviewEdited.size>0;}
   reviewEditors.get(event.id)?.expire();
  }
  $('review-filter-count').textContent=reviewSnapshot&&(!reviewSnapshot.stale||shown)?shown+' Termin'+(shown===1?'':'e')+' angezeigt':'';
  $('review-empty').hidden=!reviewSnapshot||reviewSnapshot.stale||shown>0||reviewLoading;$('review-empty').textContent=all.length?'Keine Termine für diese Auswahl.':'Keine kommenden Termine.';
 }
 function scheduleExpiry(){
  if(expiryTimer&&typeof clearTimeout==='function')clearTimeout(expiryTimer);expiryTimer=null;
  const ends=(reviewSnapshot?.events||[]).filter(currentEvent).map(e=>e.end);
  if(ends.length&&typeof setTimeout==='function')expiryTimer=setTimeout(()=>{expiryTimer=null;reviewControls();scheduleExpiry();},Math.min(2147483647,Math.max(1,Math.min(...ends)-Date.now()+1)));
 }
 async function acceptAutomatic(){
  const candidates=automaticCandidates();if(!candidates.length||reviewSnapshot?.stale||reviewEdited.size)return;
  if(!confirm('Diese '+candidates.length+' Termine für die Terminanzeige freigeben?\n\n'+candidates.map(e=>date(e)+' · '+e.title).join('\n')+'\n\nDie angezeigte Personenauswahl bleibt erhalten.'))return;
  return run(async()=>{
   const version=calendarGeneration,snapshot=reviewSnapshot;let expectedVersion=snapshot.rulesVersion,count=0,error='';
   try{for(const e of candidates){if(version!==calendarGeneration)throw Error('Ansicht wurde geändert. Bitte neu laden.');admin();if(!canRelease(e)||!matchesReview(e))throw Error('Die Auswahl ist nicht mehr aktuell. Bitte Termine erneut prüfen.');$('review-status').textContent=count+' / '+candidates.length+' Freigaben gespeichert …';const result=await request('classify',{eventId:e.id,kind:'probe',approved:true,sessionType:e.sessionType||'Sonderprobe',recipientMode:e.recipientMode,expectedGroupsVersion:snapshot.groupsVersion,expectedVersion});expectedVersion=result.version;count++;reviewSelection.delete(e.id);}}
   catch(e){error=e.message;}
   if(version!==calendarGeneration)return;lastLoad=0;await reviewCalendar();$('review-status').textContent=count+' Freigaben bestätigt.'+(error?' Weitere Freigaben nicht bestätigt: '+error:'');
  });
 }
 async function reviewCalendar({automatic=false,snapshot=null,preserveEdits=false}={}){
  reviewControls();if(g.CalendarDisplayAdmin?.dirty())return;
  if(preserveEdits&&(groupsDirty||reviewEdited.size||reviewOpen.size||groupEditing||g.GoogleCalendarAdmin?.dirty()))return;
  if(automatic&&(!calendarInitialized||groupsDirty||reviewEdited.size||reviewOpen.size||groupEditing||busy||reviewLoading||Date.now()-reviewLastLoad<60000))return;
  const version=++calendarGeneration;reviewLoading=true;reviewControls();$('review-load').hidden=true;try{admin();if(!automatic)$('review-status').textContent='Kalendereinträge werden geladen …';const cal=snapshot||await request('list');if(g.CalendarDisplayAdmin?.dirty()||version!==calendarGeneration||(automatic||preserveEdits)&&(reviewEdited.size||reviewOpen.size||groupsDirty||groupEditing||g.GoogleCalendarAdmin?.dirty()))return;admin();if(!groupsDirty&&cal.groupsVersion!==undefined&&(groupSnapshot?.version!==cal.groupsVersion||groupSnapshot?.rosterUpdatedAt!==cal.rosterUpdatedAt))await loadGroups();if(g.CalendarDisplayAdmin?.dirty()||version!==calendarGeneration||(automatic||preserveEdits)&&(reviewEdited.size||reviewOpen.size||groupsDirty||groupEditing||g.GoogleCalendarAdmin?.dirty()))return;reviewLastLoad=Date.now();$('review-load').hidden=!cal.stale;
   const upcoming=g.PortalCalendar.withoutDeleted(cal.events,g.DrinksStore.sourceKey()).filter(e=>currentEvent(e)&&e.kind!=='birthday');
   const previous=reviewSnapshot;
   // Sort chronologically so a just-saved card does not jump to the bottom.
   upcoming.sort((a,b)=>a.start-b.start);
   if(automatic&&previous&&previous.rulesVersion===cal.rulesVersion&&previous.groupsVersion===cal.groupsVersion&&previous.rosterUpdatedAt===cal.rosterUpdatedAt&&previous.stale===cal.stale&&JSON.stringify(previous.events.map(e=>[e.id,e.title,e.kind,e.sessionType,e.approved,e.memberId,e.recipientIds,e.attendanceType,e.location,e.clothing,e.start,e.end,e.remindedAt,e.automatic,e.recipientMode,e.groupIds,e.googleIssues,e.note]))===JSON.stringify(upcoming.map(e=>[e.id,e.title,e.kind,e.sessionType,e.approved,e.memberId,e.recipientIds,e.attendanceType,e.location,e.clothing,e.start,e.end,e.remindedAt,e.automatic,e.recipientMode,e.groupIds,e.googleIssues,e.note]))){
    reviewSnapshot={...cal,overviewSource:g.DrinksStore.sourceKey(),events:previous.events};reviewControls();scheduleExpiry();return;
   }
   // Finished events no longer belong to the active H₂O calendar management.
   // The underlying Google calendar and the separately archived attendance
   // protocol are never changed here. Birthday series associations survive.
   reviewSnapshot={...cal,overviewSource:g.DrinksStore.sourceKey(),events:upcoming};
   reviewEdited.clear();reviewEditors.clear();$('review-events').replaceChildren();
   for(const e of reviewSnapshot.events){
    const card=node('article');card.className='portal-event';card.dataset.category=calendarCategory(e);card.dataset.eventId=e.id;card.dataset.saved=String(e.automatic===false);card.dataset.state=needsReview(e)?'unresolved':'saved';
    const badge=node('p',e.kind==='probe'?(e.approved?'In H₂O sichtbar · Rückmeldung möglich':'Terminanzeige noch nicht freigegeben'):e.kind==='birthday'?(e.memberId?'Geburtstag zugeordnet':'Person zuordnen'):e.automatic!==false?'Einordnung prüfen':'Sonstiger Eintrag');badge.className='portal-review-badge';
    const h=node('h4',e.title),when=node('p',date(e)+(e.allDay?' · ganztägig':'')+(e.start<=Date.now()?' · Läuft gerade':''));when.className='portal-review-date';
    const meta=node('p',[e.attendanceType||e.sessionType||(e.kind==='birthday'?'Geburtstag':'Sonstiger Termin'),e.location||'GH Wasser',e.clothing==='Einsatz'?'Einsatzkleidung':e.clothing].filter(Boolean).join(' · '));meta.className='portal-review-meta';
    const roster=groupSnapshot?.members||[...$('member').options].filter(o=>o.value).map(o=>({id:o.value,name:o.textContent}));
    const googleSource=node('p',e.googleManaged===true?'Angaben aus Google Kalender':e.googleManaged===false?'Eigene Webseiten-Einstellungen haben Vorrang':''),googleIssues=node('ul'),googleRestore=node('button','Google-Angaben übernehmen');googleSource.className='portal-google-source';googleSource.hidden=e.googleManaged===undefined;googleIssues.className='portal-google-issues';googleIssues.hidden=!e.googleIssues?.length;for(const issue of e.googleIssues||[])googleIssues.append(node('li',issue));googleRestore.type='button';googleRestore.className='outline-button portal-google-restore';googleRestore.hidden=e.googleManaged!==false||e.kind==='birthday';googleRestore.onclick=()=>{if(!cancelChanges())return;return run(async()=>{if(cal.googleInstructionVersion!==1)throw Error('Kalenderdienst bitte aktualisieren.');const result=await request('classify',{eventId:e.id,kind:e.kind,approved:e.approved===true,followGoogle:true,expectedVersion:cal.rulesVersion,expectedGroupsVersion:cal.groupsVersion});if(result.googleManaged!==true)throw Error('Google-Übernahme wurde nicht bestätigt.');const confirmed=await request('list');if(!confirmed.events.find(item=>item.id===e.id)?.googleManaged)throw Error('Google-Übernahme bitte erneut prüfen.');reviewOpen.delete(e.id);reviewEdited.delete(e.id);await reviewCalendar({snapshot:confirmed});},googleSource);};
    if(e.kind==='info'){const feedback=node('p');feedback.className='portal-event-feedback';feedback.setAttribute('role','status');card.dataset.state='saved';card.append(googleSource,googleIssues);card.append(node('p','Kalenderinformation'),h,when,node('p',e.note||''),g.CalendarDisplayAdmin.editor(e,roster,request,()=>reviewCalendar()));$('review-events').append(card);
    const copyLink=node('button','Bearbeitungslink für Google Kalender kopieren');copyLink.type='button';copyLink.className='outline-button';copyLink.onclick=async()=>{try{const url=new URL('index.html',location.href);url.search='';url.hash='';url.searchParams.set('editEvent',e.id);await navigator.clipboard.writeText(url.href);feedback.textContent='Link kopiert. In Google Kalender als „Termin in H2O bearbeiten“ in die Beschreibung einfügen.';}catch{feedback.textContent='Kopieren nicht möglich. Bitte den Browserzugriff auf die Zwischenablage erlauben.';}};card.querySelector('.calendar-display-editor')?.append(copyLink);card.append(feedback);if(g.GoogleCalendarAdmin)card.querySelector('.calendar-display-editor')?.append(g.GoogleCalendarAdmin.button(e,snapshot=>reviewCalendar({snapshot,preserveEdits:true}),cancelChanges));
    if(editEvent===e.id&&!editOpened){editOpened=true;reviewPinned.add(e.id);reviewShowSaved=true;card.querySelector('.calendar-display-editor').open=true;queueMicrotask(()=>card.scrollIntoView?.({block:'start'}));}
continue;}
    const matched=(groupSnapshot?.groups||[]).filter(g=>(e.groupIds||[]).includes(g.id));
    const origin=e.recipientMode==='groups'?'Gruppenauswahl · persönliche Ergänzungen und Ausnahmen':e.recipientMode==='automatic'?'Gruppen · '+(Array.isArray(e.recipientIds)&&!e.recipientIds.length?'keine Personen zugeordnet':matched.map(g=>g.name).join(', ')||'alle aktiven Mitglieder'):e.recipientMode==='manual'?'Manuell angepasst':e.recipientMode==='individual'?'Teilnehmer einzeln ausgewählt':'Zugeordnete Mitglieder';
    const audienceSummary=node('p',origin);audienceSummary.className='portal-review-audience';audienceSummary.hidden=e.kind!=='probe';
    const audienceDetails=node('details'),audienceTitle=node('summary','Betroffene Mitglieder ('+(Array.isArray(e.recipientIds)?e.recipientIds.length:roster.length)+')');audienceDetails.className='portal-event-people';audienceDetails.hidden=e.kind!=='probe';audienceDetails.append(audienceTitle,nameList(Array.isArray(e.recipientIds)?e.recipientIds:null,roster),node('small','Diese Personen sehen den Termin. Zu- und Absage sind direkt in H₂O möglich. Gruppenführer können am Termin eine Erinnerung senden.'));
    if(Array.isArray(e.recipientIds)&&!e.recipientIds.length)audienceDetails.append(node('p','Keine Personen zugeordnet. Bitte die Gruppe prüfen.'));
    const selection=node('label'),selected=node('input');selection.className='portal-release-selection';selected.type='checkbox';selected.checked=reviewSelection.has(e.id);selection.append(selected,node('span','Für gemeinsame Freigabe auswählen'));selected.onchange=()=>{if(selected.checked)reviewSelection.add(e.id);else reviewSelection.delete(e.id);reviewControls();};
    let recipientMode=e.recipientMode||'legacy',editing=reviewOpen.has(e.id);
    const editButton=node('button','Bearbeiten');editButton.type='button';editButton.className='portal-review-edit-toggle';
    const setEdit=on=>{if(on){if(busy)return;if([...reviewOpen].some(id=>id!==e.id)&&!cancelChanges())return;editing=true;reviewOpen.add(e.id);}else{if(g.CalendarDisplayAdmin?.cancel()===false)return;if(reviewEdited.has(e.id)&&!confirm('Änderungen an diesem Termin verwerfen?'))return;resetEditor();}update();reviewControls();};
    editButton.onclick=()=>setEdit(true);
    const fields=node('div');fields.className='portal-event-editor';fields.dataset.keyboardActionHost='';fields.hidden=!editing;
    const kind=node('input');kind.type='hidden';kind.value=e.kind==='probe'&&e.sessionType==='Sonderprobe'?'special':e.kind;
    const attendanceTypeLabel=node('label','Terminart'),attendanceType=node('select');
    attendanceType.className='text-input';attendanceType.setAttribute('aria-label','Terminart');
    for(const [value,label] of [['Allgemeine Probe','Probe'],['Sonderprobe','Sonderprobe'],['Unterricht','Unterricht'],['Ausschuss Sitzung','Ausschusssitzung'],['Fitness','Fitness'],['Veranstaltung','Veranstaltung'],['other','Sonstiger Kalendereintrag']]){const o=node('option',label);o.value=value;attendanceType.append(o);}
    attendanceType.value=kind.value==='other'?'other':['Allgemeine Probe','Sonderprobe','Unterricht','Ausschuss Sitzung','Fitness','Veranstaltung'].includes(e.attendanceType)?e.attendanceType:(kind.value==='probe'?'Allgemeine Probe':'Sonderprobe');
    attendanceTypeLabel.append(attendanceType);
    const attendanceModeLabel=node('label','Gerätehaus-Anwesenheit'),attendanceMode=node('select');
    attendanceMode.setAttribute('aria-label','Gerätehaus-Anwesenheit für diesen Termin');attendanceMode.className='text-input';
    for(const [value,label] of [['','Gruppenvorgabe verwenden'],['required','Anwesenheit erfassen'],['reply','Nur Rückmeldung']]){
     const option=node('option',label);option.value=value;attendanceMode.append(option);
    }
    attendanceMode.value=e.attendanceRequiredOverride===false?'reply':e.attendanceRequiredOverride===true?'required':'';
    attendanceModeLabel.append(attendanceMode);
    const locationLabel=node('label','Ort'),locationChoice=node('select'),locationText=node('input');
    locationChoice.className=locationText.className='text-input';locationChoice.setAttribute('aria-label','Ort für diesen Termin');locationText.setAttribute('aria-label','Ort als Freitext');locationText.maxLength=300;locationText.placeholder='Individuellen Treffpunkt eingeben';
    for(const [value,label] of [['GH Wasser','GH Wasser'],['custom','Freitext']]){const o=node('option',label);o.value=value;locationChoice.append(o);}
    const initialLocation=e.location||'GH Wasser';locationChoice.value=initialLocation==='GH Wasser'?'GH Wasser':'custom';locationText.value=locationChoice.value==='custom'?initialLocation:'';locationLabel.append(locationChoice,locationText);
    const clothingLabel=node('label','Kleidung'),clothing=node('select'),clothingText=node('input');
    clothing.className=clothingText.className='text-input';clothing.setAttribute('aria-label','Kleidung für diesen Termin');clothingText.setAttribute('aria-label','Kleidung als Freitext');clothingText.maxLength=120;clothingText.placeholder='Eigene Kleidungsangabe';
    const outfits=['Einsatzkleidung','Tagesdienst','Uniform','T-Shirt/Fest','Zivil'];
    for(const [value,label] of [['','Keine Angabe'],...outfits.map(v=>[v,v]),['custom','Freitext']]){const o=node('option',label);o.value=value;clothing.append(o);}
    const savedClothing=e.clothing??(kind.value==='probe'?'Einsatzkleidung':kind.value==='special'?'Tagesdienst':'');const initialClothing=savedClothing==='Tagdienst'?'Tagesdienst':savedClothing==='Einsatz'?'Einsatzkleidung':savedClothing;
    clothing.value=outfits.includes(initialClothing)?initialClothing:initialClothing?'custom':'';clothingText.value=clothing.value==='custom'?initialClothing:'';
    let clothingEdited=false;clothingLabel.append(clothing,clothingText);
    const approvalLabel=node('label'),approval=node('input');approval.type='checkbox';approval.checked=e.approved;approvalLabel.append(approval,node('span',' Für die Terminanzeige freigeben'));
    const personLabel=node('label','Geburtstagskind (gilt für diese Geburtstagsserie)'),person=node('select');person.className='text-input';person.setAttribute('aria-label','Geburtstag zuordnen');const empty=node('option','Noch nicht zugeordnet – kein Bonus');empty.value='';person.append(empty);for(const option of $('member').options){if(!option.value)continue;const o=node('option',option.textContent);o.value=option.value;person.append(o);}person.value=e.memberId||'';personLabel.append(person);
    const recipientsLabel=node('div',''),recipients=node('div');recipientsLabel.className='portal-recipient-heading';
    recipientsLabel.append(node('strong','Betroffene Mitglieder'),node('small','Nur ausgewählte Mitglieder sehen den Termin und können direkt in H₂O antworten.'));
    recipients.className='portal-recipient-choices';
    const audienceMode=node('select');audienceMode.className='text-input portal-audience-mode';audienceMode.setAttribute('aria-label','Betroffene Mitglieder auswählen');
    for(const [value,label] of [['all','Alle Mitglieder'],['selected','Nur ausgewählte Mitglieder']]){const option=node('option',label);option.value=value;audienceMode.append(option);}
    let individualOption;
    if(cal.staffingVersion===1){individualOption=node('option','Einzelne Feuerwehrmitglieder · ohne Gruppe');individualOption.value='individual';audienceMode.append(individualOption);}
    audienceMode.value=recipientMode==='individual'?'individual':Array.isArray(e.recipientIds)?'selected':'all';
    const isGuest=id=>roster.find(member=>member.id===id)?.fitnessTrainer===true;
    const individualButton=node('button','Teilnehmer einzeln auswählen');individualButton.type='button';individualButton.className='outline-button';
    const selectedCount=node('p');selectedCount.className='portal-recipient-count';selectedCount.setAttribute('role','status');
    const recipientSearch=node('input');recipientSearch.type='search';recipientSearch.className='text-input portal-recipient-search';recipientSearch.placeholder='Namen suchen …';recipientSearch.setAttribute('aria-label','Betroffene Mitglieder suchen');
    const peopleBox=node('div');peopleBox.className='portal-recipient-list';const people=[],peopleLabels=[];
    for(const option of $('member').options){
      if(!option.value)continue;
      const choice=node('label'),check=node('input');check.type='checkbox';check.value=option.value;check.checked=Array.isArray(e.recipientIds)?e.recipientIds.includes(option.value):false;
      choice.append(check,node('span',option.textContent));peopleBox.append(choice);people.push(check);
      peopleLabels.push({choice,name:String(option.textContent||'').toLocaleLowerCase('de')});
    }
    const audienceOrigin=node('p',recipientMode==='automatic'?'Passende Gruppen direkt auswählen':recipientMode==='manual'?'Auswahl: manuell festgelegt':'Auswahl: zugeordnete Mitglieder');
    const recipientActions=node('div');recipientActions.className='portal-recipient-actions';
    const chooseVisible=node('button','Sichtbare auswählen'),clearVisible=node('button','Sichtbare abwählen');
    for(const btn of [chooseVisible,clearVisible]){btn.type='button';btn.className='outline-button';recipientActions.append(btn);}
    const missingMembers=node('p');missingMembers.className='portal-recipient-missing';
    const updateRecipients=()=>{
      const individual=audienceMode.value==='individual',restricted=audienceMode.value!=='all',eligible=people.filter(c=>!individual||!isGuest(c.value)),checked=eligible.filter(c=>c.checked).length;
      recipientSearch.hidden=peopleBox.hidden=recipientActions.hidden=!restricted;
      selectedCount.textContent=restricted?checked+' von '+eligible.length+' Mitgliedern ausgewählt':'Alle Mitglieder ('+people.length+')';
      selectedCount.dataset.empty=String(restricted&&!checked);
      missingMembers.hidden=eligible.length>0||!restricted;
      missingMembers.textContent='Mitgliederliste noch nicht verfügbar. Bitte zuerst Cloudflare synchronisieren und die Kalenderverwaltung neu öffnen.';
      for(const c of people)c.disabled=!restricted||individual&&isGuest(c.value);
      filterRecipients();

    };
    const filterRecipients=()=>{
      const query=recipientSearch.value.trim().toLocaleLowerCase('de');
      for(const r of peopleLabels)r.choice.hidden=r.choice.children[0].disabled||!r.name.includes(query);
    };
    recipientSearch.oninput=filterRecipients;
    const groupChoices=node('fieldset'),groupTitle=node('legend','Gruppen auswählen · mehrfach möglich');groupChoices.append(groupTitle);
    const groupChecks=[];
    let includeIds=[...(e.includeIds||[])],excludeIds=[...(e.excludeIds||[])];
    for(const group of groupSnapshot?.groups||[]){
     if(!group.enabled)continue;const label=node('label'),check=node('input');check.type='checkbox';check.value=group.id;check.checked=['groups','automatic'].includes(recipientMode)&&(e.groupIds||[]).includes(group.id);groupChecks.push(check);label.append(check,node('span',group.name));groupChoices.append(label);
     check.onchange=()=>{recipientMode='groups';audienceMode.value='selected';const ids=g.PortalGroups.selection(groupChecks.filter(c=>c.checked).map(c=>c.value),includeIds,excludeIds,groupSnapshot.groups,{members:roster});for(const person of people)person.checked=ids.includes(person.value);audienceOrigin.textContent='Auswahl: Gruppen mit persönlichen Ergänzungen und Ausnahmen';updateRecipients();changed();};
    }
    const exceptions=node('details');exceptions.className='portal-recipient-exceptions';const exceptionsTitle=node('summary','Einzelne Personen ergänzen oder ausschließen');exceptions.append(exceptionsTitle,audienceMode,recipientSearch,recipientActions,missingMembers,peopleBox);
    exceptions.open=recipientMode==='individual';
    recipients.append(groupChoices,selectedCount,audienceOrigin,individualButton,exceptions);
    const staffingOptions=node('details'),staffing=node('fieldset'),staffingNote=node('p');
    staffingOptions.className='portal-staffing-options';
    staffingOptions.open=Boolean(e.staffingRequirements);
    staffingOptions.append(node('summary','Mindestteilnahme und benötigte Funktionen'),staffing);
    staffing.className='portal-staffing-editor';
    staffing.setAttribute('aria-label','Mindestteilnahme und benötigte Funktionen');staffing.append(staffingNote);
    const organizerLabel=node('label','Organisator'),organizer=node('select');
    organizer.className='text-input';
    const noOrganizer=node('option','Kein Organisator');noOrganizer.value='';organizer.append(noOrganizer);
    for(const member of roster){
     if(member.leader!==true||member.fitnessTrainer===true)continue;
     const option=node('option',member.name);option.value=member.id;organizer.append(option);
    }
    organizer.value=e.organizerId||'';
    organizerLabel.append(organizer,node('small','Nur Gruppenführer sind auswählbar. Der Organisator sieht die Rückmeldungen und zählt bei der Besetzung nicht mit.'));
    const quantity=(label,value)=>{
     const row=node('label',label),input=node('input');
     input.type='number';input.className='text-input';input.min='0';input.max='500';input.step='1';input.value=value??'';input.placeholder='–';
     row.append(input);staffing.append(row);return input;
    };
    const minimum=quantity('Mindestteilnahme (Personen)',e.staffingRequirements?.minimum||null);
    const roleInputs=Object.entries(g.CalendarPresentation?.staffingRoles||{}).map(([role,[label]])=>[role,quantity(role==='AGT'?'Atemschutz (AGT)':label,e.staffingRequirements?.roles?.[role])]);
    const staffingInputs=[minimum,...roleInputs.map(([,input])=>input)];
    updateRecipients();
    const note=node('p'),save=node('button','Speichern'),cancel=node('button','Abbrechen'),feedback=node('p');save.dataset.keyboardAction='';save.type=cancel.type='button';save.className='primary-button';cancel.className='outline-button';feedback.className='portal-event-feedback';feedback.setAttribute('role','status');
    const update=()=>{
     const ended=!currentEvent(e),probe=['probe','special'].includes(kind.value);fields.hidden=!editing;audienceDetails.hidden=editing||e.kind!=='probe';editButton.hidden=editing;editButton.disabled=ended;editButton.setAttribute('aria-expanded',String(editing));
     locationLabel.hidden=!editing||kind.value==='birthday';locationText.hidden=!editing||locationChoice.value!=='custom';clothingLabel.hidden=!editing||kind.value==='birthday';clothingText.hidden=!editing||clothing.value!=='custom';approvalLabel.hidden=!editing||!probe;personLabel.hidden=!editing||kind.value!=='birthday';attendanceTypeLabel.hidden=!editing||kind.value==='birthday';recipientsLabel.hidden=recipients.hidden=!editing||!probe;
     attendanceModeLabel.hidden=!editing||!probe||cal.attendanceModeVersion!==1;
     const staffingAvailable=cal.staffingVersion===1&&probe&&attendanceType.value!=='Fitness';
     staffingOptions.hidden=organizerLabel.hidden=!editing||!staffingAvailable;individualButton.hidden=!staffingAvailable||recipientMode==='individual';
     if(individualOption)individualOption.disabled=!staffingAvailable;
     if(!staffingAvailable&&recipientMode==='individual'){
      recipientMode='manual';audienceMode.value='selected';updateRecipients();
     }
     exceptionsTitle.textContent=recipientMode==='individual'?'Teilnehmerauswahl':'Einzelne Personen ergänzen oder ausschließen';
     const general=attendanceType.value==='Allgemeine Probe'&&recipientMode!=='individual'&&(groupSnapshot?.groups||[]).some(group=>group.general&&group.enabled&&groupChecks.some(check=>check.value===group.id&&check.checked));
     staffingNote.textContent=general?'Staffel (6) als Mindestbesetzung, Gruppe (9) als Ziel. Hier kannst du zusätzliche Anforderungen festlegen.':'Felder leer lassen, wenn keine Mindestteilnahme oder Funktion vorgegeben ist.';
     save.hidden=cancel.hidden=!editing;save.disabled=reviewSnapshot?.stale===true||cal.stale||ended;note.hidden=!editing||probe;note.textContent=kind.value==='birthday'?'Die Zuordnung gilt für diese Geburtstagsserie. Keine Anmeldung; Geburtstagsbonus nach der bestehenden Einstellung.':'Keine Anmeldung und keine Termin-Erinnerung.';
     if(ended){badge.textContent='Termin beendet';if(editing)feedback.textContent='Dieser Termin ist beendet. Die Eingaben bleiben bis zum Abbrechen sichtbar; Speichern ist nicht mehr möglich.';}
    };
    const changed=()=>{reviewEdited.add(e.id);card.dataset.saved='false';card.dataset.state='edited';feedback.textContent='Änderungen noch nicht gespeichert.';update();reviewControls();};
    const controls=[kind,attendanceType,attendanceMode,locationChoice,locationText,clothing,clothingText,approval,person,audienceMode,...groupChecks,...people,...staffingInputs,organizer],initial=controls.map(c=>[c,c.value,c.checked]);
    const resetEditor=()=>{for(const [control,value,checked] of initial){control.value=value;control.checked=checked;}recipientMode=e.recipientMode||'legacy';includeIds=[...(e.includeIds||[])];excludeIds=[...(e.excludeIds||[])];clothingEdited=false;kind.dataset.previousKind='';editing=false;reviewEdited.delete(e.id);reviewOpen.delete(e.id);card.dataset.saved=String(e.automatic===false);card.dataset.state=needsReview(e)?'unresolved':'saved';feedback.textContent='';audienceOrigin.textContent=origin;updateRecipients();update();};
    reviewEditors.set(e.id,{close:resetEditor,expire:update});cancel.onclick=()=>setEdit(false);
    kind.onchange=()=>{const prior=kind.dataset.previousKind||(e.kind==='probe'&&e.sessionType==='Sonderprobe'?'special':e.kind),oldDefault=prior==='probe'?'Allgemeine Probe':prior==='special'?'Sonderprobe':null,nextDefault=kind.value==='probe'?'Allgemeine Probe':kind.value==='special'?'Sonderprobe':null;if(oldDefault&&nextDefault&&attendanceType.value===oldDefault)attendanceType.value=nextDefault;if(!clothingEdited&&clothing.value===(prior==='probe'?'Einsatzkleidung':prior==='special'?'Tagesdienst':''))clothing.value=kind.value==='probe'?'Einsatzkleidung':kind.value==='special'?'Tagesdienst':'';kind.dataset.previousKind=kind.value;changed();};
    attendanceMode.onchange=changed;locationChoice.onchange=changed;locationText.oninput=changed;clothing.onchange=()=>{clothingEdited=true;changed();};clothingText.oninput=()=>{clothingEdited=true;changed();};attendanceType.onchange=()=>{kind.value=attendanceType.value==='other'?'other':attendanceType.value==='Allgemeine Probe'?'probe':'special';kind.onchange();};approval.onchange=changed;person.onchange=changed;
    for(const input of staffingInputs)input.oninput=changed;organizer.onchange=changed;
    const manualAudience=()=>{
     if(!['groups','individual'].includes(recipientMode))recipientMode='manual';
     audienceOrigin.textContent=recipientMode==='individual'?'Auswahl: einzelne Feuerwehrmitglieder':recipientMode==='groups'?'Auswahl: Gruppen mit persönlichen Ergänzungen und Ausnahmen':'Auswahl: manuell festgelegt';
     updateRecipients();changed();
    };
    const selectIndividual=()=>{
     const alreadyIndividual=recipientMode==='individual';
     recipientMode='individual';audienceMode.value='individual';exceptions.open=true;
     for(const c of groupChecks)c.checked=false;
     for(const c of people)if(!alreadyIndividual||isGuest(c.value))c.checked=false;
     manualAudience();
    };
    individualButton.onclick=selectIndividual;
    audienceMode.onchange=()=>{if(audienceMode.value==='individual')return selectIndividual();recipientMode='manual';for(const c of groupChecks)c.checked=false;manualAudience();};for(const check of people)check.onchange=()=>{if(recipientMode==='groups'){includeIds=includeIds.filter(id=>id!==check.value);excludeIds=excludeIds.filter(id=>id!==check.value);(check.checked?includeIds:excludeIds).push(check.value);}manualAudience();};for(const [btn,on] of [[chooseVisible,true],[clearVisible,false]])btn.onclick=()=>{if(recipientMode!=='individual')recipientMode='manual';for(const c of groupChecks)c.checked=false;for(const row of peopleLabels)if(!row.choice.hidden)row.choice.children[0].checked=on;manualAudience();};update();
    save.onclick=()=>run(async()=>{
      if(fields.contains?.(document.activeElement))document.activeElement.blur();
      const access=generation;if(reviewSnapshot?.stale||cal.stale)throw Error('Kalenderstand nicht aktuell. Bitte vor dem Speichern erneut laden.');if(!currentEvent(e))throw Error('Der Termin ist beendet. Es wurde nichts gespeichert.');
      if(kind.value!=='birthday'&&cal.locationVersion!==1)throw Error('Für die Ortsauswahl bitte die aktuelle Veröffentlichung des Kalenderdienstes abwarten und den Kalender neu laden.');
      if(kind.value!=='birthday'&&locationChoice.value==='custom'&&!locationText.value.trim())throw Error('Bitte einen Treffpunkt im Freitext eingeben.');
      if(kind.value!=='birthday'&&cal.clothingVersion!==1)throw Error('Für die Kleidung bitte zuerst die aktuelle Veröffentlichung des Cloudflare-Workers abwarten und den Kalender neu laden. Es wurde nichts gespeichert.');
      if(kind.value!=='birthday'&&clothing.value==='custom'&&!clothingText.value.trim())throw Error('Bitte eine Kleidung im Freitext eingeben.');
      const isProbe=['probe','special'].includes(kind.value),restricted=isProbe&&audienceMode.value!=='all';
      const ids=restricted?people.filter(check=>check.checked&&(recipientMode!=='individual'||!isGuest(check.value))).map(check=>check.value):null;
      if(restricted&&!people.length)throw Error('Keine Mitglieder geladen. Bitte Cloudflare synchronisieren und die Kalenderverwaltung erneut öffnen.');
      if(restricted&&!ids.length&&recipientMode!=='automatic')throw Error('Bitte mindestens ein Mitglied für diesen Termin auswählen.');
      if(restricted&&Array.isArray(e.recipientIds)&&e.recipientIds.some(id=>!people.some(check=>check.value===id)))throw Error('Bisherige Empfänger sind nicht vollständig in der Mitgliederliste vorhanden. Bitte Mitgliederabgleich prüfen, bevor du die Auswahl änderst.');
      // Version 2 validates the event, rules and audience atomically on save.
      // Keep the live compatibility check for older calendar services.
      const latest=restricted&&cal.recipientFeatureVersion!==2?await request('list'):null;
      const service=latest||cal;
      if(restricted&&(service.recipientFeatureVersion!==2&&!(kind.value==='special'&&service.recipientFeatureVersion===1))){
        const active=(await connection()).origin;
        throw Error('Die derzeit verbundene Cloudflare-Adresse ('+active+') unterstützt diese Mitglieder-Auswahl noch nicht. Bitte den neuen worker.bundle.js veröffentlichen, bevor der Termin geändert wird.');
      }
      if(latest&&latest.rulesVersion!==cal.rulesVersion)throw Error('Der Termin wurde inzwischen bearbeitet. Bitte neu laden.');
      if(latest&&!latest.events.some(item=>item.id===e.id))throw Error('Der Termin wurde inzwischen geändert. Bitte Kalender neu laden.');
      if(isProbe&&cal.attendanceTypeVersion!==1){const active=(await connection()).origin;throw Error('Für die iPad-Terminart muss der Cloudflare-Worker aktualisiert werden ('+active+'). Bitte den aktuellen Worker-Code veröffentlichen. Es wurde nichts gespeichert.');}
      if(isProbe&&['automatic','groups'].includes(recipientMode)&&cal.groupsVersion===undefined)throw Error('Bitte zuerst den Kalenderdienst aktualisieren.');
      const staffingAvailable=cal.staffingVersion===1&&isProbe&&attendanceType.value!=='Fitness';
      const value=input=>input.value===''?0:input.valueAsNumber;
      if(staffingAvailable&&staffingInputs.some(input=>input.validity.badInput||!Number.isInteger(value(input))||value(input)<0||value(input)>500))throw Error('Bitte ganze Teilnehmer- und Funktionszahlen von 0 bis 500 eingeben.');
      const roles=Object.fromEntries(roleInputs.map(([role,input])=>[role,value(input)]).filter(([,count])=>count>0));
      const requirements=value(minimum)||Object.keys(roles).length?{minimum:value(minimum),roles}:null;
      if(staffingAvailable&&latest&&latest.staffingVersion!==1)throw Error('Der Kalenderdienst unterstützt die Besetzung noch nicht. Bitte neu laden.');
      const attendanceRequiredOverride=attendanceMode.value===''?null:attendanceMode.value==='required';
      const data={eventId:e.id,...(isProbe&&cal.attendanceModeVersion===1?{attendanceRequiredOverride}:{}),...(staffingAvailable?{staffingRequirements:requirements,organizerId:organizer.value||null}:{}),...(kind.value!=='birthday'?{location:locationChoice.value==='custom'?locationText.value.trim():'GH Wasser'}:{}),clothing:kind.value==='birthday'?'':clothing.value==='custom'?clothingText.value.trim():clothing.value,kind:kind.value==='special'?'probe':kind.value,...(isProbe?{sessionType:kind.value==='special'?'Sonderprobe':'Probe'}:{}),approved:isProbe&&approval.checked,memberId:kind.value==='birthday'?person.value:null,...(isProbe?{attendanceType:attendanceType.value,recipientIds:ids,recipientMode,expectedGroupsVersion:cal.groupsVersion,...(recipientMode==='groups'?{groupIds:groupChecks.filter(c=>c.checked).map(c=>c.value),includeIds,excludeIds}:{} )}:{}),expectedVersion:cal.rulesVersion};
      const matches=entry=>restricted?Array.isArray(entry?.recipientIds)&&entry.recipientIds.length===ids.length&&ids.every(id=>entry.recipientIds.includes(id)):!Array.isArray(entry?.recipientIds);
      // Current Workers validate recipients and approval together, in one D1
      // rules update. Never temporarily turn off approval: a timeout between
      // two requests otherwise leaves already approved events disabled.
      admin();if(access!==generation||!currentEvent(e))throw Error('Der Termin oder Zugang hat sich geändert. Bitte neu laden.');
      const saved=await request('classify',data);if(access!==generation)return;
      if(isProbe&&(![1,2].includes(saved.recipientFeatureVersion)||kind.value==='probe'&&restricted&&saved.recipientFeatureVersion!==2||!matches(saved)))throw Error('Der Cloudflare-Worker hat die Empfängerliste nicht bestätigt. Bitte Worker aktualisieren und Einordnung prüfen.');
      if(kind.value!=='birthday'&&saved.clothingVersion!==1)throw Error('Die Kleidung wurde vom Dienst nicht bestätigt. Bitte Kalender neu laden.');
      admin();
      let confirmed;
      try{confirmed=await request('list');}
      catch(error){
       if(access!==generation)return;
       reviewSnapshot.stale=true;resetEditor();$('review-load').hidden=false;
       throw Error('Der Dienst hat die Speicherung bestätigt. Die Terminansicht konnte noch nicht aktualisiert werden. '+(error?.message||''));
      }
      if(access!==generation)return;admin();const stored=confirmed.events.find(item=>item.id===e.id);
      if(staffingAvailable&&(JSON.stringify(stored?.staffingRequirements??null)!==JSON.stringify(requirements)||(stored?.organizerId??null)!==data.organizerId))throw Error('Die Terminbesetzung wurde nicht bestätigt. Bitte Kalender neu laden und prüfen.');
      if(isProbe&&cal.attendanceModeVersion===1&&(stored?.attendanceRequiredOverride??null)!==attendanceRequiredOverride)throw Error('Die Einstellung für die Gerätehaus-Anwesenheit wurde nicht bestätigt.');
      if(isProbe&&!matches(stored))throw Error('Die Empfängerauswahl konnte nach dem Speichern nicht bestätigt werden. Bitte Kalender neu laden und Empfänger prüfen.');
      if(stored?.approved!==data.approved)throw Error('Die Freigabe für die Terminanzeige wurde nicht wie gewünscht übernommen. Bitte den Termin prüfen.');
      if(['probe','special'].includes(kind.value)&&stored?.attendanceType!==data.attendanceType)throw Error('Die iPad-Terminart wurde nicht wie gewünscht gespeichert. Bitte Kalender neu laden und prüfen.');
      if(kind.value!=='birthday'&&stored?.clothing!==data.clothing)throw Error('Die Kleidung wurde nicht wie gewünscht gespeichert. Bitte Kalender neu laden und prüfen.');
      if(kind.value!=='birthday'&&stored?.location!==data.location)throw Error('Der Ort wurde nicht wie gewünscht gespeichert. Bitte Kalender neu laden und prüfen.');
      reviewPinned.add(e.id);reviewEdited.delete(e.id);reviewOpen.delete(e.id);lastLoad=0;await reviewCalendar({snapshot:confirmed});
      const savedCard=[...$('review-events').children].find(c=>c.dataset.eventId===e.id),savedFeedback=savedCard?.querySelector('.portal-event-feedback');
      if(savedFeedback)savedFeedback.textContent='Änderungen gespeichert.';$('status').textContent=savedCard?'':'Änderungen gespeichert.';
     },feedback);fields.append(node('p','Anpassungen hier gelten für H₂O und bleiben bei späteren Google-Importen erhalten.'),attendanceTypeLabel,attendanceModeLabel,locationLabel,clothingLabel,approvalLabel,personLabel,recipientsLabel,recipients,organizerLabel,staffingOptions,note,save,cancel);if(g.CalendarDisplayAdmin)fields.append(g.CalendarDisplayAdmin.editor(e,roster,request,()=>reviewCalendar()));const more=node('details');more.className='portal-event-more';more.append(node('summary','Weitere Aktionen'),googleRestore);fields.append(more);card.append(selection,badge,h,when,meta,googleSource,googleIssues,audienceSummary,audienceDetails,editButton,fields,feedback);if(e.googleColor)card.style.borderInlineStart='4px solid '+g.CalendarPresentation.style(e,cal.colors).accent;$('review-events').append(card);
    if(e.kind==='probe'){
     const responseLink=node('a','Rückmeldelink öffnen'),copyResponse=node('button','Rückmeldelink kopieren'),writeResponse=node('button','Rückmeldelink in Google ergänzen');
     responseLink.href=g.CalendarPresentation.responseLink(e.id);responseLink.target='_blank';responseLink.rel='noopener noreferrer';
     for(const b of [copyResponse,writeResponse]){b.type='button';b.className='outline-button';}
     copyResponse.onclick=async()=>{try{await navigator.clipboard.writeText(responseLink.href);feedback.textContent='Rückmeldelink kopiert. In die Beschreibung desselben Google-Termins einfügen. Er enthält keine persönliche Anmeldung.';}catch{feedback.textContent='Kopieren nicht möglich. Den Rückmeldelink öffnen und die Adresse kopieren.';}};
     writeResponse.onclick=()=>{if(!cancelChanges()||!confirm('Den H₂O-Rückmeldelink in der Beschreibung dieses bestehenden Google-Termins ergänzen? Es wird kein neuer Termin angelegt und keine Erinnerung versendet.'))return;return run(async()=>{await g.GoogleCalendarAdmin.addResponseLink(e);feedback.textContent='Rückmeldelink im bestehenden Google-Termin gespeichert. Kalenderabos übernehmen ihn bei ihrer nächsten Aktualisierung.';},feedback);};
     writeResponse.disabled=!g.GoogleCalendarAdmin;const links=node('div');links.className='portal-calendar-actions';links.append(responseLink,copyResponse,writeResponse);card.insertBefore(links,fields);
    }
    const copyLink=node('button','Bearbeitungslink für Google Kalender kopieren');copyLink.type='button';copyLink.className='outline-button';copyLink.onclick=async()=>{try{const url=new URL('index.html',location.href);url.search='';url.hash='';url.searchParams.set('editEvent',e.id);await navigator.clipboard.writeText(url.href);feedback.textContent='Link kopiert. In Google Kalender als „Termin in H2O bearbeiten“ in die Beschreibung einfügen.';}catch{feedback.textContent='Kopieren nicht möglich. Bitte den Browserzugriff auf die Zwischenablage erlauben.';}};more.append(copyLink);if(g.GoogleCalendarAdmin){fields.append(node('p','Titel, Datum, Uhrzeit und ursprüngliche Beschreibung im gemeinsamen Google-Kalender ändern:'),g.GoogleCalendarAdmin.button(e,snapshot=>reviewCalendar({snapshot,preserveEdits:true}),cancelChanges));}
    if(editEvent===e.id&&!editOpened){editOpened=true;reviewPinned.add(e.id);reviewShowSaved=true;setEdit(true);queueMicrotask(()=>card.scrollIntoView?.({block:'start'}));}

   }reviewControls();scheduleExpiry();$('review-status').textContent=cal.stale?'Kalenderstand nicht aktuell bestätigt. Änderungen sind bis zum erfolgreichen Laden gesperrt.':cal.recipientFeatureVersion!==2?'Der Kalenderdienst muss für die Mitglieder-Auswahl aktualisiert werden.':'';
   if(cal.googleColorStatus==='fallback')$('review-status').textContent+=' Google-Farben derzeit nicht erreichbar; Ersatzdarstellung aktiv.';
   const connectionStatus=document.getElementById('portal-calendar-connection-status');if(connectionStatus)connectionStatus.textContent=cal.stale?'Kalender derzeit nicht erreichbar. Letzter bestätigter Stand bleibt sichtbar.':cal.configured?'Kalender verbunden'+(cal.fetchedAt?' · Aktualisiert am '+new Date(cal.fetchedAt).toLocaleString('de-DE'):''):'Kalender noch nicht verbunden.';

  }catch(e){if(version===calendarGeneration){if(reviewSnapshot)reviewSnapshot.stale=true;$('review-status').textContent='Termine konnten nicht aktualisiert werden. '+e.message;$('review-auto').disabled=true;$('review-load').hidden=false;}}finally{if(version===calendarGeneration){reviewLoading=false;reviewControls();}}
 }
 let invitationTimer=null,shareMessage='',shareExpiry=0,invitationKind='',invitationNotice='',shareBusy=false,shareDone=false,copyDone=false;
 const accessActions=()=>[$('invite'),$('restore'),$('identity-recover')];
 function updateAccessActions(){const active=invitationKind==='start'?$('invite'):invitationKind==='restore'?$('restore'):invitationKind==='reset'?$('identity-recover'):null;for(const button of accessActions())button.disabled=busy||!$('member').value||button===active;$('emergency').hidden=!$('member').value;}
 function updateShareActions(){$('share').disabled=shareBusy||shareDone;$('copy').disabled=shareBusy||copyDone;}
 function invitationStatus(detail=''){$('qr-status').textContent=invitationNotice+(detail?' '+detail:'');}
 async function identityTicket(kind){
  const reset=kind==='reset',button=$(reset?'identity-recover':kind==='restore'?'restore':'invite');
  if(busy||button.disabled)return;
  button.setAttribute('aria-busy','true');
  try{await run(async()=>{
   admin();const id=$('member').value,version=generation;
   if(!id)return;
   const name=$('member').selectedOptions[0].textContent;
   const prompt=reset?'Zugang von '+name+' wirklich sperren? Passkeys, Passwort, Anmeldungen und das Kalenderabo werden ungültig.':
    (kind==='restore'?'Neuen Anmeldelink für ':'Einladung für ')+name+' erstellen? '+(kind==='restore'?'Bestehende Anmeldungen bleiben aktiv. ':'')+'Identität vorher prüfen.';
   if(!confirm(prompt)){invitationStatus();return;}
   clearInvitation();$('qr-status').textContent='Link wird vorbereitet …';
   if(reset)await syncRoster();admin();if(version!==generation)return;
   const record=await g.DrinksMobile.preparePortalAccess(id,()=>version===generation,reset);admin();
   if(version!==generation)return;
   const result=await request('identity-ticket',{alias:record.alias,revision:record.revision,reset,...(reset?{}:{invitation:kind})});
   if(version!==generation)return;admin();
   if(!/^[\w-]{43}$/.test(result.code||'')||!Number.isFinite(result.expiresAt)||result.expiresAt<=Date.now()||result.expiresAt>Date.now()+(24*60+1)*60000)throw Error('Keine gültige Freigabe erhalten. Bitte erneut versuchen.');
   const url=new URL('deckel.html',location.href);url.search='';url.hash=(reset?'setup=':'einladung=')+result.code;
   shareMessage=(kind==='start'?'Hier ist dein persönlicher Link fürs H₂O Portal. Tippe auf den Link und dann auf „Zugang einrichten“.':'Hier ist dein persönlicher Link, um deinen Zugang zum H₂O Portal wiederherzustellen.')+' Einmalig 24 Stunden gültig.\n'+url.href;
   shareExpiry=result.expiresAt;invitationKind=kind;$('share-choices').hidden=false;$('share').hidden=typeof navigator.share!=='function';
   invitationNotice=(kind==='start'?'Einladungslink erstellt.':reset?'Alter Zugang gesperrt. Neuer Zugangslink erstellt.':'Wiederherstellungslink erstellt. Bestehende Zugänge bleiben erhalten.')+' Einmalig 24 Stunden gültig. Nur im Einzelchat mit '+name+' teilen.';invitationStatus();updateShareActions();
   invitationTimer=setTimeout(()=>{clearInvitation();$('qr-status').textContent='Link abgelaufen. Bitte einen neuen erstellen.';},Math.max(0,result.expiresAt-Date.now()));
   ($('share').hidden?$('copy'):$('share')).focus();
  },$('qr-status'));}finally{button.setAttribute('aria-busy','false');updateAccessActions();}
 }
 async function shareInvitation(copy){
  const version=generation,message=shareMessage;
  if(shareBusy||(copy?copyDone:shareDone))return;
  try{admin();}catch{clearInvitation();return;}
  if(!message||Date.now()>=shareExpiry){clearInvitation();return;}
  shareBusy=true;updateShareActions();
  try{
   if(copy)await navigator.clipboard.writeText(message);
   else await navigator.share({text:message});
   if(version===generation&&message===shareMessage){if(copy)copyDone=true;else shareDone=true;invitationStatus(copy?'Nachricht kopiert.':'Teilen abgeschlossen.');}
  }catch(error){
   if(version!==generation||message!==shareMessage||error.name==='AbortError'||!adminUnlocked||Date.now()>=shareExpiry)return;
   if(copy){$('copy-text').value=message;$('copy-manual').hidden=false;$('copy-text').focus();$('copy-text').select();invitationStatus('Nachricht unten manuell kopieren.');}
   else invitationStatus('Teilen nicht möglich. Bitte „Nachricht kopieren“ wählen.');
  }finally{if(version===generation&&message===shareMessage){shareBusy=false;updateShareActions();}}
 }
 function clearInvitation(){
  shareMessage='';shareExpiry=0;invitationKind='';invitationNotice='';shareBusy=false;shareDone=false;copyDone=false;$('share-choices').hidden=true;$('copy-manual').hidden=true;$('copy-text').value='';updateShareActions();updateAccessActions();
  if(invitationTimer!==null){clearTimeout(invitationTimer);invitationTimer=null;}
  $('qr-status').textContent='';
 }
 async function load(){return run(async()=>{const version=generation;clearInstallation();clearInvitation();$('emergency').open=false;const state=await g.oneDriveReadState();if(version!==generation)return;admin();$('member').replaceChildren(node('option','Mitglied auswählen'));$('member').firstChild.value='';for(const member of state.members){const opt=node('option',[member.lastName,member.firstName].filter(Boolean).join(' '));opt.value=String(member.id);$('member').append(opt);}if($('installation'))$('installation').hidden=false;$('status').textContent='';void g.PortalSubscriptionAdmin?.load();}).finally(updateAccessActions);}
 let reminderVersion=null,reminderDirty=false;
 const reminderText=value=>(value.daysBefore===0?'Am Tag der Probe':value.daysBefore===1?'1 Tag vorher':value.daysBefore+' Tage vorher')+' um '+value.time+' Uhr.';
 async function loadReminderPolicy(){
  const version=generation;reminderVersion=null;document.getElementById('portal-reminder-save').disabled=true;
  try{const policy=await request('reminder-policy');if(version!==generation)return;
   reminderVersion=policy.version;document.getElementById('portal-reminder-enabled').checked=policy.value.enabled;document.getElementById('portal-reminder-days').value=String(policy.value.daysBefore);document.getElementById('portal-reminder-time').value=policy.value.time;reminderDirty=false;
   document.getElementById('portal-reminder-save').disabled=false;document.getElementById('portal-reminder-status').textContent=policy.value.enabled?'Aktiv: '+reminderText(policy.value):'Automatische Erinnerung ausgeschaltet.';
  }catch(error){if(version===generation)document.getElementById('portal-reminder-status').textContent=error.message;}
 }
 async function saveReminderPolicy(event){
  event.preventDefault();if(reminderVersion===null)return;admin();const button=document.getElementById('portal-reminder-save');if(button.disabled)return;
  button.disabled=true;const version=generation;
  try{const data={enabled:document.getElementById('portal-reminder-enabled').checked,daysBefore:Number(document.getElementById('portal-reminder-days').value),time:document.getElementById('portal-reminder-time').value,expectedVersion:reminderVersion};
   const policy=await request('reminder-policy',data);if(version!==generation)return;reminderVersion=policy.version;reminderDirty=false;document.getElementById('portal-reminder-status').textContent=policy.value.enabled?'Gespeichert: '+reminderText(policy.value):'Gespeichert: Automatische Erinnerung ausgeschaltet.';
  }catch(error){if(version===generation){document.getElementById('portal-reminder-status').textContent=error.message;if(error.status===409)reminderVersion=null;}}
  finally{if(version===generation)button.disabled=reminderVersion===null;}
 }
 async function loadCalendar(){
  if(reviewEdited.size||groupsDirty||g.CalendarDisplayAdmin?.dirty()||g.GoogleCalendarAdmin?.dirty()||g.CalendarPrivateSourceAdmin?.dirty())return;
  return run(async()=>{
   const version=generation;
   calendarInitialized=false;
   document.getElementById('portal-calendar-administration').hidden=false;
   document.getElementById('portal-calendar-admin-open').hidden=true;
   $('status').textContent='';
   $('review-status').textContent='Kalendereinträge werden geladen …';
   $('review-load').hidden=true;
   let config;
   try{
    await syncRoster();
    const state=await g.oneDriveReadState();
    if(version!==generation)return;
    admin();
    const savedMember=$('member').value,placeholder=node('option','Bitte Mitglied auswählen');
    placeholder.value='';
    $('member').replaceChildren(placeholder);
    for(const member of state.members||[]){
     const opt=node('option',[member.lastName,member.firstName].filter(Boolean).join(' '));
     opt.value=String(member.id);
     $('member').append(opt);
    }
    if([...$('member').children].some(opt=>opt.value===savedMember))$('member').value=savedMember;
    config=await request('config');
    if(version!==generation)return;
    admin();
   }catch(error){
    if(version!==generation)return;
    if(reviewSnapshot)reviewSnapshot.stale=true;
    showCalendarSection('events',true);
    $('review-status').textContent='Kalender konnte nicht geöffnet werden. '+(g.ConnectionStatus?.message(error)||error.message);
    $('review-load').hidden=false;
    reviewControls();
    return;
   }
   calendarInitialized=true;
   showCalendarSection(config.configured?'events':'connection',true);
   await loadReminderPolicy();
   await reviewCalendar();
   if(version!==generation)return;
   if(editEvent&&!editOpened&&reviewSnapshot&&!reviewSnapshot.stale)$('review-status').textContent='Der verlinkte Termin ist nicht mehr verfügbar oder bereits beendet.';
   await g.CalendarPrivateSourceAdmin?.mount(request,async()=>{lastLoad=0;await reviewCalendar();await refreshAttendance(true);});
   await g.GoogleCalendarAdmin?.mount(request);
   await g.CalendarGroupAccessAdmin?.mount(request);
   if(reviewSnapshot?.googleInstructionVersion===1)await g.CalendarDisplayAdmin?.googleColors(request);
   if(version!==generation)return;
   $('status').textContent=config.configured?'':'Bitte im Bereich Verbindung den privaten Google-Kalender einrichten.';
  });
 }
 function clearInstallation(){
  const panel=$('installation'),code=$('installation-code'),image=$('installation-qr'),field=$('installation-url'),feedback=$('installation-feedback');
  if(panel){panel.hidden=true;panel.open=false;}
  if(code)code.hidden=true;
  if(image)image.removeAttribute('src');
  if(field)field.value='';
  if(feedback)feedback.textContent='';
 }
 function showInstallation(){
  admin();
  $('installation-url').value=$('installation-open').href;
  $('installation-qr').src='assets/install/h2o-install.svg';
  $('installation-code').hidden=false;
 }
 async function copyInstallation(){
  admin();
  const panel=$('installation'),code=$('installation-code'),field=$('installation-url'),feedback=$('installation-feedback');
  if(panel.hidden||code.hidden||!field.value)return;
  feedback.textContent='';
  try{
   await navigator.clipboard.writeText($('installation-open').href);
   if(!panel.hidden&&!code.hidden)feedback.textContent='Installationslink kopiert.';
  }catch{
   if(panel.hidden||code.hidden)return;
   field.focus();
   field.select();
   feedback.textContent='Automatisches Kopieren nicht möglich. Den markierten Link bitte manuell kopieren.';
  }
 }
 function lock(){reminderVersion=null;reminderDirty=false;document.getElementById('portal-reminder-save').disabled=true;clearInstallation();g.PortalSubscriptionAdmin?.clear();g.CalendarPrivateSourceAdmin?.clear();g.CalendarGroupAccessAdmin?.clear();g.GoogleCalendarAdmin?.clear();g.CalendarDisplayAdmin?.clear();if(expiryTimer&&typeof clearTimeout==='function')clearTimeout(expiryTimer);expiryTimer=null;expandedGroups.clear();reviewEditors.clear();reviewSelection.clear();selectingEvents=false;groupEditing=null;groupSnapshot=null;groupDraft=null;groupsDirty=false;document.getElementById('calendar-help-groups')?.replaceChildren();document.getElementById('portal-keyword-groups')?.replaceChildren();document.getElementById('portal-calendar-administration').hidden=true;document.getElementById('portal-calendar-admin-open').hidden=false;document.getElementById('portal-calendar-admin-status').textContent='';const connectionStatus=document.getElementById('portal-calendar-connection-status');if(connectionStatus)connectionStatus.textContent='';generation++;calendarGeneration++;calendarInitialized=false;reviewLoading=false;reviewLastLoad=0;reviewSnapshot=null;$('review-load').hidden=true;reviewEdited.clear();reviewOpen.clear();reviewPinned.clear();reviewQuery='';reviewFilter='all';reviewShowSaved=true;if($('review-search'))$('review-search').value='';$('review-auto').disabled=true;$('review-events').replaceChildren();$('review-status').textContent='';clearInvitation();$('emergency').open=false;$('member').replaceChildren();updateAccessActions();document.getElementById('portal-admin-status').textContent='';}
 function chosen(){const linked=safeStorage.getItem('h2o_calendar_session');if(linked)try{const v=JSON.parse(linked);if(v.session===currentSessionId&&v.session)return v.event;}catch{}return selected;}
 async function replies(){const id=chosen();if(!id){replyData=null;paintReplies();return;}if(replyData?.event?.id!==id){replyData=null;paintReplies();}const result=await request('replies',{eventId:id});if(chosen()!==id)return;replyData=result;autoStageCalendarReplies();g.renderMembers?.();paintReplies();}
 let autoStagedSession="";
 function autoStageCalendarReplies(){
  if(typeof homeFlowStage==='undefined'||homeFlowStage!==2||!currentSessionId||currentOperationId||!replyData||replyData.stale||chosen()!==replyData.event.id||!oneDriveAdministrationReady()||typeof oneDriveStateConfirmed!=='undefined'&&!oneDriveStateConfirmed)return false;
  const key=currentSessionId+"|"+replyData.event.id;
  if(autoStagedSession===key)return false;
  autoStagedSession=key;
  return stageCalendarReplies(true);
 }
 function replyCandidates(){
  if(!replyData||currentOperationId||currentSessionId&&sessionType==='Einsatz')return [];
  const answers=new Map(replyData.replies.map(r=>[String(r.memberId),r.status]));
  const known=new Set(todayEntries().flatMap(e=>[e.storedName,e.displayName]).filter(Boolean));
  const type=currentSessionId?sessionType:replyData.event.attendanceType||replyData.event.sessionType;if(type==='Einsatz')return [];
  return members.filter(m=>(type!=='Ausschuss Sitzung'||m.committeeMember)&&(!Array.isArray(replyData.event.recipientIds)||replyData.event.recipientIds.includes(String(m.id)))&&answers.get(String(m.id))==='excused'&&!known.has(nameForStorage(m))&&!known.has(nameForTile(m))&&!pendingMemberStatuses.has(m.id)).map(member=>({member,status:'Entschuldigt'}));
 }
 function stageCalendarReplies(automatic=false){
  if(!replyData||replyData.stale||chosen()!==replyData.event.id||!oneDriveAdministrationReady()||typeof oneDriveStateConfirmed!=='undefined'&&!oneDriveStateConfirmed)return false;
  if(!replyCandidates().length)return false;
  const eventId=replyData.event.id;
  if(!currentSessionId&&!currentOperationId){if(typeof beginAttendanceFromContext!=='function')return false;beginAttendanceFromContext();}
  if(!currentSessionId||currentOperationId||sessionType==='Einsatz'||chosen()!==eventId)return false;
  const plan=replyCandidates();if(!plan.length){paintReplies();return false;}
  g.WorkflowUX?.beforeSelection();
  for(const {member,status} of plan)pendingMemberStatuses.set(member.id,status);
  chosenMemberIds=new Set(pendingMemberStatuses.keys());
  if(!automatic&&typeof setHomeFlowStage==='function')setHomeFlowStage(2);
  renderMembers();updateSelection();paintReplies();
  if(!automatic)showToast(plan.length+(plan.length===1?' Absage vorgemerkt.':' Absagen vorgemerkt.'));return true;
 }
 function paintReplies(){g.renderEntries?.();const area=document.getElementById('portal-attendance-replies');if(!area)return;const expanded=new Map([...area.querySelectorAll('details')].map(d=>[d.dataset.replyStatus,d.open]));area.replaceChildren();area.hidden=!replyData;if(!replyData)return;
  area.append(node('h3',replyData.event.title+' · '+date(replyData.event)));if(replyData.stale)area.append(node('p','Kalender derzeit nicht aktuell bestätigt.'));
  const plan=replyCandidates(),apply=node('button',plan.length+(plan.length===1?' Absage':' Absagen')+' vormerken');apply.type='button';apply.className='primary-button';apply.hidden=!plan.length;apply.disabled=replyData.stale||!oneDriveAdministrationReady()||typeof oneDriveStateConfirmed!=='undefined'&&!oneDriveStateConfirmed;apply.onclick=()=>stageCalendarReplies();area.append(apply);
  const answers=new Map(replyData.replies.map(r=>[String(r.memberId),r.status]));
  const pendingIds=Array.isArray(replyData.pendingReplyMemberIds)?new Set(replyData.pendingReplyMemberIds):null;
  for(const [status,title] of [['yes','Zugesagt'],['excused','Absage'],['maybe','Noch unsicher'],['open','Ohne Rückmeldung']]){const people=members.filter(m=>(!Array.isArray(replyData.event.recipientIds)||replyData.event.recipientIds.includes(String(m.id)))&&(status!=='open'||!pendingIds||pendingIds.has(String(m.id)))&&(answers.get(String(m.id))||'open')===status),details=node('details'),summary=node('summary',title+' ('+people.length+')');details.append(summary);details.dataset.replyStatus=status;details.open=expanded.has(status)?expanded.get(status):false;const names=node('p',people.map(m=>[m.lastName,m.firstName].filter(Boolean).join(' ')).join(' · ')||'Keine');if(people.length)details.append(names);area.append(details);}
  area.append(node('p','Zusagen zeigen die Planung. Anwesenheit wird per QR-Check-in oder manuell erfasst.'));
  const reminder=node('button',manual?'Versand fortsetzen / erneut prüfen':'Alle außer Personen mit Absage erinnern');reminder.type='button';reminder.className='outline-button';reminder.disabled=replyData.stale||replyData.event.start<=Date.now();reminder.onclick=async()=>{if(!requireAdmin(!document.getElementById(CALENDAR).hidden?CALENDAR:VIEW))return;if(!manual&&!confirm('Alle für diesen Termin freigegebenen Mitglieder mit aktivierten Handy-Mitteilungen erinnern? Personen mit Absage erhalten keine Nachricht.'))return;manual=manual||{eventId:replyData.event.id,requestId:crypto.randomUUID()};reminder.disabled=true;try{const result=await request('remind',{eventId:manual.eventId,requestId:manual.requestId}),previous=manual.total||{accepted:0,failed:0,failures:[]};manual.total={accepted:previous.accepted+result.accepted,failed:previous.failed+result.failed,failures:[...previous.failures,...(result.failures||[])]};showToast(g.CalendarPresentation.reminderResult({...result,...manual.total}));if(!result.remaining)manual=null;paintReplies();}catch(e){showToast(e.message+' Denselben Versand erneut prüfen.','error');reminder.disabled=false;reminder.textContent='Versand erneut prüfen';}};area.append(reminder);
 }
 function clearAttendanceCalendar(){
  list=[];selected=null;selectedYearFetchedAt=0;replyData=null;lastLoad=0;
  const picker=document.getElementById('portal-calendar-pick'),none=node('option','Ohne Kalendertermin / spontan');none.value='';picker?.replaceChildren(none);if(picker)picker.value='';paintReplies();
 }
 async function refreshAttendance(force=false,forceGoogle=false){
  if(document.hidden||!document.getElementById('portal-calendar-pick'))return;
  if(loading){if(force||forceGoogle)attendanceRefreshPending=true;if(forceGoogle)attendanceForcePending=true;return;}
  if(!force&&Date.now()-lastLoad<60000)return;
  loading=true;const epoch=attendanceEpoch,source=g.DrinksStore.sourceKey();
  try{
   if(typeof oneDriveAdministrationReady!=='function'||!oneDriveAdministrationReady()){
    clearAttendanceCalendar();
    throw Error('Für den privaten Kalender bitte die Cloudflare-Verbindung des Gerätehauses herstellen.');
   }
   await retryCompletions();
   const cal=await request('list',forceGoogle?{force:true}:{},forceGoogle?{keepSidebar:true}:{});
   if(epoch!==attendanceEpoch)return;
   lastLoad=Date.now();
   const now=Date.now(),running=Boolean(currentSessionId||currentOperationId),current=chosen();
   // The active attendance session stays linked to its event even after that
   // event ends. Past events remain available for direct calendar selection;
   // the automatic start card advances to the next future or ongoing event.
   const previous=list.find(e=>e.id===current);
   list=cal.events.filter(e=>!e.completedAt&&e.approved&&e.kind==='probe'&&(e.attendanceRequired!==false||running&&e.id===current)&&(e.end>now-366*86400000||(running&&e.id===current))).sort((a,b)=>a.start-b.start);
   // A rolling snapshot may predate a calendar selection. A later, confirmed
   // list can replace it, while an active capture keeps its original link.
   const preserveYearSelection=selectedYearFetchedAt>0&&(cal.stale||selectedYearFetchedAt>Number(cal.fetchedAt||0))&&!cal.events.some(e=>e.id===current);
   if((running||preserveYearSelection)&&previous&&!previous.completedAt&&!list.some(e=>e.id===previous.id)){
    list.push(previous);list.sort((a,b)=>a.start-b.start);
   }
   if(!preserveYearSelection)selectedYearFetchedAt=0;
   const picker=document.getElementById('portal-calendar-pick');if(!picker)return;
   const stillAvailable=list.some(e=>e.id===current&&(e.end>now||running||preserveYearSelection));
   const nextId=stillAvailable?current:(running||manualNoCalendar?'':(list.find(e=>e.end>now)?.id||''));
   picker.replaceChildren();const none=node('option','Ohne Kalendertermin / spontan');none.value='';picker.append(none);
   for(const e of list){const kind=e.sessionType||'Probe',title=e.title||kind,label=(title.trim().toLocaleLowerCase('de')===kind.toLocaleLowerCase('de')?title:title+' · '+kind)+(e.audienceRestricted===true||Array.isArray(e.recipientIds)?' · Nur ausgewählte Mitglieder':'');const option=node('option',date(e)+' · '+label);option.value=e.id;picker.append(option);}
   picker.value=nextId||'';
   // Automatically pick the next event only while no attendance session runs.
   // Applying the selection also sets its date and the centrally configured
   // session type. Never overwrite an explicit "spontan" choice.
   const next=list.find(e=>e.id===nextId),changed=next&&(previous?.start!==next.start||previous?.sessionType!==next.sessionType||previous?.attendanceType!==next.attendanceType);
   if(!running&&(nextId!==current||changed))select(true);
   document.getElementById('portal-calendar-status').textContent=cal.configured?(cal.stale?'Kalender zuletzt nicht aktualisiert.':'Kalenderstand: '+new Date(cal.fetchedAt).toLocaleString('de-DE')):'Privaten Kalender unter Einstellungen → Kalender → Verbindung einrichten.';
   g.syncAttendanceStart?.();await replies();return !cal.stale;
  }catch(e){const status=document.getElementById('portal-calendar-status');if(epoch===attendanceEpoch){if([401,403].includes(e.status)||source!==g.DrinksStore.sourceKey())clearAttendanceCalendar();if(status)status.textContent=g.ConnectionStatus?.message(e)||e.message;}return false;}
  finally{loading=false;g.syncAttendanceStart?.();const again=attendanceRefreshPending,googleAgain=attendanceForcePending;attendanceRefreshPending=attendanceForcePending=false;if(again)await refreshAttendance(true,googleAgain);}
 }
 function select(automatic=false){const id=document.getElementById('portal-calendar-pick').value;if(manual){document.getElementById('portal-calendar-pick').value=chosen()||'';return showToast('Bitte zuerst den unbestätigten Erinnerungsversand erneut prüfen.','error');}const e=list.find(e=>e.id===id);if((currentOperationId||currentSessionId)&&id!==chosen()){document.getElementById('portal-calendar-pick').value=chosen()||'';return showToast('Eine Erfassung läuft bereits. Bitte diesen Termin zuerst abschließen oder verwerfen.','error');}selected=id||null;if(!automatic){manualNoCalendar=!id;selectedYearFetchedAt=0;}replyData=null;if(e){const spontaneous=document.getElementById('attendanceSpontaneous');if(spontaneous)spontaneous.open=false;if(!currentSessionId&&!currentOperationId){const sessionType=e.attendanceType||(e.sessionType==='Probe'?'Allgemeine Probe':e.sessionType);if(['Allgemeine Probe','Sonderprobe','Unterricht','Ausschuss Sitzung','Fitness','Veranstaltung','Einsatz'].includes(sessionType)){if(typeof chooseSessionType==='function')chooseSessionType(sessionType,{calendar:true});else document.querySelector('#sessionTypes [data-session-type="'+sessionType+'"]')?.click();}}currentProbeDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date(e.start));const input=byId('probeDateInput');if(input)input.value=currentProbeDate;}
  if(currentSessionId)safeStorage.setItem('h2o_calendar_session',JSON.stringify({session:currentSessionId,event:selected}));g.syncAttendanceStart?.();if(!automatic&&typeof oneDriveAdministrationReady==='function'&&oneDriveAdministrationReady())replies().catch(e=>{document.getElementById('portal-calendar-status').textContent=e.message;});}
 // Calendar clicks use the existing picker and its running-session protection.
 function selectCalendarEvent(id,yearEvent=null,yearFetchedAt=0){
  const picker=document.getElementById('portal-calendar-pick');
  if(!picker||!oneDriveAdministrationReady()||!g.PortalCalendar.withoutDeleted([{id}],g.DrinksStore.sourceKey()).length)return false;
  if((currentOperationId||currentSessionId)&&id!==chosen()){showToast('Eine Erfassung läuft bereits. Bitte diesen Termin zuerst abschließen oder verwerfen.','error');return false;}
  if(manual){showToast('Bitte zuerst den unbestätigten Erinnerungsversand erneut prüfen.','error');return false;}
  let event=list.find(e=>e.id===id&&!e.completedAt&&e.approved&&e.kind==='probe'&&e.attendanceRequired!==false);
  let fallback=false;
  // The confirmed annual view can load before the rolling attendance list.
  if(!event&&yearEvent?.id===id&&yearEvent.approved===true&&yearEvent.kind==='probe'&&yearEvent.attendanceRequired!==false&&!yearEvent.completedAt&&Number.isFinite(yearEvent.start)&&Number.isFinite(yearEvent.end)&&yearEvent.end>=yearEvent.start){
   fallback=true;event={...yearEvent};
   list.push(event);list.sort((a,b)=>a.start-b.start);
   const option=node('option',date(event)+' · '+(event.title||event.attendanceType||'Termin'));
   option.value=id;picker.append(option);
  }
  if(!event){showToast('Dieser Termin ist noch nicht zur Erfassung verfügbar. Bitte den Kalender aktualisieren.','error');return false;}
  const previousYearFetchedAt=chosen()===id?selectedYearFetchedAt:0;
  picker.value=id;select();
  if(chosen()!==id)return false;
  selectedYearFetchedAt=fallback?(Number(yearFetchedAt)||Date.now()):previousYearFetchedAt;
  return true;
 }
 function calendarEventDeleted(id){
  const source=g.DrinksStore.sourceKey();if(!g.PortalCalendar.rememberDeletion(id,source))return;
  const running=Boolean(currentSessionId||currentOperationId),current=chosen();
  list=list.filter(event=>event.id!==id||running&&current===id);
  if(reviewSnapshot)reviewSnapshot.events=reviewSnapshot.events.filter(event=>event.id!==id);
  for(const ids of [reviewSelection,reviewEdited,reviewOpen,reviewPinned])ids.delete(id);
  reviewEditors.delete(id);document.querySelector('[data-event-id="'+id+'"]')?.remove();
  const picker=document.getElementById('portal-calendar-pick');
  if(!(running&&current===id))for(const option of Array.from(picker?.options||[]))if(option.value===id)option.remove();
  if(!running&&current===id){selected=null;selectedYearFetchedAt=0;replyData=null;if(picker){picker.value=list.find(event=>event.end>Date.now())?.id||'';select(true);}}
  g.CalendarSidebar?.eventDeleted?.();g.YearPlan?.eventDeleted?.();g.syncAttendanceStart?.();
 }
 function isNextEvent(){return chosen()===list.find(e=>e.end>Date.now())?.id;}
 function selectedEvent(){return list.find(e=>e.id===chosen())||null;}
 function attendanceAudience(){
  const id=chosen();if(!id)return null;
  const event=replyData?.event?.id===id&&!replyData.stale?replyData.event:selectedEvent();
  // Public calendars deliberately omit private recipient IDs. Never interpret
  // a restricted public event without its roster as an invitation to everyone.
  if(!event||event.audienceRestricted===true&&!Array.isArray(event.recipientIds))return {pending:true};
  return {recipientIds:Array.isArray(event.recipientIds)?[...event.recipientIds]:null};
 }
 async function resolveAttendanceAudience(eventId){
  const result=await request('replies',{eventId});
  if(result.stale||result.event?.id!==eventId||result.event.audienceRestricted===true&&!Array.isArray(result.event.recipientIds))throw Error('Die Gruppenzuordnung des Kalendertermins konnte nicht bestätigt werden. Bitte Kalender aktualisieren.');
  return {recipientIds:Array.isArray(result.event.recipientIds)?[...result.event.recipientIds]:null};
 }
 function useSpontaneous(){if(currentSessionId||currentOperationId)return false;selected=null;selectedYearFetchedAt=0;manualNoCalendar=true;replyData=null;const picker=document.getElementById('portal-calendar-pick');if(picker)picker.value='';currentProbeDate=typeof systemToday==='function'?systemToday():new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date());const input=byId('probeDateInput');if(input)input.value=currentProbeDate;paintReplies();return true;}
 async function staffingForClosing(){
  const eventId=chosen(),session=currentSessionId;
  if(!eventId||!session||currentOperationId)return null;
  if(selectedDate()!==today())throw Error('Das Erfassungsdatum passt nicht zum Kalendertermin.');
  const result=await request('staffing-plan',{eventId});
  if(chosen()!==eventId||currentSessionId!==session||result.eventId!==eventId)throw Error('Der Termin wurde gewechselt.');
  return result.plan;
 }
 function selectedDate(){const e=list.find(e=>e.id===chosen());return e?new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date(e.start)):null;}
 function sessionStarted(){const date=selectedDate();if(date)currentProbeDate=date;if(selected&&currentSessionId)safeStorage.setItem('h2o_calendar_session',JSON.stringify({session:currentSessionId,event:selected}));paintReplies();}
 function discard(keepCalendar=false){
  safeStorage.removeItem('h2o_calendar_session');
  if(!keepCalendar){
   // Bereits geladene Termine sofort zeigen, auch wenn der nächste Abruf langsam ist.
   selected=list.find(e=>e.approved&&e.kind==='probe'&&e.end>Date.now())?.id||null;
   selectedYearFetchedAt=0;replyData=null;manualNoCalendar=false;autoStagedSession="";
  }
  const picker=document.getElementById('portal-calendar-pick');if(picker)picker.value=selected||'';
  paintReplies();
  if(!keepCalendar){
   lastLoad=0;
   // Der Aufrufer räumt zuerst die alte Erfassung auf. Danach ohne Minutensperre laden.
   queueMicrotask(()=>{g.syncAttendanceStart?.();refreshAttendance(true);});
  }
 }

 function init(){
  try{localStorage.removeItem('h2o_calendar_public_origin');}catch{}
  if($('installation'))$('installation').ontoggle=()=>{if($('installation').open&&$('installation-code').hidden){try{showInstallation();}catch{$('installation').open=false;}}};
  if($('installation-copy'))$('installation-copy').onclick=()=>run(copyInstallation);
  if(editEvent){const back=node('a','Zurück zum Google Kalender');back.href='https://calendar.google.com/calendar/u/0/r';back.rel='noreferrer';document.getElementById(CALENDAR).prepend(back);g.addEventListener('load',()=>showView(CALENDAR),{once:true});}

  $('identity-recover').onclick=()=>identityTicket('reset');$('invite').onclick=()=>identityTicket('start');$('restore').onclick=()=>identityTicket('restore');$('share').onclick=()=>shareInvitation(false);$('copy').onclick=()=>shareInvitation(true);
  document.getElementById('portal-reminder-form').onsubmit=saveReminderPolicy;document.getElementById('portal-reminder-form').oninput=()=>{reminderDirty=true;};
  document.getElementById('portal-calendar-back').onclick=()=>showView('settingsView');document.getElementById('portal-calendar-admin-open').onclick=()=>{if(requireAdmin(CALENDAR))loadCalendar();};$('back').onclick=()=>{lock();showView('settingsView');};$('member').onchange=()=>{generation++;clearInvitation();$('emergency').open=false;updateAccessActions();$('status').textContent='';};$('review-load').onclick=()=>{if(!cancelChanges())return;return calendarInitialized?reviewCalendar():loadCalendar();};$('review-auto').onclick=acceptAutomatic;$('review-toggle').onclick=()=>{if(!cancelChanges())return;reviewShowSaved=false;reviewPinned.clear();reviewControls();};$('review-all').onclick=()=>{if(!cancelChanges())return;reviewShowSaved=true;reviewPinned.clear();reviewControls();};$('review-select').onclick=()=>{if(!cancelChanges())return;selectingEvents=!selectingEvents;reviewSelection.clear();reviewControls();};$('review-filter').onchange=()=>{if(!cancelChanges()){$('review-filter').value=reviewFilter;return;}reviewFilter=$('review-filter').value;reviewPinned.clear();reviewControls();};$('review-search').oninput=()=>{reviewQuery=String($('review-search').value||'').trim().toLocaleLowerCase('de');reviewPinned.clear();reviewControls();};
  for(const key of ['events','groups','connection'])document.getElementById('portal-calendar-nav-'+key).onclick=()=>showCalendarSection(key);
  g.addEventListener('beforeunload',event=>{if(groupsDirty||reviewEdited.size){event.preventDefault();event.returnValue='';}});
  const observer=new MutationObserver(()=>{if(document.getElementById(VIEW).hidden&&document.getElementById(CALENDAR).hidden)lock();});for(const id of [VIEW,CALENDAR])observer.observe(document.getElementById(id),{attributes:true,attributeFilter:['hidden']});
  const panel=document.querySelector('#attendanceView .home-session-type-panel'),section=node('section');section.className='portal-calendar-picker';section.hidden=true;section.innerHTML='<select id="portal-calendar-pick" aria-label="Kalendertermin"><option value="">Ohne Kalendertermin / spontan</option></select><p id="portal-calendar-status" role="status"></p>';panel.append(section);document.getElementById('portal-calendar-pick').onchange=()=>select();
  const replyArea=node('section');replyArea.id='portal-attendance-replies';replyArea.className='panel portal-attendance-replies';document.querySelector('#attendanceView .input-column').append(replyArea);paintReplies();
  const attendanceView=document.getElementById('attendanceView'),attendanceObserver=new MutationObserver(()=>{if(!attendanceView.hidden)refreshAttendance(true);});attendanceObserver.observe(attendanceView,{attributes:true,attributeFilter:['hidden']});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)g.CalendarPrivateSourceAdmin?.forget();if(!document.hidden){if(!attendanceView.hidden)refreshAttendance(true);if(!document.getElementById(CALENDAR).hidden&&!document.getElementById('portal-calendar-administration').hidden)reviewCalendar({automatic:true});}});
  g.addEventListener('online',()=>{
   refreshAttendance(true);
   if(document.getElementById(CALENDAR).hidden||$('review-load').hidden||busy)return;
   if(calendarInitialized)reviewCalendar({automatic:true});else loadCalendar();
  });
  queueMicrotask(()=>refreshAttendance(true));
  setInterval(()=>{if(document.hidden)return;if(!byId('attendanceView').hidden)refreshAttendance();if(!document.getElementById(CALENDAR).hidden&&!document.getElementById('portal-calendar-administration').hidden)reviewCalendar({automatic:true});},60000);
 }

 function completionQueue(){
  try{const items=JSON.parse(safeStorage.getItem('h2o_saved_completions')||'[]');return Array.isArray(items)?items:[];}catch{return [];}
 }
 function saveCompletionQueue(items){if(items.length)safeStorage.setItem('h2o_saved_completions',JSON.stringify(items));else safeStorage.removeItem('h2o_saved_completions');}
 async function retryCompletions(){
  const source=g.DrinksStore.sourceKey();
  for(const job of completionQueue().filter(item=>item.source===source)){
   const result=await request('complete',{eventId:job.eventId,eventStart:job.eventStart,sessionId:job.sessionId});
   if(result.ok!==true)throw Error('Kalenderabschluss wurde nicht bestätigt.');
   saveCompletionQueue(completionQueue().filter(item=>!(item.source===source&&item.sessionId===job.sessionId)));
  }
 }
 async function completeAttendance(){
  const event=selectedEvent();if(!event)return;
  const sessionId=currentSessionId;if(!sessionId)throw Error('Die laufende Erfassungskennung fehlt.');
  const source=g.DrinksStore.sourceKey(),job={source,eventId:event.id,eventStart:event.start,sessionId};
  // Only called after Cloudflare has acknowledged the saved report. Retrying this
  // metadata write must never upload the report again or recreate attendance.
  saveCompletionQueue([...completionQueue().filter(item=>!(item.source===source&&item.sessionId===sessionId)),job]);
  list=list.filter(item=>item.id!==event.id);lastLoad=0;
  g.CalendarSidebar?.clear();
  await retryCompletions();
 }
 async function finalizeFitnessAudience(notApplicableNames){
  const event=selectedEvent();if(!['Fitness','Veranstaltung'].includes(event?.attendanceType)||!notApplicableNames.length)return;
  const snapshot=await request('list'),current=snapshot.events.find(e=>e.id===event.id);if(!current||snapshot.stale)throw Error('Fitness-Zuordnung vor Abschluss bitte aktualisieren.');
  const excluded=members.filter(member=>notApplicableNames.includes(nameForStorage(member))||notApplicableNames.includes(nameForTile(member))).map(member=>String(member.id));
  if(!excluded.length)return;
  const common={eventId:event.id,kind:'probe',approved:current.approved,sessionType:event.attendanceType,attendanceType:event.attendanceType,location:current.location,clothing:current.clothing,expectedVersion:snapshot.rulesVersion,expectedGroupsVersion:snapshot.groupsVersion};
  if(current.recipientMode!=='individual'&&current.groupIds?.length)await request('classify',{...common,recipientMode:'groups',groupIds:current.groupIds,includeIds:current.includeIds||[],excludeIds:[...new Set([...(current.excludeIds||[]),...excluded])]});
  else await request('classify',{...common,recipientMode:current.recipientMode==='individual'?'individual':'manual',recipientIds:(current.recipientIds||members.map(member=>String(member.id))).filter(id=>!excluded.includes(id))});
 }
 g.PortalAdmin={staffingForClosing,calendarEventDeleted,eventStatistics:year=>{if(!requireAdmin('settingsStatisticsView'))return Promise.reject(Error('Bitte die Verwaltung entsperren.'));return request('event-statistics',{year});},completeAttendance,finalizeFitnessAudience,fitnessStatistics:year=>{if(!requireAdmin('settingsStatisticsView'))return Promise.reject(Error('Bitte die Verwaltung entsperren.'));return request('fitness-statistics',{year});},calendarModeChanged:()=>reviewCalendar(),checkin:(action,data)=>request('checkin-'+action,data),load,loadCalendar,lock,reviewOverview,openReview,beforeView,refreshAttendance,sessionStarted,autoStageCalendarReplies,discard,syncRoster,renderSyncStatus,storageChanged,selectedDate,selectedEvent,selectCalendarEvent,isNextEvent,attendanceAudience,resolveAttendanceAudience,useSpontaneous,attendanceChanged:paintReplies};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})(globalThis);
