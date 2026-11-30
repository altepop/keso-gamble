// モードB：牌山と配牌。seedから同じ山を再現できる。
import { createRng } from '../engine/rng.js?v=web-ba1f1a1a1056e0e1';
import { TILE_COUNT } from './tiles.js?v=web-ba1f1a1a1056e0e1';

export const DEAD_WALL = 14;

/**
 * 136枚をシャッフルした山を作る。末尾14枚が王牌。
 * 王牌の並び：[0..3]が嶺上牌、[4..8]がドラ表示牌、[9..13]が裏ドラ表示牌。
 */
export function buildWall(seed) {
  const rng = createRng(seed);
  const tiles = Array.from({ length: TILE_COUNT }, (_, i) => i);
  for (let i = tiles.length - 1; i > 0; i--) {
    const j = rng.integer(i + 1);
    [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
  }
  const live = tiles.slice(0, TILE_COUNT - DEAD_WALL);
  const dead = tiles.slice(TILE_COUNT - DEAD_WALL);
  return {
    live,
    rinshan: dead.slice(0, 4),
    doraIndicators: dead.slice(4, 9),
    uraIndicators: dead.slice(9, 14),
  };
}

/**
 * 配牌：親(dealer)から4枚ずつ3周、その後1枚ずつ。親の第1ツモは配らない。
 * @returns {{hands:number[][], next:number}} hands[席]、nextは次にツモる山の位置
 */
export function deal(wall, dealer = 0) {
  const hands = [[], [], [], []];
  let p = 0;
  for (let round = 0; round < 3; round++) {
    for (let k = 0; k < 4; k++) {
      const seat = (dealer + k) % 4;
      hands[seat].push(...wall.live.slice(p, p + 4));
      p += 4;
    }
  }
  for (let k = 0; k < 4; k++) hands[(dealer + k) % 4].push(wall.live[p++]);
  return { hands, next: p };
}
