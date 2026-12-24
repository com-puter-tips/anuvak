// The reading view in the real extension: the main text of a page without what surrounds it, read aloud
// sentence by sentence with the sentence and the word marked, and the calm mode for young children.
// The test machine has no voice, so speech is followed through the speech history of the background
// and through stand-ins for the voices and for the speech interface of the browser.
import { realChromium as chromium, makeChecker, here, root } from './harness.mjs';
import { createServer } from 'node:http';
import { readFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const c = makeChecker();
const hits = [];   // every request the test server gets, with its headers
const pages = createServer((req, res) => {
  hits.push({ url: req.url, referer: req.headers.referer || '', origin: req.headers.origin || '', agent: req.headers['user-agent'] || '' });
  let body = null;
  const name = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '');
  try { body = readFileSync(join(here, 'fixtures', name)); } catch (e) { body = null; }
  if (!body) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'set-cookie': 'visitor=cookie-of-the-page; Path=/' });
  res.end(body);
});
await new Promise((r) => pages.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + pages.address().port;
const ext = join(root, 'dist', 'chrome');
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'anuvak-read-')), { channel: 'chromium', headless: true, args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext] });
const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 15000 });
const id = new URL(sw.url()).host;
const version = (await sw.evaluate(() => navigator.userAgent)).replace(/^.*Chrome\/([\d.]+).*$/, '$1');
console.log('Browser: Chromium ' + version);
await sw.evaluate(() => chrome.storage.local.set({ autoSayAll: false, earcons: false }));
const setLocal = (o) => sw.evaluate((v) => chrome.storage.local.set(v), o);
const errors = [];
const spoken = () => sw.evaluate(() => log.slice());
const mark = async () => (await spoken()).length;
const since = async (n) => (await spoken()).slice(n).join(' | ');
const waitSaid = async (n, re, ms) => { const end = Date.now() + (ms || 8000); let text = ''; while (Date.now() < end) { text = await since(n); if (re.test(text)) return text; await new Promise((r) => setTimeout(r, 120)); } return text; };
const view = (rv) => rv.evaluate(() => { const V = globalThis.__anuvak.readView, st = V.state(); return Object.assign(st, { now: (document.querySelector('.sent.now') || {}).textContent || '', word: (document.querySelector('.word.now') || {}).textContent || '',
  play: document.getElementById('play').textContent, status: document.getElementById('status').textContent }); });
const openView = async (file, how) => {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(file + ': ' + String(e)));
  await page.goto(base + '/' + file);
  await page.waitForTimeout(900);
  const before = hits.length;   // what the website itself asked for comes before this point
  const opened = ctx.waitForEvent('page', { timeout: 15000 });
  if (how === 'key') { await page.bringToFront(); await page.keyboard.press('Control+Alt+Shift+KeyO'); }
  else await sw.evaluate(async (u) => { const tabs = await chrome.tabs.query({ url: u }); await chrome.tabs.sendMessage(tabs[0].id, { t: 'cmd', name: 'readView', via: 'bg' }, { frameId: 0 }); }, base + '/' + file);
  const rv = await opened;
  rv.on('pageerror', (e) => errors.push('reading view: ' + String(e)));
  rv.requests = [];
  rv.hitsBefore = before;
  rv.on('request', (r) => rv.requests.push(r.url()));
  await rv.waitForFunction(() => globalThis.__anuvak && globalThis.__anuvak.readView, null, { timeout: 10000 }).catch(() => {});
  return { page, rv };
};

// ----- 1. what is taken from the page, and what is left out -----
let { page, rv } = await openView('read.html', 'key');
const got = await rv.evaluate(() => ({ path: location.pathname, title: document.title, text: document.getElementById('text').innerText, from: document.getElementById('from').textContent, links: document.querySelectorAll('#text a, #text form, #text input, #text script, #text iframe').length,
  imgs: document.querySelectorAll('#text img').length, heads: Array.from(document.querySelectorAll('#text h1, #text h2')).map((e) => e.localName + ':' + e.textContent).join('|'), items: document.querySelectorAll('#text ul > li').length, n: globalThis.__anuvak.readView.sents.length }));
