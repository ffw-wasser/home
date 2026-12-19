// All content is local; no production account or external service is accessed.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  for(const width of [320,390,768]){
   const page=await browser.newPage({viewport:{width,height:844},hasTouch:width===390,serviceWorkers:'block'});
   await page.route('**/*',route=>{const u=new URL(route.request().url()),file=path.resolve(root,u.pathname.replace(/^\/home\//,''));if(u.origin==='https://ffw-wasser.github.io'&&file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});return route.abort();});
   await page.goto('https://ffw-wasser.github.io/home/deckel.html');await page.locator('#h2oStartup').waitFor({state:'hidden'});
   await page.waitForFunction(()=>globalThis.DeckelMobile);
   await page.evaluate(()=>{document.getElementById('h2o-onboarding')?.dispatchEvent(new Event('cancel',{cancelable:true}));DeckelMobile.show(true);DeckelMobile.jump('deckel-more');document.querySelector('[data-portal-tile="more-breathing"]').hidden=false;});
   const version=page.locator('#deckel-more .portal-more-toolbar #deckel-version');assert.equal(await version.textContent(),'Version '+JSON.parse(fs.readFileSync(path.join(root,'app-release.json'),'utf8')).version);assert.equal(await version.isVisible(),true);
   assert.equal(await page.locator('#portal-layout-open,#portal-layout-dialog').count(),0);
   for(const scale of [100,200]){await page.evaluate(scale=>document.documentElement.style.fontSize=scale+'%',scale);assert.equal(await page.locator('.portal-more-toolbar').evaluate(n=>n.scrollWidth>n.clientWidth+1),false,'toolbar fits '+width+'/'+scale);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);}
   await page.evaluate(()=>document.documentElement.style.fontSize='');
   const more=page.locator('#portal-more-grid');
   const groups=more.locator('.portal-more-group');
   assert.deepEqual(await more.locator(':scope > [data-portal-tile]').evaluateAll(ns=>ns.map(n=>n.dataset.portalTile)),['portal-evidence','more-year-plan','more-breathing','more-contacts','theater-phone-section']);
   const groupIds=['knowledge','operations','leisure'];
   const groupTiles=[['more-training','more-regulations'],['more-hydrants','more-water'],['more-bundesliga','more-brezel']];
   for(const [i,id] of groupIds.entries())assert.deepEqual(await page.locator('#more-group-'+id+'-tiles [data-portal-tile]').evaluateAll(ns=>ns.map(n=>n.dataset.portalTile)),groupTiles[i]);
   assert.deepEqual(await more.locator('#portal-more-links [data-portal-tile]').evaluateAll(ns=>ns.map(n=>n.dataset.portalTile)),['more-help','more-security']);
   assert.equal(await groups.locator('[data-portal-tile]:visible').count(),0,'categories start collapsed');
   assert.deepEqual(await page.locator('#deckel-nav [data-portal-tile]').evaluateAll(ns=>ns.map(n=>n.dataset.portalTile)),['portal-section','account']);
   assert.equal(await page.locator('[data-portal-tile="portal-points"]').count(),0);
   for(const retired of ['portal-points','portal-challenge'])assert.equal(await page.evaluate(id=>DeckelMobile.jump(id),retired),false);
   assert.equal(await page.evaluate(()=>DeckelMobile.jump('more-training')),false,'training requires verified access');
   await page.evaluate(()=>{H2OPortal.hasAccess=()=>true;H2OPortal.canCheckIn=()=>true;});
   await page.evaluate(()=>DeckelMobile.jump('deckel-more'));
   const accessible=await page.locator('#deckel-nav button:not([hidden])').evaluateAll(buttons=>buttons.map(b=>({name:b.getAttribute('aria-label'),title:b.title,hiddenLabel:getComputedStyle(b.querySelector('strong')).display})));assert.ok(accessible.every(b=>b.name&&b.title&&b.hiddenLabel!=='none'),'bottom navigation shows short labels with accessible names and tooltips');
   const buttons=await page.locator('#deckel-nav button:visible').evaluateAll(items=>items.map(button=>{
    const {width,height}=button.getBoundingClientRect();
    return {label:button.querySelector('strong').textContent,width,height};
   }));
   assert.deepEqual(buttons.map(button=>button.label),['Termine','Deckel','Mehr']);
   assert.ok(buttons.every(button=>button.width>=70&&button.height>=52&&Math.abs(button.width-buttons[0].width)<1),'three evenly sized daily shortcuts');
   const compactLabels=await page.locator('#deckel-nav button:not([hidden])>strong').evaluateAll(ns=>ns.map(n=>({text:n.textContent,height:n.getBoundingClientRect().height,line:parseFloat(getComputedStyle(n).lineHeight),scroll:n.scrollWidth,width:n.clientWidth})));assert.ok(compactLabels.every(n=>n.height<=2*n.line+1&&n.scroll<=n.width+1),'default labels remain readable: '+JSON.stringify(compactLabels));
   assert.equal(await page.locator('#theater-phone-open').isVisible(),true,'theater stays directly reachable');
   assert.equal(await page.locator('[data-portal-tile="more-year-plan"]').isVisible(),true,'year stays directly reachable');
   assert.equal(await page.locator('[data-portal-tile="portal-evidence"]').isVisible(),true,'status stays directly reachable');
   for(const summary of await groups.locator('summary:visible').all())await summary.click();
   for(const scale of [100,200]){
    await page.evaluate(scale=>document.documentElement.style.fontSize=scale+'%',scale);
    assert.ok(await groups.locator('summary:visible').evaluateAll(nodes=>nodes.every(n=>n.scrollWidth<=n.clientWidth+1)),'category headings fit large text');
   }
   await page.evaluate(()=>document.documentElement.style.fontSize='');
   const headings=await page.locator('#portal-more-grid button.portal-more-tile:not(#portal-more-links button):visible').evaluateAll(tiles=>tiles.map(tile=>{const i=tile.querySelector('.portal-more-icon,.portal-nav-symbol'),h=tile.querySelector('strong'),d=tile.querySelector('.portal-tile-description'),a=i.getBoundingClientRect(),b=h.getBoundingClientRect(),c=d.getBoundingClientRect();return {id:tile.dataset.portalTile,iconRight:a.right,titleLeft:b.left,iconTop:a.top,iconBottom:a.bottom,titleTop:b.top,titleBottom:b.bottom,contentBottom:Math.max(a.bottom,b.bottom),descriptionTop:c.top,descriptionLeft:c.left,iconLeft:a.left,background:getComputedStyle(i).backgroundColor};}));
   for(const h of headings){assert.ok(h.titleLeft>=h.iconRight+6&&Math.abs((h.titleTop+h.titleBottom)/2-(h.iconTop+h.iconBottom)/2)<=1,'icon is centered beside the complete heading: '+JSON.stringify(h));assert.ok(h.descriptionTop>=h.contentBottom+4&&Math.abs(h.descriptionLeft-h.iconLeft)<1,'description starts below the heading at the left edge: '+JSON.stringify(h));assert.equal(h.background,'rgba(0, 0, 0, 0)','no separate icon badge');}
   assert.equal(await page.locator('[data-portal-tile] .portal-icon-art').count(),15,'each tile has a shared illustrated symbol');assert.equal(await page.locator('[data-portal-pinned=more] .portal-icon-art').count(),1);
   // Hold and drag the tile into the rail without opening a separate editor.
   const hydrants=page.locator('[data-portal-tile="more-hydrants"]');
   await hydrants.scrollIntoViewIfNeeded();
   const from=await hydrants.boundingBox(),nav=await page.locator('#deckel-nav').boundingBox();
   const sx=Math.round(from.x+from.width/2),sy=Math.round(from.y+from.height/2),tx=Math.round(nav.x+nav.width*.42),ty=Math.round(nav.y+nav.height/2);
   if(width===390){
    const cdp=await page.context().newCDPSession(page);
    const touch=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y,id:1}]});
    await touch('touchStart',sx,sy);
    await page.locator('.portal-tile-dragging').waitFor();
    for(let i=1;i<=8;i++)await touch('touchMove',Math.round(sx+(tx-sx)*i/8),Math.round(sy+(ty-sy)*i/8));
    await touch('touchEnd',tx,ty);await cdp.detach();
   }else{
    await page.mouse.move(sx,sy);await page.mouse.down();await page.locator('.portal-tile-dragging').waitFor();
    await page.mouse.move(tx,ty,{steps:8});await page.mouse.up();
   }
   assert.equal(await page.locator('#portal-page-more').isVisible(),true,'drag release must not navigate');
   await hydrants.dispatchEvent('contextmenu');
   assert.equal(await page.locator('#deckel-nav [data-portal-tile="more-hydrants"]').count(),1);
   assert.equal(await page.locator('.portal-tile-dragging,dialog[open],#portal-layout-open').count(),0);
   const dragLayout=await page.evaluate(()=>JSON.parse(localStorage.getItem('h2o_portal_layout_v1')));
   assert.ok(dragLayout.main.includes('more-hydrants'));
   assert.ok(!dragLayout.more.includes('more-hydrants'));
   await page.evaluate(()=>DeckelMobile.jump('deckel-more'));
   const verify=async(group,size,artSize)=>{
    const metrics=await page.locator(group+' [data-portal-tile]:not(#portal-more-links button):visible').evaluateAll(tiles=>tiles.map(tile=>{const icon=tile.querySelector('.portal-nav-symbol,.portal-more-icon'),art=icon?.querySelector('svg,img,.portal-icon-art'),r=icon?.getBoundingClientRect(),a=art?.getBoundingClientRect();return {id:tile.dataset.portalTile,w:r?.width,h:r?.height,top:r.top-tile.getBoundingClientRect().top,font:getComputedStyle(icon).fontSize,art:a?{w:a.width,h:a.height}:null,center:Math.abs(r.left+r.width/2-(a?a.left+a.width/2:r.left+r.width/2)),overflow:tile.scrollWidth>tile.clientWidth+1};}));
    if(metrics.length)for(const m of metrics)assert.ok(Math.abs(m.top-metrics[0].top)<1,'icons share a top alignment: '+JSON.stringify(metrics));
    for(const m of metrics){assert.equal(m.w,size,JSON.stringify(m));assert.equal(m.h,size,JSON.stringify(m));assert.equal(m.overflow,false,JSON.stringify(m));if(m.art){assert.equal(m.art.w,artSize,JSON.stringify(m));assert.equal(m.art.h,artSize,JSON.stringify(m));assert.ok(m.center<1,JSON.stringify(m));}}
   };
   await verify('#deckel-nav',26,24);await verify('#portal-more-grid',32,30);
   if(width===390&&process.env.PORTAL_ICON_SCREENSHOT)await page.screenshot({path:process.env.PORTAL_ICON_SCREENSHOT});
   // The flat active tile stays within the redesigned band without covering scrollable content.
   for(const target of ['portal-section','portal-evidence','account','more-training','deckel-more']){
    await page.evaluate(id=>DeckelMobile.jump(id),target);
    const geometry=await page.evaluate(()=>{const nav=document.getElementById('deckel-nav'),active=nav.querySelector('[aria-current=page]'),main=document.getElementById('deckel-main'),n=nav.getBoundingClientRect(),a=active.getBoundingClientRect(),m=main.getBoundingClientRect();return {rail:n.top,railBottom:n.bottom,active:a.top,activeBottom:a.bottom,activeColor:getComputedStyle(active).backgroundColor,content:m.bottom,left:a.left,right:a.right,width:innerWidth,overflow:getComputedStyle(nav).overflowY};});
    assert.ok(geometry.active>=geometry.rail&&geometry.active>=geometry.content-1&&geometry.activeBottom<=geometry.railBottom,'active tile stays inside the band without covering content: '+JSON.stringify(geometry));
    assert.equal(geometry.overflow,'visible','navigation remains visible');
    assert.equal(geometry.activeColor,'rgb(255, 255, 255)','active tile has a light background');
    const defaultLabels=await page.locator('#deckel-nav button:not([hidden])>strong').evaluateAll(ns=>ns.map(n=>({text:n.textContent,height:n.getBoundingClientRect().height,line:parseFloat(getComputedStyle(n).lineHeight)})));assert.ok(defaultLabels.every(n=>n.height<=2*n.line+1),'navigation labels can wrap: '+JSON.stringify(defaultLabels));
    const tops=await page.locator('#deckel-nav button:not([hidden])').evaluateAll(ns=>ns.map(n=>n.offsetTop));assert.ok(Math.max(...tops)-Math.min(...tops)<1,'all navigation tiles share one row');
    assert.ok(geometry.left>=0&&geometry.right<=geometry.width,'active tile stays inside the screen');
   }
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   const savedLayout=dragLayout;
   await page.reload();await page.locator('#h2oStartup').waitFor({state:'hidden'});
   await page.evaluate(()=>{document.getElementById('h2o-onboarding')?.dispatchEvent(new Event('cancel',{cancelable:true}));DeckelMobile.show(true);DeckelMobile.jump('deckel-more');});
   assert.deepEqual(await page.locator('#deckel-nav [data-portal-tile]').evaluateAll(ns=>ns.map(n=>n.dataset.portalTile)),savedLayout.main);
   assert.equal(await page.locator('#more-group-leisure-tiles [data-portal-tile]').first().getAttribute('data-portal-tile'),'more-bundesliga');
   assert.equal(await more.locator(':scope > [data-portal-tile]').first().getAttribute('data-portal-tile'),'portal-evidence');
   assert.equal(await page.locator('#deckel-nav [data-portal-tile="more-hydrants"]').getAttribute('aria-label'),'Hydrantenplan Wasser öffnen');
   await verify('#deckel-nav',26,24);await verify('#portal-more-grid',32,30);
   if(width===390){
    const ops=page.locator('#more-group-operations > summary'),leisure=page.locator('#more-group-leisure > summary');
    const moveByMouse=async(from,to)=>{
     await to.scrollIntoViewIfNeeded();
     const src=await from.boundingBox(),dst=await to.boundingBox();
     await page.mouse.move(src.x+src.width/2,src.y+src.height/2);await page.mouse.down();await page.locator('.portal-tile-dragging').waitFor();
     await page.mouse.move(dst.x+dst.width/2,dst.y+dst.height/2,{steps:8});await page.mouse.up();
    };
    await moveByMouse(hydrants,leisure);
    assert.equal(await page.locator('#deckel-nav [data-portal-tile="more-hydrants"]').count(),1,'drop outside the assigned category is rejected');
    await moveByMouse(hydrants,ops);
    assert.equal(await page.locator('#more-group-operations-tiles [data-portal-tile="more-hydrants"]').count(),1,'drop on assigned category unpins');
   }
   await page.evaluate(()=>{H2OPortal.isFitnessTrainer=()=>true;H2OPortal.audiencePending=()=>true;DeckelMobile.sync();});
   assert.equal(await page.locator('#more-group-knowledge').isVisible(),false);
   assert.equal(await page.locator('#more-group-operations').isVisible(),false);
   assert.equal(await page.locator('#theater-phone-open').isVisible(),false);
   await page.locator('#more-group-leisure summary').click();
   assert.equal(await page.locator('[data-portal-tile="more-bundesliga"]').isVisible(),true);
   assert.equal(await page.locator('[data-portal-tile="more-brezel"]').isVisible(),false);
   await page.close();
  }
  console.log('Portal icon sizing passed at 320/390/768px, with category placement, touch drag and no arrangement button.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

