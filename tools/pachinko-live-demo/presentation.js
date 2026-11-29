// Presentation randomness is independent of the already committed draw.
export function planPresentation(hit, special, random = Math.random, prior = []) {
  const pick = count => Math.floor(random() * count);
  const choice = pick(3);
  const left = pick(9) + 1;
  const middle = pick(9) + 1;
  let right = (left + pick(8)) % 9 + 1;
  if (!hit && left === prior[0] && middle === prior[1] && right === prior[2]) {
    right = right % 9 + 1;
    if (right === left) right = right % 9 + 1;
  }
  const symbol = [3, 5, 7][choice];
  return {
    stops: hit ? [symbol, symbol, symbol] : [left, middle, right],
    cue: hit ? 'flare' : choice === 2 ? 'signal' : 'plain',
    spinMs: (special ? [280, 390, 530] : [430, 660, 930])[choice],
    previewMs: hit ? 650 : choice === 2 ? 420 : 0,
  };
}

export function reelFaces(show, stage, elapsed, reduced) {
  const stops = show?.stops ?? [null, null, null];
  if (stage === 'idle') return stops;
  if (['miss','jackpot','round'].includes(stage)) return stops;
  if (stage === 'reach' || stage === 'super') {
    const middle = reduced ? null : (Math.floor(elapsed / (stage === 'super' ? 290 : 175)) % 9) + 1;
    return [stops[0], middle, stops[2]];
  }
  if (stage === 'spin') {
    const progress = elapsed / show.spinMs;
    const roll = Math.floor(elapsed / (progress > .68 ? 138 : 68));
    return stops.map((value, i) => progress >= .56 + i * .19 ? value : reduced ? null : (roll + i * 3) % 9 + 1);
  }
  return [null, null, null];
}
