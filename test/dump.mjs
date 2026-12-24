import { chromium, openFixture } from './harness.mjs';
const browser = await chromium.launch();
const t = await openFixture(browser, process.argv[2] || 'page.html');
console.log((await t.lines()).map((l, i) => String(i).padStart(3) + '  ' + l).join('\n'));
console.log('errors:', t.errors);
await browser.close();
