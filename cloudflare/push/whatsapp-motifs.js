/* Approved link pictures only. No public catalog or calendar lookup. */
(function(g){
 'use strict';
 const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
 const presets=new Set(['standard','digitalfunk','atemschutz','fahrzeugkunde','brezelwuerfeln','theaternachmittag','indoorcycling','scheibenschlagen']);
 const schema=[
  'CREATE TABLE IF NOT EXISTS portal_whatsapp_motifs (id TEXT PRIMARY KEY, source TEXT NOT NULL, payload TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS portal_whatsapp_previews (id TEXT PRIMARY KEY, source TEXT NOT NULL, event TEXT NOT NULL, start INTEGER NOT NULL, expires_at INTEGER NOT NULL, motif TEXT NOT NULL, image TEXT NOT NULL, UNIQUE(source,event))'
 ];
 const fail=(message,status)=>{throw Object.assign(Error(message),{status});};
 function bytes(image){
  if(typeof image!=='string'||image.length>225000||image.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(image))fail('Bitte ein kleineres Bild verwenden.',400);
  const a=Uint8Array.from(atob(image),c=>c.charCodeAt(0));
  if(a.length<128||a[0]!==255||a[1]!==216||a[2]!==255||a.at(-2)!==255||a.at(-1)!==217)fail('Ungültiges JPEG-Bild.',400);
  return a;
 }
 async function catalog(env,source,id){
  const row=await env.DB.prepare('SELECT payload FROM portal_whatsapp_motifs WHERE source=? AND id=?').bind(source,id).first();
  if(!row)fail('Dieses Motiv ist nicht mehr im Katalog.',404);
  return g.CentralLedger.open(env,row.payload,'whatsapp-motif:'+id);
 }
 async function manage(env,source,data,action){
  if(action==='catalog'){
   const {results}=await env.DB.prepare('SELECT id,payload FROM portal_whatsapp_motifs WHERE source=? ORDER BY rowid DESC LIMIT 20').bind(source).all();
   return {motifs:await Promise.all(results.map(async row=>({id:row.id,label:(await g.CentralLedger.open(env,row.payload,'whatsapp-motif:'+row.id)).label})))};
  }
  if(action==='motif')return catalog(env,source,data.id);
  if(action==='delete'){
   if(!ID.test(data.id||''))fail('Ungültiges Motiv.',400);
   await env.DB.prepare('DELETE FROM portal_whatsapp_motifs WHERE source=? AND id=?').bind(source,data.id).run();
   return {ok:true};
  }
  if(action!=='add')fail('Nicht gefunden.',404);
  const label=typeof data.label==='string'?data.label.trim().replace(/\s+/g,' '):'';
  if(!label||label.length>50)fail('Bitte einen Motivnamen mit bis zu 50 Zeichen eingeben.',400);
  bytes(data.image);const id=crypto.randomUUID(),payload=await g.CentralLedger.seal(env,{label,image:data.image},'whatsapp-motif:'+id);
  const q=await env.DB.prepare('INSERT INTO portal_whatsapp_motifs(id,source,payload) SELECT ?,?,? WHERE (SELECT COUNT(*) FROM portal_whatsapp_motifs WHERE source=?)<20').bind(id,source,payload,source).run();
  if(!q.meta.changes)fail('Der Katalog ist voll. Bitte zuerst ein Motiv entfernen (maximal 20 eigene Motive).',409);
  return {id,label};
 }
 async function clear(env,source,event){
  await env.DB.prepare('DELETE FROM portal_whatsapp_previews WHERE source=? AND event=?').bind(source,event.id).run();
  return {ok:true};
 }
 async function prepare(env,source,event,data){
  if(data.start!==event.start)fail('Der Termin wurde verschoben. Bitte lade ihn neu.',409);
  if(!presets.has(data.motif)){
   if(!ID.test(data.motif||''))fail('Ungültiges Motiv.',400);
   await catalog(env,source,data.motif);
  }
  bytes(data.image);
  const id=crypto.randomUUID(),expires=Math.min(event.end+7*86400000,Date.now()+45*86400000);
  await env.DB.prepare('INSERT INTO portal_whatsapp_previews(id,source,event,start,expires_at,motif,image) VALUES(?,?,?,?,?,?,?) ON CONFLICT(source,event) DO UPDATE SET id=excluded.id,start=excluded.start,expires_at=excluded.expires_at,motif=excluded.motif,image=excluded.image').bind(id,source,event.id,event.start,expires,data.motif,data.image).run();
  return {id,motif:data.motif};
 }
 async function cards(env,source){
  const {results}=await env.DB.prepare('SELECT id,event,start,motif FROM portal_whatsapp_previews WHERE source=? AND expires_at>?').bind(source,Date.now()).all();
  return new Map(results.map(row=>[row.event,row]));
 }
 const purge=env=>env.DB.prepare('DELETE FROM portal_whatsapp_previews WHERE expires_at<=?').bind(Date.now()).run();
 async function serve(env,request,event,id,isImage){
  const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive','Referrer-Policy':'no-referrer'};
  await g.PortalService.ready(env);
  const state=await g.CentralLedger.meta(env);g.CentralLedger.active(state);
  const row=await env.DB.prepare('SELECT image FROM portal_whatsapp_previews WHERE id=? AND event=? AND source=? AND expires_at>?').bind(id,event,state.source,Date.now()).first();
  if(isImage&&!row)return new Response(null,{status:404,headers});
  const head=request.method==='HEAD';
  if(isImage)return new Response(head?null:bytes(row.image),{headers:{...headers,'Content-Type':'image/jpeg','Access-Control-Allow-Origin':'https://ffw-wasser.github.io','Cross-Origin-Resource-Policy':'cross-origin'}});
  const base='https://feuerwehr-wasser-deckel-push.522dn4fc5f.workers.dev/terminvorschau/'+event+'/'+id;
  const target='https://ffw-wasser.github.io/home/termin.html?event='+event;
  const nonce=crypto.randomUUID();
  const html='<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Terminrückmeldung · H₂O</title><meta property="og:type" content="website"><meta property="og:url" content="'+base+'"><meta property="og:title" content="Terminrückmeldung · Feuerwehr Wasser"><meta property="og:description" content="Termin öffnen und in H₂O Rückmeldung geben.">'+(row?'<meta property="og:image" content="'+base+'.jpg">':'')+'<meta property="og:image:type" content="image/jpeg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="H₂O Terminmotiv"></head><body><main><h1>Terminrückmeldung · H₂O</h1><p><a id="open" href="'+target+'">Termin in H₂O öffnen</a></p></main><script nonce="'+nonce+'">location.replace(document.getElementById("open").href);</script></body></html>';
  return new Response(head?null:html,{headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; base-uri 'none'; frame-ancestors 'none'"}});
 }
 g.PortalWhatsAppMotifs={schema,manage,prepare,clear,cards,purge,serve};
})(globalThis);
