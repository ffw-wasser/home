const test=require('node:test'),assert=require('node:assert/strict');
const {fixture,calendar,event,berlinYear}=require('./helpers/portal-fixture.cjs');

async function setup(type,memberCount=5,options={}){
 const f=await fixture({...options,memberCount});
 const members=f.people.map((person,i)=>({
  id:person.memberId,name:'Testperson '+(i+1),leader:i===0||i===2,
  fitnessTrainer:i===memberCount-1,replyRoles:i===0||i===3?['Maschinist']:[],
  staffingProfile:{
   roles:i===1?['ATF']:i===4?['STF']:i===5?['STM']:i===6?['Melder']:[],
   vehicles:i===0||i===3?['LF']:[],year:berlinYear(f.start),actuals:{},targets:{}
  },agt:i===1
 }));
 assert.equal((await f.call('roster',{members,replyFunctionsVersion:1},null,true)).status,200);
 f.sql.prepare('DELETE FROM portal_rules').run();
 f.raw(calendar([event(f.start,type,'DESCRIPTION:Terminart: '+type)]));
 f.clock.now+=310000;
 const get=async()=> (await f.call('list',{force:true},null,true)).value;
 const classify=async options=>{
  const cal=await get();
  return f.call('classify',{
   eventId:cal.events[0].id,kind:'probe',approved:true,recipientMode:'automatic',
   expectedVersion:cal.rulesVersion,expectedGroupsVersion:cal.groupsVersion,...options
  },null,true);
 };
 const eventId=(await get()).events[0].id;
 const list=async person=>(await f.call('list',{},person)).value.events[0];
 const answer=(person,status='yes',expectedVersion=0)=>f.call('reply',{eventId,status,expectedVersion,requestId:crypto.randomUUID()},person);
 return {...f,members,eventId,get,classify,list,answer};
}

test('Einzeltermin schließt Gäste aus und zählt eine Zusage je besetzter Funktion',async()=>{
 const f=await setup('Veranstaltung'),[leader,agt,organizer,machinist,guest]=f.people;
 const options={recipientMode:'individual',recipientIds:[leader.memberId,agt.memberId,machinist.memberId],staffingRequirements:{minimum:3,roles:{GF:1,Maschinist:1,AGT:1}},organizerId:organizer.memberId};
 assert.equal((await f.classify({...options,recipientIds:[guest.memberId]})).status,400);
 assert.equal((await f.classify({...options,organizerId:agt.memberId})).status,400);
 assert.equal((await f.classify({...options,staffingRequirements:{minimum:3,roles:{unknown:1}}})).status,400);
 assert.equal((await f.classify(options)).status,200);
 assert.equal((await f.get()).events[0].groupIds.length,0);
 assert.equal(await f.list(guest),undefined);
 const organiserEvent=await f.list(organizer);
 assert.equal(organiserEvent.organizes,true);
 assert.equal(organiserEvent.canManage,true);
 assert.equal(organiserEvent.canReply,false);
 const overview=await f.call('overview',{eventId:f.eventId},organizer);
 assert.deepEqual(overview.value.members.map(m=>m.name),['Testperson 1','Testperson 2','Testperson 4']);
 assert.equal((await f.call('overview',{eventId:f.eventId},agt)).status,403);
 assert.equal((await f.answer(guest)).status,404);
 const first=(await f.answer(leader)).value.participation;
 assert.deepEqual(first.minimum.missing,[{role:'Maschinist',count:1},{role:'AGT',count:1}]);
 await f.answer(agt);
 const ready=(await f.answer(machinist)).value.participation;
 assert.equal(ready.state,'ready');
 const regularEvent=await f.list(agt);
 assert.equal(regularEvent.organizerId,undefined);
 assert.equal(regularEvent.recipientIds,undefined);
 assert.equal(regularEvent.staffingRequirements,undefined);
 assert.deepEqual(first.ownRole,{role:'GF'});
 assert.deepEqual(ready.ownRole,{role:'Maschinist'});
 const {ownRole,...publicSummary}=regularEvent.participation;
 assert.deepEqual(ownRole,{role:'AGT'});
 const {ownRole:driverRole,...driverSummary}=ready;
 assert.deepEqual(publicSummary,driverSummary);
 assert.doesNotMatch(JSON.stringify(regularEvent.participation),/Testperson|member-|proposal/);
 assert.equal(regularEvent.staffingProposal,undefined);
 const changedAnswer=(await f.answer(machinist,'maybe',1)).value.participation;
 assert.equal(changedAnswer.state,'pending');
 assert.equal(changedAnswer.ownRole,undefined);
 assert.equal((await f.list(machinist)).participation.ownRole,undefined);
 assert.equal((await f.classify({...options,organizerId:leader.memberId})).status,200);
 const changed=await f.list(agt);
 assert.equal(changed.participation.confirmed,1);
 assert.equal(changed.participation.minimum.missing.some(m=>m.role==='GF'),true);
 f.clock.now=f.start;
 assert.equal((await f.list(agt)).participation.state,'pending','keine automatische Absage');
});

