import rules from '../mode-rewards.json' with {type:'json'};
export const UNITE_WIN_MULTIPLIER=10;
import {applyLuck,luckFor,luckLabel} from './luck.ts';
import type {KpEnv} from './kp.ts';
import {evaluateRelicBonus,winLoadout,relicFlags,relicWinFactor,uniteRelicWeek,type RelicCollection} from './relics.ts';
import {UNITE_REWARD_SCHEMA} from './unite-reward-schema.ts';
import {schemaMark} from './schema-marker.ts';
// @ts-expect-error The shared pure table has no TypeScript declarations.
import {unitePokemon,unitePokemonBonus} from '../../../js/unite-bonus.js';
/** Only public, individually verified rank-match stats grant a performance bonus. */
export interface UnitePerformance {
 pokemon?:string;rockBuild?:boolean;ko:number;ast:number;int?:number;ours:number;theirs:number;dmg?:string;heal:string;tkn:string;surrendered:boolean;
}
function damageNumber(raw:string){
 if(typeof raw!=='string')return 0;
 const m=raw.trim().replaceAll(',','').match(/^(\d+(?:\.\d+)?)([kKmM]?)$/);
 if(!m)return 0;
 const n=Number(m[1])*(m[2].toLowerCase()==='m'?1_000_000:m[2]?1_000:1);
 return Number.isFinite(n)&&n>=0?n:0;
}
/** All build-specific bonuses are inferred from verified public match contribution.
 * Rock Tomb / Stealth Rock is only claimed when both move labels exist in UniteAPI.
 * Other Crustle players still qualify by assists, interrupts, damage and durability. */
