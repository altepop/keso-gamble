import {COACH_REPORT_SECTIONS_VERSION,COACH_REPORT_SCHEMA} from '../src/coach-report-storage.ts';
import test from 'node:test';import assert from 'node:assert/strict';
import {selfFixture} from './coach-self.fixture.ts';import {kpHash} from '../src/kp.ts';import {COACH_PERSONS,readCoachSession,resolveCoachIdentity,publicCoachIdentity,syncCoachProfiles} from '../src/coach-identity.ts';
test('all five people resolve from immutable KP ownership; Kobe owns two verified accounts and sync is idempotent',async()=>{const f=await selfFixture();try{
 for(const [i,p] of COACH_PERSONS.entries()){const identity=await resolveCoachIdentity(f.db,f.mapping,f.mapping.accounts[i].discordUserId);assert.equal(identity.status,'linked');if(identity.status==='linked'){assert.equal(identity.person,p.label);assert.equal(identity.accounts.length,i===0?2:1);assert.equal(identity.pendingAccounts,0);const wire=publicCoachIdentity(identity);assert.equal(wire.visibility,'private');assert.doesNotMatch(JSON.stringify(wire),/private-puuid|10000000000000010/);}}
 const before=f.writes();assert.deepEqual(await syncCoachProfiles(f.db,f.mapping),{added:0,conflicts:0,pending:0});assert.equal(f.writes(),before);
 assert.equal((f.sql.prepare('SELECT COUNT(*) n FROM coach_profiles').get() as any).n,5);
 }finally{f.close();}});
test('unregistered and conflicting mappings never default to VDK or overwrite ownership',async()=>{const f=await selfFixture();try{
 assert.equal((await resolveCoachIdentity(f.db,f.mapping,'100000000000000199')).status,'unregistered');
 const bad={...f.mapping,accounts:f.mapping.accounts.map((a,i)=>i===0?{...a,riotId:'Dolly#SDGs'}:a)};
 assert.equal((await resolveCoachIdentity(f.db,bad,f.mapping.accounts[0].discordUserId)).status,'conflict');
 assert.throws(()=>f.sql.prepare('UPDATE coach_profiles SET owner_user=? WHERE owner_user=?').run('other',f.mapping.accounts[0].discordUserId),/owner cannot change/);
 assert.throws(()=>f.sql.exec("UPDATE coach_profile_accounts SET puuid='stolen'"),/account cannot change/);
 }finally{f.close();}});
test('renamed Riot ID never rebinds a known secondary PUUID; missing secondary is explicitly pending',async()=>{const f=await selfFixture();try{
 f.sql.prepare('UPDATE coach_member_sources SET puuid=? WHERE riot_id=?').run('replacement-puuid','Aquatopia#toppy');
 assert.equal((await syncCoachProfiles(f.db,f.mapping)).conflicts,1);
 const stable=await resolveCoachIdentity(f.db,f.mapping,f.mapping.accounts[0].discordUserId);assert.equal(stable.status,'linked');if(stable.status==='linked')assert.ok(stable.accounts.some(a=>a.puuid==='private-puuid-0-1'));
 f.sql.prepare('DELETE FROM coach_profile_accounts WHERE account_key=?').run('Aquatopia#toppy');
 const partial=await resolveCoachIdentity(f.db,f.mapping,f.mapping.accounts[0].discordUserId);assert.equal(partial.status,'linked');if(partial.status==='linked')assert.equal(partial.pendingAccounts,1);
 }finally{f.close();}});
test('secondary linked to another KP owner makes the profile fail closed',async()=>{const f=await selfFixture();try{
 f.sql.exec("INSERT INTO kp_accounts(guild,puuid,user,riot,linked_at) VALUES('100000000000000100','private-puuid-0-1','100000000000000199','Aquatopia#toppy',0)");
 assert.equal((await resolveCoachIdentity(f.db,f.mapping,f.mapping.accounts[0].discordUserId)).status,'conflict');
 }finally{f.close();}});

test('concurrent provisioning never duplicates people or orphans accounts',async()=>{const f=await selfFixture();try{f.sql.exec('DELETE FROM coach_profile_accounts; DELETE FROM coach_profiles');await Promise.all([syncCoachProfiles(f.db,f.mapping),syncCoachProfiles(f.db,f.mapping)]);assert.equal((f.sql.prepare('SELECT COUNT(*) n FROM coach_profiles').get() as any).n,5);assert.equal((f.sql.prepare('SELECT COUNT(*) n FROM coach_profile_accounts').get() as any).n,6);assert.equal((await resolveCoachIdentity(f.db,f.mapping,f.mapping.accounts[0].discordUserId)).status,'linked');}finally{f.close();}});

