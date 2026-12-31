'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {newSetup,restoreGame,restorePaused,restoreLegacy,complete,ranking,nextGamePlayers,diceAfterKey,diceTotal,diceComplete,possibleSums,validManualText,possibleManualPrefix,nextOpenRound,calculation,isScore,scoreAfterKey,restoreHistory,recordResult,overallResults,singleRecords,houseSummary,joinPlayer,celebrationPoints,liveSetSnapshot,lastArchivedSet,clearFinalSheet}=require('../js/features/portal/portal-brezel.js');
const players=[{name:'Anna',scores:[20,3]},{name:'Ben',scores:[0,12]},{name:'Clara',scores:[15,-3]}];
const make=(opts={})=>restoreGame(JSON.stringify({rounds:2,players,started:true,finished:true,...opts}));
test('Neue Partien starten mit zehn Sätzen und zehn Runden; laufende Partien bleiben unverändert',()=>{
 for(const game of [restoreGame(null),restoreLegacy(null).game,newSetup(players,'lowest',true)]){
  assert.equal(game.setCount,10);
  assert.equal(game.rounds,10);
  assert.ok(game.players.every(p=>p.scores.length===10&&p.scores.every(n=>n===null)));
 }
 assert.deepEqual(newSetup(players,'lowest',true).players.map(p=>p.name),['Clara','Anna','Ben']);
 const saved=make({setCount:4,setIndex:2});
 assert.equal(saved.setCount,4);
 assert.equal(saved.rounds,2);
 assert.equal(saved.setIndex,2);
 assert.deepEqual(saved.players,players);
});
test('Die Wertung bestimmt die Reihenfolge aller addierten Spielrunden',()=>{
 assert.deepEqual(ranking(make()).map(x=>[x.name,x.sum,x.place]),[['Anna',23,1],['Ben',12,2],['Clara',12,2]]);
 assert.deepEqual(ranking(make({order:'lowest'})).map(x=>[x.name,x.sum,x.place]),[['Ben',12,1],['Clara',12,1],['Anna',23,3]]);
 assert.equal(calculation(players[2]),'15 + (-3) = 12 Punkte');
});
test('Satzregeln werden gespeichert, setzen die Sieger und bleiben im Verlauf erhalten',()=>{
 const group={id:'12345678-9999-4555-8999-123456789012',name:'Tisch 1'},day='2026-12-05',history=[];
 const first=make({setCount:2,setIndex:1,setOrders:[null,'lowest']});
 const second=restoreGame(JSON.stringify({...first,setIndex:2}));
 assert.equal(ranking(first)[0].name,'Anna');
 assert.equal(ranking(second)[0].name,'Ben');
 assert.equal(ranking(make({setCount:2,setIndex:2,order:'lowest'}))[0].name,'Ben','alte Partien behalten ihre Wertung');
 assert.equal(ranking(make({setCount:2,setIndex:2,setOrders:[null,'ungültig']}))[0].name,'Anna');
 recordResult(history,first,null,group.id,day);
 recordResult(history,second,null,group.id,day);
 assert.deepEqual(restoreHistory(history).map(({order})=>order),['highest','lowest']);
 const summary=houseSummary(history,group,day);
 assert.deepEqual(summary.ranking.map(({pretzels})=>pretzels),[1,1,1]);
 assert.deepEqual(summary.bestRounds.map(({order,points})=>[order,points]),[['highest',20],['lowest',-3]]);
});
test('Nur ein vollständiges abgeschlossenes Spiel hat eine Rangliste; 0 gilt als Ergebnis',()=>{
 const game=make({active:0,players:[{name:'Anna',scores:[0,2]},{name:'Ben',scores:[0,null]}]});
 assert.equal(complete(game),false);assert.equal(game.finished,false);assert.deepEqual(ranking(game),[]);
 assert.equal(nextOpenRound(game),1);
 assert.deepEqual(ranking(make({finished:false})),[]);
 for(const value of [null,NaN,2.4,1e6,'2'])assert.equal(isScore(value),false);
});
test('Erst ein neues Spiel dreht die Namensliste und leert die Ergebnisse',()=>{
 const game=make({active:1,finished:false});
 assert.deepEqual(game.players.map(p=>p.name),['Anna','Ben','Clara']);
 const next=nextGamePlayers(game.players,2);
 assert.deepEqual(next,[{name:'Clara',scores:[null,null]},{name:'Anna',scores:[null,null]},{name:'Ben',scores:[null,null]}]);
 assert.deepEqual(game.players.map(p=>p.scores),[[20,3],[0,12],[15,-3]]);
 assert.deepEqual(nextGamePlayers([{name:'Einzelspieler',scores:[1]}],1),[{name:'Einzelspieler',scores:[null]}]);
});
test('Nächster Satz dreht in Gegenrichtung, neue Partie bleibt unverändert',()=>{
 const first=nextGamePlayers(players,2,true),second=nextGamePlayers(first,2,true);
 assert.deepEqual(first.map(p=>p.name),['Ben','Clara','Anna']);
 assert.deepEqual(second.map(p=>p.name),['Clara','Anna','Ben']);
 assert.deepEqual(players.map(p=>p.scores),[[20,3],[0,12],[15,-3]]);
});
test('Niedrigstwertung ignoriert reine Null-Spieler in Satz, Tageswertung, Einzel- und Satzrekord',()=>{
 const game=make({order:'lowest',players:[{name:'Ada',scores:[6,6]},{name:'Ben',scores:[0,0]},{name:'Cem',scores:[0,7]}]});
 assert.deepEqual(ranking(game).map(x=>[x.name,x.sum,x.place]),[['Cem',7,1],['Ada',12,2]]);
 assert.equal(ranking(make({players:game.players})).length,3,'Höchstwertung bleibt unverändert');
 const history=[],group={id:'12345678-9999-4555-8999-123456789012',name:'Tisch 1'},day='2026-12-31';
 recordResult(history,game,null,group.id,day);
 const summary=houseSummary(history,group,day);
 assert.deepEqual(summary.ranking.map(p=>[p.name,p.pretzels]),[['Cem',1],['Ada',0]]);
 assert.deepEqual(summary.bestRounds,[{order:'lowest',points:0,names:['Cem']}]);
 assert.deepEqual(summary.milestones[0].bestSet,{points:7,holders:[{name:'Cem',rounds:2}]});
 assert.deepEqual(liveSetSnapshot({...game,finished:false}).rows.map(p=>p.name),['Cem','Ada']);
 const allZero=make({order:'lowest',players:[{name:'Ben',scores:[0,0]}]});
 assert.deepEqual(ranking(allZero),[]);
 const empty=[];recordResult(empty,allZero,null,group.id,day);
 const noWinner=houseSummary(empty,group,day,{setCount:1,setsRemaining:0});
 assert.deepEqual(noWinner.ranking,[]);assert.deepEqual(noWinner.bestRounds,[]);assert.equal(noWinner.noEligiblePlayers,true);
 assert.deepEqual(noWinner.milestones,[{order:'lowest',hits:[]}]);
});
test('Drei Würfel, 1 zählt 100, 6 zählt 60, Korrektur und Abwesenheit',()=>{
 let dice=[];for(const key of ['1','6','2'])dice=diceAfterKey(dice,key);
 assert.equal(diceTotal(dice),162);assert.equal(diceComplete(dice),true);
 assert.deepEqual(diceAfterKey(dice,'3'),dice);
 dice=diceAfterKey(dice,'Backspace');assert.equal(diceComplete(dice),false);assert.equal(diceTotal(dice),160);
 dice=diceAfterKey(dice,'5');assert.equal(diceTotal(dice),165);
 assert.equal(diceTotal([1,1,1]),300);assert.equal(diceTotal([2,2,2]),6);
 assert.deepEqual(diceAfterKey(dice,'0'),[0]);assert.equal(diceComplete([0]),true);
 assert.deepEqual(diceAfterKey([0],'6'),[6]);
 assert.equal(scoreAfterKey('30','1'),null);assert.equal(scoreAfterKey('30','0'),'300');
});
test('Der bisherige Spielstand wird lesbar archiviert, ohne Ergebnisse in das neue Spiel zu mischen',()=>{
 const result=restoreLegacy(JSON.stringify({active:1,matches:[{rounds:2,order:'highest',players},{rounds:2,order:'lowest',players}]}));
 assert.equal(result.archive.length,2);
 assert.deepEqual(result.archive[0].players[1].scores,[0,12]);
 assert.equal(result.game.order,'lowest');
 assert.deepEqual(result.game.players[0].scores,[null,null]);
 assert.equal(result.game.started,false);
 assert.equal(restoreGame('{kaputt').players.length,0);
});

