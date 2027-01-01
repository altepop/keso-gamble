// 試合画面のボタン。ブラウザの「クリック」は、指が少しずれた時や、もう片方の親指がスティックを触っている時に
// 取り消されることがあるので、指を離した事実だけで押したことにする。
const SLOP=28,near=(r,e)=>e.clientX>=r.left-SLOP&&e.clientX<=r.right+SLOP&&e.clientY>=r.top-SLOP&&e.clientY<=r.bottom+SLOP;
export function tapButtons(el,skip=()=>false){
 const down=new Map();let handled=-1e9;
 const clear=id=>{const d=down.get(id);if(d){down.delete(id);d.b.classList.remove('tap');}};
 el.addEventListener('pointerdown',e=>{
  const b=e.pointerType!=='mouse'&&e.target.closest?.('button');if(!b||b.disabled||skip(b))return;
  // 押した時の位置で判定する。途中で描き直されて、ボタンが新しいものに替わっても効く。
  down.set(e.pointerId,{b,r:b.getBoundingClientRect()});b.classList.add('tap');
 });
 addEventListener('pointerup',e=>{const d=down.get(e.pointerId);if(!d)return;clear(e.pointerId);if(!near(d.r,e)||d.b.disabled)return;handled=performance.now();d.b.click();});
 addEventListener('pointercancel',e=>clear(e.pointerId));
 // このあと来る本来のクリックは止める。止めないと、切り替わった画面の同じ場所にあるボタンまで押される。
 el.addEventListener('touchstart',e=>{const b=e.target.closest?.('button');if(b&&!skip(b))e.target.addEventListener('touchend',t=>{if(t.cancelable)t.preventDefault();},{once:true,passive:false});},{passive:true});
 document.addEventListener('click',e=>{if(e.isTrusted&&performance.now()-handled<350){e.preventDefault();e.stopPropagation();}},true);
}
