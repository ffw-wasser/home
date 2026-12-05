/* Local game with several sets, each with its own scoring rule. */
(function(g){
 'use strict';
 const key='h2o-brezel-game-v2',legacyKey='h2o-brezel-sheet-v1',maxPlayers=30,maxRounds=99,maxSets=20;
 const empty=()=>({order:'highest',setOrders:[],players:[],rounds:3,active:0,step:0,setCount:1,setIndex:1,started:false,finished:false});
 const dayFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'});
 const berlinDay=(now=Date.now())=>dayFormat.format(now);
 const validDay=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value);
 const dailyEntries=(history,day=berlinDay())=>history.filter(entry=>entry.day===day);
 const isScore=n=>Number.isSafeInteger(n)&&Math.abs(n)<=999999;
 const validName=name=>typeof name==='string'&&name.trim()&&name.length<=40;
 const orderOf=value=>value==='lowest'?'lowest':'highest';
 const scoringLabel=order=>(order==='lowest'?'Kleinste':'Höchste')+' Gesamtsumme gewinnt.';
 const setOrdersOf=(values,count)=>Array.from({length:count},(_,i)=>
  ['highest','lowest'].includes(values?.[i])?values[i]:null);
 const orderFor=(game,index=game.setIndex??1)=>orderOf(game.setOrders?.[index-1]??game.order);
 const celebrationPoints=order=>order==='lowest'?6:300;
 function scoreAfterKey(current,key,replace=false){
  if(key==='Backspace'){const shorter=current.slice(0,-1);return shorter==='-'?'':shorter;}
  if(key==='sign')return current&&Number(current)!==0?String(-Number(current)):current;
  if(!/^[0-9]$/.test(key))return current;
  const next=Number((replace?'':current)+key);
  return isScore(next)?String(next):null;
 }

 const setsOf=value=>Number.isInteger(value)&&value>=1&&value<=maxSets?value:1;
 const roundsOf=value=>Number.isInteger(value)&&value>=1&&value<=maxRounds?value:3;
 const scoresOf=(scores,count)=>Array.from({length:count},(_,i)=>isScore(scores?.[i])?scores[i]:null);
 const missedRounds=player=>Array.isArray(player.missed)?[...new Set(player.missed.filter(i=>Number.isInteger(i)&&i>=0&&player.scores[i]===0))]:[];
 function copyPlayer(player,scores){
  const copy={name:player.name.trim(),scores},missed=missedRounds({...player,scores});
  if(missed.length)copy.missed=missed;
  return copy;
 }
 function joinPlayer(game,rawName){
  const name=typeof rawName==='string'?rawName.trim():'';
  if(!game.started||game.finished||!validName(name)||game.players.length>=maxPlayers||
     game.players.some(player=>nameKey(player.name)===nameKey(name)))return null;
  const missed=[],scores=Array.from({length:game.rounds},(_,round)=>{
   if(round===game.active||round>game.active&&!game.players.every(player=>isScore(player.scores[round])))return null;
   missed.push(round);return 0;
  });
  const player={name,scores,...(missed.length?{missed}:{})};
  game.players.push(player);
  return player;
 }
 const complete=game=>game.players.length>0&&game.players.every(p=>p.scores.length===game.rounds&&p.scores.every(isScore));
 const total=player=>player.scores.reduce((sum,n)=>sum+(n??0),0);
 const calculation=player=>player.scores.map(n=>n<0?'('+number.format(n)+')':number.format(n)).join(' + ')+' = '+number.format(total(player))+' Punkte';
 function nextGamePlayers(players,rounds){
  const rotated=players.length>1?[players.at(-1),...players.slice(0,-1)]:players;
  return rotated.map(({name})=>({name,scores:scoresOf(null,rounds)}));
 }
 function nextOpenRound(game){
  if(!game.players.length||game.players.some(p=>!isScore(p.scores[game.active])))return -1;
  for(let offset=1;offset<game.rounds;offset++){
   const round=(game.active+offset)%game.rounds;
   if(game.players.some(p=>!isScore(p.scores[round])))return round;
  }
  return -1;
 }
 const parse=raw=>{try{return JSON.parse(raw);}catch{return null;}};
 const number=new Intl.NumberFormat('de-DE');
 function restoreGame(raw){
  const data=parse(raw);
  if(!Array.isArray(data?.players))return empty();
  const rounds=roundsOf(data.rounds);
  const active=Number.isInteger(data.active)?Math.max(0,Math.min(rounds-1,data.active)):0;
  const players=data.players.filter(p=>validName(p?.name)).slice(0,maxPlayers)
   .map(p=>copyPlayer(p,scoresOf(p.scores,rounds)));
  const started=players.length>0&&(data.started===true||players.some(p=>p.scores.some(isScore)));
  const step=data.setupVersion===1&&Number.isInteger(data.step)?Math.max(0,Math.min(players.length?5:4,data.step)):0;
  const setCount=setsOf(data.setCount),setIndex=Math.max(1,Math.min(setCount,setsOf(data.setIndex)));
  const game={order:orderOf(data.order),setOrders:setOrdersOf(data.setOrders,setCount),players,rounds,active,step,setCount,setIndex,started,finished:false};
  game.finished=started&&data.finished===true&&complete(game);
  return game;
 }
 function restoreLegacy(raw){
  const data=parse(raw);
  const old=Array.isArray(data?.matches)?data.matches.slice(0,30):[data];
  const sheets=old.map(entry=>{
   const roundCount=Number.isInteger(entry?.rounds)?Math.max(0,Math.min(entry.rounds,99)):0;
   const players=Array.isArray(entry?.players)?entry.players.filter(p=>validName(p?.name)).slice(0,maxPlayers)
    .map(p=>({name:p.name.trim(),scores:Array.from({length:roundCount},(_,i)=>isScore(p.scores?.[i])?p.scores[i]:null)})):[];
   return {order:orderOf(entry?.order),players,roundCount};
  });
  const selected=sheets[Number.isInteger(data?.active)?data.active:0];
  const roster=selected?.players.length?selected:sheets.find(s=>s.players.length);
  const rounds=roundsOf(roster?.roundCount);
  const game={...empty(),rounds,order:roster?.order??'highest',players:roster?.players.map(p=>({name:p.name,scores:scoresOf(null,rounds)}))??[]};
  const archive=sheets.map((sheet,i)=>({...sheet,index:i+1})).filter(s=>s.players.some(p=>p.scores.some(isScore)));
  return {game,archive};
 }
 function ranking(game){
  if(!game.finished||!complete(game))return [];
  const sorted=game.players.map(player=>({player,sum:total(player)})).sort((a,b)=>orderFor(game)==='lowest'?a.sum-b.sum:b.sum-a.sum);
  let place=0;
  return sorted.map(({player,sum},i)=>{
   if(i===0||sum!==sorted[i-1].sum)place=i+1;
   return {name:player.name,scores:player.scores,sum,place,...(player.missed?.length?{missed:player.missed}: {})};
  });
 }
 const recordKey=id=>Number.isSafeInteger(id)&&id>0;
 const groupKey=id=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);
 const groupOf=data=>groupKey(data?.id)&&typeof data.name==='string'&&data.name.trim()&&data.name.trim().length<=60
  ?{id:data.id,name:data.name.trim()}:null;

 function restoreHistory(data){
  const found=new Map();
  if(Array.isArray(data))for(const entry of data){
   if(!recordKey(entry?.id)||!Array.isArray(entry.players)||entry.players.length>maxPlayers||
      !Number.isInteger(entry.rounds)||entry.rounds<1||entry.rounds>maxRounds)continue;
   if(!entry.players.every(p=>validName(p?.name)&&Array.isArray(p.scores)&&p.scores.length===entry.rounds&&p.scores.every(isScore))||!entry.players.length)continue;
   found.set(entry.id,{id:entry.id,rounds:entry.rounds,order:orderOf(entry.order),finished:true,setCount:setsOf(entry.setCount),setIndex:Math.min(setsOf(entry.setCount),setsOf(entry.setIndex)),...(validDay(entry.day)?{day:entry.day}:{}),...(groupKey(entry.groupId)?{groupId:entry.groupId}:{}),
    players:entry.players.map(p=>copyPlayer(p,p.scores.slice()))});
  }
  return [...found.values()].sort((a,b)=>a.id-b.id);
 }
 function recordResult(history,game,currentId,groupId,day=berlinDay()){
  if(!game.finished||!complete(game))return currentId;
  const index=history.findIndex(entry=>entry.id===currentId);
  const id=index<0?(history.at(-1)?.id??0)+1:currentId;
  const recordedDay=index<0?day:history[index].day;
  const entry={id,rounds:game.rounds,order:orderFor(game),finished:true,setCount:setsOf(game.setCount),setIndex:Math.min(setsOf(game.setCount),setsOf(game.setIndex)),...(validDay(recordedDay)?{day:recordedDay}:{}),...(groupKey(groupId)?{groupId}:{}),
   players:game.players.map(p=>copyPlayer(p,p.scores.slice()))};
  if(index<0)history.push(entry);else history[index]=entry;
  return id;
 }
 function lastArchivedSet(history,game,id){
  if(!game.started||game.setIndex!==game.setCount||id===null)return null;
  return history.find(entry=>entry.id===id&&entry.setIndex===game.setIndex&&entry.setCount===game.setCount&&entry.rounds===game.rounds&&entry.finished&&complete(entry))??null;
 }
 function clearFinalSheet(game,entry){
  if(!game.finished||game.sheetCleared||!entry)return false;
  game.players=game.players.map(({name})=>({name,scores:scoresOf(null,game.rounds)}));
  game.active=0;game.sheetCleared=true;
  return true;
 }
 const nameKey=name=>name.normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('de');
 function overallResults(history){
  const data=new Map();
  for(const entry of history){
   const ranked=ranking(entry),counts=new Map();
   for(const p of ranked)counts.set(nameKey(p.name),(counts.get(nameKey(p.name))??0)+1);
   const duplicates=new Map();
   for(const p of ranked){
    const base=nameKey(p.name);
    // Old sheets can contain duplicate labels; don't assume that either label is the same person in another game.
    const ambiguous=counts.get(base)>1;
    const occurrence=(duplicates.get(base)??0)+1;duplicates.set(base,occurrence);
    const key=ambiguous?JSON.stringify([base,entry.id,occurrence]):base;
    if(!data.has(key))data.set(key,{name:ambiguous?p.name+' (Partie '+entry.id+', Nr. '+occurrence+')':p.name,games:0,wins:0});
    const result=data.get(key);result.games++;
    if(p.place===1)result.wins++;
   }
  }
  const sorted=[...data.values()].sort((a,b)=>b.wins-a.wins||a.name.localeCompare(b.name,'de'));
  let place=0;
  return sorted.map((p,i)=>{if(!i||p.wins!==sorted[i-1].wins)place=i+1;return {...p,place};});
 }
 function singleRecords(history,forcedOrder){
  const best=new Map();
  for(const entry of history){
   if(!entry.finished||!complete(entry))continue;
   const order=forcedOrder??orderOf(entry.order);
   for(const player of entry.players){
    player.scores.forEach((value,i)=>{
     if(player.missed?.includes(i))return;
     let record=best.get(order);
     if(!record||(order==='lowest'?value<record.value:value>record.value)){
      record={value,players:new Map()};best.set(order,record);
     }
     if(value!==record.value)return;
     const key=nameKey(player.name);
     if(!record.players.has(key))record.players.set(key,{name:player.name,games:new Map()});
     const games=record.players.get(key).games;
     if(!games.has(entry.id))games.set(entry.id,new Set());
     games.get(entry.id).add(i+1);
    });
   }
  }
  return ['highest','lowest'].flatMap(order=>{
   const record=best.get(order);
   if(!record)return [];
   return [{order,value:record.value,players:[...record.players.values()].map(({name,games})=>({
    name,games:[...games].map(([id,rounds])=>({id,rounds:[...rounds]}))
   }))}];
  });
 }
 function liveSetSnapshot(game,draft){
  if(!game.started||game.finished)return null;
  const order=orderFor(game);
  const rows=game.players.flatMap((player,playerIndex)=>{
   let points=0,entered=0;
   player.scores.forEach((value,round)=>{
    const editing=draft?.playerIndex===playerIndex&&draft.round===round;
    const played=editing?!draft.missed:!player.missed?.includes(round);
    const score=editing?draft.before:value;
    if(played&&isScore(score)){points+=score;entered++;}
   });
   return entered?[{name:player.name,points,entered}]:[];
  }).sort((a,b)=>(order==='lowest'?a.points-b.points:b.points-a.points)||a.name.localeCompare(b.name,'de'));
  return {setIndex:game.setIndex,rounds:game.rounds,order,rows};
 }
 function houseSummary(history,group,day=berlinDay(),progress,liveSet){
  const selection=groupOf(group);if(!selection)return null;
  const entries=dailyEntries(history,day).filter(entry=>entry.groupId===selection.id&&entry.finished&&complete(entry));
  if(!entries.length&&!progress)return null;
  const bestRounds=singleRecords(entries).map(({order,value,players})=>({order,points:value,names:players.map(player=>player.name)}));
  const top=entries.some(entry=>orderOf(entry.order)==='lowest')?singleRecords(entries,'highest')[0]:null;
  const highest=top?{points:top.value,names:top.players.map(player=>player.name)}:bestRounds.find(record=>record.order==='highest');
  return {...selection,day,...(progress?{progress}:{}),...(liveSet?{liveSet}:{}),ranking:overallResults(entries).map(({place,name,wins})=>({place,name,pretzels:wins})),
   bestRounds,...(highest?{highestRound:{points:highest.points,names:highest.names}}:{})};
 }
 if(typeof module!=='undefined'&&module.exports)module.exports={restoreGame,restoreLegacy,complete,ranking,nextGamePlayers,nextOpenRound,calculation,isScore,scoreAfterKey,restoreHistory,recordResult,overallResults,singleRecords,houseSummary,berlinDay,dailyEntries,joinPlayer,celebrationPoints,liveSetSnapshot,lastArchivedSet,clearFinalSheet};
 if(!g.document)return;
 const $=id=>g.document.getElementById(id),root=$('more-brezel');
 if(!root)return;
