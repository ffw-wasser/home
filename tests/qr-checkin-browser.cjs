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
 const stamp=Date.now(),event={id:'qr-layout-test',title:'Allgemeine Probe · Technische Hilfe und Fahrzeugkunde',kind:'probe',sessionType:'Probe',attendanceType:'Allgemeine Probe',approved:true,start:stamp+86400000,end:stamp+90000000,location:'Gerätehaus Wasser',clothing:'Einsatzkleidung',status:'open',version:0};let layoutLeader=false,layoutSecond=false,layoutGuest=false,layoutSameDay=false;
 await portal.route('**/*',route=>{const u=new URL(route.request().url()),file=path.resolve(root,u.pathname.replace(/^\/home\//,''));if(u.origin==='https://ffw-wasser.github.io'&&file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});if(u.pathname==='/portal/checkin-submit'){assert.equal(route.request().postDataJSON().code,code);submissions++;return route.fulfill({json:{window:'00000000-0000-4000-8000-000000000001',state:'pending'}});}if(u.pathname==='/portal/checkin-status'){statusReads++;return route.fulfill({json:{state:'recorded'}});}if(u.origin==='https://qr.example.workers.dev')return route.fulfill({json:{configured:true,uncertainReplies:true,fetchedAt:stamp,stale:false,leader:layoutLeader,fitnessTrainer:layoutGuest,events:layoutSameDay?[event,{...event,id:'qr-layout-same-day',start:event.start+1}]:layoutSecond?[event,{...event,id:'qr-layout-later',start:stamp+172800000,end:stamp+176400000}]:[event],evidence:{version:1,medical:{g262:'',g263:''},breathing:null,driver:null},syncedAt:stamp}});return route.abort();});
 await portal.goto('https://ffw-wasser.github.io/home/deckel.html');await portal.locator('#h2oStartup').waitFor({state:'hidden'});await portal.waitForFunction(()=>globalThis.DeckelMobile&&globalThis.H2OPortal);assert.equal(await portal.locator('#memberCheckinButton').isVisible(),false,'hidden before portal opens');
 await portal.evaluate(async()=>{H2OIdentity.credentials=()=>({alias:'synthetic'});H2OIdentity.session=()=>({token:'synthetic-session',alias:'synthetic',revision:'test'});await H2OPortal.render({actions:{central:true,origin:'https://qr.example.workers.dev',capability:'a'.repeat(43),revision:'test'}});document.getElementById('h2o-onboarding')?.dispatchEvent(new Event('cancel',{cancelable:true}));DeckelMobile.show(true);});await portal.locator('.portal-agenda-toggle').click();
 const rail=portal.locator('.portal-agenda-day-row');
 assert.equal(await rail.count(),7,'empty days remain visible for the full initial week');
 assert.equal(await rail.first().locator('[aria-current=date]').count(),1);
 const todayRow=rail.first();
 assert.equal(await todayRow.locator('[aria-current=date]').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(120, 43, 60)');
 assert.equal(await todayRow.evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(241, 226, 230)');
 assert.equal(await todayRow.locator('.portal-agenda-today-label').textContent(),'Heute');

 assert.equal(await rail.first().getByText('Kein Termin',{exact:true}).isVisible(),true);
 assert.equal(await rail.nth(1).locator('article').count(),1);
 assert.equal(await rail.nth(2).getByText('Kein Termin',{exact:true}).count(),1,'empty day label remains in accessible markup');
 assert.equal(await rail.nth(2).locator('.portal-agenda-empty-day').evaluate(n=>getComputedStyle(n).clipPath),'inset(50%)');
 assert.ok((await rail.nth(2).boundingBox()).height<(await rail.first().boundingBox()).height,'non-today empty days are compact');
 // The open card spans the entire agenda width and keeps the date above it.
 const expandedGeometry=entry=>entry.evaluate(n=>{
  const row=n.closest('.portal-agenda-day-row'),date=row.querySelector('.portal-agenda-day');
  const a=row.getBoundingClientRect(),d=date.getBoundingClientRect(),b=n.getBoundingClientRect();
  const main=document.getElementById('deckel-main');
  return {full:Math.abs(a.left-b.left)<1&&Math.abs(a.right-b.right)<1,
   dateClear:d.height>=40&&d.bottom<=b.top&&date.scrollWidth<=date.clientWidth+1,
   mainFits:main.scrollWidth<=main.clientWidth+1,mainWidth:main.getBoundingClientRect().width};
 });
 for(const viewport of [{width:320,height:568},{width:390,height:844},{width:844,height:390}]){
  await portal.setViewportSize(viewport);
  const entry=rail.nth(1).locator('.portal-agenda-entry'),toggle=entry.locator('.portal-agenda-toggle');
  assert.deepEqual(await expandedGeometry(entry),{full:true,dateClear:true,mainFits:true,mainWidth:viewport.width});
  const cardY=()=>toggle.evaluate(n=>{
   const main=document.getElementById('deckel-main'),m=main.getBoundingClientRect(),r=n.getBoundingClientRect();
   return {y:r.top,visible:r.top>=m.top-1&&r.bottom<=m.bottom+1,min:main.scrollTop<=1,max:main.scrollHeight-main.clientHeight-main.scrollTop<=1};
  });
  const stable=(before,after)=>after.visible&&(Math.abs(before.y-after.y)<=2||(after.y<before.y?after.min:after.max));
  await toggle.scrollIntoViewIfNeeded();
  const before=await cardY();
  await toggle.click();
  const after=await cardY();
  assert.ok(stable(before,after),'collapse preserves the position of the arrow '+JSON.stringify({viewport,before,after}));
  const compact=await entry.evaluate(n=>n.getBoundingClientRect().left>n.closest('.portal-agenda-day-row').querySelector('.portal-agenda-day').getBoundingClientRect().right);
  assert.equal(compact,true,'closing restores the card beside the date');
  await toggle.click();
  assert.ok(stable(after,await cardY()),'opening keeps the arrow in view at the same position');
 }
 // Another appointment on the same day stays compact and in order.
 layoutSameDay=true;
 const reloadAppointments=()=>portal.evaluate(()=>H2OPortal.render({actions:{central:true,origin:'https://qr.example.workers.dev',capability:'a'.repeat(43),revision:'test'}}));
 await reloadAppointments();
 const sameDay=rail.nth(1).locator('.portal-agenda-entry'),sameDayDate=rail.nth(1).locator('.portal-agenda-day');
 assert.equal(await sameDay.count(),2);
 const sameDayGeometry=async()=>{
  const [date,first,second]=await Promise.all([sameDayDate.boundingBox(),sameDay.first().boundingBox(),sameDay.last().boundingBox()]);
  assert.ok(second.y-first.y-first.height>=9,'same-day cards are visibly separate and stay in order');
  return {firstFull:first.x===date.x,secondFull:second.x===date.x};
 };
 assert.deepEqual(await sameDayGeometry(),{firstFull:true,secondFull:false});
 await sameDay.first().locator('.portal-agenda-toggle').click();
 await sameDay.last().locator('.portal-agenda-toggle').click();
 assert.deepEqual(await sameDayGeometry(),{firstFull:false,secondFull:true});
 layoutSameDay=false;
 await reloadAppointments();
 await sameDay.first().locator('.portal-agenda-toggle').click();
 // The calendar action remains readable and large enough to tap.
 for(const width of [320,390,768])for(const scale of [150,200,250]){
  await portal.setViewportSize({width,height:1024});await portal.evaluate(scale=>document.documentElement.style.fontSize=scale+'%',scale);
  const card=portal.locator('#portal-events .portal-event').first(),clock=card.getByRole('button',{name:/Kalender öffnen/});
  assert.equal(await card.locator('.portal-event-date,.portal-calendar-week-grid').count(),0);
  assert.equal(await rail.nth(1).locator('time.portal-agenda-day').isVisible(),true,'date remains visible when opened');
  assert.ok(await clock.evaluate(n=>n.getBoundingClientRect().height>=44&&n.scrollWidth<=n.clientWidth+1),'clock action fits, including 44px touch height '+width+'/'+scale);
 }
 await portal.evaluate(()=>document.documentElement.style.fontSize='100%');await portal.setViewportSize({width:390,height:844});
 const launch=portal.locator('#memberCheckinButton');assert.equal(await launch.innerText(),'Check-in');
 assert.equal(await launch.locator('.portal-icon-checkin').count(),1);
 assert.equal(await portal.locator('#deckel-nav #memberCheckinButton').count(),1);
 assert.equal(await portal.locator('.deckel-header #memberCheckinButton, #portal-section #memberCheckinButton').count(),0);
 assert.equal(await portal.locator('.deckel-header #portal-today-date').count(),0,'no duplicate date in the header');
 assert.equal(submissions,0,'the menu does not send a check-in before scanning');
 // An expanded appointment can be scrolled to its reply controls.
 for(const status of ['open','yes','excused','maybe']){
  event.status=status;await portal.evaluate(async()=>{await H2OPortal.render({actions:{central:true,origin:'https://qr.example.workers.dev',capability:'a'.repeat(43),revision:'test'}});});
  const entry=portal.locator('#portal-events .portal-agenda-entry').first();
  if(status!=='open')assert.equal(await entry.evaluate(n=>n.hasAttribute('open')),false,'a newly received reply closes the appointment');
  if(!await entry.evaluate(n=>n.hasAttribute('open')))await entry.locator('.portal-agenda-toggle').click();
  const colours=await portal.locator('#portal-events .portal-event').first().evaluate(n=>({card:getComputedStyle(n).backgroundColor,border:['Top','Right','Bottom','Left'].map(side=>getComputedStyle(n.parentElement)['border'+side+'Color']),button:n.querySelector('[aria-pressed=true]')?getComputedStyle(n.querySelector('[aria-pressed=true]')).backgroundColor:null}));assert.equal(colours.card,'rgb(255, 255, 255)','reply never recolours the complete card');assert.ok(colours.border.every(edge=>edge===colours.border[0]),'the opened card keeps a neutral border on all sides');if(status!=='open'){assert.notEqual(colours.button,'rgba(0, 0, 0, 0)','chosen reply has a subtle tinted surface');}
  for(const viewport of [{width:320,height:568},{width:375,height:667},{width:390,height:780},{width:390,height:844},{width:768,height:1024}]){
   await portal.setViewportSize(viewport);await portal.locator('#deckel-main').evaluate(n=>n.scrollTo({top:0,behavior:'instant'}));
   const month=await portal.locator('#portal-events .portal-event').first().evaluate(n=>{const leaf=n.closest('.portal-agenda-day-row').querySelector('.portal-agenda-day').getBoundingClientRect(),card=n.getBoundingClientRect(),meta=n.querySelector('.portal-event-practical').getBoundingClientRect(),choices=n.querySelector('.portal-choices')?.getBoundingClientRect();return {width:leaf.width,height:leaf.height,dateBottom:leaf.bottom,cardTop:card.top,distinct:!choices||choices.left>=meta.right-1||choices.top>=meta.bottom-1};});assert.ok(month.width>=40&&month.height>=40&&month.dateBottom<=month.cardTop&&month.distinct,'date stays above the card without overlapping controls '+JSON.stringify({viewport,month}));

   const fit=await portal.locator('#portal-events .portal-event').first().evaluate(n=>{n.scrollIntoView({block:'start',behavior:'instant'});const card=n.getBoundingClientRect(),main=document.getElementById('deckel-main').getBoundingClientRect();return {top:card.top,bottom:card.bottom,mainTop:main.top,mainBottom:main.bottom,buttons:[...n.querySelectorAll('.portal-choices button')].map(b=>{const r=b.getBoundingClientRect();return {height:r.height,bottom:r.bottom,overflow:b.scrollWidth>b.clientWidth+1};})};});
   assert.ok(fit.top>=fit.mainTop-1&&fit.bottom<=fit.mainBottom-2,'whole appointment fits '+JSON.stringify({viewport,status,fit}));
   assert.ok(fit.buttons.length===3&&fit.buttons.every(b=>b.height>=44&&b.bottom<fit.mainBottom&&!b.overflow),'all replies remain visible and tappable '+JSON.stringify({viewport,status,fit}));
  }
 }
 // White cards are visually separate from the agenda background.
 assert.equal(await portal.locator('#deckel-main').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(241, 244, 247)');
 assert.equal(await portal.locator('.portal-agenda-entry[open]').evaluate(n=>getComputedStyle(n).borderColor),'rgb(156, 171, 185)');
 // Later cards and the leader's additional action also fit when scrolled into view.
 layoutLeader=true;layoutSecond=true;event.status='yes';await portal.evaluate(async()=>{await H2OPortal.render({actions:{central:true,origin:'https://qr.example.workers.dev',capability:'a'.repeat(43),revision:'test'}});});
 // Count is an independent overview action only for users who may manage the event.
 const renderCountLayout=()=>portal.evaluate(()=>H2OPortal.render({actions:{central:true,origin:'https://qr.example.workers.dev',capability:'a'.repeat(43),revision:'test'}}));
 event.confirmedCount=12;
 await renderCountLayout();
 let countEntry=portal.locator('.portal-agenda-entry').first();
 if(await countEntry.getAttribute('open')!==null)await countEntry.locator('.portal-agenda-toggle').click();
 const countHeader=countEntry.locator('.portal-agenda-toggle');
 assert.equal(await countHeader.locator('.portal-agenda-topic').count(),1,'appointment topic is part of the header button');
 await countHeader.locator('.portal-agenda-meta').click();
 assert.notEqual(await countEntry.getAttribute('open'),null,'tapping location or time expands the card');
 await countEntry.locator('.portal-event h3').click();
 assert.equal(await countEntry.getAttribute('open'),null,'tapping the expanded title closes the card');
 const countButton=countEntry.getByRole('button',{name:/12 Zusagen.*Rückmeldungen ansehen/});
 assert.equal(await countButton.isVisible(),true);
 await countButton.click();
 assert.equal(await portal.locator('.portal-overview-dialog').isVisible(),true);
 assert.equal(await countEntry.getAttribute('open'),null,'count does not expand the appointment');
 await portal.locator('.portal-overview-dialog').getByRole('button',{name:'Schließen',exact:true}).click();
 layoutLeader=false;event.canManage=true;
 await renderCountLayout();
 countEntry=portal.locator('.portal-agenda-entry').first();
 if(await countEntry.getAttribute('open')!==null)await countEntry.locator('.portal-agenda-toggle').click();
 assert.equal(await countEntry.locator('button.portal-agenda-confirmed').isVisible(),true,'event-specific manager can open overview');
 event.canManage=false;
 await renderCountLayout();
 countEntry=portal.locator('.portal-agenda-entry').first();
 if(await countEntry.getAttribute('open')!==null)await countEntry.locator('.portal-agenda-toggle').click();
 assert.equal(await countEntry.locator('span.portal-agenda-confirmed').textContent(),'12 Zusagen');
 assert.equal(await countEntry.locator('button.portal-agenda-confirmed').count(),0,'ordinary members see only a count');
 delete event.canManage;delete event.confirmedCount;layoutLeader=true;
 await renderCountLayout();
 const adjacentGap=await portal.locator('.portal-agenda-entry').first().evaluate(n=>{
  const next=n.closest('.portal-agenda-day-row').nextElementSibling.querySelector('.portal-agenda-entry');
  return next.getBoundingClientRect().top-n.getBoundingClientRect().bottom;
 });
 assert.ok(adjacentGap>=12,'neighboring days with appointments are visually separate');
 for(const viewport of [{width:375,height:667},{width:390,height:780},{width:768,height:1024}]){
  await portal.setViewportSize(viewport);
  for(const card of await portal.locator('#portal-events .portal-event').all()){
   const toggle=card.locator('..').locator('.portal-agenda-toggle');
   if(await toggle.getAttribute('aria-expanded')==='false')await toggle.click();
   await card.evaluate(n=>n.scrollIntoView({block:'start',behavior:'instant'}));
   assert.ok(await card.evaluate(n=>{const r=n.getBoundingClientRect(),m=document.getElementById('deckel-main').getBoundingClientRect();return r.top>=m.top-1&&r.bottom<=m.bottom;}),'later and leader cards fit '+JSON.stringify(viewport));
  }
 }
 // Large type gets full-width details and reply rows, including at short phone heights.
 for(const [width,height,scale] of [[320,568,200],[390,844,200],[430,932,250],[768,1024,250]]){
  await portal.setViewportSize({width,height});
  await portal.evaluate(scale=>document.documentElement.style.fontSize=scale+'%',scale);
  for(const card of await portal.locator('#portal-events .portal-event').all()){
   const layout=await card.evaluate(n=>{
    const details=n.querySelector('.portal-event-details'),practical=n.querySelector('.portal-event-practical');
    const replies=n.querySelector('.portal-reply-switch'),rail=n.closest('.portal-agenda-day-row').querySelector('.portal-agenda-day');
    const text=[n.querySelector('h3'),n.querySelector('.portal-overview-open span'),...n.querySelectorAll('.portal-event-meta > :last-child'),...replies.querySelectorAll('button')];
    return {stacked:replies.getBoundingClientRect().top>=practical.getBoundingClientRect().bottom&&replies.clientWidth===details.clientWidth,
     railClear:rail.getBoundingClientRect().bottom<=n.getBoundingClientRect().top&&rail.scrollWidth<=rail.clientWidth+1,
     clothingVisible:n.querySelector('.portal-clothing-full').getClientRects().length>0,
     overflow:[...[n,details].filter(el=>el.scrollWidth>el.clientWidth+1),...text.filter(el=>{
      const bounds=el.getBoundingClientRect(),range=document.createRange();
      range.selectNodeContents(el);
      return el.scrollWidth>el.clientWidth+1||[...range.getClientRects()].some(r=>r.left<bounds.left-1||r.right>bounds.right+1);
     })].map(el=>el.className||el.textContent)};
   });
   assert.deepEqual(layout,{stacked:true,railClear:true,clothingVisible:true,overflow:[]},'room for enlarged text '+width+'/'+scale);
   const overview=card.getByRole('button',{name:'Rückmeldungen ansehen'});
   await overview.evaluate(button=>button.scrollIntoView({block:'center',behavior:'instant'}));
   const geometry=await overview.evaluate(n=>{
    const button=n.getBoundingClientRect(),main=document.getElementById('deckel-main').getBoundingClientRect();
    return {top:button.top,bottom:button.bottom,mainTop:main.top,mainBottom:main.bottom};
   });
   assert.ok(geometry.top>=geometry.mainTop-1&&geometry.bottom<=geometry.mainBottom+1,'last action remains reachable '+JSON.stringify({width,height,scale,geometry}));
  }
 }
 for(const viewport of [{width:320,height:740},{width:390,height:844},{width:844,height:390},{width:768,height:1024},{width:1180,height:820}])for(const scale of [100,200]){await portal.setViewportSize(viewport);await portal.evaluate(scale=>document.documentElement.style.fontSize=scale+'%',scale);await portal.evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)));const boxes=await portal.evaluate(()=>{const main=document.getElementById('deckel-main'),header=document.querySelector('.deckel-header'),nav=document.getElementById('deckel-nav'),button=document.getElementById('memberCheckinButton'),m=main.getBoundingClientRect(),h=header.getBoundingClientRect(),n=nav.getBoundingClientRect(),b=button.getBoundingClientRect();return {mainTop:m.top,mainBottom:m.bottom,mainHeight:m.height,headerTop:h.top,headerBottom:h.bottom,navTop:n.top,buttonTop:b.top,buttonBottom:b.bottom,buttonLeft:b.left,buttonRight:b.right,buttonWidth:b.width,buttonHeight:b.height,width:innerWidth,height:innerHeight,overflow:main.scrollWidth>main.clientWidth+1||button.scrollWidth>button.clientWidth+1||header.scrollWidth>header.clientWidth+1};});assert.ok(boxes.headerBottom<=boxes.mainTop+1&&boxes.mainBottom<=boxes.navTop+1&&boxes.buttonTop>=boxes.navTop&&boxes.buttonTop>=boxes.mainBottom,'the fixed menu action stays below the agenda '+JSON.stringify({viewport,scale,boxes}));assert.ok(boxes.buttonTop>=0&&boxes.buttonBottom<=boxes.height&&boxes.buttonLeft>=0&&boxes.buttonRight<=boxes.width&&boxes.buttonHeight>=44&&boxes.buttonWidth>=44);assert.ok(boxes.mainHeight>100,'content remains scrollable even in landscape '+JSON.stringify({viewport,scale,boxes}));assert.equal(boxes.overflow,false);const before=await launch.boundingBox();await portal.evaluate(()=>{const main=document.getElementById('deckel-main');main.scrollTo({top:main.scrollHeight,behavior:'instant'});});const after=await launch.boundingBox();assert.ok(Math.abs(before.y-after.y)<1,'QR action remains stationary while appointment content scrolls');}
 await portal.evaluate(()=>document.documentElement.style.fontSize='100%');await portal.setViewportSize({width:390,height:844});await portal.locator('#deckel-main').evaluate(n=>n.scrollTo({top:100,behavior:'instant'}));const previousScroll=await portal.locator('#deckel-main').evaluate(n=>n.scrollTop);await portal.evaluate(()=>{
  const c=document.createElement('canvas');c.width=c.height=64;
  const ctx=c.getContext('2d');ctx.fillRect(0,0,64,64);
  setInterval(()=>ctx.fillRect(0,0,64,64),50);
  Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async options=>{window.qaFacing=options.video.facingMode.ideal;return window.qaStream=c.captureStream(10);}}});
  window.jsQR=()=>window.qaQr?{data:window.qaQr}:null;
 });
 await launch.click();const scanner=portal.locator('.portal-checkin-dialog');
 await scanner.getByText('Halte die Kamera auf den QR-Code am Gerätehaus.').waitFor();
 assert.equal(await portal.evaluate(()=>qaFacing),'environment','the menu item opens the back camera directly');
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
  assert.equal(await launch.isVisible(),true,'QR action remains in the menu: '+target);
  assert.equal(await portal.locator('#portal-today-date').isVisible(),false);
 }
 await portal.evaluate(()=>{
  DeckelMobile.jump('portal-section');
  document.getElementById('deckel-main').scrollTop=150;
  DeckelMobile.show(false);DeckelMobile.show(true);
 });
 assert.equal(await portal.locator('#deckel-main').evaluate(n=>n.scrollTop),0,'the agenda opens at the top');
 assert.equal(await portal.evaluate(()=>document.activeElement.id),'portal-menu-title');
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
 assert.equal(await vacation.locator('.portal-agenda-day-mark[data-kind=school]').textContent(),'Weihnachtsferien');
 assert.equal(await vacation.evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(252, 249, 233)','the holiday tint is on the full row');
 assert.equal(await vacation.locator('time').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(233, 237, 240)','a quiet date keeps its neutral background');
 assert.equal(await vacation.locator('[data-kind=school]').evaluate(n=>getComputedStyle(n).backgroundColor),'rgba(0, 0, 0, 0)','the holiday label has no badge');
 assert.equal(await both.locator('.portal-agenda-day-mark[data-kind=public]').textContent(),'1. Weihnachtsfeiertag');
 assert.equal(await both.locator('time').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(227, 243, 221)');
 assert.match(await both.locator('time').getAttribute('aria-label'),/Weihnachtsfeiertag.*Weihnachtsferien/);
 for(const width of [320,390,844]){
  await portal.setViewportSize({width,height:width===844?390:740});
  const entry=both.locator('.portal-agenda-entry'),toggle=entry.locator('.portal-agenda-toggle');
  await toggle.click();
  const bounds=await expandedGeometry(entry);
  assert.ok(bounds.full&&bounds.dateClear&&bounds.mainFits,'holiday markers preserve full width '+width);
  assert.ok(await both.locator('.portal-agenda-day-marks').evaluate(n=>n.getBoundingClientRect().bottom<=n.closest('.portal-agenda-day-row').querySelector('.portal-agenda-entry').getBoundingClientRect().top));
  await toggle.click();
 }
 await portal.clock.setFixedTime(new Date('2026-12-25T12:00:00Z'));
 await reloadAppointments();
 assert.equal(await both.locator('time[aria-current=date]').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(120, 43, 60)');
 assert.deepEqual(await both.locator('.portal-agenda-day-mark').allTextContents(),['1. Weihnachtsfeiertag','Weihnachtsferien']);
 assert.equal(await both.locator('.portal-agenda-featured').count(),1,'upcoming appointment on today is still highlighted');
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
