import test from 'node:test';
import assert from 'node:assert/strict';
import {Room,LIMITS} from '../deck/shared/room.js';
import {CARDS,SETS} from '../deck/shared/cards.js';
import {decide} from '../deck/shared/cpu.js';
function lab(){
 const clock={t:0,jobs:new Map(),n:0},kept=[];
 const o={now:()=>clock.t,later:(ms,f)=>{clock.jobs.set(++clock.n,{at:clock.t+ms,f});return clock.n;},cancel:i=>clock.jobs.delete(i),keep:d=>kept.push(JSON.parse(JSON.stringify(d)))};
 const run=ms=>{const end=clock.t+ms;for(;;){const [i,j]=[...clock.jobs].sort((a,b)=>a[1].at-b[1].at)[0]??[];if(!j||j.at>end)break;clock.jobs.delete(i);clock.t=j.at;j.f();}clock.t=end;};
 const room=new Room('ABCDE',o);
 const guest=(r=room,opt={})=>{const box=[],send=m=>box.push(JSON.parse(JSON.stringify(m))),{member,error}=r.join(send,{name:'客',...opt});return {m:member,error,send,box,last:t=>box.findLast(x=>x.t===t),say:x=>r.receive(member,x),get view(){return box.findLast(x=>x.t==='room').view;}};};
 return {clock,kept,o,run,room,guest};
}
/** KPつきの部屋。届いた支払いの知らせを bills に残す。 */
function bank(){const l=lab(),bills=[];l.o.pay=b=>bills.push(JSON.parse(JSON.stringify(b)));const room=new Room('ABCDE',l.o);return {...l,room,bills,guest:(opt={})=>l.guest(room,opt)};}
const S=n=>String(n).repeat(48);
test('KP：終わった時に1回だけ伝える。勝ち負けと相手の強さはサーバーが決め、つながっていない人は載せない',()=>{
 const {room,guest,bills,run,kept}=bank(),a=guest({session:S(1)}),b=guest(),c=guest({session:'x'});a.say({t:'cpu',level:'easy'});a.say({t:'start'});
 while(room.playing){const s=room.game.ask.seat;if(s===3)run(60000);else act([a,b,c][s]);}
 assert.equal(bills.length,1);assert.equal(bills[0].cpu,'easy');assert.deepEqual(bills[0].players,[{session:S(1),win:room.game.over.winners.includes(0),score:a.view.over.scores.find(x=>x.seat===0).total}]);
 const paid={amount:300,balance:300};room.deliver('other',{players:[paid]});assert.equal(a.last('paid'),undefined);
 // 眠って起きても、結果は本人に届く。
 const again=Room.load(JSON.parse(JSON.stringify(room.dump())),{...room,pay:()=>bills.push('again')}),d2=[];again.join(m=>d2.push(m),{token:a.m.token});
 again.deliver(bills[0].id,{players:[paid]});assert.equal(d2.findLast(x=>x.t==='paid').amount,300);assert.equal(bills.length,1);
 room.deliver(bills[0].id,{players:[paid]});assert.equal(a.last('paid').amount,300);assert.equal(b.last('paid'),undefined);
 assert.ok(!JSON.stringify([...a.box,...b.box]).includes(S(1)),'接続の印はだれの画面にも送らない');assert.ok(kept.length);
});
test('KP：CPUに任せきりの人と、途中で出た人は対象にしない',()=>{
 const one=bank(),a=one.guest({session:S(1)}),b=one.guest({session:S(2)});a.say({t:'start'});one.room.drop(b.m,b.send);
 while(one.room.playing){if(one.room.game.ask.seat===0)act(a);else one.run(LIMITS.away+1000);}
 assert.deepEqual(one.bills[0].players.map(p=>p.session),[S(1)]);
 const two=bank(),c=two.guest({session:S(1)}),d=two.guest({session:S(2)});c.say({t:'start'});d.say({t:'leave'});while(two.room.playing){if(two.room.game.ask.seat===0)act(c);else two.run(60000);}
 assert.deepEqual(two.bills[0].players.map(p=>p.session),[S(1)]);assert.equal(two.bills[0].cpu,null);
});
const act=g=>g.say({t:'act',n:g.view.move,a:decide(g.view)});

