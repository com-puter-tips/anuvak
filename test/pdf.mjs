// Tests of the PDF reader with the Chrome package loaded as a real extension: a tagged PDF over http,
// an untagged PDF from a local file, the Back button, a local folder listing and the audio warning.
import { realChromium as chromium, fixtureChromium, makeChecker, here, root } from './harness.mjs';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const c = makeChecker();
const dir = mkdtempSync(join(tmpdir(), 'anuvak-pdf-'));
mkdirSync(join(dir, 'slides'));
{ // make the PDFs from the fixture page: one with accessibility tags, one without
  const b = await fixtureChromium.launch(), p = await b.newPage();
  await p.goto(pathToFileURL(join(here, 'fixtures', 'page.html')).href);
  writeFileSync(join(dir, 'tagged.pdf'), await p.pdf({ tagged: true, format: 'Letter' }));
  writeFileSync(join(dir, 'slides', 'untagged.pdf'), await p.pdf({ tagged: false, format: 'Letter' }));
  await b.close();
}
const server = createServer((req, res) => {
  let body = null;
  try { body = readFileSync(join(dir, decodeURIComponent(req.url.split('?')[0]))); } catch (e) { body = null; }
  if (!body) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': 'application/pdf' });
  res.end(body);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;
const ext = join(root, 'dist', 'chrome');
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'anuvak-')), {
  channel: 'chromium', headless: true, args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext]
});
const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 15000 });
const id = new URL(sw.url()).host;
const version = (await sw.evaluate(() => navigator.userAgent)).replace(/^.*Chrome\/([\d.]+).*$/, '$1');
await sw.evaluate(() => chrome.storage.local.set({ autoSayAll: false }));
const log = async (page) => { await page.waitForTimeout(300); return sw.evaluate(() => log.slice()); };
const errors = [], warnings = [];
const watch = (page, name) => { page.on('pageerror', (e) => errors.push(name + ': ' + String(e))); page.on('console', (m) => { if (/AudioContext/.test(m.text())) warnings.push(m.text()); }); };

// ---------- tagged PDF over http ----------
const page = await ctx.newPage();
watch(page, 'tagged');
await page.goto(base + '/tagged.pdf').catch(() => {});
await page.waitForURL(/pdf\/viewer\.html/, { timeout: 15000 }).catch(() => {});
c.has(page.url(), `chrome-extension://${id}/pdf/viewer.html?file=`, 'a PDF opens in the Anuvak reader by itself');
await page.waitForFunction(() => /Figures/.test(document.getElementById('facts').textContent), null, { timeout: 30000 }).catch(() => {});
const dom = await page.evaluate(() => ({
  title: document.title,
  h1: Array.from(document.querySelectorAll('#doc h1')).map((e) => e.textContent.trim()),
  h2: document.querySelectorAll('#doc h2').length,
  rows: document.querySelectorAll('#doc table tr').length,
  th: Array.from(document.querySelectorAll('#doc table th')).map((e) => e.textContent.trim()),
  caption: (document.querySelector('#doc table caption') || {}).textContent,
  link: (document.querySelector('#doc a[href^="https://example.com"]') || {}).textContent,
  lists: document.querySelectorAll('#doc ul').length,
  figures: Array.from(document.querySelectorAll('#doc [role=img]')).map((e) => e.getAttribute('aria-label')),
  facts: document.getElementById('facts').textContent,
  pages: document.querySelectorAll('section.page').length,
  lang: document.getElementById('doc').lang
}));
c.eq(dom.title, 'Anuvak test page', 'the PDF title becomes the page title');
c.eq(dom.h1.join('|'), 'Welcome to the test page', 'tagged heading level 1 is kept');
c.ok(dom.h2 >= 4, 'tagged level 2 headings are kept', dom.h2);
c.eq(dom.rows, 3, 'tagged table rows are kept');
c.eq(dom.th.join('|'), 'Item|Price|Stock|Widget|Gadget', 'tagged table headers are kept');
c.eq((dom.link || '').trim(), 'documentation link', 'tagged link keeps its address');
c.ok(dom.lists >= 3, 'tagged lists are kept', dom.lists);
c.ok(dom.figures.includes('A red square'), 'figure alternative text is kept', dom.figures);
c.has(dom.facts, 'Accessibility tags: yes', 'the summary reports that the PDF is tagged');
// What to fix in the document: fixed advice for each fact that failed. No AI is involved while AI help is off.
const fixesOf = (pg) => pg.evaluate(() => ({ shown: !document.getElementById('fixes').hidden, sum: document.getElementById('fixes-sum').textContent, ids: Array.from(document.querySelectorAll('#fixes-list li')).map((li) => li.id),
  tags: (document.getElementById('fix-tags') || {}).textContent || '', facts: document.getElementById('facts').textContent, ai: !document.getElementById('fixes-ai').hidden, note: document.getElementById('fixes-note').textContent }));
await page.waitForFunction(() => !document.getElementById('fixes').hidden, null, { timeout: 30000 }).catch(() => {});
const fixTagged = await fixesOf(page);
c.ok(fixTagged.shown && !fixTagged.ids.includes('fix-tags') && fixTagged.ids.includes('fix-title') === /Document title: missing/.test(fixTagged.facts) && fixTagged.ids.includes('fix-language') === /Language: not set/.test(fixTagged.facts),
  'tagged PDF: what to fix has no advice about tags, and advice about title and language only where they are missing', [fixTagged.sum, fixTagged.ids, fixTagged.facts]);
