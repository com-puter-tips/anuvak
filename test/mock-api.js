// Test double for the extension API. Records everything the content scripts ask the background to speak
// and answers speech requests with an end event, the way chrome.tts does.
(() => {
  const listeners = { msg: [], storage: [] };
  const store = Object.assign({ autoSayAll: false, earcons: false }, window.__anuvakPreset || {});
  window.__sent = [];
  window.__spoken = [];
  window.__langs = [];
  window.__trs = [];       // for each phrase: was it translated or forced into a language
  window.__autoEnd = true;
  const fire = (msg) => listeners.msg.forEach((fn) => fn(Object.assign({ via: 'bg' }, msg)));
  window.__fire = fire;
  window.browser = {
    runtime: {
      id: 'mock',
      sendMessage(msg) {
        window.__sent.push(msg);
        if (msg.t === 'hello') return Promise.resolve({ tts: !window.__anuvakNoTts, frameId: 0 });
        if (msg.t === 'voices') return Promise.resolve(window.__anuvakVoices || []);
        // __anuvakAiBg: a stand-in for the background part of the AI help
        if (msg.t === 'ai') return Promise.resolve(window.__anuvakAiBg ? window.__anuvakAiBg(msg) : undefined);
        if (msg.t === 'speak') {
          for (const it of msg.items) {
            window.__spoken.push(it.text);
            window.__langs.push(it.lang || '');
            window.__trs.push(!!it.tr);
            // __anuvakTtsError: the speech API refuses every phrase, as Chrome does when no voice is installed
            if (it.id && window.__anuvakTtsError) setTimeout(() => fire({ t: 'tts', id: it.id, type: 'error' }), 3);
            else if (it.id && window.__autoEnd) setTimeout(() => fire({ t: 'tts', id: it.id, type: 'end' }), 3);
          }
        }
        return Promise.resolve(undefined);
      },
      onMessage: { addListener: (fn) => listeners.msg.push(fn) },
      openOptionsPage() {},
      getURL: (p) => p
    },
    // __anuvakDetect: what the language detector of the browser answers for a text. Unsure by default.
    i18n: { detectLanguage: (text) => Promise.resolve(window.__anuvakDetect ? window.__anuvakDetect(text) : { isReliable: false, languages: [] }) },
    storage: {
      local: {
        get: (defaults) => Promise.resolve(Object.assign({}, defaults, store)),
        set(obj) {
          const changes = {};
          for (const k in obj) { changes[k] = { oldValue: store[k], newValue: obj[k] }; store[k] = obj[k]; }
          listeners.storage.forEach((fn) => fn(changes, 'local'));
          return Promise.resolve();
        }
      },
      onChanged: { addListener: (fn) => listeners.storage.push(fn) }
    }
  };
})();
