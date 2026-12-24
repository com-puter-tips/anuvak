// A lean build: Anuvak without AI help and without the built-in voice (node scripts/build.mjs --without=ai,voice).
// The checks show that the files are gone from every package and that the rest still works in Chromium.
import { realChromium as chromium, makeChecker, here, root } from './harness.mjs';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const c = makeChecker();
const OUT = 'dist-lean';
execFileSync(process.execPath, [join(root, 'scripts', 'build.mjs'), '--no-zip', '--without=ai,voice', '--out=' + OUT], { cwd: root, stdio: 'ignore' });
const walk = (dir) => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const PACKAGES = ['chrome', 'edge', 'opera', 'firefox', 'safari'];
const files = PACKAGES.flatMap((b) => walk(join(root, OUT, b)));
c.ok(files.length > 500 && !files.some((f) => /background-ai(-cloud)?\.js$|[\\/]content[\\/]ai\.js$|[\\/]voice[\\/]/.test(f)), 'lean build: no package holds a file of AI help or of the built-in voice', files.filter((f) => /background-ai|[\\/]ai\.js$|[\\/]voice[\\/]/.test(f)).slice(0, 5));
const text = files.filter((f) => /\.(js|mjs|html|json)$/.test(f) && !/[\\/]lib[\\/]/.test(f)).map((f) => readFileSync(f, 'utf8')).join('\n');
c.ok(!/api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com/.test(text), 'lean build: no address of an AI service is left in the code');
const manifests = PACKAGES.map((b) => JSON.parse(readFileSync(join(root, OUT, b, 'manifest.json'), 'utf8')));
c.ok(manifests.every((m) => !(m.permissions || []).includes('offscreen') && !m.content_scripts[0].js.includes('content/ai.js') && !((m.background || {}).scripts || []).some((f) => /background-ai/.test(f))), 'lean build: the manifests name no file that was left out and do not ask for the permission of the built-in voice', manifests.map((m) => m.permissions));
c.ok(!files.filter((f) => f.endsWith('.html')).some((f) => /content\/ai\.js/.test(readFileSync(f, 'utf8'))), 'lean build: no page of the extension asks for a script that was left out');

const server = createServer((req, res) => {
  let body = null;
  try { body = readFileSync(join(here, 'fixtures', decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'page.html')); } catch (e) { body = null; }
  if (!body) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(body);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port, ext = join(root, OUT, 'chrome');
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'anuvak-lean-')), { channel: 'chromium', headless: true, args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext] });
const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 15000 });
const id = new URL(sw.url()).host;
await sw.evaluate(() => chrome.storage.local.set({ autoSayAll: false, earcons: false }));
const errors = [];
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(base + '/page.html');
await page.waitForTimeout(1500);
const spoken = async () => { await page.waitForTimeout(300); return sw.evaluate(() => log.slice()); };
c.ok(await sw.evaluate(() => typeof AnuvakTools === 'object' && typeof AnuvakAI === 'undefined' && typeof AnuvakCloud === 'undefined'), 'lean build: the background runs without the AI files');
const n = (await spoken()).length;
await page.keyboard.press('Insert+t');
c.has((await spoken()).slice(n).join(' | '), 'Anuvak test page', 'lean build: the screen reader reads');
const m = (await spoken()).length;
await page.keyboard.press('Control+Alt+Shift+KeyY');
c.has((await spoken()).slice(m).join(' | '), 'AI help is not available here', 'lean build: the AI command says that AI help is not available');
// The page report in the lean build: the fix list is made on the device and needs no AI, and no button asks an AI.
{
  const opened = ctx.waitForEvent('page', { timeout: 20000 });
  await sw.evaluate(async (prefix) => { const tabs = await chrome.tabs.query({ url: prefix + '/page.html' }); await chrome.tabs.sendMessage(tabs[0].id, { t: 'cmd', name: 'pageCheck', via: 'bg' }, { frameId: 0 }); }, base);
  const report = await opened;
  report.on('pageerror', (e) => errors.push('report: ' + String(e)));
  await report.waitForSelector('#fix-first', { timeout: 15000 }).catch(() => {});
  await report.waitForTimeout(800);
  const view = await report.evaluate(() => ({ head: (document.querySelector('#fix-first h2') || {}).textContent || '', textBtn: !!document.getElementById('fix-text-btn'), shown: Array.from(document.querySelectorAll('.ai-only')).filter((e) => !e.hidden).length }));
  c.ok(/^What to fix first \(\d+\)$/.test(view.head) && view.textBtn && view.shown === 0, 'lean build: the report has the fix list made on the device, and no button that asks an AI', view);
  await report.close();
}
// The reading view is part of every build and needs no AI and no built-in voice.
{
  const opened = ctx.waitForEvent('page', { timeout: 20000 });
  await sw.evaluate(async (prefix) => { const tabs = await chrome.tabs.query({ url: prefix + '/page.html' }); await chrome.tabs.sendMessage(tabs[0].id, { t: 'cmd', name: 'readView', via: 'bg' }, { frameId: 0 }); }, base);
  const rv = await opened;
  rv.on('pageerror', (e) => errors.push('reading view: ' + String(e)));
  await rv.waitForFunction(() => globalThis.__anuvak && globalThis.__anuvak.readView, null, { timeout: 10000 }).catch(() => {});
  const n = await rv.evaluate(() => (globalThis.__anuvak.readView ? globalThis.__anuvak.readView.sents.length : 0));
  c.ok(n > 3, 'lean build: the reading view opens with the text of the page', n);
  await rv.close();
}
const opt = await ctx.newPage();
opt.on('pageerror', (e) => errors.push('options: ' + String(e)));
await opt.goto(`chrome-extension://${id}/options/options.html`);
await opt.waitForSelector('#key-next_h');
await opt.waitForSelector('#ai-none', { timeout: 8000 }).catch(() => {});
c.has(await opt.evaluate(() => (document.getElementById('ai-none') || {}).textContent || ''), 'AI help is not part of this copy of Anuvak', 'lean build: the options page says that AI help is not part of this copy');
c.ok(await opt.evaluate(() => !document.getElementById('opt-ai') && !Array.from(document.getElementById('opt-voice').options).some((o) => /built-in/i.test(o.textContent))), 'lean build: no AI setting and no built-in voice is offered');
const pv = await ctx.newPage();
pv.on('pageerror', (e) => errors.push('privacy: ' + String(e)));
await pv.goto(`chrome-extension://${id}/privacy/privacy.html`);
await pv.waitForSelector('#settings-table tbody tr');
c.has(await pv.evaluate(() => document.getElementById('now').textContent), 'AI help: off', 'lean build: the privacy page reports AI help as off');
c.eq(errors.join(' | '), '', 'lean build: no page reports an error');
await ctx.close();
server.close();
try { rmSync(join(root, OUT), { recursive: true, force: true }); } catch (e) { /* left behind, harmless */ }
c.ok(existsSync(join(root, 'dist', 'chrome', 'background-ai.js')), 'lean build: the full build in dist was left as it was');
console.log('Browser: Chromium ' + 'with the lean package');
process.exit(c.done('lean build') ? 1 : 0);
