// クラウドファンディング in the Activity against a mocked Worker: the home's board, choosing a reward, the confirmation,
// exactly one payment, starting a project, and narrow layouts.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),{spawn}=require('node:child_process'),{existsSync}=require('node:fs'),path=require('node:path');
const server=spawn('python3',['-m','http.server','8799','--bind','127.0.0.1'],{cwd:path.join(__dirname,'..'),stdio:'ignore'});let browser;
(async()=>{
 const {createInitialState}=await import('../js/engine.js');
 for(let n=0;n<50;n++){try{if((await fetch('http://127.0.0.1:8799')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 const state={...createInitialState(),cash:20000,serverWallet:true,selfUserId:'one',members:[{id:'one',name:'本人'}],claims:[],directives:[],ledger:[]};
 const project={id:'p1',title:'黄金の馬がほしい',owner:'甲',mine:false,goal:50000,raised:36000,backers:2,need:1,funded:false,startedAt:Date.now()-1000,endsAt:Date.now()+3*86400000};
 const page={projects:[{...project,supporters:['乙','丙']}],canStart:true,categories:[{id:'horse',emoji:'🐎',name:'馬'},{id:'order',emoji:'⚑',name:'指名・回避'}],
  items:[{id:'horse-normal',cat:'horse',emoji:'🐎',name:'馬ボックス ノーマル',detail:'My馬を1頭。名前は受け取る時に付ける',base:3000,off:40,price:1800,limited:false,counts:[1,2,3]},{id:'horse-gold',cat:'horse',emoji:'🐎',name:'馬ボックス ゴールド',detail:'My馬を1頭',base:60000,off:40,price:36000,limited:false,counts:[1]},{id:'order-unrated',cat:'order',emoji:'⚑',name:'アンレ指名券',detail:'相手を選んでアンレを指名',base:20000,off:30,price:14000,limited:false,counts:[1,2,3]}]};
 const ops=[],starts=[],errors=[];
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),args:['--no-sandbox']});
 const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 await ctx.addInitScript(()=>localStorage.setItem('keso-kp-session-v1','a'.repeat(48)));
 await ctx.route('https://valorant-results.tealeaforest.workers.dev/api/kp/**',async route=>{
  const p=new URL(route.request().url()).pathname,post=route.request().method()==='POST';let result;
  if(p.endsWith('/state'))result=state;else if(p.endsWith('/pulse'))result={pulse:'x'};
  else if(p.endsWith('/feed'))result={entries:[],wins:[],losses:[],funds:[project],revision:1};
  else if(p.endsWith('/items'))result={running:[],box:[],tickets:[],relic:[]};
  else if(p.endsWith('/funds')){if(post){starts.push(route.request().postDataJSON());page.canStart=false;}result=page;}
  else if(p.endsWith('/operation')){const body=route.request().postDataJSON();ops.push(body);state.cash-=3600;page.projects[0].raised+=1800;page.projects[0].backers=3;page.projects[0].supporters.push('本人');result={result:{fundPledge:{}}};}
  else return route.fulfill({status:404,json:{error:'Not found'}});
  await route.fulfill({json:result});
 });
 const g=await ctx.newPage();g.on('pageerror',e=>errors.push(e.message));
 await g.goto('http://127.0.0.1:8799');await g.locator('.title-start').click();
 const slide=g.locator('.hero-fund').first();await slide.waitFor();assert.match(await g.locator('.home-hero').innerText(),/黄金の馬がほしい[\s\S]*72%[\s\S]*あと14,000 KPで達成/);
 await g.locator('.hero-slide.hero-fund .hero-cta').first().click();
 await g.locator('.fund-card').waitFor();assert.equal(await g.locator('.sub-tab.active').innerText(),'支援');assert.match(await g.locator('.fund-card').innerText(),/乙、丙/);
 const fits=async()=>{for(const width of [320,390,1280]){await g.setViewportSize({width,height:844});/* the header and the tabs settle a moment after a resize */await g.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth&&document.querySelector('.sub-tab.active').getBoundingClientRect().right<=innerWidth,undefined,{timeout:4000}).catch(()=>assert.fail('the page or its open tab is too wide at '+width));}await g.setViewportSize({width:390,height:844});};
 await fits();assert.match(await g.locator('.gifts').innerText(),/最大40%安い[\s\S]*馬ボックス ノーマル/);
 await g.locator('.gift-cats [data-cat=order]').click();await g.locator('.gift[data-item=order-unrated]').click();await g.locator('.fund-item[data-fund-item=order-unrated]').waitFor();assert.equal(await g.locator('.gifts').count(),0,'the rewards are not listed twice');assert.equal(ops.length,0);
 await g.locator('[data-action=fund-open]').click();assert.equal(await g.locator('.gifts').count(),1);await g.locator('[data-action=fund-open]').click();await g.locator('.fund-cats [data-cat=horse]').click();await fits();
 await g.locator('[data-item=horse-gold]').click();await g.locator('.toast').filter({hasText:'KPが足りません'}).waitFor();assert.equal(await g.locator('.fund-confirm').count(),0);
 await g.locator('[data-item=horse-normal][data-qty="2"]').click();assert.match(await g.locator('.fund-confirm').innerText(),/×2[\s\S]*3,600 KPを支援する/);assert.equal(ops.length,0,'nothing is paid before the confirmation');await fits();
 assert.ok(await g.evaluate(()=>document.querySelector('[data-action=fund-approve]').getBoundingClientRect().bottom<=document.querySelector('.bottom-nav').getBoundingClientRect().top),'the pay button is not under the tabs');
 if(process.env.FUND_SCREENSHOTS)await g.screenshot({path:path.join(process.env.FUND_SCREENSHOTS,'fund-confirm.png'),fullPage:true});
 await g.locator('[data-action=fund-cancel]').click();assert.equal(await g.locator('.fund-confirm').count(),0);
 await g.locator('[data-item=horse-normal][data-qty="2"]').click();await g.locator('[data-action=fund-approve]').dblclick().catch(()=>{});
 await g.locator('.fund-people').filter({hasText:'本人'}).waitFor();
 assert.equal(ops.length,1,'one payment');assert.match(ops[0].id,/^fund-pledge-[0-9a-f-]{36}$/);assert.equal(ops[0].action,'fund-pledge');assert.deepEqual(ops[0].args,{project:'p1',item:'horse-normal',qty:2});
 await g.locator('#fund-cheer').fill('500');await g.locator('[data-action=fund-cheer]').click();await g.locator('.toast').filter({hasText:'応援は'}).waitFor();
 await g.locator('#fund-cheer').fill('５,０００');await g.locator('[data-action=fund-cheer]').click();assert.match(await g.locator('.fund-confirm').innerText(),/5,000 KPを支援する/);
 await g.locator('#fund-cheer').fill('6000');assert.equal(await g.locator('.fund-confirm').count(),0,'changing the amount asks again');
 await g.locator('.fund-start summary').click();await g.locator('#fund-title').fill('椅子');await g.locator('#fund-goal').fill('50,000');await fits();
 await g.locator('[data-action=fund-start]').click();await g.locator('.fund-note').waitFor();assert.deepEqual({...starts[0],id:'x'},{id:'x',title:'椅子',goal:50000,days:7});assert.equal(starts.length,1);
 assert.deepEqual(errors,[]);console.log('Crowdfunding passed: board, reward list, rewards, confirmation, one payment, start form, 320/390/1280 widths.');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await browser?.close();server.kill()});
