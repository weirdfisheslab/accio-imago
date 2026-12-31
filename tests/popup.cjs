// Layout/keyboard checks with simulated extension APIs. See browser.cjs for real downloads.
const {chromium, webkit} = require('playwright-core');
const assert = require('node:assert/strict');
const {join} = require('node:path');
const {pathToFileURL} = require('node:url');
const dir = join(__dirname, '..', 'extension');

async function check(engine) {
  const browser = await engine.launch({headless:true,executablePath:engine===webkit?process.env.WEBKIT_BIN:undefined});
  try {
    console.log(engine.name(), browser.version());
    for (const locale of ['en','zh_CN']) for (const theme of ['light','dark']) {
      const page = await browser.newPage({viewport:{width:344,height:600},colorScheme:theme});
      await page.addInitScript(({locale,messages,active})=>{
        window.chrome ??= {};
        Object.assign(window.chrome,{
          i18n:{getUILanguage:()=>locale.replace('_','-'),getMessage:key=>messages[key].message},
          commands:{getAll:async()=>[{name:'toggle-highlight',shortcut:'Alt+H'}]},
          tabs:{query:async()=>[{id:1,url:'https://docs.google.com/presentation/d/demo/edit'}],
            sendMessage:async(id,m)=>m.type==='STATUS'?{enabled:active}:{busy:true,ok:false}},
          runtime:{sendMessage:async()=>({eligible:true})}
        });
      },{locale,messages:require(join(dir,'_locales',locale,'messages.json')),active:theme==='dark'});
      await page.goto(pathToFileURL(join(dir,'popup.html')).href);
      await page.locator('aside').waitFor({timeout:3000});
      assert.equal(await page.getByRole('button').count(),4);
      const metrics = await page.evaluate(()=>({
        width:document.body.scrollWidth,height:document.body.offsetHeight,
        min:Math.min(...[...document.querySelectorAll('a,button')].map(e=>e.getBoundingClientRect().height))
      }));
      console.log(locale,theme,metrics);
      assert.ok(metrics.min>=44 && metrics.width<=344 && metrics.height<=600);
      if(process.env.CAPTURES) await page.screenshot({path:join(process.env.CAPTURES,`${engine.name()}-${locale}-${theme}.png`),clip:{x:0,y:0,width:344,height:metrics.height}});
      // On macOS, WebKit uses Option-Tab to visit controls with default keyboard settings.
      const tab = engine === webkit && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';
      await page.keyboard.press(tab);
      assert.equal(await page.evaluate(()=>document.activeElement.id),'pick');
      await page.keyboard.press(tab);
      await page.keyboard.press('Enter');
      await page.locator('#notice:not(:empty)').waitFor({timeout:2000});
      assert.ok(await page.locator('#pick').isEnabled());
      await page.locator('#dismiss').click();
      assert.ok(await page.locator('aside').isHidden());
      await page.close();
    }
  } finally {await browser.close();}
}
(async()=>{for(const engine of [chromium,webkit]) await check(engine)})();
