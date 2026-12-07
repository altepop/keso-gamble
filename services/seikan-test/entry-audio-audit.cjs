const {chromium,webkit}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../../pachinko/seikan');
const hall=path.resolve(__dirname,'hall');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mp3':'audio/mpeg','.mp4':'video/mp4','.webm':'video/webm','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=http.createServer((req,res)=>{
 const u=new URL(req.url,'http://localhost');
 if(u.pathname.startsWith('/pachinko/api/')){
  req.resume();res.setHeader('Content-Type','application/json');
  return res.end(JSON.stringify({balls:5000,testKp:250000,playing:false,allowance:100}));
 }
 let file;
 if(u.pathname==='/pachinko')file=path.join(hall,'index.html');
 else if(u.pathname==='/pachinko/hall.js')file=path.join(hall,'hall.js');
 else if(u.pathname.startsWith('/pachinko/seikan/'))file=path.resolve(root,decodeURIComponent(u.pathname.slice('/pachinko/seikan/'.length))||'index.html');
 if(!file||!(file.startsWith(root+path.sep)||file.startsWith(hall+path.sep))||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.statusCode=404;return res.end();}
 const total=fs.statSync(file).size;const type=mime[path.extname(file)]||'application/octet-stream';
 res.setHeader('Content-Type',type);res.setHeader('Accept-Ranges','bytes');
 if(file===path.join(root,'index.html'))res.setHeader('Content-Security-Policy',"default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'self'");
 if(file===path.join(hall,'index.html'))res.setHeader('Content-Security-Policy',"default-src 'self'; frame-src 'self'; style-src 'self' 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'");
 let start=0,end=total-1;const m=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');
 if(m){start=Number(m[1]);end=m[2]?Math.min(Number(m[2]),end):end;if(start>end){res.statusCode=416;return res.end();}res.statusCode=206;res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+total);}
 res.setHeader('Content-Length',end-start+1);
 if(req.method==='HEAD')return res.end();fs.createReadStream(file,{start,end}).pipe(res);
});
async function check(engine,label,phone){
 const browser=await engine.launch();
 try{
 const context=await browser.newContext({viewport:phone?{width:390,height:664}:{width:1440,height:900},hasTouch:phone,isMobile:phone&&label==='webkit',deviceScaleFactor:phone?3:1});
 await context.addInitScript(()=>{
  window.__entryAudio={contexts:[],plays:[],analysers:[]};
  const audit=window.__entryAudio;
  const Original=window.AudioContext||window.webkitAudioContext;
  if(Original){
   const wrapped=new Proxy(Original,{construct(target,args){const ctx=Reflect.construct(target,args);audit.contexts.push(ctx);return ctx;}});
   if(window.AudioContext)window.AudioContext=wrapped;if(window.webkitAudioContext)window.webkitAudioContext=wrapped;
   const connect=AudioNode.prototype.connect;
   AudioNode.prototype.connect=function(dest,...args){
    const result=connect.call(this,dest,...args);
    if(dest===this.context.destination&&!audit.analysers.some(a=>a.source===this)){
     const analyser=this.context.createAnalyser();analyser.fftSize=2048;
     connect.call(this,analyser);audit.analysers.push({source:this,analyser});
    }
    return result;
   };
  }
  const play=HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play=function(){
   const src=this.currentSrc||this.src;const entry={src,result:'pending'};if(/\.mp3(?:$|\?)/.test(src))audit.plays.push(entry);
   const p=play.call(this);if(p?.then)p.then(()=>entry.result='playing',e=>entry.result=e.name);return p;
  };
 });
 const page=await context.newPage(),errors=[],audioResponses=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{if(r.url().includes('/assets/audio/'))audioResponses.push({file:r.url().split('/').pop(),status:r.status()});});
 await page.goto(origin+'/pachinko');
 await page.getByRole('button',{name:'星環機関',exact:true}).click();
 const f=page.frameLocator('iframe');
 await f.locator('#splashStartBtn').waitFor({timeout:20000});
 const before=await f.locator('html').evaluate(()=>window.__bgmDeckState());
 if(phone)await f.locator('#splashStartBtn').tap();else await f.locator('#splashStartBtn').click();
 await f.locator('body.entered').waitFor();
 let samples=[],last;
 for(let i=0;i<30;i++){
  await page.waitForTimeout(250);
  last=await f.locator('html').evaluate(()=>{
   const a=window.__entryAudio;
   const rms=a.analysers.map(({analyser})=>{const data=new Float32Array(analyser.fftSize);analyser.getFloatTimeDomainData(data);return Math.sqrt(data.reduce((s,x)=>s+x*x,0)/data.length);});
   return {contexts:a.contexts.map(c=>c.state),rms:Math.max(0,...rms),plays:a.plays.filter(p=>/bgm-normal|se-title-logo/.test(p.src)).slice(-8),deck:window.__bgmDeckState()};
  });
  samples.push(last.rms);
  if(last.contexts.includes('running')&&last.deck.decks.some(d=>d.scene==='normal'&&d.state==='live'&&!d.paused&&d.t>1&&d.effOut>0)&&samples.some(s=>s>0.0001))break;
 }
 const evidence={engine:label,phone,before:before.decks,after:last,maxRms:Math.max(...samples),audioResponses:audioResponses.filter(r=>/bgm-normal|se-title-logo/.test(r.file)),pageErrors:errors.slice(0,10)};
 console.log('ENTRY_AUDIO_RESULT '+JSON.stringify(evidence));
 assert.ok(last.contexts.includes('running'),'AudioContext not running after entry gesture');
 assert.ok(last.deck.decks.some(d=>d.scene==='normal'&&d.state==='live'&&!d.paused&&d.t>1&&d.effOut>0),'Normal BGM did not enter audible playback');
 assert.ok(samples.some(s=>s>0.0001),'No nonzero master signal detected');
 assert.ok(last.plays.some(p=>p.src.includes('bgm-normal')&&p.result==='playing'),'BGM media play not fulfilled');
 await context.close();
 }finally{await browser.close();}
}
let origin;
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;let fail=0;try{for(const [e,n,p] of [[chromium,'chromium',false],[chromium,'chromium',true],[webkit,'webkit',true]])try{await check(e,n,p);}catch(err){console.error(n,p,err.message);fail++;}}finally{server.close();}if(fail)process.exitCode=1;})().catch(e=>{console.error(e);process.exitCode=1;});
