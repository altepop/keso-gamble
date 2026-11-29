import {createPachinkoEngine} from './engine.js';

const ROUTES = ['left', 'right'];
const MAX_CLOCK = Number.MAX_SAFE_INTEGER - 1_000_000_000;

function requireValue(condition, message) {
  if (!condition) throw new RangeError(message);
}

function integer(value, min, max) {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}

function rightOpen(game) {
  return game.mode === 'st' || game.mode === 'time-short' || game.phase === 'round';
}

// Trusted composition boundary. The table, clock, random source and previously
// returned state are supplied by the server. Only submit's command is client data.
export function createPachinkoAuthority(bundle, policy, table, sample) {
  const engine = createPachinkoEngine(bundle, policy);
  const {board} = bundle;
  const lottery = structuredClone(bundle.machine.lottery);
  const {stepUs, inputSteps, maxLifetimeMs, maxActiveBalls} = board.physics;
  const maxTicks = Math.ceil(maxLifetimeMs * 1000 / stepUs);
  const cadence = Math.ceil(Math.ceil(600000 / stepUs) * stepUs / 1000);
  const capacity = Math.min(maxActiveBalls, 16);
  const pockets = new Map(board.pockets.map(pocket => [pocket.id, pocket.type]));
  requireValue(table?.schemaVersion === 1 && table.board?.id === board.id &&
    table.board?.version === board.version, 'incompatible trajectory table');
  requireValue(typeof sample === 'function', 'server random source required');
  const routes = Object.fromEntries(ROUTES.map(route => {
    const rows = table.traces?.[route];
    requireValue(Array.isArray(rows) && rows.length === inputSteps, 'incomplete trajectory table');
    return [route, Array.from(rows, entry => {
      requireValue(Array.isArray(entry) && entry.length === 2 && integer(entry[0], 1, maxTicks) &&
        (entry[1] === null || pockets.has(entry[1])), 'invalid trajectory entry');
      return [...entry];
    })];
  }));

  function start(atMs = 0) {
    requireValue(integer(atMs, 0, MAX_CLOCK), 'invalid server clock');
    return Object.freeze({atMs, shotSeq: 0, nextShotAt: atMs,
      pending: Object.freeze([]), game: engine.start(atMs)});
  }

  function apply(game, atMs, event) {
    return engine.transition(game, {...event, atMs, seq: game.eventSeq + 1});
  }

  function close(game, atMs) {
    return apply(game, atMs, {type: 'close-round', holdId: game.pending.holdId, round: game.round.number});
  }

  function process(state, atMs) {
    requireValue(integer(atMs, state.atMs, MAX_CLOCK), 'invalid server clock');
    const pending = state.pending.slice();
    const arrivals = [];
    let game = state.game;
    for (;;) {
      const shot = pending[0];
      const closeAt = game.round?.closesAtMs ?? Infinity;
      if (closeAt <= atMs && closeAt <= (shot?.landsAtMs ?? Infinity)) {
        game = close(game, closeAt);
        continue;
      }
      if (!shot || shot.landsAtMs > atMs) break;
      pending.shift();
      const kind = pockets.get(shot.pocketId);
      const when = shot.landsAtMs;
      let holdId = null;
      let creditedRound = null;
      if (kind === 'starter' && game.lifecycle === 'running' &&
          (shot.route === 'left' || rightOpen(game)) &&
          game.holds[shot.route].length < (shot.route === 'left' ? lottery.normalHoldLimit : lottery.rightHoldLimit)) {
        holdId = game.nextHold;
        game = apply(game, when, {type: 'enqueue', route: shot.route});
      } else if (kind === 'attacker' && game.phase === 'round' && game.lifecycle === 'running') {
        creditedRound = game.round.number;
        game = apply(game, when, {type: 'attacker-entry', holdId: game.pending.holdId,
          round: creditedRound, pocketId: shot.pocketId});
        if (game.round.entries === lottery.roundEntryLimit) game = close(game, when);
      }
      arrivals.push(Object.freeze({...shot, holdId, creditedRound}));
    }
    return {state: Object.freeze({...state, atMs, game, pending: Object.freeze(pending)}),
      arrivals: Object.freeze(arrivals)};
  }

  function submit(state, command, atMs) {
    requireValue(command && Object.getPrototypeOf(command) === Object.prototype &&
      Object.keys(command).length === 3 &&
      ['seq', 'route', 'power'].every(key => Object.hasOwn(command, key)), 'invalid shot command');
    requireValue(integer(command.seq, 1, Number.MAX_SAFE_INTEGER) && command.seq === state.shotSeq + 1,
      'invalid shot sequence');
    requireValue(ROUTES.includes(command.route) && integer(command.power, 0, inputSteps - 1), 'invalid shot input');
    const frame = process(state, atMs);
    const {game} = frame.state;
    const {route, power, seq} = command;
    requireValue(game.lifecycle === 'running' && (route === 'left' || rightOpen(game)), 'firing route closed');
    requireValue(atMs >= state.nextShotAt && frame.state.pending.length < capacity, 'shot limit reached');
    const [ticks, pocketId] = routes[route][power];
    const shot = Object.freeze({seq, route, pocketId, landsAtMs: atMs + Math.ceil(ticks * stepUs / 1000)});
    const pending = [...frame.state.pending, shot].sort((a, b) => a.landsAtMs - b.landsAtMs || a.seq - b.seq);
    return {...frame, state: Object.freeze({...frame.state, shotSeq: seq, nextShotAt: atMs + cadence,
      pending: Object.freeze(pending)})};
  }

  function advance(state, atMs) {
    return process(state, atMs);
  }

  function draw(state, atMs) {
    const frame = process(state, atMs);
    const {game} = frame.state;
    const next = engine.nextDraw(game);
    requireValue(next, 'no draw ready');
    const hitSample = sample(next.hitDomain);
    const hit = hitSample < (game.mode === 'st' ? lottery.high : lottery.normal).numerator;
    const rushSample = hit && next.rushDomainOnHit !== null ? sample(next.rushDomainOnHit) : undefined;
    const drawn = apply(game, atMs, {type: 'draw', holdId: next.holdId, hitSample, rushSample});
    return {...frame, state: Object.freeze({...frame.state, game: drawn})};
  }

  function resolve(state, atMs) {
    const frame = process(state, atMs);
    const {game} = frame.state;
    requireValue(game.phase === 'drawn', 'no draw to resolve');
    const resolved = apply(game, atMs, {type: 'resolve', holdId: game.pending.holdId});
    return {...frame, state: Object.freeze({...frame.state, game: resolved})};
  }

  return Object.freeze({start, submit, advance, draw, resolve});
}
