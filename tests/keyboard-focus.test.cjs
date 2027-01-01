const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function fixture(){
 const events={},viewportEvents={},frames=new Map(),timers=new Map(),properties=new Map(),scrolls=[];
 let sequence=0;
 const classes={add(){},remove(){},toggle(){}},style={setProperty:(name,value)=>properties.set(name,value),removeProperty:name=>properties.delete(name)};
 const report={classList:classes,hidden:false};
 class Input{constructor(inReport=false,bounds={top:-100,bottom:-60}){this.inReport=inReport;this.bounds=bounds;this.type='number';this.isConnected=true;this.parentElement={classList:classes};}closest(selector){return this.inReport&&selector.includes('#operationReportForm')?report:null;}getBoundingClientRect(){return this.bounds;}scrollIntoView(args){scrolls.push(['into',args]);}}
 class Textarea{}
 const document={activeElement:null,documentElement:{style},body:{classList:classes},addEventListener:(name,fn)=>events[name]=fn};
 const c=vm.createContext({document,HTMLInputElement:Input,HTMLTextAreaElement:Textarea,innerHeight:800,addEventListener(){},requestAnimationFrame:fn=>{const id=++sequence;frames.set(id,fn);return id;},cancelAnimationFrame:id=>frames.delete(id),setTimeout:(fn,ms)=>{const id=++sequence;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id)});c.window=c;c.visualViewport={height:600,offsetTop:0,scale:1,addEventListener:(name,fn)=>viewportEvents[name]=fn};c.scrollBy=args=>scrolls.push(['by',args]);
 vm.runInContext(fs.readFileSync('js/core/keyboard.js','utf8'),c);
 return {document,events,Input,report,viewport:c.visualViewport,properties,scrolls:()=>scrolls.length,actions:scrolls,viewportEvent:type=>viewportEvents[type]({type}),frames:()=>{const pending=[...frames.values()];frames.clear();for(const fn of pending)fn();},timer:ms=>{for(const [id,item] of [...timers])if(item.ms===ms){timers.delete(id);item.fn();}}};
}
test('Tastaturhilfe scrollt keine verlassenen Eingaben nach Heute oder Monatswechsel zurück',()=>{
 const f=fixture(),input=new f.Input();f.document.activeElement=input;f.events.focusin({target:input});
 f.document.activeElement={tagName:'BUTTON'};f.events.focusout({target:input});
 f.frames();f.timer(80);f.frames();assert.equal(f.scrolls(),0,'neither a pending frame nor the 80ms update may scroll the old input');
 f.timer(140);f.timer(280);f.timer(520);f.frames();assert.equal(f.scrolls(),0);
});
test('Tastaturhilfe hält eine weiterhin fokussierte Eingabe sichtbar',()=>{
 const f=fixture(),input=new f.Input();f.document.activeElement=input;f.events.focusin({target:input});f.frames();assert.ok(f.scrolls()>0);
});
test('Einsatzbericht: nur einmalige minimale Korrektur nach Tastaturanimation, nie bei weiteren Scroll-Ereignissen',()=>{
 const f=fixture(),input=new f.Input(true,{top:610,bottom:650});f.viewport.height=800;f.document.activeElement=input;f.events.focusin({target:input});f.frames();f.timer(240);assert.equal(f.scrolls(),0);
 f.viewport.height=480;f.viewportEvent('resize');f.viewport.height=400;f.viewportEvent('resize');f.frames();f.timer(240);
 assert.equal(f.scrolls(),1);assert.equal(f.actions[0][0],'by');assert.equal(f.actions[0][1].top,268);
 for(let i=0;i<5;i++){f.viewport.offsetTop=i*25;f.viewportEvent('scroll');f.frames();f.timer(240);}
 assert.equal(f.scrolls(),1);assert.equal(f.properties.get('--ios-keyboard-height'),'400px');
 f.viewport.height=370;f.viewportEvent('resize');f.timer(240);assert.equal(f.scrolls(),1,'suggestion bar changes do not re-center the same field');assert.equal(f.properties.get('--ios-keyboard-height'),'400px','layout padding stays stable');
});
test('Einsatzbericht: große sichtbare Textfläche bleibt an der Position; bewusstes Scrollen bricht ausstehende Hilfe ab',()=>{
 const f=fixture(),textarea=new f.Input(true,{top:35,bottom:1000});f.viewport.height=300;f.document.activeElement=textarea;f.events.focusin({target:textarea});f.timer(240);assert.equal(f.scrolls(),0);
 const next=new f.Input(true,{top:650,bottom:700});f.document.activeElement=next;f.events.focusout({target:textarea});f.events.focusin({target:next});f.events.touchmove();f.timer(240);f.viewportEvent('scroll');f.frames();f.timer(240);assert.equal(f.scrolls(),0);
 f.events.focusout({target:next});f.document.activeElement=textarea;f.events.focusin({target:textarea});f.events.wheel();f.timer(240);assert.equal(f.scrolls(),0);
});
test('Einsatzbericht: Feldwechsel, Schließen und verlassene Ansicht brechen alte Korrektur ab',()=>{
 const f=fixture(),first=new f.Input(true,{top:700,bottom:750}),next=new f.Input(true,{top:35,bottom:85});f.document.activeElement=first;f.events.focusin({target:first});f.events.focusout({target:first});f.document.activeElement=next;f.events.focusin({target:next});
 f.timer(240);assert.equal(f.scrolls(),0);f.events.focusout({target:next});f.document.activeElement=first;f.events.focusin({target:first});f.report.hidden=true;f.timer(240);assert.equal(f.scrolls(),0);
});
