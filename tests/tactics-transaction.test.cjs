const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../js/features/tactics/tactics.js'),'utf8');
const begin=source.indexOf('function manualMoveTacticsMember('),end=source.indexOf('function initializeTacticsDragDrop(',begin);
function fixture(){
 const a={id:'a'},b={id:'b'},sourceSlot={vehicle:'LF10',role:'Melder',member:a},slot={vehicle:'LF10',role:'GF',member:b};
 const c=vm.createContext({findTacticsMember:id=>[a,b].find(p=>p.id===id),currentTacticsSlots:[sourceSlot,slot],breathingProtectionPlanned:true,BREATHING_ROLES:new Set(),memberMayFillSlot:()=>false,showToast(){},deniedTacticsSlotMessage:()=> 'Nicht geeignet',refreshTacticsManualView(){},updateTacticsRecommendationAfterManualChange(){}});vm.runInContext(source.slice(begin,end),c);return {c,a,b,slot,sourceSlot};
}
test('Abgelehnter Wechsel lässt beide Fahrzeugplätze unverändert',()=>{const f=fixture();f.c.manualMoveTacticsMember('a','LF10','GF');assert.equal(f.sourceSlot.member,f.a);assert.equal(f.slot.member,f.b);});
test('Tausch prüft die Berechtigung der verdrängten Person',()=>{const f=fixture();f.c.memberMayFillSlot=m=>m.id==='a';f.c.manualMoveTacticsMember('a','LF10','GF');assert.equal(f.sourceSlot.member,f.a);assert.equal(f.slot.member,f.b);});
test('Erlaubter Tausch übernimmt beide Fahrzeugzuordnungen',()=>{const f=fixture();f.c.memberMayFillSlot=()=>true;f.c.manualMoveTacticsMember('a','LF10','GF');assert.equal(f.slot.member,f.a);assert.equal(f.sourceSlot.member,f.b);});

function planFixture(count,tsfDriver=true){
 const TacticsEngine=require('../js/features/tactics/tactics-engine.js');
 const {GROUP_ROLES,STAFF_ROLES,STANDARD_CREW_ROLES}=TacticsEngine;
 const c=vm.createContext({TacticsEngine,GROUP_ROLES,STAFF_ROLES,
  hasTacticalUnit:slots=>TacticsEngine.vehicleHasMinimumUnit(slots.filter(slot=>slot.member)),
  memberMayFillSlot:(member,vehicle,role)=>role!=='Maschinist'||TacticsEngine.canDriveVehicle(member,vehicle)});
 vm.runInContext(source.slice(source.indexOf('function assignmentPriority('),source.indexOf('function protectCriticalVehicleSlots(')),c);
 const people=Array.from({length:count},(_,i)=>{
  const machinistVehicles=i===0?['LF']:i===1&&tsfDriver?['TSF']:[];
  const extraRole=['STF','STM','Melder'][i-4];
  const roles=[...STANDARD_CREW_ROLES];
  if(i>=1&&i<=3)roles.push('GF');
  if(machinistVehicles.length)roles.push('Maschinist');
  if(extraRole)roles.push(extraRole);
  return {member:{id:String(i),machinistVehicles},name:'Testperson '+i,breathingActive:i>=8,
   options:roles.map(role=>({role,score:0}))};
 });
 return c.planTacticsVehicles(people);
}
test('Gerätehaus füllt das LF10 zuerst und nutzt einen GF als TSF-Maschinisten',()=>{
 const {slots}=planFixture(14);
 assert.equal(slots.filter(s=>s.vehicle==='LF10'&&s.member).length,9);
 assert.equal(slots.filter(s=>s.vehicle==='TSF'&&s.member).length,5);
 assert.equal(new Set(slots.filter(s=>s.member).map(s=>s.member.id)).size,14);
 assert.equal(slots.find(s=>s.vehicle==='TSF'&&s.role==='Maschinist').member.id,'1');
});
test('Gerätehaus priorisiert Gruppe plus Staffel und wartet ohne taktische Einheit mit dem TSF',()=>{
 const full=planFixture(15).slots;
 assert.equal(full.filter(s=>s.vehicle==='LF10'&&s.member).length,9);
 assert.equal(full.filter(s=>s.vehicle==='TSF'&&s.member).length,6);
 const partial=planFixture(14,false).slots;
 assert.equal(partial.filter(s=>s.vehicle==='LF10'&&s.member).length,9);
 assert.equal(partial.filter(s=>s.vehicle==='TSF'&&s.member).length,0);
 assert.equal(planFixture(12).slots.filter(s=>s.vehicle==='TSF'&&s.member).length,0);
 assert.equal(planFixture(13).slots.filter(s=>s.vehicle==='TSF'&&s.member).length,4);
});

test('Portaltausch setzt eine anwesende Reserve in den Bericht, aber keine Abwesenden',()=>{
 const people=['gf','fahrer','atf','atm','reserve'].map(id=>({id}));
 const c=vm.createContext({tacticsPresentMembers:()=>people,
  currentTacticsSlots:people.slice(0,4).map((member,i)=>({member,vehicle:'LF10',role:['GF','Maschinist','ATF','ATM'][i]})),
  memberMayFillSlot:(member,vehicle,role)=>role!=='Maschinist'||member.id==='fahrer',tacticsYearRoleCounts:()=>new Map(),getRoleTargets:()=>({}),
  buildPersonRecommendations:p=>p,fillOpenSlotsWithoutReordering(){},
  hasTacticalUnit:slots=>slots.filter(x=>x.member).length>=4,
  refreshTacticsManualView(){c.currentTacticsAssignments=new Map(c.currentTacticsSlots.filter(x=>x.member).map(x=>[x.member.id,{vehicle:x.vehicle,role:x.role,roleLabel:x.vehicle+' '+x.role}]));},
  updateTacticsRecommendationAfterManualChange(){},ensureCurrentSessionId:()=>'probe',saveEntries(){},
  entries:people.map(({id})=>({sessionId:'probe',status:'Anwesend',storedName:id}))});
 vm.runInContext(source.slice(source.indexOf('function applyPortalTacticsPlan('),source.indexOf('async function importPortalTacticsPlan(')),c);
 vm.runInContext(source.slice(source.indexOf('function applyCalculatedTacticsFunctions('),source.indexOf('async function finalizeProbeFromTactics(')),c);
 const plan={changed:[{vehicle:'LF10',role:'ATM',memberId:'reserve',previousMemberId:'atm'}],reserve:['atm']};
 const prev=c.currentTacticsSlots;
 assert.equal(c.applyPortalTacticsPlan(plan,people.slice(0,4)).ok,false);
 assert.equal(c.currentTacticsSlots,prev);
 assert.equal(c.applyPortalTacticsPlan({...plan,invalidated:true}).ok,false);
 assert.equal(c.applyPortalTacticsPlan(plan).ok,true);
 c.applyCalculatedTacticsFunctions();
 assert.equal(c.entries.find(x=>x.storedName==='reserve').role,'ATM');
 assert.equal(c.entries.find(x=>x.storedName==='reserve').vehicle,'LF10');
 assert.equal(c.entries.find(x=>x.storedName==='atm').role,'Reserve');
 assert.ok(c.entries.every(x=>x.status==='Anwesend'));
});
