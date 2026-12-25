// 指名: the order that matters now, who and what to choose, and how far each order has come. Times and refunds are the
// server's rules (kp-directive-lifecycle.ts): 6 hours early bonus for the target, half back at 24 hours, all at 48.
import {pageBoard} from './page-board.js?v=web-4d05ea9ce1776e59';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const HOUR=3600000,kp=n=>Math.round(n).toLocaleString('ja-JP')+' KP';
export const ORDER_SHORT={competitive:'コンペ1試合',unrated:'アンレ1試合',solo_competitive:'ソロコンペ',solo_death_unrated:'ソロデスアンレ',steam:'Steam実績'};
/** What the member who is chosen has to do, for those who do not play VALORANT every day. */
export const ORDER_NOTE={unrated:'ランクに関係しない普通の試合',competitive:'ランクが上下する本気の試合',solo_competitive:'仲間と組まず、1人でコンペ',solo_death_unrated:'/death start を使い、1人でアンレ'};
const orderName=id=>ORDER_SHORT[id]??String(id);
const left=ms=>ms>=HOUR?`あと${Math.floor(ms/HOUR)}時間`:`あと${Math.max(1,Math.ceil(ms/60000))}分`;
/** What the next deadline of a running order is. null once everything has been given back. */
export function nextStep(d,now){
 const age=now-d.time;
 return age<24*HOUR?{at:d.time+24*HOUR,text:'過ぎても未達成なら半額戻る'}:age<48*HOUR?{at:d.time+48*HOUR,text:'過ぎても未達成なら全額戻る'}:null;
}
export function directiveBoard(state,members,now=Date.now()){
 const name=id=>members.find(m=>m.id===id)?.name??'登録メンバー',active=state.directives.filter(d=>d.status==='active'),mine=active.filter(d=>d.target===state.selfUserId).sort((a,b)=>a.time-b.time),sent=active.filter(d=>d.issuer===state.selfUserId&&d.target!==state.selfUserId).sort((a,b)=>b.time-a.time);
 const more=n=>n>1?`${n}件`:'';
 if(mine.length){
  const d=mine.find(d=>now-d.time<6*HOUR&&d.cost>0),show=d??mine[0];
  return pageBoard({icon:'directives',label:'あなたに指令が来ている',aside:more(mine.length)||esc(name(show.issuer))+'から',title:esc(orderName(show.task)),value:d?left(d.time+6*HOUR-now):'',note:d?'時間内に達成すると +1,000 KP':'達成すると指令が終わる'});
 }
 if(sent.length){
  const d=sent[0],step=nextStep(d,now);
  return pageBoard({icon:'directives',label:'あなたの指令',aside:more(sent.length),title:`${esc(name(d.target))}に${esc(orderName(d.task))}`,value:step?left(step.at-now):'全額返還',note:step?step.text:'期限は過ぎた。指令は続いている'});
 }
 return ''; // nothing is running: the form itself is the next step
}
/** Everyone who can be chosen, by name. */
export const targetPicker=(members,self,chosen)=>`<fieldset class="orders targets"><legend>誰に</legend>${members.filter(m=>m.id!==self).map(m=>`<label class="${chosen===m.id?'on':''}"><input type="radio" name="directive-target" value="${esc(m.id)}" ${chosen===m.id?'checked':''}><span>${esc(m.name)}</span></label>`).join('')}</fieldset>`;
/** The 48 hours of a running order, with the refund marks on it. */
export function orderTimeline(d,now=Date.now()){
 const part=Math.min(100,Math.max(0,(now-d.time)*100/(48*HOUR))),step=nextStep(d,now);
 return `<div class="order-line" role="progressbar" aria-label="発令からの時間" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.floor(part)}"><i style="width:${part.toFixed(1)}%"></i></div><div class="order-marks" aria-hidden="true"><span>発令</span><span>24時間 半額</span><span>48時間 全額</span></div><p class="helper">${step?`${left(step.at-now)}。${step.text}。`:'返還の期限は過ぎた。指令は続いている。'}</p>`;
}