test('a renamed primary Riot ID keeps the person identified by its verified PUUID, including initial provisioning',async()=>{const f=await selfFixture();try{
 const changed={...f.mapping,accounts:f.mapping.accounts.map((a,i)=>i===0?{...a,riotId:'Renamed#JP'}:a)};f.sql.prepare('UPDATE kp_accounts SET riot=? WHERE user=?').run('Renamed#JP',changed.accounts[0].discordUserId);
 const own=await resolveCoachIdentity(f.db,changed,changed.accounts[0].discordUserId);assert.equal(own.status,'linked');if(own.status==='linked')assert.equal(own.person,'神戸');
 f.sql.exec('DELETE FROM coach_profile_accounts; DELETE FROM coach_profiles');await syncCoachProfiles(f.db,changed);assert.equal((await resolveCoachIdentity(f.db,changed,changed.accounts[0].discordUserId)).status,'linked');
 }finally{f.close();}});

test('one indexed session lookup retains owner, expiry, revocation and optional-mode checks',async()=>{
 const f=await selfFixture();try{
  const token='a'.repeat(48),hash=await kpHash(token),user=f.mapping.accounts[0].discordUserId;
  const now=Date.parse('2026-12-07T00:00:00Z');
  f.sql.exec('CREATE TABLE IF NOT EXISTS kp_sessions(hash TEXT PRIMARY KEY,guild TEXT,user TEXT,expires INTEGER);CREATE TABLE IF NOT EXISTS kp_settings(key TEXT PRIMARY KEY,value TEXT);');
  f.sql.prepare('INSERT OR REPLACE INTO kp_sessions(hash,guild,user,expires) VALUES (?,?,?,-1)').run(hash,f.mapping.guildId,user);
  f.sql.prepare("INSERT OR REPLACE INTO kp_settings VALUES ('d1_optional_conserve_utc_day','2026-12-07')").run();
  const plans:string[]=[];
  const db={prepare(sql:string){assert.match(sql,/FROM kp_sessions s/);plans.push(sql);return f.db.prepare(sql);}} as D1Database;
  const session=await readCoachSession(db,f.mapping,token,now);
  assert.equal(plans.length,1);
  const plan=f.sql.prepare('EXPLAIN QUERY PLAN '+plans[0]).all('d1_optional_conserve_utc_day',hash,f.mapping.guildId,now);
  assert.ok(plan.some(x=>String(x.detail).includes('SEARCH s USING INDEX')&&String(x.detail).includes('hash=?')));
  assert.equal(session.kind,'verified');
  if(session.kind==='verified'){
   assert.equal(session.optionalMode,true);
   assert.deepEqual(session.identity,await resolveCoachIdentity(f.db,f.mapping,user));
  }
  assert.equal((await readCoachSession(f.db,{...f.mapping,guildId:'different'},token,now)).kind,'unauthorized');
  f.sql.prepare('UPDATE kp_sessions SET expires=? WHERE hash=?').run(now+100,hash);
  assert.equal((await readCoachSession(f.db,f.mapping,token,now)).kind,'legacy');
  assert.equal((await readCoachSession(f.db,f.mapping,token,now+100)).kind,'unauthorized');
  f.sql.prepare('DELETE FROM kp_sessions WHERE hash=?').run(hash);
  assert.equal((await readCoachSession(f.db,f.mapping,token,now)).kind,'unauthorized');
 }finally{f.close();}
});

