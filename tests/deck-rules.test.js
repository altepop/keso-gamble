import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Game} from '../deck/shared/engine.js';
import {CARDS,KINGDOM,SETS,WHEEL,is,randomKingdom,validKingdom,validPacks} from '../deck/shared/cards.js';
import {EFFECTS} from '../deck/shared/effects.js';
import {decide} from '../deck/shared/cpu.js';
import {RESIDENTS} from '../deck/shared/residents.js';
import {ASK,CHOOSE,line} from '../deck/client/words.js';
const SEED=[1,2,3,4];
/** 好きな手札・山札から始める。deck は先頭が一番上。spins を渡すと、その目が順に出る。 */
function put(hand,{deck=[],discard=[],foe=['zeni','zeni','zeni','akiya','akiya'],foeDeck=null,seats=2,kingdom=SETS[0].cards,spins}={}){
 const g=new Game({seed:SEED,kingdom,seats});while(g.turn.seat!==0)g.act(g.ask.seat,{next:true});
 const c=l=>l.map(n=>g.make(n));g.players.forEach((p,s)=>{p.hand=c(s?foe:hand);p.deck=c(s?foeDeck??Array(6).fill('zeni'):deck).reverse();p.discard=s?[]:c(discard);p.play=[];p.savings=0;});
 // 手札を替えたので、番を始め直す。
 Object.assign(g.turn,{seat:0,phase:'action',actions:1,buys:1,coins:0});g.flow=g.run();if(spins){const real=g.int.bind(g);g.int=n=>n===8&&spins.length?WHEEL.indexOf(spins.shift()):real(n);}g.step();
 const names=z=>g.players[0][z].map(c=>c.n),id=n=>g.ask.cards.find(c=>c.n===n).id;
 return Object.assign(g,{names,foe:g.players[1],use:n=>g.act(0,{play:g.players[0].hand.find(c=>c.n===n).id}),sel:(...ns)=>{const left=[...g.ask.cards];g.act(g.ask.seat,{pick:ns.map(n=>left.splice(left.findIndex(c=>c.n===n),1)[0].id)});},say:x=>g.act(g.ask.seat,{pick:x}),id});
}
const Z=n=>Array(n).fill('zeni');
const count=(l,n)=>l.filter(x=>x===n).length;

