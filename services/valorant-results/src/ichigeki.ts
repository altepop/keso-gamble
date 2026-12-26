import type {KpEnv} from './kp.ts';
import {schemaMark} from './schema-marker.ts';
import {ensureDebt} from './kp-debt.ts';
import {enqueue,ensurePosts} from './racing-posts.ts';
import {ensureLuxury} from './luxury.ts';
// @ts-expect-error The shared pure browser engine has no TypeScript declarations.
import {ICHIGEKI_SALE_START} from '../../../js/luxury.js';
// 一撃札 (/ichigeki): a double-or-nothing on the last 借KP repayment. 丁 (even) repays the same amount once more, never past
// 0; 半 (odd) puts it back on the debt. Someone without 借KP plays what the last match paid (relics included) instead: 丁 pays
// it once more, 半 takes it back, never past what is left in the wallet. Both sides use the same stake, so the expected value is 0.
// A draw is one insert into kp_ichigeki_rolls; its trigger moves the debt, spends the ticket and closes the repayment.
const DAY=86_400_000,JST=9*3_600_000;
/** Smaller repayments (voice chat pays 15 KP every five minutes) never replace a real one. */
export const ICHIGEKI_MIN=500;
export const ICHIGEKI_TICKETS=2;
/** A match and its relic bonus may be repaid by two cron runs: repayments this close count as one. */
export const ICHIGEKI_MERGE_MS=3*60_000;
/** Only the latest repayment counts, and only while it is fresh: no waiting to pick the best one. */
export const ICHIGEKI_VALID_MS=15*60_000;
export const ICHIGEKI_SUSPENSE_MS=5_000;
/** The kinds of ticket, in button order. Each one held gets its own button on the card, so the player picks which to use.
 * The bought ones have no counter: what is left is always purchases (kp_luxury) minus draws (kp_ichigeki_rolls). */
export const ICHIGEKI_KINDS={free:{name:'お試し札',emoji:'🎴'},goka:{name:'業火の一撃札',emoji:'🔥'},book:{name:'丁半の回数札',emoji:'🎟️'},license:{name:'壺振りの黒免状',emoji:'🏮'}} as const;
export const ICHIGEKI_BOOK_USES=5;
export const ICHIGEKI_BOOK_MAX=10;
export const ICHIGEKI_LICENSE_WEEKLY=2;
export const ICHIGEKI_TITLE='壺振り';
export type IchigekiKind=keyof typeof ICHIGEKI_KINDS;
/** ig:<ticket>:<user>:<confirmed stake>:<wallet version of the repayment>, or igw:…:<time of the match credit> for a wallet draw */
export const ICHIGEKI_BUTTON=/^ig(w?):([a-z]{1,10}):(\d{15,22}):(\d{1,16}):(\d{1,16})$/;
/** 「今はやめとく」 on the card: only the buttons go, the ticket and the repayment stay. */
export const ICHIGEKI_LATER=/^igno:(\d{15,22})$/;
export const ichigekiDay=(now:number)=>Math.floor((now+JST)/DAY);
/** Months counted at 0:00 JST on each month's first Saturday, when the free ticket arrives. */
export function ichigekiMonth(now:number){
 const d=new Date(now+JST),first=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1)).getUTCDay();
 const saturday=1+(6-first+7)%7;
 return d.getUTCFullYear()*12+d.getUTCMonth()-(d.getUTCDate()<saturday?1:0);
}
/** First day (as ichigekiDay) of the shop week, which starts on Saturday at 0:00 JST. Day 0 was a Thursday. */
export const ichigekiWeekStart=(now:number)=>Math.floor((ichigekiDay(now)-2)/7)*7+2;
/** Uses left per kind, for a query whose alias `s` has guild and user. 業火 is lost by losing; the licence has weekly uses. */
const bought=(item:string)=>`(SELECT COUNT(*) FROM kp_luxury l WHERE l.guild=s.guild AND l.user=s.user AND l.item='ichigeki-${item}')`;
const drawn=(ticket:string,more='')=>`(SELECT COUNT(*) FROM kp_ichigeki_rolls r WHERE r.guild=s.guild AND r.user=s.user AND r.ticket='${ticket}'${more})`;
const LEFT={goka:`(${bought('goka')}-${drawn('goka',' AND (r.die1+r.die2)%2=1')})`,book:`(${bought('book')}*${ICHIGEKI_BOOK_USES}-${drawn('book')})`,
 license:(now:number)=>`(CASE WHEN ${bought('license')}>0 THEN ${ICHIGEKI_LICENSE_WEEKLY}-${drawn('license',` AND r.day>=${ichigekiWeekStart(now)}`)} ELSE 0 END)`};
