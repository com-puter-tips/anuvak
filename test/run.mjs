// Key-driven tests of the screen reader against test/fixtures/page.html.
// Each step presses real keys in Chromium and checks what the reader asked the speech engine to say.
import { chromium, openFixture, makeChecker, here, root, contentFiles, launchEngine, engineName } from './harness.mjs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const browser = await launchEngine();
const c = makeChecker();
const steps = async (t, list) => { for (const [key, want, label] of list) c.eq(await t.press(key), want, label || key); };

// ---------- reading, context and single letter navigation ----------
let t = await openFixture(browser, 'page.html');
c.has((await t.page.evaluate(() => window.__spoken.slice())).join(' | '), 'Anuvak test page', 'page title is announced on load');
const lines = await t.lines();
c.ok(!lines.some((l) => /Invisible to assistive|Display none|Secret details|Panel text/.test(l)), 'hidden content stays out of the buffer', lines);
await steps(t, [
  ['ArrowDown', 'banner landmark, Site banner', 'down arrow enters the banner'],
  ['ArrowDown', 'Primary navigation landmark, list with 2 items, bullet link Home', 'landmark, list and link context'],
  ['ArrowDown', 'bullet link current page Products', 'aria-current on a link'],
  ['ArrowDown', 'out of list, main landmark, heading level 1 Welcome to the test page', 'leaving a list and entering main'],
  ['Control+Home', 'link Skip to content', 'control home'],
  ['ArrowRight', 'k', 'next character'],
  ['Control+ArrowRight', 'to', 'next word'],
  ['End', 't', 'end of line'],
  ['Home', 'S', 'start of line'],
  ['h', 'main landmark, heading level 1 Welcome to the test page', 'h'],
  ['h', 'heading level 2 Lists', 'h again'],
  ['Shift+h', 'heading level 1 Welcome to the test page', 'shift h'],
  ['2', 'heading level 2 Lists', 'heading level key'],
  ['3', 'no next heading at level 3', 'missing heading level'],
  ['Shift+k', 'link documentation link', 'shift k'],
  ['ArrowRight', 'o', 'character inside the link'],
  ['l', 'list with 2 items, bullet Apples', 'l'],
  ['i', 'bullet Pears', 'i'],
  ['l', 'out of list, list with 2 items, 1. First step', 'ordered list numbering'],
  ['Comma', 'out of list, heading level 2 Data table', 'comma leaves the container'],
  ['t', 'Prices table with 3 rows and 3 columns, Prices', 't'],
  ['ArrowDown', 'row 1, column 1, Item', 'table coordinates'],
  ['Control+Alt+ArrowRight', 'column 2, Price', 'next column'],
  ['Control+Alt+ArrowDown', 'Widget row 2, $5', 'next row with row header'],
  ['Control+Alt+ArrowDown', 'Gadget row 3, $9', 'next row'],
  ['Control+Alt+ArrowRight', 'Stock column 3, blank', 'empty cell with column header'],
  ['Control+Alt+ArrowRight', 'edge of table', 'table edge'],
  ['Control+Alt+Home', 'Item column 1, Gadget', 'first column'],
  ['Control+Alt+PageUp', 'row 1, Item', 'first row'],
  ['Insert+Control+Alt+ArrowLeft', 'row 1, Item, Price, Stock', 'read row'],
  ['g', 'out of table, graphic A red square', 'g'],
  ['q', 'block quote, Quoted words here.', 'q'],
  ['s', 'out of block quote, separator', 's'],
  ['m', 'frame Embedded frame', 'm'],
  ['d', 'content info landmark, Footer text', 'd'],
  ['ArrowDown', 'bottom', 'bottom edge']
]);
c.eq((await t.page.evaluate(() => window.__langs.slice())).includes('fr'), false, 'no french yet');
await t.press('Shift+m');
await t.press('ArrowUp');
c.eq((await t.page.evaluate(() => window.__langs.slice(-1)[0])), 'fr', 'language of the text is passed to the speech engine');
await t.page.close();

