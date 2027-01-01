import test from 'node:test';
import assert from 'node:assert/strict';
import {LINES,linesFor} from '../arena/client/lines.js';
import {CHAR_IDS} from '../arena/shared/config.js';
const info={1:{char:'kobe',team:0},2:{char:'nagoya',team:1}};
test('せりふ：全員に3つずつあり、吹き出しに収まる長さ',()=>{assert.deepEqual(Object.keys(LINES).sort(),[...CHAR_IDS].sort());for(const v of Object.values(LINES)){assert.equal(v.length,3);for(const t of v)assert.ok(t&&[...t.replaceAll('\ufe0f','')].length<=14,t);}});
test('せりふ：倒した人、倒された人、決めた人だけが言う',()=>{
 assert.deepEqual(linesFor({type:'down',id:1,by:2,x:3,y:4},info),[{id:2,text:LINES.nagoya[0]},{id:1,text:LINES.kobe[1],at:{x:3,y:4}}]);
 assert.deepEqual(linesFor({type:'down',id:1,by:1,x:3,y:4},info),[{id:1,text:LINES.kobe[1],at:{x:3,y:4}}]);
 assert.deepEqual(linesFor({type:'goal',id:1,team:0},info),[{id:1,text:LINES.kobe[2]}]);
 assert.deepEqual(linesFor({type:'goal',id:1,team:1},info),[]);assert.deepEqual(linesFor({type:'goal',id:null,team:1},info),[]);assert.deepEqual(linesFor({type:'hit',id:1,by:2},info),[]);});
