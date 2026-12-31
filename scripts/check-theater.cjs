// Local browser verification with synthetic people and requests; no production writes.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright');const root=path.resolve(__dirname,'..');
(async()=>{const browser=await chromium.launch({...(process.env.QA_BROWSER?{channel:process.env.QA_BROWSER}:{}),headless:true});let reviewPage;try{const page=await browser.newPage({serviceWorkers:'block',viewport:{width:1024,height:900}}),errors=[];reviewPage=page;page.on('pageerror',e=>errors.push(e.message));page.on('dialog',dialog=>dialog.accept(dialog.type()==='prompt'?'ZURÜCKSETZEN':undefined));await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.hostname!=='localhost')return route.abort();const file=path.resolve(root,'.'+u.pathname);if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return route.fulfill({status:404,body:'Missing'});const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json'};return route.fulfill({path:file,contentType:types[path.extname(file)]||'application/octet-stream'});});await page.addInitScript(()=>{
 window.qaCheerAudioStarts=[];
 const start=AudioBufferSourceNode.prototype.start;
 AudioBufferSourceNode.prototype.start=function(...args){
  if(this.buffer?.duration<3.2&&this.buffer?.duration>3.1){
   const data=this.buffer.getChannelData(0);
   let peak=0;for(const value of data)peak=Math.max(peak,Math.abs(value));
   const salvos=[.9,1.55,2.22].map(start=>{
    let hit=0;const rate=this.buffer.sampleRate;
    for(let i=Math.ceil(start*rate);i<Math.floor((start+.06)*rate);i++)hit=Math.max(hit,Math.abs(data[i]));
    return hit;
   });
   let fuse=0;for(let i=0;i<Math.floor(.88*this.buffer.sampleRate);i++)fuse=Math.max(fuse,Math.abs(data[i]));
   qaCheerAudioStarts.push({seconds:this.buffer.duration,peak,salvos,fuse});
  }
  return start.apply(this,args);
 };
});
await page.goto('http://localhost/index.html');await page.evaluate(()=>{AppStartup.update({ready:true});AppStartup.update=()=>{};});await page.locator('#appStartup').waitFor({state:'hidden'});await page.locator('#menuToggleButton').click();await page.locator('#eventsTab').click();
const choices=page.locator('#eventsView .theater-launch-card');
assert.deepEqual(await choices.locator('.theater-launch-title').allTextContents(),['Theaternachmittag','Brezelwürfeln']);
for(const width of [320,1024]){
 await page.setViewportSize({width,height:900});
 const [first,second]=await choices.evaluateAll(cards=>cards.map(card=>{const r=card.getBoundingClientRect();return {top:r.top,right:r.right};}));
 assert.equal(first.top===second.top,width===1024);
 assert.ok(Math.max(first.right,second.right)<=width);
}
if(process.env.CAPTURE_THEATER_HELP){
 const grid=page.locator('#eventsView');
 await page.mouse.move(0,0);
 const box=await grid.boundingBox();
 const dir=path.join(root,'assets/help/guide');
 await grid.screenshot({path:path.join(dir,'geraetehaus-veranstaltungen.jpg'),type:'jpeg',quality:85,animations:'disabled'});
 const sizesFile=path.join(dir,'screens.json'),sizes=JSON.parse(fs.readFileSync(sizesFile,'utf8'));
 sizes['geraetehaus-veranstaltungen']={width:Math.round(box.width),height:Math.round(box.height)};
 fs.writeFileSync(sizesFile,JSON.stringify(sizes,null,2)+'\n');
}
await page.evaluate(()=>{oneDriveAdministrationReady=()=>false;});
await page.locator('#events-brezel').click();
assert.equal(await page.locator('#adminLoginView').isVisible(),false);
assert.equal(await page.locator('#brezelHouseView').isVisible(),false);
await page.locator('#events-theater').click();
assert.equal(await page.locator('#theaterMenuView').isVisible(),true);
assert.equal(await page.locator('#eventsTab').getAttribute('aria-current'),'page');
await page.locator('#theaterMenuView .theater-launch-main').click();
assert.equal(await page.locator('#theaterView').isVisible(),false);
assert.equal(await page.locator('#theaterMenuView').isVisible(),true);
await page.evaluate(()=>{oneDriveAdministrationReady=()=>true;adminUnlocked=false;window.qaBrezelResets=0;window.qaBrezelLowCheer=false;window.qaSetsRemaining=2;window.qaLivePoints=8;window.qaTableThreePretzels=4;window.qaThreeHundreds=2;window.qaTheater={id:'test-event',title:'Testtheater 2026',open:true,version:1,items:[{id:'beer',name:'Testbier',category:'Getränke',cents:300,active:true},{id:'food',name:'Testessen',category:'Essen',cents:550,active:true}]};window.qaOrders=[{id:'order-a',member:'person-a',name:'Anna Beispiel',createdAt:Date.now()-6*60000,state:'open',lines:[{...qaTheater.items[0],quantity:4}]},{id:'order-b',member:'person-b',name:'Max Muster',createdAt:Date.now(),state:'open',lines:[{...qaTheater.items[1],quantity:2}]}];DrinksCentral.connection=async()=>({source:'test-source',origin:'https://example.workers.dev'});DrinksPush.request=async(c,p,d)=>{if(p==='/admin/portal/brezel/celebrations')return {events:d.after===0?[{id:1,name:'Lina Beispiel'}]:qaBrezelLowCheer&&d.withPoints&&d.after===1?[{id:2,name:'Mia Muster',points:6}]:[]};if(p==='/admin/portal/brezel/reset'){if(d.confirmReset!==true)throw Error('Missing confirmation');qaBrezelResets++;return {reset:true};}if(p==='/admin/portal/brezel/list')return {groups:qaBrezelResets?[]:[
 {id:'table-1',name:'Tisch 1',preliminaryPoints:{highest:{points:913,throws:6},lowest:{points:0,throws:0}},milestones:[{order:'highest',hits:[{name:'Anna Beispiel',count:qaThreeHundreds}],bestSet:{points:660,holders:[{name:'Anna Beispiel',rounds:3}]}}],progress:{setCount:3,setsRemaining:qaSetsRemaining},liveSet:{setIndex:4-qaSetsRemaining,rounds:3,order:'highest',rows:[{name:'Anna Beispiel',points:qaLivePoints,entered:1}]},ranking:[{place:1,name:'Anna Beispiel',pretzels:3},{place:2,name:'Mia Muster',pretzels:1},{place:3,name:'Leo Test',pretzels:0}],bestRounds:[{order:'highest',points:300,names:['Anna Beispiel']}],highestRound:{points:300,names:['Anna Beispiel']}},
 {id:'table-2',name:'Tisch 2',preliminaryPoints:{highest:{points:900,throws:3},lowest:{points:13,throws:2}},milestones:[{order:'highest',hits:[{name:'Anna Beispiel',count:3}],bestSet:{points:900,holders:[{name:'Anna Beispiel',rounds:3}]}},{order:'lowest',hits:[{name:'Max Muster',count:1}],bestSet:{points:13,holders:[{name:'Max Muster',rounds:2}]}}],ranking:[{place:1,name:'Max Muster',pretzels:2},{place:1,name:'Anna Beispiel',pretzels:2},{place:3,name:'Emil Test',pretzels:0}],bestRounds:[{order:'highest',points:300,names:['Anna Beispiel']},{order:'lowest',points:6,names:['Max Muster','Anna Beispiel']}],highestRound:{points:300,names:['Anna Beispiel']}},
 {id:'table-3',name:'Tisch 3',preliminaryPoints:{highest:{points:0,throws:0},lowest:{points:1200,throws:100}},milestones:[{order:'lowest',hits:[{name:'Noah Beispiel',count:2}],bestSet:{points:12,holders:[{name:'Noah Beispiel',rounds:2}]}}],ranking:[{place:1,name:'Noah Beispiel',pretzels:qaTableThreePretzels},{place:2,name:'Ella Muster',pretzels:1}],bestRounds:[{order:'lowest',points:6,names:['Noah Beispiel']}],highestRound:{points:15,names:['Ella Muster']}}
 ]};if(p.endsWith('/events'))return {events:[qaTheater]};if(p.endsWith('/list'))return {event:qaTheater,orders:qaOrders,servedAt:Date.now()};if(p.endsWith('/reserve')){qaOrders.filter(o=>d.orderIds.includes(o.id)).forEach(o=>{o.state='reserved';o.reservation=d.batchId;});qaOrders.push({id:'order-new',member:'person-a',name:'Anna Beispiel',createdAt:Date.now(),state:'open',lines:[{...qaTheater.items[0],quantity:2}]});return {ok:true};}if(p.endsWith('/reset')){qaOrders=[];qaTheater={...qaTheater,open:false,version:qaTheater.version+1};return {event:qaTheater,ok:true};}if(p.endsWith('/complete')){qaOrders.filter(o=>o.reservation===d.batchId).forEach(o=>o.state='done');return {ok:true};}if(p.endsWith('/save')){qaTheater={...d.catalog,id:d.eventId,version:d.expectedVersion+1};return {event:qaTheater};}throw Error('Unexpected '+p);};});
