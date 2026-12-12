// Local-only typography/contrast inventory; no production data or requests.
// Admin views are exposed only in this isolated test to inspect their layout;
// check-browser.cjs separately exercises real navigation and access protection.
// QA_TEXT_SCALE=200 tests root-relative text resizing, not a physical device's zoom.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),root=path.resolve(__dirname,'..');
function inspect(){
 const rgb=s=>(s.match(/[\d.]+/g)||[]).map(Number),over=(a,b)=>{const alpha=a.length===4?a[3]:1;return a.slice(0,3).map((v,i)=>v*alpha+b[i]*(1-alpha));};
 const lum=c=>c.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
 const findings=[];
 for(const e of document.querySelectorAll('body *')){
  if(!e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})||e.closest('[hidden],input:disabled')||e.closest('button:disabled')&&!e.closest('body.h2o-portal')||['SCRIPT','STYLE','OPTION','SVG','PATH'].includes(e.tagName))continue;
  const text=[...e.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent.trim()).join(' ').trim();if(!text||!/[a-zäöüß]/i.test(text))continue;
  const s=getComputedStyle(e),size=parseFloat(s.fontSize),chain=[];let n=e;while(n){chain.unshift(n);n=n.parentElement;}let bg=[255,255,255],image=false;for(const a of chain){const style=getComputedStyle(a);bg=over(rgb(style.backgroundColor),bg);if(rgb(style.backgroundColor).length===3||rgb(style.backgroundColor)[3]===1)image=false;if(style.backgroundImage!=='none')image=true;}
  const fg=over(rgb(s.color),bg),l=[lum(fg),lum(bg)].sort((a,b)=>b-a),ratio=(l[0]+.05)/(l[1]+.05),min=size>=24||size>=18.66&&parseInt(s.fontWeight)>=700?3:4.5;
  if(size>0&&(size<14-.01||ratio<min&&!image))findings.push({selector:e.id?'#'+e.id:e.tagName.toLowerCase()+'.'+[...e.classList].join('.'),text:text.slice(0,70),size,ratio:+ratio.toFixed(2),color:s.color,bg:bg.map(Math.round),image});
 }
 const overflow=document.documentElement.scrollWidth>innerWidth||[...document.querySelectorAll('main')].some(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+1);
 const overflowElements=overflow?[...document.querySelectorAll('body *')].filter(e=>e.checkVisibility()&&(e.getBoundingClientRect().right>innerWidth+1||e.clientWidth&&e.scrollWidth>e.clientWidth+1)).map(e=>({tag:e.tagName,id:e.id,classes:e.className,text:e.textContent.slice(0,60),width:e.getBoundingClientRect().width,clientWidth:e.clientWidth,scrollWidth:e.scrollWidth})).slice(-20):[];return {findings,overflow,overflowElements};
}
(async()=>{const browser=await chromium.launch({headless:true,...(process.env.QA_BROWSER?{channel:process.env.QA_BROWSER}:{})});const results=[],errors=[];try{
 const page=await browser.newPage({serviceWorkers:'block'});page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{const u=new URL(route.request().url()),file=path.resolve(root,'.'+u.pathname);if(u.hostname!=='localhost'||!file.startsWith(root+path.sep))return route.abort();if(!fs.existsSync(file)||fs.statSync(file).isDirectory())return route.fulfill({status:404,body:'Missing'});return route.fulfill({path:file,contentType:{'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.json':'application/json'}[path.extname(file)]||'application/octet-stream'});});
 await page.goto('http://localhost/index.html');await page.evaluate(()=>{AppStartup.update({ready:true});AppStartup.update=()=>{};});await page.locator('#appStartup').waitFor({state:'hidden'});if(process.env.QA_TEXT_SCALE)await page.evaluate(scale=>document.documentElement.style.setProperty('font-size',scale+'%','important'),process.env.QA_TEXT_SCALE);await page.evaluate(()=>{oneDriveAdministrationReady=()=>true;oneDriveStateConfirmed=true;adminUnlocked=true;resetAdminTimeout();});
 for(const width of [320,390,768,1280]){await page.setViewportSize({width,height:900});for(const view of ['attendanceView','settingsView','settingsDrinksView','settingsMembersView','settingsHistoryView','settingsStatisticsView','settingsSecurityView','settingsFilesView','settingsGoalsView','settingsRemindersView','settingsBacklogView','settingsPushView','helpView','contactsView','privacyHelpView']){await page.evaluate(id=>{document.querySelectorAll('main.app-shell>.view').forEach(view=>view.hidden=view.id!==id);},view);assert.equal(await page.locator('#'+view).isVisible(),true,view+' visible');results.push({page:view,width,...await page.evaluate(inspect)});if(process.env.QA_SCREENSHOT&&view==='settingsView'&&width===768)await page.screenshot({path:process.env.QA_SCREENSHOT.replace('.png','-settings.png')});}}
 const agendaNow=Date.parse('2026-12-22T08:00:00+01:00');
 await page.clock.setFixedTime(new Date(agendaNow));
 await page.goto('http://localhost/deckel.html');/* Also cover devices without a German hyphenation dictionary. */await page.evaluate(()=>document.getElementById('portal-menu-title').style.hyphens='none');if(process.env.QA_TEXT_SCALE)await page.evaluate(scale=>document.documentElement.style.setProperty('font-size',scale+'%','important'),process.env.QA_TEXT_SCALE);await page.waitForFunction(()=>!DeckelReload.isLoading()&&!DeckelUpdate.isRefreshing());await page.locator('#h2oStartup').waitFor({state:'hidden'});
 await page.route('https://test.account.workers.dev/**',route=>route.fulfill({json:{configured:true,uncertainReplies:true,fetchedAt:agendaNow,stale:false,leader:false,evidence:{version:1,medical:{g262:'2030-12-31',g263:''},breathing:null,driver:null},syncedAt:agendaNow,events:[{id:'qa-next',title:'Allgemeine Probe – technische Hilfeleistung',location:'Feuerwehrgerätehaus Wasser',start:agendaNow+3600000,end:agendaNow+7200000,sessionType:'Probe',status:'maybe',version:1},{id:'qa-open',title:'Sonderprobe Atemschutz',start:agendaNow+86400000,end:agendaNow+90000000,sessionType:'Sonderprobe',status:'open',version:0},{id:'qa-later',title:'Nächste Probe',start:agendaNow+172800000,end:agendaNow+176400000,sessionType:'Probe',status:'yes',version:0}]}}));
 await page.evaluate(async()=>{history.replaceState(null,'','#a='+'1'.repeat(32));await H2OPortal.render({actions:{central:true,origin:'https://test.account.workers.dev',capability:'a'.repeat(43),revision:'qa'}});document.querySelector('#account').hidden=false;document.querySelector('#phone-menu').hidden=false;document.getElementById('h2o-onboarding')?.dispatchEvent(new Event('cancel',{cancelable:true}));DeckelMobile.show(true);document.getElementById('status').textContent='';});
 for(const width of [320,390,768,1280]){await page.setViewportSize({width,height:900});for(const button of await page.locator('#deckel-nav button:visible').all()){
  const layout=await button.evaluate(e=>{
   const label=e.querySelector('strong'),button=e.getBoundingClientRect(),range=document.createRange();
   range.selectNodeContents(label);
   const clipped=[...range.getClientRects()].some(rect=>
    rect.left<button.left-1||rect.right>button.right+1||rect.top<button.top-1||rect.bottom>button.bottom+1);
   return {label:label.textContent,width:button.width,height:button.height,clipped};
  });
  assert.ok(layout.width>=44&&layout.height>=44&&!layout.clipped,'navigation at '+width+': '+JSON.stringify(layout));
 }for(const target of ['portal-section','portal-evidence','account','portal-points','deckel-more','portal-challenge','more-security','more-water','more-contacts','more-help']){await page.evaluate(id=>DeckelMobile.jump(id),target);await page.waitForFunction(()=>!document.getElementById('portal-refresh').disabled);if(target==='portal-section'){
 const band=await page.evaluate(()=>{
  const row=day=>document.querySelector('.portal-agenda-day-row[data-day="'+day+'"]');
  const days=[22,23,24,25,26].map(d=>row('2026-12-'+d));
  return {backgrounds:days.map(d=>getComputedStyle(d).backgroundColor),
   contiguous:days.slice(1,-1).every((d,i)=>{
    const bridge=getComputedStyle(d,'::after'),next=days[i+2];
    return bridge.backgroundColor===getComputedStyle(d).backgroundColor
     &&Math.abs(parseFloat(bridge.blockSize)-(next.getBoundingClientRect().top-d.getBoundingClientRect().bottom))<1;
   }),
   schoolLabel:getComputedStyle(days[1].querySelector('.portal-agenda-day-mark[data-kind=school]')).backgroundColor,
   schoolDate:getComputedStyle(days[1].querySelector('.portal-agenda-day')).backgroundColor,
   today:getComputedStyle(days[0].querySelector('.portal-agenda-day')).backgroundColor,
   card:getComputedStyle(days[1].querySelector('.portal-agenda-entry')).backgroundColor,
   holiday:getComputedStyle(days[3].querySelector('.portal-agenda-day')).backgroundColor,
   empty:!days[3].querySelector('.portal-agenda-entry')};
 });
 assert.notEqual(band.backgrounds[0],band.backgrounds[1],'the band does not include non-holiday days');
 assert.ok(band.backgrounds.slice(1).every(color=>color===band.backgrounds[1])&&band.contiguous&&band.empty,'a connected band covers holidays with and without appointments');
 assert.notEqual(band.card,band.backgrounds[1],'the appointment card remains distinct');
 assert.equal(band.schoolLabel,'rgba(0, 0, 0, 0)','school holidays have plain text instead of a badge');
 assert.equal(band.schoolDate,'rgb(230, 238, 247)','school holidays use the normal date-chip background');
 assert.equal(band.holiday,'rgb(227, 243, 221)','the public-holiday date remains green');
 assert.equal(band.today,'rgb(120, 43, 60)','Today remains bordeaux');
 for(const height of [600,900]){await page.setViewportSize({width,height});await page.evaluate(()=>document.getElementById('deckel-main').scrollTo({top:0,behavior:'instant'}));
 const positions=await page.evaluate(()=>{const cards=document.querySelectorAll('.portal-agenda-summary'),main=document.getElementById('deckel-main');return {second:cards[1].getBoundingClientRect().top,bottom:main.getBoundingClientRect().bottom};});
 assert.ok(Number.isFinite(positions.second)&&positions.second>0,'next appointment has a valid layout');
 await page.locator('.portal-agenda-summary').nth(1).scrollIntoViewIfNeeded();assert.ok(await page.locator('.portal-agenda-summary').nth(1).evaluate(e=>{const r=e.getBoundingClientRect(),m=document.getElementById('deckel-main').getBoundingClientRect();return r.bottom>m.top&&r.top<m.bottom;}),'next appointment reachable');
 }
 await page.evaluate(()=>document.getElementById('deckel-main').scrollTo({top:0,behavior:'instant'}));
 }results.push({page:target,width,...await page.evaluate(inspect)});if(process.env.QA_SCREENSHOT&&[320,390].includes(width)&&target==='portal-section')await page.screenshot({path:width===390?process.env.QA_SCREENSHOT:process.env.QA_SCREENSHOT.replace('.png','-320.png')});}}
 assert.equal(await page.locator('#portal-section > h2,#portal-section > .eyebrow,#portal-events > h3').count(),0,'no redundant calendar headings');
 assert.equal(await page.locator('.portal-agenda-summary').count(),3,'all agenda rows remain present in chronological order');
 assert.equal(await page.locator('.portal-agenda-entry[open]').count(),0,'agenda opens in compact view');
 const out=process.env.QA_REPORT||path.join(root,'../readability-results.json');fs.writeFileSync(out,JSON.stringify({results,errors},null,2));
 console.log('Readability inventory:',out);console.log(JSON.stringify({screens:results.length,overflow:results.filter(r=>r.overflow).map(r=>({page:r.page,width:r.width,elements:r.overflowElements})),uniqueFindings:[...new Map(results.flatMap(r=>r.findings).map(f=>[f.selector+f.color+f.size,f])).values()],errors},null,2));
 if(process.env.QA_STRICT){assert.deepEqual(errors,[]);assert.equal(results.some(r=>r.overflow),false,'horizontal overflow');assert.equal(results.some(r=>r.findings.length),false,'font size or contrast findings');}
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
