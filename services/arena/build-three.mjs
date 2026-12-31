// three.js のうち arena/client が使う名前だけを arena/vendor/three.module.min.js に固める。
// 使う機能を増やしたら `npm --prefix services/arena run build:three` をやり直す。--check は差分だけを調べる。
import {readFileSync,readdirSync,writeFileSync,copyFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
const at=p=>fileURLToPath(new URL(p,import.meta.url)),client=at('../../arena/client/'),out=at('../../arena/vendor/three.module.min.js');
const names=new Set();for(const f of readdirSync(client).filter(f=>f.endsWith('.js')))for(const m of readFileSync(client+f,'utf8').matchAll(/\bT\.([A-Z]\w+)/g))names.add(m[1]);
const {version}=JSON.parse(readFileSync(at('./node_modules/three/package.json'),'utf8'));
const r=await build({stdin:{contents:`export {${[...names].sort().join(',')}} from 'three';`,resolveDir:at('.')},bundle:true,minify:true,format:'esm',target:'es2022',write:false,legalComments:'none',banner:{js:`/* three.js ${version} | MIT | https://threejs.org/license */`}});
if(process.argv.includes('--check')){if(readFileSync(out,'utf8')!==r.outputFiles[0].text)throw Error('arena/vendor is stale; run npm run build:three');console.log('three bundle verified');}
else{writeFileSync(out,r.outputFiles[0].text);copyFileSync(at('./node_modules/three/LICENSE'),at('../../arena/vendor/three.LICENSE.txt'));console.log('three bundle',r.outputFiles[0].text.length);}
