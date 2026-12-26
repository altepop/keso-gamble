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
  command('reserve',{amount:100});
  return {command,get:()=>state};
}

test('normal jackpot, ST60, explicit residual boundary and return to normal',()=>{
  const {command,get}=scenario([0,.9,.1,.9,.9]);
  const hit=command('draw',{fired:5});
  command('spin-start',{seq:hit.seq});
  assert.deepEqual([hit.hit,hit.zenkai,hit.stEntry,hit.mode,hit.balls],[true,false,true,'normal',998]);
  assert.deepEqual(command('payout',{type:'jackpot',seq:hit.seq,fired:0}),{balls:1358,mode:'st',modeLeft:60});
  assert.throws(()=>command('payout',{type:'jackpot',seq:hit.seq,fired:0}),/payout_unavailable/);
  let miss;
  for(let left=59;left>=0;left--){
    command('reserve',{amount:100});
    miss=command('draw',{fired:5});
    if(left>0) command('spin-start',{seq:miss.seq});
    assert.deepEqual([miss.mode,miss.modeLeft],['st',left]);
  }
  const first=command('draw',{fired:5});
  const second=command('draw',{fired:5});
  assert.throws(()=>command('spin-start',{seq:second.seq}),/hold_sequence/);
  command('spin-start',{seq:miss.seq});
  assert.deepEqual(command('spin-start',{seq:first.seq}),{mode:'zan',modeLeft:1,balls:get().balls});
  assert.deepEqual(command('spin-start',{seq:second.seq}),{mode:'zan',modeLeft:0,balls:get().balls});
  const normal=command('draw',{fired:5});
  assert.equal(normal.mode,'normal');
  command('spin-start',{seq:normal.seq});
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
  b.command('spin-start',{seq:hit.seq});
  b.command('payout',{type:'jackpot',seq:hit.seq,fired:0});
  for(let left=7;left>=0;left--){
    const miss=b.command('draw',{fired:5});
    b.command('spin-start',{seq:miss.seq});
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
      {method:'POST',headers:{'X-Seikan-Run':'test-run'},body:JSON.stringify(body)}));
    const buy={direction:'buy',pack:'100',idem:'buy-test-1'};
    const first=await send('exchange',buy);
    assert.equal(first.status,200);
    assert.deepEqual(await (await send('exchange',buy)).json(),await first.json());
    assert.equal((await send('exchange',{...buy,pack:'500'})).status,409);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM audit').get().n,1);
    assert.equal((await send('open',{idem:'open-test-1',run:'test-run'})).status,200);
    assert.deepEqual(await (await send('reserve',{amount:100,idem:'reserve-test-1'})).json(),{balls:100,allowance:100});
    const bad=await send('sync',{fired:40,idem:'sync-test-1'});
    assert.equal(bad.status,429);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM receipts').get().n,3);
    const closed=await send('settle',{fired:2,idem:'close-test-1'});
    assert.deepEqual(await closed.json(),{balls:98});
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM audit').get().n,2);
  } finally { db.close(); }
});

test('reservation is bounded, consumes only fired balls and returns the unused portion on settlement',()=>{
  let state=initialState(time);
  function act(action,input) {
    const out=applyOperation(state,action,input,time+6000,()=>.99);
    state=out.state;
    return out.result;
  }
  act('exchange',{direction:'buy',pack:'100'});
  act('open',{run:'run'});
  assert.throws(()=>act('sync',{fired:1}),/insufficient_reserved_balls/);
  assert.throws(()=>act('reserve',{amount:101}),/invalid_reservation/);
  assert.deepEqual(act('reserve',{amount:100}),{balls:100,allowance:100});
  assert.deepEqual(act('sync',{fired:4}),{balls:96,allowance:96});
  assert.equal(state.reserved,96);
  assert.deepEqual(act('settle',{fired:1}),{balls:95});
  assert.equal(state.reserved,0);
});

test('the pinned client fires every 300 ms and a five-second sync reports remaining allowance',()=>{
  let now=time,state=initialState(now);
  function act(action,input,elapsed=0){
    now+=elapsed;
    const out=applyOperation(state,action,input,now,()=>.99);
    state=out.state;
    return out.result;
  }
  act('exchange',{direction:'buy',pack:'1000'});
  act('open',{run:'run'});
  act('reserve',{amount:100});
  for(let i=0;i<5;i++){
    const result=act('sync',{fired:16},4800);
    assert.deepEqual(result,{balls:1000-(i+1)*16,allowance:100-(i+1)*16});
  }
  assert.deepEqual(act('reserve',{amount:100},300),{balls:920,allowance:100});
  assert.throws(()=>act('sync',{fired:40}),/firing_rate/);
  assert.deepEqual(act('settle',{fired:1},300),{balls:919});
});

