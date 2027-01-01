const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function setup(count=3){
 const messages=[],names=Array.from({length:count},(_,i)=>'Test '+i);
 const c=vm.createContext({safeStorage:{getItem:()=>''},window:{},document:{addEventListener(){}},console,entries:[],members:[],showToast:m=>messages.push(m),escapeHtml:s=>s});
 vm.runInContext(fs.readFileSync('js/features/operations/operations.js','utf8'),c);c.operationNames=()=>names;
 const data=()=>JSON.parse(vm.runInContext('JSON.stringify({assignments:operationAssignments,roles:operationAssignmentRoles})',c));
 return {c,names,data,messages};
}
test('Einsatz erfasst tatsächliche Fahrzeuge auch ohne Rollen und Mindestbesetzung',()=>{
 const {c,names,data}=setup();assert.equal(c.validateOperationAssignments().length,3);
 assert.equal(c.setOperationAssignment(names[0],'EM 5/42 LF10'),true);
 assert.equal(c.setOperationAssignment(names[1],'EM 5/47 TSF'),true);
 assert.equal(c.setOperationAssignment(names[2],'Reserve Einsatzstelle'),true);
 assert.deepEqual(c.validateOperationAssignments().length,0);assert.deepEqual(data().roles,{});
 assert.match(c.operationAssignmentControls(names[0]),/data-assignment-field="group"/);
 assert.doesNotMatch(c.operationAssignmentControls(names[0]),/Funktion|disabled/);
});
test('Fahrzeugwechsel bleibt möglich, volle Fahrzeuge ändern die vorige Zuordnung nicht',()=>{
 const {c,names,data}=setup(10);
 for(const name of names.slice(0,9))assert.equal(c.setOperationAssignment(name,'EM 5/42 LF10'),true);
 assert.equal(c.setOperationAssignment(names[9],'EM 5/47 TSF'),true);
 assert.equal(c.setOperationAssignment(names[9],'EM 5/42 LF10'),false);
 assert.equal(data().assignments[names[9]],'EM 5/47 TSF');
 assert.equal(c.setOperationAssignment(names[0],'Reserve Gerätehaus'),true);
 assert.equal(c.setOperationAssignment(names[9],'EM 5/42 LF10'),true);
 assert.equal(c.validateOperationAssignments().length,0);
});
test('Alte Funktionen bleiben bei gleicher Zuordnung erhalten; keine Übertragung auf anderes Fahrzeug',()=>{
 const {c,names,data}=setup(1);
 vm.runInContext('operationAssignments={"Test 0":"EM 5/42 LF10"};operationAssignmentRoles={"Test 0":"Maschinist"}',c);
 assert.equal(c.setOperationAssignment(names[0],'EM 5/42 LF10'),true);
 assert.equal(data().roles[names[0]],'Maschinist');
 assert.equal(c.validateOperationAssignments().length,0);
 assert.equal(c.setOperationAssignment(names[0],'EM 5/47 TSF'),true);
 assert.deepEqual(data().roles,{});
});
test('Unbekannte Gruppe und unbekannte Person werden nicht übernommen',()=>{
 const {c,names,data}=setup(1);assert.equal(c.setOperationAssignment(names[0],'unbekannt'),false);
 assert.equal(c.setOperationAssignment('andere Person','EM 5/42 LF10'),false);assert.deepEqual(data().assignments,{});
 assert.equal(c.validateOperationAssignments().length,1);
});
test('CSV enthält Namen, Fahrzeug und sämtliche nachfolgenden Felder ohne Funktionsspalte',()=>{
 const {c}=setup(2);c.csvCell=v=>String(v??'');const csv=c.operationCsv({date:'2027-01-01',members:['Test 0','Test 1'],assignments:{'Test 0':'EM 5/42 LF10','Test 1':'EM 5/47 TSF'},assignmentRoles:{'Test 0':'Maschinist'},situation:'Testlage'});
 const [header,...rows]=csv.trim().split('\r\n').map(line=>line.split(';'));
 assert.ok(!header.includes('Funktion'));assert.equal(rows.length,2);
 for(const row of rows){assert.equal(row.length,header.length);assert.equal(row[header.indexOf('Lage beim Eintreffen')],'Testlage');}
 assert.equal(rows[0][header.indexOf('Name')],'Test 0');assert.equal(rows[0][header.indexOf('Fahrzeug / Reserve')],'EM 5/42 LF10');
 assert.doesNotMatch(csv,/Maschinist/);
});
