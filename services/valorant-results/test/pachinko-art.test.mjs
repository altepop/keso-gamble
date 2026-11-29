import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {CUES, renderCue} from '../../../pachinko/art/cues.js';
import {FILM_DURATION_MS, filmFrame, paintFilm} from '../../../pachinko/art/short-film.js';

const read = path => readFileSync(new URL('../../../' + path, import.meta.url));
const ledger = JSON.parse(read('pachinko/art/rights-ledger.json'));

test('Phase 12 records the origin, exact hash and static fallback for original materials', () => {
  assert.equal(ledger.status, 'prototype');
  const ids = new Set(ledger.assets.map(asset => asset.assetId));
  assert.equal(ids.size, ledger.assets.length);
  for (const asset of ledger.assets) {
    assert.match(asset.path, /^(pachinko\/art|tools\/pachinko-stage)\//);
    assert.ok(asset.source && asset.author && asset.license && asset.consent && asset.attribution);
    const contents = read(asset.path);
    assert.equal(asset.sha256, createHash('sha256').update(contents).digest('hex'));
    assert.equal(asset.bytes, contents.byteLength);
    assert.ok(asset.fallbackAssetId === null || ids.has(asset.fallbackAssetId));
  }
});

test('Phase 12 advances original scenes and moves shutters on a single bounded timeline', () => {
  assert.equal(filmFrame(-1).opening, 0);
  assert.ok(filmFrame(650).opening > 0 && filmFrame(650).opening < 1);
  assert.equal(filmFrame(1300).opening, 1);
  assert.equal(filmFrame(1999).cut.title, '工房の灯');
  assert.equal(filmFrame(2000).cut.title, '機関が動く');
  assert.equal(filmFrame(4100).cut.title, '街に灯が戻る');
  assert.deepEqual(filmFrame(0, true), filmFrame(FILM_DURATION_MS * 2));

  let paints = 0;
  const gradient = {addColorStop() {}};
  const context = {
    setTransform() {}, createLinearGradient: () => gradient, createRadialGradient: () => gradient,
    beginPath() {}, lineTo() {}, closePath() {}, fill() {}, arc() {}, save() {}, restore() {},
    translate() {}, rotate() {}, fillRect() { paints++; },
  };
  const canvas = {width: 640, height: 360, getContext: () => context};
  for (const time of [900, 2700, FILM_DURATION_MS]) paintFilm(canvas, filmFrame(time));
  assert.ok(paints > 0);
  const before = paints;
  paintFilm(canvas, filmFrame(FILM_DURATION_MS), true);
  assert.ok(paints > before);
});

test('Phase 12 produces bounded PCM cues for offline audition', () => {
  for (const [name, {durationMs}] of Object.entries(CUES)) {
    const bytes = renderCue(name);
    const data = new DataView(bytes.buffer);
    assert.equal(String.fromCharCode(...bytes.subarray(0, 4)), 'RIFF');
    assert.equal(String.fromCharCode(...bytes.subarray(8, 12)), 'WAVE');
    assert.equal(data.getUint16(20, true), 1);
    assert.equal(data.getUint16(22, true), 1);
    assert.equal(data.getUint32(24, true), 24000);
    assert.equal(data.getUint32(40, true), durationMs * 48);
    assert.equal(data.getInt16(44, true), 0);
    assert.equal(data.getInt16(bytes.length - 2, true), 0);
    let peak = 0;
    for (let i = 44; i < bytes.length; i += 2) peak = Math.max(peak, Math.abs(data.getInt16(i, true)));
    assert.ok(peak > 0 && peak <= 5243);
  }
  assert.throws(() => renderCue('missing'), /Unknown cue/);
});
