import assert from 'node:assert/strict';
import test from 'node:test';
import {createPachinkoPanel} from '../../../js/pachinko-panel.js';
import {communityFeed, feedRevision} from '../src/community-feed.ts';

test('Phase 16 never opens a KP operation when disconnected or disabled', async () => {
  let loggedIn = false;
  let reads = 0;
  let writes = 0;
  const wallet = {
    async pachinkoSpec() { reads++; throw Object.assign(new Error('disabled'), {status:404}); },
    async pachinkoOperation() { writes++; },
  };
  const panel = createPachinkoPanel({wallet,context:()=>({live:loggedIn,owner:'fixture'}),render(){},refreshWallet(){}});
  assert.match(panel.display(),/試し打ちする/);
  await panel.action('start');
  assert.equal(reads,0);
  loggedIn = true;
  await panel.action('refresh');
  assert.match(panel.display(),/準備中/);
  await panel.action('start');
  assert.equal(reads,1);
  assert.equal(writes,0);
});

test('Phase 16 retries the same Pachinko ID and clears it when the owner changes', async () => {
  const calls = [];
  let owner = 'first';
  const spec = {canStart:true,limits:{loanKp:10,maxSpendKp:10,sessionTimeMs:120000},
    lottery:{normal:{numerator:1,denominator:10},high:{numerator:1,denominator:5}},board:{powerSteps:101}};
  const wallet = {
    pachinkoSpec:async()=>spec,pachinkoState:async()=>({session:null}),pachinkoHistory:async()=>({items:[]}),
    async pachinkoOperation(body) { calls.push(body); throw new Error('disconnected'); },
  };
  const panel = createPachinkoPanel({wallet,context:()=>({live:true,owner}),render(){},refreshWallet(){}});
  await panel.action('refresh');
  await panel.action('start');
  await panel.action('retry');
  assert.equal(calls.length,2);
  assert.deepEqual(calls[0],calls[1]);
  owner = 'second';
  await panel.action('retry');
  assert.equal(calls.length,2);
  assert.doesNotMatch(panel.display(),/同じ操作の結果を確認/);
});

test('Phase 16 shared feed is unchanged while off and emits only settled public fields when enabled', async () => {
  let phaseQueries = 0;
  const env = {DB:{prepare(sql) {
    const phase = sql.includes('pachinko_operations');
    if (phase) phaseQueries++;
    return {first:async()=>({latest:phase?3:5}),bind(guild) {
      assert.equal(guild,'fixture-guild');
      return {all:async()=> {
        if (!phase) return {results:[]};
        assert.match(sql,/action='settle'/);
        return {results:[{event_id:7,user:'fixture-user',at:123,loan:10,exchange:4,session_id:'private'}]};
      }};
    }};
  }}};
  const names = new Map([['fixture-user','望月']]);
  assert.equal(await feedRevision(env),5);
  assert.deepEqual(await communityFeed(env,'fixture-guild',names),{entries:[]});
  assert.equal(phaseQueries,0);
  Object.assign(env,{KP_PACHINKO_MODE:'drain',KP_PACHINKO_CONFIG:'fixture'});
  assert.equal(await feedRevision(env),8);
  assert.deepEqual(await communityFeed(env,'fixture-guild',names),{entries:[
    {id:'pachinko:7',name:'望月',time:123,label:'パチンコ',detail:'精算済み',amount:10,payout:4,net:-6},
  ]});
});
