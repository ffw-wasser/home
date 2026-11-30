/* Keep a rotating QR code available while the current attendance step is visible. */
(function(g){
 'use strict';
 const panel=document.getElementById('attendanceQrPanel');
 if(!panel)return;
 const byId=id=>document.getElementById(id);
 const canvas=byId('attendanceQrCode'),status=byId('attendanceQrStatus'),retry=byId('attendanceQrRetry');
 const count=byId('attendanceQrCount'),recent=byId('attendanceQrRecent'),names=byId('attendanceQrNames');
 const review=byId('attendanceQrReview'),reviewList=byId('attendanceQrReviewList'),reviewSummary=byId('attendanceQrReviewSummary');
 const request=(action,data)=>g.PortalAdmin.checkin(action,data);
 const context=()=>JSON.stringify([currentOperationId||currentSessionId,sessionType,today(),g.DrinksStore.sourceKey(),g.PortalAdmin.selectedEvent()?.id]);
 const visible=()=>!document.hidden&&typeof homeFlowStage!=='undefined'&&homeFlowStage===2&&!byId('attendanceView').hidden&&(sessionType==='Einsatz'?currentOperationId:currentSessionId);
 const ready=()=>visible()&&oneDriveAdministrationReady();
 let active=null,viewContext='',namesKey='',latestId='';
 const manualReviews=new Map();

 function message(text,canRetry=false){
  if(status.textContent!==text)status.textContent=text;
  retry.hidden=!canRetry;
 }
 function draw(code){
  const qr=qrcode(0,'M');
  qr.addData('https://ffw-wasser.github.io/home/deckel.html#checkin='+code);
  qr.make();
  const size=qr.getModuleCount(),unit=8,quiet=4;
  canvas.width=canvas.height=(size+2*quiet)*unit;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle='#000';
  for(let row=0;row<size;row++)for(let col=0;col<size;col++)if(qr.isDark(row,col))ctx.fillRect((col+quiet)*unit,(row+quiet)*unit,unit,unit);
 }
 function render(){
  if(!viewContext||!ready()||context()!==viewContext)return;
  const checked=todayEntries().filter(entry=>entry.source==='QR-Check-in'&&entry.status==='Anwesend');
  const shown=checked.slice(0,3),key=JSON.stringify(shown.map(({id,displayName,time})=>[id,displayName,time]));
  count.hidden=!checked.length;
  count.textContent=checked.length+' per QR erfasst';
  recent.hidden=!shown.length;
  if(key===namesKey)return;
  namesKey=key;
  names.replaceChildren(...shown.map(({id,displayName,time},index)=>{
   const item=document.createElement('li'),name=document.createElement('span'),clock=document.createElement('span');
   name.textContent=displayName;clock.textContent=time;
   item.append(name,clock);
   if(index===0&&id!==latestId)item.classList.add('is-new');
   return item;
  }));
  latestId=shown[0]?.id||'';
 }
 function reviewTarget(item){
  if(item.entryId)return document.querySelector('[data-edit-entry="'+CSS.escape(item.entryId)+'"]');
  if(item.memberId)return document.querySelector('[data-quick-member="'+CSS.escape(String(item.memberId))+'"]')?.closest('.member-direct-card');
  return null;
 }
 function renderReviews(){
  review.hidden=!manualReviews.size;
  reviewSummary.textContent=manualReviews.size+' manuell prüfen';
  reviewList.replaceChildren(...[...manualReviews.values()].reverse().map(item=>{
   const row=document.createElement('li'),text=document.createElement('span');
   text.textContent=(item.name?item.name+' · ':'')+item.reason;row.append(text);
   if(reviewTarget(item)){
    const button=document.createElement('button');
    button.type='button';button.className='outline-button';button.textContent='Prüfen';
    button.onclick=()=>{
     const target=reviewTarget(item);
     if(!target)return;
     if(target.matches('[data-edit-entry]'))target.click();
     else{
      target.tabIndex=-1;target.focus({preventScroll:true});target.scrollIntoView({block:'center'});
     }
    };
    row.append(button);
   }
   return row;
  }));
 }
 function clearSummary(){
  viewContext='';namesKey='';latestId='';
  names.replaceChildren();count.hidden=true;recent.hidden=true;
  manualReviews.clear();review.open=false;renderReviews();
 }
 function stop(run=active){
  if(!run||active!==run)return;
  active=null;
  clearTimeout(run.timer);clearTimeout(run.hideTimer);canvas.hidden=true;
  const release=()=>run.window&&request('close',{window:run.window,receipts:run.receipts}).catch(()=>{});
  void Promise.resolve(run.inflight).then(release,release);
 }
 function current(run){return active===run&&ready()&&context()===run.context;}
 async function exchange(run,action,data){
  const result=run.inflight=request(action,data);
  try{return await result;}finally{run.inflight=null;}
 }
 async function poll(run){
  if(!current(run)){if(active===run)sync();return;}
  try{
   const result=await exchange(run,'poll',{window:run.window,receipts:run.receipts});
   if(!current(run)){if(active===run)sync();return;}
   run.receipts=[];
   if(sessionType!=='Einsatz'&&g.PortalAdmin.attendanceAudience()?.pending){
    canvas.hidden=true;message('Teilnehmerkreis wird geladen …');
    run.timer=setTimeout(()=>poll(run),2500);return;
   }
   try{
    const {receipts,review:items}=recordQrAttendance(result.requests);
    run.receipts=receipts;
    if(items.length){
     for(const item of items)manualReviews.set(item.memberId??item.receipt,item);
     renderReviews();
    }
   }catch{
    canvas.hidden=true;message('Anwesenheit konnte nicht gespeichert werden. Gerätehaus-Speicher prüfen.');
    run.timer=setTimeout(()=>poll(run),3000);return;
   }
   if(run.code!==result.code){draw(result.code);run.code=result.code;}
   canvas.hidden=false;
   clearTimeout(run.hideTimer);
   run.hideTimer=setTimeout(()=>{canvas.hidden=true;message('Verbindung wird geprüft …');},12000);
   message('Bereit zum Scannen.');
   run.timer=setTimeout(()=>poll(run),2500);
  }catch(error){
   if(!current(run)){if(active===run)sync();return;}
   canvas.hidden=true;
   if(error.status===410){stop(run);sync();return;}
   message('Verbindung wird geprüft …');
   run.timer=setTimeout(()=>poll(run),3000);
  }
 }
 async function open(key){
  const run={context:key,window:null,receipts:[]};
  active=run;message('QR-Code wird geladen …');
  // Set the window before settling so a late response can still be closed.
  run.inflight=request('open',{type:sessionType}).then(result=>{run.window=result.window;});
  try{
   await run.inflight;run.inflight=null;
   if(current(run))void poll(run);
   else if(active===run)sync();
  }catch(error){
   if(active===run){stop(run);message(g.ConnectionStatus?.message(error)||error.message||'QR-Code konnte nicht geladen werden.',true);}
  }
 }
 function sync(){
  if(!ready()){
   stop();
   if(viewContext&&!oneDriveAdministrationReady())clearSummary();
   if(visible())message('Bitte Cloudflare verbinden.');
   return;
  }
  const key=context();
  if(viewContext!==key){clearSummary();viewContext=key;render();}
  if(active?.context===key)return;
  stop();void open(key);
 }
 retry.addEventListener('click',sync);
 document.addEventListener('visibilitychange',sync);
 g.addEventListener('pageshow',sync);
 g.addEventListener('pagehide',()=>stop());
 g.addEventListener('offline',sync);
 g.addEventListener('online',sync);
 g.AttendanceQr={sync,render};
})(globalThis);