const ready=new WeakSet<object>();
export async function ensureIchigeki(env:KpEnv){
 if(ready.has(env.DB))return;
 await ensureDebt(env);await ensureLuxury(env);
 const schema=[
  // granted=0: the two launch tickets are untouched and no month has been counted yet.
  `CREATE TABLE IF NOT EXISTS kp_ichigeki_state(guild TEXT NOT NULL,user TEXT NOT NULL,free INTEGER NOT NULL DEFAULT ${ICHIGEKI_TICKETS} CHECK(free BETWEEN 0 AND ${ICHIGEKI_TICKETS}),granted INTEGER NOT NULL DEFAULT 0,receipt TEXT,amount INTEGER NOT NULL DEFAULT 0 CHECK(amount>=0),since INTEGER NOT NULL DEFAULT 0,repaid_at INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(guild,user))`,
  `CREATE TABLE IF NOT EXISTS kp_ichigeki_rolls(guild TEXT NOT NULL,user TEXT NOT NULL,receipt TEXT NOT NULL,day INTEGER NOT NULL,ticket TEXT NOT NULL,stake INTEGER NOT NULL CHECK(typeof(stake)='integer' AND stake>0),die1 INTEGER NOT NULL CHECK(die1 BETWEEN 1 AND 6),die2 INTEGER NOT NULL CHECK(die2 BETWEEN 1 AND 6),debt_before INTEGER NOT NULL,interaction TEXT NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(guild,user,receipt))`,
  // Once a day for all tickets together, except 業火, which is limited only by losing it.
  `CREATE UNIQUE INDEX IF NOT EXISTS kp_ichigeki_rolls_day ON kp_ichigeki_rolls(guild,user,day) WHERE ticket!='goka'`,
  `CREATE INDEX IF NOT EXISTS kp_luxury_ichigeki ON kp_luxury(guild,user,item)`,
  // Only automatic repayments (ids 'repay:…') open a draw; a won draw ('ichigeki:…') never opens another.
  // since names the debt: a repayment of a debt that was cleared cannot be used on a later one.
  // Only the latest repayment is kept: the next one replaces it.
  `CREATE TRIGGER IF NOT EXISTS kp_ichigeki_receipt AFTER INSERT ON kp_debt_events WHEN NEW.kind='repay' AND substr(NEW.id,1,6)='repay:' AND NEW.amount<=-${ICHIGEKI_MIN} BEGIN
   INSERT INTO kp_ichigeki_state(guild,user,receipt,amount,since,repaid_at) SELECT NEW.guild,NEW.user,NEW.id,-NEW.amount,since,NEW.at FROM kp_debts WHERE guild=NEW.guild AND user=NEW.user
   ON CONFLICT(guild,user) DO UPDATE SET
    amount=CASE WHEN receipt IS NOT NULL AND since=excluded.since AND excluded.repaid_at-repaid_at<=${ICHIGEKI_MERGE_MS} THEN amount+excluded.amount ELSE excluded.amount END,
    repaid_at=CASE WHEN receipt IS NOT NULL AND since=excluded.since AND excluded.repaid_at-repaid_at<=${ICHIGEKI_MERGE_MS} THEN repaid_at ELSE excluded.repaid_at END,
    receipt=CASE WHEN receipt IS NOT NULL AND since=excluded.since AND excluded.repaid_at-repaid_at<=${ICHIGEKI_MERGE_MS} THEN receipt ELSE excluded.receipt END,
    since=excluded.since;
  END`,
  // The last match that paid this member, by its ledger row; relic, lottery and penalty rows of the same match are added to it.
  // Every new match replaces it, a lost one too.
  `CREATE TABLE IF NOT EXISTS kp_ichigeki_earned(guild TEXT NOT NULL,user TEXT NOT NULL,receipt TEXT,amount INTEGER NOT NULL DEFAULT 0,at INTEGER NOT NULL,PRIMARY KEY(guild,user))`,
  `CREATE TRIGGER IF NOT EXISTS kp_ichigeki_earn AFTER INSERT ON kp_ledger WHEN NEW.kind IN('match','relic','unite','mahjong','skirmish') BEGIN
   INSERT INTO kp_ichigeki_earned(guild,user,receipt,amount,at) SELECT NEW.guild,NEW.user,NEW.id,NEW.delta,NEW.at WHERE NEW.kind IN('unite','mahjong','skirmish') OR (NEW.kind='match' AND EXISTS(SELECT 1 FROM kp_events WHERE id=NEW.id))
    ON CONFLICT(guild,user) DO UPDATE SET receipt=excluded.receipt,amount=excluded.amount,at=excluded.at;
   UPDATE kp_ichigeki_earned SET amount=amount+NEW.delta WHERE guild=NEW.guild AND user=NEW.user AND NEW.kind IN('match','relic') AND NEW.id IN('relic:'||receipt,'spike-comp:'||receipt,'esc-extra:'||receipt,'penalty:'||receipt);
  END`,
  // A wallet draw has the receipt 'earn:<ledger id>', its debt_before is the wallet balance, and it writes one ledger row.
  // kp_debt_events accepts only borrow / interest / repay, so a win is a 'repay' and a loss a 'borrow' under an 'ichigeki:' id.
  `CREATE TRIGGER IF NOT EXISTS kp_ichigeki_apply AFTER INSERT ON kp_ichigeki_rolls BEGIN
   INSERT INTO kp_debt_events(id,guild,user,amount,kind,at) SELECT 'ichigeki:'||NEW.receipt,NEW.guild,NEW.user,CASE WHEN (NEW.die1+NEW.die2)%2=0 THEN -NEW.stake ELSE NEW.stake END,CASE WHEN (NEW.die1+NEW.die2)%2=0 THEN 'repay' ELSE 'borrow' END,NEW.at WHERE substr(NEW.receipt,1,5)!='earn:';
   INSERT INTO kp_ledger(id,guild,user,delta,kind,at) SELECT 'ichigeki:'||NEW.receipt,NEW.guild,NEW.user,CASE WHEN (NEW.die1+NEW.die2)%2=0 THEN NEW.stake ELSE -NEW.stake END,'ichigeki',NEW.at WHERE substr(NEW.receipt,1,5)='earn:';
   UPDATE kp_ichigeki_state SET free=free-(NEW.ticket='free'),receipt=NULL,amount=0 WHERE guild=NEW.guild AND user=NEW.user AND NEW.ticket IN('free','goka','book','license');
   SELECT CASE WHEN changes()!=1 THEN RAISE(ABORT,'ichigeki ticket missing') END;
   UPDATE kp_ichigeki_earned SET receipt=NULL,amount=0 WHERE guild=NEW.guild AND user=NEW.user;
  END`,
 ];
 const mark=await schemaMark(env,'ichigeki',schema);if(mark.done){ready.add(env.DB);return;}
 // Earlier releases settled only 借KP draws, or only the free ticket, and allowed one draw a day of any kind. Their trigger and
 // index are replaced once, under the same names, so an old Worker that is still running cannot add them back next to the new ones.
 const old=(await env.DB.prepare("SELECT type,name FROM sqlite_master WHERE (name='kp_ichigeki_apply' AND sql NOT LIKE '%goka%') OR (name='kp_ichigeki_rolls_day' AND sql NOT LIKE '%goka%')").all<{type:string;name:string}>()).results;
 await env.DB.batch([...[...old.map(o=>`DROP ${o.type==='index'?'INDEX':'TRIGGER'} IF EXISTS ${o.name}`),...schema].map(sql=>env.DB.prepare(sql)),...mark.record]);
 ready.add(env.DB);
}
interface Roll {ticket:string;day:number;receipt:string;stake:number;die1:number;die2:number;debt_before:number;interaction:string;at:number}
interface View {free:number;goka:number;book:number;license:number;licensed:number;receipt:string|null;amount:number;repaid_at:number;current:number;debt:number;balance:number;earned:number;earned_at:number}
const heldTickets=(v:View):Array<{kind:IchigekiKind;count:number}>=>(['free','goka','book','license'] as const).map(kind=>({kind,count:v[kind]})).filter(t=>t.count>0);
const kp=(n:number)=>n.toLocaleString('ja-JP')+' KP';
const won=(r:Roll)=>(r.die1+r.die2)%2===0;
const wallet=(r:Roll)=>r.receipt.startsWith('earn:');
const after=(r:Roll)=>r.debt_before+(won(r)===wallet(r)?r.stake:-r.stake);
const purse=(r:Roll)=>wallet(r)?'所持KP':'借KP';
/** Adds the monthly tickets due since the last look; at most two are held. */
async function readView(env:KpEnv,guild:string,user:string,now:number){
 const month=ichigekiMonth(now);
 await env.DB.prepare(`INSERT INTO kp_ichigeki_state(guild,user,granted) SELECT guild,user,? FROM kp_wallets WHERE guild=? AND user=?
  ON CONFLICT(guild,user) DO UPDATE SET free=CASE WHEN granted=0 THEN free ELSE MIN(${ICHIGEKI_TICKETS},free+excluded.granted-granted) END,granted=excluded.granted WHERE granted<excluded.granted`).bind(month,guild,user).run();
 return env.DB.prepare(`SELECT s.free,${LEFT.goka} AS goka,${LEFT.book} AS book,${LEFT.license(now)} AS license,${bought('license')} AS licensed,s.receipt,s.amount,s.repaid_at,(s.since=COALESCE(d.since,-1)) AS current,COALESCE(d.amount,0) AS debt,w.balance,COALESCE(e.amount,0) AS earned,COALESCE(e.at,0) AS earned_at FROM kp_ichigeki_state s JOIN kp_wallets w ON w.guild=s.guild AND w.user=s.user LEFT JOIN kp_debts d ON d.guild=s.guild AND d.user=s.user LEFT JOIN kp_ichigeki_earned e ON e.guild=s.guild AND e.user=s.user WHERE s.guild=? AND s.user=?`).bind(guild,user).first<View>();
}
/** What /item lists: the tickets held now, with what is left of each. */
export async function ichigekiHeld(env:KpEnv,guild:string,user:string,now=Date.now()){
 await ensureIchigeki(env);
 const v=await readView(env,guild,user,now);
 return v?heldTickets(v).map(t=>({...ICHIGEKI_KINDS[t.kind],kind:t.kind,left:ticketLeft(t)})):[];
}
const ticketLeft=(t:{kind:IchigekiKind;count:number})=>t.kind==='book'?`残り${t.count}回`:t.kind==='license'?`今週あと${t.count}回`:t.kind==='goka'?'負けたら燃え尽きる':`残り${t.count}枚`;
/** Today's draws, newest first. */
const rollsOf=async(env:KpEnv,guild:string,user:string,now:number)=>(await env.DB.prepare('SELECT ticket,day,receipt,stake,die1,die2,debt_before,interaction,at FROM kp_ichigeki_rolls WHERE guild=? AND user=? AND day=? ORDER BY at DESC').bind(guild,user,ichigekiDay(now)).all<Roll>()).results;
/** How many of each bought ticket this member has, and why another one cannot be bought now (null: it can). `full` leaves out the
 * sale date and the weekly and monthly purchase limits: crowdfunding rewards obey only how many can be held. */
