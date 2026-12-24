// Anuvak PDF reader. The browser's built-in PDF viewer is closed to extensions, so this page
// opens the PDF with PDF.js and rebuilds it as ordinary HTML that the screen reader engine can read.
// Tagged PDFs are rebuilt from their structure tree (headings, lists, tables, links, figure alt text).
// Untagged PDFs fall back to guessing headings and paragraphs from font sizes and line spacing.
import * as pdfjs from '../lib/pdf.min.mjs';

const AK = globalThis.__anuvak, h = AK.h, clean = AK.clean, api = AK.api;
const $ = (id) => document.getElementById(id);
pdfjs.GlobalWorkerOptions.workerSrc = new URL('../lib/pdf.worker.min.mjs', import.meta.url).href;
const file = new URLSearchParams(location.search).get('file') || '';
const stats = { headings: 0, figures: 0, noAlt: 0, tables: 0, lists: 0, links: 0, guessed: 0, empty: 0 };
let pdf = null, observer = null;

// ---------- tagged PDFs: structure tree to HTML ----------
const HEAD = { H: 2, H1: 1, H2: 2, H3: 3, H4: 4, H5: 5, H6: 6, Title: 1 };
const TAG = { P: 'p', L: 'ul', LI: 'li', Lbl: 'span', LBody: 'span', Table: 'table', THead: 'thead', TBody: 'tbody', TFoot: 'tfoot', TR: 'tr', TH: 'th', TD: 'td',
  BlockQuote: 'blockquote', Quote: 'q', Code: 'code', Caption: 'p', TOC: 'ul', TOCI: 'li', Index: 'div', Note: 'div', Em: 'em', Strong: 'strong', Sub: 'sub', Sup: 'sup',
  Document: 'div', Part: 'div', Art: 'div', Sect: 'div', Div: 'div', Aside: 'div', DocumentFragment: 'div' };
