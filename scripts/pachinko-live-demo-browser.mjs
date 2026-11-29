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
  const page = await browser.newPage({viewport:{width:375,height:812},hasTouch:true,reducedMotion:engine===webkit?'reduce':'no-preference'});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',e=>{if(e.type()==='error')consoleErrors.push(e.text());});
  await page.addInitScript(()=>{
    const samples=[1,2,0,0,0];
    Math.random=()=>.5;
    const Audio = window.AudioContext ?? window.webkitAudioContext;
    window.__oscillators = 0;
    const osc = Audio?.prototype.createOscillator;
    if (osc) Audio.prototype.createOscillator = function(...args) {
      window.__oscillators++;
      return osc.apply(this,args);
    };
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
  assert.equal(await page.locator('#viewport').getAttribute('data-power'),'10');
  await page.locator('[name=route][value=left]').tap();
  assert.equal(await page.locator('#viewport').getAttribute('data-power'),'25');
  assert.equal(await page.locator('input[type=range]').count(),0);
  await page.evaluate(()=>{
    const lcd=document.querySelector('#lcd');
    window.__missFaces=[];
    window.__stageTimes=[];
    new MutationObserver(()=>{
      window.__stageTimes.push([lcd.dataset.stage,performance.now()]);
      if(lcd.dataset.stage==='miss')window.__missFaces.push(lcd.querySelector('.reels').textContent);
    }).observe(lcd,{attributes:true,attributeFilter:['data-stage']});
  });
  await fire.tap();
  await page.waitForFunction(()=>window.__oscillators>0);
  const stage = name=>page.locator('#lcd[data-stage='+name+']').waitFor({timeout:20000});
  await stage('preview');
  await stage('reach');
  await stage('super');
  assert.equal(await page.locator('#ceremony-title').textContent(),'星環解放');
  await stage('jackpot');
  const times = await page.evaluate(()=>Object.fromEntries(window.__stageTimes));
  assert.ok(times.jackpot - times.reach >= 15500, 'the medium reach builds for about 16 seconds');
  assert.equal(await page.locator('#ceremony-title').textContent(),'大当たり');
  await page.locator('#dismiss').tap();
  assert.ok(await page.locator('#ceremony').isHidden());
  await stage('round');
  await stage('rush');
  assert.equal(await page.locator('#award').textContent(),'360');
  assert.equal(await page.locator('[name=route]:checked').inputValue(),'right');
  assert.match(await page.locator('#mode').textContent(),/残り 60回/);
  await page.getByText('大当たり ／ 2連チャン！').waitFor({state:'attached',timeout:45000});
  const misses = await page.evaluate(()=>window.__missFaces);
  assert.equal(misses.length,2);
  assert.notEqual(misses[0],misses[1]);
  await page.locator('#stop').tap();
  assert.ok(await fire.isEnabled());
  await page.locator('#sound').tap();
  assert.equal(await page.locator('#sound').getAttribute('aria-pressed'),'false');
  await page.waitForFunction(()=>document.querySelector('#award').textContent==='720');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
  assert.equal(await page.evaluate(async()=>{
    try {await fetch('/forbidden');return 'allowed';}catch{return 'blocked';}
  }),'blocked');
  assert.ok(requests.every(r=>r.origin===origin&&r.method==='GET'&&!r.path.startsWith('/api/kp')&&r.path!=='/forbidden'));
  assert.deepEqual(errors,[]);
  console.log('PACHINKO_LIVE_DEMO '+engine.name()+' 375px touch/fixed-routes/miss-variation/16s-reach/super/fullscreen/audio/ST60/2-hit/stop/CSP');
} catch (error) {
  console.error('Pachinko demo diagnostics:', {errors,consoleErrors,requests});
  throw error;
} finally {
  await browser.close();
}
