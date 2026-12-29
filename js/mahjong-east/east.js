// East and South adapter. Offline engine; not a wallet or live API.
import {newHanchan,playRound} from './vendor/src/modeb/game.js?v=web-195b1b8b7a986ed0';
import {scoreHanchan,leftoverKyotakuShares} from './vendor/src/engine/scoring.js?v=web-195b1b8b7a986ed0';
import {createCommonAgent} from './vendor/src/modeb/legacy/ai-common-v108.js?v=web-195b1b8b7a986ed0';
export const createBossAgent=()=>{const agent=createCommonAgent();return req=>agent({...req,view:{...req.view,lastRound:req.view.lastRound??3}});};
export function newEast(seed){
 if(!Number.isSafeInteger(seed)||seed<0)throw Error('invalid seed');
 return newHanchan(seed);
}
export function* playEast(g,hanchan=false){
 if(g.round!==0||g.result!==null)throw Error('fresh game required');
 while(g.round<(hanchan?8:4)){
  if(g.log.length>=64)throw Error('round limit: abort without settlement');
  g.log.push(yield* playRound(g));
 }
 const add=leftoverKyotakuShares(g.scores,g.kyotaku*1000);
 for(let s=0;s<4;s++)g.scores[s]+=add[s];
 g.kyotaku=0;
 g.result=scoreHanchan(g.scores);
 return g.result;
}
export async function runEast(seed,agents){
 if(!Array.isArray(agents)||agents.length!==4||agents.some(a=>typeof a!=='function'))throw Error('four agents required');
 const g=newEast(seed),it=playEast(g);
 let step=it.next(),actions=0;
 while(!step.done){
  if(++actions>20000)throw Error('action limit: abort without settlement');
  step=it.next(await agents[step.value.seat](structuredClone(step.value)));
 }
 return g;
}

// Keep the wall, opponents' concealed tiles and the private event log server-side.
export function lastRound(game){
 const r=game.log.at(-1);
 if(!r)return null;
 const base={number:game.log.length,round:r.round,honba:r.honba,delta:r.delta.slice()};
 // A ready hand is shown at a draw; the others stay face down.
 if(r.type==='draw')return {...base,tenpai:r.tenpai.map(Boolean),hands:r.hands.map(h=>h&&h.slice().sort((a,b)=>a-b)),handMelds:r.melds.map((ms,s)=>r.tenpai[s]?ms.map(m=>({tiles:m.tiles.slice()})):[])};
 return {...base,pao:!!r.pao,winner:r.winner,loser:r.loser,tsumo:r.tsumo,
  han:r.score.han,fu:r.score.fu,yakuman:r.score.yakuman,yaku:r.score.yaku.map(y=>y.name),worth:r.score.yaku.map(y=>y.han),total:r.score.total,dora:r.doraIndicators.slice(),ura:r.ura.slice(),
  tiles:r.hand.filter(id=>id!==r.winTile).sort((a,b)=>a-b),winTile:r.winTile,
  melds:r.melds.map(m=>({tiles:m.tiles.slice()}))};
}
