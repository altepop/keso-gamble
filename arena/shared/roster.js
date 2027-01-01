// キャラの解放。計算だけを行い、保存先を知らない。必要な点と増え方はすべて仮。
import {CHAR_IDS,CHARS} from './config.js';
/** 最初から使える3人（VDKと佐々木はオーナー指定）。撃つ・前に出る・回復するで役割がそろう。 */
export const STARTERS=['vdk','sasaki','matsumoto'];
export const ROAD=[...STARTERS,...CHAR_IDS.filter(id=>!STARTERS.includes(id))];
/** 何人目の仲間かだけで決まるワイルド点。強さが透けないよう、誰でも同じにする（オーナー指定）。最初の1人は無料。 */
// 今いる9人のための階段。これから足すキャラの解放方法は別に決める（オーナー指定）。
export const STEPS=[0,10,20,35,55,80];
/** 1試合でもらえるコイン。負けても進む。途中でやめた試合は0。 */
export const EARN={win:30,draw:20,lose:10,quit:0};
/** ルーレット1回のコインと、出るワイルド点・確率（%）。コインは試合でだけ増え、KPやお金では買えない。 */
export const SPIN=30,PRIZES=[[1,50],[2,28],[3,14],[5,6],[20,2]];
export const prizeOf=roll=>{let x=roll*100;for(const [n,p] of PRIZES){if(x<p)return n;x-=p;}return PRIZES[0][0];};
const lockable=(open,id)=>ROAD.includes(id)&&!open.includes(id);
/** 最初の1人は、1試合終えれば（pass）好きな人を選べる。自動では決めない。 */
export const isFirst=r=>!ROAD.some(id=>!STARTERS.includes(id)&&r.open.includes(id));
export const costOf=r=>STEPS[Math.min(STEPS.length-1,ROAD.filter(id=>r.open.includes(id)).length-STARTERS.length)];
const nextOf=open=>ROAD.find(id=>!open.includes(id))??null;
/** 保存された値を読む。まだ保存がなければ、これまでに試合で使った人を仲間のまま残す。知らないキャラも消さない。 */
export function readRoster(raw,book={}){
 const o=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:null,used=o?[]:CHAR_IDS.filter(id=>Object.values(book[id]??{}).some(r=>r&&(r.win||r.lose||r.best)));
 const open=[...new Set([...STARTERS,...used,...(Array.isArray(o?.open)?o.open.filter(id=>typeof id==='string'):[])])];
 const goal=lockable(open,o?.goal)?o.goal:nextOf(open);
 const whole=v=>Number.isSafeInteger(v)&&v>0?v:0,pt=goal?whole(o?.pt):0;return {...o,open,goal,pt,coin:whole(o?.coin),pass:o?.pass===true||pt>0};
}
/** ねらう人を変える。たまった点はそのまま使える。 */
export const aimAt=(r,id)=>lockable(r.open,id)?{...r,goal:id}:r;
export const canRecruit=r=>!!r.goal&&(isFirst(r)?r.pass:r.pt>=costOf(r));
/** 足りていれば、ねらっている人を仲間にする。余った点は残る。 */
export function recruit(r){
 if(!canRecruit(r))return r;const open=[...r.open,r.goal],goal=nextOf(open);return {...r,open,goal,pt:goal?r.pt-costOf(r):0};
}
/** ルーレットを1回まわす。rollは0以上1未満。KPつきで遊ぶ人の分はWorkerが乱数を決める。 */
export function spin(r,roll){
 if(!r.goal||r.coin<SPIN)return {roster:r,won:0};const won=prizeOf(roll);return {roster:{...r,coin:r.coin-SPIN,pt:r.pt+won},won};
}
/** 1試合ぶん。outcome: win / lose / draw / quit */
export function applyScout(r,outcome){
 const got=EARN[outcome]??0;if(!r.goal||!got)return {roster:r,change:null};const roster={...r,coin:r.coin+got,pass:true};
 return {roster,change:{choose:isFirst(roster),got,coin:roster.coin}};
}
export const cleanOpen=(trio,open)=>[...new Set([...trio.filter(id=>open.includes(id)),...STARTERS])].filter(id=>CHARS[id]).slice(0,3);
