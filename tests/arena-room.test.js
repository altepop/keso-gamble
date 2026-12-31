import test from 'node:test';
import assert from 'node:assert/strict';
import {Room,LIMITS} from '../arena/shared/room.js';
import {ticks,CHARS} from '../arena/shared/config.js';
let serial=0;
function guest(room,opt={}){const inbox=[],send=m=>inbox.push(JSON.parse(JSON.stringify(m)));const m=room.join(send,{name:'g'+ ++serial,newToken:'t'+serial,...opt});return {m,send,inbox,last:t=>inbox.findLast(x=>x.t===t),say:x=>room.receive(m,x)};}
const make=(n,size=3)=>{const r=new Room('ABCDE',{seed:5}),g=Array.from({length:n},()=>guest(r));g[0].say({t:'config',size,mode:'vault'});for(const x of g)x.say({t:'seat',ready:true});return [r,g];};
const spin=(r,n)=>{for(let i=0;i<n;i++)r.tick();};
const finish=r=>{r.match.score=[r.match.score[0]+99,0];r.tick();assert.equal(r.phase,'result');};

test('5人なら人数差1で割り、空席1つをCPUが埋める',()=>{const [r,g]=make(5);g[0].say({t:'start'});const p=r.match.players;assert.equal(p.length,6);assert.equal(p.filter(x=>x.cpu).length,1);assert.equal(p.filter(x=>x.team===0).length,3);});
test('進行役だけが開始でき、抜けたら在室の長い人へ移る',()=>{const [r,g]=make(3);g[1].say({t:'start'});assert.equal(r.phase,'lobby');r.drop(g[0].m,g[0].send);assert.equal(r.host,g[1].m.id);g[1].say({t:'start'});assert.equal(r.phase,'play');});
test('希望チームを守る',()=>{const [r,g]=make(2);for(const x of g)x.say({t:'seat',team:1});g[0].say({t:'start'});assert.deepEqual(r.match.players.filter(p=>!p.cpu).map(p=>p.team),[1,1]);});
test('待った人が次の試合で優先される',()=>{const [r,g]=make(3,1);g[0].say({t:'start'});assert.equal(g[2].m.inMatch,false);assert.equal(g[2].m.waited,1);finish(r);for(const x of g)x.say({t:'seat',ready:true});g[0].say({t:'start'});assert.equal(g[2].m.inMatch,true);});
test('全員が同じ組を選ぶと陣地を替えて即開始、混ぜるなら再編',()=>{
 const [r,g]=make(2,1);g[0].say({t:'start'});const before=r.match.players.map(p=>[p.id,p.team]);finish(r);g[0].say({t:'vote',v:'same'});assert.equal(r.phase,'result');g[1].say({t:'vote',v:'same'});assert.equal(r.phase,'play');
 for(const [id,t] of before)assert.equal(r.match.players.find(p=>p.id===id).team,1-t);finish(r);g[0].say({t:'vote',v:'same'});g[1].say({t:'vote',v:'mix'});assert.equal(r.phase,'play');
});
test('15秒で投票を締め、未入力者は未準備で待機席に戻る',()=>{const [r,g]=make(2,1);g[0].say({t:'start'});finish(r);g[1].say({t:'vote',v:'same'});spin(r,LIMITS.voteFor);assert.equal(r.phase,'lobby');assert.deepEqual(g.map(x=>x.m.ready),[false,true]);});
test('切断3秒でCPUが代行し、本人は同じHP・残弾・伝票の席へ戻る',()=>{
 const [r,g]=make(2,1);g[0].say({t:'start'});const p=r.match.players.find(x=>x.id===g[1].m.id);r.drop(g[1].m,g[1].send);
 const x=[p.x,p.y];spin(r,LIMITS.cpuAfter-1);assert.deepEqual([p.x,p.y],x,'3秒までは動かない');spin(r,30);assert.notDeepEqual([p.x,p.y],x,'CPUが代行');
 const state=[p.hp,p.ammo,p.slips],other=guest(r,{token:'wrong',newToken:'zz'});assert.notEqual(other.m.id,p.id,'他人は席を取れない');
 const back=guest(r,{token:g[1].m.token});assert.equal(back.m.id,p.id);assert.deepEqual([p.hp,p.ammo,p.slips],state);assert.equal(back.last('start').me,p.id);
 back.say({t:'in',s:1,mx:0,my:0});spin(r,2);assert.equal(back.last('snap').ack,1);
});
test('同じ席への二重接続は後の接続だけを残す',()=>{const [r,g]=make(2,1);let closed=0;g[1].m.replaced=()=>{closed++;r.drop(g[1].m,g[1].send);};const b=guest(r,{token:g[1].m.token});assert.equal(closed,1);assert.equal(r.members.length,2);r.drop(b.m,g[1].send);assert.equal(b.m.send,b.send,'古い接続の切断で新しい方を消さない');});
test('全員切断が30秒続くと無効試合、部屋は残らない',()=>{let gone=0;const results=[],r=new Room('X',{onEmpty:()=>gone++,onResult:x=>results.push(x)}),a=guest(r);a.say({t:'config',size:1,mode:'vault'});a.say({t:'start'});r.drop(a.m,a.send);spin(r,LIMITS.voidAfter-2);assert.equal(r.phase,'play');spin(r,3);assert.equal(results[0].void,true);assert.equal(gone,1);});
test('再送・逆順・過剰な入力で得をしない',()=>{
 const [r,g]=make(2,1);g[0].say({t:'start'});const p=r.match.players.find(x=>x.id===g[0].m.id),x=p.x;
 for(let s=1;s<=40;s++)g[0].say({t:'in',s,mx:1,my:0});g[0].say({t:'in',s:3,mx:-1,my:0});assert.ok(g[0].m.queue.length<=LIMITS.queue);
 spin(r,30);assert.ok(p.x-x<=CHARS[p.char].speed+1e-6,'1秒で進めるのは足の速さまで');assert.equal(g[0].m.ack,40);
});
test('入力を捨てるときも射撃は残す',()=>{const [r,g]=make(2,1);g[0].say({t:'start'});g[0].say({t:'in',s:1,fire:1,ax:3,ay:0});for(let s=2;s<=9;s++)g[0].say({t:'in',s});r.tick();assert.equal(r.match.players.find(p=>p.id===g[0].m.id).ammo<3,true);});
test('相手には自分だけの情報を送らない',()=>{const [r,g]=make(2,1);g[0].say({t:'start'});spin(r,2);const v=g[0].last('snap').v,foe=v.players.find(p=>p.id===g[1].m.id);assert.equal(foe.ammo,undefined);assert.equal(foe.mv,undefined);assert.ok(v.players.find(p=>p.id===g[0].m.id).mv);});
test('10人で満員、試合中の新規入室は次戦待ち',()=>{const [r,g]=make(9);g[0].say({t:'start'});const late=guest(r);assert.equal(late.last('start').me,null);assert.equal(late.m.inMatch,false);assert.equal(r.join(()=>{},{name:'x',newToken:'q'}),null);assert.equal(ticks(1),30);});
