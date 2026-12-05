'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {restore,complete,total,ranking,calculation,isScore}=require('../js/features/portal/portal-brezel.js');
test('Brezelzettel stellt Ergebnisse und aktuelle Runde wieder her und unterscheidet leere Felder von 0',()=>{
 const sheet=restore(JSON.stringify({rounds:3,round:1,players:[{name:' Beispiel ',scores:[null,0,42]},{name:'Test',scores:[7,-3,10]}]}));
 assert.equal(sheet.round,1);
 assert.deepEqual(sheet.players,[{name:'Beispiel',scores:[null,0,42]},{name:'Test',scores:[7,-3,10]}]);
 assert.deepEqual(sheet.players.map(total),[42,14]);
});
test('Brezelzettel fängt ungültige Daten ab und ergänzt fehlende Einträge',()=>{
 assert.deepEqual(restore('{kaputt'),{rounds:3,round:0,players:[],finished:false});
 assert.deepEqual(restore(JSON.stringify({rounds:2,round:95,players:[{name:'',scores:[]},{name:'Beispiel',scores:['3']}]})),
  {rounds:2,round:1,players:[{name:'Beispiel',scores:[null,null]}],finished:false});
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
