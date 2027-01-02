// 本人のKP。入場券と接続は KESO ARENA と同じものを使う（同じサーバーなので、片方で入ればもう片方でも使える）。
// 残高や金額は、KP側の返事をそのまま映す。
const KEY='keso-arena-session-v1',ASKED='keso-deck:asked';
export const purse={on:false,server:!!window.KESO_KP,test:!!window.KESO_KP_TEST,session:null,balance:0,first:0,debut:0,note:''};
const get=k=>{try{return sessionStorage.getItem(k);}catch{return null;}},set=(k,v)=>{try{v?sessionStorage.setItem(k,v):sessionStorage.removeItem(k);}catch{}};
async function post(name,body){
 const r=await fetch(`${window.KESO_KP}/api/kp/arena/${name}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(12000)}),d=await r.json();
 if(!r.ok)throw Object.assign(Error(d.error||'KPを確認できませんでした。'),{status:r.status});return d;
}
/** 入場券はURLの#に入って届く。読んだらすぐ消す。接続がなければ、1回だけ券をもらいに行く。 */
export async function enter(again=false){
 if(!purse.server)return;const ticket=/^#t=([a-f0-9]{48})$/.exec(location.hash)?.[1];if(location.hash.startsWith('#t='))history.replaceState(null,'',location.pathname+location.search);
 const fetchTicket=()=>{if(!again&&get(ASKED))return false;set(ASKED,'1');location.replace('/deck'+location.search);return true;};
 let session=get(KEY);if(!ticket&&!session||again){if(fetchTicket())return new Promise(()=>{});purse.note='KPにつながっていません。KPなしでも遊べます。';return;}
 try{if(ticket)session=(await post('session',{ticket})).session;Object.assign(purse,await post('deckstate',{session}),{session,on:true,note:''});set(KEY,session);set(ASKED,null);}
 catch(e){purse.on=false;purse.session=null;if(e.status===401){set(KEY,null);if(fetchTicket())return new Promise(()=>{});}purse.note=e.status===404||e.status===503?'KPは準備中です。KPなしでも遊べます。':'KPを確認できませんでした。KPなしでも遊べます。';}
}
