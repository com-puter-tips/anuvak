// Loads a built Chromium package as a real unpacked extension and checks that it starts, speaks
// through the background worker, hands reading over to frames and back, and that its own pages load.
// ANUVAK_PACKAGE picks the package: chrome (the default), edge or opera. All three run on the Chromium engine.
import { realChromium as chromium, makeChecker, here, root, linkCheckRoute, dohRoute, PUBLIC_HOST } from './harness.mjs';
import { createServer } from 'node:http';
import { readFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const c = makeChecker();
const lcHits = [], dohHits = [], openEnded = [];
const server = createServer((req, res) => {
  if (linkCheckRoute(req, res, server.address().port, lcHits)) return;
  if (dohRoute(req, res, dohHits)) return;
  // A page whose HTML never finishes: the first part arrives and the connection stays open.
  if (req.url.split('?')[0] === '/never-ends') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.write('<!doctype html><html lang="en"><head><title>Never ends</title></head><body><h1>First heading</h1><p>The rest of this page never arrives.</p>' + ' '.repeat(2048));
    openEnded.push(res);
    return;
  }
  let body = null;
  const name = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'page.html';
  try { body = readFileSync(join(here, 'fixtures', name)); } catch (e) { body = null; }
  if (!body) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': name.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/plain' });
  res.end(body);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;
const PACKAGE = /^(chrome|edge|opera)$/.test(process.env.ANUVAK_PACKAGE || '') ? process.env.ANUVAK_PACKAGE : 'chrome';
const ext = join(root, 'dist', PACKAGE);
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'anuvak-')), {
  channel: 'chromium', headless: true,
  // The name of a public host is mapped to this computer, for the link check tests.
  args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext, '--host-resolver-rules=MAP ' + PUBLIC_HOST + ' 127.0.0.1, MAP *.' + PUBLIC_HOST + ' 127.0.0.1']
});
let sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 15000 });
const id = new URL(sw.url()).host;
c.ok(/^[a-p]{32}$/.test(id), 'extension service worker is running', sw.url());
await sw.evaluate(() => chrome.storage.local.set({ autoSayAll: false, earcons: false }));

const errors = [];
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(base + '/page.html');
await page.waitForTimeout(1200);
const log = async () => { await page.waitForTimeout(250); return sw.evaluate(() => log.slice()); };
let said = await log();
c.ok(said.includes('Anuvak test page'), 'title goes through the background worker', said);
// A script of the page fakes key presses: the real extension leaves them alone.
{
  const before = (await log()).length;
  const eaten = await page.evaluate(async () => {
    const out = [];
    for (const [key, code, mods] of [['h', 'KeyH', {}], ['t', 'KeyT', { ctrlKey: true, altKey: true }], ['ArrowDown', 'ArrowDown', {}]]) {
      const o = Object.assign({ key, code, bubbles: true, cancelable: true }, mods), d = new KeyboardEvent('keydown', o);
      document.body.dispatchEvent(d); document.body.dispatchEvent(new KeyboardEvent('keyup', o));
      out.push(d.defaultPrevented);
    }
    await new Promise((res) => setTimeout(res, 500));
    return out.join(' ');
  });
  c.ok(eaten === 'false false false' && (await log()).length === before, 'key events faked by a page script run no command and speak nothing', [eaten, (await log()).slice(before)]);
}
const mark = async () => (await log()).length;
const since = async (n) => (await log()).slice(n).join(' | ');

// The speech viewer sits in a closed shadow root. The debugging protocol can look inside it.
const viewerText = async (pg) => {
  const cdp = await ctx.newCDPSession(pg);
  const { root: doc } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  await cdp.detach();
  let host = null;
  const find = (node) => { if (host) return; if (node.localName === 'div' && (node.attributes || []).some((a) => /2147483647/.test(a))) { host = node; return; } (node.children || []).forEach(find); };
  find(doc);
  const out = [];
  const text = (node) => { if (node.nodeType === 3) out.push(node.nodeValue); (node.children || []).forEach(text); };
  ((host && host.shadowRoots) || []).forEach(text);
  return out.join(' ');
};
const voiceCount = await sw.evaluate(() => new Promise((res) => chrome.tts.getVoices((v) => res(v.length))));
const version = (await sw.evaluate(() => navigator.userAgent)).replace(/^.*Chrome\/([\d.]+).*$/, '$1');
// A browser with no voice (Chrome on Linux by default) answers every phrase with an error.
// This test build has a voice of its own, so a browser without voices is no longer silent.
const builtIn = await sw.evaluate(async () => (await engineFor()) === 'pico');
if (!voiceCount && builtIn) c.ok(!(await viewerText(page)).includes('No voice is installed'), 'with the built-in voice a browser without voices gets no silence notice');
else if (!voiceCount) c.has(await viewerText(page), 'No voice is installed', 'with no voice installed the speech viewer appears and says why there is no sound');

let n = await mark();
await page.keyboard.press('h');
c.eq(await since(n), 'main landmark, heading level 1 Welcome to the test page', 'h works in the real extension');
n = await mark();
await page.keyboard.press('m');
c.eq(await since(n), 'frame Embedded frame', 'm finds the frame');
n = await mark();
await page.keyboard.press('Enter');
await page.waitForTimeout(400);
c.eq(await since(n), 'frame, Inside the frame', 'enter moves reading into the frame');
n = await mark();
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(400);
c.eq(await since(n), 'out of frame, button collapsed More info', 'leaving the frame continues in the parent page');
c.ok(await page.evaluate(() => !!Array.from(document.documentElement.children).find((e) => e.localName === 'div' && /2147483647/.test(e.getAttribute('style') || ''))), 'overlay host is attached');
c.eq(await page.evaluate(() => Array.from(document.querySelectorAll('*')).filter((e) => /anuvak/i.test(e.localName) || Array.from(e.attributes).some((a) => /anuvak/i.test(a.name) || (a.name !== 'href' && a.name !== 'src' && a.name !== 'content' && /anuvak/i.test(a.value)))).map((e) => e.localName).join(',')), '', 'nothing that Anuvak adds to a page carries its name: no element, no attribute');

