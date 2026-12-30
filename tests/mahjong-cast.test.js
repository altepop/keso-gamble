import test from 'node:test';
import assert from 'node:assert/strict';
import {TAUNTS,taunt,endTaunt,topTaunt,clipOf} from '../js/mahjong-east/taunts.js';
import {resultKeys} from '../js/mahjong-east/voices.js';
import {clips} from '../js/mahjong-east/voice-index.js';
import {newEast,playEast} from '../js/mahjong-east/east.js';
import {playRound} from '../js/mahjong-east/vendor/src/modeb/game.js';
import {CAST,decodeCast,createMiaiEastCpu,settlesLow,styleFor} from '../services/valorant-results/src/mahjong-east-miai.js';
import {createEastSession,baselineEastCpu} from '../services/valorant-results/src/mahjong-east-session.js';
import {tileToMjai} from '../js/mahjong-east/vendor/scripts/lib/modeb-mjai.mjs';
test('three opponents have twenty different short lines each',()=>{
 const all=TAUNTS.slice(1).map(t=>Object.values(t).flat());
 assert.deepEqual(all.map(x=>x.length),[20,20,20]);assert.equal(new Set(all.flat()).size,60);
 for(const line of all.flat())assert.ok(line.length<=22&&!/[<>&"]/.test(line),line);
});
test('a moment keeps its line through redraws, and none repeats until the others were said',()=>{
 const st={},seen=[];
 for(let i=0;i<5;i++){const x=taunt(st,2,'riichi',i*37);assert.equal(taunt(st,2,'riichi',i*37),x);seen.push(x);}
 assert.equal(new Set(seen).size,5);assert.ok(taunt(st,2,'riichi',999));assert.equal(taunt(st,0,'riichi',1),'');
});
test('the right one speaks: the winner, whoever paid the member, or the one that finished first',()=>{
 const r={number:3,winner:2,loser:0,delta:[-8000,0,8000,0]},who=(x,...a)=>endTaunt({},{...r,...x},...a),from=(s,k,x)=>{assert.equal(x.seat,s);assert.ok(TAUNTS[s][k].includes(x.line),k);};
 from(2,'ron',who({}));from(2,'win',who({loser:null}));from(2,'win',who({loser:1}));from(3,'lost',who({winner:0,loser:3}));from(1,'lost',who({winner:0,loser:null}));
 from(1,'top',topTaunt({},[20000,40000,25000,15000]));assert.equal(topTaunt({},[40000,20000,25000,15000]),null);assert.equal(who({tenpai:[true,false,false,false]}),null);
});
const reply=req=>{const pon=req.options.pon;return {pass:{type:'none'},pon:{type:'pon',actor:req.seat,target:req.from,pai:tileToMjai(req.tile),consumed:pon.map(tileToMjai)}};};
test('only the caller takes a close call, never against a win, and plain answers still work',()=>{
 const g=newEast(17);let q=null;
 const it=playEast(g);let s=it.next();
 for(let i=0;i<4000&&!s.done&&!q;i++){const x=s.value;if(x.type==='call'&&x.options.pon&&!x.options.ron){q=x;break;}s=it.next(x.type==='call'?{type:'pass'}:x.type==='draw'?{type:'noten'}:{type:'discard',id:x.drawn??x.options.discard[0]});}
 assert.ok(q);const {pass,pon}=reply(q),near=[{mjai:pass,p:.9},{mjai:pon,p:.05}],far=[{mjai:pass,p:.9},{mjai:pon,p:.005}];
 assert.equal(decodeCast(q,near,CAST[3]).type,'pon');assert.equal(decodeCast(q,far,CAST[3]).type,'pass');
 assert.equal(decodeCast(q,near,CAST[1]).type,'pass');assert.equal(decodeCast(q,near,null).type,'pass');
 assert.equal(decodeCast(q,[pass,pon],CAST[3]).type,'pass','a service without likelihoods plays its own best move');
});
test('a match begun before the characters keeps the opponents it started with',async()=>{
 const casts=[],base=baselineEastCpu(),cpu=(q,round,cast)=>{casts.push(cast);return base(q);};
 const seed='ab'.repeat(32),s=await createEastSession({seed,entry:100,chooseCpu:cpu});
 for(let i=0;i<3;i++){const x=s.snapshot();await s.move({sequence:x.seq,choice:0});}
 assert.deepEqual([...new Set(casts)],[2]);const now=s.exportCheckpoint();assert.equal(now.castVersion,2);
 const {castVersion:_,...before}=now;casts.length=0;
 const old=await createEastSession({seed,entry:100,checkpoint:before,chooseCpu:cpu});const x=old.snapshot();await old.move({sequence:x.seq,choice:0});
 assert.deepEqual([...new Set(casts)],[0]);assert.equal(old.exportCheckpoint().castVersion,0);
 await assert.rejects(createEastSession({seed,entry:100,checkpoint:{...now,castVersion:3},chooseCpu:cpu}),/cast version/);
});
test('the service is asked for the character only in matches that have them',async()=>{
 const g=newEast(17),q=playEast(g).next().value,asked=[];
 const cpu=createMiaiEastCpu(async x=>{asked.push(x);return [{actor:0,type:'dahai',pai:tileToMjai(q.drawn),tsumogiri:true}];});
 await cpu(q,g.current);assert.deepEqual(Object.keys(asked[0]).sort(),['events','seat']);
 await cpu(q,g.current,1);assert.equal(asked[1].bot,undefined,'the member has no character');
 assert.deepEqual(CAST.slice(1).map(x=>x.bot),['B','A','B']);
});
test('the voice says the line on the screen, and an opponent without recordings stays silent',()=>{
 for(const [kind,lines] of Object.entries(TAUNTS[2]))lines.forEach((line,i)=>{assert.equal(clipOf(2,line),kind+'-'+i);assert.ok(clips[2][kind+'-'+i],kind+i);});
 const r={number:3,round:0,winner:2,loser:0,tsumo:false,honba:0,delta:[-3900,0,3900,0]},said=endTaunt({},r);
 assert.deepEqual(resultKeys(r,said),['ron','pause','3900','pause',[2,said.clip]]);
 const beaten={...r,winner:0,loser:2,delta:[3900,0,-3900,0]},lost=endTaunt({},beaten);
 assert.deepEqual(resultKeys(beaten,lost),['ron','pause','3900','pause',[2,lost.clip]]);assert.match(lost.clip,/^lost/);
 const other={...r,winner:1,delta:[-3900,3900,0,0]};assert.deepEqual(resultKeys(other,endTaunt({},other)),['ron','pause','3900']);
});

test('in the last hand nobody behind settles for third, and first place is played for',()=>{
 const view=(x={})=>({round:7,lastRound:7,dealer:3,scores:[40000,30000,16000,14000],riichi:[false,false,false,false],kyotaku:0,...x});
 const ron=(total,x,seat=2,from=1)=>({type:'call',seat,from,options:{ron:{total,points:{}}},view:view(x)});
 assert.equal(settlesLow(ron(1300)),true,'third stays third');assert.equal(settlesLow(ron(8000)),false,'30,000 against 24,000 the other way round is second');
 assert.equal(settlesLow(ron(1300,{dealer:2})),false,'a dealer goes on');assert.equal(settlesLow(ron(1300,{riichi:[false,false,true,false]})),false,'declared riichi');
 assert.equal(settlesLow(ron(1300,{round:6})),false);assert.equal(settlesLow(ron(1300,{round:3,lastRound:undefined})),true,'東4局 of a short match');assert.equal(settlesLow(ron(1300,{round:3})),false,'東4局 of a hanchan');
 assert.equal(settlesLow(ron(1000,{scores:[40000,17000,16500,26500]},2,1)),true,'the sticks and the points together still leave third');
 assert.equal(settlesLow(ron(1000,{scores:[40000,27000,24500,8500],kyotaku:2},2,1)),false,'riichi sticks count');
 const tsumo=(points,x)=>({type:'turn',seat:2,options:{tsumo:{total:0,points}},view:view(x)});
 assert.equal(settlesLow(tsumo({fromDealer:500,fromOthers:300})),true);assert.equal(settlesLow(tsumo({fromDealer:4000,fromOthers:2000},{scores:[40000,22000,20000,18000]})),false);
 assert.equal(settlesLow({type:'call',seat:2,from:1,options:{pon:[1,2]},view:view()}),false);
 const q=(seat,x)=>({seat,view:view(x)});
 assert.deepEqual(styleFor(q(3),2),{bot:'A'});assert.deepEqual(styleFor(q(1),2),{bot:'A'});assert.equal(styleFor(q(3),1),CAST[3],'matches begun earlier');assert.equal(styleFor(q(3,{round:6}),2),CAST[3]);
 assert.equal(styleFor(q(1,{scores:[20000,40000,20000,20000]}),2),CAST[1],'the leader plays on as before');assert.equal(styleFor(q(0),2),null);
});
test('a win that is passed up becomes a pass or a discard, and the model is told how long the match is',async()=>{
 const g=newEast(17),asked=[];g.round=3;g.scores=[40000,30000,16000,14000];
 const it=playRound(g);let s=it.next(),call=null,own=null;
 for(let i=0;i<4000&&!s.done&&!(call&&own);i++){const x=s.value;
  if(x.seat===2&&x.type==='call'&&!call){call=structuredClone(x);const round=g.current;await check(call,round);}
  if(x.seat===2&&x.type==='turn'&&!own&&x.drawn!=null){own=structuredClone(x);await check(own,g.current);}
  s=it.next(x.type==='call'?{type:'pass'}:x.type==='draw'?{type:'noten'}:{type:'discard',id:x.drawn??x.options.discard[0]});}
 assert.ok(call&&own);
 async function check(q,round){
  const turn=q.type==='turn',win={total:1300,points:{fromDealer:700,fromOthers:400}};
  if(turn)q.options.tsumo=win;else q.options.ron=win;
  const other=turn?{type:'dahai',actor:2,pai:tileToMjai(q.drawn),tsumogiri:true}:{type:'none'};
  const cpu=createMiaiEastCpu(async x=>{asked.push(x);return [{mjai:{type:'hora',actor:2,target:turn?2:q.from},p:.99},{mjai:other,p:.01}].map(m=>x.detail?m:m.mjai);});
  assert.equal((await cpu(q,round,1)).type,turn?'tsumo':'ron');assert.equal('hanchan' in asked.at(-1),false,'matches begun earlier ask as before');
  assert.equal((await cpu(q,round,2)).type,turn?'discard':'pass');assert.deepEqual([asked.at(-1).hanchan,asked.at(-1).bot],[false,'A']);
  q.view.lastRound=7;assert.equal((await cpu(q,round,2)).type,turn?'tsumo':'ron','東4局 of a hanchan is not the last');assert.deepEqual([asked.at(-1).hanchan,asked.at(-1).bot],[true,'A']);
 }
});
