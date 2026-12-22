import {makeComparisonCase,responseToAction} from '../../../js/mahjong-east/vendor/scripts/lib/modeb-mjai.mjs';
import {baselineEastCpu,legalActions} from './mahjong-east-session.js';

export const MIAI_VERSION='miai-4p-east-B-v1';

export function decodeMiai(req,choices){
 if(!Array.isArray(choices))throw Error('invalid Miai response');
 for(const move of choices){
  if(!move||move.type==='reach'||move.type==='kyushukyuhai')continue;
  const reach=move.type==='reach_dahai';
  try{
   return responseToAction(req,reach?{...move,type:'dahai'}:move,{afterReach:reach});
  }catch{
   // Mikiri can rank moves excluded by the table's local rules.
  }
 }
 throw Error('no legal Miai action');
}

export function createMiaiEastCpu(infer){
 const local=baselineEastCpu();
 return async (req,round)=>{
  // Nothing to decide (e.g. the forced discard after riichi): skip the round trip to the model.
  const legal=legalActions(req);
  if(legal.length===1)return legal[0];
  const c=makeComparisonCase(round,req,'miai');
  // Mode B has an explicit draw declaration and a pre-event robbery window.
  if(c.unsupported==='noten-declaration-not-supported'||c.unsupported==='pending-kakan-not-in-event-log')return local(req);
  const choices=await infer({seat:c.seat,events:c.mjai});
  return decodeMiai(c.request,choices);
 };
}
