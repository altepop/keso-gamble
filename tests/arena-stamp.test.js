import test from 'node:test';
import assert from 'node:assert/strict';
import {Room,STAMPS} from '../arena/shared/room.js';
import {Duel} from '../arena/shared/duel.js';
import {STAMPS as ART} from '../arena/client/icons.js';
import {Drill} from '../arena/shared/drill.js';
import {Tutorial,STEPS,SPOT} from '../arena/shared/tutorial.js';
import {CHAR_IDS,CHARS,ticks} from '../arena/shared/config.js';
const play=(n=2)=>{const r=new Duel('S',{humans:n,seed:3}),out=[[],[]],ms=out.slice(0,n).map((o,i)=>r.join(x=>o.push(x),{name:'p'+i,newToken:'t'+i}));for(const m of ms)r.receive(m,{t:'lead',lock:true});r.tick();return {r,out,ms,got:i=>out[i].filter(x=>x.t==='stamp')};};
test('スタンプ：全員に届き、2秒に1回まで。変な番号は受け付けない',()=>{const {r,ms,got}=play();assert.equal(ART.length,STAMPS.count);r.receive(ms[0],{t:'stamp',i:3});assert.deepEqual(got(0),[{t:'stamp',id:ms[0].id,i:3}]);assert.deepEqual(got(1),got(0));
 r.receive(ms[0],{t:'stamp',i:1});assert.equal(got(1).length,1);r.receive(ms[1],{t:'stamp',i:1});assert.equal(got(1).length,2);for(let i=0;i<STAMPS.every;i++)r.tick();for(const i of [-1,6,1.5,'0',null,undefined,{}])r.receive(ms[0],{t:'stamp',i});assert.equal(got(1).length,2);r.receive(ms[0],{t:'stamp',i:0});assert.equal(got(1).length,3);});
test('スタンプ：試合の前や、訓練場では送れない',()=>{const r=new Room('A'),o=[],m=r.join(x=>o.push(x),{name:'a',newToken:'a'});r.receive(m,{t:'stamp',i:0});assert.ok(!o.some(x=>x.t==='stamp'));const d=new Drill('B'),q=[],k=d.join(x=>q.push(x),{name:'a',char:'vdk',newToken:'a'});d.receive(k,{t:'stamp',i:0});assert.ok(!q.some(x=>x.t==='stamp'));});
test('スタンプ：CPUは得点のあとに出し、試合の結果には影響しない',()=>{const {r,got}=play(1);r.match.hold=0;r.match.stopped=0;for(let i=0;i<ticks(1);i++)r.tick();const s=r.match,rng=s.rng;r.match.events=[{type:'goal',team:1,id:s.players.find(p=>p.team===1).id}];r.after();assert.equal(s.rng,rng);r.match.events=[];for(let i=0;i<40;i++){r.clock++;r.after();}assert.equal(got(0).length,2);for(const x of got(0))assert.ok(s.players.find(p=>p.id===x.id).cpu);});
for(const c of CHAR_IDS)test(`はじめての案内：${CHARS[c].name}で、最後のゴールまで進める`,()=>{
 const out=[],r=new Tutorial('T',{seed:4}),m=r.join(x=>out.push(structuredClone(x)),{name:'a',char:c,newToken:'a'});let n=0;const go=(i={})=>{r.receive(m,{t:'in',s:++n,...i});r.tick();},to=(x,y,d=.3)=>{for(let k=0;k<700;k++){const p=r.self(),dx=x-p.x,dy=y-p.y,l=Math.hypot(dx,dy);if(l<d)return;go({mx:dx/l,my:dy/l});}assert.fail('着かない '+JSON.stringify([x,y,r.self().x,r.self().y]));};
 go();assert.equal(r.now,0);to(SPOT.x,SPOT.y);assert.equal(STEPS[r.now],'hit');const near=Math.min(4,CHARS[c].range-.5);to(10.5,16-near);for(let i=0;i<300&&r.now===1;i++)go({fire:i%40===0?2:0});assert.equal(STEPS[r.now],'super');assert.equal(r.self().charge,CHARS[c].charge);go({sup:1,ax:3,ay:1});go();assert.equal(STEPS[r.now],'grab');for(let i=0;i<90;i++)go();
 to(12.3,r.self().y);to(12.3,19);to(10.5,19,.4);assert.equal(STEPS[r.now],'goal');to(10.5,23);to(14.2,24);to(14.2,27.3);to(10.5,28);go({fire:1,ax:0,ay:5});for(let i=0;i<60&&r.now<5;i++)go();assert.equal(r.now,5);assert.equal(out.findLast(x=>x.t==='lesson').step,5);assert.ok(!out.some(x=>x.t==='end'));});
test('はじめての案内：長く放っておいても終わらず、ボールを早く持てない',()=>{const r=new Tutorial('T'),m=r.join(()=>{},{name:'a',char:'vdk',newToken:'a'});for(let i=0;i<ticks(400);i++)r.tick();assert.equal(r.phase,'play');Object.assign(r.self(),{x:10.5,y:19});for(let i=0;i<30;i++)r.tick();assert.equal(r.match.ball.owner,null);assert.equal(r.now,0);});