await page.locator('#theaterMenuView header button').click();
await page.locator('#events-brezel').click();
await page.locator('#brezel-house-groups').getByText('Tisch 1').waitFor();
const dashboard=page.locator('#brezelHouseView'), groupCards=dashboard.locator('#brezel-house-groups .brezel-house-card');
const sectionOrder=await dashboard.locator('.brezel-house-section-heading').allTextContents();
assert.deepEqual(sectionOrder,['Spielgruppen','Gesamtauswertung'],'live groups appear before the day rankings');
const snow=dashboard.locator('#brezel-house-snow');
assert.equal(await snow.isVisible(),true);
assert.equal(await snow.evaluate(el=>getComputedStyle(el).pointerEvents),'none');
assert.equal(await snow.evaluate(el=>getComputedStyle(el,'::before').animationName),'brezel-house-snowfall');
assert.equal(await dashboard.getByRole('button',{name:'Schnee',exact:true}).count(),0);
const compactHeader=dashboard.locator('.brezel-house-header');
assert.deepEqual(await compactHeader.getByRole('button').evaluateAll(nodes=>nodes.map(el=>el.getAttribute('aria-label'))),['Zurück zu Veranstaltungen','Aktualisieren']);
assert.equal(await compactHeader.locator('#brezel-house-reset').count(),0);
const cheer=dashboard.locator('#brezel-house-celebration');
await cheer.waitFor({state:'visible'});
assert.equal(await cheer.locator('strong').textContent(),'Lina Beispiel');
assert.match(await cheer.textContent(),/300 Punkte/);
assert.match(await cheer.locator('.brezel-house-cheer-title').textContent(),/Volltreffer!/);
assert.equal(await cheer.locator('.brezel-house-fireworks i').count(),36);
assert.equal(await cheer.locator('.brezel-party-confetti').count(),32);
assert.deepEqual(await cheer.locator('.brezel-house-fireworks i').evaluateAll(nodes=>[...new Set(nodes.map(el=>el.style.getPropertyValue('--offset')))]),['900ms','1550ms','2220ms']);
assert.equal(await cheer.locator('audio,video').count(),0);
assert.deepEqual(await page.evaluate(()=>qaCheerAudioStarts),[]);
assert.equal(await cheer.evaluate(n=>getComputedStyle(n).pointerEvents),'none');
assert.equal(await cheer.evaluate(n=>getComputedStyle(n).backgroundColor),'rgba(0, 0, 0, 0)','300er full-screen overlay is transparent');
assert.equal(await cheer.getAttribute('data-points'),'300');

await page.emulateMedia({reducedMotion:'reduce'});
assert.equal(await snow.evaluate(el=>getComputedStyle(el,'::before').animationName),'none');
assert.equal(await cheer.locator('.brezel-house-fireworks').isVisible(),false);
assert.equal(await cheer.locator('.brezel-house-cheer').evaluate(el=>getComputedStyle(el).animationName),'none');
assert.equal(await cheer.locator('#brezel-house-celebration-name').isVisible(),true);
await cheer.waitFor({state:'hidden',timeout:7000});
await page.emulateMedia({reducedMotion:'no-preference'});
await page.setViewportSize({width:1280,height:720});
const fireworkSound=dashboard.getByRole('button',{name:'Feuerwerkston'});
assert.equal(await fireworkSound.getAttribute('aria-pressed'),'false');
await fireworkSound.click();
await page.waitForFunction(()=>qaCheerAudioStarts.length===1);
assert.equal(await fireworkSound.getAttribute('aria-pressed'),'true');
assert.ok(await page.evaluate(()=>{const clip=qaCheerAudioStarts[0];return clip.peak<.5&&clip.fuse>.02&&clip.salvos.every(peak=>peak>1.55*clip.fuse);}));
await page.evaluate(()=>{window.qaBrezelLowCheer=true;});
await cheer.getByText('6 Punkte!',{exact:true}).waitFor();
assert.equal(await cheer.getAttribute('data-points'),'6');
assert.ok(await cheer.evaluate(el=>{const r=el.getBoundingClientRect(),card=el.querySelector('.brezel-house-cheer').getBoundingClientRect();return r.width>=innerWidth-1&&r.height>=innerHeight-1&&card.width>=innerWidth*.7&&getComputedStyle(el).backgroundColor==='rgba(0, 0, 0, 0)';}),'6er uses the full projector with a wide, transparent overlay');

assert.equal(await cheer.locator('strong').textContent(),'Mia Muster');
assert.equal(await page.evaluate(()=>qaCheerAudioStarts.length),2);
if(process.env.CAPTURE_BREZEL_FIREWORKS_HELP){
 const size=page.viewportSize(),preview={width:1280,height:720};
 await page.setViewportSize(preview);
 await page.mouse.move(0,0);
 assert.equal(await dashboard.locator('#brezel-projector').isVisible(),true);
 const dir=path.join(root,'assets/help/guide');
 await page.screenshot({path:path.join(dir,'geraetehaus-brezel-feuerwerk.jpg'),type:'jpeg',quality:87,style:'.brezel-house-fireworks i{animation-delay:-.48s!important;animation-play-state:paused!important}.brezel-party-confetti{animation-delay:-.7s!important;animation-play-state:paused!important}.brezel-house-cheer{animation:none!important}'});
 const file=path.join(dir,'screens.json'),sizes=JSON.parse(fs.readFileSync(file,'utf8'));
 sizes['geraetehaus-brezel-feuerwerk']=preview;
 fs.writeFileSync(file,JSON.stringify(sizes,null,2)+'\n');
 await page.setViewportSize(size);
}
await cheer.waitFor({state:'hidden',timeout:7000});
await fireworkSound.click();
assert.equal(await fireworkSound.getAttribute('aria-pressed'),'false');
await page.setViewportSize({width:1024,height:900});
assert.equal(await dashboard.locator('#brezel-house-status').textContent(),'3 Spielgruppen');
assert.equal(await groupCards.count(),3);
const overview=dashboard.getByRole('region',{name:'Gesamtauswertung'});
assert.equal(await overview.count(),1);
assert.deepEqual(await overview.locator('#brezel-house-leaders h4').allTextContents(),['Gewinnbaum','Gruppenvergleich','Meiste 300er','Meiste 6er']);
assert.deepEqual(await groupCards.locator('h4').allTextContents(),['Tisch 1','Tisch 2','Tisch 3']);
const tree=overview.locator('.brezel-winner-tree-card');
assert.deepEqual(await tree.locator('.brezel-winner-level-head').allTextContents(),['1. Platz4 🥨','2. Platz3 🥨','3. Platz2 🥨','5. Platz1 🥨']);
assert.deepEqual(await tree.locator('.brezel-winner-people li').allTextContents(),['Noah BeispielTisch 3','Anna BeispielTisch 1','Anna BeispielTisch 2','Max MusterTisch 2','Ella MusterTisch 3','Mia MusterTisch 1']);
assert.equal(await tree.locator('.brezel-winner-first').count(),1);

