// Live-wallet Activity screens against a mocked Worker API: the full
// 入出金履歴 with signs, and the light 15-second polling (a tiny pulse; the full state only on a change or each minute).
const {chromium}=require('playwright');const assert=require('node:assert/strict');const {spawn}=require('node:child_process');const {existsSync}=require('node:fs');const path=require('node:path');
const server=spawn('python3',['-m','http.server','8768','--bind','127.0.0.1'],{cwd:path.join(__dirname,'..'),stdio:'ignore'});let browser;
(async()=>{
 const {createInitialState}=await import('../js/engine.js');
 const T0=Date.parse('2026-10-27T18:00:00+09:00');
 const state={...createInitialState(T0),cash:20000,serverWallet:true,selfUserId:'one',members:[{id:'one',name:'本人'}],claims:[],directives:[],rewardRates:{competitive:{win:900,loss:-200,bottom:-400}},
  ledger:[{id:'a',kind:'mahjong',label:'雀魂',detail:'',delta:-600,time:T0-1000},{id:'b',kind:'unite',label:'ポケモンユナイト',detail:'',delta:200,time:T0-2000},{id:'c',kind:'grant',label:'手動調整<b>x</b>',detail:'',delta:5000,time:T0-3000},{id:'d',kind:'match',label:'VALORANT コンペ',detail:'match-1',delta:-200,time:T0-4000}]};
 const errors=[],seen=[];let pulse='p1';
 for(let n=0;n<40;n++){try{if((await fetch('http://127.0.0.1:8768')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),args:['--no-sandbox']});
 const ctx=await browser.newContext({viewport:{width:390,height:844}});
 await ctx.addInitScript(()=>{localStorage.setItem('keso-kp-session-v1','a'.repeat(48));for(const name of ['Audio','AudioContext','RTCPeerConnection'])Object.defineProperty(window,name,{value:()=>{throw Error('media requested')}});});
 await ctx.route('https://valorant-results.tealeaforest.workers.dev/api/kp/**',async route=>{
  if(new URL(route.request().url()).pathname.endsWith('/feed'))return route.fulfill({json:{entries:[]}});
  const p=new URL(route.request().url()).pathname;let result;
  assert.equal(route.request().headers().authorization,'Bearer '+'a'.repeat(48));
  if(p.endsWith('/state')){seen.push('S');result=state;}
  else if(p.endsWith('/pulse')){seen.push('p');result={pulse};}
  else if(p.endsWith('/health')){seen.push('h');result={at:T0,features:[{feature:'racing',label:'競馬の精算',status:'failing',lastOk:T0-3600000,lastError:T0-60000,error:'Error: timeout',failures:2},{feature:'voice',label:'通話の計測',status:'ok',lastOk:T0,lastError:null,error:null,failures:0}],backlog:{raceBets:1,mahjongClaims:0,debts:0,earningsPosts:0,alertPosts:0,kpInbox:0}};}
  else if(p.endsWith('/items')){seen.push('i');result={running:[{emoji:'🪆',name:'身代わり人形',detail:'次の負けを肩代わり',until:T0+3600000}],box:[{id:'1|horse',emoji:'🐎',name:'馬ボックス<b>',count:2,detail:'愛馬',expires:null}],tickets:[],relic:[]};}
  else throw Error('Unexpected endpoint '+p);
  await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(result)});
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.clock.install({time:T0});
 await page.goto('http://127.0.0.1:8768');await page.locator('.title-start').click();
 // 入出金履歴: every kind with its own sign and badge; labels are escaped.
 await page.locator('.nav-btn[data-screen=play]').click();
 const history=await page.locator('.panel').filter({hasText:'入出金履歴'}).innerText();
 assert.match(history,/減額\s*雀魂[\s\S]*−600 KP/);assert.match(history,/入金\s*ポケモンユナイト[\s\S]*\+200 KP/);assert.match(history,/手動調整<b>x<\/b>[\s\S]*\+5,000 KP/);assert.match(history,/VALORANT コンペ[\s\S]*match-1[\s\S]*−200 KP/);
 assert.match(await page.locator('.earn-today').innerText(),/今日まだ取れるKP[\s\S]*決闘/);assert.match(await page.locator('.earn-stats').innerText(),/ポケモンユナイト[\s\S]*コンペ[\s\S]*雀魂/);
 assert.doesNotMatch(history,/\+-|支給済み/);
 // Mリーグ predictions ended: the race group has no such tab.
 await page.locator('.nav-btn[data-screen=race]').click();assert.equal(await page.locator('.sub-tab[data-screen=mleague]').count(),0);
 // Polling: 15-second pulses; the full state only when the pulse changes or a minute has passed.
 // One second at a time: a poll that runs more often than every 15 s is still counted, without drawing 900 frames a tick.
 const start=seen.length,tick=async()=>{const before=seen.length;for(let n=0;n<15;n++)await page.clock.fastForward(1000);await new Promise(r=>setTimeout(r,300));return seen.slice(before).join('')||'-';};
 const ticks=[];for(let i=1;i<=8;i++){if(i===6)pulse='p2';ticks.push(await tick());}
 assert.equal(seen.slice(start).filter(x=>x==='p').length,8,ticks.join(' '));
 const full=seen.slice(start).filter(x=>x==='S').length;assert.ok(full>=2&&full<=3,'full refreshes: once a minute and on the change, not every 15 s: '+ticks.join(' '));
 assert.ok(ticks[5].includes('S'),'a changed pulse fetches the state at once');
 // 資産 → システムの状態: loaded only when asked for.
 await page.locator('.nav-btn[data-screen=assets]').click();assert.equal(seen.filter(x=>x==='h').length,0);
 await page.locator('.items-card').filter({hasText:'身代わり人形'}).waitFor();assert.match(await page.locator('.items-card').innerText(),/馬ボックス<b>[\s\S]*×2[\s\S]*\/item/);
 assert.match(await page.locator('.networth').innerText(),/20,000 KP/);assert.match(await page.locator('.flow-card').innerText(),/その他\s*\+5,000 KP[\s\S]*麻雀\s*−600 KP/);
 assert.equal(await page.locator('.owner-tools').count(),0,'owner menus are never drawn for other members');
 await page.locator('[data-action=load-health]').click();await page.locator('.health-card').filter({hasText:'1件の処理に問題があります'}).waitFor();
 assert.match(await page.locator('.health-card').innerText(),/競馬の精算\s*失敗中[\s\S]*連続失敗 2回[\s\S]*競馬の未精算の馬券\s*1枚/);
 for(const width of [320,390,1280]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'width '+width);}
 assert.deepEqual(errors,[]);
 console.log('Live Activity passed: full ledger history with signs and escaping, no retired Mリーグ tab, pulse polling ('+ticks.join(' ')+'), システムの状態, mobile layouts.');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await browser?.close();server.kill()});
