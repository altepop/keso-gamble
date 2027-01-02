// CPU。見てよい物（Game.view）だけで決める。同じ盤面と種からは同じ手を返すので、途中から読み直しても試合がずれない。
import {CARDS,is} from './cards.js';
import {fancy,resident} from './residents.js';
export const LEVELS=Object.freeze({easy:'やさしい',normal:'ふつう',hard:'つよい'});
/** 手番のアクションを減らさない札（使って損がないので先に出す）。 */
const FREE=new Set(['monooki','kairan','hanbai','komin','tsuri','matsuri','tsuwa','asaichi','yomawari','hori','mecha','yano','sasaki','gezo','hide','yuya','chiba']);
const ADDS=new Set(['komin','matsuri','gezo']);
/** 買う時の好み。5コインの札で8前後、「お札」が3、「札束」が9。数字は cpu 同士の対戦で合わせた。 */
export const WANT={gomi:3.4,monooki:1.5,rusu:2.4,kairan:2.5,hanbai:3.3,fukubiki:3.2,komin:2.2,daiku:2.3,kaihi:4,hatake:1.5,shukin:5,ryogae:3.9,tsuri:4.2,reform:3.8,koba:5,isshu:3.5,akisu:6.4,hoso:6.6,matsuri:6.6,tsuwa:7.6,manga:6.4,asaichi:6.9,shokyu:5.9,yomawari:7.4,hosho:9.5,toryo:7.5,
 hori:3.4,mecha:3.6,komichi:3.1,riso:5.2,yano:4.3,sasaki:3.7,vdk:3.7,hajimari:1.5,gezo:7.2,kobe:7.1,hide:7.5,yuya:7,chiba:7.1};
