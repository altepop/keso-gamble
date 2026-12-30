const {chromium,webkit}=require('playwright'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process'),{existsSync}=require('node:fs');
const server=spawn('python3',['-m','http.server','8794','--bind','127.0.0.1'],{cwd:require('node:path').join(__dirname,'..'),stdio:'ignore'});let browser;
(async()=>{
 for(let i=0;i<50;i++){try{if((await fetch('http://127.0.0.1:8794')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 const {playSlot}=await import('../js/casino-more.js');
 const {privateSlotRng}=await import('../js/private-casino-rules.js');
 const {createInitialState,MARKET}=await import('../js/engine.js');const state={...createInitialState(),serverWallet:true,privateCasino:true,cash:10000,selfUserId:'owner',members:[],ledger:[]};
 const engine=process.argv[2]||'chromium';browser=await(engine==='webkit'?webkit:chromium).launch(engine==='webkit'?{}:{executablePath:existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined,args:['--no-sandbox']});
 const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});await ctx.addInitScript(()=>localStorage.setItem('keso-kp-session-v1','fixture'));
 let ops=0,rejectNextShock=false,failNextState=false;const errors=[],bodies=[],shocks=[];
 await ctx.route('https://valorant-results.tealeaforest.workers.dev/api/kp/**',async route=>{
  if(new URL(route.request().url()).pathname.endsWith('/items'))return route.fulfill({json:{running:[],box:[],tickets:[],relic:[]}});
  const path=new URL(route.request().url()).pathname;let result;
  if(path.endsWith('/state')){if(failNextState){failNextState=false;await route.fulfill({status:503,json:{error:'一時的に更新できません',retryable:true}});return;}result=state;}
  else if(path.endsWith('/pulse'))result={pulse:'fixed'};
  else if(path.endsWith('/feed'))result={entries:[]};
  else if(path.endsWith('/private/race')){
   result={id:Date.now()+600000,name:'確認用レース',closeAt:Date.now()+500000,hash:'fixture',order:[{number:3,name:'<img src=x onerror=alert(1)>',win:34,place:15},{number:1,name:'馬1',win:25,place:13}]};
  }else if(path.endsWith('/private/casino')){
   result={days:7,games:[{name:'マインズ',rounds:120,bet:1200000,net:880000}],members:[{name:'<b>A</b>',rounds:120,bet:1200000,net:880000}],forced:{name:'裏モード',rounds:3,bet:300,net:900},mines:[{name:'<b>A</b>',bet:1200000,net:880000,rounds:120,cells:400,hits:60,expected:110.4,sigma:5.2}],top:[{name:'<b>A</b>',at:1,bet:100000,mines:10,opened:4,net:798000}]};
  }else if(path.endsWith('/private/mahjong')){
   const member=new URL(route.request().url()).searchParams.get('member'),one={user:'100000000000000002',name:'<b>確認用</b>',matches:3,at:Date.now()};
   const kind={ranks:[1,1,1,0],net:5000,hands:12,wins:4,dealt:1,riichi:3,called:5,wonPoints:20000,dealtPoints:3900};
   result=member?{member:one,stats:{since:1,last:'',east:kind,hanchan:{...kind,ranks:[0,0,0,0],hands:0},best:null,streak:0,bestStreak:1,habit:{since:1,sums:{hands:12,wins:4,points:20000,dealt:1,riichi:3,canRiichi:4,ready:6,readyTurn:54,turns:100,advance:88,threat:12,push:3,chances:20,calls:6,called:5,honor:8,honorCut:4,dora:9,doraCut:2},yaku:{立直:3}}},record:'KISHIN1:'+'A'.repeat(3000)}:{members:[one]};
  }else if(path.endsWith('/operation')){
   const body=route.request().postDataJSON();
   if(body.action==='stock-shock'){
    if(rejectNextShock){rejectNextShock=false;await route.fulfill({status:403,json:{error:'操作権限を確認できません',retryable:false}});return;}
    const {symbol,direction,strength}=body.args;shocks.push({...body.args,id:body.id});
    const before=state.prices[symbol],after=Math.round(before*(direction==='up'?1+strength/100:1-strength/100));
    state.prices[symbol]=after;
    await route.fulfill({json:{result:{symbol,direction,strength,before,after,version:shocks.length,headline:body.args.headline??(body.args.eventId==='keso-down-1'?'本社の唯一のWi-Fiが電子レンジに敗北、決算発表中断':'架空ニュース'),replayed:false}}});return;
   }
   assert.equal(body.action,'private-casino');bodies.push(body.args);
   if(body.args.game==='slot'&&body.args.hand.startsWith('temple')){
    const {done}=playSlot(state,body.args.amount,privateSlotRng(body.args.hand,()=>500));
    await route.fulfill({json:{result:{done},operationSource:'owner-casino'}});return;
   }
   if(body.args.game!=='roulette'){state.cash+=124500;await route.fulfill({json:{result:{hand:null,done:{game:'video-poker',bet:500,hand:'royal',payout:125000,net:124500}},operationSource:'owner-casino'}});return;}assert.deepEqual(body.args,{game:'roulette',amount:500,number:7});ops++;await new Promise(r=>setTimeout(r,250));state.cash+=17500;result={result:{type:'number',choice:7,outcome:7,amount:500,payout:18000},operationSource:'owner-casino'};
  }else throw Error('Unexpected API '+path);
  await route.fulfill({json:result});
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));let nativeDialogs=0;page.on('dialog',d=>{nativeDialogs++;d.accept();});await page.goto('http://127.0.0.1:8794');await page.locator('.title-start').click();await page.locator('.nav-btn[data-screen=assets]').click();
 await page.locator('.private-casino summary').click();await page.locator('#private-amount').fill('500');await page.locator('#private-number').fill('7');
 const button=page.locator('[data-action=private-round]');await button.evaluate(el=>{el.click();el.click();});await page.waitForFunction(()=>document.querySelector('.networth').textContent.includes('27,500'));assert.equal(ops,1);
 assert.equal(await page.locator('#private-amount').inputValue(),'500');assert.equal(await page.locator('#private-number').inputValue(),'7');
 await page.locator('.private-casino-review summary').click();await page.locator('[data-action="private-casino-review"][data-days="7"]').click();
 const review=page.locator('.private-casino-review');await review.locator('table').first().waitFor();assert.equal(await review.locator('b').count(),0);assert.match(await review.innerText(),/確率より勝ちすぎ/);assert.match(await review.innerText(),/173\.3%/);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));if(process.env.REVIEW_SHOT)await review.screenshot({path:process.env.REVIEW_SHOT});
 await page.locator('.private-mahjong summary').first().click();await page.locator('[data-action="private-mahjong"]').click();await page.locator('[data-action="private-mahjong-member"]').click();
 const table=page.locator('.private-mahjong');await table.locator('.habit-board').waitFor();assert.equal(await table.locator('b b').count(),0);assert.equal(await table.locator('[data-action="mahjong-habit-share"]').count(),0,"another member's style is not posted from here");
 assert.match(await table.locator('textarea').inputValue(),/^KISHIN1:A{3000}\n傾向:\{/);await table.locator('[data-action="private-mahjong-copy"]').click();await table.locator('[role=status]').waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);if(process.env.SHOT)await table.screenshot({path:process.env.SHOT});
 await page.locator('[data-action=private-race]').click();await page.locator('.private-casino').filter({hasText:'確認用レース'}).waitFor();assert.match(await page.locator('.private-casino').innerText(),/3番 <img/);assert.equal(await page.locator('.private-casino img').count(),0);
 // A hand from the table: the game switch shows that game's hands and sends only the chosen one.
 await page.locator('#private-game').selectOption('poker');await page.locator('#private-hand').waitFor();
 assert.equal(await page.locator('#private-number').count(),0);assert.equal(await page.locator('#private-hand option').count(),9);
 await page.locator('#private-hand').selectOption('royal');await page.locator('[data-action=private-round]').click();
 await page.waitForFunction(()=>document.querySelector('.networth').textContent.includes('152,000'));
 assert.deepEqual(bodies.at(-1),{game:'poker',amount:500,hand:'royal'});
 await page.locator('#private-game').selectOption('chinchiro');assert.match(await page.locator('#private-hand').innerText(),/ピンゾロ[\s\S]*シゴロ/);
 // Force and WATCH the feature game from the owner menu without placing a second wager.
 await page.locator('#private-game').selectOption('slot');
 assert.match(await page.locator('#private-hand').innerText(),/黄金神殿/);
 await page.locator('#private-hand').selectOption('temple');
 await page.locator('#private-amount').fill('100');
 await page.locator('[data-action=private-round]').click();
 await page.locator('.maya-scene').waitFor();
 assert.equal(await page.locator('.maya-cell').count(),15);
 assert.deepEqual(bodies.at(-1),{game:'slot',amount:100,hand:'temple'});
 assert.equal(state.cash,152200,'feature settled once on the server');
 // The scene redraws every second and ends by itself. A slow browser can run out of scene while click() waits for a
 // still button, so press it at once; casino-more-browser-check presses the same button with a real click.
 await page.locator('[data-action=slot-feature-skip]').dispatchEvent('click');
 await page.locator('.slot-win-scene').waitFor();
 assert.match(await page.locator('.slot-win-scene').innerText(),/FEATURE WIN/);
 await page.locator('[data-action=slot-close-reveal]').first().click();
 await page.locator('.nav-btn[data-screen=assets]').click();
 await page.locator('.private-casino summary').click();
 await page.locator('#private-game').selectOption('slot');
 await page.locator('#private-hand').selectOption('temple-grand');
 await page.locator('#private-amount').fill('100');
 await page.locator('[data-action=private-round]').click();
 await page.locator('.maya-scene').waitFor();
 assert.equal(await page.locator('.maya-cell').count(),15);
 assert.equal(state.cash,172100,'200x grand settled once');
 assert.deepEqual(bodies.at(-1),{game:'slot',amount:100,hand:'temple-grand'});
 await page.locator('[data-action=slot-feature-skip]').dispatchEvent('click');
 await page.locator('.slot-win-scene').waitFor();
 assert.match(await page.locator('.slot-win-scene').innerText(),/GOLDEN WIN/);
 assert.equal(state.cash,172100,'replaying cannot award twice');
 await page.locator('[data-action=slot-close-reveal]').first().click();
 await page.locator('.nav-btn[data-screen=assets]').click();
 await page.locator('.private-casino summary').click();
 // Owner-only stock operator in the same private area: actual click, request and shared price refresh.
 await page.locator('details.asset-card.rules').filter({hasText:'裏モード：株価オペレーター'}).locator('summary').click();
 assert.equal(await page.locator('#admin-stock-symbol option').count(),MARKET.length,'stock operator options follow current market catalog');
 await page.locator('#admin-stock-symbol').selectOption('keso');
 await page.locator('#admin-stock-direction').selectOption('down');
 await page.locator('#admin-stock-strength').selectOption('50');
 await page.locator('#admin-stock-news').selectOption('keso-down-1');
 assert.match(await page.locator('.stock-story-preview').first().innerText(),/電子レンジ/);
 await page.locator('[data-action=stock-shock]').click();
 await page.locator('.stock-shock-confirmation').waitFor();
 assert.equal(shocks.length,0,'first tap must not send a stock mutation');
 assert.equal(nativeDialogs,0,'stock action must not trigger native confirm in Discord iOS');
 assert.match(await page.locator('.stock-shock-confirmation').innerText(),/50%急落/);
 assert.match(await page.locator('.stock-shock-confirmation').innerText(),/Wi-Fi/);
 await page.locator('[data-action=stock-shock-cancel]').click();
 assert.equal(await page.locator('.stock-shock-confirmation').count(),0,'cancel must not send a stock mutation');
 assert.equal(shocks.length,0);
 await page.locator('[data-action=stock-shock]').click();
 await page.locator('[data-action=stock-shock-approve]').click();
 await page.waitForFunction(()=>document.querySelector('#stock-shock-notice')?.textContent?.includes('株価操作を受け付けました'));

 assert.match(await page.locator('#stock-shock-notice').innerText(),/50%下落.*1,200 KP → 600 KP/);
 assert.equal(await page.locator('#stock-shock-direction').count(),0,'the operator should use the admin-stock-direction field');
 assert.equal(await page.locator('#admin-stock-direction').inputValue(),'down');
 assert.equal(await page.locator('#admin-stock-strength').inputValue(),'50');
 assert.deepEqual(shocks.map(({id,...args})=>args),[{symbol:'keso',direction:'down',strength:50,eventId:'keso-down-1'}]);
 assert.match(await page.locator('#stock-shock-notice').innerText(),/Wi-Fi/);
 assert.equal(state.cash,172100,'admin stock action cannot credit the wallet');
 // Success should remain readable even after the 1.8-second toast disappears.
 await page.waitForTimeout(2000);
 assert.match(await page.locator('#stock-shock-notice').innerText(),/株価操作を受け付けました/);
 // Definitively rejected operations must never show a new success acknowledgement.
 await page.locator('#admin-stock-direction').selectOption('up');
 await page.locator('#admin-stock-strength').selectOption('10');
 rejectNextShock=true;
 await page.locator('[data-action=stock-shock]').click();
 await page.locator('[data-action=stock-shock-approve]').click();
 await page.waitForFunction(()=>document.querySelector('#stock-shock-notice')?.textContent?.includes('受け付けられませんでした'));
 assert.equal(await page.locator('#stock-shock-notice').evaluate(el=>el.classList.contains('error')),true);
 assert.equal(state.prices.keso,600,'rejected operation cannot change the market');
 // Operation success followed by a failed state refresh must still be acknowledged.
 failNextState=true;
 await page.locator('[data-action=stock-shock]').click();
 await page.locator('[data-action=stock-shock-approve]').click();
 await page.waitForFunction(()=>document.querySelector('#stock-shock-notice')?.textContent?.includes('再取得に失敗しました'));
 assert.match(await page.locator('#stock-shock-notice').innerText(),/株価操作を受け付けました/);
 assert.equal(state.prices.keso,660);
 assert.equal(await page.locator('#stock-shock-notice').evaluate(el=>el.classList.contains('warning')),true);
 // Custom absurd bulletin is sent only once and its text survives confirmation.
 await page.locator('#admin-stock-news').selectOption('custom');
 await page.locator('#admin-stock-headline').fill('リソ寿司、月面で回転寿司を開業');
 await page.locator('#admin-stock-body').fill('月面に寿司レーンを設置したところ、皿が無重力で飛び回り、宇宙飛行士に大人気となった。');
 await page.locator('#admin-stock-symbol').selectOption('riso');
 await page.locator('#admin-stock-news').selectOption('custom');
 await page.locator('#admin-stock-headline').fill('リソ寿司、月面で回転寿司を開業');
 await page.locator('#admin-stock-body').fill('月面に寿司レーンを設置したところ、皿が無重力で飛び回り、宇宙飛行士に大人気となった。');
 await page.locator('[data-action=stock-shock]').click();
 await page.waitForFunction(()=>document.querySelector('.stock-shock-confirmation')?.textContent?.includes('月面で回転寿司'));
 await page.locator('[data-action=stock-shock-approve]').click();
 await page.waitForFunction(()=>document.querySelector('#stock-shock-notice')?.textContent?.includes('月面で回転寿司'));
 assert.deepEqual(shocks.at(-1).headline,'リソ寿司、月面で回転寿司を開業');
 assert.equal(shocks.at(-1).eventId,'custom');
 for(const width of [320,390,1440]){await page.setViewportSize({width,height:844});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);}
 delete state.privateCasino;state.selfUserId='other';await page.reload();await page.locator('.title-start').click();await page.locator('.nav-btn[data-screen=assets]').click();assert.equal(await page.locator('.private-casino').count(),0);assert.equal(await page.locator('#private-number').count(),0);assert.equal(await page.locator('[data-action=stock-shock]').count(),0);assert.deepEqual(errors,[]);
 console.log('Private casino passed ('+engine+'): owner controls, exact request, double-click guard, draft preservation, escaped race preview, no menu for other users, mobile/desktop. Fixture balances only.');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await browser?.close();server.kill();});
