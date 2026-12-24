import type {KpEnv} from './kp.ts';
import {ensureDebt} from './kp-debt.ts';
import {enqueue,ensurePosts} from './racing-posts.ts';
// 一撃札 (/ichigeki): a double-or-nothing on the last 借KP repayment. 丁 (even) repays the same amount once more, never past
// 0; 半 (odd) puts it back on the debt. Wallet KP never moves, and both sides use the same stake, so the expected value is 0.
// A draw is one insert into kp_ichigeki_rolls; its trigger moves the debt, spends the ticket and closes the repayment.
const DAY=86_400_000,JST=9*3_600_000;
/** Smaller repayments (voice chat pays 15 KP every five minutes) never replace a real one. */
export const ICHIGEKI_MIN=500;
export const ICHIGEKI_TICKETS=2;
/** A match and its relic bonus may be repaid by two cron runs: repayments this close count as one. */
export const ICHIGEKI_MERGE_MS=3*60_000;
export const ICHIGEKI_VALID_MS=DAY;
export const ICHIGEKI_SUSPENSE_MS=5_000;
/** The kinds of ticket, in button order. Each one held gets its own button on the card, so the player picks which to use.
 * A new kind needs its count in kp_ichigeki_state, a line in heldTickets and its own branch where the draw spends it. */
