import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,step,viewFor,eventsFor,sharePlan,wallsOf} from '../arena/shared/sim.js';
import {CHARS,CHAR_IDS,ticks} from '../arena/shared/config.js';
import {dist} from '../arena/shared/geometry.js';
const still={mx:0,my:0,ax:0,ay:0,fire:0,sup:0,use:0,gad:0};
/** 0組が a と味方 c、1組が b と d。味方と敵の2人目は離れた場所に置く。 */
function arena(a,b='ishihara',c='vdk',d='vdk'){
 const s=createMatch({seats:[{id:1,name:'甲',team:0,char:a},{id:2,name:'乙',team:1,char:b},{id:3,name:'丙',team:0,char:c},{id:4,name:'丁',team:1,char:d}],size:2,seed:3});s.slips=[];
 const [p,e,m,f]=s.players;put(p,12,2);put(e,12,4);put(m,3,1);put(f,21,17);
 // 自然回復が数値の検査に混ざらないようにする。
 for(const q of s.players)q.combatAt=1e9;return {s,p,e,m,f};
}
const put=(p,x,y,o={})=>Object.assign(p,{x,y},o),run=(s,n,i={})=>{const ev=[];for(let k=0;k<n;k++){step(s,i);ev.push(...s.events);}return ev;};
const once=(s,id,x,n=1)=>{step(s,{[id]:{...still,...x}});const ev=[...s.events];ev.push(...run(s,n-1));return ev;};

test('6人全員が攻撃・必殺・ガジェット・特性と説明を持つ',()=>{assert.equal(CHAR_IDS.length,6);for(const c of Object.values(CHARS))for(const k of ['attack','super','gadget','trait'])assert.ok(c[k].type&&c[k].name&&c[k].text,c.name+k);});
test('足の速さがキャラごとに効く',()=>{const {s,p,e}=arena('vdk','ishihara');put(p,2,1);put(e,2,17);run(s,30,{1:{...still,mx:1},2:{...still,mx:1}});assert.ok(Math.abs(p.x-2-CHARS.vdk.speed)<.01);assert.ok(Math.abs(e.x-2-CHARS.ishihara.speed)<.01);});
test('VDK：損切りはHPを払って弾を戻し、待ち時間中は使えない',()=>{const {s,p}=arena('vdk');p.ammo=0;once(s,1,{gad:1});assert.ok(p.ammo>2&&p.ammo<2.1);assert.ok(Math.abs(p.hp-4600*.88)<1);p.ammo=0;once(s,1,{gad:1});assert.ok(p.ammo<.1);});
test('VDK：3連射を全部当てたときだけ高騰する',()=>{const {s,p}=arena('vdk');once(s,1,{fire:1,ay:3},20);assert.ok(p.hasteUntil>s.tick);step(s);assert.ok(Math.abs(p.spd-CHARS.vdk.speed*1.18)<1e-9);
 const x=arena('vdk');step(x.s,{1:{...still,fire:1,ay:3}});run(x.s,3);put(x.e,20,16);run(x.s,20);assert.equal(x.p.hasteUntil,0);});
test('石原：まくりで突き飛ばし、伝票の入金を止め、必殺ゲージは増えない',()=>{const {s,p,e}=arena('ishihara','vdk');put(e,12,3.2);const d=dist(p,e);once(s,1,{gad:1},8);assert.ok(dist(p,e)-d>1.4);assert.equal(e.hp,4300);assert.equal(p.charge,0);});
test('石原：HP40%以下で被ダメージが20%減る',()=>{const {s,p,e}=arena('fujimura','ishihara');e.hp=6800*.4;once(s,1,{fire:1,ay:3},8);assert.equal(6800*.4-e.hp,1040);});
test('千葉：立直で着弾が広がり、河が敵だけを遅くする',()=>{
 const far=(gad)=>{const {s,p,e}=arena('chiba','vdk');put(e,12+1.7,6);if(gad)once(s,1,{gad:1});once(s,1,{fire:1,ay:4},26);return 4600-e.hp;};assert.equal(far(false),0);assert.equal(far(true),CHARS.chiba.attack.damage);
 const {s,p,e,m}=arena('chiba','ishihara');put(e,12,4);once(s,1,{fire:1,ay:2},26);put(m,12.3,4);step(s);assert.ok(Math.abs(e.spd-CHARS.ishihara.speed*.6)<1e-9);assert.equal(m.spd,CHARS.vdk.speed);run(s,ticks(2.5));assert.equal(e.spd,CHARS.ishihara.speed);
});
test('松本：音波は敵を貫通し、2人に当てると弾が半分戻る',()=>{const {s,p,e,f}=arena('matsumoto','ishihara');put(e,12,3.2);put(f,12,4.4);once(s,1,{fire:1,ay:3},12);assert.equal(6800-e.hp,1100);assert.equal(4600-f.hp,1100);assert.equal(p.charge,1);assert.ok(p.ammo>2.7);});
test('松本：均等配分は合計HPを変えず、割合をそろえ、範囲外は含まない',()=>{
 assert.deepEqual(sharePlan([{hp:4000,max:5000},{hp:1000,max:5000}]),[2500,2500]);const {s,p,e,m}=arena('matsumoto','ishihara','vdk');put(e,20,16);put(m,13,2,{hp:500});p.charge=5;const sum=p.hp+m.hp;once(s,1,{sup:2});assert.ok(Math.abs(p.hp+m.hp-sum)<1e-6);assert.ok(Math.abs(p.hp/5200-m.hp/4600)<1e-9);
 const x=arena('matsumoto');x.p.charge=5;x.m.hp=500;once(x.s,1,{sup:2});assert.equal(x.m.hp,500);});
