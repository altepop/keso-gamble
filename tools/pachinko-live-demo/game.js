import {createPachinkoEngine} from '../../pachinko/engine.js';
import {DEMO_POLICY} from '../pachinko-demo/model.js';

import {planPresentation} from './presentation.js?v=astra-2';

export const roundCount = 2;
const roundDuration = 3600;

export function createDemoGame({machine, board, effects, assets}, spec, sample, visualRandom = Math.random) {
  const bundle = structuredClone({machine, board, effects, assets});
  bundle.machine.board = {id:board.id,version:board.version};
  const lottery = bundle.machine.lottery;
  Object.assign(lottery, {
    normal:{numerator:1,denominator:spec.normalDenominator},
    high:{numerator:1,denominator:spec.stDenominator},
    rushEntry:{numerator:spec.entryNumerator,denominator:100},
    stSpins:spec.stSpins, timeShortSpins:spec.shortSpins,
    rounds:roundCount, roundTimeMs:roundDuration, roundEntryLimit:1,
  });
  const attacker = bundle.board.pockets.find(pocket => pocket.type === 'attacker');
  attacker.payoutBalls = spec.jackpotBalls / roundCount;
  const engine = createPachinkoEngine(bundle, DEMO_POLICY);

  let game = engine.start();
  let stage = 'idle', stageAt = 0, until = 0, chain = 0, hits = 0, show = null, priorMiss = [];
  function apply(type, atMs, details = {}) {
    game = engine.transition(game, {type, atMs, seq:game.eventSeq+1, ...details});
  }
  function present(name, atMs, duration) {
    stage = name;
    stageAt = atMs;
    until = atMs + duration;
  }
  function admit(route, count, atMs) {
    const cap = route === 'left' ? lottery.normalHoldLimit : lottery.rightHoldLimit;
    for (let i = 0; i < count && game.holds[route].length < cap; i++) apply('enqueue', atMs, {route});
  }

  function advance(atMs, {starter = 0, attacker: right = 0} = {}) {
    if (atMs >= until) {
      switch (stage) {
        case 'preview':
          present('spin', atMs, show.spinMs);
          break;
        case 'spin':
          if (game.pending.outcome === 'jackpot') present('reach', atMs, show.reachMs);
          else present('miss', atMs, show.stopMs);
          break;
        case 'miss': {
          const wasSpecial = game.mode === 'st' || game.mode === 'time-short';
          apply('resolve', atMs, {holdId:game.pending.holdId});
          if (wasSpecial && game.mode !== 'st' && game.mode !== 'time-short') chain = 0;
          present('idle', atMs, 0);
          break;
        }
        case 'reach':
          present('super', atMs, show.superMs);
          break;
        case 'super':
          hits++;
          chain++;
          present('jackpot', atMs, 4200);
          break;
        case 'jackpot':
          apply('resolve', atMs, {holdId:game.pending.holdId});
          present('round', atMs, roundDuration-1);
          break;
        case 'round': {
          // Award the approved fixed payout across two automatic demo rounds.
          // Event time stays inside the engine's round window even after a dropped frame.
          const round = game.round.number;
          const holdId = game.pending.holdId;
          const creditedAt = game.round.closesAtMs-1;
          apply('attacker-entry', creditedAt, {round, holdId, pocketId:attacker.id});
          apply('close-round', creditedAt, {round, holdId});
          if (game.round) present('round', creditedAt, roundDuration-1);
          else present(game.mode === 'st' ? 'rush' : 'short', atMs, game.mode === 'st' ? 2100 : 1200);
          break;
        }
        case 'rush':
        case 'short':
          present('idle', atMs, 0);
          break;
        case 'idle': {
          const ready = engine.nextDraw(game);
          if (!ready) break;
          const hitSample = sample(ready.hitDomain);
          const rushSample = hitSample === 0 && ready.rushDomainOnHit !== null ? sample(ready.rushDomainOnHit) : undefined;
          apply('draw', atMs, {holdId:ready.holdId, hitSample, rushSample});
          const hit = game.pending.outcome === 'jackpot';
          const special = game.mode === 'st' || game.mode === 'time-short';
          const queued = game.holds.left.length + game.holds.right.length;
          show = planPresentation(hit, special, visualRandom, priorMiss, queued);
          if (!hit) priorMiss = show.stops;
          present(show.previewMs ? 'preview' : 'spin', atMs, show.previewMs || show.spinMs);
          break;
        }
      }
    }
    admit('left', starter, atMs);
    // The prototype's right route reaches the attacker, not the starter.
    // In this demo only, the right pocket is a spin gate during ST or time-short.
    if (game.mode === 'st' || game.mode === 'time-short') admit('right', right, atMs);
    return snapshot();
  }

  function snapshot() {
    return {game, stage, stageAt, chain, hits, show};
  }

  return {advance, snapshot};
}
