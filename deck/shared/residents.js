// CPUとして出てくる住民13人。強さ（KPの額もこれで決まる）と、買い物や賭けのくせ。
// 人物像は keso-loop の人物台帳に合わせた創作で、本人のゲームの腕前を表すものではない。
import {is} from './cards.js';
/** 好みをまとめて付けるための、札の仲間分け。attack だけは札の種類から決まる。 */
const KIND=Object.freeze({
 wheel:['komichi','riso','kobe','yuya','mecha'],trash:['gomi','hide','sasaki','yomawari','mecha','reform','shokyu','ryogae'],
 draw:['koba','hoso','hosho','tsuwa','kobe','gezo','manga','rusu','shukin'],more:['komin','matsuri','gezo','asaichi'],
 money:['satsu','taba'],gain:['daiku','reform','toryo','komichi','fukubiki'],save:['yano','chiba'],town:['hajimari','hatake','shoten'],
});
const MOODS=['wheel','attack','trash','draw','gain','money'];
/**
 * card: その人の札（顔の代わりに絵を出す）。like: 仲間ごとの好み。pet: 札ごとの好み。noise: 買い物のぶれ。
 * plan: アクションを組みたい度合い（0〜1）。slip: うっかりする割合。same: 同じ札を重ねたい度合い。stop/declare: ルーレットの引き際と宣言。early: 点の札を早めに買う。mood: 番ごとに好みが変わる。
 * say: ひとこと。[長い番, いい買い物・大当たり, やられた時, 勝ち, 負け]。| で区切った言葉は、1試合に1回ずつ使う。この遊びのために書いた創作で、本人の発言ではない。
 */
export const RESIDENTS=Object.freeze({
 hide:{name:'h1d3g1g4s',level:'hard',style:'いらない札をどんどん廃棄して、薄いデッキを高速で回す',like:{},pet:{gomi:1.5,hide:1.5,yomawari:1.2,tsuwa:.6,mecha:.5,sasaki:.4},noise:0,plan:.4,say:['まだ速くできる|手が止まらないな','その番、むだがない|買うのは必要な分だけ','遅れた分は取り返す|誤差の範囲','計算どおり','次はもっと削る']},
 mecha:{name:'メカエル',level:'hard',style:'事故を起こさない堅い買い物。守りの札も忘れない',like:{},pet:{rusu:1,mecha:1},noise:.4,say:['異常なし。進めます|手順どおりです','記録しておきます|いい状態です','原因を調べます|まず落ち着きましょう','点検は大事です','再発防止、考えます']},
 yano:{name:'矢野',level:'hard',style:'まずお金。お札と札束を積み、へそくりで大きい物を買う',like:{money:1.2,save:1.5},noise:0,say:['収支は合ってる|帳簿が長くなるな','必要経費だ|いい投資だ','その分、つけておくぞ|それ、経費で落ちないぞ','黒字決算','決算、やり直しだ']},
 kobe:{name:'神戸',level:'normal',style:'ルーレットの札があれば必ず集めて、何度でも回す',like:{wheel:2.2},noise:1.2,say:['もう1回だけ回そう|盤が温まってきた','いい目が来てる|ほら、出た','盤は悪くないはず|今のは練習','回したかいがあった','盤のせいじゃないよ']},
 gezo:{name:'げぞ',level:'normal',style:'アクションをしっかり組む。増やす札と引く札をそろえて、1回の番に何枚もつなぐ',like:{},noise:.4,plan:1,say:['まだ続くよ|次、次、次','よし、つながった|これで町が回る','ちょっと、町内会で話そうか|管理人は忙しいな','町のみんなのおかげ','次の会議で相談だ']},
 riso:{name:'リソ',level:'normal',style:'アタック中心。借KPやいらない札を押しつけてくる',like:{attack:2},pet:{riso:1.5},noise:2.6,declare:'3',say:['はい、お待ち|もう一貫いこうか','注文は回して決めるぞ|いいネタが入った','おかわりは頼んでない|それは頼んでない','本日は店じまい','まかないにしてくれ']},
 yuya:{name:'ゆーや',level:'normal',style:'引き際を知らない大勝負。当たれば大きいが、よく消える',like:{wheel:1.2,money:.6},pet:{yuya:2.5},noise:1.4,stop:9,declare:'3',say:['まだ降りない|全部乗せで','ここで勝負だろ|今日は引きがいい','倍にして返す|まだ負けてない','これだからやめられない','もう一勝負']},
 hajimari:{name:'keso',level:'normal',style:'いろいろな札を1枚ずつ。点の札にも早めに手を出す',like:{town:2},noise:2,same:-1,early:1,say:['町らしくなってきた|あれもこれも使おう','ここも直そうか|看板、立てとくか','にぎやかでいいね|まあ、そういう日もある','いい町になった','また建てればいい']},
 sasaki:{name:'佐々木',level:'normal',style:'捨て札の掃除が好き。借KPを押しつけてもすぐ片づける',like:{trash:1.6},pet:{sasaki:1.5},noise:1.6,say:['また掃除か|まとめて片づけるぞ','片づいたぞ|これは使える','だれが世話すると思ってんだ|また仕事が増えた','全部片づけた','後始末が残ったな']},
 chiba:{name:'ちばさん',level:'normal',style:'気に入った札を決めたら、そればかり買う',like:{},pet:{chiba:1.5},noise:2.4,same:1.1,say:['うん|もうちょっと','これでいいかな|いつものやつ','おっと|そっか','あ、勝ってた','まあ、次で']},
 komichi:{name:'小路',level:'easy',style:'旅のみやげのように、持っていない札を見つけると買う',like:{gain:2},noise:3,same:-3,say:['おみやげ、あるよ|もう1か所、寄っていい？','変な物を見つけた|これ、いい品だよ','旅先でもこうだった|道、混んでるね','寄り道したら着いた','ちょっと出かけてくる']},
 vdk:{name:'VDK',level:'easy',style:'番ごとに気が変わる。次に何を買うか、だれにも読めない',like:{},noise:3,mood:true,say:['……今日は、それ|順番が逆かもね','前にも見た気がする|数が合ったね','なるほど、そう来た|それ、2回目だよ','知ってた','ここが入口だった']},
 hori:{name:'堀',level:'easy',style:'出し忘れと買いまちがいが多い。たまに大当たりを掘る',like:{},pet:{hori:3},noise:3,slip:.15,say:['掘ったら出てきた|あれ、まだ使えるの？','たぶん、合ってる|当たりかも','場所、まちがえたかも|いつものことだから','え、勝ったの？','掘り直してくる']},
});
const has=(k,n)=>k==='attack'?is(n,'attack'):KIND[k].includes(n);
/** その人が札 n をどれだけ余分に欲しがるか。 */
export function fancy(p,n,have,turns){
 let w=p.pet?.[n]??0;for(const k in p.like)if(has(k,n))w+=p.like[k];
 if(p.mood&&has(MOODS[(turns*5+turns%4)%MOODS.length],n))w+=4;
 if(p.same&&(is(n,'action')))w+=p.same*have;
 return w;
}
/** まだ席にいない住民を1人えらぶ。level を渡すと、その強さの中から。 */
export function pickResident(taken,level=null,random=Math.random){
 const free=Object.keys(RESIDENTS).filter(id=>!taken.includes(id)),same=free.filter(id=>RESIDENTS[id].level===level),from=same.length?same:free;return from[Math.floor(random()*from.length)];
}
export const resident=id=>Object.hasOwn(RESIDENTS,id??'')?RESIDENTS[id]:null;