test('Allgemeine Probe prüft Staffel und Gruppe, Organisator bleibt bei der Besetzung außen vor',async()=>{
 const f=await setup('Allgemeine Probe',9);
 const [organizer,firstTF,leader,machinist,secondTF,thirdTF,melder,other,guest]=f.people;
 assert.equal((await f.classify({organizerId:organizer.memberId})).status,200);
 assert.equal((await f.get()).events[0].tacticalStaffing,true);
 const organizerReply=(await f.answer(organizer)).value.participation;
 assert.equal(organizerReply.confirmed,0);
 assert.equal(organizerReply.ownRole,undefined);
 for(const person of [firstTF,leader,machinist,secondTF,thirdTF])assert.equal((await f.answer(person)).status,200);
 const staff=(await f.answer(melder)).value.participation;
 assert.equal(staff.minimum.ready,true);
 assert.equal(staff.goal.ready,false);
 assert.equal(staff.goal.shortfall,3);
 assert.match(f.c.CalendarPresentation.participationText(staff),/Staffel möglich.*3 Zusagen/);
 const planned=(await f.call('overview',{eventId:f.eventId},organizer)).value.staffingProposal;
 assert.equal(planned.unit,'Staffel');
 assert.equal(planned.assignments.some(position=>position.name==='Testperson 1'),false);
 assert.deepEqual(planned.assignments.find(position=>position.role==='Maschinist'),{role:'Maschinist',name:'Testperson 4',vehicle:'LF10'});
 assert.equal((await f.answer(guest)).status,404);
 assert.equal((await f.answer(other)).status,200);
 f.members.at(-1).fitnessTrainer=false;
 assert.equal((await f.call('roster',{members:f.members,replyFunctionsVersion:1},null,true)).status,200);
 await f.answer(guest);
 const eight=(await f.list(leader)).participation;
 assert.equal(eight.confirmed,8);
 assert.equal(eight.goal.shortfall,1);
 assert.equal((await f.classify({organizerId:null})).status,200);
 assert.equal((await f.list(leader)).participation.goal.ready,true);
 const shortage=(await f.answer(melder,'excused',1)).value.participation;
 assert.equal(shortage.minimum.ready,true);
 assert.deepEqual(shortage.goal.missing,[{role:'Melder',count:1}]);
 assert.match(f.c.CalendarPresentation.participationText(shortage),/Melder/);
});

test('Mehrfachqualifikation und Jahresziel folgen der Auswahl aus der Probe-Erfassung',async()=>{
 const f=await setup('Veranstaltung',5,{now:Date.parse('2026-12-30T23:40:00Z')}),[leader,agt,otherLeader,machinist]=f.people;
 const currentYear=berlinYear(f.start);assert.equal(currentYear,2027);
 f.members[0].staffingProfile={roles:['GF'],vehicles:['LF'],year:currentYear,actuals:{GF:4},targets:{GF:6}};
 f.members[2].staffingProfile={roles:['GF'],vehicles:[],year:currentYear,actuals:{GF:1},targets:{GF:6}};
 assert.equal((await f.call('roster',{members:f.members,replyFunctionsVersion:1},null,true)).status,200);
 const options={recipientMode:'individual',recipientIds:[leader,agt,otherLeader,machinist].map(person=>person.memberId),staffingRequirements:{minimum:2,roles:{GF:1,Maschinist:1}}};
 assert.equal((await f.classify(options)).status,200);
 for(const person of [leader,otherLeader,machinist])assert.equal((await f.answer(person)).status,200);
 const staffing=async()=> (await f.call('overview',{eventId:f.eventId},leader)).value.staffingProposal.assignments;
 assert.equal((await staffing()).find(position=>position.role==='GF').name,'Testperson 3');
 assert.equal((await f.answer(otherLeader,'excused',1)).status,200);
 assert.equal((await staffing()).find(position=>position.role==='GF').name,'Testperson 1');
 assert.equal((await staffing()).find(position=>position.role==='Maschinist').name,'Testperson 4');
});