c.ok(got.path === '/read/read.html' && got.title === 'The river otter - Anuvak reading view' && got.from === 'From 127.0.0.1', 'the key command opens the reading view, a page of Anuvak, which names the site the text came from', [got.path, got.title, got.from]);
c.ok(/River otters live near water\. They swim very well\./.test(got.text) && /By a test author\./.test(got.text) && /Text that stands in a plain box without a paragraph around it\./.test(got.text) && /The last sentence of the story\.$/.test(got.text.trim()),
  'the main text is taken in reading order, also text that stands in a plain box, and the line under the title of the article', got.text.slice(0, 200));
c.ok(!/SITE-HEADER|NAV-LINK|COOKIE-BANNER|SIDEBAR-TEXT|FOOTER-TEXT/.test(got.text), 'navigation, the header and footer of the site, the sidebar and the cookie banner are left out', (got.text.match(/[A-Z]+-[A-Z-]+TEXT|NAV-LINK-\w+/g) || []).join(' '));
c.ok(!/PRESET-FORM-VALUE|FORM-BUTTON-TEXT|Your name|HIDDEN-PARAGRAPH|INVISIBLE-PARAGRAPH|ARIA-HIDDEN|SCRIPT-TEXT/.test(got.text), 'forms with what stands in them, hidden parts and scripts are left out');
c.ok(!/\[\s*\d+\s*\]/.test(got.text) && /live near water\. They swim/.test(got.text) && /fish and crabs every day\./.test(got.text), 'citation marks are left out and the sentences around them stay whole');
c.eq([got.heads, got.items, got.n].join(' / '), 'h1:The river otter|h2:What they eat / 2 / 13', 'headings stay headings, list items stay a list, and the text is cut into 13 sentences');
c.ok(got.links === 0 && got.imgs === 0 && /Picture: An otter floating on its back/.test(got.text), 'the reading view has no links, forms or scripts of the website, and shows the description of a picture in place of the picture');
// The reading view is loaded once more with the listener in place, so that every request it makes is seen.
rv.requests.length = 0;
await rv.reload();
await rv.waitForFunction(() => globalThis.__anuvak && globalThis.__anuvak.readView, null, { timeout: 10000 }).catch(() => {});
await rv.waitForTimeout(400);
c.ok(rv.requests.length > 3 && rv.requests.every((u) => u.startsWith('chrome-extension://' + id + '/')) && hits.length === rv.hitsBefore, 'the reading view asks the network for nothing: every request goes to a file of Anuvak itself, and the website gets no request', [rv.requests.filter((u) => !u.startsWith('chrome-extension://')), hits.slice(rv.hitsBefore)]);
// A website cannot make up the text of a reading view or fetch one.
const forged = await page.evaluate(async () => { try { return await chrome.runtime.sendMessage({ t: 'readGet', id: 'read:1234567890123' }); } catch (e) { return 'no way in'; } }).catch(() => 'no way in');
c.eq(forged, 'no way in', 'a website cannot ask the background for the text of a reading view');
const mem = await sw.evaluate(async () => { const s = await chrome.storage.session.get(null), l = await chrome.storage.local.get(null); const keys = Object.keys(s).filter((k) => /^read:/.test(k)); return { kept: keys.length, onDisk: JSON.stringify(l).includes('River otters'), rec: s[keys[0]] }; });
c.ok(mem.kept === 1 && mem.onDisk === false && mem.rec.site === '127.0.0.1' && !JSON.stringify(mem.rec).includes(base + '/read.html') && !('url' in mem.rec), 'the text is kept in the memory of the browser only, with the name of the site and without the address of the page', [mem.kept, mem.onDisk, Object.keys(mem.rec || {})]);

