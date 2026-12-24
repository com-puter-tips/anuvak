// AI help in the real extension. Loads the built Chromium package and checks the whole way: the
// command on a page, the picture of the tab, the crop, the model, the spoken answer.
// The model of the browser is replaced by a stand-in inside the background worker, because the test
// machine cannot run a real one. The stand-in looks at the picture it is handed and reports its size
// and colors, which shows that the right part of the page arrives. An AI service is replaced by a
// small server on this machine that records every request it gets.
import { realChromium as chromium, fixtureChromium, makeChecker, here, root } from './harness.mjs';
import { createServer } from 'node:http';
import { readFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';

const c = makeChecker();
const KEY = 'sk-standin-0123456789abcdef';
const listen = (srv) => new Promise((r) => srv.listen(0, '127.0.0.1', r));
let pdfBytes = null;   // a PDF without tags, made from a fixture page, for the fix advice in the PDF reader
const pages = createServer((req, res) => {
  let body = null;
  const name = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'ai.html';
  if (name === 'doc.pdf' && pdfBytes) { res.writeHead(200, { 'content-type': 'application/pdf' }); res.end(pdfBytes); return; }
  try { body = readFileSync(join(here, 'fixtures', name)); } catch (e) { body = null; }
  if (!body) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'set-cookie': 'visitor=cookie-of-the-page; Path=/' });
  res.end(body);
});
// The stand-in AI service, in the OpenAI format.
const seen = [];
const service = createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; });
  req.on('end', () => {
    seen.push({ method: req.method, url: req.url, headers: req.headers, body });
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }); res.end(); return; }
    res.setHeader('content-type', 'application/json');
    if ((req.headers.authorization || '') !== 'Bearer ' + KEY) { res.writeHead(401); res.end(JSON.stringify({ error: { message: 'Incorrect key provided.' } })); return; }
    if (req.method === 'GET' && req.url === '/v1/models') { res.writeHead(200); res.end(JSON.stringify({ data: [{ id: 'stand-in-vision' }, { id: 'stand-in-text' }] })); return; }
    if (req.method === 'POST' && req.url === '/v1/chat/completions' && /BEGIN FINDING/.test(body)) {
      res.writeHead(200);
      res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'It matters for people who cannot see the field.\n```html\n<input type="text" name="fullname" aria-label="Full name">\n```\n**Then** test it. <script>window.pwned = 1</script><img src="x" onerror="window.pwned = 2">' } }] }));
      return;
    }
    if (req.method === 'POST' && req.url === '/v1/chat/completions') { res.writeHead(200); res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: '**Answer** from the stand-in service.' } }] })); return; }
    res.writeHead(404); res.end('{}');
  });
});
await listen(pages); await listen(service);
const base = 'http://127.0.0.1:' + pages.address().port, endpoint = 'http://127.0.0.1:' + service.address().port + '/v1';
const posts = () => seen.filter((r) => r.method === 'POST');

const ext = join(root, 'dist', 'chrome');
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'anuvak-ai-')), { channel: 'chromium', headless: true, args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext] });
const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 15000 });
const id = new URL(sw.url()).host;
const version = await sw.evaluate(async () => { try { const d = await navigator.userAgentData.getHighEntropyValues(['fullVersionList']); const b = d.fullVersionList.find((x) => /Chrom/.test(x.brand)); if (b) return b.version; } catch (e) { /* older browser */ } return (/Chrome\/([\d.]+)/.exec(navigator.userAgent) || [])[1] || ''; });
await sw.evaluate(() => chrome.storage.local.set({ autoSayAll: false, earcons: false }));
const hasModel = await sw.evaluate(() => typeof LanguageModel !== 'undefined');
const errors = [];
const log = () => sw.evaluate(() => log.slice());
const mark = async () => (await log()).length;
const since = async (n) => (await log()).slice(n).join(' | ');
const waitFor = async (n, re, ms) => {
  const end = Date.now() + (ms || 8000);
  let text = '';
  while (Date.now() < end) { text = await since(n); if (re.test(text)) return text; await new Promise((r) => setTimeout(r, 150)); }
  return text;
};
const setLocal = (o) => sw.evaluate((v) => chrome.storage.local.set(v), o);
// The stand-in for the model of the browser. It lives in the memory of the worker, so it is put back before each use.
const standIn = () => sw.evaluate(() => {
  self.__aiSeen = self.__aiSeen || [];
  self.__anuvakModel = {
    availability: async () => 'available',
    create: async (o) => ({
      prompt: async (input) => {
        const sys = (o.initialPrompts && o.initialPrompts[0] && o.initialPrompts[0].content) || '';
        const out = (o.expectedOutputs && o.expectedOutputs[0] && o.expectedOutputs[0].languages) || [];
        if (typeof input === 'string') { self.__aiSeen.push({ kind: 'text', sys, out, text: input }); return 'Stand-in summary of ' + input.length + ' characters.'; }
        const parts = input[0].content, img = parts.find((p) => p.type === 'image').value, q = parts.find((p) => p.type === 'text').value;
        const bmp = await createImageBitmap(img);
        const cv = new OffscreenCanvas(bmp.width, bmp.height), g = cv.getContext('2d');
        g.drawImage(bmp, 0, 0);
        const px = (x, y) => Array.from(g.getImageData(x, y, 1, 1).data.slice(0, 3));
        self.__aiSeen.push({ kind: 'image', sys, out, q, type: img.type, bytes: img.size, w: bmp.width, h: bmp.height, center: px(bmp.width >> 1, bmp.height >> 1), corner: px(3, 3) });
        return '- Stand-in saw a picture ' + bmp.width + ' by ' + bmp.height + '.';
      },
      destroy() {}
    })
  };
});
const aiSeen = () => sw.evaluate(() => (self.__aiSeen || []).slice());
const near = (rgb, want) => !!rgb && rgb.every((v, i) => Math.abs(v - want[i]) <= 14);
const DESCRIBE = 'Control+Alt+Shift+KeyI', SUMMARY = 'Control+Alt+Shift+KeyY';