// ---------- forms, focus mode, widgets, live regions ----------
t = await openFixture(browser, 'page.html');
await steps(t, [
  ['f', 'main landmark, Sign up form landmark, edit required Full name blank', 'f'],
  ['Enter', 'focus mode | Full name edit required blank', 'enter on an edit field switches to focus mode']
]);
c.eq(await t.mode(), 'focus', 'mode is focus');
await t.page.keyboard.type('Hi');
c.eq((await t.take()).join(' | '), 'H | i', 'typed characters are echoed');
c.eq(await t.page.evaluate(() => document.getElementById('name').value), 'Hi', 'typing reaches the field in focus mode');
await steps(t, [
  ['ArrowLeft', 'i', 'caret movement reads the character'],
  ['Backspace', 'H', 'backspace reads the deleted character'],
  ['Escape', 'browse mode', 'escape returns to browse mode'],
  ['x', 'check box not checked Subscribe to news', 'x'],
  ['Space', 'checked', 'space toggles the check box'],
  ['r', 'Plan grouping, radio button checked Basic 1 of 2', 'r with group and position'],
  ['c', 'combo box Color Green', 'c'],
  ['Enter', 'focus mode | Color combo box Green', 'enter on a combo box'],
  ['ArrowDown', 'Blue, 3 of 3', 'changing a select reads the new value'],
  ['Escape', 'browse mode', 'escape'],
  ['e', 'edit multi line Notes line one line two', 'e'],
  ['b', 'button Send form', 'b'],
  ['b', 'button collapsed Details', 'button with aria-expanded'],
  ['Enter', 'expanded', 'state change is announced'],
  ['ArrowDown', 'Panel text is now visible', 'revealed content is in the buffer'],
  ['b', 'button Save', 'next button']
]);
c.eq(await t.page.evaluate(() => document.getElementById('name').value), 'i', 'letters typed in browse mode never reach the field');
await t.page.keyboard.press('Enter');
await t.page.waitForTimeout(300);
c.has((await t.take()).join(' | '), 'Saved successfully', 'live region update is spoken');
await steps(t, [
  ['Shift+Tab', 'focus mode | Views tab control, Week tab 2 of 2', 'shift tab announces the tab and switches to focus mode'],
  ['Tab', 'browse mode | Save button', 'tab to a button returns to browse mode'],
  ['Insert+Tab', 'Save button', 'report focus'],
  ['Insert+Space', 'focus mode', 'manual focus mode'],
  ['Insert+Space', 'browse mode', 'manual browse mode'],
  ['Shift+b', 'button expanded Details', 'previous button keeps its new state']
]);
await t.page.close();

// ---------- dialogs, find, selection, help, settings ----------
t = await openFixture(browser, 'page.html');
await steps(t, [
  ['Insert+F7', 'Elements list, Links, 4 items, Skip to content, 1 of 4', 'elements list opens'],
  ['ArrowDown', 'Home, 2 of 4', 'elements list selection'],
  ['Tab', 'Headings, 5 items, Welcome to the test page, level 1, 1 of 5', 'elements list types'],
  ['ArrowDown', 'Lists, level 2, 2 of 5', 'headings list'],
  ['Enter', 'main landmark, heading level 2 Lists', 'enter moves to the element'],
  ['Control+Alt+u', 'Elements list, Links, 4 items, Skip to content, 1 of 4', 'chord modifier opens the list'],
  ['Escape', 'closed', 'escape closes the list']
]);
await t.press('Insert+Control+f');
await t.page.keyboard.type('step');
await t.take();
await steps(t, [
  ['Enter', 'list with 2 items, 1. First step', 'find moves to the match'],
  ['Insert+F3', '2. Second step', 'find next'],
  ['Insert+Shift+F3', '1. First step', 'find previous'],
  ['Shift+ArrowRight', 's, selected', 'select a character'],
  ['Shift+ArrowLeft', 's, unselected', 'unselect a character'],
  ['Insert+1', 'input help on. Press any key to hear its command. Press Escape to finish.', 'input help'],
  ['k', 'k, Next link', 'input help describes a key'],
  ['Escape', 'input help off', 'input help off'],
  ['Insert+Control+ArrowUp', 'rate 110 percent', 'settings ring raises the rate'],
  ['Insert+Control+ArrowRight', 'pitch 100 percent', 'settings ring next setting'],
  ['Insert+p', 'punctuation most', 'punctuation level'],
  ['Insert+t', 'Anuvak test page', 'title'],
  ['Insert+w', 'line 10 of 42, 24 percent, character 10', 'location']
]);
c.eq(await t.page.evaluate(() => globalThis.__anuvak.settings.rate), 1.1, 'rate setting was saved');
await t.page.close();

