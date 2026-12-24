// Anuvak background worker. Speaks through chrome.tts where the browser has it (Chrome, Edge,
// Brave, Opera), relays messages between frames, and handles the toolbar shortcut.
// In Firefox and Safari there is no chrome.tts, so the top frame speaks with the Web Speech API instead.
const api = globalThis.browser || globalThis.chrome;
// Page checker helpers (reports, link checking). Firefox loads the file from the manifest instead.
if (typeof importScripts === 'function') { try { importScripts('background-tools.js'); } catch (e) { /* tools unavailable */ } }
// AI help: the part that works on this computer, and the part for a person's own key. Each is optional.
if (typeof importScripts === 'function') { for (const f of ['background-ai.js', 'background-ai-cloud.js', 'background-mcp.js']) { try { importScripts(f); } catch (e) { /* not in this package */ } } }
const hasTts = !!(api.tts && api.tts.speak);
const DEFAULTS = { enabled: true, rate: 1, pitch: 1, volume: 1, voice: '', autoLanguage: true, networkVoices: false };
const settings = Object.assign({}, DEFAULTS);
const log = [];
let loaded = null, voices = null, paused = false;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number(v) || 0));
const baseLang = (l) => (l || '').toLowerCase().split(/[-_]/)[0];
const quiet = (p) => { if (p && p.catch) p.catch(() => {}); };
const load = () => loaded || (loaded = api.storage.local.get(DEFAULTS).then((v) => { Object.assign(settings, v); }, () => {}));
const getVoices = async () => {
  if (voices && voices.length) return voices;   // an empty list is asked for again: voices can arrive late
  try { voices = (await api.tts.getVoices()) || []; } catch (e) { voices = []; }
  return voices;
};

