// Real member UI with the shipped demo adapter. Reject any escaped network request.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
(async()=>{const browser=await chromium.launch({headless:true});let lastPage;try{const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',userAgent:'Mozilla/5.0 (iPhone) H2ONative/1 iOS'}),page=await context.newPage(),errors=[],escaped=[];
lastPage=page;
page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
await page.addInitScript(()=>{localStorage.setItem('h2o-portal-identity-v1','real-member-marker');window.webkit={messageHandlers:{h2oWidget:{postMessage(){}},h2oPdf:{postMessage(){}},h2oNotifications:{postMessage(m){setTimeout(()=>dispatchEvent(new CustomEvent('h2o-native-notifications',{detail:{id:m.id,permission:'unavailable'}})),0);}}}};});
await page.route('**/*',route=>{const u=new URL(route.request().url()),file=path.resolve(root,u.pathname.replace(/^\/home\//,''));if(u.origin==='https://ffw-wasser.github.io'&&file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});escaped.push(u.origin+u.pathname);return route.abort();});
await page.goto('https://ffw-wasser.github.io/home/review.html');await page.locator('#h2oStartup').waitFor({state:'hidden'});await page.locator('.portal-agenda-summary').first().waitFor({state:'visible'});
const featuredSummary=page.locator('.portal-agenda-featured .portal-agenda-summary');
const cardBackground=()=>featuredSummary.evaluate(node=>getComputedStyle(node).backgroundImage);
const standardBackground=await cardBackground();
assert.match(standardBackground,/^linear-gradient\(/);
assert.doesNotMatch(standardBackground,/url\(/);
await page.emulateMedia({reducedMotion:'reduce'});
assert.equal(await cardBackground(),standardBackground);
await page.emulateMedia({reducedMotion:'no-preference'});
assert.match(await page.locator('#review-banner').innerText(),/nur erfundene Daten/);assert.match(await page.locator('#identity-member').innerText(),/Alex Beispiel/);
await page.locator('.portal-agenda-toggle').first().click();const event=page.locator('#portal-events .portal-event').first();await event.getByRole('button',{name:/dabei/i}).click();await page.waitForFunction(()=>document.getElementById('portal-status').textContent.includes('Rückmeldung gespeichert'));
await page.evaluate(()=>DeckelMobile.jump('portal-evidence'));assert.equal(await page.locator('#g26-consent-check').isChecked(),false);await page.locator('#g26-consent-check').check();await page.locator('#g26-consent-save').click();await page.getByRole('button',{name:'G26.3 aktualisieren',exact:true}).waitFor();await page.getByRole('button',{name:'FFI aktualisieren',exact:true}).click();await page.locator('#self-evidence-checkedOn').fill(new Date().toISOString().slice(0,10));await page.locator('#self-evidence-responsibility').check();await page.getByRole('button',{name:'Eigenangabe speichern',exact:true}).click();await page.waitForFunction(()=>document.getElementById('portal-evidence-status').textContent.includes('Eigenangabe gespeichert'));
await page.evaluate(()=>DeckelMobile.jump('account'));
const menu=page.locator('#phone-menu');
await menu.waitFor({state:'visible'});
const drinksFirst=await menu.evaluate(form=>['account','deckel-recent'].every(id=>
 Boolean(form.compareDocumentPosition(document.getElementById(id))&Node.DOCUMENT_POSITION_FOLLOWING)
));
assert.equal(drinksFirst,true,'drink entry precedes balance and recent bookings');
assert.equal((await page.locator('#balance').innerText()).replace(/\s/g,''),'4,50€');await page.locator('#phone-beer').click();await page.locator('#phone-save').click();await page.waitForFunction(()=>document.getElementById('balance').textContent.includes('6,00'));
await page.evaluate(()=>DeckelMobile.jump('more-training'));assert.match(await page.locator('#more-training').innerText(),/In der Prüfdemo nicht verfügbar/);assert.equal(await page.locator('#more-training [data-training-page]').count(),0,'public review demo contains no private learning content');
await page.evaluate(()=>DeckelMobile.jump('more-security'));await page.locator('#identity-account').evaluate(n=>n.open=true);await page.locator('#identity-delete-account-section').evaluate(n=>n.open=true);await page.locator('#identity-confirm-password').fill('demo');page.once('dialog',d=>d.accept());await page.locator('#identity-delete-account').click();await page.waitForFunction(()=>document.getElementById('identity-message')?.textContent.includes('Portal-Konto wurde gelöscht'));
assert.equal(await page.locator('#portal-section').isVisible(),false);await page.locator('#review-reset').click();await page.locator('.portal-agenda-summary').first().waitFor({state:'visible'});
fs.mkdirSync(path.join(root,'qa/review-portal'),{recursive:true});await page.screenshot({path:path.join(root,'qa/review-portal/demo-phone.png'),fullPage:true});assert.deepEqual(errors,[]);assert.deepEqual(escaped,[]);await context.close();console.log('Review demo: actual UI, replies, evidence, ledger, training, deletion, reset; no external network.');}finally{if(lastPage){fs.mkdirSync(path.join(root,'qa/review-portal'),{recursive:true});await lastPage.screenshot({path:path.join(root,'qa/review-portal/last-state.png'),fullPage:true}).catch(()=>{});}await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
