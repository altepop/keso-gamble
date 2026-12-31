// CPUリーグ。3人の配置・役目・間合いを決め、動かすのは全部CPU。6チームの総当たり5試合で順位を競う。
import {CHARS,ticks} from './config.js';
import {Room} from './room.js';
import {JOBS,GAPS,brief,createCpu} from './cpu.js';
import {ROAD} from './roster.js';
/** 自分のCPUの腕はいつも同じ。相手の腕は部で変わり、1部で互角になる。同じ部の中では、だれを・どこに・どう置くかだけで差がつく。 */
export const SKILL=.7,FOES={3:.2,2:.45,1:.7},ROUNDS=5,POINT={win:3,draw:1};
const at=(char,x,y,job,gap)=>({char,x,y,job,gap});
export const RIVALS=[
 {name:'いのしし組',lead:'3人とも前。守りはいない。',plan:[at('sasaki',-1,1,'ball','near'),at('ishihara',0,1,'hunt','near'),at('vdk',1,1,'ball','near')]},
 {name:'とおうち会',lead:'遠くから撃つ。近づかれると苦しい。',plan:[at('kobe',0,-1,'hunt','far'),at('fujimura',-1,0,'hunt','far'),at('mechael',1,0,'ball','mid')]},
 {name:'かべぎわ亭',lead:'ゴール前を2人で固める。',plan:[at('nagoya',-1,-1,'hunt','mid'),at('matsumoto',1,-1,'aid','mid'),at('chiba',0,1,'ball','mid')]},
 {name:'なかよし号',lead:'ボールを持つ人にみんなでつく。',plan:[at('chiba',0,1,'ball','mid'),at('matsumoto',-1,0,'aid','mid'),at('mechael',1,0,'aid','mid')]},
 {name:'バランス堂',lead:'前・中盤・守りに1人ずつ。',plan:[at('ishihara',0,1,'ball','near'),at('vdk',-1,0,'hunt','mid'),at('mechael',1,-1,'hunt','mid')]}
];
const START=[[-1,1,'ball','mid'],[1,1,'hunt','mid'],[0,-1,'hunt','mid']],pick=(v,list,other)=>list.includes(v)?v:other;
/** 壊れた値を直し、仲間にしていないキャラと、同じ場所・同じ人の重なりを取り除く。 */
export function cleanPlan(v,open=ROAD){
 const list=Array.isArray(v)?v:[],used=new Set(),cells=new Set(),pool=[...ROAD.filter(c=>open.includes(c)),...ROAD];
 const plan=START.map(([x,y,job,gap],i)=>{const p=list[i]??{};let char=typeof p.char==='string'&&open.includes(p.char)&&Object.hasOwn(CHARS,p.char)&&!used.has(p.char)?p.char:null;if(char)used.add(char);return {char,x:pick(p.x,[-1,0,1],x),y:pick(p.y,[-1,0,1],y),job:pick(p.job,Object.keys(JOBS),job),gap:pick(p.gap,Object.keys(GAPS),gap)};});
 for(const p of plan)if(!p.char){p.char=pool.find(c=>!used.has(c)&&!list.some(q=>q?.char===c&&open.includes(c)))??pool.find(c=>!used.has(c));used.add(p.char);}
 for(const p of plan){if(cells.has(p.x+','+p.y))for(const [x,y] of [-1,0,1].flatMap(y=>[-1,0,1].map(x=>[x,y])))if(!cells.has(x+','+y)){p.x=x;p.y=y;break;}cells.add(p.x+','+p.y);}
 return plan;
}
/** 総当たりの組み合わせ。0が自分のチーム。どの節も自分の試合が先頭。 */
export const fixtures=round=>{const r=[1,2,3,4,5].map((_,i)=>(i+round)%5+1);return [[0,r[0]],[r[1],r[4]],[r[2],r[3]]];};
const whole=v=>Number.isSafeInteger(v)&&v>=0?v:0;
export const newSeason=(seed,n=1,div=3)=>({n,seed,div,rounds:[]});
/** 2位までで昇格、最下位で降格。 */
export const nextDiv=(div,rank)=>rank<=2?Math.max(1,div-1):rank===6?Math.min(3,div+1):div;
export function readLeague(raw,open){
 const v=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{},s=v.season&&typeof v.season==='object'?v.season:null;
 const good=r=>Array.isArray(r)&&r.length===3&&r.every(x=>Array.isArray(x)&&x.length===2&&x.every(n=>Number.isSafeInteger(n)&&n>=0));
 const rounds=Array.isArray(s?.rounds)?s.rounds:[],cut=rounds.findIndex(r=>!good(r));
 return {plan:cleanPlan(v.plan,open),season:s&&Number.isSafeInteger(s.seed)?{n:whole(s.n)||1,seed:s.seed,div:[1,2,3].includes(s.div)?s.div:3,rounds:rounds.slice(0,cut<0?ROUNDS:Math.min(cut,ROUNDS))}:null,wins:whole(v.wins),best:whole(v.best)<=6?whole(v.best):0};
}
/** 勝ち点、得失点差、得点の順。すべて同じなら同じ順位。 */
export function table(season){
 const t=Array.from({length:6},(_,id)=>({id,play:0,win:0,draw:0,lose:0,gf:0,ga:0,pt:0}));
 season.rounds.forEach((r,n)=>fixtures(n).forEach((pair,i)=>pair.forEach((id,k)=>{const a=r[i][k],b=r[i][1-k],x=t[id];x.play++;x.gf+=a;x.ga+=b;const w=a>b?'win':a<b?'lose':'draw';x[w]++;x.pt+=POINT[w]??0;})));
 const key=x=>[x.pt,x.gf-x.ga,x.gf],cmp=(a,b)=>{const p=key(a),q=key(b);for(let i=0;i<3;i++)if(p[i]!==q[i])return q[i]-p[i];return 0;};
 t.sort((a,b)=>cmp(a,b)||a.id-b.id);for(const x of t)x.rank=t.findIndex(y=>cmp(x,y)===0)+1;return t;
}
/** 1節を記録する。5節そろったら最終順位も残す。 */
export function applyRound(league,scores){
 if(!league.season||league.season.rounds.length>=ROUNDS)return league;const season={...league.season,rounds:[...league.season.rounds,scores]},next={...league,season};
 if(season.rounds.length===ROUNDS){const rank=table(season).find(x=>x.id===0).rank;if(rank===1)next.wins++;if(!next.best||rank<next.best)next.best=rank;}
 return next;
}
/** 左の人は左から始める。席の順は中央・x−2・x＋2。 */
const line=(plan,team)=>{const [l,m,r]=[...plan].sort((a,b)=>a.x-b.x||a.y-b.y);return team?[m,r,l]:[m,l,r];};
/** 全員CPUの1試合。同じ種と作戦なら、見ても飛ばしても同じ結果になる。 */
export class Show extends Room{
 constructor(plans,seed,skills=[SKILL,SKILL],o={}){super(o.id??'SHOW',{...o,seed});Object.assign(this,{plans,skills});}
 lobby(){}
 /** 画面が開いている間だけ届く合図。見ていた時間を数えるのに使う。 */
 receive(m,msg){if(msg?.t==='watch')m.seen=this.clock;}
 join(...a){const m=super.join(...a);if(m)m.watched??=0;return m;}
 // 電波が切れても席を残し、同じ合言葉で戻れるようにする。
 drop(m,send){if(m.send===send){m.send=null;m.gone=this.clock;if(this.phase!=='play')this.remove(m);}}
 open(){
  const orders={},seats=this.plans.flatMap((plan,team)=>line(plan,team).map((p,i)=>{const id=1000+team*10+i;orders[id]=p;return {id,name:CHARS[p.char].name,team,char:p.char,cpu:true};}));
  this.begin(seats,3,SKILL);for(const s of seats)this.cpus[s.id]=createCpu((this.seed*7919+s.id*7907)|0,this.skills[s.team]);brief(this.cpus,seats,orders);return this;
 }
 tick(){this.lastHuman=this.clock;for(const m of this.members)if(m.send&&this.clock-(m.seen??-999)<=ticks(2.5))m.watched++;super.tick();}
 finish(result){super.finish(result);this.voteEnd=null;}
 /** 最後まで計算する。画面が固まらないよう、少しずつ区切って進める。 */
 async run(pause=()=>new Promise(r=>setTimeout(r)),slice=12){let t=performance.now();while(this.phase==='play'){this.tick();if(performance.now()-t>slice){await pause();t=performance.now();}}return this.result;}
}
export const seedOf=(season,round,i)=>(Math.imul(season.seed|0,31)+round*7+i*3+1)|0;
export const skillsOf=(season,pair)=>pair.map(id=>id===0?SKILL:FOES[season.div]);
export const planOf=(id,mine)=>id===0?mine:RIVALS[id-1].plan;