// ----- built-in voice (SVOX Pico) -----
// Used when the person picks it, and by itself when the browser has no voice at all. A service worker
// cannot make sound, so Chrome, Edge and Opera play it in an offscreen document. Firefox has a background
// page, which can play it directly.
const BUILTIN = 'anuvak:pico-en-US';
const BUILTIN_LABEL = 'Anuvak built-in voice';
const isFirefox = !!(globalThis.browser && globalThis.browser.runtime && globalThis.browser.runtime.getBrowserInfo);
const offscreen = api.offscreen && api.offscreen.createDocument ? api.offscreen : null;
const canHostVoice = !!offscreen || (isFirefox && typeof document !== 'undefined');
// Every phrase handed to the voice and not yet reported as over, in order: { key, item, sender }.
// The list is the truth about what is still to be said. Chrome closes the offscreen document after
// 30 seconds without sound (and in a browser with no sound device even while it plays), and then the
// phrases still in this list are sent again to a fresh document.
const outbox = [];
const voiceTotals = { sent: 0, ended: 0, interrupted: 0, failed: 0, reopened: 0, words: 0 };
let voiceBroken = false, localPlayer = null, opening = null, pageVoices = -1, voiceKey = 0, guard = 0, voicePaused = false, resending = false;
if (!hasTts && typeof speechSynthesis !== 'undefined') {
  try { speechSynthesis.addEventListener('voiceschanged', () => { pageVoices = speechSynthesis.getVoices().length; }); } catch (e) { /* no speech interface */ }
}
// How many voices the browser itself offers.
const browserVoices = async () => {
  if (hasTts) return (await getVoices()).length;
  if (typeof speechSynthesis === 'undefined') return 0;
  if (pageVoices < 0) {
    pageVoices = speechSynthesis.getVoices().length;
    if (!pageVoices) { await new Promise((res) => setTimeout(res, 600)); pageVoices = speechSynthesis.getVoices().length; }
  }
  return pageVoices;
};
// tts: the browser speech interface of Chrome. page: the Web Speech interface, spoken by the page itself.
// ----- network voices -----
// A network voice sends the text it speaks to its maker. Anuvak picks such a voice by itself only when the
// person allowed that (the setting networkVoices). A network voice that the person chose by name is used.
const uiLang = () => (globalThis.navigator && navigator.language) || 'en';
// The voices Anuvak may pick by itself.
const pickable = () => (voices || []).filter((v) => settings.networkVoices || !v.remote);
// A voice for a language from a list: the exact language first, then the same base language, in the order of
// the list. That is the order in which the browser makes its own choice.
const fitFor = (list, lang) => list.find((v) => (v.lang || '').toLowerCase() === String(lang || '').toLowerCase()) || list.find((v) => baseLang(v.lang) === baseLang(lang)) || null;
const engineFor = async () => {
  await load();
  const own = hasTts ? 'tts' : 'page';
  if (!canHostVoice || voiceBroken) return own;
  if (settings.voice === BUILTIN) return 'pico';
  if (settings.voice) return own;
  // Without leave to use network voices, the voices of the browser count only when one of them speaks the
  // language of the browser on this device. Otherwise the built-in voice speaks.
  if (hasTts && !settings.networkVoices) { await getVoices(); return fitFor(pickable(), uiLang()) ? own : 'pico'; }
  return (await browserVoices()) > 0 ? own : 'pico';
};
const voiceEvent = (ev) => {
  const at = outbox.findIndex((e) => e.key === ev.id);
  if (at < 0) return;   // already interrupted or stopped from here
  if (ev.type === 'word') {
    voiceTotals.words++;
    if (outbox[at].sender) notify(outbox[at].sender, { t: 'tts', id: ev.id, type: 'word', charIndex: ev.charIndex });
    return;
  }
  const entry = outbox.splice(at, 1)[0];
  voiceTotals[ev.type === 'end' ? 'ended' : ev.type === 'error' ? 'failed' : 'interrupted']++;
  // The sound output did not start: hand speech back to the browser's own engine. The page asks again
  // who speaks when it hears of the failed phrase.
  if (ev.reason === 'blocked') voiceBroken = true;
  if (entry.sender) notify(entry.sender, { t: 'tts', id: entry.key, type: ev.type });
  if (!outbox.length) { clearInterval(guard); guard = 0; }
};
// Take everything out of the list and tell the pages that their phrases were cut off.
const dropOutbox = () => {
  for (const entry of outbox.splice(0)) { voiceTotals.interrupted++; if (entry.sender) notify(entry.sender, { t: 'tts', id: entry.key, type: 'interrupted' }); }
  clearInterval(guard); guard = 0;
};
const hasVoiceHost = async () => (offscreen ? !!(await offscreen.hasDocument()) : !!localPlayer);
const voiceCall = async (m, tries) => {
  if (offscreen) {
    // A document that is still loading has no one listening yet, so wait for the call that opened it.
    if (opening) { try { await opening; } catch (e) { /* handled by the opener */ } }
    if (!(await offscreen.hasDocument())) {
      opening = opening || offscreen.createDocument({ url: 'voice/voice.html', reasons: ['AUDIO_PLAYBACK'], justification: 'Anuvak reads web pages aloud with its built-in voice.' });
      try { await opening; } catch (e) { /* another call opened it first */ } finally { opening = null; }
    }
    try { return await api.runtime.sendMessage(Object.assign({ to: 'voice', via: 'bg' }, m)); }
    catch (e) {
      // No one listening: the document was closed in between, or is not ready. Look again a few times.
      if ((tries || 0) >= 8) throw e;
      await new Promise((res) => setTimeout(res, 60));
      return voiceCall(m, (tries || 0) + 1);
    }
  }
  if (!localPlayer) {
    localPlayer = import(api.runtime.getURL('voice/player.mjs')).then((mod) => mod.createPlayer(voiceEvent));
    localPlayer.catch(() => { localPlayer = null; });
  }
  return (await localPlayer).handle(m);
};
// Stop, pause and resume only matter when the voice has been started.
const voiceQuiet = (op) => { hasVoiceHost().then((has) => { if (has) return voiceCall({ op }); return null; }).catch(() => {}); };
// Sends the waiting phrases again when the document that was playing them is gone.
const resend = async () => {
  if (resending || voicePaused || !outbox.length || !offscreen) return;
  resending = true;
  try {
    if (!(await offscreen.hasDocument()) && outbox.length) {
      voiceTotals.reopened++;
      await voiceCall({ op: 'speak', items: outbox.map((e) => e.item), interrupt: true });
    }
  } catch (e) { /* tried again on the next tick */ } finally { resending = false; }
};
const watchVoice = () => { if (!guard && offscreen) guard = setInterval(resend, 1500); };
const badge = () => { try { quiet(api.action.setBadgeText({ text: settings.enabled ? '' : 'off' })); } catch (e) { /* no badge */ } };

