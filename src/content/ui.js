// Anuvak on-page UI: cursor highlight, speech viewer, braille viewer and the modal dialogs
// (elements list, find). Everything lives in a closed shadow root and is styled through CSSOM,
// so page styles, page scripts and page CSP cannot interfere with it.
(() => {
  'use strict';
  const AK = globalThis.__anuvak;
  if (!AK || AK.ui) return;
  const U = (AK.ui = { modal: null, root: null });
  const h = AK.h;
  const FONT = 'font: 14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; letter-spacing: normal; text-align: left;';
  let host = null, hl = null, viewer = null, viewerLog = null, info = null, braille = null, raf = 0;

  const panel = (extra) => h('div', {
    css: 'position: fixed; max-width: min(560px, 70vw); background: rgba(17,17,17,.94); color: #fff; padding: 8px 12px; ' +
      'border-radius: 8px; pointer-events: none; box-shadow: 0 2px 12px rgba(0,0,0,.4); display: none; box-sizing: border-box; ' + FONT + extra
  });

  U.init = () => {
    if (host || !document.documentElement) return;
    // A plain element without a name of its own: nothing on the page carries the name of Anuvak.
    host = h('div', {});
    host.style.cssText = 'all: initial !important; position: fixed !important; left: 0 !important; top: 0 !important; width: 0 !important; ' +
      'height: 0 !important; z-index: 2147483647 !important; display: block !important;';
    AK.uiHost = host;
    U.root = host.attachShadow({ mode: 'closed' });
    hl = h('div', { css: 'position: fixed; pointer-events: none; box-sizing: border-box; border: 3px solid #ff8c00; outline: 2px solid #000; border-radius: 4px; display: none;' });
    viewer = panel('right: 12px; bottom: 12px;');
    info = h('div', { css: 'margin: 0 0 5px; padding-bottom: 5px; border-bottom: 1px solid #777; font-size: 12px; color: #cfe3ff; overflow-wrap: anywhere; display: none;' });
    viewerLog = h('div', {});
    viewer.id = 'viewer'; info.id = 'info'; viewerLog.id = 'log';   // names inside the closed shadow root, out of the page's reach
    viewer.append(info, viewerLog);
    braille = panel('left: 12px; bottom: 12px; font-size: 22px; line-height: 1.3;');
    U.layer = h('div', { css: 'position: fixed; left: 0; top: 0; width: 0; height: 0;' });
    // The highlight and the two viewers are visual aids. Hiding them from the accessibility tree keeps a
    // system screen reader that runs at the same time from reading everything twice.
    for (const x of [hl, viewer, braille]) x.setAttribute('aria-hidden', 'true');
    U.root.append(U.layer, hl, viewer, braille);
    document.documentElement.appendChild(host);
    const onMove = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; U.track(false); AK.emit('layout'); }); };
    window.addEventListener('scroll', onMove, { capture: true, passive: true });
    window.addEventListener('resize', onMove, { passive: true });
    U.refresh();
  };

  // Room at the bottom of the window taken by the touch controls. The viewers sit above it, and a line
  // behind it counts as out of view.
  U.inset = 0;
  U.setInset = (px) => {
    U.inset = Math.max(0, Math.round(px) || 0);
    if (viewer) viewer.style.bottom = 12 + U.inset + 'px';
    if (braille) braille.style.bottom = 12 + U.inset + 'px';
  };

  U.refresh = () => {
    if (!host) return;
    const st = AK.settings;
    const roomy = !(AK.isExt && /popup\.html/.test(location.pathname));   // the toolbar popup is too small for the viewers
    viewer.style.display = st.enabled && (st.speechViewer || AK.speech.noVoice) && AK.isTop && roomy ? 'block' : 'none';   // with no speech engine the viewer is the only output
    braille.style.display = st.enabled && st.brailleViewer && roomy ? 'block' : 'none';
    if (!st.enabled || !st.highlight) hl.style.display = 'none';
  };

  // Move the highlight box to the cursor. With scroll=true the line is also brought into view.
  U.track = (scroll) => {
    const R = AK.reader, B = AK.buffer;
    if (!hl || !R) return;
    const line = B.lines[R.line];
    if (!AK.settings.enabled || !line) { hl.style.display = 'none'; return; }
    let rc = B.rect(R.line);
    if (scroll && rc) {
      const vh = Math.max(80, window.innerHeight - U.inset), vw = window.innerWidth;
      if (rc.top < 0 || rc.bottom > vh || rc.right < 0 || rc.left > vw) {
        const el = B.elementOf(line.segs[B.segAt(line, R.off)]);
        try { el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }); } catch (e) { try { el.scrollIntoView(); } catch (e2) { /* ignore */ } }
        rc = B.rect(R.line);
        if (rc && rc.height < vh && (rc.top < 0 || rc.bottom > vh)) { window.scrollBy(0, rc.top - (vh - rc.height) / 2); rc = B.rect(R.line); }
      }
    }
    if (braille && AK.settings.brailleViewer) braille.textContent = AK.speech.braille(line.text) || '⠀';
    if (!AK.settings.highlight || !rc) { hl.style.display = 'none'; return; }
    hl.style.display = 'block';
    hl.style.left = rc.left - 4 + 'px';
    hl.style.top = rc.top - 4 + 'px';
    hl.style.width = rc.width + 8 + 'px';
    hl.style.height = rc.height + 8 + 'px';
  };

  U.addSpoken = (text) => {
    if (!viewer || !(AK.settings.speechViewer || AK.speech.noVoice) || !text) return;
    viewerLog.appendChild(h('div', { css: 'margin: 2px 0; overflow-wrap: anywhere;', text: text.length > 400 ? text.slice(0, 400) + ' ...' : text }));
    while (viewerLog.childNodes.length > 5) viewerLog.removeChild(viewerLog.firstChild);
  };

  // ----- modal dialogs -----
  const INPUT_CSS = 'all: initial; display: block; box-sizing: border-box; width: 100%; padding: 8px 10px; border: 2px solid #555; border-radius: 6px; ' +
    'background: #fff; color: #111; margin-bottom: 8px; ' + FONT;
  // Buttons inside the dialogs. Big enough for a finger: 44 by 44 CSS pixels at least.
  const BTN_CSS = 'all: initial; display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; min-width: 44px; min-height: 44px; ' +
    'padding: 6px 12px; border: 2px solid #555; border-radius: 8px; background: #fff; color: #111; cursor: pointer; touch-action: manipulation; ' + FONT;
  U.buttonCss = BTN_CSS;
  // True while the on-screen touch controls are in use. Dialogs then leave the on-screen keyboard closed.
  const byTouch = () => !!(AK.touch && AK.touch.shown);
  const openDialog = (title, kids, onKey, onClose) => {
    if (U.modal) U.modal.close(true);
    const R = AK.reader, prev = AK.activeEl();
    const box = h('div', { role: 'dialog', 'aria-label': title,
      css: 'width: min(560px, 92vw); max-height: 76vh; display: flex; flex-direction: column; background: #fff; color: #111; border-radius: 10px; ' +
        'box-shadow: 0 10px 40px rgba(0,0,0,.45); padding: 14px; box-sizing: border-box; ' + FONT },
      h('div', { css: 'display: flex; align-items: center; gap: 8px; margin-bottom: 8px;' },
        h('div', { css: 'font-weight: 600; font-size: 16px; flex: 1;', text: title }),
        h('button', { type: 'button', id: 'close', text: 'Close', 'aria-label': 'Close ' + title, css: BTN_CSS, onclick: () => { if (U.modal === modal) { modal.close(); R.say(['closed']); } } })),
      kids);
    const overlay = h('div', { css: 'position: fixed; left: 0; top: 0; width: 100vw; height: 100vh; background: rgba(0,0,0,.35); display: flex; ' +
      'align-items: flex-start; justify-content: center; padding-top: 10vh; box-sizing: border-box;' }, box);
    // A tap belongs to the control under the finger. Chromium 116 on a screen with three device pixels per pixel hands some
    // taps to a neighboring button, although the finger rests on another one. The dialog compares the two and puts that right.
    // With no control under the finger, for a tap between two buttons, the choice of the browser stands.
    const CONTROL = 'button, input, select, textarea, a[href], [role="option"], [role="button"]';
    const control = (n) => (n && n.closest ? n.closest(CONTROL) : null);
    let finger = null, fixing = false;
    overlay.addEventListener('pointerdown', (e) => { finger = e.pointerType === 'touch' ? { x: e.clientX, y: e.clientY, at: Date.now() } : null; }, true);
    overlay.addEventListener('click', (e) => {
      const f = finger;
      finger = null;
      if (fixing || !f || Date.now() - f.at > 1500) return;
      let under = null;
      try { under = control(U.root.elementFromPoint(f.x, f.y)); } catch (err) { under = null; }
      if (!under || under.disabled || under === control(e.target) || !overlay.contains(under)) return;
      e.preventDefault();
      e.stopPropagation();
      fixing = true;
      try { under.click(); } finally { fixing = false; }
    }, true);
    U.root.appendChild(overlay);
    const close = (silent) => {
      if (U.modal !== modal) return;
      U.modal = null;
      overlay.remove();
      if (prev && prev.isConnected && prev !== document.body && prev !== host) { R.expectFocus = prev; try { prev.focus({ preventScroll: true }); } catch (e) { /* ignore */ } R.expectFocus = null; }
      if (onClose && !silent) onClose();
    };
    const modal = (U.modal = { onKey, close });
    return modal;
  };

  U.prompt = (title, initial, cb) => {
    const input = h('input', { type: 'text', 'aria-label': title, value: initial || '', css: INPUT_CSS });
    const m = openDialog(title, [input, h('div', { css: 'color: #444; font-size: 12px;', text: 'Enter: search. Escape: cancel.' })], (e, key) => {
      if (key === 'escape') { m.close(); AK.reader.say(['cancelled']); return true; }
      if (key === 'enter') { const v = input.value; m.close(); cb(v); return true; }
      return false;
    });
    input.focus();
    input.select();
    AK.reader.say([title, 'edit', initial || '']);
  };

  // A list of actions as large buttons, for the touch controls. Arrow keys, Enter and Escape work too.
  U.menu = (title, items) => {
    let sel = 0;
    const list = h('div', { id: 'menu', css: 'overflow: auto; display: flex; flex-direction: column; gap: 6px;' });
    const run = (it) => { m.close(true); try { it.run(); } catch (e) { console.error('[Anuvak] menu', e); } };
    const buttons = items.map((it) => h('button', { type: 'button', text: it.label, css: BTN_CSS + 'justify-content: flex-start; width: 100%;', onclick: () => run(it) }));
    const mark = () => buttons.forEach((b, i) => { b.style.outline = i === sel ? '3px solid #1a56db' : 'none'; });
    for (const b of buttons) list.appendChild(b);
    const m = openDialog(title, [list], (e, key) => {
      if (key === 'escape') { m.close(); AK.reader.say(['closed']); return true; }
      if (key === 'arrowdown' || key === 'arrowup') {
        sel = (sel + (key === 'arrowdown' ? 1 : -1) + items.length) % items.length;
        mark();
        AK.reader.say([items[sel].label, (sel + 1) + ' of ' + items.length]);
        return true;
      }
      if (key === 'enter' || key === 'space') { run(items[sel]); return true; }
      return true;
    });
    AK.reader.say([title, items.length + ' items']);
    return m;
  };

  U.elementsList = () => {
    const R = AK.reader;
    const types = [['links', 'Links'], ['headings', 'Headings'], ['formFields', 'Form fields'], ['buttons', 'Buttons'], ['landmarks', 'Landmarks']];
    let ti = 0, items = [], shown = [], sel = 0;
    const tabs = h('div', { css: 'display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 8px;' });
    const input = h('input', { type: 'text', 'aria-label': 'Filter', placeholder: 'Type to filter', css: INPUT_CSS });
    const list = h('div', { role: 'listbox', css: 'overflow: auto; flex: 1; min-height: 120px; border: 1px solid #bbb; border-radius: 6px;' });
    const hint = h('div', { css: 'margin-top: 8px; color: #444; font-size: 12px;',
      text: 'Up and Down: choose. Tab: next type. Enter: move there. Shift+Enter: activate. Escape: close.' });
    const render = () => {
      tabs.textContent = '';
      types.forEach((t, i) => tabs.appendChild(h('span', { text: t[1], onclick: () => pick(i),
        css: 'padding: 3px 10px; border-radius: 12px; border: 1px solid #555; cursor: pointer; ' + (byTouch() ? 'padding: 10px 14px; border-radius: 22px; ' : '') +
          (i === ti ? 'background: #111; color: #fff;' : 'background: #fff; color: #111;') })));
      list.textContent = '';
      shown.slice(0, 2000).forEach((it, i) => {
        const row = h('div', { role: 'option', 'aria-selected': i === sel ? 'true' : 'false', text: it.label || '(no name)', onclick: () => { m.close(); R.goTo(it, false); },
          css: 'padding: 5px 10px; overflow-wrap: anywhere; cursor: pointer; ' + (byTouch() ? 'padding: 12px 10px; border-bottom: 1px solid #ddd; ' : '') + (i === sel ? 'background: #1a56db; color: #fff;' : '') });
        list.appendChild(row);
        if (i === sel) { try { row.scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ } }
      });
      if (!shown.length) list.appendChild(h('div', { css: 'padding: 8px 10px; color: #555;', text: 'No items' }));
    };
    const current = () => (shown[sel] ? [shown[sel].label || 'no name', (sel + 1) + ' of ' + shown.length] : ['no items']);
    const filter = () => {
      const q = input.value.trim().toLowerCase();
      shown = q ? items.filter((i) => i.label.toLowerCase().includes(q)) : items;
      sel = 0;
      render();
    };
    const load = () => { items = R.collect(types[ti][0]); filter(); };
    const pick = (i) => { ti = i; input.value = ''; load(); R.say([types[ti][1], shown.length + ' items'].concat(current())); };
    if (byTouch()) hint.textContent = 'Tap a type, then tap an item to move there.';
    const m = openDialog('Elements list', [tabs, input, list, hint], (e, key) => {
      if (key === 'escape') { m.close(); R.say(['closed']); return true; }
      if (key === 'arrowdown' || key === 'arrowup') {
        if (shown.length) sel = (sel + (key === 'arrowdown' ? 1 : -1) + shown.length) % shown.length;
        render();
        R.say(current());
        return true;
      }
      if (key === 'tab') {
        ti = (ti + (e.shiftKey ? -1 : 1) + types.length) % types.length;
        input.value = '';
        load();
        R.say([types[ti][1], shown.length + ' items'].concat(current()));
        return true;
      }
      if (key === 'enter') {
        const it = shown[sel];
        m.close();
        if (it) R.goTo(it, e.shiftKey);
        return true;
      }
      return false;
    });
    input.addEventListener('input', () => { filter(); R.say([shown.length + ' items'].concat(current()), { interrupt: false }); });
    load();
    if (!byTouch()) input.focus();
    R.say(['Elements list', types[ti][1], shown.length + ' items'].concat(current()));
  };

  // For developers: the role, accessible name and states Anuvak worked out for the element under the cursor.
  // Roles that hold other content. Running text inside one is text, not the landmark or the list itself.
  const HOLDER = /^(main|banner|contentinfo|complementary|navigation|region|form|search|article|document|application|group|list|table|grid|treegrid|rowgroup|row|toolbar|tablist|tabpanel|menu|menubar|tree|listbox|radiogroup|feed|figure|dialog|alertdialog|blockquote|note|log|status|alert|marquee|timer)$/;
  U.elementInfo = () => {
    const R = AK.reader, B = AK.buffer, A = AK.a11y, line = B.lines[R.line];
    if (!line || !line.segs.length) return '';
    const short = (t) => (t.length > 80 ? t.slice(0, 80) + ' ...' : t);
    const seg = line.segs[B.segAt(line, R.off)], isText = seg.node.nodeType !== 1;
    let el = B.elementOf(seg), role = '';
    for (let i = 0; el && i < 5; el = A.parent(el), i++) { role = A.role(el); if (role && !/^(generic|presentation|none)$/.test(role)) break; role = ''; }
    if (!el || !role) return 'Role: none (plain text)';
    if (isText && (role === 'paragraph' || HOLDER.test(role))) {
      // The cursor is on running text. Say so and name what holds it. Without this the line would read
      // "Role: main" for every paragraph of a page, as if the text were the landmark.
      let holder = role === 'paragraph' ? A.parent(el) : el, inside = '';
      for (let i = 0; holder && i < 12; holder = A.parent(holder), i++) { const r = A.role(holder); if (r && HOLDER.test(r)) { inside = r; break; } }
      const label = inside ? AK.clean(A.name(holder)) : '';
      return 'Role: ' + (role === 'paragraph' ? 'paragraph' : 'text') + (inside ? ', inside: ' + inside + (label ? ' ' + short(label) : '') : '');
    }
    let states = [];
    try { states = A.states(el, role) || []; } catch (e) { states = []; }
    const name = AK.clean(A.name(el));
    let level = 0;
    try { level = role === 'heading' ? A.level(el, role) || 0 : 0; } catch (e) { level = 0; }
    return 'Role: ' + role + (level ? ', level ' + level : '') + (name ? ', name: ' + short(name) : ', no name') + (states.length ? ', states: ' + [].concat(states).join(', ') : '');
  };
  const showInfo = () => {
    if (!info) return;
    const on = !!AK.settings.elementInfo;
    info.style.display = on ? 'block' : 'none';
    if (on) { try { info.textContent = U.elementInfo(); } catch (e) { info.textContent = ''; } }
  };
  AK.on('cursor', () => { U.track(!(AK.focus && AK.focus.pointerDown)); showInfo(); });
  AK.on('spoken', (text) => { if (AK.isTop) U.addSpoken(text); });
  AK.on('settings', () => { U.refresh(); U.track(false); });
})();