// ----- 2. reading: play, pause, the sentence that is read, stepping, clicking, keys -----
let n = await mark();
await rv.bringToFront();
await rv.click('#play');
let said = await waitSaid(n, /River otters live near water\./, 15000);
let st = await view(rv);
c.ok(/The river otter \| By a test author\. \| River otters live near water\./.test(said) && st.playing && st.play === 'Pause', 'Play reads sentence after sentence, and the button turns into Pause', [said.slice(0, 120), st.play]);
c.ok(st.at >= 2 && st.now.trim().length > 5 && (await rv.evaluate(() => document.querySelectorAll('.sent.now').length)) === 1, 'the sentence that is read is marked, and only that one', [st.at, st.now]);
await rv.click('#play');
await rv.waitForTimeout(300);
const paused = await view(rv);
await rv.waitForTimeout(1800);
st = await view(rv);
c.ok(!st.playing && st.play === 'Play' && st.at === paused.at, 'Pause stops the reading where it is', [paused.at, st.at]);
n = await mark();
await rv.click('#next');
await waitSaid(n, /\S/, 5000);
await rv.waitForTimeout(2500);
st = await view(rv);
const afterNext = await since(n);
c.ok(st.at === paused.at + 1 && !st.playing && afterNext.split(' | ').length === 1, 'Next reads the next sentence and then waits: one step at a time while Play is off', [st.at, afterNext]);
n = await mark();
await rv.click('#again');
said = await waitSaid(n, /\S/, 5000);
c.ok(said === afterNext && (await view(rv)).at === st.at, 'Again says the same sentence once more', [said, afterNext]);
n = await mark();
await rv.click('#back');
await waitSaid(n, /\S/, 5000);
c.eq((await view(rv)).at, st.at - 1, 'Back goes one sentence back');
n = await mark();
await rv.evaluate(() => globalThis.__anuvak.readView.sents[7].el.click());
said = await waitSaid(n, /\S/, 5000);
st = await view(rv);
c.ok(st.at === 7 && said.trim() === (await rv.evaluate(() => globalThis.__anuvak.readView.sents[7].text)), 'a click on a sentence reads from there', [st.at, said]);
await rv.evaluate(() => document.activeElement && document.activeElement.blur());
n = await mark();
await rv.keyboard.press('ArrowRight');
await waitSaid(n, /\S/, 5000);
const byKey = (await view(rv)).at;
await rv.keyboard.press('Home');
await rv.waitForTimeout(300);
const home = (await view(rv)).at;
await rv.keyboard.press('Space');
await rv.waitForTimeout(400);
const spaceOn = (await view(rv)).playing;
await rv.keyboard.press('Space');
await rv.waitForTimeout(300);
c.eq([byKey, home, spaceOn, (await view(rv)).playing].join(' '), '8 0 true false', 'keys: the right arrow goes on, Home goes to the start, the space bar plays and pauses');
// The end of the text.
n = await mark();
await rv.evaluate(() => globalThis.__anuvak.readView.sents[12].el.click());
await rv.waitForTimeout(300);
await rv.click('#play');
said = await waitSaid(n, /The end\./, 12000);
st = await view(rv);
c.ok(/The last sentence of the story\./.test(said) && /The end\./.test(said) && st.status === 'The end.' && !st.playing, 'at the end the reading stops and says so', [said, st.status]);