test('2人で最後まで遊べて、だれの手元にも相手の手札や山札の中身は届かない',()=>{
 const {room,guest}=lab(),a=guest(),b=guest();a.say({t:'kingdom',cards:SETS[1].cards});a.say({t:'start'});
 for(let i=0;i<5000&&room.playing;i++)act([a,b][room.game.ask.seat]);
 assert.ok(room.game.over);assert.equal(a.view.over.scores.length,2);
 for(const [g,s] of [[a,0],[b,1]])for(const x of g.box.filter(x=>x.view)){
  for(const e of x.view.log)if(['draw','topdeck'].includes(e.k)&&e.s!==s)assert.ok(!e.own&&(!e.c||e.k==='topdeck'),JSON.stringify(e));
  if(x.view.ask&&x.view.ask.seat!==s)assert.deepEqual(Object.keys(x.view.ask).sort(),['kind','seat','src']);
  assert.ok(!JSON.stringify(x).includes('"seed"')&&!JSON.stringify(x).includes('"token"'));
 }
});
test('部屋を作った人だけが決められる。他人の番・古い手・おかしな手は通らない',()=>{
 const {room,guest}=lab(),a=guest(),b=guest();b.say({t:'start'});assert.equal(room.game,null);assert.match(b.last('no').text,/部屋を作った人/);
 a.say({t:'kingdom',cards:['zeni']});assert.match(a.last('no').text,/10種類/);a.say({t:'start'});
 const [me,other]=room.game.ask.seat===0?[a,b]:[b,a];other.say({t:'act',n:0,a:{next:true}});assert.equal(room.game.moves.length,0);assert.match(other.last('no').text,/ほかの人/);
 for(const bad of [null,{buy:'town'},{play:99999},{spend:1},{pick:[1]}])me.say({t:'act',n:0,a:bad});assert.equal(room.game.moves.length,0);
 me.say({t:'act',n:0,a:{treasures:true}});me.say({t:'act',n:0,a:{next:true}});assert.equal(room.game.moves.length,1,'二度押しは1回だけ');
});
test('CPUは間を置いて動き、人の番で止まる',()=>{
 const {room,guest,run,clock}=lab(),a=guest();a.say({t:'cpu',level:'hard'});a.say({t:'cpu',level:'easy'});a.say({t:'start'});
 for(let i=0;i<3000&&room.playing;i++){run(60000);if(room.playing){assert.equal(room.game.ask.seat,0);assert.equal(clock.jobs.size,0);act(a);}}
 assert.ok(room.game.over);
});
test('切れた人の席は残り、45秒後からCPUが代わり、戻れば本人が続ける',()=>{
 const {room,guest,run}=lab(),a=guest(),b=guest();a.say({t:'start'});while(room.game.ask.seat!==1)act(a);
 const n=room.game.moves.length;room.drop(b.m,b.send);run(LIMITS.away-1);assert.equal(room.game.moves.length,n);run(5000);assert.ok(room.game.moves.length>n);
 const c=guest(room,{token:b.m.token});assert.equal(c.m,b.m);assert.ok(c.view.hand);const late=guest();assert.ok(late.view);assert.equal(late.view.seat,null);assert.equal(room.members.length,2);
});
test('だれも見ていない間は進まない。自分から出たらCPUが引き継ぐ',()=>{
 const {room,guest,clock,run}=lab(),a=guest(),b=guest();a.say({t:'start'});room.drop(a.m,a.send);room.drop(b.m,b.send);assert.equal(clock.jobs.size,0);
 const c=guest(room,{token:a.m.token}),d=guest(room,{token:b.m.token});d.say({t:'leave'});assert.equal(room.members[1].cpu,'normal');
 for(let i=0;i<3000&&room.playing;i++){run(60000);if(room.playing)act(c);}assert.ok(room.game.over);c.say({t:'lobby'});assert.equal(room.members.length,1);
});
test('保存から戻すと、同じ試合がそのまま続く',()=>{
 const {room,guest,kept,o,run}=lab(),a=guest();a.say({t:'cpu',level:'normal'});a.say({t:'start'});for(let i=0;i<20;i++){run(60000);act(a);}run(60000);assert.ok(room.playing); // 早い試合は33手ほどで終わる
 const r=Room.load(kept.at(-1),o),back=guest(r,{token:a.m.token});assert.deepEqual(back.view,a.view);
 const broken=Room.load({...kept.at(-1),game:{...kept.at(-1).game,rules:-1}},o),x=guest(broken,{token:a.m.token});assert.equal(x.view,null);assert.match(x.last('room').note,/更新/);
});