const groupHeaderColors=await groupCards.locator('header').evaluateAll(headers=>headers.map(header=>getComputedStyle(header).backgroundColor));
assert.equal(new Set(groupHeaderColors).size,3);
const lead=dashboard.locator('#brezel-house-lead');
assert.equal(await lead.locator('p').textContent(),'Tisch-Spitzenreiter: Tisch 3 · 5 Brezeln');
assert.equal(await groupCards.nth(2).getByText('Spitzenreiter',{exact:true}).isVisible(),true);
assert.equal(await groupCards.locator('.brezel-house-lead-badge').count(),1);


assert.equal(await groupCards.nth(0).locator('.brezel-house-set-progress').innerText(),'Noch 2 Sätze zu spielen');
const comparison=dashboard.locator('.brezel-house-standings:not(.brezel-house-hit-list) li');
assert.deepEqual((await comparison.allTextContents()).map(s=>s.replace(/\s+/g,'')),['1.Tisch35','2.Tisch14','2.Tisch24']);
assert.equal(await dashboard.locator('.brezel-house-summary-section:not(.brezel-house-milestones) .brezel-house-record-score').count(),0);
const highHits=dashboard.locator('.brezel-house-milestones').filter({hasText:'Meiste 300er'});
const lowHits=dashboard.locator('.brezel-house-milestones').filter({hasText:'Meiste 6er'});
assert.deepEqual(await highHits.locator('.brezel-house-hit-list li').allTextContents(),['1.Anna BeispielTisch 23×','2.Anna BeispielTisch 12×']);
assert.deepEqual(await lowHits.locator('.brezel-house-hit-list li').allTextContents(),['1.Noah BeispielTisch 32×','2.Max MusterTisch 21×']);
assert.match(await highHits.locator('.brezel-house-set-record').innerText(),/900 Punkte[\s\S]*Tisch 2 · 3 Runden/);
assert.match(await lowHits.locator('.brezel-house-set-record').innerText(),/12 Punkte[\s\S]*Tisch 3 · 2 Runden/);
assert.equal(await groupCards.nth(1).locator('.brezel-house-winner').count(),2);
assert.deepEqual(await groupCards.nth(1).locator('.brezel-house-score').allTextContents(),['2','2','0']);
assert.doesNotMatch(await groupCards.nth(1).innerText(),/Niedrigste Einzelrunde|Höchste Einzelrunde/);
assert.doesNotMatch(await groupCards.nth(0).innerText(),/Lina Beispiel/);
for(const [width,height,columns] of [[320,680,1],[768,1024,2],[1024,768,2],[1366,1024,3]]){
 await page.setViewportSize({width,height});
 const bar=await compactHeader.boundingBox();
 assert.ok(bar.height<=60&&bar.x+bar.width<=width,'compact header at '+width+': '+JSON.stringify(bar));
 for(const action of await compactHeader.getByRole('button').all()){const box=await action.boundingBox();assert.ok(box.width>=44&&box.height>=44);}
 const bounds=await groupCards.evaluateAll(cards=>cards.map(card=>({top:card.getBoundingClientRect().top,left:card.getBoundingClientRect().left,right:card.getBoundingClientRect().right})));
 assert.equal(new Set(bounds.map(b=>b.left)).size,columns,JSON.stringify({width,bounds,grid:await dashboard.locator(".brezel-house-grid").evaluate(x=>getComputedStyle(x).gridTemplateColumns)}));
 assert.ok(bounds.every(b=>b.right<=width));
 for(const card of await groupCards.all()){
  const title=card.locator('.brezel-house-card-title h4'), meta=card.locator('.brezel-house-card-meta');
  const metrics=()=>title.evaluate(el=>({font:parseFloat(getComputedStyle(el).fontSize),weight:Number(getComputedStyle(el).fontWeight),height:el.clientHeight,right:el.getBoundingClientRect().right,fits:el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1}));
  const short=await metrics();
  assert.ok(short.font>=(width>=1024?30:24)&&short.weight>=750&&short.fits);
  assert.ok((await meta.boundingBox()).y>=(await title.boundingBox()).y+short.height);
  const original=await title.textContent();
  await title.evaluate(el=>{el.textContent='Brezelwürfelgemeinschaft'.repeat(3);});
  const long=await metrics();
  assert.ok(long.height>short.height&&long.fits&&long.right<=width);
  await title.evaluate((el,text)=>{el.textContent=text;},original);
 }
 assert.ok(await overview.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth));

}
if(process.env.CAPTURE_BREZEL_DASHBOARD_HELP){
 await page.setViewportSize({width:1366,height:1220});
 await page.evaluate(()=>window.scrollTo(0,0));
 await page.mouse.move(0,0);
 const box=await dashboard.boundingBox(),dir=path.join(root,'assets/help/guide');
 await dashboard.screenshot({path:path.join(dir,'geraetehaus-brezel.jpg'),type:'jpeg',quality:85,animations:'disabled'});
 const sizesFile=path.join(dir,'screens.json'),sizes=JSON.parse(fs.readFileSync(sizesFile,'utf8'));
 sizes['geraetehaus-brezel']={width:Math.round(box.width),height:Math.round(box.height)};
 fs.writeFileSync(sizesFile,JSON.stringify(sizes,null,2)+'\n');
}
// A seven-table projector snapshot uses the real Gerätehaus entry point and synthetic scores.
await page.evaluate(()=>{
 window.qaStandardRequest=DrinksPush.request;window.qaProjectedCount=7;
 DrinksPush.request=async(...args)=>{
  const data=await qaStandardRequest(...args);
  if(args[1]!=='/admin/portal/brezel/list'||!data.groups.length)return data;
  return {groups:[...data.groups,...Array.from({length:4},(_,i)=>{
   const ranking=Array.from({length:8},(_,j)=>({name:'Spieler '+(j+1)+' · Mustername',place:j+1,pretzels:j===0?2:0}));
   return {id:'sample-'+i,preliminaryPoints:{highest:{points:110,throws:1},lowest:{points:0,throws:0}},name:i===3?'Wassermer Würfelgemeinschaft':'Tisch '+(i+4),ranking,
    progress:{setCount:5,setsRemaining:3},liveSet:{setIndex:3,rounds:6,order:'lowest',playerCount:ranking.length,invalidThrows:0,rows:ranking.map((x,j)=>({name:x.name,points:12+j,entered:2}))},
    bestRounds:[{order:'lowest',points:6,names:[ranking[0].name]},{order:'highest',points:260,names:[ranking[1].name]}],
    highestRound:{points:260,names:[ranking[1].name]}};
  })].slice(0,qaProjectedCount)};
 };
});
for(const [width,height] of [[1024,576],[1280,720],[1920,1080]]){
 await page.setViewportSize({width,height});
 await dashboard.getByRole('button',{name:'Aktualisieren'}).click();
 const projection=dashboard.locator('#brezel-projector');
 await projection.getByRole('heading',{name:'Wassermer Würfelgemeinschaft'}).waitFor();
 assert.equal(await projection.locator('article').count(),8);
 assert.equal(await dashboard.locator('#brezel-house-boards').isVisible(),false);
 assert.equal(await dashboard.locator('#brezel-projector-lead').isVisible(),false,'avoid duplicate winner headline');
 const summary=projection.getByRole('article').filter({has:page.getByRole('heading',{name:'Gewinnbaum',exact:true})});
 assert.equal(await summary.getByText(/\d+ 🥨 gesamt/).isVisible(),true);
 assert.equal(await summary.locator('.brezel-projector-winner-tree li').count(),3);
 assert.match(await summary.locator('.brezel-projector-first').innerText(),/Noah Beispiel[\s\S]*Tisch 3[\s\S]*4/);
 assert.match(await projection.getByRole('article').filter({has:page.getByRole('heading',{name:'Tisch 3',exact:true})}).innerText(),/5 🥨 · Brezelrang 1/);
 const currentTable=projection.getByRole('article').filter({has:page.getByRole('heading',{name:'Tisch 4',exact:true})});
 assert.match(await currentTable.locator('thead').innerText(),/Live tief/);
 assert.equal(await currentTable.locator('.brezel-projector-live-best').count(),1);
 assert.match(await currentTable.locator('.brezel-projector-live-best').innerText(),/12[\s\S]*2\/6/);
 assert.equal(await projection.getByRole('article').filter({has:page.getByRole('heading',{name:'Tisch 1',exact:true})}).locator('.brezel-projector-live-best').count(),0,'no false best with missing scores');

 assert.match(await summary.locator('.brezel-final-match').innerText(),/Finale · Qualifikation[\s\S]*Gleichstand/);
 assert.equal(await summary.locator('.brezel-projector-fact').count(),0,'dense projector shows only qualification and winners');


 const fits=await projection.locator('article').evaluateAll(cards=>cards.map(card=>{
  const r=card.getBoundingClientRect();
  return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,scroll:card.scrollHeight-card.clientHeight};
 }));
 assert.equal(new Set(fits.map(x=>x.x)).size,4);
 assert.equal(new Set(fits.map(x=>x.y)).size,2);
 const highlight=await summary.boundingBox();
 assert.equal(highlight.y,fits[0].y);
 assert.equal(highlight.x,Math.min(...fits.map(x=>x.x)),'Gewinnbaum stays permanently top left');
 assert.ok(fits.every(x=>x.right<=width&&x.bottom<=height&&x.scroll<=1),JSON.stringify({width,fits}));
 const board=await dashboard.evaluate(el=>({scroll:el.scrollHeight-el.clientHeight,top:el.scrollTop}));
 assert.deepEqual(board,{scroll:0,top:0});
 if(width===1920&&process.env.CAPTURE_BREZEL_PROJECTOR_HELP){
  const dir=path.join(root,'assets/help/guide');
  await page.mouse.move(0,0);
  await dashboard.screenshot({path:path.join(dir,'geraetehaus-brezel-leinwand.jpg'),type:'jpeg',quality:88,animations:'disabled'});
  const file=path.join(dir,'screens.json'),sizes=JSON.parse(fs.readFileSync(file,'utf8'));
  sizes['geraetehaus-brezel-leinwand']={width,height};
  fs.writeFileSync(file,JSON.stringify(sizes,null,2)+'\n');
 }
}
for(const count of [1,2,4,5,6]){
 await page.setViewportSize({width:1280,height:720});
 await page.evaluate(n=>window.qaProjectedCount=n,count);
 await dashboard.getByRole('button',{name:'Aktualisieren'}).click();
 const projection=dashboard.locator('#brezel-projector');
 await page.waitForFunction(n=>document.getElementById('brezel-projector-tiles').dataset.count===String(n),count);
 assert.equal(await projection.locator('article').count(),count+1);
 const coverage=await projection.locator('article').evaluateAll(cards=>{const box=document.getElementById('brezel-projector-tiles').getBoundingClientRect();const rects=cards.map(card=>card.getBoundingClientRect());return {left:Math.min(...rects.map(r=>r.left))-box.left,right:box.right-Math.max(...rects.map(r=>r.right)),top:Math.min(...rects.map(r=>r.top))-box.top,bottom:box.bottom-Math.max(...rects.map(r=>r.bottom)),overflow:cards.some(c=>c.scrollHeight-c.clientHeight>1)}});
 assert.ok(Math.max(coverage.left,coverage.right,coverage.top,coverage.bottom)<=1&&!coverage.overflow,JSON.stringify({count,coverage}));
}
await page.evaluate(()=>window.qaProjectedCount=7);
await dashboard.getByRole('button',{name:'Aktualisieren'}).click();
await dashboard.locator('#brezel-projector').getByRole('heading',{name:'Wassermer Würfelgemeinschaft'}).waitFor();
await dashboard.getByRole('button',{name:'Details',exact:true}).click();
await dashboard.locator('#brezel-house-groups').getByRole('heading',{name:'Wassermer Würfelgemeinschaft'}).waitFor();
assert.equal(await dashboard.locator('#brezel-projector').isVisible(),false);
await dashboard.getByRole('button',{name:'Leinwand',exact:true}).click();
assert.equal(await dashboard.locator('#brezel-projector').isVisible(),true);
await page.setViewportSize({width:1024,height:900});
await page.evaluate(()=>{DrinksPush.request=qaStandardRequest;});
await dashboard.getByRole('button',{name:'Aktualisieren'}).click();
await dashboard.locator('#brezel-house-status').getByText('3 Spielgruppen',{exact:true}).waitFor();
await page.evaluate(()=>{qaTableThreePretzels=3;});
await lead.getByText('Tische gleichauf an der Spitze:',{exact:true}).waitFor();
assert.equal(await lead.locator('p').textContent(),'Tische gleichauf an der Spitze: Tisch 1, Tisch 2, Tisch 3 · 4 Brezeln');
assert.equal(await groupCards.locator('.brezel-house-lead-badge').count(),3);
await page.evaluate(()=>{qaTableThreePretzels=4;});
await lead.getByText('Tisch-Spitzenreiter:',{exact:true}).waitFor();
await page.setViewportSize({width:1024,height:900});
assert.equal(await page.locator('#theaterMenuView').isVisible(),false);
assert.equal(await page.locator('#adminLoginView').isVisible(),false);
const firstLive=groupCards.nth(0).locator('.brezel-house-live');
assert.equal(await firstLive.getByRole('heading',{name:'Live-Zwischenstand'}).count(),1);
assert.equal(await firstLive.getByText('Satz 2 von 3',{exact:true}).count(),1);
assert.equal(await groupCards.nth(0).getByRole('heading',{name:'Brezelwertung'}).count(),1);
assert.equal(await firstLive.getByText('8',{exact:true}).count(),1);
await page.evaluate(()=>{qaLivePoints=13;qaThreeHundreds=4;});
await firstLive.getByText('13',{exact:true}).waitFor();
assert.deepEqual(await highHits.locator('.brezel-house-hit-list li').allTextContents(),['1.Anna BeispielTisch 14×','2.Anna BeispielTisch 23×']);
assert.equal(await groupCards.nth(0).locator('.brezel-house-winner .brezel-house-score').textContent(),'3');
await page.evaluate(()=>{qaSetsRemaining=1;});
await dashboard.getByText('Noch 1 Satz zu spielen',{exact:true}).waitFor({timeout:15000});
// Do not present stale data as live; automatically recover after a failed list request.
await page.evaluate(()=>{window.qaBeforeFault=DrinksPush.request;window.qaFailBrezel=true;DrinksPush.request=async(...args)=>{if(args[1]==='/admin/portal/brezel/list'&&qaFailBrezel)throw Error('offline');return qaBeforeFault(...args);};});
await dashboard.getByText(/Stand nicht aktuell/).waitFor({timeout:12000});
assert.equal(await groupCards.count(),3,'last good scores remain visible');
await page.evaluate(()=>{qaFailBrezel=false;});
await dashboard.locator('#brezel-house-status').getByText('3 Spielgruppen',{exact:true}).waitFor({timeout:12000});
await page.evaluate(()=>{DrinksPush.request=async(...args)=>{const data=await qaBeforeFault(...args);if(args[1]==='/admin/portal/brezel/list'&&data.groups.length)data.groups[0].highestRound={points:301,names:['Anna Beispiel']};return data;};});
await dashboard.getByText('Ergebnisse prüfen – ungültige Werte, nicht in der Gesamtwertung.').waitFor({timeout:12000});
assert.equal(await groupCards.nth(0).locator('.brezel-house-winner').count(),0);
await page.evaluate(()=>{DrinksPush.request=qaBeforeFault;});
await dashboard.locator('#brezel-house-status').getByText('3 Spielgruppen',{exact:true}).waitFor({timeout:12000});

