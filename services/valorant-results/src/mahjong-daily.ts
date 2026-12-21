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
type Stats=ReturnType<typeof summarize>;
function renderDaily(name:string,w:DailyWindow,a:Stats,b:Stats,source:string,emptyLabel:string){
 const line=(label:string,s:ReturnType<typeof summarize>)=>[
  '**'+label+'｜'+s.n+'戦**',
  s.counts.map((v,i)=>(i+1)+'着 '+v+'回').join(' / '),
  s.n?'平均順位 '+s.average!.toFixed(2)+'｜トップ率 '+(s.topRate!*100).toFixed(1)+'%｜ラス率 '+(s.lastRate!*100).toFixed(1)+'%':emptyLabel,
  '最終持ち点合計 '+s.points.toLocaleString('ja-JP')+'点｜マイナス終了 '+s.busts+'回'
 ].join('\n');
 const tops=a.counts[0]!+b.counts[0]!;
 return ['🗞️ **【雀魂復帰プロジェクト｜日次報道】'+safeName(name)+'**',
  '**'+w.day+'（JST）**',line('四麻',a),line('三麻',b),
  '段位・段位pt：未検証のため掲載なし。',
  a.n+b.n===0?'本日の集計対象記録は0件。':tops?'復興対策本部にトップ獲得の吉報。お見事！':'復興対策本部は次の一歩を応援する。休息も大切に。',
  source
 ].join('\n\n');
}
export function dailyBody(name:string,w:DailyWindow,account:number,four:DailySlice,three:DailySlice){
 return renderDaily(name,w,summarize(four.records,account,w,4),summarize(three.records,account,w,3),
  '-# 牌譜屋の監視対象段位戦・対局終了日で集計。取得時点の記録。遅延掲載は未反映の場合あり。','対局なし（取得範囲内）');
}

