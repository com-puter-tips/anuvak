// Anuvak dictation window. It listens with speech recognition that runs on this device (listen.js), shows what
// it heard so the person can correct it, and hands the text to the field that asked. This window is the only
// place where the microphone is used for dictation: the website never gets it, and while the microphone is on
// this window is on the screen. Nothing is sent and nothing is kept.
(() => {
  'use strict';
  const AK = globalThis.__anuvak, S = AK.speech, L = AK.listen, api = AK.api;
  const id = new URLSearchParams(location.search).get('id') || '';
  const $ = (x) => document.getElementById(x);
  const LANGS = ['en-US', 'en-GB', 'en-IN', 'hi-IN', 'gu-IN', 'es-ES', 'es-MX', 'de-DE', 'fr-FR', 'it-IT', 'pt-BR', 'ja-JP', 'ko-KR', 'zh-CN', 'zh-TW', 'pl-PL', 'ru-RU', 'tr-TR', 'id-ID', 'th-TH', 'vi-VN'];
  const NO_NET = ' Anuvak does not use speech recognition over the network.';
  let listening = false, open = false, retry = 0, lang = 'en-US';
  const send = (msg) => AK.send(Object.assign({ id }, msg));
  const nameOf = (code) => { try { const d = new Intl.DisplayNames(['en'], { type: 'language' }); return d.of(code) || code; } catch (e) { return code; } };
  // Anuvak speaks here only for people who use it as their screen reader, and never while the microphone is on,
  // so that it does not write down its own voice.
  const speak = (text, then, always) => {
    let went = false;
    const go = () => { if (went) return; went = true; if (then) then(); };
    if ((!AK.settings.enabled && !always) || listening || !text) { go(); return; }
    try { S.speak({ text, raw: true }, { interrupt: true, force: true, onEnd: go }); } catch (e) { go(); return; }
    if (then) setTimeout(go, Math.min(12000, 2500 + text.length * 90));
  };
  const status = (text, quiet) => { $('status').textContent = text; if (!quiet) speak(text); };
  const show = () => {
    document.body.classList.toggle('listening', listening);
    $('listen').textContent = listening ? 'Stop listening (F4)' : 'Listen again (F4)';
    for (const b of ['insert', 'listen', 'readback']) $(b).disabled = !open;
  };
  const join = (a, b) => { b = String(b || '').replace(/\s+/g, ' ').trim(); if (!b) return a; return a && !/\s$/.test(a) ? a + ' ' + b : a + b; };
  const onText = (fin, inter) => { if (fin) $('text').value = join($('text').value, fin); $('interim').textContent = inter || ''; };
  const onEnd = (why) => {
    listening = false; $('interim').textContent = ''; show();
    const heard = $('text').value.trim();
    if (why === 'not-allowed' || why === 'service-not-allowed') status('The browser did not let Anuvak use the microphone. Allow the microphone for this window, then press Listen again.');
    else if (why === 'audio-capture') status('No microphone was found.');
    else if (why === 'language-not-supported') status('Speech recognition for ' + nameOf(lang) + ' is not on this device.' + NO_NET);
    else if (why === 'network') status('The browser tried to use the network, so Anuvak stopped listening.' + NO_NET);
    else status((why === 'idle' ? 'Stopped listening after a minute of silence.' : 'Stopped listening.') + (heard ? ' Heard: ' + heard + '. Enter puts it into the field, Escape cancels.' : ' Nothing was heard yet.'));
  };
  const begin = async () => {
    clearTimeout(retry);
    if (!open) return;
    $('get').hidden = true;
    lang = L.tag($('lang').value);
    const r = await L.start({ lang, onText, onEnd });
    listening = !!r.ok; show();
    const name = nameOf(lang);
    if (r.ok) status('Listening. Speak now.', true);
    else if (r.why === 'downloadable') { $('get').hidden = false; status('Speech recognition for ' + name + ' is not on this device yet. The browser can download it, about 60 megabytes in Chrome. Nothing is downloaded until you press the Download button.'); }
    else if (r.why === 'downloading') { status('The browser is downloading speech recognition for ' + name + '. Anuvak tries again in a moment.', true); retry = setTimeout(begin, 4000); }
    else if (r.why === 'none') status('This browser does not offer speech recognition that runs on this device.' + NO_NET);
    else if (r.why === 'notlocal') status('This browser did not promise to keep speech recognition on this device, so Anuvak did not start it.' + NO_NET);
    else if (r.why === 'unavailable') status('This browser has no speech recognition on this device for ' + name + '. You can choose another language below.' + NO_NET);
    else status('Speech recognition could not be started.');
  };
  const close = () => { try { window.close(); } catch (e) { /* the background closes it */ } };
  const insert = async () => {
    const text = $('text').value.trim();
    if (!open) return;
    if (!text) { status('There is no text yet.'); return; }
    L.stop(); listening = false; show();
    const r = await send({ t: 'dictateText', text });
    if (r && r.ok) { open = false; $('status').textContent = 'Inserted. This window closes.'; close(); }
    else status('The field is no longer there. The text is still in this window, so you can copy it.');
  };
  const cancel = async () => { L.stop(); listening = false; open = false; await send({ t: 'dictateDone' }); close(); };
  const toggle = () => { if (!open) return; if (listening) L.stop(true); else begin(); };
  const readBack = () => {
    const text = $('text').value.trim();
    if (listening) { L.stop(); listening = false; show(); }
    speak(text || 'There is no text yet.', null, true);
  };
  const wire = () => {
    $('insert').addEventListener('click', insert);
    $('cancel').addEventListener('click', cancel);
    $('listen').addEventListener('click', toggle);
    $('readback').addEventListener('click', readBack);
    $('download').addEventListener('click', async (e) => {
      if (!e.isTrusted) return;
      $('get').hidden = true;
      status('The browser is downloading speech recognition for ' + nameOf(lang) + '.', true);
      const ok = await L.install(lang, e);
      if (ok) begin(); else { $('get').hidden = false; status('The download did not work. You can try again.'); }
    });
    $('lang').addEventListener('change', () => { AK.saveSetting('dictateLang', $('lang').value); L.stop(); listening = false; show(); begin(); });
    let tabbed = false;
    window.addEventListener('keydown', (e) => {
      tabbed = e.key === 'Tab';
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const on = e.target && e.target.localName;
      if (e.key === 'Escape') { e.preventDefault(); cancel(); }
      else if (e.key === 'F4') { e.preventDefault(); toggle(); }
      else if (e.key === 'F2') { e.preventDefault(); readBack(); }
      else if (e.key === 'Enter' && !e.shiftKey && on !== 'button' && on !== 'select') { e.preventDefault(); insert(); }
    }, true);
    // A control that was reached with Tab says its name, for people who use Anuvak as their screen reader.
    document.addEventListener('focusin', (e) => {
      if (!tabbed) return;
      const el = e.target, name = el && ((el.labels && el.labels[0] && el.labels[0].textContent) || el.textContent || '');
      if (name && name.trim()) speak(name.trim());
    });
    try { api.runtime.onMessage.addListener((msg) => {
      if (!msg || msg.via !== 'bg') return;
      if (msg.t === 'tts') S.onEvent(msg);
      else if ((msg.t === 'speak' || msg.t === 'stop' || msg.t === 'pause' || msg.t === 'resume') && S.backend === 'page') S.local(msg);
    }); } catch (e) { /* no runtime */ }
  };
  const start = async () => {
    await AK.loadSettings();
    try { const hello = await AK.send({ t: 'hello' }); S.backend = hello && hello.tts ? 'bg' : 'page'; S.engine = (hello && hello.engine) || (S.backend === 'bg' ? 'tts' : 'page'); } catch (e) { S.backend = 'page'; }
    const sel = $('lang'), auto = L.tag('auto'), want = AK.settings.dictateLang || 'auto';
    const add = (value, label) => { const o = document.createElement('option'); o.value = value; o.textContent = label; sel.appendChild(o); };
    add('auto', 'The language of the browser: ' + nameOf(auto));
    for (const l of LANGS) add(l, nameOf(l));
    if (want !== 'auto' && LANGS.indexOf(want) < 0) add(L.tag(want), nameOf(L.tag(want)));
    sel.value = want === 'auto' ? 'auto' : L.tag(want);
    wire();
    const info = await send({ t: 'dictateGet' });
    AK.dictateView = { state: () => ({ open, listening, lang, status: $('status').textContent, text: $('text').value, get: !$('get').hidden }) };   // for the tests
    if (!info) { show(); $('cancel').textContent = 'Close (Escape)'; status('This dictation is no longer open. Start it again from the text field.'); return; }
    open = true;
    $('into').textContent = info.label ? 'For the field: ' + info.label : 'For the text field that had the focus.';
    document.title = 'Anuvak dictation' + (info.label ? ': ' + info.label : '');
    show();
    $('text').focus();
    // The window says what it is first, and listens after that, so that it does not hear itself.
    speak('Dictation. Speak after this. Enter puts the text into the field, Escape cancels.', begin);
  };
  start();
})();
