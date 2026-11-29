import {readFileSync} from 'node:fs';
import {buildShotTraces} from '../pachinko/shot-traces.js';

const board = JSON.parse(readFileSync(new URL('../pachinko/boards/first-prototype.json', import.meta.url), 'utf8'));
const table = buildShotTraces(board);
console.log(JSON.stringify(table, null, 2));
