const EFFECT_CLASS = {spin: 'spin', miss: 'miss', jackpot: 'jackpot', round: 'jackpot', rush: 'rush'};
const LABELS = {spin: '通常図柄', miss: 'はずれ', jackpot: '大当たり', round: 'ラウンド進行', rush: 'RUSH'};
const SYMBOLS = {spin: '― ― ―', miss: '2 5 8', jackpot: '7 7 7', round: '7 7 7', rush: '― ― ―'};

// Project already committed engine state into the LCD. A jackpot promising
// entry does not get a RUSH cue until the engine actually enters ST.
export function readLcdReceipt(game) {
  let kind;
  let detail = '';
  if (game.phase === 'round' && game.pending?.outcome === 'jackpot' && game.round) {
    kind = 'round';
    detail = 'ラウンド ' + game.round.number + ' ／ 入賞 ' + game.round.entries + '玉';
  } else if (game.phase === 'drawn' || (game.phase === 'idle' && game.mode !== 'st' && game.lastResult)) {
    const draw = game.phase === 'drawn' ? game.pending : game.lastResult;
    if (draw?.outcome !== 'miss' && draw?.outcome !== 'jackpot') throw new RangeError('Invalid confirmed result');
    kind = draw.outcome;
  } else if (game.phase === 'idle' && game.mode === 'st') {
    kind = 'rush';
    detail = '残り ' + game.remaining + '回';
    if (game.lastResult?.outcome === 'miss') detail += ' ／ 直前の結果 はずれ';
  } else if (game.phase === 'idle') {
    kind = 'spin';
  } else {
    throw new RangeError('Unsupported LCD state');
  }
  return Object.freeze({kind, label: LABELS[kind], detail, symbols: SYMBOLS[kind]});
}

function valueAt(frames, elapsed) {
  const right = frames.findIndex(frame => frame.atMs > elapsed);
  if (right === 0) return frames[0].value;
  if (right === -1) return frames.at(-1).value;
  const a = frames[right - 1], b = frames[right];
  if (b.ease === 'step') return a.value;
  const t = (elapsed - a.atMs) / (b.atMs - a.atMs);
  const progress = b.ease === 'ease-in-out' ? t * t * (3 - 2 * t) : t;
  return a.value + (b.value - a.value) * progress;
}

export function createLcdTimeline(catalogue, game, {now = 0, reduced = false} = {}) {
  if (!Number.isFinite(now)) throw new RangeError('Invalid timeline clock');
  const receipt = readLcdReceipt(game);
  const byId = new Map(catalogue.entries.map(entry => [entry.id, entry]));
  const original = byId.get(receipt.kind);
  const accepted = EFFECT_CLASS[receipt.kind];
  const valid = entry => entry?.resultClasses.includes(accepted);
  if (!valid(original)) throw new RangeError('Effect and result do not match');
  const effect = reduced ? byId.get(original.fallbackId) : original;
  if (!valid(effect)) throw new RangeError('Invalid reduced effect');
  const tracks = effect.tracks.map(({target, property, keyframes}) => ({
    target, property, keyframes: keyframes.map(frame => ({...frame})),
  }));
  const duration = effect.durationMs;
  let elapsed = 0;
  let last = now;
  let status = duration ? 'playing' : 'complete';

  function snapshot() {
    const finished = status === 'complete' || status === 'cancelled';
    const values = tracks.map(({target, property, keyframes}) =>
      ({target, property, value: valueAt(keyframes, finished ? duration : elapsed)}));
    return {status, elapsed, duration, values, receipt,
      symbols: finished ? receipt.symbols : SYMBOLS.spin,
      accessibleLabel: effect.accessibleLabel};
  }

  function advance(time) {
    if (!Number.isFinite(time)) throw new RangeError('Invalid timeline clock');
    const next = Math.max(time, last);
    if (status === 'playing') {
      elapsed = Math.min(duration, elapsed + next - last);
      if (elapsed === duration) status = 'complete';
    }
    last = next;
    return snapshot();
  }

  function pause(time) {
    advance(time);
    if (status === 'playing') status = 'paused';
    return snapshot();
  }

  function resume(time) {
    advance(time);
    if (status === 'paused') status = 'playing';
    return snapshot();
  }

  function finish(outcome) {
    if (status === 'playing' || status === 'paused') {
      status = outcome;
      elapsed = duration;
    }
    return snapshot();
  }

  return {snapshot, advance, pause, resume, skip: () => finish('complete'), cancel: () => finish('cancelled')};
}