test('TSF bleibt bei fehlendem LF10-Maschinisten frei',async()=>{
 const f=await setup('Allgemeine Probe',9),[driver, ,leader]=f.people;
 f.members[0].leader=false;
 f.members[0].staffingProfile.vehicles=['TSF'];
 f.members[3].replyRoles=[];
 f.members[3].staffingProfile.vehicles=[];
 f.members.at(-1).fitnessTrainer=false;
 assert.equal((await f.call('roster',{members:f.members,replyFunctionsVersion:1},null,true)).status,200);
 for(const person of f.people)assert.equal((await f.answer(person)).status,200);
 const event=await f.list(driver);
 assert.equal(event.participation.minimum.ready,false);
 assert.deepEqual(event.participation.goal.missing,[{role:'Maschinist',count:1}]);
 assert.notEqual(event.participation.ownRole?.vehicle,'TSF');
 const allPersonal=await Promise.all(f.people.map(f.list));
 assert.equal(allPersonal.filter(item=>item.participation.ownRole?.role==='Reserve').length,4);
 const plan=(await f.call('overview',{eventId:f.eventId},leader)).value.staffingProposal;
 assert.equal(plan.unit,'Staffel');
 assert.equal(plan.assignments.length,5);
 assert.ok(plan.assignments.every(item=>item.vehicle==='LF10'&&!item.memberId));
 const personal=f.c.CalendarPresentation;
 for(const role of ['ATF','ATM','WTF','WTM']){
  const assigned=allPersonal.find(item=>item.participation.ownRole?.role===role);
  assert.match(personal.ownRoleText(assigned),/^Für dich vorgesehen · .+ am LF10/);
  const seat=plan.assignments.find(item=>item.role===role);
  assert.equal(seat.withoutBreathing,!seat.additionalRoles?.includes('AGT'));
  assert.equal(personal.ownRoleText(assigned).endsWith('ohne Atemschutz'),seat.withoutBreathing);
  assert.doesNotMatch(personal.crewAssignmentLabel({role,vehicle:'LF10',requirement:'AGT'}),/ohne Atemschutz/);
 }
 assert.equal((await f.list(leader)).participation.ownRole.role,'GF');
 f.members[3].staffingProfile.vehicles=['LF'];
 assert.equal((await f.call('roster',{members:f.members,replyFunctionsVersion:1},null,true)).status,200);
 const reassigned=(await f.list(driver)).participation.ownRole;
 assert.equal(reassigned.vehicle,'LF10');
 assert.ok(['ATF','ATM','WTF','WTM'].includes(reassigned.role));
 assert.deepEqual((await f.list(leader)).participation.ownRole,{role:'GF',vehicle:'LF10'});
});

test('LF10 und TSF können gleichzeitig verschiedene Personen einteilen',async()=>{
 const f=await setup('Allgemeine Probe',15),[lfDriver, ,leader,tsfDriver]=f.people;
 f.members[0].leader=false;
 f.members[3].staffingProfile.vehicles=['TSF'];
 Object.assign(f.members[0],{name:'Becker Nina',firstName:'Nina'});
 Object.assign(f.members[3],{name:'Bender Nina',firstName:'Nina'});
 Object.assign(f.members[6],{name:'Öztürk Anna-Maria',firstName:'Anna-Maria'});
 f.members[2].staffingProfile.vehicles=['LF'];
 f.members[2].agt=true;
 f.members[7].leader=true;
 f.members.at(-1).fitnessTrainer=false;
 assert.equal((await f.call('roster',{members:f.members,replyFunctionsVersion:1},null,true)).status,200);
 for(const person of f.people)assert.equal((await f.answer(person)).status,200);
 const {staffingProposal}= (await f.call('overview',{eventId:f.eventId},leader)).value;
 assert.equal(staffingProposal.unit,'Gruppe + Staffel');
 assert.equal(staffingProposal.assignments.filter(item=>item.vehicle==='LF10').length,9);
 assert.equal(staffingProposal.assignments.filter(item=>item.vehicle==='TSF').length,6);
 assert.equal(new Set(staffingProposal.assignments.map(item=>item.name)).size,15);
 assert.equal(staffingProposal.assignments.find(item=>item.vehicle==='LF10'&&item.role==='Maschinist').shortName,'Nina Bec.');
 assert.equal(staffingProposal.assignments.find(item=>item.vehicle==='TSF'&&item.role==='Maschinist').shortName,'Nina Ben.');
 assert.equal(staffingProposal.assignments.find(item=>item.name==='Öztürk Anna-Maria').shortName,'Anna-Maria Ö.');
 assert.equal(staffingProposal.assignments.find(item=>item.name==='Testperson 2').shortName,undefined);
 const dual = staffingProposal.assignments.find(item=>item.name===f.members[2].name);
 assert.equal(dual.role,'GF');
 assert.deepEqual(dual.additionalRoles,['Maschinist','AGT']);
 assert.deepEqual((await f.list(lfDriver)).participation.ownRole,{role:'Maschinist',vehicle:'LF10'});
 assert.deepEqual((await f.list(tsfDriver)).participation.ownRole,{role:'Maschinist',vehicle:'TSF'});
});

