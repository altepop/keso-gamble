import test from 'node:test';
import assert from 'node:assert/strict';
import {smoke} from './post-deploy-smoke.mjs';
const token='a'.repeat(48);
function mock(entries){
 return async(input,init)=>{
  const url=new URL(input),path=url.pathname;
  if(init?.headers?.Authorization==='Bearer '+token&&path==='/api/kp/state')return Response.json(entries.wallet??{cash:123});
  if(path==='/keso-gamble/')return new Response('<meta name="keso-release" content="web-0000000000000000"><script src="./js/bootstrap.js"></script><script src="./duel-quality/duel-quality.js?v=duel-0000000000000000"></script>');
  if(path==='/keso-gamble/duel-quality/duel-quality.js')return new Response(entries.brokenNavigation?"link.href='./duel-pve.html'":"link.dataset.duelPveLink='1';rewards.dataset.duelPveRewards='1';");
  if(path==='/keso-gamble/js/app.js')return new Response('tabs:subTabs();duelPveUi.open=true;duelPveCustomStart;');
  if(path==='/keso-gamble/js/duel-view.js')return new Response('trioUi=null,seasonUi=null,eventUi=null,tabs=; ${tabs}; duelPvePanel');
  if(path==='/keso-gamble/js/bootstrap.js')return new Response('console.log("bootstrap loaded")');
  if(path==='/api/kp/status')return Response.json(entries.status??{enabled:true,currency:'KP',registered:4});
  if(path==='/api/kp/pachinko'||path.startsWith('/api/kp/pachinko/')) {
   assert.equal(init?.method??'GET','GET');
   assert.equal(init?.headers?.Origin,'https://altepop.github.io');
   assert.equal(init?.headers?.Authorization,undefined);
   if(entries.pachinkoMismatch===path)return Response.json({canStart:false});
   if(entries.pachinkoGeneric404===path)return Response.json({error:'not found'},{status:404});
   return Response.json({error:'パチンコは利用できません。'},{status:404});
  }
  return new Response('missing',{status:404});
 };
}
test('checks public Activity/Worker plus authenticated balance',async()=>{
 assert.deepEqual(await smoke({fetchImpl:mock({}),walletToken:token}),{activity:'ok',bootstrap:'ok',duelNavigation:'ok',status:'ok',pachinko:'off',wallet:'verified'});
});
test('without secret, public smoke is useful but does not claim wallet verification',async()=>{
 assert.equal((await smoke({fetchImpl:mock({})})).wallet,'not-configured');
});
test('rejects missing KP balance and disabled backend',async()=>{
 await assert.rejects(smoke({fetchImpl:mock({wallet:{foo:1}}),walletToken:token}),/KP balance/);
 await assert.rejects(smoke({fetchImpl:mock({status:{enabled:false,currency:'KP',registered:0}})}),/not ready/);
});

test('production smoke rejects a cached standalone PvE redirect even when Worker is healthy',async()=>{
 await assert.rejects(smoke({fetchImpl:mock({brokenNavigation:true})}),/Duel PvE is still navigating/);
});

test('requires the OFF response on every Pachinko route',async()=>{
 for(const suffix of ['', '/spec', '/history', '/stats']){
  const path='/api/kp/pachinko'+suffix;
  await assert.rejects(smoke({fetchImpl:mock({pachinkoMismatch:path})}),/Pachinko must be OFF/);
 }
 await assert.rejects(smoke({fetchImpl:mock({pachinkoGeneric404:'/api/kp/pachinko/spec'})}),/Pachinko OFF response is missing/);
});
