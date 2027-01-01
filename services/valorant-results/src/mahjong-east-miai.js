import {makeComparisonCase,responseToAction} from '../../../js/mahjong-east/vendor/scripts/lib/modeb-mjai.mjs';
import {baselineEastCpu,legalActions} from './mahjong-east-session.js';

export const MIAI_VERSION='miai-4p-east-B-v1';

// Seats 1-3. A goes for first place (more riichi, pushes more); B is the original, the one that deals in least;
// the third is B that takes a call whenever Miai thinks it at least a hundredth as likely as its best move.
export const CAST=[null,{bot:'B'},{bot:'A'},{bot:'B',calls:100}];
const isCall=a=>['pon','chi','minkan'].includes(a.type);
/** A service that only knows the original answers with plain moves, best first; the newer one adds their likelihood. */
export function decodeCast(req,choices,style){
 if(!Array.isArray(choices))throw Error('invalid Miai response');
 const moves=choices.map(x=>x?.mjai??x),best=decodeMiai(req,moves);
 if(!style?.calls||req.type!=='call'||best.type!=='pass')return best;
 const top=Math.max(...choices.map(x=>Number(x?.p)||0));
 for(const x of choices){
  if(!(x?.p*style.calls>top))continue;
  let a;try{a=decodeMiai(req,[x.mjai]);}catch{continue;}
  if(isCall(a))return a;
 }
 return best;
}
// The hand that ends the match unless its dealer goes on. The table is told the last round only for a hanchan.
const lastRoundOf=view=>view.lastRound??3;
const placeOf=(scores,seat)=>1+scores.filter((x,s)=>x>scores[seat]||x===scores[seat]&&s<seat).length;
/** In the last hand nobody settles for third: a win that ends the match there is passed up, unless riichi was already
 * declared. A dealer's win goes on to another hand, so it is always taken. */
export function settlesLow(req){
 const v=req.view,seat=req.seat,win=req.type==='turn'?req.options.tsumo:req.type==='call'?req.options.ron:null;
 if(!win||v.round!==lastRoundOf(v)||v.dealer===seat||v.riichi[seat])return false;
 const after=v.scores.slice();
 for(let s=0;s<4;s++)if(s!==seat){const pay=req.type==='turn'?s===v.dealer?win.points.fromDealer:win.points.fromOthers:s===req.from?win.total:0;after[s]-=pay;after[seat]+=pay;}
 after[seat]+=v.kyotaku*1000;
 return placeOf(after,seat)>=3;
}
/** From cast version 2: whoever is behind in the last hand plays for first place (A) and leaves out the extra calls. */
export function styleFor(req,cast){
 const style=cast?CAST[req.seat]:null,v=req.view;
 return style&&cast>=2&&v.round===lastRoundOf(v)&&placeOf(v.scores,req.seat)>1?{bot:'A'}:style;
}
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
 const decide=async (req,round,cast=0)=>{
  const style=styleFor(req,cast),ask=c=>({seat:c.seat,events:c.mjai,...(style?{bot:style.bot,detail:true}:{}),...(cast>=2?{hanchan:lastRoundOf(req.view)===7}:{})});
  if(style&&cast>=2&&settlesLow(req)){
   req=structuredClone(req);
   if(req.type==='turn')req.options.tsumo=null;else delete req.options.ron;
  }
  // Nothing to decide (e.g. the forced discard after riichi): skip the round trip to the model.
  const legal=legalActions(req);
  if(legal.length===1)return legal[0];
  const c=makeComparisonCase(round,req,'miai');
  // Mode B has an explicit draw declaration and a pre-event robbery window.
  if(c.unsupported==='noten-declaration-not-supported'||c.unsupported==='pending-kakan-not-in-event-log')return local(req);
  if(!budget)return decodeCast(c.request,await infer(ask(c)),style);
  const left=deadline-clock();
  if(left<=0)return local(req);
  try{
   return decodeCast(c.request,await infer(ask(c),left),style);
  }catch(error){
   deadline=0;
   console.warn('mahjong_east_miai_fallback',String(error?.name??'Error'));
   return local(req);
  }
 };
 decide.begin=()=>{deadline=clock()+budget;};
 return decide;
}
