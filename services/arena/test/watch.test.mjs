import test from 'node:test';
import assert from 'node:assert/strict';
import {createWatch,WATCH} from '../watch.mjs';
import {createHub} from '../hub.mjs';
import {Room} from '../../../arena/shared/room.js';
import {Duel} from '../../../arena/shared/duel.js';
import {SoloPlay,SoloCheck,pack} from '../../../arena/shared/solo.js';
import {RULE_VERSION} from '../../../arena/shared/config.js';

/** 時計を手で進められる、本番と同じつなぎ方の部屋。 */
function stage(){
 const rooms=new Map(),watch=createWatch({rooms}),add=(Kind,id,o={})=>{const r=new Kind(id,{seed:5,...o,onStart:()=>watch.begun(),onDone:(x,res)=>watch.ended(x,res),onEmpty:()=>rooms.delete(id)}),after=r.after.bind(r),all=r.all.bind(r);r.after=()=>{after();watch.take(r);};r.all=m=>{all(m);watch.note(r,m);};rooms.set(id,r);return r;};
 return {rooms,watch,add,run:n=>{for(let i=0;i<n;i++){for(const r of [...rooms.values()])r.tick();watch.tick();}}};
}
const fan=()=>{const got=[];return {got,send:m=>got.push(JSON.parse(JSON.stringify(m))),of:t=>got.filter(m=>m.t===t)};};
const pair=(s,id='ROOMA',o)=>{const r=s.add(Duel,id,{humans:2,...o}),out=[[],[]],m=[0,1].map(i=>r.join(x=>out[i].push(JSON.parse(JSON.stringify(x))),{name:'人'+i,trio:['vdk','sasaki','nagoya'],newToken:id+i}));m.forEach(x=>r.receive(x,{t:'lead',i:0,lock:true}));r.tick();return {r,m,out};};

