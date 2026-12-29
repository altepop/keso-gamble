// 決闘のボーナス: one place for the numbers, used by the screen and the Worker (which decides and pays).
export const DUEL_BONUS_MAX=20000,DUEL_PICKUP_MULTIPLE=2,DUEL_CONSOLATION_DIVISOR=5,DUEL_PAIR_DAILY=3;
export const DUEL_PICKUP_GAMES=['othello','gomoku','connect4','hitblow','bluffdice','poker'];
export const DUEL_GAME_NAMES={trio:'三目並べ',othello:'オセロ',gomoku:'五目並べ',connect4:'四目並べ',hitblow:'ヒット＆ブロー',bluffdice:'ブラフダイス',poker:'５カードポーカー'};
/** This week's pickup game. Weeks start on Monday 0:00 JST. */
export function duelPickupGame(now=Date.now()){
 const day=Math.floor((now+32400000)/86400000);
 return DUEL_PICKUP_GAMES[Math.floor((day-(day+3)%7)/7)%DUEL_PICKUP_GAMES.length];
}
export function duelBonusFor(stake,outcome,pickup=false){
 const base=Math.min(stake,DUEL_BONUS_MAX);
 return outcome==='win'?base*(pickup?DUEL_PICKUP_MULTIPLE:1):Math.floor(base/DUEL_CONSOLATION_DIVISOR);
}
/** ' 🎁 ボーナス +…' for one player. It comes with the response to the last move; afterwards it is in 入出金履歴. */
export function duelBonusText(match,user){
 const b=(match.bonus??[]).find(x=>x.user===user),kp=n=>Number(n).toLocaleString('ja-JP')+' KP';
 return b?'　🎁 ボーナス +'+kp(b.amount)+(b.relic?'　🔮 遺物 +'+kp(b.relic):''):'';
}
// CPU戦のKP: the first win of the day in each game, more for a stronger CPU, with no entry fee and nothing for a loss.
// A later win over a stronger CPU pays the difference, so starting on the easy one costs nothing.
export const DUEL_CPU_KP={easy:1000,normal:3000,strong:5000},DUEL_CPU_TRIO_KP={easy:300,normal:1000,strong:1500},DUEL_CPU_TODAY_MULTIPLE=2,DUEL_CPU_SWEEP=18500,DUEL_CPU_EXTRA=500,DUEL_CPU_EXTRA_DAILY=10;
export const DUEL_CPU_LEVELS={easy:'かんたん',normal:'ふつう',strong:'つよい'};
const cpuDay=now=>Math.floor((now+32400000)/86400000),cpuGames=Object.keys(DUEL_GAME_NAMES);
/** Today's double game: the same one as the server's daily challenge (changes at 0:00 JST; 三目並べ is never picked). */
export const duelCpuTodayGame=(now=Date.now())=>DUEL_PICKUP_GAMES[cpuDay(now)%DUEL_PICKUP_GAMES.length];
/** 三目並べ is over in five moves and a draw is always there for the taking: smaller prizes, and no KP for later wins. */
export const duelCpuKp=(game,level,now=Date.now())=>(game==='trio'?DUEL_CPU_TRIO_KP:DUEL_CPU_KP)[level]*(game===duelCpuTodayGame(now)?DUEL_CPU_TODAY_MULTIPLE:1);
/** The strong 三目並べ CPU never loses, so a draw with it counts as a win. */
export const duelCpuDrawWins=(game,level)=>game==='trio'&&level==='strong';
/** What is left today. status: {day,best:{game:KP},extra} from the server; an older day counts as nothing taken yet. */
export function duelCpuLeft(status,now=Date.now()){
 const s=status?.day===cpuDay(now)?status:null,best=game=>Math.max(0,Number(s?.best?.[game])||0),cleared=cpuGames.filter(best).length;
 const games=Object.fromEntries(cpuGames.map(game=>[game,Math.max(0,duelCpuKp(game,'strong',now)-best(game))])),extra=Math.max(0,DUEL_CPU_EXTRA_DAILY-(Number(s?.extra)||0));
 const sweep=cleared===cpuGames.length?0:DUEL_CPU_SWEEP;
 return {games,cleared,count:cpuGames.length,extra,sweep,best:Object.fromEntries(cpuGames.map(g=>[g,best(g)])),total:Object.values(games).reduce((a,b)=>a+b,0)+sweep+extra*DUEL_CPU_EXTRA};
}
/** KP a win in this game at this level would add now. */
export function duelCpuNext(status,game,level,now=Date.now()){
 const left=duelCpuLeft(status,now),gain=duelCpuKp(game,level,now)-left.best[game];
 return gain>0?gain:left.extra&&game!=='trio'?DUEL_CPU_EXTRA:0;
}

