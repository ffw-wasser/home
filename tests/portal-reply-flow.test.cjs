const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{webcrypto}=require('node:crypto');
const source=fs.readFileSync('js/features/portal/portal-member.js','utf8');
function fixture(){const status={textContent:''},event={id:'test-event',status:'open',version:0},jobs=[],feedback=[],haptics=[];let resolve,reject,paints=0,updates=0;
 const c=vm.createContext({busy:false,pending:null,generation:1,loaded:true,latestResult:{events:[event]},crypto:webcrypto,document:{hidden:false},g:{webkit:{messageHandlers:{h2oHaptics:{postMessage:value=>haptics.push(value.action)}}}},$:()=>status,replyFeedback(...args){feedback.push(args);},controls(){},schedule(){},paint(){paints++;},updateReplyCard(){updates++;},api:(_,job)=>{jobs.push(job);return new Promise((yes,no)=>{resolve=yes;reject=no;});}});
 vm.runInContext(source.slice(source.indexOf(' function confirmAgendaReplyHaptic('),source.indexOf(' function agendaEntry('))+'\n'+source.slice(source.indexOf(' async function reply('),source.indexOf(' function clear(')),c);return {c,event,status,jobs,feedback,haptics,paintCount:()=>paints,updateCount:()=>updates,save:()=>resolve({ok:true,status:jobs.at(-1).status,version:jobs.at(-1).expectedVersion+1}),fail:e=>reject(e)};
}
test('Schneller Antwortwechsel sendet während des Speicherns keine konkurrierenden Aufträge und nutzt bestätigte Versionen',async()=>{
 const f=fixture();for(const value of ['maybe','yes','excused','maybe','open']){const before=f.jobs.length,p=f.c.reply(f.event,value);await f.c.reply(f.event,'yes');assert.equal(f.jobs.length,before+1);assert.equal(f.jobs.at(-1).expectedVersion,before);assert.equal(f.c.busy,true);f.save();await p;assert.equal(f.event.status,value);assert.equal(f.event.version,before+1);assert.equal(f.c.pending,null);assert.match(f.status.textContent,/gespeichert/);}
 assert.deepEqual(f.haptics,['threshold','threshold']);assert.equal(f.paintCount(),0);assert.equal(f.updateCount(),5);await f.c.reply(f.event,'open');assert.equal(f.jobs.length,5);
});
test('Verlorene Speicherantwort behält denselben Auftrag; kein gespeicherter Status wird vorgetäuscht',async()=>{
 const f=fixture(),p=f.c.reply(f.event,'maybe');f.fail(new TypeError('Load failed'));await p;assert.equal(f.event.status,'open');assert.equal(f.paintCount(),0);assert.match(f.status.textContent,/nicht bestätigt/);const job=f.c.pending;await f.c.reply(f.event,'yes');assert.equal(f.jobs.length,1);const retry=f.c.retry();assert.equal(f.jobs[1],job);f.save();await retry;assert.equal(f.event.status,'maybe');assert.equal(f.c.pending,null);
});
test('Versionskonflikt bleibt sichtbar und lädt nicht automatisch über die Fehlermeldung hinweg',async()=>{
 const f=fixture(),p=f.c.reply(f.event,'maybe');f.fail(Object.assign(Error('Inzwischen geändert.'),{status:409}));await p;assert.equal(f.c.pending,null);assert.match(f.status.textContent,/Inzwischen geändert.*aktualisieren/);assert.equal(f.event.status,'open');assert.equal(f.paintCount(),0);
});

