// Anuvak speech: text processing (punctuation levels, character names), speech backends
// (chrome.tts through the background worker, or the Web Speech API in the top frame), earcons and braille.
(() => {
  'use strict';
  const AK = globalThis.__anuvak;
  if (!AK || AK.speech) return;
  const S = (AK.speech = { backend: 'page', paused: false });
  const LEVELS = { none: 0, some: 1, most: 2, all: 3 };
  // symbol: [spoken name, lowest punctuation level at which it is spoken]
  const SYM = {
    '@': ['at', 1], '#': ['number', 1], '%': ['percent', 1], '&': ['and', 1], '+': ['plus', 1], '=': ['equals', 1],
    '<': ['less', 1], '>': ['greater', 1], '/': ['slash', 1], '\\': ['backslash', 1], '*': ['star', 1], '^': ['caret', 1],
    '~': ['tilde', 1], '|': ['bar', 1], '©': ['copyright', 1], '®': ['registered', 1], '™': ['trademark', 1],
    '°': ['degrees', 1], '→': ['right arrow', 1], '←': ['left arrow', 1], '↑': ['up arrow', 1],
    '↓': ['down arrow', 1], '✓': ['check', 1], '✔': ['check', 1], '✗': ['cross', 1], '×': ['times', 1],
    '÷': ['divided by', 1], '•': ['bullet', 1], '§': ['section', 1], '±': ['plus or minus', 1],
    '≤': ['less or equal', 1], '≥': ['greater or equal', 1], '≠': ['not equal', 1],
    '"': ['quote', 2], '“': ['quote', 2], '”': ['quote', 2], '(': ['left paren', 2], ')': ['right paren', 2],
    '[': ['left bracket', 2], ']': ['right bracket', 2], '{': ['left brace', 2], '}': ['right brace', 2], '-': ['dash', 2],
    '–': ['en dash', 2], '—': ['em dash', 2], '_': ['underscore', 2], ':': ['colon', 2], ';': ['semicolon', 2],
    '`': ['backtick', 2], '…': ['dot dot dot', 2],
    '.': ['dot', 3], ',': ['comma', 3], '!': ['bang', 3], '?': ['question', 3], "'": ['tick', 3], '’': ['tick', 3], '$': ['dollar', 3]
  };
  const SYM_RE = new RegExp('[' + Object.keys(SYM).map((c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')).join('') + ']', 'g');
  const CHAR_NAMES = { ' ': 'space', ' ': 'space', '\t': 'tab', '\n': 'line feed', '\r': 'carriage return' };

  // ----- pronunciation dictionary -----
  // One rule per line, written "find = say". A find written as /pattern/flags is a regular expression and
  // may use $1 in the replacement. Anything else matches that text as whole words, ignoring case.
  // Lines starting with # are comments. An empty replacement silences the match.
  S.parseDictionary = (text) => {
    const rules = [], errors = [];
    String(text || '').split('\n').slice(0, 500).forEach((line, n) => {
      const raw = line.trim();
      if (!raw || raw[0] === '#') return;
      try {
        let m = raw.match(/^\/((?:\\.|[^/\\])+)\/([a-z]*)\s*=\s?(.*)$/);
        if (m) rules.push([new RegExp(m[1], m[2].indexOf('g') < 0 ? m[2] + 'g' : m[2]), m[3], true]);
        else if ((m = raw.match(/^(.+?)\s*=\s?(.*)$/))) {
          rules.push([new RegExp('(?<![\\p{L}\\p{N}])' + m[1].trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\p{L}\\p{N}])', 'giu'), m[2], false]);
        } else throw new Error('write it as find = say');
      } catch (e) { errors.push('Line ' + (n + 1) + ': ' + ((e && e.message) || e)); }
    });
    return { rules, errors };
  };
  let dictSource = null, dictRules = [];
  const pronounce = (text) => {
    const src = AK.settings.dictionary || '';
    if (src !== dictSource) { dictSource = src; dictRules = S.parseDictionary(src).rules; }
    for (const [re, say, isRegex] of dictRules) { re.lastIndex = 0; text = isRegex ? text.replace(re, say) : text.replace(re, () => say); }
    return text;
  };

  S.process = (text) => {
    if (!text) return '';
    text = pronounce(text);
    const lvl = LEVELS[AK.settings.punctuation];
    if (!lvl) return text;
    return text.replace(SYM_RE, (ch) => (SYM[ch][1] <= lvl ? ' ' + SYM[ch][0] + ' ' : ch));
  };
  S.charName = (ch) => CHAR_NAMES[ch] || (SYM[ch] && SYM[ch][0]) || ch;

  // ----- speaking -----
  let seq = 0, timer = 0, probe = true;
  let trGen = 0, trJobs = 0, trTail = Promise.resolve();   // translation before speech, see S.speak
  const pending = new Map();
  const live = new Set();

  // must: the phrase was translated, so only a voice of that language can say it
  // local: the phrase must stay on this device, so a network voice is not used for it, also not one the person chose
  const voiceFor = (lang, must, local) => {
    const synth = window.speechSynthesis;
    const voices = synth ? synth.getVoices() : [];
    if (!voices.length) return null;
    const st = AK.settings, base = (l) => (l || '').toLowerCase().split(/[-_]/)[0];
    const named = st.voice ? voices.find((v) => v.name === st.voice) : null;
    const chosen = local && named && named.localService === false ? null : named;
    // A network voice sends the text to its maker. Anuvak picks one by itself only when the person allowed that.
    const pool = st.networkVoices && !local ? voices : voices.filter((v) => v.localService !== false);
    if (lang && (st.autoLanguage || must)) {
      const want = base(lang), have = chosen ? base(chosen.lang) : base(navigator.language);
      if (want && want !== have) {
        const alt = pool.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) || pool.find((v) => base(v.lang) === want);
        if (alt) return alt;
      }
    }
    if (chosen) return chosen;
    // No voice chosen: the browser picks one. Where it could pick a network voice, a voice of this device is named.
    if (pool.length !== voices.length) {
      const mine = navigator.language || 'en';
      if (voices.some((v) => v.localService === false && base(v.lang) === base(mine))) return pool.find((v) => v.lang.toLowerCase() === mine.toLowerCase()) || pool.find((v) => base(v.lang) === base(mine)) || pool[0] || null;
    }
    return null;
  };

  // ----- when the browser cannot speak -----
  // A browser can lack a speech engine (some privacy settings switch the Web Speech API off), have an engine
  // with no voice installed (Firefox and Chrome on Linux without Speech Dispatcher), or hold speech back until
  // the first key press or click. Reading must not stop in any of these cases: the text still goes to the
  // speech viewer, and each phrase gets about the time it would take to say, so say all keeps moving.
  let mute = '';                 // '', 'novoices' or 'held'
  const quietTimers = new Set();
  const quietStop = () => { quietTimers.forEach(clearTimeout); quietTimers.clear(); };
  const quietWait = (chars) => Math.min(6000, 250 + (chars * 55) / AK.clamp(AK.settings.rate || 1, 0.5, 4));
  const silence = (why) => { if (mute === why) return; mute = why; AK.emit('voiceless', why); };
  const quietly = (msg) => {
    if (msg.t === 'stop' || msg.interrupt) quietStop();
    if (msg.t !== 'speak') return;
    let wait = 0;
    for (const it of msg.items || []) {
      wait += quietWait(String(it.text).length);
      if (!it.id) continue;
      const timer = setTimeout(() => {
        quietTimers.delete(timer);
        const ev = { t: 'tts', id: it.id, type: 'end' };
        if (msg.from != null) AK.send({ t: 'toFrame', frameId: msg.from, payload: ev }); else S.onEvent(ev);
      }, wait);
      quietTimers.add(timer);
    }
  };
  // True when this browser gives Anuvak nothing to speak with right now.
  Object.defineProperty(S, 'noVoice', { get: () => (S.backend === 'page' && !window.speechSynthesis) || !!mute });
  // The sentence that tells the user why there is no sound. Empty when speech works.
  S.silentNote = () => {
    if (S.backend === 'page' && !window.speechSynthesis) return 'This browser has no speech engine. Anuvak shows what it would say here.';
    if (mute === 'held') return 'The browser has not started speech yet. Press a key, or click or tap the page. Until then Anuvak shows what it would say here.';
    if (mute === 'novoices') return 'No voice is installed for this browser, so Anuvak cannot speak. It shows what it would say here.';
    return '';
  };

  // Speak with the Web Speech API in this page. Used by the top frame when chrome.tts is unavailable.
  const hasVoices = () => { try { return window.speechSynthesis.getVoices().length > 0; } catch (e) { return false; } };
  const jobs = new Map();        // utterance -> what it says and which frame asked
  let watchdog = 0, stalls = 0;
  const calm = () => { if (watchdog) { clearTimeout(watchdog); watchdog = 0; } };
  const alive = () => { calm(); stalls = 0; };
  // Firefox with no voice installed accepts speak() and then sends no event at all, not even an error.
  // When nothing has happened a while after speak(), the queue is handed to the quiet path.
  const stalled = () => {
    watchdog = 0;
    const synth = window.speechSynthesis;
    if (!synth || !live.size || synth.speaking || synth.paused) return;
    stalls++;
    const waiting = new Map();
    live.forEach((u) => { const j = jobs.get(u); if (!j) return; if (!waiting.has(j.from)) waiting.set(j.from, []); waiting.get(j.from).push(j.it); });
    live.clear(); jobs.clear();
    try { synth.cancel(); } catch (e) { /* ignore */ }
    silence(hasVoices() ? 'held' : 'novoices');
    waiting.forEach((items, from) => quietly({ t: 'speak', items, from }));
  };
  // Speech that was held back gets another try after a key press, a click or a tap, and when voices arrive.
  // A phone or tablet lets a page speak only from inside a tap, and a tap counts from the moment the finger
  // lifts. So the release events wake speech too, and the first one opens the engine while the tap still
  // counts: phrases that never started are spoken again from inside it, or else one silent phrase is sent.
  let heard = false, opens = 0;   // heard: the engine has really started a phrase in this page
  const openEngine = () => {
    const synth = window.speechSynthesis;
    if (heard || opens >= 2 || !synth || mute === 'novoices') return;
    opens++;
    const waiting = new Map();
    live.forEach((u) => { const j = jobs.get(u); if (!j) return; if (!waiting.has(j.from)) waiting.set(j.from, []); waiting.get(j.from).push(j.it); });
    live.clear(); jobs.clear(); calm();
    try { synth.cancel(); } catch (e) { /* ignore */ }
    if (waiting.size) { waiting.forEach((items, from) => S.local({ t: 'speak', items, from })); return; }
    try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; u.onstart = () => { heard = true; }; synth.speak(u); } catch (e) { /* ignore */ }
  };
  const wake = (e) => {
    if (!e.isTrusted || S.backend !== 'page' || !AK.isTop) return;      // only the top frame speaks
    const touch = !!e.pointerType && e.pointerType !== 'mouse';
    if (e.type === 'pointerdown' && touch) return;                      // a touch counts when it ends
    if (mute === 'held' && stalls < 3) silence('');
    if (e.type !== 'keydown' && e.type !== 'pointerdown' && !mute) openEngine();
  };
  window.addEventListener('keydown', wake, true);
  window.addEventListener('pointerdown', wake, true);
  window.addEventListener('pointerup', wake, true);
  window.addEventListener('touchend', wake, { capture: true, passive: true });
  window.addEventListener('click', wake, true);
  try { window.speechSynthesis.addEventListener('voiceschanged', () => { if (mute === 'novoices' && S.backend === 'page' && hasVoices()) { stalls = 0; silence(''); } }); } catch (e) { /* no speech engine */ }

  S.local = (msg) => {
    const synth = window.speechSynthesis;
    if (!synth) { quietly(msg); return; }
    if (msg.t === 'stop' || msg.interrupt) { live.clear(); jobs.clear(); calm(); quietStop(); try { synth.cancel(); } catch (e) { /* ignore */ } }
    if (msg.t === 'stop') return;
    if (msg.t === 'pause') { synth.pause(); return; }
    if (msg.t === 'resume') { synth.resume(); return; }
    // A voice list that was empty can fill later (Safari loads its voices after the first question).
    if (mute === 'novoices' && hasVoices()) { stalls = 0; silence(''); }
    if (mute) { quietly(msg); return; }
    if (synth.paused) synth.resume();
    const st = AK.settings;
    for (const it of msg.items || []) {
      const u = new SpeechSynthesisUtterance(it.text);
      u.rate = AK.clamp(st.rate * (it.rate || 1), 0.1, 10);
      u.pitch = AK.clamp(st.pitch * (it.pitch || 1), 0, 2);
      u.volume = AK.clamp(st.volume, 0, 1);
      const v = voiceFor(it.lang, it.tr || it.need, it.local);
      if (v) { u.voice = v; u.lang = v.lang; } else if (it.lang && (st.autoLanguage || it.tr || it.need)) u.lang = it.lang;
      const fire = (type, charIndex) => {
        if (!it.id || !live.has(u)) return;
        const ev = { t: 'tts', id: it.id, type, charIndex };
        if (msg.from != null) AK.send({ t: 'toFrame', frameId: msg.from, payload: ev }); else S.onEvent(ev);
      };
      const asked = Date.now();
      let began = false;
      u.onstart = () => { began = heard = true; alive(); };
      u.onboundary = (e) => { alive(); if (!e.name || e.name === 'word') fire('word', e.charIndex); };
      u.onend = () => {
        alive();
        // A phrase that ends at once without ever starting, before the engine has started anything, was not
        // spoken: the browser is holding speech back until the first tap or key press.
        if (!began && !heard && live.has(u) && String(it.text).trim().length > 3 && Date.now() - asked < 100) { stalls++; silence('held'); }
        fire('end'); live.delete(u); jobs.delete(u);
      };
      u.onerror = (e) => {
        const type = e.error === 'interrupted' || e.error === 'canceled' ? 'interrupted' : 'error';
        alive();
        if (type === 'error' && live.has(u)) {
          if (e.error === 'not-allowed') { stalls++; silence('held'); } else if (!hasVoices()) silence('novoices');
        }
        fire(type); live.delete(u); jobs.delete(u);
      };
      live.add(u); jobs.set(u, { it, from: msg.from });
      synth.speak(u);
    }
    if (live.size && !watchdog) watchdog = setTimeout(stalled, hasVoices() ? 4000 : 2500);
  };

  const dispatch = (msg) => {
    if (S.backend === 'bg') AK.send(msg);
    else if (AK.isTop || AK.isExt) S.local(msg);
    else AK.send({ t: 'toTop', payload: msg });
  };
  const keepAlive = () => {
    if (timer || S.backend !== 'bg') return;
    timer = setInterval(() => {
      if (!pending.size) { clearInterval(timer); timer = 0; return; }
      AK.send({ t: 'ping' });
    }, 20000);
  };

  // input: string, {text, raw, pitch, lang} or an array of those. opts: interrupt (default true), onEnd, onWord, lang.
  S.speak = (input, opts) => {
    opts = opts || {};
    if (!AK.settings.enabled && !opts.force) return;
    const interrupt = opts.interrupt !== false;
    const list = (Array.isArray(input) ? input : [input])
      .map((i) => (typeof i === 'string' ? { text: i } : i))
      .filter((i) => i && i.text && String(i.text).trim());
    if (interrupt) pending.clear();
    if (!list.length) { if (interrupt) S.stop(); return; }
    const items = list.map((i, n) => {
      const it = { text: i.raw ? String(i.text) : S.process(String(i.text)), pitch: i.pitch || 1, lang: i.lang || opts.lang || '' };
      if (i.noTr) it.noTr = true;
      if (i.tr) it.tr = true;
      if (i.rate) it.rate = AK.clamp(+i.rate || 1, 0.25, 4);
      if (i.local || opts.local) it.local = true;
      if (i.need) it.need = true;   // the reading view: the phrase needs a voice of its own language, whatever the setting for switching voices says
      // The first phrase on a page always asks for its events, so a browser that cannot speak is noticed at once.
      if (n === list.length - 1 && (opts.onEnd || opts.onWord || (probe && !mute && S.backend === 'bg'))) {
        it.id = AK.uid + ':' + (++seq);
        pending.set(it.id, { opts, chars: list.reduce((sum, x) => sum + String(x.text).length, 0) });
      }
      return it;
    });
    const T = AK.tr;
    if (T && !opts.noTr && T.active()) {
      // A speech language is chosen: the phrases are translated first. What is being said stops at once, the
      // order of phrases is kept, and a translation that arrives after a newer request is dropped.
      if (interrupt) { trGen++; dispatch({ t: 'stop' }); }
      const gen = trGen;
      trJobs++;
      const run = () => T.items(items).then((out) => out, () => items).then((out) => {
        trJobs--;
        if (gen === trGen) {
          const last = out[out.length - 1], p = last && last.id ? pending.get(last.id) : null;
          if (p && out.some((i) => i.was)) p.translated = true;   // word positions no longer fit the page text
          S.paused = false;
          AK.emit('spoken', out.map((i) => i.text).join(' '), opts);
          dispatch({ t: 'speak', items: out.map((i) => ({ id: i.id, text: i.text, pitch: i.pitch, lang: i.lang, tr: i.tr, rate: i.rate, local: i.local, need: i.need })), interrupt });
          if (pending.size) keepAlive();
        }
        if (!trJobs) T.flush();
      });
      trTail = interrupt ? run() : trTail.then(run, run);
      return;
    }
    if (T && !opts.noTr) T.hint(items);
    S.paused = false;
    AK.emit('spoken', list.map((i) => i.text).join(' '), opts);
    dispatch({ t: 'speak', items, interrupt });
    if (pending.size) keepAlive();
  };
  S.translating = () => trJobs > 0;
  S.onEvent = (ev) => {
    const p = pending.get(ev.id);
    if (!p) return;
    if (ev.type === 'error') {
      // Not spoken. The phrase gets the time it would have taken and reading goes on. With the browser speech
      // API the usual cause is that no voice is installed (Chrome on Linux), so the voice list is checked.
      const later = setTimeout(() => { quietTimers.delete(later); if (pending.get(ev.id) !== p) return; pending.delete(ev.id); if (p.opts.onEnd) p.opts.onEnd(); }, quietWait(p.chars));
      quietTimers.add(later);
      if (S.backend === 'bg' && !mute) AK.send({ t: 'voices' }).then((list) => { if (list && !list.length) silence('novoices'); }, () => { /* no answer */ });
      AK.emit('speechfailed');
      return;
    }
    probe = false;
    if (mute && S.backend === 'bg' && (ev.type === 'end' || ev.type === 'word')) silence('');   // it speaks again
    if (ev.type === 'word') { if (p.opts.onWord && !p.translated) p.opts.onWord(ev.charIndex || 0); return; }
    pending.delete(ev.id);
    if (ev.type === 'end' && p.opts.onEnd) p.opts.onEnd();
  };
  S.stop = () => { trGen++; pending.clear(); quietStop(); S.paused = false; dispatch({ t: 'stop' }); };
  S.togglePause = () => { S.paused = !S.paused; dispatch({ t: S.paused ? 'pause' : 'resume' }); };

  // Spell one character: symbols by name, capitals at a higher pitch.
  S.charItem = (ch) => {
    if (ch == null || ch === '') return { text: 'blank', raw: true, noTr: true };
    const st = AK.settings;
    const upper = ch.length === 1 && ch !== ch.toLowerCase() && ch === ch.toUpperCase();
    let text = S.charName(ch);
    if (upper && st.sayCap) text = 'cap ' + text;
    return { text, raw: true, noTr: true, pitch: upper && st.capPitch ? 1.3 : 1 };
  };
  S.speakChar = (ch, opts) => S.speak(S.charItem(ch), opts);

  // ----- earcons -----
  let actx = null;
  const TONES = {
    focus: [[660, 0, 0.07], [880, 0.07, 0.09]],
    browse: [[660, 0, 0.07], [440, 0.07, 0.09]],
    edge: [[220, 0, 0.09]],
    heading: [[523, 0, 0.05], [784, 0.05, 0.07]],
    link: [[988, 0, 0.045]],
    error: [[160, 0, 0.16]]
  };
  S.earcon = (name) => {
    const st = AK.settings;
    if (!st.earcons || !st.enabled || !TONES[name]) return;
    // Browsers refuse audio before the first key press or click and log a warning, so stay silent until then.
    const ua = navigator.userActivation;
    if (ua ? !ua.hasBeenActive : !AK.userActed) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      actx = actx || new AC();
      if (actx.state === 'suspended') actx.resume();
      const t0 = actx.currentTime, peak = Math.max(0.0002, 0.12 * st.volume);
      for (const [freq, at, dur] of TONES[name]) {
        const osc = actx.createOscillator(), gain = actx.createGain();
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, t0 + at);
        gain.gain.exponentialRampToValueAtTime(peak, t0 + at + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
        osc.connect(gain);
        gain.connect(actx.destination);
        osc.start(t0 + at);
        osc.stop(t0 + at + dur + 0.02);
      }
    } catch (e) { /* audio not allowed yet */ }
  };

  // ----- braille (uncontracted English, for the on-screen braille viewer) -----
  const cell = (dots) => { let n = 0; for (const d of String(dots)) n |= 1 << (+d - 1); return String.fromCharCode(0x2800 + n); };
  const LETTERS = { a: 1, b: 12, c: 14, d: 145, e: 15, f: 124, g: 1245, h: 125, i: 24, j: 245, k: 13, l: 123, m: 134, n: 1345, o: 135,
    p: 1234, q: 12345, r: 1235, s: 234, t: 2345, u: 136, v: 1236, w: 2456, x: 1346, y: 13456, z: 1356 };
  const PUNCT = { ',': [2], ';': [23], ':': [25], '.': [256], '!': [235], '?': [236], "'": [3], '’': [3], '-': [36], '"': [2356],
    '(': [5, 126], ')': [5, 345], '/': [456, 34], '@': [4, 1], '&': [4, 12346], '+': [5, 235], '=': [5, 2356], '*': [5, 35],
    '%': [46, 356], '$': [4, 234], '#': [456, 1456] };
  const DIGITS = 'jabcdefghi';
  S.braille = (text) => {
    let out = '', num = false;
    for (const ch of text || '') {
      if (ch >= '0' && ch <= '9') { if (!num) { out += cell(3456); num = true; } out += cell(LETTERS[DIGITS[+ch]]); continue; }
      num = false;
      const low = ch.toLowerCase();
      if (LETTERS[low]) out += (ch !== low ? cell(6) : '') + cell(LETTERS[low]);
      else if (PUNCT[ch]) out += PUNCT[ch].map(cell).join('');
      else if (/\s/.test(ch)) out += '⠀';
      else out += ch;
    }
    return out;
  };
})();
