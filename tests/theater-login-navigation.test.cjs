const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=p=>fs.readFileSync(p,'utf8');
function fixture(){
 const nodes=new Map(),get=id=>{if(!nodes.has(id))nodes.set(id,{id,hidden:true,value:'',classList:{add(){},remove(){},toggle(){}},setAttribute(){},removeAttribute(){},select(){},close(){}});return nodes.get(id);};
 for(const id of ['eventsView','theaterMenuView','theaterView','brezelHouseView','adminLoginView','attendanceView'])get(id);
 get('theaterMenuView').hidden=false;
 const calls=[];
 const c=vm.createContext({pendingSettingsTarget:'',adminUnlocked:false,toastTimer:null,mode:'manage',console,
  byId:get,document:{querySelectorAll:()=>[...nodes.values()].filter(n=>n.id.endsWith('View'))},
  oneDriveAdministrationReady:()=>true,checkAdminSession:()=>c.adminUnlocked,resetAdminTimeout(){},clearTimeout(){},setTimeout(){},hideDocumentReportUi(){},
  adminPin:()=> 'test-password',renderAdmin(){},scrollTo(){}});
 c.window=c;c.g=c;
 vm.runInContext(read('js/core/ui.js'),c);
 const admin=read('js/features/settings/admin.js');
 vm.runInContext(admin.slice(admin.indexOf('function cancelAdminLogin()'),admin.indexOf('function loginArchive()')),c);
 const theater=read('js/features/theater/theater-admin.js');
 vm.runInContext(theater.slice(theater.indexOf(' function route('),theater.indexOf(' function setMode(')),c);
 c.BrezelHouse={clear(){},load:()=>calls.push('brezel')};
 c.TheaterAdmin={beforeView:()=>true,setMode:mode=>{calls.push(mode);c.mode=mode;return true;},load:()=>calls.push('load')};
 return {c,get,calls};
}
for(const mode of ['cash','stats','manage']){
 test('Verbundene Gerätehaus-App öffnet ohne zweite PIN: '+mode,()=>{
  const f=fixture();assert.equal(f.c.openTab(mode),true);
  assert.equal(f.get('adminLoginView').hidden,true);
  assert.equal(f.get('theaterView').hidden,false);assert.deepEqual(f.calls,[mode,'load']);
  assert.equal(f.c.adminUnlocked,false);
 });
 test('Ohne bestätigte Gerätehaus-Verbindung bleibt Theater geschützt: '+mode,()=>{
  const f=fixture();f.c.oneDriveAdministrationReady=()=>false;
  assert.equal(f.c.openTab(mode),false);assert.equal(f.get('theaterMenuView').hidden,false);
  assert.equal(f.get('theaterView').hidden,true);assert.deepEqual(f.calls,[]);
 });
}
test('Brezel-Dashboard nutzt Gerätezugang, allgemeine Verwaltung weiterhin PIN',()=>{
 const f=fixture();f.c.oneDriveAdministrationReady=()=>false;
 assert.equal(f.c.showView('brezelHouseView'),false);assert.deepEqual(f.calls,[]);
 f.c.oneDriveAdministrationReady=()=>true;
 assert.equal(f.c.showView('brezelHouseView'),true);assert.deepEqual(f.calls,['brezel']);
 assert.equal(f.get('adminLoginView').hidden,true);
 assert.equal(f.c.showView('settingsView'),false);
 assert.equal(f.get('adminLoginView').hidden,false);assert.equal(f.c.pendingSettingsTarget,'settingsView');
});
