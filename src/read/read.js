// Anuvak reading view: the main text of a page, read aloud sentence by sentence, with the sentence and the
// spoken word marked. It speaks for itself and works whether the screen reader of Anuvak is on or off.
// Calm mode is for young children: three big buttons, one piece of text at a time, a slower voice, nothing
// that moves or surprises, no AI, and only voices of this device. This page makes no network request of its
// own. Pictures are loaded from the website only when the setting for pictures is on.
(() => {
  'use strict';
  const AK = globalThis.__anuvak, api = AK.api, h = AK.h, S = AK.speech;
  const $ = (id) => document.getElementById(id);
  const base = (l) => String(l || '').toLowerCase().split(/[-_]/)[0];

  // ----- words of this page in three languages. The Hindi and Gujarati wording still has to be checked by a native speaker. -----
  const L = {
    en: { title: 'Anuvak reading view', play: 'Play', pause: 'Pause', again: 'Again', next: 'Next', back: 'Back', speed: 'Speed', size: 'Text size', mask: 'Dim the rest', pictures: 'Show pictures',
      calm: 'Calm mode', hold: 'Grown-ups: press and hold for 3 seconds', picture: 'Picture', end: 'The end.', from: 'From {site}', controls: 'Reading controls',
      novoice: 'This device has no voice for {lang}. Add one in the settings of the device, under text to speech.',
      gone: 'This reading view is no longer here. Open it again from the page.', empty: 'There is no text to read on this page.', cut: 'This is the first part of a long page.' },
    hi: { title: 'अनुवाक पठन दृश्य', play: 'चलाएँ', pause: 'रोकें', again: 'फिर से', next: 'आगे', back: 'पीछे', speed: 'गति', size: 'अक्षरों का आकार', mask: 'बाकी हिस्सा धुंधला करें', pictures: 'चित्र दिखाएँ',
      calm: 'शांत मोड', hold: 'बड़ों के लिए: 3 सेकंड तक दबाकर रखें', picture: 'चित्र', end: 'समाप्त।', from: '{site} से', controls: 'पढ़ने के नियंत्रण',
      novoice: 'इस डिवाइस में {lang} के लिए कोई आवाज़ नहीं है। डिवाइस की सेटिंग में टेक्स्ट-टू-स्पीच के अंतर्गत आवाज़ जोड़ें।',
      gone: 'यह पठन दृश्य अब उपलब्ध नहीं है। पेज से इसे फिर खोलें।', empty: 'इस पेज पर पढ़ने के लिए कोई पाठ नहीं है।', cut: 'यह एक लंबे पेज का पहला भाग है।' },
    gu: { title: 'અનુવાક વાંચન દૃશ્ય', play: 'ચલાવો', pause: 'થોભો', again: 'ફરીથી', next: 'આગળ', back: 'પાછળ', speed: 'ઝડપ', size: 'અક્ષરોનું કદ', mask: 'બાકીનો ભાગ ઝાંખો કરો', pictures: 'ચિત્રો બતાવો',
      calm: 'શાંત મોડ', hold: 'મોટાઓ માટે: 3 સેકન્ડ સુધી દબાવી રાખો', picture: 'ચિત્ર', end: 'સમાપ્ત.', from: '{site} પરથી', controls: 'વાંચન નિયંત્રણો',
      novoice: 'આ ઉપકરણમાં {lang} માટે કોઈ અવાજ નથી. ઉપકરણના સેટિંગમાં ટેક્સ્ટ-ટુ-સ્પીચ હેઠળ અવાજ ઉમેરો.',
      gone: 'આ વાંચન દૃશ્ય હવે ઉપલબ્ધ નથી. પેજ પરથી તેને ફરી ખોલો.', empty: 'આ પેજ પર વાંચવા માટે કોઈ લખાણ નથી.', cut: 'આ એક લાંબા પેજનો પહેલો ભાગ છે.' }
  };
  // Words for the spoken commands. A command is the word on its button, so nobody has to learn a second list.
  Object.assign(L.en, { listen: 'Listen for spoken commands', listenStop: 'Stop listening', listeningSay: 'Listening. Say: {words}.',
    listenGet: 'Speech recognition for this language is not on this device yet. Press the button again to let the browser download it, about 60 MB.',
    listenGetting: 'The browser is downloading speech recognition. Try again in a moment.',
    listenNo: 'Spoken commands are not available for this language on this device.', listenIdle: 'Stopped listening.' });
  Object.assign(L.hi, { listen: 'बोले गए आदेश सुनें', listenStop: 'सुनना बंद करें', listeningSay: 'सुन रहा है। बोलें: {words}।',
    listenGet: 'इस भाषा की आवाज़ पहचान अभी इस डिवाइस पर नहीं है। ब्राउज़र से डाउनलोड कराने के लिए बटन फिर दबाएँ, लगभग 60 MB।',
    listenGetting: 'ब्राउज़र आवाज़ पहचान डाउनलोड कर रहा है। थोड़ी देर में फिर कोशिश करें।',
    listenNo: 'इस भाषा के लिए बोले गए आदेश इस डिवाइस पर उपलब्ध नहीं हैं।', listenIdle: 'सुनना बंद हो गया।' });
  Object.assign(L.gu, { listen: 'બોલેલા આદેશ સાંભળો', listenStop: 'સાંભળવાનું બંધ કરો', listeningSay: 'સાંભળે છે. બોલો: {words}.',
    listenGet: 'આ ભાષાની અવાજ ઓળખ હજી આ ઉપકરણ પર નથી. બ્રાઉઝર પાસે ડાઉનલોડ કરાવવા બટન ફરી દબાવો, આશરે 60 MB.',
    listenGetting: 'બ્રાઉઝર અવાજ ઓળખ ડાઉનલોડ કરી રહ્યું છે. થોડી વાર પછી ફરી પ્રયત્ન કરો.',
    listenNo: 'આ ભાષા માટે બોલેલા આદેશ આ ઉપકરણ પર ઉપલબ્ધ નથી.', listenIdle: 'સાંભળવાનું બંધ થયું.' });
  // Words for the second language. The translation is made by the translator of the browser, on this device.
  Object.assign(L.en, { secondLabel: 'Second language', secondOff: 'Off', sayLabel: 'Speak', sayBoth: 'Both, one after the other', sayFirst: 'Only the text as written', saySecond: 'Only the translation',
    trNone: 'This browser has no translator on this device. Anuvak does not send text to a translation service.',
    trNoPair: 'This browser cannot translate this text into {lang} on this device.',
    trGesture: 'Press Play once more, so that the browser lets Anuvak start the translator.',
    trWait: 'The browser is getting the translation pack for {lang}. Until it is there you hear the text as written.' });
  Object.assign(L.hi, { secondLabel: 'दूसरी भाषा', secondOff: 'बंद', sayLabel: 'बोलें', sayBoth: 'दोनों, एक के बाद एक', sayFirst: 'केवल लिखा हुआ पाठ', saySecond: 'केवल अनुवाद',
    trNone: 'इस ब्राउज़र में इस डिवाइस पर अनुवादक नहीं है। अनुवाक पाठ को किसी अनुवाद सेवा को नहीं भेजता।',
    trNoPair: 'यह ब्राउज़र इस डिवाइस पर इस पाठ का {lang} में अनुवाद नहीं कर सकता।',
    trGesture: 'एक बार फिर चलाएँ दबाएँ, ताकि ब्राउज़र अनुवादक शुरू करने दे।',
    trWait: 'ब्राउज़र {lang} का अनुवाद पैक ला रहा है। तब तक आप लिखा हुआ पाठ सुनेंगे।' });
  Object.assign(L.gu, { secondLabel: 'બીજી ભાષા', secondOff: 'બંધ', sayLabel: 'બોલો', sayBoth: 'બંને, એક પછી એક', sayFirst: 'ફક્ત લખેલું લખાણ', saySecond: 'ફક્ત અનુવાદ',
    trNone: 'આ બ્રાઉઝરમાં આ ઉપકરણ પર અનુવાદક નથી. અનુવાક લખાણ કોઈ અનુવાદ સેવાને મોકલતું નથી.',
    trNoPair: 'આ બ્રાઉઝર આ ઉપકરણ પર આ લખાણનો {lang} માં અનુવાદ કરી શકતું નથી.',
    trGesture: 'ફરી એક વાર ચલાવો દબાવો, જેથી બ્રાઉઝર અનુવાદક શરૂ કરવા દે.',
    trWait: 'બ્રાઉઝર {lang} નો અનુવાદ પેક લાવી રહ્યું છે. ત્યાં સુધી તમે લખેલું લખાણ સાંભળશો.' });
  let ui = 'en';
  const t = (key, vars) => String((L[ui] && L[ui][key]) || L.en[key] || key).replace(/\{(\w+)\}/g, (all, k) => (vars && vars[k] != null ? vars[k] : ''));
  const pickUi = () => { const want = AK.settings.readLang && AK.settings.readLang !== 'auto' ? AK.settings.readLang : base(navigator.language); return L[want] ? want : 'en'; };
  const langName = (code) => { try { return new Intl.DisplayNames([ui], { type: 'language' }).of(base(code)) || code; } catch (e) { return code; } };

  // ----- pictures on the buttons: plain shapes, drawn here -----
  const ICON = { play: 'M8 5v14l11-7z', pause: 'M6 5h4v14H6zM14 5h4v14h-4z', next: 'M6 5l8.5 7L6 19zM16 5h2.5v14H16z', back: 'M18 5l-8.5 7 8.5 7zM5.5 5H8v14H5.5z',
    again: 'M12 5V2L7 6l5 4V7a5 5 0 1 1-4.9 6H5.1A7 7 0 1 0 12 5z' };
  const icon = (name) => {
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
    path.setAttribute('d', ICON[name]);
    svg.appendChild(path);
    return svg;
  };
  const face = (btn, name, label) => { btn.textContent = ''; btn.append(icon(name), h('span', { text: label })); btn.setAttribute('aria-label', label); };

  // ----- the text -----
  // The script of the text decides the language when the page names none or a wrong one, so that Hindi is not read with an English voice.
  const DEVANAGARI = ['hi', 'mr', 'ne', 'sa', 'kok', 'mai', 'bho', 'doi', 'brx'];
  const langFor = (text, declared) => {
    const letters = text.replace(/[\s\d\p{P}\p{S}]/gu, ''), n = letters.length || 1;
    const dev = (letters.match(/[\u0900-\u097F]/g) || []).length / n, guj = (letters.match(/[\u0A80-\u0AFF]/g) || []).length / n;
    if (guj > 0.5) return 'gu';
    if (dev > 0.5) return DEVANAGARI.indexOf(base(declared)) >= 0 ? declared : 'hi';
    return declared || '';
  };
  const segment = (text, lang, granularity) => {
    try { return Array.from(new Intl.Segmenter(lang || undefined, { granularity }).segment(text)); }
    catch (e) { return granularity === 'sentence' ? (text.match(/[^.!?।]+[.!?।]*\s*/g) || [text]).map((s) => ({ segment: s })) : text.split(/(\s+)/).filter(Boolean).map((s) => ({ segment: s, isWordLike: /\S/.test(s) })); }
  };
  const sents = [];          // { el, text, lang, words, top, item }
  let data = null, at = 0, playing = false, gen = 0;
  const addText = (parent, text, lang, top, item) => {
    for (const s of segment(text, lang, 'sentence')) {
      const raw = s.segment;
      if (!raw.trim()) { parent.append(raw); continue; }
      const el = h('span', { className: 'sent' }), words = [];
      for (const w of segment(raw, lang, 'word')) {
        if (w.isWordLike) { const span = h('span', { className: 'word', text: w.segment }); words.push(span); el.append(span); } else el.append(w.segment);
      }
      const n = sents.length;
      el.addEventListener('click', () => go(n, true));
      parent.append(el);
      sents.push({ el, text: raw.trim(), lang, words, top, item });
    }
  };
  const render = () => {
    const box = $('text'), st = AK.settings;
    box.textContent = '';
    sents.length = 0;
    let list = null;
    for (const b of data.blocks) {
      if (b.t !== 'li') list = null;
      if (b.t === 'img') {
        const show = st.readPictures && b.src;
        if (!show && !b.alt) continue;
        const fig = h('figure', {});
        // The picture comes from the website, asked for as that site's own page would ask: the request names no extension
        // and no address of this page. (Asking without the cookies of the site would need a request that names the extension.)
        if (show) fig.append(h('img', { src: b.src, alt: '', referrerPolicy: 'no-referrer', loading: 'lazy', decoding: 'async' }));
        if (b.alt) { const cap = h('figcaption', {}); addText(cap, t('picture') + ': ' + b.alt, langFor(b.alt, data.lang), fig, null); fig.append(cap); }
        box.append(fig);
        continue;
      }
      const lang = langFor(b.text, b.lang || data.lang);
      if (b.t === 'li') {
        if (!list) { list = h('ul', {}); box.append(list); }
        const li = h('li', lang ? { lang } : {});
        addText(li, b.text, lang, list, li);
        list.append(li);
        continue;
      }
      const el = h(b.t === 'h' ? 'h' + Math.min(6, Math.max(1, b.level || 2)) : 'p', lang ? { lang } : {});
      addText(el, b.text, lang, el, null);
      box.append(el);
    }
    if (data.lang) box.lang = data.lang;
  };

  // ----- marking and speaking -----
  // A message under the controls. It is also spoken for people who use Anuvak as their screen reader, and the end of the text is spoken for everyone.
  const status = (text, always) => {
    $('status').textContent = text || '';
    if (text && (always || AK.settings.enabled)) S.speak({ text, raw: true, lang: ui, local: calm() }, { force: !!always, interrupt: false });
  };
  const calm = () => !!AK.settings.readCalm;
  const show = (i, scroll) => {
    document.querySelectorAll('.sent.now, .word.now, .here').forEach((e) => e.classList.remove('now', 'here'));
    const s = sents[i];
    if (!s) return;
    s.el.classList.add('now');
    s.top.classList.add('here');
    if (s.item) s.item.classList.add('here');
    if (scroll !== false) { try { s.el.scrollIntoView({ block: 'center', behavior: 'instant' }); } catch (e) { try { s.el.scrollIntoView(); } catch (e2) { /* no layout */ } } }
  };
  const markWord = (s, spoken, ci) => {
    const n = s.words.length;
    if (!n) return;
    const tokens = spoken.trim().split(/\s+/).length, k = spoken.slice(0, Math.max(0, ci)).split(/\s+/).filter(Boolean).length;
    const idx = Math.min(n - 1, tokens === n ? k : Math.round((k * (n - 1)) / Math.max(1, tokens - 1)));
    s.words.forEach((w, j) => w.classList.toggle('now', j === idx));
  };
  const rateNow = () => AK.clamp(+AK.settings.readRate || 1, 0.5, 2) * (calm() ? 0.85 : 1);
  // ----- the second language: each sentence also in the language the person chose, translated on this device -----
  const TR = AK.tr;
  const second = () => { const c = AK.settings.readSecond || ''; return c && TR && TR.LANGS[c] ? c : ''; };
  const sayMode = () => (AK.settings.readSay === 'first' || AK.settings.readSay === 'second' ? AK.settings.readSay : 'both');
  let voice2 = '', told = '';   // told: the last notice about translation, so that it is not said at every sentence
  const tell = (key, vars) => { const k = key + ':' + second(); if (told === k) return; told = k; status(t(key, vars)); };
  // The translation of one sentence, or '' when there is none (same language, no translator, pack not there yet).
  const translate = async (s) => {
    const to = second();
    if (!to || !s) return '';
    if (!TR.has()) { tell('trNone'); return ''; }
    const from = TR.sourceOf(s.text, base(s.lang || (data && data.lang) || '')) || (TR.LANGS[base(s.lang)] ? base(s.lang) : '');
    if (!from) { tell('trNoPair', { lang: langName(to) }); return ''; }
    if (from === to) return '';
    s.tr = s.tr || {};
    if (s.tr[to]) return s.tr[to];
    try { const out = String((await TR.text(s.text, from, to)) || '').trim(); if (out) s.tr[to] = out; return out; }
    catch (e) {
      const why = e && e.why;
      tell(why === 'gesture' ? 'trGesture' : why === 'pair' ? 'trNoPair' : 'trWait', { lang: langName(to) });
      return '';
    }
  };
  const fillSecond = (i) => {
    const to = second(), box = $('second'), s = sents[i];
    box.hidden = !to;
    box.classList.remove('now');
    if (!to || !s) { box.textContent = ''; return; }
    box.lang = to;
    box.textContent = (s.tr && s.tr[to]) || '';
    translate(s).then((text) => { if (sents[at] === s && second() === to) box.textContent = text; });
  };
  const checkSecond = async () => {
    const to = second();
    voice2 = '';
    if (!to || !TR.has()) return;   // without a translator there is nothing to speak, and the notice about that stands
    try { voice2 = (await TR.voice(to)) || ''; } catch (e) { voice2 = ''; }
    if (!voice2 && sayMode() !== 'first') status(t('novoice', { lang: langName(to) }));
  };
  const say = (i) => {
    const s = sents[i], g = ++gen;
    if (!s) return;
    const spoken = S.process(s.text) || s.text, to = second(), mode = to ? sayMode() : 'first';
    const next = () => {
      if (g !== gen) return;
      s.words.forEach((w) => w.classList.remove('now'));
      $('second').classList.remove('now');
      if (!playing) return;
      if (i + 1 < sents.length) { at = i + 1; show(at); say(at); }
      else { playing = false; update(); status(t('end'), true); }
    };
    // force: the reading view speaks also while the screen reader is off. need: a voice of the language of the text.
    // local: in calm mode nothing goes to the maker of a network voice.
    const original = (then) => S.speak({ text: spoken, raw: true, lang: s.lang, rate: rateNow(), need: true, local: calm() }, {
      force: true, interrupt: true,
      onWord: (ci) => { if (g === gen) markWord(s, spoken, ci); },
      onEnd: () => { if (g === gen) { s.words.forEach((w) => w.classList.remove('now')); then(); } }
    });
    const translated = (text, then) => {
      $('second').classList.add('now');
      S.speak({ text, raw: true, lang: voice2 || to, rate: rateNow(), need: true, local: calm() }, { force: true, interrupt: true, onEnd: () => { if (g === gen) then(); } });
    };
    fillSecond(i);
    if (to && sents[i + 1]) translate(sents[i + 1]);   // the next sentence is made ready while this one is read
    if (mode === 'first') { original(next); return; }
    const tr = translate(s);
    if (mode === 'second') { tr.then((text) => { if (g !== gen) return; if (text && voice2) translated(text, next); else original(next); }); return; }
    original(() => tr.then((text) => { if (g !== gen) return; if (text && voice2) translated(text, next); else next(); }));
  };
  const update = () => {
    // The name of the button says what it does next: Play or Pause.
    face($('play'), playing ? 'pause' : 'play', t(playing ? 'pause' : 'play'));
  };
  const stop = () => { gen++; playing = false; S.stop(); update(); };
  const play = () => { if (!sents.length) return; status(''); playing = true; update(); show(at); say(at); };
  // Go to a sentence and read it. Reading goes on from there only while Play is on.
  const go = (i, scroll) => { if (!sents.length) return; at = Math.max(0, Math.min(sents.length - 1, i)); status(''); show(at, scroll); say(at); };

  // ----- voices: is there one for the language of the text? -----
  const checkVoice = async () => {
    const first = sents.find((s) => s.lang) || sents[0], want = base(first && first.lang);
    if (!want || want === 'en' || (AK.tr && AK.tr.active && AK.tr.active())) return;
    let list = [];
    try {
      if (S.backend === 'bg') list = ((await AK.send({ t: 'voices' })) || []).map((v) => ({ lang: v.lang, remote: !!v.remote }));
      else if (window.speechSynthesis) list = window.speechSynthesis.getVoices().map((v) => ({ lang: v.lang, remote: v.localService === false }));
    } catch (e) { list = []; }
    const ok = list.some((v) => base(v.lang) === want && (!v.remote || (AK.settings.networkVoices && !calm())));
    if (!ok) status(t('novoice', { lang: langName(want) }));
  };

  // ----- the controls -----
  const labels = () => {
    ui = pickUi();
    document.documentElement.lang = ui;
    document.title = (data && data.title && !data.incognito ? data.title + ' - ' : '') + t('title');
    face($('back'), 'back', t('back')); face($('again'), 'again', t('again')); face($('next'), 'next', t('next'));
    update();
    $('bar').setAttribute('aria-label', t('controls'));
    $('speed-label').textContent = t('speed'); $('size-label').textContent = t('size'); $('mask-label').textContent = t('mask');
    $('pictures-label').textContent = t('pictures'); $('calm-label').textContent = t('calm');
    $('second-label').textContent = t('secondLabel'); $('say-label').textContent = t('sayLabel');
    const langSel = $('second-lang'), saySel = $('second-say');
    langSel.textContent = ''; saySel.textContent = '';
    langSel.append(new Option(t('secondOff'), ''));
    if (TR) for (const c of Object.keys(TR.LANGS).sort((x, y) => langName(x).localeCompare(langName(y)))) langSel.append(new Option(langName(c), c));
    for (const m of [['both', 'sayBoth'], ['first', 'sayFirst'], ['second', 'saySecond']]) saySel.append(new Option(t(m[1]), m[0]));
    const hold = $('hold');
    hold.textContent = t('hold');
    hold.append(h('span', { className: 'fill' }));
    $('from').textContent = data && data.site ? t('from', { site: data.site }) + (data.cut ? ' ' + t('cut') : '') : '';
  };
  const apply = () => {
    const st = AK.settings;
    document.body.classList.toggle('calm', calm());
    document.body.classList.toggle('mask', calm() || !!st.readMask);
    document.documentElement.style.setProperty('--read-size', String(AK.clamp(+st.readSize || 1.2, 1, 2.4)));
    $('speed').value = String(AK.clamp(+st.readRate || 1, 0.5, 2)); $('size').value = String(AK.clamp(+st.readSize || 1.2, 1, 2.4));
    $('mask').checked = !!st.readMask; $('pictures').checked = !!st.readPictures; $('calm').checked = calm();
    $('hold').hidden = !calm();
    $('second-lang').value = second(); $('second-say').value = sayMode();
    $('second-say').parentNode.hidden = !second();
    $('listen').hidden = calm() || !st.readListen;
    if ($('listen').hidden) stopHearing();
    faceListen();
  };
  // Leaving calm mode takes a grown-up: the button has to be held for three seconds.
  const holdToLeave = () => {
    const btn = $('hold');
    let timer = 0, tick = 0, start = 0;
    const fill = () => btn.querySelector('.fill');
    const cancel = () => { clearTimeout(timer); clearInterval(tick); timer = 0; const f = fill(); if (f) f.style.width = '0'; };
    const begin = () => {
      if (timer) return;
      start = Date.now();
      tick = setInterval(() => { const f = fill(); if (f) f.style.width = Math.min(100, ((Date.now() - start) / 3000) * 100) + '%'; }, 100);
      timer = setTimeout(() => { cancel(); stop(); AK.saveSetting('readCalm', false); }, 3000);
    };
    btn.addEventListener('pointerdown', begin);
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) btn.addEventListener(ev, cancel);
    btn.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) begin(); if (e.key === 'Enter' || e.key === ' ') e.preventDefault(); });
    btn.addEventListener('keyup', cancel);
    btn.addEventListener('click', (e) => e.preventDefault());
  };
  // ----- spoken commands: Play, Pause, Next, Back, Again. Recognized on this device only (dictate/listen.js), never in calm mode. -----
  // A command counts only when it is the whole phrase that was heard. With loudspeakers the microphone also hears the
  // reading voice, and a read sentence is longer than one command word, so it rarely acts as a command.
  const CMD = { en: { play: ['play', 'read', 'start', 'go'], pause: ['pause', 'stop', 'wait'], next: ['next', 'forward'], back: ['back', 'previous'], again: ['again', 'repeat'] },
    hi: { play: ['चलाओ', 'शुरू'], pause: ['रोको', 'रुको', 'रुकें', 'बस'], next: ['अगला'], back: ['पिछला'], again: ['दोबारा', 'फिर'] } };
  const KEYS = ['play', 'pause', 'next', 'back', 'again'];
  const HEAR_MS = 600000;   // listening ends ten minutes after the last command
  const norm = (x) => String(x || '').normalize('NFC').toLowerCase().replace(/\u0901/g, '\u0902').replace(/[.,!?;:'"\u0964\u0965\u200b-\u200d]/g, ' ').replace(/\s+/g, ' ').trim();
  const commandFor = (heard) => {
    const said = norm(heard);
    if (!said) return '';
    for (const k of KEYS) if ([t(k)].concat((CMD[ui] && CMD[ui][k]) || []).map(norm).indexOf(said) >= 0) return k;
    return '';
  };
  const act = (c) => { if (c === 'play') { if (!playing) play(); } else if (c === 'pause') { if (playing) stop(); } else if (c === 'next') go(at + 1); else if (c === 'back') go(at - 1); else if (c === 'again') go(at); };
  let hearing = false, hearAsk = '', hearSince = 0, hearBegan = 0, hearQuick = 0;
  const hearLang = () => (ui === 'en' ? (/^en-/i.test(navigator.language || '') ? navigator.language : 'en-US') : AK.listen.tag(ui));
  const faceListen = () => { const b = $('listen'); b.textContent = t(hearing ? 'listenStop' : 'listen'); b.classList.toggle('on', hearing); };
  const stopHearing = (text) => { if (!hearing) return; hearing = false; AK.listen.stop(); faceListen(); if (text != null) status(text); };
  const startHearing = async (ev, again) => {
    const A = AK.listen, lang = hearLang();
    const r = await A.start({ lang, interim: false, idleMs: HEAR_MS, onText: (fin) => { const c = commandFor(fin); if (c) { hearSince = Date.now(); act(c); } },
      onEnd: (why) => {
        // A browser ends recognition by itself after a pause. While the button is on, listening goes on,
        // unless recognition keeps ending at once, which means that it does not work here.
        hearQuick = Date.now() - hearBegan < 1000 ? hearQuick + 1 : 0;
        if (hearing && why === 'end' && !document.hidden && hearQuick < 3 && Date.now() - hearSince < HEAR_MS) { startHearing(null, true); return; }
        hearing = false; faceListen(); status(t(why === 'end' || why === 'idle' ? 'listenIdle' : 'listenNo'));
      } });
    hearBegan = Date.now();
    if (r.ok) { if (!again) { hearing = true; hearSince = Date.now(); hearQuick = 0; hearAsk = ''; faceListen(); status(t('listeningSay', { words: KEYS.map((k) => t(k)).join(', ') })); } return; }
    hearing = false; faceListen();
    if (r.why === 'downloadable') {
      // The first press says what would be downloaded. Only a second press lets the browser download it.
      if (hearAsk === lang && ev && ev.isTrusted) { hearAsk = ''; status(t('listenGetting')); if (await A.install(lang, ev)) { await startHearing(ev); return; } status(t('listenNo')); }
      else { hearAsk = lang; status(t('listenGet')); }
      return;
    }
    status(t(r.why === 'downloading' ? 'listenGetting' : 'listenNo'));
  };
  const wire = () => {
    $('listen').addEventListener('click', (e) => { if (hearing) stopHearing(t('listenIdle')); else startHearing(e); });
    $('play').addEventListener('click', () => (playing ? stop() : play()));
    $('again').addEventListener('click', () => go(at));
    $('next').addEventListener('click', () => go(at + 1));
    $('back').addEventListener('click', () => go(at - 1));
    $('speed').addEventListener('input', () => AK.saveSetting('readRate', parseFloat($('speed').value) || 1));
    $('size').addEventListener('input', () => AK.saveSetting('readSize', parseFloat($('size').value) || 1.2));
    $('mask').addEventListener('change', () => AK.saveSetting('readMask', $('mask').checked));
    $('pictures').addEventListener('change', () => AK.saveSetting('readPictures', $('pictures').checked));
    $('calm').addEventListener('change', () => AK.saveSetting('readCalm', $('calm').checked));
    // Choosing a language is the click that the browser wants before it starts a translator for a new pair of languages.
    $('second-lang').addEventListener('change', () => { status(''); AK.saveSetting('readSecond', $('second-lang').value); });
    $('second-say').addEventListener('change', () => AK.saveSetting('readSay', $('second-say').value));
    holdToLeave();
    let tabbed = false;
    document.addEventListener('keydown', (e) => {
      tabbed = e.key === 'Tab';
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const on = e.target && e.target.closest && e.target.closest('button, input, select, textarea, a');
      if (e.key === ' ' && !on) { e.preventDefault(); if (playing) stop(); else play(); }
      else if ((e.key === 'ArrowRight' || e.key === 'ArrowDown') && !(on && on.type === 'range')) { e.preventDefault(); go(at + 1); }
      else if ((e.key === 'ArrowLeft' || e.key === 'ArrowUp') && !(on && on.type === 'range')) { e.preventDefault(); go(at - 1); }
      else if (e.key === 'Home' && !on) { e.preventDefault(); go(0); }
    });
    // A control that was reached with Tab says its name, for people who use Anuvak as their screen reader.
    document.addEventListener('focusin', (e) => {
      if (!tabbed || !AK.settings.enabled || playing) return;
      const el = e.target, name = el && (el.getAttribute('aria-label') || (el.labels && el.labels[0] && el.labels[0].textContent) || el.textContent || '');
      if (name && name.trim()) S.speak({ text: name.trim(), raw: true }, { interrupt: true });
    });
    window.addEventListener('pagehide', () => { gen++; S.stop(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && playing) stop(); if (document.hidden) stopHearing(t('listenIdle')); });
    AK.on('settings', (diff) => {
      if ('readLang' in diff) { stopHearing(); labels(); }
      if ('readPictures' in diff || 'readLang' in diff) { const was = at; stop(); render(); at = Math.min(was, Math.max(0, sents.length - 1)); show(at, false); }
      apply();
      if ('readCalm' in diff) { stop(); show(at); }
      if ('readSecond' in diff || 'readSay' in diff) { told = ''; stop(); checkSecond(); fillSecond(at); }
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
    const id = new URLSearchParams(location.search).get('id');
    try { data = id ? await AK.send({ t: 'readGet', id }) : null; } catch (e) { data = null; }
    labels();
    wire();
    apply();
    if (!data || !Array.isArray(data.blocks)) { status(t('gone')); $('bar').hidden = true; $('more').hidden = true; return; }
    render();
    if (!sents.length) { status(t('empty')); return; }
    show(0, false);
    AK.readView = { sents, state: () => ({ at, playing, ui, calm: calm(), count: sents.length, hearing, second: second(), mode: sayMode(), voice2, shown: $('second').hidden ? null : $('second').textContent }), commandFor, mark: (i, ci) => markWord(sents[i], S.process(sents[i].text) || sents[i].text, ci) };   // for the tests
    await checkVoice();
    await checkSecond();
    fillSecond(at);
  };
  start();
})();
