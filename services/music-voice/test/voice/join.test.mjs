import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PermissionFlagsBits as P} from 'discord.js';
import {joinVoice} from '../../voice-join.mjs';
const guild=has=>({id:'1',voiceAdapterCreator(){},members:{me:{}},has}),channel=has=>({id:'2',rtcRegion:null,permissionsFor:()=>({has:x=>has.includes(x)})});
const all=[P.ViewChannel,P.Connect,P.Speak];
function link(){const c=new EventEmitter();c.state={status:'signalling'};c.destroy=()=>{c.state={status:'destroyed'};};return c;}
/** ok: which attempt comes up. */
function setup(ok){const made=[],logs=[];return {made,logs,o:{tries:[5,5],log:x=>logs.push(x),join:()=>{const c=link();made.push(c);return c;},wait:async c=>{
 const net=new EventEmitter(),old=c.state;c.state={status:'connecting',networking:net,token:'SECRET'};c.emit('stateChange',old,c.state);net.emit('stateChange',{code:0},{code:1,token:'SECRET'});net.emit('close',4006);c.emit('error',Error('x'));
 if(made.length!==ok)throw Error('timeout');}}};}
test('a first audio link that does not come up is dropped and joined afresh',async()=>{
 const s=setup(2),c=await joinVoice(guild(),channel(all),s.o);assert.equal(c,s.made[1]);assert.equal(s.made[0].state.status,'destroyed');
 assert.match(s.logs[0],/connecting>identify>close:4006>error/);assert.doesNotMatch(s.logs.join(),/SECRET/);
});
test('two failures leave the channel and do not blame permissions',async()=>{
 const s=setup(9);await assert.rejects(joinVoice(guild(),channel(all),s.o),e=>/音声サーバー/.test(e.message)&&!/権限/.test(e.message));assert.deepEqual(s.made.map(c=>c.state.status),['destroyed','destroyed']);
});
test('a real missing permission is named without joining',async()=>{
 for(const [has,want] of [[[P.ViewChannel],/接続/],[[P.ViewChannel,P.Connect],/発言/]]){const s=setup(1);await assert.rejects(joinVoice(guild(),channel(has),s.o),want);assert.equal(s.made.length,0);}
});