test('Zahlenleiste ersetzt oder ergänzt den Wert und erlaubt keine neue Minuseingabe',()=>{
 assert.equal(scoreAfterKey('73','2',true),'2');
 assert.equal(scoreAfterKey('2','0'),'20');
 assert.equal(scoreAfterKey('','0'),'0');
 assert.equal(scoreAfterKey('0','7'),'7');
 assert.equal(scoreAfterKey('20','sign'),'20');
 assert.equal(scoreAfterKey('20','-'),'20');
 assert.equal(scoreAfterKey('-2','3'),'23');
 assert.equal(scoreAfterKey('-20','Backspace'),'-2');
 assert.equal(scoreAfterKey('-2','Backspace'),'');
 assert.equal(scoreAfterKey('999999','9'),null);
});

test('Abgeschlossene Partien bleiben getrennt gespeichert und Korrekturen aktualisieren dieselbe Partie',()=>{
 const history=[],game=make();
 assert.equal(recordResult(history,make({finished:false}),null),null);
 const id=recordResult(history,game,null);
 game.players[0].scores[0]=4;
 assert.equal(history[0].players[0].scores[0],20,'snapshot is independent');
 assert.equal(recordResult(history,game,id),id);
 assert.equal(history.length,1);assert.equal(history[0].players[0].scores[0],4);
 assert.equal(recordResult(history,make({order:'lowest'}),null),2);
 assert.deepEqual(restoreHistory(JSON.parse(JSON.stringify(history))),history);
 const damaged={...history[0],id:3,players:[{name:'Test',scores:[null,0]}]};
 assert.deepEqual(restoreHistory([...history,damaged]),history);
});
test('Gesamtwertung zählt Siege je Partie, auch bei verschiedenen Regeln und Gleichstand',()=>{
 const history=[];
 recordResult(history,make(),null);
 recordResult(history,make({order:'lowest'}),null);
 recordResult(history,make({players:[{name:'  anna  ',scores:[8,2]},{name:'David',scores:[1,0]}]}),null);
 assert.deepEqual(overallResults(history),[
  {name:'Anna',wins:2,games:3,place:1},{name:'Ben',wins:1,games:2,place:2},
  {name:'Clara',wins:1,games:2,place:2},{name:'David',wins:0,games:1,place:4}
 ]);
});

