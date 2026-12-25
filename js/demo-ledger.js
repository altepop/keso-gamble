import {RUN_MS} from './racing.js?v=web-ebe5783953ff8757';
// The demo has no server ledger: list what this device's own records say moved the KP, newest first.
const RACE={win:'単勝',place:'複勝',trifecta:'3連単'};
export function demoMoves(state,nameOf=id=>id){
 const rows=[],add=(label,detail,delta,time)=>{if(Number.isSafeInteger(delta)&&Number.isFinite(time))rows.push({label,detail,delta,time});};
 for(const s of state.spins??[])add('ルーレット',`出目${s.outcome}`,s.payout-s.amount,s.time);
 for(const [key,label] of [['chinchiro','チンチロ'],['bjHistory','ブラックジャック'],['minesHistory','マインズ'],['slots','スロット'],['vpHistory','ポーカー'],['baccarat','バカラ']])for(const r of state[key]??[])add(label,'',r.net,r.time);
 for(const b of state.raceBets??[]){
  add('競馬',`${RACE[b.type]??'馬券'}を買った`,-b.amount,b.time);
  if(b.payout>0)add('競馬',`${RACE[b.type]??'馬券'}が的中`,b.payout,b.raceId+RUN_MS);
 }
 for(const t of state.trades??[]){const gross=t.gross??t.price*t.quantity;add('株',`${nameOf(t.symbol)}を${t.side==='buy'?'買った':'売った'}`,t.side==='buy'?-gross-t.fee:gross-t.fee,t.time);}
 for(const d of state.directives??[])add('指名','指令を出した',-d.cost,d.time);
 return rows.sort((a,b)=>b.time-a.time).slice(0,30);
}
