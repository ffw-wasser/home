// Real local UI, synthetic people, no production services.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright'),root=path.resolve(__dirname,'..');
(async()=>{const browser=await chromium.launch({headless:true});try{const page=await browser.newPage({viewport:{width:1024,height:900},serviceWorkers:'block'});page.setDefaultTimeout(8000);await page.route('**/*',route=>{const u=new URL(route.request().url()),file=path.resolve(root,u.pathname.replace(/^\/home\//,''));return u.origin==='https://ffw-wasser.github.io'&&file.startsWith(root+path.sep)&&fs.existsSync(file)?route.fulfill({path:file}):route.abort();});await page.goto('https://ffw-wasser.github.io/home/index.html');await page.evaluate(()=>{AppStartup.update({ready:true});AppStartup.update=()=>{};});await page.locator('#appStartup').waitFor({state:'hidden'});
 await page.evaluate(()=>{members=[{id:'test-a',lastName:'Beispiel',firstName:'Anna',roles:[]},{id:'test-b',lastName:'Muster',firstName:'Bert',roles:[]}];entries=[];currentOperationId='';currentSessionId='';sessionType='Sonderprobe';currentProbeDate='2026-11-11';startAttendanceSession();window.PortalAdmin.selectedDate=()=>null;window.PortalAdmin.selectedEvent=()=>null;setHomeFlowStage(2);showView('attendanceView');renderSessionType();renderMembers();renderEntries();});
 await page.locator('[data-quick-member="test-a"][data-quick-status="Anwesend"]').click();await page.evaluate(()=>commitPendingMemberStatuses());await page.locator('[data-quick-member="test-b"][data-quick-status="Anwesend"]').click();
 await page.locator('#attendanceOptions>summary').click();await page.locator('#probeDateInput').fill('2026-11-10');await page.locator('#probeDateInput').press('Tab');
 const state=await page.evaluate(()=>({date:today(),rows:todayEntries().map(e=>({id:e.sessionId,date:e.date,status:e.status})),errors:validateProbeBeforeFinish().errors,id:currentSessionId}));assert.equal(state.date,'2026-11-10');assert.equal(state.rows.length,1);assert.equal(state.rows[0].date,state.date);assert.equal(state.rows[0].id,state.id);assert.deepEqual(state.errors,[]);
 await page.evaluate(()=>{sessionType='Unterricht';renderRoles();renderMembers();});assert.equal(await page.locator('[data-quick-member="test-b"][data-quick-status="Betrifft nicht"]').count(),1);await page.locator('[data-quick-member="test-b"][data-quick-status="Betrifft nicht"]').click();await page.evaluate(()=>commitPendingMemberStatuses());assert.equal(await page.evaluate(()=>todayEntries().find(e=>e.storedName==='Muster, Bert')?.status),'Betrifft nicht');
 await page.evaluate(()=>{sessionType='Veranstaltung';renderRoles();});assert.match(await page.locator('#stage2StatusLegend').textContent(),/Betrifft nicht/);await page.goto('https://ffw-wasser.github.io/home/deckel.html');await page.locator('#h2oStartup').waitFor({state:'hidden'});await page.keyboard.press('Escape');await page.evaluate(()=>{window.planYears=[];H2OPortal.hasAccess=()=>true;H2OPortal.api=async(path,data)=>{planYears.push(data.year);return {year:data.year,configured:true,events:[],fetchedAt:Date.now()}};DeckelMobile.show(true);DeckelMobile.jump('more-year-plan');});await page.locator('#year-plan-print').waitFor({state:'visible'});assert.equal(await page.locator('#year-plan-pdf-dialog[open]').count(),0);await page.locator('#year-plan-year').fill('2025');await page.locator('#year-plan-year').press('Tab');await page.locator('#year-plan-heading-year').filter({hasText:'2025'}).waitFor();assert.equal(await page.evaluate(()=>planYears.at(-1)),2025);
 await page.goto('https://ffw-wasser.github.io/home/index.html');await page.evaluate(()=>{AppStartup.update({ready:true});AppStartup.update=()=>{};});await page.locator('#appStartup').waitFor({state:'hidden'});
 await page.evaluate(()=>{Date.now=()=>Date.parse('2026-11-01T12:00:00Z');currentOperationId='';currentSessionId='';safeStorage.setItem('fw_v1_current_session_id','');entries=[];pendingMemberStatuses.clear();window.oneDriveAdministrationReady=()=>true;window.loadOneDriveHistory=async()=>{csvArchive=[];return true;};DrinksStore.sourceKey=()=> 'retro-source';DrinksCentral.connection=async()=>({source:'retro-source'});const event={id:'retro-event',title:'Rückwirkender Testunterricht',start:Date.parse('2026-10-31T18:00Z'),end:Date.parse('2026-10-31T19:00Z'),kind:'probe',attendanceType:'Unterricht',approved:true};DrinksPush.request=async(c,path,data)=>path.endsWith('/replies')?{event,replies:[],stale:false}:{year:data.year,configured:true,stale:false,events:[event],fetchedAt:Date.now()};showView('attendanceView');setHomeFlowStage(1);CalendarSidebar.clear();CalendarSidebar.refresh();});
 await page.getByRole('button',{name:'Vorheriger Monat',exact:true}).click();const retro=page.locator('[data-calendar-event="retro-event"]');await page.waitForFunction(()=>document.querySelector('[data-calendar-event="retro-event"]')?.classList.contains('is-past-unrecorded'));assert.match(await retro.getAttribute('class'),/is-past-unrecorded/);assert.equal(await retro.locator('.calendar-past-status').innerText(),'Erfassung offen · Nachtragen');await retro.click();assert.equal(await page.evaluate(()=>sessionType),'Unterricht');assert.equal(await page.evaluate(()=>today()),'2026-10-31');assert.equal(await page.evaluate(()=>PortalAdmin.selectedEvent()?.id),'retro-event','real calendar selection remains linked');assert.ok(await page.evaluate(()=>currentSessionId));assert.equal(await page.locator('#attendanceView').evaluate(n=>n.classList.contains('workflow-stage-2')),true);
 // Exercise the shared PIN screen and resume through the real login handler.
 await page.goto('https://ffw-wasser.github.io/home/index.html');await page.evaluate(()=>{AppStartup.update({ready:true});AppStartup.update=()=>{};});await page.locator('#appStartup').waitFor({state:'hidden'});
 await page.evaluate(()=>{
  Date.now=()=>Date.parse('2026-11-11T12:00:00Z');currentOperationId='';currentSessionId='';safeStorage.setItem('fw_v1_current_session_id','');currentProbeDate='2026-11-11';pendingSessionType='';entries=[];pendingMemberStatuses.clear();
  window.oneDriveAdministrationReady=()=>true;window.oneDriveSignedIn=()=>true;DrinksStore.sourceKey=()=> 'correction-test-source';DrinksCentral.connection=async()=>({source:'correction-test-source'});
  window.correctionLoads=0;window.correctedReports=[];window.adminPin=()=> 'synthetic-test-pin';
  const completed={id:'completed-test',title:'Funkübung',start:Date.parse('2026-11-10T18:00Z'),end:Date.parse('2026-11-10T19:00Z'),completedAt:Date.now()-86400000,kind:'probe',sessionType:'Sonderprobe',attendanceType:'Sonderprobe',approved:true};
  const open={...completed,id:'open-test',title:'Unterricht · Erfassung offen',attendanceType:'Unterricht',completedAt:null,start:Date.parse('2026-11-09T18:00Z'),end:Date.parse('2026-11-09T19:00Z')};
  window.loadOneDriveHistory=async()=>{correctionLoads++;csvArchive=[{id:'original-test-report',calendarEventId:completed.id,calendarEventStart:completed.start}];return true;};
  window.correctArchiveItem=id=>correctedReports.push(id);
  DrinksPush.request=async(c,path,data)=>({year:data?.year,configured:true,stale:false,events:[open,completed],fetchedAt:Date.now()});
  adminUnlocked=false;showView('attendanceView');setHomeFlowStage(1);CalendarSidebar.clear();CalendarSidebar.refresh();
 });
 const completed=page.locator('[data-calendar-event="completed-test"]');await completed.waitFor();assert.equal(await completed.locator('.calendar-past-status').count(),0);
 if(process.env.CAPTURE_CALENDAR_CORRECTION_HELP){
  await page.setViewportSize({width:1366,height:900});await page.getByRole('button',{name:'Kalender vergrößern',exact:true}).click();
  await page.locator('[data-calendar-event="open-test"]').scrollIntoViewIfNeeded();
  await page.screenshot({path:path.join(root,'assets/help/guide/geraetehaus-kalender.jpg'),type:'jpeg',quality:78,animations:'disabled'});
 }
 // The calendar verifies the archive in the background before enabling retroactive capture.
 // Count only additional reads triggered by the protected correction action.
 await page.waitForFunction(()=>document.querySelector('[data-calendar-event="open-test"]')?.classList.contains('is-past-unrecorded'));
 const beforeCorrectionLoads=await page.evaluate(()=>correctionLoads);
 await completed.click();await page.locator('#adminLoginView').waitFor({state:'visible'});assert.equal(await page.evaluate(()=>correctionLoads),beforeCorrectionLoads);
 await page.locator('#adminPin').fill('wrong-synthetic-pin');await page.locator('#loginButton').click();await page.locator('#pinError').waitFor({state:'visible'});assert.equal(await page.evaluate(()=>correctionLoads),beforeCorrectionLoads);
 await page.locator('#cancelLoginButton').click();await page.locator('#attendanceView').waitFor({state:'visible'});assert.equal(await page.evaluate(()=>pendingCalendarCorrection),null);
 await completed.click();await page.locator('#adminPin').fill('synthetic-test-pin');await page.locator('#loginButton').click();
 await page.waitForFunction(()=>correctedReports.length===1);assert.deepEqual(await page.evaluate(()=>correctedReports),['original-test-report']);assert.equal(await page.evaluate(()=>correctionLoads),beforeCorrectionLoads+1);
 // The rendered participant grid and correction editor share the calendar group scope.
 await page.goto('https://ffw-wasser.github.io/home/index.html');await page.evaluate(()=>{AppStartup.update({ready:true});AppStartup.update=()=>{};});await page.locator('#appStartup').waitFor({state:'hidden'});
 await page.evaluate(()=>{
  oneDriveAdministrationReady=()=>true;oneDriveSignedIn=()=>true;oneDriveStateConfirmed=true;adminUnlocked=true;resetAdminTimeout();currentOperationId='';currentSessionId='synthetic-group-session';sessionType='Unterricht';entries=[];pendingMemberStatuses.clear();chosenMemberIds.clear();chosenRole='Anwesend';
  members=[{id:'team',firstName:'Anna',lastName:'Gruppe',roles:[]},{id:'outside',firstName:'Bea',lastName:'Andere',roles:[]},{id:'extra',firstName:'Clara',lastName:'Gruppe',roles:[]}];window.testGroup={recipientIds:['team']};PortalAdmin.attendanceAudience=()=>testGroup;setHomeFlowStage(2);renderMembers();
 });
 assert.equal(await page.locator('#members [data-quick-status="Anwesend"]').count(),1);assert.equal(await page.locator('#members [data-quick-member="team"][data-quick-status="Anwesend"]').count(),1);assert.equal(await page.locator('#members [data-quick-member="outside"]').count(),0);
 await page.evaluate(()=>{testGroup={recipientIds:[]};renderMembers();});assert.equal(await page.locator('#members [data-quick-member]').count(),0);
 await page.evaluate(()=>{testGroup={pending:true};renderMembers();});assert.match(await page.locator('#members').innerText(),/Gruppenzuordnung/);assert.equal(await page.locator('#members [data-quick-member]').count(),0);
 await page.evaluate(()=>{testGroup={recipientIds:['team']};renderMembers();});
 if(process.env.CAPTURE_CALENDAR_CORRECTION_HELP){const target=page.locator('#attendanceSelectionWorkspace .members-panel');await target.screenshot({path:path.join(root,'assets/help/guide/geraetehaus-anwesenheit.jpg'),type:'jpeg',quality:78,animations:'disabled'});const box=await target.boundingBox(),meta=path.join(root,'assets/help/guide/screens.json'),sizes=JSON.parse(fs.readFileSync(meta,'utf8'));sizes['geraetehaus-anwesenheit']={width:Math.round(box.width),height:Math.round(box.height)};fs.writeFileSync(meta,JSON.stringify(sizes,null,2)+'\n');}
 await page.evaluate(()=>{
  csvArchive=[{id:'synthetic-group-report',sessionType:'Sonderprobe',topic:'Gruppenübung',content:'Datum;Uhrzeit;Name;Terminart;Status;Funktion / Status;Thema\n'+members.slice(0,2).map((m,i)=>'2026-11-10;18:00;'+nameForStorage(m)+';Sonderprobe;'+(i?'Fehlt':'Anwesend')+';;Gruppenübung').join('\n')}];
  correctArchiveItem('synthetic-group-report',{audience:{recipientIds:['team','extra']}});
 });
 assert.equal(await page.locator('#archiveCorrectionList .archive-correction-person:visible').count(),1);assert.equal(await page.locator('#archiveCorrectionList .archive-correction-person').count(),2,'existing outside-group row stays in the report');assert.equal(await page.locator('#archiveCorrectionAddPerson option').count(),2);assert.equal(await page.locator('#archiveCorrectionAddPerson option').last().innerText(),await page.evaluate(()=>nameForTile(members[2])));
 // The iPad keyboard shrinks and offsets the visual viewport while the topic is edited.
 await page.evaluate(()=>byId('archiveCorrectionDialog').close());
 for(const [width,visibleHeight,offset] of [[320,260,32],[768,360,48],[1024,310,36]]){
  await page.setViewportSize({width,height:820});
  await page.evaluate(({visibleHeight,offset})=>{
   Object.defineProperty(visualViewport,'height',{configurable:true,value:visibleHeight});
   Object.defineProperty(visualViewport,'offsetTop',{configurable:true,value:offset});
   openProbeTopicDialog();
   visualViewport.dispatchEvent(new Event('resize'));
  },{visibleHeight,offset});
  await page.locator('#probeTopicInput').fill('Gerätekunde');
  const dialog=page.locator('#probeTopicDialog'),button=dialog.getByRole('button',{name:'Weiter zum Abschluss'});
  assert.equal(await button.evaluate(el=>{
   const rect=el.getBoundingClientRect();
   return rect.top>=visualViewport.offsetTop&&rect.bottom<=visualViewport.offsetTop+visualViewport.height;
  }),true,'completion action stays above the keyboard at '+width);
  assert.equal(await dialog.locator('.probe-topic-fields').evaluate(el=>getComputedStyle(el).overflowY),'auto');
  await dialog.evaluate(el=>el.close());
 }
 await page.evaluate(()=>{delete visualViewport.height;delete visualViewport.offsetTop;});
 console.log('PASS participants-first date change preserves session and completion, Unterricht supports not applicable, Veranstaltung uses attendance statuses.');
 }finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
