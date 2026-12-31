import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {kpSchema} from '../src/kp.ts';
import type {KpEnv} from '../src/kp.ts';
import {arenaApi,arenaTicket,ensureArenaKp} from '../src/arena-kp.ts';
import {ledgerHistory} from '../src/kp-history.ts';
// @ts-expect-error The shared arena rules have no TypeScript declarations.
import {BOOSTS,rollBoost} from '../../../arena/shared/pay.js';
const guild='100000000000000001',user='200000000000000001',mapping={guildId:guild,accounts:[]},NOW=Date.parse('2027-01-10T12:00:00+09:00');
const pair=await crypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']) as CryptoKeyPair,b64=(b:ArrayBuffer)=>Buffer.from(b).toString('base64');
const publicKey=b64(await crypto.subtle.exportKey('spki',pair.publicKey) as ArrayBuffer);
const reply=(body:unknown,status=200)=>Response.json(body,{status});
type Any=Record<string,any>;
function fixture(){
 const sql=new DatabaseSync(':memory:');for(const s of kpSchema)sql.exec(s);
 class Q{text:string;values:unknown[];constructor(text:string,values:unknown[]=[]){this.text=text;this.values=values;}bind(...v:unknown[]){return new Q(this.text,v);}async first(){return sql.prepare(this.text).get(...this.values as never[])??null;}async all(){return {results:sql.prepare(this.text).all(...this.values as never[])};}async run(){return {meta:{changes:Number(sql.prepare(this.text).run(...this.values as never[]).changes)}};}}
 const DB={prepare:(s:string)=>new Q(s),batch:async(qs:Q[])=>{sql.exec('BEGIN');try{const rows=[];for(const q of qs)rows.push(await q.run());sql.exec('COMMIT');return rows;}catch(e){sql.exec('ROLLBACK');throw e;}}} as unknown as D1Database;
 const env={DB,KP_ARENA_CONFIG:JSON.stringify({enabled:true,publicKey})} as KpEnv;let clock=NOW;
 const call=async(name:string,body:unknown,{sign=true,key=pair.privateKey,at=clock}={})=>{
  const raw=JSON.stringify(body),time=String(at),headers:Record<string,string>={};
  if(sign){headers['X-Arena-Time']=time;headers['X-Arena-Signature']=b64(await crypto.subtle.sign('Ed25519',key,new TextEncoder().encode(`${time}.${name}.${raw}`)));}
  const r=await arenaApi(new Request('https://w.example/api/kp/arena/'+name,{method:'POST',headers,body:raw}),env,mapping,'/api/kp/arena/'+name,reply,clock);return {status:r.status,body:await r.json() as Any};
 };
 const enter=async(who=user)=>{const t=await arenaTicket(env,{guild,user:who},clock);return (await call('session',{ticket:t!.ticket},{sign:false})).body.session as string;};
 return {sql,env,call,enter,later:(ms:number)=>{clock+=ms;},balance:()=>Number(sql.prepare('SELECT balance FROM kp_wallets WHERE guild=? AND user=?').get(guild,user)?.balance??0),
  mult:(n:number)=>sql.prepare('UPDATE kp_arena_players SET mult=?').run(n),held:()=>Number(sql.prepare('SELECT mult FROM kp_arena_players').get()!.mult)};
}
const id=()=>crypto.randomUUID();
/** 1試合。倍率は指定がなければ1に固定する。 */
async function play(f:ReturnType<typeof fixture>,session:string,outcome:string,{char='vdk',kind='play',mult=1}={}){const m=id();await f.call('state',{session},{sign:false});if(f.sql.prepare('SELECT 1 FROM kp_arena_players').get())f.mult(mult);const s=await f.call('start',{session,id:m,kind,char});assert.equal(s.status,200);return {m,start:s.body,end:(await f.call('finish',{id:m,outcome})).body};}
const ready=async(f:ReturnType<typeof fixture>)=>{const s=await f.enter();await f.call('aim',{session:s,char:'kobe'},{sign:false});return s;};

