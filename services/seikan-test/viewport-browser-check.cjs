// Isolated UI regression; never connects to live KP, OAuth or the real lottery.
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {chromium,webkit}=require('playwright');
const hall=fs.readFileSync(path.join(__dirname,'hall/index.html'));
const script=fs.readFileSync(path.join(__dirname,'hall/hall.js'));
async function check(engine,label){
 const browser=await engine.launch();
 try{
  const context=await browser.newContext({viewport:{width:390,height:664},isMobile:label==='webkit',hasTouch:true,deviceScaleFactor:3});
  const page=await context.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  let playing=false,settled=0,stopCalls=0,opened=0,recovered=0,resumed=0,entry=null;
  await page.route('**/pachinko/**',async route=>{
   const u=new URL(route.request().url());
   if(u.pathname==='/pachinko/hall.js')return route.fulfill({contentType:'text/javascript',body:script});
   if(u.pathname==='/pachinko/seikan/'){
    assert.equal(u.searchParams.get('server'),'1');assert.equal(u.searchParams.get('balls'),'100');entry=u.searchParams;
    return route.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>台</title><script>window.stopFiring=()=>{window.stopped=true};window.__seikanSettle=async()=>{if(!window.stopped)throw Error("not stopped");if(window.failSettle)throw Error("精算確認失敗");await fetch("/pachinko/api/settle",{method:"POST"});return 100};</script><main id="machine">星環機関</main>'});
   }
   if(u.pathname.startsWith('/pachinko/api/')){
    const action=u.pathname.split('/').at(-1);
    if(action==='open'){opened++;playing=true;return route.fulfill({json:{balls:100}});}
    if(action==='settle'){settled++;playing=false;return route.fulfill({json:{balls:100}});}
    if(action==='resume'){const data=route.request().postDataJSON();assert.equal(data.generation,1);assert.equal(data.balls,100);resumed++;return route.fulfill({json:{balls:100,mode:'st',modeLeft:42,recoveredPayout:0}});}
    if(action==='recover'){const data=route.request().postDataJSON();assert.equal(data.generation,1);assert.equal(data.balls,100);assert.equal(data.pendingPayout,0);recovered++;playing=false;return route.fulfill({json:{balls:100,testKp:495000,recoveredPayout:0}});}
    if(action==='status')return route.fulfill({json:{balls:100,testKp:495000,playing,...(playing?{recovery:{generation:1,balls:100,reserved:93,pendingPayout:0},table:{mode:'st',modeLeft:42}}:{})}});
    return route.fulfill({status:400,json:{error:'unexpected'}});
   }
   return route.fulfill({status:404,body:'not found'});
  });
  await page.goto(origin+'/pachinko');
  await page.getByText('テスト残高').waitFor();
  await page.getByRole('button',{name:'星環機関',exact:true}).click();
  const iframe=page.locator('#play iframe');
  await page.frameLocator('iframe').locator('#machine').waitFor();
  await page.locator('#hall').waitFor({state:'hidden'});
  for(const size of [{width:390,height:664},{width:844,height:390},{width:1440,height:900}]){
   await page.setViewportSize(size);
   const dims=await page.evaluate(()=>{const r=document.querySelector('#play iframe').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,iw:window.innerWidth,ih:window.innerHeight,scroll:document.documentElement.scrollHeight};});
   const child=await page.frameLocator('iframe').locator('html').evaluate(()=>({w:innerWidth,h:innerHeight}));
   assert.ok(Math.abs(dims.x)<=1&&Math.abs(dims.y)<=1,JSON.stringify(dims));
   assert.ok(Math.abs(dims.w-dims.iw)<=1&&Math.abs(dims.h-dims.ih)<=1,JSON.stringify(dims));
   assert.ok(Math.abs(child.w-dims.w)<=1&&Math.abs(child.h-dims.h)<=1,JSON.stringify(child));
   assert.ok(dims.scroll<=dims.ih+1,JSON.stringify(dims));
   console.log(label,JSON.stringify({size,dims,child}));
  }
  await page.frameLocator('iframe').locator('html').evaluate(()=>window.failSettle=true);
  await page.locator('#playMenu summary').click();
  await page.getByRole('button',{name:'精算してホールへ'}).click();
  await page.getByText('精算確認失敗').waitFor();
  assert.equal(settled,0);assert.equal(await iframe.isVisible(),true);
  await page.frameLocator('iframe').locator('html').evaluate(()=>window.failSettle=false);
  await page.getByRole('button',{name:'精算してホールへ'}).click();
  await page.locator('#hall').waitFor({state:'visible'});
  assert.equal(settled,1);assert.equal(opened,1);assert.equal(await iframe.isVisible(),false);
  // A closed/reloaded browser loses its iframe but not the DO session.
  await page.getByRole('button',{name:'星環機関',exact:true}).click();
  await page.frameLocator('iframe').locator('#machine').waitFor();
  await page.reload();
  await page.getByRole('button',{name:'やめて精算する'}).waitFor();
  assert.equal(await page.locator('#machines').isVisible(),false);
  await page.getByText('連星の刻 残り42巡').waitFor();
  await page.getByRole('button',{name:'続きから打つ'}).click();
  await page.frameLocator('iframe').locator('#machine').waitFor();
  assert.equal(resumed,1);assert.equal(opened,2);assert.equal(entry.get('resume'),'st');assert.equal(entry.get('left'),'42');
  await page.reload();
  await page.getByRole('button',{name:'やめて精算する'}).waitFor();
  page.once('dialog',d=>d.dismiss());
  await page.getByRole('button',{name:'やめて精算する'}).click();
  assert.equal(recovered,0);
  page.once('dialog',d=>d.accept());
  await page.getByRole('button',{name:'やめて精算する'}).click();
  await page.getByText('中断した遊技を精算しました。').waitFor();
  assert.equal(recovered,1);
  await page.getByRole('button',{name:'星環機関',exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  await context.close();
 }finally{await browser.close();}
}
let origin;
const server=http.createServer((req,res)=>{if(req.url==='/pachinko'){res.setHeader('Content-Type','text/html');res.end(hall);}else{res.statusCode=404;res.end();}});
(async()=>{await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin='http://127.0.0.1:'+server.address().port;try{await check(chromium,'chromium');await check(webkit,'webkit');}finally{server.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
