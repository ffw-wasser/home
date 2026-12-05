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
 const stamp=Date.now(),event={id:'qr-layout-test',title:'Allgemeine Probe · Technische Hilfe und Fahrzeugkunde',kind:'probe',sessionType:'Probe',attendanceType:'Allgemeine Probe',approved:true,start:stamp+86400000,end:stamp+90000000,location:'Gerätehaus Wasser',clothing:'Einsatzkleidung',status:'open',version:0};let layoutLeader=false,layoutSecond=false,layoutGuest=false;
 await portal.route('**/*',route=>{const u=new URL(route.request().url()),file=path.resolve(root,u.pathname.replace(/^\/home\//,''));if(u.origin==='https://ffw-wasser.github.io'&&file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});if(u.pathname==='/portal/checkin-submit'){assert.equal(route.request().postDataJSON().code,code);submissions++;return route.fulfill({json:{window:'00000000-0000-4000-8000-000000000001',state:'pending'}});}if(u.pathname==='/portal/checkin-status'){statusReads++;return route.fulfill({json:{state:'recorded'}});}if(u.origin==='https://qr.example.workers.dev')return route.fulfill({json:{configured:true,uncertainReplies:true,fetchedAt:stamp,stale:false,leader:layoutLeader,fitnessTrainer:layoutGuest,events:layoutSecond?[event,{...event,id:'qr-layout-later',start:stamp+172800000,end:stamp+176400000}]:[event],evidence:{version:1,medical:{g262:'',g263:''},breathing:null,driver:null},syncedAt:stamp}});return route.abort();});
 await portal.goto('https://ffw-wasser.github.io/home/deckel.html');await portal.locator('#h2oStartup').waitFor({state:'hidden'});await portal.waitForFunction(()=>globalThis.DeckelMobile&&globalThis.H2OPortal);assert.equal(await portal.locator('#memberCheckinButton').isVisible(),false,'hidden before portal opens');
 await portal.evaluate(async()=>{H2OIdentity.credentials=()=>({alias:'synthetic'});H2OIdentity.session=()=>({token:'synthetic-session',alias:'synthetic',revision:'test'});await H2OPortal.render({actions:{central:true,origin:'https://qr.example.workers.dev',capability:'a'.repeat(43),revision:'test'}});document.getElementById('h2o-onboarding')?.dispatchEvent(new Event('cancel',{cancelable:true}));DeckelMobile.show(true);});await portal.locator('.portal-agenda-toggle').click();
 // At enlarged text sizes, the week cells fit or give way to a full date.
 for(const width of [320,390,768])for(const scale of [150,200,250]){
  await portal.setViewportSize({width,height:1024});await portal.evaluate(scale=>document.documentElement.style.fontSize=scale+'%',scale);
  const problems=await portal.locator('#portal-events .portal-event').first().evaluate(n=>{
   const date=n.querySelector('.portal-calendar-single-day'),week=n.querySelector('.portal-calendar-week-grid');
   if(getComputedStyle(week).display==='none'){
    const label=new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(new Date(n.querySelector('time').dateTime));
    return date.offsetHeight>0&&date.textContent===label&&date.scrollWidth<=date.clientWidth+1?[]:['full date missing or clipped'];
   }
   const cells=[...n.querySelectorAll('.portal-calendar-week-cell')];const old=cells.map(c=>c.querySelector('strong').textContent);cells.forEach((c,i)=>c.querySelector('strong').textContent=String(25+i));
   const failures=[];
   for(const cell of cells){const bounds=cell.getBoundingClientRect();for(const text of cell.children){const range=document.createRange();range.selectNodeContents(text);const r=range.getBoundingClientRect();if(r.left<bounds.left-1||r.right>bounds.right+1)failures.push(text.textContent);}}
   cells.forEach((c,i)=>c.querySelector('strong').textContent=old[i]);return failures;
  });assert.deepEqual(problems,[],'separate readable calendar days '+width+'/'+scale);
 }
 await portal.evaluate(()=>document.documentElement.style.fontSize='100%');await portal.setViewportSize({width:390,height:844});
 const launch=portal.locator('#memberCheckinButton');assert.equal(await launch.innerText(),'Check-in');
 assert.equal(await launch.locator('.portal-icon-checkin').count(),1);
 assert.equal(await portal.locator('#deckel-nav #memberCheckinButton').count(),1);
 assert.equal(await portal.locator('.deckel-header #memberCheckinButton, #portal-section #memberCheckinButton').count(),0);
 assert.equal(await portal.locator('.deckel-header #portal-today-date').isVisible(),true);
 assert.equal(submissions,0,'the menu does not send a check-in before scanning');
 // An expanded appointment can be scrolled to its reply controls.
 for(const status of ['open','yes','excused','maybe']){
  event.status=status;await portal.evaluate(async()=>{await H2OPortal.render({actions:{central:true,origin:'https://qr.example.workers.dev',capability:'a'.repeat(43),revision:'test'}});});
  const entry=portal.locator('#portal-events .portal-agenda-entry').first();
  if(status!=='open')assert.equal(await entry.evaluate(n=>n.hasAttribute('open')),false,'a newly received reply closes the appointment');
  if(!await entry.evaluate(n=>n.hasAttribute('open')))await entry.locator('.portal-agenda-toggle').click();
  const colours=await portal.locator('#portal-events .portal-event').first().evaluate(n=>({card:getComputedStyle(n).backgroundColor,border:['Top','Right','Bottom','Left'].map(side=>getComputedStyle(n)['border'+side+'Color']),day:getComputedStyle(n.querySelector('.is-event-day strong')).backgroundColor,button:n.querySelector('[aria-pressed=true]')?getComputedStyle(n.querySelector('[aria-pressed=true]')).backgroundColor:null}));assert.equal(colours.card,'rgb(255, 255, 255)','reply never recolours the complete card');assert.deepEqual(colours.border,['rgb(118, 44, 58)',...Array(3).fill('rgb(204, 214, 224)')],'Bordeaux top marks the card start; other edges remain neutral');if(status!=='open'){assert.notEqual(colours.button,'rgba(0, 0, 0, 0)','chosen reply has a subtle tinted surface');assert.equal(colours.day,{yes:'rgb(40, 125, 73)',excused:'rgb(244, 197, 66)',maybe:'rgb(232, 117, 36)'}[status],'consistent green, yellow and orange reply colors');}
  const dayStyle=await portal.locator('#portal-events .portal-event').first().evaluate(n=>{const selected=n.querySelector('.is-event-day'),normal=n.querySelector('.portal-calendar-week-cell:not(.is-event-day)'),number=selected.querySelector('strong'),weekday=selected.querySelector('span'),style=getComputedStyle(number);return {border:style.outlineColor,color:style.color,weekdayAbove:weekday.getBoundingClientRect().bottom<number.getBoundingClientRect().top-3,weekdayBackground:getComputedStyle(weekday).backgroundColor,cover:getComputedStyle(n.querySelector('.portal-calendar-week-grid'),'::before').content,ratio:number.getBoundingClientRect().width/normal.querySelector('strong').getBoundingClientRect().width,labels:n.querySelectorAll('.portal-calendar-event-marker').length,selectedFilter:getComputedStyle(selected.querySelector('strong')).filter,coveredFilter:getComputedStyle(normal.querySelector('strong')).filter,weekdaysSharp:[...n.querySelectorAll('.portal-calendar-week-cell>span')].every(e=>getComputedStyle(e).filter==='none'),maskBorder:getComputedStyle(n.querySelector('.portal-calendar-week-grid'),'::before').borderTopWidth};});
  assert.equal(dayStyle.border,'rgb(118, 44, 58)','Bordeaux contour stays visible for every reply');assert.ok(dayStyle.ratio>1.2&&dayStyle.ratio<1.25,'event day is visibly enlarged');assert.equal(dayStyle.color,status==='open'?'rgb(118, 44, 58)':status==='yes'?'rgb(255, 255, 255)':'rgb(45, 33, 10)');assert.equal(dayStyle.labels,0,'no extra Termin caption');assert.equal(dayStyle.weekdayAbove,true,'weekday stays above the number frame');assert.equal(dayStyle.weekdayBackground,'rgba(0, 0, 0, 0)','weekday stays outside the status field');assert.notEqual(dayStyle.cover,'none','one continuous plastic cover spans the week');assert.equal(dayStyle.selectedFilter,'none','event day remains sharp');assert.equal(dayStyle.weekdaysSharp,true,'all weekday labels remain sharp');assert.equal(dayStyle.maskBorder,'1px','mask has a fine upper edge');assert.equal(dayStyle.coveredFilter,'blur(0.25px)','other days sit under a subtly softened plastic mask');
  for(const viewport of [{width:320,height:568},{width:375,height:667},{width:390,height:780},{width:390,height:844},{width:768,height:1024}]){
   await portal.setViewportSize(viewport);await portal.locator('#deckel-main').evaluate(n=>n.scrollTo({top:0,behavior:'instant'}));
   const extra=await portal.locator('#portal-events .portal-event').first().evaluate(n=>{const day=n.querySelector('.portal-calendar-week-cell'),clone=day.cloneNode(true);clone.classList.add('has-more-events');clone.classList.remove('is-event-day');day.parentNode.append(clone);const s=getComputedStyle(clone,'::after'),data={colour:s.backgroundColor,width:parseFloat(s.width),bottom:parseFloat(s.bottom)};clone.remove();return data;});assert.equal(extra.colour,'rgb(181, 47, 67)');assert.ok(extra.width>=10&&extra.bottom<0,'additional appointment dot is large and below the numbers');
   const month=await portal.locator('#portal-events .portal-event').first().evaluate(n=>{const leaf=n.querySelector('.portal-month-tab').getBoundingClientRect(),topic=n.querySelector('h3').getBoundingClientRect();const card=n.getBoundingClientRect(),details=n.querySelector('.portal-event-details'),meta=n.querySelector('.portal-event-practical'),choices=n.querySelector('.portal-choices');return {width:leaf.width,height:leaf.height,bottom:leaf.bottom,topicTop:topic.top,above:leaf.top<card.top,beside:!choices||choices.getBoundingClientRect().left>=meta.getBoundingClientRect().right};});assert.ok(month.width>=30&&month.height>=24&&month.bottom<=month.topicTop+1&&!month.above&&month.beside,'month leaf hangs down without covering the topic '+JSON.stringify({viewport,month}));
   const band=await portal.locator('#portal-events .portal-event').first().evaluate(n=>{const grid=n.querySelector('.portal-calendar-week-grid'),number=n.querySelector('.is-event-day strong'),cover=getComputedStyle(grid,'::before'),rect=number.getBoundingClientRect(),top=grid.getBoundingClientRect().top+parseFloat(cover.top);return {reflow:getComputedStyle(grid).gridTemplateColumns.split(' ').length<7,hidden:cover.display==='none',top:Math.abs(top-(rect.top+1)),bottom:Math.abs(top+parseFloat(cover.height)-(rect.bottom-1))};});if(band.reflow)assert.equal(band.hidden,true,'each reflowed day remains clear without a cross-row band');else assert.ok(band.top<1.5&&band.bottom<1.5,'narrow band enters the sides inside the red frame '+JSON.stringify({viewport,band}));

   const fit=await portal.locator('#portal-events .portal-event').first().evaluate(n=>{n.scrollIntoView({block:'start',behavior:'instant'});const card=n.getBoundingClientRect(),main=document.getElementById('deckel-main').getBoundingClientRect();return {top:card.top,bottom:card.bottom,mainTop:main.top,mainBottom:main.bottom,buttons:[...n.querySelectorAll('.portal-choices button')].map(b=>{const r=b.getBoundingClientRect();return {height:r.height,bottom:r.bottom,overflow:b.scrollWidth>b.clientWidth+1};})};});
   assert.ok(fit.top>=fit.mainTop-1&&fit.bottom<=fit.mainBottom-2,'whole appointment fits '+JSON.stringify({viewport,status,fit}));
   assert.ok(fit.buttons.length===3&&fit.buttons.every(b=>b.height>=44&&b.bottom<fit.mainBottom&&!b.overflow),'all replies remain visible and tappable '+JSON.stringify({viewport,status,fit}));
  }
 }
 // Later cards and the leader's additional action also fit when scrolled into view.
 layoutLeader=true;layoutSecond=true;event.status='yes';await portal.evaluate(async()=>{await H2OPortal.render({actions:{central:true,origin:'https://qr.example.workers.dev',capability:'a'.repeat(43),revision:'test'}});});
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
    const replies=n.querySelector('.portal-reply-switch'),month=n.querySelector('.portal-month-tab'),badges=n.querySelector('.portal-event-badges');
    const text=[n.querySelector('h3'),n.querySelector('.portal-overview-open span'),...n.querySelectorAll('.portal-event-meta > :last-child'),...replies.querySelectorAll('button')];
    return {stacked:replies.getBoundingClientRect().top>=practical.getBoundingClientRect().bottom&&replies.clientWidth===details.clientWidth,
     monthClear:month.getBoundingClientRect().bottom<=badges.getBoundingClientRect().top,
     clothingVisible:n.querySelector('.portal-clothing-full').getClientRects().length>0,
     overflow:[...[n,details].filter(el=>el.scrollWidth>el.clientWidth+1),...text.filter(el=>{
      const bounds=el.getBoundingClientRect(),range=document.createRange();
      range.selectNodeContents(el);
      return el.scrollWidth>el.clientWidth+1||[...range.getClientRects()].some(r=>r.left<bounds.left-1||r.right>bounds.right+1);
     })].map(el=>el.className||el.textContent)};
   });
   assert.deepEqual(layout,{stacked:true,monthClear:true,clothingVisible:true,overflow:[]},'room for enlarged text '+width+'/'+scale);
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
