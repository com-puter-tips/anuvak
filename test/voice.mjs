// The built-in voice (SVOX Pico) in the real Chromium package. The background worker opens an
// offscreen document, the voice is made and played there, and the end of each phrase comes back
// to the page that asked. The test machine has no sound device and no voice of its own, so the
// checks read what the player reports: how much sound it made, whether the audio clock runs,
// and when phrases end.
import { realChromium as chromium, makeChecker, here, root } from './harness.mjs';
import { createServer } from 'node:http';
import { readFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const c = makeChecker();
const server = createServer((req, res) => {
  let body = null;
  const name = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'page.html';
  try { body = readFileSync(join(here, 'fixtures', name)); } catch (e) { body = null; }
  if (!body) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(body);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;
const PACKAGE = /^(chrome|edge|opera)$/.test(process.env.ANUVAK_PACKAGE || '') ? process.env.ANUVAK_PACKAGE : 'chrome';
const ext = join(root, 'dist', PACKAGE);
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'anuvak-')), {
  channel: 'chromium', headless: true, args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext]
});
const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 15000 });
const id = new URL(sw.url()).host;
const version = (await sw.evaluate(() => navigator.userAgent)).replace(/^.*Chrome\/([\d.]+).*$/, '$1');
await sw.evaluate(() => chrome.storage.local.set({ autoSayAll: false, earcons: false }));
const errors = [];
const state = () => sw.evaluate(async () => {
  const host = await hasVoiceHost();
  return { engine: await engineFor(), host, broken: voiceBroken, waiting: outbox.length, totals: Object.assign({}, voiceTotals), stats: host ? await voiceCall({ op: 'stats' }) : null };
});
const totals = async () => (await state()).totals;
// A browser with no sound device closes the offscreen document 30 seconds after it opened, even while it
// plays. Closing it by hand before a timed step gives that step a full 30 seconds.
const fresh = async () => { await sw.evaluate(async () => { if (await chrome.offscreen.hasDocument()) await chrome.offscreen.closeDocument(); }); await new Promise((r) => setTimeout(r, 200)); };
const stats = async () => (await state()).stats || {};
const log = () => sw.evaluate(() => log.slice());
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
// the welcome page that opens on install would talk over the test
for (const p of ctx.pages()) if (/options\.html/.test(p.url())) await p.close();
await new Promise((r) => setTimeout(r, 500));
for (const p of ctx.pages()) if (/options\.html/.test(p.url())) await p.close();

const voiceCount = await sw.evaluate(() => new Promise((res) => chrome.tts.getVoices((v) => res(v.length))));
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(base + '/page.html');
await page.waitForTimeout(2500);

// ---- 1. who speaks ----
let st = await state();
if (!voiceCount) c.eq(st.engine, 'pico', 'a browser without a voice gets the built-in voice by itself');
else console.log('note: this browser has ' + voiceCount + ' voices of its own, so the built-in voice is switched on by hand');
if (voiceCount) { await sw.evaluate(() => chrome.storage.local.set({ voice: 'anuvak:pico-en-US' })); await page.reload(); await page.waitForTimeout(2500); st = await state(); }
c.eq(st.engine, 'pico', 'the built-in voice is the engine in use');
c.eq(st.host, true, 'the offscreen document for the voice is open');
c.eq(st.broken, false, 'the voice started without an error');
c.ok(st.stats && st.stats.state === 'running', 'the audio output of the offscreen document is running', st.stats);
c.ok(st.stats && st.stats.readyMs < 3000, 'the voice is ready quickly after its first use', st.stats && st.stats.readyMs);
c.ok(st.stats && st.stats.phrases >= 1 && st.stats.seconds > 0.5 && st.stats.peak > 0.1, 'the page title was turned into sound', st.stats);
c.ok(!(await viewerText(page)).includes('No voice is installed'), 'no notice about a missing voice is shown');
c.has((await log()).join(' | '), 'Anuvak test page', 'the title is in the speech history');

