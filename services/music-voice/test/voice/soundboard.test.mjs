import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import ffmpeg from 'ffmpeg-static';
import {ChannelType} from 'discord.js';
import {createAudioPlayer,createAudioResource,AudioPlayerStatus,entersState,NoSubscriberBehavior} from '@discordjs/voice';
import soundboard from '../../soundboard.json' with {type:'json'};
import {MusicController,SOUND_GAP_MS,SOUND_MAX_MS} from '../../player.mjs';
import {MusicQueue} from '../../queue.mjs';
const guildId='100000000000000100',userId='100000000000000101',bot='100000000000000201';
const at=file=>fileURLToPath(new URL('../../../../'+file,import.meta.url));
/** A ready voice connection that counts the audio packets of the player it is subscribed to. */
function connection(){
 const c={state:{status:'ready'},packets:0,player:null,subscription:null,
  subscribe(player){if(c.player!==player){c.subscription?.unsubscribe();c.player=player;c.subscription=player.subscribe(c);}return c.subscription;},
  onSubscriptionRemoved(s){if(c.subscription===s){c.subscription=null;c.player=null;}},
  prepareAudioPacket(){c.packets++;},dispatchAudio(){return true;},setSpeaking(){},destroy(){c.state={status:'destroyed'};}};
 return c;
}
function setup({channelId='c1',inRoom='c1'}={}){
 const states=new Map([[userId,{id:userId,channelId,channel:channelId?{id:channelId,type:ChannelType.GuildVoice}:null}]]);
 const guild={id:guildId,voiceStates:{cache:states}};
 const controller=new MusicController({guilds:{cache:new Map([[guildId,guild]])},isReady:()=>true,user:{id:bot}});
 const makeRoom=()=>{
  const player=createAudioPlayer({behaviors:{noSubscriber:NoSubscriberBehavior.Pause}}),link=connection();link.subscribe(player);
  const room={guildId,channelId:inRoom,connection:link,player,queue:new MusicQueue(),closed:false,emptyTimer:null,idleTimer:null,autoPaused:false};
  controller.rooms.set(guildId,room);return room;
 };
 return {controller,makeRoom};
}
test('every sound exists, decodes, and is short enough to be heard to its end',{timeout:60_000},()=>{
 assert.ok(soundboard.length>0);
 for(const s of soundboard){
  assert.match(s.id,/^[a-z0-9-]{1,30}$/);assert.ok(existsSync(at(s.file)),s.file);
  const pcm=spawnSync(ffmpeg,['-v','error','-i',at(s.file),'-f','s16le','-ar','48000','-ac','2','-'],{maxBuffer:64e6}).stdout;
  assert.ok(pcm.length>0&&pcm.length/192_000<SOUND_MAX_MS/1000,s.id+' '+pcm.length/192_000);
 }
});
test('a sound answers when it starts, holds the song, and gives it back; the next one waits',{timeout:20_000},async()=>{
 const {controller,makeRoom}=setup(),room=makeRoom();
 room.queue.current={track:{id:'x',title:'x'},requester:userId};
 room.player.play(createAudioResource(at('audio/fanfare-super.1596f43f.mp3'),{inlineVolume:true}));
 await entersState(room.player,AudioPlayerStatus.Playing,8000);
 const began=Date.now();
 assert.deepEqual(await controller.playSound({guildId,userId,sound:'reel-stop'}),{played:true});
 assert.equal(room.player.state.status,AudioPlayerStatus.Paused,'the song is held');assert.notEqual(room.connection.player,room.player);
 const again=await controller.playSound({guildId,userId,sound:'win'});
 assert.equal(again.reason,'too_soon');assert.ok(again.waitSec>0&&again.waitSec<=SOUND_GAP_MS/1000);
 assert.ok(Date.now()-began>400,'answered after the first sound ended');
 assert.equal(room.connection.player,room.player);assert.equal(room.player.state.status,AudioPlayerStatus.Playing,'the song goes on');
 assert.ok(room.connection.packets>10);
 controller.destroy(room);
});
test('with no song the bot joins, plays, and leaves later by itself; a paused song stays paused',{timeout:20_000},async()=>{
 const {controller,makeRoom}=setup();let joined=0;
 controller.connect=async()=>{joined++;return makeRoom();};
 assert.deepEqual(await controller.playSound({guildId,userId,sound:'reel-stop'}),{played:true});
 await controller.locked(guildId,async()=>{});
 const room=controller.session(guildId);assert.equal(joined,1);assert.ok(room.idleTimer,'leaves when nothing follows');
 room.queue.current={track:{id:'x',title:'x'},requester:userId};
 room.player.play(createAudioResource(at('audio/win.344c2973.mp3')));await entersState(room.player,AudioPlayerStatus.Playing,8000);room.player.pause(true);
 controller.lastSoundAt.clear();
 assert.equal((await controller.playSound({guildId,userId,sound:'reel-stop'})).played,true);await controller.locked(guildId,async()=>{});
 assert.equal(room.player.state.status,AudioPlayerStatus.Paused);
 controller.destroy(room);
});
test('refusals say why and never count as a sound',async()=>{
 const none=setup({channelId:null});assert.equal((await none.controller.playSound({guildId,userId,sound:'win'})).reason,'not_in_voice');
 const far=setup({channelId:'c2'});const room=far.makeRoom();assert.equal((await far.controller.playSound({guildId,userId,sound:'win'})).reason,'other_voice');
 assert.equal((await far.controller.playSound({guildId,userId,sound:'nope'})).reason,'unknown_sound');far.controller.destroy(room);
 const cut=setup();cut.controller.connect=async()=>{throw Error('no');};
 assert.equal((await cut.controller.playSound({guildId,userId,sound:'win'})).reason,'connect_failed');
 assert.equal(cut.controller.lastSoundAt.size,0);
});
