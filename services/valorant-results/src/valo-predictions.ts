import players from '../players.json' with { type: 'json' };
import type { Match } from './results.ts';
import type { Player } from './index.ts';
import type { KpEnv, KpMapping } from './kp.ts';
import { initializeKp } from './kp.ts';
import { storedMode, modeLabel } from './modes.ts';
import {ensurePosts,enqueue} from './racing-posts.ts';
import {isOwnPrediction} from './prediction-identity.ts';

export const PREDICTION_BUTTON = /^vp:bet:(\d{15,22}):(win|loss)$/;
export const PREDICTION_MODAL = /^vp:submit:(\d{15,22}):(win|loss)$/;
const VALID_ID = /^\d{15,22}$/;
const MIN = 100, MAX = 100000, WINDOW = 10 * 60000, EXPIRY = 6 * 3600000;
const EARLY_EXPIRY = 90 * 60000, CARD_RETRY = 5 * 60000;
// Discord-confirmed purchase timestamps at or before the actual match kickoff are valid.
// Bets placed after kickoff are refunded when the verified match result arrives.
export const PREDICTION_ACCEPTED = '🎫 **予想を受け付けました**';
export const predictionWasAccepted = (message: string) => message.startsWith(PREDICTION_ACCEPTED + '\n');
export function predictionBetAnnouncement(user: string) {
  if (!VALID_ID.test(user)) throw Error('Invalid Discord user ID');
  return {
    content: '🎯 <@' + user + '> が勝敗予想に賭けたぞ！\n-# 予想した勝敗と賭け金は結果が出るまで非公開。',
    allowed_mentions: { parse: [] as string[], users: [user] },
  };
}