// ---- 2. a phrase plays in real time and reports its end ----
let before = await stats();
await page.keyboard.press('h');
await page.waitForTimeout(400);
let during = await stats();
c.eq(during.speaking, true, 'a heading is being spoken shortly after the key press');
c.has(during.lastText, 'heading level 1 Welcome to the test page', 'the built-in voice got the text of the heading');
const lineSeconds = during.seconds - before.seconds;
c.ok(lineSeconds > 1.5 && lineSeconds < 8, 'the heading takes a plausible time to say', lineSeconds);
c.ok(during.synthMs - before.synthMs < 1500, 'making the sound takes a fraction of its length', during.synthMs - before.synthMs);
await page.waitForTimeout(Math.round(lineSeconds * 1000) + 700);
let after = await stats();
c.eq(after.speaking, false, 'the phrase is over after its own length');
c.ok(after.clock - during.clock > lineSeconds * 0.8, 'the audio clock moved on while it played', [during.clock, after.clock]);

// ---- 3. a new key press interrupts ----
await page.keyboard.press('h');
await page.waitForTimeout(250);
let tBefore = await totals();
await page.keyboard.press('h');
await page.waitForTimeout(300);
let tAfter = await totals();
after = await stats();
c.ok(tAfter.interrupted > tBefore.interrupted, 'a new phrase cuts off the one being spoken', [tBefore.interrupted, tAfter.interrupted]);
c.has(after.lastText, 'Data table', 'and the new phrase is the one playing');
await page.keyboard.press('Control');
await page.waitForTimeout(300);
c.eq((await stats()).speaking, false, 'a tap on Control stops the voice');

// ---- 4. say all moves at the pace of the voice, and survives the browser closing the voice document ----
await sw.evaluate(() => chrome.storage.local.set({ autoSayAll: true }));
const mark = (await log()).length;
tBefore = await totals();
const t0 = Date.now();
await page.reload();
let heard = '';
for (let waited = 0; waited < 90000 && !heard.includes('heading level 2 Lists'); waited += 500) { await page.waitForTimeout(500); heard = (await log()).slice(mark).join(' | '); }
const took = (Date.now() - t0) / 1000;
tAfter = await totals();
c.has(heard, 'heading level 2 Lists', 'say all reads down the page with the built-in voice');
c.ok(tAfter.ended - tBefore.ended >= 6, 'each phrase reported its end, which is what moves say all on', tAfter.ended - tBefore.ended);
c.ok(took > lineSeconds * 3, 'say all takes the time of the sound, it does not race ahead', { took, lineSeconds });
c.ok(tAfter.words - tBefore.words > 20, 'word timing reaches the page, so the cursor can follow the line being read', tAfter.words - tBefore.words);
console.log('note: say all took ' + took.toFixed(1) + ' s for ' + (tAfter.ended - tBefore.ended) + ' phrases; the voice document was reopened ' + (tAfter.reopened - tBefore.reopened) + ' time(s) on the way');
await page.keyboard.press('Control');
await sw.evaluate(() => chrome.storage.local.set({ autoSayAll: false }));
await page.waitForTimeout(400);

// ---- 5. rate, pause and resume ----
await fresh();
await page.keyboard.press('Control+Home');
await page.keyboard.press('h');
await page.waitForTimeout(500);
const slow = (await stats()).lastSeconds;
await page.keyboard.press('Control');
await sw.evaluate(() => chrome.storage.local.set({ rate: 2 }));
await page.waitForTimeout(300);
await page.keyboard.press('Control+Home');
await page.keyboard.press('h');
await page.waitForTimeout(500);
const fast = (await stats()).lastSeconds;
c.ok(fast > 0.5 && fast < slow * 0.75, 'at twice the rate the same heading is much shorter', { slow, fast });
await page.keyboard.press('Shift');
await page.waitForTimeout(400);
c.eq((await stats()).state, 'suspended', 'a tap on Shift pauses the voice');
await page.keyboard.press('Shift');
await page.waitForTimeout(400);
c.eq((await stats()).state, 'running', 'another tap resumes it');
await page.keyboard.press('Control');
await sw.evaluate(() => chrome.storage.local.set({ rate: 1 }));

