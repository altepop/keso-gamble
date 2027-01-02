import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {AT,MARK} from '../arena/client/se.js';
import {CHARS} from '../arena/shared/config.js';
const read=f=>readFileSync(new URL('../arena/client/'+f,import.meta.url),'utf8');
test('画面で鳴らす音は、すべて音のファイルに入っている。9人の発射音・ウルト・ガジェットもそれぞれある',()=>{
 const names=[...read('main.js').matchAll(/sfx\.play\(([^()]*)\)/g)].flatMap(m=>[...m[1].matchAll(/'([a-z][a-z0-9_]*[a-z0-9])'/g)].map(x=>x[1])).filter(n=>!['slash','hit_'].includes(n));assert.ok(names.length>40);
 for(const n of new Set(names))if(!['win','ball'].includes(n)||n==='win')assert.ok(AT[n],n);
 for(const [id,c] of Object.entries(CHARS)){assert.ok(AT['sup_'+c.super.type],id);assert.ok(AT['gad_'+(c.gadget.type==='pile'?'cash':c.gadget.type)],id);assert.ok(AT[c.attack.type==='snipe'?'snipe':c.attack.type==='slash'&&!c.alt?'swing':'shot_'+id],id);}
});
test('音どうしは重ならず、合図の後ろに並び、ファイルは500KB以内',()=>{
 let end=MARK+.1;for(const [n,[at,len]] of Object.entries(AT)){assert.ok(at>=end,n);assert.ok(len>.04&&len<4,n);end=at+len+.04;}
 assert.ok(statSync(new URL('../arena/client/se.mp3',import.meta.url)).size<500*1024);
});
import * as part from '../arena/client/bgm.js';
import {SCENES,LOOP} from '../arena/client/music.js';
test('曲：どの場面も、ある部品だけで組まれ、つなぎ目の余りと重ならず、試合の曲は40秒以上くり返しなしで続く',()=>{
 for(const [name,s] of Object.entries(SCENES)){assert.ok(s.loop<s.rows.length,name);for(const r of s.rows)for(const p of r.split(' '))assert.ok(part.AT[p],`${name} ${p}`);}
 const at=Object.values(part.AT);for(let i=1;i<at.length;i++)assert.ok(at[i]-at[i-1]>=part.LEN+2*part.EDGE-1e-4);
 for(const k of ['ball','vault'])assert.ok((SCENES[k].rows.length-SCENES[k].loop)*part.LEN>40);assert.ok(Math.abs((LOOP[1]-LOOP[0])/(part.LEN/4)-54)<1e-6);assert.ok(LOOP[1]<86.1);
});
test('曲と音を全部合わせても、公開先の上限（圧縮後3MB）に収まる大きさ',()=>{const kb=['se','bgm','theme'].reduce((n,f)=>n+statSync(new URL(`../arena/client/${f}.mp3`,import.meta.url)).size,0)/1024;assert.ok(kb<1850,kb);});
