// 画面の向きの入力を読み、試合1コマ分の入力に直す。
export class Input{
 constructor(el,{haptic}){
  this.keys=new Set();this.mouse={x:0,y:0,down:false};this.move={x:0,y:0};this.aim=null;this.once={fire:0,sup:0,x:0,y:0};this.use=false;this.device=matchMedia('(pointer:coarse)').matches?'touch':'mouse';
  this.el=el;const $=id=>el.querySelector(id),on=(t,k,f)=>t.addEventListener(k,f);
  const active=()=>!el.hidden;
  on(window,'keydown',e=>{if(!active()||e.target.matches?.('input,select'))return;this.keys.add(e.code);if(/^(Arrow|Space)/.test(e.code))e.preventDefault();this.setDevice('mouse');});
  on(window,'keyup',e=>this.keys.delete(e.code));on(window,'blur',()=>this.reset());
  on(el,'contextmenu',e=>e.preventDefault());
  on(el,'pointermove',e=>{if(e.pointerType==='mouse')Object.assign(this.mouse,{x:e.clientX,y:e.clientY});});
  on(el,'pointerdown',e=>{if(e.pointerType!=='mouse'){this.setDevice('touch');return;}if(e.target.closest('button,.pad'))return;this.setDevice('mouse');Object.assign(this.mouse,{x:e.clientX,y:e.clientY});
   if(e.button===0)this.mouse.down=true;if(e.button===2)this.once={...this.once,sup:3};});
  on(window,'pointerup',e=>{if(e.pointerType==='mouse'&&e.button===0)this.mouse.down=false;});
  this.pad($('#move'),{drag:v=>{this.move=v;},end:()=>{this.move={x:0,y:0};}});
  for(const [id,key] of [['#attack','fire'],['#super','sup']]){let far=0,at=0;
   this.pad($(id),{start:()=>{far=0;at=performance.now();},drag:v=>{const m=Math.hypot(v.x,v.y);far=Math.max(far,m);this.aim=m>.25?{...v,key}:null;},
    end:(v,ok)=>{this.aim=null;if(!ok)return;const m=Math.hypot(v.x,v.y);
     if(m>.25)this.once={...this.once,[key]:1,x:v.x,y:v.y};else if(far<=.25&&performance.now()-at<400)this.once={...this.once,[key]:2};else return;haptic(12);}});}
  const bell=$('#bell');on(bell,'pointerdown',e=>{bell.setPointerCapture(e.pointerId);this.use=true;});for(const k of ['pointerup','pointercancel','lostpointercapture'])on(bell,k,()=>{this.use=false;});
 }
 setDevice(d){if(this.device===d&&this.el.classList.contains('mouse')===(d==='mouse'))return;this.device=d;this.el.classList.toggle('mouse',d==='mouse');}
 pad(el,{start=()=>{},drag,end}){
  const knob=el.querySelector('i');let id=null,o=null,v={x:0,y:0};
  const read=e=>{const r=el.getBoundingClientRect().width/2;let x=(e.clientX-o.x)/r,y=-(e.clientY-o.y)/r;const m=Math.hypot(x,y);if(m>1){x/=m;y/=m;}v={x,y};knob.style.transform=`translate(${x*70}%,${-y*70}%)`;drag(v);};
  el.addEventListener('pointerdown',e=>{if(id!==null)return;id=e.pointerId;el.setPointerCapture(id);const r=el.getBoundingClientRect();o={x:r.left+r.width/2,y:r.top+r.height/2};start();read(e);e.preventDefault();});
  el.addEventListener('pointermove',e=>{if(e.pointerId===id)read(e);});
  const stop=ok=>e=>{if(e.pointerId!==id)return;id=null;knob.style.transform='';end(v,ok);};
  el.addEventListener('pointerup',stop(true));el.addEventListener('pointercancel',stop(false));
 }
 reset(){this.keys.clear();this.mouse.down=false;this.use=false;this.move={x:0,y:0};this.aim=null;this.once={fire:0,sup:0,x:0,y:0};}
 /** pointer: マウス位置の戦場座標、self: 自機、flip: 藍組は画面が180度回る。range: 照準の長さ */
 read({pointer,self,flip,ranges}){
  const k=this.keys,s=flip?-1:1,has=(...c)=>c.some(x=>k.has(x))?1:0;
  let mx=this.move.x+has('KeyD','ArrowRight')-has('KeyA','ArrowLeft'),my=this.move.y+has('KeyW','ArrowUp')-has('KeyS','ArrowDown');
  const m=Math.hypot(mx,my);if(m>1){mx/=m;my/=m;}if(m<.15)mx=my=0;
  const out={mx:mx*s,my:my*s,ax:0,ay:0,fire:0,sup:0,use:this.use||k.has('KeyE')?1:0},o=this.once;
  if(this.device==='mouse'&&pointer&&self){out.ax=pointer.x-self.x;out.ay=pointer.y-self.y;out.fire=this.mouse.down?1:0;if(o.sup===3)out.sup=1;}
  for(const key of ['fire','sup'])if(o[key]===1||o[key]===2){out[key]=o[key];if(o[key]===1){out.ax=o.x*s*ranges[key];out.ay=o.y*s*ranges[key];}}
  this.once={fire:0,sup:0,x:0,y:0};return out;
 }
}
