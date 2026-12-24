// Anuvak document checker: finds what makes a Word (.docx) or PowerPoint (.pptx) file hard to use with a screen
// reader, and writes the fixes a person approved into a copy. Everything happens in this page, on this device.
// Reading: the XML parts of the file are parsed as data. Nothing in a file is run, and a part that declares
// entities is refused. Writing: only the start tag or the text that a fix concerns is edited in the original
// text of a part, so everything else in the file stays byte for byte as it was.
(() => {
  'use strict';
  const AK = (globalThis.__anuvak = globalThis.__anuvak || {});
  if (AK.docs) return;
  const Z = AK.zip, D = (AK.docs = {});
  const clean = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  const cut = (s, n) => { s = clean(s); return s.length > n ? s.slice(0, n - 1) + '\u2026' : s; };

  // What each finding means, and how to fix it by hand. Menu names are those of Microsoft 365.
  D.RULES = {
    'alt': ['Pictures without a description', 'A screen reader can only say that there is a picture. A person who cannot see it gets nothing from it.', 'Type a description below and save a corrected copy. By hand: right-click the picture, View Alt Text. A picture that is only decoration can be marked as decorative there.'],
    'alt-weak': ['Descriptions that say nothing', 'A file name or a word like picture is read aloud but tells nothing about the picture.', 'Write what the picture shows and why it is there, in one or two sentences.'],
    'title': ['The file has no title', 'The title is the first thing a screen reader says about a file, and it is what a PDF made from the file shows in the window.', 'Type a title below and save a corrected copy. By hand: File, Info, Properties, Title.'],
    'headings-none': ['No headings', 'People who use a screen reader move through a document by its headings. Without headings they have to listen to everything.', 'Select each section title and choose a heading style: Home, Styles, Heading 1 for main sections, Heading 2 below them.'],
    'heading-skip': ['Heading levels that skip', 'A jump from Heading 1 to Heading 3 sounds as if a section were missing.', 'Give the heading the next level down: after Heading 1 comes Heading 2.'],
    'heading-fake': ['Bold lines that look like headings', 'Bold text looks like a heading but is not one for a screen reader.', 'If the line is a section title, give it a heading style: Home, Styles.'],
    'table-header': ['Tables without a header row', 'With a header row a screen reader says the column name with each cell. Without one, the cells are numbers and words without meaning.', 'Tick the table below and save a corrected copy. By hand in Word: click in the first row, Table Layout, Repeat Header Rows. In PowerPoint: Table Design, Header Row.'],
    'table-merged': ['Tables with merged cells', 'Merged cells confuse the order in which a screen reader reads a table.', 'Split the merged cells, or make two simple tables.'],
    'table-nested': ['A table inside a table', 'A screen reader announces both tables, and it is easy to get lost.', 'Take the inner table out, or use one table.'],
    'link-vague': ['Links that do not say where they go', 'A screen reader can list all links. Click here ten times tells nothing.', 'Right-click the link, Edit Link, and write in Text to display where the link goes.'],
    'link-url': ['Links shown as a bare address', 'A screen reader reads the whole address, letter by letter in places.', 'Right-click the link, Edit Link, and write a short name in Text to display.'],
    'list-fake': ['Lists made by hand', 'Lines that start with a dash or a number are not a list for a screen reader, which would say how many items there are.', 'Select the lines and choose Home, Bullets or Numbering.'],
    'blank-lines': ['Empty lines used for spacing', 'A screen reader says blank for each one, and a person may think the document has ended.', 'Remove them and set the space with Layout, Spacing Before and After.'],
    'contrast': ['Text that is hard to see', 'Text with too little contrast to its background is hard to read for people with low vision.', 'Choose a darker text color or a lighter background. Normal text needs a contrast of 4.5 to 1, large text 3 to 1.'],
    'textbox': ['Text boxes', 'Text in a floating box can be read in the wrong place, or not at all.', 'Put the text into the body of the document, or check with Review, Check Accessibility that it is read in the right place.'],
    'lang': ['No language is set', 'The language tells a screen reader which voice to use.', 'Select all text, then Review, Language, Set Proofing Language.'],
    'slide-title': ['Slides without a title', 'People who use a screen reader move from slide to slide by the titles. A slide without one is slide 7 and nothing more.', 'Give the slide a layout with a title, or use Review, Check Accessibility, Add Hidden Slide Title.'],
    'slide-title-dup': ['Slides with the same title', 'Two slides with the same title cannot be told apart in a list of slides.', 'Make each title different, for example with part 1 and part 2.'],
    'order': ['The title is not read first', 'A screen reader reads the things on a slide in the order in which they were put there, not in the order they are seen.', 'Review, Check Accessibility, Reading Order Pane: drag the title to the top.'],
    'small-text': ['Small text on slides', 'Small text is hard to read from the back of a room and for people with low vision.', 'Use 18 points or more on slides.'],
    'media': ['Sound or video', 'People who cannot hear need captions, and people who cannot see need to know what happens in a video.', 'Add captions: select the video, Playback, Insert Captions. Say in the text what a video shows.']
  };

  // ----- reading -----
  const parse = (text) => {
    if (text == null) return null;
    if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error('damaged');
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('damaged');
    return doc;
  };
  const all = (node, name) => Array.from(node.getElementsByTagName(name));
  const kids = (node, name) => (node ? Array.from(node.children).filter((c) => c.nodeName === name) : []);
  const kid = (node, name) => kids(node, name)[0] || null;
  const attr = (el, name) => (el && el.getAttribute(name)) || '';
  const off = (el) => /^(0|false|off)$/.test(attr(el, 'w:val'));
  const within = (el, name) => { for (let p = el.parentNode; p && p.nodeType === 1; p = p.parentNode) if (p.nodeName === name) return p; return null; };
  const relsOf = async (zip, part) => {
    const i = part.lastIndexOf('/'), doc = parse(await Z.text(zip, part.slice(0, i + 1) + '_rels/' + part.slice(i + 1) + '.rels')), map = {};
    if (doc) for (const r of all(doc, 'Relationship')) map[attr(r, 'Id')] = { target: attr(r, 'Target'), external: attr(r, 'TargetMode') === 'External' };
    return map;
  };
  const resolve = (part, target) => {
    if (target.charAt(0) === '/') return target.slice(1);
    const segs = part.split('/');
    segs.pop();
    for (const s of target.split('/')) { if (s === '..') segs.pop(); else if (s && s !== '.') segs.push(s); }
    return segs.join('/');
  };
  const WEAK = /^(image|picture|photo|graphic|img|logo|untitled|screenshot|chart|diagram)\s*\d*$|\.(png|jpe?g|gif|bmp|tiff?|svg|webp|emf|wmf)$|description automatically generated/i;
  const VAGUE = /^(click here|here|link|this link|more|read more|learn more|this|click)$/i;
  const BARE = /^(https?:\/\/|www\.)\S+$/i;
  const lum = (hex) => { const c = [0, 2, 4].map((i) => parseInt(hex.substr(i, 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (D.ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); });
  const HEX = /^[0-9a-f]{6}$/i;
  const HIGHLIGHT = { yellow: 'FFFF00', green: '00FF00', cyan: '00FFFF', magenta: 'FF00FF', blue: '0000FF', red: 'FF0000', darkBlue: '000080', darkCyan: '008080', darkGreen: '008000', darkMagenta: '800080', darkRed: '800000', darkYellow: '808000', darkGray: '808080', lightGray: 'C0C0C0', black: '000000', white: 'FFFFFF' };
  const fresh = (kind) => ({ kind, title: '', findings: [], pictures: [], tables: [], stats: {}, canTitle: false });
  const coreTitle = async (zip, out) => {
    const text = await Z.text(zip, 'docProps/core.xml'), core = text ? parse(text) : null;
    out.title = core ? clean((all(core, 'dc:title')[0] || {}).textContent) : '';
    out.canTitle = !!core && /xmlns:dc=/.test(text) && /<\/cp:coreProperties>/.test(text);
    if (!out.title) out.findings.push({ rule: 'title', level: 'fix', where: 'The whole file', note: '' });
  };

  const checkDocx = async (zip) => {
    const part = 'word/document.xml', doc = parse(await Z.text(zip, part));
    if (!doc || doc.documentElement.nodeName !== 'w:document') throw new Error('unreadable');
    const out = fresh('docx'), add = (rule, level, where, note) => out.findings.push({ rule, level, where, note: note || '' });
    const rel = await relsOf(zip, part), styles = parse(await Z.text(zip, 'word/styles.xml')), level = {};
    if (styles) for (const s of all(styles, 'w:style')) {
      const m = /^heading (\d)$/i.exec(attr(kid(s, 'w:name'), 'w:val')), ol = s.getElementsByTagName('w:outlineLvl')[0];
      if (m) level[attr(s, 'w:styleId')] = +m[1];
      else if (ol && /^[0-8]$/.test(attr(ol, 'w:val')) && attr(s, 'w:type') === 'paragraph') level[attr(s, 'w:styleId')] = +attr(ol, 'w:val') + 1;
    }
    await coreTitle(zip, out);
    const textOf = (el) => all(el, 'w:t').filter((t) => !within(t, 'mc:Fallback')).map((t) => t.textContent).join('');
    const paras = all(doc, 'w:p').filter((p) => !within(p, 'mc:Fallback'));
    const texts = paras.map((p) => clean(textOf(p)));
    // headings
    const heads = [];
    paras.forEach((p, i) => {
      const pPr = kid(p, 'w:pPr'), st = kid(pPr, 'w:pStyle'), ol = kid(pPr, 'w:outlineLvl');
      let lv = st ? level[attr(st, 'w:val')] || 0 : 0;
      if (!lv && ol && /^[0-8]$/.test(attr(ol, 'w:val'))) lv = +attr(ol, 'w:val') + 1;
      if (lv && texts[i]) heads.push({ level: lv, text: cut(texts[i], 80), at: i });
    });
    const words = texts.join(' ').split(' ').filter(Boolean).length;
    if (!heads.length && words >= 150) add('headings-none', 'fix', 'The whole document', words + ' words and no heading');
    heads.forEach((h, i) => { const prev = i ? heads[i - 1].level : 0; if (h.level > prev + 1) add('heading-skip', 'fix', 'Heading: ' + h.text, (prev ? 'Heading ' + prev : 'The start') + ' is followed by Heading ' + h.level); });
    const isHead = new Set(heads.map((h) => h.at));
    const bold = (r) => { const b = kid(kid(r, 'w:rPr'), 'w:b'); return !!b && !off(b); };
    let fake = 0;
    paras.forEach((p, i) => {
      if (isHead.has(i) || within(p, 'w:tbl') || within(p, 'w:txbxContent')) return;
      const t = texts[i], runs = all(p, 'w:r').filter((r) => clean(textOf(r)));
      if (t.length >= 3 && t.length <= 80 && !/[.,;:]$/.test(t) && runs.length && runs.every(bold) && texts[i + 1] && texts[i + 1].length > t.length && fake++ < 8) add('heading-fake', 'look', cut(t, 80), '');
    });
    // lists made by hand, and empty lines
    const bullet = /^(?:[-*\u2022\u00b7\u2013\u2014]|\d{1,2}[.)]|[a-zA-Z][.)])\s+\S/;
    let run = [], blanks = 0, groups = 0, lists = 0;
    const endList = () => { if (run.length >= 2 && lists++ < 8) add('list-fake', 'look', cut(run[0], 60), run.length + ' lines in a row'); run = []; };
    paras.forEach((p, i) => {
      const pPr = kid(p, 'w:pPr'), inTable = !!within(p, 'w:tbl');
      if (!inTable && !kid(pPr, 'w:numPr') && bullet.test(texts[i])) run.push(texts[i]); else endList();
      const empty = !texts[i] && !p.getElementsByTagName('w:drawing').length && !p.getElementsByTagName('w:pict').length && !p.getElementsByTagName('w:br').length && !p.getElementsByTagName('w:sectPr').length && !inTable;
      if (empty) blanks++; else { if (blanks >= 3) groups++; blanks = 0; }
    });
    endList();
    if (blanks >= 3) groups++;
    if (groups) add('blank-lines', 'look', 'The whole document', groups + (groups === 1 ? ' place' : ' places') + ' with three or more empty lines in a row');
    // links
    for (const a of all(doc, 'w:hyperlink')) {
      if (within(a, 'mc:Fallback')) continue;
      const t = clean(textOf(a));
      if (VAGUE.test(t)) add('link-vague', 'fix', 'Link: ' + t, '');
      else if (BARE.test(t)) add('link-url', 'look', 'Link: ' + cut(t, 70), '');
    }
    // tables
    const tbls = all(doc, 'w:tbl');
    tbls.forEach((t, k) => {
      if (within(t, 'mc:Fallback')) return;
      const rows = kids(t, 'w:tr'), cells = kids(rows[0], 'w:tc'), n = out.tables.length + 1;
      const first = cut(cells.map((c) => clean(textOf(c))).join(' | '), 120), where = 'Table ' + n + (first ? ': ' + first : '');
      const has = kids(kid(rows[0], 'w:trPr'), 'w:tblHeader').some((x) => !off(x));
      const needs = rows.length >= 2 && cells.length >= 2 && !has;
      out.tables.push({ n, where, first, header: has, needs, fix: needs ? { type: 'header', part, index: k, count: tbls.length } : null });
      if (needs) add('table-header', 'fix', where, '');
      if (all(t, 'w:gridSpan').some((g) => +attr(g, 'w:val') > 1) || t.getElementsByTagName('w:vMerge').length) add('table-merged', 'look', where, '');
      if (within(t, 'w:tbl')) add('table-nested', 'look', where, '');
    });
    // pictures, charts and other drawings
    const props = all(doc, 'wp:docPr');
    props.forEach((d, k) => {
      const holder = d.parentNode, blip = holder.getElementsByTagName('a:blip')[0], rid = attr(blip, 'r:embed');
      const boxed = holder.getElementsByTagName('w:txbxContent').length > 0;
      const uri = attr(holder.getElementsByTagName('a:graphicData')[0], 'uri');
      const kind = holder.getElementsByTagName('pic:pic').length ? 'Picture' : /chart/.test(uri) ? 'Chart' : /diagram/.test(uri) ? 'Diagram' : 'Drawing';
      if (boxed || attr(d, 'hidden') === '1') return;
      const decorative = all(holder, 'adec:decorative').some((x) => attr(x, 'val') === '1');
      const alt = clean(attr(d, 'descr')), p = within(d, 'w:p'), at = paras.indexOf(p), n = out.pictures.length + 1;
      const near = cut([texts[at - 1], texts[at], texts[at + 1]].filter(Boolean).join(' '), 300);
      const media = rid && rel[rid] && !rel[rid].external ? resolve(part, rel[rid].target) : '';
      const where = kind + ' ' + n + (near ? ', near: ' + cut(near, 70) : '');
      const state = decorative ? 'decorative' : !alt ? 'none' : WEAK.test(alt) ? 'weak' : 'ok';
      out.pictures.push({ n, kind, where, alt, state, media, near, fix: { type: 'alt', part, tag: 'wp:docPr', index: k, count: props.length } });
      if (state === 'none') add('alt', 'fix', where, '');
      else if (state === 'weak') add('alt-weak', 'fix', where, 'It says: ' + cut(alt, 80));
    });
    // contrast of text with a color of its own
    let low = 0;
    for (const r of all(doc, 'w:r')) {
      if (within(r, 'mc:Fallback')) continue;
      const rPr = kid(r, 'w:rPr'), col = attr(kid(rPr, 'w:color'), 'w:val'), t = clean(textOf(r));
      if (!t || !HEX.test(col)) continue;
      const shade = (el) => { const f = attr(kid(el, 'w:shd'), 'w:fill'); return HEX.test(f) ? f : ''; };
      const bg = shade(rPr) || HIGHLIGHT[attr(kid(rPr, 'w:highlight'), 'w:val')] || shade(kid(within(r, 'w:p'), 'w:pPr')) || shade(kid(within(r, 'w:tc'), 'w:tcPr')) || 'FFFFFF';
      const size = +attr(kid(rPr, 'w:sz'), 'w:val') || 0, big = size >= 36 || (size >= 28 && bold(r)), cr = ratio(col, bg);
      if (cr < (big ? 3 : 4.5) && low++ < 6) add('contrast', 'fix', 'Text: ' + cut(t, 50), 'Contrast ' + cr.toFixed(1) + ' to 1, color ' + col.toUpperCase() + ' on ' + bg.toUpperCase());
    }
    const boxes = all(doc, 'w:txbxContent').filter((x) => !within(x, 'mc:Fallback')).length;
    if (boxes) add('textbox', 'look', 'The whole document', boxes + (boxes === 1 ? ' text box' : ' text boxes'));
    if (styles && !all(styles, 'w:lang').some((l) => attr(l, 'w:val'))) add('lang', 'look', 'The whole document', '');
    out.stats = { words, headings: heads.length, pictures: out.pictures.length, tables: out.tables.length };
    return out;
  };

  const checkPptx = async (zip) => {
    const main = 'ppt/presentation.xml', pres = parse(await Z.text(zip, main));
    if (!pres || pres.documentElement.nodeName !== 'p:presentation') throw new Error('unreadable');
    const out = fresh('pptx'), add = (rule, level, where, note) => out.findings.push({ rule, level, where, note: note || '' });
    const prel = await relsOf(zip, main);
    const slides = all(pres, 'p:sldId').map((s) => prel[attr(s, 'r:id')]).filter(Boolean).map((r) => resolve(main, r.target));
    await coreTitle(zip, out);
    const seen = {};
    let media = 0;
    for (let n = 0; n < slides.length; n++) {
      const part = slides[n], doc = parse(await Z.text(zip, part)), tree = doc && doc.getElementsByTagName('p:spTree')[0];
      if (!tree) continue;
      const rel = await relsOf(zip, part), slide = 'Slide ' + (n + 1);
      const txt = (el) => clean(all(el, 'a:t').map((t) => t.textContent).join(' '));
      const titleSp = all(tree, 'p:sp').find((sp) => /^(title|ctrTitle)$/.test(attr(kid(sp.getElementsByTagName('p:nvPr')[0], 'p:ph'), 'type')));
      const title = titleSp ? txt(titleSp) : '';
      if (!title) add('slide-title', 'fix', slide, titleSp ? 'The title is empty' : 'There is no title');
      else { const key = title.toLowerCase(); if (seen[key]) add('slide-title-dup', 'look', slide + ': ' + cut(title, 60), 'Same title as slide ' + seen[key]); else seen[key] = n + 1; }
      const top = Array.from(tree.children).filter((c) => /^p:(sp|pic|graphicFrame|grpSp)$/.test(c.nodeName));
      const firstText = top.find((s) => txt(s));
      if (title && firstText && firstText !== titleSp && !firstText.contains(titleSp)) add('order', 'look', slide + ': ' + cut(title, 60), 'Read first: ' + cut(txt(firstText), 60));
      const props = all(doc, 'p:cNvPr');
      const picture = (el, kind, hasMedia) => {
        const d = el.getElementsByTagName('p:cNvPr')[0];
        if (!d || attr(d, 'hidden') === '1') return;
        const decorative = all(el, 'adec:decorative').some((x) => attr(x, 'val') === '1');
        const alt = clean(attr(d, 'descr')), rid = attr(el.getElementsByTagName('a:blip')[0], 'r:embed'), num = out.pictures.length + 1;
        const where = slide + ', ' + kind.toLowerCase() + ' ' + num + (title ? ' (' + cut(title, 50) + ')' : '');
        const state = decorative ? 'decorative' : !alt ? 'none' : WEAK.test(alt) ? 'weak' : 'ok';
        out.pictures.push({ n: num, kind, where, alt, state, media: hasMedia && rid && rel[rid] && !rel[rid].external ? resolve(part, rel[rid].target) : '', near: cut(title + ' ' + txt(tree), 300), fix: { type: 'alt', part, tag: 'p:cNvPr', index: props.indexOf(d), count: props.length } });
        if (state === 'none') add('alt', 'fix', where, '');
        else if (state === 'weak') add('alt-weak', 'fix', where, 'It says: ' + cut(alt, 80));
      };
      for (const pic of all(tree, 'p:pic')) picture(pic, 'Picture', true);
      for (const gf of all(tree, 'p:graphicFrame')) { const uri = attr(gf.getElementsByTagName('a:graphicData')[0], 'uri'); if (/chart/.test(uri)) picture(gf, 'Chart', false); else if (/diagram/.test(uri)) picture(gf, 'Diagram', false); }
      const tbls = all(doc, 'a:tbl');
      tbls.forEach((t, k) => {
        const rows = kids(t, 'a:tr'), cells = kids(rows[0], 'a:tc'), num = out.tables.length + 1;
        const first = cut(cells.map((c) => txt(c)).join(' | '), 120), where = slide + ', table ' + num + (first ? ': ' + first : '');
        const has = /^(1|true)$/.test(attr(kid(t, 'a:tblPr'), 'firstRow')), needs = rows.length >= 2 && cells.length >= 2 && !has;
        out.tables.push({ n: num, where, first, header: has, needs, fix: needs ? { type: 'pheader', part, index: k, count: tbls.length } : null });
        if (needs) add('table-header', 'fix', where, '');
        if (all(t, 'a:tc').some((c) => +attr(c, 'gridSpan') > 1 || +attr(c, 'rowSpan') > 1)) add('table-merged', 'look', where, '');
      });
      for (const a of all(doc, 'a:hlinkClick')) {
        const r = a.parentNode && a.parentNode.nodeName === 'a:rPr' ? a.parentNode.parentNode : null, t = r ? txt(r) : '';
        if (VAGUE.test(t)) add('link-vague', 'fix', slide + ', link: ' + t, '');
        else if (BARE.test(t)) add('link-url', 'look', slide + ', link: ' + cut(t, 70), '');
      }
      const sizes = all(doc, 'a:rPr').filter((p) => /^\d+$/.test(attr(p, 'sz')) && +attr(p, 'sz') < 1800 && p.parentNode.nodeName === 'a:r' && txt(p.parentNode)).map((p) => +attr(p, 'sz') / 100);
      if (sizes.length) add('small-text', 'look', slide, 'Smallest text: ' + Math.min.apply(null, sizes) + ' points');
      const clips = doc.getElementsByTagName('a:videoFile').length + doc.getElementsByTagName('a:audioFile').length;
      if (clips) { media += clips; add('media', 'look', slide, clips + (clips === 1 ? ' clip' : ' clips')); }
    }
    out.stats = { slides: slides.length, pictures: out.pictures.length, tables: out.tables.length, media };
    return out;
  };

  // What kind of file this is and what is in it. Throws: unreadable (not a Word or PowerPoint file Anuvak can read) | damaged | too large | protected
  D.check = async (zip) => {
    if (Z.has(zip, 'word/document.xml')) return checkDocx(zip);
    if (Z.has(zip, 'ppt/presentation.xml')) return checkPptx(zip);
    throw new Error('unreadable');
  };

  // ----- writing -----
  const esc = (s, forAttr) => { s = String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/\s+/g, ' ').trim().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); return forAttr ? s.replace(/"/g, '&quot;') : s; };
  // Where the start tags of one element name are in the text of a part: [[from, to], ...], in the order of the file.
  const tagsOf = (text, tag, from) => {
    const out = [], re = new RegExp('<' + tag + '(?=[\\s>/])', 'g');
    re.lastIndex = from || 0;
    let m;
    while ((m = re.exec(text))) {
      let i = m.index + m[0].length, q = '';
      for (; i < text.length; i++) { const ch = text[i]; if (q) { if (ch === q) q = ''; } else if (ch === '"' || ch === "'") q = ch; else if (ch === '>') break; }
      out.push([m.index, i + 1]);
      re.lastIndex = i + 1;
    }
    return out;
  };
  const setAttr = (tag, name, value) => {
    const re = new RegExp('(\\s' + name + '\\s*=\\s*)("[^"]*"|\'[^\']*\')');
    if (re.test(tag)) return tag.replace(re, (m, a) => a + '"' + value + '"');
    return tag.replace(/\s*(\/?)>$/, (m, slash) => ' ' + name + '="' + value + '"' + slash + '>');
  };
  const splice = (text, from, to, put) => text.slice(0, from) + put + text.slice(to);
  const edit = (text, fix) => {
    if (fix.type === 'alt') {
      const tags = tagsOf(text, fix.tag);
      if (tags.length !== fix.count || !tags[fix.index]) return null;
      const t = tags[fix.index];
      return splice(text, t[0], t[1], setAttr(text.slice(t[0], t[1]), 'descr', esc(fix.text, true)));
    }
    if (fix.type === 'header') {
      const tbls = tagsOf(text, 'w:tbl');
      if (tbls.length !== fix.count || !tbls[fix.index]) return null;
      const row = tagsOf(text, 'w:tr', tbls[fix.index][1])[0];
      if (!row || text[row[1] - 2] === '/') return null;
      let p = row[1];
      const next = (name) => { const m = /^\s*/.exec(text.slice(p, p + 200))[0].length; return text.substr(p + m, name.length + 1) === '<' + name && /[\s>/]/.test(text[p + m + name.length + 1]) ? tagsOf(text, name, p)[0] : null; };
      const ex = next('w:tblPrEx');
      if (ex) { if (text[ex[1] - 2] === '/') p = ex[1]; else { const end = text.indexOf('</w:tblPrEx>', ex[1]); if (end < 0) return null; p = end + 12; } }
      const pr = next('w:trPr');
      if (!pr) return splice(text, p, p, '<w:trPr><w:tblHeader/></w:trPr>');
      if (text[pr[1] - 2] === '/') return splice(text, pr[0], pr[1], '<w:trPr><w:tblHeader/></w:trPr>');
      const end = text.indexOf('</w:trPr>', pr[1]);
      if (end < 0) return null;
      const old = tagsOf(text.slice(0, end), 'w:tblHeader', pr[1])[0];
      return old ? splice(text, old[0], old[1], '<w:tblHeader/>') : splice(text, pr[1], pr[1], '<w:tblHeader/>');
    }
    if (fix.type === 'pheader') {
      const tbls = tagsOf(text, 'a:tbl');
      if (tbls.length !== fix.count || !tbls[fix.index]) return null;
      const p = tbls[fix.index][1], pr = /^\s*<a:tblPr[\s>/]/.test(text.slice(p, p + 200)) ? tagsOf(text, 'a:tblPr', p)[0] : null;
      return pr ? splice(text, pr[0], pr[1], setAttr(text.slice(pr[0], pr[1]), 'firstRow', '1')) : splice(text, p, p, '<a:tblPr firstRow="1"/>');
    }
    if (fix.type === 'title') {
      const title = esc(fix.text, false);
      if (!title || !/xmlns:dc=/.test(text)) return null;
      if (/<dc:title\s*\/>/.test(text)) return text.replace(/<dc:title\s*\/>/, () => '<dc:title>' + title + '</dc:title>');
      if (/<dc:title[^>]*>[\s\S]*?<\/dc:title>/.test(text)) return text.replace(/(<dc:title[^>]*>)[\s\S]*?(<\/dc:title>)/, (m, a, b) => a + title + b);
      const end = text.lastIndexOf('</cp:coreProperties>');
      return end < 0 ? null : splice(text, end, end, '<dc:title>' + title + '</dc:title>');
    }
    return null;
  };
  D.edit = edit;   // for the tests
  // Writes the fixes into a copy. fixes: [{ type, part?, tag?, index?, count?, text? }]. Gives { blob, done, failed }.
  D.apply = async (zip, fixes) => {
    const byPart = {}, dec = new TextEncoder();
    let done = 0;
    const failed = [];
    for (const f of fixes) (byPart[f.type === 'title' ? 'docProps/core.xml' : f.part] = byPart[f.type === 'title' ? 'docProps/core.xml' : f.part] || []).push(f);
    const changes = {};
    for (const part of Object.keys(byPart)) {
      let text = await Z.text(zip, part);
      if (text == null) { failed.push.apply(failed, byPart[part]); continue; }
      for (const f of byPart[part]) { const next = edit(text, f); if (next == null) failed.push(f); else { text = next; done++; } }
      parse(text);   // the changed part still has to be well formed, or nothing is written
      changes[part] = dec.encode(text);
    }
    return { blob: done ? await Z.write(zip, changes) : null, done, failed };
  };
})();