// extension pages read themselves and build their controls
const opt = await ctx.newPage();
opt.on('pageerror', (e) => errors.push('options: ' + String(e)));
await opt.goto(`chrome-extension://${id}/options/options.html`);
await opt.waitForTimeout(900);
c.ok(await opt.evaluate(() => document.querySelectorAll('#settings input, #settings select').length) >= 15, 'options page builds its controls');
c.ok(await opt.evaluate(() => document.querySelectorAll('#commands tr').length) > 60, 'keyboard reference lists the commands');
c.ok((await log()).includes('Anuvak options and keyboard help'), 'options page announces itself');
n = await mark();
await opt.keyboard.press('h');
c.has(await since(n), 'heading level 2 Speech', 'options page is readable with the screen reader');
// Translation. This browser build has the translator interface or not, and no language packs either way:
// the section has to say what is possible, and reading has to go on when a speech language is chosen.
c.ok(await opt.evaluate(() => !!document.getElementById('translation') && !!(document.getElementById('opt-speakIn') || document.getElementById('tr-none'))), 'options page has the translation section');
if (await opt.evaluate(() => !!document.getElementById('opt-speakIn'))) {
  c.ok(await opt.evaluate(() => document.getElementById('opt-speakIn').options.length) === 40, 'the speech language list has off and 39 languages');
  await opt.selectOption('#opt-speakIn', 'es');
  await opt.waitForTimeout(3600);
  const trStatus = await opt.evaluate(() => document.getElementById('tr-status').textContent);
  c.ok(/Spanish|translator/.test(trStatus), 'choosing a speech language says what this browser can do', trStatus);
  n = await mark();
  await opt.keyboard.press('ArrowDown');
  await opt.waitForTimeout(3400);
  c.ok((await since(n)).trim().length > 3, 'reading goes on when the chosen language cannot be translated or spoken here', await since(n));
  await opt.selectOption('#opt-speakIn', '');
  await opt.waitForTimeout(300);
  c.eq(await opt.evaluate(() => globalThis.__anuvak.settings.speakIn), '', 'the speech language can be switched off again');
}
await opt.evaluate(() => { const b = document.getElementById('opt-speechViewer'); b.click(); });
await opt.waitForTimeout(300);
c.eq(await sw.evaluate(async () => (await chrome.storage.local.get('speechViewer')).speechViewer), true, 'options are saved to storage');

const pop = await ctx.newPage();
pop.on('pageerror', (e) => errors.push('popup: ' + String(e)));
await pop.goto(`chrome-extension://${id}/popup/popup.html`);
await pop.waitForTimeout(700);
c.eq(await pop.evaluate(() => document.getElementById('toggle').textContent), 'Screen reader is on', 'popup shows the state');
n = await mark();
await pop.evaluate(() => document.getElementById('toggle').click());
await pop.waitForTimeout(400);
c.has(await since(n), 'Screen reader off', 'turning off is announced by the background worker');
await pop.evaluate(() => document.getElementById('toggle').click());
await pop.waitForTimeout(400);

// page checker: run from the toolbar path, read the report, point back at the page, scan the site, check links
const bad = await ctx.newPage();
bad.on('pageerror', (e) => errors.push('bad: ' + String(e)));
await bad.goto(base + '/bad.html');
await bad.waitForTimeout(900);
// a single page app style view change: the address changes, content appears, focus stays put and nothing is announced
await bad.evaluate(() => { location.hash = '#/second'; const p = document.createElement('p'); p.textContent = 'Second view'; document.body.appendChild(p); });
await bad.waitForTimeout(1900);
const reportPromise = ctx.waitForEvent('page', { timeout: 20000 });
await sw.evaluate(async (prefix) => { const tabs = await chrome.tabs.query({ url: prefix + '/bad.html' }); await chrome.tabs.sendMessage(tabs[0].id, { t: 'cmd', name: 'pageCheck', via: 'bg' }, { frameId: 0 }); }, base);
const report = await reportPromise;
report.on('pageerror', (e) => errors.push('report: ' + String(e)));
await report.waitForSelector('details', { timeout: 15000 });
c.has(await report.title(), 'Anuvak report: Bad', 'report tab opens with the page title');
c.ok(await report.evaluate(() => document.querySelectorAll('details').length) > 35, 'report lists the issues');
// What to fix first: a work list made on the device, and the same list as text. No AI is involved and nothing is sent.
const fix = await report.evaluate(() => {
  const items = Array.from(document.querySelectorAll('#fix-list > li')).map((li) => li.textContent);
  const firstWarning = items.findIndex((t) => /^Warning:/.test(t)), lastError = items.map((t) => /^Error:/.test(t)).lastIndexOf(true);
  return { head: document.querySelector('#fix-first h2').textContent, n: items.length, first: items[0] || '', ordered: firstWarning < 0 || lastError < firstWarning,
    aiButtons: document.querySelectorAll('.ai-only').length, aiShown: Array.from(document.querySelectorAll('.ai-only')).filter((e) => !e.hidden).length };
});
c.ok(/^What to fix first \(\d+\)$/.test(fix.head) && fix.n === 10 && /^Error: /.test(fix.first) && /place/.test(fix.first) && /First place: /.test(fix.first) && fix.ordered, 'report: what to fix first lists the accessibility findings, errors before warnings, with how to fix and where', [fix.head, fix.n, fix.first.slice(0, 160)]);
c.ok(fix.aiButtons > 5 && fix.aiShown === 0, 'report: while AI help is off, no button that asks an AI is shown', [fix.aiButtons, fix.aiShown]);
await report.evaluate(() => document.getElementById('fix-text-btn').click());
await report.waitForSelector('#fix-text', { timeout: 5000 });
const fixText = await report.evaluate(() => ({ text: document.getElementById('fix-text').value, status: document.querySelector('[role=status]').textContent }));
c.ok(/^Accessibility fix list for Bad/.test(fixText.text) && /\n1\. \[Error\] /.test(fixText.text) && /\n   How to fix: /.test(fixText.text) && /\n   Where: /.test(fixText.text) && /\[Warning\]/.test(fixText.text) && !/\[Notice\][\s\S]*\[Error\]/.test(fixText.text),
  'report: the fix list as text names every finding with how to fix it and where, ready for a developer', fixText.text.slice(0, 300));
