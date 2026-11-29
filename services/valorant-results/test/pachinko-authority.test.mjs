import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {Miniflare} from 'miniflare';
import {createPachinkoAuthority} from '../../../pachinko/authority.js';
import {buildShotTraces} from '../../../pachinko/shot-traces.js';

const read = path => readFileSync(new URL('../../../' + path, import.meta.url), 'utf8');
const json = path => JSON.parse(read(path));
const fixture = name => json('tests/fixtures/pachinko/' + name + '.json');
const board = json('pachinko/boards/first-prototype.json');
const table = json('pachinko/boards/first-prototype-traces.json');
const machine = {...fixture('machine'), board: table.board};
const bundle = {board, machine, effects: fixture('effects'), assets: fixture('assets')};
const policy = {stOnJackpot: 'renew', onMissedRush: 'normal', rightCarry: 'drain'};
const authority = random => createPachinkoAuthority(bundle, policy, table, random);
const left = (seq, power) => ({seq, route: 'left', power});
const right = (seq, power) => ({seq, route: 'right', power});

test('Phase 10 checks every versioned trajectory against the fixed-step kernel', () => {
  assert.deepEqual(table, buildShotTraces(board));
  assert.equal(table.traces.left.length + table.traces.right.length, 202);
  assert.throws(() => createPachinkoAuthority(bundle, policy, {...table, board: {...table.board, version: 2}}, () => 0), /trajectory table/);
});

test('Phase 10 only accepts ordered input and rejects client-claimed results, time and excess shots', () => {
  const game = authority(() => 0);
  const initial = game.start(0);
  for (const extra of [{pocketId: 'starter'}, {holdId: 1}, {hitSample: 0}, {landsAtMs: 10}, {atMs: 0}]) {
    assert.throws(() => game.submit(initial, {...left(1, 25), ...extra}, 0), /shot command/);
  }
  for (const power of [-1, 25.5, 101, '25']) assert.throws(() => game.submit(initial, left(1, power), 0), /shot input/);
  assert.throws(() => game.submit(initial, right(1, 10), 0), /route closed/);
  let state = game.submit(initial, left(1, 18), 0).state;
  assert.throws(() => game.submit(state, left(1, 25), 600), /shot sequence/);
  assert.throws(() => game.submit(state, left(3, 25), 600), /shot sequence/);
  assert.throws(() => game.submit(state, left(2, 25), 599), /shot limit/);
  assert.throws(() => game.advance(state, -1), /server clock/);
  for (let seq = 2; seq <= 16; seq++) state = game.submit(state, left(seq, 18), (seq - 1) * 600).state;
  assert.throws(() => game.submit(state, left(17, 18), 9600), /shot limit/);
  const finished = game.advance(state, 25000);
  assert.equal(finished.arrivals.length, 16);
  assert.deepEqual(finished.state.game.holds.left, []);
  assert.throws(() => game.draw(finished.state, 25000), /no draw ready/);
});

test('Phase 10 queues arrivals by hit time, breaks ties by shot sequence and draws holds in order', () => {
  let samples = 0;
  const game = authority(domain => { samples++; return domain - 1; });
  let state = game.submit(game.start(), left(1, 25), 0).state;
  assert.throws(() => game.draw(state, 689), /no draw ready/);
  state = game.submit(state, left(2, 6), 600).state;
  state = game.submit(state, left(3, 64), 1220).state;
  const frame = game.advance(state, 1960);
  assert.deepEqual(frame.arrivals.map(({seq, landsAtMs, holdId}) => [seq, landsAtMs, holdId]),
    [[2, 1290, 1], [1, 1960, 2], [3, 1960, 3]]);
  const drawn = game.draw(frame.state, 1960).state;
  assert.equal(drawn.game.pending.holdId, 1);
  assert.throws(() => game.draw(drawn, 1960), /no draw ready/);
  assert.equal(samples, 1);
  const resolved = game.resolve(drawn, 1960).state;
  assert.equal(resolved.game.lastResult.outcome, 'miss');
  assert.equal(game.draw(resolved, 1960).state.game.pending.holdId, 2);
});

