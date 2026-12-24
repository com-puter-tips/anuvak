// Dictation and spoken commands in the real extension: speech recognition on this device only.
// The test machine has no microphone and no speech model, so the recognizer of the browser is replaced by a
// stand-in inside the pages of the extension. The stand-in writes down what Anuvak asks of it. One part of the
// test leaves the real interface of the browser in place and checks that Anuvak offers the download and starts
// nothing by itself. On a browser without recognition on the device (Chromium before 139) the page part refuses,
// and the window is opened through the background to test the rest.
import { realChromium as chromium, makeChecker, here, root } from './harness.mjs';
import { createServer } from 'node:http';
import { readFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const c = makeChecker();
const pages = createServer((req, res) => {
  let body = null;
  const name = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '');
  try { body = readFileSync(join(here, 'fixtures', name)); } catch (e) { body = null; }
  if (!body) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(body);
});
await new Promise((r) => pages.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + pages.address().port;
const ext = join(root, 'dist', 'chrome');
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'anuvak-listen-')), { channel: 'chromium', headless: true, args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext] });
const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 15000 });
const id = new URL(sw.url()).host;
const version = (await sw.evaluate(() => navigator.userAgent)).replace(/^.*Chrome\/([\d.]+).*$/, '$1');
console.log('Browser: Chromium ' + version);

// The stand-in for the recognizer of the browser, in pages of the extension only. What it is asked goes into a list.
await ctx.addInitScript(() => {
  if (location.protocol !== 'chrome-extension:') return;
  let cfg = {};
  try { cfg = JSON.parse(localStorage.getItem('__sr') || '{}'); } catch (e) { cfg = {}; }
  const log = (x) => { try { const a = JSON.parse(localStorage.getItem('__srLog') || '[]'); a.push(x); localStorage.setItem('__srLog', JSON.stringify(a)); } catch (e) { /* ignore */ } };
  const put = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  if (cfg.mode === 'real') {
    // The real interface stays. Only a download and a start are written down, and the download is not passed on.
    const C = globalThis.SpeechRecognition;
    if (C && C.install) C.install = (o) => { log({ t: 'install', langs: o && o.langs }); return Promise.resolve(false); };
    if (C) { const st = C.prototype.start; C.prototype.start = function () { log({ t: 'start', local: this.processLocally, lang: this.lang }); return st.apply(this, arguments); }; }
    return;
  }
  put('webkitSpeechRecognition', class { constructor() { log({ t: 'webkit' }); } start() { log({ t: 'webkit start' }); } });
  if (cfg.mode === 'old') { put('SpeechRecognition', undefined); return; }   // a browser that only has the kind that uses a server
  class SR {
    constructor() { this.lang = ''; this.continuous = false; this.interimResults = false; this._local = false; SR.last = this; log({ t: 'new' }); }
    get processLocally() { return cfg.mode === 'deaf' ? false : this._local; }
    set processLocally(v) { this._local = !!v; }
    start() { log({ t: 'start', local: this.processLocally, lang: this.lang, continuous: this.continuous }); this._on = true; if (cfg.fail) setTimeout(() => { if (this.onerror) this.onerror({ error: cfg.fail }); if (this.onend) this.onend({}); }, 30); }
    stop() { log({ t: 'stop' }); if (!this._on) return; this._on = false; setTimeout(() => { if (this.onend) this.onend({}); }, 20); }
    abort() { if (this._on) log({ t: 'abort' }); this._on = false; }
    static available(o) { log({ t: 'available', langs: o.langs, local: o.processLocally }); return Promise.resolve(o.processLocally ? (SR.states[o.langs[0]] || 'unavailable') : 'available'); }
    static install(o) { log({ t: 'install', langs: o.langs }); SR.states[o.langs[0]] = 'available'; return Promise.resolve(true); }
  }
  SR.states = Object.assign({}, cfg.states);
  put('SpeechRecognition', SR);
  globalThis.__srEmit = (fin, inter) => {
    const r = SR.last;
    if (!r || !r.onresult) return false;
    const results = [];
    if (fin) results.push(Object.assign([{ transcript: fin }], { isFinal: true }));
    if (inter) results.push(Object.assign([{ transcript: inter }], { isFinal: false }));
    r.onresult({ resultIndex: 0, results });
    return true;
  };
  globalThis.__srEnd = () => { const r = SR.last; if (r && r.onend) r.onend({}); };
});

