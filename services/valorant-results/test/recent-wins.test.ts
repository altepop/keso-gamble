import test from 'node:test';
import assert from 'node:assert/strict';
import {recentWins,winsFrom} from '../src/recent-wins.ts';
import type {KpEnv} from '../src/kp.ts';
const row=(id:string,kind:string,delta:number,user='1234',mode:string|null=null,at=10)=>({id,kind,delta,user,mode,at});
test('one win is one line with its relics and penalties; losses, small wins and private rows are left out',()=>{
 const wins=winsFrom([row('m1','match',2000,'1234','unrated'),row('relic:m1','relic',20000,'1234',null,12),row('m2','match',3000,'1234','unrated'),row('penalty:m2','match',-9000,'1234','unrated'),
  row('duel:stake:a:d','duel',-5000),row('duel:payout:a:d','duel',10000),row('duel-bonus:d:1234','duel-bonus',5000),row('duel:stake:b:d','duel',-5000,'5678'),row('duel-bonus:d:5678','duel-bonus',1000,'5678'),
  row('g:1234:x:race-settle:9','game',8400),row('g:1234:x:trade-1','game',99999),row('grant','grant',99999),row('rank-up:1','match',50000),row('m3','match',500,'1234','spikerush')],new Map([['1234','甲']]));
 assert.deepEqual(new Set(wins.map(w=>`${w.name} ${w.label} ${w.net}`)),new Set(['甲 アンレ 22000','甲 決闘 10000','甲 競馬の的中 8400']));
 assert.equal(wins[0].time,12);
});
test('the ledger is read once a minute, however many members have the home open',async()=>{
 let reads=0;const env={DB:{prepare:(sql:string)=>({bind:()=>({all:async()=>{reads++;assert.match(sql,/LIMIT 200/);return {results:[row('m1','match',2000,'1','unrated')]};}})})}} as unknown as KpEnv;
 for(const at of [1000,2000,60999])assert.equal((await recentWins(env,'g',new Map(),at)).length,1);
 assert.equal(reads,1);await recentWins(env,'g',new Map(),61000);assert.equal(reads,2);
});
