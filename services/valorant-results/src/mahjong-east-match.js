// Isolated Durable Object. Not publicly routable; the Worker resolves the owner from KP auth.
// No D1 call on normal moves or reads; D1 access is limited to escrow transitions.
import {createDurableEast} from './mahjong-east-durable.js';
import {createEastEscrow} from './mahjong-east-escrow.js';
import {boundCpu,requireReadyC3} from './mahjong-east-api.js';
import {creditTableRelic} from './table-relic.ts';
import {readHabit,habitPost,HABIT_SHARE_MS} from '../../../js/mahjong-east/habit.js';
import {postHabit,postTableNews,recordHeadline} from './mahjong-news.ts';
import {addMove,newStats,pastMatches,takeRecord} from './mahjong-stats.ts';
import {ENTRY_OPTIONS,TERMS_VERSION} from '../../../js/mahjong-east/terms.js';
export class MahjongEastMatch{
 constructor(ctx,env){
  this.ctx=ctx;this.env=env;
  this.match=createDurableEast({storage:ctx.storage,escrow:createEastEscrow(env.DB),chooseCpu:boundCpu(env),ready:()=>requireReadyC3(env),canStart:()=>['durable-isolated','durable-live'].includes(env.KP_MAHJONG_EAST_MODE)});
 }
 // Relics on the settled result. The intent is stored when the last move finishes the match, so a failed credit is retried when the
 // table is opened again, and matches from before this existed are never touched.
 async relic(owner,session,finishing){
  if(session?.status!=='finished')return session;
  let saved=await this.ctx.storage.get('relic');
  if(saved?.matchId!==session.matchId){
   if(!finishing)return session;
   saved={matchId:session.matchId,at:Date.now(),bonus:null};await this.ctx.storage.put('relic',saved);
  }
  if(saved.bonus===null)try{
   saved={...saved,bonus:await creditTableRelic(this.env,owner,session.matchId,session.settlement.net,saved.at)};
   await this.ctx.storage.put('relic',saved);
  }catch{console.warn('mahjong_east_relic_pending');}
  return saved.bonus===null?session:{...session,relic:saved.bonus};
 }
 async stats(owner,except=''){
  return await this.ctx.storage.get('stats')??await pastMatches(this.env.DB,owner,except,newStats(Date.now()));
 }
 // Counted and told once per move, and never in the way of the game: the match is already saved when this runs.
 async record(owner,session,cmd){
  if(!session?.frames?.some(f=>f.end))return null;
  let saved=null;
  try{
   const key=session.matchId+':'+cmd.sequence,old=await this.stats(owner,session.matchId);
   if(old.last===key)return old;
   const {stats,bests}=addMove(old,session,key);
   await this.ctx.storage.put('stats',stats);saved=stats;
   const records=[];
   // Only a haneman or more, or three wins in a row, is worth comparing with the others.
   if(bests.points>=12000&&await takeRecord(this.env.DB,owner.guild,'points',bests.points,owner.user))records.push(recordHeadline('points',bests.points,owner.user));
   if(bests.streak>=3&&await takeRecord(this.env.DB,owner.guild,'streak',bests.streak,owner.user))records.push(recordHeadline('streak',bests.streak,owner.user));
   await postTableNews(this.env,owner,session,Date.now(),records);
  }catch{console.warn('mahjong_east_record_pending');}
  return saved;
 }
 async fetch(request){
  const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
  if(!['durable-isolated','durable-live','durable-drain'].includes(this.env.KP_MAHJONG_EAST_MODE)||request.method!=='POST'||new URL(request.url).pathname!=='/command')return reply({error:'not found'},404);
  try{
   const text=await request.text();if(text.length>4096)return reply({error:'invalid request'},400);
   const {owner,cmd}=JSON.parse(text);
   if(!/^\d{15,22}$/.test(owner?.guild)||!/^\d{15,22}$/.test(owner?.user)||!cmd||typeof cmd!=='object')return reply({error:'invalid owner'},400);
   const expected=this.env.MAHJONG_EAST_MATCH.idFromName(owner.guild+':'+owner.user);
   if(String(expected)!==String(this.ctx.id))return reply({error:'not found'},404);
   const action=cmd.action;
   if(action==='get'){
    const session=await this.relic(owner,await this.match.get(owner),false);
    let stats=await this.ctx.storage.get('stats');
    // Seeded between matches only: an open one is counted when it ends.
    if(!stats&&session&&session.status!=='playing')try{stats=await this.stats(owner);stats.last=session.matchId+':'+(session.seq-1);await this.ctx.storage.put('stats',stats);}catch{console.warn('mahjong_east_stats_pending');}
    return reply({session,...(stats?{stats}:{}),entries:ENTRY_OPTIONS,terms:TERMS_VERSION,isolated:this.env.KP_MAHJONG_EAST_MODE==='durable-isolated',canStart:['durable-isolated','durable-live'].includes(this.env.KP_MAHJONG_EAST_MODE)});
   }
   if(action==='share'){
    const habit=readHabit((await this.ctx.storage.get('stats'))?.habit),now=Date.now(),before=Number(await this.ctx.storage.get('shared')??0);
    if(!habit?.ready)return reply({error:'型が出るまで、もう少し打ってください。'},409);
    if(now-before<HABIT_SHARE_MS)return reply({error:'さっき投稿しました。10分あけてください。'},409);
    await this.ctx.storage.put('shared',now);
    const posted=await postHabit(this.env,owner,habitPost(habit),now).catch(()=>false);
    if(!posted){await this.ctx.storage.put('shared',before);return reply({error:'投稿できませんでした。少し待って押してください。'},503);}
    return reply({shared:true});
   }
   // For the operator's page only; the public API never forwards this action.
   if(action==='review'){
    const record=await this.match.record(owner).catch(()=>''),s=await this.ctx.storage.get('stats');
    return reply({stats:s??null,record});
   }
   if(action==='record')return reply({record:await this.match.record(owner)});
   if(action==='watch')return reply(await this.match.watch(owner,cmd));
   if(action!=='start'&&action!=='move')return reply({error:'invalid action'},400);
   const session=await this.relic(owner,await this.match[action](owner,cmd),action==='move');
   const stats=action==='move'?await this.record(owner,session,cmd):null;
   return reply({session,...(stats?{stats}:{})});
  }catch(error){
   const message=String(error?.message??error);
   if(message==='new matches paused')return reply({error:'新規参加は停止中です。進行中の対局は再開できます。'},423);
   if(/operation conflict|active match|stale or invalid move/.test(message))return reply({error:'対局の状態を更新してください。'},409);
   if(message==='no finished match')return reply({error:'対局が終わると、その牌譜をコピーできます。'},409);
   if(/invalid start|invalid move/.test(message))return reply({error:'操作を確認してください。'},400);
   if(/owner mismatch|match unavailable/.test(message))return reply({error:'対局が見つかりません。'},404);
   return reply({error:'対局を処理できませんでした。同じ操作で再試行してください。'},503);
  }
 }
}
