/* The camera decodes QR frames locally. A normal camera opens the same check-in URL. */
(function(g){
 'use strict';
 const launch=document.getElementById('memberCheckinButton');
 if(!launch)return;
 const pattern=/^#checkin=([\da-f-]{36}\.\d{1,10}\.[\w-]{43})$/;
 let pendingCode='',active=null;

 function codeFromQr(text){
  try{
   const url=new URL(text);
   if(url.origin!=='https://ffw-wasser.github.io'||url.pathname!=='/home/deckel.html'||url.search||url.username||url.password)return '';
   return pattern.exec(url.hash)?.[1]||'';
  }catch{return '';}
 }
 function readLink(){
  const code=pattern.exec(location.hash)?.[1];
  if(!code)return;
  pendingCode=code;
  history.replaceState(history.state,'',location.pathname+location.search);
 }
 function stopCamera(run){
  cancelAnimationFrame(run.frame);
  run.stream?.getTracks().forEach(track=>track.stop());
  run.stream=null;run.video.srcObject=null;run.video.hidden=true;
 }
 function close(run){
  stopCamera(run);clearTimeout(run.timer);run.controller.abort();
  run.dialog.remove();if(active===run)active=null;
 }
 function panel(){
  if(active)active.dialog.close();
  const dialog=document.createElement('dialog'),title=document.createElement('h2'),video=document.createElement('video');
  const status=document.createElement('p'),done=document.createElement('button'),retry=document.createElement('button');
  const scanner=document.createElement('div');
  scanner.className='portal-checkin-camera';
  scanner.append(video);
  const run={dialog,video,status,retry,controller:new AbortController()};
  active=run;
  dialog.className='portal-checkin-dialog';dialog.setAttribute('aria-labelledby','portal-checkin-title');
  title.id='portal-checkin-title';title.textContent='Check-in am Gerätehaus';
  status.setAttribute('role','status');
  video.autoplay=true;video.muted=true;video.playsInline=true;video.hidden=true;video.setAttribute('aria-hidden','true');
  done.type='button';done.textContent='Schließen';done.onclick=()=>dialog.close();
  retry.type='button';retry.textContent='Scanner erneut laden';retry.hidden=true;retry.onclick=scan;
  dialog.append(title,scanner,status,retry,done);dialog.addEventListener('close',()=>close(run),{once:true});
  document.body.append(dialog);dialog.showModal();return run;
 }
 const open=run=>active===run&&run.dialog.open;
 function message(run,text,state){
  if(!open(run))return;
  run.status.textContent=text;run.status.dataset.state=state||'';
 }
 function outcome(run,state){
  if(state==='recorded')message(run,'Anwesenheit im Gerätehaus erfasst.','success');
  else if(state==='manual')message(run,'Bitte lass deine Anwesenheit im Gerätehaus manuell erfassen.','error');
  else message(run,'Check-in beendet. Bitte den aktuellen QR-Code am Gerätehaus scannen.','error');
 }
 async function submit(run,code){
  stopCamera(run);
  message(run,'Anwesenheit wird im Gerätehaus erfasst …');
  const api=(path,data)=>g.H2OPortal.api('checkin-'+path,data,{signal:AbortSignal.any([run.controller.signal,AbortSignal.timeout(8000)])});
  try{
   const result=await api('submit',{code});
   if(!open(run))return;
   if(result.state!=='pending'){outcome(run,result.state);return;}
   const deadline=Date.now()+25000;
   const check=async()=>{
    if(!open(run))return;
    try{
     const {state}=await api('status',{window:result.window});
     if(!open(run))return;
     if(state!=='pending'){outcome(run,state);return;}
    }catch(error){
     if(!open(run))return;
     if(error.status===401||error.status===403){message(run,error.message,'error');return;}
    }
    if(Date.now()>=deadline){message(run,'Noch keine Bestätigung. Bitte die Anwesenheit im Gerätehaus prüfen lassen.','error');return;}
    run.timer=setTimeout(check,1900);
   };
   run.timer=setTimeout(check,1200);
  }catch(error){
   const text=error.status===401?'Bitte erneut anmelden und den aktuellen Gerätehaus-Code scannen.':error.status?error.message:'Keine Bestätigung erhalten. Bitte im Gerätehaus nachfragen.';
   message(run,text,'error');
  }
 }
 async function scan(){
  const run=panel();message(run,'Kamera wird geöffnet …');
  try{
   // Ask for the camera in the original click, before awaiting the decoder download.
   const camera=navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'}}});
   const decoder=g.H2OHeavyAssets?.qr().then(()=>true,()=>false)??Promise.resolve(typeof g.jsQR==='function');
   const stream=await camera;
   if(!open(run)){stream.getTracks().forEach(track=>track.stop());return;}
   run.stream=stream;run.video.srcObject=stream;run.video.hidden=false;await run.video.play();
   if(!open(run))return;
   message(run,'Scanner wird vorbereitet …');
   const ready=await decoder;
   if(!open(run))return;
   if(!ready){stopCamera(run);message(run,'Scanner konnte nicht geladen werden. Alternativ kannst du den Code mit deiner Handykamera öffnen.','error');run.retry.hidden=false;return;}
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
   if(!ctx||!g.jsQR)throw Error('Scanner nicht verfügbar');
   message(run,'Halte die Kamera auf den QR-Code am Gerätehaus.');
   let previous=0;
   function tick(now){
    if(!open(run))return;
    const video=run.video;
    if(now-previous>200&&video.readyState>=2&&video.videoWidth){
     previous=now;
     const scale=Math.min(1,800/video.videoWidth);
     canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);
     ctx.drawImage(video,0,0,canvas.width,canvas.height);
     const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
     const qr=g.jsQR(pixels.data,canvas.width,canvas.height,{inversionAttempts:'dontInvert'});
     if(qr){
      const code=codeFromQr(qr.data);
      if(code){void submit(run,code);return;}
      message(run,'Bitte den QR-Code am Gerätehaus scannen.','error');
     }
    }
    run.frame=requestAnimationFrame(tick);
   }
   run.frame=requestAnimationFrame(tick);
  }catch{
   if(open(run)){stopCamera(run);message(run,'Kamera nicht verfügbar. Erlaube den Kamerazugriff oder öffne den QR-Code mit deiner Handykamera.','error');}
  }
 }
 function resume(){
  readLink();
  if(!pendingCode||document.hidden)return;
  if(!g.H2OPortal?.hasAccess()){
   if(!g.H2OIdentity?.session()){
    const hint=document.getElementById('identity-message');
    if(hint)hint.textContent='Bitte für den Check-in am Gerätehaus anmelden.';
   }
   return;
  }
  const code=pendingCode;pendingCode='';
  void submit(panel(),code);
 }
 launch.addEventListener('click',scan);
 g.addEventListener('hashchange',readLink);
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&active)active.dialog.close();});
 g.addEventListener('pagehide',()=>{if(active)close(active);});
 g.H2OCheckin={resume};
 // A startup update can forward the original fragment to the newer page.
 if(!g.AppRelease?.pending)readLink();
 else g.AppRelease.ready.then(reloading=>{if(!reloading)readLink();});
})(globalThis);