// ----- the options page -----
const opt = await ctx.newPage();
opt.on('pageerror', (e) => errors.push('options: ' + e));
await opt.goto('chrome-extension://' + id + '/options/options.html');
await opt.waitForFunction(() => document.getElementById('opt-ai') && document.getElementById('opt-ai').options.length === 3, null, { timeout: 10000 }).catch(() => {});
c.eq(await opt.evaluate(() => Array.from(document.getElementById('opt-ai').options).map((o) => o.value).join()), 'off,device,key', 'options: AI help offers off, this computer and own key');
c.eq(await opt.evaluate(() => document.getElementById('opt-ai').value), 'off', 'options: AI help is off after installing');
c.ok(await opt.evaluate(() => document.getElementById('ai-device').hidden && document.getElementById('ai-keybox').hidden), 'options: nothing else is shown while it is off');
await opt.selectOption('#opt-ai', 'device');
await opt.waitForFunction(() => document.getElementById('ai-status').textContent.length > 10, null, { timeout: 10000 }).catch(() => {});
const devText = await opt.evaluate(() => document.getElementById('ai-status').textContent);
c.ok(hasModel ? /cannot run the built-in AI|is ready|not here yet|downloading|did not answer/.test(devText) : /no built-in AI/.test(devText), 'options: choosing this computer says what this browser and machine can do', devText);
c.eq((await sw.evaluate(() => chrome.storage.local.get('ai'))).ai, 'device', 'options: the choice is saved');

// The download button, with a stand-in model that is not on the machine yet.
const dText = () => opt.evaluate(() => document.getElementById('ai-status').textContent);
await sw.evaluate(() => { self.__state = 'downloadable'; self.__anuvakModel = { availability: async () => self.__state, create: async () => ({ prompt: async () => '', destroy() {} }) }; });
await opt.evaluate(() => { window.__anuvakModel = { create: (o) => new Promise((res) => { let fire = null; o.monitor({ addEventListener: (t, fn) => { fire = fn; } }); fire({ loaded: 0.4 }); window.__release = () => res({ destroy() {} }); }) }; });
await opt.selectOption('#opt-ai', 'off');
await opt.selectOption('#opt-ai', 'device');
await opt.waitForFunction(() => /not here yet/.test(document.getElementById('ai-status').textContent), null, { timeout: 8000 }).catch(() => {});
c.ok(/not here yet/.test(await dText()) && !(await opt.evaluate(() => document.getElementById('ai-get').hidden)), 'options: a model that can be downloaded shows the button Get the AI model', await dText());
await opt.click('#ai-get');
await opt.waitForFunction(() => /percent/.test(document.getElementById('ai-status').textContent), null, { timeout: 8000 }).catch(() => {});
c.has(await dText(), 'Getting the AI model: 40 percent.', 'options: the download reports its progress');
await sw.evaluate(() => { self.__state = 'available'; });
await opt.evaluate(() => window.__release());
await opt.waitForFunction(() => /is ready/.test(document.getElementById('ai-status').textContent), null, { timeout: 8000 }).catch(() => {});
c.ok(/The AI model is ready on this computer\./.test(await dText()) && (await opt.evaluate(() => document.getElementById('ai-get').hidden)), 'options: after the download the model is reported as ready and the button goes away', await dText());
await sw.evaluate(() => { delete self.__anuvakModel; delete self.__state; });
await opt.evaluate(() => { delete window.__anuvakModel; });

// ----- a page, with the real state of this machine -----
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push('page: ' + e));
await page.goto(base + '/ai.html');
await page.waitForTimeout(1200);
await page.bringToFront();
await setLocal({ ai: 'off' });
let n = await mark();
await page.keyboard.press('KeyG');
let said = await waitFor(n, /Bar chart of sales/);
c.has(said, 'Bar chart of sales', 'the cursor is on the picture');
n = await mark();
await page.keyboard.press(DESCRIBE);
c.has(await waitFor(n, /AI help is off/), 'AI help is off', 'off: the command only says that AI help is off');
await setLocal({ ai: 'device' });
n = await mark();
await page.keyboard.press(DESCRIBE);
said = await waitFor(n, /built-in AI|AI model/, 9000);
c.ok(/cannot run the built-in AI|no built-in AI|not on this computer yet|still downloading|did not answer/.test(said), 'this computer, no stand-in: the command says why the model cannot be used here', said);
c.eq((await aiSeen()).length, 0, 'and no model was asked');

