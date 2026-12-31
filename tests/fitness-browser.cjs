// Real UI and encrypted Worker fixture; all external traffic is blocked.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),{fixture}=require('./helpers/portal-fixture.cjs');
const root=path.resolve(__dirname,'..');
(async()=>{
 const f=await fixture(),people=f.people.map((p,i)=>({id:p.memberId,firstName:'Beispiel',lastName:String(i+1),roles:[],fitnessTrainer:i===1,breathingQualified:false}));f.env.ADMIN_TOKEN='b'.repeat(64);
 await f.call('roster',{members:people.map(p=>({id:p.id,name:p.lastName+', '+p.firstName,leader:false,fitnessTrainer:p.fitnessTrainer}))},null,true);
 const groups=(await f.call('groups',{},null,true)).value;groups.groups.find(g=>g.id==='fitness').memberIds=people.slice(1).map(p=>p.id);await f.call('groups',{groups:groups.groups,expectedVersion:groups.version},null,true);
 const row=f.sql.prepare('SELECT * FROM portal_calendar').get(),cal=await f.L.open(f.env,row.payload,'portal-calendar');cal.events[0].title='Fitness';f.sql.prepare('UPDATE portal_calendar SET payload=?').run(await f.L.seal(f.env,cal,'portal-calendar'));
 const current=(await f.call('list',{},null,true)).value;assert.equal((await f.call('classify',{eventId:current.events[0].id,kind:'probe',approved:true,attendanceType:'Fitness',sessionType:'Fitness',recipientMode:'groups',groupIds:['fitness'],includeIds:[],excludeIds:[],expectedVersion:current.rulesVersion,expectedGroupsVersion:current.groupsVersion},null,true)).status,200);
 const time=t=>new Date(t).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');f.raw('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:test-event\r\nDTSTART:'+time(f.start)+'\r\nDTEND:'+time(f.start+3600000)+'\r\nSUMMARY:Fitness\r\nEND:VEVENT\r\nEND:VCALENDAR');
 for(const [i,status] of [[2,'yes'],[3,'excused'],[4,'maybe']])await f.call('reply',{eventId:current.events[0].id,status,requestId:'fitness-browser-'+i,expectedVersion:0},f.people[i]);
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:768,height:1150},serviceWorkers:'block'}),errors=[];page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());if(u.hostname.endsWith('workers.dev')){const response=await f.c.worker.fetch(new Request(req.url(),{method:req.method(),headers:req.headers(),...(req.method()==='POST'?{body:req.postData()}: {})}),f.env);return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});}if(u.origin==='https://ffw-wasser.github.io'){const file=path.resolve(root,u.pathname.replace(/^\/home\//,''));if(file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});}return route.abort();});
  await page.goto('https://ffw-wasser.github.io/home/index.html');await page.evaluate(()=>{AppStartup.update({ready:true});AppStartup.update=()=>{};});await page.locator('#appStartup').waitFor({state:'hidden'});
  await page.evaluate(({people,token})=>{members=people;window.requireAdmin=()=>true;oneDriveAdministrationReady=()=>true;oneDriveStateConfirmed=true;adminUnlocked=true;resetAdminTimeout();window.oneDriveReadState=async()=>({members});DrinksCentral.connection=async()=>({origin:'https://test.account.workers.dev',source:'test-source',token});DrinksStore.sourceKey=()=> 'test-source';showView('settingsCalendarView');},{people,token:f.env.ADMIN_TOKEN});
  await page.locator('.portal-keyword-card').first().waitFor({state:'attached'});
  await page.waitForFunction(()=>document.getElementById('portal-admin-review-load')?.disabled===false);
  for(const type of ['Allgemeine Probe','Sonderprobe','Unterricht','Einsatz','Fitness']){
   await page.evaluate(type=>{sessionType=type;chosenRole='Anwesend';renderMembers();},type);
   assert.equal(await page.locator('#members [data-quick-member="'+people[1].id+'"]').count(),0,'trainer excluded from '+type);
   assert.ok(await page.locator('#members [data-quick-status="Anwesend"]').count()>0,'ordinary members remain in '+type);
  }
  const tileLayout=()=>page.locator('#members .member-direct-card').evaluateAll(cards=>cards.map(card=>{const r=card.getBoundingClientRect();return {id:card.querySelector('[data-quick-member]').dataset.quickMember,x:r.x,y:r.y+scrollY,width:r.width,height:r.height};}));
  for(const width of [390,768,1180]){
   await page.setViewportSize({width,height:1000});
   await page.evaluate(()=>{entries=[];currentSessionId='';currentOperationId='';pendingMemberStatuses.clear();chosenMemberIds.clear();showView('attendanceView');chooseSessionType('Unterricht');continueToAttendance();renderMembers();});
   await page.evaluate(()=>document.fonts.ready);const before=await tileLayout(),id=before[0].id;
   await page.locator('#members [data-quick-member="'+id+'"][data-quick-status="Anwesend"]').click();
   assert.equal(await page.locator('#members [data-quick-member="'+id+'"][data-quick-status="Anwesend"]').isVisible(),true,'marking alone keeps the tile visible');
   await page.locator('#saveButton').click();await page.waitForFunction(()=>todayEntries().length===1);
   assert.equal(await page.locator('#members [data-quick-member="'+id+'"]').count(),0,'saved member leaves no slot');
   const after=await tileLayout();assert.deepEqual(after.map(t=>t.id),before.slice(1).map(t=>t.id));
   assert.ok(Math.abs(after[0].x-before[0].x)<1&&Math.abs(after[0].y-before[0].y)<1,'next tile moves into the first slot at '+width);
   const preview=path.join(root,'qa/portal-review');fs.mkdirSync(preview,{recursive:true});await page.screenshot({path:path.join(preview,'attendance-selection-'+width+'.png'),fullPage:true});
   await page.evaluate(()=>{entries=[];renderMembers();});assert.equal(await page.locator('#members [data-quick-member="'+id+'"][data-quick-status="Anwesend"]').count(),1,'removing attendance restores the tile');
  }
  await page.setViewportSize({width:1180,height:1000});await page.evaluate(()=>{currentSessionId='';sessionType='Allgemeine Probe';setHomeFlowStage(1);showView('settingsCalendarView');renderMembers();});
  await page.locator('.portal-keyword-card').first().waitFor({state:'attached'});await page.getByRole('button',{name:'Gruppen',exact:true}).click();
  const group=page.locator('.portal-keyword-card[data-group-id="fitness"]');await group.locator('summary').click();await group.getByRole('button',{name:'Gruppe bearbeiten',exact:true}).click();
  const trainer=group.locator('fieldset').filter({has:page.getByText('Trainer · nur diese Fitnessgruppe',{exact:true})});assert.equal(await trainer.locator('input[type=checkbox]').count(),people.length);await trainer.getByLabel(/^2,? Beispiel$/).check();await trainer.getByLabel(/^3,? Beispiel$/).check();
  await group.getByRole('button',{name:'Gruppe speichern',exact:true}).click();await group.getByRole('button',{name:'Gruppe bearbeiten',exact:true}).waitFor();
  assert.deepEqual((await f.call('groups',{},null,true)).value.groups.find(g=>g.id==='fitness').trainerIds,[people[1].id,people[2].id]);
  await group.getByRole('button',{name:'Gruppe bearbeiten',exact:true}).click();
  const capture=async(name,locator)=>{if(!process.env.CAPTURE_FITNESS_HELP||process.env.CAPTURE_FITNESS_HELP==='portal'&&name!=='h2o-fitness'||process.env.CAPTURE_FITNESS_HELP==='roles'&&!['geraetehaus-fitness-rolle','geraetehaus-fitness-gruppe'].includes(name)||process.env.CAPTURE_FITNESS_HELP==='group'&&name!=='geraetehaus-fitness-gruppe')return;const out=path.join(root,'assets/help/guide'),sizes=JSON.parse(fs.readFileSync(path.join(out,'screens.json'),'utf8'));await locator.screenshot({path:path.join(out,name+'.jpg'),type:'jpeg',quality:80,animations:'disabled',style:'.top-nav,#headerProbeSummary{visibility:hidden!important}'});const b=await locator.boundingBox();sizes[name]={width:Math.round(b.width),height:Math.round(b.height)};fs.writeFileSync(path.join(out,'screens.json'),JSON.stringify(sizes,null,2)+'\n');};
  const annualVisibility=group.getByLabel('Im Jahresplan anzeigen',{exact:true});assert.equal(await annualVisibility.inputValue(),'hide');await annualVisibility.selectOption('show');
  await group.getByLabel('Gerätehaus-Anwesenheit',{exact:true}).selectOption('reply');
  const minimum=group.getByLabel('Mindestteilnahme ohne Trainer',{exact:true});
  assert.equal(await minimum.inputValue(),'5');await minimum.fill('6');
  const maximum=group.getByLabel('Höchstteilnahme ohne Trainer',{exact:true});
  assert.equal(await maximum.inputValue(),'14');await maximum.fill('15');
  await group.getByRole('button',{name:'Gruppe speichern',exact:true}).click();
  await group.getByRole('button',{name:'Gruppe bearbeiten',exact:true}).waitFor();
  const savedFitness=(await f.call('groups',{},null,true)).value.groups.find(g=>g.id==='fitness');
  assert.equal(savedFitness.minimumParticipation,6);
  assert.equal(savedFitness.attendanceRequired,false);assert.equal(savedFitness.yearPlanVisible,true);
  await group.getByRole('button',{name:'Gruppe bearbeiten',exact:true}).click();
  assert.equal(await group.getByLabel('Mindestteilnahme ohne Trainer',{exact:true}).inputValue(),'6');
  assert.equal(await maximum.inputValue(),'15');await maximum.fill('14');await annualVisibility.selectOption('hide');
  await group.getByRole('button',{name:'Gruppe speichern',exact:true}).click();
  await group.getByRole('button',{name:'Gruppe bearbeiten',exact:true}).click();
  assert.equal(await annualVisibility.inputValue(),'hide');assert.equal((await f.call('groups',{},null,true)).value.groups.find(g=>g.id==='fitness').yearPlanVisible,false);
  await capture('geraetehaus-fitness-gruppe',group);await group.getByRole('button',{name:'Abbrechen',exact:true}).click();
  await page.evaluate(()=>{showView('settingsMembersView');renderAdmin();});const member=page.locator('[data-member-id="'+people[1].id+'"]');assert.equal(await member.locator('[data-fitness-trainer]').isChecked(),true);assert.equal(await member.locator('label:has([data-fitness-trainer]) strong').textContent(),'Gast');await page.locator('[data-record-choice="'+people[1].id+'"]').click();await member.locator('[data-record-tab="roles"]').click();const guestToggle=member.locator('[data-fitness-trainer]');
  const role=member.locator('[data-member-role]').first();
  assert.equal(await role.isDisabled(),true);
  await guestToggle.uncheck();
  assert.equal(await role.isEnabled(),true);
  await role.check();
  await guestToggle.check();
  assert.equal(await role.isDisabled(),true);
  assert.equal(await role.isChecked(),true,'toggling the checkbox does not clear stored fields');
  assert.deepEqual(await member.evaluate((row,id)=>prepareMemberUpdate(id,row),people[1].id),people[1],'saving a guest preserves the existing record');
  await member.locator('[data-record-tab="master"]').click();
  assert.equal(await member.locator('[data-first-name]').isDisabled(),true);
  await member.locator('[data-record-tab="roles"]').click();
  await capture('geraetehaus-fitness-rolle',member.locator('[data-record-panel="roles"]'));
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#membersDiscardAll').click();
  await page.evaluate(()=>showView('settingsStatisticsView'));await page.locator('#fitnessStatistics').waitFor();await page.getByRole('button',{name:'Fitnessstatistik laden (Verwaltung)',exact:true}).click();await page.locator('#fitnessStatistics table').waitFor();assert.match(await page.locator('#fitnessStatistics').innerText(),/Ohne Rückmeldung/);await capture('geraetehaus-fitness-statistik',page.locator('#fitnessStatistics'));
  for(const width of [320,390,768,1024]){await page.setViewportSize({width,height:1000});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'Fitness statistics fit '+width);}
  await page.evaluate(()=>lockAdministration());assert.equal(await page.locator('#fitnessStatistics').innerText(),'');const trainerAccount=f.people[1],token='t'.repeat(43),now=Date.now();f.sql.prepare('INSERT INTO portal_identity_sessions(token_hash,alias,revision,credential,created_at,expires_at) VALUES(?,?,?,?,?,?)').run(require('node:crypto').createHash('sha256').update('portal-session:'+token).digest('base64url'),trainerAccount.alias,trainerAccount.revision,'fixture-'+trainerAccount.alias,now,now+86400000);
  await page.addInitScript(session=>{localStorage.setItem('h2o-portal-identity-v1',JSON.stringify(session));localStorage.setItem('h2o-portal-identity-mode','1');},{scope:'portal',alias:trainerAccount.alias,revision:trainerAccount.revision,token,expiresAt:now+86400000});await page.setViewportSize({width:390,height:844});await page.goto('https://ffw-wasser.github.io/home/deckel.html');await page.locator('#h2oStartup').waitFor({state:'hidden'});
  assert.equal(await page.locator('[data-portal-tile=portal-evidence]').isVisible(),false);assert.equal(await page.locator('#memberCheckinButton').isVisible(),false);
  const startReply=page.locator('#portal-start-reply[open]');if(await startReply.isVisible())await page.keyboard.press('Escape');
  const fitnessCard=page.locator('#portal-events .portal-agenda-entry');
  const reply=fitnessCard.locator('button.portal-agenda-status');
  const participation=fitnessCard.locator('.portal-fitness-participation');
  assert.equal(await participation.locator('strong').textContent(),'Noch 6 Zusagen nötig');
  assert.equal(await participation.locator('span').textContent(),'0 Zusagen · 14 Plätze frei');
  await reply.click();
  await fitnessCard.getByRole('button',{name:'Dabei',exact:true}).click();
  await page.locator('.portal-agenda-status[data-state=yes]').waitFor();
  assert.equal(await fitnessCard.isVisible(),true);
  assert.equal(await reply.getAttribute('aria-expanded'),'false');

  assert.equal(await participation.locator('strong').textContent(),'Noch 6 Zusagen nötig');
  assert.equal(await participation.locator('span').textContent(),'0 Zusagen · 14 Plätze frei');
  await reply.click();
  await fitnessCard.getByRole('button',{name:'Absage',exact:true}).click();
  await fitnessCard.locator('.portal-agenda-status[data-state=excused]').waitFor();
  await participation.locator('strong').filter({hasText:'Noch 6 Zusagen nötig'}).waitFor();
  await fitnessCard.getByRole('button',{name:/Rückmeldungen ansehen/}).click();const overview=page.locator('.portal-overview-dialog');await overview.locator('[data-status=yes]').waitFor();assert.equal(await overview.getByRole('button',{name:'Erinnerung abschicken',exact:true}).count(),0);assert.equal(await overview.locator('.portal-overview-actions').count(),0);assert.equal(await overview.locator('.portal-reply-functions, .portal-overview-note').count(),0);assert.match(await overview.locator('[data-status=yes] .portal-overview-names').innerText(),/3 Beispiel/);
  await page.keyboard.press('Escape');
  await page.locator('[data-deckel-target="deckel-more"]').click();
  const football=page.locator('[data-portal-tile="more-bundesliga"]');
  assert.equal(await football.isVisible(),false,'Freizeit starts collapsed');
  await page.locator('#more-group-leisure > summary').click();
  assert.equal(await football.isVisible(),true);
  assert.equal(await page.locator('[data-portal-tile="more-security"]').isVisible(),true);
  await football.click();
  assert.equal(await page.locator('#portal-page-more-bundesliga').isVisible(),true);
  for(const restricted of ['phone-menu','account','more-training','more-year-plan']){
   assert.equal(await page.evaluate(id=>DeckelMobile.jump(id),restricted),false);
  }
  const ready=(await f.call('list',{},trainerAccount)).value;
  await page.route('**/portal/list',route=>route.fulfill({json:{...ready,events:ready.events.map(event=>({...event,status:'open',confirmedCount:5,participation:{confirmed:5,required:5,maximum:14,state:'ready'}}))}}));
  await page.reload();

  await participation.locator('strong').filter({hasText:'Mindestzahl erreicht'}).waitFor();
  assert.equal(await participation.locator('span').textContent(),'5 Zusagen · 9 Plätze frei');
  const watermark=await fitnessCard.locator('.portal-event-content').evaluate(el=>getComputedStyle(el,'::before').maskImage);
  assert.equal(watermark,'none','Fitness cards no longer display a spinning bike watermark');
  for(const [width,scale] of [[320,100],[390,200]]){
   await page.setViewportSize({width,height:844});
   assert.equal(await page.evaluate(scale=>{document.documentElement.style.fontSize=scale+'%';const notice=document.querySelector('.portal-fitness-participation');return notice.scrollWidth<=notice.clientWidth;},scale),true);
  }
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>document.documentElement.style.removeProperty('font-size'));
  await reply.waitFor();
  await capture('h2o-fitness',fitnessCard);
  await page.unroute('**/portal/list');
  await page.route('**/portal/list',route=>route.fulfill({json:{...ready,events:ready.events.map(event=>({...event,status:'open',confirmedCount:14,participation:{confirmed:14,required:5,maximum:14,state:'ready'}}))}}));
  await page.reload();

  await participation.locator('strong').filter({hasText:'Ausgebucht'}).waitFor();
  assert.equal(await participation.locator('span').textContent(),'14 von 14 Plätzen belegt');
  await startReply.waitFor();assert.equal(await startReply.getByRole('button',{name:'Dabei (voll)',exact:true}).isDisabled(),true);await page.keyboard.press('Escape');
  await reply.click();
  assert.equal(await fitnessCard.getByRole('button',{name:'Dabei (voll)',exact:true}).getAttribute('data-full'),'true');
  assert.equal(await fitnessCard.getByRole('button',{name:'Absage',exact:true}).isEnabled(),true);
  assert.deepEqual(errors,[]);console.log('Fitness browser OK: trainer assignment, role checkbox, private statistics, year filter, lock and responsive layout.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
