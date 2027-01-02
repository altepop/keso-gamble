// ルールの正本。画面・通信・時計を知らない。同じ種（seed）と同じ手（moves）からは、必ず同じ試合になる。
// 保存は「種と手の一覧」だけ。読み直す時は最初からたどり直す（Game.load）。
import {CARDS,BASICS,WHEEL,is,validKingdom} from './cards.js';
import {EFFECTS} from './effects.js';
/** 途中の試合をたどり直せなくなる変更（カードの動き・聞く順番）をしたら、1つ増やす。 */
export const RULES=1;
export const MAX_PLAYERS=4;
const bad=m=>Object.assign(Error(m),{illegal:true});
/** sfc32。種は32ビットの数4つ。 */
function generator([a,b,c,d]){const next=()=>{a|=0;b|=0;c|=0;d|=0;const t=(a+b|0)+d|0;d=d+1|0;a=b^b>>>9;b=c+(c<<3)|0;c=(c<<21|c>>>11)+t|0;return (t>>>0);};for(let i=0;i<15;i++)next();return next;}
export const newSeed=()=>[...crypto.getRandomValues(new Uint32Array(4))];

/** ケソタウンの枚数。短い試合は、これが少なく、最初の小銭2枚が「お札」になる（約12周で終わる）。 */
export const townsOf=(seats,short)=>short?{2:5,3:6,4:8}[seats]:seats===2?8:12;

