import test from 'node:test';
import assert from 'node:assert/strict';
import {createHub} from '../hub.mjs';
import {createTracks} from '../tracks.mjs';
import {RULE_VERSION} from '../../../arena/shared/config.js';
import {Room} from '../../../arena/shared/room.js';
import {think} from '../../../arena/shared/cpu.js';
import {viewFor} from '../../../arena/shared/sim.js';

test('人が動かしたキャラだけ、動きを1行にまとめる。名前やIDは入らない',()=>{
 const rows=[],t=createTracks({save:r=>rows.push(r),today:()=>'2027-01-02'}),room=new Room('ABCDE',{seed:5,onDone:r=>t.finish(r,1,'win','hard')}),after=room.after.bind(room);room.after=()=>{after();t.watch(room);};
 const m=room.join(()=>{},{name:'ひみつの名前',newToken:'ひみつの札'});m.char='vdk';m.ready=true;room.start();room.take=()=>think(room.cpus[1]??=structuredClone(room.cpus[1000]),room.meta,viewFor(room.match,room.teamOf(m),1),1);
 for(let i=0;i<9000&&room.phase==='play';i++){m.queue=[];room.lastHuman=room.clock;room.tick();}
 assert.equal(rows.length,1);const r=rows[0],p=room.match.players.find(q=>q.id===1).stats;assert.equal(r.char,'vdk');assert.equal(r.v,RULE_VERSION);assert.equal(r.d,'2027-01-02');assert.equal(r.outcome,'win');
 assert.ok(r.shots>10&&r.landed>0&&r.landed<=r.shots,JSON.stringify(r));assert.ok(r.move>.5&&r.move<4.5,String(r.move));assert.ok(r.ahead>0&&r.ahead<1);assert.ok(r.near>0&&r.alive>.3&&r.alive<=1);assert.equal(r.kills,p.kills);assert.equal(r.damage,Math.round(p.damage));
 assert.ok(!/ひみつ|"id"|name|token/.test(JSON.stringify(r)));
});
test('端末で進めるCPU戦も、途中でやめた試合も残り、記録が壊れても試合は続く',async()=>{
 const play=async tracks=>{const hub=createHub({tracks}),got=[],ws={send:x=>got.push(JSON.parse(x)),close:()=>{},ready:()=>true,backlog:()=>0},c=hub.open(ws);
  c.receive(JSON.stringify({t:'solo',here:true,v:RULE_VERSION,mode:'ball',name:'a',trio:['nagoya','vdk','sasaki']}));c.receive(JSON.stringify({t:'go',i:0}));
  c.receive(JSON.stringify({t:'run',at:0,in:[[0,1,0,0,0,0,0],29]}));c.receive(JSON.stringify({t:'run',at:30,in:[[0,1,0,0,0,0,0],29]}));c.receive(JSON.stringify({t:'run',at:60,in:[[0,1,0,0,0,0,0],29]}));c.receive(JSON.stringify({t:'run',at:90,in:[[0,1,0,0,0,0,0],29]}));
  await new Promise(r=>setTimeout(r,150));const tick=[...hub.rooms.values()][0].match.tick;c.receive(JSON.stringify({t:'quit'}));await hub.close();return tick;};
 const rows=[];assert.ok(await play(createTracks({save:r=>rows.push(r)}))>100);assert.equal(rows.length,1);assert.equal(rows[0].char,'nagoya');assert.equal(rows[0].outcome,'quit');assert.ok(rows[0].move>0);
 const logs=[];assert.ok(await play(createTracks({save:()=>{throw Error('満杯');},log:(...a)=>logs.push(a.join(' '))}))>100);assert.match(logs.join(),/tracks failed finish 満杯/);
});
