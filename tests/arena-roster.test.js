import test from 'node:test';
import assert from 'node:assert/strict';
import {STARTERS,STEPS,costOf,isFirst,ROAD,EARN,SPIN,PRIZES,prizeOf,spin,canRecruit,readRoster,aimAt,recruit,applyScout,cleanOpen} from '../arena/shared/roster.js';
import {CHAR_IDS} from '../arena/shared/config.js';
import {Duel} from '../arena/shared/duel.js';
import {readBook} from '../arena/shared/trophies.js';

test('最初はVDK・佐々木・松本だけで、全員に解放の道がある',()=>{const r=readRoster(null,readBook(null));assert.deepEqual(r.open,['vdk','sasaki','matsumoto']);assert.equal(r.goal,'ishihara');assert.equal(r.pt,0);assert.deepEqual([...ROAD].sort(),[...CHAR_IDS].sort());assert.equal(STEPS.length,CHAR_IDS.length-STARTERS.length);});
test('最初の1人は無料。2人目からは誰でも同じ点で、仲間の人数だけで上がる',()=>{let r={...readRoster(null),pass:true};for(const n of STEPS){for(const id of CHAR_IDS)assert.equal(costOf(aimAt(r,id)),n);r=recruit({...r,pt:n});assert.equal(r.pt,0);}assert.equal(r.goal,null);});
test('勝てば30、負けても10コインで、途中でやめると進まない。点は勝手に増えない',()=>{const r=readRoster({});for(const [k,n] of Object.entries(EARN)){const x=applyScout(r,k).roster;assert.equal(x.coin,n);assert.equal(x.pt,0);}assert.equal(EARN.lose,10);assert.equal(EARN.quit,0);});
test('ルーレットは30コインで1回。確率は合計100%で、決めたとおりに出る',()=>{assert.equal(PRIZES.reduce((n,p)=>n+p[1],0),100);let at=0;for(const [n,p] of PRIZES){assert.equal(prizeOf(at/100+1e-9),n);at+=p;assert.equal(prizeOf(at/100-1e-9),n);}const r={...readRoster(null),coin:SPIN+5,pt:2},x=spin(r,.6);assert.deepEqual([x.won,x.roster.coin,x.roster.pt],[2,5,4]);assert.deepEqual(spin(x.roster,.6),{roster:x.roster,won:0},'足りなければ減らない');});
test('ねらう人は変えられて、点は減らない。勝手に仲間にもしない',()=>{const r={open:[...STARTERS,'nagoya'],goal:'kobe',pt:14},q=aimAt(r,'chiba');assert.equal(q.goal,'chiba');assert.equal(q.pt,14);assert.ok(!q.open.includes('chiba'));assert.equal(recruit(q).pt,4);assert.equal(aimAt(r,'vdk'),r);assert.equal(aimAt(r,'nobody'),r);const few={...r,pt:5};assert.equal(recruit(few),few);});
test('全員そろうまで続き、そろったら回せない',()=>{let r=readRoster(null),n=0;while(r.goal){r=applyScout(r,'win').roster;r=spin(r,(n*.37)%1).roster;while(canRecruit(r))r=recruit(r);n++;assert.ok(n<200);}assert.equal(r.open.length,CHAR_IDS.length);const full={...r,coin:99};assert.equal(spin(full,0).won,0);assert.equal(applyScout(full,'win').change,null);});
test('前から遊んでいた人は、使ったキャラを失わない。保存ができた後は記録に左右されない',()=>{const book=readBook({kobe:{n:4,best:4,win:1}});assert.ok(readRoster(null,book).open.includes('kobe'));assert.ok(!readRoster({open:['vdk']},book).open.includes('kobe'));});
test('壊れた保存でも最初の3人は使え、知らないキャラは消さない',()=>{for(const raw of [[],'x',5,{open:'x',pt:-4,goal:'zzz'},{open:[null,3],pt:1.5}]){const r=readRoster(raw);assert.deepEqual(r.open,STARTERS);assert.equal(r.pt,0);assert.equal(r.goal,'ishihara');}assert.ok(readRoster({open:['seira']}).open.includes('seira'));});
test('連れて行く3人は仲間だけになる',()=>{assert.deepEqual(cleanOpen(['kobe','vdk','ishihara'],STARTERS),['vdk','sasaki','matsumoto']);assert.deepEqual(cleanOpen(['kobe','sasaki','vdk'],[...STARTERS,'kobe']),['kobe','sasaki','vdk']);});
test('最初の1人は、負けても1試合終えれば好きな人を選べる。途中でやめると選べない',()=>{const r=readRoster(null);assert.equal(applyScout(r,'quit').change,null);const {roster,change}=applyScout(r,'lose');assert.equal(change.choose,true);assert.equal(recruit(r),r,'1試合やる前は選べない');assert.deepEqual(roster.open,STARTERS,'勝手に決めない');
 for(const id of CHAR_IDS.filter(id=>!STARTERS.includes(id))){const q=recruit(aimAt(roster,id));assert.ok(q.open.includes(id));assert.equal(q.pt,0);assert.equal(applyScout(q,'win').change.choose,false);}});
test('CPUの組は全キャラから選ばれる',()=>{const seen=new Set();for(let i=0;i<120;i++){const d=new Duel('C',{seed:i*97+1,humans:1});d.join(()=>{},{name:'g',trio:STARTERS});for(const id of d.sides[1].trio)seen.add(id);}assert.equal(seen.size,CHAR_IDS.length);});
