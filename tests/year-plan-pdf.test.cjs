const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),PDFLib=require('../js/vendor/pdf-lib.min.js');
function fixture(){const c=vm.createContext({setTimeout,Uint8Array,ArrayBuffer});vm.runInContext(fs.readFileSync('js/vendor/pdf-lib.min.js','utf8'),c);vm.runInContext(fs.readFileSync('js/features/portal/calendar-presentation.js','utf8'),c);vm.runInContext(fs.readFileSync('js/features/portal/year-plan-pdf.js','utf8'),c);return c.YearPlanPdf;}
const months=()=>Array.from({length:12},(_,month)=>({title:new Intl.DateTimeFormat('de-DE',{month:'long'}).format(new Date(2026,month,1)),days:Array.from({length:new Date(2026,month+1,0).getDate()},(_,i)=>({date:(i+1)+' Mo',holidays:[],events:[],weekend:false,holiday:false,birthday:false}))}));
test('Jahres-PDF umfasst beide Halbjahre im gemeinsamen A4-Querformat',async()=>{
 const result=await fixture().build({year:2026,months:months(),note:'Synthetische Testdaten'}),doc=await PDFLib.PDFDocument.load(result.bytes);
 assert.equal(result.pageCount,2);assert.equal(doc.getPageCount(),2);assert.equal(doc.getTitle(),'Jahresprobenplan 2026');
 assert.ok(Math.abs(doc.getPage(0).getWidth()-841.89)<.1);assert.ok(Math.abs(doc.getPage(0).getHeight()-595.28)<.1);
});
test('Überfüllte Tage erhalten zusätzliche Seiten ohne abgeschnittene Termine',async()=>{
 const data=months();data[0].days[10].events=Array.from({length:160},(_,i)=>({title:'T'+String(i).padStart(3,'0')+' Probe Überprüfung Atemschutzgeräteträger '+('Langwort'.repeat(8))+' 🚒',details:'Gerätehaus Wasser · Einsatzkleidung'}));
 const result=await fixture().build({year:2026,months:data}),doc=await PDFLib.PDFDocument.load(result.bytes);
 assert.ok(result.pageCount>2);assert.equal(result.condensed,true);assert.equal(doc.getPageCount(),result.pageCount);
 const all=doc.getPages().map((_,i)=>rawPage(doc,i)).join(' ');
 for(let i=0;i<160;i++){const marker=hex('T'+String(i).padStart(3,'0'));assert.equal(all.split(marker).length-1,1,'each appointment printed exactly once: '+i);}
 assert.ok(!all.includes(hex('Termine - im Kalender')));
 for(let i=0;i<result.pageCount;i++)assert.ok(rawPage(doc,i).includes(hex('Seite '+(i+1)+' / '+result.pageCount)));
});

test('Drei Termine am selben Tag stehen mit Uhrzeit und eigener Gruppenfarbe vollständig im PDF',async()=>{
 const data=months();
 for(let i=0;i<31;i++)if(i!==10)data[0].days[i].events=[{title:'20:00 · Indoor Cycling',yearGroups:['fitness']}];
 data[0].days[10].events=[{title:'18:00 · Ausschusssitzung',yearGroups:['wasser']},{title:'19:00 · Rat Sitzung',yearGroups:['or']},{title:'20:00 · Testübung',yearGroups:['seg']}];
 const result=await fixture().build({year:2026,months:data,legendColors:{or:'#00AA77'}}),doc=await PDFLib.PDFDocument.load(result.bytes),raw=rawPage(doc,0);
 assert.equal(result.pageCount,2,'a busy ordinary month still fits the two-page overview');
 const drawn=[...raw.matchAll(/<([A-F0-9]+)> Tj/g)].map(m=>Buffer.from(m[1],'hex').toString('latin1')).join(' ');for(const line of ['18:00 · Ausschusssitzung','19:00 · Rat Sitzung','20:00 · Testübung'])assert.ok(drawn.includes(line),line);
 assert.equal(raw.split(hex('Februar'))[0].split(hex('11 Mo')).length-1,1);
 assert.equal(fontSizeOf(raw,'18:00 · Ausschusssitzung'),7.6);assert.equal(fontSizeOf(raw,'20:00 · Indoor Cycling'),8,'ordinary day retains the normal font');
 assert.ok(!raw.includes(hex('Termine - im Kalender')));
 for(const color of [[167,41,32],[0,170,119],[23,105,173]])assert.ok(raw.includes(color.map(n=>n/255).join(' ')+' rg'));
});

