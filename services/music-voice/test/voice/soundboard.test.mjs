import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import OpusScript from 'opusscript';
import {fileURLToPath} from 'node:url';
import ffmpeg from 'ffmpeg-static';
import {ChannelType} from 'discord.js';
import {createAudioPlayer,AudioPlayerStatus,entersState,NoSubscriberBehavior} from '@discordjs/voice';
import soundboard from '../../soundboard.json' with {type:'json'};
import {MusicController,SOUND_GAP_MS,SOUND_MAX_MS} from '../../player.mjs';
import {MusicQueue} from '../../queue.mjs';
import {Overlay} from '../../mixer.mjs';
const guildId='100000000000000100',userId='100000000000000101',bot='100000000000000201';
const at=file=>fileURLToPath(new URL('../../../../'+file,import.meta.url));
/** A ready voice connection that keeps the audio packets of the player it is subscribed to. */
function connection(){
 const c={state:{status:'ready'},packets:[],player:null,subscription:null,
  subscribe(player){if(c.player!==player){c.subscription?.unsubscribe();c.player=player;c.subscription=player.subscribe(c);}return c.subscription;},
  onSubscriptionRemoved(s){if(c.subscription===s){c.subscription=null;c.player=null;}},
  prepareAudioPacket(p){c.packets.push(p);},dispatchAudio(){return true;},setSpeaking(){},destroy(){c.state={status:'destroyed'};}};
 return c;
}
function setup({channelId='c1',inRoom='c1'}={}){
 const states=new Map([[userId,{id:userId,channelId,channel:channelId?{id:channelId,type:ChannelType.GuildVoice}:null}]]);
 const guild={id:guildId,voiceStates:{cache:states}};
 const controller=new MusicController({guilds:{cache:new Map([[guildId,guild]])},isReady:()=>true,user:{id:bot}});
 const makeRoom=()=>{
  const player=createAudioPlayer({behaviors:{noSubscriber:NoSubscriberBehavior.Pause}}),link=connection();link.subscribe(player);
  const room={guildId,channelId:inRoom,connection:link,player,queue:new MusicQueue(),overlay:new Overlay(),alone:null,closed:false,emptyTimer:null,idleTimer:null,autoPaused:false};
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
const loudest=packets=>{ // [index, peak] of every packet that is not silent
 const opus=new OpusScript(48000,2);try{return packets.map((p,i)=>{const pcm=Buffer.from(opus.decode(p,960));let peak=0;for(let n=0;n+1<pcm.length;n+=2)peak=Math.max(peak,Math.abs(pcm.readInt16LE(n)));return [i,peak];}).filter(x=>x[1]>200);}finally{opus.delete();}
};
const folder=mkdtempSync(join(tmpdir(),'se-'));test.after(()=>rmSync(folder,{recursive:true,force:true}));
const make=(name,source,seconds)=>{const file=join(folder,name);spawnSync(ffmpeg,['-v','error','-y','-f','lavfi','-i',source,'-t',String(seconds),file]);return file;};
test('a sound is mixed into the song: whole sound heard, song never held, next press waits, answer comes at once',{timeout:30_000},async()=>{
 const {controller,makeRoom}=setup(),room=makeRoom();
 const song={id:'x',title:'x',path:make('quiet.wav','anullsrc=r=48000:cl=stereo',12)};
 room.queue.current={track:song,requester:userId};controller.playTrack(room,song);
 await entersState(room.player,AudioPlayerStatus.Playing,8000);await controller.warmSounds();
 const states=[];room.player.on('stateChange',(_,next)=>states.push(next.status));
 const from=room.connection.packets.length,began=Date.now();
 assert.deepEqual(await controller.playSound({guildId,userId,sound:'win'}),{played:true});
 assert.ok(Date.now()-began<500,'answered when it began, not when it ended');
 assert.equal(room.connection.player,room.player);
 const again=await controller.playSound({guildId,userId,sound:'coins'});
 assert.equal(again.reason,'too_soon');assert.ok(again.waitSec>0&&again.waitSec<=SOUND_GAP_MS/1000);
 await new Promise(r=>setTimeout(r,2600));
 const heard=loudest(room.connection.packets.slice(from)),span=(heard.at(-1)[0]-heard[0][0])*.02;
 assert.ok(heard[0][0]*.02<.4,'begins at once: '+heard[0][0]);assert.ok(span>1.1&&span<1.9,'the 1.75 s sound is whole: '+span);
 assert.deepEqual(states,[],'the song was never paused or stopped');assert.equal(room.player.state.status,AudioPlayerStatus.Playing);
 assert.equal(room.overlay.active,false);controller.destroy(room);
});
test('a song plays to its end, follows the volume at once, and a sound goes on over the change of song',{timeout:30_000},async()=>{
 const {controller,makeRoom}=setup(),room=makeRoom(),tone=make('tone.wav','sine=frequency=440:sample_rate=48000',2);
 const quiet=make('quiet2.wav','anullsrc=r=48000:cl=stereo',4);
 room.queue.add({id:'a',title:'a',path:tone},userId);room.queue.add({id:'b',title:'b',path:quiet},userId);
 room.player.on(AudioPlayerStatus.Idle,()=>{if(!room.closed)controller.advance(room);});
 room.queue.setVolume(100);controller.advance(room);await entersState(room.player,AudioPlayerStatus.Playing,8000);
 await new Promise(r=>setTimeout(r,600));const loud=loudest(room.connection.packets.slice(-10));
 room.queue.setVolume(20);await new Promise(r=>setTimeout(r,500));const soft=loudest(room.connection.packets.slice(-10));
 assert.ok(loud[5][1]>soft[5][1]*3,'100% → 20% while playing');
 await controller.playSound({guildId,userId,sound:'coins'});await new Promise(r=>setTimeout(r,2200));
 assert.equal(room.queue.current.track.id,'b','the first song ended by itself');
 assert.ok(loudest(room.connection.packets.slice(-40)).length>10,'the sound is still heard over the next, silent song');
 controller.destroy(room);
});
test('with no song the bot joins, plays, and leaves later by itself; a paused song stays paused',{timeout:30_000},async()=>{
 const {controller,makeRoom}=setup();let joined=0;
 controller.connect=async()=>{joined++;return makeRoom();};
 assert.deepEqual(await controller.playSound({guildId,userId,sound:'reel-stop'}),{played:true});
 const room=controller.session(guildId);await new Promise(r=>setTimeout(r,1500));
 assert.equal(joined,1);assert.ok(loudest(room.connection.packets).length>5);assert.equal(room.connection.player,room.player);
 assert.ok(room.idleTimer,'leaves when nothing follows');
 const song={id:'x',title:'x',path:at('audio/fanfare-mega.0af33ed7.mp3')};
 room.queue.current={track:song,requester:userId};controller.playTrack(room,song);await entersState(room.player,AudioPlayerStatus.Playing,8000);room.player.pause(true);
 controller.lastSoundAt.clear();
 assert.equal((await controller.playSound({guildId,userId,sound:'coins'})).played,true);assert.notEqual(room.connection.player,room.player);
 room.alone();assert.equal(room.connection.player,room.player);assert.equal(room.player.state.status,AudioPlayerStatus.Paused);
 controller.destroy(room);
});
test('samples are added without wrapping around, and a sound nobody plays reports false',async()=>{
 const pcm=Buffer.alloc(8);[30000,-30000,100,-100].forEach((v,i)=>pcm.writeInt16LE(v,i*2));
 const overlay=new Overlay(),begun=overlay.start(pcm,1),out=new Float64Array([10000,-10000,1,1,5,5]);
 overlay.addTo(out);assert.deepEqual([...out],[40000,-40000,101,-99,5,5]);assert.equal(await begun,true);assert.equal(overlay.active,false);
 assert.equal(await overlay.start(pcm,1,20),false);assert.equal(overlay.active,false);
});
test('refusals say why and never count as a sound',async()=>{
 const none=setup({channelId:null});assert.equal((await none.controller.playSound({guildId,userId,sound:'win'})).reason,'not_in_voice');
 const far=setup({channelId:'c2'});const room=far.makeRoom();assert.equal((await far.controller.playSound({guildId,userId,sound:'win'})).reason,'other_voice');
 assert.equal((await far.controller.playSound({guildId,userId,sound:'nope'})).reason,'unknown_sound');far.controller.destroy(room);
 const cut=setup();cut.controller.connect=async()=>{throw Error('no');};
 assert.equal((await cut.controller.playSound({guildId,userId,sound:'win'})).reason,'connect_failed');
 assert.equal(cut.controller.lastSoundAt.size,0);
});
