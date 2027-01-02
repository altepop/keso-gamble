// 札の絵を描き直す。使い方: node scripts/deck-art/build.cjs（Playwright・Pillow が必要）
const {chromium}=require('playwright'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const ROOT=path.resolve(__dirname,'../..'),FONT='deck/client/potta.woff2',TYPES={'.js':'text/javascript','.woff2':'font/woff2'};
const COLS=8,W=360,H=270,PNG=path.join(require('node:os').tmpdir(),'deck-art.png');
(async()=>{
 const s=http.createServer((q,r)=>{const u=new URL(q.url,'http://x').pathname;if(u==='/')return r.writeHead(200,{'content-type':'text/html'}).end(`<style>@font-face{font-family:"Potta One";src:url(/${FONT})}</style>`);const f=path.join(ROOT,path.normalize(u));if(!f.startsWith(ROOT)||!fs.existsSync(f))return r.writeHead(404).end();r.writeHead(200,{'content-type':TYPES[path.extname(f)]??'text/plain'}).end(fs.readFileSync(f));}).listen(0);
 await new Promise(r=>s.once('listening',r));const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}),p=await b.newPage();p.on('pageerror',e=>console.error(String(e)));await p.goto(`http://localhost:${s.address().port}/`);
 const url=await p.evaluate(async([c,w,h])=>{const {SCENES,paint}=await import('/scripts/deck-art/scenes.js'),{CARDS}=await import('/deck/shared/cards.js'),ids=Object.keys(CARDS),miss=ids.filter(i=>!SCENES[i]);if(miss.length)throw Error('絵がない札: '+miss);return paint(ids,c,w,h);},[COLS,W,H]);
 fs.writeFileSync(PNG,Buffer.from(url.split(',')[1],'base64'));execFileSync('python3',['-c','import sys;from PIL import Image;Image.open(sys.argv[1]).convert("RGB").save(sys.argv[2],quality=80,method=6)',PNG,path.join(ROOT,'deck/client/art.webp')]);
 await b.close();s.close();console.log(fs.statSync(path.join(ROOT,'deck/client/art.webp')).size,'bytes',PNG);
})().catch(e=>{console.error(e);process.exit(1);});
