// どの端末でも最後の1桁まで同じ答えになる三角関数。標準の Math.sin などは、ブラウザの種類で最後の桁が違うことがある。
// 端末で進めたCPU戦を、サーバーが同じ操作でもう一度進めて確かめるために使う。四則と平方根だけは規格で答えが決まっている。
const PI=Math.PI,TWO=2*PI,HALF=PI/2;
/** |x|≦π/4 の級数。 */
const ks=x=>{const z=x*x;return x*(1+z*(-1/6+z*(1/120+z*(-1/5040+z*(1/362880+z*(-1/39916800+z/6227020800))))));};
const kc=x=>{const z=x*x;return 1+z*(-.5+z*(1/24+z*(-1/720+z*(1/40320+z*(-1/3628800+z*(1/479001600-z/87178291200))))));};
function turn(x,shift){x-=Math.floor(x/TWO)*TWO;const n=Math.round(x/HALF),r=x-n*HALF;switch((n+shift)&3){case 0:return ks(r);case 1:return kc(r);case 2:return -ks(r);default:return -kc(r);}}
export const sin=x=>turn(x,0),cos=x=>turn(x,1);
export const hypot=(x,y)=>Math.sqrt(x*x+y*y);
/** 0≦x≦1 の逆正接。角を3回半分にして小さくしてから級数にする。 */
function at(x){for(let i=0;i<3;i++)x=x/(1+Math.sqrt(1+x*x));const z=x*x;return 8*x*(1+z*(-1/3+z*(1/5+z*(-1/7+z*(1/9+z*(-1/11+z*(1/13-z/15)))))));}
export function atan2(y,x){
 const a=Math.abs(x),b=Math.abs(y);if(a===0&&b===0)return 0;
 let r=a>=b?at(b/a):HALF-at(a/b);if(x<0)r=PI-r;return y<0?-r:r;
}
