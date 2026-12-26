import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {URL as NodeURL} from 'node:url';
import {readFileSync,readdirSync} from 'node:fs';
import {flushKpDirectives,initializeKp,syncKpAccounts} from '../src/kp.ts';
import type {KpEnv,KpMapping} from '../src/kp.ts';
import {schemaFingerprint,schemaMark} from '../src/schema-marker.ts';
import {ensureFund} from '../src/crowdfund-store.ts';
import {ensureIchigeki} from '../src/ichigeki.ts';
import {ensureUniteRewards} from '../src/unite-rewards.ts';
import {ensureServerPveTables} from '../src/duel-pve-sessions.ts';
import {ensureDuelProgressionTables} from '../src/duel-progression-schema.ts';
import {claimDeathMatch,mayClaim,openReservations} from '../src/death-sessions.ts';
import {crownEvents} from '../src/racing-crowns.ts';
import {runValoCommand} from '../src/valo-queries.ts';
const guild='100000000000000100',[one,two,three]=['101','102','103'].map(n=>'100000000000000'+n);
const mapping:KpMapping={guildId:guild,accounts:[['One#JP1',one],['Two#JP1',two],['Three#JP1',three]].map(([riotId,discordUserId])=>({riotId,discordUserId}))};
async function fixture(ready=true){
 const sql=new DatabaseSync(':memory:'),asked:string[]=[];
 for(const file of readdirSync(new NodeURL('../migrations/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync(new NodeURL('../migrations/'+file,import.meta.url),'utf8'));
 class Query{
  text:string;values:unknown[];
  constructor(text:string,values:unknown[]=[]){this.text=text;this.values=values;}
  bind(...values:unknown[]){return new Query(this.text,values);}
  private go(){asked.push(this.text);return sql.prepare(this.text);}
  async first(){return this.go().get(...this.values as never[])??null;}
  async all(){return {results:this.go().all(...this.values as never[])};}
  run(){return {meta:{changes:Number(this.go().run(...this.values as never[]).changes)}};}
 }
 // Every call is a new isolate: the setup functions remember a binding, not a database.
 const isolate=():KpEnv=>({KP_BOOTSTRAP_PRIVATE_KEY:'fixture-key',DB:{prepare:(text:string)=>new Query(text),batch:async(queries:Query[])=>{
  sql.exec('BEGIN');try{const rows=queries.map(q=>q.run());sql.exec('COMMIT');return rows;}catch(error){sql.exec('ROLLBACK');throw error;}}} as unknown as D1Database});
 mapping.accounts.forEach((a,i)=>sql.prepare('INSERT INTO tracked_players VALUES(?,?,?,?)').run(a.riotId,'p-'+i,'ap',0));
 const env=isolate();if(ready){await initializeKp(env,mapping);await syncKpAccounts(env,mapping);}
 const during=async(job:()=>Promise<unknown>)=>{asked.length=0;await job();return [...asked];};
 return {sql,env,isolate,during};
}
const setups:Array<[string,(env:KpEnv)=>Promise<unknown>]>=[['crowdfund',ensureFund],['ichigeki',ensureIchigeki],['unite',ensureUniteRewards],['pve duels',ensureServerPveTables],['duel progress',ensureDuelProgressionTables]];
for(const [name,ensure] of setups)test(`${name}: only the first isolates look at sqlite_master, and every table, index and trigger is still there`,async()=>{
 const f=await fixture(),objects=()=>JSON.stringify(f.sql.prepare('SELECT type,name,sql FROM sqlite_master ORDER BY type,name').all());
 await ensure(f.isolate());await ensure(f.isolate());const made=objects();
 const later=await f.during(async()=>{await ensure(f.isolate());});
 assert.deepEqual(later.filter(q=>q.includes('sqlite_master')),[]);assert.equal(objects(),made);
});
test('a changed statement runs the setup again, and a failed setup is not remembered',async()=>{
 const f=await fixture(),a=['CREATE TABLE a(x)'],b=['CREATE TABLE a(x,y)'];
 assert.notEqual(schemaFingerprint(a),schemaFingerprint(b));assert.equal(schemaFingerprint(a),schemaFingerprint([...a]));
 let mark=await schemaMark(f.env,'t',a);assert.equal(mark.done,false);
 await assert.rejects(f.env.DB.batch([f.env.DB.prepare('INSERT INTO missing_table VALUES(1)'),...mark.record]));
 assert.equal((await schemaMark(f.env,'t',a)).done,false);
 mark=await schemaMark(f.env,'t',a);await f.env.DB.batch(mark.record);
 assert.equal((await schemaMark(f.isolate(),'t',a)).done,true);assert.equal((await schemaMark(f.isolate(),'t',b)).done,false);
});
test('without kp_settings nothing is skipped; another database error is never taken for "not set up yet"',async()=>{
 const f=await fixture(false);
 assert.deepEqual(await schemaMark(f.env,'t',['x']),{done:false,record:[]});
 const broken={DB:{prepare:()=>({bind:()=>({first:async()=>{throw Error('D1_ERROR: daily limit');}})})}} as unknown as KpEnv;
 await assert.rejects(schemaMark(broken,'t',['x']),/daily limit/);
});
test('directives: an idle minute does not read the history, and nothing that has to be posted is missed',async t=>{
 const f=await fixture(),sent:string[]=[];let status=204;
 t.mock.method(globalThis,'fetch',async(_url:unknown,init?:RequestInit)=>{if(status===204)sent.push(JSON.parse(String(init?.body)).content);return new Response(null,{status});});
 const flush=()=>flushKpDirectives({...f.isolate(),DISCORD_WEBHOOK_URL:'https://discord.com/api/webhooks/1/fixture'},mapping);
 const add=(id:string,target:string,state='active')=>f.sql.prepare("INSERT INTO kp_directives(id,guild,issuer,target,task,game,achievement,cost,at,status) VALUES(?,?,?,?,'competitive','valorant','',1000,?,?)").run(id,guild,one,target,Date.now()-30*3_600_000,state);
 const history=(asked:string[])=>asked.filter(q=>q.includes('kp_directive_deliveries')).length;
 await flush();assert.equal(history(await f.during(flush)),0,'nothing yet');
 add('d1',two);status=500;await flush();await flush();assert.equal(sent.length,0);
 status=204;await flush();assert.equal(sent.length,1,'a refused post is tried again');
 await flush();assert.equal(history(await f.during(flush)),0);assert.equal(sent.length,1);
 // Handed over to someone else, then completed, in two different minutes.
 f.sql.prepare("INSERT INTO kp_directive_transfers(directive_id,guild,issuer,old_target,new_target,at) VALUES('d1',?,?,?,?,?)").run(guild,one,two,three,Date.now());
 await flush();assert.equal(sent.length,2);assert.match(sent[1],new RegExp(three));await flush();
 f.sql.exec("UPDATE kp_directives SET status='completed' WHERE id='d1'");await flush();assert.equal(sent.length,3);assert.match(sent[2],/指令達成/);await flush();
 // Exempted before anyone looked: only the final state is posted, as before.
 add('d2',two);f.sql.exec("UPDATE kp_directives SET status='exempted' WHERE id='d2'");await flush();assert.equal(sent.length,4);assert.match(sent[3],/免除/);await flush();
 // Six at once: four a minute, and the rest is not forgotten.
 for(let i=0;i<6;i++)add('m'+i,two,'completed');
 await flush();assert.equal(sent.length,8);await flush();assert.equal(sent.length,10);await flush();
 assert.equal(history(await f.during(flush)),0);assert.equal(sent.length,10);
});
test('a used reservation costs no question for other matches, and the pre-check never disagrees with the database',async()=>{
 const f=await fixture(),now=Date.now(),H=3_600_000;
 const reserve=(riot:string,id:string,armed:number,match:string|null,cancelled:number|null=null,mode?:string)=>{
  f.sql.prepare('INSERT INTO death_unrated_sessions(riot_id,session_id,armed_at,expires_at,match_id,cancelled_at) VALUES(?,?,?,?,?,?)').run(riot,id,armed,armed+6*H,match,cancelled);
  if(mode)f.sql.prepare('INSERT INTO monitor_state(key,value) VALUES(?,?)').run('death_mode:'+id+':'+riot,mode);
 };
 reserve('One#JP1','used',now-50*H,'old');reserve('Two#JP1','open',now-2*H,null,null,'swiftplay');reserve('Three#JP1','gone',now-2*H,null,now);
 const open=await openReservations(f.env.DB);
 for(const riot of ['One#JP1','Two#JP1','Three#JP1'])for(const mode of ['unrated','swiftplay'] as const)for(const match of ['old','new'])for(const start of [now-3*H,now-H,now+5*H]){
  const may=mayClaim(open,riot,mode,match,start,start+H/2);
  f.sql.exec('SAVEPOINT look');const claimed=await claimDeathMatch(f.env.DB,riot,match,start,start+H/2,mode);f.sql.exec('ROLLBACK TO look');
  assert.equal(may,claimed,[riot,mode,match,start-now].join(' '));
 }
 const again=await f.during(()=>claimDeathMatch(f.env.DB,'One#JP1','old',now,now+1,'unrated'));
 assert.deepEqual(again.filter(q=>q.startsWith('UPDATE')),[],'an already bound match is not written again');
});
test('race names look at the last eleven results only after someone has played',async()=>{
 const f=await fixture(),now=Date.now();
 const add=(id:string,at:number)=>f.sql.prepare("INSERT INTO notifications(riot_id,match_id,message,ended_at,sent,mode,outcome) VALUES('One#JP1',?,'x',?,1,'competitive','loss')").run(id,at);
 const eleven=(asked:string[])=>asked.filter(q=>q.includes('LIMIT 11')).length;
 for(let i=0;i<3;i++)add('m'+i,now-(9-i)*3_600_000);
 assert.equal(eleven(await f.during(()=>crownEvents(f.env,mapping,now))),0);
 assert.equal(eleven(await f.during(()=>crownEvents(f.env,mapping,now-6*3_600_000))),1,'only the member who played');
});
test('/valo act finds the newest ACT of all players without reading everyone\'s history',async()=>{
 const f=await fixture(),add=(riot:string,id:string,at:number,act:string)=>f.sql.prepare("INSERT INTO notifications(riot_id,match_id,message,ended_at,sent,mode,act_id,act_name,outcome) VALUES(?,?,'x',?,1,'competitive',?,?,'win')").run(riot,id,at,act,'ACT '+act);
 add('One#JP1','a',1000,'old');add('Two#JP1','b',3000,'new');add('Three#JP1','c',2000,'old');add('One#JP1','d',3000,'old');
 const players=mapping.accounts.map(a=>({riotId:a.riotId,name:a.riotId.split('#')[0]}));let text='';
 const asked=await f.during(async()=>{text=await runValoCommand(f.env.DB,{data:{options:[{name:'act',type:1}]}} as never,players as never);});
 assert.match(text,/ACT old/,'the same end time is decided by the match id, as before');
 assert.ok(asked.filter(q=>q.includes('act_name')).every(q=>/riot_id=\?/.test(q)&&/LIMIT 1/.test(q)));
});
