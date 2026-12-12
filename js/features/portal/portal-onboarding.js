/* One task per screen; keep the existing identity controls and security handlers. */
(function(g){
 'use strict';
 let dialog,content,title,progress,back,next,step='welcome',first=false,setupFinished=false,method='passkey',mounted=false,ticketFromLink=false;
 const homes=new Map(),$=id=>document.getElementById(id);
 const native=()=>/\bH2ONative\/1\b/.test(navigator.userAgent);
 let hintOwner='';
 function clearHint(){
  const hint=$('portal-setup-hint');if(hint)hint.hidden=true;
  hintOwner='';
 }
 function setupHint(){
  const hint=$('portal-setup-hint'),owner=g.H2OIdentity?.session()?.alias;
  if(!hint||!owner)return;
  // This is a one-time invitation after a successful enrollment, not a setup step.
  hintOwner=owner;hint.hidden=false;
  $('portal-setup-options').onclick=()=>{
   if(hintOwner===g.H2OIdentity?.session()?.alias)g.DeckelMobile?.jump('more-security');
   clearHint();
  };
  $('portal-setup-dismiss').onclick=clearHint;
 }
 const hasRelease=()=>/^[\w-]{43}$/.test($('identity-code')?.value.trim()||'');
 function node(tag,text){const n=document.createElement(tag);if(text)n.textContent=text;return n;}
 function restore(){for(const [item,home] of homes){home.after(item);home.remove();item.hidden=false;}homes.clear();}
 function place(id){const item=$(id);if(!item)return;if(!homes.has(item)){const home=document.createComment('onboarding home');item.before(home);homes.set(item,home);}item.hidden=false;content.append(item);return item;}
 function say(text){content.append(node('p',text));}
 function choice(text,action,parent=content){const b=node('button',text);b.type='button';b.className='onboarding-secondary';b.onclick=action;parent.append(b);return b;}
 function help(){const details=node('details'),summary=node('summary','Brauchst du Hilfe?');details.append(summary);if(/\bH2OReviewHelp\/1\b/.test(navigator.userAgent)&&!g.H2OIdentity?.credentials()){const link=node('a','Apple-Prüfdemo öffnen');link.href='https://ffw-wasser.github.io/home/review.html';link.className='onboarding-review-link';details.append(link);}content.append(details);return details;}
 function go(value){step=value;render();}
 function close(){restore();content.replaceChildren();dialog.close();g.H2OIdentity?.refresh();g.DeckelMobile?.jump('portal-section');}
 function release(){ticketFromLink=false;$('identity-code').value='';$('identity-message').textContent='';first=true;go('release');}
 function render(){
  if(!mounted||!dialog.open)return;
  restore();content.replaceChildren();dialog.dataset.step=step;
  progress.textContent=first||setupFinished?'Dein Zugang':'H₂O Portal';
  title.textContent={welcome:'Willkommen',release:'Persönliche Freigabe',method:first?'Zugang einrichten':'Anmelden',access:first?'Passwort wählen':'Jetzt anmelden'}[step];
  back.hidden=step==='welcome'||step==='method'&&(first&&ticketFromLink||!first&&g.DeckelInstall?.isStandalone());next.hidden=true;
  if(step==='welcome'){
   say('Wie möchtest du starten?');
   const login=choice('Bereits eingerichtet',()=>{first=false;go('method');});login.className='';
   choice('Erstmals einrichten',()=>{first=true;go(hasRelease()?'method':'release');});
   const more=help();choice('Zugang verloren',release,more);choice('Hilfe ohne Anmeldung',()=>{close();$('portal-offline-open')?.click();},more);
  }else if(step==='release'){
   say('Scanne den persönlichen QR der Verwaltung direkt hier. Oder gib deine Freigabe ein.');
   const label=node('label','Freigabe');label.htmlFor='identity-code';content.append(label);place('identity-release-controls');
   next.hidden=false;next.textContent='Weiter';next.onclick=()=>{if(!hasRelease()){$('identity-message').textContent='Bitte die gültige Freigabe eingeben.';return;}$('identity-message').textContent='';go('method');};
  }else if(step==='method'){
   const device=g.DeckelInstall?.profile();
   if(!native()&&first&&hasRelease()&&(device?.embedded||device?.platform==='ios'&&device.browser!=='Safari')){
    say(device.platform==='ios'?'Öffne die persönliche Freigabe zuerst in Safari.':'Öffne die persönliche Freigabe zuerst im normalen Browser.');
    const copy=choice('Freigabelink kopieren',async()=>{const url=new URL('deckel.html',location.href);url.search='';url.hash='setup='+$('identity-code').value.trim();try{await navigator.clipboard.writeText(url.href);$('identity-message').textContent='Kopiert. Im Browser einfügen.';}catch{$('identity-message').textContent='Scanne den persönlichen QR erneut mit der normalen Handykamera.';}});copy.className='';back.hidden=true;place('identity-message');title.focus();return;
   }
   say(first?(device?.platform==='android'?'Nutze Fingerabdruck, Gesichtserkennung, Geräte-PIN oder Entsperrmuster.':device?.platform==='ios'?'Nutze Face ID, Touch ID oder deinen Gerätecode.':'Nutze die Entsperrung deines Geräts.'):(g.DeckelInstall?.isStandalone()?'Melde dich mit deinem vorhandenen Zugang an.':'Entsperre deinen Zugang mit deinem Gerät.'));
   method='passkey';place(first?'identity-register':'identity-login').textContent=first?'Zugang einrichten':'Anmelden';
   choice('Benutzername und Passwort',()=>{method='password';go('access');});
   if(!first)choice('Erstmals einrichten',()=>{first=true;go(hasRelease()?'method':'release');});
   const more=help();if(first&&hasRelease())choice('Andere Freigabe verwenden',release,more);else{choice('Zugang verloren',release,more);if(!first){if(hasRelease())choice('Mit Freigabe erstmals einrichten',()=>{first=true;ticketFromLink=true;go('method');},more);}}
  }else if(step==='access'){
   if(first){say('Wähle deinen Benutzernamen und dein Passwort.');place('identity-password-set-form');}
   else if(method==='passkey'){say('Bestätige deinen neuen Zugang.');place('identity-login').textContent='Anmelden';}
   else{say('Gib deinen Benutzernamen und dein Passwort ein.');place('identity-password-login-form');}
   if(!setupFinished)choice('Andere Anmeldeart',()=>go('method'));
   if(!first)choice('Erstmals einrichten',()=>{first=true;go(hasRelease()?'method':'release');});
   choice('Zugang verloren?',release,help());
  }
  place('identity-message');title.focus();
 }
 function start(hasTicket){
  restore();step='welcome';first=false;setupFinished=false;method='passkey';ticketFromLink=false;
  if(native()&&hasTicket&&hasRelease()){first=true;ticketFromLink=true;step='method';}else if(g.DeckelInstall?.isStandalone()){step='method';}else if(hasTicket&&hasRelease()){first=true;ticketFromLink=true;step='method';}
  if(!dialog.open)dialog.showModal();render();
 }
 function init(hasTicket,restart=false){
  if(g.H2OIdentity?.session())return;
  clearHint();
  if(mounted){if(restart)start(hasTicket);return;}
  mounted=true;dialog=node('dialog');dialog.id='h2o-onboarding';dialog.className='h2o-onboarding';dialog.setAttribute('aria-labelledby','h2o-onboarding-title');
  progress=node('p');progress.className='onboarding-progress';progress.setAttribute('aria-live','polite');title=node('h2');title.id='h2o-onboarding-title';title.tabIndex=-1;content=node('div');
  const nav=node('nav');nav.setAttribute('aria-label','Einrichtung');back=node('button','Zurück');next=node('button','Weiter');back.className='onboarding-secondary';back.type=next.type='button';
  back.onclick=()=>{if(step==='method')go(first&&!ticketFromLink?'release':'welcome');else if(step==='access')go('method');else go('welcome');};
  nav.append(back,next);dialog.append(progress,title,content,nav);document.body.append(dialog);
  dialog.addEventListener('cancel',event=>{event.preventDefault();close();});start(hasTicket);
 }
 g.H2OOnboarding={init,loginCode(){return dialog?.open?(first?$('identity-code').value.trim():''):null;},refresh(){if(dialog?.open)render();},accessReady(){if(!dialog?.open)return;setupFinished=true;first=false;go('access');},signedIn(){if(!dialog?.open)return;const newAccess=first||setupFinished;close();if(newAccess)setupHint();}};
})(globalThis);
