// 技の試験だけに使う地図。壁と草の位置を固定し、遊ぶ地図を変えても試験の座標が崩れないようにする。金庫は場外に置く。
import {MAPS,MODES} from '../arena/shared/config.js';
import {createMatch} from '../arena/shared/sim.js';
const W=24,H=18,both=r=>[r,{...r,y:H-r.y-r.h}],quad=r=>[r,{...r,x:W-r.x-r.w}].flatMap(both);
MAPS.lab={id:'lab',name:'試験場',w:W,h:H,spawn:[{x:12,y:2},{x:12,y:16}],exits:[[{x:8,y:2},{x:16,y:2}],[{x:8,y:16},{x:16,y:16}]],safes:[{x:-40,y:-40,w:2,h:2},{x:-40,y:40,w:2,h:2}],
 stone:[...quad({x:8,y:6,w:2,h:1}),{x:7,y:8,w:1,h:2},{x:16,y:8,w:1,h:2},...quad({x:5,y:3,w:1,h:2})],wood:[...quad({x:10,y:3,w:1,h:1}),...quad({x:4,y:6,w:2,h:1})],woodHp:2400,bush:[...quad({x:0,y:4,w:2,h:3}),...quad({x:7,y:4,w:2,h:1})]};
export const lab=o=>{MODES.vault.maps.push('lab');try{const s=createMatch({...o,mode:'vault',map:'lab'});s.hold=0;return s;}finally{MODES.vault.maps.pop();}};
