// Synthetic private content, no production services or member accounts.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),base64='/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAEAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwCvRRRQB//Z';
const material={library:require('./helpers/training-library.cjs').library,schemaVersion:1,title:'Synthetische Funkhilfe',steps:Array.from({length:6},(_,i)=>'Testschritt '+i),groups:[{mode:'TMO',code:'TEST',label:'Erfundene Gruppe'},{mode:'DMO',code:'DEMO',label:'Erfundener Ort'}],notes:['Nur Testdaten'],image:{mime:'image/jpeg',base64,sha256:createHash('sha256').update(Buffer.from(base64,'base64')).digest('hex')}};
material.library={...material.library,'radio-device':material.library['radio-device'].replace('</section>','<article class="training-card training-source-card"><h3>Zum Nachschlagen</h3><a href="https://example.test/manual.pdf">Synthetische Kurzanleitung (PDF)</a></article></section>')};material.notes=['Testschritt 0','Nur Testdaten','Nur Testdaten'];material.library['radio-device']=material.library['radio-device'].replace('</section>','<article class="training-card"><div class="radio-illustrations"><figure class="radio-illustration"><figcaption><strong>Ansicht A</strong><br>Gemeinsame Displayinformation.</figcaption></figure><figure class="radio-illustration"><figcaption><strong>Ansicht B</strong><br>Gemeinsame Displayinformation.</figcaption></figure></div><p class="note">Synthetische Beispielanzeigen. Den Testschritt beachten.</p></article></section>');
material.library['more-training']='<section id="more-training"><button type="button" class="secondary portal-more-back" data-more-target="deckel-more">← Zurück zu Mehr</button><h2>Ausbildung</h2><div class="portal-more-grid">'
 +[['training-radio','Funk'],['training-breathing','Atemschutz'],['training-competition','Wettkampf']].map(([id,label])=>`<button type="button" class="portal-more-tile training-card" data-more-target="${id}"><strong>${label}</strong>${id==='training-competition'?'<span class="portal-tile-description">Leistungs-<br>abzeichen<br>Baden-Württemberg</span>':''}</button>`).join('')
 +'</div></section>';
material.library['training-radio']=material.library['training-radio'].replace('<h2>','<button type="button" class="secondary portal-more-back" data-more-target="more-training">← Zurück zu Ausbildung</button><h2>');
material.library['training-radio']=material.library['training-radio'].replace('</section>','<div class="portal-more-grid"><button type="button" class="portal-more-tile training-card" data-more-target="radio-examples"><span class="portal-more-icon" aria-hidden="true">☎</span><strong>Funkbeispiele</strong><span class="portal-tile-description">Kurz und verständlich</span></button></div></section>');

