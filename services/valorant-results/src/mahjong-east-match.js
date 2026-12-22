// Isolated Durable Object. Not publicly routable; the Worker resolves the owner from KP auth.
// No D1 call on normal moves or reads; D1 access is limited to escrow transitions.
import {createDurableEast} from './mahjong-east-durable.js';
import {createEastEscrow} from './mahjong-east-escrow.js';
import {boundCpu,requireReadyC3} from './mahjong-east-api.js';
import {ENTRY_OPTIONS,TERMS_VERSION} from '../../../js/mahjong-east/terms.js';
export class MahjongEastMatch{
 constructor(ctx,env){
  this.ctx=ctx;this.env=env;
  this.match=createDurableEast({storage:ctx.storage,escrow:createEastEscrow(env.DB),chooseCpu:boundCpu(env),ready:()=>requireReadyC3(env),canStart:()=>['durable-isolated','durable-live'].includes(env.KP_MAHJONG_EAST_MODE)});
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
   if(action==='get')return reply({session:await this.match.get(owner),entries:ENTRY_OPTIONS,terms:TERMS_VERSION,isolated:this.env.KP_MAHJONG_EAST_MODE==='durable-isolated',canStart:['durable-isolated','durable-live'].includes(this.env.KP_MAHJONG_EAST_MODE)});
   if(action!=='start'&&action!=='move')return reply({error:'invalid action'},400);
   const session=await this.match[action](owner,cmd);
   return reply({session});
  }catch(error){
   const message=String(error?.message??error);
   if(message==='new matches paused')return reply({error:'新規参加は停止中です。進行中の対局は再開できます。'},423);
   if(/operation conflict|active match|stale or invalid move/.test(message))return reply({error:'対局の状態を更新してください。'},409);
   if(/invalid start|invalid move/.test(message))return reply({error:'操作を確認してください。'},400);
   if(/owner mismatch|match unavailable/.test(message))return reply({error:'対局が見つかりません。'},404);
   return reply({error:'対局を処理できませんでした。同じ操作で再試行してください。'},503);
  }
 }
}
