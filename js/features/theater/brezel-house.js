(function(g){
 'use strict';
 const $=id=>document.getElementById(id),node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 const root=$('brezelHouseView'),groups=$('brezel-house-groups'),status=$('brezel-house-status'),button=$('brezel-house-refresh');
 if(!root)return;
 let generation=0;
 function clear(){generation++;groups.replaceChildren();status.textContent='';button.disabled=false;}
 function render(values){
  groups.replaceChildren();
  for(const entry of values){
   const tile=node('article'),ranks=node('ul');tile.className='panel';
   tile.append(node('h3',entry.name));
   for(const item of entry.ranking){
    const row=node('li',item.place+'. '+item.name+' · 🥨 × '+item.pretzels);
    ranks.append(row);
   }
   tile.append(ranks);
   for(const record of entry.bestRounds)tile.append(node('p',(record.order==='lowest'?'Niedrigste':'Höchste')+' Einzelrunde: '+record.points+' Punkte · '+record.names.join(', ')));
   groups.append(tile);
  }
  status.textContent=values.length?'Übertragene Ranglisten':'Noch keine Rangliste übertragen.';
 }
 async function load(){
  if(root.hidden||!g.requireAdmin('brezelHouseView'))return;
  const token=++generation;button.disabled=true;status.textContent='Ranglisten werden geladen …';
  try{
   const connection=await g.DrinksCentral.connection();if(token!==generation||root.hidden)return;
   if(!connection)throw new Error('Zuerst den Kontodienst in der Verwaltung verbinden.');
   const result=await g.DrinksPush.request(connection,'/admin/portal/brezel/list',{source:connection.source});
   if(token===generation&&!root.hidden)render(result.groups??[]);
  }catch(error){if(token===generation&&!root.hidden)status.textContent=error.message||'Ranglisten derzeit nicht erreichbar.';}
  finally{if(token===generation)button.disabled=false;}
 }
 button.addEventListener('click',load);
 g.BrezelHouse={clear,load};
})(globalThis);
