// Kompatibilität: bestehende Datensätze mit früherem Statusnamen übernehmen.
(function migrateOrganisationToOrga(){
  if(typeof entries!=="undefined")entries.forEach(entry=>{if(entry.status==="Organisation")entry.status="Orga";if(entry.role==="Organisation")entry.role="Orga";});
  if(typeof csvArchive!=="undefined")csvArchive.forEach(item=>{if(typeof item.content==="string")item.content=item.content.replaceAll("Organisation","Orga");});
})();

let pendingSettingsTarget="";

function cleanLegacyShell(){
  [...document.body.childNodes].forEach(node=>{
    if(node.nodeType===Node.TEXT_NODE && /Anwesenheit\s*(?:1\.3|2\.0)/i.test(node.textContent||""))node.remove();
  });
  document.querySelectorAll("body *").forEach(element=>{
    if(element.children.length===0 && /^\s*Anwesenheit\s*(?:1\.3|2\.0)\s*$/i.test(element.textContent||""))element.remove();
  });
  const title=document.querySelector("#attendanceView .participant-title");if(title)title.hidden=true;
  const legacyHeader=byId("headerSessionType");if(legacyHeader){legacyHeader.hidden=true;legacyHeader.setAttribute("aria-hidden","true");}
  document.querySelectorAll(".header-session-type,[data-legacy-workflow-title]").forEach(element=>element.remove());
  document.querySelectorAll("body *").forEach(element=>{if(element.children.length===0&&/^\s*Taktik\s*&\s*Abschluss\s*$/i.test(element.textContent||""))element.remove();});
}

function removeTacticsMenuEntry(){
  const tacticsTab=byId("tacticsTab");
  if(tacticsTab)tacticsTab.remove();
  document.querySelectorAll("#compactMenu button,#compactMenu a").forEach(item=>{if(/^\s*Taktik\s*$/i.test(item.textContent||""))item.remove();});
}

function moveProbeStatusToHeader(){
  const brand=document.querySelector(".top-brand span");if(brand)brand.textContent="Feuerwehr Wasser";
  document.title="Feuerwehr Wasser";
  const homeButton=byId("attendanceTab");if(homeButton){homeButton.textContent="Startseite";homeButton.setAttribute("aria-label","Startseite");homeButton.title="Zur Terminübersicht";}
  const menuButton=byId("menuToggleButton");if(menuButton)menuButton.textContent="Menü";

  const original=byId("homeCurrentProbeStatus"),menu=byId("compactMenu");if(!original||!menu)return;
  original.hidden=true;
  if(byId("headerProbeSummary"))return;
  const summary=document.createElement("div");summary.id="headerProbeSummary";summary.className="header-probe-summary";
  summary.innerHTML=`<span class="header-probe-dot" aria-hidden="true"></span><span class="header-probe-type" id="headerProbeType">Keine laufende Probe</span><span class="header-probe-count"><strong id="headerPresentCount">0</strong> anwesend</span><span class="header-probe-count"><strong id="headerExcusedCount">0</strong> Absagen</span>`;
  const legacy=byId("headerSessionType");if(legacy)legacy.hidden=true;
  const nav=document.querySelector(".participant-nav");
  nav?.appendChild(summary);
  const sync=()=>{
    const previewType=byId("sessionTypes")?.dataset.selectedSessionType||pendingSessionType||"";
    byId("headerProbeType").textContent=homeFlowStage===1?(previewType||"Keine laufende Probe"):sessionType;
    byId("headerPresentCount").textContent=byId("todayCount")?.textContent||"0";
    byId("headerExcusedCount").textContent=byId("excusedCount")?.textContent||"0";
    const active=homeFlowStage>1||Boolean(previewType);
    summary.classList.toggle("is-active",active);
    summary.classList.toggle("is-preview",homeFlowStage===1&&Boolean(previewType));
    summary.hidden=!active;
  };
  new MutationObserver(sync).observe(original,{subtree:true,childList:true,characterData:true});
  window.syncHeaderProbeSummary=sync;sync();
}

