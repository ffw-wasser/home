/* Shared WebAuthn identity; calendar sessions never confer portal authority. Private keys and biometric data never leave the authenticator. */
(function(g){
 'use strict';
 const RP='ffw-wasser.github.io',ORIGIN='https://ffw-wasser.github.io',TTL=300000;
 const PORTAL_TICKET_MS=24*60*60*1000;
 function portalSessionExpiry(now){
  const expires=new Date(now),month=expires.getUTCMonth();
  expires.setUTCFullYear(expires.getUTCFullYear()+1);
  if(expires.getUTCMonth()!==month)expires.setUTCDate(0); // February 29 -> February 28.
  return expires.getTime();
 }
 const fail=(message='Passkey konnte nicht bestätigt werden. Bitte erneut versuchen.',status=401)=>{throw Object.assign(Error(message),{status});};
 // Android WebView uses a certificate-bound app origin. Accept only the
 // explicitly configured signing certificates; website authentication stays valid.
 function expectedOrigins(env){
  if(!env.H2O_ANDROID_APP_ORIGINS)return ORIGIN;
  let values;try{values=JSON.parse(env.H2O_ANDROID_APP_ORIGINS);}catch{fail('App-Zuordnung fehlerhaft konfiguriert.',503);}
  if(!Array.isArray(values)||values.length>3||values.some(value=>typeof value!=='string'||!/^android:apk-key-hash:[A-Za-z0-9_-]{43}$/.test(value)))fail('App-Zuordnung fehlerhaft konfiguriert.',503);
  return [ORIGIN,...new Set(values)];
 }
 const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
 const bytes=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
 const schema=[
 'CREATE TABLE IF NOT EXISTS portal_identity_members (member TEXT PRIMARY KEY)',
 'CREATE TABLE IF NOT EXISTS portal_identity_grants (id TEXT PRIMARY KEY,alias TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS portal_identity_tickets (id TEXT PRIMARY KEY,alias TEXT NOT NULL,revision TEXT NOT NULL,generation INTEGER NOT NULL,expires_at INTEGER NOT NULL)',
 'CREATE TABLE IF NOT EXISTS portal_identity_sessions (token_hash TEXT PRIMARY KEY,alias TEXT NOT NULL,revision TEXT NOT NULL,credential TEXT NOT NULL,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL)',
 'CREATE TABLE IF NOT EXISTS portal_passwords (alias TEXT PRIMARY KEY,revision TEXT NOT NULL,id TEXT NOT NULL UNIQUE,username_hash TEXT NOT NULL UNIQUE,salt TEXT NOT NULL,verifier TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS portal_passkey_state (alias TEXT PRIMARY KEY,generation INTEGER NOT NULL DEFAULT 0)',
 'CREATE TABLE IF NOT EXISTS portal_passkeys (id TEXT PRIMARY KEY,alias TEXT NOT NULL,revision TEXT NOT NULL,public_key TEXT NOT NULL,counter INTEGER NOT NULL,user_id TEXT NOT NULL)',
 'CREATE INDEX IF NOT EXISTS portal_passkeys_alias ON portal_passkeys(alias,revision)',
 'CREATE TABLE IF NOT EXISTS portal_passkey_challenges (id TEXT PRIMARY KEY,challenge TEXT NOT NULL,kind TEXT NOT NULL,alias TEXT NOT NULL,revision TEXT NOT NULL,generation INTEGER NOT NULL,expires_at INTEGER NOT NULL)',
 'CREATE TABLE IF NOT EXISTS portal_passkey_limits (id TEXT PRIMARY KEY,count INTEGER NOT NULL,expires_at INTEGER NOT NULL)'
 ];
 async function limit(env,key,max=30,window=TTL){
  const now=Date.now(),id=await hash('passkey-rate:'+env.INVITE_SECRET+':'+key+':'+Math.floor(now/window));
  await env.DB.prepare('DELETE FROM portal_passkey_limits WHERE expires_at<?').bind(now).run();
  const row=await env.DB.prepare('INSERT INTO portal_passkey_limits(id,count,expires_at) VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET count=count+1 RETURNING count').bind(id,now+window).first();
  if(row.count>max)fail('Zu viele Versuche. Bitte in fünf Minuten erneut versuchen.',429);
 }
 async function generation(env,alias){await env.DB.prepare('INSERT OR IGNORE INTO portal_passkey_state(alias,generation) VALUES(?,0)').bind(alias).run();return (await env.DB.prepare('SELECT generation FROM portal_passkey_state WHERE alias=?').bind(alias).first()).generation;}
 async function challenge(env,kind,options,record){
  const id=random(),now=Date.now(),epoch=record?await generation(env,record.alias):0;
  await env.DB.prepare('DELETE FROM portal_passkey_challenges WHERE expires_at<?').bind(now).run();
  await env.DB.prepare('INSERT INTO portal_passkey_challenges(id,challenge,kind,alias,revision,generation,expires_at) VALUES(?,?,?,?,?,?,?)').bind(id,options.challenge,kind,record?.alias||'',record?.revision||'',epoch,now+TTL).run();
  return {id,options};
 }
 async function consume(env,id,kind,record){
  if(typeof id!=='string'||!/^[\w-]{43}$/.test(id))fail();
  const row=await env.DB.prepare('DELETE FROM portal_passkey_challenges WHERE id=? AND kind=? AND expires_at>? RETURNING *').bind(id,kind,Date.now()).first();
  if(!row||record&&(row.alias!==record.alias||row.revision!==record.revision||row.generation!==await generation(env,record.alias)))fail();
  return row;
 }
 async function owner(env,alias,revision){
  const row=await env.DB.prepare('SELECT a.* FROM ledger_access a JOIN accounts c ON c.alias=a.alias AND c.revision=a.revision WHERE a.alias=? AND a.revision=?').bind(alias,revision).first();
  if(!row)fail();
  const record=await g.CentralLedger.open(env,row.payload,'access:'+alias);
  await g.PortalService.assertMember(env,record);
  return record;
 }
 async function revoke(env,record){
  await env.DB.batch([
   env.DB.prepare('INSERT INTO portal_passkey_state(alias,generation) VALUES(?,1) ON CONFLICT(alias) DO UPDATE SET generation=generation+1').bind(record.alias),
   ...['portal_identity_sessions','portal_identity_grants','portal_identity_tickets','portal_passwords','portal_passkeys','portal_passkey_challenges','portal_browser_sessions','portal_browser_pairs','portal_calendar_subscriptions','portal_calendar_usage'].map(t=>env.DB.prepare('DELETE FROM '+t+' WHERE alias=?').bind(record.alias))
  ]);return {ok:true};
 }
 // Portal authority requires an approved, still-active member credential.
 async function session(env,token){
  await g.PortalService.ready(env);
  if(!/^[\w-]{43}$/.test(token||''))return null;
  return sessionHash(env,await hash('portal-session:'+token));
 }
 // Internal, hash-only lookup also validates the credential and live account for scoped widgets.
 async function sessionHash(env,tokenHash){
  const row=await env.DB.prepare('SELECT s.* FROM portal_identity_sessions s WHERE s.token_hash=? AND s.expires_at>? AND (EXISTS(SELECT 1 FROM portal_passkeys p JOIN portal_identity_grants g ON g.id=p.id AND g.alias=p.alias WHERE p.id=s.credential AND p.alias=s.alias AND p.revision=s.revision) OR EXISTS(SELECT 1 FROM portal_passwords w WHERE w.id=s.credential AND w.alias=s.alias AND w.revision=s.revision))').bind(tokenHash,Date.now()).first();
  if(!row)return null;
  return {row,record:await owner(env,row.alias,row.revision)};
 }
 async function authorize(env,data,auth,legacy){
  const active=await session(env,auth);
  if(active){if(active.record.alias!==data.alias||data.revision&&active.record.revision!==data.revision)fail();return active;}
  fail('Bitte mit Passkey oder Passwort anmelden.',401);
 }
 async function migrated(env,record){return !!await env.DB.prepare('SELECT member FROM portal_identity_members WHERE member=?').bind(record.memberId).first();}
 const initialGuard="NOT EXISTS(SELECT 1 FROM portal_identity_members WHERE member=?) AND NOT EXISTS(SELECT 1 FROM portal_passwords WHERE alias=?) AND NOT EXISTS(SELECT 1 FROM portal_identity_grants WHERE alias=?)";
 function initialArgs(record){return [record.memberId,record.alias,record.alias];}
 async function hasAccess(env,record){return !(await env.DB.prepare('SELECT 1 AS fresh WHERE '+initialGuard).bind(...initialArgs(record)).first());}
 async function ticket(env,code){
  if(typeof code!=='string'||!/^[\w-]{43}$/.test(code))fail('Einmalige Freigabe der Verwaltung erforderlich.',403);
  const digest=await hash('portal-ticket:'+code);
  const row=await env.DB.prepare('SELECT * FROM portal_identity_tickets WHERE id IN (?,?,?) AND expires_at>?').bind(digest,'start:'+digest,'restore:'+digest,Date.now()).first();
  if(!row||row.generation!==await generation(env,row.alias))fail('Freigabe abgelaufen oder bereits verwendet.',403);
  const kind=row.id.startsWith('start:')?'start':row.id.startsWith('restore:')?'restore':null,record=await owner(env,row.alias,row.revision);
  if(kind==='start'&&await hasAccess(env,record))fail('Dein Zugang ist schon eingerichtet. Bitte melde dich an oder wende dich an die Verwaltung.',409);
  return {...row,kind,record};
 }
 async function invitationInfo(env,data){
  const approval=await ticket(env,data.code);
  if(!approval.kind)fail('Bitte den persönlichen Einladungslink verwenden.',403);
  const roster=await env.DB.prepare('SELECT * FROM portal_roster WHERE id=1').first();
  const person=roster&& (await g.CentralLedger.open(env,roster.payload,'portal-roster')).members.find(p=>p.id===approval.record.memberId);
  if(!person)fail('Mitglied nicht gefunden. Bitte die Verwaltung ansprechen.',403);
  const firstName=person.firstName?.trim()||'';
  const fullName=person.name?.trim()||'', lastName=firstName&&fullName.endsWith(' '+firstName)?fullName.slice(0,-firstName.length-1):fullName===firstName?'':fullName;
  return {kind:approval.kind,firstName,...(data.password===true&&approval.kind==='start'?{username:(await invitationUsername(env,firstName,lastName)).name}:{})};
 }
 async function invitationUsername(env,first,last){
  const slug=v=>String(v||'').toLowerCase().replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue').replace(/ß/g,'ss').normalize('NFKD').replace(/[^a-z0-9 .-]/g,'').trim().replace(/[ .-]+/g,'.');
  const raw=[slug(first),slug(last)].filter(Boolean).join('.').slice(0,55).replace(/\.+$/,'');
  const base=username(raw)||'mitglied';
  for(let n=1;n<=100;n++){
   const name=base+(n===1?'':'.'+n),nameHash=await pepper(env,'username',name);
   if(!await env.DB.prepare('SELECT id FROM portal_passwords WHERE username_hash=?').bind(nameHash).first())return {name,nameHash};
  }
  fail('Es konnte kein Benutzername vergeben werden. Bitte die Verwaltung ansprechen.',409);
 }
 function recent(active){if(!active||active.row.created_at<Date.now()-TTL)fail('Bitte für diese Sicherheitsänderung erneut anmelden.',401);}
 async function deletePortalAccount(env,active,data){
  recent(active);
  if(data.confirm!==true)fail('Bitte die Löschung des persönlichen Portal-Kontos ausdrücklich bestätigen.',400);
  const L=g.CentralLedger,{record,row}=active,meta=await L.meta(env);L.active(meta);
  const linked=(await env.DB.prepare('SELECT a.alias,a.revision,a.payload FROM ledger_access a JOIN accounts c ON c.alias=a.alias AND c.revision=a.revision').all()).results,own=[];
  for(const link of linked){const owner=await L.open(env,link.payload,'access:'+link.alias);if(owner.memberId===record.memberId)own.push(link);}
  const caller=own.find(link=>link.alias===record.alias&&link.revision===record.revision);if(!caller)fail();
  const aliases=JSON.stringify(own.map(link=>link.alias)),receipt=random(),now=Date.now();
  // A transaction-local, unguessable marker guards every deletion. A revoked
  // session, concurrent recovery or a changed data source makes the whole batch a no-op.
  const guard='EXISTS(SELECT 1 FROM portal_passkey_challenges WHERE id=? AND kind=\'account-delete\')';
  const statements=[env.DB.prepare("INSERT INTO portal_passkey_challenges(id,challenge,kind,alias,revision,generation,expires_at) SELECT ?,'','account-delete','','',0,? WHERE EXISTS(SELECT 1 FROM ledger_meta WHERE id=1 AND source=? AND seq=? AND state='active') AND EXISTS(SELECT 1 FROM portal_identity_sessions WHERE token_hash=? AND alias=? AND revision=? AND created_at>=? AND expires_at>?) AND EXISTS(SELECT 1 FROM ledger_access WHERE alias=? AND revision=? AND payload=?)").bind(receipt,now+TTL,meta.source,meta.seq,row.token_hash,record.alias,record.revision,now-TTL,now,caller.alias,caller.revision,caller.payload)];
  statements.push(env.DB.prepare('INSERT OR IGNORE INTO portal_identity_members(member) SELECT ? WHERE '+guard).bind(record.memberId,receipt));
  for(const table of ['accounts','ledger_access'])statements.push(env.DB.prepare('INSERT OR IGNORE INTO retired(alias,revision) SELECT alias,revision FROM '+table+' WHERE alias IN (SELECT value FROM json_each(?)) AND '+guard).bind(aliases,receipt));
  statements.push(env.DB.prepare('DELETE FROM portal_devices WHERE id IN (SELECT id FROM devices WHERE alias IN (SELECT value FROM json_each(?))) AND '+guard).bind(aliases,receipt));
  for(const table of ['portal_calendar_usage','portal_calendar_subscriptions','portal_replies','portal_sends','portal_calendar_profiles','portal_evidence_consents'])statements.push(env.DB.prepare('DELETE FROM '+table+' WHERE member=? AND '+guard).bind(record.memberId,receipt));
  // The membership roster, evidence records, central beverage ledger, orders
  // and independent OneDrive files are administration records, not portal credentials.
  for(const table of ['portal_identity_sessions','portal_identity_grants','portal_identity_tickets','portal_passwords','portal_passkeys','portal_browser_sessions','portal_browser_pairs','devices','commands','sends','ledger_access','accounts'])statements.push(env.DB.prepare('DELETE FROM '+table+' WHERE alias IN (SELECT value FROM json_each(?)) AND '+guard).bind(aliases,receipt));
  statements.push(env.DB.prepare('INSERT INTO portal_passkey_state(alias,generation) SELECT value,1 FROM json_each(?) WHERE '+guard+' ON CONFLICT(alias) DO UPDATE SET generation=generation+1').bind(aliases,receipt));
  statements.push(env.DB.prepare('UPDATE ledger_meta SET seq=seq+1 WHERE id=1 AND '+guard).bind(receipt));
  statements.push(env.DB.prepare('DELETE FROM portal_passkey_challenges WHERE alias IN (SELECT value FROM json_each(?)) AND '+guard).bind(aliases,receipt));
  statements.push(env.DB.prepare("DELETE FROM portal_passkey_challenges WHERE id=? AND kind='account-delete'").bind(receipt));
  const result=await env.DB.batch(statements);if(!result[0].meta.changes)fail('Zugang oder Datenstand wurde inzwischen geändert. Bitte erneut anmelden und prüfen.',409);
  return {ok:true,deleted:true};
 }
 async function admin(env,data){
  const record=await owner(env,data.alias,data.revision);
  const kind=data.invitation;
  if(kind!=null&&(!['start','restore'].includes(kind)||data.reset===true))fail('Ungültige Einladungsart.',400);
  if(kind==='start'&&await hasAccess(env,record))fail('Ein Zugang ist schon vorhanden. Bei vergessenen Zugangsdaten „Zugang wiederherstellen“ wählen.',409);
  if(data.reset===true)await revoke(env,record); // Explicit legacy reset only.
  const code=random(),id=(kind?kind+':':'')+await hash('portal-ticket:'+code),expiresAt=Date.now()+PORTAL_TICKET_MS,epoch=await generation(env,record.alias);
  await env.DB.batch([env.DB.prepare("DELETE FROM portal_identity_tickets WHERE (alias=? AND (?=0 OR id LIKE 'start:%' OR id LIKE 'restore:%')) OR expires_at<?").bind(record.alias,kind?1:0,Date.now()),env.DB.prepare('INSERT INTO portal_identity_tickets(id,alias,revision,generation,expires_at) VALUES(?,?,?,?,?)').bind(id,record.alias,record.revision,epoch,expiresAt)]);
  return {code,expiresAt};
 }
 async function identity(path,data,env,auth){
  if(path==='enroll/info')return invitationInfo(env,data);
  if(path==='password/login')return passwordLogin(env,data,auth);
  if(path==='password/set')return passwordSet(env,data,auth);
  if(path==='password/confirm')return passwordConfirm(env,data,auth);
  if(path==='portal/login/options')return challenge(env,'portal-login',await WebAuthnServer.generateAuthenticationOptions({rpID:RP,userVerification:'required'}));
  if(path==='portal/login/verify')return route('login/verify',data,env,null,true,null,auth);
  let active=await session(env,auth);
  if(path.startsWith('enroll/')){
   const approval=data.code?await ticket(env,data.code):null;
   if(!approval){recent(active);}
   const record=approval?.record||active.record;
   return route(path.replace('enroll/','register/'),data,env,record,false,{approval,active});
  }
  if(!active)fail('Sitzung abgelaufen. Bitte erneut anmelden.',401);
  const {record,row}=active;
  if(data.alias&&data.alias!==record.alias)fail();
  if(path==='account/delete')return deletePortalAccount(env,active,data);
  if(path==='session'){
   let expiresAt=row.expires_at;
   if(data.renew===true){
    // Renew only an existing live row; do not extend widget-only reads or
    // change created_at, which is the separate recent-authentication boundary.
    const now=Date.now(),next=portalSessionExpiry(now);
    if(next>expiresAt){
     const renewed=await env.DB.prepare('UPDATE portal_identity_sessions SET expires_at=MAX(expires_at,?) WHERE token_hash=? AND alias=? AND revision=? AND expires_at>? RETURNING expires_at').bind(next,row.token_hash,record.alias,record.revision,now).first();
     if(!renewed)fail('Sitzung abgelaufen. Bitte erneut anmelden.',401);
     expiresAt=renewed.expires_at;
    }
   }
   return {alias:record.alias,revision:record.revision,key:record.key,expiresAt,method:row.credential.startsWith('password:')?'password':'passkey'};
  }
  if(path==='logout'){await env.DB.prepare('DELETE FROM portal_identity_sessions WHERE token_hash=?').bind(row.token_hash).run();return {ok:true};}
  if(path==='devices'){
   const keys=(await env.DB.prepare('SELECT p.id FROM portal_passkeys p JOIN portal_identity_grants g ON g.id=p.id WHERE p.alias=? AND p.revision=?').bind(record.alias,record.revision).all()).results;
   return {keys:keys.map(k=>({id:k.id,current:k.id===row.credential})),expiresAt:row.expires_at};
  }
  if(path==='sessions/revoke'){recent(active);await env.DB.batch([env.DB.prepare('DELETE FROM portal_identity_sessions WHERE alias=? AND token_hash<>?').bind(record.alias,row.token_hash),env.DB.prepare('DELETE FROM portal_browser_sessions WHERE alias=?').bind(record.alias)]);return {ok:true};}
  if(path==='remove'){
   recent(active);
   const id=data.credential;
   if(typeof id!=='string'||id===row.credential)fail('Den aktuell verwendeten Passkey bitte behalten. Bei Verlust hilft die Verwaltung.',400);
   await env.DB.batch([env.DB.prepare('DELETE FROM portal_passkeys WHERE id=? AND alias=?').bind(id,record.alias),env.DB.prepare('DELETE FROM portal_identity_grants WHERE id=? AND alias=?').bind(id,record.alias),env.DB.prepare('DELETE FROM portal_identity_sessions WHERE credential=? AND alias=?').bind(id,record.alias),env.DB.prepare('DELETE FROM portal_browser_sessions WHERE alias=?').bind(record.alias)]);
   return {ok:true};
  }
  fail('Nicht gefunden.',404);
 }
 async function route(path,data,env,record,portal=false,enrollment=null,replaceAuth=null){
  const W=WebAuthnServer;
  if(path==='status'){const row=await env.DB.prepare('SELECT COUNT(*) AS n FROM portal_passkeys WHERE alias=? AND revision=?').bind(record.alias,record.revision).first();return {passkeys:row.n};}
  if(path==='revoke'){if(await migrated(env,record))fail('Passkeys bitte unter Konto → Sicherheit verwalten.',403);return revoke(env,record);}
  if(path==='register/options'){
   const rows=(await env.DB.prepare('SELECT id FROM portal_passkeys WHERE alias=? AND revision=?').bind(record.alias,record.revision).all()).results;
   if(rows.length>=5)fail('Bereits fünf Passkeys eingerichtet. Bei Bedarf Konto → Sicherheit öffnen.',429);
   const userID=bytes(await hash('passkey-user:'+record.alias+':'+record.revision));
   const options=await W.generateRegistrationOptions({rpName:'H₂O Portal',rpID:RP,userID,userName:'H₂O '+record.alias.slice(0,6),attestationType:'none',supportedAlgorithmIDs:[-7,-257],excludeCredentials:rows.map(r=>({id:r.id})),authenticatorSelection:{residentKey:'required',userVerification:'required'}});
   return challenge(env,enrollment?'enroll:'+(enrollment.approval?.id||enrollment.active.row.token_hash):'register',options,record);
  }
  if(path==='register/verify'){
   const pending=await consume(env,data.id,enrollment?'enroll:'+(enrollment.approval?.id||enrollment.active.row.token_hash):'register',record);let result;
   try{result=await W.verifyRegistrationResponse({response:data.response,expectedChallenge:pending.challenge,expectedOrigin:expectedOrigins(env),expectedRPID:RP,requireUserVerification:true,supportedAlgorithmIDs:[-7,-257]});}catch{fail();}
   if(!result.verified||!result.registrationInfo)fail();
   const c=result.registrationInfo.credential;await owner(env,record.alias,record.revision);
   const guided=enrollment?.approval?.kind,now=Date.now();
   const guard=(enrollment?.approval?' AND EXISTS(SELECT 1 FROM portal_identity_tickets WHERE id=? AND expires_at>?)':enrollment?' AND EXISTS(SELECT 1 FROM portal_identity_sessions WHERE token_hash=? AND expires_at>?)':'')+(guided==='start'?' AND '+initialGuard:'')+(guided?' AND (SELECT COUNT(*) FROM portal_identity_sessions WHERE alias=? AND expires_at>?)<20':'');
   const proof=enrollment?[enrollment.approval?.id||enrollment.active.row.token_hash,now]:[];
   const insertProof=[...proof,...(guided==='start'?initialArgs(record):[]),...(guided?[record.alias,now]:[])];
   const insert=env.DB.prepare('INSERT OR IGNORE INTO portal_passkeys(id,alias,revision,public_key,counter,user_id) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM portal_passkey_state WHERE alias=? AND generation=?) AND EXISTS(SELECT 1 FROM accounts WHERE alias=? AND revision=?) AND (SELECT COUNT(*) FROM portal_passkeys WHERE alias=? AND revision=?)<5'+guard).bind(c.id,record.alias,record.revision,b64(c.publicKey),c.counter,b64(bytes(await hash('passkey-user:'+record.alias+':'+record.revision))),record.alias,pending.generation,record.alias,record.revision,record.alias,record.revision,...insertProof);
   const statements=[insert];
   if(guided){
    const token=random(),tokenHash=await hash('portal-session:'+token),expiresAt=portalSessionExpiry(now);
    const issued='EXISTS(SELECT 1 FROM portal_identity_sessions WHERE token_hash=?)';
    const enrolled='EXISTS(SELECT 1 FROM portal_passkeys WHERE id=? AND alias=? AND revision=? AND public_key=?)';
    statements.push(env.DB.prepare('INSERT INTO portal_identity_sessions(token_hash,alias,revision,credential,created_at,expires_at) SELECT ?,?,?,?,?,? WHERE changes()=1 AND '+enrolled+guard).bind(tokenHash,record.alias,record.revision,c.id,now,expiresAt,c.id,record.alias,record.revision,b64(c.publicKey),...insertProof));
    statements.push(env.DB.prepare('INSERT OR IGNORE INTO portal_identity_grants(id,alias) SELECT ?,? WHERE '+issued).bind(c.id,record.alias,tokenHash));
    statements.push(env.DB.prepare('INSERT OR IGNORE INTO portal_identity_members(member) SELECT ? WHERE '+issued).bind(record.memberId,tokenHash));
    statements.push(env.DB.prepare('DELETE FROM portal_identity_tickets WHERE id=? AND '+issued).bind(enrollment.approval.id,tokenHash));
    const writes=await env.DB.batch(statements);if(!writes[1].meta.changes)fail('Zugang konnte nicht eingerichtet werden. Bitte die Verwaltung ansprechen.',409);
    return {token,alias:record.alias,revision:record.revision,expiresAt,scope:'portal'};
   }
   if(enrollment){
    statements.push(env.DB.prepare('INSERT OR IGNORE INTO portal_identity_grants(id,alias) SELECT ?,? WHERE EXISTS(SELECT 1 FROM portal_passkeys WHERE id=? AND alias=? AND public_key=?)'+guard).bind(c.id,record.alias,c.id,record.alias,b64(c.publicKey),...proof));
    if(enrollment.approval)statements.push(env.DB.prepare('DELETE FROM portal_identity_tickets WHERE id=? AND EXISTS(SELECT 1 FROM portal_identity_grants WHERE id=? AND alias=?)').bind(enrollment.approval.id,c.id,record.alias));
   }
   const inserted=await env.DB.batch(statements);
   if(!inserted[0].meta.changes)fail();return {ok:true};
  }
  if(path==='login/options')return challenge(env,'login',await W.generateAuthenticationOptions({rpID:RP,userVerification:'required'}));
  if(path==='login/verify'){
   const pending=await consume(env,data.id,portal?'portal-login':'login');
   if(typeof data.response?.id!=='string')fail();
   const row=await env.DB.prepare('SELECT * FROM portal_passkeys WHERE id=?').bind(data.response.id).first();if(!row)fail();
   if(data.response.response?.userHandle!==row.user_id)fail();
   await owner(env,row.alias,row.revision);let result;
   try{result=await W.verifyAuthenticationResponse({response:data.response,expectedChallenge:pending.challenge,expectedOrigin:expectedOrigins(env),expectedRPID:RP,requireUserVerification:true,credential:{id:row.id,publicKey:bytes(row.public_key),counter:row.counter}});}catch{fail();}
   if(!result.verified)fail();
   if(portal)return issuePortal(env,row,result.authenticationInfo.newCounter,data,replaceAuth);
   const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join(''),expiresAt=Date.now()+90*86400000;
   await env.DB.prepare('DELETE FROM portal_browser_sessions WHERE expires_at<?').bind(Date.now()).run();
   // Atomic counter CAS + session insert; reset/removal/rotation cannot resurrect credentials.
   const guard='EXISTS(SELECT 1 FROM portal_passkeys WHERE id=? AND alias=? AND revision=? AND counter=?) AND EXISTS(SELECT 1 FROM accounts WHERE alias=? AND revision=?)';
   const resultDB=await env.DB.batch([
    env.DB.prepare('INSERT INTO portal_browser_sessions(token_hash,alias,revision,expires_at) SELECT ?,?,?,? WHERE '+guard+' AND (SELECT COUNT(*) FROM portal_browser_sessions WHERE alias=?)<10').bind(await hash('h2o-browser-session:'+token),row.alias,row.revision,expiresAt,row.id,row.alias,row.revision,row.counter,row.alias,row.revision,row.alias),
    env.DB.prepare('UPDATE portal_passkeys SET counter=? WHERE id=? AND counter=?').bind(result.authenticationInfo.newCounter,row.id,row.counter)
   ]);
   if(!resultDB[0].meta.changes)fail('Anmeldung nicht bestätigt. Bitte WhatsApp-Zugang in H₂O prüfen.',401);
   return {token,alias:row.alias,revision:row.revision,expiresAt};
  }
  fail('Nicht gefunden.',404);
 }
 async function issuePortal(env,key,newCounter,data,replaceAuth){
  const record=await owner(env,key.alias,key.revision),approval=data.code?await ticket(env,data.code):null;
  if(approval?.kind)fail('Bitte den Zugang über den persönlichen Einladungslink einrichten.',403);
  if(approval&&(approval.alias!==key.alias||approval.revision!==key.revision))fail('Freigabe gehört zu einem anderen Mitglied.',403);
  const grant=await env.DB.prepare('SELECT id FROM portal_identity_grants WHERE id=?').bind(key.id).first();
  if(!grant&&!approval)fail('Einmalige Portal-Freigabe durch die Verwaltung erforderlich. Bestehende Terminzugänge bleiben eingeschränkt.',403);
  const token=random(),tokenHash=await hash('portal-session:'+token),now=Date.now(),expiresAt=portalSessionExpiry(now);
  const permission=approval?'EXISTS(SELECT 1 FROM portal_identity_tickets WHERE id=? AND expires_at>?)':'EXISTS(SELECT 1 FROM portal_identity_grants WHERE id=?)';
  const args=approval?[approval.id,now]:[key.id];
  const guard='EXISTS(SELECT 1 FROM portal_passkeys WHERE id=? AND alias=? AND revision=? AND counter=?) AND EXISTS(SELECT 1 FROM accounts WHERE alias=? AND revision=?) AND '+permission;
  const created='EXISTS(SELECT 1 FROM portal_identity_sessions WHERE token_hash=?)';
  // Rotate the caller's prior session only; other own devices stay signed in.
  let previous=null;try{previous=await session(env,replaceAuth);}catch{}
  const replace=previous?.record.alias===record.alias&&previous?.record.revision===record.revision?previous.row.token_hash:'';
  const statements=[env.DB.prepare('DELETE FROM portal_identity_sessions WHERE expires_at<? OR token_hash=?').bind(now,replace),
   env.DB.prepare('INSERT INTO portal_identity_sessions(token_hash,alias,revision,credential,created_at,expires_at) SELECT ?,?,?,?,?,? WHERE '+guard+' AND (SELECT COUNT(*) FROM portal_identity_sessions WHERE alias=?)<20').bind(tokenHash,key.alias,key.revision,key.id,now,expiresAt,key.id,key.alias,key.revision,key.counter,key.alias,key.revision,...args,key.alias),
   env.DB.prepare('UPDATE portal_passkeys SET counter=? WHERE id=? AND '+created).bind(newCounter,key.id,tokenHash),
   env.DB.prepare('INSERT OR IGNORE INTO portal_identity_grants(id,alias) SELECT ?,? WHERE '+created).bind(key.id,key.alias,tokenHash),
   env.DB.prepare('INSERT OR IGNORE INTO portal_identity_members(member) SELECT ? WHERE '+created).bind(record.memberId,tokenHash)];
  if(approval)statements.push(env.DB.prepare('DELETE FROM portal_identity_tickets WHERE id=? AND '+created).bind(approval.id,tokenHash));
  const results=await env.DB.batch(statements);if(!results[1].meta.changes)fail();
  return {token,alias:key.alias,revision:key.revision,expiresAt,scope:'portal'};
 }

 // Workers cap each WebCrypto PBKDF2 invocation at 100,000 iterations. A mandatory
 // independent Worker secret peppers the verifier; a D1 dump alone cannot test guesses.
 // Do not lower the cost or silently fall back when the secret/runtime is unavailable.
 const PASSWORD_ITERATIONS=100000;
 function passwordSecret(env){if(typeof env.H2O_PASSWORD_PEPPER!=='string'||env.H2O_PASSWORD_PEPPER.length<43)fail('Passwortanmeldung ist noch nicht eingerichtet. Bitte Passkey verwenden oder die Verwaltung kontaktieren.',503);return env.H2O_PASSWORD_PEPPER;}
 function username(value){return typeof value==='string'&&/^[a-z0-9][a-z0-9._-]{2,63}$/.test(value.trim().toLowerCase())?value.trim().toLowerCase():'';}
 function passwordValue(value){return typeof value==='string'&&[...value].length>=1&&[...value].length<=128&&enc.encode(value).length<=512;}
 async function pepper(env,purpose,value){const key=await crypto.subtle.importKey('raw',enc.encode(passwordSecret(env)),{name:'HMAC',hash:'SHA-256'},false,['sign']);return b64(await crypto.subtle.sign('HMAC',key,enc.encode('h2o-password-v1:'+purpose+':'+value)));}
 async function verifier(env,password,salt){
  const key=await crypto.subtle.importKey('raw',enc.encode(password),{name:'PBKDF2'},false,['deriveBits']);
  const derived=b64(await crypto.subtle.deriveBits({name:'PBKDF2',salt:bytes(salt),iterations:PASSWORD_ITERATIONS,hash:'SHA-512'},key,256));
  return pepper(env,'verifier',salt+':'+derived);
 }
 const passwordFailure=()=>fail('Benutzername oder Passwort nicht bestätigt. Bitte erneut versuchen.',401);
 async function passwordLogin(env,data,replaceAuth){
  passwordSecret(env);
  const name=username(data.username),nameHash=await pepper(env,'username',name||'invalid');
  await limit(env,'password-user:'+nameHash,10,TTL);
  const row=name?await env.DB.prepare('SELECT * FROM portal_passwords WHERE username_hash=?').bind(nameHash).first():null;
  const valid=passwordValue(data.password),candidate=await verifier(env,valid?data.password:'invalid-password-value',row?.salt||b64(new Uint8Array(32)));
  if(!row||!valid||!equal(candidate,row.verifier))passwordFailure();
  return passwordSession(env,row,replaceAuth);
 }
 async function passwordConfirm(env,data,auth){
  passwordSecret(env);const active=await session(env,auth);if(!active)passwordFailure();
  await limit(env,'password-confirm:'+active.record.alias,10,TTL);
  const row=await env.DB.prepare('SELECT * FROM portal_passwords WHERE id=? AND alias=? AND revision=?').bind(active.row.credential,active.record.alias,active.record.revision).first();
  const valid=passwordValue(data.password),candidate=await verifier(env,valid?data.password:'invalid-password-value',row?.salt||b64(new Uint8Array(32)));
  if(!row||!valid||!equal(candidate,row.verifier))passwordFailure();
  return passwordSession(env,row,auth);
 }
 async function passwordSession(env,key,replaceAuth){
  await owner(env,key.alias,key.revision);
  const token=random(),tokenHash=await hash('portal-session:'+token),now=Date.now(),expiresAt=portalSessionExpiry(now);
  let previous=null;try{previous=await session(env,replaceAuth);}catch{}
  if(previous&&previous.record.alias!==key.alias)fail('Bitte vor einem Mitgliederwechsel zuerst abmelden.',403);
  const replace=previous?.row.token_hash||'';
  const results=await env.DB.batch([
   env.DB.prepare('DELETE FROM portal_identity_sessions WHERE expires_at<? OR token_hash=?').bind(now,replace),
   env.DB.prepare('INSERT INTO portal_identity_sessions(token_hash,alias,revision,credential,created_at,expires_at) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM portal_passwords WHERE id=? AND alias=? AND revision=? AND verifier=?) AND EXISTS(SELECT 1 FROM accounts WHERE alias=? AND revision=?) AND (SELECT COUNT(*) FROM portal_identity_sessions WHERE alias=?)<20').bind(tokenHash,key.alias,key.revision,key.id,now,expiresAt,key.id,key.alias,key.revision,key.verifier,key.alias,key.revision,key.alias)
  ]);if(!results[1].meta.changes)passwordFailure();
  return {token,alias:key.alias,revision:key.revision,expiresAt,scope:'portal',method:'password'};
 }
 async function passwordSet(env,data,auth){
  passwordSecret(env);
  const name=username(data.username);if(!name)fail('Benutzername: 3–64 Zeichen, nur a–z, Zahlen, Punkt, Bindestrich oder Unterstrich.',400);
  if(!passwordValue(data.password))fail('Bitte ein Passwort eingeben (technisch höchstens 128 Zeichen).',400);
  const approval=data.code?await ticket(env,data.code):null,active=approval?null:await session(env,auth);
  if(approval?.kind){
   if(approval.kind!=='start')fail('Bitte entsperre dein Gerät, um deinen Zugang wiederherzustellen.',403);
   return invitationPassword(env,data,approval,name);
  }
  if(!approval)recent(active);
  const record=approval?.record||active.record,epoch=await generation(env,record.alias),id='password:'+random(),salt=random(),nameHash=await pepper(env,'username',name),proof=await verifier(env,data.password,salt),now=Date.now();
  const guard='EXISTS(SELECT 1 FROM accounts WHERE alias=? AND revision=?) AND EXISTS(SELECT 1 FROM portal_passkey_state WHERE alias=? AND generation=?) AND '+(approval?'EXISTS(SELECT 1 FROM portal_identity_tickets WHERE id=? AND alias=? AND revision=? AND generation=? AND expires_at>?)':'EXISTS(SELECT 1 FROM portal_identity_sessions WHERE token_hash=? AND alias=? AND revision=? AND created_at>?)');
  const args=[record.alias,record.revision,record.alias,epoch,...(approval?[approval.id,record.alias,record.revision,epoch,now]:[active.row.token_hash,record.alias,record.revision,now-TTL])];
  const created='EXISTS(SELECT 1 FROM portal_passwords WHERE id=?)';
  const statements=[env.DB.prepare('INSERT INTO portal_passwords(alias,revision,id,username_hash,salt,verifier) SELECT ?,?,?,?,?,? WHERE '+guard+' ON CONFLICT(alias) DO UPDATE SET revision=excluded.revision,id=excluded.id,username_hash=excluded.username_hash,salt=excluded.salt,verifier=excluded.verifier').bind(record.alias,record.revision,id,nameHash,salt,proof,...args),env.DB.prepare('INSERT OR IGNORE INTO portal_identity_members(member) SELECT ? WHERE '+created).bind(record.memberId,id),env.DB.prepare("DELETE FROM portal_identity_sessions WHERE alias=? AND credential LIKE 'password:%' AND "+created).bind(record.alias,id)];
  if(approval)statements.push(env.DB.prepare('DELETE FROM portal_identity_tickets WHERE id=? AND '+created).bind(approval.id,id));
  let results;try{results=await env.DB.batch(statements);}catch(error){if(/UNIQUE constraint failed: portal_passwords.username_hash/.test(error.message))fail('Dieser Benutzername ist nicht verfügbar. Bitte einen anderen wählen.',409);throw error;}
  if(!results[0].meta.changes)fail('Freigabe abgelaufen. Bitte erneut anmelden oder die Verwaltung kontaktieren.',403);
  return {ok:true};
 }

 async function invitationPassword(env,data,approval,name){
  // The ticket establishes identity. Only the server-generated choice is accepted.
  const suggested=(await invitationInfo(env,{code:data.code,password:true})).username;
  if(suggested!==name)fail('Der Benutzername wurde inzwischen vergeben. Bitte den neuen Vorschlag verwenden.',409);
  const {record}=approval,now=Date.now(),expiresAt=portalSessionExpiry(now),id='password:'+random(),salt=random(),proof=await verifier(env,data.password,salt),nameHash=await pepper(env,'username',name),token=random(),tokenHash=await hash('portal-session:'+token);
  const guard='EXISTS(SELECT 1 FROM accounts WHERE alias=? AND revision=?) AND EXISTS(SELECT 1 FROM portal_passkey_state WHERE alias=? AND generation=?) AND EXISTS(SELECT 1 FROM portal_identity_tickets WHERE id=? AND expires_at>?) AND '+initialGuard;
  const created='EXISTS(SELECT 1 FROM portal_passwords WHERE id=?)';
  try{
   const writes=await env.DB.batch([
    env.DB.prepare('INSERT INTO portal_passwords(alias,revision,id,username_hash,salt,verifier) SELECT ?,?,?,?,?,? WHERE '+guard+' ON CONFLICT(alias) DO NOTHING').bind(record.alias,record.revision,id,nameHash,salt,proof,record.alias,record.revision,record.alias,approval.generation,approval.id,now,...initialArgs(record)),
    env.DB.prepare('INSERT INTO portal_identity_sessions(token_hash,alias,revision,credential,created_at,expires_at) SELECT ?,?,?,?,?,? WHERE '+created).bind(tokenHash,record.alias,record.revision,id,now,expiresAt,id),
    env.DB.prepare('INSERT OR IGNORE INTO portal_identity_members(member) SELECT ? WHERE '+created).bind(record.memberId,id),
    env.DB.prepare('DELETE FROM portal_identity_tickets WHERE id=? AND '+created).bind(approval.id,id)
   ]);
   if(!writes[0].meta.changes)fail('Dein Zugang ist schon eingerichtet oder der Link ist abgelaufen.',409);
  }catch(error){if(/UNIQUE constraint failed: portal_passwords.username_hash/.test(error.message))fail('Der Benutzername wurde inzwischen vergeben. Bitte den neuen Vorschlag verwenden.',409);throw error;}
  return {token,alias:record.alias,revision:record.revision,expiresAt,scope:'portal',method:'password'};
 }

 g.WhatsAppPasskeys={schema,limit,route,revoke,session,sessionHash,authorize,migrated,identity,admin};
})(globalThis);