const reset=dashboard.locator('.brezel-house-tools #brezel-house-reset'),resetDialog=dashboard.locator('#brezel-house-reset-dialog');
await page.evaluate(()=>{window.qaBeforeFinal=DrinksPush.request;DrinksPush.request=async(...args)=>{const data=await qaBeforeFinal(...args);if(args[1]==='/admin/portal/brezel/list'&&data.groups.length){delete data.groups[0].liveSet;data.groups[0].progress={setCount:3,setsRemaining:0};data.groups[1].preliminaryPoints={highest:{points:110,throws:1},lowest:{points:0,throws:0}};data.groups[1].ranking=[{place:1,name:'Max Muster',pretzels:12},{place:2,name:'Anna Beispiel',pretzels:0}];}return data;};});
await dashboard.getByRole('button',{name:'Finale starten',exact:true}).waitFor();
await dashboard.locator('#brezel-final-controls').getByRole('button',{name:'Finale starten',exact:true}).click();
await dashboard.getByRole('button',{name:'Finale auswerten',exact:true}).waitFor();
const finalFields=dashboard.locator('#brezel-final-controls .brezel-final-input input');
assert.equal(await finalFields.count(),5);
const finalInputs=await finalFields.all();
for(let i=0;i<finalInputs.length;i++){await finalInputs[i].fill(i<2?'300':'76');await finalInputs[i].press('Tab');}
assert.equal(await dashboard.getByRole('button',{name:'Finale auswerten',exact:true}).isDisabled(),true);
for(const input of finalInputs.slice(2)){await input.fill('6');await input.press('Tab');}
await dashboard.getByRole('button',{name:'Finale auswerten',exact:true}).click();
await dashboard.locator('#brezel-final-controls').getByText('🏆 Sieger: Tisch 3',{exact:true}).waitFor();
await page.setViewportSize({width:1280,height:720});
await dashboard.locator('#brezel-projector').getByText('🏆 Sieger: Tisch 3',{exact:true}).waitFor();
assert.equal(await dashboard.locator('#brezel-projector').locator('.brezel-final-champion').count(),1);
assert.match(await dashboard.locator('#brezel-projector .brezel-final-prize').innerText(),/Ella Muster/);
if(process.env.CAPTURE_BREZEL_FINAL_HELP){
 const dir=path.join(root,'assets/help/guide');
 await dashboard.screenshot({path:path.join(dir,'geraetehaus-brezel-finale.jpg'),type:'jpeg',quality:87,animations:'disabled'});
 const file=path.join(dir,'screens.json'),sizes=JSON.parse(fs.readFileSync(file,'utf8'));sizes['geraetehaus-brezel-finale']={width:1280,height:720};fs.writeFileSync(file,JSON.stringify(sizes,null,2)+'\n');
}
await page.setViewportSize({width:1024,height:900});
assert.deepEqual(await groupCards.nth(2).locator('.brezel-house-score').allTextContents(),['4','2']);
await page.evaluate(()=>{DrinksPush.request=qaBeforeFinal;});
await dashboard.getByText('Noch 1 Satz zu spielen',{exact:true}).waitFor({timeout:15000});
await reset.click();
assert.equal(await resetDialog.locator('[autofocus]').evaluate(x=>document.activeElement===x),true);
await resetDialog.getByRole('button',{name:'Abbrechen'}).click();
await resetDialog.waitFor({state:'hidden'});
assert.equal(await page.evaluate(()=>qaBrezelResets),0);
assert.equal(await groupCards.count(),3);
assert.equal(await groupCards.nth(0).locator('.brezel-house-set-progress').innerText(),'Noch 1 Satz zu spielen');
await reset.click();
await resetDialog.getByRole('button',{name:'Ergebnisse löschen'}).click();
await dashboard.getByText('Brezel-Ergebnisse zurückgesetzt.',{exact:true}).waitFor();
assert.equal(await page.evaluate(()=>qaBrezelResets),1);
assert.equal(await page.evaluate(()=>qaOrders.length),2,'Theater bleibt unverändert');
assert.equal(await reset.isDisabled(),true);
await dashboard.locator('#brezel-house-refresh').click();
await dashboard.getByText('Heute noch keine Rangliste übertragen.',{exact:true}).waitFor();
assert.equal(await overview.isVisible(),false);
assert.equal(await lead.isVisible(),false);
await dashboard.getByRole('button',{name:'Zurück zu Veranstaltungen'}).click();
assert.equal(await snow.isVisible(),false);
assert.equal(await groupCards.count(),0);
assert.equal(await dashboard.locator('#brezel-house-leaders .brezel-house-summary-section').count(),0);
await page.locator('#events-theater').click();
await page.locator('#theaterMenuView .theater-launch-main').click();
await page.locator('.theater-board-card').first().waitFor();assert.equal(await page.locator('.theater-board-card').count(),2);
const annaCard=page.locator('.theater-board-card').filter({hasText:'Anna Beispiel'});assert.equal(await annaCard.getAttribute('data-state'),'new');
assert.equal(await annaCard.getAttribute('data-waiting'),'true');
await page.locator('#theater-cash-search').fill('max');assert.equal(await page.locator('.theater-board-card:visible').count(),1);assert.ok((await page.locator('.theater-board-card:visible').innerText()).includes('Max Muster'));
await page.locator('#theater-cash-search').fill('niemand');await page.locator('#theater-cash-empty-search').waitFor({state:'visible'});
await page.locator('#theater-cash-search').fill('');assert.equal(await page.locator('.theater-board-card:visible').count(),2);
await page.evaluate(()=>dispatchEvent(new Event('offline')));assert.match(await page.locator('#theater-cash-connection').innerText(),/Verbindung unterbrochen/);await page.evaluate(()=>TheaterAdmin.load(false));assert.match(await page.locator('#theater-cash-connection').innerText(),/Live verbunden/);
if(process.env.CAPTURE_THEATER_HELP){await page.screenshot({path:path.join(root,'assets/help/guide/geraetehaus-theater.jpg'),type:'jpeg',quality:85});}
assert.equal(await page.getByRole('button',{name:'Bestellung stornieren',exact:true}).count(),0);
await annaCard.click();await page.getByRole('button',{name:'Für Kasse reservieren'}).click();
await page.getByText('Neu eingegangen',{exact:true}).waitFor();
assert.match(await page.locator('.theater-reserved .theater-lines').innerText(),/4 ×\s+Testbier/);
await page.locator('.theater-reserved button').first().evaluate(el=>el.dataset.qaStable='yes');
await page.evaluate(()=>{qaOrders.push({id:'extra-storno',member:'person-a',name:'Anna Beispiel',createdAt:Date.now(),state:'open',lines:[{...qaTheater.items[0],quantity:-1}]});});
await page.evaluate(()=>TheaterAdmin.load(false));
assert.equal(await page.locator('.theater-reserved button').first().getAttribute('data-qa-stable'),'yes');
assert.match(await page.locator('.theater-new-order').innerText(),/Storno \/ Rückgabe/);
// remove synthetic extra correction before the pre-existing financial totals test
await page.evaluate(()=>{qaOrders=qaOrders.filter(o=>o.id!=='extra-storno');});await page.evaluate(()=>TheaterAdmin.load(false));

