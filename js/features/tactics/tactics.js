let tacticsClosingPending = false;
let currentTacticsAssignments = new Map();
let currentTacticsSlots = [];
let tacticsDragSource = null;
const GROUP_ROLES = TacticsEngine.GROUP_ROLES;
const STAFF_ROLES = TacticsEngine.STAFF_ROLES;
function tacticsPresentMembers() {
  const names = new Set(todayEntries().filter(entry => entry.status === "Anwesend" && entry.role !== "Orga").flatMap(entry => [entry.storedName, entry.displayName].filter(Boolean)));
  return members.filter(member => !member.ageDepartment && (names.has(nameForStorage(member)) || names.has(nameForTile(member))));
}
function tacticsYearRoleCounts(year=String(today()).slice(0,4)) {
  const counts=new Map();
  statisticsArchiveData().filter(data => String(data.rows[0]?.date || data.item.createdAt || "").startsWith(year)).flatMap(data => data.rows).filter(row => row.status === "Anwesend").forEach(row => {
    statisticsRolesFromValue(row.role).forEach(role=>{const key=`${row.name}|||${role}`;counts.set(key,(counts.get(key)||0)+1);});
  });
  return counts;
}
function canDriveVehicle(member, vehicle) {
  return TacticsEngine.canDriveVehicle(member, vehicle);
}
function roleProgress(member, role, counts, targets) {
  const target=targets[role]||0, actual=counts.get(`${nameForStorage(member)}|||${role}`)||0;
  return {target,actual,remaining:Math.max(0,target-actual)};
}
function assignableRolesForTactics(member){
  const roles=getMemberRoles(member);
  // Ohne geplanten Atemschutzeinsatz sind AT und WT normale taktische
  // Funktionen. Deshalb dürfen alle anwesenden Einsatzkräfte dort eingesetzt
  // werden, auch ohne aktive Atemschutzfreigabe.
  return TacticsEngine.crewRoles(roles,breathingProtectionPlanned);
}
function personRoleOptions(member, counts, targets) {
  return assignableRolesForTactics(member).map(role => {
    const progress=roleProgress(member,role,counts,targets);
    const vehicleFit=role!=="Maschinist" || canDriveVehicle(member,"LF10") || canDriveVehicle(member,"TSF");
    return {role,...progress,vehicleFit,score:TacticsEngine.roleScore(progress.remaining,progress.actual,progress.target)};
  }).filter(option => option.vehicleFit).sort((a,b)=>b.score-a.score || a.role.localeCompare(b.role,"de"));
}
function preferredRoleForPerson(member, counts, targets) { return personRoleOptions(member,counts,targets)[0] || null; }
function buildPersonRecommendations(present, counts, targets) {
  return present.map(member => ({member,name:nameForTile(member),breathingActive:member.breathingQualified===true||typeof member.breathingQualified!=="boolean"&&MemberEvidence.breathingRelevant(member),preferred:preferredRoleForPerson(member,counts,targets), options:personRoleOptions(member,counts,targets)})).sort((a,b) => (b.preferred?.remaining||0)-(a.preferred?.remaining||0) || nameForTile(a.member).localeCompare(nameForTile(b.member),"de"));
}
function breathingRoleAllowed(member,role){return !BREATHING_ROLES.has(role)||!breathingProtectionPlanned||hasValidBreathingClearance(member,today());}
function assignmentPriority(roles) {
  const ordered = ["GF", "Maschinist", "ATF", "ATM", "WTF", "WTM", "STF", "STM", "Melder"];
  return ordered.filter(role => roles.includes(role));
}
function matchTacticsVehicles(people, lfRoles, tsfRoles) {
  const slots=[
    ...assignmentPriority(lfRoles).map(role=>({vehicle:"LF10",role})),
    ...assignmentPriority(tsfRoles).map(role=>({vehicle:"TSF",role}))
  ];
  const crew=TacticsEngine.assignCrew(slots,people,
    (person,slot)=>person.options.some(option=>option.role===slot.role)&&memberMayFillSlot(person.member,slot.vehicle,slot.role),
    (a,b,slot)=>TacticsEngine.compareCrewCandidates(a,b,slot.role,slot.vehicle,true),
    slot=>!TacticsEngine.STANDARD_CREW_ROLES.includes(slot.role));
  return slots.map((slot,index)=>({...slot,member:crew[index]?.member||null}));
}
function matchTacticsTsfUnit(people,lfRoles=[],accept=()=>true) {
  const alternateRoles=STAFF_ROLES.filter(role=>role!=="ATF"&&role!=="ATM");
  for(const roles of [STAFF_ROLES,alternateRoles]) {
    const slots=matchTacticsVehicles(people,lfRoles,roles);
    const tsf=slots.filter(slot=>slot.vehicle==="TSF");
    if(accept(slots)&&hasTacticalUnit(tsf))return slots;
  }
  return [];
}
function planTacticsVehicles(people) {
  const minTsf=TacticsEngine.MINIMUM_UNIT_ROLES.length;
  if(people.length<minTsf)return {slots:[],recommendation:"Keine kleinste Einheit 1/3 möglich. Besetzung und offene Positionen prüfen."};

  const group=matchTacticsVehicles(people,GROUP_ROLES,[]);
  if(group.some(slot=>!slot.member))return {slots:group,recommendation:"LF10 teilweise besetzt. Einheitsstärke und offene Positionen prüfen."};

  const breathingById=new Map(people.map(person=>[person.member.id,person.breathingActive]));
  const activeBreathing=slots=>slots.filter(slot=>TacticsEngine.STANDARD_CREW_ROLES.includes(slot.role)&&breathingById.get(slot.member?.id)).length;
  const preservesLF=slots=>{
    const primary=slots.filter(slot=>slot.vehicle==="LF10");
    return primary.every(slot=>slot.member)&&(slots.length===GROUP_ROLES.length+STAFF_ROLES.length&&slots.every(slot=>slot.member)||activeBreathing(primary)>=activeBreathing(group));
  };
  let slots=group;
  if(people.length>=GROUP_ROLES.length+minTsf) {
    const combined=matchTacticsTsfUnit(people,GROUP_ROLES,preservesLF);
    if(combined.length)slots=combined;
    else{
      const used=new Set(group.map(slot=>slot.member.id));
      const extra=matchTacticsTsfUnit(people.filter(person=>!used.has(person.member.id)));
      slots=[...group,...extra];
    }
  }
  const tsfCount=slots.filter(slot=>slot.vehicle==="TSF"&&slot.member).length;
  const tsfStatus=tsfCount===STAFF_ROLES.length?"TSF als Staffel 1/5 vollständig besetzt.":
    tsfCount?"TSF mindestens in Stärke 1/3 besetzt. Weitere Positionen sind offen.":"TSF wartet auf eine taktische Einheit 1/3.";
  return {slots,recommendation:`LF10 als Gruppe 1/8 vollständig besetzt. ${tsfStatus}`};
}
function protectCriticalVehicleSlots(slots) {
  const criticalOrder = [
    { vehicle:"LF10", role:"GF" }, { vehicle:"LF10", role:"Maschinist" },
    { vehicle:"TSF", role:"GF" }, { vehicle:"TSF", role:"Maschinist" }
  ];
  criticalOrder.forEach(targetKey => {
    const target=slots.find(slot=>slot.vehicle===targetKey.vehicle && slot.role===targetKey.role);
    if(!target || target.member) return;
    const candidates=slots.filter(source => source.vehicle===targetKey.vehicle && source.member && source.role!=="Maschinist" && source.role!=="GF" && memberMayFillSlot(source.member,targetKey.vehicle,targetKey.role));
    candidates.sort((a,b) => {
      if(targetKey.role==="Maschinist" && targetKey.vehicle==="TSF") {
        const av=(a.member.machinistVehicles||[]), bv=(b.member.machinistVehicles||[]);
        const aOnly=av.includes("TSF")&&!av.includes("LF")?0:1, bOnly=bv.includes("TSF")&&!bv.includes("LF")?0:1;
        if(aOnly!==bOnly) return aOnly-bOnly;
      }
      const sacrificePriority={STM:0,STF:0,Melder:1,WTM:2,WTF:2,ATM:3,ATF:3};
      return (sacrificePriority[a.role]??99)-(sacrificePriority[b.role]??99);
    });
    const source=candidates[0];
    if(source){ target.member=source.member; source.member=null; }
  });
  return slots;
}
function assignmentReason(member, role) {
  if (!member) return "Position noch offen";
  const progress = roleProgress(member, role, tacticsYearRoleCounts(), getRoleTargets());
  if (progress.remaining > 0) return `Jahresziel: Funktion noch ${progress.remaining}-mal offen`;
  if (progress.actual === 0) return "Funktion bisher noch nicht ausgeübt";
  return `Ausgleich: Funktion bisher ${progress.actual}-mal übernommen`;
}
function crewHtml(crew, vehicle) { return crew.map(item => `<div class="crew-position ${item.member?"crew-filled crew-draggable":"crew-open"}" data-drop-vehicle="${vehicle}" data-drop-role="${item.role}" ${item.member?`draggable="true" data-drag-member="${escapeHtml(item.member.id)}"`:""}><span>${escapeHtml(item.role)}</span><strong>${item.member?escapeHtml(nameForTile(item.member)):"nicht besetzt"}</strong><small>${escapeHtml(assignmentReason(item.member,item.role))}</small></div>`).join(""); }
function tacticsRolesForMember(member){
  const slot=currentTacticsSlots.find(slot=>slot.member?.id===member.id);
  return slot?`${slot.vehicle} ${slot.role}`:"Reserve";
}
function rebuildTacticsAssignmentsFromSlots() {
  currentTacticsAssignments=new Map(tacticsPresentMembers().map(member=>{
    const slot=currentTacticsSlots.find(slot=>slot.member?.id===member.id);
    return [nameForStorage(member),{vehicle:slot?.vehicle||"",role:slot?.role||"",roleLabel:tacticsRolesForMember(member)}];
  }));
}
function memberMayFillSlot(member, vehicle, role) {
  if(!member||!vehicle||!role)return false;
  if(role==="Maschinist")return canDriveVehicle(member,vehicle);
  if(!assignableRolesForTactics(member).includes(role))return false;
  // Nur bei aktiviertem Kästchen wird für AT/WT eine gültige
  // Atemschutzfreigabe verlangt.
  return breathingRoleAllowed(member,role);
}
function deniedTacticsSlotMessage(member, vehicle, role) {
  return "Diese Position konnte nicht übernommen werden.";
}
function hasTacticalUnit(slots) {
  const filled=new Set(slots.filter(slot=>slot.member).map(slot=>slot.role));
  const hasLeader=filled.has("GF");
  const hasDriver=filled.has("Maschinist");
  const hasAttackTeam=filled.has("ATF") && filled.has("ATM");
  const hasWaterTeam=filled.has("WTF") && filled.has("WTM");
  const hasHoseTeam=filled.has("STF") && filled.has("STM");
  return hasLeader && hasDriver && (hasAttackTeam || hasWaterTeam || hasHoseTeam);
}
function updateVehicleCardStatus(crewId, slots) {
  const card=byId(crewId).closest(".tactics-vehicle");
  const full=slots.length>0 && slots.every(slot=>slot.member);
  card?.classList.toggle("vehicle-fully-staffed", full);
  card?.classList.toggle("tactical-unit-ready", !full && hasTacticalUnit(slots));
}
function updateTacticalUnitCards(group, staff) {
  updateVehicleCardStatus("groupCrew", group);
  updateVehicleCardStatus("staffCrew", staff);
}
function unitStrengthLabel(slots) {
  const filled = slots.filter(slot => slot.member).length;
  const hasLeader = slots.some(slot => slot.role === "GF" && slot.member);
  if (!hasLeader || filled < 4) return "keine Einheit";
  return `1/${filled - 1}`;
}
function unitStrengthDetail(slots, fullValue) {
  const filled=slots.filter(slot=>slot.member).length, hasLeader=slots.some(slot=>slot.role==="GF"&&slot.member);
  if(!hasLeader) return "Gruppenführer fehlt";
  if(filled<4) return `Noch ${4-filled} Kraft/Kräfte bis zur kleinsten Einheit 1/3`;
  const label=`1/${filled-1}`;
  if(label===fullValue) return `${fullValue} · ${fullValue==="1/5"?"Staffel":"Gruppe"} vollständig`;
  const missing=slots.filter(slot=>!slot.member).map(slot=>slot.role);
  return `${label} · offen: ${missing.join(", ")}`;
}
function currentTacticsRecommendationText() {
  return TacticsEngine.recommendationText(sessionType,currentTacticsSlots);
}
function updateTacticsRecommendationAfterManualChange() {
  const box=byId("tacticsRecommendation");
  if(box) box.innerHTML=`<strong>Empfehlung</strong><p>${escapeHtml(currentTacticsRecommendationText())}</p>`;
}

