// マインズ・スロット・ビデオポーカー・バカラ in the demo wallet, with the browser's crypto rigged so every outcome is known.
const {chromium}=require('playwright');const assert=require('node:assert/strict');const {spawn}=require('node:child_process');const {existsSync}=require('node:fs');const path=require('node:path');
const port=18769,server=spawn('python3',['-m','http.server',String(port),'--bind','127.0.0.1'],{cwd:path.join(__dirname,'..'),stdio:'ignore'});let browser;
(async()=>{
 for(let i=0;i<40;i++){try{if((await fetch(`http://127.0.0.1:${port}`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 await context.addInitScript(()=>{for(const name of ['Audio','AudioContext','RTCPeerConnection'])Object.defineProperty(window,name,{value:()=>{throw Error('media requested')}});});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(8000);
 // The next single-number draws come from this list; everything else stays random.
 const rig=numbers=>page.evaluate(numbers=>{window.__rig=numbers;if(!window.__rigged){const original=crypto.getRandomValues.bind(crypto);crypto.getRandomValues=a=>{if(window.__rig.length&&a.length===1){a[0]=window.__rig.shift();return a;}return original(a);};window.__rigged=true;}},numbers);
 const cash=async()=>Number((await page.locator('.topbar .badge').first().innerText()).replace(/[^\d]/g,''));
 const until=async(check,label)=>{for(let i=0;i<80;i++){if(await check())return;await new Promise(r=>setTimeout(r,50));}assert.fail(label);};
 const cashIs=n=>until(async()=>await cash()===n,`cash ${n}`);
 const count=(selector,n)=>until(async()=>await page.locator(selector).count()===n,`${selector} ×${n}`);
 const game=id=>page.locator(`.casino-games [data-casino-game=${id}]`).click();
 const noOverflow=async label=>{
  for(const width of [320,390,1280]){
   await page.setViewportSize({width,height:844});
   // A viewport change may finish before its media queries have been painted.
   await page.waitForFunction(width=>{
    const screen=document.querySelector('.screen'),nav=document.querySelector('.bottom-inner');
    return innerWidth===width&&getComputedStyle(screen).maxWidth===(width>=1024?'none':'520px')&&Math.abs(screen.getBoundingClientRect().width-nav.getBoundingClientRect().width)<2;
   },width);
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   const wide=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth?`${document.documentElement.scrollWidth}: ${[...document.querySelectorAll('.screen *')].filter(e=>e.getBoundingClientRect().right>innerWidth+.5).slice(0,6).map(e=>e.tagName+'.'+(e.getAttribute('class')??'')+' '+Math.round(e.getBoundingClientRect().right)).join(', ')}`:'');assert.equal(wide,'',`${label} at ${width}px: ${wide}`);
  }
  await page.setViewportSize({width:390,height:844});
 };
 // Reels lock left to right; a matching pair holds the last one, the balance waits for it, and the quick stop skips the wait.
 const slotPlayback=async()=>{
  await page.emulateMedia({reducedMotion:'no-preference'});await game('slot');await page.locator('#slot-amount').fill('100');
  const spin=async(draws,skip=false)=>{
   const before=await cash();await rig(draws);
   await page.evaluate(()=>{window.__slot=[];const t0=performance.now();let seen=-1;window.__slotTimer=setInterval(()=>{const reels=[...document.querySelectorAll('.slot-reel')],n=reels.filter(r=>!r.classList.contains('spinning')).length;if(document.querySelector('.slot-pull')?.textContent.includes('回す')&&seen<3)return;if(n!==seen){seen=n;window.__slot.push({n,left:reels.every((r,i)=>r.classList.contains('spinning')===(i>=n)),at:performance.now()-t0,cash:document.querySelector('.badge').textContent,status:document.querySelector('.casino-stage-status')?.textContent??''});}},8);});
   await page.locator('[data-action=slot]').click();
   if(skip)await page.locator('.slot-pull[data-action=casino-skip]').click();
   await page.locator('.casino-verdict,.slot-ceremony').first().waitFor();
   const log=await page.evaluate(()=>{clearInterval(window.__slotTimer);return window.__slot;});
  if(!skip)assert.deepEqual(log.map(x=>x.n),[0,1,2,3]);
   assert.ok(log.every(x=>x.left),'left to right');assert.equal(new Set(log.map(x=>x.cash)).size,1,'the balance does not move before the reels stop');
   return {log,before,wait:log.at(-1).at-(log.find(x=>x.n===2)??log.at(-1)).at};
  };
  const lose=await spin([0,6,11]);await cashIs(lose.before-100);                       // 🍒🍋🔔
  const pair=await spin([18,18,0]);await cashIs(pair.before-100);                      // 7️⃣7️⃣🍒
  assert.match(pair.log[2].status,/リーチ！ あと1つで100倍/);
  assert.ok(lose.wait<900&&pair.wait>1500&&pair.wait>lose.wait+900,`pair holds longer: ${lose.wait} / ${pair.wait}`);
  const quick=await spin([18,18,0],true);await cashIs(quick.before-100);
  assert.ok(quick.log.at(-1).at<pair.log.at(-1).at-900,'quick stop skips the wait');
  await page.emulateMedia({reducedMotion:'reduce'});await page.locator('[data-action=slot]:not([disabled])').waitFor();
 };
 await page.goto(`http://127.0.0.1:${port}`);await page.locator('.title-start').click();
 await page.locator('.nav-btn[data-screen=race]').click();await page.locator('.sub-tab[data-screen=casino]').click();
 assert.deepEqual(await page.locator('.casino-games [data-casino-game]').evaluateAll(tabs=>tabs.map(t=>t.dataset.casinoGame)),
  ['roulette','chinchiro','blackjack','mines','slot','poker','baccarat','pachinko','mahjong']);
 const start=await cash();

 // マインズ: two safe cells, then cash out at the shown multiplier.
 await game('mines');await page.locator('#mines-amount').fill('1000');await page.locator('[data-mines-count="3"]').click();
 await page.locator('[data-action=mines-start]').click();await cashIs(start-1000);
 assert.equal(await page.locator('[data-action=mines-cashout]').isDisabled(),true,'nothing to cash out before a pick');
 await rig([24]);await page.locator('[data-cell="0"]').click();await count('.mines-cell.safe',1);
 await rig([23]);await page.locator('[data-cell="1"]').click();await count('.mines-cell.safe',2);
 assert.match(await page.locator('.mines-info').innerText(),/1\.25倍/);
 await rig([0,0,0]);await page.locator('[data-action=mines-cashout]').click();
 await page.locator('.casino-verdict').filter({hasText:'倍で降りた'}).waitFor();
 assert.equal(await page.locator('.mines-cell.bomb').count(),3);await cashIs(start-1000+1250);
 // A mine on the first pick.
 await page.locator('[data-action=mines-start]').click();await count('button.mines-cell',25);
 await rig([0,0,0]);await page.locator('[data-cell="12"]').click();
 await page.locator('.casino-verdict').filter({hasText:'地雷を踏んだ'}).waitFor();await cashIs(start-1000+1250-1000);
 // Taps made while a pick is being answered are kept in order; 降りる drops the ones not sent yet.
 const tap=(...cells)=>page.evaluate(cells=>{for(const c of cells)document.querySelector(c==='out'?'[data-action=mines-cashout]:not([disabled])':`button[data-cell="${c}"]:not([disabled])`)?.click();},cells);
 const queued=await cash();
 await page.locator('[data-action=mines-start]').click();await count('button.mines-cell',25);
 await rig([24,23,22]);await tap(0,6,6,12);await count('.mines-cell.safe',3);
 await rig([21,0,0,0]);await tap(18,24,'out');
 await page.locator('.casino-verdict').filter({hasText:'倍で降りた'}).waitFor();
 assert.equal(await page.locator('.mines-cell.safe').count(),4,'24 was never opened');assert.ok(await cash()>queued);
 // A mine ends the round: the cells behind it stay closed.
 await page.locator('[data-action=mines-start]').click();await count('button.mines-cell',25);
 await rig([0,0,0]);await tap(3,4,5);await page.locator('.casino-verdict').filter({hasText:'地雷を踏んだ'}).waitFor();
 assert.equal(await page.locator('.mines-cell.safe').count(),0);
 await page.evaluate(()=>new Promise(r=>setTimeout(r,200)));await rig([]);
 await noOverflow('mines');

 await slotPlayback();
 // スロット: 💎💎💎 in demo pays 300×; KP and relic popups are hidden until the celebration closes.
 let before=await cash();
 await game('slot');assert.match(await page.locator('.slot-jackpot').innerText(),/本番口座限定/);
 await page.locator('#slot-amount').fill('100');await rig([20,20,20]);await page.locator('[data-action=slot]').click();
 await page.locator('.slot-win-scene').waitFor();
 assert.match(await page.locator('.slot-win-scene').innerText(),/GOLDEN WIN/);
 assert.equal(await cash(),before,'pre-spin cash remains visible until the tier celebration closes');
 await page.locator('[data-action=slot-close-reveal]').first().click();
 await page.locator('.casino-verdict').waitFor();await count('.slot-reel[aria-label="💎"]',3);await cashIs(before-100+30000);
 // 💎💎🍒 launches a 5x3, server-drawn respin feature; all coins are settled ONCE.
 before=await cash();await rig([20,20,0,...Array(24).fill(0)]);await page.locator('[data-action=slot]').click();
 await page.locator('.maya-scene').waitFor();assert.equal(await cash(),before,'temple respins must not reveal settled KP early');
 assert.equal(await page.locator('.maya-cell').count(),15,'full 5x3 board');
 assert.equal(await page.locator('.maya-cell.locked').count(),6,'six initial locked coins');
 assert.equal(await page.locator('[data-action=slot-open-altar]').count(),0,'no old altar picker');
 assert.match(await page.locator('.maya-respin-left').innerText(),/3/);
 await noOverflow('maya feature');
 await page.locator('[data-action=slot-feature-skip]').click();
 await page.locator('.slot-win-scene.from-temple').waitFor();
 assert.match(await page.locator('.slot-win-scene').innerText(),/GOLDEN WIN/);
 assert.equal(await cash(),before,'even the skip-to-win screen keeps the result concealed until close');
 await page.locator('[data-action=slot-close-reveal]').first().click();await cashIs(before-100+20000);
 assert.equal(await page.locator('.slot-ceremony').count(),0);
 await noOverflow('slot');

 // ビデオポーカー: A-4 of spades held, a 6 of spades drawn: a flush.
 before=await cash();
 await game('poker');await page.locator('#vp-amount').fill('200');await rig([0,0,0,0,0]);await page.locator('[data-action=vp-deal]').click();
 await count('button.vp-card',5);await cashIs(before-200);
 for(const i of [0,1,2,3]){await page.locator(`[data-vp-hold="${i}"]`).click();await count('.vp-card.held',i+1);}
 await rig([0]);await page.locator('[data-action=vp-draw]').click();
 await page.locator('.casino-verdict').filter({hasText:'フラッシュ'}).waitFor();await cashIs(before-200+1000);
 await noOverflow('poker');

 // バカラ: player 8 (a natural) against banker 7.
 before=await cash();
 await game('baccarat');await page.locator('#baccarat-amount').fill('500');await rig([7,12,2,3]);await page.locator('[data-action=baccarat][data-side=player]').click();
 await page.locator('.casino-verdict').filter({hasText:'プレイヤーの勝ち'}).waitFor();await cashIs(before+500);
 assert.match(await page.locator('.bac-side.won').innerText(),/プレイヤー\s*8/);
 await noOverflow('baccarat');

 before=await cash();
 await game('pachinko');
 assert.equal(await page.getByRole('link',{name:'試し打ちする'}).getAttribute('href'),'./tools/pachinko-demo/');
 assert.equal(await page.getByRole('link',{name:'暫定条件と精算例'}).getAttribute('href'),'./tools/pachinko-records/');
 assert.equal(await page.locator('[data-action=pachinko-start]').count(),0);
 await cashIs(before);
 await noOverflow('pachinko');
 await game('mahjong');
 assert.equal(await page.getByRole('button',{name:/練習/}).count(),0,'there is no practice table');
 assert.match(await page.locator('.asset-list').innerText(),/KP口座につなぐと打てます/);
 await cashIs(before);await noOverflow('mahjong');
 await game('roulette');
 await page.locator('#wheel').waitFor();
 await cashIs(before);

 // 鬼神卓: a live fixture wallet, with every deal and move answered by the server's own session code.
 const {createInitialState}=await import('../js/engine.js');
 const {createEastSession,baselineEastCpu}=await import('../services/valorant-results/src/mahjong-east-session.js');
 const table=await createEastSession({seed:17,entry:5000,chooseCpu:baselineEastCpu()}),moves=[];
 const wallet={...createInitialState(),serverWallet:true,cash:24000,selfUserId:'one',members:[{id:'one',name:'本人'}],ledger:[],voiceRewards:{enabled:true,connected:true,amount:15,dailyCap:720,earned:0},quizRates:{DAILY:100,SURVIVAL:100}};
 const live=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 await live.addInitScript(()=>localStorage.setItem('keso-kp-session-v1','mahjong-fixture'));
 await live.route('https://valorant-results.tealeaforest.workers.dev/api/kp/**',async route=>{
  const url=new URL(route.request().url()).pathname;let json={};
  if(url.endsWith('/state'))json=wallet;
  else if(url.endsWith('/pulse'))json={pulse:'fixed'};
  else if(url.endsWith('/items'))json={running:[],box:[],tickets:[],relic:[]};
  else if(url.endsWith('/feed'))json={entries:[]};
  else if(url.endsWith('/mahjong-east')){
   if(route.request().method()==='POST'){const op=route.request().postDataJSON();moves.push(op);json={session:{matchId:'fixture',...await table.move(op)}};}
   else json={canStart:true,session:{matchId:'fixture',...table.snapshot()}};
  }else if(url.endsWith('/operation'))throw Error('this check must not charge a wallet');
  await route.fulfill({json});
 });
 {
 const page=await live.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(8000);
 await page.goto(`http://127.0.0.1:${port}`);await page.locator('.title-start').filter({hasText:'24,000'}).click();
 await page.locator('.nav-btn[data-screen=race]').click();await page.locator('.sub-tab[data-screen=casino]').click();await page.locator('.casino-games [data-casino-game=mahjong]').click();
 // Observe every paint during remounts, including the frame before a delayed stylesheet would arrive.
 await page.evaluate(()=>{
  window.tileFrames={visible:0,oversized:0};
  window.watchTiles=()=>{
   const root=document.querySelector('east-board')?.shadowRoot;
   for(const img of root?.querySelectorAll('.tile img')||[]){
    if(getComputedStyle(img).visibility!=='visible')continue;
    const box=img.getBoundingClientRect();
    if(box.width>0)window.tileFrames.visible++;
    if(box.width>100||box.height>125)window.tileFrames.oversized++;
   }
   window.tileWatch=requestAnimationFrame(window.watchTiles);
  };
  window.watchTiles();
 });
 await page.getByRole('button',{name:'鬼神卓を開く'}).click();
 await page.locator("[data-n=win]").click(); await page.locator(".mb-auto.on").waitFor();
 await page.locator("[data-n=win]").click(); await page.locator(".mb-center").click(); await page.locator(".mb-cs .diff").first().waitFor();
 await page.locator('.mahjong-hand').waitFor();
 await page.locator(".mb-hand .pick").first().click();assert.equal(moves.length,0,'the first tap only selects');
 await page.locator(".mb-hand .selected").click();await until(async()=>moves.length===1,'one discard sent');
 await page.locator('.mahjong-hand').waitFor();
 for(const width of [320,390,1280]){await page.setViewportSize({width,height:844});await page.waitForTimeout(150);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'mahjong table at '+width);}
 const frames=await page.evaluate(()=>{cancelAnimationFrame(window.tileWatch);return window.tileFrames;});
 assert.ok(frames.visible>0);assert.equal(frames.oversized,0);
 console.log('Mahjong tile samples',frames);
 await page.locator("[data-cmd=board-close]").click();await page.getByRole('button',{name:'対局を再開'}).waitFor();
 }
 await live.close();

 assert.deepEqual(errors,[]);
 console.log('More casino passed: mines safe picks, cash-out and a mine, slot 💎💎💎, three-altar temple bonus and GOLDEN WIN, video poker hold and draw, baccarat natural, 320/390/1280 widths.');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await browser?.close();server.kill()});
