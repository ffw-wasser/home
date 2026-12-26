// Real admin DOM and Worker, synthetic members, no Microsoft or production writes.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),{fixture}=require('./helpers/portal-fixture.cjs');
const root=path.resolve(__dirname,'..');
(async()=>{
 const f=await fixture(),members=f.people.map((p,i)=>({id:p.memberId,firstName:'Testperson',lastName:String(i+1),roles:i===0?['GF']:[],breathingQualified:i<2,committeeMember:i===2,ageDepartment:i===4}));
 f.env.ADMIN_TOKEN='b'.repeat(64);
 // Treat the upcoming appointment as a new import, so automatic membership needs no approval.
 f.sql.prepare('DELETE FROM portal_rules').run();const row=f.sql.prepare('SELECT * FROM portal_calendar').get(),cal=await f.L.open(f.env,row.payload,'portal-calendar');cal.events[0].title='Sonderprobe Atemschutz';f.sql.prepare('UPDATE portal_calendar SET payload=?').run(await f.L.seal(f.env,cal,'portal-calendar'));
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),errors=[];page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());
   if(u.hostname.endsWith('workers.dev')){const response=await f.c.worker.fetch(new Request(req.url(),{method:req.method(),headers:req.headers(),...(req.method()==='POST'?{body:req.postData()}: {})}),f.env);return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});}
   if(u.origin==='https://ffw-wasser.github.io'){const file=path.resolve(root,u.pathname.replace(/^\/home\//,''));if(file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});}return route.abort();
  });
  await page.goto('https://ffw-wasser.github.io/home/index.html');await page.evaluate(()=>{AppStartup.update({ready:true});AppStartup.update=()=>{};});await page.locator('#appStartup').waitFor({state:'hidden'});
  await page.evaluate(({members,token})=>{
   window.requireAdmin=()=>true;oneDriveAdministrationReady=()=>true;oneDriveStateConfirmed=true;adminUnlocked=true;resetAdminTimeout();
   window.oneDriveReadState=async()=>({members});DrinksCentral.connection=async()=>({origin:'https://test.account.workers.dev',source:'test-source',token});DrinksStore.sourceKey=()=> 'test-source';
   const send=DrinksPush.request;
   let failRoster=true;
   let listFailures=2;
   window.qaCalendarListAttempts=0;
   DrinksPush.request=(connection,path,data)=>{
    if(path.endsWith('/admin/portal/roster')&&failRoster){failRoster=false;throw new TypeError('Load failed');}
    if(path.endsWith('/admin/portal/list')&&!document.getElementById('settingsCalendarView').hidden){
     window.qaCalendarListAttempts++;
     if(listFailures>0){listFailures--;throw new TypeError('Load failed');}
    }
    return send(connection,path,data);
   };
   showView('settingsCalendarView');
  },{members,token:f.env.ADMIN_TOKEN});
  const reviewStatus=page.locator('#portal-admin-review-status'),retry=page.locator('#portal-admin-review-load');
  await reviewStatus.filter({hasText:'Kalender konnte nicht geöffnet werden'}).waitFor();
  assert.equal(await page.locator('#portal-admin-review-empty').isHidden(),true);
  assert.equal(await page.locator('#portal-calendar-admin-status').textContent(),'');
  await retry.click();
  await reviewStatus.filter({hasText:'Termine konnten nicht aktualisiert werden'}).waitFor();
  assert.equal(await page.evaluate(()=>window.qaCalendarListAttempts),2,'transient calendar read is retried once');
  assert.equal(await page.locator('#portal-admin-review-empty').isHidden(),true);
  assert.equal(await page.locator('#portal-admin-review-filter-count').textContent(),'');
  assert.doesNotMatch(await reviewStatus.textContent(),/Load failed/);
  await retry.click();
  await page.locator('#portal-admin-review-events .portal-event').first().waitFor({state:'attached'});
  assert.doesNotMatch(await reviewStatus.textContent(),/unterbrochen/);
  await page.locator('.portal-keyword-card').first().waitFor({state:'attached'}).catch(async e=>{console.error(await page.locator('#settingsCalendarView').textContent(),errors);throw e;});
  await page.getByRole('button',{name:'Gruppen',exact:true}).click();await page.locator('.portal-group-reference > summary').click();assert.match(await page.locator('#calendar-help-groups').innerText(),/Atemschutz/);assert.doesNotMatch(await page.locator('#calendar-help-groups').innerText(),/Schlagwörter/);for(const width of [320,390,768,1024]){await page.setViewportSize({width,height:900});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'keyword help overflow '+width);}await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'Termine',exact:true}).click();
  await page.getByRole('button',{name:'Verbindung',exact:true}).click();
  const access=page.locator('#calendar-google-group-access');await access.locator('summary').click();
  await access.getByLabel('Bezeichnung für dein Google-Skript').fill('Beispiel · Kalenderauswahl');
  await access.getByRole('button',{name:'Google-Gruppenverbindung erstellen',exact:true}).click();
  const key=access.getByLabel('Verbindungsschlüssel für H2O_GROUPS_TOKEN');await key.waitFor();assert.match(await key.inputValue(),/^[A-Za-z0-9_-]{43}$/);assert.equal(await key.getAttribute('type'),'password');
  await page.getByRole('button',{name:'Termine',exact:true}).click();assert.equal(await key.inputValue(),'','Leaving connection erases displayed token');
  await page.getByRole('button',{name:'Verbindung',exact:true}).click();
  if(process.env.CAPTURE_GOOGLE_GROUP_ACCESS_HELP){const out=path.join(root,'assets/help/guide'),sizes=JSON.parse(fs.readFileSync(path.join(out,'screens.json'),'utf8'));await page.setViewportSize({width:768,height:1200});await access.screenshot({path:path.join(out,'geraetehaus-google-gruppen.jpg'),type:'jpeg',quality:80,animations:'disabled'});const box=await access.boundingBox();sizes['geraetehaus-google-gruppen']={width:Math.round(box.width),height:Math.round(box.height)};fs.writeFileSync(path.join(out,'screens.json'),JSON.stringify(sizes,null,2)+'\n');await page.setViewportSize({width:390,height:844});}
  page.once('dialog',d=>d.accept());await access.getByRole('button',{name:'Beispiel · Kalenderauswahl · Verbindung trennen',exact:true}).click();await access.getByText('Verbindung getrennt. Vorhandene Gruppen bleiben erhalten.',{exact:true}).waitFor();assert.equal((await f.call('google-group-access',{},null,true)).value.connections.length,0);
  await page.getByRole('button',{name:'Termine',exact:true}).click();
  const card=page.locator('#portal-admin-review-events .portal-event').first();
  assert.equal(await card.locator('h4').textContent(),'Sonderprobe Atemschutz');
  await card.locator('.portal-event-people summary').click();assert.equal(await card.locator('.portal-name-list li').count(),4);
  await card.getByRole('button',{name:'Bearbeiten',exact:true}).click();
  assert.equal(await card.locator('.portal-recipient-list input:checked').count(),4);assert.match(await card.textContent(),/Gruppen/);
  await card.locator('.portal-recipient-exceptions > summary').click();
  await card.getByLabel('Kleidung für diesen Termin',{exact:true}).selectOption('Uniform');await card.getByLabel('Ort für diesen Termin',{exact:true}).selectOption('custom');await card.getByLabel('Ort als Freitext',{exact:true}).fill('Übungshof');
  const recipients=card.locator('.portal-recipient-list input');await recipients.nth(2).uncheck();
  await Promise.all([page.waitForResponse(r=>r.url().endsWith('/admin/portal/classify')),card.getByRole('button',{name:'Speichern',exact:true}).click()]);
  await card.locator('.portal-event-feedback').filter({hasText:'Änderungen gespeichert.'}).waitFor();
  assert.equal((await f.call('list',{},null,true)).value.events[0].recipientMode,'manual');const edited=(await f.call('list',{},null,true)).value.events[0];assert.equal(edited.clothing,'Uniform');assert.equal(edited.location,'Übungshof');
  await page.getByRole('button',{name:'Gruppen',exact:true}).click();const groups=page.locator('#portal-calendar-groups');
  const groupCard=name=>groups.locator('.portal-keyword-card').filter({has:page.getByRole('heading',{name,exact:true})});
  const committee=groupCard('Ausschuss');await committee.locator('summary').click();
  assert.match(await committee.textContent(),/Zugeordnete Personen \(1\)/);assert.equal(await committee.locator('.portal-name-list li').count(),1);assert.match(await committee.locator('.portal-name-list').textContent(),/Testperson/);
  const agt=groupCard('Atemschutz');assert.equal(await agt.getAttribute('open'),null);await agt.locator('summary').click();assert.equal(await agt.locator('.portal-name-list li').count(),2);assert.equal(await agt.locator('.portal-name-list').isVisible(),true,'Automatic group names visible without editing');await agt.locator('summary').click();assert.equal(await agt.locator('.portal-name-list').isVisible(),false);await agt.locator('summary').click();assert.equal(await agt.locator('.portal-name-list').isVisible(),true);
  await committee.getByRole('button',{name:'Gruppe bearbeiten'}).click();assert.equal(await committee.getByLabel('Personen zuordnen über').inputValue(),'committee');
  await committee.getByLabel('Gruppenname',{exact:true}).fill('Ausschuss Entwurf');
  page.once('dialog',d=>d.dismiss());await page.getByRole('button',{name:'Termine',exact:true}).click();assert.equal(await groups.isVisible(),true);assert.equal(await committee.count(),0);
  const draft=groupCard('Ausschuss Entwurf');assert.equal(await draft.getByLabel('Gruppenname',{exact:true}).inputValue(),'Ausschuss Entwurf');
  page.once('dialog',d=>d.accept());await draft.getByRole('button',{name:'Abbrechen',exact:true}).click();assert.equal(await committee.count(),1);
  await groups.getByRole('button',{name:'Neue Gruppe',exact:true}).click();const custom=groupCard('Neue Gruppe');
  assert.equal(await custom.locator('textarea').count(),0,'Group creation needs no keywords');await custom.locator('.portal-recipient-list input').nth(1).check();await custom.getByLabel('Gruppenname',{exact:true}).fill('Maschinisten');
  const maschinisten=groupCard('Maschinisten');
  const abbreviation=maschinisten.getByLabel('Kürzel im Jahresplan (optional)',{exact:true});await abbreviation.fill('Masch.');
  const annualVisibility=maschinisten.getByLabel('Im Jahresplan anzeigen',{exact:true});assert.equal(await annualVisibility.inputValue(),'show');await annualVisibility.selectOption('hide');
  const groupColor=maschinisten.getByLabel('Farbe im Jahresplan',{exact:true});assert.equal(await groupColor.inputValue(),'#a72920');await groupColor.fill('#6a3d8e');
  assert.equal(await maschinisten.locator('.portal-group-color-preview').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(106, 61, 142)');
  await Promise.all([page.waitForResponse(r=>r.url().endsWith('/admin/portal/groups')&&!!r.request().postDataJSON()?.groups),maschinisten.getByRole('button',{name:'Gruppe speichern',exact:true}).click()]);
  await maschinisten.getByRole('button',{name:'Gruppe bearbeiten'}).waitFor();
  assert.equal((await f.call('groups',{},null,true)).value.groups.at(-1).name,'Maschinisten');assert.equal((await f.call('groups',{},null,true)).value.groups.at(-1).yearColor,'#6A3D8E');assert.equal((await f.call('groups',{},null,true)).value.groups.at(-1).yearAbbreviation,'Masch.');assert.equal((await f.call('groups',{},null,true)).value.groups.at(-1).yearPlanVisible,false);assert.match(await page.locator('#calendar-help-groups').textContent(),/Maschinisten/,'help follows saved groups');assert.equal((await f.call('list',{},null,true)).value.events[0].recipientMode,'manual');
  for(const width of [320,390,412,768,1024]){
   await page.setViewportSize({width,height:900});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Group page fits '+width);
   await page.getByRole('button',{name:'Termine',exact:true}).click();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Events fit '+width);
   await card.getByRole('button',{name:'Bearbeiten',exact:true}).click();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Editor fits '+width);
   await card.getByRole('button',{name:'Abbrechen',exact:true}).click();await page.getByRole('button',{name:'Verbindung',exact:true}).click();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Connection fits '+width);
   await page.getByRole('button',{name:'Gruppen',exact:true}).click();
  }
  await page.setViewportSize({width:390,height:844});await agt.screenshot({path:path.join(require('node:os').tmpdir(),'calendar-group-new-mobile.png')});
  await page.getByRole('button',{name:'Termine',exact:true}).click();await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:path.join(require('node:os').tmpdir(),'calendar-new-mobile.png'),fullPage:true});
  await card.getByRole('button',{name:'Bearbeiten',exact:true}).click();
  await card.getByRole('checkbox',{name:'Atemschutz',exact:true}).check();await card.getByRole('checkbox',{name:'Alterskameraden',exact:true}).check();
  await card.locator('.portal-recipient-exceptions > summary').click();await card.locator('.portal-recipient-list input[value="member-1"]').uncheck();
  await Promise.all([page.waitForResponse(r=>r.url().endsWith('/admin/portal/classify')),card.getByRole('button',{name:'Speichern',exact:true}).click()]);await card.getByRole('button',{name:'Bearbeiten',exact:true}).waitFor();
  const groupEvent=(await f.call('list',{},null,true)).value.events[0];assert.equal(groupEvent.recipientMode,'groups');assert.equal(groupEvent.recipientIds.includes('member-1'),false);assert.equal(groupEvent.recipientIds.includes('member-5'),true);
  assert.equal(await card.getByRole('button',{name:'Automatische Gruppenauswahl erneut übernehmen'}).count(),0,'Direct groups replace automatic mode button');
  await page.setViewportSize({width:1024,height:900});await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:path.join(require('node:os').tmpdir(),'calendar-new-tablet.png'),fullPage:true});
  await card.getByRole('button',{name:'Bearbeiten',exact:true}).click();await card.getByRole('checkbox',{name:'Für die Terminanzeige freigeben',exact:true}).check();await Promise.all([page.waitForResponse(r=>r.url().endsWith('/admin/portal/classify')),card.getByRole('button',{name:'Speichern',exact:true}).click()]);await card.locator('.portal-event-feedback').filter({hasText:'Änderungen gespeichert.'}).waitFor();
  if(process.env.CAPTURE_INVITATIONS_ADMIN_HELP){const out=path.join(root,'assets/help/guide'),sizes=JSON.parse(fs.readFileSync(path.join(out,'screens.json'),'utf8'));await page.setViewportSize({width:768,height:1500});await card.screenshot({path:path.join(out,'geraetehaus-kalender-rueckmeldung.jpg'),type:'jpeg',quality:80,animations:'disabled'});const box=await card.boundingBox();sizes['geraetehaus-kalender-rueckmeldung']={width:Math.round(box.width),height:Math.round(box.height)};fs.writeFileSync(path.join(out,'screens.json'),JSON.stringify(sizes,null,2)+'\n');}
  await page.getByRole('button',{name:'Termine',exact:true}).click();await card.getByRole('button',{name:'Rückmeldelink in Google ergänzen',exact:true}).waitFor();assert.match(await card.getByRole('link',{name:'Rückmeldelink öffnen',exact:true}).getAttribute('href'),/termin.html\?event=/);assert.equal(await card.getByRole('button',{name:'Rückmeldung anfordern',exact:true}).count(),0);assert.equal(await page.locator('#calendar-invitations-connection').count(),0);
  for(const width of [320,390,768]){await page.setViewportSize({width,height:900});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'subscription response links fit '+width);}
  if(process.env.CAPTURE_INVITATIONS_ADMIN_HELP){await page.setViewportSize({width:768,height:1500});const out=path.join(root,'assets/help/guide'),sizes=JSON.parse(fs.readFileSync(path.join(out,'screens.json'),'utf8'));await card.screenshot({path:path.join(out,'geraetehaus-kalender-rueckmeldung.jpg'),type:'jpeg',quality:80,animations:'disabled'});const box=await card.boundingBox();sizes['geraetehaus-kalender-rueckmeldung']={width:Math.round(box.width),height:Math.round(box.height)};fs.writeFileSync(path.join(out,'screens.json'),JSON.stringify(sizes,null,2)+'\n');}
  await card.getByRole('button',{name:'Bearbeiten',exact:true}).click();await card.locator('.portal-event-more > summary').click();await card.getByRole('button',{name:'Google-Angaben übernehmen',exact:true}).click();await card.locator('.portal-google-source').filter({hasText:'Angaben aus Google Kalender'}).waitFor();assert.equal((await f.call('list',{},null,true)).value.events[0].googleManaged,true);await page.getByRole('button',{name:'Gruppen',exact:true}).click();const observers=page.locator('#portal-global-observers');await observers.locator('summary').click();
  await observers.locator('input[value="member-4"]').check();
  await Promise.all([page.waitForResponse(r=>r.url().endsWith('/admin/portal/groups')&&r.request().postDataJSON().observerIds),observers.getByRole('button',{name:'Beobachter speichern'}).click()]);
  await page.waitForResponse(r=>r.url().endsWith('/admin/portal/groups')&&!r.request().postDataJSON().groups);
  assert.deepEqual((await f.call('groups',{},null,true)).value.observerIds,['member-4']);
  await observers.locator('summary').click();
  for(const width of [320,390,768]){await page.setViewportSize({width,height:1100});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'global observers overflow '+width);}
  if(process.env.CAPTURE_OBSERVER_HELP){const out=path.join(root,'assets/help/guide'),sizes=JSON.parse(fs.readFileSync(path.join(out,'screens.json'),'utf8'));await observers.screenshot({path:path.join(out,'geraetehaus-beobachter.jpg'),type:'jpeg',quality:80,animations:'disabled'});const box=await observers.boundingBox();sizes['geraetehaus-beobachter']={width:Math.round(box.width),height:Math.round(box.height)};fs.writeFileSync(path.join(out,'screens.json'),JSON.stringify(sizes,null,2)+'\n');}
   await page.getByRole('button',{name:'Termine',exact:true}).click();
  await card.getByRole('button',{name:'Bearbeiten',exact:true}).click();
  await card.getByRole('button',{name:'Teilnehmer einzeln auswählen',exact:true}).click();
  await card.locator('.portal-recipient-list input').nth(1).check();
  await card.locator('.portal-recipient-list input').nth(2).check();
  await card.getByLabel('Organisator').selectOption('member-1');
  const staffing=card.locator('.portal-staffing-editor');
  await card.locator('.portal-staffing-options > summary').click();
  await staffing.getByLabel('Mindestteilnahme (Personen)',{exact:true}).fill('2');
  await staffing.getByLabel('Maschinist',{exact:true}).fill('1');
  for(const width of [320,390,768])for(const scale of [100,200]){
   await page.setViewportSize({width,height:900});
   await page.evaluate(scale=>document.documentElement.style.fontSize=scale+'%',scale);
   assert.equal(await staffing.evaluate(n=>n.scrollWidth<=n.clientWidth+1),true,'staffing editor width '+width+' at '+scale+'%');
  }
  await page.evaluate(()=>document.documentElement.style.fontSize='100%');
  const saveIndividual=page.waitForResponse(r=>r.url().endsWith('/admin/portal/classify'));
  await card.getByRole('button',{name:'Speichern',exact:true}).click();
  assert.equal((await saveIndividual).status(),200);
  await card.locator('.portal-event-feedback').filter({hasText:'Änderungen gespeichert.'}).waitFor();
  const individual=(await f.call('list',{},null,true)).value.events[0];
  assert.equal(individual.recipientMode,'individual');
  assert.deepEqual(individual.recipientIds,['member-2','member-3']);
  assert.equal(individual.organizerId,'member-1');
  assert.deepEqual(individual.staffingRequirements,{minimum:2,roles:{Maschinist:1}});
  if(process.env.CAPTURE_STAFFING_ADMIN_HELP){
   await page.setViewportSize({width:768,height:1100});
   await card.getByRole('button',{name:'Bearbeiten',exact:true}).click();
   const out=path.join(root,'assets/help/guide'),sizes=JSON.parse(fs.readFileSync(path.join(out,'screens.json'),'utf8'));
   await staffing.screenshot({path:path.join(out,'geraetehaus-terminbesetzung.jpg'),type:'jpeg',quality:80,animations:'disabled'});
   const box=await staffing.boundingBox();sizes['geraetehaus-terminbesetzung']={width:Math.round(box.width),height:Math.round(box.height)};
   fs.writeFileSync(path.join(out,'screens.json'),JSON.stringify(sizes,null,2)+'\n');
  }
  await page.evaluate(()=>PortalAdmin.lock());assert.equal(await groups.locator('.portal-name-list li').count(),0,'Lock removes private names');
  assert.deepEqual(errors,[]);console.log('Calendar browser OK: visible automatic names, effective audience, group/term editing, draft guards, resolver, tabs, privacy, 320/390/412/768/1024.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
