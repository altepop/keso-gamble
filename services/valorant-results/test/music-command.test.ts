import test from 'node:test';
import assert from 'node:assert/strict';
import {MUSIC_COMMAND,MUSIC_TRACKS,musicChoices,MUSIC_BUTTON,parseMusic,runMusic,runMusicDetails,musicPanel,musicControls} from '../src/music-command.ts';
import discord from '../discord-config.json' with {type:'json'};
const guild='100000000000000100',user='100000000000000101',id='100000000000000102';
const config={MUSIC_VOICE_URL:'https://keso-music.onrender.com',
 MUSIC_BRIDGE_TOKEN:'z'.repeat(64)};
const command=(name:string,value?:string|number)=>({
 id,guild_id:guild,member:{user:{id}},data:{name:'music',options:[{name,type:1,
  options:value===undefined?[]:[{name:name==='play'?'song':name==='volume'?'percent':'mode',type:3,value}]}]},
});
test('/music offers twenty-nine authorized tracks including makekowa and yuzuan with controls',()=>{
 assert.equal(MUSIC_COMMAND.options.length,13);
 const choices=MUSIC_TRACKS.map(t=>({name:t.title,value:t.id}));
 assert.equal(choices.length,29);
 assert.equal(new Set(choices.map(x=>x.value)).size,29);
 assert.ok(choices.some(x=>x.value==='makekowa'&&x.name==='負け怖'));
 assert.ok(choices.some(x=>x.value==='yuzuan'&&x.name==='ゆず庵⁉️'));
 assert.ok(choices.some(x=>x.value==='arimasuka'&&x.name==='アリマスカ・アポフェニア'));
 assert.ok(choices.every(x=>x.name.length<=100&&x.value.length<=100));
 assert.match('ms:skip',MUSIC_BUTTON);
 assert.equal(musicControls()[0].components.length,5);
 assert.equal(musicControls().length,2);
 assert.equal(musicControls()[1].components.length,4);
 assert.equal(parseMusic(command('radio')).action,'radio');
 assert.equal(parseMusic(command('all')).action,'all');
 assert.equal(parseMusic(command('shuffle')).action,'shuffle');
 assert.equal(parseMusic(command('panel')).action,'panel');
 assert.equal(parseMusic({id,guild_id:guild,member:{user:{id:user}},data:{custom_id:'ms:radio'}}).action,'radio');
 assert.deepEqual(parseMusic(command('play','mou')).track,'mou');
 assert.deepEqual(parseMusic(command('play','makekowa')).track,'makekowa');
 assert.deepEqual(parseMusic(command('play','yuzuan')).track,'yuzuan');
 assert.ok(choices.some(x=>x.value==='diamond'&&x.name==='正真正銘ダイヤモンド'));
  assert.ok(choices.some(x=>x.value==='iiwake'&&x.name==='言い訳は聞きたくない'));
  assert.deepEqual(parseMusic(command('play','arimasuka')).track,'arimasuka');
  assert.deepEqual(parseMusic(command('play','diamond')).track,'diamond');
  assert.deepEqual(parseMusic(command('play','iiwake')).track,'iiwake');
  assert.ok(choices.some(x=>x.value==='iwa'&&x.name==='岩に謝れ‼️'));
  assert.deepEqual(parseMusic(command('play','iwa')).track,'iwa');
  for(const [id,title] of [['kiitenai','聞いてない！'],['majika','まじか、それやれないか'],['kometen','コメ天'],['meshiuma','メシウマ'],['motodaiya','元ダイヤ'],['tokinoirodori','季乃彩'],['ichigeki','一撃丁半'],['gobyo','5秒の鬼神'],['escalation','エスカレーション'],['fujimura','FUJIMU RAP'],['kunigamae','聖杯'],['uobei','YAOBEI'],['metsubo','限界集落交響曲 第一番 ニ短調「滅亡」'],['kesoarena','KESO ARENA'],['gulliver','ガリバア（誠にまずい！）']]){
   assert.ok(choices.some(x=>x.value===id&&x.name===title));
   assert.equal(parseMusic(command('play',id)).track,id);
  }
 assert.equal(parseMusic({id,guild_id:guild,member:{user:{id:user}},data:{custom_id:'ms:pause'}}).action,'pause');
 assert.throws(()=>parseMusic(command('play','youtube:abc')),/曲/);
 assert.throws(()=>parseMusic(command('volume',200)),/音量/);
 assert.throws(()=>parseMusic(command('loop','unknown')),/リピート/);
});
test('unconfigured service is safely disabled with no network activity',async()=>{
 let calls=0;const request=async()=>{calls++;throw Error('must not run');};
 const message=await runMusic({},command('play','mou'),request as typeof fetch);
 assert.match(message,/接続されていない/);assert.equal(calls,0);
});
test('sleeping server only receives health checks; command cannot accidentally enqueue',async()=>{
 const calls:string[]=[];
 const request=async(url:RequestInfo|URL)=>{
  calls.push(String(url));
  return Response.json({status:'starting'});
 };
 const message=await runMusic(config,command('play','mou'),request as typeof fetch);
 assert.match(message,/起動中/);
 assert.equal(calls.length,1);assert.match(calls[0],/health$/);
});
test('verified ready server gets exactly one authenticated command',async()=>{
 const calls:Array<{url:string;init?:RequestInit}>=[];
 const request=async(url:RequestInfo|URL,init?:RequestInit)=>{
  calls.push({url:String(url),init});
  return String(url).endsWith('/health')?Response.json({status:'ready'}):
   Response.json({ok:true,message:'🎵 もう一周 を再生する。'});
 };
 const message=await runMusic(config,command('play','mou'),request as typeof fetch);
 assert.match(message,/再生する/);
 assert.equal(calls.length,2);
 assert.equal(calls[1].init?.method,'POST');
 assert.equal(new Headers(calls[1].init?.headers).get('Authorization'),'Bearer '+'z'.repeat(64));
 assert.deepEqual(JSON.parse(String(calls[1].init?.body)),{
  guildId:guild,userId:id,requestId:id,applicationId:discord.applicationId,action:'play',track:'mou'});
});
test('non-HTTPS or non-allowlisted control servers cannot receive secrets',async()=>{
 let calls=0;
 const message=await runMusic({...config,MUSIC_VOICE_URL:'http://127.0.0.1:10000'},
  command('skip'),(async()=>{calls++;return Response.json({status:'ready'});}) as typeof fetch);
 assert.match(message,/接続設定/);assert.equal(calls,0);
});

