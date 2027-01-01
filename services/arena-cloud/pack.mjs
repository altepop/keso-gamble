// 画面のファイルを1つのモジュールにまとめる。ファイルを別に送る通信が使えない環境からでも公開できるようにするため。
import {createHash} from 'node:crypto';
import {readdirSync,readFileSync,mkdirSync,writeFileSync} from 'node:fs';
const ROOT=new URL('../../arena/',import.meta.url),out={};
for(const f of readdirSync(ROOT,{recursive:true,withFileTypes:true}))if(f.isFile()&&/\.(html|js|css|png|woff2|mp3|webmanifest)$/.test(f.name)){const full=`${f.parentPath}/${f.name}`.replace(/\/+/g,'/');out['/arena/'+full.slice(ROOT.pathname.length)]=readFileSync(full).toString('base64');}
mkdirSync(new URL('dist/',import.meta.url),{recursive:true});writeFileSync(new URL('dist/files.js',import.meta.url),`export const VERSION='${createHash('sha256').update(JSON.stringify(Object.entries(out).sort())).digest('hex').slice(0,16)}';\nexport default ${JSON.stringify(out)};\n`);console.log(Object.keys(out).length,'files');
