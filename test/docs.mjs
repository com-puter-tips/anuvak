// The document checker in the real extension: Word and PowerPoint files are read in a page of Anuvak, problems
// are listed, fixes that a person typed or ticked are written into a copy, and the copy is saved.
// The test files are real files made with python-docx and python-pptx (test/fixtures/make-docs.py).
// The saved copies are unpacked here with Node, to see what was written and that nothing else changed.
import { realChromium as chromium, makeChecker, here, root } from './harness.mjs';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import zlib from 'node:zlib';

const c = makeChecker();
const fx = (n) => join(here, 'fixtures', n);
const tmp = mkdtempSync(join(tmpdir(), 'anuvak-docs-'));
const keep = process.env.ANUVAK_KEEP || '';
// A zip file as a list of [name, bytes] in the order of the file.
const unzip = (buf) => {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  const out = [];
  let p = buf.readUInt32LE(e + 16);
  for (let i = 0; i < buf.readUInt16LE(e + 10); i++) {
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nl).toString('utf8'), start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28), raw = buf.slice(start, start + csize);
    out.push([name, method === 8 ? zlib.inflateRawSync(raw) : raw]);
    p += 46 + nl + xl + cl;
  }
  return out;
};
// A small zip for the files that should be refused. sizeLie: the size that the list of the zip claims.
const zipOf = (files) => {
  const parts = [], central = [];
  let offset = 0;
  for (const [name, data, sizeLie] of files) {
    const nb = Buffer.from(name), raw = zlib.deflateRawSync(data), head = Buffer.alloc(30), cd = Buffer.alloc(46), size = sizeLie == null ? data.length : sizeLie;
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(8, 8); head.writeUInt32LE(raw.length, 18); head.writeUInt32LE(size, 22); head.writeUInt16LE(nb.length, 26);
    cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(8, 10); cd.writeUInt32LE(raw.length, 20); cd.writeUInt32LE(size, 24); cd.writeUInt16LE(nb.length, 28); cd.writeUInt32LE(offset, 42);
    parts.push(head, nb, raw); central.push(cd, nb);
    offset += 30 + nb.length + raw.length;
  }
  const cdBuf = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cdBuf.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat(parts.concat([cdBuf, end]));
};

