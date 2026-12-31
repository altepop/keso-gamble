// 作戦が勝敗にどれだけ効くかを測る。同じ3人どうしで、作戦だけを変え、陣地も入れ替える。
//   node tactics.mjs plans 40 / node tactics.mjs rivals 20（第3引数で組をしぼって並列に回せる：0/4 など）
import {Show,RIVALS} from '../../arena/shared/league.js';
import {ROAD} from '../../arena/shared/roster.js';
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads';
import {availableParallelism} from 'node:os';
const P=(...r)=>r.map(([x,y,job,gap='mid'])=>({x,y,job,gap}));
export const PLANS={
 '標準':P([0,1,'ball'],[-1,0,'hunt'],[1,-1,'aid']),
 '全員前でボール':P([-1,1,'ball','near'],[0,1,'ball','near'],[1,1,'ball','near']),
 '全員守り':P([-1,-1,'hunt'],[0,-1,'hunt'],[1,-1,'hunt']),
 '前2・守り1':P([-1,1,'ball'],[1,1,'hunt'],[0,-1,'hunt']),
 '中盤に固まる':P([0,0,'ball'],[-1,0,'aid'],[1,0,'aid']),
 'だれも追わない':P([0,1,'hunt','far'],[-1,0,'hunt','far'],[1,-1,'aid','far'])};
function play(kind,a,b,g){
 const pick=g=>{let r=g*7919+13;const bag=[...ROAD];return Array.from({length:3},()=>{r=Math.imul(r,48271)%2147483647;return bag.splice(Math.abs(r)%bag.length,1)[0];});};
 const chars=pick(g>>1),of=k=>kind==='plans'?PLANS[k].map((p,i)=>({...p,char:chars[i]})):RIVALS.find(r=>r.name===k).plan,flip=g&1,s=new Show(flip?[of(b),of(a)]:[of(a),of(b)],g*131+7).open();
 while(s.phase==='play')s.tick();const w=s.result.winner;return w===null?.5:w===(flip?1:0)?1:0;
}
if(isMainThread){
 const [kind='plans',n='40']=process.argv.slice(2),names=kind==='plans'?Object.keys(PLANS):RIVALS.map(r=>r.name),jobs=[];
 for(let i=0;i<names.length;i++)for(let j=0;j<i;j++)for(let g=0;g<Number(n);g++)jobs.push([names[i],names[j],g]);
 const T=Math.max(1,availableParallelism()),win={},tot={};
 await Promise.all(Array.from({length:T},(_,t)=>new Promise((ok,ng)=>{const w=new Worker(new URL(import.meta.url),{workerData:{kind,jobs:jobs.filter((_,i)=>i%T===t)}});w.on('message',list=>{for(const [a,b,x] of list){for(const [p,q,v] of [[a,b,x],[b,a,1-x]]){const k=p+'|'+q;win[k]=(win[k]??0)+v;tot[k]=(tot[k]??0)+1;}}ok();});w.on('error',ng);})));
 for(const a of names){let s=0,c=0;const row=names.filter(b=>b!==a).map(b=>{const k=a+'|'+b;s+=win[k];c+=tot[k];return b+Math.round(win[k]/tot[k]*100);});console.log(a.padEnd(8,'　'),`勝率${Math.round(s/c*100)}%`,row.join(' '));}
}else parentPort.postMessage(workerData.jobs.map(([a,b,g])=>[a,b,play(workerData.kind,a,b,g)]));
