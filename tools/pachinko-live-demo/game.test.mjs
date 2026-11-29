import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../pachinko/economy-candidates.json' with {type:'json'};
import data from '../pachinko-demo/demo-data.js';
import effects from '../../pachinko/effects/first-prototype-lcd.json' with {type:'json'};
import {spec as browserSpec, effects as browserEffects} from './spec-data.js';
import {formalEconomy} from '../../pachinko/economy-model.js';
import {createDemoGame} from './game.js';
import {planPresentation} from './presentation.js';
import {fixedPower,createDisplayBoard} from './board-style.js';
import {createPhysicsProbe} from '../../pachinko/physics-probe.js';

const spec = formalEconomy(config);
function setup(samples) {
  let time = 0;
  const domains = [];
  const game = createDemoGame(data,spec,domain=>{
    domains.push(domain);
    return samples.shift() ?? 1;
  },()=>.5);
  function drive(until, arrivals = {}) {
    let state = game.advance(time,arrivals);
    for (let ticks = 0; ticks < 1000 && !until(state); ticks++) {
      time += 100;
      state = game.advance(time);
    }
    assert.ok(until(state),'The expected stage was reached');
    return state;
  }
  return {drive,domains};
}

test('advances from a real admission through reach, two awards and ST renewal',()=>{
  const {drive,domains}=setup([0,0,0]);
  drive(s=>s.stage==='spin',{starter:1});
  drive(s=>s.stage==='reach');
  const first = drive(s=>s.stage==='rush');
  assert.equal(first.game.remaining,60);
  assert.equal(first.game.awardedBalls,360);
  drive(s=>s.stage==='spin',{attacker:1});
  const second = drive(s=>s.stage==='rush');
  assert.equal(second.game.remaining,60);
  assert.equal(second.game.awardedBalls,720);
  assert.equal(second.chain,2);
  assert.deepEqual(domains,[99,100,45]);
});
test('missing ST enters eight time-short draws at normal odds, then returns to normal',()=>{
  const {drive,domains}=setup([0,50]);
  const short = drive(s=>s.stage==='short',{starter:1});
  assert.equal(short.game.remaining,8);
  for(let spins=2;spins<=9;spins++)drive(s=>s.stage==='idle'&&s.game.resolvedSpins===spins,{attacker:1});
  assert.deepEqual(domains,[99,100,...Array(8).fill(99)]);
  const end = drive(s=>s.stage==='idle');
  assert.equal(end.game.mode,'normal');
  assert.equal(end.chain,0);
});

test('static demo assets match the approved spec and LCD source',()=>{
  assert.deepEqual(browserSpec,spec);
  assert.deepEqual(browserEffects,effects);
});

test('visual entropy varies misses without a payline or any extra draw calls',()=>{
  let prior = [], seen = new Set();
  for (let i=0;i<27;i++) {
    const show = planPresentation(false,false,()=>i/27,prior);
    assert.notEqual(show.stops[0],show.stops[2]);
    assert.notDeepEqual(show.stops,prior);
    seen.add(show.stops.join(''));
    prior = show.stops;
  }
  assert.ok(seen.size>=9);
  const miss = planPresentation(false,true,()=>.99);
  assert.equal(miss.spinMs + miss.previewMs + miss.stopMs,1850);
  assert.equal(miss.cue,'signal');
  const hit=planPresentation(true,false,()=>.5);
  assert.equal(new Set(hit.stops).size,1);
  assert.equal(hit.cue,'flare');
});

test('fixed launch routes reach their pockets at the 600 ms firing cadence',()=>{
  const board = createDisplayBoard(data.board);
  assert.ok(board.pins.length>=90);
  for (const [route,pocket] of [['left','starter'],['right','attacker']]) {
    const world = createPhysicsProbe(board);
    for(let i=0;i<10;i++) {
      assert.ok(world.launch(route,fixedPower[route]));
      world.advance(60);
    }
    const moving = world.snapshot();
    assert.ok(moving.counts.peakActive<=4);
    world.advance(300);
    assert.equal(world.snapshot().pockets[pocket],10);
    if(route==='right')assert.ok(world.snapshot().counts.pins>0);
  }
});

test('tempo includes preview and stopped reels, and higher reach tiers get more time',()=>{
  const duration = show => show.previewMs+show.spinMs+show.stopMs;
  const choices = [0,.5,.99];
  assert.deepEqual(choices.map(value=>duration(planPresentation(false,false,()=>value))),[2400,3100,3800]);
  assert.deepEqual(choices.map(value=>duration(planPresentation(false,false,()=>value,[],3))),[2000,2250,2500]);
  assert.deepEqual(choices.map(value=>duration(planPresentation(false,true,()=>value))),[1150,1450,1850]);
  const reaches = choices.map(value=>planPresentation(true,false,()=>value,[],3));
  assert.deepEqual(reaches.map(show=>show.reachMs+show.superMs),[10000,16000,25000]);
});