function setupSinglePageHome(){
  setupUnifiedHomeWorkflow();
  const attendance=byId("attendanceView"),tactics=byId("tacticsView");
  if(attendance&&tactics&&tactics.parentElement!==attendance){tactics.classList.add("home-inline-tactics");tactics.hidden=true;attendance.appendChild(tactics);}
  tactics?.querySelectorAll("[data-home-button]").forEach(button=>button.remove());
}

function ensureSettingsNavigation(){
  const button=byId("settingsTab");
  const section=byId("settingsView");
  if(!button||!section)return;
  if(!button.dataset.bound){
    button.dataset.bound="true";
    button.addEventListener("click",()=>showView("settingsView"));
  }
  const home=section.querySelector("[data-settings-home]");
  if(home&&!home.dataset.bound){
    home.dataset.bound="true";
    home.addEventListener("click",()=>showView("attendanceView"));
  }
  document.querySelectorAll("[data-settings-page]").forEach(pageButton=>{
    if(pageButton.dataset.bound)return;
    pageButton.dataset.bound="true";
    pageButton.addEventListener("click",()=>{
      const target=pageButton.dataset.settingsPage;
      if(target==="settingsPushView"&&!oneDriveAdministrationReady()){byId("cloudSyncButton")?.click();return;}
      pendingSettingsTarget=target;
      if((pageButton.hasAttribute("data-protected")||pageButton.hasAttribute("data-archive-protected"))&&!oneDriveAdministrationReady()){showToast("Bitte zuerst Cloudflare verbinden und erfolgreich synchronisieren.","error");pendingSettingsTarget="";window.WorkflowUX?.connectionNotice();return;}
      if(pageButton.hasAttribute("data-protected")&&!adminUnlocked)return showView("adminLoginView");
      if(pageButton.hasAttribute("data-archive-protected")&&!adminUnlocked)return showView("archiveLoginView");
      showView(target);
      if(target==="settingsFilesView"){ensurePdfFolderControls();ensureArchiveStorageCenter();renderArchive();}
      pendingSettingsTarget="";
    });
  });
}
function restructureMainViews(){
  ensureSettingsNavigation();
  const attendance=byId("attendanceView"),admin=byId("adminView");
  const statusPanel=byId("todayCount")?.closest("article");
  if(statusPanel && attendance && !byId("homeCurrentProbeStatus")){
    const wrapper=document.createElement("section");wrapper.id="homeCurrentProbeStatus";wrapper.className="home-current-probe-status";
    wrapper.innerHTML=`<div class="home-status-heading"><div><p class="eyebrow">Laufende Probe</p><h3>Aktueller Probenstatus</h3></div></div>`;
    wrapper.appendChild(statusPanel);
    const sessionPanel=attendance.querySelector(".home-session-type-panel");sessionPanel?.insertAdjacentElement("afterend",wrapper);
    statusPanel.querySelector(".panel-heading")?.remove();
    const help=statusPanel.querySelector(".help-text");if(help)help.textContent="Live-Übersicht der aktuell erfassten Teilnahmen.";
  }
  const probeSection=byId("admin-probe");if(probeSection)probeSection.remove();
  const dataSection=byId("admin-data");
  if(dataSection){
    dataSection.querySelectorAll("article").forEach(article=>{if(!article.querySelector("#newPin")&&!article.querySelector("#repeatPin")&&!article.querySelector("#changePinButton"))article.remove();});
    const heading=dataSection.querySelector("header h3");if(heading)heading.textContent="Sicherheit";
    const description=dataSection.querySelector("header p");if(description)description.textContent="Admin-Passwort verwalten.";
  }
  const nav=admin?.querySelector(".admin-section-nav");if(nav)nav.innerHTML=`<a href="#admin-settings">1 · Funktionsziele</a><a href="#changePinButton">2 · Passwort ändern</a><a href="#admin-members">3 · Mitglieder</a>`;
  const intro=admin?.querySelector(".screen-heading h2");if(intro)intro.textContent="Administration";
  if(admin){
    const settingsSection=byId("admin-settings"),pinArticle=byId("changePinButton")?.closest("article");
    if(settingsSection&&pinArticle){
      let grid=settingsSection.querySelector(".admin-goal-pin-grid");
      if(!grid){grid=document.createElement("div");grid.className="admin-goal-pin-grid";[...settingsSection.querySelectorAll(":scope > article")].forEach(article=>grid.appendChild(article));settingsSection.appendChild(grid);}
      pinArticle.classList.add("admin-pin-card");grid.appendChild(pinArticle);if(dataSection)dataSection.hidden=true;
    }
    admin.querySelectorAll(".admin-card-number").forEach(badge=>badge.remove());
  }
  const sub=admin?.querySelector(".screen-heading .eyebrow");if(sub)sub.textContent="Mitglieder, Ziele und Sicherheit";
  ["adminView","archiveView"].forEach(id=>{const b=byId(id)?.querySelector("[data-home-button]");if(b)b.textContent="← Zur Verwaltung";});
}

