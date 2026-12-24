// Takes the six store screenshots (1280 by 800) from the built Chrome package.
//
//   node scripts/build.mjs && node scripts/store-shots.mjs
//
// Writes store/screenshots/1-screen-reader.png to 6-manual-review.png.
import { chromium, here, root } from '../test/harness.mjs';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
const out = join(root, 'store', 'screenshots'), dir = mkdtempSync(join(tmpdir(), 'anuvak-shots-'));
{ const b = await chromium.launch(), p = await b.newPage(); await p.goto(pathToFileURL(join(here, 'fixtures', 'page.html')).href); writeFileSync(join(dir, 'guide.pdf'), await p.pdf({ tagged: true, format: 'Letter' })); await b.close(); }
const server = createServer((req, res) => { const name = decodeURIComponent(req.url.split('?')[0].slice(1)); let body = null; try { body = readFileSync(name.endsWith('.pdf') ? join(dir, name) : join(here, 'fixtures', name)); } catch (e) { body = null; } if (!body) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': name.endsWith('.pdf') ? 'application/pdf' : 'text/html; charset=utf-8' }); res.end(body); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port, ext = join(root, 'dist', 'chrome');
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'anuvak-')), { channel: 'chromium', headless: true, viewport: { width: 1280, height: 800 }, args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext] });
const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
await sw.evaluate(() => chrome.storage.local.set({ autoSayAll: false, speechViewer: true, brailleViewer: true }));
const tabCmd = (url, msg) => sw.evaluate(async ([u, m]) => { const t = await chrome.tabs.query({ url: u }); return chrome.tabs.sendMessage(t[0].id, Object.assign({ via: 'bg' }, m), { frameId: 0 }); }, [url, msg]);
const page = await ctx.newPage();
await page.goto(base + '/page.html'); await page.waitForTimeout(900);
for (const k of ['h', 'h', 't', 'ArrowDown', 'Control+Alt+ArrowDown']) { await page.keyboard.press(k); await page.waitForTimeout(150); }
await page.screenshot({ path: join(out, '1-screen-reader.png') });
await page.keyboard.press('Insert+F7'); await page.keyboard.press('Tab'); await page.waitForTimeout(300);
await page.screenshot({ path: join(out, '2-elements-list.png') });
await page.keyboard.press('Escape');
const pdf = await ctx.newPage();
await pdf.goto(base + '/guide.pdf').catch(() => {}); await pdf.waitForURL(/viewer\.html/); await pdf.waitForFunction(() => /Figures/.test(document.getElementById('facts').textContent)); await pdf.waitForTimeout(1200);
await pdf.keyboard.press('h'); await pdf.waitForTimeout(300);
await pdf.screenshot({ path: join(out, '3-pdf-reader.png') });
const bad = await ctx.newPage(); await bad.goto(base + '/bad.html'); await bad.waitForTimeout(800);
const rp = ctx.waitForEvent('page');
await tabCmd(base + '/bad.html', { t: 'cmd', name: 'pageCheck' });
const report = await rp; await report.waitForSelector('details'); await report.waitForTimeout(500);
await report.evaluate(() => { const d = document.querySelector('details'); if (d) d.open = true; });
await report.screenshot({ path: join(out, '4-page-report.png') });
await report.evaluate(() => { const f = document.querySelector('fieldset'); f.querySelector('details').open = true; f.previousElementSibling.previousElementSibling.previousElementSibling.scrollIntoView(); });
await report.waitForTimeout(300);
await report.screenshot({ path: join(out, '6-manual-review.png') });
for (const n of ['headings', 'alt', 'taborder']) await tabCmd(base + '/bad.html', { t: 'overlay', name: n, on: true });
await bad.bringToFront(); await bad.waitForTimeout(400);
await bad.screenshot({ path: join(out, '5-page-overlays.png') });
await ctx.close(); server.close();
