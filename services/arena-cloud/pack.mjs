// 画面のファイルを1つのモジュールにまとめる。ファイルを別に送る通信が使えない環境からでも公開できるようにするため。
import {createHash} from 'node:crypto';
import {readdirSync,readFileSync,mkdirSync,writeFileSync} from 'node:fs';
// 音は大きいので文字に直さず、そのままの形で一緒に送る。
const DIST=new URL('dist/',import.meta.url),sounds=[];mkdirSync(DIST,{recursive:true});
const out={};
for(const game of ['arena','deck']){const ROOT=new URL(`../../${game}/`,import.meta.url);
 for(const f of readdirSync(ROOT,{recursive:true,withFileTypes:true}))if(f.isFile()&&/\.(html|js|css|png|webp|woff2|mp3|webmanifest)$/.test(f.name)){const full=`${f.parentPath}/${f.name}`.replace(/\/+/g,'/');const at=`/${game}/`+full.slice(ROOT.pathname.length),b=readFileSync(full);out[at]=b.toString('base64');if(at.endsWith('.mp3')){sounds.push(at);writeFileSync(new URL(f.name,DIST),b);}}}
const hash=createHash('sha256').update(JSON.stringify(Object.entries(out).sort())).digest('hex').slice(0,16);for(const s of sounds)delete out[s];
writeFileSync(new URL('files.js',DIST),`${sounds.map((s,i)=>`import s${i} from './${s.split('/').pop()}';\n`).join('')}export const VERSION='${hash}';\nexport default {...${JSON.stringify(out)},${sounds.map((s,i)=>`'${s}':s${i}`).join(',')}};\n`);console.log(Object.keys(out).length+sounds.length,'files');
