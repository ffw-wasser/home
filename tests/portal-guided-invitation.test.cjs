const test=require('node:test'),assert=require('node:assert/strict');
const {fixture}=require('./helpers/portal-fixture.cjs');
const password='Synthetisches Testpasswort!';
async function scenario(){
 const f=await fixture({authenticated:false});
 f.env.H2O_PASSWORD_PEPPER='SYNTHETIC-ONLY'.padEnd(64,'x');
 const issue=(person,invitation)=>f.call('identity-ticket',{alias:person.alias,revision:person.revision,...(invitation?{invitation}:{})},null,true);
 const request=async(action,body,token)=>{
  const response=await f.c.worker.fetch(new Request('https://test.example/portal/passkey/'+action,{method:'POST',headers:{Origin:'https://ffw-wasser.github.io','Content-Type':'application/json','CF-Connecting-IP':'192.0.2.11',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)}),f.env);
  return {status:response.status,value:await response.json()};
 };
 const list=f.people.map(p=>({id:p.memberId,name:'Bürklin Max',firstName:'Max',leader:false}));
 assert.equal((await f.call('roster',{members:list},null,true)).status,200);
 return {...f,issue,request};
}
test('Anmeldung per WhatsApp: Vorschau liest nur; Namensgleichheit, Einmaligkeit, Verfall und Erhalt des alten Zugangs',async()=>{
 const f=await scenario(),[first,second,third,fourth]=f.people;
 const legacy=(await f.issue(first)).value.code;
 const firstResult=await f.issue(first,'start');
 assert.equal(firstResult.status,200);
 const {code,expiresAt}=firstResult.value;
 assert.equal(expiresAt-f.clock.now,86400000);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM portal_identity_tickets').get().n,2,'ein neuer Einladungslink löscht keine klassische Freigabe');
 assert.equal((await f.request('enroll/info',{code})).value.firstName,'Max');
 assert.equal((await f.request('enroll/info',{code:legacy})).status,403);
 const name=(await f.request('enroll/info',{code,password:true})).value.username;
 assert.equal(name,'max.buerklin');
 assert.equal((await f.request('password/set',{code,password,username:'eigen.name'})).status,409);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM portal_passwords').get().n,0);
 const fresh=await f.request('password/set',{code,password,username:name});
 assert.equal(fresh.status,200,JSON.stringify(fresh.value));
 assert.equal(fresh.value.method,'password');
 assert.equal((await f.request('session',{},fresh.value.token)).status,200);
 assert.equal((await f.request('enroll/info',{code})).status,403);
 assert.equal((await f.issue(first,'start')).status,409);
 const fallback=(await f.issue(second,'start')).value.code;
 assert.equal((await f.request('enroll/info',{code:fallback,password:true})).value.username,'max.buerklin.2');
 const expired=(await f.issue(third,'start')).value.code;
 const stillActive=(await f.issue(fourth,'start')).value.code;
 f.clock.now+=86400000;
 assert.equal((await f.request('enroll/info',{code:expired})).status,403);
 const expiredPassword=await f.request('password/set',{code:stillActive,password,username:'max.buerklin.2'});
 assert.equal(expiredPassword.status,403);
 assert.equal((await f.request('session',{},fresh.value.token)).status,200);
 const recovery=(await f.issue(first,'restore')).value.code;
 assert.equal((await f.request('enroll/info',{code:recovery,password:true})).value.username,undefined);
 assert.equal((await f.request('password/set',{code:recovery,password:'Fremdes Passwort',username:name})).status,403);
 assert.equal((await f.request('password/login',{username:name,password})).status,200);
 assert.equal((await f.request('session',{},fresh.value.token)).status,200,'alte Sitzung bleibt bestehen');
});
test('klassische Einrichtung, die nach Einladung abgeschlossen wird, hat Vorrang',async()=>{
 const f=await scenario(),[first]=f.people;
 const legacy=(await f.issue(first)).value.code,newCode=(await f.issue(first,'start')).value.code;
 assert.equal((await f.request('password/set',{code:legacy,username:'bereits.aktiv',password})).status,200);
 assert.equal((await f.request('enroll/info',{code:newCode})).status,409);
 assert.equal((await f.request('password/set',{code:newCode,username:'max.buerklin',password})).status,409);
 assert.equal((await f.request('password/login',{username:'bereits.aktiv',password})).status,200);
});