test('recovery preserves confirmed test balance, pays only pending outcomes, invalidates old run and rejects stale quotes',()=>{
  let now=time,state=initialState(now),randoms=[0,.9,.1,.9,.9];
  function act(action,input={}){
    now+=3000;
    const out=applyOperation(state,action,input,now,()=>randoms.shift()??.99);
    state=out.state;return out.result;
  }
  act('exchange',{direction:'buy',pack:'1000'});act('open',{run:'old-run'});act('reserve',{amount:100});
  const hit=act('draw',{fired:5});assert.equal(hit.hit,true);
  const quote=act('status').recovery;
  assert.deepEqual(quote,{generation:1,balls:998,reserved:95,pendingPayout:360});
  assert.throws(()=>act('recover',{...quote,pendingPayout:720}),/recovery_changed/);
  assert.deepEqual(act('recover',quote),{balls:1358,testKp:450000,recoveredPayout:360});
  assert.equal(state.run,null);assert.equal(state.reserved,0);assert.equal(Object.keys(state.pending).length,0);
  assert.throws(()=>act('recover',quote),/session_closed/);
  act('open',{run:'new-run'});
  assert.throws(()=>act('recover',quote),/recovery_changed/);
});
test('legacy stranded run can be settled without old browser cookie; receipts prevent duplicate payouts',async()=>{
  const db=new DatabaseSync(':memory:');
  const storage={sql:{exec(query,...params){const stmt=db.prepare(query);const rows=stmt.columns().length?stmt.all(...params):(stmt.run(...params),[]);return {toArray:()=>rows};}},transactionSync(fn){db.exec('BEGIN');try{const x=fn();db.exec('COMMIT');return x;}catch(e){db.exec('ROLLBACK');throw e;}}};
  try{
    const room=new SeikanTestRoom({storage});
    const legacy={...initialState(time,250000),playing:true,run:'lost-run',balls:4897,reserved:93,pending:{7:{mode:'st',modeLeft:60}},seq:7};
    db.prepare('INSERT INTO state VALUES (1,?)').run(JSON.stringify(legacy));
    const send=(action,body,run='')=>room.fetch(new Request('https://room.invalid/'+action,{method:'POST',headers:{'X-Seikan-Run':run},body:JSON.stringify(body)}));
    const status=await (await send('status',{idem:'status-legacy-1'})).json();
    const body={idem:'recover-legacy-1',...status.recovery};
    const result=await send('recover',body);assert.equal(result.status,200);
    assert.deepEqual(await result.json(),{balls:5257,testKp:250000,recoveredPayout:360});
    assert.deepEqual(await (await send('recover',body)).json(),{balls:5257,testKp:250000,recoveredPayout:360});
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM audit WHERE action='recover'").get().n,1);
    assert.equal((await send('payout',{idem:'old-payout-1',type:'jackpot',seq:7,fired:0},'lost-run')).status,404);
    assert.equal((await send('open',{idem:'new-open-1',run:'new-run'})).status,200);
    assert.equal((await send('recover',{...body,idem:'stale-recover-1'})).status,409);
    assert.equal((await send('payout',{idem:'old-payout-2',type:'jackpot',seq:7,fired:0},'lost-run')).status,404);
  }finally{db.close();}
});

test('no hold colour is certain: the server lottery matches the published reliabilities',async()=>{
  const {probEffects}=await import('./session.js');
  let seed=20261223;const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
  const prob=1/99,seen=[0,0,0,0,0],won=[0,0,0,0,0];
  // Weighted halves give the same ratio as drawing 1/99 without needing millions of spins.
  for(let i=0;i<400000;i++){const a=probEffects(prob,true,random).lv;seen[a]+=prob;won[a]+=prob;seen[probEffects(prob,false,random).lv]+=1-prob;}
  for(const [level,want] of [[1,.12],[2,.55],[3,.9],[4,.95]])assert.ok(Math.abs(won[level]/seen[level]-want)<.03,level+': '+won[level]/seen[level]);
});