await page.getByRole('button',{name:'✓ In Kasse übertragen',exact:true}).click();
await page.locator('#theater-cash-detail').waitFor({state:'visible'});
assert.ok((await page.locator('#theater-cash-detail').innerText()).includes('Max Muster'),'oldest remaining open person');await page.locator('#theater-cash-back').click();
assert.equal(await page.locator('.theater-board-card').filter({hasText:'Anna Beispiel'}).getAttribute('data-state'),'new');
await page.locator('.theater-board-card').filter({hasText:'Anna Beispiel'}).click();
assert.match(await page.locator('#theater-cash-detail').innerText(),/2 ×\s+Testbier/);
await page.getByRole('button',{name:'Zurück zu den Kassenkarten'}).click();
await page.locator('#theater-cash-close:visible,.theater-workspace-heading > button:visible').click();await page.locator('#theaterMenuView .theater-launch-card').nth(1).click();await page.locator('#theater-stats').waitFor({state:'visible'});assert.ok((await page.locator('#theater-stats').innerText()).includes('29,00'));
await page.locator('#theater-cash-close:visible,.theater-workspace-heading > button:visible').click();await page.locator('#theaterMenuView .theater-launch-card').nth(0).click();
assert.equal(await page.getByRole('button',{name:'Bestellung stornieren',exact:true}).count(),0);
await page.locator('#theater-cash-close:visible,.theater-workspace-heading > button:visible').click();await page.locator('#theaterMenuView .theater-launch-card').nth(2).click();assert.equal(await page.locator('#theater-price-section').evaluate(el=>el.open),true);if(process.env.THEATER_XLSX){await page.locator('#theater-import').setInputFiles(process.env.THEATER_XLSX);await page.waitForFunction(()=>document.querySelector('#theater-status').textContent.includes('Artikel eingelesen'));assert.equal(await page.locator('.theater-edit-row').count(),37);await page.locator('#theater-save').click();await page.waitForFunction(()=>document.querySelector('#theater-status').textContent.includes('Rubrik geben'));console.log('Original Kassenbestellung.xlsx: 37 Artikel inklusive Größen/Preisen erkannt; fehlende Rubriken vor Speichern abgefangen.');}await page.locator('#theater-import').setInputFiles({name:'test.csv',mimeType:'text/csv',buffer:Buffer.from('Artikel;Preis;Rubrik\nTestbier;3,20;Getränke\nTestessen;5,50;Essen\nTestcola;2,50;Getränke')});

