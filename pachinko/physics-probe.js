// Isolated geometry probe. Distances are integer micrometres. Velocities
// are displacement per fixed tick, so rendering time never enters the kernel.
const MAX_VELOCITY = 16000;
const MAX_SUBSTEPS = 64;
const LIMIT_TICKS_PER_CALL = 5000;
const GRAVITY = 150;
const addInteger = (a, b) => a + b;
const capVelocity = n => Math.max(-MAX_VELOCITY, Math.min(MAX_VELOCITY, n));

function integer(value, min, max, name) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new RangeError('Invalid ' + name);
}

function closest(point, line) {
  const dx = line.to.xUm - line.from.xUm;
  const dy = line.to.yUm - line.from.yUm;
  const lengthSquared = dx * dx + dy * dy;
  if (!lengthSquared) return line.from;
  const progress = ((point.x - line.from.xUm) * dx + (point.y - line.from.yUm) * dy) / lengthSquared;
  const t = Math.max(0, Math.min(1, progress));
  return {xUm: line.from.xUm + Math.trunc(t * dx), yUm: line.from.yUm + Math.trunc(t * dy)};
}

function hit(point, centre, radius) {
  const dx = point.x - centre.xUm, dy = point.y - centre.yUm;
  return dx * dx + dy * dy <= radius * radius;
}

function rebound(ball, centre, beforeX, beforeY) {
  const nx = ball.x - centre.xUm, ny = ball.y - centre.yUm;
  const lengthSquared = nx * nx + ny * ny;
  const dot = ball.vx * nx + ball.vy * ny;
  if (!lengthSquared) {
    ball.vx = -Math.trunc(ball.vx * 3 / 4);
    ball.vy = -Math.trunc(ball.vy * 3 / 4);
  } else if (dot < 0) {
    const factor = 2 * dot / lengthSquared;
    ball.vx = capVelocity(Math.trunc((ball.vx - factor * nx) * 3 / 4));
    ball.vy = capVelocity(Math.trunc((ball.vy - factor * ny) * 3 / 4));
  }
  ball.x = beforeX;
  ball.y = beforeY;
}

export function createPhysicsProbe(input, add = addInteger) {
  // Callers use a Phase 02 verified board. This envelope bounds substeps and
  // keeps every integrated coordinate in the signed i32 range.
  const board = JSON.parse(JSON.stringify(input));
  const {widthUm: width, heightUm: height, physics} = board;
  const {ballRadiusUm: radius, stepUs, maxActiveBalls, maxLifetimeMs, inputSteps} = physics;
  integer(width, 1000, 2000000, 'width');
  integer(height, 1000, 2000000, 'height');
  integer(radius, 500, Math.floor(Math.min(width, height) / 2), 'radius');
  integer(stepUs, 1000, 50000, 'step');
  integer(maxActiveBalls, 1, 64, 'active limit');
  integer(maxLifetimeMs, 1, 120000, 'lifetime');
  integer(inputSteps, 2, 1024, 'input steps');
  const lifetime = Math.ceil(maxLifetimeMs * 1000 / stepUs);
  const circles = [...board.pins, ...board.windmills];
  const lines = board.rails.flatMap(rail => rail.points.slice(1).map((to, i) => ({from: rail.points[i], to})));
  const balls = [];
  const counts = {launched: 0, peakActive: 0, pins: 0, wheels: 0, rails: 0, walls: 0, out: 0, expired: 0};
  const pockets = Object.fromEntries(board.pockets.map(p => [p.id, 0]));
  let tick = 0;

  function launch(route, power) {
    if (route !== 'left' && route !== 'right') throw new RangeError('Invalid launch route');
    integer(power, 0, inputSteps - 1, 'power');
    if (balls.length >= maxActiveBalls) return false;
    const {xUm, yUm} = board.launch[route];
    const sign = route === 'left' ? 1 : -1;
    balls.push({
      id: ++counts.launched, x: xUm, y: yUm,
      vx: sign * (1000 + Math.trunc(power * 5000 / (inputSteps - 1))),
      vy: -3000 - Math.trunc(power * 5000 / (inputSteps - 1)), age: 0,
    });
    counts.peakActive = Math.max(counts.peakActive, balls.length);
    return true;
  }

  function move(ball) {
    ball.vy = capVelocity(ball.vy + GRAVITY);
    const maxStep = Math.floor(radius / 2);
    const divisions = Math.max(1, Math.ceil(Math.max(Math.abs(ball.vx), Math.abs(ball.vy)) / maxStep));
    if (divisions > MAX_SUBSTEPS) throw new RangeError('Substep envelope exceeded');
    let carryX = 0, carryY = 0;
    for (let part = 0; part < divisions; part++) {
      const beforeX = ball.x, beforeY = ball.y;
      carryX += ball.vx;
      carryY += ball.vy;
      const dx = Math.trunc(carryX / divisions), dy = Math.trunc(carryY / divisions);
      carryX -= dx * divisions;
      carryY -= dy * divisions;
      ball.x = add(ball.x, dx);
      ball.y = add(ball.y, dy);

      if (ball.x < radius || ball.x > width - radius) {
        ball.x = Math.max(radius, Math.min(width - radius, ball.x));
        ball.vx = -Math.trunc(ball.vx * 3 / 4);
        counts.walls++;
      }
      if (ball.y < radius) {
        ball.y = radius;
        ball.vy = Math.abs(Math.trunc(ball.vy * 3 / 4));
        counts.walls++;
      }
      let obstacle = false;
      for (const [i, circle] of circles.entries()) {
        if (!hit(ball, circle.center, radius + circle.radiusUm)) continue;
        rebound(ball, circle.center, beforeX, beforeY);
        counts[i < board.pins.length ? 'pins' : 'wheels']++;
        obstacle = true;
        break;
      }
      if (!obstacle) {
        for (const line of lines) {
          const near = closest(ball, line);
          if (!hit(ball, near, radius)) continue;
          rebound(ball, near, beforeX, beforeY);
          counts.rails++;
          break;
        }
      }

      // Sensors record observations only. Overlap order follows the fixture.
      for (const pocket of board.pockets) {
        if (hit(ball, pocket.center, radius + 3000)) {
          pockets[pocket.id]++;
          return false;
        }
      }
      if (ball.y > height + radius) {
        counts.out++;
        return false;
      }
    }
    if (++ball.age >= lifetime) {
      counts.expired++;
      return false;
    }
    return true;
  }

  function advance(steps) {
    integer(steps, 0, LIMIT_TICKS_PER_CALL, 'tick count');
    for (let i = 0; i < steps; i++) {
      tick++;
      for (let j = balls.length - 1; j >= 0; j--) {
        if (!move(balls[j])) balls.splice(j, 1);
      }
    }
  }

  function snapshot() {
    return {tick, balls: balls.map(ball => ({...ball})), counts: {...counts}, pockets: {...pockets}};
  }

  return {launch, advance, snapshot};
}

