import test from 'node:test';
import assert from 'node:assert/strict';
import {PACE,stops,Demo,DEMOS,demoName,handAt} from '../arena/shared/demo.js';
import {CHARS,CHAR_IDS,ticks} from '../arena/shared/config.js';
const ME=1,hits=(e,o={})=>e.filter(x=>x.type==='hit'&&x.by===ME&&Object.entries(o).every(([k,v])=>x[k]===v)),any=(e,type,id)=>e.some(x=>x.type===type&&(id===undefined||x.id===id));
/** お手本ごとの「技が決まった」条件。[出来事の一覧, 途中の写しの一覧] から確かめる。 */
const OK={
 vdk:{attack:e=>hits(e).length===6,super:e=>any(e,'super',ME)&&hits(e).length>=9,gadget:e=>any(e,'heal',ME),trait:e=>any(hits(e,{pop:1}),'hit')},
 ishihara:{attack:e=>hits(e).length===3&&any(e,'rise',ME),alt:e=>hits(e).length===2,super:(e,v)=>hits(e).length===1&&v.at(-1).foe[0].y>12.5,gadget:(e,v)=>hits(e).length===1&&v.at(-1).me.alt===1,trait:e=>hits(e).length===3&&any(e,'rise',ME)},
 chiba:{attack:(e,v)=>{const c=t=>hits(e.filter(x=>t(x.t))).length;return c(t=>t>=3.4)>=8&&c(t=>t<3)<5&&c(t=>t<3)>=1;},super:e=>hits(e).length===1,gadget:(e,v)=>any(e,'fire',10)&&v.every(x=>x.me.hp===CHARS.chiba.hp)&&any(e,'gadget',ME),trait:(e,v)=>hits(e).length>=6&&v.at(-1).me.hp>CHARS.chiba.hp*.5&&v.some(x=>x.foe[0].spd<CHARS.ishihara.speed*.7)},
 matsumoto:{attack:e=>hits(e).length>=2&&any(e,'heal',20),super:e=>any(e,'share',20)&&any(e,'share',21),gadget:(e,v)=>hits(e).length===1&&v.at(-1).gap>2,trait:e=>e.some(x=>x.type==='hit'&&x.id===ME&&x.far)},
 fujimura:{attack:(e,v)=>hits(e).length===2&&v.at(-1).plates===2,super:(e,v)=>hits(e).length===1&&v.some(x=>x.walls>=4),gadget:e=>hits(e).length===2&&any(e,'gadget',ME),trait:e=>any(e,'root',10)},
 kobe:{attack:e=>hits(e,{damage:CHARS.kobe.attack.damage}).length===1,curve:(e,v)=>hits(e).length===1&&v.some(x=>x.turn),super:e=>new Set(hits(e).map(x=>x.id)).size===2,gadget:(e,v)=>v.at(-1).me.hp>CHARS.kobe.hp*.7,trait:(e,v)=>!v[5].seen&&v.some(x=>x.seen&&x.t<3.2)&&hits(e).length===1},
 mechael:{attack:e=>hits(e).length===4,super:e=>new Set(hits(e).map(x=>x.id)).size===3,gadget:e=>e.some(x=>x.type==='boom'&&x.r===CHARS.mechael.gadget.radius)&&hits(e).length>=1,trait:(e,v)=>v.some(x=>x.foe[0].spd<CHARS.ishihara.speed*.9)},
 nagoya:{attack:e=>hits(e).length>=3,super:e=>any(e,'home',ME)&&new Set(hits(e).map(x=>x.id)).size===2,gadget:(e,v)=>v.at(-1).me.hp>CHARS.nagoya.hp*.65,trait:e=>any(e,'stun',10)},
 sasaki:{attack:e=>hits(e).length>=6,super:(e,v)=>hits(e).length===1&&v.at(-1).me.y>10.5,gadget:e=>any(e,'vent',ME)&&new Set(hits(e).map(x=>x.id)).size===2,trait:(e,v)=>v.some(x=>x.me.grit>600)&&hits(e).length>=1},
};
const run=(r,sec)=>{const e=[],v=[];for(let i=0;i<ticks(sec)-1;i++){const s=r.match,t=r.now/30;r.step();e.push(...s.events.map(x=>({...x,t})));
 if(s===r.match){const me=s.players.find(p=>p.id===ME),foe=s.players.filter(p=>p.team===1),last=r.sent.v;v.push({t,me:structuredClone(me),foe:foe.map(p=>({x:p.x,y:p.y,spd:p.spd,hp:p.hp})),gap:Math.hypot(me.x-foe[0].x,me.y-foe[0].y),plates:s.plates.length,walls:s.walls.length,turn:s.shots.some(b=>b.turn),seen:last?.players.find(p=>p.id===10)?.x!==undefined});}}return [e,v];};
