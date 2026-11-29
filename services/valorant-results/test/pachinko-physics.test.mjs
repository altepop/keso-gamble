import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import test from 'node:test';
import {Miniflare} from 'miniflare';
import {benchmarkProbe, chooseAdder, createPhysicsProbe} from '../../../pachinko/physics-probe.js';

const board = JSON.parse(readFileSync(new URL('../../../tests/fixtures/pachinko/board.json', import.meta.url), 'utf8'));
const source = readFileSync(new URL('../../../pachinko/physics-probe.js', import.meta.url), 'utf8');

function empty() {
  return {...structuredClone(board), launch:{left:{xUm:100000,yUm:100000},right:{xUm:350000,yUm:100000}}, pins:[], windmills:[], rails:[], pockets:[]};
}

test('Phase 05 collisions with pins, axle and rails reverse the tested trajectory; sensor removes one ball', () => {
  for (const kind of ['pins', 'windmills', 'rails', 'pockets']) {
    const fixture = empty();
    if (kind === 'rails') fixture.rails = [{points:[{xUm:111000,yUm:0},{xUm:111000,yUm:200000}]}];
    else if (kind === 'pockets') fixture.pockets = [{id:'starter',center:{xUm:100000,yUm:95000}}];
    else fixture[kind] = [{center:{xUm:110000,yUm:90000},radiusUm:4000}];
    const probe = createPhysicsProbe(fixture);
    probe.launch('left', 100);
    probe.advance(4);
    const actual = probe.snapshot();
    if (kind === 'pockets') {
      assert.equal(actual.pockets.starter, 1);
      assert.equal(actual.balls.length, 0);
    } else {
      assert.ok(actual.counts[kind === 'windmills' ? 'wheels' : kind] > 0);
      assert.ok(actual.balls[0].vx < 0);
    }
  }
});

test('Phase 05 tick batching, active limit and expiration are deterministic', async () => {
  const fixture = empty();
  fixture.physics.maxActiveBalls = 1;
  fixture.physics.maxLifetimeMs = 40;
  const fallback = await chooseAdder({instantiate: async () => {throw Error('dynamic compilation unavailable');}});
  assert.equal(fallback.kind, 'js');
  const single = createPhysicsProbe(fixture);
  const chunked = createPhysicsProbe(fixture, fallback.add);
  for (const world of [single, chunked]) {
    assert.throws(() => world.launch('left', 101), /power/);
    assert.throws(() => world.launch('up', 0), /route/);
    assert.equal(world.launch('left', 0), true);
    assert.equal(world.launch('right', 100), false);
  }
  single.advance(4);
  for (let i = 0; i < 4; i++) chunked.advance(1);
  assert.deepEqual(single.snapshot(), chunked.snapshot());
  assert.equal(single.snapshot().counts.expired, 1);
  assert.equal(single.snapshot().balls.length, 0);
  assert.throws(() => single.advance(5001), /tick count/);
});

function workerCpu() {
  // Local Linux workerd process user+system ticks, excluding Node timestamps.
  if (process.platform !== 'linux') return null;
  try {
    const tasks = '/proc/' + process.pid + '/task/';
    const children = new Set(readdirSync(tasks).flatMap(tid => {
      try {return readFileSync(tasks + tid + '/children','utf8').trim().split(/\s+/).filter(Boolean);}
      catch {return [];}
    }));
    const workers = [...children].filter(pid => readFileSync('/proc/' + pid + '/comm','utf8').trim() === 'workerd');
    if (!workers.length) return null;
    const hz = Number(execFileSync('getconf', ['CLK_TCK'], {encoding:'utf8'}));
    return Object.fromEntries(workers.map(pid => {
      const stat = readFileSync('/proc/' + pid + '/stat','utf8');
      const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
      return [pid, (Number(fields[11]) + Number(fields[12])) * 1000 / hz];
    }));
  } catch {
    return null;
  }
}

test('Phase 05 local workerd uses the same trajectory at 1, 8 and 16 balls, with WASM or safe JS fallback', async () => {
  const runtime = new Miniflare({workers:[{config:{
    name:'pachinko-physics-probe', compatibilityDate:'2026-10-24',
    manifest:{mainModule:'worker.mjs',modules:{
      'worker.mjs':{type:'esm',contents:`import {benchmarkProbe,physicsFixture,prepareProbeBoard} from './physics.mjs';
        export default {async fetch(request) {
          const board = await request.json();
          if (new URL(request.url).pathname === '/cpu') {
            const workload = prepareProbeBoard(board);
            for (let i = 0; i < 15; i++) physicsFixture(workload, {balls:16});
            return new Response('ok');
          }
          return Response.json(await benchmarkProbe(board));
        }};`},
      'physics.mjs':{type:'esm', contents:source},
    }},
  }}]});
  try {
    const hostStart = performance.now();
    const request = path => runtime.dispatchFetch('http://localhost' + path, {method:'POST',body:JSON.stringify(board)});
    const response = await request('/');
    assert.equal(response.status, 200);
    const result = await response.json();
    const wallMs = performance.now() - hostStart;
    assert.ok(['wasm','js'].includes(result.kernel));
    const reference = await benchmarkProbe(board);
    assert.deepEqual(result.fixtures.map(x => x.reference), reference.fixtures.map(x => x.reference));
    const before = workerCpu(), cpuStart = performance.now();
    assert.equal((await request('/cpu')).status, 200);
    const after = workerCpu();
    const cpuMs = before && after && Object.keys(before).every(pid => Object.hasOwn(after,pid))
      ? Object.keys(before).reduce((sum, pid) => sum + after[pid] - before[pid], 0) : null;
    const sha = createHash('sha256').update(JSON.stringify(result.fixtures.map(x => x.reference))).digest('hex');
    console.log('PACHINKO_PHYSICS_WORKER ' + JSON.stringify({kernel:result.kernel, sha, wallMs, cpuMs, cpuRuns:15,
      cpuWallMs:performance.now()-cpuStart, fixtures:result.fixtures.map(({balls,durations}) => ({balls,durations}))}));
  } finally {
    await runtime.dispose();
  }
});
