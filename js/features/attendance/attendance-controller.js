const pendingMemberStatuses=new Map();
const attendanceDraftKey='fw_v1_attendance_draft';
let attendanceDraftOutcome='',attendanceDraftSignature='',attendanceDraftSession='',attendanceDraftScope='';
function attendanceDraftSource(){if(window.CloudStorage?.connected)return CloudStorage.source;return JSON.stringify(['fw_onedrive_client_id','fw_onedrive_shared_folder_url'].map(key=>safeStorage.getItem(key)||''));}
function persistAttendanceDraft(){
  if(window.AppPrivacy?.clearing)return;
  const id=currentOperationId||currentSessionId;
  try{
    if(!id){safeStorage.removeItem(attendanceDraftKey);attendanceDraftSignature='';attendanceDraftOutcome='';attendanceDraftSession='';attendanceDraftScope='';return;}
    if(attendanceDraftSession!==id){attendanceDraftSession=id;attendanceDraftScope=attendanceDraftSource();}
    if(attendanceDraftScope!==attendanceDraftSource()){attendanceDraftOutcome='Datenordner geändert. Den laufenden Termin bitte im bisherigen Ordner fortsetzen.';return;}
    const data={version:1,id,source:attendanceDraftSource(),type:sessionType,date:today(),topic:currentClosingTopic,pending:[...pendingMemberStatuses],assignments:operationAssignments,roles:operationAssignmentRoles,breathing:breathingProtectionPlanned};
    const signature=JSON.stringify(data);if(signature===attendanceDraftSignature)return;
    safeStorage.setItem(attendanceDraftKey,JSON.stringify({...data,updatedAt:Date.now()}));
    attendanceDraftSignature=signature;attendanceDraftOutcome=safeStorage.persistent?'Entwurf auf diesem Gerät gesichert.':'Entwurf nur für diese Browsersitzung gemerkt.';
  }catch{attendanceDraftOutcome='Entwurf konnte nicht gesichert werden. Diese Seite bitte geöffnet lassen.';}
}
function restoreAttendanceDraft(){
  try{
    const saved=JSON.parse(safeStorage.getItem(attendanceDraftKey)||'null'),id=currentOperationId||safeStorage.getItem('fw_v1_current_session_id');
    if(!id)return;
    if(saved?.id===id){attendanceDraftSession=id;attendanceDraftScope=saved.source;}
    const rows=entries.filter(e=>e.operationId===id||e.sessionId===id);
    if(saved&&saved.id===id&&saved.source===attendanceDraftSource()&&saved.version===1&&['Allgemeine Probe','Sonderprobe','Unterricht','Ausschuss Sitzung','Fitness','Veranstaltung','Einsatz'].includes(saved.type)){
      if(saved.type==='Einsatz'&&!currentOperationId||saved.type!=='Einsatz'&&currentOperationId)return;
      sessionType=saved.type;if(!currentOperationId)currentSessionId=id;
      if(/^\d{4}-\d{2}-\d{2}$/.test(saved.date)&&!Number.isNaN(Date.parse(saved.date)))currentProbeDate=saved.date;
      currentClosingTopic=String(saved.topic||'').slice(0,300);breathingProtectionPlanned=saved.breathing===true;
      const allowed=sessionType==='Einsatz'?['Anwesend']:sessionType==='Allgemeine Probe'?['Anwesend','Entschuldigt','Orga']:['Sonderprobe','Fitness','Unterricht','Veranstaltung'].includes(sessionType)?['Anwesend','Entschuldigt','Betrifft nicht']:['Anwesend','Entschuldigt'];
      for(const pair of Array.isArray(saved.pending)?saved.pending:[]){if(!Array.isArray(pair))continue;const [memberId,status]=pair,member=members.find(m=>m.id===memberId);if(member&&member.fitnessTrainer!==true&&allowed.includes(status)&&!(sessionType==='Einsatz'&&member.ageDepartment)&&!(sessionType==='Ausschuss Sitzung'&&!member.committeeMember)&&!rows.some(e=>e.storedName===nameForStorage(member)||e.displayName===nameForTile(member)))pendingMemberStatuses.set(memberId,status);}
      chosenMemberIds=new Set(pendingMemberStatuses.keys());chosenRole='Anwesend';
      if(currentOperationId){operationAssignments={...(saved.assignments||{})};operationAssignmentRoles={...(saved.roles||{})};}
      attendanceDraftOutcome='Entwurf wiederhergestellt · Markierungen bitte prüfen und übernehmen.';
    }else if(!saved&&rows.length){sessionType=rows[0].sessionType||sessionType;currentProbeDate=rows[0].date||systemToday();if(!currentOperationId)currentSessionId=id;}
  }catch{attendanceDraftOutcome='Gesicherter Entwurf konnte nicht gelesen werden.';}
}
function flushAttendanceDraft(){
  if(window.AppPrivacy?.clearing)return;
  if(currentOperationId&&byId('operationReportForm')?.hidden===false)try{persistOperationDraft(collectOperationData());}catch{}
  persistAttendanceDraft();
}
window.addEventListener('pagehide',flushAttendanceDraft);
document.addEventListener('visibilitychange',()=>{if(document.hidden)flushAttendanceDraft();});
document.addEventListener('change',event=>{if(['probeDateInput','breathingProtectionPlanned'].includes(event.target?.id))persistAttendanceDraft();});
let probeCompletionMode="direct";
function syncStep3ButtonState(){
  const button=byId("exportResetButton");
  if(!button)return;
  const hasUnappliedSelection=pendingMemberStatuses.size>0;
  const hasSavedAttendance=todayEntries().length>0;
  button.disabled=hasUnappliedSelection||!hasSavedAttendance;
  button.setAttribute("aria-disabled",String(button.disabled));
  button.title=hasUnappliedSelection?"Bitte zuerst die Auswahl übernehmen.":"";
}
function fitMemberLastNames(){
  const labels=[...document.querySelectorAll("#attendanceSelectionWorkspace .member-last-name")];
  if(!labels.length)return;
  const maxPx=18.9,minPx=11.5,step=.25;
  let size=maxPx;
  labels.forEach(label=>label.style.fontSize=`${maxPx}px`);
  while(size>minPx&&labels.some(label=>label.scrollWidth>label.clientWidth+1)){
    size=Math.max(minPx,size-step);
    labels.forEach(label=>label.style.fontSize=`${size}px`);
  }
  document.documentElement.style.setProperty("--member-last-name-size",`${size}px`);
}
function renderMembers() {
  members = sortMembers(members);
  const current = todayEntries();
  const recordedNames = new Set(current.flatMap(entry => [entry.storedName, entry.displayName].filter(Boolean)));
  const audience=sessionType==="Einsatz"?null:window.PortalAdmin?.attendanceAudience?.();
  const invited=Array.isArray(audience?.recipientIds)?new Set(audience.recipientIds.map(String)):null;
  const eligibleMembers = members.filter(member => member.fitnessTrainer !== true && !audience?.pending && (!invited||invited.has(String(member.id))) &&
    (sessionType === "Ausschuss Sitzung" ? member.committeeMember : sessionType === "Einsatz" ? !member.ageDepartment : true));
  for(const member of members)if(member.fitnessTrainer===true)pendingMemberStatuses.delete(member.id);
  const availableMembers = eligibleMembers.filter(member => !recordedNames.has(nameForStorage(member)) && !recordedNames.has(nameForTile(member)));
  if (!availableMembers.some(member => member.id === chosenMemberId)) chosenMemberId = "";
  chosenMemberIds = new Set([...chosenMemberIds].filter(id => availableMembers.some(member => member.id === id)));
  const multiMode = (sessionType === "Allgemeine Probe" && (chosenRole === "Anwesend" || chosenRole === "Entschuldigt" || chosenRole === "Orga")) ||
    (["Sonderprobe","Fitness","Unterricht","Veranstaltung"].includes(sessionType) && (chosenRole === "Anwesend" || chosenRole === "Entschuldigt" || chosenRole === "Betrifft nicht")) ||
    ((sessionType === "Unterricht" || sessionType === "Ausschuss Sitzung") && (chosenRole === "Anwesend" || chosenRole === "Entschuldigt")) ||
    (sessionType === "Einsatz" && chosenRole === "Anwesend");
  const renderMemberButton = member => {
    const selected = multiMode ? chosenMemberIds.has(member.id) : member.id === chosenMemberId;
    const organizationSelected = selected && chosenRole === "Orga";
    const extra=["Sonderprobe","Fitness","Unterricht","Veranstaltung"].includes(sessionType)?`<button type="button" class="member-status-action status-na ${pendingMemberStatuses.get(member.id)==="Betrifft nicht"?"selected":""}" aria-pressed="${pendingMemberStatuses.get(member.id)==="Betrifft nicht"}" data-quick-status="Betrifft nicht" data-quick-member="${escapeHtml(member.id)}"><span class="status-icon">−</span></button>`:sessionType==="Allgemeine Probe"?`<button type="button" class="member-status-action status-orga ${pendingMemberStatuses.get(member.id)==="Orga"?"selected":""}" aria-pressed="${pendingMemberStatuses.get(member.id)==="Orga"}" data-quick-status="Orga" data-quick-member="${escapeHtml(member.id)}"><span class="status-icon">O</span></button>`:"";
    const excused=sessionType==="Einsatz"?"":`<button type="button" class="member-status-action status-excused ${pendingMemberStatuses.get(member.id)==="Entschuldigt"?"selected":""}" aria-pressed="${pendingMemberStatuses.get(member.id)==="Entschuldigt"}" data-quick-status="Entschuldigt" aria-label="Absage" title="Absage" data-quick-member="${escapeHtml(member.id)}"><span class="status-icon">E</span></button>`;
    return `<article class="member-direct-card ${member.ageDepartment ? "age-member-card" : ""}"><strong class="member-name-two-lines"><span class="member-last-name">${escapeHtml(member.lastName)}</span><span class="member-first-name">${escapeHtml(member.firstName)}</span></strong><div class="member-direct-actions"><button type="button" class="member-status-action status-present ${pendingMemberStatuses.get(member.id)==="Anwesend"?"selected":""}" aria-pressed="${pendingMemberStatuses.get(member.id)==="Anwesend"}" data-quick-status="Anwesend" data-quick-member="${escapeHtml(member.id)}"><span class="status-icon">✓</span></button>${excused}${extra}</div><button type="button" class="outline-button member-commit" data-commit-member="${escapeHtml(member.id)}" aria-label="Übernehmen: ${escapeHtml(nameForTile(member))}"${pendingMemberStatuses.has(member.id)?"":" hidden"}>Übernehmen</button></article>`;
  };
  const visibleMembers=availableMembers;
  const activeMembers=visibleMembers.filter(member=>!member.ageDepartment),ageMembers=visibleMembers.filter(member=>member.ageDepartment);
  const legendItems=sessionType==="Einsatz"
    ? `<span><b class="legend-a">✓</b>Anwesend</span>`
    : sessionType==="Allgemeine Probe"
      ? `<span><b class="legend-a">✓</b>Anwesend</span><span><b class="legend-e">E</b>Absage</span><span><b class="legend-o">O</b>Organisation</span>`
      : ["Sonderprobe","Fitness","Unterricht","Veranstaltung"].includes(sessionType)
        ? `<span><b class="legend-a">✓</b>Anwesend</span><span><b class="legend-e">E</b>Absage</span><span><b class="legend-na">−</b>Betrifft nicht</span>`
        : `<span><b class="legend-a">✓</b>Anwesend</span><span><b class="legend-e">E</b>Absage</span>`;
  let headingLegend=byId("stage2StatusLegend");
  if(!headingLegend && byId("stage2Heading")){
    headingLegend=document.createElement("aside");
    headingLegend.id="stage2StatusLegend";
    headingLegend.className="member-status-legend member-status-legend-heading";
    headingLegend.setAttribute("aria-label","Legende der Statusabkürzungen");
    const dateControl=byId("probeDateInput")?.closest("label");
    byId("stage2Heading").insertBefore(headingLegend,dateControl||null);
  }
  if(headingLegend){headingLegend.innerHTML=`<strong>Legende</strong>${legendItems}`;headingLegend.querySelectorAll(".legend-a").forEach(item=>item.textContent="✓");}
  const sections = [
    `<section class="member-section member-section-active"><div class="member-section-heading"><h4>Einsatzabteilung</h4><span>${activeMembers.length}</span></div><div class="member-subgrid">${activeMembers.map(renderMemberButton).join("")}</div></section>`,
    ageMembers.length ? `<section class="member-section member-section-age"><div class="member-section-heading"><h4>Alterskameraden</h4><span>${ageMembers.length}</span></div><p>Anwesende Mitglieder auswählen. Nicht ausgewählte Mitglieder werden beim Abschluss als „Fehlt“ gewertet.</p><div class="member-subgrid">${ageMembers.map(renderMemberButton).join("")}</div></section>` : ""
  ];
  byId("members").innerHTML = !members.length ? '<p class="empty-state" role="status">Keine Mitglieder geladen. Bitte Cloudflare verbinden bzw. synchronisieren.</p>' : audience?.pending ? '<p class="empty-state" role="status">Die Gruppenzuordnung dieses Kalendertermins wird geprüft.</p>' : !eligibleMembers.length ? '<p class="empty-state" role="status">Für diese Terminart sind keine Mitglieder hinterlegt. Bitte die Mitgliedereinstellungen prüfen.</p>' : sections.join("");
  window.AttendanceSmart?.refresh(availableMembers.length);
  requestAnimationFrame(fitMemberLastNames);
  byId("memberCount").textContent = multiMode ? `${chosenMemberIds.size} ausgewählt · ${availableMembers.length} offen` : `${availableMembers.length} offen`;
}
function attendanceStartState(){
  const running=Boolean(currentSessionId||currentOperationId),event=window.PortalAdmin?.selectedEvent?.(),type=running?sessionType:pendingSessionType||event?.attendanceType||(event?.sessionType==="Probe"?"Allgemeine Probe":event?.sessionType)||"";
  const rows=todayEntries(),pending=pendingMemberStatuses.size;
  return {running,event,type,title:event?.title||(running?sessionType:type?"Spontaner Termin":"Termin beginnen"),date:!running&&!event&&!type?"":event?new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',weekday:'short',day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit',...(event.allDay?{hour:undefined,minute:undefined}:{})}).format(new Date(event.start)):new Date(today()+'T12:00:00').toLocaleDateString('de-DE'),action:running?"Erfassung fortsetzen":type?"Anwesenheit erfassen":"Terminart wählen",summary:running?rows.filter(e=>e.status==="Anwesend").length+" anwesend · "+rows.filter(e=>e.status==="Entschuldigt").length+" Absagen"+(pending?" · "+pending+" noch zu übernehmen":""):event?[event.location,event.clothing].filter(Boolean).join(" · "):""};
}
function syncAttendanceStart(){
  const card=byId('attendanceStartCard');if(!card)return;
  const state=attendanceStartState();
  const dateHeading=byId('homeTodayDate');if(dateHeading)dateHeading.textContent=new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(new Date());
  const topic=byId('attendanceStartTopic'),parts=state.event?state.title.split(' · '):[state.title];
  byId('attendanceStartTitle').textContent=topic?parts[0]:state.title;if(topic){topic.textContent=parts.slice(1).join(' · ');topic.hidden=!topic.textContent;}byId('attendanceStartMeta').textContent=state.date;byId('attendanceStartMeta').hidden=!state.date;byId('attendanceStartSummary').textContent=state.summary;byId('attendanceStartSummary').hidden=!state.summary;
  const eyebrow=byId('attendanceStartEyebrow');eyebrow.textContent=state.running?'Laufender Termin':state.event?(window.PortalAdmin?.isNextEvent?.()?(state.event.start<=Date.now()?'Aktueller Termin':'Nächster Termin'):'Ausgewählter Termin'):'';eyebrow.hidden=!eyebrow.textContent;
  const next=byId('continueToAttendanceButton');if(next){next.disabled=false;next.textContent=state.action;}
  const runningOperation=Boolean(currentOperationId)&&sessionType==='Einsatz',operationTitle=byId('homeOperationTitle'),operationAction=byId('homeOperationActionLabel');if(operationTitle)operationTitle.textContent=runningOperation?'Einsatz fortsetzen':'Einsatz erfassen';if(operationAction)operationAction.textContent=runningOperation?'Fortsetzen':state.running?'Neuen Einsatz starten':'Erfassung öffnen';
  const spontaneousStart=byId('spontaneousStartButton');if(spontaneousStart)spontaneousStart.disabled=state.running||Boolean(state.event)||!state.type;
  const calendarStatus=byId('attendanceStartCalendarStatus');if(calendarStatus){calendarStatus.textContent=byId('portal-calendar-status')?.textContent||'';calendarStatus.hidden=state.running||Boolean(state.type)||!calendarStatus.textContent;}
  const hint=byId('sessionHint');if(hint&&!state.running)hint.textContent=state.type&&!state.event?'Terminart gewählt. Mit „Spontanen Termin starten“ zu den Personen wechseln.':'Terminart wählen und die Anwesenheit erfassen.';
  const choices=byId('attendanceSpontaneous');if(choices){choices.hidden=state.running;if(state.running)choices.open=false;}
  window.CalendarSidebar?.syncSelection?.();
}
function beginAttendanceFromContext(){
  if(currentSessionId||currentOperationId){setHomeFlowStage(2);renderSessionType();renderMembers();renderEntries();updateSelection();window.scrollTo?.({top:0,left:0,behavior:"instant"});return;}
  const event=window.PortalAdmin?.selectedEvent?.();
  if(event){const type=event.attendanceType||(event.sessionType==='Probe'?'Allgemeine Probe':event.sessionType);chooseSessionType(type,{calendar:true});}
  if(pendingSessionType)return continueToAttendance();
  byId('attendanceSpontaneous').open=true;
  byId('sessionTypes')?.querySelector('button')?.focus();
}
function beginOperationFromHome(){
  if(window.__sessionTypeTransitionRunning)return;
  if(currentOperationId&&sessionType==='Einsatz')return beginAttendanceFromContext();
  if((currentSessionId||currentOperationId)&&!discardCurrentAttendanceSession())return;
  chooseSessionType('Einsatz');
  continueToAttendance();
}
function updatePrimaryAction() {
  persistAttendanceDraft();
  const button=byId("exportResetButton"),rows=todayEntries(),count=rows.length,hasEntries=count>0,pending=pendingMemberStatuses.size;
  if(!button)return;
  button.textContent=sessionType==="Allgemeine Probe"?"Weiter zu Schritt 3":sessionType==="Einsatz"?"Fahrzeuge zuordnen":"Termin prüfen und abschließen";
  button.disabled=Boolean(pending)||!hasEntries;button.hidden=pending>0;
  button.title=pending?"Bitte zuerst die Markierungen übernehmen.":hasEntries?"Nächsten Schritt öffnen":"Mindestens eine Teilnahme erfassen";
  const save=byId('saveButton');if(save)save.hidden=pending===0;
  const summary=byId("step3ActionSummary");
  if(summary)summary.textContent=pending?pending+" Markierungen warten auf Übernahme.":hasEntries?rows.filter(e=>e.status==="Anwesend").length+" anwesend · "+rows.filter(e=>e.status==="Entschuldigt").length+" Absagen · "+count+" Personen erfasst.":!members.length?"Keine Mitglieder geladen. Bitte Cloudflare verbinden bzw. synchronisieren.":"Markiere die Personen direkt auf ihren Karten.";
  syncAttendanceStart();window.PortalAdmin?.attendanceChanged?.();
}
function backToMembers() {
  chosenMemberId = "";
  chosenMemberIds.clear();
  chosenRole = "";
  renderMembers();
  renderRoles();
  updateSelection();
  updateProbeWorkflow();
}