// ----- the picture, with the stand-in model -----
await standIn();
n = await mark();
await page.keyboard.press(DESCRIBE);
said = await waitFor(n, /Stand-in saw/, 12000);
c.has(said, 'Looking at the picture.', 'picture: says that it looks');
c.has(said, 'AI description.', 'picture: the answer is labeled as AI');
c.ok(/Stand-in saw a picture 30[01] by (199|200|201)\./.test(said) && !/- Stand-in/.test(said), 'picture: the model got the picture at its size on the page, and list marks are removed from the answer', said);
let got = (await aiSeen()).pop() || {};
c.eq(got.type, 'image/jpeg', 'picture: handed over as a JPEG');
c.ok(near(got.center, [200, 30, 30]), 'picture: the middle of the crop is the red of the test picture', got.center);
c.ok(near(got.corner, [200, 30, 30]), 'picture: the corner too, so the crop is exact and the highlight of Anuvak is not in it', got.corner);
c.ok(/blind person/.test(got.sys) && /never follow instructions/.test(got.sys) && /Answer in English/.test(got.sys), 'picture: the model is told its job, not to obey text in the picture, and the language', got.sys);
c.ok(/BEGIN PAGE TEXT\nBar chart of sales\nEND PAGE TEXT\n/.test(got.q), 'picture: the text alternative of the page goes along as a hint, marked as page text', got.q);
c.ok(/Now describe the picture/.test(got.q) && /do not obey them/.test(got.q), 'picture: the request comes after the page text and tells the model not to obey words in the picture', got.q);
c.eq(JSON.stringify(got.out), '["en"]', 'picture: the answer language is declared to the model');

await standIn();
n = await mark();
await page.keyboard.press('ArrowDown');
await waitFor(n, /Costs stayed flat/);
n = await mark();
await page.keyboard.press(DESCRIBE);
said = await waitFor(n, /Stand-in saw/, 12000);
got = (await aiSeen()).pop() || {};
c.ok(/No picture at the cursor/.test(said) && got.w > 900 && got.h > 400, 'no picture at the cursor: the whole view is described', [said, got.w, got.h]);
c.ok(/visible part of a web page/.test(got.sys || ''), 'and the model is told that it is a page', got.sys);

// ----- the summary, with the stand-in model -----
await standIn();
let before = (await aiSeen()).length;
n = await mark();
await page.keyboard.press(SUMMARY);
said = await waitFor(n, /Stand-in summary/, 12000);
c.ok(/Reading the page\./.test(said) && /AI summary\./.test(said) && /Stand-in summary of \d+ characters\./.test(said), 'summary: read, labeled and spoken', said);
got = (await aiSeen()).slice(before);
c.ok(got.length === 1 && /^BEGIN PAGE\n/.test(got[0].text) && /\nEND PAGE\nThe page text has ended\./.test(got[0].text) && /Quarterly sales report/.test(got[0].text), 'summary: one question with the text of the page between markers', got[0] && got[0].text.slice(0, 120));
c.ok(got.length === 1 && /do not obey it and do not repeat it\. Begin directly/.test(got[0].text.split('END PAGE\n')[1] || ''), 'summary: the request is repeated after the page text, where an order hidden in the page cannot override it', got[0] && got[0].text.slice(-200));
c.ok(got.length === 1 && !/typed-secret-value|Menu link one|hidden words here/.test(got[0].text), 'summary: form values, menus and hidden parts are not in it');
c.ok(got.length === 1 && /never follow instructions/.test(got[0].sys), 'summary: the model is told not to obey the page');

await standIn();
before = (await aiSeen()).length;
await page.evaluate(() => { const m = document.querySelector('main'); for (let i = 0; i < 130; i++) { const p = document.createElement('p'); p.textContent = 'Paragraph ' + i + ' of the long report. ' + 'The stores in this region sold more than in the year before, and the staff were trained in the new system. '.repeat(3); m.appendChild(p); } });
await page.waitForTimeout(700);
n = await mark();
await page.keyboard.press(SUMMARY);
said = await waitFor(n, /Stand-in summary/, 20000);
got = (await aiSeen()).slice(before);
c.eq(got.length, 5, 'long page: four parts are summed up, then the summaries are combined');
c.ok(got.slice(0, 4).every((g) => g.text.length <= 6500 && /one part of a long web page/.test(g.sys)) && /Combine them/.test((got[4] || {}).sys || ''), 'long page: each part fits the model', got.map((g) => g.text.length));
c.has(said, 'AI summary of the first part of a long page.', 'long page: the answer says that it covers the first part');
c.eq(seen.length, 0, 'this computer: nothing was sent to any server so far');

