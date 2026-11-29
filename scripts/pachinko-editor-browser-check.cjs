const assert = require('node:assert/strict');
const {resolve, extname, sep} = require('node:path');
const {readFile, mkdtemp, rm} = require('node:fs/promises');
const {tmpdir} = require('node:os');
const {chromium, webkit} = require('playwright');

const root = resolve(__dirname, '..');
const engine = process.argv.includes('webkit') ? webkit : chromium;
const types = {'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json'};

(async () => {
  const browser = await engine.launch(engine === chromium ? {
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  } : {});
  const directory = await mkdtemp(resolve(tmpdir(), 'pachinko-editor-'));
  try {
    const page = await browser.newPage({viewport:{width:375,height:812},acceptDownloads:true,hasTouch:true});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.hostname !== 'pachinko-editor.invalid') return route.abort();
      const path = resolve(root, '.' + url.pathname);
      if (!path.startsWith(root + sep) || !types[extname(path)]) return route.abort();
      await route.fulfill({contentType:types[extname(path)], body:await readFile(path)});
    });
    await page.goto('https://pachinko-editor.invalid/tools/pachinko-editor/index.html');
    const wait = text => page.waitForFunction(text => document.getElementById('status').textContent.includes(text), text);
    await wait('試験盤を読み込みました');
    const object = page.locator('#object');
    const edit = async changes => object.fill(JSON.stringify({...JSON.parse(await object.inputValue()), ...changes}));
    await page.locator('#board').click({position:{x:120,y:150}});
    await wait('編集欄に座標');
    const moved = JSON.parse(await object.inputValue()).center;
    await page.locator('#apply').click();
    await wait('盤面に反映');
    assert.deepEqual(JSON.parse(await page.locator('#json').inputValue()).pins[0].center, moved);

    await page.locator('#kind').selectOption('rails');
    await page.locator('#item').selectOption('1');
    await edit({id:'rail-extra'});
    await page.locator('#apply').click();
    await wait('盤面に反映');
    assert.equal(JSON.parse(await page.locator('#json').inputValue()).rails.length, 2);

    await page.locator('#kind').selectOption('pockets');
    await page.locator('#item').selectOption('2');
    await edit({center:{xUm:11500,yUm:345000}});
    await page.locator('#apply').click();
    await wait('盤面に反映');
    const savedBoard = JSON.parse(await page.locator('#json').inputValue());
    await edit({xUm:-1, payoutBalls:-1});
    await page.locator('#apply').click();
    await wait('入力または実行');
    assert.deepEqual(JSON.parse(await page.locator('#json').inputValue()), savedBoard);

    const downloadEvent = page.waitForEvent('download');
    await page.locator('#save').click();
    const download = await downloadEvent;
    const filename = resolve(directory, 'saved.json');
    await download.saveAs(filename);
    assert.deepEqual(JSON.parse(await readFile(filename, 'utf8')), savedBoard);
    await page.reload();
    await wait('試験盤を読み込みました');
    await page.locator('#import').setInputFiles(filename);
    await wait('盤面に反映');
    assert.deepEqual(JSON.parse(await page.locator('#json').inputValue()), savedBoard);
    await page.locator('#balls').fill('1');
    await page.locator('#shoot').click();
    await page.waitForFunction(() => document.getElementById('result').textContent.includes('試射 1玉'));
    await page.waitForFunction(() => !document.getElementById('shoot').disabled);
    assert.match(await page.locator('#result').textContent(), /attacker \(attacker\) 1玉/);
    await page.locator('#import').setInputFiles(resolve(root, 'pachinko/boards/first-prototype.json'));
    await wait('盤面に反映');
    assert.equal(JSON.parse(await page.locator('#json').inputValue()).id, 'first-prototype-board');
    for (const [route, power, pocket] of [['left', '25', 'starter'], ['right', '10', 'attacker']]) {
      await page.locator('#route').selectOption(route);
      await page.locator('#power').fill(power);
      await page.locator('#shoot').click();
      await page.waitForFunction(() => !document.getElementById('shoot').disabled);
      assert.ok((await page.locator('#result').textContent()).includes(pocket + ' (' + pocket + ') 1玉'));
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    console.log('PACHINKO_EDITOR_OK ' + engine.name() + ' edit/validate/save/import/shot/first-board-routes');
    const preview = 'https://pachinko-editor.invalid/tools/pachinko-preview/index.html';
    let lazyRequests = 0;
    page.on('request', request => {
      if (/pachinko-preview\/renderer\.js|boards\/first-prototype\.json/.test(request.url())) lazyRequests++;
    });
    await page.emulateMedia({reducedMotion: 'reduce'});
    await page.goto(preview);
    await page.locator('#open').waitFor();
    assert.equal(lazyRequests, 0);
    await page.locator('#open').click();
    const view = page.locator('#viewport');
    await page.waitForFunction(() => Boolean(document.querySelector('#viewport').dataset.detail));
    assert.equal(await view.getAttribute('data-detail'), 'compact');
    assert.equal(lazyRequests, 2);
    const selected = await view.getAttribute('data-renderer');
    if (engine === chromium) assert.equal(selected, 'webgl');
    await page.setViewportSize({width: 1200, height: 800});
    await page.waitForFunction(() => document.querySelector('#viewport').dataset.detail === 'standard');
    await page.locator('summary').click();
    await page.locator('#mode').selectOption('compact');
    assert.equal(await view.getAttribute('data-detail'), 'compact');
    await page.locator('#mode').selectOption('auto');
    if (selected === 'webgl') {
      const canLose = await page.evaluate(() => {
        const gl = document.querySelector('#gpu').getContext('webgl');
        const extension = gl.getExtension('WEBGL_lose_context');
        if (!extension) return false;
        window.restorePachinkoContext = () => extension.restoreContext();
        extension.loseContext();
        return true;
      });
      if (engine === chromium) assert.equal(canLose, true);
      if (canLose) {
        await page.waitForFunction(() => document.querySelector('#viewport').dataset.renderer === 'canvas');
        await page.evaluate(() => window.restorePachinkoContext());
        await page.waitForFunction(() => document.querySelector('#viewport').dataset.renderer === 'webgl');
      }
    }
    const samples = [];
    const measure = () => page.evaluate(async () => {
      for (let shot = 0; shot < 16; shot++) document.querySelector('#launch').click();
      const work = [], intervals = [];
      let previous;
      for (let i = 0; i < 31; i++) {
        const at = await new Promise(resolve => requestAnimationFrame(resolve));
        if (previous !== undefined) intervals.push(at - previous);
        previous = at;
        const before = performance.now();
        document.querySelector('#step').click();
        work.push(performance.now() - before);
      }
      const p95 = values => values.sort((a,b) => a-b)[Math.ceil(values.length*0.95)-1];
      const duration = intervals.reduce((sum, value) => sum + value, 0);
      return {frames: intervals.length, fps: intervals.length*1000/duration,
        frameP95Ms:p95(intervals),stepP95Ms:p95(work),heapBytes:performance.memory?.usedJSHeapSize??null};

    });
    samples.push({profile:'desktop-'+selected,...await measure()});
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...options) {
        return kind === 'webgl' ? null : getContext.call(this, kind, ...options);
      };
    });
    await page.setViewportSize({width: 375, height: 812});
    await page.goto(preview);
    await page.locator('#open').click();
    await page.waitForFunction(() => document.querySelector('#viewport').dataset.renderer === 'canvas');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const fallback = page.locator('#fallback');
    assert.ok(await fallback.isVisible());
    const boardImage = () => fallback.evaluate(canvas => canvas.toDataURL());
    await page.locator('summary').tap();
    const slider = page.getByRole('slider', {name: 'ハンドルの強さ'});
    const beforeHandle = await boardImage();
    await slider.focus();
    for (let i = 0; i < 5; i++) await slider.press('ArrowRight');
    assert.equal(await slider.inputValue(), '30');
    assert.equal(await page.locator('#power-value').textContent(), '30');
    assert.notEqual(await boardImage(), beforeHandle);
    assert.ok(await page.locator('#start').isDisabled());
    const beforeShot = await boardImage();
    await page.locator('#launch').tap();
    assert.equal(await page.locator('#launched').textContent(), '1');
    const launched = await boardImage();
    assert.notEqual(launched, beforeShot);
    await page.locator('#step').click();
    assert.notEqual(await boardImage(), launched);
    await page.emulateMedia({reducedMotion: 'no-preference'});
    await page.locator('#start').tap();
    const launchCount = () => page.locator('#launched').textContent().then(Number);
    const first = await launchCount();
    await page.waitForFunction(count => Number(document.querySelector('#launched').textContent) > count, first);
    await page.locator('#stop').tap();
    const stopped = await launchCount();
    assert.equal(await page.locator('#firing').textContent(), '連続発射は停止中');
    await page.waitForTimeout(750);
    assert.equal(await launchCount(), stopped);

    await page.locator('#start').tap();
    assert.equal(await page.locator('#firing').textContent(), '連続発射中');
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    assert.equal(await page.locator('#firing').textContent(), '連続発射は停止中');
    await page.emulateMedia({reducedMotion: 'reduce'});
    await page.waitForFunction(() => document.querySelector('#start').disabled);
    samples.push({profile:'375px-canvas',...await measure()});
    console.log('PACHINKO_CONTROLS_OK ' + engine.name() + ' keyboard/touch/repeat/stop/blur');
    assert.deepEqual(errors, []);
    for (const sample of samples) {
      assert.equal(sample.frames,30);
      assert.ok(Number.isFinite(sample.fps) && sample.fps>0 && Number.isFinite(sample.frameP95Ms));
    }
    console.log('PACHINKO_RENDER_OK ' + engine.name() + ' LOD/lazy/fallback');
    console.log('PACHINKO_PHASE17_RENDER ' + JSON.stringify({engine:engine.name(),samples}));
    await page.goto('https://pachinko-editor.invalid/tools/pachinko-effects/index.html');
    await page.emulateMedia({reducedMotion: 'no-preference'});
    const scene = page.locator('#scene');
    const playEffect = page.locator('#play');
    const readout = page.locator('#result');
    const status = page.locator('#display');
    await scene.selectOption('jackpot');
    await page.waitForFunction(() => !document.querySelector('#play').disabled);
    const skipped = await page.evaluate(() => {
      document.querySelector('#play').click();
      const before = document.querySelector('#display').dataset.status;
      document.querySelector('#skip').click();
      return [before, document.querySelector('#result').textContent, document.querySelector('#symbols').textContent];
    });
    assert.deepEqual(skipped, ['playing', '大当たり', '7 7 7']);
    assert.equal(await status.getAttribute('data-status'), 'complete');
    await scene.selectOption('miss');
    await playEffect.click();
    await page.waitForFunction(() => document.querySelector('#result').textContent === 'はずれ');
    assert.equal(await page.locator('#symbols').textContent(), '2 5 8');
    await page.emulateMedia({reducedMotion: 'reduce'});
    await scene.selectOption('round');
    await playEffect.tap();
    assert.equal(await readout.textContent(), 'ラウンド進行');
    assert.match(await page.locator('#detail').textContent(), /ラウンド 2/);
    await scene.selectOption('rush');
    await playEffect.tap();
    assert.equal(await readout.textContent(), 'RUSH');
    assert.match(await page.locator('#detail').textContent(), /残り 4回/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    console.log('PACHINKO_LCD_OK ' + engine.name() + ' jackpot/skip/miss/round/rush/reduced-motion');
    const stage = 'https://pachinko-editor.invalid/tools/pachinko-stage/index.html';
    const audioRequests = [];
    page.on('request', request => {
      if (/\.(?:wav|mp3|ogg|m4a)(?:[?#]|$)|\/pachinko\/art\/cues\.js/.test(request.url())) audioRequests.push(request.url());
    });
    await page.addInitScript(() => {
      window.stageAudioCalls = 0;
      const attempted = function () { window.stageAudioCalls++; throw new Error('Unexpected audio request'); };
      window.AudioContext = attempted;
      window.webkitAudioContext = attempted;
      window.Audio = attempted;
      HTMLMediaElement.prototype.play = attempted;
    });
    await page.emulateMedia({reducedMotion: 'no-preference'});
    await page.goto(stage);
    const cabinet = page.locator('#cabinet');
    await page.waitForFunction(() => document.querySelector('#cabinet').dataset.status === 'ready');
    assert.equal(await cabinet.getAttribute('data-scene'), '工房の灯');
    await page.locator('#play').tap();
    await page.waitForFunction(() => document.querySelector('#progress').value > 100);
    await page.locator('#skip').tap();
    assert.equal(await cabinet.getAttribute('data-scene'), '街に灯が戻る');
    assert.equal(await cabinet.getAttribute('data-status'), 'complete');
    const image = () => page.locator('#film').evaluate(canvas => canvas.toDataURL());
    const normalStage = await image();
    await page.locator('#dim').check();
    assert.notEqual(await image(), normalStage);
    await page.emulateMedia({reducedMotion: 'reduce'});
    await page.locator('#play').tap();
    assert.equal(await cabinet.getAttribute('data-status'), 'complete');
    assert.equal(await page.evaluate(() => window.stageAudioCalls), 0);
    assert.equal(await page.locator('audio,video').count(), 0);
    assert.deepEqual(audioRequests, []);
    assert.deepEqual(errors, []);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    console.log('PACHINKO_STAGE_OK ' + engine.name() + ' shutters/skip/dim/reduced/no-audio');
    const demoUrl = 'https://pachinko-editor.invalid/tools/pachinko-demo/index.html';
    const requests = [];
    page.on('request', request => requests.push([request.method(), new URL(request.url())]));
    const startupErrors = [];
    const onConsole = message => { if (message.type() === 'error') startupErrors.push(message.text()); };
    page.on('console', onConsole);
    await page.goto(demoUrl);
    try {
      await page.waitForFunction(() => !document.querySelector('#start').disabled, undefined, {timeout: 10000});
    } catch (error) {
      throw new Error('Pachinko demo initialization failed: ' + [...startupErrors, ...errors].join(' / '), {cause: error});
    } finally {
      page.off('console', onConsole);
    }
    await page.locator('#start').tap();
    await page.locator('#shoot').tap();
    assert.equal(await page.locator('#pending').textContent(), '1');
    await page.locator('#step').tap();
    assert.equal(await page.locator('#holds').textContent(), '1・0');
    await page.locator('#step').tap();
    assert.equal(await page.locator('#result').textContent(), '図柄変動中');
    await page.locator('#step').tap();
    assert.equal(await page.locator('#result').textContent(), 'はずれ');
    await page.locator('#pause').tap();
    assert.ok(await page.locator('#shoot').isDisabled());
    await page.locator('#pause').tap();
    await page.locator('[data-view="states"]').tap();
    assert.equal(await page.locator('#scenario option').count(), 18);
    await page.locator('#scenario').selectOption('residual');
    assert.equal(await page.locator('#state-label').textContent(), '残保留');
    await page.locator('[data-view="gallery"]').tap();
    await page.locator('#film-play').tap();
    assert.equal(await page.locator('#film-scene').textContent(), '街に灯が戻る');
    await page.locator('[data-view="play"]').tap();
    assert.equal(await page.locator('#fired').textContent(), '1');
    assert.equal(await page.locator('#balls').textContent(), '11');
    await page.locator('#end').tap();
    assert.match(await page.locator('#notice').textContent(), /精算待ち/);
    await page.locator('#confirm').tap();
    assert.match(await page.locator('#summary').textContent(), /デモ終了.*差 -1玉/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const allowed = ['/tools/pachinko-demo/', '/tools/pachinko-preview/', '/pachinko/', '/tests/fixtures/pachinko/'];
    assert.ok(requests.length > 1);
    assert.ok(requests.every(([method, url]) => method === 'GET' && url.hostname === 'pachinko-editor.invalid' &&
      (url.pathname === '/favicon.ico' || allowed.some(prefix => url.pathname.startsWith(prefix)))));
    assert.equal(await page.evaluate(() => window.stageAudioCalls), 0);
    assert.deepEqual(errors, []);
    console.log('PACHINKO_DEMO_OK ' + engine.name() + ' start/trace/hold/result/pause/gallery/end/no-api');
    await page.goto('https://pachinko-editor.invalid/tools/pachinko-records/index.html');
    await page.waitForFunction(() => document.querySelector('#spec').textContent.includes('1 / 99'));
    assert.match(await page.locator('#spec').textContent(), /1 \/ 45.*8回 \/ 60回.*360玉/);
    assert.match(await page.locator('#totals').textContent(), /確定純損益-3 KP/);
    assert.equal(await page.locator('#history li').count(), 1);
    await page.locator('#next').tap();
    assert.equal(await page.locator('#history li').count(), 2);
    assert.ok(await page.locator('#next').isHidden());
    assert.match(await page.locator('#rights').textContent(), /公開条件確認待ち/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    console.log('PACHINKO_RECORDS_OK ' + engine.name() + ' formal-spec/limits/settled-history/rights');
    const {verifyPachinkoJourney}=await import('./pachinko-phase18-browser.mjs');
    if (engine===chromium) {
      await verifyPachinkoJourney(browser,engine.name(),{viewport:{width:1280,height:900},touch:false});
      await verifyPachinkoJourney(browser,engine.name(),{viewport:{width:412,height:915},touch:true});
    } else {
      await verifyPachinkoJourney(browser,engine.name(),{viewport:{width:375,height:812},touch:true});
    }
  } finally {
    await browser.close();
    await rm(directory, {recursive:true,force:true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
