function logoutAdmin(showMessage = false) {
  const keepEvents=showMessage&&eventDeviceReady()&&["eventsView","theaterMenuView","theaterView","brezelHouseView"].some(id=>byId(id)?.hidden===false);
  lockAdministration({keepEvents});
  if(keepEvents)return;
  showView("attendanceView");
  if (showMessage) showToast("Administration wurde nach 15 Minuten Inaktivität automatisch gesperrt.", "error");
}
function resetAdminTimeout() {
  if (!adminUnlocked) return;
  clearTimeout(adminTimeoutId);
  adminUnlockUntil = Date.now() + ADMIN_TIMEOUT_MS;
  adminTimeoutId = setTimeout(() => logoutAdmin(true), ADMIN_TIMEOUT_MS);
}
function checkAdminSession(){
  if(!adminUnlocked)return false;
  if(!adminUnlockUntil||Date.now()>=adminUnlockUntil){logoutAdmin(true);return false;}
  return true;
}
function recordAdminActivity(event){
  if(document.hidden||event?.isTrusted===false||!checkAdminSession())return;
  resetAdminTimeout();
}
// Die Frist misst Inaktivität, nicht die Dauer einer laufenden Korrektur.
for(const type of ["pointerdown","keydown","input"]){
  document.addEventListener(type,recordAdminActivity,{capture:true,passive:true});
}
document.addEventListener("visibilitychange",()=>{
  if(!document.hidden)checkAdminSession();
});
async function requestCloseProbe() {
  if(typeof guardProbeCompletion==="function"&&!guardProbeCompletion())return;
  if (!todayEntries().length) return showToast("Es muss mindestens eine Teilnahme erfasst sein.", "error");

  // Den Abschluss passend zur Terminart öffnen.
  setHomeFlowStage(3);

  if (sessionType === "Allgemeine Probe") {
    // Schritt 3 bietet Fahrzeugbesetzung oder direkten Abschluss.
    return;
  }
  if (sessionType === "Einsatz") {
    // Das Einsatzformular wird durch setHomeFlowStage(3) direkt angezeigt.
    return;
  }
  if (sessionType === "Ausschuss Sitzung") {
    showDocumentReportPanel();
    return;
  }
  // Sonderprobe und Unterricht benötigen keinen Dokumentbericht.
  openProbeTopicDialog();
}
function ensureProbeTopicDialog() {
  const dialog=byId("probeTopicDialog");
  if(!dialog||dialog.dataset.bound)return;
  dialog.dataset.bound="true";
  byId("cancelProbeTopicButton").addEventListener("click",()=>{
    dialog.close();
    tacticsClosingPending=false;
    const tacticsActions=byId("tacticsCloseActions");if(tacticsActions)tacticsActions.hidden=true;
    setHomeFlowStage(2);
    showView("attendanceView");
    requestAnimationFrame(()=>byId("attendanceSelectionWorkspace")?.scrollIntoView({behavior:"smooth",block:"start"}));
  });
  byId("confirmProbeTopicButton").addEventListener("click",confirmProbeTopic);
  const input=byId("probeTopicInput");
  const focusTopicInput=()=>{try{input?.focus({preventScroll:true});}catch(error){input?.focus();}};
  dialog.addEventListener("click",event=>{if(event.target===input||event.target.closest('label[for="probeTopicInput"]'))focusTopicInput();});
  input?.addEventListener("pointerdown",focusTopicInput,{passive:true});
  input?.addEventListener('input',()=>{currentClosingTopic=input.value;persistAttendanceDraft();});
}
function suggestedProbeTopic(){
  if(sessionType==="Einsatz")return "";
  const event=window.PortalAdmin?.selectedEvent?.();
  if(!event||(event.kind&&event.kind!=="probe"))return "";
  // A linked date must still be the date being closed, otherwise no unrelated topic is inserted.
  const linkedDate=window.PortalAdmin?.selectedDate?.();
  if(linkedDate&&currentProbeDate&&linkedDate!==currentProbeDate)return "";
  const title=String(event.title||"").trim();
  if(/^(?:allgemeine\s+probe|probe|sonderprobe|unterricht|ausschuss\s*sitzung|einsatz)$/i.test(title))return "";
  return title.slice(0,300);
}
function openProbeTopicDialog() {
  ensureProbeTopicDialog();
  const dialog=byId("probeTopicDialog"), input=byId("probeTopicInput");
  byId("probeTopicError").hidden=true;
  const description=byId("probeTopicDescription");
  if(description)description.textContent=`Bitte das Thema der ${sessionType} eintragen. Das Thema erscheint in CSV, PDF und Archiv.`;
  input.value=currentClosingTopic||suggestedProbeTopic();
  dialog.showModal();
  // iPadOS/Safari öffnet die Bildschirmtastatur nur zuverlässig, wenn focus()
  // noch innerhalb der auslösenden Benutzeraktion erfolgt.
  try{input.focus({preventScroll:true});}catch(error){input.focus();}
  input.setSelectionRange(input.value.length,input.value.length);
}
async function confirmProbeTopic() {
  const input=byId("probeTopicInput");
  const topic=input.value.trim();
  if(!topic){byId("probeTopicError").hidden=false;input.focus();return;}
  input.blur?.();
  currentClosingTopic=topic;
  const confirmButton=byId("confirmProbeTopicButton");
  if(confirmButton){confirmButton.disabled=true;confirmButton.textContent="Speicherzugriff wird geprüft …";}
  const folderPermission=await requestExportFolderPermissionsNow();
  if(!folderPermission.ok){
    if(confirmButton){confirmButton.disabled=false;confirmButton.textContent="Weiter zum Abschluss";}
    showToast("Kein Schreibzugriff auf den gewählten Cloudflare-Ordner. Bitte Zugriff erlauben oder den Speicherort neu auswählen.","error");
    return;
  }
  if(confirmButton)confirmButton.textContent="Abschluss wird erstellt …";
  byId("probeTopicDialog").close();
  try {
    if (sessionType === "Allgemeine Probe" && probeCompletionMode === "automatic") {
      if (!todayEntries().some(entry => entry.status === "Anwesend")) {
        showToast("Für die Taktik muss mindestens eine Person anwesend sein.", "error");
        return;
      }
      // Schritt 3 ist bereits die Fahrzeug- und Funktionskontrolle. Nach der
      // Themeneingabe deshalb nicht erneut in Schritt 3 stehen bleiben, sondern
      // die sichtbare Einteilung übernehmen und den Export direkt starten.
      tacticsClosingPending=true;
      await finalizeProbeFromTactics();
      return;
    }
    await closeDay(topic);
  } catch(error) {
    console.error("Probe konnte nicht abgeschlossen werden", error);
    showToast("Der Abschluss konnte nicht erstellt werden. Die Tagesdaten bleiben erhalten.", "error");
  } finally {
    if(confirmButton){confirmButton.disabled=false;confirmButton.textContent="Weiter zum Abschluss";}
  }
}
function cancelAdminLogin(){
  window.ArchiveCorrection?.cancelPendingCalendarCorrection?.();
  const target=pendingSettingsTarget==="yearPlanView"?"yearPlanView":pendingSettingsTarget==="brezelHouseView"?"eventsView":String(pendingSettingsTarget||"").startsWith("theater")?"theaterMenuView":"attendanceView";
  pendingSettingsTarget="";byId("adminPin").value="";byId("pinError").hidden=true;
  showView(target);
}
function login() {
  if (byId("adminPin").value !== adminPin()) {
    byId("pinError").hidden = false;
    byId("adminPin").select();
    return;
  }
  adminUnlocked = true;
  resetAdminTimeout();
  byId("adminPin").value = "";
  byId("pinError").hidden = true;
  renderAdmin();
  if(!oneDriveAdministrationReady())pendingSettingsTarget="settingsView";
  if(window.ArchiveCorrection?.resumePendingCalendarCorrection?.()){pendingSettingsTarget="";return;}
  showView(pendingSettingsTarget||"settingsMembersView");
  window.SmartWorkflow?.settings?.();
  if(pendingSettingsTarget==="settingsRemindersView")window.DrinksExtras?.loadReminders();
  if(pendingSettingsTarget==="settingsRewardsView")window.DrinksRewards?.load();
  pendingSettingsTarget="";
}

