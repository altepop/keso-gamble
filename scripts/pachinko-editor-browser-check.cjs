const assert = require('node:assert/strict');
const {resolve, extname, sep} = require('node:path');
const {readFile, mkdtemp, rm} = require('node:fs/promises');
const {tmpdir} = require('node:os');
const {chromium, webkit} = require('playwright');

const root = resolve(__dirname, '..');
const engine = process.argv.includes('webkit') ? webkit : chromium;
const types = {'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json'};

(async () => {
  const browser = await engine.launch();
  const directory = await mkdtemp(resolve(tmpdir(), 'pachinko-editor-'));
  try {
    const page = await browser.newPage({viewport:{width:375,height:812},acceptDownloads:true});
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
  } finally {
    await browser.close();
    await rm(directory, {recursive:true,force:true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
