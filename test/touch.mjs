// Phones and tablets: the on-screen touch controls, tap to hear, speech that a phone holds back until
// the first tap, and the AltGr key of Windows keyboards. Chromium runs the page as a phone (touch, a
// coarse pointer, a 390 pixel wide screen). Firefox has no phone mode in the test tool, so there the
// controls are switched on by the setting and driven with the same taps.
import { openFixture, makeChecker, launchEngine, engineName } from './harness.mjs';

const browser = await launchEngine();
const c = makeChecker();
const isFx = engineName === 'firefox';
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true };
const phoneCtx = isFx ? PHONE : Object.assign({ isMobile: true, deviceScaleFactor: 3 }, PHONE);
const barSetting = isFx ? 'on' : 'auto';

const t = await openFixture(browser, 'touch.html', { touchBar: barSetting }, { context: phoneCtx });
const page = t.page;
const set = async (obj) => { await page.evaluate((o) => browser.storage.local.set(o), obj); await page.waitForTimeout(80); };
const state = () => page.evaluate(() => {
  const W = globalThis.__anuvak;
  return { shown: W.touch.shown, inset: W.ui.inset, line: W.reader.line, text: (W.buffer.lines[W.reader.line] || {}).text || '', sayAll: W.reader.sayAllOn,
    hits: Object.assign({}, window.__hits), hash: location.hash, dialog: !!W.ui.root.querySelector('[role=dialog]'),
    hostFocused: document.activeElement === W.uiHost, focusId: document.activeElement ? document.activeElement.id : '',
    st: { touchBar: W.settings.touchBar, tapToHear: W.settings.tapToHear, touchUnit: W.settings.touchUnit } };
});
const tapAt = async (p) => { await page.touchscreen.tap(p.x, p.y); };
const barPoint = (sel) => page.evaluate((s) => { const r = globalThis.__anuvak.touch.bar.querySelector(s).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
const tapBar = async (sel) => { await tapAt(await barPoint(sel)); return (await t.take()).join(' | '); };
const elPoint = (sel) => page.evaluate((s) => { const el = document.querySelector(s); el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
const tapEl = async (sel) => { const p = await elPoint(sel); await page.waitForTimeout(60); await tapAt(p); return (await t.take()).join(' | '); };
// A point inside Anuvak's own dialog: the first element there whose text matches.
const dialogPoint = (css, text) => page.evaluate(([q, want]) => {
  const d = globalThis.__anuvak.ui.root.querySelector('[role=dialog]');
  const el = d && Array.from(d.querySelectorAll(q)).find((x) => !want || x.textContent.trim().includes(want));
  if (!el) return null;
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}, [css, text || '']);
const tapDialog = async (css, text) => { const p = await dialogPoint(css, text); if (!p) return 'NOT FOUND ' + css + ' ' + text; await page.waitForTimeout(40); await tapAt(p); return (await t.take()).join(' | '); };
const unit = async (value) => { const hnd = await page.evaluateHandle(() => globalThis.__anuvak.touch.bar.querySelector('#unit')); await hnd.asElement().selectOption(value); return (await t.take()).join(' | '); };
const top = async () => { await page.evaluate(() => globalThis.__anuvak.reader.moveDoc(-1)); await t.take(); };

// ---------- 1. the bar ----------
let s = await state();
c.ok(s.shown, isFx ? 'with the setting on, the touch controls are on the page' : 'on a phone the touch controls appear by themselves', s);
const geo = await page.evaluate(() => {
  const bar = globalThis.__anuvak.touch.bar, br = bar.getBoundingClientRect();
  const kids = Array.from(bar.children).map((k) => { const r = k.getBoundingClientRect(); return { id: k.id, w: Math.round(r.width), h: Math.round(r.height), l: r.left, t: r.top, r: r.right, b: r.bottom, name: k.getAttribute('aria-label') || '', tag: k.tagName }; });
  return { vw: window.innerWidth, vh: window.innerHeight, left: br.left, right: br.right, top: br.top, bottom: br.bottom, role: bar.getAttribute('role'), label: bar.getAttribute('aria-label'), kids,
    sw: document.documentElement.scrollWidth, pad: document.documentElement.style.getPropertyValue('padding-bottom') };
});
c.ok(Math.abs(geo.bottom - geo.vh) <= 1 && Math.abs(geo.left) <= 1 && Math.abs(geo.right - geo.vw) <= 1, 'the bar spans the bottom edge of the screen', geo);
c.eq(geo.kids.map((k) => k.id).join(','), 'prev,next,activate,read,unit,explore,more', 'the bar has Previous, Next, Activate, Read, the unit chooser, Tap to hear and More');
c.ok(geo.kids.every((k) => k.w >= 48 && k.h >= 48), 'every control is at least 48 by 48 pixels', geo.kids.map((k) => k.id + ' ' + k.w + 'x' + k.h).join(', '));
const overlap = geo.kids.some((a, i) => geo.kids.some((b, j) => j > i && a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5));
c.ok(!overlap && geo.kids.every((k) => k.l >= 0 && k.r <= geo.vw + 0.5 && k.b <= geo.vh + 0.5), 'the controls do not overlap and stay on the screen');
c.ok(geo.role === 'toolbar' && !!geo.label && geo.kids.every((k) => k.name), 'the bar is a named toolbar and every control has a name for assistive tools');
c.ok(geo.sw <= geo.vw, 'the bar does not make the page scroll sideways', { sw: geo.sw, vw: geo.vw });
c.ok(s.inset >= 48 && Math.abs(s.inset - (geo.vh - geo.top)) <= 1, 'the reader knows how much of the screen the bar takes', { inset: s.inset, bar: geo.vh - geo.top });
c.ok(parseFloat(geo.pad) >= s.inset, 'the page gets that much extra room at its end', geo.pad);

// ---------- 2. Previous, Next and the unit ----------
await top();
c.has(await tapBar('#next'), 'First paragraph', 'Next moves one line and reads it');
c.has(await tapBar('#prev'), 'Touch test page', 'Previous moves back');
s = await state();
c.ok(!s.hostFocused, 'a tap on the bar leaves keyboard focus in the page');
c.has(await unit('heading'), 'move by heading', 'choosing what to move by is spoken');
c.has(await tapBar('#next'), 'Second section', 'Next then goes to the next heading');
c.has(await tapBar('#next'), 'Third section', 'and to the one after it');
c.has(await tapBar('#prev'), 'Second section', 'Previous goes back by heading');
c.eq((await state()).st.touchUnit, 'heading', 'the unit is kept as a setting');

// ---------- 3. Activate ----------
await unit('link');
await top();
c.has(await tapBar('#next'), 'Go to target', 'moving by link lands on the link');
let before = (await state()).hits.link;
await tapBar('#activate');
await page.waitForTimeout(120);
s = await state();
c.eq(s.hits.link - before, 1, 'Activate presses the link under the cursor');
c.eq(s.hash, '#target', 'and the link is followed');
await t.take();

// ---------- 4. Read and Stop ----------
await unit('line');
await page.evaluate(() => { window.__autoEnd = false; });
await top();
await tapBar('#read');
let lab = await page.evaluate(() => ({ on: globalThis.__anuvak.reader.sayAllOn, text: globalThis.__anuvak.touch.bar.querySelector('#read').textContent, name: globalThis.__anuvak.touch.bar.querySelector('#read').getAttribute('aria-label') }));
c.ok(lab.on && lab.text === 'Stop' && lab.name === 'Stop reading', 'Read starts continuous reading and the button becomes Stop', lab);
await tapBar('#read');
lab = await page.evaluate(() => ({ on: globalThis.__anuvak.reader.sayAllOn, text: globalThis.__anuvak.touch.bar.querySelector('#read').textContent }));
c.ok(!lab.on && lab.text === 'Read', 'Stop ends it and the button is Read again', lab);
await page.evaluate(() => { window.__autoEnd = true; });
await t.take();

// ---------- 5. nothing hides behind the bar ----------
await page.evaluate(() => globalThis.__anuvak.reader.moveDoc(1));
await page.waitForTimeout(200);
await t.take();
let vis = await page.evaluate(() => { const W = globalThis.__anuvak, rc = W.buffer.rect(W.reader.line); return { text: W.buffer.lines[W.reader.line].text, bottom: Math.round(rc.bottom), limit: Math.round(window.innerHeight - W.ui.inset) }; });
c.ok(vis.text.includes('Last line') && vis.bottom <= vis.limit + 1, 'the last line of the page is read clear of the bar', vis);
await set({ speechViewer: true });
await top();
await tapBar('#next');
vis = await page.evaluate(() => { const W = globalThis.__anuvak, v = W.ui.root.getElementById('viewer').getBoundingClientRect(), b = W.touch.bar.getBoundingClientRect(); return { viewerBottom: Math.round(v.bottom), barTop: Math.round(b.top), h: Math.round(v.height) }; });
c.ok(vis.h > 0 && vis.viewerBottom <= vis.barTop, 'the speech viewer sits above the bar', vis);
await set({ speechViewer: false });

// ---------- 6. More ----------
await tapBar('#more');
const menu = await page.evaluate(() => { const d = globalThis.__anuvak.ui.root.querySelector('[role=dialog]'); return d ? Array.from(d.querySelectorAll('#menu button'), (b) => ({ text: b.textContent, h: Math.round(b.getBoundingClientRect().height) })) : null; });
c.ok(!!menu && menu.length === 11 && menu.every((m) => m.h >= 44), 'More opens a menu of eleven large buttons', menu);
c.has(await tapDialog('#menu button', 'Read the page title'), 'Touch test page', 'a menu button runs its command');
c.ok(!(await state()).dialog, 'and the menu closes');
// A tap that the browser hands to the wrong button: the finger is on one button and the click arrives at another.
// Chromium 116 does this on a screen with three device pixels per pixel. Here it is acted out, so every browser is checked.
const strayTap = (fingerOn, clickOn, between) => page.evaluate(([a, b, gap]) => {
  const d = globalThis.__anuvak.ui.root.querySelector('[role=dialog]');
  const find = (label) => Array.from(d.querySelectorAll('#menu button')).find((x) => x.textContent.trim() === label);
  const target = find(b), r = find(a).getBoundingClientRect();
  const x = r.x + r.width / 2, y = gap ? r.y - 3 : r.y + r.height / 2;
  target.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true, composed: true }));
  target.dispatchEvent(new MouseEvent('click', { clientX: x, clientY: y, bubbles: true, composed: true }));
}, [fingerOn, clickOn, !!between]);
const rateBefore = (await page.evaluate(() => globalThis.__anuvak.settings.rate));
await tapBar('#more');
await strayTap('Read the page title', 'Speak slower');
await page.waitForTimeout(250);
let stray = (await t.take()).join(' | ');
c.ok(/Touch test page/.test(stray) && !/rate \d+ percent/.test(stray) && (await page.evaluate(() => globalThis.__anuvak.settings.rate)) === rateBefore, 'a tap that the browser hands to a neighboring button runs the button under the finger', stray);
await tapBar('#more');
await strayTap('Read the page title', 'Read the page title', true);
await page.waitForTimeout(250);
stray = (await t.take()).join(' | ');
c.ok(/Touch test page/.test(stray) && !(await state()).dialog, 'a tap between two buttons keeps the button that the browser chose', stray);
await tapBar('#more');
c.has(await tapDialog('#close', ''), 'closed', 'every dialog has a Close button');
c.ok(!(await state()).dialog, 'Close shuts the dialog');

// ---------- 7. the elements list by touch ----------
await tapBar('#more');
await tapDialog('#menu button', 'Elements list');
let dlg = await page.evaluate(() => { const d = globalThis.__anuvak.ui.root.querySelector('[role=dialog]'); return d ? { label: d.getAttribute('aria-label'), text: d.textContent, tabH: Math.round(d.querySelector('span').getBoundingClientRect().height) } : null; });
s = await state();
c.ok(!!dlg && dlg.label === 'Elements list' && dlg.text.includes('Tap a type'), 'the elements list opens with touch instructions', dlg);
c.ok(!s.hostFocused && dlg.tabH >= 40, 'it leaves the on-screen keyboard closed and its type buttons are finger sized', { hostFocused: s.hostFocused, tabH: dlg && dlg.tabH });
c.has(await tapDialog('span', 'Headings'), 'Headings', 'a tap on a type switches the list');
await tapDialog('[role=option]', 'Third section');
s = await state();
c.ok(!s.dialog && s.text.includes('Third section'), 'a tap on an item moves the reader there and closes the list', { dialog: s.dialog, text: s.text });

// ---------- 8. tap to hear ----------
c.has(await tapBar('#explore'), 'tap to hear on', 'Tap to hear is announced when turned on');
let pressed = await page.evaluate(() => globalThis.__anuvak.touch.bar.querySelector('#explore').getAttribute('aria-pressed'));
c.eq(pressed, 'true', 'the button shows that it is on');
let h0 = (await state()).hits;
let said = await tapEl('#btn');
s = await state();
c.has(said, 'Press me', 'a tap reads the item under the finger');
c.eq(s.hits.btn, h0.btn, 'and does not press it');
c.ok(s.hits.down === h0.down && s.hits.touch === h0.touch, 'the page does not see the touch either', { before: h0, after: s.hits });
said = await tapEl('#box');
const checked = await page.evaluate(() => document.getElementById('box').checked);
c.ok(said.includes('Agree to terms') && !checked, 'a tap on a check box reads it and leaves it unchecked', { said, checked });
await tapEl('#field');
c.ok((await state()).focusId !== 'field', 'a tap on an edit field does not open the keyboard');
said = await tapEl('#link');
s = await state();
c.ok(said.includes('Go to target') && s.hits.link === h0.link, 'a tap on a link reads it and does not follow it', { said, link: s.hits.link });
let p = await elPoint('#btn');
await page.waitForTimeout(60);
await tapAt(p); await tapAt(p);
await page.waitForTimeout(150);
s = await state();
c.eq(s.hits.btn - h0.btn, 1, 'a double tap activates the item');
await t.take();
c.has(await tapBar('#explore'), 'tap to hear off', 'Tap to hear is announced when turned off');
h0 = (await state()).hits;
await tapEl('#btn');
c.eq((await state()).hits.btn - h0.btn, 1, 'with it off a tap presses the button as usual');

// ---------- 9. hiding the controls ----------
await set({ tapToHear: true });
await tapBar('#more');
await tapDialog('#menu button', 'Hide the touch controls');
await page.waitForTimeout(120);
s = await state();
const padAfter = await page.evaluate(() => document.documentElement.style.getPropertyValue('padding-bottom'));
c.ok(!s.shown && s.inset === 0 && s.st.touchBar === 'off' && padAfter === '', 'Hide the touch controls removes the bar and gives the page its room back', { s, padAfter });
h0 = s.hits;
await tapEl('#btn');
c.eq((await state()).hits.btn - h0.btn, 1, 'tap to hear ends with the controls, so nobody gets stuck');
await set({ tapToHear: false, touchBar: barSetting });
c.ok((await state()).shown, 'the setting brings the controls back');
await set({ enabled: false });
c.ok(!(await state()).shown, 'the controls go away when the screen reader is turned off');
await set({ enabled: true });
c.ok((await state()).shown, 'and return with it');
c.eq(t.errors.join(' / '), '', 'no script errors on the phone page');

// ---------- 10. a computer with a mouse ----------
const d = await openFixture(browser, 'touch.html', {});
const dstate = () => d.page.evaluate(() => ({ shown: globalThis.__anuvak.touch.shown, tops: globalThis.__anuvak.touch.bar ? Array.from(globalThis.__anuvak.touch.bar.children, (k) => Math.round(k.getBoundingClientRect().top)) : [] }));
c.ok(!(await dstate()).shown, 'on a computer with a mouse the controls stay away');
await d.page.evaluate(() => browser.storage.local.set({ touchBar: 'on' }));
await d.page.waitForTimeout(100);
let ds = await dstate();
c.ok(ds.shown && new Set(ds.tops).size === 1, 'Always show puts them on a wide screen in a single row', ds);
// AltGr: on Windows it arrives as Control+Alt and types characters, so it is never the screen reader key.
// The test tool cannot press AltGr, so the events are made here and handed to Anuvak directly. A page cannot do that.
const key = (init) => d.page.evaluate((i) => { const K = globalThis.__anuvak.keys; K.down(new KeyboardEvent('keydown', Object.assign({ bubbles: true, cancelable: true }, i))); K.up(new KeyboardEvent('keyup', Object.assign({ bubbles: true }, i))); }, init);
await d.take();
await key({ key: 't', code: 'KeyT', ctrlKey: true, altKey: true });
c.has((await d.take()).join(' | '), 'Touch test page', 'Control+Alt+T reads the page title');
await key({ key: 'þ', code: 'KeyT', ctrlKey: true, altKey: true, modifierAltGraph: true });
c.eq((await d.take()).join(' | '), '', 'AltGr with the same key is left to the page');
c.eq(d.errors.join(' / '), '', 'no script errors on the computer page');
await d.page.close();

// ---------- 11. a phone that holds speech back until the first tap ----------
// A stand-in for the speech engine of a phone browser: phrases sent before the first tap are swallowed
// without any event. The first phrase sent from inside a tap opens the engine for good.
const ENGINE = `(() => {
  let open = false, inTap = false;
  const mark = (e) => { if (!e.isTrusted) return; inTap = true; setTimeout(() => { inTap = false; }, 0); };
  for (const type of ['touchend', 'pointerup', 'click', 'keydown']) window.addEventListener(type, mark, true);
  window.__engine = { asked: [], spoken: [] };
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.volume = 1; this.rate = 1; this.pitch = 1; } };
  const synth = {
    speaking: false, pending: false, paused: false,
    getVoices: () => [{ name: 'Phone voice', lang: 'en-US', default: true, localService: true }],
    addEventListener() {}, removeEventListener() {}, cancel() {}, pause() {}, resume() {},
    speak(u) {
      window.__engine.asked.push({ text: u.text, inTap, volume: u.volume });
      if (inTap) open = true;
      if (!open) return;
      window.__engine.spoken.push(u.text);
      setTimeout(() => { if (u.onstart) u.onstart({}); setTimeout(() => { if (u.onend) u.onend({}); }, 5); }, 2);
    }
  };
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, get: () => synth });
  window.__anuvakNoTts = true;
})();`;
const engine = (pg) => pg.evaluate(() => ({ asked: window.__engine.asked.slice(), spoken: window.__engine.spoken.slice(), note: globalThis.__anuvak.speech.silentNote(), noVoice: globalThis.__anuvak.speech.noVoice, backend: globalThis.__anuvak.speech.backend }));
// 11a. a tap soon after the page opens: the phrases that never started are spoken again from inside the tap
let ph = await openFixture(browser, 'touch.html', { touchBar: barSetting }, { context: phoneCtx, init: ENGINE });
let e0 = await engine(ph.page);
c.ok(e0.backend === 'page' && e0.asked.length > 0 && e0.spoken.length === 0, 'before the first tap the phone swallows what Anuvak says', e0);
p = await ph.page.evaluate(() => { const r = document.querySelector('h1').getBoundingClientRect(); return { x: r.x + 20, y: r.y + r.height / 2 }; });
await ph.page.touchscreen.tap(p.x, p.y);
await ph.page.waitForTimeout(250);
let e1 = await engine(ph.page);
c.ok(e1.spoken.join(' ').includes('Touch test page') && e1.asked.some((a) => a.inTap), 'the first tap opens speech, and what was held back is spoken', e1);
await ph.page.evaluate(() => globalThis.__anuvak.reader.reportLocation());
await ph.page.waitForTimeout(150);
let e2 = await engine(ph.page);
c.ok(e2.spoken.length > e1.spoken.length && !e2.noVoice, 'after that Anuvak speaks without a tap', { before: e1.spoken.length, after: e2.spoken.length });
c.eq(ph.errors.join(' / '), '', 'no script errors with the phone speech engine');
await ph.page.close();
// 11b. no tap for a while: Anuvak says why it is silent, then the first tap opens speech
ph = await openFixture(browser, 'touch.html', { touchBar: barSetting }, { context: phoneCtx, init: ENGINE });
await ph.page.waitForTimeout(4300);
e0 = await engine(ph.page);
c.ok(e0.noVoice && /tap the page/.test(e0.note) && e0.spoken.length === 0, 'with no tap, Anuvak shows its words and says that a tap starts speech', e0);
const nextPoint = await ph.page.evaluate(() => { const r = globalThis.__anuvak.touch.bar.querySelector('#next').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
await ph.page.touchscreen.tap(nextPoint.x, nextPoint.y);
await ph.page.waitForTimeout(250);
e1 = await engine(ph.page);
c.ok(!e1.noVoice && e1.asked.some((a) => a.inTap) && e1.spoken.length > 0, 'the first tap, here on Next, opens speech', e1);
c.ok(e1.spoken.join(' ').includes('First paragraph'), 'and the line that Next moved to is spoken aloud', e1.spoken);
c.eq(ph.errors.join(' / '), '', 'no script errors after waiting for the tap');

await browser.close();
process.exit(c.done('touch controls') ? 1 : 0);
