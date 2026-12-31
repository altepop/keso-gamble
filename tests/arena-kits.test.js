import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,step,viewFor,eventsFor,sharePlan,wallsOf} from '../arena/shared/sim.js';
import {CHARS,MAPS,CHAR_IDS,ticks} from '../arena/shared/config.js';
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

test('全員が攻撃・必殺・ガジェット・特性と説明を持ち、セイラはまだ出ない',()=>{assert.deepEqual(CHAR_IDS,['vdk','ishihara','chiba','matsumoto','fujimura','kobe','mechael','nagoya','sasaki']);for(const c of Object.values(CHARS))for(const k of ['attack','super','gadget','trait'])assert.ok(c[k].type&&c[k].name&&c[k].text,c.name+k);});
test('足の速さがキャラごとに効く',()=>{const {s,p,e}=arena('chiba','ishihara');put(p,2,1);put(e,2,17);run(s,30,{1:{...still,mx:1},2:{...still,mx:1}});assert.ok(Math.abs(p.x-2-CHARS.chiba.speed)<.01);assert.ok(e.x-2>CHARS.ishihara.speed&&e.x-2<CHARS.ishihara.speed*1.3);});
test('VDK：4秒だけダイヤに戻り、5連射と加速のあと2秒降格する',()=>{
 const {s,p,e}=arena('vdk');put(p,4,1,{charge:5});put(e,4,16);once(s,1,{sup:1,ax:3},7);assert.ok(Math.abs(p.x-6.4)<.01,'2.4マス踏み込む');assert.equal(p.charge,0);
 step(s);assert.ok(Math.abs(p.spd-CHARS.vdk.speed*1.15)<1e-9);const id=s.nextId;once(s,1,{fire:1,ax:5},16);assert.equal(s.shots.filter(b=>b.id>id).length,5);
 run(s,ticks(4)-24);step(s);assert.ok(Math.abs(p.spd-CHARS.vdk.speed*.85)<1e-9,'降格');run(s,ticks(2));assert.equal(p.spd,CHARS.vdk.speed);});
test('VDK：新規上場は弾を全部失ってHPを30%戻し、降格も消える。弾なしでは使えない',()=>{const {s,p}=arena('vdk');Object.assign(p,{hp:1000,ammo:2,slumpUntil:999});once(s,1,{gad:1});assert.equal(p.hp,1000+4600*.3);assert.ok(p.ammo<.1);step(s);assert.equal(p.spd,CHARS.vdk.speed);
 const x=arena('vdk');Object.assign(x.p,{hp:1000,ammo:.5});once(x.s,1,{gad:1});assert.equal(x.p.hp,1000);assert.equal(x.p.gadgetAt,0);});
test('VDK：0デスの間だけダメージが12%増える',()=>{const hit=d=>{const {s,p,e}=arena('vdk');p.stats.deaths=d;once(s,1,{fire:1,ay:3},20);return 6800-e.hp;};assert.equal(hit(0),538*3);assert.equal(hit(1),480*3);});
test('石原：一括処理は残り弾を全部使い、枚数が増える。弾1発では使えない',()=>{const {s,p,e}=arena('ishihara');put(e,20,16);once(s,1,{gad:1});step(s,{1:{...still,fire:1,ay:3}});assert.equal(s.shots.length,11);assert.ok(p.ammo<.05);assert.equal(p.boost,null);
 const x=arena('ishihara');x.p.ammo=1.5;once(x.s,1,{gad:1});assert.equal(x.p.boost,null);});
