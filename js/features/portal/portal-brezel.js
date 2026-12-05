/* One local game with several rounds and one scoring rule. */
(function(g){
 'use strict';
 const key='h2o-brezel-game-v2',legacyKey='h2o-brezel-sheet-v1',maxPlayers=30,maxRounds=99;
 const empty=()=>({order:'highest',players:[],rounds:3,active:0,step:0,started:false,finished:false});
 const isScore=n=>Number.isSafeInteger(n)&&Math.abs(n)<=999999;
 const validName=name=>typeof name==='string'&&name.trim()&&name.length<=40;
 const orderOf=value=>value==='lowest'?'lowest':'highest';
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
 if(typeof module!=='undefined'&&module.exports)module.exports={restoreGame,restoreLegacy,complete,ranking,nextGamePlayers,nextOpenRound,calculation,isScore};
 if(!g.document)return;
 const $=id=>g.document.getElementById(id),root=$('more-brezel');
 if(!root)return;
const status=$('brezel-status'),orderSelect=$('brezel-order'),nameInput=$('brezel-name'),scores=$('brezel-players');
 const roundTitle=$('brezel-round'),roundCount=$('brezel-round-count'),plan=$('brezel-paper-plan'),planTable=$('brezel-paper-overview');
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
  const missing=game.players.length-filled;
  const entered=game.players.reduce((sum,p)=>sum+p.scores.filter(isScore).length,0);
  const limit=game.rounds*game.players.length;
  const invalid=Boolean(scores.querySelector('[aria-invalid="true"]'));
  const allDone=!invalid&&complete(game),next=invalid?-1:nextOpenRound(game);
  const jump=$('brezel-next-open'),finish=$('brezel-finish'),progress=$('brezel-progress');
  jump.hidden=next<0;
  if(next>=0)jump.textContent=(next===game.active+1?'Weiter zu Spielrunde ':'Offene Spielrunde ')+(next+1)+(next===game.active+1?'':' öffnen');
  finish.hidden=finish.disabled=!allDone;
  const hint=invalid?'Bitte den markierten Wert prüfen.':missing
   ?(missing===1?'In dieser Runde fehlt noch 1 Ergebnis.':'In dieser Runde fehlen noch '+missing+' Ergebnisse.')
   :allDone?'Alle Runden sind vollständig.':'Diese Runde ist vollständig.';
  const caption=hint+' '+entered+' von '+limit+' insgesamt.';
  if(progress.textContent!==caption)progress.textContent=caption;
 }
 function renderRounds(){
  roundTitle.textContent='Spielrunde '+(game.active+1)+' von '+game.rounds;
  $('brezel-prev').disabled=game.active===0;$('brezel-next').disabled=game.active===game.rounds-1;
 }
 const markScore=n=>isScore(n)?number.format(n):'–';
 function updatePlanRoundStatus(row,index){
  if(!row)return;
  const complete=game.players.every(player=>isScore(player.scores[index]));
  const mark=row.querySelector('.brezel-plan-check');
  mark.hidden=!complete;
  row.classList.toggle('brezel-plan-complete',complete);
  const button=row.querySelector('button');
  if(button)button.setAttribute('aria-description',complete?'Vollständig eingetragen':'Noch offen');
 }
 function updatePlanScore(player,round){
  if(!plan.open)return;
  const cell=$('brezel-plan-score-'+round+'-'+game.players.indexOf(player));
  if(cell)cell.textContent=markScore(player.scores[round]);
  updatePlanRoundStatus($('brezel-plan-round-'+round),round);
 }
 function renderPlan(){
  if(!plan.open)return;
  $('brezel-plan-note').textContent=game.finished?'✓ Vollständig eingetragene Runde.':'Rundennummer antippen zum Wechseln. ✓ Vollständig eingetragen.';
  const head=nodes('thead'),titles=nodes('tr'),roundTitleCell=nodes('th','Runde');roundTitleCell.scope='col';
  titles.append(roundTitleCell);
  for(const player of game.players){
   const title=nodes('th',player.name);title.scope='col';titles.append(title);
  }
  head.append(titles);
  const body=nodes('tbody');
  for(let i=0;i<game.rounds;i++){
   const row=nodes('tr'),label=nodes('th');label.scope='row';row.id='brezel-plan-round-'+i;
   if(!game.finished){
    const button=nodes('button',String(i+1));
    button.type='button';button.className='secondary';button.setAttribute('aria-label','Spielrunde '+(i+1)+' öffnen');
    if(i===game.active){button.setAttribute('aria-current','true');row.className='brezel-plan-current';}
    button.addEventListener('click',()=>{plan.open=false;selectRound(i,true);});
    label.append(button);
   }else label.textContent=String(i+1);
   const check=nodes('span','✓');check.className='brezel-plan-check';check.setAttribute('aria-hidden','true');label.append(check);
   row.append(label);
   game.players.forEach((player,j)=>{
    const score=nodes('td',markScore(player.scores[i]));
    score.id='brezel-plan-score-'+i+'-'+j;row.append(score);
   });
   updatePlanRoundStatus(row,i);body.append(row);
  }
  planTable.replaceChildren(head,body);
 }
 function selectRound(round,focus=false){
  if(!Number.isInteger(round)||round<0||round>=game.rounds||game.finished)return;
  game.active=round;save();renderRounds();renderScores();renderPlan();
  // Focusing a native select here opens its picker on iOS. Use a static title.
  if(focus)roundTitle.focus();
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
 function renderScores(){
  scores.replaceChildren();
  const ordered=game.players,round=game.active;
  ordered.forEach((player,i)=>{
   const row=nodes('tr'),playerCell=nodes('th'),resultCell=nodes('td'),label=nodes('label'),input=nodes('input'),badge=nodes('td',String(i+1));
   playerCell.scope='row';
   badge.className='brezel-turn-number';badge.setAttribute('aria-hidden','true');
   input.id='brezel-score-'+i;input.type='number';input.inputMode='decimal';input.step='1';
   input.min='-999999';input.max='999999';input.placeholder='–';
   input.enterKeyHint=i===game.players.length-1?'done':'next';
   input.setAttribute('aria-label','Ergebnis für '+player.name);
   input.value=player.scores[round]??'';label.htmlFor=input.id;
   label.textContent=player.name;playerCell.append(label);resultCell.append(input);
   input.addEventListener('input',()=>{
    const result=input.value===''?null:Number(input.value);
    if(input.validity.badInput||(result!==null&&!isScore(result))){
     input.setAttribute('aria-invalid','true');input.setAttribute('aria-describedby','brezel-status');
     status.textContent='Bitte eine ganze Zahl zwischen −999.999 und 999.999 eingeben.';progress();return;
    }
    input.removeAttribute('aria-invalid');input.removeAttribute('aria-describedby');
    player.scores[round]=result;save();progress();updatePlanScore(player,round);
   });
   input.addEventListener('blur',()=>{
    if(!input.hasAttribute('aria-invalid'))return;
    const saved=player.scores[round];
    input.value=saved??'';
    input.removeAttribute('aria-invalid');input.removeAttribute('aria-describedby');
    status.textContent=saved===null?'Ungültige Eingabe verworfen. Das Feld bleibt leer.':'Ungültige Eingabe verworfen. Gespeichert bleibt: '+number.format(saved)+'.';
    progress();
   });
   input.addEventListener('keydown',event=>{
    if(event.key!=='Enter'||event.isComposing)return;
    event.preventDefault();
    if(input.hasAttribute('aria-invalid'))return;
    const fields=[...scores.querySelectorAll('input')],next=fields[i+1]||fields.find(field=>field!==input&&field.value==='');
    if(next)next.focus();else if(!$('brezel-next-open').hidden)$('brezel-next-open').focus();else if(!$('brezel-finish').disabled)$('brezel-finish').focus();
   });
   row.append(badge,playerCell,resultCell);scores.append(row);
  });
  $('brezel-starter').textContent=ordered.length?ordered[0].name+' beginnt.':'';
  progress();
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
  orderSelect.value=game.order;
  $('brezel-controls').hidden=!started&&step===2;
  $('brezel-valuation').hidden=!started&&step!==0;
  $('brezel-count-field').hidden=started;roundCount.value=String(game.rounds);
  $('brezel-round-tools').hidden=!started||game.finished;
  $('brezel-roster').hidden=started||step!==1;
  $('brezel-before-start').hidden=started;
  $('brezel-setup-actions').hidden=started;
  $('brezel-new-game').hidden=!started;
  $('brezel-entry').hidden=!started||game.finished;
  $('brezel-final').hidden=!game.finished;plan.hidden=!started;
  if(!started){plan.open=false;planTable.replaceChildren();}
  $('brezel-stage-title').textContent=game.finished?'Spiel beendet':'Brezelwürfeln';
  $('brezel-stage-note').textContent=game.finished?game.players.length+' Spieler':'Echte Würfel, digitaler Spielzettel.';
  if(started){
   if(game.finished)renderRanking();else{renderRounds();renderScores();}
   renderPlan();return;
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
 plan.addEventListener('toggle',()=>{if(plan.open)renderPlan();});
 $('brezel-prev').addEventListener('click',()=>selectRound(game.active-1));
 $('brezel-next').addEventListener('click',()=>selectRound(game.active+1));
 $('brezel-next-open').addEventListener('click',()=>{
  const next=nextOpenRound(game);if(next>=0)selectRound(next,true);
 });
 $('brezel-setup-back').addEventListener('click',()=>setupStep(game.step-1));
 $('brezel-setup-next').addEventListener('click',()=>{if(game.players.length)setupStep(2);});
 $('brezel-ready').addEventListener('click',()=>{
  if(game.started||game.step!==2||!game.players.length)return;
  game.started=true;game.active=0;save();render();$('brezel-entry-title').focus();
 });
 $('brezel-finish').addEventListener('click',()=>{
  if(!complete(game)||scores.querySelector('[aria-invalid="true"]'))return;
  game.finished=true;save();render();$('brezel-ranking-title').focus();
 });
 $('brezel-correct').addEventListener('click',()=>{
  game.finished=false;save();render();$('brezel-entry-title').focus();
 });
 $('brezel-new-game').addEventListener('click',()=>{
  if(!game.started)return;
  if(game.players.some(p=>p.scores.some(isScore))&&!g.confirm('Die Ergebnisse dieses Spiels löschen und neu beginnen? Die Namen bleiben eingetragen; der letzte Spieler rückt nach vorne.'))return;
  game.players=nextGamePlayers(game.players,game.rounds);game.started=false;game.finished=false;game.active=0;setupStep(0);
 });
 renderArchive();render();
})(typeof window==='undefined'?globalThis:window);
