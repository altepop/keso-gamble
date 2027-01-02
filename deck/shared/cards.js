// カードの正本。名前・値段・説明文はここだけに書く。動きは effects.js。
// set: base＝土台の6種と借KP、first＝第1弾（定番の26種）、keso＝第2弾「限界集落の13人」。内部の名前（id）は絵と保存に使うので、札の名前を変えても変えない。
// 人物の札は、KESO PLAY の中だけの創作。本人の発言や実生活の記録ではない。
const T='treasure',V='victory',A='action',X='attack',R='reaction',C='curse';
const list=[
 // ---- 土台 ----
 ['zeni','base','小銭',0,[T],'コイン +1',{coin:1}],
 ['satsu','base','お札',3,[T],'コイン +2',{coin:2}],
 ['taba','base','札束',6,[T],'コイン +3',{coin:3}],
 ['akiya','base','空き家',2,[V],'終わった時に 1点',{vp:1}],
 ['shoten','base','商店街',5,[V],'終わった時に 3点',{vp:3}],
 ['town','base','ケソタウン',8,[V],'終わった時に 6点。この山がなくなると、ゲームが終わる',{vp:6}],
 ['shaku','base','借KP',0,[C],'終わった時に −1点',{vp:-1}],
 // ---- 第1弾 ----
 ['monooki','first','物置',2,[A],'アクション +1\n手札を好きな枚数捨てる。捨てた枚数だけ引く'],
 ['gomi','first','言い訳は聞きたくない',2,[A],'手札を4枚まで廃棄する'],
 ['rusu','first','正式に逃げ',2,[A,R],'カードを2枚引く\n――\nほかの人がアタックを使った時、これが手札にあれば影響を受けない（自動で見せる）'],
 ['kairan','first','回覧板',3,[A],'カードを1枚引く。アクション +1\n捨て札から1枚を、山札の上に置いてもよい'],
 ['hanbai','first','移動販売車',3,[A],'カードを1枚引く。アクション +1\nこのターン、最初に「お札」を出した時、コイン +1'],
 ['fukubiki','first','まさかね',3,[A],'コイン +2\n山札の一番上を捨て札にする。アクションなら、使ってもよい'],
 ['komin','first','ありますか⁉️',3,[A],'カードを1枚引く。アクション +2'],
 ['daiku','first','日曜大工',3,[A],'4コイン以下のカードを1枚獲得する'],
 ['kaihi','first','町内会費',4,[A,X],'「お札」を1枚獲得し、山札の上に置く\nほかの人は全員、手札の勝利点カードを1枚、山札の上に置く'],
 ['hatake','first','家庭菜園',4,[V],'終わった時、自分のカード10枚ごとに 1点'],
 ['shukin','first','残業',4,[A,X],'コイン +2\nほかの人は全員、手札が3枚になるまで捨てる'],
 ['ryogae','first','両替所',4,[A],'手札の「小銭」を1枚廃棄してもよい。廃棄したら、コイン +3'],
 ['tsuri','first','釣り堀',4,[A],'カードを1枚引く。アクション +1。コイン +1\n売り切れた山1つにつき、手札を1枚捨てる'],
 ['reform','first','リフォーム',4,[A],'手札を1枚廃棄する。それより2コイン高いカードまでから、1枚獲得する'],
 ['koba','first','食べ放題',4,[A],'カードを3枚引く'],
 ['isshu','first','もう一周',4,[A],'手札のアクションを1枚選び、2回使ってもよい'],
 ['akisu','first','嫌がらせ',5,[A,X],'「札束」を1枚獲得する\nほかの人は全員、山札の上から2枚を見せ、「小銭」以外の財宝を1枚廃棄する。残りは捨てる'],
 ['hoso','first','@everyone',5,[A],'カードを4枚引く。購入 +1\nほかの人は全員、カードを1枚引く'],
 ['matsuri','first','フルパなら',5,[A],'アクション +2。購入 +1。コイン +2'],
 ['tsuwa','first','午前二時の通話',5,[A],'カードを2枚引く。アクション +1'],
 ['manga','first','漫画喫茶',5,[A],'手札が7枚になるまで引く。引いたアクションは、手札に入れず脇に置いてもよい。脇に置いたカードは最後に捨てる'],
 ['asaichi','first','定時退勤‼️',5,[A],'カードを1枚引く。アクション +1。購入 +1。コイン +1'],
 ['shokyu','first','昇給',5,[A],'手札の財宝を1枚廃棄してもよい。それより3コイン高い財宝までから、1枚を手札に獲得する'],
 ['yomawari','first','台本',5,[A],'カードを1枚引く。アクション +1\n山札の上から2枚を見る。好きな枚数を廃棄し、好きな枚数を捨て、残りは好きな順で戻す'],
 ['hosho','first','連帯保証人',5,[A,X],'カードを2枚引く\nほかの人は全員、「借KP」を1枚獲得する'],
 ['toryo','first','棟梁',6,[A],'5コイン以下のカードを1枚、手札に獲得する\n手札を1枚、山札の上に置く'],
 // ---- 第2弾「限界集落の13人」 ----
 ['hori','keso','堀のまちがい掘り',3,[A],'アクション +1\n山札の上から2枚を見る。1枚を手札に入れ、もう1枚を捨てる。捨てたのが勝利点か借KPなら、コイン +1'],
 ['mecha','keso','メカエルの点検',3,[A,R],'カードを1枚引く。アクション +1\n山札の一番上を見る。廃棄、捨てる、戻すのどれかを選ぶ\n――\n自分が回した後、これが手札にあれば、見せて1回だけ回し直してもよい'],
 ['komichi','keso','小路の旅みやげ',3,[A],'ルーレットを回す\n値段が「出目＋2」以下のカードを1枚獲得してもよい'],
 ['riso','keso','リソの寿司屋',4,[A,X],'1〜3の数を宣言して、ルーレットを回す。出目が宣言以上なら「宣言＋1枚」引く。届かなければ1枚引く\n手札を1枚、左どなりの人の捨て札に押しつけてもよい'],
 ['yano','keso','矢野の決算',4,[A],'アクション +1。へそくり +1\n手札の財宝を好きな枚数捨ててもよい。捨てた財宝のコインの合計だけ、へそくりを増やす'],
 ['sasaki','keso','佐々木の動物園',4,[A],'アクション +1\n自分の捨て札を見て、2枚まで廃棄する'],
 ['vdk','keso','VDKのなぞ',4,[A],'場に売っている5コイン以下のアクションから、2種類がでたらめに選ばれる。どちらか1つを選び、ここで使ったことにする（カードは山に残る）'],
 ['hajimari','keso','kesoのはじまりの地',4,[V],'終わった時、自分が持っているアクションの種類2つごとに 1点'],
 ['gezo','keso','げぞの寄り合い',5,[A],'カードを2枚引く。アクション +2\nほかの人は全員、1枚引いてから1枚捨てる'],
 ['kobe','keso','神戸のルーレット',5,[A],'ルーレットを2回回す\n片方の出目だけカードを引き、もう片方の出目だけコインを増やす。どちらをどちらに使うかは、見てから選ぶ'],
 ['hide','keso','h1d3g1g4sの効率化',5,[A],'カードを1枚引く。アクション +1\n手札を2枚まで廃棄する。2枚廃棄したら、カードを1枚引く'],
 ['yuya','keso','ゆーやのカジノ',5,[A],'アクション +1。購入 +1\nルーレットを回し、出目をためる。やめるか、もう1回か選ぶ。0か1が出たら、ためた分は消えて終わり。やめたら、ためた分だけコインが増える'],
 ['chiba','keso','ちばさんの定位置',5,[A],'カードを1枚引く。アクション +1。へそくり +1'],
];
export const CARDS=Object.freeze(Object.fromEntries(list.map(([id,set,name,cost,types,text,more])=>[id,Object.freeze({id,set,name,cost,types:Object.freeze(types),text,coin:0,vp:0,...more})])));
export const BASICS=Object.freeze(['zeni','satsu','taba','akiya','shoten','town','shaku']);
export const KINGDOM=Object.freeze(list.filter(c=>c[1]!=='base').map(c=>c[0]));
export const is=(id,type)=>CARDS[id].types.includes(type);
export const TYPE_NAMES=Object.freeze({treasure:'財宝',victory:'勝利点',action:'アクション',attack:'アタック',reaction:'リアクション',curse:'マイナス'});
/** ルーレットの目。並びは盤の見た目の順で、どのマスも同じ確率（平均2）。5は「大当たり」。 */
export const WHEEL=Object.freeze([0,2,1,3,2,1,2,5]);
/** すぐ遊べる10種の組み合わせ。 */
export const SETS=Object.freeze([
 {id:'start',name:'はじめての集落',note:'第1弾だけ。まずはこれ',cards:['monooki','rusu','komin','hanbai','daiku','shukin','reform','koba','asaichi','shokyu']},
 {id:'people',name:'13人、集まる',note:'第2弾だけ',cards:['hori','mecha','komichi','riso','yano','sasaki','gezo','kobe','hide','yuya']},
 {id:'mix',name:'合同町内会',note:'第1弾と第2弾を半分ずつ',cards:['rusu','komin','koba','isshu','hosho','mecha','komichi','gezo','yuya','hajimari']},
 {id:'chain',name:'つないで、つないで',note:'アクションを何枚も使う。組むのが好きな人に',cards:['gomi','komin','mecha','koba','isshu','matsuri','tsuwa','asaichi','gezo','hide']},
 {id:'wheel',name:'回せ、回せ',note:'ルーレットが多め',cards:['isshu','komin','asaichi','kairan','mecha','komichi','riso','kobe','yuya','chiba']},
 {id:'fight',name:'ご近所トラブル',note:'アタックが多め',cards:['rusu','gomi','komin','kaihi','shukin','akisu','hosho','riso','sasaki','vdk']},
 {id:'big',name:'大掃除と大勝負',note:'デッキを削って長く回す',cards:['gomi','ryogae','isshu','tsuwa','matsuri','yomawari','hide','vdk','yano','hajimari']},
]);
export const byCost=(a,b)=>CARDS[a].cost-CARDS[b].cost||KINGDOM.indexOf(a)-KINGDOM.indexOf(b);
/** 弾。ランダムでは、どれから出すかを選べる。 */
export const PACKS=Object.freeze({first:'第1弾',keso:'第2弾'});
export const validPacks=p=>Array.isArray(p)&&p.length>0&&p.length<=2&&new Set(p).size===p.length&&p.every(x=>Object.hasOwn(PACKS,x));
/** 引く札と、アクションを増やす札。ランダムでも1種類ずつは必ず入れ、アクションをつなげられる10種にする。 */
const LINK=[['komin','matsuri','gezo'],['koba','hoso','tsuwa','manga','hosho','gezo','kobe']];
/** ランダムに10種。アタックは4種まで。 */
export function randomKingdom(packs=['first','keso'],random=Math.random){
 const from=KINGDOM.filter(id=>packs.includes(CARDS[id].set));
 for(;;){for(let i=from.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[from[i],from[j]]=[from[j],from[i]];}
  const k=from.slice(0,10);if(LINK.every(l=>l.some(n=>k.includes(n)))&&k.filter(n=>is(n,'attack')).length<=4)return k.sort(byCost);}
}
export const validKingdom=k=>Array.isArray(k)&&k.length===10&&new Set(k).size===10&&k.every(id=>KINGDOM.includes(id));
