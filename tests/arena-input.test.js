import test from 'node:test';import assert from 'node:assert/strict';
import {Input} from '../arena/client/input.js';
// 画面の代わり。指の合図が欠けた時に、移動スティックが固まらないことを確かめる。
function setup(){
 const node=()=>Object.assign(new EventTarget(),{offsetLeft:40,offsetTop:240,offsetWidth:120,offsetHeight:120,style:{},classList:{add(){},remove(){},toggle(){},contains:()=>false},querySelector:()=>({style:{}}),setPointerCapture(){},closest:()=>null});
 const win=new EventTarget(),doc=Object.assign(new EventTarget(),{hidden:false}),parts={},el=Object.assign(node(),{clientWidth:844,clientHeight:390,hidden:false,querySelector:k=>parts[k]??=node()});
 Object.assign(globalThis,{window:win,document:doc,matchMedia:()=>({matches:true})});
 const input=new Input(el,{haptic(){},local:e=>({x:e.clientX,y:e.clientY}),lefty:()=>false,superReady:()=>false});
 const send=(on,type,data)=>on.dispatchEvent(Object.assign(new Event(type,{cancelable:true}),data)),finger=(type,id,x,y=200)=>send(/up|cancel$/.test(type)?win:el,type,{pointerId:id,pointerType:'touch',clientX:x,clientY:y});
 return {input,win,doc,send,finger,go:()=>{const w=input.walk();return [w.x+0,w.y+0];}};
}
const right=t=>{t.finger('pointerdown',1,200);t.finger('pointermove',1,260);assert.deepEqual(t.go(),[1,0]);};
test('離した合図が届かなくても、触り直せば新しい指で動かせる',()=>{const t=setup();right(t);t.finger('pointerdown',2,200);assert.deepEqual(t.go(),[0,0]);t.finger('pointermove',2,140);assert.deepEqual(t.go(),[-1,0]);t.finger('pointerup',1,260);assert.deepEqual(t.go(),[-1,0]);t.finger('pointerup',2,140);assert.deepEqual(t.go(),[0,0]);});
test('画面に指が無い・追跡が切れた・画面が隠れた時は、必ず止まる',()=>{
 let t=setup();right(t);t.send(t.win,'touchend',{touches:[{}]});assert.deepEqual(t.go(),[1,0]);t.send(t.win,'touchend',{touches:[]});assert.deepEqual(t.go(),[0,0]);
 t=setup();right(t);t.finger('lostpointercapture',1,260);assert.deepEqual(t.go(),[0,0]);
 t=setup();right(t);t.doc.hidden=true;t.send(t.doc,'visibilitychange',{});assert.deepEqual(t.go(),[0,0]);
});
test('画面の端や角を触っただけでは歩かず、焦点が外れても触っている指は使える',()=>{let t=setup();t.finger('pointerdown',1,3,387);assert.deepEqual(t.go(),[0,0]);t=setup();right(t);t.send(t.win,'blur',{});assert.deepEqual(t.go(),[1,0]);});
test('動きながら撃っても、移動は続き、攻撃は1回だけ出る',()=>{const t=setup();right(t);t.finger('pointerdown',2,700);t.finger('pointermove',2,760);t.finger('pointerup',2,760);t.finger('lostpointercapture',2,760);assert.deepEqual(t.go(),[1,0]);assert.equal(t.input.once.fire,1);});
import {COMMANDS,STOCK,bind,cleanKeys,keyName,usable} from '../arena/client/keys.js';
test('キー配置：重なったら入れ替わり、壊れた保存は最初に戻り、危ないキーは登録できない',()=>{
 const r=bind(STOCK,'sup','KeyE');assert.equal(r.swapped,'gad');assert.equal(r.keys.sup,'KeyE');assert.equal(r.keys.gad,'KeyQ');assert.equal(new Set(Object.values(r.keys)).size,COMMANDS.length);
 for(const k of ['Escape','ControlLeft','AltLeft','MetaLeft','F5','constructor'])assert.equal(usable(k),false,k);assert.deepEqual(bind(STOCK,'sup','Escape').keys,STOCK);
 assert.deepEqual(cleanKeys(null),STOCK);assert.deepEqual(cleanKeys({up:'KeyQ'}),STOCK);assert.deepEqual(cleanKeys({up:'F5',fire:'KeyJ'}),{...STOCK,fire:'KeyJ'});assert.equal(keyName('Semicolon',{Semicolon:';'}),';');assert.equal(keyName('Mouse0'),'左クリック');
});
test('キー配置：変えたキーで動き、攻撃し、左クリックを押したままの右クリックでもウルトが出る',()=>{
 const t=setup();let keys={...STOCK,up:'KeyI',sup:'KeyW',fire:'KeyJ'};t.input.binds=()=>keys;t.input.device='mouse';const key=(c,type='keydown')=>t.send(t.win,type,{code:c}),mouse=b=>t.send(t.input.el,'mousedown',{button:b});
 const read=()=>t.input.read({pointer:{x:3,y:0},self:{x:0,y:0},flip:false,ranges:{fire:7,sup:7}});
 key('KeyI');assert.deepEqual(t.go(),[0,1]);key('KeyI','keyup');assert.deepEqual(t.go(),[0,0]);key('KeyW');assert.deepEqual(t.go(),[0,0]);assert.equal(read().sup,1);key('KeyJ');assert.equal(read().fire,1);key('KeyJ','keyup');assert.equal(read().fire,0);
 mouse(0);assert.equal(read().fire,1);mouse(2);const r=read();assert.equal(r.fire,1);assert.equal(r.sup,1);t.send(t.win,'mouseup',{button:0});assert.equal(read().fire,0);
 keys={...STOCK,gad:'Mouse2'};mouse(2);const g=read();assert.equal(g.gad,1);assert.equal(g.sup,0);
});