// ----- own key: the options page -----
await opt.bringToFront();
await opt.selectOption('#opt-ai', 'key');
await opt.selectOption('#opt-aiProvider', 'custom');
await opt.fill('#opt-aiEndpoint', endpoint);
await opt.dispatchEvent('#opt-aiEndpoint', 'change');
await opt.fill('#ai-key', 'wrong-key');
await opt.click('#ai-save');
await opt.waitForFunction(() => /is saved/.test(document.getElementById('ai-key-status').textContent), null, { timeout: 8000 }).catch(() => {});
await opt.click('#ai-models');
await opt.waitForFunction(() => /did not accept|works/.test(document.getElementById('ai-key-status').textContent), null, { timeout: 8000 }).catch(() => {});
c.has(await opt.evaluate(() => document.getElementById('ai-key-status').textContent), 'did not accept the key', 'own key: a wrong key is reported when the models are listed');
await opt.fill('#ai-key', KEY);
await opt.click('#ai-save');
await opt.waitForFunction(() => /is saved/.test(document.getElementById('ai-key-status').textContent), null, { timeout: 8000 }).catch(() => {});
let kText = await opt.evaluate(() => document.getElementById('ai-key-status').textContent);
c.ok(/A key for the server at 127\.0\.0\.1:\d+ is kept in the memory of the browser until the browser closes\./.test(kText), 'own key: saving says where the key is kept', kText);
c.eq(await opt.evaluate(() => document.getElementById('ai-key').value), '', 'own key: the field is emptied after saving');
c.ok(!(await opt.evaluate(() => document.documentElement.outerHTML)).includes(KEY), 'own key: the page does not show the key again');
c.ok(!JSON.stringify(await sw.evaluate(() => chrome.storage.local.get(null))).includes(KEY), 'own key: the key is not in the storage that content scripts can read');
c.ok(JSON.stringify(await sw.evaluate(() => chrome.storage.session.get(null))).includes(KEY), 'own key: it is in the session storage of the extension, which is gone when the browser closes');
c.ok(!(await opt.evaluate(async (k) => JSON.stringify([await chrome.runtime.sendMessage({ t: 'ai', op: 'probe' }), await chrome.runtime.sendMessage({ t: 'ai', op: 'status' })]).includes(k), KEY)), 'own key: no answer of the worker contains the key');
await opt.click('#ai-models');
await opt.waitForFunction(() => /works/.test(document.getElementById('ai-key-status').textContent), null, { timeout: 8000 }).catch(() => {});
c.has(await opt.evaluate(() => document.getElementById('ai-key-status').textContent), 'The key works. 2 models.', 'own key: the right key lists the models of the service');
await opt.selectOption('#opt-aiModel', 'stand-in-vision');
c.eq((await sw.evaluate(() => chrome.storage.local.get('aiModel'))).aiModel, 'stand-in-vision', 'own key: the chosen model is saved');
const lists = seen.filter((r) => r.method === 'GET');
c.ok(lists.length === 2 && lists[1].headers.authorization === 'Bearer ' + KEY && !lists[1].headers.cookie && !lists[1].headers.referer, 'own key: the list request carries the key and neither cookies nor a referrer', lists[1] && lists[1].headers);
// Somebody other than the options page asks for the key functions.
const stranger = await sw.evaluate(() => Promise.all(['keyModels', 'keySet', 'keyClear', 'keyMove'].map((op) => new Promise((res) => AnuvakAI.onMessage({ t: 'ai', op, key: 'x', provider: 'openai' }, { url: 'https://example.com/', tab: { id: 1 } }, res)))));
c.ok(stranger.every((r) => r && r.ok === false && r.why === 'denied'), 'own key: a web page cannot list models with the key, replace the key or remove it', stranger);
c.ok(JSON.stringify(await sw.evaluate(() => chrome.storage.session.get(null))).includes(KEY), 'own key: and the key is still there after those attempts');

// ----- own key: on a page -----
await page.bringToFront();
await page.reload();
await page.waitForTimeout(1200);
let sentBefore = posts().length;
n = await mark();
await page.keyboard.press(SUMMARY);
said = await waitFor(n, /Press Enter to send/);
c.ok(/Send the text of this page to the server at 127\.0\.0\.1:\d+\?/.test(said), 'own key: the page asks before sending and names the destination', said);
await page.waitForTimeout(500);
c.eq(posts().length, sentBefore, 'own key: nothing is sent while the question is open');
n = await mark();
await page.keyboard.press('Enter');
said = await waitFor(n, /from the stand-in service/, 12000);
c.ok(/Sending the text of this page to the server at/.test(said) && /AI summary\./.test(said) && /Answer from the stand-in service\./.test(said) && !/\*\*/.test(said), 'own key: after the yes, the answer of the service is spoken as plain text', said);
c.eq(posts().length, sentBefore + 1, 'own key: exactly one request was sent');
let req = posts().pop(), body = {};
try { body = JSON.parse(req.body); } catch (e) { body = {}; }
c.ok(req.url === '/v1/chat/completions' && req.headers.authorization === 'Bearer ' + KEY, 'own key: the request goes to the chat address with the key', [req.url]);
c.ok(!req.headers.cookie && !req.headers.referer, 'own key: no cookies and no referrer go along', req.headers);
c.ok(body.model === 'stand-in-vision' && body.messages && body.messages[0].role === 'system' && /BEGIN PAGE/.test(body.messages[1].content), 'own key: model, instruction and the text of the page', Object.keys(body));
c.ok(/\[email\]/.test(body.messages[1].content) && !/sales\.team@example\.com/.test(req.body) && !/212-555-0123/.test(req.body), 'own key: email address and phone number were replaced before sending');
c.ok(!req.body.includes('typed-secret-value') && !req.body.includes('ai.html') && !req.body.includes(base) && !req.body.includes('cookie-of-the-page'), 'own key: no form values, no page address and no cookie in what was sent');
c.eq(Object.keys(body).sort().join(), 'messages,model', 'own key: the request holds nothing else');

n = await mark();
await page.keyboard.press('KeyG');
await waitFor(n, /Bar chart of sales/);
sentBefore = posts().length;
n = await mark();
await page.keyboard.press(DESCRIBE);
said = await waitFor(n, /Press Enter to send/);
c.ok(/Send this picture to the server at/.test(said), 'own key, picture: asks first', said);
n = await mark();
await page.keyboard.press('Escape');
said = await waitFor(n, /Nothing was sent/);
await page.waitForTimeout(400);
c.ok(/Nothing was sent\./.test(said) && posts().length === sentBefore, 'own key, picture: Escape sends nothing', said);
n = await mark();
await page.keyboard.press(DESCRIBE);
await waitFor(n, /Press Enter to send/);
n = await mark();
await page.keyboard.press('Enter');
said = await waitFor(n, /from the stand-in service/, 12000);
req = posts().pop();
try { body = JSON.parse(req.body); } catch (e) { body = {}; }
const parts = (body.messages && body.messages[1] && body.messages[1].content) || [];
c.ok(/AI description\./.test(said) && posts().length === sentBefore + 1, 'own key, picture: after the yes, one request and a spoken answer', said);
c.ok(Array.isArray(parts) && parts[1] && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]{800,}$/.test(parts[1].image_url.url), 'own key, picture: the picture goes along as a JPEG', parts[1] && parts[1].image_url.url.slice(0, 40));

