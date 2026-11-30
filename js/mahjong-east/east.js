// East-only adapter. Offline engine; not a wallet or live API.
import {newHanchan,playRound} from './vendor/src/modeb/game.js?v=web-227c57a2b6d9be82';
import {scoreHanchan,leftoverKyotakuShares} from './vendor/src/engine/scoring.js?v=web-227c57a2b6d9be82';
import {createCommonAgent} from './vendor/src/modeb/legacy/ai-common-v108.js?v=web-227c57a2b6d9be82';
export const createBossAgent=()=>{const agent=createCommonAgent();return req=>agent({...req,view:{...req.view,lastRound:3}});};
export function newEast(seed){
 if(!Number.isSafeInteger(seed)||seed<0)throw Error('invalid seed');
 return newHanchan(seed);
}
export function* playEast(g){
 if(g.round!==0||g.result!==null)throw Error('fresh game required');
 while(g.round<4){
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