export class Game{
 constructor({seed,kingdom,seats,short=false}){
  if(!validKingdom(kingdom))throw Error('kingdom');if(!(seats>=2&&seats<=MAX_PLAYERS))throw Error('seats');
  if(!Array.isArray(seed)||seed.length!==4||!seed.every(n=>Number.isInteger(n)&&n>=0&&n<2**32))throw Error('seed');
  Object.assign(this,{seed:[...seed],kingdom:[...kingdom],seats,short:!!short,moves:[],log:[],trashed:[],over:null,ids:0,src:[]});
  this.next=generator(seed);const v=seats===2?8:12,silver=short?2:0;
  this.supply={zeni:60-7*seats,satsu:40,taba:30,akiya:v,shoten:v,town:townsOf(seats,short),shaku:10*(seats-1)};
  for(const n of kingdom)this.supply[n]=is(n,'victory')?v:10;
  this.players=Array.from({length:seats},()=>({deck:[...Array(7-silver).fill('zeni'),...Array(silver).fill('satsu'),...Array(3).fill('akiya')].map(n=>this.make(n)),hand:[],discard:[],play:[],aside:[],savings:0,turns:0}));
  for(const p of this.players)this.shuffle(p.deck);this.players.forEach((_,i)=>this.draw(i,5,true));
  this.first=this.int(seats);this.turn={seat:this.first,no:1,phase:'action',actions:1,buys:1,coins:0,vans:0,bought:false,silver:false};
  this.flow=this.run();this.step();
 }
 static load({rules,seed,kingdom,seats,short,moves}){if(rules!==RULES)throw Error('rules changed');const g=new Game({seed,kingdom,seats,short});for(const [s,a] of moves)g.act(s,asMove(a));return g;}
 dump(){return {rules:RULES,seed:this.seed,kingdom:this.kingdom,seats:this.seats,...(this.short&&{short:true}),moves:this.moves};}
 // ---- 乱数・カードの移動 ----
 /** 0以上n未満。割り切れない端の分は引き直し、どの目も同じ確率にする。 */
 int(n){const top=2**32-2**32%n;let x;do x=this.next();while(x>=top);return x%n;}
 shuffle(a){for(let i=a.length-1;i>0;i--){const j=this.int(i+1);[a[i],a[j]]=[a[j],a[i]];}}
 make(n){return {id:++this.ids,n};}
 note(e){this.log.push({i:this.log.length,...e});}
 /** 山札は配列の最後が一番上。足りなければ捨て札を切り直す。 */
 take(s,n){const p=this.players[s],out=[];while(out.length<n){if(!p.deck.length){if(!p.discard.length)break;p.deck=p.discard;p.discard=[];this.shuffle(p.deck);this.note({k:'shuffle',s});}out.push(p.deck.pop());}return out;}
 draw(s,n,quiet=false){const c=this.take(s,n);this.players[s].hand.push(...c);if(c.length&&!quiet)this.note({k:'draw',s,n:c.length,own:c.map(x=>x.n)});return c;}
 /** 自分だけが見る。 */
 look(s,n){const c=this.take(s,n);this.players[s].aside.push(...c);return c;}
 /** 全員に見せる。 */
 reveal(s,n){const c=this.look(s,n);if(c.length)this.note({k:'reveal',s,c:c.map(x=>x.n)});return c;}
 pull(s,cards,from){const z=this.players[s][from];for(const c of cards){const i=z.indexOf(c);if(i<0)throw Error('card is not in '+from);z.splice(i,1);}}
 discard(s,cards,from='hand'){if(!cards.length)return;this.pull(s,cards,from);this.players[s].discard.push(...cards);this.note({k:'discard',s,c:cards.map(x=>x.n)});}
 trash(s,cards,from='hand'){if(!cards.length)return;this.pull(s,cards,from);this.trashed.push(...cards.map(x=>x.n));this.note({k:'trash',s,c:cards.map(x=>x.n)});}
 topdeck(s,c,from,open=from==='discard'){this.pull(s,[c],from);this.players[s].deck.push(c);this.note({k:'topdeck',s,n:1,...(open?{c:[c.n]}:{own:[c.n]})});}
 toHand(s,cards){this.pull(s,cards,'aside');this.players[s].hand.push(...cards);this.note({k:'draw',s,n:cards.length,own:cards.map(x=>x.n)});}
 /** cards[0] が一番上になる。 */
 putBack(s,cards){this.pull(s,cards,'aside');this.players[s].deck.push(...[...cards].reverse());}
 pass(s,to,c){this.pull(s,[c],'hand');this.players[to].discard.push(c);this.note({k:'push',s,to,c:[c.n]});}
 gain(s,n,to='discard',k='gain'){if(!(this.supply[n]>0))return null;this.supply[n]--;const c=this.make(n);this.players[s][to].push(c);this.note({k,s,c:[n],...(to!=='discard'&&{to})});return c;}
 add({actions=0,buys=0,coins=0}){const t=this.turn;t.actions+=actions;t.buys+=buys;t.coins+=coins;}
 save(s,n){if(n){this.players[s].savings+=n;this.note({k:'save',s,n});}}
 others(s){return Array.from({length:this.seats-1},(_,i)=>(s+1+i)%this.seats);}
 /** アタックが効く人。「正式に逃げ」を持つ人は外す。 */
 victims(s,list=this.others(s)){return list.filter(o=>{const safe=this.players[o].hand.some(c=>c.n==='rusu');if(safe)this.note({k:'block',s:o});return !safe;});}
 empties(){return Object.values(this.supply).filter(n=>n===0).length;}
 // ---- 人に聞く ----
 get card(){return this.src.at(-1)??null;}
 /** カードを選ばせる。選びようがない時は聞かずに進む。 */
 *pick(s,{why,from='hand',cards=null,filter=()=>true,min,max,one=false,to}){
  let can=cards??this.players[s][from].filter(filter);if(one)can=can.slice(0,1);max=Math.min(max,can.length);min=Math.min(min,max);
  if(!max||min===can.length)return [...can];
  const a=yield {kind:'cards',seat:s,why,from:cards?'look':from,min,max,cards:can,src:this.card,...(to!==undefined&&{to})};return a.map(id=>can.find(c=>c.id===id));
 }
 *choose(s,{why,options,...more}){return yield {kind:'option',seat:s,why,options,src:this.card,...more};}
 *gainUpTo(s,max,{to='discard',filter=()=>true,optional=false}={}){
  const piles=Object.keys(this.supply).filter(n=>this.supply[n]>0&&CARDS[n].cost<=max&&filter(n));if(!piles.length)return null;
  const n=piles.length===1&&!optional?piles[0]:yield {kind:'pile',seat:s,why:'gain',max,piles,optional,to,src:this.card};return n?this.gain(s,n,to):null;
 }
 /** ルーレット。bust は 0と1 が「はずれ」。「メカエルの点検」を持っていれば、1枚につき1回だけ回し直せる。 */
 *spin(s,{bust=false}={}){
  const turn=()=>{const at=this.int(WHEEL.length),n=WHEEL[at];this.note({k:'spin',s,n,at,...(bust&&{bust})});return n;};let n=turn();
  for(const c of this.players[s].hand.filter(c=>c.n==='mecha')){if((yield* this.choose(s,{why:'respin',n,bust,card:c.n,options:[['no',`${n}のまま`],['yes','回し直す']]}))!=='yes')break;this.note({k:'show',s,c:['mecha']});n=turn();}
  return n;
 }
 // ---- 使う ----
 *play(s,c,from='hand'){this.pull(s,[c],from);this.players[s].play.push(c);yield* this.effect(s,c.n);}
 *effect(s,n,again=false){this.note({k:'play',s,c:[n],...(again&&{again})});this.src.push(n);yield* EFFECTS[n](this,s);this.src.pop();}
 treasure(s,c){const t=this.turn;this.pull(s,[c],'hand');this.players[s].play.push(c);t.coins+=CARDS[c.n].coin;if(c.n==='satsu'&&!t.silver){t.silver=true;t.coins+=t.vans;}}
 affordable(){const t=this.turn;return t.buys>0?Object.keys(this.supply).filter(n=>this.supply[n]>0&&CARDS[n].cost<=t.coins):[];}
 *run(){
  for(;;){
   const t=this.turn,s=t.seat,p=this.players[s];p.turns++;this.note({k:'turn',s,n:t.no});
   while(t.phase==='action'){
    const can=p.hand.filter(c=>is(c.n,'action'));if(!t.actions||!can.length)break;
    const a=yield {kind:'turn',phase:'action',seat:s,plays:can};if(a.next)break;
    t.actions--;yield* this.play(s,can.find(c=>c.id===a.play));
   }
   t.phase='buy';
   while(t.buys>0){
    const rich=t.bought?[]:p.hand.filter(c=>is(c.n,'treasure'));
    const a=yield {kind:'turn',phase:'buy',seat:s,plays:rich,buys:this.affordable(),savings:p.savings};if(a.next)break;
    if(a.treasures){this.note({k:'pay',s,c:rich.map(c=>c.n)});for(const c of rich)this.treasure(s,c);}
    else if(a.play){const c=rich.find(c=>c.id===a.play);this.note({k:'pay',s,c:[c.n]});this.treasure(s,c);}
    else if(a.spend){p.savings-=a.spend;t.coins+=a.spend;this.note({k:'spend',s,n:a.spend});}
    else{t.coins-=CARDS[a.buy].cost;t.buys--;t.bought=true;this.gain(s,a.buy,'discard','buy');}
   }
   // 片づけ。終わりの確認は、引き直した後に行う。
   p.discard.push(...p.play,...p.hand);p.play=[];p.hand=[];this.draw(s,5,true);
   if(!this.supply.town||this.empties()>=3)return this.finish();
   const seat=(s+1)%this.seats;this.turn={seat,no:t.no+(seat===this.first?1:0),phase:'action',actions:1,buys:1,coins:0,vans:0,bought:false,silver:false};
  }
 }
 // ---- 点 ----
 all(s){const p=this.players[s];return [...p.deck,...p.hand,...p.discard,...p.play,...p.aside].map(c=>c.n);}
 score(s){const all=this.all(s),kinds=new Set(all.filter(n=>is(n,'action'))).size,rows={};let total=0;
  for(const n of all){const c=CARDS[n],v=n==='hatake'?Math.floor(all.length/10):n==='hajimari'?Math.floor(kinds/2):c.vp;if(!v&&!is(n,'victory'))continue;rows[n]??={count:0,vp:0};rows[n].count++;rows[n].vp+=v;total+=v;}return {total,rows};}
 finish(){const sc=this.players.map((p,s)=>({seat:s,turns:p.turns,...this.score(s)})),best=Math.max(...sc.map(x=>x.total)),top=sc.filter(x=>x.total===best),few=Math.min(...top.map(x=>x.turns));
  // 同点なら、手番の少なかった人の勝ち。それも同じなら引き分け。
  this.over={scores:sc,winners:top.filter(x=>x.turns===few).map(x=>x.seat)};this.ask=null;this.note({k:'end'});}
 // ---- 手を受け取る ----
 step(v){const r=this.flow.next(v);this.ask=r.done?null:r.value;}
 act(s,a){if(this.over)throw bad('試合は終わっています。');const q=this.ask;if(q.seat!==s)throw bad('今はほかの人の番です。');const v=check(q,a);this.moves.push([s,v]);this.step(v);}
 /** その席から見える物だけ。ほかの人の手札・山札の中身・引いたカードは入れない。 */
 view(s,{tail=80}={}){
  const q=this.ask,mine={};if(s!==null&&s!==undefined)for(const n of this.all(s))mine[n]=(mine[n]??0)+1;
  const card=c=>({id:c.id,n:c.n}),shown=q&&q.seat===s?{...q,...(q.cards&&{cards:Array.isArray(q.cards)?q.cards.map(card):q.cards}),...(q.plays&&{plays:q.plays.map(c=>c.id)})}:q?{kind:'wait',seat:q.seat,src:q.src??null}:null;
  const {seat,no,phase,actions,buys,coins,vans,silver}=this.turn;
  return {seat:s??null,move:this.moves.length,kingdom:this.kingdom,supply:{...this.supply},trash:[...this.trashed],turn:{seat,no,phase,actions,buys,coins,vans:silver?0:vans},first:this.first,towns:townsOf(this.seats,this.short),score:this.players[s]?this.score(s).total:null,
   players:this.players.map(p=>({deck:p.deck.length,hand:p.hand.length,discard:p.discard.length,top:p.discard.at(-1)?.n??null,play:p.play.map(card),savings:p.savings,turns:p.turns})),
   hand:this.players[s]?.hand.map(card)??[],mine,ask:shown,log:this.log.slice(-tail).map(({own,...e})=>own&&e.s===s?{...e,c:own}:e),over:this.over};
 }
}
/** 送られてきた手を確かめ、余計な物を落とした形で返す。 */
function check(q,a){
 if(!a||typeof a!=='object')throw bad('手の形が正しくありません。');
 if(q.kind==='turn'){
  if(a.next===true)return {next:true};
  if(q.phase==='buy'){
   if(a.treasures===true&&q.plays.length)return {treasures:true};
   if(q.buys.includes(a.buy))return {buy:a.buy};
   if(Number.isInteger(a.spend)&&a.spend>0&&a.spend<=q.savings)return {spend:a.spend};
  }
  if(q.plays.some(c=>c.id===a.play))return {play:a.play};
  throw bad('今その手は使えません。');
 }
 if(q.kind==='cards'){const ids=a.pick;if(!Array.isArray(ids)||ids.length<q.min||ids.length>q.max||new Set(ids).size!==ids.length||!ids.every(id=>q.cards.some(c=>c.id===id)))throw bad('選んだカードを確かめてください。');return [...ids];}
 if(q.kind==='option'){if(!q.options.some(o=>o[0]===a.pick))throw bad('選び直してください。');return a.pick;}
 if(q.kind==='pile'){if(a.pick===null&&q.optional)return null;if(!q.piles.includes(a.pick))throw bad('そのカードは獲得できません。');return a.pick;}
 throw bad('不明な手です。');
}
/** 保存した手（check を通した値）を、もう一度 act に渡せる形へ戻す。 */
export const asMove=v=>Array.isArray(v)||typeof v==='string'||v===null?{pick:v}:v;
