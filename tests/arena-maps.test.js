import test from 'node:test';
import assert from 'node:assert/strict';
import {MAPS,MODES} from '../arena/shared/config.js';
import {lineClear,circleHitsRect} from '../arena/shared/geometry.js';
/** マップの性格を数で見る。far: 6.5〜11マス離れた2点が見通せる割合。grass: 草の割合。shut: 相手の目の前まで来ても、壁のせいで撃てない割合。 */
function shape(id){
 const m=MAPS[id],W=[...m.posts??[],...m.wood],c=[];for(let y=2;y<m.h-2;y++)for(let x=0;x<m.w;x++){const p={x:x+.5,y:y+.5};if(!W.some(r=>circleHitsRect(p.x,p.y,.3,r)))c.push(p);}
 let see=0,n=0;for(let i=0;i<c.length;i++)for(let j=i%5;j<i;j+=5){const d=Math.hypot(c[i].x-c[j].x,c[i].y-c[j].y);if(d>6.5&&d<11){n++;if(lineClear(c[i],c[j],W,.12))see++;}}
 const grass=c.filter(p=>m.bush.some(r=>p.x>r.x&&p.x<r.x+r.w&&p.y>r.y&&p.y<r.y+r.h)).length/c.length;let k=0,open=0;
 for(const p of c){if(m.goals){if(p.y<8.3&&Math.abs(p.x-10.5)<6&&Math.hypot(p.x-10.5,p.y-1.2)<7){k++;if([9.6,10.5,11.4].some(x=>lineClear(p,{x,y:1.2},W,.35)))open++;}}
  else{const s=m.safes[0],e={x:Math.min(s.x+s.w,Math.max(s.x,p.x)),y:Math.min(s.y+s.h,Math.max(s.y,p.y))},d=Math.hypot(p.x-e.x,p.y-e.y);if(p.y>5&&d>1&&d<6.2){k++;if(lineClear(p,e,W,.1))open++;}}}
 return {far:see/n,grass,shut:1-open/k};
}
test('マップごとに得意な戦い方が違う：壁を壊す・投げる・遠くから・近くで',()=>{
 for(const [mode,wall,lob,far,near] of [['ball','field','danchi','kasen','yabu'],['vault','station','depot','harbor','take']]){
  assert.deepEqual([...MODES[mode].maps].sort(),[wall,lob,far,near].sort());const s=Object.fromEntries(MODES[mode].maps.map(id=>[id,shape(id)]));
  for(const id of [wall,lob,near])assert.ok(s[id].far<.33&&s[far].far>s[id].far+.12,id);
  assert.ok(s[near].grass>.3);for(const id of [wall,lob,far])assert.ok(s[id].grass<.16,id);
  for(const id of [lob,far,near])assert.ok(s[wall].shut>s[id].shut,id);assert.ok(s[lob].far<.2);
 }
});
test('どのコートもゴール前は開けっ放しにしない：両脇に箱、正面に壁。遠くからの正面のシュートは止まる',()=>{
 for(const id of MODES.ball.maps){const m=MAPS[id],W=[...m.posts,...m.wood];for(const [line,dir] of [[1.2,1],[31.8,-1]]){
  for(const x of [7.5,8.5,12.5,13.5])assert.ok(m.wood.some(w=>x>w.x&&x<w.x+w.w&&line+dir*2.3>w.y&&line+dir*2.3<w.y+w.h),id+' 脇 '+x);
  for(const x of [8.5,10.5,12.5])assert.ok(!lineClear({x,y:line+dir*9},{x:10.5,y:line},W,.35),id+' 正面 '+x);
 }}
});