function updateSelection() {
  persistAttendanceDraft();
  const selected = members.find(member => member.id === chosenMemberId);
  const isStandard = sessionType === "Allgemeine Probe";
  const isSpecial = ["Sonderprobe","Fitness","Unterricht","Veranstaltung"].includes(sessionType);
  const isTraining = sessionType === "Unterricht";
  const isCommittee = sessionType === "Ausschuss Sitzung";
  const isOperation = sessionType === "Einsatz";
  const multiMode = (isStandard && (chosenRole === "Anwesend" || chosenRole === "Entschuldigt" || chosenRole === "Orga")) ||
    (isSpecial && (chosenRole === "Anwesend" || chosenRole === "Entschuldigt" || chosenRole === "Betrifft nicht")) ||
    ((isTraining || isCommittee) && (chosenRole === "Anwesend" || chosenRole === "Entschuldigt")) ||
    (sessionType === "Einsatz" && chosenRole === "Anwesend");
  const selectedMemberLabel=byId("selectedMember");
  if(selectedMemberLabel)selectedMemberLabel.textContent = multiMode
    ? (chosenMemberIds.size ? `${chosenMemberIds.size} Mitglieder ausgewählt` : "Noch keine Mitglieder gewählt")
    : (selected ? nameForTile(selected) : "Nicht gewählt");

  const selectedMultiMembers = sortMembers(members.filter(member => chosenMemberIds.has(member.id)));
  if(byId("participantOverview"))byId("participantOverview").hidden = !multiMode || chosenMemberIds.size === 0;
  if(byId("participantCount"))byId("participantCount").textContent = selectedMultiMembers.length;
  if(byId("participantList"))byId("participantList").innerHTML = selectedMultiMembers.length ? selectedMultiMembers.map(member => `<li>${escapeHtml(nameForTile(member))}</li>`).join("") : "<li>Noch keine Mitglieder ausgewählt</li>";
  for(const button of document.querySelectorAll('#members [data-commit-member]')){
    button.hidden=!pendingMemberStatuses.has(button.dataset.commitMember);
  }
  document.querySelector(".current-selection")?.classList.toggle("training-selection", isTraining);
  if(byId("saveButton"))byId("saveButton").textContent=pendingMemberStatuses.size?`${pendingMemberStatuses.size} Markierung${pendingMemberStatuses.size===1?"":"en"} übernehmen`:"Auswahl übernehmen";
  if(byId("saveButton"))byId("saveButton").disabled=pendingMemberStatuses.size===0;
  window.Usability?.attendanceState();
  syncStep3ButtonState();
  if(byId("roleSaveButton"))byId("roleSaveButton").disabled = !(sessionType === "Allgemeine Probe" && selected && chosenRole);
  updateProbeWorkflow();
}
function ensureCurrentSessionId(){
  if(sessionType==="Einsatz")return currentOperationId||"";
  if(!currentSessionId){currentSessionId=safeStorage.getItem("fw_v1_current_session_id")||"";}
  return currentSessionId;
}
function startAttendanceSession(){
  currentSessionId=`session-${today()}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  safeStorage.setItem("fw_v1_current_session_id",currentSessionId);
  return currentSessionId;
}
function todayEntries() {
  if(sessionType==="Einsatz")return entries.filter(entry=>entry.operationId===currentOperationId);
  const id=ensureCurrentSessionId();
  if(id)return entries.filter(entry=>entry.sessionId===id);
  return entries.filter(entry=>entry.date===today()&&!entry.operationId&&!entry.sessionId);
}
function renderEntries() {
  const allCurrent = todayEntries();
  const committee=sessionType==="Ausschuss Sitzung"||allCurrent[0]?.sessionType==="Ausschuss Sitzung";
  const exportMembers=(committee?members.filter(member=>member.committeeMember):members).filter(member=>member.fitnessTrainer!==true);
  const allowedNames=new Set(exportMembers.flatMap(member=>[nameForStorage(member),nameForTile(member)]));
  const current=committee?allCurrent.filter(entry=>allowedNames.has(entry.storedName)||allowedNames.has(entry.displayName)):allCurrent;
  byId("entries").innerHTML = current.map(entry => {
    const name=escapeHtml(entry.displayName||entry.storedName||""),time=escapeHtml(entry.time||"");
    const status=entry.role==="Orga"?"Organisation":entry.status==="Anwesend"&&entry.role
      ?"Anwesend · "+entry.role:entry.status||entry.role||"";
    const label=escapeHtml(status);
    return `
    <tr>
      <td class="entry-time">${time}</td>
      <td><strong>${name}</strong><small class="entry-mobile-meta">${[time,label].filter(Boolean).join(" · ")}</small></td>
      <td class="entry-status">${label}</td>
      <td><div class="entry-actions">
        <button type="button" class="outline-button" data-edit-entry="${escapeHtml(entry.id)}" aria-label="Status ändern für ${name}" title="Status ändern">✎</button>
        <button type="button" class="delete-entry" data-entry="${escapeHtml(entry.id)}" aria-label="Anmeldung von ${name} löschen" title="Löschen">✕</button>
      </div></td>
    </tr>`;
  }).join("");
  const presentCount = current.filter(entry => entry.status === "Anwesend").length;
  const excusedCount = current.filter(entry => entry.status === "Entschuldigt").length;
  const recordedNames = new Set(current.flatMap(entry => [entry.storedName, entry.displayName].filter(Boolean)));
  const audience=window.PortalAdmin?.attendanceAudience?.();
  const invited=Array.isArray(audience?.recipientIds)?new Set(audience.recipientIds.map(String)):null;
  const missingCount=audience?.pending?"–":exportMembers.filter(member=>(!invited||invited.has(String(member.id)))&&!recordedNames.has(nameForStorage(member))&&!recordedNames.has(nameForTile(member))).length+current.filter(entry=>entry.status==="Fehlt").length;
  byId("entryCount").textContent = current.length;
  byId("todayCount").textContent = presentCount;
  byId("excusedCount").textContent = excusedCount;
  byId("missingCount").textContent = missingCount;
  byId("emptyEntries").hidden = current.length > 0;
  window.AttendanceQr?.render();
}
function renderAdmin() {
  members = sortMembers(members);
  byId("adminMemberCount").textContent = members.length;
  syncStep3ButtonState();
  const targets = getRoleTargets();
  const targetBox = byId("roleTargetInputs");
  if (targetBox) targetBox.innerHTML = ROLE_GROUPS.map(group => `<fieldset class="role-target-group role-theme-${group.key}"><legend>${escapeHtml(group.title)}</legend>${group.roles.map(role => `<label><span>${escapeHtml(role)}</span><input type="number" min="0" max="99" step="1" inputmode="numeric" data-role-target="${escapeHtml(role)}" value="${targets[role]}"><small>× pro Jahr</small></label>`).join("")}</fieldset>`).join("");
  if (byId("roleTargetsStatus")) byId("roleTargetsStatus").textContent = "0 = kein Jahresziel";
  const renderMemberCard = (member, index) => {
    const memberRoles = getMemberRoles(member);
    const roleGroups = ROLE_GROUPS.map(group => `<fieldset class="admin-role-group role-theme-${group.key}"><legend>${escapeHtml(group.title)}</legend>${group.key==="leadership"?"<p>GF erlaubt die Rückmeldungsübersicht im Handyportal. Nur berechtigte Gruppenführer auswählen.</p>":""}<div class="admin-role-options">${group.roles.map(role => `<label class="role-checkbox"><input type="checkbox" data-member-role="${escapeHtml(role)}" ${memberRoles.includes(role) ? "checked" : ""}><span>${escapeHtml(role)}</span></label>`).join("")}</div></fieldset>`).join("");
    const health=MemberEvidence.assess(MemberEvidence.project({...member,breathingQualified:member.breathingQualified===true||typeof member.breathingQualified!=="boolean"&&MemberEvidence.breathingRelevant(member)})).find(group=>["Atemschutz","Feuerwehrmedizinische Eignung"].includes(group.title)),agt=member.breathingQualified===true||typeof member.breathingQualified!=="boolean"&&MemberEvidence.breathingRelevant(member);
    const machinistVehicles = Array.isArray(member.machinistVehicles) ? member.machinistVehicles : [];
    const vehicleOptions = member.ageDepartment ? "" : `<fieldset class="admin-role-group role-theme-vehicles machinist-vehicle-group"><legend>Maschinistenberechtigung</legend><p>LF10 und/oder TSF auswählen. Dadurch wird die Person automatisch als Maschinist freigeschaltet.</p><div class="admin-role-options"><label class="role-checkbox"><input type="checkbox" data-machinist-vehicle="LF" ${machinistVehicles.includes("LF") ? "checked" : ""}><span>LF</span></label><label class="role-checkbox"><input type="checkbox" data-machinist-vehicle="TSF" ${machinistVehicles.includes("TSF") ? "checked" : ""}><span>TSF</span></label></div><div class="driver-license-control"><label><span>Letzte Führerscheinkontrolle</span><input type="date" data-driver-license-checked value="${escapeHtml(member.driverLicenseCheckedOn||"")}"></label><label><span>Kontrollintervall in Monaten</span><input type="number" min="1" max="36" step="1" data-driver-license-interval value="${MemberEvidence.months(member.driverLicenseIntervalMonths)}"></label><small>${member.driverLicenseCheckedOn?`Nächste Kontrolle bis ${escapeHtml(driverLicenseDueDate(member))}`:"Bei Maschinisten jährlich dokumentieren."}</small></div></fieldset>`;
    return `<article class="admin-row member-card member-card-${index % 3}" data-member-id="${escapeHtml(member.id)}"><header class="member-card-header"><span class="member-card-number">${index + 1}</span><strong>${escapeHtml(nameForTile(member))}</strong>${member.ageDepartment ? '<span class="age-department-badge">Altersabteilung</span>' : ''}</header><div class="member-name-fields"><label><span>Nachname</span><input class="text-input" data-last-name value="${escapeHtml(member.lastName)}"></label><label><span>Vorname</span><input class="text-input" data-first-name value="${escapeHtml(member.firstName)}"></label><label class="member-joined-field"><span>Eintrittsdatum</span><input class="text-input" type="date" data-joined-on max="${escapeHtml(systemToday())}" value="${escapeHtml(MemberEvidence.date(member.joinedOn))}"></label></div><div class="member-whatsapp-settings"><strong>WhatsApp-Erinnerungen</strong><p>Handynummer und persönliche Freigabe verwaltet das Mitglied selbst im H₂O Portal unter Mehr → Konto &amp; Sicherheit.</p></div><label class="age-department-toggle"><input type="checkbox" data-age-department ${member.ageDepartment ? "checked" : ""}><span><strong>Altersabteilung</strong><small>Kennzeichnet die Person als Mitglied der Altersmannschaft; die Anwesenheit wird bei der Erfassung separat ausgewählt.</small></span></label><label class="committee-member-toggle"><input type="checkbox" data-committee-member ${member.committeeMember ? "checked" : ""}><span><strong>Mitglied des Ausschusses</strong><small>Wird bei der Terminart Ausschuss Sitzung zur Auswahl angeboten.</small></span></label><label class="committee-member-toggle"><input type="checkbox" data-fitness-trainer ${member.fitnessTrainer ? "checked" : ""}><span><strong>Gast</strong><small>Sperrt die übrigen Einstellungen in dieser Akte. Gespeicherte Angaben bleiben erhalten. Fitness-Trainerrechte werden in der Gruppe vergeben.</small></span></label><div class="member-safety-settings"><fieldset class="admin-role-group breathing-clearance-card"><legend>Untersuchungen &amp; Atemschutznachweise</legend><label class="role-checkbox"><input type="checkbox" data-breathing-qualified ${member.breathingQualified===true||typeof member.breathingQualified!=="boolean"&&MemberEvidence.breathingRelevant(member)?"checked":""}><span>Aktiv im Atemschutz (Atemschutzgeräteträger)</span></label><p>Nur aktivieren, wenn die Person weiterhin Atemschutz macht. Bei ehemaligen Atemschutzgeräteträgern ausschalten; vorhandene Untersuchungsdaten bleiben erhalten. Ohne aktiven Atemschutz zählt eine gültige G26.3 weiterhin als Ersatz für G26.2. Unterweisung AGT und FFI werden dann nicht verlangt.</p><div class="breathing-clearance-grid"><label><span>G26.2 gültig bis</span><input class="text-input" type="month" data-g262-valid-until value="${escapeHtml(MemberEvidence.monthInput(member.g262ValidUntil))}"></label><label><span>G26.3 gültig bis</span><input class="text-input" type="month" data-g263-valid-until value="${escapeHtml(MemberEvidence.monthInput(MemberEvidence.g263Date(member)))}"></label><label><span>Unterweisung AGT gültig bis</span><input class="text-input" type="month" data-agt-instruction-valid-until value="${escapeHtml(MemberEvidence.monthInput(member.agtInstructionValidUntil))}"></label><label><span>FFI gültig bis</span><input class="text-input" type="month" data-ffi-valid-until value="${escapeHtml(MemberEvidence.monthInput(member.ffiValidUntil))}"></label></div><div class="breathing-clearance-result is-${health.status==="missing"?"none":health.status}"><strong>${agt?(hasValidBreathingClearance(member,systemToday())?"Alle Atemschutznachweise gültig":"Atemschutznachweise prüfen"):(["valid","soon"].includes(health.status)?"Ohne aktiven Atemschutz · G26.2-Anforderung erfüllt":"Ohne aktiven Atemschutz · Untersuchungsnachweis fehlt oder ist abgelaufen")}</strong><small>${escapeHtml(agt?breathingClearanceSummary(member):(health.items[0].until?health.items[0].label+" gültig bis "+MemberEvidence.displayMonth(health.items[0].until):"G26.2 oder gültige G26.3 nicht hinterlegt"))}</small></div></fieldset></div>${window.MemberCareer?.render(member)||""}${member.ageDepartment ? '<div class="age-no-role-note">Für Mitglieder der Altersabteilung ist keine Funktionsauswahl erforderlich.</div>' : `<div class="member-role-editor">${roleGroups}${vehicleOptions}</div>`}${window.Drinks?.adminFields(member)||""}<div class="member-card-actions"><button type="button" class="danger-button" data-delete-member="${escapeHtml(member.id)}">Mitglied löschen</button></div></article>`;
  };
  const activeMembers = members.filter(member => !member.ageDepartment);
  const ageMembers = members.filter(member => member.ageDepartment);
  if(window.Usability?.hasMemberDraft())return;
  byId("memberAdmin").innerHTML = `<section class="admin-department admin-department-active"><div class="admin-department-heading"><h4>Einsatzabteilung</h4><span>${activeMembers.length}</span></div>${activeMembers.map((member, index) => renderMemberCard(member, index)).join("")}</section>${ageMembers.length ? `<section class="admin-department admin-department-age"><div class="admin-department-heading"><h4>Alterskameraden</h4><span>${ageMembers.length}</span></div>${ageMembers.map((member, index) => renderMemberCard(member, activeMembers.length + index)).join("")}</section>` : ""}`;
  window.Usability?.members();
}
function saveAgeDepartmentAttendance(member) {
  if (!member || member.fitnessTrainer===true || !member.ageDepartment) return false;
  const time = new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  entries.unshift({
    id: makeId(), date: today(), time,
    displayName: nameForTile(member), storedName: nameForStorage(member),
    role: "", status: "Anwesend", sessionType, sessionId:ensureCurrentSessionId()
  });
  saveEntries();
  chosenMemberId = "";
  chosenMemberIds.clear();
  chosenRole = "";
  renderMembers(); renderRoles(); renderEntries(); renderAdmin(); updateSelection(); updateProbeWorkflow();
  showToast(`${nameForTile(member)} wurde als anwesend gespeichert.`);
  return true;
}
function saveDirectGeneralAttendance(member, status = "Anwesend") {
  if (!member || member.fitnessTrainer===true || member.ageDepartment) return false;
  const time = new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  entries.unshift({ id: makeId(), date: today(), time, displayName: nameForTile(member), storedName: nameForStorage(member), role: "", status, sessionType, sessionId:ensureCurrentSessionId() });
  saveEntries(); chosenMemberId = ""; chosenMemberIds.clear(); chosenRole = "";
  renderMembers(); renderRoles(); renderEntries(); renderAdmin(); updateSelection(); updateProbeWorkflow();
  showToast(`${nameForTile(member)} wurde als ${status.toLowerCase()} gespeichert. Die Funktion wird beim Start der Probe berechnet.`);
  return true;
}
function saveQuickMemberStatus(id,status){
  const member=members.find(item=>item.id===id);if(!member||member.fitnessTrainer===true)return false;
  const already=todayEntries().some(entry=>entry.storedName===nameForStorage(member)||entry.displayName===nameForTile(member));if(already)return false;
  const allowed=sessionType==="Einsatz"?["Anwesend"]:sessionType==="Allgemeine Probe"?["Anwesend","Entschuldigt","Orga"]:["Sonderprobe","Fitness","Unterricht","Veranstaltung"].includes(sessionType)?["Anwesend","Entschuldigt","Betrifft nicht"]:["Anwesend","Entschuldigt"];
  if(!allowed.includes(status))return false;
  window.WorkflowUX?.beforeSelection();
  if(pendingMemberStatuses.get(id)===status)pendingMemberStatuses.delete(id);else pendingMemberStatuses.set(id,status);
  chosenMemberIds=new Set(pendingMemberStatuses.keys());

  // iPad-Fix: Die Teilnehmerliste nicht bei jedem Antippen komplett neu aufbauen.
  // Das verhindert, dass der gerade beruehrte Button unter dem Finger ersetzt wird
  // und dadurch sichtbar hin- und herspringt oder einen zweiten Klick ausloest.
  document.querySelectorAll(`#members [data-quick-member="${CSS.escape(String(id))}"]`).forEach(button=>{
    const selected=pendingMemberStatuses.get(id)===button.dataset.quickStatus;
    button.classList.toggle("selected",selected);
    button.setAttribute("aria-pressed",String(selected));
  });
  const count=byId("memberCount");
  if(count){
    const recordedNames=new Set(todayEntries().flatMap(entry=>[entry.storedName,entry.displayName].filter(Boolean)));
    const eligible=sessionType==="Ausschuss Sitzung"?members.filter(item=>item.committeeMember):sessionType==="Einsatz"?members.filter(item=>!item.ageDepartment):members;
    const open=eligible.filter(item=>item.fitnessTrainer!==true&&!recordedNames.has(nameForStorage(item))&&!recordedNames.has(nameForTile(item))).length;
    count.textContent=`${chosenMemberIds.size} ausgewählt · ${open} offen`;
  }
  updateSelection();updateProbeWorkflow();
  return true;
}
function attendanceEntry(member,status,time){
  const operation=sessionType==="Einsatz";
  return {
    id:makeId(),date:today(),time,displayName:nameForTile(member),storedName:nameForStorage(member),
    role:status==="Orga"?"Orga":sessionType==="Ausschuss Sitzung"&&status==="Anwesend"?"Ausschuss Sitzung":sessionType==="Unterricht"&&status==="Anwesend"?"Unterricht":"",
    status:status==="Orga"?"Anwesend":status,sessionType,
    sessionId:operation?"":ensureCurrentSessionId(),operationId:operation?currentOperationId:""
  };
}
function recordQrAttendance(requests){
  const time=new Date().toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"});
  const current=todayEntries(),checked=[],replaced=new Set(),selected=new Set();
  const people=new Map(members.map(member=>[String(member.id),member]));
  const receipts=requests.map(({member,memberId})=>{
    const person=people.get(String(memberId));
    if(!person||person.fitnessTrainer===true||(sessionType==="Einsatz"&&person.ageDepartment)||(sessionType==="Ausschuss Sitzung"&&!person.committeeMember))return {member,state:"manual"};
    const index=current.findIndex(entry=>entry.storedName===nameForStorage(person)||entry.displayName===nameForTile(person));
    const existing=current[index];
    if(pendingMemberStatuses.has(person.id)||chosenMemberIds.has(person.id))selected.add(person.id);
    if(existing?.status!=="Anwesend"){
      let entry={...attendanceEntry(person,"Anwesend",time),source:"QR-Check-in"};
      if(existing){
        entry={...existing,...entry,id:existing.id};
        replaced.add(existing.id);
        current[index]=entry;
      }else current.push(entry);
      checked.push(entry);
    }
    return {member,state:"recorded"};
  });
  if(!checked.length&&!selected.size)return receipts;
  if(checked.length){
    const previous=entries;
    entries=[...checked.reverse(),...previous.filter(entry=>!replaced.has(entry.id))];
    try{saveEntries();}catch(error){entries=previous;throw error;}
  }
  for(const id of selected){pendingMemberStatuses.delete(id);chosenMemberIds.delete(id);}
  window.WorkflowUX?.clearSelectionUndo();
  persistAttendanceDraft();renderMembers();renderEntries();updateSelection();updateProbeWorkflow();updatePrimaryAction();
  return receipts;
}
function commitPendingMemberStatuses(memberId=null){
  const marks=memberId===null?[...pendingMemberStatuses]:pendingMemberStatuses.has(memberId)?[[memberId,pendingMemberStatuses.get(memberId)]]:[];
  if(!marks.length)return false;
  const time=new Date().toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"});
  const added=[];
  for(const [id,status] of marks){
    const member=members.find(item=>item.id===id);
    if(member&&member.fitnessTrainer!==true)added.push(attendanceEntry(member,status,time));
  }
  const previous=entries,count=added.length;
  if(count){
    entries=[...added.reverse(),...entries];
    try{saveEntries();}catch(error){
      entries=previous;
      showToast("Anwesenheit konnte nicht gespeichert werden. Die Markierungen sind noch offen.","error");
      return false;
    }
  }
  for(const [id] of marks){
    pendingMemberStatuses.delete(id);chosenMemberIds.delete(id);
    if(chosenMemberId===id)chosenMemberId="";
  }
  window.WorkflowUX?.clearSelectionUndo();
  if(memberId===null){chosenMemberIds.clear();chosenMemberId="";}
  renderMembers();renderEntries();renderAdmin();updateSelection();updateProbeWorkflow();updatePrimaryAction();
  if(memberId!==null){
    if(count)showToast(`${added[0].displayName} wurde übernommen.`);
    return count>0;
  }
  const scrollToActiveDepartment=()=>{
    const target=document.querySelector("#members .member-section-active .member-section-heading") || document.querySelector("#members .member-section-active") || byId("members");
    if(!target)return;
    let headerBottom=0;
    document.querySelectorAll("body *").forEach(element=>{
      const style=getComputedStyle(element);
      if(style.position!=="fixed" && style.position!=="sticky")return;
      const rect=element.getBoundingClientRect();
      if(rect.height>0 && rect.top<=8 && rect.bottom>headerBottom && rect.bottom<innerHeight*.65) headerBottom=rect.bottom;
    });
    const top=window.scrollY+target.getBoundingClientRect().top-headerBottom-10;
    window.scrollTo({top:Math.max(0,top),left:0,behavior:"smooth"});
  };
  requestAnimationFrame(()=>requestAnimationFrame(scrollToActiveDepartment));
  setTimeout(scrollToActiveDepartment,180);
  showToast(`${count} Anmeldung${count===1?"":"en"} gespeichert.`);return true;
}
function chooseMember(id) {
  const clickedMember=members.find(member=>member.id===id);
  if(!clickedMember || clickedMember.fitnessTrainer===true || !chosenRole) return;
  const allowed=(sessionType==="Allgemeine Probe" && ["Anwesend","Entschuldigt","Orga"].includes(chosenRole)) ||
    (["Sonderprobe","Fitness","Unterricht","Veranstaltung"].includes(sessionType) && ["Anwesend","Entschuldigt","Betrifft nicht"].includes(chosenRole)) ||
    ((sessionType==="Unterricht" || sessionType==="Ausschuss Sitzung") && ["Anwesend","Entschuldigt"].includes(chosenRole)) ||
    (sessionType==="Einsatz" && chosenRole==="Anwesend");
  if(!allowed) return;
  if(chosenMemberIds.has(id)) chosenMemberIds.delete(id); else chosenMemberIds.add(id);
  chosenMemberId="";
  renderMembers(); updateSelection(); updateProbeWorkflow();
}
function chooseRole(role) {
  chosenRole=role;
  chosenMemberId="";
  chosenMemberIds.clear();
  renderMembers(); renderRoles(); updateSelection(); updateProbeWorkflow();
}
function saveAttendance() {
  if(pendingMemberStatuses.size){commitPendingMemberStatuses();return;} 
  const isStandard = sessionType === "Allgemeine Probe";
  const isSpecial = ["Sonderprobe","Fitness","Unterricht","Veranstaltung"].includes(sessionType);
  const isTraining = sessionType === "Unterricht";
  const isCommittee = sessionType === "Ausschuss Sitzung";
  const isOperation = sessionType === "Einsatz";
  const allowedStatuses = isStandard
    ? ["Anwesend", "Entschuldigt", "Orga"]
    : isSpecial
      ? ["Anwesend", "Entschuldigt", "Betrifft nicht"]
      : (isTraining || isCommittee)
        ? ["Anwesend", "Entschuldigt"]
        : isOperation ? ["Anwesend"] : [];

  // Robuster Abgleich: interne Auswahl und sichtbar markierte Karten zusammenführen.
  document.querySelectorAll('#members .choice-button.selected[data-member]').forEach(button => {
    if (button.dataset.member) chosenMemberIds.add(button.dataset.member);
  });

  const now = new Date();
  const time = now.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  const selectedMembers = members.filter(member => chosenMemberIds.has(member.id));

  if (allowedStatuses.includes(chosenRole) && selectedMembers.length) {
    selectedMembers.forEach(member => entries.unshift({
      id: makeId(),
      date: today(),
      time,
      displayName: nameForTile(member),
      storedName: nameForStorage(member),
      role: isStandard && chosenRole === "Orga"
        ? "Orga"
        : (isCommittee && chosenRole === "Anwesend" ? "Ausschuss Sitzung" : (isTraining && chosenRole === "Anwesend" ? "Unterricht" : "")),
      status: chosenRole === "Orga" ? "Anwesend" : chosenRole,
      sessionType,
      sessionId: isOperation ? "" : ensureCurrentSessionId(),
      operationId: isOperation ? currentOperationId : ""
    }));
    saveEntries();
    const count = selectedMembers.length;
    const savedRole = chosenRole;
    chosenMemberIds.clear();
    chosenMemberId = "";
    renderMembers();
    renderRoles();
    renderEntries();
    renderAdmin();
    updateSelection();
    updateProbeWorkflow();
    showToast(`${count} Personen wurden als „${savedRole}“ übernommen. Weitere Personen können markiert oder der Status kann geändert werden.`);
    const remainingMembers = members.some(member => !member.ageDepartment && !todayEntries().some(entry => entry.storedName === nameForStorage(member) || entry.displayName === nameForTile(member)));
    if (remainingMembers) requestAnimationFrame(() => {
      const statusTabs = byId("attendanceStatusToolbar");
      const fallback = byId("memberStepTitle")?.closest(".panel") || byId("members");
      const target = statusTabs || fallback;
      if (!target) return;
      const headerOffset = Math.max(96, document.querySelector(".site-header")?.getBoundingClientRect().height || 0);
      const targetTop = window.scrollY + target.getBoundingClientRect().top - headerOffset - 12;
      window.scrollTo({ top: Math.max(0, targetTop), behavior: "smooth" });
      statusTabs?.querySelector("[data-role].selected")?.focus({ preventScroll: true });
    });
    return;
  }

  const selected = members.find(member => member.id === chosenMemberId);
  if (isStandard || isSpecial || isTraining || isCommittee || isOperation) {
    return showToast(chosenRole
      ? "Bitte mindestens ein Mitglied auswählen."
      : "Bitte zuerst einen Status auswählen.", "error");
  }
  if (!selected || !chosenRole) return showToast("Bitte Mitglied und Funktion auswählen.", "error");
  const isExcused = chosenRole === "Entschuldigt";
  entries.unshift({
    id: makeId(), date: today(), time,
    displayName: nameForTile(selected), storedName: nameForStorage(selected),
    role: isExcused ? "" : chosenRole,
    status: isExcused ? "Entschuldigt" : "Anwesend",
    sessionType, sessionId:ensureCurrentSessionId()
  });
  saveEntries();
  chosenMemberId = "";
  chosenMemberIds.clear();
  chosenRole = "";
  renderMembers();
  renderRoles();
  renderEntries();
  updateSelection();
  updateProbeWorkflow();
  renderAdmin();
  showToast(`${nameForTile(selected)} wurde gespeichert. Mitglied und Funktion wurden zurückgesetzt.`);
}
function deleteEntry(id) {
  const entry=entries.find(item=>item.id===id);
  if(!entry)return showToast("Die Anmeldung wurde nicht gefunden.","error");
  const name=entry.displayName||entry.storedName||"diese Person";
  if(!confirm(`Anmeldung von ${name} wirklich aus der heutigen Liste entfernen?`))return;
  entries=entries.filter(item=>item.id!==id);
  saveEntries();
  chosenMemberId="";
  chosenMemberIds.delete(entry.memberId||"");
  renderEntries();
  renderMembers();
  renderRoles();
  renderAdmin();
  updateSelection();
  updateProbeWorkflow();
  updatePrimaryAction();
  showToast(`${name} wurde aus den heutigen Anmeldungen entfernt.`);
}

