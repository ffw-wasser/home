const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),read=name=>fs.readFileSync(path.join(root,name),'utf8');
test('Release, geladene Dateien und Offline-Cache gehören zum selben Build',()=>{
 const release=JSON.parse(read('app-release.json'));
 const index=read('index.html');
 assert.ok(index.includes('name="app-version" content="'+release.version+'"'));
 assert.ok(index.includes('name="ffw-build" content="'+release.build+'"'));
 const context=vm.createContext({importScripts(){},self:{addEventListener(){}}});
 vm.runInContext(read('service-worker.js'),context);
 assert.equal(vm.runInContext('CACHE_NAME',context),'ffw-wasser-'+release.build);
 const core=Array.from(vm.runInContext('CORE',context));
 for(const name of ['index.html','deckel.html','install.html']){
  for(const match of read(name).matchAll(/(?:src|href)="([^"\s]+\?v=([^"\s]+))"/g)){
   assert.equal(match[2],release.build,match[1]);
   assert.ok(core.includes('./'+match[1]),'Datei fehlt im Offline-Cache: '+match[1]);
   assert.ok(fs.existsSync(path.join(root,match[1].split('?')[0])),match[1]);
  }
 }
 const deckel=read('deckel.html');
 for(const [key,file] of [['pdf','js/vendor/pdf-lib.min.js'],['qr','js/vendor/jsqr.js']]){
  assert.ok(deckel.includes('data-'+key+'="'+file+'?v='+release.build+'"'),file+' must use the current build on demand');
  assert.ok(!deckel.includes('src="'+file),file+' must not execute during portal startup');
  assert.ok(core.includes('./'+file+'?v='+release.build),file+' remains available in the shared offline cache');
 }
 assert.ok(core.includes('./js/features/drinks/deckel-manifest.js?v='+release.build),'Android-sicherer Manifest-Lader muss im Cache stehen');
 for(const entry of core.filter(x=>x.includes('?v=')))assert.ok(entry.endsWith('?v='+release.build),entry);
});

test('Dynamisch geladenes Handy-Manifest verwendet denselben Release wie HTML und Offline-Cache',()=>{
 const release=JSON.parse(read('app-release.json')),source=read('js/features/drinks/deckel-manifest.js');
 const links=[];vm.runInNewContext(source,{navigator:{userAgent:'iPhone'},document:{createElement:()=>({}),head:{appendChild:n=>links.push(n)}}});
 assert.equal(links.length,1);assert.equal(links[0].href,'deckel.webmanifest?v='+release.build);
 links.length=0;vm.runInNewContext(source,{navigator:{userAgent:'Android'},document:{createElement:()=>({}),head:{appendChild:n=>links.push(n)}}});
 assert.equal(links.length,1);assert.equal(links[0].href,'deckel-android.webmanifest?v='+release.build);
});

test('Persönliche Terminseite lädt die Korrektur mit der aktuellen Buildkennung',()=>{
 const release=JSON.parse(read('app-release.json')),html=read('termin.html');
 for(const file of ['js/features/portal/portal-whatsapp.js','css/features/portal-whatsapp.css'])assert.ok(html.includes(file+'?v='+release.build),file);
});

test('Public installation uses versioned entry assets so cached old scripts cannot hide store buttons',()=>{
 const release=JSON.parse(read('app-release.json')),html=read('install.html');
 for(const file of ['js/install.js','css/install.css'])assert.ok(html.includes(file+'?v='+release.build),file);
});