// ----- 3. the word that is spoken -----
const marks = await rv.evaluate(() => { const V = globalThis.__anuvak.readView, s = V.sents[2], out = []; for (const ci of [0, 6, 13, 18, 23]) { V.mark(2, ci); out.push((document.querySelector('.word.now') || {}).textContent); } return { text: s.text, out, one: document.querySelectorAll('.word.now').length }; });
c.ok(marks.text === 'River otters live near water.' && marks.out.join(' ') === 'River otters live near water' && marks.one === 1, 'the position that a voice reports marks the word that is spoken, and only that word', marks);
// The whole way: a stand-in for the speech interface of the browser reports words, as a real voice does.
const standIn = await sw.evaluate(() => {
  try {
    self.__keep = { speak: chrome.tts.speak, getVoices: chrome.tts.getVoices };
    const list = [{ voiceName: 'Test EN', lang: 'en-US', remote: false }, { voiceName: 'Net EN', lang: 'en-US', remote: true }, { voiceName: 'Net HI', lang: 'hi-IN', remote: true }];
    chrome.tts.getVoices = (cb) => (cb ? cb(list) : Promise.resolve(list));
    self.__ttsSeen = [];
    chrome.tts.speak = (text, o, cb) => {
      self.__ttsSeen.push({ text, voiceName: o.voiceName || '', lang: o.lang || '', rate: o.rate });
      const second = text.indexOf(' ') + 1;
      setTimeout(() => o.onEvent({ type: 'start', charIndex: 0 }), 10);
      setTimeout(() => o.onEvent({ type: 'word', charIndex: 0 }), 40);
      setTimeout(() => o.onEvent({ type: 'word', charIndex: second }), 400);
      setTimeout(() => o.onEvent({ type: 'end', charIndex: text.length }), 1500);
      if (cb) cb();
    };
    voices = null;
    return chrome.tts.speak !== self.__keep.speak;
  } catch (e) { return false; }
});
if (standIn) {
  await setLocal({ voice: 'Test EN' });
  await rv.waitForTimeout(600);
  await rv.evaluate(() => globalThis.__anuvak.readView.sents[2].el.click());
  await rv.waitForFunction(() => (document.querySelector('.word.now') || {}).textContent === 'otters', null, { timeout: 5000 }).catch(() => {});
  st = await view(rv);
  c.ok(st.word === 'otters' && st.now.trim() === 'River otters live near water.', 'with a voice that reports words, the word that is spoken is marked inside the marked sentence', [st.word, st.now]);
  await rv.waitForFunction(() => !document.querySelector('.word.now'), null, { timeout: 5000 }).catch(() => {});
  c.eq((await view(rv)).word, '', 'when the sentence ends, the mark on the word goes away');
} else console.log('    note: the speech interface could not be replaced in this browser, so the two checks with a voice that reports words were left out');

