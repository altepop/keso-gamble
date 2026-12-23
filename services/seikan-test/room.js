import {initialState,operationInput,applyOperation,SessionError} from './session.js';

function uniform() {
  const word = new Uint32Array(1);
  crypto.getRandomValues(word);
  return word[0] / 4294967296;
}

export class SeikanTestRoom {
  constructor(ctx) {
    this.storage = ctx.storage;
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY CHECK(id = 1), value TEXT NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS receipts (idem TEXT PRIMARY KEY, request TEXT NOT NULL, response TEXT NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, time INTEGER NOT NULL, action TEXT NOT NULL, value TEXT NOT NULL)');
  }

  async fetch(request) {
    try {
      const run = request.headers.get('X-Seikan-Run');
      if (request.method !== 'POST') return new Response(null,{status:404});
      const action = new URL(request.url).pathname.slice(1);
      const raw = await request.text();
      if (raw.length > 2048) return Response.json({error:'invalid_request'},{status:400});
      let body;
      try { body = JSON.parse(raw); }
      catch { return Response.json({error:'invalid_request'},{status:400}); }
      const input = operationInput(action,body);
      const fingerprint = JSON.stringify([action,input,run]);
      const now = Date.now();
      const output = this.storage.transactionSync(() => {
        const [receipt] = this.sql.exec('SELECT request,response FROM receipts WHERE idem = ?',body.idem).toArray();
        if (receipt) {
          if (receipt.request !== fingerprint) throw new SessionError(409,'idem_conflict');
          return JSON.parse(receipt.response);
        }
        const [row] = this.sql.exec('SELECT value FROM state WHERE id=1').toArray();
        const prior = row ? JSON.parse(row.value) : initialState(now);
        if (!['status','exchange','open','recover','resume'].includes(action) && (!run || prior.run!==run)) {
          throw new SessionError(404,'not_found');
        }
        const {state,result} = applyOperation(prior,action,input,now,uniform);
        this.sql.exec('INSERT INTO state VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET value=excluded.value',JSON.stringify(state));
        this.sql.exec('INSERT INTO receipts VALUES (?,?,?)',body.idem,fingerprint,JSON.stringify(result));
        if (['exchange','settle','sync','recover','resume'].includes(action)) {
          const audit = {ballsBefore:prior.balls,ballsAfter:state.balls,testKpBefore:prior.testKp,
            testKpAfter:state.testKp,idem:body.idem};
          this.sql.exec('INSERT INTO audit (time,action,value) VALUES (?,?,?)',now,action,JSON.stringify(audit));
        }
        return result;
      });
      return Response.json(output,{headers:{'Cache-Control':'private, no-store'}});
    } catch (error) {
      if (error instanceof SessionError) return Response.json({error:error.message},{status:error.status,headers:{'Cache-Control':'private, no-store'}});
      throw error;
    }
  }
}
