// Anuvak core: shared namespace, settings, messaging and small helpers.
// Every content module attaches itself to globalThis.__anuvak (isolated world only).
(() => {
  'use strict';
  if (globalThis.__anuvak) return;
  const api = globalThis.browser || globalThis.chrome;
  const AK = (globalThis.__anuvak = {});
  AK.api = api;
  AK.uid = Math.random().toString(36).slice(2, 10);
  AK.isTop = (() => { try { return window === window.top; } catch (e) { return false; } })();
  AK.isExt = /-extension:$/.test(location.protocol);
  AK.isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
  // The keys a browser wants held down together with an access key of the page.
  AK.accessKeyWith = AK.isMac ? 'Control+Option+' : ((() => { try { return CSS.supports('-moz-appearance', 'none'); } catch (e) { return /\bFirefox\//.test(navigator.userAgent || ''); } })() ? 'Alt+Shift+' : 'Alt+');
  AK.depth = (() => {
    let d = 0, w = window;
    try { while (w !== w.parent && d < 20) { d++; w = w.parent; } } catch (e) { /* cross origin */ }
    return d;
  })();

  AK.defaults = {
    enabled: true,
    rate: 1, pitch: 1, volume: 1, voice: '',
    punctuation: 'some',          // none | some | most | all
    typingEcho: 'characters',     // none | characters | words | both
    capPitch: true, sayCap: false,
    autoSayAll: true, autoFocusMode: true, singleLetterNav: true,
    earcons: true, highlight: true, speechViewer: false, brailleViewer: false,
    mouseTracking: false, autoLanguage: true,
    networkVoices: false,         // may Anuvak pick a voice that sends the text to its maker? A voice chosen by name is used either way
    mcp: false,                   // the connection for AI tools on this computer (needs the Anuvak bridge and the native messaging permission)
    linkRedirects: true,          // link check: follow a link that sends the browser on (with HEAD only)
    linkResolver: 'off',          // link check: a name service that is asked about each host first: off | quad9 | cloudflare | adguard | custom
    linkResolverUrl: '',          // the address of the person's own name service (DNS over HTTPS)
    chord: 'ctrlalt',             // extra modifier besides Insert: ctrlalt | altshift | capslock | none
    maxLineLength: 100, linesPerPage: 25,
    pdfReader: true, pdfImages: true,
    simulation: 'none',
    pausedSites: [],              // host names where Anuvak stays off
    modifierHintAt: 0,            // when the note about hidden modifier keys was last given
    dictionary: '',               // pronunciation rules, one per line: find = say
    customKeys: {},               // command id -> key chosen by the person, replacing the default keys
    elementInfo: true,            // show role, name and states of the current element in the speech viewer
    roleSounds: false,            // a short sound for headings and links, in addition to the spoken words
    touchBar: 'auto',             // on-screen touch controls: auto (phones and tablets) | on | off
    touchUnit: 'line',            // what Previous and Next on the touch controls move by
    tapToHear: false,              // with the touch controls: a tap reads the item, a double tap activates it
    speakIn: '',                  // speech language for translation: '' (off) or a code such as 'hi' or 'es'
    speakInLast: '',              // the last speech language, for the key that switches translation on and off
    ai: 'off',                    // AI help: off | device (the model of the browser, on this computer) | key (the person's own key)
    aiAsk: true,                  // with a key: ask before anything is sent
    aiAskWhere: 'page',           // with a key: where the question appears: page | window (a window of the extension, enforced by the background)
    aiRedact: true,               // with a key: replace email addresses and long numbers before text is sent
    aiFixCode: true,              // fix questions to the AI may carry pieces of code from the page (start tags, cleaned)
    readCalm: false,              // reading view: calm mode for young children (three big buttons, one piece of text, device voices only)
    readMask: false,              // reading view: dim everything but the sentence that is read
    readPictures: false,          // reading view: load the pictures of the page from the website again
    readLang: 'auto',             // reading view: language of its buttons and messages (auto, en, hi, gu)
    readSize: 1.2,                // reading view: size of the text
    readRate: 1,                  // reading view: speed, as a factor of the speech rate
    readSecond: '',               // reading view: a second language; each sentence is also shown and spoken in it, translated on this device
    readSay: 'both',              // reading view with a second language: speak both, only the text as written (first), or only the translation (second)
    readListen: false,            // reading view: a button for spoken commands (Play, Pause, Next, Back, Again), recognized on this device only
    dictate: false,               // dictation into text fields, with speech recognition on this device only
    dictateLang: 'auto',          // dictation: the language the person speaks (auto is the language of the browser)
    aiProvider: 'openai', aiModel: '', aiEndpoint: '',
    aiLimitMinute: 6,             // with a key: at most this many requests to the service in a minute, 0 for no limit
    aiLimitSession: 60            // with a key: at most this many requests until the browser closes, 0 for no limit
  };
  AK.settings = Object.assign({}, AK.defaults);

  const handlers = {};
  AK.on = (ev, fn) => { (handlers[ev] = handlers[ev] || []).push(fn); };
  AK.emit = (ev, ...args) => {
    for (const fn of handlers[ev] || []) {
      try { fn(...args); } catch (err) { console.error('[Anuvak]', ev, err); }
    }
  };

  AK.alive = true;
  AK.send = (msg) => {
    if (!AK.alive) return Promise.resolve(undefined);
    try {
      const p = api.runtime.sendMessage(msg);
      return p && p.catch ? p.catch(() => undefined) : Promise.resolve(undefined);
    } catch (err) {
      // The extension was reloaded or removed: this copy of the script is orphaned.
      AK.alive = false;
      AK.emit('dead');
      return Promise.resolve(undefined);
    }
  };

  // A site on the pause list is left alone: no reading, no key handling, no PDF hand-over.
  // Frames follow the site in the address bar where the browser tells them which one that is.
  AK.siteHost = (() => { try { const up = location.ancestorOrigins; return up && up.length ? new URL(up[up.length - 1]).hostname : location.hostname; } catch (e) { return location.hostname; } })();
  let globalEnabled = true;
  const effective = () => {
    AK.sitePaused = !!AK.siteHost && (AK.settings.pausedSites || []).indexOf(AK.siteHost) >= 0;
    return globalEnabled && !AK.sitePaused;
  };
  AK.loadSettings = async () => {
    try { Object.assign(AK.settings, await api.storage.local.get(AK.defaults)); } catch (e) { /* defaults */ }
    globalEnabled = AK.settings.enabled !== false;
    AK.settings.enabled = effective();
    return AK.settings;
  };
  AK.saveSetting = (key, value) => {
    if (AK.settings[key] === value) return;
    AK.settings[key] = value;
    try { api.storage.local.set({ [key]: value }); } catch (e) { /* ignore */ }
    AK.emit('settings', { [key]: value });
  };
  try {
    api.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      const diff = {};
      for (const k in changes) {
        if (!(k in AK.defaults)) continue;
        const v = changes[k].newValue === undefined ? AK.defaults[k] : changes[k].newValue;
        if (k === 'enabled') { globalEnabled = v !== false; continue; }
        if (AK.settings[k] !== v) { AK.settings[k] = v; diff[k] = v; }
      }
      const on = effective();
      if (AK.settings.enabled !== on) { AK.settings.enabled = on; diff.enabled = on; }
      if (Object.keys(diff).length) AK.emit('settings', diff);
    });
  } catch (e) { /* storage unavailable */ }

  AK.clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  AK.clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  // A piece of code from a page (the start tag of an element), made safe to hand to an AI: preset values of fields,
  // anything named like a secret, embedded data and what follows a question mark in an address are taken out, and long values are cut.
  AK.safeCode = (html) => {
    let s = String(html == null ? '' : html).slice(0, 2000);
    const ADDRESS = /^(href|src|action|formaction|poster|data|cite|srcset|ping|background|longdesc|xlink:href)$/i;
    // The value of a button is its label. The value of a text field or a hidden field can be personal.
    const field = /^<\s*input\b/i.test(s) && !/\btype="(submit|button|reset|image|checkbox|radio|range|color)"/i.test(s);
    s = s.replace(/([\w:.-]+)="([^"]*)"/g, (all, name, val) => {
      if ((field && /^value$/i.test(name)) || /token|secret|passw|csrf|nonce|integrity|session|auth/i.test(name)) return name + '="[removed]"';
      if (/^\s*data:/i.test(val)) return name + '="data:[removed]"';
      let v = ADDRESS.test(name) ? val.replace(/\?.*$/, '?[removed]') : val;
      if (v.length > 120) v = v.slice(0, 120) + '...';
      return name + '="' + v + '"';
    });
    // A value that was cut off in the middle has no closing mark: it goes as a whole.
    s = s.replace(/([\w:.-]+)="[^"]*$/, (all, name) => name + '="[cut]"');
    if (/name="[^"]*(csrf|token)[^"]*"/i.test(s)) s = s.replace(/content="[^"]*"/i, 'content="[removed]"');
    return s.slice(0, 400);
  };

  // DOM builder that never touches innerHTML. Styles go through CSSOM so page CSP cannot block them.
  AK.h = (tag, props, ...kids) => {
    const el = document.createElement(tag);
    for (const k in props || {}) {
      const v = props[k];
      if (v == null || v === false) continue;
      if (k === 'css') el.style.cssText = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k in el && k !== 'list' && k !== 'form') { try { el[k] = v; } catch (e) { el.setAttribute(k, v); } }
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      el.appendChild(typeof kid === 'string' ? document.createTextNode(kid) : kid);
    }
    return el;
  };

  // Deepest focused element, looking through open shadow roots.
  AK.activeEl = () => {
    let el = document.activeElement;
    while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
    return el;
  };
})();
