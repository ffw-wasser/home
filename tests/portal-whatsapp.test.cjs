const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('js/features/portal/portal-member.js','utf8'),context=vm.createContext({Intl,Date,Number,encodeURIComponent});
vm.runInContext(source.slice(source.indexOf(' function whatsappTermLink('),source.indexOf(' function paint(')),context);
test('WhatsApp teilt Berliner Terminzeit und öffentlichen Link ohne persönliche Zugänge',()=>{
 const event={id:'a'.repeat(43),title:'Probe: Funk & Atemschutz',start:Date.UTC(2026,10,20,18,30),location:'GH Wasser',token:'secret-token',alias:'private-person',status:'excused',subscriptionUrl:'https://example.test/secret'};
 const url=new URL(context.whatsappTermLink(event)),text=url.searchParams.get('text');assert.equal(url.origin,'https://wa.me');assert.equal(text,'📅 *Probe: Funk & Atemschutz* · 20.11., 19:30 Uhr\nNoch nicht abgestimmt? Bitte hier antworten. 👇\nhttps://ffw-wasser.github.io/home/termin.html?event='+event.id+'&v=2');assert.doesNotMatch(text,/secret|private-person|excused|GH Wasser/);
});
test('Ganze Stunden, Berliner Tagesgrenze und kompakter Text',()=>{
 const event={id:'a'.repeat(43),title:'Brezelwürfeln',start:Date.UTC(2026,11,31,13)};
 const text=new URL(context.whatsappTermLink(event)).searchParams.get('text');
 assert.equal(text.split('\n').length,3);assert.match(text,/31\.12\., 14 Uhr/);
 assert.equal(new URL(text.split('\n').at(-1)).searchParams.get('event'),event.id);
 assert.match(new URL(context.whatsappTermLink({...event,start:Date.UTC(2026,11,31,23)})).searchParams.get('text'),/01\.01\., 00 Uhr/);
});
test('Ganztägige Termine enthalten keine erfundene Uhrzeit; ungültige Links werden abgelehnt',()=>{
 const event={id:'b'.repeat(43),start:Date.UTC(2026,10,20),allDay:true};const text=new URL(context.whatsappTermLink(event)).searchParams.get('text');assert.match(text,/^📅 \*Termin\* · 20\.11\., ganztägig\nNoch nicht abgestimmt\?/);assert.doesNotMatch(text,/Uhr/);assert.throws(()=>context.whatsappTermLink({...event,id:'?token=secret'}));
});
test('Teilen erscheint erst in geladener Rückmeldungsübersicht und ausschließlich für GF',async()=>{
 class Element{constructor(tag,text){this.tag=tag;this.textContent=text;this.children=[];this.dataset={};}append(...children){this.children.push(...children);}prepend(child){this.children.unshift(child);}replaceChildren(...children){this.children=children;}setAttribute(){}addEventListener(){}showModal(){this.open=true;}}
 for(const [leader,fitnessTrainer,allowed] of [[true,false,true],[false,false,false],[false,true,false],[true,true,false]]){
  const opened=[];
  const c=vm.createContext({Intl,Date,Number,encodeURIComponent,g:{open:(...args)=>opened.push(args)},date:()=> 'Freitag · 19:30 Uhr',generation:1,latestResult:{leader,fitnessTrainer},overviewDialog:null,overviewRequest:0,node:(tag,text)=>new Element(tag,text),document:{body:new Element('body'),createElementNS:(_,tag)=>new Element(tag)},api:async()=>({members:[],event:{id:'a'.repeat(43),title:'Probe',start:Date.now()+86400000}})});
  vm.runInContext(source.slice(source.indexOf(' function whatsappTermLink('),source.indexOf(' function paint(')),c);
  vm.runInContext(source.slice(source.indexOf(' function calendarDay('),source.indexOf(' function agendaStatus(')),c);
  vm.runInContext(source.slice(source.indexOf(' function closeOverview('),source.indexOf(' function responseBadge(')),c);
  await c.showOverview({id:'a'.repeat(43),title:'Probe',start:Date.now()+86400000});
  function find(n){return n.className==='portal-whatsapp-share'?n:n.children.map(find).find(Boolean);}
  const share=find(c.overviewDialog);assert.equal(Boolean(share),allowed);assert.equal(opened.length,0);
  const hasManualReminder=n=>n.textContent==='Erinnerung abschicken'||n.className?.includes('portal-overview-remind')||n.children.some(hasManualReminder);assert.equal(hasManualReminder(c.overviewDialog),false);
  if(share){share.onclick();assert.equal(opened.length,1);const [link,target,features]=opened[0];assert.equal(target,'_blank');assert.equal(features,'noopener,noreferrer');assert.match(new URL(link).searchParams.get('text'),/Noch nicht abgestimmt\? Bitte hier antworten\./);}
 }
 assert.doesNotMatch(source.slice(source.indexOf(' function paint('),source.indexOf(' function updateReplyCard(')),/whatsappShareButton|portal-whatsapp-share/);
});

test('Statische WhatsApp-Vorschau enthält nur allgemeine öffentliche H₂O-Daten und gültiges Bild',()=>{
 const head=fs.readFileSync('termin.html','utf8').split('</head>')[0];
 const tags=Object.fromEntries(Array.from(head.matchAll(/<meta property="(og:[^"]+)" content="([^"]*)">/g),m=>[m[1],m[2]]));
 assert.equal(tags['og:title'],'H₂O · Jetzt abstimmen');
 assert.equal(tags['og:description'],undefined,'Kein redundanter Vorschautext');
 assert.equal(tags['og:image'],'https://ffw-wasser.github.io/home/assets/drinks/h2o-terminrueckmeldung-v2.jpg');
 assert.equal(tags['og:image:type'],'image/jpeg');assert.equal(tags['og:image:width'],'256');assert.equal(tags['og:image:height'],'256');
 assert.equal(tags['og:url'],undefined,'Die Vorschau darf den individuellen Terminlink nicht auf eine feste URL umbiegen');
 assert.doesNotMatch(JSON.stringify(tags),/event=|token=|alias=|memberId/);
 const jpeg=fs.readFileSync('assets/drinks/h2o-terminrueckmeldung-v2.jpg');assert.equal(jpeg.readUInt16BE(0),0xffd8);assert.ok(jpeg.length<300000);
 let at=2,found=false;while(at<jpeg.length-9){assert.equal(jpeg[at],0xff);const marker=jpeg[at+1],length=jpeg.readUInt16BE(at+2);if(marker===0xc0){assert.equal(jpeg.readUInt16BE(at+5),256);assert.equal(jpeg.readUInt16BE(at+7),256);found=true;break;}at+=length+2;}assert.ok(found,'Bildabmessungen aus JPEG müssen mit OG übereinstimmen');
});
