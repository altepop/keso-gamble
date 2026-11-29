import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MAX_BOARD_BYTES, placeItem, readDraft, replaceItem, trialBoard, validateDraft} from '../../../tools/pachinko-editor/editor-model.js';

const template = Object.fromEntries(['machine','board','effects','assets'].map(kind => [
  kind, JSON.parse(readFileSync(new URL('../../../tests/fixtures/pachinko/' + kind + '.json', import.meta.url), 'utf8')),
]));
const draft = () => validateDraft({...template.board,id:'editor-draft'}, template);

test('Phase 06 applies valid changes and preserves the last valid board on rejected edits', () => {
  const board = draft();
  const point = {xUm:120000, yUm:150000};
  const next = replaceItem(board, 'pins', 0, placeItem(board.pins[0], point), template);
  assert.deepEqual(next.pins[0].center, point);
  assert.notDeepEqual(board.pins[0].center, point);
  assert.throws(() => replaceItem(next, 'pins', 0, {...next.pins[0], center:{...point,xUm:-1}}, template), /xUm/);
  assert.throws(() => replaceItem(next, 'pockets', 2, null, template), /unknown pocket/);
  assert.throws(() => replaceItem(next, 'pockets', 3, null, template), /requires one drain/);
  assert.throws(() => replaceItem(next, 'gates', 0, {...next.gates[0], pocketId:'unknown'}, template), /unknown pocket/);
  assert.deepEqual(next.pins[0].center, point);
});

test('Phase 06 translates a whole rail and round trips board version and pocket awards', () => {
  const board = draft();
  const rail = board.rails[0];
  const point = {xUm:10000,yUm:350000};
  const moved = placeItem(rail, point);
  assert.deepEqual(moved.points[0], point);
  assert.equal(moved.points[1].xUm - moved.points[0].xUm, rail.points[1].xUm - rail.points[0].xUm);
  const changed = {...replaceItem(board, 'rails', 0, moved, template),version:3};
  const saved = readDraft(JSON.stringify(changed), template);
  assert.deepEqual(saved, changed);
  assert.equal(saved.pockets[2].payoutBalls, board.pockets[2].payoutBalls);
  assert.throws(() => readDraft('あ'.repeat(MAX_BOARD_BYTES / 2), template), /256 KiB/);
  assert.throws(() => readDraft(JSON.stringify({...changed,schemaVersion:99}), template), /unsupported schema/);
});

test('Phase 06 trial only accepts supported geometry and active-ball budgets', () => {
  const board = draft();
  assert.deepEqual(trialBoard(board, template), board);
  assert.throws(() => trialBoard({...board,physics:{...board.physics,maxActiveBalls:17}}, template), /16玉/);
  assert.throws(() => trialBoard({...board,physics:{...board.physics,ballRadiusUm:499}}, template), /500/);
});
