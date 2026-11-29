import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isolatedPachinkoBrowser} from '../services/valorant-results/test/pachinko-phase18-harness.mjs';

const root = fileURLToPath(new URL('../',import.meta.url)).replace(/[/\\]$/,'');
const origin = 'https://pachinko-e2e.invalid';
const apiOrigin = 'https://valorant-results.tealeaforest.workers.dev';
const types = {'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json',
  '.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'};

export async function verifyPachinkoJourney(browser,engine,profile) {
  const fixture = isolatedPachinkoBrowser();
  let context;
  try {
    context = await browser.newContext({viewport:profile.viewport,hasTouch:profile.touch,reducedMotion:'reduce',serviceWorkers:'block'});
    await context.addInitScript(()=>localStorage.setItem('keso-guide-first-tour-20261103-v1','1'));
    const page = await context.newPage(),errors = [];
    page.on('pageerror',error=>errors.push(error.message));
    let dropped = 0;
    await context.route('**/*',async route=>{
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin === apiOrigin && url.pathname.startsWith('/api/kp/')) {
        const {response,loseResponse} = await fixture.handle(new Request(url.toString(),{method:req.method(),
          headers:await req.allHeaders(),...(req.postData()===null?{}:{body:req.postData()})}));
        if (loseResponse) {dropped++;return route.abort('failed');}
        return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
      }
      if (url.origin !== origin) return route.abort();
      const path = resolve(root,'.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));
      if (!path.startsWith(root+sep)||!types[extname(path)]) return route.abort();
      try{return await route.fulfill({contentType:types[extname(path)],body:await readFile(path)});}
      catch{return route.abort();}
    });
    const press = locator=>profile.touch ? locator.tap() : locator.click();
    const casino = async()=>{
      await press(page.locator('.nav-btn[data-screen=race]'));
      await press(page.locator('.sub-tab[data-screen=casino]'));
      await press(page.locator('[data-casino-game=pachinko]'));
    };
    const act = name=>page.locator('[data-action=pachinko-'+name+']');
    const has = text=>page.locator('section[aria-label="パチンコ"]').getByText(text,{exact:false}).first().waitFor();
    await page.goto(origin+'/');
    await page.locator('#kp-connect-code').fill('f'.repeat(48));
    await press(page.locator('[data-action=connect-kp]'));
    await page.locator('.home-summary').waitFor();
    await casino();
    await press(act('refresh'));
    await has('暫定スペック');
    await press(act('start'));
    await has('持ち玉 10玉');
    assert.equal(fixture.balance(),90);
    // Left power 26 follows a trace without an entry or a lottery draw.
    await page.locator('#pachinko-power').fill('26');
    await press(act('shoot'));
    await has('到達待ち 1玉');
    fixture.advance(2100);

    // A new app instance reads the committed session; it must not repeat the wager.
    await page.reload();
    await press(page.getByRole('button',{name:/つづける/}));
    await page.locator('.home-summary').waitFor();
    await casino();
    await press(act('refresh'));
    await has('持ち玉 9玉');
    assert.equal(fixture.balance(),90);
    await press(act('advance'));
    await has('到達待ち 0玉');
    fixture.drain();
    await press(act('refresh'));
    await act('refresh').waitFor();
    await page.waitForFunction(()=>document.querySelector('[data-action=pachinko-refresh]')?.disabled===false &&
      document.querySelector('[data-action=pachinko-shoot]')?.disabled===true);
    assert.equal(await act('start').count(),0);
    assert.ok(await act('settle').isEnabled());

    assert.deepEqual((await fixture.feed()).entries,[]);
    fixture.dropNextSettlement();
    await press(act('settle'));
    await has('通信結果が未確認');
    assert.equal(dropped,1);
    assert.equal(fixture.balance(),94);
    await press(act('retry'));
    await has('精算済み');
    await has('確定収支 -6 KP');
    assert.equal(fixture.balance(),94);
    assert.deepEqual(fixture.ledger(),[-10,4]);
    assert.equal(fixture.settlements.length,2);
    assert.equal(fixture.settlements[0],fixture.settlements[1]);
    const {entries}=await fixture.feed();
    assert.equal(entries.length,1);
    assert.deepEqual({label:entries[0].label,detail:entries[0].detail,net:entries[0].net},{label:'パチンコ',detail:'精算済み',net:-6});
    assert.equal(entries[0].sessionId,undefined);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
    console.log('PACHINKO_PHASE18_JOURNEY '+engine+' '+profile.viewport.width+'px login/start/shot/reload/drain/settle/replay/feed');
  } finally {
    await context?.close();
    fixture.close();
  }
}
