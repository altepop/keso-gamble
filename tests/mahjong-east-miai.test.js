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

test('a forced action never waits for the model',async()=>{
 const g=newEast(17),q=playEast(g).next().value;let calls=0;
 const cpu=createMiaiEastCpu(async()=>{calls++;throw Error('offline');});
 const forced={...q,options:{discard:[q.drawn],riichi:[],ankan:[],kakan:[],tsumo:null}};
 assert.deepEqual(await cpu(forced,g.current),{type:'discard',id:q.drawn});assert.equal(calls,0);
 await assert.rejects(cpu({...forced,options:{...forced.options,tsumo:{}}},g.current),/offline/);assert.equal(calls,1);
});

test('own discard reaches the river before the server answers, stays locked, and is undone on rejection',async()=>{
 const s=await createEastSession({seed:17,entry:100,chooseCpu:baselineEastCpu()});
 const session={...s.snapshot(),matchId:'sample'};
 let fail;
 const wallet={mahjongEastState:async()=>({session}),mahjongEastOperation:()=>new Promise((_,reject)=>{fail=reject;})};
 const ui=createMahjongPanel({wallet,context:()=>({live:true,owner:'a'}),render:()=>{}});
 const river=()=>ui.display().match(/mb-river pos-self"[^>]*>(.*?)<\/div>/)[1];
 const hand=()=>ui.display().match(/mahjong-hand">(.*?)<\/div>/s)[1].match(/class="tile/g).length;
 await ui.action('formal-refresh');
 assert.equal(river(),'');assert.equal(hand(),14);
 const move=ui.action('formal-move','0');
 assert.match(river(),/class="tile/);assert.equal(hand(),13);assert.match(ui.display(),/data-locked/);
 while(!fail)await new Promise(r=>setTimeout(r,0));
 fail(Object.assign(Error('stale'),{status:409}));await move;
 await ui.action('formal-refresh');
 assert.equal(river(),'');assert.equal(hand(),14);
});

test('the reply wait replaces the first thinking pause only within the same hand',async()=>{
 for(const [honba,thinking] of [[0,false],[1,true]]){
  const s=await createEastSession({seed:17,entry:100,chooseCpu:baselineEastCpu()});
  const session={...s.snapshot(),matchId:'sample'};
  const wallet={mahjongEastState:async()=>({session}),mahjongEastOperation:async op=>{
   const next=structuredClone({matchId:'sample',...await s.move(op)});
   assert.equal(next.frames[0].tile,undefined);
   for(const f of next.frames)f.view.honba=honba;
   await new Promise(r=>setTimeout(r,900));
   return {session:next};
  }};
  const ui=createMahjongPanel({wallet,context:()=>({live:true,owner:'a'}),render:()=>{}});
  await ui.action('formal-refresh');await ui.action('formal-move','0');
  assert.equal(/思考中/.test(ui.display()),thinking);
 }
});

test('a slow or failing reply keeps the table open and resends the identical move until it succeeds',async()=>{
 const s=await createEastSession({seed:17,entry:100,chooseCpu:baselineEastCpu()});
 const session={...s.snapshot(),matchId:'sample'},writes=[],screens=[];
 const wallet={mahjongEastState:async()=>({session}),mahjongEastOperation:async op=>{
  writes.push(structuredClone(op));
  if(writes.length===1)throw Error('timeout');
  if(writes.length===2)throw Object.assign(Error('AI'),{status:503});
  return {session:structuredClone({matchId:'sample',...await s.move(op)})};
 }};
 const ui=createMahjongPanel({wallet,context:()=>({live:true,owner:'a'}),render:()=>screens.push(ui.display())});
 await ui.action('formal-refresh');screens.length=0;
 await ui.action('formal-move','0');
 assert.equal(writes.length,3);assert.deepEqual(writes[1],writes[0]);assert.deepEqual(writes[2],writes[0]);
 assert.ok(screens.every(h=>/<east-board/.test(h)));
 assert.match(screens[0],/相手が考えています/);assert.match(screens[1],/自動で再確認中/);
 assert.doesNotMatch(ui.display(),/data-locked|同じ操作の結果を再確認/);
});

test('a definitive rejection is not resent and a long outage still offers the manual check',async()=>{
 const s=await createEastSession({seed:17,entry:100,chooseCpu:baselineEastCpu()});
 const session={...s.snapshot(),matchId:'sample'};
 for(const [status,count,text] of [[409,1,/状態を確認して再試行/],[503,4,/同じ操作の結果を再確認/]]){
  let n=0;
  const wallet={mahjongEastState:async()=>({session}),mahjongEastOperation:async()=>{n++;throw Object.assign(Error('x'),{status});}};
  const ui=createMahjongPanel({wallet,context:()=>({live:true,owner:'a'}),render:()=>{}});
  await ui.action('formal-refresh');await ui.action('formal-move','0');
  assert.equal(n,count);assert.match(ui.display(),text);
 }
});

test('a slow or stopped Miai uses up one bounded wait per move, then the built-in CPU finishes that move',async()=>{
 let now=0,calls=0,mode='slow';const waits=[];
 const cpu=createMiaiEastCpu(async(_input,left)=>{
  calls++;waits.push(left);
  if(mode==='slow'){now+=left;throw Object.assign(Error('t'),{name:'TimeoutError'});}
  throw Error('AI unavailable');
 },{budget:8000,clock:()=>now});
 const s=await createEastSession({seed:17,entry:100,chooseCpu:cpu});
 for(let i=0;i<6&&s.snapshot().status==='playing';i++){
  if(i===3)mode='down';
  const before=now,asked=calls,q=s.snapshot();
  cpu.begin();await s.move({sequence:q.seq,choice:0});
  assert.ok(now-before<=8000);assert.ok(calls-asked<=1);
 }
 assert.ok(calls>=3);assert.ok(waits.every(w=>w>0&&w<=8000));
});

test('while a reply is pending the player can leave the table and come back, but cannot play',async()=>{
 const s=await createEastSession({seed:17,entry:100,chooseCpu:baselineEastCpu()});
 const session={...s.snapshot(),matchId:'sample'};let reply,writes=0;
 const wallet={mahjongEastState:async()=>({session}),mahjongEastOperation:op=>{writes++;return new Promise(r=>{reply=async()=>r({session:structuredClone({matchId:'sample',...await s.move(op)})});});}};
 const ui=createMahjongPanel({wallet,context:()=>({live:true,owner:'a'}),render:()=>{}});
 await ui.action('formal-refresh');const move=ui.action('formal-move','0');
 while(!reply)await new Promise(r=>setTimeout(r,0));
 await ui.action('board-close');
 assert.doesNotMatch(ui.display(),/<east-board/);assert.match(ui.display(),/data-action="mahjong-board-open"[^>]*(?<!disabled)>対局を再開/);
 await ui.action('board-open');assert.match(ui.display(),/<east-board/);
 await ui.action('formal-tile','1');await ui.action('formal-move','1');assert.equal(writes,1);
 await reply();await move;assert.doesNotMatch(ui.display(),/data-locked/);
});

for(const [entry,label] of [[100,'東風 ・ 参加費 100 KP'],[1000000,'半荘 ・ 参加費 1,000,000 KP']]){
 test('table shows format and entry fee: '+label,async()=>{
  const s=await createEastSession({seed:17,entry,chooseCpu:baselineEastCpu()});
  const session={...s.snapshot(),matchId:'sample'};
  const ui=createMahjongPanel({wallet:{mahjongEastState:async()=>({session})},context:()=>({live:true,owner:'a'}),render:()=>{}});
  await ui.action('formal-refresh');
  assert.ok(ui.display().includes('class="table-name">'+label+'<'));
 });
}

test('auto win and the pace can be switched while a reply is awaited and while the others play',async()=>{
 const s=await createEastSession({seed:17,entry:100,chooseCpu:baselineEastCpu()});
 const session={...s.snapshot(),matchId:'sample'};
 let answer;
 const wallet={mahjongEastState:async()=>({session}),mahjongEastOperation:()=>new Promise(resolve=>{answer=resolve;})};
 const ui=createMahjongPanel({wallet,context:()=>({live:true,owner:'a'}),render:()=>{}});
 const on=()=>/data-n="win" aria-pressed="true"/.test(ui.display());
 await ui.action('formal-refresh');
 const move=ui.action('formal-move','0');
 assert.match(ui.display(),/data-locked/);
 await ui.action('board-auto','win');assert.equal(on(),true);
 await ui.action('board-speed');assert.match(ui.display(),/ゆっくり 1.8秒/);
 while(!answer)await new Promise(r=>setTimeout(r,0));
 answer({session:{matchId:'sample',...await s.move({sequence:0,choice:0})}});await move;
 assert.match(ui.display(),/data-pace="[1-9]/);assert.equal(on(),true);
 await ui.action('board-auto','win');assert.equal(on(),false);
 await ui.action('board-auto','constructor');assert.equal(on(),false);
});
