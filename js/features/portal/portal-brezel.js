/* Local score sheet. All throws and game rules stay at the table. */
(function(g){
 'use strict';
 const key='h2o-brezel-sheet-v1', maxRounds=99, maxPlayers=30;
 const empty=()=>({rounds:3,round:0,players:[],finished:false});
 const isScore=n=>Number.isSafeInteger(n)&&Math.abs(n)<=999999;
 const validName=name=>typeof name==='string'&&name.trim()&&name.length<=40;
 function restore(raw){
  try{
   const data=JSON.parse(raw);
   if(!Number.isInteger(data?.rounds)||data.rounds<1||data.rounds>maxRounds||!Array.isArray(data.players))return empty();
   const round=Number.isInteger(data.round)?Math.max(0,Math.min(data.round,data.rounds-1)):0;
   const sheet={rounds:data.rounds,round,players:data.players.filter(p=>validName(p?.name)&&Array.isArray(p.scores)).slice(0,maxPlayers)
    .map(p=>({name:p.name.trim(),scores:Array.from({length:data.rounds},(_,i)=>isScore(p.scores[i])?p.scores[i]:null)}))};
   sheet.finished=data.finished===true&&complete(sheet);
   return sheet;
  }catch{return empty();}
 }
 const complete=sheet=>sheet.players.length>0&&sheet.players.every(p=>p.scores.length===sheet.rounds&&p.scores.every(isScore));
 const total=player=>player.scores.reduce((sum,n)=>sum+(n??0),0);
 const number=new Intl.NumberFormat('de-DE');
 const calculation=player=>player.scores.map(n=>n<0?'('+number.format(n)+')':number.format(n)).join(' + ')+' = '+number.format(total(player))+' Punkte';
 function ranking(sheet){
  if(!sheet.finished||!complete(sheet))return [];
  const sorted=sheet.players.map(player=>({player,sum:total(player)})).sort((a,b)=>b.sum-a.sum);
  let place=0;
  return sorted.map((entry,i)=>{if(i===0||entry.sum!==sorted[i-1].sum)place=i+1;return {...entry,place};});
 }
 if(typeof module!=='undefined'&&module.exports)module.exports={restore,complete,total,ranking,calculation,isScore};
 if(!g.document)return;
 const $=id=>g.document.getElementById(id);
 const root=$('more-brezel');if(!root)return;
 const players=$('brezel-players'), names=$('brezel-names'), settings=$('brezel-settings'), roundCount=$('brezel-rounds'), roundSelect=$('brezel-round'), nameInput=$('brezel-name'), status=$('brezel-status');
 let sheet=empty();
 try{sheet=restore(g.localStorage.getItem(key));}catch{status.textContent='Der Spielzettel kann auf diesem Gerät nicht dauerhaft gespeichert werden.';}
 function save(){
  try{g.localStorage.setItem(key,JSON.stringify(sheet));status.textContent='';}
  catch{status.textContent='Der Spielstand bleibt nur bis zum Schließen oder Neuladen der App erhalten.';}
 }
 function node(tag,text){const item=g.document.createElement(tag);if(text!==undefined)item.textContent=text;return item;}
 function progress(){
  const filled=sheet.players.filter(p=>p.scores[sheet.round]!==null).length;
  $('brezel-progress').textContent=sheet.players.length?filled+' von '+sheet.players.length+' Ergebnissen eingetragen':'Noch keine Spieler hinzugefügt.';
  $('brezel-reset').hidden=!sheet.players.some(p=>p.scores.some(n=>n!==null));
  $('brezel-finish').disabled=!complete(sheet)||Boolean(players.querySelector('[aria-invalid="true"]'));
  const all=sheet.players.length*sheet.rounds;
  const completed=sheet.players.reduce((sum,p)=>sum+p.scores.filter(n=>n!==null).length,0);
  $('brezel-finish-status').textContent=all?completed+' von '+all+' Spielzügen eingetragen.':'Füge zuerst Spieler hinzu.';
 }
 function renderRound(){
  roundSelect.value=String(sheet.round);
  $('brezel-prev').disabled=sheet.round===0;
  $('brezel-next').disabled=sheet.round===sheet.rounds-1;
  players.replaceChildren();
  sheet.players.forEach((player,index)=>{
   const row=node('li'), label=node('label',player.name), score=node('input');
   score.id='brezel-score-'+index;label.htmlFor=score.id;
   score.type='number';score.min='-999999';score.max='999999';score.step='1';score.inputMode='decimal';score.placeholder='–';
   score.setAttribute('aria-label','Ergebnis für '+player.name);
   score.value=player.scores[sheet.round]??'';
   const enteredRound=sheet.round;
   score.addEventListener('input',()=>{
    const value=score.value===''?null:Number(score.value);
    const valid=!score.validity.badInput&&(value===null||isScore(value));
    if(!valid){score.setAttribute('aria-invalid','true');status.textContent='Bitte eine ganze Zahl zwischen −999.999 und 999.999 eingeben.';progress();return;}
    score.removeAttribute('aria-invalid');player.scores[enteredRound]=value;save();progress();
   });
   score.addEventListener('blur',()=>{if(score.hasAttribute('aria-invalid')){score.value=player.scores[enteredRound]??'';score.removeAttribute('aria-invalid');progress();}});
   row.append(label,score);players.append(row);
  });
  progress();
 }
 function renderNames(){
  names.replaceChildren();
  sheet.players.forEach((player,index)=>{
   const row=node('li'), input=node('input'), remove=node('button','Entfernen');
   input.type='text';input.maxLength=40;input.value=player.name;input.autocomplete='off';input.setAttribute('aria-label','Name von Spieler '+(index+1));
   input.addEventListener('change',()=>{
    const value=input.value.trim();
    if(!validName(value)){input.value=player.name;return;}
    player.name=value;input.value=value;remove.setAttribute('aria-label','Spieler '+value+' entfernen');save();renderRound();
   });
   remove.type='button';remove.className='secondary';remove.setAttribute('aria-label','Spieler '+player.name+' entfernen');
   remove.addEventListener('click',()=>{
    if(player.scores.some(n=>n!==null)&&!g.confirm(player.name+' mitsamt Ergebnissen entfernen?'))return;
    sheet.players.splice(index,1);save();renderNames();renderStage();nameInput.focus();
   });
   row.append(input,remove);names.append(row);
  });
  nameInput.disabled=$('brezel-add').disabled=sheet.players.length>=maxPlayers;
  $('brezel-ready').hidden=sheet.players.length===0;
 }
 function renderRounds(){
  roundCount.value=String(sheet.rounds);roundSelect.replaceChildren();
  for(let i=0;i<sheet.rounds;i++){const option=node('option','Runde '+(i+1)+' von '+sheet.rounds);option.value=String(i);roundSelect.append(option);}
  renderRound();
 }
 $('brezel-round-form').addEventListener('submit',event=>{
  event.preventDefault();
  const next=roundCount.valueAsNumber;
  if(!Number.isInteger(next)||next<1||next>maxRounds||next===sheet.rounds)return;
  if(sheet.players.some(p=>p.scores.slice(next).some(n=>n!==null))&&!g.confirm('Die Ergebnisse aus den entfernten Runden löschen?')){roundCount.value=String(sheet.rounds);return;}
  sheet.rounds=next;sheet.round=Math.min(sheet.round,next-1);
  for(const player of sheet.players)player.scores=Array.from({length:next},(_,i)=>player.scores[i]??null);
  save();renderRounds();
 });
 $('brezel-add-form').addEventListener('submit',event=>{
  event.preventDefault();
  const name=nameInput.value.trim();
  if(!validName(name)||sheet.players.length>=maxPlayers)return;
  sheet.players.push({name,scores:Array(sheet.rounds).fill(null)});nameInput.value='';
  save();renderNames();renderStage();nameInput.focus();
 });
 $('brezel-ready').addEventListener('click',()=>{settings.open=false;roundSelect.focus();});
 function selectRound(round){sheet.round=round;save();renderRound();}
 roundSelect.addEventListener('change',()=>selectRound(Number(roundSelect.value)));
 $('brezel-prev').addEventListener('click',()=>selectRound(sheet.round-1));
 $('brezel-next').addEventListener('click',()=>selectRound(sheet.round+1));
 function renderStage(){
  settings.hidden=sheet.finished;
  $('brezel-entry').hidden=sheet.finished||sheet.players.length===0;
  $('brezel-stage-title').textContent=sheet.finished?'Spiel abgeschlossen':'Euer Spielzettel';
  $('brezel-stage-note').textContent=sheet.finished
   ?sheet.players.length+' Spieler'+' · '+sheet.rounds+(sheet.rounds===1?' Runde':' Runden')
   :'Am Tisch würfeln, hier das fertige Ergebnis eintragen.';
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
   player.scores.forEach((score,i)=>rounds.append(node('li','Runde '+(i+1)+': '+number.format(score))));
   details.append(summary,rounds,node('p',calculation(player)));
   row.append(header,details);list.append(row);
  }
  progress();
 }
 $('brezel-finish').addEventListener('click',()=>{
  if(!complete(sheet)||players.querySelector('[aria-invalid="true"]'))return;
  sheet.finished=true;save();renderStage();$('brezel-ranking-title').focus();
 });
 $('brezel-correct').addEventListener('click',()=>{
  sheet.finished=false;save();renderStage();roundSelect.focus();
 });
 $('brezel-reset').addEventListener('click',()=>{
  if(!g.confirm('Alle Ergebnisse löschen und mit denselben Spielern neu starten?'))return;
  sheet.finished=false;sheet.players.forEach(p=>p.scores.fill(null));
  selectRound(0);renderStage();roundSelect.focus();
 });
 settings.open=sheet.players.length===0;renderNames();renderRounds();renderStage();
})(typeof window==='undefined'?globalThis:window);
