// Checks taken point by point from two public write-ups on how to build a browser screen reader:
// filter hidden content, compute roles, names and states, navigate by keys, speak with controls,
// cope with shadow DOM, live regions and modal dialogs, and offer custom keys and a pronunciation dictionary.
import { chromium, openFixture, makeChecker, launchEngine } from './harness.mjs';

const browser = await launchEngine();
const c = makeChecker();
const t = await openFixture(browser, 'guide.html', { earcons: true });
const page = t.page;
const set = (obj) => page.evaluate((o) => browser.storage.local.set(o), obj);
const lastSpeak = () => page.evaluate(() => { const m = window.__sent.filter((x) => x.t === 'speak'); return m.length ? { interrupt: m[m.length - 1].interrupt, text: m[m.length - 1].items.map((i) => i.text).join(' ') } : null; });

// ---------- 1. only what is visible and exposed is read ----------
let lines = await t.lines(), all = lines.join(' | ');
c.eq(['HiddenAria', 'HiddenDisplay', 'HiddenVis', 'HiddenAttr', 'HiddenInert', 'HiddenDetails', 'HiddenCV'].filter((w) => all.includes(w)).join(','), '', 'aria-hidden, display none, visibility hidden, hidden, inert, closed details and content-visibility are skipped');
c.eq(['Shown one', 'ShownBack', 'ShownSrOnly'].filter((w) => !all.includes(w)).join(','), '', 'visible text, visibility switched back on and visually hidden text are read');

// ---------- 2. roles, names and states ----------
const said = await page.evaluate(() => { const A = globalThis.__anuvak.a11y; return ['b-exp', 'b-press', 'i-inv', 'a-cur', 'b-dis', 'c-mix', 't-sel'].map((id) => { const d = A.describe(document.getElementById(id), {}); return Array.isArray(d) ? d.map((x) => x.text || x).join(' ') : String(d); }); });
c.has(said[0], 'collapsed', 'aria-expanded is announced');
c.has(said[1], 'pressed', 'aria-pressed is announced');
c.has(said[2], 'invalid entry', 'aria-invalid is announced');
c.has(said[3], 'current page', 'aria-current is announced');
c.has(said[4], 'unavailable', 'disabled is announced');
c.has(said[5], 'half checked', 'aria-checked mixed is announced');
c.has(said[6], 'selected', 'aria-selected is announced');
c.has(await t.press('3'), 'heading level 3 Level three', 'number keys jump to headings of that level');
c.has(await t.press('6'), 'Level six', 'heading level 6 key');
c.has(await t.press('Shift+4'), 'Level four', 'Shift and a number goes back to that level');

// ---------- 3. shadow DOM and slots ----------
const sh = lines.filter((l) => /Shadow|Slotted/.test(l)).join(' / ');
c.ok(/ShadowBefore.*SlottedText.*ShadowButton/.test(sh), 'open shadow roots and slotted content are read in display order', sh);

// ---------- 4. language follows the lang attribute ----------
await page.evaluate(() => { const R = globalThis.__anuvak.reader; R.moveToNode(document.querySelector('h2[lang=fr]'), true); });
await t.take();
c.eq(await page.evaluate(() => window.__langs[window.__langs.length - 1]), 'fr', 'text marked lang=fr is sent to the speech engine as French');

// ---------- 5. live regions ----------
await page.evaluate(() => { document.getElementById('polite').textContent = 'Three results'; });
await page.waitForTimeout(350);
let ls = await lastSpeak();
c.ok(ls && /Three results/.test(ls.text) && ls.interrupt === false, 'a polite update is queued behind current speech', ls);
await page.evaluate(() => { document.getElementById('assert').textContent = 'Connection lost'; });
await page.waitForTimeout(350);
ls = await lastSpeak();
c.ok(ls && /Connection lost/.test(ls.text) && ls.interrupt === true, 'an assertive update interrupts', ls);
await page.evaluate(() => { document.getElementById('score').textContent = '2'; });
await page.waitForTimeout(350);
c.has((await lastSpeak()).text, 'Score: 2', 'an atomic region is read whole');
await t.take();
await page.evaluate(() => { document.getElementById('busy').textContent = 'Loading rows'; document.getElementById('off').textContent = 'Ticker text'; });
await page.waitForTimeout(350);
c.eq((await t.take()).join(' | '), '', 'aria-busy and aria-live off regions stay silent');
await page.evaluate(() => { const d = document.createElement('div'); d.setAttribute('role', 'alert'); d.textContent = 'Session expired'; document.querySelector('main').appendChild(d); });
await page.waitForTimeout(350);
ls = await lastSpeak();
c.ok(ls && /Session expired/.test(ls.text) && ls.interrupt === true, 'an alert added to the page is announced at once', ls);

// ---------- 6. modal dialogs hide the rest of the page ----------
await page.evaluate(() => globalThis.__anuvak.reader.moveToNode(document.getElementById('open'), false));
await t.take();
c.has(await t.press('Enter'), 'dialog', 'Enter activates the button under the cursor and the dialog is announced');
all = (await t.lines()).join(' | ');
c.ok(all.includes('InsideDialog') && !all.includes('AfterDialogs') && !all.includes('Checklist'), 'while a modal dialog is open only the dialog can be read', all.slice(0, 200));
await page.evaluate(() => { document.getElementById('dlg').close(); document.getElementById('amodal').hidden = false; });
await page.waitForTimeout(250);
all = (await t.lines()).join(' | ');
c.ok(all.includes('InsideCustom') && !all.includes('AfterDialogs'), 'a visible aria-modal dialog hides the rest of the page too', all.slice(0, 200));
await page.evaluate(() => { document.getElementById('amodal').hidden = true; });
await page.waitForTimeout(250);
c.has((await t.lines()).join(' | '), 'AfterDialogs', 'closing the dialog brings the page back');

