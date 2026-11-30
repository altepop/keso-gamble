// 学習/推論で共通の公開特徴量。相手の手牌・山・内部フリテンは受け取らない。
import {kindOf,isHonor,doraFromIndicator} from './tiles.js?v=web-ba1f1a1a1056e0e1';
import {visibleCounts,waitShapeSupport} from './wait-shapes.js?v=web-ba1f1a1a1056e0e1';
export const RON_FEATURE_SCHEMA='public-ron-features/1';
export const RON_FEATURE_NAMES=Object.freeze(['bias','honor','terminal','rank28','rank37','rank46','seen2','seen3','seen4','tanki','shanpon','ryanmen1','ryanmen2','kanchan','penchan','kokushi','dora','dealer','wall32','wall12','age4','age8','river12','passed12','ankan']);
export function ronRiskFeatures(v,k,s,visible=visibleCounts(v)){
 if(s===v.seat||!v.riichi[s])throw Error('a different riichi seat is required');
 const river=v.discards[s],support=waitShapeSupport(v,k,s,visible),f=new Set(support.forms);
 const knownSafe=river.some(d=>kindOf(d.id)===k)||Boolean(v.postRiichiSafe?.[s]?.includes(k))||support.possible===0;
 const n=k%9,h=isHonor(k),a=river.findIndex(d=>d.riichi),age=a<0?0:river.length-a-1,ryanmen=Number(f.has('ryanmenLow'))+Number(f.has('ryanmenHigh'));
 const values=[1,h,!h&&(n===0||n===8),!h&&(n===1||n===7),!h&&(n===2||n===6),!h&&(n===3||n===5),visible[k]===2,visible[k]===3,visible[k]===4,f.has('tanki'),f.has('shanpon'),ryanmen===1,ryanmen===2,f.has('kanchan'),f.has('penchan'),f.has('kokushi'),v.doraIndicators.some(id=>doraFromIndicator(kindOf(id))===k),s===v.dealer,v.wallLeft<=32,v.wallLeft<=12,age>=4,age>=8,river.length>=12,(v.postRiichiSafe?.[s]?.length??0)>=12,v.melds[s].some(m=>m.type==='ankan')].map(Number);
 return {knownSafe,values};
}