c.ok(/The fix list (was copied|is in the box below)/.test(fixText.status), 'report: says whether the fix list was copied or waits in the box', fixText.status);
// Nothing sensitive on disk: the report and the list of checked addresses live in the session memory of the browser.
const kept = await sw.evaluate(async () => {
  const local = await chrome.storage.local.get(null), session = await chrome.storage.session.get(null);
  return { local: Object.keys(local), reportsInMemory: Object.keys(session).filter((k) => /^report:/.test(k)).length, addresses: (session.history || []).length, onDisk: JSON.stringify(local).includes('bad.html') };
});
c.ok(kept.reportsInMemory === 1 && kept.addresses === 1 && !kept.onDisk && !kept.local.some((k) => /^report:|^history$|^reportKeys$/.test(k)), 'the report and the checked address are kept in memory only, not on disk', kept);
const allowedKeys = await report.evaluate(() => Object.keys(globalThis.__anuvak.defaults).concat(['selftest']));
c.ok(kept.local.every((k) => allowedKeys.includes(k)), 'every name in the storage on disk is a setting from the list of settings', kept.local.filter((k) => !allowedKeys.includes(k)));
c.eq(await sw.evaluate(() => new Promise((res) => { const done = (v) => res(v === undefined ? 'no answer' : v); try { AnuvakTools.onMessage({ t: 'reportGet', id: 'report:1700000000000' }, { id: chrome.runtime.id, url: 'https://example.com/', tab: { id: 1 } }, done) === undefined && res('refused'); } catch (e) { res('error'); } })), 'refused', 'a website script cannot ask the background for a report');
c.eq(await sw.evaluate(() => { try { return AnuvakTools.onMessage({ t: 'checkLinks', urls: ['http://192.168.1.1/'] }, { id: chrome.runtime.id, url: 'https://example.com/', tab: { id: 1 } }, () => {}) === undefined ? 'refused' : 'taken'; } catch (e) { return 'error'; } }), 'refused', 'and it cannot make the background request addresses');
// Opening a PDF in the reader: only the top frame of a tab may ask, and only for the address that tab is showing.
const pdfAsk = await sw.evaluate(async (prefix) => {
  const [tab] = await chrome.tabs.query({ url: prefix + '/bad.html' });
  const ask = (sender, url) => AnuvakTools.onMessage({ t: 'openPdf', url }, Object.assign({ id: chrome.runtime.id }, sender), () => {});
  ask({ tab: { id: tab.id, url: tab.url }, url: tab.url, frameId: 0 }, 'https://other.example/paper.pdf');
  ask({ tab: { id: tab.id, url: tab.url }, url: prefix + '/frame.html', frameId: 3 }, prefix + '/frame.html');
  await new Promise((res) => setTimeout(res, 700));
  return (await chrome.tabs.get(tab.id)).url;
}, base);
c.ok(/\/bad\.html/.test(pdfAsk) && !/viewer\.html/.test(pdfAsk), 'a page cannot send its tab to the PDF reader with another address, and a frame cannot send it at all', pdfAsk);
c.has(await report.evaluate(() => document.body.innerText), 'Text does not have enough contrast', 'report names the contrast problem');
const spell = await report.evaluate(() => { const d = Array.from(document.querySelectorAll('details')).find((x) => /Possible spelling mistakes/.test(x.textContent)); return d ? d.textContent : ''; });
c.ok(/recieve/.test(spell) && /documnet/.test(spell) && /accessibilty/.test(spell) && !/tomorrow|report\b/.test(spell.replace(/Possible spelling mistakes.*?correct\./, '')), 'spelling check lists the misspelled words and not the correct ones', spell.slice(0, 300));
const reportText = await report.evaluate(() => document.body.innerText);
c.has(reportText, 'The view changed without a page load and nothing told a screen reader', 'silent view change in a single page app is reported');
c.has(reportText, 'The view changed but the page title stayed the same', 'view change without a new title is reported');
c.has(reportText, 'A score is not a statement of conformance', 'report says a score is not a conformance claim');
c.eq(await report.evaluate(() => document.querySelectorAll('fieldset').length), 14, 'manual review lists 14 checks');
c.ok(await report.evaluate(() => /From the page: \d+ item/.test(document.querySelector('fieldset').textContent)), 'manual review shows evidence from the page');
await report.evaluate(() => { document.querySelector('input[name=manual-alt][value=fail]').click(); const t = document.querySelector('fieldset textarea'); t.value = 'Logo alt is a file name.'; t.dispatchEvent(new Event('change')); });
c.has(await report.evaluate(() => Array.from(document.querySelectorAll('[role=status]')).pop().textContent), '1 of 14 manual checks answered, 1 failed', 'manual review keeps a tally');
await report.evaluate(() => Array.from(document.querySelectorAll('button')).find((b) => b.textContent.startsWith('Scan')).click());
await report.waitForFunction(() => /Site scan finished/.test(document.querySelector('[role=status]').textContent), null, { timeout: 20000 });
c.has(await report.evaluate(() => document.body.innerText), 'Second page', 'site scan checks linked pages');
await report.evaluate(() => Array.from(document.querySelectorAll('button')).find((b) => b.textContent.startsWith('Check links')).click());
await report.waitForFunction(() => /Link check finished/.test(document.querySelector('[role=status]').textContent), null, { timeout: 40000 });
c.has(await report.evaluate(() => document.body.innerText), 'files/report.pdf', 'link check finds the broken link');
await report.evaluate(() => Array.from(document.querySelectorAll('button')).find((b) => b.textContent.startsWith('Draft')).click());
c.has(await report.evaluate(() => document.querySelector('textarea').value), 'partially conformant with WCAG 2.2 level AA', 'accessibility statement draft');
c.has(await report.evaluate(() => document.querySelector('textarea').value), 'Manual check failed: Do the text alternatives say what each image shows or does? Logo alt is a file name.', 'statement draft includes failed manual checks');
n = await mark();
await report.evaluate(() => { const d = Array.from(document.querySelectorAll('details')).find((x) => /enough contrast/.test(x.textContent)); d.open = true; Array.from(d.querySelectorAll('button')).find((b) => b.textContent === 'Show on page').click(); });
await report.waitForTimeout(700);
c.has(await since(n), 'This gray text is too faint', 'show on page moves the reader to the element');
await report.reload();
await report.waitForSelector('fieldset');
c.ok(await report.evaluate(() => document.querySelector('input[name=manual-alt][value=fail]').checked && document.querySelector('fieldset textarea').value === 'Logo alt is a file name.'), 'manual review answers are saved with the report');