await page.waitForFunction(()=>document.querySelector('#theater-status').textContent.includes('Artikel eingelesen'));
assert.equal(await page.locator('.theater-edit-details:visible').count(),0);
if(process.env.CAPTURE_THEATER_ADMIN_HELP){
 const size=page.viewportSize(),dir=path.join(root,'assets/help/guide');
 await page.setViewportSize({width:1024,height:900});await page.evaluate(()=>window.scrollTo(0,0));await page.mouse.move(0,0);
 await page.screenshot({path:path.join(dir,'geraetehaus-theater-preisliste.jpg'),type:'jpeg',quality:86,animations:'disabled'});
 const file=path.join(dir,'screens.json'),sizes=JSON.parse(fs.readFileSync(file,'utf8'));sizes['geraetehaus-theater-preisliste']={width:1024,height:900};fs.writeFileSync(file,JSON.stringify(sizes,null,2)+'\n');await page.setViewportSize(size);
}
await page.locator('.theater-edit-toggle').filter({hasText:'Testcola'}).click();await page.getByRole('button',{name:'Testcola innerhalb der Rubrik nach oben',exact:true}).click();assert.deepEqual(await page.locator('.theater-edit-row').evaluateAll(rows=>rows.map(r=>r.querySelector('input').value)),['Testcola','Testbier','Testessen']);assert.equal(await page.getByRole('button',{name:'Testcola innerhalb der Rubrik nach oben',exact:true}).isDisabled(),true);assert.equal(await page.locator('.theater-edit-details:visible').count(),1);await page.locator('.theater-edit-toggle').filter({hasText:'Testessen'}).click();assert.equal(await page.getByRole('button',{name:'Testessen innerhalb der Rubrik nach unten',exact:true}).isDisabled(),true);await page.locator('.theater-edit-toggle').filter({hasText:'Testessen'}).click();await page.locator('#theater-preview-open').click();await page.locator('#theater-preview').waitFor({state:'visible'});assert.equal(await page.locator('#theater-preview .theater-product').count(),3);assert.match(await page.locator('#theater-preview-items').innerText(),/3,20/);await page.locator('#theater-preview-close').click();
await page.locator('.theater-edit-row input[type=checkbox]').first().uncheck();await page.locator('#theater-save').click();await page.waitForFunction(()=>document.querySelector('#theater-status').textContent.includes('gespeichert'));assert.equal(await page.evaluate(()=>qaTheater.items.find(p=>p.name==='Testcola').active),false);assert.equal(await page.evaluate(()=>qaOrders.length),3);
await page.locator('#theater-preview-open').click();assert.equal(await page.locator('#theater-preview .theater-product').count(),3);assert.equal(await page.locator('#theater-preview [data-available=false]').count(),1);await page.locator('#theater-preview-close').click();await page.locator('.theater-edit-row input[type=checkbox]').first().check();
await page.locator('#theater-save').click();await page.waitForFunction(()=>document.querySelector('#theater-status').textContent.includes('gespeichert'));assert.deepEqual(await page.evaluate(()=>qaTheater.items.filter(p=>p.category==='Getränke').map(p=>p.name)),['Testcola','Testbier']);assert.equal(await page.evaluate(()=>qaTheater.items.find(p=>p.name==='Testbier').cents),320);const sortedCatalog=await page.evaluate(()=>qaTheater);for(const width of [320,390,768,1024]){await page.setViewportSize({width,height:900});for(const scale of [100,200]){await page.evaluate(scale=>document.documentElement.style.fontSize=scale===100?'':scale+'%',scale);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'tablet overflow '+width+' scale '+scale);}await page.evaluate(()=>document.documentElement.style.fontSize='');}await page.setViewportSize({width:1024,height:900});await page.locator('#theater-cash-close:visible,.theater-workspace-heading > button:visible').click();await page.locator('#theaterMenuView .theater-launch-card').nth(0).click();await page.locator('#theater-cash-close:visible,.theater-workspace-heading > button:visible').click();await page.locator('#theaterMenuView .theater-launch-card').nth(2).click();await page.locator('summary').filter({hasText:'⚙️ Zurücksetzen'}).click();await page.locator('#theater-reset').click();await page.waitForFunction(()=>document.querySelector('#theater-status').textContent.includes('zurückgesetzt'));assert.equal(await page.evaluate(()=>qaOrders.length),0);
await page.goto('http://localhost/deckel.html');await page.locator('#h2oStartup').waitFor({state:'hidden'});await page.waitForFunction(()=>document.getElementById('status').dataset.state==='error');await page.setViewportSize({width:390,height:844});await page.evaluate(()=>{window.phoneEvent={id:'event-a',version:1,title:'Testtheater',open:true,items:[{id:'beer',name:'Testbier',category:'Getränke',cents:300,active:true}]};window.phoneCalls=[];window.failOnce=true;H2OPortal.api=async(p,data)=>{if(p.endsWith('/events'))return {events:[phoneEvent]};phoneCalls.push(data.requestId);window.lastPhoneLines=data.lines;if(failOnce){failOnce=false;throw Error('Verbindung unterbrochen');}return {ok:true,id:data.requestId};};document.getElementById('h2o-onboarding')?.dispatchEvent(new Event('cancel',{cancelable:true}));DeckelMobile.show(true);DeckelMobile.jump('deckel-more');TheaterPhone.connect({origin:'https://example.workers.dev',alias:'synthetic',revision:'r1'});});await page.locator('#theater-phone-open').click();await page.locator('#portal-page-theater').waitFor({state:'visible'});assert.equal(await page.locator('#deckel-nav').isVisible(),false);assert.equal(await page.locator('.deckel-header').isVisible(),false);await page.locator('#theater-phone-quick button').first().click();await page.locator('#theater-phone-cart').click();
await page.locator('#theater-phone-undo').click();assert.equal(await page.locator('#theater-phone-total').textContent(),'Gesamt: 0,00 €');
await page.locator('.theater-product-add').filter({hasText:'Testbier'}).click();await page.locator('.theater-product-add').filter({hasText:'Testbier'}).click();assert.equal(await page.locator('#theater-phone-total').textContent(),'2 Artikel · 6,00 €');await page.locator('#theater-phone-confirm').click();await page.getByRole('button',{name:'Übertragung erneut prüfen'}).waitFor();assert.equal(await page.locator('.theater-product-add').filter({hasText:'Testbier'}).isDisabled(),true);await page.locator('#theater-phone-confirm').click();await page.waitForFunction(()=>document.querySelector('#theater-phone-status').textContent.includes('für die Kasse bereit'));assert.equal(await page.evaluate(()=>phoneCalls[0]===phoneCalls[1]),true);assert.match(await page.locator('#theater-phone-last-summary').innerText(),/Zuletzt gesendet.*6,00/);
assert.equal(await page.locator('#theater-phone-last-lines').isVisible(),false);
await page.locator('#theater-phone-last-summary').click();
assert.match(await page.locator('#theater-phone-last-lines').innerText(),/2 × Testbier/);
await page.locator('#theater-phone-last-summary').click();assert.equal(await page.locator('#theater-phone-undo').isVisible(),false);assert.equal(await page.locator('#theater-phone-total').textContent(),'Gesamt: 0,00 €');assert.equal(await page.locator('#theater-phone-mode').isVisible(),false);
await page.locator('#theater-phone-options summary').click();
await page.locator('#theater-phone-mode').click();assert.equal(await page.locator('#theater-phone-section').getAttribute('data-mode'),'cancellation');assert.match(await page.locator('#theater-phone-confirm').innerText(),/Storno/);await page.locator('.theater-product-add').filter({hasText:'Testbier'}).click();assert.equal(await page.locator('#theater-phone-total').textContent(),'Storno · 1 Artikel · -3,00 €');await page.locator('#theater-phone-confirm').click();await page.waitForFunction(()=>document.querySelector('#theater-phone-status').textContent.includes('für die Kasse bereit'));assert.equal(await page.evaluate(()=>lastPhoneLines[0].quantity),-1);await page.locator('.theater-product-add').filter({hasText:'Testbier'}).click();for(const width of [320,390,768]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'phone overflow '+width);}await page.setViewportSize({width:390,height:844});await page.evaluate(()=>{for(const el of document.querySelectorAll('*'))if(el.scrollTop)el.scrollTop=0;window.scrollTo({top:0,behavior:'instant'});});let accepted=false;page.removeAllListeners('dialog');page.on('dialog',d=>{assert.ok(d.message().includes('wirklich schließen'));return accepted?d.accept():d.dismiss();});await page.locator('#theater-phone-close').click();assert.equal(await page.locator('#portal-page-theater').isVisible(),true);accepted=true;await page.locator('#theater-phone-close').click();assert.equal(await page.locator('#portal-page-more').isVisible(),true);assert.equal(await page.locator('#deckel-nav').isVisible(),true);await page.locator('#theater-phone-open').click();assert.equal(await page.locator('#theater-phone-total').textContent(),'1 Artikel · 3,00 €');await page.evaluate(catalog=>{phoneEvent=catalog;},sortedCatalog);await page.locator('#theater-phone-close').click();await page.locator('#theater-phone-open').click();await page.waitForFunction(()=>document.querySelectorAll('.theater-product').length===3);assert.deepEqual(await page.locator('.theater-product-add strong').allTextContents(),['Testcola','Testbier','Testessen']);
await page.locator('#theater-phone-catalog-notice').waitFor({state:'visible'});
assert.equal(await page.locator('#theater-phone-confirm').isDisabled(),true);
assert.match(await page.locator('#theater-phone-catalog-message').innerText(),/Veranstaltung geändert/);
await page.locator('#theater-phone-catalog-ack').click();
const categoryNav=page.locator('#theater-phone-categories');
const categoryButtons=categoryNav.locator('button');
assert.equal(await categoryButtons.first().getAttribute('aria-current'),'location');
const categoryMarker=button=>button.evaluate(el=>{
 const base=getComputedStyle(el),line=getComputedStyle(el,'::after');
 return {shadow:base.boxShadow,decoration:base.textDecorationLine,width:line.width,bottom:line.bottom,color:line.backgroundColor,shown:line.content==='""'};
});
assert.deepEqual(await categoryMarker(categoryButtons.first()),{shadow:'none',decoration:'none',width:'28px',bottom:'-8px',color:'rgb(32, 61, 91)',shown:true});
assert.equal((await categoryMarker(categoryButtons.last())).shown,false);