function buildSettingsSubpages(){
  const main=document.querySelector("main.app-shell"),legacyAdmin=byId("adminView");
  const makePage=(id,title,description,node,parent="settingsView")=>{
    let page=byId(id);
    if(!page){page=document.createElement("section");page.id=id;page.className="view settings-subpage";page.hidden=true;page.innerHTML=`<div class="screen-heading"><div><p class="eyebrow">Einstellungen</p><h2>${title}</h2></div><button class="outline-button view-home-button" data-settings-back type="button">${parent==="settingsView"?"← Zur Verwaltung":"← Zu Einstellungen"}</button></div><div class="settings-subpage-content"></div>`;main.appendChild(page);page.querySelector("[data-settings-back]").addEventListener("click",()=>showView(parent));}
    if(node)page.querySelector(".settings-subpage-content").appendChild(node);
    return page;
  };
  const members=byId("admin-members"),goals=byId("admin-settings"),pinArticle=byId("changePinButton")?.closest("article");
  if(pinArticle)pinArticle.remove();
  const membersPage=makePage("settingsMembersView","Mitglieder","Mitglieder, Funktionen und Berechtigungen verwalten.",members);
  if(membersPage&&!byId('memberEvidenceSync')){
    const panel=document.createElement('article');panel.className='panel';panel.innerHTML='<h3>Nachweise · Handy-Abgleich</h3><button id="memberEvidenceSync" class="outline-button" type="button" hidden>Nachweise fürs Handy aktualisieren</button><p id="memberEvidenceSyncStatus" role="status" aria-live="polite"></p>';membersPage.querySelector('.settings-subpage-content').append(panel);
    byId('memberEvidenceSync').onclick=async()=>{if(!requireAdmin('settingsMembersView'))return;const button=byId('memberEvidenceSync');button.disabled=true;try{await window.PortalAdmin.syncRoster(true);}catch{/* The status card shows the confirmed sync result. */}finally{window.PortalAdmin.renderSyncStatus();}};
    window.PortalAdmin?.renderSyncStatus?.();
  }
  if(membersPage&&!membersPage.querySelector('.member-workspace-tools')){
    const tools=document.createElement('nav');tools.className='member-workspace-tools';tools.setAttribute('aria-label','Mitgliederaktionen');
    const add=byId('addMemberButton')?.closest('article');if(add){add.classList.add('member-add-panel');add.id='memberAddPanel';}
    [['Mitglied hinzufügen','memberAddPanel'],['Druck / PDF','memberPrintControls'],['Nachweise prüfen','portal-evidence-overview']].forEach(([label,id])=>{
      const button=document.createElement('button');button.type='button';button.className='outline-button';button.textContent=label;
      button.addEventListener('click',()=>{const target=byId(id);if(!target)return;target.scrollIntoView({block:'start',behavior:'instant'});target.querySelector('input,select,button')?.focus({preventScroll:true});});tools.append(button);
    });
    membersPage.querySelector('.screen-heading').after(tools);
  }
  const goalsPage=makePage("settingsGoalsView","Funktionsziele","Jährliche Mindestziele getrennt bearbeiten.",goals,"settingsOptionsView");
  makePage("settingsSecurityView","Sicherheit","Admin-Passwort für geschützte Bereiche ändern.",pinArticle,"settingsOptionsView");
  // Nummern aus der früheren Admin-Sammelansicht haben auf eigenständigen
  // Unterseiten keine Bedeutung mehr.
  [[membersPage,"4"],[goalsPage,"2"]].forEach(([page,legacyNumber])=>{
    page?.querySelectorAll(".step,.badge,.admin-card-number,.section-number").forEach(node=>{
      if(node.textContent.trim()===legacyNumber)node.remove();
    });
    page?.querySelectorAll("header span,header strong,header b").forEach(node=>{
      if(node.children.length===0&&node.textContent.trim()===legacyNumber)node.remove();
    });
  });
  const statistics=byId("statisticsView");if(statistics){statistics.id="settingsStatisticsView";statistics.classList.add("settings-subpage");}
  const history=byId("settingsHistoryView")||byId("historyView");if(history){history.id="settingsHistoryView";history.classList.add("settings-subpage");}
  const files=byId("settingsFilesView")||byId("archiveView");if(files){files.id="settingsFilesView";files.classList.add("settings-subpage");}
  for(const page of [statistics,history]){const back=page?.querySelector(".view-home-button");if(back)back.textContent="← Zum Termin";}
  const statisticsHome=statistics?.querySelector("[data-statistics-home]");if(statisticsHome)statisticsHome.onclick=()=>showView("attendanceView");
  const filesBack=files?.querySelector(".view-home-button,[data-home-button]");if(filesBack){filesBack.textContent="← Zu Einstellungen";}
  legacyAdmin?.remove();
  document.querySelectorAll(".admin-section-nav,.admin-card-number").forEach(node=>node.remove());
  ensureArchiveStorageCenter();
  renderArchive();
  renderHistory();
  const filesTitle=byId("settingsFilesView")?.querySelector(".screen-heading h2");if(filesTitle)filesTitle.textContent="Speicherorte und Backups";
  const filesDescription=byId("settingsFilesView")?.querySelector(".screen-heading p:not(.eyebrow)");if(filesDescription)filesDescription.textContent="Terminpakete, optionale Einzel-Exporte und App-Datensicherungen verwalten.";
}

