import catalog from '../kp-crowdfund.json' with { type: 'json' };
import type {KpEnv,KpMapping} from './kp.ts';
import {ensureFund,FUND_BACKERS,mayorOf} from './crowdfund-store.ts';
import {earningsWebhook,enqueue,ensurePosts} from './racing-posts.ts';
import {roastLevelsOf} from './racing-posts.ts';
import {kpTargetAllowed} from './kp-target-members.ts';
import {fundText} from './crowdfund-goods.ts';
import {buyLuxury} from './luxury.ts';
import {ichigekiShop,ichigekiWeekStart} from './ichigeki.ts';
import {buyHorse} from './racing-horses.ts';
import {relicCollection,summonRelics,RELIC_SUMMON_COST} from './relics.ts';
import type {RelicCollection} from './relics.ts';
// @ts-expect-error The shared pure browser engine has no TypeScript declarations.
import {MARKET} from '../../../js/engine.js';
// @ts-expect-error The shared pure browser engine has no TypeScript declarations.
import {ICHIGEKI_SALE_START,validCrownName} from '../../../js/luxury.js';
// @ts-expect-error Shared fictional event schedule.
import {stockTradeRestriction} from '../../../js/vdk-bankruptcy.js';
// クラウドファンディング. Prices and discounts are data: edit services/valorant-results/kp-crowdfund.json.
// Half of what a backer pays goes to the owner, the other half is the price of the reward; a plain donation goes to the
// owner in full and a stock reward not at all (it is worth more than it costs, so a share would create KP).
export interface FundItem {id:string;cat:string;emoji:string;name:string;base:number;off:number;gives:string[];detail:string;limited?:boolean}
export const FUND_ITEMS=catalog.items as FundItem[],FUND_CATEGORIES=catalog.categories;
export const FUND_GOAL_MIN=10_000,FUND_GOAL_MAX=1_000_000,FUND_DAYS_MAX=7,CHEER_MIN=1_000,CHEER_MAX=1_000_000;
const DAY=86_400_000,JST=9*3_600_000,DODGE_DAYS=30,STOCK_LOCK=7*DAY;
export const kp=(n:number)=>n.toLocaleString('ja-JP')+' KP';
export const fundPrice=(i:FundItem)=>i.base*(100-i.off)/100;
export const fundItem=(id:string)=>FUND_ITEMS.find(i=>i.id===id);
export const itemOnSale=(i:FundItem,now=Date.now())=>now>=ICHIGEKI_SALE_START||!i.gives.some(k=>k.startsWith('ichigeki-'));
export interface Project {id:string;owner:string;title:string;goal:number;raised:number;backers:number;status:'open'|'funded'|'done'|'failed';created_at:number;ends_at:number;closed_at:number|null;posted:number}
export interface Claim {id:string;key:string;paid:number;share:number;at:number;expires_at:number|null}
export interface Grant {k:string;p:number;s:number;d?:number}