test('石原：走り続けると30%まで速くなり、6秒でBANされ、止まれば避けられる',()=>{
 const pace=(n,stop)=>{const {s,p}=arena('ishihara');put(p,12,8);let ban=0,top=0;for(let i=0;i<n;i++){const go=!stop||i%100<80;step(s,{1:{...still,mx:go?(i>>4&1?1:-1):0}});if(s.events.some(e=>e.type==='ban'))ban++;top=Math.max(top,p.spd);}return {ban,top,spd:p.spd};};
 const a=pace(100);assert.equal(a.ban,0);assert.ok(Math.abs(a.top-2.65*1.3)<1e-9);const b=pace(181);assert.equal(b.ban,1);assert.ok(Math.abs(b.spd-2.65*.55)<1e-9);assert.equal(pace(400,true).ban,0);
 const x=arena('ishihara');put(x.p,12,8,{slips:1});for(let i=0;i<120;i++)step(x.s,{1:{...still,mx:i>>4&1?1:-1}});assert.equal(x.p.spd,2.65,'伝票を持つと効かない');});
test('千葉：引退中は当たらず見えず何もできず、復帰で弾が1発戻る',()=>{const {s,p,e}=arena('chiba','vdk');p.ammo=0;once(s,1,{gad:1});const hp=p.hp;step(s,{2:{...still,fire:1,ay:-3}});assert.ok(viewFor(s,1,2).players.find(q=>q.id===1).hidden);assert.equal(viewFor(s,0,3).players.find(q=>q.id===1).hidden,undefined);
 const ev=run(s,ticks(1.2)-2,{1:{...still,fire:1,ay:3}});assert.equal(p.hp,hp);assert.equal(s.hazards.length,0);assert.ok(p.ammo>1.6);assert.ok(ev.some(v=>v.type==='back'));step(s);assert.equal(viewFor(s,1,2).players.find(q=>q.id===1).hidden,undefined);
 const x=arena('chiba');x.p.slips=1;once(x.s,1,{gad:1});assert.equal(x.p.awayUntil,0,'伝票を持って逃げられない');});
test('千葉：河が敵だけを遅くし、時間で消える',()=>{const {s,p,e,m}=arena('chiba','ishihara');put(e,12,4);once(s,1,{fire:1,ay:2},26);put(m,12.3,4);step(s);assert.ok(Math.abs(e.spd-CHARS.ishihara.speed*.6)<1e-9);assert.equal(m.spd,CHARS.vdk.speed);run(s,ticks(2.5));assert.equal(e.spd,CHARS.ishihara.speed);});
test('松本：音波は貫通し、3〜4.5マスで当てた相手だけ30%増える',()=>{const {s,p,e,f}=arena('matsumoto','ishihara');put(e,12,3.8);put(f,12,5.6);const ev=once(s,1,{fire:1,ay:3},20);assert.equal(6800-e.hp,1000);assert.equal(4600-f.hp,1300);assert.equal(p.charge,1);assert.equal(ev.filter(v=>v.sweet).length,1);});
test('松本：均等配分は合計HPを変えず、割合をそろえ、範囲外は含まない',()=>{
 assert.deepEqual(sharePlan([{hp:4000,max:5000},{hp:1000,max:5000}]),[2500,2500]);const {s,p,e,m}=arena('matsumoto','ishihara','vdk');put(e,20,16);put(m,13,2,{hp:500});p.charge=5;const sum=p.hp+m.hp;once(s,1,{sup:2});assert.ok(Math.abs(p.hp+m.hp-sum)<1e-6);assert.ok(Math.abs(p.hp/5200-m.hp/4600)<1e-9);
 const x=arena('matsumoto');x.p.charge=5;x.m.hp=500;once(x.s,1,{sup:2});assert.equal(x.m.hp,500);});
