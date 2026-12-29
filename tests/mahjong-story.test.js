import test from 'node:test';
import assert from 'node:assert/strict';
import {createEastSession,baselineEastCpu} from '../services/valorant-results/src/mahjong-east-session.js';
import {createDurableEast} from '../services/valorant-results/src/mahjong-east-durable.js';
import {createMahjongPanel} from '../js/mahjong-east-panel.js';
import {boardHtml,meldHtml,newControls} from '../js/mahjong-east/board.js';
const names=['あなた','西の人','向かい','隣'];
const pick=(s,me)=>{const d=me(structuredClone(s.request));return s.choices.findIndex(a=>a.type===d.type&&a.id===d.id&&!!a.riichi===!!d.riichi&&a.kind===d.kind&&JSON.stringify(a.use)===JSON.stringify(d.use));};

test('a called tile lies sideways towards the player it came from',()=>{
 const river=[0,1,2,3].map(()=>[{id:2,called:true},{id:3,called:false}]);
 const at=(from,extra={})=>[...meldHtml({type:'pon',from,tiles:[0,1,2],...extra},0,river).matchAll(/class="tile ?([^"]*)"/g)].map(x=>x[1].includes('sideways'));
 assert.deepEqual(at(3),[true,false,false],'the player before: left');
 assert.deepEqual(at(2),[false,true,false],'opposite: middle');
 assert.deepEqual(at(1),[false,false,true],'the player after: right');
 // An added fourth tile is stacked on the called one; an open quad taken in one go is not.
 assert.match(meldHtml({type:'minkan',from:3,tiles:[0,1,2,3]},0,river),/^<span class="meld"><span class="mb-stack">/);
 assert.doesNotMatch(meldHtml({type:'minkan',from:3,tiles:[0,1,3,2]},0,river),/mb-stack/);
 assert.equal(meldHtml({type:'ankan',from:0,tiles:[0,1,2,3]},0,river).match(/tile back/g).length,2);
});

test('every call by the others and every end of a hand is a moment of its own, without hidden tiles',async()=>{
 const me=baselineEastCpu();let calls=0,ends=0;
 for(const seed of [17,29,31,44]){
  const s=await createEastSession({seed,entry:100,chooseCpu:baselineEastCpu()});
  for(let now=s.snapshot();;now=s.snapshot()){
   for(const f of now.frames){
    assert.deepEqual(Object.keys(f.view).sort(),['dealer','discards','doraIndicators','furiten','hand','honba','kyotaku','melds','riichi','round','scores','seat','wallLeft']);
    assert.equal(f.view.seat,0);
    if(f.end){
     ends++;assert.equal(f.end.number,f.number);assert.equal(f.act,f.end.tenpai?'流局':f.end.tsumo?'ツモ':'ロン');
     if(f.act==='ロン'){assert.equal(f.view.discards[f.source].at(-1).id,f.target,'the winning tile is still on the table');assert.equal(f.source,f.end.loser);}
    }else if(f.act){
     calls++;assert.ok(f.from>0);const m=f.view.melds[f.from].at(-1);
     if(f.source!=null){assert.ok(m.tiles.includes(f.target));assert.ok(f.view.discards[f.source].some(d=>d.id===f.target&&d.called));
      const html=boardHtml(f,[],newControls(),names,'',true,false);
      assert.match(html,new RegExp(names[f.from]+'　'+f.act));assert.ok(html.includes('（'+names[f.source]+'から）'));assert.match(html,/ taken/);}
    }
   }
   if(now.status!=='playing'){assert.equal(ends>0,true);break;}
   await s.move({sequence:now.seq,choice:pick(now,me)});
  }
 }
 assert.ok(calls>0&&ends>=16,calls+'/'+ends);
});

function table(chooseCpu){
 const rows=new Map(),owner={guild:'100000000000000001',user:'200000000000000001'};
 const match=createDurableEast({chooseCpu,storage:{get:async k=>structuredClone(rows.get(k)),put:async(k,v)=>{rows.set(k,structuredClone(v));}},
  escrow:{start:async()=>({status:'open'}),settle:async(_,x)=>({status:'settled',payout:x.session.snapshot().settlement.payout})}});
 return {match,owner,open:()=>match.start(owner,{operationId:'start-0000000000000001',entry:100,terms:'east-miai-v3'})};
}

test('the table can be followed while the others still think, and adds up to the stored answer',async()=>{
 const base=baselineEastCpu();let slow=0;
 const {match,owner,open}=table(async q=>{if(slow)await new Promise(r=>setTimeout(r,slow));return base(q);});
 const first=await open();slow=25;
 const command={operationId:'move-00000000000000001',matchId:first.matchId,sequence:first.seq,choice:0};
 const got=[];let partial=0,answered=false;
 // The watcher may even arrive before the move itself.
 let next=match.watch(owner,{...command,have:0});
 const done=match.move(owner,command).then(x=>{answered=true;return x;});
 for(let n=0;n<50;n++){
  const news=await next;got.push(...news.frames);
  if(news.frames.length&&!answered)partial++;
  if(news.done)break;
  next=match.watch(owner,{...command,have:got.length});
 }
 const answer=await done;
 assert.ok(partial>0,'something was visible before the answer');
 assert.deepEqual(got,answer.frames.slice(0,got.length));
 assert.deepEqual(await match.watch(owner,{...command,have:answer.frames.length}),{frames:[],done:true});
 // Another owner, another match and an idle table learn nothing.
 for(const [who,x] of [[{...owner,user:'200000000000000002'},{}],[owner,{matchId:'f'.repeat(64)}],[owner,{sequence:command.sequence+1}]])
  assert.deepEqual(await match.watch(who,{...command,have:0,...x},5),{frames:[],done:false});
});

test('the page plays the news once: nothing twice, nothing missing, and a replayed move replaces it',async()=>{
 for(const replayed of [false,true]){
  const s=await createEastSession({seed:17,entry:100,chooseCpu:baselineEastCpu()}),session={...s.snapshot(),matchId:'m'};
  const all=structuredClone((await s.move({sequence:session.seq,choice:0})));
  const shown=[];let release,sent=0;
  const early=structuredClone(all.frames.slice(0,2));if(replayed)early[1].tile=(early[1].tile+4)%136;
  const ui=createMahjongPanel({context:()=>({live:true,owner:'a'}),render:()=>{},wallet:{
   mahjongEastState:async()=>({session}),mahjongEastOperation:()=>new Promise(r=>{release=()=>r({session:{matchId:'m',...structuredClone(all)}});}),
   mahjongEastWatch:async(id,seq,have)=>{assert.deepEqual([id,seq],['m',session.seq]);if(sent++)return new Promise(()=>{});assert.equal(have,0);return {frames:early,done:false};}}});
  const label=()=>/throw-label[^>]*>(.*?)<\/span>(?:<|$)/s.exec(ui.display())?.[1]??'';
  const note=()=>{const h=ui.display();const m=/data-pace="(\d+)"/.exec(h);if(+m?.[1])shown.push(/throw-label">([^<]*)/.exec(h)[1]);return +m?.[1]>0;};
  await ui.action('formal-refresh');
  const move=ui.action('formal-move','0');
  await new Promise(r=>setTimeout(r,10));
  while(note())await ui.action('board-tick');
  assert.equal(shown.length,2);assert.match(ui.display(),/data-locked/);assert.match(label(),/相手が考えています/);
  release();await move;
  while(note())await ui.action('board-tick');
  assert.equal(shown.length,replayed?2+all.frames.length:all.frames.length);
  assert.doesNotMatch(ui.display(),/data-locked/);
 }
});
