'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {restore,total,isScore}=require('../js/features/portal/portal-brezel.js');
test('Brezelzettel stellt Ergebnisse und aktuelle Runde wieder her und unterscheidet leere Felder von 0',()=>{
 const sheet=restore(JSON.stringify({rounds:3,round:1,players:[{name:' Beispiel ',scores:[null,0,42]},{name:'Test',scores:[7,-3,10]}]}));
 assert.equal(sheet.round,1);
 assert.deepEqual(sheet.players,[{name:'Beispiel',scores:[null,0,42]},{name:'Test',scores:[7,-3,10]}]);
 assert.deepEqual(sheet.players.map(total),[42,14]);
});
test('Brezelzettel fängt ungültige Daten ab und ergänzt fehlende Einträge',()=>{
 assert.deepEqual(restore('{kaputt'),{rounds:3,round:0,players:[]});
 assert.deepEqual(restore(JSON.stringify({rounds:2,round:95,players:[{name:'',scores:[]},{name:'Beispiel',scores:['3']}]})),
  {rounds:2,round:1,players:[{name:'Beispiel',scores:[null,null]}]});
 for(const value of [null,NaN,2.4,1e6,'2'])assert.equal(isScore(value),false);
});
