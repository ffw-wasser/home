(function(g){
 'use strict';
 const scoreModel=g.BrezelScoreModel??(typeof module!=='undefined'&&module.exports?require('../portal/brezel-score-model'):null);
 // A name is only an identity within its transferred group: never merge names across tables.
 function individualBrezelRanking(groups){
  const ranked=groups.flatMap(group=>(group.ranking??[]).filter(row=>Number.isSafeInteger(row.pretzels)&&row.pretzels>0).map(row=>({name:row.name,group:group.name,groupId:group.id,pretzels:row.pretzels})))
   .sort((a,b)=>b.pretzels-a.pretzels||a.name.localeCompare(b.name,'de')||a.group.localeCompare(b.group,'de',{numeric:true})||String(a.groupId).localeCompare(String(b.groupId)));
  let place=0;
  return ranked.map((row,i)=>{if(!i||row.pretzels!==ranked[i-1].pretzels)place=i+1;return {...row,place};});
 }
 // Only flag a provisional leading value if every displayed player has a comparable number of confirmed throws.
 function comparableLiveLeaders(current,rows){
  if(!current||rows.length<2||current.invalidThrows||!Number.isInteger(current.playerCount)||current.rows.length!==current.playerCount||rows.some(row=>!row.live))return new Set();
  const count=rows[0].live.entered;
  if(!Number.isSafeInteger(count)||count<1||rows.some(row=>row.live.entered!==count))return new Set();
  const best=(current.order==='lowest'?Math.min:Math.max)(...rows.map(row=>row.live.points));
  return new Set(rows.filter(row=>row.live.points===best).map(row=>row.live));
 }
 function comparableSetRecords(modes,order){
  const byRounds=new Map();
  for(const mode of modes){
   const records=Array.isArray(mode.setRecords)?mode.setRecords:mode.bestSet?[...new Set(mode.bestSet.holders.map(h=>h.rounds))].map(rounds=>({rounds,points:mode.bestSet.points,holders:mode.bestSet.holders.filter(h=>h.rounds===rounds)})):[];
   for(const record of records){
    const rounds=record.rounds,points=record.points;
    if(!scoreModel.validTotal(points,rounds))continue;
    let known=byRounds.get(rounds);
    if(!known||(order==='lowest'?points<known.points:points>known.points)){known={rounds,points,holders:[]};byRounds.set(rounds,known);}
    if(points===known.points)known.holders.push(...record.holders.map(holder=>({...holder,group:mode.group})));
   }
  }
  return [...byRounds.values()].sort((a,b)=>a.rounds-b.rounds);
 }
 function checkedGroups(values){
  return values.map(entry=>scoreModel.summaryPlausible(entry)?entry:{...entry,ranking:[],bestRounds:[],highestRound:undefined,milestones:[],liveSet:undefined,invalidGroup:true});
 }
 const qualificationModes=['balanced','highest','sum'];
 const qualificationLabels={balanced:'Hoch-/Tief-Rang',highest:'Ø Hochpunkte',sum:'Punkte gesamt'};
 function validPreliminary(entry){
  const stats=entry.preliminaryPoints;
  return stats&&['highest','lowest'].every(mode=>{
   const value=stats[mode];
   return value&&Number.isSafeInteger(value.throws)&&value.throws>=0&&Number.isSafeInteger(value.points)&&value.points>=6*value.throws&&value.points<=300*value.throws;
  });
 }
 // Exact fractions protect equal-point play-offs from display rounding.
 function qualifyScore(entry,mode){
  if(!validPreliminary(entry)||entry.invalidGroup||entry.invalidSets||entry.liveSet?.invalidThrows)return null;
  const {highest:h,lowest:l}=entry.preliminaryPoints;
  if(mode==='highest')return h.throws?{num:BigInt(h.points),den:BigInt(h.throws)}:null;
  if(!(h.throws+l.throws))return null;
  if(mode==='sum')return {num:BigInt(h.points)+BigInt(l.points),den:1n};
  return null; // mixed scoring needs comparison of the participating tables, not invented points.
 }
 function compareScores(a,b){const diff=b.num*a.den-a.num*b.den;return diff===0n?0:diff>0n?1:-1;}
 function qualificationRanking(values,mode='sum'){
  const pending=values.filter(x=>!x.invalidGroup&&!x.invalidSets&&!validPreliminary(x));
  const candidates=values.filter(x=>validPreliminary(x)&&!x.invalidGroup&&!x.invalidSets&&!x.liveSet?.invalidThrows&&(x.preliminaryPoints.highest.throws+x.preliminaryPoints.lowest.throws)>0);
  let ranked=[],commonModes=[];
  if(mode==='balanced'&&candidates.length){
   // Compare actual averages in modes all candidates have played; each common mode has equal weight.
   commonModes=['highest','lowest'].filter(order=>candidates.every(x=>x.preliminaryPoints[order].throws>0));
   if(commonModes.length){
    const ranks=new Map(candidates.map(x=>[x,0]));
    for(const order of commonModes){
     const rows=candidates.map(entry=>({entry,q:{num:BigInt(entry.preliminaryPoints[order].points)*(order==='lowest'?-1n:1n),den:BigInt(entry.preliminaryPoints[order].throws)}})).sort((a,b)=>compareScores(a.q,b.q));
     let place=0;rows.forEach((row,i)=>{if(!i||compareScores(row.q,rows[i-1].q)!==0)place=i+1;ranks.set(row.entry,ranks.get(row.entry)+place);});
    }
    ranked=candidates.map(entry=>({entry,q:{num:-BigInt(ranks.get(entry)),den:BigInt(commonModes.length)},total:ranks.get(entry)/commonModes.length}));
   }
  }else ranked=candidates.flatMap(entry=>{const q=qualifyScore(entry,mode);return q?[{entry,q,total:Number(q.num)/Number(q.den)}]:[];});
  ranked.sort((a,b)=>compareScores(a.q,b.q)||a.entry.name.localeCompare(b.entry.name,'de',{numeric:true})||String(a.entry.id).localeCompare(String(b.entry.id)));
  return {ranked,pending,mode,commonModes};
 }
 function finalists(input,mode='sum'){
  const {ranked,pending,commonModes}=qualificationRanking(input,mode);
  if(pending.length||ranked.length<2)return {eligible:[],locked:[],tie:false,pending,mode,ranked,commonModes};
  const cutoff=ranked[1].q,eligible=ranked.filter(x=>compareScores(x.q,cutoff)<=0),locked=ranked.filter(x=>compareScores(x.q,cutoff)<0);
  return {eligible,locked,tie:eligible.length>2,pending,mode,ranked,commonModes};
 }
 function finalResult(final){
  if(!final||final.teams.length!==2)return null;
  const teams=final.teams.map(team=>{
   const played=team.players.filter(p=>scoreModel.validTotal(p.points,final.rounds));
   const points=played.reduce((sum,p)=>sum+p.points,0);
   return {name:team.name,count:team.players.length,entered:played.length,points,average:played.length===team.players.length?points/team.players.length:null};
  });
  const complete=teams.every(t=>t.count>0&&t.entered===t.count);
  const diff=complete?(teams[0].points*teams[1].count-teams[1].points*teams[0].count)*(final.order==='lowest'?-1:1):0;
  return {teams,complete,winner:complete&&diff!==0?(diff>0?0:1):null,tie:complete&&diff===0};
 }
 const playerKey=name=>name.normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('de');
 function prizeCandidates(final){
  const result=finalResult(final);
  if(!final?.finished||!result?.complete||result.winner===null)return [];
  const team=final.teams[result.winner];
  if(team.players.some(p=>!Number.isSafeInteger(p.pretzels)||p.pretzels<0))return [];
  const fewest=Math.min(...team.players.map(p=>p.pretzels));
  return team.players.filter(p=>p.pretzels===fewest);
 }
 function finalPrize(final){
  const eligible=prizeCandidates(final),result=finalResult(final);
  if(!eligible.length||!result)return null;
  const selected=eligible.find(p=>p.name===final.award);
  return selected?{team:result.winner,group:final.teams[result.winner].name,id:final.teams[result.winner].id,name:selected.name}:null;
 }
 function awardFinal(final,player){
  if(!prizeCandidates(final).some(p=>p.name===player))return false;
  final.award=player;return true;
 }
 function attachFinalRoster(final,values){
  if(!final)return false;
  let changed=false;
  for(const team of final.teams){
   const entries=values.filter(x=>team.id?x.id===team.id:x.name===team.name);
   if(entries.length!==1||entries[0].invalidGroup||entries[0].invalidSets)continue;
   const entry=entries[0];
   if(!team.id&&entry.id){team.id=entry.id;changed=true;}
   for(const p of team.players)if(!Number.isSafeInteger(p.pretzels)){
    p.pretzels=entry.ranking.find(r=>playerKey(r.name)===playerKey(p.name))?.pretzels??0;changed=true;
   }
  }
  return changed;
 }
 function withFinalPrize(values,final){
  const prize=finalPrize(final);if(!prize)return values;
  const matches=values.filter(x=>prize.id?x.id===prize.id:x.name===prize.group);
  if(matches.length!==1||matches[0].invalidGroup||matches[0].invalidSets)return values;
  return values.map(entry=>{
   if(entry!==matches[0])return entry;
   const ranking=entry.ranking.map(r=>({...r}));
   const player=ranking.find(p=>playerKey(p.name)===playerKey(prize.name));
   if(player)player.pretzels++;
   else ranking.push({name:prize.name,pretzels:1});
   ranking.sort((a,b)=>b.pretzels-a.pretzels||a.name.localeCompare(b.name,'de'));
   let place=0;ranking.forEach((row,i)=>{if(!i||row.pretzels!==ranking[i-1].pretzels)place=i+1;row.place=place;});
   return {...entry,ranking};
  });
 }
 function restoreFinal(value){
  if(!value||!['highest','lowest'].includes(value.order)||!Number.isInteger(value.rounds)||value.rounds<1||value.rounds>10||!Array.isArray(value.teams)||value.teams.length!==2)return null;
  const validName=(x,max)=>typeof x==='string'&&x.trim()&&x.length<=max;
  if(!value.teams.every(team=>validName(team.name,60)&&Array.isArray(team.players)&&team.players.length>0&&team.players.length<=30&&team.players.every(p=>validName(p.name,90)&&(p.points===null||scoreModel.validTotal(p.points,value.rounds)))))return null;
  const final={rounds:value.rounds,order:value.order,teams:value.teams.map(team=>({name:team.name,...(typeof team.id==='string'&&team.id?{id:team.id}:{}),players:team.players.map(p=>({name:p.name,points:p.points,...(Number.isSafeInteger(p.pretzels)&&p.pretzels>=0?{pretzels:p.pretzels}:{})}))})),finished:value.finished===true};
  if(final.finished&&!finalResult(final).complete)final.finished=false;
  if(typeof value.award==='string')awardFinal(final,value.award);
  return final;
 }
 if(typeof module!=='undefined'&&module.exports)module.exports={individualBrezelRanking,comparableLiveLeaders,comparableSetRecords,checkedGroups,qualificationRanking,finalists,finalResult,restoreFinal,prizeCandidates,finalPrize,awardFinal,attachFinalRoster,withFinalPrize};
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
 const finalControls=$('brezel-final-controls');
 let final=null,finalKey=null,finalEditorKey='',lastValues=[],qualificationMode='sum';
 const finalFormat=new Intl.NumberFormat('de-DE',{maximumFractionDigits:3});
 function readFinal(source){
  const key='h2o-brezel-final:'+source+':'+day();
  if(key===finalKey)return;
  finalKey=key;final=null;finalEditorKey='';
  try{final=restoreFinal(JSON.parse(g.localStorage.getItem(key)));const mode=g.localStorage.getItem(key+':qualification');qualificationMode=qualificationModes.includes(mode)?mode:'sum';}catch{qualificationMode='sum';}
 }
 function saveFinal(){
  if(!finalKey)return false;
  try{g.localStorage.setItem(finalKey,JSON.stringify(final));return true;}catch{return false;}
 }
 function refreshFinal(){
  finalEditorKey='';renderedSnapshot=null;render(lastValues);
 }
 function finalCandidates(values){return finalists(values,qualificationMode);}
 function pointLabel(value,mode){return finalFormat.format(value)+(mode==='sum'?' P.':mode==='highest'?' Ø':' Rang');}
 function finalMatchCard(parent,qual){
  const section=node('section',undefined,'brezel-final-match');
  section.append(node('h4',final?'🏆 Finale':'Finale · Qualifikation','brezel-final-title'));
  if(final){
   const result=finalResult(final),label=final.finished?(result.tie?'Gleichstand · Stechen nötig':'🏆 Sieger: '+result.teams[result.winner].name):'Finalrunde · '+final.rounds+(final.rounds===1?' Wurf':' Würfe')+' je Spieler · '+(final.order==='lowest'?'Tief':'Hoch');
   section.append(node('p',label,'brezel-final-state'));
   const pair=node('div',undefined,'brezel-final-pair');
   result.teams.forEach((team,i)=>{
    const card=node('div',undefined,'brezel-final-side');
    if(final.finished&&result.winner===i)card.classList.add('brezel-final-champion');
    card.append(node('strong',team.name),node('b',team.average===null?team.entered+'/'+team.count:finalFormat.format(team.average)),node('small',team.average===null?'Spieler erfasst':'Ø Punkte / Spieler'));pair.append(card);
   });section.append(pair);
   if(final.finished&&!result.tie){
    const prize=finalPrize(final),candidates=prizeCandidates(final);
    section.append(node('p',prize?'🥨 +1 Brezel für '+prize.name:candidates.length?'Eine Brezel · Empfänger auswählen':'Final-Brezel · Vorrunde erneut übertragen','brezel-final-prize'));
   }
  }else if(qual.eligible.length){
   if(qual.tie){
    section.append(node('p','Gleichstand · Stechen um Finalplatz','brezel-final-state'));
    const pair=node('div',undefined,'brezel-final-pair');
    for(const entry of qual.locked){const box=node('div',undefined,'brezel-final-side');box.append(node('strong',entry.entry.name),node('b',pointLabel(entry.total,qual.mode)),node('small','Derzeit vorne'));pair.append(box);}
    const tied=qual.eligible.filter(x=>!qual.locked.includes(x)),tie=node('div',undefined,'brezel-final-side');const names=node('strong',tied.map(x=>x.entry.name).join(' / '));names.title=names.textContent;tie.append(names,node('b',pointLabel(tied[0].total,qual.mode)),node('small',qual.locked.length?'Ein Platz offen':'Zwei Plätze offen'));pair.append(tie);section.append(pair);
   }
   else{
    const pair=node('div',undefined,'brezel-final-pair');
    for(const entry of qual.eligible){const box=node('div',undefined,'brezel-final-side');box.append(node('strong',entry.entry.name),node('b',pointLabel(entry.total,qual.mode)),node('small',qualificationLabels[qual.mode]));pair.append(box);}section.append(pair);
   }
  }else section.append(node('p',qual.pending?.length?'Punkte noch nicht vollständig · H₂O neu öffnen':'Qualifikation läuft','brezel-final-state'));
  parent.append(section);
 }
 function tournamentEditor(values){
  const qual=finalCandidates(values),active=values.some(x=>x.progress?.setsRemaining>0);
  const key=final?JSON.stringify(final):JSON.stringify({active,mode:qual.mode,pending:qual.pending.map(x=>x.name),eligible:qual.eligible.map(x=>[x.entry.id,x.entry.name,x.total,x.entry.ranking.map(r=>r.name)])});
  if(key===finalEditorKey)return;finalEditorKey=key;
  finalControls.replaceChildren();finalControls.hidden=!values.length&&!final;
  if(finalControls.hidden)return;
  finalControls.append(node('h3','🏆 Turnier & Finale'));
  const box=node('div',undefined,'brezel-final-editor');
  finalMatchCard(box,qual);finalControls.append(box);
  if(final){
   const note=node('p','Finale getrennt von der Vorrunde · Gesamtsumme je Spieler aus '+final.rounds+(final.rounds===1?' echtem Wurf':' echten Würfen')+'.','brezel-house-caption');box.append(note);
   const fields=node('div',undefined,'brezel-final-fields'),finish=node('button','Finale auswerten','outline-button');finish.type='button';
   for(const team of final.teams){
    const column=node('fieldset'),legend=node('legend',team.name);column.append(legend);
    team.players.forEach(player=>{
     const row=node('label',undefined,'brezel-final-input');row.append(node('span',player.name));
     const input=node('input');input.type='number';input.inputMode='numeric';input.step='1';input.min=String(6*final.rounds);input.max=String(300*final.rounds);input.value=player.points??'';input.disabled=final.finished;input.setAttribute('aria-label',team.name+' · '+player.name+' · Punkte');
     input.addEventListener('change',()=>{
      const n=input.valueAsNumber,ok=scoreModel.validTotal(n,final.rounds);
      player.points=ok?n:null;
      input.setCustomValidity(!input.value||ok?'':'Diese Summe ist mit '+final.rounds+' Würfen nicht möglich.');
      if(!ok&&input.value)input.reportValidity();
      const saved=saveFinal();finish.disabled=!saved||!finalResult(final).complete;if(!saved)g.alert('Änderung konnte nicht gespeichert werden.');
      const match=box.querySelector('.brezel-final-match');match.remove();const holder=node('div');finalMatchCard(holder,qual);box.prepend(holder.firstElementChild);
      // The projection refreshes without replacing the active editor.
      finalEditorKey=JSON.stringify(final);renderedSnapshot=null;render(lastValues);
     });row.append(input);column.append(row);
    });fields.append(column);
   }box.append(fields);
   if(final.finished){
    const candidates=prizeCandidates(final);
    if(!finalPrize(final)&&candidates.length){
     const chooser=node('fieldset');chooser.append(node('legend','Eine Final-Brezel für den Spieler mit den wenigsten Brezeln'));
     for(const player of candidates){
      const pick=node('button',player.name+' · '+player.pretzels+' 🥨','outline-button');pick.type='button';
      pick.addEventListener('click',()=>{if(!awardFinal(final,player.name))return;if(!saveFinal()){delete final.award;g.alert('Brezel konnte nicht gespeichert werden.');return;}refreshFinal();});chooser.append(pick);
     }box.append(chooser);
    }
    const edit=node('button','Finale korrigieren','outline-button');edit.type='button';edit.addEventListener('click',()=>{if(finalPrize(final)&&!g.confirm('Finale korrigieren? Die Final-Brezel wird bis zur erneuten Auswertung zurückgenommen.'))return;final.finished=false;delete final.award;saveFinal();refreshFinal();});box.append(edit);
    if(finalResult(final).tie){const repeat=node('button','Stechen starten','outline-button');repeat.type='button';repeat.addEventListener('click',()=>{if(!g.confirm('Neue Entscheidungsrunde starten? Die Vorrunde bleibt erhalten.'))return;for(const team of final.teams)for(const p of team.players)p.points=null;final.finished=false;saveFinal();refreshFinal();});box.append(repeat);}
   }else{
    finish.disabled=!finalResult(final).complete;finish.addEventListener('click',()=>{if(!finalResult(final).complete)return;final.finished=true;const candidates=prizeCandidates(final);if(candidates.length===1)awardFinal(final,candidates[0].name);if(!saveFinal()){final.finished=false;delete final.award;g.alert('Finalergebnis konnte nicht gespeichert werden.');return;}refreshFinal();});box.append(finish);
   }
   return;
  }
  const selectionMode=node('select');selectionMode.setAttribute('aria-label','Finalqualifikation nach Punkten');
  for(const [value,title] of [['balanced','Hoch & Tief · getrennte Rangwertung'],['highest','Nur Hochsätze · Ø-Punkte'],['sum','Gesamtsumme aller Punkte']]){const opt=node('option',title);opt.value=value;selectionMode.append(opt);}
  selectionMode.value=qualificationMode;selectionMode.addEventListener('change',()=>{qualificationMode=selectionMode.value;try{g.localStorage.setItem(finalKey+':qualification',qualificationMode);}catch{}refreshFinal();});
  const modeLabel=node('label','Qualifikation nach Punkten');modeLabel.append(selectionMode);box.append(modeLabel);
  if(qualificationMode==='balanced')box.append(node('p','Hoch und Tief werden nach tatsächlichen Durchschnittspunkten getrennt gereiht. Gemeinsame Wertungen zählen gleich.','brezel-house-caption'));
  if(qual.pending.length){box.append(node('p','Punkte fehlen von '+qual.pending.map(x=>x.name).join(', ')+'. Auf diesen Tisch-Handys H₂O neu öffnen.','brezel-house-warning'));return;}
  if(active){box.append(node('p','Finale erst nach Abschluss der Vorrunde starten.','brezel-house-caption'));return;}
  if(qual.eligible.length<2){box.append(node('p',qualificationMode==='balanced'&&!qual.commonModes.length?'Keine gemeinsame Hoch-/Tief-Wertung. Andere Qualifikation wählen oder vergleichbare Sätze spielen.':'Mindestens zwei Tische mit abgeschlossenen gewerteten Würfen erforderlich.','brezel-house-caption'));return;}
  const choices=node('fieldset');choices.append(node('legend',qual.tie?'Bei Gleichstand die Sieger des Stechens auswählen':'Finalisten bestätigen'));
  const selected=new Set(qual.tie?qual.locked:qual.eligible),options=[];
  for(const entry of qual.eligible){
   const row=node('label'),check=node('input');check.type='checkbox';check.checked=selected.has(entry);check.disabled=!qual.tie||qual.locked.includes(entry);
   check.addEventListener('change',()=>{if(check.checked)selected.add(entry);else selected.delete(entry);update();});
   row.append(check,node('span',entry.entry.name+' · '+pointLabel(entry.total,qual.mode)));choices.append(row);options.push(check);
  }
  box.append(choices);
  const roster=node('div',undefined,'brezel-final-fields'),settings=node('div',undefined,'brezel-final-settings'),rounds=node('input'),order=node('select');
  rounds.type='number';rounds.min='1';rounds.max='10';rounds.value='1';rounds.setAttribute('aria-label','Würfe je Spieler im Finale');
  for(const [value,title] of [['highest','Höchster Durchschnitt'],['lowest','Niedrigster Durchschnitt']]){const opt=node('option',title);opt.value=value;order.append(opt);}
  order.setAttribute('aria-label','Finalwertung');const roundLabel=node('label','Würfe pro Spieler');roundLabel.append(rounds);settings.append(roundLabel,order);box.append(settings,roster);
  const start=node('button','Finale starten','outline-button');start.type='button';box.append(start);
  const rosters=new Map();
  function update(){
   roster.replaceChildren();for(const candidate of selected){const team=candidate.entry,wrap=node('label',team.name+' · alle Spieler'),area=node('textarea');area.rows=4;area.value=rosters.get(candidate)??team.ranking.map(x=>x.name).join('\n');area.setAttribute('aria-label',team.name+' · Finalspieler');area.addEventListener('input',()=>rosters.set(candidate,area.value));rosters.set(candidate,area.value);wrap.append(area);roster.append(wrap);}
   start.disabled=selected.size!==2||!finalKey;
  }
  start.addEventListener('click',()=>{
   if(selected.size!==2||!rounds.reportValidity())return;
   const teams=[...selected].map(candidate=>({name:candidate.entry.name,id:candidate.entry.id,players:(rosters.get(candidate)??'').split(/\n/).map(x=>x.trim()).filter(Boolean).map(name=>({name,points:null,pretzels:candidate.entry.ranking.find(r=>playerKey(r.name)===playerKey(name))?.pretzels??0}))}));
   if(teams.some(team=>!team.players.length||team.players.length>30||team.players.some(p=>p.name.length>90)||new Set(team.players.map(p=>p.name.toLocaleLowerCase('de'))).size!==team.players.length)){g.alert('Bitte alle Finalspieler eindeutig eintragen (ein Name pro Zeile).');return;}
   if(!g.confirm('Die beiden Finalisten und ihre Spielerliste bestätigen? Die Vorrunden-Ergebnisse bleiben gespeichert.'))return;
   final=restoreFinal({teams,rounds:rounds.valueAsNumber,order:order.value,finished:false});
   if(!final||!saveFinal()){final=null;g.alert('Das Finale konnte nicht gespeichert werden.');return;}refreshFinal();
  });update();
 }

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
 let generation=0,watchEpoch=0,watching=false,pollTimer,showTimer,lastStatus='',lastRankSuccess=0,staleState=false;
 function showConnection(stale){staleState=stale;status.classList.toggle('brezel-house-stale',stale);status.textContent=stale?'⚠ Stand nicht aktuell · Verbindung prüfen':lastStatus;}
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
     if(Date.now()>=nextRankCheck&&!resetting&&(loadedSource===null||loadedSource===connection.source)){
      nextRankCheck=Date.now()+2300;
      const snapshot=await g.DrinksPush.request(connection,'/admin/portal/brezel/list',{source:connection.source});
      if(epoch===watchEpoch&&!root.hidden&&!document.hidden&&!resetting&&viewDay===day()&&g.eventDeviceReady()&&!dialog.open){loadedSource=connection.source;readFinal(connection.source);lastRankSuccess=Date.now();render(snapshot.groups??[]);showConnection(false);}
     }
    }
   }catch{if(epoch===watchEpoch&&!root.hidden&&!resetting)showConnection(true);}
   finally{if(epoch===watchEpoch&&!root.hidden)pollTimer=setTimeout(poll,2300);}
  };
  poll();
 }
 function clear(){final=null;finalKey=null;finalEditorKey='';lastValues=[];finalControls.replaceChildren();finalControls.hidden=true;renderedSnapshot=null;generation++;loadedSource=null;viewDay=null;if(dialog.open)dialog.close('cancel');stopCelebrations();groups.replaceChildren();leaders.replaceChildren();projector.replaceChildren();projectorLead.hidden=true;leaderBanner.hidden=true;leaderText.textContent='';boards.hidden=dayBoards.hidden=true;lastStatus='';lastRankSuccess=0;showConnection(false);button.disabled=false;reset.disabled=true;}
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
  if(entry.invalidGroup||entry.invalidSets||entry.liveSet?.invalidThrows)card.append(node('p',entry.invalidGroup?'Ergebnisse prüfen – ungültige Werte, nicht in der Gesamtwertung.':(entry.invalidSets?entry.invalidSets+' Satz/Sätze nicht gewertet. ':'')+(entry.liveSet?.invalidThrows?'Ungültige Würfe im laufenden Satz prüfen.':''),'brezel-house-warning'));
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
  for(const record of comparableSetRecords(modes,order)){
   const records=node('div',undefined,'brezel-house-set-record');
   records.append(node('h5','Bester Satz · '+record.rounds+(record.rounds===1?' Runde':' Runden')),node('strong',number.format(record.points)+' Punkte','brezel-house-record-score'));
   const holders=node('ul',undefined,'brezel-house-holders');
   for(const player of record.holders){
    const row=node('li');row.append(node('strong',player.name),node('span',player.group+' · '+player.rounds+(player.rounds===1?' Runde':' Runden')));holders.append(row);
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
   row.append(node('span',group.entry.invalidGroup?'–':place+'.','brezel-house-place'),node('span',group.entry.name),node('strong',group.entry.invalidGroup?'Prüfen':String(group.total)));
   list.append(row);
  });
  groupsCard.append(list);
  leaders.append(winnerTree(players,winnerExpanded),groupsCard);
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
  const tally=node('strong',entry.invalidGroup?'– 🥨':ranking.total+' 🥨'+(ranking.total>0?' · Brezelrang '+ranking.place:''),'brezel-projector-group-tally');
  if(leading)tally.classList.add('brezel-projector-group-lead');
  meta.append(tally);
  const visibleMode=qualificationMode==='balanced'?'sum':qualificationMode,qualifier=qualifyScore(entry,visibleMode);if(qualifier)meta.append(node('strong',pointLabel(Number(qualifier.num)/Number(qualifier.den),visibleMode),'brezel-projector-group-state'));
  if(entry.invalidGroup||entry.invalidSets||current?.invalidThrows)meta.append(node('span',entry.invalidGroup?'⚠ Ergebnis prüfen':entry.invalidSets?'⚠ '+entry.invalidSets+' Satz/Sätze prüfen':'⚠ Wurf prüfen','brezel-house-warning'));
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
  const key=x=>x.name.normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('de');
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
  else projectorNote(card,entry.invalidGroup?'Nicht in der Gesamtwertung':entry.noEligiblePlayers?'Keine gewerteten Spieler':'Noch keine Ergebnisse');
  if(rows.length>limit)projectorNote(card,'+'+(rows.length-limit)+' weitere unter „Details“');
  return card;
 }
 function renderProjector(values,ranked,inLead,players){
  projector.dataset.phase=final?'final':'preliminary';
  if(final){
   const stage=node('article',undefined,'brezel-projector-final-stage');
   const title=node('h3','🥨 Turnierfinale','brezel-final-stage-title');
   stage.append(title);finalMatchCard(stage,finalCandidates(values));
   stage.append(node('p',final.finished?'Endstand des Mannschaftsfinales':'Alle Spieler · gleiche Wurfanzahl · fairer Mannschaftsdurchschnitt','brezel-final-stage-subtitle'));
   if(players[0])stage.append(node('p','Brezelspitze: '+players[0].name+' ('+players[0].pretzels+' 🥨)','brezel-final-stage-footer'));
   projector.replaceChildren(stage);return;
  }

  let groupPlace=0;
  const score=new Map(ranked.map((x,i)=>{if(!i||x.total!==ranked[i-1].total)groupPlace=i+1;return [x.entry,{total:x.total,place:groupPlace}];}));
  const {card,head}=projectorTile('Gewinnbaum','brezel-projector-summary');
  finalMatchCard(card,finalCandidates(values));
  const awarded=ranked.reduce((sum,row)=>sum+row.total,0);
  const treeHeading=node('h4',de.format(awarded)+' 🥨 gesamt','brezel-projector-tree-heading');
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
  const facts=node('dl',undefined,'brezel-projector-facts');
  facts.setAttribute('aria-label','Tagesbestwerte');
  const fact=(label,score,names,tone)=>{
   if(!names.length)return;
   const pair=node('div',undefined,'brezel-projector-fact'),name=node('span',names[0]+(names.length>1?' +'+(names.length-1):''),'brezel-projector-fact-name');
   const value=node('dd');
   pair.dataset.tone=tone;name.title=names.join(', ');
   value.append(name,node('strong',score,'brezel-projector-fact-score'));pair.append(node('dt',label),value);facts.append(pair);
  };

  for(const [order,label] of [['highest','300er'],['lowest','6er']]){
   const modes=values.flatMap(group=>(group.milestones??[]).filter(x=>x.order===order).map(x=>({...x,group:group.name})));
   const max=Math.max(0,...modes.flatMap(x=>x.hits.map(y=>y.count)));
   const hitNames=modes.flatMap(x=>x.hits.filter(y=>y.count===max).map(y=>y.name+' · '+x.group));
   if(max)fact(label,de.format(max)+'×',hitNames,'hits');
  }
  if(facts.childElementCount&&!final&&values.length<=3)card.append(facts);
  else if(!final&&values.length<=3)projectorNote(card,'Noch keine 300er oder 6er.');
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
  lastValues=values;
  values=checkedGroups(values).slice().sort((a,b)=>Number(b.progress?.setsRemaining>0)-Number(a.progress?.setsRemaining>0)||a.name.localeCompare(b.name,'de',{numeric:true})||String(a.id).localeCompare(String(b.id)));
  if(attachFinalRoster(final,values))saveFinal();
  values=withFinalPrize(values,final);
  const snapshot=JSON.stringify([values.map(({updatedAt,...entry})=>entry),final,qualificationMode]);
  if(snapshot===renderedSnapshot){reset.disabled=resetting||!values.length;showConnection(staleState);return;}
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
  const players=individualBrezelRanking(values);
  projectorLead.hidden=true;projectorLead.textContent='';
  renderProjector(values,ranked,inLead,players);
  renderLeaders(values,ranked,players);
  tournamentEditor(values);if(final)dayBoards.hidden=false;
  boards.hidden=!values.length;
  groups.replaceChildren(...values.map((entry,index)=>groupCard(entry,index,inLead.has(entry))));
  reset.disabled=resetting||!values.length;
  lastStatus=values.length===1?'1 Spielgruppe':values.length?values.length+' Spielgruppen':'Heute noch keine Rangliste übertragen.';
  if(values.some(entry=>entry.invalidGroup||entry.invalidSets||entry.liveSet?.invalidThrows))lastStatus+=' · ⚠ Ergebnisse prüfen';showConnection(staleState);
 }
 async function load(){
  if(root.hidden||resetting||!g.eventDeviceReady({notice:true}))return;
  const token=++generation;renderedSnapshot=null;stopCelebrations();loadedSource=null;viewDay=day();button.disabled=true;reset.disabled=true;status.textContent='Ranglisten werden geladen …';
  try{
   const connection=await g.DrinksCentral.connection();if(token!==generation||root.hidden)return;
   if(!connection)throw new Error('Zuerst den Kontodienst in der Verwaltung verbinden.');
   startCelebrations(connection);
   const result=await g.DrinksPush.request(connection,'/admin/portal/brezel/list',{source:connection.source});
   if(token===generation&&!root.hidden&&g.eventDeviceReady()){if(viewDay!==day()){reloadDay();return;}loadedSource=connection.source;readFinal(connection.source);lastRankSuccess=Date.now();render(result.groups??[]);showConnection(false);}
  }catch(error){if(token===generation&&!root.hidden){showConnection(true);if(!watching)status.textContent=error.message||'Ranglisten derzeit nicht erreichbar.';}}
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
   if(finalKey)try{g.localStorage.removeItem(finalKey);g.localStorage.removeItem(finalKey+':qualification');}catch{}final=null;finalEditorKey='';render([]);status.textContent='Brezel-Ergebnisse zurückgesetzt.';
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
 g.setInterval(()=>{if(!document.hidden&&!root.hidden){reloadDay();if(lastRankSuccess&&Date.now()-lastRankSuccess>15000&&!resetting)showConnection(true);}},5000);
 g.BrezelHouse={clear,load};
})(globalThis);
