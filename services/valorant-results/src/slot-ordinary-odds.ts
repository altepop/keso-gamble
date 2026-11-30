// Public ordinary live-slot odds. No player, balance, bet or history-dependent adjustment.
// Preserve natural jackpot and Golden Temple frequencies; reduce other hits by 15%.
// The first three draws are the existing weighted 21-stop reel contract.
type Rand=(n:number)=>number;
export const SLOT_ORDINARY_HIT_REDUCTION_PERCENT=15;
const STOPS=21;
const symbol=(v:number)=>v<6?0:v<11?1:v<15?2:v<18?3:v<20?4:5;
function classify(reels:readonly number[]){
 const [a,b,c]=reels.map(symbol);
 const diamonds=Number(a===5)+Number(b===5)+Number(c===5);
 const cherries=Number(a===0)+Number(b===0)+Number(c===0);
 if(diamonds>=2)return 'feature';
 return a===b&&b===c||cherries===2?'ordinary':'loss';
}
const losses:number[]=[];
for(let a=0;a<STOPS;a++)for(let b=0;b<STOPS;b++)for(let c=0;c<STOPS;c++){
 if(classify([a,b,c])==='loss')losses.push((a*STOPS+b)*STOPS+c);
}
function draw(rand:Rand,n:number){
 const v=rand(n);
 if(!Number.isInteger(v)||v<0||v>=n)throw Error('抽選結果が不正です。');
 return v;
}
export function ordinaryLiveSlotRng(rand:Rand):Rand{
 let reels:number[]|undefined,index=0;
 return n=>{
  if(index===3)return rand(n);
  if(n!==STOPS)throw Error('slot reel contract changed');
  if(!reels){
   reels=[draw(rand,STOPS),draw(rand,STOPS),draw(rand,STOPS)];
   if(classify(reels)==='ordinary'&&draw(rand,100)<SLOT_ORDINARY_HIT_REDUCTION_PERCENT){
    const k=losses[draw(rand,losses.length)];
    reels=[Math.floor(k/(STOPS*STOPS)),Math.floor(k/STOPS)%STOPS,k%STOPS];
   }
  }
  return reels[index++];
 };
}
