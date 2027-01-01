'use strict';
const $=id=>document.getElementById(id),euro=c=>(c/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'});
const pointText=u=>(u/150).toLocaleString('de-DE',{maximumFractionDigits:4});
let generation=0,lastUpdated='',hasData=false,loading=false,currentAccess='',verifiedToken='',thanksTimer,currentRequest=null,resumeToken='';
const thanked=new Set();
function hideThanks(){clearTimeout(thanksTimer);$('thanks').hidden=true;}
function showThanks(paid,alias){hideThanks();if(!paid){thanked.delete(alias);return;}if(thanked.has(alias))return;thanked.add(alias);$('thanks').hidden=false;thanksTimer=setTimeout(hideThanks,3000);}
function showPayPalPayment(cents){
 const link=$('paypal'),hasBalance=cents>0;
 if(hasBalance){
  link.href='https://www.paypal.com/paypalme/FeuerwehrWasser/'+(cents/100).toFixed(2)+'EUR';
  link.setAttribute('aria-label',euro(cents)+' mit PayPal zahlen');
 }else{
  link.removeAttribute('href');
  link.removeAttribute('aria-label');
 }
 link.hidden=!hasBalance;
 $('payment-note').hidden=!hasBalance;
 $('payment-help').hidden=!hasBalance;
}
const bookingLabels={
 drinks:'Getränke',payment:'Zahlung',correction:'Getränkekorrektur',
 'payment-reversal':'Zahlung storniert'
};
const bookingDate=new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',dateStyle:'medium'});
function showRecentBookings(bookings){
 const list=$('deckel-recent-list');
 if(!list)return;
 const recent=bookings.filter(booking=>Object.hasOwn(bookingLabels,booking.type));
 list.replaceChildren(...recent.map(booking=>{
  const row=document.createElement('li'),details=document.createElement('span');
  const title=document.createElement('strong'),date=document.createElement('time'),amount=document.createElement('strong');
  title.textContent=bookingLabels[booking.type];
  date.dateTime=booking.createdAt;
  date.textContent=bookingDate.format(new Date(booking.createdAt))+(booking.cancelled?' · Storniert':'');
  const credit=booking.type==='payment'||booking.type==='correction';
  amount.textContent=booking.pointUnits?pointText(booking.pointUnits)+' Punkte':(credit?'−':'')+euro(booking.cents);
  details.append(title,date);
  row.append(details,amount);
  return row;
 }));
 $('deckel-recent').hidden=recent.length===0;
}
function clearDeckel(){
 globalThis.DeckelChallenge?.clear();hideThanks();$('account').hidden=true;$('phone-menu').hidden=true;$('phone-cash-dialog')?.close?.();for(const id of ['balance','credit','bonus','updated','points','points-use','stack-note'])$(id).textContent='';showPayPalPayment(0);showRecentBookings([]);hasData=false;lastUpdated='';
 deckelStatus('');if($('deckel-account-retry'))$('deckel-account-retry').hidden=true;
}
function clear({preserveResources=false,preserveNativeState=false}={}){
 globalThis.H2OPortal?.clear({preserveNativeState});if(!preserveResources)globalThis.DeckelMobile?.show(false,{preserveResume:preserveNativeState});clearDeckel();
}
function loadError(error){if(error.name==='OperationError')return 'Dieser Zugang kann den aktuellen Deckel nicht öffnen. Bitte deinen QR-Code am Gerätehaus-iPad erneut scannen.';if(['TimeoutError','AbortError'].includes(error.name))return 'Die Verbindung dauert zu lange. Bitte erneut versuchen.';if(error.name==='TypeError')return 'Keine Internetverbindung zum Deckel. Bitte Verbindung prüfen und erneut versuchen.';return error.message||'Keine Verbindung. Bitte erneut versuchen.';}
function deckelStatus(text,state){const status=$('deckel-account-status');if(status){status.textContent=text;if(state)status.setAttribute('data-state',state);else status.removeAttribute('data-state');}}
function activeLoad(number){return number===generation&&!document.hidden;}
async function loadDeckel(record,number){
 const retry=$('deckel-account-retry');if(retry)retry.hidden=true;
 deckelStatus(hasData?'Kontostand wird geprüft …':'Kontostand wird geladen …','loading');
 const controller=new AbortController();currentRequest=controller;const timer=setTimeout(()=>controller.abort(),20000);
 try{
  const envelope=await globalThis.DeckelLive.load(record,controller.signal);
  if(!activeLoad(number))return;
  if(JSON.stringify(envelope).length>8000)throw new Error('Die Deckel-Datei konnte nicht geprüft werden. Bitte erneut aktualisieren.');
  const data=await DeckelCrypto.open(envelope,record);if(!activeLoad(number))return;
  return {data};
 }catch(error){if(activeLoad(number))return {error};}
 finally{clearTimeout(timer);if(currentRequest===controller)currentRequest=null;}
}
function paintDeckel(result,record){
 if(globalThis.H2OPortal?.isFitnessTrainer?.()===true){clearDeckel();return;}
 if(!result)return;
 if(globalThis.H2OPortal?.audiencePending?.()===true){
  deckelStatus('Kontostand noch nicht geladen. Bitte erneut versuchen.','error');
  if($('deckel-account-retry'))$('deckel-account-retry').hidden=false;
  return;
 }
 if(result.error){
  if([401,403].includes(result.error.status))clearDeckel();
  deckelStatus(loadError(result.error)+(hasData?' Angezeigt bleibt der Stand vom '+new Date(lastUpdated).toLocaleString('de-DE')+'.':''),'error');
  if($('deckel-account-retry'))$('deckel-account-retry').hidden=false;
  return;
 }
 const {data}=result;
 const layers=data.balance?Math.min(5,Math.ceil(data.balance/1000)):0;$('deckel-stack').parentElement.style.setProperty('--stack-count',layers);$('deckel-stack').replaceChildren();for(let i=layers-1;i>=0;i--){const layer=document.createElement('span');layer.className='deckel-layer';layer.style.setProperty('--layer',i);$('deckel-stack').append(layer);}$('stack-note').textContent=layers?'Je höher der offene Betrag, desto höher der Stapel. Die Schichten sind symbolisch.':'';
  $('coaster').classList.toggle('is-paid',data.balance===0);$('balance').textContent=euro(data.balance);$('balanceLabel').textContent=data.balance===0?'Bezahlt':'Offener Betrag';showThanks(data.balance===0,record.alias);
  $('credit').hidden=data.pointUnits===undefined||data.credit===0;$('credit').textContent='Dein Guthaben: '+euro(data.credit)+' · Für die nächsten Getränke.';
  const units=data.pointUnits??0,award=data.awardUnits??data.bonusCents;$('points').textContent=data.pointUnits===undefined?'–':pointText(units);$('bonus').textContent=data.needed?'Noch '+euro(data.needed)+' Einzahlung bis zu '+pointText(award)+' weiteren Punkten.':'Ziel erreicht. Die nächste bestätigte Einzahlung vergibt neue Treuepunkte.';
  $('loyalty-progress').hidden=!data.thresholdCents;$('loyalty-progress').max=data.thresholdCents||1;$('loyalty-progress').value=Math.min(data.progressCents||0,data.thresholdCents||1);
  $('points-use').textContent=(data.pointUnits===undefined?'Treuepunkte und Einzahlungen werden beim nächsten Abgleich im Gerätehaus aktualisiert. ':'')+(units<0?'Bereits eingelöste Punkte wurden nach einer Zahlungslöschung zurückgenommen. Neue Punkte gleichen den Punktestand aus. ':'')+'Einlösen: Bier '+pointText(data.beerUnits??150)+((data.beerUnits??150)===150?' Punkt':' Punkte')+' · Wein '+pointText(data.wineUnits??150)+((data.wineUnits??150)===150?' Punkt.':' Punkte.');
  showPayPalPayment(data.balance);
  showRecentBookings(data.bookings);
  $('updated').textContent=(data.actions?.central?'Aktueller Kontostand: ':'Übertragen vom Gerätehaus: ')+new Date(data.updatedAt).toLocaleString('de-DE');$('account').hidden=false;hasData=true;lastUpdated=data.updatedAt;deckelStatus('');
  globalThis.DeckelActions?.render(data).catch(()=>{});globalThis.DeckelChallenge?.render(data).catch(()=>{});
}
const accessKey=record=>record.alias+':'+record.key;
async function retryDeckel(){
 const record=globalThis.H2OIdentity?.credentials(),session=globalThis.H2OIdentity?.session();
 if(document.hidden||!record||!session?.token||(accessKey(record)!==currentAccess||session.token!==verifiedToken)||globalThis.H2OPortal?.audiencePending?.()||globalThis.H2OPortal?.isFitnessTrainer?.())return;
 const number=generation;currentRequest?.abort();
 const result=await loadDeckel(record,number);if(activeLoad(number))paintDeckel(result,record);
}
async function load(options={}){
 if(options.startup&&!options.resume)globalThis.H2OPortal?.collapseAnsweredCards?.();
 if(options.startup&&await globalThis.DeckelUpdate?.startup?.())return;
 if(globalThis.AppRelease?.pending&&await globalThis.AppRelease.ready)return;
 if(document.hidden)return;
 if(options.checkUpdate!==false)globalThis.DeckelUpdate?.check();
 const startReply=(options.startup===true||!currentAccess)&&!location.hash.startsWith('#checkin=');
 const number=++generation,startupToken=(!currentAccess||globalThis.DeckelStartup?.isActive?.())?globalThis.DeckelStartup?.begin():undefined;
 currentRequest?.abort();loading=true;$('status').textContent='';$('deckel-load-retry').hidden=true;
 let portalReady=false,verifiedRecord=null,deckelResult,seen=false;
 const markSeen=()=>{if(!seen){seen=true;globalThis.DeckelPush?.markRead();}};
 const showDeckelResult=()=>{if(deckelResult){paintDeckel(deckelResult,verifiedRecord);if(hasData&&!deckelResult.error)markSeen();}};
 const finishPortal=()=>{
  if(portalReady||!activeLoad(number))return;
  portalReady=true;loading=false;globalThis.DeckelStartup?.finish(startupToken);if(!globalThis.DeckelStartup?.isActive?.())globalThis.DeckelMobile?.finishStart?.();globalThis.H2OCheckin?.resume();
  if(verifiedRecord){if(globalThis.H2OPortal?.hasAccess?.()&&globalThis.H2OPortal?.audiencePending?.()===false)markSeen();showDeckelResult();}
 };
 try{
  if(globalThis.H2OIdentity?.onboarding())throw Error('Bitte unter Konto einen Passkey oder ein Passwort einrichten oder anmelden.');
  await globalThis.H2OIdentity?.prepare();
  if(!activeLoad(number))return;
  globalThis.DeckelInstall?.refresh();
  const record=globalThis.H2OIdentity?.credentials(),session=globalThis.H2OIdentity?.session();
  if(!record||!session?.token||record.alias!==session.alias||!session.revision)throw Object.assign(Error('Bitte mit deinem H₂O-Passkey oder Passwort anmelden.'),{status:401});
  const access=accessKey(record),cold=!currentAccess;
  if(access!==currentAccess){clear();currentAccess=access;}
  const resumed=Boolean(options.resume&&session.token===resumeToken&&globalThis.DeckelMobile?.hasResume?.()),updated=!resumed&&cold&&await globalThis.DeckelMobile?.takeUpdateView?.(session);
  if(!activeLoad(number))return;
  const resume=Boolean(resumed||updated);resumeToken='';
  const showStartReply=startReply&&(!resume||globalThis.DeckelMobile?.resumeReply?.()||new URLSearchParams(location.search).has('event'));
  verifiedRecord=record;verifiedToken=session.token;
  globalThis.DeckelStartup?.stage(startupToken,'Deine Termine werden geladen …');
  // The session has already been checked by the Worker. It is also the bearer
  // used by /portal/list, so no ledger response is needed to start the portal.
  const portal=globalThis.H2OPortal?.render({actions:{origin:globalThis.DeckelLive.origin,revision:session.revision,capability:session.token,central:true}},{onReady:finishPortal,startupReply:showStartReply});
  globalThis.DeckelMobile?.show(true,{resources:Boolean(globalThis.DeckelMobile?.isResources?.()),resume});
  const deckel=loadDeckel(record,number).then(result=>{if(!activeLoad(number))return;deckelResult=result;if(portalReady)showDeckelResult();});
  await Promise.all([Promise.resolve(portal).catch(()=>{}).finally(finishPortal),deckel]);
 }catch(error){
  if(!activeLoad(number))return;
  clear({preserveResources:Boolean(globalThis.DeckelMobile?.isResources?.())});currentAccess='';verifiedToken='';resumeToken='';
  if(globalThis.H2OIdentity)document.getElementById('identity-account').open=true;
  $('status').setAttribute?.('data-state','error');$('deckel-load-retry').hidden=[401,403].includes(error.status)||Boolean(globalThis.H2OIdentity?.onboarding());
  $('status').textContent=globalThis.ConnectionStatus?.message(error)||error.message||'Anmeldung nicht bestätigt. Bitte erneut versuchen.';
 }finally{finishPortal();}
}
globalThis.DeckelReload=load;load.isLoading=()=>loading;const refreshView=()=>globalThis.DeckelUpdate?.refresh?globalThis.DeckelUpdate.refresh():load();$('deckel-load-retry')?.addEventListener('click',refreshView);$('deckel-account-retry')?.addEventListener('click',retryDeckel);
globalThis.addEventListener('hashchange',()=>{generation++;currentRequest?.abort();currentAccess='';verifiedToken='';resumeToken='';clear();load();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){globalThis.DeckelMobile?.suspend?.();if(verifiedToken)resumeToken=verifiedToken;globalThis.DeckelStartup?.begin();generation++;currentRequest?.abort();verifiedToken='';clear({preserveNativeState:true});loading=false;}else load({startup:true,resume:true});});
globalThis.addEventListener('pageshow',event=>{if(event.persisted&&!loading&&!document.hidden)load({startup:true,resume:true});});load();
