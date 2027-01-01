import {furitenKind} from './vendor/src/modeb/game.js?v=web-a4362cba8ccd5d6b';
// AES-256-CTR stream keyed by a unique server-only seed. No external dependencies.
import {newEast,lastRound} from './east.js?v=web-a4362cba8ccd5d6b';
import {kishinDeal} from './kishin-deal.js?v=web-a4362cba8ccd5d6b';
const ROUNDS=64,WORDS=256;
export const newEastSecret=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
export async function secureEastGame(secret,boost=false){
 if(typeof secret!=='string'||!/^[a-f0-9]{64}$/.test(secret))throw Error('invalid secure seed');
 const raw=Uint8Array.from(secret.match(/../g),b=>parseInt(b,16));
 const key=await crypto.subtle.importKey('raw',raw,{name:'AES-CTR'},false,['encrypt']);
 const stream=new DataView(await crypto.subtle.encrypt({name:'AES-CTR',counter:new Uint8Array(16),length:64},key,new Uint8Array(ROUNDS*WORDS*4)));
 const g=newEast(0);g.seed=secret;
 const walls=[];g.wallOrder=i=>walls[i]?.slice();
 g.wallForRound=index=>{
  if(!Number.isInteger(index)||index<0||index>=ROUNDS)throw Error('secure round limit');
  const tiles=Array.from({length:136},(_,i)=>i);let word=0;
  for(let i=135;i>0;i--){
   const n=i+1,limit=Math.floor(0x100000000/n)*n;let x;
   do{if(word>=WORDS)throw Error('secure random exhausted');x=stream.getUint32((index*WORDS+word++)*4,false);}while(x>=limit);
   const j=x%n;[tiles[i],tiles[j]]=[tiles[j],tiles[i]];
  }
  if(boost)kishinDeal(tiles,g.round%4,stream.getUint32((index*WORDS+WORDS-1)*4,false)%3);
  walls[index]=tiles.slice();
  const dead=tiles.slice(122);
  return {live:tiles.slice(0,122),rinshan:dead.slice(0,4),doraIndicators:dead.slice(4,9),uraIndicators:dead.slice(9,14)};
 };
 return g;
}

// Each physical tile ID occupies one byte. Never send the secret or an unfinished wall.
export async function wallCode(ids){
 if(!Array.isArray(ids)||ids.length!==136||new Set(ids).size!==136||
    !ids.every(id=>Number.isInteger(id)&&id>=0&&id<136))throw Error('invalid wall');
 const bytes=await crypto.subtle.digest('SHA-256',Uint8Array.from(ids));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function receipt(g,done){
 if(!g.wallOrder)return null;
 const n=g.log.length;
 return {number:n+1,code:done?null:await wallCode(g.wallOrder(n)),previous:n?g.wallOrder(n-1):null};
}

// Only public fields and seat zero's own hand are allowed in playback.
function openView(r,shown){
 const {round,honba,kyotaku,dealer,scores,riichi,wallLeft,doraIndicators,melds,discards}=shown;
 return {round,honba,kyotaku,dealer,scores,riichi,wallLeft,doraIndicators,melds,discards,
  seat:0,furiten:furitenKind(r,0),hand:r.hands[0].slice().sort((x,y)=>x-y)};
}
const withDiscard=(view,q,a)=>{
 const discards=view.discards.map(r=>r.slice());
 discards[q.seat].push({id:a.id,tsumogiri:a.id===q.drawn,riichi:!!a.riichi,called:false});
 return {...view,discards,...(q.seat?{}:{hand:view.hand.filter(id=>id!==a.id)})};
};
// Capture before advancing the iterator, which may already be in the next hand on return.
export function capture(frames,g,q,a){
 if(!q.seat||a.type!=='discard')return;
 const view=openView(g.current,q.view),number=g.log.length+1;
 if(frames.at(-1)?.number!==number)frames.push({number,from:q.seat,type:'watch',options:{},view});
 frames.push({number,from:q.seat,type:'watch',options:{},tile:a.id,view:withDiscard(view,q,a)});
}
// A call and the end of a hand are moments of their own. Take the mark before advancing the iterator, tell the story after it.
export const mark=(g,q)=>({r:g.current,events:g.current.events.length,rounds:g.log.length,view:openView(g.current,q.view)});
export function follow(frames,g,q,a,was,next){
 const number=was.rounds+1;
 if(g.log.length>was.rounds){
  const end=lastRound({log:g.log.slice(0,number)}),won=!end.tenpai;
  const view=frames.at(-1)?.number===number?frames.at(-1).view:a.type==='discard'?withDiscard(was.view,q,a):was.view;
  frames.push({number,from:won?end.winner:q.seat,type:'watch',options:{},act:won?(end.tsumo?'ツモ':'ロン'):'流局',
   ...(won&&!end.tsumo?{source:end.loser,target:end.winTile}:{}),end,view});
  return;
 }
 if(g.current!==was.r)return;
 for(const e of was.r.events.slice(was.events)){
  if(!e.s||(e.t!=='call'&&e.t!=='kan'))continue;
  frames.push({number,from:e.s,type:'watch',options:{},act:{pon:'ポン',chi:'チー'}[e.type]??'カン',
   ...(e.from!==e.s&&e.type!=='kakan'?{source:e.from,target:e.tiles.at(-1)}:{}),view:openView(was.r,next.view)});
 }
}
