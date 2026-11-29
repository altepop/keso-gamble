import {validateDefinitionBundle} from '../../pachinko/definitions.js';

export const MAX_BOARD_BYTES = 262144;
export const kinds = ['pins', 'rails', 'windmills', 'pockets', 'gates'];

export function validateDraft(board, template) {
  return validateDefinitionBundle({
    ...template, board,
    machine: {...template.machine, board: {id: board?.id, version: board?.version}},
  }).board;
}

export function readDraft(text, template) {
  if (new TextEncoder().encode(text).length > MAX_BOARD_BYTES) throw new RangeError('JSONは256 KiBまでです。');
  return validateDraft(JSON.parse(text), template);
}

export function replaceItem(board, kind, index, item, template) {
  if (!kinds.includes(kind)) throw new RangeError('盤面要素の種類を確認してください。');
  const items = board[kind].slice();
  if (!Number.isInteger(index) || index < 0 || index > items.length) throw new RangeError('編集対象を確認してください。');
  if (item === null) {
    if (index === items.length) throw new RangeError('削除対象がありません。');
    items.splice(index, 1);
  } else items[index] = item;
  return validateDraft({...board, [kind]: items}, template);
}

export function placeItem(item, point) {
  if (item.center) return {...item, center: point};
  if (!item.points?.length) return item;
  const origin = item.points[0];
  return {...item, points: item.points.map(p => ({
    xUm: p.xUm + point.xUm - origin.xUm, yUm: p.yUm + point.yUm - origin.yUm,
  }))};
}

export function trialBoard(board, template) {
  const valid = validateDraft(board, template);
  const segments = valid.rails.reduce((sum, rail) => sum + rail.points.length - 1, 0);
  if (valid.physics.maxActiveBalls > 16 || valid.pins.length + valid.windmills.length + segments + valid.pockets.length > 256 ||
      valid.physics.ballRadiusUm < 500 || valid.widthUm < 1000 || valid.heightUm < 1000) {
    throw new RangeError('試射は同時16玉、釘・風車・レール線分・入賞口の合計256件までです。半径500 µm以上の玉と、幅・高さ1,000 µm以上の盤面を使ってください。');
  }
  return valid;
}