test('カードは第1弾26種・新弾13種。全部に動きと説明があり、組み合わせは10種ずつ',()=>{
 assert.equal(KINGDOM.filter(n=>CARDS[n].set==='first').length,26);assert.equal(KINGDOM.filter(n=>CARDS[n].set==='keso').length,13);
 for(const n of KINGDOM){assert.ok(CARDS[n].text);assert.equal(!!EFFECTS[n],is(n,'action'),n);}
 const c=Object.values(CARDS);for(const k of ['name','text'])assert.equal(new Set(c.map(x=>x[k])).size,c.length,k);
 for(const s of SETS)assert.ok(validKingdom(s.cards),s.name);
 // ランダムは、選んだ弾だけから出る。アクションをつなげられて、アタックばかりにもならない。
 for(let i=0;i<300;i++){const p=[['first','keso'],['first'],['keso']][i%3],k=randomKingdom(p);assert.ok(validKingdom(k)&&k.every(n=>p.includes(CARDS[n].set)));assert.ok(k.some(n=>['komin','matsuri','gezo'].includes(n)));assert.ok(k.filter(n=>is(n,'attack')).length<=4);}
 for(const p of [[],['base'],['first','first'],'first',null])assert.ok(!validPacks(p));
});
test('始まりは小銭7枚と空き家3枚。山の枚数は人数で変わる',()=>{
 for(const [seats,v,curse] of [[2,8,10],[3,12,20],[4,12,30]]){const g=new Game({seed:SEED,kingdom:[...SETS[0].cards.slice(1),'hatake'],seats});assert.deepEqual([g.supply.town,g.supply.hatake,g.supply.shaku,g.supply.zeni],[v,v,curse,60-7*seats]);assert.equal(count(g.all(0),'zeni'),7);assert.equal(g.players[0].hand.length,5);}
});
test('買った物は捨て札へ。買った後に財宝は出せず、購入がなくなれば番が移る',()=>{
 const g=put(['matsuri',...Z(4)],{deck:Z(5)});g.use('matsuri');assert.equal(g.turn.phase,'buy');g.act(0,{play:g.players[0].hand[0].id});assert.equal(g.turn.coins,3);g.act(0,{buy:'satsu'});assert.throws(()=>g.act(0,{treasures:true}));assert.throws(()=>g.act(0,{buy:'satsu'}));g.act(0,{next:true});assert.equal(g.turn.seat,1);assert.equal(count(g.all(0),'satsu'),1);assert.equal(g.players[0].hand.length,5);
});
test('ケソタウンか3つの山がなくなると終わり、同点なら番の少ない人が勝つ',()=>{
 const g=put(Z(5),{deck:Z(5)});g.supply.town=0;g.act(0,{next:true});assert.ok(g.over);assert.throws(()=>g.act(1,{next:true}));
 const h=put(Z(5),{deck:Z(5)});h.supply.satsu=h.supply.taba=0;h.supply.koba=0;h.players[0].turns=9;h.players[1].hand=[];h.act(0,{next:true});assert.ok(h.over);assert.deepEqual(h.over.winners,[1]);
 const t=put(['akiya'],{deck:Z(5),foe:['akiya']});t.supply.town=0;t.players[0].turns=3;t.players[1].turns=2;t.act(0,{next:true});assert.deepEqual(t.over.winners,[1]);
});
test('点：家庭菜園は10枚ごと、はじまりの地はアクション2種類ごと',()=>{
 const g=put(['hatake',...Z(19)],{deck:['hajimari','komin','koba','koba','asaichi','isshu','shaku']});const s=g.score(0);assert.equal(s.rows.hatake.vp,2);assert.equal(s.rows.hajimari.vp,2);assert.equal(s.total,3);
});
// ---- 第1弾 ----
const run=(name,f)=>test(`${CARDS[name].name}`,f);
run('monooki',()=>{const g=put(['monooki','akiya','akiya','zeni'],{deck:['taba','satsu']});g.use('monooki');g.sel('akiya','akiya');assert.deepEqual(g.names('hand').sort(),['satsu','taba','zeni']);});
run('gomi',()=>{const g=put(['gomi','akiya','akiya','zeni','zeni'],{});g.use('gomi');g.sel('akiya','akiya','zeni');assert.deepEqual(g.trashed,['akiya','akiya','zeni']);});
run('rusu',()=>{const g=put(['hosho'],{deck:Z(5),foe:['rusu']});g.use('hosho');assert.equal(count(g.all(1),'shaku'),0);});
run('kairan',()=>{const g=put(['kairan','komin'],{deck:Z(1),discard:['taba']});g.use('kairan');g.sel('taba');assert.deepEqual(g.names('deck'),['taba']);});
run('hanbai',()=>{const g=put(['hanbai','hanbai','satsu','satsu'],{deck:Z(3)});g.use('hanbai');g.use('hanbai');g.act(0,{treasures:true});assert.equal(g.turn.coins,4+2+2);});
run('fukubiki',()=>{const g=put(['fukubiki'],{deck:['koba',...Z(3)]});g.use('fukubiki');g.say('yes');assert.equal(g.names('hand').length,3);assert.deepEqual(g.names('play'),['fukubiki','koba']);assert.equal(g.turn.coins,2);});
run('komin',()=>{const g=put(['komin','koba'],{deck:Z(1)});g.use('komin');assert.equal(g.turn.actions,2);});
run('daiku',()=>{const g=put(['daiku'],{});g.use('daiku');assert.ok(!g.ask.piles.includes('asaichi'));g.say('koba');assert.ok(g.names('discard').includes('koba'));});
run('kaihi',()=>{const g=put(['kaihi'],{deck:[]});g.use('kaihi');g.sel('akiya');assert.deepEqual(g.names('deck'),['satsu']);assert.equal(g.foe.deck.at(-1).n,'akiya');});
run('shukin',()=>{const g=put(['shukin']);g.use('shukin');g.sel('akiya','akiya');assert.equal(g.foe.hand.length,3);assert.equal(g.turn.coins,2);});
run('ryogae',()=>{const g=put(['ryogae','zeni']);g.use('ryogae');g.sel('zeni');assert.equal(g.turn.coins,3);assert.deepEqual(g.trashed,['zeni']);});
run('tsuri',()=>{const g=put(['tsuri','akiya','komin'],{deck:Z(1)});g.supply.satsu=0;g.use('tsuri');g.sel('akiya');assert.deepEqual([g.turn.actions,g.turn.coins],[1,1]);assert.ok(g.names('discard').includes('akiya'));});
run('reform',()=>{const g=put(['reform','taba','zeni']);g.use('reform');g.sel('taba');assert.ok(g.ask.piles.includes('town'));g.say('town');assert.ok(g.names('discard').includes('town'));});
run('koba',()=>{const g=put(['koba'],{deck:Z(4)});g.use('koba');assert.equal(g.names('hand').length,3);});
run('isshu',()=>{const g=put(['isshu','isshu','koba','matsuri'],{deck:Z(9)});g.use('isshu');g.sel('isshu');g.sel('matsuri');g.sel('koba');assert.equal(g.turn.actions,4);assert.equal(g.names('hand').length,6);assert.equal(g.names('play').length,4);});
run('akisu',()=>{const g=put(['akisu'],{foeDeck:['satsu','taba',...Z(3)]});g.use('akisu');g.sel('satsu');assert.deepEqual(g.trashed,['satsu']);assert.deepEqual(g.foe.discard.map(c=>c.n),['taba']);assert.ok(g.names('discard').includes('taba'));});
run('hoso',()=>{const g=put(['hoso'],{deck:Z(5)});g.use('hoso');assert.equal(g.names('hand').length,4);assert.equal(g.foe.hand.length,6);assert.equal(g.turn.buys,2);});
run('matsuri',()=>{const g=put(['matsuri','koba']);g.use('matsuri');assert.deepEqual([g.turn.actions,g.turn.buys,g.turn.coins],[2,2,2]);});
run('tsuwa',()=>{const g=put(['tsuwa','koba'],{deck:Z(2)});g.use('tsuwa');assert.equal(g.names('hand').length,3);assert.equal(g.turn.actions,1);});
run('manga',()=>{const g=put(['manga','zeni'],{deck:['koba',...Z(8)]});g.use('manga');g.say('skip');assert.equal(g.names('hand').length,7);assert.deepEqual(g.names('discard'),['koba']);});
run('asaichi',()=>{const g=put(['asaichi','koba'],{deck:Z(1)});g.use('asaichi');assert.deepEqual([g.turn.actions,g.turn.buys,g.turn.coins],[1,2,1]);});
run('shokyu',()=>{const g=put(['shokyu','satsu']);g.use('shokyu');g.sel('satsu');assert.ok(!g.ask.piles.includes('koba'));g.say('taba');assert.deepEqual(g.names('hand'),['taba']);});
run('yomawari',()=>{const g=put(['yomawari','koba'],{deck:['zeni','shaku','taba']});g.use('yomawari');g.sel('shaku');g.sel();assert.deepEqual(g.trashed,['shaku']);assert.deepEqual(g.names('deck'),['taba']);
 const h=put(['yomawari','koba'],{deck:['zeni','taba','satsu']});h.use('yomawari');h.sel();h.sel();h.sel('satsu');assert.deepEqual(h.names('deck'),['taba','satsu']);});
