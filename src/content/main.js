// Anuvak bootstrap: loads settings, wires observers and listeners, announces page loads and
// handles messages from the background worker (speech events, frame hand-over, popup commands).
(() => {
  'use strict';
  const AK = globalThis.__anuvak;
  if (!AK || AK.started) return;
  AK.started = true;
  const A = AK.a11y, B = AK.buffer, S = AK.speech, R = AK.reader, F = AK.focus, U = AK.ui;
  const isPopup = AK.isExt && /popup\.html/.test(location.pathname);

  const isPdf = AK.isTop && !AK.isExt && document.contentType === 'application/pdf';
  const PDF_HINT = 'This PDF is in the browser viewer, which extensions cannot read. Press the screen reader key with Shift and P to open it in the Anuvak PDF reader.';
  // The browser hides modifier keys from pages (resist fingerprinting). Say which keys still work, at most
  // once in twelve hours, since the browser will be the same on every page.
  AK.on('hiddenmods', () => {
    if (Date.now() - (AK.settings.modifierHintAt || 0) < 12 * 3600 * 1000) return;
    AK.saveSetting('modifierHintAt', Date.now());
    const lock = AK.keys.keyFor('srKey');
    AK.reader.say(['This browser hides the Alt key from web pages, so Control plus Alt cannot be the screen reader key here. Use Insert' +
      (lock ? ', or press ' + lock.replace(/\+/g, ' plus ').replace(';', 'Semicolon').replace('ctrl', 'Control') + ' and then the command key.' : '.')], { interrupt: false });
  });
  // Speech stopped working or came back: show or hide the speech viewer and say why there is no sound.
  AK.on('voiceless', (why) => { if (!AK.isTop || !AK.ready) return; U.refresh(); if (why) U.addSpoken(S.silentNote()); });
  const announceLoad = () => {
    if (!AK.settings.enabled || document.hidden || !AK.isTop) return;
    if (S.noVoice) { U.refresh(); U.addSpoken(S.silentNote()); }
    if (document.documentElement.hasAttribute('data-anuvak-defer')) return;   // the page announces itself when its content is ready
    if (isPdf) { S.speak([decodeURIComponent(location.pathname.split('/').pop() || 'PDF'), PDF_HINT]); return; }
    const title = document.title || 'untitled page';
    const ae = AK.activeEl();
    const inField = !!ae && ae !== document.body && A.needsFocusMode(ae);
    if (inField) {
      if (AK.settings.autoFocusMode) R.setMode('focus', true);
      R.moveToNode(ae, false);
      S.speak([title, A.describe(ae)]);
      return;
    }
    S.speak(title, {
      onEnd: () => { if (AK.settings.autoSayAll && !AK.userActed && !isPopup && AK.settings.enabled && !document.hidden) R.sayAll(); }
    });
  };

  const onMessage = (msg) => {
    if (!msg || msg.via !== 'bg') return;
    switch (msg.t) {
      case 'tts': S.onEvent(msg); break;
      case 'speak': case 'stop': case 'pause': case 'resume':
        if (AK.isTop && S.backend === 'page') { if (msg.t === 'speak') AK.emit('spoken', (msg.items || []).map((i) => i.text).join(' '), {}); S.local(msg); }
        break;
      case 'spoken': if (AK.isTop) U.addSpoken(msg.text); break;
      case 'frameExit': {
        const fr = document.activeElement;
        if (!AK.settings.enabled || msg.depth !== AK.depth + 1 || !fr || !/^i?frame$/.test(fr.localName)) break;
        R.lines();
        const loc = B.locate(fr);
        try { fr.blur(); window.focus(); } catch (e) { /* ignore */ }
        if (loc) { R.line = AK.clamp(loc.line + (msg.dir > 0 ? 1 : -1), 0, B.lines.length - 1); R.off = 0; }
        R.readLine({ pre: ['out of frame'] });
        break;
      }
      case 'cmd':
        if (AK.isTop) AK.keys.run(msg.name);
        break;
    }
  };

  // Answers the self-test page, which asks every open web tab whether Anuvak is running in it.
  try {
    AK.api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
      if (msg && msg.via === 'bg' && msg.t === 'ping' && AK.isTop) sendResponse({ pong: true, ready: !!AK.ready, enabled: !!AK.settings.enabled, paused: !!AK.sitePaused, backend: S.backend || '', tr: !!(AK.tr && AK.tr.has()), secure: !!window.isSecureContext });
    });
  } catch (e) { /* no runtime */ }

  // Ask the background who speaks: the browser speech interface, the built-in voice, or this page itself.
  // Asked again when the voice setting changes and after a phrase failed, because the answer can change.
  const greet = async () => {
    const hello = await AK.send({ t: 'hello' });
    S.backend = hello && hello.tts ? 'bg' : 'page';
    S.engine = (hello && hello.engine) || (S.backend === 'bg' ? 'tts' : 'page');
  };
  AK.on('settings', (diff) => { if ('voice' in diff) greet(); });
  AK.on('speechfailed', () => { greet(); });

  const start = async () => {
    await AK.loadSettings();
    AK.keys.bind();   // apply the person's own key choices
    await greet();
    // The browser's PDF viewer is closed to extensions, so PDFs open in Anuvak's own reader instead.
    // Coming back with the Back button, or choosing the original view, leaves the PDF where it is.
    if (isPdf && AK.settings.enabled && AK.settings.pdfReader && !/anuvak=original/.test(location.hash)) {
      const nav = performance.getEntriesByType('navigation')[0];
      if (!nav || nav.type !== 'back_forward') { AK.send({ t: 'openPdf', url: location.href }); return; }
    }
    // On a paused site Anuvak adds nothing to the page and watches nothing until the pause is lifted.
    if (AK.sitePaused) await new Promise((res) => AK.on('settings', (d) => { if (d.enabled) res(); }));
    // Wait for the page, but not forever: some pages keep their HTML open and never finish loading. Six seconds after
    // the page began, Anuvak starts with what is there, and reads the rest as it arrives.
    if (document.readyState === 'loading') {
      await new Promise((res) => {
        document.addEventListener('DOMContentLoaded', res, { once: true });
        const look = () => { if (document.readyState !== 'loading' || (document.body && performance.now() > 6000)) res(); else setTimeout(look, 400); };
        setTimeout(look, 400);
      });
    }
    U.init();

    const observer = new MutationObserver((records) => {
      let relevant = false;
      for (const r of records) { if (!AK.uiHost || (r.target !== AK.uiHost && !AK.uiHost.contains(r.target))) { relevant = true; break; } }
      if (!relevant) return;
      B.dirty = true;
      if (AK.settings.enabled && AK.ready) F.onMutations(records);
      AK.emit('mutated', records);
    });
    observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true });

    document.addEventListener('focusin', F.onFocusIn, true);
    document.addEventListener('change', F.onChange, true);
    document.addEventListener('input', F.onInput, true);
    document.addEventListener('toggle', F.onToggle, true);
    document.addEventListener('mousedown', F.onMouseDown, true);
    document.addEventListener('mousemove', F.onMouseMove, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      if (!AK.isTop) return;
      if (document.hidden) { R.stopSayAll(); if (S.backend === 'page') S.stop(); }
      else if (AK.settings.enabled) S.speak(document.title || 'untitled page');
    });
    window.addEventListener('pagehide', () => { R.stopSayAll(); if (AK.isTop) S.stop(); });
    // A child frame that gains focus without a focused control starts reading from its cursor.
    window.addEventListener('focus', (e) => {
      if (AK.isTop || e.target !== window || !AK.settings.enabled) return;
      setTimeout(() => {
        const ae = document.activeElement;
        if (!document.hasFocus() || (ae && ae !== document.body && ae !== document.documentElement)) return;
        R.lastContainers = [];
        R.readLine({ pre: ['frame', document.title] });
      }, 60);
    });
    try { AK.api.runtime.onMessage.addListener((msg) => { onMessage(msg); }); } catch (e) { /* no runtime */ }

    AK.on('settings', (diff) => {
      if (!('enabled' in diff)) return;
      // With chrome.tts the background worker announces on and off itself, so it is heard on every tab.
      const local = S.backend === 'page', here = AK.isTop && !document.hidden;
      if (!diff.enabled) { R.stopSayAll(); R.mode = 'browse'; if (local && here) S.speak('screen reader off', { force: true }); }
      else if (here) S.speak(local ? ['screen reader on', document.title] : [document.title], { interrupt: local });
    });
    AK.on('dead', () => { observer.disconnect(); if (AK.uiHost) AK.uiHost.remove(); });

    AK.ready = true;
    AK.emit('ready');
    setTimeout(announceLoad, isPopup ? 50 : 350);
  };
  start();
})();
