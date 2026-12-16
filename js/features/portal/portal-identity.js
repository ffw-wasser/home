/* One portal identity shared with termin.html. No biometric data or private keys. */
(function(g){
 'use strict';
 const ORIGIN='https://feuerwehr-wasser-deckel-push.522dn4fc5f.workers.dev',STORAGE='h2o-portal-identity-v1';
 let current=null,record=null,busy=false,initialized=false,pendingSetup='';
 // Retired confirmation links contain a former one-use secret: erase it without enrolling an address.
 {const url=new URL(location.href);if(url.searchParams.has('calendarConfirm')){url.searchParams.delete('calendarConfirm');history.replaceState(null,'',url.pathname+url.search+url.hash);}}
 function takeSetupCode(){const m=/^#setup=([\w-]{43})$/.exec(location.hash);if(m||/(?:^#|&)[rak]=/.test(location.hash))history.replaceState(null,'',location.pathname+location.search);return m?.[1]||'';}
 let setupCode=takeSetupCode();
 let invitationCode=takeInvitationCode();
 function takeInvitationCode(){
  const m=/^#einladung=([\w-]{43})$/.exec(location.hash);
  // Keep the link intact only in the in-app browser so its menu can open it in Safari/Chrome.
  if(m&&!g.DeckelInstall?.profile()?.embedded)history.replaceState(null,'',location.pathname+location.search);
  return m?.[1]||'';
 }
 function read({allowExpired=false}={}){try{const s=JSON.parse(localStorage.getItem(STORAGE));return s?.scope==='portal'&&/^[\w-]{43}$/.test(s.token)&&/^[a-f0-9]{32}$/.test(s.alias)&&(allowExpired||s.expiresAt>Date.now())?s:null;}catch{return null;}}
 function save(s){for(const id of ['login-password','new-password','repeat-password','confirm-password','change-password'])if(el(id))el(id).value='';if(s){localStorage.setItem(STORAGE,JSON.stringify(s));localStorage.setItem('h2o-portal-identity-mode','1');}else{localStorage.removeItem(STORAGE);g.H2OPortal?.clear();}current=s;record=null;el('list')?.replaceChildren();setMemberName('');}
 async function post(path,data={},token=current?.token||read()?.token){
  const response=await fetch(ORIGIN+'/portal/passkey/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(data),cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(20000)});
  const value=await response.json();if(!response.ok)throw Object.assign(Error(value.error||'Anmeldung nicht bestätigt.'),{status:response.status});return value;
 }
 async function prepare(){
  current=read();record=null;
  if(!current)return null;
  const expected=current,stored=()=>read({allowExpired:true}),stillCurrent=()=>current?.token===expected.token&&stored()?.token===expected.token;
  try{
   const value=await post('session',document.hidden?{}:{renew:true},expected.token);
   if(!stillCurrent())return record;
   if(value.alias!==expected.alias||value.revision!==expected.revision||!/^[a-f0-9]{64}$/.test(value.key)||!Number.isSafeInteger(value.expiresAt)||value.expiresAt<=Date.now())throw Error('Mitgliederzuordnung nicht bestätigt.');
   const latest=stored();
   current={...latest,expiresAt:Math.max(latest.expiresAt,value.expiresAt)};
   if(current.expiresAt!==latest.expiresAt)localStorage.setItem(STORAGE,JSON.stringify(current));
   record={version:1,alias:value.alias,key:value.key};paint();return record;
  }
  catch(e){if(!stillCurrent())return record;if(e.status===401||e.status===403){save(null);if(initialized)g.H2OOnboarding?.init(!!setupCode,true,invitationCode);}paint();throw e;}
 }
 function supported(){if(!g.H2OPasskeys?.browserSupportsWebAuthn())throw Error('Bitte in Safari oder Chrome öffnen. Bitte den normalen Browser verwenden.');}
 async function login(code,confirmation){
  const expected=current||read();
  if(!code&&expected?.method==='password'){const input=el('confirm-password'),password=confirmation??input?.value??'';if(input)input.value='';if(!password)throw Error('Bitte unter Konto dein aktuelles Passwort zur Bestätigung eingeben.');return accept(await post('password/confirm',{password}));}
  supported();const request=await post('portal/login/options',{},null),response=await g.H2OPasskeys.startAuthentication({optionsJSON:request.options});
  const value=await post('portal/login/verify',{id:request.id,response,...(code?{code}:{})});
  if(value.scope!=='portal'||!/^[\w-]{43}$/.test(value.token)||!/^[a-f0-9]{32}$/.test(value.alias)||value.expiresAt<=Date.now())throw Error('Anmeldung nicht bestätigt.');
  if(expected&&expected.alias!==value.alias)throw Error('Ein anderer Passkey wurde ausgewählt. Bitte den Passkey des angemeldeten Mitglieds wählen oder zuerst abmelden.');
  return accept(value);
 }
 async function accept(value){
  if(value.scope!=='portal'||!/^[\w-]{43}$/.test(value.token)||!/^[a-f0-9]{32}$/.test(value.alias)||value.expiresAt<=Date.now())throw Error('Anmeldung nicht bestätigt.');
  const expected=current||read();if(expected&&expected.alias!==value.alias)throw Error('Bitte vor einem Mitgliederwechsel zuerst abmelden.');
  save(value);await prepare();if(location.pathname.endsWith('/deckel.html'))history.replaceState(null,'',location.pathname+location.search);return value;
 }
 async function loginPassword(username,password){return accept(await post('password/login',{username,password}));}
 async function register(code){
  supported();const data=code?{code}:{};
  const request=await post('enroll/options',data),response=await g.H2OPasskeys.startRegistration({optionsJSON:request.options});
  return post('enroll/verify',{...data,id:request.id,response});
 }
 const el=id=>document.getElementById('identity-'+id);
 function setPortalVisible(visible){const panel=el('panel'),target=el(visible?'security-slot':'entry');if(panel&&target&&panel.parentElement!==target){target.append(panel);el('account').open=!visible||!(current&&record);}const install=document.getElementById('installSection');if(install&&target&&install.parentElement!==target)target.append(install);g.DeckelInstall?.refresh();}
 function setMemberName(name){for(const id of ['identity-member','portal-member-name']){const member=document.getElementById(id);if(member){member.textContent=name?'Angemeldet als '+name:'';member.hidden=!name;}}}
 function paint(){
  if(!el('state'))return;
  g.H2OOnboarding?.refresh();
  const signedIn=!!(current&&record);
  el('state').textContent=signedIn?(current.method==='password'?'Mit Passwort angemeldet':'Mit Passkey angemeldet'):'Persönlich anmelden';
  el('state').dataset.active=String(signedIn);
  for(const id of ['login','intro','setup','password-login-form'])el(id).hidden=signedIn;
  for(const id of ['logout','devices','revoke-sessions','session-actions','passkeys-heading'])el(id).hidden=!signedIn;
  el('password-confirmation').hidden=el('password-change-confirmation').hidden=!(signedIn&&current.method==='password');
  el('password-settings-title').textContent=signedIn?'Passwort einrichten oder ändern':'Zugang mit Passwort einrichten';
  const guided=document.getElementById('h2o-onboarding')?.open===true;
  el('register').textContent=signedIn?'Weiteren Passkey hinzufügen':guided?'Zugang einrichten':'Passkey einrichten';
  el('login').textContent=guided?'Anmelden':'Mit Passkey anmelden';
  if(signedIn){el('setup').open=false;el('code').value='';}
  else{setMemberName('');el('list').replaceChildren();}
  if(el('delete-account-section'))el('delete-account-section').hidden=!signedIn;
  calendarSettings();document.getElementById('identity-calendar-settings')?.load?.();
 }
 async function run(action){if(busy)return;if(g.PortalEvidenceEditor?.hasUnsaved?.())return void(el('message').textContent='Bitte die Nachweiseingabe zuerst speichern oder abbrechen.');if(g.DeckelActions?.hasUnsaved?.())return void(el('message').textContent='Bitte zuerst offene Getränkeeingaben abschließen.');busy=true;try{el('message').textContent='Bitte am Gerät bestätigen …';await action();paint();}catch(e){el('message').textContent=e.name==='NotAllowedError'?'Abgebrochen oder kein passender Passkey verfügbar. Bitte erneut versuchen oder die Verwaltung um eine Freigabe bitten.':e.message;}finally{busy=false;applySetupLink();}}
 async function devices(){const value=await post('devices');el('list').replaceChildren();for(const [i,key] of value.keys.entries()){const row=document.createElement('p');row.textContent='Passkey '+(i+1)+(key.current?' · aktuell verwendet':'');if(!key.current){const button=document.createElement('button');button.type='button';button.textContent='Sperren';button.onclick=()=>run(async()=>{await login();await post('remove',{credential:key.id});await devices();el('message').textContent='Passkey und zugehörige Sitzungen gesperrt.';await g.DeckelReload?.();});row.append(' ',button);}el('list').append(row);}}
 function calendarSettings(){
  const host=document.getElementById('more-security');if(!host||document.getElementById('identity-calendar-settings'))return;
  const section=document.createElement('section');section.id='identity-calendar-settings';section.className='portal-setting';
  const heading=document.createElement('h3');heading.textContent='Meine Feuerwehrtermine';
  const intro=document.createElement('p');intro.textContent='Dein persönliches Abo enthält nur die kommenden Termine, die dir in H₂O angezeigt werden.';
  const cleanup=document.createElement('details');cleanup.id='identity-calendar-cleanup';
  const cleanupTitle=document.createElement('summary');cleanupTitle.textContent='Altes H₂O-Abo auf iPhone/iPad entfernen';
  const cleanupIntro=document.createElement('p');cleanupIntro.textContent='Nach einer Sperrung, Wiederherstellung oder einem Link-Reset kann das alte Abo in deiner Kalender-App stehen bleiben. Entferne es dort, bevor du den neuen Link abonnierst.';
  const cleanupSteps=document.createElement('ol');for(const text of ['Apple Kalender öffnen und auf „Kalender“ tippen.','Neben dem bisherigen H₂O-Kalender auf ⓘ tippen.','„Abo beenden“ oder „Kalender löschen“ wählen und bestätigen.']){const li=document.createElement('li');li.textContent=text;cleanupSteps.append(li);}
  const cleanupNote=document.createElement('p');cleanupNote.textContent='Die Webseite kann das Abo nicht auf deinem Gerät löschen. Nur den bisherigen H₂O-Kalender entfernen. Eine normale erneute Anmeldung ändert deinen Abo-Link nicht.';
  cleanup.append(cleanupTitle,cleanupIntro,cleanupSteps,cleanupNote);
  const subscribe=document.createElement('details'),summary=document.createElement('summary');subscribe.id='identity-calendar-subscribe';summary.textContent='Feuerwehrkalender abonnieren';subscribe.hidden=true;subscribe.append(summary);
  const apple=document.createElement('a');apple.className='button secondary';apple.textContent='In Apple Kalender abonnieren';apple.referrerPolicy='no-referrer';
  const google=document.createElement('a');google.className='button secondary';google.textContent='In Google Kalender abonnieren';google.target='_blank';google.rel='noopener noreferrer';google.referrerPolicy='no-referrer';
  const copy=document.createElement('button');copy.type='button';copy.className='secondary';copy.textContent='Abo-Link kopieren';
  const help=document.createElement('p');help.textContent='Schon ein H₂O-Abo vorhanden? Vor einem neuen Abo das bisherige entfernen – die Anleitung steht oben. Dann einmal in deiner Kalender-App bestätigen. Google bei Bedarf am Computer: Weitere Kalender → + → Per URL.';
  const address=document.createElement('input');address.type='url';address.readOnly=true;address.hidden=true;address.setAttribute('aria-label','Persönlicher Kalender-Abo-Link');
  const note=document.createElement('p');note.textContent='Persönlicher Link – nicht weitergeben. Jeder Termin enthält „H₂O-Rückmeldung“ zur Zu- und Absage.';
  const reset=document.createElement('button');reset.type='button';reset.className='secondary';reset.textContent='Persönlichen Abo-Link zurücksetzen';
  subscribe.append(apple,google,copy,help,address,note,reset);
  const state=document.createElement('p');state.setAttribute('role','status');state.textContent='Kalenderabo wird geladen …';
  const retry=document.createElement('button');retry.type='button';retry.className='secondary';retry.textContent='Kalenderabo erneut laden';retry.hidden=true;
  const feedback=document.createElement('p');feedback.setAttribute('role','status');let owner='',loading=false,version=0,subscriptionUrl='';
  function clearSubscription(){subscriptionUrl='';subscribe.hidden=true;subscribe.open=false;apple.removeAttribute('href');google.removeAttribute('href');address.value='';address.hidden=true;}
  function setSubscription({subscriptionUrl:value,calendarLastFetchedAt}){
   if(value!==subscriptionUrl)clearSubscription();
   if(!value){state.textContent='Der Feuerwehrkalender ist noch nicht hinterlegt. Bitte die Verwaltung ansprechen.';return;}
   const url=new URL(value);if(url.origin!==ORIGIN||!/^\/calendar\/member\/[A-Za-z0-9_-]{43}\.ics$/.test(url.pathname)||url.search||url.hash||url.username||url.password)throw Error('Der Kalender-Abo-Link ist ungültig. Bitte die Verwaltung ansprechen.');
   subscriptionUrl=url.href;apple.href=url.href.replace(/^https:/,'webcal:');
   // Subscribe to the personal read-only feed; the master Google calendar stays private to configuration.
   google.href='https://calendar.google.com/calendar/r?cid='+encodeURIComponent(subscriptionUrl);
   address.value=subscriptionUrl;subscribe.hidden=false;
   const fetched=Number.isFinite(calendarLastFetchedAt);
   summary.textContent=fetched?'Feuerwehrkalender verwalten':'Feuerwehrkalender abonnieren';
   state.textContent=fetched
    ?'Kalender zuletzt abgerufen: '+new Intl.DateTimeFormat('de-DE',{dateStyle:'short',timeStyle:'short'}).format(calendarLastFetchedAt)+' Uhr.'
    :'Kalenderabruf noch nicht erkannt. Nach der Einrichtung kann es etwas dauern.';
  }
  async function request(data={}){const session=g.H2OIdentity?.session();if(!session||!g.H2OIdentity?.credentials())throw Error('Bitte zuerst persönlich anmelden.');const response=await fetch(ORIGIN+'/portal/calendar-subscription',{method:'POST',headers:{Authorization:'Bearer '+session.token,'Content-Type':'application/json'},body:JSON.stringify({alias:session.alias,revision:session.revision,...data}),cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(20000)});const value=await response.json();if(!response.ok)throw Error(value.error||'Kalenderstatus nicht bestätigt.');return value;}
  const accountKey=()=>current&&record?current.alias+':'+current.revision:'';
  section.load=async force=>{
   const key=accountKey();section.hidden=!key;
   if(!key||owner!==key){owner='';clearSubscription();feedback.textContent='';}
   if(!key||loading||reset.disabled||owner===key&&!force)return;
   loading=true;retry.hidden=true;reset.disabled=true;
   if(!subscriptionUrl)state.textContent='Kalenderabo wird geladen …';
   try{
    const value=await request();if(accountKey()!==key)return;
    if(value.subscriptionUrl!==subscriptionUrl)feedback.textContent='';
    setSubscription(value);version=value.version;owner=key;
   }catch(e){if(accountKey()===key){clearSubscription();state.textContent=e.message;retry.hidden=false;}}
   finally{loading=false;reset.disabled=false;}
  };
  reset.onclick=async()=>{if(!confirm('Persönlichen Abo-Link zurücksetzen? Der bisherige Link wird ungültig. Danach zuerst das alte H₂O-Abo in deiner Kalender-App entfernen, dann den neuen Link abonnieren. Bereits gespeicherte Kalenderdaten werden dadurch nicht vom Gerät gelöscht.'))return;const key=accountKey();reset.disabled=true;try{const value=await request({reset:true,expectedVersion:version});if(accountKey()!==key)return;setSubscription(value);version=value.version;cleanup.open=true;feedback.textContent='Neuer Abo-Link erstellt. Bitte zuerst das bisherige H₂O-Abo entfernen, danach neu abonnieren.';}catch(e){feedback.textContent=e.message;}finally{reset.disabled=false;}};
  retry.onclick=()=>section.load(true);
  copy.onclick=async()=>{if(!subscriptionUrl)return;try{await navigator.clipboard.writeText(subscriptionUrl);address.hidden=true;feedback.textContent='Abo-Link kopiert. In deiner Kalender-App als Kalenderabonnement hinzufügen.';}catch{address.hidden=false;address.focus();address.select();feedback.textContent='Bitte den markierten Abo-Link kopieren und in deiner Kalender-App als Kalenderabonnement hinzufügen.';}};
  section.append(heading,intro,state,cleanup,subscribe,retry,feedback);host.insertBefore(section,host.querySelector('.portal-notification-settings'));
  g.addEventListener('portal-pagechange',event=>{if(event.detail?.page==='more-security')section.load(true);});
  const refreshOnReturn=()=>{if(!document.hidden&&!host.closest('[hidden]'))section.load(true);};
  document.addEventListener('visibilitychange',refreshOnReturn);
  g.addEventListener('focus',refreshOnReturn);
  g.addEventListener('pageshow',event=>{if(event.persisted)refreshOnReturn();});
 }
 function releaseCode(value){
  if(typeof value!=='string')return '';
  const text=value.trim();if(/^[\w-]{43}$/.test(text))return text;
  try{const url=new URL(text);if(url.origin!=='https://ffw-wasser.github.io'||url.pathname!=='/home/deckel.html'||url.search||url.username||url.password)return '';return /^#setup=([\w-]{43})$/.exec(url.hash)?.[1]||'';}catch{return '';}
 }
 async function scanRelease(){
  if(document.getElementById('identity-release-scanner')||busy)return;
  const dialog=document.createElement('dialog');dialog.id='identity-release-scanner';dialog.className='identity-release-scanner';dialog.setAttribute('aria-labelledby','identity-release-scan-title');
  const heading=document.createElement('h2');heading.id='identity-release-scan-title';heading.textContent='Freigabe scannen';
  const video=document.createElement('video');video.autoplay=true;video.muted=true;video.playsInline=true;video.setAttribute('aria-label','Kamerabild zum Scannen der Freigabe');
  const status=document.createElement('p');status.setAttribute('role','status');status.textContent='Kamera wird geöffnet …';
  const cancel=document.createElement('button'),retry=document.createElement('button');cancel.type='button';cancel.textContent='Abbrechen';retry.type='button';retry.textContent='Scanner erneut laden';retry.hidden=true;dialog.append(heading,video,status,retry,cancel);document.body.append(dialog);
  let stream,frame=0,closed=false,previous=0;
  const stop=()=>{if(closed)return;closed=true;cancelAnimationFrame(frame);stream?.getTracks().forEach(track=>track.stop());video.srcObject=null;g.removeEventListener('pagehide',close);document.removeEventListener('visibilitychange',hidden);};
  const close=()=>{stop();if(dialog.open)dialog.close();dialog.remove();el('scan-release')?.focus();};
  const hidden=()=>{if(document.hidden)close();};
  retry.onclick=()=>{close();void scanRelease();};cancel.onclick=close;dialog.addEventListener('cancel',event=>{event.preventDefault();close();});dialog.addEventListener('close',()=>{stop();dialog.remove();});g.addEventListener('pagehide',close);document.addEventListener('visibilitychange',hidden);dialog.showModal();
  try{
   // Preserve the click's camera permission context; load the decoder in parallel.
   const request=navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1280}}});
   const decoder=g.H2OHeavyAssets?.qr().then(()=>true,()=>false)??Promise.resolve(typeof g.jsQR==='function');
   const camera=await request;
   if(closed){camera.getTracks().forEach(track=>track.stop());return;}stream=camera;video.srcObject=stream;await video.play();if(closed)return;
   status.textContent='Scanner wird vorbereitet …';
   const ready=await decoder;
   if(closed)return;
   if(!ready){stream.getTracks().forEach(track=>track.stop());stream=null;video.srcObject=null;video.hidden=true;status.textContent='Scanner konnte nicht geladen werden. Bitte erneut versuchen oder die Freigabe manuell eingeben.';retry.hidden=false;cancel.textContent='Zurück zur Eingabe';return;}
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)throw Error('unavailable');
   status.textContent='Persönlichen QR-Code der Verwaltung in die Kamera halten.';
   function tick(now){
    if(closed)return;
    if(now-previous>250&&video.readyState>=2&&video.videoWidth){
     previous=now;const scale=Math.min(1,960/video.videoWidth);canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);ctx.drawImage(video,0,0,canvas.width,canvas.height);
     const pixels=ctx.getImageData(0,0,canvas.width,canvas.height),qr=g.jsQR(pixels.data,canvas.width,canvas.height);
     if(qr){const code=releaseCode(qr.data);if(code){el('code').value=code;el('code').dispatchEvent(new Event('input',{bubbles:true}));el('message').textContent='Freigabe eingelesen. Mit „Weiter“ die Einrichtung fortsetzen.';close();return;}status.textContent='Das ist keine persönliche H₂O-Freigabe. Bitte den QR-Code der Verwaltung scannen.';}
    }
    frame=requestAnimationFrame(tick);
   }
   frame=requestAnimationFrame(tick);
  }catch{if(!closed){stream?.getTracks().forEach(track=>track.stop());video.srcObject=null;video.hidden=true;status.textContent='Kamera nicht verfügbar. Bitte Kamerazugriff erlauben oder die Freigabe manuell eingeben.';cancel.textContent='Zurück zur Eingabe';}}
 }
 function init(){if(!el('login'))return;initialized=true;if(el('scan-release'))el('scan-release').onclick=scanRelease;paint();try{if(sessionStorage.getItem('h2o-account-deleted')==='1'){sessionStorage.removeItem('h2o-account-deleted');el('message').textContent='Dein Portal-Konto wurde gelöscht. Für einen neuen Zugang wende dich an die Verwaltung.';}}catch{}if(setupCode){el('code').value=setupCode;el('code').closest('details').open=true;el('account').open=true;}pendingSetup='';g.H2OOnboarding?.init(!!setupCode,false,invitationCode);
  el('password-login-form').onsubmit=event=>{event.preventDefault();const name=el('username').value,password=el('login-password').value;el('login-password').value='';void run(async()=>{await loginPassword(name,password);el('message').textContent='';el('account').open=false;g.H2OOnboarding?.signedIn();await g.DeckelReload?.();});};
  el('password-set-form').onsubmit=event=>{event.preventDefault();const username=el('new-username').value,password=el('new-password').value,repeat=el('repeat-password').value,confirmation=el('change-password').value,code=el('code').value.trim();el('new-password').value=el('repeat-password').value=el('change-password').value='';void run(async()=>{if(password!==repeat)throw Error('Die beiden neuen Passwörter stimmen nicht überein.');const wasPassword=current?.method==='password';if(current&&!code)await login(undefined,confirmation);await post('password/set',{username,password,...(code?{code}:{})});el('code').value='';el('password-settings').open=false;if(wasPassword){save(null);await g.DeckelReload?.();}el('message').textContent='Passwort gespeichert. Jetzt mit Benutzername und Passwort anmelden.';g.H2OOnboarding?.accessReady();});};
  el('login').onclick=()=>run(async()=>{await login(g.H2OOnboarding?.loginCode?.()??el('code').value.trim());el('code').value='';el('message').textContent='';el('account').open=false;g.H2OOnboarding?.signedIn();await g.DeckelReload?.();});
  el('register').onclick=()=>run(async()=>{const code=el('code').value.trim();if(!code&&current)await login();await register(code);el('code').value='';el('message').textContent=current?'Weiterer Passkey gespeichert. Du bleibst angemeldet.':'Passkey gespeichert. Jetzt „Mit Passkey anmelden“ wählen, um das Portal zu öffnen.';g.H2OOnboarding?.accessReady();if(current)await g.DeckelReload?.();});
  el('devices').onclick=()=>run(async()=>{await devices();el('message').textContent='Ein synchronisierter Passkey kann auf mehreren eigenen Geräten liegen. Bei Geräteverlust auch das Apple-/Google-Konto absichern.';});
  el('revoke-sessions').onclick=()=>run(async()=>{await login();await post('sessions/revoke');el('message').textContent='Alle anderen Portal- und Termin-Sitzungen wurden abgemeldet.';await g.DeckelReload?.();});
  if(el('delete-account'))el('delete-account').onclick=()=>run(async()=>{if(!confirm('Persönliches Portal-Konto endgültig löschen? Alle Anmeldungen, Push-Verbindungen, Abo-Links und Portal-Rückmeldungen werden entfernt. Mitgliedschaft, Feuerwehrunterlagen und das zentrale Getränkekonto bleiben erhalten.'))return;await login();const result=await post('account/delete',{confirm:true});if(result.deleted!==true)throw Error('Die Kontolöschung wurde nicht bestätigt.');save(null);history.replaceState(null,'',location.pathname);await Promise.allSettled([g.DeckelDevice?.clearLink?.(),g.DeckelDevice?.clear?.()]);try{sessionStorage.setItem('h2o-account-deleted','1');}catch{}location.reload();});
  el('logout').onclick=()=>run(async()=>{if(/H2ONative/.test(navigator.userAgent))await g.H2ONativePush?.disable();await post('logout');save(null);history.replaceState(null,'',location.pathname+location.search);await g.DeckelDevice?.clearLink?.();location.reload();});
 }
 async function guidedEnroll(code,password,username){
  const value=password===undefined?await register(code):await post('password/set',{code,password,username});
  try{await accept(value);}catch(error){if(!value.token||read()?.token!==value.token)throw error;}
  invitationCode='';el('message').textContent='';el('account').open=false;
  g.H2OOnboarding?.signedIn();await g.DeckelReload?.();g.DeckelMobile?.jump('portal-section');
 }
 g.H2OIdentity={guidedEnroll,getInvitation:(code,password=false)=>post('enroll/info',{code,password},null),isBusy:()=>busy,refresh:paint,setMemberName,setPortalVisible,onboarding:()=>!!(setupCode||invitationCode)&&!read(),usesPortal:()=>true,forget:()=>save(null),prepare,login,loginPassword,session:()=>current||read(),credentials:()=>record,post};
 function applySetupLink(){if(!pendingSetup||!initialized||busy)return;const next=pendingSetup;pendingSetup='';if(!current&&!read())for(const id of ['username','new-username','login-password','new-password','repeat-password','confirm-password','change-password'])if(el(id))el(id).value='';el('code').value=next;el('message').textContent='';g.H2OOnboarding?.init(true,true);}
 function receiveSetupLink(){
  const invitation=takeInvitationCode();
  if(invitation){if(invitation===invitationCode)return;invitationCode=invitation;setupCode='';pendingSetup='';if(initialized&&!busy)g.H2OOnboarding?.init(false,true,invitationCode);return;}
  const next=takeSetupCode();if(!next)return;invitationCode='';setupCode=next;pendingSetup=next;applySetupLink();
 }
 g.addEventListener('hashchange',receiveSetupLink);
 g.addEventListener('pageshow',receiveSetupLink);
 g.addEventListener('storage',event=>{if(event.key===STORAGE)location.reload();});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})(globalThis);
