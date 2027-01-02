// KESO ARENA の支払い。金額・倍率・初勝利・仲間は、すべてここで決める。
// 画面は入場券と自分の状態だけを扱い、試合の開始と終了は対戦サーバーの署名つき通知だけを受け付ける。
import {ensureQuizKp} from './quiz-kp.ts';
import policy from '../arena-kp-policy.json' with {type:'json'};
import {kpHash,kpRandom,newKpState} from './kp.ts';
import {ensurePosts,enqueue,flushRacePosts} from './racing-posts.ts';
import type {PostEnv} from './racing-posts.ts';
import {deckFinish,deckState} from './deck-kp.ts';
import {queueDeckCall} from './deck-posts.ts';
import type {KpEnv,KpMapping} from './kp.ts';
// @ts-expect-error The shared arena rules have no TypeScript declarations.
import {DEBUT,FIRST,PAY,basePay,payDay,rollBoost} from '../../../arena/shared/pay.js';
// @ts-expect-error The shared arena rules have no TypeScript declarations.
import {readRoster,applyScout,aimAt,recruit,canRecruit,spin,ROAD} from '../../../arena/shared/roster.js';
// @ts-expect-error The shared arena rules have no TypeScript declarations.
import {RATE,GEM_MIN,GEM_MAX,SKINS,addGems,buySkin,wearSkin,wearing} from '../../../arena/shared/skins.js';
// @ts-expect-error The shared arena rules have no TypeScript declarations.
import {readBook,applyMatch,bestIn,rewardsFor} from '../../../arena/shared/trophies.js';
// @ts-expect-error The shared arena rules have no TypeScript declarations.
import {applyLevel} from '../../../arena/shared/level.js';
// @ts-expect-error The shared arena rules have no TypeScript declarations.
import {CHARS,MODES} from '../../../arena/shared/config.js';