members = loadArray(KEYS.members, DEFAULT_MEMBERS);
careerCatalog = loadArray(KEYS.careerCatalog, []);
entries = loadArray(KEYS.entries, []);
csvArchive = loadArray(KEYS.archive, []);
restoreAttendanceDraft();

byId("sessionTypes")?.addEventListener("click", event => {
  const button=event.target.closest("[data-session-type]");
  if(!button)return;
  event.preventDefault();
  chooseSessionType(button.dataset.sessionType);
}, {capture:true});
byId("menuToggleButton").addEventListener("click", () => {
  const menu = byId("compactMenu");
  const willOpen = menu.hidden;
  menu.hidden = !willOpen;
  byId("menuToggleButton").setAttribute("aria-expanded", String(willOpen));
});
byId("attendanceTab").addEventListener("click", () => {
  if(!requestReturnToHomeStage())return;
  if(showView("attendanceView")===false)return;
});
document.querySelectorAll("[data-home-button]").forEach(button => button.addEventListener("click", () => {const target=button.closest("#settingsView")?"attendanceView":button.closest("#settingsFilesView,#archiveView")?"settingsOptionsView":"settingsView";if(target==="attendanceView"&&!requestReturnToHomeStage())return;showView(target);}));
byId("adminTab")?.addEventListener("click", () => showView(adminUnlocked ? "adminView" : "adminLoginView"));
byId("archiveTab")?.addEventListener("click", () => { if (adminUnlocked) { renderArchive(); showView("archiveView"); } else showView("archiveLoginView"); });
document.querySelectorAll("[data-info-view]").forEach(button=>button.addEventListener("click",()=>showView(button.dataset.infoView)));
byId("helpTab")?.addEventListener("click", () => showView("helpView"));
byId("finalizeProbeButton").addEventListener("click", finalizeProbeFromTactics);
// Der zusätzliche Abbruchknopf ist redundant: Home und „Zurück zu Schritt 1“ übernehmen den Rückweg.
const cancelTacticsCloseButton=byId("cancelTacticsCloseButton");
if(cancelTacticsCloseButton)cancelTacticsCloseButton.remove();
byId("statisticsTab")?.addEventListener("click", () => showView("settingsStatisticsView"));
byId("historyTab")?.addEventListener("click", () => showView("settingsHistoryView"));
byId("statisticsPdfButton").addEventListener("click", exportStatisticsPdf);
byId("statisticsYearSelect").addEventListener("change",event=>{selectedStatisticsYear=event.target.value;renderStatistics();const selected=byId("individualMemberSelect").value;if(selected)renderIndividualStatistics(selected);});
byId("individualMemberSelect").addEventListener("change", event => renderIndividualStatistics(event.target.value));
byId("individualStatisticsPdfButton").addEventListener("click", exportIndividualStatisticsPdf);
byId("loginButton").addEventListener("click", login);
byId("archiveLoginButton").addEventListener("click", loginArchive);
byId("archivePin").addEventListener("keydown", event => { if (event.key === "Enter") loginArchive(); });
byId("cancelArchiveLoginButton").addEventListener("click", () => showView("attendanceView"));
byId("cancelLoginButton").addEventListener("click", cancelAdminLogin);
byId("adminPin").addEventListener("keydown", event => { if (event.key === "Enter") login(); });
byId("saveButton").addEventListener("click", saveAttendance);
byId("roleSaveButton").addEventListener("click", saveAttendance);
byId("backToMembersButton").addEventListener("click", backToMembers);
byId("changeStatusButton").addEventListener("click", backToMembers);

