import test from 'node:test';
import assert from 'node:assert/strict';
import {slotCeremony,slotView,slotLastGap,SLOT_STOP_GAP} from '../js/casino-more-view.js';

const prize=(payout,bonus=null)=>({game:'slot',bet:100,payout,net:payout-100,reels:['diamond','diamond','cherry'],jackpot:0,...(bonus?{bonus}:{}),time:1});

test('GOLDEN WIN is the top stage after BIG and MEGA, with confirmed KP count-up',()=>{
 const huge=slotCeremony({type:'win',done:prize(4000)});
 assert.match(huge,/stage-big/);
 assert.match(huge,/stage-mega/);
 assert.match(huge,/stage-golden/);
 assert.match(huge,/GOLDEN WIN/);
 assert.match(huge,/data-slot-countup="4000"/);
 assert.match(huge,/data-action="slot-close-reveal"/);
 const medium=slotCeremony({type:'win',done:prize(1000)});
 assert.match(medium,/MEGA WIN/);
 assert.doesNotMatch(medium,/GOLDEN WIN/);
 const small=slotCeremony({type:'win',done:prize(500)});
 assert.match(small,/BIG WIN/);
 assert.doesNotMatch(small,/MEGA WIN/);
});

test('temple Hold & Respin renders the 5x3 grid, locked coins, and reset counter',()=>{
 const bonus={kind:'temple',mode:'respin',grid:[2,2,0,0,0,2,2,0,0,0,2,2,0,0,0],
  steps:[{landed:[{cell:2,units:10},{cell:7,units:50}],remaining:3},{landed:[],remaining:2},{landed:[],remaining:1},{landed:[],remaining:0}],
  filled:false,fillUnits:0,total:1200};
 const done=prize(1200,bonus),entry=slotCeremony({type:'bonus',done,step:0});
 assert.match(entry,/フィーチャーゲーム/);
 assert.equal((entry.match(/class="maya-cell /g)||[]).length,15);
 assert.equal((entry.match(/maya-cell locked/g)||[]).length,6);
 assert.match(entry,/RESPINS/);assert.match(entry,/>3<\/strong>/);
 assert.match(entry,/data-action="slot-feature-skip"/);
 assert.doesNotMatch(entry,/data-action="slot-open-altar"/);
 const landed=slotCeremony({type:'bonus',done,step:1});
 assert.equal((landed.match(/maya-cell locked/g)||[]).length,8);
 assert.equal((landed.match(/arriving/g)||[]).length,2);
 assert.match(landed,/残り回数が3回に回復/);
 const miss=slotCeremony({type:'bonus',done,step:4});
 assert.match(miss,/フィーチャー終了/);
 assert.match(miss,/WINを見る/);
 const win=slotCeremony({type:'win',done});
 assert.match(win,/from-temple/);assert.match(win,/maya-win-backdrop/);
});
test('slot screen blocks spin while revealing and explains jackpot and feature separately',()=>{
 const done=prize(1300,{kind:'temple',mode:'respin',grid:[2,2,0,0,0,2,2,0,0,0,2,2,0,0,0],steps:[],total:1300});
 const view=slotView({slots:[done]},{reveal:{type:'bonus',done,step:0},jackpot:{amount:30000}});
 assert.match(view,/data-action="slot" disabled/);
 assert.match(view,/ジャックポット/);
 assert.match(view,/がどこかに2つで黄金神殿ボーナス/);
 assert.match(view,/GOLDEN WIN/);
 assert.match(view,/新しいコインが出るたび残り3回に戻り/);
 assert.match(view,/BIG WIN（5倍〜）／MEGA WIN（10倍〜）／GOLDEN WIN（40倍〜）/);
 const idle=slotView({slots:[]},{});
 assert.match(idle,/data-action="slot"/);
});

test('the reels stop one by one and only the visible pair decides the longer wait',()=>{
 const stage=(reels,stopped)=>slotView({slots:[]},{busy:true,stage:{reels,stopped}});
 const reels=['seven','seven','lemon'],spinning=html=>(html.match(/class="slot-reel spinning/g)||[]).length;
 assert.deepEqual([0,1,2,3].map(n=>spinning(stage(reels,n))),[3,2,1,0]);
 for(const third of ['seven','lemon','diamond'])assert.equal(slotLastGap(['seven','seven',third]),slotLastGap(reels),'the wait never hints at the third reel');
 assert.ok(slotLastGap(reels)>SLOT_STOP_GAP);
 assert.equal(slotLastGap(['seven','lemon','seven']),SLOT_STOP_GAP);
 assert.equal(stage(reels,2),stage(['seven','seven','seven'],2),'the page itself does not hold the third symbol before it stops');
});
test('the pair message promises only what is already certain',()=>{
 const say=id=>slotView({slots:[]},{busy:true,stage:{reels:[id,id,'bell'],stopped:2}}).match(/casino-stage-status" role="status">([^<]*)/)[1];
 assert.match(say('seven'),/リーチ！ あと1つで100倍/);assert.doesNotMatch(say('seven'),/確定/);
 assert.match(say('diamond'),/黄金神殿ボーナス確定/);assert.match(say('cherry'),/1\.5倍確定/);
 assert.doesNotMatch(slotView({slots:[]},{busy:true,stage:{reels:['seven','lemon','seven'],stopped:2}}),/リーチ/);
});
test('the quick stop button works from the start of the spin, and the next spin can be ordered once the reels rest',()=>{
 assert.match(slotView({slots:[]},{busy:true}),/data-action="casino-skip" >すぐ止める/);
 assert.match(slotView({slots:[]},{busy:true,stage:{reels:['bell','star','seven'],stopped:3}}),/data-action="slot" >続けてもう1回/);
 assert.match(slotView({slots:[]},{busy:true,stage:{reels:['bell','star','seven'],stopped:1}}),/data-action="casino-skip" >すぐ止める/);
 assert.match(slotView({slots:[]},{}),/data-action="slot" >/);
});