const setLocal = (o) => sw.evaluate((v) => chrome.storage.local.set(v), o);
const session = () => sw.evaluate(async () => JSON.stringify(await chrome.storage.session.get(null)));
const disk = () => sw.evaluate(async () => JSON.stringify(await chrome.storage.local.get(null)));
const spoken = async () => (await sw.evaluate(() => log.slice())).join(' | ');
const errors = [], outside = [];
ctx.on('request', (req) => { try { const from = req.frame().url(); if (/^chrome-extension:\/\/[a-p]+\/(dictate|read)\//.test(from) && !/^(chrome-extension|data|blob):/.test(req.url())) outside.push(req.url()); } catch (e) { /* a request without a frame */ } });
const cfgPage = await ctx.newPage();
await cfgPage.goto(`chrome-extension://${id}/options/options.html`);
const setSr = (cfg) => cfgPage.evaluate((v) => { localStorage.setItem('__sr', JSON.stringify(v)); localStorage.setItem('__srLog', '[]'); }, cfg);
const srLog = () => cfgPage.evaluate(() => JSON.parse(localStorage.getItem('__srLog') || '[]'));
const kinds = async () => (await srLog()).map((x) => x.t).join(' ');
const ALL = { 'en-US': 'available', 'hi-IN': 'available', 'es-ES': 'available' };

const url = base + '/dictate.html';
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push('page: ' + String(e)));
await page.goto(url);
await page.waitForTimeout(900);
const modern = await page.evaluate(() => typeof globalThis.SpeechRecognition === 'function' && typeof globalThis.SpeechRecognition.available === 'function');
console.log(modern ? 'This browser has speech recognition with the check for the device.' : 'This browser has no speech recognition on the device: the page part has to refuse.');
const ask = () => sw.evaluate(async (u) => { const tabs = await chrome.tabs.query({ url: u }); try { return await chrome.tabs.sendMessage(tabs[0].id, { t: 'dictateStart', via: 'bg' }, { frameId: 0 }); } catch (e) { return { ok: false, text: 'error ' + e.message }; } }, url);
let serial = 0;
const direct = () => sw.evaluate(async ([u, did]) => { const tabs = await chrome.tabs.query({ url: u }); return new Promise((res) => { if (AnuvakTools.onMessage({ t: 'dictateOpen', id: did, label: 'Message' }, { tab: tabs[0], frameId: 0, url: tabs[0].url }, res) !== true) res('not handled'); }); }, [url, ('0000000000000000000000000000000' + (++serial).toString(16)).slice(-32)]);
const ready = async (win) => { win.on('pageerror', (e) => errors.push('window: ' + String(e))); await win.waitForFunction(() => globalThis.__anuvak && globalThis.__anuvak.dictateView, null, { timeout: 12000 }).catch(() => {}); return win; };
// Opens the dictation window for the field: the way a person does where the browser allows it, else through the background.
const openFor = async (sel, prep) => {
  if (sel) { await page.focus(sel); if (prep) await page.evaluate(prep); }
  const [win] = await Promise.all([ctx.waitForEvent('page', { timeout: 12000 }), modern ? ask() : direct()]);
  return ready(win);
};
const dv = (win) => win.evaluate(() => globalThis.__anuvak.dictateView.state());
const until = (win, fn, ms) => win.waitForFunction(fn, null, { timeout: ms || 10000 }).then(() => true, () => false);
const listening = (win, ms) => until(win, () => globalThis.__anuvak.dictateView.state().listening, ms);
const emit = (win, fin, inter) => win.evaluate(([f, i]) => globalThis.__srEmit(f, i), [fin || '', inter || '']);
const closes = async (win, act) => { const gone = win.waitForEvent('close', { timeout: 8000 }).then(() => true, () => false); await act(); return gone; };
const count = () => ctx.pages().length;

// ----- 1. off until switched on -----
await setLocal({ enabled: false });
await setSr({ states: ALL });
await page.focus('#msg');
let n = count();
let r = await ask();
c.ok(r && r.ok === false && /Dictation is off/.test(r.text) && count() === n, 'dictation is off until it is switched on: the page part says so and no window opens', r);
c.eq(await direct(), false, 'the background opens no dictation window while the setting is off');
await setLocal({ dictate: true, dictateLang: 'en-US' });
await page.waitForTimeout(300);
if (!modern) {
  r = await ask();
  c.ok(r && r.ok === false && /needs speech recognition that runs on this device/.test(r.text) && count() === n, 'on a browser without recognition on the device the page part refuses, and no window opens', r);
}

// ----- 2. the whole way: speak, see the text, Enter, the text is in the field -----
let win = await openFor('#msg', () => document.getElementById('msg').setSelectionRange(5, 5));
c.eq(await win.evaluate(() => typeof globalThis.__srEmit), 'function', 'the stand-in for the recognizer is in the dictation window');
c.ok(await listening(win), 'the window listens when the browser has recognition for the language on this device', await dv(win));
let log = await srLog();
c.ok(log.some((x) => x.t === 'available' && x.local === true && x.langs[0] === 'en-US') && log.every((x) => x.t !== 'available' || x.local === true), 'the browser is asked only whether recognition on this device is there', log);
const st = log.find((x) => x.t === 'start');
c.ok(st && st.local === true && st.lang === 'en-US' && st.continuous === true, 'the recognizer is started with the switch for this device on', st);
c.ok(!log.some((x) => /webkit/.test(x.t)), 'the older interface, which uses a server, is never touched', log.map((x) => x.t));
c.has(await win.evaluate(() => document.getElementById('into').textContent), 'Message', 'the window names the field it is for');
c.has(await win.evaluate(() => document.getElementById('note').textContent), 'Anuvak sends nothing and keeps neither the sound nor the text', 'the window says what happens with the voice');
await emit(win, '', 'how are');
c.eq(await win.evaluate(() => document.getElementById('interim').textContent), 'how are', 'words that are still being heard are shown below the text');
await emit(win, 'how are you');
await emit(win, ' today ');
c.eq((await dv(win)).text, 'how are you today', 'what was heard is put together in the text box');
if (modern) {
  c.ok(await closes(win, () => win.keyboard.press('Enter')), 'Enter closes the window');
  await page.waitForTimeout(300);
  const got = await page.evaluate(() => ({ value: document.getElementById('msg').value, events: window.events.slice(), active: document.activeElement.id }));
  c.eq(got.value, 'Hello how are you today world', 'the text is put where the cursor was, with a space in front');
  c.ok(got.events.some((e) => /^msg:insertText/.test(e)) && got.active === 'msg', 'the page is told like after typing, and the field has the focus again', got);
  c.ok(!/how are you/.test(await session()) && !/how are you/.test(await disk()) && !/"dictation"/.test(await session()), 'the dictated text is kept nowhere, and the note of who asked is gone');
  c.ok(!/how are you/.test(await spoken()), 'with the screen reader off nothing of the text is spoken');
} else {
  await win.keyboard.press('Enter');
  c.ok(await until(win, () => /no longer there/.test(document.getElementById('status').textContent)), 'when the field is gone the window keeps the text and says so', (await dv(win)).status);
  c.eq((await dv(win)).text, 'how are you today', 'the text stays in the window so that it can be copied');
  c.ok(await closes(win, () => win.keyboard.press('Escape')), 'Escape closes the window');
}

// ----- 3. other kinds of fields, and fields Anuvak stays out of -----
if (modern) {
  win = await openFor('#note'); await listening(win); await emit(win, 'first note');
  await closes(win, () => win.click('#insert'));
  await page.waitForTimeout(250);
  c.eq(await page.evaluate(() => document.getElementById('note').value), 'first note', 'the Insert button puts the text into a larger text field');
  win = await openFor('#rich', () => { const el = document.getElementById('rich'), rg = document.createRange(); rg.selectNodeContents(el); rg.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(rg); });
  await listening(win); await emit(win, 'please read this');
  await closes(win, () => win.keyboard.press('Enter'));
  await page.waitForTimeout(250);
  c.eq(await page.evaluate(() => document.getElementById('rich').textContent), 'Dear team please read this', 'text goes into an editable part of a page at the cursor');
  win = await openFor('#mail'); await listening(win); await emit(win, 'someone');
  await closes(win, () => win.keyboard.press('Enter'));
  await page.waitForTimeout(250);
  c.eq(await page.evaluate(() => document.getElementById('mail').value), 'someone', 'a field for an email address takes the text too');
  n = count();
  const refuse = async (sel) => { await page.focus(sel); const a = await ask(); return (a && a.ok === false ? a.text : 'opened') + (count() === n ? '' : ' AND A WINDOW'); };
  c.eq(await refuse('#pw'), 'Anuvak does not dictate into fields for passwords, card numbers or codes.', 'no dictation into a password field');
  c.eq(await refuse('#card'), 'Anuvak does not dictate into fields for passwords, card numbers or codes.', 'no dictation into a field for a card number');
  c.eq(await refuse('#ro'), 'This field cannot be changed.', 'no dictation into a field that cannot be changed');
  c.eq(await refuse('#btn'), 'Go to a text field first, then start dictation.', 'without a text field there is nothing to dictate into');
  c.eq(await refuse('#num'), 'Go to a text field first, then start dictation.', 'a field for numbers is not a text field');
  c.eq(await refuse('#fr'), 'The field is inside a frame. Go into the field and press the key for dictation there.', 'from the menu, a field inside a frame has to be started with the key');

  // The key, inside a frame, with the screen reader on: the window speaks first and listens after that.
  await setLocal({ enabled: true });
  await page.bringToFront();
  await page.waitForTimeout(400);
  const frame = page.frames().find((f) => f !== page.mainFrame());
  await frame.focus('#in');
  const opened = ctx.waitForEvent('page', { timeout: 12000 });
  await page.keyboard.press('Control+Alt+Shift+KeyD');
  win = await ready(await opened);
  await until(win, () => globalThis.__anuvak.dictateView.state().open);
  const early = { listening: (await dv(win)).listening, started: (await srLog()).filter((x) => x.t === 'start').length };
  c.ok(await listening(win, 20000), 'with the screen reader on the window listens after it has said what it is', await dv(win));
  c.ok(early.listening === false && /Dictation\. Speak after this/.test(await spoken()), 'it does not listen while it speaks, so it does not write down its own voice', early);
  await emit(win, 'inside text');
  await closes(win, () => win.keyboard.press('Enter'));
  await page.waitForTimeout(500);
  c.eq(await frame.evaluate(() => document.getElementById('in').value), 'inside text', 'the key for dictation works in a field inside a frame');
  c.has(await spoken(), 'Inserted, 2 words.', 'the screen reader says that the text was inserted');
  await setLocal({ enabled: false });
  await page.waitForTimeout(300);
}

// ----- 4. cancel, close, stop, silence -----
await page.evaluate(() => { document.getElementById('note').value = ''; });
await setSr({ states: ALL });
win = await openFor('#note'); await listening(win); await emit(win, 'not wanted');
c.ok(await closes(win, () => win.keyboard.press('Escape')), 'Escape closes the window');
await page.waitForTimeout(300);
c.ok((await page.evaluate(() => document.getElementById('note').value)) === '' && !/"dictation"/.test(await session()), 'after Escape nothing is inserted and nothing is remembered');
win = await openFor('#note'); await listening(win);
await win.close();
await page.waitForTimeout(600);
c.ok(!/"dictation"/.test(await session()), 'closing the window ends the dictation: the field stops waiting');
win = await openFor('#note'); await listening(win); await emit(win, 'one two');
await win.keyboard.press('F4');
c.ok(await until(win, () => !globalThis.__anuvak.dictateView.state().listening), 'F4 stops listening');
c.ok(/^Stopped listening\. Heard: one two\./.test((await dv(win)).status) && (await srLog()).some((x) => x.t === 'stop'), 'after stopping, the window says what it heard', (await dv(win)).status);
await win.evaluate(() => { globalThis.__anuvak.listen.idleMs = 1200; });
await win.keyboard.press('F4');
c.ok(await listening(win), 'F4 listens again');
c.ok(await until(win, () => /after a minute of silence/.test(document.getElementById('status').textContent), 6000) && !(await dv(win)).listening, 'listening stops by itself after a time without a word', (await dv(win)).status);
await closes(win, () => win.keyboard.press('Escape'));

// ----- 5. the language pack is not there, the language is not offered, the promise does not hold -----
await setSr({ states: { 'en-US': 'downloadable' } });
win = await openFor('#note');
await until(win, () => globalThis.__anuvak.dictateView.state().get);
let state = await dv(win);
c.ok(state.get && !state.listening && /not on this device yet/.test(state.status) && /Nothing is downloaded until you press the Download button/.test(state.status), 'when the language pack is missing the window offers the download and says how large it is', state);
c.eq(await kinds(), 'available', 'nothing is downloaded and no recognizer is made before the person decides');
await win.click('#download');
c.ok(await listening(win), 'after the Download button the window listens');
log = await srLog();
c.ok(log.filter((x) => x.t === 'install').length === 1 && log.find((x) => x.t === 'install').langs[0] === 'en-US' && log.find((x) => x.t === 'start').local === true, 'the download is asked for once, for that language, and recognition starts on this device', log.map((x) => x.t));
await closes(win, () => win.keyboard.press('Escape'));
await setLocal({ dictateLang: 'gu-IN' });
await setSr({ states: ALL });
win = await openFor('#note');
await until(win, () => /Gujarati/.test(document.getElementById('status').textContent));
state = await dv(win);
c.ok(!state.listening && !state.get && /has no speech recognition on this device for Gujarati/.test(state.status) && /does not use speech recognition over the network/.test(state.status) && !/new|start|install/.test(await kinds()), 'for a language the browser does not have on the device, the window says so and starts nothing', state);
await win.selectOption('#lang', 'en-US');
c.ok(await listening(win) && /"dictateLang":"en-US"/.test(await disk()), 'another language can be chosen in the window, and the choice is remembered');
await closes(win, () => win.keyboard.press('Escape'));
await setSr({ states: ALL, mode: 'deaf' });
win = await openFor('#note');
await until(win, () => /did not promise/.test(document.getElementById('status').textContent));
c.ok(!(await dv(win)).listening && /new/.test(await kinds()) && !/start/.test(await kinds()), 'a recognizer that does not keep the switch for this device is not started', await kinds());
await closes(win, () => win.keyboard.press('Escape'));
await setSr({ mode: 'old' });
win = await openFor('#note');
await until(win, () => /does not offer speech recognition that runs on this device/.test(document.getElementById('status').textContent));
c.ok(!(await dv(win)).listening && (await kinds()) === '', 'with only the older interface the window refuses, and that interface is not used', { status: (await dv(win)).status, asked: await kinds() });
await closes(win, () => win.keyboard.press('Escape'));
await setSr({ states: ALL, fail: 'not-allowed' });
win = await openFor('#note');
c.ok(await until(win, () => /did not let Anuvak use the microphone/.test(document.getElementById('status').textContent)) && !(await dv(win)).listening, 'when the browser refuses the microphone the window says what to do', (await dv(win)).status);
await closes(win, () => win.keyboard.press('Escape'));

// ----- 6. the real interface of this browser, without the stand-in -----
await setSr({ mode: 'real' });
win = await openFor('#note');
await until(win, () => globalThis.__anuvak.dictateView.state().status !== '', 8000);
await win.waitForTimeout(700);
state = await dv(win);
log = await srLog();
c.ok(!state.listening && !log.some((x) => x.t === 'start' || x.t === 'install'), 'with the real interface of this browser Anuvak starts no recognition and no download by itself', { state, log });
if (modern) c.ok(/not on this device yet|has no speech recognition on this device|does not offer speech recognition/.test(state.status), 'it says what the browser has: here the language pack is not on the device', state.status);
else c.has(state.status, 'This browser does not offer speech recognition that runs on this device.', 'a browser that only has recognition over a server is refused');
await closes(win, () => win.keyboard.press('Escape'));
c.eq(outside.join(' '), '', 'the dictation window asks no address for anything');

// ----- 7. spoken commands in the reading view -----
await setSr({ states: ALL });
await setLocal({ readListen: true, readCalm: false, readLang: 'en', enabled: false });
const src = await ctx.newPage();
await src.goto(base + '/read.html');
await src.waitForTimeout(900);
const rvOpened = ctx.waitForEvent('page', { timeout: 15000 });
await sw.evaluate(async (u) => { const tabs = await chrome.tabs.query({ url: u }); await chrome.tabs.sendMessage(tabs[0].id, { t: 'cmd', name: 'readView', via: 'bg' }, { frameId: 0 }); }, base + '/read.html');
const rv = await rvOpened.catch(() => null);
c.ok(!!rv, 'the reading view opens from the menu while the screen reader is switched off');
if (!rv) { await ctx.close(); pages.close(); process.exit(c.done('dictation and spoken commands') ? 1 : 0); }
rv.on('pageerror', (e) => errors.push('reading view: ' + String(e)));
const rvReady = () => rv.waitForFunction(() => globalThis.__anuvak && globalThis.__anuvak.readView, null, { timeout: 12000 }).catch(() => {});
await rvReady();
const view = () => rv.evaluate(() => Object.assign(globalThis.__anuvak.readView.state(), { button: document.getElementById('listen').textContent, hidden: document.getElementById('listen').hidden, status: document.getElementById('status').textContent }));
const say = async (text) => { await rv.evaluate((t) => globalThis.__srEmit(t), text); await rv.waitForTimeout(250); return (await view()).at; };
let v = await view();
c.ok(!v.hidden && v.button === 'Listen for spoken commands' && !v.hearing, 'with the setting on, the reading view has a button for spoken commands, and it does not listen by itself', v);
await rv.click('#listen');
await rv.waitForFunction(() => globalThis.__anuvak.readView.state().hearing, null, { timeout: 8000 }).catch(() => {});
v = await view();
log = await srLog();
c.ok(v.hearing && v.button === 'Stop listening' && v.status === 'Listening. Say: Play, Pause, Next, Back, Again.' && log.find((x) => x.t === 'start').local === true && log.find((x) => x.t === 'start').lang === 'en-US', 'the button starts listening on this device and says which words work', { v, log: log.map((x) => x.t) });
const walk = [await say('next'), await say('Next.'), await say('back'), await say('the next chapter is long'), await say('again')];
c.eq(walk.join(' '), '1 2 1 1 1', 'Next, Back and Again move through the text, and a longer sentence with such a word in it does nothing');
await say('play');
const playing = (await view()).playing;
await say('pause');
c.ok(playing && !(await view()).playing, 'Play and Pause work by voice');
const starts = (await srLog()).filter((x) => x.t === 'start').length;
await rv.evaluate(() => globalThis.__srEnd());
await rv.waitForTimeout(500);
c.ok((await view()).hearing && (await srLog()).filter((x) => x.t === 'start').length === starts + 1, 'when the browser ends recognition after a pause, listening goes on while the button is on');
await rv.click('#listen');
await rv.waitForTimeout(250);
v = await view();
c.ok(!v.hearing && v.button === 'Listen for spoken commands' && (await srLog()).some((x) => x.t === 'abort'), 'the button stops listening', v);
await setLocal({ readLang: 'hi' });
await rv.waitForTimeout(400);
await rv.click('#listen');
await rv.waitForFunction(() => globalThis.__anuvak.readView.state().hearing, null, { timeout: 8000 }).catch(() => {});
const at0 = (await view()).at;
const hi = [await say('आगे'), await say('पीछे')];
c.ok((await srLog()).filter((x) => x.t === 'start').pop().lang === 'hi-IN' && hi[0] === at0 + 1 && hi[1] === at0 && (await view()).button === 'सुनना बंद करें', 'with Hindi buttons the commands are the Hindi words on the buttons, recognized as Hindi', { hi, at0 });
await setLocal({ readLang: 'gu' });
await rv.waitForTimeout(400);
c.ok(!(await view()).hearing, 'changing the language stops listening');
const before = (await srLog()).filter((x) => x.t === 'start').length;
await rv.click('#listen');
await rv.waitForTimeout(500);
v = await view();
c.ok(!v.hearing && v.status === 'આ ભાષા માટે બોલેલા આદેશ આ ઉપકરણ પર ઉપલબ્ધ નથી.' && (await srLog()).filter((x) => x.t === 'start').length === before, 'for Gujarati, which this browser does not have on the device, the reading view says so and does not listen', v);
await setLocal({ readLang: 'en' });
await setSr({ states: { 'en-US': 'downloadable' } });
await rv.reload();
await rvReady();
await rv.click('#listen');
await rv.waitForTimeout(400);
v = await view();
c.ok(!v.hearing && /Press the button again to let the browser download it/.test(v.status) && !/install|new/.test(await kinds()), 'a missing language pack is not downloaded at the first press: the reading view says what a second press would do', { v, asked: await kinds() });
await rv.click('#listen');
await rv.waitForFunction(() => globalThis.__anuvak.readView.state().hearing, null, { timeout: 8000 }).catch(() => {});
c.ok((await view()).hearing && (await srLog()).filter((x) => x.t === 'install').length === 1, 'the second press lets the browser download it, and then it listens');
await setLocal({ readCalm: true });
await rv.waitForTimeout(400);
v = await view();
c.ok(v.hidden && !v.hearing, 'calm mode has no spoken commands: the button is gone and listening stops', v);
await setLocal({ readCalm: false, readListen: false });
await rv.waitForTimeout(400);
c.ok((await view()).hidden, 'with the setting off the reading view has no such button');
c.eq(await rv.evaluate(() => { const f = globalThis.__anuvak.readView.commandFor; return [f('Play'), f(' stop! '), f('go'), f('please stop'), f(''), f('repeat')].join(','); }), 'play,pause,play,,,again', 'a command is the whole phrase, whatever its capitals and punctuation');
await rv.close(); await src.close();
c.eq(outside.join(' '), '', 'neither the dictation window nor the reading view asks an address for anything while listening');

// ----- 8. the toolbar window, the options page -----
const pop = await ctx.newPage();
await pop.goto(`chrome-extension://${id}/popup/popup.html`);
await pop.waitForSelector('#dictate', { timeout: 8000 });
c.has(await pop.evaluate(() => document.getElementById('dictate').textContent), 'Dictate into the text field that has the focus', 'the toolbar window has a button for dictation');
await pop.close();
const opt = await ctx.newPage();
await opt.goto(`chrome-extension://${id}/options/options.html`);
await opt.waitForSelector('#opt-dictate', { timeout: 10000 });
const optView = await opt.evaluate(() => ({ ids: ['dictate', 'dictateLang', 'readListen'].filter((k) => document.getElementById('opt-' + k) && document.getElementById('imp-' + k)).length,
  langs: Array.from(document.getElementById('opt-dictateLang').options).map((o) => o.value).slice(0, 6).join(' '), care: (document.getElementById('imp-dictate') || {}).textContent || '', hear: (document.getElementById('imp-readListen') || {}).textContent || '' }));
c.ok(optView.ids === 3 && optView.langs === 'auto en-US en-GB en-IN hi-IN gu-IN' && /never uses speech recognition over the network/.test(optView.care) && /does not dictate into fields for passwords/.test(optView.care) && /people near you can give the commands too/.test(optView.hear),
  'the options page has the settings for dictation and spoken commands, each with its note on privacy and security', optView);
await opt.close();
c.ok(!/how are you|first note|inside text|one two/.test(await session()) && !/how are you|first note|inside text|one two/.test(await disk()), 'at the end nothing that was dictated is in the memory or on the disk of the extension');

c.eq(errors.join(' | '), '', 'no page reports an error');
await ctx.close();
pages.close();
process.exit(c.done('dictation and spoken commands') ? 1 : 0);
