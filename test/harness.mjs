// Shared Playwright helpers for the Anuvak tests.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch (e) { pw = require('/opt/npm-tools/node_modules/playwright'); }
// ANUVAK_PLAYWRIGHT points at another copy of Playwright for the Firefox rows, which is how an older Firefox
// gets tested: a Playwright release can only drive the Firefox build it was made for. Chromium is always
// driven by the current Playwright, which copes with older Chromium builds.
const pwFirefox = process.env.ANUVAK_PLAYWRIGHT ? require(process.env.ANUVAK_PLAYWRIGHT) : pw;
// The suites that drive pages through the mocked extension API run on either engine. Set ANUVAK_BROWSER=firefox
// to run them on the Mozilla engine, and ANUVAK_FIREFOX to a Firefox binary if Playwright cannot find its own.
// ANUVAK_BROWSER=webkit runs them on WebKit, the engine of Safari, as Playwright builds it. That is the engine only:
// Safari itself, its extension loader and its voices are not part of it. ANUVAK_WEBKIT is the path of that build.
export const engineName = process.env.ANUVAK_BROWSER === 'firefox' ? 'firefox' : process.env.ANUVAK_BROWSER === 'webkit' ? 'webkit' : 'chromium';
const firefoxOptions = (opts) => Object.assign({}, opts, process.env.ANUVAK_FIREFOX ? { executablePath: process.env.ANUVAK_FIREFOX } : {});
export const firefox = { launch: (opts) => pwFirefox.firefox.launch(firefoxOptions(opts)), launchPersistentContext: (dir, opts) => pwFirefox.firefox.launchPersistentContext(dir, firefoxOptions(opts)) };
// ANUVAK_CHROMIUM is the path of another Chromium or Chrome binary to test with.
const chromiumOptions = (opts) => {
  if (!process.env.ANUVAK_CHROMIUM) return opts;
  const out = Object.assign({}, opts, { executablePath: process.env.ANUVAK_CHROMIUM });
  // Extensions only load in the new headless mode, which older Chrome versions want named.
  if ((out.args || []).some((a) => a.startsWith('--load-extension'))) out.args = out.args.concat('--headless=new');
  return out;
};
export const realChromium = { launch: (opts) => pw.chromium.launch(chromiumOptions(opts)), launchPersistentContext: (dir, opts) => pw.chromium.launchPersistentContext(dir, chromiumOptions(opts)) };
const webkitOptions = (opts) => Object.assign({}, opts, process.env.ANUVAK_WEBKIT ? { executablePath: process.env.ANUVAK_WEBKIT } : {});
export const webkit = { launch: (opts) => pw.webkit.launch(webkitOptions(opts)), launchPersistentContext: (dir, opts) => pw.webkit.launchPersistentContext(dir, webkitOptions(opts)) };
export const chromium = engineName === 'firefox' ? firefox : engineName === 'webkit' ? webkit : realChromium;
// The Chromium that Playwright ships, whatever browser is under test. The tests print their PDF fixtures
// with it, because an old Chromium cannot make an untagged PDF on request.
export const fixtureChromium = pw.chromium;
// Starts the selected engine and prints which browser the suite runs on.
export async function launchEngine() {
  const browser = await chromium.launch();
  console.log('Browser: ' + ({ firefox: 'Firefox ', webkit: 'WebKit ', chromium: 'Chromium ' })[engineName] + browser.version());
  return browser;
}
export const here = dirname(fileURLToPath(import.meta.url));
export const root = join(here, '..');
const manifest = JSON.parse(readFileSync(join(root, 'src', 'manifest.base.json'), 'utf8'));
export const contentFiles = manifest.content_scripts[0].js;

// opts.context: extra page options, for example a phone sized screen with touch. opts.init: a script that runs
// before the page and before Anuvak, for example a stand-in speech engine.
export async function openFixture(browser, file, preset, opts) {
  const page = await browser.newPage(Object.assign({ viewport: { width: 1100, height: 800 } }, (opts && opts.context) || {}));
  if (opts && opts.init) await page.addInitScript(opts.init);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript((p) => { window.__anuvakPreset = p; }, preset || {});
  await page.addInitScript({ path: join(here, 'mock-api.js') });
  await page.goto(pathToFileURL(join(here, 'fixtures', file)).href);
  for (const f of contentFiles) await page.addScriptTag({ path: join(root, 'src', f) });
  await page.waitForFunction(() => globalThis.__anuvak && globalThis.__anuvak.ready);
  await page.waitForTimeout(450);
  let seen = 0;
  const api = {
    page, errors,
    // Everything spoken since the last call, as one array of utterances.
    async take() { await page.waitForTimeout(60); const all = await page.evaluate(() => window.__spoken.slice()); const out = all.slice(seen); seen = all.length; return out; },
    async press(key) { await page.keyboard.press(key); return (await api.take()).join(' | '); },
    async lines() { return page.evaluate(() => { const B = globalThis.__anuvak.buffer; globalThis.__anuvak.reader.lines(); return B.lines.map((l) => l.text); }); },
    async mode() { return page.evaluate(() => globalThis.__anuvak.reader.mode); }
  };
  await api.take();
  return api;
}

