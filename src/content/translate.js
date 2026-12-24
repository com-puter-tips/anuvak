// Anuvak translation: hear text written in any language in one chosen speech language.
//
// The translator is the one built into the browser (the Translator interface of Chrome and Edge on computers).
// It runs on the device, so the text never leaves it. Browsers without it (Firefox, Safari, phones) get no
// translation from Anuvak. There the detected language of the page picks the voice, so a page that the browser
// itself translated is read with the right voice.
(() => {
  'use strict';
  const AK = globalThis.__anuvak;
  if (!AK || AK.tr) return;
  const api = AK.api;
  const T = (AK.tr = {});

  // The languages of Chrome's translator, as listed in its documentation in December 2026.
  T.LANGS = {
    ar: 'Arabic', bg: 'Bulgarian', bn: 'Bengali', cs: 'Czech', da: 'Danish', de: 'German', el: 'Greek', en: 'English',
    es: 'Spanish', fi: 'Finnish', fr: 'French', he: 'Hebrew', hi: 'Hindi', hr: 'Croatian', hu: 'Hungarian', id: 'Indonesian',
    it: 'Italian', ja: 'Japanese', kn: 'Kannada', ko: 'Korean', lt: 'Lithuanian', mr: 'Marathi', nl: 'Dutch', no: 'Norwegian',
    pl: 'Polish', pt: 'Portuguese', ro: 'Romanian', ru: 'Russian', sk: 'Slovak', sl: 'Slovenian', sv: 'Swedish', ta: 'Tamil',
    te: 'Telugu', th: 'Thai', tr: 'Turkish', uk: 'Ukrainian', vi: 'Vietnamese', zh: 'Chinese', 'zh-Hant': 'Chinese (Traditional)'
  };
  let names = null;
  // The English name of a language, also of one the translator does not have (for the notices).
  T.nameOf = (code) => {
    if (T.LANGS[code]) return T.LANGS[code];
    try { names = names || new Intl.DisplayNames(['en'], { type: 'language' }); const n = code && names.of(code); if (n && n !== code) return n; } catch (e) { /* no language names in this browser */ }
    return code || 'an unknown language';
  };
  // A promise that gives up after a while. The reason of a failure is in .why.
  const fail = (why) => Object.assign(new Error(why), { why });
  const within = (promise, ms) => new Promise((res, rej) => {
    const timer = setTimeout(() => rej(fail('slow')), ms);
    promise.then((v) => { clearTimeout(timer); res(v); }, (e) => { clearTimeout(timer); rej(e); });
  });
  T.within = within;

  // A language tag from a page, a voice or the language detector, as one of the codes above where possible.
  const norm = (T.norm = (tag) => {
    const s = String(tag || '').trim().toLowerCase().replace(/_/g, '-');
    if (!s) return '';
    let b = s.split('-')[0];
    if (b === 'iw') b = 'he'; else if (b === 'in') b = 'id'; else if (b === 'nb' || b === 'nn') b = 'no'; else if (b === 'cmn') b = 'zh';
    if (b === 'zh') return /-(hant|tw|hk|mo)\b/.test(s) ? 'zh-Hant' : 'zh';
    return b;
  });

  // ----- the script a text is written in -----
  const SCRIPTS = [
    ['Latn', /\p{Script=Latin}/gu], ['Deva', /\p{Script=Devanagari}/gu], ['Cyrl', /\p{Script=Cyrillic}/gu], ['Arab', /\p{Script=Arabic}/gu],
    ['Hebr', /\p{Script=Hebrew}/gu], ['Grek', /\p{Script=Greek}/gu], ['Thai', /\p{Script=Thai}/gu], ['Hang', /\p{Script=Hangul}/gu],
    ['Kana', /[\p{Script=Hiragana}\p{Script=Katakana}]/gu], ['Hani', /\p{Script=Han}/gu], ['Beng', /\p{Script=Bengali}/gu],
    ['Taml', /\p{Script=Tamil}/gu], ['Telu', /\p{Script=Telugu}/gu], ['Knda', /\p{Script=Kannada}/gu]
  ];
  const SCRIPT_LANG = { Deva: 'hi', Cyrl: 'ru', Arab: 'ar', Hebr: 'he', Grek: 'el', Thai: 'th', Hang: 'ko', Kana: 'ja', Hani: 'zh', Beng: 'bn', Taml: 'ta', Telu: 'te', Knda: 'kn' };
  const LANG_SCRIPTS = { hi: ['Deva'], mr: ['Deva'], ru: ['Cyrl'], uk: ['Cyrl'], bg: ['Cyrl'], ar: ['Arab'], he: ['Hebr'], el: ['Grek'], th: ['Thai'],
    ko: ['Hang', 'Hani'], ja: ['Kana', 'Hani'], zh: ['Hani'], 'zh-Hant': ['Hani'], bn: ['Beng'], ta: ['Taml'], te: ['Telu'], kn: ['Knda'] };
  // The script most letters of the text belong to: 'Latn', one of the names above, 'other', or '' without letters.
  const scriptOf = (T.scriptOf = (text) => {
    const letters = (String(text).match(/\p{L}/gu) || []).length;
    if (!letters) return '';
    let best = 'other', most = 0, known = 0;
    for (const [name, rx] of SCRIPTS) {
      const n = (text.match(rx) || []).length;
      known += n;
      if (n > most) { most = n; best = name; }
    }
    if (best === 'Hani' && /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) best = 'Kana';   // Japanese mixes both
    return letters - known > most ? 'other' : best;
  });
  // The language a text is most likely written in, given what the page says or what was detected for the page.
  // '' means unknown, and unknown text is left as it is.
  // Languages outside the translator's list that are not written in Latin letters. Latin text on their pages is taken as English.
  const OTHER_SCRIPT = /^(gu|pa|ur|ml|or|as|ne|si|fa|ps|am|ti|hy|ka|km|lo|my|mn|kk|ky|tg|be|mk|sr|yi|sd|ug|dv|bo)$/;
  T.sourceOf = (text, hint) => {
    const s = scriptOf(text);
    if (!s) return hint;
    if (s === 'other') return '';
    if (s === 'Latn') return !hint || LANG_SCRIPTS[hint] || OTHER_SCRIPT.test(hint) ? 'en' : hint;
    if (hint && LANG_SCRIPTS[hint] && LANG_SCRIPTS[hint].includes(s)) return hint;
    if (hint && !T.LANGS[hint]) return '';   // the page is in a language the translator does not have
    return SCRIPT_LANG[s] || '';
  };

  // ----- the language of the page -----
  const detector = () => (api && api.i18n && typeof api.i18n.detectLanguage === 'function' ? api.i18n : null);
  const SKIP = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEXTAREA: 1, TEMPLATE: 1, CODE: 1, PRE: 1 };
  const sample = () => {
    const root = document.body;
    if (!root) return '';
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let out = '', seen = 0;
    while (out.length < 1500 && seen < 4000 && walker.nextNode()) {
      seen++;
      const n = walker.currentNode, p = n.parentElement;
      if (!p || SKIP[p.tagName]) continue;
      const t = n.nodeValue.replace(/\s+/g, ' ').trim();
      if (t.length >= 3) out += t + ' ';
    }
    return out;
  };
  T.known = '';        // the detected language of the page, when the detector was sure. '' otherwise
  let detectedAt = 0, detectedFor = '', detecting = null;
  const declared = () => norm(document.documentElement.getAttribute('lang'));
  // Looks at the text of the page again, at most every four seconds, and only when the text has changed.
  T.refresh = () => {
    const d = detector();
    if (!d) return Promise.resolve(T.known);
    if (detecting) return detecting;
    if (Date.now() - detectedAt < 4000) return Promise.resolve(T.known);
    detectedAt = Date.now();
    const text = sample(), key = text.length + ':' + text.slice(0, 120);
    if (key === detectedFor) return Promise.resolve(T.known);
    detectedFor = key;
    if (text.length < 200) { T.known = ''; return Promise.resolve(''); }
    detecting = Promise.resolve().then(() => d.detectLanguage(text)).then((r) => {
      const top = r && r.languages && r.languages.slice().sort((a, b) => b.percentage - a.percentage)[0];
      T.known = r && r.isReliable && top && top.percentage >= 80 ? norm(top.language) : '';
      if (T.known === 'und') T.known = '';
      return T.known;
    }, () => T.known).then((v) => { detecting = null; return v; });
    return detecting;
  };
  T.pageLang = async () => { try { return (await within(T.refresh(), 1500)) || declared(); } catch (e) { return T.known || declared(); } };

  // ----- voices -----
  let voiceList = null, voicesAt = 0;
  const voices = async () => {
    if (voiceList && Date.now() - voicesAt < 60000) return voiceList;
    let list = [];
    try { list = (await AK.send({ t: 'voices' })) || []; } catch (e) { list = []; }
    try {
      if (window.speechSynthesis && !list.some((v) => !v.builtin)) list = list.concat(window.speechSynthesis.getVoices().map((v) => ({ name: v.name, lang: v.lang })));
    } catch (e) { /* no speech interface */ }
    voiceList = list; voicesAt = Date.now();
    return list;
  };
  // The language tag of an installed voice that speaks this language, or '' when there is none.
  T.voice = async (code) => {
    const list = await voices();
    const hit = list.find((v) => !v.builtin && norm(v.lang) === code) || list.find((v) => norm(v.lang || (v.builtin ? 'en-US' : '')) === code);
    return hit ? hit.lang || 'en-US' : '';
  };
  T.forgetVoices = () => { voiceList = null; };

  // ----- the translator of the browser -----
  T.has = () => typeof globalThis.Translator !== 'undefined' && !!globalThis.Translator && typeof globalThis.Translator.create === 'function';
  T.target = () => (AK.settings && AK.settings.speakIn) || '';
  T.active = () => !!T.target() && T.has();
  const gesture = () => { try { return !!(navigator.userActivation && navigator.userActivation.isActive); } catch (e) { return false; } };

  // 'available', 'downloadable', 'downloading' or 'unavailable'. The browser reports downloadable for every pair
  // that this site has not used yet, whether or not the language pack is already on the computer.
  // 'no answer': the browser has the interface, but nothing behind it replied (seen in a Chromium without Google's parts).
  T.availability = async (from, to) => {
    if (!T.has() || !T.LANGS[from] || !T.LANGS[to]) return 'unavailable';
    try { return (await within(Promise.resolve(globalThis.Translator.availability({ sourceLanguage: from, targetLanguage: to })), 2000)) || 'unavailable'; }
    catch (e) { return e && e.why === 'slow' ? 'no answer' : 'unavailable'; }
  };
  const pairs = new Map();   // 'from>to' -> { ready, making, dead, until }
  T.onProgress = null;       // (from, to, fraction) while a language pack downloads
  // Makes the translator of a pair. The first use of a pair needs a key press or a click just before it,
  // which is a rule of the browser, so without one this fails with 'gesture' and is tried again next time.
  T.prepare = (from, to) => {
    const key = from + '>' + to;
    let p = pairs.get(key);
    if (!p) { p = {}; pairs.set(key, p); }
    if (p.dead && Date.now() < p.until) return Promise.reject(fail(p.dead));
    if (p.ready) return Promise.resolve(p.ready);
    if (p.making) return p.making;
    p.making = (async () => {
      const state = await T.availability(from, to);
      if (state === 'unavailable' || state === 'no answer') { p.dead = 'pair'; p.until = Date.now() + 300000; throw fail('pair'); }
      if (state !== 'available' && !gesture()) throw fail('gesture');
      try {
        // Not known to be ready: the browser may have to fetch a translation pack first, which can take minutes.
        if (state !== 'available') { p.loading = true; p.since = Date.now(); p.progressAt = 0; }
        const made = await globalThis.Translator.create({
          sourceLanguage: from, targetLanguage: to,
          monitor(m) {
            m.addEventListener('downloadprogress', (e) => {
              p.progressAt = Date.now();
              if (T.onProgress) T.onProgress(from, to, typeof e.loaded === 'number' ? e.loaded : 0);
            });
          }
        });
        const waited = p.loading;
        p.loading = false; p.ready = made; p.dead = '';
        if (waited) AK.emit('trready', from, to);
        return made;
      } catch (e) {
        p.loading = false;
        if (e && e.name === 'NotAllowedError') throw fail('gesture');
        p.dead = 'failed'; p.until = Date.now() + 30000;
        throw fail('failed');
      }
    })();
    const clear = () => { p.making = null; };
    p.making.then(clear, clear);
    return p.making;
  };
  // True when the translator of a pair has been in the making for more than two seconds: a pack is being fetched.
  T.loading = (from, to) => { const p = pairs.get(from + '>' + to); return !!(p && p.loading && !p.ready && Date.now() - p.since > 2000); };

  const cache = new Map();
  const pieces = (text) => {
    if (text.length <= 1200) return [text];
    const out = [];
    let cur = '';
    for (const s of text.match(/[^.!?。！？।]+[.!?。！？।]*\s*/g) || [text]) {
      if (cur && cur.length + s.length > 900) { out.push(cur); cur = ''; }
      cur += s;
    }
    if (cur) out.push(cur);
    return out;
  };
  // One text, translated. Rejects with a reason in .why: pair, gesture, slow or failed.
  T.text = async (text, from, to) => {
    const key = from + '>' + to + '\n' + text;
    if (cache.has(key)) return cache.get(key);
    // A translation pack is on its way: speech does not wait for it, phrase after phrase. A pack that shows no
    // progress for half a minute is given up for five minutes. If it arrives later, translation starts by itself.
    if (T.loading(from, to)) {
      const w = pairs.get(from + '>' + to);
      if (Date.now() - (w.progressAt || w.since) > 30000) { w.loading = false; w.making = null; w.dead = 'failed'; w.until = Date.now() + 300000; throw fail('failed'); }
      throw fail('slow');
    }
    // A translator that does not answer twice in a row is set aside for a minute, so that speech is not held
    // up phrase after phrase. A language pack that is still downloading is not counted as silence.
    const strike = (e) => {
      const p = pairs.get(from + '>' + to);
      if (e && e.why === 'slow' && p && !p.loading) {
        p.slow = (p.slow || 0) + 1;
        if (p.slow >= 2) { p.slow = 0; p.dead = 'failed'; p.until = Date.now() + 60000; p.making = null; p.ready = null; }
      }
      return e && e.why ? e : fail('failed');
    };
    let tr;
    try { tr = await within(T.prepare(from, to), 2500); } catch (e) { throw strike(e); }
    let out = '';
    for (const part of pieces(text)) {
      let got;
      try { got = await within(Promise.resolve(tr.translate(part)), 3000); } catch (e) { throw strike(e); }
      out += (out ? ' ' : '') + String(got || '').trim();
    }
    if (!out) throw fail('failed');
    const ok = pairs.get(from + '>' + to);
    if (ok) ok.slow = 0;
    cache.set(key, out);
    if (cache.size > 600) cache.delete(cache.keys().next().value);
    return out;
  };

  // ----- notices, each one once on a page -----
  const told = new Set();
  const NOTES = {
    pair: (from, to) => 'Anuvak cannot translate ' + T.nameOf(from) + ' into ' + T.nameOf(to) + ' in this browser.',
    voice: (from, to) => 'There is no ' + T.nameOf(to) + ' voice on this device, so translation is off.',
    download: (from, to) => 'Getting the translation pack for ' + T.nameOf(from) + ' to ' + T.nameOf(to) + '. You hear the original text until it is ready.',
    ready: () => 'Translation is ready.',
    failed: () => 'Translation did not work, so you hear the original text.'
  };
  const waiting = [];
  // Notices are spoken in English after the phrase that caused them, never in the middle of a translation.
  T.flush = () => {
    const S = AK.speech;
    if (!waiting.length || !S || (S.translating && S.translating())) return;
    S.speak(waiting.splice(0).map((text) => ({ text, noTr: true, tr: true, lang: 'en' })), { interrupt: false, noTr: true });
  };
  const note = (why, from, to) => {
    const make = NOTES[why], key = why + ':' + from + '>' + to;
    if (!make || told.has(key)) return;
    told.add(key);
    T.lastNote = make(from, to);
    waiting.push(T.lastNote);
    setTimeout(T.flush, 40);
  };
  // Ready is only said after the notice that a pack was being fetched.
  AK.on('trready', (from, to) => { if (told.has('download:' + from + '>' + to)) { told.delete('ready:' + from + '>' + to); note('ready', from, to); } });
  AK.on('settings', (diff) => { if ('speakIn' in diff) { told.clear(); T.last = null; } if ('voice' in diff) T.forgetVoices(); });

  // ----- what speech calls -----
  // The speech items of one request, translated into the chosen language where that is possible. Never rejects:
  // an item that cannot be translated comes back as it was. A translated item carries tr: true, its new text and
  // the language tag of the voice that has to speak it.
  T.items = async (items) => {
    const to = T.target();
    let voice = '';
    try { voice = await within(T.voice(to), 1500); } catch (e) { voice = ''; }
    if (!voice) { note('voice', '', to); return items; }
    let page = '';
    try { page = await T.pageLang(); } catch (e) { page = declared(); }
    const root = declared();
    const out = [];
    for (const it of items) {
      const text = String(it.text);
      if (it.noTr || !/\p{L}\p{L}/u.test(text)) { out.push(it); continue; }
      const own = norm(it.lang);
      const from = T.sourceOf(text, own && own !== root ? own : page || own);
      if (!from) { if (page && !T.LANGS[page]) note('pair', page, to); out.push(it); continue; }
      if (from === to) { out.push(Object.assign({}, it, { lang: voice, tr: true })); continue; }
      const started = Date.now();
      try {
        const done = await T.text(text, from, to);
        T.last = { from, to, ok: true, ms: Date.now() - started };
        out.push(Object.assign({}, it, { text: done, was: text, lang: voice, tr: true }));
      } catch (e) {
        const why = (e && e.why) || 'failed';
        T.last = { from, to, ok: false, why, ms: Date.now() - started };
        if (why === 'pair' || why === 'failed') note(why, from, to);
        else if (why === 'slow' && T.loading(from, to)) note('download', from, to);
        out.push(it);
      }
    }
    return out;
  };

  // Without a translator: the detected language of the page picks the voice when the page names no language
  // or names one that its text contradicts, as after the browser translated the page.
  let saidAbsent = false;
  T.hint = (items) => {
    // A speech language is chosen, but this page has no translator: the browser gives it to secure pages only.
    if (T.target() && !saidAbsent && AK.isTop && !AK.isExt && AK.settings.enabled) {
      saidAbsent = true;
      T.lastNote = window.isSecureContext ? 'Translation is not available on this page.' : 'This page is not secure, so the browser does not allow translation here.';
      waiting.push(T.lastNote);
      setTimeout(T.flush, 40);
    }
    if (!AK.settings || !AK.settings.autoLanguage || !detector()) return;
    T.refresh();
    const page = T.known;
    if (!page) return;
    const root = declared();
    if (page === root) return;
    for (const it of items) {
      const own = norm(it.lang);
      if (it.noTr || (own && own !== root)) continue;
      const from = T.sourceOf(String(it.text), page);
      if (from && from !== own) it.lang = from === 'zh-Hant' ? 'zh-TW' : from;
    }
  };
  // What the options page and the self-test show.
  T.report = async (to) => {
    const target = to || T.target() || 'es';
    const from = target === 'en' ? 'es' : 'en';
    let state = 'unavailable';
    if (T.has()) state = await T.availability(from, target);
    return { has: T.has(), detector: !!detector(), from, to: target, state, voice: await T.voice(target), page: T.known, last: T.last || null };
  };

  if (document.readyState === 'complete') setTimeout(T.refresh, 800);
  else window.addEventListener('load', () => setTimeout(T.refresh, 800), { once: true });
})();
