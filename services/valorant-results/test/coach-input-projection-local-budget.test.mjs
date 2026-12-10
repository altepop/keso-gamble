import test from 'node:test';import assert from 'node:assert/strict';import {planOrderedPages} from '../scripts/coach-input-projection-local-budget.mjs';
function exhaustive(a,cap,max,i=0){if(i===a.length)return 0;let best=Infinity,b=2;for(let j=i;j<a.length&&j-i<max;j++){b+=a[j]+(j>i?1:0);if(b>cap)break;best=Math.min(best,1+exhaustive(a,cap,max,j+1));}return best;}
test('ordered variable pages retain all rows, exact JSON framing and minimum page count',()=>{
 for(let n=1;n<=8;n++)for(let mask=0;mask<2**n;mask++){
  const a=Array.from({length:n},(_,i)=>mask&(1<<i)?3:6);const p=planOrderedPages(a,15,3);
  assert.equal(p.sizes.reduce((x,y)=>x+y,0),n);assert.equal(p.sizes.length,exhaustive(a,15,3));assert.ok(p.maxPageBytes<=15);
 }
 assert.throws(()=>planOrderedPages([14],15,3),/Single row/);
});