function clearToday() {
  if (!todayEntries().length) return showToast("Für diesen Termin sind keine Anmeldungen vorhanden.", "error");
  if (!confirm("Alle Anmeldungen dieses Termins zurücksetzen? Mitglieder, Einstellungen und Archiv bleiben erhalten.")) return;
  const ids=new Set(todayEntries().map(entry=>entry.id));
  window.PortalAdmin?.discard(keepCalendar);
  entries=entries.filter(entry=>!ids.has(entry.id));
  pendingMemberStatuses.clear();
  chosenMemberId = "";
  chosenMemberIds.clear();
  chosenRole = "";
  saveEntries();
  renderMembers();
  renderRoles();
  renderEntries();
  renderAdmin();
  updateSelection();
  updateProbeWorkflow();
  showToast("Anmeldungen dieses Termins zurückgesetzt.");
}

function setupUnifiedHomeWorkflow(){
  removeLegacyStatusRails();
  if(!chosenRole) chosenRole="Anwesend";
  const input=document.querySelector("#attendanceView .input-column"),roles=byId("rolesPanel"),members=document.querySelector("#attendanceView .members-panel");
  if(input&&roles&&members){
    let workspace=byId("attendanceSelectionWorkspace");
    if(!workspace){workspace=document.createElement("div");workspace.id="attendanceSelectionWorkspace";workspace.className="attendance-selection-workspace";input.insertBefore(workspace,input.firstChild);}
    input.insertBefore(members,roles);
    roles.hidden=true;roles.style.setProperty("display","none","important");roles.setAttribute("aria-hidden","true");
    members.hidden=false;members.classList.add("inline-members-panel","orga-sheet");
    roles.querySelector(".panel-heading")?.remove();
    byId("roleSelectionHint")?.remove();
  }
  byId("backToMembersButton")?.remove();byId("changeStatusButton")?.remove();
}
function removeLegacyStatusRails(){
  byId("attendanceStatusToolbar")?.remove();
  byId("floatingAttendanceStatusToolbar")?.remove();
  const panel=byId("rolesPanel");if(panel){panel.hidden=true;panel.style.setProperty("display","none","important");panel.setAttribute("aria-hidden","true");}
}
function updateProbeWorkflow(){
  const standard=sessionType==="Allgemeine Probe",special=["Sonderprobe","Fitness","Unterricht","Veranstaltung"].includes(sessionType),training=sessionType==="Unterricht",committee=sessionType==="Ausschuss Sitzung",operation=sessionType==="Einsatz";
  const hasStatus=Boolean(chosenRole);
  const membersPanel=document.querySelector(".members-panel"),rolesPanel=byId("rolesPanel");
  if(membersPanel)membersPanel.hidden=false;if(rolesPanel){rolesPanel.hidden=true;rolesPanel.style.setProperty("display","none","important");rolesPanel.setAttribute("aria-hidden","true");}
  if(byId("selectedStatusBar"))byId("selectedStatusBar").hidden=true;
  if(byId("saveButton")){byId("saveButton").hidden=false;byId("saveButton").disabled=pendingMemberStatuses.size===0;byId("saveButton").textContent=pendingMemberStatuses.size?`${pendingMemberStatuses.size} Markierung${pendingMemberStatuses.size===1?"":"en"} übernehmen`:"Auswahl übernehmen";}
  if(byId("batchSelectionHint"))byId("batchSelectionHint").hidden=true;
  if(byId("participantOverview"))byId("participantOverview").hidden=chosenMemberIds.size===0;
  if(byId("roleSaveButton"))byId("roleSaveButton").hidden=true;
  if(byId("memberStepTitle"))byId("memberStepTitle").textContent="Anwesenheit erfassen";
  if(byId("memberStepNumber"))byId("memberStepNumber").textContent="2";
  if(byId("roleStepNumber"))byId("roleStepNumber").textContent="1";
  if(byId("roleStepEyebrow"))byId("roleStepEyebrow").textContent="Status direkt auswählen";
  if(byId("roleMemberName"))byId("roleMemberName").textContent=operation?"Einsatz: nur Anwesend":standard?"Anwesend, Absage oder Orga":special?"Anwesend, Absage oder Betrifft nicht":committee?"Ausschuss Sitzung: Anwesend oder Absage":"Anwesend oder Absage";
  if(byId("roleSelectionHint"))byId("roleSelectionHint").textContent="Der ausgewählte Status bleibt aktiv. Zum Wechsel einfach einen anderen Status antippen.";
  updatePrimaryAction();
}

