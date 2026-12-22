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
 assert.match(ui.display(),/formal-tile/);
 await ui.action('formal-tile','0');
 await ui.action('formal-tile','1');
 assert.equal(writes.length,0);
 assert.match(ui.display(),/aria-pressed="true"/);
 await ui.action('formal-tile','1');
 assert.equal(writes.length,1);
 assert.equal(writes[0].choice,1);
});

import {autoIndex,newControls,boardHtml} from '../js/mahjong-east/board.js';
test('assists never skip a win or an optional kan and only use supplied choices',()=>{
 const st=newControls();
 st.auto.noCall=true;st.auto.tsumogiri=true;
 const call={type:'call',options:{ron:true}};
 const list=[{type:'pass'},{type:'ron'}];
 assert.equal(autoIndex(call,list,st),-1);
 st.auto.win=true;
 assert.equal(autoIndex(call,list,st),1);
 call.options.ron=false;
 assert.equal(autoIndex(call,list,st),0);
 const q={type:'turn',drawn:2,seat:0,view:{riichi:[false]},options:{riichi:[],discard:[2],ankan:[1],kakan:[]}};
 assert.equal(autoIndex(q,[{type:'discard',id:2}],st),-1);
 q.options.ankan=[];
 assert.equal(autoIndex(q,[{type:'discard',id:2}],st),0);
 assert.equal(autoIndex(q,[],st),-1);
});

test('riichi selection restricts the hand to declaration choices',()=>{
 const game=newEast(17),q=playEast(game).next().value;
 q.options.riichi=[q.drawn];
 const st=newControls();st.riichiMode=true;
 const html=boardHtml(q,[{type:'discard',id:q.drawn},{type:'discard',id:q.drawn,riichi:true}],st,['a','b','c','d'],'test',true,false);
 assert.equal(html.match(/data-tile=/g).length,1);
 assert.match(html,/data-cmd="formal-tile" data-n="1"/);
});
test('discard is visible and locked while the server is thinking; no practice or duplicate move',async()=>{
 const table=await createEastSession({seed:17,entry:100,chooseCpu:baselineEastCpu()});
 const session={...table.snapshot(),matchId:'fixture'};
 const snapshot=JSON.stringify(session);
 let release,writes=0;
 const wallet={mahjongEastState:async()=>({session}),mahjongEastOperation:()=>{writes++;return new Promise(resolve=>{release=resolve;});}};
 const ui=createMahjongPanel({render(){},wallet,context:()=>({live:true,owner:'a'})});
 assert.doesNotMatch(ui.display(),/練習|mahjong-start/);
 await ui.action('start',100);
 await ui.action('formal-refresh');
 const i=session.choices.findIndex(a=>a.type==='discard'&&!a.riichi);
 const move=ui.action('formal-move',i);
 const html=ui.display();
 assert.match(html,/打牌を送信中/);
 assert.match(html,/data-pace="0".*data-locked/);
 assert.doesNotMatch(html,/class="decision"/);
 assert.equal(JSON.stringify(session),snapshot);
 await ui.action('formal-move',i);
 assert.equal(writes,1);
 release({session});await move;
 assert.doesNotMatch(ui.display(),/打牌を送信中/);
});