export function fundTitle(value:unknown){
 const title=String(value??'').normalize('NFKC').trim();
 if(title.length<1||title.length>20||/[\u0000-\u001f@#`*_~<>|\\/:[\]()]/.test(title)||/https?|www\./i.test(title))throw Error('タイトルは1〜20文字で、記号やURLは使えません。');
 return title;
}
/** Starts a project. One per member and JST month; the same interaction never starts two. */
export async function startFund(env:KpEnv,guild:string,owner:string,id:string,args:{title:unknown;goal:unknown;days:unknown},now=Date.now()){
 await ensureFund(env);
 const title=fundTitle(args.title),goal=Number(args.goal),days=Number(args.days);
 if(!Number.isSafeInteger(goal)||goal<FUND_GOAL_MIN||goal>FUND_GOAL_MAX)throw Error(`目標額は${kp(FUND_GOAL_MIN)}〜${kp(FUND_GOAL_MAX)}で決めてください。`);
 if(!Number.isSafeInteger(days)||days<1||days>FUND_DAYS_MAX)throw Error(`募集期間は1〜${FUND_DAYS_MAX}日です。`);
 await env.DB.prepare('INSERT INTO kp_fund_projects(id,guild,owner,title,goal,month,created_at,ends_at) SELECT ?,guild,user,?,?,?,?,? FROM kp_wallets WHERE guild=? AND user=? ON CONFLICT DO NOTHING')
  .bind(id,title,goal,new Date(now+JST).toISOString().slice(0,7),now,now+days*DAY,guild,owner).run();
 const project=await readFund(env,guild,id);
 if(!project)throw Error('募集は1人月1回までです。来月になったらまた始められます。');
 return project;
}
/** Ids travel in Discord button ids, which leave 30 characters: a UUID from the Activity is cut to 96 bits. */
export const shortId=(id:string)=>/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)?id.replace(/-/g,'').slice(0,24):id;
/** How many of one reward can be bought at a time. */
export function fundCounts(item:FundItem){
 const single=item.gives.some(k=>/^(stock|dodge)-|^ichigeki-(goka|license)$/.test(k)),horses=item.gives.filter(k=>k.startsWith('horse-')).length;
 return [1,2,3,5].filter(n=>n===1||(!single&&n*horses<=3&&(item.id!=='ichigeki-book'||n<=2)&&n*item.gives.length<=15));
}
const boards=new WeakMap<object,Map<string,{at:number;rows:Project[]}>>();
/** Projects for the home's board: the same short list for everyone, read at most twice a minute per isolate. */
export async function fundBoard(env:KpEnv,guild:string,names:Map<string,string>,user:string,now=Date.now()){
 const cache=boards.get(env.DB)??new Map<string,{at:number;rows:Project[]}>();boards.set(env.DB,cache);
 let hit=cache.get(guild);
 if(!hit||now-hit.at>=30_000||now<hit.at){hit={at:now,rows:await activeFunds(env,guild,now)};cache.set(guild,hit);}
 return hit.rows.filter(p=>p.ends_at>now).map(p=>publicFund(p,names,user));
}
const nameOf=(names:Map<string,string>,user:string)=>names.get(user)??'メンバー '+user.slice(-4);
const official='system-weekend';
export const fundHost=(p:Project)=>p.owner===official?'KESO PLAY公式':`<@${p.owner}>`;
const publicFund=(p:Project,names:Map<string,string>,user:string)=>({id:p.id,title:p.title,owner:p.owner===official?fundHost(p):nameOf(names,p.owner),mine:p.owner===user,goal:p.goal,raised:p.raised,backers:p.backers,need:FUND_BACKERS,funded:p.status==='funded',startedAt:p.created_at,endsAt:p.ends_at});
/** The Activity's page: every open project with its backers, and the rewards on sale. */
export async function fundPage(env:KpEnv,guild:string,names:Map<string,string>,user:string,now=Date.now()){
 const projects=await activeFunds(env,guild,now),ids=projects.map(p=>p.id);
 const backers=ids.length?(await env.DB.prepare(`SELECT project,user FROM kp_fund_pledges WHERE project IN(${ids.map(()=>'?').join(',')}) GROUP BY project,user ORDER BY SUM(share) DESC,user`).bind(...ids).all<{project:string;user:string}>()).results:[];
 const month=await env.DB.prepare('SELECT 1 FROM kp_fund_projects WHERE guild=? AND owner=? AND month=?').bind(guild,user,new Date(now+JST).toISOString().slice(0,7)).first();
 return {projects:projects.map(p=>({...publicFund(p,names,user),supporters:backers.filter(b=>b.project===p.id).map(b=>nameOf(names,b.user))})),canStart:!month,
  categories:FUND_CATEGORIES.filter(c=>FUND_ITEMS.some(i=>i.cat===c.id&&itemOnSale(i,now))),
  items:FUND_ITEMS.filter(i=>itemOnSale(i,now)).map(i=>({id:i.id,cat:i.cat,emoji:i.emoji,name:i.name,detail:i.detail,base:i.base,off:i.off,price:fundPrice(i),limited:!!i.limited,counts:fundCounts(i)}))};
}
export async function readFund(env:KpEnv,guild:string,id:string){
 await ensureFund(env);
 return env.DB.prepare('SELECT id,owner,title,goal,raised,backers,status,created_at,ends_at,closed_at,posted FROM kp_fund_projects WHERE guild=? AND id=?').bind(guild,id).first<Project>();
}
export async function activeFunds(env:KpEnv,guild:string,now=Date.now()){
 await ensureFund(env);
 return (await env.DB.prepare("SELECT id,owner,title,goal,raised,backers,status,created_at,ends_at,closed_at,posted FROM kp_fund_projects WHERE guild=? AND status IN('open','funded') AND ends_at>? ORDER BY ends_at,id LIMIT 25").bind(guild,now).all<Project>()).results;
}
/** The owner ends a funded project early and is paid at once. */
export async function closeFund(env:KpEnv,guild:string,owner:string,id:string,now=Date.now()){
 await ensureFund(env);
 await env.DB.prepare("UPDATE kp_fund_projects SET status='done',closed_at=? WHERE guild=? AND id=? AND owner=? AND status='funded'").bind(now,guild,id,owner).run();
 const project=await readFund(env,guild,id);
 if(project?.status!=='done'||project.owner!==owner)throw Error('締め切れるのは、目標を達成した自分の募集だけです。');
 return project;
}
export async function fundBox(env:KpEnv,guild:string,user:string,now=Date.now()){
 await ensureFund(env);
 return (await env.DB.prepare('SELECT id,key,paid,share,at,expires_at FROM kp_fund_claims WHERE guild=? AND user=? AND used_at IS NULL AND (expires_at IS NULL OR expires_at>?) ORDER BY at,id').bind(guild,user,now).all<Claim>()).results;
}
const group=(key:string)=>/^(horse|dodge)-/.exec(key)?.[1]??key;
/** How many of one reward a member may have waiting (undelivered pledges and the unopened box together). */
const CAPS:Record<string,{n:number;name:string}>={horse:{n:3,name:'馬'},dodge:{n:1,name:'回避券'},'goods-doll':{n:1,name:'身代わり人形'},'goods-cry':{n:1,name:'勝ち名乗り'},'goods-gold':{n:1,name:'黄金の身代わり人形'},'goods-cryx':{n:1,name:'永久・勝ち名乗り'},'goods-sponsor':{n:1,name:'冠スポンサー契約'},'goods-mayor':{n:1,name:'ケソタウン市長'},'ichigeki-goka':{n:1,name:'業火の一撃札'},'ichigeki-book':{n:2,name:'丁半の回数札'},'ichigeki-license':{n:1,name:'壺振りの黒免状'}};
const CAP_DEFAULT=15;
/** Splits what was paid over the rewards by their usual price; the last one takes the rounding. */
export function fundGrants(item:FundItem,qty:number):Grant[]{
 const price=fundPrice(item),bases=item.gives.map(k=>fundItem(k)!.base),sum=bases.reduce((a,b)=>a+b,0);
 let rest=price;
 const grants=item.gives.map((k,i)=>{const p=i===item.gives.length-1?rest:Math.floor(price*bases[i]/sum);rest-=p;return {k,p,s:k.startsWith('stock-')?0:Math.floor(p/2),...(k.startsWith('dodge-')?{d:DODGE_DAYS}:{})};});
 return Array.from({length:qty},()=>grants).flat();
}
/** action 'fund-pledge' {project,item,qty} or {project,item:'cheer',amount}. Debits `state.cash`; the trigger does the rest. */
export async function pledgeFund(env:KpEnv,mapping:KpMapping,user:string,state:{cash:number},args:Record<string,unknown>,id:string,now=Date.now()){
 const guild=mapping.guildId,project=await readFund(env,guild,String(args.project??''));
 if(!project||!['open','funded'].includes(project.status)||project.ends_at<=now)throw Error('この募集は終わっています。');
 if(project.owner===user)throw Error('自分の募集は支援できません。');
 let paid:number,share:number,qty=1,grants:Grant[]=[],item='cheer';
 if(args.item==='cheer'){
  paid=share=Number(args.amount);
  if(!Number.isSafeInteger(paid)||paid<CHEER_MIN||paid>CHEER_MAX)throw Error(`応援は${kp(CHEER_MIN)}〜${kp(CHEER_MAX)}です。`);
 }else{
  const found=fundItem(String(args.item??''));qty=Number(args.qty);
  if(!found||!itemOnSale(found,now))throw Error('このリターンは選べません。');
  if(!Number.isSafeInteger(qty)||qty<1||qty>5)throw Error('個数は1〜5個です。');
  item=found.id;grants=fundGrants(found,qty);paid=fundPrice(found)*qty;share=grants.reduce((n,g)=>n+g.s,0);
  // Stock is a real discount on something that can be sold again: once per member and project.
  if(grants.some(g=>g.k.startsWith('stock-'))&&(qty>1||await env.DB.prepare("SELECT 1 FROM kp_fund_pledges WHERE project=? AND user=? AND item LIKE 'stock-%'").bind(project.id,user).first()))throw Error('株のリターンは1つの募集で1つまでです。');
  const waiting=(await env.DB.prepare(`SELECT key FROM kp_fund_claims WHERE guild=? AND user=? AND used_at IS NULL AND (expires_at IS NULL OR expires_at>?)
   UNION ALL SELECT json_extract(g.value,'$.k') FROM kp_fund_projects p JOIN kp_fund_pledges q ON q.project=p.id JOIN json_each(q.grants) g WHERE p.guild=? AND p.status='open' AND q.user=?
   UNION ALL SELECT 'goods-'||kind FROM kp_fund_effects WHERE guild=? AND user=? AND spent_at IS NULL AND (until IS NULL OR until>?)`).bind(guild,user,now,guild,user,guild,user,now).all<{key:string}>()).results;
  for(const g of new Set(grants.map(g=>group(g.k)))){
   const cap=CAPS[g]??{n:CAP_DEFAULT,name:fundItem(g)?.name??'同じリターン'},count=[...waiting.map(w=>w.key),...grants.map(x=>x.k)].filter(k=>group(k)===g).length;
   if(count>cap.n)throw Error(`${cap.name}は、支援中・受取箱・使用中を合わせて${cap.n}個までです。`);
  }
  if(grants.some(g=>g.k==='ichigeki-license')&&(await ichigekiShop(env,guild,user,now))['ichigeki-license'].full)throw Error('壺振りの黒免状は1人1枚です。');
 }
 if(state.cash<paid)throw Error('KPが足りません。');
 state.cash-=paid;
 return {fundPledge:{id:shortId(id.replace(/^fund-pledge-/,'')),project:project.id,item,qty,share,grants:JSON.stringify(grants)}};
}
/** What a reward still needs from the member before it can be handed over. */
export type ClaimNeed='none'|'text'|'user'|'select'|'news';
export function claimNeed(key:string):ClaimNeed{
 if(key==='goods-news')return 'news';
 if(key.startsWith('horse-')||['lux-crown-name','title-custom','goods-cry','goods-cryx','goods-sponsor'].includes(key))return 'text';
 if(key.startsWith('order-')||['lux-roast-post','lux-convict','lux-crown-target'].includes(key))return 'user';
 return key.startsWith('dodge-')||key.startsWith('stock-')||['lux-title','lux-statue','lux-billboard'].includes(key)?'select':'none';
}
export const DODGE_TASKS:Record<string,string[]>={'dodge-unrated':['unrated'],'dodge-both':['unrated','competitive']};
export const stockChoices=(value:number,prices:Record<string,number>,now=Date.now())=>(MARKET as Array<{id:string;name:string}>).filter(s=>prices[s.id]>0&&prices[s.id]<=value&&!stockTradeRestriction(s.id,'buy',now)).map(s=>({id:s.id,name:s.name,price:prices[s.id],quantity:Math.floor(value/prices[s.id])}));
/** action 'fund-claim' {claim,value}: hands over one reward through the same results as a normal purchase, at no KP. */
export async function claimFund(env:KpEnv,mapping:KpMapping,user:string,state:{cash:number;relics?:RelicCollection;holdings:Record<string,number>;prices:Record<string,number>},args:Record<string,unknown>,now=Date.now()){
 const guild=mapping.guildId,claim=(await fundBox(env,guild,user,now)).find(c=>c.id===args.claim);
 if(!claim)throw Error('このリターンはもう受け取り済みか、期限切れです。');
 const {key}=claim,value=String(args.value??''),name=fundItem(key)!.name;
 const done=<T extends object>(note:string,more:T=({} as T),extra:Record<string,unknown>={})=>({result:{...more,note,fundClaim:{id:claim.id,key,...extra}},directive:null as Record<string,unknown>|null});
 let m;
 if(m=/^horse-(.+)$/.exec(key)){
  const got=await buyHorse(env,mapping,user,state,{box:m[1],name:value},claim.paid);
  return done(`🐎 **${got.horse.name}**（${got.horse.gradeLabel}）が仲間になった！`,got);
 }
 if(m=/^relic-(\d+)$/.exec(key)){
  let left=Number(m[1]);const total:Record<string,number>={},highlights:Array<{name:string;rarity:string;id:string}>=[],count=left;
  while(left){const size=[1000,100,10,1].find(n=>n<=left)!;state.cash+=size*RELIC_SUMMON_COST;const got=summonRelics(state,size);left-=size;
   for(const [r,n] of Object.entries(got.summary))total[r]=(total[r]??0)+n;highlights.push(...got.highlights);}
  const names:Record<string,string>={transcendent:'超越',ancient:'古代',mythic:'神話',legendary:'伝説',rare:'レア',uncommon:'アンコモン',common:'コモン'};
  return done(`🏺 ${count}回召喚した！\n${Object.entries(names).filter(([r])=>total[r]).map(([r,n])=>`${n} ×${total[r]}`).join('・')}`,{draw:{count,summary:total,highlights:highlights.filter(h=>h.rarity==='transcendent').slice(0,12)}});
 }
 if(m=/^shard-(\d+)$/.exec(key)){const c=relicCollection(state);c.shards=(c.shards??0)+Number(m[1]);return done(`💠 遺物の欠片を${Number(m[1]).toLocaleString('ja-JP')}個受け取った！（いま${c.shards.toLocaleString('ja-JP')}個）`);}
 if(m=/^use-(.+)$/.exec(key)){const c=relicCollection(state),bag=c.consumables??(c.consumables={}),id='consumable.'+m[1];bag[id]=(bag[id]??0)+1;return done(`🎁 **${name}** を受け取った！ KESO PLAYの「遺物」で使える。`);}
 if(m=/^order-(.+)$/.exec(key)){
  if(!mapping.accounts.some(a=>a.discordUserId===value)||value===user)throw Error('指名できる相手（VALORANT登録メンバー）を選んでください。');
  // An unfinished order is refunded up to its cost, so the cost leaves out what the project's owner received.
  return {...done(`⚑ <@${value}> を指名した！`,{issued:true}),directive:{target:value,task:m[1],game:'kurafan',achievement:'',cost:claim.paid-claim.share}};
 }
 if(key.startsWith('dodge-')){
  const week=ichigekiWeekStart(now)*DAY-JST;
  if(await env.DB.prepare("SELECT 1 FROM kp_fund_claims WHERE guild=? AND user=? AND key LIKE 'dodge-%' AND used_at>=?").bind(guild,user,week).first())throw Error('回避券は週1回までです。次に使えるのは土曜0時からです。');
  const target=(await dodgeable(env,guild,user,key)).find(d=>d.id===value);
  if(!target)throw Error('この指名には使えないか、もう終わっています。');
  return done('🛡️ 指名を1つ回避した！',{},{directive:target.id});
 }
 if(m=/^stock-(\d+)$/.exec(key)){
  const amount=Number(m[1]),pick=stockChoices(amount,state.prices,now).find(s=>s.id===value);
  if(!pick)throw Error('この銘柄は選べません。');
  // What does not fill a whole share comes back at the price paid for it, so it is never a profit.
  const back=Math.floor((amount-pick.quantity*pick.price)*claim.paid/amount);
  state.holdings[pick.id]=(state.holdings[pick.id]??0)+pick.quantity;state.cash+=back;
  return done(`📈 **${pick.name}** を${pick.quantity.toLocaleString('ja-JP')}株受け取った！${back?`\n端数の ${kp(back)} は返金した。`:''}\n-# 7日間は売れません`,{fundStock:{symbol:pick.id,quantity:pick.quantity,price:pick.price,until:now+STOCK_LOCK}});
 }
 if(key==='goods-doll')return done('🪆 身代わり人形を身につけた！ 次にVALORANTで1,000 KP以上減った時、代わりに砕ける。',{fundEffect:{kind:'doll',text:null,until:null}});
 if(key==='goods-cry'){const text=fundText(value);return done(`📣 勝ち名乗りを決めた！「${text}」\n-# 今から7日間、VALORANTで勝つたびに稼ぎchへ流れます（1日3回まで）`,{fundEffect:{kind:'cry',text,until:now+7*DAY}});}
 if(key==='goods-gold')return done('🗿 黄金の身代わり人形を飾った！ 今から7日間、1日1回だけ負けを肩代わりする。',{fundEffect:{kind:'gold',text:null,until:now+7*DAY}});
 if(key==='goods-cryx'){const text=fundText(value);return done(`📣 永久の勝ち名乗りを決めた！「${text}」\n-# VALORANTで勝つたびに稼ぎchへ（1日3回まで）。受取箱からいつでも変えられます`,{fundEffect:{kind:'cryx',text,until:null}});}
 if(key==='goods-sponsor'){const text=validCrownName(value);return done(`🏟️ 『${text}』のスポンサー契約を結んだ！ 今日から7日間、毎日1レース開催する。`,{fundEffect:{kind:'sponsor',text,until:null}});}
 if(key==='goods-mayor'){
  const mayor=await mayorOf(env,guild,now);
  if(mayor)throw Error(`いまは <@${mayor.user}> が市長です。次に就任できるのは <t:${Math.ceil(mayor.until/1000)}:f> から。それまで受取箱で待てます。`);
  return done('👑 ケソタウン市長に就任した！ 1日1回、受取箱から「市長のひとこと」を流せる。',{fundEffect:{kind:'mayor',text:null,until:now+7*DAY}});
 }
 if(key==='goods-news'){
  const [to,headline='']=value.split('|'),text=fundText(headline);
  if(!await kpTargetAllowed(env,mapping,to))throw Error('KP口座のある相手を選んでください。');
  if(to!==user&&(await roastLevelsOf(env,mapping))(to)==='mild')throw Error('相手の煽りレベルが「控えめ」なので使えません。');
  if(!earningsWebhook(env))throw Error('稼ぎchの投稿先がまだ設定されていません。');
  return done('📰 号外を刷った！ まもなく稼ぎchに出る。',{fundNews:{to,text}});
 }
 const item=key==='title-custom'?'title':key.replace(/^lux-/,'');
 const got=await buyLuxury(env,mapping,user,state,{item,...(key==='title-custom'?{text:value}:{title:value,text:value,target:value,horseId:value})},now,0,true);
 return done(`${fundItem(key)!.emoji} **${name}** を受け取った！${key.startsWith('ichigeki-')?' 試合のあと `/ichigeki` で使える。':''}`,got);
}
export async function dodgeable(env:KpEnv,guild:string,user:string,key:string){
 const tasks=DODGE_TASKS[key]??[];
 return (await env.DB.prepare("SELECT id,task,issuer,at FROM kp_directives WHERE guild=? AND target=? AND status='active' ORDER BY at,id LIMIT 5").bind(guild,user).all<{id:string;task:string;issuer:string;at:number}>()).results.filter(d=>tasks.includes(d.task));
}
/** One of 1,000 equally likely tickets. Small goals stay common even with a million-KP ceiling. */
export function weekendGoal(ticket:number){
 if(!Number.isInteger(ticket)||ticket<0||ticket>=1000)throw RangeError('Invalid weekend ticket');
 const units=ticket<500?1+ticket%10:
  ticket<800?11+ticket%20:
  ticket<950?31+(ticket-800)%30:
  61+(ticket-950)%40; // 40 goals up to 1,000,000 KP, the most one member can cheer with
 return units*10_000;
}

/** Friday 18:00 JST through Monday 18:00. Catch up after downtime, never extend the deadline. */
export async function openWeekendFund(env:KpEnv,guild:string,now=Date.now()){
 const first=Date.UTC(2027,0,1,9);
 const start=first+Math.floor((now-first)/(7*DAY))*7*DAY;
 if(now<first||now>=start+3*DAY)return;
 await ensureFund(env);
 const date=new Date(start).toISOString().slice(0,10);
 await env.DB.prepare(`INSERT INTO kp_fund_projects(id,guild,owner,title,goal,month,created_at,ends_at)
  VALUES(?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`)
  .bind('w'+BigInt(guild).toString(36)+start.toString(36),guild,official,'週末ケソ祭 '+date,weekendGoal(Math.floor(Math.random()*1000)),date,now,start+3*DAY).run();
}

/** Every minute: end what is over (pay the owner or refund everyone) and queue the 稼ぎch posts. */
export async function runFunds(env:KpEnv&{KP_EARNINGS_WEBHOOK_URL?:string},guild:string,now=Date.now()){
 await ensureFund(env);
 await env.DB.prepare("UPDATE kp_fund_projects SET status=CASE status WHEN 'funded' THEN 'done' ELSE 'failed' END,closed_at=? WHERE guild=? AND status IN('open','funded') AND ends_at<=?").bind(now,guild,now).run();
 if(!earningsWebhook(env))return;
 const rows=(await env.DB.prepare("SELECT id,owner,title,goal,raised,backers,status,created_at,ends_at,closed_at,posted FROM kp_fund_projects WHERE guild=? AND posted<3 AND posted<CASE status WHEN 'open' THEN 1 WHEN 'funded' THEN 2 ELSE 3 END ORDER BY created_at LIMIT 10").bind(guild).all<Project>()).results;
 if(rows.length)await ensurePosts(env);
 for(const p of rows){
  const host=fundHost(p),mentions=p.owner===official?[]:['@everyone'];
  const stage={open:1,funded:2,done:3,failed:3}[p.status];
  if(p.posted<1)await enqueue(env,`fund-open:${p.id}`,[...mentions,`🚀 **クラウドファンディング開始！『${p.title}』**`,`${host} が **${kp(p.goal)}** を募集中や！　締切 <t:${Math.floor(p.ends_at/1000)}:f>`,'','支援のお返しは、馬・遺物・指名券・一撃札・株など。**普通に買うより安いで！**','👉 KESO PLAYのホームか `/kurafan list` で支援できるで'].join('\n'),now);
  if(p.posted<2&&stage>=2&&p.status!=='failed'){
   const users=(await env.DB.prepare('SELECT user FROM kp_fund_pledges WHERE project=? GROUP BY user ORDER BY SUM(share) DESC,user LIMIT 15').bind(p.id).all<{user:string}>()).results;
   await enqueue(env,`fund-goal:${p.id}`,[...mentions,`🎉 **クラウドファンディング達成！『${p.title}』**`,`${host} の募集が、目標 **${kp(p.goal)}** に届いた！`,`🤝 支援者：${users.map(u=>`<@${u.user}>`).join(' ')}${p.backers>users.length?` ほか${p.backers-users.length}人`:''}`,`支援者には称号「${p.title}の支援者」とリターンが届いたで。👉 \`/kurafan box\` で受け取ってな`,...(stage===2?['-# 締切まで、まだ支援できるで']:[])].join('\n'),now+1);
  }
  if(stage===3)await enqueue(env,`fund-end:${p.id}`,p.status==='done'?`🏁 **クラウドファンディング終了『${p.title}』**\n支援者${p.backers}人のおかげで、${p.owner===official?`**${kp(p.raised)}** が集まったで！`:`${host} に **${kp(p.raised)}** が届いたで！`}`:`📪 **クラウドファンディング終了『${p.title}』**\n目標まであと${kp(p.goal-p.raised)}届かず、今回は不成立や。${p.backers?'支援されたKPは全額返したで。':''}`,now+2);
  await env.DB.prepare('UPDATE kp_fund_projects SET posted=? WHERE id=? AND posted<?').bind(stage,p.id,stage).run();
 }
}
