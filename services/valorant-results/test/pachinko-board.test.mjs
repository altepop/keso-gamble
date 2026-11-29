import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {validateDefinitionBundle} from '../../../pachinko/definitions.js';
import {scanBoardRoutes} from '../../../pachinko/board-trial.js';
import {chooseAdder} from '../../../pachinko/physics-probe.js';

function readJson(path) {
  return JSON.parse(readFileSync(new URL('../../../' + path, import.meta.url), 'utf8'));
}

const board = readJson('pachinko/boards/first-prototype.json');
const fixture = name => readJson('tests/fixtures/pachinko/' + name + '.json');

test('Phase 07 board conforms to the versioned definitions', () => {
  const machine = {...fixture('machine'), board: {id: board.id, version: board.version}};
  const bundle = validateDefinitionBundle({machine, board, effects: fixture('effects'), assets: fixture('assets')});
  assert.ok(bundle.board.launch.left.xUm < bundle.board.widthUm / 2);
  assert.ok(bundle.board.launch.right.xUm > bundle.board.widthUm / 2);
  assert.equal(bundle.board.gates[0].pocketId, bundle.board.pockets.find(pocket => pocket.type === 'attacker').id);
});

test('Phase 07 launch sweep preserves both routes and accounts for every shot', async () => {
  const reference = scanBoardRoutes(board);
  const {add} = await chooseAdder();
  assert.deepEqual(scanBoardRoutes(board, add), reference);
  assert.deepEqual(reference, {
    "left": {
      "shots": 101,
      "pockets": {
        "starter": 6,
        "general": 25,
        "attacker": 0,
        "drain": 7
      },
      "contact": {
        "pins": 89,
        "rails": 63,
        "wheels": 13
      },
      "out": 60,
      "expired": 3
    },
    "right": {
      "shots": 101,
      "pockets": {
        "starter": 0,
        "general": 1,
        "attacker": 12,
        "drain": 32
      },
      "contact": {
        "pins": 88,
        "rails": 72,
        "wheels": 12
      },
      "out": 52,
      "expired": 4
    }
  });
  for (const route of Object.values(reference)) {
    const captured = Object.values(route.pockets).reduce((sum, count) => sum + count, 0);
    assert.equal(captured + route.out + route.expired, route.shots);
  }
});
