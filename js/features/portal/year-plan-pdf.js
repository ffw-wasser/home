/* Shared A4 annual PDF layout; each authorized view supplies its own events. */
(function(g){
 'use strict';
 async function build({year,months,legendColors}){
  // Annual PDF export never includes birthdays, even with an older planner model.
  months=months.map(month=>({...month,days:month.days.map(day=>({...day,events:(day.events||[]).filter(event=>event.kind!=='birthday'&&event.birthday!==true)}))}));
  const {PDFDocument,StandardFonts,rgb,degrees}=g.PDFLib,pdf=await PDFDocument.create(),regular=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
  const safe=value=>[...String(value||'').replace(/[\r\n\t]+/g,' ').replace(/[–—−]/g,'-')].map(c=>{try{regular.encodeText(c);return c;}catch{return '?';}}).join('');
  function wrap(value,size,width){const lines=[];let line='';for(const word of safe(value).split(/\s+/)){if(!word)continue;if(line&&bold.widthOfTextAtSize(line+' '+word,size)<=width){line+=' '+word;continue;}if(line){lines.push(line);line='';}for(const char of word){if(line&&bold.widthOfTextAtSize(line+char,size)>width){lines.push(line);line='';}line+=char;}}if(line)lines.push(line);return lines;}
  const W=841.89,H=595.28,M=18,gap=5,col=(W-M*2-gap*5)/6,offset=29,top=H-88,ink=rgb(.08,.18,.26),pages=[];
  let condensed=false,bottom=66,available=top-bottom,width=col-offset-4;
  const infoFill=rgb(245/255,205/255,100/255),infoInk=rgb(.27,.21,.07),infoWidth=10;
  const text=(page,value,x,y,size=8,strong=false,color=ink)=>page.drawText(safe(value),{x,y,size,font:strong?bold:regular,color});
  const palette=raw=>{const channels=raw.slice(1).match(/../g).map(v=>parseInt(v,16));return {color:ink,accent:rgb(...channels.map(v=>v/255)),background:rgb(...channels.map(v=>(229.5+v*.1)/255))};};
  const legend=[{label:'Ferien',background:rgb(1,1,.8)},{label:'Sonntag',background:rgb(1,.8,.6)},{label:'Feiertag',background:rgb(.89,.96,.87)},...g.CalendarPresentation.yearLegendStyles(months.flatMap(month=>month.days.flatMap(day=>day.events||[])),false,legendColors).map(group=>({label:group.label,...palette(group.color)})),...(months.some(month=>month.ranges?.length)?[{label:'INFO-Zeitraum',background:infoFill}]:[])];
  const legendSlots=[];let legendX=M+40,legendRow=0;
  for(const entry of legend){const label=entry.label.length>36?entry.label.slice(0,33)+' ...':entry.label,width=regular.widthOfTextAtSize(safe(label),7.5)+(entry.swatches?.length||1)*15+12;if(legendX+width>W-M){legendX=M+40;legendRow++;}if(legendRow>2){legendRow=3;legendSlots.push({label:'Weitere Gruppen im Kalender',x:M+40,row:3,background:rgb(1,1,1)});break;}legendSlots.push({...entry,label,x:legendX,row:legendRow});legendX+=width;}
  bottom=Math.max(bottom,66+legendRow*13);available=top-bottom;
  const clipped=(value,size,width)=>{let s=safe(value);while(s&&bold.widthOfTextAtSize(s+' ...',size)>width)s=s.slice(0,-1);return s+' ...';};
  function rows(month,size){return month.days.map((row,index)=>{const lines=[];for(const holiday of (row.compactHolidays??row.holidays)||[])for(const line of wrap(holiday,6.8,width))lines.push({line,size:6.8,strong:true,color:rgb(.22,.36,.2)});
   for(const label of row.observances||[])for(const line of wrap(label,6.8,width))lines.push({line,size:6.8,strong:true,color:rgb(.39,.30,.20)});
   for(const range of month.ranges||[]){if(range.first===index+1&&range.pdfLabelInDay)for(const line of wrap(range.title+' · bis '+range.to.slice(8,10)+'.'+range.to.slice(5,7)+'.',6.8,width))lines.push({line,size:6.8,strong:true,color:infoInk});}
   for(const event of row.events||[]){const groups=g.CalendarPresentation.yearGroupStyles(event.yearGroups,false,event.yearGroupColors,legendColors),styles=groups.map(group=>palette(group.color)),background=styles.length===1?styles[0].background:rgb(.95,.96,.97);for(const line of wrap(String(event.title||'').replace(/^Ganztägig\s*[·-]\s*/,'').replace(/ Uhr\s*·/,' ·'),size,width))lines.push({line,size,strong:true,color:ink,accents:styles.map(style=>style.accent),background});}
   return {...row,lines};});}
  const height=(row,leading)=>Math.max(11,row.lines.length*leading+4),total=(data,leading)=>data.reduce((sum,row)=>sum+height(row,leading),0);
  for(let half=0;half<2;half++){
   const page=pdf.addPage([W,H]);pages.push(page);page.drawRectangle({x:M,y:H-65,width:W-2*M,height:37,color:rgb(.08,.21,.32)});page.drawRectangle({x:M,y:H-65,width:5,height:37,color:rgb(.75,.06,.09)});text(page,'Jahresprobenplan '+year+' - Feuerwehr Wasser',M+12,H-51,16,true,rgb(1,1,1));
   months.slice(half*6,half*6+6).forEach((month,i)=>{
    const x=M+i*(col+gap);page.drawRectangle({x,y:top+3,width:col,height:20,color:rgb(.68,.06,.09)});text(page,month.title,x+5,top+9,10,true,rgb(1,1,1));
    const ranges=(month.ranges||[]).filter(range=>Number.isInteger(range.first)&&Number.isInteger(range.last)&&range.first>=1&&range.last<=month.days.length&&range.first<=range.last&&Number.isInteger(range.lane)&&range.lane>=-1&&range.lane<3&&typeof range.title==='string'&&typeof range.to==='string').map(range=>({...range,pdfLabelInDay:range.lane<0||bold.widthOfTextAtSize(safe(range.title),6.8)>(range.last-range.first+1)*11-4}));
    month={...month,ranges};
    const lanes=Math.max(0,...ranges.map(range=>range.lane+1)),reserve=lanes*infoWidth;
    width=col-offset-4-reserve;
    let leading=9,data=rows(month,8);if(month.days.some(row=>row.events?.some(event=>event.details||event.note)))condensed=true;
    if(total(data,leading)>available){data=rows(month,7.6);leading=8.4;condensed=true;}
    if(total(data,leading)>available){
     // A fixed two-page overview stays legible even for excessive source data.
     // Explicit markers point to the complete authorized calendar instead of hiding truncation.
     const full=data.map(r=>r.lines),caps=full.map(lines=>Math.min(1,lines.length));const capped=()=>data.map((r,n)=>({...r,lines:full[n].slice(0,caps[n])}));data=capped();let changed=true;while(changed){changed=false;for(let n=0;n<caps.length;n++){if(caps[n]>=full[n].length)continue;caps[n]++;const next=capped();if(total(next,leading)<=available){data=next;changed=true;}else caps[n]--;}}
     data=data.map((r,n)=>{if(caps[n]>=full[n].length)return r;const lines=[...r.lines],last=lines.at(-1);if(last){const many=(r.events||[]).length>caps[n];lines[lines.length-1]={...last,line:many?(r.events.length+' Termine - im Kalender'):clipped(last.line,last.size,width),size:many?7:last.size};}return {...r,lines};});condensed=true;
    }
    if((month.days||[]).some(r=>(r.events||[]).some(e=>(e.note||'').length>100)))condensed=true;
    const extra=Math.max(0,(available-total(data,leading))/Math.max(1,data.length));let y=top;const rowEdges=[top];
    for(const row of data){const h=height(row,leading)+extra,bg=row.sunday?rgb(1,.8,.6):row.holiday?rgb(1,1,.8):row.publicHoliday?rgb(.89,.96,.87):rgb(1,1,1);page.drawRectangle({x,y:y-h,width:col,height:h,color:bg,borderColor:rgb(.79,.84,.87),borderWidth:.4});text(page,row.date,x+3,y-9,6.8,true);row.lines.forEach((line,n)=>{if(line.background){page.drawRectangle({x:x+offset-3,y:y-12-n*leading,width:col-offset+2-reserve,height:leading,color:line.background});line.accents.forEach((accent,i)=>page.drawRectangle({x:x+offset-3,y:y-12-n*leading+i*leading/line.accents.length,width:2,height:leading/line.accents.length,color:accent}));}text(page,line.line,x+offset,y-9-n*leading,line.size,line.strong,line.color);});y-=h;rowEdges.push(y);}
    for(const range of ranges.filter(range=>range.lane>=0)){
     const left=x+col-reserve+range.lane*infoWidth,upper=rowEdges[range.first-1],lower=rowEdges[range.last],span=upper-lower;
     page.drawRectangle({x:left+.5,y:lower+.3,width:infoWidth-1,height:span-.6,color:infoFill,borderColor:rgb(.73,.58,.23),borderWidth:.4});
     if(!range.pdfLabelInDay){
      const size=6.8,label=safe(range.title),labelWidth=bold.widthOfTextAtSize(label,size);
      page.drawText(label,{x:left+infoWidth/2+size*.34,y:lower+(span-labelWidth)/2,size,font:bold,color:infoInk,rotate:degrees(90)});
     }
    }
   });
  }
  pages.forEach((page,i)=>{
   const topY=48+legendRow*13;text(page,'Farben:',M,topY,7.5,true);
   for(const entry of legendSlots){const y=topY-entry.row*13,swatches=entry.swatches||[entry];swatches.forEach((swatch,n)=>{const x=entry.x+n*15;page.drawRectangle({x,y:y-1,width:12,height:8,color:swatch.background,borderColor:rgb(.65,.7,.74),borderWidth:.4});if(swatch.color)page.drawRectangle({x,y:y-1,width:3,height:8,color:swatch.accent||swatch.color});});text(page,entry.label,entry.x+swatches.length*15+1,y,7.5);}
   text(page,'DIN A4 quer · Alle Tage · Zusatzangaben und umfangreiche Tage: vollständige Angaben im Kalender.',M,18,6.8);text(page,'Seite '+(i+1)+' / 2',W-78,18,7);
  });pdf.setTitle('Jahresprobenplan '+year);pdf.setAuthor('Feuerwehr Wasser');return {bytes:await pdf.save(),pageCount:2,condensed};
 }
 let dialog,host,status,previous,next,counter,link,download,retry,viewer,url='',bytes=null,pageCount=0,current=1,generation=0,notice='',valid=()=>false,onClose=null;
 const node=(tag,label)=>{const n=document.createElement(tag);if(label)n.textContent=label;return n;};
 function clear(){onClose=null;notice='';generation++;viewer?.destroy();viewer=null;bytes=null;if(url)URL.revokeObjectURL(url);url='';link?.removeAttribute('href');download?.removeAttribute('href');if(retry){retry.hidden=true;retry.onclick=null;}if(dialog?.open)dialog.close();}
 function dismiss(){const callback=onClose;clear();callback?.();}
 async function showPage(pageNumber){
  if(!valid()){clear();return;}
  const epoch=generation;current=pageNumber;viewer?.destroy();counter.textContent='Seite '+current+' / '+pageCount;previous.disabled=current===1;next.disabled=current===pageCount;
  status.textContent=notice+'Mit zwei Fingern zoomen und mit einem Finger verschieben.';
  try{viewer=g.PlanZoom.create(host,bytes,{pageNumber:current,label:'Jahresprobenplan'});await viewer.ready;}catch{if(epoch===generation)status.textContent='Vorschau nicht verfügbar. Bitte „PDF öffnen“ wählen.';}
 }
 function init(){
  if(dialog)return;
  dialog=node('dialog');dialog.className='year-plan-pdf-dialog';dialog.id='year-plan-pdf-dialog';dialog.setAttribute('aria-label','Jahresplan als PDF');
  const header=node('div'),title=node('h2','Jahresplan als PDF'),close=node('button','Schließen');header.className='year-plan-pdf-actions';close.type='button';close.onclick=dismiss;header.append(title,close);
  const actions=node('div');actions.className='year-plan-pdf-actions';previous=node('button','←');previous.type='button';previous.setAttribute('aria-label','Vorherige PDF-Seite');next=node('button','→');next.type='button';next.setAttribute('aria-label','Nächste PDF-Seite');counter=node('span');counter.setAttribute('aria-live','polite');link=node('a','PDF öffnen ↗');link.target='_blank';link.rel='noopener noreferrer';download=node('a','Speichern');actions.append(previous,counter,next,link,download);
  previous.onclick=()=>showPage(current-1);next.onclick=()=>showPage(current+1);status=node('p');status.setAttribute('role','status');retry=node('button','PDF erneut erstellen');retry.type='button';retry.hidden=true;host=node('div');host.className='plan-zoom year-plan-pdf-map';
  dialog.append(header,actions,status,retry,host);document.body.append(dialog);dialog.addEventListener('close',()=>{if(!dialog.open&&(url||bytes||onClose))dismiss();});dialog.addEventListener('cancel',event=>{event.preventDefault();dismiss();});g.addEventListener('pagehide',clear);
 }
 async function open(model){
  clear();init();valid=model.isCurrent;if(!valid())return;onClose=model.onClose||null;const epoch=generation;
  link.hidden=download.hidden=true;previous.disabled=next.disabled=true;counter.textContent='';status.textContent='PDF wird erstellt …';dialog.showModal();
  try{if(!g.PDFLib?.PDFDocument)await g.H2OHeavyAssets?.pdf();if(epoch!==generation)return;if(!valid()){clear();return;}
   const result=await build(model);if(epoch!==generation)return;if(!valid()){clear();return;}
   notice=result.condensed?'Zwei-Seiten-Übersicht: Zusatzangaben teilweise gekürzt. Vollständig in der Kalenderansicht. ':'';bytes=result.bytes;pageCount=result.pageCount;url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));link.href=download.href=url;download.download='Jahresprobenplan-'+model.year+'.pdf';link.hidden=download.hidden=false;await showPage(1);
  }catch{if(epoch===generation){status.textContent='PDF konnte nicht erstellt werden. Bitte erneut versuchen.';retry.onclick=()=>open(model);retry.hidden=false;}}
 }
 g.YearPlanPdf={build,open,clear};
})(globalThis);
