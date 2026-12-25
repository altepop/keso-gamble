import type {KpEnv} from './kp.ts';
import type {PostEnv} from './racing-posts.ts';
import type {BoardDuel} from './board-duels.ts';
import {creditVerifiedRelicBonus} from './relics.ts';
import {earningsWebhook,enqueue,ensurePosts} from './racing-posts.ts';
// 決闘の勝ちボーナス: KP on top of the stakes for a duel played to its end (never for a resignation or a timeout).
// The winner gets the stake again, twice in this week's pickup game; the loser, or both after a draw, get a fifth of the stake.
// The credit is a trigger on the verified result receipt, so it commits with the last move or not at all.
// @ts-expect-error The shared pure browser engine has no TypeScript declarations.
import {DUEL_BONUS_MAX,DUEL_CONSOLATION_DIVISOR,DUEL_GAME_NAMES,DUEL_PAIR_DAILY,DUEL_PICKUP_GAMES,DUEL_PICKUP_MULTIPLE} from '../../../js/duel-bonus.js';
const DAY=(at:string)=>`((${at}+32400000)/86400000)`;
// The same week and game as duelSeasonEvent: JST weeks from Monday, day number ÷ 7, in the order above.
const PICKUP=`CASE ((${DAY('NEW.occurred_at')}-((${DAY('NEW.occurred_at')}+3)%7))/7)%${DUEL_PICKUP_GAMES.length} ${(DUEL_PICKUP_GAMES as string[]).map((g,i)=>`WHEN ${i} THEN '${g}'`).join(' ')} END`;
export const DUEL_BONUS_TRIGGERS=[
 'DROP TRIGGER IF EXISTS kp_duel_bonus_pay',
 `CREATE TRIGGER kp_duel_bonus_pay AFTER INSERT ON kp_duel_progress_receipts WHEN NEW.mode='pvp' AND NEW.applied_at IS NOT NULL BEGIN
  INSERT OR IGNORE INTO kp_ledger(id,guild,user,delta,kind,at)
   SELECT 'duel-bonus:'||NEW.match_id||':'||NEW.user,NEW.guild,NEW.user,
    CASE WHEN NEW.outcome='win' THEN MIN(d.stake,${DUEL_BONUS_MAX})*(CASE WHEN NEW.game=${PICKUP} THEN ${DUEL_PICKUP_MULTIPLE} ELSE 1 END) ELSE MIN(d.stake,${DUEL_BONUS_MAX})/${DUEL_CONSOLATION_DIVISOR} END,'duel-bonus',NEW.occurred_at
   FROM kp_board_duels d WHERE d.id=NEW.match_id AND d.guild=NEW.guild
    AND (SELECT COUNT(*) FROM kp_duel_progress_receipts r WHERE r.guild=NEW.guild AND r.user=NEW.user AND r.opponent=NEW.opponent AND r.mode='pvp' AND r.occurred_at>=${DAY('NEW.occurred_at')}*86400000-32400000)<=${DUEL_PAIR_DAILY};
 END`
];
export interface DuelBonus {user:string;amount:number;relic:number}
const kp=(n:number)=>n.toLocaleString('ja-JP')+' KP';
/** After the last move: the relics' part for the winner (at most the bonus again) and one post. The KP above is already safe. */
export async function finishDuelBonus(env:KpEnv,match:BoardDuel):Promise<DuelBonus[]>{
 try{
  const ids=[match.user_a,match.user_b].map(user=>'duel-bonus:'+match.id+':'+user);
  const rows=(await env.DB.prepare('SELECT user,delta FROM kp_ledger WHERE id IN (?,?)').bind(...ids).all<{user:string;delta:number}>()).results;
  const out:DuelBonus[]=[];
  for(const r of rows){
   const win=r.user===match.winner,amount=Number(r.delta);
   out.push({user:r.user,amount,relic:win?await creditVerifiedRelicBonus(env,match.guild,r.user,'duel-bonus:'+match.id+':'+r.user,'duel',amount,true,match.updated_at):0});
  }
  if(earningsWebhook(env as PostEnv)){
   const won=out.find(x=>x.user===match.winner),game=(DUEL_GAME_NAMES as Record<string,string>)[match.game];
   const extra=won?`\n🎁 勝ちボーナス **+${kp(won.amount)}**${won.relic?`　🔮 遺物 **+${kp(won.relic)}**`:''}`:'';
   const text=match.winner==='draw'?`⚔️ **決闘・${game}**　引き分け\n<@${match.user_a}> と <@${match.user_b}> は互角や！ 賭け金は返ってきたで。`
    :`⚔️ **決闘・${game}　決着！**\n<@${match.winner}> が <@${match.winner===match.user_a?match.user_b:match.user_a}> に勝って **+${kp(match.stake)}**${extra}`;
   await ensurePosts(env);await enqueue(env,'duel-result:'+match.id,text,match.updated_at);
  }
  return out;
 }catch{console.warn('duel_bonus_finish_pending');return [];}
}