// ---------- 7. pronunciation dictionary ----------
await set({ dictionary: '# test rules\nWCAG = wuh kag\n/(\\d+)px/ = $1 pixels\nbroken rule without equals' });
await page.evaluate(() => globalThis.__anuvak.reader.moveToNode(document.getElementById('dict'), true));
c.has((await t.take()).join(' | '), 'wuh kag and 12 pixels sizes', 'dictionary rules change what is spoken, plain and regular expression');
c.eq(await page.evaluate(() => { const r = globalThis.__anuvak.speech.parseDictionary('a = b\n/[/ = x\nnothing'); return r.rules.length + ' rules, ' + r.errors.length + ' errors'; }), '1 rules, 2 errors', 'bad dictionary lines are reported and skipped');
await set({ dictionary: '' });

// ---------- 8. custom keys ----------
await set({ customKeys: { next_h: 'j', prev_h: 'shift+j' } });
await page.evaluate(() => globalThis.__anuvak.reader.moveToNode(document.querySelector('h1'), false));
await t.take();
c.has(await t.press('j'), 'heading level 2 Hidden content', 'a command moved to another key works on the new key');
c.eq(await t.press('h'), '', 'the old key no longer runs the command');
c.has(await t.press('Shift+j'), 'Checklist', 'the backward twin follows');
await set({ customKeys: {} });
c.has(await t.press('h'), 'heading level 2', 'removing the choice restores the usual key');
await page.evaluate(() => { window.__captured = 'none'; globalThis.__anuvak.keys.capture((spec) => { window.__captured = spec; }); });
await page.keyboard.press('Control+Alt+KeyY');
c.eq(await page.evaluate(() => window.__captured), 'sr+y', 'the options page can learn a new key, including the screen reader modifier');

// ---------- 9. element information for developers ----------
await page.evaluate(() => globalThis.__anuvak.reader.moveToNode(document.getElementById('b-exp'), false));
c.eq(await page.evaluate(() => globalThis.__anuvak.ui.elementInfo()), 'Role: button, name: Menu, states: collapsed', 'the speech viewer shows role, name and states of the current element');
const infoAt = (text) => page.evaluate((want) => {
  const el = [...document.querySelectorAll('main p, main h3')].find((e) => e.textContent.trim() === want);
  globalThis.__anuvak.reader.moveToNode(el.firstChild, false);
  return globalThis.__anuvak.ui.elementInfo();
}, text);
c.eq(await infoAt('AfterDialogs'), 'Role: paragraph, inside: main', 'running text is described as text inside its landmark, not as the landmark');
c.eq(await infoAt('Level three'), 'Role: heading, level 3, name: Level three', 'a heading keeps its own role and name and shows its level');

// ---------- 10. sounds for headings and links, and stopping speech at once ----------
await set({ roleSounds: true });
await page.evaluate(() => { const S = globalThis.__anuvak.speech, orig = S.earcon; window.__tones = []; S.earcon = (n) => { window.__tones.push(n); return orig(n); }; });
await page.evaluate(() => globalThis.__anuvak.reader.moveToNode(document.querySelector('h3'), true));
await page.evaluate(() => globalThis.__anuvak.reader.moveToNode(document.getElementById('a-cur'), true));
c.eq(await page.evaluate(() => window.__tones.filter((n) => n === 'heading' || n === 'link').join(',')), 'heading,link', 'optional sounds mark headings and links');
await page.evaluate(() => { window.__autoEnd = false; const R = globalThis.__anuvak.reader; R.moveToNode(document.querySelector('h1'), false); R.sayAll(); });
await page.waitForTimeout(150);
const t0 = Date.now();
await page.keyboard.press('z');
const stopped = await page.evaluate(() => ({ sayAll: globalThis.__anuvak.reader.sayAllOn, last: window.__sent[window.__sent.length - 1].t }));
c.ok(stopped.sayAll === false && stopped.last === 'stop', 'any key stops speech and say all immediately', stopped);
c.ok(Date.now() - t0 < 1000, 'the stop is sent without delay', Date.now() - t0);

// ---------- 11. a mouse click near the edge of the window still reaches its target ----------
// The clicked line is only partly in view. Anuvak used to scroll it to the middle on mouse down, which
// moved the button from under the pointer, so the click never arrived.
await set({ roleSounds: false });
await page.evaluate(() => { window.__autoEnd = true; const b = document.getElementById('open'); window.scrollTo(0, b.getBoundingClientRect().top + window.scrollY - window.innerHeight + 8); });
await page.waitForTimeout(150);
const spot = await page.evaluate(() => { const r = document.getElementById('open').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 4, scroll: window.scrollY, visible: window.innerHeight - r.top }; });
await page.mouse.click(spot.x, spot.y);
await page.waitForTimeout(250);
const after = await page.evaluate(() => ({ open: document.getElementById('dlg').open, scroll: window.scrollY }));
c.ok(after.open === true, 'a click on a control at the edge of the window is not lost', { spot, after });
await page.evaluate(() => document.getElementById('dlg').close());
c.ok(t.errors.length === 0, 'no script errors', t.errors);

await browser.close();
process.exit(c.done('guide checklist') ? 1 : 0);
