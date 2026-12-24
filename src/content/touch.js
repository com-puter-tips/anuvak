// Anuvak touch controls: an on-screen bar for phones, tablets and any screen used without a keyboard.
// Previous and Next move by the chosen unit, Activate does what Enter does, and Read starts and stops
// continuous reading. With Tap to hear on, a tap reads the item under the finger and a double tap
// activates it, so a page can be explored without setting anything off.
(() => {
  'use strict';
  const AK = globalThis.__anuvak;
  if (!AK || AK.touch) return;
  const T = (AK.touch = { shown: false, bar: null });
  const h = AK.h, R = AK.reader, S = AK.speech, U = AK.ui;
  const isPopup = AK.isExt && /popup\.html/.test(location.pathname);
  const FONT = 'font: 600 15px/1.2 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; letter-spacing: normal; ';
  // Every control is at least 48 by 48 CSS pixels, above the 44 pixel target size of WCAG 2.5.5.
  const BTN = 'all: initial; box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; flex: 1 1 auto; ' +
    'min-width: 48px; min-height: 48px; padding: 4px 10px; border: 2px solid #fff; border-radius: 10px; background: #1b1b1b; color: #fff; ' +
    'cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent; user-select: none; -webkit-user-select: none; text-align: center; ' + FONT;
  const ON = 'background: #ffd24d; color: #111; border-color: #ffd24d;';
  const SEL = 'all: initial; box-sizing: border-box; display: inline-block; flex: 1 1 auto; min-width: 48px; min-height: 48px; padding: 4px 8px; border: 2px solid #fff; ' +
    'border-radius: 10px; background: #1b1b1b; color: #fff; cursor: pointer; touch-action: manipulation; ' + FONT;
  const UNITS = [['line', 'By line'], ['heading', 'By heading'], ['link', 'By link'], ['formField', 'By form field'], ['button', 'By button'],
    ['landmark', 'By landmark'], ['table', 'By table'], ['list', 'By list'], ['graphic', 'By graphic'], ['paragraph', 'By paragraph']];

  let coarse = null;
  try { coarse = window.matchMedia('(pointer: coarse)'); } catch (e) { coarse = null; }
  // The controls are wanted on a screen whose main pointer is a finger, or when the person asked for them.
  const touchOn = () => { const st = AK.settings; return st.touchBar === 'on' || (st.touchBar !== 'off' && !!coarse && coarse.matches); };
  T.wanted = () => !!(AK.isTop && !isPopup && AK.ready && AK.settings.enabled && touchOn());
  // Tap to hear works together with the touch controls. Hiding the controls ends it, so nobody gets stuck.
  T.exploring = () => !!(AK.ready && AK.settings.enabled && !isPopup && AK.settings.tapToHear && touchOn());

  // ----- actions -----
  const move = (dir) => {
    R.stopSayAll(); R.sel = null;
    const unit = AK.settings.touchUnit || 'line';
    if (unit === 'line' || !R.QN[unit]) R.moveLine(dir); else R.quickNav(unit, dir);
  };
  const readOrStop = () => { if (R.sayAllOn) { R.stopSayAll(); S.stop(); } else R.sayAll(); sync(); };
  const activate = () => { R.stopSayAll(); R.sel = null; R.activate(); };
  const setRate = (d) => {
    const v = Math.round(AK.clamp((AK.settings.rate || 1) + d, 0.5, 4) * 10) / 10;
    AK.saveSetting('rate', v);
    R.say(['rate ' + Math.round(v * 100) + ' percent']);
  };
  const more = () => U.menu('Anuvak', [
    { label: 'Elements list', run: () => U.elementsList() },
    { label: 'Check this page', run: () => { if (AK.audit) AK.audit.runAndReport(); else R.say(['page checker not available here']); } },
    ...(AK.ai && AK.settings.ai && AK.settings.ai !== 'off' ? [{ label: 'Describe the picture, AI', run: () => AK.ai.describe() }, { label: 'Sum up this page, AI', run: () => AK.ai.summary() }] : []),
    { label: 'Read the page title', run: () => R.reportTitle() },
    { label: 'Where am I', run: () => R.reportLocation() },
    { label: 'Find text', run: () => U.prompt('Find', R.lastFind, (v) => R.find(v, 1)) },
    { label: 'Speak slower', run: () => setRate(-0.2) },
    { label: 'Speak faster', run: () => setRate(0.2) },
    { label: AK.settings.speechViewer ? 'Hide the spoken text' : 'Show the spoken text', run: () => { AK.saveSetting('speechViewer', !AK.settings.speechViewer); R.say(['speech viewer ' + (AK.settings.speechViewer ? 'on' : 'off')]); } },
    { label: 'Options', run: () => { AK.send({ t: 'openOptions' }); R.say(['opening options']); } },
    { label: 'Hide the touch controls', run: () => { R.say(['touch controls hidden. To bring them back, open Anuvak from the browser menu.']); AK.saveSetting('touchBar', 'off'); } },
    { label: 'Turn the screen reader off', run: () => { R.say(['screen reader off']); setTimeout(() => { try { AK.api.storage.local.set({ enabled: false }); } catch (e) { /* ignore */ } }, 900); } }
  ]);
  const toggleExplore = () => {
    const on = !AK.settings.tapToHear;
    AK.saveSetting('tapToHear', on);
    R.say([on ? 'tap to hear on. Tap an item to hear it. Double tap to activate it.' : 'tap to hear off']);
  };

  // ----- the bar -----
  let bar = null, readBtn = null, exploreBtn = null, unitSel = null, ticker = 0, sizer = null;
  // The bar covers the bottom of the window. The page gets that much extra room at its end, so its last
  // lines can scroll clear of the bar, and the reader is told how much of the window is taken.
  let padOn = false, padBefore = '', padPriority = '', padBase = 0;
  const room = (px) => {
    U.setInset(px);
    try {
      const root = document.documentElement, st = root.style;
      if (px > 0) {
        if (!padOn) { padBefore = st.getPropertyValue('padding-bottom'); padPriority = st.getPropertyPriority('padding-bottom'); padBase = parseFloat(getComputedStyle(root).paddingBottom) || 0; padOn = true; }
        st.setProperty('padding-bottom', Math.round(padBase + px) + 'px', 'important');
      } else if (padOn) {
        padOn = false;
        if (padBefore) st.setProperty('padding-bottom', padBefore, padPriority); else st.removeProperty('padding-bottom');
      }
    } catch (e) { /* ignore */ }
  };
  // A tap on the bar must not take keyboard focus away from the page, or Activate would lose its target.
  const keepFocus = (e) => { e.preventDefault(); };
  const act = (fn) => (e) => {
    e.preventDefault(); e.stopPropagation();
    AK.userActed = true;
    try { fn(); } catch (err) { console.error('[Anuvak] touch', err); }
  };
  const button = (id, label, name, fn) => h('button', { type: 'button', id, text: label, 'aria-label': name, css: BTN, onmousedown: keepFocus, onclick: act(fn) });
  const build = () => {
    if (bar || !U.root) return;
    readBtn = button('read', 'Read', 'Read from here', readOrStop);
    exploreBtn = button('explore', 'Tap to hear', 'Tap to hear', toggleExplore);
    unitSel = h('select', { id: 'unit', 'aria-label': 'Previous and Next move', css: SEL });
    for (const [v, label] of UNITS) unitSel.appendChild(h('option', { value: v, text: label }));
    unitSel.addEventListener('change', () => {
      AK.userActed = true;
      AK.saveSetting('touchUnit', unitSel.value);
      R.say(['move ' + (UNITS.find((u) => u[0] === unitSel.value) || UNITS[0])[1].toLowerCase()]);
    });
    bar = h('div', { id: 'touchbar', role: 'toolbar', 'aria-label': 'Anuvak touch controls',
      css: 'position: fixed; left: 0; right: 0; bottom: 0; display: none; flex-wrap: wrap; gap: 6px; box-sizing: border-box; padding: 6px; ' +
        'padding: 6px max(6px, env(safe-area-inset-right)) max(6px, env(safe-area-inset-bottom)) max(6px, env(safe-area-inset-left)); ' +
        'background: rgba(17,17,17,.96); border-top: 2px solid #ff8c00; touch-action: manipulation;' },
      button('prev', 'Previous', 'Previous', () => move(-1)),
      button('next', 'Next', 'Next', () => move(1)),
      button('activate', 'Activate', 'Activate', activate),
      readBtn, unitSel, exploreBtn,
      button('more', 'More', 'More Anuvak commands', more));
    U.root.appendChild(bar);
    T.bar = bar;
    try { sizer = new ResizeObserver(() => { if (T.shown) room(bar.getBoundingClientRect().height); }); sizer.observe(bar); } catch (e) { sizer = null; }
  };
  // Keeps the labels in step with what the reader is doing.
  const sync = () => {
    if (!bar) return;
    const reading = !!R.sayAllOn;
    if (readBtn.textContent !== (reading ? 'Stop' : 'Read')) { readBtn.textContent = reading ? 'Stop' : 'Read'; readBtn.setAttribute('aria-label', reading ? 'Stop reading' : 'Read from here'); }
    const on = !!AK.settings.tapToHear;
    if (exploreBtn.getAttribute('aria-pressed') !== String(on)) { exploreBtn.setAttribute('aria-pressed', String(on)); exploreBtn.style.cssText = BTN + (on ? ON : ''); }
    if (unitSel.value !== AK.settings.touchUnit) unitSel.value = AK.settings.touchUnit || 'line';
  };
  let ownTouchAction = false;
  T.refresh = () => {
    if (!U.root && U.init) { try { U.init(); } catch (e) { /* no document yet */ } }
    const want = T.wanted();
    if (want) build();
    if (bar) {
      bar.style.display = want ? 'flex' : 'none';
      T.shown = want;
      room(want ? bar.getBoundingClientRect().height : 0);
      sync();
      clearInterval(ticker);
      ticker = want ? setInterval(sync, 500) : 0;
    }
    // A double tap must not zoom the page while it means activate.
    try {
      const root = document.documentElement, exploring = T.exploring();
      if (exploring && !root.style.touchAction) { root.style.touchAction = 'manipulation'; ownTouchAction = true; }
      else if (!exploring && ownTouchAction) { root.style.touchAction = ''; ownTouchAction = false; }
    } catch (e) { /* ignore */ }
  };

  // ----- tap to hear -----
  const inUi = (el) => !!AK.uiHost && (el === AK.uiHost || AK.uiHost.contains(el));
  const ours = (e) => e.isTrusted && T.exploring() && !inUi(e.target) && !(U && U.modal);
  let lastTap = { el: null, t: 0 };
  const onClick = (e) => {
    if (!ours(e) || e.detail === 0) return;     // a click made with the keyboard or by an assistive tool goes through
    e.preventDefault(); e.stopImmediatePropagation();
    AK.userActed = true;
    R.stopSayAll(); R.sel = null;
    const now = Date.now(), el = e.target;
    if (lastTap.el === el && now - lastTap.t < 600) { lastTap = { el: null, t: 0 }; R.activate(); return; }
    lastTap = { el, t: now };
    const n = (AK.focus && AK.focus.nodeAt && AK.focus.nodeAt(e.clientX, e.clientY)) || el;
    if (!R.moveToNode(n, true) && n !== el) R.moveToNode(el, true);
  };
  // The page must not react to the finger either. Scrolling is left alone: nothing here cancels a touch.
  const hush = (e) => {
    if (!ours(e)) return;
    if (e.type === 'mousedown' && e.cancelable) e.preventDefault();   // no focus change, so no on-screen keyboard
    e.stopImmediatePropagation();
  };
  window.addEventListener('click', onClick, true);
  for (const type of ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'dblclick']) window.addEventListener(type, hush, true);
  for (const type of ['touchstart', 'touchend']) window.addEventListener(type, hush, { capture: true, passive: true });

  AK.on('ready', T.refresh);
  AK.on('settings', T.refresh);
  AK.on('cursor', sync);
  try { if (coarse) coarse.addEventListener('change', T.refresh); } catch (e) { /* older browsers */ }
  if (AK.ready) T.refresh();
})();
