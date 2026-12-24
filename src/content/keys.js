// Anuvak keyboard layer: the command table, the screen reader modifier (Insert, or a chord
// such as Ctrl+Alt), browse mode key interception, input help and the speech settings ring.
(() => {
  'use strict';
  const AK = globalThis.__anuvak;
  if (!AK || AK.keys) return;
  const S = AK.speech, R = AK.reader;
  const K = (AK.keys = { passNext: false, help: false });
  const ui = () => AK.ui;

  const ring = { i: 0, items: ['rate', 'pitch', 'volume', 'punctuation'] };
  const PUNCT = ['none', 'some', 'most', 'all'];
  const ringSay = () => {
    const k = ring.items[ring.i], v = AK.settings[k];
    R.say([k + ' ' + (typeof v === 'number' ? Math.round(v * 100) + ' percent' : v)]);
  };
  const ringAdjust = (d) => {
    const k = ring.items[ring.i], st = AK.settings;
    if (k === 'punctuation') AK.saveSetting(k, PUNCT[AK.clamp(PUNCT.indexOf(st[k]) + d, 0, 3)]);
    else {
      const lim = { rate: [0.5, 4], pitch: [0, 2], volume: [0, 1] }[k];
      AK.saveSetting(k, Math.round(AK.clamp(st[k] + d * 0.1, lim[0], lim[1]) * 10) / 10);
    }
    ringSay();
  };
  const toggle = (key, label) => { AK.saveSetting(key, !AK.settings[key]); R.say([label + (AK.settings[key] ? ' on' : ' off')]); };
  const qn = (type, arg) => [(e) => R.quickNav(type, 1, arg), (e) => R.quickNav(type, -1, arg)];
  // Translation into the chosen speech language, on and off. The language itself is chosen in the options.
  const translation = () => {
    const st = AK.settings, T = AK.tr;
    if (st.speakIn) { AK.saveSetting('speakInLast', st.speakIn); AK.saveSetting('speakIn', ''); R.say(['translation off']); return; }
    if (!T || !T.has()) { R.say(['This browser cannot translate inside Anuvak. Use the Translate command of the browser, and Anuvak reads the result.']); return; }
    if (!st.speakInLast) { R.say(['Choose a speech language in the Anuvak options first.']); return; }
    AK.saveSetting('speakIn', st.speakInLast);
    R.say(['translation on, ' + T.nameOf(st.speakInLast)]);
  };

  // [id, keys, description, mode, handler]. mode: g = both modes, b = browse mode only.
  // In key specs SR is the screen reader modifier. Several specs can be listed, separated by spaces.
  const C = [
    ['srKey', 'Ctrl+;', 'Screen reader key for the next key press. For browsers and keyboards where Control+Alt and Insert do not work', 'g', () => K.lockNext()],
    ['toggleMode', 'SR+space', 'Switch between browse mode and focus mode', 'g', () => R.setMode(R.mode === 'browse' ? 'focus' : 'browse', false)],
    ['sayAll', 'SR+arrowdown SR+a', 'Say all: read continuously from the cursor', 'g', () => R.sayAll()],
    ['readLine', 'SR+arrowup SR+l', 'Read the current line', 'g', () => R.readLine({ force: null })],
    ['title', 'SR+t', 'Read the page title', 'g', () => R.reportTitle()],
    ['reportFocus', 'SR+tab', 'Report the element that has keyboard focus', 'g', () => R.reportFocus()],
    ['elements', 'SR+f7 SR+u', 'Open the elements list (links, headings, form fields, buttons, landmarks)', 'g', () => ui().elementsList()],
    ['find', 'SR+Ctrl+f SR+Shift+f', 'Find text on the page', 'g', () => ui().prompt('Find', R.lastFind, (v) => R.find(v, 1))],
    ['findNext', 'SR+f3 SR+g', 'Find the next match', 'g', () => (R.lastFind ? R.find(R.lastFind, 1) : R.say(['nothing to find']))],
    ['findPrev', 'SR+Shift+f3 SR+Shift+g', 'Find the previous match', 'g', () => (R.lastFind ? R.find(R.lastFind, -1) : R.say(['nothing to find']))],
    ['refresh', 'SR+f5 SR+r', 'Rebuild the browse mode document', 'g', () => { AK.buffer.dirty = true; R.lines(); R.say(['refreshed']); }],
    ['inputHelp', 'SR+1', 'Input help: press keys to hear what they do', 'g', () => { K.help = !K.help; R.say(['input help ' + (K.help ? 'on. Press any key to hear its command. Press Escape to finish.' : 'off')]); }],
    ['passNext', 'SR+f2', 'Pass the next key straight to the page', 'g', () => { K.passNext = true; R.say(['pass next key through']); }],
    ['format', 'SR+f', 'Report font and formatting at the cursor', 'g', () => R.reportFormat()],
    ['location', 'SR+w', 'Report where the cursor is in the page', 'g', () => R.reportLocation()],
    ['punctuation', 'SR+p', 'Cycle the punctuation level', 'g', () => { const st = AK.settings; AK.saveSetting('punctuation', PUNCT[(PUNCT.indexOf(st.punctuation) + 1) % 4]); R.say(['punctuation ' + st.punctuation]); }],
    ['speechViewer', 'SR+Shift+v', 'Show or hide the speech viewer', 'g', () => toggle('speechViewer', 'speech viewer')],
    ['brailleViewer', 'SR+Shift+b', 'Show or hide the braille viewer', 'g', () => toggle('brailleViewer', 'braille viewer')],
    ['highlight', 'SR+Shift+h', 'Show or hide the cursor highlight', 'g', () => toggle('highlight', 'highlight')],
    ['mouse', 'SR+m', 'Turn mouse tracking on or off', 'g', () => toggle('mouseTracking', 'mouse tracking')],
    ['translate', 'SR+Shift+t', 'Turn translation into your speech language on or off', 'g', () => translation()],
    ['aiDescribe', 'SR+Shift+i', 'AI help: describe the picture at the cursor, or what is on the screen', 'g', () => (AK.ai ? AK.ai.describe() : R.say(['AI help is not available here']))],
    ['aiSummary', 'SR+Shift+y', 'AI help: sum up this page, or the selected text', 'g', () => (AK.ai ? AK.ai.summary() : R.say(['AI help is not available here']))],
    ['aiRepeat', 'SR+Shift+l', 'AI help: say the last AI answer again', 'g', () => (AK.ai ? AK.ai.repeat() : R.say(['AI help is not available here']))],
    ['letters', 'SR+Shift+space', 'Turn single letter navigation on or off', 'g', () => toggle('singleLetterNav', 'single letter navigation')],
    ['ringNext', 'SR+Ctrl+arrowright SR+Shift+arrowright', 'Speech settings ring: next setting', 'g', () => { ring.i = (ring.i + 1) % ring.items.length; ringSay(); }],
    ['ringPrev', 'SR+Ctrl+arrowleft SR+Shift+arrowleft', 'Speech settings ring: previous setting', 'g', () => { ring.i = (ring.i + ring.items.length - 1) % ring.items.length; ringSay(); }],
    ['ringUp', 'SR+Ctrl+arrowup SR+Shift+arrowup', 'Speech settings ring: increase', 'g', () => ringAdjust(1)],
    ['ringDown', 'SR+Ctrl+arrowdown SR+Shift+arrowdown', 'Speech settings ring: decrease', 'g', () => ringAdjust(-1)],
    ['options', 'SR+n', 'Open Anuvak options and keyboard help', 'g', () => { AK.send({ t: 'openOptions' }); R.say(['opening options']); }],
    ['pageCheck', 'SR+Shift+a', 'Check this page for accessibility, content, SEO and privacy issues', 'g', () => { if (AK.audit) AK.audit.runAndReport(); else R.say(['page checker not available here']); }],
    ['readView', 'SR+Shift+o', 'Open the reading view: the main text of this page, read aloud with the sentence and the word marked', 'g', () => (AK.read ? AK.read.open() : R.say(['the reading view is not available here']))],
    ['dictate', 'SR+Shift+d', 'Dictate into the text field that has the focus. A window of Anuvak listens, on this device only', 'g', () => (AK.dictate ? AK.dictate.open() : R.say(['dictation is not available here']))],
    ['pdfOpen', 'SR+Shift+p', 'Open the PDF in this tab in the Anuvak PDF reader', 'g', () => {
      if (document.contentType === 'application/pdf') AK.send({ t: 'openPdf', url: location.href.replace(/[#&]anuvak=original/, '') });
      else R.say(['this tab is not a PDF']);
    }],
    ['markStart', 'SR+f9', 'Mark the start of text to copy', 'g', () => { R.lines(); R.mark = { line: R.line, off: R.off }; R.say(['start marked']); }],
    ['copyFromMark', 'SR+f10', 'Copy from the start marker to the cursor', 'g', () => { if (!R.mark) { R.say(['no start marker']); return; } R.sel = R.mark; R.copy(R.selectedText()); }],
    ['readRow', 'SR+Ctrl+Alt+arrowleft SR+Shift+r', 'Read the current table row', 'g', () => R.readRowOrColumn(true)],
    ['readColumn', 'SR+Ctrl+Alt+arrowup SR+Shift+c', 'Read the current table column', 'g', () => R.readRowOrColumn(false)],

    ['lineDown', 'arrowdown', 'Next line', 'b', () => R.moveLine(1)],
    ['lineUp', 'arrowup', 'Previous line', 'b', () => R.moveLine(-1)],
    ['charRight', 'arrowright', 'Next character', 'b', () => R.moveChar(1)],
    ['charLeft', 'arrowleft', 'Previous character', 'b', () => R.moveChar(-1)],
    ['wordRight', 'Ctrl+arrowright Alt+arrowright', 'Next word', 'b', () => R.moveWord(1)],
    ['wordLeft', 'Ctrl+arrowleft Alt+arrowleft', 'Previous word', 'b', () => R.moveWord(-1)],
    ['lineStart', 'home', 'Start of line', 'b', () => R.moveLineEdge(-1)],
    ['lineEnd', 'end', 'End of line', 'b', () => R.moveLineEdge(1)],
    ['top', 'Ctrl+home Meta+arrowup', 'Top of the page', 'b', () => R.moveDoc(-1)],
    ['bottom', 'Ctrl+end Meta+arrowdown', 'Bottom of the page', 'b', () => R.moveDoc(1)],
    ['pageDown', 'pagedown', 'Move down a page of lines', 'b', () => R.movePage(1)],
    ['pageUp', 'pageup', 'Move up a page of lines', 'b', () => R.movePage(-1)],
    ['activate', 'enter', 'Activate the link, button or control at the cursor', 'b', () => R.activate()],
    ['activateSpace', 'space', 'Activate the control at the cursor', 'b', () => R.activate()],
    ['tabNext', 'tab', 'Move focus to the next focusable element after the cursor', 'b', () => R.tab(1)],
    ['tabPrev', 'Shift+tab', 'Move focus to the previous focusable element before the cursor', 'b', () => R.tab(-1)],
    ['cellRight', 'Ctrl+Alt+arrowright', 'Table: next column', 'b', () => R.tableMove(0, 1)],
    ['cellLeft', 'Ctrl+Alt+arrowleft', 'Table: previous column', 'b', () => R.tableMove(0, -1)],
    ['cellDown', 'Ctrl+Alt+arrowdown', 'Table: next row', 'b', () => R.tableMove(1, 0)],
    ['cellUp', 'Ctrl+Alt+arrowup', 'Table: previous row', 'b', () => R.tableMove(-1, 0)],
    ['firstCol', 'Ctrl+Alt+home', 'Table: first column', 'b', () => R.tableMove(0, -1, true)],
    ['lastCol', 'Ctrl+Alt+end', 'Table: last column', 'b', () => R.tableMove(0, 1, true)],
    ['firstRow', 'Ctrl+Alt+pageup', 'Table: first row', 'b', () => R.tableMove(-1, 0, true)],
    ['lastRow', 'Ctrl+Alt+pagedown', 'Table: last row', 'b', () => R.tableMove(1, 0, true)],
    ['containerEnd', ',', 'Move past the end of the current list, table or other container', 'b', () => R.containerEdge(1)],
    ['containerStart', 'Shift+,', 'Move to the start of the current container', 'b', () => R.containerEdge(-1)],
    ['selRight', 'Shift+arrowright', 'Select the next character', 'b', () => R.select(() => R.moveChar(1))],
    ['selLeft', 'Shift+arrowleft', 'Select the previous character', 'b', () => R.select(() => R.moveChar(-1))],
    ['selWordRight', 'Ctrl+Shift+arrowright Alt+Shift+arrowright', 'Select the next word', 'b', () => R.select(() => R.moveWord(1))],
    ['selWordLeft', 'Ctrl+Shift+arrowleft Alt+Shift+arrowleft', 'Select the previous word', 'b', () => R.select(() => R.moveWord(-1))],
    ['selDown', 'Shift+arrowdown', 'Select to the next line', 'b', () => R.select(() => R.moveLine(1))],
    ['selUp', 'Shift+arrowup', 'Select to the previous line', 'b', () => R.select(() => R.moveLine(-1))],
    ['selAll', 'Ctrl+a Meta+a', 'Select the whole page', 'b', () => R.selectAll()],
    ['copy', 'Ctrl+c Meta+c', 'Copy the selected text', 'b', () => (R.sel ? R.copy(R.selectedText()) : false)]
  ];
  // Single letter navigation: letter jumps forward, Shift+letter jumps backward.
  const LETTERS = [
    ['h', 'heading'], ['k', 'link'], ['f', 'formField'], ['b', 'button'], ['e', 'edit'], ['c', 'comboBox'], ['r', 'radio'], ['x', 'checkBox'],
    ['l', 'list'], ['i', 'listItem'], ['t', 'table'], ['g', 'graphic'], ['d', 'landmark'], ['m', 'frame'], ['s', 'separator'], ['q', 'blockQuote'],
    ['o', 'embedded'], ['n', 'nonLinked'], ['p', 'paragraph'], ['u', 'link']
  ];
  for (const [key, type] of LETTERS) {
    const label = R.QN[type].label, [fwd, back] = qn(type);
    C.push(['next_' + key, key, 'Next ' + label, 'q', fwd], ['prev_' + key, 'Shift+' + key, 'Previous ' + label, 'q', back]);
  }
  for (let n = 1; n <= 6; n++) {
    const [fwd, back] = qn('heading', n);
    C.push(['h' + n, String(n), 'Next heading at level ' + n, 'q', fwd], ['ph' + n, 'Shift+' + n, 'Previous heading at level ' + n, 'q', back]);
  }
  C.push(['visited', 'v', 'Visited links cannot be told apart by a browser extension', 'q', () => R.say(['browsers hide which links are visited, use K for all links'])]);
  K.commands = C;

  const maps = { g: new Map(), b: new Map(), q: new Map() };
  const DEFAULT_KEYS = new Map(C.map((c) => [c[0], c[1]]));
  // Builds the key tables. Defaults go in first and the person's own choices last, so a chosen key always
  // wins, and it is taken away from whichever command had it before.
  const bind = () => {
    for (const k in maps) maps[k].clear();
    const custom = AK.settings.customKeys || {}, own = (c) => Object.prototype.hasOwnProperty.call(custom, c[0]);
    for (const c of C) c[1] = own(c) ? String(custom[c[0]] || '') : DEFAULT_KEYS.get(c[0]);
    for (const c of C) if (!own(c)) for (const spec of c[1].split(' ')) if (spec) maps[c[3]].set(spec.toLowerCase(), c);
    for (const c of C) if (own(c)) for (const spec of c[1].split(' ')) if (spec) { for (const k in maps) maps[k].delete(spec.toLowerCase()); maps[c[3]].set(spec.toLowerCase(), c); }
  };
  bind();
  K.bind = bind;
  K.defaultKeys = (id) => DEFAULT_KEYS.get(id);
  AK.on('settings', (diff) => { if ('customKeys' in diff) bind(); });

  // ----- access keys of the page -----
  // A browser acts on an access key of the page before any script sees the key press, and no script can stop it. On a Mac
  // the browsers use Control+Option for access keys, which is also the screen reader key of Anuvak there. On a page such as
  // Wikipedia, Screen reader key+Shift+V opened the editor instead of the speech viewer. Other computers have the same clash
  // when the screen reader key is set to Alt+Shift: Chromium acts on Alt with or without Shift, Firefox on Alt+Shift.
  // While Anuvak is on and the two clash, the access keys that one of the commands uses are taken off the page and kept in
  // the memory of this script, so that nothing on the page carries the name of Anuvak. They come back when Anuvak is
  // switched off or the screen reader key changes. Seen in Chrome 159
  // on a Mac on December 22, 2026. Access keys inside a shadow root are not reached.
  const clash = () => !!AK.settings.enabled && !AK.sitePaused && (AK.isMac ? AK.settings.chord === 'ctrlalt' : AK.settings.chord === 'altshift');
  // The letters, digits and signs that follow the screen reader key in one of the commands.
  const srKeys = () => {
    const out = new Set();
    for (const c of C) for (const spec of String(c[1] || '').toLowerCase().split(' ')) {
      if (spec.indexOf('sr+') !== 0) continue;
      const last = spec.slice(spec.lastIndexOf('+') + 1);
      if (last.length === 1) out.add(last);
    }
    return out;
  };
  // element -> the access key that was taken off it
  const kept = new Map();
  K.keptAccessKey = (el) => kept.get(el) || '';
  K.keptAccessKeys = () => Array.from(kept.keys()).filter((el) => el.isConnected);
  // Changes only what is not yet as it should be, so that a second call changes nothing on the page.
  // Returns how many access keys are set aside on this page.
  K.accessKeys = (giveBack) => {
    try {
      const on = !giveBack && clash(), used = on ? srKeys() : null;
      // Browsers differ in how they read the value: the whole of it, its first character, or one of several keys.
      const hits = (v) => { const t = String(v || '').trim().toLowerCase(); return !!t && (used.has(t) || used.has(t[0]) || t.split(/\s+/).some((k) => used.has(k))); };
      let aside = 0;
      for (const [el, v] of Array.from(kept)) {
        if (!el.isConnected) { kept.delete(el); continue; }   // gone from the page
        const again = el.hasAttribute('accesskey');
        if (on && !again && hits(v)) { aside++; continue; }
        if (!again) el.setAttribute('accesskey', v);   // a value the page has set since then stays as the page set it
        kept.delete(el);
      }
      if (!on) return 0;
      for (const el of document.querySelectorAll('[accesskey]')) {
        const v = el.getAttribute('accesskey');
        if (!hits(v)) continue;
        kept.set(el, v);
        el.removeAttribute('accesskey');
        aside++;
      }
      return aside;
    } catch (e) { return 0; }   // a page that forbids the change keeps its access keys
  };
  let akTimer = null;
  const akSoon = () => { if (akTimer) return; akTimer = setTimeout(() => { akTimer = null; K.accessKeys(); }, 250); };
  AK.on('ready', () => K.accessKeys());
  AK.on('settings', (diff) => { if ('enabled' in diff || 'chord' in diff || 'customKeys' in diff || 'pausedSites' in diff) K.accessKeys(); });
  AK.on('mutated', () => { if (clash()) akSoon(); });
  // An extension that is reloaded or removed leaves this script behind: the page gets its access keys back.
  AK.on('dead', () => K.accessKeys(true));
  // The options page uses this to learn the next key the person presses. null means Escape.
  let capture = null;
  K.capture = (fn) => { capture = fn; };

  // ----- key normalisation -----
  const CODE_KEYS = { Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`', Space: 'space' };
  const keyName = (e) => {
    const k = e.key || '';
    if (k === ' ' || k === 'Spacebar') return 'space';
    if (k.length === 1 && !e.altKey && /[a-z0-9,]/i.test(k)) return k.toLowerCase();
    const code = e.code || '';
    if (/^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase();
    if (/^Digit\d$/.test(code)) return code.slice(5);
    if (CODE_KEYS[code]) return CODE_KEYS[code];
    return k.toLowerCase();
  };
  K.keyName = keyName;
  const MODS = new Set(['control', 'shift', 'alt', 'meta', 'insert', 'capslock', 'altgraph', 'os', 'fn', 'dead', 'unidentified', 'process']);
  let insertDown = false, capsDown = false, shiftAlone = false;
  const swallowed = new Set();

  // ----- the screen reader key as a prefix -----
  // Press the lock key, let go, then press the command key: Control+Semicolon then T is the same as
  // Insert+T. It needs no modifier that a page can fail to see, so it works where Control+Alt does not.
  let srOnce = false, srTimer = 0;
  const unlock = () => { srOnce = false; clearTimeout(srTimer); };
  K.lockNext = () => { srOnce = true; clearTimeout(srTimer); srTimer = setTimeout(unlock, 6000); R.say(['screen reader key']); };
  // The first key a command is on now, as stored (for example ctrl+;). Empty when the command has no key.
  K.keyFor = (id) => { const c = C.find((x) => x[0] === id); return c && c[1] ? c[1].split(' ')[0].toLowerCase() : ''; };

  // ----- browsers that hide modifier keys -----
  // With resist fingerprinting (Tor Browser, Mullvad Browser, a Firefox setting) a web page gets no key events
  // for Control, Shift and Alt, and Alt is never reported for letters and digits. Control+Alt+T then looks
  // like Control+T, so Control+Alt cannot be the screen reader key. The pattern is: keys arrive with a
  // modifier flag set, twice and well apart, and no modifier key was ever seen going down or up.
  let modKeyEvents = 0, firstOrphan = 0;
  K.hiddenModifiers = false;
  const REAL_MODS = new Set(['control', 'shift', 'alt', 'meta', 'altgraph', 'os']);
  const watchModifiers = (e, key) => {
    if (REAL_MODS.has(key)) { modKeyEvents++; return; }
    if (K.hiddenModifiers || modKeyEvents || e.repeat || !e.isTrusted || !(e.ctrlKey || e.shiftKey || e.altKey || e.metaKey)) return;
    const now = Date.now();
    if (!firstOrphan) { firstOrphan = now; return; }
    if (now - firstOrphan < 1500) return;
    K.hiddenModifiers = true;
    AK.emit('hiddenmods');
  };

  const resolve = (e, key) => {
    let sr = insertDown || (AK.settings.chord === 'capslock' && capsDown) || srOnce;
    let ctrl = e.ctrlKey, alt = e.altKey, shift = e.shiftKey;
    const meta = e.metaKey;
    if (!sr) {
      const chord = AK.settings.chord;
      // AltGr on a Windows keyboard arrives as Control+Alt. It types characters such as @ and the euro sign
      // on many layouts, so it must never count as the screen reader key.
      let altGr = false;
      try { altGr = !!(e.getModifierState && e.getModifierState('AltGraph')); } catch (err) { altGr = false; }
      if (chord === 'ctrlalt' && ctrl && alt && !altGr && !(key.startsWith('arrow') && !shift) && !['home', 'end', 'pageup', 'pagedown'].includes(key)) { sr = true; ctrl = alt = false; }
      else if (chord === 'altshift' && alt && shift) { sr = true; alt = shift = false; }
    }
    return (sr ? 'sr+' : '') + (ctrl ? 'ctrl+' : '') + (alt ? 'alt+' : '') + (shift ? 'shift+' : '') + (meta ? 'meta+' : '') + key;
  };
  const eat = (e) => { e.preventDefault(); e.stopImmediatePropagation(); swallowed.add(e.code || e.key); };
  const printable = (e, key) => !e.ctrlKey && !e.metaKey && !e.altKey && (key.length === 1 || key === 'space');
  const pretty = (spec) => spec.replace(/\+/g, ' ').replace('sr', 'screen reader key').replace(/arrow(\w+)/, '$1 arrow');

  const onKeyDown = (e) => {
    if (capture && AK.alive && !e.isComposing) {
      const k = keyName(e);
      if (k === 'insert') { insertDown = true; eat(e); return; }
      if (k === 'capslock') { capsDown = true; return; }
      if (MODS.has(k)) return;
      const fn = capture;
      capture = null;
      eat(e);
      fn(k === 'escape' ? null : resolve(e, k));
      return;
    }
    if (!AK.ready || !AK.settings.enabled || !AK.alive) return;
    if (e.isComposing || e.keyCode === 229) return;
    const key = keyName(e);
    watchModifiers(e, key);
    AK.userActed = true;
    if (key === 'insert') { insertDown = true; eat(e); return; }
    if (key === 'capslock') { capsDown = true; return; }
    if (MODS.has(key)) {
      if (key === 'control') { R.stopSayAll(); S.stop(); }
      shiftAlone = key === 'shift';
      return;
    }
    shiftAlone = false;
    const spec = resolve(e, key);
    const modal = ui() && ui().modal;
    if (modal) {
      if (modal.onKey(e, key)) eat(e);
      else { e.stopImmediatePropagation(); if (printable(e, key) && e.key.length === 1) S.speakChar(e.key); }
      return;
    }
    if (K.passNext) { K.passNext = false; unlock(); return; }
    const find = (s) => maps.g.get(s) || (R.mode === 'browse' ? maps.b.get(s) || (AK.settings.singleLetterNav ? maps.q.get(s) : null) : null);
    let cmd = find(spec);
    if (srOnce) {
      if (e.repeat) { eat(e); return; }   // the lock key held down
      // The key after the lock key. Control may still be held from the lock key itself; that is forgiven.
      if (!cmd && spec.startsWith('sr+ctrl+')) cmd = find('sr+' + spec.slice(8));
      if (!cmd || cmd[0] !== 'srKey') unlock();
      if (!cmd && !K.help) { eat(e); R.say([key === 'escape' ? 'cancelled' : 'no command on screen reader key ' + pretty(spec.replace(/^sr\+/, ''))]); return; }
    }
    if (K.help) {
      eat(e);
      if (key === 'escape' || (cmd && cmd[0] === 'inputHelp')) { K.help = false; R.say(['input help off']); return; }
      R.say([pretty(spec), cmd ? cmd[2] : 'no command']);
      return;
    }
    if (cmd) {
      if (cmd[0] !== 'sayAll') R.stopSayAll();
      if (!/^sel|^copy|^markStart/.test(cmd[0])) R.sel = null;
      let handled;
      try { handled = cmd[4](e); } catch (err) { console.error('[Anuvak]', cmd[0], err); handled = true; }
      if (handled !== false) eat(e);
      return;
    }
    if (R.mode === 'focus') {
      if (key === 'escape' && !e.ctrlKey && !e.altKey && !e.metaKey) { R.stopSayAll(); R.setMode('browse', false); eat(e); return; }
      AK.focus.onKey(e);
      return;
    }
    // Browse mode: stray letters must not reach page shortcuts or type into fields.
    if (printable(e, key) && AK.settings.singleLetterNav) { R.stopSayAll(); S.stop(); eat(e); }
  };
  const onKeyUp = (e) => {
    const key = keyName(e);
    if (REAL_MODS.has(key)) modKeyEvents++;
    if (key === 'insert') { insertDown = false; if (AK.ready && AK.settings.enabled) { e.preventDefault(); e.stopImmediatePropagation(); } return; }
    if (key === 'capslock') { capsDown = false; return; }
    if (key === 'shift' && shiftAlone && AK.ready && AK.settings.enabled) { shiftAlone = false; S.togglePause(); return; }
    const id = e.code || e.key;
    if (swallowed.has(id)) { swallowed.delete(id); e.preventDefault(); e.stopImmediatePropagation(); }
  };
  const onKeyPress = (e) => { if (swallowed.has(e.code || e.key)) { e.preventDefault(); e.stopImmediatePropagation(); } };

  // A script of a web page can make key events of its own. Anuvak acts only on key presses that come from the browser,
  // so that a page cannot run commands, answer a question for the person or spend their money. The pages of Anuvak
  // itself, such as the self-test, may send keys of their own. K.down and K.up exist for them and for the tests, and a
  // web page cannot reach them.
  const real = (fn) => (e) => { if (e.isTrusted || AK.isExt) fn(e); };
  window.addEventListener('keydown', real(onKeyDown), true);
  window.addEventListener('keyup', real(onKeyUp), true);
  window.addEventListener('keypress', real(onKeyPress), true);
  K.down = onKeyDown;
  K.up = onKeyUp;
  window.addEventListener('blur', () => { insertDown = capsDown = shiftAlone = false; swallowed.clear(); unlock(); });

  // Run a command by id (used by the popup and the background shortcut).
  // Commands from the Anuvak menu. The page tools also work while the screen reader is switched off.
  const TOOLS = ['readView', 'dictate', 'pageCheck', 'pdfOpen', 'options'];
  K.run = (id) => { const c = C.find((x) => x[0] === id); if (c && AK.ready && (AK.settings.enabled || TOOLS.indexOf(id) >= 0)) c[4]({}); };
})();