function renderRoles(){
  removeLegacyStatusRails();
  const statuses=sessionType==="Einsatz"?["Anwesend"]:sessionType==="Allgemeine Probe"?["Anwesend","Entschuldigt","Orga"]:["Sonderprobe","Fitness","Unterricht","Veranstaltung"].includes(sessionType)?["Anwesend","Entschuldigt","Betrifft nicht"]:["Anwesend","Entschuldigt"];
  if(!statuses.includes(chosenRole)) chosenRole="Anwesend";
  const workspace=byId("attendanceSelectionWorkspace"),sheet=document.querySelector(".orga-sheet");
  const statusClass=chosenRole==="Entschuldigt"?"status-excused":chosenRole==="Betrifft nicht"?"status-not-applicable":chosenRole==="Orga"?"status-organization":"status-present";
  [workspace,sheet].filter(Boolean).forEach(element=>{
    element.classList.remove("status-present","status-excused","status-not-applicable","status-organization");
    element.classList.add(statusClass);
  });
  removeLegacyStatusRails();
}
function syncFloatingAttendanceStatusToolbar(){ removeLegacyStatusRails(); }
function updateFloatingAttendanceStatusToolbar(){ removeLegacyStatusRails(); }
if(!window.__floatingAttendanceStatusBound){
  window.__floatingAttendanceStatusBound=true;
  window.addEventListener("scroll",updateFloatingAttendanceStatusToolbar,{passive:true});
  window.addEventListener("resize",updateFloatingAttendanceStatusToolbar,{passive:true});
  window.visualViewport?.addEventListener("scroll",updateFloatingAttendanceStatusToolbar,{passive:true});
  window.visualViewport?.addEventListener("resize",updateFloatingAttendanceStatusToolbar,{passive:true});
}

