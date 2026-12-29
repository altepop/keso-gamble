import {createMiaiEastCpu,MIAI_MOVE_BUDGET_MS,MIAI_VERSION} from './mahjong-east-miai.js';
// Isolated prototype. Production deploy guard rejects this mode and binding.
// Authenticated owner comes only from kpApi. No client seed, rank, score, payout or checkpoint.
import {createEastSession} from './mahjong-east-session.js';
import {newEastSecret} from './mahjong-east-random.js';
import {createC3EastCpu} from './mahjong-east-c3.js';
import {c3Transport} from './mahjong-east-c3-transport.js';
import {ENTRY_OPTIONS,TERMS_VERSION} from '../../../js/mahjong-east/terms.js';
const identifier=v=>typeof v==='string'&&/^[A-Za-z0-9-]{16,80}$/.test(v);
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const C3_VERSION='c3-v1.0-observation-1';
const version=env=>env.EAST_C3_TEST_ONLY==='1'?C3_VERSION:MIAI_VERSION;
class ApiError extends Error{constructor(status,message){super(message);this.status=status;}}
const bad=()=>new ApiError(400,'麻雀の操作が不正です。');
const stale=()=>new ApiError(409,'対局の状態を更新してください。');
export const mahjongEastAvailable=env=>Boolean(c3Transport(env))&&(env.KP_MAHJONG_EAST_MODE==='isolated'||(['durable-isolated','durable-live','durable-drain'].includes(env.KP_MAHJONG_EAST_MODE)&&typeof env.MAHJONG_EAST_MATCH?.idFromName==='function'));
function exact(input,keys){if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==keys.length||keys.some(k=>!Object.hasOwn(input,k)))throw bad();}
async function command(request,durable=false){
 const reader=request.body?.getReader();if(!reader)throw bad();
 let text='',size=0;const decoder=new TextDecoder();
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048){await reader.cancel();throw new ApiError(413,'操作が大きすぎます。');}text+=decoder.decode(value,{stream:true});}}finally{reader.releaseLock();}
 let x;try{x=JSON.parse(text+decoder.decode());}catch{throw bad();}
 if(!identifier(x?.operationId))throw bad();
 if(x.action==='start'){
  exact(x,['action','operationId','entry','terms']);
  if(!ENTRY_OPTIONS.includes(x.entry)||x.terms!==TERMS_VERSION)throw bad();
  return {action:x.action,operationId:x.operationId,entry:x.entry,terms:x.terms};
 }
 if(['share','record'].includes(x.action)&&durable){exact(x,['action','operationId']);return {action:x.action,operationId:x.operationId};}
 if(x.action!=='move')throw bad();
 exact(x,['action','operationId','matchId','sequence','choice']);
 if(!(durable?typeof x.matchId==='string'&&/^[a-f0-9]{64}$/.test(x.matchId):uuid(x.matchId))||!Number.isSafeInteger(x.sequence)||x.sequence<0||!Number.isSafeInteger(x.choice)||x.choice<0||x.choice>200)throw bad();
 return {action:x.action,operationId:x.operationId,matchId:x.matchId,sequence:x.sequence,choice:x.choice};
}
// Reading the table, or following the move that is being played.
function reading(request){
 const p=new URL(request.url).searchParams,matchId=p.get('watch');
 if(matchId===null)return {action:'get'};
 const sequence=Number(p.get('seq')),have=Number(p.get('have'));
 if(!/^[a-f0-9]{64}$/.test(matchId)||!Number.isSafeInteger(sequence)||sequence<0||!Number.isSafeInteger(have)||have<0||have>400)throw bad();
 return {action:'watch',matchId,sequence,have};
}
async function hash(x){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(x)))),b=>b.toString(16).padStart(2,'0')).join('');}
export async function requireReadyC3(env){
 const unavailable=()=>new ApiError(503,'AIの準備ができていません。参加費は徴収されません。');
 try{
  const response=await c3Transport(env)('/health',{method:'GET',signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw unavailable();
  const body=await response.json();
  if(body?.ready!==true||body.version!==version(env))throw unavailable();
 }catch{throw unavailable();}
}
// Render's free plan stops a service after 15 minutes without traffic and needs about a minute to start it again.
// One readiness request every 10 minutes keeps Miai awake (up to 744 of the workspace's 750 free hours a month).
export const MIAI_WAKE_MINUTES=10;
export async function keepMiaiAwake(env,scheduledTime=Date.now()){
 if(Math.floor(scheduledTime/60000)%MIAI_WAKE_MINUTES!==6||!mahjongEastAvailable(env))return 'skipped';
 try{
  const response=await c3Transport(env)('/health',{method:'GET',signal:AbortSignal.timeout(25000)});
  await response.body?.cancel();
  if(response.ok)return 'awake';
  console.warn('miai_wake_status',response.status);
 }catch(error){console.warn('miai_wake_pending',String(error?.name??'Error'));}
 // The request itself starts a sleeping service, so the next one normally finds it ready.
 return 'waking';
}
export function boundCpu(env){
 const create=version(env)===MIAI_VERSION?createMiaiEastCpu:createC3EastCpu;
 return create(async (input,left=15000)=>{
  const response=await c3Transport(env)('/infer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),signal:AbortSignal.timeout(Math.max(1,left))});
  if(!response.ok)throw Error('AI unavailable');
  const result=await response.json();
  if(result.version!==version(env))throw Error('AI version mismatch');
  return result.result;
 },{budget:MIAI_MOVE_BUDGET_MS});
}
/** The operator's look at a member's table: numbers and the latest finished match, never an open one. */
export async function reviewTable(env,guild,user){
 const stub=env.MAHJONG_EAST_MATCH.get(env.MAHJONG_EAST_MATCH.idFromName(guild+':'+user));
 const r=await stub.fetch('https://mahjong-east-match.internal/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({owner:{guild,user},cmd:{action:'review'}})});
 if(!r.ok)throw Error('review unavailable');
 return await r.json();
}
export async function mahjongEastApi(request,env,owner,reply,{chooseCpu,now=Date.now()}={}){
 try{
  if(!mahjongEastAvailable(env))return reply({error:'麻雀の正式卓は準備中です。'},404);
  if(['durable-isolated','durable-live','durable-drain'].includes(env.KP_MAHJONG_EAST_MODE)){
   if(request.method!=='GET'&&request.method!=='POST')throw new ApiError(405,'操作できません。');
   const cmd=request.method==='GET'?reading(request):await command(request,true);
   const stub=env.MAHJONG_EAST_MATCH.get(env.MAHJONG_EAST_MATCH.idFromName(owner.guild+':'+owner.user));
   const response=await stub.fetch('https://mahjong-east-match.internal/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({owner,cmd})});
   return reply(await response.json(),response.status);
  }
  const db=env.DB,{guild,user}=owner;
  const load=matchId=>db.prepare('SELECT m.id,m.status,m.entry,m.payout,p.seq,p.checkpoint,p.response FROM mahjong_east_matches m JOIN mahjong_east_progress p ON p.match_id=m.id AND p.guild=m.guild AND p.user=m.user WHERE m.guild=? AND m.user=? '+(matchId?'AND m.id=?':"AND m.status='open'")).bind(guild,user,...(matchId?[matchId]:[])).first();
  if(request.method==='GET'){
   const params=new URL(request.url).searchParams,matchId=params.get('matchId');
   if(matchId!==null&&!uuid(matchId))throw bad();
   const row=await load(matchId);
   if(!row&&matchId)throw new ApiError(404,'対局が見つかりません。');
   const session=row?(row.status==='refunded'?{matchId:row.id,status:'refunded',entry:row.entry,payout:row.payout}:JSON.parse(row.response).session):null;
   return reply({session,entries:ENTRY_OPTIONS,terms:TERMS_VERSION,isolated:true});
  }
  if(request.method!=='POST')throw new ApiError(405,'操作できません。');
  const cmd=await command(request),requestHash=await hash(cmd);
  const receipt=()=>db.prepare('SELECT request_hash,response FROM mahjong_east_commands WHERE guild=? AND user=? AND id=?').bind(guild,user,cmd.operationId).first();
  const replay=row=>{if(row.request_hash!==requestHash)throw stale();return reply(JSON.parse(row.response));};
  const existing=await receipt();if(existing)return replay(existing);
  const cpu=chooseCpu??boundCpu(env);
  let session,matchId,expectedSeq=0;
  if(cmd.action==='start'){
   if(await load(null))throw stale();
   // East 1 starts with the human dealer: without preflight no model call happens before escrow.
   if(!chooseCpu)await requireReadyC3(env);
   matchId=crypto.randomUUID();
   const seed=newEastSecret();
   session=await createEastSession({seed,entry:cmd.entry,chooseCpu:cpu});
  }else{
   matchId=cmd.matchId;
   const row=await load(matchId);
   if(!row)throw new ApiError(404,'対局が見つかりません。');
   if(row.status!=='open'||row.seq!==cmd.sequence)throw stale();
   const checkpoint=JSON.parse(row.checkpoint);
   session=await createEastSession({seed:checkpoint.seed,entry:row.entry,checkpoint,chooseCpu:cpu});
   if(!session.snapshot().choices?.[cmd.choice])throw bad();
   expectedSeq=row.seq;
   await session.move({sequence:cmd.sequence,choice:cmd.choice});
  }
  const snap=session.snapshot(),checkpoint=session.exportCheckpoint();
  const result={session:{matchId,...snap}};
  const rank=snap.status==='finished'?snap.settlement.rank:null;
  try{
   await db.prepare('INSERT INTO mahjong_east_commands(terms,guild,user,id,match_id,action,expected_seq,entry,rank,request_hash,checkpoint,response,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(TERMS_VERSION,guild,user,cmd.operationId,matchId,cmd.action,expectedSeq,snap.entry,rank,requestHash,JSON.stringify(checkpoint),JSON.stringify(result),now).run();
  }catch(error){
   const committed=await receipt();if(committed)return replay(committed);
   const msg=String(error?.message??error);
   if(/mahjong stale move|mahjong_east_matches.guild|mahjong debt|CHECK constraint failed/.test(msg))throw stale();
   throw error;
  }
  return reply(result);
 }catch(error){
  if(error instanceof ApiError)return reply({error:error.message},error.status);
  return reply({error:'麻雀を処理できませんでした。対局の状態を再取得してください。'},503);
 }
}
