// キャラごと・モードごとのトロフィー。増減とランクの計算だけを持ち、保存先を知らない。数値はすべて仮。
import {CHAR_IDS,MODES} from './config.js';
export const TIERS=[[0,'木','#b98a5a'],[50,'ブロンズ','#c9793a'],[120,'シルバー','#c3ccd4'],[220,'ゴールド','#ffc933'],[350,'プラチナ','#7fd6c2'],[500,'ダイヤ','#6fdcff'],[750,'鬼神','#ff5a4a'],[1000,'限界突破','#c98bff']].map(([at,name,color])=>({at,name,color}));
/** 最高記録がこの数に届くと称号が開く。下がっても失わない。 */
export const TITLE_AT=[50,220,500,1000];
export const TITLES={
 vdk:['プラチナの住人','2番手','ダイヤに戻った男','実力でダイヤ'],
 ishihara:['高い社食','リセマラ中','エスカレーション','アセンダント石原'],
 chiba:['文句が多い','俺は悪くない','引退、日帰り','コメ天'],
 matsumoto:['うおw','兄さん…あかーん！','次のVTR行ってみましょか','良かったこの距離で'],
 fujimura:['偏食','偏りまくり','サーモン一筋','くにがまえの主'],
 kobe:['おかわり','漢字でgo','オペは俺が持つ','パワー系の頂点'],
 mechael:['急な課金','怖くないよ','数十万','比較的まとも'],
 nagoya:['一番風呂','一人で温泉','マッサージ帰り','煽り散らかし王'],
 sasaki:['ゲームは下手くそ','まるでお寿司を食べていた','西府の戦車長','青森からの脱獄'],
};
/** 勝ちは、CPU戦でも相手の強さに関係なく8（オーナー指定）。 */
export const WIN={easy:8,normal:8,hard:8,human:8};
const LOSS=[[0,0],[50,1],[100,2],[200,3],[300,4],[400,5],[500,6],[600,7],[750,8],[900,10]];
export const tierOf=n=>TIERS.findLastIndex(t=>n>=t.at);
export const blank=()=>({n:0,best:0,streak:0,win:0,lose:0});
/** キャラごとに、最高記録がこの数へ初めて届いた時に1回だけもらえるKP。 */
export const REWARDS={50:3000,120:5000,220:10000,350:20000,500:30000,750:50000,1000:100000};
export const rewardsFor=(from,to)=>Object.entries(REWARDS).filter(([at])=>from<at&&to>=at).map(([at,kp])=>({at:+at,kp}));
const whole=v=>Number.isSafeInteger(v)&&v>=0?v:0;
/** 保存された値を読む。形は {キャラ:{モード:記録}}。モードを分ける前の記録は、当時からの主役だったケソストライカーに入れる。知らないキャラの記録も消さずに残す。 */
export function readBook(raw){
 const o=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{},book={...o};
 for(const id of CHAR_IDS){
  const r=o[id]&&typeof o[id]==='object'?o[id]:{},old=Object.hasOwn(r,'n');book[id]=old?{}:{...r};
  for(const m of Object.keys(MODES)){const q=(old?m==='ball'&&r:r[m])||{},b=Object.fromEntries(Object.keys(blank()).map(k=>[k,whole(q[k])]));b.best=Math.max(b.best,b.n);book[id][m]=b;}
 }return book;
}
const sum=(r,k)=>Object.keys(MODES).reduce((n,m)=>n+r[m][k],0),bestOf=r=>Math.max(...Object.keys(MODES).map(m=>r[m].best));
export const total=(book,mode)=>CHAR_IDS.reduce((n,id)=>n+(mode?book[id][mode].n:sum(book[id],'n')),0);
/** 全キャラ・全モードを合わせた、これまでの記録。kp は、各キャラの最高記録で受け取ったごほうびの合計。 */
export function career(book){
 const all=CHAR_IDS.flatMap(id=>Object.keys(MODES).map(m=>book[id][m])),add=k=>all.reduce((n,r)=>n+r[k],0);
 return {now:add('n'),win:add('win'),lose:add('lose'),streak:Math.max(...all.map(r=>r.streak)),kp:CHAR_IDS.reduce((n,id)=>n+rewardsFor(0,bestOf(book[id])).reduce((a,w)=>a+w.kp,0),0),titles:CHAR_IDS.reduce((n,id)=>n+titlesOf(id,bestOf(book[id])).length,0)};
}
/** 称号は、どちらのモードの最高記録でも開く。 */
export const bestIn=bestOf;
export const titlesOf=(id,best)=>TITLES[id].filter((_,i)=>best>=TITLE_AT[i]);
/** 1試合ぶんを反映した新しい記録と、画面に出す変化。outcome: win / lose / draw */
export function applyMatch(book,id,mode,outcome,versus){
 const a=book[id][mode],b={...a};let base=0,bonus=0;
 if(outcome==='win'){base=WIN[versus]??WIN.easy;b.win++;b.streak++;bonus=Math.min(3,Math.max(0,b.streak-2));}
 else if(outcome==='lose'){base=-LOSS.findLast(([at])=>a.n>=at)[1];b.lose++;b.streak=0;}
 b.n=Math.max(0,a.n+base+bonus);b.best=Math.max(a.best,b.n);const next={...book[id],[mode]:b},had=titlesOf(id,bestOf(book[id])).length;
 return {book:{...book,[id]:next},change:{id,mode,from:a.n,to:b.n,bonus,streak:b.streak,before:tierOf(a.n),after:tierOf(b.n),titles:titlesOf(id,bestOf(next)).slice(had)}};
}