// ---------- say all and reading on load ----------
t = await openFixture(browser, 'page.html', { autoSayAll: true });
await t.page.waitForTimeout(1500);
const all = await t.page.evaluate(() => window.__spoken.slice());
c.eq(all[0], 'Anuvak test page', 'load starts with the title');
c.has(all.join(' | '), 'This paragraph has a link documentation link in the middle and some more words after it.', 'say all reads paragraphs with links inline');
c.has(all[all.length - 2] || '', 'Footer text', 'say all reaches the end of the page');
c.eq(all[all.length - 1], 'bottom', 'say all reports the bottom');
await t.page.close();

// ---------- mouse click moves the cursor, braille ----------
t = await openFixture(browser, 'page.html');
await t.page.click('h2#two');
c.eq(await t.press('ArrowDown'), 'Prices table with 3 rows and 3 columns, Prices', 'reading continues from the clicked place');
c.eq(await t.page.evaluate(() => globalThis.__anuvak.speech.braille('Ab 12')), '⠠⠁⠃⠀⠼⠁⠃', 'uncontracted braille');
c.eq(t.errors.length, 0, 'no page errors');
await t.page.close();

// ---------- a browser with no speech engine (the Web Speech API can be switched off) ----------
{
  const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
  await page.addInitScript(() => { window.__anuvakNoTts = true; window.__anuvakPreset = { autoSayAll: false }; Object.defineProperty(window, 'speechSynthesis', { get: () => undefined, configurable: true }); });
  await page.addInitScript({ path: join(here, 'mock-api.js') });
  await page.goto(pathToFileURL(join(here, 'fixtures', 'page.html')).href);
  for (const f of contentFiles) await page.addScriptTag({ path: join(root, 'src', f) });
  await page.waitForFunction(() => globalThis.__anuvak && globalThis.__anuvak.ready);
  await page.waitForTimeout(500);
  c.eq(await page.evaluate(() => globalThis.__anuvak.speech.noVoice), true, 'a missing speech engine is detected');
  const before = await page.evaluate(() => globalThis.__anuvak.reader.line);
  await page.evaluate(() => globalThis.__anuvak.reader.sayAll());
  await page.waitForTimeout(2500);
  const after = await page.evaluate(() => { const R = globalThis.__anuvak.reader, at = R.line; R.stopSayAll(); return at; });
  c.ok(after > before, 'say all keeps moving without a speech engine', [before, after]);
  await page.close();
}

