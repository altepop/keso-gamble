import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { settleMlBets, hydrateMleague } from '../js/mleague.js';
import { hydrateRacing } from '../js/racing.js';

const data=JSON.parse(readFileSync(new URL('../services/valorant-results/mleague-2026-27.json',import.meta.url),'utf8'));
const jst=text=>Date.parse(text+'+09:00');
const game1=data.fixtures.find(f=>f.date==='2026-10-27'&&f.table===1&&f.game===1),game2=data.fixtures.find(f=>f.date===game1.date&&f.table===1&&f.game===2);
const state=(cash=100000)=>({cash,...hydrateRacing({}),...hydrateMleague({})});
const players=fixture=>fixture.teams.flatMap(t=>data.teams.find(x=>x.id===t).players);
// Predictions ended: a test places one the way a past purchase was saved.
let made=0;const bought=(s,match,player,amount,time=1,type='last',odds=40)=>{const bet={id:'ml-'+(++made),match,player,type,amount,odds,status:'pending',payout:0,time};s.cash-=amount;s.mlBets.push(bet);return bet;};

test('the data covers ten teams of four, and every fixture seats four known teams', () => {
 assert.equal(data.teams.length,10);assert.ok(data.teams.every(t=>t.players.length===4));
 assert.equal(data.fixtures.length,300);
 assert.ok(data.fixtures.every(f=>f.teams.length===4&&f.teams.every(id=>data.teams.some(t=>t.id===id))));
 assert.equal(players(game1).length,16);
});

test('what was bought before still settles once: won, lost, or refunded when the player did not sit', () => {
 const s=state(),card=players(game1);
 const right=bought(s,game1.id,card[5].name,1000),wrong=bought(s,game1.id,card[0].name,500),benched=bought(s,game1.id,card[8].name,300);
 const order=[card[0].name,card[4].name,card[12].name,card[5].name];
 assert.equal(settleMlBets(s,new Map([[game1.id,{names:order}]])).length,3);
 assert.deepEqual([right.status,wrong.status,benched.status],['won','lost','refunded']);
 assert.equal(right.payout,4000);assert.equal(benched.payout,300);assert.equal(s.cash,100000-1800+4300);
 assert.equal(settleMlBets(s,new Map([[game1.id,{names:order}]])).length,0,'settled once');
 const old=state();bought(old,game1.id,card[0].name,100,1,'top',30);
 Object.assign(old,hydrateMleague(old));settleMlBets(old,new Map([[game1.id,{names:order}]]));
 assert.equal(old.mlBets[0].status,'won','a top bet from before last-only');
});

test('saved bets survive a reload and junk is dropped', () => {
 const s=state();bought(s,game1.id,players(game1)[1].name,100);
 const again=hydrateMleague(JSON.parse(JSON.stringify({mlBets:[...s.mlBets,{id:'x',match:'y',player:'z',type:'win',amount:1,odds:0,status:'?',payout:0,time:0}]})));
 assert.deepEqual(again.mlBets,s.mlBets);
});

test('a bet bought at or after the reported start is refunded instead of settled', () => {
 const s=state(),card=players(game2);
 const early=bought(s,game2.id,card[12].name,1000,jst('2026-10-27T21:30:00'));
 const late=bought(s,game2.id,card[12].name,500,jst('2026-10-27T21:45:00'));
 const names=[card[0].name,card[4].name,card[8].name,card[12].name];
 settleMlBets(s,new Map([[game2.id,{names,closedAt:jst('2026-10-27T21:42:00')}]]));
 assert.deepEqual([early.status,late.status],['won','refunded']);assert.equal(late.payout,500);
});

test('61件買っても、保存データを読み直したときに未精算の予想は1件も消えない（6,100 KP分すべて残る）', () => {
 const s=state(),now=jst('2026-10-27T18:00:00');
 for(let i=0;i<61;i++)bought(s,game1.id,players(game1)[i%8].name,100,now+i);
 assert.equal(s.cash,100000-6100);
 const back=hydrateMleague(JSON.parse(JSON.stringify(s)));
 assert.equal(back.mlBets.filter(b=>b.status==='pending').length,61);
 assert.equal(back.mlBets.reduce((n,b)=>n+b.amount,0),6100);
 // Settled ones are trimmed to fill up to 60, newest first, and never push out an unsettled bet.
 const mixed={mlBets:[...Array.from({length:70},(_,i)=>({...back.mlBets[0],id:'old-'+i,status:'lost',time:now-1000-i})),...back.mlBets]};
 const trimmed=hydrateMleague(mixed).mlBets;
 assert.equal(trimmed.filter(b=>b.status==='pending').length,61);assert.equal(trimmed.length,61);
 const few={mlBets:[...Array.from({length:70},(_,i)=>({...back.mlBets[0],id:'old-'+i,status:'lost',time:now-1000-i})),...back.mlBets.slice(0,5)]};
 const kept=hydrateMleague(few).mlBets;
 assert.equal(kept.length,60);assert.equal(kept.filter(b=>b.status==='pending').length,5);
 assert.deepEqual(kept.filter(b=>b.status==='lost').map(b=>b.id),Array.from({length:55},(_,i)=>'old-'+i),'the newest settled ones');
});