byId("exportResetButton").addEventListener("click", requestCloseProbe);
byId("addMemberButton").addEventListener("click", addMember);
byId("changePinButton").addEventListener("click", changePin);
byId("saveRoleTargetsButton").addEventListener("click", () => {
  if(!requireAdmin("settingsGoalsView"))return;
  const targets = {};
  byId("roleTargetInputs").querySelectorAll("[data-role-target]").forEach(input => {
    targets[input.dataset.roleTarget] = Math.max(0, Math.min(99, Number.parseInt(input.value, 10) || 0));
  });
  saveRoleTargets(targets);
  renderAdmin();
  showToast("Jährliche Funktionsziele wurden gespeichert.");
});
byId("chooseCsvFolderButton").addEventListener("click", chooseCsvFolder);
byId("clearCsvFolderButton").addEventListener("click", clearCsvFolder);
byId("chooseBackupFolderButton").addEventListener("click", chooseBackupFolder);
byId("clearBackupFolderButton").addEventListener("click", clearBackupFolder);
byId("newFirstName").addEventListener("keydown", event => { if (event.key === "Enter") addMember(); });
byId("members").addEventListener("click",event=>{const commit=event.target.closest("[data-commit-member]");if(commit){commitPendingMemberStatuses(commit.dataset.commitMember);return;}const action=event.target.closest("[data-quick-member][data-quick-status]");if(action){event.preventDefault();saveQuickMemberStatus(action.dataset.quickMember,action.dataset.quickStatus);return;}const button=event.target.closest("[data-member]");if(button)chooseMember(button.dataset.member);});
byId("roles").addEventListener("click", event => { const button = event.target.closest("[data-role]"); if (button) chooseRole(button.dataset.role); });
byId("entries").addEventListener("click", event => { const button = event.target.closest("[data-entry]"); if (button) deleteEntry(button.dataset.entry); });
byId("exportCompleteBackupButton").addEventListener("click", exportCompleteBackup);
byId("importCompleteBackupButton").addEventListener("click", () => byId("completeBackupFileInput").click());
byId("completeBackupFileInput").addEventListener("change", event => { const file = event.target.files?.[0]; if (file) importCompleteBackup(file); });
byId("memberAdmin").addEventListener("click", event => {
  const remove = event.target.closest("[data-delete-member]");
  if (remove) deleteMember(remove.dataset.deleteMember);
});

