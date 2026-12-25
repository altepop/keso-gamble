// 決闘のボーナス: one place for the numbers, used by the screen and the Worker (which decides and pays).
export const DUEL_BONUS_MAX=20000,DUEL_PICKUP_MULTIPLE=2,DUEL_CONSOLATION_DIVISOR=5,DUEL_PAIR_DAILY=3;
export const DUEL_PICKUP_GAMES=['othello','gomoku','connect4','hitblow','bluffdice','poker'];
export const DUEL_GAME_NAMES={trio:'三目並べ',othello:'オセロ',gomoku:'五目並べ',connect4:'四目並べ',hitblow:'ヒット＆ブロー',bluffdice:'ブラフダイス',poker:'５カードポーカー'};
/** This week's pickup game. Weeks start on Monday 0:00 JST. */
export function duelPickupGame(now=Date.now()){
 const day=Math.floor((now+32400000)/86400000);
 return DUEL_PICKUP_GAMES[Math.floor((day-(day+3)%7)/7)%DUEL_PICKUP_GAMES.length];
}
export function duelBonusFor(stake,outcome,pickup=false){
 const base=Math.min(stake,DUEL_BONUS_MAX);
 return outcome==='win'?base*(pickup?DUEL_PICKUP_MULTIPLE:1):Math.floor(base/DUEL_CONSOLATION_DIVISOR);
}
/** ' 🎁 ボーナス +…' for one player. It comes with the response to the last move; afterwards it is in 入出金履歴. */
export function duelBonusText(match,user){
 const b=(match.bonus??[]).find(x=>x.user===user),kp=n=>Number(n).toLocaleString('ja-JP')+' KP';
 return b?'　🎁 ボーナス +'+kp(b.amount)+(b.relic?'　🔮 遺物 +'+kp(b.relic):''):'';
}