test('Dicht belegter Monat behält eine Spalte mit gezielter Verkleinerung voller Tage',async()=>{
 const data=months();
 for(let i=0;i<31;i++){
  data[0].days[i].events=[{title:'18:00 · Tag'+String(i+1).padStart(2,'0')}];
  if(i<11)data[0].days[i].events.push({title:'19:00 · Zusatz'+String(i+1).padStart(2,'0')});
 }
 const result=await fixture().build({year:2026,months:data}),doc=await PDFLib.PDFDocument.load(result.bytes),raw=rawPage(doc,0);
 assert.equal(result.pageCount,2);assert.ok(raw.includes(hex('Juni')));assert.ok(!raw.includes(hex('Fortsetzung')));
 for(let i=1;i<=31;i++){const title='18:00 · Tag'+String(i).padStart(2,'0');assert.ok(raw.includes(hex(title)));if(i>11)assert.equal(fontSizeOf(raw,title),8);}
 for(let i=1;i<=11;i++){const size=fontSizeOf(raw,'19:00 · Zusatz'+String(i).padStart(2,'0'));assert.ok(size>=6.8&&size<=8);}
 assert.ok(Array.from({length:11},(_,i)=>fontSizeOf(raw,'19:00 · Zusatz'+String(i+1).padStart(2,'0'))).some(size=>size<8),'busier days become smaller');
});

test('Lange Zusatzinfos erzeugen keinen zusätzlichen PDF-Anhang',async()=>{
 const data=months();data[0].days[1].events=[{title:'INFO: Mehrtägige Zusatzinfo',type:'info',note:'Lange wichtige Information. '.repeat(180),details:''}];const result=await fixture().build({year:2026,months:data,note:'Test',personal:false}),doc=await PDFLib.PDFDocument.load(result.bytes);assert.equal(result.pageCount,2);assert.equal(result.condensed,true);assert.equal(doc.getPageCount(),result.pageCount);
});

