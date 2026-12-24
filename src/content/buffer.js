// Anuvak virtual buffer: flattens the page into lines the way NVDA's browse mode does.
// A line is a list of segments. A segment is a run of text from one text node, or one object
// (form control, image, frame and so on). Every line remembers the containers it sits in
// (landmarks, lists, tables, cells) and every segment remembers its inline fields (link, heading).
(() => {
  'use strict';
  const AK = globalThis.__anuvak;
  if (!AK || AK.buffer) return;
  const A = AK.a11y;
  const B = (AK.buffer = { lines: [], nodeMap: new Map(), elMap: new Map(), dirty: true, version: 0, hasShadow: false });

  const SKIP = new Set(['script', 'style', 'noscript', 'template', 'head', 'meta', 'link', 'title', 'base', 'param', 'source', 'track',
    'datalist', 'rp', 'desc', 'defs', 'metadata', 'colgroup', 'col', 'option', 'optgroup', 'wbr']);
  const FIELD = new Set(['link', 'heading', 'treeitem', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'mark', 'insertion', 'deletion']);
  const ATOMIC_ROLES = new Set(['button', 'checkbox', 'radio', 'switch', 'slider', 'spinbutton', 'scrollbar', 'combobox', 'textbox', 'searchbox',
    'tab', 'option', 'img', 'progressbar', 'meter', 'separator', 'math', 'frame', 'video', 'audio', 'embedded']);
  const ATOMIC_TAGS = new Set(['input', 'select', 'textarea', 'button', 'img', 'meter', 'progress', 'audio', 'video', 'iframe', 'frame', 'object', 'embed', 'hr']);
  const CONTAINER = new Set(['banner', 'navigation', 'main', 'complementary', 'contentinfo', 'search', 'form', 'region', 'list', 'listitem',
    'table', 'grid', 'treegrid', 'row', 'cell', 'gridcell', 'columnheader', 'rowheader', 'blockquote', 'group', 'radiogroup', 'dialog',
    'alertdialog', 'figure', 'article', 'toolbar', 'tablist', 'tabpanel', 'menu', 'menubar', 'tree', 'listbox', 'alert', 'application']);
  const CELLS = new Set(['cell', 'gridcell', 'columnheader', 'rowheader']);
  B.CELLS = CELLS;
  const EMPTY = [];

  const linkFallback = (el) => {
    const href = el.getAttribute('href') || '';
    try {
      const u = new URL(href, document.baseURI);
      const tail = u.pathname.split('/').filter(Boolean).pop();
      return decodeURIComponent(tail || u.hostname || href).replace(/[-_]+/g, ' ');
    } catch (e) { return href; }
  };

  B.build = () => {
    const t0 = performance.now();
    A.resetCache();
    const lines = [], nodeMap = new Map(), elMap = new Map();
    const max = Math.max(20, parseInt(AK.settings.maxLineLength, 10) || 100);
    let cur = null, space = false, pend = [], marker = null, total = 0, block = null, hasShadow = false;
    let containers = EMPTY, fields = EMPTY;

    const flush = () => {
      if (cur && cur.segs.length) {
        cur.text = cur.segs.map((s) => s.text).join('');
        cur.len = cur.text.length;
        lines.push(cur);
      }
      cur = null; space = false;
    };
    const push = (seg) => {
      if (!cur) cur = { segs: [], len: 0, text: '', containers, block };
      // A pending space belongs to the end of the previous segment, so a link or control starts on its first character.
      if (space && cur.len) { cur.segs[cur.segs.length - 1].text += ' '; cur.len++; }
      space = false;
      seg.off = cur.len;
      if (!seg.fields) seg.fields = fields;
      cur.segs.push(seg);
      cur.len += seg.text.length;
      total++;
      const loc = [lines.length, cur.segs.length - 1];
      if (!nodeMap.has(seg.node)) nodeMap.set(seg.node, loc);
      if (pend.length) { for (const e of pend) if (!elMap.has(e)) elMap.set(e, loc); pend = []; }
    };
    const add = (seg) => {
      if (marker) { const m = marker; marker = null; if (!cur) cur = { segs: [], len: 0, text: '', containers, block }; push(m); }
      push(seg);
    };

    // Append the words of one text run, wrapping at the configured line length.
    const run = (node, data, base) => {
      const re = /\S+/g;
      let m, start = -1, end = 0, text = '', last = 0;
      const commit = () => { if (start >= 0) { add({ node, start: base + start, end: base + end, text }); start = -1; text = ''; } };
      while ((m = re.exec(data))) {
        const w = m[0], gap = m.index > last;
        last = m.index + w.length;
        if (start >= 0) {
          const used = (cur ? cur.len : 0) + (space && cur && cur.len ? 1 : 0) + text.length;
          if (used + 1 + w.length > max) { commit(); flush(); }
          else { text += ' ' + w; end = last; continue; }
        } else {
          if (gap) space = true;
          if (cur && cur.len && cur.len + 1 + w.length > max) flush();
        }
        start = m.index; end = last; text = w;
      }
      commit();
      if (last < data.length) space = true;
    };
    const addText = (node, pre) => {
      const data = node.data;
      if (pre && data.indexOf('\n') >= 0) {
        let base = 0;
        data.split('\n').forEach((part, i) => { if (i) flush(); run(node, part, base); base += part.length + 1; });
      } else run(node, data, 0);
    };

    const addObject = (el, role, tag) => {
      if (role === 'presentation') return;
      const name = A.name(el);
      if (role === 'svg') role = 'img';
      if (role === 'img' && !name) return;
      if (role === 'frame') {
        const r = el.getBoundingClientRect();
        if (r.width < 3 || r.height < 3) return;
      }
      // Text shown for the object when moving by character or word. Controls whose visible label is
      // already in the buffer show their value or role instead, so the label is not doubled.
      let text = name;
      if (role === 'textbox' || role === 'searchbox') { const v = A.value(el, role); text = v === 'blank' ? '' : v; }
      else if (role === 'checkbox' || role === 'radio' || role === 'switch') text = '';
      else if (role === 'combobox' || role === 'listbox' || role === 'slider' || role === 'spinbutton' || role === 'progressbar' || role === 'meter') text = A.value(el, role) || name;
      if (!text) text = A.roleLabel(el, role) || tag;
      if (cur && cur.len) space = true;
      add({ node: el, obj: true, role, text });
      space = true;
    };

    const markerFor = (li, cs) => {
      const p = li.parentElement;
      if (!p || cs.display !== 'list-item' || cs.listStyleType === 'none') return null;
      if (p.localName === 'ol') {
        const n = A.listInfo(p).ord.get(li);
        return n == null ? null : { node: li, marker: true, text: n + '. ', say: n + '.', fields };
      }
      return { node: li, marker: true, text: '• ', say: 'bullet', fields };
    };

    const walk = (node, vis, pre) => {
      if (node.nodeType === 3) { if (vis) addText(node, pre); return; }
      if (node.nodeType !== 1) return;
      const el = node, tag = el.localName;
      if (SKIP.has(tag) || el === AK.uiHost) return;
      if (el.getAttribute('aria-hidden') === 'true' || el.hasAttribute('inert')) return;
      const cs = A.style(el), disp = cs.display || '';
      if (disp === 'none') return;
      const par = el.parentElement;
      if (par && par.localName === 'details' && !par.open && tag !== 'summary') return;
      if (tag === 'br') { flush(); return; }
      vis = !cs.visibility || cs.visibility === 'visible';
      pre = /^(pre|pre-wrap|pre-line|break-spaces)/.test(cs.whiteSpace || '');
      const inline = disp === '' || disp.startsWith('inline') || disp === 'contents' || disp === 'ruby' || disp === 'ruby-text';
      let role = A.role(el);
      const prevBlock = block;
      if (!inline) { flush(); block = el; }
      pend.push(el);
      const before = total;

      let atomic = ATOMIC_ROLES.has(role) || ATOMIC_TAGS.has(tag) ||
        ((role === 'link' || role === 'heading') && (el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby')));
      if (role === 'svg') { if (A.name(el)) atomic = true; else role = ''; }

      if (atomic) {
        if (vis) addObject(el, role, tag);
      } else if (cs.contentVisibility !== 'hidden') {
        const prevC = containers, prevF = fields;
        if (CONTAINER.has(role)) containers = containers.concat(el);
        if (role === 'listitem') { const mk = markerFor(el, cs); if (mk) marker = mk; }
        if (FIELD.has(role) || (!role && el.hasAttribute('onclick'))) fields = fields.concat(el);
        if (A.shadow(el)) hasShadow = true;
        for (const kid of A.kids(el)) walk(kid, vis, pre);
        if (total === before) {
          if (role === 'link' && vis) add({ node: el, obj: true, role, text: A.name(el) || linkFallback(el) });
          else if (CELLS.has(role)) add({ node: el, blank: true, text: '' });
        }
        if (marker && marker.node === el) marker = null;
        containers = prevC; fields = prevF;
      }
      const i = pend.lastIndexOf(el);
      if (i >= 0) pend.length = i;
      if (!inline) { flush(); block = prevBlock; }
    };

    walk(A.modalRoot() || document.body || document.documentElement, true, false);   // an open modal dialog is all there is to read
    flush();
    B.lines = lines; B.nodeMap = nodeMap; B.elMap = elMap; B.hasShadow = hasShadow;
    B.dirty = false;
    B.version++;
    B.buildMs = performance.now() - t0;
    return lines;
  };

  // Shadow DOM changes are invisible to the document observer, so pages with shadow roots rebuild once per task.
  B.stale = () => B.dirty || (B.hasShadow && !B.fresh);
  B.ensure = () => {
    if (B.stale()) {
      B.build();
      B.fresh = true;
      setTimeout(() => { B.fresh = false; }, 0);
    }
    return B.lines;
  };

  // Index of the segment that holds character offset `off` of a line.
  B.segAt = (line, off) => {
    let i = line.segs.length - 1;
    while (i > 0 && line.segs[i].off > off) i--;
    return i;
  };

  // Find the buffer position of a DOM node: {line, seg, off} or null.
  B.locate = (node) => {
    if (!node) return null;
    let loc = B.nodeMap.get(node) || B.elMap.get(node);
    if (!loc && node.nodeType === 1) {
      const w = document.createTreeWalker(node, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(), i = 0; n && i < 800 && !loc; n = w.nextNode(), i++) loc = B.nodeMap.get(n) || B.elMap.get(n);
    }
    if (!loc) {
      // Inside something that is read as one item, such as the label of a button: that item.
      for (let p = node.parentNode, i = 0; p && i < 6 && !loc; p = p.parentNode, i++) {
        const at = B.elMap.get(p), seg = at && B.lines[at[0]] && B.lines[at[0]].segs[at[1]];
        if (seg && seg.obj && seg.node === p) loc = at;
      }
    }
    if (!loc) {
      // nearest mapped node after this one in document order
      const w = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
      try { w.currentNode = node; } catch (e) { return null; }
      for (let n = w.nextNode(), i = 0; n && i < 800 && !loc; n = w.nextNode(), i++) loc = B.nodeMap.get(n) || B.elMap.get(n);
    }
    if (!loc || !B.lines[loc[0]]) return null;
    return { line: loc[0], seg: loc[1], off: B.lines[loc[0]].segs[loc[1]].off };
  };

  // Screen rectangle of a line (or of one of its segments), for the highlight box and scrolling.
  B.rect = (li, si) => {
    const line = B.lines[li];
    if (!line) return null;
    const segs = si == null ? line.segs : [line.segs[si]];
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (const s of segs) {
      let rc = null;
      try {
        if (s.node.nodeType === 3) {
          const range = document.createRange(), len = s.node.data.length;
          range.setStart(s.node, Math.min(s.start, len));
          range.setEnd(s.node, Math.min(s.end, len));
          rc = range.getBoundingClientRect();
        } else rc = s.node.getBoundingClientRect();
      } catch (e) { rc = null; }
      if (!rc || (!rc.width && !rc.height)) continue;
      l = Math.min(l, rc.left); t = Math.min(t, rc.top); r = Math.max(r, rc.right); b = Math.max(b, rc.bottom);
    }
    return l === Infinity ? null : { left: l, top: t, right: r, bottom: b, width: r - l, height: b - t };
  };
  B.elementOf = (seg) => (seg.node.nodeType === 1 ? seg.node : seg.node.parentElement);
})();
