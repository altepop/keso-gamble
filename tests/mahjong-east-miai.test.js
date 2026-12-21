import test from 'node:test';
import assert from 'node:assert/strict';
import {newEast,playEast} from '../js/mahjong-east/east.js';
import {tileToMjai} from '../js/mahjong-east/vendor/scripts/lib/modeb-mjai.mjs';
import {createMiaiEastCpu,decodeMiai} from '../services/valorant-results/src/mahjong-east-miai.js';
import {createEastSession,baselineEastCpu} from '../services/valorant-results/src/mahjong-east-session.js';
import {createMahjongPanel} from '../js/mahjong-east-panel.js';

test('Miai receives private MJAI only and cannot substitute an illegal tile',async()=>{
 const g=newEast(17),q=playEast(g).next().value;
 const move={actor:0,type:'dahai',pai:tileToMjai(q.drawn),tsumogiri:true};
 const cpu=createMiaiEastCpu(async ({seat,events})=>{
  assert.equal(seat,0);
  assert.ok(events[1].tehais.slice(1).every(h=>h.every(t=>t==='?')));
  return [{...move,actor:1},move];
 });
 assert.deepEqual(await cpu(q,g.current),{type:'discard',id:q.drawn});
 assert.throws(()=>decodeMiai(q,[{...move,actor:1}]));
 assert.deepEqual(decodeMiai({...q,options:{...q.options,riichi:[q.drawn]}},[{...move,type:'reach_dahai'}]),{type:'discard',id:q.drawn,riichi:true});
 await assert.rejects(createMiaiEastCpu(async()=>{throw Error('offline')})(q,g.current),/offline/);
});

test('formal hand requires a second tap on the same tile',async()=>{
 const s=await createEastSession({seed:17,entry:100,chooseCpu:baselineEastCpu()});
 const session={...s.snapshot(),matchId:'sample'},writes=[];
 const wallet={mahjongEastState:async()=>({session}),mahjongEastOperation:async op=>{writes.push(op);return {session}}};
 const ui=createMahjongPanel({wallet,context:()=>({live:true,owner:'a'}),render:()=>{}});
 await ui.action('formal-refresh');
 assert.match(ui.display(),/mahjong-formal-tile/);
 await ui.action('formal-tile','0');
 await ui.action('formal-tile','1');
 assert.equal(writes.length,0);
 assert.match(ui.display(),/aria-pressed="true"/);
 await ui.action('formal-tile','1');
 assert.equal(writes.length,1);
 assert.equal(writes[0].choice,1);
});
