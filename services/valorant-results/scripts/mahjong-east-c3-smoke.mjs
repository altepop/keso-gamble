// Offline real-asset opening decision. Never touches D1 or Discord.
import assert from 'node:assert/strict';
import {createC3Reviewer} from './mahjong-c3-infer.mjs';
import {createC3EastCpu} from '../src/mahjong-east-c3.js';
import {newEast,playEast} from '../../../js/mahjong-east/east.js';
const runtime=await createC3Reviewer(process.argv[2]);
try{
 const game=newEast(17),it=playEast(game),req=it.next().value;
 const ai=createC3EastCpu(input=>runtime.infer(input));
 const action=await ai(req,game.current);
 assert.ok(action?.type);assert.doesNotThrow(()=>it.next(action));
 console.log('MAHJONG_EAST_C3_OPENING_OK',runtime.version);
}finally{await runtime.close();}
