// KPの額と条件。金額を決めるのはKP側のWorkerだけで、画面はここの値を説明に使う。
/** DEBUT: はじめて勝った時に1人1回だけ。倍率は掛けない。 */
export const PAY={play:100,win:200},FIRST=1000,DEBUT=5000;
/** 倍率と確率。大きい方から順に判定する。初勝利の1000KPには掛けない。 */
export const BOOSTS=[{mult:100,chance:.001},{mult:10,chance:.02}];
/** 倍率は試合の始めには知らせない。試合が動き出してから、この秒数のどこか（先に得点が入ればその直後）で突然始まる。 */
export const SUDDEN={from:6,to:22};
/** r は0以上1未満の乱数。 */
export function rollBoost(r){let at=0;for(const b of BOOSTS){at+=b.chance;if(r<at)return b.mult;}return 1;}
export const basePay=(outcome,mult=1)=>(outcome==='win'?PAY.win:outcome==='lose'||outcome==='draw'?PAY.play:0)*mult;
/** 日の区切りは日本時間の朝9時。 */
export const payDay=now=>new Date(now).toISOString().slice(0,10);
/** 自分で動かした時間の下限（試合全体に対する割合）。 */
export const ACTIVE=.15;
