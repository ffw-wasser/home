// Real portal/Worker with synthetic identity; all external calendar traffic blocked.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{randomBytes,createHash}=require('node:crypto'),{chromium,webkit}=require('playwright'),{fixture}=require('./helpers/portal-fixture.cjs');
const root=path.resolve(__dirname,'..');
(async()=>{const f=await fixture(),person=f.people[0],token=randomBytes(32).toString('base64url');
 f.sql.prepare('INSERT INTO portal_identity_sessions(token_hash,alias,revision,credential,created_at,expires_at) VALUES(?,?,?,?,?,?)').run(createHash('sha256').update('portal-session:'+token).digest('base64url'),person.alias,person.revision,'fixture-'+person.alias,Date.now(),Date.now()+86400000);
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch({headless:true});try{const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,serviceWorkers:'block'}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));let preferenceMode='normal';
 await page.addInitScript(()=>{class NotificationMock{static permission='default';static requestPermission(){throw Error('No real permission requests in this test');}}Object.defineProperty(window,'Notification',{configurable:true,value:NotificationMock});const reg={active:{postMessage(){}},pushManager:{getSubscription:async()=>null},update:async()=>{},getNotifications:async()=>[]};Object.defineProperty(navigator,'serviceWorker',{configurable:true,value:{getRegistration:async()=>reg,register:async()=>reg,ready:Promise.resolve(reg),addEventListener(){}}});});
 await page.addInitScript(session=>{localStorage.setItem('h2o-portal-identity-v1',JSON.stringify(session));localStorage.setItem('h2o-portal-identity-mode','1');localStorage.setItem('h2o_onboarding_complete','1');},{scope:'portal',alias:person.alias,revision:person.revision,token,expiresAt:Date.now()+86400000});
 await page.context().route('**/*',async route=>{const req=route.request(),url=new URL(req.url());if(url.protocol==='blob:')return route.continue(); // WebKit exposes local image blobs to routing; no network access.
 if(url.hostname.endsWith('workers.dev')){if(url.pathname==='/portal/calendar-subscription'&&preferenceMode!=='normal')return route.fulfill({status:preferenceMode==='failure'?503:200,json:preferenceMode==='failure'?{error:'Synthetischer Ladefehler'}:{version:0,subscriptionUrl:preferenceMode==='invalid'?'https://example.test/private/basic.ics':preferenceMode==='master'?'https://calendar.google.com/calendar/ical/test-calendar/public/basic.ics':null}});const response=await f.c.worker.fetch(new Request(req.url(),{method:req.method(),headers:req.headers(),...(req.method()==='POST'?{body:req.postData()}:{})}),f.env);return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:response.headers.get('Content-Type')==='image/jpeg'?Buffer.from(await response.arrayBuffer()):await response.text()});}const file=path.resolve(root,url.pathname.replace(/^\/home\//,''));if(url.origin==='https://ffw-wasser.github.io'&&file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});return route.abort();});
 await page.goto('https://ffw-wasser.github.io/home/deckel.html?calendarConfirm='+ 'a'.repeat(64));await page.locator('#h2oStartup').waitFor({state:'hidden'});assert.equal(page.url().includes('calendarConfirm'),false);await page.evaluate(()=>DeckelMobile.jump('more-security'));
 const settings=page.locator('#identity-calendar-settings'),subscribe=settings.locator('#identity-calendar-subscribe'),apple=settings.getByRole('link',{name:'In Apple Kalender abonnieren',exact:true}),google=settings.getByRole('link',{name:'In Google Kalender abonnieren',exact:true});await settings.getByText('Feuerwehrkalender abonnieren',{exact:true}).waitFor();await subscribe.locator('summary').click();
 const cleanup=settings.locator('#identity-calendar-cleanup');await cleanup.locator('summary').click();assert.match(await cleanup.innerText(),/Abo beenden/);assert.match(await cleanup.innerText(),/normale erneute Anmeldung/);await cleanup.locator('summary').click();
 let subscriptionUrl=(await f.call('calendar-subscription')).value.subscriptionUrl;
 assert.equal(await apple.getAttribute('href'),subscriptionUrl.replace('https:','webcal:'));const googleUrl=new URL(await google.getAttribute('href'));assert.equal(googleUrl.origin,'https://calendar.google.com');assert.equal(googleUrl.searchParams.get('cid'),subscriptionUrl);assert.equal(googleUrl.searchParams.has('action'),false,'subscribe to the personal calendar, never create a date');
 const pendingStatus=settings.getByText('Kalenderabruf noch nicht erkannt.',{exact:false});
 await pendingStatus.waitFor();
 const switchApp=hidden=>page.evaluate(hidden=>{
  Object.defineProperty(document,'hidden',{configurable:true,value:hidden});
  document.dispatchEvent(new Event('visibilitychange'));
 },hidden);
 await switchApp(true);await settings.waitFor({state:'hidden'});
 await switchApp(false);await page.locator('#h2oStartup').waitFor({state:'hidden'});
 await pendingStatus.waitFor();
 await switchApp(true);await settings.waitFor({state:'hidden'});
 const feed=await f.c.worker.fetch(new Request(subscriptionUrl),f.env);assert.equal(feed.status,200);
 await switchApp(false);await page.locator('#h2oStartup').waitFor({state:'hidden'});
 await settings.getByText('Kalender zuletzt abgerufen:',{exact:false}).waitFor();
 await subscribe.getByText('Feuerwehrkalender verwalten',{exact:true}).waitFor();
 assert.equal(await apple.isVisible(),true,'refresh leaves the open settings available');
 if(process.env.CAPTURE_INVITATIONS_HELP){await subscribe.evaluate(n=>n.open=false);await page.setViewportSize({width:390,height:1700});const out=path.join(root,'assets/help/guide'),sizes=JSON.parse(fs.readFileSync(path.join(out,'screens.json'),'utf8'));await settings.screenshot({path:path.join(out,'h2o-kalenderkonto.jpg'),type:'jpeg',quality:80,animations:'disabled'});const box=await settings.boundingBox();sizes['h2o-kalenderkonto']={width:Math.round(box.width),height:Math.round(box.height)};fs.writeFileSync(path.join(out,'screens.json'),JSON.stringify(sizes,null,2)+'\n');await page.setViewportSize({width:390,height:844});await subscribe.evaluate(n=>n.open=true);}
 assert.equal(await settings.locator('input[type=email]').count(),0);assert.equal(await settings.getByRole('button',{name:'Bestätigungs-E-Mail anfordern',exact:true}).count(),0);assert.equal(await settings.locator('a[download]').count(),0,'no one-time ICS import');
 await page.evaluate(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.copiedCalendar=value;}}});});await settings.getByRole('button',{name:'Abo-Link kopieren',exact:true}).click();assert.equal(await page.evaluate(()=>copiedCalendar),subscriptionUrl);
 await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('clipboard denied');}}}));await settings.getByRole('button',{name:'Abo-Link kopieren',exact:true}).click();assert.equal(await settings.getByRole('textbox',{name:'Persönlicher Kalender-Abo-Link'}).inputValue(),subscriptionUrl);
 for(const mode of ['missing','invalid','master','failure']){preferenceMode=mode;await page.evaluate(()=>document.getElementById('identity-calendar-settings').load(true));assert.equal(await subscribe.isVisible(),false,mode+' exposes no stale or invalid subscription links');if(mode!=='missing')assert.equal(await settings.getByRole('button',{name:'Kalenderabo erneut laden'}).isVisible(),true);}
 preferenceMode='normal';await settings.getByRole('button',{name:'Kalenderabo erneut laden'}).click();await subscribe.waitFor({state:'visible'});await subscribe.locator('summary').click();assert.equal(await settings.locator('input[type=url]').isVisible(),false,'retry clears clipboard fallback and old address');
 const reset=settings.getByRole('button',{name:'Persönlichen Abo-Link zurücksetzen'});page.once('dialog',d=>d.dismiss());await reset.click();assert.equal(await apple.getAttribute('href'),subscriptionUrl.replace('https:','webcal:'));page.once('dialog',d=>d.accept());await reset.click();await settings.getByText('Neuer Abo-Link erstellt. Bitte zuerst das bisherige H₂O-Abo entfernen, danach neu abonnieren.',{exact:true}).waitFor();await pendingStatus.waitFor();await subscribe.locator('summary').click();assert.notEqual(await apple.getAttribute('href'),subscriptionUrl.replace('https:','webcal:'));subscriptionUrl=(await f.call('calendar-subscription')).value.subscriptionUrl;
 for(const width of [320,390,768])for(const scale of [100,200]){await page.setViewportSize({width,height:1000});await page.evaluate(scale=>document.documentElement.style.fontSize=scale+'%',scale);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);}
 await page.setViewportSize({width:390,height:844});await page.evaluate(()=>document.documentElement.style.fontSize='100%');
 const until=new Date(f.clock.now+180*86400000).toISOString().slice(0,10),evidence=f.c.MemberEvidence.project({breathingQualified:true,g263ValidUntil:until,agtInstructionValidUntil:until,ffiValidUntil:until});
 const groupedMembers=f.people.map((p,i)=>({id:p.memberId,name:'Testperson '+(i+1),leader:i===0,agt:i<4,evidence:i===2?{...evidence,breathing:{...evidence.breathing,ffi:''}}:evidence,replyRoles:i===0?['ATF','Maschinist']:i===3?['Maschinist']:[]}));assert.equal((await f.call('roster',{members:groupedMembers,replyFunctionsVersion:1,agtSource:'member-checkbox'},null,true)).status,200);
 for(const p of f.people.slice(0,4))assert.equal((await f.call('evidence/consent',{granted:true,textVersion:f.c.G26Consent.version,expectedVersion:0},p)).status,200);
 const ready=(await f.call('list',{},null,true)).value,job={event:ready.events[0].id},priorCopies=0,card=page.locator('#portal-event-'+job.event);
 const responsePage=await page.context().newPage(),link=await page.evaluate(id=>CalendarPresentation.responseLink(id),job.event);await responsePage.goto(link);await responsePage.locator('#chosen').waitFor({state:'visible'});assert.equal(await responsePage.locator('#chosen [data-reply]:enabled').count(),3,'answers are immediately available without administrative request');
 await responsePage.reload();await responsePage.locator('#chosen [data-reply="yes"]:enabled').waitFor();await responsePage.locator('#chosen [data-reply="yes"]').click();await responsePage.getByText('✓ Gespeichert!',{exact:true}).waitFor();await responsePage.reload();await responsePage.locator('#chosen').waitFor({state:'visible'});assert.equal(await responsePage.locator('#chosen [data-reply="yes"]').getAttribute('aria-pressed'),'true');assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM portal_calendar_invites').get().n,priorCopies,'answering from the subscription link creates no calendar copy');await responsePage.close();
 await page.evaluate(()=>DeckelMobile.jump('portal-section'));await page.waitForFunction(id=>document.getElementById('portal-event-'+id)?.dataset.status==='yes',job.event);await page.locator('.portal-agenda-toggle').first().click();await card.locator('.portal-event-date').click();assert.equal(await page.getByRole('link',{name:'Termin übernehmen – Kalenderdatei öffnen',exact:true}).count(),0);await page.getByRole('button',{name:'Schließen',exact:true}).click();
 const entry=page.locator('.portal-agenda-entry[data-event-id="'+job.event+'"]');
 const summary=entry.locator('.portal-agenda-summary'),toggle=entry.locator('.portal-agenda-toggle'),count=summary.locator('.portal-agenda-confirmed'),replyUrl='**/portal/reply';
 assert.equal(await count.isVisible(),false,'confirmation count is in the collapsed summary');
 await page.route(replyUrl,route=>route.fulfill({
  status:409,headers:{'Access-Control-Allow-Origin':'https://ffw-wasser.github.io'},json:{error:'Synthetischer Speicherkonflikt'}
 }),{times:1});
 await card.locator('[data-reply="excused"]').click();
 await card.locator('.portal-answer').filter({hasText:'Synthetischer Speicherkonflikt'}).waitFor();
 assert.equal(await entry.evaluate(n=>n.hasAttribute('open')),true,'failed writes leave the card open');
 assert.equal(await entry.locator('.portal-agenda-status').innerText(),'✓ Dabei');
 for(const [answer,background,ink] of [['excused','rgb(244, 197, 66)','rgb(102, 80, 6)'],['maybe','rgb(232, 117, 36)','rgb(122, 53, 8)'],['yes','rgb(40, 125, 73)','rgb(23, 86, 49)']]){
  const button=card.locator('button[data-reply="'+answer+'"]');await button.press('Enter');await page.waitForFunction(({id,answer})=>document.getElementById('portal-event-'+id)?.dataset.status===answer,{id:job.event,answer});
  assert.equal(await entry.evaluate(n=>n.hasAttribute('open')),false,'a confirmed reply collapses the card');
  assert.equal(await entry.locator('.portal-agenda-status').getAttribute('data-state'),answer);
  assert.equal(await count.innerText(),answer==='yes'?'1 Zusage':'0 Zusagen');
  assert.equal(await count.isVisible(),true);
  assert.equal(await toggle.evaluate(n=>n===document.activeElement),true,'keyboard focus returns to the collapsed summary');
  await toggle.click();
  assert.equal(await button.getAttribute('aria-pressed'),'true','reopening retains the selected reply');
  assert.deepEqual(await button.evaluate(n=>({background:getComputedStyle(n,"::before").backgroundColor,ink:getComputedStyle(n).color})),{background,ink},'Status colors match Apple and Android widgets: '+answer);
 }
 await toggle.click();
 const quickReply=summary.locator('button[data-reply-cycle]');
 await summary.locator('.portal-agenda-topic').click();
 assert.equal(await toggle.getAttribute('aria-expanded'),'false','the card title does not expand the appointment');
 // A slow/uncertain write leaves the confirmed choice intact and exposes retry where it was initiated.
 await page.setViewportSize({width:320,height:680});await page.evaluate(()=>document.documentElement.style.fontSize='200%');
 const localFeedback=summary.locator('.portal-agenda-reply-feedback');
 const localRetry=summary.getByRole('button',{name:'Erneut prüfen',exact:true});
 const requests=[];const recordRequest=request=>{if(new URL(request.url()).pathname==='/portal/reply')requests.push(request.postDataJSON());};
 page.on('request',recordRequest);
 let unblockReply;const slowReply=new Promise(resolve=>{unblockReply=resolve;});
 await page.route(replyUrl,async route=>{await slowReply;return route.fulfill({status:503,headers:{'Access-Control-Allow-Origin':'https://ffw-wasser.github.io'},json:{error:'Synthetischer Verbindungsfehler'}});},{times:1});
 try{
  await quickReply.press('Enter');
  await localFeedback.getByText('Speichert …',{exact:true}).waitFor();
  assert.equal(await quickReply.getAttribute('data-state'),'yes');
  assert.equal(await count.innerText(),'1 Zusage');
  assert.equal(await quickReply.getAttribute('aria-disabled'),'true');
  assert.equal(await card.isVisible(),false);
 }finally{unblockReply();}
 await localFeedback.getByText('Nicht bestätigt',{exact:true}).waitFor();
 await localRetry.waitFor();
 assert.equal(await page.locator('#portal-retry').isVisible(),false,'the card is the only visible place to retry');
 assert.equal(await quickReply.getAttribute('data-state'),'yes','a failed write must not switch the confirmed status');
 assert.equal(await localRetry.evaluate(n=>{
  const button=n.getBoundingClientRect(),card=n.closest('.portal-agenda-summary').getBoundingClientRect();
  return button.height>=44&&button.left>=card.left&&button.right<=card.right&&document.documentElement.scrollWidth<=innerWidth;
 }),true,'retry fits the collapsed card with large text on a 320px phone');
 await localRetry.press('Enter');
 await localFeedback.getByText('Gespeichert',{exact:true}).waitFor();
 assert.equal(await quickReply.getAttribute('data-state'),'excused');
 assert.equal(await count.innerText(),'0 Zusagen');
 assert.equal(await toggle.getAttribute('aria-expanded'),'false');
 assert.equal(await localRetry.isVisible(),false);
 assert.equal(await quickReply.evaluate(n=>n===document.activeElement),true,'focus returns to the status after the retry');
 assert.equal(requests.length,2);
 assert.equal(requests[0].requestId,requests[1].requestId,'retry checks the same storage operation');
 page.off('request',recordRequest);
 await page.setViewportSize({width:390,height:844});await page.evaluate(()=>document.documentElement.style.fontSize='100%');
 for(const [answer,countLabel] of [['maybe','0 Zusagen'],['yes','1 Zusage']]){
  await quickReply.click();
  await quickReply.locator('..').locator('[data-state="'+answer+'"]').waitFor();
  assert.equal(await toggle.getAttribute('aria-expanded'),'false','quick replies keep the card collapsed');
  assert.equal(await count.innerText(),countLabel);
  assert.equal(await card.isVisible(),false);
 }
 assert.equal((await f.call('list',{},person)).value.events.find(event=>event.id===job.event).status,'yes');
 await toggle.press('Enter');
 assert.equal(await toggle.getAttribute('aria-expanded'),'true');
 assert.equal(await quickReply.isVisible(),false);
 for(const person of f.people.slice(1))await f.call('subscribe',{endpoint:'https://fcm.googleapis.com/'+person.memberId},person);
 await f.call('reply',{eventId:job.event,status:'excused',expectedVersion:0,requestId:crypto.randomUUID()},f.people[1]);
 for(const person of f.people.slice(2))assert.equal((await f.call('reply',{eventId:job.event,status:'yes',expectedVersion:0,requestId:crypto.randomUUID()},person)).status,200);
 await card.getByRole('button',{name:'Rückmeldungen ansehen',exact:true}).click();const overview=page.locator('.portal-overview-dialog');await overview.getByRole('button',{name:'Erinnerung abschicken',exact:true}).waitFor();const groups=overview.locator('.portal-reply-functions');await groups.waitFor();assert.equal(await groups.getByRole('heading',{name:'Gruppenführer (1)',exact:true}).count(),1);assert.equal(await groups.getByRole('heading',{name:'Atemschutz (1)',exact:true}).count(),1);for(const [role,name] of [['GF','Testperson 1'],['AGT','Testperson 3'],['Maschinist','Testperson 4'],['other','Testperson 5']]){assert.equal((await groups.locator('[data-reply-function="'+role+'"] .portal-overview-names').innerText()).trim(),name);}assert.equal(await groups.getByText('Testperson 1',{exact:true}).count(),1);assert.equal(await groups.getByText('Testperson 3',{exact:true}).count(),1);assert.equal(await groups.getByText('Testperson 2',{exact:true}).count(),0);
 assert.equal(await groups.locator('.portal-reply-breathing-check').innerText(),'Testperson 3');assert.equal(await groups.locator('.portal-reply-breathing-check').getAttribute('aria-label'),'Testperson 3 · Atemschutz-Nachweise prüfen');assert.equal(await groups.locator('.portal-reply-breathing-check').evaluate(n=>getComputedStyle(n).color),'rgb(185, 80, 0)');
 for(const width of [320,390,768])for(const scale of [100,200]){await page.setViewportSize({width,height:1000});await page.evaluate(scale=>document.documentElement.style.fontSize=scale+'%',scale);assert.equal(await overview.evaluate(n=>n.scrollWidth<=n.clientWidth+1),true,'grouped overview fits '+width+'/'+scale+' '+JSON.stringify(await overview.evaluate(n=>({client:n.clientWidth,scroll:n.scrollWidth,items:[...n.querySelectorAll('*')].filter(x=>x.scrollWidth>x.clientWidth+1).map(x=>({tag:x.tagName,class:x.className,w:x.clientWidth,s:x.scrollWidth,text:x.textContent.slice(0,40)}))}))));}await page.setViewportSize({width:390,height:844});await page.evaluate(()=>document.documentElement.style.fontSize='100%');
 page.once('dialog',d=>d.dismiss());await overview.getByRole('button',{name:'Erinnerung abschicken',exact:true}).click();assert.equal(f.sends.length,0,'cancel sends nothing');page.once('dialog',d=>d.accept());await overview.getByRole('button',{name:'Erinnerung abschicken',exact:true}).click();await overview.getByRole('button',{name:'Versand fortsetzen',exact:true}).waitFor();await overview.getByRole('button',{name:'Versand fortsetzen',exact:true}).click();await overview.getByRole('button',{name:'Erinnerung abgeschickt',exact:true}).waitFor();assert.equal(f.sends.length,3);assert.equal(f.sends.some(x=>x.url.endsWith('/member-2')),false);assert.equal(await overview.getByRole('button',{name:'Erinnerung abgeschickt',exact:true}).isDisabled(),true);
 if(process.env.CAPTURE_GF_REMINDER_HELP){await page.setViewportSize({width:390,height:1700});await overview.evaluate(n=>n.scrollTop=0);await overview.screenshot({path:path.join(root,'assets/help/guide/h2o-gf-erinnerung.jpg'),type:'jpeg',quality:80,animations:'disabled'});const box=await overview.boundingBox(),file=path.join(root,'assets/help/guide/screens.json'),sizes=JSON.parse(fs.readFileSync(file,'utf8'));sizes['h2o-gf-erinnerung']={width:Math.round(box.width),height:Math.round(box.height)};fs.writeFileSync(file,JSON.stringify(sizes,null,2)+'\n');}
 await overview.getByRole('button',{name:'Schließen',exact:true}).click();

 // Provider failures must remain visible after a later successful batch.
 f.clock.now+=61000;f.c.NativePush.ready=()=>true;f.c.NativePush.send=async()=>new Response(JSON.stringify({reason:'InvalidProviderToken'}),{status:403});
 assert.equal((await f.call('native-push',{action:'subscribe',deviceToken:'ab'.repeat(32)},f.people[2])).status,200);
 await card.getByRole('button',{name:'Rückmeldungen ansehen',exact:true}).click();page.once('dialog',d=>d.accept());await overview.getByRole('button',{name:'Erinnerung abschicken',exact:true}).click();
 await overview.getByRole('button',{name:'Versand fortsetzen',exact:true}).waitFor();await overview.getByRole('button',{name:'Versand fortsetzen',exact:true}).click();
 await overview.getByRole('button',{name:'Versand beendet · Fehler siehe unten',exact:true}).waitFor();
 const feedback=overview.locator('p[role=status]');assert.match(await feedback.innerText(),/3 Handy-Mitteilungen angenommen · 1 fehlgeschlagen/);assert.match(await feedback.innerText(),/iPhone-App: HTTP 403 · InvalidProviderToken/);
 for(const width of [320,390])for(const scale of [100,200]){await page.setViewportSize({width,height:1100});await page.evaluate(scale=>document.documentElement.style.fontSize=scale+'%',scale);assert.equal(await overview.evaluate(n=>n.scrollWidth<=n.clientWidth+1),true,'failure details fit small screens and doubled text');}
 await page.setViewportSize({width:390,height:1700});await page.evaluate(()=>document.documentElement.style.fontSize='100%');const out=path.join(root,'qa/push-failure-feedback');fs.mkdirSync(out,{recursive:true});await overview.screenshot({path:path.join(out,'push-failure-feedback.png'),animations:'disabled'});
 if(!process.env.CAPTURE_INVITATIONS_TERMS_HELP){
  await overview.getByRole('button',{name:'Schließen',exact:true}).click();
  const roster=groupedMembers.map(member=>({...member,replyRoles:member.replyRoles.filter(role=>role!=='Maschinist')}));
  assert.equal((await f.call('roster',{members:roster,replyFunctionsVersion:1,agtSource:'member-checkbox'},null,true)).status,200);
  const cal=(await f.call('list',{},null,true)).value,event=cal.events[0];
  const classified=await f.call('classify',{eventId:event.id,kind:'probe',approved:true,expectedVersion:cal.rulesVersion,staffingRequirements:{minimum:3,roles:{GF:1,Maschinist:1}}},null,true);
  assert.equal(classified.status,200);
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>document.getElementById('portal-refresh').onclick());
  const eventCard=page.locator('#portal-events .portal-event').first(),notice=eventCard.locator('.portal-fitness-participation');
  await notice.filter({hasText:/Es fehlt noch 1 Maschinist/}).waitFor();
  await eventCard.getByRole('button',{name:'Rückmeldungen ansehen',exact:true}).click();
  const proposal=overview.locator('.portal-staffing-proposal');
  await proposal.locator('summary').waitFor();
  assert.equal(await proposal.locator('dl').isVisible(),false);
  await proposal.locator('summary').click();
  await proposal.getByText('Testperson 1',{exact:true}).waitFor();
  await overview.getByRole('button',{name:'Schließen',exact:true}).click();
  // The actual GF entry point: add a reusable JPEG, prepare the link, and
  // immediately paint the same saved preview on the expanded and compact card.
  await eventCard.getByRole('button',{name:'Rückmeldungen ansehen',exact:true}).click();
  await overview.getByRole('button',{name:/Termin in WhatsApp teilen:/}).click();
  const tools=overview.locator('.portal-motif-tools');
  await tools.getByRole('button',{name:'Motiv speichern & Link vorbereiten'}).waitFor();
  const pick=tools.getByRole('combobox'),prepareMotif=tools.getByRole('button',{name:'Motiv speichern & Link vorbereiten'});
  const differentImages=new Set();
  for(const [key,name] of [['digitalfunk','Digitalfunk'],['brezelwuerfeln','Brezelwürfeln'],['theaternachmittag','Theaternachmittag'],['indoorcycling','Indoor Cycling'],['scheibenschlagen','Scheibenschlagen']]){
   const imageResponse=page.waitForResponse(r=>r.url().endsWith('/assets/portal/whatsapp-'+key+'.webp'));
   assert.equal(await pick.locator('option[value="'+key+'"]').textContent(),name);
   await pick.selectOption(key);
   assert.equal((await imageResponse).status(),200);
   await page.waitForFunction(()=>!Array.from(document.querySelectorAll('.portal-motif-tools button')).find(b=>b.textContent.includes('Link vorbereiten'))?.disabled);
   assert.equal(await prepareMotif.isEnabled(),true);
   differentImages.add(await tools.locator('canvas').evaluate(canvas=>canvas.toDataURL()));
  }
  assert.equal(differentImages.size,5,'each preset renders a different image');
  if(process.env.CAPTURE_PORTAL_MOTIFS_HELP){
   await tools.getByRole('combobox').selectOption('digitalfunk');
   await page.waitForFunction(()=>!Array.from(document.querySelectorAll('.portal-motif-tools button')).find(b=>b.textContent.includes('Link vorbereiten'))?.disabled);
   const out=path.join(root,'assets/help/guide'),file=path.join(out,'screens.json'),sizes=JSON.parse(fs.readFileSync(file,'utf8'));
   await tools.evaluate(n=>n.scrollIntoView({block:'start'}));
   await tools.screenshot({path:path.join(out,'h2o-whatsapp-motiv.jpg'),type:'jpeg',quality:80,animations:'disabled'});
   const box=await tools.boundingBox();sizes['h2o-whatsapp-motiv']={width:Math.round(box.width),height:Math.round(box.height)};
   fs.writeFileSync(file,JSON.stringify(sizes,null,2)+'\n');
  }
  const detailOptions=tools.locator('.portal-motif-options');
  assert.equal(await detailOptions.getByRole('checkbox').isVisible(),false,'editing controls are hidden by default');
  await detailOptions.getByText('Bildoptionen',{exact:true}).click();
  await tools.getByText('Eigenes Motiv hinzufügen',{exact:true}).click();
  await page.setViewportSize({width:320,height:844});
  await page.evaluate(()=>document.documentElement.style.fontSize='200%');
  assert.equal(await tools.evaluate(n=>n.scrollWidth<=n.clientWidth+1),true,'upload controls fit 320px at 200%');
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>document.documentElement.style.fontSize='100%');
  await tools.getByLabel('Name im Katalog').fill('Digitalfunk Demo');
  await tools.getByLabel('Bilddatei').setInputFiles(path.join(root,'assets/help/guide/h2o-platztausch.jpg'));
  await tools.getByRole('button',{name:'In den Katalog aufnehmen'}).click();
  await tools.getByRole('status').getByText('Motiv im Katalog gespeichert.').waitFor();
  await tools.getByRole('button',{name:'Motiv speichern & Link vorbereiten'}).click();
  const withPicture=tools.getByRole('link',{name:'In WhatsApp teilen',exact:true});
  await withPicture.waitFor();
  assert.equal(await prepareMotif.isVisible(),false,'single primary action after the link is ready');
  for(const [width,scale] of [[320,100],[320,200],[390,100],[768,100]]){
   await page.setViewportSize({width,height:844});
   await page.evaluate(scale=>document.documentElement.style.fontSize=scale+'%',scale);
   assert.equal(await tools.evaluate(n=>n.scrollWidth<=n.clientWidth+1),true,'preview fits '+width+'px at '+scale+'%');
  }
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>document.documentElement.style.fontSize='100%');
  const message=new URL(await withPicture.getAttribute('href')).searchParams.get('text');
  const prepared=message.split('\n').at(-1);
  assert.match(prepared,/\/terminvorschau\//);
  assert.match(new URL(await tools.getByRole('link',{name:'Ohne Bild teilen'}).getAttribute('href')).searchParams.get('text'),/termin.html\?event=/);
  await overview.getByRole('button',{name:'Schließen',exact:true}).click();
  const cardImage=eventCard.locator('.portal-motif-hero');
  assert.equal(await cardImage.getAttribute('src'),prepared+'.jpg');
  await cardImage.evaluate(n=>n.decode());
  assert.equal(await cardImage.evaluate(n=>n.naturalWidth),1200);
  const eventEntry=eventCard.locator('..'),agendaToggle=eventEntry.locator('.portal-agenda-toggle');
  await agendaToggle.click();
  await eventEntry.locator('.portal-motif-thumb').waitFor({state:'visible'});
  assert.equal(await cardImage.isVisible(),false);
  await agendaToggle.click();
  await eventCard.getByRole('button',{name:'Rückmeldungen ansehen',exact:true}).click();
  await overview.getByRole('button',{name:/Termin in WhatsApp teilen:/}).click();
  await detailOptions.getByText('Bildoptionen',{exact:true}).click();
  await tools.getByRole('button',{name:'Motiv vom Termin entfernen'}).click();
  await tools.getByRole('status').getByText('Motiv vom Termin entfernt.').waitFor();
  assert.equal(await cardImage.count(),0);
  await overview.getByRole('button',{name:'Schließen',exact:true}).click();
  const overviewUrl='**/portal/overview';
  const overviewFixture=await f.call('overview',{eventId:job.event},person);
  const plannedRoles=['GF','Maschinist','ATF','ATM','WTF','WTM','STF','STM','Melder'];
  const crews=['LF10','TSF'].flatMap(vehicle=>plannedRoles.slice(0,vehicle==='TSF'?6:9).map((role,index)=>({
   role,vehicle,name:vehicle+' Testperson '+index,
   ...(role==='WTF'?{name:vehicle==='LF10'?'Becker Nina':'Bender Nina',shortName:vehicle==='LF10'?'Nina Bec.':'Nina Ben.'}:{}),
   ...(index===0?{additionalRoles:['Maschinist','AGT']}:index===1?{additionalRoles:['GF']}:{}),
   withoutBreathing:index===5
  }))).filter(assignment=>assignment.vehicle!=='TSF'||assignment.role!=='WTM');
  assert.equal(overviewFixture.status,200);
  const swapRows=crews.map(({role,vehicle})=>({key:vehicle+':'+role,role,vehicle,targets:{}}));
  const melder=swapRows.find(x=>x.key==='LF10:Melder'),driver=swapRows.find(x=>x.key==='LF10:Maschinist');
  swapRows.push({key:'R:0',role:'Reserve',name:'Beispiel Reserve',targets:{[melder.key]:'',[driver.key]:'Fahrberechtigung für LF10 fehlt.'}});
  melder.targets['R:0']='';melder.targets['LF10:WTF']='';melder.targets[driver.key]='Fahrberechtigung für LF10 fehlt.';
  let requestCount=0;
  let proposalFixture={unit:'Gruppe',assignments:crews,swap:{editable:true,base:'fixture-base',version:0,rows:swapRows}};
  const headers={'Access-Control-Allow-Origin':'https://ffw-wasser.github.io'};
  await page.route(overviewUrl,route=>route.fulfill({headers,json:{...overviewFixture.value,staffingProposal:proposalFixture}}));
  await page.route('**/portal/staffing-swap',route=>{
   requestCount++;const {eventId,from,to,base,version}=route.request().postDataJSON();
   assert.deepEqual({eventId,from,to,base,version},{eventId:job.event,from:'LF10:Melder',to:'R:0',base:'fixture-base',version:0});
   proposalFixture={...proposalFixture,assignments:crews.map(x=>x.vehicle==='LF10'&&x.role==='Melder'?{...x,name:'Beispiel Reserve'}:x),
    swap:{...proposalFixture.swap,changed:true,version:1,rows:swapRows.map(x=>x.key==='R:0'?{...x,name:'LF10 Testperson 8',changed:true}:x.key===melder.key?{...x,changed:true}:x)}};
   return route.fulfill({headers,json:{staffingProposal:proposalFixture}});
  });
  await eventCard.getByRole('button',{name:'Rückmeldungen ansehen',exact:true}).click();
  await proposal.locator('summary').click();
  const lf=proposal.locator('[data-vehicle="LF10"]'),tsf=proposal.locator('[data-vehicle="TSF"]');
  assert.equal(await lf.getByRole('heading',{name:'LF 10 · Gruppe'}).count(),1);
  assert.equal(await tsf.getByRole('heading',{name:'TSF · Staffel · 5 von 6 besetzt',exact:true}).count(),1);
  assert.equal(await lf.locator('.portal-staffing-seat').count(),9);
  assert.equal(await tsf.locator('.portal-staffing-seat').count(),6);
  assert.equal(await tsf.locator('[data-role="WTM"][data-open="true"]').getByText('Offen',{exact:true}).count(),1);
  assert.deepEqual(await lf.locator('.portal-staffing-row').last().locator('[data-role]').evaluateAll(seats=>seats.map(seat=>seat.dataset.role)),['STF','WTF','WTM','STM']);
  assert.equal(await lf.locator('.portal-staffing-row').last().getAttribute('data-position'),'rear-center');
  assert.deepEqual(await tsf.locator('.portal-staffing-row').last().locator('[data-role]').evaluateAll(seats=>seats.map(seat=>seat.dataset.role)),['ATF','ATM','WTF','WTM']);
  assert.deepEqual(await lf.locator('[data-role="GF"] .portal-staffing-additions > span').allTextContents(),['+ Maschinist','+ AGT']);
  assert.equal(await tsf.locator('[data-role="Maschinist"]').getByText('+ GF',{exact:true}).count(),1);
  assert.equal(await lf.getByText('Nina Bec.',{exact:true}).getAttribute('title'),'Becker Nina');
  assert.equal(await tsf.getByText('Nina Ben.',{exact:true}).count(),1);
  assert.equal(await lf.locator('[data-role="WTM"]').getByText('Ohne Atemschutz',{exact:true}).count(),1);
  for(const width of [320,390])for(const scale of [100,200]){
   await page.setViewportSize({width,height:900});
   await page.evaluate(scale=>document.documentElement.style.fontSize=scale+'%',scale);
   assert.equal(await proposal.evaluate(n=>n.scrollWidth<=n.clientWidth+1),true,'staffing proposal width '+width+' at '+scale+'%');
  }
  await page.evaluate(()=>document.documentElement.style.fontSize='100%');
  await page.setViewportSize({width:390,height:844});
  await proposal.getByRole('button',{name:'Plätze tauschen'}).click();
  const firstSeat=lf.locator('[data-role="Melder"]'),targetSeat=proposal.locator('.portal-swap-reserve [data-role="Reserve"]');
  const firstButton=firstSeat.locator('button'),color=seat=>seat.evaluate(n=>getComputedStyle(n).backgroundColor);
  const rearSeat=lf.locator('[data-role="WTF"]');
  const original=await color(firstSeat),reserveOriginal=await color(targetSeat),rearOriginal=await color(rearSeat);
  assert.equal(await firstButton.isVisible(),true);
  await firstButton.tap();
  assert.equal(await firstButton.getAttribute('aria-pressed'),'true');
  assert.equal(await firstSeat.getAttribute('data-swap'),'selected');
  assert.notEqual(await color(firstSeat),original,'a tap fills the selected card');
  assert.equal(await targetSeat.getAttribute('data-swap'),'fit');
  assert.notEqual(await color(targetSeat),reserveOriginal);
  assert.notEqual(await color(targetSeat),await color(firstSeat));
  assert.notEqual(await color(rearSeat),rearOriginal,'even a normally blue rear seat uses the target color');
  assert.equal(await color(rearSeat),await color(targetSeat));
  await firstButton.tap();
  assert.equal(await firstButton.getAttribute('aria-pressed'),'false');
  assert.equal(await color(firstSeat),original,'tapping again clears the selection');
  assert.equal(await color(targetSeat),reserveOriginal);
  assert.equal(requestCount,0);
  await firstButton.tap();
  await lf.locator('[data-role="Maschinist"] button').click();
  await proposal.getByRole('status').getByText('Fahrberechtigung für LF10 fehlt.').waitFor();
  assert.equal(requestCount,0,'ungeeignete Plätze werden nicht gespeichert');
  if(process.env.CAPTURE_PORTAL_SWAP_HELP){
   await firstButton.tap();await firstButton.tap();
   const out=path.join(root,'assets/help/guide'),file=path.join(out,'screens.json'),sizes=JSON.parse(fs.readFileSync(file,'utf8'));
   await proposal.locator('summary').evaluate(n=>n.scrollIntoView({block:'start'}));
   await overview.screenshot({path:path.join(out,'h2o-platztausch.jpg'),type:'jpeg',quality:80,animations:'disabled'});
   const box=await overview.boundingBox();sizes['h2o-platztausch']={width:Math.round(box.width),height:Math.round(box.height)};
   fs.writeFileSync(file,JSON.stringify(sizes,null,2)+'\n');
  }
  const reserve=proposal.getByRole('button',{name:'Beispiel Reserve · Reserve'});
  page.once('dialog',d=>d.dismiss());await reserve.click();assert.equal(requestCount,0);
  page.once('dialog',d=>d.accept());await reserve.click();
  await lf.locator('[data-role="Melder"]').getByText('Beispiel Reserve',{exact:true}).waitFor();assert.equal(requestCount,1);
  assert.match(await proposal.getByRole('status').innerText(),/Tausch gespeichert/);
  assert.equal(await proposal.locator('.portal-swap-reserve').getByText('LF10 Testperson 8',{exact:true}).count(),1);
  await overview.getByRole('button',{name:'Schließen',exact:true}).click();
  await page.unroute(overviewUrl);
  const ownRole=eventCard.locator('.portal-own-role');
  await ownRole.getByText('Gruppenführer',{exact:true}).waitFor();
  await eventCard.locator('[data-reply="yes"]').click();
  await page.waitForFunction(id=>document.getElementById('portal-event-'+id)?.dataset.status==='open',job.event);
  assert.equal(await entry.evaluate(n=>n.hasAttribute('open')),true,'withdrawing a reply keeps the card open');
  await ownRole.waitFor({state:'hidden'});
  assert.equal(await notice.evaluate(n=>n.offsetWidth===n.parentElement.clientWidth-2*parseFloat(getComputedStyle(n.parentElement).paddingInlineEnd)),true,'staffing uses the full width without an assignment');
  const direct=await page.context().newPage();
  await direct.goto(link);
  const directRole=direct.locator('#event-own-role');
  await direct.locator('#chosen [data-reply="yes"]:enabled').waitFor();
  assert.equal(await directRole.isVisible(),false);
  await direct.locator('#chosen [data-reply="yes"]').click();
  await directRole.filter({hasText:'Für dich vorgesehen · Gruppenführer'}).waitFor();
  await direct.close();
  await page.bringToFront();
  await page.evaluate(()=>document.getElementById('portal-refresh').onclick());
  await eventCard.locator('[data-reply="yes"][aria-pressed="true"]').waitFor({state:'attached'});
  assert.equal(await entry.evaluate(n=>n.hasAttribute('open')),false,'an externally saved reply closes the appointment');
  await entry.locator('.portal-agenda-toggle').click();
  await ownRole.getByText('Gruppenführer',{exact:true}).waitFor();
  for(const [width,scale] of [[390,100],[320,100],[390,200]]){
   await page.setViewportSize({width,height:860});
   await page.evaluate(scale=>document.documentElement.style.fontSize=scale+'%',scale);
   const layout=await ownRole.evaluate(n=>{
    const box=n.parentElement,prior=n.previousElementSibling,p=n.getBoundingClientRect(),q=prior.getBoundingClientRect();
    return {stacked:p.top>=q.bottom&&p.left===q.left,sameWidth:p.width===q.width,
     fits:box.scrollWidth<=box.clientWidth+1,height:box.getBoundingClientRect().height};
   });
   assert.ok(layout.stacked&&layout.sameWidth&&layout.fits,'both lines fit across the strip at '+width+'px / '+scale+'%');
   if(scale===100)assert.ok(layout.height<=(width===390?76:96),'the strip stays compact at '+width+'px, measured '+layout.height+'px');
  }
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>document.documentElement.style.fontSize='100%');
  if(process.env.CAPTURE_STAFFING_MEMBER_HELP){
   const out=path.join(root,'assets/help/guide'),sizes=JSON.parse(fs.readFileSync(path.join(out,'screens.json'),'utf8'));
   await eventCard.screenshot({path:path.join(out,'h2o-terminbesetzung.jpg'),type:'jpeg',quality:80,animations:'disabled'});
   const box=await eventCard.boundingBox();sizes['h2o-terminbesetzung']={width:Math.round(box.width),height:Math.round(box.height)};
   fs.writeFileSync(path.join(out,'screens.json'),JSON.stringify(sizes,null,2)+'\n');
  }
 }
 if(process.env.CAPTURE_INVITATIONS_TERMS_HELP){
  await overview.getByRole('button',{name:'Schließen',exact:true}).click();
  const list=(await f.call('list',{},person)).value;
  await page.route('**/portal/list',route=>route.fulfill({json:{...list,events:[...list.events,{...list.events[0],id:'b'.repeat(43),title:'Infoabend',start:list.events[0].start+1800000,observerOnly:true,canReply:false,canManage:false,confirmedCount:undefined,status:'open'}],leader:false}}));
  await page.setViewportSize({width:390,height:780});await page.reload();
  const observer=page.locator('.portal-event-observer').first();
  const observerSummary=page.locator('.portal-agenda-entry').filter({has:observer}).locator('.portal-agenda-summary').first();
  await summary.getByText('✓ Dabei',{exact:true}).waitFor();
  await summary.getByText('4 Zusagen',{exact:true}).waitFor();
  assert.equal(await entry.evaluate(n=>n.hasAttribute('open')),false);
  await observerSummary.getByText('Nur zur Information',{exact:true}).waitFor();
  assert.equal(await observer.locator('[data-reply]').count(),0);
  assert.equal(await observer.evaluate(node=>getComputedStyle(node).borderTopColor),'rgb(130, 188, 231)');
  assert.equal(await observer.locator('.portal-month-tab').evaluate(node=>getComputedStyle(node).backgroundColor),'rgb(130, 188, 231)');
  const arrowTransform=()=>toggle.evaluate(node=>getComputedStyle(node,'::after').transform);
  const closedArrow=await arrowTransform();
  assert.equal(await toggle.evaluate(node=>getComputedStyle(node).width),'44px');
  await toggle.click();
  assert.equal(await entry.evaluate(node=>node.hasAttribute('open')),true);
  assert.notEqual(await arrowTransform(),closedArrow);
  await toggle.press('Enter');
  assert.equal(await entry.evaluate(node=>node.hasAttribute('open')),false);
  assert.equal(await arrowTransform(),closedArrow);
  await page.setViewportSize({width:320,height:780});
  await page.evaluate(()=>document.documentElement.style.fontSize='200%');
  assert.equal(await summary.evaluate(n=>n.scrollWidth<=n.clientWidth+1),true,'reply and count fit at 320 px and doubled text');
  await page.setViewportSize({width:390,height:780});
  await page.evaluate(()=>{document.documentElement.style.fontSize='100%';document.activeElement?.blur();});
  await page.screenshot({path:path.join(root,'assets/help/guide/h2o-termine.jpg'),type:'jpeg',quality:80,animations:'disabled'});
 }
 assert.deepEqual(errors,[]);console.log('PASS preset Apple/Google subscription, copy/fallback/retry and invalid URL protection, subscription link, no extra consent/address, immediate authorized replies without release, corrections, GF reminders, no new calendar copies and responsive layout.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