// ---------- a speech engine that is present and says nothing ----------
// Firefox and Chrome on Linux have a speech API even when no voice is installed. Firefox then sends no event
// at all, Chrome sends an error for every phrase. Some browsers hold speech back until the first key press.
{
  const open = async (init, arg) => {
    const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
    await page.addInitScript(init, arg);
    await page.addInitScript({ path: join(here, 'mock-api.js') });
    await page.goto(pathToFileURL(join(here, 'fixtures', 'page.html')).href);
    for (const f of contentFiles) await page.addScriptTag({ path: join(root, 'src', f) });
    await page.waitForFunction(() => globalThis.__anuvak && globalThis.__anuvak.ready);
    return page;
  };
  const viewer = (page) => page.evaluate(() => globalThis.__anuvak.ui.root.textContent);
  const moves = async (page) => {
    const before = await page.evaluate(() => globalThis.__anuvak.reader.line);
    await page.evaluate(() => globalThis.__anuvak.reader.sayAll());
    await page.waitForTimeout(2500);
    return [before, await page.evaluate(() => { const R = globalThis.__anuvak.reader, at = R.line; R.stopSayAll(); return at; })];
  };
  // a stand-in for the Web Speech API: 'silent' sends no events, 'blocked' refuses, 'ok' speaks
  const fakeSynth = (mode) => {
    window.__anuvakNoTts = true; window.__anuvakPreset = { autoSayAll: false }; window.__synthMode = mode.mode; window.__voices = mode.voices;
    const fake = {
      speaking: false, paused: false, pending: false, sent: [],
      getVoices: () => window.__voices, cancel() { this.pending = false; }, pause() {}, resume() {}, addEventListener() {},
      speak(u) {
        this.sent.push(u.text); this.pending = true;
        if (window.__synthMode === 'ok') setTimeout(() => { if (u.onstart) u.onstart({}); setTimeout(() => { if (u.onend) u.onend({}); }, 5); }, 5);
        if (window.__synthMode === 'blocked') setTimeout(() => { if (u.onerror) u.onerror({ error: 'not-allowed' }); }, 5);
      }
    };
    window.__fakeSynth = fake;
    Object.defineProperty(window, 'speechSynthesis', { get: () => fake, configurable: true });
  };

  // Firefox on Linux without Speech Dispatcher
  let page = await open(fakeSynth, { mode: 'silent', voices: [] });
  await page.waitForTimeout(800);
  c.eq(await page.evaluate(() => globalThis.__anuvak.speech.noVoice), false, 'a slow speech engine is given time before it is called silent');
  await page.waitForTimeout(2400);
  c.eq(await page.evaluate(() => globalThis.__anuvak.speech.noVoice), true, 'a speech engine that sends no events is detected');
  c.has(await viewer(page), 'No voice is installed', 'the speech viewer says why there is no sound');
  let m = await moves(page);
  c.ok(m[1] > m[0], 'say all keeps moving when the engine has no voice', m);
  await page.evaluate(() => { window.__voices = [{ name: 'Late voice', lang: 'en-US' }]; window.__synthMode = 'ok'; });
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(300);
  c.eq(await page.evaluate(() => globalThis.__anuvak.speech.noVoice), false, 'speech comes back when a voice appears later');
  await page.close();

  // speech held back until the first key press
  page = await open(fakeSynth, { mode: 'blocked', voices: [{ name: 'Test voice', lang: 'en-US' }] });
  await page.waitForTimeout(700);
  c.eq(await page.evaluate(() => globalThis.__anuvak.speech.noVoice), true, 'speech that the browser holds back is detected');
  c.has(await viewer(page), 'Press a key, or click or tap the page', 'the user is told how to start speech');
  await page.evaluate(() => { window.__synthMode = 'ok'; window.__fakeSynth.sent.length = 0; });
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(300);
  c.eq(await page.evaluate(() => globalThis.__anuvak.speech.noVoice), false, 'the first key press starts speech again');
  c.ok(await page.evaluate(() => window.__fakeSynth.sent.length > 0), 'after the key press phrases go to the speech engine');
  await page.close();

  // Chrome on Linux without a voice: the browser speech API answers every phrase with an error
  page = await open(() => { window.__anuvakTtsError = true; window.__anuvakPreset = { autoSayAll: false }; });
  await page.waitForTimeout(700);
  c.eq(await page.evaluate(() => globalThis.__anuvak.speech.noVoice), true, 'a browser speech API without voices is detected');
  c.has(await viewer(page), 'No voice is installed', 'the speech viewer says why there is no sound with the browser speech API');
  m = await moves(page);
  c.ok(m[1] > m[0], 'say all keeps moving when the browser speech API refuses every phrase', m);
  await page.close();

  // ----- a browser that hides modifier keys from pages (resist fingerprinting in Tor Browser and others) -----
  // No key events for Control, Shift and Alt, and Alt is never reported for letters and digits.
  const texts = (page) => page.evaluate(() => window.__spoken.slice());
  page = await open(() => {
    window.__anuvakPreset = { autoSayAll: false };
    const mods = ['Control', 'Shift', 'Alt', 'Meta', 'AltGraph'];
    for (const type of ['keydown', 'keyup']) {
      window.addEventListener(type, (e) => {
        if (mods.includes(e.key)) { e.stopImmediatePropagation(); return; }
        if (e.key.length === 1) Object.defineProperty(e, 'altKey', { value: false });
      }, true);
    }
  });
  await page.waitForTimeout(900);   // let the announcement of the page itself finish
  let n = (await texts(page)).length;
  await page.keyboard.press('Control+Alt+KeyT');
  await page.waitForTimeout(200);
  c.ok(!(await texts(page)).slice(n).join(' ').includes('Anuvak test page'), 'with Alt hidden, Control+Alt+T cannot be recognized', (await texts(page)).slice(n));
  c.eq(await page.evaluate(() => globalThis.__anuvak.keys.hiddenModifiers), false, 'one odd key press is not taken as proof that modifier keys are hidden');
  await page.waitForTimeout(1600);
  await page.keyboard.press('Control+Alt+KeyT');
  await page.waitForTimeout(300);
  c.eq(await page.evaluate(() => globalThis.__anuvak.keys.hiddenModifiers), true, 'hidden modifier keys are noticed on the second try');
  c.has((await texts(page)).slice(n).join(' '), 'hides the Alt key from web pages', 'the user is told that Control+Alt cannot work here');
  c.has((await texts(page)).slice(n).join(' '), 'press Control plus Semicolon and then the command key', 'and is told which key to use');
  n = (await texts(page)).length;
  await page.keyboard.press('Control+Semicolon');
  await page.keyboard.press('KeyT');
  await page.waitForTimeout(200);
  c.has((await texts(page)).slice(n).join(' '), 'Anuvak test page', 'Control+Semicolon then T reads the title where Alt is hidden');
  n = (await texts(page)).length;
  await page.keyboard.press('KeyT');
  await page.waitForTimeout(200);
  c.ok(!(await texts(page)).slice(n).join(' ').includes('Anuvak test page'), 'the prefix applies to one key press only', (await texts(page)).slice(n));
  await page.close();

  // in an ordinary browser the same key presses raise no alarm, and the prefix works there too
  page = await open(() => { window.__anuvakPreset = { autoSayAll: false }; });
  await page.waitForTimeout(900);
  await page.keyboard.press('Control+Alt+KeyT');
  await page.waitForTimeout(1600);
  n = (await texts(page)).length;
  await page.keyboard.press('Control+Alt+KeyT');
  await page.waitForTimeout(200);
  c.eq(await page.evaluate(() => globalThis.__anuvak.keys.hiddenModifiers), false, 'a browser that shows its modifier keys is not flagged');
  c.has((await texts(page)).slice(n).join(' '), 'Anuvak test page', 'Control+Alt+T reads the title in an ordinary browser');
  n = (await texts(page)).length;
  await page.keyboard.press('Control+Semicolon');
  await page.keyboard.press('KeyX');
  await page.waitForTimeout(200);
  c.has((await texts(page)).slice(n).join(' '), 'no command on screen reader key x', 'a key without a command is named after the prefix');
  await page.close();

  // an error while voices exist is one failed phrase, not a silent browser
  page = await open(() => { window.__anuvakTtsError = true; window.__anuvakVoices = [{ name: 'Test voice', lang: 'en-US' }]; window.__anuvakPreset = { autoSayAll: false }; });
  await page.waitForTimeout(700);
  c.eq(await page.evaluate(() => globalThis.__anuvak.speech.noVoice), false, 'one failed phrase does not switch speech off when voices exist');
  await page.close();
}

