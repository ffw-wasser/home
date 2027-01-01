/* Separate portal screens. Personal credentials remain in the URL fragment. */
(function(g){
 'use strict';const $=id=>document.getElementById(id),pages={'training-breathing':'training-breathing','breathing-basics':'breathing-basics','breathing-emergency':'breathing-emergency','portal-section':'terms','portal-evidence':'evidence',account:'deckel','portal-points':'points','portal-challenge':'challenge','deckel-more':'more','more-brezel':'more-brezel','more-bundesliga':'more-bundesliga','more-hydrants':'more-hydrants','more-training':'more-training','training-competition':'training-competition','competition-bronze':'competition-bronze','competition-silver':'competition-silver','competition-gold':'competition-gold','training-radio':'training-radio','radio-device':'radio-device','radio-status':'radio-status','radio-examples':'radio-examples','radio-videos':'radio-videos','more-regulations':'more-regulations','more-year-plan':'more-year-plan','more-water':'more-water','more-security':'more-security','more-breathing':'more-breathing','more-contacts':'more-contacts','more-help':'more-help','theater-phone-section':'theater'},layoutKey='h2o_portal_layout_v1',maxMainTiles=4,defaultLayout={main:['portal-section','account'],more:['portal-evidence','more-training','more-year-plan','more-breathing','more-hydrants','more-water','more-regulations','more-contacts','more-help','more-security','theater-phone-section','more-bundesliga','more-brezel']};let visible=false,resources=false,current='portal-section',gesture=null,layout={main:[...defaultLayout.main],more:[...defaultLayout.more]},pendingStartFocus=false,resumeView=null,resumeOwner=null;
 const moreGroups={
  'more-training':'more-group-knowledge-tiles','more-regulations':'more-group-knowledge-tiles',
  'more-hydrants':'more-group-operations-tiles','more-water':'more-group-operations-tiles',
  'more-bundesliga':'more-group-leisure-tiles','more-brezel':'more-group-leisure-tiles',
  'more-security':'portal-more-links','more-help':'portal-more-links'
 };
 const guestPages=new Set(['portal-section','deckel-more','more-security','more-help','more-bundesliga']);
 const audiencePending=()=>g.H2OPortal?.audiencePending?.()===true;
 const brezelAllowed=()=>g.H2OPortal?.hasAccess?.()===true&&!audiencePending()&&g.H2OPortal?.isFitnessTrainer?.()!==true;
 function guestBlocked(id){if(id==='more-brezel')return !brezelAllowed();return (audiencePending()||g.H2OPortal?.isFitnessTrainer?.()===true)&&!guestPages.has(id);}
 const trainingPages=new Set(["more-training", "training-breathing", "breathing-basics", "breathing-emergency", "training-competition", "competition-bronze", "competition-silver", "competition-gold", "training-radio", "radio-device", "radio-status", "radio-examples", "radio-videos"]);
 const publicPages=new Set(['more-regulations','more-help']);
 const titles={'training-breathing':'Atemschutz · Ausbildung','breathing-basics':'Grundlagen','breathing-emergency':'Notfall & Mayday','portal-section':'Termine','portal-evidence':'Nachweise',account:'Mein Deckel','portal-points':'Treuepunkte','portal-challenge':'Monats-Challenge','deckel-more':'Mehr','more-brezel':'Brezelwürfeln','more-bundesliga':'Bundesliga & Pokal','more-hydrants':'Hydrantenplan','more-training':'Ausbildung','training-competition':'Wettkampf','competition-bronze':'Bronze','competition-silver':'Silber','competition-gold':'Gold','training-radio':'Funk','radio-device':'Funkgerät','radio-status':'FMS-Status','radio-examples':'Funkbeispiele','radio-videos':'Lernvideos','more-regulations':'Dienstvorschriften','more-year-plan':'Jahresplan','more-water':'Wasserentnahme Elz','more-security':'Konto & Sicherheit','more-breathing':'Atemschutz','more-contacts':'Kontakte','more-help':'Datenschutz & Hilfe','theater-phone-section':'Theater'};
 const navTitles={'portal-section':'Termine','portal-evidence':'Status',account:'Deckel','portal-points':'Punkte','more-year-plan':'Plan','more-breathing':'AGT','more-hydrants':'Hydr.','more-training':'Ausbild.','more-regulations':'FwDV','more-water':'Elz','more-contacts':'Kontakt','more-help':'Hilfe','theater-phone-section':'Theater','more-brezel':'Brezeln','more-bundesliga':'Fußball','more-security':'Konto'};
 function paint(){
  const heading=$('portal-menu-title');if(heading)heading.textContent=visible?titles[current]:'H₂O Portal';
  const terms=visible&&current==='portal-section';
  const checkin=$('memberCheckinButton');if(checkin)checkin.hidden=!terms||resources||g.H2OPortal?.canCheckIn?.()!==true;
  document.body?.classList?.toggle('portal-terms-header',terms);
  const section=trainingPages.has(current)?'more-training':current;
  const target=layout.main.includes(section)?section:current==='portal-challenge'?'portal-points':'deckel-more';
  $('deckel-nav')?.querySelectorAll('[data-deckel-target]').forEach(button=>{
   if(button.dataset.deckelTarget===target)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
  });
 }
 function sync(){gesture=null;const showBrezel=!resources&&brezelAllowed();for(const element of document.querySelectorAll?.('[data-brezel-members]')||[])element.hidden=!showBrezel;const pending=audiencePending();for(const tile of document.querySelectorAll?.('[data-portal-tile]')||[]){if(guestPages.has(tile.dataset.portalTile))continue;if(pending)tile.setAttribute('data-audience-pending','');else tile.removeAttribute('data-audience-pending');}const trainingAllowed=g.H2OPortal?.hasAccess?.()===true&&!pending&&g.H2OPortal?.isFitnessTrainer?.()!==true;for(const tile of document.querySelectorAll?.('[data-portal-tile="more-training"],[data-deckel-target="more-training"]')||[])tile.hidden=!trainingAllowed;if((trainingPages.has(current)&&!trainingAllowed)||guestBlocked(current))current='portal-section';if(g.H2OFeatures?.rewards===false&&['portal-points','portal-challenge'].includes(current))current='portal-section';if(resources&&!publicPages.has(current))current='more-help';document.body?.classList?.toggle('portal-resources-only',resources);if($('portal-resource-panel'))$('portal-resource-panel').hidden=!resources;if($('portal-offline-entry'))$('portal-offline-entry').hidden=visible;for(const [id,page] of Object.entries(pages)){const wrapper=$('portal-page-'+page);if(wrapper){wrapper.hidden=!visible||id!==current;for(const back of wrapper.querySelectorAll?.('.portal-more-back')||[])back.hidden=resources||(id!=='more-brezel'&&layout.main.includes(id));}}document.body?.classList?.toggle('theater-mode',visible&&current==='theater-phone-section');if($('deckel-nav'))$('deckel-nav').hidden=!visible||resources||current==='theater-phone-section'||current==='portal-challenge'||current==='more-brezel';paint();}
 function jump(id,remember=true){if(id==='phone-menu')id='account';if(id==='portal-section')forgetResume();if(guestBlocked(id))return false;if(trainingPages.has(id)&&(!g.H2OPortal?.hasAccess?.()||g.H2OPortal?.isFitnessTrainer?.()))return false;if(g.H2OFeatures?.rewards===false&&['portal-points','portal-challenge'].includes(id))return false;if(resources&&!publicPages.has(id))return false;if(!visible||!pages[id])return;const target=$(id);if(!target)return;const previousPage=current,changed=id!==current;if(changed&&current==='theater-phone-section'&&g.TheaterPhone?.beforeLeave?.()===false)return false;current=id;pendingStartFocus=false;forgetResume();
  if(id==='deckel-more'){const group=$(moreGroups[previousPage])?.parentElement;if(group?.tagName==='DETAILS')group.open=true;}
  if(id==='account'){const recent=$('deckel-recent-details');if(recent)recent.open=false;}
  if(changed&&remember&&g.history?.pushState)g.history.pushState({...g.history.state,portalPage:id},'');sync();if(target.tagName==='DETAILS')target.open=true;
  const wrapper=$('portal-page-'+pages[id]);if(wrapper){const scroller=$('deckel-main');if(scroller?.scrollTo)scroller.scrollTo({top:0,left:0,behavior:'instant'});else g.scrollTo?.({top:0,left:0,behavior:'instant'});wrapper.focus?.({preventScroll:true});}else if(!target.hidden){target.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});target.focus?.({preventScroll:true});}
  if(typeof g.CustomEvent==='function')g.dispatchEvent(new CustomEvent('portal-pagechange',{detail:{page:id,previousPage}}));
 }
 // The background privacy reset still removes all personal content. Keep
 // only navigation metadata, never a copy of the private data or a form.
 const updateKey='h2o_update_view_v1';
 function snapshotView(){return visible&&!resources&&g.H2OPortal?.hasAccess?.()&&!audiencePending()?{page:current,scroll:Math.max(0,$('deckel-main')?.scrollTop||0),replyPrompt:Boolean($('portal-start-reply')?.open)}:null;}
 function suspend(){
  if(!resumeView){resumeView=snapshotView();resumeOwner=resumeView?g.H2OIdentity?.session?.()?.token:null;}
 }
 function hasResume(){return Boolean(resumeView);}
 function forgetResume(){resumeView=null;resumeOwner=null;}
 function linkedDestination(){const params=new URLSearchParams(g.location?.search||'');return params.has('event')||params.get('nativePage')==='terms'||g.location?.hash?.startsWith('#checkin=');}
 async function sessionBinding(token){return Array.from(new Uint8Array(await g.crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),b=>b.toString(16).padStart(2,'0')).join('');}
 function readUpdateView(){
  try{
   const saved=JSON.parse(g.sessionStorage?.getItem(updateKey)||'null'),build=new URLSearchParams(g.location?.search||'').get('_h2o_refresh');
   return saved?.build===build&&Date.now()-saved.at>=0&&Date.now()-saved.at<300000&&pages[saved.view?.page]&&Number.isFinite(saved.view.scroll)&&saved.view.scroll>=0?saved:null;
  }catch{return null;}
 }
 async function saveUpdateView(build){
  try{
   const session=g.H2OIdentity?.session?.(),existing=readUpdateView();
   // An update can be superseded during the next boot. Carry the one-time
   // metadata forward only for the same signed-in session and original URL.
   if(!resumeView&&!snapshotView()&&!existing)return true;
   if(!session?.token||linkedDestination()){g.sessionStorage?.removeItem(updateKey);return true;}
   const binding=await sessionBinding(session.token);
   if(g.H2OIdentity?.session?.()?.token!==session.token||linkedDestination()){g.sessionStorage?.removeItem(updateKey);return true;}
   const view=(resumeView&&resumeOwner===session.token?resumeView:null)||snapshotView()||(existing?.binding===binding?existing.view:null);
   if(!view){g.sessionStorage?.removeItem(updateKey);return true;}
   g.sessionStorage.setItem(updateKey,JSON.stringify({view,binding,build,at:Date.now()}));return true;
  }catch{return false;}
 }
 async function takeUpdateView(session){
  const saved=readUpdateView();try{g.sessionStorage?.removeItem(updateKey);}catch{return false;}
  if(!saved||!session?.token||linkedDestination())return false;
  try{
   if(saved.binding!==await sessionBinding(session.token)||g.H2OIdentity?.session?.()?.token!==session.token||linkedDestination())return false;
   resumeView=saved.view;resumeOwner=session.token;return true;
  }catch{return false;}
 }
 function show(value,options={}){
  const previousResources=resources,wasVisible=visible;
  resources=Boolean(value&&options.resources);
  if((!value&&!options.preserveResume)||(value&&(!options.resume||resources)))forgetResume();
  if(value&&(!visible||resources!==previousResources)){
   current=resources?'more-help':'portal-section';
   if(g.history?.replaceState)g.history.replaceState({...g.history.state,portalPage:current},'');
  }
  if(!value)pendingStartFocus=false;
  else if(!wasVisible&&current==='portal-section')pendingStartFocus=true;
  visible=Boolean(value);g.H2OIdentity?.setPortalVisible?.(visible);if($('deckel-nav'))$('deckel-nav').hidden=!visible;sync();
  if(!g.DeckelStartup?.isActive?.())finishStart();
 }
 function finishStart(){
  if(!visible||document.hidden||$('deckel-main')?.inert||g.DeckelStartup?.isActive?.())return;
  if(resumeView){
   // A widget/check-in link or a newly selected page always takes precedence.
   if(g.H2OPortal?.hasFocusedEvent?.()||linkedDestination())forgetResume();
   else if(g.H2OPortal?.hasAccess?.()&&!audiencePending()){
    const saved=resumeView;forgetResume();
    const id=saved.page;
    if(pages[id]&&$(id)&&!guestBlocked(id)&&!(g.H2OFeatures?.rewards===false&&['portal-points','portal-challenge'].includes(id))&&!(id==='more-breathing'&&$('portal-more-breathing-tile')?.hidden)){
     current=id;pendingStartFocus=false;sync();
     g.history?.replaceState?.({...g.history.state,portalPage:current},'');
     // Re-open the feature through its normal page-change loader. Do not
     // reopen a private dialog or submit an action on the user's behalf.
     if(id!=='portal-section'&&typeof g.CustomEvent==='function')g.dispatchEvent(new CustomEvent('portal-pagechange',{detail:{page:id,previousPage:id}}));
     $('deckel-main')?.scrollTo?.({top:saved.scroll,left:0,behavior:'instant'});
     return;
    }
    g.history?.replaceState?.({...g.history.state,portalPage:current},'');
   }
  }
  if(current!=='portal-section')return;
  // A native link can arrive during an already-started app's privacy reload.
  // Complete it after the splash, never replace it with the default Today jump.
  if(g.H2OPortal?.finishLinkedEvent?.()||g.H2OPortal?.hasFocusedEvent?.()){pendingStartFocus=false;return;}
  if(!pendingStartFocus)return;
  const today=$('portal-events')?.querySelector?.('.portal-agenda-day-row[data-today="true"]');
  if(!today&&g.H2OPortal?.hasAccess?.()){$('deckel-main')?.scrollTo?.({top:0,left:0,behavior:'instant'});$('portal-menu-title')?.focus?.({preventScroll:true});return;}
  pendingStartFocus=false;
  if(today){today.scrollIntoView?.({block:'start',inline:'nearest',behavior:'instant'});today.dataset.agendaAutoFocus='true';today.focus?.({preventScroll:true});}
  else{$('deckel-main')?.scrollTo?.({top:0,left:0,behavior:'instant'});$('portal-menu-title')?.focus?.({preventScroll:true});}
 }
 function init(){if(g.H2OFeatures?.rewards===false)document.querySelectorAll('[data-portal-tile="portal-points"]').forEach(n=>n.remove());const nav=$('deckel-nav');if(!nav)return;const main=$('deckel-main'),grid=$('portal-more-grid'),tileHeadings=new Map();
  if(g.history&&'scrollRestoration' in g.history)g.history.scrollRestoration='manual';
  function getTiles(){return [...(main?.querySelectorAll('[data-portal-tile]')||[]),...(nav.querySelectorAll('[data-portal-tile]')||[]),...(grid?.querySelectorAll('[data-portal-tile]')||[])].filter((item,index,list)=>list.indexOf(item)===index);}
  // Keep the order local to this device, including orders saved by older releases.
  function saveLayout(){try{const storage=typeof safeStorage!=='undefined'?safeStorage:g.localStorage;storage?.setItem(layoutKey,JSON.stringify(layout));}catch{}}
  function loadLayout(){try{
   const storage=typeof safeStorage!=='undefined'?safeStorage:g.localStorage,stored=JSON.parse(storage?.getItem(layoutKey)||'null');
   if(!stored||!Array.isArray(stored.main)||!Array.isArray(stored.more))return;
   const oldMain=['portal-section','portal-evidence','account','portal-points'],oldMore=['more-training','more-year-plan','more-breathing','more-hydrants','more-regulations','more-water','more-contacts','more-help','theater-phone-section','more-bundesliga','more-security'];
   const factories=[oldMore,oldMore.filter(id=>id!=='more-contacts'),oldMore.filter(id=>!['more-training','more-contacts'].includes(id)),['more-year-plan','more-hydrants','more-water','theater-phone-section','more-security','more-breathing','more-bundesliga','more-help']];
   if(JSON.stringify(stored.main)===JSON.stringify(oldMain)&&factories.some(ids=>JSON.stringify(ids)===JSON.stringify(stored.more))){saveLayout();return;}
   // Update the former default rail while keeping any custom order under More.
   const previousMain=['portal-section','portal-evidence','account','more-training'];
   const simplify=stored.main.length===previousMain.length&&previousMain.every((id,i)=>stored.main[i]===id);
   if(simplify){
    stored.main=[...defaultLayout.main];
    stored.more=['portal-evidence','more-training',...stored.more];
   }
   const hadPoints=stored.main.includes('portal-points')||stored.more.includes('portal-points');
   if(hadPoints){stored.main=stored.main.filter(id=>id!=='more-training').map(id=>id==='portal-points'?'more-training':id);stored.more=stored.more.filter(id=>id!=='more-training').map(id=>id==='portal-points'?'more-training':id);}
   const known=new Set([...defaultLayout.main,...defaultLayout.more]),seen=new Set(),unique=ids=>ids.filter(id=>known.has(id)&&!seen.has(id)&&seen.add(id));
   layout={main:unique(stored.main),more:unique(stored.more)};for(const id of known)if(!seen.has(id))layout.more.push(id);if(hadPoints||simplify)saveLayout();
  }catch{}}
  // Keep complete titles in More and short visible labels and complete accessible names in the bottom rail.
  function updateTileLabel(tile,id,compact){const label=tile.querySelector?.('strong');if(!label)return;if(!tileHeadings.has(tile))tileHeadings.set(tile,{node:label.cloneNode(true),aria:tile.getAttribute('aria-label'),title:tile.getAttribute('title')});const original=tileHeadings.get(tile);if(compact)label.textContent=navTitles[id]||tile.dataset.portalTitle;else label.replaceChildren(...[...original.node.childNodes].map(node=>node.cloneNode(true)));if(compact){const name=original.aria||tile.dataset.portalTitle||titles[id];tile.setAttribute('aria-label',name);tile.title=name;}else{if(original.aria===null)tile.removeAttribute('aria-label');else tile.setAttribute('aria-label',original.aria);if(original.title===null)tile.removeAttribute('title');else tile.setAttribute('title',original.title);}const badge=tile.querySelector?.('.portal-response-count');if(id==='portal-section'&&badge&&!badge.hidden)tile.setAttribute('aria-label','Termine · '+badge.textContent+' Rückmeldung'+(badge.textContent==='1'?'':'en')+' offen oder unsicher');}
  function applyLayout(){if(layout.main.length>maxMainTiles){layout.more.unshift(...layout.main.splice(maxMainTiles));saveLayout();}for(const [group,parent] of [['main',nav],['more',grid]])for(const id of layout[group]){const tile=getTiles().find(item=>item.dataset.portalTile===id);if(!tile)continue;updateTileLabel(tile,id,group==='main');if(group==='main'){tile.dataset.portalCompact='true';tile.dataset.deckelTarget=id;delete tile.dataset.moreTarget;tile.classList?.remove('portal-more-tile');parent.append(tile);}else{delete tile.dataset.deckelTarget;tile.dataset.portalCompact=defaultLayout.main.includes(id)?'true':'false';if(id!=='theater-phone-section')tile.dataset.moreTarget=id;tile.classList?.add('portal-more-tile');($(moreGroups[id])||parent).append(tile);}}for(const id of ['portal-more-groups','portal-more-links']){const group=$(id);if(group)grid?.append(group);}for(const pinned of nav.querySelectorAll('[data-portal-pinned]'))nav.append(pinned);const empty=$('portal-more-empty');if(empty)empty.hidden=layout.more.length>0;sync();}
  loadLayout();applyLayout();
  nav.addEventListener('click',event=>{const button=event.target?.closest?.('[data-deckel-target]');if(button&&nav.contains(button))jump(button.dataset.deckelTarget);});
  main?.addEventListener('click',event=>{const button=event.target?.closest?.('[data-more-target]');if(button&&main.contains(button))jump(button.dataset.moreTarget);});
  $('portal-offline-open')?.addEventListener('click',()=>show(true,{resources:true}));$('portal-resource-close')?.addEventListener('click',()=>show(false));
  let dragState=null,longPress=null,blockDragClick=false;
  function clearDropPreview(){for(const surface of [main,nav])surface?.querySelectorAll('.portal-drop-before,.portal-drop-after,.portal-drop-group').forEach(item=>item.classList.remove('portal-drop-before','portal-drop-after','portal-drop-group'));}
  function dropPreview(event){
   if(!dragState)return;
   clearDropPreview();
   const under=document.elementFromPoint?.(event.clientX,event.clientY),container=under?.closest?.('#deckel-nav, #portal-more-grid');
   const over=under?.closest?.('[data-portal-tile]');
   if(!container||container===nav&&under?.closest?.('[data-portal-pinned]')||over===dragState.tile){dragState.targetGroup='';dragState.beforeId='';return;}
   const toRail=container===nav,id=dragState.tile.dataset.portalTile;
   const category=under?.closest?.('.portal-more-group,.portal-more-links');
   const slot=$(moreGroups[id]);
   // Under More, a tile keeps its subject. Pinning to or from the rail stays possible.
   if(!toRail&&(over&&moreGroups[over.dataset.portalTile]!==moreGroups[id]||
      !over&&category&&!(slot&&category.contains(slot))||
      !over&&!category&&slot&&!layout.main.includes(id))){
    dragState.targetGroup='';dragState.beforeId='';return;
   }
   const box=over?.getBoundingClientRect();
   if(!toRail&&!over&&category)category.classList.add('portal-drop-group');
   dragState.targetGroup=toRail?'main':'more';
   dragState.beforeId=over?.dataset.portalTile||'';
   dragState.after=Boolean(box&&(toRail?event.clientX-box.left>box.width/2:event.clientY-box.top>box.height/2));
   over?.classList?.add(dragState.after?'portal-drop-after':'portal-drop-before');
  }
  function finishDrag(cancel=false){
   clearDropPreview();
   if(!dragState)return;
   const state=dragState,id=state.tile.dataset.portalTile;
   dragState=null;document.body?.classList?.remove('portal-drag-active');state.tile.classList?.remove('portal-tile-dragging');
   if(cancel||!state.targetGroup||!visible||resources||guestBlocked(id))return;
   const inRail=layout.main.includes(id),from=inRail?layout.main:layout.more,to=layout[state.targetGroup],oldIndex=from.indexOf(id);
   if(oldIndex<0)return;
   if(to===layout.main&&!inRail&&to.length>=maxMainTiles)layout.more.unshift(to.pop());
   from.splice(from.indexOf(id),1);
   const targetIndex=to.indexOf(state.beforeId);
   to.splice(targetIndex<0?to.length:targetIndex+Number(state.after),0,id);
   applyLayout();saveLayout();
  }
  function cancelPress(){if(longPress)clearTimeout(longPress.timer);longPress=null;}
  const pressStart=event=>{
   if(event.isPrimary===false||event.button>0||dragState)return;
   cancelPress();blockDragClick=false;
   const tile=event.target?.closest?.('[data-portal-tile]');
   if(!tile||!visible||resources||guestBlocked(tile.dataset.portalTile))return;
   longPress={id:event.pointerId,x:event.clientX,y:event.clientY,timer:setTimeout(()=>{
    longPress=null;
    if(!visible||resources||tile.hidden||guestBlocked(tile.dataset.portalTile))return;
    gesture=null;dragState={tile,id:event.pointerId,targetGroup:'',beforeId:'',after:false};blockDragClick=true;
    document.body?.classList?.add('portal-drag-active');tile.classList?.add('portal-tile-dragging');
    try{tile.setPointerCapture?.(event.pointerId);}catch{}
    dropPreview(event);
   },520)};
  };
  const pressMove=event=>{
   if(dragState&&dragState.id===event.pointerId){dropPreview(event);return;}
   if(longPress&&longPress.id===event.pointerId&&Math.hypot(event.clientX-longPress.x,event.clientY-longPress.y)>10)cancelPress();
  };
  const pressEnd=event=>{
   if(longPress&&longPress.id===event.pointerId)cancelPress();
   if(dragState&&dragState.id===event.pointerId){dropPreview(event);finishDrag();}
  };
  for(const surface of [main,nav].filter(Boolean)){
   surface.addEventListener('pointerdown',pressStart);
   surface.addEventListener('pointermove',pressMove);
   surface.addEventListener('pointerup',pressEnd);
   surface.addEventListener('pointercancel',event=>{
    if(longPress&&longPress.id===event.pointerId)cancelPress();
    if(dragState&&dragState.id===event.pointerId)finishDrag(true);
   });
   surface.addEventListener('lostpointercapture',event=>{if(dragState&&dragState.id===event.pointerId)finishDrag(true);});
   surface.addEventListener('contextmenu',event=>{if(event.target?.closest?.('[data-portal-tile]'))event.preventDefault();});
   surface.addEventListener('click',event=>{if(blockDragClick&&event.detail!==0){blockDragClick=false;event.preventDefault();event.stopImmediatePropagation();}},true);
   surface.addEventListener('touchmove',event=>{if(dragState)event.preventDefault();},{passive:false});
  }
  $('challenge-open')?.addEventListener('click',()=>jump('portal-challenge'));
  $('challenge-back')?.addEventListener('click',()=>jump('portal-points'));
  function swipeOrder(){return [...layout.main.filter(id=>pages[id]&&!guestBlocked(id)&&id!=='theater-phone-section'),'deckel-more'];}
  let suppressClickUntil=0;
  main?.addEventListener('pointerdown',event=>{
   gesture=null;suppressClickUntil=0;
   if(!visible||dragState||!swipeOrder().includes(current)||event.pointerType!=='touch'||!event.isPrimary||event.clientX<32||event.clientX>g.innerWidth-32)return;
   if(event.target?.closest?.('input,select,textarea,[role="slider"],[contenteditable]:not([contenteditable="false"]),[data-no-swipe]')||document.activeElement?.matches?.('input,select,textarea')||g.getSelection?.()?.isCollapsed===false)return;
   for(let el=event.target;el&&el!==main;el=el.parentElement)if(el.scrollWidth>el.clientWidth+2&&/auto|scroll/.test(g.getComputedStyle?.(el).overflowX||''))return;
   gesture={id:event.pointerId,x:event.clientX,y:event.clientY,time:event.timeStamp,page:current,direction:0};
  });
  function move(event){
   const start=gesture;if(!start||event.pointerId!==start.id||!visible||start.page!==current)return;
   const dx=event.clientX-start.x,dy=event.clientY-start.y,x=Math.abs(dx),y=Math.abs(dy),elapsed=event.timeStamp-start.time;
   if(elapsed<0||elapsed>1200){gesture=null;return;}
   if(!start.direction){if(Math.max(x,y)<12)return;if(y>x*1.25){gesture=null;return;}if(x<y*1.25)return;start.direction=Math.sign(dx);}
   // Lock the initial direction. Reversing a gesture must never change the page backwards.
   if(dx*start.direction<0){gesture=null;return;}
   if(x<48||x<y*1.25)return;
   gesture=null;suppressClickUntil=Date.now()+1500;
   const order=swipeOrder(),next=order[order.indexOf(start.page)+(start.direction<0?1:-1)];if(next)jump(next);
  }
  main?.addEventListener('pointermove',move);
  main?.addEventListener('pointercancel',()=>{gesture=null;});
  main?.addEventListener('pointerup',event=>{move(event);gesture=null;});
  // A swipe starting on a reply/date button must not activate that button on release.
  main?.addEventListener('click',event=>{if(Date.now()<suppressClickUntil){suppressClickUntil=0;event.preventDefault();event.stopImmediatePropagation();}},true);
  if(g.history?.replaceState)g.history.replaceState({...g.history.state,portalPage:current},'');
  g.addEventListener('popstate',event=>{if(pages[event.state?.portalPage]||event.state?.portalPage==='phone-menu'){if(jump(event.state.portalPage,false)===false)g.history?.pushState({...g.history.state,portalPage:current},'');}});
  g.addEventListener('hashchange',()=>{forgetResume();current='portal-section';sync();});
  g.addEventListener('portal-agenda-ready',()=>{if(!g.DeckelStartup?.isActive?.())finishStart();});
  let fullHeight=g.visualViewport?.height||g.innerHeight,fullWidth=g.innerWidth;
  function fitKeyboard(){
   const viewport=g.visualViewport;
   // Pinch zoom is not a keyboard resize. Keep native magnification available.
   if(viewport?.scale&&Math.abs(viewport.scale-1)>.05)return;
   const active=document.activeElement,focused=active?.matches?.('input,select,textarea'),height=viewport?.height||g.innerHeight;
   if(!Number.isFinite(height)||height<=0)return;
   if(g.innerWidth!==fullWidth){fullWidth=g.innerWidth;fullHeight=Math.max(height,g.innerHeight||height);}
   const keyboard=Boolean(focused&&height<fullHeight-100);
   document.body.classList.toggle('keyboard-open',keyboard);
   if(keyboard){
    document.documentElement?.style.setProperty('--portal-viewport-height',height+'px');
    const bounds=active?.getBoundingClientRect?.(),top=viewport?.offsetTop||0;
    if(bounds&&(bounds.top<top+12||bounds.bottom>top+height-12))active.scrollIntoView?.({block:'center',inline:'nearest',behavior:'instant'});
   }else{document.documentElement?.style.removeProperty('--portal-viewport-height');if(!focused)fullHeight=height;}
  }
  document.addEventListener('focusin',fitKeyboard);
  document.addEventListener('focusout',()=>{
   // Wait until focus has reached the next field before restoring the menu.
   if(g.requestAnimationFrame)g.requestAnimationFrame(fitKeyboard);else fitKeyboard();
  });
  g.visualViewport?.addEventListener('resize',fitKeyboard);
  g.addEventListener('resize',fitKeyboard);
  sync();
 }
 g.DeckelMobile={show,jump,sync,finishStart,cancelAutomaticFocus:()=>{pendingStartFocus=false;forgetResume();},suspend,hasResume,saveUpdateView,takeUpdateView,resumeReply:()=>resumeView?.replyPrompt===true,isResources:()=>resources};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})(globalThis);