// ---- 6. the offscreen document comes back after the browser closes it, and how long speech takes to start ----
// Time from the key press until sound for the phrase is scheduled, seen from outside (polled every 25 ms).
const untilSound = async (key, want) => {
  const t = Date.now();
  await page.keyboard.press(key);
  for (;;) {
    const s = await sw.evaluate(async (w) => { if (!(await hasVoiceHost())) return null; const x = await voiceCall({ op: 'stats' }); return x.lastSeconds > 0 && x.lastText.includes(w); }, want);
    if (s) return Date.now() - t;
    if (Date.now() - t > 8000) return -1;
    await new Promise((r) => setTimeout(r, 25));
  }
};
await page.keyboard.press('Control+Home');
await page.waitForTimeout(300);
await fresh();
c.eq((await state()).host, false, 'the offscreen document can go away, as the browser does after half a minute of silence');
const cold = await untilSound('h', 'Welcome to the test page');
st = await state();
c.ok(st.host && st.stats.phrases >= 1 && st.stats.speaking, 'the next key press opens it again and speaks', st.stats);
c.ok(cold >= 0 && cold < 3000, 'speech starts within three seconds when the voice document has to be opened first', cold);
const warm = await untilSound('h', 'Lists');
c.ok(warm >= 0 && warm < 700, 'speech starts within a fraction of a second when the voice is already open', warm);
console.log('note: from key press to sound: ' + cold + ' ms with the voice document closed, ' + warm + ' ms with it open (both include up to 25 ms of polling)');
await page.keyboard.press('Control');

// ---- 7. options page and self-test ----
const opt = await ctx.newPage();
opt.on('pageerror', (e) => errors.push('options: ' + String(e)));
await opt.goto('chrome-extension://' + id + '/options/options.html');
await opt.waitForFunction(() => document.getElementById('opt-voice') && document.getElementById('opt-voice').options.length >= 2, null, { timeout: 8000 }).catch(() => {});
const options = await opt.evaluate(() => Array.from(document.getElementById('opt-voice').options, (o) => o.value + ' = ' + o.textContent));
c.ok(options.some((o) => o === 'anuvak:pico-en-US = Anuvak built-in voice (en-US)'), 'the options page offers the built-in voice', options.slice(0, 4));
await opt.selectOption('#opt-voice', 'anuvak:pico-en-US');
await opt.waitForTimeout(400);
c.eq(await sw.evaluate(() => chrome.storage.local.get({ voice: '' }).then((r) => r.voice)), 'anuvak:pico-en-US', 'choosing it is stored');
c.eq((await state()).engine, 'pico', 'and it is the engine in use');
await opt.close();
const self = await ctx.newPage();
self.on('pageerror', (e) => errors.push('selftest: ' + String(e)));
await self.goto('chrome-extension://' + id + '/selftest/selftest.html');
await self.waitForFunction(() => /Self-test finished/.test(document.getElementById('summary').textContent), null, { timeout: 60000 }).catch(() => {});
const result = await self.evaluate(() => document.getElementById('plain').value);
c.ok(/ 0 failed/.test(result.split('\n')[0]), 'the self-test reports no failures', result.split('\n').filter((l) => !/^PASS/.test(l)).join('\n'));
c.ok(/^PASS {2}Speech engine: Anuvak built-in voice/m.test(result), 'the self-test names the built-in voice as the speech engine', result.split('\n').filter((l) => /Speech engine/.test(l)));
await self.close();

c.ok(errors.length === 0, 'no script errors', errors);
const total = await stats();
console.log('Voice: ' + total.phrases + ' phrases, ' + total.seconds.toFixed(1) + ' s of sound made in ' + Math.round(total.synthMs) + ' ms since the last start, ready in ' + total.readyMs + ' ms, output at ' + total.outputRate + ' Hz');
console.log('Browser: Chromium ' + version + ', ' + PACKAGE + ' package, voices of its own: ' + voiceCount);
await ctx.close();
server.close();
process.exit(c.done('built-in voice in chromium') ? 1 : 0);
