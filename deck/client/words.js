// 画面に出す言葉。問いかけ（ASK）と記録（line）をここにまとめる。
import {CARDS} from '../shared/cards.js';
const many=c=>{const n={};for(const x of c)n[x]=(n[x]??0)+1;return Object.entries(n).map(([k,v])=>`「${CARDS[k].name}」${v>1?'×'+v:''}`).join('');};
const range=q=>q.min===q.max?`${q.max}枚`:q.min?`${q.min}〜${q.max}枚`:`${q.max}枚まで`;
/** 問いごとの [聞くこと, 決めるボタン, 選ばない時のボタン]。 */
export const ASK={
 trash:q=>[`廃棄するカードを選ぶ（${range(q)}）`,'廃棄する','廃棄しない'],
 discard:q=>[`捨てるカードを選ぶ（${range(q)}）`,'捨てる'],
 'discard-draw':()=>['捨てるカードを選ぶ。同じ枚数だけ引く','捨てて引く','捨てない'],
 topdeck:q=>[q.from==='discard'?'捨て札から、山札の上に置く1枚を選ぶ':'山札の上に置く1枚を選ぶ','上に置く','置かない'],
 'topdeck-victory':()=>['山札の上に置く勝利点カードを選ぶ','上に置く'],
 'trash-copper':()=>['「小銭」を廃棄して、コイン +3？','廃棄する','しない'],
 remodel:()=>['廃棄する1枚を選ぶ。2コイン高いカードまで獲得できる','廃棄する'],
 twice:()=>['2回使うアクションを選ぶ','2回使う','使わない'],
 upgrade:()=>['廃棄する財宝を選ぶ。3コイン高い財宝まで獲得できる','廃棄する','しない'],
 'lose-treasure':()=>['嫌がらせを受けた。廃棄する財宝を選ぶ','廃棄する'],
 'peek-trash':()=>['山札の上のカード。廃棄するものを選ぶ','廃棄する','廃棄しない'],
 'peek-discard':()=>['捨てるものを選ぶ。残りは山札に戻す','捨てる','捨てない'],
 order:()=>['先に引きたい方（上に置く方）を選ぶ','これを上に'],
 dig:()=>['手札に入れる1枚を選ぶ。もう1枚は捨てる','手札に入れる'],
 push:(q,who)=>[`${who(q.to)}の捨て札に押しつける1枚を選ぶ`,'押しつける','やめておく'],
 save:()=>['へそくりに変える財宝を選んで捨てる','へそくりにする','変えない'],
 gain:q=>[`${q.max}コイン以下のカードを1枚獲得する${q.to==='hand'?'（手札に入る）':''}`,'獲得する','獲得しない'],
};
export const CHOOSE={
 'play-it':q=>`めくれたのは「${CARDS[q.card].name}」。使う？`,'set-aside':q=>`「${CARDS[q.card].name}」を引いた`,inspect:q=>`山札の一番上は「${CARDS[q.card].name}」`,
 respin:q=>`出目は${q.n}${q.bust&&q.n<2?'（はずれ）':''}。「メカエルの点検」で回し直す？`,declare:()=>'いくつ以上が出ると宣言する？（当たれば宣言＋1枚引ける）',riddle:()=>'どちらのアクションを使う？',
 split:q=>`出目は${q.a}と${q.b}。どう使う？`,gamble:q=>`いま ${q.pot}コイン分。0か1が出たら全部なくなる`};
/** 記録の1行。引いたカードの名前は、自分の分だけ届く。 */
export function line(e,who){
 const w=who(e.s),c=e.c?many(e.c):'';
 switch(e.k){
  case 'turn':return `― ${w}の番（${e.n}周目）`;case 'play':return e.again?`${w}：${c}をもう1回`:`${w}：${c}を使った`;case 'pay':return `${w}：${c}を出した`;
  case 'buy':return `${w}：${c}を買った`;case 'gain':return `${w}：${c}を獲得${e.to==='deck'?'（山札の上へ）':e.to==='hand'?'（手札へ）':''}`;
  case 'draw':return e.c?`${w}：${c}を引いた`:`${w}：${e.n}枚引いた`;case 'discard':return `${w}：${c}を捨てた`;case 'trash':return `${w}：${c}を廃棄`;
  case 'topdeck':return `${w}：${e.c?c:'1枚'}を山札の上へ`;case 'reveal':return `${w}：${c}を見せた`;case 'shuffle':return `${w}：山札を切り直した`;
  case 'block':return `${w}：「正式に逃げ」で防いだ`;case 'spin':return `${w}：ルーレット → ${e.n}${e.n===5?' 大当たり！':e.bust&&e.n<2?' はずれ':''}`;case 'show':return `${w}：${c}を見せて回し直し`;
  case 'declare':return `${w}：「${e.n}以上」と宣言`;case 'push':return `${w}：${c}を${who(e.to)}に押しつけた`;case 'save':return `${w}：へそくり +${e.n}`;case 'spend':return `${w}：へそくりを${e.n}使った`;
  case 'riddle':return e.c.length?`なぞの候補は${c}`:'なぞは何も起きなかった';case 'mimic':return `${w}：${c}を選んだ`;case 'bust':return `${w}：${e.n}コイン分が消えた`;case 'cash':return `${w}：コイン +${e.n}で降りた`;case 'end':return '― 終わり';
 }return '';
}
