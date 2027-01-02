import {countHand} from './mahjong-habits.js';
import {capture,mark,follow,receipt} from '../../../js/mahjong-east/table-events.js';
// Server-side domain only. Transport must bind ownership, serialize commands, and persist journal/escrow.
// Do not expose the seed, game, iterator, or raw journal to a player.
import {newEast,playEast,createBossAgent,lastRound} from '../../../js/mahjong-east/east.js';
import {secureEastGame} from './mahjong-east-random.js';
import {isHanchan,entryKP,payoutFor,TERMS_VERSION} from '../../../js/mahjong-east/terms.js';
export function legalActions(q){
 const o=q.options,a=[];
 if(q.type==='turn'){
  for(const id of o.discard)a.push({type:'discard',id});
  for(const id of o.riichi)a.push({type:'discard',id,riichi:true});
  if(o.tsumo)a.push({type:'tsumo'});
  for(const type of ['ankan','kakan'])for(const kind of o[type])a.push({type,kind});
 }else if(q.type==='call'){
  a.push({type:'pass'});
  for(const type of ['ron','pon','minkan'])if(o[type])a.push({type});
  for(const use of o.chi||[])a.push({type:'chi',use:[...use]});
 }else if(q.type==='draw')a.push({type:'tenpai'},{type:'noten'});
 if(!a.length)throw Error('missing legal action');
 return a;
}
export async function createEastSession({seed,entry,chooseCpu,checkpoint=null,onFrame=()=>{}}){
 entry=entryKP(entry);
 if(typeof chooseCpu!=='function')throw Error('configured CPU required');
 // New matches deal to all four alike (0). Those begun with the CPU adjustment (1) are replayed with it to their end.
 const dealVersion=checkpoint?(checkpoint.dealVersion??0):0;
 if(![0,1].includes(dealVersion))throw Error('invalid deal version');
 // A match already under way keeps the rules it started with, or its journal could no longer be replayed.
 const ruleVersion=checkpoint?(checkpoint.ruleVersion??0):1;
 if(![0,1].includes(ruleVersion))throw Error('invalid rule version');
 // The three opponents play in their own ways from version 1, and for first place in the last hand from version 2.
 const castVersion=checkpoint?(checkpoint.castVersion??0):2;
 if(![0,1,2].includes(castVersion))throw Error('invalid cast version');
 const game=typeof seed==='string'?await secureEastGame(seed,dealVersion===1):newEast(seed);
 if(!ruleVersion)game.legacyRules=true;
 const iterator=playEast(game,isHanchan(entry));
 let step=iterator.next(),seq=0,last=null,busy=false,failed=false,count=0;
 const journal=[];
 let frames=[],proof=null;
 // The member's own decisions of the hand in progress; counted only when a hand ends in the move just played.
 let decisions=[],closed=[];
 const settleHand=rounds=>{if(game.log.length>rounds){closed.push(decisions);decisions=[];}};
 const same=(a,b)=>a.type===b?.type&&a.id===b.id&&Boolean(a.riichi)===Boolean(b.riichi)&&a.kind===b.kind&&JSON.stringify(a.use)===JSON.stringify(b.use);
 const record=(seat,action)=>{if(++count>20000)throw Error('action limit');if(!seat){frames=[];closed=[];decisions.push({q:step.value,a:action});}
  else capture(frames,game,step.value,action);
  const q=step.value,was=mark(game,q),rounds=game.log.length;
  journal.push({seat,action:structuredClone(action)});step=iterator.next(action);
  follow(frames,game,q,action,was,step.value);settleHand(rounds);};
 const advance=async()=>{
  while(!step.done&&step.value.seat!==0){
   const req=step.value;
   const input=structuredClone(req);
   if(isHanchan(entry))input.view.lastRound=7;
   const decision=await chooseCpu(input,game.current,castVersion);
   // AI output must match a legal engine action (property order irrelevant).
   const legal=legalActions(req).find(a=>same(a,decision));
   if(!legal)throw Error('illegal CPU decision');
   record(req.seat,legal);onFrame();
  }
 };
 const habits=()=>closed.length?{habits:closed.map(countHand)}:{};
 const snapshot=()=>{
  if(failed)return {status:'failed',seq,entry,version:TERMS_VERSION};
  if(step.done)return {status:'finished',...habits(),lastRound:lastRound(game),frames,proof,seq,entry,version:TERMS_VERSION,scores:game.scores.slice(),settlement:payoutFor(entry,game.scores)};
  return {status:'playing',...habits(),lastRound:lastRound(game),frames,proof,seq,entry,version:TERMS_VERSION,request:structuredClone(step.value),choices:legalActions(step.value)};
 };
 const move=async({sequence,choice}={})=>{
  if(busy)throw Error('move in progress');
  if(failed)throw Error('session failed');
  if(last&&sequence===last.sequence&&choice===last.choice)return structuredClone(last.response);
  if(step.done||sequence!==seq||!Number.isSafeInteger(choice))throw Error('stale or invalid move');
  const legal=legalActions(step.value)[choice];
  if(!legal)throw Error('invalid choice');
  busy=true;
  try{
   record(0,legal);await advance();proof=await receipt(game,step.done);seq++;
   const response=snapshot();last={sequence,choice,response:structuredClone(response)};return response;
  }catch(e){failed=true;throw e;}finally{busy=false;}
 };
 if(checkpoint!==null){
  if(checkpoint.version!==TERMS_VERSION||checkpoint.entry!==entry||checkpoint.seed!==seed||!Array.isArray(checkpoint.journal)||checkpoint.journal.length>20000||!Number.isSafeInteger(checkpoint.seq)||checkpoint.seq<0)throw Error('invalid checkpoint');
  for(const row of checkpoint.journal){
   if(step.done||row?.seat!==step.value.seat)throw Error('checkpoint seat mismatch');
   const legal=legalActions(step.value).find(x=>same(x,row.action));
   if(!legal)throw Error('invalid checkpoint action');
   record(row.seat,legal);
   if(row.seat===0)seq++;
  }
  if(seq!==checkpoint.seq||(!step.done&&step.value.seat!==0))throw Error('incomplete checkpoint');
  proof=await receipt(game,step.done);
  if(seq>0){
   const previous=checkpoint.last;
   const playerActions=journal.filter(x=>x.seat===0);
   if(previous?.sequence!==seq-1||!Number.isSafeInteger(previous.choice)||previous.choice<0||!same(playerActions.at(-1).action,previous.action))throw Error('invalid checkpoint retry');
   last={sequence:previous.sequence,choice:previous.choice,response:snapshot()};
  }
 }else{await advance();proof=await receipt(game,step.done);}
 const exportCheckpoint=()=>{if(busy||failed)throw Error('checkpoint unavailable');return {version:TERMS_VERSION,dealVersion,ruleVersion,castVersion,seed,entry,seq,journal:structuredClone(journal),last:last?{sequence:last.sequence,choice:last.choice,action:structuredClone(journal.filter(x=>x.seat===0).at(-1).action)}:null};};
 // What has already happened on the table while the others are still deciding, up to the end of the hand.
 const progress=()=>{const i=frames.findIndex(f=>f.end);return i<0?frames:frames.slice(0,i+1);};
 return {snapshot,move,exportCheckpoint,progress};
}
export const baselineEastCpu=()=>{const agent=createBossAgent();return req=>agent(req);};