test('Phase 10 full holds and a closed attacker cannot add rewards', () => {
  const oneRound = {...bundle, machine: {...machine, lottery: {...machine.lottery, rounds: 1}}};
  const game = createPachinkoAuthority(oneRound, policy, table, () => 0);
  let state = game.start();
  for (let seq = 1; seq <= 5; seq++) state = game.submit(state, left(seq, 25), (seq - 1) * 3000).state;
  const full = game.advance(state, 15000);
  assert.equal(full.arrivals[0].holdId, null);
  assert.deepEqual(full.state.game.holds.left, [1, 2, 3, 4]);
  assert.throws(() => game.resolve(full.state, 15000), /no draw/);
  state = game.resolve(game.draw(full.state, 15000).state, 15000).state;
  state = game.submit(state, right(6, 10), 15000).state;
  const lastShot = game.submit(state, right(7, 10), 19030);
  const arrivals = game.advance(lastShot.state, 20000);
  assert.deepEqual([...lastShot.arrivals, ...arrivals.arrivals].map(x => x.creditedRound), [1, null]);
  assert.equal(arrivals.state.game.awardedBalls, board.pockets.find(p => p.type === 'attacker').payoutBalls);
  assert.equal(arrivals.state.game.mode, 'st');
});

test('Phase 10 closes a full round before admitting the next attacker arrival', () => {
  const game = authority(() => 0);
  let state = game.submit(game.start(), left(1, 25), 0).state;
  state = game.resolve(game.draw(state, 1960).state, 1960).state;
  for (let seq = 2; seq <= 4; seq++) {
    state = game.submit(state, right(seq, 10), 1960 + (seq - 2) * 600).state;
  }
  const result = game.advance(state, 4130);
  assert.equal(result.state.game.round.number, 2);
  assert.equal(result.state.game.round.entries, 0);
  assert.equal(result.state.game.awardedBalls, board.pockets.find(p => p.type === 'attacker').payoutBalls * 3);
});

function runIntegration(create, setup, rules, traces) {
  const game = create(setup, rules, traces, () => 0);
  let state = game.submit(game.start(), {seq: 1, route: 'left', power: 25}, 0).state;
  state = game.draw(state, 1960).state;
  state = game.resolve(state, 1960).state;
  state = game.submit(state, {seq: 2, route: 'right', power: 10}, 1960).state;
  return game.advance(state, 2930);
}

test('Phase 10 isolated workerd agrees with Node on holds, result sequence and attacker credit', async () => {
  const source = ['authority.js', 'engine.js', 'definitions.js'].map(name =>
    [name, {type: 'esm', contents: read('pachinko/' + name)}]);
  const worker = `import {createPachinkoAuthority} from './authority.js';
    const run = ${runIntegration.toString()};
    const setup = ${JSON.stringify(bundle)};
    const rules = ${JSON.stringify(policy)};
    const traces = ${JSON.stringify(table)};
    export default {fetch() {
      const started = performance.now();
      const result = run(createPachinkoAuthority, setup, rules, traces);
      return Response.json({result, elapsedMs: performance.now() - started});
    }};`;
  const runtime = new Miniflare({workers: [{config: {
    name: 'pachinko-authority-test', compatibilityDate: '2026-10-24',
    manifest: {mainModule: 'worker.mjs', modules: {
      ...Object.fromEntries(source), 'worker.mjs': {type: 'esm', contents: worker},
    }},
  }}]});
  try {
    const response = await runtime.dispatchFetch('http://localhost/');
    assert.equal(response.status, 200);
    const {result, elapsedMs} = await response.json();
    assert.deepEqual(result, runIntegration(createPachinkoAuthority, bundle, policy, table));
    assert.equal(result.arrivals[0].creditedRound, 1);
    console.log('PACHINKO_AUTHORITY_WORKER ' + JSON.stringify({elapsedMs, physicsReplaysPerRequest: 0}));
  } finally {
    await runtime.dispose();
  }
});
