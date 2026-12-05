/* Local score sheet. All throws and game rules stay at the table. */
(function(g){
 'use strict';
 const key='h2o-brezel-sheet-v1', maxRounds=99, maxPlayers=30, maxMatches=30;
 const empty=()=>({rounds:3,round:0,players:[],finished:false,order:'highest'});
 const isScore=n=>Number.isSafeInteger(n)&&Math.abs(n)<=999999;
 const validName=name=>typeof name==='string'&&name.trim()&&name.length<=40;
 function restoreMatch(data){
  if(!Number.isInteger(data?.rounds)||data.rounds<1||data.rounds>maxRounds||!Array.isArray(data.players))return empty();
  const round=Number.isInteger(data.round)?Math.max(0,Math.min(data.round,data.rounds-1)):0;
  const sheet={rounds:data.rounds,round,order:data.order==='lowest'?'lowest':'highest',
   players:data.players.filter(p=>validName(p?.name)&&Array.isArray(p.scores)).slice(0,maxPlayers)
    .map(p=>({name:p.name.trim(),scores:Array.from({length:data.rounds},(_,i)=>isScore(p.scores[i])?p.scores[i]:null)}))};
  sheet.finished=data.finished===true&&complete(sheet);
  return sheet;
 }
 function parse(raw){try{return JSON.parse(raw);}catch{return null;}}
 function restore(raw){return restoreMatch(parse(raw));}
 const emptyGame=()=>({active:0,started:false,setupStep:0,matches:[{...empty(),turnIndex:0}]});
 function restoreGame(raw){
  const data=parse(raw),source=Array.isArray(data?.matches)&&data.matches.length?data.matches.slice(0,maxMatches):[data];
  const matches=source.map((match,i)=>({...restoreMatch(match),turnIndex:Number.isSafeInteger(match?.turnIndex)&&match.turnIndex>=0?match.turnIndex:i}));
  const active=Number.isInteger(data?.active)?Math.max(0,Math.min(data.active,matches.length-1)):0;
  const started=data?.started===true||matches.some(hasScores);
  if(!started){
   const roster=matches[active].players.length?matches[active].players:(matches.find(m=>m.players.length)?.players||[]);
   for(const match of matches)match.players=roster.map(p=>({name:p.name,scores:Array(match.rounds).fill(null)}));
  }
  const setupStep=Number.isInteger(data?.setupStep)?Math.max(0,Math.min(2,data.setupStep)):0;
  return {active,started,setupStep,matches};
 }
 function newMatch(previous,turnIndex=0){
  return {...empty(),rounds:previous.rounds,order:previous.order,turnIndex,
   players:previous.players.map(player=>({name:player.name,scores:Array(previous.rounds).fill(null)}))};
 }
 function appendMatch(game,template){
  const previous=game.matches.at(-1);
  game.matches.push(newMatch(template,(previous?.turnIndex??-1)+1));
 }
 function playOrder(players,turnIndex){
  const offset=players.length?turnIndex%players.length:0;
  return offset?[...players.slice(-offset),...players.slice(0,-offset)]:players.slice();
 }

 const hasScores=match=>match.players.some(p=>p.scores.some(n=>n!==null));
 function changeRoundCount(match,count){
  if(match.rounds===count)return;
  match.rounds=count;match.round=Math.min(match.round,count-1);match.finished=false;
  for(const player of match.players)player.scores=Array.from({length:count},(_,i)=>player.scores[i]??null);
 }
 function planWarnings(game,count,rounds,order){
  const existing=game.matches.slice(0,count);
  const removes=game.matches.slice(count).some(hasScores)||existing.some(m=>m.players.some(p=>p.scores.slice(rounds).some(n=>n!==null)));
  const reopens=existing.some(m=>m.finished&&m.rounds!==rounds);
  const reranks=Boolean(order)&&existing.some(m=>m.finished&&m.rounds===rounds&&m.order!==order);
  return [removes?'Ergebnisse aus entfernten Spiel- oder Einzelrunden gehen verloren.':'',
   reopens?'Abgeschlossene Spielrunden mit geänderter Anzahl werden wieder geöffnet.':'',
   reranks?'Fertige Ranglisten werden nach der neuen Wertung sortiert.':''].filter(Boolean);
 }
 function applyPlan(game,count,rounds,order){
  const template={...game.matches[game.active],rounds};
  if(order)template.order=order;
  game.matches=game.matches.slice(0,count);
  while(game.matches.length<count)appendMatch(game,template);
  for(const match of game.matches){
   changeRoundCount(match,rounds);
   if(order)match.order=order;
  }
  game.active=Math.min(game.active,count-1);
 }

 const complete=sheet=>sheet.players.length>0&&sheet.players.every(p=>p.scores.length===sheet.rounds&&p.scores.every(isScore));
 function nextOpenRound(sheet){
  if(!sheet.players.length||sheet.players.some(p=>!isScore(p.scores[sheet.round])))return -1;
  for(let offset=1;offset<sheet.rounds;offset++){
   const round=(sheet.round+offset)%sheet.rounds;
   if(sheet.players.some(p=>!isScore(p.scores[round])))return round;
  }
  return -1;
 }

 const total=player=>player.scores.reduce((sum,n)=>sum+(n??0),0);
 const number=new Intl.NumberFormat('de-DE');
 const calculation=player=>player.scores.map(n=>n<0?'('+number.format(n)+')':number.format(n)).join(' + ')+' = '+number.format(total(player))+' Punkte';
 function ranking(sheet){
  if(!sheet.finished||!complete(sheet))return [];
  const sorted=sheet.players.map(player=>({player,sum:total(player)})).sort((a,b)=>sheet.order==='lowest'?a.sum-b.sum:b.sum-a.sum);
  let place=0;
  return sorted.map((entry,i)=>{if(i===0||entry.sum!==sorted[i-1].sum)place=i+1;return {...entry,place};});
 }
 if(typeof module!=='undefined'&&module.exports)module.exports={restore,restoreGame,newMatch,playOrder,planWarnings,applyPlan,complete,nextOpenRound,total,ranking,calculation,isScore};
 if(!g.document)return;
 const $=id=>g.document.getElementById(id);
 const root=$('more-brezel');if(!root)return;
 const players=$('brezel-players'), names=$('brezel-names'), settings=$('brezel-settings'), roundCount=$('brezel-rounds'), roundSelect=$('brezel-round'), nameInput=$('brezel-name'), status=$('brezel-status');
 const matchSelect=$('brezel-match'), orderSelect=$('brezel-order');
 const roster=$('brezel-roster'), plan=$('brezel-plan'), planGames=$('brezel-plan-games'), planRounds=$('brezel-plan-rounds'), planOrder=$('brezel-plan-order');
 const compactToggle=$('brezel-compact-toggle'), extraControls=$('brezel-extra-controls');
 function setCompactOptions(open){
  extraControls.dataset.open=String(open);
  compactToggle.setAttribute('aria-expanded',String(open));
 }
 compactToggle.addEventListener('click',()=>setCompactOptions(compactToggle.getAttribute('aria-expanded')!=='true'));
 let game=emptyGame();
 try{game=restoreGame(g.localStorage.getItem(key));}catch{status.textContent='Der Spielzettel kann auf diesem Gerät nicht dauerhaft gespeichert werden.';}
 let sheet=game.matches[game.active];
 function save(){
  try{g.localStorage.setItem(key,JSON.stringify(game));status.textContent='';}
  catch{status.textContent='Der Spielstand bleibt nur bis zum Schließen oder Neuladen der App erhalten.';}
 }
 function node(tag,text){const item=g.document.createElement(tag);if(text!==undefined)item.textContent=text;return item;}
 function renderMatches(){
  matchSelect.replaceChildren();
  game.matches.forEach((match,i)=>{
   const option=node('option','Spielrunde '+(i+1)+(match.finished?' · fertig':''));
   option.value=String(i);matchSelect.append(option);
  });
  matchSelect.value=String(game.active);
  $('brezel-add-match').disabled=game.matches.length>=maxMatches;
  $('brezel-remove-match').hidden=game.matches.length<=1;
  $('brezel-plan-title').textContent='Matchplan · '+game.matches.length+(game.matches.length===1?' Spielrunde':' Spielrunden');
  planGames.value=String(game.matches.length);
  const allSame=game.matches.every(match=>match.rounds===sheet.rounds);
  planRounds.value=allSame?String(sheet.rounds):'';
  planRounds.placeholder=allSame?'':'Unterschiedlich';
  planOrder.value=!game.started&&game.matches.every(match=>match.order===sheet.order)?sheet.order:'';
 }
 function selectMatch(index,openSettings=false){
  if(!game.matches[index])return;
  game.active=index;sheet=game.matches[index];nameInput.value='';
  settings.open=openSettings;
  $('brezel-reset-menu').open=false;
  orderSelect.value=sheet.order;
  save();renderMatches();renderNames();renderRounds();renderStage();
 }
 matchSelect.addEventListener('change',()=>selectMatch(Number(matchSelect.value)));
 $('brezel-add-match').addEventListener('click',()=>{
  if(game.matches.length>=maxMatches)return;
  appendMatch(game,sheet);
  selectMatch(game.matches.length-1,true);plan.open=false;roundCount.focus();
 });
 $('brezel-remove-match').addEventListener('click',()=>{
  if(game.matches.length<=1||!g.confirm('Spielrunde '+(game.active+1)+' mitsamt ihren Ergebnissen entfernen?'))return;
  game.matches.splice(game.active,1);
  selectMatch(Math.min(game.active,game.matches.length-1));matchSelect.focus();
 });
 $('brezel-plan-form').addEventListener('submit',event=>{
  event.preventDefault();
  const games=planGames.valueAsNumber, rounds=planRounds.valueAsNumber, order=planOrder.value;
  if(!Number.isInteger(games)||games<1||games>maxMatches||!Number.isInteger(rounds)||rounds<1||rounds>maxRounds)return;
  const warnings=planWarnings(game,games,rounds,order);
  if(warnings.length&&!g.confirm(warnings.join(' ')+' Matchplan trotzdem übernehmen?'))return;
  applyPlan(game,games,rounds,order);
  if(!game.started){
   game.setupStep=1;selectMatch(0);$('brezel-setup-title').focus();
  }else{
   selectMatch(game.active);plan.open=false;matchSelect.focus();
  }
 });
 orderSelect.addEventListener('change',()=>{
  sheet.order=orderSelect.value==='lowest'?'lowest':'highest';
  save();renderStage();
 });
 function orderLabel(){
  return (sheet.order==='lowest'?'Kleinste':'Höchste')+' Summe gewinnt.';
 }
 function progress(){
  const filled=sheet.players.filter(p=>p.scores[sheet.round]!==null).length;
  $('brezel-progress').textContent=sheet.players.length?filled+' von '+sheet.players.length+' Ergebnissen eingetragen':'Noch keine Spieler hinzugefügt.';
  const resetMenu=$('brezel-reset-menu');resetMenu.hidden=!hasScores(sheet);
  if(resetMenu.hidden)resetMenu.open=false;
  const invalid=Boolean(players.querySelector('[aria-invalid="true"]'));
  const unfinished=nextOpenRound(sheet);
  const jump=$('brezel-next-open');
  jump.hidden=unfinished===-1||invalid;
  if(unfinished!==-1)jump.textContent='Zur offenen Einzelrunde '+(unfinished+1);
  $('brezel-finish').disabled=!complete(sheet)||invalid;
  const all=sheet.players.length*sheet.rounds;
  const completed=sheet.players.reduce((sum,p)=>sum+p.scores.filter(n=>n!==null).length,0);
  $('brezel-finish-status').textContent=all?completed+' von '+all+' Spielzügen eingetragen.':'Füge zuerst Spieler hinzu.';
 }
 function renderRound(){
  roundSelect.value=String(sheet.round);
  $('brezel-prev').disabled=sheet.round===0;
  $('brezel-next').disabled=sheet.round===sheet.rounds-1;
  players.replaceChildren();
  const ordered=playOrder(sheet.players,sheet.turnIndex);
  ordered.forEach((player,index)=>{
   const row=node('li'), label=node('label'), score=node('input'), badge=node('span',String(index+1));
   badge.className='brezel-turn-number';badge.setAttribute('aria-hidden','true');
   label.append(badge,node('span',player.name));
   score.id='brezel-score-'+index;label.htmlFor=score.id;
   score.type='number';score.min='-999999';score.max='999999';score.step='1';score.inputMode='decimal';score.enterKeyHint=index===ordered.length-1?'done':'next';score.placeholder='–';
   score.setAttribute('aria-label','Ergebnis für '+player.name);
   score.value=player.scores[sheet.round]??'';
   const enteredRound=sheet.round;
   score.addEventListener('input',()=>{
    const value=score.value===''?null:Number(score.value);
    const valid=!score.validity.badInput&&(value===null||isScore(value));
    if(!valid){score.setAttribute('aria-invalid','true');score.setAttribute('aria-describedby','brezel-status');status.textContent='Bitte eine ganze Zahl zwischen −999.999 und 999.999 eingeben.';progress();return;}
    score.removeAttribute('aria-invalid');score.removeAttribute('aria-describedby');player.scores[enteredRound]=value;save();progress();
   });
   score.addEventListener('blur',()=>{
    if(!score.hasAttribute('aria-invalid'))return;
    const previous=player.scores[enteredRound];
    score.value=previous??'';
    score.removeAttribute('aria-invalid');score.removeAttribute('aria-describedby');
    status.textContent=previous===null?'Ungültige Eingabe verworfen. Das Feld bleibt leer.':'Ungültige Eingabe verworfen. Gespeichert bleibt: '+number.format(previous)+'.';
    progress();
   });
   score.addEventListener('keydown',event=>{
    if(event.key!=='Enter'||event.isComposing)return;
    event.preventDefault();
    if(score.hasAttribute('aria-invalid'))return;
    const fields=[...players.querySelectorAll('input')],next=fields[index+1]||fields.find(field=>field.value==='');
    if(next&&next!==score)next.focus();
    else if(!$('brezel-next-open').hidden)$('brezel-next-open').focus();
    else if(!$('brezel-finish').disabled)$('brezel-finish').focus();
   });
   row.append(label,score);players.append(row);
  });
  $('brezel-starter').textContent=ordered.length?ordered[0].name+' beginnt.':'';
  progress();
 }
 function renderNames(){
  names.replaceChildren();
  sheet.players.forEach((player,index)=>{
   const row=node('li'), input=node('input'), remove=node('button','Entfernen');
   input.type='text';input.maxLength=40;input.value=player.name;input.autocomplete='off';input.setAttribute('aria-label','Name von Spieler '+(index+1));
   input.addEventListener('change',()=>{
    if(game.started)return;
    const value=input.value.trim();
    if(!validName(value)){input.value=player.name;return;}
    for(const match of game.matches)match.players[index].name=value;input.value=value;remove.setAttribute('aria-label','Spieler '+value+' entfernen');save();renderRound();
   });
   remove.type='button';remove.className='secondary';remove.setAttribute('aria-label','Spieler '+player.name+' entfernen');
   remove.addEventListener('click',()=>{
    if(game.started)return;
    for(const match of game.matches)match.players.splice(index,1);save();renderNames();renderStage();nameInput.focus();
   });
   row.append(input,remove);names.append(row);
  });
  nameInput.disabled=$('brezel-add').disabled=sheet.players.length>=maxPlayers;
  $('brezel-ready').disabled=sheet.players.length===0;
  $('brezel-roster-count').textContent=sheet.players.length+' Spieler eingetragen.';
  $('brezel-setup-next').disabled=sheet.players.length===0;
 }
 function renderRounds(){
  roundCount.value=String(sheet.rounds);roundSelect.replaceChildren();
  for(let i=0;i<sheet.rounds;i++){const option=node('option','Einzelrunde '+(i+1)+' von '+sheet.rounds);option.value=String(i);roundSelect.append(option);}
  renderRound();
 }
 $('brezel-round-form').addEventListener('submit',event=>{
  event.preventDefault();
  const next=roundCount.valueAsNumber;
  if(!Number.isInteger(next)||next<1||next>maxRounds||next===sheet.rounds)return;
  if(sheet.players.some(p=>p.scores.slice(next).some(n=>n!==null))&&!g.confirm('Die Ergebnisse aus den entfernten Einzelrunden löschen?')){roundCount.value=String(sheet.rounds);return;}
  changeRoundCount(sheet,next);save();renderMatches();renderRounds();
 });
 $('brezel-add-form').addEventListener('submit',event=>{
  event.preventDefault();
  const name=nameInput.value.trim();
  if(game.started||!validName(name)||sheet.players.length>=maxPlayers)return;
  for(const match of game.matches)match.players.push({name,scores:Array(match.rounds).fill(null)});nameInput.value='';
  save();renderNames();renderStage();nameInput.focus();
 });
 const setupLabels=[
  ['Matchplan einstellen','Wie viele Spielrunden sind geplant? Lege die Zahl der Einzelrunden und die Wertung fest.'],
  ['Spieler eintragen','Trage die Namen in der Reihenfolge ein, in der ihr zuerst würfelt.'],
  ['Alles bereit?','Prüfe den Matchplan und die Startreihenfolge. Nach dem Start bleibt die Spielerliste für alle Runden fest.']
 ];
 function renderSetup(){
  const step=game.setupStep;
  root.classList.toggle('is-setup',!game.started);
  $('brezel-controls').hidden=!game.started&&step===2;
  $('brezel-match-nav').hidden=!game.started;
  plan.hidden=!game.started&&step!==0;
  $('brezel-plan-save').textContent=game.started?'Matchplan übernehmen':'Weiter zu Spielern';
  $('brezel-add-match').hidden=!game.started;
  roster.hidden=game.started||step!==1;
  $('brezel-before-start').hidden=game.started;
  $('brezel-setup-actions').hidden=game.started;
  $('brezel-new-game').hidden=!game.started;
  if(game.started)return;
  plan.open=step===0;
  roster.open=step===1;
  $('brezel-setup-progress').textContent='Schritt '+(step+1)+' von 3';
  $('brezel-setup-title').textContent=setupLabels[step][0];
  $('brezel-setup-copy').textContent=setupLabels[step][1];
  $('brezel-setup-back').hidden=step===0;
  $('brezel-setup-next').hidden=step!==1;
  $('brezel-ready').hidden=step!==2;
  $('brezel-roster-count').hidden=step!==1;
  $('brezel-setup-review').hidden=step!==2;
  if(step!==2)return;
  const counts=game.matches.map(match=>match.rounds);
  const rounds=counts.every(n=>n===counts[0])?counts[0]+' '+(counts[0]===1?'Einzelrunde':'Einzelrunden')+' je Spielrunde':'Unterschiedlich viele Einzelrunden';
  $('brezel-setup-plan-summary').textContent=game.matches.length+(game.matches.length===1?' Spielrunde':' Spielrunden')+' · '+rounds;
  $('brezel-setup-order-summary').textContent=game.matches.every(match=>match.order===sheet.order)?orderLabel():'Die Wertung ist je Spielrunde eingestellt.';
  $('brezel-setup-names').replaceChildren(...sheet.players.map(p=>node('li',p.name)));
 }
 function setSetupStep(step){
  if(game.started)return;
  game.setupStep=step;save();renderStage();$('brezel-setup-title').focus();
 }
 $('brezel-setup-back').addEventListener('click',()=>setSetupStep(Math.max(0,game.setupStep-1)));
 $('brezel-setup-next').addEventListener('click',()=>{if(sheet.players.length)setSetupStep(2);});
 $('brezel-ready').addEventListener('click',()=>{
  if(game.started||game.setupStep!==2||!sheet.players.length)return;
  game.started=true;plan.open=false;setCompactOptions(false);
  game.matches.forEach((match,i)=>{match.turnIndex=i;});
  selectMatch(0);roundSelect.focus();
 });
 $('brezel-new-game').addEventListener('click',()=>{
  if(!game.started||!g.confirm('Alle Ergebnisse dieses Matchplans löschen und ein neues Spiel vorbereiten?'))return;
  const names=game.matches[0].players.map(p=>p.name);
  game.started=false;game.setupStep=0;
  game.matches.forEach((match,i)=>{
   match.turnIndex=i;match.round=0;match.finished=false;
   match.players=names.map(name=>({name,scores:Array(match.rounds).fill(null)}));
  });
  selectMatch(0);$('brezel-setup-title').focus();
 });
 function selectRound(round){sheet.round=round;save();renderRound();}
 roundSelect.addEventListener('change',()=>selectRound(Number(roundSelect.value)));
 $('brezel-prev').addEventListener('click',()=>selectRound(sheet.round-1));
 $('brezel-next').addEventListener('click',()=>selectRound(sheet.round+1));
 $('brezel-next-open').addEventListener('click',()=>{
  const unfinished=nextOpenRound(sheet);
  if(unfinished<0)return;
  selectRound(unfinished);roundSelect.focus();
 });
 function renderStage(){
  settings.hidden=!game.started||sheet.finished;
  renderSetup();
  $('brezel-entry').hidden=!game.started||sheet.finished||sheet.players.length===0;
  $('brezel-stage-title').textContent=sheet.finished?'Spielrunde abgeschlossen':'Brezelwürfeln';
  $('brezel-stage-note').textContent=sheet.finished
   ?sheet.players.length+' Spieler · '+sheet.rounds+(sheet.rounds===1?' Einzelrunde':' Einzelrunden')
   :'Echte Würfel, digitaler Spielzettel.';
  $('brezel-entry-order').textContent=orderLabel();
  $('brezel-rank-order').textContent=orderLabel()+' Bei Gleichstand teilen sich die Spieler den Platz.';
  $('brezel-final').hidden=!sheet.finished;
  const list=$('brezel-ranking');
  list.replaceChildren();
  if(!sheet.finished){renderRound();return;}
  for(const {player,sum,place} of ranking(sheet)){
   const row=node('li'), header=node('div'), details=node('details'), summary=node('summary','Rechenweg');
   header.className='brezel-rank-row';
   if(place===1)row.className='brezel-first-place';
   header.append(node('strong',place+'.'),node('span',player.name),node('strong',number.format(sum)+' Punkte'));
   summary.setAttribute('aria-label','Rechenweg für '+player.name);
   const rounds=node('ol');
   player.scores.forEach((score,i)=>rounds.append(node('li','Einzelrunde '+(i+1)+': '+number.format(score))));
   details.append(summary,rounds,node('p',calculation(player)));
   row.append(header,details);list.append(row);
  }
  progress();
 }
 $('brezel-finish').addEventListener('click',()=>{
  if(!game.started||!complete(sheet)||players.querySelector('[aria-invalid="true"]'))return;
  sheet.finished=true;save();renderMatches();renderStage();$('brezel-ranking-title').focus();
 });
 $('brezel-correct').addEventListener('click',()=>{
  sheet.finished=false;save();renderMatches();renderStage();roundSelect.focus();
 });
 $('brezel-reset').addEventListener('click',()=>{
  if(!g.confirm('Nur die Ergebnisse dieser Spielrunde löschen und mit denselben Spielern neu starten?'))return;
  sheet.finished=false;sheet.players.forEach(p=>p.scores.fill(null));
  selectRound(0);renderMatches();renderStage();roundSelect.focus();
 });
 orderSelect.value=sheet.order;renderMatches();renderNames();renderRounds();renderStage();
})(typeof window==='undefined'?globalThis:window);
