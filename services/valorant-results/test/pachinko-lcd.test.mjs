import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createPachinkoEngine} from '../../../pachinko/engine.js';
import {createLcdTimeline, readLcdReceipt} from '../../../pachinko/lcd-timeline.js';

const json = path => JSON.parse(readFileSync(new URL('../../../' + path, import.meta.url), 'utf8'));
const fixture = name => json('tests/fixtures/pachinko/' + name + '.json');
const catalogue = json('pachinko/effects/first-prototype-lcd.json');
const machine = {...fixture('machine'), effects: {id: catalogue.id, version: catalogue.version}};
const bundle = {machine, board: fixture('board'), effects: catalogue, assets: fixture('assets')};
const engine = createPachinkoEngine(bundle, {stOnJackpot: 'renew', onMissedRush: 'normal', rightCarry: 'drain'});
const initial = engine.start();
const enqueue = engine.transition(initial, {type: 'enqueue', seq: 1, atMs: 0, route: 'left'});
const miss = engine.transition(enqueue, {type: 'draw', seq: 2, atMs: 0, holdId: 1, hitSample: 9});
const hit = engine.transition(enqueue, {type: 'draw', seq: 2, atMs: 0, holdId: 1, hitSample: 0, rushSample: 0});
const firstRound = engine.transition(hit, {type: 'resolve', seq: 3, atMs: 0, holdId: 1});
const nextRound = engine.transition(firstRound, {type: 'close-round', seq: 4, atMs: 5000, holdId: 1, round: 1});
const rush = engine.transition(nextRound, {type: 'close-round', seq: 5, atMs: 10000, holdId: 1, round: 2});

test('Phase 11 displays authoritative outcomes and only announces RUSH after the mode changes', () => {
  const source = [initial, miss, hit, firstRound, rush];
  const kinds = ['spin', 'miss', 'jackpot', 'round', 'rush'];
  for (let i = 0; i < kinds.length; i++) {
    const before = JSON.stringify(source[i]);
    const animated = createLcdTimeline(catalogue, source[i]);
    const reduced = createLcdTimeline(catalogue, source[i], {reduced: true});
    const a = animated.advance(2000);
    const b = reduced.snapshot();
    assert.equal(a.receipt.kind, kinds[i]);
    assert.equal(a.status, 'complete');
    assert.deepEqual(a.receipt, b.receipt);
    assert.equal(a.symbols, b.symbols);
    assert.equal(JSON.stringify(source[i]), before);
  }
  assert.equal(readLcdReceipt(hit).kind, 'jackpot');
  assert.equal(readLcdReceipt(nextRound).detail, 'ラウンド 2 ／ 入賞 0玉');
  assert.equal(readLcdReceipt(rush).detail, '残り 5回');
  assert.equal(readLcdReceipt(miss).symbols, '2 5 8');
});

test('Phase 11 uses a monotonic clock and pauses tracks together', () => {
  const player = createLcdTimeline(catalogue, miss, {now: 100});
  assert.equal(player.advance(100).symbols, '― ― ―');
  const paused = player.pause(550);
  assert.equal(paused.status, 'paused');
  assert.equal(paused.elapsed, 450);
  assert.equal(paused.values.find(value => value.property === 'opacity').value, 825);
  assert.deepEqual(player.advance(2000), paused);
  player.resume(3100);
  assert.equal(player.advance(3000).elapsed, 450);
  assert.equal(player.advance(3550).receipt.label, 'はずれ');
  assert.equal(player.snapshot().status, 'complete');
});

test('Phase 11 skip and cancel preserve the result and reject mismatched definitions', () => {
  const player = createLcdTimeline(catalogue, hit);
  assert.equal(player.advance(200).symbols, '― ― ―');
  const skipped = player.skip();
  assert.equal(skipped.symbols, '7 7 7');
  assert.equal(skipped.status, 'complete');
  assert.deepEqual(player.advance(5000), skipped);
  const cancelled = createLcdTimeline(catalogue, miss).cancel();
  assert.equal(cancelled.receipt.kind, 'miss');
  assert.equal(cancelled.status, 'cancelled');
  const wrong = {...catalogue, entries: catalogue.entries.filter(entry => entry.id !== 'jackpot')};
  assert.throws(() => createLcdTimeline(wrong, hit), /do not match/);
});