// ---- the link check and private networks ----
{
  const port = server.address().port, pub = 'http://' + PUBLIC_HOST + ':' + port, loop = 'http://127.0.0.1:' + port;
  const table = await sw.evaluate(() => {
    const P = AnuvakTools.privateHost;
    const priv = ['localhost', 'a.localhost', 'printer', '10.1.2.3', '127.0.0.1', '169.254.169.254', '172.16.0.1', '172.31.255.255', '192.168.0.1', '100.64.0.1', '0.0.0.0', '192.0.0.8', '198.18.0.1', '224.0.0.1', '255.255.255.255',
      '[::1]', '[::]', '[fd00::1]', '[fe80::1]', '[ff02::1]', '[::ffff:c0a8:1]', '[::ffff:7f00:1]', '[64:ff9b::a00:1]', '[2002:c0a8:101::1]', 'nas.local', 'wiki.corp', 'router.home.arpa', 'build.internal', 'LOCALHOST.', ''];
    const pub = ['example.com', '8.8.8.8', '172.15.0.1', '172.32.0.1', '192.0.66.2', '100.63.0.1', '100.128.0.1', '169.253.0.1', '198.20.0.1', '223.255.255.1',
      '[2606:4700::1111]', '[2001:4860:4860::8888]', '[::ffff:808:808]', '[64:ff9b::808:808]', 'localhost.example.com', 'homework.example', 'local.example.org', 'public.test'];
    return { wrongPrivate: priv.filter((h) => !P(h)), wrongPublic: pub.filter((h) => P(h)) };
  });
  c.ok(table.wrongPrivate.length === 0 && table.wrongPublic.length === 0, 'the link check tells private addresses and names from public ones (30 private, 18 public)', table);
  const reportId = new URL(report.url()).searchParams.get('id');
  const ask = (id, urls) => report.evaluate(([i, u]) => globalThis.__anuvak.send({ t: 'checkLinks', id: i, urls: u }), [id, urls]);
  const count = (re) => lcHits.filter((x) => re.test(x)).length;
  // The checked page is on this computer, so addresses on this computer are asked.
  lcHits.length = 0;
  const own = await ask(reportId, [loop + '/lc/plain', loop + '/lc/redir-ok', loop + '/lc/redir-missing', loop + '/lc/head-refused', loop + '/lc/head-refused-redirect']);
  c.eq([own[loop + '/lc/plain'], own[loop + '/lc/redir-ok'], own[loop + '/lc/redir-missing'], own[loop + '/lc/head-refused'], own[loop + '/lc/head-refused-redirect']].join(' '), '200 200 404 200 -3',
    'link check: a page on this computer may check links to this computer, redirects are followed and a broken target is found');
  c.ok(count(/^GET \/lc\/(plain|redir-ok|redir-missing) /) === 0 && count(/^HEAD \/lc\/redir-ok /) === 2 && count(/^GET \/lc\/head-refused /) === 1, 'link check: a link that sends the browser on is followed with HEAD only', lcHits.slice());
  // A page on a public address: the same addresses are not asked at all.
  const pubId = 'report:1700000000001';
  await sw.evaluate(([id, from]) => chrome.storage.session.set({ [id]: { url: from, from, title: 'Public', links: [] } }), [pubId, pub + '/bad.html']);
  lcHits.length = 0;
  const odd = ['http://2130706433:' + port + '/lc/never-2', 'http://[::ffff:127.0.0.1]:' + port + '/lc/never-3', 'http://localhost:' + port + '/lc/never-4', 'http://0x7f.1:' + port + '/lc/never-5'];
  const urls = [pub + '/lc/plain', pub + '/lc/redir-ok', pub + '/lc/redir-private', loop + '/lc/never-1', 'http://192.168.1.1/'].concat(odd);
  const res = await ask(pubId, urls);
  c.eq([res[pub + '/lc/plain'], res[pub + '/lc/redir-ok'], res[pub + '/lc/redir-private'], res[loop + '/lc/never-1'], res['http://192.168.1.1/']].concat(odd.map((u) => res[u])).join(' '), '200 200 -2 -1 -1 -1 -1 -1 -1',
    'link check: from a public page, public links are checked, private ones are not asked, and a link that leads into a private network is named');
  c.ok(count(/\/lc\/never-/) === 0, 'link check: no request reaches an address on this computer, however it is written', lcHits.filter((x) => /never-/.test(x)));
  c.ok(count(/^GET \/lc\/inside /) === 0 && count(/^HEAD \/lc\/inside /) === 1, 'link check: the address behind such a link gets one HEAD request and no GET', lcHits.filter((x) => /inside/.test(x)));
  // What the report page shows for it.
  const data = await report.evaluate((id) => globalThis.__anuvak.send({ t: 'reportGet', id }), reportId);
  await sw.evaluate(([id, rec]) => chrome.storage.session.set({ [id]: rec }), [pubId, Object.assign({}, data.data, { from: pub + '/bad.html', links: [pub + '/lc/plain', pub + '/lc/redir-private', loop + '/lc/never-6'] })]);
  const pubReport = await ctx.newPage();
  pubReport.on('pageerror', (e) => errors.push('public report: ' + String(e)));
  await pubReport.goto(`chrome-extension://${id}/report/report.html?id=${encodeURIComponent(pubId)}`);
  await pubReport.waitForSelector('details', { timeout: 15000 });
  await pubReport.evaluate(() => Array.from(document.querySelectorAll('button')).find((b) => b.textContent.startsWith('Check links')).click());
  await pubReport.waitForFunction(() => /Link check finished/.test(document.querySelector('[role=status]').textContent), null, { timeout: 40000 });
  const shown = await pubReport.evaluate(() => document.body.innerText);
  c.ok(/All 2 links responded\./.test(shown) && /1 link was not checked, because it points into a private network or to this computer/.test(shown) && /1 link leads from a public address into a private network/.test(shown) && count(/never-6/) === 0,
    'link check: the report says which links were not checked and which lead into a private network', shown.slice(shown.indexOf('Link check'), shown.indexOf('Link check') + 600));
  await pubReport.close();
}

// the in-browser self-test page (the same page used to check Firefox, Tor Browser and Safari by hand)
const st = await ctx.newPage();
st.on('pageerror', (e) => errors.push('selftest: ' + String(e)));
await st.goto(`chrome-extension://${id}/selftest/selftest.html`);
await st.waitForFunction(() => /Self-test finished/.test(document.getElementById('summary').textContent), null, { timeout: 60000 });
const stText = await st.evaluate(() => document.getElementById('plain').value);
c.ok(/ 0 failed/.test(stText.split('\n')[0]), 'self-test page reports no failures in Chromium', stText.split('\n').filter((l) => !/^PASS/.test(l)).join('\n'));
c.ok(/^NOTE {2}Touch controls: not shown here/m.test(stText), 'on a computer the self-test notes that the touch controls are not shown', (stText.match(/^.*Touch controls.*$/m) || [''])[0]);
c.ok(/^PASS {2}Access keys of websites: This browser uses Alt for the access keys of a website, and the screen reader key is Insert or Control\+Alt\. These are different keys/m.test(stText), 'the self-test says that access keys of websites and the screen reader key do not clash here', (stText.match(/^.*Access keys of websites.*$/m) || [''])[0]);
c.ok(/PASS {2}PDF engine/.test(stText) && /PASS {2}Key H moves/.test(stText) && /PASS {2}Page checker/.test(stText) && /PASS {2}Running on open websites/.test(stText) && /(PASS|NOTE) {2}Translation: /.test(stText), 'self-test covers keys, checker, PDF engine, translation and open tabs', stText.split('\n').filter((l) => /^PASS/.test(l)).length);
c.eq(await st.evaluate(() => document.getElementById('grant').hidden), true, 'the grant button stays hidden when website access is already granted');

// A page whose HTML never finishes still gets a screen reader, a few seconds after it began.
{
  const slow = await ctx.newPage();
  await slow.goto(base + '/never-ends', { waitUntil: 'commit' });
  const ping = () => sw.evaluate(async (u) => { const [t] = await chrome.tabs.query({ url: u }); try { return await chrome.tabs.sendMessage(t.id, { t: 'ping', via: 'bg' }, { frameId: 0 }); } catch (e) { return null; } }, base + '/never-ends');
  const early = await ping();
  let late = null;
  for (let waited = 0; waited < 12000 && !(late && late.ready); waited += 500) { await slow.waitForTimeout(500); late = await ping(); }
  c.ok(!(early && early.ready) && !!late && late.ready && (await slow.evaluate(() => document.readyState)) === 'loading', 'a page that never finishes loading gets the screen reader anyway', [early, late]);
  const n0 = (await log()).length;
  await slow.bringToFront();
  await slow.waitForTimeout(700);
  await slow.keyboard.press('ArrowDown');
  await slow.waitForTimeout(600);
  c.has((await log()).slice(n0).join(' | '), 'The rest of this page never arrives', 'and the part that arrived can be read with the arrow keys');
  // The self-test names the state of each tab. A tab that the browser put to sleep is no failure.
  // Chromium 116 itself crashes when a test asks it to put a tab to sleep, so the two checks are left out on browsers
  // older than version 120. Versions between 116 and 158 were not tried.
  const major = parseInt(((await sw.evaluate(() => navigator.userAgent)).match(/Chrome\/(\d+)/) || [0, '0'])[1], 10);
  if (major >= 120) {
    const nap = await ctx.newPage();
    await nap.goto(base + '/page.html?nap');
    await nap.waitForTimeout(600);
    const slept = await sw.evaluate(async (u) => { const [t] = await chrome.tabs.query({ url: u }); try { await chrome.tabs.discard(t.id); } catch (e) { return String(e); } const all = await chrome.tabs.query({}); return all.filter((x) => x.discarded).length; }, base + '/page.html?nap');
    await st.bringToFront();
    const rows = await st.evaluate(() => chrome.runtime.sendMessage({ t: 'selftestTabs' }));
    c.ok(slept === 1 && rows.tabs.filter((t) => t.asleep && !t.ok).length === 1 && rows.tabs.some((t) => t.ok && t.ready), 'the self-test is told which tab is asleep', [slept, rows.tabs.map((t) => [t.ok, t.ready, t.asleep, t.loading])]);
    await st.reload();
    await st.waitForFunction(() => /Self-test finished/.test(document.getElementById('summary').textContent), null, { timeout: 60000 });
    const again = await st.evaluate(() => document.getElementById('plain').value);
    const tabsLine = (again.match(/^.*Running on open websites.*$/m) || [''])[0];
    c.ok(/^PASS {2}Running on open websites: .*127\.0\.0\.1 asleep.*1 tab is asleep or frozen/.test(tabsLine) && / 0 failed/.test(again.split('\n')[0]), 'the self-test names a sleeping tab and does not count it as a failure', tabsLine);
  } else console.log('note: the sleeping tab checks are left out on Chromium ' + major + ', which crashes when a test puts a tab to sleep');
  await slow.close();
}
await st.close();

