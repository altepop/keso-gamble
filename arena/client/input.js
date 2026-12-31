// 横画面の両手操作。左半分のどこを触ってもそこに移動スティックが出る。右半分は攻撃、黄色が必殺。
// 引いて離すと狙った方向、短く押すと自動照準、中央へ戻して離すと取り消し。
const IDLE={fire:0,sup:0,gad:0,x:0,y:0},DEAD=.22;
export class Input{
 constructor(el,{haptic,local,lefty,superReady}){
  Object.assign(this,{el,local,lefty,superReady,keys:new Set(),mouse:{x:0,y:0,down:false},move:{x:0,y:0},aim:null,once:{...IDLE},use:false,sticks:new Map(),device:matchMedia('(pointer:coarse)').matches?'touch':'mouse'});
  const $=id=>el.querySelector(id),on=(t,k,f)=>t.addEventListener(k,f);this.pads={move:$('#move'),fire:$('#attack'),sup:$('#super')};
  on(window,'keydown',e=>{if(el.hidden||e.target.matches?.('input,select'))return;this.keys.add(e.code);if(/^(Arrow|Space)/.test(e.code))e.preventDefault();if((e.code==='KeyF'||e.code==='ShiftLeft')&&!e.repeat)this.once={...this.once,gad:1};if(e.code==='KeyQ'&&!e.repeat)this.once={...this.once,sup:2};if(e.code==='Space'&&!e.repeat)this.once={...this.once,fire:2};this.setDevice('mouse');});
  on(window,'keyup',e=>this.keys.delete(e.code));on(window,'blur',()=>this.reset());on(el,'contextmenu',e=>e.preventDefault());
  on(el,'pointerdown',e=>{
   if(e.target.closest('button'))return;
   if(e.pointerType==='mouse'){this.setDevice('mouse');Object.assign(this.mouse,{x:e.clientX,y:e.clientY});if(e.button===0)this.mouse.down=true;if(e.button===2)this.once={...this.once,sup:3};return;}
   this.setDevice('touch');e.preventDefault();el.setPointerCapture(e.pointerId);
   const p=this.local(e),left=p.x<el.clientWidth/2!==this.lefty();let key=left?'move':'fire';
   if(!left&&this.superReady()){const c=this.home('sup');if(Math.hypot(p.x-c.x,p.y-c.y)<c.r*1.35)key='sup';}
   if([...this.sticks.values()].some(s=>s.key===key))return;
   // 触った場所を中心にする。画面の端では少し内側へ寄せる。
   const c=this.home(key),m=c.r*.55,o={x:Math.min(el.clientWidth-m,Math.max(m,p.x)),y:Math.min(el.clientHeight-m,Math.max(m,p.y))};
   const s={key,o,r:c.r,v:{x:0,y:0},far:0,at:performance.now()};this.sticks.set(e.pointerId,s);this.pads[key].classList.add('held');this.pads[key].style.translate=`${o.x-c.x}px ${o.y-c.y}px`;this.drag(s,p);});
  on(el,'pointermove',e=>{if(e.pointerType==='mouse'){Object.assign(this.mouse,{x:e.clientX,y:e.clientY});return;}const s=this.sticks.get(e.pointerId);if(s)this.drag(s,this.local(e));});
  const stop=ok=>e=>{if(e.pointerType==='mouse'){if(e.button===0)this.mouse.down=false;return;}const s=this.sticks.get(e.pointerId);if(!s)return;this.sticks.delete(e.pointerId);this.release(s.key);
   if(s.key==='move'){this.move={x:0,y:0};return;}this.aim=null;if(!ok)return;
   if(Math.hypot(s.v.x,s.v.y)>DEAD)this.once={...this.once,[s.key]:1,x:s.v.x,y:s.v.y};else if(s.far<=DEAD&&performance.now()-s.at<350)this.once={...this.once,[s.key]:2};else return;haptic(12);};
  on(window,'pointerup',stop(true));on(window,'pointercancel',stop(false));
  on($('#gadget'),'pointerdown',e=>{e.preventDefault();this.once={...this.once,gad:1};haptic(12);});
  const bell=$('#bell');on(bell,'pointerdown',e=>{bell.setPointerCapture(e.pointerId);this.use=true;});for(const k of ['pointerup','pointercancel','lostpointercapture'])on(bell,k,()=>{this.use=false;});
 }
 home(key){const p=this.pads[key];return {x:p.offsetLeft+p.offsetWidth/2,y:p.offsetTop+p.offsetHeight/2,r:p.offsetWidth/2};}
 drag(s,p){
  let x=(p.x-s.o.x)/s.r,y=(s.o.y-p.y)/s.r;const m=Math.hypot(x,y);
  // 移動は指が輪の外へ出たら輪が付いてくるので、折り返しがすぐ効く。
  if(m>1){if(s.key==='move'){s.o.x+=x*(1-1/m)*s.r;s.o.y-=y*(1-1/m)*s.r;const c=this.home('move');this.pads.move.style.translate=`${s.o.x-c.x}px ${s.o.y-c.y}px`;}x/=m;y/=m;}
  s.v={x,y};const n=Math.min(1,m);s.far=Math.max(s.far,n);this.pads[s.key].querySelector('i').style.translate=`${x*70}% ${-y*70}%`;
  if(s.key==='move')this.move=n>DEAD?{x:x/n,y:y/n}:{x:0,y:0};else this.aim=n>DEAD?{x,y,key:s.key}:null;
 }
 release(key){const p=this.pads[key];p.classList.remove('held');p.style.translate='';p.querySelector('i').style.translate='';}
 setDevice(d){if(this.device===d&&this.el.classList.contains('mouse')===(d==='mouse'))return;this.device=d;this.el.classList.toggle('mouse',d==='mouse');}
 reset(){this.keys.clear();this.mouse.down=false;this.use=false;this.move={x:0,y:0};this.aim=null;this.once={...IDLE};for(const s of this.sticks.values())this.release(s.key);this.sticks.clear();}
 /** 今の移動の向き。画面から見た向きで、長さは1まで。 */
 walk(){const has=(...c)=>c.some(x=>this.keys.has(x))?1:0,x=this.move.x+has('KeyD','ArrowRight')-has('KeyA','ArrowLeft'),y=this.move.y+has('KeyW','ArrowUp')-has('KeyS','ArrowDown'),m=Math.max(1,Math.hypot(x,y));return {x:x/m,y:y/m};}
 /** pointer: マウス位置の戦場座標、flip: 藍組は画面が180度回る。ranges: 引き切ったときの長さ */
 read({pointer,self,flip,ranges}){
  const k=this.keys,s=flip?-1:1,{x:mx,y:my}=this.walk();
  const o=this.once,out={mx:mx*s,my:my*s,ax:0,ay:0,fire:0,sup:0,gad:o.gad,use:this.use||k.has('KeyE')?1:0};
  if(this.device==='mouse'&&pointer&&self){out.ax=pointer.x-self.x;out.ay=pointer.y-self.y;out.fire=this.mouse.down?1:0;if(o.sup===3)out.sup=1;}
  for(const key of ['fire','sup'])if(o[key]===1||o[key]===2){out[key]=o[key];if(o[key]===1){out.ax=o.x*s*ranges[key];out.ay=o.y*s*ranges[key];}}
  this.once={...IDLE};return out;
 }
}