const rawPage=(doc,page)=>doc.getPage(page).node.Contents().asArray().map(ref=>Buffer.from(PDFLib.decodePDFRawStream(doc.context.lookup(ref)).decode()).toString('latin1')).join(' ');
const hex=s=>Buffer.from(s,'latin1').toString('hex').toUpperCase();
const fontSizeOf=(raw,title)=>{const index=raw.indexOf('<'+hex(title)+'> Tj');assert.ok(index>=0,title);return Number([...raw.slice(Math.max(0,index-240),index).matchAll(/([0-9.]+) Tf/g)].at(-1)?.[1]);};
test('Beide PDF-Fußleisten erklären die Gruppenfarben statt der Terminarten',async()=>{
 const data=months(),result=await fixture().build({year:2026,months:data}),doc=await PDFLib.PDFDocument.load(result.bytes);
 for(const i of [0,1]){const raw=rawPage(doc,i);for(const label of ['Farben:','Ferien','Sonntag','Feiertag','Abt. Wasser','OR','SEG','ABC','Fitness'])assert.ok(raw.includes(hex(label)),label);assert.ok(!raw.includes(hex('Allgemeine Probe')));}
});
test('Gruppenfarben haben Vorrang vor Terminart und Google; mehrere Gruppen bleiben unterscheidbar',async()=>{
 const data=months();data[0].days[0].events=[{title:'Unterricht Funk',type:'lesson',googleColor:'#FF00FF',yearGroups:['or','seg','abc','fitness']}];
 const result=await fixture().build({year:2026,months:data}),doc=await PDFLib.PDFDocument.load(result.bytes),raw=rawPage(doc,0);
 assert.ok(raw.includes(hex('Unterricht Funk')));assert.doesNotMatch(raw,/1 0 1 rg/,'Google magenta is ignored');assert.match(raw,/0\.08 0\.18 0\.26 rg/,'dark text');
 assert.ok(raw.includes([167,41,32].map(n=>n/255).join(' ')+' rg'),'Feuerrot is in the legend');assert.ok(raw.includes(hex('SEG')));assert.ok(raw.includes(hex('Fitness')));
});
test('PDF-Legende übernimmt OR-Farbe direkt aus Gruppenpalette ohne OR-Termine',async()=>{
 const data=months();data[0].days[0].events=[{title:'Probe Wasser',yearGroups:['wasser']}];
 const doc=await PDFLib.PDFDocument.load((await fixture().build({year:2026,months:data,legendColors:{or:'#00AA77'}})).bytes);
 for(const i of [0,1]){const raw=rawPage(doc,i);assert.ok(raw.includes(hex('OR')));assert.ok(raw.includes([0,170,119].map(n=>n/255).join(' ')+' rg'));assert.ok(!raw.includes([134,85,47].map(n=>n/255).join(' ')+' rg'));}
});
test('Ortschaftsrat-Farbe erscheint im PDF unter OR statt einer doppelten Standardlegende',async()=>{
 const data=months();data[0].days[0].events=[{title:'OR Sitzung',yearGroups:['or'],yearGroupColors:[{label:'Ortschaftsrat',color:'#00AA77'}]}];
 const doc=await PDFLib.PDFDocument.load((await fixture().build({year:2026,months:data})).bytes),raw=rawPage(doc,0);
 assert.ok(raw.includes(hex('OR')));assert.ok(!raw.includes(hex('Ortschaftsrat')));assert.ok(raw.includes([0,170,119].map(n=>n/255).join(' ')+' rg'));assert.ok(!raw.includes([134,85,47].map(n=>n/255).join(' ')+' rg'));
});
test('Ein individuelles Kürzel ersetzt den ursprünglichen OR-Eintrag auch im PDF',async()=>{
 const data=months();data[0].days[0].events=[{title:'Rat Sitzung',yearGroups:['or'],yearGroupColors:[{label:'Rat',color:'#00AA77',paletteKey:'or'}]}];
 const doc=await PDFLib.PDFDocument.load((await fixture().build({year:2026,months:data})).bytes),raw=rawPage(doc,0);
 assert.ok(raw.includes(hex('Rat')));assert.ok(!raw.includes(hex('OR')));assert.ok(raw.includes([0,170,119].map(n=>n/255).join(' ')+' rg'));
});
test('Eigene Gruppenfarbe erscheint mit der Gruppenbezeichnung in der PDF-Legende',async()=>{
 const data=months();data[0].days[0].events=[{title:'Übung',yearGroupColors:[{label:'Neue Gruppe',color:'#FF00FF'}],yearGroups:['wasser']}];
 const doc=await PDFLib.PDFDocument.load((await fixture().build({year:2026,months:data})).bytes),raw=rawPage(doc,0);
 assert.ok(raw.includes(hex('Neue Gruppe')));assert.match(raw,/1 0 1 rg/);
});
test('Gerätehaus-PDF verwendet genau zwei A4-Querformatseiten und enthält alle 365 Tage',async()=>{
 const result=await fixture().build({year:2026,months:months(),personal:false}),doc=await PDFLib.PDFDocument.load(result.bytes);let dates=0;
 assert.equal(doc.getPageCount(),2);for(const page of doc.getPages()){assert.ok(Math.abs(page.getWidth()-841.89)<.1);assert.ok(Math.abs(page.getHeight()-595.28)<.1);const raw=page.node.Contents().asArray().map(ref=>Buffer.from(PDFLib.decodePDFRawStream(doc.context.lookup(ref)).decode()).toString('latin1')).join(' ');dates+=[...raw.matchAll(/<([A-F0-9]+)> Tj/g)].filter(m=>/^\d{1,2} Mo$/.test(Buffer.from(m[1],'hex').toString('latin1'))).length;}assert.equal(dates,365);
});
test('A4 lässt Zusatzbeschreibungen weg und druckt Feriennamen nur bei markiertem Ferienbeginn',async()=>{
 const data=months();for(let n=0;n<5;n++){Object.assign(data[0].days[n],{holiday:true,holidays:['Testferien'],compactHolidays:n===0?['Testferien']:[]});}data[0].days[0].events=[{title:'19:00 Uhr · Probe',details:'Nicht im kompakten PDF',note:'Ausführliche Zusatzinformation'}];const result=await fixture().build({year:2026,months:data,personal:false}),doc=await PDFLib.PDFDocument.load(result.bytes);const raw=doc.getPage(0).node.Contents().asArray().map(ref=>Buffer.from(PDFLib.decodePDFRawStream(doc.context.lookup(ref)).decode()).toString('latin1')).join(' ');const hex=s=>Buffer.from(s,'latin1').toString('hex').toUpperCase();
const fontSizeOf=(raw,title)=>{const index=raw.indexOf('<'+hex(title)+'> Tj');assert.ok(index>=0,title);return Number([...raw.slice(Math.max(0,index-240),index).matchAll(/([0-9.]+) Tf/g)].at(-1)?.[1]);};assert.equal(raw.split(hex('Testferien')).length-1,1);assert.ok(!raw.includes(hex('Nicht im kompakten PDF')));assert.ok(!raw.includes(hex('Ausführliche Zusatzinformation')));assert.ok(raw.includes(hex('19:00 · Probe')));
});