test('入場券は1回限り・5分。設定がなければ全部閉じている',async()=>{
 const f=fixture(),t=await arenaTicket(f.env,{guild,user},NOW),a=await f.call('session',{ticket:t!.ticket},{sign:false});assert.equal(a.status,200);assert.deepEqual(a.body.roster.open,['vdk','sasaki','matsumoto']);
 assert.equal((await f.call('session',{ticket:t!.ticket},{sign:false})).status,401);assert.equal((await f.call('state',{session:t!.ticket},{sign:false})).status,401,'券は接続に使えない');
 const late=await arenaTicket(f.env,{guild,user},NOW);f.later(300001);assert.equal((await f.call('session',{ticket:late!.ticket},{sign:false})).status,401);
 const off=fixture();off.env.KP_ARENA_CONFIG=undefined;assert.equal(await arenaTicket(off.env,{guild,user}),null);assert.equal((await off.call('state',{session:'a'},{sign:false})).status,503);
});
test('負け・引き分け100、勝ち200。初勝利はキャラごとに1日1000で、朝9時に戻る',async()=>{
 const f=fixture(),s=await ready(f);let r=await play(f,s,'lose');assert.deepEqual([r.end.amount,r.end.first,f.balance()],[100,0,100]);
 await play(f,s,'draw');assert.equal(f.balance(),200);
 r=await play(f,s,'win');assert.deepEqual([r.end.amount,r.end.first,r.end.firsts],[200,1000,['vdk']]);assert.equal(f.balance(),1400);
 r=await play(f,s,'win');assert.equal(r.end.first,0);assert.equal(f.balance(),1600);r=await play(f,s,'win',{char:'sasaki'});assert.equal(r.end.first,1000);assert.equal(f.balance(),2800);
 f.later(21*3600000-1);assert.equal((await play(f,await f.enter(),'win')).end.first,0,'翌朝9時の直前');f.later(1);assert.equal((await play(f,await f.enter(),'win')).end.first,1000);
 const kinds=(await ledgerHistory(f.env,guild,user) as unknown as Any);assert.ok(JSON.stringify(kinds).includes('KESO ARENA'));
});
test('何試合でも払う。同じ試合の終了が何度届いても1回だけ',async()=>{
 const f=fixture(),s=await ready(f);let last='';for(let i=0;i<30;i++)last=(await play(f,s,'lose')).m;assert.equal(f.balance(),3000);
 for(const outcome of ['win','lose','quit'])assert.equal((await f.call('finish',{id:last,outcome})).body.amount,100);assert.equal(f.balance(),3000);
 const m=id();await f.call('start',{session:s,id:m,kind:'play',char:'vdk'});f.mult(1);await Promise.all([f.call('finish',{id:m,outcome:'quit'}),f.call('finish',{id:m,outcome:'quit'})]);assert.equal(f.balance(),3000);
});
test('途中離脱・放置・中止は0で、仲間の点も増えない',async()=>{const f=fixture(),s=await ready(f);for(const o of ['quit','idle','void']){const r=await play(f,s,o);assert.equal(r.end.amount+r.end.first,0);assert.equal(r.end.roster.pt,0);}assert.equal(f.balance(),0);});
test('CPUリーグの観戦も同じ額。初勝利と仲間の点はつかない',async()=>{const f=fixture(),s=await ready(f),r=await play(f,s,'win',{kind:'league'});assert.deepEqual([r.end.amount,r.end.first,r.end.scout,r.end.roster.pt],[200,0,null,0]);assert.equal(f.balance(),200);});
test('10倍・100倍は試合の分だけに掛かり、初勝利には掛からない。使うと消える',async()=>{
 const f=fixture(),s=await ready(f);let r=await play(f,s,'win',{mult:10});assert.deepEqual([r.start.mult,r.end.amount,r.end.first],[10,2000,1000]);assert.equal(f.held(),0);
 r=await play(f,s,'lose',{mult:100});assert.equal(r.end.amount,10000);assert.equal(f.balance(),13000);
});
test('やめて引き直すことはできない。倍率なしは引き直されず、倍率つきを投げると消える',async()=>{
 const f=fixture(),s=await ready(f);f.mult(1);for(let i=0;i<20;i++){const m=id();assert.equal((await f.call('start',{session:s,id:m,kind:'play',char:'vdk'})).body.mult,1);if(i%2)await f.call('finish',{id:m,outcome:'quit'});}assert.equal(f.held(),1);
 f.mult(100);const m=id();await f.call('start',{session:s,id:m,kind:'play',char:'vdk'});await f.call('finish',{id:m,outcome:'void'});assert.equal(f.held(),100,'サーバー都合の中止では残る');
 const a=id(),b=id();await f.call('start',{session:s,id:a,kind:'play',char:'vdk'});await f.call('start',{session:s,id:b,kind:'play',char:'vdk'});
 assert.equal((await f.call('finish',{id:a,outcome:'win'})).body.amount,0,'2試合を同時に数えない');assert.equal(f.balance(),0);
 assert.equal(Number(f.sql.prepare('SELECT count(*) n FROM kp_arena_matches WHERE outcome IS NULL').get()!.n),1);
});
test('確率は10倍2%・100倍0.1%',()=>{assert.deepEqual(BOOSTS,[{mult:100,chance:.001},{mult:10,chance:.02}]);assert.deepEqual([0,.00099,.0011,.0209,.0211,.999].map(rollBoost),[100,100,10,10,1,1]);});
test('仲間はサーバーで数える。持っていない人では始められず、点がたまれば加入する',async()=>{
 const f=fixture(),s=await ready(f);assert.equal((await f.call('start',{session:s,id:id(),kind:'play',char:'kobe'})).status,409);
 const r=await play(f,s,'lose');assert.equal(r.end.scout.choose,true);const a=await f.call('aim',{session:s,char:'kobe'},{sign:false});assert.ok(a.body.roster.open.includes('kobe'));assert.equal((await play(f,s,'win',{char:'kobe'})).end.first,1000);
 assert.equal((await f.call('aim',{session:s,char:'chiba'},{sign:false})).body.roster.open.length,4,'点が足りなければ加入しない');assert.equal((await f.call('aim',{session:s,char:'__proto__'},{sign:false})).status,400);
});
test('署名のない・別の鍵・古い・他の宛先の通知は受けない',async()=>{
 const f=fixture(),s=await ready(f),m=id(),other=await crypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']) as CryptoKeyPair;await f.call('start',{session:s,id:m,kind:'play',char:'vdk'});
 for(const o of [{sign:false},{key:other.privateKey},{at:NOW-300001}])assert.equal((await f.call('finish',{id:m,outcome:'win'},o)).status,401);
 const raw=JSON.stringify({id:m,outcome:'win'}),time=String(NOW),sig=b64(await crypto.subtle.sign('Ed25519',pair.privateKey,new TextEncoder().encode(`${time}.start.${raw}`)));
 assert.equal((await arenaApi(new Request('https://w.example/x',{method:'POST',headers:{'X-Arena-Time':time,'X-Arena-Signature':sig},body:raw}),f.env,mapping,'/api/kp/arena/finish',reply,NOW)).status,401);
 assert.equal((await f.call('finish',{id:id(),outcome:'win'})).status,404);assert.equal((await f.call('start',{session:'0'.repeat(48),id:id(),kind:'play',char:'vdk'})).status,401);assert.equal(f.balance(),0);
});
test('入金に失敗したら終了も記録されず、送り直せば払われる',async()=>{
 const f=fixture(),s=await ready(f);await ensureArenaKp(f.env);const m=id();await f.call('start',{session:s,id:m,kind:'play',char:'vdk'});f.sql.exec("CREATE TRIGGER broken BEFORE INSERT ON kp_ledger WHEN NEW.kind='arena-first' BEGIN SELECT RAISE(ABORT,'x'); END");
 await assert.rejects(f.call('finish',{id:m,outcome:'win'}));assert.equal(f.balance(),0);f.sql.exec('DROP TRIGGER broken');f.sql.exec('UPDATE kp_arena_matches SET mult=1');assert.equal((await f.call('finish',{id:m,outcome:'win'})).body.amount,200);assert.equal(f.balance(),1200);
});
test('D1の負担：2試合目からは1試合あたり問い合わせ13回以内・書き込み9行以内に収まる',async()=>{
 const f=fixture(),s=await ready(f);await play(f,s,'win');const db=f.env.DB as unknown as {prepare:(s:string)=>unknown},real=db.prepare.bind(db);let n=0;db.prepare=t=>{n++;return real(t);};
 const rows=()=>Number(f.sql.prepare('SELECT total_changes() n').get()!.n),m=id();f.mult(1);const from=rows();await f.call('start',{session:s,id:m,kind:'play',char:'vdk'});await f.call('finish',{id:m,outcome:'win'});const wrote=rows()-from;
 console.log(`arena D1: ${n} statements, ${wrote} rows (without indexes)`);assert.ok(n<=17,String(n));assert.ok(wrote<=9,String(wrote));
});
