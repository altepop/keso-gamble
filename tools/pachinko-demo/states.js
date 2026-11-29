import {createPachinkoEngine} from '../../pachinko/engine.js';
import {DEMO_POLICY} from './model.js';

// Replay the Phase 03 transitions with fixed inputs to cover modes that the
// current sample board does not produce on its own (including right holds).
export function makeDemoStates(bundle) {
  const engine = createPachinkoEngine(bundle, DEMO_POLICY);
  const apply = (game, event, atMs = game.atMs) => engine.transition(game, {...event, atMs, seq: game.eventSeq + 1});
  const start = engine.start();
  const left = apply(start, {type: 'enqueue', route: 'left'});
  const miss = apply(left, {type: 'draw', holdId: 1, hitSample: bundle.machine.lottery.normal.denominator - 1});
  const hit = apply(left, {type: 'draw', holdId: 1, hitSample: 0, rushSample: 0});
  const round = apply(hit, {type: 'resolve', holdId: 1});
  const closeAll = game => {
    while (game.round) game = apply(game, {type: 'close-round', holdId: game.pending.holdId, round: game.round.number}, game.round.closesAtMs);
    return game;
  };
  const st = closeAll(round);
  const shortHit = apply(left, {type: 'draw', holdId: 1, hitSample: 0, rushSample: bundle.machine.lottery.rushEntry.denominator - 1});
  const timeShort = closeAll(apply(shortHit, {type: 'resolve', holdId: 1}));
  const right = apply(timeShort, {type: 'enqueue', route: 'right'});
  let draining = timeShort;
  for (let index = 0; index < timeShort.remaining; index++) {
    const finalTurn = index + 1 === timeShort.remaining;
    draining = apply(draining, {type: 'enqueue', route: 'right'});
    if (finalTurn) draining = apply(draining, {type: 'enqueue', route: 'right'});
    const draw = engine.nextDraw(draining);
    draining = apply(draining, {type: 'draw', holdId: draw.holdId, hitSample: draw.hitDomain - 1});
    draining = apply(draining, {type: 'resolve', holdId: draw.holdId});
  }
  const paused = apply(left, {type: 'pause'});
  const resumed = apply(paused, {type: 'resume'});
  const settling = apply(start, {type: 'request-end'});
  const ended = apply(settling, {type: 'finish'});
  const rows = [
    ['normal', '通常', start],
    ['hold', '保留', left],
    ['spin', '図柄変動', miss],
    ['reach', 'リーチ（見本）', hit],
    ['miss', 'はずれ', apply(miss, {type: 'resolve', holdId: 1})],
    ['jackpot', '大当たり', hit],
    ['round', 'ラウンド消化', round],
    ['rush', 'RUSH／ST', st],
    ['time-short', '時短', timeShort],
    ['right', '右打ち・右保留', right],
    ['residual', '残保留', draining],
    ['empty', '玉切れ', start],
    ['paused', '中断', paused],
    ['offline', '通信切断（見本）', paused],
    ['resumed', '復元（見本）', resumed],
    ['settling', '精算待ち（デモ玉）', settling],
    ['ended', '終了', ended],
    ['maintenance', 'メンテナンス（見本）', start],
  ];
  return rows.map(([id, label, game]) => ({id, label, game, balls: id === 'empty' ? 0 : 12}));
}