test('radio embeds show current song, duration, queue and both control rows',async()=>{
 const request=async(url:RequestInfo|URL)=>String(url).endsWith('/health')?
  Response.json({status:'ready'}):Response.json({ok:true,message:'📻 KESO RADIOを開始した。',
   view:{current:{id:'mou',title:'もう一周',durationSec:232},
    queue:[{id:'gosa',title:'誤差の女王',durationSec:208}],
    elapsedSec:51,volume:20,paused:false,loop:'off',mode:'radio',cycle:1}});
 const reply=await runMusicDetails(config,command('radio'),request as typeof fetch);
 assert.equal(reply.view?.mode,'radio');
 const card=musicPanel(reply);
 assert.equal(card.components.length,2);
 assert.match(JSON.stringify(card.embeds),/00:51 \/ 03:52/);
 assert.match(JSON.stringify(card.embeds),/誤差の女王/);
 assert.match(JSON.stringify(card.embeds),/KESO RADIO/);
 assert.equal(card.components[1].components[1].custom_id,'ms:radio');
});
test('missing or failed bridge produces no player buttons',()=>{
 assert.equal(musicPanel({message:'接続中'}).components.length,0);
 assert.equal(musicPanel({message:'VCが見つからない'}).embeds.length,0);
});
test('/uo is its own command: one hidden song, no panel, and never a /music choice',async()=>{
 const uo={id,guild_id:guild,member:{user:{id}},data:{name:'uo'}};
 assert.equal(parseMusic(uo).action,'uo');
 assert.ok(!JSON.stringify(MUSIC_COMMAND).includes('うお'));
 assert.throws(()=>parseMusic(command('play','uo')),/曲/);
 assert.throws(()=>parseMusic(command('uo')),/不正/);
 let sent:Record<string,unknown>={};
 const request=async(url:RequestInfo|URL,init?:RequestInit)=>{
  if(String(url).endsWith('/health'))return Response.json({status:'ready'});
  sent=JSON.parse(String(init?.body));
  return Response.json({ok:true,message:'🐟 うおうおうお',view:{current:null,queue:[],elapsedSec:0,volume:20,paused:false,loop:'off',mode:'manual'}});
 };
 const card=musicPanel(await runMusicDetails(config,uo,request as typeof fetch));
 assert.equal(sent.action,'uo');assert.deepEqual([card.content,card.components.length,card.embeds.length],['🐟 うおうおうお',0,0]);
});
test('the song field lists the newest 25, finds every song by its title, and takes a title typed out in full',()=>{
 const ask=(value:string)=>musicChoices(command('play',value));
 const first=ask('');assert.equal(first.length,25);assert.deepEqual(first.slice(0,3).map(x=>x.value),['kesoarena','gulliver','metsubo']);
 for(const t of MUSIC_TRACKS){
  assert.ok(ask(t.title).some(x=>x.value===t.id&&x.name===t.title),t.title);
  assert.equal(parseMusic(command('play',t.title)).track,t.id);
 }
 assert.deepEqual(ask('yaobei').map(x=>x.value),['uobei']);assert.deepEqual(ask('ＹＡＯ').map(x=>x.value),['uobei']);
 assert.deepEqual(ask('滅亡').map(x=>x.value),['metsubo']);assert.deepEqual(ask('えすかれ').map(x=>x.value),['escalation']);
 assert.equal(parseMusic(command('play','ガリバー')).track,'gulliver');
 assert.deepEqual(ask('ガリバー').map(x=>x.value),['gulliver']);
 assert.deepEqual(ask('がりばあ').map(x=>x.value),['gulliver']);
 assert.deepEqual(ask('そんな曲はない'),[]);
 for(const wrong of ['そんな曲はない','限界集落','','！'])assert.throws(()=>parseMusic(command('play',wrong)),/見つからない/);
 const song=MUSIC_COMMAND.options[0].options[0];assert.equal(song.autocomplete,true);assert.ok(!('choices' in song),'Discord refuses both together');
});
