/* Three real dice: 1=100, 6=60. Zero is absence, never an actual throw. */
(function(g){
 'use strict';
 const faces=[100,2,3,4,5,60],throws=new Set();
 for(const a of faces)for(const b of faces)for(const c of faces)throws.add(a+b+c);
 const validThrow=n=>Number.isSafeInteger(n)&&throws.has(n);
 const validEntry=n=>n===0||validThrow(n);
 // Cache reachable totals for exactly n confirmed, played throws (up to 99).
 const totals=[new Uint8Array([1])];
 function validTotal(n,rounds){
  if(!Number.isInteger(rounds)||rounds<0||rounds>99||!Number.isSafeInteger(n)||n<6*rounds||n>300*rounds)return false;
  while(totals.length<=rounds){
   const previous=totals.at(-1),next=new Uint8Array(previous.length+300);
   for(let i=0;i<previous.length;i++)if(previous[i])for(const value of throws)next[i+value]=1;
   totals.push(next);
  }
  return totals[rounds][n]===1;
 }
 const validSet=game=>game.players.every(p=>p.scores.every(validEntry));
 // Explicit absence or zero in a low set cannot beat a player who played every round.
 const fairPlayer=(order,player)=>player.scores.some(validThrow)&&(order!=='lowest'||player.scores.every(validThrow));
 function summaryPlausible(group){
  const one=record=>validThrow(record.points);
  const set=record=>record.holders?.length&&record.holders.every(holder=>validTotal(record.points,holder.rounds));
  return (!group.highestRound||one(group.highestRound))&&(group.bestRounds??[]).every(one)&&
   (group.liveSet?.rows??[]).every(row=>validTotal(row.points,row.entered))&&
   (group.milestones??[]).every(mode=>(!mode.bestSet||set(mode.bestSet))&&(mode.setRecords??[]).every(set));
 }
 const model={validThrow,validEntry,validTotal,validSet,fairPlayer,summaryPlausible};
 if(typeof module!=='undefined'&&module.exports)module.exports=model;
 else g.BrezelScoreModel=model;
})(globalThis);
