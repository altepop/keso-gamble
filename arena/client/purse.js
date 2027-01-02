// KESO PLAYから開いた時だけ動く、KPの表示と本人の接続。残高や金額はWorkerの返事をそのまま映す。
import {readRoster} from '../shared/roster.js';
const KEY='keso-arena-session-v1',ROOT=(window.ARENA_KP||'https://valorant-results.tealeaforest.workers.dev')+'/api/kp/arena/';
export function createPurse(onChange){
 const p={on:false,session:null,balance:0,firsts:[],debutLeft:0,roster:null,note:''};
 const keep=v=>{try{v?sessionStorage.setItem(KEY,v):sessionStorage.removeItem(KEY);}catch{}};
 async function post(name,body){
  const r=await fetch(ROOT+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(12000)}),d=await r.json();
  if(!r.ok)throw Object.assign(Error(d.error||'KPを確認できませんでした。'),{status:r.status});return d;
 }
 p.take=d=>{if(d.roster)Object.assign(p,{roster:readRoster(d.roster),firsts:d.firsts,balance:d.balance,debutLeft:d.debutLeft??0});onChange();};
 const fail=e=>{if(e.status===401||e.status===503){p.on=false;p.session=null;keep(null);}p.note=e.status?e.message:'KPのサーバーにつながりません。電波を確かめて、開き直してください。';onChange();};
 /** 入場券はURLの#に入って届く。読んだらすぐ消し、履歴や共有リンクに残さない。 */
 p.enter=async()=>{
  const ticket=/^#t=([a-f0-9]{48})$/.exec(location.hash)?.[1];if(ticket)history.replaceState(null,'',location.pathname+location.search);
  let old=null;try{old=sessionStorage.getItem(KEY);}catch{}if(!ticket&&!old)return;
  try{const d=ticket?await post('session',{ticket}):await post('state',{session:old});p.session=d.session??old;p.on=true;p.note='';keep(p.session);p.take(d);}catch(e){fail(e);}
 };
 p.aim=async char=>{try{p.take(await post('aim',{session:p.session,char}));}catch(e){fail(e);}};
 p.spin=async()=>{try{const d=await post('spin',{session:p.session});p.take(d);return d.won;}catch(e){fail(e);return 0;}};
 /** 直前に使った3人を記録する。遊ぶのには影響しないので、失敗しても何も出さない。 */
 p.team=trio=>{post('team',{session:p.session,trio}).catch(()=>{});};
 /** ケソ玉の交換・スキンの購入と着替え。できたかどうかと、できない理由を返す。KPの表示は閉じない。 */
 p.ask=async(name,body)=>{try{p.take(await post(name,{session:p.session,...body}));return '';}catch(e){if(e.status===401)fail(e);return e.status?e.message:'サーバーにつながりません。もう一度お試しください。';}};
 return p;
}
