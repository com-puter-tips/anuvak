// Anuvak toolbar popup: quick controls for the screen reader and the page tools.
(() => {
  'use strict';
  const api = globalThis.browser || globalThis.chrome;
  const $ = (id) => document.getElementById(id);
  const DEFAULTS = { enabled: true, rate: 1, voice: '', simulation: 'none', touchBar: 'auto', ai: 'off' };
  const SIMS = [['none', 'None'], ['protanopia', 'Red blind (protanopia)'], ['deuteranopia', 'Green blind (deuteranopia)'],
    ['tritanopia', 'Blue blind (tritanopia)'], ['achromatopsia', 'No color (achromatopsia)'], ['blur', 'Blurred vision'],
    ['lowcontrast', 'Low contrast'], ['tunnel', 'Tunnel vision'], ['cataract', 'Cataracts'], ['dyslexia', 'Dyslexia']];
  const status = (text) => { $('status').textContent = text; };

  const withTab = async (fn) => {
    try {
      const tabs = await api.tabs.query({ active: true, currentWindow: true });
      if (!tabs[0]) throw new Error('no tab');
      return await fn(tabs[0]);
    } catch (e) { status('This page cannot be reached. Browser pages and the extension store block extensions.'); return undefined; }
  };
  const sendCmd = (name, extra) => withTab((tab) => api.tabs.sendMessage(tab.id, Object.assign({ t: 'cmd', name, via: 'bg' }, extra || {}), { frameId: 0 }));

  const render = (st) => {
    $('toggle').textContent = st.enabled ? 'Screen reader is on' : 'Screen reader is off';
    $('toggle').setAttribute('aria-pressed', String(!!st.enabled));
    $('rate').value = st.rate;
    $('rateOut').textContent = Math.round(st.rate * 100) + '%';
    $('simulation').value = st.simulation || 'none';
    $('touchBar').value = st.touchBar || 'auto';
    $('aiBox').hidden = !st.ai || st.ai === 'off';
  };
  const loadVoices = async (current) => {
    let list = [];
    try { list = (await api.runtime.sendMessage({ t: 'voices' })) || []; } catch (e) { list = []; }
    if (!list.length && window.speechSynthesis) {
      const get = () => window.speechSynthesis.getVoices().map((v) => ({ name: v.name, lang: v.lang }));
      list = get();
      if (!list.length) { await new Promise((res) => { window.speechSynthesis.onvoiceschanged = res; setTimeout(res, 800); }); list = get(); }
    }
    const sel = $('voice');
    sel.textContent = '';
    sel.appendChild(new Option('Browser default', ''));
    for (const v of list) sel.appendChild(new Option(v.name + (v.lang ? ' (' + v.lang + ')' : ''), v.name));
    sel.value = current || '';
  };

  const init = async () => {
    for (const [v, label] of SIMS) $('simulation').appendChild(new Option(label, v));
    const st = await api.storage.local.get(DEFAULTS);
    render(st);
    loadVoices(st.voice);
    $('toggle').addEventListener('click', async () => {
      const cur = await api.storage.local.get(DEFAULTS);
      await api.storage.local.set({ enabled: !cur.enabled });
      render(Object.assign(cur, { enabled: !cur.enabled }));
    });
    // Safari, and Firefox in some setups, install an extension without access to websites. Until the person
    // grants it Anuvak does nothing on a page, so say so here and offer to ask.
    (async () => {
      try {
        if (!api.permissions || await api.permissions.contains({ origins: ['<all_urls>'] })) return;
        $('access').hidden = false;
        $('grant').addEventListener('click', async () => {
          try { if (await api.permissions.request({ origins: ['<all_urls>'] })) { $('access').hidden = true; status('Anuvak can now read websites. Reload the pages that are already open.'); } }
          catch (e) { status('Use the browser extension settings to allow Anuvak on all websites.'); }
        });
      } catch (e) { /* the browser does not report permissions */ }
    })();
    // Per-site pause: the host name goes on a list kept in this browser, and Anuvak stays off there.
    withTab(async (tab) => {
      let host = '';
      try { const u = new URL(tab.url || ''); if (/^https?:$/.test(u.protocol)) host = u.hostname; } catch (e) { host = ''; }
      if (!host) return;
      const btn = $('pause');
      const show = (list) => { const on = list.indexOf(host) >= 0; btn.setAttribute('aria-pressed', String(on)); btn.textContent = on ? 'Paused on ' + host + '. Resume' : 'Pause on ' + host; };
      show((await api.storage.local.get({ pausedSites: [] })).pausedSites);
      btn.hidden = false;
      btn.addEventListener('click', async () => {
        const list = (await api.storage.local.get({ pausedSites: [] })).pausedSites.slice();
        const at = list.indexOf(host);
        if (at >= 0) list.splice(at, 1); else list.push(host);
        await api.storage.local.set({ pausedSites: list });
        show(list);
        status(at >= 0 ? 'Anuvak is active on ' + host + ' again.' : 'Anuvak is paused on ' + host + '. It will not read or handle keys there.');
      });
    });
    $('rate').addEventListener('input', () => { const v = parseFloat($('rate').value); $('rateOut').textContent = Math.round(v * 100) + '%'; api.storage.local.set({ rate: v }); });
    $('voice').addEventListener('change', () => api.storage.local.set({ voice: $('voice').value }));
    $('simulation').addEventListener('change', () => api.storage.local.set({ simulation: $('simulation').value }));
    $('touchBar').addEventListener('change', () => api.storage.local.set({ touchBar: $('touchBar').value }));
    $('sayAll').addEventListener('click', () => { sendCmd('sayAll'); window.close(); });
    $('elements').addEventListener('click', () => { sendCmd('elements'); window.close(); });
    $('aiDescribe').addEventListener('click', () => { sendCmd('aiDescribe'); window.close(); });
    $('aiSummary').addEventListener('click', () => { sendCmd('aiSummary'); window.close(); });
    $('pdf').addEventListener('click', () => withTab(async (tab) => {
      const url = tab.url || '';
      if (url.startsWith(api.runtime.getURL('pdf/viewer.html'))) { status('This tab is already in the Anuvak PDF reader.'); return; }
      if (!/^(https?|file):/i.test(url)) { status('Open a PDF in this tab first.'); return; }
      await api.tabs.update(tab.id, { url: api.runtime.getURL('pdf/viewer.html') + '?file=' + encodeURIComponent(url.replace(/[#&]anuvak=original/, '')) });
      window.close();
    }));
    try {
      if (api.extension && api.extension.isAllowedFileSchemeAccess && !(await api.extension.isAllowedFileSchemeAccess())) {
        $('fileNotice').hidden = false;
        $('fileSettings').addEventListener('click', () => { api.tabs.create({ url: 'chrome://extensions/?id=' + api.runtime.id }); window.close(); });
      }
    } catch (e) { /* not a Chromium browser */ }
    $('check').addEventListener('click', async () => { status('Checking the page.'); await sendCmd('pageCheck'); });
    $('dictate').addEventListener('click', async () => {
      status('Starting dictation.');
      const r = await withTab((tab) => api.tabs.sendMessage(tab.id, { t: 'dictateStart', via: 'bg' }, { frameId: 0 }));
      status(r && r.text ? r.text : 'Dictation works on web pages. Go to a text field on a page first.');
    });
    $('docs').addEventListener('click', async () => { await api.tabs.create({ url: api.runtime.getURL('docs/docs.html') }); window.close(); });
    $('readView').addEventListener('click', async () => { status('Opening the reading view.'); await sendCmd('readView'); });
    document.querySelectorAll('[data-overlay]').forEach((box) => {
      box.addEventListener('change', () => withTab((tab) => api.tabs.sendMessage(tab.id, { t: 'overlay', name: box.dataset.overlay, on: box.checked, via: 'bg' }, { frameId: 0 })));
    });
    withTab(async (tab) => {
      const res = await api.tabs.sendMessage(tab.id, { t: 'overlayState', via: 'bg' }, { frameId: 0 });
      if (res) document.querySelectorAll('[data-overlay]').forEach((box) => { box.checked = !!res[box.dataset.overlay]; });
    });
    $('options').addEventListener('click', async (e) => {
      e.preventDefault();
      // Some phone browsers have no options page command. A plain tab does the same job there.
      try { await api.runtime.openOptionsPage(); } catch (err) { try { await api.tabs.create({ url: api.runtime.getURL('options/options.html') }); } catch (err2) { /* nothing more to try */ } }
      window.close();
    });
    $('selftest').addEventListener('click', (e) => { e.preventDefault(); api.tabs.create({ url: api.runtime.getURL('selftest/selftest.html') }); window.close(); });
    $('privacy').addEventListener('click', (e) => { e.preventDefault(); api.tabs.create({ url: api.runtime.getURL('privacy/privacy.html') }); window.close(); });
  };
  init();
})();