run('hosho',()=>{const g=put(['hosho'],{deck:Z(2),seats:4});g.supply.shaku=2;g.use('hosho');assert.deepEqual([1,2,3].map(s=>count(g.all(s),'shaku')),[1,1,0]);});
run('toryo',()=>{const g=put(['toryo','akiya']);g.use('toryo');g.say('asaichi');g.sel('akiya');assert.deepEqual(g.names('hand'),['asaichi']);assert.deepEqual(g.names('deck'),['akiya']);});
// ---- 新弾 ----
run('hori',()=>{const g=put(['hori','koba'],{deck:['akiya','taba']});g.use('hori');g.sel('taba');assert.ok(g.names('hand').includes('taba'));assert.deepEqual([g.turn.actions,g.turn.coins],[1,1]);});
run('mecha',()=>{const g=put(['mecha','koba'],{deck:['zeni','shaku']});g.use('mecha');g.say('trash');assert.deepEqual(g.trashed,['shaku']);});
test('メカエルの点検：回した後に見せると、1枚につき1回だけ回し直せる',()=>{const g=put(['komichi','mecha'],{spins:[0,5]});g.use('komichi');assert.equal(g.ask.why,'respin');g.say('yes');assert.equal(g.ask.why,'gain');assert.equal(g.ask.max,7);assert.ok(g.names('hand').includes('mecha'));});
run('komichi',()=>{const g=put(['komichi'],{spins:[3]});g.use('komichi');assert.equal(g.ask.max,5);g.say(null);assert.equal(g.names('discard').length,0);});
run('riso',()=>{const g=put(['riso','shaku'],{deck:Z(4),spins:[2]});g.use('riso');g.say('2');g.sel('shaku');assert.equal(g.names('hand').length,3);assert.deepEqual(g.foe.discard.map(c=>c.n),['shaku']);
 const h=put(['riso','shaku'],{deck:Z(4),spins:[1],foe:['rusu']});h.use('riso');h.say('3');assert.equal(h.names('hand').length,2);h.sel('shaku');assert.ok(h.names('hand').includes('shaku'),'正式に逃げには押しつけられず、手札に残る');});
