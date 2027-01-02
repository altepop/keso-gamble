import {festivalReminders,festivalAnnouncement,festivalHypeRace,festivalHypeAnnouncement} from './festival-announcements.ts';
import {festivalTerms} from './race-festival.ts';
import {activityLaunchComponents} from './activity-link.ts';
import {queueDeckRelease} from './deck-posts.ts';
// Horse racing posts for the earnings channel. Posts are queued once under a fixed ID and sent by
// the minute cron. Queue IDs deduplicate registration; an interrupted delivery can remain unknown.
// Nothing is queued until the webhook is set.
// @ts-expect-error The shared pure browser engine has no TypeScript declarations.
import { BET_TYPES, CLOSE_BEFORE, GOINGS, RACE_INTERVAL, RUN_MS, bigRaceName, latestRaceStart, openRaceStart, prizeFor, raceCard, raceOdds, raceResult, placeSlots, raceEvent, FORM_REFORM_FROM, runningNotes, raceBrief } from '../../../js/racing.js';
import { raceSeed, ensureRacing } from './racing-kp.ts';
import { crownFor, defaultRoastLevel, validRoastLevel } from './racing-crowns.ts';
import {FUJIMURA_LATE_KIND,FUJIMURA_LATE_NEWS_FROM,FUJIMURA_LATE_DAY_START,FUJIMURA_LATE_DAY_END,FUJIMURA_LATE_BREAKING_NEWS} from './fujimura-lateness.ts';
import { raceEntries, FUJIMURA_PROOF_PREFIX } from './racing-horses.ts';
import { titlesOf } from './luxury.ts';
import {raceCatchphrase,raceAside,raceBanter} from './racing-voice.ts';
import type { RoastLevel } from './racing-crowns.ts';
import type { KpEnv, KpMapping } from './kp.ts';
export interface PostEnv extends KpEnv { KP_EARNINGS_WEBHOOK_URL?:string }
interface Bet { id:string; raceId:number; type:'win'|'place'; horse:number; amount:number; odds:number; status:string; payout:number }
interface Card { id:number; start:number; name:string; size:number; going:number; raceClass:number; trackBias?:number; event?:{id:string;name:string;effect:string;desc:string}; horses:Array<{number:number;name:string;ability:number;style:number;condition:number;horseId?:string;ownerName?:string;nickname?:string|null;person?:boolean;record?:{races:number;wins:number;seconds:number;thirds:number};recentRanks?:number[]}> }
const clock=(time:number)=>new Date(time).toLocaleTimeString('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit'});
const kp=(n:number)=>n.toLocaleString('ja-JP')+' KP';
const odd=(v:number)=>(v/10).toFixed(1)+'倍';
const clean=(text:string)=>text.replace(/[@`*_~<>|]/g,'');
const initialized=new WeakSet<object>();
export async function ensurePosts(env:KpEnv){
 if(initialized.has(env.DB))return;
 await env.DB.prepare('CREATE TABLE IF NOT EXISTS kp_posts(id TEXT PRIMARY KEY,body TEXT NOT NULL,at INTEGER NOT NULL,sent INTEGER NOT NULL DEFAULT 0)').run();
 // Keep the delivery cursor on unsent posts; a growing history must not be rescanned.
 await env.DB.prepare('CREATE INDEX IF NOT EXISTS kp_posts_ready ON kp_posts(at,id) WHERE sent=0').run();
 initialized.add(env.DB);
}
export function earningsWebhook(env:PostEnv){
 if(!env.KP_EARNINGS_WEBHOOK_URL)return null;
 const url=new URL(env.KP_EARNINGS_WEBHOOK_URL);
 if(url.protocol!=='https:'||url.hostname!=='discord.com'||!url.pathname.startsWith('/api/webhooks/'))throw Error('Invalid earnings webhook');
 return url;
}

/** How to buy from Discord, with the race's own start time filled in. */
const howToBet=(start:number)=>[`🎫 **Discordで馬券を買うてな！**　\`/bet\` と打って → **horse** で馬を選んで → **amount** に掛け金（例 500）を入れて送信や`,
 `-# ${clock(start-CLOSE_BEFORE)}まで受付やで。券種を選ばへんかったら1着当てや。100 KP単位・1週間で合計40万KPまで。買うた後は取り消せへんで。/keiba で出走表を見られるし、アプリの「勝負 → 競馬」でも買えるで`];
export function cardPost(card:Card,hash:string,festivalHash?:string,lateNamesake=false){
 const festival=card.event?.id==='festival',odds=raceOdds(card),brief=card.start>=FORM_REFORM_FROM&&!festival?raceBrief(card):null;
 return [`🏇 **${clean(card.name)}**`,
  `-# ${clock(card.start)}発走・${card.size}頭・コース ${GOINGS[card.going].label}｜締切 ${clock(card.start-CLOSE_BEFORE)}`,
   ...(brief?[`🧠 ${clean(brief.pace)}｜${clean(brief.bias)}`,`-# 市場オッズは参考値。馬場適性、展開、特別ルールを十分に織り込まない。`]:[]),
  '',`**出走馬**　倍率は 1着当て / ${placeSlots(card.size)}着以内当て`,
  ...card.horses.flatMap(h=>[`\`${String(h.number).padStart(2)}\` ${clean(h.name)}${h.nickname?`「${clean(h.nickname)}」`:''}　${festival?'倍率は非公開':'**'+odd(odds.win[h.number])+'** / '+odd(odds.place[h.number])}${brief?`｜調教${runningNotes(card,h).training}・馬場${runningNotes(card,h).trackFit}`:''}`,
   ...h.person?[lateNamesake?'-# 藤村20分遅刻特別レース：藤村号の入賞賞金・見舞金は0 KP':'-# 本人の名前の馬・見舞金つき']:h.ownerName?[`-# 馬主 ${clean(h.ownerName)}${brief&&h.record?`｜${h.record.races}戦${h.record.wins}勝 近走${(h.recentRanks??[]).slice(0,5).join('-')||'初出走'}`:''}`]:[]]),
  ...(card.event?['',`🌪️ **特別ルール：${clean(card.event.name)}**`,`🎯 ${clean(card.event.effect)}`,`-# ${clean(card.event.desc)}${festival?'':'／市場倍率はこの有利不利を完全には織り込まない'}`]:[]),
  ...(lateNamesake?['','🚨 **藤村号が入賞しても馬主の獲得KPは0！** 馬券の払戻しと他の馬の賞金は通常どおり。']:[]),
  '',...(festival?['🎆 **祭りの1枚！** 1人1枚、1,000 KP。オッズはゴールまで内緒や。','的中したら秘蔵倍率を適用。最大1億KP。指令の値札が小銭に見えるかもしれへんで。','`/bet` かActivityで購入。追加も変更もできへんで。',...(festivalHash?['配当抽選ハッシュ: `'+festivalHash+'`']:[])]:howToBet(card.start)),
  '',`💬 ${raceCatchphrase('card',String(card.id))}`,raceAside('card',String(card.id)),
  `-# 結果のハッシュ: \`${hash.slice(0,16)}…\`（発走後にシード値を公開するで）`].join('\n');
}
export function resultPost(card:Card,seed:string,bets:Array<Bet&{user:string}>,levelOf:(user:string)=>RoastLevel,titleOf:(user:string)=>string|undefined=()=>undefined,lateNamesake=false){
 const odds=raceOdds(card),order:number[]=raceResult(card,seed).order;
 const lines=[`🏁 **${clean(card.name)}** 結果出たで！`,`-# ${clock(card.start)}発走・${card.size}頭`,...(lateNamesake?['🚨 藤村号は入賞しても賞金・見舞金0 KP。他の馬の賞金・馬券払戻しには影響なし。']:[]),...(card.event?[`🌪️ 特別ルール：${clean(card.event.name)}（${clean(card.event.effect)}）`]:[]),'',
  ...order.slice(0,3).flatMap((n,i)=>{const h=card.horses[n-1];return [`${['🥇','🥈','🥉'][i]} ${i+1}着 ${n}番 **${clean(h.name)}**${i===0&&card.event?.id!=='festival'?`　1着当て ${odd(odds.win[n])}`:''}`,
   ...h.ownerName?[`-# 馬主 ${clean(h.ownerName)}・賞金 ${kp(lateNamesake&&h.person?0:prizeFor(card,i))}`]:[]];})];
 const byUser=new Map<string,Array<Bet>>();for(const b of bets)byUser.set(b.user,[...(byUser.get(b.user)??[]),b]);
 if(byUser.size)lines.push('','**馬券（同レースの全購入分を合算した収支）**');
 for(const [user,list] of byUser){
  const who=`<@${user}>${titleOf(user)?`「${clean(titleOf(user)!)}」`:''}`;
  const paid=list.reduce((n,b)=>n+b.payout,0),spent=list.reduce((n,b)=>n+b.amount,0);
  const profit=paid-spent,hits=list.filter(b=>b.status==='won');
  const balance=profit>0?`+${kp(profit)}`:profit<0?`−${kp(-profit)}`:'±0 KP';
  const icon=profit>0?'💰':profit<0?'💸':'⚖️';
  // Show losing tickets as well as winners; a winning place bet is not a profitable race by itself.
  const tickets=list.map(b=>`${b.horse}番${BET_TYPES[b.type].formal}${b.status==='won'?'○':'×'}`).join('・');
  const tone=hits.length?(profit>0?'win':'partial'):'loss';
  if(card.event?.id==='festival'&&paid>=1000000)lines.push('🎆🎆🎆',`**${who} ${paid>=100000000?'億り人誕生や！！':'富豪誕生！！'} 払戻し ${kp(paid)}！！**`);
  lines.push(`${icon} ${who}　収支 ${balance}（購入 ${kp(spent)} / 払戻 ${kp(paid)}）`,`-# 内訳 ${tickets}`,`🗯️ ${raceBanter(tone,levelOf(user),user+':'+card.id)}`);
 }
 if(card.event&&card.event.id!=='festival'){
  const winner=order[0],fav=card.horses.reduce((best,h)=>odds.win[h.number]<odds.win[best]?h.number:best,1);
  if(winner!==fav)lines.push('',`🎲 **${clean(card.event.name)}・波乱発生！** 1番人気の${clean(card.horses[fav-1].name)}は${order.indexOf(fav)+1}着。勝者${clean(card.horses[winner-1].name)}の単勝${odd(odds.win[winner])}！`);
  else lines.push('','🏆 **特別ルールでも1番人気が勝利！** 波乱の看板に騙されなかった強さ。');
 }
 lines.push('',`💬 ${raceCatchphrase('result',String(card.id))}`,raceAside('result',String(card.id)));
 lines.push(`-# シード値: \`${seed}\`（締切前のハッシュと一致するか画面で確かめられるで）`);
 return lines.join('\n');
}
/** The result (with every bettor's payout or loss and a roast) goes out for any race someone bet on, and always for
 * big races, crowns named after someone and an owner's win. The live broadcast shows the order only, so this is where
 * the bets are told; a race nobody bet on stays with the broadcast alone. */
export function worthPosting(card:Card,bets:Bet[],crowned=false,ownerWon=false){
 return Boolean(bigRaceName(card.start)||card.event||crowned||ownerWon||bets.length);
}
async function raceBets(env:KpEnv,guild:string,id:number){
 return (await env.DB.prepare("SELECT s.user,b.value FROM kp_state s,json_each(s.data,'$.raceBets') b WHERE s.guild=? AND json_extract(b.value,'$.raceId')=?").bind(guild,id).all<{user:string;value:string}>()).results.map(r=>({...JSON.parse(r.value) as Bet,user:r.user}));
}
export async function enqueue(env:KpEnv,id:string,body:string,now:number,embeds?:Array<{title?:string;description:string}>,components?:unknown[]){await env.DB.prepare('INSERT OR IGNORE INTO kp_posts(id,body,at) VALUES(?,?,?)').bind(id,JSON.stringify({content:body,allowed_mentions:{parse:['race-festival-hype:','race-festival-reminder:','fund-open:','fund-goal:'].some(x=>id.startsWith(x))&&body.startsWith('@everyone\n')?['everyone']:[]},...(embeds?.length?{embeds}:{}),...(components?.length?{components}:{})}),now).run();}
export function crownPost(c:{race:number;name:string;user:string;reason:string;kind?:string;special?:boolean}){
 if(c.kind===FUJIMURA_LATE_KIND)return [
  '🚨🏇 **藤村20分遅刻・終日反省競馬祭｜11月16日限定**',
  '『'+clean(c.name)+'』  '+clock(c.race)+'発走',
  '藤村号は1〜3着でも**馬主の獲得賞金0 KP**。他人が藤村号に投じた応援分の見舞金も0 KP。',
  '🎫 他の馬の賞金・全員の馬券購入／払い戻しは通常どおり。本人の既存KPや試合報酬を没収するものではない。',
  '🎙️「馬はゲートで待っとるぞ！ まず集合時間に来いや！」',
 ].join('\n');
 if(c.kind==='vdkseries')return [
  '🏇 **緊急特別開催｜VDK戦犯4連戦**',
  '『'+clean(c.name)+'』',
  clock(c.race)+'発走・馬券なしでも必ず開催',
  '🎙️「ここまで戦犯が続くなら、競馬場で再審査や！」',
  '馬券は発走15分前から `/bet` またはKESO PLAYの「勝負 → 競馬」で購入可能。馬券代・配当・着順は通常ルールどおり。',
  '※特別開催のためのKP徴収なし。既存の馬券、抽選結果、試合報酬は変更しません。',
 ].join('\n');
 if(c.special)return [
  '🏇 **緊急特別開催｜VDKやらかし追悼レース**',
  '『'+clean(c.name)+'』',
  clock(c.race)+'発走（0デスチャレンジ、試合終了直前に1デスで完全崩壊）',
  '🪦 0デスのまま終わるはずが、最後の最後に見事な1デスを献上。競馬場まで葬儀会場になりました。',
  '🎙️「守り抜いた0デス！……試合が終わるまで守れとは言ってへん！」',
  '馬券は発走15分前から /bet またはKESO PLAYの「勝負 → 競馬」で購入可能。無料特別開催でKP購入費はありません。',
  '※VDK本人の試合報酬や履歴は変更しません。',
 ].join('\n');
 return `🏇 『${clean(c.name)}』開催決定や！ ${clock(c.race)}発走（<@${c.user}> の${c.reason}にちなんで）\n発走15分前から \`/bet\`（馬を選んで掛け金を入れるだけや）か、アプリの「勝負 → 競馬」で馬券を買うてな。\n💬 ${raceCatchphrase('crown',String(c.race))}\n${raceAside('crown',String(c.race))}`;
}
export async function roastLevelsOf(env:KpEnv,mapping:KpMapping){
 const rows=(await env.DB.prepare("SELECT user,json_extract(data,'$.roastLevel') AS level FROM kp_state WHERE guild=?").bind(mapping.guildId).all<{user:string;level:string|null}>()).results;
 return (user:string):RoastLevel=>{const level=rows.find(r=>r.user===user)?.level;return validRoastLevel(level)?level:defaultRoastLevel(mapping,user);};
}

export async function queueRacePosts(env:PostEnv,mapping:KpMapping,now=Date.now(),crowns:Array<{race:number;name:string;user:string;reason:string;kind?:string;special?:boolean}>=[]){
 if(!earningsWebhook(env))return;
 await ensureRacing(env);await ensurePosts(env);
 await queueFestivalAnnouncements(env,now);
 await queueDeckRelease(env,now);
 // Dated satire news, delivered once by the existing durable post queue.
 if(now>=FUJIMURA_LATE_NEWS_FROM&&now<FUJIMURA_LATE_DAY_END&&Math.floor(now/60000)%5===0)
  await enqueue(env,'fujimura-late-breaking:20261115',FUJIMURA_LATE_BREAKING_NEWS,now);
 // Only a server-recorded and already fixed race can be announced as proof.
 // This row is written atomically with the owner's real horse entry.
 const proofRow=await env.DB.prepare('SELECT value FROM kp_settings WHERE key=?')
  .bind(FUJIMURA_PROOF_PREFIX+mapping.guildId).first<{value:string}>();
 const proof=proofRow?JSON.parse(proofRow.value) as {race:number;horse:string}:null;
 const proofHorseId=proof?.horse??'';
 for(const c of crowns)if(c.kind!==FUJIMURA_LATE_KIND||Math.floor((c.race-FUJIMURA_LATE_DAY_START)/3600000)%3===0)
  await enqueue(env,'race-crown:'+c.race,crownPost(c),now);
 // The card of a big race or a crown named after someone goes out once betting has opened for it.
 const open=openRaceStart(now),openCrown=await crownFor(env,mapping.guildId,open);
 if(proof?.race===open&&now>=open-RACE_INTERVAL&&now<open-CLOSE_BEFORE){
  const entries=await raceEntries(env,mapping,open);
  const card=raceCard(open,undefined,entries);
  const horse=card.horses.find((h:{horseId?:string})=>h.horseId===proofHorseId);
  if(horse){
   await enqueue(env,'horse-debut-proof:'+open,
    ['🏇 **藤村の馬、出走確定！**',
     `馬名「${clean(horse.name)}」は、${clock(open)}発走の${clean(card.name)}・${horse.number}番に正式登録されたで！`,
     `登録馬ID: \`${proofHorseId}\``,
     'SQLに馬名を実行させたわけやないで。正式な出走データを保存して、次は実際の着順を報告する。',
     '※初回限定の特別招待枠。通常のレースと階級が異なる場合がある。馬券・オッズ・勝敗は通常の処理に従う。'].join('\n'),now);
  }
 }
 if((bigRaceName(open)||openCrown||raceEvent(open)||proof?.race===open)&&now>=open-RACE_INTERVAL&&now<open-CLOSE_BEFORE){
  // A card is immutable once enqueued; skip expensive horse/seed reads
  // rather than reconstruct it every minute until betting closes.
  const present=await env.DB.prepare('SELECT 1 AS n FROM kp_posts WHERE id=?').bind('race-card:'+open).first();
  if(!present)await enqueue(env,'race-card:'+open,cardPost({...raceCard(open,undefined,await raceEntries(env,mapping,open)),...(openCrown?{name:openCrown.name}:{})},(await raceSeed(env,mapping.guildId,open)).hash,(await festivalTerms(env,mapping.guildId,open))?.hash,openCrown?.kind===FUJIMURA_LATE_KIND),now);
 }
 // Results: the last few races, once every bet on them is settled. Older races are never posted late.
 const latest=latestRaceStart(now);
 // Roast preferences only matter if a result is actually being queued.
 // Loading every wallet's roast level on idle ticks would scan kp_state.
 let levelOf:Awaited<ReturnType<typeof roastLevelsOf>>|null=null;
 for(let id=latest;id>latest-3*RACE_INTERVAL;id-=RACE_INTERVAL){
  if(now<id+RUN_MS)continue;
  // INSERT OR IGNORE keeps the published result immutable. Once this ID is
  // already queued (even if Discord delivery is pending), rebuilding the
  // exact same post cannot change it; skip the wallet JSON expansion.
  // A race decided not to be posted is remembered too, so its bets (a scan of every wallet's JSON) are not read
  // again every minute for the next 45 minutes.
  const already=await env.DB.prepare('SELECT 1 AS n FROM kp_posts WHERE id=? UNION ALL SELECT 1 FROM kp_race_post_skips WHERE guild=? AND race=?').bind('race-result:'+id,mapping.guildId,id).first();
  if(already)continue;
  const bets=await raceBets(env,mapping.guildId,id);
  if(bets.some(b=>b.status==='pending'))continue; // settled within a minute or two; check again
  const skip=()=>env.DB.prepare('INSERT OR IGNORE INTO kp_race_post_skips(guild,race) VALUES(?,?)').bind(mapping.guildId,id).run();
  const crown=await crownFor(env,mapping.guildId,id),entries=await raceEntries(env,mapping,id);
  if(!bets.length&&!bigRaceName(id)&&!raceEvent(id)&&!crown&&!entries.length){await skip();continue;}
  const seed=await env.DB.prepare('SELECT seed FROM kp_races WHERE guild=? AND id=?').bind(mapping.guildId,id).first<{seed:string}>();
  const card={...raceCard(id,undefined,entries),...(crown?{name:crown.name}:{})};
  const ownerWon=Boolean(seed)&&Boolean(card.horses[raceResult(card,seed!.seed).order[0]-1].ownerName);
  if(!worthPosting(card,bets,Boolean(crown),ownerWon)&&proof?.race!==id){await skip();continue;}
  if(seed){
   const debut=proof?.race===id?card.horses.find((h:{horseId?:string})=>h.horseId===proofHorseId):null;
   const proofResult=debut?`\n🏁 **藤村の馬「${clean(debut.name)}」が実際に出走、${raceResult(card,seed.seed).order.indexOf(debut.number)+1}着でゴール！** 馬名を含む出走表と結果が正常に処理されたで。`:'';
   levelOf??=await roastLevelsOf(env,mapping);
   const titles=await titlesOf(env,mapping.guildId);
   await enqueue(env,'race-result:'+id,resultPost(card,seed.seed,bets,levelOf,u=>titles.get(u),crown?.kind===FUJIMURA_LATE_KIND)
    +proofResult+(card.event?.id==='festival'?await festivalResultProof(env,mapping.guildId,id):''),now);
  }
 }
}
export async function flushRacePosts(env:PostEnv,limit=5){
 const url=earningsWebhook(env);if(!url)return 0;
 // Incoming webhooks support link buttons with this flag; custom interaction buttons require app ownership.
 url.searchParams.set('with_components','true');
 await ensurePosts(env);
 const rows=(await env.DB.prepare('SELECT id,body FROM kp_posts WHERE sent=0 ORDER BY at,id LIMIT ?').bind(limit).all<{id:string;body:string}>()).results;
 let sent=0;
 for(const row of rows){
  const body=JSON.parse(row.body);if(!body.components?.length)body.components=activityLaunchComponents();
  const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
  if(!response.ok){console.warn('earnings_post_pending',{status:response.status});break;}
  await env.DB.prepare('UPDATE kp_posts SET sent=1 WHERE id=?').bind(row.id).run();sent++;
 }
 return sent;
}

async function festivalResultProof(env:KpEnv,guild:string,id:number){const terms=await festivalTerms(env,guild,id);return terms?'\n🎆 **秘蔵倍率 ×'+terms.factor.toLocaleString('ja-JP')+' 解禁！** 当選馬券にはこの補正を適用（最大1億KP）。\n配当抽選シード: `'+terms.seed+'`':'';}

export async function queueFestivalAnnouncements(env:KpEnv,now:number){
 const hype=festivalHypeRace(now);
 if(hype!==null)await enqueue(env,`race-festival-hype:${hype}`,festivalHypeAnnouncement(hype),now);
 for(const {race,stage} of festivalReminders(now)){
  const id=`race-festival-reminder:${race}:${stage}`;
  const present=await env.DB.prepare('SELECT 1 AS n FROM kp_posts WHERE id=?').bind(id).first();
  if(!present)await enqueue(env,id,festivalAnnouncement(race,stage),now);
 }
}