const ttsOptions = (it) => {
  const o = { rate: clamp(settings.rate * (it.rate || 1), 0.1, 10), pitch: clamp(settings.pitch * (it.pitch || 1), 0, 2), volume: clamp(settings.volume, 0, 1) };
  let voiceName = settings.voice === BUILTIN ? '' : settings.voice || '';
  // it.local: the phrase must stay on this device (the calm reading view), so no network voice is used, also not one the person chose.
  const all = voices || [], pool = it.local ? all.filter((v) => !v.remote) : pickable();
  if (it.local && voiceName && all.some((v) => v.voiceName === voiceName && v.remote)) voiceName = '';
  // it.tr: the phrase was translated, so it needs a voice of its language even when language switching is off
  if (it.lang && (settings.autoLanguage || it.tr || it.need) && voices && /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(it.lang)) {
    const chosen = voiceName ? all.find((v) => v.voiceName === voiceName) : null;
    const have = chosen ? baseLang(chosen.lang) : baseLang(uiLang());
    const want = baseLang(it.lang);
    const fit = want !== have ? fitFor(pool, it.lang) : null;
    if (fit) {
      // Where every voice of that language may be picked, the browser chooses among them as before. Where one of
      // them is a network voice that may not be picked, the voice of this device is named.
      voiceName = '';
      if (all.some((v) => baseLang(v.lang) === want && pool.indexOf(v) < 0)) voiceName = fit.voiceName; else o.lang = it.lang;
    }
  }
  // No voice chosen and none switched to: the browser picks a voice for its own language. Where a network voice
  // could win that choice, the voice of this device that the browser would rank first is named instead.
  if (!voiceName && !o.lang && all.length !== pool.length && all.some((v) => v.remote && baseLang(v.lang) === baseLang(uiLang()))) {
    const fit = fitFor(pool, uiLang()) || pool[0];
    if (fit) voiceName = fit.voiceName;
  }
  if (voiceName) o.voiceName = voiceName;
  return o;
};

// Send a message back to the frame (or extension page) that asked for speech.
const notify = (sender, msg) => {
  msg.via = 'bg';
  try {
    if (sender && sender.tab) quiet(api.tabs.sendMessage(sender.tab.id, msg, { frameId: sender.frameId || 0 }));
    else quiet(api.runtime.sendMessage(msg));
  } catch (e) { /* receiver is gone */ }
};
const relay = (tabId, payload, frameId) => {
  const msg = Object.assign({}, payload, { via: 'bg' });
  try { quiet(frameId == null ? api.tabs.sendMessage(tabId, msg) : api.tabs.sendMessage(tabId, msg, { frameId })); } catch (e) { /* tab is gone */ }
};

const picoSpeak = async (msg, sender) => {
  if (msg.interrupt) dropOutbox();
  voicePaused = false;
  const items = (msg.items || []).map((it) => {
    const item = { id: it.id || 'bg:' + (++voiceKey), text: it.text, rate: clamp(settings.rate * (it.rate || 1), 0.2, 5), pitch: clamp(settings.pitch * (it.pitch || 1), 0.5, 2), volume: clamp(settings.volume, 0, 1) };
    outbox.push({ key: item.id, item, sender: it.id ? sender : null });
    voiceTotals.sent++;
    return item;
  });
  watchVoice();
  let ans = null;
  try { ans = await voiceCall({ op: 'speak', items, interrupt: !!msg.interrupt }); } catch (e) { ans = { error: String((e && e.message) || e) }; }
  if (!ans || ans.error) {
    voiceBroken = true;   // the browser's own engine takes over from here
    for (const it of items) voiceEvent({ id: it.id, type: 'error' });
  }
  if (sender.tab && sender.frameId) relay(sender.tab.id, { t: 'spoken', text: (msg.items || []).map((i) => i.text).join(' ') }, 0);
};

// Speech requests are handled one after the other, so phrases keep their order whichever engine speaks.
let line = Promise.resolve();
const remember = (text) => { log.push(text); if (log.length > 300) log.shift(); };
const speak = (msg, sender) => {
  for (const it of msg.items || []) remember(it.text);   // the speech history, in the order of the requests
  line = line.then(async () => {
    let engine = await engineFor();
    if (engine === 'pico' && hasTts && (msg.items || []).some((i) => i.need)) await getVoices();
    // The built-in voice speaks English only. A phrase translated into another language goes to the browser's voices,
    // and so does a phrase of the reading view in another language when this device has a voice for it.
    if (engine === 'pico' && hasTts && (msg.items || []).some((i) => i.lang && baseLang(i.lang) !== 'en' && (i.tr || (i.need && fitFor((voices || []).filter((v) => !v.remote || (settings.networkVoices && !i.local)), i.lang))))) engine = 'tts';
    if (engine === 'pico') { if (hasTts && msg.interrupt) { try { api.tts.stop(); } catch (e) { /* nothing playing */ } } await picoSpeak(msg, sender); }
    else if (hasTts) { if (msg.interrupt) voiceQuiet('stop'); await ttsSpeak(msg, sender); }
  }).catch(() => {});
  return line;
};