test('CPUの席には住民が座る。強さはその人で決まり、同じ人は2人にならず、保存しても残る',()=>{
 const {room,guest}=lab(),a=guest();a.say({t:'cpu',who:'hide'});a.say({t:'cpu',who:'hide'});assert.equal(room.members.length,2);
 const h=room.members[1];assert.deepEqual([h.name,h.cpu,h.who],['h1d3g1g4s','hard','hide']);a.say({t:'cpu',id:h.id,who:'hori'});assert.deepEqual([h.name,h.cpu],['堀','easy']);
 a.say({t:'cpu',who:'toString'});a.say({t:'cpu',level:'hard'});a.say({t:'cpu',level:'hard'});a.say({t:'cpu',level:'hard'});assert.equal(room.members.length,4);assert.equal(new Set(room.members.map(m=>m.who)).size,4);assert.equal(room.members[2].cpu,'hard');
 a.say({t:'start'});const back=Room.load(JSON.parse(JSON.stringify(room.dump())),{later:()=>0,cancel(){}});assert.deepEqual(back.members.map(m=>m.who),room.members.map(m=>m.who));
});
test('10種：はじめはランダム。もう一度で引き直し、同じ10種も選べる。自分で決めた物は変わらない',()=>{
 const {room,guest}=lab(),a=guest();guest();const key=()=>room.kingdom.join(),again=(x={})=>{room.game.over={winners:[0],scores:[]};a.say({t:'start',...x});return key();};
 assert.deepEqual(room.packs,['first','keso']);const shown=key();a.say({t:'start'});assert.equal(key(),shown,'見せた10種で始まる');
 assert.equal(again({same:true}),shown);assert.notEqual(again(),shown);room.game.over={winners:[0],scores:[]};a.say({t:'lobby'});
 a.say({t:'random',packs:['keso']});assert.ok(room.kingdom.every(n=>CARDS[n].set==='keso'));for(const p of [[],['base'],'keso'])a.say({t:'random',packs:p});assert.deepEqual(room.packs,['keso']);
 a.say({t:'kingdom',cards:SETS[2].cards});assert.equal(room.packs,null);a.say({t:'start'});assert.equal(again(),SETS[2].cards.join());
});
test('長さ：短い試合は保存しても残り、KPの知らせにも載る',()=>{
 const {room,guest,bills}=bank(),a=guest({session:S(1)}),b=guest();b.say({t:'short',on:true});assert.equal(room.short,false);a.say({t:'short',on:true});a.say({t:'start'});
 const back=Room.load(JSON.parse(JSON.stringify(room.dump())),{later:()=>0,cancel(){}});assert.equal(back.short,true);assert.equal(back.game.supply.town,5);
 while(room.playing)act([a,b][room.game.ask.seat]);assert.equal(bills[0].short,true);
});
test('募集：部屋主が、KPにつながっている時だけ。3分に1回、席が空いている間だけ出せる',async()=>{
 const l=lab(),calls=[];let ok=true;l.o.call=async b=>{calls.push(b);return {posted:ok};};l.o.pay=()=>{};const room=new Room('ABCDE',l.o),a=l.guest(room,{session:S(1)}),b=l.guest(room);
 b.say({t:'call'});assert.match(b.last('no').text,/部屋を作った人/);ok=false;await a.say({t:'call'});assert.match(a.last('no').text,/出せません/);ok=true;await a.say({t:'call'});assert.ok(a.last('called'));assert.deepEqual(calls.at(-1),{code:'ABCDE',session:S(1),seats:2});
 const n=calls.length;await a.say({t:'call'});assert.equal(calls.length,n);assert.match(a.last('no').text,/あと3分/);l.run(LIMITS.call);await a.say({t:'call'});assert.equal(calls.length,n+1);
 l.run(LIMITS.call);a.say({t:'cpu',level:'easy'});a.say({t:'cpu',level:'easy'});await a.say({t:'call'});assert.equal(calls.length,n+1);assert.match(a.last('no').text,/席がいっぱい/);
 const c=l.guest();await c.say({t:'call'});assert.match(c.last('no').text,/KESO PLAY/);
});
test('観戦：だれの手札も見えず、手も出せない。席・KP・CPUの時計には関わらない',()=>{
 const l=lab(),told=[];l.o.tell=s=>told.push(s);l.o.pay=()=>{};const room=new Room('ABCDE',l.o),a=l.guest(room,{session:S(1)}),b=l.guest(room);a.say({t:'start'});assert.equal(told.at(-1).players.length,2);
 const jobs=()=>JSON.stringify([...l.clock.jobs]),before=jobs(),w=l.guest(room,{watch:true,session:S(2)});assert.equal(jobs(),before);assert.equal(told.at(-1).watching,1);
 assert.equal(w.view.seat,null);assert.deepEqual([w.view.hand,w.view.mine,w.view.score],[[],{},null]);assert.ok(!w.view.ask.plays);const moves=room.game.moves.length;w.say({t:'act',n:moves,a:{next:true}});w.say({t:'start'});assert.equal(room.game.moves.length,moves);
 for(let i=0;i<60&&room.playing;i++){act([a,b][room.game.ask.seat]);assert.ok(w.view.log.every(e=>!e.own));assert.ok(!w.box.at(-1).view?.ask?.cards);}
 assert.ok(!JSON.stringify(w.box).includes(a.m.token));assert.equal(room.dump().members.length,2);
 room.drop(w.m,w.send);assert.equal(room.watchers.length,0);assert.equal(a.last('room').watching,0);
 // 遊んでいる人がいなくなったら、一覧から消す。
 room.drop(a.m,a.send);room.drop(b.m,b.send);assert.equal(told.at(-1),null);
});
test('観戦：ひとり用の部屋は、終わった後も席に座れず、部屋コードも渡さない。人数には上限がある',()=>{
 const l=lab(),room=new Room('ABCDE',l.o),a=l.guest(room);a.say({t:'shut'});a.say({t:'cpu',level:'easy'});assert.match(l.guest(room).error,/ひとり/);a.say({t:'start'});
 const w=l.guest(room);assert.equal(w.last('room').code,null);assert.equal(w.last('room').shut,true);assert.ok(Room.load(JSON.parse(JSON.stringify(room.dump())),l.o).shut);
 for(let i=1;i<LIMITS.watch;i++)l.guest(room);assert.match(l.guest(room).error,/いっぱい/);assert.ok(!l.guest(room,{token:a.m.token}).m.watch);
});
