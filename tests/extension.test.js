const {test} = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const vm = require('node:vm');
require('../extension/images.js');
const images = globalThis.AccioImages;

test('read compressed and stored media and validate output with an independent ZIP reader', async () => {
  const pptx = execFileSync('python3', ['-c', `
import io,sys,zipfile
out=io.BytesIO()
with zipfile.ZipFile(out,'w') as z:
    z.writestr('ppt/presentation.xml','<presentation/>')
    z.writestr('ppt/media/clip.mp4',b'video')
    z.writestr('ppt/media/photo.jpg',b'GIF89a'+bytes(range(256)),zipfile.ZIP_DEFLATED)
    z.writestr('ppt/media/image2.png',b'\\x89PNG\\r\\n\\x1a\\n')
    z.writestr('docProps/thumbnail.jpeg',b'thumbnail')
sys.stdout.buffer.write(out.getvalue())`]);
  const files = await images.extract(pptx);
  assert.equal(files.length, 2);
  const output = await images.zip(files).arrayBuffer();
  execFileSync('python3', ['-c', `
import io,sys,zipfile
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
    assert z.testzip() is None
    assert z.namelist()==['image-001.gif','image-002.png']
    assert z.read('image-001.gif')==b'GIF89a'+bytes(range(256))
    assert z.read('image-002.png')==b'\\x89PNG\\r\\n\\x1a\\n'`], {input:Buffer.from(output)});
  await assert.rejects(images.extract(pptx.subarray(0, -10)));
  await assert.rejects(images.extract(Buffer.from('<html>Sign in</html>')));
  await assert.rejects(images.read(new Blob(['oversize']).stream(), 3), RangeError);
});

test('localized manifest, popup and slide message keys exist in both languages', () => {
  const manifest = require('../extension/manifest.json');
  const en = require('../extension/_locales/en/messages.json');
  const zh = require('../extension/_locales/zh_CN/messages.json');
  assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort());
  for (const locale of [en, zh]) {
    assert.ok(locale.description.message.length <= 132);
    for (const value of Object.values(locale)) assert.ok(value.message.trim());
    for (const [,key] of JSON.stringify(manifest).matchAll(/__MSG_(\w+)__/g)) assert.ok(locale[key], key);
    const source = ['popup.html','popup.js','content.js'].map(name =>
      fs.readFileSync(`${__dirname}/../extension/${name}`, 'utf8')).join('\n');
    for (const [,key] of source.matchAll(/(?:data-msg="|text\('|'(?=ai[A-Z]))(\w+)/g)) assert.ok(locale[key], key);
  }
});

test('review count ignores unrelated, interrupted and duplicate events', () => {
  const events = {};
  const hook = key => ({addListener(fn) { events[key] = fn; }});
  const chrome = {runtime:{id:'app',onMessage:hook('message')},
    downloads:{onCreated:hook('start'),onChanged:hook('change')}};
  const ctx = vm.createContext({chrome,importScripts(){},setTimeout(){}});
  vm.runInContext(fs.readFileSync(`${__dirname}/../extension/background.js`, 'utf8'),ctx);
  let count=0;
  ctx.reviewState = async () => { count++; };
  const url='blob:https://docs.google.com/abc';
  events.message({type:'TRACK_BLOB',url},{tab:{id:1},url:'https://docs.google.com/presentation/d/demo/edit'},()=>{});
  events.start({id:1,url,state:'in_progress'});
  events.start({id:2,url:'unrelated',state:'in_progress'});
  events.start({id:3,byExtensionId:'app',state:'in_progress'});
  for (const id of [1,1,2,3]) events.change({id,state:{current:id===3?'interrupted':'complete'}});
  assert.equal(count,1);
});
