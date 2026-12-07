import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {initialState,applyOperation,operationInput} from './session.js';
import {SeikanTestRoom} from './room.js';

const time = Date.UTC(2026,11,7);
function scenario(values = []) {
  let now = time;
  let state = initialState(now);
  const command = (action,input={}) => {
    now += 3000;
    const out = applyOperation(state,action,input,now,()=>values.shift()??.99);
    state = out.state;
    return out.result;
  };
  command('exchange',{direction:'buy',pack:'1000'});
  command('open');
  return {command,get:()=>state};
}

test('normal jackpot, ST60, explicit residual boundary and return to normal',()=>{
  const {command,get}=scenario([0,.9,.1,.9,.9]);
  const hit=command('draw',{fired:5});
  assert.deepEqual([hit.hit,hit.zenkai,hit.stEntry,hit.mode,hit.balls],[true,false,true,'normal',998]);
  assert.deepEqual(command('payout',{type:'jackpot',seq:hit.seq,fired:0}),{balls:1358,mode:'st',modeLeft:60});
  assert.throws(()=>command('payout',{type:'jackpot',seq:hit.seq,fired:0}),/payout_unavailable/);
  let miss;
  for(let left=59;left>=0;left--){
    miss=command('draw',{fired:5});
    assert.deepEqual([miss.mode,miss.modeLeft],['st',left]);
  }
  const balance=get().balls;
  assert.throws(()=>command('draw',{fired:5}),/st_boundary_pending/);
  assert.equal(get().balls,balance);
  command('finish-st',{seq:miss.seq,residual:2});
  assert.deepEqual([command('draw',{fired:5}).mode,command('draw',{fired:5}).mode],['zan','zan']);
  assert.equal(command('draw',{fired:5}).mode,'normal');
  assert.deepEqual(command('settle',{fired:2}),{balls:get().balls});
});

test('all-rotation guarantees ST; normal non-entry gives eight time-short spins',()=>{
  const a=scenario([0,0,.9,.9]);
  assert.equal(a.command('draw',{fired:5}).zenkai,true);
  assert.equal(a.get().left,60);
  const b=scenario([0,.9,.9,.9,.9]);
  const hit=b.command('draw',{fired:5});
  assert.equal(hit.stEntry,false);
  assert.equal(b.get().left,8);
  for(let left=7;left>=0;left--){
    const miss=b.command('draw',{fired:5});
    assert.deepEqual([miss.mode,miss.modeLeft],['jitan',left]);
  }
  assert.equal(b.command('draw',{fired:5}).mode,'normal');
});

test('presets, both direction quotas, no direct draw credit and atomic failures',()=>{
  let s=initialState(time,1000000);
  const cmd=(action,input,at=time+3000)=>s=applyOperation(s,action,input,at,()=>.99).state;
  assert.throws(()=>cmd('exchange',{direction:'buy',pack:'7'}),/unknown_pack/);
  for(let i=0;i<20;i++){cmd('exchange',{direction:'buy',pack:'100'},time+i*600);cmd('exchange',{direction:'sell',pack:'100'},time+i*600);}
  assert.throws(()=>cmd('exchange',{direction:'buy',pack:'100'},time+14000),/daily_limit/);
  const next=time+86400000;
  cmd('exchange',{direction:'buy',pack:'100'},next);
  cmd('open',{},next);
  assert.throws(()=>cmd('draw',{fired:0},next),/five_shots_required/);
  assert.throws(()=>cmd('sync',{fired:40},next),/firing_rate/);
  assert.equal(s.balls,100);
  assert.deepEqual(operationInput('draw',{fired:5,idem:'test-00001',mode:'st'}),{fired:5});
});

test('SQLite transaction stores idempotent receipts and append-only checkpoints',async()=>{
  const db = new DatabaseSync(':memory:');
  const storage = {
    sql:{exec(query,...params){
      const rows = db.prepare(query).columns().length ? db.prepare(query).all(...params) :
        (db.prepare(query).run(...params),[]);
      return {toArray:()=>rows};
    }},
    transactionSync(fn) {
      db.exec('BEGIN');
      try {const out=fn();db.exec('COMMIT');return out;}
      catch(err){db.exec('ROLLBACK');throw err;}
    },
  };
  try {
    const room = new SeikanTestRoom({storage});
    const send=(action,body)=>room.fetch(new Request('https://room.invalid/'+action,
      {method:'POST',body:JSON.stringify(body)}));
    const buy={direction:'buy',pack:'100',idem:'buy-test-1'};
    const first=await send('exchange',buy);
    assert.equal(first.status,200);
    assert.deepEqual(await (await send('exchange',buy)).json(),await first.json());
    assert.equal((await send('exchange',{...buy,pack:'500'})).status,409);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM audit').get().n,1);
    assert.equal((await send('open',{idem:'open-test-1'})).status,200);
    const bad=await send('sync',{fired:40,idem:'sync-test-1'});
    assert.equal(bad.status,429);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM receipts').get().n,2);
    const closed=await send('settle',{fired:2,idem:'close-test-1'});
    assert.deepEqual(await closed.json(),{balls:98});
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM audit').get().n,2);
  } finally { db.close(); }
});