test('試合中の人を選ぶと、3秒遅れで同じ試合が見える。席や人数には数えない',()=>{
 const s=stage(),{r,m,out}=pair(s),w=fan();assert.equal(r.phase,'play');s.run(60);
 const L=s.watch.list();assert.equal(L.length,1);assert.deepEqual(L[0].who.map(p=>p.name),['人0','人1']);
 assert.equal(s.watch.start(w,L[0].id,m[1].id),null);assert.equal(r.members.length,2);assert.equal(w.of('snap').length,0);
 s.run(WATCH.delay+40);const st=w.of('start');assert.equal(st.length,1);assert.equal(st[0].me,null);assert.equal(st[0].watch,m[1].id);assert.equal(st[0].team,1);
 const ks=w.of('snap').map(x=>x.v.k);assert.ok(ks.length>10);assert.deepEqual(ks,[...new Set(ks)].sort((a,b)=>a-b));
 const lag=r.match.tick-ks.at(-1);assert.ok(lag>=WATCH.delay-4&&lag<=WATCH.delay+4,'遅れ '+lag);
 // 同じコマを、本人が受け取った写しと比べる。自分だけに見える弾数などは入れない。
 const last=w.of('snap').at(-1).v,own=out[1].filter(x=>x.t==='snap').find(x=>x.v.k===last.k).v;assert.deepEqual(last.players.map(p=>[p.id,p.x!==undefined&&Math.round(p.x*100),p.hidden]),own.players.map(p=>[p.id,p.x!==undefined&&Math.round(p.x*100),p.hidden]));assert.ok(last.players.every(p=>p.ammo===undefined&&p.mv===undefined));
 assert.equal(out[0].filter(x=>x.t==='eyes').at(-1).n,1);const late=fan();s.watch.start(late,L[0].id,m[1].id);assert.equal(late.of('snap').length,1,'2人目はすぐ映る');assert.equal(out[0].filter(x=>x.t==='eyes').at(-1).n,2);
 s.watch.drop(late);s.watch.drop(w);assert.equal(s.watch.busy,false);assert.equal(out[0].filter(x=>x.t==='eyes').at(-1).n,0);
});
test('部屋のコード・札・接続の札は、一覧にも中継にも出ない。得点も先に漏れない',()=>{
 const s=stage(),{r,m}=pair(s,'SECRT'),w=fan();m[0].session='himitsu-session';const L=s.watch.list();s.watch.start(w,L[0].id,m[0].id);s.run(WATCH.delay+10);
 r.match.score[0]=1;s.run(4);assert.equal(w.of('snap').at(-1).v.sc[0],0);r.finish({matchId:r.match.id,void:true,reason:'left'});s.run(WATCH.delay+20);assert.equal(w.of('end').length,1);
 assert.doesNotMatch(JSON.stringify([L,w.got]),/SECRT|himitsu/);
 assert.equal(s.watch.start(w,L[0].id,m[0].id),'watch-gone');assert.equal(s.watch.start(w,'',0),'watch-gone');
});
test('見ていた人が次の試合を始めたら、そのまま続きが映る',()=>{
 const s=stage(),a=pair(s,'AAAAA'),w=fan();a.m[0].session='x1';s.watch.start(w,s.watch.list()[0].id,a.m[0].id);s.run(WATCH.delay+10);a.r.finish({matchId:'z',void:true});s.run(WATCH.delay+20);s.rooms.delete('AAAAA');
 assert.equal(w.of('end').length,1);const r=s.add(Duel,'BBBBB',{humans:1}),m=r.join(()=>{},{name:'人0',trio:[],newToken:'q'});m.session='x1';r.receive(m,{t:'lead',i:0,lock:true});s.run(WATCH.delay+20);
 assert.equal(w.of('start').length,2);assert.equal(w.of('start')[1].watch,m.id);
 const idle=fan();let shut=0;idle.close=()=>shut++;s.watch.start(idle,s.watch.list()[0].id,m.id);r.finish({matchId:'y',void:true});s.run(WATCH.delay+30);assert.equal(idle.of('end').length,1);s.watch.tick(Date.now()+WATCH.idle+1000);assert.equal(shut,1);
});
test('端末で進むCPU戦は1秒ごとにまとめて届くが、見る側には途切れず流れる',()=>{
 const s=stage(),check=s.add(SoloCheck,'SOLOO',{}),m=check.join(()=>{},{name:'ひとり',trio:['vdk','sasaki','nagoya'],newToken:'t'}),mine=new SoloPlay('SOLOO',{mode:'ball',seed:check.seed,map:check.mapId}),me=mine.join(()=>{},{name:'ひとり',trio:['vdk','sasaki','nagoya'],newToken:'t'});
 mine.receive(me,{t:'lead',i:0,lock:true});mine.tick();check.receive(m,{t:'go',i:0,orders:mine.sides[0].orders});const w=fan();assert.equal(s.watch.start(w,s.watch.list()[0].id,m.id),null);
 let sent=0,gap=0,still=0;for(let i=0;i<1200;i++){mine.tick();if(mine.log.length-sent>=30){const n=mine.log.length;check.receive(m,{t:'run',at:sent,in:pack(mine.log.slice(sent,n))});sent=n;}const before=w.of('snap').length;s.run(1);if(i>200){still=w.of('snap').length===before?still+1:0;gap=Math.max(gap,still);}}
 assert.ok(w.of('snap').length>450,String(w.of('snap').length));assert.ok(gap<=3,'いちばん長い途切れ '+gap);
});
test('見る人が多すぎる時は断り、壊れた部屋は終わりを知らせる',()=>{
 const s=stage(),{r,m}=pair(s),id=s.watch.list()[0].id,all=Array.from({length:WATCH.most},fan);for(const w of all)assert.equal(s.watch.start(w,id,m[0].id),null);assert.equal(s.watch.start(fan(),id,m[0].id),'watch-full');
 s.watch.lost(r);assert.ok(all.every(w=>w.of('end')[0].result.void));assert.equal(s.watch.busy,false);
});
test('通信の入口：一覧を聞き、選び、やめる。見ている接続からは試合に参加できない',async()=>{
 const hub=createHub({}),open=()=>{const got=[],ws={send:x=>got.push(JSON.parse(x)),close:()=>{},ready:()=>true,backlog:()=>0};return {got,c:hub.open(ws),say(m){this.c.receive(JSON.stringify(m));}};};
 const p=open(),w=open();w.say({t:'live'});assert.deepEqual(w.got.at(-1),{t:'live',list:[]});
 p.say({t:'solo',here:true,v:RULE_VERSION,mode:'ball',name:'あ',trio:['nagoya','vdk','sasaki']});p.say({t:'go',i:0});w.say({t:'live'});const [x]=w.got.at(-1).list;assert.equal(x.who[0].char,'nagoya');assert.equal(JSON.stringify(x).includes([...hub.rooms.keys()][0]),false);
 w.say({t:'watch',id:x.id,who:x.who[0].id});assert.equal(w.got.some(m=>m.t==='watch'&&m.name==='あ'),true);assert.equal(p.got.at(-1).n,1);w.say({t:'solo',mode:'ball'});assert.equal(hub.rooms.size,1);
 w.say({t:'live'});assert.equal(p.got.at(-1).n,0);w.say({t:'watch',id:'nope',who:1});assert.equal(w.got.at(-2).code,'watch-gone');w.c.closed();p.c.closed();await hub.close();
});