test('14 Zusagen füllen zuerst das LF10 und nutzen einen GF als TSF-Maschinisten',async()=>{
 const f=await setup('Allgemeine Probe',14),[lfDriver,,leader,tsfDriver]=f.people;
 f.members[0].leader=false;
 Object.assign(f.members[3],{leader:true,name:'A Testperson 4'});
 f.members[3].staffingProfile.vehicles=['TSF'];
 f.members[7].leader=true;
 f.members.at(-1).fitnessTrainer=false;
 assert.equal((await f.call('roster',{members:f.members,replyFunctionsVersion:1},null,true)).status,200);
 for(const person of f.people)assert.equal((await f.answer(person)).status,200);
 const {staffingProposal}=(await f.call('overview',{eventId:f.eventId},leader)).value;
 const {assignments}=staffingProposal;
 assert.equal(staffingProposal.unit,'Gruppe');
 assert.equal(assignments.filter(item=>item.vehicle==='LF10').length,9);
 assert.equal(assignments.filter(item=>item.vehicle==='TSF').length,5);
 assert.equal(new Set(assignments.map(item=>item.name)).size,14);
 assert.deepEqual(assignments.find(item=>item.vehicle==='TSF'&&item.role==='Maschinist'),{
  vehicle:'TSF',role:'Maschinist',name:f.members[3].name,additionalRoles:['GF']
 });
 assert.ok(assignments.some(item=>item.vehicle==='TSF'&&item.role==='GF'));
 assert.deepEqual((await f.list(lfDriver)).participation.ownRole,{role:'Maschinist',vehicle:'LF10'});
 assert.deepEqual((await f.list(tsfDriver)).participation.ownRole,{role:'Maschinist',vehicle:'TSF'});
 const last=f.people.at(-1),secondLast=f.people.at(-2);
 assert.equal((await f.answer(last,'excused',1)).status,200);
 const tsfCount=async()=> (await f.call('overview',{eventId:f.eventId},leader)).value.staffingProposal.assignments.filter(item=>item.vehicle==='TSF').length;
 assert.equal(await tsfCount(),4);
 assert.equal((await f.answer(secondLast,'excused',1)).status,200);
 assert.equal(await tsfCount(),0);
 assert.equal((await f.answer(last,'yes',2)).status,200);
 assert.equal((await f.answer(secondLast,'yes',2)).status,200);
 f.members[3].staffingProfile.vehicles=[];
 assert.equal((await f.call('roster',{members:f.members,replyFunctionsVersion:1},null,true)).status,200);
 const {staffingProposal:partial}=(await f.call('overview',{eventId:f.eventId},leader)).value;
 assert.equal(partial.unit,'Gruppe');
 assert.equal(partial.assignments.filter(item=>item.vehicle==='LF10').length,9);
 const tsf=partial.assignments.filter(item=>item.vehicle==='TSF');
 assert.equal(tsf.length,0);
});