await categoryButtons.last().click();
assert.equal((await categoryMarker(categoryButtons.last())).shown,true);
assert.equal((await categoryMarker(categoryButtons.first())).shown,false);
await page.waitForFunction(()=>document.querySelector('#theater-phone-categories [aria-current=location]')?.textContent==='Essen');
await page.locator('#deckel-main').evaluate(el=>el.scrollTo({top:0,behavior:'instant'}));
await page.waitForFunction(()=>document.querySelector('#theater-phone-categories button')?.getAttribute('aria-current')==='location');
await page.setViewportSize({width:390,height:600});
await page.locator('#deckel-main').evaluate(el=>el.scrollTo({top:el.scrollHeight,behavior:'instant'}));
await page.waitForFunction(()=>document.querySelector('#theater-phone-categories [aria-current=location]')?.textContent==='Essen');
await page.setViewportSize({width:390,height:844});
await page.locator('.theater-product-add').filter({hasText:'Testbier'}).click();
await page.locator('#theater-phone-cart').click();
assert.equal(await page.locator('#theater-phone-cart').getAttribute('aria-expanded'),'true');
assert.equal(await page.locator('.theater-selection-row').count(),1);
await page.locator('.theater-selection-plus').click();
assert.equal(await page.locator('#theater-phone-total').textContent(),'2 Artikel · 6,40 €');
await page.locator('.theater-selection-minus').click();
await page.locator('#theater-phone-cart').click();
assert.equal(await page.locator('#theater-phone-selection').isVisible(),false);
for(const width of [320,390,768]){
 await page.setViewportSize({width,height:844});
 const [amount,send]=await page.locator('.theater-order-summary>button').evaluateAll(nodes=>nodes.map(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,height:r.height};}));
 assert.ok(amount.right<send.x&&amount.y===send.y&&send.right<=width,'footer uses one row');
 assert.ok(amount.height>=44&&send.height>=44,'tappable footer controls');
 const height=await page.locator('#theater-phone-footer').evaluate(el=>el.getBoundingClientRect().height);
 assert.ok(height<90,'ordinary footer leaves room for the catalogue');
}
for(const width of [320,390,768]){await page.setViewportSize({width,height:900});await page.evaluate(()=>document.documentElement.style.fontSize='200%');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'phone doubled-text overflow '+width);}await page.evaluate(()=>document.documentElement.style.fontSize='');await page.setViewportSize({width:390,height:844});
// Synthetic catalogue: a bottle before its matching glass, with an unrelated drink between them.
await page.evaluate(()=>{
 phoneEvent={...phoneEvent,title:'Theaternachmittag',version:phoneEvent.version+1,items:[
  {id:'water-bottle',name:'Mineralwasser · Flasche · 0,5 l',category:'Getränke',cents:250,active:true},
  {id:'coffee',name:'Kaffee · Tasse',category:'Getränke',cents:200,active:true},
  {id:'water-glass',name:'Mineralwasser · Glas · 0,2 l',category:'Getränke',cents:150,active:true},
  {id:'cake',name:'Kuchen',category:'Essen',cents:300,active:true},
  {id:'white-set',name:'Gedeck Weisswein mit Sprudel im großen Set für zwei Personen · Flasche · 0,7 l',category:'Getränke Alkohol',cents:1550,active:true},
  {id:'red-set',name:'Gedeck Rotwein · Flasche · 0,7 l',category:'Getränke Alkohol',cents:1750,active:true}
 ]};
 document.getElementById('theater-phone-refresh').onclick();
});
await page.waitForFunction(()=>document.getElementById('theater-phone-title').textContent==='Theaternachmittag');
if(await page.locator('#theater-phone-catalog-notice').isVisible())await page.locator('#theater-phone-catalog-ack').click();
const drinks=page.locator('#theater-phone-items .theater-product-group').filter({has:page.getByRole('heading',{name:'Getränke',exact:true})}),quick=page.locator('#theater-phone-quick');
assert.deepEqual(await drinks.locator('.theater-product-grid > *').evaluateAll(nodes=>nodes.map(el=>el.dataset.item||el.textContent)),['Glas & Tasse','coffee','water-glass','Flaschen','water-bottle']);
assert.deepEqual(await drinks.locator('.theater-serving-tag').evaluateAll(nodes=>nodes.map(el=>el.dataset.vessel)),['tasse','glas','flasche']);
assert.equal(await drinks.locator('[data-vessel=glas] svg[aria-hidden=true]').count(),1);
assert.equal(await drinks.locator('[data-vessel=flasche] svg').count(),0);
assert.deepEqual(await drinks.locator('.theater-serving-volume').allTextContents(),['0,2 l','0,5 l']);
assert.equal(await quick.locator('[data-vessel=glas] svg').count(),1);
assert.equal(await quick.locator('[data-vessel=tasse] svg').count(),1);
assert.equal(await quick.locator('[data-vessel=flasche] svg').count(),0);
assert.deepEqual(await quick.locator('.theater-quick-pair .theater-serving-tag').evaluateAll(nodes=>nodes.map(el=>el.dataset.vessel)),['glas','flasche']);
for(const width of [320,390,768]){
 await page.setViewportSize({width,height:844});
 for(const scale of [100,200]){
  await page.evaluate(scale=>{document.documentElement.style.fontSize=scale===100?'':scale+'%';},scale);
  const items=await drinks.locator('.theater-product-grid > *').evaluateAll(nodes=>nodes.map(el=>{const box=el.getBoundingClientRect();return {x:box.x,y:box.y,bottom:box.bottom,right:box.right};}));
  assert.ok(items[0].bottom<=items[1].y&&items[0].bottom<=items[2].y&&items[3].y>=Math.max(items[1].bottom,items[2].bottom)&&items[3].bottom<=items[4].y,'serving group headings separate cards');
  assert.ok(items.every(item=>item.right<=width));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 }
}
await page.evaluate(()=>document.documentElement.style.fontSize='');
await page.setViewportSize({width:390,height:844});
await quick.getByRole('button',{name:/Mineralwasser · Glas/}).click();
await drinks.getByRole('button',{name:/Mineralwasser · Flasche.*hinzufügen/}).click();
assert.equal(await page.locator('#theater-phone-total').textContent(),'2 Artikel · 4,00 €');
if(process.env.CAPTURE_THEATER_HELP||process.env.CAPTURE_THEATER_GROUP_HELP){
 await page.evaluate(()=>{document.getElementById('theater-phone-status').textContent='';document.querySelector('#theater-phone-items .theater-product-group').scrollIntoView({block:'start'});});
 await page.mouse.move(0,0);
 await page.screenshot({path:path.join(root,'assets/help/guide/h2o-theater.jpg'),type:'jpeg',quality:86,animations:'disabled'});
}

