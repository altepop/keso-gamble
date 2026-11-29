import {createPhysicsProbe} from './physics-probe.js';

export function buildShotTraces(board) {
  const {inputSteps, maxLifetimeMs, stepUs} = board.physics;
  const limit = Math.ceil(maxLifetimeMs * 1000 / stepUs);
  const traces = {};
  for (const route of ['left', 'right']) {
    traces[route] = [];
    for (let power = 0; power < inputSteps; power++) {
      const probe = createPhysicsProbe(board);
      probe.launch(route, power);
      let state = probe.snapshot();
      while (state.balls.length && state.tick < limit) {
        probe.advance(1);
        state = probe.snapshot();
      }
      if (state.balls.length) throw new Error('Shot exceeded the physics limit');
      const pocket = board.pockets.find(({id}) => state.pockets[id] === 1);
      const terminal = pocket?.id ?? null;
      traces[route].push([state.tick, terminal]);
    }
  }
  return {schemaVersion: 1, board: {id: board.id, version: board.version}, traces};
}
