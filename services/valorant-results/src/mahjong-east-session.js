// Server-side domain only. Transport must bind ownership, serialize commands, and persist journal/escrow.
// Do not expose the seed, game, iterator, or raw journal to a player.
import {newEast,playEast,createBossAgent} from '../../../js/mahjong-east/east.js';
import {entryKP,payoutFor,TERMS_VERSION} from '../../../js/mahjong-east/terms.js';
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
export async function createEastSession({seed,entry,chooseCpu}){
 entry=entryKP(entry);
 if(typeof chooseCpu!=='function')throw Error('configured CPU required');
 const game=newEast(seed),iterator=playEast(game);
 let step=iterator.next(),seq=0,last=null,busy=false,failed=false,count=0;
 const journal=[];
 const advance=async()=>{
  while(!step.done&&step.value.seat!==0){
   if(++count>20000)throw Error('action limit');
   const req=step.value;
   const decision=await chooseCpu(structuredClone(req),game.current);
   // AI output must match a legal engine action (property order irrelevant).
   const same=(a,b)=>a.type===b?.type&&a.id===b.id&&Boolean(a.riichi)===Boolean(b.riichi)&&a.kind===b.kind&&JSON.stringify(a.use)===JSON.stringify(b.use);
   const legal=legalActions(req).find(a=>same(a,decision));
   if(!legal)throw Error('illegal CPU decision');
   journal.push({seat:req.seat,action:structuredClone(legal)});
   step=iterator.next(legal);
  }
 };
 const snapshot=()=>{
  if(failed)return {status:'failed',seq,entry,version:TERMS_VERSION};
  if(step.done)return {status:'finished',seq,entry,version:TERMS_VERSION,scores:game.scores.slice(),settlement:payoutFor(entry,game.scores)};
  return {status:'playing',seq,entry,version:TERMS_VERSION,request:structuredClone(step.value),choices:legalActions(step.value)};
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
   if(++count>20000)throw Error('action limit');
   journal.push({seat:0,action:structuredClone(legal)});
   step=iterator.next(legal);await advance();seq++;
   const response=snapshot();last={sequence,choice,response:structuredClone(response)};return response;
  }catch(e){failed=true;throw e;}finally{busy=false;}
 };
 await advance();
 return {snapshot,move};
}
export const baselineEastCpu=()=>{const agent=createBossAgent();return req=>agent(req);};