test('a returning player continues the same table: mode and spins kept, unpaid hit paid once, old page shut out',()=>{
  let now=time,state=initialState(now),randoms=[0,.5,.1];
  const act=(action,input={},step=3000)=>{now+=step;const out=applyOperation(state,action,input,now,()=>randoms.shift()??.99);state=out.state;return out.result;};
  act('exchange',{direction:'buy',pack:'1000'});act('open',{run:'a'});act('reserve',{amount:100});
  const hit=act('draw',{fired:5});assert.equal(hit.stEntry,true);
  for(let i=0;i<3;i++)act('draw',{fired:5});
  const status=act('status');assert.deepEqual(status.table,{mode:'st',modeLeft:57});
  assert.throws(()=>act('resume',{...status.recovery,balls:9999,run:'b'}),/recovery_changed/);
  const back=act('resume',{...status.recovery,run:'b'});
  assert.deepEqual(back,{balls:status.recovery.balls+360,mode:'st',modeLeft:57,recoveredPayout:360});
  assert.equal(state.run,'b');assert.equal(state.testKp,status.testKp);
  assert.throws(()=>act('resume',{...status.recovery,run:'c'}),/recovery_changed/);
  assert.throws(()=>act('spin-start',{seq:hit.seq}),/hold_sequence/);
  assert.throws(()=>act('payout',{type:'jackpot',seq:hit.seq,fired:0}),/payout_unavailable/);
  act('reserve',{amount:100});
  const next=act('draw',{fired:5});assert.equal(next.mode,'st');assert.equal(next.modeLeft,56);
  assert.deepEqual(act('spin-start',{seq:next.seq}),{mode:'st',modeLeft:56,balls:state.balls});
  act('settle',{fired:0});assert.throws(()=>act('resume',{...status.recovery,run:'d'}),/session_closed/);
});

test('resume does not extend the short chance after the last ST spin',()=>{
  let now=time,state={...initialState(time),playing:true,run:'a',balls:500,mode:'zan',left:2,stBoundary:9,holds:[{seq:9,mode:'st',modeLeft:0}],seq:9};
  const act=(action,input={})=>{now+=3000;const out=applyOperation(state,action,input,now,()=>.99);state=out.state;return out.result;};
  const {recovery,table}=act('status');assert.deepEqual(table,{mode:'normal',modeLeft:0});
  assert.equal(act('resume',{...recovery,run:'b'}).mode,'normal');assert.equal(state.stBoundary,null);
});

test('right-hand play costs no balls, starts only on screen and cannot bank draws',()=>{
  const {command,get}=scenario([0,.9,.1]);
  const hit=command('draw',{fired:5});
  const before=get().balls;
  // The win is already drawn but not shown: shots must still cost balls, or the count leaks it.
  const next=command('draw',{fired:5});
  assert.equal(get().balls,before-5+3);
  command('spin-start',{seq:hit.seq,fired:2});
  assert.equal(get().balls,before-4);
  command('payout',{type:'jackpot',seq:hit.seq,fired:0});
  const won=get().balls;
  command('spin-start',{seq:next.seq,fired:5});
  assert.equal(next.mode,'st');
  for(let i=0;i<10;i++) command('sync',{fired:10});
  assert.equal(get().balls,won);
  assert.ok(get().credits<=20);
  for(let i=0;i<4;i++) command('draw',{fired:0});
  assert.equal(get().balls,won);
  assert.throws(()=>command('draw',{fired:0}));
  assert.throws(()=>command('sync',{fired:41}),/invalid_fired/);
  command('sync',{fired:10,over:2});
  assert.equal(get().balls,won,'free shots never buy prize balls');
});

test('two right-hand shots are enough for one spin, but not for two',()=>{
  const {command}=scenario([0,.9,.9]);
  const hit=command('draw',{fired:5});
  command('spin-start',{seq:hit.seq});
  command('payout',{type:'jackpot',seq:hit.seq,fired:0});
  command('draw',{fired:2});
  assert.throws(()=>command('draw',{fired:0}));
});

test('right-hand play ends with the spin that leaves it',()=>{
  const {command,get}=scenario([0,.9,.9]);
  const hit=command('draw',{fired:5});
  command('spin-start',{seq:hit.seq});
  assert.equal(command('payout',{type:'jackpot',seq:hit.seq,fired:0}).mode,'jitan');
  for(let i=0;i<8;i++) command('spin-start',{seq:command('draw',{fired:5}).seq});
  const last=command('draw',{fired:5});
  assert.equal(last.mode,'normal');
  assert.equal(get().support,true);
  command('spin-start',{seq:last.seq});
  assert.equal(get().support,false);
  command('reserve',{amount:100});
  const b=get().balls;
  command('sync',{fired:3});
  assert.equal(get().balls,b-3);
});

test('entries with full holds pay prize balls only against fired shots',()=>{
  const {command,get}=scenario();
  for(let i=0;i<4;i++) command('draw',{fired:5});
  const b=get().balls;
  command('sync',{fired:10,over:2});
  assert.equal(get().balls,b-10+6);
  assert.throws(()=>command('sync',{fired:4,over:1}),/insufficient_shots/);
  assert.throws(()=>command('sync',{fired:0,over:-1}),/invalid_over/);
  assert.equal(get().balls,b-4);
});