test('松本：近すぎる敵を3.6マスまで突き放す',()=>{const {s,p,e}=arena('matsumoto','vdk');put(e,12,3.4);once(s,1,{gad:1},8);assert.ok(Math.abs(dist(p,e)-3.6)<.05,String(dist(p,e)));assert.equal(e.hp,4400);assert.equal(p.charge,0);});
test('藤村：くにがまえは敵を閉じ込め、弾を止め、1辺ずつ壊せて、3.5秒で消える',()=>{
 const {s,p,e}=arena('fujimura','vdk');put(p,12,6);put(e,12,10);p.charge=5;once(s,1,{sup:1,ay:4});assert.equal(s.walls.length,4);assert.equal(p.charge,0);run(s,60,{2:{...still,mx:1}});assert.ok(e.x<13.7);assert.equal(viewFor(s,1,2).walls.length,4);
 const hp=p.hp;put(e,12,10);once(s,2,{fire:1,ay:-3},14);assert.equal(p.hp,hp);assert.equal(s.walls.length,4);e.stats.deaths=1;run(s,ticks(3.5)-74);assert.equal(s.walls.length,0);
 const x=arena('fujimura','vdk');put(x.p,12,6);put(x.e,12,10);x.p.charge=5;once(x.s,1,{sup:1,ay:4});for(let i=0;i<2;i++)once(x.s,2,{fire:1,ay:-3},14);assert.equal(x.s.walls.length,3);});
test('藤村：囲めない場所ではゲージが減らず、味方だけに知らせる',()=>{const {s,p,e}=arena('fujimura');put(e,20,16);put(p,12,1,{charge:5});const ev=once(s,1,{sup:1,ay:-.2});if(s.walls.length)assert.ok(s.walls.length>=2);else{assert.equal(p.charge,5);assert.ok(ev.some(v=>v.type==='deny'));assert.ok(!eventsFor({...s,events:ev},1).some(v=>v.type==='deny'));}
 for(let y=1;y<17;y+=1)for(let x=1;x<23;x+=2){const t=arena('fujimura');put(t.p,x,y,{charge:5});if(wallsOf(t.s).some(w=>x>w.x-.4&&x<w.x+w.w+.4&&y>w.y-.4&&y<w.y+w.h+.4))continue;once(t.s,1,{sup:1,ax:x<12?3:-3});for(const w of t.s.walls)for(const q of t.s.players)assert.ok(!(q.x>w.x-.34&&q.x<w.x+w.w+.34&&q.y>w.y&&q.y<w.y+w.h),`${x},${y}`);}});
test('藤村：3秒後に印へ帰り、伝票を持っていると帰れない',()=>{const {s,p}=arena('fujimura');put(p,2,1);once(s,1,{gad:1});assert.ok(viewFor(s,0,1).players[0].rt);assert.equal(viewFor(s,1,2).players.find(q=>q.id===1).rt,undefined);run(s,ticks(3)-1,{1:{...still,mx:1}});assert.ok(p.x>9);const ev=run(s,1);assert.ok(ev.some(v=>v.type==='home'));assert.deepEqual([p.x,p.y],[2,1]);
 const x=arena('fujimura');put(x.p,2,1);once(x.s,1,{gad:1});x.p.slips=1;run(x.s,ticks(3)+5,{1:{...still,mx:1}});assert.ok(x.p.x>9);assert.equal(x.p.home,null);});
test('藤村：4人揃うと速くなり、隠れた敵は数えない',()=>{const {s,p,e,m,f}=arena('fujimura');put(m,13,2);put(f,11,4);step(s);assert.ok(Math.abs(p.spd-CHARS.fujimura.speed*1.2)<1e-9);f.awayUntil=s.tick+10;step(s);assert.equal(p.spd,CHARS.fujimura.speed);});
test('倒れると技の途中の状態がすべて消える',()=>{const {s,p,e}=arena('fujimura','ishihara');p.home={x:2,y:1,at:s.tick+20};p.hp=1;once(s,2,{fire:1,ay:-3},10);assert.equal(p.alive,false);assert.equal(p.home,null);run(s,30);assert.equal(p.alive,false);});
test('神戸：2発が5マス先で交差し、手前では間を抜ける',()=>{const hit=y=>{const {s,p,e}=arena('kobe','ishihara');put(p,1,1);put(e,1,1+y);once(s,1,{fire:1,ay:7},25);return 6800-e.hp;};assert.equal(hit(2.5),0);assert.equal(hit(5),CHARS.kobe.attack.damage*2);});
test('神戸：ルーレットは四方へ撃ち、ゲージは増えない',()=>{const {s,p,e}=arena('kobe','vdk');put(p,12,8,{charge:5});put(e,12,10);once(s,1,{sup:1,ay:1},60);assert.ok(e.hp<4600);assert.equal(p.charge,0);assert.equal(p.spin,null);});
test('神戸：大盛りは2秒で40%回復し、その間は遅い。満タンなら使えない',()=>{const {s,p}=arena('kobe');p.hp=1000;p.combatAt=s.tick;once(s,1,{gad:1},2);assert.ok(Math.abs(p.spd-2.4*.6)<1e-9);p.combatAt=s.tick;run(s,60);assert.ok(Math.abs(p.hp-1000-CHARS.kobe.hp*.4)<1,String(p.hp));assert.equal(p.spd,2.4);
 const x=arena('kobe');once(x.s,1,{gad:1});assert.equal(x.p.gadgetAt,0);});