function requestReturnToHomeStage(){ setHomeFlowStage(1); return true; }
function discardCurrentAttendanceSession(keepCalendar=false){
  if(!currentSessionId&&!currentOperationId)return false;
  if(!confirm("Termin wirklich abbrechen? Alle Anmeldungen, die Fahrzeugbesetzung und ungespeicherte Berichtsangaben dieses Termins werden verworfen. Abgeschlossene Berichte bleiben erhalten."))return false;
  window.TerminPackageStatus=null;
  const ids=new Set(todayEntries().map(entry=>entry.id));
  window.PortalAdmin?.discard(keepCalendar);
  entries=entries.filter(entry=>!ids.has(entry.id));
  pendingMemberStatuses.clear();chosenMemberIds.clear();chosenMemberId="";chosenRole="";
  currentSessionId="";safeStorage.removeItem("fw_v1_current_session_id");
  clearTimeout(operationDraftSaveTimer);
  resetDocumentReportState?.();resetOperationState?.();
  operationAssignments={};operationAssignmentRoles={};currentClosingTopic='';currentProbeDate=systemToday();
  tacticsClosingPending=false;currentTacticsAssignments=new Map();currentTacticsSlots=[];tacticsDragSource=null;breathingProtectionPlanned=false;
  const breathingInput=byId('breathingProtectionPlanned');if(breathingInput)breathingInput.checked=false;
  window.WorkflowUX?.clearSelectionUndo?.();
  saveEntries();setHomeFlowStage(1);renderEntries();renderMembers();updateSelection();
  showToast("Termin abgebrochen. Du kannst einen neuen Termin beginnen.");return true;
}
function setHomeFlowStage(stage){
  if(byId("operationReportForm")?.hidden===false)persistOperationDraft(collectOperationData());
  homeFlowStage=stage;
  const attendanceView=byId("attendanceView");
  attendanceView?.classList.toggle("workflow-stage-1",stage===1);
  attendanceView?.classList.toggle("workflow-stage-2",stage===2);
  attendanceView?.classList.toggle("workflow-stage-3",stage===3);
  const sessionPanel=document.querySelector("#attendanceView .home-session-type-panel");
  const workspace=byId("attendanceSelectionWorkspace");
  const attendanceLayout=document.querySelector("#attendanceView>.attendance-layout");
  const tactics=byId("tacticsView");
  const finish=byId("homeStageFinish");
  const step3Action=byId("step3ActionArea");

  const applyVisibility=(element,visible,display)=>{
    if(!element)return;
    element.hidden=!visible;
    element.style.removeProperty("display");
    element.style.removeProperty("visibility");
    element.style.removeProperty("opacity");
    element.style.removeProperty("pointer-events");
    if(visible){element.style.display=display;element.removeAttribute("aria-hidden");}
    else{element.style.display="none";element.setAttribute("aria-hidden","true");}
  };

  applyVisibility(byId("homeStartLayout"),stage===1,"grid");
  applyVisibility(sessionPanel,stage===1,"block");
  applyVisibility(attendanceLayout,stage===2,"grid");
  applyVisibility(workspace,stage===2,"grid");
  applyVisibility(byId("rfidCsvImport"),stage===2,"block");
  applyVisibility(byId("attendanceStatusToolbar"),false,"none");
  applyVisibility(finish,stage===3&&sessionType==="Allgemeine Probe","block");
  applyVisibility(step3Action,stage===2,"block");
  const operationAssignment=byId("operationAssignmentStep");
  applyVisibility(operationAssignment,stage===3&&sessionType==="Einsatz","block");
  applyVisibility(byId("operationReportForm"),false,"block");
  applyVisibility(tactics,false,"block");
  document.querySelectorAll("#attendanceView .flow-stage-2-support").forEach(element=>applyVisibility(element,stage===2,""));
  // Der Dokumentbereich ist Bestandteil von Schritt 3. Beim Wechsel zu Home,
  // Schritt 1 oder Schritt 2 wird nur die Oberfläche geschlossen; bereits
  // geladene Seiten bleiben für die Rückkehr zu Schritt 3 im Arbeitsspeicher.
  if(stage!==3)hideDocumentReportUi?.();
  else syncDocumentReportVisibility?.(stage);

  if(stage===1){
    if(!currentSessionId&&!currentOperationId&&!todayEntries().length)currentProbeDate=window.PortalAdmin?.selectedDate()||systemToday();
    pendingSessionType="";
    if(byId("sessionTypes"))delete byId("sessionTypes").dataset.selectedSessionType;
    byId("sessionTypes")?.querySelectorAll("[data-session-type]").forEach(button=>{
      button.classList.remove("selected");button.setAttribute("aria-pressed","false");
    });
    const next=byId("continueToAttendanceButton");
    if(next){next.disabled=true;next.textContent="Weiter zu Schritt 2";}
    window.__sessionTypeTransitionRunning=false;
    window.syncHeaderProbeSummary?.();
  }

  if(stage===3&&sessionType==="Einsatz"){showOperationForm();}
  if(stage===3&&sessionType==="Allgemeine Probe"){
    tacticsClosingPending=false;probeCompletionMode="direct";
    requestAnimationFrame(()=>{finish?.scrollIntoView({behavior:"smooth",block:"start"});byId("automaticVehicleButton")?.focus({preventScroll:true});});
  }
  if(stage===2)window.PortalAdmin?.autoStageCalendarReplies?.();
  updatePrimaryAction();
  window.syncHeaderProbeSummary?.();
  syncHomeFlowProgress(stage);window.AttendanceQr?.sync();if(stage===1)window.CalendarSidebar?.refresh();else window.CalendarSidebar?.hide();window.WorkflowUX?.attendance();
}

