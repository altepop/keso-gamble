import type {KpEnv} from './kp.ts';
// CPU戦のKP. The numbers live in js/duel-bonus.js, shared with the screen; the payment is a trigger on the verified
// result receipt, so it commits with the last move or not at all. An abandoned match has no receipt and pays nothing.
// @ts-expect-error The shared pure browser engine has no TypeScript declarations.
import {duelBrainStats,DUEL_CPU_EXTRA,DUEL_CPU_EXTRA_DAILY,DUEL_CPU_KP,DUEL_CPU_SWEEP,DUEL_CPU_TODAY_MULTIPLE,DUEL_CPU_TRIO_KP,DUEL_GAME_NAMES,DUEL_PICKUP_GAMES} from '../../../js/duel-bonus.js';
const DAY='((NEW.occurred_at+32400000)/86400000)',GAMES=Object.keys(DUEL_GAME_NAMES).length;
const TODAY=`CASE ${DAY}%${DUEL_PICKUP_GAMES.length} ${(DUEL_PICKUP_GAMES as string[]).map((g,i)=>`WHEN ${i} THEN '${g}'`).join(' ')} END`;
const PRICE=`(SELECT CASE s.difficulty ${Object.entries(DUEL_CPU_KP).map(([level,kp])=>`WHEN '${level}' THEN ${`CASE WHEN NEW.game='trio' THEN ${DUEL_CPU_TRIO_KP[level]} ELSE ${kp} END`}`).join(' ')} ELSE 0 END FROM kp_duel_pve_sessions s WHERE s.id=NEW.match_id AND s.guild=NEW.guild AND s.user=NEW.user)*(CASE WHEN NEW.game=${TODAY} THEN ${DUEL_CPU_TODAY_MULTIPLE} ELSE 1 END)`;
const MINE=`guild=NEW.guild AND user=NEW.user AND day=${DAY}`,EXTRA_LEFT=`NEW.game<>'trio' AND (SELECT SUM(x.extra) FROM kp_duel_pve_days x WHERE x.guild=NEW.guild AND x.user=NEW.user AND x.day=${DAY})<${DUEL_CPU_EXTRA_DAILY}`;
export const DUEL_CPU_KP_DDL=[
 // best: KP already paid for the game's first win that day. extra: later wins paid that day.
 `CREATE TABLE IF NOT EXISTS kp_duel_pve_days(guild TEXT NOT NULL,user TEXT NOT NULL,day INTEGER NOT NULL,game TEXT NOT NULL,best INTEGER NOT NULL DEFAULT 0,extra INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(guild,user,day,game)) WITHOUT ROWID`,
 'CREATE INDEX IF NOT EXISTS kp_duel_pve_daily_rank ON kp_duel_pve_days(guild,day)',
 "CREATE INDEX IF NOT EXISTS kp_duel_brain_attempts ON kp_duel_progress_receipts(guild,user,occurred_at) WHERE mode='pve'",
 'DROP TRIGGER IF EXISTS kp_duel_pve_kp_pay',
 `CREATE TRIGGER kp_duel_pve_kp_pay AFTER INSERT ON kp_duel_progress_receipts
 WHEN NEW.mode='pve' AND NEW.applied_at IS NOT NULL
  AND (NEW.outcome='win' OR (NEW.outcome='draw' AND NEW.game='trio' AND EXISTS(SELECT 1 FROM kp_duel_pve_sessions s WHERE s.id=NEW.match_id AND s.difficulty='strong')))
  AND EXISTS(SELECT 1 FROM kp_wallets w WHERE w.guild=NEW.guild AND w.user=NEW.user) BEGIN
  INSERT OR IGNORE INTO kp_duel_pve_days(guild,user,day,game) VALUES(NEW.guild,NEW.user,${DAY},NEW.game);
  INSERT OR IGNORE INTO kp_ledger(id,guild,user,delta,kind,at)
   SELECT 'duel-pve:'||NEW.match_id||':'||NEW.user,NEW.guild,NEW.user,p.pay,'duel-pve',NEW.occurred_at
   FROM (SELECT CASE WHEN ${PRICE}>best THEN ${PRICE}-best WHEN ${EXTRA_LEFT} THEN ${DUEL_CPU_EXTRA} ELSE 0 END AS pay FROM kp_duel_pve_days WHERE ${MINE} AND game=NEW.game) p WHERE p.pay>0;
  UPDATE kp_duel_pve_days SET extra=extra+(CASE WHEN ${PRICE}<=best AND ${EXTRA_LEFT} THEN 1 ELSE 0 END),best=MAX(best,${PRICE}) WHERE ${MINE} AND game=NEW.game;
  INSERT OR IGNORE INTO kp_ledger(id,guild,user,delta,kind,at)
   SELECT 'duel-pve-all:'||NEW.guild||':'||NEW.user||':'||${DAY},NEW.guild,NEW.user,${DUEL_CPU_SWEEP},'duel-pve',NEW.occurred_at
   WHERE (SELECT COUNT(*) FROM kp_duel_pve_days WHERE ${MINE} AND best>0)=${GAMES};
 END`
] as const;
export interface DuelCpuDay {day:number;best:Record<string,number>;extra:number}
/** Today's (JST) paid amounts, at most one row per game. No table yet means nobody has finished a CPU match. */
export async function duelCpuDay(env:Pick<KpEnv,'DB'>,guild:string,user:string,now=Date.now()):Promise<DuelCpuDay>{
 const day=Math.floor((now+32400000)/86400000);
 let rows:Array<{game:string;best:number;extra:number}>=[];
 try{rows=(await env.DB.prepare('SELECT game,best,extra FROM kp_duel_pve_days WHERE guild=? AND user=? AND day=?').bind(guild,user,day).all<{game:string;best:number;extra:number}>()).results;}
 catch(error){if(!String(error).includes('no such table'))throw error;}
 return {day,best:Object.fromEntries(rows.map(r=>[r.game,Number(r.best)])),extra:rows.reduce((n,r)=>n+Number(r.extra),0)};
}
export interface DuelCpuReward {amount:number;sweep:number;today:DuelCpuDay}
/** What a finished match paid. null when the ledger cannot be read: the result itself is already saved. */
export async function duelCpuReward(env:Pick<KpEnv,'DB'>,guild:string,user:string,match:string,at:number):Promise<DuelCpuReward|null>{
 try{
  const first=`duel-pve:${match}:${user}`,sweep=`duel-pve-all:${guild}:${user}:${Math.floor((at+32400000)/86400000)}`;
  const rows=(await env.DB.prepare('SELECT id,delta FROM kp_ledger WHERE id IN (?,?) AND at=?').bind(first,sweep,at).all<{id:string;delta:number}>()).results;
  const paid=(id:string)=>Number(rows.find(r=>r.id===id)?.delta??0);
  return {amount:paid(first),sweep:paid(sweep),today:await duelCpuDay(env,guild,user)};
 }catch{console.warn('duel_cpu_reward_read_failed');return null;}
}

