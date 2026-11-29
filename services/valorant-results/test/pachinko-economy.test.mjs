import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {exactEconomy, formalEconomy, simulateEconomy} from '../../../pachinko/economy-model.js';
import {createPachinkoEngine} from '../../../pachinko/engine.js';

const config = JSON.parse(readFileSync(new URL('../../../pachinko/economy-candidates.json', import.meta.url), 'utf8'));
const base = {...config.shared, ...config.candidates[1]};
const closeTo = (actual, expected, delta = 1e-8) => assert.ok(Math.abs(actual - expected) < delta, `${actual} differs from ${expected}`);

test('Phase 04 probability propagation agrees with a hand-calculated two-draw distribution', () => {
  const profile = {...base, loanBalls: 10, loanKp: 10, normalDenominator: 2, stDenominator: 1,
    entryNumerator: 100, jackpotBalls: 5, stSpins: 1, spinLimit: 2};
  // first hit => guaranteed second hit, net 0; first miss then hit => net -5;
  // two misses => net -10, with probabilities 1/2, 1/4 and 1/4.
  const result = exactEconomy(profile);
  closeTo(result.meanNetKp, -3.75);
  closeTo(result.sdNetKp, Math.sqrt(31.25 - 3.75 ** 2));
  closeTo(result.exhaustedPct, 25);
  closeTo(result.lossPct, 50);
  assert.equal(result.q05, -10);
  assert.equal(result.q95, 0);
});

test('Phase 04 deterministic payout and clipping match the Phase 03 round awards', () => {
  const bundle = Object.fromEntries(['machine', 'board', 'effects', 'assets'].map(kind => [
    kind, JSON.parse(readFileSync(new URL('../../../tests/fixtures/pachinko/' + kind + '.json', import.meta.url), 'utf8')),
  ]));
  bundle.machine.lottery.rounds = 2;
  bundle.machine.lottery.roundEntryLimit = 1;
  bundle.board.pockets.find(p => p.id === 'attacker').payoutBalls = 180;
  const engine = createPachinkoEngine(bundle, {stOnJackpot:'renew', onMissedRush:'time-short', rightCarry:'drain'});
  let state = engine.start();
  const send = (type, data) => state = engine.transition(state, {type, seq:state.eventSeq + 1, atMs:state.atMs, ...data});
  send('enqueue', {route:'left'});
  send('draw', {holdId:1, hitSample:0, rushSample:0});
  send('resolve', {holdId:1});
  for (const round of [1, 2]) {
    send('attacker-entry', {holdId:1, round, pocketId:'attacker'});
    send('close-round', {holdId:1, round});
  }
  assert.equal(state.mode, 'st');
  assert.equal(state.awardedBalls, base.jackpotBalls);
  const guaranteed = {...base, normalDenominator:1, entryNumerator:100, maxBalls:250, spinLimit:1};
  const result = exactEconomy(guaranteed);
  closeTo(result.meanNetKp, Math.min(250, 100 - 5 + state.awardedBalls) - 100);
  closeTo(result.meanClippedBalls, 205);
  closeTo(result.spinLimitPct, 100);
  closeTo(exactEconomy({...guaranteed, exchangeKpNumerator:19, exchangeBallDenominator:20}).meanNetKp, 137);
});

test('Phase 04 seeded trials corroborate exact probabilities and reject invalid model limits', () => {
  for (const [index, candidate] of config.candidates.entries()) {
    const profile = {...config.shared, ...candidate};
    const theory = exactEconomy(profile);
    const measured = simulateEconomy(profile, 25000, 20261129 + index);
    assert.ok(Math.abs(measured.meanNetKp - theory.meanNetKp) < 6 * measured.meanStandardError);
    assert.ok(Math.abs(measured.winPct - theory.winPct) < 1);
  }
  assert.throws(() => exactEconomy({...base, spinBalls: 0}), /spinBalls/);
  assert.throws(() => simulateEconomy(base, 0, 0), /simulation controls/);
});

test('the approved B profile only extends ST and reproduces its 200,000-session report', () => {
  const profile = formalEconomy(config);
  assert.deepEqual(profile, {...base, id:'b-st60', stSpins:60});
  const exact = exactEconomy(profile);
  const trial = simulateEconomy(profile, 200000, 20261130);
  closeTo(exact.returnPct, 94.55665717769465);
  assert.deepEqual([exact.q95, exact.q99], [840, 1560]);
  assert.ok(Math.abs(exact.meanNetKp - trial.meanNetKp) <= 1.96 * trial.meanStandardError);
  console.log('PACHINKO_FORMAL_ECONOMY ' + JSON.stringify({id:profile.id, exact, trial}));
});