function ensureTacticsSideLayout(){
  const vehicles=document.querySelector("#tacticsView .tactics-vehicles");
  const reserve=document.querySelector("#tacticsView .tactics-reserve");
  if(!vehicles||!reserve)return;
  if(reserve.parentElement!==vehicles)vehicles.appendChild(reserve);
  vehicles.classList.add("tactics-three-column-layout");
  reserve.classList.add("tactics-reserve-side");
}

function refreshTacticsManualView() {
  ensureTacticsSideLayout();
  const group=currentTacticsSlots.filter(slot=>slot.vehicle==="LF10"), staff=currentTacticsSlots.filter(slot=>slot.vehicle==="TSF");
  byId("groupCrew").innerHTML=crewHtml(group,"LF10"); byId("staffCrew").innerHTML=crewHtml(staff,"TSF");
  byId("groupFillBadge").textContent=unitStrengthLabel(group); byId("staffFillBadge").textContent=unitStrengthLabel(staff); byId("groupStrengthDetail").textContent=unitStrengthDetail(group,"1/8"); byId("staffStrengthDetail").textContent=unitStrengthDetail(staff,"1/5");
  updateTacticalUnitCards(group, staff);
  const assignedIds=new Set(currentTacticsSlots.filter(x=>x.member).map(x=>x.member.id));
  const reserve=tacticsPresentMembers().filter(member=>!assignedIds.has(member.id));
  const organizers=todayEntries().filter(entry=>entry.status==="Anwesend"&&entry.role==="Orga");
  const organizerNames=[...new Set(organizers.map(entry=>entry.displayName||entry.storedName||entry.name).filter(Boolean))];
  const reserveMarkup=reserve.map(member=>`<span draggable="true" data-drag-member="${escapeHtml(member.id)}">${escapeHtml(nameForTile(member))} · Reserve</span>`).join("");
  const organizerMarkup=organizerNames.map(name=>`<span class="tactics-organizer-entry">${escapeHtml(name)} · Orga</span>`).join("");
  byId("reserveCrew").innerHTML=reserveMarkup+organizerMarkup;byId("reserveCount").textContent=reserve.length+organizerNames.length;byId("reserveEmpty").hidden=reserve.length+organizerNames.length>0;
  rebuildTacticsAssignmentsFromSlots();
}
function findTacticsMember(id){return members.find(member=>member.id===id)||null;}
function manualMoveTacticsMember(memberId,targetVehicle,targetRole){
  const member=findTacticsMember(memberId); if(!member)return;
  if(BREATHING_ROLES.has(targetRole)&&breathingProtectionPlanned&&!hasValidBreathingClearance(member,today())){const state=breathingClearanceState(member,today()),label=state==="expired"?`am ${member.breathingClearanceUntil} abgelaufen`:"nicht gültig hinterlegt";if(!confirm(`Warnung: Die Atemschutzfreigabe von ${nameForTile(member)} ist ${label}. Trotzdem manuell auf ${targetRole} setzen?`))return;}
  if(targetVehicle!=="RESERVE"&&!memberMayFillSlot(member,targetVehicle,targetRole))return showToast(deniedTacticsSlotMessage(member,targetVehicle,targetRole),"error");
  const source=currentTacticsSlots.find(slot=>slot.member?.id===memberId)||null;
  if(targetVehicle==="RESERVE"){if(source)source.member=null;refreshTacticsManualView();updateTacticsRecommendationAfterManualChange();return;}
  const target=currentTacticsSlots.find(slot=>slot.vehicle===targetVehicle&&slot.role===targetRole); if(!target)return;
  const displaced=target.member;
  if(source&&displaced&&!memberMayFillSlot(displaced,source.vehicle,source.role))return showToast(deniedTacticsSlotMessage(displaced,source.vehicle,source.role),"error");
  target.member=member; if(source)source.member=displaced||null;
  refreshTacticsManualView();
  updateTacticsRecommendationAfterManualChange();
}
function initializeTacticsDragDrop(){
  ensureTacticsSideLayout();
  const view=byId("tacticsView");
  view.addEventListener("dragstart",e=>{const el=e.target.closest("[data-drag-member]");if(!el)return;tacticsDragSource=el.dataset.dragMember;el.classList.add("dragging");e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",tacticsDragSource);});
  view.addEventListener("dragend",e=>{e.target.closest("[data-drag-member]")?.classList.remove("dragging");view.querySelectorAll(".drag-over").forEach(el=>el.classList.remove("drag-over"));tacticsDragSource=null;});
  view.addEventListener("dragover",e=>{const target=e.target.closest("[data-drop-vehicle],#reserveCrew");if(!target)return;e.preventDefault();target.classList.add("drag-over");});
  view.addEventListener("dragleave",e=>e.target.closest("[data-drop-vehicle],#reserveCrew")?.classList.remove("drag-over"));
  view.addEventListener("drop",e=>{const target=e.target.closest("[data-drop-vehicle],#reserveCrew");if(!target)return;e.preventDefault();target.classList.remove("drag-over");const id=e.dataTransfer.getData("text/plain")||tacticsDragSource;if(!id)return;if(target.id==="reserveCrew")manualMoveTacticsMember(id,"RESERVE","");else manualMoveTacticsMember(id,target.dataset.dropVehicle,target.dataset.dropRole);});
}
function canKeepCurrentTactics(present) {
  if(!currentTacticsSlots.length) return false;
  const presentIds=new Set(present.map(member=>member.id));
  return currentTacticsSlots.filter(slot=>slot.member).every(slot=>presentIds.has(slot.member.id));
}
function fillOpenSlotsWithoutReordering(people) {
  const assignedIds=new Set(currentTacticsSlots.filter(slot=>slot.member).map(slot=>slot.member.id));
  people.forEach(person=>{person.assigned=assignedIds.has(person.member.id)?{locked:true}:null;});
  const fillVehicle=(vehicle, allowStart) => {
    const slots=currentTacticsSlots.filter(slot=>slot.vehicle===vehicle);
    const alreadyActive=slots.some(slot=>slot.member);
    if(!alreadyActive && !allowStart) return;
    assignmentPriority(slots.map(slot=>slot.role)).forEach(role=>{
      const slot=slots.find(item=>item.role===role);
      if(!slot || slot.member) return;
      const candidates=people.filter(person=>!person.assigned && person.options.some(option=>option.role===role) && breathingRoleAllowed(person.member,role) && (role!=="Maschinist"||canDriveVehicle(person.member,vehicle)));
      candidates.sort((a,b)=>{
        const ao=a.options.find(option=>option.role===role),bo=b.options.find(option=>option.role===role);
        return TacticsEngine.compareBreathingCandidates(a,b,role)||bo.score-ao.score || nameForTile(a.member).localeCompare(nameForTile(b.member),"de");
      });
      const selected=candidates[0];
      if(selected){slot.member=selected.member;selected.assigned={vehicle,role};}
    });
  };
  fillVehicle("LF10",true);
  const lfFull=currentTacticsSlots.filter(slot=>slot.vehicle==="LF10").every(slot=>slot.member);
  if(currentTacticsSlots.some(slot=>slot.vehicle==="TSF"&&slot.member))fillVehicle("TSF",false);
  else if(lfFull) {
    const available=people.filter(person=>!person.assigned);
    const minimum=TacticsEngine.MINIMUM_UNIT_ROLES.length;
    const proposed=available.length>=minimum?matchTacticsTsfUnit(available):[];
    for(const slot of proposed) {
      const target=currentTacticsSlots.find(item=>item.vehicle==="TSF"&&item.role===slot.role);
      if(target)target.member=slot.member;
    }
  }
}
function vehicleIsFullyStaffed(vehicle){
  const slots=currentTacticsSlots.filter(slot=>slot.vehicle===vehicle);
  return slots.length>0 && slots.every(slot=>slot.member);
}
function vehicleHasCompleteStaffel(vehicle){
  return TacticsEngine.vehicleHasCompleteStaffel(currentTacticsSlots,vehicle);
}
function hasCompleteStaffelOnAnyVehicle(){
  return TacticsEngine.hasCompleteStaffelOnAnyVehicle(currentTacticsSlots);
}
function tacticsPresentationCard(vehicle,title,roles){
 const slots=currentTacticsSlots.filter(slot=>slot.vehicle===vehicle);
 return `<section class="tactics-presentation-vehicle"><header><span>${escapeHtml(vehicle)}</span><h3>${escapeHtml(title)}</h3></header><div class="tactics-presentation-slots">${roles.map(role=>{const slot=slots.find(item=>item.role===role),name=slot?.member?nameForTile(slot.member):"nicht besetzt";return `<div class="tactics-presentation-slot${slot?.member?" filled":" open"}"><b>${escapeHtml(role)}</b><strong>${escapeHtml(name)}</strong></div>`;}).join("")}</div></section>`;
}
function openTacticsPresentation(){
 if(sessionType!=="Allgemeine Probe")return;
 document.querySelectorAll("#tacticsPresentationDialog").forEach(node=>node.remove());
 const dialog=document.createElement("dialog");dialog.id="tacticsPresentationDialog";dialog.className="tactics-presentation-dialog";
 const assignedIds=new Set(currentTacticsSlots.filter(slot=>slot.member).map(slot=>slot.member.id));
 const reserve=tacticsPresentMembers().filter(member=>!assignedIds.has(member.id));
 const reserveMarkup=reserve.map(member=>`<span>${escapeHtml(nameForTile(member))}</span>`).join("");
 dialog.innerHTML=`<div class="tactics-presentation-shell"><header><div><small>Allgemeine Probe</small><h2>Mannschaftseinteilung</h2></div><button type="button" data-close-presentation aria-label="Vorschau schließen">×</button></header><main>${tacticsPresentationCard("LF10","Gruppenbesetzung",GROUP_ROLES)}${tacticsPresentationCard("TSF","Staffelbesetzung",STAFF_ROLES)}</main>${reserve.length?`<footer><b>Weitere Anwesende</b><div class="tactics-presentation-additional">${reserveMarkup}</div></footer>`:""}</div>`;
 document.body.appendChild(dialog);dialog.querySelector("[data-close-presentation]").onclick=()=>dialog.close();dialog.addEventListener("click",event=>{if(event.target===dialog)dialog.close();});dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
}

function renderTactics() {
  breathingProtectionPlanned=Boolean(byId("breathingProtectionPlanned")?.checked);
  const present=tacticsPresentMembers(), counts=tacticsYearRoleCounts(), targets=getRoleTargets();
  const people=buildPersonRecommendations(present,counts,targets);
  if(canKeepCurrentTactics(present)) {
    fillOpenSlotsWithoutReordering(people);
    refreshTacticsManualView();
    byId("tacticsSummary").textContent=`${present.length} anwesende Einsatzkräfte · ${sessionType}`;const presentationButton=byId("openTacticsPresentation");if(presentationButton)presentationButton.hidden=sessionType!=="Allgemeine Probe";
    byId("tacticsRecommendation").innerHTML=`<strong>Empfehlung</strong><p>Bestehende Fahrzeugbesetzung beibehalten. Nachzügler werden nur auf noch freie, passende Positionen gesetzt; bereits zugeteilte Personen werden nicht umgesetzt.</p>`;
    return;
  }
  const plan=planTacticsVehicles(people);
  const vehicles=[["LF10",GROUP_ROLES],["TSF",STAFF_ROLES]];
  currentTacticsSlots=protectCriticalVehicleSlots(vehicles.flatMap(([vehicle,roles])=>roles.map(role=>
    plan.slots.find(slot=>slot.vehicle===vehicle&&slot.role===role)||{vehicle,role,member:null}
  )));
  let recommendation=plan.recommendation;
  refreshTacticsManualView();
  byId("tacticsSummary").textContent=`${present.length} anwesende Einsatzkräfte · ${sessionType}`;const presentationButton=byId("openTacticsPresentation");if(presentationButton)presentationButton.hidden=sessionType!=="Allgemeine Probe";
  if(sessionType==="Allgemeine Probe" && !hasCompleteStaffelOnAnyVehicle()) recommendation="Auf keinem Fahrzeug kann eine vollständige Staffel 1/5 besetzt werden. Offene Positionen bleiben unbesetzt.";
  byId("tacticsRecommendation").innerHTML=`<strong>Empfehlung</strong><p>${escapeHtml(recommendation)}</p>`;
}
// The portal plan is a proposal, never a source of attendance. Apply the full
// change atomically on the device and let the existing closing flow write it.
function applyPortalTacticsPlan(plan,present=tacticsPresentMembers()){
 const fail=message=>({ok:false,message});
 if(plan?.invalidated)return fail("Zusagen oder Qualifikationen haben sich geändert. Bitte die Besetzung hier prüfen.");
 if(!plan?.changed?.length)return fail("Für diesen Termin sind keine H₂O-Tauschplätze gespeichert.");
 const previous=currentTacticsSlots,byId=new Map(present.map(member=>[String(member.id),member])),fixed=new Map(),moving=new Set(),reserve=new Set(plan.reserve||[]);
 const key=slot=>slot.vehicle+":"+slot.role;
 for(const slot of plan.changed){
  const id=String(slot.memberId),member=byId.get(id),retiring=byId.get(String(slot.previousMemberId));
  if(!member||!retiring)return fail("Nicht alle am Tausch beteiligten Personen sind anwesend. Bitte die Besetzung hier prüfen.");
  if(!previous.some(item=>key(item)===key(slot))||fixed.has(key(slot))||moving.has(id)||reserve.has(id)||!memberMayFillSlot(member,slot.vehicle,slot.role))
   return fail("Ein Tauschplatz passt nicht zur aktuellen Fahrzeugbesetzung oder Freigabe. Bitte hier prüfen.");
  fixed.set(key(slot),member);moving.add(id);
 }
 if([...reserve].some(id=>!byId.has(id)))return fail("Nicht alle am Tausch beteiligten Personen sind anwesend. Bitte die Besetzung hier prüfen.");
 currentTacticsSlots=previous.map(slot=>({...slot,member:fixed.get(key(slot))||(!moving.has(String(slot.member?.id))&&!reserve.has(String(slot.member?.id))?slot.member:null)}));
 const counts=tacticsYearRoleCounts(),targets=getRoleTargets();
 fillOpenSlotsWithoutReordering(buildPersonRecommendations(present.filter(member=>!reserve.has(String(member.id))),counts,targets));
 const stillSafe=vehicle=>{
  const before=previous.filter(slot=>slot.vehicle===vehicle),after=currentTacticsSlots.filter(slot=>slot.vehicle===vehicle);
  return !(hasTacticalUnit(before)||[...fixed.keys()].some(k=>k.startsWith(vehicle+':')))||hasTacticalUnit(after);
 };
 if(!stillSafe("LF10")||!stillSafe("TSF")){
  currentTacticsSlots=previous;
  return fail("Der Tausch würde die aktuelle Fahrzeugbesetzung beeinträchtigen. Bitte die Plätze hier prüfen.");
 }
 refreshTacticsManualView();updateTacticsRecommendationAfterManualChange();
 return {ok:true,message:"H₂O-Tauschplätze übernommen. Die angezeigte Besetzung fließt beim Abschluss in den Bericht ein."};
}
async function importPortalTacticsPlan(){
 const button=byId("portalStaffingApply"),status=byId("portalStaffingStatus"),session=currentSessionId,slots=currentTacticsSlots,snapshot=slots.map(slot=>slot.member?.id);
 if(!button||button.disabled||!tacticsClosingPending||!session)return;
 button.disabled=true;status.textContent="H₂O-Tauschplätze werden geladen …";
 try{
  const plan=await window.PortalAdmin?.staffingForClosing?.();
  if(session!==currentSessionId||!tacticsClosingPending)return;
  if(slots!==currentTacticsSlots||slots.some((slot,i)=>slot.member?.id!==snapshot[i])){status.textContent="Die Besetzung wurde geändert. Bitte erneut übernehmen.";return;}
  status.textContent=applyPortalTacticsPlan(plan).message;
 }catch(error){if(session===currentSessionId)status.textContent=error.message||"H₂O-Tauschplätze konnten nicht geladen werden.";}
 finally{button.disabled=false;}
}
function openTactics(forClosing=false){tacticsClosingPending=forClosing;renderTactics();const imported=byId("portalStaffingImport");if(imported){imported.hidden=!forClosing||!window.PortalAdmin?.selectedEvent?.()?.tacticalStaffing;byId("portalStaffingStatus").textContent="";}const actions=byId("tacticsCloseActions");actions.hidden=!forClosing;byId("tacticsView").hidden=false;byId("tacticsView").style.removeProperty("display");byId("tacticsView").removeAttribute("aria-hidden");showView("attendanceView");setTimeout(()=>byId("tacticsView")?.scrollIntoView({behavior:"smooth",block:"start"}),0);}
function applyCalculatedTacticsFunctions() {
  entries = entries.map(entry => {
    if (entry.sessionId !== ensureCurrentSessionId() || entry.status !== "Anwesend") return entry;
    if (entry.role === "Orga") return entry;
    const assignment = currentTacticsAssignments.get(entry.storedName);
    return assignment ? { ...entry, role:assignment.role||"Reserve", vehicle:assignment.vehicle, tacticsRoleLabel:assignment.roleLabel } : { ...entry, role:"Reserve" };
  });
  saveEntries();
}
async function finalizeProbeFromTactics(){
  if(!tacticsClosingPending)return;
  if(!String(currentClosingTopic||"").trim()){openProbeTopicDialog();return;}
  applyCalculatedTacticsFunctions();
  // Bei abgebrochener oder fehlgeschlagener Ablage bleibt die Besetzung bedienbar.
  // closeDay räumt die Ansicht erst nach erfolgreichem Abschluss auf.
  await closeDay(currentClosingTopic);
}

byId("breathingProtectionPlanned")?.addEventListener("change",event=>{breathingProtectionPlanned=event.target.checked;currentTacticsSlots=[];currentTacticsAssignments=new Map();renderTactics();});
initializeTacticsDragDrop();
byId("portalStaffingApply")?.addEventListener("click",importPortalTacticsPlan);

byId("openTacticsPresentation")?.addEventListener("click",openTacticsPresentation);