// closed shadow roots (readable only through the extension API), and changing a key on the options page
const g = await ctx.newPage();
g.on('pageerror', (e) => errors.push('guide: ' + String(e)));
await g.goto(base + '/guide.html');
await g.waitForTimeout(900);
n = await mark();
for (const k of ['2', '2', '2', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown']) { await g.keyboard.press(k); await g.waitForTimeout(140); }
c.has(await since(n), 'ClosedShadowText', 'text inside a closed shadow root is read');
const opt2 = await ctx.newPage();
opt2.on('pageerror', (e) => errors.push('options: ' + String(e)));
await opt2.goto(`chrome-extension://${id}/options/options.html`);
await opt2.waitForSelector('#key-next_h');
c.ok(await opt2.evaluate(() => !!document.getElementById('opt-dictionary')), 'options page has the pronunciation editor');
await opt2.click('#key-next_h');
await opt2.keyboard.press('j');
await opt2.waitForFunction(() => /is now on j/.test(document.getElementById('keystatus').textContent), null, { timeout: 5000 }).catch(() => {});
c.has(await opt2.evaluate(() => document.getElementById('keystatus').textContent), 'Next heading is now on j', 'options page moves a command to a new key');
await g.bringToFront();
await g.waitForTimeout(300);
n = await mark();
await g.keyboard.press('Shift+j');
await g.waitForTimeout(200);
c.has(await since(n), 'heading level', 'the new key works at once in tabs that are already open');
await sw.evaluate(() => chrome.storage.local.set({ customKeys: {} }));
await opt2.close();
await g.close();

// per-site pause: nothing is read and keys are left alone on a paused site
await report.waitForTimeout(900);
await sw.evaluate(() => chrome.storage.local.set({ pausedSites: ['127.0.0.1'] }));
n = await mark();
const quiet = await ctx.newPage();
await quiet.goto(base + '/page.html');
await quiet.waitForTimeout(900);
await quiet.keyboard.press('h');
await quiet.waitForTimeout(300);
c.eq(await since(n), '', 'a paused site is not read');
c.eq(await quiet.evaluate(() => !!Array.from(document.documentElement.children).find((e) => e.localName === 'div' && /2147483647/.test(e.getAttribute('style') || ''))), false, 'a paused site gets nothing added to the page');
await sw.evaluate(() => chrome.storage.local.set({ pausedSites: [] }));
await quiet.waitForTimeout(400);
n = await mark();
await quiet.keyboard.press('h');
c.has(await since(n), 'heading level', 'resuming the site brings the reader back');
{
  // the screen reader key as a prefix: Control+Semicolon, then the command key
  await quiet.waitForTimeout(500);
  const at = await mark();
  await quiet.keyboard.press('Control+Semicolon');
  await quiet.keyboard.press('KeyT');
  const got = await since(at);
  c.ok(got.includes('screen reader key') && got.includes('Anuvak test page'), 'Control+Semicolon then T reads the page title', got);
  // say all has to keep moving whether or not the browser can speak
  await sw.evaluate(() => chrome.storage.local.set({ autoSayAll: true, rate: 3 }));
  const from = await mark();
  await quiet.reload();
  let heard = '';
  for (let waited = 0; waited < 40000 && !heard.includes('heading level 2 Lists'); waited += 500) { await quiet.waitForTimeout(500); heard = await since(from); }
  c.has(heard, 'heading level 2 Lists', 'say all reads on down the page' + (builtIn ? ' with the built-in voice' : voiceCount ? '' : ' although no voice is installed'));
  await sw.evaluate(() => chrome.storage.local.set({ autoSayAll: false, rate: 1 }));
}
// ---------- phones and tablets: the real package on a phone sized touch screen ----------
{
  await sw.evaluate(() => chrome.storage.local.set({ autoSayAll: false, rate: 1, touchBar: 'auto', tapToHear: false, speechViewer: false }));
  const phone = await ctx.newPage();
  phone.on('pageerror', (e) => errors.push(String(e)));
  const cdp = await ctx.newCDPSession(phone);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await phone.goto(base + '/touch.html');
  await phone.waitForTimeout(1200);
  c.ok(await phone.evaluate(() => matchMedia('(pointer: coarse)').matches), 'the test page runs as a touch screen');
  // The bar lives in the closed shadow root. The debugging protocol finds its buttons and their place on screen.
  const barBoxes = async () => {
    const { root: doc } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
    let bar = null;
    const attr = (n, name) => { const a = n.attributes || []; const i = a.indexOf(name); return i >= 0 && i % 2 === 0 ? a[i + 1] : ''; };
    const find = (n) => { if (bar) return; if (attr(n, 'id') === 'touchbar') { bar = n; return; } (n.children || []).forEach(find); (n.shadowRoots || []).forEach(find); };
    find(doc);
    const out = {};
    for (const kid of (bar && bar.children) || []) {
      try { const { model } = await cdp.send('DOM.getBoxModel', { nodeId: kid.nodeId }); const q = model.border; out[attr(kid, 'id')] = { x: (q[0] + q[4]) / 2, y: (q[1] + q[5]) / 2, w: Math.round(q[2] - q[0]), h: Math.round(q[5] - q[1]) }; } catch (e) { /* not shown */ }
    }
    return out;
  };
  const tap = async (pt) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pt.x, y: pt.y }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  let boxes = await barBoxes();
  c.eq(Object.keys(boxes).join(','), 'prev,next,activate,read,unit,explore,more', 'in the real extension the touch controls appear by themselves on a touch screen');
  c.ok(Object.values(boxes).length === 7 && Object.values(boxes).every((b) => b.w >= 48 && b.h >= 48), 'every control is at least 48 by 48 pixels there too', boxes);
  if (boxes.next) {
    await phone.keyboard.press('Control+Home');
    let at = await mark();
    await tap(boxes.next);
    c.has(await since(at), 'First paragraph', 'a tap on Next reads the next line through the real speech path');
    at = await mark();
    await tap(boxes.explore);
    c.has(await since(at), 'tap to hear on', 'a tap on Tap to hear turns it on');
    const pt = await phone.evaluate(() => { const r = document.getElementById('btn').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    at = await mark();
    await tap(pt);
    const heardTap = await since(at);
    c.ok(heardTap.includes('Press me') && (await phone.evaluate(() => window.__hits.btn)) === 0, 'then a tap on a button reads it and does not press it', heardTap);
    await tap(pt); await tap(pt);
    await phone.waitForTimeout(300);
    c.eq(await phone.evaluate(() => window.__hits.btn), 1, 'and a double tap presses it');
    await sw.evaluate(() => chrome.storage.local.set({ tapToHear: false }));
  }
  // The extension's own pages on a narrow phone screen: nothing may stick out sideways.
  for (const [name, path] of [['popup', 'popup/popup.html'], ['options', 'options/options.html'], ['self-test', 'selftest/selftest.html'], ['page report', 'report/report.html'], ['privacy page', 'privacy/privacy.html'], ['PDF reader', 'pdf/viewer.html']]) {
    const pg = await ctx.newPage();
    const dev = await ctx.newCDPSession(pg);
    await dev.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 740, deviceScaleFactor: 3, mobile: true });
    await dev.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await pg.goto('chrome-extension://' + id + '/' + path);
    // An extension page runs in a process of its own, and the touch setting of the test does not follow it there.
    await dev.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await dev.send('Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: 'mobile' });
    await pg.waitForTimeout(name === 'self-test' ? 2500 : 900);
    const fit = await pg.evaluate(() => {
      const small = Array.from(document.querySelectorAll('main button, main select, main input[type=text], main input[type=number]')).filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 43.5; }).map((e) => (e.id || e.textContent || e.tagName).slice(0, 30));
      return { vw: window.innerWidth, sw: document.documentElement.scrollWidth, viewport: !!document.querySelector('meta[name=viewport]'), small, coarse: matchMedia('(pointer: coarse)').matches };
    });
    c.ok(fit.viewport && fit.sw <= fit.vw + 1, 'the ' + name + ' page fits a 360 pixel wide phone screen', fit);
    c.ok(fit.coarse && fit.small.length === 0, 'the buttons and fields of the ' + name + ' page are finger sized', fit);
    if (name === 'self-test') {
      // Run the self-test again now that the page is a touch screen: its touch line must find the controls.
      await pg.evaluate(() => document.getElementById('again').click());
      await pg.waitForTimeout(600);
      await pg.waitForFunction(() => /Self-test finished/.test(document.getElementById('summary').textContent), null, { timeout: 60000 });
      const lines = await pg.evaluate(() => document.getElementById('plain').value);
      c.ok(/^PASS {2}Touch controls: 7 controls/m.test(lines) && / 0 failed/.test(lines.split('\n')[0]), 'on a touch screen the self-test finds the touch controls and reports no failure', lines.split('\n').filter((l) => !/^PASS/.test(l) || /Touch/.test(l)).join(' / ').slice(0, 600));
    }
    await pg.close();
  }
  await sw.evaluate(() => chrome.storage.local.set({ touchBar: 'auto' }));
  await phone.close();
}
c.ok(errors.length === 0, 'no script errors', errors);
// A report comes from a script inside a web page: it is cut down to plain data within limits before it is kept.
{
  const tidy = await sw.evaluate(() => {
    const deep = {}; let at = deep; for (let i = 0; i < 30; i++) { at.next = {}; at = at.next; }
    const raw = JSON.parse('{"__proto__": {"polluted": true}, "constructor": 1}');
    Object.assign(raw, { url: 'https://example.org/' + 'a'.repeat(9000), title: 5, links: ['javascript:alert(1)', 'https://ok.example/', 7, 'ftp://x/', 'http://also.example/'], big: 'x'.repeat(50000), list: new Array(9000).fill(1), deep, n: Infinity });
    const t = AnuvakTools.tidyReport(raw);
    let depth = 0; for (let x = t.deep; x && typeof x === 'object'; x = x.next) depth++;
    return { url: t.url.length, title: t.title, links: t.links, big: t.big.length, list: t.list.length, depth, n: t.n, proto: Object.prototype.hasOwnProperty.call(t, '__proto__') || Object.prototype.hasOwnProperty.call(t, 'constructor'), polluted: ({}).polluted === true };
  });
  c.ok(tidy.url === 4000 && tidy.title === '' && tidy.links.join(' ') === 'https://ok.example/ http://also.example/' && tidy.big === 20000 && tidy.list === 5000 && tidy.depth <= 10 && tidy.n === 0 && !tidy.proto && !tidy.polluted,
    'a report is cut down before it is kept: only http links, no long strings, no huge lists, no deep nesting, no names that change how objects work', tidy);
}

