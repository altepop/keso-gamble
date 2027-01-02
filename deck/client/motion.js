// 札の動き。描き直しの前後の位置を比べて、引く・出す・買う・捨てるを見せるだけ。試合の進み方には関わらない。
const still=()=>matchMedia('(prefers-reduced-motion:reduce)').matches,fly=document.getElementById('fly'),EASE='cubic-bezier(.2,.8,.3,1)';
const rect=e=>{const r=e?.getBoundingClientRect();return r?.width?r:null;};
/** 名前の欄などの横長の枠を、その真ん中にある小さな札とみなす。枠の幅に合わせて札がふくらむのを防ぐ。 */
const small=r=>r&&{left:r.left+r.width/2-13,top:r.top+r.height/2-18,width:26,height:36};
/** 描き直す前の、札と山の位置。 */
export function before(app){
 if(still()||!app.querySelector('.supply'))return null;const m={cards:new Map(),look:!!app.querySelector('.look')};
 for(const e of app.querySelectorAll('[data-c]'))m.cards.set(Number(e.dataset.c),{r:rect(e),n:e.querySelector('.art').style.cssText,html:e.innerHTML,cls:[...e.classList].filter(c=>!['can','dim','on','focus'].includes(c)).join(' '),mine:!!e.dataset.hand});
 return m;
}
const from=(a,b)=>`translate(${a.left+a.width/2-b.left-b.width/2}px,${a.top+a.height/2-b.top-b.height/2}px) scale(${a.width/b.width})`;
function ghost(cls,html,a,b,{delay=0,gone=false,ms=340}={}){
 if(!a||!b)return;const e=document.createElement('div');e.className=cls;e.innerHTML=html;Object.assign(e.style,{left:a.left+'px',top:a.top+'px',width:a.width+'px',height:a.height+'px'});fly.append(e);
 const go=gone?[{transform:'none',opacity:1},{transform:'translateY(-26px) rotate(7deg) scale(.7)',opacity:0,filter:'brightness(2.2) saturate(0)'}]:[{transform:'none'},{transform:from(b,a)+' rotate(5deg)',opacity:1,offset:.92},{transform:from(b,a),opacity:0}];
 const end=()=>e.remove();e.animate(go,{duration:ms,delay,easing:EASE,fill:'both'}).finished.then(end,end);
}
/** 札 e の上に裏面をかぶせ、半分回ったところで外す。 */
function cover(e,ms,delay,at){const c=document.createElement('span');c.className='back flip';e.append(c);const end=()=>c.remove();c.animate([{opacity:1},{opacity:1,offset:at},{opacity:0,offset:at+.01},{opacity:0}],{duration:ms,delay,fill:'both'}).finished.then(end,end);}
/** 山札の一番上をめくって、場の真ん中で全員に見せる。 */
function flip(html,a,mid,b,i,n){
 const box=document.createElement('div');box.innerHTML=html;const e=box.firstElementChild,w=Math.min(104,mid.width/3),h=w*1.4,r={left:mid.left+mid.width/2-w/2+(i-(n-1)/2)*(w+10),top:mid.top+mid.height/2-h/2,width:w,height:h},ms=1250,delay=i*140,end=()=>e.remove();
 Object.assign(e.style,{left:r.left+'px',top:r.top+'px',width:w+'px',height:h+'px'});e.classList.add('turned');fly.append(e);cover(e,ms,delay,.21);
 const P='perspective(700px) ';e.animate([{transform:from(a,r),easing:EASE},{transform:P+'rotateY(0deg) scale(1.08)',offset:.14},{transform:P+'rotateY(90deg) scale(1.16)',offset:.21},{transform:P+'rotateY(0deg) scale(1.1)',offset:.3},{transform:'none',offset:.36},{transform:'none',opacity:1,offset:.84,easing:'ease-in'},{transform:from(b,r),opacity:.2}],{duration:ms,delay,fill:'both'}).finished.then(end,end);
}
/** ほかの人が買った札を、場の真ん中に大きく見せてから、その人へ飛ばす。 */
function showOff(html,a,mid,b,i,n){
 const box=document.createElement('div');box.innerHTML=html;const e=box.firstElementChild,w=Math.min(104,mid.width/3),h=w*1.4,r={left:mid.left+mid.width/2-w/2+(i-(n-1)/2)*(w+10),top:mid.top+mid.height/2-h/2,width:w,height:h},end=()=>e.remove();
 Object.assign(e.style,{left:r.left+'px',top:r.top+'px',width:w+'px',height:h+'px'});e.classList.add('bought');fly.append(e);
 e.animate([{transform:from(a,r),easing:EASE},{transform:'scale(1.12)',offset:.2},{transform:'none',offset:.28},{transform:'none',opacity:1,offset:.8,easing:'ease-in'},{transform:from(b,r),opacity:.2}],{duration:1350,delay:i*120,fill:'both'}).finished.then(end,end);
}
/** 描き直した後に呼ぶ。fresh: 今回ふえた記録。 */
export function after(app,was,{fresh,known,me,ghost:draw}){
 if(!was||!fresh.length)return;const deck=rect(app.querySelector('.heap.deck')),bin=rect(app.querySelector('.heap.discard .tag,.heap.discard .back')),seat=s=>s===me?bin:small(rect(app.querySelector(`[data-seat="${s}"]`))),now=new Set();let late=0,put=0;
 // 場に出す札は、1枚ずつ少し持ち上げてから置く。場の枠で切れないよう、手前の層で写しを飛ばし、着くまで本物を隠す。
 const field=rect(app.querySelector('.played')),lay=(e,r,a)=>{
  if(field&&r.left+r.width/2>field.right)return;const g=document.createElement('div'),ms=380,delay=put++*85,end=()=>g.remove();g.className=e.className+' bare';g.innerHTML=e.innerHTML;
  Object.assign(g.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});fly.append(g);e.animate([{opacity:0},{opacity:0}],{duration:ms,delay,fill:'backwards'});
  g.animate([{transform:from(a,r)},{transform:'translateY(-12px) scale(1.24) rotate(-4deg)',offset:.62,easing:'ease-in'},{transform:'scale(.95)',offset:.86},{transform:'none'}],{duration:ms,delay,easing:EASE,fill:'both'}).finished.then(end,end);
 };
 const acting=fresh.find(e=>e.s!==undefined)?.s,trashed=fresh.filter(e=>e.k==='trash').length>0,pushed=fresh.find(e=>e.k==='push'&&e.s===me);
 for(const e of app.querySelectorAll('[data-c]')){
  const id=Number(e.dataset.c),old=was.cards.get(id),r=rect(e);now.add(id);if(!r)continue;
  const base=getComputedStyle(e).transform,to=base==='none'?'':base;
  if(old?.r){if(old.mine&&!e.dataset.hand)lay(e,r,old.r);else if(!old.mine&&e.dataset.hand)e.animate([{transform:from(old.r,r),zIndex:9},{transform:to||'none'}],{duration:280,easing:EASE});}
  else if(e.dataset.hand&&!known.has(id)&&deck){const d=late++*65;cover(e,380,d,.4);
   e.animate([{transform:from(deck,r)},{transform:`${from(deck,r)} translateY(-14px) rotateY(80deg)`,offset:.35},{transform:to||'none'}],{duration:380,delay:d,easing:EASE,fill:'backwards'});}
  else if(!e.dataset.hand&&acting!==me){const a=seat(acting);if(a)lay(e,r,a);}
 }
 let i=0;for(const [id,c] of was.cards)if(!now.has(id)&&c.r)ghost(c.cls,c.html,c.r,c.mine&&pushed?seat(pushed.to):c.mine?bin:seat(acting),{delay:i++*28,gone:trashed&&c.mine});
 const theirs=fresh.filter(e=>e.k==='buy'&&e.s!==me&&e.c?.[0]);if(field)theirs.forEach((e,k)=>{const a=rect(app.querySelector(`[data-pile="${e.c[0]}"]`)),b=seat(e.s);if(a&&b)showOff(draw(e.c[0]),a,field,b,k,theirs.length);});
 for(const e of fresh)if((e.k==='buy'&&e.s===me||e.k==='gain')&&e.c?.[0]){const a=rect(app.querySelector(`[data-pile="${e.c[0]}"]`)),box=document.createElement('div');box.innerHTML=draw(e.c[0]);const t=box.firstElementChild;ghost(t.className,t.innerHTML,a,e.s===me&&e.to==='deck'?deck:seat(e.s),{ms:460});}
 const mid=field;if(mid)for(const e of fresh)if(e.k==='reveal'){const a=e.s===me?deck:seat(e.s),b=seat(e.s);if(a&&b)e.c.forEach((n,k)=>flip(draw(n),a,mid,b,k,e.c.length));}
 // 自分だけが見る札も、開いた時に裏からめくる。捨て札を広げた時のような多い枚数では、めくらない。
 const look=was.look?[]:[...app.querySelectorAll('.look .ten .tag')];if(look.length<3)look.forEach((e,k)=>{cover(e,420,k*120,.5);e.animate([{transform:'perspective(700px) rotateY(0deg)'},{transform:'perspective(700px) rotateY(90deg) scale(1.08)',offset:.5},{transform:'none'}],{duration:420,delay:k*120,fill:'backwards'});});
 if(fresh.some(e=>e.k==='shuffle'&&e.s===me))app.querySelector('.heap.deck .back')?.animate([{rotate:'0deg'},{rotate:'-9deg',translate:'-5px 0'},{rotate:'9deg',translate:'5px 0'},{rotate:'-5deg'},{rotate:'0deg'}],{duration:360});
}
/** 手札は上へ、売り場の札は下へ引っぱって放すと、その札を使う・買う。find は、今できることがある札だけ関数を返す。 */
export function watchDrag(app,find){
 let d=null,skip=false;
 app.addEventListener('pointerdown',e=>{skip=false;const b=e.target.closest('.hand .tag.can,.supply .tag.can');if(!b||e.button||!e.isPrimary)return;if(find(b))d={b,x:e.clientX,y:e.clientY,id:e.pointerId,on:false,up:!!b.dataset.hand};});
 const far=e=>(d.up?d.y-e.clientY:e.clientY-d.y);
 addEventListener('pointermove',e=>{if(!d||e.pointerId!==d.id)return;const x=e.clientX-d.x,y=e.clientY-d.y;if(!d.on&&Math.hypot(x,y)<12)return;if(!d.b.isConnected){d=null;return;}
  d.on=true;d.b.classList.add('drag');d.b.style.translate=`${x}px ${y}px`;d.b.classList.toggle('ready',far(e)>56);});
 const end=e=>{if(!d||e.pointerId!==d.id)return;const {b,on}=d,go=on&&b.isConnected&&e.type==='pointerup'&&far(e)>56?find(b):null;d=null;if(!on)return;skip=true;if(go){go();setTimeout(()=>{if(b.isConnected)reset(b);},900);}else reset(b);};
 const reset=b=>{b.classList.remove('drag','ready');b.style.translate='';};
 addEventListener('pointerup',end);addEventListener('pointercancel',end);
 // 引っぱった後の「押した」は数えない。
 app.addEventListener('click',e=>{if(skip){skip=false;e.stopPropagation();e.preventDefault();}},true);
}
