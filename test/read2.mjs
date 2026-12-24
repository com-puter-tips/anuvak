// The reading view in two languages, in the real extension: each sentence is also shown and spoken in a second
// language. The translator of the browser and the voices are replaced by stand-ins, because the test machine has
// no translation packs and no voices. The stand-in translator answers with the language code in front of the text.
import { realChromium as chromium, makeChecker, here, root } from './harness.mjs';
import { createServer } from 'node:http';
import { readFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const c = makeChecker();
const pages = createServer((req, res) => {
  let body = null;
  try { body = readFileSync(join(here, 'fixtures', decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, ''))); } catch (e) { body = null; }
  if (!body) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(body);
});
await new Promise((r) => pages.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + pages.address().port;
const ext = join(root, 'dist', 'chrome');
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'anuvak-read2-')), { channel: 'chromium', headless: true, args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext] });
const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 15000 });
const id = new URL(sw.url()).host;
console.log('Browser: Chromium ' + (await sw.evaluate(() => navigator.userAgent)).replace(/^.*Chrome\/([\d.]+).*$/, '$1'));
// The stand-in translator, in pages of the extension only.
await ctx.addInitScript(() => {
  if (location.protocol !== 'chrome-extension:') return;
  let cfg = {};
  try { cfg = JSON.parse(localStorage.getItem('__tr') || '{}'); } catch (e) { cfg = {}; }
  const put = (v) => Object.defineProperty(globalThis, 'Translator', { value: v, configurable: true, writable: true });
  if (cfg.none) { put(undefined); return; }
  globalThis.__trCalls = [];
  put({
    availability: async (o) => (cfg.no && cfg.no.indexOf(o.targetLanguage) >= 0 ? 'unavailable' : 'available'),
    create: async (o) => ({ translate: async (text) => { globalThis.__trCalls.push(o.sourceLanguage + '>' + o.targetLanguage); return '[' + o.targetLanguage + '] ' + text; }, destroy() {} })
  });
});
const setLocal = (o) => sw.evaluate((v) => chrome.storage.local.set(v), o);
await setLocal({ autoSayAll: false, earcons: false, enabled: false, readCalm: false, readLang: 'en' });
// Stand-ins for the voices of the device: English and Bengali, none for Spanish or Korean.
const standIn = await sw.evaluate(() => {
  try {
    const list = [{ voiceName: 'Test EN', lang: 'en-US', remote: false }, { voiceName: 'Test BN', lang: 'bn-IN', remote: false }];
    chrome.tts.getVoices = (cb) => (cb ? cb(list) : Promise.resolve(list));
    self.__said = [];
    chrome.tts.speak = (text, o, cb) => { self.__said.push({ text, voice: o.voiceName || '', lang: o.lang || '' }); setTimeout(() => o.onEvent({ type: 'start', charIndex: 0 }), 5); setTimeout(() => o.onEvent({ type: 'end', charIndex: text.length }), 70); if (cb) cb(); };
    voices = null;
    return true;
  } catch (e) { return false; }
});
const errors = [], outside = [];
ctx.on('request', (req) => { try { if (/^chrome-extension:\/\/[a-p]+\/read\//.test(req.frame().url()) && !/^(chrome-extension|data|blob):/.test(req.url())) outside.push(req.url()); } catch (e) { /* no frame */ } });
const cfgPage = await ctx.newPage();
await cfgPage.goto(`chrome-extension://${id}/options/options.html`);
const setTr = (cfg) => cfgPage.evaluate((v) => localStorage.setItem('__tr', JSON.stringify(v)), cfg);
await setTr({ no: ['ko'] });
const openView = async (file) => {
  const src = await ctx.newPage();
  await src.goto(base + '/' + file);
  await src.waitForTimeout(900);
  const opened = ctx.waitForEvent('page', { timeout: 15000 });
  await sw.evaluate(async (u) => { const tabs = await chrome.tabs.query({ url: u }); await chrome.tabs.sendMessage(tabs[0].id, { t: 'cmd', name: 'readView', via: 'bg' }, { frameId: 0 }); }, base + '/' + file);
  const rv = await opened;
  rv.on('pageerror', (e) => errors.push(String(e)));
  await rv.waitForFunction(() => globalThis.__anuvak && globalThis.__anuvak.readView, null, { timeout: 12000 });
  await rv.waitForTimeout(400);
  return rv;
};
let rv = await openView('read.html');
const view = () => rv.evaluate(() => Object.assign(globalThis.__anuvak.readView.state(), { status: document.getElementById('status').textContent, langs: document.getElementById('second-lang').options.length, sayHidden: document.getElementById('second-say').parentNode.hidden, boxLang: document.getElementById('second').lang }));
const sent = (i) => rv.evaluate((n) => globalThis.__anuvak.readView.sents[n].text, i);
const said = () => sw.evaluate(() => self.__said.slice());
const clear = () => sw.evaluate(() => { self.__said = []; });
const settle = async (ms) => { await rv.waitForTimeout(ms || 500); };
// Plays until so many phrases were spoken, then pauses, and gives what was spoken.
const playFor = async (n) => {
  await clear();
  await rv.click('#play');
  const end = Date.now() + 12000;
  while (Date.now() < end && (await said()).length < n) await rv.waitForTimeout(60);
  if ((await view()).playing) await rv.click('#play');
  await settle(300);
  return (await said()).slice(0, n);
};
const s0 = await sent(0), s1 = await sent(1);

// ----- 1. off at first -----
let v = await view();
c.ok(standIn && v.second === '' && v.shown === null && v.langs === 40 && v.sayHidden === true, 'the second language is off at first: no translation is shown, and the choice lists Off and the 39 languages of the translator', v);
let heard = await playFor(2);
c.ok(heard.length === 2 && heard[0].text === s0 && heard[1].text === s1 && (await rv.evaluate(() => globalThis.__trCalls.length)) === 0, 'without a second language only the text as written is spoken, and nothing is translated', heard);

// ----- 2. Bengali: shown and spoken after the text as written -----
await rv.evaluate(() => globalThis.__anuvak.readView.sents.length && document.getElementById('back').click());
await settle(300);
await rv.selectOption('#second-lang', 'bn');
await settle(700);
v = await view();
c.ok(v.second === 'bn' && v.voice2 === 'bn-IN' && v.boxLang === 'bn' && /^\[bn\] /.test(v.shown || '') && v.sayHidden === false && /"readSecond":"bn"/.test(await sw.evaluate(async () => JSON.stringify(await chrome.storage.local.get(null)))), 'choosing Bengali shows the sentence in Bengali under the controls, marked as Bengali, and the choice is remembered', v);
const at = v.at, a0 = await sent(at), a1 = await sent(at + 1);
heard = await playFor(4);
c.ok(heard.length === 4 && heard[0].text === a0 && heard[1].text === '[bn] ' + a0 && heard[2].text === a1 && heard[3].text === '[bn] ' + a1, 'each sentence is spoken as written and then in Bengali, one after the other', heard.map((h) => h.text.slice(0, 30)));
c.ok(heard[0].lang !== 'bn-IN' && heard[2].lang !== 'bn-IN' && heard[1].lang === 'bn-IN' && heard[3].lang === 'bn-IN', 'the translation is spoken with a voice for Bengali, the text as written is not', heard.map((h) => h.voice + '/' + h.lang));
c.ok((await rv.evaluate(() => globalThis.__trCalls.every((x) => x === 'en>bn'))), 'the translator is asked for English into Bengali, in the page');
await rv.selectOption('#second-say', 'second');
await settle(400);
heard = await playFor(2);
c.ok(heard.length === 2 && heard.every((h) => /^\[bn\] /.test(h.text) && h.lang === 'bn-IN'), 'with Only the translation, only Bengali is spoken', heard.map((h) => h.text.slice(0, 30)));
await rv.selectOption('#second-say', 'first');
await settle(400);
heard = await playFor(2);
v = await view();
c.ok(heard.length === 2 && heard.every((h) => !/^\[bn\]/.test(h.text) && h.lang !== 'bn-IN') && /^\[bn\] /.test(v.shown || ''), 'with Only the text as written, the translation is still shown and not spoken', [heard.map((h) => h.text.slice(0, 30)), v.shown]);
await rv.selectOption('#second-say', 'both');

// ----- 3. a language without a voice, a language the translator does not have, the same language -----
await rv.selectOption('#second-lang', 'es');
await settle(700);
v = await view();
heard = await playFor(2);
c.ok(v.voice2 === '' && /^This device has no voice for Spanish/.test(v.status) && /^\[es\] /.test(v.shown || '') && heard.every((h) => !/^\[es\]/.test(h.text)), 'without a voice for the language the translation is shown, the reading view says that the voice is missing, and only the text as written is spoken', [v.status, heard.map((h) => h.text.slice(0, 24))]);
await rv.selectOption('#second-lang', 'ko');
await settle(900);
v = await view();
c.ok(v.shown === '' && /cannot translate this text into Korean on this device|no voice for Korean/.test(v.status), 'a language the browser cannot translate into is said so, and nothing is shown', v);
const before = await rv.evaluate(() => globalThis.__trCalls.length);
await rv.selectOption('#second-lang', 'en');
await settle(700);
heard = await playFor(2);
v = await view();
c.ok(v.shown === '' && heard.every((h) => !/^\[/.test(h.text)) && (await rv.evaluate(() => globalThis.__trCalls.length)) === before, 'when the text is already in the chosen language nothing is translated', [v.shown, heard.length]);

// ----- 4. calm mode, a text in Hindi, a browser without a translator -----
await rv.selectOption('#second-lang', 'bn');
await settle(500);
await setLocal({ readCalm: true });
await settle(500);
v = await rv.evaluate(() => ({ more: getComputedStyle(document.getElementById('more')).display, box: getComputedStyle(document.getElementById('second')).display, text: document.getElementById('second').textContent }));
c.ok(v.more === 'none' && v.box !== 'none' && /^\[bn\] /.test(v.text), 'in calm mode the translation is shown and the choice of language is put away with the other controls', v);
await setLocal({ readCalm: false });
await rv.close();
await setLocal({ readSecond: 'en' });
rv = await openView('read-hi.html');
await settle(900);
v = await view();
c.ok(/^\[en\] /.test(v.shown || '') && (await rv.evaluate(() => globalThis.__trCalls.some((x) => x === 'hi>en'))), 'a text in Hindi is shown in English next to it: the source language is taken from the text', v);
await rv.close();
await setTr({ none: true });
await setLocal({ readSecond: 'bn' });
rv = await openView('read.html');
await settle(700);
v = await view();
heard = await playFor(2);
c.ok(heard.length === 2 && heard.every((h) => !/^\[/.test(h.text)) && v.shown === '' && /This browser has no translator on this device\. Anuvak does not send text to a translation service\./.test(v.status), 'in a browser without a translator on the device the reading view says so, reads the text as written, and sends it nowhere', [v.status, heard.length]);
await rv.close();

// ----- 5. nothing kept, nothing sent, the options page -----
const kept = await sw.evaluate(async () => JSON.stringify(await chrome.storage.local.get(null)) + JSON.stringify(await chrome.storage.session.get(null)));
c.ok(!/\[bn\]|\[es\]|\[en\] /.test(kept), 'no translation is kept in the memory or on the disk of the extension');
c.eq(outside.join(' '), '', 'the reading view asks no address for anything while it translates');
await setTr({});
const opt = await ctx.newPage();
await opt.goto(`chrome-extension://${id}/options/options.html`);
await opt.waitForSelector('#opt-readSecond', { timeout: 10000 });
const optView = await opt.evaluate(() => ({ langs: document.getElementById('opt-readSecond').options.length, first: document.getElementById('opt-readSecond').options[0].textContent, bn: !!Array.from(document.getElementById('opt-readSecond').options).find((o) => o.value === 'bn' && o.textContent === 'Bengali'),
  say: Array.from(document.getElementById('opt-readSay').options).map((o) => o.value).join(' '), note: (document.getElementById('imp-readSecond') || {}).textContent || '' }));
c.ok(optView.langs === 40 && optView.first === 'Off' && optView.bn && optView.say === 'both first second' && /sends the text to no translation service/.test(optView.note) && /can be wrong/.test(optView.note), 'the options page has the second language and what is spoken, with the note on privacy and on wrong translations', optView);
await opt.close();
c.eq(errors.join(' | '), '', 'no page reports an error');
await ctx.close();
pages.close();
process.exit(c.done('reading view in two languages') ? 1 : 0);