// Routes for the link check tests. hits collects "METHOD path host" of every request to them.
// PUBLIC_HOST is a name that the tests map to this computer, so that a "public" address can be acted out offline.
export const PUBLIC_HOST = 'public.test';
export function linkCheckRoute(req, res, port, hits) {
  const path = req.url.split('?')[0];
  if (!path.startsWith('/lc/')) return false;
  hits.push(req.method + ' ' + path + ' ' + String(req.headers.host || '').split(':')[0]);
  const to = (loc) => { res.writeHead(302, { location: loc }); res.end(); };
  const plain = (code) => { res.writeHead(code, { 'content-type': 'text/plain' }); res.end(req.method === 'HEAD' ? undefined : 'text'); };
  if (path === '/lc/redir-ok') to('/lc/plain');
  else if (path === '/lc/redir-missing') to('/lc/nothing-here');
  else if (path === '/lc/redir-private') to('http://127.0.0.1:' + port + '/lc/inside');
  else if (path === '/lc/redir-bad') to('http://bad.' + PUBLIC_HOST + ':' + port + '/lc/inside-bad');
  else if (path === '/lc/head-refused') plain(req.method === 'HEAD' ? 405 : 200);
  else if (path === '/lc/head-refused-redirect') { if (req.method === 'HEAD') plain(405); else to('/lc/plain'); }
  else if (path === '/lc/plain' || path === '/lc/inside' || path === '/lc/inside-bad') plain(200);
  else plain(404);
  return true;
}

// A stand-in name service that speaks DNS over HTTPS in the wire format (RFC 8484), for the link check tests.
// /doh/filtered answers like a service that blocks names, /doh/plain like the same service without blocking.
// hits collects "variant name type" of every question. PUBLIC_NAMES are the host names the tests use.
export const PUBLIC_NAMES = [PUBLIC_HOST].concat(['bad', 'inner', 'v6inner', 'gone', 'nx'].map((n) => n + '.' + PUBLIC_HOST));
export function dohRoute(req, res, hits) {
  const u = new URL(req.url, 'http://x');
  if (!u.pathname.startsWith('/doh/')) return false;
  const variant = u.pathname.slice(5), q = Buffer.from(u.searchParams.get('dns') || '', 'base64url');
  const labels = [];
  let i = 12;
  while (q[i]) { labels.push(q.subarray(i + 1, i + 1 + q[i]).toString('latin1')); i += q[i] + 1; }
  const name = labels.join('.'), type = q.readUInt16BE(i + 1), question = q.subarray(12, i + 5);
  hits.push(variant + ' ' + name + ' ' + type);
  const first = name.split('.')[0];
  let code = 0, data = [];
  const v4 = (a) => Buffer.from(a.split('.').map(Number)), v6 = (hex) => Buffer.from(hex, 'hex');
  if (first === 'gone' || (first === 'nx' && variant === 'filtered')) code = 3;
  else if (first === 'bad') data = [type === 1 ? v4('0.0.0.0') : v6('00'.repeat(16))];
  else if (first === 'inner') data = type === 1 ? [v4('192.168.7.7')] : [];
  else if (first === 'v6inner') data = type === 28 ? [v6('fd00' + '00'.repeat(13) + '01')] : [];
  else data = type === 1 ? [v4('203.0.113.10')] : [];
  const head = Buffer.alloc(12);
  head.writeUInt16BE(0x8180 | code, 2); head.writeUInt16BE(1, 4); head.writeUInt16BE(data.length, 6);
  const answers = data.map((d) => { const a = Buffer.alloc(12); a.writeUInt16BE(0xc00c, 0); a.writeUInt16BE(type, 2); a.writeUInt16BE(1, 4); a.writeUInt32BE(60, 6); a.writeUInt16BE(d.length, 10); return Buffer.concat([a, d]); });
  res.writeHead(200, { 'content-type': 'application/dns-message' });
  res.end(Buffer.concat([head, question].concat(answers)));
  return true;
}

export function makeChecker() {
  let pass = 0, fail = 0;
  return {
    ok(cond, label, got) { if (cond) pass++; else { fail++; console.log('FAIL  ' + label + (got !== undefined ? '\n      got: ' + JSON.stringify(got) : '')); } },
    eq(got, want, label) { this.ok(got === want, label + ' (want ' + JSON.stringify(want) + ')', got); },
    has(got, part, label) { this.ok(String(got).includes(part), label + ' (want it to include ' + JSON.stringify(part) + ')', got); },
    done(name) { console.log(`${name}: ${pass} passed, ${fail} failed`); return fail; }
  };
}
