import type {KpEnv} from './kp.ts';
import {fundBox,fundItem} from './crowdfund.ts';
import {ichigekiCard,ichigekiHeld} from './ichigeki.ts';
import {NORMAL_CONSUMABLES} from './relic-consumables.ts';
import type {RelicCollection} from './relics.ts';
// /item (持ち物): everything a member holds or has running, in one private card. It only reads. Using something goes through the
// screens that already do it (/kurafan's box and /ichigeki), so there is one place that spends each thing.
export const ITEM_COMPONENT=/^it:(open|ichigeki)$/;
export interface HeldItem {id:string;emoji:string;name:string;count:number;detail:string;expires?:number|null}
export interface RunningItem {emoji:string;name:string;detail:string;until:number|null}
export interface Items {running:RunningItem[];box:HeldItem[];tickets:HeldItem[];relic:HeldItem[]}
const RUNNING:Record<string,{emoji:string;name:string;detail:string}>={
 doll:{emoji:'🪆',name:'身代わり人形',detail:'次のVALORANTの負けを肩代わりして壊れる'},gold:{emoji:'🗿',name:'黄金の身代わり人形',detail:'1日1回、負けを肩代わりする'},
 cry:{emoji:'📣',name:'勝ち名乗り',detail:'勝つと決めゼリフが稼ぎchに流れる'},cryx:{emoji:'📣',name:'永久・勝ち名乗り',detail:'勝つと決めゼリフが稼ぎchに流れる'},
 sponsor:{emoji:'🏇',name:'冠スポンサー契約',detail:'毎日1レースに名前が付く'},mayor:{emoji:'👑',name:'ケソタウン市長',detail:'1日1回、市長のひとことを出せる'}};
export async function itemsOf(env:KpEnv,guild:string,user:string,now=Date.now()):Promise<Items>{
 const claims=await fundBox(env,guild,user,now); // also makes sure the tables exist
 const [effects,tickets,state]=await Promise.all([
  env.DB.prepare('SELECT kind,text,until FROM kp_fund_effects WHERE guild=? AND user=? AND spent_at IS NULL AND (until IS NULL OR until>?) ORDER BY until IS NULL,until').bind(guild,user,now).all<{kind:string;text:string|null;until:number|null}>(),
  ichigekiHeld(env,guild,user,now),
  env.DB.prepare("SELECT json_extract(data,'$.relics.consumables') AS bag,json_extract(data,'$.relics.shards') AS shards,json_extract(data,'$.relics.horseVouchers') AS horses FROM kp_state WHERE guild=? AND user=?").bind(guild,user).first<{bag:string|null;shards:number|null;horses:number|null}>()]);
 const box=new Map<string,HeldItem>();
 for(const c of claims){
  const item=fundItem(c.key);if(!item)continue;
  const seen=box.get(c.key);
  if(seen)seen.count++;else box.set(c.key,{id:c.id,emoji:item.emoji,name:item.name,count:1,detail:item.detail,expires:c.expires_at});
 }
 const bag=JSON.parse(state?.bag??'{}') as NonNullable<RelicCollection['consumables']>,relic:HeldItem[]=[];
 for(const x of NORMAL_CONSUMABLES)if(Number(bag[x.id])>0)relic.push({id:x.id,emoji:'🔮',name:x.name,count:Number(bag[x.id]),detail:x.description});
 if(Number(state?.shards)>0)relic.push({id:'shards',emoji:'💠',name:'遺物の欠片',count:Number(state!.shards),detail:'好きな遺物や愛馬券と交換できる'});
 if(Number(state?.horses)>0)relic.push({id:'horse-voucher',emoji:'🐴',name:'愛馬交換券',count:Number(state!.horses),detail:'馬主の画面で馬と交換できる'});
 return {running:effects.results.filter(e=>RUNNING[e.kind]).map(e=>({...RUNNING[e.kind],detail:e.text?`「${e.text}」`:RUNNING[e.kind].detail,until:e.until})),
  box:[...box.entries()].map(([key,x])=>({...x,id:x.id+'|'+key})),
  tickets:tickets.map(t=>({id:t.kind,emoji:t.emoji,name:t.name,count:1,detail:t.left})),relic};
}
const n=(x:number)=>x.toLocaleString('ja-JP');
const section=(title:string,lines:string[])=>lines.length?['',`**${title}**`,...lines]:[];
export async function itemCard(env:KpEnv,guild:string,user:string,now=Date.now()):Promise<{content:string;components:unknown[]}>{
 const x=await itemsOf(env,guild,user,now),unix=(t:number)=>Math.floor(t/1000);
 const empty=!x.running.length&&!x.box.length&&!x.tickets.length&&!x.relic.length;
 const content=['🎒 **持ち物**',...(empty?['','いまは空っぽや。`/kurafan` のリターンやKESO PLAYの「高級品」で手に入れたら、ここに並ぶで。']:[]),
  ...section('⏳ 使用中',x.running.map(e=>`${e.emoji} ${e.name}　${e.detail}${e.until?`　⏰ <t:${unix(e.until)}:R> まで`:''}`)),
  ...section('📦 受け取る・使う',x.box.slice(0,15).map(i=>`${i.emoji} ${i.name} ×${i.count}${i.expires?`　⏰ <t:${unix(i.expires)}:R> まで`:''}`).concat(x.box.length>15?[`ほか${x.box.length-15}種類`]:[])),
  ...section('🎴 一撃札',x.tickets.map(t=>`${t.emoji} ${t.name}　${t.detail}`)),
  ...section('🔮 遺物の道具（KESO PLAYの「遺物」で使う）',x.relic.map(i=>`${i.emoji} ${i.name} ×${n(i.count)}`))].join('\n').slice(0,1900);
 const menu=x.box.length?[{type:1,components:[{type:3,custom_id:'kf:claim',placeholder:'👇 使うものを選ぶ（次の画面で確認）',options:x.box.slice(0,25).map(i=>({label:`${i.name} ×${i.count}`.slice(0,100),value:i.id,emoji:{name:i.emoji},description:i.detail.slice(0,100)}))}]}]:[];
 const button=(label:string,id:string,emoji:string,style=2)=>({type:2,style,label,emoji:{name:emoji},custom_id:id});
 return {content,components:[...menu,{type:1,components:[...(x.tickets.length?[button('一撃札で勝負','it:ichigeki','🎴',1)]:[]),button('クラウドファンディングを見る','kf:list','🚀'),button('更新','it:open','🔄')]}]};
}
/** The command and its two buttons. */
export async function runItem(env:KpEnv,guild:string,user:string,custom?:string){
 return custom==='it:ichigeki'?ichigekiCard(env,guild,user):itemCard(env,guild,user);
}
