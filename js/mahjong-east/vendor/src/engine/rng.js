// シード付き疑似乱数（sfc32）。状態は4つのuint32で、セーブデータに保存・復元できる。
// 暗号用途ではない。ブラウザ/Node共通の純粋モジュール。

/** FNV-1a 32bit ハッシュ */
export function hash32(str) {
  let h = 0x811c9dc5;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** 複数の値から決定的なシードを作る（試合ID・年度・ステージなど） */
export function deriveSeed(...parts) {
  return hash32(parts.join('|'));
}

/** 人物などの恒久ID（名前のハッシュ。所属が変わっても不変） */
export function stableId(name) {
  return `p-${hash32(name).toString(36).padStart(7, '0')}`;
}

function splitmix32(a) {
  return () => {
    a |= 0; a = (a + 0x9e3779b9) | 0;
    let t = a ^ (a >>> 16); t = Math.imul(t, 0x21f0aaad);
    t ^= t >>> 15; t = Math.imul(t, 0x735a2d97);
    return ((t ^ (t >>> 15)) >>> 0);
  };
}

/**
 * @param {number|number[]} seedOrState 数値シード、または getState() で得た4要素配列
 */
export function createRng(seedOrState = 202627) {
  let a, b, c, d;
  if (Array.isArray(seedOrState)) {
    [a, b, c, d] = seedOrState.map((x) => x >>> 0);
  } else {
    const sm = splitmix32(seedOrState >>> 0);
    a = sm(); b = sm(); c = sm(); d = sm();
    for (let i = 0; i < 12; i++) raw();
  }
  function raw() {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return t >>> 0;
  }
  const next = () => raw() / 4294967296;
  return {
    next,
    integer: (max) => Math.floor(next() * max),
    range: (min, max) => min + next() * (max - min),
    chance: (p) => next() < p,
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    gaussian: () => gaussian({ next }),
    shuffle(arr) {
      const out = arr.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
    getState: () => [a >>> 0, b >>> 0, c >>> 0, d >>> 0],
  };
}

export function gaussian(rng) {
  const u = Math.max(1e-12, rng.next());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng.next());
}

/** 重み付き抽選。weights は非負 */
export function weightedIndex(rng, weights) {
  let total = 0;
  for (const w of weights) total += w;
  let r = rng.next() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r < 0) return i;
  }
  return weights.length - 1;
}