export async function ichigekiShop(env:KpEnv,guild:string,user:string,now=Date.now()):Promise<Record<string,{held:string|null;blocked:string|null;full:boolean}>>{
 await ensureIchigeki(env);
 const s=(await env.DB.prepare(`SELECT ${LEFT.goka} AS goka,${LEFT.book} AS book,${bought('license')} AS license,(SELECT MAX(created_at) FROM kp_luxury l WHERE l.guild=s.guild AND l.user=s.user AND l.item='ichigeki-goka' AND l.id NOT LIKE 'lux-fund-%') AS goka_at,(SELECT MAX(created_at) FROM kp_luxury l WHERE l.guild=s.guild AND l.user=s.user AND l.item='ichigeki-book' AND l.id NOT LIKE 'lux-fund-%') AS book_at FROM (SELECT ? AS guild,? AS user) s`).bind(guild,user).first<{goka:number;book:number;license:number;goka_at:number|null;book_at:number|null}>())!;
 const early=now<ICHIGEKI_SALE_START?'12/26(土) 0:00 発売':null;
 return {
  'ichigeki-goka':{full:s.goka>0,held:s.goka>0?'1枚':null,blocked:early??(s.goka>0?'もう持っています':s.goka_at!==null&&ichigekiMonth(s.goka_at)===ichigekiMonth(now)?'今月は購入済み（次は毎月最初の土曜 0:00）':null)},
  'ichigeki-book':{full:s.book+ICHIGEKI_BOOK_USES>ICHIGEKI_BOOK_MAX,held:s.book>0?s.book+'回分':null,blocked:early??(s.book_at!==null&&ichigekiDay(s.book_at)>=ichigekiWeekStart(now)?'今週は購入済み（次は土曜 0:00）':s.book+ICHIGEKI_BOOK_USES>ICHIGEKI_BOOK_MAX?`持てるのは${ICHIGEKI_BOOK_MAX}回分まで`:null)},
  'ichigeki-license':{full:s.license>0,held:s.license>0?'1枚':null,blocked:early??(s.license>0?'もう持っています':null)},
 };
}
/** The private card: tickets, what is at stake, both outcomes, and the button when a draw is possible. */
export async function ichigekiCard(env:KpEnv,guild:string,user:string,now=Date.now()):Promise<{content:string;components:unknown[]}>{
 await ensureIchigeki(env);
 const v=await readView(env,guild,user,now);
 if(!v)return {content:'KP口座が見つからへんで。口座のあるメンバーだけ使えるで。',components:[]};
 const left=ticketLeft;
 const held=heldTickets(v),names=held.map(t=>ICHIGEKI_KINDS[t.kind].name+(t.kind==='book'?` ${t.count}回`:t.kind==='license'?`（${left(t)}）`:` ${t.count}枚`));
 if(v.licensed&&v.license<=0)names.push(ICHIGEKI_KINDS.license.name+'（今週はもう使い切った）');
 const head=`🎴 **一撃札**　${names.join('・')||'なし'}\n-# お試し札は毎月最初の土曜0時に1枚届く（最大${ICHIGEKI_TICKETS}枚）・使えるのは1日1回${v.goka>0?'（業火の一撃札だけは勝つ限り何度でも）':''}`;
 const text=(line:string)=>({content:head+'\n\n'+line,components:[]});
 const rolls=await rollsOf(env,guild,user,now),daily=rolls.find(r=>r.ticket!=='goka');
 // The result stays hidden here until the draw on screen has finished.
 if(rolls.length&&now-rolls[0].at<ICHIGEKI_SUSPENSE_MS+3_000)return text('🎲 いま壺を振ってるところや。');
 const outcome=(r:Roll)=>`${won(r)?'**丁・勝ち**':'**半・負け**'}（${purse(r)} ${kp(r.debt_before)} → ${kp(after(r))}）`;
 const tickets=held.filter(t=>t.kind==='goka'||!daily);
 if(daily&&!tickets.length)return text(`今日はもう勝負済みや。結果は${outcome(rolls[0])}。\nまた0時を過ぎたら切れるで。`);
 const last=rolls.length?`-# さっきの勝負は${outcome(rolls[0])}\n`:'';
 const minutes=ICHIGEKI_VALID_MS/60_000,noTicket='いま使える札がないで。次のお試し札は毎月最初の土曜0時や。KESO PLAYの「高級品」でも札を売ってるで。';
 const deadline=(at:number)=>`⏰ 勝負できるのは <t:${Math.floor((at+ICHIGEKI_VALID_MS)/1000)}:t> まで（<t:${Math.floor((at+ICHIGEKI_VALID_MS)/1000)}:R>）`;
 const ask=(lines:string[],prefix:string)=>({content:[head,'',...lines,'-# 確率は50/50。押したら取り消せへん。結果はこのチャンネルに出るで','',tickets.length>1?'👇 **どの札を使う？**':'👇 使う札を押してな'].join('\n'),
  components:[{type:1,components:[...tickets.map(t=>({type:2,style:4,emoji:{name:ICHIGEKI_KINDS[t.kind].emoji},label:`${ICHIGEKI_KINDS[t.kind].name}を使用する（${left(t)}）`,custom_id:prefix.replace('*',t.kind)})),{type:2,style:2,label:'今はやめとく',custom_id:'igno:'+user}]}]});
 if(v.debt<=0){
  const stake=Math.min(v.earned,v.balance);
  if(stake<ICHIGEKI_MIN||now-v.earned_at>=ICHIGEKI_VALID_MS)return text(last+`🪙 所持KP ${kp(v.balance)}\n勝負できる稼ぎがまだないで。試合でKPを稼いだら、${minutes}分以内にもう一度 \`/ichigeki\` や。\n-# 直前の試合で${kp(ICHIGEKI_MIN)}以上稼いだ時が対象（VALORANT・ユナイト・雀魂）・次の試合の結果が入ったら前の分は消える`);
  if(!tickets.length)return text(noTicket);
  return ask([`🪙 いまの所持KP　**${kp(v.balance)}**`,`🎴 **直前の試合 +${kp(v.earned)}**　このKPで一撃札を使用しますか？`,`🔥 今回の勝負　**${kp(stake)}**${stake<v.earned?'（いま残っている分まで）':''}`,deadline(v.earned_at),'',
   `丁（偶数）なら勝ち → 所持KP **${kp(v.balance+stake)}**`,`半（奇数）なら負け → 所持KP **${kp(v.balance-stake)}**`],`igw:*:${user}:${stake}:${v.earned_at}`);
 }
 if(!v.receipt||!v.current||now-v.repaid_at>=ICHIGEKI_VALID_MS)return text(last+`💸 借KP ${kp(v.debt)}\n勝負できる返済がまだないで。試合で稼いで借KPが返済されたら（速報から1〜2分）、もう一度 \`/ichigeki\` や。\n-# ${kp(ICHIGEKI_MIN)}以上の返済が対象・返済から${minutes}分以内・次の返済が入ったら前の分は消える`);
 if(!tickets.length)return text(noTicket);
 const stake=Math.min(v.amount,v.debt);
 return ask([`💸 いまの借KP　**${kp(v.debt)}**`,`🎴 **返済 +${kp(v.amount)}**　このKPで一撃札を使用しますか？`,`🔥 今回の勝負　**${kp(stake)}**${stake<v.amount?'（残りの借KPまで）':''}`,deadline(v.repaid_at),'',
  `丁（偶数）なら勝ち → 借KP **${kp(v.debt-stake)}**`,`半（奇数）なら負け → 借KP **${kp(v.debt+stake)}**`],`ig:*:${user}:${stake}:${v.receipt.slice(v.receipt.lastIndexOf(':')+1)}`);
}
/** A fair die from the platform's cryptographic source (252 = 42 × 6, so no face is favoured). */
function die(){const b=new Uint8Array(1);do crypto.getRandomValues(b);while(b[0]>=252);return b[0]%6+1;}
/** Settles the draw at once: one draw per match or repayment, and one a day except with 業火. null means nothing changed. */
export async function rollIchigeki(env:KpEnv,guild:string,user:string,ticket:string,stake:number,version:string,interaction:string,now=Date.now(),dice:[number,number]=[die(),die()],target:'debt'|'wallet'='debt'):Promise<Roll|null>{
 if(!Object.hasOwn(ICHIGEKI_KINDS,ticket))return null;
 await ensureIchigeki(env);
 await readView(env,guild,user,now);
 const usable=`CASE ? WHEN 'free' THEN s.free WHEN 'goka' THEN ${LEFT.goka} WHEN 'book' THEN ${LEFT.book} WHEN 'license' THEN ${LEFT.license(now)} ELSE 0 END>0`;
 // A wallet draw needs no 借KP, the same match, and a stake the wallet still holds.
 if(target==='wallet')await env.DB.prepare(`INSERT INTO kp_ichigeki_rolls(guild,user,day,receipt,ticket,stake,die1,die2,debt_before,interaction,at)
  SELECT s.guild,s.user,?,'earn:'||e.receipt,?,MIN(e.amount,w.balance),?,?,w.balance,?,? FROM kp_ichigeki_state s JOIN kp_ichigeki_earned e ON e.guild=s.guild AND e.user=s.user JOIN kp_wallets w ON w.guild=s.guild AND w.user=s.user
  WHERE s.guild=? AND s.user=? AND ${usable} AND e.receipt IS NOT NULL AND e.at=? AND e.at>? AND MIN(e.amount,w.balance)=? AND MIN(e.amount,w.balance)>=${ICHIGEKI_MIN}
   AND NOT EXISTS(SELECT 1 FROM kp_debts WHERE guild=s.guild AND user=s.user AND amount>0) ON CONFLICT DO NOTHING`)
  .bind(ichigekiDay(now),ticket,dice[0],dice[1],interaction,now,guild,user,ticket,Number(version),now-ICHIGEKI_VALID_MS,stake).run();
 // Everything is checked again inside the one insert: the ticket, the repayment, and that the stake is still the confirmed one.
 else await env.DB.prepare(`INSERT INTO kp_ichigeki_rolls(guild,user,day,receipt,ticket,stake,die1,die2,debt_before,interaction,at)
  SELECT s.guild,s.user,?,s.receipt,?,MIN(s.amount,d.amount),?,?,d.amount,?,? FROM kp_ichigeki_state s JOIN kp_debts d ON d.guild=s.guild AND d.user=s.user
  WHERE s.guild=? AND s.user=? AND ${usable} AND s.receipt=? AND s.since=d.since AND s.repaid_at>? AND d.amount>0 AND MIN(s.amount,d.amount)=? ON CONFLICT DO NOTHING`)
  .bind(ichigekiDay(now),ticket,dice[0],dice[1],interaction,now,guild,user,ticket,`repay:debt-repay:${guild}:${user}:${version}`,now-ICHIGEKI_VALID_MS,stake).run();
 return (await rollsOf(env,guild,user,now)).find(r=>r.interaction===interaction)??null;
}
const FACES=['⚀','⚁','⚂','⚃','⚄','⚅'];
export function ichigekiResult(user:string,r:Roll){
 const rest=after(r);
 return [`🎲 **${FACES[r.die1-1]} ${FACES[r.die2-1]}　${r.die1}・${r.die2}の${won(r)?'丁':'半'}！**`,
  wallet(r)?(won(r)?`🔥 <@${user}> **一撃成功！** 稼ぎがもう一回、**+${kp(r.stake)}** や！`:`💀 <@${user}> **一撃失敗……** 稼いだはずの **${kp(r.stake)}** が消えてもうた。`):won(r)?`🔥 <@${user}> **一撃成功！** 借KPをさらに **${kp(r.stake)}** 返済や！`:`💀 <@${user}> **一撃失敗……** 返したはずの **${kp(r.stake)}** が借KPに逆戻りや。`,
  `${wallet(r)?'🪙':'💸'} ${purse(r)} ${kp(r.debt_before)} → **${kp(rest)}**${rest===0&&!wallet(r)?'　🎉 完済！':''}`,
  ...(r.ticket==='goka'?[won(r)?'🔥 業火の一撃札はまだ燃えとる！ 次の稼ぎでもう一回切れるで。':'🪦 業火の一撃札は燃え尽きた……']:[])].join('\n');
}
/** The pressed button: settle first, then five seconds of suspense in the channel, then the result and the 稼ぎch post. */
export async function playIchigeki(env:KpEnv&{KP_EARNINGS_WEBHOOK_URL?:string},guild:string,user:string,custom:string,interaction:string,show:(content:string)=>Promise<void>,pause=(ms:number)=>new Promise<void>(done=>setTimeout(done,ms))){
 const m=ICHIGEKI_BUTTON.exec(custom);
 const roll=m&&m[3]===user?await rollIchigeki(env,guild,user,m[2],Number(m[4]),m[5],interaction,Date.now(),undefined,m[1]?'wallet':'debt'):null;
 if(!roll){await show('この札は切れへんかった。勝負額か残高が変わったか、時間切れか、今日はもう勝負済みや。`/ichigeki` で確かめてな。');return null;}
 // A failed edit must not lose the later ones or the post: the draw is already settled.
 const tryShow=async(content:string)=>{try{await show(content);}catch{console.warn('ichigeki_show_failed');}};
 const title=`🎴 <@${user}> が${roll.ticket==='free'?'一撃札':` ${ICHIGEKI_KINDS[roll.ticket as IchigekiKind].emoji} **${ICHIGEKI_KINDS[roll.ticket as IchigekiKind].name}** `}を切った！　勝負 **${kp(roll.stake)}**`;
 await tryShow(title+'\n\n🎲 カラン、コロン……壺が伏せられた。');
 await pause(ICHIGEKI_SUSPENSE_MS/2);
 await tryShow(title+'\n\n🫣 **丁か……半か……**');
 await pause(ICHIGEKI_SUSPENSE_MS/2);
 const result=ichigekiResult(user,roll);
 await tryShow(title+'\n\n'+result);
 if(env.KP_EARNINGS_WEBHOOK_URL)try{await ensurePosts(env);await enqueue(env,`ichigeki:${guild}:${user}:${roll.receipt}`,(roll.ticket==='license'?'📢🏮 **速報ジャック｜壺振りの黒免状**\n':'🎴 **一撃丁半**\n')+result,Date.now());}catch{console.warn('ichigeki_post_pending');}
 return roll;
}
