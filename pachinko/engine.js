import {validateDefinitionBundle} from './definitions.js';

const RULE_VERSION = 1;
const routes = ['left', 'right'];
const outcomes = ['miss', 'jackpot'];
const admit = ['running', 'ending'];

function requireRule(condition, message) {
  if (!condition) throw new RangeError(message);
}

function integer(value, min, max, name) {
  requireRule(Number.isSafeInteger(value) && value >= min && value <= max, name + ' is outside its integer range');
}

function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

function sample(value, probability, name) {
  integer(value, 0, probability.denominator - 1, name);
  return value < probability.numerator;
}

// Policy values are mandatory. The calling fixture chooses how to handle
// RUSH re-entry, a missed entry and right holds left at the end of a mode.
export function createPachinkoEngine(input, policy) {
  const {machine, board, effects, assets} = validateDefinitionBundle(input);
  const {lottery} = machine;
  requireRule(policy && ['redraw', 'renew'].includes(policy.stOnJackpot), 'choose an ST jackpot policy');
  requireRule(['normal', 'time-short'].includes(policy.onMissedRush), 'choose a missed RUSH policy');
  requireRule(['drain', 'discard'].includes(policy.rightCarry), 'choose a right hold carry policy');
  const rules = freeze({stOnJackpot: policy.stOnJackpot, onMissedRush: policy.onMissedRush, rightCarry: policy.rightCarry});
  const definitions = freeze(Object.fromEntries(Object.entries({machine, board, effects, assets}).map(([kind, item]) => [
    kind, {id: item.id, version: item.version},
  ])));
  const ref = JSON.stringify(definitions);
  const maxEvent = Number.MAX_SAFE_INTEGER;
  const attackerPayout = new Map(board.pockets.filter(p => p.type === 'attacker').map(p => [p.id, p.payoutBalls]));

  function start(atMs = 0) {
    integer(atMs, 0, maxEvent - lottery.roundTimeMs, 'atMs');
    return freeze({
      ruleVersion: RULE_VERSION, definitions, rules, lifecycle: 'running',
      atMs, eventSeq: 0, nextHold: 1, resolvedSpins: 0, awardedBalls: 0, discardedHolds: 0,
      mode: 'normal', remaining: 0, phase: 'idle', holds: {left: [], right: []},
      pending: null, lastResult: null, round: null,
    });
  }

  function verifyState(state) {
    requireRule(state?.ruleVersion === RULE_VERSION && JSON.stringify(state.definitions) === ref &&
      JSON.stringify(state.rules) === JSON.stringify(rules), 'incompatible state definition');
  }

  function drawSource(state) {
    if (!admit.includes(state.lifecycle) || state.phase !== 'idle') return null;
    const route = (state.mode !== 'normal' && state.holds.right.length)
      ? 'right' : state.holds.left.length ? 'left' : null;
    if (!route) return null;
    const forcedRush = state.mode === 'st' && rules.stOnJackpot === 'renew';
    return {
      route, holdId: state.holds[route][0],
      hitDomain: (state.mode === 'st' ? lottery.high : lottery.normal).denominator,
      rushDomainOnHit: forcedRush ? null : lottery.rushEntry.denominator,
    };
  }

  function nextDraw(state) {
    verifyState(state);
    const draw = drawSource(state);
    return draw && freeze(draw);
  }

  function leaveSpecial(next) {
    next.remaining = 0;
    if (next.holds.right.length && rules.rightCarry === 'drain') {
      next.mode = 'residual';
      return;
    }
    if (next.holds.right.length) {
      next.discardedHolds += next.holds.right.length;
      next.holds.right = [];
    }
    next.mode = 'normal';
  }

  function finishJackpot(next) {
    const result = next.pending;
    next.lastResult = result;
    next.pending = null;
    next.round = null;
    next.phase = 'idle';

    if (result.enterRush && lottery.stSpins > 0) {
      next.mode = 'st';
      next.remaining = lottery.stSpins;
    } else if (!result.enterRush && rules.onMissedRush === 'time-short' && lottery.timeShortSpins > 0) {
      next.mode = 'time-short';
      next.remaining = lottery.timeShortSpins;
    } else {
      leaveSpecial(next);
    }
  }

  function transition(state, event) {
    verifyState(state);
    requireRule(event && typeof event.type === 'string', 'event required');
    integer(event.seq, state.eventSeq + 1, state.eventSeq + 1, 'seq');
    integer(event.atMs, state.atMs, maxEvent - lottery.roundTimeMs, 'atMs');
    requireRule(state.lifecycle !== 'ended', 'session already ended');
    const next = structuredClone(state);
    next.atMs = event.atMs;
    next.eventSeq = event.seq;

    switch (event.type) {
      case 'enqueue': {
        requireRule(state.lifecycle === 'running', 'admission stopped');
        requireRule(routes.includes(event.route), 'invalid route');
        requireRule(event.route !== 'right' || ['st', 'time-short'].includes(state.mode) || state.phase === 'round',
          'right route closed');
        const queue = next.holds[event.route];
        const limit = event.route === 'left' ? lottery.normalHoldLimit : lottery.rightHoldLimit;
        requireRule(queue.length < limit, 'hold queue full');
        integer(next.nextHold, 1, maxEvent - 1, 'hold sequence');
        queue.push(next.nextHold++);
        break;
      }
      case 'draw': {
        const draw = drawSource(state);
        requireRule(draw && event.holdId === draw.holdId, 'hold is not next');
        const hit = sample(event.hitSample, state.mode === 'st' ? lottery.high : lottery.normal, 'hitSample');
        let enterRush = false;
        if (hit && draw.rushDomainOnHit !== null) {
          enterRush = sample(event.rushSample, lottery.rushEntry, 'rushSample');
        } else {
          requireRule(event.rushSample === undefined, 'unexpected rushSample');
          enterRush = hit;
        }
        next.holds[draw.route].shift();
        integer(next.resolvedSpins + 1, 1, maxEvent, 'resolvedSpins');
        next.resolvedSpins++;
        next.pending = {holdId: draw.holdId, route: draw.route, origin: state.mode, outcome: outcomes[Number(hit)], enterRush};
        next.phase = 'drawn';
        if (state.mode === 'st' || state.mode === 'time-short') next.remaining--;
        break;
      }
      case 'resolve': {
        requireRule(admit.includes(state.lifecycle) && state.phase === 'drawn' &&
          event.holdId === state.pending.holdId, 'no matching pending draw');
        if (state.pending.outcome === 'jackpot') {
          next.phase = 'round';
          next.round = {number: 1, entries: 0, closesAtMs: event.atMs + lottery.roundTimeMs};
        } else {
          next.lastResult = next.pending;
          next.pending = null;
          next.phase = 'idle';
          if ((state.mode === 'st' || state.mode === 'time-short') && next.remaining === 0) leaveSpecial(next);
          if (state.mode === 'residual' && !next.holds.right.length) leaveSpecial(next);
        }
        break;
      }
      case 'attacker-entry': {
        requireRule(admit.includes(state.lifecycle) && state.phase === 'round', 'attacker closed');
        requireRule(event.holdId === state.pending.holdId && event.round === state.round.number, 'stale round entry');
        requireRule(event.atMs < state.round.closesAtMs && state.round.entries < lottery.roundEntryLimit, 'round entry window closed');
        requireRule(attackerPayout.has(event.pocketId), 'unknown attacker pocket');
        const total = next.awardedBalls + attackerPayout.get(event.pocketId);
        integer(total, 0, maxEvent, 'awardedBalls');
        next.awardedBalls = total;
        next.round.entries++;
        break;
      }
      case 'close-round': {
        requireRule(admit.includes(state.lifecycle) && state.phase === 'round', 'no open round');
        requireRule(event.holdId === state.pending.holdId && event.round === state.round.number, 'stale round closure');
        requireRule(event.atMs >= state.round.closesAtMs || state.round.entries >= lottery.roundEntryLimit, 'round still open');
        if (state.round.number === lottery.rounds) finishJackpot(next);
        else next.round = {number: state.round.number + 1, entries: 0, closesAtMs: event.atMs + lottery.roundTimeMs};
        break;
      }
      case 'pause':
        requireRule(state.lifecycle === 'running', 'cannot pause');
        next.lifecycle = 'paused';
        break;
      case 'resume':
        requireRule(state.lifecycle === 'paused', 'cannot resume');
        next.lifecycle = 'running';
        break;
      case 'request-end':
        requireRule(['running', 'paused'].includes(state.lifecycle), 'end already requested');
        next.lifecycle = 'ending';
        break;
      case 'finish':
        requireRule(state.lifecycle === 'ending' && state.phase === 'idle' &&
          routes.every(route => !state.holds[route].length), 'pending play must be resolved before ending');
        next.lifecycle = 'ended';
        break;
      default:
        throw new RangeError('unknown event');
    }
    return freeze(next);
  }

  return Object.freeze({start, nextDraw, transition});
}
