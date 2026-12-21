// Test-only worker. Production exports and authentication are unchanged.
import {MahjongEastMatch as Match} from '../../src/mahjong-east-match.js';
export class MahjongEastMatch {
 constructor(ctx,env){
  this.metrics={reads:0,writes:0,statements:0,storageGets:0,storagePuts:0,checkpointBytes:0};
  const m=this.metrics,db=env.DB;
  const record=result=>{
   if(!Number.isFinite(result.meta?.rows_read)||!Number.isFinite(result.meta?.rows_written))throw Error('missing D1 metrics');
   m.reads+=result.meta.rows_read;m.writes+=result.meta.rows_written;m.statements++;
   return result;
  };
  const statement=s=>({
   bind(...args){return statement(s.bind(...args));},
   async first(){return record(await s.all()).results[0]??null;},
   async run(){return record(await s.run());}
  });
  this.actor=new Match({id:ctx.id,storage:{
   async get(k){m.storageGets++;return ctx.storage.get(k);},
   async put(k,v){m.storagePuts++;m.checkpointBytes=Math.max(m.checkpointBytes,new TextEncoder().encode(JSON.stringify(v)).length);return ctx.storage.put(k,v);},
   async delete(k){return ctx.storage.delete(k);}
  }},{EAST_C3_TEST_ONLY:env.EAST_C3_TEST_ONLY,KP_MAHJONG_EAST_MODE:env.KP_MAHJONG_EAST_MODE,MAHJONG_EAST_MATCH:env.MAHJONG_EAST_MATCH,MAHJONG_EAST_C3:env.MAHJONG_EAST_C3,DB:{prepare:q=>statement(db.prepare(q))}});
 }
 async fetch(request){
  const response=await this.actor.fetch(request);
  // Test-only response metadata, never included in the production actor.
  const headers=new Headers(response.headers);
  headers.set('x-east-fixture-metrics',JSON.stringify(this.metrics));
  return new Response(response.body,{status:response.status,headers});
 }
}
export default {fetch(){return new Response('fixture only',{status:404});}};