interface Owner {guild:string;user:string}
interface Player {roster:string}
interface Match {id:string;guild:string;user:string;char:string;mult:number;outcome:string|null;amount:number;first:number;ended_at:number|null}
export const TICKET_MS=300000,SESSION_MS=43200000;
const OUTCOMES=['win','draw','lose','quit','idle','void'];
const initialized=new WeakMap<object,Promise<void>>();
export function ensureArenaKp(env:KpEnv):Promise<void>{
 const known=initialized.get(env.DB);if(known)return known;
 const job=Promise.resolve(env.DB.batch([
  env.DB.prepare(`CREATE TABLE IF NOT EXISTS kp_arena_sessions(hash TEXT PRIMARY KEY,guild TEXT NOT NULL,user TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('ticket','session')),expires INTEGER NOT NULL) WITHOUT ROWID`),
  env.DB.prepare('CREATE INDEX IF NOT EXISTS kp_arena_sessions_expires ON kp_arena_sessions(expires)'),
  env.DB.prepare(`CREATE TABLE IF NOT EXISTS kp_arena_players(guild TEXT NOT NULL,user TEXT NOT NULL,roster TEXT NOT NULL,PRIMARY KEY(guild,user)) WITHOUT ROWID`),
  env.DB.prepare(`CREATE TABLE IF NOT EXISTS kp_arena_matches(id TEXT PRIMARY KEY,guild TEXT NOT NULL,user TEXT NOT NULL,char TEXT NOT NULL,mult INTEGER NOT NULL CHECK(mult IN (1,10,100)),started_at INTEGER NOT NULL,outcome TEXT,ended_at INTEGER,amount INTEGER NOT NULL DEFAULT 0 CHECK(typeof(amount)='integer' AND amount>=0),first INTEGER NOT NULL DEFAULT 0 CHECK(first>=0),settle TEXT) WITHOUT ROWID`),
  env.DB.prepare('CREATE UNIQUE INDEX IF NOT EXISTS kp_arena_open ON kp_arena_matches(guild,user) WHERE outcome IS NULL'),
  // 終了が書かれた時に一度だけ入金する。初勝利は本人・日・キャラの台帳IDで重複を防ぐ。
  env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS kp_arena_apply AFTER UPDATE OF outcome ON kp_arena_matches WHEN OLD.outcome IS NULL AND NEW.outcome IS NOT NULL BEGIN
   INSERT INTO kp_ledger(id,guild,user,delta,kind,at) SELECT 'arena:'||NEW.id,NEW.guild,NEW.user,NEW.amount,'arena',NEW.ended_at WHERE NEW.amount>0;
   INSERT INTO kp_ledger(id,guild,user,delta,kind,at) SELECT 'arena-first:'||NEW.guild||':'||NEW.user||':'||strftime('%Y-%m-%d',NEW.ended_at/1000,'unixepoch')||':'||NEW.char,NEW.guild,NEW.user,NEW.first,'arena-first',NEW.ended_at WHERE NEW.first>0;
  END`)
 ])).then(()=>{});initialized.set(env.DB,job);job.catch(()=>initialized.delete(env.DB));return job;
}
interface Config {publicKey:string;salt:string}
/** 止める時は arena-kp-policy.json の enabled を false にする。salt は公開しない値から作る。KP_ARENA_CONFIG は練習用と試験用。 */
async function configuration(env:KpEnv):Promise<Config|null>{
 const secret=(env as {KP_BOOTSTRAP_PRIVATE_KEY?:string}).KP_BOOTSTRAP_PRIVATE_KEY;
 if(!env.KP_ARENA_CONFIG&&policy.enabled&&secret)return {publicKey:policy.publicKey,salt:await kpHash('arena-salt:'+secret)};
 try{const c=JSON.parse(env.KP_ARENA_CONFIG??'null');return c?.enabled===true&&typeof c.publicKey==='string'&&typeof c.salt==='string'&&c.salt.length>=16?c:null;}catch{return null;}
}
/** 倍率は試合ごとに1つ。同じ試合にいる全員が同じ倍率になる。salt はWorkerだけが知る値なので、外からは予想できない。 */
export async function boostOf(salt:string,match:string):Promise<number>{return rollBoost(parseInt((await kpHash(salt+':'+match)).slice(0,8),16)/2**32);}
const bytes=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const parse=(p:Player|null)=>{const r=readRoster(p?JSON.parse(p.roster):{});return {...r,book:readBook(r.book)};};
type Roster=ReturnType<typeof parse>;
/** 記録が読んだ時のままなら書き換える。競合したら読み直す。fn が同じものを返したら、何も書かずに終わる。 */
async function revise(env:KpEnv,o:Owner,fn:(r:Roster)=>Roster):Promise<'same'|'saved'|'busy'>{
 for(let i=0;i<4;i++){
  const p=(await player(env,o))!,r=parse(p),next=fn(r);if(next===r)return 'same';
  const saved=await env.DB.prepare('UPDATE kp_arena_players SET roster=? WHERE guild=? AND user=? AND roster=?').bind(JSON.stringify(next),o.guild,o.user,p.roster).run();if(saved.meta.changes)return 'saved';
 }return 'busy';
}
/** KPをケソ玉に替える。同じ印(op)の交換は、何度届いても1回だけ。 */
async function exchange(env:KpEnv,o:Owner,n:number,op:string,now:number):Promise<'done'|'poor'|'busy'>{
 const id=`arena-gem:${o.guild}:${o.user}:${op}`,cost=n*RATE;
 for(let i=0;i<4;i++){
  if(await env.DB.prepare('SELECT 1 FROM kp_ledger WHERE id=?').bind(id).first())return 'done';
  const wallet=await env.DB.prepare('SELECT balance FROM kp_wallets WHERE guild=? AND user=?').bind(o.guild,o.user).first<{balance:number}>();if((wallet?.balance??0)<cost)return 'poor';
  // gemOp は毎回違うので、新しい記録と一致する行があれば、この交換が書いたものだと分かる。
  const p=(await player(env,o))!,next=JSON.stringify({...addGems(parse(p),n),gemOp:op});
  const [saved]=await env.DB.batch([
   env.DB.prepare('UPDATE kp_arena_players SET roster=? WHERE guild=? AND user=? AND roster=? AND NOT EXISTS(SELECT 1 FROM kp_ledger WHERE id=?) AND EXISTS(SELECT 1 FROM kp_wallets WHERE guild=? AND user=? AND balance>=?)').bind(next,o.guild,o.user,p.roster,id,o.guild,o.user,cost),
   env.DB.prepare("INSERT INTO kp_ledger(id,guild,user,delta,kind,at) SELECT ?,?,?,?,'arena-gem',? WHERE NOT EXISTS(SELECT 1 FROM kp_ledger WHERE id=?) AND EXISTS(SELECT 1 FROM kp_arena_players WHERE guild=? AND user=? AND roster=?)").bind(id,o.guild,o.user,-cost,now,id,o.guild,o.user,next)
  ]);if(saved?.meta.changes)return 'done';
 }return 'busy';
}
const player=(env:KpEnv,o:Owner)=>env.DB.prepare('SELECT roster FROM kp_arena_players WHERE guild=? AND user=?').bind(o.guild,o.user).first<Player>();
const debutId=(o:Owner)=>`arena-debut:${o.guild}:${o.user}`;
/** はじめての勝ちのボーナスを、もう受け取ったか。 */
const debuted=async(env:KpEnv,o:Owner)=>!!await env.DB.prepare('SELECT 1 FROM kp_ledger WHERE id=?').bind(debutId(o)).first();
const firstId=(o:Owner,day:string,char:string)=>`arena-first:${o.guild}:${o.user}:${day}:${char}`;
async function firsts(env:KpEnv,o:Owner,now:number):Promise<string[]>{
 const day=payDay(now),ids=(ROAD as string[]).map(c=>firstId(o,day,c));
 const rows=(await env.DB.prepare(`SELECT id FROM kp_ledger WHERE id IN (${ids.map(()=>'?').join(',')})`).bind(...ids).all<{id:string}>()).results;
 return rows.map(r=>r.id.slice(r.id.lastIndexOf(':')+1));
}
async function view(env:KpEnv,o:Owner,now:number){
 const [fresh,p,done,wallet]=await Promise.all([debuted(env,o).then(x=>!x),player(env,o),firsts(env,o,now),env.DB.prepare('SELECT balance FROM kp_wallets WHERE guild=? AND user=?').bind(o.guild,o.user).first<{balance:number}>()]);
 return {roster:parse(p),firsts:done,balance:wallet?.balance??0,debutLeft:fresh?DEBUT:0};
}
/** KESO PLAYの入口に出す、本人がまだ取れるKP。今日の初勝利と、トロフィーのごほうびの残り。アリーナを止めている間や、読めない時はnull。 */
export async function arenaOffer(env:KpEnv,o:Owner,now=Date.now()):Promise<{debut:number;first:number;wins:number;prize:number}|null>{
 try{
  if(!await configuration(env))return null;await ensureArenaKp(env);const [p,done,had]=await Promise.all([player(env,o),firsts(env,o,now),debuted(env,o)]),r=parse(p);
  const prize=(ROAD as string[]).reduce((n,c)=>n+(rewardsFor(r.book[c]?bestIn(r.book[c]):0,Infinity) as {kp:number}[]).reduce((a,w)=>a+w.kp,0),0),wins=(r.open as string[]).filter(c=>!done.includes(c)).length;
  return {debut:had?0:DEBUT,first:wins*FIRST,wins,prize};
 }catch{console.warn('arena_offer_unavailable');return null;}
}
/** 速報に出すトロフィーのごほうびの下限。小さいものまで流すと、速報が埋まる。 */
const LOUD_PRIZE=10000;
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
 if(!await configuration(env))return null;await ensureArenaKp(env);return {ticket:await issue(env,owner,'ticket',now)};
}
type Reply=(body:unknown,status?:number)=>Response;
async function text(request:Request){const t=await request.text();if(t.length>4096)throw Error('too large');return t;}
/** /api/kp/arena/ 以下のうち、KPの接続を使わないもの。 */
export async function arenaApi(request:Request,env:KpEnv,mapping:KpMapping,path:string,reply:Reply,defer?:(job:Promise<void>)=>void,now=Date.now()):Promise<Response>{
 const config=await configuration(env);if(!config)return reply({error:'アリーナのKPは準備中です。'},503);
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
 if(name==='deckstate'){const o=await sessionOwner(env,mapping,body.session,now);return o?reply(await deckState(env,o,now)):reply({error:'KESO PLAYからもう一度開いてください。'},401);}
 if(['state','aim','spin','gem','skin','wear','team'].includes(name)){
  const o=await sessionOwner(env,mapping,body.session,now);if(!o)return reply({error:'KESO PLAYからもう一度開いてください。'},401);
  if(name==='aim'){
   if(typeof body.char!=='string'||!(ROAD as string[]).includes(body.char))return reply({error:'キャラを確認できません。'},400);
   for(let i=0;i<4;i++){
    const p=(await player(env,o))!,aimed=aimAt(parse(p),body.char),next=aimed.goal===body.char&&canRecruit(aimed)?recruit(aimed):aimed;
    const saved=await env.DB.prepare('UPDATE kp_arena_players SET roster=? WHERE guild=? AND user=? AND roster=?').bind(JSON.stringify(next),o.guild,o.user,p.roster).run();if(saved.meta.changes)break;
   }
  }
  const busy=()=>reply({error:'混み合っています。もう一度お試しください。'},503);
  // 直前に使った3人。次に開いた時、どの端末でも同じパーティーから始める。
  if(name==='team'){
   const t=body.trio;if(!Array.isArray(t)||t.length!==3||new Set(t).size!==3||!t.every(c=>typeof c==='string'&&(ROAD as string[]).includes(c)))return reply({error:'チームを確認できません。'},400);
   const r=await revise(env,o,q=>t.every(c=>q.open.includes(c))&&String((q as {team?:string[]}).team)!==String(t)?{...q,team:t} as Roster:q);return r==='busy'?busy():reply({ok:true});
  }
  if(name==='gem'){
   const n=body.n,op=body.op;if(typeof n!=='number'||!Number.isSafeInteger(n)||n<GEM_MIN||n>GEM_MAX||typeof op!=='string'||! /^[a-f0-9-]{36}$/.test(op))return reply({error:'交換する数を確認できません。'},400);
   const r=await exchange(env,o,n,op,now);if(r==='poor')return reply({error:'KPが足りません。'},409);if(r==='busy')return busy();
  }
  if(name==='skin'||name==='wear'){
   const char=body.char,skin=body.skin;if(typeof char!=='string'||!(ROAD as string[]).includes(char)||name==='wear'&&skin!==null&&!(SKINS as unknown[]).includes(skin))return reply({error:'スキンを確認できません。'},400);
   const r=await revise(env,o,q=>name==='skin'?buySkin(q,char):wearSkin(q,char,skin));if(r==='busy')return busy();
   if(r==='same')return reply({error:name==='skin'?'ケソ玉が足りないか、もう持っています。':'まだ持っていないスキンです。'},409);
  }
  let won=0;
  // ルーレットの乱数はWorkerが決める。記録が変わっていない時だけ書くので、同時に押してもコインは1回ずつ減る。
  if(name==='spin')for(let i=0;i<4;i++){
   const p=(await player(env,o))!,x=spin(parse(p),crypto.getRandomValues(new Uint32Array(1))[0]!/2**32);if(!x.won)return reply({error:'コインが足りません。'},409);
   const saved=await env.DB.prepare('UPDATE kp_arena_players SET roster=? WHERE guild=? AND user=? AND roster=?').bind(JSON.stringify(x.roster),o.guild,o.user,p.roster).run();if(saved.meta.changes){won=x.won;break;}
  }
  return reply({...await view(env,o,now),...(name==='spin'&&{won})});
 }
 if(name!=='start'&&name!=='finish'&&name!=='boost'&&name!=='look'&&name!=='enter'&&name!=='deck'&&name!=='deckcall')return reply({error:'Not found'},404);
 // ここから下は対戦サーバーだけ。
 const time=request.headers.get('X-Arena-Time')??'',signature=request.headers.get('X-Arena-Signature')??'';
 if(!/^\d{13}$/.test(time)||Math.abs(now-Number(time))>300000||! /^[A-Za-z0-9+/]{86}==$/.test(signature))return reply({error:'Unauthorized'},401);
 try{
  const key=await crypto.subtle.importKey('spki',bytes(config.publicKey),{name:'Ed25519'},false,['verify']);
  if(!await crypto.subtle.verify('Ed25519',key,bytes(signature),new TextEncoder().encode(`${time}.${name}.${raw}`)))return reply({error:'Unauthorized'},401);
 }catch{return reply({error:'Unauthorized'},401);}
 // アリーナがDiscordで確かめた本人の入場券。同じDiscordサーバーの人だけ。
 if(name==='enter')return body.guild===mapping.guildId&&typeof body.user==='string'&&/^\d{15,22}$/.test(body.user)?reply(await arenaTicket(env,{guild:mapping.guildId,user:body.user},now)):reply({error:'Invalid member'},400);
 // KPの付かない部屋でも、着ているスキンは見せられる。
 if(name==='look'){const o=await sessionOwner(env,mapping,body.session,now),p=o&&await player(env,o);return p?reply({wear:wearing(parse(p))}):reply({error:'session'},401);}
 if(typeof body.id!=='string'||! /^[a-f0-9-]{36}$/.test(body.id))return reply({error:'Invalid match'},400);
 // KESOMINION の募集。押した人がKPにつながっている時だけ投稿する。
 if(name==='deckcall'){
  const o=await sessionOwner(env,mapping,body.session,now);if(!o)return reply({error:'session'},401);if(!posting(env))return reply({posted:false});
  const r=await queueDeckCall(env,o.user,body,now);if('error' in r)return reply(r,400);
  if(r.posted){const job=flushRacePosts(env as PostEnv).then(()=>{},()=>console.warn('deck_post_pending'));if(defer)defer(job);else await job;}
  return reply(r);
 }
 if(name==='deck'){const r=await deckFinish(env,body,s=>sessionOwner(env,mapping,s,now),now);return reply(r,'error' in r?400:200);}
 return name==='start'?start(env,mapping,config,body,reply,now):name==='boost'?boost(env,mapping,body,reply,now,defer):finish(env,mapping,body,reply,now);
}
const yen=(n:number)=>n.toLocaleString('ja-JP');
const posting=(env:KpEnv)=>!!(env as PostEnv).KP_EARNINGS_WEBHOOK_URL;
/** 倍率が試合中に始まった瞬間の速報。倍率のない試合では呼ばれず、呼ばれても何も出さない。 */
async function boost(env:KpEnv,mapping:KpMapping,body:Record<string,unknown>,reply:Reply,now:number,defer?:(job:Promise<void>)=>void){
 const m=await env.DB.prepare('SELECT * FROM kp_arena_matches WHERE id=? AND guild=?').bind(body.id,mapping.guildId).first<Match>();
 if(!m||m.mult<=1||m.outcome!==null||!posting(env))return reply({posted:false});
 await ensurePosts(env);
 await enqueue(env,'arena-boost:'+m.id,`🚨 **速報** <@${m.user}> のKESO ARENAが、試合の途中で **${m.mult}倍マッチ** に突入！　勝てば **${yen(PAY.win*m.mult)} KP**`,now);
 const job=flushRacePosts(env as PostEnv).then(()=>{},()=>console.warn('arena_post_pending'));if(defer)defer(job);else await job;
 return reply({posted:true});
}
async function start(env:KpEnv,mapping:KpMapping,config:Config,body:Record<string,unknown>,reply:Reply,now:number){
 const o=await sessionOwner(env,mapping,body.session,now);if(!o)return reply({error:'session'},401);
 const char=body.char;
 const {guild,user}=o,at=[guild,user] as const;
 const known=await player(env,o);if(!known)return reply({error:'session'},401);
 const roster=parse(known);if(typeof char!=='string'||!roster.open.includes(char))return reply({error:'char'},409);
 if(typeof body.match!=='string'||! /^[a-f0-9-]{36}$/.test(body.match))return reply({error:'Invalid match'},400);
 const mult=await boostOf(config.salt,body.match);
 // 前の試合が開いたままなら途中離脱として閉じる。
 await env.DB.batch([
  env.DB.prepare("UPDATE kp_arena_matches SET outcome='quit',ended_at=? WHERE guild=? AND user=? AND outcome IS NULL AND id<>?").bind(now,...at,body.id),
  env.DB.prepare('INSERT INTO kp_arena_matches(id,guild,user,char,mult,started_at) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING').bind(body.id,...at,char,mult,now)
 ]);
 const m=await env.DB.prepare('SELECT mult,guild,user FROM kp_arena_matches WHERE id=?').bind(body.id).first<Match>();
 if(!m||m.guild!==guild||m.user!==user)return reply({error:'Invalid match'},409);
 return reply({mult:m.mult,open:roster.open,wear:wearing(roster)});
}
async function finish(env:KpEnv,mapping:KpMapping,body:Record<string,unknown>,reply:Reply,now:number){
 const outcome=body.outcome;if(typeof outcome!=='string'||!OUTCOMES.includes(outcome))return reply({error:'Invalid outcome'},400);
 const load=()=>env.DB.prepare('SELECT * FROM kp_arena_matches WHERE id=? AND guild=?').bind(body.id,mapping.guildId).first<Match>();
 // モードと相手の強さは、署名つきで対戦サーバーが知らせる。古いサーバーからの通知にはないので、その時はトロフィーを動かさない。
 const mode=typeof body.mode==='string'&&Object.hasOwn(MODES,body.mode)?body.mode:null,foe=typeof body.foe==='string'&&['human','easy','normal','hard'].includes(body.foe)?body.foe:null;
 let scout=null,trophy=null,level=null,bonus=0,prizes:{at:number;kp:number}[]=[];
 for(let i=0;i<5;i++){
  const m=await load();if(!m)return reply({error:'Unknown match'},404);if(m.outcome!==null)break;
  const o={guild:m.guild,user:m.user},p=(await player(env,o))!,valid=['win','draw','lose'].includes(outcome),day=payDay(now);
  const was=parse(p),step=valid?applyScout(was,outcome):null,grown=valid?applyLevel(step!.roster,outcome):null;
  // 途中でやめた試合は、負けとして数える。
  const cups=mode&&foe&&(valid||outcome==='quit')?applyMatch(was.book,m.char,mode,outcome==='quit'?'lose':outcome,foe):null;
  const won=cups?rewardsFor(bestIn(was.book[m.char]),bestIn(cups.book[m.char])) as {at:number;kp:number}[]:[];
  const debut=outcome==='win'&&!await debuted(env,o);
  const next=grown||cups?JSON.stringify({...(grown?.roster??was),...(cups&&{book:cups.book})}):p.roster;
  const first=outcome==='win'?FIRST:0,mark=crypto.randomUUID();
  const [done]=await env.DB.batch([
   env.DB.prepare(`UPDATE kp_arena_matches SET outcome=?,ended_at=?,amount=?,settle=?,first=CASE WHEN ?>0 AND NOT EXISTS(SELECT 1 FROM kp_ledger WHERE id=?) THEN ? ELSE 0 END
    WHERE id=? AND outcome IS NULL AND EXISTS(SELECT 1 FROM kp_arena_players WHERE guild=? AND user=? AND roster=?)`).bind(outcome,now,basePay(outcome,m.mult),mark,first,firstId(o,day,m.char),first,m.id,m.guild,m.user,p.roster),
   env.DB.prepare('UPDATE kp_arena_players SET roster=? WHERE guild=? AND user=? AND roster=? AND EXISTS(SELECT 1 FROM kp_arena_matches WHERE id=? AND settle=?)').bind(next,m.guild,m.user,p.roster,m.id,mark),
   ...(debut?[env.DB.prepare("INSERT INTO kp_ledger(id,guild,user,delta,kind,at) SELECT ?,?,?,?,'arena-debut',? WHERE NOT EXISTS(SELECT 1 FROM kp_ledger WHERE id=?) AND EXISTS(SELECT 1 FROM kp_arena_matches WHERE id=? AND settle=?)").bind(debutId(o),m.guild,m.user,DEBUT,now,debutId(o),m.id,mark)]:[]),
   ...won.map(w=>{const key=`arena-trophy:${m.guild}:${m.user}:${m.char}:${w.at}`;return env.DB.prepare("INSERT INTO kp_ledger(id,guild,user,delta,kind,at) SELECT ?,?,?,?,'arena-trophy',? WHERE NOT EXISTS(SELECT 1 FROM kp_ledger WHERE id=?) AND EXISTS(SELECT 1 FROM kp_arena_matches WHERE id=? AND settle=?)").bind(key,m.guild,m.user,w.kp,now,key,m.id,mark);})
  ]);
  if(done?.meta.changes){scout=step?.change??null;trophy=cups?.change??null;level=grown?.change??null;prizes=won;bonus=debut?DEBUT:0;
   if(m.mult>1&&valid&&posting(env))try{await ensurePosts(env);await enqueue(env,'arena-result:'+m.id,`${outcome==='win'?'🏆':'💥'} <@${m.user}> の${m.mult}倍マッチは **${outcome==='win'?'勝ち':outcome==='draw'?'引き分け':'負け'}**！　＋${yen(basePay(outcome,m.mult))} KP`,now);}catch{console.warn('arena_post_pending');}
   const loud=won.filter(w=>w.kp>=LOUD_PRIZE);
   if((debut||loud.length)&&posting(env))try{await ensurePosts(env);const name=CHARS[m.char as keyof typeof CHARS].name;
    if(debut)await enqueue(env,`arena-debut:${m.guild}:${m.user}`,`🎮 <@${m.user}> が **KESO ARENA** で${name}を使って勝利！　最初の1勝ボーナス **＋${yen(DEBUT)} KP**（1人1回）`,now);
    for(const w of loud)await enqueue(env,`arena-trophy:${m.guild}:${m.user}:${m.char}:${w.at}`,`🏅 <@${m.user}> の${name}がKESO ARENAのトロフィー **${w.at}** に到達！　ごほうび **＋${yen(w.kp)} KP**`,now);
   }catch{console.warn('arena_post_pending');}
   break;}
 }
 const m=await load();if(!m||m.outcome===null)return reply({error:'Busy'},503);
 return reply({outcome:m.outcome,amount:m.amount,first:m.first,mult:m.mult,char:m.char,scout,trophy,level,prizes,debut:bonus,...await view(env,{guild:m.guild,user:m.user},now)});
}
