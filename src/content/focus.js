// Anuvak focus handling: focus announcements, automatic focus mode, typing echo, caret
// reporting inside edit fields, value and state changes, ARIA live regions and mouse tracking.
(() => {
  'use strict';
  const AK = globalThis.__anuvak;
  if (!AK || AK.focus) return;
  const A = AK.a11y, B = AK.buffer, S = AK.speech, R = AK.reader;
  const F = (AK.focus = {});
  const inUi = (el) => !!AK.uiHost && (el === AK.uiHost || AK.uiHost.contains(el));
  const target = (e) => { const p = e.composedPath ? e.composedPath() : null; return (p && p[0] && p[0].nodeType === 1 ? p[0] : e.target); };

  // ----- focus -----
  const CHAIN = new Set(['dialog', 'alertdialog', 'group', 'radiogroup', 'toolbar', 'menu', 'menubar', 'tree', 'tablist', 'listbox', 'list', 'table', 'grid',
    'banner', 'navigation', 'main', 'complementary', 'contentinfo', 'search', 'form', 'region', 'application']);
  let lastChain = [];
  const chainOf = (el) => {
    const out = [];
    for (let p = A.parent(el); p; p = A.parent(p)) if (CHAIN.has(A.role(p))) out.unshift(p);
    return out;
  };
  F.onFocusIn = (e) => {
    if (!AK.settings.enabled || !AK.ready) return;
    const el = target(e);
    if (!el || el.nodeType !== 1 || inUi(el) || AK.ui.modal) return;
    if (R.expectFocus !== el) R.moveToNode(el, false);   // focus we moved ourselves must not drag the cursor
    if (AK.settings.autoFocusMode) {
      if (A.needsFocusMode(el)) R.setMode('focus', true);
      else if (R.mode === 'focus' && R.modeAuto) R.setMode('browse', true);
    }
    const chain = chainOf(el), chunks = [];
    for (const c of chain) if (lastChain.indexOf(c) < 0) { const s = A.containerEnter(c); if (s) chunks.push(s); }
    lastChain = chain;
    if (R.expectFocus === el) return;
    if (el === R.lastActivated) chunks.length = 0;   // activated from the browse cursor: the context was already heard
    let text = A.describe(el);
    const ad = A.idrefs(el, 'aria-activedescendant')[0];
    if (ad) text += ', ' + A.describe(ad, { brief: true });
    chunks.push(text);
    R.say(chunks, { lang: AK.settings.autoLanguage ? A.langOf(el) : '' });
  };

  // ----- typing echo and caret movement in edit fields -----
  const isField = (el) => el && (el.localName === 'textarea' || (el.localName === 'input' && A.role(el) !== 'button' && !['checkbox', 'radio', 'range', 'file', 'color'].includes(el.type)));
  const snap = (el) => {
    if (isField(el)) {
      try { if (el.selectionStart == null) return null; return { text: el.value, start: el.selectionStart, end: el.selectionEnd, back: el.selectionDirection === 'backward' }; }
      catch (e) { return null; }
    }
    const sel = window.getSelection();
    if (!sel || !sel.focusNode) return null;
    const n = sel.focusNode;
    if (n.nodeType !== 3) return { text: '', start: 0, end: 0, rich: true, collapsed: sel.isCollapsed, selected: sel.toString() };
    return { text: n.data, start: sel.focusOffset, end: sel.focusOffset, rich: true, collapsed: sel.isCollapsed, selected: sel.toString() };
  };
  const richLine = () => {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || !sel.modify) return '';
    const keep = sel.getRangeAt(0).cloneRange();
    let text = '';
    try { sel.modify('move', 'backward', 'lineboundary'); sel.modify('extend', 'forward', 'lineboundary'); text = sel.toString(); } catch (e) { /* unsupported */ }
    sel.removeAllRanges();
    sel.addRange(keep);
    return text;
  };
  const report = (el, e, before) => {
    const now = snap(el);
    if (!now) return;
    const key = e.key, t = now.text, password = el.type === 'password';
    const ch = (c) => S.speakChar(c === undefined ? '' : password ? '*' : c);
    if (key === 'Backspace') { if (before && before.text.length > t.length) ch(before.text[before.start - 1]); return; }
    const caret = now.rich ? now.start : (now.back ? now.start : now.end);
    if (key === 'Delete') { ch(t[caret]); return; }
    const selected = now.rich ? (now.collapsed ? '' : now.selected) : t.slice(now.start, now.end);
    if (e.shiftKey && selected) { R.say([password ? selected.length + ' characters' : (selected.length > 200 ? selected.length + ' characters' : selected), 'selected']); return; }
    if (key === 'ArrowUp' || key === 'ArrowDown' || key === 'PageUp' || key === 'PageDown') {
      if (password) return;
      if (now.rich) { R.say([richLine() || 'blank']); return; }
      if (el.localName !== 'textarea') { if (before && before.text !== t) R.say([t || 'blank']); return; }
      const a = t.lastIndexOf('\n', caret - 1) + 1;
      let b = t.indexOf('\n', caret);
      if (b < 0) b = t.length;
      R.say([t.slice(a, b) || 'blank']);
      return;
    }
    if ((e.ctrlKey || e.altKey) && (key === 'ArrowLeft' || key === 'ArrowRight') && !password) {
      const m = /^\s*(\S+)/.exec(t.slice(caret));
      R.say([m ? m[1] : 'blank']);
      return;
    }
    ch(t[caret]);
  };
  const NAV_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown', 'Backspace', 'Delete']);
  // Called by the key handler for keys that reach the page in focus mode.
  F.onKey = (e) => {
    const el = AK.activeEl();
    if (!el || !(isField(el) || el.isContentEditable)) return;
    const st = AK.settings, key = e.key;
    if (key.length === 1 && !e.ctrlKey && !e.metaKey) {
      const password = el.type === 'password';
      if (st.typingEcho === 'characters' || st.typingEcho === 'both') S.speakChar(password ? '*' : key);
      else S.stop();
      if (!password && (st.typingEcho === 'words' || st.typingEcho === 'both') && /[\s.,;:!?]/.test(key)) {
        const s = snap(el), m = s ? /(\S+)\s*$/.exec(s.text.slice(0, s.start)) : null;
        if (m) S.speak(m[1], { interrupt: false, noTr: true });
      }
      return;
    }
    if (NAV_KEYS.has(key)) { const before = snap(el); setTimeout(() => report(el, e, before), 0); }
  };

  // ----- value changes on native controls -----
  F.onChange = (e) => {
    if (!AK.settings.enabled || !AK.ready) return;
    const el = target(e);
    if (!el || inUi(el) || el.localName !== 'input') return;
    if (el.type === 'checkbox' && (el === AK.activeEl() || el === R.lastActivated)) R.say([A.states(el).join(' ')]);
    else if (el.type === 'radio' && el === R.lastActivated && el !== AK.activeEl()) R.say([A.states(el).join(' ')]);
  };
  F.onInput = (e) => {
    if (!AK.settings.enabled || !AK.ready) return;
    const el = target(e);
    if (!el || inUi(el)) return;
    if (el.localName === 'select') {
      const o = el.selectedOptions[0];
      if (o) R.say([AK.clean(o.label || o.text), A.position(o, 'option')]);
    } else if (el.localName === 'input' && el.type === 'range') R.say([A.value(el, 'slider')]);
  };
  F.onToggle = (e) => {
    const d = e.target;
    if (!AK.settings.enabled || !AK.ready || !d || d.localName !== 'details') return;
    const sum = d.querySelector(':scope > summary');
    if (sum && (sum === AK.activeEl() || sum === R.lastActivated)) R.say([d.open ? 'expanded' : 'collapsed']);
  };

  // ----- state changes and live regions (fed by the document mutation observer) -----
  const STATE_ATTRS = new Set(['aria-expanded', 'aria-checked', 'aria-pressed', 'aria-selected', 'aria-invalid', 'aria-activedescendant']);
  const stateText = (el, attr) => {
    const v = el.getAttribute(attr);
    switch (attr) {
      case 'aria-expanded': return v === 'true' ? 'expanded' : v === 'false' ? 'collapsed' : '';
      case 'aria-pressed': return v === 'true' ? 'pressed' : v === 'mixed' ? 'half pressed' : 'not pressed';
      case 'aria-checked': return A.role(el) === 'switch' ? (v === 'true' ? 'on' : 'off') : v === 'true' ? 'checked' : v === 'mixed' ? 'half checked' : 'not checked';
      case 'aria-selected': return v === 'true' ? 'selected' : '';
      case 'aria-invalid': return v && v !== 'false' ? 'invalid entry' : '';
      case 'aria-activedescendant': { const d = A.idrefs(el, attr)[0]; return d ? A.describe(d, { brief: true }) : ''; }
    }
    return '';
  };
  const LIVE_ROLE = { alert: 'assertive', status: 'polite', log: 'polite' };
  const liveOf = (node) => {
    for (let el = node.nodeType === 1 ? node : node.parentElement; el; el = A.parent(el)) {
      const pol = el.getAttribute('aria-live') || LIVE_ROLE[el.getAttribute('role')] || (el.localName === 'output' ? 'polite' : '');
      if (pol) return pol === 'off' ? null : { el, pol };
    }
    return null;
  };
  let hasLive = false, liveChecked = 0, queue = new Map(), flushTimer = 0;
  const flushLive = () => {
    flushTimer = 0;
    const batch = queue;
    queue = new Map();
    for (const [el, q] of batch) {
      if (!el.isConnected || A.isHidden(el) || el.getAttribute('aria-busy') === 'true') continue;
      const text = q.atomic ? A.textOf(el) : AK.clean(q.parts.join(' '));
      if (text) R.say([text], { interrupt: q.pol === 'assertive', lang: AK.settings.autoLanguage ? A.langOf(el) : '' });
    }
  };
  const queueLive = (info, text) => {
    let q = queue.get(info.el);
    if (!q) { q = { pol: info.pol, parts: [], atomic: info.el.getAttribute('aria-atomic') === 'true' }; queue.set(info.el, q); }
    if (text && q.parts.indexOf(text) < 0) q.parts.push(text);
    if (!flushTimer) flushTimer = setTimeout(flushLive, 150);
  };
  F.onMutations = (records) => {
    if (document.hidden) return;
    const now = Date.now();
    if (now - liveChecked > 2000) {
      liveChecked = now;
      hasLive = !!document.querySelector('[aria-live],[role=alert],[role=status],[role=log],output');
    }
    const ae = AK.activeEl();
    for (const r of records) {
      if (r.type === 'attributes') {
        if (!STATE_ATTRS.has(r.attributeName)) continue;
        const el = r.target;
        if (el === ae || el === R.lastActivated) { const t = stateText(el, r.attributeName); if (t) R.say([t], { interrupt: false }); }
        continue;
      }
      if (r.type === 'childList') {
        for (const n of r.addedNodes) {
          if (n.nodeType !== 1) continue;
          const alert = n.getAttribute('role') === 'alert' ? n : (n.firstElementChild ? n.querySelector('[role=alert]') : null);
          if (alert && !A.isHidden(alert)) { hasLive = true; queueLive({ el: alert, pol: 'assertive' }, A.textOf(alert)); }
        }
      }
      if (!hasLive) continue;
      const info = liveOf(r.target);
      if (!info) continue;
      const relevant = info.el.getAttribute('aria-relevant') || 'additions text';
      if (r.type === 'characterData') { if (/text|all/.test(relevant)) queueLive(info, AK.clean(r.target.data)); }
      else if (/additions|all/.test(relevant)) {
        let any = false;
        for (const n of r.addedNodes) {
          if (n.nodeType === 3) { any = true; queueLive(info, AK.clean(n.data)); }
          else if (n.nodeType === 1 && !A.isHidden(n)) { any = true; queueLive(info, A.textOf(n)); }
        }
        if (!any && r.removedNodes.length && info.el.getAttribute('aria-atomic') === 'true') queueLive(info, '');
      }
    }
  };

  // ----- mouse -----
  // The node under a point. The text caret gives the exact line inside a long paragraph. On a button, an image
  // or a form control there is no caret, and the browser answers with a place next to the control, which can
  // belong to another line. So the caret counts only when it lies inside the element under the point.
  const nodeAt = (x, y) => {
    let el = null, n = null;
    try { el = document.elementFromPoint(x, y); } catch (e) { el = null; }
    try {
      if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(x, y); n = p && p.offsetNode; }
      else if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(x, y); n = r && r.startContainer; }
    } catch (e) { n = null; }
    if (!el) return n;
    if (!n || n === el || !el.contains(n)) return el;
    return n;
  };
  F.nodeAt = nodeAt;
  // While a mouse button is down the page must not scroll. The pointer is already on its target, and a scroll
  // between press and release moves the target away, so the browser never sends the click.
  F.pointerDown = false;
  let downTimer = 0;
  const pointerUp = () => { F.pointerDown = false; clearTimeout(downTimer); };
  document.addEventListener('mouseup', pointerUp, true);
  document.addEventListener('dragend', pointerUp, true);
  window.addEventListener('blur', pointerUp);
  F.onMouseDown = (e) => {
    if (e.isTrusted) { F.pointerDown = true; clearTimeout(downTimer); downTimer = setTimeout(pointerUp, 1500); }
    if (!AK.settings.enabled || !AK.ready || !e.isTrusted || inUi(target(e)) || AK.ui.modal) return;
    R.stopSayAll();
    const n = nodeAt(e.clientX, e.clientY);
    if (n) R.moveToNode(n, false);
  };
  let hoverTimer = 0, hoverLine = -1;
  F.onMouseMove = (e) => {
    if (!AK.settings.enabled || !AK.settings.mouseTracking || !AK.ready || !e.isTrusted || R.sayAllOn) return;
    clearTimeout(hoverTimer);
    const x = e.clientX, y = e.clientY;
    hoverTimer = setTimeout(() => {
      const n = nodeAt(x, y);
      if (!n || inUi(n)) return;
      R.lines();
      const loc = B.locate(n);
      if (!loc || loc.line === hoverLine) return;
      hoverLine = loc.line;
      R.say([B.lines[loc.line].text || 'blank']);
    }, 180);
  };
})();