run('yano',()=>{const g=put(['yano','satsu','zeni','koba']);g.use('yano');g.sel('satsu','zeni');assert.equal(g.players[0].savings,4);g.act(0,{next:true});assert.throws(()=>g.act(0,{spend:5}));g.act(0,{spend:4});assert.equal(g.turn.coins,4);assert.equal(g.players[0].savings,0);});
run('sasaki',()=>{const g=put(['sasaki','koba'],{discard:['shaku','akiya','taba']});g.use('sasaki');g.sel('shaku','akiya');assert.deepEqual(g.names('discard'),['taba']);assert.equal(g.turn.actions,1);});
run('vdk',()=>{const g=put(['vdk'],{deck:Z(9),kingdom:['vdk','koba',...SETS[0].cards.filter(n=>n!=='koba').slice(0,8)]});for(const n of g.kingdom)if(!['vdk','koba','komin'].includes(n))g.supply[n]=0;g.use('vdk');g.say('koba');assert.equal(g.names('hand').length,3);assert.equal(g.supply.koba,10);assert.deepEqual(g.names('play'),['vdk']);});
run('gezo',()=>{const g=put(['gezo','koba'],{deck:Z(2)});g.use('gezo');assert.equal(g.foe.hand.length,6);g.sel('akiya');assert.equal(g.foe.hand.length,5);assert.equal(g.turn.actions,2);});
run('kobe',()=>{const g=put(['kobe'],{deck:Z(9),spins:[3,1]});g.use('kobe');g.say('ba');assert.equal(g.names('hand').length,1);assert.equal(g.turn.coins,3);});
run('hide',()=>{const g=put(['hide','akiya','akiya','koba'],{deck:Z(3)});g.use('hide');g.sel('akiya','akiya');assert.deepEqual(g.names('hand').sort(),['koba','zeni','zeni']);});
run('yuya',()=>{const g=put(['yuya','koba'],{spins:[2,3]});g.use('yuya');g.say('go');assert.equal(g.ask.pot,5);g.say('stop');assert.deepEqual([g.turn.coins,g.turn.buys,g.turn.actions],[5,2,1]);
 const h=put(['yuya','koba'],{spins:[5,1]});h.use('yuya');h.say('go');assert.equal(h.turn.coins,0);});
run('chiba',()=>{const g=put(['chiba','koba'],{deck:Z(1)});g.use('chiba');assert.equal(g.players[0].savings,1);assert.equal(g.turn.actions,1);});
test('ルーレットは、どのマスも同じくらい出る',()=>{const g=new Game({seed:SEED,kingdom:SETS[0].cards,seats:2}),n=Array(8).fill(0);for(let i=0;i<40000;i++)n[g.int(8)]++;for(const x of n)assert.ok(Math.abs(x-5000)<300,String(n));});

test('どの組み合わせ・人数・強さでも最後まで進み、カードは増えも減りもしない。やり直しても同じ結果になり、聞かれることには全部言葉がある',()=>{
 const WHO=Object.keys(RESIDENTS),lv=['easy','normal','hard'],asked=new Set(),kinds=new Set();
 for(let i=0;i<150;i++){const seats=2+i%3,g=new Game({seed:[i,7,7,7],kingdom:i<12?SETS[i%6].cards:randomKingdom([['first','keso'],['keso'],['first']][i%3]),seats,short:i%5===0});
  const total=()=>g.players.reduce((n,_,s)=>n+g.all(s).length,0)+g.trashed.length+Object.values(g.supply).reduce((a,b)=>a+b),all=total();
  while(!g.over){assert.ok(g.moves.length<5000,'終わらない');const s=g.ask.seat,v=g.view(s),q=v.ask;if(q.kind==='option')assert.ok(CHOOSE[q.why](q));else if(q.kind!=='turn')assert.ok(ASK[q.why](q,()=>'人')[1]);asked.add(q.why);g.act(s,decide(v,lv[(s+i)%3],i%2?WHO[(s*5+i)%WHO.length]:null));assert.equal(total(),all);assert.ok(g.turn.actions>=0&&g.turn.coins>=0&&g.turn.buys>=0&&!g.players.some(p=>p.aside.length&&g.ask?.kind==='turn'));}
  for(const e of g.log){kinds.add(e.k);assert.ok(line(e,()=>'人'),e.k);}
  if(i%10===0)assert.deepEqual(Game.load(JSON.parse(JSON.stringify(g.dump()))).view(0),g.view(0));
 }
 assert.ok(asked.size>=24,String([...asked]));assert.ok(kinds.size>=22,String([...kinds]));
});
test('つよいCPUは、やさしいCPUに大きく勝ち越す',()=>{let w=0;for(let i=0;i<60;i++){const me=i%2,g=new Game({seed:[i,1,2,3],kingdom:SETS[i%6].cards,seats:2});while(!g.over){const s=g.ask.seat;g.act(s,decide(g.view(s),s===me?'hard':'easy'));}w+=g.over.winners.includes(me)?1/g.over.winners.length:0;}assert.ok(w>=45,String(w));});

