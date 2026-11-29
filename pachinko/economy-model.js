// Offline Phase 04 model. Each step consumes one completed draw.
export function formalEconomy(config) {
  const {id, baseCandidateId, stSpins} = config.formal;
  const candidate = config.candidates.find(item => item.id === baseCandidateId);
  if (!candidate) throw new RangeError('Unknown formal economy baseline: ' + baseCandidateId);
  const profile = {...config.shared, ...candidate, id, stSpins};
  check(profile);
  return profile;
}
const MAX_PROFILES_SPINS = 500;
const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;

function check(p) {
  for (const [name, min, max] of [
    ['loanKp', 1, 10000], ['loanBalls', 1, 10000], ['spinBalls', 1, 100],
    ['normalDenominator', 1, 10000], ['stDenominator', 1, 10000],
    ['entryNumerator', 0, 100], ['stSpins', 0, 100], ['shortSpins', 0, 100],
    ['jackpotBalls', 0, 10000], ['maxBalls', 1, 10000],
    ['spinLimit', 1, MAX_PROFILES_SPINS], ['exchangeKpNumerator', 1, 10000], ['exchangeBallDenominator', 1, 10000],
  ]) {
    if (!integer(p[name], min, max)) throw new RangeError('Invalid ' + name);
  }
  if (p.loanBalls > p.maxBalls || p.loanBalls < p.spinBalls) throw new RangeError('Invalid starting balls');
}

const netKp = (p, balls) => Math.floor(balls * p.exchangeKpNumerator / p.exchangeBallDenominator) - p.loanKp;

function afterMiss(mode, remaining) {
  return remaining > 1 ? [mode, remaining - 1] : ['normal', 0];
}

function afterHit(p, balls, enters) {
  const unbounded = balls + p.jackpotBalls;
  const mode = enters && p.stSpins ? 'st' : !enters && p.shortSpins ? 'short' : 'normal';
  const remaining = mode === 'st' ? p.stSpins : mode === 'short' ? p.shortSpins : 0;
  return {balls: Math.min(p.maxBalls, unbounded), mode, remaining, clipped: Math.max(0, unbounded - p.maxBalls)};
}

function quantile(histogram, total, probability) {
  let cumulative = 0;
  for (const [net, weight] of [...histogram].sort(([a], [b]) => a - b)) {
    cumulative += weight;
    if (cumulative >= total * probability - 1e-12) return net;
  }
  throw new Error('Incomplete distribution');
}

function summarize(histogram, total, tally) {
  let sum = 0, squares = 0, wins = 0, losses = 0, zeroReturn = 0;
  for (const [net, weight] of histogram) {
    sum += weight * net;
    squares += weight * net * net;
    if (net > 0) wins += weight;
    if (net < 0) losses += weight;
    if (net === -tally.loanKp) zeroReturn += weight;
  }
  const meanNetKp = sum / total;
  return {
    meanNetKp, returnPct: 100 * (meanNetKp + tally.loanKp) / tally.loanKp,
    sdNetKp: Math.sqrt(Math.max(0, squares / total - meanNetKp ** 2)),
    winPct: 100 * wins / total, lossPct: 100 * losses / total, exhaustedPct: 100 * zeroReturn / total,
    q05: quantile(histogram, total, .05), median: quantile(histogram, total, .5), q95: quantile(histogram, total, .95), q99: quantile(histogram, total, .99),
    meanSpins: tally.spins / total, meanJackpots: tally.hits / total,
    meanClippedBalls: tally.clipped / total, spinLimitPct: 100 * tally.atLimit / total,
  };
}

export function exactEconomy(p) {
  check(p);
  let live = new Map();
  const histogram = new Map();
  const tally = {loanKp: p.loanKp, spins: 0, hits: 0, clipped: 0, atLimit: 0};
  function add(next, balls, mode, remaining, weight) {
    if (weight === 0) return;
    const key = balls + ':' + mode + ':' + remaining;
    const prior = next.get(key);
    if (prior) prior.weight += weight;
    else next.set(key, {balls, mode, remaining, weight});
  }
  add(live, p.loanBalls, 'normal', 0, 1);
  for (let draw = 0; live.size && draw <= p.spinLimit; draw++) {
    const next = new Map();
    for (const {balls, mode, remaining, weight} of live.values()) {
      if (balls < p.spinBalls || draw === p.spinLimit) {
        const net = netKp(p, balls);
        histogram.set(net, (histogram.get(net) ?? 0) + weight);
        if (draw === p.spinLimit) tally.atLimit += weight;
        continue;
      }
      tally.spins += weight;
      const cost = balls - p.spinBalls;
      const hit = 1 / (mode === 'st' ? p.stDenominator : p.normalDenominator);
      const entry = mode === 'st' ? 1 : p.entryNumerator / 100;
      const [missMode, missRemaining] = afterMiss(mode, remaining);
      add(next, cost, missMode, missRemaining, weight * (1 - hit));
      tally.hits += weight * hit;
      for (const [enters, chance] of [[true, entry], [false, 1 - entry]]) {
        const result = afterHit(p, cost, enters);
        const probability = weight * hit * chance;
        add(next, result.balls, result.mode, result.remaining, probability);
        tally.clipped += result.clipped * probability;
      }
    }
    live = next;
  }
  const mass = [...histogram.values()].reduce((a, b) => a + b, 0);
  if (Math.abs(mass - 1) > 1e-9) throw new Error('Probability mass lost');
  return summarize(histogram, mass, tally);
}

// Local reproducible simulation only. Browser/Worker settlement must use its
// own authoritative randomness. Rejection avoids modulo bias in the fixture.
function createSampler(seed) {
  let state = seed >>> 0;
  return modulus => {
    const limit = 4294967296 - 4294967296 % modulus;
    do {
      // Full-period 32-bit LCG for reproducible comparison.
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    } while (state >= limit);
    // Scale the accepted range rather than using low LCG bits directly.
    return Math.floor(state / (limit / modulus));
  };
}

export function simulateEconomy(p, sessions, seed) {
  check(p);
  if (!integer(sessions, 1, 1000000) || !integer(seed, 0, 4294967295)) throw new RangeError('Invalid simulation controls');
  const random = createSampler(seed);
  const histogram = new Map();
  const tally = {loanKp: p.loanKp, spins: 0, hits: 0, clipped: 0, atLimit: 0};
  for (let session = 0; session < sessions; session++) {
    let balls = p.loanBalls, mode = 'normal', remaining = 0, draws = 0;
    while (balls >= p.spinBalls && draws < p.spinLimit) {
      balls -= p.spinBalls;
      draws++;
      const domain = mode === 'st' ? p.stDenominator : p.normalDenominator;
      if (random(domain) === 0) {
        const enters = mode === 'st' || random(100) < p.entryNumerator;
        const result = afterHit(p, balls, enters);
        ({balls, mode, remaining} = result);
        tally.hits++;
        tally.clipped += result.clipped;
      } else {
        [mode, remaining] = afterMiss(mode, remaining);
      }
    }
    if (draws === p.spinLimit) tally.atLimit++;
    tally.spins += draws;
    const net = netKp(p, balls);
    histogram.set(net, (histogram.get(net) ?? 0) + 1);
  }
  const metrics = summarize(histogram, sessions, tally);
  return {...metrics, sessions, seed, meanStandardError: metrics.sdNetKp / Math.sqrt(sessions)};
}
