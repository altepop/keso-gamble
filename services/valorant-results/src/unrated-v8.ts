import type {Match} from './results.ts';
import {applyLuck,draw,luckFor,luckLabel} from './luck.ts';

export const V8='unrated-rewards-v8';
export const bands=[[4500,1000],[3000,2000],[1500,3000],[700,5000],[200,10000],[90,30000],[10,100000]] as const;
export function prize(roll:number){
 if(Number.isInteger(roll)&&roll>=0)for(const [weight,value] of bands){
  if(roll<weight)return value;
  roll-=weight;
 }
 throw Error('Invalid lottery roll');
}

function comeback(raw:Match,team:string,enemy:string,wins:number,losses:number){
 const rounds=raw.rounds;
 if(!rounds||rounds.length!==wins+losses||losses<8)return false;
 const ordered=[...rounds].sort((a,b)=>a.id-b.id);
 const first=ordered[0].id;
 if(first!==0&&first!==1)return false;
 let lead=0,min=0;
 for(const [i,r] of ordered.entries()){
  if(r.id!==first+i||(r.winning_team!==team&&r.winning_team!==enemy))return false;
  lead+=r.winning_team===team?1:-1;
  min=Math.min(min,lead);
 }
 return lead===wins-losses&&min<=-8;
}
const valid=(n:unknown):n is number=>Number.isSafeInteger(n)&&Number(n)>=0;
export function unratedV8(raw:Match,puuid:string,outcome:string|null){
 const p=raw.players.find(x=>x.puuid===puuid);
 if(!p||!(outcome==='win'||outcome==='loss'))return {net:0,note:'',picked:0};
 const id=raw.metadata.match_id+':'+puuid;
 const own=raw.teams.find(t=>t.team_id===p.team_id),other=raw.teams.find(t=>t.team_id!==p.team_id);
 const w=own?.rounds?.won,l=other?.rounds?.won;
 const team=raw.players.filter(x=>x.team_id===p.team_id);
 const {kills:k,deaths:d,score}=p.stats??{};
 const parts:string[]=[];
 let bonus=0,base=0,picked=0;
 function add(label:string,n:number){parts.push(label+(n>0?'+':'')+n);bonus+=n;}
 if(outcome==='win'){
  picked=prize(draw('unrated-lottery:'+id));
  const mvp=raw.players.length===10&&valid(score)&&raw.players.every(x=>valid(x.stats?.score)&&x.stats.score<=score);
  base=picked*(mvp?2:1);
  parts.push('当選+'+picked+(mvp?' MVP×2':''));
  if(w===13&&l===0)add('完封',5000);
  if(other&&valid(w)&&valid(l)&&w>l&&comeback(raw,p.team_id,other.team_id,w,l))add('逆転',3000);
 }else{
  // Shared scores receive the better rank. Never infer last place from missing stats.
  const ranked=team.length===5&&valid(score)&&team.every(x=>valid(x.stats?.score));
  const rank=ranked?1+team.filter(x=>x.stats!.score!>score!).length:1;
  base=-[500,1000,2000,3500,6000][rank-1];
  parts.push((ranked?'味方'+rank+'位':'順位不明')+base);
  if(valid(k)&&valid(d)&&2*k<d)add('KD0.5未満',-2000);
  if(valid(k)&&k<5)add('5キル未満',-3000);
  if(k===0)add('0キル',-5000);
  if(w===0&&l===13)add('完封負け',-5000);
 }
 if(valid(k)&&k>=30)add('30キル以上',2000);
 const luck=outcome==='loss'?luckFor('valo:'+id):null;
 return {net:applyLuck(base,luck)+bonus,picked,note:'（アンレ '+parts.join('・')+'）'+luckLabel(luck,base)};
}
