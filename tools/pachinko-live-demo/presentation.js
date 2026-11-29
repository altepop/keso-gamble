// Presentation randomness is independent of the already committed draw.
export function planPresentation(hit, special, random = Math.random, prior = [], queued = 0) {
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
  const windowMs = (special ? [1150,1450,1850] : queued >= 3 ? [2000,2250,2500] : [2400,3100,3800])[choice];
  const previewMs = hit ? (special ? 240 : 520) : choice === 2 ? (special ? 200 : 400) : 0;
  const stopMs = hit ? 0 : 230;
  return {
    stops: hit ? [symbol, symbol, symbol] : [left, middle, right],
    cue: hit ? 'flare' : choice === 2 ? 'signal' : 'plain',
    spinMs: windowMs - previewMs - stopMs,
    previewMs,
    stopMs,
    reachMs: hit ? [3500,5500,8500][choice] : 0,
    superMs: hit ? [6500,10500,16500][choice] : 0,
    tier: hit ? choice + 1 : 0,
  };
}

export function reelFaces(show, stage, elapsed, reduced) {
  const stops = show?.stops ?? [null, null, null];
  if (stage === 'idle') return stops;
  if (['miss','jackpot','round'].includes(stage)) return stops;
  if (stage === 'reach' || stage === 'super') {
    const middle = reduced ? null : (Math.floor(elapsed / (stage === 'super' ? 380 : 220)) % 9) + 1;
    return [stops[0], middle, stops[2]];
  }
  if (stage === 'spin') {
    const progress = elapsed / show.spinMs;
    const roll = Math.floor(elapsed / (progress > .68 ? 180 : 88));
    return stops.map((value, i) => progress >= .56 + i * .19 ? value : reduced ? null : (roll + i * 3) % 9 + 1);
  }
  return [null, null, null];
}
