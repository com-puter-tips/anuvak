// Anuvak page checker: runs the rule set, gathers speed, privacy and visibility facts, draws
// overlays (headings, landmarks, tab order, alt text), applies vision simulations and scans further pages of the site.
(() => {
  'use strict';
  const AK = globalThis.__anuvak;
  if (!AK || AK.audit || !AK.isTop || (AK.isExt && !document.documentElement.hasAttribute('data-anuvak-checker'))) return;
  const A = AK.a11y, h = AK.h, clean = AK.clean;
  const T = (AK.audit = { els: [], overlays: {} });
  const WEIGHT = { error: 3, warning: 2, notice: 1 };
  const CATS = ['accessibility', 'content', 'seo', 'ux', 'privacy'];

  const cssPath = (el) => {
    const parts = [];
    for (let e = el; e && e.nodeType === 1 && parts.length < 5; e = e.parentElement) {
      if (e.id && /^[A-Za-z][\w-]*$/.test(e.id)) { parts.unshift('#' + e.id); break; }
      let p = e.localName;
      const sib = e.parentElement ? Array.from(e.parentElement.children).filter((c) => c.localName === e.localName) : [];
      if (sib.length > 1) p += ':nth-of-type(' + (sib.indexOf(e) + 1) + ')';
      parts.unshift(p);
    }
    return parts.join(' > ');
  };
  // The start tag of an element, for the report. A value that a site put into a text field in advance can be personal
  // (a name, an email address, a hidden token), so it is left out. The value of a button is its label and stays.
  const LABEL_TYPE = /^(submit|button|reset|image|checkbox|radio|range|color)$/;
  const snippet = (el) => {
    try {
      const c = el.cloneNode(false);
      if (c.localName === 'input' && c.hasAttribute('value') && !LABEL_TYPE.test((c.getAttribute('type') || 'text').toLowerCase())) c.setAttribute('value', '[removed]');
      const s = c.outerHTML;
      return s.length > 220 ? s.slice(0, 220) + ' ...' : s;
    } catch (e) { return el.localName; }
  };

  // Run every rule against a document. keep=true remembers the elements so the report can point at them.
  T.runRules = (doc, opts) => {
    opts = opts || {};
    A.resetCache();
    const issues = [], passed = [], score = {}, lost = {}, total = {};
    for (const r of AK.rules) {
      if (opts.static && r.live) continue;
      let found = [];
      try { found = r.run(doc) || []; } catch (e) { console.warn('[Anuvak] rule failed', r.id, e); continue; }
      total[r.cat] = (total[r.cat] || 0) + WEIGHT[r.sev];
      if (!found.length) { passed.push(r.id); continue; }
      lost[r.cat] = (lost[r.cat] || 0) + WEIGHT[r.sev];
      const items = found.slice(0, 40).map((f) => {
        const el = f && f.nodeType === 1 ? f : f && f.el, item = { note: (f && f.note) || '' };
        if (el && el.nodeType === 1) {
          item.sel = cssPath(el); item.html = snippet(el);
          if (opts.keep) { item.i = T.els.length; T.els.push(el); }
        }
        return item;
      });
      issues.push({ id: r.id, cat: r.cat, sev: r.sev, wcag: r.wcag, level: r.level, title: r.title, help: r.help, count: found.length, items });
    }
    for (const c of CATS) score[c] = total[c] ? Math.round(100 * (1 - (lost[c] || 0) / total[c])) : null;
    const counts = { error: 0, warning: 0, notice: 0 };
    for (const i of issues) counts[i.sev] += i.count;
    return { issues, passed, scores: score, counts, checks: issues.length + passed.length };
  };

  // ----- facts gathered outside the rule set -----
  const TRACKERS = ['google-analytics.com', 'googletagmanager.com', 'doubleclick.net', 'googlesyndication.com', 'facebook.net', 'facebook.com/tr', 'hotjar.com',
    'clarity.ms', 'segment.com', 'segment.io', 'mixpanel.com', 'licdn.com', 'tiktok.com', 'ads-twitter.com', 'bat.bing.com', 'hs-scripts.com', 'hs-analytics.net',
    'amplitude.com', 'fullstory.com', 'optimizely.com', 'criteo.com', 'taboola.com', 'outbrain.com', 'scorecardresearch.com', 'quantserve.com', 'adnxs.com', 'matomo.cloud', 'plausible.io'];
  const CONSENT = '#onetrust-banner-sdk,#onetrust-consent-sdk,#CybotCookiebotDialog,#truste-consent-track,.osano-cm-window,#didomi-host,#usercentrics-root,.cc-window,#cookie-banner,#cookie-consent,[id*=cookie i][role=dialog],[class*=cookie-banner i],[class*=cookie-consent i],[class*=consent-banner i],[aria-label*=cookie i]';
  let lcp = 0, cls = 0;
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
  } catch (e) { /* metrics not supported in this browser */ }

  const speedFacts = (extra) => {
    const nav = performance.getEntriesByType('navigation')[0], res = performance.getEntriesByType('resource');
    const out = { requests: res.length + 1, bytes: res.reduce((n, r) => n + (r.transferSize || 0), nav ? nav.transferSize || 0 : 0), elements: document.getElementsByTagName('*').length };
    if (nav) { out.ttfb = Math.round(nav.responseStart); out.domReady = Math.round(nav.domContentLoadedEventEnd); out.load = Math.round(nav.loadEventEnd); }
    if (lcp) out.lcp = Math.round(lcp);
    out.cls = Math.round(cls * 1000) / 1000;
    const add = (sev, title, help, text) => extra.push({ id: 'speed-' + extra.length, cat: 'ux', sev, wcag: '', level: '', title, help, count: 1, items: [{ note: text }] });
    if (out.load > 4000) add(out.load > 8000 ? 'error' : 'warning', 'The page loads slowly', 'Reduce page weight, defer scripts and optimize images.', 'Load finished after ' + (out.load / 1000).toFixed(1) + ' seconds.');
    if (out.lcp > 2500) add('warning', 'The main content appears late', 'Aim for a largest contentful paint under 2.5 seconds.', 'Largest contentful paint at ' + (out.lcp / 1000).toFixed(1) + ' seconds.');
    if (out.cls > 0.1) add('warning', 'The layout shifts while loading', 'Reserve space for images, ads and embeds. Aim for a layout shift score under 0.1.', 'Cumulative layout shift ' + out.cls + '.');
    if (out.ttfb > 800) add('notice', 'The server responds slowly', 'Aim for a first byte in under 0.8 seconds.', 'First byte after ' + out.ttfb + ' milliseconds.');
    if (out.bytes > 3e6) add('warning', 'The page is heavy', 'Keep the transferred size under about 3 megabytes.', (out.bytes / 1e6).toFixed(1) + ' megabytes transferred.');
    if (out.requests > 120) add('notice', 'The page makes many requests', 'Combine files and remove unused resources.', out.requests + ' requests.');
    return out;
  };
  const privacyFacts = (extra) => {
    const host = location.hostname, hosts = new Set();
    for (const r of performance.getEntriesByType('resource')) { try { const u = new URL(r.name); if (u.hostname && u.hostname !== host && !u.hostname.endsWith('.' + host.replace(/^www\./, ''))) hosts.add(u.hostname); } catch (e) { /* ignore */ } }
    const third = Array.from(hosts).sort(), urls = performance.getEntriesByType('resource').map((r) => r.name);
    const trackers = TRACKERS.filter((t) => urls.some((u) => u.includes(t)));
    const cookies = document.cookie ? document.cookie.split(';').map((c) => c.split('=')[0].trim()).filter(Boolean) : [];
    let storageKeys = 0;
    try { storageKeys = localStorage.length; } catch (e) { storageKeys = 0; }
    let banner = false;
    try { banner = !!document.querySelector(CONSENT); } catch (e) { banner = false; }
    if (trackers.length && !banner) extra.push({ id: 'tracking-consent', cat: 'privacy', sev: 'warning', wcag: '', level: '', title: 'Tracking services load and no consent banner was found',
      help: 'Ask for consent before loading analytics or advertising where the law requires it.', count: trackers.length, items: trackers.map((t) => ({ note: t })) });
    return { thirdParties: third, trackers, cookies, storageKeys, consentBanner: banner };
  };
  const BOTS = ['GPTBot', 'ChatGPT-User', 'OAI-SearchBot', 'ClaudeBot', 'Claude-User', 'PerplexityBot', 'Google-Extended', 'CCBot', 'Bingbot', 'Googlebot'];
  // Does robots.txt close the whole site to this crawler? A group for the crawler wins over the * group.
  const robotsBlocks = (txt, bot) => {
    const verdict = (agent) => {
      let inGroup = false, sawRule = false, found = false, blocked = false;
      for (const raw of txt.split(/\r?\n/)) {
        const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(raw.replace(/#.*/, '').trim());
        if (!m) continue;
        const k = m[1].toLowerCase(), v = m[2].trim();
        if (k === 'user-agent') {
          if (sawRule) { inGroup = false; sawRule = false; }
          if (v.toLowerCase() === agent) { inGroup = true; found = true; }
        } else if (k === 'disallow' || k === 'allow') {
          sawRule = true;
          if (inGroup && v === '/') blocked = k === 'disallow';
        }
      }
      return { found, blocked };
    };
    const own = verdict(bot.toLowerCase());
    return own.found ? own.blocked : verdict('*').blocked;
  };
  const text = async (path) => { try { const r = await fetch(new URL(path, location.origin), { credentials: 'omit' }); return r.ok && !/html/i.test(r.headers.get('content-type') || '') ? await r.text() : null; } catch (e) { return null; } };
  const visibilityFacts = async (extra) => {
    if (!/^https?:$/.test(location.protocol)) return null;
    const [robots, llms] = await Promise.all([text('/robots.txt'), text('/llms.txt')]);
    const blocked = robots ? BOTS.filter((b) => robotsBlocks(robots, b)) : [];
    const sitemap = robots ? (/^sitemap\s*:\s*(\S+)/im.exec(robots) || [])[1] || '' : '';
    const add = (sev, title, help, t) => extra.push({ id: 'vis-' + extra.length, cat: 'seo', sev, wcag: '', level: '', title, help, count: 1, items: [{ note: t }] });
    if (!robots) add('notice', 'No robots.txt file', 'Add a robots.txt at the site root to tell crawlers what they may fetch.', 'robots.txt was not found.');
    if (blocked.includes('Googlebot') || blocked.includes('Bingbot')) add('warning', 'robots.txt blocks a search engine from the whole site', 'Check that this is intended.', 'Blocked: ' + blocked.filter((b) => /Googlebot|Bingbot/.test(b)).join(', '));
    if (robots && !sitemap) add('notice', 'robots.txt does not name a sitemap', 'Add a Sitemap line so crawlers can find every page.', 'No Sitemap entry in robots.txt.');
    return { robots: !!robots, llms: !!llms, sitemap, blockedBots: blocked, aiBlocked: blocked.filter((b) => !/Googlebot|Bingbot/.test(b)), noai: /noai/i.test(AK.metaOf(document, 'robots')) };
  };

  // Spelling: lower case words from the main text are looked up in an English word list held by the background worker.
  // Capitalized words (names) and anything inside code are skipped to keep false alarms down.
  const spellingFacts = async (extra) => {
    if (!/^en/i.test(document.documentElement.getAttribute('lang') || 'en')) return;
    const rootEl = document.querySelector('main,[role=main],article') || document.body;
    if (!rootEl) return;
    const counts = new Map(), w = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n && counts.size < 8000; n = w.nextNode()) {
      const p = n.parentElement;
      if (!p || p.closest('code,pre,kbd,samp,var,script,style,noscript,textarea,[aria-hidden=true],[lang]:not(html):not([lang^=en])') || (AK.uiHost && AK.uiHost.contains(p))) continue;
      for (const m of n.data.matchAll(/(?<![\w@./-])[a-z][a-z'’]{2,22}[a-z](?![\w@/-]|\.[a-z])/g)) {
        const word = m[0].replace(/’/g, "'");
        counts.set(word, (counts.get(word) || 0) + 1);
      }
    }
    if (!counts.size) return;
    const unknown = await AK.send({ t: 'spell', words: [...counts.keys()] });
    if (!unknown || !unknown.length) return;
    extra.push({ id: 'spelling', cat: 'content', sev: 'notice', wcag: '', level: '', title: 'Possible spelling mistakes',
      help: 'Check these words. Technical terms and unusual words can be listed even when they are correct.', count: unknown.length,
      items: unknown.slice(0, 40).map((x) => ({ note: x + (counts.get(x) > 1 ? ' (' + counts.get(x) + ' times)' : '') })) });
  };

  // ----- single page apps: views that change without a page load -----
  // When the address changes with no load, a screen reader user hears nothing unless the page moves
  // focus or announces the change. Each such change is recorded so the page check can report it.
  T.routes = [];
  const LIVE = '[aria-live]:not([aria-live=off]),[role=alert],[role=status],[role=log],output';
  const viewOf = (u) => { try { const x = new URL(u); return x.origin + x.pathname + x.search + (/^#[!/]/.test(x.hash) ? x.hash : ''); } catch (e) { return u; } };
  let seenUrl = location.href, seenTitle = document.title, titleTimer = 0, pending = null;
  // Remember the title of the current view shortly after the page settles, so a later view change can be compared with it.
  const refreshTitle = () => { titleTimer = 0; if (!pending && viewOf(location.href) === viewOf(seenUrl)) seenTitle = document.title; };
  document.addEventListener('DOMContentLoaded', refreshTitle, { once: true });
  window.addEventListener('load', refreshTitle, { once: true });
  const routeCheck = (records) => {
    if (!AK.isTop) return;
    if (!pending && !titleTimer) titleTimer = setTimeout(refreshTitle, 600);
    if (!pending && viewOf(location.href) !== viewOf(seenUrl)) {
      const rec = (pending = { from: seenUrl, to: location.href, time: Date.now(), announced: false }), title = seenTitle, focus = AK.activeEl();
      seenUrl = location.href;
      setTimeout(() => {
        const now = AK.activeEl();
        rec.titleChanged = document.title !== title;
        rec.focusMoved = !!now && now !== focus && now !== document.body;
        seenTitle = document.title;
        pending = null;
        T.routes.push(rec);
        if (T.routes.length > 20) T.routes.shift();
      }, 1500);
    }
    if (pending && records) {
      for (const r of records) { const el = r.target.nodeType === 1 ? r.target : r.target.parentElement; if (el && el.closest(LIVE)) { pending.announced = true; break; } }
    }
  };
  AK.on('mutated', routeCheck);
  window.addEventListener('popstate', () => setTimeout(routeCheck, 0));
  const routeFacts = (extra) => {
    const note = (r) => ({ note: 'From ' + r.from + ' to ' + r.to });
    const silent = T.routes.filter((r) => !r.focusMoved && !r.announced), untitled = T.routes.filter((r) => !r.titleChanged);
    if (silent.length) extra.push({ id: 'route-silent', cat: 'accessibility', sev: 'warning', wcag: '4.1.3', level: 'AA', title: 'The view changed without a page load and nothing told a screen reader',
      help: 'After in-page navigation, move focus to the heading of the new view or announce the new view in a live region.', count: silent.length, items: silent.slice(-10).map(note) });
    if (untitled.length) extra.push({ id: 'route-title', cat: 'accessibility', sev: 'warning', wcag: '2.4.2', level: 'A', title: 'The view changed but the page title stayed the same',
      help: 'Give every view its own document title so tabs, history and screen readers can tell views apart.', count: untitled.length, items: untitled.slice(-10).map(note) });
  };

  // ----- evidence for the checks only a person can make -----
  const FIELDS = 'input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]):not([type=image]),select,textarea,[role=textbox],[role=combobox],[role=checkbox],[role=radio],[role=switch],[role=slider],[role=spinbutton]';
  const manualFacts = () => {
    const keep = (el) => { T.els.push(el); return T.els.length - 1; };
    const vis = (sel) => Array.from(document.querySelectorAll(sel)).filter((e) => e !== AK.uiHost && !A.isHidden(e));
    const cut = (t, n) => { t = AK.clean(t); return t.length > n ? t.slice(0, n) + ' ...' : t; };
    const file = (e) => { const s = e.currentSrc || e.getAttribute('src') || ''; return /^data:/.test(s) ? 'embedded image' : s.split(/[?#]/)[0].split('/').pop(); };
    const seen = new Set();
    const tab = vis('a[href],button,input,select,textarea,summary,iframe,[tabindex],[contenteditable=""],[contenteditable=true]').filter((e) => A.isFocusable(e) && e.tabIndex >= 0);
    const ordered = tab.filter((e) => e.tabIndex > 0).sort((a, b) => a.tabIndex - b.tabIndex).concat(tab.filter((e) => e.tabIndex === 0));
    let endless = 0;
    try { endless = document.getAnimations().filter((a) => a.effect && a.effect.getComputedTiming().iterations === Infinity && a.playState === 'running').length; } catch (e) { endless = 0; }
    return {
      title: document.title, lang: document.documentElement.getAttribute('lang') || '',
      langParts: Array.from(document.querySelectorAll('[lang]')).filter((e) => e !== document.documentElement).length,
      live: vis(LIVE).length, routes: T.routes.slice(-10),
      moving: vis('marquee,blink,video[autoplay],audio[autoplay]').length + endless,
      images: vis('img,[role=img],input[type=image]').map((e) => [e, A.name(e)]).filter((x) => x[1]).slice(0, 40).map((x) => ({ text: cut(x[1], 160), note: file(x[0]), i: keep(x[0]) })),
      media: vis('video,audio').slice(0, 20).map((e) => ({ text: e.localName + (e.querySelector('track[kind=captions],track[kind=subtitles]') ? ', has a caption track' : ', no caption track') +
        (e.autoplay ? ', starts by itself' : '') + (e.controls ? '' : ', no browser controls'), i: keep(e) }))
        .concat(vis('iframe[src*="youtube"],iframe[src*="youtu.be"],iframe[src*="vimeo"]').slice(0, 10).map((e) => ({ text: 'embedded video player: ' + cut(e.getAttribute('title') || e.src, 80), i: keep(e) }))),
      headings: vis('h1,h2,h3,h4,h5,h6,[role=heading]').slice(0, 60).map((e) => ({ text: 'Level ' + A.level(e, A.role(e)) + ': ' + (cut(A.name(e), 120) || '(empty)'), i: keep(e) })),
      links: vis('a[href],[role=link]').map((e) => [e, cut(A.name(e), 100) || '(no name)']).filter((x) => !seen.has(x[1].toLowerCase()) && seen.add(x[1].toLowerCase())).slice(0, 60).map((x) => ({ text: x[1], i: keep(x[0]) })),
      fields: vis(FIELDS).slice(0, 40).map((e) => ({ text: (cut(A.name(e), 100) || '(no name)') + ', ' + A.roleLabel(e) + (e.required || e.getAttribute('aria-required') === 'true' ? ', required' : ''), i: keep(e) })),
      tabStops: ordered.slice(0, 40).map((e, n) => ({ text: (n + 1) + '. ' + (cut(A.name(e), 80) || '(no name)') + ', ' + (A.roleLabel(e) || e.localName), i: keep(e) }))
    };
  };

  T.run = async () => {
    T.els = [];
    const res = T.runRules(document, { keep: true }), extra = [];
    const speed = speedFacts(extra), privacy = privacyFacts(extra), visibility = await visibilityFacts(extra);
    await spellingFacts(extra);
    routeFacts(extra);
    res.issues.push(...extra);
    for (const e of extra) res.counts[e.sev] += e.count;
    const links = Array.from(new Set(Array.from(document.querySelectorAll('a[href]')).map((a) => a.href.split('#')[0]).filter((u) => /^https?:/.test(u)))).slice(0, 300);
    const st = AK.textStats(document);
    return Object.assign(res, {
      url: location.href, title: document.title, time: Date.now(), links, speed, privacy, visibility,
      text: st, manual: manualFacts(),
      page: { headings: document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role=heading]').length, links: document.querySelectorAll('a[href]').length,
        images: document.querySelectorAll('img').length, forms: document.querySelectorAll('form').length, lang: document.documentElement.getAttribute('lang') || '',
        description: AK.metaOf(document, 'description') }
    });
  };
  T.runAndReport = async () => {
    AK.reader.say(['checking the page']);
    const data = await T.run();
    const n = data.counts.error + data.counts.warning;
    AK.reader.say([data.counts.error + ' errors and ' + data.counts.warning + ' warnings found', 'accessibility score ' + data.scores.accessibility + ' out of 100', 'opening the report in a new tab']);
    await AK.send({ t: 'report', data });
    return n;
  };

  // Scan more pages of the same site with the rules that do not need layout.
  T.scanSite = async (max) => {
    const origin = location.origin, here = location.href.split('#')[0], seen = new Set([here]), queue = [], out = [];
    const enqueue = (href, base) => { try { const u = new URL(href, base); u.hash = ''; if (u.origin === origin && !seen.has(u.href) && !/\.(pdf|zip|png|jpe?g|gif|svg|webp|mp4|mp3|docx?|xlsx?|pptx?|css|js|xml|json)$/i.test(u.pathname)) { seen.add(u.href); queue.push(u.href); } } catch (e) { /* bad link */ } };
    document.querySelectorAll('a[href]').forEach((a) => enqueue(a.getAttribute('href'), here));
    while (queue.length && out.length < max) {
      const url = queue.shift();
      try {
        const res = await fetch(url, { credentials: 'same-origin' });
        if (!res.ok || !/html/i.test(res.headers.get('content-type') || '')) { out.push({ url, status: res.status }); continue; }
        const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
        const r = T.runRules(doc, { static: true });
        out.push({ url, status: res.status, title: doc.title, errors: r.counts.error, warnings: r.counts.warning, score: r.scores.accessibility, top: r.issues.filter((i) => i.sev === 'error').slice(0, 5).map((i) => i.title + ' (' + i.count + ')') });
        doc.querySelectorAll('a[href]').forEach((a) => enqueue(a.getAttribute('href'), url));
      } catch (e) { out.push({ url, status: 0 }); }
    }
    A.resetCache();
    return { pages: out, more: queue.length };
  };

  // ----- on-page marks -----
  const BOX = 'position: fixed; box-sizing: border-box; pointer-events: none; ';
  const TAG = 'position: absolute; left: -2px; top: -20px; padding: 1px 6px; border-radius: 4px 4px 0 0; white-space: nowrap; max-width: 60vw; overflow: hidden; text-overflow: ellipsis; font: 600 12px/1.4 system-ui, sans-serif; color: #fff; ';
  const layerFor = (name) => { let l = T.overlays[name]; if (!l) { l = T.overlays[name] = { on: false, box: h('div', {}) }; AK.ui.layer.appendChild(l.box); } return l; };
  const mark = (parent, el, color, label, inside) => {
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) return;
    if (r.bottom < -50 || r.top > innerHeight + 50) return;
    parent.appendChild(h('div', { css: BOX + 'left: ' + r.left + 'px; top: ' + r.top + 'px; width: ' + r.width + 'px; height: ' + r.height + 'px; outline: 2px solid ' + color + '; outline-offset: 1px;' },
      h('span', { css: TAG + 'background: ' + color + ';' + (inside || r.top < 22 ? ' top: 0;' : ''), text: label })));
  };
  const SOURCES = {
    headings: () => Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role=heading]')).filter((e) => !A.isHidden(e)).map((e) => [e, '#6d28d9', 'H' + A.level(e, 'heading')]),
    landmarks: () => Array.from(document.querySelectorAll('header,nav,main,aside,footer,section,form,search,[role]')).filter((e) => A.LANDMARKS.has(A.role(e)) && !A.isHidden(e)).map((e) => [e, '#0f766e', A.containerEnter(e), true]),
    taborder: () => Array.from(document.querySelectorAll('a[href],button,input,select,textarea,summary,iframe,[tabindex],[contenteditable]')).filter((e) => e.tabIndex >= 0 && !e.disabled && e.getClientRects().length && !A.isHidden(e))
      .map((e, i) => [e, e.tabIndex > 0 ? '#b91c1c' : '#1d4ed8', String(i + 1) + (e.tabIndex > 0 ? ' (tabindex ' + e.tabIndex + ')' : '')]),
    alt: () => Array.from(document.querySelectorAll('img,svg[role=img],input[type=image]')).filter((e) => !A.isHidden(e)).map((e) => {
      const role = A.role(e), name = A.name(e);
      return role === 'presentation' ? [e, '#52525b', 'decorative'] : name ? [e, '#15803d', 'alt: ' + name] : [e, '#b91c1c', 'MISSING ALT'];
    })
  };
  const draw = () => {
    A.resetCache();
    for (const name in T.overlays) {
      const l = T.overlays[name];
      l.box.textContent = '';
      if (l.on && SOURCES[name]) for (const [el, color, label, inside] of SOURCES[name]()) mark(l.box, el, color, label, inside);
    }
    if (T.flash && T.flash.el.isConnected) mark(layerFor('flash').box, T.flash.el, '#dc2626', T.flash.label);
  };
  T.setOverlay = (name, on) => { layerFor(name).on = !!on; draw(); };
  T.overlayState = () => { const o = {}; for (const k in SOURCES) o[k] = !!(T.overlays[k] && T.overlays[k].on); return o; };
  let redraw = 0;
  const later = () => { if (!redraw) redraw = setTimeout(() => { redraw = 0; draw(); }, 120); };
  AK.on('layout', draw);
  AK.on('mutated', () => { if (Object.values(T.overlays).some((l) => l.on)) later(); });

  // Point at the element behind a report item: scroll to it, outline it, and move the reading cursor there.
  T.show = (i) => {
    const el = T.els[i];
    if (!el || !el.isConnected) { AK.reader.say(['that element is no longer on the page']); return false; }
    try { el.scrollIntoView({ block: 'center', behavior: 'instant' }); } catch (e) { el.scrollIntoView(); }
    T.flash = { el, label: 'Issue' };
    layerFor('flash');
    draw();
    clearTimeout(T.flashTimer);
    T.flashTimer = setTimeout(() => { T.flash = null; draw(); }, 8000);
    if (AK.settings.enabled) AK.reader.moveToNode(el, true);
    return true;
  };

  // ----- vision simulations -----
  const MATRIX = {
    protanopia: '0.567 0.433 0 0 0 0.558 0.442 0 0 0 0 0.242 0.758 0 0 0 0 0 1 0',
    deuteranopia: '0.625 0.375 0 0 0 0.7 0.3 0 0 0 0 0.3 0.7 0 0 0 0 0 1 0',
    tritanopia: '0.95 0.05 0 0 0 0 0.433 0.567 0 0 0 0.475 0.525 0 0 0 0 0 1 0',
    achromatopsia: '0.299 0.587 0.114 0 0 0.299 0.587 0.114 0 0 0.299 0.587 0.114 0 0 0 0 0 1 0'
  };
  const CSS_SIM = { blur: 'blur(2.5px)', lowcontrast: 'contrast(0.45) brightness(1.15)', cataract: 'blur(1.4px) contrast(0.7) sepia(0.35) brightness(1.1)' };
  let simSvg = null, tunnel = null, dys = null, prevFilter = null;
  const onTunnel = (e) => { if (tunnel) tunnel.style.background = 'radial-gradient(circle 170px at ' + e.clientX + 'px ' + e.clientY + 'px, transparent 0, transparent 55%, #000 100%)'; };
  const stopDyslexia = () => { if (!dys) return; clearInterval(dys.timer); for (const [n, t] of dys.nodes) if (n.isConnected) n.data = t; dys = null; };
  const startDyslexia = () => {
    const nodes = new Map(), w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n && nodes.size < 2500; n = w.nextNode()) {
      const p = n.parentElement;
      if (p && n.data.trim().length > 3 && !/^(script|style|textarea|noscript|title)$/.test(p.localName) && !(AK.uiHost && AK.uiHost.contains(p))) nodes.set(n, n.data);
    }
    const scramble = (word) => { if (word.length < 4 || Math.random() > 0.3) return word; const i = 1 + Math.floor(Math.random() * (word.length - 3)); return word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2); };
    const tick = () => { for (const [n, t] of nodes) if (n.isConnected) n.data = t.replace(/[\p{L}]{4,}/gu, scramble); };
    dys = { nodes, timer: setInterval(tick, 900) };
    tick();
  };
  T.simulate = (name) => {
    const root = document.documentElement;
    if (prevFilter !== null) { root.style.filter = prevFilter; prevFilter = null; }
    if (tunnel) { tunnel.remove(); tunnel = null; window.removeEventListener('mousemove', onTunnel, true); }
    stopDyslexia();
    if (!name || name === 'none') return;
    if (MATRIX[name]) {
      if (!simSvg) {
        const NS = 'http://www.w3.org/2000/svg';
        simSvg = document.createElementNS(NS, 'svg');
        simSvg.setAttribute('aria-hidden', 'true');
        simSvg.style.cssText = 'position: absolute; width: 0; height: 0; overflow: hidden;';
        for (const k in MATRIX) {
          const f = document.createElementNS(NS, 'filter'), m = document.createElementNS(NS, 'feColorMatrix');
          f.setAttribute('id', 'anuvak-sim-' + k);
          f.setAttribute('color-interpolation-filters', 'sRGB');
          m.setAttribute('type', 'matrix');
          m.setAttribute('values', MATRIX[k]);
          f.appendChild(m);
          simSvg.appendChild(f);
        }
        root.appendChild(simSvg);
      }
      prevFilter = root.style.filter; root.style.filter = 'url(#anuvak-sim-' + name + ')';
    } else if (CSS_SIM[name]) { prevFilter = root.style.filter; root.style.filter = CSS_SIM[name]; }
    else if (name === 'tunnel') {
      tunnel = h('div', { css: 'position: fixed; left: 0; top: 0; width: 100vw; height: 100vh; pointer-events: none; background: radial-gradient(circle 170px at 50% 50%, transparent 0, transparent 55%, #000 100%);' });
      AK.ui.root.appendChild(tunnel);
      window.addEventListener('mousemove', onTunnel, true);
    } else if (name === 'dyslexia') startDyslexia();
  };
  AK.on('settings', (d) => { if ('simulation' in d) T.simulate(d.simulation); });
  AK.on('ready', () => { if (AK.settings.simulation && AK.settings.simulation !== 'none') T.simulate(AK.settings.simulation); });

  // ----- messages from the popup and the report page -----
  try {
    AK.api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
      if (!msg || msg.via !== 'bg' || !AK.ready) return undefined;
      switch (msg.t) {
        case 'overlay': T.setOverlay(msg.name, msg.on); sendResponse(T.overlayState()); break;
        case 'overlayState': sendResponse(T.overlayState()); break;
        case 'showIssue': sendResponse(T.show(msg.i)); break;
        case 'runAudit': T.run().then(sendResponse); return true;
        case 'scanSite': T.scanSite(AK.clamp(msg.max || 10, 1, 100)).then(sendResponse); return true;
      }
      return undefined;
    });
  } catch (e) { /* no runtime */ }
})();