export async function readBrainStats(env:Pick<KpEnv,'DB'>,guild:string,user:string,now=Date.now()){
 const day=Math.floor((now+32400000)/86400000),start=day*86400000-32400000;
 try{
  const [results,attempts]=await env.DB.batch([
   env.DB.prepare(`SELECT user,day,game,best FROM kp_duel_pve_days WHERE guild=? AND day=?
    UNION ALL SELECT user,day,game,best FROM kp_duel_pve_days WHERE guild=? AND user=? AND day>=? AND day<?`)
    .bind(guild,day,guild,user,day-(day+3)%7,day),
   env.DB.prepare(`SELECT r.game,r.outcome,r.occurred_at,s.difficulty FROM kp_duel_progress_receipts r
    JOIN kp_duel_pve_sessions s ON s.id=r.match_id AND s.guild=r.guild AND s.user=r.user
    WHERE r.guild=? AND r.user=? AND r.mode='pve' AND r.applied_at IS NOT NULL
    AND r.occurred_at>=? AND r.occurred_at<? ORDER BY r.occurred_at,r.match_id`).bind(guild,user,start-(day+3)%7*86400000,start+86400000)
  ]);
  return duelBrainStats(day,user,results!.results,attempts!.results);
 }catch(error){
  if(!String(error).includes('no such table'))throw error;
  return duelBrainStats(day,user,[],[]);
 }
}
