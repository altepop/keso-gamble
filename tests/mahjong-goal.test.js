import test from 'node:test';
import assert from 'node:assert/strict';
import {createEastSession,baselineEastCpu} from '../services/valorant-results/src/mahjong-east-session.js';
import {afterWin,goalOf,goalText,rankIn} from '../js/mahjong-east/goal.js';
import {boardHtml,newControls} from '../js/mahjong-east/board.js';
import {createMahjongPanel} from '../js/mahjong-east-panel.js';
import {statsView} from '../js/mahjong-east/stats-view.js';
const names=['あなた','甲','乙','丙'];
const view=(scores,x={})=>({round:3,dealer:3,honba:0,kyotaku:0,scores,...x});
test('the payments behind the goal are the engine\'s own',async()=>{
 let seen=0;const kinds=new Set();
 for(let seed=1;seed<=24;seed++){
  const s=await createEastSession({seed,entry:100,chooseCpu:baselineEastCpu()}),me=baselineEastCpu();
  for(let x=s.snapshot();;x=s.snapshot()){
   for(const {end:e,view:v} of x.frames.filter(f=>f.end&&f.end.winner===0&&!f.end.pao&&!f.end.yakuman)){
    const raw=e.fu*2**(e.han+2),base=e.han>=11?6000:e.han>=8?4000:e.han>=6?3000:e.han>=5||raw>=1920?2000:raw;
    // The view keeps an unanswered riichi stick on neither side, so compare the change of points.
    const after=afterWin({...v,kyotaku:0,honba:e.honba},base,e.tsumo?null:e.loser),sticks=e.delta.reduce((a,b)=>a+b,0);
    assert.deepEqual(after.map((n,i)=>n-v.scores[i]+(i?0:sticks)),e.delta);seen++;kinds.add((e.tsumo?'t':'r')+(v.dealer===0?'d':'c'));
   }
   if(x.status!=='playing')break;
   const d=me(structuredClone(x.request));
   await s.move({sequence:x.seq,choice:x.choices.findIndex(a=>a.type===d.type&&a.id===d.id&&!!a.riichi===!!d.riichi&&a.kind===d.kind&&JSON.stringify(a.use)===JSON.stringify(d.use))});
  }
 }
 assert.ok(seen>15&&kinds.size===4,seen+' '+[...kinds]);
});
test('the goal names the smallest hand that is enough, for every way to win',()=>{
 // 8,000 behind: a mangan from anyone, a direct 5,200, or a tsumo that takes the double share from the dealer in front.
 assert.equal(goalText(view([22000,24000,24000,30000])),'1位まで8,000点　ツモ 1,600・3,200／直撃 5,200／他から 満貫');
 assert.equal(goalText(view([30000,25000,25000,20000])),'1位　2位と5,000点差');
 assert.equal(goalText(view([25000,25000,25000,25000])),'1位　2位と0点差');
 // Sticks and honba count towards the goal.
 assert.equal(goalOf(view([24000,25000,25000,26000],{kyotaku:2})).other,'1,000');
 // Out of reach of everything: aim for the next place that is not.
 assert.equal(goalOf(view([1000,90000,5000,4000])).target,2);assert.equal(goalOf(view([1000,90000,5000,4000])).rank,4);
 for(let n=0;n<4000;n++){
  const cut=[0,1,2].map(()=>Math.floor(Math.random()*1000)).sort((a,b)=>a-b),v=view([cut[0],cut[1]-cut[0],cut[2]-cut[1],1000-cut[2]].map(x=>x*100),{dealer:n%4,honba:n%3,kyotaku:0}),g=goalOf(v);
  if(g.rank===1||!g.target)continue;
  assert.ok(g.target<g.rank);assert.ok(rankIn(afterWin(v,8000,g.holder))<=g.target||g.direct===null);
 }
});
test('the goal is shown in the last hand only',()=>{
 const v={...view([22000,24000,24000,30000]),seat:0,hand:[0,4,8,12,16,20,24,28,32,36,40,44,48],melds:[[],[],[],[]],discards:[[],[],[],[]],riichi:[false,false,false,false],wallLeft:40,doraIndicators:[60],furiten:null};
 const st=newControls();st.number=1;const show=()=>boardHtml({type:'watch',from:1,options:{},view:v},[],st,names,'',true,false);
 assert.doesNotMatch(show(),/mb-goal/);st.finalRound=7;assert.doesNotMatch(show(),/mb-goal/);st.finalRound=3;assert.match(show(),/mb-goal"><b>オーラス<\/b><span>1位まで8,000点<\/span><span>ツモ/);
});
test('letting a win go is asked once, winning never is',async()=>{
 const s=await createEastSession({seed:17,entry:100,chooseCpu:baselineEastCpu()}),base=s.snapshot(),sent=[];
 for(const [choices,press] of [[[{type:'pass'},{type:'ron'}],0],[[{type:'pass'},{type:'ron'}],1],[[{type:'pass'},{type:'pon'}],0]]){
  sent.length=0;
  const session={...base,matchId:'m',choices,request:{...base.request,type:'call',from:1,tile:5,options:choices[1].type==='ron'?{ron:{}}:{pon:[1,2]}}};
  const ui=createMahjongPanel({context:()=>({live:true,owner:'a'}),render:()=>{},wallet:{mahjongEastState:async()=>({session}),mahjongEastOperation:async c=>{sent.push(c.choice);throw Object.assign(Error('stop'),{status:409});}}});
  await ui.action('formal-refresh');await ui.action('formal-move',String(press));
  if(choices[1].type==='ron'&&press===0){
   assert.deepEqual(sent,[]);assert.match(ui.display(),/アガリを見送る/);assert.match(ui.display(),/>見送る/);
   await ui.action('formal-move','0');
  }
  assert.deepEqual(sent,[press]);
 }
});
test('table settings come back on the next visit and broken storage changes nothing',async()=>{
 const kept=new Map(),was=globalThis.localStorage;
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>kept.get(k)??null,setItem:(k,v)=>kept.set(k,v)}});
 try{
  const {savePref,prefs}=await import('../js/mahjong-east/prefs.js');
  assert.equal(newControls().delay,1200);savePref('delay',700);savePref('voice',false);assert.deepEqual(prefs(),{delay:700,voice:false});assert.equal(newControls().delay,700);
  assert.deepEqual(newControls().auto,{win:false,noCall:false,tsumogiri:false},'automatic play never switches itself on');
  for(const bad of ['{','[]','null','{"delay":5}']){kept.set('keso-mahjong-table',bad);assert.equal(newControls().delay,1200);}
 }finally{Object.defineProperty(globalThis,'localStorage',{configurable:true,value:was});}
});
test('the record of a new member is empty and a real one is escaped',()=>{
 assert.equal(statsView(null,String),'');
 const zero={ranks:[0,0,0,0],net:0,hands:0,wins:0,dealt:0,riichi:0,called:0,wonPoints:0,dealtPoints:0};
 const h=statsView({since:0,east:{...zero,ranks:[2,1,1,0],net:-300,hands:10,wins:3,wonPoints:12000},hanchan:zero,best:{total:8000,yaku:['<b>']},streak:2,bestStreak:2},x=>x.replace(/</g,'&lt;'));
 assert.match(h,/1\.75位/);assert.match(h,/−300</);assert.match(h,/30\.0%/);assert.match(h,/4,000点/);assert.ok(h.includes('&lt;b>'));assert.doesNotMatch(h,/半荘<|NaN|undefined/);
});
