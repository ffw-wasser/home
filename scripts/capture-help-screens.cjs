// Reproducible screenshots of the real UI. Synthetic data, all remote traffic blocked.
const fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright'),{PDFDocument,rgb}=require('../js/vendor/pdf-lib.min.js');
const consentVersion=require('../js/features/portal/g26-consent.js').version;
const vm=require('node:vm'),regulationsContext=vm.createContext({URL});vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/features/portal/regulations-model.js'),'utf8'),regulationsContext);const regulationItems=regulationsContext.RegulationsModel.defaults();
const root=path.resolve(__dirname,'..'),out=path.join(root,'assets/help/guide');
if(process.argv.includes('--only=h2o-whatsapp-einladung')){require('node:child_process').execFileSync(process.execPath,[path.join(root,'tests/portal-guided-invitation-browser.cjs')],{stdio:'inherit',env:{...process.env,CAPTURE_WHATSAPP_HELP:'1'}});process.exit(0);}
if(process.argv.includes('--only=h2o-start-rueckmeldung')){require('node:child_process').execFileSync(process.execPath,[path.join(root,'tests/review-portal-browser.cjs')],{stdio:'inherit',env:{...process.env,CAPTURE_STARTUP_REPLY_HELP:'1'}});process.exit(0);}
if(process.argv.includes('--only=h2o-brezel')){require('node:child_process').execFileSync(process.execPath,[path.join(root,'tests/review-portal-browser.cjs')],{stdio:'inherit',env:{...process.env,CAPTURE_BREZEL_HELP:'1'}});process.exit(0);}
if(process.argv.includes('--only=h2o-ausbildung')){require('node:child_process').execFileSync(process.execPath,[path.join(root,'tests/portal-training-browser.cjs')],{stdio:'inherit',env:{...process.env,CAPTURE_AUSBILDUNG_HELP:'1'}});process.exit(0);}
if(process.argv.includes('--only=h2o-funk-lernvideos')){require('node:child_process').execFileSync(process.execPath,[path.join(root,'tests/portal-training-browser.cjs')],{stdio:'inherit',env:{...process.env,CAPTURE_FUNK_VIDEOS_HELP:'1'}});process.exit(0);}
if(process.argv.includes('--only=geraetehaus-mitglieder')){require('node:child_process').execFileSync(process.execPath,[path.join(root,'tests/members-editor-browser.cjs')],{stdio:'inherit',env:{...process.env,CAPTURE_MEMBER_TABLET_HELP:'1'}});process.exit(0);}
if(process.argv.includes('--only=geraetehaus-brezel-feuerwerk')){require('node:child_process').execFileSync(process.execPath,[path.join(root,'scripts/check-theater.cjs')],{stdio:'inherit',env:{...process.env,CAPTURE_BREZEL_FIREWORKS_HELP:'1'}});process.exit(0);}
if(process.argv.includes('--only=geraetehaus-brezel-leinwand')){require('node:child_process').execFileSync(process.execPath,[path.join(root,'scripts/check-theater.cjs')],{stdio:'inherit',env:{...process.env,CAPTURE_BREZEL_PROJECTOR_HELP:'1'}});process.exit(0);}
if(process.argv.includes('--only=geraetehaus-brezel')){require('node:child_process').execFileSync(process.execPath,[path.join(root,'scripts/check-theater.cjs')],{stdio:'inherit',env:{...process.env,CAPTURE_BREZEL_DASHBOARD_HELP:'1'}});process.exit(0);}
if(process.argv.includes('--only=theater-admin')){require('node:child_process').execFileSync(process.execPath,[path.join(root,'scripts/check-theater.cjs')],{stdio:'inherit',env:{...process.env,CAPTURE_THEATER_ADMIN_HELP:'1'}});process.exit(0);}
if(process.argv.includes('--only=theater')){require('node:child_process').execFileSync(process.execPath,[path.join(root,'scripts/check-theater.cjs')],{stdio:'inherit',env:{...process.env,CAPTURE_THEATER_HELP:'1'}});process.exit(0);}
if(process.argv.includes('--only=geraetehaus-cloudflare')){require('node:child_process').execFileSync(process.execPath,[path.join(root,'tests/cloud-storage-browser.cjs')],{stdio:'inherit',env:{...process.env,CAPTURE_CLOUD_CONNECTION_HELP:'1'}});process.exit(0);}
if(process.argv.includes('--only=geraetehaus-berichte-download')){require('node:child_process').execFileSync(process.execPath,[path.join(root,'tests/report-download-browser.cjs')],{stdio:'inherit',env:{...process.env,CAPTURE_REPORT_DOWNLOAD_HELP:'1'}});process.exit(0);}
if(process.argv.includes('--only=geraetehaus-kalender')){require('node:child_process').execFileSync(process.execPath,[path.join(root,'tests/attendance-date-regression-browser.cjs')],{stdio:'inherit',env:{...process.env,CAPTURE_CALENDAR_CORRECTION_HELP:'1'}});process.exit(0);}
if(process.argv.includes('--only=geraetehaus-konto,geraetehaus-sicherung')){require('node:child_process').execFileSync(process.execPath,[path.join(root,'tests/drinks-admin-browser.cjs')],{stdio:'inherit',env:{...process.env,CAPTURE_CENTRAL_HELP:'1'}});process.exit(0);}
if(process.argv.includes('--only=h2o-home-anmeldung')){require('node:child_process').execFileSync(process.execPath,[path.join(root,'tests/portal-home-login-browser.cjs')],{stdio:'inherit',env:{...process.env,CAPTURE_HOME_LOGIN_HELP:'1'}});process.exit(0);}
if(process.argv.includes('--only=geraetehaus-abos')){require('node:child_process').execFileSync(process.execPath,[path.join(root,'tests/member-subscriptions-browser.cjs')],{stdio:'inherit',env:{...process.env,CAPTURE_SUBSCRIPTIONS_HELP:'1'}});process.exit(0);}
if(process.argv.includes('--only=geraetehaus-kalender-privat')){require('node:child_process').execFileSync(process.execPath,[path.join(root,'tests/calendar-private-source-browser.cjs')],{stdio:'inherit',env:{...process.env,CAPTURE_PRIVATE_CALENDAR_HELP:'1'}});process.exit(0);}
if(process.argv.includes('--only=geraetehaus-google-gruppen')){require('node:child_process').execFileSync(process.execPath,[path.join(root,'tests/calendar-groups-browser.cjs')],{stdio:'inherit',env:{...process.env,CAPTURE_GOOGLE_GROUP_ACCESS_HELP:'1'}});process.exit(0);}
if(process.argv.includes('--only=h2o-gf-erinnerung')){require('node:child_process').execFileSync(process.execPath,[path.join(root,'tests/calendar-invitations-browser.cjs')],{stdio:'inherit',env:{...process.env,CAPTURE_GF_REMINDER_HELP:'1'}});process.exit(0);}
if(process.argv.includes('--only=terminbesetzung')){
 for(const [file,flag] of [['calendar-groups-browser.cjs','CAPTURE_STAFFING_ADMIN_HELP'],['calendar-invitations-browser.cjs','CAPTURE_STAFFING_MEMBER_HELP']]){
  require('node:child_process').execFileSync(process.execPath,[path.join(root,'tests',file)],{stdio:'inherit',env:{...process.env,[flag]:'1'}});
 }
 process.exit(0);
}
if(process.argv.includes('--only=h2o-termine')){require('node:child_process').execFileSync(process.execPath,[path.join(root,'tests/calendar-invitations-browser.cjs')],{stdio:'inherit',env:{...process.env,CAPTURE_INVITATIONS_TERMS_HELP:'1'}});process.exit(0);}
if(process.argv.includes('--only=h2o-kalenderkonto')){require('node:child_process').execFileSync(process.execPath,[path.join(root,'tests/calendar-invitations-browser.cjs')],{stdio:'inherit',env:{...process.env,CAPTURE_INVITATIONS_HELP:'1'}});process.exit(0);}
if(process.argv.includes('--only=h2o-konto-loeschen')){require('node:child_process').execFileSync(process.execPath,[path.join(root,'tests/password-browser.cjs')],{stdio:'inherit',env:{...process.env,CAPTURE_ACCOUNT_HELP:'1'}});process.exit(0);}
if(process.argv.includes('--only=h2o-konto-sicherheit')){require('node:child_process').execFileSync(process.execPath,[path.join(root,'tests/portal-notifications-browser.cjs')],{stdio:'inherit',env:{...process.env,CAPTURE_NOTIFICATION_HELP:'1'}});process.exit(0);}
if(process.argv.includes('--only=geraetehaus-google-pflege')){require('node:child_process').execFileSync(process.execPath,[path.join(root,'tests/calendar-display-browser.cjs')],{stdio:'inherit',env:{...process.env,CAPTURE_CALENDAR_GUIDE:'1'}});process.exit(0);}
if(process.argv.includes('--only=geraetehaus-google-termin')){require('node:child_process').execFileSync(process.execPath,[path.join(root,'tests/google-calendar-oauth-browser.cjs')],{stdio:'inherit',env:{...process.env,CAPTURE_GOOGLE_EDITOR:'1'}});process.exit(0);}
if(process.argv.includes('--only=geraetehaus-google-verbindung')){require('node:child_process').execFileSync(process.execPath,[path.join(root,'tests/google-calendar-oauth-browser.cjs')],{stdio:'inherit',env:{...process.env,CAPTURE_GOOGLE_HELP:'1'}});process.exit(0);}
(async()=>{const example=await PDFDocument.create();for(let n=1;n<=3;n++){const p=example.addPage([595,842]);p.drawText('FwDV Beispiel',{x:60,y:750,size:28});p.drawText('Beispieldokument fuer die Bildanleitung',{x:60,y:710,size:15});p.drawText('Keine Dienstvorschrift - Seite '+n,{x:60,y:680,size:15});p.drawRectangle({x:60,y:560,width:475,height:4,color:rgb(.15,.35,.3)});p.drawText('Blaettern und Zoomen im H2O Portal',{x:60,y:510,size:18});}const bookBytes=Buffer.from(await example.save());fs.mkdirSync(out,{recursive:true});const browser=await chromium.launch({headless:true});try{
 const page=await browser.newPage({viewport:{width:1366,height:900},serviceWorkers:'block'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const stamp=Date.now(),event={id:'help-probe',title:'Allgemeine Probe · Technische Hilfe',kind:'probe',sessionType:'Probe',attendanceType:'Allgemeine Probe',approved:true,start:Date.parse(new Date(stamp+86400000).toISOString().slice(0,10)+'T18:30:00Z'),end:Date.parse(new Date(stamp+86400000).toISOString().slice(0,10)+'T20:00:00Z'),location:'Gerätehaus Wasser',clothing:'Tagesdienst',status:process.env.PORTAL_PREVIEW_STATUS||'open',version:0};
 await page.route('**/*',route=>{const u=new URL(route.request().url()),file=path.resolve(root,u.pathname.replace(/^\/home\//,''));if(u.origin==='https://ffw-wasser.github.io'&&u.pathname.includes('/assets/regulations/'))return route.fulfill({body:bookBytes,contentType:'application/pdf'});if(u.origin==='https://ffw-wasser.github.io'&&file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});
  if(u.origin==='https://help.example.workers.dev'){if(u.pathname.endsWith('/evidence/overview'))return route.fulfill({json:{items:[],count:0,memberCount:0,servedAt:stamp}});if(u.pathname.endsWith('/regulations/pdf'))return route.fulfill({body:bookBytes,contentType:'application/pdf'});if(u.pathname.endsWith('/regulations'))return route.fulfill({json:{items:regulationItems,version:0}});if(u.pathname.endsWith('/year'))return route.fulfill({json:{year:route.request().postDataJSON().year,configured:true,events:[event]}});return route.fulfill({json:{configured:true,uncertainReplies:true,fetchedAt:stamp,stale:false,leader:false,events:[event,{...event,id:'help-week-extra',title:'Sonderprobe · Gerätekunde',sessionType:'Sonderprobe',start:event.start+2*86400000,end:event.end+2*86400000}],consent:{version:0,granted:false,textVersion:consentVersion},evidence:{version:1,medical:{g262:'2020-12-31',g263:''},breathing:null,driver:null},syncedAt:stamp}});}return route.abort();});
 const only=process.argv.find(arg=>arg.startsWith('--only='))?.slice(7);const previous=JSON.parse(fs.readFileSync(path.join(out,'screens.json'),'utf8'));const sizes=only?previous:{'h2o-whatsapp-einladung':previous['h2o-whatsapp-einladung']};const shot=async(name,selector)=>{if(only&&!only.split(',').includes(name))return;await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));const target=selector?page.locator(selector):page;await target.screenshot({path:path.join(out,name+'.jpg'),type:'jpeg',quality:78,animations:'disabled',...(['geraetehaus-auswertungen','geraetehaus-checkin-qr'].includes(name)?{style:'.header-wrap,.top-nav,#headerProbeSummary{visibility:hidden!important}'}:{})});const box=selector?await target.boundingBox():page.viewportSize();sizes[name]={width:Math.round(box.width),height:Math.round(box.height)};console.log(name);};
 if(only==='geraetehaus-funkausbildung'){await page.goto('https://ffw-wasser.github.io/home/index.html');await page.evaluate(()=>{AppStartup.update({ready:true});AppStartup.update=()=>{};});await page.locator('#appStartup').waitFor({state:'hidden'});await page.evaluate(()=>{adminUnlocked=true;showView('plansView');});await shot('geraetehaus-funkausbildung','section:has(>#training-admin-title)');fs.writeFileSync(path.join(out,'screens.json'),JSON.stringify(sizes,null,2)+'\n');await browser.close();return;}
 await page.goto('https://ffw-wasser.github.io/home/index.html');await page.evaluate(()=>{AppStartup.update({ready:true});AppStartup.update=()=>{};});await page.locator('#appStartup').waitFor({state:'hidden'});
 if(!only||only.split(',').includes('geraetehaus-infos')){await page.evaluate(()=>showView('helpView'));await shot('geraetehaus-infos');await page.evaluate(()=>showView('attendanceView'));}
 await page.evaluate(event=>{members=[{id:'help-a',firstName:'Anna',lastName:'Beispiel',roles:['GF'],committeeMember:true,breathingQualified:true},{id:'help-b',firstName:'Ben',lastName:'Muster',roles:[]},{id:'help-c',firstName:'Clara',lastName:'Beispiel',roles:[]},{id:'help-d',firstName:'Daniel',lastName:'Muster',roles:[]}];safeStorage.setItem(KEYS.members,JSON.stringify(members));oneDriveAdministrationReady=()=>true;oneDriveStateConfirmed=true;oneDriveLocalRevision=oneDriveSyncedRevision;oneDriveStatus('Aktuell','online');oneDriveReadState=async()=>({members});DrinksStore.sourceKey=()=> 'help-source';DrinksCentral.connection=async()=>({origin:'https://help.example.workers.dev',source:'help-source'});DrinksPush.request=async(c,p,data)=>p.endsWith('/year')?{year:data.year,configured:true,fetchedAt:Date.now(),events:[event,{...event,id:'help-machinists',title:'Maschinistenprobe · Fahrzeug- und Pumpenkunde',start:event.start+2*86400000,end:event.end+2*86400000}]}:p.endsWith('/replies')?{event,replies:[]}:{configured:true,events:[event],groups:[],members:[],fetchedAt:Date.now()};return PortalAdmin.refreshAttendance(true);},event);
 await page.evaluate(()=>CalendarSidebar.refresh());await page.locator('#attendanceStartTopic').filter({hasText:'Technische Hilfe'}).waitFor();await page.locator('#calendar-sidebar .calendar-sidebar-event').first().waitFor({state:'attached'});await shot('geraetehaus-start');if(only?.split(',').includes('geraetehaus-kalender')){await page.getByRole('button',{name:'Kalender vergrößern',exact:true}).click();await shot('geraetehaus-kalender');await page.getByRole('button',{name:'Kalender zuklappen',exact:true}).click();}if(!only||only.split(',').includes('geraetehaus-fortsetzen')){await page.locator('#continueToAttendanceButton').click();await page.evaluate(()=>setHomeFlowStage(1));await shot('geraetehaus-fortsetzen');await page.evaluate(()=>{const previous=window.confirm;try{window.confirm=()=>true;discardCurrentAttendanceSession();}finally{window.confirm=previous;}});await page.locator('#attendanceStartTopic').filter({hasText:'Technische Hilfe'}).waitFor();} if(!only||only.split(',').includes('geraetehaus-datenstatus')){
  await page.setViewportSize({width:390,height:780});
  await page.evaluate(()=>{
   renderSafetyInfoHub();
   const request=DrinksPush.request;
   let release;
   const waiting=new Promise(resolve=>release=resolve);
   DrinksPush.request=async(c,path,data)=>{if(path.endsWith('/year'))await waiting;return request(c,path,data);};
   CalendarSidebar.clear();
   const loading=CalendarSidebar.refresh();
   window.finishCalendarFooterExample=async()=>{release();await loading;DrinksPush.request=request;};
  });
  await page.locator('#calendarFooterStatus').filter({hasText:'Kalender wird geladen'}).waitFor();
  await shot('geraetehaus-datenstatus','#appConnectionStatus');
  await page.evaluate(()=>finishCalendarFooterExample());
  await page.setViewportSize({width:1366,height:900});
  if(only==='geraetehaus-datenstatus'){fs.writeFileSync(path.join(out,'screens.json'),JSON.stringify(sizes,null,2)+'\n');if(errors.length)throw Error(errors.join('\n'));return;}
 }
 await page.evaluate(()=>{
  let delivered=false;
  PortalAdmin.checkin=async action=>{
   if(action==='open')return {window:'help-demo'};
   if(action==='close')return {ok:true};
   if(!delivered)pendingMemberStatuses.set('help-c','Entschuldigt');
   const requests=delivered?[]:[{member:'help-receipt',memberId:'help-c'}];
   delivered=true;
   return {code:'00000000-0000-4000-8000-000000000001.123.'+'a'.repeat(43),requests};
  };
 });
 await page.getByRole('button',{name:'Anwesenheit erfassen',exact:true}).click();
 await page.locator('#attendanceQrCode').waitFor();
 await page.evaluate(()=>{saveQuickMemberStatus('help-a','Anwesend');saveQuickMemberStatus('help-b','Entschuldigt');});
 await shot('geraetehaus-anwesenheit','#attendanceSelectionWorkspace .participant-entries-panel');
 await shot('geraetehaus-uebernehmen','#desktopSaveButtonDock');
 let checkinImage='';
 if(!only||only.split(',').some(name=>['geraetehaus-checkin-qr','h2o-checkin-scanner'].includes(name))){
  checkinImage=await page.locator('#attendanceQrCode').evaluate(canvas=>({size:canvas.width,data:Array.from(canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data)}));
  await shot('geraetehaus-checkin-qr','#attendanceSelectionWorkspace .members-panel');
 }
 await page.evaluate(()=>{commitPendingMemberStatuses();window.SmartWorkflow.confirm('Termin abschließen',[['Terminart','Allgemeine Probe'],['Datum',today()],['Thema','Technische Hilfe'],['Ablage','Cloudflare · Berichte / Terminpakete'],['Anwesend','1'],['Absagen','1'],['Als Fehlt exportiert','2']],[],{people:['Beispiel, Clara','Muster, Daniel']});});await page.setViewportSize({width:1366,height:960});await shot('geraetehaus-abschluss');await page.setViewportSize({width:1366,height:900});await page.locator('#smartCompletionDialog [data-smart-cancel]').first().click();
 await page.evaluate(()=>{adminUnlocked=true;resetAdminTimeout();showView('attendanceView');});await page.locator('#menuToggleButton').click();await shot('geraetehaus-verwaltung');await page.locator('#menuToggleButton').click();
 if(only?.split(',').includes('geraetehaus-backlog')){await page.evaluate(()=>{adminUnlocked=true;resetAdminTimeout();showView('settingsBacklogView');});await shot('geraetehaus-backlog');await page.evaluate(()=>showView('settingsDrinksView'));await shot('geraetehaus-getraenkeverwaltung');await page.evaluate(()=>showView('attendanceView'));}
 if(!only||only.split(',').some(name=>['geraetehaus-statistik','geraetehaus-auswertungen','geraetehaus-statistik-pdf'].includes(name))){
  await page.evaluate(()=>{
   window.helpStatisticsOriginal={members,csvArchive,load:window.loadOneDriveHistory};window.loadOneDriveHistory=async()=>true;
   const date=days=>MemberEvidence.day(Date.now()+days*86400000),year=new Date().getFullYear(),as={breathingQualified:true,g263ValidUntil:date(365),ffiValidUntil:date(365),agtInstructionValidUntil:date(365)};
   members=members.map((member,index)=>({...member,...(index<3?as:{}),roles:index===0?['GF','ATF','ATM','WTF']:index===1?['ATF','Melder']:['STF','STM'],...(index===0?{machinistVehicles:['LF'],driverLicenseCheckedOn:date(0)}:{}),...(index===1?{ffiValidUntil:date(20)}:{}),...(index===2?{g263ValidUntil:date(-1)}:{})}));
   csvArchive=Array.from({length:9},(_,index)=>{const type=index===8?'Veranstaltung':index===6?'Unterricht':index===7?'Einsatz':index===4?'Sonderprobe':'Allgemeine Probe',day=year+'-'+String(index+1).padStart(2,'0')+'-10';return {id:'help-stat-'+index,createdAt:day,sessionType:type,topic:index===8?'Sommerfest':'Technische Hilfe',content:CsvEngine.serialize(members.map((member,i)=>[day,'18:00',nameForStorage(member),type,i===3?'Betrifft nicht':i===1&&index%3===0?'Entschuldigt':'Anwesend',i===0?'GF':i===1?'ATF':'STF','Technische Hilfe']))};});
   showView('settingsStatisticsView');
  });
  await page.setViewportSize({width:1280,height:1100});await shot('geraetehaus-statistik');if(!only||only.split(',').includes('geraetehaus-auswertungen')){await page.locator('#statisticsFurtherDetails>summary').click();await page.locator('#statisticsFellowshipDetails>summary').click();await shot('geraetehaus-auswertungen','#statisticsAdditionalTopics');}
  if(only?.split(',').includes('geraetehaus-statistik-pdf')||!only){await page.locator('#statisticsPdfButton').click();await page.locator('#statisticsPdfDialog [data-pdf-status]').filter({hasText:'PDF ist fertig'}).waitFor();await page.setViewportSize({width:390,height:780});await shot('geraetehaus-statistik-pdf','#statisticsPdfDialog');await page.locator('[data-pdf-close]').click();}
  await page.evaluate(()=>{members=helpStatisticsOriginal.members;csvArchive=helpStatisticsOriginal.csvArchive;window.loadOneDriveHistory=helpStatisticsOriginal.load;delete window.helpStatisticsOriginal;showView('attendanceView');});await page.setViewportSize({width:1366,height:900});
 }
 await page.evaluate(async()=>{const policy={schemaVersion:2,id:'help-policy',revision:'help-policy',startedAt:'2026-01-01T00:00:00Z',thresholdCents:1000,awardUnits:150,beerUnits:150,wineUnits:150};DrinksStore.cachedRewards=()=>policy;DrinksStore.rewards=async()=>policy;DrinksStore.cached=id=>DrinksModel.empty(id);DrinksStore.read=async id=>DrinksModel.empty(id);DrinksStore.list=async ids=>ids.map(id=>DrinksModel.empty(id));await Drinks.open();});await shot('geraetehaus-getraenke');
 if(!only||only.split(',').includes('geraetehaus-nachweise')){
  await page.evaluate(stamp=>{
   oneDriveAdministrationReady=()=>true;adminUnlocked=true;resetAdminTimeout();
   const day=offset=>new Date(stamp+offset*86400000).toISOString().slice(0,10),items=[
    {memberId:'help-a',name:'Anna Beispiel',field:'ffi',status:'reported',checkedOn:day(-1),until:day(364),updatedAt:stamp-3600000,confirmedValue:day(-30)},
    {memberId:'help-a',name:'Anna Beispiel',field:'g263',status:'reported',checkedOn:day(-2),until:day(365),updatedAt:stamp-7200000,confirmedValue:day(-20)},
    {memberId:'help-b',name:'Ben Muster',field:'driver',status:'pending',checkedOn:day(-1),until:'',updatedAt:stamp-10800000,confirmedValue:day(-370)}
   ];
   window.helpEvidenceRequest=DrinksPush.request;
   DrinksPush.request=async(c,path,data)=>path.endsWith('/evidence/overview')?{items,count:3,memberCount:2,servedAt:stamp}:helpEvidenceRequest(c,path,data);
   showView('settingsMembersView');
  },stamp);
  await page.locator('.portal-evidence-overview-item').nth(2).waitFor({state:'visible'});
  await shot('geraetehaus-nachweise','#portal-evidence-overview');
  await page.evaluate(()=>{DrinksPush.request=helpEvidenceRequest;delete window.helpEvidenceRequest;showView('attendanceView');});
 }
 if(!only||only.split(',').includes('geraetehaus-h2o-einladung')){
  await page.evaluate(()=>{
   oneDriveAdministrationReady=()=>true;adminUnlocked=true;resetAdminTimeout();
   const record={...DeckelCrypto.create(),memberId:'help-a',revision:'help-invite-revision'};
   DrinksMobile.preparePortalAccess=async()=>record;
   const prior=DrinksPush.request;DrinksPush.request=async(c,p,data)=>p.endsWith('/subscriptions')?{version:1,source:'help-source',checkedAt:Date.now(),members:members.map((m,i)=>({memberId:m.id,pushDevices:i===0?1:0,calendarLastFetchedAt:i===0?Date.now():null}))}:p.endsWith('/identity-ticket')?{code:'d'.repeat(43),expiresAt:Date.now()+600000}:p.endsWith('/evidence/overview')?{items:[],count:0,memberCount:0,servedAt:Date.now()}:prior(c,p,data);
   showView('settingsPortalView');
  });
  await page.locator('#portal-admin-member option').nth(1).waitFor({state:'attached'});await page.locator('#portal-admin-member').selectOption('help-a');
  page.once('dialog',d=>d.accept());await page.locator('#portal-admin-invite').click();await page.locator('#portal-admin-copy').waitFor({state:'visible'});
  await shot('geraetehaus-h2o-einladung','#settingsPortalView');
 }
 await page.goto('https://ffw-wasser.github.io/home/deckel.html');await page.setViewportSize({width:390,height:780});await page.waitForFunction(()=>globalThis.H2OPortal&&globalThis.DeckelReload);await page.locator('#h2oStartup').waitFor({state:'hidden'});if(!only||only.split(',').includes('h2o-start')){await page.evaluate(()=>{window.helpStartupToken=DeckelStartup.begin();DeckelStartup.stage(helpStartupToken,'Die App wird geöffnet …');});await shot('h2o-start');await page.evaluate(()=>DeckelStartup.finish(helpStartupToken));await page.locator('#h2oStartup').waitFor({state:'hidden'});}if(!only||only.split(',').includes('h2o-anmeldung')){await page.setViewportSize({width:390,height:844});await shot('h2o-anmeldung');await page.setViewportSize({width:390,height:780});}if(process.env.PORTAL_REVIEW_OUTPUT){fs.mkdirSync(process.env.PORTAL_REVIEW_OUTPUT,{recursive:true});await page.screenshot({path:path.join(process.env.PORTAL_REVIEW_OUTPUT,'anmeldung.jpg'),type:'jpeg',quality:85});}
 await page.evaluate(()=>{const wizard=document.getElementById('h2o-onboarding');if(wizard?.open)wizard.dispatchEvent(new Event('cancel',{cancelable:true}));});
 if(!only||only.split(',').some(name=>name.startsWith('h2o-install-'))){
  await page.setViewportSize({width:390,height:1000});
  for(const [platform,name] of [['Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile/15E148 Safari/604.1','h2o-install-iphone'],['Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36','h2o-install-android']]){
   await page.evaluate(platform=>{Object.defineProperty(navigator,'userAgent',{configurable:true,value:platform});DeckelInstall.refresh();document.getElementById('installSection').open=true;},platform);
   await shot(name,'#installSection');
  }
  await page.evaluate(()=>{Object.defineProperty(navigator,'userAgent',{configurable:true,value:'Mozilla/5.0 Chrome'});document.getElementById('installSection').open=false;DeckelInstall.refresh();});await page.setViewportSize({width:390,height:780});
 }
 await page.evaluate(async stamp=>{const identity={version:1,alias:'1'.repeat(32),key:'2'.repeat(64),revision:'help',token:'synthetic-session'};H2OIdentity.onboarding=()=>false;H2OIdentity.prepare=async()=>{};H2OIdentity.credentials=()=>identity;H2OIdentity.session=()=>identity;H2OIdentity.setMemberName('Anna Beispiel');DeckelLive.origin='https://help.example.workers.dev';DeckelLive.load=async()=>({});DeckelCrypto.open=async()=>({version:1,balance:450,credit:0,pointUnits:300,thresholdCents:1000,progressCents:500,awardUnits:150,beerUnits:150,wineUnits:150,needed:500,updatedAt:new Date(stamp).toISOString(),bookings:[{type:'drinks',count:1,cents:150,createdAt:new Date(stamp).toISOString()},{type:'drinks',drink:'wine',count:1,cents:300,createdAt:new Date(stamp).toISOString()}],actions:{central:true,origin:'https://help.example.workers.dev',capability:'a'.repeat(43),revision:'help'}});await DeckelReload({checkUpdate:false});DeckelMobile.show(true);DeckelMobile.jump('portal-section');},stamp);
 await page.locator('.portal-agenda-summary').first().waitFor();
 // The startup reply has its own guide image. Leave it via the normal
 // keyboard/back action before capturing the ordinary agenda and scanner.
 const startupReply=page.locator('#portal-start-reply[open]');
 if(await startupReply.isVisible()){await page.keyboard.press('Escape');await startupReply.waitFor({state:'hidden'});}
 await shot('h2o-termine');
 if(!only||only.split(',').includes('h2o-termin-rueckmeldung')){
  const toggle=page.locator('button.portal-agenda-status').first();
  await toggle.click();
  await shot('h2o-termin-rueckmeldung');
  await toggle.click();
 }
 if(checkinImage&&(!only||only.split(',').includes('h2o-checkin-scanner'))){
  await page.evaluate(async source=>{
   const image=await createImageBitmap(new ImageData(new Uint8ClampedArray(source.data),source.size,source.size));
   const canvas=document.createElement('canvas');canvas.width=360;canvas.height=240;
   const context=canvas.getContext('2d');context.fillStyle='#3c5464';context.fillRect(0,0,360,240);context.drawImage(image,80,20,200,200);
   const timer=setInterval(()=>context.drawImage(image,80,20,200,200),100);
   const stream=canvas.captureStream(10);addEventListener('pagehide',()=>clearInterval(timer),{once:true});
   Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>stream}});
   window.jsQR=()=>null;
  },checkinImage);
  await page.locator('#memberCheckinButton').click();
  await page.locator('.portal-checkin-dialog [role=status]').getByText('Halte die Kamera auf den QR-Code am Gerätehaus.').waitFor();
  await shot('h2o-checkin-scanner','.portal-checkin-dialog');
  await page.locator('.portal-checkin-dialog').getByRole('button',{name:'Schließen',exact:true}).click();
 }

 if(!only||only.split(',').includes('h2o-nachweise')){
  const evidenceRoute='https://help.example.workers.dev/portal/evidence';
  await page.route(evidenceRoute,route=>route.fulfill({json:{
   consent:{version:1,granted:true,textVersion:consentVersion},
   evidence:{version:1,medical:{g262:'',g263:'2030-12-31'},breathing:{g263:'2030-12-31',instruction:'2030-10-16',ffi:'2030-09-20'},driver:null},
   syncedAt:stamp
  }}));
  await page.evaluate(async()=>{DeckelMobile.jump('portal-evidence');await H2OPortal.refreshEvidence();});
  await page.locator('.portal-evidence-group > summary').first().waitFor({state:'visible'});await shot('h2o-nachweise');
  await page.unroute(evidenceRoute);
 }
 await page.evaluate(()=>DeckelMobile.jump('account'));await page.locator('#balance').filter({hasText:'4,50'}).waitFor();await shot('h2o-deckel');
 await page.evaluate(()=>DeckelMobile.jump('deckel-more'));await page.locator('[data-portal-tile="more-help"]').scrollIntoViewIfNeeded();await shot('h2o-mehr');await page.evaluate(()=>document.getElementById('deckel-main').scrollTo({top:0,behavior:'instant'}));
 if(!only||only.split(',').includes('h2o-kontakte')){await page.evaluate(()=>{window.helpPriorApi=H2OPortal.api;H2OPortal.api=async (...args)=>args[0]==='contacts'?{contacts:{schemaVersion:1,sourceDate:'2026-10-28',groups:[{id:'c-dienst',title:'C-Dienst',contacts:[{name:'C-Dienst',role:'24/7 erreichbar',mobile:'+49 30 00000000'}]},{title:'Beispielgruppe',contacts:[{name:'Anna Beispiel',role:'Ansprechpartnerin',phone:'030 00000001'}]}]}}:helpPriorApi(...args);DeckelMobile.jump('more-contacts');});await page.locator('#contacts-duty').waitFor({state:'visible'});await shot('h2o-kontakte');await page.evaluate(()=>{H2OPortal.api=helpPriorApi;DeckelMobile.jump('deckel-more');});}

 if(!only||only.split(',').includes('h2o-atemschutz')){
  await page.route('**/portal/gf-breathing',route=>route.fulfill({json:{people:[{name:'Anna Beispiel',status:'check',items:[{label:'G26.3',status:'expired',until:'2020-12-31'}]},{name:'Ben Muster',status:'valid',items:[{label:'G26.3',status:'valid',until:'2030-12-31'}]}],uncertain:[],stale:false,syncedAt:stamp}}));
  await page.evaluate(()=>DeckelMobile.jump('more-breathing'));await page.locator('.gf-breathing-person').first().waitFor();
  const edges=await page.locator('.gf-breathing-person').evaluateAll(items=>items.map(n=>({top:getComputedStyle(n).borderTopWidth,left:getComputedStyle(n).borderLeftWidth})));if(edges.some(e=>e.top!=='1px'||e.left!=='5px'))throw Error('Atemschutzkarten: neutrale Oberkante und seitliche Statusfarbe erwartet');
  await page.setViewportSize({width:390,height:1400});await shot('h2o-atemschutz','#more-breathing');await page.setViewportSize({width:390,height:780});await page.evaluate(()=>DeckelMobile.jump('deckel-more'));
 }
 await page.evaluate(()=>DeckelMobile.jump('more-training'));await shot('h2o-ausbildung');await page.evaluate(()=>DeckelMobile.jump('training-breathing'));await shot('h2o-atemschutz-ausbildung');await page.evaluate(()=>DeckelMobile.jump('breathing-emergency'));await shot('h2o-mayday');await page.evaluate(()=>DeckelMobile.jump('training-competition'));await shot('h2o-wettkampf');await page.evaluate(()=>DeckelMobile.jump('competition-bronze'));await shot('h2o-wettkampf-bronze');await page.evaluate(()=>DeckelMobile.jump('training-radio'));await page.evaluate(()=>DeckelMobile.jump('radio-device'));await shot('h2o-funkgeraet');await page.evaluate(()=>DeckelMobile.jump('deckel-more'));
 if(!only||only.split(',').some(name=>name.startsWith('h2o-dienstvorschriften'))){await page.evaluate(()=>DeckelMobile.jump('more-regulations'));await page.locator('#regulations-status').filter({hasText:'Quelle: Landesfeuerwehrschule'}).waitFor();await shot('h2o-dienstvorschriften');if(!only||only.split(',').includes('h2o-dienstvorschriften-buch')){await page.locator('#regulations-list button').first().click();await page.locator('#regulations-book-map canvas').waitFor();await shot('h2o-dienstvorschriften-buch');await page.locator('#regulations-back').click();}await page.evaluate(()=>DeckelMobile.jump('deckel-more'));}
 if(!only||only.split(',').includes('h2o-aktualisieren')){await page.evaluate(()=>DeckelMobile.jump('more-security'));await page.evaluate(()=>{const main=document.getElementById('deckel-main');main.scrollTop=0;for(const [type,y] of [['touchstart',160],['touchmove',310]]){const event=new Event(type,{bubbles:true,cancelable:true});Object.defineProperty(event,'touches',{value:[{identifier:1,clientX:180,clientY:y}]});main.dispatchEvent(event);}});await shot('h2o-aktualisieren','#deckel-main');await page.evaluate(()=>document.getElementById('deckel-main').dispatchEvent(new Event('touchcancel')));await page.evaluate(()=>DeckelMobile.jump('deckel-more'));}
 let releasePlan,enteredPlan;const capturePlanLoading=!only||only.split(',').includes('h2o-jahresplan-laden');
 const planWaiting=new Promise(resolve=>enteredPlan=resolve);
 if(capturePlanLoading)await page.route('https://help.example.workers.dev/portal/year',async route=>{enteredPlan();await new Promise(resolve=>releasePlan=resolve);return route.fulfill({json:{year:route.request().postDataJSON().year,configured:true,events:[event]}});});
 await page.locator('[data-portal-tile="more-year-plan"]').click();
 if(capturePlanLoading){await planWaiting;await shot('h2o-jahresplan-laden','#portal-page-more-year-plan');releasePlan();}
 await page.waitForFunction(()=>!document.getElementById('year-plan-print').disabled);await shot('h2o-jahresplan');await page.locator('#year-plan-print').click();await page.locator('#year-plan-pdf-dialog canvas').waitFor();await page.locator('#year-plan-pdf-dialog').getByRole('button',{name:'Schließen',exact:true}).click();
 if(!only||only.split(',').includes('h2o-fussball')){
  const year=new Date(stamp).getFullYear()-(new Date(stamp).getMonth()<6?1:0),team1={teamId:1,teamName:'FC Beispielstadt'},team2={teamId:2,teamName:'Sportfreunde Musterhausen'},match=(id,hours,finished=false)=>({matchID:id,matchDateTimeUTC:new Date(stamp+hours*3600000).toISOString(),team1,team2,matchIsFinished:finished,group:{groupOrderID:1,groupName:'1. Runde'},matchResults:finished?[{resultTypeID:2,pointsTeam1:2,pointsTeam2:1}]:[],goals:[]});
  await page.route('https://api.openligadb.de/**',route=>{const u=new URL(route.request().url());let data=[];if(u.pathname.includes('getbltable'))data=Array.from({length:18},(_,i)=>({teamInfoId:i+1,teamName:i===0?team1.teamName:'Testverein '+(i+1),points:30-i,matches:8,goalDiff:18-i}));else if(u.pathname.includes('getavailableleagues'))data=[{leagueId:1,leagueShortcut:'dfb',leagueSeason:String(year),leagueName:'DFB Pokal '+year+'/'+(year+1),sport:{sportId:1}}];else if(u.pathname.includes('/dfb/'))data=[match(901,24)];else if(u.pathname.includes('/bl1/'))data=[match(902,-48,true),match(903,72)];return route.fulfill({json:data});});
  await page.evaluate(()=>DeckelMobile.jump('more-bundesliga'));await page.locator('#bundesliga-favorite option[value="1"]').waitFor({state:'attached'});await page.locator('#bundesliga-refresh:enabled').waitFor();await page.locator('#bundesliga-favorite').selectOption('1');await page.locator('#bundesliga-club .bundesliga-match').first().waitFor();await page.locator('#bundesliga-club').getByText(/DFB-Pokal: 1 Spiele gemeldet/).waitFor({state:'attached'});await page.locator('#bundesliga-refresh:enabled').waitFor();await page.locator('#bundesliga-tab-matchday').click();await page.setViewportSize({width:768,height:1050});await page.evaluate(()=>document.getElementById('deckel-main').scrollTo({top:0,behavior:'instant'}));await shot('h2o-fussball');
 }
 // Optional whole-portal visual review; synthetic fixtures and blocked external traffic.
 if(process.env.PORTAL_REVIEW_OUTPUT){
  const reviewRoot=process.env.PORTAL_REVIEW_OUTPUT;
  const capture=async name=>{await page.evaluate(()=>document.getElementById('deckel-main').scrollTo({top:0,behavior:'instant'}));await page.screenshot({path:path.join(reviewRoot,name+'.jpg'),type:'jpeg',quality:85,animations:'disabled'});};
  const reviewEvents=[{...event,title:'Sonderprobe GF + Ausschuss',sessionType:'Sonderprobe',status:'yes'},{...event,id:'help-later',title:'Probe',status:'open',start:stamp+172800000,end:stamp+176400000}];
  const evidence={version:1,medical:{g262:'2020-12-31',g263:''},breathing:null,driver:null};
  const overview={event:reviewEvents[0],functionsVersion:2,members:[{id:'help-a',name:'Anna Beispiel',status:'yes',functions:['GF']},{id:'help-b',name:'Ben Muster',status:'open'}]};
  const people=[{name:'Anna Beispiel',status:'check',items:[{label:'G26.3',status:'expired',until:'2020-12-31'}]},{name:'Ben Muster',status:'valid',items:[{label:'G26.3',status:'valid',until:'2030-12-31'}]}];
  const catalog={id:'review-theater',title:'Theaterabend',version:1,items:[{id:'beer',name:'Bier · Flasche · 0,5 l',category:'Getränke',cents:150,active:true},{id:'water',name:'Mineralwasser · Flasche · 0,5 l',category:'Getränke',cents:150,active:true},{id:'food',name:'Belegtes Brötchen',category:'Essen',cents:300,active:true}]};
  let empty=false;
  await page.route('https://help.example.workers.dev/**',route=>{const u=new URL(route.request().url());
   if(u.pathname.endsWith('/regulations'))return route.fulfill({json:{items:regulationItems,version:0}});
   if(u.pathname.endsWith('/overview'))return route.fulfill({json:overview});
   if(u.pathname.endsWith('/contacts'))return route.fulfill({json:{contacts:{syncedAt:stamp,groups:[{title:'Hauptamtliche Ansprechpartner',email:'feuerwehr@example.test',contacts:[{name:'Anna Beispiel',role:'Hauptamtliche Kraft',phone:'07641 000000',email:'anna@example.test'}]}]}}});
   if(u.pathname.endsWith('/gf-breathing'))return route.fulfill({json:{people,uncertain:[],stale:false,syncedAt:stamp}});
   if(u.pathname.endsWith('/theater/events'))return route.fulfill({json:{events:[catalog]}});
   if(u.pathname.endsWith('/hydrants/info'))return route.fulfill({status:404,json:{error:'Beispielplan noch nicht bereitgestellt.'}});
   if(u.pathname.endsWith('/solo-status'))return route.fulfill({json:{version:1,month:'2026-10',awardUnits:300,policyRevision:'review',game:null}});
   if(u.pathname.endsWith('/categories'))return route.fulfill({json:{categories:[{name:'Technik',counts:{TM:8,TF:8,GF:8}}]}});
   return route.fulfill({json:{configured:true,uncertainReplies:true,fetchedAt:stamp,stale:false,leader:true,events:empty?[]:reviewEvents,consent:{version:0,granted:false,textVersion:consentVersion},evidence,syncedAt:stamp}});
  });
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(async()=>{DeckelDevice.readChallenge=async()=>null;await DeckelChallenge.render({actions:{central:true,origin:'https://help.example.workers.dev',revision:'help',capability:'a'.repeat(43),challengeSoloVersion:1,challengeLevel:'TM'}});});
  for(const [target,name] of [['portal-section','termine'],['portal-evidence','status'],['account','deckel'],['more-training','ausbildung'],['training-competition','wettkampf'],['training-breathing','atemschutz-ausbildung'],['breathing-basics','atemschutz-grundlagen'],['breathing-emergency','atemschutz-mayday'],['deckel-more','mehr'],['more-security','konto'],['more-breathing','atemschutz'],['more-regulations','dienstvorschriften'],['more-water','elz'],['more-contacts','kontakte'],['more-help','hilfe'],['more-hydrants','hydranten'],['theater-phone-section','theater']]){
   await page.evaluate(id=>DeckelMobile.jump(id),target);
   if(target==='portal-section')await page.locator('.portal-agenda-topic').first().filter({hasText:'GF + Ausschuss'}).waitFor();
   if(target==='more-breathing')await page.locator('.gf-breathing-person').first().waitFor();
   if(target==='more-contacts')await page.locator('.contacts-person').first().waitFor();
   if(target==='theater-phone-section')await page.locator('#theater-phone-items button').first().waitFor();
   await capture(name);
  }
  page.once('dialog',dialog=>dialog.accept());await page.evaluate(()=>DeckelMobile.jump('portal-section'));await page.locator('button.portal-agenda-confirmed').first().click();await page.locator('.portal-overview-dialog').getByText('Anna Beispiel',{exact:false}).waitFor();await capture('rueckmeldungen');await page.locator('.portal-overview-close').click();
  empty=true;await page.evaluate(()=>H2OPortal.render({actions:{central:true,origin:'https://help.example.workers.dev',capability:'a'.repeat(43),revision:'help'}}));await capture('termine-leer');
  for(const width of [320,768]){await page.setViewportSize({width,height:900});for(const target of ['portal-evidence','account','more-training','deckel-more','more-security']){await page.evaluate(id=>DeckelMobile.jump(id),target);await capture(target+'-'+width);}}
  await page.evaluate(()=>DeckelMobile.jump('deckel-more'));await page.locator('#portal-layout-open').click();
  for(const id of ['portal-section','portal-evidence','account','more-training','more-year-plan','more-breathing','more-hydrants','more-security']){await page.locator('#portal-layout-item').selectOption(id);await page.locator('#portal-layout-transfer').click();}
  await page.locator('#portal-layout-close').click();await page.evaluate(()=>DeckelMobile.jump('more-breathing'));
  for(const width of [320,390]){await page.setViewportSize({width,height:900});await capture('navigation-kurznamen-'+width);}
 }
 fs.writeFileSync(path.join(out,'screens.json'),JSON.stringify(sizes,null,2)+'\n');if(errors.length)throw Error(errors.join('\n'));
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});

