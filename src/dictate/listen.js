// Anuvak: speech recognition that runs on this device, and nowhere else.
// This is the one place in Anuvak that creates a recognizer. The dictation window and the reading view use it.
// Rules it keeps:
//   1. It starts only when the browser can tell, and promise, that recognition stays on this device: the standard
//      check (available with processLocally) has to exist and has to say "available", and the recognizer has to
//      keep processLocally = true. There is no other path, and no falling back to recognition over the network.
//   2. A language pack is downloaded only from a real click or key press of the person.
//   3. Listening stops by itself after a time without a word, and when the page goes away.
// It keeps neither sound nor text, and it makes no network request itself.
(() => {
  'use strict';
  const AK = (globalThis.__anuvak = globalThis.__anuvak || {});
  if (AK.listen) return;
  const L = (AK.listen = { idleMs: 60000 });
  const DEFAULT = { en: 'en-US', hi: 'hi-IN', gu: 'gu-IN', es: 'es-ES', de: 'de-DE', fr: 'fr-FR', it: 'it-IT', pt: 'pt-BR', ja: 'ja-JP', ko: 'ko-KR', zh: 'zh-CN', pl: 'pl-PL', ru: 'ru-RU', tr: 'tr-TR', id: 'id-ID', th: 'th-TH', vi: 'vi-VN' };
  // The interface of the browser, or null when it cannot promise recognition on the device.
  // The older interface with the webkit prefix alone sends the sound to a server, so it never counts.
  L.support = () => {
    const C = globalThis.SpeechRecognition;
    if (typeof C !== 'function' || typeof C.available !== 'function' || !C.prototype || !('processLocally' in C.prototype)) return null;
    return C;
  };
  // A language tag for the recognizer: "auto" is the language of the browser, a bare language gets its usual region.
  L.tag = (want) => {
    let l = String(want || '');
    if (!l || l === 'auto') l = (globalThis.navigator && navigator.language) || 'en-US';
    if (/^[a-z]{2,3}$/i.test(l)) l = DEFAULT[l.toLowerCase()] || l;
    return /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}$/.test(l) ? l : 'en-US';
  };
  // none: the browser has no recognition on the device. unavailable: not for this language.
  // downloadable, downloading: the browser could get it. available: it is on this device now.
  L.state = async (lang) => {
    const C = L.support();
    if (!C) return 'none';
    try { const s = await C.available({ langs: [L.tag(lang)], processLocally: true }); return s === 'available' || s === 'downloadable' || s === 'downloading' ? s : 'unavailable'; }
    catch (e) { return 'unavailable'; }
  };
  // Lets the browser download the language pack. Only a real click or key press of the person can start it.
  L.install = async (lang, ev) => {
    const C = L.support();
    if (!C || typeof C.install !== 'function' || !ev || ev.isTrusted !== true) return false;
    try { return (await C.install({ langs: [L.tag(lang)], processLocally: true })) === true; } catch (e) { return false; }
  };
  let cur = null;
  L.active = () => !!cur;
  // keep: let the last words arrive before it ends. Without it everything stops at once.
  L.stop = (keep) => {
    const c = cur;
    if (!c) return;
    if (keep) { try { c.rec.stop(); } catch (e) { c.finish('end'); } return; }
    c.finish('stopped', true);
  };
  // opts: lang, interim (default true), idleMs, onText(final, interim), onEnd(why)
  // Gives { ok: true, lang } or { ok: false, why, lang } with why: none | unavailable | downloadable | downloading | notlocal | error
  L.start = async (opts) => {
    opts = opts || {};
    L.stop();
    const C = L.support(), lang = L.tag(opts.lang);
    if (!C) return { ok: false, why: 'none', lang };
    const st = await L.state(lang);
    if (st !== 'available') return { ok: false, why: st, lang };
    let rec;
    try { rec = new C(); rec.processLocally = true; } catch (e) { return { ok: false, why: 'error', lang }; }
    // The promise has to hold: a recognizer that does not keep the switch is not started.
    if (rec.processLocally !== true) return { ok: false, why: 'notlocal', lang };
    rec.lang = lang; rec.continuous = true; rec.interimResults = opts.interim !== false; rec.maxAlternatives = 1;
    const c = { rec, done: false, timer: 0 };
    const idleMs = Math.max(1000, +opts.idleMs || L.idleMs);
    const idle = () => { clearTimeout(c.timer); c.timer = setTimeout(() => c.finish('idle'), idleMs); };
    c.finish = (why, quiet) => {
      if (c.done) return;
      c.done = true;
      clearTimeout(c.timer);
      if (cur === c) cur = null;
      rec.onresult = rec.onerror = rec.onend = null;
      try { rec.abort(); } catch (e) { /* already ended */ }
      if (!quiet && opts.onEnd) opts.onEnd(why);
    };
    rec.onresult = (e) => {
      if (c.done) return;
      idle();
      let fin = '', inter = '';
      for (let i = e.resultIndex || 0; i < e.results.length; i++) { const r = e.results[i], text = r && r[0] ? String(r[0].transcript || '') : ''; if (r && r.isFinal) fin += text; else inter += text; }
      if (opts.onText) opts.onText(fin, inter);
    };
    rec.onerror = (e) => { const code = String((e && e.error) || 'error'); if (code !== 'no-speech' && code !== 'aborted') c.finish(code); };
    rec.onend = () => c.finish('end');
    cur = c;
    try { rec.start(); } catch (e) { c.finish('error', true); return { ok: false, why: 'error', lang }; }
    idle();
    return { ok: true, lang };
  };
  try { globalThis.addEventListener('pagehide', () => L.stop()); } catch (e) { /* no window */ }
})();
