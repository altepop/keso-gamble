import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createPachinkoDemo} from '../../../tools/pachinko-demo/model.js';
import {makeDemoStates} from '../../../tools/pachinko-demo/states.js';

import demoData from '../../../tools/pachinko-demo/demo-data.js';

const json = path => JSON.parse(readFileSync(new URL('../../../' + path, import.meta.url), 'utf8'));
const fixture = name => json('tests/fixtures/pachinko/' + name + '.json');
const board = json('pachinko/boards/first-prototype.json');
const traces = json('pachinko/boards/first-prototype-traces.json');
const bundle = {machine: {...fixture('machine'), board: traces.board}, board, effects: fixture('effects'), assets: fixture('assets')};

test('Phase 13 demos use actual starter traces and can end with pending shots and holds', () => {
  const demo = createPachinkoDemo(bundle, traces);
  assert.equal(demo.snapshot().balls, 12);
  assert.throws(() => demo.shoot('right', 10), /左打ち/);
  assert.equal(demo.shoot('left', 25).pending, 1);
  const paused = demo.setPaused(true);
  assert.deepEqual(demo.step(), paused);
  assert.throws(() => demo.shoot('left', 25), /試射/);
  demo.setPaused(false);
  assert.deepEqual(demo.step().game.holds.left, [1]);
  assert.equal(demo.step().game.phase, 'drawn');
  assert.equal(demo.step().game.lastResult.outcome, 'miss');
  demo.shoot('left', 25);
  assert.equal(demo.requestEnd().lifecycle, 'settling');
  const ended = demo.finish();
  assert.equal(ended.lifecycle, 'ended');
  assert.equal(ended.game.lifecycle, 'ended');
  assert.equal(ended.fired, 2);
  assert.equal(ended.difference, -2);
  assert.equal(ended.pending, 0);
  assert.deepEqual(ended.game.holds, {left: [], right: []});
  assert.deepEqual(demo.finish(), ended);
  assert.equal(createPachinkoDemo(bundle, traces).snapshot().fired, 0);
});

test('Phase 13 playable demo progresses from normal through time-short, attacker and ST', () => {
  const demo = createPachinkoDemo(bundle, traces);
  const draw = () => { demo.shoot('left', 25); demo.step(); demo.step(); return demo.step(); };
  assert.equal(draw().game.lastResult.outcome, 'miss');
  assert.equal(draw().game.phase, 'round');
  demo.shoot('right', 10);
  assert.equal(demo.step().game.awardedBalls, 5);
  demo.step();
  assert.equal(demo.step().game.mode, 'time-short');
  assert.equal(draw().game.phase, 'round');
  demo.step();
  assert.equal(demo.step().game.mode, 'st');
  demo.requestEnd();
  assert.equal(demo.finish().game.lifecycle, 'ended');
});

test('Phase 13 scenario snapshots cover game and simulated operational states', () => {
  const rows = makeDemoStates(bundle);
  const states = Object.fromEntries(rows.map(x => [x.id, x]));
  assert.equal(rows.length, 18);
  assert.equal(Object.keys(states).length, rows.length);
  assert.equal(states.hold.game.holds.left.length, 1);
  assert.equal(states.spin.game.phase, 'drawn');
  assert.equal(states.miss.game.lastResult.outcome, 'miss');
  assert.equal(states.jackpot.game.pending.outcome, 'jackpot');
  assert.equal(states.round.game.round.number, 1);
  assert.equal(states.rush.game.mode, 'st');
  assert.equal(states['time-short'].game.mode, 'time-short');
  assert.equal(states.right.game.holds.right.length, 1);
  assert.equal(states.residual.game.mode, 'residual');
  assert.equal(states.residual.game.holds.right.length, 1);
  assert.equal(states.empty.balls, 0);
  assert.equal(states.offline.game.lifecycle, 'paused');
  assert.equal(states.resumed.game.lifecycle, 'running');
  assert.equal(states.settling.game.lifecycle, 'ending');
  assert.equal(states.ended.game.lifecycle, 'ended');
});

test('Phase 13 static demo data matches the versioned definitions', () => {
  assert.deepEqual(demoData, {machine: fixture('machine'), effects: fixture('effects'), assets: fixture('assets'), board, traces});
});