const safe = (s: string) => s.replace(/[@<>\x60*_~|\r\n]/g, '').slice(0, 70);
const money = (n: number) => n.toLocaleString('ja-JP') + ' KP';
const oddsText = (n: number) => (n / 100).toFixed(2) + '倍';
const allowedModes = ['competitive','unrated_normal','swiftplay','spikerush','escalation'];
interface Event {
  id: string; guild: string; riot: string; mode: string; name: string; created_at: number;
  closes_at: number; win_odds: number; loss_odds: number; wins: number; losses: number;
  act_name: string | null; status: string;
}
const ready = new WeakMap<object, Promise<void>>();
export async function ensurePredictions(db: D1Database) {
  const existing = ready.get(db); if (existing) return existing;
  const job = db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS vp_events(id TEXT PRIMARY KEY,guild TEXT NOT NULL,riot TEXT NOT NULL,mode TEXT NOT NULL,name TEXT NOT NULL,created_at INTEGER NOT NULL,closes_at INTEGER NOT NULL,win_odds INTEGER NOT NULL,loss_odds INTEGER NOT NULL,wins INTEGER NOT NULL,losses INTEGER NOT NULL,act_name TEXT,status TEXT NOT NULL DEFAULT \'open\' CHECK(status IN (\'open\',\'resolved\',\'cancelled\')),match_id TEXT,outcome TEXT)'),
    db.prepare('CREATE UNIQUE INDEX IF NOT EXISTS vp_one_open ON vp_events(guild,riot,mode) WHERE status=\'open\''),
    db.prepare('CREATE INDEX IF NOT EXISTS vp_open_by_mode ON vp_events(riot,mode,created_at) WHERE status=\'open\''),
    db.prepare('CREATE INDEX IF NOT EXISTS vp_expire ON vp_events(created_at) WHERE status=\'open\''),
    db.prepare("CREATE INDEX IF NOT EXISTS vp_post_recovery ON vp_events(created_at DESC) WHERE status IN ('resolved','cancelled')"),
    db.prepare('CREATE TABLE IF NOT EXISTS vp_tickets(event_id TEXT NOT NULL,user TEXT NOT NULL,side TEXT NOT NULL CHECK(side IN (\'win\',\'loss\')),stake INTEGER NOT NULL CHECK(stake BETWEEN 100 AND 100000),odds INTEGER NOT NULL CHECK(odds BETWEEN 110 AND 500),purchased_at INTEGER NOT NULL,status TEXT NOT NULL DEFAULT \'pending\' CHECK(status IN (\'pending\',\'won\',\'lost\',\'refunded\')),payout INTEGER NOT NULL DEFAULT 0 CHECK(payout BETWEEN 0 AND 500000),PRIMARY KEY(event_id,user),FOREIGN KEY(event_id) REFERENCES vp_events(id))'),
    db.prepare("CREATE TABLE IF NOT EXISTS vp_lifecycle(event_id TEXT PRIMARY KEY REFERENCES vp_events(id),channel_id TEXT,message_id TEXT UNIQUE,next_at INTEGER)"),
    db.prepare("CREATE INDEX IF NOT EXISTS vp_lifecycle_due ON vp_lifecycle(next_at) WHERE next_at IS NOT NULL AND channel_id IS NOT NULL"),
    db.prepare('CREATE TRIGGER IF NOT EXISTS vp_debit AFTER INSERT ON vp_tickets BEGIN INSERT INTO kp_ledger(id,guild,user,delta,kind,at) SELECT \'vp:stake:\'||NEW.event_id||\':\'||NEW.user,e.guild,NEW.user,-NEW.stake,\'valorant_prediction\',NEW.purchased_at FROM vp_events e WHERE e.id=NEW.event_id; END'),
    db.prepare('CREATE TRIGGER IF NOT EXISTS vp_credit AFTER UPDATE OF status ON vp_tickets WHEN OLD.status=\'pending\' AND NEW.status!=\'pending\' AND NEW.payout>0 BEGIN INSERT INTO kp_ledger(id,guild,user,delta,kind,at) SELECT \'vp:pay:\'||NEW.event_id||\':\'||NEW.user,e.guild,NEW.user,NEW.payout,\'valorant_prediction\',CAST(strftime(\'%s\',\'now\') AS INTEGER)*1000 FROM vp_events e WHERE e.id=NEW.event_id; END'),
  ]).then(() => {});
  ready.set(db,job);
  try { await job; } catch(e) { ready.delete(db); throw e; }
}
export function predictionOdds(wins: number, losses: number) {
  const p = Math.max(.2, Math.min(.8, (wins + 3) / (wins + losses + 6)));
  // Community-friendly odds: 2.10x at an even match, while keeping a
  // hard 5.00x cap for scarce underdog outcomes. Existing cards retain their
  // originally snapshotted odds and all wallet/settlement rules stay unchanged.
  // Avoid IEEE-754 rounding turning a mathematically exact 2.45x into 2.44x.
  const quote = (chance: number) => Math.max(125, Math.min(500, Math.floor(105 / chance + 1e-9)));
  return { win: quote(p), loss: quote(1 - p) };
}
type CardPhase = 'open'|'closed'|'resolved'|'cancelled';
export function predictionCard(e: Event,phase:CardPhase='open',outcome?:string|null,total?:PredictionPostTotals) {
  const until = new Date(e.closes_at + 9*3600000).toISOString().slice(11,16);
  const caption = [modeLabel(e.mode), e.act_name ? 'ACT ' + safe(e.act_name) : 'ACT未取得',
    '記録 ' + e.wins + '勝' + e.losses + '敗'].join(' · ');
  const status=phase==='closed'?'🔒 **受付終了・試合結果待ち**':
    phase==='cancelled'?'↩️ **対象試合を確定できず終了・全額返金**':
    phase==='resolved'?'✅ **結果確定：'+(outcome==='win'?'勝利':outcome==='loss'?'敗北':'引き分け')+'**':'';
  const summary=total?'\n予想 '+total.entries+'件｜'+(phase==='cancelled'?'返金':'払戻')+'合計 '+money(total.payouts):'';
  return { flags: 32768, components: [{
    type: 17, accent_color: 0x5865f2,
    components: [
      {type:10,content:'## 🎯 ' + safe(e.name) + ' の次の1試合\n' + caption},
      {type:10,content:status?status+summary:'### 🟢 勝利　' + oddsText(e.win_odds) + '　　🔴 敗北　' + oddsText(e.loss_odds)},
      {type:1,components:[
        {type:2,style:3,label:'勝利を予想',disabled:phase!=='open',custom_id:'vp:bet:' + e.id + ':win'},
        {type:2,style:4,label:'敗北を予想',disabled:phase!=='open',custom_id:'vp:bet:' + e.id + ':loss'},
      ]},
      {type:10,content:phase==='open'?'-# 受付 ' + until + ' JSTまで · 100〜100,000 KP · 1人1回\n-# 試合開始後の賭けは全額返金。90分以降、正常な履歴監視でも対象試合を確認できない場合は期限切れ返金。監視障害時は6時間を目安に保留。':phase==='closed'?'-# 新規予想は受け付けません。結果確定または期限切れまでお待ちください。':'-# 精算済み。再度KPが差し引かれることはありません。'},
    ],
  }] };
}
export function predictionModal(id: string, side: 'win' | 'loss') {
  return { type:9, data:{title:(side==='win'?'勝利':'敗北')+'予想のKP入力',
    custom_id:'vp:submit:'+id+':'+side,
    components:[{type:18,label:'予想KP（100〜100000）',
      component:{type:4,custom_id:'amount',style:1,placeholder:'例：1000',required:true,min_length:3,max_length:6}}]} };
}
export function predictionAmount(data: unknown) {
  const nodes = (data as {components?:Array<{component?:unknown;components?:unknown[]}>})?.components ?? [];
  const inputs = nodes.flatMap(n => n.component ? [n.component] : n.components ?? []) as Array<{type?:number;custom_id?:string;value?:unknown}>;
  const value = inputs.find(n=>n.type===4&&n.custom_id==='amount')?.value;
  if (typeof value!=='string'||!/^[1-9]\d{2,5}$/.test(value)) return null;
  const num = Number(value);
  return Number.isSafeInteger(num)&&num>=MIN&&num<=MAX?num:null;
}
export async function openPrediction(env:KpEnv,id:string,guild:string,riot:string,mode:string,
  roster:Player[]=players,now=Date.now(),override?:KpMapping) {
  if (!VALID_ID.test(id)||!VALID_ID.test(guild)||!allowedModes.includes(mode)) throw Error('予想対象を確認できません。');
  const mapping=await initializeKp(env,override);
  if (!mapping||mapping.guildId!==guild) throw Error('KPが利用できません。');
  const player=roster.find(p=>p.riotId===riot);
  if(!player)throw Error('対象者を登録済み一覧から選んでください。');
  await ensurePredictions(env.DB);
  await expirePredictions(env,now);
  const old=await env.DB.prepare('SELECT id,closes_at FROM vp_events WHERE guild=? AND riot=? AND mode=? AND status=\'open\' LIMIT 1')
    .bind(guild,riot,mode).first<{id:string;closes_at:number}>();
  if(old){
    if(old.closes_at>=now)throw Error('この対象者・モードは受付中です。既存のカードを使用してください。');
    // Only an expired, unused card can be retired to let the next card open.
    // Skip the UPDATE for ordinary openings to preserve the D1 write budget.
    const retired=await env.DB.prepare("UPDATE vp_events SET status='cancelled' WHERE id=? AND status='open' AND closes_at<? AND NOT EXISTS(SELECT 1 FROM vp_tickets WHERE event_id=?)")
      .bind(old.id,now,old.id).run();
    if(!retired.meta.changes)throw Error('この対象者・モードは受付中です。既存のカードを使用してください。');
    await env.DB.prepare('UPDATE vp_lifecycle SET next_at=? WHERE event_id=? AND channel_id IS NOT NULL').bind(now,old.id).run();
  }
  const act=await env.DB.prepare('SELECT act_id,act_name FROM notifications WHERE riot_id=? AND mode=? AND act_id IS NOT NULL AND outcome IN (\'win\',\'loss\') ORDER BY ended_at DESC,match_id DESC LIMIT 1')
    .bind(riot,mode).first<{act_id:string;act_name:string|null}>();
  const count=act?await env.DB.prepare('SELECT SUM(CASE WHEN outcome=\'win\' THEN 1 ELSE 0 END) AS wins,SUM(CASE WHEN outcome=\'loss\' THEN 1 ELSE 0 END) AS losses FROM notifications WHERE riot_id=? AND mode=? AND act_id=?')
    .bind(riot,mode,act.act_id).first<{wins:number;losses:number}>():null;
  const wins=count?.wins??0,losses=count?.losses??0,odds=predictionOdds(wins,losses);
  const e:Event={id,guild,riot,mode,name:safe(player.name||riot.split('#')[0]),created_at:now,
    closes_at:now+WINDOW,win_odds:odds.win,loss_odds:odds.loss,wins,losses,act_name:act?.act_name??null,status:'open'};
  const [inserted]=await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO vp_events(id,guild,riot,mode,name,created_at,closes_at,win_odds,loss_odds,wins,losses,act_name) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(id,guild,riot,mode,e.name,now,e.closes_at,odds.win,odds.loss,wins,losses,e.act_name),
    env.DB.prepare("INSERT OR IGNORE INTO vp_lifecycle(event_id) SELECT id FROM vp_events WHERE id=? AND status='open'").bind(id),
    // One indexed monitoring marker avoids reading prediction tables for ordinary matches.
    env.DB.prepare("INSERT INTO monitor_state(key,value) VALUES('vp_open','1') ON CONFLICT(key) DO NOTHING"),
  ]);
  if(inserted.meta.changes!==1)throw Error('同じ対象の予想がすでに始まっています。');
  return predictionCard(e);
}
export async function buyPrediction(env:KpEnv,id:string,guild:string,user:string,side:'win'|'loss',
  amount:number,at=Date.now(),override?:KpMapping):Promise<string> {
  if(!VALID_ID.test(id)||!VALID_ID.test(guild)||!VALID_ID.test(user)||!['win','loss'].includes(side)||
    !Number.isSafeInteger(amount)||amount<MIN||amount>MAX)return '入力を確認してください。';
  const mapping=await initializeKp(env,override);
  if(!mapping||mapping.guildId!==guild)return 'KPが利用できません。';
  await ensurePredictions(env.DB);
  const e=await env.DB.prepare(`SELECT e.*, EXISTS(SELECT 1 FROM notifications n
    WHERE n.riot_id=e.riot AND n.mode=e.mode AND n.ended_at>=e.created_at LIMIT 1) AS observed_match
    FROM vp_events e WHERE e.id=? AND e.guild=?`).bind(id,guild).first<Event & {observed_match:number}>();
  if(!e)return 'この予想カードは見つかりません。';
  if(await isOwnPrediction(mapping,e.riot,user))
    return '自分の試合には予想できません。';
  if(e.status!=='open'||at<e.created_at||at>e.closes_at||e.observed_match)return '対象者の試合が確認されたか、予想の受付が終了しています。新しい試合のカードを利用してください。';
  const existing=await env.DB.prepare('SELECT stake FROM vp_tickets WHERE event_id=? AND user=?')
    .bind(id,user).first<{stake:number}>();
  if(existing)return 'このカードにはすでに '+money(existing.stake)+' を予想済みです。';
  const odds=side==='win'?e.win_odds:e.loss_odds;
  const row=await env.DB.prepare('INSERT OR IGNORE INTO vp_tickets(event_id,user,side,stake,odds,purchased_at) SELECT e.id,w.user,?,?,?,? FROM vp_events e JOIN kp_wallets w ON w.guild=e.guild AND w.user=? WHERE e.id=? AND e.guild=? AND e.status=\'open\' AND e.created_at<=? AND e.closes_at>=? AND w.balance>=? AND NOT EXISTS(SELECT 1 FROM vp_tickets t WHERE t.event_id=e.id AND t.user=w.user) AND NOT EXISTS(SELECT 1 FROM notifications n WHERE n.riot_id=e.riot AND n.mode=e.mode AND n.ended_at>=e.created_at)')
    .bind(side,amount,odds,at,user,id,guild,at,at,amount).run();
  if(row.meta.changes===0){
    // Only diagnose failed purchases. The successful path keeps its original D1 cost,
    // and the INSERT ... SELECT remains the atomic balance/duplicate/deadline gate.
    const current=await env.DB.prepare(`SELECT e.status,e.created_at,e.closes_at,
      (SELECT balance FROM kp_wallets WHERE guild=e.guild AND user=?) AS balance,
      (SELECT stake FROM vp_tickets WHERE event_id=e.id AND user=?) AS prior_stake,
      EXISTS(SELECT 1 FROM notifications n WHERE n.riot_id=e.riot AND n.mode=e.mode AND n.ended_at>=e.created_at LIMIT 1) AS observed_match
      FROM vp_events e WHERE e.id=? AND e.guild=?`)
      .bind(user,user,id,guild).first<{status:string;created_at:number;closes_at:number;balance:number|null;prior_stake:number|null;observed_match:number}>();
    if(!current)return 'この予想カードは見つかりません。';
    if(current.prior_stake!==null)return 'このカードにはすでに '+money(current.prior_stake)+' を予想済みです。';
    if(current.status!=='open'||at<current.created_at||at>current.closes_at||current.observed_match)return '対象者の試合が確認されたか、予想の受付が終了しています。新しい試合のカードを利用してください。';
    if(current.balance===null)return 'KP口座が見つかりません。/kp balance で口座を確認してください。';
    if(current.balance<amount)return 'KP残高が不足しています。現在 '+money(current.balance)+'、必要 '+money(amount)+'。';
    return '予想を確定できませんでした。/kp balance で残高を確認し、もう一度お試しください。';
  }
  return PREDICTION_ACCEPTED+'\n'+safe(e.name)+'｜'+modeLabel(e.mode)+'\n'
    +(side==='win'?'勝利':'敗北')+'に '+money(amount)+'（'+oddsText(odds)+'）\n的中時 '+money(Math.floor(amount*odds/100))+'。試合終了後に自動判定します。';
}
export async function settlePredictions(env:KpEnv,match:Match,riot:string,now=Date.now(),override?:KpMapping) {
  if(!match.metadata?.is_completed||!match.metadata.match_id)return 0;
  const start=Date.parse(match.metadata.started_at);
  const length=match.metadata.game_length_in_ms;
  if(!Number.isFinite(start)||!Number.isFinite(length)||length<=0)return 0;
  const ended=start+length;
  if(!Number.isFinite(ended))return 0;
  await ensurePredictions(env.DB);
  const mode=storedMode(match.metadata.queue.id);
  // A card opened while a match was running belongs to that already-ongoing
  // game, not to the NEXT match: all post-kickoff tickets are refunded.
  const events=(await env.DB.prepare('SELECT * FROM vp_events WHERE riot=? AND mode=? AND status=\'open\' AND created_at<=? ORDER BY created_at LIMIT 5')
    .bind(riot,mode,ended).all<Event>()).results;
  if(!events.length)return 0;
  const mapping=await initializeKp(env,override);if(!mapping)return 0;
  const row=await env.DB.prepare('SELECT puuid FROM tracked_players WHERE riot_id=?').bind(riot).first<{puuid:string}>();
  const player=match.players.find(p=>p.puuid===row?.puuid);
  if(!player)return 0;
  // Incomplete or inconsistent team data must never be treated as a draw/refund.
  if(!Array.isArray(match.teams)||match.teams.length!==2||match.teams.some(t=>typeof t.won!=='boolean'))return 0;
  const team=match.teams.find(t=>t.team_id===player.team_id);
  const rival=match.teams.find(t=>t.team_id!==player.team_id);
  if(!team||!rival||(team.won&&rival.won))return 0;
  const outcome=team.won?'win':rival.won?'loss':'draw';
  const payoutCutoff=start; // Kickoff timestamp itself is eligible.
  for(const e of events) {
    if(e.guild!==mapping.guildId)continue;
    const done=await env.DB.batch([
      env.DB.prepare('UPDATE vp_events SET status=\'resolved\',match_id=?,outcome=? WHERE id=? AND status=\'open\' AND created_at<=?')
        .bind(match.metadata.match_id,outcome,e.id,ended),
      env.DB.prepare('UPDATE vp_tickets SET status=CASE WHEN purchased_at>? OR ?=\'draw\' THEN \'refunded\' WHEN side=? THEN \'won\' ELSE \'lost\' END,payout=CASE WHEN purchased_at>? OR ?=\'draw\' THEN stake WHEN side=? THEN CAST(stake*odds/100 AS INTEGER) ELSE 0 END WHERE event_id=? AND status=\'pending\' AND EXISTS(SELECT 1 FROM vp_events WHERE id=? AND status=\'resolved\' AND match_id=?)')
        .bind(payoutCutoff,outcome,outcome,payoutCutoff,outcome,outcome,e.id,e.id,match.metadata.match_id),
      env.DB.prepare("UPDATE vp_lifecycle SET next_at=? WHERE event_id=? AND channel_id IS NOT NULL AND EXISTS(SELECT 1 FROM vp_events WHERE id=? AND status='resolved' AND match_id=?)")
        .bind(now,e.id,e.id,match.metadata.match_id),
    ]);
    if(done[0].meta.changes){
      console.info('vp_settled',{event:e.id,match:match.metadata.match_id,outcome,at:now});
      // Optional public result post. Ledger settlement has already committed; Discord errors cannot undo it.
      if ((env as KpEnv & {KP_EARNINGS_WEBHOOK_URL?:string}).KP_EARNINGS_WEBHOOK_URL) try {
        const total=await env.DB.prepare('SELECT COUNT(*) AS entries,COALESCE(SUM(stake),0) AS stakes,COALESCE(SUM(CASE WHEN status=\'won\' THEN 1 ELSE 0 END),0) AS hits,COALESCE(SUM(payout),0) AS payouts FROM vp_tickets WHERE event_id=?')
          .bind(e.id).first<{entries:number;stakes:number;hits:number;payouts:number}>();
        if(total?.entries){
          await ensurePosts(env);
          await enqueue(env,'vp:result:'+e.id,predictionResultPost(e,outcome,total).slice(0,1900),now);
        }
      }catch{console.warn('prediction_result_post_pending');}
    }
  }
  return events.length;
}

