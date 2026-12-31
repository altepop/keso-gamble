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