material.library['radio-examples']='<section id="radio-examples"><h2>Funkbeispiele</h2><p>Florian EM 5/100</p><p>Von Florian Emmendingen 5/100, kommen.</p><p>Florian EM 5/42 und Florian EM 5/47</p></section>';
(async()=>{const browser=await chromium.launch({headless:true});try{
 const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),errors=[],instagramRequests=[];page.on('pageerror',e=>errors.push(e.message));
 const videoBytes=[...fs.readFileSync(path.join(root,'tests/fixtures/portal-training-video.mp4'))];
 await page.route('**/*',route=>{const u=new URL(route.request().url()),file=path.resolve(root,u.pathname.replace(/^\/home\//,''));if(u.hostname.endsWith('instagram.com'))instagramRequests.push(u.href);
 return u.origin==='https://ffw-wasser.github.io'&&file.startsWith(root+path.sep)&&fs.existsSync(file)?route.fulfill({path:file}):route.abort();});
 await page.goto('https://ffw-wasser.github.io/home/deckel.html');await page.locator('#h2oStartup').waitFor({state:'hidden'});await page.keyboard.press('Escape');
 await page.evaluate(()=>{window.privateCalls=0;H2OPortal.hasAccess=()=>false;H2OPortal.api=async()=>{privateCalls++;return {}};DeckelMobile.show(true);DeckelMobile.jump('radio-device');});
 assert.equal(await page.evaluate(()=>privateCalls),0);assert.equal(await page.locator('#radio-private-content').count(),0);
 assert.equal(await page.evaluate(()=>DeckelMobile.jump('radio-videos')),false);
 await page.evaluate(material=>{
  H2OPortal.hasAccess=()=>true;H2OPortal.isFitnessTrainer=()=>false;window.trainingAttempts=0;
  H2OPortal.api=async()=>{
   if(++trainingAttempts<=3)throw new TypeError('Load failed');
   return {material};
  };
  DeckelMobile.jump('more-training');
 },material);
 await page.getByText('Die Ausbildungsunterlagen sind gerade nicht erreichbar. Bitte öffne „Ausbildung“ erneut.').waitFor();
 assert.equal(await page.evaluate(()=>trainingAttempts),2);
 await page.locator('#deckel-nav').getByRole('button',{name:'Mehr'}).click();
 if(!await page.locator('#more-group-knowledge').evaluate(group=>group.open))await page.locator('#more-group-knowledge > summary').click();
 await page.locator('#portal-more-grid').getByRole('button',{name:/Ausbildung/}).click();
 await page.locator('.radio-original').waitFor({state:'attached'});
 assert.equal(await page.evaluate(()=>trainingAttempts),4);
 const trainingPage=page.locator('#portal-page-more-training'),backToMore=trainingPage.locator('.portal-more-back');
 assert.equal(await backToMore.evaluate(button=>button.hidden),false,'training opened from More has a return button');
 const competitionDescription=trainingPage.locator('[data-more-target="training-competition"] > .portal-tile-description');
 for(const width of [320,390,768])for(const scale of [100,200]){
  await page.setViewportSize({width,height:900});
  await page.evaluate(scale=>document.documentElement.style.fontSize=scale+'%',scale);
  assert.equal(await competitionDescription.innerText(),'Leistungsabzeichen\nBaden-Württemberg');
  if(scale===100)assert.deepEqual(await competitionDescription.evaluate(n=>Array.from(n.childNodes).filter(node=>node.nodeType===3).map(node=>{
   const range=document.createRange();range.selectNodeContents(node);return range.getClientRects().length;
  })),[1,1],'Wettkampf has two whole lines at '+width+'/'+scale);
  assert.ok(await competitionDescription.evaluate(n=>n.scrollWidth<=n.clientWidth+1),'Wettkampf subtitle fits its tile');
 }
 await page.evaluate(()=>document.documentElement.style.fontSize='');
 await page.setViewportSize({width:390,height:844});
 if(process.env.CAPTURE_AUSBILDUNG_HELP){
  await page.setViewportSize({width:390,height:780});
  const directory=path.join(root,'assets/help/guide');
  await page.screenshot({path:path.join(directory,'h2o-ausbildung.jpg'),type:'jpeg',quality:82,animations:'disabled',style:'#status{display:none!important}'});
  await page.setViewportSize({width:390,height:844});
 }
 await trainingPage.getByRole('button',{name:'Funk',exact:true}).click();
 const exampleLabel=page.locator('#training-radio [data-more-target="radio-examples"] strong');
 await exampleLabel.waitFor();
 for(const width of [320,360,390,768])for(const scale of [100,200]){
  await page.setViewportSize({width,height:900});
  await page.evaluate(scale=>document.documentElement.style.fontSize=scale+'%',scale);
  assert.ok(await exampleLabel.evaluate(n=>{const range=document.createRange();range.selectNodeContents(n);return range.getClientRects().length===1&&n.scrollWidth<=n.clientWidth+1;}),'Funkbeispiele fits as a whole word '+width+'/'+scale);
 }
 await page.evaluate(()=>document.documentElement.style.fontSize='');
 await page.setViewportSize({width:390,height:844});

 await page.getByRole('button',{name:/Zurück zu Ausbildung/}).click();
 await trainingPage.getByRole('button',{name:'Funk',exact:true}).waitFor();
 await page.evaluate(()=>{
  window.trainingAttempts=0;
  H2OPortal.api=async()=>{trainingAttempts++;throw Object.assign(Error('Bitte erneut anmelden.'),{status:401});};
  DeckelMobile.jump('more-training');
 });
 await page.getByText('Bitte erneut anmelden.',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>trainingAttempts),1);
 await page.evaluate(material=>{H2OPortal.hasAccess=()=>true;H2OPortal.isFitnessTrainer=()=>false;H2OPortal.api=async()=>{privateCalls++;return {material}};DeckelMobile.jump('training-radio');DeckelMobile.jump('radio-device');},material);
 await page.locator('.radio-original').waitFor({state:'attached'});
 await page.evaluate(()=>DeckelMobile.jump('radio-examples'));
 const examples=page.locator('#radio-examples');
 await examples.getByText('Florian EM 500',{exact:true}).waitFor();
 assert.match(await examples.innerText(),/Florian Emmendingen 500, kommen/);
 assert.match(await examples.innerText(),/Florian EM 5\/42 und Florian EM 5\/47/);
 assert.doesNotMatch(await examples.innerText(),/5\/100/);
 await page.evaluate(()=>DeckelMobile.jump('radio-device'));
 await page.locator('.radio-original').waitFor({state:'attached'});assert.equal(await page.locator('#radio-private-content > h3').count(),0);assert.equal(await page.locator('#radio-device .training-source-card').count(),0);assert.equal(await page.locator('.radio-original .radio-manual-link a').count(),1);assert.equal(await page.locator('#radio-private-content').getByText('Testschritt 0',{exact:true}).count(),0);assert.equal(await page.locator('#radio-private-content').getByText('Nur Testdaten',{exact:true}).count(),1);assert.equal(await page.locator('#radio-device .radio-illustration figcaption strong').count(),2);assert.equal(await page.getByText('Synthetische Beispielanzeigen. Gemeinsame Displayinformation.',{exact:true}).count(),1);assert.equal(await page.locator('#radio-device .radio-illustration figcaption').filter({hasText:'Gemeinsame Displayinformation.'}).count(),0);await page.locator('.radio-original summary').click();await page.locator('.radio-original img').evaluate(img=>img.decode());
 for(const width of [320,390,768]){await page.setViewportSize({width,height:900});await page.evaluate(()=>document.documentElement.style.fontSize='200%');assert.equal(await page.locator('#radio-device').evaluate(n=>n.scrollWidth>n.clientWidth+1),false);}
 await page.evaluate(()=>document.documentElement.style.fontSize='100%');await page.locator('.radio-original button').click();assert.equal(await page.locator('.radio-private-dialog').isVisible(),true);
 await page.evaluate(()=>H2OPortal.clear());assert.equal(await page.locator('#radio-private-content').count(),0);assert.equal(await page.locator('.radio-private-dialog').count(),0);
 await page.evaluate(()=>{window.pendingMaterial=null;H2OPortal.api=(endpoint,data,{signal})=>{window.trainingSignal=signal;return new Promise(resolve=>pendingMaterial=resolve);};DeckelMobile.jump('training-radio');DeckelMobile.jump('radio-device');DeckelMobile.jump('more-help');});
 assert.equal(await page.evaluate(()=>trainingSignal.aborted),true);
 await page.evaluate(material=>pendingMaterial({material}),material);await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)));assert.equal(await page.locator('#radio-private-content').count(),0,'late responses cannot restore protected content after leaving');
 await page.evaluate(()=>{H2OPortal.isFitnessTrainer=()=>true;window.privateCalls=0;H2OPortal.api=async()=>{privateCalls++;return {}};DeckelMobile.jump('radio-device');});assert.equal(await page.evaluate(()=>privateCalls),0);
 assert.equal(await page.evaluate(()=>DeckelMobile.jump('radio-videos')),false);
 await page.setViewportSize({width:390,height:844});
 await page.evaluate(({material,videoBytes})=>{
  Object.defineProperty(navigator,'userAgent',{value:'Synthetic WebView H2ONative/1 H2OFunkBrowser/1'});
  H2OPortal.isFitnessTrainer=()=>false;window.videoCalls=0;
  H2OPortal.api=async endpoint=>{
   if(endpoint!=='training/video')return {material};
   if(++videoCalls===1)throw Error('Video momentan nicht verfügbar.');
   return new Blob([new Uint8Array(videoBytes)],{type:'video/mp4'});
  };
  DeckelMobile.jump('training-radio');
 },{material,videoBytes});
 await page.getByRole('button',{name:/Lernvideos/}).click();
 const videos=page.locator('#radio-videos'),player=videos.locator('video');
 const loadVideo=videos.getByRole('button',{name:'Video laden',exact:true});
 await loadVideo.waitFor();
 assert.equal(await page.evaluate(()=>videoCalls),0);
 if(process.env.CAPTURE_FUNK_VIDEOS_HELP){
  const directory=path.join(root,'assets/help/guide');
  await videos.screenshot({path:path.join(directory,'h2o-funk-lernvideos.jpg'),type:'jpeg',quality:82,animations:'disabled'});
  const index=path.join(directory,'screens.json'),sizes=JSON.parse(fs.readFileSync(index,'utf8'));
  const {width,height}=await videos.boundingBox();
  sizes['h2o-funk-lernvideos']={width:Math.round(width),height:Math.round(height)};
  fs.writeFileSync(index,JSON.stringify(sizes,null,2)+'\n');
 }
 await loadVideo.click();
 await videos.getByText('Video momentan nicht verfügbar.').waitFor();
 await loadVideo.click();
 await player.waitFor();
 await page.waitForFunction(()=>document.querySelector('#radio-videos video')?.readyState>=2);
 assert.equal(await player.evaluate(video=>video.controls&&video.playsInline&&video.src.startsWith('blob:')),true);
 await player.evaluate(async video=>{await video.play();video.pause();video.currentTime=0.5;});
 await page.setViewportSize({width:320,height:720});
 assert.equal(await videos.evaluate(n=>n.scrollWidth>n.clientWidth+1),false);
 await videos.getByRole('button',{name:'Vollbild',exact:true}).click();
 assert.equal(await player.evaluate(n=>n.parentElement.classList.contains('is-expanded')),true);
 await videos.getByRole('button',{name:'Vollbild schließen',exact:true}).click();
 const src=await player.getAttribute('src');
 await videos.getByRole('button',{name:/Zurück zu Funk/}).click();
 assert.equal(await player.count(),0);
 assert.equal(await page.evaluate(async url=>{try{await fetch(url);return false;}catch{return true;}},src),true);
 await page.getByRole('button',{name:/Lernvideos/}).click();
 await loadVideo.waitFor();
 assert.equal(await page.evaluate(()=>videoCalls),2);
 await page.evaluate(material=>{
  H2OPortal.api=async (endpoint,data,{signal}={})=>{
   if(endpoint!=='training/video')return {material};
   window.videoSignal=signal;
   return new Promise(resolve=>window.completeVideo=resolve);
  };
 },material);
 await loadVideo.click();
 await videos.getByRole('button',{name:/Zurück zu Funk/}).click();
 assert.equal(await page.evaluate(()=>videoSignal.aborted),true);
 await page.evaluate(()=>completeVideo(new Blob([],{type:'video/mp4'})));
 assert.equal(await player.count(),0);
 assert.deepEqual(instagramRequests,[]);
 await page.goto('https://ffw-wasser.github.io/home/index.html');await page.evaluate(()=>{AppStartup.update({ready:true});AppStartup.update=()=>{};});await page.locator('#appStartup').waitFor({state:'hidden'});
 const automatic=await page.evaluate(async material=>{window.oneDriveAdministrationReady=()=>true;window.oneDriveReadTraining=async()=>material;adminUnlocked=false;DrinksStore.sourceKey=()=> 'training-test-source';DrinksCentral.connection=async()=>({source:'training-test-source'});window.syncWrites=[];DrinksPush.request=async(c,path,data)=>{syncWrites.push({path,write:!!data.material,edition:data.material?.edition});return data.material?{ok:true,version:1}:{version:0,configured:false};};await PortalTraining.sync();return syncWrites;},material);assert.equal(automatic.filter(x=>x.write).length,1,'automatic sync needs no administration unlock or upload click');assert.equal(automatic.find(x=>x.write).edition.length,48);
 assert.deepEqual(errors,[]);console.log('PASS protected training UI, guest/public denial, enlarged text, original image, authenticated inline MP4 playback, logout and late-response cleanup.');
 }finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