const BLOCK = new Set(['p', 'ul', 'li', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'blockquote', 'div', 'caption', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const KEEP_EMPTY = new Set(['table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td']);

// Text of every marked content sequence on a page, keyed by the id the structure tree refers to.
const markedContent = (tc) => {
  const mc = new Map(), stack = [];
  for (const it of tc.items) {
    if (it.type === 'beginMarkedContentProps') stack.push(it.id);
    else if (it.type === 'beginMarkedContent') stack.push(null);
    else if (it.type === 'endMarkedContent') stack.pop();
    else if (it.str !== undefined) {
      let id = null;
      for (let i = stack.length - 1; i >= 0 && !id; i--) id = stack[i];
      if (id) mc.set(id, (mc.get(id) || '') + it.str + (it.hasEOL ? ' ' : ''));
    }
  }
  return mc;
};

const build = (node, c, parentRole) => {
  if (!node) return null;
  if (node.type === 'content') { const t = c.mc.get(node.id); return t ? document.createTextNode(t) : null; }
  if (node.type) return null;   // object and annotation references are resolved by the element that owns them
  const role = node.role || '';
  const kids = [];
  for (const k of node.children || []) {
    const n = build(k, c, role);
    if (!n) continue;
    kids.push(n);
    if (k.role === 'Lbl') kids.push(document.createTextNode(' '));
  }
  const text = kids.map((k) => k.textContent).join('');
  const alt = clean(node.alt);
  if ((role === 'Figure' || role === 'Formula') && (alt || !text.trim())) {
    stats.figures++;
    if (!alt) stats.noAlt++;
    const kind = role === 'Formula' ? 'Formula' : 'Figure';
    return h('span', { role: 'img', 'aria-label': alt || 'without alternative text', className: alt ? 'figure' : 'figure bad', text: '[' + (alt || kind + ' without alternative text') + ']' });
  }
  let tag = HEAD[role] ? 'h' + HEAD[role] : TAG[role], link = null;
  if (role === 'Link') {
    const ref = (node.children || []).find((k) => k.type === 'object' || k.type === 'annotation');
    link = ref ? c.links.get(String(ref.id).replace('pdfjs_internal_id_', '')) : null;
    tag = link && ((link.url && /^(https?|mailto):/i.test(link.url)) || link.dest) ? 'a' : 'span';
  }
  if (!tag) tag = kids.some((k) => k.nodeType === 1 && BLOCK.has(k.localName)) ? 'div' : 'span';
  if (role === 'Caption' && parentRole === 'Table') tag = 'caption';
  const el = document.createElement(tag);
  if (alt) el.textContent = alt; else for (const k of kids) el.appendChild(k);
  if (node.lang) el.lang = node.lang;
  if (tag === 'a') {
    if (link.url && /^(https?|mailto):/i.test(link.url)) el.href = link.url;
    else { el.href = '#'; el.dataset.dest = JSON.stringify(link.dest); }
    if (!el.textContent.trim()) el.textContent = link.url || 'link';
  }
  if (!KEEP_EMPTY.has(tag) && !el.textContent.trim() && !el.querySelector('[role=img]')) return null;
  if (tag === 'ul') { el.className = 'plain'; stats.lists++; }
  if (tag === 'table') stats.tables++;
  if (tag === 'a') stats.links++;
  if (HEAD[role]) stats.headings++;
  return el;
};

// Decorative shapes that were tagged as figures often come in runs. Announce a run once instead of once per shape.
const mergeUnlabeled = (rootEl) => {
  const w = document.createTreeWalker(rootEl, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT), runs = new Map(), drop = [];
  let first = null;
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (n.nodeType === 3) { if (n.data.trim() && !n.parentElement.classList.contains('figure')) first = null; continue; }
    if (!n.classList.contains('figure')) continue;
    if (!n.classList.contains('bad')) { first = null; continue; }
    if (first) { runs.set(first, (runs.get(first) || 1) + 1); drop.push(n); } else first = n;
  }
  for (const n of drop) n.remove();
  for (const [el, count] of runs) {
    el.setAttribute('aria-label', 'without alternative text, ' + count + ' in a row');
    el.textContent = '[' + count + ' figures without alternative text]';
  }
};

// ---------- untagged PDFs: guess structure from the layout ----------
const guess = (tc) => {
  const lines = [];
  let cur = null;
  for (const it of tc.items) {
    if (it.str === undefined) continue;
    if (!cur) cur = { text: '', size: 0, y: it.transform[5] };
    cur.text += it.str;
    if (it.str.trim()) { cur.size = Math.max(cur.size, Math.round(Math.abs(it.transform[3]) || it.height || 0)); cur.y = it.transform[5]; }
    if (it.hasEOL) { lines.push(cur); cur = null; }
  }
  if (cur) lines.push(cur);
  const real = lines.filter((l) => l.text.trim());
  if (!real.length) return null;
  const weight = new Map();
  for (const l of real) weight.set(l.size, (weight.get(l.size) || 0) + l.text.length);
  const body = [...weight.entries()].sort((a, b) => b[1] - a[1])[0][0] || 12;
  const bigger = [...weight.keys()].filter((s) => s >= body * 1.18).sort((a, b) => b - a);
  const out = document.createElement('div');
  let para = null, prev = null;
  const flush = () => { if (para) { para.el.textContent = clean(para.text); out.appendChild(para.el); para = null; } };
  for (const l of real) {
    const level = bigger.indexOf(l.size) + 1, isHead = level > 0 && l.text.trim().length < 160;
    const gap = prev ? prev.y - l.y : 0;
    const bullet = /^\s*([•◦▪■●○–*-]|\d{1,3}[.)])\s/.test(l.text);
    const sameBlock = para && prev && prev.size === l.size && para.head === isHead && gap > 0 && gap <= l.size * 1.75 && !bullet;
    if (!sameBlock) {
      flush();
      para = { el: document.createElement(isHead ? 'h' + Math.min(level, 6) : 'p'), text: '', head: isHead };
      if (isHead) stats.headings++;
    }
    para.text += (para.text && !/-$/.test(para.text) ? ' ' : '') + l.text.trim();
    prev = l;
  }
  flush();
  stats.guessed++;
  return out;
};

