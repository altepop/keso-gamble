import {ESCA_COMMAND} from './esca-command.ts';
import {predictionCommand} from './discord-command.ts';
import {GAME_CENTER_COMMANDS} from './game-center.ts';
import {MUSIC_COMMAND} from './music-command.ts';
// Register these guild commands individually; never replace /death, /valo or the Activity entry point.
export const KP_COMMAND_VERSION='kp-slash-v34-kurafan';
export const kpCommands=[
 {type:1,name:'kp',description:'KESO PLAY｜KP残高・ランキング',options:[
  {type:1,name:'balance',description:'自分の残高と最近の入出金（本人だけに表示）'},
  {type:1,name:'ranking',description:'サーバーのKP残高ランキング上位10人と借KPをチャットへ公開'},
  {type:1,name:'bets',description:'自分のMリーグ予想・馬券と精算結果（本人だけに表示）'},
 ]},
 {type:1,name:'spike',description:'KESO PLAY｜スパイクラッシュの育成と覚醒',options:[
  {type:1,name:'status',description:'自分の育成進捗・覚醒状況（試練内容はヒント購入で解禁）',options:[
   {type:6,name:'user',description:'（運営のみ）他のメンバーの育成状況と試練の判定を見る',required:false},
  ]},
  {type:1,name:'hint',description:'特殊な覚醒条件のヒントを10,000 KPで買い切り解放',options:[
   {type:3,name:'role',description:'ヒントを解放するロール（各10,000 KP）',required:true,
    choices:[{name:'デュエリスト',value:'Duelist'},{name:'イニシエーター',value:'Initiator'},{name:'コントローラー',value:'Controller'},{name:'センチネル',value:'Sentinel'}]},
  ]},
 ]},
 {type:1,name:'dm',description:'KESO PLAY｜デスマッチ1日1回の40キル・5,000KPチャレンジ',options:[
  {type:1,name:'start',description:'次に始めるデスマッチ1試合に挑戦（成功5,000KP／失敗0KP）'},
  {type:1,name:'status',description:'今日の挑戦権・結果を確認'},
 ]},
 {type:1,name:'keiba',description:'KESO PLAY｜受付中のレース・馬番・倍率を確認'},
 {type:1,name:'bet',description:'KESO PLAY｜今受付中のレースの馬券を買う（馬は一覧から選ぶだけ・取消不可）',options:[
  {type:4,name:'horse',description:'馬（タップすると馬名と倍率の一覧が出ます）',required:true,min_value:1,max_value:16,autocomplete:true},
  {type:4,name:'amount',description:'掛け金（100 KP単位。例 500）',required:true,min_value:100,max_value:80000},
  {type:3,name:'type',description:'券種（選ばなければ1着当て）',required:false,choices:[{name:'1着当て（単勝）',value:'win'},{name:'3着以内当て（複勝・倍率低め）',value:'place'}]},
 ]},
 {type:1,name:'horsename',description:'KESO PLAY｜プレゼントでもらった馬に名前を付ける（1回だけ）',options:[
  {type:3,name:'name',description:'馬の名前（1〜12文字）',required:true,max_length:12},
 ]},
 {type:1,name:'give',description:'KESO PLAY｜メンバーにKPをプレゼント（取消不可・稼ぎchでお知らせ）',options:[
  {type:6,name:'user',description:'贈る相手',required:true},
  {type:4,name:'amount',description:'贈るKP（手持ちの範囲で上限なし）',required:true,min_value:1},
  {type:3,name:'message',description:'ひとこと（任意・60文字まで）',required:false,max_length:60},
 ]},
 {type:1,name:'mleague',description:'KESO PLAY｜Mリーグ予想：出場候補・チーム・ラス倍率を確認'},
 {type:1,name:'mbet',description:'KESO PLAY｜Mリーグのラス予想。試合と選手を名前で選ぶ（取消不可）',options:[
  {type:3,name:'match',description:'受付中の試合（日付・卓・対戦チーム。候補なしは /mleague）',required:true,autocomplete:true},
  {type:3,name:'player',description:'ラスになる選手（名前・チーム名で検索。倍率も一覧に表示）',required:true,autocomplete:true},
  {type:4,name:'amount',description:'掛け金（例 500。100 KP単位・競馬と合計で週8万KPまで）',required:true,min_value:100,max_value:80000},
 ]},
 {type:1,name:'mclose',description:'KESO PLAY｜Mリーグ予想：試合が始まったので締め切る（登録メンバー。開始後の予想は返金）',options:[
  {type:3,name:'match',description:'卓-試合',required:true,choices:['1-1','1-2','2-1','2-2'].map(v=>({name:v.replace(/^(\d)-(\d)$/,'$1卓 第$2試合'),value:v}))},
  {type:3,name:'at',description:'試合が始まった時刻（例 21:42）。省略すると今',required:false,max_length:5},
 ]},
 {type:1,name:'kpgrant',description:'KESO PLAY｜KPを手動で付与・回収（管理者のみ。通常は稼ぎchに告知）',options:[
  {type:3,name:'user',description:'相手（@メンション または DiscordのユーザーID）',required:true,max_length:40},
  {type:4,name:'amount',description:'付与するKP（一般は±10万。LOOP第2章代替のみ30万）',required:true,min_value:-100000,max_value:300000},
  {type:3,name:'reason',description:'理由（例 雀魂 10/28 4位）',required:true,max_length:60},
  {type:3,name:'loop_milestone',description:'LOOPの報酬代わりに付与する場合のみ選ぶ（二重払い防止）',required:false,choices:[{name:'最初のステージ 1,000 KP',value:'onboarding.first_stage'},{name:'第1章クリア 50,000 KP',value:'chapter.1'},{name:'第2章クリア 300,000 KP',value:'chapter.2'}]},
  {type:5,name:'silent',description:'はい なら稼ぎchに告知しない（返信もあなたにだけ見える）',required:false},
 ]},
 {type:1,name:'unitelink',description:'KESO PLAY｜ポケモンユナイトのUniteAPIプロフィールを結び付けて速報・精算（管理者のみ）',options:[
  {type:3,name:'user',description:'相手（@メンション または DiscordのユーザーID）',required:true,max_length:40},
  {type:3,name:'profile',description:'UniteAPI のプロフィールURL（https://uniteapi.dev/p/数字）',required:true,max_length:120},
 ]},
 {type:1,name:'paifulink',description:'KESO PLAY｜雀魂アカウントを結び付けて対局を自動精算（管理者のみ）',options:[
  {type:3,name:'user',description:'相手（@メンション または DiscordのユーザーID）',required:true,max_length:40},
  {type:4,name:'account',description:'雀魂のアカウントID（雀魂牌譜屋で確認できる数字）',required:true,min_value:1,max_value:2147483647},
 ]},
 {type:1,name:'paifu',description:'KESO PLAY｜雀魂の牌譜URLで結果を申請（他のメンバーの承認でKP）',options:[
  {type:3,name:'url',description:'牌譜の共有URL（game.mahjongsoul.com/?paipu=...）',required:true,max_length:300},
  {type:3,name:'game',description:'対局の種類',required:true,choices:[{name:'四麻 半荘',value:'4-hanchan'},{name:'四麻 東風',value:'4-tonpu'},{name:'三麻 半荘',value:'3-hanchan'},{name:'三麻 東風',value:'3-tonpu'}]},
  {type:4,name:'rank',description:'自分の順位',required:true,choices:[1,2,3,4].map(n=>({name:n+'位',value:n}))},
 ]},
  // Registered from the encrypted Voice Gateway Bot credential; no new Secret required.
  predictionCommand(),
  ESCA_COMMAND,
  ...GAME_CENTER_COMMANDS,
  MUSIC_COMMAND,
 {type:1,name:'ichigeki',description:'KESO PLAY｜一撃札：直前に稼いだKP（借KPがあれば返済額）を丁半で勝負（勝てば2倍・負ければ没収）'},
 {type:1,name:'kurafan',description:'KESO PLAY｜クラファン：KPを集める・支援して安くリターンをもらう',options:[
  {type:1,name:'list',description:'募集中のクラファンを見る・支援する'},
  {type:1,name:'box',description:'届いたリターンを受け取る・使う'},
  {type:1,name:'start',description:'自分のクラファンを始める（1人月1回・始めたら変更できません）',options:[
   {type:3,name:'title',description:'タイトル（20文字まで）',required:true,max_length:20},
   {type:4,name:'goal',description:'目標額＝自分が受け取るKP（1万〜100万）',required:true,min_value:10000,max_value:1000000},
   {type:4,name:'days',description:'募集期間（1〜7日。選ばなければ7日）',required:false,min_value:1,max_value:7},
  ]},
 ]},
] as const;
/** Compares what Discord stores with a definition, ignoring fields Discord adds (ids, localizations, defaults). */
function shape(value:any):unknown{
 if(Array.isArray(value))return value.map(shape);
 if(!value||typeof value!=='object')return value;
 const out:Record<string,unknown>={};
 for(const key of ['type','name','value','description','required','min_value','max_value','max_length','choices','options','autocomplete'])
  if(value[key]!==undefined&&value[key]!==null&&!(['required','autocomplete'].includes(key)&&value[key]===false)&&!(Array.isArray(value[key])&&!value[key].length))out[key]=shape(value[key]);
 return out;
}
export const sameCommand=(stored:unknown,command:unknown)=>Boolean(stored)&&JSON.stringify(shape(stored))===JSON.stringify(shape(command));
export async function registerKpCommands(applicationId:string,guildId:string,api:(path:string,method?:string,body?:unknown)=>Promise<any>,pause=(ms:number)=>new Promise<void>(done=>setTimeout(done,ms)),gap=5000){
 const me=await api('/users/@me');if(me.id!==applicationId||me.bot!==true)throw Error('kp_command_application_mismatch');
 const path='/applications/'+applicationId+'/guilds/'+guildId+'/commands',existing=await api(path);
 if(!Array.isArray(existing))throw Error('kp_command_list_unavailable');
 // Refuse to take over an unrelated command with the same name.
 for(const command of kpCommands){const old=existing.find(c=>c.name===command.name);if(old&&!String(old.description).startsWith('KESO PLAY｜'))throw Error('kp_command_name_conflict');}
 // Only changed commands are written, a few seconds apart: Discord rate-limits command creation, and a
 // retry restarts from the first command, so writing all of them every time could never finish.
 let written=0;
 for(const command of kpCommands){
  if(sameCommand(existing.find(c=>c.name===command.name),command))continue;
  if(written)await pause(gap);
  const registered=await api(path,'POST',command);written++;
  if(registered?.name!==command.name||registered?.type!==1||typeof registered?.id!=='string')throw Error('kp_command_registration_unconfirmed');
 }
 return written;
}

/** Only this exact read-only subcommand may produce a public reply. */
export function isKpRanking(i:{data?:{name?:string;options?:Array<{name:string;type?:number;options?:unknown[]}>}}){
 const options=i.data?.options;
 return i.data?.name==='kp'&&options?.length===1&&options[0].name==='ranking'&&options[0].type===1&&(!options[0].options||options[0].options.length===0);
}
