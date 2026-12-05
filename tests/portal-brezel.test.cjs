'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {restore,restoreGame,newMatch,playOrder,planWarnings,applyPlan,complete,nextOpenRound,total,ranking,calculation,isScore}=require('../js/features/portal/portal-brezel.js');
test('Brezelzettel stellt Ergebnisse und aktuelle Runde wieder her und unterscheidet leere Felder von 0',()=>{
 const sheet=restore(JSON.stringify({rounds:3,round:1,players:[{name:' Beispiel ',scores:[null,0,42]},{name:'Test',scores:[7,-3,10]}]}));
 assert.equal(sheet.round,1);
 assert.deepEqual(sheet.players,[{name:'Beispiel',scores:[null,0,42]},{name:'Test',scores:[7,-3,10]}]);
 assert.deepEqual(sheet.players.map(total),[42,14]);
});
test('Brezelzettel fängt ungültige Daten ab und ergänzt fehlende Einträge',()=>{
 assert.deepEqual(restore('{kaputt'),{rounds:3,round:0,players:[],finished:false,order:'highest'});
 assert.deepEqual(restore(JSON.stringify({rounds:2,round:95,players:[{name:'',scores:[]},{name:'Beispiel',scores:['3']}]})),
  {rounds:2,round:1,players:[{name:'Beispiel',scores:[null,null]}],finished:false,order:'highest'});
 for(const value of [null,NaN,2.4,1e6,'2'])assert.equal(isScore(value),false);
});

test('Rangliste entsteht erst bei vollständigem Abschluss; gleiche Summe ergibt denselben Platz',()=>{
 const base={rounds:2,round:1,players:[{name:'Anna',scores:[5,0]},{name:'Ben',scores:[3,7]},{name:'Clara',scores:[12,-2]}]};
 const open=restore(JSON.stringify(base));
 assert.equal(complete(open),true);
 assert.deepEqual(ranking(open),[]);
 const finished=restore(JSON.stringify({...base,finished:true}));
 assert.deepEqual(ranking(finished).map(({player,place,sum})=>[player.name,place,sum]),[['Ben',1,10],['Clara',1,10],['Anna',3,5]]);
 assert.equal(calculation(finished.players[2]),'12 + (-2) = 10 Punkte');
 assert.equal(calculation(finished.players[0]),'5 + 0 = 5 Punkte');
 base.players[0].scores[1]=null;
 const missing=restore(JSON.stringify({...base,finished:true}));
 assert.equal(missing.finished,false);
 assert.equal(complete(missing),false);
 assert.deepEqual(ranking(missing),[]);
});

test('Matchrunden speichern eigene Ergebnisse und sortieren nach ihrer jeweiligen Wertung',()=>{
 const first={rounds:1,round:0,players:[{name:'Anna',scores:[7]},{name:'Ben',scores:[2]}],finished:true,order:'highest'};
 const moved=restoreGame(JSON.stringify(first));
 assert.equal(moved.matches[0].players[0].scores[0],7);
 const second=newMatch(moved.matches[0]);
 assert.equal(second.finished,false);
 assert.deepEqual(second.players.map(p=>p.scores),[[null],[null]]);
 second.order='lowest';second.players[0].scores[0]=-3;second.players[1].scores[0]=0;second.finished=true;
 const game=restoreGame(JSON.stringify({active:1,matches:[moved.matches[0],second]}));
 assert.equal(game.active,1);
 assert.deepEqual(ranking(game.matches[0]).map(x=>x.sum),[7,2]);
 assert.deepEqual(ranking(game.matches[1]).map(x=>x.sum),[-3,0]);
 assert.equal(game.matches[0].order,'highest');
 assert.equal(game.matches[1].order,'lowest');
});

test('Matchplan legt 10 Spielrunden mit je 10 Einzelrunden an und behält vorhandene Ergebnisse',()=>{
 const game=restoreGame(JSON.stringify({rounds:1,round:0,players:[{name:'Test',scores:[7]}],finished:true}));
 assert.deepEqual(planWarnings(game,10,10,'lowest'),['Abgeschlossene Spielrunden mit geänderter Anzahl werden wieder geöffnet.']);
 applyPlan(game,10,10,'lowest');
 assert.equal(game.matches.length,10);
 assert.ok(game.matches.every(match=>match.rounds===10&&match.order==='lowest'));
 assert.equal(game.matches[0].players[0].scores[0],7);
 assert.equal(game.matches[0].finished,false);
 assert.equal(game.matches[9].players[0].name,'Test');
 assert.ok(game.matches[9].players[0].scores.every(n=>n===null));
 game.matches[9].players[0].scores[9]=42;
 assert.match(planWarnings(game,1,1,'')[0],/gehen verloren/);
});

test('Der letzte Spieler rückt je Spielrunde vor; die gespeicherte Spielerliste bleibt unverändert',()=>{
 const players=['Anna','Ben','Clara'];
 assert.deepEqual(playOrder(players,0),['Anna','Ben','Clara']);
 assert.deepEqual(playOrder(players,1),['Clara','Anna','Ben']);
 assert.deepEqual(playOrder(players,2),['Ben','Clara','Anna']);
 assert.deepEqual(playOrder(players,3),players);
 assert.deepEqual(players,['Anna','Ben','Clara']);
 assert.deepEqual(playOrder([],4),[]);
});
test('Startstatus und fester Rotationsschritt bleiben beim Neuladen erhalten',()=>{
 const base={rounds:2,players:[{name:'Anna',scores:[7,null]},{name:'Ben',scores:[2,null]}],turnIndex:3};
 const restored=restoreGame(JSON.stringify({active:0,started:true,matches:[base]}));
 assert.equal(restored.started,true);
 assert.equal(restored.matches[0].turnIndex,3);
 assert.deepEqual(playOrder(restored.matches[0].players,restored.matches[0].turnIndex).map(p=>p.name),['Ben','Anna']);
 assert.equal(restoreGame(JSON.stringify(base)).started,true);
});

test('Nächste offene Einzelrunde überspringt fertige Runden und zählt Null als gültig',()=>{
 const sheet={rounds:4,round:3,players:[{scores:[0,1,7,3]},{scores:[0,null,0,9]}]};
 assert.equal(nextOpenRound(sheet),1);
 sheet.round=1;
 assert.equal(nextOpenRound(sheet),-1);
 sheet.players[1].scores[1]=0;
 assert.equal(nextOpenRound(sheet),-1);
 assert.equal(nextOpenRound({rounds:2,round:0,players:[]}),-1);
});
