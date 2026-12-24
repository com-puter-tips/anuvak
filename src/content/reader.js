// Anuvak reader: the virtual cursor and every browse mode command (line, word and character
// movement, say all, single letter navigation, tables, elements list data, find, selection, activation).
(() => {
  'use strict';
  const AK = globalThis.__anuvak;
  if (!AK || AK.reader) return;
  const A = AK.a11y, B = AK.buffer, S = AK.speech;
  const R = (AK.reader = { line: 0, off: 0, mode: 'browse', modeAuto: false, sayAllOn: false, quiet: false,
    lastContainers: [], lastFields: [], lastSeg: null, sel: null, mark: null, lastFind: '', expectFocus: null, lastActivated: null });

  // ----- buffer access with cursor re-anchoring after page changes -----
  const capture = () => {
    const l = B.lines[R.line];
    if (!l) return null;
    const s = l.segs[B.segAt(l, R.off)];
    return { node: s.node, raw: s.node.nodeType === 3 ? s.start + Math.max(0, R.off - s.off) : 0, line: R.line };
  };
  const restore = (a, ls) => {
    const loc = a.node.isConnected ? B.nodeMap.get(a.node) : null;
    if (!loc) { R.line = Math.min(a.line, Math.max(0, ls.length - 1)); R.off = 0; return; }
    let best = loc;
    for (let li = loc[0]; li < ls.length && li < loc[0] + 60; li++) {
      let found = false;
      ls[li].segs.forEach((s, si) => { if (s.node === a.node) { found = true; if (s.start == null || s.start <= a.raw) best = [li, si]; } });
      if (!found && li > loc[0]) break;
    }
    const s = ls[best[0]].segs[best[1]];
    R.line = best[0];
    R.off = s.off + (s.start == null ? 0 : AK.clamp(a.raw - s.start, 0, Math.max(0, s.text.length - 1)));
  };
  const lines = (R.lines = () => {
    const anchor = B.stale() && B.lines.length ? capture() : null;
    const ls = B.ensure();
    if (anchor) restore(anchor, ls);
    if (R.line >= ls.length) { R.line = Math.max(0, ls.length - 1); R.off = 0; }
    if (R.line < 0) R.line = 0;
    return ls;
  });
  const curLine = () => B.lines[R.line] || null;
  const curSeg = (R.curSeg = () => { const l = curLine(); return l ? l.segs[B.segAt(l, R.off)] : null; });
  const langHere = () => { const s = curSeg(); return s && AK.settings.autoLanguage ? A.langOf(s.node) : ''; };

  // ----- speech helpers -----
  const speak = (items, opts) => { if (!R.quiet) S.speak(items, opts); };
  const say = (R.say = (chunks, opts) => {
    const text = chunks.filter(Boolean).map((c) => S.process(String(c))).join(', ');
    speak({ text, raw: true, lang: opts && opts.lang }, opts);
  });
  const moved = () => { if (!R.quiet) AK.emit('cursor'); };

  const cellOf = (containers) => {
    for (let i = containers.length - 1; i >= 0; i--) {
      const r = A.role(containers[i]);
      if (B.CELLS.has(r)) return containers[i];
      if (r === 'table' || r === 'grid' || r === 'treegrid') return null;
    }
    return null;
  };
  // What changed between the last spoken position and a new line: containers left and entered, table coordinates.
  const context = (out, next, force) => {
    const prev = R.lastContainers || [];
    for (let i = prev.length - 1; i >= 0; i--) {
      if (next.indexOf(prev[i]) < 0) { const x = A.containerExit(A.role(prev[i])); if (x) out.push(x); }
    }
    for (const e of next) {
      if (prev.indexOf(e) < 0 || e === force) { const s = A.containerEnter(e); if (s) out.push(s); }
    }
    const pc = cellOf(prev), nc = cellOf(next);
    if (nc && nc !== pc) {
      const ni = A.cellInfo(nc);
      if (ni) {
        const pi = pc ? A.cellInfo(pc) : null, same = pi && pi.table === ni.table, hd = A.cellHeaders(ni, nc);
        if (!same || pi.r !== ni.r) out.push((hd.row ? hd.row + ' ' : '') + 'row ' + (ni.r + 1));
        if (!same || pi.c !== ni.c) out.push((hd.col ? hd.col + ' ' : '') + 'column ' + (ni.c + 1));
      }
    }
    R.lastContainers = next;
  };

  const fieldLabel = (e) => {
    const role = A.role(e);
    if (!role) return 'clickable';
    if (role === 'heading') return 'heading level ' + A.level(e, role);
    const lvl = role === 'treeitem' ? A.level(e, role) : 0;
    return [A.roleLabel(e, role), lvl ? 'level ' + lvl : '', A.states(e, role).join(' ')].filter(Boolean).join(' ');
  };
  const norm = (t) => (t || '').replace(/[\s:*]+$/g, '').trim().toLowerCase();
  const objSpeech = (l, i, li) => {
    const s = l.segs[i], name = norm(A.name(s.node));
    let noName = false;
    if (name && s.role !== 'img' && s.role !== 'link' && s.role !== 'button' && s.role !== 'heading' && s.role !== 'frame') {
      const prev = i > 0 ? l.segs[i - 1].text : (li > 0 ? B.lines[li - 1].text : '');
      const next = i + 1 < l.segs.length ? l.segs[i + 1].text : (B.lines[li + 1] ? B.lines[li + 1].text : '');
      noName = norm(prev) === name || norm(next) === name;   // the visible label is already in the buffer next to the control
    }
    return A.describe(s.node, { browse: true, noName });
  };
  // Speech for segments [from, to) of a line, announcing fields (link, heading) as they are entered.
  const segsSpeech = (l, li, from, to, pf) => {
    const out = [];
    pf = pf || [];
    for (let i = from; i < to; i++) {
      const s = l.segs[i];
      if (s.marker) { out.push(s.say); continue; }
      if (s.blank) { out.push('blank'); continue; }
      if (s.fields !== pf) { for (const e of s.fields) if (pf.indexOf(e) < 0) out.push(fieldLabel(e)); pf = s.fields; }
      out.push(s.obj ? objSpeech(l, i, li) : s.text.trim());
    }
    return out.filter(Boolean).join(' ');
  };
  const lineSpeech = (li) => { const l = B.lines[li]; return segsSpeech(l, li, 0, l.segs.length) || 'blank'; };

  // Read the line under the cursor, with any context change since the last thing spoken.
  R.readLine = (opts) => {
    opts = opts || {};
    const ls = lines(), l = ls[R.line];
    if (!l) { say(['no content']); return; }
    const chunks = (opts.pre || []).slice();
    context(chunks, l.containers, opts.force);
    chunks.push(lineSpeech(R.line));
    R.lastFields = l.segs[B.segAt(l, R.off)].fields;
    R.lastSeg = l.segs[B.segAt(l, R.off)];
    say(chunks, { lang: langHere(), interrupt: opts.interrupt });
    if (AK.settings.roleSounds) {
      const roles = new Set();
      for (const s of l.segs) { if (s.role) roles.add(s.role); for (const f of s.fields || []) if (f && f.nodeType === 1) roles.add(A.role(f)); }
      S.earcon(roles.has('heading') ? 'heading' : roles.has('link') ? 'link' : '');
    }
    moved();
  };

  const atEdge = (d) => {
    if (R.quiet) return false;
    if (!AK.isTop && !AK.isExt) { AK.send({ t: 'toTab', payload: { t: 'frameExit', depth: AK.depth, dir: d } }); return false; }
    S.earcon('edge');
    say([d < 0 ? 'top' : 'bottom']);
    return false;
  };

  // ----- line, character and word movement -----
  R.moveLine = (d) => {
    const ls = lines();
    if (!ls.length) { say(['no content']); return false; }
    const n = R.line + d;
    if (n < 0 || n >= ls.length) return atEdge(d);
    R.line = n; R.off = 0;
    R.readLine();
    return true;
  };
  R.movePage = (d) => {
    const ls = lines();
    if (!ls.length) return false;
    const n = AK.clamp(R.line + d * (parseInt(AK.settings.linesPerPage, 10) || 25), 0, ls.length - 1);
    if (n === R.line) return atEdge(d);
    R.line = n; R.off = 0;
    R.readLine();
    return true;
  };
  R.moveDoc = (d) => {
    const ls = lines();
    if (!ls.length) return false;
    R.line = d < 0 ? 0 : ls.length - 1; R.off = 0;
    R.readLine();
    return true;
  };

  // Announce what is under the cursor after a character or word move.
  const sayUnit = (unit, lineChanged) => {
    const l = curLine(), s = curSeg(), chunks = [];
    if (lineChanged) context(chunks, l.containers);
    const pre = [];
    if (s.fields !== R.lastFields) { for (const e of s.fields) if (R.lastFields.indexOf(e) < 0) pre.push(fieldLabel(e)); R.lastFields = s.fields; }
    if (s.obj && s !== R.lastSeg) pre.push([A.roleLabel(s.node, s.role), A.states(s.node, s.role).join(' ')].filter(Boolean).join(' '));
    R.lastSeg = s;
    const items = [];
    const lead = chunks.concat(pre).filter(Boolean).map((c) => S.process(c)).join(', ');
    if (lead) items.push({ text: lead, raw: true });
    if (unit === 'char') items.push(s.marker ? { text: s.say, raw: true } : S.charItem(l.len ? l.text[R.off] : ''));
    else { const m = /^\S+/.exec(l.text.slice(R.off)); items.push({ text: m ? m[0] : 'blank' }); }
    speak(items, { lang: langHere() });
    moved();
  };
  R.moveChar = (d) => {
    const ls = lines(), l = ls[R.line];
    if (!l) return false;
    let li = R.line, off = R.off + d;
    if (off < 0) { if (li === 0) return atEdge(-1); li--; off = Math.max(0, ls[li].len - 1); }
    else if (off >= Math.max(1, l.len)) { if (li >= ls.length - 1) return atEdge(1); li++; off = 0; }
    const changed = li !== R.line;
    R.line = li; R.off = off;
    sayUnit('char', changed);
    return true;
  };
  const wordStarts = (text) => { const out = [], re = /\S+/g; let m; while ((m = re.exec(text))) out.push(m.index); return out; };
  R.moveWord = (d) => {
    const ls = lines();
    let li = R.line, l = ls[li];
    if (!l) return false;
    const ws = wordStarts(l.text);
    let target;
    if (d > 0) {
      target = ws.find((i) => i > R.off);
      if (target === undefined) { if (li >= ls.length - 1) return atEdge(1); li++; target = wordStarts(ls[li].text)[0] || 0; }
    } else {
      const before = ws.filter((i) => i < R.off);
      if (before.length) target = before[before.length - 1];
      else { if (li === 0) return atEdge(-1); li--; const w = wordStarts(ls[li].text); target = w.length ? w[w.length - 1] : 0; }
    }
    const changed = li !== R.line;
    R.line = li; R.off = target;
    sayUnit('word', changed);
    return true;
  };
  R.moveLineEdge = (d) => {
    const l = lines()[R.line];
    if (!l) return false;
    R.off = d < 0 ? 0 : Math.max(0, l.len - 1);
    sayUnit('char', false);
    return true;
  };

  // ----- say all -----
  R.sayAll = () => {
    if (!lines().length) { say(['no content']); return; }
    R.sayAllOn = true;
    let first = true;
    const step = () => {
      if (!R.sayAllOn) return;
      const ls = lines(), start = R.line, head = ls[start];
      if (!head) { R.sayAllOn = false; return; }
      const parts = [], offs = [];
      let end = start, len = 0;
      while (end < ls.length && len < 900 && (end === start || (ls[end].block === head.block && ls[end].containers === head.containers))) {
        const c = [];
        context(c, ls[end].containers);
        const t = c.map((x) => S.process(x)).concat(S.process(lineSpeech(end))).filter(Boolean).join(', ');
        offs.push(len);
        parts.push(t);
        len += t.length + 1;
        end++;
      }
      const next = () => {
        if (!R.sayAllOn) return;
        if (end >= B.lines.length) { R.sayAllOn = false; R.line = Math.max(0, B.lines.length - 1); R.off = 0; moved(); atEdge(1); return; }
        R.line = end; R.off = 0;
        moved();
        step();
      };
      const text = parts.join(' ');
      R.lastFields = head.segs[0].fields;
      moved();
      if (!text.trim()) { next(); return; }
      S.speak({ text, raw: true, lang: langHere() }, {
        interrupt: first, onEnd: next,
        onWord: (ci) => {
          let k = 0;
          while (k + 1 < offs.length && offs[k + 1] <= ci) k++;
          if (R.sayAllOn && R.line !== start + k) { R.line = start + k; R.off = 0; moved(); }
        }
      });
      first = false;
    };
    step();
  };
  R.stopSayAll = () => { R.sayAllOn = false; };

  // ----- single letter navigation -----
  const FORM = new Set(['textbox', 'searchbox', 'combobox', 'listbox', 'checkbox', 'radio', 'switch', 'slider', 'spinbutton', 'button']);
  const segEl = (s, test) => {
    if (s.obj && test(s.role, s.node)) return s.node;
    for (let i = s.fields.length - 1; i >= 0; i--) if (test(A.role(s.fields[i]), s.fields[i])) return s.fields[i];
    return null;
  };
  const byRole = (...roles) => (s) => segEl(s, (r) => roles.indexOf(r) >= 0);
  const objRole = (test) => (s) => (s.obj && test(s.role, s.node) ? s.node : null);
  const QN = {
    heading: { label: 'heading', seg: (s, lvl) => segEl(s, (r, e) => r === 'heading' && (!lvl || A.level(e, r) === lvl)) },
    link: { label: 'link', seg: byRole('link') },
    formField: { label: 'form field', seg: objRole((r) => FORM.has(r)) },
    button: { label: 'button', seg: objRole((r) => r === 'button') },
    edit: { label: 'edit field', seg: objRole((r) => r === 'textbox' || r === 'searchbox' || r === 'spinbutton') },
    comboBox: { label: 'combo box', seg: objRole((r) => r === 'combobox' || r === 'listbox') },
    radio: { label: 'radio button', seg: objRole((r) => r === 'radio') },
    checkBox: { label: 'check box', seg: objRole((r) => r === 'checkbox' || r === 'switch') },
    graphic: { label: 'graphic', seg: objRole((r) => r === 'img') },
    frame: { label: 'frame', seg: objRole((r) => r === 'frame') },
    separator: { label: 'separator', seg: objRole((r) => r === 'separator') },
    embedded: { label: 'embedded object', seg: objRole((r) => r === 'video' || r === 'audio' || r === 'embedded') },
    list: { label: 'list', cont: (r) => r === 'list' },
    listItem: { label: 'list item', cont: (r) => r === 'listitem' },
    table: { label: 'table', cont: (r) => r === 'table' || r === 'grid' || r === 'treegrid' },
    landmark: { label: 'landmark', cont: (r) => A.LANDMARKS.has(r) },
    blockQuote: { label: 'block quote', cont: (r) => r === 'blockquote' },
    paragraph: { label: 'text paragraph', line: (l) => !!l.block && l.block.localName === 'p' },
    nonLinked: { label: 'text after a block of links', line: (l, li) => !l.segs[0].obj && !segEl(l.segs[0], (r) => r === 'link') && l.len > 1 &&
      li > 0 && !!segEl(B.lines[li - 1].segs[B.lines[li - 1].segs.length - 1], (r) => r === 'link') }
  };
  R.QN = QN;

  const findNext = (q, dir, arg) => {
    const ls = B.lines, cl = ls[R.line];
    if (!cl) return null;
    let li = R.line, si = B.segAt(cl, R.off);
    const curEl = q.seg ? q.seg(cl.segs[si], arg) : null;
    for (;;) {
      si += dir;
      if (si < 0 || si >= ls[li].segs.length) {
        li += dir;
        if (li < 0 || li >= ls.length) return null;
        si = dir > 0 ? 0 : ls[li].segs.length - 1;
      }
      const l = ls[li], s = l.segs[si];
      if (q.seg) {
        const e = q.seg(s, arg);
        if (e && e !== curEl) { const loc = B.elMap.get(e) || B.nodeMap.get(e) || [li, si]; return { li: loc[0], si: loc[1], el: e }; }
      } else if (q.cont) {
        for (let i = l.containers.length - 1; i >= 0; i--) {
          const e = l.containers[i], loc = B.elMap.get(e);
          if (loc && loc[0] === li && loc[1] === si && q.cont(A.role(e))) return { li, si, el: e };
        }
      } else if (si === 0 && q.line(l, li) && (!l.block || (B.elMap.get(l.block) || [li])[0] === li || q === QN.nonLinked)) return { li, si: 0, el: l.block };
    }
  };
  // Text of every segment that belongs to one field element (a link or heading can span lines).
  const fieldSpeech = (el, li, si, plain) => {
    const out = [];
    let pf = [];
    for (let i = li; i < B.lines.length && i < li + 40; i++) {
      const l = B.lines[i], a = i === li ? si : 0;
      let b = a;
      while (b < l.segs.length && (l.segs[b].node === el || l.segs[b].fields.indexOf(el) >= 0)) b++;
      if (b === a) break;
      out.push(plain ? l.segs.slice(a, b).map((s) => s.text).join('').trim() : segsSpeech(l, i, a, b, pf));
      pf = l.segs[b - 1].fields;
      if (b < l.segs.length) break;
    }
    return out.join(' ');
  };
  const targetSpeech = (m, q) => {
    const l = B.lines[m.li], s = l.segs[m.si];
    if (q && !q.seg) return segsSpeech(l, m.li, m.si, l.segs.length) || 'blank';
    if (s.obj && s.node === m.el) return A.describe(m.el, { browse: true });
    return fieldSpeech(m.el, m.li, m.si);
  };
  const jump = (m, q) => {
    const l = B.lines[m.li], s = l.segs[m.si];
    R.line = m.li; R.off = s.off;
    const chunks = [];
    context(chunks, l.containers, q && q.cont ? m.el : null);
    chunks.push(targetSpeech(m, q));
    R.lastFields = s.fields; R.lastSeg = s;
    say(chunks, { lang: langHere() });
    moved();
  };
  R.quickNav = (type, dir, arg) => {
    const q = QN[type];
    lines();
    const m = findNext(q, dir, arg);
    if (!m) {
      S.earcon('edge');
      say(['no ' + (dir > 0 ? 'next ' : 'previous ') + (type === 'heading' && arg ? 'heading at level ' + arg : q.label)]);
      return false;
    }
    jump(m, q);
    return true;
  };
  // Comma and Shift+comma: jump past the end, or to the start, of the list, table or other container around the cursor.
  R.containerEdge = (d) => {
    const ls = lines(), l = ls[R.line];
    if (!l) return;
    let c = null;
    for (let i = l.containers.length - 1; i >= 0 && !c; i--) {
      const r = A.role(l.containers[i]);
      if (r !== 'listitem' && r !== 'row' && !B.CELLS.has(r)) c = l.containers[i];
    }
    if (!c) { say(['not in a container']); return; }
    if (d < 0) { const loc = B.elMap.get(c); if (loc) { R.line = loc[0]; R.off = ls[loc[0]].segs[loc[1]].off; } R.readLine({ force: c }); return; }
    let li = R.line;
    while (li < ls.length && ls[li].containers.indexOf(c) >= 0) li++;
    if (li >= ls.length) { atEdge(1); return; }
    R.line = li; R.off = 0;
    R.readLine();
  };

  // ----- tables -----
  const cellText = (cell) => {
    const loc = B.elMap.get(cell);
    if (!loc) return 'blank';
    const out = [];
    for (let li = loc[0]; li < B.lines.length && B.lines[li].containers.indexOf(cell) >= 0; li++) out.push(lineSpeech(li));
    return out.join(' ') || 'blank';
  };
  R.tableMove = (dr, dc, toEdge) => {
    const ls = lines(), l = ls[R.line];
    const cell = l ? cellOf(l.containers) : null, info = cell ? A.cellInfo(cell) : null;
    if (!info) { say(['not in a table']); return; }
    const g = info.m.grid;
    let r = info.r, c = info.c;
    if (toEdge) { if (dr) r = dr < 0 ? 0 : info.m.rows - 1; if (dc) c = dc < 0 ? 0 : (g[r] ? g[r].length : 1) - 1; }
    else { do { r += dr; c += dc; } while (g[r] && g[r][c] === cell); }
    const target = g[r] && g[r][c];
    if (!target || target === cell) { S.earcon('edge'); say(['edge of table']); return; }
    const loc = B.elMap.get(target);
    if (!loc) { say(['blank']); return; }
    R.line = loc[0]; R.off = ls[loc[0]].segs[loc[1]].off;
    const chunks = [];
    context(chunks, ls[loc[0]].containers);
    chunks.push(cellText(target));
    R.lastFields = ls[loc[0]].segs[loc[1]].fields; R.lastSeg = ls[loc[0]].segs[loc[1]];
    say(chunks, { lang: langHere() });
    moved();
  };
  R.readRowOrColumn = (row) => {
    const l = lines()[R.line], cell = l ? cellOf(l.containers) : null, info = cell ? A.cellInfo(cell) : null;
    if (!info) { say(['not in a table']); return; }
    const cells = [], g = info.m.grid;
    if (row) { for (const c of g[info.r] || []) if (c && cells.indexOf(c) < 0) cells.push(c); }
    else for (let r = 0; r < g.length; r++) { const c = g[r] && g[r][info.c]; if (c && cells.indexOf(c) < 0) cells.push(c); }
    say([(row ? 'row ' + (info.r + 1) : 'column ' + (info.c + 1))].concat(cells.map(cellText)));
  };

  // ----- activation -----
  const click = (el) => {
    const o = { bubbles: true, cancelable: true, composed: true, view: window };
    try { const r = el.getBoundingClientRect(); o.clientX = r.left + r.width / 2; o.clientY = r.top + r.height / 2; } catch (e) { /* ignore */ }
    for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
      try { el.dispatchEvent(t[0] === 'p' && window.PointerEvent ? new PointerEvent(t, o) : new MouseEvent(t, o)); } catch (e) { /* ignore */ }
    }
    if (typeof el.click === 'function') el.click(); else el.dispatchEvent(new MouseEvent('click', o));
  };
  R.setMode = (mode, auto) => {
    if (R.mode === mode) return;
    R.mode = mode; R.modeAuto = !!auto;
    S.earcon(mode === 'focus' ? 'focus' : 'browse');
    if (!auto || !AK.settings.earcons) say([mode + ' mode'], { interrupt: !auto });
    AK.emit('mode', mode);
  };
  R.activateEl = (el) => {
    const role = A.role(el), tag = el.localName;
    R.lastActivated = el;
    if (role === 'frame') {
      // The frame's own copy of Anuvak starts reading when its window gets focus.
      R.expectFocus = el;
      try { el.focus(); if (el.contentWindow) el.contentWindow.focus(); } catch (e) { /* ignore */ }
      R.expectFocus = null;
      return;
    }
    if (tag === 'video' || tag === 'audio') {
      try { if (el.paused) { el.play(); say(['playing']); } else { el.pause(); say(['paused']); } } catch (e) { say(['cannot play']); }
      return;
    }
    if (A.needsFocusMode(el) && role !== 'tab' && !role.startsWith('menuitem') && role !== 'treeitem' && role !== 'option') {
      const already = AK.activeEl() === el;
      R.setMode('focus', true);
      try { el.focus(); } catch (e) { /* ignore */ }
      if (already || AK.activeEl() !== el) say([A.describe(el)], { interrupt: false });
      return;
    }
    if (A.isFocusable(el)) { R.expectFocus = el; try { el.focus(); } catch (e) { /* ignore */ } R.expectFocus = null; }
    click(el);
  };
  // Enter or Space in browse mode: activate what is under the cursor. Returns false when there is nothing to activate.
  R.activate = () => {
    const l = lines()[R.line];
    if (!l) return false;
    const s = l.segs[B.segAt(l, R.off)];
    let el = s.obj ? s.node : null;
    for (let i = s.fields.length - 1; i >= 0 && !el; i--) {
      const r = A.role(s.fields[i]);
      if (r !== 'heading' && r !== 'mark' && r !== 'insertion' && r !== 'deletion') el = s.fields[i];
    }
    if (!el) {
      let p = B.elementOf(s);
      for (let n = 0; p && n < 6 && !el; n++, p = p.parentElement) {
        if (p.hasAttribute('onclick') || (A.isFocusable(p) && p !== document.body) || A.style(p).cursor === 'pointer') el = p;
      }
    }
    if (!el) return false;
    R.activateEl(el);
    return true;
  };

  // Tab from the virtual cursor rather than from wherever focus was left. Returns false to let the browser handle Tab.
  R.tab = (dir) => {
    const s = lines().length ? curSeg() : null;
    if (!s) return false;
    const node = s.node, ae = AK.activeEl();
    if (ae && ae !== document.body && ae !== document.documentElement && (ae === node || ae.contains(node))) return false;
    const all = Array.from(document.querySelectorAll('a[href],area[href],button,input,select,textarea,iframe,summary,[tabindex],[contenteditable],audio[controls],video[controls]'))
      .filter((t) => t.tabIndex >= 0 && !t.disabled && t.getClientRects().length && A.style(t).visibility === 'visible' && !(AK.uiHost && AK.uiHost.contains(t)));
    let target = null;
    for (const t of dir > 0 ? all : all.slice().reverse()) {
      if (t === node || t.contains(node)) continue;
      const rel = node.compareDocumentPosition(t);
      if (dir > 0 ? rel & Node.DOCUMENT_POSITION_FOLLOWING : rel & Node.DOCUMENT_POSITION_PRECEDING) { target = t; break; }
    }
    if (!target) return false;
    try { target.focus(); } catch (e) { return false; }
    return true;
  };

  // Put the cursor on a DOM node (used for focus changes, mouse clicks and the page checker).
  R.moveToNode = (node, read) => {
    lines();
    const loc = B.locate(node);
    if (!loc) return false;
    R.line = loc.line; R.off = loc.off;
    if (read) R.readLine(); else { R.lastContainers = B.lines[loc.line].containers; R.lastFields = B.lines[loc.line].segs[loc.seg].fields; R.lastSeg = B.lines[loc.line].segs[loc.seg]; moved(); }
    return true;
  };

  // ----- elements list data -----
  R.collect = (type) => {
    const ls = lines(), out = [], seen = new Set();
    const add = (el, li, si, label) => { if (!seen.has(el)) { seen.add(el); out.push({ el, li, si, label: AK.clean(label) }); } };
    const isLink = (r) => r === 'link', isHead = (r) => r === 'heading';
    ls.forEach((l, li) => {
      if (type === 'landmarks') {
        for (const c of l.containers) {
          if (seen.has(c) || !A.LANDMARKS.has(A.role(c))) continue;
          const loc = B.elMap.get(c) || [li, 0];
          add(c, loc[0], loc[1], A.containerEnter(c));
        }
        return;
      }
      l.segs.forEach((s, si) => {
        if (type === 'links' || type === 'headings') {
          const e = segEl(s, type === 'links' ? isLink : isHead);
          if (!e || seen.has(e)) return;
          const text = s.obj && s.node === e ? s.text : fieldSpeech(e, li, si, true);
          add(e, li, si, type === 'links' ? text : text + ', level ' + A.level(e, 'heading'));
        } else if (s.obj && (type === 'buttons' ? s.role === 'button' : FORM.has(s.role) && s.role !== 'button')) add(s.node, li, si, A.describe(s.node, { brief: true }));
      });
    });
    return out;
  };
  R.goTo = (item, activate) => {
    lines();
    const loc = B.elMap.get(item.el) || B.nodeMap.get(item.el);
    const m = loc ? { li: loc[0], si: loc[1], el: item.el } : { li: Math.min(item.li, B.lines.length - 1), si: 0, el: item.el };
    if (!B.lines[m.li]) return;
    jump(m, A.LANDMARKS.has(A.role(item.el)) ? QN.landmark : null);
    if (activate) R.activateEl(item.el);
  };

  // ----- find -----
  R.find = (text, dir) => {
    const q = (text || '').toLowerCase();
    if (!q) return;
    R.lastFind = text;
    const ls = lines();
    for (let li = R.line, first = true; li >= 0 && li < ls.length; li += dir, first = false) {
      const t = ls[li].text.toLowerCase();
      let at;
      if (dir > 0) at = t.indexOf(q, first ? R.off + 1 : 0);
      else at = first ? (R.off > 0 ? t.lastIndexOf(q, R.off - 1) : -1) : t.lastIndexOf(q);
      if (at >= 0) { R.line = li; R.off = at; R.readLine(); return; }
    }
    S.earcon('edge');
    say(['text not found: ' + text]);
  };

  // ----- selection and clipboard -----
  const cmp = (a, b) => a.line - b.line || a.off - b.off;
  const textBetween = (a, b) => {
    if (cmp(a, b) > 0) { const t = a; a = b; b = t; }
    const out = [];
    for (let i = a.line; i <= b.line && i < B.lines.length; i++) {
      const t = B.lines[i].text;
      out.push(t.slice(i === a.line ? a.off : 0, i === b.line ? b.off : t.length));
    }
    return out.join('\n');
  };
  const brief = (t) => (t.length > 200 ? t.length + ' characters' : t);
  R.select = (mover) => {
    lines();
    const from = { line: R.line, off: R.off };
    if (!R.sel) R.sel = from;
    R.quiet = true;
    try { mover(); } finally { R.quiet = false; }
    const to = { line: R.line, off: R.off };
    if (!cmp(from, to)) { S.earcon('edge'); return; }
    const growing = !cmp(R.sel, from) || (cmp(R.sel, from) < 0 ? cmp(from, to) < 0 : cmp(from, to) > 0);
    say([brief(textBetween(from, to)), growing ? 'selected' : 'unselected']);
    AK.emit('cursor');
  };
  R.selectAll = () => {
    const ls = lines();
    if (!ls.length) return;
    R.sel = { line: 0, off: 0 };
    R.line = ls.length - 1; R.off = Math.max(0, ls[R.line].len);
    say(['all selected']);
  };
  R.selectedText = () => (R.sel ? textBetween(R.sel, { line: R.line, off: R.off }) : '');
  R.copy = (text) => {
    if (!text) { say(['nothing selected']); return; }
    const ok = () => say(['copied', brief(text)]);
    const fallback = () => {
      const ta = AK.h('textarea', { css: 'position: fixed; left: -9999px; top: 0;' });
      ta.value = text;
      (AK.ui.root || document.documentElement).appendChild(ta);
      const prev = AK.activeEl();
      ta.focus(); ta.select();
      let done = false;
      try { done = document.execCommand('copy'); } catch (e) { done = false; }
      ta.remove();
      if (prev && prev.focus) { R.expectFocus = prev; try { prev.focus({ preventScroll: true }); } catch (e) { /* ignore */ } R.expectFocus = null; }
      if (done) ok(); else say(['copy failed']);
    };
    try { navigator.clipboard.writeText(text).then(ok, fallback); } catch (e) { fallback(); }
  };

  // ----- reports -----
  const NAMED = [['black', 0, 0, 0], ['white', 255, 255, 255], ['gray', 128, 128, 128], ['red', 220, 30, 30], ['green', 30, 150, 50], ['blue', 30, 80, 220],
    ['yellow', 240, 220, 40], ['orange', 240, 140, 20], ['purple', 130, 50, 170], ['pink', 240, 130, 180], ['brown', 130, 80, 40], ['cyan', 40, 200, 220]];
  const colorName = (css) => {
    const m = /rgba?\((\d+)[, ]+(\d+)[, ]+(\d+)/.exec(css || '');
    if (!m) return css || '';
    let best = '', bd = Infinity;
    for (const [n, r, g, b] of NAMED) { const d = (r - m[1]) ** 2 + (g - m[2]) ** 2 + (b - m[3]) ** 2; if (d < bd) { bd = d; best = n; } }
    return best;
  };
  R.reportFormat = () => {
    const s = lines().length ? curSeg() : null;
    if (!s) return;
    const cs = A.style(B.elementOf(s));
    const parts = [(cs.fontFamily || '').split(',')[0].replace(/["']/g, '').trim(), Math.round(parseFloat(cs.fontSize) || 0) + ' pixels'];
    if (parseInt(cs.fontWeight, 10) >= 600) parts.push('bold');
    if (cs.fontStyle === 'italic') parts.push('italic');
    const td = cs.textDecorationLine || cs.textDecoration || '';
    if (td.indexOf('underline') >= 0) parts.push('underline');
    if (td.indexOf('line-through') >= 0) parts.push('strikethrough');
    parts.push(colorName(cs.color) + ' text', 'aligned ' + (cs.textAlign || 'start'));
    for (const f of s.fields) parts.push(fieldLabel(f));
    say(parts);
  };
  R.reportLocation = () => {
    const ls = lines();
    if (!ls.length) { say(['no content']); return; }
    say(['line ' + (R.line + 1) + ' of ' + ls.length, Math.round(((R.line + 1) / ls.length) * 100) + ' percent', 'character ' + (R.off + 1)]);
  };
  R.reportTitle = () => say([document.title || 'untitled page']);
  R.reportFocus = () => {
    const el = AK.activeEl();
    say([!el || el === document.body ? 'no focus' : A.describe(el)]);
  };
})();