// ---- the link check with a name service ----
{
  const port = server.address().port, loop = 'http://127.0.0.1:' + port, at = (n) => 'http://' + (n ? n + '.' : '') + PUBLIC_HOST + ':' + port;
  c.eq(await sw.evaluate(() => AnuvakTools.dnsQuestion('www.example.com', 1)), 'AAABAAABAAAAAAAAA3d3dwdleGFtcGxlA2NvbQAAAQAB', 'name service: the question is written as the standard for DNS over HTTPS shows it (the example of RFC 8484)');
  const pubId = 'report:1700000000001';
  await sw.evaluate(([id, from]) => chrome.storage.session.set({ [id]: { url: from, from, title: 'Public', links: [] } }), [pubId, at('') + '/bad.html']);
  const realId = await sw.evaluate(async () => { const m = await chrome.storage.session.get({ reportKeys: [] }); return m.reportKeys[m.reportKeys.length - 1] || ''; });
  const own = await ctx.newPage();
  await own.goto(`chrome-extension://${id}/selftest/selftest.html`);
  const ask = (rid, urls) => own.evaluate(([i, u]) => globalThis.__anuvak.send({ t: 'checkLinks', id: i, urls: u }), [rid, urls]);
  const set = (o) => sw.evaluate((v) => chrome.storage.local.set(v), o);
  // The person's own service, here a stand-in on the test machine.
  await set({ linkResolver: 'custom', linkResolverUrl: loop + '/doh/filtered' });
  lcHits.length = 0; dohHits.length = 0;
  const urls = [at('') + '/lc/plain', at('bad') + '/lc/never-b', at('inner') + '/lc/never-i', at('v6inner') + '/lc/never-v', at('gone') + '/lc/never-g', at('') + '/lc/redir-bad'];
  const res = await ask(pubId, urls);
  c.eq(urls.map((u) => res[u]).join(' '), '200 -4 -1 -1 -5 -4', 'name service: a good name is checked, a blocked name and a missing name are not asked, a public name that points into a private network is not asked, and a link that leads to a blocked name is named');
  c.ok(lcHits.filter((x) => /never-/.test(x)).length === 0 && lcHits.filter((x) => /^GET \/lc\/inside-bad/.test(x)).length === 0, 'name service: no request reaches a blocked, missing or private name', lcHits.filter((x) => /never-|inside-bad/.test(x)));
  const asked = Array.from(new Set(dohHits.map((x) => x.split(' ')[1]))).sort().join(' ');
  c.eq(asked, ['bad', 'gone', 'inner', 'v6inner'].map((n) => n + '.' + PUBLIC_HOST).concat([PUBLIC_HOST]).sort().join(' '), 'name service: it is asked for host names only, each for its two address kinds');
  // A page on this computer that links to this computer: the name service is not asked about that address.
  dohHits.length = 0;
  const local = await ask(realId, [loop + '/lc/plain']);
  c.ok(local[loop + '/lc/plain'] === 200 && dohHits.length === 0, 'name service: addresses of this computer and of a private network are never sent to it', [local, dohHits.slice()]);
  // A service that answers a blocked name like a missing one (Quad9 does): the same service without blocking tells them apart.
  await sw.evaluate(([f, p]) => { AnuvakTools.resolvers.quad9.url = f; AnuvakTools.resolvers.quad9.plain = p; }, [loop + '/doh/filtered', loop + '/doh/plain']);
  await set({ linkResolver: 'quad9' });
  const twin = await ask(pubId, [at('nx') + '/lc/never-n', at('gone') + '/lc/never-g2']);
  c.eq([twin[at('nx') + '/lc/never-n'], twin[at('gone') + '/lc/never-g2']].join(' '), '-4 -5', 'name service: where a blocked name is answered like a missing one, the twin service without blocking tells the two apart');
  // A service that does not answer: the links are not checked and the report says so.
  await set({ linkResolver: 'custom', linkResolverUrl: 'http://127.0.0.1:1/doh' });
  lcHits.length = 0;
  const down = await ask(pubId, [at('') + '/lc/plain']);
  c.ok(down[at('') + '/lc/plain'] === -6 && lcHits.length === 0, 'name service: when it does not answer, the link is not asked', [down, lcHits.slice()]);
  // An address that is not https and not on this computer is not used as a name service.
  await set({ linkResolver: 'custom', linkResolverUrl: 'http://' + PUBLIC_HOST + ':' + port + '/doh/filtered' });
  dohHits.length = 0;
  const plainHttp = await ask(pubId, [at('bad') + '/lc/plain']);
  c.ok(plainHttp[at('bad') + '/lc/plain'] === 200 && dohHits.length === 0, 'name service: an address with plain http on another computer is not used', [plainHttp, dohHits.slice()]);
  // What the report shows for a blocked name.
  await set({ linkResolver: 'custom', linkResolverUrl: loop + '/doh/filtered' });
  const data = await own.evaluate((rid) => globalThis.__anuvak.send({ t: 'reportGet', id: rid }), realId);
  await sw.evaluate(([rid, rec]) => chrome.storage.session.set({ [rid]: rec }), [pubId, Object.assign({}, data.data, { from: at('') + '/bad.html', links: [at('') + '/lc/plain', at('bad') + '/lc/never-b2'] })]);
  const rp = await ctx.newPage();
  rp.on('pageerror', (e) => errors.push('report with name service: ' + String(e)));
  await rp.goto(`chrome-extension://${id}/report/report.html?id=${encodeURIComponent(pubId)}`);
  await rp.waitForSelector('details', { timeout: 15000 });
  await rp.evaluate(() => Array.from(document.querySelectorAll('button')).find((b) => b.textContent.startsWith('Check links')).click());
  await rp.waitForFunction(() => /Link check finished/.test(document.querySelector('[role=status]').textContent), null, { timeout: 40000 });
  const seen = await rp.evaluate(() => ({ text: (document.getElementById('links-blocked') || {}).textContent || '', vt: Array.from(document.querySelectorAll('a')).filter((a) => /virustotal/.test(a.href)).map((a) => a.href), asLink: Array.from(document.querySelectorAll('a')).some((a) => /never-b2/.test(a.href)) }));
  c.ok(/1 link was not asked, because the name service you chose blocks its name/.test(seen.text) && seen.vt.join() === 'https://www.virustotal.com/gui/domain/bad.' + PUBLIC_HOST && !seen.asLink, 'name service: the report names the blocked link as text, not as a link, and offers a look at VirusTotal', seen);
  await set({ linkResolver: 'off', linkResolverUrl: '' });
  await rp.close(); await own.close();
}