function performanceBonus(win:boolean,p:UnitePerformance|null|undefined){
 if(!p||![p.ko,p.ast,p.ours,p.theirs].every(n=>Number.isSafeInteger(n)&&n>=0))return {bonus:0,note:''};
 const actions=p.ko+p.ast,heal=damageNumber(p.heal),taken=damageNumber(p.tkn),dealt=damageNumber(p.dmg??'');
 const disrupt=Number.isSafeInteger(p.int)&&p.int!>=0?p.int!:0;
 const high=actions>=25||p.ast>=16||heal>=100_000||taken>=120_000;
 const active=high||actions>=18||p.ast>=11||heal>=60_000||taken>=85_000;
 const own=p.pokemon?unitePokemonBonus(p.pokemon,{ko:p.ko,ast:p.ast,int:disrupt,dmg:dealt,tkn:taken,heal}) as {title:string;level:'win'|'mark'|'great';kp:number}:null;
 const crustle=p.pokemon==='Crustle';
 const stoneAssist=crustle&&p.ast>=4&&(taken>=50_000||disrupt>=1||dealt>=40_000);
 const zoneElite=crustle&&p.ast>=7&&(taken>=80_000||(disrupt>=2&&dealt>=40_000)||dealt>=65_000);
 const rockBuild=crustle&&p.rockBuild===true;
 const wallAndRocks=rockBuild&&p.ast>=3&&(disrupt>=1||dealt>=35_000);
 const fullLock=rockBuild&&p.ast>=7&&dealt>=50_000&&(disrupt>=2||taken>=50_000);
 if(win){
  const normal=high?300:active?160:0;
  const special=fullLock?460:wallAndRocks?300:zoneElite?380:stoneAssist?240:0;
  const contribution=Math.max(normal,special);
  const margin=p.ours-p.theirs>=200?120:0;
  const name=contribution===460?'🪨 がんせき封鎖・ステロ制圧'
   :rockBuild&&contribution===300&&wallAndRocks?'🪨 岩壁＆ステロ支援'
   :contribution===380&&zoneElite?'🪨 鉄壁のイワパレス'
   :contribution===240&&stoneAssist?'🪨 岩壁サポート'
   :contribution===300?'大活躍':'チーム貢献';
  const parts=[...contribution?[name]:[],...margin?['大差勝利']:[]];
  const bonus=(contribution+margin)*UNITE_WIN_MULTIPLIER;
  const who=own&&(unitePokemon(p.pokemon)?.name??p.pokemon!.replace(/&#?\w+;|[^\w .:'-]/g,'').slice(0,24));
  const ownNote=own?`（${who}「${own.title}」${{win:'',mark:' 達成',great:' 大成功'}[own.level]} +${own.kp.toLocaleString('ja-JP')} KP）`:'';
  return {bonus:bonus+(own?.kp??0),note:(parts.length?`（${parts.join('・')} +${bonus} KP）`:'')+ownNote};
 }
 // Losses can only be eased; a defeat can never pay positive KP.
 const close=!p.surrendered&&p.theirs>=p.ours&&p.theirs-p.ours<=80;
 const rockContribution=crustle&&(stoneAssist||zoneElite||wallAndRocks||fullLock);
 const ownMark=own&&own.level!=='win';
 const bonus=(active||rockContribution?100:0)+(fullLock?100:0)+(close?100:0)+(ownMark?100:0);
 const parts=[...rockContribution?['🪨 岩壁で奮闘']:active?['奮闘']:[],...close?['接戦']:[],...ownMark?[`「${own.title}」達成`]:[]];
 return {bonus,note:bonus?`（${parts.join('・')}）`:''};
}
export function uniteQuote(win:boolean,wins:number,losses:number,seed:string,reset=false,performance?:UnitePerformance){
 if(![wins,losses].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=5))throw Error('Invalid Unite streak');
 const nextWins=win?Math.min(5,(reset?0:wins)+1):0,nextLosses=win?0:Math.min(5,(reset?0:losses)+1);
 const base=win?rules.unite.win[nextWins-1]:rules.unite.loss[nextLosses-1],luck=luckFor('unite:'+seed);
 const ordinary=applyLuck(base,luck),extra=performanceBonus(win,performance);
 const net=win?ordinary+extra.bonus:ordinary>=0?ordinary:Math.min(-50,ordinary+extra.bonus);
 const used=net-ordinary;
 const bonusNote=win?extra.note:used>0?`（${extra.note.replace(/^（|）$/g,'')}・損失${used} KP軽減）`:'';
 return {wins:nextWins,losses:nextLosses,base,net,note:`（${win?nextWins+'連勝':nextLosses+'連敗'}・基本${base>0?'+':''}${base} KP）`+bonusNote+luckLabel(luck,base)};
}
export async function ensureUniteRewards(env:KpEnv){
 // Normal production deployment provisions the schema before switching code.
 // Local/older environments can recover missing additive tables on initialization.
 const mark=await schemaMark(env,'unite-rewards',UNITE_REWARD_SCHEMA);if(mark.done)return;
 const ready=await env.DB.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name IN ('unite_streaks','unite_rewards','unite_reward_apply','unite_relic_weekly','relic_effect_logs','unite_atomic_receipts','unite_atomic_receipts_at','unite_atomic_apply_v1','unite_pending_receipts','unite_pending_member')").first<{n:number}>();
 const steps=[...(ready?.n!==UNITE_REWARD_SCHEMA.length?UNITE_REWARD_SCHEMA.map(sql=>env.DB.prepare(sql)):[]),...mark.record];
 if(steps.length)await env.DB.batch(steps);
}
interface UniteSettlement {note:string;delta:number;relicBonus:number}
async function readUniteSettlement(env:KpEnv,id:string,guild:string,user:string):Promise<UniteSettlement|null>{
 const row=await env.DB.prepare(`SELECT r.note,l.delta,COALESCE(b.delta,0) AS relicBonus,a.raw_bonus AS rawBonus
 FROM unite_rewards r JOIN kp_ledger l ON l.id=r.id AND l.guild=r.guild AND l.user=r.user
 LEFT JOIN kp_ledger b ON b.id='relic:'||r.id AND b.guild=r.guild AND b.user=r.user AND b.kind='relic'
 LEFT JOIN unite_atomic_receipts a ON a.id=r.id
 WHERE r.id=? AND r.guild=? AND r.user=?`).bind(id,guild,user).first<UniteSettlement&{rawBonus:number|null}>();
 if(!row)return null;
 if(row.rawBonus!==null&&row.rawBonus>0&&row.relicBonus<=0)throw Error('Unite atomic receipt invariant violated');
 return {note:row.note,delta:row.delta,relicBonus:row.relicBonus};
}
export async function settleUnite(env:KpEnv,input:{id:string;guild:string;uid:string;user:string;fingerprint:string;win:boolean;now:number;seed:string;reset?:boolean;performance?:UnitePerformance;observedRelics?:RelicCollection|null}):Promise<UniteSettlement>{
 for(let n=0;n<5;n++){
  const existing=await readUniteSettlement(env,input.id,input.guild,input.user);
  if(existing)return existing; // Legacy receipts are immutable; do not invent a historical loadout.
  const p=await env.DB.prepare(`SELECT p.wins,p.losses,p.version,p.user,CASE WHEN ? THEN NULL ELSE s.data END AS data,s.version AS stateVersion
   FROM unite_streaks p JOIN kp_state s ON s.guild=p.guild AND s.user=p.user
   WHERE p.guild=? AND p.uid=?`).bind(input.observedRelics!==undefined?1:0,input.guild,input.uid).first<{wins:number;losses:number;version:number;user:string;data:string;stateVersion:number}>();
  if(!p||p.user!==input.user)throw Error('Unite owner or state mismatch');
  const q=uniteQuote(input.win,p.wins,p.losses,input.seed,input.reset,input.performance);
  let raw=0,details='{}';
  if(input.win&&q.net>0){
   const c=input.observedRelics===undefined?(JSON.parse(p.data) as {relics?:RelicCollection}).relics:input.observedRelics;
   if(c?.equipped?.length){
    const loadout=winLoadout(c,'unite',q.net,input.now),detail=evaluateRelicBonus(loadout,'unite',{amount:q.net,win:true});
    raw=Math.floor(detail.bonus*relicWinFactor(relicFlags(loadout),false));
    if(!Number.isSafeInteger(raw)||raw<0)throw Error('Invalid Unite relic bonus');
    if(raw>0)details=JSON.stringify({lines:detail.lines,sets:detail.sets,resonance:detail.resonance,curseReversed:detail.curseReversed,kind:'safe'});
   }
  }
  // One D1 statement, one transaction. No base-only success or swallowed payout exception.
  // Version guards bind the exact loadout and streak used for this quote.
  await env.DB.prepare(`INSERT INTO unite_atomic_receipts(id,guild,uid,user,fingerprint,win,base,net,wins,losses,note,expected_version,state_version,at,week,raw_bonus,details)
   SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?
   WHERE NOT EXISTS(SELECT 1 FROM unite_rewards WHERE id=?)
    AND EXISTS(SELECT 1 FROM unite_streaks WHERE guild=? AND uid=? AND user=? AND version=?)
    AND EXISTS(SELECT 1 FROM kp_state WHERE guild=? AND user=? AND version=?)
   ON CONFLICT(id) DO NOTHING`)
   .bind(input.id,input.guild,input.uid,input.user,input.fingerprint,Number(input.win),q.base,q.net,q.wins,q.losses,q.note,p.version,p.stateVersion,input.now,uniteRelicWeek(input.now),raw,details,input.id,input.guild,input.uid,input.user,p.version,input.guild,input.user,p.stateVersion).run();
  const saved=await readUniteSettlement(env,input.id,input.guild,input.user);
  if(saved)return saved;
 }
 throw Error('Unite concurrent settlement');
}
