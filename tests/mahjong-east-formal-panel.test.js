import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {createMahjongPanel} from '../js/mahjong-east-panel.js';
test('formal lobby remains off until explicit authenticated refresh, confirms cap and resends identical operation',async()=>{
 globalThis.crypto??=webcrypto;
 let owner='a',reads=0,writes=[],refreshes=0;
 const wallet={async mahjongEastState(){reads++;return {session:null,isolated:true};},async mahjongEastOperation(body){writes.push(structuredClone(body));if(writes.length===1)throw Object.assign(Error('network'),{status:503});return {session:{status:'rejected',entry:body.entry}};}};
 const ui=createMahjongPanel({wallet,context:()=>({live:true,owner}),render:()=>{},refreshWallet:async()=>{refreshes++;}});
 assert.match(ui.display(),/鬼神卓を開く/);assert.equal(reads,0);assert.doesNotMatch(ui.display(),/条件を確認して開始/);
 await ui.action('formal-start','5000');assert.equal(writes.length,0);
 await ui.action('formal-refresh');assert.equal(reads,1);await ui.action('formal-select','1000001');assert.doesNotMatch(ui.display(),/条件を確認して開始/);
 await ui.action('formal-select','5000');assert.match(ui.display(),/最大損失 5,000 KP/);
 assert.match(ui.display(),/1位 ＋10,000、2位 ＋2,500、3位 −1,250、4位 −5,000/);
 await ui.action('formal-start','5000');assert.match(ui.display(),/同じ操作の結果を再確認/);
 await ui.action('formal-start','5000');assert.equal(writes.length,1);
 await ui.action('formal-retry');assert.deepEqual(writes[0],writes[1]);assert.equal(refreshes,1);
 owner='b';assert.doesNotMatch(ui.display(),/開始できませんでした/);assert.equal(reads,1);
});
test('formal API off remains unavailable and does not place a wager',async()=>{
 const ui=createMahjongPanel({wallet:{mahjongEastState:async()=>{throw Object.assign(Error('off'),{status:404})}},context:()=>({live:true,owner:'a'}),render:()=>{}});
 await ui.action('formal-refresh');assert.match(ui.display(),/鬼神卓は準備中です/);assert.doesNotMatch(ui.display(),/条件を確認して開始/);
});
test('there is no practice table: a demo or old button cannot start one',async()=>{
 const demo=createMahjongPanel({wallet:{},context:()=>({live:false}),render:()=>{}}),before=demo.display();
 assert.doesNotMatch(before,/練習|data-action/);assert.match(before,/KP口座につなぐと打てます/);
 await demo.action('start','100');assert.equal(demo.display(),before);
});