// ----- 4. calm mode -----
await setLocal({ readCalm: true });
await rv.waitForFunction(() => document.body.classList.contains('calm'), null, { timeout: 5000 }).catch(() => {});
const calm = await rv.evaluate(() => {
  const vis = (el) => !!el && getComputedStyle(el).display !== 'none' && !el.hidden && el.getClientRects().length > 0;
  const btn = (b) => ({ w: Math.round(b.getBoundingClientRect().width), h: Math.round(b.getBoundingClientRect().height), svg: !!b.querySelector('svg'), text: b.textContent });
  return { buttons: Array.from(document.querySelectorAll('#bar button')).filter(vis).map((b) => b.id).join(' '), big: Array.from(document.querySelectorAll('#bar button')).filter(vis).map(btn), more: vis(document.getElementById('more')), from: vis(document.getElementById('from')),
    blocks: Array.from(document.getElementById('text').children).filter(vis).length, mask: document.body.classList.contains('mask'), hold: vis(document.getElementById('hold')), holdText: document.getElementById('hold').textContent,
    anim: Array.from(document.querySelectorAll('*')).filter((e) => { const s = getComputedStyle(e); return s.animationName !== 'none' || parseFloat(s.transitionDuration) > 0; }).length };
});
c.ok(calm.buttons === 'play again next' && calm.big.every((b) => b.w >= 100 && b.h >= 64 && b.svg && b.text.trim().length > 1) && !calm.more && !calm.from, 'calm mode: three big buttons, each with a picture and a word, and no other control', calm);
c.ok(calm.blocks === 1 && calm.mask && calm.anim === 0, 'calm mode: one piece of text at a time, the rest dimmed, and nothing on the page moves', [calm.blocks, calm.mask, calm.anim]);
c.ok(calm.hold && /press and hold for 3 seconds/.test(calm.holdText), 'calm mode: the only way out is a button for grown-ups that has to be held');
if (standIn) {
  // Voices of this device only, also when a network voice was chosen, and a slower voice.
  await setLocal({ voice: 'Net EN', networkVoices: true });
  await rv.waitForTimeout(700);
  await sw.evaluate(() => { self.__ttsSeen = []; });
  await rv.click('#next');
  await rv.waitForFunction(() => true, null, { timeout: 100 });
  await rv.waitForTimeout(900);
  const calmVoice = await sw.evaluate(() => ({ seen: self.__ttsSeen.slice(-1)[0] || {}, rate: settings.rate }));
  c.ok(calmVoice.seen.voiceName !== 'Net EN' && !/^Net /.test(calmVoice.seen.voiceName) && Math.abs(calmVoice.seen.rate - calmVoice.rate * 0.85) < 0.01, 'calm mode: a network voice is not used, also when one was chosen, and the voice is slower', calmVoice);
  await setLocal({ readCalm: false });
  await rv.waitForFunction(() => !document.body.classList.contains('calm'), null, { timeout: 5000 }).catch(() => {});
  await sw.evaluate(() => { self.__ttsSeen = []; });
  await rv.click('#next');
  await rv.waitForTimeout(900);
  const usual = await sw.evaluate(() => self.__ttsSeen.slice(-1)[0] || {});
  c.eq(usual.voiceName, 'Net EN', 'outside calm mode, the voice that the person chose is used');
  await setLocal({ voice: '', networkVoices: false, readCalm: true });
  await rv.waitForFunction(() => document.body.classList.contains('calm'), null, { timeout: 5000 }).catch(() => {});
}
// A short press does not leave calm mode. Holding for three seconds does.
await rv.dispatchEvent('#hold', 'pointerdown');
await rv.waitForTimeout(900);
await rv.dispatchEvent('#hold', 'pointerup');
await rv.waitForTimeout(2600);
const shortPress = await rv.evaluate(() => document.body.classList.contains('calm'));
await rv.dispatchEvent('#hold', 'pointerdown');
await rv.waitForFunction(() => !document.body.classList.contains('calm'), null, { timeout: 6000 }).catch(() => {});
const longPress = await rv.evaluate(() => document.body.classList.contains('calm'));
c.eq([shortPress, longPress, (await sw.evaluate(() => chrome.storage.local.get('readCalm'))).readCalm].join(' '), 'true false false', 'calm mode: a short press does not leave it, holding the button for three seconds does');

