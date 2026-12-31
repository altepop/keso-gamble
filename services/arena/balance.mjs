// CPU 同士で全キャラを総当たりに近い形で戦わせ、勝率の偏りを見る。人の手応えの代わりにはならない。
//   第3引数は CPU の強さ（easy / normal / hard）、第4引数は開始番号。分けて並列に回せる。
//   node balance.mjs ball 300 / node balance.mjs vault 300 / node balance.mjs duel 600
import {createMatch,step,viewFor,resultOf} from '../../arena/shared/sim.js';
import {createCpu,think,metaOf} from '../../arena/shared/cpu.js';
import {CHAR_IDS,CHARS} from '../../arena/shared/config.js';
const [kind='ball',count='300',level='hard',from='0',map]=process.argv.slice(2),N=Number(count),FROM=Number(from),size=kind==='duel'?1:3,mode=kind==='vault'?'vault':'ball',by={},versus={};let sec=0,draws=0;
// 種を変えても編成の偏りが出ないよう、両陣営を入れ替えた2試合を1組にする。
const shuffle=(a,r)=>{a=[...a];for(let i=a.length-1;i>0;i--){r=Math.imul(r,48271)%2147483647;const j=Math.abs(r)%(i+1);[a[i],a[j]]=[a[j],a[i]];}return a;};
for(let g=FROM;g<FROM+N;g++){
 const pair=g>>1,flip=g&1,K=CHAR_IDS.length,sides=size===1?[[CHAR_IDS[pair%K]],[CHAR_IDS[(pair+1+Math.floor(pair/K)%(K-1))%K]]]:[7919,104729].map(k=>shuffle(CHAR_IDS,pair*k+13).slice(0,size));if(flip)sides.reverse();
 const seats=sides.flatMap((cs,t)=>cs.map((char,i)=>({id:t*10+i,name:char,team:t,char,cpu:true}))),s=createMatch({seats,size,mode,map,seed:g*77+1}),cpu=Object.fromEntries(seats.map(x=>[x.id,createCpu(g*31+x.id*17,level)])),meta=metaOf(s);
 while(s.phase!=='end')step(s,Object.fromEntries(seats.map(x=>[x.id,think(cpu[x.id],meta,viewFor(s,x.team,x.id),x.id)])));
 const r=resultOf(s);sec+=s.tick/30;if(r.winner===null)draws++;
 for(const p of r.players){const b=by[p.char]??={n:0,win:0,kills:0,deaths:0,damage:0,heal:0,goal:0,deposit:0};b.n++;b.win+=r.winner===null?.5:p.team===r.winner?1:0;for(const k of ['kills','deaths','damage','heal','goal','deposit'])b[k]+=p[k];}
 if(size===1){const [a,b]=r.players;for(const [x,y] of [[a,b],[b,a]]){const v=(versus[x.char]??={})[y.char]??=[0,0];v[1]++;v[0]+=r.winner===null?.5:x.team===r.winner?1:0;}}
}
console.log(`${kind} ${level} ${N}試合 平均${(sec/N).toFixed(0)}秒 引き分け${draws}`);
for(const c of CHAR_IDS){const b=by[c],f=(k,d=1)=>(b[k]/b.n).toFixed(d);console.log(CHARS[c].name.padEnd(7,'　'),`勝率${(b.win/b.n*100).toFixed(0)}%`,`撃破${f('kills')} デス${f('deaths')} 与ダメ${f('damage',0)} 回復${f('heal',0)} 得点${f('goal',2)} 入金${f('deposit')}`,size===1?Object.entries(versus[c]).map(([k,v])=>k+(v[0]/v[1]*100).toFixed(0)).join(' '):'');}
