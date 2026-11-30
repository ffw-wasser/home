'use strict';
const $=id=>document.getElementById(id),euro=c=>(c/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'});
const pointText=u=>(u/150).toLocaleString('de-DE',{maximumFractionDigits:4});
let generation=0,lastUpdated='',hasData=false,loading=false,currentAccess='',thanksTimer,currentRequest=null;
const thanked=new Set();
function hideThanks(){clearTimeout(thanksTimer);$('thanks').hidden=true;}
function showThanks(paid,alias){hideThanks();if(!paid){thanked.delete(alias);return;}if(thanked.has(alias))return;thanked.add(alias);$('thanks').hidden=false;thanksTimer=setTimeout(hideThanks,3000);}
function credentials(){const identity=globalThis.H2OIdentity?.credentials();if(!identity)throw Object.assign(Error('Bitte mit deinem H₂O-Passkey oder Passwort anmelden.'),{status:401});return {repo:'portal',record:identity};}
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
function clear({preserveResources=false,preserveNativeState=false}={}){globalThis.H2OPortal?.clear({preserveNativeState});if(!preserveResources)globalThis.DeckelMobile?.show(false);globalThis.DeckelChallenge?.clear();hideThanks();$('account').hidden=true;for(const id of ['balance','credit','bonus','updated','points','points-use','stack-note'])$(id).textContent='';showPayPalPayment(0);showRecentBookings([]);hasData=false;}
function loadError(error){if(error.name==='OperationError')return 'Dieser Zugang kann den aktuellen Deckel nicht öffnen. Bitte deinen QR-Code am Gerätehaus-iPad erneut scannen.';if(error.name==='AbortError')return 'Die Verbindung dauert zu lange. Bitte erneut aktualisieren.';if(error.name==='TypeError')return 'Keine Internetverbindung zum Deckel. Bitte Verbindung prüfen und erneut aktualisieren.';return error.message||'Keine Verbindung. Bitte erneut versuchen.';}
async function load(options={}){
 if(options.startup)globalThis.H2OPortal?.collapseAnsweredCards?.();
 if(options.startup&&await globalThis.DeckelUpdate?.startup?.())return;
 if(globalThis.AppRelease?.pending&&await globalThis.AppRelease.ready)return;
 if(options.checkUpdate!==false)globalThis.DeckelUpdate?.check();
 const number=++generation,startupToken=(!hasData||globalThis.DeckelStartup?.isActive?.())?globalThis.DeckelStartup?.begin():undefined;let startupPending=false;currentRequest?.abort();if($('deckel-load-retry'))$('deckel-load-retry').hidden=true;loading=true;$('status').setAttribute?.('data-state','loading');hideThanks();$('status').textContent=hasData?'Kontostand wird geprüft …':'Kontostand wird geladen …';
 try{
  if(globalThis.H2OIdentity?.onboarding())throw Error('Bitte unter Konto einen Passkey oder ein Passwort einrichten oder anmelden.');
  await globalThis.H2OIdentity?.prepare();globalThis.DeckelInstall?.refresh();
  if(!globalThis.H2OIdentity?.credentials())throw Object.assign(Error('Bitte mit deinem H₂O-Passkey oder Passwort anmelden.'),{status:401});
  globalThis.DeckelStartup?.stage(startupToken,'Dein Portal wird vorbereitet …');
  const {repo,record}=credentials(),access=repo+':'+record.alias+':'+record.key;
  const resumeSecurity=options.resumeSecurity&&access===currentAccess;
  if(access!==currentAccess){clear();lastUpdated='';currentAccess=access;}
  const controller=new AbortController();currentRequest=controller;const timer=setTimeout(()=>controller.abort(),20000);let response,text;
  try{const live=await globalThis.DeckelLive.load(record,controller.signal);response={ok:true};text=JSON.stringify(live);}finally{clearTimeout(timer);if(currentRequest===controller)currentRequest=null;}
  if(!response.ok)throw new Error('Dein Deckel ist noch nicht verfügbar. Bitte am Gerätehaus-iPad aktualisieren.');
  if(text.length>8000)throw new Error('Die Deckel-Datei konnte nicht geprüft werden. Bitte erneut aktualisieren.');const data=await DeckelCrypto.open(JSON.parse(text),record);if(number!==generation||document.hidden)return;
  const layers=data.balance?Math.min(5,Math.ceil(data.balance/1000)):0;$('deckel-stack').parentElement.style.setProperty('--stack-count',layers);$('deckel-stack').replaceChildren();for(let i=layers-1;i>=0;i--){const layer=document.createElement('span');layer.className='deckel-layer';layer.style.setProperty('--layer',i);$('deckel-stack').append(layer);}$('stack-note').textContent=layers?'Je höher der offene Betrag, desto höher der Stapel. Die Schichten sind symbolisch.':'';
  $('coaster').classList.toggle('is-paid',data.balance===0);$('balance').textContent=euro(data.balance);$('balanceLabel').textContent=data.balance===0?'Bezahlt':'Offener Betrag';showThanks(data.balance===0,record.alias);
  $('credit').hidden=data.pointUnits===undefined||data.credit===0;$('credit').textContent='Dein Guthaben: '+euro(data.credit)+' · Für die nächsten Getränke.';
  const units=data.pointUnits??0,award=data.awardUnits??data.bonusCents;$('points').textContent=data.pointUnits===undefined?'–':pointText(units);$('bonus').textContent=data.needed?'Noch '+euro(data.needed)+' Einzahlung bis zu '+pointText(award)+' weiteren Punkten.':'Ziel erreicht. Die nächste bestätigte Einzahlung vergibt neue Treuepunkte.';
  $('loyalty-progress').hidden=!data.thresholdCents;$('loyalty-progress').max=data.thresholdCents||1;$('loyalty-progress').value=Math.min(data.progressCents||0,data.thresholdCents||1);
  $('points-use').textContent=(data.pointUnits===undefined?'Treuepunkte und Einzahlungen werden beim nächsten Abgleich im Gerätehaus aktualisiert. ':'')+(units<0?'Bereits eingelöste Punkte wurden nach einer Zahlungslöschung zurückgenommen. Neue Punkte gleichen den Punktestand aus. ':'')+'Einlösen: Bier '+pointText(data.beerUnits??150)+((data.beerUnits??150)===150?' Punkt':' Punkte')+' · Wein '+pointText(data.wineUnits??150)+((data.wineUnits??150)===150?' Punkt.':' Punkte.');
  showPayPalPayment(data.balance);
  showRecentBookings(data.bookings);
  $('updated').textContent=(data.actions?.central?'Aktueller Kontostand: ':'Übertragen vom Gerätehaus: ')+new Date(data.updatedAt).toLocaleString('de-DE');$('account').hidden=false;hasData=true;globalThis.DeckelMobile?.show(true,{resources:Boolean(globalThis.DeckelMobile?.isResources?.()),resumeSecurity});$('status').setAttribute?.('data-state','success');globalThis.DeckelActions?.render(data).catch(()=>{});globalThis.DeckelChallenge?.render(data).catch(()=>{});startupPending=true;const portalReady=globalThis.H2OPortal?.render(data,{onReady:()=>{if(number===generation)globalThis.DeckelStartup?.finish(startupToken);}});await Promise.resolve(portalReady).catch(()=>{}).finally(()=>{if(number===generation)globalThis.DeckelStartup?.finish(startupToken);});if(number!==generation||document.hidden)return;$('status').textContent='';lastUpdated=data.updatedAt;globalThis.DeckelPush?.markRead();
 }catch(error){if(number!==generation||document.hidden)return;if(!hasData||error.status===401||error.status===403)clear({preserveResources:Boolean(globalThis.DeckelMobile?.isResources?.())});if(globalThis.H2OIdentity&&!hasData)document.getElementById('identity-account').open=true;$('status').setAttribute?.('data-state','error');if($('deckel-load-retry'))$('deckel-load-retry').hidden=[401,403].includes(error.status)||Boolean(globalThis.H2OIdentity?.onboarding());$('status').textContent=loadError(error)+(hasData?' Angezeigt bleibt der Stand vom '+new Date(lastUpdated).toLocaleString('de-DE')+'.':'');}
 finally{if(number===generation){loading=false;if(!startupPending)globalThis.DeckelStartup?.finish(startupToken);globalThis.H2OCheckin?.resume();}}
}
globalThis.DeckelReload=load;load.isLoading=()=>loading;const refreshView=()=>globalThis.DeckelUpdate?.refresh?globalThis.DeckelUpdate.refresh():load();$('deckel-load-retry')?.addEventListener('click',refreshView);
globalThis.addEventListener('hashchange',()=>{generation++;currentRequest?.abort();currentAccess='';lastUpdated='';clear();load();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){globalThis.DeckelStartup?.begin();generation++;currentRequest?.abort();clear({preserveNativeState:true});loading=false;}else load({startup:true,resumeSecurity:true});});
globalThis.addEventListener('pageshow',event=>{if(event.persisted)load({startup:true});});load();
