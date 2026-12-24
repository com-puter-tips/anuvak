// Anuvak background helpers for the page checker: stores reports, opens the report tab and
// checks link addresses (the background may fetch other sites, a page script may not).
(() => {
  const api = globalThis.browser || globalThis.chrome;

  // ----- which addresses the link check may ask -----
  // The link check runs in the background, which may request any address. A website must not be able to use
  // it to reach this computer or other devices in the home, campus or company network. Chrome lets a public
  // website do that itself only after the person gave permission (Local Network Access, since Chrome 142).
  // Addresses there are skipped unless the checked page lives there too.
  const v4Private = (a, b, c) => a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0 && c === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  // The eight 16 bit groups of an IPv6 address as the URL parser writes it, or null.
  const v6Groups = (text) => {
    const halves = text.split('::');
    if (halves.length > 2) return null;
    const part = (t) => (t ? t.split(':').map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN)) : []);
    const head = part(halves[0]), tail = halves.length === 2 ? part(halves[1]) : [];
    if (head.concat(tail).some(Number.isNaN)) return null;
    const gap = 8 - head.length - tail.length;
    if (halves.length === 2 ? gap < 1 : gap !== 0) return null;
    return head.concat(new Array(Math.max(0, gap)).fill(0), tail);
  };
  const v6Private = (g) => {
    const inner = (hi, lo) => v4Private(hi >> 8, hi & 255, lo >> 8);
    if (g.slice(0, 5).every((x) => x === 0) && (g[5] === 0 || g[5] === 0xffff)) return inner(g[6], g[7]);   // ::, ::1 and an IPv4 address written as IPv6
    if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0)) return inner(g[6], g[7]);   // an IPv4 address behind a translator
    if (g[0] === 0x2002) return inner(g[1], g[2]);                                                         // an IPv4 address inside a 6to4 address
    return (g[0] & 0xfe00) === 0xfc00 || (g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xff00) === 0xff00;       // unique local, link-local, multicast
  };
  const privateHost = (hostname) => {
    const h = String(hostname || '').toLowerCase().replace(/\.$/, '');
    if (!h) return true;
    if (h[0] === '[') { const g = v6Groups(h.slice(1, -1)); return !g || v6Private(g); }
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
    if (m) return v4Private(+m[1], +m[2], +m[3]);
    if (h.indexOf('.') < 0) return true;   // a bare name such as printer or intranet
    return /(^|\.)(localhost|local|internal|intranet|lan|home|corp|private|home\.arpa)$/.test(h);
  };
  const hostOf = (u) => { try { return new URL(u).hostname; } catch (e) { return ''; } };
  // Answers of the link check that are not an HTTP status.
  const SKIPPED = -1;        // an address in a private network or on this computer: not asked
  const INTO_PRIVATE = -2;   // a public address that sends the browser on into a private network
  const NOT_FOLLOWED = -3;   // refuses HEAD and sends the browser on: not followed with GET

  // follow: may a link that sends the browser on be followed (the setting linkRedirects)?
  const BLOCKED = -4;        // the chosen name service blocks the name as harmful: not asked
  const NO_NAME = -5;        // the chosen name service says that the name does not exist: not asked
  const NO_SERVICE = -6;     // the chosen name service did not answer: not asked

  // ----- a name service for the link check (optional, off unless the person chooses one) -----
  // With a name service, Anuvak looks up the name of each link before it asks the link itself. That shows
  // names that the service blocks as harmful, and public names that point into a private network. The
  // service learns the host names of the links, never the full addresses. The questions go out in the DNS
  // wire format over HTTPS (RFC 8484). plain: the same service without blocking, used to tell a blocked
  // name from a name that does not exist where the service answers both the same way.
  const RESOLVERS = {
    quad9: { name: 'Quad9', url: 'https://dns.quad9.net/dns-query', plain: 'https://dns10.quad9.net/dns-query' },
    cloudflare: { name: 'Cloudflare 1.1.1.1 for Families', url: 'https://security.cloudflare-dns.com/dns-query', plain: '' },
    adguard: { name: 'AdGuard DNS', url: 'https://dns.adguard-dns.com/dns-query', plain: 'https://unfiltered.adguard-dns.com/dns-query' }
  };
  const resolverOf = (st) => {
    if (RESOLVERS[st.linkResolver]) return RESOLVERS[st.linkResolver];
    if (st.linkResolver !== 'custom') return null;
    try {
      // The person's own service: https anywhere, plain http only on this computer.
      const u = new URL(String(st.linkResolverUrl || '').trim());
      const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname);
      if ((u.protocol === 'https:' || (u.protocol === 'http:' && local)) && !u.username && !u.password) return { name: u.host, url: u.origin + u.pathname, plain: '' };
    } catch (e) { /* not an address */ }
    return null;
  };
  const dnsQuestion = (host, type) => {
    const labels = host.replace(/\.$/, '').split('.');
    if (labels.some((l) => !l || l.length > 63) || host.length > 253 || /[^\x21-\x7e]/.test(host)) return null;
    const bytes = [0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0];   // id 0, recursion wanted, one question
    for (const l of labels) { bytes.push(l.length); for (let i = 0; i < l.length; i++) bytes.push(l.charCodeAt(i)); }
    bytes.push(0, 0, type, 0, 1);
    return btoa(String.fromCharCode.apply(null, bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  // The answer code and the addresses in a DNS answer. Addresses come back as host names the way a URL has them.
  const dnsAnswer = (buf) => {
    const b = new Uint8Array(buf), n16 = (i) => (b[i] << 8) | b[i + 1];
    if (b.length < 12) throw new Error('short');
    const skipName = (i) => { for (;;) { const n = b[i]; if (n === undefined) throw new Error('cut'); if (n === 0) return i + 1; if ((n & 0xc0) === 0xc0) return i + 2; i += n + 1; } };
    let i = 12;
    for (let q = n16(4); q > 0; q--) i = skipName(i) + 4;
    const addrs = [];
    for (let a = n16(6); a > 0; a--) {
      i = skipName(i);
      const type = n16(i), len = n16(i + 8);
      i += 10;
      if (i + len > b.length) throw new Error('cut');
      if (type === 1 && len === 4) addrs.push(b[i] + '.' + b[i + 1] + '.' + b[i + 2] + '.' + b[i + 3]);
      if (type === 28 && len === 16) { const g = []; for (let k = 0; k < 16; k += 2) g.push(n16(i + k).toString(16)); addrs.push('[' + g.join(':') + ']'); }
      i += len;
    }
    return { code: n16(2) & 15, addrs };
  };
  const dnsAsk = async (base, host, type) => {
    const q = dnsQuestion(host, type);
    if (!q) throw new Error('name');
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
    try {
      const res = await fetch(base + '?dns=' + q, { headers: { accept: 'application/dns-message' }, redirect: 'error', signal: ctl.signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
      if (!res.ok) throw new Error('http ' + res.status);
      return dnsAnswer(await res.arrayBuffer());
    } finally { clearTimeout(timer); }
  };
  const isNowhere = (a) => a === '0.0.0.0' || a === '[0:0:0:0:0:0:0:0]';
  // What the name service says about a host: ok with its addresses, blocked, none (no such name), or down.
  const lookup = async (service, host) => {
    try {
      const [v4, v6] = await Promise.all([dnsAsk(service.url, host, 1), dnsAsk(service.url, host, 28)]);
      const addrs = v4.addrs.concat(v6.addrs);
      if (addrs.length && addrs.every(isNowhere)) return { state: 'blocked', addrs: [] };
      if (v4.code === 3 || v6.code === 3) {
        if (!service.plain) return { state: 'none', addrs: [] };
        const open = await dnsAsk(service.plain, host, 1);
        return { state: open.code === 0 && open.addrs.length ? 'blocked' : 'none', addrs: [] };
      }
      return { state: 'ok', addrs: addrs.filter((a) => !isNowhere(a)) };
    } catch (e) { return { state: 'down', addrs: [] }; }
  };
  const isLiteral = (host) => host[0] === '[' || /^\d{1,3}(\.\d{1,3}){3}$/.test(host);

  // names: for one run of the link check, the name service and what it already said about each host.
  const status = async (url, allowPrivate, follow, names) => {
    if (!allowPrivate && privateHost(hostOf(url))) return SKIPPED;
    // What the name service says about a host: 0 to go on, or the answer of the link check.
    const vet = async (host) => {
      if (!names || !names.service || !host || isLiteral(host) || privateHost(host)) return 0;
      if (!names.seen.has(host)) names.seen.set(host, lookup(names.service, host));
      const r = await names.seen.get(host);
      if (r.state === 'blocked') return BLOCKED;
      if (r.state === 'none') return NO_NAME;
      if (r.state === 'down') return NO_SERVICE;
      return !allowPrivate && r.addrs.some((a) => privateHost(a)) ? SKIPPED : 0;
    };
    const first = await vet(hostOf(url));
    if (first) return first;
    const attempt = async (target, method, redirect) => {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 12000);
      try { return await fetch(target, { method, redirect, signal: ctl.signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' }); }
      finally { clearTimeout(timer); }
    };
    try {
      let r = await attempt(url, 'HEAD', 'manual');
      if (r.type === 'opaqueredirect') {
        if (!follow) return NOT_FOLLOWED;
        // The link sends the browser on. Where to is not known before it is followed, so it is followed with HEAD
        // only, the request that asks a server to change nothing, and the place it ends at is looked at.
        r = await attempt(url, 'HEAD', 'follow');
        if (!allowPrivate && privateHost(hostOf(r.url))) return INTO_PRIVATE;
        const end = hostOf(r.url) === hostOf(url) ? 0 : await vet(hostOf(r.url));
        if (end) return end === SKIPPED ? INTO_PRIVATE : end;
        if (r.status >= 400 && r.url) { const again = await attempt(r.url, 'GET', 'manual'); if (again.type !== 'opaqueredirect') return again.status; }
        return r.status;
      }
      if (r.status >= 400) {   // many servers refuse HEAD
        const again = await attempt(url, 'GET', 'manual');
        return again.type === 'opaqueredirect' ? NOT_FOLLOWED : again.status;
      }
      return r.status;
    } catch (e) { return 0; }
  };
  const checkLinks = async (urls, allowPrivate) => {
    const out = {};
    let i = 0, follow = true, service = null;
    try {
      const st = await api.storage.local.get({ linkRedirects: true, linkResolver: 'off', linkResolverUrl: '' });
      follow = st.linkRedirects !== false;
      service = resolverOf(st);
      // Firefox keeps a record of what an add-on may send away. Host names of links are content of a page.
      if (service && globalThis.browser && api.runtime.getBrowserInfo && api.permissions && !/^http:/.test(service.url)) {
        try { if (!(await api.permissions.contains({ data_collection: ['websiteContent'] }))) service = null; } catch (e) { /* this Firefox has no such record */ }
      }
    } catch (e) { follow = true; service = null; }
    const names = { service, seen: new Map() };
    const worker = async () => { while (i < urls.length) { const u = urls[i++]; out[u] = await status(u, allowPrivate, follow, names); } };
    await Promise.all(Array.from({ length: 6 }, worker));
    return out;
  };

  // Reports hold the address of the checked page and short pieces of it. They live in the session memory of the browser
  // only and are gone when the browser closes. A person who wants to keep one exports it as a file from the report page.
  const mem = api.storage && api.storage.session ? api.storage.session : null;
  const fallback = new Map();   // browsers without session memory: kept while this script runs
  const memGet = async (defaults) => {
    if (mem) return mem.get(defaults);
    const out = {};
    for (const k in defaults) out[k] = fallback.has(k) ? fallback.get(k) : defaults[k];
    return out;
  };
  const memSet = async (obj) => { if (mem) await mem.set(obj); else for (const k in obj) fallback.set(k, obj[k]); };
  const memDel = async (keys) => { if (!keys.length) return; if (mem) await mem.remove(keys); else for (const k of keys) fallback.delete(k); };
  // Versions before 1.10.3 kept reports and a list of checked addresses on disk. What they left there is removed.
  const cleanDisk = async () => {
    try {
      const all = await api.storage.local.get(null);
      const old = Object.keys(all).filter((k) => /^report:/.test(k) || k === 'history' || k === 'reportKeys');
      if (old.length) await api.storage.local.remove(old);
    } catch (e) { /* nothing kept */ }
  };
  cleanDisk();
  const REPORT_ID = /^report:\d{10,16}$/;
  const ownPage = (sender) => !!sender && typeof sender.url === 'string' && sender.url.indexOf(api.runtime.getURL('')) === 0;

  // A report comes from a script that runs inside a web page. Before it is kept, it is cut down to plain data
  // within limits: no long strings, no huge lists, no deep nesting, no names that change how objects work.
  const cleanReport = (value, depth) => {
    const d = depth || 0;
    if (value === null || typeof value === 'boolean') return value;
    if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
    if (typeof value === 'string') return value.length > 20000 ? value.slice(0, 20000) : value;
    if (d >= 10 || typeof value !== 'object') return null;
    if (Array.isArray(value)) return value.slice(0, 5000).map((v) => cleanReport(v, d + 1));
    const out = {};
    let n = 0;
    for (const k of Object.keys(value)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype' || k.length > 200 || ++n > 500) continue;
      out[k] = cleanReport(value[k], d + 1);
    }
    return out;
  };
  const tidyReport = (raw) => {
    const data = cleanReport(raw, 0);
    if (!data || Array.isArray(data)) return null;
    data.url = typeof data.url === 'string' ? data.url.slice(0, 4000) : '';
    data.title = typeof data.title === 'string' ? data.title.slice(0, 1000) : '';
    data.links = (Array.isArray(data.links) ? data.links : []).filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u) && u.length <= 4000).slice(0, 2000);
    return data;
  };
  const saveReport = async (raw, sender) => {
    const data = raw && typeof raw === 'object' && sender && sender.tab ? tidyReport(raw) : null;
    if (!data) return false;
    const key = 'report:' + Date.now();
    const store = await memGet({ history: [], reportKeys: [] });
    const history = store.history.concat({ url: data.url, time: data.time, scores: data.scores, counts: data.counts }).slice(-300);
    const keys = store.reportKeys.concat(key), old = keys.splice(0, Math.max(0, keys.length - 5));   // keep the five newest full reports
    // from: the address of the checked page as the browser gives it, not as the page script reports it.
    const rec = Object.assign({}, data, { tabId: sender.tab.id, from: String(sender.tab.url || sender.url || '') });
    try { await memSet({ [key]: rec, history, reportKeys: keys }); }
    catch (e) {
      // The memory is full: keep only this report.
      await memDel(keys.filter((k) => k !== key));
      await memSet({ [key]: rec, history: history.slice(-50), reportKeys: [key] });
    }
    await memDel(old);
    const tab = { url: api.runtime.getURL('report/report.html?id=' + encodeURIComponent(key)), index: sender.tab.index + 1 };
    await api.tabs.create(tab);
    return true;
  };
  // ----- the reading view: the main text of a page, kept in memory for the page of Anuvak that reads it aloud -----
  const READ_ID = /^read:\d{10,16}$/;
  // The text comes from a script that runs inside a web page, so it is cut down to plain blocks within limits.
  const tidyRead = (raw) => {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.blocks)) return null;
    const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
    const lang = (v) => (typeof v === 'string' && /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(v) ? v : '');
    const blocks = [];
    let chars = 0;
    for (const b of raw.blocks.slice(0, 800)) {
      if (!b || typeof b !== 'object' || chars > 200000) continue;
      if (b.t === 'img') { const src = str(b.src, 2000); blocks.push({ t: 'img', alt: str(b.alt, 500), src: /^https?:\/\//i.test(src) ? src : '' }); continue; }
      const text = str(b.text, 20000).replace(/\s+/g, ' ').trim();
      if (!text) continue;
      chars += text.length;
      const out = b.t === 'h' ? { t: 'h', level: Math.min(6, Math.max(1, parseInt(b.level, 10) || 2)), text } : { t: b.t === 'li' ? 'li' : 'p', text };
      if (lang(b.lang)) out.lang = b.lang;
      blocks.push(out);
    }
    return blocks.some((b) => b.t !== 'img') ? { title: str(raw.title, 300), lang: lang(raw.lang), blocks, cut: !!raw.cut } : null;
  };
  const saveRead = async (raw, sender) => {
    // Only the top frame of a tab that shows a website or a file can ask.
    if (!sender || !sender.tab || sender.frameId || !/^(https?|file):/i.test(String(sender.tab.url || ''))) return false;
    const data = tidyRead(raw);
    if (!data) return false;
    let site = '';
    try { const u = new URL(sender.tab.url); site = u.protocol === 'file:' ? 'a file on this computer' : u.hostname; } catch (e) { site = ''; }
    const key = 'read:' + Date.now();
    const store = await memGet({ readKeys: [] });
    const keys = store.readKeys.concat(key), old = keys.splice(0, Math.max(0, keys.length - 3));   // keep the three newest
    const rec = Object.assign(data, { site, time: Date.now(), tabId: sender.tab.id, incognito: !!sender.tab.incognito });
    try { await memSet({ [key]: rec, readKeys: keys }); }
    catch (e) { await memDel(keys.filter((k) => k !== key)); await memSet({ [key]: rec, readKeys: [key] }); }
    await memDel(old);
    await api.tabs.create({ url: api.runtime.getURL('read/read.html?id=' + encodeURIComponent(key)), index: sender.tab.index + 1 });
    return true;
  };
  const getRead = async (id) => {
    if (!READ_ID.test(String(id || ''))) return null;
    const store = await memGet({ [id]: null, readKeys: [] }), rec = store[id] || null;
    // Text from a private window is handed over once and then forgotten here, so it does not outlive that reading view.
    if (rec && rec.incognito) { await memDel([id]); await memSet({ readKeys: (store.readKeys || []).filter((k) => k !== id) }); }
    return rec;
  };

  // For the report page only.
  const getReport = async (id) => {
    if (!REPORT_ID.test(String(id || ''))) return { data: null, history: [] };
    const store = await memGet({ [id]: null, history: [] });
    return { data: store[id] || null, history: store.history || [] };
  };
  const putReport = async (id, data) => {
    data = data && typeof data === 'object' ? tidyReport(data) : null;
    if (!REPORT_ID.test(String(id || '')) || !data) return false;
    const store = await memGet({ reportKeys: [], [id]: null });
    if (store.reportKeys.indexOf(id) < 0) return false;
    const kept = store[id] || {};   // the tab and the address of the checked page stay as the browser gave them
    await memSet({ [id]: Object.assign({}, data, { tabId: kept.tabId, from: kept.from }) });
    return true;
  };

  // English word list for the spelling check, loaded only when a check asks for it.
  let words = null;
  const unknownWords = async (list) => {
    if (!words) words = new Set((await (await fetch(api.runtime.getURL('lib/words-en.txt'))).text()).split('\n'));
    return list.filter((w) => !words.has(w) && !words.has(w.replace(/'s$/, '')));
  };

  const openPdf = (tabId, url) => {
    if (!/^(https?|file):/i.test(url || '')) return;
    const p = api.tabs.update(tabId, { url: api.runtime.getURL('pdf/viewer.html') + '?file=' + encodeURIComponent(url) });
    if (p && p.catch) p.catch(() => {});
  };

  // Self-test: ask the content script in each open web tab whether it is running.
  const pingTabs = async () => {
    const all = await api.tabs.query({});
    const web = all.filter((t) => /^https?:/.test(t.url || ''));
    const out = [];
    for (const t of web.slice(0, 8)) {
      let host = '';
      try { host = new URL(t.url).hostname; } catch (e) { host = ''; }
      // asleep: the browser unloaded the tab to save memory. frozen: the browser stopped its scripts. Neither can answer.
      const row = { host, ok: false, ready: false, enabled: false, paused: false, tr: false, secure: false, asleep: !!t.discarded, frozen: !!t.frozen, loading: t.status === 'loading' };
      if (!row.asleep) {
        let ans = null;
        try { ans = await Promise.race([api.tabs.sendMessage(t.id, { t: 'ping', via: 'bg' }, { frameId: 0 }), new Promise((res) => setTimeout(() => res(null), 1500))]); } catch (e) { ans = null; }
        Object.assign(row, { ok: !!(ans && ans.pong), ready: !!(ans && ans.ready), enabled: !!(ans && ans.enabled), paused: !!(ans && ans.paused), tr: !!(ans && ans.tr), secure: !!(ans && ans.secure) });
      }
      out.push(row);
    }
    return { tabs: out, open: all.length, hiddenUrls: all.filter((t) => !t.url).length };
  };

  // ----- a question in a window of the extension -----
  // The background opens a small window of its own, shows what is about to happen and waits for the answer.
  // No website and no other extension can reach into that window, and without a yes the background does not go
  // on. ask() gives true, false, or null where this browser cannot open such a window.
  const questions = new Map();   // id -> { info, done, windowId, timer }
  const canAsk = () => !!(api.windows && api.windows.create);
  const ask = (info) => new Promise((resolve) => {
    if (!canAsk()) { resolve(null); return; }
    const id = 'q' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    const done = (yes) => {
      const q = questions.get(id);
      if (!q) return;
      questions.delete(id);
      clearTimeout(q.timer);
      if (q.windowId != null) { try { const p = api.windows.remove(q.windowId); if (p && p.catch) p.catch(() => {}); } catch (e) { /* already closed */ } }
      resolve(yes);
    };
    questions.set(id, { info, done, windowId: null, timer: setTimeout(() => done(false), 120000) });   // two minutes without an answer is a no
    Promise.resolve().then(() => api.windows.create({ url: api.runtime.getURL('ask/ask.html?id=' + id), type: 'popup', width: 560, height: 460, focused: true }))
      .then((w) => { const q = questions.get(id); if (q) q.windowId = w && w.id; else if (w && w.id != null) api.windows.remove(w.id); },
        () => { questions.delete(id); resolve(null); });
  });
  try { if (api.windows && api.windows.onRemoved) api.windows.onRemoved.addListener((wid) => { for (const q of Array.from(questions.values())) if (q.windowId === wid) { q.windowId = null; q.done(false); } }); } catch (e) { /* no windows here */ }

  // ----- dictation: a window of the extension listens, and the text goes back to the frame that asked -----
  // What is remembered is which tab and frame asked. It lives in the memory of the browser, so it survives a
  // restart of this background script, and it is gone when the dictation ends. The dictated text only passes
  // through here on its way to the field: it is not kept and not written to any log.
  const DICT_ID = /^[a-f0-9]{32}$/;
  const dictPage = (sender) => ownPage(sender) && sender.url.indexOf(api.runtime.getURL('dictate/dictate.html')) === 0;
  const quiet = (make) => { try { const p = make(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* gone already */ } };
  const dictGet = async (id) => { const m = await memGet({ dictation: null }); return m.dictation && m.dictation.id === id ? m.dictation : null; };
  const dictEnd = async (d, tell) => {
    if (!d) return;
    await memDel(['dictation']);
    if (tell) quiet(() => api.tabs.sendMessage(d.tabId, { t: 'dictateForget', id: d.id, via: 'bg' }, { frameId: d.frameId }));
    if (d.opener != null && api.windows && api.windows.update) quiet(() => api.windows.update(d.opener, { focused: true }));
  };
  const dictateOpen = async (msg, sender) => {
    // Only a tab that shows a website or a file can ask, and only while the person has dictation switched on.
    if (!sender || !sender.tab || !/^(https?|file):/i.test(String(sender.tab.url || ''))) return false;
    const id = String((msg && msg.id) || '');
    if (!DICT_ID.test(id) || !canAsk()) return false;
    const st = await api.storage.local.get({ dictate: false });
    if (st.dictate !== true) return false;
    const old = (await memGet({ dictation: null })).dictation;
    if (old && old.windowId != null) quiet(() => api.windows.remove(old.windowId));
    const d = { id, tabId: sender.tab.id, frameId: sender.frameId || 0, opener: sender.tab.windowId, label: String(msg.label || '').replace(/\s+/g, ' ').trim().slice(0, 80), windowId: null };
    await memSet({ dictation: d });
    const w = await api.windows.create({ url: api.runtime.getURL('dictate/dictate.html?id=' + id), type: 'popup', width: 560, height: 500, focused: true });
    d.windowId = w && w.id != null ? w.id : null;
    await memSet({ dictation: d });
    return true;
  };
  const dictateText = async (msg) => {
    const d = await dictGet(String(msg.id || ''));
    if (!d) return { ok: false, why: 'gone' };
    const text = String(msg.text == null ? '' : msg.text).slice(0, 20000);
    let r = null;
    try { r = await api.tabs.sendMessage(d.tabId, { t: 'dictateInsert', id: d.id, text, via: 'bg' }, { frameId: d.frameId }); } catch (e) { r = null; }
    if (r && r.ok) { await dictEnd(d, false); return { ok: true }; }
    return { ok: false, why: (r && r.why) || 'gone' };
  };
  // The person closed the dictation window: the field stops waiting.
  try {
    if (api.windows && api.windows.onRemoved) api.windows.onRemoved.addListener((windowId) => {
      memGet({ dictation: null }).then((m) => (m.dictation && m.dictation.windowId === windowId ? dictEnd(m.dictation, true) : null)).catch(() => {});
    });
  } catch (e) { /* no windows here */ }

  globalThis.AnuvakTools = {
    cleanDisk, privateHost, resolvers: RESOLVERS, dnsAnswer, dnsQuestion, ask, canAsk, tidyReport, tidyRead,
    onMessage(msg, sender, sendResponse) {
      if (msg.t === 'openPdf') {
        // Only the top frame of a tab may hand over, and only the address it is showing itself.
        const here = (u) => String(u || '').split('#')[0];
        if (sender.tab && !sender.frameId && here(msg.url) === here(sender.url || sender.tab.url)) openPdf(sender.tab.id, msg.url);
        return undefined;
      }
      if (msg.t === 'report') { saveReport(msg.data, sender).then((ok) => sendResponse(!!ok), () => sendResponse(false)); return true; }
      // The question window asks for its text and gives the answer. Only that page of the extension may.
      if (msg.t === 'askGet' || msg.t === 'askAnswer' || msg.t === 'askPing') {
        if (!ownPage(sender) || sender.url.indexOf(api.runtime.getURL('ask/ask.html')) !== 0) return undefined;
        const q = questions.get(String(msg.id || ''));
        if (msg.t === 'askGet') sendResponse(q ? q.info : null);
        else if (msg.t === 'askAnswer') {
          // With choices, the answer is the id of one of them. Anything else is a no.
          const ids = q && Array.isArray(q.info.choices) ? q.info.choices.map((c) => c.id) : null;
          if (q) q.done(msg.yes !== true ? false : ids ? (ids.indexOf(msg.choice) >= 0 ? msg.choice : false) : true);
          sendResponse(!!q);
        }
        else sendResponse(!!q);
        return undefined;
      }
      // For the privacy page: what is kept in memory, and forgetting it at once.
      if (msg.t === 'memInfo') {
        if (!ownPage(sender)) return undefined;
        memGet({ history: [], reportKeys: [], readKeys: [] }).then((m) => sendResponse({ reports: (m.reportKeys || []).length, addresses: (m.history || []).length, reads: (m.readKeys || []).length }), () => sendResponse({ reports: 0, addresses: 0, reads: 0 }));
        return true;
      }
      if (msg.t === 'memForget') {
        if (!ownPage(sender)) return undefined;
        memGet({ reportKeys: [], readKeys: [] }).then((m) => memDel((m.reportKeys || []).concat(m.readKeys || [], ['history', 'reportKeys', 'readKeys', 'dictation']))).then(() => sendResponse(true), () => sendResponse(false));
        return true;
      }
      if (msg.t === 'dictateOpen') { dictateOpen(msg, sender).then(sendResponse, () => sendResponse(false)); return true; }
      // The dictation window asks what it is for, hands over the text, or says that it was cancelled. Only that page may.
      if (msg.t === 'dictateGet' || msg.t === 'dictateText' || msg.t === 'dictateDone') {
        if (!dictPage(sender)) return undefined;
        const id = String(msg.id || '');
        if (msg.t === 'dictateGet') dictGet(id).then((d) => sendResponse(d ? { label: d.label } : null), () => sendResponse(null));
        else if (msg.t === 'dictateText') dictateText(msg).then(sendResponse, () => sendResponse({ ok: false, why: 'gone' }));
        else dictGet(id).then((d) => dictEnd(d, true)).then(() => sendResponse(true), () => sendResponse(false));
        return true;
      }
      if (msg.t === 'readPut') { saveRead(msg.data, sender).then(sendResponse, () => sendResponse(false)); return true; }
      if (msg.t === 'readGet') { if (!ownPage(sender)) return undefined; getRead(msg.id).then(sendResponse, () => sendResponse(null)); return true; }
      if (msg.t === 'reportGet') { if (!ownPage(sender)) return undefined; getReport(msg.id).then(sendResponse, () => sendResponse({ data: null, history: [] })); return true; }
      if (msg.t === 'reportPut') { if (!ownPage(sender)) return undefined; putReport(msg.id, msg.data).then(sendResponse, () => sendResponse(false)); return true; }
      if (msg.t === 'spell') { unknownWords((msg.words || []).slice(0, 8000)).then(sendResponse, () => sendResponse([])); return true; }
      if (msg.t === 'selftestTabs') { pingTabs().then(sendResponse, () => sendResponse({ tabs: [], error: true })); return true; }
      if (msg.t === 'checkLinks') {
        if (!ownPage(sender)) return undefined;
        const urls = (Array.isArray(msg.urls) ? msg.urls : []).filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u)).slice(0, 300);
        // Private addresses are asked only when the checked page is on a private address itself.
        getReport(msg.id).then((r) => checkLinks(urls, !!(r.data && r.data.from && privateHost(hostOf(r.data.from))))).then(sendResponse, () => sendResponse({}));
        return true;
      }
      return undefined;
    }
  };
})();
