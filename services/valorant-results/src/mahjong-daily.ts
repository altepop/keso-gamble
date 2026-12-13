import {VDK_RESCUE_CHANNEL} from './vdk-rescue-press.ts';
import type {MahjongRecord} from './mahjong.ts';

export type DailyEnv={DB:D1Database;KESO_COACH_WEBHOOK_URL?:string;MAHJONG_DAILY_OPT_IN?:string};
export type RankNotice={mode:'four'|'three';before:number;after:number;observedAt:number};
export type DailyConsent={account:number;consentedAt:number;discordUser?:string;mentionDaily?:boolean;rankNotice?:RankNotice};
export type DailyWindow={day:string;start:number;end:number};
export type DailySlice={records:MahjongRecord[];rawCount:number;since:number};
const DAY=86_400_000,JST=9*3600_000;
const done=new Set<string>();
const ready=new WeakSet<object>();

// A private, operator-attested opt-in. Removing it disables the feature immediately.
// Never infer consent from a nickname or an existing account link.
export function dailyConsent(raw?:string):DailyConsent|null{
 if(!raw)return null;
 try{
  const c=JSON.parse(raw);
  if(!c||!Number.isSafeInteger(c.account)||c.account<=0||!Number.isSafeInteger(c.consentedAt)||c.consentedAt<=0)return null;
  const out:DailyConsent={account:c.account,consentedAt:c.consentedAt};
  if(c.discordUser!==undefined){
   if(typeof c.discordUser!=='string'||!/^\d{17,22}$/.test(c.discordUser))return null;
   out.discordUser=c.discordUser;
  }
  if(c.mentionDaily===true&&out.discordUser)out.mentionDaily=true;
  if(c.rankNotice!==undefined){
   const n=c.rankNotice;
   if(!out.discordUser||!n||!['four','three'].includes(n.mode)||!validRank(n.before)||!validRank(n.after)||n.after>=n.before||!Number.isSafeInteger(n.observedAt)||n.observedAt<=0)return null;
   out.rankNotice={mode:n.mode,before:n.before,after:n.after,observedAt:n.observedAt};
  }
  return out;
 }catch{return null;}
}
// Normalized rank ordinal: 初心1=1 ... 雀聖3=15 (not provider-specific level IDs).
function validRank(n:unknown):n is number{return typeof n==='number'&&Number.isInteger(n)&&n>=1&&n<=15;}
export function rankLabel(n:number){
 if(!validRank(n))throw Error('unsupported_rank');
 return ['初心','雀士','雀傑','雀豪','雀聖'][Math.floor((n-1)/3)]+'★'+((n-1)%3+1);
}
export function rankNoticeBody(name:string,n:RankNotice){
 return ['🗞️ **【特別報道｜雀魂復帰プロジェクト】'+safeName(name)+'**',
  '**'+(n.mode==='four'?'四麻':'三麻')+'：'+rankLabel(n.before)+' → '+rankLabel(n.after)+'**',
  '段位の変動を確認。KESOTOWN復興対策本部、ここに発足。',
  '次の章は復帰編。自分のペースで、また一歩ずつ。',
  '-# 確認日：'+new Date(n.observedAt+JST).toISOString().slice(0,10)+'（JST）／運用者による同一モードの確認記録に基づく。'
 ].join('\n');
}
export function dailyWindow(now:number):DailyWindow|null{
 const end=Math.floor((now+JST)/DAY)*DAY-JST;
 const offset=now-end;
 // Use existing monitor responses, once per day; leave a bounded recovery window.
 if(offset<10*60_000||offset>=2*3600_000)return null;
 return {day:new Date(end-DAY+JST).toISOString().slice(0,10),start:end-DAY,end};
}
export function completeSlice(slice:DailySlice,w:DailyWindow){
 // The existing API query is start-time based, so require at least an extra
 // preceding day and reject a truncated response unless it reaches before the day.
 return slice.since<=w.start-DAY&&(slice.rawCount<100||
  slice.records.some(r=>r.endTime*1000<w.start));
}
export function summarize(records:MahjongRecord[],account:number,w:DailyWindow,seats:3|4){
 const counts=Array<number>(seats).fill(0),seen=new Set<string>();
 let points=0,busts=0;
 for(const r of records){
  if(r.players.length!==seats||r.endTime*1000<w.start||r.endTime*1000>=w.end||seen.has(r._id))continue;
  const sorted=r.players.map((p,i)=>({...p,i})).sort((a,b)=>b.score-a.score||a.i-b.i);
  const i=sorted.findIndex(p=>p.accountId===account);if(i<0)continue;
  seen.add(r._id);counts[i]!++;points+=sorted[i]!.score;if(sorted[i]!.score<0)busts++;
 }
 const n=seen.size;
 return {n,counts,points,busts,average:n?counts.reduce((s,x,i)=>s+x*(i+1),0)/n:null,
  topRate:n?counts[0]!/n:null,lastRate:n?counts[seats-1]!/n:null};
}
function safeName(name:string){return name.replace(/[@`*_~<>|\r\n]/g,'').slice(0,50);}
export function dailyBody(name:string,w:DailyWindow,account:number,four:DailySlice,three:DailySlice){
 const line=(label:string,s:ReturnType<typeof summarize>)=>[
  '**'+label+'｜'+s.n+'戦**',
  s.counts.map((v,i)=>(i+1)+'着 '+v+'回').join(' / '),
  s.n?'平均順位 '+s.average!.toFixed(2)+'｜トップ率 '+(s.topRate!*100).toFixed(1)+'%｜ラス率 '+(s.lastRate!*100).toFixed(1)+'%':'対局なし（取得範囲内）',
  '最終持ち点合計 '+s.points.toLocaleString('ja-JP')+'点｜マイナス終了 '+s.busts+'回'
 ].join('\n');
 const a=summarize(four.records,account,w,4),b=summarize(three.records,account,w,3);
 const tops=a.counts[0]!+b.counts[0]!;
 return ['🗞️ **【雀魂復帰プロジェクト｜日次報道】'+safeName(name)+'**',
  '**'+w.day+'（JST）**',line('四麻',a),line('三麻',b),
  '段位・段位pt：未検証のため掲載なし。',
  a.n+b.n===0?'本日は休養日。次回も自分のペースで。':tops?'復興対策本部にトップ獲得の吉報。お見事！':'復興対策本部は次の一歩を応援する。休息も大切に。',
  '-# 牌譜屋の監視対象段位戦・対局終了日で集計。取得時点の記録。遅延掲載は未反映の場合あり。'
 ].join('\n\n');
}
export function dailyCandidate(env:DailyEnv,account:number,now:number){
 if(!env.KESO_COACH_WEBHOOK_URL)return null;
 const c=dailyConsent(env.MAHJONG_DAILY_OPT_IN),w=dailyWindow(now);
 if(!c||!w||c.account!==account||c.consentedAt>w.start||done.has(account+':'+w.day))return null;
 return w;
}
export async function sendDaily(env:DailyEnv,account:number,name:string,w:DailyWindow,four:DailySlice,three:DailySlice,request:typeof fetch=fetch,now=Date.now()){
 const candidate=dailyCandidate(env,account,now);
 if(!candidate||candidate.day!==w.day||candidate.start!==w.start||candidate.end!==w.end||!completeSlice(four,w)||!completeSlice(three,w))return false;
 const c=dailyConsent(env.MAHJONG_DAILY_OPT_IN)!;
 return sendNotice(env,account,'mahjong-daily:v1:'+account+':'+w.day,account+':'+w.day,dailyBody(name,w,account,four,three),c.mentionDaily?c.discordUser:undefined,request,now);
}
export function rankNoticeCandidate(env:DailyEnv,account:number,now:number){
 const c=dailyConsent(env.MAHJONG_DAILY_OPT_IN),n=c?.rankNotice;
 if(!env.KESO_COACH_WEBHOOK_URL||!c||c.account!==account||!c.discordUser||!n||c.consentedAt>now||n.observedAt>now)return null;
 const key='mahjong-demotion:v1:'+account+':'+n.mode+':'+n.observedAt;
 return done.has(key)?null:{key,n,user:c.discordUser};
}
export async function sendRankNotice(env:DailyEnv,account:number,name:string,request:typeof fetch=fetch,now=Date.now()){
 const c=rankNoticeCandidate(env,account,now);if(!c)return false;
 return sendNotice(env,account,c.key,c.key,rankNoticeBody(name,c.n),c.user,request,now);
}
async function sendNotice(env:DailyEnv,account:number,key:string,cache:string,content:string,user:string|undefined,request:typeof fetch,now:number){
 let url:URL;
 try{url=new URL(env.KESO_COACH_WEBHOOK_URL!);}catch{return false;}
 if(url.protocol!=='https:'||url.hostname!=='discord.com'||!/^\/api\/webhooks\/\d{15,22}\/[A-Za-z0-9._-]+\/?$/.test(url.pathname)||url.search||url.hash||url.username||url.password)return false;
 if(!ready.has(env.DB)){
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS monitor_state(key TEXT PRIMARY KEY,value TEXT NOT NULL)').run();ready.add(env.DB);
 }
 if(await env.DB.prepare('SELECT key FROM monitor_state WHERE key=?').bind(key).first()){done.add(cache);return false;}
 // The recipient must be bound to the same game account. Do not route by nickname.
 if(user){
  const link=await env.DB.prepare('SELECT user FROM kp_mahjong_links WHERE account=? AND user=? LIMIT 1').bind(account,user).first();
  if(!link)return false;
 }
 const check=await request(url,{signal:AbortSignal.timeout(12000),redirect:'error'});
 if(!check.ok)return false;
 const details=await check.json() as {channel_id?:string;id?:string};
 if(details.channel_id!==VDK_RESCUE_CHANNEL||details.id!==url.pathname.split('/')[3])return false;
 const body=user?'<@'+user+'>\n'+content:content;
 if(body.length>2000)return false;
 const receipt:{state:string;at:number;messageId?:string;httpStatus?:number}={state:'claimed',at:now};
 const claimed=await env.DB.prepare('INSERT OR IGNORE INTO monitor_state(key,value) VALUES(?,?)').bind(key,JSON.stringify(receipt)).run();
 done.add(cache);
 if(!claimed.meta.changes)return false;
 url.searchParams.set('wait','true');
 try{
  const response=await request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({content:body,allowed_mentions:user?{parse:[],users:[user]}:{parse:[]},username:'バチコーンbot'}),signal:AbortSignal.timeout(15000),redirect:'error'});
  receipt.httpStatus=response.status;
  if(response.ok){
   const msg=await response.json() as {id?:string;channel_id?:string;content?:string};
   if(/^\d{15,22}$/.test(msg.id??'')&&msg.channel_id===VDK_RESCUE_CHANNEL&&msg.content===body){receipt.state='posted';receipt.messageId=msg.id;}
   else receipt.state='unknown';
  }else receipt.state=response.status>=400&&response.status<500?'rejected':'unknown';
 }catch{receipt.state='unknown';}
 // Never auto-retry a claim or unknown response; inspect receipt before manual recovery.
 await env.DB.prepare('UPDATE monitor_state SET value=? WHERE key=?').bind(JSON.stringify(receipt),key).run();
 return receipt.state==='posted';
}