test('Angriffs- und Wassertrupp bevorzugen aktive AGT vor den Funktionszielen',async()=>{
 const f=await setup('Allgemeine Probe',9),leader=f.people[2];
 const active=[0,1,4,5];
 for(const [index,member] of f.members.entries())member.agt=active.includes(index);
 f.members[0].staffingProfile.targets.GF=99;
 f.members[6].staffingProfile.targets.ATF=99;
 f.members[7].staffingProfile.targets.WTF=99;
 assert.equal((await f.call('roster',{members:f.members,replyFunctionsVersion:1,agtSource:'member-checkbox'},null,true)).status,200);
 for(const person of f.people.slice(0,-1))assert.equal((await f.answer(person)).status,200);
 const assignments=async()=>{
  const {staffingProposal}=(await f.call('overview',{eventId:f.eventId},leader)).value;
  return staffingProposal.assignments;
 };
 const crewRoles=new Set(['ATF','ATM','WTF','WTM']);
 const crew=plan=>plan.filter(position=>position.vehicle==='LF10'&&crewRoles.has(position.role));
 const first=await assignments();
 assert.equal(first.find(position=>position.role==='GF').name,f.members[2].name);
 assert.equal(first.find(position=>position.role==='Maschinist').name,f.members[3].name);
 assert.deepEqual(crew(first).map(position=>position.name).sort(),active.map(i=>f.members[i].name).sort());
 assert.ok(crew(first).every(position=>position.additionalRoles.includes('AGT')&&!position.withoutBreathing));
 assert.equal((await f.answer(f.people[5],'excused',1)).status,200);
 const later=crew(await assignments());
 assert.equal(later.length,4);
 assert.equal(later.filter(position=>active.slice(0,3).some(i=>f.members[i].name===position.name)).length,3);
 const replacement=later.find(position=>!active.some(i=>f.members[i].name===position.name));
 assert.match(f.c.CalendarPresentation.crewAssignmentLabel(replacement),/ohne Atemschutz$/);
});

test('Berechtigter Sitztausch mit Reserve bleibt terminbezogen, geschützt und ändert keine Anwesenheit',async()=>{
 const f=await setup('Allgemeine Probe',13),leader=f.people[0],member=f.people[8],guest=f.people.at(-1),eventId=f.eventId;
 assert.equal((await f.classify({})).status,200);
 for(const person of f.people.slice(0,-1))assert.equal((await f.answer(person)).status,200);
 const overview=async()=> (await f.call('overview',{eventId},leader)).value.staffingProposal;
 const first=await overview(),reserve=first.swap.rows.filter(row=>!row.vehicle);
 assert.ok(reserve.length);
 assert.equal(JSON.stringify(first).includes(leader.memberId),false,'keine internen Mitgliedskennungen am Handy');
 const holding=reserve.find(x=>Object.entries(x.targets).some(([key,issue])=>key.startsWith('LF10:')&&issue===''));
 const [seat]=Object.entries(holding.targets).find(([key,issue])=>key.startsWith('LF10:')&&issue==='');
 const args={eventId,from:holding.key,to:seat,version:first.swap.version,base:first.swap.base};
 assert.equal((await f.call('staffing-swap',args,member)).status,403);
 assert.ok([403,404].includes((await f.call('staffing-swap',args,guest)).status));
 const invalid=reserve.find(x=>x.targets['LF10:Maschinist']);
 assert.equal((await f.call('staffing-swap',{...args,from:invalid.key,to:'LF10:Maschinist'},leader)).status,409);
 const repliesBefore=f.sql.prepare('SELECT * FROM portal_replies').all();
 const departingSeat=first.assignments.find(x=>x.vehicle+':'+x.role===seat);
 const arriving=f.people[f.members.findIndex(p=>p.name===holding.name)];
 const departing=f.people[f.members.findIndex(p=>p.name===departingSeat.name)];
 assert.deepEqual((await f.list(arriving)).participation.ownRole,{role:'Reserve'});
 const previousRole=(await f.list(departing)).participation.ownRole;
 assert.equal(previousRole.vehicle+':'+previousRole.role,seat);
 const saved=await f.call('staffing-swap',args,leader);
 assert.equal(saved.status,200,JSON.stringify(saved.value));
 assert.equal((await f.call('staffing-swap',args,leader)).status,409,'älterer Stand überschreibt nichts');
 const result=await overview(),target=result.assignments.find(x=>x.vehicle+':'+x.role===seat);
 assert.equal(target.name,holding.name,'Reserve sitzt auf dem gewählten Platz');
 assert.equal(result.swap.rows.find(x=>x.key===holding.key).name,first.assignments.find(x=>x.vehicle+':'+x.role===seat).name);
 const currentRole=(await f.list(arriving)).participation.ownRole;
 assert.deepEqual(currentRole,{role:target.role,vehicle:target.vehicle,...(target.requirement?{requirement:target.requirement}:{}),...(target.withoutBreathing!==undefined?{withoutBreathing:target.withoutBreathing}:{})});
 assert.deepEqual((await f.list(departing)).participation.ownRole,{role:'Reserve'});
 assert.deepEqual(saved.value.ownRole,(await f.list(leader)).participation.ownRole??null);
 assert.deepEqual(Object.keys(saved.value).sort(),['ownRole','staffingProposal']);
 assert.equal(result.ownRole,undefined);
 const list=(await f.list(arriving)).participation;
 for(const key of ['seatInput','proposal','swap','staffingProposal'])assert.equal(list[key],undefined);
 assert.ok(f.people.every(person=>!JSON.stringify(list).includes(person.memberId)));

 assert.deepEqual(f.sql.prepare('SELECT * FROM portal_replies').all(),repliesBefore);
 const station=await f.call('staffing-plan',{eventId},null,true);
 assert.equal(station.status,200,JSON.stringify(station.value));
 assert.equal(station.value.plan.changed[0].memberId,f.members.find(p=>p.name===holding.name).id);
 assert.equal(station.value.plan.reserve[0],station.value.plan.changed[0].previousMemberId);
 assert.equal((await f.call('staffing-plan',{eventId},member)).status,404);
 assert.equal((await f.list(member)).participation.staffingProposal,undefined);
 assert.equal((await f.answer(arriving,'excused',1)).status,200);
 assert.equal((await f.list(arriving)).participation.ownRole,undefined);
 assert.deepEqual((await f.list(departing)).participation.ownRole,previousRole,'invalidierte Sitzpläne überschreiben die persönliche Rolle nicht');
 const stale=(await f.call('staffing-plan',{eventId},null,true)).value.plan;
 assert.equal(stale.invalidated,true);assert.equal(stale.changed.length,0);
});


