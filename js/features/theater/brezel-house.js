(function(g){
 'use strict';
 // A name is only an identity within its transferred group: never merge names across tables.
 function individualBrezelRanking(groups){
  const ranked=groups.flatMap(group=>(group.ranking??[]).filter(row=>Number.isSafeInteger(row.pretzels)&&row.pretzels>0).map(row=>({name:row.name,group:group.name,groupId:group.id,pretzels:row.pretzels})))
   .sort((a,b)=>b.pretzels-a.pretzels||a.name.localeCompare(b.name,'de')||a.group.localeCompare(b.group,'de',{numeric:true})||String(a.groupId).localeCompare(String(b.groupId)));
  let place=0;
  return ranked.map((row,i)=>{if(!i||row.pretzels!==ranked[i-1].pretzels)place=i+1;return {...row,place};});
 }
 // Only flag a provisional leading value if every displayed player has a comparable number of confirmed throws.
 function comparableLiveLeaders(current,rows){
  if(!current||rows.length<2||rows.some(row=>!row.live))return new Set();
  const count=rows[0].live.entered;
  if(!Number.isSafeInteger(count)||count<1||rows.some(row=>row.live.entered!==count))return new Set();
  const best=(current.order==='lowest'?Math.min:Math.max)(...rows.map(row=>row.live.points));
  return new Set(rows.filter(row=>row.live.points===best).map(row=>row.live));
 }
 if(typeof module!=='undefined'&&module.exports)module.exports={individualBrezelRanking,comparableLiveLeaders};
 if(!g.document)return;
 const $=id=>document.getElementById(id);
 function node(tag,text,cls){
  const n=document.createElement(tag);
  if(text!==undefined)n.textContent=text;
  if(cls)n.className=cls;
  return n;
 }
 const root=$('brezelHouseView'),groups=$('brezel-house-groups'),leaders=$('brezel-house-leaders'),status=$('brezel-house-status'),button=$('brezel-house-refresh');
 if(!root)return;
 const celebration=$('brezel-house-celebration'),cheerName=$('brezel-house-celebration-name'),cheerPoints=$('brezel-house-celebration-points'),sparks=celebration.querySelector('.brezel-house-fireworks');
 const boards=$('brezel-house-boards'),dayBoards=$('brezel-house-day');
 const leaderBanner=$('brezel-house-lead'),leaderText=$('brezel-house-lead-text');
 const projector=$('brezel-projector-tiles'),projectorLead=$('brezel-projector-lead'),projectorToggle=$('brezel-projector-toggle');
 const salvos=[{at:.9,level:.83},{at:1.55,level:.84},{at:2.22,level:1}];
 const soundToggle=$('brezel-firework-sound'),Audio=g.AudioContext||g.webkitAudioContext;
 let soundContext=null,soundBuffer=null,soundSource=null,soundEnabled=false,soundPending=false;
 function stopSound(){
  if(!soundSource)return;
  const source=soundSource;soundSource=null;
  try{source.stop();}catch{}
 }
 function renderSoundToggle(){
  soundToggle.setAttribute('aria-pressed',String(soundEnabled));
  soundToggle.firstElementChild.textContent=soundEnabled?'🔊':'🔇';
  soundToggle.title=soundEnabled?'Feuerwerkston ausschalten':'Feuerwerkston einschalten und kurz testen';
 }
 function fireworkBuffer(context){
  const rate=context.sampleRate,duration=3.15;
  const buffer=context.createBuffer(1,Math.floor(rate*duration),rate),samples=buffer.getChannelData(0);
  const wet=new Float32Array(samples.length);
  const reports=[...salvos,{at:1.18,level:.62},{at:1.79,level:.56},{at:1.92,level:.48},{at:2.39,level:.54}];
  const pops=[[.98,.11],[1.046,.10],[1.117,.06],[1.27,.13],[1.296,.08],[1.37,.092],[1.416,.062],[1.66,.14],[1.716,.09],[1.862,.073],[2.034,.075],[2.105,.075],[2.287,.15],[2.336,.106],[2.473,.095],[2.527,.072],[2.606,.061],[2.681,.038],[2.778,.028]];
  let grainSeed=36993;
  const nextGrain=()=>{grainSeed=(Math.imul(grainSeed,1664525)+1013904223)>>>0;return grainSeed/4294967296;};
  const fuse=[];
  for(let at=.025;at<.885;){
   const progress=at/.9;
   fuse.push([at,(.09+.18*nextGrain())*(.62+.62*progress)]);
   at+=.009+nextGrain()*(.033-.019*progress);
  }
  const reflections=[[.037,.23],[.082,-.15],[.139,.11],[.211,.074],[.293,-.042]].map(([time,gain])=>[Math.round(time*rate),gain]);
  const filter=hz=>1-Math.exp(-2*Math.PI*hz/rate);
  const slow=filter(105),fast=filter(1150),air=filter(4700),damp=filter(850);
  let seed=8129,bass=0,body=0,edge=0,blur=0,peak=0,fuseIndex=0;
  // A noise impulse and irregular secondary reports, not a pitched or musical tone.
  for(let i=0;i<samples.length;i++){
   const t=i/rate;
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   const noise=seed/2147483648-1;
   bass+=slow*(noise-bass);body+=fast*(noise-body);edge+=air*(noise-edge);
   let report=0;
   for(const {at,level} of reports){
    const age=t-at;
    if(age<0||age>.7)continue;
    const snap=.63*(edge-body)*Math.exp(-age*142);
    const pressure=.91*body*Math.exp(-age*52)+2.05*bass*Math.exp(-age*16);
    const rush=.10*(body-bass)*Math.exp(-age*6.8);
    report+=level*(snap+pressure+rush)*Math.min(1,age/.0018);
   }
   let sparks=0;
   for(const [time,level] of pops){
    const age=t-time;
    if(age>=0&&age<.045)sparks+=level*Math.min(1,age/.0009)*Math.exp(-age*185);
   }
   let ignition=0;
   if(t<.93){
    while(fuseIndex<fuse.length&&fuse[fuseIndex][0]<t-.038)fuseIndex++;
    for(let j=fuseIndex;j<fuse.length&&fuse[j][0]<=t;j++){
     const [at,level]=fuse[j],age=t-at;
     ignition+=level*Math.min(1,age/.0012)*Math.exp(-age*195);
    }
    const hiss=.055*Math.min(1,t/.085)*Math.min(1,(.93-t)/.11)*(.6+.4*t/.93);
    ignition+=hiss;
   }
   const grain=(edge-.74*body)*(sparks+ignition);
   const dry=report+grain;
   blur+=damp*(dry-blur);
   wet[i]=blur;
   let mixed=dry;
   for(const [offset,gain] of reflections)if(i>=offset)mixed+=wet[i-offset]*gain;
   samples[i]=mixed*Math.min(1,(duration-t)/.10);
   peak=Math.max(peak,Math.abs(samples[i]));
  }
  if(peak)for(let i=0;i<samples.length;i++)samples[i]*=.38/peak;
  return buffer;
 }
 function playSound(){
  if(!soundEnabled||soundContext?.state!=='running'||root.hidden||document.hidden||!root.classList.contains('brezel-projected'))return;
  try{
   stopSound();
   const source=soundContext.createBufferSource();
   source.buffer=soundBuffer;
   source.connect(soundContext.destination);
   source.onended=()=>{source.disconnect();if(soundSource===source)soundSource=null;};
   soundSource=source;source.start();
  }catch{stopSound();}
 }
 if(!Audio)soundToggle.hidden=true;
 soundToggle.addEventListener('click',async()=>{
  if(soundPending||!Audio||root.hidden)return;
  if(soundEnabled){soundEnabled=false;stopSound();renderSoundToggle();return;}
  soundPending=true;
  try{
   soundContext ||= new Audio();
   if(soundContext.state!=='running')await soundContext.resume();
   if(soundContext.state!=='running'||root.hidden||!root.classList.contains('brezel-projected'))return;
   soundBuffer ||= fireworkBuffer(soundContext);
   soundEnabled=true;renderSoundToggle();
   if(celebration.hidden)playSound(); // A short speaker check on the enabling tap.
  }catch{/* The silent view remains available if playback is not permitted. */}
  finally{soundPending=false;}
 });
 const wide=g.matchMedia('(min-width:1000px) and (min-height:540px) and (min-aspect-ratio: 8/5)');
 let projectorChoice=null;
 function syncProjector(){
  const active=wide.matches&&projectorChoice!==false;
  root.classList.toggle('brezel-projected',active);
  if(!active)stopSound();
  projectorToggle.setAttribute('aria-pressed',String(active));
  projectorToggle.textContent=active?'Details':'Leinwand';
 }
 projectorToggle.addEventListener('click',()=>{projectorChoice=!root.classList.contains('brezel-projected');syncProjector();});
 wide.addEventListener('change',syncProjector);
 syncProjector();
 const reset=$('brezel-house-reset'),dialog=$('brezel-house-reset-dialog');
 const dayFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'});
 const day=()=>dayFormat.format(Date.now());
 const groupTone=entry=>String(Array.from(String(entry.id??entry.name)).reduce((color,char)=>(color*31+char.codePointAt(0))%4,0));
 const queue=[];
 let resetting=false,loadedSource=null,viewDay=null,renderedSnapshot=null;
 let generation=0,watchEpoch=0,watching=false,pollTimer,showTimer;
 function stopCelebrations(){
  watchEpoch++;watching=false;clearTimeout(pollTimer);clearTimeout(showTimer);stopSound();
  queue.length=0;celebration.hidden=true;cheerName.textContent='';sparks.replaceChildren();
 }
 function showCelebration(){
  if(!celebration.hidden||!queue.length||root.hidden||document.hidden||!g.eventDeviceReady()||viewDay!==day())return;
  const event=queue.shift();
  if(Date.now()>event.until){showCelebration();return;}
  celebration.dataset.points=String(event.points);cheerName.textContent=event.name;cheerPoints.textContent=event.points+' Punkte!';sparks.replaceChildren();
  for(let i=0;i<36;i++){
   const spark=node('i'),burst=Math.floor(i/12),ray=i%12;
   spark.dataset.burst=String(burst);
   spark.style.setProperty('--angle',(ray*30+burst*11)+'deg');
   spark.style.setProperty('--radius','min('+((ray%3+4)*3)+'vmin,'+(95+(ray%3)*37)+'px)');
   spark.style.setProperty('--offset',Math.round(salvos[burst].at*1000)+'ms');
   sparks.append(spark);
  }
  // Confetti drifts across the full projection without flashing or blocking the board.
  for(let i=0;i<32;i++){
   const confetti=node('span',undefined,'brezel-party-confetti');
   confetti.style.setProperty('--x',((i*37+9)%100)+'%');
   confetti.style.setProperty('--drift',(((i*19)%37)-18)+'vw');
   confetti.style.setProperty('--delay',((i%8)*.16)+'s');
   confetti.style.setProperty('--spin',((i%2?-1:1)*(360+(i%5)*90))+'deg');
   confetti.style.setProperty('--fall',(2.4+(i%4)*.26)+'s');
   sparks.append(confetti);
  }
  celebration.hidden=false;
  playSound();
  showTimer=setTimeout(()=>{celebration.hidden=true;cheerName.textContent='';sparks.replaceChildren();showCelebration();},3800);
 }
 function startCelebrations(connection){
  if(watching)return;
  watching=true;
  const epoch=++watchEpoch,key='brezel-house-celebration-cursor:'+connection.source;
  let after=0,nextRankCheck=Date.now()+2300;
  try{const saved=Number(g.sessionStorage.getItem(key));if(Number.isSafeInteger(saved)&&saved>0)after=saved;}catch{}
  const poll=async()=>{
   if(epoch!==watchEpoch||root.hidden||!g.eventDeviceReady())return;
   if(viewDay!==day()){reloadDay();return;}
   try{
    if(!document.hidden){
     const result=await g.DrinksPush.request(connection,'/admin/portal/brezel/celebrations',{source:connection.source,after,withPoints:true});
     if(epoch!==watchEpoch||root.hidden||document.hidden||!g.eventDeviceReady()||viewDay!==day())return;
     for(const event of result?.events??[]){
      if(!Number.isSafeInteger(event.id)||event.id<=after||typeof event.name!=='string')continue;
      after=event.id;queue.push({name:event.name,points:event.points===6?6:300,until:Date.now()+15000});
     }
     if(queue.length>12)queue.splice(0,queue.length-12);
     if(after>0)try{g.sessionStorage.setItem(key,String(after));}catch{}
     showCelebration();
     if(Date.now()>=nextRankCheck&&!resetting&&loadedSource===connection.source){
      nextRankCheck=Date.now()+2300;
      const snapshot=await g.DrinksPush.request(connection,'/admin/portal/brezel/list',{source:connection.source});
      if(epoch===watchEpoch&&!root.hidden&&!document.hidden&&!resetting&&viewDay===day()&&g.eventDeviceReady()&&!dialog.open)render(snapshot.groups??[]);
     }
    }
   }catch{/* The rank view should remain usable during a poll failure. */}
   finally{if(epoch===watchEpoch&&!root.hidden)pollTimer=setTimeout(poll,2300);}
  };
  poll();
 }
 function clear(){renderedSnapshot=null;generation++;loadedSource=null;viewDay=null;if(dialog.open)dialog.close('cancel');stopCelebrations();groups.replaceChildren();leaders.replaceChildren();projector.replaceChildren();projectorLead.hidden=true;leaderBanner.hidden=true;leaderText.textContent='';boards.hidden=dayBoards.hidden=true;status.textContent='';button.disabled=false;reset.disabled=true;}
 function groupCard(entry,index,inLead){
  const card=node('article',undefined,'brezel-house-card');
  card.dataset.tone=groupTone(entry);
  const title=node('h4',entry.name);
  title.id='brezel-house-group-'+(index+1);
  card.setAttribute('aria-labelledby',title.id);
  const titleBar=node('header',undefined,'brezel-house-card-title');
  const meta=node('div',undefined,'brezel-house-card-meta');
  if(inLead)meta.append(node('span','Spitzenreiter','brezel-house-lead-badge'));
  titleBar.append(title,meta);
  const remaining=entry.progress?.setsRemaining;
  if(Number.isInteger(remaining))meta.append(node('span',entry.progress.cancelled?'Partie vorzeitig beendet':remaining===0?'Partie beendet':remaining===1?'Noch 1 Satz zu spielen':'Noch '+remaining+' Sätze zu spielen','brezel-house-set-progress'));
  else meta.append(node('span',entry.ranking.length+(entry.ranking.length===1?' Person':' Personen')));
  if(remaining===0)card.classList.add('brezel-house-closed');
  card.append(titleBar);
  if(entry.liveSet){
   const current=entry.liveSet,live=node('section',undefined,'brezel-house-live');
   const label=node('h5','Live-Zwischenstand'),header=node('div',undefined,'brezel-house-section-title');
   label.id=title.id+'-live';
   header.append(label,node('span','Satz '+current.setIndex+' von '+entry.progress.setCount,'brezel-house-live-badge'));
   live.append(header,node('p',(current.order==='lowest'?'Kleinste':'Höchste')+' Summe gewinnt','brezel-house-caption'));
   if(!current.rows.length)live.append(node('p','Noch keine Einträge bestätigt.','brezel-house-caption'));
   else{
    const liveTable=node('table',undefined,'brezel-house-ranking');
    liveTable.setAttribute('aria-labelledby',label.id);
    const top=liveTable.createTHead().insertRow();
    for(const text of ['Name','Punkte','Einträge']){
     const cell=node('th',text);cell.scope='col';top.append(cell);
    }
    const body=liveTable.createTBody(),number=new Intl.NumberFormat('de-DE');
    for(const player of current.rows){
     const row=body.insertRow(),name=node('th',player.name);name.scope='row';
     row.append(name,node('td',number.format(player.points),'brezel-house-score'),node('td',player.entered+'/'+current.rounds));
    }
    live.append(liveTable);
   }
   card.append(live);
  }
  const table=node('table',undefined,'brezel-house-ranking');
  const finishedTitle=node('h5','Brezelwertung', 'brezel-house-finished-title');
  finishedTitle.id=title.id+'-finished';
  table.setAttribute('aria-labelledby',title.id+' '+finishedTitle.id);
  const header=table.createTHead().insertRow();
  for(const label of ['Platz','Name','Brezeln']){
   const cell=node('th',label);cell.scope='col';header.append(cell);
  }
  const body=table.createTBody();
  for(const item of entry.ranking){
   const row=body.insertRow(),place=node('td');
   place.append(node('span',String(item.place),'brezel-house-place'));
   if(item.place===1&&item.pretzels>0)row.className='brezel-house-winner';
   const name=node('th',item.name);name.scope='row';
   row.append(place,name,node('td',String(item.pretzels),'brezel-house-score'));
  }
  if(entry.ranking.length)card.append(finishedTitle,table);
  else card.append(node('p',entry.noEligiblePlayers?'Noch keine gewerteten Spieler.':'Noch kein Satz abgeschlossen.','brezel-house-empty'));
  if(entry.bestRounds.length){
   const records=node('footer',undefined,'brezel-house-records');
   for(const record of entry.bestRounds){
    const metric=node('div',undefined,'brezel-house-record');
    metric.append(node('span',record.order==='lowest'?'Niedrigste Einzelrunde':'Höchste Einzelrunde'),
     node('strong',record.points+' Punkte'),node('span',record.names.join(', ')));
    records.append(metric);
   }
   card.append(records);
  }
  return card;
 }
 function summarySection(title,description){
  const card=node('section',undefined,'brezel-house-summary-section');
  card.append(node('h4',title),node('p',description,'brezel-house-caption'));
  return card;
 }
 function milestoneCard(values,order,expanded){
  const low=order==='lowest',target=low?'6er':'300er';
  const modes=values.flatMap(group=>(group.milestones??[]).filter(entry=>entry.order===order).map(entry=>({...entry,group:group.name})));
  if(!modes.length)return null;
  const card=summarySection('Meiste '+target,low?'Sätze mit Niedrigstwertung':'Sätze mit Höchstwertung');
  card.classList.add('brezel-house-milestones');
  const hits=modes.flatMap(mode=>mode.hits.map(item=>({...item,group:mode.group})))
   .sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'de')||a.group.localeCompare(b.group,'de',{numeric:true}));
  const number=new Intl.NumberFormat('de-DE');
  const listing=items=>{
   const list=node('ol',undefined,'brezel-house-standings brezel-house-hit-list');
   for(const hit of items){
    const row=node('li'),player=node('span');
    player.append(node('strong',hit.name),node('small',hit.group));
    row.append(node('span',hit.place+'.','brezel-house-place'),player,node('strong',number.format(hit.count)+'×'));
    list.append(row);
   }
   return list;
  };
  if(hits.length){
   let place=0;
   const ranked=hits.map((hit,index)=>{
    if(!index||hit.count!==hits[index-1].count)place=index+1;
    return {...hit,place};
   });
   card.append(listing(ranked.slice(0,5)));
   if(ranked.length>5){
    const details=node('details');details.dataset.hitOrder=order;details.open=expanded;
    details.append(node('summary','Weitere Treffer ('+(ranked.length-5)+')'),listing(ranked.slice(5)));
    card.append(details);
   }
  }else card.append(node('p','Noch kein '+target+' bestätigt.','brezel-house-caption'));
  const sets=modes.filter(mode=>mode.bestSet);
  if(sets.length){
   const points=(low?Math.min:Math.max)(...sets.map(mode=>mode.bestSet.points));
   const records=node('div',undefined,'brezel-house-set-record');
   records.append(node('h5','Bester Satz'),node('strong',number.format(points)+' Punkte','brezel-house-record-score'));
   const holders=node('ul',undefined,'brezel-house-holders');
   for(const mode of sets.filter(entry=>entry.bestSet.points===points)){
    for(const player of mode.bestSet.holders){
     const row=node('li');
     row.append(node('strong',player.name),node('span',mode.group+' · '+player.rounds+(player.rounds===1?' Runde':' Runden')));
     holders.append(row);
    }
   }
   records.append(holders);card.append(records);
  }
  return card;
 }
 function winnerTree(players,expanded){
  const card=summarySection('Gewinnbaum','Meiste gewonnene Brezeln · alle Tische');
  card.classList.add('brezel-winner-tree-card');
  if(!players.length){card.append(node('p','Noch keine Brezel gewonnen.','brezel-house-caption'));return card;}
  const ranks=new Map();
  for(const player of players){if(!ranks.has(player.place))ranks.set(player.place,[]);ranks.get(player.place).push(player);}
  const levels=[...ranks];
  function tree(entries){
   const list=node('ol',undefined,'brezel-winner-tree');
   for(const [place,names] of entries){
    const row=node('li',undefined,'brezel-winner-level'),header=node('div',undefined,'brezel-winner-level-head');
    if(place===1)row.classList.add('brezel-winner-first');
    header.append(node('strong',place+'. Platz'),node('strong',names[0].pretzels+' 🥨'));
    const people=node('ul',undefined,'brezel-winner-people');
    names.forEach(player=>{const line=node('li');line.append(node('strong',player.name),node('small',player.group));people.append(line);});
    row.append(header,people);list.append(row);
   }
   return list;
  }
  card.append(tree(levels.slice(0,3)));
  if(levels.length>3){const more=node('details');more.dataset.winnerTree='true';more.open=expanded;more.append(node('summary','Weitere Plätze'),tree(levels.slice(3)));card.append(more);}
  return card;
 }
 function renderLeaders(values,ranked,players){
  const expanded=new Set([...leaders.querySelectorAll('details[open][data-hit-order]')].map(entry=>entry.dataset.hitOrder));
  const winnerExpanded=!!leaders.querySelector('details[open][data-winner-tree]');
  leaders.replaceChildren();dayBoards.hidden=!values.length;
  if(!values.length)return;
  const groupsCard=summarySection('Gruppenvergleich','Gewonnene Brezeln je Gruppe');
  const list=node('ul',undefined,'brezel-house-standings');
  let place=0;
  ranked.forEach((group,i)=>{
   if(!i||group.total!==ranked[i-1].total)place=i+1;
   const row=node('li');
   if(place===1&&group.total>0)row.className='brezel-projector-first';
   row.append(node('span',place+'.','brezel-house-place'),node('span',group.entry.name),node('strong',String(group.total)));
   list.append(row);
  });
  groupsCard.append(list);
  const individual=summarySection('Einzelrekord','Einzelwert aus abgeschlossenen Sätzen');
  const records=values.flatMap(group=>{
   const record=group.highestRound??group.bestRounds.find(item=>item.order==='highest');
   return record?[{group:group.name,points:record.points,names:record.names}]:[];
  });
  if(records.length){
   const highest=Math.max(...records.map(record=>record.points));
   individual.append(node('strong',highest+' Punkte','brezel-house-record-score'));
   const holders=node('ul',undefined,'brezel-house-holders');
   for(const record of records.filter(record=>record.points===highest)){
    for(const name of record.names){
     const row=node('li');row.append(node('strong',name),node('span',record.group));holders.append(row);
    }
   }
   individual.append(holders);
  }else individual.append(node('p','Noch kein Höchstwert übertragen.'));
  if(values.some(group=>group.ranking.length&&!group.highestRound))individual.append(node('p','Für einen vollständigen Vergleich ältere Ergebnisse erneut übertragen.','brezel-house-caption'));
  leaders.append(winnerTree(players,winnerExpanded),groupsCard,individual);
  for(const order of ['highest','lowest']){const card=milestoneCard(values,order,expanded.has(order));if(card)leaders.append(card);}
 }
 // The fixed projection shares the same authorized snapshot and rankings as the detail view.
 const de=new Intl.NumberFormat('de-DE');
 function projectorTile(title,cls){
  const card=node('article',undefined,'brezel-projector-tile '+cls),head=node('header');
  head.append(node('h3',title));card.append(head);
  return {card,head};
 }
 function projectorNote(parent,text,cls='brezel-projector-note'){parent.append(node('p',text,cls));}
 function projectorGroup(entry,ranking,leading){
  const {card,head}=projectorTile(entry.name,'brezel-house-card');
  card.dataset.tone=groupTone(entry);
  const title=head.firstElementChild;
  title.title=entry.name;
  if(entry.name.length>36)title.className='brezel-projector-long';
  const progress=entry.progress,current=entry.liveSet;
  const stage=progress?.cancelled?'Vorzeitig beendet':progress?.setsRemaining===0?'Partie beendet':current?'Satz '+current.setIndex+'/'+progress.setCount+' · '+(current.order==='lowest'?'Tief':'Hoch')+' · '+progress.setsRemaining+' offen':Number.isInteger(progress?.setsRemaining)?'Nächster Satz · Noch '+progress.setsRemaining:'';
  card.dataset.stage=progress?.cancelled?'paused':progress?.setsRemaining===0?'finished':current?'live':'waiting';
  const meta=node('div',undefined,'brezel-projector-group-meta');
  const tally=node('strong',ranking.total+' 🥨'+(ranking.total>0?' · Tischrang '+ranking.place:''),'brezel-projector-group-tally');
  if(leading)tally.classList.add('brezel-projector-group-lead');
  meta.append(tally);
  if(stage){
   const state=node('span',stage,'brezel-projector-group-state');
   state.title=current?stage+' · Noch '+progress.setsRemaining+' Sätze inklusive laufendem Satz':stage;
   meta.append(state);
  }
  head.append(meta);
  const table=node('table',undefined,'brezel-projector-table');
  table.setAttribute('aria-label','Spielstand '+entry.name);
  const labels=['Rang / Name','🥨',...(current?[current.order==='lowest'?'Live tief':'Live hoch']:[])];
  const header=table.createTHead().insertRow();
  for(const label of labels){const cell=node('th',label);cell.scope='col';if(label==='🥨')cell.setAttribute('aria-label','Brezeln');header.append(cell);}
  const rows=entry.ranking.map(x=>({...x})),liveRows=current?.rows??[];
  // A displayed name can occur twice; consume the matched live row once.
  const key=x=>x.name;
  const byName=new Map();
  for(const row of liveRows){const name=key(row);if(!byName.has(name))byName.set(name,[]);byName.get(name).push(row);}
  for(const row of rows)row.live=byName.get(key(row))?.shift();
  for(const players of byName.values())for(const row of players)rows.push({name:row.name,live:row});
  const liveLeaders=comparableLiveLeaders(current,rows);
  const list=table.createTBody(),limit=8;
  for(const player of rows.slice(0,limit)){
   const row=list.insertRow(),name=node('th',(player.place?player.place+'. ':'')+player.name);
   name.title=player.name;name.scope='row';
   if(player.place===1&&player.pretzels>0)row.className='brezel-projector-winner';
   row.append(name,node('td',String(player.pretzels??0)));
   if(current){
    const live=node('td',undefined,'brezel-projector-live-cell');
    if(player.live){
     live.append(node('strong',de.format(player.live.points)),node('small',player.live.entered+'/'+current.rounds));
     live.title=player.live.points+' Punkte · '+player.live.entered+' von '+current.rounds+' Einträgen';
     if(liveLeaders.has(player.live)){live.classList.add('brezel-projector-live-best');live.title+=' · Live-Bestwert bei gleicher Anzahl Einträge';}
    }else live.textContent='–';
    row.append(live);
   }
  }
  if(rows.length)card.append(table);
  else projectorNote(card,entry.noEligiblePlayers?'Keine gewerteten Spieler':'Noch keine Ergebnisse');
  if(rows.length>limit)projectorNote(card,'+'+(rows.length-limit)+' weitere unter „Details“');
  const records=entry.bestRounds.map(x=>(x.order==='lowest'?'Tief ':'Hoch ')+de.format(x.points)+' · '+x.names.join(', '));
  if(records.length){
   const record=node('p',undefined,'brezel-projector-record');
   for(const line of records)record.append(node('span',line));
   card.append(record);
  }
  return card;
 }
 function renderProjector(values,ranked,inLead,players){
  let groupPlace=0;
  const score=new Map(ranked.map((x,i)=>{if(!i||x.total!==ranked[i-1].total)groupPlace=i+1;return [x.entry,{total:x.total,place:groupPlace}];}));
  const {card,head}=projectorTile('Gesamtauswertung','brezel-projector-summary');
  projectorNote(head,'Alle Spielgruppen · Heute');
  const awarded=ranked.reduce((sum,row)=>sum+row.total,0);
  const treeHeading=node('h4','Gewinnbaum · '+de.format(awarded)+' 🥨 gesamt','brezel-projector-tree-heading');
  treeHeading.title=awarded+' gewonnene Brezeln heute';
  card.append(treeHeading);
  const placements=node('ol',undefined,'brezel-projector-places brezel-projector-winner-tree');
  placements.setAttribute('aria-label','Gewinnbaum: meiste gewonnene Brezeln');
  const levels=new Map();
  for(const player of players){if(!levels.has(player.place))levels.set(player.place,[]);levels.get(player.place).push(player);}
  for(const [place,names] of [...levels].slice(0,3)){
   const first=names[0],line=node('li'),player=node('span',undefined,'brezel-projector-rank-person'),name=node('strong',first.name+(names.length>1?' +'+(names.length-1):''),'brezel-projector-rank-name');
   if(place===1)line.className='brezel-projector-first';
   name.title=names.map(x=>x.name+' · '+x.group).join(', ');
   player.append(name,node('small',first.group));
   line.append(node('span',place+'.','brezel-projector-rank-place'),player,node('strong',first.pretzels+' 🥨','brezel-projector-rank-total'));
   placements.append(line);
  }
  if(placements.childElementCount)card.append(placements);
  else projectorNote(card,'Noch keine Brezel gewonnen.');
  function crossRecord(order){
   const records=values.flatMap(group=>{const r=order==='highest'?(group.highestRound??group.bestRounds.find(x=>x.order==='highest')):group.bestRounds.find(x=>x.order==='lowest');return r?[{...r,group:group.name}]:[];});
   if(!records.length)return null;
   const points=(order==='highest'?Math.max:Math.min)(...records.map(r=>r.points));
   return {points,names:records.filter(r=>r.points===points).flatMap(r=>r.names.map(name=>name+' · '+r.group))};
  }
  const high=crossRecord('highest'),low=crossRecord('lowest');
  const facts=node('dl',undefined,'brezel-projector-facts');
  facts.setAttribute('aria-label','Tagesbestwerte');
  const fact=(label,score,names,tone)=>{
   if(!names.length)return;
   const pair=node('div',undefined,'brezel-projector-fact'),name=node('span',names[0]+(names.length>1?' +'+(names.length-1):''),'brezel-projector-fact-name');
   const value=node('dd');
   pair.dataset.tone=tone;name.title=names.join(', ');
   value.append(name,node('strong',score,'brezel-projector-fact-score'));pair.append(node('dt',label),value);facts.append(pair);
  };
  if(high)fact('Einzel hoch',de.format(high.points)+' P.',high.names,'round');
  if(low)fact('Einzel tief',de.format(low.points)+' P.',low.names,'round');
  for(const [order,label] of [['highest','300er'],['lowest','6er']]){
   const modes=values.flatMap(group=>(group.milestones??[]).filter(x=>x.order===order).map(x=>({...x,group:group.name})));
   const max=Math.max(0,...modes.flatMap(x=>x.hits.map(y=>y.count)));
   const hitNames=modes.flatMap(x=>x.hits.filter(y=>y.count===max).map(y=>y.name+' · '+x.group));
   if(max)fact(label,de.format(max)+'×',hitNames,'hits');
   const sets=modes.filter(x=>x.bestSet).map(x=>({...x.bestSet,group:x.group}));
   if(sets.length){
    const points=(order==='lowest'?Math.min:Math.max)(...sets.map(x=>x.points)),holders=sets.filter(x=>x.points===points).flatMap(x=>x.holders.map(holder=>({...holder,name:holder.name+' · '+x.group})));
    if(holders.length)fact(order==='lowest'?'Satz tief':'Satz hoch',de.format(points)+' P.',holders.map(x=>x.name),'sets');
   }
  }
  if(facts.childElementCount)card.append(facts);
  else projectorNote(card,'Noch keine Tagesbestwerte.');
  projector.dataset.count=String(Math.min(values.length,7));
  const visible=values.slice(0,7).sort((a,b)=>a.name.localeCompare(b.name,'de',{numeric:true}));
  // Scale by the busiest visible table, not by each changing rank, for a calm consistent grid.
  const largest=Math.max(0,...visible.map(entry=>new Set([...entry.ranking.map(x=>x.name),...(entry.liveSet?.rows??[]).map(x=>x.name)]).size));
  projector.dataset.density=largest<=4?'relaxed':largest<=6?'normal':'dense';
  const tiles=visible.map(entry=>projectorGroup(entry,score.get(entry),inLead.has(entry)));
  if(values.length>7)projectorNote(card,'+'+(values.length-7)+' weitere Gruppen unter „Details“');
  // Day winner tree is the permanent top-left overview; tables retain natural order.
  if(tiles.length)tiles.unshift(card);
  projector.replaceChildren(...tiles);
 }
 function reloadDay(){
  if(root.hidden||resetting||viewDay===day())return;
  clear();load();
 }
 function render(values){
  values=values.slice().sort((a,b)=>Number(b.progress?.setsRemaining>0)-Number(a.progress?.setsRemaining>0)||a.name.localeCompare(b.name,'de',{numeric:true})||String(a.id).localeCompare(String(b.id)));
  const snapshot=JSON.stringify(values.map(({updatedAt,...entry})=>entry));
  if(snapshot===renderedSnapshot){reset.disabled=resetting||!values.length;return;}
  renderedSnapshot=snapshot;
  const ranked=values.map(entry=>({entry,total:entry.ranking.reduce((sum,row)=>sum+row.pretzels,0)}))
   .sort((a,b)=>b.total-a.total||a.entry.name.localeCompare(b.entry.name,'de',{numeric:true}));
  const leadingScore=ranked[0]?.total??0;
  const leadingGroups=leadingScore>0?ranked.filter(item=>item.total===leadingScore).map(item=>item.entry):[];
  const inLead=new Set(leadingGroups);
  leaderBanner.hidden=!inLead.size;
  if(inLead.size){
   const label=inLead.size===1?'Tisch-Spitzenreiter: ':'Tische gleichauf an der Spitze: ';
   leaderText.replaceChildren(node('strong',label),document.createTextNode(leadingGroups.map(entry=>entry.name).join(', ')+' · '+leadingScore+(leadingScore===1?' Brezel':' Brezeln')));
  }else leaderText.textContent='';
  const players=individualBrezelRanking(values),playerLeaders=players.filter(x=>x.place===1);
  projectorLead.hidden=!playerLeaders.length;
  const champion=playerLeaders[0];
  projectorLead.textContent=champion?'🏆 Brezelspitze: '+champion.name+' · '+champion.group+(playerLeaders.length>1?' +'+(playerLeaders.length-1):'')+' · '+champion.pretzels+(champion.pretzels===1?' Brezel':' Brezeln'):'';
  projectorLead.title=playerLeaders.map(x=>x.name+' · '+x.group).join(', ');
  renderProjector(values,ranked,inLead,players);
  renderLeaders(values,ranked,players);
  boards.hidden=!values.length;
  groups.replaceChildren(...values.map((entry,index)=>groupCard(entry,index,inLead.has(entry))));
  reset.disabled=resetting||!values.length;
  status.textContent=values.length===1?'1 Spielgruppe':values.length?values.length+' Spielgruppen':'Heute noch keine Rangliste übertragen.';
 }
 async function load(){
  if(root.hidden||resetting||!g.eventDeviceReady({notice:true}))return;
  const token=++generation;renderedSnapshot=null;stopCelebrations();loadedSource=null;viewDay=day();button.disabled=true;reset.disabled=true;status.textContent='Ranglisten werden geladen …';
  try{
   const connection=await g.DrinksCentral.connection();if(token!==generation||root.hidden)return;
   if(!connection)throw new Error('Zuerst den Kontodienst in der Verwaltung verbinden.');
   startCelebrations(connection);
   const result=await g.DrinksPush.request(connection,'/admin/portal/brezel/list',{source:connection.source});
   if(token===generation&&!root.hidden&&g.eventDeviceReady()){if(viewDay!==day()){reloadDay();return;}loadedSource=connection.source;render(result.groups??[]);}
  }catch(error){if(token===generation&&!root.hidden)status.textContent=error.message||'Ranglisten derzeit nicht erreichbar.';}
  finally{if(token===generation)button.disabled=false;}
 }
 reset.addEventListener('click',()=>{
  if(root.hidden||resetting||!g.eventDeviceReady({notice:true}))return;
  dialog.returnValue='cancel';
  dialog.showModal();
 });
 dialog.addEventListener('close',async()=>{
  if(dialog.returnValue!=='reset'||root.hidden||resetting||reset.disabled||!loadedSource||!g.eventDeviceReady({notice:true}))return;
  const token=++generation,source=loadedSource;
  loadedSource=null;
  resetting=true;reset.disabled=button.disabled=true;
  status.textContent='Brezel-Ergebnisse werden zurückgesetzt …';
  try{
   const connection=await g.DrinksCentral.connection();
   if(token!==generation||root.hidden||!g.eventDeviceReady())return;
   if(!connection||connection.source!==source)throw new Error('Die Verbindung wurde geändert.');
   stopCelebrations();
   const result=await g.DrinksPush.request(connection,'/admin/portal/brezel/reset',{source:connection.source,confirmReset:true});
   if(result?.reset!==true)throw new Error('Zurücksetzen nicht bestätigt. Bitte zuerst aktualisieren.');
   if(token!==generation||root.hidden||!g.eventDeviceReady())return;
   render([]);status.textContent='Brezel-Ergebnisse zurückgesetzt.';
   startCelebrations(connection);
  }catch{
   if(token===generation&&!root.hidden)status.textContent='Zurücksetzen nicht bestätigt. Bitte zuerst aktualisieren.';
  }finally{
   resetting=false;
   if(token===generation)button.disabled=false;
   else if(!root.hidden)load();
  }
 });
 button.addEventListener('click',load);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stopSound();else reloadDay();});
 g.setInterval(()=>{if(!document.hidden)reloadDay();},15000);
 g.BrezelHouse={clear,load};
})(globalThis);