export type SavedPost={id:string;body:string;at:number};
export type SavedResult={name:string;seats:3|4;rank:number;score:number;at:number};
export function parseSavedPost(row:SavedPost,account:number,w:DailyWindow):SavedResult|null{
 const prefix='mahjong:'+account+':';
 if(!row.id.startsWith(prefix)||!/^[-a-zA-Z0-9_]{1,160}$/.test(row.id.slice(prefix.length))||
  !Number.isSafeInteger(row.at)||row.at<w.start||row.at>=w.end)return null;
 try{
  const p=JSON.parse(row.body);if(typeof p.content!=='string')return null;
  const [title,detail]=p.content.split('\n');
  const h=/^🀄 \*\*(.*?)｜([1-4])着／([34])人\*\*$/.exec(title??'');
  const d=/^(四麻|三麻)・(?:金|玉|王座)の間 (?:東風|半荘)｜(-?(?:\d{1,3}(?:,\d{3})+|\d+))点｜.+ 終了$/.exec(detail??'');
  if(!h||!d)return null;
  const seats=Number(h[3]) as 3|4,rank=Number(h[2]),score=Number(d[2]!.replace(/,/g,''));
  if(rank>seats||((d[1]==='四麻')!==(seats===4))||!Number.isSafeInteger(score)||score< -100000||score>500000)return null;
  return {name:safeName(h[1]??''),seats,rank,score,at:row.at};
 }catch{return null;}
}
export function summarizeSaved(rows:SavedResult[],seats:3|4):Stats{
 const counts=Array<number>(seats).fill(0);
 let points=0,busts=0,n=0;
 for(const r of rows){if(r.seats!==seats)continue;counts[r.rank-1]!++;points+=r.score;if(r.score<0)busts++;n++;}
 return {n,counts,points,busts,average:n?counts.reduce((s,x,i)=>s+x*(i+1),0)/n:null,topRate:n?counts[0]!/n:null,lastRate:n?counts[seats-1]!/n:null};
}
export const SAVED_REPORT_INDEX="CREATE INDEX IF NOT EXISTS mahjong_watch_report_at ON mahjong_watch_posts(at,id) WHERE sent=1 AND id GLOB 'mahjong:*'";
export const SAVED_REPORT_QUERY="SELECT id,body,at FROM mahjong_watch_posts INDEXED BY mahjong_watch_report_at WHERE sent=1 AND id GLOB 'mahjong:*' AND at>=? AND at<? AND id>=? AND id<? ORDER BY at,id LIMIT 513";
const indexed=new WeakSet<object>();
export async function sendSavedDaily(env:DailyEnv,now=Date.now(),request:typeof fetch=fetch){
 const c=dailyConsent(env.MAHJONG_DAILY_OPT_IN);if(!c)return false;
 const w=dailyCandidate(env,c.account,now);if(!w)return false;
 const key='mahjong-daily:v1:'+c.account+':'+w.day,cache=c.account+':'+w.day;
 // Only one day of already delivered normal posts. No provider query or rank lookup.
 if(!ready.has(env.DB)){await env.DB.prepare('CREATE TABLE IF NOT EXISTS monitor_state(key TEXT PRIMARY KEY,value TEXT NOT NULL)').run();ready.add(env.DB);}
 if(await env.DB.prepare('SELECT key FROM monitor_state WHERE key=?').bind(key).first()){done.add(cache);return false;}
 if(!indexed.has(env.DB)){await env.DB.prepare(SAVED_REPORT_INDEX).run();indexed.add(env.DB);}
 const prefix='mahjong:'+c.account+':';
 const saved=(await env.DB.prepare(SAVED_REPORT_QUERY).bind(w.start,w.end,prefix,prefix+'~').all<SavedPost>()).results;
 if(saved.length>512)throw Error('mahjong_daily_saved_limit');
 const rows:SavedResult[]=[];
 for(const row of saved){const p=parseSavedPost(row,c.account,w);if(!p)throw Error('mahjong_daily_saved_format');rows.push(p);}
 const body=renderDaily(rows.at(-1)?.name||'参加者',w,summarizeSaved(rows,4),summarizeSaved(rows,3),
 '-# 通常速報の送信済み記録を対局終了日（JST）で集計。未投稿・遅延掲載の対局は含まない。','速報記録0件');
 return sendNotice(env,c.account,key,cache,body,c.mentionDaily?c.discordUser:undefined,request,now);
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

// Operator-approved KESOTOWN reporting campaign, effective from this JST date.
// Resolve the account from the existing guild-scoped link, not a nickname.
export const LINKED_REPORT_USER='1237302193938370576';
const LINKED_REPORT_START=Date.parse('2026-12-13T00:00:00+09:00');
const LINKED_LAUNCH_KEY='mahjong-rescue-launch:v1:2026-12-13:'+LINKED_REPORT_USER;
const LINKED_LAUNCH_EXPIRY=LINKED_REPORT_START+7*DAY;
const linkedDone=new Set<string>();
export const LINKED_LAUNCH_BODY=[
 '🗞️ **【特別報道｜雀魂復帰プロジェクト】**',
 '**ねこ睡魔：雀聖★1 → 雀豪★3とみられる段位変動**',
 '12月13日の四麻牌譜では雀聖★1、ゲーム画面では雀豪★3（1,800／3,600pt）の表示を確認。',
 '同日の四麻牌譜2戦は4着・4着。これからは日付別に戦績を集計し、順位の推移を報告する。',
 '-# 画像確認時点の表示。段位の変動時点・牌譜側の更新時点は未確定。自動昇降段検知は行わない。'
].join('\n');
export async function sendLinkedReports(env:DailyEnv,guild:string,now=Date.now(),request:typeof fetch=fetch){
 // Explicit configuration takes precedence, including an operator disable value.
 if(env.MAHJONG_DAILY_OPT_IN!==undefined)return sendSavedDaily(env,now,request);
 if(!env.KESO_COACH_WEBHOOK_URL||!/^\d{15,22}$/.test(guild)||now<LINKED_REPORT_START)return false;
 const w=dailyWindow(now);
 const launch=now<LINKED_LAUNCH_EXPIRY&&!linkedDone.has(LINKED_LAUNCH_KEY);
 const dayCache=w&&w.start>=LINKED_REPORT_START?'linked:'+guild+':'+w.day:null;
 const daily=dayCache!==null&&!linkedDone.has(dayCache);
 if(!launch&&!daily)return false;
 // The launch receipt also prevents a cold isolate from re-querying the account.
 if(!ready.has(env.DB)){await env.DB.prepare('CREATE TABLE IF NOT EXISTS monitor_state(key TEXT PRIMARY KEY,value TEXT NOT NULL)').run();ready.add(env.DB);}
 let launchPending=launch;
 if(launch&&await env.DB.prepare('SELECT key FROM monitor_state WHERE key=?').bind(LINKED_LAUNCH_KEY).first()){
  linkedDone.add(LINKED_LAUNCH_KEY);launchPending=false;
 }
 if(!launchPending&&!daily)return false;
 const link=await env.DB.prepare('SELECT account FROM kp_mahjong_links WHERE guild=? AND user=?').bind(guild,LINKED_REPORT_USER).first<{account:number}>();
 if(!link||!Number.isSafeInteger(link.account)||link.account<=0)return false;
 let posted=false;
 if(launchPending){
  posted=await sendNotice(env,link.account,LINKED_LAUNCH_KEY,LINKED_LAUNCH_KEY,LINKED_LAUNCH_BODY,LINKED_REPORT_USER,request,now);
  if(done.has(LINKED_LAUNCH_KEY))linkedDone.add(LINKED_LAUNCH_KEY);
 }
 if(daily&&w&&dayCache){
  const configured={...env,MAHJONG_DAILY_OPT_IN:JSON.stringify({account:link.account,consentedAt:LINKED_REPORT_START,discordUser:LINKED_REPORT_USER,mentionDaily:true})};
  const result=await sendSavedDaily(configured,now,request);
  if(done.has(link.account+':'+w.day))linkedDone.add(dayCache);
  posted=result||posted;
 }
 return posted;
}
