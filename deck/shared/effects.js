// カードの動き。g は engine.js の Game、p は使った人の席。人に聞く所だけ yield* になる。
import {CARDS,is} from './cards.js';
const coinOf=c=>CARDS[c.n].coin;
export const EFFECTS={
 *monooki(g,p){g.add({actions:1});const c=yield* g.pick(p,{why:'discard-draw',min:0,max:99});g.discard(p,c);g.draw(p,c.length);},
 *gomi(g,p){g.trash(p,yield* g.pick(p,{why:'trash',min:0,max:4}));},
 *rusu(g,p){g.draw(p,2);},
 *kairan(g,p){g.draw(p,1);g.add({actions:1});const [c]=yield* g.pick(p,{why:'topdeck',from:'discard',min:0,max:1});if(c)g.topdeck(p,c,'discard');},
 *hanbai(g,p){g.draw(p,1);g.add({actions:1});g.turn.vans++;},
 *fukubiki(g,p){g.add({coins:2});const [c]=g.reveal(p,1);if(!c)return;g.discard(p,[c],'aside');
  if(is(c.n,'action')&&(yield* g.choose(p,{why:'play-it',card:c.n,options:[['yes','使う'],['no','使わない']]}))==='yes')yield* g.play(p,c,'discard');},
 *komin(g,p){g.draw(p,1);g.add({actions:2});},
 *daiku(g,p){yield* g.gainUpTo(p,4);},
 *kaihi(g,p){g.gain(p,'satsu','deck');for(const v of g.victims(p)){const [c]=yield* g.pick(v,{why:'topdeck-victory',filter:c=>is(c.n,'victory'),min:1,max:1});if(c)g.topdeck(v,c,'hand',true);}},
 *shukin(g,p){g.add({coins:2});for(const v of g.victims(p)){const over=g.players[v].hand.length-3;if(over>0)g.discard(v,yield* g.pick(v,{why:'discard',min:over,max:over}));}},
 *ryogae(g,p){const [c]=yield* g.pick(p,{why:'trash-copper',filter:c=>c.n==='zeni',min:0,max:1,one:true});if(c){g.trash(p,[c]);g.add({coins:3});}},
 *tsuri(g,p){g.draw(p,1);g.add({actions:1,coins:1});const n=g.empties();if(n)g.discard(p,yield* g.pick(p,{why:'discard',min:n,max:n}));},
 *reform(g,p){const [c]=yield* g.pick(p,{why:'remodel',min:1,max:1});if(!c)return;g.trash(p,[c]);yield* g.gainUpTo(p,CARDS[c.n].cost+2);},
 *koba(g,p){g.draw(p,3);},
 *isshu(g,p){const [c]=yield* g.pick(p,{why:'twice',filter:c=>is(c.n,'action'),min:0,max:1});if(!c)return;yield* g.play(p,c,'hand');yield* g.effect(p,c.n,true);},
 *akisu(g,p){g.gain(p,'taba');for(const v of g.victims(p)){const two=g.reveal(v,2),rich=two.filter(c=>is(c.n,'treasure')&&c.n!=='zeni');
  const [c]=new Set(rich.map(c=>c.n)).size>1?yield* g.pick(v,{why:'lose-treasure',cards:rich,min:1,max:1}):rich;if(c)g.trash(v,[c],'aside');g.discard(v,two.filter(x=>x!==c),'aside');}},
 *hoso(g,p){g.draw(p,4);g.add({buys:1});for(const o of g.others(p))g.draw(o,1);},
 *matsuri(g){g.add({actions:2,buys:1,coins:2});},
 *tsuwa(g,p){g.draw(p,2);g.add({actions:1});},
 *manga(g,p){const me=g.players[p],skip=[];while(me.hand.length<7){const [c]=g.look(p,1);if(!c)break;
   if(is(c.n,'action')&&(yield* g.choose(p,{why:'set-aside',card:c.n,options:[['keep','手札に入れる'],['skip','脇に置く']]}))==='skip')skip.push(c);else g.toHand(p,[c]);}
  g.discard(p,skip,'aside');},
 *asaichi(g,p){g.draw(p,1);g.add({actions:1,buys:1,coins:1});},
 *shokyu(g,p){const [c]=yield* g.pick(p,{why:'upgrade',filter:c=>is(c.n,'treasure'),min:0,max:1});if(!c)return;g.trash(p,[c]);yield* g.gainUpTo(p,CARDS[c.n].cost+3,{to:'hand',filter:n=>is(n,'treasure')});},
 *yomawari(g,p){g.draw(p,1);g.add({actions:1});let two=g.look(p,2);
  const t=yield* g.pick(p,{why:'peek-trash',cards:two,min:0,max:2});g.trash(p,t,'aside');two=two.filter(c=>!t.includes(c));
  const d=yield* g.pick(p,{why:'peek-discard',cards:two,min:0,max:2});g.discard(p,d,'aside');two=two.filter(c=>!d.includes(c));
  if(two.length===2&&two[0].n!==two[1].n){const [first]=yield* g.pick(p,{why:'order',cards:two,min:1,max:1});two=[first,two.find(c=>c!==first)];}
  g.putBack(p,two);},
 *hosho(g,p){g.draw(p,2);for(const v of g.victims(p))g.gain(v,'shaku');},
 *toryo(g,p){yield* g.gainUpTo(p,5,{to:'hand'});const [c]=yield* g.pick(p,{why:'topdeck',min:1,max:1});if(c)g.topdeck(p,c,'hand');},
 // ---- 新弾 ----
 *hori(g,p){g.add({actions:1});const two=g.look(p,2);if(!two.length)return;const [c]=yield* g.pick(p,{why:'dig',cards:two,min:1,max:1});g.toHand(p,[c]);
  const rest=two.filter(x=>x!==c);g.discard(p,rest,'aside');if(rest.some(x=>is(x.n,'victory')||is(x.n,'curse')))g.add({coins:1});},
 *mecha(g,p){g.draw(p,1);g.add({actions:1});const [c]=g.look(p,1);if(!c)return;
  const a=yield* g.choose(p,{why:'inspect',card:c.n,options:[['keep','上に戻す'],['discard','捨てる'],['trash','廃棄する']]});if(a==='trash')g.trash(p,[c],'aside');else if(a==='discard')g.discard(p,[c],'aside');else g.putBack(p,[c]);},
 *komichi(g,p){const n=yield* g.spin(p);yield* g.gainUpTo(p,n+2,{optional:true});},
 *riso(g,p){const say=Number(yield* g.choose(p,{why:'declare',options:[['1','1'],['2','2'],['3','3']]}));g.note({k:'declare',s:p,n:say});const n=yield* g.spin(p);g.draw(p,n>=say?say+1:1);
  const left=g.others(p)[0],[c]=yield* g.pick(p,{why:'push',min:0,max:1,to:left});if(!c)return;if(!g.victims(p,[left]).length)return;g.pass(p,left,c);},
 *yano(g,p){g.add({actions:1});g.save(p,1);const c=yield* g.pick(p,{why:'save',filter:c=>is(c.n,'treasure'),min:0,max:99});g.discard(p,c);g.save(p,c.reduce((n,x)=>n+coinOf(x),0));},
 *sasaki(g,p){g.add({actions:1});g.trash(p,yield* g.pick(p,{why:'trash',from:'discard',min:0,max:2}),'discard');},
 *vdk(g,p){const pool=g.kingdom.filter(n=>n!=='vdk'&&is(n,'action')&&CARDS[n].cost<=5&&g.supply[n]>0),two=[];while(two.length<2&&pool.length)two.push(pool.splice(g.int(pool.length),1)[0]);
  g.note({k:'riddle',s:p,c:two});if(!two.length)return;const n=two.length===1?two[0]:yield* g.choose(p,{why:'riddle',options:two.map(n=>[n,CARDS[n].name]),cards:true});g.note({k:'mimic',s:p,c:[n]});yield* g.effect(p,n);},
 *gezo(g,p){g.draw(p,2);g.add({actions:2});for(const o of g.others(p)){if(g.draw(o,1).length)g.discard(o,yield* g.pick(o,{why:'discard',min:1,max:1}));}},
 *kobe(g,p){const a=yield* g.spin(p),b=yield* g.spin(p);const how=a===b?'ab':yield* g.choose(p,{why:'split',a,b,options:[['ab',`カード${a}枚・コイン${b}`],['ba',`カード${b}枚・コイン${a}`]]});
  const [cards,coins]=how==='ab'?[a,b]:[b,a];g.draw(p,cards);g.add({coins});},
 *hide(g,p){g.draw(p,1);g.add({actions:1});const c=yield* g.pick(p,{why:'trash',min:0,max:2});g.trash(p,c);if(c.length===2)g.draw(p,1);},
 *yuya(g,p){g.add({actions:1,buys:1});let pot=0;for(;;){const n=yield* g.spin(p,{bust:true});if(n<2){if(pot)g.note({k:'bust',s:p,n:pot});return;}pot+=n;
  if((yield* g.choose(p,{why:'gamble',pot,options:[['stop',`やめる（コイン +${pot}）`],['go','もう1回']]}))==='stop'){g.add({coins:pot});g.note({k:'cash',s:p,n:pot});return;}}},
 *chiba(g,p){g.draw(p,1);g.add({actions:1});g.save(p,1);},
};
