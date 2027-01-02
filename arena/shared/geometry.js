export const clamp=(v,a,b)=>v<a?a:v>b?b:v;
import {hypot,sin,cos} from './math.js';
export const dist=(a,b)=>hypot(a.x-b.x,a.y-b.y);
export const inRect=(p,r)=>p.x>=r.x&&p.x<=r.x+r.w&&p.y>=r.y&&p.y<=r.y+r.h;
export function circleHitsRect(x,y,rad,r){
 const dx=x-clamp(x,r.x,r.x+r.w),dy=y-clamp(y,r.y,r.y+r.h);return dx*dx+dy*dy<rad*rad-1e-9;
}
// 円を矩形の外へ押し出す。角では最近点から離す。
export function resolveCircle(p,rad,rects,map){
 for(let pass=0;pass<2;pass++)for(const r of rects){
  const cx=clamp(p.x,r.x,r.x+r.w),cy=clamp(p.y,r.y,r.y+r.h),dx=p.x-cx,dy=p.y-cy,d2=dx*dx+dy*dy;
  if(d2>=rad*rad)continue;
  if(d2>1e-12){const d=Math.sqrt(d2);p.x=cx+dx/d*rad;p.y=cy+dy/d*rad;continue;}
  const sides=[p.x-r.x,r.x+r.w-p.x,p.y-r.y,r.y+r.h-p.y],i=sides.indexOf(Math.min(...sides));
  if(i===0)p.x=r.x-rad;else if(i===1)p.x=r.x+r.w+rad;else if(i===2)p.y=r.y-rad;else p.y=r.y+r.h+rad;
 }
 p.x=clamp(p.x,rad,map.w-rad);p.y=clamp(p.y,rad,map.h-rad);return p;
}
/** 草むらを1マスずつに分けたもの。刈られるのはこの単位。 */
const turfs=new Map();
export function turf(map){
 let t=turfs.get(map);if(!t){t=[];for(const b of map.bush)for(let y=0;y<b.h;y++)for(let x=0;x<b.w;x++)t.push({x:b.x+x,y:b.y+y,w:Math.min(1,b.w-x),h:Math.min(1,b.h-y)});turfs.set(map,t);}return t;
}
/** 刈られたマスの番号の並びを、送る時だけ短い16進の文字にする。 */
export function packCut(cut,n){let s='';for(let i=0;i<n;i+=4){let v=0;for(let k=0;k<4;k++)if(cut.includes(i+k))v|=1<<k;s+=v.toString(16);}return s;}
export const isCut=(s,i)=>!!(s&&parseInt(s[i>>2]??'0',16)>>(i&3)&1);
// 線分が当たる最初の割合 0..1。当たらなければ Infinity。
export function segCircle(ax,ay,bx,by,cx,cy,rad){
 const dx=bx-ax,dy=by-ay,fx=ax-cx,fy=ay-cy,c=fx*fx+fy*fy-rad*rad;if(c<=0)return 0;
 const a=dx*dx+dy*dy;if(a<1e-12)return Infinity;
 const b=fx*dx+fy*dy,q=b*b-a*c;if(q<0)return Infinity;
 const t=(-b-Math.sqrt(q))/a;return t>=0&&t<=1?t:Infinity;
}
// 1試合に何百万回も呼ぶので、配列を作らず、離れている物は先に外す。
export function segRect(ax,ay,bx,by,r,pad=0){
 const x0=r.x-pad,x1=r.x+r.w+pad,y0=r.y-pad,y1=r.y+r.h+pad;
 if(ax<x0&&bx<x0||ax>x1&&bx>x1||ay<y0&&by<y0||ay>y1&&by>y1)return Infinity;
 let lo=0,hi=1;const dx=bx-ax,dy=by-ay;
 if(Math.abs(dx)>=1e-12){let a=(x0-ax)/dx,b=(x1-ax)/dx;if(a>b){const t=a;a=b;b=t;}if(a>lo)lo=a;if(b<hi)hi=b;if(lo>hi)return Infinity;}
 if(Math.abs(dy)>=1e-12){let a=(y0-ay)/dy,b=(y1-ay)/dy;if(a>b){const t=a;a=b;b=t;}if(a>lo)lo=a;if(b<hi)hi=b;if(lo>hi)return Infinity;}
 return lo;
}
export function distToSegment(p,a,b){
 const dx=b.x-a.x,dy=b.y-a.y,t=clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1),0,1);
 return hypot(p.x-a.x-dx*t,p.y-a.y-dy*t);
}
export function lineClear(a,b,rects,pad=0){for(const r of rects)if(segRect(a.x,a.y,b.x,b.y,r,pad)!==Infinity)return false;return true;}
export function triangle(x,y,size){
 return [90,210,330].map(d=>({x:x+cos(d*Math.PI/180)*size,y:y+sin(d*Math.PI/180)*size}));
}
// 状態を1つの整数で持つ乱数。保存・再現できる。
export function random(s){
 s.rng=(s.rng+0x6D2B79F5)|0;let t=Math.imul(s.rng^s.rng>>>15,1|s.rng);
 t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;
}
// 0.5マス格子で、半径 rad の円が全地点を行き来できるかを調べる。
export function connected(map,rects,points,rad){
 const W=map.w*2,H=map.h*2,seen=new Uint8Array(W*H),free=(x,y)=>!rects.some(r=>circleHitsRect(x/2+.25,y/2+.25,rad,r)),at=p=>{
  let best=-1,d=9;for(let x=0;x<W;x++)for(let y=0;y<H;y++){const n=hypot(x/2+.25-p.x,y/2+.25-p.y);if(n<d&&n<.8&&free(x,y)){d=n;best=y*W+x;}}return best;};
 const goals=points.map(at);if(goals.includes(-1))return false;const q=[goals[0]];seen[goals[0]]=1;
 for(let i=0;i<q.length;i++){const x=q[i]%W,y=(q[i]-x)/W;for(const [a,b] of [[x+1,y],[x-1,y],[x,y+1],[x,y-1]])if(a>=0&&b>=0&&a<W&&b<H&&!seen[b*W+a]&&free(a,b)){seen[b*W+a]=1;q.push(b*W+a);}}
 return goals.every(g=>seen[g]);
}
