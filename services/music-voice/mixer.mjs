import {spawn} from 'node:child_process';
import {Readable} from 'node:stream';
import ffmpegStatic from 'ffmpeg-static';
import OpusScript from 'opusscript';
import {StreamType,createAudioResource} from '@discordjs/voice';
// One song and, on top of it, one soundboard sound, as Opus packets. Pausing the song and switching to a second player made a
// press depend on starting ffmpeg on a 0.15-CPU server while listeners waited; here the sound is already decoded and is
// added to the song's own packets, so nothing about the song's playback changes.
const RATE=48_000,CHANNELS=2,SAMPLES=RATE/50;
export const FRAME_BYTES=SAMPLES*CHANNELS*2;
const FFMPEG=()=>ffmpegStatic||'ffmpeg';
const pcmArgs=path=>['-analyzeduration','0','-loglevel','0','-i',path,'-f','s16le','-ar',String(RATE),'-ac',String(CHANNELS),'pipe:1'];
/** A whole short file as raw samples. `maxMs` bounds the memory of a file that is too long. */
export function decodeSound(path,maxMs){
 return new Promise((resolve,reject)=>{
  const child=spawn(FFMPEG(),['-t',String(maxMs/1000),...pcmArgs(path)],{stdio:['ignore','pipe','ignore'],windowsHide:true}),parts=[];
  child.stdout.on('data',part=>parts.push(part));
  child.once('error',reject);
  child.once('close',()=>{const pcm=Buffer.concat(parts);pcm.length>=4?resolve(pcm):reject(Error('sound_undecodable'));});
 });
}
/** The sound that is on top right now, if any. It belongs to the room, so it survives a change of song. */
export class Overlay {
 current=null;
 /** Resolves true when the first samples are really mixed in, false if nothing asked for them within `waitMs`. */
 start(pcm,gain,waitMs=3000){
  this.stop();
  return new Promise(resolve=>{
   const sound={pcm,gain,offset:0,begun:null};
   const timer=setTimeout(()=>{if(this.current===sound)this.current=null;resolve(false);},waitMs);
   sound.begun=heard=>{clearTimeout(timer);sound.begun=null;resolve(heard);};
   this.current=sound;
  });
 }
 stop(){const sound=this.current;this.current=null;sound?.begun?.(false);}
 get active(){return this.current!==null;}
 /** Adds the next 20 ms to `out` (32-bit sums, so nothing wraps around). */
 addTo(out){
  const sound=this.current;if(!sound)return;
  sound.begun?.(true);
  const {pcm,gain}=sound,left=Math.min(out.length,Math.floor((pcm.length-sound.offset)/2));
  for(let i=0;i<left;i++)out[i]+=pcm.readInt16LE(sound.offset+i*2)*gain;
  sound.offset+=left*2;
  if(sound.offset+1>=pcm.length&&this.current===sound)this.current=null;
 }
}
/** The song is this much quieter while a sound is on top; the change takes 0.2 s so it does not click. */
const DUCK=0.45,STEP=(1-DUCK)/(RATE*0.2);
class MixedStream extends Readable {
 constructor({path=null,volume,overlay}){
  super({objectMode:true,highWaterMark:3}); // 60 ms: a sound is heard at once, and a short stall is still covered
  this.volume=volume;this.overlay=overlay;this.duck=1;this.wanted=false;this.songEnded=!path;
  this.sum=new Float64Array(SAMPLES*CHANNELS);this.frame=Buffer.alloc(FRAME_BYTES);
  this.encoder=new OpusScript(RATE,CHANNELS,OpusScript.Application.AUDIO);
  if(path){
   this.child=spawn(FFMPEG(),pcmArgs(path),{stdio:['ignore','pipe','ignore'],windowsHide:true});
   this.child.once('error',error=>this.destroy(error));
   this.song=this.child.stdout;
   this.song.on('error',()=>{});
   this.song.on('readable',()=>this.produce());
   this.song.once('end',()=>{this.songEnded=true;this.produce();});
  }
 }
 _read(){this.wanted=true;this.produce();}
 produce(){
  if(!this.wanted||this.destroyed)return;
  let song=null;
  if(!this.songEnded){
   song=this.song.read(FRAME_BYTES);
   if(!song)return; // 'readable' or 'end' comes back here
  }else if(this.song||!this.overlay.active){this.wanted=false;this.push(null);return;}
  const {sum}=this;sum.fill(0);
  if(song){
   const volume=this.volume(),target=this.overlay.active?DUCK:1,samples=Math.floor(song.length/2);
   for(let i=0;i<samples;i+=CHANNELS){
    if(this.duck<target)this.duck=Math.min(target,this.duck+STEP);else if(this.duck>target)this.duck=Math.max(target,this.duck-STEP);
    const gain=volume*this.duck;
    for(let c=0;c<CHANNELS&&i+c<samples;c++)sum[i+c]=song.readInt16LE((i+c)*2)*gain;
   }
  }
  this.overlay.addTo(sum);
  for(let i=0;i<sum.length;i++)this.frame.writeInt16LE(Math.max(-32768,Math.min(32767,Math.round(sum[i]))),i*2);
  this.wanted=false;
  this.push(Buffer.from(this.encoder.encode(this.frame,SAMPLES)));
 }
 _destroy(error,done){
  this.child?.kill('SIGKILL');this.song?.destroy();
  if(this.encoder){this.encoder.delete();this.encoder=null;}
  done(error);
 }
}
/** `volume` is asked for every packet, so a change is heard at once. Without `path`: only the sound, until it ends. */
export const mixedResource=options=>createAudioResource(new MixedStream(options),{inputType:StreamType.Opus});
