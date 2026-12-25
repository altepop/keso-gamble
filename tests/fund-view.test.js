import test from 'node:test';
import assert from 'node:assert/strict';
import {fundBar,fundLeft,fundPanel,fundRate,fundUntil,kpNumber} from '../js/fund-view.js';
const now=Date.parse('2026-12-28T12:00:00+09:00'),p={id:'p1',title:'馬<b>',owner:'甲',mine:false,goal:50000,raised:36000,backers:2,need:3,funded:false,startedAt:now,endsAt:now+90000000,supporters:['乙<i>']};
const data={projects:[p],canStart:true,categories:[{id:'horse',emoji:'🐎',name:'馬'}],items:[{id:'horse-normal',cat:'horse',emoji:'🐎',name:'馬ボックス',detail:'馬を1頭',base:3000,off:40,price:1800,limited:false,counts:[1,2,3]}]};
test('progress says what is still missing: KP, people, or neither',()=>{
 assert.deepEqual([36000,125000,500000,550000,1000000,50000000].map(raised=>fundRate({...p,raised})),['72%','250%','10倍','11倍','20倍','1000倍']);assert.match(fundBar({...p,raised:125000}),/aria-valuenow="100"><i style="width:100%"/);assert.equal(fundLeft(p),'あと14,000 KP・あと1人で達成');assert.equal(fundLeft({...p,raised:60000}),'あと1人で達成');assert.equal(fundLeft({...p,backers:4}),'あと14,000 KPで達成');assert.match(fundLeft({...p,funded:true}),/目標達成/);
 assert.deepEqual([fundUntil(p,now),fundUntil(p,now+20000000),fundUntil(p,p.endsAt-1)],['あと1日','あと19時間','まもなく締切']);
});
test('nothing is paid without a confirmation that repeats the item and the price',()=>{
 const closed=fundPanel(data,{now}),open=fundPanel(data,{now,ui:{project:'p1',cat:'horse',confirm:null}}),asked=fundPanel(data,{now,ui:{project:'p1',cat:'horse',confirm:{item:'horse-normal',qty:2}}});
 assert.doesNotMatch(closed,/fund-item/);assert.match(open,/<s>3,000 KP<\/s> 40%引き/);assert.doesNotMatch(open,/fund-approve/);assert.match(asked,/馬ボックス ×2[\s\S]*3,600 KPを支援する/);
 assert.doesNotMatch(open,/馬<b>|乙<i>/);
});
test('the owner, the demo and a member who already started this month see no button they cannot use',()=>{
 assert.doesNotMatch(fundPanel({...data,projects:[{...p,mine:true}]},{now}),/data-action="fund-open"/);
 const demo=fundPanel(data,{now,readonly:true,sample:true});assert.match(demo,/見本/);assert.doesNotMatch(demo,/data-action="fund-(open|start)"/);
 assert.doesNotMatch(fundPanel({...data,canStart:false},{now}),/fund-start/);assert.match(fundPanel(null,{error:'だめ'}),/fund-reload/);
});
test('the rewards are always listed: pressing one works only when there is a project to back',()=>{
 const open=fundPanel(data,{now}),none=fundPanel({...data,projects:[]},{now}),own=fundPanel({...data,projects:[{...p,mine:true}]},{now}),picked=fundPanel(data,{now,ui:{project:'p1',cat:'horse'}});
 for(const html of [open,none,own])assert.match(html,/支援でもらえるお返し[\s\S]*最大40%安い[\s\S]*馬ボックス[\s\S]*1,800 KP/);
 assert.match(open,/data-action="fund-want" data-item="horse-normal"/);for(const html of [none,own])assert.doesNotMatch(html,/fund-want/);
 assert.doesNotMatch(picked,/支援でもらえるお返し/,'not twice while choosing');
});
test('KP typed by hand',()=>assert.deepEqual([kpNumber('5,000 KP'),kpNumber('５０００'),kpNumber('-5'),kpNumber('1.5'),kpNumber('')],[5000,5000,NaN,NaN,NaN]));
