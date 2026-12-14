// Synthetic invitations only. No mail is sent and external services are blocked.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
(async()=>{const browser=await chromium.launch({headless:true});try{
 const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',route=>{const u=new URL(route.request().url()),file=path.resolve(root,u.pathname.replace(/^\/home\//,''));return u.origin==='https://ffw-wasser.github.io'&&file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile()?route.fulfill({path:file}):route.abort();});
 await page.goto('https://ffw-wasser.github.io/home/index.html');await page.evaluate(()=>{AppStartup.update({ready:true});AppStartup.update=()=>{};});await page.locator('#appStartup').waitFor({state:'hidden'});
 await page.evaluate(()=>{
  members=[{id:'welcome-a',firstName:'Anna',lastName:'Beispiel',roles:[]}];
  oneDriveAdministrationReady=()=>true;oneDriveStateConfirmed=true;oneDriveLocalRevision=oneDriveSyncedRevision;
  oneDriveReadState=async()=>({members});adminUnlocked=true;resetAdminTimeout();
  DrinksStore.sourceKey=()=> 'welcome-source';DrinksCentral.connection=async()=>({origin:'https://synthetic.example.workers.dev',source:'welcome-source'});
  DrinksMobile.preparePortalAccess=async()=>({alias:'a'.repeat(32),revision:'welcome-revision'});
  DrinksPush.request=async(c,p)=>p.endsWith('/identity-ticket')?{code:'t'.repeat(43),expiresAt:Date.now()+86400000}:p.endsWith('/evidence/overview')?{items:[],count:0,memberCount:0,servedAt:Date.now()}:{evidenceVersion:1,replyFunctionsVersion:1,items:[],members:[]};
  showView('settingsPortalView');
 });
 await page.locator('#portal-admin-member option').nth(1).waitFor({state:'attached'});await page.locator('#portal-admin-member').selectOption('welcome-a');
 await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.qaInvite=text;}}}));
 page.once('dialog',dialog=>dialog.accept());await page.locator('#portal-admin-invite').click();
 await page.locator('#portal-admin-copy').click();
 const personal=(await page.evaluate(()=>qaInvite)).split('\n').at(-1);
 assert.equal(new URL(personal).hash,'#einladung='+'t'.repeat(43));assert.equal(new URL(personal).search,'');
 assert.equal(await page.locator('#portal-admin-qr').count(),0);assert.equal(await page.locator('#portal-admin-identity-email').count(),0);
 await page.locator('#portal-admin-member').selectOption('');assert.equal(await page.locator('#portal-admin-copy').isVisible(),false);assert.equal(await page.locator('#portal-admin-invite').isDisabled(),true);
 // Previously issued legacy setup links still erase their code and work.
 await page.goto('https://ffw-wasser.github.io/home/deckel.html#setup='+'t'.repeat(43));await page.locator('#h2oStartup').waitFor({state:'hidden'});
 assert.equal(await page.evaluate(()=>location.hash),'');assert.equal(await page.locator('#identity-code').inputValue(),'t'.repeat(43));
 assert.equal(await page.locator('#h2o-onboarding-title').innerText(),'Zugang einrichten');
 assert.equal(await page.locator('#h2o-onboarding #identity-register').isVisible(),true);
 assert.ok((await page.locator('#h2o-onboarding').innerText()).length<240,'entry is concise');
 for(const width of [320,390,768])for(const scale of [100,200]){await page.setViewportSize({width,height:844});await page.evaluate(s=>document.documentElement.style.fontSize=s+'%',scale);assert.equal(await page.locator('#h2o-onboarding').evaluate(n=>n.scrollWidth>n.clientWidth+1),false);}
 await page.setViewportSize({width:390,height:844});await page.evaluate(()=>document.documentElement.style.fontSize='100%');
 await page.evaluate(()=>{
  Object.defineProperty(navigator,'userAgent',{configurable:true,value:'Mozilla/5.0 (iPhone) Version/26.0 Mobile Safari/604.1'});
  H2OIdentity.session=()=>({alias:'a'.repeat(32)});
  DeckelMobile.show(true);
  H2OOnboarding.accessReady();H2OOnboarding.signedIn();
 });
 await page.locator('#h2o-onboarding').waitFor({state:'hidden'});
 assert.equal(await page.locator('#portal-setup-hint').evaluate(n=>n.hidden),false);
 await page.evaluate(()=>Object.defineProperty(navigator,'userAgent',{configurable:true,value:'Mozilla/5.0 Chrome/140.0 Safari/537.36'}));

 await page.evaluate(()=>{DeckelMobile.show(true);DeckelMobile.jump('more-security');document.getElementById('installSection').open=true;DeckelInstall.refresh();});
 for(const platform of ['ios','android','desktop']){
  await page.locator('#installPlatform').selectOption(platform);
  if(platform==='ios'){assert.equal(await page.locator('#installSteps li:visible').count(),4);assert.equal(await page.locator('#installNext').isVisible(),false);assert.equal(await page.locator('#installAfterSteps').isVisible(),true);continue;}
  const total=platform==='desktop'?3:4;assert.equal(await page.locator('#installProgress').innerText(),'Schritt 1 von '+total);
  assert.equal(await page.locator('#installSteps li:visible').count(),1);assert.equal(await page.locator('#installBack').isDisabled(),true);
  await page.locator('#installNext').click();assert.equal(await page.locator('#installProgress').innerText(),'Schritt 2 von '+total);
  assert.match(await page.locator('#installSteps li:visible').innerText(),platform==='ios'?/Home-Bildschirm/:platform==='android'?/App installieren/:/Installieren/);
  for(let index=1;index<total-1;index++)await page.locator('#installNext').click();assert.equal(await page.locator('#installNext').isDisabled(),true);
  await page.locator('#installBack').click();assert.equal(await page.locator('#installProgress').innerText(),'Schritt '+(total-1)+' von '+total);
 }
 await page.evaluate(()=>DeckelMobile.jump('more-help'));
 assert.equal(await page.locator('#help-guide a[href="privacy.html"]').count(),1);assert.equal(await page.locator('#help-guide .guide-data-fields').count(),0);
 for(const width of [320,390,768,1280]){await page.setViewportSize({width,height:900});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);}
 assert.deepEqual(errors,[]);console.log('PASS: personal link/cleanup without mail, ticket handoff, three platform guides, concrete privacy fields and responsive layout');
}finally{await browser.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