function continueToAttendance(){
  if(window.__sessionTypeTransitionRunning)return;
  const selectedButton=byId("sessionTypes")?.querySelector("[data-session-type].selected,[data-session-type][aria-pressed='true']");
  const type=pendingSessionType||byId("sessionTypes")?.dataset.selectedSessionType||selectedButton?.dataset.sessionType||"";
  if(!type)return showToast("Bitte zuerst eine Terminart auswählen.","error");
  const running=Boolean(currentSessionId||currentOperationId);
  if(running&&type===sessionType){window.PortalAdmin?.sessionStarted();setHomeFlowStage(2);renderSessionType();renderMembers();renderEntries();updateSelection();return;}
  if(running&&type!==sessionType&&!discardCurrentAttendanceSession(true))return;
  window.__sessionTypeTransitionRunning=true;
  sessionType=type;
  // Jeder Termin erhält eine eigene ID. Andere Termine desselben Tages bleiben erhalten.
  if(sessionType!=="Einsatz"){startAttendanceSession();window.PortalAdmin?.sessionStarted();}
  resetDocumentReportState?.();
  currentClosingTopic="";
  if(sessionType==="Einsatz")startOperationSession();
  chosenMemberId="";chosenMemberIds.clear();chosenRole="Anwesend";
  tacticsClosingPending=false;currentTacticsAssignments=new Map();currentTacticsSlots=[];tacticsDragSource=null;breathingProtectionPlanned=false;

  setHomeFlowStage(2);
  // Schritt 2 beginnt immer am oberen Rand der Ansicht, unabhängig von der
  // vorherigen Scrollposition in Schritt 1.
  window.scrollTo({top:0,left:0,behavior:"instant"});
  requestAnimationFrame(()=>window.scrollTo({top:0,left:0,behavior:"instant"}));

  const renderErrors=[];
  const safeRender=(name,fn)=>{
    try{fn();}
    catch(error){renderErrors.push(name);console.error(`${name} fehlgeschlagen`,error);}
  };
  safeRender("Terminart",renderSessionType);
  safeRender("Mitglieder",renderMembers);
  safeRender("Statusreiter",renderRoles);
  safeRender("Anmeldungen",renderEntries);
  safeRender("Auswahl",updateSelection);
  safeRender("Arbeitsablauf",updateProbeWorkflow);
  const label=byId("stage2Heading")?.querySelector("small");if(label)label.textContent=sessionType;
  window.syncHeaderProbeSummary?.();

  const workspace=byId("attendanceSelectionWorkspace");
  if(workspace){
    workspace.hidden=false;
    workspace.style.removeProperty("display");
    workspace.style.display="grid";
    workspace.removeAttribute("aria-hidden");
  }
  if(renderErrors.length)showToast(`Schritt 2 geöffnet. Nicht geladen: ${renderErrors.join(", ")}.`,"error");
  window.__sessionTypeTransitionRunning=false;
}

