// キャラの解放。計算だけを行い、保存先を知らない。必要な点と増え方はすべて仮。
import {CHAR_IDS,CHARS} from './config.js';
/** 最初から使える3人（VDKと佐々木はオーナー指定）。撃つ・前に出る・回復するで役割がそろう。 */
export const STARTERS=['vdk','sasaki','matsumoto'];
export const ROAD=[...STARTERS,...CHAR_IDS.filter(id=>!STARTERS.includes(id))];
/** 何人目の仲間かだけで決まる点。強さが透けないよう、誰をねらっても同じにする（オーナー指定）。 */
export const STEPS=[1,6,9,12,15,18];
const lockable=(open,id)=>ROAD.includes(id)&&!open.includes(id);
/** 最初の1人は、1試合終えれば好きな人を選べる。自動では決めない。 */
export const isFirst=r=>!ROAD.some(id=>!STARTERS.includes(id)&&r.open.includes(id));
export const costOf=r=>STEPS[Math.min(STEPS.length-1,ROAD.filter(id=>r.open.includes(id)).length-STARTERS.length)];
/** 負けても進む。途中でやめた試合は0。 */
export const EARN={win:3,draw:2,lose:1,quit:0};
const nextOf=open=>ROAD.find(id=>!open.includes(id))??null;
/** 保存された値を読む。まだ保存がなければ、これまでに試合で使った人を仲間のまま残す。知らないキャラも消さない。 */
export function readRoster(raw,book={}){
 const o=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:null,used=o?[]:CHAR_IDS.filter(id=>book[id]&&(book[id].win||book[id].lose||book[id].best));
 const open=[...new Set([...STARTERS,...used,...(Array.isArray(o?.open)?o.open.filter(id=>typeof id==='string'):[])])];
 const goal=lockable(open,o?.goal)?o.goal:nextOf(open);
 return {...o,open,goal,pt:goal&&Number.isSafeInteger(o?.pt)&&o.pt>0?o.pt:0};
}
/** ねらう人を変える。たまった点はそのまま使える。 */
export const aimAt=(r,id)=>lockable(r.open,id)?{...r,goal:id}:r;
/** 点が足りていれば仲間にして、余りは次へ持ち越す。 */
export function recruit(r){
 if(!r.goal||r.pt<costOf(r))return r;const open=[...r.open,r.goal],goal=nextOf(open);return {...r,open,goal,pt:goal?r.pt-costOf(r):0};
}
/** 1試合ぶん。outcome: win / lose / draw / quit */
export function applyScout(r,outcome){
 if(!r.goal)return {roster:r,change:null};const got=EARN[outcome]??0,pt=r.pt+got,choose=isFirst(r)&&pt>=costOf(r),roster=choose?{...r,pt}:recruit({...r,pt});
 return {roster,change:{choose,id:r.goal,got,pt:Math.min(pt,costOf(r)),cost:costOf(r),opened:roster.open.length>r.open.length,next:roster.goal,rest:roster.pt}};
}
export const cleanOpen=(trio,open)=>[...new Set([...trio.filter(id=>open.includes(id)),...STARTERS])].filter(id=>CHARS[id]).slice(0,3);