interface PredictionPostTotals {entries:number;stakes:number;hits:number;payouts:number}
function predictionResultPost(e:Pick<Event,'name'|'mode'>,outcome:string|null,total:PredictionPostTotals,expired=false) {
  const heading='🎯 **勝敗予想の結果**｜'+safe(e.name)+'（'+modeLabel(e.mode)+'）\n';
  if(expired)return heading+'精算期限までに対象試合を確定できなかったため全額返金。'
    +'\n予想 '+total.entries+'件｜返金合計 '+money(total.payouts);
  return heading+'試合結果：**'+(outcome==='win'?'勝利':outcome==='loss'?'敗北':'引き分け')+'**'
    +'｜予想 '+total.entries+'件／的中 '+total.hits+'件\n'
    +'予想総額 '+money(total.stakes)+'｜払い戻し総額 '+money(total.payouts)
    +'\n-# 試合開始後の予想と引き分けは返金済み。精算は1回のみ。';
}

/** Repair missing outcome notices independently of ticket settlement.
 * A Discord queue failure after the atomic wallet transaction used to leave
 * resolved bets with no result post forever, because subsequent polls skip resolved events.
 * Read only a 24h indexed window; existing kp_posts IDs prevent duplicates.
 */
export async function reconcilePredictionPosts(env:KpEnv&{KP_EARNINGS_WEBHOOK_URL?:string},now=Date.now()) {
  if(!env.KP_EARNINGS_WEBHOOK_URL)return 0;
  await ensurePredictions(env.DB);
  await ensurePosts(env);
  const pending=(await env.DB.prepare(`SELECT e.id,e.name,e.mode,e.status,e.outcome,
     COUNT(*) AS entries,COALESCE(SUM(t.stake),0) AS stakes,
     COALESCE(SUM(CASE WHEN t.status='won' THEN 1 ELSE 0 END),0) AS hits,
     COALESCE(SUM(t.payout),0) AS payouts
   FROM vp_events e JOIN vp_tickets t ON t.event_id=e.id
   WHERE e.status IN ('resolved','cancelled') AND e.created_at>=?
     AND NOT EXISTS(SELECT 1 FROM kp_posts p WHERE p.id='vp:result:'||e.id)
   GROUP BY e.id ORDER BY e.created_at DESC LIMIT 10`)
    .bind(now-24*3600000).all<Event & PredictionPostTotals & {outcome:string|null}>()).results;
  for(const e of pending)await enqueue(env,'vp:result:'+e.id,
    predictionResultPost(e,e.outcome,e,e.status==='cancelled').slice(0,1900),now);
  return pending.length;
}


