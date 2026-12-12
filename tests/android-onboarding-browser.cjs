// Only synthetic sessions, simulated native callbacks and blocked external services.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright'),root=path.resolve(__dirname,'..');
(async()=>{const browser=await chromium.launch({headless:true});try{
 const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),errors=[];
 page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{const u=new URL(route.request().url()),file=path.resolve(root,u.pathname.replace(/^\/home\//,''));return u.origin==='https://ffw-wasser.github.io'&&file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile()?route.fulfill({path:file}):route.abort();});
 await page.addInitScript(()=>{
  Object.defineProperty(navigator,'userAgent',{value:'Mozilla/5.0 (Linux; Android 15) H2ONative/1 Android'});
  window.nativeRequests=[];window.webkit={messageHandlers:{h2oNotifications:{postMessage(message){nativeRequests.push(message.action);setTimeout(()=>dispatchEvent(new CustomEvent('h2o-native-notifications',{detail:{id:message.id,permission:message.action==='request'?'granted':'default',...(message.action==='request'?{deviceToken:'synthetic-android-token-123456789'}:{})}})),0);}}}};
 });
 await page.goto('https://ffw-wasser.github.io/home/deckel.html');await page.locator('#h2oStartup').waitFor({state:'hidden'});
 await page.evaluate(async()=>{
  H2OIdentity.session=()=>({alias:'a'.repeat(32)});H2OIdentity.credentials=()=>({alias:'a'.repeat(32),key:'synthetic-android-token-123456789'});
  H2OPortal.api=async(path,body)=>{if(path==='native-push'&&body.platform!=='android')throw Error('Android platform must select FCM');return {ok:true,ready:true,registered:body.action==='subscribe'};};
  await DeckelPush.render({origin:'https://synthetic.invalid',alias:'a'.repeat(32),revision:'synthetic',capability:'synthetic'});
  H2OOnboarding.accessReady();H2OOnboarding.signedIn();DeckelInstall.refresh();
  document.getElementById("portal-section").hidden=false;DeckelMobile.show(true);DeckelMobile.jump("portal-section");
 });
 const wizard=page.locator('#h2o-onboarding'),hint=page.locator('#portal-setup-hint');
 await page.evaluate(()=>H2OIdentity.setMemberName('Muster Mitglied'));assert.equal(await page.locator('#portal-member-name').innerText(),'Angemeldet als Muster Mitglied');
 await page.evaluate(()=>H2OPortal.clear());assert.equal(await page.locator('#portal-member-name').isVisible(),false);
 await page.evaluate(async()=>{H2OIdentity.setMemberName('Zweite Person');document.getElementById('portal-section').hidden=false;nativeRequests.length=0;await DeckelPush.render({origin:'https://synthetic.invalid',alias:'a'.repeat(32),revision:'synthetic',capability:'synthetic'});});
 assert.equal(await page.locator('#portal-member-name').innerText(),'Angemeldet als Zweite Person');
 await wizard.waitFor({state:'hidden'});await hint.waitFor({state:'visible'});
 assert.equal(await wizard.getByRole('link',{name:'Apple-Prüfdemo öffnen',exact:true}).count(),0);
 assert.equal(await page.locator('#nativeRetired').isVisible(),false);
 assert.equal(await page.locator('#installSection').isVisible(),false);
 assert.deepEqual(await page.evaluate(()=>nativeRequests),['status']);
 for(const width of [320,390,768])for(const scale of [100,200]){await page.setViewportSize({width,height:1000});await page.evaluate(s=>document.documentElement.style.fontSize=s+'%',scale);assert.equal(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth+1),true);}
 await page.setViewportSize({width:390,height:844});await page.evaluate(()=>document.documentElement.style.fontSize='100%');
 if(process.env.QA_OUTPUT){fs.mkdirSync(process.env.QA_OUTPUT,{recursive:true});await hint.screenshot({path:path.join(process.env.QA_OUTPUT,'freiwillige-optionen.png')});}
 await page.locator('#portal-setup-options').click();await page.locator('#more-security').waitFor({state:'visible'});
 assert.equal(await hint.evaluate(n=>n.hidden),true);
 await page.getByRole('button',{name:'Mitteilungen erlauben',exact:true}).click();
 await page.getByText('Mitteilungen auf diesem Android-Gerät aktiviert.',{exact:true}).waitFor();assert.deepEqual(await page.evaluate(()=>nativeRequests),['status','request']);
 assert.deepEqual(errors,[]);console.log('PASS native setup: direct to Termine; permissions only via voluntary settings; responsive hint.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
