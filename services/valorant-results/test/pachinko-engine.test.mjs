import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPachinkoEngine} from '../../../pachinko/engine.js';

const fixture = () => Object.fromEntries(['machine', 'board', 'effects', 'assets'].map(kind => [
  kind, JSON.parse(readFileSync(new URL('../../../tests/fixtures/pachinko/' + kind + '.json', import.meta.url), 'utf8')),
]));
const policies = {stOnJackpot: 'renew', onMissedRush: 'time-short', rightCarry: 'drain'};
const engineFor = (chosen = {}, configure = () => {}) => {
  const bundle = fixture();
  bundle.machine.lottery.stSpins = 1;
  bundle.machine.lottery.timeShortSpins = 1;
  configure(bundle);
  return createPachinkoEngine(bundle, {...policies, ...chosen});
};
const event = (state, type, fields = {}) => ({type, seq: state.eventSeq + 1, atMs: state.atMs, ...fields});
const apply = (e, s, type, fields) => e.transition(s, event(s, type, fields));
const enqueue = (e, s, route = 'left') => apply(e, s, 'enqueue', {route});
const draw = (e, s, hitSample, rushSample) => apply(e, s, 'draw', {holdId: e.nextDraw(s).holdId, hitSample, rushSample});
const resolve = (e, s) => apply(e, s, 'resolve', {holdId: s.pending.holdId});
const close = (e, s, atMs = s.round.closesAtMs) => apply(e, s, 'close-round', {holdId: s.pending.holdId, round: s.round.number, atMs});
const entry = (e, s, fields = {}) => apply(e, s, 'attacker-entry', {holdId: s.pending.holdId, round: s.round.number, pocketId: 'attacker', ...fields});
const complete = (e, s) => {
  while (s.phase === 'round') s = close(e, s);
  return s;
};
const firstJackpot = (e, rushSample) => resolve(e, draw(e, enqueue(e, e.start()), 0, rushSample));

test('left FIFO and per-route caps, integer sample boundaries, fixed outcomes and duplicate rejection', () => {
  const e = engineFor({}, b => { b.machine.lottery.normalHoldLimit = 2; });
  const idle = e.start(100);
  assert.equal(e.nextDraw(idle), null);
  assert.throws(() => enqueue(e, idle, 'right'), /route closed/);
  const queued = enqueue(e, enqueue(e, idle));
  assert.throws(() => enqueue(e, queued), /queue full/);
  assert.deepEqual(queued.holds.left, [1, 2]);
  assert.throws(() => apply(e, queued, 'draw', {holdId: 2, hitSample: 0}), /hold is not next/);
  for (const sample of [-1, 0.5, 10]) assert.throws(() => draw(e, queued, sample), /hitSample/);
  assert.throws(() => draw(e, queued, 0, 2), /rushSample/);
  assert.throws(() => draw(e, queued, 1, 0), /unexpected rushSample/);
  const request = event(queued, 'draw', {holdId: 1, hitSample: 1});
  const drawn = e.transition(queued, request);
  assert.deepEqual(e.transition(queued, request), drawn);
  assert.throws(() => e.transition(drawn, request), /seq/);
  assert.equal(drawn.pending.outcome, 'miss');
  assert.equal(drawn.resolvedSpins, 1);
  assert.equal(e.nextDraw(drawn), null);
  const resolved = resolve(e, drawn);
  assert.equal(resolved.lastResult.outcome, 'miss');
  assert.equal(e.nextDraw(resolved).holdId, 2);
  assert.throws(() => apply(e, resolved, 'pause', {atMs: 99}), /atMs/);
  assert.equal(queued.resolvedSpins, 0);
  assert.ok(Object.isFrozen(queued.holds.left));
});

test('jackpot rounds enforce time, admission cap and per-pocket award exactly once', () => {
  const e = engineFor();
  const round = firstJackpot(e, 0);
  assert.equal(round.phase, 'round');
  assert.equal(round.pending.outcome, 'jackpot');
  assert.throws(() => close(e, round, round.atMs), /still open/);
  assert.throws(() => entry(e, round, {round: 2}), /stale round/);
  assert.throws(() => entry(e, round, {pocketId: 'starter'}), /unknown attacker/);
  assert.throws(() => entry(e, round, {atMs: round.round.closesAtMs}), /window closed/);
  const third = entry(e, entry(e, entry(e, round)));
  assert.equal(third.awardedBalls, 15);
  assert.throws(() => entry(e, third), /window closed/);
  let next = close(e, third, third.atMs);
  assert.equal(next.round.number, 2);
  assert.throws(() => entry(e, next, {round: 1}), /stale round/);
  next = close(e, entry(e, next));
  assert.equal(next.phase, 'idle');
  assert.equal(next.mode, 'st');
  assert.equal(next.remaining, 1);
  assert.equal(next.lastResult.enterRush, true);
  assert.equal(next.awardedBalls, 20);
});

