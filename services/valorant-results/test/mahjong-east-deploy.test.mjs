import test from 'node:test';
import assert from 'node:assert/strict';
import {c3Transport} from '../src/mahjong-east-c3-transport.js';
import {deploymentConfig} from '../scripts/live-settings.mjs';
const token='x'.repeat(40);
test('only configured HTTPS inference host receives secret, no redirects and no arbitrary path',async()=>{
 let calls=0;
 const request=async(url,init)=>{calls++;assert.equal(url,'https://fixture.onrender.com/infer');assert.equal(init.headers.get('Authorization'),'Bearer '+token);assert.equal(init.redirect,'manual');return new Response('ok');};
 for(const origin of ['http://fixture.onrender.com','https://fixture.onrender.com.evil.test','https://user@fixture.onrender.com','https://fixture.onrender.com/path','https://fixture.onrender.com?x=1','https://127.0.0.1'])assert.equal(c3Transport({MAHJONG_C3_ORIGIN:origin,MAHJONG_C3_SERVICE_TOKEN:token},request),null);
 assert.equal(c3Transport({MAHJONG_C3_ORIGIN:'https://fixture.onrender.com',MAHJONG_C3_SERVICE_TOKEN:'short'},request),null);
 const send=c3Transport({MAHJONG_C3_ORIGIN:'https://fixture.onrender.com',MAHJONG_C3_SERVICE_TOKEN:token},request);
 assert.throws(()=>send('/other',{}));await send('/infer',{method:'POST'});assert.equal(calls,1);
});
test('production pins the inference origin and preserves the drain switch',()=>{
 const base=[{name:'DB',type:'d1',id:'12345678-1234-1234-1234-123456789012'},{name:'HENRIK_API_KEY',type:'secret_text'},{name:'DISCORD_WEBHOOK_URL',type:'secret_text'}];
 const read=b=>deploymentConfig({compatibility_date:'2026-11-29',bindings:[...base,...b]},[{cron:'* * * * *'}],'valorant-results');
 assert.equal(read([{name:'KP_MAHJONG_EAST_MODE',type:'plain_text',text:'off'}]).vars.KP_MAHJONG_EAST_MODE,'off');
 for(const name of ['MAHJONG_EAST_C3','MAHJONG_EAST_MATCH','MAHJONG_C3_ORIGIN'])assert.throws(()=>read([{name,type:'secret_text'}]),/isolated provisioning/);
 const live=read([{name:'MAHJONG_C3_SERVICE_TOKEN',type:'secret_text'}]);
 assert.equal(live.vars.MAHJONG_C3_ORIGIN,'https://keso-ai-miai.onrender.com');
 assert.equal(live.vars.MAHJONG_C3_SERVICE_TOKEN,undefined);
 assert.equal(live.durable_objects.bindings.at(-1).class_name,'MahjongEastMatch');
 assert.equal(read([{name:'KP_MAHJONG_EAST_MODE',type:'plain_text',text:'durable-drain'}]).vars.KP_MAHJONG_EAST_MODE,'durable-drain');
 assert.throws(()=>read([{name:'KP_MAHJONG_EAST_MODE',type:'plain_text',text:'durable-isolated'}]),/remain OFF/);
});