// ---------- pages ----------
const addPage = async (n, tagged) => {
  const page = await pdf.getPage(n);
  const tc = await page.getTextContent({ includeMarkedContent: true });
  let body = null;
  if (tagged) {
    const [tree, annots] = await Promise.all([page.getStructTree().catch(() => null), page.getAnnotations().catch(() => [])]);
    if (tree) {
      body = build(tree, { mc: markedContent(tc), links: new Map(annots.filter((a) => a.subtype === 'Link').map((a) => [a.id, a])) }, '');
    }
  }
  if (body) mergeUnlabeled(body); else body = guess(tc);
  if (!body) stats.empty++;
  const sec = h('section', { className: 'page', id: 'page' + n, 'aria-label': 'Page ' + n },
    h('p', { className: 'pagenum muted', 'aria-hidden': 'true', text: 'Page ' + n + ' of ' + pdf.numPages }),
    h('div', { className: 'pageimg', 'aria-hidden': 'true' }),
    body || h('p', { className: 'muted', text: 'This page has no text. It may be a scanned image, which needs text recognition before any screen reader can read it.' }));
  sec.dataset.n = n;
  $('doc').appendChild(sec);
  if (observer) observer.observe(sec);
};

// Page pictures are for sighted readers only. They are drawn when a page scrolls into view and hidden from the screen reader.
const paint = async (sec) => {
  const box = sec.querySelector('.pageimg');
  if (!box || box.firstChild) return;
  const canvas = h('canvas', {});
  box.appendChild(canvas);
  try {
    const page = await pdf.getPage(+sec.dataset.n), vp = page.getViewport({ scale: 1.5 });
    canvas.width = Math.ceil(vp.width);
    canvas.height = Math.ceil(vp.height);
    await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
  } catch (e) { box.textContent = ''; }
};
const setImages = (on) => {
  $('images').setAttribute('aria-pressed', String(on));
  $('images').textContent = on ? 'Hide page images' : 'Show page images';
  if (observer) { observer.disconnect(); observer = null; }
  document.querySelectorAll('.pageimg').forEach((b) => { b.textContent = ''; });
  if (!on) return;
  observer = new IntersectionObserver((entries) => { for (const e of entries) if (e.isIntersecting) paint(e.target); }, { rootMargin: '600px' });
  document.querySelectorAll('section.page').forEach((s) => observer.observe(s));
};

const fact = (label, value, bad) => h('li', {}, h('strong', { text: label + ': ' }), h('span', { className: bad ? 'bad' : '', text: value }));
const showFacts = (info, tagged, done) => {
  const list = $('facts');
  list.textContent = '';
  list.append(
    fact('Pages', String(pdf.numPages)),
    fact('Accessibility tags', tagged ? 'yes, read from the structure the author tagged' : 'none, structure is guessed from the layout', !tagged),
    fact('Document title', clean(info.Title) ? 'set' : 'missing', !clean(info.Title)),
    fact('Language', info.Language || 'not set', !info.Language));
  if (!done) return;
  list.append(fact('Headings', String(stats.headings), !stats.headings), fact('Lists', String(stats.lists)), fact('Tables', String(stats.tables)), fact('Links', String(stats.links)),
    fact('Figures', stats.figures + (stats.noAlt ? ', ' + stats.noAlt + ' without alternative text' : ''), !!stats.noAlt));
  if (stats.empty) list.append(fact('Pages without text', String(stats.empty), true));
};