c.ok((fixTagged.ids.length ? fixTagged.sum === 'What to fix in this document (' + fixTagged.ids.length + ')' : /nothing found by these checks/.test(fixTagged.sum)) && /need a person/.test(fixTagged.note) && fixTagged.ai === false,
  'what to fix: the count matches the list, it says what software cannot see, and no AI button shows while AI help is off', [fixTagged.sum, fixTagged.ai]);
c.eq(dom.lang, 'en', 'document language is carried over');
c.ok(dom.pages >= 2, 'every page is loaded', dom.pages);
let said = await log(page);
c.ok(said.includes('Anuvak test page') && said.some((s) => /^PDF, \d+ pages$/.test(s)), 'the reader announces the PDF', said.slice(-6));
const press = async (key) => { const n = (await log(page)).length; await page.keyboard.press(key); return (await log(page)).slice(n).join(' | '); };
c.eq(await press('h'), 'main landmark, Page 1 region landmark, heading level 1 Welcome to the test page', 'h jumps to the tagged heading');
c.has(await press('t'), 'table with 3 rows and 3 columns', 't jumps to the tagged table');
c.eq(await press('ArrowDown'), 'row 1, column 1, Item', 'table cells are read with coordinates');
c.eq(await press('Control+Alt+ArrowDown'), 'row 2, Widget', 'table navigation works inside the PDF');
c.has(await press('g'), 'graphic A red square', 'g jumps to the figure and reads its alternative text');
await page.waitForFunction(() => !!document.querySelector('.pageimg canvas'), null, { timeout: 15000 }).catch(() => {});
c.ok(await page.evaluate(() => { const cv = document.querySelector('.pageimg canvas'); return !!cv && cv.width > 300; }), 'page images are drawn for sighted readers');

// ---------- Back button must not bounce back into the reader ----------
await page.goBack().catch(() => {});
await page.waitForTimeout(2500);
c.has(page.url(), base + '/tagged.pdf', 'the Back button returns to the original PDF and stays there');
said = await log(page);
c.has(said[said.length - 1] || '', 'Anuvak PDF reader', 'the original view explains how to open the reader');

// ---------- untagged PDF from a local file ----------
const local = await ctx.newPage();
watch(local, 'untagged');
const fileUrl = pathToFileURL(join(dir, 'slides', 'untagged.pdf')).href;
await local.goto(fileUrl).catch(() => {});
await local.waitForURL(/pdf\/viewer\.html/, { timeout: 15000 }).catch(() => {});
await local.waitForFunction(() => /Figures/.test(document.getElementById('facts').textContent), null, { timeout: 30000 }).catch(() => {});
const un = await local.evaluate(() => ({ facts: document.getElementById('facts').textContent, h: Array.from(document.querySelectorAll('#doc h1,#doc h2,#doc h3')).map((e) => e.textContent), text: document.getElementById('doc').textContent }));
await local.waitForFunction(() => !document.getElementById('fixes').hidden, null, { timeout: 30000 }).catch(() => {});
const fixUn = await fixesOf(local);
c.ok(fixUn.ids[0] === 'fix-tags' && /Document structure tags for accessibility/.test(fixUn.tags) && /Universal Accessibility \(PDF\/UA\)/.test(fixUn.tags) && /Do not use Print to PDF/.test(fixUn.tags) && /Autotag document/.test(fixUn.tags) && /Check the result by hand/.test(fixUn.tags),
  'untagged PDF: what to fix starts with adding tags and says how in Word, LibreOffice and Acrobat', fixUn.tags.slice(0, 200));
c.eq(fixUn.sum, 'What to fix in this document (' + fixUn.ids.length + ')', 'untagged PDF: the count of fixes matches the list');
c.has(un.facts, 'Accessibility tags: none', 'the summary reports that the PDF has no tags');
c.ok(un.h.includes('Welcome to the test page'), 'headings are guessed from font size in an untagged PDF', un.h);
c.has(un.text, 'This paragraph has a documentation link in the middle', 'text of a local untagged PDF is read');
c.has(await local.evaluate(() => document.getElementById('original').href), 'untagged.pdf#anuvak=original', 'link back to the browser viewer');

await local.click('#original');
await local.waitForTimeout(2500);
c.has(local.url(), 'untagged.pdf#anuvak=original', 'the browser viewer opens on request and is not redirected again');

// ---------- local folder listing ----------
const folder = await ctx.newPage();
watch(folder, 'folder');
await folder.goto(pathToFileURL(dir).href + '/');
await folder.waitForTimeout(1200);
const fpress = async (key) => { const n = (await log(folder)).length; await folder.keyboard.press(key); return (await log(folder)).slice(n).join(' | '); };
c.has(await fpress('Control+Home'), 'heading level 1 Index of', 'a local folder listing is read');
c.has(await fpress('t'), 'table with', 'the folder listing table is found');
const names = [await fpress('k'), await fpress('k'), await fpress('k')].join(' | ');
c.ok(/slides/.test(names) && /tagged\.pdf/.test(names.replace(/ dot /g, '.')), 'files and folders in the listing are links', names);
c.eq(warnings.length, 0, 'no audio warning before the first key press: ' + warnings.join(' / '));
c.ok(errors.length === 0, 'no script errors', errors);
await ctx.close();
server.close();
console.log('Browser: Chromium ' + version);
process.exit(c.done('pdf reader') ? 1 : 0);
