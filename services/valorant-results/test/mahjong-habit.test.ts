import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {addMove,newStats} from '../src/mahjong-stats.ts';
import type {TableSession} from '../src/mahjong-news.ts';
import {MahjongEastMatch} from '../src/mahjong-east-match.js';
// @ts-expect-error Plain JavaScript as well.
import {baselineEastCpu,createEastSession} from '../src/mahjong-east-session.js';
// @ts-expect-error Plain JavaScript as well.
import {countHand} from '../src/mahjong-habits.js';
// @ts-expect-error Shared browser module.
import {readHabit,habitPost,HABIT_HANDS} from '../../../js/mahjong-east/habit.js';
// @ts-expect-error Shared browser module.
import {habitView} from '../../../js/mahjong-east/habit-view.js';
const guild='100000000000000001',user='200000000000000001';
// 1m..: tile id = kind*4. A hand of 14 with one lone honor (27) and a lone 9p.
const ids=(...k:number[])=>{const seen:Record<number,number>={};return k.map(x=>{const n=seen[x]??0;seen[x]=n+1;return x*4+n+(x<27&&x%9===4?1:0);});};
const view=(hand:number[],x:object={})=>({hand,melds:[[],[],[],[]],riichi:[false,false,false,false],discards:[[],[],[],[]],postRiichiSafe:[[],[],[],[]],doraIndicators:[9*4],...x});
const turn=(hand:number[],id:number,x:object={},riichi=false)=>({q:{type:'turn',options:{discard:hand,riichi:riichi?[id]:[]},view:view(hand,x)},a:{type:'discard',id,riichi}});
const hand=ids(0,1,2,5,6,7,12,13,14,18,19,20,27,17);
test('a hand is counted from the member\'s own choices: tenpai, riichi, early honors, pushing and calls',()=>{
 const honor=hand[12],nine=hand[13];
 let n=countHand([turn(hand,honor,{},true)]);
 assert.deepEqual([n.turns,n.advance,n.ready,n.readyTurn,n.canRiichi,n.riichi,n.honor,n.honorCut,n.threat],[1,1,1,1,1,1,1,1,0]);
 n=countHand([turn(hand,hand[0])]);assert.deepEqual([n.turns,n.advance,n.ready,n.honorCut],[1,0,0,0]);
 // Against a riichi: the 9p was discarded by that player, the honor was not.
 const danger={riichi:[false,true,false,false],discards:[[],[{id:17*4+3}],[],[]]};
 n=countHand([turn(hand,nine,danger),turn(hand,honor,danger)]);assert.deepEqual([n.turns,n.threat,n.push],[0,2,1]);
 n=countHand([turn(hand,honor,{riichi:[false,true,false,false]})]);assert.equal(n.threat,0,'with no safe tile there was nothing to choose');
 n=countHand([turn(hand,hand[0],{riichi:[true,true,false,false]})]);assert.deepEqual([n.turns,n.threat],[0,0],'after the own riichi nothing is counted');
 const call=(type:string,options:object={pon:[1,2]})=>({q:{type:'call',options,view:view(hand)},a:{type}});
 n=countHand([call('pass'),call('pon'),call('ron',{ron:{},pon:[1,2]})]);assert.deepEqual([n.chances,n.calls,n.called],[2,1,1]);
});
test('the table hands out one count per finished hand, and a replayed match gives the same ones',async()=>{
 const seed=createHash('sha256').update('habit').digest('hex'),s=await createEastSession({seed,entry:100,chooseCpu:baselineEastCpu()}),me=baselineEastCpu();
 let stats=newStats(1),hands=0,x:any,checkpoint:any,last:any;
 for(let i=0;;i++){
  x=s.snapshot();const ends=x.frames.filter((f:any)=>f.end).length;assert.equal(x.habits?.length??0,ends);
  hands+=ends;stats=addMove(stats,{...x,matchId:'m'} as unknown as TableSession,'m:'+i,5).stats;
  if(ends&&!checkpoint){checkpoint=s.exportCheckpoint();last=x;}
  if(x.status!=='playing')break;const d=me(structuredClone(x.request));
  await s.move({sequence:x.seq,choice:x.choices.findIndex((a:any)=>a.type===d.type&&a.id===d.id&&!!a.riichi===!!d.riichi&&a.kind===d.kind&&JSON.stringify(a.use)===JSON.stringify(d.use))});
 }
 assert.ok(hands>=4);assert.equal(stats.habit!.sums.hands,hands);assert.equal(stats.habit!.since,5);assert.equal(stats.habit!.sums.wins??0,stats.east.wins);assert.equal(stats.habit!.sums.dealt??0,stats.east.dealt);
 assert.ok(!Object.keys(stats.habit!.yaku).some(y=>y.endsWith('ドラ')));
 const again=await createEastSession({seed,entry:100,checkpoint,chooseCpu:baselineEastCpu()});assert.deepEqual(again.snapshot().habits,last.habits);
 assert.ok(!('habit' in addMove(newStats(1),{matchId:'m',status:'playing',entry:100,frames:x.frames} as unknown as TableSession,'k').stats),'an answer stored before this existed adds nothing');
});
const sums=(x:object={})=>({hands:60,wins:14,points:80000,dealt:6,turns:600,advance:560,ready:28,readyTurn:240,canRiichi:20,riichi:16,threat:60,push:12,chances:120,calls:12,called:10,honor:50,honorCut:40,dora:40,doraCut:6,...x});
const read=(x:object={})=>readHabit({since:0,sums:sums(x),yaku:{立直:9,平和:4}});
test('the same numbers always name the same style, and opposite players get opposite ones',()=>{
 assert.equal(read({riichi:20,push:40,dealt:12}).name,'全ツッパ型');assert.equal(read({riichi:4,push:1,dealt:2}).name,'鉄壁型');
 assert.match(read({called:36,calls:60}).name,/鳴き|仕掛け/);assert.equal(read({hands:HABIT_HANDS-1}).ready,false);assert.equal(readHabit(undefined),null);
 for(const v of Object.values(read({points:0,wins:0,ready:0,readyTurn:0,threat:0,push:0}).axes) as number[])assert.ok(v>=0&&v<=100&&Number.isInteger(v));
 const html=habitView({habit:{since:0,sums:sums(),yaku:{'<b>':1}}},(x:string)=>x.replaceAll('<','&lt;'));assert.match(html,/Discordに貼る/);assert.ok(!html.includes('<b><b>')&&html.includes('&lt;b>'));
 assert.doesNotMatch(habitView({habit:{since:0,sums:{hands:3},yaku:{}}},String),/Discordに貼る/);assert.match(habitView({},String),/あと10局[\s\S]*次の局から/);assert.match(habitView({habit:{since:0,sums:{hands:4},yaku:{}}},String),/あと6局/);const early=habitView({habit:{since:0,sums:{hands:12},yaku:{}}},String);assert.match(early,/仮の型[\s\S]*あと18局[\s\S]*Discordに貼る/);assert.doesNotMatch(early,/打牌のくせ|NaN/);assert.doesNotMatch(html,/仮/);assert.match(habitPost(read({hands:29})),/仮の型/);assert.doesNotMatch(habitPost(read({hands:30})),/仮/);assert.equal(habitView(null,String),'');
 assert.doesNotMatch(html+habitPost(read()),/NaN|undefined|KP/);
});
test('posting needs a named style, waits ten minutes, and gives the turn back when Discord is not set up',async()=>{
 const data=new Map<string,any>(),posts:string[]=[];
 const make=(webhook?:string)=>new MahjongEastMatch({id:guild+':'+user,storage:{get:async(k:string)=>data.get(k),put:async(k:string,v:unknown)=>{data.set(k,v);}}} as never,{KP_MAHJONG_EAST_MODE:'durable-live',KP_EARNINGS_WEBHOOK_URL:webhook,MAHJONG_EAST_MATCH:{idFromName:(x:string)=>x},
  DB:{prepare:(q:string)=>({bind:(...v:string[])=>({run:async()=>{if(q.includes('kp_posts'))posts.push(v.join('|'));return {meta:{changes:1}};},first:async()=>null,all:async()=>({results:[]})}),run:async()=>({meta:{changes:0}}),first:async()=>null,all:async()=>({results:[]})}),batch:async()=>[]}} as never);
 const ask=async(t:MahjongEastMatch)=>(await t.fetch(new Request('https://x.test/command',{method:'POST',body:JSON.stringify({owner:{guild,user},cmd:{action:'share',operationId:'share-op-0000000001'}})}))).status;
 const live=make('https://discord.com/api/webhooks/1/x');
 assert.equal(await ask(live),409);
 data.set('stats',{...newStats(1),habit:{since:0,sums:sums(),yaku:{}}});
 assert.equal(await ask(make()),503);assert.equal(await ask(live),200);assert.equal(posts.length,1);assert.match(posts[0],/打ち方は/);assert.equal(await ask(live),409);assert.equal(posts.length,1);
});