/** a と b を、6つの組み合わせで席を入れかえながら n 回。a の勝率と、終わりのデッキを返す。 */
function duel(a,b,n){let w=0;const decks=[];for(let i=0;i<n;i++){const me=i%2,g=new Game({seed:[i,4,2,1],kingdom:SETS[i%6].cards,seats:2});while(!g.over){const s=g.ask.seat;g.act(s,decide(g.view(s),'normal',s===me?a:b));}w+=g.over.winners.includes(me)?1/g.over.winners.length:0;decks.push(g.all(me).map(c=>c.n??c));}return {w:w/n,decks};}
test('住民13人の強さは、表示どおりの順になる',()=>{const by=l=>Object.keys(RESIDENTS).filter(k=>RESIDENTS[k].level===l),rate=(x,y)=>{let w=0,n=0;for(const a of by(x))for(const b of by(y)){w+=duel(a,b,12).w;n++;}return w/n;};
 assert.equal(Object.keys(RESIDENTS).length,13);assert.ok(rate('hard','normal')>.53);assert.ok(rate('normal','easy')>.75);});
test('住民のくせが、終わりのデッキに出る',()=>{const avg=(id,f)=>{const {decks}=duel(id,null,36);return decks.reduce((n,d)=>n+f(d),0)/decks.length;},count=(...k)=>d=>d.filter(n=>k.includes(n)).length,kinds=d=>new Set(d).size;
 assert.ok(avg('yano',count('satsu','taba'))>avg('gezo',count('satsu','taba')));assert.ok(avg('gezo',count('komin','matsuri','gezo','asaichi'))>avg('yano',count('komin','matsuri','gezo','asaichi')));
 assert.ok(avg('hide',d=>d.length)<avg('riso',d=>d.length));assert.ok(avg('komichi',kinds)>avg('yano',kinds)+2);});
test('短い試合：ケソタウンが少なく、お札2枚から始まる。続きからでも同じで、ふつうよりずっと早く終わる',()=>{
 const opt={seed:SEED,kingdom:SETS[0].cards,seats:2},g=new Game({...opt,short:true}),n=new Game(opt);assert.equal(g.supply.town,5);assert.equal(count(g.all(0),'satsu'),2);assert.equal(g.all(0).length,10);assert.equal(n.supply.town,8);assert.ok(!('short' in n.dump()));
 assert.deepEqual(Game.load(JSON.parse(JSON.stringify(g.dump()))).view(0),g.view(0));assert.equal(g.view(0).score,3);assert.equal(g.view(0).towns,5);
 const turns=short=>{let t=0;for(let i=0;i<24;i++){const g=new Game({seed:[i,5,5,5],kingdom:SETS[i%6].cards,seats:2,short});while(!g.over)g.act(g.ask.seat,decide(g.view(g.ask.seat),'hard'));t+=g.players[0].turns;}return t/24;};assert.ok(turns(true)<turns(false)*.72);
});
test('げぞは、アクションをつないで長い番を作る',()=>{
 const plays=who=>{let p=0,t=0;for(let i=0;i<30;i++){const g=new Game({seed:[i,8,8,8],kingdom:SETS.find(s=>s.id===['chain','big','mix'][i%3]).cards,seats:2});while(!g.over){const s=g.ask.seat;g.act(s,decide(g.view(s),'normal',s?'mecha':who));}p+=g.log.filter(e=>e.k==='play'&&e.s===0).length;t+=g.players[0].turns;}return p/t;};
 const [a,b]=[plays('gezo'),plays('yano')];assert.ok(a>1.7&&a>b*1.7,a+' '+b);
});
test('住民には、場面ごとのひとことがある',()=>{for(const [k,r] of Object.entries(RESIDENTS)){assert.equal(r.say.length,5,k);for(const t of r.say.flatMap(x=>x.split('|')))assert.ok(t&&[...t].length<=16,t);}});
