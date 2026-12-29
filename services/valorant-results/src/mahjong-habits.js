// 打ち方の傾向: counts only, never a verdict on a move. Everything here was visible to the member at the time.
import {shanten} from '../../../js/mahjong-east/vendor/src/modeb/shanten.js';
import {doraFromIndicator,isHonor,isRed,kindOf,toCounts} from '../../../js/mahjong-east/vendor/src/modeb/tiles.js';
/** One finished hand of the member: every request answered (q) with the answer (a). */
export function countHand(decisions){
 const n={turns:0,advance:0,ready:0,readyTurn:0,canRiichi:0,riichi:0,threat:0,push:0,chances:0,calls:0,called:0,honor:0,honorCut:0,dora:0,doraCut:0};
 let declared=false,could=false,ready=false,held=false,cut=false,early=false,earlyCut=false,discards=0;
 for(const {q,a} of decisions){
  if(q.type==='call'){
   if(!q.options.ron&&(q.options.pon||q.options.chi)){n.chances++;if(['pon','chi','minkan'].includes(a.type))n.calls++;}
   if(['pon','chi','minkan'].includes(a.type))n.called=1;
   continue;
  }
  if(q.type!=='turn')continue;
  if(q.options.riichi.length)could=true;
  if(a.type!=='discard')continue;
  discards++;
  if(q.view.riichi[0])continue; // after riichi there is nothing left to choose
  if(a.riichi)declared=true;
  const {hand,melds,riichi,discards:rivers,postRiichiSafe,doraIndicators}=q.view,size=melds[0].length,counts=toCounts(hand.map(kindOf)),kind=kindOf(a.id);
  const without=k=>{counts[k]--;const s=shanten(counts,size);counts[k]++;return s;};
  const after=without(kind);
  if(after===0&&!ready){ready=true;n.ready=1;n.readyTurn=discards;}
  const threats=[1,2,3].filter(s=>riichi[s]);
  if(threats.length){
   // Choosing between a tile that is safe against every riichi and one that is not.
   const safe=k=>threats.every(s=>rivers[s].some(d=>kindOf(d.id)===k)||postRiichiSafe[s].includes(k));
   if(hand.some(id=>q.options.discard.includes(id)&&safe(kindOf(id)))){n.threat++;if(!safe(kind))n.push++;}
   continue;
  }
  n.turns++;
  if(after<=Math.min(...[...new Set(q.options.discard.map(kindOf))].map(without)))n.advance++;
  if(discards<=4&&[...Array(34).keys()].some(k=>isHonor(k)&&counts[k]===1)){early=true;if(discards<=2&&isHonor(kind)&&counts[kind]===1)earlyCut=true;}
  const dora=new Set(doraIndicators.map(id=>doraFromIndicator(kindOf(id)))),worth=id=>isRed(id)||dora.has(kindOf(id));
  if(hand.some(worth)){held=true;if(worth(a.id))cut=true;}
 }
 n.canRiichi=+could;n.riichi=+declared;n.honor=+early;n.honorCut=+earlyCut;n.dora=+held;n.doraCut=+cut;
 return n;
}