/** Daily difficulty proxies only. Decode each day's double-game prices before scoring. */
export function duelBrainScore(day,best){
 const now=day*86400000;
 const tiers=Object.fromEntries(cpuGames.map(g=>[g,Object.keys(DUEL_CPU_LEVELS).find(l=>duelCpuKp(g,l,now)===best[g])]));
 if(cpuGames.some(g=>!tiers[g]))return null;
 const count=t=>cpuGames.filter(g=>tiers[g]===t).length;
 const points=(...games)=>Math.round(games.reduce((sum,g)=>sum+({easy:30,normal:65,strong:100})[tiers[g]],0)/games.length);
 return {iq:107-7*count('easy')+5*count('strong'),age:39+3*count('easy')-3*count('strong'),
 scores:[points('hitblow'),points('othello','connect4'),points('trio','gomoku'),points('bluffdice','poker')]};
}

export function duelBrainStats(day,user,rows,attempts){
 const daily=new Map(),week=new Map();
 for(const r of rows){
  const bucket=r.day===day?daily:week,key=r.day===day?r.user:r.day;
  if(!bucket.has(key))bucket.set(key,{});
  bucket.get(key)[r.game]=r.best;
 }
 if(daily.has(user))week.set(day,daily.get(user));
 const ranked=Array.from(daily,([id,best])=>({id,iq:duelBrainScore(day,best)?.iq})).filter(r=>r.iq!=null).sort((a,b)=>b.iq-a.iq);
 let rank=0;
 const ranking=ranked.map((r,i)=>{if(!i||ranked[i-1].iq!==r.iq)rank=i+1;return {...r,rank,mine:r.id===user};});
 const history=Array.from(week,([d,best])=>{const result=duelBrainScore(d,best);return result&&{...result,day:d};}).filter(Boolean);
 const average=fn=>history.length?Number((history.reduce((n,h)=>n+fn(h),0)/history.length).toFixed(1)):null;
 const learning=d=>{
 const retries=new Map();
 for(const r of attempts){
  if(Math.floor((r.occurred_at+32400000)/86400000)!==d)continue;
  const key=r.game+':'+r.difficulty;
  if(!retries.has(key))retries.set(key,r.outcome==='loss'?'lost':'skip');
  else if(retries.get(key)==='lost'&&(r.outcome==='win'||(r.outcome==='draw'&&duelCpuDrawWins(r.game,r.difficulty))))retries.set(key,'won');
 }
 const trials=[...retries.values()].filter(s=>s!=='skip'),wins=trials.filter(s=>s==='won').length;
 return {wins,trials:trials.length,learning:trials.length?Math.round(100*wins/trials.length):null};
 };
 const learned=history.map(h=>learning(h.day).learning).filter(n=>n!=null);
 return {day,ranking,days:history.length,iq:average(h=>h.iq),age:average(h=>h.age),scores:[...[0,1,2,3].map(i=>average(h=>h.scores[i])),learned.length?Number((learned.reduce((n,x)=>n+x,0)/learned.length).toFixed(1)):null],
 ...learning(day)};
}