// ---------- what to fix in this document ----------
// Fixed advice for each fact that failed. Nothing is sent anywhere for it. Menu names were checked against the help pages
// of Microsoft Word, LibreOffice and Adobe Acrobat in December 2026. They can change with new versions of those programs.
const fixesFor = (info, tagged) => {
  const out = [];
  if (!tagged) out.push(['tags', 'Add accessibility tags, so that headings, lists, tables and the reading order are in the file and do not have to be guessed. ' +
    'Export the document again from the program it was written in, with tagging switched on. In Microsoft Word: File, Save As, choose PDF, then Options, and tick Document structure tags for accessibility. ' +
    'In LibreOffice: File, Export as PDF, and tick Universal Accessibility (PDF/UA). Do not use Print to PDF, which leaves the tags out. ' +
    'If you only have the PDF, Adobe Acrobat Pro can add tags: All tools, Prepare for accessibility, Autotag document. Check the result by hand, because automatic tags are often wrong for tables and complex layouts.']);
  if (!clean(info.Title)) out.push(['title', 'Give the document a title, so that it is announced by name and not by its file name. Fill in the title in the document properties of the program it was written in and export again with the document properties included. ' +
    'In Adobe Acrobat Pro the accessibility check offers a fix for Title.']);
  if (!info.Language) out.push(['language', 'Set the language of the document, so that a screen reader reads it with the right voice. Set the language of the text in the program it was written in and export again. ' +
    'In Adobe Acrobat Pro the accessibility check offers a fix for Primary language.']);
  if (stats.noAlt) out.push(['alt', stats.noAlt + (stats.noAlt === 1 ? ' figure has' : ' figures have') + ' no text alternative. In the program the document was written in, give every picture that carries meaning a short description (alternative text), mark pictures that only decorate as decoration, and export again.']);
  if (stats.empty) out.push(['scan', stats.empty + (stats.empty === 1 ? ' page has' : ' pages have') + ' no text. Such pages are usually scans, which a screen reader cannot read at all. Run text recognition (OCR) on them, for example Recognize Text in Adobe Acrobat, and add tags afterwards.']);
  if (tagged && !stats.headings && pdf && pdf.numPages > 1) out.push(['headings', 'The document has tags but no headings, so there is nothing to jump by. Use the heading styles of the program it was written in for section titles, not only bold or larger text, and export again.']);
  return out;
};
const showFixes = (info, tagged) => {
  const box = $('fixes'), list = fixesFor(info, tagged);
  if (!box) return;
  $('fixes-sum').textContent = list.length ? 'What to fix in this document (' + list.length + ')' : 'What to fix in this document: nothing found by these checks';
  const ol = $('fixes-list');
  ol.textContent = '';
  for (const [id, text] of list) ol.appendChild(h('li', { id: 'fix-' + id, text }));
  $('fixes-note').textContent = 'These checks cover what software can see in the file. The reading order, the headers of tables and the quality of the descriptions need a person. Anuvak does not change the file.';
  box.hidden = false;
  // The AI button appears only while AI help is on. The question carries the facts above and never the text of the document.
  const I = AK.ai, btn = $('fixes-ai'), status = $('fixes-status'), out = $('fixes-out');
  const say = (t) => { status.textContent = t; };
  const state = async () => { try { const st = I && (await I.ask({ op: 'status' })); return st && (st.mode === 'device' || st.mode === 'key') ? st : null; } catch (e) { return null; } };
  state().then((st) => { if (st && list.length) btn.hidden = false; });
  btn.onclick = async () => {
    const st = await state();
    if (!st) { say('AI help is off. To turn it on, open the Anuvak options and go to AI help.'); return; }
    if (st.block) { say(I.why({ why: st.block })); return; }
    const thing = 'facts about this PDF, without its text';
    btn.disabled = true;
    try {
      if (st.mode === 'key') {
        if (st.ask && st.askWhere !== 'window') {
          const yes = await I.confirm('Send ' + thing + ' to ' + st.name + '?');
          if (!yes) { say('Nothing was sent.'); return; }
        }
        say(st.ask && st.askWhere === 'window' ? 'A window of Anuvak asks whether to send ' + thing + ' to ' + st.name + '.' : 'Sending ' + thing + ' to ' + st.name + '.');
      } else say('Asking the AI on this computer. Nothing leaves it.');
      const res = await I.ask({ op: 'docfix', lang: I.lang(), facts: { pages: pdf.numPages, tagged, title: !!clean(info.Title), lang: info.Language || '', headings: stats.headings, lists: stats.lists,
        tables: stats.tables, links: stats.links, figures: stats.figures, noAlt: stats.noAlt, empty: stats.empty } });
      if (!res || !res.ok) { say(I.why(res)); return; }
      out.textContent = '';
      out.append(h('p', { className: 'muted', text: 'AI advice from ' + (res.by === 'device' ? 'the model on this computer' : res.by) + '. It can be wrong: check it before you use it.' }),
        h('pre', { className: 'advice', lang: res.lang || 'en', text: res.text }));
      say('AI advice added.');
      if (AK.settings.enabled) I.answer('advice', res);
    } finally { btn.disabled = false; }
  };
};

