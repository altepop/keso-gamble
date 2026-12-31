// KESO ARENA の支払い。金額・倍率・初勝利・仲間は、すべてここで決める。
// 画面は入場券と自分の状態だけを扱い、試合の開始と終了は対戦サーバーの署名つき通知だけを受け付ける。
import {ensureQuizKp} from './quiz-kp.ts';
import {kpHash,kpRandom,newKpState} from './kp.ts';
import type {KpEnv,KpMapping} from './kp.ts';
// @ts-expect-error The shared arena rules have no TypeScript declarations.
import {FIRST,basePay,payDay,rollBoost} from '../../../arena/shared/pay.js';
// @ts-expect-error The shared arena rules have no TypeScript declarations.
import {readRoster,applyScout,aimAt,recruit,costOf,ROAD} from '../../../arena/shared/roster.js';

interface Owner {guild:string;user:string}
interface Player {roster:string;mult:number}
interface Match {id:string;guild:string;user:string;kind:string;char:string|null;mult:number;outcome:string|null;amount:number;first:number;ended_at:number|null}
export const TICKET_MS=300000,SESSION_MS=43200000;
const OUTCOMES=['win','draw','lose','quit','idle','void'];
const initialized=new WeakMap<object,Promise<void>>();
export function ensureArenaKp(env:KpEnv):Promise<void>{
 const known=initialized.get(env.DB);if(known)return known;
 const job=Promise.resolve(env.DB.batch([
  env.DB.prepare(`CREATE TABLE IF NOT EXISTS kp_arena_sessions(hash TEXT PRIMARY KEY,guild TEXT NOT NULL,user TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('ticket','session')),expires INTEGER NOT NULL) WITHOUT ROWID`),
  env.DB.prepare('CREATE INDEX IF NOT EXISTS kp_arena_sessions_expires ON kp_arena_sessions(expires)'),
  // mult: 次に最後まで遊んだ試合へ掛かる倍率。0はまだ引いていない。
  env.DB.prepare(`CREATE TABLE IF NOT EXISTS kp_arena_players(guild TEXT NOT NULL,user TEXT NOT NULL,roster TEXT NOT NULL,mult INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(guild,user)) WITHOUT ROWID`),
  env.DB.prepare(`CREATE TABLE IF NOT EXISTS kp_arena_matches(id TEXT PRIMARY KEY,guild TEXT NOT NULL,user TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('play','league')),char TEXT,mult INTEGER NOT NULL CHECK(mult IN (1,10,100)),started_at INTEGER NOT NULL,outcome TEXT,ended_at INTEGER,amount INTEGER NOT NULL DEFAULT 0 CHECK(typeof(amount)='integer' AND amount>=0),first INTEGER NOT NULL DEFAULT 0 CHECK(first>=0),settle TEXT) WITHOUT ROWID`),
  env.DB.prepare('CREATE UNIQUE INDEX IF NOT EXISTS kp_arena_open ON kp_arena_matches(guild,user) WHERE outcome IS NULL'),
  // 終了が書かれた時に一度だけ入金する。初勝利は本人・日・キャラの台帳IDで重複を防ぐ。
  env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS kp_arena_apply AFTER UPDATE OF outcome ON kp_arena_matches WHEN OLD.outcome IS NULL AND NEW.outcome IS NOT NULL BEGIN
   INSERT INTO kp_ledger(id,guild,user,delta,kind,at) SELECT 'arena:'||NEW.id,NEW.guild,NEW.user,NEW.amount,'arena',NEW.ended_at WHERE NEW.amount>0;
   INSERT INTO kp_ledger(id,guild,user,delta,kind,at) SELECT 'arena-first:'||NEW.guild||':'||NEW.user||':'||strftime('%Y-%m-%d',NEW.ended_at/1000,'unixepoch')||':'||NEW.char,NEW.guild,NEW.user,NEW.first,'arena-first',NEW.ended_at WHERE NEW.first>0;
  END`)
 ])).then(()=>{});initialized.set(env.DB,job);job.catch(()=>initialized.delete(env.DB));return job;
}
function configuration(raw:string|undefined):{publicKey:string}|null{
 try{const c=JSON.parse(raw??'null');return c?.enabled===true&&typeof c.publicKey==='string'?c:null;}catch{return null;}
}
const bytes=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const parse=(p:Player|null)=>readRoster(p?JSON.parse(p.roster):{});
const player=(env:KpEnv,o:Owner)=>env.DB.prepare('SELECT roster,mult FROM kp_arena_players WHERE guild=? AND user=?').bind(o.guild,o.user).first<Player>();
const firstId=(o:Owner,day:string,char:string)=>`arena-first:${o.guild}:${o.user}:${day}:${char}`;
async function firsts(env:KpEnv,o:Owner,now:number):Promise<string[]>{
 const day=payDay(now),ids=(ROAD as string[]).map(c=>firstId(o,day,c));
 const rows=(await env.DB.prepare(`SELECT id FROM kp_ledger WHERE id IN (${ids.map(()=>'?').join(',')})`).bind(...ids).all<{id:string}>()).results;
 return rows.map(r=>r.id.slice(r.id.lastIndexOf(':')+1));
}
async function view(env:KpEnv,o:Owner,now:number){
 const [p,done,wallet]=await Promise.all([player(env,o),firsts(env,o,now),env.DB.prepare('SELECT balance FROM kp_wallets WHERE guild=? AND user=?').bind(o.guild,o.user).first<{balance:number}>()]);
 return {roster:parse(p),firsts:done,balance:wallet?.balance??0};
}
async function issue(env:KpEnv,o:Owner,kind:'ticket'|'session',now:number){
 const token=kpRandom();
 await env.DB.batch([
  env.DB.prepare('DELETE FROM kp_arena_sessions WHERE expires<?').bind(now),
  env.DB.prepare('INSERT INTO kp_arena_sessions VALUES(?,?,?,?,?)').bind(await kpHash(token),o.guild,o.user,kind,now+(kind==='ticket'?TICKET_MS:SESSION_MS))
 ]);return token;
}
const sessionOwner=async(env:KpEnv,mapping:KpMapping,token:unknown,now:number)=>typeof token==='string'&&/^[a-f0-9]{48}$/.test(token)?env.DB.prepare("SELECT guild,user FROM kp_arena_sessions WHERE hash=? AND kind='session' AND expires>? AND guild=?").bind(await kpHash(token),now,mapping.guildId).first<Owner>():null;
/** 口座と仲間の用意。入場した時だけ行い、試合ごとには繰り返さない。 */
const prepare=(env:KpEnv,{guild,user}:Owner)=>env.DB.batch([
 env.DB.prepare('INSERT OR IGNORE INTO kp_participants(guild,user) VALUES(?,?)').bind(guild,user),
 env.DB.prepare('INSERT OR IGNORE INTO kp_wallets(guild,user) VALUES(?,?)').bind(guild,user),
 env.DB.prepare('INSERT OR IGNORE INTO kp_state(guild,user,data) VALUES(?,?,?)').bind(guild,user,JSON.stringify(newKpState())),
 env.DB.prepare('INSERT OR IGNORE INTO kp_arena_players(guild,user,roster) VALUES(?,?,?)').bind(guild,user,JSON.stringify(readRoster({})))
]);
/** KESO PLAY に接続済みの本人へ、5分・1回限りの入場券を渡す。 */
export async function arenaTicket(env:KpEnv,owner:Owner,now=Date.now()){
 if(!configuration(env.KP_ARENA_CONFIG))return null;await ensureArenaKp(env);return {ticket:await issue(env,owner,'ticket',now)};
}
type Reply=(body:unknown,status?:number)=>Response;
async function text(request:Request){const t=await request.text();if(t.length>4096)throw Error('too large');return t;}
/** /api/kp/arena/ 以下のうち、KPの接続を使わないもの。 */
export async function arenaApi(request:Request,env:KpEnv,mapping:KpMapping,path:string,reply:Reply,now=Date.now()):Promise<Response>{
 const config=configuration(env.KP_ARENA_CONFIG);if(!config)return reply({error:'アリーナのKPは準備中です。'},503);
 if(request.method!=='POST')return reply({error:'Not found'},404);
 let raw='',body:Record<string,unknown>;try{raw=await text(request);body=JSON.parse(raw);if(!body||typeof body!=='object'||Array.isArray(body))throw Error();}catch{return reply({error:'入力が不正です。'},400);}
 await ensureQuizKp(env);await ensureArenaKp(env);const name=path.slice('/api/kp/arena/'.length);
 if(name==='session'){
  if(typeof body.ticket!=='string'||! /^[a-f0-9]{48}$/.test(body.ticket))return reply({error:'入場券を確認できません。'},400);
  const o=await env.DB.prepare("DELETE FROM kp_arena_sessions WHERE hash=? AND kind='ticket' AND expires>? AND guild=? RETURNING guild,user").bind(await kpHash(body.ticket),now,mapping.guildId).first<Owner>();
  if(!o)return reply({error:'入場券の期限が切れました。KESO PLAYからもう一度開いてください。'},401);
  await prepare(env,o);
  return reply({session:await issue(env,o,'session',now),...await view(env,o,now)});
 }
 if(name==='state'||name==='aim'){
  const o=await sessionOwner(env,mapping,body.session,now);if(!o)return reply({error:'KESO PLAYからもう一度開いてください。'},401);
  if(name==='aim'){
   if(typeof body.char!=='string'||!(ROAD as string[]).includes(body.char))return reply({error:'キャラを確認できません。'},400);
   for(let i=0;i<4;i++){
    const p=(await player(env,o))!,aimed=aimAt(parse(p),body.char),next=aimed.goal===body.char&&aimed.pt>=costOf(aimed)?recruit(aimed):aimed;
    const saved=await env.DB.prepare('UPDATE kp_arena_players SET roster=? WHERE guild=? AND user=? AND roster=?').bind(JSON.stringify(next),o.guild,o.user,p.roster).run();if(saved.meta.changes)break;
   }
  }
  return reply(await view(env,o,now));
 }
 if(name!=='start'&&name!=='finish')return reply({error:'Not found'},404);
 // ここから下は対戦サーバーだけ。
 const time=request.headers.get('X-Arena-Time')??'',signature=request.headers.get('X-Arena-Signature')??'';
 if(!/^\d{13}$/.test(time)||Math.abs(now-Number(time))>300000||! /^[A-Za-z0-9+/]{86}==$/.test(signature))return reply({error:'Unauthorized'},401);
 try{
  const key=await crypto.subtle.importKey('spki',bytes(config.publicKey),{name:'Ed25519'},false,['verify']);
  if(!await crypto.subtle.verify('Ed25519',key,bytes(signature),new TextEncoder().encode(`${time}.${name}.${raw}`)))return reply({error:'Unauthorized'},401);
 }catch{return reply({error:'Unauthorized'},401);}
 if(typeof body.id!=='string'||! /^[a-f0-9-]{36}$/.test(body.id))return reply({error:'Invalid match'},400);
 return name==='start'?start(env,mapping,body,reply,now):finish(env,mapping,body,reply,now);
}
async function start(env:KpEnv,mapping:KpMapping,body:Record<string,unknown>,reply:Reply,now:number){
 const o=await sessionOwner(env,mapping,body.session,now);if(!o)return reply({error:'session'},401);
 const kind=body.kind,char=body.char;if(kind!=='play'&&kind!=='league')return reply({error:'Invalid match'},400);
 const {guild,user}=o,at=[guild,user] as const;
 const known=await player(env,o);if(!known)return reply({error:'session'},401);
 const roster=parse(known);if(kind==='play'&&(typeof char!=='string'||!roster.open.includes(char)))return reply({error:'char'},409);
 const roll=rollBoost(crypto.getRandomValues(new Uint32Array(1))[0]!/2**32);
 // 前の試合が開いたままなら途中離脱として閉じる。倍率つきを投げたら、その倍率は消える。
 // 倍率なしの試合を投げても引き直しにはならないので、当たるまでやり直すことはできない。
 await env.DB.batch([
  env.DB.prepare('UPDATE kp_arena_players SET mult=0 WHERE guild=? AND user=? AND mult>1 AND EXISTS(SELECT 1 FROM kp_arena_matches m WHERE m.guild=? AND m.user=? AND m.outcome IS NULL AND m.id<>?)').bind(...at,...at,body.id),
  env.DB.prepare("UPDATE kp_arena_matches SET outcome='quit',ended_at=? WHERE guild=? AND user=? AND outcome IS NULL AND id<>?").bind(now,...at,body.id),
  env.DB.prepare('UPDATE kp_arena_players SET mult=? WHERE guild=? AND user=? AND mult=0').bind(roll,...at),
  env.DB.prepare('INSERT INTO kp_arena_matches(id,guild,user,kind,char,mult,started_at) SELECT ?,guild,user,?,?,mult,? FROM kp_arena_players WHERE guild=? AND user=? ON CONFLICT DO NOTHING').bind(body.id,kind,kind==='play'?char:null,now,...at)
 ]);
 const m=await env.DB.prepare('SELECT mult,guild,user FROM kp_arena_matches WHERE id=?').bind(body.id).first<Match>();
 if(!m||m.guild!==guild||m.user!==user)return reply({error:'Invalid match'},409);
 return reply({mult:m.mult,open:roster.open});
}
async function finish(env:KpEnv,mapping:KpMapping,body:Record<string,unknown>,reply:Reply,now:number){
 const outcome=body.outcome;if(typeof outcome!=='string'||!OUTCOMES.includes(outcome))return reply({error:'Invalid outcome'},400);
 const load=()=>env.DB.prepare('SELECT * FROM kp_arena_matches WHERE id=? AND guild=?').bind(body.id,mapping.guildId).first<Match>();
 let scout=null;
 for(let i=0;i<5;i++){
  const m=await load();if(!m)return reply({error:'Unknown match'},404);if(m.outcome!==null)break;
  const o={guild:m.guild,user:m.user},p=(await player(env,o))!,valid=['win','draw','lose'].includes(outcome),day=payDay(now);
  const step=m.kind==='play'&&valid?applyScout(parse(p),outcome):null,next=step?JSON.stringify(step.roster):p.roster;
  // 倍率は、最後まで遊んだ時と、倍率つきを投げた時に使い切る。サーバー都合の中止では残す。
  const spent=valid||outcome!=='void'&&m.mult>1?1:0,first=m.kind==='play'&&outcome==='win'?FIRST:0,mark=crypto.randomUUID();
  const [done]=await env.DB.batch([
   env.DB.prepare(`UPDATE kp_arena_matches SET outcome=?,ended_at=?,amount=?,settle=?,first=CASE WHEN ?>0 AND NOT EXISTS(SELECT 1 FROM kp_ledger WHERE id=?) THEN ? ELSE 0 END
    WHERE id=? AND outcome IS NULL AND EXISTS(SELECT 1 FROM kp_arena_players WHERE guild=? AND user=? AND roster=?)`).bind(outcome,now,basePay(outcome,m.mult),mark,first,firstId(o,day,m.char??''),first,m.id,m.guild,m.user,p.roster),
   env.DB.prepare('UPDATE kp_arena_players SET roster=?,mult=CASE WHEN ? THEN 0 ELSE mult END WHERE guild=? AND user=? AND roster=? AND EXISTS(SELECT 1 FROM kp_arena_matches WHERE id=? AND settle=?)').bind(next,spent,m.guild,m.user,p.roster,m.id,mark)
  ]);
  if(done?.meta.changes){scout=step?.change??null;break;}
 }
 const m=await load();if(!m||m.outcome===null)return reply({error:'Busy'},503);
 return reply({outcome:m.outcome,amount:m.amount,first:m.first,mult:m.mult,char:m.char,scout,...await view(env,{guild:m.guild,user:m.user},now)});
}
