// A held startup script intentionally delays document.fonts.ready; all UI fonts are system fonts.
process.env.PW_TEST_SCREENSHOT_NO_FONTS_READY='1';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto'),{chromium}=require('playwright'),{fixture}=require('./helpers/portal-fixture.cjs');
const root=path.resolve(__dirname,'..'),base='https://ffw-wasser.github.io/home/';
const gate=()=>{let release;const promise=new Promise(resolve=>release=resolve);return {promise,release};};
const wait=promise=>{let timer;return Promise.race([promise,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('Expected calendar request did not arrive')),15000))]).finally(()=>clearTimeout(timer));};
(async()=>{const browser=await chromium.launch({headless:true});try{
 const errors=[],page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),script=gate();let holdScript=true;
 const local=route=>{const u=new URL(route.request().url()),file=path.resolve(root,u.pathname.replace(/^\/home\//,''));return u.origin==='https://ffw-wasser.github.io'&&file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile()?route.fulfill({path:file}):route.abort();};
 page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',async route=>{if(holdScript&&new URL(route.request().url()).pathname.endsWith('/deckel-view.js'))await script.promise;return local(route);});
 await page.goto(base+'deckel.html',{waitUntil:'commit'});await page.locator('#h2oStartup').waitFor({state:'visible'});await page.waitForFunction(()=>globalThis.DeckelStartup);
 assert.equal(await page.locator('#deckel-main').isVisible(),false);assert.equal(await page.evaluate(()=>document.body.classList.contains('h2o-starting')),true);
 for(const [width,height] of [[320,740],[390,844],[768,900],[1280,900],[844,390]])for(const scale of [100,200]){
  await page.setViewportSize({width,height});await page.evaluate(scale=>document.documentElement.style.fontSize=scale+'%',scale);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'splash fits '+width+'/'+scale);
 }
 await page.setViewportSize({width:390,height:844});await page.evaluate(()=>document.documentElement.style.fontSize='100%');
 if(process.env.QA_OUTPUT){fs.mkdirSync(process.env.QA_OUTPUT,{recursive:true});await page.screenshot({path:path.join(process.env.QA_OUTPUT,'h2o-start.png')});}
 holdScript=false;script.release();await page.waitForLoadState('domcontentloaded');await page.locator('#h2oStartup').waitFor({state:'hidden'});assert.equal(await page.getByRole('button',{name:'Bereits eingerichtet',exact:true}).isVisible(),true,'no session opens guided entry');assert.equal(await page.locator('#deckel-nav').isVisible(),false);
 const missing=await browser.newPage({serviceWorkers:'block'});missing.on('pageerror',e=>errors.push(e.message));await missing.route('**/*',route=>new URL(route.request().url()).pathname.endsWith('/deckel-startup.js')?route.abort():local(route));await missing.goto(base+'deckel.html');await missing.getByRole('button',{name:'Bereits eingerichtet',exact:true}).waitFor({state:'visible'});assert.equal(await missing.locator('#h2oStartup').isVisible(),false,'missing optional startup script cannot lock the app');assert.equal(await missing.locator('#deckel-main').evaluate(e=>e.inert),false);await missing.close();
 const f=await fixture(),person=f.people[0],token='z'.repeat(43),expiresAt=Date.now()+86400000;
 f.sql.prepare('INSERT INTO portal_identity_sessions(token_hash,alias,revision,credential,created_at,expires_at) VALUES(?,?,?,?,?,?)').run(createHash('sha256').update('portal-session:'+token).digest('base64url'),person.alias,person.revision,'fixture-'+person.alias,Date.now(),expiresAt);
 const signed=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});signed.on('pageerror',e=>errors.push(e.message));await signed.addInitScript(identity=>localStorage.setItem('h2o-portal-identity-v1',JSON.stringify(identity)),{scope:'portal',token,alias:person.alias,revision:person.revision,expiresAt});
 let snapshot=gate(),snapshotStarted=gate(),calendar=gate(),calendarStarted=gate(),evidence=gate(),calendarRequests=0,snapshotRequests=0,snapshotFail=true,offline=false,answeredWidgetId=null;
 await signed.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());if(u.hostname.endsWith('workers.dev')){
  if(offline)return route.abort();if(u.pathname==='/central/snapshot'){snapshotRequests++;snapshotStarted.release();await snapshot.promise;if(snapshotFail)return route.fulfill({status:503,headers:{'Access-Control-Allow-Origin':new URL(base).origin},json:{error:'Kontodienst im Test nicht verfügbar.'}});}if(u.pathname==='/portal/list'){calendarRequests++;calendarStarted.release();await calendar.promise;}if(u.pathname==='/portal/evidence')await evidence.promise;
  const response=await f.c.worker.fetch(new Request(req.url(),{method:req.method(),headers:req.headers(),...(req.method()==='POST'?{body:req.postData()}: {})}),f.env);let body=await response.text();if(u.pathname==='/portal/list'&&(calendarRequests===1||answeredWidgetId)){const data=JSON.parse(body);if(calendarRequests===1)data.stale=true;if(answeredWidgetId){for(const event of data.events){event.status='yes';if(event.id===answeredWidgetId){event.start=Date.now()+9*86400000;event.end=event.start;}}}body=JSON.stringify(data);}return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});
 }return local(route);});
 await signed.goto(base+'deckel.html');
 await wait(snapshotStarted.promise);await wait(calendarStarted.promise);
 assert.equal(await signed.locator('#deckel-main').evaluate(e=>e.inert),true);
 assert.equal(await signed.locator('[data-portal-tile="account"]').isVisible(),false,'the Deckel tile stays hidden until the calendar verifies the role');
 calendar.release();
 await signed.locator('.portal-agenda-summary').first().waitFor({state:'visible'});
 await signed.locator('#h2oStartup').waitFor({state:'hidden',timeout:7000});
 assert.equal(await signed.locator('#deckel-main').evaluate(e=>e.inert),false,'stalled snapshot cannot keep the start screen locked');
 assert.equal(await signed.locator('#deckel-nav').isVisible(),true,'menu works without the balance');
 assert.equal(await signed.locator('#account').evaluate(e=>e.hidden),true,'no balance data before verified snapshot');
 assert.equal(await signed.locator('#portal-menu-title').textContent(),'Termine');
 const startReply=signed.locator('#portal-start-reply[open]');
 assert.equal(await startReply.count(),0,'stale calendar cannot prompt for an unverified vote');
 await startReply.waitFor();assert.equal(calendarRequests,2,'a fresh list is requested automatically after the stale opening response');
 await signed.keyboard.press('Escape');
 snapshot.release(); // A 503 is local to the Deckel, not a calendar failure.
 await signed.locator('#portal-page-deckel').getByText('Kontodienst im Test nicht verfügbar.').waitFor({state:'attached'});
 assert.equal(await signed.locator('.portal-agenda-summary').first().isVisible(),true);
 assert.equal(await signed.locator('#status').textContent(),'','no Deckel error in the shared login area');
 await signed.evaluate(()=>DeckelMobile.jump('account'));
 await signed.locator('#deckel-account-retry').waitFor({state:'visible'});
 assert.match(await signed.locator('#deckel-account-status').textContent(),/Kontodienst im Test nicht verfügbar/);
 assert.equal(snapshotRequests,1);
 snapshotFail=false;
 await signed.locator('#deckel-account-retry').click();
 await signed.locator('#portal-page-deckel #balance').waitFor({state:'visible'});
 assert.equal(snapshotRequests,2);
 assert.equal(calendarRequests,2,'retry loads only the Deckel; held evidence does not block the recovered balance');
 assert.equal(await signed.locator('#deckel-account-retry').isVisible(),false);
 evidence.release();
 await signed.evaluate(()=>DeckelMobile.jump('account'));calendar=gate();calendarStarted=gate();const refresh=signed.evaluate(()=>DeckelReload({checkUpdate:false}));await wait(calendarStarted.promise);assert.equal(await signed.locator('#h2oStartup').isVisible(),false,'ordinary refresh does not cover the app');calendar.release();await refresh;
 await signed.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});assert.equal(await signed.locator('#h2oStartup').isVisible(),true,'background privacy reset is covered');assert.equal(await signed.locator('#deckel-main').evaluate(e=>e.inert),true);assert.equal(await signed.locator('#account').evaluate(e=>e.hidden),true,'existing privacy clearing is preserved');await signed.locator('#h2oStartup').waitFor({state:'hidden',timeout:7000});assert.equal(await signed.locator('#account').evaluate(e=>e.hidden),true,'deadline does not reveal cleared private account');assert.equal(await signed.evaluate(()=>H2OPortal.hasAccess()),false,'background deadline does not restore access');
 calendar=gate();calendarStarted=gate();await signed.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));});await wait(calendarStarted.promise);assert.equal(await signed.locator('#h2oStartup').isVisible(),true);await signed.evaluate(()=>{
  const spacer=document.createElement('div');
  spacer.id='qa-start-scroll-spacer';spacer.style.height='1200px';
  const main=document.getElementById('deckel-main');
  main.append(spacer);
  main.scrollTo({top:300,behavior:'instant'});
 });
 assert.equal(await signed.locator('#deckel-main').evaluate(main=>main.scrollTop),300,'simulated late scroll restoration while the splash is visible');
 await signed.locator('#h2oStartup').waitFor({state:'hidden',timeout:7000});
 assert.equal(await signed.locator('#deckel-main').evaluate(e=>e.inert),false,'stalled calendar on resume cannot lock app');
 assert.equal(await signed.locator('#deckel-main').evaluate(main=>main.scrollTop),0,'the opening position is reset after the splash');
 assert.equal(await signed.evaluate(()=>document.activeElement.id),'portal-menu-title','the heading receives focus after becoming interactive');
 await signed.locator('#qa-start-scroll-spacer').evaluate(spacer=>spacer.remove());
 calendar.release();await signed.waitForFunction(()=>!DeckelReload.isLoading());await signed.locator('#portal-page-deckel').waitFor({state:'visible'});assert.equal(await signed.locator('#portal-menu-title').textContent(),'Mein Deckel');assert.equal(await startReply.count(),0,'resume does not interrupt the restored page with a calendar prompt');
 // The native widget opens the selected event through this exact entry point.
 const nextId=await signed.locator('.portal-agenda-entry article').first().getAttribute('id');
 calendar=gate();calendarStarted=gate();
 await signed.evaluate(id=>H2OPortal.openEvent(id),nextId.replace('portal-event-',''));
 await wait(calendarStarted.promise);
 assert.equal(new URL(signed.url()).searchParams.get('event'),nextId.replace('portal-event-',''),'old calendar must not consume the widget destination');
 calendar.release();
 await startReply.waitFor();await signed.keyboard.press('Escape');
 assert.equal(await signed.evaluate(()=>document.activeElement?.dataset.today==='true'),false,'closing a widget response does not jump to Today');
 assert.equal(new URL(signed.url()).searchParams.has('event'),false,'fresh calendar consumes the handled destination');
 // iOS may deliver the widget link while the portal is still privacy-hidden.
 // This is a later, already answered appointment, so there is no reply dialog.
 answeredWidgetId=nextId.replace('portal-event-','');
 calendar=gate();calendarStarted=gate();
 await signed.evaluate(id=>{
  Object.defineProperty(document,'hidden',{configurable:true,value:true});
  document.dispatchEvent(new Event('visibilitychange'));
  H2OPortal.openEvent(id);
  Object.defineProperty(document,'hidden',{configurable:true,value:false});
  document.dispatchEvent(new Event('visibilitychange'));
 },answeredWidgetId);
 await wait(calendarStarted.promise);calendar.release();
 await signed.locator('#h2oStartup').waitFor({state:'hidden',timeout:7000});
 await signed.waitForFunction(()=>!DeckelReload.isLoading());
 const linked=signed.locator('.portal-agenda-entry').filter({has:signed.locator('#'+nextId)}).locator('.portal-agenda-summary');
 const inView=()=>linked.evaluate(n=>{const r=n.getBoundingClientRect(),m=document.getElementById('deckel-main').getBoundingClientRect();return r.top>=m.top&&r.bottom<=m.bottom;});
 assert.equal(await inView(),true,'an answered widget appointment stays in view after the resume screen is released');
 assert.equal(await signed.evaluate(()=>document.activeElement?.dataset.today==='true'),false,'no focus on the unrelated Today row');
 // A second calendar paint (such as the visibility refresh) must not scroll back.
 await signed.evaluate(()=>DeckelReload({checkUpdate:false}));
 assert.equal(await inView(),true,'calendar refresh preserves widget position');
 // Normal resume without a new widget link keeps the previous calendar position.
 const previousScroll=await signed.locator('#deckel-main').evaluate(n=>n.scrollTop);
 await signed.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));});
 await signed.locator('#h2oStartup').waitFor({state:'hidden'});
 await signed.waitForFunction(()=>!DeckelReload.isLoading());
 assert.ok(Math.abs(await signed.locator('#deckel-main').evaluate(n=>n.scrollTop)-previousScroll)<3,'resume retains the calendar position');
 assert.equal(await inView(),true,'previous appointment remains visible');
 // After the privacy reload the old widget link is no longer active; a routine
 // data refresh must independently keep the user's scroll position.
 assert.equal(await signed.evaluate(()=>H2OPortal.hasFocusedEvent()),false);
 await signed.evaluate(()=>DeckelReload({checkUpdate:false}));
 assert.ok(Math.abs(await signed.locator('#deckel-main').evaluate(n=>n.scrollTop)-previousScroll)<3,'normal calendar refresh retains the previous scroll position');
 answeredWidgetId=null;
 // A cold start via a link to the same unanswered next appointment also prompts.
 await signed.goto(base+'deckel.html?event='+nextId.replace('portal-event-',''));
 await startReply.waitFor();await signed.keyboard.press('Escape');
 offline=true;await signed.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));});await signed.locator('#h2oStartup').waitFor({state:'hidden'});assert.equal(await signed.locator('#identity-login').isVisible(),true);assert.equal(await signed.locator('#deckel-nav').isVisible(),false);assert.match(await signed.locator('#status').textContent(),/Internetverbindung|Verbindung/);assert.equal(await signed.evaluate(()=>JSON.parse(localStorage.getItem('h2o-portal-identity-v1')).token),token,'network failure does not delete valid stored session');
 await signed.emulateMedia({reducedMotion:'reduce'});await signed.evaluate(()=>{const token=DeckelStartup.begin();window.qaStartupToken=token;});assert.equal(await signed.locator('.h2o-startup-progress').evaluate(e=>getComputedStyle(e,'::after').animationName),'none');await signed.evaluate(()=>DeckelStartup.finish(qaStartupToken));assert.equal(await signed.locator('#h2oStartup').isVisible(),false);
 assert.deepEqual(errors,[]);console.log('PASS H2O startup: missing startup script, stalled snapshot/calendar deadline, held evidence, anonymous/signed-in/offline, privacy on resume, ordinary refresh, 320–1280 px and landscape at 100/200%, reduced motion');
}finally{await browser.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