const ext = join(root, 'dist', 'chrome');
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'anuvak-docs-profile-')), { channel: 'chromium', headless: true, acceptDownloads: true, args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext] });
const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 15000 });
const id = new URL(sw.url()).host;
const version = (await sw.evaluate(() => navigator.userAgent)).replace(/^.*Chrome\/([\d.]+).*$/, '$1');
console.log('Browser: Chromium ' + version);
await sw.evaluate(() => chrome.storage.local.set({ autoSayAll: false, earcons: false, enabled: false }));
const errors = [], outside = [];
ctx.on('request', (req) => { try { if (/^chrome-extension:\/\/[a-p]+\/docs\//.test(req.frame().url()) && !/^(chrome-extension|data|blob):/.test(req.url())) outside.push(req.url()); } catch (e) { /* a request without a frame */ } });
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(String(e)));
const open = async () => { await page.goto(`chrome-extension://${id}/docs/docs.html`); await page.waitForFunction(() => globalThis.__anuvak && globalThis.__anuvak.docsView, null, { timeout: 15000 }); };
const state = () => page.evaluate(() => globalThis.__anuvak.docsView.state());
const load = async (file, done) => {
  await page.setInputFiles('#file', file);
  await page.waitForFunction((re) => new RegExp(re).test(document.getElementById('status').textContent), done || '^(Checked|Anuvak found nothing)', { timeout: 15000 }).catch(() => {});
  return state();
};
const rules = (st) => st.findings.map((f) => f.split('|')[0]);
const has = (st, rule, part) => st.findings.some((f) => f.split('|')[0] === rule && (!part || f.includes(part)));
// Clicks Save and gives the saved file: its name and its bytes.
const save = async () => {
  const got = page.waitForEvent('download', { timeout: 15000 }).then((d) => d, () => null);
  await page.click('#save');
  const d = await got;
  await page.waitForFunction(() => /^Saved /.test(document.getElementById('status').textContent), null, { timeout: 15000 }).catch(() => {});
  let bytes = null, name = '';
  if (d) { name = d.suggestedFilename(); const p = join(tmp, name); await d.saveAs(p); bytes = readFileSync(p); }
  else { name = ((await state()).saved || {}).name || ''; bytes = Buffer.from(await page.evaluate(() => globalThis.__anuvak.docsView.savedBytes())); }
  if (keep) { mkdirSync(keep, { recursive: true }); writeFileSync(join(keep, name), bytes); }
  return { name, bytes, download: !!d };
};
const sameOthers = (before, after, changed) => {
  const a = unzip(before), b = unzip(after);
  if (a.length !== b.length) return 'count ' + a.length + ' and ' + b.length;
  for (let i = 0; i < a.length; i++) { if (a[i][0] !== b[i][0]) return 'order at ' + a[i][0]; if (changed.indexOf(a[i][0]) < 0 && !a[i][1].equals(b[i][1])) return 'bytes of ' + a[i][0]; }
  return '';
};
const part = (zip, name) => (unzip(zip).find((x) => x[0] === name) || [])[1].toString('utf8');

// ----- 1. a Word file -----
await open();
let st = await load(fx('sample.docx'));
c.ok(st.open && st.kind === 'docx' && /^Checked sample\.docx: \d+ things to fix and \d+ things to look at\.$/.test(st.status), 'a Word file is read and checked in the page', st.status);
c.ok(has(st, 'title') && has(st, 'alt', 'Picture 1') && has(st, 'alt-weak', 'It says: image1.png') && has(st, 'table-header', 'Table 1: Week | Topic | Lab'), 'it finds the missing title, the picture without a description, the description that is only a file name, and the table without a header row', st.findings);
c.ok(has(st, 'heading-skip', 'Heading: Grading|Heading 1 is followed by Heading 3') && has(st, 'heading-fake', 'Late work') && !has(st, 'headings-none'), 'it finds the heading level that skips and the bold line that looks like a heading', st.findings.filter((f) => /^head/.test(f)));
c.ok(has(st, 'link-vague', 'Link: click here') && has(st, 'link-url', 'https://example.org/course/site') && has(st, 'list-fake', '2 lines in a row') && has(st, 'blank-lines', '1 place'), 'it finds the link that says click here, the bare address, the list made by hand and the empty lines', st.findings.filter((f) => /^(link|list|blank)/.test(f)));
c.ok(has(st, 'contrast', 'Contrast 2.3 to 1, color AAAAAA on FFFFFF'), 'it measures the contrast of gray text on white', st.findings.filter((f) => /^contrast/.test(f)));
c.ok(!st.findings.some((f) => /Picture 3|Table 2/.test(f)), 'the picture with a real description and the table with a header row are left alone', st.findings.filter((f) => /Picture 3|Table 2/.test(f)));
let ui = await page.evaluate(() => ({ title: !!document.getElementById('fix-title'), alts: document.querySelectorAll('#fix textarea').length, hdr: document.querySelectorAll('#fix input[type=checkbox]').length, imgs: Array.from(document.querySelectorAll('#fix img')).filter((i) => i.naturalWidth > 0).length,
  ai: document.querySelectorAll('.ai-draft').length, save: document.getElementById('save').disabled, sections: document.querySelectorAll('#list section').length, how: (document.querySelector('#list section[data-rule="table-header"] .how') || {}).textContent || '', note: document.getElementById('fix-note').textContent }));
c.ok(ui.title && ui.alts === 2 && ui.hdr === 1 && ui.imgs === 2 && ui.save === true, 'the page offers what it can write: a title, two descriptions with the pictures shown, one header row. Nothing is saved before something is filled in', ui);
c.ok(ui.ai === 0 && /when AI help is set to the model of the browser/.test(ui.note) && /Repeat Header Rows/.test(ui.how) && ui.sections >= 9, 'every finding says why it matters and how to fix it by hand, and with AI help off there is no AI button', ui);
await page.fill('#fix-title', 'Course outline & plan');
await page.fill('#alt-1', 'Rainfall & "snow" <2020>\nin four bars');
await page.fill('#alt-2', 'Bar chart of the points for the four labs.');
await page.check('#hdr-1');
c.eq(await page.evaluate(() => document.getElementById('save').disabled), false, 'the Save button works once something is filled in');
const original = readFileSync(fx('sample.docx'));
let out = await save();
st = await state();
c.ok(out.name === 'sample-accessible.docx' && st.saved && st.saved.done === 4 && st.saved.failed === 0 && st.saved.after === st.saved.before - 4, 'the copy is saved under a new name, with four fixes, and four things fewer to fix', [out.name, st.saved, out.download]);
c.has(st.status, 'Your original file is unchanged. Open the copy in Word and look it over.', 'the page says that the original is unchanged');
const docXml = part(out.bytes, 'word/document.xml'), coreXml = part(out.bytes, 'docProps/core.xml');
c.ok(docXml.includes('descr="Rainfall &amp; &quot;snow&quot; &lt;2020&gt; in four bars"') && docXml.includes('descr="Bar chart of the points for the four labs."') && !docXml.includes('descr="image1.png"'), 'the descriptions are in the copy, with the signs that mean something in XML written safely', (docXml.match(/descr="[^"]*"/g) || []).join(' '));
c.ok((docXml.match(/<w:tblHeader\/>/g) || []).length === 2 && /<w:tr[^>]*><w:trPr><w:tblHeader\/><\/w:trPr><w:tc>/.test(docXml), 'the first row of the first table is marked as a header row', (docXml.match(/<w:tr[^>]*>.{0,60}/g) || []).slice(0, 2));
c.has(coreXml, '<dc:title>Course outline &amp; plan</dc:title>', 'the title is in the copy');
c.eq(sameOthers(original, out.bytes, ['word/document.xml', 'docProps/core.xml']), '', 'every other part of the file is the same, byte for byte, and in the same order');
c.eq(docXml.replace(/ descr="[^"]*"/g, '').replace('<w:trPr><w:tblHeader/></w:trPr>', '').length, part(original, 'word/document.xml').replace(/ descr="[^"]*"/g, '').length, 'in the changed part nothing but the fixes was touched');
writeFileSync(join(tmp, 'fixed.docx'), out.bytes);
st = await load(join(tmp, 'fixed.docx'));
c.ok(!has(st, 'title') && !has(st, 'alt') && !has(st, 'alt-weak') && !has(st, 'table-header') && has(st, 'heading-skip') && /with the title Course outline & plan/.test(await page.evaluate(() => document.getElementById('sum').textContent)), 'the saved copy can be checked again: the fixed things are gone, and what a person has to do is still listed', rules(st));

// ----- 2. a description drafted by the model of the browser, on this device only -----
await sw.evaluate(() => { self.__asked = []; self.__anuvakModel = { availability: async () => 'available', create: async (o) => ({ prompt: async (input) => { const parts = input[0].content; self.__asked.push({ system: o.initialPrompts[0].content, text: parts[0].value, type: parts[1].value.type, size: parts[1].value.size, inputs: o.expectedInputs.map((x) => x.type).join(',') }); return '**A bar chart** with four blue bars of different heights.'; }, destroy() {} }) }; });
await sw.evaluate(() => chrome.storage.local.set({ ai: 'device' }));
await open();
st = await load(fx('sample.docx'));
c.ok(st.ai === 'device' && (await page.locator('.ai-draft').count()) === 2, 'with AI help set to the model of the browser, each picture has a button for a draft', st.ai);
await page.click('#alt-ai-1');
await page.waitForFunction(() => document.getElementById('alt-1').value !== '', null, { timeout: 15000 }).catch(() => {});
const drafted = await page.evaluate(() => ({ text: document.getElementById('alt-1').value, note: document.getElementById('alt-note-1').textContent, save: document.getElementById('save').disabled }));
const asked = await sw.evaluate(() => self.__asked);
c.ok(drafted.text === 'A bar chart with four blue bars of different heights.' && /A draft by the AI of the browser, made on this computer\. Read it and correct it/.test(drafted.note) && drafted.save === false, 'the draft lands in the text box as plain text, marked as a draft to read and correct', drafted);
c.ok(asked.length === 1 && asked[0].type === 'image/jpeg' && asked[0].size > 500 && asked[0].inputs === 'text,image' && /Figure 1 shows the points/.test(asked[0].text) && /alternative text for pictures in course documents/.test(asked[0].system), 'the model gets the picture and the text that stands near it', asked);
const tiny = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const other = await ctx.newPage();
await other.goto(`chrome-extension://${id}/options/options.html`);
c.eq((await other.evaluate((img) => chrome.runtime.sendMessage({ t: 'ai', op: 'alt', image: img }), tiny)).why, 'denied', 'only the document checker can ask for such a draft');
c.eq((await page.evaluate(() => globalThis.__anuvak.ai.ask({ op: 'alt', image: 'data:text/html;base64,PHNjcmlwdD4=' }))).why, 'capture', 'only a picture is accepted');
await sw.evaluate(() => chrome.storage.local.set({ ai: 'key' }));
c.eq((await page.evaluate((img) => globalThis.__anuvak.ai.ask({ op: 'alt', image: img }), tiny)).why, 'deviceonly', 'with a key set up, a picture from a file is still not sent to a service: the request is refused');
await open();
st = await load(fx('sample.docx'));
c.eq(await page.locator('.ai-draft').count(), 0, 'and the page shows no AI button then');
await sw.evaluate(() => { delete self.__anuvakModel; return chrome.storage.local.set({ ai: 'off' }); });
await other.close();

// ----- 3. a PowerPoint file -----
await open();
st = await load(fx('sample.pptx'));
c.ok(st.kind === 'pptx' && has(st, 'title') && has(st, 'slide-title', 'Slide 2|The title is empty') && has(st, 'slide-title', 'Slide 3|There is no title') && has(st, 'slide-title-dup', 'Slide 4: Week 1|Same title as slide 1'), 'in a PowerPoint file it finds slides without a title and slides with the same title', st.findings.filter((f) => /title/.test(f)));
c.ok(has(st, 'alt-weak', 'Slide 2, picture 1|It says: image.png') && has(st, 'small-text', 'Slide 2|Smallest text: 12 points') && has(st, 'table-header', 'Slide 3, table 1: Week | Topic') && has(st, 'link-vague', 'Slide 4, link: click here') && has(st, 'order', 'Slide 5: Summary|Read first: Three things to remember'),
  'it finds the picture whose description is only a file name, small text, the table without a header row, the vague link and the title that is not read first', st.findings);
c.ok(!st.findings.some((f) => /table 2/.test(f)), 'the table that has a header row is left alone');
await page.fill('#fix-title', 'Week 1: keeping information safe');
await page.fill('#alt-1', 'Bar chart with four bars.');
await page.check('#hdr-1');
const pOriginal = readFileSync(fx('sample.pptx'));
out = await save();
st = await state();
const s2 = part(out.bytes, 'ppt/slides/slide2.xml'), s3 = part(out.bytes, 'ppt/slides/slide3.xml');
c.ok(out.name === 'sample-accessible.pptx' && st.saved.done === 3 && st.saved.failed === 0 && /<p:pic>.*?<p:cNvPr [^>]*descr="Bar chart with four bars\."/.test(s2) && (s2.match(/descr=/g) || []).length === 1, 'the description is written to the picture of the slide, and to nothing else', (s2.match(/<p:cNvPr[^>]*>/g) || []));
c.ok(/<a:tblPr [^>]*firstRow="1"/.test(s3) && part(out.bytes, 'docProps/core.xml').includes('<dc:title>Week 1: keeping information safe</dc:title>'), 'the table gets its header row and the presentation its title', (s3.match(/<a:tblPr[^>]*>/g) || []));
c.eq(sameOthers(pOriginal, out.bytes, ['ppt/slides/slide2.xml', 'ppt/slides/slide3.xml', 'docProps/core.xml']), '', 'every other part of the presentation is the same, byte for byte');
c.has(st.status, 'Open the copy in PowerPoint and look it over.', 'the page names the program to open the copy with');

// ----- 4. a file with nothing Anuvak can write, and files that are refused -----
st = await load(fx('plain.docx'));
ui = await page.evaluate(() => ({ note: document.getElementById('fix-note').textContent, save: document.getElementById('save').hidden, items: document.querySelectorAll('#fix .item').length }));
c.ok(has(st, 'headings-none', 'words and no heading') && ui.items === 0 && ui.save && /Nothing in this file is of the kind Anuvak can write for you/.test(ui.note), 'a long text without headings is reported, and the page says that this is for the person to fix', [rules(st), ui]);
const bad = async (name, bytes, re) => { const p = join(tmp, name); writeFileSync(p, bytes); const s = await load(p, re); return s.status; };
c.has(await bad('notes.docx', Buffer.from('just some text, not a zip file'), '^This is not'), 'This is not a Word or PowerPoint file that Anuvak can read.', 'a file that is not a Word or PowerPoint file is refused with a plain sentence');
c.has(await bad('other.docx', zipOf([['hello.txt', Buffer.from('hello')]]), '^Anuvak cannot read'), 'Anuvak cannot read this file.', 'a zip file that is something else is refused');
c.has(await bad('entity.docx', zipOf([['word/document.xml', Buffer.from('<?xml version="1.0"?><!DOCTYPE d [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;">]><w:document xmlns:w="x"><w:body><w:p><w:r><w:t>&b;</w:t></w:r></w:p></w:body></w:document>')]]), '^This file is damaged'), 'This file is damaged', 'a part that declares entities is not parsed at all');
const t0 = Date.now();
c.has(await bad('bomb.docx', zipOf([['word/document.xml', Buffer.alloc(90e6, 32), 500]]), '^This file is too large'), 'This file is too large for Anuvak to check.', 'a part that claims to be small and unpacks to 90 MB is stopped while it unpacks');
c.ok(Date.now() - t0 < 20000 && !(await state()).open, 'and the page stays usable');

// ----- 5. the edits, one by one -----
const edits = await page.evaluate(() => {
  const E = globalThis.__anuvak.docs.edit, T = (rows) => '<w:tbl><w:tblPr/>' + rows + '</w:tbl>', fix = { type: 'header', index: 0, count: 1 };
  return {
    plain: E(T('<w:tr><w:tc/></w:tr>'), fix), empty: E(T('<w:tr w:rsidR="1"><w:trPr/><w:tc/></w:tr>'), fix), has: E(T('<w:tr><w:trPr><w:cantSplit/></w:trPr><w:tc/></w:tr>'), fix),
    off: E(T('<w:tr><w:trPr><w:tblHeader w:val="0"/></w:trPr><w:tc/></w:tr>'), fix), ex: E(T('<w:tr><w:tblPrEx><w:tblW/></w:tblPrEx><w:tc/></w:tr>'), fix), count: E(T('<w:tr><w:tc/></w:tr>') + T(''), fix),
    alt: E('<a><wp:docPr id="1" name="a > b" descr=\'old\'/><wp:docPr id="2" name="x"/></a>', { type: 'alt', tag: 'wp:docPr', index: 0, count: 2, text: 'new' }), alt2: E('<a><wp:docPr id="1"/><wp:docPr id="2" name="x"></wp:docPr></a>', { type: 'alt', tag: 'wp:docPr', index: 1, count: 2, text: 'two' }),
    title: E('<cp:coreProperties xmlns:cp="c" xmlns:dc="d"><dc:creator>x</dc:creator></cp:coreProperties>', { type: 'title', text: 'T <1>' }), ptbl: E('<a:tbl><a:tblGrid/></a:tbl>', { type: 'pheader', index: 0, count: 1 })
  };
});
c.eq(JSON.stringify(edits), JSON.stringify({
  plain: '<w:tbl><w:tblPr/><w:tr><w:trPr><w:tblHeader/></w:trPr><w:tc/></w:tr></w:tbl>', empty: '<w:tbl><w:tblPr/><w:tr w:rsidR="1"><w:trPr><w:tblHeader/></w:trPr><w:tc/></w:tr></w:tbl>', has: '<w:tbl><w:tblPr/><w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr><w:tc/></w:tr></w:tbl>',
  off: '<w:tbl><w:tblPr/><w:tr><w:trPr><w:tblHeader/></w:trPr><w:tc/></w:tr></w:tbl>', ex: '<w:tbl><w:tblPr/><w:tr><w:tblPrEx><w:tblW/></w:tblPrEx><w:trPr><w:tblHeader/></w:trPr><w:tc/></w:tr></w:tbl>', count: null,
  alt: '<a><wp:docPr id="1" name="a > b" descr="new"/><wp:docPr id="2" name="x"/></a>', alt2: '<a><wp:docPr id="1"/><wp:docPr id="2" name="x" descr="two"></wp:docPr></a>',
  title: '<cp:coreProperties xmlns:cp="c" xmlns:dc="d"><dc:creator>x</dc:creator><dc:title>T &lt;1&gt;</dc:title></cp:coreProperties>', ptbl: '<a:tbl><a:tblPr firstRow="1"/><a:tblGrid/></a:tbl>'
}), 'each kind of edit changes only its own tag, also where a row already has settings, and refuses when the file is not as it was counted');
c.eq(await page.evaluate(() => [globalThis.__anuvak.docs.ratio('000000', 'FFFFFF').toFixed(1), globalThis.__anuvak.docs.ratio('777777', 'FFFFFF').toFixed(2)].join(' ')), '21.0 4.48', 'the contrast is worked out as the guidelines for web content define it');

// ----- 6. nothing kept, nothing sent, and the way in -----
const kept = await sw.evaluate(async () => JSON.stringify(await chrome.storage.local.get(null)) + JSON.stringify(await chrome.storage.session.get(null)));
c.ok(!/Late work|Course outline|Bar chart|sample\.docx/.test(kept), 'nothing of a checked file is in the memory or on the disk of the extension');
c.eq(outside.join(' '), '', 'the document checker asks no address for anything');
const pop = await ctx.newPage();
await pop.goto(`chrome-extension://${id}/popup/popup.html`);
await pop.waitForSelector('#docs', { timeout: 8000 });
c.has(await pop.evaluate(() => document.getElementById('docs').textContent), 'Check a Word or PowerPoint file', 'the toolbar window has a button for the document checker');
await pop.close();
c.eq(errors.join(' | '), '', 'no page reports an error');
await ctx.close();
process.exit(c.done('document checker') ? 1 : 0);
