// Anuvak self-test. Runs inside the browser it is opened in and reports what works there.
// It exists because the automated suites run in Chromium only: Firefox, Tor Browser and Safari are
// checked by loading the package and opening this page.
(() => {
  'use strict';
  const AK = globalThis.__anuvak, api = AK.api, A = AK.a11y, S = AK.speech, R = AK.reader, B = AK.buffer, T = AK.audit;
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
  const within = (p, ms) => Promise.race([p, new Promise((res, rej) => setTimeout(() => rej(new Error('no answer within ' + ms + ' ms')), ms))]);
  const MINI_PDF = 'JVBERi0xLjQKMSAwIG9iago8PCAvVHlwZSAvQ2F0YWxvZyAvUGFnZXMgMiAwIFIgPj4KZW5kb2JqCjIgMCBvYmoKPDwgL1R5cGUgL1BhZ2VzIC9LaWRzIFszIDAgUl0gL0NvdW50IDEgPj4KZW5kb2JqCjMgMCBvYmoKPDwgL1R5cGUgL1BhZ2UgL1BhcmVudCAyIDAgUiAvTWVkaWFCb3ggWzAgMCAzMDAgMTAwXSAvQ29udGVudHMgNCAwIFIgL1Jlc291cmNlcyA8PCAvRm9udCA8PCAvRjEgNSAwIFIgPj4gPj4gPj4KZW5kb2JqCjQgMCBvYmoKPDwgL0xlbmd0aCA0NiA+PgpzdHJlYW0KQlQgL0YxIDE4IFRmIDIwIDUwIFRkIChBbnV2YWsgc2VsZiB0ZXN0KSBUaiBFVAplbmRzdHJlYW0KZW5kb2JqCjUgMCBvYmoKPDwgL1R5cGUgL0ZvbnQgL1N1YnR5cGUgL1R5cGUxIC9CYXNlRm9udCAvSGVsdmV0aWNhID4+CmVuZG9iagp4cmVmCjAgNgowMDAwMDAwMDAwIDY1NTM1IGYgCjAwMDAwMDAwMDkgMDAwMDAgbiAKMDAwMDAwMDA1OCAwMDAwMCBuIAowMDAwMDAwMTE1IDAwMDAwIG4gCjAwMDAwMDAyNDEgMDAwMDAgbiAKMDAwMDAwMDMzNyAwMDAwMCBuIAp0cmFpbGVyCjw8IC9TaXplIDYgL1Jvb3QgMSAwIFIgPj4Kc3RhcnR4cmVmCjQwNwolJUVPRgo=';
  const UA = navigator.userAgent;
  const BROWSER = /Firefox\//.test(UA) ? 'firefox' : (/Safari\//.test(UA) && !/Chrom|Edg\/|OPR\//.test(UA) ? 'safari' : 'chromium');
  const HOW_ACCESS = { safari: 'Press Allow Anuvak on all websites above, or click the Anuvak toolbar button and choose Always Allow on Every Website.',
    firefox: 'Press Allow Anuvak on all websites above, or open Anuvak in about:addons and allow it under Permissions.',
    chromium: 'Open the extension details and set Site access to On all sites.' }[BROWSER];
  const HOW_PRIVATE = { safari: 'To use it in Private Browsing, check Allow in Private Browsing for Anuvak in Safari Settings, Extensions.',
    firefox: 'Tor Browser and private windows need Run in Private Windows set to Allow for Anuvak in about:addons.',
    chromium: 'To use it in private windows, turn on the private or incognito option in the extension details.' }[BROWSER];
  let speechLine = '';
  const said = [];
  AK.on('spoken', (text) => said.push(String(text)));

  const pass = (detail) => ({ state: 'pass', detail: detail || '' });
  const fail = (detail) => ({ state: 'fail', detail: detail || '' });
  const note = (detail) => ({ state: 'note', detail: detail || '' });
  const press = (key, code) => {
    const down = new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true });
    document.body.dispatchEvent(down);
    document.body.dispatchEvent(new KeyboardEvent('keyup', { key, code, bubbles: true, cancelable: true }));
    return down.defaultPrevented;
  };
  const hears = async (key, code, words) => {
    said.length = 0;
    const eaten = press(key, code);
    await sleep(250);
    const heard = said.join(' | '), missing = words.filter((w) => heard.toLowerCase().indexOf(w.toLowerCase()) < 0);
    if (!eaten) return fail('the key ' + key + ' was not handled');
    return missing.length ? fail('expected to hear ' + missing.join(', ') + '; heard: ' + (heard || 'nothing')) : pass('heard: ' + heard.slice(0, 90));
  };

  const CHECKS = [
    ['Browser', async () => note(navigator.userAgent)],
    ['Extension', async () => { const m = api.runtime.getManifest(); return note(m.name + ' ' + m.version + ', manifest version ' + m.manifest_version); }],
    ['Private window', async () => note(api.extension && api.extension.inIncognitoContext ? 'yes, this is a private window' : 'no')],
    ['Settings storage', async () => {
      const v = 'v' + Date.now();
      await within(api.storage.local.set({ selftest: v }), 3000);
      const back = await within(api.storage.local.get({ selftest: '' }), 3000);
      await api.storage.local.remove('selftest');
      return back.selftest === v ? pass('write and read back') : fail('read back ' + JSON.stringify(back.selftest));
    }],
    ['Background script answers', async () => {
      const r = await within(api.runtime.sendMessage({ t: 'hello' }), 4000);
      return r && typeof r.tts === 'boolean' ? pass(r.tts ? 'speech goes through the browser speech API' : 'speech goes through the page (Web Speech API)') : fail('unexpected answer: ' + JSON.stringify(r));
    }],
    ['Speech engine', async () => {
      const linux = /Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent);
      const silent = 'so this browser cannot speak. Anuvak shows its speech as text in the speech viewer.' +
        (linux ? ' On Linux, browsers take their voices from Speech Dispatcher: install it with a voice, then restart the browser.' + (S.backend === 'bg' ? ' Chrome may also need to be started with --enable-speech-dispatcher.' : '') : '');
      // Where the built-in voice exists and could not start the sound output, say so next to the rest.
      let voiceState = null;
      try { voiceState = await within(api.runtime.sendMessage({ t: 'voiceStats' }), 3000); } catch (e) { voiceState = null; }
      const voiceOut = voiceState && voiceState.canHost && voiceState.broken ? ' The built-in voice could not start the sound output of this browser.' : '';
      if (S.backend === 'bg') {
        const list = (await within(api.runtime.sendMessage({ t: 'voices' }), 3000)) || [];
        const own = list.filter((v) => !v.builtin).length;
        if (S.engine === 'pico') {
          let check = null;
          try { check = await within(api.runtime.sendMessage({ t: 'voiceCheck' }), 5000); } catch (e) { check = null; }
          if (check && check.running) return pass('Anuvak built-in voice (SVOX Pico, US English)' + (own ? ', chosen in the options' : ', used because the browser has no voice of its own'));
          AK.emit('speechfailed');   // ask again who speaks, now that the built-in voice is out
          return note('The built-in voice could not start the sound output of this browser' + (own ? ', so a browser voice is used instead.' : ', and the browser lists no voice of its own, ' + silent));
        }
        return own ? pass('browser speech API (tts) with ' + own + ' voices') : note('The browser speech API lists no voice, ' + silent + voiceOut);
      }
      const synth = window.speechSynthesis;
      if (!synth) return note('This browser has no speech engine. Anuvak cannot talk here and shows its speech as text in the speech viewer.');
      let voices = synth.getVoices();
      if (!voices.length) { await Promise.race([new Promise((res) => synth.addEventListener('voiceschanged', res, { once: true })), sleep(1500)]); voices = synth.getVoices(); }
      return voices.length ? pass('Web Speech API with ' + voices.length + ' voices') : note('The Web Speech API is present but lists no voice, ' + silent + voiceOut);
    }],
    ['Access to websites', async () => {
      if (!api.permissions || !api.permissions.contains) return note('this browser does not report it');
      const ok = await within(api.permissions.contains({ origins: ['<all_urls>'] }), 3000);
      $('grant').hidden = !!ok;
      return ok ? pass('granted for all sites') : note('Not granted for all sites yet, so Anuvak cannot read websites. ' + HOW_ACCESS);
    }],
    ['Allowed in private windows', async () => {
      if (!api.extension || !api.extension.isAllowedIncognitoAccess) return note('this browser does not report it');
      const ok = await within(api.extension.isAllowedIncognitoAccess(), 3000);
      return ok ? pass('yes') : note('No. ' + HOW_PRIVATE);
    }],
    ['Toolbar shortcut', async () => {
      if (!api.commands || !api.commands.getAll) return note('this browser does not report it');
      const all = await within(api.commands.getAll(), 3000), c = all.find((x) => x.name === 'toggle-screen-reader');
      return c ? pass('on and off shortcut: ' + (c.shortcut || 'not assigned')) : fail('command not registered');
    }],
    ['Engine started on this page', async () => {
      for (let i = 0; i < 50 && !AK.ready; i++) await sleep(100);
      if (!AK.ready) return fail('the content scripts did not finish starting');
      return AK.settings.enabled ? pass('screen reader is on') : note('The screen reader is switched off, so the reading checks below are skipped. Turn it on and run again.');
    }],
    ['Roles and names', async () => {
      const want = [['f-nav', 'navigation', 'Main'], ['f-link', 'link', 'Contact us'], ['f-hid', 'link', 'Read more'], ['f-h2', 'heading', 'Opening hours'], ['f-img', 'img', 'Company logo'],
        ['f-btn', 'button', 'Close dialog'], ['f-pseudo', 'button', 'New message'], ['f-input', 'textbox', 'Email address'], ['f-check', 'checkbox', 'Subscribe'],
        ['f-lb', 'textbox', 'Billing Name'], ['f-select', 'combobox', 'Day'], ['f-table', 'table', 'Prices'], ['f-list', 'list', '']];
      A.resetCache();
      const bad = [];
      for (const [id, role, name] of want) {
        const el = $(id), r = A.role(el), n = AK.clean(A.name(el));
        if (r !== role || n !== name) bad.push(id + ': ' + r + ' "' + n + '"');
      }
      return bad.length ? fail(bad.length + ' of ' + want.length + ' differ: ' + bad.join('; ')) : pass(want.length + ' elements');
    }],
    ['Reading buffer', async () => {
      B.dirty = true;
      R.lines();
      const at = B.lines.findIndex((l) => /Opening hours/.test(l.text));
      return at >= 0 ? pass(B.lines.length + ' lines') : fail('the test heading is not in the ' + B.lines.length + ' lines');
    }],
    ['Key H moves to the next heading', async () => { if (!AK.settings.enabled) return note('skipped'); R.setMode('browse'); R.moveToNode($('fixture'), false); return hears('h', 'KeyH', ['Opening hours', 'heading']); }],
    ['Key F moves to the next form field', async () => (AK.settings.enabled ? hears('f', 'KeyF', ['Close dialog', 'button']) : note('skipped'))],
    ['Key E moves to the next edit field', async () => (AK.settings.enabled ? hears('e', 'KeyE', ['Email address']) : note('skipped'))],
    ['Key T moves to the next table', async () => (AK.settings.enabled ? hears('t', 'KeyT', ['Prices', 'table']) : note('skipped'))],
    ['Key L moves to the next list', async () => (AK.settings.enabled ? hears('l', 'KeyL', ['list']) : note('skipped'))],
    ['Down arrow reads the next line', async () => (AK.settings.enabled ? hears('ArrowDown', 'ArrowDown', ['Second']) : note('skipped'))],
    ['Live region is announced', async () => {
      if (!AK.settings.enabled) return note('skipped');
      said.length = 0;
      $('f-live').textContent = 'Saved at noon';
      await sleep(900);
      $('f-live').textContent = '';
      return /Saved at noon/.test(said.join(' ')) ? pass('heard the status message') : fail('heard: ' + (said.join(' | ') || 'nothing'));
    }],
    ['Touch controls', async () => {
      // What kind of screen this is, and whether the on-screen controls are there and big enough for a finger.
      let coarse = false;
      try { coarse = window.matchMedia('(pointer: coarse)').matches; } catch (e) { coarse = false; }
      const screenKind = (coarse ? 'the main pointer is a finger' : 'the main pointer is a mouse or trackpad') + ', touch points: ' + (navigator.maxTouchPoints || 0) + ', window ' + window.innerWidth + ' by ' + window.innerHeight;
      const touch = AK.touch;
      if (!touch) return fail('the touch module did not load');
      if (!AK.settings.enabled) return note('skipped. ' + screenKind);
      if (!touch.shown) {
        if (coarse && AK.settings.touchBar !== 'off') return fail('this is a touch screen and the controls are missing. ' + screenKind);
        return note('not shown here: ' + (AK.settings.touchBar === 'off' ? 'switched off in the popup' : 'they appear by themselves on phones and tablets, or with Always show in the popup') + '. ' + screenKind);
      }
      const boxes = Array.from(touch.bar.children, (k) => { const r = k.getBoundingClientRect(); return { id: k.id, w: Math.round(r.width), h: Math.round(r.height), bottom: r.bottom }; });
      const small = boxes.filter((b) => b.w < 44 || b.h < 44).map((b) => b.id + ' ' + b.w + ' by ' + b.h);
      const edge = Math.round(window.innerHeight - touch.bar.getBoundingClientRect().bottom);
      if (small.length) return fail('controls under 44 pixels: ' + small.join(', ') + '. ' + screenKind);
      return pass(boxes.length + ' controls, each at least ' + Math.min.apply(null, boxes.map((b) => Math.min(b.w, b.h))) + ' pixels, bar ' + edge + ' pixels from the bottom edge. ' + screenKind);
    }],
    ['Page checker', async () => {
      const res = T.runRules(document, {}), ids = res.issues.map((i) => i.id);
      const missing = ['img-alt', 'contrast'].filter((id) => ids.indexOf(id) < 0);
      return missing.length ? fail('did not report ' + missing.join(' and ') + '; reported: ' + ids.join(', ')) : pass(AK.rules.length + ' rules ran and found both deliberate mistakes');
    }],
    ['Contrast measurement', async () => {
      const c = AK.contrastOf($('f-faint')), ratio = c && (c.ratio || c);
      return typeof ratio === 'number' && ratio > 2.6 && ratio < 3.1 ? pass('measured ' + ratio.toFixed(2) + ' to 1 for gray on white') : fail('measured ' + JSON.stringify(c));
    }],
    ['PDF engine', async () => {
      const pdfjs = await within(import(api.runtime.getURL('lib/pdf.min.mjs')), 8000);
      pdfjs.GlobalWorkerOptions.workerSrc = api.runtime.getURL('lib/pdf.worker.min.mjs');
      const data = Uint8Array.from(atob(MINI_PDF), (ch) => ch.charCodeAt(0));
      const doc = await within(pdfjs.getDocument({ data, isEvalSupported: false }).promise, 10000);
      const text = (await (await doc.getPage(1)).getTextContent()).items.map((i) => i.str).join(' ');
      return /Anuvak self test/.test(text) ? pass('PDF.js ' + pdfjs.version + ' read the test PDF') : fail('read: ' + text);
    }],
    ['Translation', async () => {
      const T = AK.tr;
      if (!T) return fail('the translation part did not load');
      const r = await within(T.report(), 9000);
      let host = null;
      try { host = await within(api.runtime.sendMessage({ t: 'trProbe' }), 6000); } catch (e) { host = null; }
      const detect = 'language detection ' + (r.detector ? 'yes' : 'no');
      // Web pages are a different place than this page: ask the open tabs whether the translator is there too.
      let pages = 'no open website to ask';
      try {
        const open = await within(api.runtime.sendMessage({ t: 'selftestTabs' }), 15000);
        const ok = ((open && open.tabs) || []).filter((t) => t.ok);
        if (ok.length) pages = 'on open websites: ' + ok.map((t) => t.host + (t.tr ? ' translator present' : t.secure ? ' translator absent' : ' translator absent, not https')).join(', ');
      } catch (e) { pages = 'the open websites did not answer'; }
      const bg = !host ? 'the voice page did not answer' : host.error ? 'the voice page answered ' + host.error : host.host === false ? 'no voice page in this browser' : 'the voice page ' + (host.translator ? 'has' : 'lacks') + ' the translator';
      if (!r.has) return note('This browser has no translator that an extension may use, so Anuvak reads pages that the browser itself translated (' + detect + ', ' + bg + ', ' + pages + ').');
      const chosen = T.target() ? 'speech language ' + T.nameOf(T.target()) : 'no speech language chosen';
      if (r.state === 'no answer') return note('The browser has a translator, but it did not answer, so Anuvak cannot translate here (' + detect + ', ' + bg + ', ' + pages + ').');
      if (r.state === 'unavailable') return note('The browser has a translator, but not for ' + T.nameOf(r.from) + ' to ' + T.nameOf(r.to) + ' on this device (' + detect + ', ' + bg + ', ' + pages + ').');
      return pass('the browser has a translator. ' + T.nameOf(r.from) + ' to ' + T.nameOf(r.to) + ': ' + r.state + '. ' + chosen + ', ' + (r.voice ? 'voice ' + r.voice : 'no ' + T.nameOf(r.to) + ' voice') + ', ' + detect + ', ' + bg + ', ' + pages + '.');
    }],
    ['AI help', async () => {
      let p = null;
      try { p = await within(api.runtime.sendMessage({ t: 'ai', op: 'probe' }), 12000); } catch (e) { p = null; }
      if (!p || p.ok === false) return fail('the background script did not answer');
      const mode = p.mode === 'device' ? 'set to this computer' : p.mode === 'key' ? 'set to your own key' : 'off';
      const dev = !p.has ? 'this browser has no built-in AI for extensions' : 'built-in AI of the browser: text ' + p.text + ', pictures ' + p.image;
      const key = !p.cloud ? 'no support for your own key in this copy' : 'own key: ' + (p.name || 'no service chosen') + ', ' + (p.hasKey ? 'a key is saved' : 'no key saved') + (p.model ? ', model ' + p.model : ', no model chosen');
      const line = 'AI help is ' + mode + '. ' + dev + '. ' + key + '. Picture of the tab ' + (p.capture ? 'yes' : 'no') + ', cropping ' + (p.canvas ? 'yes' : 'no') + '.';
      if (p.mode === 'device' && p.text !== 'available') return note(line + ' The AI model is not ready on this computer, and the AI commands say so.');
      if (p.mode === 'key' && (!p.hasKey || !p.model) && p.provider !== 'custom') return note(line + ' The AI commands need a key and a model.');
      return pass(line);
    }],
    ['Access keys of websites', async () => {
      // A browser acts on an access key of a website before any script sees the key press. Where the browser uses the
      // keys of the screen reader key for that, Anuvak sets aside the access keys that its commands use.
      const K = AK.keys, chord = AK.settings.chord, same = AK.isMac ? chord === 'ctrlalt' : chord === 'altshift';
      const names = { ctrlalt: AK.isMac ? 'Control+Option' : 'Control+Alt', altshift: AK.isMac ? 'Option+Shift' : 'Alt+Shift', capslock: 'Caps Lock' };
      const what = 'This browser uses ' + AK.accessKeyWith.slice(0, -1) + ' for the access keys of a website, and the screen reader key is Insert' + (names[chord] ? ' or ' + names[chord] : '') + '.';
      // A character that follows the screen reader key in one of the commands, as the person has set them.
      let ch = '';
      for (const c of K.commands) for (const spec of String(c[1] || '').toLowerCase().split(' ')) {
        const last = spec.slice(spec.lastIndexOf('+') + 1);
        if (!ch && spec.indexOf('sr+') === 0 && last.length === 1) ch = last;
      }
      if (!ch) return note(what + ' No command uses the screen reader key with a single character, so websites keep all their access keys.');
      const a = document.createElement('a');
      a.href = '#'; a.hidden = true; a.setAttribute('accesskey', ch);
      document.body.appendChild(a);
      let aside = false;
      try { K.accessKeys(); aside = !a.hasAttribute('accesskey'); } finally { a.remove(); }
      const key = 'the access key ' + ch.toUpperCase();
      if (!AK.settings.enabled) return aside ? fail(what + ' The screen reader is switched off, but a test link lost ' + key + '.') : note(what + ' The screen reader is switched off, so websites keep all their access keys.');
      if (!same) return aside ? fail(what + ' These are different keys, but a test link lost ' + key + '.') : pass(what + ' These are different keys, so websites keep their access keys.');
      return aside ? pass(what + ' These are the same keys, so while Anuvak is on it sets aside the access keys that its commands use. A test link with ' + key + ' was set aside.')
        : fail(what + ' These are the same keys, but a test link kept ' + key + ', so a command of Anuvak can open a link of the website instead.');
    }],
    ['Running on open websites', async () => {
      const r = await within(api.runtime.sendMessage({ t: 'selftestTabs' }), 15000);
      if (!r || !r.tabs) return fail('the background script did not answer');
      if (!r.tabs.length) return note('No website that Anuvak can see is open in another tab. Open any website in another tab, then press Run again.' + (BROWSER === 'safari' ? ' In Safari, allow website access first.' : ''));
      // Each tab with its state. A tab that the browser put to sleep or froze cannot answer, and that is no fault of Anuvak.
      const state = (t) => (t.ok ? (t.paused ? 'paused' : t.ready ? 'yes' : 'yes, the page is still loading') : t.asleep ? 'asleep' : t.frozen ? 'frozen by the browser' : t.loading ? 'still loading' : 'no answer');
      const line = r.tabs.map((t) => t.host + ' ' + state(t)).join(', ');
      const awake = r.tabs.filter((t) => !t.asleep && !t.frozen), ok = awake.filter((t) => t.ok), silent = awake.filter((t) => !t.ok && !t.loading), resting = r.tabs.length - awake.length;
      const rest = resting ? ' ' + resting + (resting === 1 ? ' tab is' : ' tabs are') + ' asleep or frozen, which the browser does to save memory. Anuvak starts there when you open the tab.' : '';
      if (!awake.length) return note(line + '.' + rest + ' Open one of these tabs, then press Run again.');
      if (!silent.length) return (ok.length ? pass : note)(line + (rest || awake.length > ok.length ? '.' + rest : ''));
      return (ok.length ? note : fail)(ok.length + ' of ' + awake.length + ' tabs answered (' + line + ').' + rest + ' A tab that was open before Anuvak was installed, updated or reloaded does not run it until the tab is loaded again. Load ' + (silent.length === 1 ? 'that tab' : 'those tabs') + ' again, then press Run again.');
    }]
  ];

  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    const rows = $('rows'), lines = [], count = { pass: 0, fail: 0, note: 0 };
    rows.textContent = '';
    if (!api || !api.runtime || !api.runtime.id) {
      // The page opened without the extension behind it. In Firefox that is what a private window does to an
      // add-on that is not allowed in private windows, and Tor Browser has private windows only.
      const why = 'Anuvak cannot run in this window: the browser gave this page no access to the extension. ' + HOW_PRIVATE + ' Then reload this page.';
      $('summary').textContent = 'Self-test stopped. ' + why;
      $('plain').value = 'Anuvak self-test: 0 passed, 1 failed, 0 notes\nFAIL  Extension: ' + why + '\nNOTE  Browser: ' + UA;
      running = false;
      return;
    }
    $('summary').textContent = 'Running the checks.';
    for (const [name, fn] of CHECKS) {
      let res;
      try { res = await fn(); } catch (e) { res = fail(String((e && e.message) || e)); }
      count[res.state]++;
      const label = { pass: 'PASS', fail: 'FAIL', note: 'NOTE' }[res.state];
      const tr = document.createElement('tr');
      for (const [text, cls] of [[label, res.state], [name, ''], [res.detail, '']]) { const td = document.createElement('td'); td.textContent = text; if (cls) td.className = cls; tr.appendChild(td); }
      rows.appendChild(tr);
      lines.push(label + '  ' + name + ': ' + res.detail);
    }
    const sum = count.pass + ' passed, ' + count.fail + ' failed, ' + count.note + ' notes';
    $('summary').textContent = 'Self-test finished: ' + sum + '.';
    $('plain').value = 'Anuvak self-test: ' + sum + '\n' + lines.join('\n') + (speechLine ? '\n' + speechLine : '');
    window.scrollTo(0, 0);   // the key checks scrolled down to the test content
    running = false;
  };

  $('again').addEventListener('click', run);
  // Asking for website access has to start from a click.
  $('grant').addEventListener('click', async () => {
    try { await api.permissions.request({ origins: ['<all_urls>'] }); } catch (e) { $('summary').textContent = 'The browser did not show the permission request. ' + HOW_ACCESS; return; }
    run();
  });
  const speechResult = (text) => {
    $('summary').textContent = 'Speech test: ' + text;
    const box = $('plain'), line = 'INFO  Speech test: ' + text;
    box.value = (speechLine ? box.value.replace('\n' + speechLine, '') : box.value) + '\n' + line;
    speechLine = line;
  };
  $('copy').addEventListener('click', async () => {
    const box = $('plain');
    try { await navigator.clipboard.writeText(box.value); $('summary').textContent = 'Results copied.'; }
    catch (e) { box.focus(); box.select(); $('summary').textContent = 'Select all in the text box below and copy it.'; }
  });
  // Speech needs a click in some browsers, so it is a separate test.
  $('speak').addEventListener('click', () => {
    if (S.noVoice) { speechResult('not spoken. ' + S.silentNote()); return; }
    let done = false;
    $('summary').textContent = 'Speech test: speaking.';
    S.speak('Anuvak speech test. If you hear this, speech works.', { force: true, onEnd: () => { done = true; speechResult(S.noVoice ? 'not spoken. ' + S.silentNote() : 'the sentence was spoken to the end.'); } });
    setTimeout(() => { if (!done) speechResult('no end of speech was reported within 12 seconds.'); }, 12000);
  });
  if (document.readyState === 'complete') run(); else window.addEventListener('load', run);
})();