await page.locator('#theater-phone-confirm').click();
await page.waitForFunction(()=>document.querySelector('#theater-phone-status').textContent.includes('für die Kasse bereit'));
assert.deepEqual(await page.evaluate(()=>lastPhoneLines.map(x=>[x.id,x.quantity]).sort()),[['water-bottle',1],['water-glass',1]]);
await page.locator('#theater-phone-search').fill('Flasche');
assert.deepEqual(await drinks.locator('.theater-serving-heading').allTextContents(),['Flaschen'],'filter removes empty serving groups');
assert.equal(await page.locator('#theater-phone-items .theater-product').count(),3);
await page.locator('#theater-phone-search').fill('');
const sets=page.locator('#theater-phone-items .theater-product-group').filter({has:page.getByRole('heading',{name:'Getränke Alkohol',exact:true})});
assert.equal(await sets.locator('.theater-product').count(),2);
const levels=await sets.locator('.theater-product-add').evaluateAll(cards=>cards.map(el=>{
 const title=el.querySelector('strong').getBoundingClientRect();
 const tag=el.querySelector('.theater-product-serving'),badge=tag.getBoundingClientRect(),price=el.querySelector('.theater-product-price').getBoundingClientRect();
 return {titleHeight:title.height,badgeY:badge.y,priceY:price.y,ink:getComputedStyle(tag).color,fill:getComputedStyle(tag).backgroundColor};
}));
assert.ok(Math.abs(levels[0].titleHeight-levels[1].titleHeight)>8,'fixture uses different name wrapping');
assert.ok(Math.abs(levels[0].badgeY-levels[1].badgeY)<1&&Math.abs(levels[0].priceY-levels[1].priceY)<1,'serving and price align despite name wrapping');
assert.equal(levels[0].ink,'rgb(255, 255, 255)');
const alpha=Number(levels[0].fill.split(',').at(-1)?.replace(')',''));
assert.ok(alpha>0&&alpha<.15,'the bottle fill stays subtle');
if(process.env.CAPTURE_THEATER_TEXT_PREVIEW)await sets.screenshot({path:process.env.CAPTURE_THEATER_TEXT_PREVIEW,animations:'disabled',style:'.theater-phone-footer,#theater-phone-categories{visibility:hidden!important}'});

const bottle=page.locator('.theater-product[data-item="water-bottle"]'),glass=page.locator('.theater-product[data-item="water-glass"]');
await bottle.locator('.theater-product-add').click();await glass.locator('.theater-product-add').click();
const glassX=(await glass.boundingBox()).x;
await page.evaluate(()=>{phoneEvent={...phoneEvent,version:phoneEvent.version+1,items:phoneEvent.items.map(p=>p.id==='water-bottle'?{...p,active:false}:p)};document.getElementById('theater-phone-refresh').onclick();});
await page.locator('#theater-phone-catalog-notice').waitFor({state:'visible'});
assert.equal(await bottle.locator('button').first().isDisabled(),true);
assert.equal((await glass.boundingBox()).x,glassX,'other article retains its position');
assert.match(await page.locator('#theater-phone-catalog-message').innerText(),/Mineralwasser.*Flasche/);
assert.equal(await page.locator('#theater-phone-confirm').isDisabled(),true);
await page.locator('#theater-phone-catalog-ack').click();
assert.equal(await page.locator('#theater-phone-confirm').isDisabled(),false);
await page.evaluate(()=>{phoneEvent={...phoneEvent,version:phoneEvent.version+1,items:[...phoneEvent.items,...Array.from({length:12},(_,i)=>({id:'extra'+i,name:'Testartikel '+i,category:'Essen',cents:100,active:true}))]};document.getElementById('theater-phone-refresh').onclick();});
await page.locator('.theater-product[data-item="extra11"]').waitFor();
for(let i=0;i<12;i++)await page.locator('.theater-product[data-item="extra'+i+'"] .theater-product-add').click();
await page.setViewportSize({width:320,height:568});
if(await page.locator('#theater-phone-cart').getAttribute('aria-expanded')==='false')await page.locator('#theater-phone-cart').click();
const sendBounds=await page.locator('#theater-phone-confirm').boundingBox();
assert.ok(sendBounds.y>=0&&sendBounds.y+sendBounds.height<=568,'send remains visible even with a long cart');
assert.deepEqual(errors,[]);console.log('Theater: iPad cards/reservation/statistics/import, phone +/-/retry, responsive layout and no runtime errors passed.');}catch(e){if(process.env.CAPTURE_THEATER_HELP&&reviewPage){fs.mkdirSync(path.join(root,'qa/theater-review'),{recursive:true});await reviewPage.screenshot({path:path.join(root,'qa/theater-review/failure.png'),fullPage:true}).catch(()=>{});}throw e;}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