test('松本：割り勘は近い味方だけを、最大HPまで回復する',()=>{const {s,p,e,m}=arena('matsumoto','ishihara','vdk');put(e,20,16);p.hp-=100;put(m,13,2,{hp:1000});once(s,1,{gad:1});assert.equal(p.hp,5200);assert.equal(m.hp,1700);});
test('セイラ：扇形の中の敵全員に当たり、背後と壁の向こうには当たらない',()=>{
 const {s,p,e,f}=arena('seira','ishihara');put(p,12,3);put(e,12.8,4.4);put(f,12,1.2);once(s,1,{fire:1,ay:2});assert.equal(6800-e.hp,1650);assert.equal(f.hp,4600);const x=arena('seira');put(x.p,9,5.6);put(x.e,9,7.5);once(x.s,1,{fire:1,ay:2});assert.equal(x.e.hp,6800);});
test('セイラ：必殺中は減ったHPに応じて速くなり、斬ると350回復、撃破で15%回復',()=>{const {s,p,e,f}=arena('seira','ishihara');put(p,12,3,{hp:CHARS.seira.hp/2,charge:4});once(s,1,{sup:2});step(s);assert.ok(Math.abs(p.spd-CHARS.seira.speed*1.125)<1e-6);const h=p.hp;put(f,12,3.8);once(s,1,{fire:1,ay:2});assert.equal(p.hp-h,350,'2人に当てても1回');
 e.hp=1;p.cool=0;p.rageUntil=0;const g=p.hp;once(s,1,{fire:1,ay:2});assert.equal(e.alive,false);assert.ok(Math.abs(p.hp-g-CHARS.seira.hp*.15)<1e-6);});
test('セイラ：踏み込みは進む方向へ2マス',()=>{const {s,p}=arena('seira');put(p,2,1);once(s,1,{gad:1,mx:1});const x=p.x;run(s,10);assert.ok(Math.abs(p.x-x-2)<.01);});
test('藤村：仮設壁は弾を止め、耐久2,400で壊れ、4秒で消える',()=>{
 const {s,p,e}=arena('fujimura','vdk');put(p,12,8);put(e,12,11);p.charge=5;once(s,1,{sup:1,ay:1.5});assert.equal(s.walls.length,1);const hp=p.hp;once(s,2,{fire:1,ay:-3},15);assert.equal(p.hp,hp);assert.equal(s.walls[0].hp,2400-480*3);once(s,2,{fire:1,ay:-3},15);assert.equal(s.walls.length,0);
 const x=arena('fujimura');put(x.p,12,8);put(x.e,20,16);x.p.charge=5;once(x.s,1,{sup:1,ay:1.5});run(x.s,ticks(4)-1);assert.equal(x.s.walls.length,1);run(x.s,1);assert.equal(x.s.walls.length,0);});
test('藤村：人・窓口・ベルに重なる場所や、通路をふさぐ場所には置けず、ゲージも減らない',()=>{
 const bad=(x,y,ax,ay)=>{const {s,p,e}=arena('fujimura');put(e,20,16);put(p,x,y,{charge:5});const ev=once(s,1,{sup:1,ax,ay});assert.equal(s.walls.length,0,`${x},${y}`);assert.equal(p.charge,5);assert.ok(ev.some(v=>v.type==='deny'));assert.ok(!eventsFor({...s,events:ev},1).some(v=>v.type==='deny'));};
 bad(4,12,0,-3);bad(12,2.5,0,2.5);bad(12,2,0,.4);});
test('藤村：迂回路の弾は壁で1回だけ跳ね返る',()=>{const {s,p,e}=arena('fujimura');put(p,9,4.6);put(e,9,1.5);once(s,1,{gad:1});assert.equal(p.boost,'bounce');const ev=once(s,1,{fire:1,ay:3},20);assert.ok(ev.some(v=>v.type==='bounce'));assert.equal(6800-e.hp>0||p.boost===null,true);assert.ok(e.hp<6800);assert.equal(p.boost,null);});
test('藤村：5マス以上離れた命中だけ15%増える',()=>{const hit=y=>{const {s,p,e}=arena('fujimura');put(p,1,1);put(e,1,1+y);once(s,1,{fire:1,ay:7},20);return 6800-e.hp;};assert.equal(hit(3),1300);assert.equal(hit(6.5),1495);});
test('馬は仮設壁を壊し、壁の写しが両軍に届く',()=>{const {s,p,e}=arena('fujimura','ishihara');put(p,12,8);put(e,12,11.2);p.charge=5;once(s,1,{sup:1,ay:1.5});assert.equal(viewFor(s,1,2).walls.length,1);e.charge=5;once(s,2,{sup:1,ay:-4},45);assert.equal(s.walls.length,0);assert.ok(wallsOf(s).length);});
