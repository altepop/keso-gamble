// 全キャラ共通のレベル。負けても進む。上がるとコイン・ワイルド点・ケソ玉がもらえ、強さは変わらない。数値はすべて仮。
import {addGems} from './skins.js';
export const XP={win:20,draw:15,lose:10};
/** レベル n から n+1 までに必要な経験値。上がるほど増え、200で止まる。 */
export const needOf=n=>Math.min(200,40+n*10);
const whole=v=>Number.isSafeInteger(v)&&v>0?v:0;
export function levelOf(xp){let n=1,left=whole(xp);while(left>=needOf(n)){left-=needOf(n);n++;}return {n,left,need:needOf(n)};}
/** レベル n に上がった時のごほうび。10の倍数は特別。 */
export const prizeAt=n=>n%10===0?{gem:100}:[{gem:10},{coin:50},{pt:1}][(n-1)%3];
export function applyLevel(r,outcome){
 const got=XP[outcome]??0;if(!got)return {roster:r,change:null};const before=levelOf(r.xp),xp=whole(r.xp)+got,after=levelOf(xp),prize={coin:0,pt:0,gem:0};let roster={...r,xp};
 for(let n=before.n+1;n<=after.n;n++)for(const [k,v] of Object.entries(prizeAt(n))){
  // 全員そろった後は、使い道のないコインとワイルド点をケソ玉に替える。
  if(k==='gem'||!r.goal){const g=k==='gem'?v:10;prize.gem+=g;roster=addGems(roster,g);}else{prize[k]+=v;roster={...roster,[k]:whole(roster[k])+v};}}
 return {roster,change:{got,from:before.n,to:after.n,left:after.left,need:after.need,prize}};
}
