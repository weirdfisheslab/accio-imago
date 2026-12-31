// npm install --prefix "$TMPDIR/opencode/accio-browser" playwright-core@1.66.1 fflate@0.8.4
// NODE_PATH="$TMPDIR/opencode/accio-browser/node_modules" node tests/browser.cjs
// Set CHROMIUM_BIN to override Playwright's full Chrome for Testing executable.
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {mkdtempSync, readFileSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {chromium} = require('playwright-core');
const {zipSync, unzipSync} = require('fflate');

const base = 'https://docs.google.com/presentation/d/demo';
// Two frames with separate graphic control blocks.
const gif = Buffer.from('47494638396101000100800000000000ffffff' +
  '21f904000a0000002c0000000001000100000202440100' +
  '21f904000a0000002c00000000010001000002024c01003b', 'hex');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><circle r="10"/></svg>');
const pptx = zipSync({
  'ppt/presentation.xml': Buffer.from('<presentation/>'),
  'ppt/media/image1.gif': gif,
  'ppt/media/image2.png': png,
  'ppt/media/image3.svg': svg,
  'docProps/thumbnail.png': png
});
const html = `<!doctype html><link rel="icon" href="data:,">
  <div id="workspace" style="position:relative"><div id="pages"><svg width="600" height="400">
    <g id="editor-g123">
      <image href="motion.gif" width="160" height="160" pointer-events="none"/>
      <image href="still.png" x="200" width="160" height="160"/>
      <image href="still.png" x="400" width="160" height="160"/>
    </g>
  </svg></div>
  <svg style="position:absolute;inset:0" width="600" height="400">
    <rect id="surface" width="600" height="400" fill="transparent"
          onclick="this.dataset.clicked='yes'"/>
  </svg></div><img id="filmstrip" src="data:image/svg+xml;base64,${svg.toString('base64')}">`;

async function run(dir) {
  const extension = join(dir, 'extension');
  execFileSync('unzip', ['-q', join(__dirname, '../accio-imago-extension.zip'), '-d', extension]);
  const context = await chromium.launchPersistentContext(join(dir, 'profile'), {
    executablePath: process.env.CHROMIUM_BIN || chromium.executablePath(),
    headless: true, acceptDownloads: true, downloadsPath: join(dir, 'downloads'),
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`,
      '--host-resolver-rules=MAP * ~NOTFOUND', '--no-proxy-server']
  });
  try {
    context.setDefaultTimeout(6000);
    const page = context.pages()[0];
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    assert.equal(await worker.evaluate(() => chrome.runtime.getManifest().manifest_version), 3);
    let exports = 0;
    await context.route(/^https?:/, route => {
      switch (route.request().url()) {
        case `${base}/edit`: return route.fulfill({contentType: 'text/html', body: html});
        case `${base}/motion.gif`: return route.fulfill({contentType: 'image/gif', body: gif});
        case `${base}/still.png`: return route.fulfill({contentType: 'image/png', body: png});
        case `${base}/export/pptx`:
          exports++;
          return route.fulfill({contentType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', body: Buffer.from(pptx)});
        default: return route.abort();
      }
    });
    await page.goto(`${base}/edit`);
    const cdp = await context.newCDPSession(page);
    console.log((await cdp.send('Browser.getVersion')).product);
    async function overlay(id) {
      const {root} = await cdp.send('DOM.getDocument', {depth: -1, pierce: true});
      const shadow = root.children.find(n => n.nodeName === 'HTML').children
        .flatMap(n => n.shadowRoots || []).find(n => n.shadowRootType === 'closed');
      const node = shadow.children.find(n => n.attributes?.includes(id));
      return {hidden: node.attributes.includes('hidden'), text: node.children[0]?.nodeValue};
    }
    // Chromium exposes toolbar popups as "other" targets. Inspect the actual
    // popup via an inactive extension tab, leaving Slides as the active tab.
    const [driver] = await Promise.all([
      context.waitForEvent('page'),
      worker.evaluate(() => chrome.tabs.create({active: false, url: chrome.runtime.getURL('popup.css')}))
    ]);
    await driver.waitForLoadState();
    async function popup(active, selector) {
      await worker.evaluate(() => chrome.action.openPopup());
      await driver.waitForFunction(() => chrome.extension.getViews({type: 'popup'})
        .some(view => view.document.querySelector('#actions')?.hidden === false), null, {polling: 50});
      const label = await driver.evaluate(() => chrome.extension.getViews({type: 'popup'})[0]
        .document.querySelector('#pick span').textContent);
      assert.equal(label, await worker.evaluate(key => chrome.i18n.getMessage(key),
        active ? 'stopPicking' : 'startPicking'));
      await driver.evaluate(selector => chrome.extension.getViews({type: 'popup'})[0]
        .document.querySelector(selector).click(), selector);
      await driver.waitForFunction(() => !chrome.extension.getViews({type: 'popup'}).length, null, {polling: 50});
    }
    async function save(name, action) {
      const [download] = await Promise.all([page.waitForEvent('download'), action()]).catch(async error => {
        console.error(name, {exports, notice: await overlay('notice')});
        throw error;
      });
      assert.equal(download.suggestedFilename(), name);
      const path = join(dir, name);
      await download.saveAs(path);
      return readFileSync(path);
    }
    await popup(false, '#pick');
    await page.mouse.move(80, 80);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal((await overlay('box')).hidden, false);
    const saved = [];
    page.on('download', file => saved.push(file.suggestedFilename()));
    await page.mouse.down();
    await page.mouse.move(120, 110);
    await page.mouse.move(80, 80);
    await page.mouse.up();
    await page.mouse.down();
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await popup(false, '#pick');
    const click = () => page.mouse.click(80, 80);
    assert.deepEqual(await save('slide-image.gif', click), gif);
    assert.deepEqual(saved, ['slide-image.gif']);
    const surface = page.locator('#surface');
    await surface.evaluate(node => delete node.dataset.clicked);
    await click();
    assert.equal(await surface.getAttribute('data-clicked'), null);
    console.log('PASS overlay GIF');
    await popup(true, '#pick');
    await popup(false, '#pick');
    await page.keyboard.press('Escape');
    await click();
    assert.equal(await surface.getAttribute('data-clicked'), 'yes');
    console.log('PASS reopen active, stop, restart and Escape');
    for (const scope of ['slide', 'deck']) {
      const bytes = await save(`${scope}-images.zip`, () => popup(false, `[data-scope="${scope}"]`));
      const files = unzipSync(bytes);
      const expected = {'image-001.gif': gif, 'image-002.png': png};
      if (scope === 'deck') expected['image-003.svg'] = svg;
      assert.deepEqual(Object.keys(files), Object.keys(expected));
      for (const [name, data] of Object.entries(expected)) assert.deepEqual(Buffer.from(files[name]), data);
      assert.equal(exports, scope === 'deck' ? 1 : 0);
      console.log(`PASS ${scope} ZIP`);
    }
    assert.deepEqual(saved, ['slide-image.gif','slide-images.zip','deck-images.zip']);
    let release;
    const denied = new Promise(resolve => {release = resolve;});
    await context.route(`${base}/export/pptx`, async route => {
      await denied;
      await route.fulfill({status:403,body:'Export disabled'});
    });
    const blocked = await worker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
      const send = () => chrome.tabs.sendMessage(tab.id,{type:'BULK',scope:'deck'});
      return Promise.all([send(),send()]);
    });
    release();
    assert.ok(blocked.some(reply=>reply.busy));
    const errorText = await worker.evaluate(()=>chrome.i18n.getMessage('aiExportError'));
    const deadline = Date.now()+5000;
    while ((await overlay('notice')).text!==errorText && Date.now()<deadline) {
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)));
    }
    assert.equal((await overlay('notice')).text,errorText);
    assert.equal(saved.length,3);
    console.log('PASS concurrent request and blocked export');
  } finally {
    await context.close();
  }
}

const dir = mkdtempSync(join(tmpdir(), 'accio-test-'));
run(dir).finally(() => rmSync(dir, {recursive: true, force: true}));
