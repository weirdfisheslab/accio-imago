// Opt-in smoke test: fetch a public, read-only Google Slides template.
// No sign-in, persistent profile, edits or retained presentation files.
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {mkdtempSync, readFileSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {chromium} = require('playwright-core');
const {unzipSync} = require('fflate');

const sample = 'https://docs.google.com/presentation/d/1dzrtEv2S6VRkVDJfTZgm9FNuc4hCPvW0jqF5O9_7geA/edit#slide=id.g1592698dac_0_92';
async function run(dir) {
  const extension = join(dir, 'extension');
  execFileSync('unzip', ['-q', join(__dirname, '../accio-imago-extension.zip'), '-d', extension]);
  const context = await chromium.launchPersistentContext(join(dir, 'profile'), {
    executablePath: process.env.CHROMIUM_BIN || chromium.executablePath(),
    headless: true, acceptDownloads: true, downloadsPath: join(dir, 'downloads'),
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`]
  });
  try {
    const page = context.pages()[0];
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const send = message => worker.evaluate(async m => {
      const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
      return chrome.tabs.sendMessage(tab.id, m);
    }, message);
    console.log('Browser', context.browser().version());
    await page.goto(sample, {waitUntil:'commit',timeout:45000});
    await page.locator('[id^="filmstrip-slide-6-"] image').first().click({force:true,timeout:20000});
    const picture = page.locator('#workspace #pages image').first();
    await picture.waitFor({state:'visible'});
    const bounds = await picture.boundingBox();
    assert.ok(bounds.width > 140, 'Check whether the public template changed');
    assert.equal((await send({type:'START'})).ok, true);
    async function save(action) {
      const [file] = await Promise.all([page.waitForEvent('download',{timeout:45000}), action()]);
      const bytes = readFileSync(await file.path());
      console.log(file.suggestedFilename(), bytes.length);
      return bytes;
    }
    const single = await save(()=>page.mouse.click(bounds.x+bounds.width/2,bounds.y+bounds.height/2));
    assert.equal(single.subarray(0,3).toString('hex'),'ffd8ff');
    for (const scope of ['slide','deck']) {
      const zip = await save(()=>send({type:'BULK',scope}));
      const files = Object.values(unzipSync(zip));
      console.log(scope, files.length, 'images');
      assert.ok(files.every(bytes => bytes.length > 0));
      if (scope === 'slide') assert.ok(files.some(bytes=>single.equals(bytes)));
      else assert.ok(files.length > 1);
    }
  } finally {await context.close();}
}
const dir = mkdtempSync(join(tmpdir(), 'accio-live-'));
run(dir).finally(()=>rmSync(dir,{recursive:true,force:true}));