test('Beste Einzelwerte sind je Wertung getrennt und zeigen alle Gleichstände mit Partie und Runde',()=>{
 const makeRound=(id,order,players,finished=true)=>({id,order,rounds:2,players,finished});
 const entries=[
  makeRound(1,'highest',[{name:'Ada',scores:[15,15]},{name:'Ben',scores:[-9,1]}]),
  makeRound(2,'lowest',[{name:'Clara',scores:[-2,23]},{name:'David',scores:[0,-2]}]),
  makeRound(3,'highest',[{name:'Ben',scores:[4,15]},{name:'Clara',scores:[5,9]}]),
  makeRound(4,'lowest',[{name:'Ada',scores:[-99,0]}],false)
 ];
 assert.deepEqual(singleRecords(entries),[
  {order:'highest',value:15,players:[{name:'Ada',games:[{id:1,rounds:[1,2]}]},{name:'Ben',games:[{id:3,rounds:[2]}]}]},
  {order:'lowest',value:-2,players:[{name:'Clara',games:[{id:2,rounds:[1]}]},{name:'David',games:[{id:2,rounds:[2]}]}]}
 ]);
 assert.equal(singleRecords([makeRound(5,'lowest',[{name:'Test',scores:[0,1]}])])[0].value,0);
});

test('Später Einstieg zählt verpasste Runden mit null, aber nicht als gespielten Einzelrekord',()=>{
 const game=make({active:1,finished:false,order:'lowest',players:[{name:'Ada',scores:[7,null]}]});
 assert.equal(joinPlayer(game,' Ada '),null);
 assert.deepEqual(joinPlayer(game,'Ben'),{name:'Ben',scores:[0,null],missed:[0]});
 assert.equal(complete(game),false);
 game.players[0].scores[1]=8;game.players[1].scores[1]=3;game.finished=true;
 const restored=restoreGame(JSON.stringify(game));
 assert.equal(ranking(restored)[0].sum,3);
 const history=[];recordResult(history,restored,null);
 assert.deepEqual(restoreHistory(history)[0].players[1].missed,[0]);
 assert.equal(singleRecords(history)[0].value,3);
 assert.deepEqual(singleRecords(history)[0].players[0].games[0].rounds,[2]);
 assert.equal(joinPlayer(restored,'Cem'),null);
});

