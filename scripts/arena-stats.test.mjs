import test from 'node:test';import assert from 'node:assert/strict';
import {report} from './arena-stats.mjs';
test('キャラごとに試合・人数・勝率をまとめ、人のIDは一部も出さない',async()=>{
 const A='123456789012345678',B='876543210987651111',at=Date.parse('2027-01-01T16:00:00Z'),m=(user,char,outcome)=>({user,char,outcome,started_at:at,ended_at:outcome?at+120000:null}),sqls=[];
 const text=await report(async sql=>{sqls.push(sql);return sql.includes('kp_arena_matches')?[m(A,'nagoya','win'),m(A,'nagoya','draw'),m(B,'nagoya','lose'),m(B,'kobe','quit'),m(B,'kobe',null)]:[{roster:JSON.stringify({book:{nagoya:{ball:{n:9,best:16,win:2,lose:1}}}})},{roster:'壊れた'}];});
 assert.match(text,/5試合、2人。01-02〜01-02/);assert.match(text,/\| 名古屋 \| 3 \| 2 \| 67% \| 50% \| 1 \| 1 \| 1 \| 0 \| 0 \| 0 \| 120秒 \|/);assert.match(text,/\| 神戸 \| 2 \| 1 \| 100% \| — \| 0 \| 0 \| 0 \| 0 \| 1 \| 1 \| — \|/);assert.match(text,/2勝1敗（67%）・最高16/);
 for(const s of ['5678','1111',A,B])assert.ok(!text.includes(s),s);assert.ok(sqls.every(s=>/^SELECT\b/.test(s)));
});