function chooseProbeCompletion(mode){
  if(typeof guardProbeCompletion==="function"&&!guardProbeCompletion())return;
  if(!todayEntries().length)return showToast("Es muss mindestens eine Teilnahme erfasst sein.","error");
  probeCompletionMode=mode;
  if(mode==="automatic"){
    if(!todayEntries().some(entry=>entry.status==="Anwesend"))return showToast("Für die Fahrzeugbesetzung muss mindestens eine Person anwesend sein.","error");
    const finish=byId("homeStageFinish");if(finish){finish.hidden=true;finish.style.display="none";}
    openTactics(true);
  }else{tacticsClosingPending=false;openProbeTopicDialog();}
}

function syncHomeFlowProgress(stage=homeFlowStage){
 const progress=byId("homeFlowProgress");if(!progress)return;
 const operation=sessionType==="Einsatz",current=operation&&byId("operationReportForm")&&!byId("operationReportForm").hidden?4:stage;
 const steps=operation?[[1,"Termin"],[2,"Personen"],[3,"Fahrzeuge"],[4,"Einsatzbericht"]]:[[1,"Termin"],[2,"Personen"],[3,"Abschluss"]];
 progress.innerHTML=steps.map(([number,label],index)=>`${index?"<i></i>":""}<button type="button" data-flow-indicator="${number}"><b>${number}</b><span>${label}</span></button>`).join("");
 progress.dataset.currentStage=String(current);
 progress.hidden=stage===1;
 progress.querySelectorAll("[data-flow-indicator]").forEach(item=>{const number=Number(item.dataset.flowIndicator),isCurrent=number===current,canReturnToReport=operation&&number===4&&Boolean(byId("operationReportForm"))&&Boolean(operationNames?.().length);item.classList.toggle("current",isCurrent);item.classList.toggle("completed",number<current);item.classList.toggle("upcoming",number>current);if(isCurrent)item.setAttribute("aria-current","step");else item.removeAttribute("aria-current");const canResumePeople=number===2&&Boolean(currentSessionId||currentOperationId);item.disabled=number>current&&!canReturnToReport&&!canResumePeople;});
}

function ensureStagedHomeFlow(){
  const attendance=byId("attendanceView"),workspace=byId("attendanceSelectionWorkspace"),sessionPanel=attendance?.querySelector(".home-session-type-panel");
  if(!attendance||!workspace||!sessionPanel)return;
  sessionPanel.classList.add("home-flow-card","home-flow-stage-1");
  // Abstand unter der gruenen Kartenlinie direkt setzen. setProperty mit important
  // verhindert, dass spaetere Wartungs-CSS-Regeln die Position wieder hochziehen.
  sessionPanel.style.setProperty("padding-top","24px","important");
  const sessionHeading=sessionPanel.querySelector(":scope > .panel-heading");
  if(sessionHeading){
    sessionHeading.style.setProperty("position","static","important");
    sessionHeading.style.setProperty("inset","auto","important");
    sessionHeading.style.setProperty("top","auto","important");
    sessionHeading.style.setProperty("margin","0 0 14px","important");
    sessionHeading.style.setProperty("transform","none","important");
  }
  if(!byId("homeFlowProgress")){
    const progress=document.createElement("nav");progress.id="homeFlowProgress";progress.className="home-flow-progress";progress.setAttribute("aria-label","Terminablauf");attendance.insertBefore(progress,byId("homeStartLayout")||sessionPanel);
    progress.addEventListener("click",event=>{const button=event.target.closest("[data-flow-indicator]");if(!button||button.disabled)return;const number=Number(button.dataset.flowIndicator);if(number===1){setHomeFlowStage(1);requestAnimationFrame(()=>sessionPanel.scrollIntoView({behavior:"smooth",block:"start"}));}else if(number===2){setHomeFlowStage(2);requestAnimationFrame(()=>(byId("homeFlowProgress")||workspace)?.scrollIntoView({behavior:"smooth",block:"start"}));}else if(number===3){setHomeFlowStage(3);}else if(number===4&&sessionType==="Einsatz"){if(!operationNames?.().length)return;setHomeFlowStage(3);openOperationReportForm?.();syncHomeFlowProgress(4);}});
  }
  syncHomeFlowProgress(homeFlowStage);

  sessionPanel.querySelector(".panel-heading")?.remove();
  if(!byId('attendanceStartCard')){
    const card=document.createElement('section');card.id='attendanceStartCard';card.className='attendance-start-card';card.innerHTML='<p id="attendanceStartEyebrow" class="eyebrow"></p><h2 id="attendanceStartTitle"></h2><p id="attendanceStartTopic" hidden></p><p id="attendanceStartMeta"></p><p id="attendanceStartSummary" role="status"></p><p id="attendanceStartCalendarStatus" class="help-text" role="status" hidden></p><div id="attendanceStartActions" class="attendance-start-actions"></div><div id="attendanceStartSecondary"></div>';
    sessionPanel.prepend(card);
    const manual=document.createElement('details');manual.id='attendanceSpontaneous';manual.className='home-spontaneous-tile';manual.innerHTML='<summary><span class="home-spontaneous-icon" aria-hidden="true"><svg viewBox="0 0 48 48" focusable="false" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="10" width="34" height="31" rx="5"/><path d="M15 6v8m18-8v8M7 20h34M24 26v10m-5-5h10"/></svg></span><strong>Spontaner Termin</strong><span class="home-spontaneous-description">Probe, Unterricht oder Sitzung</span><span class="home-spontaneous-action"><span class="home-spontaneous-closed">Termin wählen</span><span class="home-spontaneous-open">Zuklappen</span><span aria-hidden="true">⌄</span></span></summary><div class="home-spontaneous-body"><p>Terminart wählen und die Anwesenheit erfassen. Das Datum lässt sich anschließend anpassen.</p></div>';
    attendance.querySelector('.home-start-side').append(manual);
    manual.querySelector('.home-spontaneous-body').append(byId('sessionTypes'),byId('sessionHint'));
    const spontaneousStart=document.createElement('button');spontaneousStart.id='spontaneousStartButton';spontaneousStart.type='button';spontaneousStart.className='primary-button';spontaneousStart.textContent='Spontanen Termin starten';spontaneousStart.disabled=true;spontaneousStart.addEventListener('click',beginAttendanceFromContext);manual.querySelector('.home-spontaneous-body').append(spontaneousStart);
    // Öffnen und Schließen sind reine Anzeigeaktionen. Erst chooseSessionType löst einen spontanen Termin aus.
  }
  const hint=byId("sessionHint");if(hint)hint.textContent="Terminart wählen und die Anwesenheit erfassen.";
  if(!byId("continueToAttendanceButton")){
    const actions=document.createElement("div");actions.className="session-continue-actions";
    actions.innerHTML=`<button id="continueToAttendanceButton" class="primary-button" type="button" disabled>Weiter zu Schritt 2</button>`;
    byId("attendanceStartActions").appendChild(actions);
    byId("continueToAttendanceButton").addEventListener("click",beginAttendanceFromContext);
  }
  sessionPanel.querySelector(".step")?.remove();
  workspace.classList.add("home-flow-card","home-flow-stage-2");
  if(!byId("stage2Heading")){const h=document.createElement("div");h.id="stage2Heading";h.className="attendance-term-options";(byId("attendanceOptionsBody")||workspace).prepend(h);}
  const stage2Heading=byId("stage2Heading");
  if(stage2Heading&&!byId("probeDateInput")){const dateWrap=document.createElement("label");dateWrap.className="probe-date-control";dateWrap.innerHTML=`<span>Termindatum</span><input id="probeDateInput" type="date" value="${escapeHtml(today())}">`;stage2Heading.appendChild(dateWrap);byId("probeDateInput").addEventListener("change",event=>{const linkedDate=window.PortalAdmin?.selectedDate();if(linkedDate&&event.target.value!==linkedDate){event.target.value=linkedDate;showToast("Das Datum kommt aus dem verknüpften Kalendertermin.","error");return;}const nextDate=event.target.value;if(!/^\d{4}-\d{2}-\d{2}$/.test(nextDate||"")||Number.isNaN(Date.parse(nextDate))){event.target.value=today();return;}const currentRows=todayEntries();currentProbeDate=nextDate;window.AttendanceQr?.sync();if(sessionType!=="Einsatz"){currentRows.forEach(entry=>entry.date=nextDate);if(currentRows.length)saveEntries();}persistAttendanceDraft();renderEntries();renderMembers();updatePrimaryAction();updateProbeWorkflow();});}

  const step3ActionButton=byId("exportResetButton");
  if(step3ActionButton){
    let step3Action=byId("step3ActionArea");
    if(!step3Action){
      step3Action=document.createElement("section");
      step3Action.id="step3ActionArea";
      step3Action.className="step-3-action-area";
      step3Action.innerHTML=`<div class="step3-action-copy"><strong>Nächster Schritt</strong><span id="step3ActionSummary">Noch keine Teilnahme gespeichert.</span><small>Die Einträge können über Schritt 2 später erneut bearbeitet werden.</small></div>`;
    }
    step3ActionButton.textContent="Weiter zu Schritt 3";
    step3ActionButton.classList.add("step-3-action-button");
    step3Action.appendChild(step3ActionButton);
    const actionColumn=document.querySelector("#attendanceView .action-column");
    const entriesPanel=byId("entries")?.closest("article,section,.panel");
    if(actionColumn){
      actionColumn.appendChild(step3Action);
      step3Action.classList.add("step-3-action-side");
    }else workspace.appendChild(step3Action);
    step3Action.hidden=homeFlowStage!==2;
    step3Action.setAttribute("aria-hidden",String(homeFlowStage!==2));
  }
  const entriesPanel=byId("entries")?.closest("article,section,.panel");
  if(entriesPanel)entriesPanel.classList.add("flow-stage-2-support","today-entries-panel");
  const controls=byId("saveButton")?.closest(".batch-selection-controls");
  const actionColumn=document.querySelector("#attendanceSelectionWorkspace > .action-column");
  if(controls&&actionColumn){
    let dock=byId("desktopSaveButtonDock");
    if(!dock){dock=document.createElement("div");dock.id="desktopSaveButtonDock";dock.className="desktop-save-button-dock flow-stage-2-support";}
    actionColumn.insertBefore(dock,byId("step3ActionArea")||actionColumn.firstChild);dock.appendChild(controls);
  }
  if(!byId("homeStageFinish")){
    const finish=document.createElement("section");finish.id="homeStageFinish";finish.className="panel home-stage-finish";finish.hidden=true;
    finish.innerHTML=`<div class="flow-stage-heading"><span>3</span><div><strong>Probe abschließen</strong></div></div><div class="probe-completion-choices"><button class="outline-button" id="automaticVehicleButton" type="button"><strong>Fahrzeugbesetzung automatisch</strong><span>Besetzung vorschlagen und prüfen</span></button><button class="primary-button" id="homeStageFinishButton" type="button"><strong>Direkt abschließen</strong><span>Thema eintragen und Terminpaket erstellen</span></button></div>`;
    attendance.appendChild(finish);
    byId("automaticVehicleButton").addEventListener("click",()=>chooseProbeCompletion("automatic"));
    byId("homeStageFinishButton").addEventListener("click",()=>chooseProbeCompletion("direct"));
  }
  const step3Button=byId("exportResetButton");
  if(step3Button&&!step3Button.dataset.step3Bound){
    step3Button.dataset.step3Bound="true";
    step3Button.addEventListener("click",event=>{
      if(homeFlowStage!==2)return;
      event.preventDefault();event.stopImmediatePropagation();
      if(pendingMemberStatuses.size)return showToast("Bitte zuerst die Auswahl übernehmen.","error");
      if(!todayEntries().length)return showToast("Bitte mindestens eine Teilnahme erfassen.","error");
      if(sessionType==="Einsatz"){
        setHomeFlowStage(3);
        return;
      }
      requestCloseProbe();
    },true);
  }
  setHomeFlowStage(1);
}