/** 同じ札を何枚まで持つか。 */
const CAP={gomi:1,monooki:1,kairan:1,daiku:1,ryogae:1,reform:1,shokyu:1,sasaki:1,toryo:1,fukubiki:2,isshu:2,komichi:1,hide:2,kaihi:1,yomawari:2,rusu:1,mecha:2,yano:1,hori:2,hanbai:2,komin:3};
const junk=n=>n==='shaku'||n==='akiya';
function dice(v,salt){let h=2166136261^salt;for(const c of `${v.move}:${v.seat}:${v.hand.map(x=>x.id)}:${v.supply.zeni}`)h=Math.imul(h^c.charCodeAt(0),16777619);return ()=>{h=Math.imul(h^h>>>15,2246822519);h=Math.imul(h^h>>>13,3266489917);h^=h>>>16;return (h>>>0)/2**32;};}
/** いらない順。小さいほど先に手放す。late は終盤（点の札を捨てない）。 */
function keep(n,v,late){if(n==='shaku')return -5;if(n==='akiya')return late?6:-2;if(n==='zeni')return 1;if(is(n,'victory'))return late?50:20;if(n==='satsu')return 5;if(n==='taba')return 12;return 3+CARDS[n].cost;}
/** 手札を捨てる時の順。点の札は働かないので先に捨てる。 */
const use=n=>n==='shaku'||is(n,'victory')?-1:is(n,'treasure')?CARDS[n].coin*2-.5:CARDS[n].cost+.5;
/** ケソタウンの残り。短い試合では、ふつうの枚数に直して見る（半分しかない時から終盤と思わないように）。 */
const townsLeft=v=>Math.ceil(v.supply.town*(v.players.length===2?8:12)/v.towns);
const lateOf=v=>townsLeft(v)<=(v.players.length>2?4:3)||Object.values(v.supply).filter(n=>!n).length>=2;
const money=v=>(v.mine.zeni??0)+(v.mine.satsu??0)*2+(v.mine.taba??0)*3;
const size=v=>Object.values(v.mine).reduce((a,b)=>a+b,0);
let taste=WANT,who=null;
/** 調整用：好みを一時的に差し替えて1手決める。 */
export const decideWith=(want,v,level)=>{taste=want;try{return decide(v,level);}finally{taste=WANT;}};
/** 手札が何枚増えるか（自分の分を引いた正味ではなく、引く枚数）。 */
const DRAWS={rusu:2,koba:3,hoso:4,hosho:2,tsuwa:2,manga:3,gezo:2,kobe:2,riso:2};
/** アクションを組む人の数字。cpu 同士の対戦で合わせた。 */
const PLAN={free:1.1,more:1,draw:1,pair:1.5,room:1,jam:3,trash:1,rich:14,cut:1,cap:1};
/** アクションを組む人の上乗せ。much は組みたい度合い（residents.js の plan）。引く札と「増やす札」の数をそろえて、番を長くする。 */
function build(n,v,w,much){
 const P=PLAN,sum=f=>Object.entries(v.mine).reduce((s,[k,c])=>s+f(k)*c,0),more=sum(k=>ADDS.has(k)?1:0),ends=sum(k=>is(k,'action')&&!FREE.has(k)?1:0);
 if(!is(n,'action'))return w-(money(v)>=P.rich?P.cut*much:0);
 if(ADDS.has(n))return w+(P.more+Math.max(0,ends-more)*P.pair)*much;
 if(['gomi','hide','yomawari','sasaki'].includes(n))return w+P.trash*much;
 if(FREE.has(n))return w+(P.free+(DRAWS[n]?P.draw:0))*much;
 return w+(DRAWS[n]?P.draw*much:0)-(ends<more+P.room?0:P.jam);
}
function worth(n,v,level){
 const have=v.mine[n]??0,all=size(v),town=townsLeft(v),late=lateOf(v);
 if(n==='town')return 100;if(n==='shaku')return -1;
 // お金を削りすぎて何も買えなくなった時だけ、小銭から立て直す。
 if(n==='zeni')return money(v)<4?2:-1;
 if(n==='shoten')return town<=(level==='easy'?2:v.players.length>2?5:4)+(who?.early??0)?30:.1;
 if(n==='akiya')return town<=2?8:-.5;
 if(n==='hatake')return late?9+all/10:all>28?3.5:-.2;
 if(n==='hajimari'){const k=Object.keys(v.mine).filter(x=>is(x,'action')).length;return k>=4&&late?8+k:-.2;}
 const extra=who?fancy(who,n,have,v.players[v.seat].turns):0;
 const plan=late?0:who?.plan??0;
 if(n==='satsu'||n==='taba'){const w=(n==='taba'?9:late?2:3)+extra;return plan?build(n,v,w,plan):w;}
 if(level==='easy')return have<2?1+CARDS[n].cost+extra:0;
 // 終盤は、使う前に終わるので買わない。
 if(town<=2||have>=(CAP[n]??(FREE.has(n)?5:2))+(plan&&(ADDS.has(n)||DRAWS[n])?PLAN.cap:0))return -.3;
 let w=(taste[n]??CARDS[n].cost)+extra;
 const acts=Object.entries(v.mine).filter(([x])=>is(x,'action')),ends=acts.reduce((s,[x,c])=>s+(FREE.has(x)?0:c),0),more=acts.reduce((s,[x,c])=>s+(ADDS.has(x)?c:0),0);
 if(!plan&&!FREE.has(n)&&ends>=1+more+Math.floor(all/12))w-=4;
 if(ADDS.has(n)&&n==='komin')w+=Math.min(3,(ends-more-1)*1.6);
 if(n==='hosho'&&!v.supply.shaku)w=5;
 if((n==='gomi'||n==='sasaki'||n==='hide')&&(v.players[v.seat].turns>6))w-=3;
 if(n==='rusu'&&v.kingdom.some(k=>is(k,'attack')))w+=1;
 // お金の薄いデッキに、安い札を足さない。
 if(CARDS[n].cost<=4&&money(v)<all*.85)w-=1.2;
 return (plan?build(n,v,w,plan):w)-have*.35;
}
const best=(list,f)=>{let top=null,t=-Infinity;for(const x of list){const y=f(x);if(y>t){t=y;top=x;}}return [top,t];};
/** アクションを出す順。増やす札→引く札→残り。 */
function order(n,v){
 const hand=v.hand.map(c=>c.n),spare=v.turn.actions>1;
 if(n==='isshu'){const o=hand.filter(x=>is(x,'action')&&x!=='isshu');return o.length?95:0;}
 if(n==='sasaki')return v.players[v.seat].discard?60:5;
 if(ADDS.has(n))return 90+(n==='gezo'?3:0);if(n==='monooki')return hand.some(x=>use(x)<0)?40:10;if(n==='yano')return 20;
 if(FREE.has(n))return 70+CARDS[n].cost;
 if(n==='gomi')return hand.some(junk)||hand.filter(x=>x==='zeni').length>2?48:0;
 if(n==='ryogae')return hand.includes('zeni')?45:0;if(n==='shokyu')return hand.some(x=>x==='zeni'||x==='satsu')?44:0;
 if(n==='reform')return hand.some(x=>junk(x)||x==='taba'&&lateOf(v))?36:2;
 if(n==='toryo'&&hand.length<2)return 30;
 return (WANT[n]??3)*6+(spare&&['koba','hoso','hosho','rusu','manga','kobe','riso'].includes(n)?20:0);
}
function turn(q,v,level,rnd){
 // うっかり：使えるアクションを出し忘れる。
 if(who?.slip&&q.phase==='action'&&rnd()<who.slip)return {next:true};
 const noise=who?who.noise:level==='easy'?3:level==='normal'?2.4:0;
 if(q.phase==='action'){const c=v.hand.filter(c=>q.plays.includes(c.id)),[x,s]=best(c,c=>level==='easy'?rnd():order(c.n,v));return s>0?{play:x.id}:{next:true};}
 if(q.plays.length)return {treasures:true};
 const t=v.turn,pick=coins=>best(Object.keys(v.supply).filter(n=>v.supply[n]>0&&CARDS[n].cost<=coins),n=>worth(n,v,level)+rnd()*noise);
 let [n,w]=pick(t.coins);
 // へそくりは、あと少しで大きい物に届く時だけ使う。
 if(q.savings){for(let s=1;s<=q.savings;s++){const [m,x]=pick(t.coins+s);if(x>w+1.5&&(CARDS[m].cost>=6||x-w>=3))return {spend:s};}}
 // 負けている時は終わらせない。ただし長引いたら、にらみ合いをやめる。
 if(level==='hard'&&n&&v.players[v.seat].turns<32&&ends(v,n)){const r=race(v,n);if(r<0){const [m]=best(Object.keys(v.supply).filter(x=>v.supply[x]>0&&CARDS[x].cost<=t.coins&&!ends(v,x)),x=>worth(x,v,level));return m&&worth(m,v,level)>0?{buy:m}:{next:true};}}
 return n&&w>0?{buy:n}:{next:true};
}
const ends=(v,n)=>n==='town'?v.supply.town===1:v.supply[n]===1&&Object.values(v.supply).filter(x=>!x).length>=2;
/** 終わらせると勝つか。相手の点は分からないので、減った点の札から多めに見積もる。 */
function race(v,n){
 const two=v.players.length===2,full=two?8:12,mine=Object.entries(v.mine).reduce((s,[k,c])=>s+c*CARDS[k].vp,0)+Math.max(0,CARDS[n].vp);
 const gone=k=>(k==='town'?v.towns:full)-v.supply[k]-v.trash.filter(x=>x===k).length,rest=6*gone('town')+3*gone('shoten')+gone('akiya')+3*v.players.length-(mine-Math.max(0,CARDS[n].vp))-(10*(v.players.length-1)-v.supply.shaku-(v.mine.shaku??0));
 return mine-rest/(v.players.length-1);
}
/** いまの問い（view.ask）への答え。id は住民（residents.js）。いなければ、くせのない level どおりの手。 */
export function decide(v,level='normal',id=null){
 who=resident(id);if(who)level=who.level;
 const q=v.ask,rnd=dice(v,level.length),late=lateOf(v);
 if(q.kind==='turn')return turn(q,v,level,rnd);
 const ids=c=>({pick:c.map(x=>x.id)}),cards=Array.isArray(q.cards)?q.cards:[],low=f=>[...cards].sort((a,b)=>f(a.n)-f(b.n)),need=q.min??0;
 if(q.kind==='cards')switch(q.why){
  case 'trash':{const coins=(v.mine.zeni??0)+(v.mine.satsu??0)*2+(v.mine.taba??0)*3;let z=level==='hard'?Math.max(0,coins-7):0;
   const c=low(n=>keep(n,v,late)).filter(c=>c.n==='shaku'||c.n==='akiya'&&!late||c.n==='zeni'&&!late&&z-->0);return ids(c.slice(0,q.max));}
  case 'peek-trash':return ids(cards.filter(c=>c.n==='shaku'||!late&&(c.n==='akiya'||level==='hard'&&c.n==='zeni'&&(v.mine.satsu??0)+(v.mine.taba??0)*2>3)));
  case 'peek-discard':return ids(cards.filter(c=>is(c.n,'victory')||c.n==='zeni'));
  case 'discard-draw':return ids(cards.filter(c=>use(c.n)<0));
  case 'discard':return ids(low(use).slice(0,need));
  case 'topdeck':{if(q.from==='discard'){const c=low(n=>-use(n))[0];return ids(use(c.n)>3?[c]:[]);}
   // 使い切れないアクションは次に回す。
   const a=!v.turn.actions?cards.filter(c=>is(c.n,'action')):[];return ids([(a.length?a:low(n=>is(n,'victory')?0:use(n)+2))[0]]);}
  case 'topdeck-victory':return ids([cards[0]]);
  case 'trash-copper':return ids(cards.slice(0,1));
  case 'remodel':{const gold=late&&cards.find(c=>c.n==='taba');return ids([gold||low(n=>keep(n,v,late))[0]]);}
  case 'twice':{const c=low(n=>-({koba:9,hosho:9.5,kobe:9,hoso:8,gezo:9,matsuri:8.5,tsuwa:8}[n]??(n==='isshu'||n==='gomi'?0:CARDS[n].cost)));return ids(c.slice(0,1));}
  case 'upgrade':return ids(low(n=>n==='satsu'?0:n==='zeni'?1:2).filter(c=>c.n!=='taba').slice(0,1));
  case 'lose-treasure':return ids(low(n=>CARDS[n].coin).slice(0,1));
  case 'order':case 'dig':return ids(low(n=>-use(n)).slice(0,1));
  case 'push':{const c=low(n=>keep(n,v,late)).filter(c=>c.n==='shaku'||!late&&(c.n==='akiya'||c.n==='zeni'&&level!=='easy'));return ids(c.slice(0,1));}
  case 'save':{if(level==='easy')return ids([]);
   // このターンに届く買い物が変わらないぶんだけ、ためる。
   const all=v.turn.coins+v.hand.reduce((s,c)=>s+CARDS[c.n].coin,0),goal=[8,6,5,3].find(x=>x<=all)??0;let spare=all-goal;return ids(low(n=>CARDS[n].coin).filter(c=>CARDS[c.n].coin<=spare&&(spare-=CARDS[c.n].coin,true)));}
  default:return ids(low(use).slice(0,need));
 }
 if(q.kind==='pile'){const [n,w]=best(q.piles,n=>worth(n,v,level)+(n==='satsu'&&q.to==='hand'?1:0));return {pick:q.optional&&w<=0?null:n};}
 switch(q.why){
  case 'play-it':return {pick:'yes'};
  case 'set-aside':return {pick:v.turn.actions&&FREE.has(q.card)?'keep':v.turn.actions&&!v.hand.some(c=>is(c.n,'action'))?'keep':'skip'};
  case 'inspect':return {pick:q.card==='shaku'||!late&&q.card==='akiya'?'trash':is(q.card,'victory')||q.card==='zeni'&&(v.mine.taba??0)>0?'discard':'keep'};
  case 'respin':return {pick:q.n<2?'yes':'no'};
  case 'declare':return {pick:who?.declare??(level==='easy'?String(1+Math.floor(rnd()*3)):'2')};
  // 次の1回の見込みは「(ためた分×5＋14)÷8」。5以上なら、やめた方が得。
  case 'gamble':return {pick:q.pot>=(who?.stop??(level==='easy'?3:5))?'stop':'go'};
  case 'riddle':return {pick:best(q.options.map(o=>o[0]),n=>order(n,{...v,turn:{...v.turn,actions:v.turn.actions}}))[0]};
  // 使えるアクションが残っていれば、たくさん引く。なければコインを多くする。
  case 'split':{const more=q.a>q.b?'ab':'ba',coins=more==='ab'?'ba':'ab';return {pick:v.turn.actions||v.hand.reduce((s,c)=>s+CARDS[c.n].coin,0)<5?more:coins};}
  default:return {pick:q.options[0][0]};
 }
}
