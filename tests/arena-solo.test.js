import test from 'node:test';
import assert from 'node:assert/strict';
import {SoloPlay,SoloCheck,SOLO,pack,unpack,plain} from '../arena/shared/solo.js';
import {MODES} from '../arena/shared/config.js';
import {cleanInput} from '../arena/shared/sim.js';
import * as M from '../arena/shared/math.js';

const trio=['kobe','ishihara','vdk'];
/** 端末側で1試合進め、操作の記録を返す。 */
function play(seed,mode='ball',skin=i=>i){
 const map=MODES[mode].maps[seed%MODES[mode].maps.length],r=new SoloPlay('T',{mode,seed,map});let end=null,s=0;
 const m=r.join(x=>{if(x.t==='end')end=x.result;},{name:'人',trio,rate:1200,newToken:'x'});['side','push','guard'].forEach((v,i)=>r.receive(m,{t:'order',i,v}));r.receive(m,{t:'lead',i:seed%3,lock:true});
 for(let n=0;n<30*400&&!end;n++){const k=n/23+seed;if(r.phase==='play'&&n%7)r.receive(m,skin({t:'in',s:++s,mx:Math.cos(k)*.9137,my:Math.sin(k*1.7)*.77713,ax:3.33333*Math.cos(k*.7),ay:4.4444*Math.sin(k),fire:n%19===0?1:0,sup:n%131===0?1:0,gad:n%211===0?1:0}));r.tick();}
 return {r,end,lead:seed%3,map};
}
function server(seed,mode,o={}){const done=[],sent=[];const c=new SoloCheck('S',{mode,seed,onDone:(room,r)=>done.push({r,left:room.left,ticks:room.match.tick}),...o});const send=x=>sent.push(x),m=c.join(send,{name:'人',trio,rate:1200,newToken:'t'});return {c,m,send,done,sent};}
const chunks=(r,from=0)=>{const out=[];for(let at=from;at<r.log.length;){const end=Math.min(r.log.length,at+SOLO.chunk-at%SOLO.chunk),sum=r.marks.get(end);out.push({t:'run',at,in:JSON.parse(JSON.stringify(pack(r.log.slice(at,end)))),...(sum!==undefined&&{sum})});at=end;}return out;};

test('送る形にして戻しても、操作は1つも変わらない',()=>{
 const a=[plain({mx:.12345,my:0,ax:1,ay:2,fire:1,sup:0,gad:0}),...Array.from({length:9},()=>plain({mx:1,my:0,ax:5,ay:5,fire:0,sup:0,gad:0})),plain({mx:0,my:-1,ax:0,ay:0,fire:0,sup:0,gad:1})];
 assert.deepEqual(unpack(pack(a)),a);assert.ok(pack(a).length<=4);assert.ok(JSON.stringify(pack(a)).length<200);
 for(let i=0;i<20000;i++){const t=i*.0317,x=plain(cleanInput({mx:Math.cos(t)*1.2,my:Math.sin(t)*1.2,ax:Math.cos(t)*9,ay:Math.sin(t)*9,fire:1}));assert.deepEqual(unpack(JSON.parse(JSON.stringify(pack([x]))))[0],x);}
 assert.deepEqual(unpack([5,{},null]),[]);assert.equal(unpack([[0,0,0,0,0,0,0],1e9]).length,SOLO.chunk);
});
for(const mode of ['ball','vault'])test(`端末で進めた試合を、サーバーが同じ結果で確かめられる（${mode}）`,()=>{
 for(const seed of [11,12]){const a=play(seed,mode);assert.ok(a.end);const {c,m,done}=server(seed,mode);c.mapId=c.givenMap=a.map;
  c.receive(m,{t:'go',i:a.lead,orders:a.r.sides[0].orders});for(const x of chunks(a.r)){c.receive(m,x);for(let i=0;i<SOLO.chunk;i++)c.tick();}
  for(let i=0;i<300&&!done.length;i++)c.tick();assert.equal(done.length,1);assert.equal(c.odd,false);assert.equal(done[0].ticks,a.r.match.tick);assert.deepEqual(done[0].r.score,a.end.score);assert.equal(done[0].r.winner,a.end.winner);assert.equal(done[0].left,false);}
});
test('途中で電波が切れても、つなぎ直して続きから同じ結果になる。同じ記録が二度届いても進みすぎない',()=>{
 const a=play(21),{c,m,send,done}=server(21,'ball');c.mapId=a.map;c.receive(m,{t:'go',i:a.lead,orders:a.r.sides[0].orders});const all=chunks(a.r),half=all.length>>1;
 for(const x of all.slice(0,half)){c.receive(m,x);c.receive(m,x);for(let i=0;i<SOLO.chunk;i++)c.tick();}
 c.drop(m,send);for(let i=0;i<30*40;i++)c.tick();assert.equal(done.length,0);
 const got=[];c.join(x=>got.push(x),{name:'人',token:'t'});const at=got.find(x=>x.t==='at').n;assert.ok(at>0&&at<=half*SOLO.chunk);
 for(const x of chunks(a.r,at)){c.receive(m,x);for(let i=0;i<SOLO.chunk;i++)c.tick();}for(let i=0;i<300&&!done.length;i++)c.tick();
 assert.equal(c.odd,false);assert.equal(done[0].ticks,a.r.match.tick);assert.equal(done[0].r.winner,a.end.winner);
});
test('実際の時間より速く進めた記録は、時間が追いつくまで結果にしない。来なくなったら途中離脱',()=>{
 const a=play(31),{c,m,done}=server(31,'ball');c.mapId=a.map;c.receive(m,{t:'go',i:a.lead,orders:a.r.sides[0].orders});for(const x of chunks(a.r))c.receive(m,x);
 assert.equal(done.length,0);assert.ok(c.got<=SOLO.ahead);c.receive(m,{t:'run',at:1e6,in:[[0,0,0,0,0,0,0]]});
 const b=server(32,'ball');b.c.receive(b.m,{t:'go',i:0});for(let i=0;i<SOLO.patience+5;i++)b.c.tick();assert.equal(b.done.length,1);assert.equal(b.done[0].left,true);
 const q=server(33,'ball');q.c.receive(q.m,{t:'go',i:0});q.c.receive(q.m,{t:'quit'});assert.equal(q.done[0].left,true);
});
test('書き換えた記録は、計算のずれとして見つかる',()=>{
 const a=play(41),{c,m}=server(41,'ball');c.mapId=a.map;c.receive(m,{t:'go',i:(a.lead+1)%3});for(const x of chunks(a.r).slice(0,20)){c.receive(m,x);for(let i=0;i<SOLO.chunk;i++)c.tick();}assert.equal(c.odd,true);
});
test('三角関数は標準とほぼ同じ値で、共通の規則の中では標準のものを使わない',async()=>{
 for(let i=0;i<3000;i++){const x=(i-1500)*.0371,y=Math.sin(i)*3;assert.ok(Math.abs(M.sin(x)-Math.sin(x))<1e-12&&Math.abs(M.cos(x)-Math.cos(x))<1e-12&&Math.abs(M.atan2(y,x)-Math.atan2(y,x))<1e-12);}
 const {readdirSync,readFileSync}=await import('node:fs');for(const f of readdirSync(new URL('../arena/shared/',import.meta.url)))if(f!=='math.js')assert.equal(/Math\.(sin|cos|tan|atan|atan2|hypot|exp|pow|log)\(/.test(readFileSync(new URL('../arena/shared/'+f,import.meta.url),'utf8')),false,f);
});
