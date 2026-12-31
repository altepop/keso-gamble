// キャラごとのトロフィー。増減とランクの計算だけを持ち、保存先を知らない。数値はすべて仮。
import {CHAR_IDS} from './config.js';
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
export const WIN={easy:4,normal:6,hard:8,human:8};
const LOSS=[[0,0],[50,1],[100,2],[200,3],[300,4],[400,5],[500,6],[600,7],[750,8],[900,10]];
export const tierOf=n=>TIERS.findLastIndex(t=>n>=t.at);
export const blank=()=>({n:0,best:0,streak:0,win:0,lose:0});
const whole=v=>Number.isSafeInteger(v)&&v>=0?v:0;
/** 保存された値を読む。知らないキャラの記録も消さずに残す。 */
export function readBook(raw){
 const o=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{},book={...o};
 for(const id of CHAR_IDS){const r=o[id]??{};book[id]=Object.fromEntries(Object.keys(blank()).map(k=>[k,whole(r[k])]));book[id].best=Math.max(book[id].best,book[id].n);}return book;
}
export const total=book=>CHAR_IDS.reduce((n,id)=>n+book[id].n,0);
export const titlesOf=(id,best)=>TITLES[id].filter((_,i)=>best>=TITLE_AT[i]);
/** 1試合ぶんを反映した新しい記録と、画面に出す変化。outcome: win / lose / draw */
export function applyMatch(book,id,outcome,versus){
 const a=book[id],b={...a};let base=0,bonus=0;
 if(outcome==='win'){base=WIN[versus]??WIN.easy;b.win++;b.streak++;bonus=Math.min(3,Math.max(0,b.streak-2));}
 else if(outcome==='lose'){base=-LOSS.findLast(([at])=>a.n>=at)[1];b.lose++;b.streak=0;}
 b.n=Math.max(0,a.n+base+bonus);b.best=Math.max(a.best,b.n);const had=titlesOf(id,a.best).length;
 return {book:{...book,[id]:b},change:{id,from:a.n,to:b.n,bonus,streak:b.streak,before:tierOf(a.n),after:tierOf(b.n),titles:titlesOf(id,b.best).slice(had)}};
}
