// 相手選びとCPUの強さに使う、画面には出さない目安。対人とCPUを別々に持つ。計算だけを行い、保存先を知らない。数値はすべて仮。
import {MODES} from './config.js';
export const START=1000,CPU_RANGE=[900,1900];
export const KINDS_OF={human:'対人',cpu:'CPU'};
const whole=(v,d)=>Number.isSafeInteger(v)&&v>=0?v:d;
export const blankRate=()=>({n:START,best:START,win:0,lose:0});
/** 保存された値を読む。知らないモードの記録も消さずに残す。 */
export function readRates(raw){
 const o=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{},rates={...o};
 for(const mode of Object.keys(MODES)){rates[mode]={};for(const kind of Object.keys(KINDS_OF)){const r=o[mode]?.[kind]??{},b=blankRate();rates[mode][kind]=Object.fromEntries(Object.keys(b).map(k=>[k,whole(r[k],b[k])]));rates[mode][kind].best=Math.max(rates[mode][kind].best,rates[mode][kind].n);}}
 return rates;
}
/** CPUレートに見合うCPUの強さ。0が「やさしい」、1が「強い」。 */
export const skillOf=n=>Math.min(1,Math.max(0,(n-CPU_RANGE[0])/(CPU_RANGE[1]-CPU_RANGE[0])));
/** 操作するキャラのトロフィーがこの数に届くと、相手のCPUが本気になる（1を超える強さ）。1000でいちばん強い。 */
export const SERIOUS=500;
export const foeSkill=(rate,cup=0)=>cup>=SERIOUS?1.5+Math.min(.5,(cup-SERIOUS)/1000):skillOf(rate);
/** 自分と同じ強さのCPUが出る。上限より上では強さが頭打ちなので、勝っても増えにくくなる。 */
export const cpuRate=n=>Math.min(CPU_RANGE[1],Math.max(CPU_RANGE[0],n));
/** 1試合ぶん。対人は勝ちと負けで同じ幅、CPU戦は勝ちを大きめにする。outcome: win / lose / draw */
export function applyRate(rates,mode,kind,outcome,foe){
 const a=rates[mode][kind],b={...a},E=1/(1+10**((foe-a.n)/400)),up=kind==='cpu'?30:32,down=kind==='cpu'?20:32;
 const d=outcome==='win'?Math.max(1,Math.round(up*(1-E))):outcome==='lose'?-Math.max(1,Math.round(down*E)):kind==='cpu'?0:Math.round(up*(.5-E));
 if(outcome==='win')b.win++;else if(outcome==='lose')b.lose++;b.n=Math.max(0,a.n+d);b.best=Math.max(a.best,b.n);
 return {rates:{...rates,[mode]:{...rates[mode],[kind]:b}},change:{mode,kind,from:a.n,to:b.n,best:b.best>a.best}};
}