renderSessionType();
renderMembers();
renderRoles();
renderEntries();
renderAdmin();
renderArchive();
updateSelection();
updateProbeWorkflow();
updatePrimaryAction();
ensureProbeTopicDialog();
ensureHistoryView();
ensureHistoryMenu();
ensurePdfFolderControls();
ensureArchiveStorageCenter();
restructureMainViews();
buildSettingsSubpages();
cleanLegacyShell();
setupSinglePageHome();
moveProbeStatusToHeader();
removeTacticsMenuEntry();
ensureStagedHomeFlow();
byId("resetTodayParticipantsButton")?.addEventListener("click", clearToday);
ensureRfidCsvImport();


(async function restoreCsvDirectory() {
  csvDirectoryHandle = await loadDirectoryHandle();
  backupDirectoryHandle = await loadBackupDirectoryHandle();
  pdfDirectoryHandle = await loadPdfDirectoryHandle();
  renderCsvFolderStatus();
  renderBackupFolderStatus();
  renderPdfFolderStatus();
  ensureArchiveStorageCenter();
  window.FFWReportImport?.bind();
  window.FFWReportImport?.updateHint();
})();


/* Sitzungen ohne dauerhaften Gerätespeicher ausdrücklich kennzeichnen. */
if (!safeStorage.persistent) {
  setTimeout(() => showToast("Safari erlaubt hier keine dauerhafte Speicherung. Die Sitzung funktioniert, Daten können nach dem Schließen verloren gehen.", "error"), 700);
}



/* Direkter Start. Persönliche Daten stammen aus dem Gerätespeicher oder Cloudflare. */
setTimeout(()=>{showBreathingClearanceWarnings();showDriverLicenseControlWarnings();},350);


