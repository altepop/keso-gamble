// 対象はリーチ者1人の潜在ロン。頭ハネ/支払額/他家の和了は別の評価。
import{ronRiskFeatures}from'./ron-risk-features.js?v=web-e25dfa7662a6cd13';
import{RON_MODEL}from'./ron-risk-model.js?v=web-e25dfa7662a6cd13';
export function ronProbability(v,k,s,visible){
 if(s===v.seat||!v.riichi[s])return null;
 const {knownSafe,values}=ronRiskFeatures(v,k,s,visible);
 if(knownSafe)return 0;
 const z=values.reduce((sum,x,i)=>sum+x*RON_MODEL.weights[i],0);
 return 1/(1+Math.exp(-Math.max(-35,Math.min(35,z))));
}
// 従来の押し引き係数の単位へ戻す。学習標本の平均危険度/正解数で固定。
export const RON_RISK_SCALE=RON_MODEL.riskScale;