test('Speicherstatus und Wiederholung erscheinen direkt an der betroffenen Terminkarte',async()=>{
 const f=fixture(),p=f.c.reply(f.event,'yes');
 assert.deepEqual(f.feedback[0],['test-event','Rückmeldung wird gespeichert …','saving']);
 f.fail(new TypeError('Load failed'));await p;
 assert.deepEqual(f.haptics,[]);assert.equal(f.c.busy,false);assert.equal(f.feedback.at(-1)[0],'test-event');assert.equal(f.feedback.at(-1)[2],'uncertain');
 assert.match(f.feedback.at(-1)[1],/nicht bestätigt/);
 const retry=f.c.retry();f.save();await retry;
 assert.deepEqual(f.haptics,['threshold']);assert.equal(f.feedback.at(-1)[2],'saved');assert.match(f.feedback.at(-1)[1],/gespeichert/);
});
test('Bei unbestätigter Antwort bleiben Kalender und Wiederholung bedienbar',()=>{
 const button=dataset=>({dataset,disabled:false,setAttribute(name,value){this[name]=value;}});
 const buttons=[button({reply:'yes'}),button({}),button({replyRetry:'true'})],nodes={events:{querySelectorAll:()=>buttons},retry:{},refresh:{}};
 let cardExists=true;
 const c=vm.createContext({busy:false,pending:{eventId:'test'},$:id=>nodes[id],document:{getElementById:id=>id==='portal-event-test'&&cardExists?{}:null}});
 vm.runInContext(source.slice(source.indexOf(' function controls()'),source.indexOf(' function replyFeedback(')),c);
 c.controls();assert.equal(buttons[0].disabled,false);assert.equal(buttons[0]['aria-disabled'],'true');assert.equal(buttons[1].disabled,false);assert.equal(buttons[2]['aria-disabled'],'false');assert.equal(nodes.retry.hidden,true);
 c.busy=true;c.controls();assert.equal(buttons[2]['aria-disabled'],'true');assert.equal(buttons[2].disabled,false,'keep keyboard focus while saving');assert.equal(nodes.retry.disabled,true);
 c.busy=false;cardExists=false;c.controls();assert.equal(nodes.retry.hidden,false,'footer remains a fallback when a card is gone');assert.equal(nodes.retry.disabled,false);
});
test('Langsame Nachweise sperren fertige Kalendertermine nicht weiter',async()=>{
 let finishEvidence;const evidence=new Promise(resolve=>finishEvidence=resolve),status={};
 const c=vm.createContext({access:{},busy:false,pending:null,document:{hidden:false},generation:1,staffingRevision:0,loaded:false,paintToday(){},controls(){},refreshEvidence:()=>evidence,$:()=>status,api:async()=>({configured:true,fetchedAt:Date.now()}),paint(){},schedule(){},checkStartupReply(){},Date,g:{}});
 vm.runInContext(source.slice(source.indexOf(' async function refresh('),source.indexOf(' function paint(')),c);
 let ready=0;const refresh=c.refresh(()=>ready++);await new Promise(resolve=>setImmediate(resolve));assert.equal(ready,1,'startup readiness does not wait for evidence');
 assert.equal(c.loaded,true);assert.equal(c.busy,false);
 finishEvidence();await refresh;
});

test('Ein parallel geladener alter Kalenderstand überschreibt den bestätigten Platztausch nicht',async()=>{
 const responses=[],painted=[],status={};
 const c=vm.createContext({access:{},busy:false,pending:null,document:{hidden:false},generation:1,staffingRevision:0,loaded:true,paintToday(){},controls(){},$:()=>status,api:()=>new Promise(resolve=>responses.push(resolve)),paint:r=>painted.push(r.role),schedule(){},checkStartupReply(){},Date,g:{}});
 vm.runInContext(source.slice(source.indexOf(' async function refresh('),source.indexOf(' function paint(')),c);
 const refresh=c.refresh();
 c.staffingRevision++;
 responses[0]({configured:true,fitnessTrainer:true,fetchedAt:Date.now(),role:'Alter Platz'});
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(painted,[]);
 assert.equal(responses.length,2);
 responses[1]({configured:true,fitnessTrainer:true,fetchedAt:Date.now(),role:'Neuer Platz'});
 await refresh;
 assert.deepEqual(painted,['Neuer Platz']);
});