/* Version 2.0: optionaler RFID-CSV-Import */
let pendingRfidImport=[];
function normalizeRfidValue(value){return String(value||"").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]/g,"");}
function parseRfidCsv(text){
  const lines=String(text||"").replace(/^\uFEFF/,"").split(/\r?\n/).filter(line=>line.trim());
  if(lines.length<2)throw new Error("Die CSV enthält keine Datensätze.");
  const delimiter=(lines[0].match(/;/g)||[]).length>=(lines[0].match(/,/g)||[]).length?";":",";
  const split=line=>{const out=[];let cell="",quoted=false;for(let i=0;i<line.length;i++){const ch=line[i];if(ch==='"'){if(quoted&&line[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}else if(ch===delimiter&&!quoted){out.push(cell.trim());cell="";}else cell+=ch;}out.push(cell.trim());return out;};
  const headers=split(lines[0]).map(normalizeRfidValue);
  const find=(names)=>headers.findIndex(h=>names.includes(h));
  const indexes={rfid:find(["rfid","rfidid","chip","chipid","kartenid","kartennummer","tag","uid","transponder"]),name:find(["name","vollstandigername","mitglied","person"]),first:find(["vorname","firstname","givenname"]),last:find(["nachname","lastname","surname","familienname"]),time:find(["uhrzeit","zeit","time","anmeldezeit","timestamp"])};
  if(indexes.rfid<0&&indexes.name<0&&(indexes.first<0||indexes.last<0))throw new Error("Keine RFID- oder Namensspalte erkannt.");
  return lines.slice(1).map((line,row)=>{const cells=split(line);return{row:row+2,rfid:indexes.rfid>=0?cells[indexes.rfid]:"",name:indexes.name>=0?cells[indexes.name]:[indexes.first>=0?cells[indexes.first]:"",indexes.last>=0?cells[indexes.last]:""].filter(Boolean).join(" "),time:indexes.time>=0?cells[indexes.time]:""};}).filter(item=>item.rfid||item.name);
}
function matchRfidMember(item){
  const tag=normalizeRfidValue(item.rfid),name=normalizeRfidValue(item.name);
  if(tag){const byTag=members.filter(m=>normalizeRfidValue(m.rfid||m.rfidId||m.cardId)===tag);if(byTag.length===1)return byTag[0];}
  if(name){const byName=members.filter(m=>[nameForTile(m),nameForStorage(m),`${m.firstName||""} ${m.lastName||""}`,`${m.lastName||""} ${m.firstName||""}`].some(v=>normalizeRfidValue(v)===name));if(byName.length===1)return byName[0];}
  return null;
}
function ensureRfidCsvImport(){
  if(byId("rfidCsvImport")||!byId("attendanceView"))return;
  const panel=document.createElement("article");panel.id="rfidCsvImport";panel.className="rfid-import-card";
  panel.hidden=homeFlowStage!==2;
  panel.setAttribute("aria-hidden",homeFlowStage===2?"false":"true");
  panel.innerHTML=`<div class="rfid-import-copy"><strong>RFID-CSV importieren</strong><small>Optional: externe Anmeldungen übernehmen</small></div><div class="rfid-import-actions"><input id="rfidCsvFile" type="file" accept=".csv,text/csv" hidden><button id="rfidCsvChoose" class="outline-button" type="button">CSV auswählen</button></div><div id="rfidCsvPreview" class="rfid-import-preview" hidden></div>`;
  const workspace=byId("attendanceSelectionWorkspace")||byId("attendanceView").querySelector(".view-content")||byId("attendanceView");
  workspace.insertAdjacentElement("afterend",panel);
  byId("rfidCsvChoose").addEventListener("click",()=>byId("rfidCsvFile").click());
  byId("rfidCsvFile").addEventListener("change",async event=>{const file=event.target.files?.[0];if(!file)return;try{const rows=parseRfidCsv(await file.text()),recorded=new Set(todayEntries().flatMap(e=>[normalizeRfidValue(e.storedName),normalizeRfidValue(e.displayName)])),seen=new Set();pendingRfidImport=rows.map(row=>{const member=matchRfidMember(row);const key=member?normalizeRfidValue(nameForStorage(member)):"";let state="unknown";if(member){state=recorded.has(key)||seen.has(key)?"duplicate":"ready";seen.add(key);}return{...row,member,state};});const ready=pendingRfidImport.filter(x=>x.state==="ready"),unknown=pendingRfidImport.filter(x=>x.state==="unknown"),duplicate=pendingRfidImport.filter(x=>x.state==="duplicate");const preview=byId("rfidCsvPreview");preview.hidden=false;preview.innerHTML=`<strong>Vorschau</strong><p>${ready.length} bereit · ${unknown.length} unbekannt · ${duplicate.length} bereits erfasst/doppelt</p>${unknown.length?`<details><summary>Unbekannte Datensätze anzeigen</summary><ul>${unknown.map(x=>`<li>Zeile ${x.row}: ${escapeHtml(x.name||x.rfid||"Ohne Kennung")}</li>`).join("")}</ul></details>`:""}<div class="rfid-import-actions"><button id="rfidCsvApply" class="primary-button" type="button" ${ready.length?"":"disabled"}>${ready.length} Anwesenheiten übernehmen</button><button id="rfidCsvCancel" class="outline-button" type="button">Abbrechen</button></div>`;byId("rfidCsvCancel").onclick=()=>{preview.hidden=true;preview.innerHTML="";pendingRfidImport=[];event.target.value="";};byId("rfidCsvApply").onclick=()=>applyRfidCsvImport();}catch(error){showToast(error.message||"Die RFID-CSV konnte nicht gelesen werden.","error");}finally{event.target.value="";}});
}
function applyRfidCsvImport(){
  const ready=pendingRfidImport.filter(x=>x.state==="ready"&&x.member);if(!ready.length)return;
  ready.forEach(item=>entries.unshift({id:makeId(),date:today(),time:/^\d{1,2}:\d{2}/.test(item.time)?item.time.slice(0,5):new Date().toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"}),displayName:nameForTile(item.member),storedName:nameForStorage(item.member),role:"",status:"Anwesend",sessionType,sessionId:ensureCurrentSessionId(),source:"RFID-CSV"}));
  saveEntries();renderEntries();renderMembers();updateSelection();updateProbeWorkflow();
  const preview=byId("rfidCsvPreview");if(preview){preview.hidden=true;preview.innerHTML="";}pendingRfidImport=[];showToast(`${ready.length} RFID-Anwesenheit${ready.length===1?"":"en"} übernommen.`);
}

if(!window.__memberLastNameResizeBound){window.__memberLastNameResizeBound=true;window.addEventListener("resize",()=>requestAnimationFrame(fitMemberLastNames),{passive:true});}
