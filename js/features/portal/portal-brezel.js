/* One local game with several rounds and one scoring rule. */
(function(g){
 'use strict';
 const key='h2o-brezel-game-v2',legacyKey='h2o-brezel-sheet-v1',maxPlayers=30,maxRounds=99;
 const empty=()=>({order:'highest',players:[],rounds:3,active:0,step:0,started:false,finished:false});
 const isScore=n=>Number.isSafeInteger(n)&&Math.abs(n)<=999999;
 const validName=name=>typeof name==='string'&&name.trim()&&name.length<=40;
 const orderOf=value=>value==='lowest'?'lowest':'highest';
 function scoreAfterKey(current,key,replace=false){
  if(key==='Backspace'){const shorter=current.slice(0,-1);return shorter==='-'?'':shorter;}
  if(key==='sign')return current&&Number(current)!==0?String(-Number(current)):current;
  if(!/^[0-9]$/.test(key))return current;
  const next=Number((replace?'':current)+key);
  return isScore(next)?String(next):null;
 }

 const roundsOf=value=>Number.isInteger(value)&&value>=1&&value<=maxRounds?value:3;
 const scoresOf=(scores,count)=>Array.from({length:count},(_,i)=>isScore(scores?.[i])?scores[i]:null);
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
   .map(p=>({name:p.name.trim(),scores:scoresOf(p.scores,rounds)}));
  const started=players.length>0&&(data.started===true||players.some(p=>p.scores.some(isScore)));
  const step=Number.isInteger(data.step)?Math.max(0,Math.min(players.length?2:1,data.step)):0;
  const game={order:orderOf(data.order),players,rounds,active,step,started,finished:false};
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
  const sorted=game.players.map(player=>({player,sum:total(player)})).sort((a,b)=>game.order==='lowest'?a.sum-b.sum:b.sum-a.sum);
  let place=0;
  return sorted.map(({player,sum},i)=>{
   if(i===0||sum!==sorted[i-1].sum)place=i+1;
   return {name:player.name,scores:player.scores,sum,place};
  });
 }
 if(typeof module!=='undefined'&&module.exports)module.exports={restoreGame,restoreLegacy,complete,ranking,nextGamePlayers,nextOpenRound,calculation,isScore,scoreAfterKey};
 if(!g.document)return;
 const $=id=>g.document.getElementById(id),root=$('more-brezel');
 if(!root)return;
const status=$('brezel-status'),orderSelect=$('brezel-order'),nameInput=$('brezel-name'),scores=$('brezel-players');
 const roundTitle=$('brezel-round'),roundCount=$('brezel-round-count'),sheetHead=$('brezel-sheet-head'),sheetScroll=$('brezel-sheet-scroll');
 const scoreTargets=new WeakMap();let activeInput=null,replaceDigit=true;
 const nodes=(tag,text)=>{const n=g.document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 let game=empty(),archive=[];
 try{
  const prior=restoreLegacy(g.localStorage.getItem(legacyKey)),saved=g.localStorage.getItem(key);
  game=saved===null?prior.game:restoreGame(saved);archive=prior.archive;
 }catch{status.textContent='Der Spielzettel kann auf diesem Gerät nicht dauerhaft gespeichert werden.';}
 function save(){
  try{g.localStorage.setItem(key,JSON.stringify(game));status.textContent='';}
  catch{status.textContent='Der Spielstand bleibt nur bis zum Schließen oder Neuladen erhalten.';}
 }
 function method(){return (game.order==='lowest'?'Kleinste':'Höchste')+' Gesamtsumme gewinnt.';}
 function progress(){
  const filled=game.players.filter(p=>isScore(p.scores[game.active])).length;
  const progress=$('brezel-progress');
  const caption=filled===game.players.length?'✓ Runde vollständig':filled+' von '+game.players.length+' Ergebnissen in dieser Runde';
  if(progress.textContent!==caption)progress.textContent=caption;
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
   const cell=nodes('td'),name=nodes('span',player.name);
   cell.setAttribute('role','cell');
   name.className='brezel-compact-label brezel-cell-name';name.setAttribute('aria-hidden','true');
   cell.append(name);
   if(current)cell.append(makeScoreInput(player,i,round,row));
   else{
    const open=nodes('button',markScore(player.scores[round]));
    open.type='button';open.className='secondary brezel-cell-open';
    open.setAttribute('aria-label','Runde '+(round+1)+', Ergebnis für '+player.name+': '+(player.scores[round]??'offen')+' bearbeiten');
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
   $('brezel-keypad-player').textContent='Eingabe für '+scoreTargets.get(input).player.name+'.';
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
  advance.textContent=done?'Auswerten':round>=0?'Zu Runde '+(round+1):'Weiter';
  advance.disabled=!current||(!done&&round<0&&!nextScoreInput());
 }
 function advanceScore(){
  if(!game.started||game.finished||$('brezel-next-score').disabled)return;
  const next=nextScoreInput(), round=nextOpenRound(game);
  if(next)focusScoreInput(next);
  else if(round>=0)selectRound(round);
  else if(complete(game)){
   game.finished=true;save();render();$('brezel-ranking-title').focus();
  }
 }
 function enterDigit(key){
  if(!game.started||game.finished)return;
  if(!activeInput?.isConnected)focusScore();
  const input=activeInput,entry=input&&scoreTargets.get(input);
  if(!entry||entry.round!==game.active)return;
  const value=scoreAfterKey(input.value,key,replaceDigit);
  if(value===null){status.textContent='Maximal sechs Ziffern pro Ergebnis.';return;}
  replaceDigit=false;input.value=value;
  entry.player.scores[entry.round]=value===''?null:Number(value);
  save();progress();updateRoundStatus(entry.row,entry.round);refreshKeyActions();
  input.focus({preventScroll:true});
 }
 $('brezel-keypad').addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(!button)return;
  if(button.dataset.brezelDigit!==undefined)enterDigit(button.dataset.brezelDigit);
  else if(button.id==='brezel-backspace')enterDigit('Backspace');
  else if(button.id==='brezel-sign')enterDigit('sign');
  else if(button.id==='brezel-next-score')advanceScore();
 });

 function selectRound(round,playerIndex){
  if(!Number.isInteger(round)||round<0||round>=game.rounds||game.finished)return;
  if(round!==game.active){
   const previous=game.active;
   game.active=round;save();renderRounds();
   $('brezel-plan-round-'+previous).replaceWith(makeRoundRow(previous));
   $('brezel-plan-round-'+round).replaceWith(makeRoundRow(round));
   progress();revealRound();
  }
  if(playerIndex!==undefined)focusScoreInput(scoreInputs()[playerIndex]);
  else focusScore();
 }
 function renderNames(){
  const list=$('brezel-names');list.replaceChildren();
  game.players.forEach((player,i)=>{
   const row=nodes('li'),input=nodes('input'),remove=nodes('button','Entfernen');
   input.type='text';input.maxLength=40;input.value=player.name;input.autocomplete='off';
   input.setAttribute('aria-label','Name von Spieler '+(i+1));
   input.addEventListener('change',()=>{
    if(game.started)return;
    const value=input.value.trim();
    if(!validName(value)){input.value=player.name;return;}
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
  $('brezel-roster-count').textContent=game.players.length+' Spieler eingetragen.';
 }
 function makeScoreInput(player,i,round,row){
  const input=nodes('input');
  input.id='brezel-score-'+i;input.type='text';input.inputMode='none';input.readOnly=true;
  input.autocomplete='off';input.placeholder='–';
  input.setAttribute('aria-label','Ergebnis für '+player.name);
  input.setAttribute('aria-describedby','brezel-keypad-hint');
  input.value=player.scores[round]??'';
  scoreTargets.set(input,{player,round,row});
  input.addEventListener('focus',()=>selectInput(input));
  input.addEventListener('click',()=>{selectInput(input);replaceDigit=true;});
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
  $('brezel-rank-order').textContent=method()+' Bei Gleichstand teilen sich die Spieler den Platz.';
  for(const player of ranking(game)){
   const row=nodes('li'),heading=nodes('div'),detail=nodes('details'),summary=nodes('summary','Rechenweg'),entries=nodes('ol');
   heading.className='brezel-rank-row';
   if(player.place===1)row.className='brezel-first-place';
   heading.append(nodes('strong',player.place+'.'),nodes('span',player.name),nodes('strong',number.format(player.sum)+' Punkte'));
   summary.setAttribute('aria-label','Rechenweg für '+player.name);
   player.scores.forEach((score,i)=>entries.append(nodes('li','Spielrunde '+(i+1)+': '+number.format(score))));
   detail.append(summary,entries,nodes('p',calculation(player)));
   row.append(heading,detail);list.append(row);
  }
 }
 function renderArchive(){
  if(!archive.length)return;
  $('brezel-archive').hidden=false;
  const list=$('brezel-archive-list');
  $('brezel-archive').addEventListener('toggle',()=>{
   if(!$('brezel-archive').open||list.childNodes.length)return;
   for(const sheet of archive){
    const group=nodes('details'),players=nodes('ul');
    group.append(nodes('summary','Früherer Spielzettel '+sheet.index));
    for(const player of sheet.players){
     const entries=player.scores.flatMap((score,i)=>score===null?[]:[(i+1)+': '+number.format(score)]);
     if(entries.length)players.append(nodes('li',player.name+' · '+entries.join(' · ')));
    }
    group.append(nodes('p',sheet.order==='lowest'?'Kleinste Summe gewinnt.':'Höchste Summe gewinnt.'),players);
    list.append(group);
   }
  });
 }
 const steps=[
  ['Spiel einstellen','Lege die Anzahl der Spielrunden fest und wähle, welche Gesamtsumme gewinnt.'],
  ['Spieler eintragen','Trage die Spieler in der Reihenfolge ein, in der ihr würfelt.'],
  ['Alles bereit?','Prüfe Wertung und Reihenfolge. Pro Spielrunde tragt ihr je Spieler ein Ergebnis ein.']
 ];
 function render(){
  const started=game.started,step=game.step;
  root.classList.toggle('is-setup',!started);
  root.classList.toggle('is-playing',started&&!game.finished);
  root.classList.toggle('is-finished',game.finished);
  orderSelect.value=game.order;
  $('brezel-controls').hidden=!started&&step===2;
  $('brezel-valuation').hidden=!started&&step!==0;
  $('brezel-count-field').hidden=started;roundCount.value=String(game.rounds);
  $('brezel-round-tools').hidden=!started||game.finished;
  $('brezel-roster').hidden=started||step!==1;
  $('brezel-before-start').hidden=started;
  $('brezel-setup-actions').hidden=started;
  $('brezel-new-game').hidden=!started;
  $('brezel-new-game').textContent=game.finished?'Neu einrichten':'Neues Spiel beginnen';
  $('brezel-entry').hidden=!started||game.finished;
  $('brezel-final').hidden=!game.finished;
  if(!started||game.finished){sheetHead.replaceChildren();scores.replaceChildren();}
  $('brezel-stage-title').textContent=game.finished?'Spiel beendet':'Brezelwürfeln';
  $('brezel-stage-note').textContent=game.finished?game.players.length+' Spieler':'Echte Würfel, digitaler Spielzettel.';
  if(started){
   if(game.finished)renderRanking();else{renderRounds();renderSheet();}
   return;
  }
  $('brezel-setup-progress').textContent='Schritt '+(step+1)+' von 3';
  [...$('brezel-steps').children].forEach((item,i)=>{
   if(i===step)item.setAttribute('aria-current','step');else item.removeAttribute('aria-current');
  });
  $('brezel-setup-title').textContent=steps[step][0];
  $('brezel-setup-copy').textContent=steps[step][1];
  $('brezel-setup-back').hidden=step===0;
  $('brezel-setup-next').hidden=step!==1;
  $('brezel-setup-rule-next').hidden=step!==0;
  $('brezel-roster-count').hidden=step!==1;
  $('brezel-setup-review').hidden=step!==2;
  $('brezel-ready').hidden=step!==2;
  if(step===2){
   $('brezel-setup-order-summary').textContent=game.rounds+(game.rounds===1?' Spielrunde':' Spielrunden')+' · '+method();
   $('brezel-setup-names').replaceChildren(...game.players.map(p=>nodes('li',p.name)));
  }
  renderNames();
 }
 function setupStep(step){game.step=step;save();render();$('brezel-setup-title').focus();}
 orderSelect.addEventListener('change',()=>{
  const next=orderOf(orderSelect.value);
  if(next===game.order)return;
  if(game.finished&&!g.confirm('Die Rangliste nach der neuen Wertung sortieren?')){orderSelect.value=game.order;return;}
  game.order=next;save();
  if(game.finished)renderRanking();
 });
 $('brezel-add-form').addEventListener('submit',event=>{
  event.preventDefault();
  const name=nameInput.value.trim();
  if(game.started||!validName(name)||game.players.length>=maxPlayers)return;
  game.players.push({name,scores:scoresOf(null,game.rounds)});nameInput.value='';
  save();renderNames();nameInput.focus();
 });
 $('brezel-setup-rule-next').addEventListener('click',()=>{
  if(!roundCount.reportValidity())return;
  game.rounds=roundCount.valueAsNumber;
  for(const player of game.players)player.scores=scoresOf(player.scores,game.rounds);
  setupStep(1);
 });
 $('brezel-prev').addEventListener('click',()=>selectRound(game.active-1));
 $('brezel-next').addEventListener('click',()=>selectRound(game.active+1));
 $('brezel-setup-back').addEventListener('click',()=>setupStep(game.step-1));
 $('brezel-setup-next').addEventListener('click',()=>{if(game.players.length)setupStep(2);});
 $('brezel-ready').addEventListener('click',()=>{
  if(game.started||game.step!==2||!game.players.length)return;
  game.started=true;game.active=0;save();render();focusScore();
 });
 $('brezel-correct').addEventListener('click',()=>{
  game.finished=false;save();render();focusScore();
 });
 function restartGame(replay){
  if(!game.started||replay&&!game.finished)return;
  if(game.players.some(p=>p.scores.some(isScore))&&!g.confirm('Die bisherigen Ergebnisse löschen und neu beginnen? Die Namen bleiben eingetragen; der letzte Spieler rückt nach vorne.'))return;
  game.players=nextGamePlayers(game.players,game.rounds);
  game.started=replay;game.finished=false;game.active=0;
  if(replay){save();render();focusScore();}
  else setupStep(0);
 }
 $('brezel-new-game').addEventListener('click',()=>restartGame(false));
 $('brezel-replay').addEventListener('click',()=>restartGame(true));
 g.addEventListener('portal-pagechange',event=>{if(event.detail?.page==='more-brezel')focusScore();});
 renderArchive();render();
})(typeof window==='undefined'?globalThis:window);
