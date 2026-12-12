// Only synthetic sessions, simulated native callbacks and blocked external services.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright'),root=path.resolve(__dirname,'..');
(async()=>{const browser=await chromium.launch({headless:true});try{
 const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),errors=[];
 page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{const u=new URL(route.request().url()),file=path.resolve(root,u.pathname.replace(/^\/home\//,''));return u.origin==='https://ffw-wasser.github.io'&&file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile()?route.fulfill({path:file}):route.abort();});
 await page.addInitScript(()=>{
  Object.defineProperty(navigator,'userAgent',{value:'Mozilla/5.0 (iPhone) H2ONative/1 iOS H2OMemberPilot/1 H2OReviewHelp/1'});
  window.nativeRequests=[];window.webkit={messageHandlers:{h2oNotifications:{postMessage(message){nativeRequests.push(message.action);setTimeout(()=>dispatchEvent(new CustomEvent('h2o-native-notifications',{detail:{id:message.id,permission:message.action==='request'?'granted':'default',...(message.action==='request'?{deviceToken:'a'.repeat(64)}:{})}})),0);}}}};
 });
 await page.goto('https://ffw-wasser.github.io/home/deckel.html');await page.locator('#h2oStartup').waitFor({state:'hidden'});
 await page.locator('#h2o-onboarding summary').click();
 const reviewLink=page.getByRole('link',{name:'Apple-Prüfdemo öffnen',exact:true});
 assert.equal(await reviewLink.isVisible(),true);assert.equal(await reviewLink.getAttribute('href'),'https://ffw-wasser.github.io/home/review.html');
 await page.evaluate(async()=>{
  H2OIdentity.session=()=>({alias:'a'.repeat(32)});H2OIdentity.credentials=()=>({alias:'a'.repeat(32),key:'a'.repeat(64)});
  H2OPortal.api=async(_,body)=>({ok:true,ready:true,registered:body.action==='subscribe'});
  await DeckelPush.render({origin:'https://synthetic.invalid',alias:'a'.repeat(32),revision:'synthetic',capability:'synthetic'});
  H2OOnboarding.accessReady();H2OOnboarding.signedIn();DeckelInstall.refresh();
  document.getElementById("portal-section").hidden=false;DeckelMobile.show(true);DeckelMobile.jump("portal-section");
 });
 const wizard=page.locator('#h2o-onboarding'),hint=page.locator('#portal-setup-hint');
 await wizard.waitFor({state:'hidden'});await hint.waitFor({state:'visible'});
 assert.equal(await wizard.getByRole('link',{name:'Apple-Prüfdemo öffnen',exact:true}).count(),0);
 assert.equal(await page.locator('#nativeRetired').isVisible(),false);
 assert.equal(await page.locator('#installSection').isVisible(),false);
 assert.deepEqual(await page.evaluate(()=>nativeRequests),['status']);
 for(const width of [320,390,768])for(const scale of [100,200]){await page.setViewportSize({width,height:1000});await page.evaluate(s=>document.documentElement.style.fontSize=s+'%',scale);assert.equal(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth+1),true);}
 await page.setViewportSize({width:390,height:844});await page.evaluate(()=>document.documentElement.style.fontSize='100%');
 if(process.env.CAPTURE_NATIVE_HELP){
  const folder=path.join(root,'assets/help/guide'),box=await hint.boundingBox(),sizes=JSON.parse(fs.readFileSync(path.join(folder,'screens.json'),'utf8'));
  await hint.screenshot({path:path.join(folder,'h2o-native-kalender.jpg'),type:'jpeg',quality:80});
  sizes['h2o-native-kalender']={width:Math.round(box.width),height:Math.round(box.height)};
  fs.writeFileSync(path.join(folder,'screens.json'),JSON.stringify(sizes,null,2)+'\n');
 }
 if(process.env.QA_OUTPUT){fs.mkdirSync(process.env.QA_OUTPUT,{recursive:true});await hint.screenshot({path:path.join(process.env.QA_OUTPUT,'freiwillige-optionen.png')});}
 await page.locator('#portal-setup-options').click();await page.locator('#more-security').waitFor({state:'visible'});
 assert.equal(await hint.evaluate(n=>n.hidden),true);
 await page.getByRole('button',{name:'Mitteilungen erlauben',exact:true}).click();
 await page.getByText('Mitteilungen auf diesem iPhone aktiviert.',{exact:true}).waitFor();assert.deepEqual(await page.evaluate(()=>nativeRequests),['status','request']);
 assert.deepEqual(errors,[]);console.log('PASS native setup: direct to Termine; permissions only via voluntary settings; responsive hint.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