const ttsSpeak = async (msg, sender) => {
  await load();
  await getVoices();   // needed for every phrase: the choice between voices of this device and network voices
  if (paused) { api.tts.resume(); paused = false; }
  let first = true;
  for (const it of msg.items || []) {
    const o = ttsOptions(it);
    o.enqueue = !(first && msg.interrupt);
    first = false;
    if (it.id) {
      o.onEvent = (ev) => {
        if (ev.type === 'end' || ev.type === 'word' || ev.type === 'interrupted' || ev.type === 'cancelled' || ev.type === 'error') {
          notify(sender, { t: 'tts', id: it.id, type: ev.type, charIndex: ev.charIndex });
        }
      };
    }
    try {
      api.tts.speak(it.text, o, () => { if (api.runtime.lastError && it.id) notify(sender, { t: 'tts', id: it.id, type: 'error' }); });
    } catch (e) { if (it.id) notify(sender, { t: 'tts', id: it.id, type: 'error' }); }
  }
  // Speech from a child frame is echoed to the top frame so its speech viewer can show it.
  if (sender.tab && sender.frameId) relay(sender.tab.id, { t: 'spoken', text: (msg.items || []).map((i) => i.text).join(' ') }, 0);
};

api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.via === 'bg') return undefined;
  // Only the scripts and pages of this extension may ask the background for anything.
  if (!sender || (sender.id && sender.id !== api.runtime.id)) return undefined;
  switch (msg.t) {
    case 'hello':
      // tts tells the page to send its speech here. engine says who will speak it.
      engineFor().then((engine) => sendResponse({ tts: engine !== 'page', engine, frameId: sender.frameId || 0 }), () => sendResponse({ tts: hasTts, engine: hasTts ? 'tts' : 'page', frameId: sender.frameId || 0 }));
      return true;
    case 'speak': speak(msg, sender); break;
    case 'stop': if (hasTts) { api.tts.stop(); paused = false; } voicePaused = false; dropOutbox(); voiceQuiet('stop'); break;
    case 'pause': if (hasTts) { api.tts.pause(); paused = true; } voicePaused = true; voiceQuiet('pause'); break;
    case 'resume':
      if (hasTts) { api.tts.resume(); paused = false; }
      voicePaused = false;
      // A document that was closed while paused has forgotten the phrase. resend() opens a new one.
      hasVoiceHost().then((has) => (has ? voiceCall({ op: 'resume' }) : resend())).catch(() => {});
      break;
    case 'voiceEvent': voiceEvent(msg); break;
    case 'voiceCheck':
      // Self-test: can the built-in voice start the sound output in this browser?
      (async () => {
        if ((await engineFor()) !== 'pico') { sendResponse({ engine: await engineFor() }); return; }
        let ans = null;
        try { ans = await voiceCall({ op: 'check' }); } catch (e) { ans = { running: false, error: String((e && e.message) || e) }; }
        if (!ans || !ans.running) voiceBroken = true;
        sendResponse(Object.assign({ engine: await engineFor() }, ans));
      })();
      return true;
    case 'trProbe':
      // Self-test: does the page that plays the built-in voice have the translator of the browser?
      if (!offscreen) { sendResponse({ host: typeof document !== 'undefined', translator: typeof globalThis.Translator !== 'undefined', detector: typeof globalThis.LanguageDetector !== 'undefined' }); break; }
      voiceCall({ op: 'trProbe' }).then((a) => sendResponse(Object.assign({ host: true }, a)), (e) => sendResponse({ host: true, error: String((e && e.message) || e) }));
      return true;
    case 'voiceProbe':
      voiceCall({ op: 'probe', text: msg.text, rate: msg.rate }).then(sendResponse, (e) => sendResponse({ error: String((e && e.message) || e) }));
      return true;
    case 'voiceStats':
      (async () => {
        const engine = await engineFor(), host = await hasVoiceHost();
        let stats = null;
        if (host) { try { stats = await voiceCall({ op: 'stats' }); } catch (e) { stats = { error: String((e && e.message) || e) }; } }
        sendResponse({ engine, host, broken: voiceBroken, canHost: canHostVoice, browserVoices: await browserVoices(), waiting: outbox.length, totals: Object.assign({}, voiceTotals), stats });
      })();
      return true;
    case 'toTop': if (sender.tab) relay(sender.tab.id, Object.assign({}, msg.payload, { from: sender.frameId || 0 }), 0); break;
    case 'toFrame': if (sender.tab) relay(sender.tab.id, msg.payload, msg.frameId || 0); break;
    case 'toTab': if (sender.tab) relay(sender.tab.id, msg.payload); break;
    case 'openOptions': {
      // Some phone browsers have no options page command. A plain tab does the same job there.
      const asTab = () => quiet(api.tabs.create({ url: api.runtime.getURL('options/options.html') }));
      try { const p = api.runtime.openOptionsPage(); if (p && p.catch) p.catch(asTab); } catch (e) { asTab(); }
      break;
    }
    case 'voices':
      (async () => {
        const list = hasTts ? (await getVoices()).map((x) => ({ name: x.voiceName, lang: x.lang || '', remote: !!x.remote })) : [];
        if (canHostVoice && !voiceBroken) list.unshift({ name: BUILTIN, lang: 'en-US', label: BUILTIN_LABEL, builtin: true });
        sendResponse(list);
      })();
      return true;
    // What speaks now, for the options page and the privacy page.
    case 'voiceInfo':
      (async () => {
        await load();
        const engine = await engineFor(), all = hasTts ? await getVoices() : [], mine = baseLang(uiLang());
        const chosen = settings.voice && settings.voice !== BUILTIN ? all.find((v) => v.voiceName === settings.voice) : null;
        const count = (remote, lang) => all.filter((v) => !!v.remote === remote && (!lang || baseLang(v.lang) === lang)).length;
        sendResponse({ engine, tts: hasTts, lang: mine, allow: !!settings.networkVoices, chosen: chosen ? chosen.voiceName : settings.voice === BUILTIN ? BUILTIN : '', chosenRemote: !!(chosen && chosen.remote),
          localForLang: count(false, mine), remoteForLang: count(true, mine), localAny: count(false, ''), remoteAny: count(true, '') });
      })();
      return true;
    case 'log': sendResponse(log.slice()); break;
    case 'ai':
      if (globalThis.AnuvakAI) return globalThis.AnuvakAI.onMessage(msg, sender, sendResponse);
      sendResponse({ ok: false, why: 'nocloud' });
      break;
    default:
      // The connection for AI tools answers the options page and the privacy page.
      if (globalThis.AnuvakMcp && typeof msg.t === 'string' && msg.t.indexOf('mcp') === 0) return globalThis.AnuvakMcp.onMessage(msg, sender, sendResponse);
      if (globalThis.AnuvakTools) return globalThis.AnuvakTools.onMessage(msg, sender, sendResponse);
  }
  return undefined;
});

api.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  for (const k in changes) if (k in DEFAULTS) settings[k] = changes[k].newValue === undefined ? DEFAULTS[k] : changes[k].newValue;
  if (changes.enabled) {
    badge();
    if (hasTts) {
      const text = settings.enabled ? 'Screen reader on' : 'Screen reader off';
      engineFor().then((engine) => {
        remember(text);   // keep the on and off announcements in the speech history too
        if (engine === 'pico') { picoSpeak({ items: [{ text }], interrupt: true }, {}); return; }
        api.tts.stop();
        api.tts.speak(text, ttsOptions({}));
      });
    }
  }
});

if (api.commands && api.commands.onCommand) {
  api.commands.onCommand.addListener(async (command) => {
    if (command !== 'toggle-screen-reader') return;
    await load();
    quiet(api.storage.local.set({ enabled: !settings.enabled }));
  });
}
api.runtime.onInstalled.addListener((details) => {
  // A temporary install is a developer trying the package, so it gets the self-test instead of the welcome page.
  if (details.reason === 'install') quiet(api.tabs.create({ url: api.runtime.getURL(details.temporary ? 'selftest/selftest.html' : 'options/options.html#welcome') }));
});
load().then(badge);
