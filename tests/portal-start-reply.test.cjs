const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('js/features/portal/portal-member.js','utf8');
const c=vm.createContext({Date});vm.runInContext(source.slice(source.indexOf(' function eventSections('),source.indexOf(' let evidenceRequest='))+'\n'+source.slice(source.indexOf(' function startupReplyCandidate('),source.indexOf(' let startupReplyDialog=')),c);
const now=Date.now(),event=(id,offset,status='open',extra={})=>({id,start:now+offset,end:now+offset+100000,canReply:true,status,...extra}),select=(events,extra={})=>c.startupReplyCandidate({configured:true,stale:false,events,...extra},now);
test('Startkarte nur für den nächsten persönlichen zukünftigen Termin, auch ohne Erinnerung',()=>{
 const next=event('next',20000),later=event('later',30000);
 assert.equal(select([later,next]).id,'next');
 for(const status of ['yes','excused','maybe'])assert.equal(select([event('next',20000,status),later]),null);
});
test('Startkarte ignoriert Info, Veranstalter, Absage und laufende Termine',()=>{
 const next=event('next',20000);
 for(const extra of [{canReply:false},{observerOnly:true},{organizes:true},{participation:{state:'cancelled'}}])assert.equal(select([event('excluded',10000,'open',extra),next]).id,'next');
 assert.equal(select([event('running',-1000),next]).id,'next');
 assert.equal(select([event('past',-200000)]),null);
});
test('Keine Startkarte bei veralteten, unkonfigurierten oder fehlenden Daten',()=>{
 assert.equal(select([event('next',20000)],{stale:true}),null);
 assert.equal(select([event('next',20000)],{configured:false}),null);
 assert.equal(select([]),null);assert.equal(c.startupReplyCandidate(null),null);
});
