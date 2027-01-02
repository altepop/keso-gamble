import {joinVoiceChannel,entersState,VoiceConnectionStatus} from '@discordjs/voice';
import {PermissionFlagsBits} from 'discord.js';
const STEPS=['open','identify','udp','protocol','ready','resume','closed'];
/** Two short tries fit the command's 23-second reply limit; a healthy join takes one or two seconds. */
const TRIES=[11_000,9_000];
/** What the bot itself lacks in this channel, from Discord's own permission data. */
export function missingVoice(channel,me){
 const allowed=me?channel.permissionsFor?.(me):null;if(!allowed)return null;
 if(!allowed.has(PermissionFlagsBits.ViewChannel)||!allowed.has(PermissionFlagsBits.Connect))return '接続';
 return allowed.has(PermissionFlagsBits.Speak)?null:'発言';
}
/** Records how far the voice handshake got. Never the payloads: they carry session tokens. */
function trace(connection,trail){
 const seen=new WeakSet(),note=x=>{if(trail.length<24)trail.push(x);};
 connection.on('error',error=>note('error:'+(error?.code??error?.name??'unknown')));
 const watch=state=>{const net=state.networking;if(!net||seen.has(net))return;seen.add(net);
  net.on('stateChange',(a,b)=>{if(a.code!==b.code)note(STEPS[b.code]??b.code);});net.on('close',code=>note('close:'+code));};
 connection.on('stateChange',(a,b)=>{if(a.status!==b.status)note(b.status);watch(b);});watch(connection.state);
}
/** Joins the channel, starting over once with a fresh session when the audio link does not come up. */
export async function joinVoice(guild,channel,{join=joinVoiceChannel,wait=entersState,tries=TRIES,log=console.warn}={}){
 const missing=missingVoice(channel,guild.members?.me);
 if(missing)throw Error('BotにこのVCの「'+missing+'」権限がない。サーバー設定を確認してほしい。');
 for(const [i,ms] of tries.entries()){
  const trail=[],connection=join({guildId:guild.id,channelId:channel.id,adapterCreator:guild.voiceAdapterCreator,selfDeaf:true,selfMute:false});
  trace(connection,trail);
  try{await wait(connection,VoiceConnectionStatus.Ready,ms);if(i)log('music_voice_join_recovered '+JSON.stringify({attempt:i+1}));return connection;}
  catch{log('music_voice_join_failed '+JSON.stringify({attempt:i+1,region:channel.rtcRegion??'auto',trail:trail.join('>')}));
   if(connection.state.status!==VoiceConnectionStatus.Destroyed)connection.destroy();}
 }
 throw Error('VCには入れたが、Discordの音声サーバーとつながらなかった。少し待ってもう一度試してほしい。');
}
