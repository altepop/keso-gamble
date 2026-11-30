// モードB（本格対局）：牌の表現。モードAの試合計算（src/engine/）とは独立。
// 種類は0〜33（萬子0-8・筒子9-17・索子18-26・字牌27-33＝東南西北白發中）。
// 実物の牌は0〜135で、種類＝id>>2。各5の最初の1枚（id 16/52/88）を赤5とする。

export const KIND_COUNT = 34;
export const TILE_COUNT = 136;
export const RED_IDS = Object.freeze([16, 52, 88]);
const SUITS = ['m', 'p', 's', 'z'];
const HONOR_JA = ['東', '南', '西', '北', '白', '發', '中'];
const SUIT_JA = { m: '萬', p: '筒', s: '索' };

export const kindOf = (id) => id >> 2;
export const isRed = (id) => RED_IDS.includes(id);
export const isHonor = (k) => k >= 27;
export const isTerminal = (k) => k < 27 && (k % 9 === 0 || k % 9 === 8);
export const isYaochu = (k) => isHonor(k) || isTerminal(k);
export const YAOCHU = Object.freeze([0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33]);

/** 種類の表記（例：5m、1z） */
export function kindName(k) {
  return `${k < 27 ? (k % 9) + 1 : k - 26}${SUITS[Math.floor(k / 9)]}`;
}

/** 画面向けの日本語名（例：五萬、東、赤五筒） */
export function kindJa(k, red = false) {
  if (isHonor(k)) return HONOR_JA[k - 27];
  const n = '一二三四五六七八九'[k % 9];
  return `${red ? '赤' : ''}${n}${SUIT_JA[SUITS[Math.floor(k / 9)]]}`;
}

/**
 * 「123m406p789s11z」形式を種類の配列へ。0は赤5（種類としては5）。
 * @returns {{kinds:number[], reds:number}}
 */
export function parseKinds(text) {
  const kinds = [];
  let reds = 0;
  let digits = [];
  for (const ch of String(text).replace(/\s+/g, '')) {
    if (/[0-9]/.test(ch)) { digits.push(Number(ch)); continue; }
    const s = SUITS.indexOf(ch);
    if (s < 0) throw new Error(`牌の表記が不正：${ch}`);
    for (const d of digits) {
      if (d === 0) { if (s === 3) throw new Error('字牌に赤はない'); reds++; }
      const n = d === 0 ? 5 : d;
      if (s === 3 ? n > 7 || n < 1 : n < 1) throw new Error(`牌の表記が不正：${d}${ch}`);
      kinds.push(s * 9 + n - 1);
    }
    digits = [];
  }
  if (digits.length) throw new Error('種類の文字がない数字がある');
  return { kinds, reds };
}

/** 種類の配列→34要素の枚数表 */
export function toCounts(kinds) {
  const c = new Array(KIND_COUNT).fill(0);
  for (const k of kinds) c[k]++;
  return c;
}

/** 表記→枚数表（テスト・デバッグ用） */
export const countsOf = (text) => toCounts(parseKinds(text).kinds);

/** 枚数表→表記 */
export function countsToText(c) {
  let out = '';
  for (let s = 0; s < 4; s++) {
    let part = '';
    for (let i = 0; i < (s === 3 ? 7 : 9); i++) part += String(i + 1).repeat(c[s * 9 + i]);
    if (part) out += part + SUITS[s];
  }
  return out;
}

/** ドラ表示牌の種類→ドラの種類 */
export function doraFromIndicator(k) {
  if (k < 27) return Math.floor(k / 9) * 9 + ((k % 9) + 1) % 9;
  if (k < 31) return 27 + ((k - 27 + 1) % 4);
  return 31 + ((k - 31 + 1) % 3);
}
