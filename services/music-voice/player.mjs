import {existsSync} from 'node:fs';
import {Readable} from 'node:stream';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {joinVoiceChannel,createAudioPlayer,createAudioResource,AudioPlayerStatus,
 NoSubscriberBehavior,entersState,VoiceConnectionStatus,StreamType} from '@discordjs/voice';
import ffmpegStatic from 'ffmpeg-static';
import {ChannelType} from 'discord.js';
import catalog from './catalog.json' with {type:'json'};
import hiddenCatalog from './hidden.json' with {type:'json'};
import soundboard from './soundboard.json' with {type:'json'};
import {MusicQueue} from './queue.mjs';
import {duelCuePcm,validDuelCue} from './duel-cue.mjs';
import {Overlay,decodeSound,mixedResource} from './mixer.mjs';

if(ffmpegStatic)process.env.FFMPEG_PATH=ffmpegStatic;
function durationSec(path){
  if(!ffmpegStatic)return null;
  try{
    const result=spawnSync(ffmpegStatic,['-hide_banner','-i',path],{encoding:'utf8',timeout:3000,maxBuffer:262144});
    const match=/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(result.stderr??'');
    return match?Math.round(Number(match[1])*3600+Number(match[2])*60+Number(match[3])):null;
  }catch{return null;}
}
const tracks=new Map(catalog.map(t=>{
  const path=fileURLToPath(new URL('../../music/assets/'+encodeURIComponent(t.file),import.meta.url));
  return [t.id,{...t,path,durationSec:durationSec(path)}];
}));
// Songs with their own command only: never in /music, radio, all, or the Activity player.
const hidden=new Map(hiddenCatalog.map(t=>{
  const path=fileURLToPath(new URL('./'+t.file,import.meta.url));
  return [t.id,{...t,path,hidden:true,durationSec:durationSec(path)}];
}));
// The soundboard (/se). `file` is relative to the repository root.
const sounds=new Map(soundboard.map(s=>[s.id,{...s,path:fileURLToPath(new URL('../../'+s.file,import.meta.url))}]));
/** One sound for the whole server in this time, and no sound is longer than SOUND_MAX_MS. */
export const SOUND_GAP_MS=10_000,SOUND_MAX_MS=5_500;
// A little louder than the song under it; /music volume moves both.
const soundLoudness=(queue,sound)=>Math.min(1,queue.volume/100*1.5*(sound.gain??1));
const loudness=queue=>queue.volume/100*(queue.current?.track.gain??1);
const pretty=s=>String(s??'').slice(0,150);
const VOICE_READY_MS=20_000;
// The server has 0.15 CPU: a stall of up to a second is waited out. The default (0.1 s) ends the song instead.
const PLAYER_BEHAVIORS={noSubscriber:NoSubscriberBehavior.Pause,maxMissedFrames:50};
const IDLE_DISCONNECT_MS=120_000;
const EMPTY_VOICE_MS=90_000;

export class MusicController {
 constructor(client,{checkpoint=async()=>{}}={}){
  this.client=client;this.rooms=new Map();this.locks=new Map();
  this.checkpoint=checkpoint;this.lastSoundAt=new Map();this.decoded=new Map();
 }
 async locked(guild,handler){
  const previous=this.locks.get(guild)??Promise.resolve();
  const work=previous.catch(()=>{}).then(handler);
  this.locks.set(guild,work);try{return await work;}finally{if(this.locks.get(guild)===work)this.locks.delete(guild);}
 }
 session(guild){return this.rooms.get(guild)??null;}