test('神戸：5マス以内の草むらの敵が見え、他のキャラには見えない',()=>{const seen=(c,d)=>{const {s,p,e}=arena(c,'vdk'),b=MAPS[s.mapId].bush[0];put(e,b.x+b.w/2,b.y+b.h/2);put(p,e.x+d,e.y);step(s);return !viewFor(s,0,1).players.find(q=>q.id===2).hidden;};assert.ok(seen('kobe',4.5));assert.ok(!seen('vdk',4.5));assert.ok(!seen('kobe',5.5));});
test('神戸：シュートが30%遠くへ飛ぶ',()=>{const far=c=>{const s=createMatch({seats:[{id:1,name:'甲',team:0,char:c},{id:2,name:'乙',team:1,char:'vdk'}],size:1,seed:3,mode:'ball'});s.hold=0;const [p,e]=s.players;put(e,1.5,31);put(p,10.5,8);s.ball={...s.ball,x:10.5,y:8,owner:1,last:1,team:0};for(const w of s.wood)w.hp=0;step(s,{1:{...still,fire:1,ax:-9}});return Math.hypot(s.ball.vx,s.ball.vy);};assert.ok(far('kobe')/far('vdk')>1.1);});
test('メカエル：札束は当たった所で破裂し、隣の敵も巻き込む',()=>{const {s,p,e,f}=arena('mechael','ishihara');put(f,12.9,4.3);once(s,1,{fire:1,ay:4},15);assert.equal(6800-e.hp,1150);assert.equal(4600-f.hp,1150);assert.equal(p.charge,1);});
test('メカエル：課金はHPを払ってゲージを増やし、満タンなら使えない',()=>{const {s,p}=arena('mechael');once(s,1,{gad:1});assert.equal(p.charge,2);assert.equal(p.hp,4800*.8);const x=arena('mechael');x.p.charge=5;once(x.s,1,{gad:1});assert.equal(x.p.hp,4800);});
test('メカエル：必殺は5つ破裂し、河を残さない',()=>{const {s,p,e}=arena('mechael','ishihara');p.charge=5;const ev=once(s,1,{sup:1,ay:2},50);assert.equal(ev.filter(v=>v.type==='boom').length,5);assert.equal(s.zones.length,0);assert.ok(e.hp<6800);});
test('メカエル：見えている時だけ、近くの敵が勝手に遅くなる',()=>{const {s,p,e}=arena('mechael','vdk'),b=MAPS[s.mapId].bush[0],slow=()=>{step(s);return e.spd<CHARS.vdk.speed;};put(p,12,8);put(e,12,10.5);assert.ok(slow());put(e,12,11.5);assert.ok(!slow());
 put(p,b.x+b.w/2,b.y+b.h/2,{revealUntil:0});put(e,p.x+2.5,p.y);assert.ok(!slow(),'隠れている居場所を速さで漏らさない');});