// ----- 5. languages: the buttons in Hindi and Gujarati, text in those scripts, no voice for a language -----
await setLocal({ readLang: 'hi' });
await rv.waitForFunction(() => document.documentElement.lang === 'hi', null, { timeout: 5000 }).catch(() => {});
const hi = await rv.evaluate(() => ({ lang: document.documentElement.lang, play: document.getElementById('play').textContent, next: document.getElementById('next').textContent, calm: document.getElementById('calm-label').textContent, title: document.title, pic: document.querySelector('figcaption').textContent }));
c.ok(hi.play === 'चलाएँ' && hi.next === 'आगे' && hi.calm === 'शांत मोड' && /अनुवाक पठन दृश्य$/.test(hi.title) && /^चित्र: An otter/.test(hi.pic), 'the buttons and messages of the reading view in Hindi', hi);
await setLocal({ readLang: 'gu' });
await rv.waitForFunction(() => document.documentElement.lang === 'gu', null, { timeout: 5000 }).catch(() => {});
const gu = await rv.evaluate(() => ({ play: document.getElementById('play').textContent, again: document.getElementById('again').textContent, mask: document.getElementById('mask-label').textContent }));
c.ok(gu.play === 'ચલાવો' && gu.again === 'ફરીથી' && gu.mask === 'બાકીનો ભાગ ઝાંખો કરો', 'the buttons and messages of the reading view in Gujarati', gu);
await setLocal({ readLang: 'auto' });
await rv.close(); await page.close();
({ page, rv } = await openView('read-hi.html'));
// The look at the voices of the device takes a moment.
await rv.waitForFunction(() => document.getElementById('status').textContent.length > 0, null, { timeout: 6000 }).catch(() => {});
const hindi = await rv.evaluate(() => { const V = globalThis.__anuvak.readView; return { langs: V.sents.map((s) => s.lang).join(' '), words: V.sents.map((s) => s.words.length).join(' '), first: V.sents[1].words.map((w) => w.textContent).join('|'), status: document.getElementById('status').textContent, count: V.sents.length }; });
c.ok(hindi.langs === 'hi hi hi hi gu gu' && hindi.count === 6, 'text in Devanagari is read as Hindi although the page calls itself English, and a part marked as Gujarati is read as Gujarati', hindi.langs);
c.ok(hindi.first === 'ऊदबिलाव|पानी|के|पास|रहते|हैं' && hindi.words === '3 6 5 6 5 5', 'Hindi and Gujarati text is cut into sentences and words', [hindi.first, hindi.words]);
c.has(hindi.status, 'This device has no voice for Hindi. Add one in the settings of the device', 'with no voice for the language of the text on this device, the reading view says so and says what to do');
if (standIn) {
  // A network voice for Hindi exists. It is used only when network voices are allowed, and never in calm mode.
  const picks = await sw.evaluate(async () => {
    await getVoices();
    const pick = (it) => { const o = ttsOptions(it); return (o.voiceName || '-') + '/' + (o.lang || '-'); };
    const keep = { net: settings.networkVoices, auto: settings.autoLanguage, voice: settings.voice };
    Object.assign(settings, { voice: 'Test EN', networkVoices: true, autoLanguage: false });
    const out = [pick({ lang: 'hi', need: true }), pick({ lang: 'hi', need: true, local: true }), pick({ lang: 'hi' }), ttsOptions({ rate: 0.5 }).rate / ttsOptions({}).rate];
    Object.assign(settings, { voice: keep.voice, networkVoices: keep.net, autoLanguage: keep.auto });
    return out.join(' ');
  });
  c.eq(picks, '-/hi Test EN/- Test EN/- 0.5', 'the reading view asks for a voice of the language of the text also when switching voices is off, calm mode never takes a network voice for it, and the speed is a factor of the speech rate');
  await sw.evaluate(() => { chrome.tts.speak = self.__keep.speak; chrome.tts.getVoices = self.__keep.getVoices; voices = null; });
}
await rv.close(); await page.close();

// ----- 6. pictures, when the person switches them on -----
await setLocal({ readPictures: true });
hits.length = 0;
({ page, rv } = await openView('read.html'));
await rv.waitForFunction(() => !!document.querySelector('#text img'), null, { timeout: 5000 }).catch(() => {});
await rv.evaluate(() => { const i = document.querySelector('#text img'); if (i) i.loading = 'eager'; });
const fromView = () => hits.slice(rv.hitsBefore);
for (let i = 0; i < 30 && !fromView().some((h) => /otter\.png/.test(h.url)); i++) await rv.waitForTimeout(150);
const pic = fromView().find((h) => /otter\.png/.test(h.url)) || {};
const imgs = await rv.evaluate(() => Array.from(document.querySelectorAll('#text img')).map((i) => ({ src: i.getAttribute('src'), policy: i.referrerPolicy, alt: i.alt })));
c.ok(imgs.length === 1 && /\/otter\.png\?token=secret123$/.test(imgs[0].src) && imgs[0].policy === 'no-referrer' && !!pic.url && pic.referer === '', 'with pictures switched on, the picture is loaded from the website, and the address of the reading view is not passed along', [imgs, pic]);
c.ok(pic.origin === '' && !/anuvak|extension/i.test(JSON.stringify(pic)), 'the request for the picture does not say that it comes from an extension, so the website cannot tell that Anuvak is in use', pic);
c.ok(!fromView().some((h) => /spacer\.gif/.test(h.url)) && fromView().length === 1, 'a picture without a description that is too small to be content is not loaded, and nothing else is asked from the website', fromView());
await setLocal({ readPictures: false });
await rv.close(); await page.close();

