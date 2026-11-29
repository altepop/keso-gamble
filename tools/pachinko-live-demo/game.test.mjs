import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../pachinko/economy-candidates.json' with {type:'json'};
import data from '../pachinko-demo/demo-data.js';
import effects from '../../pachinko/effects/first-prototype-lcd.json' with {type:'json'};
import {spec as browserSpec, effects as browserEffects} from './spec-data.js';
import {formalEconomy} from '../../pachinko/economy-model.js';
import {createDemoGame} from './game.js';

const spec = formalEconomy(config);
function setup(samples) {
  let time = 0;
  const domains = [];
  const game = createDemoGame(data,spec,domain=>{
    domains.push(domain);
    return samples.shift() ?? 1;
  });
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
