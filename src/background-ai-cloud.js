// Anuvak AI help with the person's own key. This is the only file of the AI help that can reach
// the network, and it reaches exactly one place: the AI service the person chose in the options.
//
// What goes out: the system instruction of Anuvak, plus the picture or the text the person asked
// about. What never goes out: the address of the page, cookies, what was typed into form fields,
// settings, or anything about the person. Requests carry no cookies and no referrer.
//
// The key is kept away from web pages and off the disk. Content scripts can read storage.local, so
// the key is never put there. It lives in session storage only (memory, gone when the browser
// closes). No function in this file hands the key back to a page. A count of the requests sent
// stops runaway use: see the spending guard below.
(() => {
  'use strict';
  const api = globalThis.browser || globalThis.chrome;
  const PROVIDERS = {
    openai: { name: 'OpenAI', base: 'https://api.openai.com/v1', kind: 'openai' },
    anthropic: { name: 'Claude (Anthropic)', base: 'https://api.anthropic.com/v1', kind: 'anthropic' },
    gemini: { name: 'Google Gemini', base: 'https://generativelanguage.googleapis.com/v1beta', kind: 'gemini' },
    // Any server that speaks the OpenAI chat format, for example a model that runs on this computer.
    custom: { name: '', base: '', kind: 'openai' }
  };
  const fail = (why, detail) => Object.assign(new Error(why), { why, detail: detail || '' });
  const idOf = (st) => (PROVIDERS[st.aiProvider] ? st.aiProvider : 'openai');
  // The address of the person's own server: https anywhere, plain http only on this computer.
  const endpointOf = (st) => {
    let u = null;
    try { u = new URL(String(st.aiEndpoint || '').trim()); } catch (e) { return ''; }
    const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname);
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) return '';
    if (u.username || u.password) return '';
    return (u.origin + u.pathname).replace(/\/+$/, '');
  };
  const baseOf = (st) => (idOf(st) === 'custom' ? endpointOf(st) : PROVIDERS[idOf(st)].base);
  const label = (st) => {
    if (idOf(st) !== 'custom') return PROVIDERS[idOf(st)].name;
    const b = endpointOf(st);
    try { return b ? 'the server at ' + new URL(b).host : 'your own server'; } catch (e) { return 'your own server'; }
  };

  // Firefox keeps its own record of what an add-on may send away, and shows it in its add-on manager.
  // Before the content of a page goes to a service on the internet, Anuvak asks that record.
  // none: this browser has no such record (other browsers, older Firefox). A server on this computer needs no permission.
  const isFirefox = !!(globalThis.browser && globalThis.browser.runtime && globalThis.browser.runtime.getBrowserInfo);
  const isLocal = (st) => { try { return idOf(st) === 'custom' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(endpointOf(st)).hostname); } catch (e) { return false; } };
  const allowed = async (st) => {
    if (!isFirefox || !api.permissions || isLocal(st)) return 'none';
    try { return (await api.permissions.contains({ data_collection: ['websiteContent'] })) ? 'yes' : 'no'; } catch (e) { return 'none'; }
  };

  // ----- the key -----
  const session = api.storage && api.storage.session ? api.storage.session : null;
  let memory = null;   // only for browsers without session storage
  // The key lives in the session memory of the browser only. Nothing about it is written to disk. Versions 1.10.0 to
  // 1.10.2 could keep it on disk, encrypted. What they left there is deleted when this script starts.
  const forgetOld = () => new Promise((res) => {
    try { const p0 = api.storage.local.remove('aiKeep'); if (p0 && p0.catch) p0.catch(() => {}); } catch (e) { /* nothing kept */ }
    try { const gone = indexedDB.deleteDatabase('anuvak-ai'); gone.onsuccess = gone.onerror = gone.onblocked = () => res(); } catch (e) { res(); }
  });
  forgetOld();
  const brief = {
    async put(rec) { if (session) await session.set({ aiKey: rec }); else memory = rec; },
    async get() { if (!session) return memory; try { return (await session.get('aiKey')).aiKey || null; } catch (e) { return null; } },
    async clear() { memory = null; if (session) { try { await session.remove('aiKey'); } catch (e) { /* nothing kept */ } } }
  };
  // The key for the service that is chosen now, or ''.
  const keyFor = async (st) => {
    const rec = await brief.get();
    return rec && rec.provider === idOf(st) && rec.key ? rec.key : '';
  };
  const store = async (rec) => { await brief.clear(); await brief.put(rec); };

  // ----- the spending guard -----
  // A limit on requests to a service, per minute and per session of the browser, so that a mistake or an attack
  // cannot run up a bill. The count lives in session memory too. 0 switches a limit off.
  let spentMemory = { times: [], total: 0 };
  const LIMITS = { aiLimitMinute: 6, aiLimitSession: 60 };
  const limitsOf = (st) => ({ minute: Number.isFinite(+st.aiLimitMinute) ? Math.max(0, Math.floor(+st.aiLimitMinute)) : LIMITS.aiLimitMinute, session: Number.isFinite(+st.aiLimitSession) ? Math.max(0, Math.floor(+st.aiLimitSession)) : LIMITS.aiLimitSession });
  const spend = async (st) => {
    let rec = spentMemory;
    if (session) { try { rec = (await session.get('aiSpent')).aiSpent || { times: [], total: 0 }; } catch (e) { rec = spentMemory; } }
    const now = Date.now(), lim = limitsOf(st), times = (rec.times || []).filter((t) => now - t < 60000);
    if (lim.session && (rec.total || 0) >= lim.session) throw fail('limit', 'session ' + lim.session);
    if (lim.minute && times.length >= lim.minute) throw fail('limit', 'minute ' + lim.minute);
    const next = { times: times.concat(now), total: (rec.total || 0) + 1 };
    spentMemory = next;
    if (session) { try { await session.set({ aiSpent: next }); } catch (e) { /* counted in memory */ } }
  };

  // ----- talking to the service -----
  const base64 = async (blob) => {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  };
  const headersFor = (kind, key) => {
    const h = { 'content-type': 'application/json' };
    if (kind === 'anthropic') { h['x-api-key'] = key; h['anthropic-version'] = '2023-06-01'; h['anthropic-dangerous-direct-browser-access'] = 'true'; }
    else if (kind === 'gemini') h['x-goog-api-key'] = key;
    else if (key) h.authorization = 'Bearer ' + key;
    return h;
  };
  // Builds the request for one question. image: base64 of a JPEG, or ''.
  const build = (kind, base, model, key, q) => {
    if (kind === 'anthropic') {
      const content = q.image ? [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: q.image } }, { type: 'text', text: q.text }] : q.text;
      return { url: base + '/messages', headers: headersFor(kind, key), body: { model, max_tokens: 700, system: q.system, messages: [{ role: 'user', content }] } };
    }
    if (kind === 'gemini') {
      const parts = q.image ? [{ inline_data: { mime_type: 'image/jpeg', data: q.image } }, { text: q.text }] : [{ text: q.text }];
      return { url: base + '/models/' + encodeURIComponent(model) + ':generateContent', headers: headersFor(kind, key), body: { system_instruction: { parts: [{ text: q.system }] }, contents: [{ role: 'user', parts }] } };
    }
    const content = q.image ? [{ type: 'text', text: q.text }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + q.image } }] : q.text;
    return { url: base + '/chat/completions', headers: headersFor(kind, key), body: { model, messages: [{ role: 'system', content: q.system }, { role: 'user', content }] } };
  };
  const textOf = (kind, data) => {
    const join = (parts) => (Array.isArray(parts) ? parts.map((p) => (p && typeof p.text === 'string' ? p.text : '')).join(' ') : '');
    if (kind === 'anthropic') return join(data && data.content);
    if (kind === 'gemini') {
      const c = data && data.candidates && data.candidates[0];
      if (!c && data && data.promptFeedback && data.promptFeedback.blockReason) throw fail('refused', String(data.promptFeedback.blockReason));
      return join(c && c.content && c.content.parts);
    }
    const m = data && data.choices && data.choices[0] && data.choices[0].message;
    if (m && m.refusal && !m.content) throw fail('refused', String(m.refusal));
    return m ? (typeof m.content === 'string' ? m.content : join(m.content)) : '';
  };
  const modelsOf = (kind, data) => {
    if (kind === 'gemini') return ((data && data.models) || []).filter((m) => !m.supportedGenerationMethods || m.supportedGenerationMethods.indexOf('generateContent') >= 0).map((m) => String(m.name || '').replace(/^models\//, '')).filter(Boolean);
    return ((data && data.data) || []).map((m) => m && m.id).filter(Boolean);
  };
  const call = async (url, init, signal, ms) => {
    const ctl = new AbortController();
    const stop = () => ctl.abort();
    if (signal) { if (signal.aborted) throw fail('stopped'); signal.addEventListener('abort', stop); }
    let late = false;
    const timer = setTimeout(() => { late = true; ctl.abort(); }, ms);
    try {
      let res = null;
      try {
        res = await fetch(url, Object.assign({ credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'error', signal: ctl.signal }, init));
      } catch (e) { throw fail(late ? 'slow' : signal && signal.aborted ? 'stopped' : 'network', String((e && e.message) || e)); }
      let data = null, raw = '';
      try { raw = await res.text(); data = raw ? JSON.parse(raw) : null; } catch (e) { data = null; }
      if (!res.ok) {
        const err = data && (data.error || data);
        const said = String((err && (err.message || err.status || err.type)) || raw || res.statusText || '').slice(0, 300);
        throw fail(res.status === 401 || res.status === 403 ? 'auth' : res.status === 429 ? 'quota' : res.status >= 500 ? 'network' : 'refused', res.status + ' ' + said);
      }
      return data;
    } finally { clearTimeout(timer); if (signal) signal.removeEventListener('abort', stop); }
  };

  // One question to the chosen service. Returns the text of the answer.
  const ask = async (st, q) => {
    const id = idOf(st), kind = PROVIDERS[id].kind, base = baseOf(st);
    if (!base) throw fail('endpoint');
    const key = await keyFor(st);
    if (!key && id !== 'custom') throw fail('nokey');
    const model = String(st.aiModel || '').trim();
    if (!model) throw fail('nomodel');
    if ((await allowed(st)) === 'no') throw fail('consent');
    await spend(st);
    const req = build(kind, base, model, key, { system: q.system, text: q.text, image: q.image ? await base64(q.image) : '' });
    const data = await call(req.url, { method: 'POST', headers: req.headers, body: JSON.stringify(req.body) }, q.signal, 90000);
    return textOf(kind, data);
  };
  const models = async (st) => {
    const id = idOf(st), kind = PROVIDERS[id].kind, base = baseOf(st);
    if (!base) throw fail('endpoint');
    const key = await keyFor(st);
    if (!key && id !== 'custom') throw fail('nokey');
    const url = base + '/models' + (kind === 'gemini' ? '?pageSize=200' : kind === 'anthropic' ? '?limit=200' : '');
    const headers = headersFor(kind, key);
    delete headers['content-type'];
    const list = modelsOf(kind, await call(url, { method: 'GET', headers }, null, 30000));
    return { ok: true, models: Array.from(new Set(list)).sort() };
  };
  const status = async (st) => {
    const id = idOf(st), has = !!(await keyFor(st));
    const out = { provider: id, name: label(st), hasKey: has, model: String(st.aiModel || '') };
    out.consent = await allowed(st);
    out.block = id === 'custom' && !baseOf(st) ? 'endpoint' : !has && id !== 'custom' ? 'nokey' : !out.model ? 'nomodel' : out.consent === 'no' ? 'consent' : '';
    return out;
  };
  // Asked by the options page only (the caller checks that).
  const manage = async (msg) => {
    const st = Object.assign({ aiProvider: 'openai', aiModel: '', aiEndpoint: '' }, await api.storage.local.get(['aiProvider', 'aiModel', 'aiEndpoint']).catch(() => ({})));
    switch (msg.op) {
      case 'keySet': {
        const key = String(msg.key || '').trim();
        if (!key || key.length > 400 || /\s/.test(key) || !PROVIDERS[msg.provider]) throw fail('refused', 'that does not look like a key');
        await store({ provider: msg.provider, key });
        return { ok: true };
      }
      case 'keyClear': await brief.clear(); return { ok: true };
      case 'keyModels': return models(st);
      default: throw fail('unknown');
    }
  };

  globalThis.AnuvakCloud = { ask, status, label, manage, PROVIDERS, build, textOf, modelsOf, endpointOf, forgetOld };
})();
