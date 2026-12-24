// Anuvak document checker, the page. The person chooses a Word or PowerPoint file. It is read in this page
// (zip.js, check.js), on this device: it is not sent anywhere, not handed to the background and not kept.
// Fixes that the person typed or ticked are written into a copy, which the browser saves like a download.
// The original file is never changed. A description of a picture can be drafted by the AI of the browser
// when AI help is set to the model on this device. A picture from a file never goes to a service.
(() => {
  'use strict';
  const AK = globalThis.__anuvak, Z = AK.zip, D = AK.docs, I = AK.ai;
  const $ = (x) => document.getElementById(x);
  const h = (tag, props, kids) => {
    const el = document.createElement(tag);
    for (const k in props || {}) {
      const v = props[k];
      if (k === 'text') el.textContent = v; else if (k === 'class') el.className = v; else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, ''); else if (v !== false && v != null) el.setAttribute(k, v);
    }
    for (const c of kids || []) el.append(c);
    return el;
  };
  const status = (text) => { $('status').textContent = text; };
  const WHY = {
    'not a zip file': 'This is not a Word or PowerPoint file that Anuvak can read. Older files that end in .doc or .ppt have to be saved as .docx or .pptx first.',
    'unreadable': 'Anuvak cannot read this file. It checks Word files that end in .docx and PowerPoint files that end in .pptx.',
    'too large': 'This file is too large for Anuvak to check.',
    'protected': 'This file is protected with a password. Remove the password first.',
    'damaged': 'This file is damaged, or it is written in a way that Anuvak does not read.'
  };
  const AI_WHY = {
    off: 'AI help is off. To get drafts, set AI help to the model of the browser in the options of Anuvak.',
    deviceonly: 'Drafts are made only by the model of the browser on this computer, so that pictures from your files are not sent anywhere. Set AI help to that model in the options of Anuvak.',
    none: 'This browser has no AI model of its own.', unavailable: 'The AI model of the browser cannot run on this computer.',
    download: 'The AI model of the browser is not on this computer yet. You can download it in the options of Anuvak, under AI help.',
    downloading: 'The browser is still downloading its AI model. Try again later.', busy: 'The AI is busy with another request. Try again in a moment.',
    stopped: 'Stopped.', unsupported: 'The AI model of the browser cannot look at pictures on this computer.'
  };
  const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml' };
  const MIME = { docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
  const APP = { docx: 'Word', pptx: 'PowerPoint' };
  const MAX_SHOWN = 40;
  let cur = null, ai = '', saved = null;
  const count = (res, level) => res.findings.filter((f) => f.level === level).length;
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const aiMode = async () => { try { const st = I && (await I.ask({ op: 'status' })); return (st && st.mode) || ''; } catch (e) { return ''; } };
  const enable = () => { $('save').disabled = !collect().length; };

  // A draft of a description, by the model of the browser on this device.
  const draft = async (p, img, box, btn, note) => {
    btn.disabled = true;
    note.textContent = 'The AI of the browser is looking at the picture.';
    let data = '';
    try {
      const scale = Math.min(1, 768 / Math.max(img.naturalWidth, img.naturalHeight, 1)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * scale)); c.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const g = c.getContext('2d');
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      data = img.naturalWidth ? c.toDataURL('image/jpeg', 0.85) : '';
    } catch (e) { data = ''; }
    if (!data) { note.textContent = 'This picture cannot be shown here, so the AI cannot look at it.'; btn.disabled = false; return; }
    let r = null;
    try { r = await I.ask({ op: 'alt', image: data, near: p.near }); } catch (e) { r = null; }
    btn.disabled = false;
    if (r && r.ok && r.text) { box.value = r.text; box.classList.add('draft'); note.textContent = 'A draft by the AI of the browser, made on this computer. Read it and correct it, because it can be wrong.'; enable(); }
    else note.textContent = AI_WHY[r && r.why] || 'The AI of the browser could not describe this picture.';
  };

  const pictureItem = async (p) => {
    const box = h('textarea', { id: 'alt-' + p.n, rows: '2', oninput: () => { box.classList.remove('draft'); enable(); } });
    const note = h('p', { class: 'muted', id: 'alt-note-' + p.n, text: p.state === 'weak' ? 'It says now: ' + p.alt : '' });
    const item = h('div', { class: 'item' }, [h('p', { text: p.where })]);
    let img = null;
    const type = TYPES[(p.media.split('.').pop() || '').toLowerCase()];
    if (p.media && type) {
      try {
        const bytes = await Z.read(cur.zip, p.media, 30e6);
        if (bytes) { const url = URL.createObjectURL(new Blob([bytes], { type })); cur.urls.push(url); img = h('img', { src: url, alt: 'The ' + p.kind.toLowerCase() + ' that needs a description' }); item.append(img); }
      } catch (e) { img = null; }
    }
    if (!img && p.kind === 'Picture') item.append(h('p', { class: 'muted', text: 'This picture cannot be shown here. Open the file to see it.' }));
    item.append(h('label', { for: 'alt-' + p.n, text: 'Description of this ' + p.kind.toLowerCase() + ', for people who cannot see it' }), box);
    if (img && ai === 'device') { const btn = h('button', { type: 'button', class: 'ai-draft', id: 'alt-ai-' + p.n, text: 'Draft a description with the AI of this browser' }); btn.addEventListener('click', () => draft(p, img, box, btn, note)); item.append(btn); }
    item.append(note);
    return item;
  };

  const render = async () => {
    const res = cur.res, fix = $('fix'), list = $('list');
    fix.textContent = ''; list.textContent = '';
    const st = res.stats, parts = res.kind === 'docx' ? [plural(st.words, 'word', 'words'), plural(st.headings, 'heading', 'headings')] : [plural(st.slides, 'slide', 'slides')];
    parts.push(plural(st.pictures, 'picture or chart', 'pictures and charts'), plural(st.tables, 'table', 'tables'));
    $('sum').textContent = (res.kind === 'docx' ? 'Word document' : 'PowerPoint presentation') + (res.title ? ' with the title ' + res.title : ' without a title') + ': ' + parts.join(', ') + '. ' +
      plural(count(res, 'fix'), 'thing', 'things') + ' to fix and ' + plural(count(res, 'look'), 'thing', 'things') + ' to look at.';
    // What can be written into a copy: the title, descriptions of pictures, header rows of tables.
    if (!res.title && res.canTitle) fix.append(h('div', { class: 'item' }, [h('label', { for: 'fix-title', text: 'Title of the file' }), h('input', { id: 'fix-title', type: 'text', maxlength: '200', oninput: enable })]));
    const need = res.pictures.filter((p) => p.state === 'none' || p.state === 'weak');
    for (const p of need.slice(0, MAX_SHOWN)) fix.append(await pictureItem(p));
    if (need.length > MAX_SHOWN) fix.append(h('p', { class: 'muted', text: 'The first ' + MAX_SHOWN + ' of ' + need.length + ' pictures are shown. Save a copy, then check the copy for the rest.' }));
    for (const t of res.tables.filter((x) => x.needs)) {
      const box = h('input', { id: 'hdr-' + t.n, type: 'checkbox', onchange: enable });
      fix.append(h('div', { class: 'item' }, [h('p', { text: t.where }), h('label', { for: 'hdr-' + t.n }, [box, ' The first row of this table holds the names of the columns'])]));
    }
    const any = fix.children.length > 0;
    $('fix-note').textContent = any ? 'Fill in what you want fixed, then save a corrected copy. Leave empty what you want to do yourself in ' + APP[res.kind] + '.' +
      (need.length && ai !== 'device' ? ' Anuvak can draft descriptions of pictures when AI help is set to the model of the browser on this computer.' : '')
      : 'Nothing in this file is of the kind Anuvak can write for you. What it found is listed below with the steps to fix it.';
    $('save').hidden = !any;
    for (const rule of Object.keys(D.RULES)) {
      const hits = res.findings.filter((f) => f.rule === rule);
      if (!hits.length) continue;
      const info = D.RULES[rule], ul = h('ul');
      for (const f of hits.slice(0, MAX_SHOWN)) ul.append(h('li', { text: f.where + (f.note ? '. ' + f.note : '') }));
      if (hits.length > MAX_SHOWN) ul.append(h('li', { text: 'And ' + (hits.length - MAX_SHOWN) + ' more.' }));
      list.append(h('section', { 'data-rule': rule }, [h('h3', {}, [h('span', { class: 'fixlevel', text: hits[0].level === 'fix' ? 'Fix: ' : 'Look at: ' }), info[0] + ' (' + hits.length + ')']), h('p', { class: 'why', text: info[1] }), h('p', { class: 'how', text: 'How to fix it: ' + info[2] }), ul]));
    }
    if (!res.findings.length) list.append(h('p', { text: 'Nothing was found.' }));
    $('result').hidden = false;
    enable();
  };

  const collect = () => {
    const fixes = [];
    if (!cur) return fixes;
    const t = $('fix-title');
    if (t && t.value.trim()) fixes.push({ type: 'title', text: t.value });
    for (const p of cur.res.pictures) { const el = $('alt-' + p.n); if (el && el.value.trim()) fixes.push(Object.assign({}, p.fix, { text: el.value })); }
    for (const tb of cur.res.tables) { const el = $('hdr-' + tb.n); if (el && el.checked && tb.fix) fixes.push(tb.fix); }
    return fixes;
  };

  const save = async () => {
    const fixes = collect();
    if (!cur || !fixes.length) return;
    status('Writing the corrected copy.');
    let out = null, after = null;
    try { out = await D.apply(cur.zip, fixes); } catch (e) { out = null; }
    if (!out || !out.blob) { status('The corrected copy could not be written. Your file is unchanged.'); return; }
    // The copy is opened and checked again before it is handed over, so that what is saved is a file that can be read.
    try { after = await D.check(Z.open(await out.blob.arrayBuffer())); } catch (e) { after = null; }
    if (!after) { status('The corrected copy did not pass its own check, so it was not saved. Your file is unchanged.'); return; }
    const name = cur.name.replace(/(\.[A-Za-z]+)$/, '-accessible$1'), blob = new Blob([out.blob], { type: MIME[cur.res.kind] });
    const url = URL.createObjectURL(blob), a = h('a', { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    saved = { name, done: out.done, failed: out.failed.length, before: count(cur.res, 'fix'), after: count(after, 'fix'), blob };
    status('Saved ' + name + ' with ' + plural(out.done, 'fix', 'fixes') + '.' + (out.failed.length ? ' ' + plural(out.failed.length, 'fix', 'fixes') + ' could not be written.' : '') +
      ' Things to fix went from ' + saved.before + ' to ' + saved.after + '. Your original file is unchanged. Open the copy in ' + APP[cur.res.kind] + ' and look it over.');
  };

  const load = async (name, buffer) => {
    for (const u of (cur && cur.urls) || []) URL.revokeObjectURL(u);
    cur = null; saved = null;
    $('result').hidden = true;
    name = String(name || 'file').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(-120);
    status('Reading ' + name + '.');
    let zip = null, res = null;
    try { zip = Z.open(buffer); res = await D.check(zip); } catch (e) { status(WHY[e && e.message] || WHY.damaged); return false; }
    cur = { name, zip, res, urls: [] };
    ai = await aiMode();
    await render();
    const fix = count(res, 'fix'), look = count(res, 'look');
    status(fix + look === 0 ? 'Anuvak found nothing to fix in ' + name + '. Its checks do not find everything, so also use Review, Check Accessibility in ' + APP[res.kind] + '.'
      : 'Checked ' + name + ': ' + plural(fix, 'thing', 'things') + ' to fix and ' + plural(look, 'thing', 'things') + ' to look at.');
    return true;
  };

  $('file').addEventListener('change', async () => { const f = $('file').files && $('file').files[0]; if (f) await load(f.name, await f.arrayBuffer()); });
  document.addEventListener('dragover', (e) => { e.preventDefault(); });
  document.addEventListener('drop', async (e) => { e.preventDefault(); const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) await load(f.name, await f.arrayBuffer()); });
  $('save').addEventListener('click', save);
  // for the tests
  AK.docsView = { load, state: () => ({ open: !!cur, ai, kind: cur ? cur.res.kind : '', findings: cur ? cur.res.findings.map((f) => f.rule + '|' + f.level + '|' + f.where + '|' + f.note) : [], status: $('status').textContent, saved: saved ? { name: saved.name, done: saved.done, failed: saved.failed, before: saved.before, after: saved.after } : null }), result: () => (cur ? cur.res : null), savedBytes: async () => (saved ? Array.from(new Uint8Array(await saved.blob.arrayBuffer())) : null) };
})();
