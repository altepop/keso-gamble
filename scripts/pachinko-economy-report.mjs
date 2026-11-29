import {readFileSync} from 'node:fs';
import {exactEconomy, simulateEconomy} from '../pachinko/economy-model.js';

const config = JSON.parse(readFileSync(new URL('../pachinko/economy-candidates.json', import.meta.url), 'utf8'));
const candidates = config.candidates.map((candidate, index) => {
  const profile = {...config.shared, ...candidate};
  return {
    id: candidate.id,
    exact: exactEconomy(profile),
    simulation: simulateEconomy(profile, 200000, 20261129 + index),
  };
});
const baseline = {...config.shared, ...config.candidates[1]};
const sensitivity = [
  {spinBalls: 4}, {spinBalls: 6}, {jackpotBalls: 350}, {jackpotBalls: 380},
  {maxBalls: 1000}, {spinLimit: 60}, {spinLimit: 180},
].map(change => ({change, exact: exactEconomy({...baseline, ...change})}));
console.log(JSON.stringify({schemaVersion: config.schemaVersion, candidates, sensitivity}, null, 2));