const status=$('brezel-status'),orderSelect=$('brezel-order'),nameInput=$('brezel-name'),scores=$('brezel-players');
 const setCountInput=$('brezel-set-count');
 const setOrderFields=$('brezel-set-order-fields'),setOrderDetails=$('brezel-set-order-details');
 const roundTitle=$('brezel-round'),roundCount=$('brezel-round-count'),sheetHead=$('brezel-sheet-head'),sheetScroll=$('brezel-sheet-scroll');
 const scoreTargets=new WeakMap();let activeInput=null,replaceDigit=true;
 const nodes=(tag,text)=>{const n=g.document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 let game=empty(),archive=[],history=[],recordId=null,legacyCleared=false,group=null;
 let today=berlinDay(),gameDay=null,pastDrafts=[];
 let shareRevision=0,shareReceipt=null,shareBusy=false,shareError=null,liveShare=false,shareDue=false;
 let pendingScore=null,retryTimer=null,retryAttempts=0;
 let celebrationParty=null,celebrated=new Set();
 const pendingCelebrations=new Set();

 try{
  const prior=restoreLegacy(g.localStorage.getItem(legacyKey)),saved=g.localStorage.getItem(key);
  const data=parse(saved);
  game=saved===null?prior.game:restoreGame(saved);archive=data?.legacyCleared?[]:prior.archive;
  legacyCleared=data?.legacyCleared===true;
  group=groupOf(data?.group);
  gameDay=validDay(data?.gameDay)?data.gameDay:null;
  const draft=data?.pendingScore;
  if(game.started&&!game.finished&&Number.isInteger(draft?.playerIndex)&&game.players[draft.playerIndex]&&Number.isInteger(draft.round)&&draft.round>=0&&draft.round<game.rounds&&(draft.before===null||isScore(draft.before)))
   pendingScore={playerIndex:draft.playerIndex,round:draft.round,before:draft.before,missed:draft.before===0&&draft.missed===true};
  liveShare=gameDay===today&&game.started&&!!group&&data?.liveShare===true;
  pastDrafts=Array.isArray(data?.pastDrafts)?data.pastDrafts:[];
  celebrationParty=groupKey(data?.celebrationParty)?data.celebrationParty:null;
  if(celebrationParty&&Array.isArray(data?.celebrated))celebrated=new Set(data.celebrated.slice(0,maxPlayers*maxRounds).filter(id=>typeof id==='string'&&/^\d{1,2}\.\d{1,2}$/.test(id)));

  shareRevision=Number.isSafeInteger(data?.shareRevision)&&data.shareRevision>=0?data.shareRevision:0;
  if(group&&data?.shareReceipt?.day===today&&data.shareReceipt.groupId===group.id&&Number.isSafeInteger(data.shareReceipt.revision)&&
     data.shareReceipt.revision>=0&&data.shareReceipt.revision<=shareRevision)shareReceipt={groupId:group.id,revision:data.shareReceipt.revision,day:today};
  history=restoreHistory(data?.history);
  recordId=history.some(entry=>entry.id===data?.recordId)?data.recordId:null;
  const recovered=game.finished&&recordId===null;
  if(recovered)recordId=recordResult(history,game,null,group?.id,gameDay);
  const archived=lastArchivedSet(history,game,recordId);
  if(data?.finished===true&&data?.sheetCleared===true&&archived){game.finished=true;game.sheetCleared=true;pendingScore=null;}
  const cleared=clearFinalSheet(game,archived);
  if(parkOldGame()||recovered||cleared)save();
 }catch{status.textContent='Der Spielzettel kann auf diesem Gerät nicht dauerhaft gespeichert werden.';}
 function parkOldGame(){
  if(!game.started||gameDay===today)return false;
  if(!game.finished&&game.players.some(p=>p.scores.some(isScore)))pastDrafts.push({...game,day:gameDay});
  game={...empty(),order:game.order,setOrders:game.setOrders,rounds:game.rounds,setCount:game.setCount,players:game.players.map(({name})=>({name,scores:scoresOf(null,game.rounds)}))};
  gameDay=null;liveShare=false;shareDue=false;pendingScore=null;clearTimeout(retryTimer);recordId=null;celebrationParty=null;celebrated.clear();shareReceipt=null;shareError=null;
  return true;
 }
 function syncDay(){
  const current=berlinDay();
  if(current===today)return false;
  today=current;shareReceipt=null;shareError=null;
  if(parkOldGame())save();
  render();
  return true;
 }
 function save(){
  try{g.localStorage.setItem(key,JSON.stringify({...game,setupVersion:1,gameDay,pastDrafts,liveShare,pendingScore,history,recordId,legacyCleared,group,shareRevision,shareReceipt,celebrationParty,celebrated:[...celebrated]}));status.textContent='';}
  catch{status.textContent='Neue Änderungen konnten nicht dauerhaft gespeichert werden.';}
 }
 function method(){return scoringLabel(orderFor(game));}
 function renderSetOrders(){
  setOrderDetails.hidden=game.setCount<2;
  const overrides=game.setOrders.filter(Boolean).length;
  $('brezel-set-order-toggle').textContent='Wertung je Satz anpassen'+(overrides?' ('+overrides+')':'');
  if(game.setCount<2){setOrderFields.replaceChildren();return;}
  setOrderFields.replaceChildren(...game.setOrders.map((value,i)=>{
   const label=nodes('label','Satz '+(i+1)),select=nodes('select');
   select.dataset.setOrder=String(i);
   for(const [key,caption] of [['','Wie Standard'],['highest','Höchste Summe'],['lowest','Kleinste Summe']]){
    const option=nodes('option',caption);option.value=key;select.append(option);
   }
   select.value=value??'';label.append(select);return label;
  }));
 }
 function progress(){
  const filled=game.players.filter(p=>isScore(p.scores[game.active])).length;
  const progress=$('brezel-progress');
  const caption=filled===game.players.length?'✓ Runde vollständig':filled+' von '+game.players.length+' Ergebnissen in dieser Runde';
  if(progress.textContent!==caption)progress.textContent=caption;
  const note=$('brezel-sheet-note');
  const help=game.players.some(player=>player.missed?.length)?'Feld antippen zum Ändern. * = 0 Punkte, nicht gespielt.':'Feld antippen zum Ändern.';
  if(note.textContent!==help)note.textContent=help;
  $('brezel-reset').disabled=!history.length&&!archive.length&&!pastDrafts.length&&!game.players.some(p=>p.scores.some(isScore));
 }
 function renderRounds(){
  roundTitle.textContent='Spielrunde '+(game.active+1)+' von '+game.rounds;
  $('brezel-prev').disabled=game.active===0;$('brezel-next').disabled=game.active===game.rounds-1;
 }
 const markScore=n=>isScore(n)?number.format(n):'–';
 function updateRoundStatus(row,index){
  if(!row)return;
  const complete=game.players.every(player=>isScore(player.scores[index]));
  row.querySelector('.brezel-plan-check').hidden=!complete;
  row.classList.toggle('brezel-plan-complete',complete);
  row.querySelector('button').setAttribute('aria-description',complete?'Vollständig eingetragen':'Noch offen');
 }
 function makeRoundRow(round){
  const row=nodes('tr'),label=nodes('th'),button=nodes('button'),check=nodes('span','✓');
  const current=round===game.active;
  row.setAttribute('role','row');label.setAttribute('role','rowheader');
  label.scope='row';row.id='brezel-plan-round-'+round;
  button.type='button';button.className='secondary';button.setAttribute('aria-label','Spielrunde '+(round+1)+' öffnen');
  if(current){button.setAttribute('aria-current','true');row.className='brezel-plan-current';}
  button.addEventListener('click',()=>selectRound(round));
  check.className='brezel-plan-check';check.setAttribute('aria-hidden','true');
  const roundName=nodes('span','Runde '+(round+1));
  roundName.className='brezel-compact-label';roundName.setAttribute('aria-hidden','true');
  const roundNumber=nodes('span',String(round+1));
  roundNumber.className='brezel-wide-label';roundNumber.setAttribute('aria-hidden','true');
  button.append(roundNumber,roundName);label.append(button,check);row.append(label);
  game.players.forEach((player,i)=>{
   const missed=player.missed?.includes(round);
   const cell=nodes('td'),name=nodes('span',player.name);
   cell.setAttribute('role','cell');
   name.className='brezel-compact-label brezel-cell-name';name.setAttribute('aria-hidden','true');
   cell.append(name);
   if(current)cell.append(makeScoreInput(player,i,round,row));
   else{
    const open=nodes('button',markScore(player.scores[round])+(missed?'*':''));
    open.type='button';open.className='secondary brezel-cell-open';
    open.setAttribute('aria-label','Runde '+(round+1)+', Ergebnis für '+player.name+': '+(player.scores[round]??'offen')+(missed?' (nicht gespielt)':'')+' bearbeiten');
    open.addEventListener('click',()=>selectRound(round,i));cell.append(open);
   }
   row.append(cell);
  });
  updateRoundStatus(row,round);
  return row;
 }
 const compactSheet=()=>g.getComputedStyle(sheetHead).display==='none';
 function revealRound(){
  const row=$('brezel-plan-round-'+game.active);if(!row)return;
  const viewport=sheetScroll.getBoundingClientRect(),bounds=row.getBoundingClientRect();
  if(compactSheet()){
   const destination=Math.max(0,sheetScroll.scrollTop+bounds.top-viewport.top-sheetScroll.clientTop);
   // Leave enough tail space to align the last round, rather than clipping the previous one.
   const tail=parseFloat(g.getComputedStyle(sheetScroll).paddingBottom)||0;
   const content=sheetScroll.scrollHeight-tail;
   sheetScroll.style.setProperty('--brezel-end-space',Math.max(0,Math.ceil(destination+sheetScroll.clientHeight-content))+'px');
   sheetScroll.scrollTop=destination;
   return;
  }
  const headerBottom=sheetHead.getBoundingClientRect().bottom;
  if(bounds.top<headerBottom)sheetScroll.scrollTop-=headerBottom-bounds.top;
  else if(bounds.bottom>viewport.bottom)sheetScroll.scrollTop+=bounds.bottom-viewport.bottom;
 }
 function renderSheet(){
  const headings=nodes('tr'),roundHeading=nodes('th','Runde');roundHeading.scope='col';
  headings.setAttribute('role','row');roundHeading.setAttribute('role','columnheader');headings.append(roundHeading);
  for(const player of game.players){
   const heading=nodes('th',player.name);heading.scope='col';heading.setAttribute('role','columnheader');headings.append(heading);
  }
  sheetHead.replaceChildren(headings);
  scores.replaceChildren(...Array.from({length:game.rounds},(_,i)=>makeRoundRow(i)));
  $('brezel-starter').textContent=game.players.length?game.players[0].name+' beginnt.':'';
  revealRound();progress();
 }
 const scoreInputs=()=>[...scores.querySelectorAll('input')];
 function selectInput(input){
  if(input!==activeInput){
   activeInput?.classList.remove('brezel-score-active');
   activeInput=input;replaceDigit=true;
   activeInput.classList.add('brezel-score-active');
   const label=$('brezel-keypad-player'),caption='Eingabe für '+scoreTargets.get(input).player.name+'.';
   label.textContent=caption;label.title=caption;
  }
  refreshKeyActions();
 }
 function revealScore(input){
  if(!sheetScroll.clientWidth)return;
  const viewport=sheetScroll.getBoundingClientRect();
  if(compactSheet()){
   const field=input.getBoundingClientRect(),card=input.parentElement.getBoundingClientRect();
   if(card.top<viewport.top)sheetScroll.scrollTop+=card.top-viewport.top;
   else if(field.bottom>viewport.bottom)sheetScroll.scrollTop+=field.bottom-viewport.bottom;
   return;
  }
  if(sheetScroll.scrollWidth<=sheetScroll.clientWidth)return;
  const gutter=input.closest('tr').firstElementChild.getBoundingClientRect().right;
  const left=Math.max(viewport.left+sheetScroll.clientLeft,gutter);
  const right=viewport.left+sheetScroll.clientLeft+sheetScroll.clientWidth;
  const field=input.getBoundingClientRect();
  // Scroll only the sheet; browser focus scrolling can jump away from the keypad.
  if(field.left<left||field.width>right-left)sheetScroll.scrollLeft+=field.left-left;
  else if(field.right>right)sheetScroll.scrollLeft+=field.right-right;
 }
 function focusScoreInput(input){
  selectInput(input);
  revealScore(input);
  input.focus({preventScroll:true});
 }
 function focusScore(){
  if(!game.started||game.finished)return;
  const inputs=scoreInputs(),input=inputs.find(field=>field.value==='')||inputs[0];
  if(input)focusScoreInput(input);
 }
 function nextScoreInput(){
  const fields=scoreInputs(),i=fields.indexOf(activeInput);
  return [...fields.slice(i+1),...fields.slice(0,Math.max(0,i))].find(field=>field.value==='');
 }
 function refreshKeyActions(){
  const current=activeInput?.isConnected?activeInput:null;
  $('brezel-sign').disabled=!current||!current.value||Number(current.value)===0;
  $('brezel-backspace').disabled=!current||!current.value;
  const advance=$('brezel-next-score'), round=current?nextOpenRound(game):-1, done=current&&complete(game);
  advance.textContent=done?(game.setCount>1?'Satz auswerten':'Auswerten'):round>=0?'Zu Runde '+(round+1):'Weiter';
  advance.disabled=!current||(!done&&round<0&&!nextScoreInput()&&!pendingScore);
 }
 function announceSpecialScore(player,round){
  const target=game.players[player];
  const order=orderFor(game),points=celebrationPoints(order);
  if(!target||target.scores[round]!==points||target.missed?.includes(round))return;
  if(!celebrationParty){celebrationParty=g.crypto.randomUUID();save();}
  const party=celebrationParty,key=round+'.'+player,id=party+'.'+key;
  if(celebrated.has(key)||pendingCelebrations.has(id))return;
  pendingCelebrations.add(id);
  const name=target.name,day=gameDay;
  Promise.resolve().then(()=>g.H2OPortal.api('brezel/celebrate',{id,points,order,name,day})).then(result=>{
   if(result?.accepted===true&&celebrationParty===party){celebrated.add(key);save();}
  }).catch(()=>{/* Optional live alert must not interrupt local scoring. */}).finally(()=>pendingCelebrations.delete(id));
 }
 function confirmPendingScore(){
  if(!pendingScore)return false;
  const {playerIndex,round,before,missed}=pendingScore,player=game.players[playerIndex];
  pendingScore=null;
  const changed=player.scores[round]!==before||!!player.missed?.includes(round)!==missed;
  if(changed){shareRevision++;announceSpecialScore(playerIndex,round);}
  save();
  return changed;
 }
 function leaveScore(input){
  if(!pendingScore)return;
  const target=input&&scoreTargets.get(input);
  if(target?.player===game.players[pendingScore.playerIndex]&&target.round===pendingScore.round)return;
  if(confirmPendingScore())queueShare();
 }
 function advanceScore(){
  if(syncDay())return;
  if(!game.started||game.finished||$('brezel-next-score').disabled)return;
  const changed=confirmPendingScore();
  const next=nextScoreInput(), round=nextOpenRound(game);
  if(next){focusScoreInput(next);if(changed)queueShare();}
  else if(round>=0){selectRound(round);if(changed)queueShare();}
  else if(complete(game)){
   game.finished=true;
   recordId=recordResult(history,game,recordId,group?.id,gameDay);
   clearFinalSheet(game,lastArchivedSet(history,game,recordId));
   shareRevision++;shareError=null;save();render();$('brezel-ranking-title').focus();queueShare();
  }else if(changed)queueShare();
 }
 function enterDigit(key){
  if(syncDay())return;
  if(!game.started||game.finished)return;
  if(!activeInput?.isConnected)focusScore();
  const input=activeInput,entry=input&&scoreTargets.get(input);
  if(!entry||entry.round!==game.active)return;
  const value=scoreAfterKey(input.value,key,replaceDigit);
  if(value===null){status.textContent='Maximal sechs Ziffern pro Ergebnis.';return;}
  leaveScore(input);
  if(!pendingScore)pendingScore={playerIndex:game.players.indexOf(entry.player),round:entry.round,before:entry.player.scores[entry.round],missed:!!entry.player.missed?.includes(entry.round)};
  replaceDigit=false;input.value=value;
  entry.player.scores[entry.round]=value===''?null:Number(value);
  if(entry.player.missed?.includes(entry.round)){
   entry.player.missed=entry.player.missed.filter(i=>i!==entry.round);
   input.removeAttribute('title');input.setAttribute('aria-label','Ergebnis für '+entry.player.name);
  }
  save();progress();updateRoundStatus(entry.row,entry.round);refreshKeyActions();
  input.focus({preventScroll:true});
 }
 $('brezel-keypad').addEventListener('pointerdown',event=>{
  // A tap on the onscreen keys must not move native focus away from the score field.
  if(event.button===0&&event.target.closest('button:not(:disabled)'))event.preventDefault();
 });
 $('brezel-keypad').addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(!button)return;
  if(button.dataset.brezelDigit!==undefined)enterDigit(button.dataset.brezelDigit);
  else if(button.id==='brezel-backspace')enterDigit('Backspace');
  else if(button.id==='brezel-sign')enterDigit('sign');
  else if(button.id==='brezel-next-score')advanceScore();
 });

 function selectRound(round,playerIndex){
  if(syncDay()||!Number.isInteger(round)||round<0||round>=game.rounds||game.finished)return;
  if(round!==game.active){
   leaveScore(null);
   const previous=game.active;
   game.active=round;save();renderRounds();
   $('brezel-plan-round-'+previous).replaceWith(makeRoundRow(previous));
   $('brezel-plan-round-'+round).replaceWith(makeRoundRow(round));
   progress();revealRound();
  }
  const inputs=scoreInputs(),target=playerIndex!==undefined?inputs[playerIndex]:inputs.find(field=>field.value==='')||inputs[0];
  if(target){leaveScore(target);focusScoreInput(target);}
 }
 function renderNames(){
  const list=$('brezel-names');list.replaceChildren();
  game.players.forEach((player,i)=>{
   const row=nodes('li'),input=nodes('input'),remove=nodes('button','×');
   input.type='text';input.maxLength=40;input.value=player.name;input.autocomplete='off';
   input.setAttribute('aria-label','Name von Spieler '+(i+1));
   input.addEventListener('change',()=>{
    if(game.started)return;
    const value=input.value.trim();
    if(!validName(value)||game.players.some(p=>p!==player&&nameKey(p.name)===nameKey(value))){input.value=player.name;status.textContent='Bitte für jeden Spieler einen eigenen Namen oder Zusatz eingeben.';return;}
    player.name=value;input.value=value;remove.setAttribute('aria-label',value+' entfernen');save();
   });
   remove.type='button';remove.className='secondary';remove.setAttribute('aria-label',player.name+' entfernen');
   remove.addEventListener('click',()=>{
    if(game.started)return;
    game.players.splice(i,1);save();renderNames();nameInput.focus();
   });
   row.append(input,remove);list.append(row);
  });
  nameInput.disabled=$('brezel-add').disabled=game.players.length>=maxPlayers;
  $('brezel-setup-next').disabled=$('brezel-ready').disabled=game.players.length===0;
 }
 function makeScoreInput(player,i,round,row){
  const input=nodes('input');
  input.id='brezel-score-'+i;input.type='text';input.inputMode='none';input.readOnly=true;
  input.autocomplete='off';input.placeholder='–';
  const missed=player.missed?.includes(round);
  input.setAttribute('aria-label','Ergebnis für '+player.name+(missed?' (nicht gespielt)':''));
  if(missed)input.title='0 Punkte: nicht gespielt';
  input.setAttribute('aria-describedby','brezel-keypad-hint');
  input.value=player.scores[round]??'';
  scoreTargets.set(input,{player,round,row});
  input.addEventListener('focus',()=>selectInput(input));
  input.addEventListener('click',()=>{if(syncDay())return;leaveScore(input);selectInput(input);replaceDigit=true;});
  input.addEventListener('keydown',event=>{
   if(event.isComposing||event.altKey||event.metaKey||event.ctrlKey)return;
   if(event.key==='Enter'){event.preventDefault();advanceScore();return;}
   if(/^[0-9]$/.test(event.key)||['Backspace','-','+'].includes(event.key)){
    event.preventDefault();enterDigit(['-','+'].includes(event.key)?'sign':event.key);
   }
  });
  return input;
 }
 function renderRanking(){
  const list=$('brezel-ranking');list.replaceChildren();
  $('brezel-ranking-title').textContent=game.setCount>1?'Satz '+game.setIndex+' von '+game.setCount+' · Rangliste':'Rangliste';
  const scorecard=game.sheetCleared?lastArchivedSet(history,game,recordId):game;
  const results=scorecard?ranking(scorecard):[],tied=results.filter(item=>item.place===1).length>1;
  $('brezel-rank-order').textContent=method()+(tied?' Bei Gleichstand auf Platz 1 bekommt jeder eine Brezel.':'');
  for(const player of results){
   const row=nodes('li'),heading=nodes('span'),detail=nodes('details'),summary=nodes('summary'),entries=nodes('ol');
   const points=number.format(player.sum)+' Punkte';
   heading.className='brezel-rank-row';
   if(player.place===1)row.className='brezel-first-place';
   heading.append(nodes('strong',player.place+'.'),nodes('span',player.name),nodes('strong',points));
   const hint=nodes('span','Rechenweg');hint.className='brezel-rank-hint';hint.setAttribute('aria-hidden','true');
   summary.append(heading,hint);
   summary.setAttribute('aria-label','Platz '+player.place+', '+player.name+', '+points+'. Rechenweg');
   player.scores.forEach((score,i)=>{
    const line=nodes('li');
    line.append(nodes('span','Spielrunde '+(i+1)),nodes('strong',number.format(score)));
    entries.append(line);
   });
   const breakdown=nodes('div');breakdown.className='brezel-rank-breakdown';
   breakdown.append(entries,nodes('p',calculation(player)));
   detail.append(summary,breakdown);row.append(detail);list.append(row);
  }
 }
 function appendSingleRecords(target,entries,showGame){
  for(const record of singleRecords(entries)){
   const tile=nodes('div'),heading=nodes(showGame?'h4':'p'),names=nodes('ul');
   tile.className='brezel-single-record';
   const label=record.order==='lowest'?'Niedrigster Einzelwert':'Höchster Einzelwert';
   heading.append(nodes('strong',label),nodes('span',number.format(record.value)+' Punkte'));
   for(const player of record.players){
    const row=nodes('li');row.append(nodes('strong',player.name));
    const places=player.games.map(game=>
     (showGame?'Partie '+game.id+', ':'')+(game.rounds.length===1?'Runde ':'Runden ')+game.rounds.join(', ')
    ).join(' · ');
    row.append(nodes('span',places));names.append(row);
   }
   tile.append(heading,names);target.append(tile);
  }
 }
 function renderHistory(){
  const view=$('brezel-history'),content=$('brezel-history-content'),entries=dailyEntries(history,today),count=entries.length;
  $('brezel-history-count').textContent=count?'('+count+')':'';
  renderShare();

  $('brezel-reset').disabled=!history.length&&!archive.length&&!pastDrafts.length&&!game.players.some(p=>p.scores.some(isScore));
  if(!view.open)return;
  content.replaceChildren();
  if(!count){content.append(nodes('p','Heute noch keine abgeschlossenen Sätze.'));return;}
  content.append(nodes('h3','Gewonnene Brezeln'),nodes('p','Pro gewonnenem Satz gibt es eine Brezel. Bei Gleichstand auf Platz 1 bekommt jeder eine.'));
  const ranks=nodes('ol');ranks.className='brezel-overall-tiles';
  for(const p of overallResults(entries)){
   const row=nodes('li');row.className='brezel-overall-row';
   const tally=nodes('span'),badge=nodes('span','🥨 × '+number.format(p.wins));
   badge.className='brezel-win-badge';badge.setAttribute('role','img');
   badge.setAttribute('aria-label',number.format(p.wins)+(p.wins===1?' gewonnene Brezel':' gewonnene Brezeln'));
   tally.append(badge,nodes('span',' · '+p.games+(p.games===1?' Satz':' Sätze')));
   if(p.place===1)row.classList.add('brezel-first-place');
   row.append(nodes('strong',p.place+'. '+p.name),tally);
   ranks.append(row);
  }
  content.append(ranks,nodes('h3','Beste Einzelwerte'));
  const records=nodes('div');records.className='brezel-records';
  appendSingleRecords(records,entries,true);
  content.append(records,nodes('h3','Abgeschlossene Sätze'));
  for(const entry of [...entries].reverse()){
   const detail=nodes('details'),caption=nodes('summary'),resultsOfGame=ranking(entry);
   const winners=resultsOfGame.filter(result=>result.place===1);
   const heading=nodes('span',(entry.setCount>1?'Satz '+entry.setIndex+' von '+entry.setCount:'Partie '+entry.id)+' · '+entry.rounds+(entry.rounds===1?' Runde':' Runden'));
   heading.className='brezel-party-heading';
   const headline=nodes('span');
   headline.className='brezel-party-winner';
   headline.append(nodes('strong','Gewonnen: '+winners.map(result=>result.name).join(' · ')),nodes('span',number.format(winners[0].sum)+' Punkte'));
   caption.append(heading,headline);
   detail.className='brezel-party-tile';
   detail.append(caption);content.append(detail);
   detail.addEventListener('toggle',()=>{
    if(!detail.open||detail.children.length>1)return;
    const results=nodes('ol');
    for(const result of resultsOfGame){
     const row=nodes('li');
     row.append(nodes('strong',result.place+'. '+result.name),nodes('p',calculation(result)));
     results.append(row);
    }
    detail.append(nodes('p',entry.order==='lowest'?'Kleinste Summe gewinnt.':'Höchste Summe gewinnt.'),results);
    appendSingleRecords(detail,[entry],false);
   });
  }
 }
 $('brezel-history').addEventListener('toggle',()=>{if(!syncDay())renderHistory();});
 function currentProgress(){
  return game.started?{setCount:game.setCount,setsRemaining:game.setCount-game.setIndex+(game.finished?0:1)}:null;
 }
 function renderShare(){
  const available=!!group&&game.started&&!game.finished;
  const prior=!!group&&shareReceipt?.day===today&&shareReceipt.groupId===group.id&&shareReceipt.revision===shareRevision;
  const failed=!!group&&shareError?.day===today&&shareError.groupId===group.id&&shareError.revision===shareRevision;
  const button=$('brezel-house-share-active'),activeStatus=$('brezel-house-share-active-status'),finalStatus=$('brezel-house-share-final-status');
  const message=!liveShare?'':shareBusy?'Wird übertragen …':failed?'Übertragung noch nicht bestätigt.':prior?'Im Gerätehaus gespeichert.':'';
  button.hidden=!available||liveShare&&!failed;
  button.disabled=button.hidden||shareBusy;
  button.textContent=failed?'Übertragung erneut versuchen':'Im Gerätehaus anzeigen';
  activeStatus.textContent=available&&liveShare?(message||'Gerätehaus-Anzeige aktiv.'):'';
  finalStatus.hidden=!game.finished||!message;
  finalStatus.textContent=game.finished?message:'';
 }
 function queueShare(){
  if(!liveShare||!group)return;
  clearTimeout(retryTimer);retryAttempts=0;
  shareDue=true;
  if(!shareBusy)shareToHouse(true);
 }
 async function shareToHouse(automatic=false,endedEarly=false){
  if(syncDay()||shareBusy||(!automatic&&(!game.started||game.finished)))return;
  const progress=endedEarly?{setCount:game.setCount,setsRemaining:0,cancelled:true}:currentProgress();
  const summary=houseSummary(history,group,today,progress,endedEarly?null:liveSetSnapshot(game,pendingScore));
  if(!summary)return;
  if(!automatic&&!liveShare){
   if(!g.confirm('Spielstand von „'+summary.name+'“ nach jedem bestätigten Eintrag dieser Partie automatisch im Gerätehaus anzeigen?'))return;
   liveShare=true;save();
  }
  shareDue=false;clearTimeout(retryTimer);
  const receipt={groupId:summary.id,revision:shareRevision,day:summary.day};
  shareBusy=true;shareError=null;renderShare();
  try{
   const result=await g.H2OPortal.api('brezel/publish',{summary});
   if(result?.saved!==true)throw Error('Übertragung nicht bestätigt.');
   if(group?.id===receipt.groupId&&receipt.day===berlinDay()){shareReceipt=receipt;save();}
   retryAttempts=0;
  }catch{
   shareError=receipt;
   if(liveShare&&!endedEarly&&++retryAttempts<=3)retryTimer=setTimeout(()=>{
    if(liveShare&&group?.id===receipt.groupId&&receipt.day===berlinDay())shareToHouse(true);
   },3000*retryAttempts);
  }
  finally{shareBusy=false;renderShare();if(shareDue&&liveShare)shareToHouse(true);}
 }
 $('brezel-house-share-active').addEventListener('click',()=>shareToHouse());

 const resetDialog=$('brezel-reset-dialog');
 $('brezel-reset').addEventListener('click',()=>{if(!resetDialog.open)resetDialog.showModal();});
 $('brezel-reset-cancel').addEventListener('click',()=>resetDialog.close());
 $('brezel-reset-replay').addEventListener('click',()=>{
  if(!resetDialog.open)return;
  resetDialog.close();$('brezel-history').open=false;
  restartGame(!game.finished,true);
 });
 $('brezel-reset-confirm').addEventListener('click',()=>{
  if(!resetDialog.open)return;
  resetDialog.close();
  const clean={...empty(),players:game.players.map(p=>({name:p.name,scores:scoresOf(null,3)}))};
  const cleanGroup=group?{id:g.crypto.randomUUID(),name:group.name}:null;
  try{
   g.localStorage.setItem(key,JSON.stringify({...clean,history:[],recordId:null,legacyCleared:true,group:cleanGroup}));
   g.localStorage.removeItem(legacyKey);
  }catch{status.textContent='Der Reset konnte nicht vollständig gespeichert werden.';return;}
  game=clean;gameDay=null;liveShare=false;shareDue=false;pendingScore=null;clearTimeout(retryTimer);pastDrafts=[];history=[];recordId=null;legacyCleared=true;archive=[];group=cleanGroup;celebrationParty=null;celebrated.clear();shareRevision=0;shareReceipt=null;shareError=null;nameInput.value='';
  $('brezel-history').open=false;render();status.textContent='Ergebnisse gelöscht. Spielernamen behalten.';
  $('brezel-setup-title').focus();
 });
 const steps=['Spielgruppe','Sätze festlegen','Runden festlegen','Wertung festlegen','Spieler eintragen','Bereit zum Start?'];
 function render(){
  const started=game.started,step=game.step;
  renderHistory();
  root.classList.toggle('is-setup',!started);
  root.classList.toggle('is-playing',started&&!game.finished);
  root.classList.toggle('is-finished',game.finished);
  orderSelect.value=game.order;
  $('brezel-group-name').value=group?.name??'';
  $('brezel-controls').hidden=started||step===5;
  $('brezel-valuation').hidden=started||step>=4;
  $('brezel-group-step').hidden=step!==0;
  $('brezel-set-field').hidden=step!==1;setCountInput.value=String(game.setCount);
  $('brezel-count-field').hidden=step!==2;roundCount.value=String(game.rounds);
  $('brezel-order-step').hidden=step!==3;orderSelect.disabled=started||step!==3;
  if(!started&&step===3){
   $('brezel-order-label').textContent=game.setCount>1?'Standard für alle Sätze':'Welche Summe gewinnt?';
   renderSetOrders();
  }
  $('brezel-round-tools').hidden=!started||game.finished;
  $('brezel-roster').hidden=started||step!==4;
  $('brezel-before-start').hidden=started;
  $('brezel-setup-actions').hidden=started;
  const hasNext=game.setIndex<game.setCount;
  $('brezel-new-game').hidden=!started;
  $('brezel-next-set-actions').hidden=!game.finished||!hasNext;
  $('brezel-replay').disabled=!game.finished||!hasNext;
  $('brezel-set-progress').textContent=game.setCount>1?'Satz '+game.setIndex+' von '+game.setCount:'Brezel-Spielzettel';
  $('brezel-new-game').textContent=hasNext?'Partie beenden':game.finished?'Neu einrichten':'Neues Spiel beginnen';
  $('brezel-entry').hidden=!started||game.finished;
  $('brezel-join').hidden=!started||game.finished||game.players.length>=maxPlayers;
  $('brezel-final').hidden=!game.finished;
  if(!started||game.finished){sheetHead.replaceChildren();scores.replaceChildren();}
  $('brezel-stage-title').textContent=game.finished?(hasNext?'Satz beendet':'Partie beendet'):'Brezelwürfeln';
  $('brezel-stage-note').textContent=game.finished?game.players.length+' Spieler':started&&game.setCount>1?method():'Echte Würfel, digitaler Spielzettel.';
  if(started){
   if(game.finished)renderRanking();else{renderRounds();renderSheet();}
   return;
  }
  $('brezel-steps').textContent='Schritt '+(step+1)+' von '+steps.length;
  $('brezel-setup-title').textContent=steps[step];
  $('brezel-setup-back').hidden=step===0;
  $('brezel-setup-next').hidden=step!==4;
  $('brezel-setup-rule-next').hidden=step>=4;
  $('brezel-setup-rule-next').textContent=step===3?'Weiter zu Spielern':'Weiter';
  $('brezel-setup-review').hidden=step!==5;
  $('brezel-ready').hidden=step!==5;
  if(step===5){
   const rules=Array.from({length:game.setCount},(_,i)=>orderFor(game,i+1)),mixed=new Set(rules).size>1;
   $('brezel-setup-order-summary').textContent=[group?.name,game.setCount+(game.setCount===1?' Satz':' Sätze'),game.rounds+(game.rounds===1?' Spielrunde':' Spielrunden')+' pro Satz',mixed?'Unterschiedliche Wertung je Satz':scoringLabel(rules[0])].filter(Boolean).join(' · ');
   const review=$('brezel-set-order-review');
   review.hidden=!mixed;
   $('brezel-set-order-review-list').replaceChildren(...(mixed?rules.map((order,i)=>nodes('li','Satz '+(i+1)+': '+scoringLabel(order))):[]));
   $('brezel-setup-names').replaceChildren(...game.players.map(p=>nodes('li',p.name)));
  }
  renderNames();
 }
 function setupStep(step){game.step=step;save();render();$('brezel-setup-title').focus();}
 orderSelect.addEventListener('change',()=>{
  if(game.started||game.step!==3){orderSelect.value=game.order;return;}
  const next=orderOf(orderSelect.value);
  if(next===game.order)return;
  game.order=next;save();
 });
 setOrderFields.addEventListener('change',event=>{
  if(game.started||game.step!==3)return;
  const index=Number(event.target.dataset.setOrder);
  if(!Number.isInteger(index)||index<0||index>=game.setCount)return;
  game.setOrders[index]=event.target.value?orderOf(event.target.value):null;
  const overrides=game.setOrders.filter(Boolean).length;
  $('brezel-set-order-toggle').textContent='Wertung je Satz anpassen'+(overrides?' ('+overrides+')':'');
  save();
 });
 $('brezel-add-form').addEventListener('submit',event=>{
  event.preventDefault();
  const name=nameInput.value.trim();
  if(game.started||!validName(name)||game.players.length>=maxPlayers)return;
  if(game.players.some(p=>nameKey(p.name)===nameKey(name))){status.textContent='Der Name ist schon eingetragen. Bitte einen Zusatz verwenden.';nameInput.focus();return;}
  game.players.push({name,scores:scoresOf(null,game.rounds)});nameInput.value='';
  save();renderNames();nameInput.focus();
 });
 $('brezel-join-form').addEventListener('submit',event=>{
  event.preventDefault();
  if(syncDay())return;
  const input=$('brezel-join-name'),player=joinPlayer(game,input.value);
  if(!player){status.textContent='Bitte einen neuen, eindeutigen Spielernamen eingeben.';input.focus();return;}
  input.value='';$('brezel-join').open=false;
  shareRevision++;queueShare();
  save();render();focusScore();
  status.textContent=player.name+' spielt ab Runde '+(game.active+1)+' mit.';
 });
 $('brezel-setup-rule-next').addEventListener('click',()=>{
  if(game.step===0){
   const name=$('brezel-group-name').value.trim();
   if(name!==group?.name){
    group=name?{id:g.crypto.randomUUID(),name}:null;
    shareRevision=0;shareReceipt=null;shareError=null;
   }
  }else if(game.step===1){
   if(!setCountInput.reportValidity())return;
   game.setCount=setCountInput.valueAsNumber;
   game.setOrders=setOrdersOf(game.setCount===1?null:game.setOrders,game.setCount);
  }else if(game.step===2){
   if(!roundCount.reportValidity())return;
   game.rounds=roundCount.valueAsNumber;
   for(const player of game.players)player.scores=scoresOf(player.scores,game.rounds);
  }
  if(game.step<4)setupStep(game.step+1);
 });
 $('brezel-prev').addEventListener('click',()=>selectRound(game.active-1));
 $('brezel-next').addEventListener('click',()=>selectRound(game.active+1));
 $('brezel-setup-back').addEventListener('click',()=>setupStep(game.step-1));
 $('brezel-setup-next').addEventListener('click',()=>{if(game.players.length)setupStep(5);});
 $('brezel-ready').addEventListener('click',()=>{
  syncDay();
  if(game.started||game.step!==5||!game.players.length)return;
  game.started=true;gameDay=today;game.active=0;game.setIndex=1;save();render();focusScore();
 });
 function restartGame(replay,confirmed=false){
  if(syncDay())return;
  if(!confirmed&&(!game.started||replay&&!game.finished))return;
  const ending=game.started&&(!game.finished||game.setIndex<game.setCount);
  if(!confirmed&&(ending||!game.finished&&game.players.some(p=>p.scores.some(isScore)))&&!g.confirm('Die laufende Partie beenden? Abgeschlossene Sätze und Spielernamen bleiben gespeichert.'))return;
  if(ending&&liveShare&&shareBusy){status.textContent='Die Übertragung läuft noch. Bitte kurz warten.';return;}
  if(ending&&liveShare){shareRevision++;shareToHouse(true,true);}
  recordId=null;celebrationParty=null;celebrated.clear();liveShare=false;shareDue=false;pendingScore=null;clearTimeout(retryTimer);game.setIndex=1;
  if(game.started)game.players=nextGamePlayers(game.players,game.rounds);
  game.started=replay&&game.players.length>0;gameDay=game.started?today:null;game.finished=false;game.active=0;delete game.sheetCleared;
  if(game.started){save();render();focusScore();}
  else setupStep(0);
 }
 $('brezel-new-game').addEventListener('click',()=>restartGame(false));
 $('brezel-replay').addEventListener('click',()=>{
  if(syncDay()||!game.finished||game.setIndex>=game.setCount)return;
  game.setIndex++;game.finished=false;pendingScore=null;shareRevision++;game.active=0;recordId=null;celebrationParty=null;celebrated.clear();
  game.players=game.players.map(({name})=>({name,scores:scoresOf(null,game.rounds)}));
  save();render();focusScore();queueShare();
 });
 g.addEventListener('portal-pagechange',event=>{if(event.detail?.page==='more-brezel'){syncDay();focusScore();}});
 g.document.addEventListener('visibilitychange',()=>{if(!g.document.hidden)syncDay();});
 g.setInterval(()=>{if(!g.document.hidden)syncDay();},15000);
 render();
 if(liveShare&&shareRevision!==shareReceipt?.revision)queueShare();
})(typeof window==='undefined'?globalThis:window);
