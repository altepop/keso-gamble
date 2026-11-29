import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,webkit} from 'playwright';

const engine = process.argv.includes('webkit') ? webkit : chromium;
const root = fileURLToPath(new URL('../',import.meta.url)).replace(/[/\\]$/,'');
const origin = 'https://pachinko-live-demo.invalid';
const types = {'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json'};
const browser = await engine.launch(engine===chromium ? {args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']} : {});
const errors = [], requests = [], consoleErrors = [];
try {
  const page = await browser.newPage({viewport:{width:375,height:812},hasTouch:true,reducedMotion:'reduce'});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',e=>{if(e.type()==='error')consoleErrors.push(e.text());});
  await page.addInitScript(()=>{
    const samples=[0,0,0];
    crypto.getRandomValues=target=>{target[0]=samples.shift()??1;return target;};
  });
  await page.route('**/*',async route=>{
    const req=route.request(), url=new URL(req.url());
    requests.push({origin:url.origin,path:url.pathname,method:req.method()});
    if(url.origin!==origin)return route.abort();
    const path=resolve(root,'.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));
    if(!path.startsWith(root+sep)||!types[extname(path)])return route.abort();
    try{return await route.fulfill({contentType:types[extname(path)],body:await readFile(path)});}
    catch{return route.abort();}
  });
  await page.goto(origin+'/tools/pachinko-live-demo/');
  const fire = page.locator('#start');
  await page.waitForFunction(()=>!document.querySelector('#start').disabled);
  assert.equal(await page.locator('#viewport').getAttribute('data-renderer')==='webgl'||
    await page.locator('#viewport').getAttribute('data-renderer')==='canvas',true);
  await page.locator('[name=route][value=right]').tap();
  assert.equal(await page.locator('#power').inputValue(),'10');
  await page.locator('[name=route][value=left]').tap();
  await page.locator('#power').focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator('#power').inputValue(),'26');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.locator('#power').inputValue(),'25');
  await fire.tap();
  const stage = name=>page.locator('#lcd[data-stage='+name+']').waitFor({timeout:15000});
  await stage('spin');
  await stage('reach');
  await stage('jackpot');
  await stage('round');
  await stage('rush');
  assert.equal(await page.locator('#award').textContent(),'360');
  assert.equal(await page.locator('[name=route]:checked').inputValue(),'right');
  assert.match(await page.locator('#mode').textContent(),/残り 60回/);
  await page.getByText('大当たり ／ 2連チャン！').waitFor();
  await page.locator('#stop').tap();
  assert.ok(await fire.isEnabled());
  await page.waitForFunction(()=>document.querySelector('#award').textContent==='720');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
  assert.equal(await page.evaluate(async()=>{
    try {await fetch('/forbidden');return 'allowed';}catch{return 'blocked';}
  }),'blocked');
  assert.ok(requests.every(r=>r.origin===origin&&r.method==='GET'&&!r.path.startsWith('/api/kp')&&r.path!=='/forbidden'));
  assert.deepEqual(errors,[]);
  console.log('PACHINKO_LIVE_DEMO '+engine.name()+' 375px touch/route/power/spin/reach/round/ST60/2-hit/stop/CSP');
} catch (error) {
  console.error('Pachinko demo diagnostics:', {errors,consoleErrors,requests});
  throw error;
} finally {
  await browser.close();
}
