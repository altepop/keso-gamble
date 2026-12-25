import type {KpEnv,KpMapping} from './kp.ts';
import {operateKp} from './kp-api.ts';
import {prepareStocks} from './stock-market.ts';
import {debtOf,DEBT_BLOCKED} from './kp-debt.ts';
import {changeCry,mayorWord,standingGoods} from './crowdfund-goods.ts';
import {FUND_BACKERS} from './crowdfund-store.ts';
import {CHEER_MAX,CHEER_MIN,FUND_CATEGORIES,FUND_ITEMS,activeFunds,claimNeed,closeFund,dodgeable,fundBox,fundItem,fundPrice,itemOnSale,kp,readFund,startFund,stockChoices} from './crowdfund.ts';
import type {Claim,FundItem,Project} from './crowdfund.ts';
// @ts-expect-error The shared pure browser engine has no TypeScript declarations.
import {TITLES} from '../../../js/luxury.js';
// The private cards of /kurafan. Every button and menu id is kf:<step>[:<argument>…]; the message is ephemeral, so only its
// owner can press them, and the server checks everything again when KP moves.
export const FUND_COMPONENT=/^kf:([a-z]{1,8})(?::([\w-]{1,30}))?(?::([\w-]{1,30}))?(?::([1-5]))?(?::(\d{15,22}))?$/;
type Option={name:string;type?:number;value?:unknown;options?:Option[]};
export interface FundInteraction {id:string;type:number;data?:{name?:string;custom_id?:string;values?:string[];options?:Option[];components?:unknown[]};member?:{user?:{id:string}}}
type Card={content:string;components:unknown[]};
const button=(label:string,id:string,style=2)=>({type:2,style,label,custom_id:'kf:'+id});
const row=(...components:unknown[])=>({type:1,components});
const menu=(id:string,placeholder:string,options:Array<{label:string;value:string;description?:string;emoji?:{name:string}}>)=>row({type:3,custom_id:'kf:'+id,placeholder,options:options.slice(0,25).map(o=>({...o,label:o.label.slice(0,100),...(o.description?{description:o.description.slice(0,100)}:{})}))});
/** Back to /item, which lists everything a member holds. */
const ITEMS_BUTTON={type:2,style:2,label:'持ち物へ',emoji:{name:'🎒'},custom_id:'it:open'};
const when=(t:number)=>`<t:${Math.floor(t/1000)}:f>（<t:${Math.floor(t/1000)}:R>）`;
export function fundProgress(p:Project){
 const percent=Math.min(100,Math.floor(p.raised*100/p.goal)),filled=Math.floor(percent/10),left=p.goal-p.raised,people=FUND_BACKERS-p.backers;
 const next=p.status==='funded'?'🎉 **目標達成！** 締切まで、まだ支援できるで':left>0?`🔥 あと **${kp(left)}**${people>0?`・あと${people}人`:''}で達成！`:`🔥 **あと${people}人で達成！**`;
 return `${'🟩'.repeat(filled)}${'⬜'.repeat(10-filled)} ${percent}%\n**${kp(p.raised)}** / ${kp(p.goal)}　支援者${p.backers}人\n${next}`;
}
/** 「普段 60,000 → 36,000 KP（40%OFF）」 */
export const fundPriceText=(i:FundItem)=>i.limited?`**${kp(fundPrice(i))}**（クラファン限定）`:`普段 ${i.base.toLocaleString('ja-JP')} → **${kp(fundPrice(i))}（${i.off}%OFF）**`;
async function listCard(env:KpEnv,guild:string):Promise<Card>{
 const funds=await activeFunds(env,guild);
 if(!funds.length)return {content:'🚀 **クラファン**\nいま募集はないで。`/kurafan start` で始められるで（1人月1回）。',components:[row(button('受取箱を見る','box'))]};
 return {content:['🚀 **クラファン**　支援のお返しは、普通に買うより安いで！','',...funds.slice(0,8).map(p=>`**『${p.title}』**　<@${p.owner}>\n${kp(p.raised)} / ${kp(p.goal)}（${Math.floor(p.raised*100/p.goal)}%）・締切 <t:${Math.floor(p.ends_at/1000)}:R>${p.status==='funded'?' 🎉達成':''}`)].join('\n'),
  components:[menu('open','👇 募集を選ぶ',funds.map(p=>({label:p.title,value:p.id,description:`${kp(p.raised)} / ${kp(p.goal)}・支援者${p.backers}人`}))),row(button('受取箱を見る','box'))]};
}
function projectCard(p:Project,user:string,note=''):Card{
 const head=`${note?note+'\n\n':''}🚀 **『${p.title}』**\n発起人 <@${p.owner}>　締切 ${when(p.ends_at)}\n\n${fundProgress(p)}`;
 if(!['open','funded'].includes(p.status)||p.ends_at<=Date.now())return {content:head.split('\n🔥')[0]+'\n\nこの募集は終わったで。',components:[row(button('募集の一覧へ','list'),button('受取箱を見る','box'))]};
 if(p.owner===user)return {content:head+'\n\n-# 集まったKPは締切の時にまとめて届くで（借KPがあれば先に返済）',components:[row(...(p.status==='funded'?[button('ここで締め切る','end:'+p.id,1)]:[]),button('募集の一覧へ','list'))]};
 return {content:head+'\n\n👇 リターンの種類を選んでな\n-# 目標に届いた瞬間、受取箱にリターンが届く。届かなかったら全額返金',components:[
  menu('cat:'+p.id,'🎁 リターンを選ぶ',FUND_CATEGORIES.filter(c=>FUND_ITEMS.some(i=>i.cat===c.id&&itemOnSale(i))).map(c=>({label:c.name,value:c.id,emoji:{name:c.emoji},description:FUND_ITEMS.filter(i=>i.cat===c.id&&itemOnSale(i)).map(i=>i.name).join('・').slice(0,95)}))),
  row(button('応援だけする（リターンなし）','cheer:'+p.id),button('募集の一覧へ','list'),button('受取箱を見る','box'))]};
}
function categoryCard(p:Project,cat:string):Card{
 const items=FUND_ITEMS.filter(i=>i.cat===cat&&itemOnSale(i));
 return {content:[`🎁 **${FUND_CATEGORIES.find(c=>c.id===cat)?.name??''}**　『${p.title}』のリターン`,'',...items.map(i=>`${i.emoji} ${i.name}　${fundPriceText(i)}`)].join('\n'),
  components:[...(items.length?[menu('item:'+p.id,'👇 商品を選ぶ',items.map(i=>({label:`${i.name}　${kp(fundPrice(i))}`,value:i.id,emoji:{name:i.emoji},description:`${i.limited?'限定':i.off+'%OFF'}｜${i.detail}`})))]:[]),row(button('戻る','open:'+p.id))]};
}
async function itemCard(env:KpEnv,guild:string,user:string,p:Project,item:FundItem,nonce:string):Promise<Card>{
 const price=fundPrice(item),balance=(await env.DB.prepare('SELECT balance FROM kp_wallets WHERE guild=? AND user=?').bind(guild,user).first<{balance:number}>())?.balance??0;
 const single=item.gives.some(k=>/^(stock|dodge)-|^ichigeki-(goka|license)$/.test(k)),horses=item.gives.filter(k=>k.startsWith('horse-')).length;
 const counts=[1,2,3,5].filter(n=>n===1||(!single&&n*horses<=3&&(item.id!=='ichigeki-book'||n<=2)&&n*item.gives.length<=15));
 const affordable=counts.filter(n=>price*n<=balance),debt=await debtOf(env,guild,user);
 const line=debt>0?DEBT_BLOCKED:affordable.length?'👇 個数を選ぶと支援が確定するで（取り消しはできへん）':`KPが足りへんで（あと${kp(price-balance)}）`;
 return {content:[`${item.emoji} **${item.name}**`,fundPriceText(item),item.detail,'',`🪙 いまの所持KP　**${kp(balance)}**`,`🚀 『${p.title}』　締切 ${when(p.ends_at)}`,'',line].join('\n'),
  components:[...(debt>0||!affordable.length?[]:[row(...affordable.map(n=>button(`${n}個　${kp(price*n)}`,`buy:${p.id}:${item.id}:${n}:${nonce}`,1)))]),row(button('戻る','open:'+p.id))]};
}
async function boxCard(env:KpEnv,guild:string,user:string,note=''):Promise<Card>{
 const claims=await fundBox(env,guild,user),kinds=new Map<string,Claim[]>();
 for(const c of claims)kinds.set(c.key,[...(kinds.get(c.key)??[]),c]);
 const own=await standingGoods(env,guild,user),head=note?note+'\n\n':'';
 const tail=[own.cry!==null?`📣 永久・勝ち名乗り「${own.cry}」`:'',own.mayor?`👑 市長の任期は <t:${Math.floor(own.mayor.until/1000)}:f> まで${own.mayor.spoken?'（今日のひとことは済み）':''}`:''].filter(Boolean).map(x=>'\n'+x).join('');
 const actions=row(...(own.cry!==null?[button('決めゼリフを変える','recry')]:[]),...(own.mayor&&!own.mayor.spoken?[button('市長のひとこと','word',1)]:[]),button('募集の一覧へ','list'),ITEMS_BUTTON);
 if(!claims.length)return {content:head+'📦 **受取箱**\nいまは空っぽや。支援した募集が達成すると、ここにリターンが届くで。'+tail,components:[actions]};
 return {content:[head+'📦 **受取箱**　受け取るものを選んでな','',...[...kinds].map(([k,list])=>`${fundItem(k)!.emoji} ${fundItem(k)!.name} ×${list.length}${list[0].expires_at?`（期限 <t:${Math.floor(list[0].expires_at/1000)}:D>）`:''}`)].join('\n').slice(0,1700)+tail,
  components:[menu('claim','👇 受け取る・使う',[...kinds].map(([k,list])=>({label:`${fundItem(k)!.name} ×${list.length}`,value:`${list[0].id}|${k}`,emoji:{name:fundItem(k)!.emoji},description:fundItem(k)!.detail}))),actions]};
}
const TASK:Record<string,string>={unrated:'アンレ',competitive:'コンペ'};
/** The second step for a reward that needs a member, a stock, a horse, a title or an order. */
async function claimCard(env:KpEnv,mapping:KpMapping,user:string,claim:string,key:string):Promise<Card>{
 const item=fundItem(key)!,head=`${item.emoji} **${item.name}**\n${item.detail}\n\n`,back=row(button('戻る','box')),guild=mapping.guildId;
 if(claimNeed(key)==='none')return {content:head+'👇 押すとすぐ受け取るで（取り消しはできへん）',components:[row(button('受け取る・使う','give:'+claim,1),button('戻る','box'))]};
 if(claimNeed(key)==='user')return {content:head+'👇 相手を選ぶとすぐ実行するで（取り消しはできへん）',components:[row({type:5,custom_id:'kf:give:'+claim,placeholder:'相手を選ぶ'}),back]};
 if(claimNeed(key)==='news')return {content:head+'👇 号外の主役を選ぶと、見出しを書く画面が出るで',components:[row({type:5,custom_id:'kf:press:'+claim,placeholder:'主役を選ぶ（自分もOK）'}),back]};
 let options:Parameters<typeof menu>[2]=[],empty='';
 if(key==='lux-title')options=(TITLES as string[]).map(t=>({label:t,value:t}));
 else if(key.startsWith('stock-')){
  const market=await prepareStocks(env,guild,user);
  options=stockChoices(Number(key.slice(6)),market.prices).map(s=>({label:s.name,value:s.id,description:`${s.quantity.toLocaleString('ja-JP')}株（1株 ${kp(s.price)}）`}));
  empty='いま選べる銘柄がないで。株価が下がるまで待ってな。';
 }else if(key.startsWith('dodge-')){
  options=(await dodgeable(env,guild,user,key)).map((d,i)=>({label:`${i+1}. ${TASK[d.task]}の指名を回避`,value:d.id.slice(0,100)}));empty='この券で消せる指名は来てへんで。来た時に使ってな。';
 }else{
  const retired=key==='lux-statue';
  options=(await env.DB.prepare(`SELECT id,name FROM kp_horses WHERE guild=? AND owner=? AND sold_at IS NULL${retired?' AND retired_at IS NOT NULL':''} ORDER BY created_at DESC LIMIT 25`).bind(guild,user).all<{id:string;name:string}>()).results.map(h=>({label:h.name,value:h.id}));
  empty=retired?'引退した馬がまだいないで。引退したらここで建てられるで。':'馬を持ってへんで。手に入れたらここで選べるで。';
 }
 return options.length?{content:head+'👇 選ぶとすぐ受け取るで（取り消しはできへん）',components:[menu('give:'+claim,'選ぶ',options),back]}:{content:head+empty,components:[back]};
}
const field=(components:unknown[]|undefined)=>String(((components?.[0] as {components?:Array<{value?:unknown}>}|undefined)?.components?.[0])?.value??'').trim();
/** Steps that open a text box; Discord wants it as the first answer, so nothing is read from the database here. */
export function fundModal(i:FundInteraction){
 const m=FUND_COMPONENT.exec(i.data?.custom_id??'');
 if(!m||i.type!==3)return null;
 const modal=(id:string,title:string,label:string,placeholder:string,max:number)=>({type:9,data:{custom_id:'kf:'+id,title,components:[row({type:4,custom_id:'text',label,style:1,min_length:1,max_length:max,required:true,placeholder})]}});
 if(m[1]==='cheer')return modal('cheer:'+m[2],'応援する（リターンなし）',`KP額（${CHEER_MIN.toLocaleString('ja-JP')}〜${CHEER_MAX.toLocaleString('ja-JP')}）`,'例 5000',9);
 if(m[1]==='recry')return modal('recryok','決めゼリフを変える','決めゼリフ（30文字まで）','例 また勝ってしまった。敗北を知りたい',30);
 if(m[1]==='word')return modal('wordok','市長のひとこと','ひとこと（60文字まで・1日1回）','例 今月から負けた人には市民税をかけます',60);
 if(m[1]==='press'&&/^\d{15,22}$/.test(i.data?.values?.[0]??''))return modal('news:'+m[2]+':'+i.data!.values![0],'ケソタウン号外','見出し（30文字まで。名前の後に続きます）','例 ついに覚醒か',30);
 const [claim,key]=(i.data?.values?.[0]??'').split('|');
 if(m[1]!=='claim'||!key||!/^[\w-]{1,30}$/.test(claim)||claimNeed(key)!=='text')return null;
 return key.startsWith('horse-')?modal('give:'+claim,'馬に名前を付ける','馬の名前（12文字まで）','例 ケソノホマレ',12):['goods-cry','goods-cryx'].includes(key)?modal('give:'+claim,'勝ち名乗り','決めゼリフ（30文字まで）','例 また勝ってしまった。敗北を知りたい',30):key==='title-custom'?modal('give:'+claim,'オリジナル称号','称号（12文字まで）','例 深夜の支配者',12):modal('give:'+claim,'冠レースの名前','レース名（16文字まで）','例 ケソ杯',16);
}
const ERRORS:Record<string,string>={fund_closed:'この募集は終わっています。KPは減っていません。',fund_claim_used:'このリターンはもう受け取り済みです。',fund_directive_gone:'その指名はもう終わっています。券は残っています。',kp_directive_active_limit:'その相手の未達成指令は2件までです。券は残っています。',fund_mayor_busy:'いまは別の人が市長です。任期が終わるまで受取箱で待てます。',kp_horse_limit:'持てる馬は3頭までです。'};
export function fundError(error:unknown){
 const message=error instanceof Error?error.message:'';
 const known=Object.keys(ERRORS).find(k=>message.includes(k));
 return known?ERRORS[known]:/[ぁ-んァ-ヶ一-龯]/.test(message)&&message.length<=200&&!/SQL|D1_/.test(message)?message:'処理を確認できませんでした。/kurafan で状況を確かめてください。';
}
/** /kurafan and every button, menu and text box under it. */
export async function runFundInteraction(env:KpEnv,mapping:KpMapping,i:FundInteraction):Promise<Card>{
 const user=i.member!.user!.id,guild=mapping.guildId;
 if(i.type===2){
  const sub=i.data?.options?.[0],opts=sub?.options??[],get=(name:string)=>opts.find(o=>o.name===name)?.value;
  try{
   if(sub?.name==='start'){const p=await startFund(env,guild,user,i.id,{title:get('title'),goal:get('goal'),days:get('days')??7});return projectCard(p,user,'✅ 募集を始めたで！ まもなく稼ぎchにお知らせが出るで。');}
   return sub?.name==='box'?await boxCard(env,guild,user):await listCard(env,guild);
  }catch(error){return {content:'⚠️ '+fundError(error),components:[row(button('募集の一覧へ','list'))]};}
 }
 const m=FUND_COMPONENT.exec(i.data?.custom_id??'')!,[,step,first,itemId,qty,nonce]=m,value=i.data?.values?.[0]??'';
 const project=async(id:string)=>{const p=await readFund(env,guild,id);if(!p)throw Error('募集が見つかりません。');return p;};
 try{
  if(step==='list')return await listCard(env,guild);
  if(step==='box')return await boxCard(env,guild,user);
  if(step==='open')return projectCard(await project(first??value),user);
  if(step==='cat')return categoryCard(await project(first),value);
  if(step==='item'){const item=fundItem(value);if(!item)throw Error('このリターンは選べません。');return await itemCard(env,guild,user,await project(first),item,i.id);}
  if(step==='buy'||(step==='cheer'&&i.type===5)){
   // The nonce comes from the card, so pressing the button twice is still one pledge.
   const cheer=step==='cheer',amount=Number(field(i.data?.components).normalize('NFKC').replace(/[,\sKPkp]/g,''));
   await operateKp(env,mapping,user,'fund-pledge-'+(cheer?i.id:nonce),'fund-pledge',cheer?{project:first,item:'cheer',amount}:{project:first,item:itemId,qty:Number(qty)});
   const p=await project(first);
   return projectCard(p,user,`✅ ${cheer?`**${kp(amount)}** 応援したで！`:`**${fundItem(itemId)!.name}** ×${qty} で支援したで！`}${p.status==='funded'&&!cheer?' リターンは受取箱に届いとるで。':''}`);
  }
  if(step==='end'){const p=await project(first);return {content:`🏁 **『${p.title}』をここで締め切る？**\n**${kp(p.raised)}** が今すぐ届くで。締め切ったら、もう支援は受けられへん。`,components:[row(button('締め切って受け取る','endok:'+p.id,3),button('戻る','open:'+p.id))]};}
  if(step==='endok'){const p=await closeFund(env,guild,user,first);return {content:`✅ 『${p.title}』を締め切ったで。**${kp(p.raised)}** を受け取った！`,components:[row(button('募集の一覧へ','list'))]};}
  if(step==='recryok')return await boxCard(env,guild,user,`✅ 決めゼリフを「${await changeCry(env,guild,user,field(i.data?.components))}」に変えたで。`);
  if(step==='wordok'){await mayorWord(env,guild,user,field(i.data?.components));return await boxCard(env,guild,user,'✅ まもなく稼ぎchに流れるで。');}
  if(step==='claim'||step==='give'||step==='news'){
   const [claim,key]=step==='claim'?value.split('|'):[first,''];
   if(step==='claim'&&(!key||!fundItem(key)))throw Error('このリターンは選べません。');
   if(step==='claim')return await claimCard(env,mapping,user,claim,key);
   const got=await operateKp(env,mapping,user,'fund-claim-'+claim,'fund-claim',{claim,value:step==='news'?itemId+'|'+field(i.data?.components):i.type===5?field(i.data?.components):value}) as {result:{note:string}};
   return await boxCard(env,guild,user,'✅ '+got.result.note);
  }
  return await listCard(env,guild);
 }catch(error){
  if(!(error instanceof Error&&/[ぁ-んァ-ヶ一-龯]/.test(error.message)))console.warn('crowdfund_failed');
  const back=['claim','give','news','press','recryok','wordok'].includes(step)?button('受取箱へ戻る','box'):first&&step!=='open'?button('募集へ戻る','open:'+first):button('募集の一覧へ','list');
  return {content:'⚠️ '+fundError(error),components:[row(back)]};
 }
}
