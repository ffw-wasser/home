/* Lazy, same-origin vendor scripts. Paths and release versions come from deckel.html. */
(function(g){
 'use strict';
 const sources=document.currentScript.dataset;
 const pending=new Map();
 function load(key,ready){
  if(ready())return Promise.resolve();
  if(pending.has(key))return pending.get(key);
  const script=document.createElement('script');
  script.src=sources[key];
  const loading=new Promise((resolve,reject)=>{
   function finish(ok){
    clearTimeout(timer);
    script.onload=script.onerror=null;
    script.remove();
    if(ok&&ready())resolve();
    else reject(Error('Portal-Modul konnte nicht geladen werden: '+key));
   }
   const timer=setTimeout(()=>finish(false),12000);
   script.onload=()=>finish(true);script.onerror=()=>finish(false);
   document.head.append(script);
  }).finally(()=>pending.delete(key));
  pending.set(key,loading);
  return loading;
 }
 g.H2OHeavyAssets={
  qr:()=>load('qr',()=>typeof g.jsQR==='function'),
  pdf:()=>load('pdf',()=>Boolean(g.PDFLib?.PDFDocument))
 };
})(globalThis);
