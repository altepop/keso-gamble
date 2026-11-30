// 最終打牌の推定点数比較。通常巡目の和了率や、相手の隠れた聴牌を仮定しない。
import{notenPayments}from'../engine/scoring.js?v=web-ba1f1a1a1056e0e1';
import{kindOf,isRed,doraFromIndicator}from'./tiles.js?v=web-ba1f1a1a1056e0e1';
import{ronProbability}from'./ron-risk.js?v=web-ba1f1a1a1056e0e1';
import{visibleCounts,waitShapeSupport}from'./wait-shapes.js?v=web-ba1f1a1a1056e0e1';
import{TERMINAL_LOSS_MODEL}from'./terminal-loss-model.js?v=web-ba1f1a1a1056e0e1';

/** リーチ者以外の聴牌/不聴を全組合せで列挙。均等確率を付けない。 */
export function terminalSettlements(v,target,ready){
 const unknown=[0,1,2,3].filter(p=>p!==v.seat&&p!==target);
 return Array.from({length:1<<unknown.length},(_,mask)=>{const t=[false,false,false,false];t[target]=true;t[v.seat]=ready;unknown.forEach((p,j)=>{t[p]=Boolean(mask&(1<<j));});return notenPayments(t)[v.seat];});
}
export function terminalLossBounds(v,id,target){
 const k=kindOf(id);
 if(waitShapeSupport(v,k,target).forms.join(',')==='kokushi'){const loss=(target===v.dealer?48000:32000)+300*v.honba;return {key:'kokushi',low:loss,high:loss};}
 const bonus=Number(isRed(id))+v.doraIndicators.filter(d=>doraFromIndicator(kindOf(d))===k).length;
 const group=TERMINAL_LOSS_MODEL.groups[`${Number(target===v.dealer)}:${bonus}`];
 if(!group?.supported)return null;
 return {key:`${Number(target===v.dealer)}:${bonus}`,low:group.ci95[0]+300*v.honba,high:group.ci95[1]+300*v.honba};
}
export function terminalCandidate(v,c,target,visible=visibleCounts(v)){
 const p=ronProbability(v,kindOf(c.id),target,visible);
 const ready=c.u.shanten===0&&c.u.tiles.length>0;
 const loss=p===0?{key:'safe',low:0,high:0}:terminalLossBounds(v,c.id,target);
 if(!loss)return null;
 return {id:c.id,p,ready,loss,payments:terminalSettlements(v,target,ready)};
}
// 同じ失点区分の推定誤差は共有する。異なる区分では両方の端点を検査。
export function terminalDominates(a,b){
 if(!a||!b)return false;
 const corners=a.loss.key===b.loss.key?[[a.loss.low,b.loss.low],[a.loss.high,b.loss.high]]:[[a.loss.low,b.loss.low],[a.loss.low,b.loss.high],[a.loss.high,b.loss.low],[a.loss.high,b.loss.high]];
 return a.payments.every((pay,i)=>corners.every(([la,lb])=>(1-a.p)*pay-a.p*la-((1-b.p)*b.payments[i]-b.p*lb)>1e-9));
}
export function chooseTerminalEV(v,choices,baseline){
 if(v.wallLeft!==0||v.round>=(v.lastRound??7)||v.seat===v.dealer||v.riichi[v.seat])return baseline;
 const targets=v.riichi.flatMap((r,p)=>r&&p!==v.seat?[p]:[]);
 if(targets.length!==1||v.melds.some((ms,p)=>p!==v.seat&&ms.length>0))return baseline;
 const target=targets[0],visible=visibleCounts(v);
 let best=baseline,evaluation=terminalCandidate(v,best,target,visible);
 for(const c of choices){const candidate=terminalCandidate(v,c,target,visible);if(terminalDominates(candidate,evaluation)){best=c;evaluation=candidate;}}
 return best;
}