test('名古屋：突っ込んで煽り、1.5秒後に元の場所へ帰る',()=>{const {s,p,e}=arena('nagoya','ishihara');put(p,12,7,{charge:4});put(e,12,11);once(s,1,{sup:1,ay:4},14);assert.ok(p.y>10);assert.equal(6800-e.hp,800);step(s);assert.ok(Math.abs(e.spd-2.65*.6)<1e-9);run(s,60);assert.deepEqual([p.x,p.y],[12,7]);});
test('名古屋：温泉中は離れた敵に写らず20%回復し、撃つとばれる',()=>{const {s,p,e}=arena('nagoya','ishihara');put(e,12,9);p.hp=1000;p.combatAt=s.tick;const seen=()=>!viewFor(s,1,2).players.find(q=>q.id===1).hidden;assert.ok(seen());const ev=once(s,1,{gad:1});assert.ok(!seen());assert.ok(!eventsFor(s,1).some(v=>['gadget','heal'].includes(v.type)));p.combatAt=s.tick;run(s,60);assert.ok(Math.abs(p.hp-1000-CHARS.nagoya.hp*.2)<1,String(p.hp));
 const x=arena('nagoya','ishihara');put(x.e,12,9);once(x.s,1,{gad:1});once(x.s,1,{fire:1,ax:3},2);assert.ok(!viewFor(x.s,1,2).players.find(q=>q.id===1).hidden);});
test('名古屋：HPが半分以下の敵にだけ15%増える',()=>{const hit=hp=>{const {s,p,e}=arena('nagoya','ishihara');e.hp=hp;e.combatAt=s.tick;once(s,1,{fire:1,ay:2},12);return hp-e.hp;};const D=CHARS.nagoya.attack.damage;assert.equal(hit(6800)%D,0);assert.equal(hit(3400)%Math.round(D*1.15),0);assert.ok(hit(6800)>0);});
test('佐々木：4発の向きは毎回ばらけるが、範囲は出ない',()=>{const {s,p}=arena('sasaki');const angles=()=>{s.shots=[];p.cool=0;p.ammo=3;step(s,{1:{...still,fire:1,ay:5}});return s.shots.map(b=>Math.atan2(b.vy,b.vx)-Math.PI/2);},a=angles(),b=angles();assert.equal(a.length,4);assert.notDeepEqual(a,b);for(const x of [...a,...b])assert.ok(Math.abs(x)<=.95/2+1e-9);});
test('佐々木：戦車で敵とボールを飛ばす',()=>{const x=arena('sasaki','ishihara');put(x.p,12,6,{charge:5});put(x.e,12,8);once(x.s,1,{sup:1,ay:4},25);assert.equal(6800-x.e.hp,1100);assert.ok(x.e.y>9.5);assert.equal(x.p.dive,null);
 const s=createMatch({seats:[{id:1,name:'甲',team:0,char:'sasaki'},{id:2,name:'乙',team:1,char:'vdk'}],size:1,seed:3,mode:'ball'});s.hold=0;const [p,e]=s.players;put(p,10.5,5,{charge:5});put(e,1.5,31);Object.assign(s.ball,{x:10.5,y:6.5,vx:0,vy:0,owner:null,team:1,last:2});once(s,1,{sup:1,ay:4},4);assert.ok(s.ball.vy>7);assert.equal(s.ball.team,0);});
test('佐々木：幽閉中は動けず80%減り、寿司は戦闘中でも5秒ごとに6%回復する',()=>{const y=arena('sasaki','fujimura');put(y.p,12,13);put(y.e,12,16);once(y.s,1,{gad:1},2);const at=y.p.x;run(y.s,5,{1:{...still,mx:1}});assert.equal(y.p.x,at);once(y.s,2,{fire:1,ay:-3},12);assert.equal(CHARS.sasaki.hp-y.p.hp,260);
 const {s,p}=arena('sasaki');p.hp=3000;for(let i=0;i<151;i++){p.combatAt=s.tick;step(s);}assert.ok(Math.abs(p.hp-3000-CHARS.sasaki.hp*.06)<1,String(p.hp));});