const fail = async (message, isFile) => {
  $('name').textContent = 'The PDF could not be opened.';
  const box = $('doc');
  box.appendChild(h('p', { text: message }));
  let allowed = true;
  try { if (isFile && api.extension && api.extension.isAllowedFileSchemeAccess) allowed = await api.extension.isAllowedFileSchemeAccess(); } catch (e) { allowed = true; }
  if (isFile && !allowed) {
    box.appendChild(h('p', { text: 'Anuvak is not allowed to open files on this computer yet. Open the extension settings, find Anuvak, choose Details and turn on Allow access to file URLs. Then reload this tab.' }));
    box.appendChild(h('button', { type: 'button', text: 'Open the extension settings', onclick: () => api.tabs.create({ url: 'chrome://extensions/?id=' + api.runtime.id }) }));
  } else if (isFile) box.appendChild(h('p', { text: 'If the file is stored in iCloud Drive and not downloaded yet, open it once in Finder so it is on this computer, then reload this tab.' }));
  document.title = 'PDF could not be opened';
  AK.speech.speak(['The PDF could not be opened.', message]);
};

const whenReady = () => new Promise((res) => { if (AK.ready) res(); else AK.on('ready', res); });

const main = async () => {
  await whenReady();
  const isFile = /^file:/i.test(file);
  if (!/^(https?|file):/i.test(file)) { await fail('No PDF address was given to the reader.', false); return; }
  const name = decodeURIComponent(file.split(/[?#]/)[0].split('/').pop() || 'PDF');
  $('original').href = file.replace(/[#&]anuvak=original/, '') + (file.includes('#') ? '&' : '#') + 'anuvak=original';
  $('original').addEventListener('click', (e) => { e.preventDefault(); api.tabs.update({ url: $('original').href }); });
  $('name').textContent = 'Loading ' + name;
  try {
    pdf = await pdfjs.getDocument({ url: file, withCredentials: !isFile, isEvalSupported: false, cMapUrl: new URL('../lib/cmaps/', import.meta.url).href, cMapPacked: true }).promise;
  } catch (e) {
    await fail(e && e.name === 'PasswordException' ? 'This PDF is protected with a password.' : 'The browser reported: ' + ((e && e.message) || 'unknown error') + '.', isFile);
    return;
  }
  const meta = await pdf.getMetadata().catch(() => ({ info: {} })), info = meta.info || {};
  const mark = await pdf.getMarkInfo().catch(() => null);
  const first = await pdf.getPage(1).then((p) => p.getStructTree()).catch(() => null);
  const tagged = !!((mark && mark.Marked) || (first && first.children && first.children.length));
  const title = clean(info.Title) || name;
  document.title = title;
  $('name').textContent = title;
  if (info.Language) $('doc').lang = info.Language;
  showFacts(info, tagged, false);
  $('images').addEventListener('click', () => { const on = $('images').getAttribute('aria-pressed') !== 'true'; AK.saveSetting('pdfImages', on); setImages(on); });
  setImages(!!AK.settings.pdfImages);

  await addPage(1, tagged);
  AK.buffer.dirty = true;
  const S = AK.speech, R = AK.reader;
  S.speak([title, 'PDF, ' + pdf.numPages + (pdf.numPages === 1 ? ' page' : ' pages'), tagged ? '' : 'This PDF has no accessibility tags, so headings and paragraphs are guessed from the layout.'], {
    onEnd: () => { if (AK.settings.autoSayAll && !AK.userActed && AK.settings.enabled) { R.moveToNode($('doc'), false); R.lastContainers = []; R.sayAll(); } }
  });
  for (let n = 2; n <= pdf.numPages; n++) {
    await addPage(n, tagged);
    $('progress').textContent = n < pdf.numPages ? 'Loading page ' + n + ' of ' + pdf.numPages : '';
  }
  $('progress').textContent = '';
  showFacts(info, tagged, true);
  showFixes(info, tagged);
};

// Links to other places inside the PDF scroll to the page they point at.
document.addEventListener('click', async (e) => {
  const a = e.target.closest && e.target.closest('a[data-dest]');
  if (!a || !pdf) return;
  e.preventDefault();
  try {
    let dest = JSON.parse(a.dataset.dest);
    if (typeof dest === 'string') dest = await pdf.getDestination(dest);
    const n = (await pdf.getPageIndex(dest[0])) + 1, sec = $('page' + n);
    if (!sec) return;
    sec.scrollIntoView();
    if (AK.settings.enabled) AK.reader.moveToNode(sec, true);
  } catch (err) { /* destination not found */ }
});

main();
