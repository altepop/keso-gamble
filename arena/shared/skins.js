// 見た目だけのスキンと、スキンに使う「ケソ玉」。強さは変わらない。計算だけを行い、保存先を知らない。
import {CHAR_IDS,MODES} from './config.js';
import {readBook,bestIn} from './trophies.js';
/** 10KPでケソ玉1つ。ケソ玉からKPへは戻せない（オーナー指定）。 */
export const RATE=10,PRICE=300,GEM_MIN=10,GEM_MAX=100000;
/** 色違い。look は服の色、swap は部品の色の置き換え。組の色（マフラー）は変えない。 */
export const ALT={
 vdk:{name:'ピンク',look:'#e0559a',swap:{'#5cc3d6':'#f7b3d2','#7fe6f5':'#ff9ad0','#1f8fa8':'#a82a6c','#4a4458':'#5a3550'}},
 ishihara:{name:'夜',look:'#3d4f8f',swap:{'#2d8a57':'#7486cf','#ffd23f':'#f2f2ea'}},
 chiba:{name:'夕焼け',look:'#d4622b',swap:{'#2f8f57':'#8f3a1f','#fffdf4':'#ffe9c4'}},
 matsumoto:{name:'青緑',look:'#1f9a8c',swap:{'#ffd23f':'#ff9a5c','#5a3a24':'#2b2a33'}},
 fujimura:{name:'抹茶',look:'#86ad58',swap:{'#e53a24':'#44702f','#ff8a5c':'#f6cf46','#8f2113':'#2f4f20'}},
 kobe:{name:'深夜',look:'#2f3350',swap:{'#3a4a35':'#8c6c2c','#d5dbe0':'#55597a','#aab3ba':'#3a3e5c'}},
 mechael:{name:'赤茶',look:'#a8502f',swap:{'#8d97a3':'#5c4638','#8fd19a':'#f0d58a','#1f1a18':'#4a2418'}},
 nagoya:{name:'湯けむり',look:'#4aa3b5',swap:{'#6b3fa0':'#e9f2f2','#c98a4b':'#8f6a45'}},
 sasaki:{name:'白',look:'#eee8d8',swap:{'#ffd23f':'#2f6bb0','#fffdf4':'#2f6bb0'}}
};
/** トロフィーの記録で開く限定スキン。ケソ玉では買えない。 */
export const LIMIT=1000,RARE={silver:{name:'シルバー',text:`どちらかのモードでトロフィー${LIMIT}`},gold:{name:'ゴールド',text:`両方のモードでトロフィー${LIMIT}`}};
export const SKINS=['alt','silver','gold'];
export const skinName=(id,skin)=>skin==='alt'?ALT[id].name:RARE[skin]?.name??'いつもの';
const whole=v=>Number.isSafeInteger(v)&&v>0?v:0,known=id=>CHAR_IDS.includes(id);
export const gemsOf=r=>whole(r.gem);
export function owns(r,id,skin){
 if(!known(id))return false;if(skin==='alt')return Array.isArray(r.skins)&&r.skins.includes(id);
 const rec=readBook(r.book)[id];return skin==='silver'?bestIn(rec)>=LIMIT:skin==='gold'?Object.keys(MODES).every(m=>rec[m].best>=LIMIT):false;
}
/** 着ているスキン {キャラ:スキン}。持っていない物は着ていないことにする。 */
export function wearing(r){const w=r.wear&&typeof r.wear==='object'?r.wear:{};return Object.fromEntries(CHAR_IDS.filter(id=>Object.hasOwn(w,id)&&SKINS.includes(w[id])&&owns(r,id,w[id])).map(id=>[id,w[id]]));}
export const addGems=(r,n)=>({...r,gem:gemsOf(r)+n});
/** 仲間のキャラの色違いを買って、そのまま着る。買えなければ同じものを返す。 */
export function buySkin(r,id){if(!known(id)||!r.open.includes(id)||owns(r,id,'alt')||gemsOf(r)<PRICE)return r;return {...r,gem:gemsOf(r)-PRICE,skins:[...(Array.isArray(r.skins)?r.skins:[]),id],wear:{...wearing(r),[id]:'alt'}};}
/** skin が null なら、いつもの見た目に戻す。 */
export function wearSkin(r,id,skin){if(!known(id)||skin!==null&&!owns(r,id,skin))return r;const wear=wearing(r);delete wear[id];if(skin)wear[id]=skin;return {...r,wear};}
