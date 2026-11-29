import {createPhysicsProbe} from './physics-probe.js';

// The board has already passed the definition validator. Run one ball per
// input position to isolate physical routing from shot rate and active limits.
export function scanBoardRoutes(board, add) {
  const {maxLifetimeMs, stepUs, inputSteps} = board.physics;
  const lifetimeTicks = Math.ceil(maxLifetimeMs * 1000 / stepUs);
  return Object.fromEntries(['left', 'right'].map(route => {
    const pockets = Object.fromEntries(board.pockets.map(({id}) => [id, 0]));
    const contact = {pins: 0, rails: 0, wheels: 0};
    let out = 0;
    let expired = 0;
    for (let power = 0; power < inputSteps; power++) {
      const world = createPhysicsProbe(board, add);
      world.launch(route, power);
      let state = world.snapshot();
      for (let elapsed = 0; state.balls.length && elapsed < lifetimeTicks; elapsed += 100) {
        world.advance(Math.min(100, lifetimeTicks - elapsed));
        state = world.snapshot();
      }
      if (state.balls.length) throw new Error('Board trial did not reach a terminal outcome');
      for (const id of Object.keys(pockets)) pockets[id] += state.pockets[id];
      for (const key of Object.keys(contact)) contact[key] += Number(state.counts[key] > 0);
      out += state.counts.out;
      expired += state.counts.expired;
    }
    return [route, {shots: inputSteps, pockets, contact, out, expired}];
  }));
}