// ----- 7. the toolbar window, the options page, the privacy page -----
const pop = await ctx.newPage();
await pop.goto(`chrome-extension://${id}/popup/popup.html`);
await pop.waitForSelector('#readView', { timeout: 8000 });
c.has(await pop.evaluate(() => document.getElementById('readView').textContent), 'Read this page aloud in the reading view', 'the toolbar window has a button for the reading view');
await pop.close();
const opt = await ctx.newPage();
await opt.goto(`chrome-extension://${id}/options/options.html`);
await opt.waitForSelector('#opt-readCalm', { timeout: 10000 });
const optView = await opt.evaluate(() => ({ ids: ['readCalm', 'readLang', 'readMask', 'readPictures', 'readSize', 'readRate'].filter((k) => document.getElementById('opt-' + k) && document.getElementById('imp-' + k)).length,
  langs: Array.from(document.getElementById('opt-readLang').options).map((o) => o.value).join(' '), care: (document.getElementById('imp-readPictures') || {}).textContent || '' }));
c.ok(optView.ids === 6 && optView.langs === 'auto en hi gu' && /loads each picture from the website again/.test(optView.care), 'the options page has the settings of the reading view, each with its note on privacy and security', optView);
await opt.close();
const pv = await ctx.newPage();
await pv.goto(`chrome-extension://${id}/privacy/privacy.html`);
await pv.waitForFunction(() => /reading view/.test(document.getElementById('kept').textContent), null, { timeout: 10000 }).catch(() => {});
const kept = await pv.evaluate(() => document.getElementById('kept').textContent);
c.ok(/[123] texts? of (a page|pages) for the reading view/.test(kept) && /from a private window only until its reading view has loaded/.test(kept), 'the privacy page says how many texts for the reading view are in memory', kept.slice(0, 300));
await pv.click('#forget-reports');
await pv.waitForFunction(() => /0 texts of pages for the reading view/.test(document.getElementById('kept').textContent), null, { timeout: 8000 }).catch(() => {});
c.eq(await sw.evaluate(async () => Object.keys(await chrome.storage.session.get(null)).filter((k) => /^read:/.test(k)).length), 0, 'the privacy page forgets the texts of reading views at once');
await pv.close();
// A reading view whose text is gone says so.
const gone = await ctx.newPage();
await gone.goto(`chrome-extension://${id}/read/read.html?id=read:1234567890123`);
await gone.waitForFunction(() => /no longer here/.test(document.getElementById('status').textContent), null, { timeout: 8000 }).catch(() => {});
c.has(await gone.evaluate(() => document.getElementById('status').textContent), 'This reading view is no longer here. Open it again from the page.', 'a reading view whose text is gone says so');
await gone.close();
// What the background accepts as text of a page.
const tidy = await sw.evaluate(() => {
  const T = AnuvakTools.tidyRead;
  const a = T({ title: 'T', lang: 'en', blocks: [{ t: 'p', text: 'x'.repeat(30000) }, { t: 'h', level: 99, text: ' Head ' }, { t: 'img', alt: 'A', src: 'javascript:alert(1)' }, { t: 'img', alt: 'B', src: 'https://example.test/p.png' }, { t: 'script', text: 'kept as a paragraph' }, { t: 'p', text: '   ' }, 'junk', null], extra: 'dropped' });
  return { n: a.blocks.length, long: a.blocks[0].text.length, level: a.blocks[1].level, head: a.blocks[1].text, bad: a.blocks[2].src, good: a.blocks[3].src, odd: a.blocks[4].t, extra: 'extra' in a, none: T({ blocks: [{ t: 'img', alt: 'only a picture', src: '' }] }), junk: T('text') };
});
c.eq(JSON.stringify(tidy), JSON.stringify({ n: 5, long: 20000, level: 6, head: 'Head', bad: '', good: 'https://example.test/p.png', odd: 'p', extra: false, none: null, junk: null }), 'the background cuts what a page sends down to plain blocks within limits, and drops addresses that are not web addresses');

c.eq(errors.join(' | '), '', 'no page reports an error');
await ctx.close();
pages.close();
process.exit(c.done('reading view') ? 1 : 0);
