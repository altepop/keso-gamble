// KPの額（仮）。金額を決めるのはKP側のWorkerだけで、画面はここの値を説明に使う。KPを賭けることはできない。
/** 勝った時の額。相手の中でいちばん強い人で決まる。human は、KPつきで最後まで遊んだほかの人。 */
export const WIN=Object.freeze({human:1000,hard:1000,normal:600,easy:300});
/** 負けても、自分で最後まで遊べばもらえる額。 */
export const PLAY=200;
/** 短い試合は、時間が半分なので額も半分。初勝利のボーナスは変わらない。 */
export const fee=(n,short)=>short?n/2:n;
/** その日の最初の1勝（朝9時に更新）と、はじめての1勝（1人1回だけ）。 */
export const FIRST=2000,DEBUT=5000;
export const LEVEL_ORDER=Object.freeze(['easy','normal','hard']);
/** 席にいるCPUのうち、いちばん強いもの。いなければ null。 */
export const strongest=levels=>LEVEL_ORDER.findLast(l=>levels.includes(l))??null;