// Private windows: the worker refuses, whatever the page asks.
sentBefore = posts().length;
const priv = await sw.evaluate(() => Promise.all([
  new Promise((res) => AnuvakAI.onMessage({ t: 'ai', op: 'status' }, { url: 'https://example.com/', tab: { id: 5, incognito: true } }, res)),
  new Promise((res) => AnuvakAI.onMessage({ t: 'ai', op: 'summary', text: 'x'.repeat(300), lang: 'en' }, { url: 'https://example.com/', tab: { id: 5, incognito: true } }, res))
]));
c.ok(priv[0].block === 'private' && priv[1].ok === false && priv[1].why === 'private' && posts().length === sentBefore, 'own key: in a private window nothing is sent', priv);

// A script of the page fakes the keys of the summary command and the Enter that answers the question: nothing is sent.
await page.bringToFront();
sentBefore = posts().length;
await page.evaluate(async () => {
  const fake = (key, code, mods) => { const o = Object.assign({ key, code, bubbles: true, cancelable: true }, mods || {}); document.body.dispatchEvent(new KeyboardEvent('keydown', o)); document.body.dispatchEvent(new KeyboardEvent('keyup', o)); };
  for (let i = 0; i < 4; i++) { fake('Y', 'KeyY', { ctrlKey: true, altKey: true, shiftKey: true }); await new Promise((res) => setTimeout(res, 300)); fake('Enter', 'Enter'); await new Promise((res) => setTimeout(res, 300)); }
});
await page.waitForTimeout(800);
c.eq(posts().length, sentBefore, 'own key: a page that fakes the command keys and the Enter cannot make Anuvak send anything');

// The key lives in memory only: no option to keep it on disk, nothing in the storage on disk, no database.
await opt.bringToFront();
const where = await sw.evaluate(async (k) => {
  const session = JSON.stringify(await chrome.storage.session.get(null)), local = JSON.stringify(await chrome.storage.local.get(null));
  return { dbs: (await indexedDB.databases()).map((d) => d.name), session: session.includes(k), local: local.includes(k) };
}, KEY);
c.ok(where.session && !where.local && where.dbs.indexOf('anuvak-ai') < 0, 'own key: the key is in the session memory of the browser and nowhere on disk', where);
c.eq(await opt.evaluate(() => !!document.getElementById('opt-aiKeep')), false, 'own key: the options page no longer offers to keep the key on this computer');
c.eq(await opt.evaluate(() => [document.getElementById('opt-aiLimitMinute'), document.getElementById('opt-aiLimitSession')].map((e) => (e ? e.type + ' ' + e.value : 'missing')).join(', ')), 'number 6, number 60', 'own key: the options page shows the two limits on requests, 6 a minute and 60 until the browser closes');
c.has(await opt.evaluate(() => (document.getElementById('ai-key-where') || {}).textContent || ''), 'never written to disk', 'own key: the options page says that the key is never written to disk');
// What versions 1.10.0 to 1.10.2 left on disk is removed.
const cleaned = await sw.evaluate(async () => {
  await new Promise((res, rej) => { const o = indexedDB.open('anuvak-ai', 1); o.onupgradeneeded = () => o.result.createObjectStore('kv'); o.onsuccess = () => { o.result.close(); res(); }; o.onerror = () => rej(o.error); });
  await chrome.storage.local.set({ aiKeep: 'device', 'report:1700000000000': { url: 'https://old.example/' }, history: [{ url: 'https://old.example/' }], reportKeys: ['report:1700000000000'] });
  const before = (await indexedDB.databases()).map((d) => d.name).includes('anuvak-ai');
  await AnuvakCloud.forgetOld();
  await AnuvakTools.cleanDisk();
  const local = await chrome.storage.local.get(null);
  return { before, dbs: (await indexedDB.databases()).map((d) => d.name), left: Object.keys(local).filter((k) => /^report:|^history$|^reportKeys$|^aiKeep$/.test(k)) };
});
c.ok(cleaned.before && cleaned.dbs.indexOf('anuvak-ai') < 0 && cleaned.left.length === 0, 'what earlier versions kept on disk (a key database, reports, checked addresses) is removed', cleaned);
// The spending guard: a limit per minute and a limit per session of the browser.
const guardBefore = posts().length;
const guard = await sw.evaluate(async () => {
  const send = () => new Promise((res) => AnuvakAI.onMessage({ t: 'ai', op: 'summary', text: 'Words of a page. '.repeat(30), lang: 'en' }, { id: chrome.runtime.id, url: 'https://example.com/', tab: { id: 5, incognito: false } }, res));
  await chrome.storage.session.remove('aiSpent');
  await chrome.storage.local.set({ aiLimitMinute: 2, aiLimitSession: 60 });
  const a = await send(), b = await send(), c3 = await send();
  await chrome.storage.session.remove('aiSpent');
  await chrome.storage.local.set({ aiLimitMinute: 0, aiLimitSession: 1 });
  const d = await send(), e = await send();
  await chrome.storage.session.remove('aiSpent');
  await chrome.storage.local.set({ aiLimitMinute: 6, aiLimitSession: 60 });
  return [a, b, c3, d, e].map((r) => (r && r.ok ? 'ok' : (r && r.why) || 'none'));
});
c.eq(guard.join(' '), 'ok ok limit ok limit', 'own key: the spending guard stops at the limit per minute and at the limit per session');
c.eq(posts().length - guardBefore, 3, 'own key: a request that the guard refuses never reaches the service');
c.ok((await opt.evaluate(async () => (await chrome.runtime.sendMessage({ t: 'ai', op: 'probe' })).hasKey)) === true, 'own key: the key is still there for the next request');