// (module (func (export "add") (param i32 i32) (result i32)
//   local.get 0 local.get 1 i32.add)). Only position integration uses it.
const WASM_ADD = Uint8Array.of(
  0,97,115,109,1,0,0,0, 1,7,1,96,2,127,127,1,127, 3,2,1,0,
  7,7,1,3,97,100,100,0,0, 10,9,1,7,0,32,0,32,1,106,11,
);

export async function chooseAdder(runtime = globalThis.WebAssembly) {
  if (!runtime?.instantiate) return {kind: 'js', add: addInteger};
  try {
    const {instance} = await runtime.instantiate(WASM_ADD);
    return {kind: 'wasm', add: instance.exports.add};
  } catch {
    return {kind: 'js', add: addInteger};
  }
}

export function physicsFixture(board, {balls = 16, seed = 46205, add = addInteger} = {}) {
  const world = createPhysicsProbe({...board, physics: {...board.physics, maxActiveBalls: balls}}, add);
  let random = seed >>> 0;
  function power() {
    random ^= random << 13;
    random ^= random >>> 17;
    random ^= random << 5;
    return (random >>> 0) % board.physics.inputSteps;
  }
  for (let block = 0; block < 24; block++) {
    for (let n = 0; n < balls; n++) world.launch(n % 2 ? 'right' : 'left', power());
    world.advance(25);
  }
  return world.snapshot();
}

export function prepareProbeBoard(board) {
  // The Phase 02 schema fixture has a rail intersecting the left spawn.
  const copy = JSON.parse(JSON.stringify(board));
  copy.rails[0].points.forEach(point => { point.xUm = 1500; });
  return copy;
}

export async function benchmarkProbe(board) {
  const benchmarkBoard = prepareProbeBoard(board);
  const kernel = await chooseAdder();
  const fixtures = [];
  for (const balls of [1, 8, 16]) {
    const reference = physicsFixture(benchmarkBoard, {balls});
    const measured = physicsFixture(benchmarkBoard, {balls, add: kernel.add});
    if (reference.counts.peakActive !== balls) throw Error('Fixture did not reach its active-ball target');
    if (JSON.stringify(reference) !== JSON.stringify(measured)) throw Error('WASM integration changed the trajectory');
    const durations = {};
    for (const [name, add] of [['js', undefined], ...(kernel.kind === 'wasm' ? [['wasm', kernel.add]] : [])]) {
      const samples = [];
      for (let trial = 0; trial < 7; trial++) {
        const started = performance.now();
        physicsFixture(benchmarkBoard, {balls, add});
        samples.push(performance.now() - started);
      }
      samples.sort((a, b) => a - b);
      durations[name] = {p50Ms: samples[3], p95Ms: samples[6]};
    }
    fixtures.push({balls, reference, durations});
  }
  return {kernel: kernel.kind, fixtures};
}