function loginArchive() {
  if(!oneDriveAdministrationReady())return showToast("Bitte zuerst Cloudflare verbinden und erfolgreich synchronisieren.","error");
  if (byId("archivePin").value !== adminPin()) {
    byId("archivePinError").hidden = false;
    byId("archivePin").select();
    return;
  }
  adminUnlocked = true;
  resetAdminTimeout();
  byId("archivePin").value = "";
  byId("archivePinError").hidden = true;
  renderArchive();
  if(window.ArchiveCorrection?.resumePendingCalendarCorrection?.()){pendingSettingsTarget="";return;}
  showView(pendingSettingsTarget||"settingsFilesView");
  window.SmartWorkflow?.settings?.();
  if(pendingSettingsTarget==="settingsRemindersView")window.DrinksExtras?.loadReminders();
  if(pendingSettingsTarget==="settingsRewardsView")window.DrinksRewards?.load();
  pendingSettingsTarget="";
}

function addMember() {
  if(!requireAdmin("settingsMembersView"))return;
  if(window.Usability?.hasMemberDraft())return showToast("Bitte offene Mitgliederänderungen zuerst zentral speichern oder verwerfen.","error");
  const lastName = byId("newLastName").value.trim();
  const firstName = byId("newFirstName").value.trim();
  if (!lastName || !firstName) return showToast("Bitte Nachname und Vorname eingeben.", "error");
  const duplicate = members.some(member => memberNameKey(member) === memberNameKey({lastName,firstName}));
  if (duplicate) return showToast("Dieses Mitglied ist bereits vorhanden.", "error");
  members = sortMembers([...members, { id: makeId(), lastName, firstName, roles: [], breathingQualified: false, ageDepartment: false, machinistVehicles: [] }]);
  saveMembers();
  byId("newLastName").value = "";
  byId("newFirstName").value = "";
  renderMembers();
  renderAdmin();
  showToast("Mitglied angelegt. Bitte Funktionen und Berechtigungen gezielt auswählen.");
}
function memberNameKey(member){
  return [member.lastName,member.firstName].map(value=>String(value||'').normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('de-DE')).join('\u0000');
}
function prepareMemberUpdate(id, row) {
  const current = members.find(item => item.id === id);
  if (!current) throw Error("Mitglied wurde inzwischen entfernt. Bitte die Liste neu laden.");
  if (row.querySelector("[data-fitness-trainer]")?.checked) return {...current, fitnessTrainer:true};
  const lastName = row.querySelector("[data-last-name]").value.trim();
  const firstName = row.querySelector("[data-first-name]").value.trim();
  if (!lastName || !firstName) throw Error("Name darf nicht leer sein.");
  if((current.lastName!==lastName||current.firstName!==firstName)&&typeof entries!=="undefined"&&entries.length){
    const names=new Set([nameForStorage(current),nameForTile(current)]);
    if(entries.some(entry=>entry.memberId===id||names.has(entry.storedName)||names.has(entry.displayName)))throw Error("Bitte offene Teilnahmen dieser Person zuerst abschließen oder verwerfen. Danach den Namen ändern.");
  }
  const member = {...current};
  const joinedInput=row.querySelector("[data-joined-on]");
  if(joinedInput){
    const joinedOn=joinedInput.value||"";
    if(joinedOn&&(!MemberEvidence.date(joinedOn)||joinedOn>systemToday()))throw Error("Bitte ein gültiges Eintrittsdatum bis heute eingeben.");
    member.joinedOn=joinedOn;
  }
  const driverDate=row.querySelector("[data-driver-license-checked]")?.value||"";
  if(row.querySelectorAll("[data-machinist-vehicle]:checked").length&&!driverDate)throw Error("Bitte das Datum der letzten Führerscheinkontrolle eintragen.");
  const interval=Number(row.querySelector("[data-driver-license-interval]")?.value||12);
  if(!Number.isInteger(interval)||interval<1||interval>36)throw Error("Bitte ein Kontrollintervall von 1 bis 36 Monaten eingeben.");
  if(driverDate&&(!MemberEvidence.date(driverDate)||driverDate>systemToday()))throw Error("Bitte ein gültiges Datum der letzten Führerscheinkontrolle bis heute eingeben.");
  for(const selector of ['data-g262-valid-until','data-g263-valid-until','data-agt-instruction-valid-until','data-ffi-valid-until']){const value=row.querySelector('['+selector+']')?.value||'';if(value&&!MemberEvidence.monthEnd(value))throw Error("Bitte einen gültigen Monat und ein Jahr für den Nachweis eingeben.");}
  member.lastName = lastName;
  member.firstName = firstName;
  // Laufbahndaten gehören zur bestehenden, Cloudflare-synchronisierten Personalakte.
  if(row.querySelector("[data-career-json]")) member.careerEntries = window.MemberCareer.validate(JSON.parse(row.querySelector("[data-career-json]").value||"[]"));
  member.roles = [...row.querySelectorAll("[data-member-role]:checked")].map(input => input.dataset.memberRole).filter(role => role !== "Maschinist");
  member.ageDepartment = Boolean(row.querySelector("[data-age-department]")?.checked);
  member.committeeMember = Boolean(row.querySelector("[data-committee-member]")?.checked);
  member.fitnessTrainer = false;
  member.breathingQualified = Boolean(row.querySelector("[data-breathing-qualified]")?.checked);
  member.driverLicenseIntervalMonths = interval;
  member.g262ValidUntil = MemberEvidence.monthExpiry(row.querySelector("[data-g262-valid-until]")?.value || "",member.g262ValidUntil);
  member.g263ValidUntil = MemberEvidence.monthExpiry(row.querySelector("[data-g263-valid-until]")?.value || "",member.g263ValidUntil);
  member.agtInstructionValidUntil = MemberEvidence.monthExpiry(row.querySelector("[data-agt-instruction-valid-until]")?.value || "",member.agtInstructionValidUntil);
  member.ffiValidUntil = MemberEvidence.monthExpiry(row.querySelector("[data-ffi-valid-until]")?.value || "",member.ffiValidUntil);
  const breathingDates=[member.g263ValidUntil,member.agtInstructionValidUntil,member.ffiValidUntil];
  member.breathingClearance = hasValidBreathingClearance(member,systemToday());
  member.breathingClearanceUntil = breathingDates.every(Boolean)?breathingDates.slice().sort()[0]:"";
  member.machinistVehicles = [...row.querySelectorAll("[data-machinist-vehicle]:checked")].map(input => input.dataset.machinistVehicle);
  member.driverLicenseCheckedOn = row.querySelector("[data-driver-license-checked]")?.value || "";
  if(member.machinistVehicles.length&&!member.driverLicenseCheckedOn)throw Error("Bitte das Datum der letzten Führerscheinkontrolle eintragen.");
  return member;
}
function updateMembers(rows) {
  if(!requireAdmin("settingsMembersView"))return false;
  const updates=new Map();
  for(const {id,row} of rows){
    try{updates.set(id,prepareMemberUpdate(id,row));}
    catch(error){
      if(row.dataset)row.open=true;
      row.scrollIntoView?.({block:"center",behavior:"smooth"});
      showToast(error.message,"error");return false;
    }
  }
  if(!updates.size)return true;
  // Validate the complete selection before changing any member or starting sync.
  const nextMembers=members.map(member=>updates.get(member.id)||member),names=new Set();
  for(const member of nextMembers){
    const key=memberNameKey(member);
    if(names.has(key)){showToast("Vor- und Nachname sind mehrfach vorhanden. Bitte eindeutige Namen eingeben; keine Änderungen gespeichert.","error");return false;}
    names.add(key);
  }
  members=sortMembers(nextMembers);
  // Erst nach erfolgreicher Prüfung aller Personen den gemeinsamen FF-Katalog aktualisieren.
  // Berufsfeuerwehr- und Beamtenbezeichnungen werden nicht als Vorschlag übernommen.
  if(window.MemberCareer?.mergedCatalog){
    careerCatalog=window.MemberCareer.mergedCatalog(careerCatalog,members);
    safeStorage.setItem(KEYS.careerCatalog,JSON.stringify(careerCatalog));
  }
  saveMembers();
  for(const {row} of rows)window.Usability?.savedMember(row);
  renderMembers();renderAdmin();updateSelection();
  showToast(updates.size===1?"Mitglied auf diesem Gerät gespeichert. Cloudflare-Synchronisierung folgt.":updates.size+" Mitglieder auf diesem Gerät gespeichert. Cloudflare-Synchronisierung folgt.");
  return true;
}
function updateMember(id,row){return updateMembers([{id,row}]);}
function deleteMember(id) {
  if(!requireAdmin("settingsMembersView"))return;
  if(window.Usability?.hasMemberDraft())return showToast("Bitte offene Mitgliederänderungen zuerst zentral speichern oder verwerfen.","error");
  const member = members.find(item => item.id === id);
  if (!member || !confirm(`${nameForTile(member)} wirklich löschen?`)) return;
  members = members.filter(item => item.id !== id);
  if (chosenMemberId === id) chosenMemberId = "";
  saveMembers();
  renderMembers();
  renderAdmin();
  updateSelection();
  showToast("Mitglied auf diesem Gerät entfernt. Cloudflare und Handyzugänge werden abgeglichen; bitte den Synchronisierungsstatus prüfen.");
}
function changePin() {
  if(!requireAdmin("settingsSecurityView"))return;
  const first = byId("newPin").value.trim();
  const repeated = byId("repeatPin").value.trim();
  if (first.length < 8) return showToast("Das Passwort muss mindestens 8 Zeichen enthalten.", "error");
  if (first !== repeated) return showToast("Die Passwörter stimmen nicht überein.", "error");
  safeStorage.setItem(KEYS.password, first);
  byId("newPin").value = "";
  byId("repeatPin").value = "";
  window.SmartWorkflow?.settings();
  showToast("Admin-Passwort wurde geändert.");
}