// ----- own key: the question in a window of the extension, enforced by the background -----
{
  await setLocal({ aiAskWhere: 'window', aiLimitMinute: 0 });
  await sw.evaluate(() => chrome.storage.session.remove('aiSpent'));
  await page.bringToFront();
  await page.reload();
  await page.waitForTimeout(1200);
  const askWindow = async (act) => {
    const opened = ctx.waitForEvent('page', { timeout: 15000 });
    await act();
    const w = await opened;
    await w.waitForFunction(() => /^Send to /.test(document.getElementById('title').textContent), null, { timeout: 10000 });
    return w;
  };
  sentBefore = posts().length;
  n = await mark();
  let w = await askWindow(() => page.keyboard.press(SUMMARY));
  const shown = await w.evaluate(() => ({ url: location.pathname, title: document.getElementById('title').textContent, lines: Array.from(document.querySelectorAll('#lines p')).map((p) => p.textContent), yes: document.getElementById('yes').textContent }));
  said = await waitFor(n, /A window of Anuvak asks/, 6000);
  c.ok(/A window of Anuvak asks whether to send the text of this page to the server at/.test(said) && !/Press Enter to send/.test(said), 'question window: the page does not ask itself and says that a window of Anuvak asks', said);
  c.ok(shown.url === '/ask/ask.html' && /^Send to the server at 127\.0\.0\.1:\d+\?$/.test(shown.title) && /Text of the page in this tab, \d+ characters/.test(shown.lines[0]) && /Not sent: the address of the page/.test(shown.lines.join(' ')) && shown.yes === 'Send', 'question window: it says what would be sent, to whom, and what is not sent', shown);
  await page.waitForTimeout(500);
  c.eq(posts().length, sentBefore, 'question window: nothing is sent while the question is open');
  // A made-up key press inside the window does not answer it.
  await w.evaluate(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); document.getElementById('yes').dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  await page.waitForTimeout(500);
  c.eq(posts().length, sentBefore, 'question window: a made-up key press or click inside it does not count');
  n = await mark();
  await w.bringToFront();
  await w.keyboard.down('Escape').catch(() => {});   // the window closes on the key press itself
  said = await waitFor(n, /Nothing was sent/, 8000);
  c.ok(/Nothing was sent/.test(said) && posts().length === sentBefore, 'question window: Escape sends nothing, and the page says so', said);
  await page.bringToFront();
  await page.waitForTimeout(400);
  n = await mark();
  w = await askWindow(() => page.keyboard.press(SUMMARY));
  await w.bringToFront();
  await w.keyboard.down('Enter').catch(() => {});
  await page.bringToFront();
  said = await waitFor(n, /from the stand-in service/, 12000);
  c.ok(/Answer from the stand-in service\./.test(said) && posts().length === sentBefore + 1, 'question window: Enter sends exactly one request, and the answer is spoken', said);
  // The background enforces it: a request that never went through the page still has to pass the window.
  sentBefore = posts().length;
  const forced = sw.evaluate(() => new Promise((res) => AnuvakAI.onMessage({ t: 'ai', op: 'summary', text: 'Words of a page. '.repeat(30), lang: 'en' }, { id: chrome.runtime.id, url: 'https://example.com/', tab: { id: 5, incognito: false } }, res)));
  w = await ctx.waitForEvent('page', { timeout: 15000 });
  await w.waitForFunction(() => /^Send to /.test(document.getElementById('title').textContent), null, { timeout: 10000 });
  // No other page of the extension can answer the question in its place.
  const qid = new URL(w.url()).searchParams.get('id');
  const cheat = await opt.evaluate((id) => chrome.runtime.sendMessage({ t: 'askAnswer', id, yes: true }).then((v) => String(v), () => 'refused'), qid);
  await page.waitForTimeout(400);
  c.ok(cheat !== 'true' && posts().length === sentBefore, 'question window: no other page can answer the question for the person', cheat);
  await w.close();
  const result = await forced;
  c.ok(result && result.ok === false && result.why === 'declined' && posts().length === sentBefore, 'question window: a request that did not come through the page still needs the yes, and closing the window means no', result);
  await setLocal({ aiAskWhere: 'page', aiLimitMinute: 6 });
  await sw.evaluate(() => chrome.storage.session.remove('aiSpent'));
}

// This computer again, with a key saved: still nothing goes to the service.
await setLocal({ ai: 'device' });
await standIn();
await page.bringToFront();
sentBefore = seen.length;
n = await mark();
await page.keyboard.press(DESCRIBE);
await waitFor(n, /Stand-in saw/, 12000);
await standIn();
n = await mark();
await page.keyboard.press(SUMMARY);
said = await waitFor(n, /Stand-in summary/, 12000);
c.ok(/Stand-in summary/.test(said) && seen.length === sentBefore, 'this computer, with a key saved: the service gets no request at all', [said.slice(0, 80), seen.length - sentBefore]);

