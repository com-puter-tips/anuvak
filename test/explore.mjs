// Prints what is spoken for a sequence of keys. Usage: node test/explore.mjs "ArrowDown,h,k" [fixture]
import { chromium, openFixture } from './harness.mjs';
const browser = await chromium.launch();
const t = await openFixture(browser, process.argv[3] || 'page.html');
for (const key of (process.argv[2] || '').split(',').filter(Boolean)) {
  if (key.startsWith('type:')) { await t.page.keyboard.type(key.slice(5)); console.log(key.padEnd(22), '=>', (await t.take()).join(' | ')); continue; }
  console.log(key.padEnd(22), '=>', await t.press(key), '   [' + (await t.mode()) + ']');
}
if (t.errors.length) console.log('ERRORS', t.errors);
await browser.close();