/* Versionsanzeige der Fusszeile verbindlich setzen, auch bei altem HTML-Cache. */
// Einsatzstatistik wird getrennt durch statistics.js dargestellt.
function enforceFooterVersion(){
  const footer=document.querySelector(".app-footer");
  const version=document.querySelector('meta[name="app-version"]')?.content;
  if(footer&&version)footer.textContent="© 2026 Feuerwehr Wasser · Version "+version;
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",enforceFooterVersion,{once:true});
else enforceFooterVersion();

function ensureSafetyInfoHub(){
 let button=byId("safetyInfoButton"),dialog=byId("safetyInfoDialog");
 if(!button){button=document.createElement("button");button.id="safetyInfoButton";button.type="button";button.className="safety-info-button";button.setAttribute("aria-label","Hinweise zu Atemschutz und Führerscheinkontrolle öffnen");button.innerHTML='<span class="safety-info-symbol" aria-hidden="true">i</span><span class="safety-info-label">Nachweise</span><b id="safetyInfoCount">0</b>';button.hidden=true;(byId("appConnectionStatus")||document.body).appendChild(button);}
 if(!dialog){dialog=document.createElement("dialog");dialog.id="safetyInfoDialog";dialog.className="safety-info-dialog";dialog.innerHTML='<form method="dialog"><header><div><small>Sicherheitsinformationen</small><h2>Offene Hinweise</h2></div><button value="cancel" aria-label="Hinweise schließen">×</button></header><div id="safetyInfoContent"></div><footer><button value="cancel" class="primary-button">Schließen</button></footer></form>';document.body.appendChild(dialog);button.onclick=()=>{renderSafetyInfoHub();dialog.showModal?.();};}
 return {button,dialog};
}
function isAtmOrAtgQualified(member){return MemberEvidence.breathingRelevant(member);}
function renderSafetyInfoHub(){
 const date=systemToday(),breathing=members.filter(member=>!member.ageDepartment&&isAtmOrAtgQualified(member)&&["none","expired","soon"].includes(breathingClearanceState(member,date))),drivers=members.filter(member=>["missing","overdue","soon"].includes(driverLicenseControlDue(member,date))),hub=ensureSafetyInfoHub(),count=breathing.length+drivers.length;
 hub.button.hidden=count===0;const badge=byId("safetyInfoCount");if(badge.textContent!==String(count))badge.textContent=String(count);hub.button.classList.toggle("has-critical",breathing.some(m=>["none","expired"].includes(breathingClearanceState(m,date)))||drivers.some(m=>["missing","overdue"].includes(driverLicenseControlDue(m,date))));
 const row=(name,text,state)=>`<li class="safety-${state}"><strong>${escapeHtml(name)}</strong><span>${escapeHtml(text)}</span></li>`;
 const breathingRows=breathing.map(m=>{const state=breathingClearanceState(m,date);return row(nameForTile(m),breathingClearanceSummary(m),state==="none"?"missing":state);}).join("");
 const driverRows=drivers.map(m=>{const state=driverLicenseControlDue(m,date);return row(nameForTile(m),state==="missing"?"Kontrolle fehlt":state==="overdue"?`fällig seit ${driverLicenseDueDate(m)}`:`fällig bis ${driverLicenseDueDate(m)}`,state);}).join("");
 const content=byId("safetyInfoContent"),html=`<section><h3>Atemschutz</h3>${breathingRows?`<ul>${breathingRows}</ul>`:"<p>Keine offenen Hinweise.</p>"}<button type="button" class="outline-button" data-safety-statistics>Details in der Statistik</button></section><section><h3>Führerscheinkontrolle</h3>${driverRows?`<ul>${driverRows}</ul>`:"<p>Keine offenen Hinweise.</p>"}<button type="button" class="outline-button" data-safety-members>Mitglieder verwalten</button></section>`;
 if(content.safetyInfoMarkup===html)return;
 content.innerHTML=html;content.safetyInfoMarkup=html;
 content.querySelector("[data-safety-statistics]").onclick=()=>{hub.dialog.close();showView("settingsStatisticsView");};byId("safetyInfoContent").querySelector("[data-safety-members]").onclick=()=>{hub.dialog.close();showView("settingsMembersView");};
}
function showBreathingClearanceWarnings(){renderSafetyInfoHub();}
function showDriverLicenseControlWarnings(){renderSafetyInfoHub();}

function cleanupTemporaryBlobUiOnStartup(){
  document.querySelectorAll("#operationPdfPreviewDialog,.operation-pdf-preview-dialog,[data-blob-preview]").forEach(node=>{try{node.close?.();}catch(error){}node.remove();});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",cleanupTemporaryBlobUiOnStartup,{once:true});else cleanupTemporaryBlobUiOnStartup();

if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",initCloudSync,{once:true});else initCloudSync();


// Einmalige Bereinigung alter Darstellungspräferenzen.
for(const key of ["darkMode","theme","fw_dark_mode"]){try{localStorage.removeItem(key);}catch{}}

/* Den Offline-Cache auch auf erstmals verwendeten Geräten aktivieren. */
function registerAppServiceWorker(){
  if(!("serviceWorker" in navigator)||!window.isSecureContext)return Promise.resolve(null);
  return navigator.serviceWorker.register(new URL("service-worker.js",document.baseURI).href).catch(error=>{console.warn("Offline-Cache konnte nicht aktiviert werden",error);return null;});
}
if(document.readyState==="complete")registerAppServiceWorker();
else window.addEventListener("load",registerAppServiceWorker,{once:true});

