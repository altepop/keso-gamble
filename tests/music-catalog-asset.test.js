import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,statSync} from 'node:fs';
const audio=new URL('../music/assets/負け怖.mp3',import.meta.url);
const catalog=JSON.parse(readFileSync(new URL('../services/music-voice/catalog.json',import.meta.url),'utf8'));
const browser=readFileSync(new URL('../music/player.js',import.meta.url),'utf8');
const lyrics=readFileSync(new URL('../music/lyrics.js',import.meta.url),'utf8');
test('負け怖は無印のみ。音源・web/voiceカタログ・歌詞を照合',()=>{
 assert.deepEqual(catalog.filter(t=>t.id==='makekowa'),[{id:'makekowa',title:'負け怖',file:'負け怖.mp3'}]);
 assert.ok(browser.includes('id:"makekowa",title:"負け怖",src:"music/assets/負け怖.mp3"'));
 assert.ok(lyrics.includes('"makekowa":'));
 assert.ok(existsSync(audio),'music/assets/負け怖.mp3 が未配置。無印のみアップロードすること');
 assert.equal(statSync(audio).size,5287196,'サイズ不一致：A/B/2と取り違えていないか確認');
 assert.equal(createHash('sha256').update(readFileSync(audio)).digest('hex'),'3517347e0ea1ee0f8e9938cd8101a2f2b646afcf868e97494c93639ed2a2effa','SHA-256不一致：無印ではない音源を検出');
});

test('ゆず庵⁉️は採用録音版1曲のみをWeb・Voice・歌詞に同期する',()=>{
 const recording=new URL('../music/assets/ゆず庵.mp3',import.meta.url);
 assert.deepEqual(catalog.filter(t=>t.id==='yuzuan'),[{id:'yuzuan',title:'ゆず庵⁉️',file:'ゆず庵.mp3'}]);
 assert.ok(browser.includes('id:"yuzuan",title:"ゆず庵⁉️",src:"music/assets/ゆず庵.mp3"'));
 assert.ok(lyrics.includes('"yuzuan":'));
 assert.ok(existsSync(recording),'採用録音版 ゆず庵.mp3 が未配置');
 assert.equal(statSync(recording).size,2870105,'録音ファイルサイズが違う');
 assert.equal(createHash('sha256').update(readFileSync(recording)).digest('hex'),
  '6db8b0747957e329f33f78615f3020b795c3c6fa744aca71d04d96c1e6f1605e',
  '録音データがユーザー採用版と一致しない');
});


test('アリマスカ・アポフェニアは採用音源1本をWeb・Voice・歌詞に同期する',()=>{
 const recording=new URL('../music/assets/arimasuka-apophenia.mp3',import.meta.url);
 assert.deepEqual(catalog.filter(t=>t.id==='arimasuka'),
  [{id:'arimasuka',title:'アリマスカ・アポフェニア',file:'arimasuka-apophenia.mp3'}]);
 assert.ok(browser.includes('id:"arimasuka",title:"アリマスカ・アポフェニア",src:"music/assets/arimasuka-apophenia.mp3"'));
 assert.ok(lyrics.includes('"arimasuka":'));
 assert.ok(existsSync(recording),'採用録音版 arimasuka-apophenia.mp3 が未配置。PRへのアップロード後にマージする');
 assert.equal(statSync(recording).size,4088038,'採用録音版のファイルサイズ不一致');
 assert.equal(createHash('sha256').update(readFileSync(recording)).digest('hex'),
  'a5beedd9334dcc2f84bbb4b0cef16f212d67cf82cdc15aa693494c502d477cba',
  '採用音源のSHA-256が違う。別テイクへの差し替えを検出');
});

test('正真正銘ダイヤモンドは採用音源1本をWeb・Voice・歌詞に同期する',()=>{
 const recording=new URL('../music/assets/正真正銘ダイヤモンド.mp3',import.meta.url);
 assert.deepEqual(catalog.filter(t=>t.id==='diamond'),
  [{id:'diamond',title:'正真正銘ダイヤモンド',file:'正真正銘ダイヤモンド.mp3'}]);
 assert.ok(browser.includes('id:"diamond",title:"正真正銘ダイヤモンド",src:"music/assets/正真正銘ダイヤモンド.mp3"'));
 assert.ok(lyrics.includes('"diamond":'));
 assert.ok(existsSync(recording),'採用音源 正真正銘ダイヤモンド.mp3 が未配置');
 assert.equal(statSync(recording).size,6605183,'採用音源のファイルサイズ不一致');
 assert.equal(createHash('sha256').update(readFileSync(recording)).digest('hex'),
  '9dfb6bfd30d9e21e0d7374311bd0efebc16f66369220a210d696cd19fc256bbc',
  '採用音源のSHA-256が違う。別テイクへの差し替えを検出');
});

