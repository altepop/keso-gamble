import type {KpEnv} from './kp.ts';
import {enqueue,ensurePosts,earningsWebhook} from './racing-posts.ts';
// 鬼神卓の速報: rare moments only. A line for every hand would never be read.
interface End {number:number;round:number;honba:number;winner?:number;loser?:number|null;tsumo?:boolean;han?:number;yakuman?:number;yaku?:string[];total?:number;delta:number[]}
interface Frame {end?:End;view:{scores:number[];riichi?:unknown[];melds?:Array<Array<{type:string}>>}}
export interface TableSession {matchId:string;status:string;entry:number;scores?:number[];frames?:Frame[];habits?:Record<string,number>[];settlement?:{rank:number;net:number}}
export interface Headline {code:string;text:string;post:string}
const CPU=['','松本等しい','元ダイヤVDK','ゆうやギー'],HIGH_ENTRY=100_000;
const kp=(n:number)=>(n<0?'−':'+')+Math.abs(n).toLocaleString('ja-JP')+' KP';
const rankOf=(scores:number[])=>1+scores.filter((x,i)=>i&&x>scores[0]).length;
const where=(e:End)=>'東南'[Math.floor(e.round/4)]+'一二三四'[e.round%4]+'局'+(e.honba?e.honba+'本場':'');
export function tableHeadlines(s:TableSession,user:string):Headline[]{
 if(!/^\d{15,22}$/.test(user))return [];
 const out:Headline[]=[],ends=(s.frames??[]).filter((f):f is Frame&{end:End}=>!!f.end),who='<@'+user+'>';
 for(const {end:e} of ends){
  // Only hands the member won, or paid for alone.
  const mine=e.winner===0,paid=e.loser===0&&!!e.winner;
  if(!mine&&!paid)continue;
  const big=e.yakuman?(e.yakuman>1?e.yakuman+'倍役満':'役満')+' '+(e.yaku??[]).join('・'):(e.han??0)>=11?'三倍満':'';
  if(!big)continue;
  const text=mine?big+'を和了':CPU[e.winner!]+'に'+big+'を放銃';
  out.push({code:'hand'+e.number,text,post:[e.yakuman?'🀄 **【鬼神卓・役満速報】**':'🀄 **【鬼神卓・速報】**',who+' が '+where(e)+'で **'+text+'**（'+(mine?'+':'−')+Math.abs(e.delta[0]).toLocaleString('ja-JP')+'点）'].join('\n')});
 }
 if(s.status!=='finished'||!s.settlement||!s.scores)return out;
 const {rank,net}=s.settlement,last=ends.at(-1),before=last?rankOf(last.view.scores):rank,points=s.scores[0].toLocaleString('ja-JP')+'点';
 const comeback=rank===1&&before>1,broke=s.scores[0]<0,high=s.entry>=HIGH_ENTRY&&(rank===1||rank===4);
 if(!comeback&&!broke&&!high)return out;
 const text=comeback?'最終局で'+before+'位から逆転1位':broke?'持ち点がマイナスで終局':'';
 out.push({code:'end',text,post:['🀄 **【鬼神卓・'+(comeback?'大逆転':broke?'ハコ割れ':'高額卓')+'】**',
  who+' が '+(text?'**'+text+'**（'+points+'）':'**'+rank+'位**（'+points+'）'),
  '参加費 '+s.entry.toLocaleString('ja-JP')+' KP の卓・'+rank+'位 '+kp(net)].join('\n')});
 return out;
}
/** 身内の最高記録. A first record has nobody to beat and stays quiet. */
export const recordHeadline=(name:'points'|'streak',value:number,user:string):Headline=>{
 const text=name==='points'?'身内の最高打点を更新する'+value.toLocaleString('ja-JP')+'点':'身内の最高記録を更新する'+value+'連続1位';
 return {code:'record-'+name,text,post:'🀄 **【鬼神卓・記録更新】**\n<@'+user+'> が **'+text+'**'};
};
/** The member's own style, posted when they press the button. */
export async function postHabit(env:KpEnv,owner:{guild:string;user:string},text:string,now=Date.now()):Promise<boolean>{
 if(!earningsWebhook(env as Parameters<typeof earningsWebhook>[0]))return false;
 await ensurePosts(env);await enqueue(env,'mj-habit:'+owner.guild+':'+owner.user+':'+now,'🀄 <@'+owner.user+'> の'+text,now);
 return true;
}
const PREFIX='mj-news:',KEEP=24*3600_000;
const stamp=(at:number)=>String(at).padStart(14,'0');
// The post's own id carries time and member, so the home's ticker finds the latest ones by primary key alone.
export async function postTableNews(env:KpEnv,owner:{guild:string;user:string},s:TableSession,now=Date.now(),records:Headline[]=[]):Promise<number>{
 const news=[...tableHeadlines(s,owner.user),...records];
 if(!news.length||!earningsWebhook(env as Parameters<typeof earningsWebhook>[0]))return 0;
 await ensurePosts(env);
 for(const n of news)await enqueue(env,PREFIX+owner.guild+':'+stamp(now)+':'+owner.user+':'+n.code+(n.text?':'+n.text:''),n.post,now);
 return news.length;
}
export const LATEST_TABLE_NEWS='SELECT id FROM kp_posts WHERE id>=? AND id<? ORDER BY id DESC LIMIT 6';
const cache=new Map<string,{at:number;ids:string[]}>();
export async function latestTableNews(env:KpEnv,guild:string,names:Map<string,string>,now=Date.now()):Promise<Array<{id:string;name:string;text:string;time:number}>>{
 let hit=cache.get(guild);
 if(!hit||now-hit.at>=120_000||now<hit.at){
  const start=PREFIX+guild+':';
  const rows=(await env.DB.prepare(LATEST_TABLE_NEWS).bind(start+stamp(now-KEEP),start+'~').all<{id:string}>()).results;
  hit={at:now,ids:rows.map(r=>r.id)};cache.set(guild,hit);
 }
 return hit.ids.flatMap(id=>{const [,,at,user,code,...text]=id.split(':');return text.length?[{id:at+':'+user+':'+code,name:names.get(user)??'メンバー '+user.slice(-4),text:'鬼神卓で'+text.join(':'),time:Number(at)}]:[];}).slice(0,3);
}