 /** Optional post-commit duel cue sent into an ALREADY connected music VC.
  * Never joins an unrelated channel, changes the playlist, or grants KP.
  * A 400ms chime temporarily pauses the music player and restores its place.
  */
 async playDuelCue({guildId,kind,matchId,version}){
  if(!/^\d{15,22}$/.test(guildId??'')||!validDuelCue({kind,matchId,version}))
   throw Error('invalid_duel_cue');
  return this.locked(guildId,async()=>{
   const room=this.session(guildId);
   if(!room||room.closed)return {played:false,reason:'no_connected_voice_channel'};
   const guild=this.client.guilds.cache.get(guildId);
   if(!guild||!this.client.isReady())return {played:false,reason:'bot_unavailable'};
   const humans=[...guild.voiceStates.cache.values()].some(v=>
    v.channelId===room.channelId&&v.id!==this.client.user?.id&&!v.member?.user?.bot);
   if(!humans)return {played:false,reason:'empty_voice_channel'};
   const now=Date.now();
   if(now-(room.lastDuelCueAt??0)<5_000)return {played:false,reason:'cue_rate_limited'};
   room.lastDuelCueAt=now;
   const playing=room.player.state.status===AudioPlayerStatus.Playing;
   const chime=createAudioPlayer({behaviors:{noSubscriber:NoSubscriberBehavior.Pause}});
   let timer;
   try{
    if(playing)room.player.pause(true);
    const result=new Promise(resolve=>{
     chime.once(AudioPlayerStatus.Idle,()=>resolve('completed'));
     chime.once('error',()=>resolve('audio_error'));
     timer=setTimeout(()=>resolve('cue_timeout'),1500);timer.unref?.();
    });
    room.connection.subscribe(chime);
    chime.play(createAudioResource(Readable.from([duelCuePcm(kind)]),{inputType:StreamType.Raw}));
    const status=await result;
    return {played:status==='completed',reason:status};
   }finally{
    if(timer)clearTimeout(timer);
    chime.stop(true);
    // A simultaneous music leave/connection close must never reopen a room.
    if(!room.closed){
     try{room.connection.subscribe(room.player);if(playing)room.player.unpause();}
     catch{console.warn('duel_cue_music_restore_pending');}
    }
   }
  });
 }

 /** The samples of a sound, decoded once. A failed attempt is tried again by the next press. */
 soundPcm(found){
  let pcm=this.decoded.get(found.id);
  if(!pcm){pcm=decodeSound(found.path,SOUND_MAX_MS);this.decoded.set(found.id,pcm);pcm.catch(()=>{if(this.decoded.get(found.id)===pcm)this.decoded.delete(found.id);});}
  return pcm;
 }
 /** Decodes every sound ahead of time, one after the other, so that a press only has to mix. */
 async warmSounds(){
  for(const found of sounds.values())try{await this.soundPcm(found);}catch{console.warn('soundboard_decode_failed',{sound:found.id});}
 }
 /** Soundboard: joins the member's VC if the bot is in none, and mixes one short file on top of the song, which goes on.
  * Answers as soon as the sound is really playing: the Worker takes the KP only then. */
 async playSound({guildId,userId,sound}){
  if(!/^\d{15,22}$/.test(guildId??'')||!/^\d{15,22}$/.test(userId??''))return {played:false,reason:'invalid'};
  const found=sounds.get(String(sound));
  if(!found||!existsSync(found.path))return {played:false,reason:'unknown_sound'};
  const asked=Date.now();let state='none',result;
  try{result=await this.locked(guildId,()=>this.sound({guildId,userId,found},status=>{state=status;}));}
  catch(error){console.warn('soundboard_failed',{code:error?.code??error?.message??'audio'});result={played:false,reason:'audio_error'};}
  // No member or server: only what is needed to see why a press was silent.
  console.info('soundboard',{sound:found.id,played:result.played,reason:result.reason??null,song:state,ms:Date.now()-asked});
  return result;
 }
 async sound({guildId,userId,found},seen){
  const guild=this.client.guilds.cache.get(guildId);
  if(!guild||!this.client.isReady())return {played:false,reason:'bot_unavailable'};
  const channel=guild.voiceStates.cache.get(userId)?.channel;
  if(!channel||channel.type!==ChannelType.GuildVoice)return {played:false,reason:'not_in_voice'};
  let room=this.session(guildId);
  if(room&&room.channelId!==channel.id)return {played:false,reason:'other_voice'};
  const wait=(this.lastSoundAt.get(guildId)??-Infinity)+SOUND_GAP_MS-Date.now();
  if(wait>0)return {played:false,reason:'too_soon',waitSec:Math.ceil(wait/1000)};
  const pcm=await this.soundPcm(found);
  if(!room){try{room=await this.connect(guild,channel);}catch{return {played:false,reason:'connect_failed'};}}
  const {status}=room.player.state;seen(status);
  const gain=soundLoudness(room.queue,found);
  // A song that is just starting takes the sound with its first packet; a held or missing song leaves the connection free.
  const heard=status===AudioPlayerStatus.Playing||status===AudioPlayerStatus.Buffering
   ?room.overlay.start(pcm,gain):this.soundAlone(room,pcm,gain);
  if(!await heard)return {played:false,reason:'audio_error'};
  this.lastSoundAt.set(guildId,Date.now());
  return {played:true};
 }
 /** Nothing is playing: the sound gets a player of its own and the (held) song's player is put back when it ends. */
 soundAlone(room,pcm,gain){
  const overlay=new Overlay(),heard=overlay.start(pcm,gain);
  const voice=createAudioPlayer({behaviors:PLAYER_BEHAVIORS});
  let done=false;
  const finish=()=>{
   if(done)return;done=true;clearTimeout(timer);overlay.stop();voice.stop(true);
   if(room.alone===finish)room.alone=null;
   if(room.closed)return;
   try{room.connection.subscribe(room.player);}catch{console.warn('soundboard_music_restore_pending');}
   if(!room.queue.current&&!room.queue.upcoming.length)this.scheduleIdle(room);
  };
  const timer=setTimeout(finish,SOUND_MAX_MS+3000);timer.unref?.();
  room.alone?.();room.alone=finish;
  voice.once(AudioPlayerStatus.Idle,finish);voice.once('error',finish);
  this.cancelIdle(room);
  room.connection.subscribe(voice);
  voice.play(mixedResource({overlay,volume:()=>0}));
  return heard;
 }
 /** Every song goes through here. A sound that has the connection to itself gives it back first. */
 playTrack(room,track){
  room.alone?.();
  room.player.play(mixedResource({path:track.path,overlay:room.overlay,volume:()=>loudness(room.queue)}));
 }