test('言い訳は聞きたくないは採用音源1本をWeb・Voice・歌詞に同期する',()=>{
 const recording=new URL('../music/assets/言い訳は聞きたくない.mp3',import.meta.url);
 assert.deepEqual(catalog.filter(t=>t.id==='iiwake'),
  [{id:'iiwake',title:'言い訳は聞きたくない',file:'言い訳は聞きたくない.mp3'}]);
 assert.ok(browser.includes('id:"iiwake",title:"言い訳は聞きたくない",src:"music/assets/言い訳は聞きたくない.mp3"'));
 assert.ok(lyrics.includes('"iiwake":'));
 assert.ok(existsSync(recording),'採用音源 言い訳は聞きたくない.mp3 が未配置');
 assert.equal(statSync(recording).size,7664075,'採用音源のファイルサイズ不一致');
 assert.equal(createHash('sha256').update(readFileSync(recording)).digest('hex'),
  'b0ad663f07bbe308a94e0000493e66cbb9b89e4be25e93302fc7e8fba36e2d19',
  '採用音源のSHA-256が違う。別テイクへの差し替えを検出');
});

test('岩に謝れ‼️は採用音源1本をWeb・Voice・歌詞に同期する',()=>{
 const recording=new URL('../music/assets/岩に謝れ.mp3',import.meta.url);
 assert.deepEqual(catalog.filter(t=>t.id==='iwa'),
  [{id:'iwa',title:'岩に謝れ‼️',file:'岩に謝れ.mp3'}]);
 assert.ok(browser.includes('id:"iwa",title:"岩に謝れ‼️",src:"music/assets/岩に謝れ.mp3"'));
 assert.ok(lyrics.includes('"iwa":'));
 assert.ok(existsSync(recording),'採用音源 岩に謝れ.mp3 が未配置');
 assert.equal(statSync(recording).size,9375552,'採用音源のファイルサイズ不一致');
 assert.equal(createHash('sha256').update(readFileSync(recording)).digest('hex'),
  '4671a0f9202c0b783c69b8034ed6c715a4e5228a7f4d63655a30897818a5cc65',
  '採用音源のSHA-256が違う。別テイクへの差し替えを検出');
});

for(const [id,title,file,sha256] of [
 ['kiitenai','聞いてない！','kiitenai.mp3','398368d0100e7b2ec71824231afa0792393304b211f39426e938fdd53a242cbb'],
 ['majika','まじか、それやれないか','majika.mp3','90a26dcbcb9b65793a126827b6100086363ca4bd2990aac1c813ea3111b74f38'],
 ['kometen','コメ天','kometen.mp3','b139d04ef66e53d102a3a4a2865823025fb402329b72f3f692c597dba35d5804'],
 ['meshiuma','メシウマ','meshiuma.mp3','260ab4df982fe85002f86f7aefa0918647a4bd94e7e876a76861e4296b352126'],
 ['motodaiya','元ダイヤ','motodaiya.mp3','8d00710100e8cca85a23177dbb11469cdf6b8d8911967badb4b9504bc2306a1b'],
 ['tokinoirodori','季乃彩','tokinoirodori.mp3','8d2e51f0ecf33a6011fedea26654ce8df280e3f95ab822580118f12de3048cd1'],
 ['ichigeki','一撃丁半','ichigeki-chohan.mp3','91d9574d8a6f840c90ea7354f6752d76cd65d0a53be90691280e53c82ef8fac1'],
 ['gobyo','5秒の鬼神','gobyo-no-kishin.mp3','cdf2b226a724eb9be8c71163ca2b409f116cfdcaf864c84732ee2cdf25c4e66d'],
 ['escalation','エスカレーション','escalation.mp3','94ab2ceb4398c186783d91a867b79e4be2e2e284cbeaf12b96fbe9b0f028acd5'],
 ['fujimura','FUJIMU RAP','fujimu-rap.mp3','d9d711fda21e7ddb1e0b5e750b993a8601de11bde6ea2e01eb7a9a92b8717356'],
 ['kunigamae','聖杯','seihai.mp3','861cef7eeb9e83f50858dcbbc24916ab07a194a4384b79eac6151706e24f4407'],
 ['uobei','YAOBEI','yaobei.mp3','10020037ea21ff33790b9be1a3fc3b0b7948660209793f52fc4fbe2d914bfa6f'],
 ['metsubo','限界集落交響曲 第一番 ニ短調「滅亡」','genkai-symphony-metsubo.mp3','114584786b361f45e2bf6f05d9a979a3bcbc87391380fd9e374a2ae57af28581'],
 ['gulliver','ガリバア（誠にまずい！）','gulliver.mp3','e0f2d9aeb1878e091a475bd9a82f9b24c1f755e0f9de51c6808d7c4330e91095'],
 ['kesoarena','KESO ARENA','keso-arena.mp3','180cfb6d11d1afd4c8dedf24b22a9252f772c9540845c04d50dbe13098e70072']
]) test(title+' web and voice use the adopted recording',()=>{
 assert.deepEqual(catalog.filter(t=>t.id===id),[{id,title,file}]);
 assert.ok(browser.includes(`id:"${id}",title:"${title}",src:"music/assets/${file}"`));
 assert.ok(lyrics.includes('"'+id+'":'));
 assert.equal(createHash('sha256').update(readFileSync(new URL('../music/assets/'+file,import.meta.url))).digest('hex'),sha256);
});
