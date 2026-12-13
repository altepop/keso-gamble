// AES-256-CTR stream keyed by a unique server-only seed. No external dependencies.
import {newEast} from '../../../js/mahjong-east/east.js';
const ROUNDS=64,WORDS=256;
export const newEastSecret=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
export async function secureEastGame(secret){
 if(typeof secret!=='string'||!/^[a-f0-9]{64}$/.test(secret))throw Error('invalid secure seed');
 const raw=Uint8Array.from(secret.match(/../g),b=>parseInt(b,16));
 const key=await crypto.subtle.importKey('raw',raw,{name:'AES-CTR'},false,['encrypt']);
 const stream=new DataView(await crypto.subtle.encrypt({name:'AES-CTR',counter:new Uint8Array(16),length:64},key,new Uint8Array(ROUNDS*WORDS*4)));
 const g=newEast(0);g.seed=secret;
 g.wallForRound=index=>{
  if(!Number.isInteger(index)||index<0||index>=ROUNDS)throw Error('secure round limit');
  const tiles=Array.from({length:136},(_,i)=>i);let word=0;
  for(let i=135;i>0;i--){
   const n=i+1,limit=Math.floor(0x100000000/n)*n;let x;
   do{if(word>=WORDS)throw Error('secure random exhausted');x=stream.getUint32((index*WORDS+word++)*4,false);}while(x>=limit);
   const j=x%n;[tiles[i],tiles[j]]=[tiles[j],tiles[i]];
  }
  const dead=tiles.slice(122);
  return {live:tiles.slice(0,122),rinshan:dead.slice(0,4),doraIndicators:dead.slice(4,9),uraIndicators:dead.slice(9,14)};
 };
 return g;
}
