// A live inference runtime must implement decide({seat,events}, request).
// Full hidden round state is used only by the local masker, never passed to the inference runtime.
import {makeComparisonCase} from '../../../js/mahjong-east/vendor/scripts/lib/modeb-mjai.mjs';
import {c3DecisionToAction,guardedIndex} from '../../../js/mahjong-east/vendor/scripts/lib/modeb-c3-action.mjs';
import {baselineEastCpu} from './mahjong-east-session.js';
export function createC3EastCpu(infer,{onDecision=()=>{}}={}){
 if(typeof infer!=='function')throw Error('C3 runtime required');
 const fallback=baselineEastCpu();
 return async (req,round)=>{
  const c=makeComparisonCase(round,req,'live');
  if(c.unsupported){const action=fallback(req);onDecision({source:'rule-fallback',reason:c.unsupported,type:action.type});return action;}
  const o=req.options;
  if(req.type==='turn'&&req.view.riichi[req.seat]&&o.discard.length===1&&o.discard[0]===req.drawn&&!o.tsumo&&!o.ankan.length&&!o.kakan.length&&!o.riichi.length){onDecision({source:'forced',type:'discard'});return {type:'discard',id:req.drawn};}
  const input={seat:c.seat,events:c.mjai};
  const primary=await infer(input),index=guardedIndex(primary);
  const counts=Array(34).fill(0),reds=[false,false,false];
  for(const id of req.view.hand){counts[id>>2]++;if([16,52,88].includes(id))reds[Math.floor((id>>2)/9)]=true;}
  if(JSON.stringify(counts)!==JSON.stringify(primary.metadata?.ownCounts)||JSON.stringify(reds)!==JSON.stringify(primary.metadata?.ownReds))throw Error('C3 hand mismatch');
  if(index===44){const action=fallback(req);onDecision({source:'rule-fallback',reason:'nine-terminals-rule-difference',type:action.type});return action;}
  const kan=index===42&&req.type==='turn'?await infer({...input,at_kan_select:true}):null;
  const afterReach=index===37?await infer({...input,after_reach:true}):null;
  const action=c3DecisionToAction(c.request,primary,{kan,afterReach});
  onDecision({source:'c3',type:action.type});return action;
 };
}
