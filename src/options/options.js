// Anuvak options page: every setting, plus a keyboard reference generated from the live command table.
(() => {
  'use strict';
  const AK = globalThis.__anuvak;
  const api = AK.api, h = AK.h;
  const GROUPS = [
    ['Speech', [
      ['voice', 'Voice', 'voice'],
      ['networkVoices', 'Let Anuvak pick network voices by itself. A network voice sends the text to its maker', 'check'],
      ['rate', 'Rate', 'range', 0.5, 4, 0.1],
      ['pitch', 'Pitch', 'range', 0, 2, 0.1],
      ['volume', 'Volume', 'range', 0, 1, 0.1],
      ['punctuation', 'Punctuation level', 'select', [['none', 'None'], ['some', 'Some'], ['most', 'Most'], ['all', 'All']]],
      ['typingEcho', 'Speak while typing', 'select', [['none', 'Nothing'], ['characters', 'Characters'], ['words', 'Words'], ['both', 'Characters and words']]],
      ['capPitch', 'Raise the pitch for capital letters', 'check'],
      ['sayCap', 'Say cap before capital letters', 'check'],
      ['autoLanguage', 'Switch voice to match the language of the text', 'check']
    ]],
    ['Reading', [
      ['autoSayAll', 'Start reading when a page loads', 'check'],
      ['pdfReader', 'Open PDF files in the Anuvak PDF reader', 'check'],
      ['autoFocusMode', 'Switch to focus mode automatically on edit fields and widgets', 'check'],
      ['singleLetterNav', 'Single letter navigation in browse mode', 'check'],
      ['earcons', 'Play sounds for mode changes and edges', 'check'],
      ['roleSounds', 'Also play a short sound for headings and links', 'check'],
      ['mouseTracking', 'Speak the text under the mouse', 'check'],
      ['maxLineLength', 'Longest line, in characters', 'number', 20, 400],
      ['linesPerPage', 'Lines moved by Page Up and Page Down', 'number', 5, 200]
    ]],
    ['Display', [
      ['highlight', 'Highlight the line being read', 'check'],
      ['speechViewer', 'Show spoken text on screen (speech viewer)', 'check'],
      ['elementInfo', 'Show the role, name and states of the current element in the speech viewer', 'check'],
      ['brailleViewer', 'Show the current line in braille on screen (braille viewer)', 'check']
    ]],
    ['Touch', [
      ['touchBar', 'On-screen touch controls', 'select', [['auto', 'Automatic, on phones and tablets'], ['on', 'Always show'], ['off', 'Never show']]],
      ['tapToHear', 'Tap to hear. A tap reads the item and a double tap activates it. Needs the touch controls', 'check']
    ]],
    ['Reading view', [
      ['readCalm', 'Calm mode for young children: three big buttons, one piece of text at a time, a slower voice, voices of this device only', 'check'],
      ['readLang', 'Language of the buttons and messages', 'select', [['auto', 'The language of the browser'], ['en', 'English'], ['hi', 'Hindi (हिन्दी)'], ['gu', 'Gujarati (ગુજરાતી)']]],
      ['readMask', 'Dim everything but the sentence that is read', 'check'],
      ['readPictures', 'Show pictures. They are loaded from the website again', 'check'],
      ['readSize', 'Text size', 'range', 1, 2.4, 0.1],
      ['readRate', 'Speed', 'range', 0.5, 2, 0.1],
      ['readSecond', 'Second language: each sentence is also shown and spoken in this language, translated on this device', 'select', [['', 'Off']].concat(Object.keys((globalThis.__anuvak.tr || {}).LANGS || {}).map((c) => [c, globalThis.__anuvak.tr.LANGS[c]]).sort((x, y) => x[1].localeCompare(y[1])))],
      ['readSay', 'With a second language, speak', 'select', [['both', 'Both, one after the other'], ['first', 'Only the text as written'], ['second', 'Only the translation']]],
      ['readListen', 'Spoken commands: a button that listens for Play, Pause, Next, Back and Again. On this device only', 'check']
    ]],
    ['Dictation', [
      ['dictate', 'Dictation: speak instead of typing. A window of Anuvak listens, on this device only, and puts the text into the field you were in', 'check'],
      ['dictateLang', 'Language you speak', 'select', [['auto', 'The language of the browser'], ['en-US', 'English (United States)'], ['en-GB', 'English (United Kingdom)'], ['en-IN', 'English (India)'], ['hi-IN', 'Hindi (हिन्दी)'], ['gu-IN', 'Gujarati (ગુજરાતી)'], ['es-ES', 'Spanish (Spain)'], ['es-MX', 'Spanish (Mexico)'], ['de-DE', 'German'], ['fr-FR', 'French'], ['it-IT', 'Italian'], ['pt-BR', 'Portuguese (Brazil)'], ['ja-JP', 'Japanese'], ['ko-KR', 'Korean'], ['zh-CN', 'Chinese (simplified)'], ['zh-TW', 'Chinese (traditional)'], ['pl-PL', 'Polish'], ['ru-RU', 'Russian'], ['tr-TR', 'Turkish'], ['id-ID', 'Indonesian'], ['th-TH', 'Thai'], ['vi-VN', 'Vietnamese']]]
    ]],
    ['Keyboard', [
      ['chord', 'Extra screen reader modifier, besides Insert', 'select', [['ctrlalt', 'Control+Alt (Control+Option on a Mac)'], ['altshift', 'Alt+Shift'], ['capslock', 'Caps Lock (Windows and Linux only)'], ['none', 'None, Insert only']]]
    ]]
  ];

  // What a setting means for privacy and security, from src/settings-info.js, as a note under its control.
  const INFO = globalThis.__anuvakInfo || {};
  const note = (key) => {
    const i = INFO[key];
    if (!i) return null;
    return h('p', { className: 'muted implication', id: 'imp-' + key, text: i[1] === 0 ? 'Privacy and security: no effect.' : (i[1] === 2 ? 'Decide with care. ' : '') + 'Privacy: ' + i[2] + ' Security: ' + i[3] });
  };
  const control = (def) => {
    const el = bare(def), field = el.querySelector('input, select');
    if (field && INFO[def[0]]) field.setAttribute('aria-describedby', 'imp-' + def[0]);
    return h('div', { className: 'setting' }, el, def[0] === 'voice' ? h('p', { id: 'voice-now', className: 'muted' }) : null, note(def[0]));
  };
  const bare = (def) => {
    const [key, label, type] = def, id = 'opt-' + key, st = AK.settings;
    const save = (v) => AK.saveSetting(key, v);
    if (type === 'check') {
      const box = h('input', { type: 'checkbox', id, checked: !!st[key], onchange: () => save(box.checked) });
      return h('label', { className: 'check', for: id }, box, h('span', { text: label }));
    }
    let input;
    if (type === 'range') {
      const out = h('output', { text: Math.round(st[key] * 100) + '%' });
      input = h('input', { type: 'range', id, min: def[3], max: def[4], step: def[5], value: st[key],
        oninput: () => { const v = parseFloat(input.value); out.textContent = Math.round(v * 100) + '%'; save(v); } });
      return h('div', {}, h('label', { for: id }, label + ' ', out), input);
    }
    if (type === 'text') {
      input = h('input', { type: 'text', id, value: st[key] || '', onchange: () => save(input.value.trim()) });
      input.spellcheck = false;
      return h('div', {}, h('label', { for: id, text: label }), input);
    }
    if (type === 'number') {
      input = h('input', { type: 'number', id, min: def[3], max: def[4], value: st[key],
        onchange: () => save(AK.clamp(parseInt(input.value, 10) || AK.defaults[key], def[3], def[4])) });
    } else {
      input = h('select', { id, onchange: () => save(input.value) });
      if (type === 'voice') fillVoices(input);
      else { for (const [v, t] of def[3]) input.appendChild(new Option(t, v)); input.value = st[key]; }
    }
    return h('div', {}, h('label', { for: id, text: label }), input);
  };
  // Says in plain words whether the text that is spoken now stays on this device.
  let voiceList = [];
  const voiceNote = async () => {
    const out = document.getElementById('voice-now');
    if (!out) return;
    let info = null;
    try { info = await api.runtime.sendMessage({ t: 'voiceInfo' }); } catch (e) { info = null; }
    const st = AK.settings, chosen = st.voice ? voiceList.find((v) => v.name === st.voice) : null;
    const remoteMine = voiceList.filter((v) => v.remote).length;
    let text = '';
    if (chosen && chosen.remote) text = 'Now: the voice you chose is a network voice. Everything Anuvak speaks is sent to the maker of that voice.';
    else if (chosen) text = 'Now: the voice you chose speaks on this device. Nothing that is spoken leaves it.';
    else if (info && info.engine === 'pico') text = 'Now: the built-in voice of Anuvak speaks, on this device.' + (info.tts && !info.allow && info.remoteAny ? ' The browser has no voice of this device for your language, and network voices are not allowed.' : '');
    else if (!remoteMine) text = 'Now: the browser chooses the voice, and every voice it offers speaks on this device.';
    else if (st.networkVoices) text = 'Now: the browser chooses the voice, and it may choose a network voice, which sends the text to its maker.';
    else text = 'Now: the browser chooses among the voices of this device. Network voices are listed but not used unless you choose one by name.';
    out.textContent = text;
    // The line becomes a status that is announced only after its first text, so that opening the page stays quiet.
    if (!out.hasAttribute('role')) setTimeout(() => out.setAttribute('role', 'status'), 400);
  };
  AK.on('settings', (d) => { if ('voice' in d || 'networkVoices' in d) voiceNote(); });
  const fillVoices = async (sel) => {
    sel.appendChild(new Option('Browser default', ''));
    let list = (await AK.send({ t: 'voices' })) || [];
    // Firefox and Safari list their voices in the page. The built-in voice comes from the background.
    if (!list.some((v) => !v.builtin) && window.speechSynthesis) {
      const get = () => window.speechSynthesis.getVoices().map((v) => ({ name: v.name, lang: v.lang, remote: v.localService === false }));
      let own = get();
      if (!own.length) { await new Promise((res) => { window.speechSynthesis.onvoiceschanged = res; setTimeout(res, 800); }); own = get(); }
      list = list.concat(own);
    }
    for (const v of list) sel.appendChild(new Option((v.label || v.name) + (v.lang ? ' (' + v.lang + ')' : '') + (v.remote ? ', network voice' : ''), v.name));
    sel.value = AK.settings.voice || '';
    voiceList = list;
    voiceNote();
  };

  // ----- translation -----
  const translationCard = () => {
    const T = AK.tr, st = AK.settings;
    const card = h('section', { className: 'card', id: 'translation' }, h('h2', { text: 'Translation', css: 'margin-top: 0;' }));
    if (!T || !T.has()) {
      card.appendChild(h('p', { id: 'tr-none', text: 'This browser has no translator that Anuvak may use. Translate the page with the Translate command of the browser, and Anuvak reads the result with a voice of that language. Chrome and Edge on a computer can translate inside Anuvak.' }));
      return card;
    }
    const status = h('p', { id: 'tr-status', role: 'status', className: 'muted' });
    const sel = h('select', { id: 'opt-speakIn' });
    sel.appendChild(new Option('Off. Speak the text as it is written', ''));
    for (const c of Object.keys(T.LANGS).sort((a, b) => T.LANGS[a].localeCompare(T.LANGS[b]))) sel.appendChild(new Option(T.LANGS[c], c));
    sel.value = st.speakIn || '';
    const say = (t) => { status.textContent = t; };
    // fromChoice: the user just chose the language, which is the moment the browser lets a page fetch a translation pack
    const check = async (fromChoice) => {
      const to = sel.value;
      if (!to) { say('Translation is off.'); return; }
      const name = T.LANGS[to], from = to === 'en' ? 'es' : 'en';
      if (!(await T.voice(to))) { say('No ' + name + ' voice is installed on this device, so Anuvak cannot speak ' + name + '. Add a ' + name + ' voice in the speech settings of your system, then choose the language again.'); return; }
      const state = await T.availability(from, to);
      if (state === 'unavailable') { say('This browser cannot translate into ' + name + ' on this device.'); return; }
      if (state === 'no answer') { say('The translator of this browser did not answer, so Anuvak cannot translate here.'); return; }
      if (!fromChoice && state !== 'available') { say(name + ' is chosen. The browser prepares the translation pack the first time it is used.'); return; }
      say('Preparing ' + name + '. The browser may download a translation pack the first time.');
      T.onProgress = (a, b, part) => { if (b === to && part < 1) say('Getting the ' + name + ' translation pack: ' + Math.round(part * 100) + ' percent.'); };
      try {
        await T.within(T.prepare(from, to), 180000);
        say(name + ' is ready. Anuvak now speaks every page in ' + name + '. Press Test the voice to hear it.');
      } catch (e) {
        say(e && e.why === 'gesture' ? name + ' is chosen. The browser prepares it at the first key press on a page.'
          : e && e.why === 'slow' ? 'The browser has not finished preparing ' + name + '. It may still be downloading. Choose the language again in a few minutes.'
            : 'The browser could not prepare ' + name + '. Try again later.');
      }
    };
    sel.onchange = () => { if (sel.value) AK.saveSetting('speakInLast', sel.value); AK.saveSetting('speakIn', sel.value); check(true); };
    card.appendChild(h('div', { className: 'grid' }, h('div', {}, h('label', { for: 'opt-speakIn', text: 'Speak everything in this language' }), sel)));
    card.appendChild(h('p', { className: 'muted', text: 'Anuvak translates what it reads into this language and speaks it with a voice of that language, whatever language the page is written in. The translator of the browser does the work on this device, so the text is not sent anywhere. The Screen reader key with Shift and T turns translation on and off.' }));
    card.appendChild(status);
    card.appendChild(note('speakIn'));
    (async () => { for (const o of Array.from(sel.options)) { if (o.value && !(await T.voice(o.value))) o.textContent = T.LANGS[o.value] + ' (no voice installed)'; } })();
    check(false);
    return card;
  };

  // AI help: off, on this computer only, or with the person's own key for an AI service.
  const aiCard = () => {
    const st = AK.settings;
    const card = h('section', { className: 'card', id: 'ai' }, h('h2', { text: 'AI help', css: 'margin-top: 0;' }));
    const bg = async (msg) => { try { return await api.runtime.sendMessage(Object.assign({ t: 'ai' }, msg)); } catch (e) { return null; } };
    const mode = h('select', { id: 'opt-ai' });
    mode.appendChild(new Option('Off', 'off'));
    mode.appendChild(new Option('On this computer only. Nothing leaves this computer', 'device'));
    const keyOption = new Option('With my own key for an AI service. What I ask about is sent to that service', 'key');
    card.appendChild(h('div', { className: 'grid' }, h('div', {}, h('label', { for: 'opt-ai', text: 'AI help' }), mode)));
    card.appendChild(h('p', { className: 'muted', text: 'Anuvak can describe the picture at the cursor and sum up a page. It does this only when you press the command, never by itself. Describe the picture: Screen reader key+Shift+I. With no picture at the cursor it describes what is on the screen. Sum up the page or the selected text: Screen reader key+Shift+Y. Say the last answer again: Screen reader key+Shift+L. Press a command again to stop it. AI answers can be wrong, so do not rely on them for anything important.' }));

    // ----- on this computer -----
    const dStatus = h('p', { id: 'ai-status', role: 'status' });
    const getBtn = h('button', { type: 'button', id: 'ai-get', text: 'Get the AI model', hidden: true });
    const deviceBox = h('div', { id: 'ai-device', hidden: true }, dStatus, h('p', {}, getBtn),
      h('p', { className: 'muted', text: 'The model is the one built into the browser and runs on this computer. The picture and the text stay on this computer, and Anuvak makes no network request for this. The browser itself downloads the model once from its maker, which is several gigabytes. The browser asks for at least 22 gigabytes of free disk space and either a graphics card with more than 4 gigabytes of memory or 16 gigabytes of memory with four processor cores. The model reads and writes English, Spanish, Japanese, German and French. With a speech language chosen under Translation, Anuvak translates the answer on this computer.' }));
    const Model = () => globalThis.__anuvakModel || globalThis.LanguageModel || null;
    const dSay = (t) => { dStatus.textContent = t; };
    const checkDevice = async () => {
      getBtn.hidden = true;
      const p = await bg({ op: 'probe' });
      if (!p || !p.has) { dSay('This browser has no built-in AI that Anuvak can use. Chrome on a computer has one.'); return; }
      if (p.text === 'available') { dSay('The AI model is ready on this computer.' + (p.image === 'available' ? '' : ' It can sum up pages. It cannot look at pictures on this computer.')); return; }
      if (p.text === 'downloadable') { dSay('This computer can run the AI model, but the model is not here yet. Choose Get the AI model. The download is several gigabytes and happens once.'); getBtn.hidden = !Model(); return; }
      if (p.text === 'downloading') { dSay('The browser is downloading the AI model. This can take a while. Choose Get the AI model to follow the download.'); getBtn.hidden = !Model(); return; }
      if (p.text === 'silent') { dSay('The built-in AI of the browser did not answer. Close and open the browser, then look here again.'); return; }
      dSay('This computer cannot run the built-in AI of the browser. See the requirements below.');
    };
    getBtn.onclick = async () => {
      const M = Model();
      if (!M) return;
      getBtn.disabled = true;
      dSay('Asking the browser for the AI model.');
      const monitor = (m) => { m.addEventListener('downloadprogress', (e) => dSay('Getting the AI model: ' + Math.round((e.loaded || 0) * 100) + ' percent.')); };
      const out = [{ type: 'text', languages: ['en'] }];
      try {
        let session = null;
        try { session = await M.create({ expectedInputs: [{ type: 'text', languages: ['en'] }, { type: 'image' }], expectedOutputs: out, monitor }); }
        catch (e) {
          if (!e || e.name !== 'NotSupportedError') throw e;
          session = await M.create({ expectedInputs: [{ type: 'text', languages: ['en'] }], expectedOutputs: out, monitor });
        }
        try { session.destroy(); } catch (e) { /* nothing to close */ }
        await checkDevice();
      } catch (e) { dSay('The browser could not get the AI model. ' + ((e && e.message) || '') + ' Try again later.'); }
      getBtn.disabled = false;
    };

    // ----- with my own key -----
    const kStatus = h('p', { id: 'ai-key-status', role: 'status' });
    const kSay = (t) => { kStatus.textContent = t; };
    const provider = h('select', { id: 'opt-aiProvider' });
    for (const [v, t] of [['openai', 'OpenAI'], ['anthropic', 'Claude (Anthropic)'], ['gemini', 'Google Gemini'], ['custom', 'Another server that uses the OpenAI format, for example a model on this computer']]) provider.appendChild(new Option(t, v));
    provider.value = st.aiProvider || 'openai';
    const endpoint = h('input', { type: 'url', id: 'opt-aiEndpoint', value: st.aiEndpoint || '', placeholder: 'http://localhost:11434/v1', autocomplete: 'off', spellcheck: false });
    const endpointRow = h('div', { id: 'ai-endpoint-row' }, h('label', { for: 'opt-aiEndpoint', text: 'Address of the server. It must start with https, or with http for a server on this computer' }), endpoint);
    const key = h('input', { type: 'password', id: 'ai-key', autocomplete: 'off', spellcheck: false });
    // Limits on requests to the service, so that a mistake or an attack cannot run up a bill. 0 means no limit.
    const perMinute = h('input', { type: 'number', id: 'opt-aiLimitMinute', min: '0', max: '120', step: '1', value: String(Number.isFinite(+st.aiLimitMinute) ? +st.aiLimitMinute : 6) });
    const perSession = h('input', { type: 'number', id: 'opt-aiLimitSession', min: '0', max: '5000', step: '1', value: String(Number.isFinite(+st.aiLimitSession) ? +st.aiLimitSession : 60) });
    const saveLimit = (name, box) => () => { const n = Math.max(0, Math.floor(+box.value || 0)); box.value = String(n); AK.saveSetting(name, n); };
    perMinute.onchange = saveLimit('aiLimitMinute', perMinute);
    perSession.onchange = saveLimit('aiLimitSession', perSession);
    const model = h('select', { id: 'opt-aiModel' });
    const modelName = h('input', { type: 'text', id: 'ai-model-name', value: st.aiModel || '', autocomplete: 'off', spellcheck: false });
    const fillModels = (list) => {
      model.textContent = '';
      model.appendChild(new Option(list.length ? 'Choose a model' : 'Press List the models first, or type the name below', ''));
      const all = list.slice();
      if (st.aiModel && all.indexOf(st.aiModel) < 0) all.unshift(st.aiModel);
      for (const m of all) model.appendChild(new Option(m, m));
      model.value = st.aiModel || '';
    };
    fillModels([]);
    const askBox = h('input', { type: 'checkbox', id: 'opt-aiAsk', checked: st.aiAsk !== false });
    const redactBox = h('input', { type: 'checkbox', id: 'opt-aiRedact', checked: st.aiRedact !== false });
    const saveBtn = h('button', { type: 'button', id: 'ai-save', text: 'Save the key' });
    const forgetBtn = h('button', { type: 'button', id: 'ai-forget', text: 'Forget the key' });
    const listBtn = h('button', { type: 'button', id: 'ai-models', text: 'Check the key and list the models' });
    // Firefox asks the person itself before an add-on may send the content of a page away. The button opens that question.
    const allowBtn = h('button', { type: 'button', id: 'ai-allow', text: 'Allow sending in Firefox', hidden: true });
    allowBtn.onclick = async () => {
      try { await api.permissions.request({ data_collection: ['websiteContent'] }); } catch (e) { /* the browser has no such question */ }
      keyState();
    };
    const WHYKEY = { auth: 'The service did not accept the key.', quota: 'The service says the limit of the key is reached.', network: 'The service could not be reached.', nokey: 'Save a key first.', endpoint: 'The address of the server is missing or not allowed. Use https, or http for a server on this computer.', refused: 'The service turned the request down.', denied: 'Only this options page may change the key.' };
    const keyState = async () => {
      const p = await bg({ op: 'probe' });
      endpointRow.hidden = provider.value !== 'custom';
      if (!p || !p.cloud) { kSay('This copy of Anuvak has no support for your own key.'); return; }
      kSay((p.hasKey ? 'A key for ' + p.name + ' is kept in the memory of the browser until the browser closes.' : provider.value === 'custom' ? 'No key is saved. A server on this computer usually needs none.' : 'No key is saved for ' + p.name + '.') +
        (st.aiModel ? ' Model: ' + st.aiModel + '.' : ' No model is chosen yet.') +
        (p.consent === 'no' ? ' Firefox has not been allowed to send what you ask about yet. Choose Allow sending in Firefox.' : ''));
      allowBtn.hidden = p.consent !== 'no';
    };
    provider.onchange = async () => { AK.saveSetting('aiProvider', provider.value); AK.saveSetting('aiModel', ''); modelName.value = ''; fillModels([]); await keyState(); };
    endpoint.onchange = () => { AK.saveSetting('aiEndpoint', endpoint.value.trim()); keyState(); };
    model.onchange = () => { AK.saveSetting('aiModel', model.value); modelName.value = model.value; keyState(); };
    modelName.onchange = () => { AK.saveSetting('aiModel', modelName.value.trim()); fillModels(Array.from(model.options).map((o) => o.value).filter(Boolean)); keyState(); };
    askBox.onchange = () => AK.saveSetting('aiAsk', askBox.checked);
    redactBox.onchange = () => AK.saveSetting('aiRedact', redactBox.checked);
    saveBtn.onclick = async () => {
      const value = key.value.trim();
      if (!value) { kSay('Type or paste the key first.'); return; }
      const r = await bg({ op: 'keySet', provider: provider.value, key: value });
      key.value = '';
      if (!r || !r.ok) { kSay('The key was not saved. ' + ((r && WHYKEY[r.why]) || '')); return; }
      await keyState();
    };
    forgetBtn.onclick = async () => { await bg({ op: 'keyClear' }); key.value = ''; await keyState(); };
    listBtn.onclick = async () => {
      kSay('Asking the service for its models.');
      const r = await bg({ op: 'keyModels' });
      if (!r || !r.ok) { kSay(((r && WHYKEY[r.why]) || 'The service gave no list of models.') + (r && r.detail ? ' It said: ' + String(r.detail).slice(0, 200) : '')); return; }
      fillModels(r.models || []);
      kSay('The key works. ' + (r.models || []).length + ' models. Choose one that can read pictures if you want pictures described.');
    };
    const keyBox = h('div', { id: 'ai-keybox', hidden: true },
      h('div', { className: 'grid' },
        h('div', {}, h('label', { for: 'opt-aiProvider', text: 'AI service' }), provider),
        endpointRow,
        h('div', {}, h('label', { for: 'ai-key', text: 'Your key for that service. It is never shown again after you save it' }), key),
        h('div', {}, h('label', { for: 'opt-aiLimitMinute', text: 'Most requests to the service in one minute (0 for no limit)' }), perMinute),
        h('div', {}, h('label', { for: 'opt-aiLimitSession', text: 'Most requests until the browser closes (0 for no limit)' }), perSession),
        h('div', {}, h('label', { for: 'opt-aiModel', text: 'Model' }), model),
        h('div', {}, h('label', { for: 'ai-model-name', text: 'Or type the name of the model' }), modelName)),
      h('p', {}, saveBtn, ' ', forgetBtn, ' ', listBtn, ' ', allowBtn),
      h('p', { className: 'muted', id: 'ai-key-where', text: 'The key is kept in the memory of the browser only. It is never written to disk, and it is gone when the browser closes, so you paste it again after a restart. The two limits protect your account: a mistake, a held key or a hostile page cannot run up a bill.' }),
      h('p', {}, h('label', {}, askBox, ' Ask me every time before anything is sent')),
      h('div', { className: 'grid' }, control(['aiAskWhere', 'Where the question appears', 'select', [['page', 'In the page. Enter sends, Escape cancels'], ['window', 'In a window of Anuvak, which no website can reach']]])),
      h('p', {}, h('label', {}, redactBox, ' Replace email addresses and long numbers in the text of a page before it is sent')),
      h('div', { className: 'grid' }, control(['aiFixCode', 'Send pieces of code from the page with a fix question in the page report', 'check'])),
      kStatus,
      h('p', { className: 'muted', text: 'With your own key, the picture or the text you ask about leaves this computer. It goes straight from this browser to the service you chose, under your own account, and only after you press an AI command. The people who make Anuvak receive nothing. Anuvak does not send the address of the page, cookies, what you typed into form fields or your settings, and it does not use your key in private windows. The service handles what it receives under its own terms, and it may charge you for each request, so read its terms and set a spending limit there. The key is kept where web pages cannot read it. A key kept on this computer can be read by someone who can open your browser profile. Replacing email addresses and long numbers catches the common forms and not every form.' }));

    const show = () => {
      deviceBox.hidden = mode.value !== 'device';
      keyBox.hidden = mode.value !== 'key';
      if (mode.value === 'device') checkDevice();
      if (mode.value === 'key') keyState();
    };
    mode.onchange = () => { AK.saveSetting('ai', mode.value); show(); };
    card.append(deviceBox, keyBox);
    card.appendChild(h('details', { id: 'ai-implications' }, h('summary', { text: 'Privacy and security of each AI setting' }),
      h('dl', {}, ['ai', 'aiAsk', 'aiRedact', 'aiProvider', 'aiEndpoint', 'aiModel', 'aiLimitMinute', 'aiLimitSession'].flatMap((k) => [h('dt', { text: INFO[k] ? INFO[k][0] : k }), h('dd', {}, note(k))]))));
    (async () => {
      const p = await bg({ op: 'probe' });
      // A copy of Anuvak that was built without AI help says so and shows no AI settings.
      if (p && p.ok === false && p.why === 'nocloud') { card.textContent = ''; card.append(h('h2', { text: 'AI help', css: 'margin-top: 0;' }), h('p', { id: 'ai-none', text: 'AI help is not part of this copy of Anuvak. Nothing in it can send a page or a picture to an AI model.' })); return; }
      if (p && p.cloud) mode.appendChild(keyOption);
      mode.value = st.ai === 'key' && !(p && p.cloud) ? 'off' : st.ai || 'off';
      show();
    })();
    return card;
  };

  const prettyKeys = (specs) => {
    const frag = document.createDocumentFragment();
    if (!specs.trim()) { frag.append('no key'); return frag; }
    specs.split(' ').forEach((spec, i) => {
      if (i) frag.append(' or ');
      spec.split('+').forEach((part, j) => {
        if (j) frag.append('+');
        const name = /^sr$/i.test(part) ? 'Screen reader key' : part.replace(/^arrow(.+)$/, (m, d) => d[0].toUpperCase() + d.slice(1) + ' arrow').replace(/^[a-z]/, (c) => c.toUpperCase());
        frag.append(h('kbd', { text: name === ',' ? 'Comma' : name }));
      });
    });
    return frag;
  };
  // ----- custom keys -----
  const keySay = (t) => { document.getElementById('keystatus').textContent = t; };
  // Single letter commands come in pairs: the letter goes forward and Shift plus the letter goes back.
  const twinOf = (id) => (/^next_/.test(id) ? id.replace('next_', 'prev_') : /^h\d$/.test(id) ? 'p' + id : '');
  const saveKeys = async (custom, focusId) => {
    AK.saveSetting('customKeys', custom);   // also tells the key tables in this page and every open tab to rebuild
    AK.keys.bind();
    renderCommands();
    const btn = focusId && document.getElementById('key-' + focusId);
    if (btn) btn.focus();
  };
  const changeKey = (c) => {
    keySay('Press the new key for: ' + c[2] + '. Press Escape to cancel.');
    AK.keys.capture(async (spec) => {
      if (!spec) { keySay('Cancelled. Nothing was changed.'); return; }
      const custom = Object.assign({}, AK.settings.customKeys || {}), twin = twinOf(c[0]);
      const taken = AK.keys.commands.filter((x) => x !== c && x[0] !== twin && x[1].toLowerCase().split(' ').indexOf(spec) >= 0);
      custom[c[0]] = spec;
      if (twin && spec.indexOf('shift+') < 0) custom[twin] = spec.replace(/((?:meta\+)?[^+]+)$/, 'shift+$1');
      await saveKeys(custom, c[0]);
      keySay(c[2] + ' is now on ' + spec.replace(/\+/g, ' plus ').replace(/^sr\b/, 'screen reader key') + '.' + (taken.length ? ' That key was taken from: ' + taken.map((x) => x[2]).join(', ') + '.' : ''));
    });
  };
  const resetKey = async (c) => {
    const custom = Object.assign({}, AK.settings.customKeys || {}), twin = twinOf(c[0]);
    delete custom[c[0]];
    if (twin) delete custom[twin];
    await saveKeys(custom, c[0]);
    keySay(c[2] + ' is back on its usual key.');
  };
  const commandTable = (title, rows) => h('div', {},
    h('h3', { text: title }),
    h('table', {},
      h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'Command' }), h('th', { scope: 'col', text: 'Keys' }), h('th', { scope: 'col', text: 'Change' }))),
      h('tbody', {}, rows.map((c) => {
        const own = Object.prototype.hasOwnProperty.call(AK.settings.customKeys || {}, c[0]);
        return h('tr', {}, h('td', { text: c[2] }), h('td', {}, prettyKeys(c[1]), own ? h('span', { className: 'muted', text: ' (your choice)' }) : null),
          h('td', {}, h('button', { type: 'button', id: 'key-' + c[0], text: 'Change', 'aria-label': 'Change the key for ' + c[2], onclick: () => changeKey(c) }),
            own ? h('button', { type: 'button', text: 'Reset', 'aria-label': 'Reset the key for ' + c[2], css: 'margin-left: 6px;', onclick: () => resetKey(c) }) : null));
      }))));
  const renderCommands = () => {
    const cmds = AK.keys.commands, box = document.getElementById('commands');
    box.textContent = '';
    const any = Object.keys(AK.settings.customKeys || {}).length > 0;
    box.append(
      any ? h('p', {}, h('button', { type: 'button', text: 'Reset all keys to the usual ones', onclick: async () => { await saveKeys({}, ''); keySay('All keys are back to the usual ones.'); } })) : '',
      commandTable('Everywhere', cmds.filter((c) => c[3] === 'g')),
      commandTable('Browse mode', cmds.filter((c) => c[3] === 'b')),
      commandTable('Single letter navigation in browse mode (add Shift to go backward)', cmds.filter((c) => c[3] === 'q' && !/^prev_|^ph/.test(c[0])))
    );
  };

  // ----- pronunciation dictionary -----
  const dictionaryCard = () => {
    const status = h('p', { className: 'muted', role: 'status' });
    const box = h('textarea', { id: 'opt-dictionary', rows: 6, css: 'width: 100%; box-sizing: border-box; font-family: ui-monospace, Menlo, monospace;' });
    box.spellcheck = false;
    box.value = AK.settings.dictionary || '';
    const check = () => {
      const r = AK.speech.parseDictionary(box.value);
      status.textContent = r.rules.length + (r.rules.length === 1 ? ' rule' : ' rules') + (r.errors.length ? '. Not understood: ' + r.errors.join('; ') : '.');
    };
    box.addEventListener('input', check);
    box.addEventListener('change', () => { AK.saveSetting('dictionary', box.value); check(); });
    check();
    return h('section', { className: 'card' }, h('h2', { text: 'Pronunciation', css: 'margin-top: 0;' }),
      h('label', { for: 'opt-dictionary', text: 'Pronunciation rules, one per line, written as find = say' }),
      h('p', { className: 'muted', text: 'Plain text matches whole words and ignores case, for example: WCAG = wuh kag. A find written between slashes is a regular expression, for example: /(\\d+)px/ = $1 pixels. Lines that start with # are ignored.' }),
      box, status, note('dictionary'));
  };

  // ----- privacy and security: the link check, and the sites where Anuvak is paused -----
  const privacyCard = () => {
    const status = h('p', { id: 'paused-status', role: 'status', className: 'muted' });
    const list = h('ul', { id: 'paused-list' });
    const draw = () => {
      const sites = (AK.settings.pausedSites || []).slice().sort();
      list.textContent = '';
      for (const site of sites) {
        list.appendChild(h('li', {}, site + ' ', h('button', { type: 'button', text: 'Remove', 'aria-label': 'Remove ' + site + ' from the paused sites', onclick: async () => {
          await AK.saveSetting('pausedSites', (AK.settings.pausedSites || []).filter((x) => x !== site));
          draw(); status.textContent = site + ' is no longer paused.';
        } })));
      }
      if (!sites.length) list.appendChild(h('li', { text: 'No site is paused.' }));
      clear.hidden = sites.length === 0;
    };
    const clear = h('button', { type: 'button', id: 'paused-clear', text: 'Remove all paused sites', onclick: async () => { await AK.saveSetting('pausedSites', []); draw(); status.textContent = 'The list of paused sites is empty.'; } });
    AK.on('settings', (d) => { if ('pausedSites' in d) draw(); });
    // The name service: Firefox asks the person before an add-on may send content of a page away.
    const resolverStatus = h('p', { id: 'resolver-status', className: 'muted' });
    const resolverSay = async () => {
      const st = AK.settings, mode = st.linkResolver || 'off';
      if (mode === 'off') { resolverStatus.textContent = 'No name service is asked. The link check sends nothing to anyone but the linked sites.'; return; }
      if (mode === 'custom' && !/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1|\[::1\])[:/])/.test(String(st.linkResolverUrl || '').trim())) { resolverStatus.textContent = 'Enter the address of your own service. It must begin with https, or with http for a service on this computer. Until then no name service is asked.'; return; }
      let ok = true;
      try { if (globalThis.browser && api.runtime.getBrowserInfo && api.permissions) ok = await api.permissions.contains({ data_collection: ['websiteContent'] }); } catch (e) { ok = true; }
      resolverStatus.textContent = ok ? 'The link check now sends the host name of every link to the service you chose, before it asks the link.' : 'Firefox has not allowed Anuvak to send page content away, so no name service is asked. Choose the service again and answer the question of Firefox with yes.';
    };
    setTimeout(() => resolverStatus.setAttribute('role', 'status'), 1500);   // announced only when it changes later
    AK.on('settings', async (d) => {
      if (!('linkResolver' in d) && !('linkResolverUrl' in d)) return;
      if (d.linkResolver && d.linkResolver !== 'off') { try { await api.permissions.request({ data_collection: ['websiteContent'] }); } catch (e) { /* the browser has no such question */ } }
      resolverSay();
    });
    resolverSay();
    const card = h('section', { className: 'card', id: 'privacy' }, h('h2', { text: 'Privacy and security', css: 'margin-top: 0;' }),
      h('p', {}, h('a', { href: '../privacy/privacy.html', text: 'Open the privacy page' }), ': what can leave this computer right now, what is kept and where, and every setting with what it means.'),
      h('div', { className: 'grid' }, control(['linkRedirects', 'Link check: follow links that send the browser on to another address', 'check']),
        control(['linkResolver', 'Link check: ask a name service about each link first', 'select', [['off', 'Off. Nothing is sent to a name service'], ['quad9', 'Quad9. Blocks harmful sites'], ['cloudflare', 'Cloudflare 1.1.1.1 for Families. Blocks harmful sites'],
          ['adguard', 'AdGuard DNS. Blocks harmful sites, advertising and trackers'], ['custom', 'My own service, at the address below']]]),
        control(['linkResolverUrl', 'Address of my own name service (DNS over HTTPS)', 'text'])),
      resolverStatus,
      h('h3', { text: 'Sites where Anuvak is paused' }),
      h('p', { className: 'muted', text: 'Pause Anuvak on a site with the toolbar button. Paused sites are listed here.' }),
      list, h('p', {}, clear), status, note('pausedSites'));
    draw();
    return card;
  };

  // ----- the connection for AI tools -----
  const mcpCard = () => {
    const ask = async (msg) => { try { return await api.runtime.sendMessage(msg); } catch (e) { return null; } };
    const status = h('p', { id: 'mcp-status', className: 'muted' });
    const allowed = h('p', { id: 'mcp-allowed', className: 'muted' });
    const idOut = h('code', { id: 'mcp-id', text: api.runtime.id });
    const box = h('input', { type: 'checkbox', id: 'opt-mcp', checked: !!AK.settings.mcp, 'aria-describedby': 'imp-mcp' });
    const TEXT = {
      off: 'The connection is off. No AI tool can ask Anuvak anything.',
      nopermission: 'The browser has not allowed Anuvak to start the bridge. Switch the connection off and on again and answer the question of the browser with yes.',
      nosupport: 'This browser cannot start a helper program for an extension, so the connection is not possible here.',
      connecting: 'Starting the bridge.',
      on: 'Connected to the Anuvak bridge',
      busy: 'Another browser is already connected to the Anuvak bridge. Switch the connection off there first.',
      failed: 'The bridge could not be started. Is it installed for this browser? See the steps below.',
      disconnected: 'The bridge stopped. Switch the connection off and on again.'
    };
    const say = async () => {
      const i = await ask({ t: 'mcpInfo' });
      if (!i || !i.state) { status.textContent = 'The connection for AI tools is not part of this copy of Anuvak.'; box.disabled = true; return; }
      status.textContent = (TEXT[i.state] || i.state) + (i.state === 'on' ? (i.hostVersion ? ', version ' + i.hostVersion : '') + '. An AI tool is asked for your yes before it reads a site.' : '') + (i.detail && i.state !== 'on' ? ' The browser says: ' + i.detail : '') + (i.can === false ? ' This browser cannot open the window for the question, so every request will be refused.' : '');
      const sites = Object.keys(i.sites || {}).sort();
      allowed.textContent = sites.length ? 'Allowed until the browser closes: ' + sites.map((x) => x + ' (' + i.sites[x].join(', ') + ')').join('; ') + '.' : 'No site is allowed at the moment.';
      forgetBtn.hidden = !sites.length && !i.pages;
    };
    const forgetBtn = h('button', { type: 'button', id: 'mcp-forget', text: 'Forget what I allowed', onclick: async () => { await ask({ t: 'mcpForget' }); await say(); } });
    box.onchange = async () => {
      if (box.checked) {
        // The browser asks the person whether Anuvak may start a helper program. That has to happen right at the click.
        let ok = false;
        try { ok = await api.permissions.request({ permissions: ['nativeMessaging'] }); } catch (e) { ok = false; }
        if (!ok) { box.checked = false; status.textContent = 'The browser did not allow it, so the connection stays off.'; return; }
      }
      AK.saveSetting('mcp', box.checked);
      setTimeout(say, 1500);
    };
    setTimeout(() => status.setAttribute('role', 'status'), 1500);
    say();
    return h('section', { className: 'card', id: 'mcp' }, h('h2', { text: 'Connection for AI tools', css: 'margin-top: 0;' }),
      h('p', { text: 'An AI tool on this computer, such as a chat app or a coding assistant that speaks the Model Context Protocol (MCP), can ask Anuvak about the web page in front: its outline, its text, an accessibility check, the line you are on. It can also say something to you. Before a tool reads a site, a window of Anuvak asks you.' }),
      h('label', { className: 'check', for: 'opt-mcp' }, box, h('span', { text: 'Let AI tools on this computer ask Anuvak' })),
      note('mcp'), status, allowed, h('p', {}, forgetBtn),
      h('h3', { text: 'To set it up' }),
      h('ol', {},
        h('li', { text: 'You need Node.js on this computer, and the folder bridge from the Anuvak package.' }),
        h('li', {}, 'In a terminal, in the folder of the package, run: ', h('code', { text: 'node bridge/anuvak-bridge.mjs install --browser=chrome --extension-id=' }), idOut, '. Write edge, brave, opera, chromium or firefox in place of chrome if that is your browser.'),
        h('li', { text: 'Switch the connection on here. The browser asks once whether Anuvak may talk to a program on this computer.' }),
        h('li', { text: 'Add an MCP server to your AI tool, with the command that the install step printed.' })),
      h('p', { className: 'muted', text: 'Not possible in Safari and on phones and tablets, because browsers there cannot start a helper program for an extension.' }));
  };

  const build = async () => {
    await AK.loadSettings();
    const root = document.getElementById('settings');
    for (const [title, defs] of GROUPS) {
      root.appendChild(h('section', { className: 'card' }, h('h2', { text: title, css: 'margin-top: 0;' }), h('div', { className: 'grid' }, defs.map(control))));
    }
    const test = h('button', { type: 'button', text: 'Test the voice', onclick: () => AK.speech.speak('This is the Anuvak screen reader voice.', { force: true }) });
    root.firstChild.appendChild(h('p', {}, test));
    root.insertBefore(translationCard(), root.children[1] || null);
    root.insertBefore(aiCard(), root.children[2] || null);
    root.appendChild(dictionaryCard());
    root.appendChild(privacyCard());
    root.appendChild(mcpCard());
    const keysNote = note('customKeys');
    if (keysNote) document.getElementById('commands').before(keysNote);
    AK.keys.bind();
    renderCommands();
    if (location.hash === '#welcome') document.getElementById('welcome').hidden = false;
    try {
      if (api.extension && api.extension.isAllowedFileSchemeAccess && !(await api.extension.isAllowedFileSchemeAccess())) {
        root.prepend(h('div', { className: 'notice' },
          h('p', { text: 'Files on this computer are blocked for Anuvak, so it stays silent on local folders and local PDFs. Open the extension settings, choose Details for Anuvak and turn on Allow access to file URLs.' }),
          h('button', { type: 'button', text: 'Open the extension settings', onclick: () => api.tabs.create({ url: 'chrome://extensions/?id=' + api.runtime.id }) })));
      }
    } catch (e) { /* not a Chromium browser */ }
  };
  build();
})();
