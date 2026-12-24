// Anuvak AI help, page part: describes the picture at the cursor and sums up the page.
// It runs only when the person presses one of its commands, and it is off until it is turned on in
// the options. This file talks to the background worker of Anuvak and to nobody else: it makes no
// network request. With the setting On this computer, the model that the browser runs on this
// device does the work and nothing leaves the computer. With the setting With my own key, Anuvak
// says where the picture or the text will go and waits for a yes before anything is sent.
(() => {
  'use strict';
  const AK = globalThis.__anuvak;
  if (!AK || AK.ai) return;
  const S = AK.speech, R = AK.reader, B = AK.buffer;
  const I = (AK.ai = { busy: null, last: null, warned: false });
  const GRAPHIC = 'img, svg, canvas, video, picture, figure, [role="img"], [role="figure"], input[type="image"]';
  // Never part of the text that is summed up: scripts, what the person typed into fields, hidden parts, Anuvak itself.
  const SKIP = 'script, style, noscript, template, input, textarea, select, option, [contenteditable=""], [contenteditable="true"], [aria-hidden="true"]';
  const AROUND = 'nav, header, footer, aside, [role="navigation"], [role="banner"], [role="contentinfo"], [role="complementary"], [role="search"]';
  const MAX_TEXT = 60000;
  const WHY = {
    off: 'AI help is off. To turn it on, open the Anuvak options and go to AI help.',
    declined: 'Nothing was sent.',
    nowindow: 'Anuvak could not open its window for the question, so nothing was sent. In the Anuvak options, under AI help, set the question to appear in the page.',
    none: 'This browser has no built-in AI that Anuvak can use. The Anuvak options, under AI help, say what else is possible.',
    unavailable: 'This computer cannot run the built-in AI of the browser. The Anuvak options, under AI help, say what it needs.',
    download: 'The AI model is not on this computer yet. Open the Anuvak options, go to AI help and choose Get the AI model.',
    downloading: 'The browser is still downloading the AI model. Try again in a few minutes.',
    silent: 'The built-in AI of the browser did not answer.',
    unsupported: 'The built-in AI of the browser cannot do this on this computer.',
    long: 'This is more text than the AI can take in.',
    short: 'There is too little text here to sum up.',
    capture: 'Anuvak could not take a picture of the page.',
    slow: 'The AI did not answer in time.',
    failed: 'The AI gave no answer. Try again.',
    busy: 'The AI is still working on the last request.',
    private: 'AI help with your own key stays off in private windows.',
    nocloud: 'AI help with your own key is not part of this copy of Anuvak.',
    nokey: 'No key is saved. Open the Anuvak options, go to AI help and enter your key.',
    nomodel: 'No AI model is chosen. Open the Anuvak options, go to AI help and choose a model.',
    endpoint: 'The address of your AI server is missing or not allowed. Check it in the Anuvak options, under AI help.',
    consent: 'Firefox has not been allowed to send what you ask about yet. Open the Anuvak options, go to AI help and choose Allow sending in Firefox.',
    auth: 'The AI service did not accept your key. Check the key in the Anuvak options, under AI help.',
    quota: 'The AI service says the limit of your key is reached. Try again later.',
    limit: 'Anuvak stopped here: its own limit of requests to the AI service is reached. The limit protects your account from runaway use. It is set in the Anuvak options, under AI help.',
    network: 'The AI service could not be reached.',
    refused: 'The AI service turned the request down.',
    denied: 'That is not allowed from here.'
  };
  const why = (res) => {
    if (!res) return 'AI help is not available here.';
    if (res.why === 'lang') return 'The AI of this computer reads English, Spanish, Japanese, German and French. This page is in ' + (res.detail || 'another language') + '.';
    return WHY[res.why] || WHY.failed;
  };
  const ask = (msg) => AK.send(Object.assign({ t: 'ai' }, msg));
  const base = (l) => String(l || '').toLowerCase().split(/[-_]/)[0];
  // The language the answer should come in: the chosen speech language, else the language of the browser.
  const wantLang = () => base(AK.settings.speakIn) || base(navigator.language) || 'en';
  const frame = () => new Promise((res) => {
    let done = false;
    const fin = () => { if (!done) { done = true; res(); } };
    try { requestAnimationFrame(() => requestAnimationFrame(fin)); } catch (e) { /* no frames here */ }
    setTimeout(fin, 250);
  });
  // The highlight, the viewers and the touch controls of Anuvak lie over the page. They step aside for the picture.
  const hide = (on) => {
    const host = AK.uiHost;
    if (!host) return;
    try { if (on) host.style.setProperty('visibility', 'hidden', 'important'); else host.style.removeProperty('visibility'); } catch (e) { /* gone */ }
  };

  // ----- which picture -----
  const big = (el) => { const r = el.getBoundingClientRect(); return r.width >= 16 && r.height >= 16; };
  I.target = () => {
    let at = null;
    try { const seg = R.lines().length ? R.curSeg() : null; at = seg ? B.elementOf(seg) : null; } catch (e) { at = null; }
    for (const c of [at, AK.activeEl()]) {
      if (!c || !c.closest || c === document.body || c === document.documentElement) continue;
      let g = c.closest(GRAPHIC);
      if (!g && c.querySelectorAll) {
        // A link or button around a picture, or a figure: the largest picture inside it.
        let area = 0;
        for (const x of c.querySelectorAll(GRAPHIC)) { const r = x.getBoundingClientRect(); if (r.width * r.height > area && big(x)) { area = r.width * r.height; g = x; } }
      }
      if (g && g.localName === 'picture') g = g.querySelector('img') || g;
      if (g && big(g)) return g;
    }
    return null;
  };
  // Where the element is in the picture of the tab, in CSS pixels of the top window. null: out of reach.
  I.place = (el) => {
    const r = el.getBoundingClientRect();
    let x = r.left, y = r.top, win = window;
    try {
      while (win !== win.top) {
        const fe = win.frameElement;   // null when the frame belongs to another site
        if (!fe) return null;
        const fr = fe.getBoundingClientRect();
        x += fr.left + fe.clientLeft; y += fr.top + fe.clientTop;
        win = win.parent;
      }
    } catch (e) { return null; }
    const vw = win.innerWidth, vh = win.innerHeight;
    const x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(vw, x + r.width), y1 = Math.min(vh, y + r.height);
    if (x1 - x0 < 16 || y1 - y0 < 16) return null;
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, vw, vh, cut: (x1 - x0) * (y1 - y0) < r.width * r.height * 0.9 };
  };
  const altOf = (el) => {
    if (!el) return '';
    try { return AK.clean((AK.a11y && AK.a11y.name ? AK.a11y.name(el) : '') || el.getAttribute('alt') || el.getAttribute('aria-label') || el.getAttribute('title') || '').slice(0, 200); } catch (e) { return ''; }
  };

  // ----- the text of the page -----
  const collect = (root, skipAround) => {
    const out = [];
    let size = 0, cut = false;
    const walk = (node) => {
      if (cut) return;
      if (node.nodeType === 3) {
        const t = node.nodeValue.replace(/\s+/g, ' ');
        if (t.trim()) { out.push(t); size += t.length; if (size > MAX_TEXT) cut = true; }
        return;
      }
      if (node.nodeType !== 1) return;
      if (node === AK.uiHost || node.matches(SKIP) || (skipAround && node.matches(AROUND))) return;
      let cs = null;
      try { cs = getComputedStyle(node); } catch (e) { cs = null; }
      if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return;
      const block = !cs || !/^inline/.test(cs.display);
      if (block) out.push('\n');
      if (node.localName === 'img') { const alt = AK.clean(node.getAttribute('alt')); if (alt) out.push(' (picture: ' + alt + ') '); return; }
      const kids = node.shadowRoot ? node.shadowRoot.childNodes : node.childNodes;
      for (let i = 0; i < kids.length; i++) walk(kids[i]);
      if (block) out.push('\n');
    };
    walk(root);
    return { text: out.join('').replace(/[ \t]*\n[ \t\n]*/g, '\n').replace(/[ \t]+/g, ' ').trim(), cut };
  };
  // The selection when there is one, else the main part of the page without menus, header and footer.
  I.pageText = () => {
    let sel = '';
    try { sel = (R.sel ? R.selectedText() : '') || String(window.getSelection() || ''); } catch (e) { sel = ''; }
    sel = sel.replace(/[ \t]+/g, ' ').trim();
    if (sel.length >= 80) return { text: sel.slice(0, MAX_TEXT), cut: sel.length > MAX_TEXT, selected: true };
    let root = null;
    try {
      root = document.querySelector('main, [role="main"]');
      if (!root) { const arts = document.querySelectorAll('article'); if (arts.length === 1) root = arts[0]; }
    } catch (e) { root = null; }
    let got = root ? collect(root, false) : null;
    if (!got || got.text.length < 400) { const all = collect(document.body || document.documentElement, true); if (!got || all.text.length > got.text.length) got = all; }
    if (got.text.length < 200) { const all = collect(document.body || document.documentElement, false); if (all.text.length > got.text.length) got = all; }
    return { text: got.text, cut: got.cut, selected: false };
  };
  // Before text goes to an AI service: email addresses and long numbers such as phone, card and account numbers
  // are replaced. This catches the common forms and not every form.
  I.redact = (text) => String(text)
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+/gi, '[email]')
    .replace(/(^|[^\d:\/])\d{3}-\d{2}-\d{4}(?![\d:])/g, '$1[number]')
    .replace(/(^|[^\d:\/.,])\+?(?:\d[ \t().-]{0,2}){9,}\d(?![:\d])/g, '$1[number]');

  // ----- asking first, when something is about to leave the computer -----
  // Resolves true for Send, false for Cancel, Escape or any other way the question goes away.
  const consent = (title) => new Promise((resolve) => {
    let settled = false;
    const settle = (v) => { if (!settled) { settled = true; resolve(v); } };
    const U = AK.ui;
    if (!U || !U.menu) { settle(false); return; }
    const m = U.menu(title, [{ label: 'Send', run: () => settle(true) }, { label: 'Cancel', run: () => settle(false) }]);
    const close = m.close;
    // Closing comes before the action of a button, so the no waits one turn for a yes.
    m.close = (silent) => { close(silent); setTimeout(() => settle(false), 0); };
    R.say([title, 'Send, 1 of 2', 'Press Enter to send, Escape to cancel.']);
  });

  // ----- running a request -----
  const begin = () => (I.busy = { stop: false, timers: [] });
  // Called when the model starts its work, so the wait is not announced while a question is still open.
  const tick = (job) => {
    job.timers.push(setTimeout(() => { if (I.busy === job) S.speak({ text: 'Still working.', raw: true }, { interrupt: false }); }, 9000));
    job.timers.push(setTimeout(() => { if (I.busy === job) S.speak({ text: 'Still working. Press the command again to stop.', raw: true }, { interrupt: false }); }, 32000));
  };
  const end = (job) => { for (const t of job.timers) clearTimeout(t); if (I.busy === job) I.busy = null; };
  const stopIfBusy = () => {
    if (!I.busy) return false;
    const job = I.busy;
    job.stop = true;
    end(job);
    ask({ op: 'cancel' });
    R.say(['AI stopped']);
    return true;
  };
  const answer = (kind, res) => {
    I.last = { kind, text: res.text, lang: res.lang || '', by: res.by || '', partial: !!res.partial };
    const label = kind === 'advice' ? 'AI advice.' : kind === 'summary' ? (res.partial ? 'AI summary of the first part of a long page.' : 'AI summary.') : 'AI description.';
    const items = [{ text: label, raw: true }, { text: res.text, lang: res.lang || '' }];
    if (!I.warned) { I.warned = true; items.push({ text: 'AI answers can be wrong.', raw: true }); }
    S.speak(items, { interrupt: true });
    AK.emit('ai', I.last);
  };
  const ready = async () => {
    const st = await ask({ op: 'status' });
    if (!st || !st.mode) { R.say(['AI help is not available here.']); return null; }
    if (st.mode !== 'device' && st.mode !== 'key') { R.say([WHY.off]); return null; }
    if (st.block) { R.say([WHY[st.block] || WHY.failed]); return null; }
    return st;
  };

  I.describe = async () => {
    if (stopIfBusy()) return;
    const st = await ready();
    if (!st) return;
    const el = I.target();
    let rect = null, what = 'screen';
    if (el) {
      try { el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); } catch (e) { try { el.scrollIntoView(); } catch (e2) { /* stays where it is */ } }
      await frame();
      rect = I.place(el);
      if (rect) what = 'picture';
      else if (!AK.isTop) { R.say(['Anuvak cannot look at pictures inside this embedded frame yet.']); return; }
    }
    const job = begin();
    try {
      R.say([what === 'picture' ? 'Looking at the picture.' : 'No picture at the cursor. Looking at what is on the screen.']);
      hide(true);
      let shot = null;
      try { await frame(); shot = await ask({ op: 'shot', rect }); } finally { hide(false); }
      if (job.stop) return;
      if (!shot || !shot.ok) { R.say([why(shot && shot.why ? shot : { why: 'capture' })]); return; }
      if (st.mode === 'key') {
        const thing = what === 'picture' ? 'this picture' : 'a picture of what is on your screen';
        if (st.ask && st.askWhere !== 'window') {
          const yes = await consent('Send ' + thing + ' to ' + st.name + '?');
          if (job.stop) return;
          if (!yes) { ask({ op: 'drop', id: shot.id }); R.say(['Nothing was sent.']); return; }
        }
        R.say([st.ask && st.askWhere === 'window' ? 'A window of Anuvak asks whether to send ' + thing + ' to ' + st.name + '.' : 'Sending ' + thing + ' to ' + st.name + '.']);
      }
      tick(job);
      const res = await ask({ op: 'describe', shot: shot.id, hint: altOf(el), lang: wantLang(), what });
      if (job.stop) return;
      if (!res || !res.ok) { if (!res || res.why !== 'stopped') R.say([why(res)]); return; }
      if (rect && rect.cut) res.text += ' Only the part of the picture that fits on the screen was looked at.';
      answer('description', res);
    } finally { end(job); }
  };

  I.summary = async () => {
    if (stopIfBusy()) return;
    const st = await ready();
    if (!st) return;
    const src = I.pageText();
    if (src.text.length < 200) { R.say([WHY.short]); return; }
    let from = '';
    try { from = AK.tr && AK.tr.pageLang ? (await AK.tr.pageLang()) || '' : ''; } catch (e) { from = ''; }
    from = base(from || (document.documentElement && document.documentElement.lang) || '');
    if (st.mode === 'device' && from && st.langs && st.langs.indexOf(from) < 0) {
      let name = from;
      try { name = (AK.tr && AK.tr.nameOf(from)) || from; } catch (e) { name = from; }
      R.say([why({ why: 'lang', detail: name })]);
      return;
    }
    const job = begin();
    try {
      let text = src.text;
      if (st.mode === 'key') {
        if (AK.settings.aiRedact !== false) text = I.redact(text);
        const thing = src.selected ? 'the selected text' : 'the text of this page';
        if (st.ask && st.askWhere !== 'window') {
          const yes = await consent('Send ' + thing + ' to ' + st.name + '?');
          if (job.stop) return;
          if (!yes) { R.say(['Nothing was sent.']); return; }
        }
        R.say([st.ask && st.askWhere === 'window' ? 'A window of Anuvak asks whether to send ' + thing + ' to ' + st.name + '.' : 'Sending ' + thing + ' to ' + st.name + '.']);
      } else R.say([src.selected ? 'Reading the selection.' : 'Reading the page.']);
      tick(job);
      const res = await ask({ op: 'summary', text, from: from || 'en', lang: wantLang(), cut: src.cut });
      if (job.stop) return;
      if (!res || !res.ok) { if (!res || res.why !== 'stopped') R.say([why(res)]); return; }
      answer('summary', res);
    } finally { end(job); }
  };

  // For the pages of Anuvak itself (the page report and the PDF reader), which ask the AI what to fix.
  I.ask = ask; I.why = why; I.confirm = consent; I.answer = answer; I.lang = wantLang;

  I.repeat = () => {
    if (!I.last) { R.say(['There is no AI answer yet.']); return; }
    S.speak([{ text: I.last.kind === 'advice' ? 'AI advice.' : I.last.kind === 'summary' ? 'AI summary.' : 'AI description.', raw: true }, { text: I.last.text, lang: I.last.lang }], { interrupt: true });
  };
})();