test('ST renewal does not consume an entry sample and residual holds switch back to normal odds', () => {
  const e = engineFor();
  const st = enqueue(e, enqueue(e, enqueue(e, complete(e, firstJackpot(e, 0))), 'right'), 'right');
  assert.deepEqual(e.nextDraw(st), {route: 'right', holdId: 3, hitDomain: 5, rushDomainOnHit: null});
  assert.throws(() => draw(e, st, 0, 0), /unexpected rushSample/);
  const renewed = complete(e, resolve(e, draw(e, st, 0)));
  assert.equal(renewed.mode, 'st');
  assert.equal(renewed.remaining, 1);
  const withCarry = enqueue(e, renewed, 'right');
  const residual = resolve(e, draw(e, withCarry, 1));
  assert.equal(residual.mode, 'residual');
  assert.equal(residual.remaining, 0);
  assert.equal(e.nextDraw(residual).hitDomain, 10);
  assert.equal(e.nextDraw(residual).route, 'right');
  assert.throws(() => enqueue(e, residual, 'right'), /route closed/);
  const normal = resolve(e, draw(e, residual, 1));
  assert.equal(normal.mode, 'normal');
  assert.equal(e.nextDraw(normal).route, 'left');
});

test('missed entry branches to time-short or normal, with explicit ST redraw and discard policies', () => {
  const e = engineFor({stOnJackpot: 'redraw', rightCarry: 'discard'}, b => { b.machine.lottery.rightHoldLimit = 2; });
  const short = complete(e, firstJackpot(e, 1));
  assert.equal(short.mode, 'time-short');
  assert.equal(short.remaining, 1);
  const queued = enqueue(e, enqueue(e, short, 'right'), 'right');
  assert.throws(() => enqueue(e, queued, 'right'), /queue full/);
  assert.equal(e.nextDraw(queued).hitDomain, 10);
  const cleared = resolve(e, draw(e, queued, 1));
  assert.equal(cleared.mode, 'normal');
  assert.equal(cleared.discardedHolds, 1);
  assert.equal(cleared.holds.right.length, 0);
  const st = enqueue(e, complete(e, firstJackpot(e, 0)), 'right');
  assert.equal(e.nextDraw(st).rushDomainOnHit, 2);
  assert.equal(complete(e, resolve(e, draw(e, st, 0, 1))).mode, 'time-short');
  const normal = engineFor({onMissedRush: 'normal'});
  assert.equal(complete(normal, firstJackpot(normal, 1)).mode, 'normal');
  const disabled = engineFor({}, b => { b.machine.lottery.stSpins = 0; b.machine.lottery.timeShortSpins = 0; });
  for (const sample of [0, 1]) assert.equal(complete(disabled, firstJackpot(disabled, sample)).mode, 'normal');
});

test('pause and end preserve a committed draw, reject invalid transitions and drain existing holds', () => {
  const e = engineFor();
  assert.throws(() => apply(e, e.start(), 'resume'), /cannot resume/);
  let s = draw(e, enqueue(e, enqueue(e, e.start())), 1);
  s = apply(e, s, 'pause');
  assert.throws(() => resolve(e, s), /no matching pending draw/);
  assert.throws(() => enqueue(e, s), /admission stopped/);
  s = apply(e, s, 'resume');
  assert.equal(s.pending.outcome, 'miss');
  s = apply(e, s, 'request-end');
  assert.throws(() => enqueue(e, s), /admission stopped/);
  assert.throws(() => apply(e, s, 'finish'), /pending play/);
  s = resolve(e, s);
  s = resolve(e, draw(e, s, 1));
  s = apply(e, s, 'finish');
  assert.equal(s.lifecycle, 'ended');
  assert.throws(() => apply(e, s, 'pause'), /already ended/);
});

test('saved events replay the same state and an incompatible definition or policy is rejected', () => {
  const e = engineFor();
  const initial = e.start(100);
  const events = [
    {type:'enqueue', route:'left', seq:1, atMs:101},
    {type:'draw', holdId:1, hitSample:0, rushSample:0, seq:2, atMs:104},
    {type:'resolve', holdId:1, seq:3, atMs:105},
  ];
  const snapshot = events.reduce(e.transition, initial);
  const replay = JSON.parse(JSON.stringify(events)).reduce(e.transition, engineFor().start(100));
  assert.deepEqual(replay, snapshot);
  const newer = engineFor({}, b => { b.machine.version++; });
  assert.throws(() => newer.nextDraw(snapshot), /incompatible state definition/);
  assert.throws(() => engineFor({rightCarry:'discard'}).nextDraw(snapshot), /incompatible state definition/);
  assert.throws(() => createPachinkoEngine(fixture(), {}), /choose an ST jackpot policy/);
});
