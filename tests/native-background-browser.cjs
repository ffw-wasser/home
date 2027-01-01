// Real portal and Worker with synthetic membership; every external request is blocked.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{randomBytes,createHash}=require('node:crypto'),{chromium,webkit}=require('playwright'),{fixture}=require('./helpers/portal-fixture.cjs');
const root=path.resolve(__dirname,'..'),release=JSON.parse(fs.readFileSync(path.join(root,'app-release.json'),'utf8')),nextBuild=release.build.replace(/\.(\d+)$/,(_,n)=>'.'+(Number(n)+1));
(async()=>{
 const f=await fixture(),person=f.people[0],token=randomBytes(32).toString('base64url'),nativeCalls=[];
 Object.assign(f.env,{H2O_APNS_TEAM_ID:'VKL57X3H6F',H2O_APNS_KEY_ID:'SYNTHKEY01',H2O_APNS_PRIVATE_KEY:'-----BEGIN PRIVATE KEY----- synthetic'});
 f.sql.prepare('INSERT INTO portal_identity_sessions(token_hash,alias,revision,credential,created_at,expires_at) VALUES(?,?,?,?,?,?)').run(createHash('sha256').update('portal-session:'+token).digest('base64url'),person.alias,person.revision,'fixture-'+person.alias,Date.now(),Date.now()+86400000);
 let remoteBuild=release.build,longScrollMode=0,longScrollStart=0;
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),errors=[];page.setDefaultTimeout(12000);page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(session=>{
   Object.defineProperty(navigator,'userAgent',{value:'Mozilla/5.0 (iPhone) H2ONative/1 iOS'});
   window.syntheticHidden=false;Object.defineProperty(document,'hidden',{get:()=>window.syntheticHidden,configurable:true});
   localStorage.setItem('h2o-portal-identity-v1',JSON.stringify(session));localStorage.setItem('h2o-portal-identity-mode','1');localStorage.setItem('h2o_onboarding_complete','1');localStorage.setItem('h2o-first-options-v1:native:'+session.alias,'done');
   window.widgetMessages=[];window.webkit={messageHandlers:{h2oWidget:{postMessage:message=>widgetMessages.push(message)},h2oNotifications:{postMessage(message){setTimeout(()=>dispatchEvent(new CustomEvent('h2o-native-notifications',{detail:{id:message.id,permission:'granted',deviceToken:'a'.repeat(64)}})),0);}}}};
  },{scope:'portal',alias:person.alias,revision:person.revision,token,expiresAt:Date.now()+86400000});
  await page.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin==='https://feuerwehr-wasser-deckel-push.522dn4fc5f.workers.dev'){
    if(url.pathname==='/portal/native-push')nativeCalls.push(JSON.parse(req.postData()).action);
    const response=await f.c.worker.fetch(new Request(req.url(),{method:req.method(),headers:req.headers(),...(req.method()==='POST'?{body:req.postData()}:{})}),f.env);
    let body=await response.text();
    if(longScrollMode&&url.pathname==='/portal/list'&&response.ok){
     const result=JSON.parse(body),example=result.events[0],base=longScrollStart;
     const future={...example,id:'f'.repeat(43),start:base+60*86400000,end:base+60*86400000+3600000};
     result.events=longScrollMode===2?[{...example,id:'e'.repeat(43),start:base+3*86400000,end:base+3*86400000+3600000},future]:[future];
     body=JSON.stringify(result);
    }
    return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});
   }
   const file=path.resolve(root,url.pathname.replace(/^\/home\//,''));
   if(url.origin==='https://ffw-wasser.github.io'){
    if(url.pathname==='/home/app-release.json')return route.fulfill({json:{...release,build:remoteBuild}});
    if(url.pathname==='/home/deckel.html'&&(url.searchParams.has('_app_verify')||url.searchParams.has('_h2o_refresh')))return route.fulfill({contentType:'text/html',body:fs.readFileSync(file,'utf8').replace('name="deckel-build" content="'+release.build+'"','name="deckel-build" content="'+remoteBuild+'"')});
   }
   return url.origin==='https://ffw-wasser.github.io'&&file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile()?route.fulfill({path:file}):route.abort();
  });
  const eventId=(await f.call('list')).value.events[0].id;
  await page.goto('https://ffw-wasser.github.io/home/deckel.html?nativePage=terms&event='+eventId);await page.locator('#h2oStartup').waitFor({state:'hidden'});
  // Native Swift maps the Calendar URL to this destination; inject the actual
  // bundled entry script and exercise navigation, reply and widget together.
  await page.addScriptTag({url:'https://ffw-wasser.github.io/home/native/shared/ios-entry.js'});
  const prompt=page.locator('#portal-start-reply[open]');await prompt.waitFor();assert.equal(await prompt.getByRole('button',{name:'Dabei',exact:true}).isVisible(),true,'opening the next unanswered event in the widget shows the reply card');await page.keyboard.press('Escape');await prompt.waitFor({state:'hidden'});
  const entry=page.locator('.portal-agenda-entry[data-event-id="'+eventId+'"]');
  const quickReply=entry.locator('button[data-reply-cycle]');
  await quickReply.waitFor({state:'visible'});
  const serverExpiry=f.sql.prepare('SELECT expires_at FROM portal_identity_sessions WHERE token_hash=?').get(createHash('sha256').update('portal-session:'+token).digest('base64url')).expires_at;
  const storedExpiry=await page.evaluate(()=>JSON.parse(localStorage.getItem('h2o-portal-identity-v1')).expiresAt);
  assert.equal(storedExpiry,serverExpiry,'the renewed deadline is persisted for app restart');
  assert.ok(storedExpiry>Date.now()+360*86400000,'a still-valid older session adopts twelve calendar months on open');
  assert.equal(new URL(page.url()).searchParams.has('event'),false,'the consumed widget link does not reopen on resume');
  assert.equal(new URL(page.url()).searchParams.has('nativePage'),false);
  const card=page.locator('#portal-event-'+eventId);
  assert.equal(await card.isVisible(),false,'the widget link scrolls to the collapsed appointment');
  assert.equal(await entry.locator('button.portal-agenda-status').getAttribute('aria-expanded'),'false');
  await quickReply.click();
  assert.equal(await quickReply.getAttribute('aria-expanded'),'true');
  assert.equal((await f.call('list')).value.events[0].status,'open','opening the chooser never replies');
  await page.evaluate(()=>DeckelReload({checkUpdate:false}));
  assert.equal(await quickReply.getAttribute('aria-expanded'),'true','an ordinary refresh retains the open response chooser');
  assert.equal((await f.call('list')).value.events[0].status,'open','refreshing the open chooser never replies');
  await entry.getByRole('group',{name:'Deine Rückmeldung wählen'}).getByRole('button',{name:'Dabei',exact:true}).click();
  await page.waitForFunction(()=>widgetMessages.at(-1)?.event?.status==='yes');
  assert.equal((await f.call('list')).value.events[0].status,'yes');
  await page.evaluate(()=>DeckelMobile.jump('deckel-more'));
  await page.locator('#portal-page-more').waitFor({state:'visible'});
  await page.evaluate(()=>DeckelMobile.jump('portal-section'));
  await page.locator('.portal-agenda-summary').first().waitFor({state:'visible'});
  assert.equal(await card.isVisible(),false,'returning to the calendar keeps the answered appointment collapsed');
  await page.waitForFunction(()=>widgetMessages.at(-1)?.action==='update');
  await page.evaluate(()=>{
   syntheticHidden=true;document.dispatchEvent(new Event('visibilitychange'));
   syntheticHidden=false;document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.locator('#h2oStartup').waitFor({state:'hidden'});
  await page.locator('.portal-agenda-summary').first().waitFor({state:'visible'});
  assert.equal(await card.isVisible(),false,'ordinary reopening leaves the previously linked appointment collapsed');
  assert.equal(await page.locator('#deckel-main').evaluate(main=>main.scrollTop),0);
  await page.evaluate(()=>DeckelMobile.jump('more-security'));
  await page.getByRole('button',{name:'Mitteilungen erlauben',exact:true}).click();await page.locator('#portal-push-state').filter({hasText:'Aktiv'}).waitFor();
  const before=await page.evaluate(()=>widgetMessages.length),unsubscribed=nativeCalls.filter(x=>x==='unsubscribe').length;
  await page.evaluate(()=>{syntheticHidden=true;document.dispatchEvent(new Event('visibilitychange'));});
  assert.deepEqual(await page.evaluate(start=>widgetMessages.slice(start),before),[],'backgrounding must preserve the confirmed native snapshot');
  assert.equal(nativeCalls.filter(x=>x==='unsubscribe').length,unsubscribed,'backgrounding must not unsubscribe native push');
  assert.equal(await page.locator('#portal-section').isVisible(),false,'private calendar UI is still cleared in background');
  assert.equal(await page.locator('#account').isVisible(),false,'private account UI is still cleared in background');
  assert.equal(await page.locator('#portal-events').textContent(),'');
  assert.equal(await page.evaluate(alias=>localStorage.getItem('h2o-native-push-opt-in:'+alias),person.alias),'yes');
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM devices WHERE alias=?').get(person.alias).n,1);
  await page.evaluate(()=>{syntheticHidden=false;document.dispatchEvent(new Event('visibilitychange'));});
  await page.waitForFunction(start=>widgetMessages.length>start&&widgetMessages.at(-1)?.action==='update',before);
  await page.locator('#portal-push-state').filter({hasText:'Aktiv'}).waitFor({state:'attached'});
  await page.locator('#portal-page-more-security').waitFor({state:'visible'});
  // Each protected screen returns only after fresh membership verification.
  for(const [target,wrapper] of [['more-brezel','more-brezel'],['theater-phone-section','theater'],['account','deckel'],['deckel-more','more']]){
   if(target==='account')page.once('dialog',dialog=>dialog.accept());
   await page.evaluate(id=>DeckelMobile.jump(id),target);
   await page.locator('#portal-page-'+wrapper).waitFor({state:'visible'});
   await page.evaluate(()=>{syntheticHidden=true;document.dispatchEvent(new Event('visibilitychange'));});
   assert.equal(await page.locator('#portal-page-'+wrapper).isVisible(),false);
   await page.evaluate(()=>{syntheticHidden=false;document.dispatchEvent(new Event('visibilitychange'));});
   await page.locator('#h2oStartup').waitFor({state:'hidden'});
   await page.locator('#portal-page-'+wrapper).waitFor({state:'visible'});
   assert.equal(await page.evaluate(()=>history.state.portalPage),target);
   assert.equal(await page.locator('#portal-start-reply[open]').count(),0);
  }
  // Simulate a release appearing while the phone is locked. The actual
  // shared updater must verify and load new HTML, consume the one-time view
  // handoff, recheck the session, and return to Brezelwürfeln.
  await page.evaluate(()=>DeckelMobile.jump('more-brezel'));await page.locator('#portal-page-more-brezel').waitFor({state:'visible'});
  await page.evaluate(()=>{syntheticHidden=true;document.dispatchEvent(new Event('visibilitychange'));});
  remoteBuild=nextBuild;
  await page.evaluate(()=>{syntheticHidden=false;document.dispatchEvent(new Event('visibilitychange'));});
  await page.waitForURL(u=>u.searchParams.get('_h2o_refresh')===nextBuild);
  await page.locator('#h2oStartup').waitFor({state:'hidden'});
  await page.locator('#portal-page-more-brezel').waitFor({state:'visible'});
  assert.equal(await page.locator('meta[name="deckel-build"]').getAttribute('content'),nextBuild);
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('h2o_update_view_v1')),null,'only a one-time update handoff is kept');
  assert.equal(await page.evaluate(()=>history.state.portalPage),'more-brezel');
  assert.equal(await page.locator('#portal-start-reply[open]').count(),0);
  // Swipe far away from a focused Today row. Verify unchanged results don't
  // replace scrollable DOM, and changed earlier appointments retain viewport
  // position under actual WebKit as well as Chromium.
  longScrollStart=Date.now();longScrollMode=1;
  await page.evaluate(()=>DeckelMobile.jump('portal-section'));
  await page.locator('.portal-agenda-entry[data-event-id="'+'f'.repeat(43)+'"]').waitFor();
  await page.getByRole('button',{name:'Zu heute springen'}).click();
  const viewport=page.locator('#deckel-main');
  await viewport.evaluate(n=>{const target=n.querySelectorAll('.portal-agenda-day-row')[25];n.scrollTo({top:n.scrollTop+target.getBoundingClientRect().top-n.getBoundingClientRect().top,behavior:'instant'});window.qaOriginalRow=target;});
  const anchor=()=>viewport.evaluate(n=>{const top=n.getBoundingClientRect().top,edge=top+n.querySelector('.portal-agenda-month-bar').getBoundingClientRect().height,row=Array.from(n.querySelectorAll('.portal-agenda-day-row')).find(d=>d.getBoundingClientRect().bottom>edge);return {day:row.dataset.day,offset:row.getBoundingClientRect().top-top,scroll:n.scrollTop};});
  const beforeScroll=await anchor();assert.ok(beforeScroll.scroll>100);
  await page.evaluate(()=>DeckelReload({checkUpdate:false}));
  assert.equal(await page.evaluate(()=>qaOriginalRow.isConnected),true,'identical member refresh retains DOM');
  assert.ok(Math.abs((await anchor()).scroll-beforeScroll.scroll)<2);
  longScrollMode=2;await page.evaluate(()=>DeckelReload({checkUpdate:false}));
  const updatedScroll=await anchor(),originalRowOffset=await viewport.evaluate((n,day)=>n.querySelector('[data-day="'+day+'"]').getBoundingClientRect().top-n.getBoundingClientRect().top,beforeScroll.day);assert.ok(updatedScroll.scroll>beforeScroll.scroll,'earlier event increases scroll offset');assert.ok(Math.abs(originalRowOffset-beforeScroll.offset)<3,'new event above viewport retains the same date and offset');
  assert.equal(await page.evaluate(()=>document.activeElement?.dataset.today==='true'),false);
  longScrollMode=0;
  const removed=page.waitForResponse(r=>new URL(r.url()).pathname==='/portal/native-push'&&JSON.parse(r.request().postData()).action==='unsubscribe');
  await page.evaluate(()=>H2OPortal.clear());
  await removed;
  assert.equal(await page.evaluate(()=>widgetMessages.at(-1).action),'clear','explicit identity clearing must still clear the widget');
  await page.waitForFunction(()=>localStorage.getItem('h2o-native-push-opt-in:'+H2OIdentity.session().alias)!=='yes');
  assert.ok(nativeCalls.filter(x=>x==='unsubscribe').length>unsubscribed,'explicit identity clearing still unregisters native push');
  // Revoking the test session while the device is locked must never reopen
  // a protected screen, even if its navigation metadata survived in memory.
  await page.evaluate(()=>DeckelReload({checkUpdate:false}));
  await page.evaluate(()=>DeckelMobile.jump('more-brezel'));
  await page.locator('#portal-page-more-brezel').waitFor({state:'visible'});
  await page.evaluate(()=>{syntheticHidden=true;document.dispatchEvent(new Event('visibilitychange'));});
  f.sql.prepare('DELETE FROM portal_identity_sessions WHERE token_hash=?').run(createHash('sha256').update('portal-session:'+token).digest('base64url'));
  await page.evaluate(()=>{syntheticHidden=false;document.dispatchEvent(new Event('visibilitychange'));});
  await page.locator('#h2oStartup').waitFor({state:'hidden'});
  assert.equal(await page.locator('#portal-page-more-brezel').isVisible(),false);
  assert.equal(await page.locator('#deckel-nav').isVisible(),false);
  assert.equal(await page.evaluate(()=>H2OPortal.hasAccess()),false);
  assert.deepEqual(errors,[]);assert.equal(f.sends.length,0,'no real push is sent');
  console.log('PASS native calendar reply preserves portal navigation and updates widget; widget and push survive Home-screen switch; private UI clears; foreground refreshes; explicit logout still clears and unsubscribes.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
