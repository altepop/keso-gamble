import {LINKED_REPORT_USER,LINKED_LAUNCH_BODY} from '../src/mahjong-daily.ts';
import {VDK_RESCUE_CHANNEL} from '../src/vdk-rescue-press.ts';
const launchKey='mahjong-rescue-launch:v1:2026-12-13:'+LINKED_REPORT_USER;
export const FOLLOWUP_BODY="🚨 **【緊急速報】雀聖政権、崩壊。**\n\n雀聖という肩書を掲げていたねこ睡魔に、まさかの雀豪転落疑惑が浮上した。\n\n12月13日、四麻で4着、4着。\n二度にわたるラス獲得により、雀聖編は突如として最終回を迎えた模様。\n\n**雀聖体験版のご利用、誠にありがとうございました。**\n\nこれを受け、KESOTOWNは雀聖復興対策本部の設置を発表。\n\n今後、毎日の対局数・着順別回数・平均順位・トップ率・ラス率を集計し、復興状況を定期報告する。\n\nトップは復興の吉報。\nラスは復興計画の下方修正。\n\n果たして雀聖への帰還は実現するのか。\nそれとも雀豪編が異例の長期連載となるのか。\n\n**新番組「雀豪から始める雀聖生活」**\n\nKESOTOWNは今後の展開に注目する。";
const deadline=Date.parse('2026-12-20T00:00:00+09:00');
export async function recover(env=process.env,request=fetch,now=Date.now()){
 if(now>=deadline)return 'expired';
 const followup=env.MAHJONG_RESCUE_FOLLOWUP==='true';
 const key=followup?launchKey+':editorial-v1':launchKey;
 const {CLOUDFLARE_API_TOKEN:cf,CLOUDFLARE_ACCOUNT_ID:account,DISCORD_BOT_TOKEN:bot}=env;
 if(!cf||!bot||!/^[a-f0-9]{32}$/i.test(account??''))throw Error('credentials_unavailable');
 const api='https://api.cloudflare.com/client/v4/accounts/'+account;
 const cfHeaders={Authorization:'Bearer '+cf,'Content-Type':'application/json'};
 const discordHeaders={Authorization:'Bot '+bot,'Content-Type':'application/json'};
 const call=(url,init={})=>request(url,{...init,redirect:'error',signal:AbortSignal.timeout(15000)});
 const settings=await call(api+'/workers/scripts/valorant-results/settings',{headers:cfHeaders});
 if(!settings.ok)throw Error('settings_http_'+settings.status);
 const cfg=await settings.json();
 if(!cfg.success||!Array.isArray(cfg.result?.bindings))throw Error('settings_invalid');
 const bindings=cfg.result.bindings;
 // Respect the explicit configuration path: never override a possibly disabled campaign.
 if(bindings.some(b=>b.name==='MAHJONG_DAILY_OPT_IN'))return 'explicit_config_present';
 const d1=bindings.find(b=>b.name==='DB'&&b.type==='d1')?.id;
 if(!/^[a-f0-9-]{36}$/i.test(d1??''))throw Error('database_unavailable');
 const query=async(sql,params=[])=>{
  const res=await call(api+'/d1/database/'+d1+'/query',{method:'POST',headers:cfHeaders,body:JSON.stringify({sql,params})});
  if(!res.ok)throw Error('d1_http_'+res.status);
  const body=await res.json(),r=body.result?.[0];
  if(!body.success||!r?.success)throw Error('d1_query_failed');
  return r;
 };
 if(followup){
  const initial=(await query('SELECT value FROM monitor_state WHERE key=?',[launchKey])).results?.[0];
  if(!initial||JSON.parse(initial.value).state!=='posted')return 'initial_unconfirmed';
 }
 const existing=(await query('SELECT value FROM monitor_state WHERE key=?',[key])).results?.[0];
 if(existing){
  const receipt=JSON.parse(existing.value);
  // A previously claimed or ambiguous delivery must not be sent again.
  return 'existing_'+(['posted','unknown','claimed','rejected'].includes(receipt.state)?receipt.state:'invalid');
 }
 const channelUrl='https://discord.com/api/v10/channels/'+VDK_RESCUE_CHANNEL;
 const channel=await call(channelUrl,{headers:discordHeaders});
 if(!channel.ok)throw Error('discord_channel_http_'+channel.status);
 const ch=await channel.json();
 if(ch.id!==VDK_RESCUE_CHANNEL||!/^\d{15,22}$/.test(ch.guild_id??'')||ch.type!==0)throw Error('channel_mismatch');
 const link=(await query('SELECT account FROM kp_mahjong_links WHERE guild=? AND user=?',[ch.guild_id,LINKED_REPORT_USER])).results?.[0];
 if(!link||!Number.isSafeInteger(link.account)||link.account<=0)return 'linked_account_missing';
 // Share the exact claim key with the Worker to prevent duplicate delivery.
 const receipt={state:'claimed',at:now};
 const claim=await query('INSERT OR IGNORE INTO monitor_state(key,value) VALUES(?,?)',[key,JSON.stringify(receipt)]);
 if(claim.meta?.changes!==1)return 'already_claimed';
 const content=followup?FOLLOWUP_BODY:'<@'+LINKED_REPORT_USER+'>\n'+LINKED_LAUNCH_BODY;
 try{
  const res=await call(channelUrl+'/messages',{method:'POST',headers:discordHeaders,body:JSON.stringify({content,allowed_mentions:followup?{parse:[]}:{parse:[],users:[LINKED_REPORT_USER]}})});
  receipt.httpStatus=res.status;
  if(res.ok){
   const msg=await res.json();
   if(msg.channel_id===VDK_RESCUE_CHANNEL&&msg.content===content&&/^\d{15,22}$/.test(msg.id??'')){receipt.state='posted';receipt.messageId=msg.id;}
   else receipt.state='unknown';
  }else receipt.state=res.status>=400&&res.status<500?'rejected':'unknown';
 }catch{receipt.state='unknown';}
 await query('UPDATE monitor_state SET value=? WHERE key=?',[JSON.stringify(receipt),key]);
 return receipt.state;
}
if(process.argv[1]?.endsWith('recover-mahjong-rescue.mjs')){
 try{const state=await recover();console.log('MAHJONG_RESCUE_DELIVERY_STATE='+state);if(!['posted','existing_posted'].includes(state))process.exitCode=1;}
 catch(e){console.error('MAHJONG_RESCUE_RECOVERY_FAILED='+String(e.message).replace(/[^a-zA-Z0-9_]/g,'').slice(0,100));process.exitCode=1;}
}
