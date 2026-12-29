// What the player needs in the last hand. Payments follow score.js (rounded-up mangan included); seat 0 wins ties by seat order.
const up=x=>Math.ceil(x/100)*100;
const HANDS=[...[240,320,400,480,640,800,960,1280,1600].map(base=>({base})),{base:2000,name:'満貫'},{base:3000,name:'跳満'},{base:4000,name:'倍満'},{base:6000,name:'三倍満'},{base:8000,name:'役満'}];
export const rankIn=scores=>1+scores.filter((x,i)=>i&&x>scores[0]).length;
export function afterWin(v,base,from=null){
 const s=v.scores.map(Number),h=+v.honba,mine=v.dealer===0;
 if(from===null)for(let i=1;i<4;i++){const pay=up(base*(mine||i===v.dealer?2:1))+h*100;s[i]-=pay;s[0]+=pay;}
 else{const pay=up(base*(mine?6:4))+h*300;s[from]-=pay;s[0]+=pay;}
 s[0]+=+v.kyotaku*1000;
 return s;
}
const label=(v,hand,from)=>hand.name??(from!==null?up(hand.base*(v.dealer===0?6:4)).toLocaleString():v.dealer===0?up(hand.base*2).toLocaleString()+'オール':up(hand.base).toLocaleString()+'・'+up(hand.base*2).toLocaleString());
const least=(v,target,from)=>{const hand=HANDS.find(x=>rankIn(afterWin(v,x.base,from))<=target);return hand?{base:hand.base,text:label(v,hand,from)}:null;};
export function goalOf(v){
 const s=v.scores.map(Number),rank=rankIn(s);
 if(rank===1)return {rank,target:1,gap:s[0]-Math.max(...s.slice(1))};
 for(let target=1;target<rank;target++){
  // The player who holds that place now: winning from them closes the gap from both sides.
  const order=[0,1,2,3].sort((a,b)=>s[b]-s[a]||a-b),holder=order[target-1],others=[1,2,3].filter(i=>i!==holder);
  const tsumo=least(v,target,null),direct=least(v,target,holder),rest=others.map(i=>least(v,target,i));
  const other=rest.every(Boolean)?rest.reduce((a,b)=>a.base>=b.base?a:b):null;
  if(tsumo||direct||other)return {rank,target,gap:s[holder]-s[0],holder,tsumo:tsumo?.text??null,direct:direct?.text??null,other:other?.text??null};
 }
 return {rank,target:null,gap:Math.max(...s)-s[0]};
}
export function goalText(v){
 const g=goalOf(v);
 if(g.rank===1)return `1位　2位と${g.gap.toLocaleString()}点差`;
 if(g.target===null)return `役満でも順位は上がらない`;
 return `${g.target}位まで${g.gap.toLocaleString()}点　${[['ツモ',g.tsumo],['直撃',g.direct],['他から',g.other]].filter(x=>x[1]).map(x=>x.join(' ')).join('／')}`;
}
