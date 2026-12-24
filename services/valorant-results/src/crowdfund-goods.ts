import type {KpEnv} from './kp.ts';
import {ensureKpMatchRewardIndex,kpMatchNet} from './kp.ts';
import {ensureFund} from './crowdfund-store.ts';
import {earningsWebhook,enqueue,ensurePosts} from './racing-posts.ts';
// The original goods of /kurafan. They read settled VALORANT matches and add their own ledger row and post,
// so the usual result messages and the amounts in them stay as they are.
export const DOLL_MIN=1_000,DOLL_MAX=20_000,CRY_DAILY=3;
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
interface Effect {id:string;user:string;kind:'doll'|'cry';text:string|null;armed_at:number;until:number|null;since:number;day:number;count:number}
/** Every minute, after matches are credited. Only matches that ended after the item was put on count. */
export async function runFundGoods(env:KpEnv&{KP_EARNINGS_WEBHOOK_URL?:string},guild:string,now=Date.now()){
 await ensureFund(env);
 // A match is credited some minutes after it ended, so a finished week is watched a little longer.
 const effects=(await env.DB.prepare('SELECT id,user,kind,text,armed_at,until,since,day,count FROM kp_fund_effects WHERE guild=? AND spent_at IS NULL AND (until IS NULL OR until>?)').bind(guild,now-6*3_600_000).all<Effect>()).results;
 if(!effects.length)return;
 await ensureKpMatchRewardIndex(env);
 const posts=Boolean(earningsWebhook(env));if(posts)await ensurePosts(env);
 for(const x of effects){
  const matches=(await env.DB.prepare(`SELECT e.id,e.outcome,e.at,n.ended_at,EXISTS(SELECT 1 FROM kp_inbox WHERE id=e.id) AS pending FROM kp_events e LEFT JOIN kp_accounts a ON a.guild=e.guild AND a.puuid=e.puuid LEFT JOIN notifications n ON n.riot_id=a.riot AND n.match_id=e.match WHERE e.guild=? AND e.user=? AND e.at>? ORDER BY e.at,e.id LIMIT 20`).bind(guild,x.user,x.since).all<{id:string;outcome:string|null;at:number;ended_at:number|null;pending:number}>()).results;
  let {since,day,count}=x,spent=false;
  for(const m of matches){
   if(m.pending)break; // its losses are not all booked yet
   if(m.ended_at!==null&&m.ended_at>x.armed_at&&(x.until===null||m.ended_at<=x.until)){
    if(x.kind==='doll'&&m.outcome==='loss'){
     const owed=Number((await env.DB.prepare('SELECT COALESCE(SUM(amount),0) AS n FROM kp_debt_events WHERE id IN(?,?)').bind('borrow:penalty:'+m.id,'borrow:relic:'+m.id).first<{n:number}>())!.n);
     const minus=owed-(await kpMatchNet(env,m.id)??0);
     if(minus>=DOLL_MIN){
      const amount=Math.min(DOLL_MAX,minus);
      // The post first: its fixed id is never sent twice, and the payment below is one guarded update.
      if(posts)await enqueue(env,'fund-doll:'+x.id,`🪆 <@${x.user}> の**身代わり人形が砕け散った……**\n負けたはずの **${kp(amount)}** が戻ってきたで。`,now);
      await env.DB.prepare('UPDATE kp_fund_effects SET spent_at=?,receipt=?,amount=? WHERE id=? AND spent_at IS NULL').bind(now,m.id,amount,x.id).run();
      spent=true;break;
     }
    }
    if(x.kind==='cry'&&m.outcome==='win'){
     const today=Math.floor((m.ended_at+JST)/DAY);if(today!==day){day=today;count=0;}
     if(count<CRY_DAILY){count++;if(posts)await enqueue(env,`fund-cry:${x.id}:${m.id}`,`📣 <@${x.user}>「**${x.text}**」`,now);}
    }
   }
   since=m.at;
  }
  if(!spent&&since!==x.since)await env.DB.prepare('UPDATE kp_fund_effects SET since=?,day=?,count=? WHERE id=?').bind(since,day,count,x.id).run();
 }
}
