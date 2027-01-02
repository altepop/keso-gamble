// 札の動き。描き直しの前後の位置を比べて、引く・出す・買う・捨てるを見せるだけ。試合の進み方には関わらない。
const still=()=>matchMedia('(prefers-reduced-motion:reduce)').matches,fly=document.getElementById('fly'),EASE='cubic-bezier(.2,.8,.3,1)';
const rect=e=>{const r=e?.getBoundingClientRect();return r?.width?r:null;};
/** 描き直す前の、札と山の位置。 */
export function before(app){
 const m={cards:new Map(),piles:new Map()};if(still()||!app.querySelector('.supply'))return null;
 for(const e of app.querySelectorAll('[data-c]'))m.cards.set(Number(e.dataset.c),{r:rect(e),n:e.querySelector('.art').style.cssText,html:e.innerHTML,cls:[...e.classList].filter(c=>!['can','dim','on','focus'].includes(c)).join(' '),mine:!!e.dataset.hand});
 return m;
}
const from=(a,b)=>`translate(${a.left+a.width/2-b.left-b.width/2}px,${a.top+a.height/2-b.top-b.height/2}px) scale(${a.width/b.width})`;
function ghost(cls,html,a,b,{delay=0,gone=false,ms=340}={}){
 if(!a||!b)return;const e=document.createElement('div');e.className=cls;e.innerHTML=html;Object.assign(e.style,{left:a.left+'px',top:a.top+'px',width:a.width+'px',height:a.height+'px'});fly.append(e);
 const go=gone?[{transform:'none',opacity:1},{transform:'translateY(-26px) rotate(7deg) scale(.7)',opacity:0,filter:'brightness(2.2) saturate(0)'}]:[{transform:'none'},{transform:from(b,a)+' rotate(5deg)',opacity:1,offset:.92},{transform:from(b,a),opacity:0}];
 const end=()=>e.remove();e.animate(go,{duration:ms,delay,easing:EASE,fill:'both'}).finished.then(end,end);
}
/** 描き直した後に呼ぶ。fresh: 今回ふえた記録。 */
export function after(app,was,{fresh,known,me,ghost:draw}){
 if(!was||!fresh.length)return;const deck=rect(app.querySelector('.heap.deck')),bin=rect(app.querySelector('.heap.discard .tag,.heap.discard .back')),seat=s=>s===me?bin:rect(app.querySelector(`[data-seat="${s}"]`)),now=new Set();let late=0;
 const acting=fresh.find(e=>e.s!==undefined)?.s,trashed=fresh.filter(e=>e.k==='trash').length>0,pushed=fresh.find(e=>e.k==='push'&&e.s===me);
 for(const e of app.querySelectorAll('[data-c]')){
  const id=Number(e.dataset.c),old=was.cards.get(id),r=rect(e);now.add(id);if(!r)continue;
  const base=getComputedStyle(e).transform,to=base==='none'?'':base;
  if(old?.r){if(old.mine!==!!e.dataset.hand)e.animate([{transform:from(old.r,r),zIndex:9},{transform:to||'none'}],{duration:280,easing:EASE});}
  else if(e.dataset.hand&&!known.has(id)&&deck){const d=late++*65,c=document.createElement('span');c.className='back flip';e.append(c);
   e.animate([{transform:from(deck,r)},{transform:`${from(deck,r)} translateY(-14px) rotateY(80deg)`,offset:.35},{transform:to||'none'}],{duration:380,delay:d,easing:EASE,fill:'backwards'});
   c.animate([{opacity:1},{opacity:1,offset:.4},{opacity:0,offset:.42},{opacity:0}],{duration:380,delay:d,fill:'both'}).finished.then(()=>c.remove(),()=>c.remove());}
  else if(!e.dataset.hand&&acting!==me){const a=seat(acting);if(a)e.animate([{transform:from(a,r),opacity:0},{transform:'none',opacity:1}],{duration:300,easing:EASE});}
 }
 let i=0;for(const [id,c] of was.cards)if(!now.has(id)&&c.r)ghost(c.cls,c.html,c.r,c.mine&&pushed?seat(pushed.to):c.mine?bin:seat(acting),{delay:i++*28,gone:trashed&&c.mine});
 for(const e of fresh)if((e.k==='buy'||e.k==='gain')&&e.c?.[0]){const a=rect(app.querySelector(`[data-pile="${e.c[0]}"]`)),box=document.createElement('div');box.innerHTML=draw(e.c[0]);const t=box.firstElementChild;ghost(t.className,t.innerHTML,a,e.s===me&&e.to==='deck'?deck:seat(e.s),{ms:460});}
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