 async request({guildId,userId,action,track,volume,loop}){
  if(!/^\d{15,22}$/.test(guildId)||!/^\d{15,22}$/.test(userId))throw Error('Discordユーザーを確認できない。');
  return this.locked(guildId,async()=>{
    const message=await this.execute({guildId,userId,action,track,volume,loop});
    await this.save(guildId);
    return {message,view:this.snapshot(guildId)};
  });
 }
 async execute({guildId,userId,action,track,volume,loop}){
  const guild=this.client.guilds.cache.get(guildId);
  if(!guild||!this.client.isReady())throw Error('音楽Botはまだ起動中だ。');
  const room=this.session(guildId);
  if(action==='queue'||action==='status'||action==='panel'){
   if(!room)return '🎵 再生中の音楽はない。/music play でVCに呼び出せる。';
   return this.description(room);
  }
  const state=guild.voiceStates.cache.get(userId);
  const channel=state?.channel;
  if(!channel||channel.type!==ChannelType.GuildVoice)
   throw Error('先に通常のボイスチャンネルに参加してほしい。');
  if(room && room.channelId!==channel.id)
   throw Error('別のVCで再生中だ。同じVCから操作してほしい。');
  if(action==='all'||action==='radio'){
   const album=[...tracks.values()];
   if(album.some(t=>!existsSync(t.path)))throw Error('音源ファイルが配置されていない。');
   const active=room??await this.connect(guild,channel);
   active.queue.loadPlaylist(album,userId,{radio:action==='radio'});
   this.cancelIdle(active);
   active.forceSkip=false;
   if(active.player.state.status!==AudioPlayerStatus.Idle){
     // Let the existing player emit its Idle event before starting the replacement.
     active.replacePending=true;
     active.player.stop(true);
   }else this.advance(active,{skip:true});
   return action==='radio'
     ?'📻 KESO RADIOを開始した。全曲を1回ずつ流し、順番を変えて繰り返す。'
     :'🎼 オリジナル全'+album.length+'曲を順番に再生する。';
  }
  if(action==='shuffle'){
   if(!room)throw Error('このVCで音楽は再生されていない。');
   const count=room.queue.shuffle();
   return count?'🔀 次の'+count+'曲を並び替えた。':'🔀 並び替えられる曲がまだない。';
  }
  if(action==='play'){
   const found=tracks.get(String(track));
   if(!found)throw Error('曲が見つからない。選択肢から選んでほしい。');
   if(!existsSync(found.path))throw Error('音源ファイルが配置されていない。');
   const active=room??await this.connect(guild,channel);
   const startsNow=!active.queue.current && active.player.state.status===AudioPlayerStatus.Idle;
   active.queue.add(found,userId);
   this.cancelIdle(active);
   if(startsNow)this.advance(active);
   return '🎵 '+pretty(found.title)+(startsNow?' を再生する。':' をキューに追加した。')
    +'\n'+this.description(active);
  }
  if(hidden.has(action)){
   const found=hidden.get(action);
   if(!existsSync(found.path))throw Error('音源ファイルが配置されていない。');
   const active=room??await this.connect(guild,channel);
   active.queue.cutIn(found,userId);
   this.cancelIdle(active);
   if(active.player.state.status!==AudioPlayerStatus.Idle){active.forceSkip=true;active.player.stop(true);}
   else this.advance(active,{skip:true});
   return '🐟 '+pretty(found.title);
  }
  if(!room)throw Error('このVCで音楽は再生されていない。');
  if(action==='pause'){
   if(!room.player.pause(true))throw Error('再生中の曲がない。');
   room.queue.paused=true;return '⏸ 一時停止した。';
  }
  if(action==='resume'){
   room.alone?.();
   if(!room.player.unpause())throw Error('一時停止中の曲がない。');
   room.queue.paused=false;return '▶️ 再開した。';
  }
  if(action==='skip'){
   if(!room.queue.current)throw Error('再生中の曲がない。');
   room.forceSkip=true;room.player.stop(true);return '⏭ 次の曲に進む。';
  }
  if(action==='stop'){
   room.queue.clear();room.forceSkip=true;room.player.stop(true);
   this.scheduleIdle(room);return '⏹ 再生とキューを停止した。2分後にVCを退出する。';
  }
  if(action==='leave'){
   room.queue.clear();room.player.stop(true);this.destroy(room);
   return '👋 VCから退出した。';
  }
  if(action==='volume'){
   room.queue.setVolume(Number(volume));
   return '🔊 音量を'+room.queue.volume+'%に変更した。';
  }
  if(action==='loop'){
   room.queue.setLoop(String(loop));
   return '🔁 リピート設定：'+(room.queue.loop==='one'?'1曲':room.queue.loop==='all'?'キュー全体':'オフ');
  }
  throw Error('未対応の音楽コマンドだ。');
 }
 async connect(guild,channel){
  const player=createAudioPlayer({behaviors:PLAYER_BEHAVIORS});
  const connection=joinVoiceChannel({guildId:guild.id,channelId:channel.id,
    adapterCreator:guild.voiceAdapterCreator,selfDeaf:true,selfMute:false});
  try{await entersState(connection,VoiceConnectionStatus.Ready,VOICE_READY_MS);}
  catch{connection.destroy();throw Error('VCに接続できなかった。接続・発言権限を確認してほしい。');}
  const room={guildId:guild.id,channelId:channel.id,connection,player,queue:new MusicQueue(),overlay:new Overlay(),alone:null,
    forceSkip:false,replacePending:false,idleTimer:null,emptyTimer:null,autoPaused:false,closed:false,recovering:false};
  connection.subscribe(player);
  player.on(AudioPlayerStatus.Idle,()=>{if(!room.closed){
    if(room.replacePending){
      room.replacePending=false;room.forceSkip=false;this.advance(room,{skip:true});return;
    }
    const skip=room.forceSkip;room.forceSkip=false;this.advance(room,{skip});
  }});
  player.on('error',error=>{console.warn('music_playback_error',{code:error?.code??'audio'});
    if(!room.closed)this.advance(room,{skip:true});
  });
  connection.on(VoiceConnectionStatus.Disconnected,()=>{if(!room.closed)void this.recover(room);});
  connection.on(VoiceConnectionStatus.Destroyed,()=>{if(!room.closed)void this.recover(room);});
  this.rooms.set(guild.id,room);return room;
 }
 // GuildVoiceStates intent supplies voice membership without privileged member/message intents.
 onVoiceStateUpdate(state){
  const room=this.session(state.guild.id);
  if(!room||room.closed)return;
  const listeners=[...state.guild.voiceStates.cache.values()].filter(v=>
   v.channelId===room.channelId && v.id!==this.client.user?.id && !v.member?.user?.bot).length;
  if(listeners>0){
   if(room.emptyTimer){clearTimeout(room.emptyTimer);room.emptyTimer=null;}
   if(room.autoPaused&&!room.queue.paused){room.player.unpause();room.autoPaused=false;}
   return;
  }
  if(room.emptyTimer)return;
  if(room.player.pause(true)&&!room.queue.paused)room.autoPaused=true;
  room.emptyTimer=setTimeout(()=>{room.emptyTimer=null;this.destroy(room);},EMPTY_VOICE_MS);
  room.emptyTimer.unref?.();
 }
 advance(room,{skip=false}={}){
  if(room.closed)return;
  const item=room.queue.next({skip});
  if(!item){this.scheduleIdle(room);void this.save(room.guildId);return;}
  this.cancelIdle(room);
  try{
   this.playTrack(room,item.track);
   void this.save(room.guildId);
  }catch{
   console.warn('music_resource_unavailable');
   this.advance(room,{skip:true});
  }
 }
 cancelIdle(room){if(room.idleTimer){clearTimeout(room.idleTimer);room.idleTimer=null;}}
 scheduleIdle(room){
  this.cancelIdle(room);
  room.idleTimer=setTimeout(()=>{if(!room.queue.current&&!room.queue.upcoming.length)this.destroy(room);},IDLE_DISCONNECT_MS);
  room.idleTimer.unref?.();
 }
 destroy(room,{preserve=false}={}){
  if(room.closed)return;
  room.closed=true;this.cancelIdle(room);room.alone?.();room.overlay?.stop();
  if(room.emptyTimer){clearTimeout(room.emptyTimer);room.emptyTimer=null;}
  if(this.rooms.get(room.guildId)===room)this.rooms.delete(room.guildId);
  try{room.player.stop(true);}catch{}
  try{room.connection.destroy();}catch{}
  if(!preserve){room.queue.clear();void this.save(room.guildId);}
 }
 async save(guildId){
  const room=this.session(guildId);
  const state=room?.queue.current||room?.queue.upcoming.length
    ?room.queue.serialize(room.channelId):null;
  try{await this.checkpoint(guildId,state);}
  catch{console.warn('music_state_checkpoint_failed');}
 }
 playCurrent(room){
  const item=room.queue.current;
  if(!item)return this.advance(room);
  try{
   this.playTrack(room,item.track);
   if(room.queue.paused)room.player.pause(true);
  }catch{console.warn('music_restore_resource_failed');this.advance(room,{skip:true});}
 }
 async restore(state){
  if(!state||typeof state.channelId!=='string'||typeof state.guildId!=='string'
    ||this.session(state.guildId))return false;
  const guild=this.client.guilds.cache.get(state.guildId);
  const channel=guild?.channels.cache.get(state.channelId);
  if(!guild||!channel||channel.type!==ChannelType.GuildVoice||!this.client.isReady())return false;
  const human=[...guild.voiceStates.cache.values()].some(v=>
    v.channelId===state.channelId&&v.id!==this.client.user?.id&&!v.member?.user?.bot);
  if(!human)return false;
  const queue=new MusicQueue();
  try{queue.restore(state,tracks);}catch{console.warn('music_state_restore_invalid');return false;}
  if(!queue.current&&!queue.upcoming.length)return false;
  const room=await this.connect(guild,channel);
  room.queue=queue;
  this.cancelIdle(room);
  if(queue.current)this.playCurrent(room);
  else this.advance(room);
  await this.save(guild.id);
  console.info('music_voice_queue_restored',{mode:queue.mode,waiting:queue.upcoming.length});
  return true;
 }
 async recover(room){
  if(room.closed||room.recovering)return;
  room.recovering=true;
  // Let Discord.js try its normal voice reconnect before replacing the session.
  try{
   await entersState(room.connection,VoiceConnectionStatus.Ready,8_000);
   room.recovering=false;return;
  }catch{ /* Reconnect from the sanitized in-memory snapshot. */ }
  const state={...room.queue.serialize(room.channelId),guildId:room.guildId};
  await this.save(room.guildId);
  this.destroy(room,{preserve:true});
  for(const delay of [1500,3500,7000]){
   await new Promise(resolve=>setTimeout(resolve,delay));
   try{if(await this.restore(state))return;}
   catch{console.warn('music_voice_reconnect_retry');}
  }
  console.warn('music_voice_reconnect_exhausted');
  // A saved remote snapshot is available on the next authenticated warm-up.
 }
 snapshot(guildId){
  const room=this.session(guildId);
  if(!room)return null;
  const view=room.queue.view();
  const elapsed=Number(room.player.state.resource?.playbackDuration??0);
  return {...view,elapsedSec:Math.max(0,Math.floor(elapsed/1000)),
    state:room.player.state.status};
 }
 description(room){
  const view=this.snapshot(room.guildId);
  const current=view.current?.title??'なし',waiting=view.queue.map((t,i)=>(i+1)+'. '+t.title).join(' / ');
  return '🎶 再生中：'+current+(view.paused?'（一時停止）':'')
   +'\n'+(view.mode==='radio'?'📻 KESO RADIO':view.mode==='all'?'🎼 全曲再生':'🎵 通常再生')
   +'\n📜 次：'+(waiting||'なし')+'\n🔊 '+view.volume+'%｜🔁 '+view.loop;
 }
 health(){return {ready:this.client.isReady(),active:this.rooms.size};}
}