const open=(char,key)=>{const r=new Demo('D');r.out=[];r.join(m=>{r.out.push(m.t);if(m.t==='snap')r.sent=structuredClone(m);if(m.t==='start')r.meta0=structuredClone(m);},{name:'甲',char,key,newToken:'a'});return r;};
test('お手本：全キャラに、攻撃・ウルト・ガジェット・特性がある',()=>{assert.deepEqual(Object.keys(DEMOS).sort(),[...CHAR_IDS].sort());for(const c of CHAR_IDS){for(const k of ['attack','super','gadget','trait',...(CHARS[c].alt?['alt']:[])])assert.ok(DEMOS[c][k],c+k);for(const k of Object.keys(DEMOS[c])){assert.ok(demoName(c,k));assert.ok(DEMOS[c][k].say.every(([t,x],i)=>t<DEMOS[c][k].time&&x&&(i||t===0)));assert.ok(OK[c][k],c+k+'の条件');}}});
for(const c of CHAR_IDS)for(const k of Object.keys(DEMOS[c]))test(`お手本：${CHARS[c].name}の${k}は、くり返しても毎回決まる`,()=>{const r=open(c,k),T=DEMOS[c][k].time;assert.deepEqual(r.meta0.meta.demo,{char:c,key:k});
 for(let n=0;n<2;n++){const [e,v]=run(r,T);assert.ok(v.every(x=>x.me.alive&&x.foe.every(f=>f.hp>0)),'だれも倒れない');assert.ok(OK[c][k](e,v),`${n+1}回目：`+JSON.stringify({hits:hits(e).map(x=>[x.id,x.damage,+x.t.toFixed(2)]),types:[...new Set(e.map(x=>x.type+':'+x.id))],me:[v.at(-1).me.x,v.at(-1).me.y,v.at(-1).me.hp],foe:v.at(-1).foe}));r.step();assert.equal(r.now,0);}
 assert.ok(!r.out.includes('end')&&r.out.filter(x=>x==='start').length===1);});
test('お手本：指は離す瞬間まで引いていて、知らない名前や操作は受け付けない',()=>{const d=DEMOS.vdk.attack;assert.equal(handAt(d,.1).pad,null);assert.equal(handAt(d,.95).pull,1);assert.equal(handAt(d,1.5).pad,null);assert.ok(handAt(DEMOS.vdk.gadget,1.15).tap);
 const r=open('vdk','attack'),m=r.me;r.receive(m,{t:'in',s:1,gad:1,mx:1});r.step();assert.equal(r.self().x,10.5);r.receive(m,{t:'pick',char:'constructor',key:'toString'});assert.equal(r.key,'attack');assert.equal(r.self().char,CHAR_IDS[0]);});
test('お手本：説明ごとに止まって、ゆっくり進み、止まる所を飛ばさない',()=>{for(const c of CHAR_IDS)for(const [k,d] of Object.entries(DEMOS[c])){const r=open(c,k),S=stops(d),first=r.match,at=new Set();let n=0,last=-1;
 while(r.match===first&&n<3000){r.tick();n++;if(r.match===first&&r.now===last&&r.wait)at.add(r.now);last=r.now;}
 const want=ticks(d.time)/PACE+S.reduce((a,x)=>a+ticks(x[1]),0);assert.equal(at.size,S.length,c+k);assert.ok(Math.abs(n-want)<12,`${c}${k} ${n} ${want}`);assert.ok(n/30<22,`${c}${k} ${n/30}秒`);}});
