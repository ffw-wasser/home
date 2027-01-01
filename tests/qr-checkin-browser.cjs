const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const code='00000000-0000-4000-8000-000000000001.123.'+'x'.repeat(43);
const qrUrl='https://ffw-wasser.github.io/home/deckel.html#checkin='+code;
(async()=>{const browser=await chromium.launch({headless:true});try{
 const page=await browser.newPage({viewport:{width:1024,height:850},serviceWorkers:'block'}),errors=[];
 const root=path.resolve(__dirname,'..');
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',route=>{
  const url=new URL(route.request().url()),file=path.resolve(root,url.pathname.replace(/^\/home\//,''));
  if(url.origin==='https://ffw-wasser.github.io'&&file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});
  return route.abort();
 });
 await page.goto('https://ffw-wasser.github.io/home/index.html');
 await page.evaluate(()=>{AppStartup.update({ready:true});AppStartup.update=()=>{};});
 await page.locator('#appStartup').waitFor({state:'hidden'});
 await page.evaluate(qrCode=>{
  showView('attendanceView');
  members=[{id:'qa-a',firstName:'Anna',lastName:'Beispiel'},{id:'qa-b',firstName:'Ben',lastName:'Muster'},{id:'qa-c',firstName:'Clara',lastName:'Muster'},{id:'qa-d',firstName:'David',lastName:'Nicht eingeladen'},{id:'qa-e',firstName:'Eva',lastName:'Beispiel'},{id:'qa-f',firstName:'Frida',lastName:'Muster'}];
  entries=[];currentOperationId='';currentSessionId='qa-termin';sessionType='Unterricht';
  const absence=attendanceEntry(members[0],'Entschuldigt','10:00');
  const other=attendanceEntry(members[4],'Betrifft nicht','10:00');
  entries=[absence,other];window.qaSavedIds=[absence.id,other.id];
  pendingMemberStatuses.set('qa-b','Entschuldigt');
  oneDriveAdministrationReady=()=>true;saveEntries=()=>{};
  window.qaReceipt=[];window.qaClosed=false;window.qaCameraCalls=0;window.qaOpens=0;window.qaAudiencePending=true;window.qaDelivered=false;
  PortalAdmin.attendanceAudience=()=>qaAudiencePending?{pending:true}:{recipientIds:['qa-a','qa-b','qa-c','qa-e','qa-f']};
  Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:()=>{qaCameraCalls++;throw Error('unexpected camera');}}});
  PortalAdmin.checkin=async(action,data)=>{
   if(action==='open'){qaOpens++;return {window:'qa-window'};}
   if(action==='close'){qaClosed=true;return {ok:true};}
   if(data.receipts.length)qaReceipt=data.receipts;
   const requests=qaDelivered?[]:[{member:'receipt-b',memberId:'qa-b'},{member:'receipt-d',memberId:'qa-d'},{member:'receipt-e',memberId:'qa-e'},{member:'receipt-a',memberId:'qa-a'}];
   qaDelivered=true;
   return {code:qrCode,requests};
  };
 },code);
 assert.equal(await page.evaluate(()=>qaOpens),0,'the start page does not expose a code');
 await page.evaluate(()=>{setHomeFlowStage(2);renderMembers();});
 const canvas=page.locator('#attendanceQrCode');
 await canvas.waitFor();
 assert.equal(await page.evaluate(()=>qaAudiencePending),true,'physical check-in does not wait for RSVP data');
 await page.evaluate(()=>{qaAudiencePending=false;renderMembers();});
 const [qrBounds,manualBounds]=await Promise.all([
  page.locator('#attendanceQrPanel').boundingBox(),
  page.locator('#members').boundingBox()
 ]);
 assert.ok(qrBounds.x+qrBounds.width<=manualBounds.x,'tablet QR and manual attendance sit side by side');
 assert.equal(await page.locator('#attendanceQrPanel').evaluate(n=>n.matches(':modal')),false);
 for(const width of [1024,1366]){
  await page.setViewportSize({width,height:850});
  assert.ok(await page.locator('.attendance-manual .member-status-action').evaluateAll(buttons=>buttons.every(button=>{
   const card=button.closest('.member-direct-card').getBoundingClientRect(),rect=button.getBoundingClientRect();
   return rect.left>=card.left&&rect.right<=card.right;
  })),'manual status buttons fit within each member card while QR is open');
 }
 const pixels=await canvas.evaluate(c=>({size:c.width,data:[...c.getContext('2d').getImageData(0,0,c.width,c.height).data]}));
 assert.equal(require('jsqr')(new Uint8ClampedArray(pixels.data),pixels.size,pixels.size).data,qrUrl);
 assert.equal(await page.locator('video').count(),0);
 assert.equal(await page.evaluate(()=>qaCameraCalls),0);
 await page.waitForFunction(()=>qaReceipt.length===4);
 const attendance=await page.evaluate(()=>entries.map(({status,role,sessionId,source})=>({status,role,sessionId,source})));
 assert.deepEqual(attendance,Array(4).fill({status:'Anwesend',role:'Unterricht',sessionId:'qa-termin',source:'QR-Check-in'}));
 assert.deepEqual(await page.evaluate(()=>qaReceipt.map(r=>r.state)),Array(4).fill('recorded'));
 assert.equal(await page.evaluate(()=>pendingMemberStatuses.has('qa-b')),false);
 assert.deepEqual(await page.evaluate(()=>[entries[0].id,entries[1].id]),await page.evaluate(()=>qaSavedIds),'stored absences are replaced without duplicates');
 assert.equal(await page.locator('#attendanceQrNames li').count(),3);
 assert.match(await page.locator('#attendanceQrNames').innerText(),/Anna/);
 assert.equal(await page.locator('#attendanceQrCount').innerText(),'4 per QR erfasst');
 assert.match(await page.locator('#entries tr').first().innerText(),/Anna/);
 assert.equal(await page.locator('#todayCount').textContent(),'4');
 assert.equal(await page.locator('#excusedCount').textContent(),'0');
 assert.equal(await page.getByText('manuell prüfen').count(),0);
 for(const [width,scale] of [[320,100],[390,200],[1024,100]]){
  await page.setViewportSize({width,height:850});
  await page.evaluate(scale=>document.documentElement.style.fontSize=scale+'%',scale);
  const table=page.locator('.participant-entries-panel .table-wrap');
  assert.equal(await table.evaluate(el=>el.scrollWidth>el.clientWidth+1),false,'attendance fits '+width+'/'+scale);
  const person=table.locator('tbody tr').first();
  assert.match(await person.getByRole('button',{name:/Status ändern für Anna|Status ändern für Beispiel/}).getAttribute('aria-label'),/Anna/);
  if(width<760)assert.match(await person.locator('.entry-mobile-meta').innerText(),/Anwesend/);
 }
 await page.evaluate(()=>document.documentElement.style.fontSize='');
 assert.equal(await page.evaluate(()=>qaOpens),1);
 await page.locator('[data-quick-member="qa-c"][data-quick-status="Anwesend"]').click();
 await page.locator('[data-quick-member="qa-f"][data-quick-status="Entschuldigt"]').click();
 assert.equal(await canvas.isVisible(),true,'manual selection leaves the QR active');
 await page.getByRole('button',{name:/Übernehmen:.*Clara/}).click();
 assert.equal(await page.evaluate(()=>entries.length),5);
 assert.equal(await page.evaluate(()=>pendingMemberStatuses.has('qa-c')),false);
 assert.equal(await page.evaluate(()=>pendingMemberStatuses.get('qa-f')),'Entschuldigt');
 assert.match(await page.locator('#entries tr').first().innerText(),/Clara/);
 await page.locator('#saveButton').click();
 assert.equal(await page.evaluate(()=>entries.length),6);
 assert.equal(await page.locator('#attendanceQrCount').innerText(),'4 per QR erfasst');
 await page.evaluate(()=>showView('helpView'));await page.waitForFunction(()=>qaClosed);
 assert.equal(await canvas.isVisible(),false);
 await page.evaluate(()=>showView('attendanceView'));await canvas.waitFor();
 assert.equal(await page.evaluate(()=>qaOpens),2);
 assert.match(await page.locator('#attendanceQrNames').innerText(),/Anna/);
 await page.evaluate(()=>setHomeFlowStage(1));
 assert.equal(await canvas.isVisible(),false);
 assert.deepEqual(errors,[]);await page.close();
 // Real portal layout: the QR action is a separate navigation item.
 const portal=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),portalErrors=[];let submissions=0,statusReads=0;portal.on('pageerror',e=>portalErrors.push(e.message));
 const stamp=Date.now(),event={id:'qr-layout-test',title:'Allgemeine Probe · Technische Hilfe und Fahrzeugkunde',kind:'probe',sessionType:'Probe',attendanceType:'Allgemeine Probe',approved:true,start:stamp+86400000,end:stamp+90000000,location:'Gerätehaus Wasser',clothing:'Einsatzkleidung',status:'open',version:0,calendarAccentColors:['#00AA77']};let layoutLeader=false,layoutSecond=false,layoutGuest=false,layoutSameDay=false,layoutBeforeAnchor=false;
 await portal.route('**/*',route=>{const u=new URL(route.request().url()),file=path.resolve(root,u.pathname.replace(/^\/home\//,''));if(u.origin==='https://ffw-wasser.github.io'&&file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});if(u.pathname==='/portal/checkin-submit'){assert.equal(route.request().postDataJSON().code,code);submissions++;return route.fulfill({json:{window:'00000000-0000-4000-8000-000000000001',state:'pending'}});}if(u.pathname==='/portal/checkin-status'){statusReads++;return route.fulfill({json:{state:'recorded'}});}if(u.origin==='https://qr.example.workers.dev')return route.fulfill({json:{configured:true,uncertainReplies:true,fetchedAt:stamp,stale:false,leader:layoutLeader,fitnessTrainer:layoutGuest,events:layoutBeforeAnchor?[{...event,id:'qr-before-anchor',start:Date.parse('2027-01-05T18:00:00Z'),end:Date.parse('2027-01-05T19:00:00Z')},event]:layoutSameDay?[event,{...event,id:'qr-layout-same-day',start:event.start+1}]:layoutSecond?[event,{...event,id:'qr-layout-later',start:stamp+172800000,end:stamp+176400000}]:[event],evidence:{version:1,medical:{g262:'',g263:''},breathing:null,driver:null},syncedAt:stamp}});return route.abort();});
 await portal.goto('https://ffw-wasser.github.io/home/deckel.html');await portal.locator('#h2oStartup').waitFor({state:'hidden'});await portal.waitForFunction(()=>globalThis.DeckelMobile&&globalThis.H2OPortal);assert.equal(await portal.locator('#memberCheckinButton').isVisible(),false,'hidden before portal opens');
 await portal.evaluate(async()=>{H2OIdentity.credentials=()=>({alias:'synthetic'});H2OIdentity.session=()=>({token:'synthetic-session',alias:'synthetic',revision:'test'});await H2OPortal.render({actions:{central:true,origin:'https://qr.example.workers.dev',capability:'a'.repeat(43),revision:'test'}});document.getElementById('h2o-onboarding')?.dispatchEvent(new Event('cancel',{cancelable:true}));DeckelMobile.show(true);});await portal.locator('.portal-agenda-entry').first().waitFor();
 const rail=portal.locator('.portal-agenda-day-row');
 assert.equal(await rail.count(),7,'empty days remain visible for the full initial week');
 assert.equal(await rail.first().locator('[aria-current=date]').count(),1);
 assert.equal(await rail.first().getAttribute('data-today'),'true');
 assert.equal(await rail.first().evaluate(n=>document.activeElement===n),true,'startup focuses today even on an empty day');
 const todayRow=rail.first();
 assert.equal(await todayRow.locator('[aria-current=date]').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(120, 43, 60)');
 assert.equal(await todayRow.evaluate(n=>getComputedStyle(n).backgroundColor),'rgba(0, 0, 0, 0)');
 assert.equal(await todayRow.locator('.portal-agenda-today-label').textContent(),'Heute');

 assert.equal(await rail.first().getByText('Kein Termin',{exact:true}).isVisible(),true);
 assert.equal(await rail.nth(1).locator('article').count(),1);
 assert.equal(await rail.nth(2).getByText('Kein Termin',{exact:true}).count(),1,'empty day label remains in accessible markup');
 assert.equal(await rail.nth(2).locator('.portal-agenda-empty-day').evaluate(n=>getComputedStyle(n).clipPath),'inset(50%)');
 assert.equal((await rail.nth(2).locator('.portal-agenda-day').boundingBox()).height,(await rail.first().locator('.portal-agenda-day').boundingBox()).height,'all date tiles have the same height');
 // Every appointment card spans the agenda width and keeps the date above it.
 const cardGeometry=entry=>entry.evaluate(n=>{
  const row=n.closest('.portal-agenda-day-row'),date=n.querySelector('.portal-agenda-card-header .portal-agenda-day');
  const a=row.getBoundingClientRect(),d=date.getBoundingClientRect(),b=n.getBoundingClientRect();
  const main=document.getElementById('deckel-main');
  return {full:Math.abs(a.left-b.left)<1&&Math.abs(a.right-b.right)<1,
   dateClear:d.height>=40&&d.top>=b.top&&d.bottom<=b.bottom&&d.left>=b.left&&date.scrollWidth<=date.clientWidth+1,
   mainFits:main.scrollWidth<=main.clientWidth+1,mainWidth:main.getBoundingClientRect().width};
 });
 for(const viewport of [{width:320,height:568},{width:390,height:844},{width:844,height:390}]){
  await portal.setViewportSize(viewport);
  const entry=rail.nth(1).locator('.portal-agenda-entry');
  const bounds=await cardGeometry(entry);
  assert.ok(bounds.full&&bounds.dateClear&&bounds.mainFits,JSON.stringify({viewport,bounds}));
  assert.equal(await entry.evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(255, 255, 255)');
  assert.deepEqual(await entry.evaluate(n=>{const s=getComputedStyle(n);return [s.borderTopWidth,s.borderTopColor];}),['3px','rgb(0, 170, 119)'],'ordinary appointments use the saved annual group colour on the top edge');
  assert.notEqual(await entry.evaluate(n=>getComputedStyle(n).boxShadow),'none','cards have visible, subtle elevation');
  assert.match(await entry.locator('.portal-agenda-card-header .portal-agenda-day').evaluate(n=>getComputedStyle(n).backgroundImage),/linear-gradient/,'date tile has a subtle surface gradient');
  assert.notEqual(await entry.locator('button.portal-agenda-calendar').evaluate(n=>getComputedStyle(n).boxShadow),'none','calendar button is slightly raised');
  const information=await entry.evaluate(card=>{
   const clock=card.querySelector('.portal-agenda-timing').getBoundingClientRect();
   const place=card.querySelector('.portal-agenda-place').getBoundingClientRect();
   const [clothing,type]=[...card.querySelector('.portal-agenda-details').children].map(n=>n.getBoundingClientRect());
   return {timeAndPlace:clock.right<=place.left&&Math.abs(clock.top-place.top)<2,
    clothingAndType:Math.abs(clothing.top-type.top)<1&&clothing.right<=type.left};
  });
  assert.deepEqual(information,{timeAndPlace:true,clothingAndType:true},'appointment info fits side by side '+viewport.width);

  await entry.locator('.portal-agenda-topic').click();
  assert.equal(await entry.getAttribute('open'),null,'the title does not expand the card');
 }
 // Both appointments on the same day stay full-width, separate and in order.
 layoutSameDay=true;
 const reloadAppointments=()=>portal.evaluate(()=>H2OPortal.render({actions:{central:true,origin:'https://qr.example.workers.dev',capability:'a'.repeat(43),revision:'test'}}));
 await reloadAppointments();
 const sameDay=rail.nth(1).locator('.portal-agenda-entry');
 assert.equal(await sameDay.count(),2);
 const [first,second]=await Promise.all([sameDay.first().boundingBox(),sameDay.last().boundingBox()]);
 assert.ok(second.y>first.y+first.height);
 for(const entry of await sameDay.all())assert.equal((await cardGeometry(entry)).full,true);
 layoutSameDay=false;
 await reloadAppointments();
 // A timed appointment without duration is valid throughout the portal, including its calendar action.
 const previousEnd=event.end;event.end=event.start;
 await reloadAppointments();
 const zeroDurationCard=portal.locator('.portal-agenda-entry[data-event-id="qr-layout-test"]');
 await zeroDurationCard.getByRole('button',{name:/Kalender öffnen/}).click();
 const calendarDialog=portal.locator('.portal-calendar-dialog');
 assert.equal(await calendarDialog.isVisible(),true,'calendar dialog opens even with identical start/end');
 const dayLink=calendarDialog.getByRole('link',{name:'Tag im Kalender öffnen'});
 const expectedDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(event.start).replaceAll('-','/');
 assert.equal(await dayLink.getAttribute('href'),'https://calendar.google.com/calendar/u/0/r/day/'+expectedDay);
 await calendarDialog.getByRole('button',{name:'Schließen',exact:true}).click();
 assert.equal(await zeroDurationCard.getAttribute('open'),null,'calendar action does not expand the appointment');
 event.end=previousEnd;await reloadAppointments();
 // The calendar action remains readable and large enough to tap.
 for(const width of [320,390,768])for(const scale of [150,200,250]){
  await portal.setViewportSize({width,height:1024});await portal.evaluate(scale=>document.documentElement.style.fontSize=scale+'%',scale);
  const card=portal.locator('#portal-events .portal-agenda-entry').first(),clock=card.getByRole('button',{name:/Kalender öffnen/});
  assert.equal(await card.locator('.portal-event-date,.portal-calendar-week-grid').count(),0);
  assert.equal(await rail.nth(1).locator('.portal-agenda-card-header time.portal-agenda-day').isVisible(),true,'date remains visible with large text');
  assert.ok(await clock.evaluate(n=>n.getBoundingClientRect().height>=44&&n.scrollWidth<=n.clientWidth+1),'clock action fits, including 44px touch height '+width+'/'+scale);
 }
 await portal.evaluate(()=>document.documentElement.style.fontSize='100%');await portal.setViewportSize({width:390,height:844});
 const launch=portal.locator('#memberCheckinButton');assert.equal(await launch.innerText(),'Check-in');
 assert.equal(await launch.locator('.portal-icon-checkin').count(),1);
 assert.equal(await portal.locator('#deckel-nav #memberCheckinButton').count(),0);
 assert.equal(await portal.locator('.deckel-header #memberCheckinButton').count(),1);
 assert.equal(await launch.isVisible(),true,'eligible members see Check-in on Termine');
 assert.equal(await portal.locator('.deckel-header #portal-today-date').count(),0,'no duplicate date in the header');
 assert.equal(submissions,0,'the menu does not send a check-in before scanning');
 // The visible response chooser and overview fit independent of the reply state.
 for(const status of ['open','yes','excused','maybe']){
  event.status=status;
  await reloadAppointments();
  const entry=portal.locator('.portal-agenda-entry').first();
  const trigger=entry.locator('button.portal-agenda-status');
  const choices=entry.locator('.portal-agenda-first-reply');
  assert.equal(await entry.getAttribute('open'),null);
  assert.equal(await entry.evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(255, 255, 255)');
  await trigger.click();
  assert.equal(await choices.locator('[aria-pressed=true]').count(),status==='open'?0:1);
  assert.deepEqual(await choices.getByRole('button').allTextContents(),['Dabei','Absage','Unsicher']);
  for(const [width,height,scale] of [[320,568,100],[375,667,100],[390,844,200],[430,932,250],[768,1024,250]]){
   await portal.setViewportSize({width,height});
   await portal.evaluate(scale=>document.documentElement.style.fontSize=scale+'%',scale);
   const bounds=await cardGeometry(entry);
   assert.ok(bounds.full&&bounds.dateClear&&bounds.mainFits,JSON.stringify({width,height,scale,status,bounds}));
   for(const button of await choices.getByRole('button').all()){
    await button.scrollIntoViewIfNeeded();
    assert.ok(await button.evaluate(n=>n.getBoundingClientRect().height>=44&&n.scrollWidth<=n.clientWidth+1),await button.innerText());
   }
  }
  await reloadAppointments();
  assert.equal(await trigger.getAttribute('aria-expanded'),'true','a refresh keeps the open reply choice');
  assert.equal(await choices.locator('[aria-pressed=true]').count(),status==='open'?0:1);
  await trigger.click();
  assert.equal(await trigger.getAttribute('aria-expanded'),'false','the next case starts with a deliberately closed choice');
 }
 await portal.evaluate(()=>document.documentElement.style.fontSize='100%');
 await portal.setViewportSize({width:390,height:844});
 assert.equal(await portal.locator('#deckel-main').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(241, 244, 247)');
 layoutLeader=true;layoutSecond=true;event.status='yes';event.confirmedCount=13;
 await reloadAppointments();
 const countEntry=portal.locator('.portal-agenda-entry').first();
 const countButton=countEntry.getByRole('button',{name:/13 Zusagen.*Rückmeldungen ansehen/});
 assert.equal(await countButton.evaluate(n=>getComputedStyle(n).fontVariantNumeric),'proportional-nums');
 assert.equal(await countButton.evaluate(n=>getComputedStyle(n).fontKerning),'normal');
 const actions=await countEntry.evaluate(card=>{
  const reply=card.querySelector('button.portal-agenda-status').getBoundingClientRect();
  const count=card.querySelector('button.portal-agenda-confirmed').getBoundingClientRect();
  return {sideBySide:reply.top===count.top&&reply.right<=count.left,
   touchTargets:reply.height>=44&&count.height>=44};
 });
 assert.deepEqual(actions,{sideBySide:true,touchTargets:true});
 await countButton.click();
 assert.equal(await portal.locator('.portal-overview-dialog').isVisible(),true);
 assert.equal(await countEntry.getAttribute('open'),null);
 await portal.locator('.portal-overview-dialog').getByRole('button',{name:'Schließen',exact:true}).click();
 layoutLeader=false;event.canManage=true;
 await reloadAppointments();
 assert.equal(await countEntry.locator('button.portal-agenda-confirmed').isVisible(),true,'event-specific manager can open overview');
 event.canManage=false;
 await reloadAppointments();
 assert.equal(await countEntry.locator('span.portal-agenda-confirmed').textContent(),'13 Zusagen');
 assert.equal(await countEntry.locator('span.portal-agenda-confirmed').evaluate(n=>getComputedStyle(n).fontVariantNumeric),'proportional-nums');
 assert.equal(await countEntry.locator('button.portal-agenda-confirmed').count(),0,'ordinary members see only a count');
 delete event.canManage;delete event.confirmedCount;layoutLeader=true;
 await reloadAppointments();
 const adjacentGap=await countEntry.evaluate(n=>{
  const next=n.closest('.portal-agenda-day-row').nextElementSibling.querySelector('.portal-agenda-entry');
  return next.getBoundingClientRect().top-n.getBoundingClientRect().bottom;
 });
 assert.ok(adjacentGap>=12,'neighboring days with appointments are visually separate');
 for(const viewport of [{width:320,height:740},{width:390,height:844},{width:844,height:390},{width:768,height:1024},{width:1180,height:820}])for(const scale of [100,200]){await portal.setViewportSize(viewport);await portal.evaluate(scale=>document.documentElement.style.fontSize=scale+'%',scale);await portal.evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)));const boxes=await portal.evaluate(()=>{const main=document.getElementById('deckel-main'),header=document.querySelector('.deckel-header'),nav=document.getElementById('deckel-nav'),button=document.getElementById('memberCheckinButton'),m=main.getBoundingClientRect(),h=header.getBoundingClientRect(),n=nav.getBoundingClientRect(),b=button.getBoundingClientRect();return {mainTop:m.top,mainBottom:m.bottom,mainHeight:m.height,headerTop:h.top,headerBottom:h.bottom,titleRight:document.querySelector('.deckel-title').getBoundingClientRect().right,navTop:n.top,buttonTop:b.top,buttonBottom:b.bottom,buttonLeft:b.left,buttonRight:b.right,buttonWidth:b.width,buttonHeight:b.height,width:innerWidth,height:innerHeight,overflow:main.scrollWidth>main.clientWidth+1||button.scrollWidth>button.clientWidth+1||header.scrollWidth>header.clientWidth+1};});assert.ok(boxes.headerBottom<=boxes.mainTop+1&&boxes.mainBottom<=boxes.navTop+1&&boxes.buttonTop>=boxes.headerTop&&boxes.buttonBottom<=boxes.headerBottom&&boxes.buttonLeft>=boxes.titleRight,'Check-in stays at the right of the title above the agenda '+JSON.stringify({viewport,scale,boxes}));assert.ok(boxes.buttonTop>=0&&boxes.buttonBottom<=boxes.height&&boxes.buttonLeft>=0&&boxes.buttonRight<=boxes.width&&boxes.buttonHeight>=44&&boxes.buttonWidth>=44);assert.ok(boxes.mainHeight>100,'content remains scrollable even in landscape '+JSON.stringify({viewport,scale,boxes}));assert.equal(boxes.overflow,false);const before=await launch.boundingBox();await portal.evaluate(()=>{const main=document.getElementById('deckel-main');main.scrollTo({top:main.scrollHeight,behavior:'instant'});});const after=await launch.boundingBox();assert.ok(Math.abs(before.y-after.y)<1,'QR action remains stationary while appointment content scrolls');}
 await portal.evaluate(()=>document.documentElement.style.fontSize='100%');await portal.setViewportSize({width:390,height:844});await portal.locator('#deckel-main').evaluate(n=>n.scrollTo({top:100,behavior:'instant'}));const previousScroll=await portal.locator('#deckel-main').evaluate(n=>n.scrollTop);await portal.evaluate(()=>{
  const c=document.createElement('canvas');c.width=c.height=64;
  const ctx=c.getContext('2d');ctx.fillRect(0,0,64,64);
  setInterval(()=>ctx.fillRect(0,0,64,64),50);
  Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async options=>{window.qaFacing=options.video.facingMode.ideal;return window.qaStream=c.captureStream(10);}}});
  window.jsQR=()=>window.qaQr?{data:window.qaQr}:null;
 });
 await launch.click();const scanner=portal.locator('.portal-checkin-dialog');
 await scanner.getByText('Halte die Kamera auf den QR-Code am Gerätehaus.').waitFor();
 assert.equal(await portal.evaluate(()=>qaFacing),'environment','the header action opens the back camera directly');
 await portal.evaluate(()=>window.qaQr='FFW-CHECKIN:1:retired');
 await scanner.getByText('Bitte den QR-Code am Gerätehaus scannen.').waitFor();
 assert.equal(submissions,0);
 await portal.evaluate(url=>window.qaQr=url,qrUrl);
 await scanner.getByText('Anwesenheit wird im Gerätehaus erfasst …').waitFor();
 assert.equal(await portal.evaluate(()=>qaStream.getTracks()[0].readyState),'ended');
 await scanner.getByText('Anwesenheit im Gerätehaus erfasst.').waitFor();
 assert.equal(submissions,1);assert.equal(statusReads,1);
 await scanner.getByRole('button',{name:'Schließen'}).click();assert.equal(await launch.isVisible(),true);assert.equal(await portal.locator('#deckel-main').evaluate(n=>n.scrollTop),previousScroll,'closing QR preserves appointment scroll position');
 await portal.evaluate(url=>{history.replaceState(null,'',url);H2OCheckin.resume();},qrUrl);
 await scanner.getByText('Anwesenheit im Gerätehaus erfasst.').waitFor();
 assert.equal(await portal.evaluate(()=>location.hash),'');assert.equal(submissions,2);assert.equal(statusReads,2);
 await scanner.getByRole('button',{name:'Schließen'}).click();

 for(const target of ['account','portal-evidence','more-training','deckel-more','more-help']){
  await portal.evaluate(target=>DeckelMobile.jump(target),target);
  assert.equal(await launch.isVisible(),false,'Check-in is only on Termine, not '+target);
  assert.equal(await portal.locator('#portal-today-date').isVisible(),false);
 }
 await portal.evaluate(()=>{
  DeckelMobile.jump('portal-section');
  document.getElementById('deckel-main').scrollTop=150;
  DeckelMobile.show(false);DeckelMobile.show(true);
 });
 await portal.waitForFunction(()=>document.activeElement?.dataset.today==='true',null,{timeout:5000}).catch(async e=>{throw new Error('Reopen focus: '+JSON.stringify(await portal.evaluate(()=>({active:document.activeElement?.outerHTML.slice(0,200),today:document.querySelector('[data-today=true]')?.outerHTML.slice(0,200),startup:DeckelStartup.isActive(),hidden:document.hidden,url:location.search,terms:document.getElementById('portal-page-terms').hidden,focusedEvent:H2OPortal.hasFocusedEvent()}))));});
 assert.equal(await portal.evaluate(()=>document.activeElement.dataset.today),'true');
 assert.equal(await launch.isVisible(),true,'Check-in returns on Termine');
 await portal.evaluate(()=>H2OPortal.clear());
 assert.equal(await launch.isVisible(),false,'clearing personal access hides the menu action');
 layoutGuest=true;
 await portal.evaluate(()=>{
  window.checkinWasExposed=false;
  const launch=document.getElementById('memberCheckinButton');
  new MutationObserver(records=>{
   if(records.some(record=>record.oldValue===null)||!launch.hidden)window.checkinWasExposed=true;
  }).observe(launch,{attributes:true,attributeOldValue:true,attributeFilter:['hidden']});
  return H2OPortal.render({actions:{central:true,origin:'https://qr.example.workers.dev',capability:'a'.repeat(43),revision:'guest-test'}});
 });
 assert.equal(await launch.isVisible(),false,'a signed-in guest has no check-in entry');
 assert.equal(await portal.evaluate(()=>checkinWasExposed),false,'the guest action is never exposed while loading');
 layoutGuest=false;assert.deepEqual(portalErrors,[]);
 // Verify the live member layout with a fixed Berlin holiday week.
 const holidayStart=Date.parse('2026-12-25T18:00:00Z');
 layoutSecond=false;event.start=holidayStart;event.end=holidayStart+3600000;
 await portal.clock.setFixedTime(new Date('2026-12-22T12:00:00Z'));
 await reloadAppointments();
 await portal.evaluate(()=>DeckelMobile.show(true));
 const vacation=portal.locator('.portal-agenda-day-row[data-day="2026-12-23"]');
 const both=portal.locator('.portal-agenda-day-row[data-day="2026-12-25"]');
 assert.match(await vacation.locator('.portal-agenda-day-mark[data-kind=school]').textContent(),/^Beginn: Weihnachtsferien/); assert.equal(await vacation.locator('.portal-agenda-holiday-range').textContent(),'23. Dezember – 9. Januar');
 assert.equal(await vacation.evaluate(n=>getComputedStyle(n).backgroundColor),'rgba(0, 0, 0, 0)');
 for(const row of [vacation,both]){
  assert.equal(await row.evaluate(n=>getComputedStyle(n,'::before').content),'none','holiday rows have no stripe');
 }
 assert.equal(await vacation.locator('time').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(226, 231, 236)');
 assert.equal(await vacation.locator('[data-kind=school]').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(242, 231, 208)','holiday start is highlighted');
 assert.equal(await both.locator('.portal-agenda-day-mark[data-kind=public]').textContent(),'1. Weihnachtsfeiertag');
 assert.equal(await both.locator('.portal-agenda-card-header .portal-agenda-day').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(226, 231, 236)');
 assert.equal(await both.locator('[data-kind=public]').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(227, 243, 221)');
 assert.match(await both.locator('.portal-agenda-card-header .portal-agenda-day').getAttribute('aria-label'),/Weihnachtsfeiertag.*Weihnachtsferien/);
 for(const width of [320,390,844]){
  await portal.setViewportSize({width,height:width===844?390:740});
  const entry=both.locator('.portal-agenda-entry');
  const bounds=await cardGeometry(entry);
  assert.ok(bounds.full&&bounds.dateClear&&bounds.mainFits,'holiday markers preserve full width '+width);
  assert.ok(await both.locator('.portal-agenda-day-marks').evaluate(n=>n.getBoundingClientRect().bottom<=n.closest('.portal-agenda-day-row').querySelector('.portal-agenda-entry').getBoundingClientRect().top));
 }
 await portal.clock.setFixedTime(new Date('2026-12-25T12:00:00Z'));
 await reloadAppointments();
 assert.equal(await both.locator('.portal-agenda-card-header time[aria-current=date]').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(120, 43, 60)');
 assert.deepEqual(await both.locator('.portal-agenda-day-mark').allTextContents(),['1. Weihnachtsfeiertag','Weihnachtsferien']);
 const featured=both.locator('.portal-agenda-featured');
 assert.equal(await featured.count(),1,'upcoming appointment on today is still highlighted');
 assert.deepEqual(await featured.evaluate(n=>{const s=getComputedStyle(n);return [s.borderTopWidth,s.borderTopColor];}),['5px','rgb(0, 170, 119)']);
 assert.notEqual(await featured.evaluate(n=>getComputedStyle(n).boxShadow),'none','next event retains its elevation');
 await portal.emulateMedia({forcedColors:'active'});
 assert.equal(await featured.evaluate(n=>getComputedStyle(n).boxShadow),'none','forced colours keep the default high-contrast surface');
 await portal.emulateMedia({forcedColors:'none'});
 assert.equal(await both.locator('.portal-agenda-card-header time[aria-current=date]').evaluate(n=>getComputedStyle(n).backgroundImage),'none','today keeps its solid contrast');
 event.calendarAccentColors=['#00AA77','#123456'];await reloadAppointments();
 assert.match(await featured.evaluate(n=>getComputedStyle(n).backgroundImage),/rgb\(0, 170, 119\).*rgb\(18, 52, 86\)/);assert.equal(await featured.evaluate(n=>getComputedStyle(n).borderTopColor),'rgba(0, 0, 0, 0)');
 if(process.env.QA_OUTPUT){fs.mkdirSync(process.env.QA_OUTPUT,{recursive:true});await featured.screenshot({path:path.join(process.env.QA_OUTPUT,'terminkarte-farbverlauf.png')});}
 delete event.calendarAccentColors;await reloadAppointments();assert.equal(await featured.evaluate(n=>getComputedStyle(n).borderTopColor),'rgb(167, 41, 32)','older responses use default Feuerrot');
 if(process.env.QA_OUTPUT)await featured.screenshot({path:path.join(process.env.QA_OUTPUT,'terminkarte-feuerrot.png')});
 // Scroll through an event-free month, then jump back to an event-free today.
 await portal.clock.setFixedTime(new Date('2026-12-30T12:00:00Z'));
 event.start=Date.parse('2027-02-24T18:00:00Z');event.end=event.start+3600000;
 await reloadAppointments();
 const main=portal.locator('#deckel-main');
 const january=portal.locator('.portal-agenda-month-bar').filter({hasText:'Januar 2027'});
 const february=portal.locator('.portal-agenda-month-bar').filter({hasText:'Februar 2027'});
 const december=portal.locator('.portal-agenda-month-bar').filter({hasText:'Dezember 2026'});
 const todayJump=main.getByRole('button',{name:'Zu heute springen'});
 const toDate=day=>main.evaluate((n,day)=>{const row=n.querySelector('[data-day="'+day+'"]');n.scrollTo({top:n.scrollTop+row.getBoundingClientRect().top-n.getBoundingClientRect().top,behavior:"instant"});},day);
 for(const [width,height,scale] of [[390,780,100],[320,740,200],[844,390,100]]){
  await portal.setViewportSize({width,height});
  await portal.evaluate(scale=>document.documentElement.style.fontSize=scale+'%',scale);
  // December is pinned while January's separate heading is already visible.
  await toDate('2026-12-31');
  assert.ok((await january.boundingBox()).y < height,'January heading is visible before the month changes');
  assert.equal(await todayJump.count(),1);
  assert.ok(Math.abs((await todayJump.boundingBox()).y-(await main.boundingBox()).y)<=15);
  for(const [day,bar] of [['2027-01-15',january],['2027-02-08',february]]){
   await toDate(day);await portal.evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)));
   assert.ok(Math.abs((await bar.boundingBox()).y-(await main.boundingBox()).y)<=15,'current month stays at the top: '+day);
   const month=await bar.locator('h2').boundingBox(),button=await todayJump.boundingBox();
   assert.ok(month.x+month.width<=button.x&&Math.abs(button.y-(await main.boundingBox()).y)<=15,'month and single Today button fit');
  }
  if(scale===100&&width===390)await todayJump.click();
  else await todayJump.press('Enter');
  const current=rail.locator('[aria-current=date]').first();
  assert.equal(await current.getAttribute('datetime'),'2026-12-30');
  assert.equal(await rail.first().evaluate(n=>n===document.activeElement),true,'Today restores focus');
  const row=await rail.first().boundingBox(),bar=await december.boundingBox();
  assert.ok(row.y>=bar.y+bar.height-1&&row.y<(await main.boundingBox()).y+height/2,JSON.stringify({row,bar,width,height,scale,main:await main.boundingBox(),details:await rail.first().evaluate(n=>[getComputedStyle(n).scrollMarginBlockStart,document.getElementById('deckel-main').scrollTop])}));
 }
 // A previously focused Today row must not pull the member back during
 // periodic calendar updates. Identical results retain the live DOM, and
 // changed earlier dates preserve the visible day and its viewport offset.
 await portal.setViewportSize({width:390,height:780});
 await portal.evaluate(()=>document.documentElement.style.fontSize='100%');
 await todayJump.click();await toDate('2027-01-15');
 const visibleAnchor=()=>main.evaluate(n=>{
  const top=n.getBoundingClientRect().top,edge=top+n.querySelector('.portal-agenda-month-bar').getBoundingClientRect().height;
  const row=Array.from(n.querySelectorAll('.portal-agenda-day-row')).find(d=>d.getBoundingClientRect().bottom>edge);
  return {day:row.dataset.day,offset:row.getBoundingClientRect().top-top,scroll:n.scrollTop};
 });
 const oldAnchor=await visibleAnchor();
 await portal.evaluate(()=>window.qaOriginalAgendaRow=document.querySelector('[data-day="2027-01-15"]'));
 await reloadAppointments();
 assert.equal(await portal.evaluate(()=>document.querySelector('[data-day="2027-01-15"]')===qaOriginalAgendaRow),true,'identical appointments keep the actual DOM node');
 assert.ok(Math.abs((await visibleAnchor()).scroll-oldAnchor.scroll)<2,'unchanged refresh retains scrollTop');
 layoutBeforeAnchor=true;await reloadAppointments();
 const newAnchor=await visibleAnchor();assert.equal(newAnchor.day,oldAnchor.day);assert.ok(Math.abs(newAnchor.offset-oldAnchor.offset)<3,'new appointment above viewport preserves the same day and offset');
 assert.ok(newAnchor.scroll>oldAnchor.scroll,'earlier event increases offset without a visible jump');
 assert.equal(await portal.evaluate(()=>document.activeElement?.dataset.today==='true'),false,'never refocus Today above the viewport');
 layoutBeforeAnchor=false;await reloadAppointments();
 const afterRemoval=await visibleAnchor();assert.equal(afterRemoval.day,oldAnchor.day);assert.ok(Math.abs(afterRemoval.offset-oldAnchor.offset)<3,'removing earlier appointment also retains visible day');
 await todayJump.click();assert.equal(await rail.first().evaluate(n=>n===document.activeElement),true,'explicit Today remains functional');
 await portal.evaluate(()=>document.documentElement.style.removeProperty('font-size'));
 await portal.clock.setFixedTime(new Date());
 // A link opened externally can wait for sign-in on a fresh page.
 await portal.goto('about:blank');
 await portal.goto(qrUrl);
 await portal.locator('#h2oStartup').waitFor({state:'hidden'});
 await portal.locator('#identity-message').getByText('Bitte für den Check-in am Gerätehaus anmelden.').waitFor();
 assert.equal(await portal.evaluate(()=>location.hash),'');
 assert.equal(submissions,2,'the link waits for an authenticated portal');
 await portal.evaluate(async()=>{
  const identity={version:1,alias:'synthetic',key:'a'.repeat(64),token:'synthetic-session',revision:'test'};
  H2OIdentity.onboarding=()=>false;H2OIdentity.prepare=async()=>identity;
  H2OIdentity.credentials=()=>identity;H2OIdentity.session=()=>identity;
  DeckelLive.origin='https://qr.example.workers.dev';DeckelLive.load=async()=>({});
  DeckelCrypto.open=async()=>({balance:0,updatedAt:Date.now(),bookings:[],actions:{central:true,origin:'https://qr.example.workers.dev',capability:'a'.repeat(43),revision:'test'}});
  await DeckelReload({checkUpdate:false});
 });
 await scanner.getByText('Anwesenheit im Gerätehaus erfasst.').waitFor();
 assert.equal(submissions,3);
 assert.deepEqual(portalErrors,[]);await portal.close();
 console.log('Gerätehaus-Code, Termineintrag, manuelle Erfassung, Rückkamera, normaler Kameralink und Portal-Layout geprüft.');}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
