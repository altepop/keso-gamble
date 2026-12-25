import {deal} from './vendor/src/modeb/wall.js?v=web-50aeced0d7905e4e';
import {shanten} from './vendor/src/modeb/shanten.js?v=web-50aeced0d7905e4e';
import {kindOf,toCounts} from './vendor/src/modeb/tiles.js?v=web-50aeced0d7905e4e';

const positions=Array.from({length:4},(_,dealer)=>deal({live:Array.from({length:52},(_,i)=>i)},dealer).hands);
// Prefer exchanges of isolated tiles. The shuffle supplies a neutral seat order.
function loose(hand){
 return hand.filter((k,i)=>!hand.some((other,j)=>j!==i&&(k===other||
  (k<27&&Math.floor(k/9)===Math.floor(other/9)&&Math.abs(k-other)<=2))));
}
function after(hand,k,newKind){
 const c=toCounts(hand);c[k]--;c[newKind]++;
 return shanten(c);
}
// Only permute the 39 CPU starting tiles. Neither the player's 13 tiles nor
// the first draw, future draws, indicators or dead wall can be exchanged.
export function kishinDeal(tiles,dealer,rotation){
 const seats=Array.from({length:3},(_,i)=>{
  const pos=positions[dealer][1+(i+rotation)%3],hand=pos.map(p=>kindOf(tiles[p]));
  return {pos,hand,score:shanten(toCounts(hand)),improved:false};
 });
 let gains=0;
 for(let i=0;i<3&&gains<2;i++){
  const a=seats[i],b=seats[(i+1)%3];
  if(a.improved&&b.improved)continue;
  const left=loose(a.hand),right=loose(b.hand);
  search:for(const x of left)for(const y of right){
   if(x===y)continue;
   const sa=after(a.hand,x,y);
   if(sa>a.score||sa===0||(a.improved&&sa<a.score))continue;
   const sb=after(b.hand,y,x);
   if(sb>b.score||sb===0||(b.improved&&sb<b.score))continue;
   const gain=a.score-sa+b.score-sb;
   if(!gain||gains+gain>2)continue;
   const u=a.hand.indexOf(x),v=b.hand.indexOf(y),p=a.pos[u],q=b.pos[v];
   [tiles[p],tiles[q]]=[tiles[q],tiles[p]];
   a.hand[u]=y;b.hand[v]=x;
   a.improved||=sa<a.score;b.improved||=sb<b.score;
   a.score=sa;b.score=sb;gains+=gain;
   break search;
  }
 }
}