// ---- every setting shows what it means, the privacy page, network voices, paused sites ----
{
  const port = server.address().port, loop = 'http://127.0.0.1:' + port;
  // The choice between voices of this device and network voices, with a list of stand-in voices.
  const picks = await sw.evaluate(async () => {
    const keep = { voices, voice: settings.voice, net: settings.networkVoices, auto: settings.autoLanguage };
    voices = [{ voiceName: 'Local EN GB', lang: 'en-GB', remote: false }, { voiceName: 'Local EN US', lang: 'en-US', remote: false }, { voiceName: 'Net EN', lang: 'en-US', remote: true },
      { voiceName: 'Net HI', lang: 'hi-IN', remote: true }, { voiceName: 'Local ES', lang: 'es-ES', remote: false }, { voiceName: 'Net ES', lang: 'es-ES', remote: true }, { voiceName: 'Local DE', lang: 'de-DE', remote: false }];
    const pick = (it) => { const o = ttsOptions(it); return (o.voiceName || '-') + '/' + (o.lang || '-'); };
    Object.assign(settings, { voice: '', networkVoices: false, autoLanguage: true });
    const off = [pick({}), pick({ lang: 'hi' }), pick({ lang: 'es' }), pick({ lang: 'de' })].join(' ');
    settings.networkVoices = true;
    const on = [pick({}), pick({ lang: 'hi' }), pick({ lang: 'es' })].join(' ');
    Object.assign(settings, { voice: 'Net EN', networkVoices: false });
    const chosen = pick({});
    // Only network voices in the browser: the built-in voice speaks, where it can play.
    Object.assign(settings, { voice: '', networkVoices: false });
    voices = [{ voiceName: 'Net EN', lang: 'en-US', remote: true }];
    const want = canHostVoice && !voiceBroken ? 'pico' : 'tts';
    const engines = [await engineFor(), want].join(' ') + ' | ';
    settings.networkVoices = true;
    const allowed = await engineFor();
    const lang = navigator.language;
    Object.assign(settings, { voice: keep.voice, networkVoices: keep.net, autoLanguage: keep.auto });
    voices = keep.voices;
    return { off, on, chosen, engines, allowed, lang };
  });
  c.eq(picks.off, 'Local EN US/- Local EN US/- Local ES/- -/de', 'network voices off: Anuvak names a voice of this device, does not switch to a language that only a network voice speaks, and lets the browser choose where every voice is on this device');
  c.eq(picks.on, '-/- -/hi -/es', 'network voices on: the browser chooses, as before');
  c.eq(picks.chosen, 'Net EN/-', 'a network voice that the person chose by name is used');
  c.ok(picks.engines.split(' | ')[0].split(' ')[0] === picks.engines.split(' | ')[0].split(' ')[1] && picks.allowed === 'tts', 'with only network voices in the browser, the built-in voice speaks unless network voices are allowed', picks);

  // The options page: a note under every control, the voice list marks network voices, and the paused sites.
  await sw.evaluate(() => { voices = [{ voiceName: 'Local EN US', lang: 'en-US', remote: false }, { voiceName: 'Net EN', lang: 'en-US', remote: true }]; return chrome.storage.local.set({ pausedSites: ['example.org', 'paused.example'] }); });
  const op = await ctx.newPage();
  op.on('pageerror', (e) => errors.push('options, notes: ' + String(e)));
  await op.goto(`chrome-extension://${id}/options/options.html`);
  await op.waitForSelector('#paused-list li');
  await op.waitForFunction(() => document.getElementById('voice-now') && document.getElementById('voice-now').textContent.length > 10, null, { timeout: 8000 }).catch(() => {});
  const notes = await op.evaluate(() => {
    const controls = Array.from(document.querySelectorAll('#settings .setting'));
    const fields = Array.from(document.querySelectorAll('#settings input[id^="opt-"], #settings select[id^="opt-"], #settings textarea[id^="opt-"]'));
    const described = (f) => { const idref = f.getAttribute('aria-describedby'); return !!idref && !!document.getElementById(idref); };
    return { controls: controls.length, without: controls.filter((x) => !x.querySelector('.implication')).length, plain: fields.filter((f) => f.closest('.setting') && !described(f)).map((f) => f.id),
      all: document.querySelectorAll('.implication').length, care: Array.from(document.querySelectorAll('.implication')).filter((n) => n.textContent.startsWith('Decide with care.')).length,
      netOption: Array.from(document.getElementById('opt-voice').options).map((o) => o.textContent).filter((t) => /, network voice$/.test(t)).length, now: document.getElementById('voice-now').textContent };
  });
  c.ok(notes.controls >= 25 && notes.without === 0 && notes.plain.length === 0 && notes.all >= 38 && notes.care >= 9, 'options page: every control carries a note on privacy and security, tied to its field', notes);
  c.ok(notes.netOption === 1 && /voices of this device/.test(notes.now), 'options page: network voices are marked in the voice list, and a line says what speaks now', notes);
  await op.selectOption('#opt-voice', 'Net EN');
  await op.waitForFunction(() => /network voice\. Everything Anuvak speaks is sent/.test(document.getElementById('voice-now').textContent), null, { timeout: 5000 }).catch(() => {});
  c.has(await op.evaluate(() => document.getElementById('voice-now').textContent), 'the voice you chose is a network voice. Everything Anuvak speaks is sent to the maker of that voice', 'options page: choosing a network voice says at once that the text is sent away');
  await op.selectOption('#opt-voice', '');
  c.eq(await op.evaluate(() => Array.from(document.querySelectorAll('#paused-list li')).map((li) => li.firstChild.textContent.trim()).join(',')), 'example.org,paused.example', 'options page: the paused sites are listed');
  await op.click('#paused-list li button');
  await op.waitForFunction(() => document.querySelectorAll('#paused-list li button').length === 1, null, { timeout: 5000 }).catch(() => {});
  c.eq(JSON.stringify((await sw.evaluate(() => chrome.storage.local.get({ pausedSites: null }))).pausedSites), '["paused.example"]', 'options page: one paused site can be removed');
  await op.click('#paused-clear');
  await op.waitForTimeout(300);
  c.eq(JSON.stringify((await sw.evaluate(() => chrome.storage.local.get({ pausedSites: null }))).pausedSites), '[]', 'options page: the whole list can be removed');
  // The link check with following switched off: one request, and the link is listed as not followed.
  await op.evaluate(() => document.getElementById('opt-linkRedirects').click());
  await op.waitForTimeout(300);
  lcHits.length = 0;
  const reportId2 = await sw.evaluate(async () => { const m = await chrome.storage.session.get({ reportKeys: [] }); return m.reportKeys[m.reportKeys.length - 1] || ''; });
  const stay = await op.evaluate(([i, u]) => globalThis.__anuvak.send({ t: 'checkLinks', id: i, urls: [u] }), [reportId2, loop + '/lc/redir-ok']);
  c.ok(stay[loop + '/lc/redir-ok'] === -3 && lcHits.filter((x) => /redir-ok/.test(x)).length === 1 && lcHits.filter((x) => /\/lc\/plain/.test(x)).length === 0, 'link check: with following switched off, a link that sends the browser on gets one request and is not followed', [stay, lcHits.slice()]);
  await op.evaluate(() => document.getElementById('opt-linkRedirects').click());

  // The privacy page.
  const pv = await ctx.newPage();
  pv.on('pageerror', (e) => errors.push('privacy page: ' + String(e)));
  await pv.goto(`chrome-extension://${id}/privacy/privacy.html`);
  await pv.waitForSelector('#settings-table tbody tr');
  const view = await pv.evaluate(() => ({ now: Array.from(document.querySelectorAll('#now li')).map((li) => li.textContent), kept: Array.from(document.querySelectorAll('#kept li')).map((li) => li.textContent),
    rows: document.querySelectorAll('#settings-table tbody tr').length, first: document.querySelector('#settings-table tbody tr td:nth-child(3)').textContent, last: Array.from(document.querySelectorAll('#settings-table tbody tr td:nth-child(3)')).pop().textContent,
    may: document.querySelectorAll('#may li').length }));
  c.ok(view.now.length === 7 && /^AI tools: the connection is off/.test(view.now[5]) && /^Speech: /.test(view.now[0]) && /^AI help: /.test(view.now[1]) && /^Translation: /.test(view.now[2]) && /^Link check: .*followed with a HEAD request only/.test(view.now[3]) && /No site is paused/.test(view.now[4]), 'privacy page: says what can leave this computer right now', view.now);
  c.ok(view.rows === 61 && view.first === 'Decide with care' && view.last === 'No effect' && view.may >= 3, 'privacy page: lists every setting with its value and meaning, the ones to decide with care first', [view.rows, view.first, view.last, view.may]);
  c.ok(/In memory, until the browser closes: [1-9]\d* reports? of the page checker/.test(view.kept[1]) && /^On disk/.test(view.kept[0]), 'privacy page: says what is kept on disk and what in memory', view.kept);
  await pv.click('#forget-reports');
  await pv.waitForFunction(() => /are gone/.test(document.getElementById('status').textContent), null, { timeout: 5000 }).catch(() => {});
  const gone = await sw.evaluate(async () => { const m = await chrome.storage.session.get(null); return Object.keys(m).filter((k) => /^report:|^history$|^reportKeys$/.test(k) && k !== 'report:1700000000001').length; });
  c.ok(gone === 0 && /0 reports of the page checker, 0 checked addresses/.test(await pv.evaluate(() => document.getElementById('kept').textContent)), 'privacy page: the reports and checked addresses can be forgotten at once', gone);
  await pv.click('#erase');
  const armed = await pv.evaluate(() => document.getElementById('erase').textContent);
  const before = Object.keys(await sw.evaluate(() => chrome.storage.local.get(null))).length;
  await pv.click('#erase');
  await pv.waitForFunction(() => /Everything is erased/.test(document.getElementById('status').textContent), null, { timeout: 5000 }).catch(() => {});
  const after = Object.keys(await sw.evaluate(() => chrome.storage.local.get(null))).length;
  c.ok(/Press again to erase/.test(armed) && before > 0 && after === 0, 'privacy page: erasing everything asks for a second press and then leaves nothing on disk', [armed, before, after]);
  await sw.evaluate(() => { voices = null; });
  await pv.close();
  await op.close();
}

await ctx.close();
for (const res of openEnded) { try { res.destroy(); } catch (e) { /* already closed */ } }
server.close();
console.log('Browser: Chromium ' + version + ', ' + PACKAGE + ' package, voices: ' + voiceCount);
process.exit(c.done('real extension' + (PACKAGE === 'chrome' ? '' : ', ' + PACKAGE + ' package')) ? 1 : 0);
