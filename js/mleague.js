// M.LEAGUE predictions ended on 2026-12-25: nothing can be bought any more. What was bought before still settles here.
// Pure logic with no DOM or clock reads, shared by the browser and the Worker. Results come only from
// the official site (services/valorant-results/src/mleague.ts); nothing here guesses a result.
import {MIN_BET,payoutFor} from './racing.js?v=web-8c6eac3f17582b65';

export const ML_TYPES={top:{label:'トップ'},last:{label:'ラス'}};
/** Every table starts at 19:00 JST. */
const ML_START='19:00';
const at=(date,time)=>Date.parse(`${date}T${time}:00+09:00`);
const validInt=(v,min=0)=>Number.isSafeInteger(v)&&v>=min;
export const mlStart=fixture=>at(fixture.date,ML_START);
export function createMleague(){return {mlBets:[]};}
function keepPending(bets){const pending=bets.filter(b=>b.status==='pending');return [...pending,...bets.filter(b=>b.status!=='pending').sort((a,b)=>b.time-a.time).slice(0,Math.max(0,60-pending.length))].sort((a,b)=>b.time-a.time);}
function validBet(b){return b&&typeof b.id==='string'&&b.id.length<=60&&typeof b.match==='string'&&b.match.length<=20&&typeof b.player==='string'&&b.player.length<=20&&Object.hasOwn(ML_TYPES,b.type)
 &&validInt(b.amount,MIN_BET)&&validInt(b.odds,10)&&['pending','won','lost','refunded'].includes(b.status)&&validInt(b.payout)&&validInt(b.time);}
export function hydrateMleague(raw){
 const ml=createMleague();
 // Every unsettled bet stays (its KP is already paid); settled ones fill the rest of the 60 shown, newest first.
 if(Array.isArray(raw?.mlBets))ml.mlBets=keepPending(raw.mlBets.filter(validBet)).map(b=>({id:b.id,match:b.match,player:b.player,type:b.type,amount:b.amount,odds:b.odds,status:b.status,payout:b.payout,time:b.time}));
 return ml;
}
/** Settles pending bets whose game has an official result: `results` maps a fixture id to {names}
 * in finishing order, and `closedAt` when a member said when the game started (/mclose). A named
 * player who did not play, and any bet bought at or after the stated start, is refunded. */
export function settleMlBets(state,results){
 const settled=[];
 for(const bet of state.mlBets){
  const result=bet.status==='pending'?results.get(bet.match):null;
  if(!result)continue;
  const place=result.names.indexOf(bet.player);
  if(place<0||(Number.isSafeInteger(result.closedAt)&&bet.time>=result.closedAt)){bet.status='refunded';bet.payout=bet.amount;}
  else{const won=bet.type==='top'?place===0:place===result.names.length-1;bet.status=won?'won':'lost';bet.payout=won?payoutFor(bet.amount,bet.odds):0;}
  if(!validInt(state.cash+bet.payout))throw Error('KPが上限を超えてるで');
  state.cash+=bet.payout;settled.push(bet);
 }
 return settled;
}