test('Fastnacht und Zeitumstellung werden als Hinweise dargestellt; Feriensonntage sind orange',async()=>{
 const data=months();Object.assign(data[0].days[0],{sunday:true,holiday:true,compactHolidays:['Testferien'],observances:['Rosenmontag','Sommerzeit']});
 const doc=await PDFLib.PDFDocument.load((await fixture().build({year:2026,months:data})).bytes),raw=rawPage(doc,0);
 assert.ok(raw.includes(hex('Rosenmontag')));assert.ok(raw.includes(hex('Sommerzeit')));assert.match(raw,/1 0\.8 0\.6 rg/);
});
test('H₂O und Hauptanwendung verwenden dieselben PDF-Maße und Ferienbeschriftungen',async()=>{
 const data=months();for(let n=0;n<5;n++)Object.assign(data[0].days[n],{holiday:true,holidays:['Testferien'],compactHolidays:n===0?['Testferien']:[]});
 for(const personal of [false,true]){
  const result=await fixture().build({year:2026,months:data,personal}),doc=await PDFLib.PDFDocument.load(result.bytes);
  assert.equal(doc.getPageCount(),2);assert.equal(doc.getPage(0).getWidth(),841.89);assert.equal(doc.getPage(0).getHeight(),595.28);
  const raw=doc.getPage(0).node.Contents().asArray().map(ref=>Buffer.from(PDFLib.decodePDFRawStream(doc.context.lookup(ref)).decode()).toString('latin1')).join(' ');
  assert.equal(raw.split(Buffer.from('Testferien','latin1').toString('hex').toUpperCase()).length-1,1);
 }
});

test('Jahres-PDF enthält auch bei alten Modellen weder eigene noch fremde Geburtstage oder Geburtstagslegende',async()=>{
 const data=months();data[5].days[17].events=[{title:'Dein Geburtstag',birthday:true},{title:'Geburtstag Testperson',kind:'birthday'},{title:'Probe Wasser',yearGroups:['wasser']}];
 for(const includeBirthdays of [false,true]){const result=await fixture().build({year:2026,months:data,includeBirthdays}),doc=await PDFLib.PDFDocument.load(result.bytes);for(const i of [0,1]){const raw=rawPage(doc,i);assert.ok(!raw.includes(hex('Geburtstag')));assert.ok(!raw.includes(hex('Dein Geburtstag')));assert.ok(!raw.includes(hex('Geburtstag Testperson')));}assert.ok(rawPage(doc,0).includes(hex('Probe Wasser')));}
});

test('Mehrtagiger INFO-Balken steht durchgehend neben normalen Terminen und erscheint in der Legende',async()=>{
 const data=months();data[8].ranges=[{title:'Brandcontainer',from:'2026-09-13',to:'2026-09-23',first:13,last:23,lane:0},{title:'Kurzinfo',from:'2026-09-29',to:'2026-10-02',first:29,last:30,lane:0}];data[9].ranges=[{title:'Kurzinfo',from:'2026-09-29',to:'2026-10-02',first:1,last:2,lane:0}];data[8].days[18].events=[{title:'Probe Wasser',yearGroups:['wasser']}];
 const doc=await PDFLib.PDFDocument.load((await fixture().build({year:2026,months:data})).bytes),raw=rawPage(doc,1);assert.equal(doc.getPageCount(),2);assert.ok(raw.includes(hex('Brandcontainer')));assert.ok(raw.includes(hex('INFO-Zeitraum')));assert.ok(raw.includes(hex('Probe Wasser')));assert.ok(raw.includes(hex('Kurzinfo')));assert.match(raw,/0\.9607843137254902 0\.803921568627451 0\.39215686274509803 rg/);
});

test('Ausgeblendete feste Gruppen fehlen auch in der PDF-Legende',async()=>{
 const doc=await PDFLib.PDFDocument.load((await fixture().build({year:2026,months:months(),legendColors:{fitness:null,or:null}})).bytes);
 for(let i=0;i<doc.getPageCount();i++){const raw=rawPage(doc,i);assert.ok(!raw.includes(hex('Fitness')));assert.ok(!raw.includes(hex('OR')));assert.ok(raw.includes(hex('Abt. Wasser')));}
});