export const ICHIGEKI_KINDS={free:{name:'お試し札',emoji:'🎴'}} as const;
export type IchigekiKind=keyof typeof ICHIGEKI_KINDS;
/** ig:<ticket>:<user>:<confirmed stake>:<wallet version of the repayment> */
export const ICHIGEKI_BUTTON=/^ig:([a-z]{1,10}):(\d{15,22}):(\d{1,16}):(\d{1,16})$/;
/** 「今はやめとく」 on the card: only the buttons go, the ticket and the repayment stay. */
export const ICHIGEKI_LATER=/^igno:(\d{15,22})$/;
export const ichigekiDay=(now:number)=>Math.floor((now+JST)/DAY);
/** Months counted at 0:00 JST on each month's first Saturday, when the free ticket arrives. */
export function ichigekiMonth(now:number){
 const d=new Date(now+JST),first=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1)).getUTCDay();
 const saturday=1+(6-first+7)%7;
 return d.getUTCFullYear()*12+d.getUTCMonth()-(d.getUTCDate()<saturday?1:0);
}
const ready=new WeakSet<object>();
export async function ensureIchigeki(env:KpEnv){
 if(ready.has(env.DB))return;
 await ensureDebt(env);
 await env.DB.batch([
  // granted=0: the two launch tickets are untouched and no month has been counted yet.
  `CREATE TABLE IF NOT EXISTS kp_ichigeki_state(guild TEXT NOT NULL,user TEXT NOT NULL,free INTEGER NOT NULL DEFAULT ${ICHIGEKI_TICKETS} CHECK(free BETWEEN 0 AND ${ICHIGEKI_TICKETS}),granted INTEGER NOT NULL DEFAULT 0,receipt TEXT,amount INTEGER NOT NULL DEFAULT 0 CHECK(amount>=0),since INTEGER NOT NULL DEFAULT 0,repaid_at INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(guild,user))`,
  `CREATE TABLE IF NOT EXISTS kp_ichigeki_rolls(guild TEXT NOT NULL,user TEXT NOT NULL,receipt TEXT NOT NULL,day INTEGER NOT NULL,ticket TEXT NOT NULL,stake INTEGER NOT NULL CHECK(typeof(stake)='integer' AND stake>0),die1 INTEGER NOT NULL CHECK(die1 BETWEEN 1 AND 6),die2 INTEGER NOT NULL CHECK(die2 BETWEEN 1 AND 6),debt_before INTEGER NOT NULL,interaction TEXT NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(guild,user,receipt))`,
  // Once a day. A separate index, so a ticket with another limit can replace it without rebuilding the table.
  `CREATE UNIQUE INDEX IF NOT EXISTS kp_ichigeki_rolls_day ON kp_ichigeki_rolls(guild,user,day)`,
  // Only automatic repayments (ids 'repay:…') open a draw; a won draw ('ichigeki:…') never opens another.
  // since names the debt: a repayment of a debt that was cleared cannot be used on a later one.
  // The largest repayment of the last 24 hours is kept.
  `CREATE TRIGGER IF NOT EXISTS kp_ichigeki_receipt AFTER INSERT ON kp_debt_events WHEN NEW.kind='repay' AND substr(NEW.id,1,6)='repay:' AND NEW.amount<=-${ICHIGEKI_MIN} BEGIN
   INSERT INTO kp_ichigeki_state(guild,user,receipt,amount,since,repaid_at) SELECT NEW.guild,NEW.user,NEW.id,-NEW.amount,since,NEW.at FROM kp_debts WHERE guild=NEW.guild AND user=NEW.user
   ON CONFLICT(guild,user) DO UPDATE SET
    amount=CASE WHEN receipt IS NOT NULL AND since=excluded.since AND excluded.repaid_at-repaid_at<=${ICHIGEKI_MERGE_MS} THEN amount+excluded.amount ELSE excluded.amount END,
    repaid_at=CASE WHEN receipt IS NOT NULL AND since=excluded.since AND excluded.repaid_at-repaid_at<=${ICHIGEKI_MERGE_MS} THEN repaid_at ELSE excluded.repaid_at END,
    receipt=CASE WHEN receipt IS NOT NULL AND since=excluded.since AND excluded.repaid_at-repaid_at<=${ICHIGEKI_MERGE_MS} THEN receipt ELSE excluded.receipt END,
    since=excluded.since
   WHERE receipt IS NULL OR since!=excluded.since OR excluded.repaid_at-repaid_at<=${ICHIGEKI_MERGE_MS} OR excluded.repaid_at-repaid_at>=${ICHIGEKI_VALID_MS} OR excluded.amount>=amount;
  END`,
  // kp_debt_events accepts only borrow / interest / repay, so a win is a 'repay' and a loss a 'borrow' under an 'ichigeki:' id.
  `CREATE TRIGGER IF NOT EXISTS kp_ichigeki_apply AFTER INSERT ON kp_ichigeki_rolls BEGIN
   INSERT INTO kp_debt_events(id,guild,user,amount,kind,at) VALUES('ichigeki:'||NEW.receipt,NEW.guild,NEW.user,CASE WHEN (NEW.die1+NEW.die2)%2=0 THEN -NEW.stake ELSE NEW.stake END,CASE WHEN (NEW.die1+NEW.die2)%2=0 THEN 'repay' ELSE 'borrow' END,NEW.at);
   UPDATE kp_ichigeki_state SET free=free-1,receipt=NULL,amount=0 WHERE guild=NEW.guild AND user=NEW.user AND NEW.ticket='free';
   SELECT CASE WHEN changes()!=1 THEN RAISE(ABORT,'ichigeki ticket missing') END;
  END`,
 ].map(sql=>env.DB.prepare(sql)));
 ready.add(env.DB);
}
interface Roll {stake:number;die1:number;die2:number;debt_before:number;interaction:string;at:number}
interface View {free:number;receipt:string|null;amount:number;repaid_at:number;current:number;debt:number}
const heldTickets=(v:View):Array<{kind:IchigekiKind;count:number}>=>[{kind:'free' as const,count:v.free}].filter(t=>t.count>0);
const kp=(n:number)=>n.toLocaleString('ja-JP')+' KP';
const won=(r:Roll)=>(r.die1+r.die2)%2===0;
const after=(r:Roll)=>r.debt_before+(won(r)?-r.stake:r.stake);
/** Adds the monthly tickets due since the last look; at most two are held. */
async function readView(env:KpEnv,guild:string,user:string,now:number){
 const month=ichigekiMonth(now);
 await env.DB.prepare(`INSERT INTO kp_ichigeki_state(guild,user,granted) SELECT guild,user,? FROM kp_wallets WHERE guild=? AND user=?
  ON CONFLICT(guild,user) DO UPDATE SET free=CASE WHEN granted=0 THEN free ELSE MIN(${ICHIGEKI_TICKETS},free+excluded.granted-granted) END,granted=excluded.granted WHERE granted<excluded.granted`).bind(month,guild,user).run();
 return env.DB.prepare(`SELECT s.free,s.receipt,s.amount,s.repaid_at,(s.since=COALESCE(d.since,-1)) AS current,COALESCE(d.amount,0) AS debt FROM kp_ichigeki_state s LEFT JOIN kp_debts d ON d.guild=s.guild AND d.user=s.user WHERE s.guild=? AND s.user=?`).bind(guild,user).first<View>();
}
const rollOf=(env:KpEnv,guild:string,user:string,now:number)=>env.DB.prepare('SELECT stake,die1,die2,debt_before,interaction,at FROM kp_ichigeki_rolls WHERE guild=? AND user=? AND day=?').bind(guild,user,ichigekiDay(now)).first<Roll>();
/** The private card: tickets, what is at stake, both outcomes, and the button when a draw is possible. */
export async function ichigekiCard(env:KpEnv,guild:string,user:string,now=Date.now()):Promise<{content:string;components:unknown[]}>{
 await ensureIchigeki(env);
 const v=await readView(env,guild,user,now);
 if(!v)return {content:'KP口座が見つからへんで。口座のあるメンバーだけ使えるで。',components:[]};
 const tickets=heldTickets(v),head=`🎴 **一撃札**　${tickets.map(t=>`${ICHIGEKI_KINDS[t.kind].name} ${t.count}枚`).join('・')||'なし'}\n-# お試し札は毎月最初の土曜0時に1枚届く（最大${ICHIGEKI_TICKETS}枚）・使えるのは1日1回`;
 const text=(line:string)=>({content:head+'\n\n'+line,components:[]});
 const roll=await rollOf(env,guild,user,now);
 // The result stays hidden here until the draw on screen has finished.
 if(roll)return text(now-roll.at<ICHIGEKI_SUSPENSE_MS+3_000?'🎲 いま壺を振ってるところや。':`今日はもう勝負済みや。結果は${won(roll)?'**丁・勝ち**':'**半・負け**'}（借KP ${kp(roll.debt_before)} → ${kp(after(roll))}）。\nまた0時を過ぎたら切れるで。`);
 if(v.debt<=0)return text('いまは借KPがないで。札は大事に取っとき。');
 if(!v.receipt||!v.current||now-v.repaid_at>=ICHIGEKI_VALID_MS)return text(`💸 借KP ${kp(v.debt)}\n勝負できる返済がまだないで。試合で稼いで借KPが返済されたら（速報から1〜2分）、もう一度 \`/ichigeki\` や。\n-# ${kp(ICHIGEKI_MIN)}以上の返済が対象・24時間有効`);
 if(!tickets.length)return text('札がもうないで。次は毎月最初の土曜0時や。');
 const stake=Math.min(v.amount,v.debt);
 return {content:[head,'',`💸 いまの借KP　**${kp(v.debt)}**`,`🎴 **返済 +${kp(v.amount)}**　このKPで一撃札を使用しますか？`,`🔥 今回の勝負　**${kp(stake)}**${stake<v.amount?'（残りの借KPまで）':''}`,`⏰ この返済で勝負できるのは <t:${Math.floor((v.repaid_at+ICHIGEKI_VALID_MS)/1000)}:f> まで（<t:${Math.floor((v.repaid_at+ICHIGEKI_VALID_MS)/1000)}:R>）`,'',
  `丁（偶数）なら勝ち → 借KP **${kp(v.debt-stake)}**`,`半（奇数）なら負け → 借KP **${kp(v.debt+stake)}**`,'-# 確率は50/50。押したら取り消せへん。結果はこのチャンネルに出るで','',tickets.length>1?'👇 **どの札を使う？**':'👇 使う札を押してな'].join('\n'),
  components:[{type:1,components:[...tickets.map(t=>({type:2,style:4,emoji:{name:ICHIGEKI_KINDS[t.kind].emoji},label:`${ICHIGEKI_KINDS[t.kind].name}を使用する（残り${t.count}枚）`,custom_id:`ig:${t.kind}:${user}:${stake}:${v.receipt!.slice(v.receipt!.lastIndexOf(':')+1)}`})),{type:2,style:2,label:'今はやめとく',custom_id:'igno:'+user}]}]};
}
/** A fair die from the platform's cryptographic source (252 = 42 × 6, so no face is favoured). */
function die(){const b=new Uint8Array(1);do crypto.getRandomValues(b);while(b[0]>=252);return b[0]%6+1;}
/** Settles the draw at once and at most once a day; null means nothing changed. */
export async function rollIchigeki(env:KpEnv,guild:string,user:string,ticket:string,stake:number,version:string,interaction:string,now=Date.now(),dice:[number,number]=[die(),die()]):Promise<Roll|null>{
 if(!Object.hasOwn(ICHIGEKI_KINDS,ticket))return null;
 await ensureIchigeki(env);
 await readView(env,guild,user,now);
 // Everything is checked again inside the one insert: the ticket, the repayment, and that the stake is still the confirmed one.
 await env.DB.prepare(`INSERT INTO kp_ichigeki_rolls(guild,user,day,receipt,ticket,stake,die1,die2,debt_before,interaction,at)
  SELECT s.guild,s.user,?,s.receipt,?,MIN(s.amount,d.amount),?,?,d.amount,?,? FROM kp_ichigeki_state s JOIN kp_debts d ON d.guild=s.guild AND d.user=s.user
  WHERE s.guild=? AND s.user=? AND CASE ? WHEN 'free' THEN s.free ELSE 0 END>0 AND s.receipt=? AND s.since=d.since AND s.repaid_at>? AND d.amount>0 AND MIN(s.amount,d.amount)=? ON CONFLICT DO NOTHING`)
  .bind(ichigekiDay(now),ticket,dice[0],dice[1],interaction,now,guild,user,ticket,`repay:debt-repay:${guild}:${user}:${version}`,now-ICHIGEKI_VALID_MS,stake).run();
 const roll=await rollOf(env,guild,user,now);
 return roll?.interaction===interaction?roll:null;
}
const FACES=['⚀','⚁','⚂','⚃','⚄','⚅'];
export function ichigekiResult(user:string,r:Roll){
 const rest=after(r);
 return [`🎲 **${FACES[r.die1-1]} ${FACES[r.die2-1]}　${r.die1}・${r.die2}の${won(r)?'丁':'半'}！**`,
  won(r)?`🔥 <@${user}> **一撃成功！** 借KPをさらに **${kp(r.stake)}** 返済や！`:`💀 <@${user}> **一撃失敗……** 返したはずの **${kp(r.stake)}** が借KPに逆戻りや。`,
  `💸 借KP ${kp(r.debt_before)} → **${kp(rest)}**${rest===0?'　🎉 完済！':''}`].join('\n');
}
/** The pressed button: settle first, then five seconds of suspense in the channel, then the result and the 稼ぎch post. */
export async function playIchigeki(env:KpEnv&{KP_EARNINGS_WEBHOOK_URL?:string},guild:string,user:string,custom:string,interaction:string,show:(content:string)=>Promise<void>,pause=(ms:number)=>new Promise<void>(done=>setTimeout(done,ms))){
 const m=ICHIGEKI_BUTTON.exec(custom);
 const roll=m&&m[2]===user?await rollIchigeki(env,guild,user,m[1],Number(m[3]),m[4],interaction):null;
 if(!roll){await show('この札は切れへんかった。返済額か借KPが変わったか、今日はもう勝負済みや。`/ichigeki` で確かめてな。');return null;}
 // A failed edit must not lose the later ones or the post: the draw is already settled.
 const tryShow=async(content:string)=>{try{await show(content);}catch{console.warn('ichigeki_show_failed');}};
 const title=`🎴 <@${user}> が一撃札を切った！　勝負 **${kp(roll.stake)}**`;
 await tryShow(title+'\n\n🎲 カラン、コロン……壺が伏せられた。');
 await pause(ICHIGEKI_SUSPENSE_MS/2);
 await tryShow(title+'\n\n🫣 **丁か……半か……**');
 await pause(ICHIGEKI_SUSPENSE_MS/2);
 const result=ichigekiResult(user,roll);
 await tryShow(title+'\n\n'+result);
 if(env.KP_EARNINGS_WEBHOOK_URL)try{await ensurePosts(env);await enqueue(env,`ichigeki:${guild}:${user}:${ichigekiDay(roll.at)}`,'🎴 **一撃丁半**\n'+result,Date.now());}catch{console.warn('ichigeki_post_pending');}
 return roll;
}