test('Feuerwerk nutzt genau den Zielwert für die Wertung des laufenden Satzes',()=>{
 assert.equal(celebrationPoints('highest'),300);
 assert.equal(celebrationPoints('lowest'),6);
});

test('Live-Zwischenstand enthält nur bestätigte Zahlen und keine Platzhalter oder Einzelwürfe',()=>{
 const game=make({finished:false,players:[{name:'Anna',scores:[7,40]},{name:'Ben',scores:[0,5],missed:[0]},{name:'Clara',scores:[null,null]}]});
 assert.deepEqual(liveSetSnapshot(game,{playerIndex:0,round:1,before:3,missed:false}),{setIndex:1,rounds:2,order:'highest',rows:[{name:'Anna',points:10,entered:2},{name:'Ben',points:5,entered:1}]});
 assert.deepEqual(liveSetSnapshot(game,{playerIndex:0,round:1,before:null,missed:false}).rows[0],{name:'Anna',points:7,entered:1});
 assert.equal(liveSetSnapshot(make()),null);
});

test('Der Spielzettel wird erst nach gespeichertem Endstand der ganzen Partie geleert',()=>{
 const first=make({setCount:2,setIndex:1}),final=make({setCount:2,setIndex:2,active:1}),history=[];
 const firstId=recordResult(history,first,null,null,'2026-12-05'),finalId=recordResult(history,final,null,null,'2026-12-05');
 assert.equal(lastArchivedSet(history,first,firstId),null);
 assert.equal(lastArchivedSet(history,final,firstId),null);
 assert.equal(clearFinalSheet(final,null),false);
 const archived=lastArchivedSet(history,final,finalId);
 assert.equal(clearFinalSheet(final,archived),true);
 assert.equal(final.active,0);
 assert.equal(final.finished,true);
 assert.equal(final.sheetCleared,true);
 assert.deepEqual(final.players.map(player=>[player.name,player.scores]),[['Anna',[null,null]],['Ben',[null,null]],['Clara',[null,null]]]);
 assert.deepEqual(ranking(archived),ranking(first));
 assert.equal(history.length,2);
});