test('one-query round snapshot handles linked aliases, stale revisions and other profiles',async()=>{
 const f=await selfFixture();try{
  const token='a'.repeat(48),hash=await kpHash(token),user=f.mapping.accounts[0].discordUserId;
  f.sql.exec('CREATE TABLE IF NOT EXISTS kp_sessions(hash TEXT PRIMARY KEY,guild TEXT,user TEXT,expires INTEGER);CREATE TABLE IF NOT EXISTS kp_settings(key TEXT PRIMARY KEY,value TEXT);');
  f.sql.exec(COACH_REPORT_SCHEMA.find(sql=>sql.includes('CREATE TABLE IF NOT EXISTS coach_report_revisions'))!);
  f.sql.exec(COACH_REPORT_SCHEMA.find(sql=>sql.includes('CREATE TABLE IF NOT EXISTS coach_report_sections'))!);
  f.sql.prepare('INSERT INTO kp_sessions(hash,guild,user,expires) VALUES (?,?,?,-1)').run(hash,f.mapping.guildId,user);
  const row=f.sql.prepare("INSERT INTO coach_report_sections(scope,version,stamp,overview,rounds,details,round_detail) VALUES (?,?,?, '{}', ?, '{}', '{}')");
  const primary='private-puuid-0-0',secondary='private-puuid-0-1';
  row.run(JSON.stringify([primary,secondary]),COACH_REPORT_SECTIONS_VERSION,'[0,0]','{"own":2}');
  row.run(JSON.stringify([secondary]),COACH_REPORT_SECTIONS_VERSION,'[0]','{"own":1}');
  const queries=[];
  const db={prepare(sql:string){queries.push(sql);return f.db.prepare(sql);}} as D1Database;
  const group=await readCoachSession(db,f.mapping,token,100,{person:'神戸'});
  assert.equal(queries.length,1);
  assert.equal(group.kind==='verified'&&group.savedRounds?.payload,'{"own":2}');
  const one=await readCoachSession(f.db,f.mapping,token,100,{person:'Aquatopia'});
  assert.equal(one.kind==='verified'&&one.savedRounds?.payload,'{"own":1}');
  const foreign=await readCoachSession(f.db,f.mapping,token,100,{person:'VDK'});
  assert.equal(foreign.kind==='verified'&&foreign.savedRounds,null);
  f.sql.prepare('INSERT INTO coach_report_revisions VALUES (?,1)').run(secondary);
  const stale=await readCoachSession(f.db,f.mapping,token,100,{person:'神戸'});
  assert.equal(stale.kind==='verified'&&stale.savedRounds,null);
 }finally{f.close();}
});

test('saved round evidence SQL joins only the current snapshot of a valid owner session',async()=>{
 const f=await selfFixture();try{
  const token='c'.repeat(48),hash=await kpHash(token),user=f.mapping.accounts[0].discordUserId;
  f.sql.exec('CREATE TABLE IF NOT EXISTS kp_sessions(hash TEXT PRIMARY KEY,guild TEXT,user TEXT,expires INTEGER);CREATE TABLE IF NOT EXISTS kp_settings(key TEXT PRIMARY KEY,value TEXT);');
  for(const ddl of COACH_REPORT_SCHEMA.filter(sql=>/CREATE TABLE IF NOT EXISTS coach_report_(revisions|sections)|coach_round_detail_bod/.test(sql)))f.sql.exec(ddl);
  const insert=f.sql.prepare('INSERT INTO coach_report_sections VALUES (?,?,?,?,?,?,?)');
  const scope=JSON.stringify(['private-puuid-0-0','private-puuid-0-1']);
  insert.run(scope,COACH_REPORT_SECTIONS_VERSION,'[0,0]','{}','{}','{}','{"fullDiagnosis":{"ok":true}}');
  f.sql.prepare('INSERT INTO kp_sessions VALUES (?,?,?,-1)').run(hash,f.mapping.guildId,user);
  const raw:Array<{section_payload?:string|null}[]>=[],calls:string[]=[];
  const db={prepare(sql:string){calls.push(sql);return {bind(...args:unknown[]){return {async all(){
   const rows=f.sql.prepare(sql).all(...args as never[]);raw.push(rows);return {results:rows};
  }};}};}} as unknown as D1Database;
  const get=(person='神戸',bearer=token)=>readCoachSession(db,f.mapping,bearer,100,{person,kind:'round-detail'});
  const owned=await get();
  assert.equal(calls.length,1);
  assert.ok(owned.kind==='verified'&&owned.savedRoundDetail);
  assert.deepEqual(JSON.parse(owned.savedRoundDetail.body),{section:'round-detail',revision:'[0,0]',data:{fullDiagnosis:{ok:true}}});
  assert.equal((await get('神戸','d'.repeat(48))).kind,'unauthorized');
  assert.deepEqual(raw.at(-1),[]);
  for(const person of ['VDK','unknown']){
   const foreign=await get(person);
   assert.equal(foreign.kind==='verified'&&foreign.savedRoundDetail,null);
   assert.ok(raw.at(-1)?.every(r=>r.section_payload==null));
  }
  f.sql.prepare('UPDATE coach_round_detail_bodies SET body_version=0').run();
  await get();
  assert.ok(raw.at(-1)?.every(r=>r.section_payload==null));
  f.sql.prepare('UPDATE coach_round_detail_bodies SET body_version=1').run();
  f.sql.prepare('INSERT INTO coach_report_revisions VALUES (?,1)').run('private-puuid-0-1');
  const stale=await get();
  assert.equal(stale.kind==='verified'&&stale.savedRoundDetail,null);
  assert.ok(raw.at(-1)?.every(r=>r.section_payload==null));
  f.sql.prepare('UPDATE kp_sessions SET expires=100').run();
  assert.equal((await get()).kind,'unauthorized');
  assert.deepEqual(raw.at(-1),[]);
 }finally{f.close();}
});
