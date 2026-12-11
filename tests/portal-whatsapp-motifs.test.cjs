const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {fixture}=require('./helpers/portal-fixture.cjs');
const jpeg=()=>fs.readFileSync(path.resolve(__dirname,'../assets/help/guide/h2o-platztausch.jpg')).toString('base64');
test('WhatsApp motif catalog is GF-only; only prepared image is public and the response stays authenticated',async()=>{
 const f=await fixture(),gf=f.people[0],member=f.people[1],image=jpeg();
 const get=path=>f.c.worker.fetch(new Request('https://test.example'+path),f.env);
 const item=(await f.call('list',{},gf)).value.events[0],eventId=item.id,start=item.start;
 assert.equal((await f.call('whatsapp/catalog',{},member)).status,403);
 assert.equal((await f.call('whatsapp/prepare',{eventId,start,motif:'standard',image},member)).status,403);
 assert.equal((await f.call('whatsapp/add',{label:'Digitalfunk',image:'PHNjcmlwdD4='},gf)).status,400);
 const added=await f.call('whatsapp/add',{label:'Digitalfunk',image},gf);assert.equal(added.status,200);
 const motif=added.value.id;assert.equal((await f.call('whatsapp/motif',{id:motif},gf)).value.image,image);
 assert.equal((await f.call('whatsapp/catalog',{},gf)).value.motifs[0].image,undefined);
 assert.ok(!f.sql.prepare('SELECT payload FROM portal_whatsapp_motifs').get().payload.includes('Digitalfunk'));
 assert.equal((await f.call('whatsapp/prepare',{eventId,start:start+1000,motif,image},gf)).status,409);
 assert.equal((await f.call('whatsapp/prepare',{eventId:'x'.repeat(43),start,motif,image},gf)).status,404);
 for(const key of ['digitalfunk','brezelwuerfeln','theaternachmittag','indoorcycling','scheibenschlagen']){
  const preset=await f.call('whatsapp/prepare',{eventId,start,motif:key,image},gf);
  assert.equal(preset.status,200);assert.equal(preset.value.motif,key);
 }
 const saved=await f.call('whatsapp/prepare',{eventId,start,motif,image},gf);assert.equal(saved.status,200);
 assert.equal((await f.call('list',{},member)).value.events[0].whatsappPreview.id,saved.value.id);
 const link='/terminvorschau/'+eventId+'/'+saved.value.id;
 const page=await get(link),html=await page.text();assert.equal(page.status,200);
 assert.match(html,/property="og:image"/);assert.match(html,new RegExp('termin.html\\?event='+eventId));
 assert.doesNotMatch(html,/Testperson|ledger_access|Digitalfunk/);
 assert.equal(page.headers.get('X-Robots-Tag'),'noindex, nofollow, noarchive');
 const graphic=await get(link+'.jpg');assert.equal(graphic.headers.get('Content-Type'),'image/jpeg');assert.equal(Buffer.from(await graphic.arrayBuffer()).toString('base64'),image);
 assert.equal((await get('/terminvorschau/'+'z'.repeat(43)+'/'+saved.value.id+'.jpg')).status,404);
 assert.equal((await f.call('whatsapp/clear',{eventId},gf)).status,200);
 assert.equal((await get(link+'.jpg')).status,404);
 assert.doesNotMatch(await (await get(link)).text(),/property="og:image"/,'old link still opens the protected event without a preview');
 assert.equal((await f.call('list',{},gf)).value.events[0].whatsappPreview,undefined);
 assert.equal((await f.call('whatsapp/delete',{id:motif},gf)).status,200);
 assert.equal((await f.call('whatsapp/motif',{id:motif},gf)).status,404);
});
