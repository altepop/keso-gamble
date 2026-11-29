import assert from 'node:assert/strict';
import test from 'node:test';
import {createShotControl} from '../../../tools/pachinko-preview/shot-control.js';

function fixture() {
  let tick = 0;
  const shots = [];
  const controller = createShotControl({
    launch(route, power) { shots.push({tick, route, power}); },
    advance(ticks) { tick += ticks; },
  }, {stepUs: 10000});
  return {controller, shots};
}

test('Phase 09 repeat fires at fixed ticks regardless of render batch size', () => {
  const direct = fixture();
  const split = fixture();
  for (const {controller} of [direct, split]) {
    assert.equal(controller.start('left', 25), true);
    assert.equal(controller.start('right', 99), false);
  }
  direct.controller.advance(120, 'right', 10);
  for (let i = 0; i < 15; i++) split.controller.advance(8, 'right', 10);
  assert.deepEqual(direct.shots, split.shots);
  assert.deepEqual(direct.shots, [
    {tick: 0, route: 'left', power: 25},
    {tick: 60, route: 'right', power: 10},
    {tick: 120, route: 'right', power: 10},
  ]);
});

test('Phase 09 stop clears the pending shot while physics continues', () => {
  const {controller, shots} = fixture();
  controller.start('left', 25);
  controller.advance(59, 'left', 25);
  controller.stop();
  controller.advance(121, 'left', 25);
  assert.equal(controller.firing, false);
  assert.equal(shots.length, 1);
  controller.start('right', 10);
  assert.deepEqual(shots.at(-1), {tick: 180, route: 'right', power: 10});
});
