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

// One player move waits at most this long for Miai in total, well inside the browser's 15-second limit.
export const MIAI_MOVE_BUDGET_MS=8000;

// Without a budget (offline checks) a Miai failure is an error. With one, the built-in CPU plays the rest of that move,
// so a slow or stopped inference server can never freeze a match. The next move asks Miai again.
export function createMiaiEastCpu(infer,{budget=0,clock=Date.now}={}){
 const local=baselineEastCpu();
 let deadline=clock()+budget;
 const decide=async (req,round)=>{
  // Nothing to decide (e.g. the forced discard after riichi): skip the round trip to the model.
  const legal=legalActions(req);
  if(legal.length===1)return legal[0];
  const c=makeComparisonCase(round,req,'miai');
  // Mode B has an explicit draw declaration and a pre-event robbery window.
  if(c.unsupported==='noten-declaration-not-supported'||c.unsupported==='pending-kakan-not-in-event-log')return local(req);
  if(!budget)return decodeMiai(c.request,await infer({seat:c.seat,events:c.mjai}));
  const left=deadline-clock();
  if(left<=0)return local(req);
  try{
   return decodeMiai(c.request,await infer({seat:c.seat,events:c.mjai},left));
  }catch(error){
   deadline=0;
   console.warn('mahjong_east_miai_fallback',String(error?.name??'Error'));
   return local(req);
  }
 };
 decide.begin=()=>{deadline=clock()+budget;};
 return decide;
}