test('300er, 6er und beste Satzsummen verwenden nur die passende Wertung und Tagesdaten',()=>{
 const group={id:'12345678-9999-4555-8999-123456789012',name:'Tisch 1'},day='2026-12-05',history=[];
 const high=make({players:[{name:'Anna',scores:[300,300]},{name:'Ben',scores:[6,400]}]});
 const low=make({order:'lowest',players:[{name:'Anna',scores:[6,6]},{name:'Ben',scores:[0,6],missed:[0]}]});
 recordResult(history,high,null,group.id,day);
 recordResult(history,low,null,group.id,day);
 recordResult(history,make({players:[{name:'Gestern',scores:[300,777]}]}),null,group.id,'2026-12-04');
 const live=make({order:'lowest',finished:false,players:[{name:'Anna',scores:[8,6]},{name:'Ben',scores:[null,6]}]});
 const progress={setCount:1,setsRemaining:1};
 const snapshot=liveSetSnapshot(live);
 const draft={playerIndex:0,round:0,before:6,missed:false};
 const result=houseSummary(history,group,day,progress,snapshot,live,draft);
 assert.deepEqual(result.milestones,[
  {order:'highest',hits:[{name:'Anna',count:2}],bestSet:{points:600,holders:[{name:'Anna',rounds:2}]}},
  {order:'lowest',hits:[{name:'Anna',count:4},{name:'Ben',count:2}],bestSet:{points:12,holders:[{name:'Anna',rounds:2}]}}
 ]);
 assert.equal(houseSummary(history,group,day,progress,snapshot,live).milestones[1].hits[0].count,3);
});
test('Unterbrochene Partie behält ihre Gruppe, Reihenfolge, Wertung und Entwurf; fertige Partien bleiben geschlossen',()=>{
 const group={id:'12345678-9999-4555-8999-123456789012',name:'Tisch 1'};
 const paused={id:'02345678-9999-4555-8999-123456789012',group,day:'2026-12-19',game:make({setCount:3,setIndex:2,active:1,finished:false,setOrders:[null,'lowest',null]}),pendingScore:{playerIndex:1,round:1,before:7}};
 const between={...paused,id:'22345678-9999-4555-8999-123456789012',recordId:12,pendingScore:null,game:make({setCount:3,setIndex:2,finished:true})};
 const ended={...paused,id:'32345678-9999-4555-8999-123456789012',game:make({setCount:3,setIndex:3,finished:true})};
 const saved=restorePaused(JSON.parse(JSON.stringify([paused,between,ended,{...paused,id:'invalid'}])));
 assert.equal(saved.length,2);
 assert.deepEqual(saved[0].game,paused.game);
 assert.deepEqual(saved[0].group,group);
 assert.deepEqual(saved[0].pendingScore,{playerIndex:1,round:1,before:7,missed:false});
 assert.equal(saved[1].game.finished,true);
 assert.equal(saved[1].recordId,12);
 const diceDraft={...paused,id:'42345678-9999-4555-8999-123456789012',game:make({setCount:3,setIndex:2,active:1,finished:false,players:[{name:'Ada',scores:[6,null]}]}),pendingScore:{playerIndex:0,round:1,before:12,missed:false,dice:[1,6]}};
 const restoredDice=restorePaused(JSON.parse(JSON.stringify([diceDraft])))[0];
 assert.deepEqual(restoredDice.pendingScore,diceDraft.pendingScore);
 assert.equal(restoredDice.game.players[0].scores[1],null);
 assert.equal(diceComplete(restoredDice.pendingScore.dice),false);

});

test('Nur tatsächlich mit drei Würfeln erreichbare Summen sind gültig; 76 bleibt ungültig',()=>{
 const faces=[100,2,3,4,5,60],expected=new Set([0]);
 for(const x of faces)for(const y of faces)for(const z of faces)expected.add(x+y+z);
 assert.deepEqual([...possibleSums].sort((a,b)=>a-b),[...expected].sort((a,b)=>a-b));
 for(let n=0;n<=300;n++)assert.equal(validManualText(String(n)),expected.has(n),'Wert '+n);
 assert.equal(validManualText('76'),false);assert.equal(validManualText('1'),false);
 assert.equal(possibleManualPrefix('1'),true);assert.equal(possibleManualPrefix('76'),false);
 assert.equal(validManualText('0'),true);assert.equal(validManualText('300'),true);
 // Old archived values are still readable, not silently deleted.
 assert.equal(ranking(make({players:[{name:'Alt',scores:[76,3]}]}))[0].sum,79);
});

test('Explizit nicht gespielte Sätze vergeben auch bei Höchstwertung keine Brezeln',()=>{
 const game=make({players:[{name:'Ada',scores:[0,0],missed:[0,1]}]});
 assert.deepEqual(ranking(game),[]);
 const history=[],group={id:'12345678-9999-4555-8999-123456789012',name:'Tisch 1'},day='2026-12-31';
 recordResult(history,game,null,group.id,day);
 const summary=houseSummary(history,group,day,{setCount:1,setsRemaining:0});
 assert.deepEqual(summary.ranking,[]);assert.equal(summary.noEligiblePlayers,true);assert.equal(summary.highestRound,undefined);
 assert.equal(restoreHistory(history)[0].players[0].scores.length,2);
});
