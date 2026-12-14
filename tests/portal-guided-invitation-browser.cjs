const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),{fixture}=require('./helpers/portal-fixture.cjs');
const root=path.resolve(__dirname,'..'),base='https://ffw-wasser.github.io/home/deckel.html';
(async()=>{
 const f=await fixture({authenticated:false}),[anna,ben]=f.people;
 f.env.H2O_PASSWORD_PEPPER='SYNTHETIC-ONLY'.padEnd(64,'x');
 assert.equal((await f.call('roster',{members:[{id:anna.memberId,name:'Beispiel Anna',firstName:'Anna',leader:true},{id:ben.memberId,name:'Beispiel Ben',firstName:'Ben',leader:false}]},null,true)).status,200);
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 const issue=async(person,invitation)=>{
  const r=await f.call('identity-ticket',{alias:person.alias,revision:person.revision,invitation},null,true);
  assert.equal(r.status,200,JSON.stringify(r.value));return r.value.code;
 };
 const errors=[],requests=[];
 async function pageFor(code,hostOptions={}){
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',...hostOptions}),page=await context.newPage();
  page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.hostname.endsWith('workers.dev')){
    requests.push(u.pathname);
    const r=await f.c.worker.fetch(new Request(u,{method:req.method(),headers:req.headers(),...(req.method()==='POST'?{body:req.postData()}: {})}),f.env);
    return route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:await r.text()});
   }
   const file=path.resolve(root,u.pathname.replace(/^\/home\//,''));
   if(u.origin==='https://ffw-wasser.github.io'&&file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});
   return route.abort();
  });
  const client=await context.newCDPSession(page);await client.send('WebAuthn.enable');
  await client.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
  await page.goto(base+'#einladung='+code);await page.locator('#h2oStartup').waitFor({state:'hidden'});
  return {page,context};
 }
 try{
  const code=await issue(anna,'start'),first=await pageFor(code),p=first.page,w=p.locator('#h2o-onboarding');
  await w.getByText('Hallo Anna!',{exact:true}).waitFor();assert.equal(await p.evaluate(()=>location.hash),'');
  assert.equal(await w.getByRole('button',{name:'Zugang einrichten',exact:true}).count(),1);
  assert.equal(await w.locator('#identity-code').count(),0);
  assert.equal(await w.getByRole('button',{name:'Stattdessen Passwort verwenden'}).isVisible(),false);
  if(process.env.CAPTURE_WHATSAPP_HELP){
   const out=path.join(root,'assets/help/guide'),file=path.join(out,'screens.json'),sizes=JSON.parse(fs.readFileSync(file,'utf8'));
   await w.screenshot({path:path.join(out,'h2o-whatsapp-einladung.jpg'),type:'jpeg',quality:84});
   const box=await w.boundingBox();sizes['h2o-whatsapp-einladung']={width:Math.round(box.width),height:Math.round(box.height)};fs.writeFileSync(file,JSON.stringify(sizes,null,2)+'\n');
  }
  for(const width of [320,390]){await p.setViewportSize({width,height:844});await p.evaluate(()=>document.documentElement.style.fontSize='200%');assert.equal(await w.evaluate(n=>n.scrollWidth<=n.clientWidth+1),true);}
  await w.getByRole('button',{name:'Zugang einrichten',exact:true}).click();
  await w.waitFor({state:'hidden'}).catch(async e=>{console.error(await w.innerText());throw e;});
  await p.locator('#portal-section').waitFor({state:'visible'});
  assert.equal(requests.some(p=>p.endsWith('/portal/login/options')),false,'keine zweite Anmeldung');
  const original=await p.evaluate(()=>H2OIdentity.session().token);
  const currentCalendar=async()=>{
   const response=await f.c.worker.fetch(new Request('https://test.example/portal/calendar-subscription',{method:'POST',headers:{Origin:'https://ffw-wasser.github.io','Content-Type':'application/json',Authorization:'Bearer '+original},body:JSON.stringify({alias:anna.alias,revision:anna.revision})}),f.env);
   assert.equal(response.status,200);return (await response.json()).subscriptionUrl;
  };
  const existingCalendar=await currentCalendar();assert.ok(existingCalendar?.endsWith('.ics'));
  const oldKeys=f.sql.prepare('SELECT id FROM portal_passkeys WHERE alias=?').all(anna.alias).map(k=>k.id);
  const oldSessions=f.sql.prepare('SELECT token_hash FROM portal_identity_sessions WHERE alias=?').all(anna.alias).map(k=>k.token_hash);
  assert.equal(oldKeys.length,1);assert.equal(oldSessions.length,1);
  const recovery=await pageFor(await issue(anna,'restore')),r=recovery.page;
  await r.getByRole('button',{name:'Zugang wiederherstellen',exact:true}).click();
  await r.locator('#h2o-onboarding').waitFor({state:'hidden'});
  await r.locator('#portal-section').waitFor({state:'visible'});
  assert.equal(await p.evaluate(async token=>(await H2OIdentity.post('session',{},token)).alias,original),anna.alias);
  assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM portal_passkeys WHERE alias=?').get(anna.alias).n,2);
  assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM portal_identity_sessions WHERE alias=?').get(anna.alias).n,2);
  assert.ok(f.sql.prepare('SELECT id FROM portal_passkeys WHERE id=?').get(oldKeys[0]));
  assert.equal(await currentCalendar(),existingCalendar,'das alte Kalenderabo behält denselben Link');
  const fallbackCode=await issue(ben,'start');
  const embedded=await pageFor(fallbackCode,{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 WhatsApp/2.26'});
  await embedded.page.getByRole('heading',{name:'Im Browser öffnen'}).waitFor();
  assert.ok((await embedded.page.evaluate(()=>location.hash)).startsWith('#einladung='));
  await embedded.context.close();
  const fallback=await pageFor(fallbackCode),q=fallback.page,dialog=q.locator('#h2o-onboarding');
  await dialog.getByText('Klappt das Entsperren nicht?',{exact:true}).click();
  await dialog.getByRole('button',{name:'Stattdessen Passwort verwenden'}).click();
  assert.equal(await q.locator('#invite-username').inputValue(),'ben.beispiel');
  await q.locator('#invite-password').fill('Synthetisches Testpasswort!');
  await q.locator('#invite-repeat').fill('Synthetisches Testpasswort!');
  await dialog.getByRole('button',{name:'Zugang einrichten',exact:true}).click();
  await dialog.waitFor({state:'hidden'});
  await q.locator('#portal-section').waitFor({state:'visible'});
  assert.deepEqual(errors,[]);
  console.log('WhatsApp invitation: passkey, recovery keeps the old device, embedded browser and automatic password username passed.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
