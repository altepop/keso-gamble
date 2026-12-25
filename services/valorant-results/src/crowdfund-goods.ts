import type {KpEnv} from './kp.ts';
import {ensureKpMatchRewardIndex,kpMatchNet} from './kp.ts';
import {ensureFund,mayorOf} from './crowdfund-store.ts';
import {ensureCrowns,nextCrownSlot} from './racing-crowns.ts';
import {earningsWebhook,enqueue,ensurePosts} from './racing-posts.ts';
// The original goods of /kurafan. They read settled VALORANT matches and add their own ledger row and post,
// so the usual result messages and the amounts in them stay as they are.
export const DOLL_MIN=1_000,DOLL_MAX=20_000,CRY_DAILY=3,SPONSOR_RACES=7;
const DAY=86_400_000,JST=9*3_600_000;
const kp=(n:number)=>n.toLocaleString('ja-JP')+' KP';
/** A member's own words in a post: one line, no mention, link or markdown. */
export function fundText(value:unknown,max=30){
 const text=String(value??'').normalize('NFKC').trim();
 if(text.length<1||text.length>max||/[\u0000-\u001f\u200b-\u200f\u2028-\u202e@#`*_~<>|\\]/.test(text)||/https?:|www\.|discord\.gg/i.test(text))throw Error(`文は1〜${max}文字で、記号やURLは使えません。`);
 return text;
}
const SOURCES=['関係者「たまたまでは」','近所の人「いつかやると思ってました」','本人「記憶にございません」','専門家「前例がない」','街の声「知ってた」','編集部「裏は取れていません」'];
export function newsPost(from:string,news:{to:string;text:string},id:string){
 let n=0;for(const c of id)n=(n*31+c.charCodeAt(0))>>>0;
 return ['📰 **【ケソタウン号外】**',`**<@${news.to}>、${news.text}**`,SOURCES[n%SOURCES.length],`-# 発行：<@${from}>`].join('\n');
}
interface Effect {id:string;user:string;kind:'doll'|'gold'|'cry'|'cryx'|'sponsor'|'mayor';text:string|null;armed_at:number;until:number|null;since:number;day:number;count:number}
const today=(at:number)=>Math.floor((at+JST)/DAY);
/** Every minute, after matches are credited. Only matches that ended after the item was put on count. */
export async function runFundGoods(env:KpEnv&{KP_EARNINGS_WEBHOOK_URL?:string},guild:string,now=Date.now()){
 await ensureFund(env);
 // A match is credited some minutes after it ended, so a finished week is watched a little longer.
 const effects=(await env.DB.prepare("SELECT id,user,kind,text,armed_at,until,since,day,count FROM kp_fund_effects WHERE guild=? AND spent_at IS NULL AND kind!='mayor' AND (until IS NULL OR until>?) ORDER BY kind='doll',armed_at,id").bind(guild,now-6*3_600_000).all<Effect>()).results;
 if(!effects.length)return;
 await ensureKpMatchRewardIndex(env);
 const posts=Boolean(earningsWebhook(env));if(posts)await ensurePosts(env);
 for(const x of effects){
  if(x.kind==='sponsor'){await sponsorRace(env,guild,x,posts,now);continue;}
  const matches=(await env.DB.prepare(`SELECT e.id,e.outcome,e.at,n.ended_at,EXISTS(SELECT 1 FROM kp_inbox WHERE id=e.id) AS pending FROM kp_events e LEFT JOIN kp_accounts a ON a.guild=e.guild AND a.puuid=e.puuid LEFT JOIN notifications n ON n.riot_id=a.riot AND n.match_id=e.match WHERE e.guild=? AND e.user=? AND e.at>? ORDER BY e.at,e.id LIMIT 20`).bind(guild,x.user,x.since).all<{id:string;outcome:string|null;at:number;ended_at:number|null;pending:number}>()).results;
  // The permanent cry replaces a weekly one, so a win is never cried twice.
  const muted=x.kind==='cry'&&effects.some(o=>o.kind==='cryx'&&o.user===x.user);
  let {since,day,count}=x,spent=false;
  for(const m of matches){
   if(m.pending)break; // its losses are not all booked yet
   if(m.ended_at!==null&&m.ended_at>x.armed_at&&(x.until===null||m.ended_at<=x.until)){
    if((x.kind==='doll'||x.kind==='gold')&&m.outcome==='loss'){
     const amount=await coverLoss(env,guild,x,m.id,x.kind==='gold'?x.id+':'+today(m.ended_at):x.id,now);
     if(amount&&posts)await enqueue(env,'fund-doll:'+x.id+':'+m.id,x.kind==='doll'?`🪆 <@${x.user}> の**身代わり人形が砕け散った……**\n負けたはずの **${kp(amount)}** が戻ってきたで。`:`🗿✨ <@${x.user}> の**黄金の身代わり人形が輝いた！**\n負けたはずの **${kp(amount)}** が戻ってきたで。`,now);
     if(amount&&x.kind==='doll'){spent=true;break;}
    }
    if((x.kind==='cry'||x.kind==='cryx')&&m.outcome==='win'&&!muted){
     if(today(m.ended_at)!==day){day=today(m.ended_at);count=0;}
     if(count<CRY_DAILY){count++;if(posts)await enqueue(env,`fund-cry:${x.id}:${m.id}`,`📣 <@${x.user}>「**${x.text}**」`,now);}
    }
   }
   since=m.at;
  }
  if(!spent&&since!==x.since)await env.DB.prepare('UPDATE kp_fund_effects SET since=?,day=?,count=? WHERE id=?').bind(since,day,count,x.id).run();
 }
}
/** Pays back one loss (penalty, relic recoil and what became 借KP). 0 when it was too small, already covered, or the id is used. */
async function coverLoss(env:KpEnv,guild:string,x:Effect,match:string,id:string,now:number){
 const owed=Number((await env.DB.prepare('SELECT COALESCE(SUM(amount),0) AS n FROM kp_debt_events WHERE id IN(?,?)').bind('borrow:penalty:'+match,'borrow:relic:'+match).first<{n:number}>())!.n);
 const minus=owed-(await kpMatchNet(env,match)??0);
 if(minus<DOLL_MIN)return 0;
 await env.DB.prepare('INSERT INTO kp_fund_covers(id,effect,guild,user,match,amount,at) VALUES(?,?,?,?,?,?,?) ON CONFLICT DO NOTHING').bind(id,x.id,guild,x.user,match,Math.min(DOLL_MAX,minus),now).run();
 return Number((await env.DB.prepare('SELECT amount FROM kp_fund_covers WHERE match=? AND effect=?').bind(match,x.id).first<{amount:number}>())?.amount??0);
}
/** One named race a day, seven in all: the first at once, the others from 18:00 JST when people are around. */
async function sponsorRace(env:KpEnv,guild:string,x:Effect,posts:boolean,now:number){
 const day=today(now),hour=Math.floor(((now+JST)%DAY)/3_600_000);
 if(x.day===day||(x.count>0&&hour<18))return;
 await ensureCrowns(env);
 const source=`fund:${x.id}:${x.count+1}`;
 for(let attempt=0;attempt<3;attempt++){
  const race=await nextCrownSlot(env,guild,now);if(race===null)return;
  await env.DB.prepare("INSERT INTO kp_crowns(guild,race,name,user,kind,source,created_at) VALUES(?,?,?,?,'bought',?,?) ON CONFLICT DO NOTHING").bind(guild,race,x.text,x.user,source,now).run();
  const saved=await env.DB.prepare('SELECT race FROM kp_crowns WHERE source=?').bind(source).first<{race:number}>();
  if(!saved)continue; // the slot was taken meanwhile
  if(posts)await enqueue(env,source,`🏟️ **『${x.text}』**（${x.count+1}/${SPONSOR_RACES}日目）\n<t:${Math.floor(saved.race/1000)}:t> 発走！　提供：<@${x.user}>`,now);
  await env.DB.prepare('UPDATE kp_fund_effects SET day=?,count=count+1,spent_at=CASE WHEN count+1>=? THEN ? END WHERE id=? AND count=?').bind(day,SPONSOR_RACES,now,x.id,x.count).run();
  return;
 }
}
export const mayorPost=(user:string)=>`👑 **号外！ ケソタウンに新市長誕生**\n<@${user}> が **ケソタウン市長** に就任したで！ 任期は7日間や。`;
/** Which standing goods this member can still use from the box. */
export async function standingGoods(env:KpEnv,guild:string,user:string,now=Date.now()){
 await ensureFund(env);
 const rows=(await env.DB.prepare("SELECT kind,text,until,day FROM kp_fund_effects WHERE guild=? AND user=? AND spent_at IS NULL AND kind IN('cryx','mayor') AND (until IS NULL OR until>?)").bind(guild,user,now).all<{kind:string;text:string|null;until:number|null;day:number}>()).results;
 const mayor=rows.find(r=>r.kind==='mayor');
 return {cry:rows.find(r=>r.kind==='cryx')?.text??null,mayor:mayor?{until:mayor.until!,spoken:mayor.day===today(now)}:null};
}
export async function changeCry(env:KpEnv,guild:string,user:string,value:unknown){
 const text=fundText(value);await ensureFund(env);
 if(!(await env.DB.prepare("UPDATE kp_fund_effects SET text=? WHERE guild=? AND user=? AND kind='cryx' AND spent_at IS NULL").bind(text,guild,user).run()).meta.changes)throw Error('永久・勝ち名乗りを持っていません。');
 return text;
}
/** The mayor speaks once a JST day. */
export async function mayorWord(env:KpEnv&{KP_EARNINGS_WEBHOOK_URL?:string},guild:string,user:string,value:unknown,now=Date.now()){
 const text=fundText(value,60);await ensureFund(env);
 if(!earningsWebhook(env))throw Error('稼ぎchの投稿先がまだ設定されていません。');
 const mayor=await mayorOf(env,guild,now),day=today(now);
 if(mayor?.user!==user)throw Error('いまの市長だけが使えます。');
 if(!(await env.DB.prepare('UPDATE kp_fund_effects SET day=? WHERE id=? AND day!=?').bind(day,mayor.id,day).run()).meta.changes)throw Error('市長のひとことは1日1回です。次は0時からです。');
 await ensurePosts(env);await enqueue(env,`fund-word:${mayor.id}:${day}`,`👑 **市長のひとこと**\n<@${user}>「**${text}**」`,now);
}
