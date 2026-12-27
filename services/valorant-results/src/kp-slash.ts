import {escaTicket} from './esca-ticket.ts';
import {escalationRankReply,isEscalationRanking} from './escalation-rank-command.ts';
// @ts-expect-error Shared festival rules.
import {festivalRace,FESTIVAL_PRICE,RUN_MS} from '../../../js/racing.js';
import {skirmishState,skirmishPrompt} from './skirmish.ts';
import {startDmChallenge,dmChallengeStatus} from './dm-challenge.ts';
import {isKpRanking} from './kp-command.ts';
import {spikeStatus,spikeAdminStatus,purchaseSpikeHint} from './spike-awakening.ts';
import {initializeKp,newKpState} from './kp.ts';
import type {KpEnv,KpMapping} from './kp.ts';
import {ensureQuizKp} from './quiz-kp.ts';
import {ensureLoopKp,LOOP_FIXED_REWARDS} from './loop-kp.ts';
import {operateKp} from './kp-api.ts';
import {racingView} from './racing-kp.ts';
import {mlData} from './mleague.ts';
import {enqueue,ensurePosts} from './racing-posts.ts';
import {ensureMahjongClaims} from './mahjong-claims.ts';
import {ensureUnite,uniteUid} from './unite.ts';
import {nameGiftHorse,decideEntries} from './racing-horses.ts';
import {crownFor} from './racing-crowns.ts';
import {DEBT_INTEREST_TEXT,debtOf,ensureDebt} from './kp-debt.ts';
// @ts-expect-error The shared pure browser engine has no TypeScript declarations.
import {duelCpuLeft} from '../../../js/duel-bonus.js';
const CPU_MAX:number=duelCpuLeft(null,0).total;
// @ts-expect-error Shared browser engine.
import {hydrateMleague} from '../../../js/mleague.js';
// @ts-expect-error Shared browser engine.
import {openRaceStart,raceCard,raceOdds,placeSlots,payoutFor,hydrateRacing} from '../../../js/racing.js';
interface Slash {id:string;guild_id?:string;member?:{user?:{id:string}};data?:{name?:string;options?:Array<{name:string;type?:number;options?:unknown[];value?:unknown}>}}
// Discord accounts allowed to use /spike status user:@someone (2026-11-03 owner's request: this one ID only).
export const SPIKE_STATUS_VIEWERS=new Set(['606119536697278464']);
const clock=(at:number)=>new Date(at).toLocaleTimeString('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit'});
const clean=(s:string)=>s.replace(/[@`*_~<>|\r\n]/g,'');
const money=(n:number)=>n.toLocaleString('ja-JP')+' KP';
/** Resolve the requested clock using the interaction's creation time, not retry time. */
export function slashRace(time:unknown,id:string){
 if(typeof time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)||!/^\d{15,22}$/.test(id))throw Error('発走時刻は 21:00 の形で指定してください。/keiba で確認できます。');
 const created=Number((BigInt(id)>>22n)+1420070400000n),day=Math.floor((created+9*3600000)/86400000)*86400000-9*3600000;
 const [h,m]=time.split(':').map(Number),today=day+(h*60+m)*60000;
 return today+86400000===openRaceStart(created)?today+86400000:today;
}
const jstDate=(at:number)=>new Date(at+9*3600000).toISOString().slice(0,10);
const created=(id:string)=>Number((BigInt(id)>>22n)+1420070400000n);
const friendlyError=(error:unknown,fallback:string)=>{const message=error instanceof Error?error.message:'';return /[ぁ-んァ-ヶ一-龯]/.test(message)&&!/SQL|D1_|kp_/.test(message)?message:fallback;};
// ---- /kp bets: the member's own predictions and tickets ----
type OwnBet={festival?:boolean;match?:string;raceId?:number;player?:string;horse?:number;type:string;amount:number;odds:number;status:string;payout:number;time:number};
const md=(date:string)=>`${Number(date.slice(5,7))}/${Number(date.slice(8,10))}`;
async function myBets(env:KpEnv,mapping:KpMapping,user:string){
 // /kp bets only needs this member's saved bet slips. A full Activity
 // snapshot would also read stocks, 100-row KP/voice histories, all horses,
 // mastery, notices and M.LEAGUE views on *every* Discord invocation.
 const row=await env.DB.prepare('SELECT data FROM kp_state WHERE guild=? AND user=?').bind(mapping.guildId,user).first<{data:string}>();
 if(!row)return 'まだ予想・馬券はありません。';
 const raw=JSON.parse(row.data),state={...hydrateRacing(raw),...hydrateMleague(raw)};
 // A user with no M.LEAGUE bets does not need the official card D1 read.
 const d=state.mlBets.length?await mlData(env):null;
 const label=(b:OwnBet)=>{
  if(b.match){const f=d?.fixtures.find(x=>x.id===b.match);return `Mリーグ ${f?`${md(f.date)} ${f.table}卓 第${f.game}試合`:'試合'}・${clean(b.player??'')}の${b.type==='top'?'トップ':'ラス'}`;}
  const day=new Date((b.raceId??0)+9*3600000).toISOString();return `競馬 ${md(day.slice(0,10))} ${clock(b.raceId??0)}発走 ${b.horse}番 ${b.type==='place'?'複勝':'単勝'}`;
 };
 const all:OwnBet[]=[...(state.mlBets??[]),...(state.raceBets??[])].sort((a:OwnBet,b:OwnBet)=>b.time-a.time);
 const pending=all.filter(b=>b.status==='pending'),done=all.filter(b=>b.status!=='pending').slice(0,10);
 const odd=(b:OwnBet)=>`${(b.odds/10).toFixed(1)}倍`;
 const lines=[`🎫 **あなたの予想・馬券**`,'',`**未精算** ${pending.length}件・合計 ${money(pending.reduce((n,b)=>n+b.amount,0))}`];
 lines.push(...pending.slice(0,15).map(b=>`・${label(b)}　${money(b.amount)}（${b.festival&&Date.now()<(b.raceId??0)+RUN_MS?'倍率はゴールまで非公開':odd(b)+'・当たれば '+money(payoutFor(b.amount,b.odds))}）`));
 if(pending.length>15)lines.push(`・ほか ${pending.length-15}件`);
 if(!pending.length)lines.push('・なし');
 lines.push('',`**最近の精算**`);
 lines.push(...done.map(b=>b.status==='won'?`✅ ${label(b)}　的中 +${money(b.payout-b.amount)}（払戻し ${money(b.payout)}）`:b.status==='refunded'?`↩️ ${label(b)}　返金 ${money(b.payout)}`:`❌ ${label(b)}　外れ −${money(b.amount)}`));
 if(!done.length)lines.push('・まだありません');
 lines.push('','-# 競馬はゴールの約1分後に自動で精算するで。');
 return lines.join('\n').slice(0,1990);
}
/** A user option given as a mention (<@id>, <@!id>) or a bare ID. */
const discordUser=(value:unknown)=>String(value??'').trim().replace(/^<@!?(\d+)>$/,'$1');
/** Choices for /bet's horse field: the open race's horses with their odds, filtered by what was typed. Discord gives an
 * autocomplete three seconds, so only the open race is read (its crown and runners, side by side), not the whole view. */
export async function betChoices(env:KpEnv,interaction:Slash,override?:KpMapping,now=Date.now()):Promise<Array<{name:string;value:number}>>{
 const mapping=await initializeKp(env,override);if(!mapping)return [];
 const open=openRaceStart(now),[crown,entries]=await Promise.all([crownFor(env,mapping.guildId,open),decideEntries(env,mapping,open,now)]);
 const card={...raceCard(open,undefined,entries),...(crown?{name:crown.name}:{})},odds=raceOdds(card);
 const typed=String((interaction.data?.options as Array<{name:string;value?:unknown;focused?:boolean}>|undefined)?.find(o=>o.focused)?.value??'').trim();
 return card.horses.filter((h:{number:number;name:string})=>!typed||String(h.number)===typed||h.name.includes(typed))
  .map((h:{number:number;name:string})=>({name:`${h.number}番 ${h.name}　${festivalRace(open)?'祭りの倍率は非公開':'1着 '+(odds.win[h.number]/10).toFixed(1)+'倍・'+placeSlots(card.size)+'着内 '+(odds.place[h.number]/10).toFixed(1)+'倍'}｜${clock(open)}発走`.slice(0,100),value:h.number})).slice(0,25);
}
/** When the list is not ready in time, the gate numbers alone: the bet itself still checks the horse and fixes the odds. */
export function betFallbackChoices(now=Date.now()):Array<{name:string;value:number}>{
 const open=openRaceStart(now),size=raceCard(open).size;
 return Array.from({length:size},(_,i)=>({name:`${i+1}番（${festivalRace(open)?'祭りの倍率はゴール後に公開':'馬名・倍率の読み込みが遅れています。購入時に確定'}）｜${clock(open)}発走`.slice(0,100),value:i+1}));
}
/** An autocomplete answer within Discord's limit: the list if it is ready, otherwise the fallback. */
export async function withinDeadline<T>(work:Promise<T>,ms:number,fallback:()=>T):Promise<T>{
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{return await Promise.race([work,new Promise<T>(resolve=>{timer=setTimeout(()=>resolve(fallback()),ms);})]);}
 finally{clearTimeout(timer);}
}
export async function runKpCommand(env:KpEnv,interaction:Slash,override?:KpMapping,out?:{components?:unknown[];embeds?:unknown[]}):Promise<string>{
 const mapping=await initializeKp(env,override),user=interaction.member?.user?.id;
 if(!mapping||interaction.guild_id!==mapping.guildId||!user||!/^\d{15,22}$/.test(user))return 'このサーバーの本人の口座で利用してください。';
 const command=interaction.data?.name;if(!['esca','kp','spike','dm','keiba','bet','mleague','mbet','mclose','kpgrant','paifulink','unitelink','horsename','give'].includes(command??''))return '対応していないコマンドです。';
 if(command==='esca'&&interaction.data?.options?.length===1&&interaction.data.options[0].name==='ticket'&&interaction.data.options[0].type===1){
  const card=await escaTicket(env,mapping.guildId,user,interaction.id);
  if(out)out.components=card.components;
  return card.content;
 }
 if(command==='esca'&&interaction.data?.options?.length===1&&interaction.data.options[0].type===1&&['rank','ranking'].includes(interaction.data.options[0].name)){
  const option=interaction.data.options[0],values=option.options as Array<{name?:string;type?:number;value?:unknown}>|undefined;
  let target=user;
  if(option.name==='ranking'&&!isEscalationRanking(interaction))return '/esca ranking に追加の指定はいらへんで。';
  if(option.name==='rank'&&values?.length){
   if(values.length!==1||values[0].name!=='user'||values[0].type!==6||typeof values[0].value!=='string'||!/^\d{15,22}$/.test(values[0].value))return '/esca rank の user でメンバーを選んでな。';
   target=values[0].value;
  }
  const reply=await escalationRankReply(env,mapping.guildId,target,option.name==='ranking');if(out)out.embeds=reply.embeds;return reply.content+(target===user&&option.name==='rank'?'\n🎟️ プラチナⅠから指名免除券 → /esca ticket':'');
 }
 if(command==='esca')return '/esca rank か /esca ranking を選んでな。';
 if(command==='kp'&&interaction.data?.options?.some(o=>['rank','ranks'].includes(o.name)))return 'エスカランクは /esca rank、エスカ順位は /esca ranking に移動したで。';
 if(isKpRanking(interaction)){
  // A single server-side snapshot: current spendable KP, not stocks or lifetime earnings.
  const rows=(await env.DB.prepare('SELECT user,balance,RANK() OVER(ORDER BY balance DESC) AS rank,COUNT(*) OVER() AS total FROM kp_wallets WHERE guild=? ORDER BY balance DESC,user ASC LIMIT 10').bind(mapping.guildId).all<{user:string;balance:number;rank:number;total:number}>()).results;
  // 借KP: everyone who owes, largest first (they sit at 0 KP, so most are below the top ten).
  await ensureDebt(env);
  const debts=(await env.DB.prepare('SELECT user,amount FROM kp_debts WHERE guild=? AND amount>0 ORDER BY amount DESC,user ASC LIMIT 10').bind(mapping.guildId).all<{user:string;amount:number}>()).results;
  const owed=new Map(debts.map(d=>[d.user,d.amount]));
  return '🏆 **KP残高ランキング**\n'+(rows.length?rows.map(r=>`${r.rank}位　<@${r.user}>　**${money(r.balance)}**${owed.has(r.user)?`　💸借KP ${money(owed.get(r.user)!)}`:''}`).join('\n'):`まだ口座がありません。`)+'\n\n現在使えるKPの上位10人。同額は同順位。株・馬などの評価額は含みません。'+(rows.length?`（全${rows[0].total}人）`:'')
   +'\n\n💸 **借KP**\n'+(debts.length?debts.map(d=>`<@${d.user}>　**${money(d.amount)}**`).join('\n'):'いま借KPのある人はいません。');
 }
 const sub=interaction.data?.options?.length===1&&interaction.data.options[0].type===1&&!interaction.data.options[0].options?.length?interaction.data.options[0].name:null;
 if(command==='kp'&&interaction.data?.options?.length&&!['balance','bets'].includes(sub??''))return '/esca rank・/esca ranking・/kp balance・/kp bets・/kp ranking から選んでください。';
 // A verified guild interaction can open an empty wallet, never a starting credit.
 await ensureQuizKp(env);
 await env.DB.batch([
  env.DB.prepare('INSERT OR IGNORE INTO kp_participants(guild,user) VALUES(?,?)').bind(mapping.guildId,user),
  env.DB.prepare('INSERT OR IGNORE INTO kp_wallets(guild,user) VALUES(?,?)').bind(mapping.guildId,user),
  env.DB.prepare('INSERT OR IGNORE INTO kp_state(guild,user,data) VALUES(?,?,?)').bind(mapping.guildId,user,JSON.stringify(newKpState())),
 ]);
 const balance=async()=>Number((await env.DB.prepare('SELECT balance FROM kp_wallets WHERE guild=? AND user=?').bind(mapping.guildId,user).first<{balance:number}>())?.balance??0);
 if(command==='dm'){
  const opts=interaction.data?.options;
  if(!opts||opts.length!==1||opts[0].type!==1||opts[0].options?.length)return '利用できる操作は /dm start と /dm status だ。';
  return opts[0].name==='start'?startDmChallenge(env,mapping.guildId,user):opts[0].name==='status'?dmChallengeStatus(env,mapping.guildId,user):'利用できる操作は /dm start と /dm status だ。';
 }
 if(command==='spike'){
  const raw=interaction.data?.options;
  if(!raw||raw.length!==1||raw[0].type!==1)return '/spike status で育成状況を確認するか /spike hint でヒントを購入してください。';
  if(raw[0].name==='status'&&(!raw[0].options||!raw[0].options.length))return spikeStatus(env,mapping.guildId,user);
  // Only the owner's Discord account may look at another member's progress (private reply; read only).
  if(raw[0].name==='status'){
   const opts=raw[0].options as Array<{name?:string;type?:number;value?:unknown}>;
   if(opts.length!==1||opts[0].name!=='user'||opts[0].type!==6||typeof opts[0].value!=='string'||!/^\d{15,22}$/.test(opts[0].value))return '見たいメンバーを user で選んでください。';
   if(!SPIKE_STATUS_VIEWERS.has(user))return '他のメンバーの育成状況は運営だけが見られます。自分の状況は /spike status で確認できます。';
   return spikeAdminStatus(env,mapping.guildId,opts[0].value);
  }
  if(raw[0].name==='hint'){
   const opts=raw[0].options as Array<{name?:string;type?:number;value?:unknown}>|undefined;
   if(!opts||opts.length!==1||opts[0].name!=='role'||opts[0].type!==3)return 'ヒントを解放するロールを指定してください。';
   return purchaseSpikeHint(env,mapping.guildId,user,opts[0].value);
  }
  return '利用できる操作は /spike status と /spike hint です。';
 }
 if(command==='kp'&&sub==='bets')return myBets(env,mapping,user);
 if(command==='kp'){
  const owed=await debtOf(env,mapping.guildId,user);
  const rows=(await env.DB.prepare('SELECT delta,kind,at FROM kp_ledger WHERE guild=? AND user=? ORDER BY at DESC,id DESC LIMIT 5').bind(mapping.guildId,user).all<{delta:number;kind:string;at:number}>()).results;
  const kinds:Record<string,string>={skirmish:'スカーミッシュの受取',dividend:'株配当','stock-migration':'株の移行端数',voice:'通話',quiz:'QUIZ',match:'試合',operation:'購入・取引',prize:'競馬賞金',mahjong:'雀魂',grant:'手動調整',pvp:'直接対決・キルKP移動',duel:'決闘・賭けKP','duel-bonus':'決闘のボーナス','duel-pve':'CPU戦の報酬',unite:'ユナイト',debt:'借KP返済',gift:'プレゼント',ichigeki:'一撃札',sound:'サウンドボード','sound-pass':'サウンドボードの券',crowdfund:'クラウドファンディングの受取','crowdfund-refund':'クラウドファンディングの返金','crowdfund-doll':'身代わり人形'};
  const challenge=await skirmishState(env,mapping.guildId,user);const prompt=challenge?skirmishPrompt(challenge):null;if(prompt&&out)out.components=prompt.components;
  return (prompt?prompt.content+'\n\n':'')+'🪙 あなたの残高：**'+money(await balance())+'**\n'+(owed?`💸 借KP：**${money(owed)}**（${DEBT_INTEREST_TEXT}、上限なし。入ったKPから自動で返済。返し終わるまで株・馬・馬券・カジノ・高級品・指名は使えません）\n💪 KESO PLAYの決闘「CPU戦」は参加費なしで、1日最大${money(CPU_MAX)}稼げます。\n`:'')+(rows.length?'最近の入出金\n'+rows.map(r=>`${clock(r.at)} ${kinds[r.kind]??'口座'} ${r.delta>=0?'+':''}${money(r.delta)}`).join('\n'):'まだ入出金はありません。通話やQUIZで貯められます。')+'\n/keiba で出走表、/bet で馬券を買えます。';
 }
 // Discord may show the retired commands until it refreshes its list.
 if(['mleague','mbet','mclose'].includes(command??''))return 'Mリーグ予想は終了したで。いま買うてある予想は、結果が出たら自動で精算するで。';
 if(command==='horsename'){
  const named=await nameGiftHorse(env,mapping,user,interaction.data?.options?.find(o=>o.name==='name')?.value);
  if(named.post&&(env as {KP_EARNINGS_WEBHOOK_URL?:string}).KP_EARNINGS_WEBHOOK_URL){await ensurePosts(env);await enqueue(env,'horse-name:'+interaction.id,named.post,created(interaction.id));}
  return named.reply;
 }
 if(command==='give'){
  // One operation per interaction, so a retried delivery cannot give twice.
  const value=(key:string)=>interaction.data?.options?.find(o=>o.name===key)?.value;
  try{
   const {result}=await operateKp(env,mapping,user,'gift-'+interaction.id,'gift',{to:discordUser(value('user')),amount:value('amount'),message:value('message')??''}) as {result:{gift:{to:string;amount:number}}};
   return `🎁 <@${result.gift.to}> に **${money(result.gift.amount)}** をプレゼントしました。稼ぎchでもお知らせします。\n残高 ${money(await balance())}`;
  }catch(error){
   const message=error instanceof Error?error.message:'';
   return /[ぁ-んァ-ヶ一-龯]/.test(message)&&!/SQL|D1_|kp_/.test(message)?message:'プレゼントできたか確認できませんでした。/kp の残高を確認してください。';
  }
 }
 if(command==='unitelink'){
  // Admin-only. The next reads of the profile only record what is there; later ranked games are posted.
  const option=(key:string)=>interaction.data?.options?.find(o=>o.name===key)?.value;
  const target=discordUser(option('user')),uid=uniteUid(option('profile'));
  if(!/^\d{15,22}$/.test(target)||!uid)return '相手（@メンション か ユーザーID）と、UniteAPI のプロフィールURL（https://uniteapi.dev/p/数字）を指定してください。';
  await ensureUnite(env);
  const owner=await env.DB.prepare('SELECT user FROM unite_streaks WHERE guild=? AND uid=?').bind(mapping.guildId,uid).first<{user:string}>();
  if(owner&&owner.user!==target)return 'このプロフィールは別の口座に登録済みです。所有者の変更は自動では行いません。';
  await env.DB.batch([
   env.DB.prepare('DELETE FROM unite_links WHERE guild=? AND (user=? OR uid=?)').bind(mapping.guildId,target,uid),
   env.DB.prepare('INSERT INTO unite_links(guild,user,uid) VALUES(?,?,?)').bind(mapping.guildId,target,uid),
  ]);
  return `🔗 <@${target}> を UniteAPI（${uid}）と結び付けました。数分後から、ランクマッチの結果をアカンbotで速報し、勝ち +4,000〜8,000（連勝で変動）＋ポケモン別ボーナス +1,000〜5,000／負け −100〜500 KP を精算します。プロフィールが非公開だと読めません。`;
 }
 if(command==='paifulink'){
  // Admin-only. Replaces any earlier link of either side, so a wrong link is fixed by linking again.
  const option=(key:string)=>interaction.data?.options?.find(o=>o.name===key)?.value;
  const target=discordUser(option('user')),account=Number(option('account'));
  if(!/^\d{15,22}$/.test(target)||!Number.isSafeInteger(account)||account<1)return '相手（@メンション か ユーザーID）と雀魂のアカウントIDを指定してください。';
  await ensureMahjongClaims(env);
  await env.DB.batch([
   env.DB.prepare('DELETE FROM kp_mahjong_links WHERE guild=? AND (user=? OR account=?)').bind(mapping.guildId,target,account),
   env.DB.prepare('INSERT INTO kp_mahjong_links(guild,user,account) VALUES(?,?,?)').bind(mapping.guildId,target,account),
  ]);
  return `🔗 <@${target}> を雀魂アカウント ${account} と結び付けました。これ以降に見つかった対局は自動で精算します。`;
 }
 if(command==='kpgrant'){
  // Admin-only (checked before deferring). One ledger row per interaction, so a retried delivery
  // cannot pay twice; a negative amount takes no more than the balance (wallets cannot go below 0).
  const value=(key:string)=>interaction.data?.options?.find(o=>o.name===key)?.value;
  const target=discordUser(value('user')),amount=Number(value('amount')),reason=clean(String(value('reason')??'').trim()).slice(0,60);
  const milestone=String(value('loop_milestone')??''),asLoop=milestone!=='';
  if(!/^\d{15,22}$/.test(target)||!Number.isSafeInteger(amount)||!amount||!reason)return '相手・0以外のKP・理由を指定してください。';
  if(asLoop){
   if(!Object.hasOwn(LOOP_FIXED_REWARDS,milestone)||amount!==LOOP_FIXED_REWARDS[milestone])
    return 'LOOP代替付与は報酬の種類に決まっている額を正確に入力してください。対象は1,000／50,000／300,000 KPです。';
   await ensureLoopKp(env);
  }else if(Math.abs(amount)>100000)return '通常の手動付与は±10万KPまでです。';
  const loopId='loop:'+mapping.guildId+':'+target+':'+milestone,proof='manual-grant:'+interaction.id;
  await env.DB.batch([
   env.DB.prepare('INSERT OR IGNORE INTO kp_participants(guild,user) VALUES(?,?)').bind(mapping.guildId,target),
   env.DB.prepare('INSERT OR IGNORE INTO kp_wallets(guild,user) VALUES(?,?)').bind(mapping.guildId,target),
   env.DB.prepare('INSERT OR IGNORE INTO kp_state(guild,user,data) VALUES(?,?,?)').bind(mapping.guildId,target,JSON.stringify(newKpState())),
   ...(asLoop?[
    // The existing kp_loop_apply trigger creates the ONE ledger credit. A later signed LOOP
    // delivery uses this exact (guild,user,milestone) unique key and cannot pay again.
    env.DB.prepare('INSERT INTO kp_loop_events(id,guild,user,milestone,evidence,amount,completed_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(guild,user,milestone) DO NOTHING').bind(loopId,mapping.guildId,target,milestone,proof,amount,created(interaction.id)),
   ]:[
    env.DB.prepare(`INSERT OR IGNORE INTO kp_ledger(id,guild,user,delta,kind,at) SELECT ?,?,?,CASE WHEN ?<0 THEN -MIN(-?,balance) ELSE ? END,'grant',? FROM kp_wallets WHERE guild=? AND user=?`)
     .bind('grant:'+interaction.id,mapping.guildId,target,amount,amount,amount,created(interaction.id),mapping.guildId,target),
   ]),
  ]);
  if(asLoop){
   const row=await env.DB.prepare('SELECT amount,evidence FROM kp_loop_events WHERE id=?').bind(loopId).first<{amount:number;evidence:string}>();
   const after=Number((await env.DB.prepare('SELECT balance FROM kp_wallets WHERE guild=? AND user=?').bind(mapping.guildId,target).first<{balance:number}>())?.balance??0);
   if(row?.evidence!==proof)return `⚠️ <@${target}> の LOOP「${milestone}」はすでに支給済みです。追加付与なし。残高 ${money(after)}`;
   const silent=value('silent')===true;
   // Announcements are deduplicated by interaction ID. No separate 'grant' ledger row.
   if(!silent&&(env as {KP_EARNINGS_WEBHOOK_URL?:string}).KP_EARNINGS_WEBHOOK_URL){await ensurePosts(env);await enqueue(env,'kp-grant:'+interaction.id,`🎁 <@${target}> に +${money(amount)}（LOOP ${milestone} 代替・${reason}）`,created(interaction.id));}
   return `🎁 <@${target}> に +${money(amount)}（LOOP ${milestone} 代替・${reason}）。残高 ${money(after)}\nLOOPの同じ達成IDから再送されても二重払いされません。`+(silent?'\n🤫 通知なし（稼ぎchには投稿していません）':'');
  }
  const row=await env.DB.prepare('SELECT delta FROM kp_ledger WHERE id=?').bind('grant:'+interaction.id).first<{delta:number}>();
  const moved=Number(row?.delta??0),signed=(moved<0?'−':'+')+money(Math.abs(moved));
  const after=Number((await env.DB.prepare('SELECT balance FROM kp_wallets WHERE guild=? AND user=?').bind(mapping.guildId,target).first<{balance:number}>())?.balance??0);
  // silent: nothing is posted anywhere; the reply is ephemeral like every /kpgrant reply.
  const silent=value('silent')===true;
  if(!silent&&(env as {KP_EARNINGS_WEBHOOK_URL?:string}).KP_EARNINGS_WEBHOOK_URL){await ensurePosts(env);await enqueue(env,'kp-grant:'+interaction.id,`🎁 <@${target}> に ${signed}（${reason}）`,created(interaction.id));}
  return `🎁 <@${target}> に ${signed}（${reason}）。残高 ${money(after)}`+(silent?'\n🤫 通知なし（稼ぎchには投稿していません）':'');
 }
 if(command==='keiba'){
  const view=await racingView(env,mapping),open=view.open,card={...raceCard(open.id,undefined,open.entries),...(open.crown?{name:open.crown}:{})},odds=raceOdds(card),festival=festivalRace(card.start);
  return [`🏇 **${clean(card.name)}**`,`-# ${clock(open.id)}発走・${card.size}頭｜締切 ${clock(card.closeAt)}`,
   '',`**出走馬**　倍率は 1着当て / ${placeSlots(card.size)}着以内当て`,
   ...card.horses.map((h:{number:number;name:string})=>`\`${String(h.number).padStart(2)}\` ${clean(h.name)}　${festival?'倍率は非公開':'**'+(odds.win[h.number]/10).toFixed(1)+'倍** / '+(odds.place[h.number]/10).toFixed(1)+'倍'}`),
   ...(festival?['🎆 **祭りの馬券は1人1枚・1,000 KP。オッズはゴールまで秘密や。**']:[]),
   '',`🎫 **買い方**　\`/bet\` と打って、horse で馬を選んでな。amount に掛け金（祭りは1,000、それ以外は例500）を入れて送信や`,
   `-# 券種は選ばなければ1着当て（${placeSlots(card.size)}着以内当てにもできる）／100 KP単位・1週間で合計40万KPまで・購入後の取消不可・この返答は本人にだけ表示`].join('\n');
 }
 const options=interaction.data?.options??[];
 const value=(key:string)=>options.find(o=>o.name===key)?.value;
 try{
  // The race taking bets when the command was sent; an old client may still send race:HH:MM, which must match it.
  const raceId=value('race')===undefined?openRaceStart(created(interaction.id)):slashRace(value('race'),interaction.id);
  const result=await operateKp(env,mapping,user,interaction.id,'race-bet',{raceId,horse:value('horse'),amount:value('amount'),type:value('type')??'win'}) as {result:{bet:{raceId:number;horse:number;amount:number;odds:number;type:string;festival?:boolean}}};
  const bet=result.result.bet,view=await racingView(env,mapping,created(interaction.id)),card=raceCard(bet.raceId,undefined,view.open.id===bet.raceId?view.open.entries:undefined);
  const name=view.open.id===bet.raceId&&view.open.crown?view.open.crown:card.name,horse=card.horses[bet.horse-1]?.name??'';
  return [`🎫 **馬券を購入したで！**`,`${clean(name)}（${clock(bet.raceId)}発走）`,`**${bet.horse}番 ${clean(horse)}** の${bet.type==='win'?'1着当て':placeSlots(card.size)+'着以内当て'}`,
   bet.festival?'祭りの1枚を受け付けたで。倍率はゴールまで内緒や。':`掛け金 ${money(bet.amount)} × 確定倍率 ${(bet.odds/10).toFixed(1)}倍 ＝ 当たれば ${money(Math.floor(bet.amount*bet.odds/10))}`,`残高 ${money(await balance())}`,'-# 買うた後は取り消せへんで。結果と払戻しは自動で反映するで。'].join('\n');
 }catch(error){
  const message=error instanceof Error?error.message:'';
  return /[ぁ-んァ-ヶ一-龯]/.test(message)&&!/SQL|D1_|kp_/.test(message)?message:'購入結果を確認できへんかったわ。Activityの馬券履歴と /kp の残高を確かめてな。';
 }
}
