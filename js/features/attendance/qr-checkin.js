/* Display a rotating QR code while the current attendance draft is open. */
(function(g){
 'use strict';
 const button=document.getElementById('attendanceQrButton');
 if(!button)return;
 const dialog=document.getElementById('attendanceQrDialog'),canvas=document.getElementById('attendanceQrCode');
 const status=document.getElementById('attendanceQrStatus'),term=document.getElementById('attendanceQrTerm');
 const request=(action,data)=>g.PortalAdmin.checkin(action,data);
 const context=()=>JSON.stringify([currentOperationId||currentSessionId,sessionType,today(),g.DrinksStore.sourceKey(),g.PortalAdmin.selectedEvent()?.id]);
 const ready=()=>oneDriveAdministrationReady()&&homeFlowStage===2&&!document.getElementById('attendanceView').hidden&&(sessionType==='Einsatz'?currentOperationId:currentSessionId);
 let active=null;

 function draw(code){
  const qr=qrcode(0,'M');
  qr.addData('https://ffw-wasser.github.io/home/deckel.html#checkin='+code);
  qr.make();
  const count=qr.getModuleCount(),unit=8,quiet=4;
  canvas.width=canvas.height=(count+2*quiet)*unit;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle='#000';
  for(let row=0;row<count;row++)for(let col=0;col<count;col++)if(qr.isDark(row,col))ctx.fillRect((col+quiet)*unit,(row+quiet)*unit,unit,unit);
 }

 function stop(run=active){
  if(!run||active!==run)return;
  active=null;
  clearTimeout(run.timer);clearTimeout(run.hideTimer);canvas.hidden=true;
  const release=()=>run.window&&request('close',{window:run.window,receipts:run.receipts}).catch(()=>{});
  void Promise.resolve(run.inflight).then(release,release);
 }
 function current(run){return active===run&&dialog.open&&!document.hidden&&ready()&&context()===run.context;}
 async function exchange(run,action,data){
  const result=run.inflight=request(action,data);
  try{return await result;}finally{run.inflight=null;}
 }
 async function poll(run){
  if(!current(run)){if(dialog.open&&active===run)dialog.close();return;}
  try{
   const result=await exchange(run,'poll',{window:run.window,receipts:run.receipts});
   if(!current(run)){if(dialog.open&&active===run)dialog.close();return;}
   run.receipts=[];
   try{
    run.receipts=recordQrAttendance(result.requests);
   }catch{
    canvas.hidden=true;status.textContent='Anwesenheit konnte nicht gespeichert werden. Gerätehaus-Speicher prüfen.';
    run.timer=setTimeout(()=>poll(run),3000);return;
   }
   if(run.code!==result.code){draw(result.code);run.code=result.code;}
   canvas.hidden=false;
   clearTimeout(run.hideTimer);
   run.hideTimer=setTimeout(()=>{canvas.hidden=true;status.textContent='Verbindung wird geprüft …';},12000);
   if(run.receipts.length){
    run.recorded+=run.receipts.filter(r=>r.state==='recorded').length;
    run.manual+=run.receipts.filter(r=>r.state==='manual').length;
   }
   status.textContent=(run.recorded||run.manual)?[run.recorded+' bestätigt',run.manual&&run.manual+' bitte manuell prüfen'].filter(Boolean).join(' · '):'Bereit zum Scannen.';
   run.timer=setTimeout(()=>poll(run),2500);
  }catch(error){
   if(!current(run)){if(dialog.open&&active===run)dialog.close();return;}
   canvas.hidden=true;
   if(error.status===410){status.textContent=error.message;stop(run);return;}
   status.textContent='Verbindung wird geprüft …';
   run.timer=setTimeout(()=>poll(run),3000);
  }
 }
 async function open(){
  if(!ready())return showToast('Bitte zuerst die Anwesenheit öffnen und Cloudflare verbinden.','error');
  if(dialog.open)return;
  const run={context:context(),window:null,receipts:[],recorded:0,manual:0};
  active=run;canvas.hidden=true;status.textContent='QR-Code wird geladen …';
  term.textContent=(g.PortalAdmin.selectedEvent()?.title||currentClosingTopic||sessionType)+' · '+today();
  if(matchMedia('(min-width: 56rem)').matches)dialog.show();
  else dialog.showModal();
  // Store the window before settling the in-flight operation so cancellation can close it.
  run.inflight=request('open',{type:sessionType}).then(result=>{run.window=result.window;});
  try{
   await run.inflight;run.inflight=null;
   if(current(run))void poll(run);
   else if(dialog.open&&active===run)dialog.close();
  }catch(error){
   if(active===run){status.textContent=error.message;stop(run);}
  }
 }

 button.addEventListener('click',open);
 dialog.addEventListener('close',()=>stop());
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&dialog.open)dialog.close();});
 g.addEventListener('pagehide',()=>stop());
})(globalThis);