test('Zwei besetzte Plätze tauschen persönliche Vorschläge beim Speichern, Laden und erneuten Lesen einer Zusage',async()=>{
 const f=await setup('Allgemeine Probe',13),leader=f.people[0],eventId=f.eventId;
 assert.equal((await f.classify({})).status,200);
 for(const index of [0,2,3]){
  const member=f.members[index];
  member.leader=true;member.replyRoles=['Maschinist'];member.staffingProfile.vehicles=['LF'];
 }
 assert.equal((await f.call('roster',{members:f.members,replyFunctionsVersion:1},null,true)).status,200);
 const jobs=new Map();
 for(const person of f.people.slice(0,-1)){
  const job={eventId,status:'yes',expectedVersion:0,requestId:crypto.randomUUID()};
  jobs.set(person,job);
  assert.equal((await f.call('reply',job,person)).status,200);
 }
 const overview=(await f.call('overview',{eventId},leader)).value.staffingProposal;
 const personAt=key=>f.people[f.members.findIndex(p=>p.name===overview.assignments.find(x=>x.vehicle+':'+x.role===key)?.name)];
 // Start with the leader so the response to the person making the swap is verified too.
 const old=(await f.list(leader)).participation.ownRole,from=old.vehicle+':'+old.role;
 const row=overview.swap.rows.find(r=>r.key===from);
 const to=Object.keys(row.targets).find(key=>!key.startsWith('R:')&&row.targets[key]===''&&personAt(key));
 assert.ok(to,'fixture includes a qualified seat-to-seat exchange');
 const partner=personAt(to);
 const saved=await f.call('staffing-swap',{eventId,from,to,version:overview.swap.version,base:overview.swap.base},leader);
 assert.equal(saved.status,200,JSON.stringify(saved.value));
 assert.equal(saved.value.ownRole.vehicle+':'+saved.value.ownRole.role,to);
 assert.deepEqual((await f.list(leader)).participation.ownRole,saved.value.ownRole);
 const after=(await f.list(partner)).participation.ownRole;
 assert.equal(after.vehicle+':'+after.role,from);
 const replay=await f.call('reply',jobs.get(partner),partner);
 assert.equal(replay.status,200);
 assert.deepEqual(replay.value.participation.ownRole,after);
});
