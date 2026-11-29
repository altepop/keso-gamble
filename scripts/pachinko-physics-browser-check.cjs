const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {createHash} = require('node:crypto');
const {resolve} = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium, webkit} = require('playwright');

const engineName = process.argv.includes('webkit') ? 'webkit' : 'chromium';
const browserType = engineName === 'webkit' ? webkit : chromium;
const sourcePath = resolve(__dirname, '../pachinko/physics-probe.js');
const board = JSON.parse(readFileSync(resolve(__dirname, '../tests/fixtures/pachinko/board.json'), 'utf8'));

(async () => {
  const {benchmarkProbe} = await import(pathToFileURL(sourcePath).href);
  const expected = await benchmarkProbe(board);
  const browser = await browserType.launch();
  try {
    const page = await browser.newPage({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});
    await page.route('https://pachinko-probe.invalid/**', route => {
      const script = new URL(route.request().url()).pathname === '/physics.js';
      return route.fulfill({contentType: script ? 'text/javascript' : 'text/html',
        body: script ? readFileSync(sourcePath) : '<!doctype html><title>Physics probe</title>'});
    });
    await page.goto('https://pachinko-probe.invalid/');
    const cdp = engineName === 'chromium' ? await page.context().newCDPSession(page) : null;
    if (cdp) await cdp.send('Performance.enable', {timeDomain:'threadTicks'});
    const cpu = async () => cdp ? (await cdp.send('Performance.getMetrics')).metrics.find(m => m.name === 'TaskDuration')?.value ?? null : null;
    const before = await cpu();
    const result = await page.evaluate(async board => (await import('/physics.js')).benchmarkProbe(board), board);
    const after = await cpu();
    assert.equal(result.kernel, 'wasm');
    assert.deepEqual(result.fixtures.map(x => x.reference), expected.fixtures.map(x => x.reference));
    const sha = createHash('sha256').update(JSON.stringify(result.fixtures.map(x => x.reference))).digest('hex');
    console.log('PACHINKO_PHYSICS_BROWSER ' + JSON.stringify({engine:engineName, version:browser.version(), kernel:result.kernel, sha,
      rendererTaskMs:before === null || after === null ? null : (after - before) * 1000,
      fixtures:result.fixtures.map(({balls, durations}) => ({balls, durations}))}));
  } finally {
    await browser.close();
  }
})().catch(error => {console.error(error); process.exitCode = 1;});
