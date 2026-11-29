import assert from 'node:assert/strict';
import test from 'node:test';
import {isolatedPachinkoBrowser} from './pachinko-phase18-harness.mjs';

test('Phase 18 browser fixture applies the real settlement, then replays the committed response', async () => {
  const host = isolatedPachinkoBrowser();
  try {
    const base = 'https://fixture.invalid/api/kp/';
    const headers = {Authorization:'Bearer '+'a'.repeat(48)};
    const send = async (path,body)=>host.handle(new Request(base+path,{headers,
      ...(body?{method:'POST',body:JSON.stringify(body)}:{})}));
    assert.equal((await host.handle(new Request(base+'pachinko'))).response.status,401);
    const {session}=await (await send('pachinko',{action:'start',operationId:'isolated-phase18-start'})).response.json();
    assert.equal(host.balance(),90);
    await send('pachinko',{action:'play',operationId:'isolated-phase18-shoot',sessionId:session.sessionId,
      version:session.version,shots:[{route:'left',power:25}]});
    const saved=(await (await send('pachinko')).response.json()).session;
    assert.equal(saved.balls,9);
    assert.equal(saved.version,2);
    host.drain();
    host.dropNextSettlement();
    const request={action:'settle',operationId:'isolated-phase18-settle',sessionId:saved.sessionId,version:saved.version};
    const droppedResponse=await send('pachinko',request);
    assert.equal(droppedResponse.loseResponse,true);
    assert.equal(host.balance(),94);
    const replay=await send('pachinko',request);
    assert.deepEqual(await replay.response.json(),await droppedResponse.response.json());
    assert.deepEqual(host.ledger(),[-10,4]);
    assert.equal((await host.feed()).entries[0].net,-6);
  } finally {host.close();}
});
