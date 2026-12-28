import assert from 'node:assert/strict';
import test from 'node:test';
import {mergeCasinoView} from '../js/casino.js';
import {createKpClient} from '../js/kp-client.js';
const state={selfUserId:'owner',cash:5000,walletVersion:3,stateVersion:2,debt:{amount:0},spins:[]};
const view={owner:'owner',cash:4800,walletVersion:4,stateVersion:3,debt:0,games:{chinchiro:[{net:-200}]}};
test('only apply fresh owner-specific casino fields',()=>{
 for(const change of [{owner:'other'},{walletVersion:2},{stateVersion:1},{cash:-1},{debt:-2}])
  assert.equal(mergeCasinoView(state,{...view,...change}),null);
 const next=mergeCasinoView(state,{...view,games:{...view.games,cash:77,holdings:{}}});
 assert.equal(next.cash,4800);
 assert.equal(next.chinchiro[0].net,-200);
 assert.equal(next.holdings,undefined);
 assert.equal(next.spins,state.spins);
 assert.equal(state.cash,5000);
});
test('casino settlement returns confirmed state with one operation and no second GET',async()=>{
 const calls=[],saved=new Map([['keso-kp-session-v1','a'.repeat(48)]]);
 const storage={getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)};
 const wallet=createKpClient({storage,randomId:()=> 'fixture-quick-casino-001',request:async(url,init)=>{
  calls.push(url);
  if(url.endsWith('/state'))return Response.json(state);
  assert.equal(JSON.parse(init.body).casinoView,true);
  return Response.json({result:{net:-200},casinoView:view});
 }});
 await wallet.state();calls.length=0;
 let next;
 const result=await wallet.operate('chinchiro',{amount:100},v=>{next=mergeCasinoView(state,v);});
 assert.equal(result.net,-200);
 assert.equal(next.cash,4800);
 assert.equal(calls.length,1);
 assert.ok(!wallet.pending);
});