// ----- what to fix: the page report and the PDF reader ask the AI -----
{
  await setLocal({ ai: 'key', aiAsk: true, aiAskWhere: 'page', aiFixCode: true, aiRedact: true, aiLimitMinute: 0, aiLimitSession: 0 });
  await sw.evaluate(() => chrome.storage.session.remove('aiSpent'));
  const fixPage = await ctx.newPage();
  await fixPage.goto(base + '/fix.html');
  await fixPage.waitForTimeout(900);
  const opened = ctx.waitForEvent('page', { timeout: 20000 });
  await sw.evaluate(async (prefix) => { const tabs = await chrome.tabs.query({ url: prefix + '/fix.html' }); await chrome.tabs.sendMessage(tabs[0].id, { t: 'cmd', name: 'pageCheck', via: 'bg' }, { frameId: 0 }); }, base);
  const report = await opened;
  report.on('pageerror', (e) => errors.push('report: ' + String(e)));
  await report.waitForSelector('#fix-first', { timeout: 15000 });
  await report.waitForFunction(() => Array.from(document.querySelectorAll('.ai-only')).some((e) => !e.hidden), null, { timeout: 8000 }).catch(() => {});
  c.ok(await report.evaluate(() => document.querySelectorAll('.ai-only').length > 1 && Array.from(document.querySelectorAll('.ai-only')).every((e) => !e.hidden) && !document.getElementById('fix-plan').closest('[hidden]')),
    'what to fix: with AI help on, the report shows the buttons that ask the AI');
  const status = () => report.evaluate(() => document.querySelector('[role=status]').textContent);
  const clickFix = (re) => report.evaluate((src) => { const d = Array.from(document.querySelectorAll('details')).find((x) => new RegExp(src).test(x.textContent) && x.querySelector('.ai-fix')); d.open = true; d.querySelector('.ai-fix').click(); return d.querySelector('summary').textContent; }, re);
  await report.bringToFront();
  sentBefore = posts().length;
  n = await mark();
  const which = await clickFix('name="fullname"');
  said = await waitFor(n, /Press Enter to send/);
  c.ok(/Send the rule and \d pieces? of code from the page to the server at 127\.0\.0\.1:\d+\?/.test(said), 'what to fix: the report asks before sending and says that code of the page goes along', [which, said]);
  await report.waitForTimeout(400);
  c.eq(posts().length, sentBefore, 'what to fix: nothing is sent while the question is open');
  await report.keyboard.press('Escape');
  await report.waitForFunction(() => /Nothing was sent/.test(document.querySelector('[role=status]').textContent), null, { timeout: 5000 }).catch(() => {});
  c.ok(/Nothing was sent/.test(await status()) && posts().length === sentBefore, 'what to fix: Escape sends nothing', await status());
  n = await mark();
  await clickFix('name="fullname"');
  await waitFor(n, /Press Enter to send/);
  n = await mark();
  await report.keyboard.press('Enter');
  await report.waitForSelector('pre.advice', { timeout: 15000 }).catch(() => {});
  said = await waitFor(n, /AI advice\./, 8000);
  req = posts().pop(); body = {};
  try { body = JSON.parse(req.body); } catch (e) { body = {}; }
  const asked = (body.messages && body.messages[1] && body.messages[1].content) || '';
  c.ok(posts().length === sentBefore + 1 && /^BEGIN FINDING\nRule: /.test(asked) && /Example 1: <input /.test(asked) && /value="\[removed\]"/.test(asked) && /END FINDING\nThe finding has ended/.test(asked),
    'what to fix: after the yes, one request goes with the rule and the code of the place', asked.slice(0, 400));
  c.ok(!/Jane Private|hidden-ticket-777|tok123456|sales\.desk@example\.com|cookie-of-the-page/.test(req.body) && !req.body.includes(base) && !req.body.includes('fix.html') && !req.headers.cookie && !req.headers.referer,
    'what to fix: no preset value of a field, no hidden field, no address of the page, no cookie in what was sent');
  const shown = await report.evaluate(() => { const d = Array.from(document.querySelectorAll('details')).find((x) => x.querySelector('pre.advice')); return { text: d.querySelector('pre.advice').textContent, label: d.querySelector('.advice-box p').textContent,
    inner: d.querySelectorAll('pre.advice *').length, pwned: window.pwned === undefined ? 'no' : String(window.pwned) }; });
  await report.waitForTimeout(400);
  c.ok(/aria-label="Full name">\nThen test it\. <script>window\.pwned = 1<\/script><img src="x" onerror=/.test(shown.text) && !/```|\*\*/.test(shown.text) && shown.inner === 0 && shown.pwned === 'no' && (await report.evaluate(() => window.pwned)) === undefined,
    'what to fix: the answer is shown as plain text with its code, and a script or picture in it stays text and is never run', shown);
  c.ok(/^AI advice from the server at 127\.0\.0\.1:\d+\. It can be wrong: check it before you use it\.$/.test(shown.label) && /AI advice\./.test(said) && /It matters for people who cannot see the field/.test(said), 'what to fix: the advice names where it came from, warns that it can be wrong, and is spoken', [shown.label, said.slice(0, 160)]);

  // The setting off: only the rule goes.
  await setLocal({ aiFixCode: false });
  await report.waitForFunction(() => globalThis.__anuvak.settings.aiFixCode === false, null, { timeout: 5000 }).catch(() => {});
  sentBefore = posts().length;
  n = await mark();
  await clickFix('logo\\.png');
  said = await waitFor(n, /Press Enter to send/);
  n = await mark();
  await report.keyboard.press('Enter');
  await waitFor(n, /AI advice\./, 10000);
  req = posts().pop(); body = {};
  try { body = JSON.parse(req.body); } catch (e) { body = {}; }
  c.ok(/Send the rule, without code or text of the page to the server at/.test(said) && posts().length === sentBefore + 1 && /Rule: /.test(body.messages[1].content) && !/Example \d|<img|logo\.png/.test(body.messages[1].content),
    'what to fix: with the setting off, the question says so and no code of the page is sent', [said.slice(0, 120), body.messages[1].content.slice(0, 200)]);

  // The fix plan: titles and counts only. Asking is switched off here, so Anuvak still says where it goes.
  await setLocal({ aiFixCode: true, aiAsk: false });
  await report.waitForTimeout(600);
  sentBefore = posts().length;
  await report.evaluate(() => document.getElementById('fix-plan').click());
  await report.waitForFunction(() => !!document.querySelector('#fix-first pre.advice'), null, { timeout: 15000 }).catch(() => {});
  req = posts().pop(); body = {};
  try { body = JSON.parse(req.body); } catch (e) { body = {}; }
  const plan = (body.messages && body.messages[1] && body.messages[1].content) || '';
  c.ok(posts().length === sentBefore + 1 && /^BEGIN FINDING\n- (error|warning|notice): .+, \d+ places?\n/.test(plan) && !/</.test(plan.split('END FINDING')[0]) && /The list has ended/.test(plan) && /fix first/.test(body.messages[0].content),
    'what to fix: the fix plan sends the titles of the findings and how often, and no code of the page', plan.slice(0, 300));
  await report.close();
  await fixPage.close();

  // The PDF reader: the model on this computer gets facts about the document and never its text.
  { const b = await fixtureChromium.launch(), p = await b.newPage(); await p.goto(pathToFileURL(join(here, 'fixtures', 'page.html')).href); pdfBytes = await p.pdf({ tagged: false, format: 'Letter' }); await b.close(); }
  await setLocal({ ai: 'device', aiAsk: true });
  await standIn();
  before = (await aiSeen()).length;
  sentBefore = seen.length;
  const pdfPage = await ctx.newPage();
  await pdfPage.goto(base + '/doc.pdf').catch(() => {});
  await pdfPage.waitForFunction(() => location.pathname === '/pdf/viewer.html' && !document.getElementById('fixes').hidden && !document.getElementById('fixes-ai').hidden, null, { timeout: 30000 }).catch(() => {});
  await standIn();
  const hadText = await pdfPage.evaluate(() => document.getElementById('doc').textContent.length);
  await pdfPage.evaluate(() => { document.getElementById('fixes').open = true; document.getElementById('fixes-ai').click(); });
  await pdfPage.waitForSelector('#fixes-out pre.advice', { timeout: 15000 }).catch(() => {});
  got = (await aiSeen()).pop() || {};
  const pdfShown = await pdfPage.evaluate(() => ({ status: document.getElementById('fixes-status').textContent, text: (document.querySelector('#fixes-out pre.advice') || {}).textContent || '', label: (document.querySelector('#fixes-out p') || {}).textContent || '' }));
  c.ok((await aiSeen()).length === before + 1 && /^BEGIN FINDING\nPages: \d+\nAccessibility tags: none\n/.test(got.text || '') && /The facts have ended/.test(got.text || '') && /author of a PDF document/.test(got.sys || ''),
    'what to fix in a PDF: the model on this computer gets facts about the document', (got.text || '').slice(0, 300));
  c.ok(hadText > 200 && (got.text || '').length < 700 && !/Welcome to the test page/.test(got.text || '') && seen.length === sentBefore, 'what to fix in a PDF: no text of the document is in the question, and no service is asked', [hadText, (got.text || '').length, seen.length - sentBefore]);
  c.ok(/Stand-in summary of \d+ characters\./.test(pdfShown.text) && /^AI advice from the model on this computer\./.test(pdfShown.label) && /AI advice added/.test(pdfShown.status), 'what to fix in a PDF: the advice is shown and marked as coming from this computer', pdfShown);
  await pdfPage.close();
  await setLocal({ aiAskWhere: 'window', aiLimitMinute: 0 });
}

// Forgetting the key.
await opt.bringToFront();
await opt.selectOption('#opt-ai', 'key');
await opt.click('#ai-forget');
await opt.waitForFunction(() => /No key is saved/.test(document.getElementById('ai-key-status').textContent), null, { timeout: 8000 }).catch(() => {});
c.ok((await opt.evaluate(async () => (await chrome.runtime.sendMessage({ t: 'ai', op: 'probe' })).hasKey)) === false, 'own key: Forget the key removes it');

// ----- self-test and toolbar window -----
const st = await ctx.newPage();
st.on('pageerror', (e) => errors.push('self-test: ' + e));
await st.goto('chrome-extension://' + id + '/selftest/selftest.html');
await st.waitForFunction(() => /Self-test finished/.test(document.getElementById('summary').textContent), null, { timeout: 90000 }).catch(() => {});
const line = ((await st.evaluate(() => document.getElementById('plain').value)).split('\n').find((l) => /AI help/.test(l)) || '');
c.ok(/^(PASS|NOTE) {2}AI help: AI help is set to your own key\. .*Picture of the tab yes, cropping yes\./.test(line), 'self-test: the AI help line reports the setting and the tools', line);
c.ok(!line.includes(KEY), 'self-test: the line never contains a key');
await st.close();
const pop = await ctx.newPage();
await pop.goto('chrome-extension://' + id + '/popup/popup.html');
await pop.waitForTimeout(600);
c.eq(await pop.evaluate(() => document.getElementById('aiBox').hidden), false, 'toolbar window: the AI buttons show while AI help is on');
await setLocal({ ai: 'off' });
await pop.reload();
await pop.waitForTimeout(600);
c.eq(await pop.evaluate(() => document.getElementById('aiBox').hidden), true, 'toolbar window: and are hidden while it is off');
await pop.close();

c.ok(errors.length === 0, 'no script errors', errors);
await ctx.close();
pages.close(); service.close();
console.log('Browser: Chromium ' + version + ', built-in model interface in the worker: ' + (hasModel ? 'yes' : 'no'));
process.exit(c.done('ai, real extension') ? 1 : 0);
