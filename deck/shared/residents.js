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
 * slip: うっかりする割合。same: 同じ札を重ねたい度合い。stop/declare: ルーレットの引き際と宣言。early: 点の札を早めに買う。mood: 番ごとに好みが変わる。
 */
export const RESIDENTS=Object.freeze({
 hide:{name:'h1d3g1g4s',level:'hard',style:'いらない札をどんどん廃棄して、薄いデッキを高速で回す',like:{},pet:{gomi:1.5,hide:1.5,yomawari:1.2,tsuwa:.6,mecha:.5,sasaki:.4},noise:0},
 mecha:{name:'メカエル',level:'hard',style:'事故を起こさない堅い買い物。守りの札も忘れない',like:{},pet:{rusu:1,mecha:1},noise:.4},
 yano:{name:'矢野',level:'hard',style:'まずお金。お札と札束を積み、へそくりで大きい物を買う',like:{money:1.2,save:1.5},noise:0},
 kobe:{name:'神戸',level:'normal',style:'ルーレットの札があれば必ず集めて、何度でも回す',like:{wheel:2.2},noise:1.2},
 gezo:{name:'げぞ',level:'normal',style:'アクションを増やす札をつないで、1回の番を長くする',like:{more:2,draw:.6},noise:1.2},
 riso:{name:'リソ',level:'normal',style:'アタック中心。借KPやいらない札を押しつけてくる',like:{attack:2},pet:{riso:1.5},noise:2.6,declare:'3'},
 yuya:{name:'ゆーや',level:'normal',style:'引き際を知らない大勝負。当たれば大きいが、よく消える',like:{wheel:1.2,money:.6},pet:{yuya:2.5},noise:1.4,stop:9,declare:'3'},
 hajimari:{name:'keso',level:'normal',style:'いろいろな札を1枚ずつ。点の札にも早めに手を出す',like:{town:2},noise:2,same:-1,early:1},
 sasaki:{name:'佐々木',level:'normal',style:'捨て札の掃除が好き。借KPを押しつけてもすぐ片づける',like:{trash:1.6},pet:{sasaki:1.5},noise:1.6},
 chiba:{name:'ちばさん',level:'normal',style:'気に入った札を決めたら、そればかり買う',like:{},pet:{chiba:1.5},noise:2.4,same:1.1},
 komichi:{name:'小路',level:'easy',style:'旅のみやげのように、持っていない札を見つけると買う',like:{gain:2},noise:3,same:-3},
 vdk:{name:'VDK',level:'easy',style:'番ごとに気が変わる。次に何を買うか、だれにも読めない',like:{},noise:3,mood:true},
 hori:{name:'堀',level:'easy',style:'出し忘れと買いまちがいが多い。たまに大当たりを掘る',like:{},pet:{hori:3},noise:3,slip:.15},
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
