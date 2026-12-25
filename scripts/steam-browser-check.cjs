const {chromium,webkit}=require('playwright'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const server=spawn('python3',['-m','http.server','8813','--bind','127.0.0.1'],{cwd:require('node:path').join(__dirname,'..'),stdio:'ignore'});let browser;
(async()=>{
 for(let i=0;i<50;i++){try{if((await fetch('http://127.0.0.1:8813')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 const {createInitialState}=await import('../js/engine.js');const state={...createInitialState(),serverWallet:true,cash:0,selfUserId:'fixture-member',members:[],ledger:[]};
 // Use the Playwright-pinned full Chromium browser in CI, rather than an arbitrary
 // preinstalled system build. Local runners can explicitly set CHROMIUM_PATH.
 const engine=process.argv[2]||'chromium';browser=await(engine==='webkit'?webkit:chromium).launch(engine==='webkit'?{}:{...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{channel:'chromium'}),args:['--no-sandbox']});
 console.log('Steam browser engine:',engine,browser.version());
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});await ctx.addInitScript(()=>localStorage.setItem('keso-kp-session-v1','fixture-wallet-secret'));
 const status={available:true,enabled:false,account:null,apps:[{id:123,title:'Game <img src=x onerror=alert(1)>'}],games:[]};const link={state:'fixture-state',url:'https://steamcommunity.com/openid/login?fixture=1'};let verified=false,operations=0,failGame=true,statusDelay=0,failPending=false;
 await ctx.route('https://steamcommunity.com/**',async route=>{assert(!route.request().headers().authorization);assert(!route.request().url().includes('fixture-wallet-secret'));await route.fulfill({contentType:'text/html',body:'Steam login fixture'});});
 await ctx.route('https://valorant-results.tealeaforest.workers.dev/api/kp/**',async route=>{
  if(new URL(route.request().url()).pathname.endsWith('/items'))return route.fulfill({json:{running:[],box:[],tickets:[],relic:[]}});
  const path=new URL(route.request().url()).pathname;let result;
  assert.equal(route.request().headers().authorization,'Bearer fixture-wallet-secret');
  if(path.endsWith('/state'))result=state;
  else if(path.endsWith('/pulse'))result={pulse:'fixed'};
  else if(path.endsWith('/feed'))result={entries:[]};
  else if(path.endsWith('/steam/status')){if(statusDelay)await new Promise(r=>setTimeout(r,statusDelay));result=status;}
  else if(path.endsWith('/steam/library'))result={games:[{id:123,title:'Game <img src=x onerror=alert(1)>',playtimeMinutes:120},{id:456,title:'Another owned game',playtimeMinutes:90},{id:789,title:'Free owned game',playtimeMinutes:120}]};
  else if(path.endsWith('/steam/link'))result=link;
  else if(path.endsWith('/steam/pending')){if(failPending){failPending=false;await route.fulfill({status:400,json:{error:'接続が期限切れです。やり直してください。'}});return;}result={verified,steamId:verified?'76561198000000001':null,confirmed:false};}
  else if(path.endsWith('/steam/confirm')){assert.equal(route.request().postDataJSON().state,link.state);status.account={steamId:'76561198000000001',active:true};result=status;}
  else if(path.endsWith('/steam/game')){if(route.request().postDataJSON().app===789){await route.fulfill({status:400,json:{error:'無料・基本無料ゲームはSteam報酬の対象外です。'}});return;}if(failGame){failGame=false;await route.fulfill({status:400,json:{error:'Steamのゲーム詳細を公開してください。'}});return;}const body=route.request().postDataJSON();assert.equal(body.app,123);status.games=[{app:123,active:body.active,lastChecked:Date.now(),error:null}];result=status;}
  else if(path.endsWith('/steam/disconnect')){status.account.active=false;status.games[0].active=false;result={disconnected:true};}
  else if(path.endsWith('/operation')){operations++;throw Error('Steam never places a casino bet');}
  else throw Error('Unexpected API '+path);
  await route.fulfill({json:result});
 });
 const page=await ctx.newPage(),errors=[];page.on('crash',()=>console.error('Steam fixture Activity renderer crashed'));page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());await page.goto('http://127.0.0.1:8813');await page.locator('.title-start').click();await page.locator('.nav-btn[data-screen=play]').click();
 await page.locator('[data-action=steam-status]').click();await page.getByText('現在は入金されません。',{exact:false}).waitFor();await page.locator('[data-action=steam-link]').click();
 const popupPromise=page.waitForEvent('popup');await page.locator('[data-action=steam-open]').click();const popup=await popupPromise;await popup.getByText('Steam login fixture',{exact:true}).waitFor();assert.match(popup.url(),/^https:\/\/steamcommunity.com\/openid\/login/);await popup.close();await page.bringToFront();assert.match(page.url(),/^http:\/\/127\.0\.0\.1/);
 statusDelay=500;await page.locator('[data-action=steam-status]').click();await page.locator('[data-action=steam-status][disabled]').waitFor();assert.equal(await page.locator('[data-action=steam-status]').textContent(),'確認中…');await page.getByText('Steamでの本人確認はまだ届いていません。',{exact:false}).waitFor();assert.equal(await page.locator('[data-action=steam-confirm]').count(),0);assert.equal(await page.locator('[data-action=steam-status]').isEnabled(),true);statusDelay=0;
 failPending=true;await page.locator('[data-action=steam-status]').click();await page.getByText('接続が期限切れです。やり直してください。',{exact:true}).waitFor();assert.equal(await page.locator('[data-action=steam-status]').isEnabled(),true);
 // Recover the outstanding challenge across a mobile Activity reload.
 await page.reload({waitUntil:'domcontentloaded'});await page.locator('.title-start').click();await page.locator('.nav-btn[data-screen=play]').click();verified=true;await page.locator('[data-action=steam-status]').click();await page.locator('[data-action=steam-confirm]').click();await page.locator('[data-action=steam-library]').waitFor();await page.locator('[data-action=steam-library]').click();assert.equal(await page.locator('[data-action=steam-game][data-app="456"]').isDisabled(),true);await page.getByText('あと30分',{exact:false}).waitFor();await page.locator('[data-action=steam-game][data-app="789"]').click();await page.getByText('無料・基本無料ゲームはSteam報酬の対象外です。',{exact:true}).waitFor();assert.equal(status.games.length,0);await page.locator('#steam-game-search').fill('Game <img');
 await page.locator('[data-action=steam-game][data-app="123"]').click();await page.getByText('Steamのゲーム詳細を公開してください。',{exact:true}).waitFor();await page.locator('[data-action=steam-game][data-app="123"]').click();await page.getByText('監視中',{exact:false}).waitFor();assert.equal(await page.locator('.history-entry img').count(),0);
 status.enabled=true;status.dailyCap=5000;status.earnedToday=5000;status.remainingToday=0;state.cash=5000;state.ledger=[{id:'fixture-entry',kind:'steam',label:'Steam実績',detail:'Test achievement',delta:5000,time:Date.now()}];await page.locator('.nav-btn[data-screen=assets]').click();await page.locator('[data-action=refresh-kp]').click();await page.locator('.nav-btn[data-screen=play]').click();await page.getByText('Test achievement',{exact:false}).waitFor();
 for(const width of [320,390,1440]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);}
 status.games[0].active=false;status.games[0].error='free_game';await page.locator('[data-action=steam-status]').click();await page.getByText('監視停止：無料・基本無料ゲームは対象外です。',{exact:true}).waitFor();await page.getByText('残り 0 KP',{exact:false}).waitFor();await page.locator('[data-action=steam-disconnect]').click();await page.locator('[data-action=steam-link]').waitFor();assert.equal(state.cash,5000);assert.equal(operations,0);assert.deepEqual(errors,[]);
 console.log('Steam browser passed ('+engine+'): external login, visible pending/loading/expired feedback, reload recovery, explicit confirmation, owned-library search, 120-minute eligibility, free-game rejection, automatic pause notice, game selection, daily allowance, error/retry, ledger, mobile widths and disconnect without wallet changes.');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await browser?.close();server.kill();});
