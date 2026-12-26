// Real mobile UI; synthetic responses only. Never access a production account.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
(async()=>{
 const browser=await (process.env.H2O_TEST_BROWSER==='webkit'?require('playwright').webkit:chromium).launch({headless:true});
 try{
  for(const width of (process.env.H2O_TEST_BROWSER? [390]:[320,360,390,412,768,1024,1366])){
   const page=await browser.newPage({viewport:{width,height:844},serviceWorkers:'block'}),errors=[];page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.stack||e.message));page.on('dialog',async d=>{errors.push(d.message());await d.dismiss();});
   await page.addInitScript(()=>{window.testPdfBlobs=new Map();const create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL);URL.createObjectURL=blob=>{const url=create(blob);testPdfBlobs.set(url,blob);return url;};URL.revokeObjectURL=url=>{testPdfBlobs.delete(url);revoke(url);};});
   await page.addInitScript(()=>localStorage.setItem('h2o_portal_layout_v1',JSON.stringify({main:['portal-section','portal-evidence','account','portal-points'],more:['more-water','more-hydrants','more-help']})));
   let yearMode='wait',yearCalls=0,releaseYear,enteredYear,pdfLibraryRequests=0,pdfLibraryFail=width===390;const firstYear=new Promise(resolve=>enteredYear=resolve);
   await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.protocol==='blob:'&&url.origin==='https://ffw-wasser.github.io')return route.continue();
    if(url.origin==='https://ffw-wasser.github.io'&&url.pathname.endsWith('/vendor/pdf-lib.min.js')){
     pdfLibraryRequests++;
     if(pdfLibraryFail)return route.abort('failed');
    }
    if(url.origin==='https://ffw-wasser.github.io'){const file=path.resolve(root,url.pathname.replace(/^\/home\//,''));if(file.startsWith(root+path.sep)&&fs.existsSync(file))return route.fulfill({path:file});}
    if(url.hostname==='test.example.workers.dev'){
     if(url.pathname==='/portal/evidence')return route.fulfill({json:{evidence:{version:1,medical:{g262:'',g263:''},breathing:null,driver:null},syncedAt:Date.now()}});
     if(url.pathname==='/portal/year'){yearCalls++;if(yearMode==='wait'){enteredYear();await new Promise(resolve=>releaseYear=resolve);}if(yearMode==='offline')return route.abort('failed');const {year}=req.postDataJSON();return route.fulfill({json:{year,configured:true,stale:false,fetchedAt:Date.now(),yearLegendColors:{or:'#AA00BB',abc:'#123456',fitness:null},events:[{id:'long-name',kind:'probe',yearGroups:['or','seg'],yearGroupColors:[{label:'Ortschaftsrat',color:'#AA00BB'},{label:'SEG',color:'#1769AD'}],googleColor:'#FF00FF',title:'Sonderprobe Atemschutz und Maschinistenausbildung für die gesamte Mannschaft mit ausführlichem Themennamen',start:Date.parse(year+'-01-02T18:30:00Z'),end:Date.parse(year+'-01-02T20:00:00Z'),location:'Gerätehaus Wasser',clothing:'Einsatzkleidung',note:'Google Zusatzinfo mit langem Text. '.repeat(12)+'Anhang Ende'},{id:'day-second',kind:'other',yearGroups:['wasser'],title:'Ausschusssitzung',start:Date.parse(year+'-01-11T17:00:00Z'),end:Date.parse(year+'-01-11T18:00:00Z')},{id:'day-third',kind:'other',yearGroups:['or'],title:'Rat Sitzung',start:Date.parse(year+'-01-11T18:00:00Z'),end:Date.parse(year+'-01-11T19:00:00Z')},{id:'day-fourth',kind:'other',yearGroups:['seg'],title:'Testbesprechung',start:Date.parse(year+'-01-11T19:00:00Z'),end:Date.parse(year+'-01-11T20:00:00Z')},{id:'birthday',kind:'birthday',title:'Dein Geburtstag',allDay:true,start:Date.parse(year+'-06-18T00:00:00+02:00'),end:Date.parse(year+'-06-19T00:00:00+02:00')},{id:'range-info',kind:'info',allDay:true,title:'INFO: Brandcontainer',note:'Einzeltermine folgen.',start:Date.parse(year+'-09-13T00:00:00+02:00'),end:Date.parse(year+'-09-24T00:00:00+02:00')},{id:'cross-info',kind:'info',allDay:true,title:'INFO: Material',start:Date.parse(year+'-09-22T00:00:00+02:00'),end:Date.parse(year+'-10-04T00:00:00+02:00')},{id:'test-probe',kind:'probe',title:'Testübung',start:Date.parse(year+'-09-19T12:00:00Z'),end:Date.parse(year+'-09-19T14:00:00Z')}]}});}
     return route.fulfill({json:{events:[],configured:true,leader:false,fetchedAt:Date.now(),stale:false}});
    }return route.abort();
   });
   await page.goto('https://ffw-wasser.github.io/home/deckel.html');await page.locator('#h2oStartup').waitFor({state:'hidden'});
   await page.evaluate(async()=>{history.replaceState(null,'','#a='+'1'.repeat(32));await H2OPortal.render({actions:{central:true,origin:'https://test.example.workers.dev',capability:'synthetic-session',revision:'revision-test'}});document.getElementById('h2o-onboarding')?.dispatchEvent(new Event('cancel',{cancelable:true}));DeckelMobile.show(true);DeckelMobile.jump('deckel-more');});
   const tile=page.locator('[data-portal-tile="more-year-plan"]');assert.equal(await tile.isVisible(),true);assert.equal(await tile.locator('strong').textContent(),'Jahresplan');
   assert.deepEqual(await page.locator('#more-group-operations-tiles [data-portal-tile]').evaluateAll(ns=>ns.map(n=>n.dataset.portalTile)),['more-water','more-hydrants'],'existing custom order is preserved within the group');
   const pdfDialog=page.locator('#year-plan-pdf-dialog');
   const back=page.locator('#more-year-plan > .portal-more-back'),filters=page.locator('#more-year-plan > .year-plan-controls');
   await tile.click();await firstYear;
   assert.equal(await page.locator('#year-plan-year').isVisible(),true,'year selection is visible before the PDF');assert.equal(await page.locator('#year-plan-print').isEnabled(),false);assert.equal(yearCalls,1);
   for(const scale of [100,200]){await page.evaluate(s=>document.documentElement.style.fontSize=s+'%',scale);assert.equal(await page.locator('#portal-page-more-year-plan').evaluate(n=>n.scrollWidth>n.clientWidth+1),false,'year controls fit at enlarged text');assert.equal(await page.locator('#year-plan-months').isVisible(),false,'no empty calendar while loading');}
   await page.evaluate(()=>document.documentElement.style.fontSize='100%');
   yearMode='success';releaseYear();await page.locator('#year-plan-print:enabled').waitFor();
   assert.equal(await back.evaluate(button=>button.getBoundingClientRect().top>=document.querySelector('#deckel-main').getBoundingClientRect().top),true,'return is in view after the annual plan loads');
   const colored=page.locator('.year-plan-event[data-year-groups="or,seg"]');
   const busyDay=page.locator('#year-plan-month-0 .year-plan-day').nth(10);assert.equal(await busyDay.locator('.year-plan-event summary').count(),3);assert.equal(await busyDay.locator('.year-plan-date').count(),1);assert.deepEqual(await busyDay.locator('.year-plan-event summary').allTextContents(),['18:00 Uhr · Ausschusssitzung','19:00 Uhr · Rat Sitzung','20:00 Uhr · Testbesprechung']);
   assert.equal(await page.locator('#year-plan-birthdays').count(),0);assert.doesNotMatch(await page.locator('#more-year-plan').textContent(),/Geburtstag/);
   const range=page.locator('.year-plan-info-bar[data-title="Brandcontainer"]');
   assert.equal(await range.count(),1);assert.equal(await range.getAttribute('data-first'),'13');assert.equal(await range.getAttribute('data-last'),'23');
   const month=page.locator('#year-plan-month-8'),positions=await month.evaluate(n=>{const bar=n.querySelector('[data-title="Brandcontainer"]').getBoundingClientRect(),rows=n.querySelectorAll('.year-plan-day'),first=rows[12].getBoundingClientRect(),last=rows[22].getBoundingClientRect(),probe=rows[18].querySelector('.year-plan-event').getBoundingClientRect();return {barTop:bar.top,barBottom:bar.bottom,firstTop:first.top,lastBottom:last.bottom,barLeft:bar.left,probeRight:probe.right};});
   assert.ok(Math.abs(positions.barTop-positions.firstTop)<=3&&Math.abs(positions.barBottom-positions.lastBottom)<=3&&positions.probeRight<=positions.barLeft+1,JSON.stringify(positions));
   assert.equal(await page.locator('.year-plan-info-bar[data-title="Material"]').count(),2,'range continues across month boundary');
   assert.equal(await page.locator('.year-plan-event',{hasText:'Brandcontainer'}).count(),0,'one bar instead of repeated appointments');
   const note=month.locator('.year-plan-info-label').filter({hasText:'Einzeltermine folgen.'});assert.equal(await note.count(),1);await note.locator('summary').click();assert.equal(await note.getByText('Einzeltermine folgen.',{exact:true}).isVisible(),true);await note.locator('summary').click();
   if(width===390&&process.env.QA_OUTPUT){fs.mkdirSync(process.env.QA_OUTPUT,{recursive:true});await month.screenshot({path:path.join(process.env.QA_OUTPUT,'jahresplan-info-balken.png')});}
   await page.evaluate(()=>document.querySelector('#deckel-main').scrollTo(0,0));
   assert.equal(await page.locator('#year-plan-filter').selectOption('probe').then(()=>page.locator('.year-plan-info-bar').count()),0);
   await page.locator('#year-plan-filter').selectOption('info');assert.equal(await page.locator('.year-plan-event[data-year-groups="or,seg"]').count(),0);assert.equal(await page.locator('.year-plan-legend-chip').filter({hasText:/^OR$/}).locator('i').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(170, 0, 187)','configured OR color remains in legend even without any OR event');assert.equal(await page.locator('.year-plan-legend-chip').filter({hasText:/^ABC$/}).locator('i').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(18, 52, 86)');
   await page.locator('#year-plan-filter').selectOption('all');await range.waitFor({state:'attached'});
   assert.match(await page.locator('.year-plan-event',{hasText:'Testübung'}).evaluate(n=>getComputedStyle(n,'::before').backgroundImage),/rgb\(167, 41, 32\)/,'standard RAL 3000 approximation');
   assert.equal(await colored.count(),1);assert.match(await colored.evaluate(n=>getComputedStyle(n,'::before').backgroundImage),/rgb\(170, 0, 187\).*rgb\(23, 105, 173\)/);
   assert.equal(await colored.locator('.year-plan-event-groups').textContent(),'OR · SEG');
   assert.equal(await page.locator('.year-plan-legend-chip').filter({hasText:/^Fitness$/}).count(),0,'hidden group absent in calendar legend');
   const orLegend=page.locator('.year-plan-legend-chip').filter({hasText:/^OR$/});assert.equal(await orLegend.count(),1);assert.equal(await orLegend.locator('i').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(170, 0, 187)');assert.doesNotMatch(await page.locator('.year-plan-legend').textContent(),/Ortschaftsrat/);
   assert.equal(await page.locator('.year-plan-observance',{hasText:'Rosenmontag'}).count(),1);
   assert.equal(await page.locator('.year-plan-observance',{hasText:'Aschermittwoch'}).count(),1);
   const holidaySunday=page.locator('.year-plan-day.is-sunday.is-holiday').first();if(await holidaySunday.count())assert.equal(await holidaySunday.evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(255, 204, 153)');

   assert.equal(await filters.evaluate(node=>getComputedStyle(node).position),'static');
   await page.locator('#year-plan-month').selectOption('11');
   await page.waitForFunction(()=>document.querySelector('#more-year-plan > .year-plan-controls').getBoundingClientRect().bottom<document.querySelector('#deckel-main').getBoundingClientRect().top);
   await page.waitForFunction(()=>{const heading=document.querySelector('#year-plan-month-11 h2').getBoundingClientRect(),viewport=document.querySelector('#deckel-main').getBoundingClientRect();return heading.top>=viewport.top-1&&heading.bottom<=viewport.bottom+1;});
   await page.evaluate(()=>document.querySelector('#deckel-main').scrollTo(0,0));
   await back.click();await tile.click();
   assert.equal(pdfLibraryRequests,0,'opening the portal and annual calendar does not fetch the PDF library');
   await page.locator('#year-plan-print').click();
   if(pdfLibraryFail){
    await pdfDialog.getByText('PDF konnte nicht erstellt werden. Bitte erneut versuchen.',{exact:true}).waitFor();
    assert.equal(pdfLibraryRequests,1);
    pdfLibraryFail=false;
    await pdfDialog.getByRole('button',{name:'PDF erneut erstellen',exact:true}).click();
   }
   await pdfDialog.locator('canvas').waitFor();
   assert.equal(pdfLibraryRequests,width===390?2:1);
   assert.equal(await pdfDialog.isVisible(),true);assert.equal(await pdfDialog.evaluate(n=>n.scrollWidth>n.clientWidth),false);
   const pdfText=await page.evaluate(async()=>{const lib=await import('./js/vendor/pdfjs/pdf-5.4.624.min.mjs'),bytes=new Uint8Array(await testPdfBlobs.get(document.querySelector('#year-plan-pdf-dialog a').href).arrayBuffer()),doc=await lib.getDocument({data:bytes,isEvalSupported:false,useWasm:false}).promise,text=[];for(let i=1;i<=doc.numPages;i++)text.push((await(await doc.getPage(i)).getTextContent()).items.map(n=>n.str).join(' '));await doc.destroy();return text;});
   const openLink=pdfDialog.getByRole('link',{name:'PDF öffnen ↗',exact:true}),saveLink=pdfDialog.getByRole('link',{name:'Speichern',exact:true});
   const fileURL=await openLink.getAttribute('href');assert.match(fileURL,/^blob:https:\/\/ffw-wasser\.github\.io\//);
   assert.equal(await openLink.getAttribute('target'),'_blank');assert.match(await openLink.getAttribute('rel'),/noopener/);
   assert.equal(await saveLink.getAttribute('href'),fileURL,'open and save use the same generated PDF');
   const expectedPdf=Buffer.from(await page.evaluate(async url=>Array.from(new Uint8Array(await testPdfBlobs.get(url).arrayBuffer())),fileURL));
   const PDFLib=require('../js/vendor/pdf-lib.min.js'),actualPdf=await PDFLib.PDFDocument.load(expectedPdf);for(const pdfPage of actualPdf.getPages()){const raw=pdfPage.node.Contents().asArray().map(ref=>Buffer.from(PDFLib.decodePDFRawStream(actualPdf.context.lookup(ref)).decode()).toString('latin1')).join(' ');assert.ok(raw.includes([18,52,86].map(n=>n/255).join(' ')+' rg'),'configured ABC without matching event appears in the actual downloaded PDF');}
   const downloadReady=page.waitForEvent('download');await saveLink.click();const download=await downloadReady;
   assert.match(download.suggestedFilename(),/^Jahresprobenplan-\d{4}\.pdf$/);
   assert.equal(await download.failure(),null);assert.deepEqual(fs.readFileSync(await download.path()),expectedPdf,'browser download contains the actual generated personal PDF');
   assert.equal(pdfText.length,2);assert.doesNotMatch(pdfText.join(' '),/Fitness/,'hidden group absent in PDF legend');for(const title of ['Ausschusssitzung','Rat Sitzung','Testbesprechung'])assert.ok(pdfText[0].includes(title),title);assert.doesNotMatch(pdfText[0],/Termine - im Kalender/);assert.match(pdfText[0],/Januar/);assert.match(pdfText.join(' '),/Dezember/);assert.match(pdfText.join(' '),/Sonderprobe\s+Atemschutz/);assert.match(pdfText.join(' '),/Heilige Drei Könige/);assert.doesNotMatch(pdfText.join(' '),/Geburtstag/,'personal PDF excludes own and other birthdays and their legend');assert.match(pdfText.join(' '),/Brandcontainer/);assert.match(pdfText.join(' '),/INFO-Zeitraum/);assert.match(pdfText.join(' '),/Testübung/);
   await page.getByRole('button',{name:'Nächste PDF-Seite',exact:true}).click();await page.getByText('Seite 2 / 2',{exact:true}).waitFor();
   if(width===390&&process.env.QA_OUTPUT){fs.mkdirSync(process.env.QA_OUTPUT,{recursive:true});await page.screenshot({path:path.join(process.env.QA_OUTPUT,'jahresplan-pdf-handy.png')});}
   const firstUrl=await pdfDialog.locator('a').first().getAttribute('href');await pdfDialog.getByRole('button',{name:'Schließen',exact:true}).click();
   assert.equal(await page.locator('#more-year-plan').isVisible(),true,'close returns to the selected year');assert.equal(await page.evaluate(url=>testPdfBlobs.has(url),firstUrl),false,'closing releases personal PDF');
   // Escape returns to the selected year as well.
   await page.evaluate(()=>DeckelMobile.jump('deckel-more'));await tile.click();await page.locator('#year-plan-print').click();await pdfDialog.locator('canvas').waitFor();await page.keyboard.press('Escape');await page.locator('#more-year-plan').waitFor();await page.evaluate(()=>DeckelMobile.jump('deckel-more'));
   assert.equal(pdfLibraryRequests,width===390?2:1,'subsequent PDF previews reuse the loaded library');
   // Leaving during a delayed response must not reopen a personal PDF.
   yearMode='wait';const before=yearCalls;await tile.click();await page.waitForTimeout(50);assert.equal(yearCalls,before+1);await page.evaluate(()=>DeckelMobile.jump('deckel-more'));yearMode='success';releaseYear();await page.waitForTimeout(50);assert.equal(await pdfDialog.isVisible(),false);
   await page.evaluate(()=>DeckelMobile.jump('deckel-more'));await tile.click();await page.locator('#year-plan-print').click();await pdfDialog.locator('canvas').waitFor();const pdfUrl=await pdfDialog.locator('a').first().getAttribute('href');
   await page.evaluate(()=>H2OPortal.clear());assert.equal(await page.locator('.year-plan-event').count(),0,'logout clears personal annual data');assert.equal(await pdfDialog.isVisible(),false);assert.equal(await pdfDialog.locator('a').first().getAttribute('href'),null);assert.equal(await page.evaluate(url=>testPdfBlobs.has(url),pdfUrl),false,'logout revokes PDF bytes');
   assert.deepEqual(errors,[]);await page.close();
  }
  console.log('PASS selectable personal year and manual annual PDF ('+(process.env.H2O_TEST_BROWSER||'chromium seven widths')+'): browser PDF links and actual download under real CSP, content, paging, return routes and logout');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