/** Recheck an already published VALORANT result when its /predict ticket is still open.
 * Never infer the result from Discord text: fetch the exact match again and let
 * settlePredictions verify the server-reported start time, player and outcome.
 * At most one Henrik API request each run, and only while an unsettled event
 * has a matching indexed stored result. Ignore games already in progress
 * when the card opened so that the next eligible game can be considered.
 */
export async function recoverPendingPredictions(env:KpEnv,
  fetchMatch:(region:string,matchId:string)=>Promise<Match>,now=Date.now(),override?:KpMapping) {
  await ensurePredictions(env.DB);
  const row=await env.DB.prepare(`SELECT e.id,e.riot,e.mode,e.created_at,n.match_id,a.region
    FROM vp_events e
    JOIN tracked_players a ON a.riot_id=e.riot
    JOIN notifications n ON n.riot_id=e.riot AND n.mode=e.mode AND n.ended_at>=e.created_at
    WHERE e.status='open' AND e.created_at>=?
      AND EXISTS(SELECT 1 FROM vp_tickets t WHERE t.event_id=e.id AND t.status='pending')
    ORDER BY e.created_at,n.ended_at,n.match_id LIMIT 1`)
    .bind(now-6*3600000).first<{id:string;riot:string;mode:string;created_at:number;match_id:string;region:string}>();
  if(!row)return 0;
  const match=await fetchMatch(row.region,row.match_id);
  if(!match?.metadata?.is_completed||match.metadata.match_id!==row.match_id
    ||storedMode(match.metadata.queue?.id??'')!==row.mode)
    throw Error('Prediction recovery match data unavailable');
  const kickoff=Date.parse(match.metadata.started_at);
  if(!Number.isFinite(kickoff))throw Error('Prediction recovery kickoff unavailable');
  // A game already in progress when betting opens is still the first game.
  // settlePredictions will refund all tickets purchased after its kickoff.
  if(kickoff+match.metadata.game_length_in_ms<row.created_at)return 0;
  // If another monitor already resolved the event, settlement is idempotent.
  return settlePredictions(env,match,row.riot,now,override);
}

