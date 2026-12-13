import test from 'node:test';
import assert from 'node:assert/strict';
import {recover,FOLLOWUP_BODY} from '../scripts/recover-mahjong-rescue.mjs';
import {LINKED_REPORT_USER} from '../src/mahjong-daily.ts';
import {VDK_RESCUE_CHANNEL} from '../src/vdk-rescue-press.ts';
const now=Date.parse('2026-12-13T12:30:00+09:00');
function fixture({existing=null,linked=true,explicit=false,claim=true,wrongChannel=false,failPost=false,followup=false,initialPosted=true}={}){
 let receipt=existing,posts=0,writes=0;
 const env={CLOUDFLARE_API_TOKEN:'fake-cf',CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32),DISCORD_BOT_TOKEN:'fake-bot',...(followup?{MAHJONG_RESCUE_FOLLOWUP:'true'}:{})};
 const request=async(url,init)=>{
  if(url.endsWith('/settings'))return Response.json({success:true,result:{bindings:[{type:'d1',name:'DB',id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'},...(explicit?[{name:'MAHJONG_DAILY_OPT_IN',type:'secret_text'}]:[])]}});
  if(url.endsWith('/query')){
   const {sql,params}=JSON.parse(init.body);
   let results=[],changes=0;
   if(sql.startsWith('SELECT value'))results=followup&&!params[0].endsWith(':editorial-v1')?(initialPosted?[{value:JSON.stringify({state:'posted'})}]:[]):receipt?[{value:JSON.stringify(receipt)}]:[];
   else if(sql.startsWith('SELECT account')){assert.equal(params[1],LINKED_REPORT_USER);results=linked?[{account:12345}]:[];}
   else if(sql.startsWith('INSERT')){writes++;if(claim&&!receipt){receipt=JSON.parse(params[1]);changes=1;}}
   else if(sql.startsWith('UPDATE')){writes++;receipt=JSON.parse(params[0]);changes=1;}
   else assert.fail('unexpected SQL');
   return Response.json({success:true,result:[{success:true,results,meta:{changes}}]});
  }
  if(url.endsWith('/messages')){
   posts++;const p=JSON.parse(init.body);
   assert.deepEqual(p.allowed_mentions,followup?{parse:[]}:{parse:[],users:[LINKED_REPORT_USER]});
   if(followup)assert.equal(p.content,FOLLOWUP_BODY);else assert.ok(p.content.startsWith('<@'+LINKED_REPORT_USER+'>'));
   if(failPost)throw Error('simulated ambiguous delivery');
   return Response.json({channel_id:VDK_RESCUE_CHANNEL,id:'123456789012345678',content:p.content});
  }
  if(url.endsWith(VDK_RESCUE_CHANNEL))return Response.json({id:wrongChannel?'0':VDK_RESCUE_CHANNEL,guild_id:'123456789012345678',type:0});
  assert.fail('unexpected URL');
 };
 return {env,request,posts:()=>posts,writes:()=>writes,receipt:()=>receipt};
}
test('one receipt-guarded post, then no duplicate',async()=>{
 const f=fixture();
 assert.equal(await recover(f.env,f.request,now),'posted');
 assert.equal(f.receipt().state,'posted');
 assert.equal(await recover(f.env,f.request,now),'existing_posted');
 assert.equal(f.posts(),1);assert.equal(f.writes(),2);
});
test('never override explicit config, missing link, or another claim',async()=>{
 for(const [options,expected] of [[{explicit:true},'explicit_config_present'],[{linked:false},'linked_account_missing'],[{claim:false},'already_claimed'],[{existing:{state:'unknown'}},'existing_unknown']]){
  const f=fixture(options);
  assert.equal(await recover(f.env,f.request,now),expected);assert.equal(f.posts(),0);
 }
 const f=fixture({wrongChannel:true});
 await assert.rejects(recover(f.env,f.request,now),/channel_mismatch/);assert.equal(f.posts(),0);
});
test('ambiguous delivery is recorded and never automatically retried',async()=>{
 const f=fixture({failPost:true});
 assert.equal(await recover(f.env,f.request,now),'unknown');
 assert.equal(await recover(f.env,f.request,now),'existing_unknown');
 assert.equal(f.posts(),1);
});

test('editorial follow-up requires verified initial receipt and sends at most once without another mention',async()=>{
 const f=fixture({followup:true});
 assert.equal(await recover(f.env,f.request,now),'posted');
 assert.equal(await recover(f.env,f.request,now),'existing_posted');
 assert.equal(f.posts(),1);
 const missing=fixture({followup:true,initialPosted:false});
 assert.equal(await recover(missing.env,missing.request,now),'initial_unconfirmed');
 assert.equal(missing.posts(),0);
});