// ---------- passwords are never spoken ----------
t = await openFixture(browser, 'page.html');
await t.page.evaluate(() => { const i = document.createElement('input'); i.type = 'password'; i.id = 'pw'; i.setAttribute('aria-label', 'Secret'); document.body.appendChild(i); i.focus(); });
await t.take();
await t.page.keyboard.type('hunter2');
const typed = await t.take();
c.ok(typed.length >= 7 && typed.every((p) => !/[hunter2]/i.test(p.replace(/star/gi, ''))), 'typed password characters are masked', typed);
c.eq(await t.page.evaluate(() => globalThis.__anuvak.a11y.value(document.getElementById('pw'), 'textbox')), '7 characters', 'a password value is reported only as a length');
await t.page.close();

// Access keys of the page that clash with the screen reader key are set aside while Anuvak is on. A browser acts on an
// access key before a script sees the key press, so a command with the same keys would otherwise open a link of the page.
{
  const attrs = (t) => t.page.evaluate(() => ['talk', 'edit', 'odd'].map((id) => { const e = document.getElementById(id); return (e.getAttribute('accesskey') || '-') + '/' + (globalThis.__anuvak.keys.keptAccessKey(e) || '-'); }).join(' '));
  const hash = (t) => t.page.evaluate(() => location.hash || '-');
  // Presses Alt+Shift+letter the way a keyboard does. Chromium acts on an access key when the character arrives, and
  // Playwright sends no character while Alt is down, so there the key events go through the DevTools protocol.
  const altShift = async (t, letter) => {
    if (engineName !== 'chromium') { await t.page.keyboard.press('Alt+Shift+' + letter); return; }
    const cdp = await t.page.context().newCDPSession(t.page), send = (o) => cdp.send('Input.dispatchKeyEvent', o);
    const up = letter.toUpperCase(), key = { modifiers: 9, key: up, code: 'Key' + up, windowsVirtualKeyCode: up.charCodeAt(0) };
    await send({ type: 'rawKeyDown', modifiers: 1, key: 'Alt', code: 'AltLeft', windowsVirtualKeyCode: 18, location: 1 });
    await send({ type: 'rawKeyDown', modifiers: 9, key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16, location: 1 });
    await send(Object.assign({ type: 'keyDown', text: up, unmodifiedText: up }, key));
    await send(Object.assign({ type: 'keyUp' }, key));
    await send({ type: 'keyUp', modifiers: 1, key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16, location: 1 });
    await send({ type: 'keyUp', modifiers: 0, key: 'Alt', code: 'AltLeft', windowsVirtualKeyCode: 18, location: 1 });
    await cdp.detach();
  };
  const withKey = engineName === 'firefox' ? 'Alt+Shift+' : 'Alt+';

  // The browser itself: with Anuvak switched off, Alt+Shift+T follows the link that has the access key T.
  let t = await openFixture(browser, 'accesskey.html', { enabled: false });
  await altShift(t, 't'); await t.page.waitForTimeout(250);
  // The WebKit build that Playwright ships does not act on access keys from its keyboard, so this cannot be seen there.
  if (engineName !== 'webkit') c.eq(await hash(t), '#talk-opened', 'without Anuvak the browser follows the access key of the page, so the test can see it happen');
  else console.log('SKIP  on WebKit: the browser following an access key cannot be observed in this build');
  await t.page.close();

  // Screen reader key Alt+Shift on this kind of computer: the browser uses the same keys for access keys.
  t = await openFixture(browser, 'accesskey.html', { chord: 'altshift' });
  c.eq(await attrs(t), '-/t -/V \u00f8/-', 'access keys that a command uses are set aside while the screen reader key clashes with them, and others stay');
  await altShift(t, 't'); await t.page.waitForTimeout(250);
  c.eq(await hash(t), '-', 'the screen reader key with T no longer follows the link of the page');
  c.ok((await t.take()).join(' | ').includes('Access key test page'), 'and it runs the command of Anuvak instead: the page title is read');
  // A second pass changes nothing, so the page is not kept busy.
  await t.page.evaluate(() => {
    window.__akChanges = 0;
    new MutationObserver((list) => { window.__akChanges += list.length; }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['accesskey'] });
    const p = document.createElement('p'); p.textContent = 'Added later.'; document.body.appendChild(p);
  });
  await t.page.waitForTimeout(900);
  c.eq(await t.page.evaluate(() => [globalThis.__anuvak.keys.accessKeys(), globalThis.__anuvak.keys.accessKeys(), window.__akChanges].join(' ')), '2 2 0', 'a later pass counts the same two access keys and changes nothing on the page');
  await t.page.focus('#odd');
  c.ok((await t.take()).join(' | ').includes('shortcut ' + withKey.split('+').join(' plus ') + '\u00f8'), 'an access key that stays is announced with the keys this browser wants: ' + withKey + 'key');
  await t.page.focus('#talk');
  c.ok(!(await t.take()).join(' | ').includes('shortcut'), 'an access key that is set aside is not announced as a shortcut');
  await t.page.evaluate(() => { const a = document.createElement('a'); a.id = 'late'; a.href = '#late'; a.setAttribute('accesskey', 'f'); a.textContent = 'Late link'; document.body.appendChild(a); });
  await t.page.waitForTimeout(700);
  c.eq(await t.page.evaluate(() => document.getElementById('late').getAttribute('accesskey')), null, 'an access key that the page adds later is set aside too');
  // The page gives a link another access key after its first one was set aside: the new one is the page's to keep.
  await t.page.evaluate(() => document.getElementById('edit').setAttribute('accesskey', '\u00f8'));
  await t.page.waitForTimeout(700);
  c.eq(await attrs(t), '-/t \u00f8/- \u00f8/-', 'an access key that the page sets afterwards is not overwritten by the one that was set aside');
  await t.page.evaluate(() => document.getElementById('edit').setAttribute('accesskey', 'V'));
  await t.page.waitForTimeout(700);
  await t.page.evaluate(() => globalThis.__anuvak.saveSetting('chord', 'ctrlalt'));
  await t.page.waitForTimeout(400);
  c.eq(await attrs(t), 't/- V/- \u00f8/-', 'with a screen reader key that does not clash, the page gets its access keys back');
  await t.page.evaluate(() => globalThis.__anuvak.saveSetting('chord', 'altshift'));
  await t.page.waitForTimeout(400);
  c.eq(await attrs(t), '-/t -/V \u00f8/-', 'and they are set aside again when the clash returns');
  await t.page.evaluate(() => globalThis.__anuvak.saveSetting('enabled', false));
  await t.page.waitForTimeout(400);
  c.eq(await attrs(t), 't/- V/- \u00f8/-', 'switching Anuvak off gives the page its access keys back');
  await altShift(t, 't'); await t.page.waitForTimeout(250);
  if (engineName !== 'webkit') c.eq(await hash(t), '#talk-opened', 'and the browser follows the access key of the page again');
  c.eq(t.errors.length, 0, 'access keys: no script errors', t.errors);
  await t.page.close();

  // An extension that is reloaded or removed leaves its script behind: the page gets its access keys back.
  t = await openFixture(browser, 'accesskey.html', { chord: 'altshift' });
  await t.page.evaluate(() => globalThis.__anuvak.emit('dead'));
  c.eq(await attrs(t), 't/- V/- \u00f8/-', 'a script that lost its extension gives the access keys back');
  await t.page.close();

  // On a Mac the browsers use Control+Option for access keys, which is the default screen reader key.
  t = await openFixture(browser, 'accesskey.html', {}, { init: { content: "Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' });" } });
  c.eq(await attrs(t), '-/t -/V \u00f8/-', 'on a Mac the default screen reader key clashes, and the access keys are set aside');
  await t.page.focus('#odd');
  c.ok((await t.take()).join(' | ').includes('shortcut Control plus Option plus \u00f8'), 'on a Mac an access key that stays is announced with Control+Option');
  await t.page.close();
  t = await openFixture(browser, 'accesskey.html', {});
  c.eq(await attrs(t), 't/- V/- \u00f8/-', 'elsewhere the default screen reader key does not clash, and the page keeps its access keys');
  await t.page.close();
}

// A script of a web page can make key events of its own. Anuvak must not act on them.
{
  const t = await openFixture(browser, 'accesskey.html', {});
  await t.take();
  const faked = await t.page.evaluate(async () => {
    const out = [];
    for (const [key, code, mods] of [['h', 'KeyH', {}], ['t', 'KeyT', { ctrlKey: true, altKey: true }], ['Insert', 'Insert', {}], ['ArrowDown', 'ArrowDown', {}]]) {
      const o = Object.assign({ key, code, bubbles: true, cancelable: true }, mods), d = new KeyboardEvent('keydown', o);
      document.body.dispatchEvent(d);
      document.body.dispatchEvent(new KeyboardEvent('keyup', o));
      out.push(d.defaultPrevented);
    }
    await new Promise((res) => setTimeout(res, 400));
    return out.join(' ');
  });
  c.eq(faked, 'false false false false', 'key events that a page script makes are left alone');
  c.eq((await t.take()).join(' | '), '', 'and nothing is spoken for them');
  c.has(await t.press('Insert+t'), 'Access key test page', 'a real key press still runs its command');
  await t.page.close();
}

await browser.close();
process.exit(c.done('screen reader') ? 1 : 0);