// 90 minutes is a contractual result deadline, not proof of no live match.
// Require a fresh post-deadline successful history check and no observed result.
// Legacy cards and unavailable history retain the six-hour fallback.
const expiryGate = `(vp_events.created_at<? OR (
  vp_events.created_at<=? AND EXISTS(SELECT 1 FROM vp_lifecycle l WHERE l.event_id=vp_events.id)
  AND EXISTS(SELECT 1 FROM monitor_state s WHERE s.key='checked:'||vp_events.riot
    AND CAST(s.value AS INTEGER)>=vp_events.created_at+5400000 AND CAST(s.value AS INTEGER)>=? AND CAST(s.value AS INTEGER)<=?)
  AND NOT EXISTS(SELECT 1 FROM notifications n WHERE n.riot_id=vp_events.riot AND n.mode=vp_events.mode AND n.ended_at>=vp_events.created_at)
))`;
export async function expirePredictions(env:Pick<KpEnv,'DB'>,now=Date.now()) {
  await ensurePredictions(env.DB);
  const args=[now-EXPIRY,now-EARLY_EXPIRY,now-CARD_RETRY,now];
  const events=(await env.DB.prepare("SELECT id FROM vp_events WHERE status='open' AND created_at<=? AND "+expiryGate+" ORDER BY created_at LIMIT 10")
    .bind(now-EARLY_EXPIRY,...args).all<{id:string}>()).results;
  let count=0;
  for(const e of events){
    const done=await env.DB.batch([
      env.DB.prepare("UPDATE vp_events SET status='cancelled' WHERE id=? AND status='open' AND "+expiryGate).bind(e.id,...args),
      env.DB.prepare("UPDATE vp_tickets SET status='refunded',payout=stake WHERE event_id=? AND status='pending' AND EXISTS(SELECT 1 FROM vp_events WHERE id=? AND status='cancelled')").bind(e.id,e.id),
      env.DB.prepare("UPDATE vp_lifecycle SET next_at=? WHERE event_id=? AND channel_id IS NOT NULL AND EXISTS(SELECT 1 FROM vp_events WHERE id=? AND status='cancelled')").bind(now,e.id,e.id),
    ]);
    if(done[0].meta.changes)count++;
  }
  await env.DB.prepare("DELETE FROM monitor_state WHERE key='vp_open' AND NOT EXISTS(SELECT 1 FROM vp_events WHERE status='open' LIMIT 1) AND NOT EXISTS(SELECT 1 FROM vp_lifecycle WHERE next_at IS NOT NULL AND channel_id IS NOT NULL LIMIT 1)").run();
  return count;
}
// Store only Discord-confirmed IDs; never persist interaction tokens.
export async function linkPredictionMessage(db:D1Database,id:string,guild:string,channel:string,message:string,now=Date.now()){
  if(![id,guild,channel,message].every(x=>VALID_ID.test(x)))return false;
  await ensurePredictions(db);
  const [result]=await db.batch([
    db.prepare(`UPDATE vp_lifecycle SET channel_id=?,message_id=?,next_at=(
      SELECT CASE WHEN status='open' THEN closes_at ELSE ? END FROM vp_events WHERE id=?)
      WHERE event_id=? AND (message_id IS NULL OR (message_id=? AND channel_id=?))
      AND EXISTS(SELECT 1 FROM vp_events WHERE id=? AND guild=?)`)
      .bind(channel,message,now,id,id,message,channel,id,guild),
    db.prepare("INSERT OR IGNORE INTO monitor_state(key,value) SELECT 'vp_open','1' WHERE EXISTS(SELECT 1 FROM vp_lifecycle WHERE event_id=? AND channel_id=? AND message_id=? AND next_at IS NOT NULL)").bind(id,channel,message),
  ]);
  return result.meta.changes===1;
}
export async function predictionCardsDue(db:D1Database,now=Date.now()){
  return Boolean(await db.prepare('SELECT 1 FROM vp_lifecycle WHERE next_at IS NOT NULL AND channel_id IS NOT NULL AND next_at<=? LIMIT 1').bind(now).first());
}
export async function syncPredictionCards(db:D1Database,guild:string,edit:(channel:string,message:string,card:ReturnType<typeof predictionCard>)=>Promise<unknown>,now=Date.now()){
  await ensurePredictions(db);
  const due=(await db.prepare(`SELECT e.*,l.channel_id,l.message_id,e.outcome FROM vp_lifecycle l JOIN vp_events e ON e.id=l.event_id
    WHERE l.next_at IS NOT NULL AND l.channel_id IS NOT NULL AND l.next_at<=? AND e.guild=?
    ORDER BY l.next_at LIMIT 3`).bind(now,guild).all<Event&{channel_id:string;message_id:string;outcome:string|null}>()).results;
  let count=0;
  for(const e of due){
    const phase:CardPhase=e.status==='resolved'?'resolved':e.status==='cancelled'?'cancelled':now>=e.closes_at?'closed':'open';
    if(phase==='open')continue;
    try{
      const total=phase==='closed'?undefined:(await db.prepare("SELECT COUNT(*) AS entries,COALESCE(SUM(stake),0) AS stakes,COALESCE(SUM(CASE WHEN status='won' THEN 1 ELSE 0 END),0) AS hits,COALESCE(SUM(payout),0) AS payouts FROM vp_tickets WHERE event_id=?").bind(e.id).first<PredictionPostTotals>())??undefined;
      await edit(e.channel_id,e.message_id,predictionCard(e,phase,e.outcome,total));
      // Never clear a terminal update queued during a concurrent closing PATCH.
      if(phase==='closed')await db.prepare("UPDATE vp_lifecycle SET next_at=NULL WHERE event_id=? AND EXISTS(SELECT 1 FROM vp_events WHERE id=? AND status='open')").bind(e.id,e.id).run();
      else await db.prepare("DELETE FROM vp_lifecycle WHERE event_id=? AND EXISTS(SELECT 1 FROM vp_events WHERE id=? AND status=?)").bind(e.id,e.id,phase).run();
      count++;
    }catch(error){
      if(error instanceof Error&&error.message==='discord_http_404'){
        await db.prepare('UPDATE vp_lifecycle SET channel_id=NULL,message_id=NULL,next_at=NULL WHERE event_id=?').bind(e.id).run();
      }else{
        await db.prepare('UPDATE vp_lifecycle SET next_at=? WHERE event_id=?').bind(now+CARD_RETRY,e.id).run();
        console.warn('prediction_card_update_pending');
      }
    }
  }
  return count;
}
