import {createPachinkoAuthority} from '../../pachinko/authority.js';
import {createPachinkoEngine} from '../../pachinko/engine.js';

export const DEMO_POLICY = Object.freeze({stOnJackpot: 'renew', onMissedRush: 'time-short', rightCarry: 'drain'});
const START_BALLS = 12;
const MAX_SHOTS = 60;

// Fixed examples live in the demo only. No wallet, requests or persistence.
export function createPachinkoDemo(bundle, traces) {
  const engine = createPachinkoEngine(bundle, DEMO_POLICY);
  const samples = [9, 0, 1, 0, 0];
  const authority = createPachinkoAuthority(bundle, DEMO_POLICY, traces, domain =>
    Math.min(samples.shift() ?? domain - 1, domain - 1));
  let state = authority.start();
  let lifecycle = 'playing';
  let lastArrival = null;

  function snapshot() {
    const balls = START_BALLS - state.shotSeq + state.game.awardedBalls;
    return {
      lifecycle, balls, fired: state.shotSeq, pending: state.pending.length, lastArrival,
      game: state.game, difference: balls - START_BALLS,
      canShoot: lifecycle === 'playing' && balls > 0 && state.shotSeq < MAX_SHOTS && state.pending.length < 16,
      canAdvance: Boolean(state.pending.length || state.game.round || state.game.phase === 'drawn' || engine.nextDraw(state.game)),
    };
  }

  function accept(frame) {
    state = frame.state;
    if (frame.arrivals.length) lastArrival = frame.arrivals.at(-1);
  }

  function shoot(route, power) {
    if (!snapshot().canShoot) throw new RangeError('試射できる玉または回数がありません。');
    if (route === 'right' && !['st', 'time-short'].includes(state.game.mode) && state.game.phase !== 'round') {
      throw new RangeError('この状態では左打ちを選んでください。');
    }
    accept(authority.submit(state, {seq: state.shotSeq + 1, route, power}, state.nextShotAt > state.atMs ? state.nextShotAt : state.atMs));
    return snapshot();
  }

  function step() {
    if (lifecycle !== 'playing' && lifecycle !== 'settling') return snapshot();
    const {game, atMs} = state;
    if (game.phase === 'drawn') accept(authority.resolve(state, atMs));
    else if (engine.nextDraw(game)) accept(authority.draw(state, atMs));
    else {
      const nextAt = Math.min(state.pending[0]?.landsAtMs ?? Infinity, game.round?.closesAtMs ?? Infinity);
      if (Number.isFinite(nextAt)) accept(authority.advance(state, nextAt));
    }
    return snapshot();
  }

  function setPaused(paused) {
    if (lifecycle === 'playing' || lifecycle === 'paused') lifecycle = paused ? 'paused' : 'playing';
    return snapshot();
  }

  function requestEnd() {
    if (lifecycle === 'playing' || lifecycle === 'paused') lifecycle = 'settling';
    return snapshot();
  }

  function finish() {
    if (lifecycle !== 'settling') return snapshot();
    for (let stepNo = 0; stepNo < 160 && snapshot().canAdvance; stepNo++) step();
    if (snapshot().canAdvance) throw new Error('残りの試射が上限内に終了しませんでした。');
    const atMs = state.atMs;
    const ending = engine.transition(state.game, {type: 'request-end', seq: state.game.eventSeq + 1, atMs});
    const game = engine.transition(ending, {type: 'finish', seq: ending.eventSeq + 1, atMs});
    state = {...state, game};
    lifecycle = 'ended';
    return snapshot();
  }

  return {snapshot, shoot, step, setPaused, requestEnd, finish};
}
