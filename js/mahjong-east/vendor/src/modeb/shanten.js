// モードB：シャンテン数・待ち・受け入れ・和了形の分解。手牌は34要素の枚数表。
import { KIND_COUNT, YAOCHU } from './tiles.js?v=web-227c57a2b6d9be82';

// 色ごと（萬子・筒子・索子・字牌）に、取れる「面子・塔子・雀頭」の組み合わせを求めて使い回す
const partCache = new Map();
function partStates(c, from, len, honor) {
  let key = honor ? 'z' : '';
  for (let i = 0; i < len; i++) key += c[from + i];
  const hit = partCache.get(key);
  if (hit) return hit;
  const a = c.slice(from, from + len);
  const seen = new Set();
  const out = [];
  const dfs = (i, m, t, p) => {
    while (i < len && a[i] === 0) i++;
    if (i === len) {
      const k = m * 100 + t * 10 + p;
      if (!seen.has(k)) { seen.add(k); out.push([m, t, p]); }
      return;
    }
    if (a[i] >= 3) { a[i] -= 3; dfs(i, m + 1, t, p); a[i] += 3; }
    if (!honor && i <= 6 && a[i + 1] && a[i + 2]) { a[i]--; a[i + 1]--; a[i + 2]--; dfs(i, m + 1, t, p); a[i]++; a[i + 1]++; a[i + 2]++; }
    if (a[i] >= 2) {
      a[i] -= 2;
      if (!p) dfs(i, m, t, 1);
      dfs(i, m, t + 1, p);
      a[i] += 2;
    }
    if (!honor && i <= 7 && a[i + 1]) { a[i]--; a[i + 1]--; dfs(i, m, t + 1, p); a[i]++; a[i + 1]++; }
    if (!honor && i <= 6 && a[i + 2]) { a[i]--; a[i + 2]--; dfs(i, m, t + 1, p); a[i]++; a[i + 2]++; }
    a[i]--; dfs(i, m, t, p); a[i]++;
  };
  dfs(0, 0, 0, 0);
  // 同じ雀頭の有無で、面子も塔子も多い組み合わせがあるものは使わない
  const kept = out.filter(([m, t, p]) => !out.some(([m2, t2, p2]) => p2 === p && m2 >= m && t2 >= t && (m2 > m || t2 > t)));
  partCache.set(key, kept);
  return kept;
}

/** 一般形（4面子1雀頭）のシャンテン数。melds＝副露の数 */
export function standardShanten(counts, melds = 0) {
  const parts = [partStates(counts, 0, 9, false), partStates(counts, 9, 9, false), partStates(counts, 18, 9, false), partStates(counts, 27, 7, true)];
  let best = 8;
  // 同じ部分和を内側のループで作り直さない。候補の列挙順・評価式は維持する。
  const [a, b, c, d] = parts;
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) {
    const p01 = a[i][2] + b[j][2];
    if (p01 > 1) continue;
    const m01 = melds + a[i][0] + b[j][0], t01 = a[i][1] + b[j][1];
    for (let k = 0; k < c.length; k++) {
      const p012 = p01 + c[k][2];
      if (p012 > 1) continue;
      const m012 = m01 + c[k][0], t012 = t01 + c[k][1];
      for (let l = 0; l < d.length; l++) {
        const pair = p012 + d[l][2];
        if (pair > 1) continue;
        const m = m012 + d[l][0];
        const t = Math.min(t012 + d[l][1], 4 - m);
        const value = 8 - 2 * m - t - pair;
        if (value < best) best = value;
      }
    }
  }
  return best;
}

/** 七対子のシャンテン数（同じ牌4枚は2対子と数えない） */
export function chiitoiShanten(counts) {
  let pairs = 0, kinds = 0;
  for (const n of counts) { if (n >= 2) pairs++; if (n >= 1) kinds++; }
  return 6 - pairs + Math.max(0, 7 - kinds);
}

/** 国士無双のシャンテン数 */
export function kokushiShanten(counts) {
  let kinds = 0, pair = 0;
  for (const k of YAOCHU) { if (counts[k]) kinds++; if (counts[k] >= 2) pair = 1; }
  return 13 - kinds - pair;
}

/** 3つの形の最小。副露があれば一般形のみ。−1は和了形 */
export function shanten(counts, melds = 0) {
  const s = standardShanten(counts, melds);
  if (melds) return s;
  return Math.min(s, chiitoiShanten(counts), kokushiShanten(counts));
}

/**
 * 3n+1枚の手の待ち（加えると和了形になる種類）。
 * 手の中で4枚使っている種類は待ちに含めない。
 */
export function waits(counts, melds = 0) {
  const out = [];
  for (let k = 0; k < KIND_COUNT; k++) {
    if (counts[k] >= 4) continue;
    counts[k]++;
    if (shanten(counts, melds) === -1) out.push(k);
    counts[k]--;
  }
  return out;
}

/**
 * 3n+1枚の手で、シャンテン数を1つ進める種類と残り枚数。
 * visible＝見えている枚数表（自分の手を含む）。省略時は自分の手だけ。
 */
export function ukeire(counts, melds = 0, visible = counts) {
  const base = shanten(counts, melds);
  const tiles = [];
  let total = 0;
  for (let k = 0; k < KIND_COUNT; k++) {
    if (counts[k] >= 4) continue;
    counts[k]++;
    const s = shanten(counts, melds);
    counts[k]--;
    if (s < base) {
      const left = Math.max(0, 4 - visible[k]);
      tiles.push({ kind: k, left });
      total += left;
    }
  }
  return { shanten: base, tiles, total };
}

/**
 * 和了形（3n+2枚）の分解。役・符の計算で使う。
 * 一般形は全ての分け方を返す：{type:'standard', pair, sets:[{type:'shuntsu'|'koutsu', kind}]}
 * 七対子・国士無双も形として返す（副露なしのとき）。
 */
export function decompose(counts, melds = 0) {
  const out = [];
  const c = counts.slice();
  const need = 4 - melds;
  const sets = [];
  const rec = (i) => {
    while (i < KIND_COUNT && c[i] === 0) i++;
    if (i === KIND_COUNT) { if (sets.length === need) out.push(sets.slice()); return; }
    if (c[i] >= 3) { c[i] -= 3; sets.push({ type: 'koutsu', kind: i }); rec(i); sets.pop(); c[i] += 3; }
    if (i < 27 && i % 9 <= 6 && c[i + 1] && c[i + 2]) {
      c[i]--; c[i + 1]--; c[i + 2]--;
      sets.push({ type: 'shuntsu', kind: i }); rec(i); sets.pop();
      c[i]++; c[i + 1]++; c[i + 2]++;
    }
  };
  const forms = [];
  for (let k = 0; k < KIND_COUNT; k++) {
    if (c[k] < 2) continue;
    c[k] -= 2;
    out.length = 0;
    rec(0);
    for (const s of out) forms.push({ type: 'standard', pair: k, sets: s });
    c[k] += 2;
  }
  if (!melds) {
    if (counts.filter((n) => n === 2).length === 7) forms.push({ type: 'chiitoi' });
    if (kokushiShanten(counts) === -1) forms.push({ type: 'kokushi' });
  }
  return forms;
}
