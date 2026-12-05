(function(g){
 'use strict';
 const $=id=>document.getElementById(id);
 function node(tag,text,cls){
  const n=document.createElement(tag);
  if(text!==undefined)n.textContent=text;
  if(cls)n.className=cls;
  return n;
 }
 const root=$('brezelHouseView'),groups=$('brezel-house-groups'),status=$('brezel-house-status'),button=$('brezel-house-refresh');
 if(!root)return;
 let generation=0;
 function clear(){generation++;groups.replaceChildren();status.textContent='';button.disabled=false;}
 function groupCard(entry,index){
  const card=node('article',undefined,'brezel-house-card');
  const title=node('h3',entry.name);
  title.id='brezel-house-group-'+(index+1);
  card.setAttribute('aria-labelledby',title.id);
  const titleBar=node('header',undefined,'brezel-house-card-title');
  titleBar.append(title,node('span',entry.ranking.length+(entry.ranking.length===1?' Person':' Personen')));
  const table=node('table',undefined,'brezel-house-ranking');
  table.setAttribute('aria-labelledby',title.id);
  const header=table.createTHead().insertRow();
  for(const label of ['Platz','Name','Brezeln']){
   const cell=node('th',label);cell.scope='col';header.append(cell);
  }
  const body=table.createTBody();
  for(const item of entry.ranking){
   const row=body.insertRow(),place=node('td');
   place.append(node('span',String(item.place),'brezel-house-place'));
   if(item.place===1)row.className='brezel-house-winner';
   const name=node('th',item.name);name.scope='row';
   row.append(place,name,node('td',String(item.pretzels),'brezel-house-score'));
  }
  card.append(titleBar,table);
  if(entry.bestRounds.length){
   const records=node('footer',undefined,'brezel-house-records');
   for(const record of entry.bestRounds){
    const metric=node('div',undefined,'brezel-house-record');
    metric.append(node('span',record.order==='lowest'?'Niedrigste Einzelrunde':'Höchste Einzelrunde'),
     node('strong',record.points+' Punkte'),node('span',record.names.join(', ')));
    records.append(metric);
   }
   card.append(records);
  }
  return card;
 }
 function render(values){
  groups.replaceChildren(...values.map(groupCard));
  status.textContent=values.length===1?'1 Spielgruppe':values.length?values.length+' Spielgruppen':'Noch keine Rangliste übertragen.';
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
