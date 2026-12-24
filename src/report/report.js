// Anuvak report page: shows the result of a page check, points back at elements on the page,
// checks links, scans more pages, drafts an accessibility statement and exports the findings.
(() => {
  'use strict';
  const AK = globalThis.__anuvak, api = AK.api, h = AK.h;
  const root = document.getElementById('report');
  const CAT = { accessibility: 'Accessibility', content: 'Content', seo: 'SEO and visibility', ux: 'User experience and speed', privacy: 'Privacy and compliance' };
  const SEV = { error: 'Error', warning: 'Warning', notice: 'Notice' };
  const tone = (n) => (n == null ? 'muted' : n >= 90 ? 'good' : n >= 70 ? 'warn' : 'bad');
  const status = h('p', { role: 'status', className: 'muted' });
  const say = (t) => { status.textContent = t; };
  const toTab = (data, msg) => api.tabs.sendMessage(data.tabId, Object.assign({ via: 'bg' }, msg), { frameId: 0 });

  const download = (name, type, text) => {
    const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
    document.body.appendChild(a);
    a.click();
    a.remove();
  };
  const csv = (data) => {
    const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const rows = [['Category', 'Severity', 'WCAG', 'Level', 'Check', 'Count', 'Detail', 'Selector']];
    for (const i of data.issues) for (const it of i.items) rows.push([CAT[i.cat], SEV[i.sev], i.wcag, i.level, i.title, i.count, it.note, it.sel]);
    const res = data.manualResults || {};
    for (const m of MANUAL) { const r = res[m.id] || {}; rows.push(['Manual review', RESULT[r.result || 'todo'], m.wcag, '', m.q, '', r.note || '', '']); }
    return rows.map((r) => r.map(q).join(',')).join('\r\n');
  };
  const statement = (data) => {
    const site = (() => { try { return new URL(data.url).origin; } catch (e) { return data.url; } })();
    const errs = data.issues.filter((i) => i.cat === 'accessibility' && i.sev === 'error');
    const res = data.manualResults || {}, done = MANUAL.filter((m) => res[m.id] && res[m.id].result && res[m.id].result !== 'todo'), failed = done.filter((m) => res[m.id].result === 'fail');
    return [
      'Accessibility statement for ' + site,
      '',
      'We want everyone to be able to use this website. Our goal is to meet the Web Content Accessibility Guidelines (WCAG) 2.2 at level AA.',
      '',
      'Conformance status',
      errs.length || failed.length ? 'This website is partially conformant with WCAG 2.2 level AA. Some parts of the content do not yet meet the standard.'
        : 'An automated check found no errors against WCAG 2.2 level A and AA. Automated checks cover only part of the standard, so manual testing is still required before claiming conformance.',
      '',
      errs.length || failed.length ? 'Known issues' : '',
      ...errs.map((i) => '- ' + i.title + (i.wcag ? ' (WCAG ' + i.wcag + ')' : '') + '. We are working to fix this.'),
      ...failed.map((m) => '- Manual check failed: ' + m.q + (res[m.id].note ? ' ' + res[m.id].note : '')),
      '',
      'How this was assessed',
      'This statement is based on an automated check of ' + data.url + ' on ' + new Date(data.time).toDateString() + ' with the Anuvak browser extension' + (done.length ? ' and a manual review in which ' + done.length + ' of ' + MANUAL.length + ' checks were completed.' : '. No manual review has been recorded, so conformance cannot be claimed yet.') + ' [Add any other testing or audits here.]',
      '',
      'Feedback and contact',
      'If you find a barrier on this website, contact us at [your email or phone]. We aim to reply within [number] working days.',
      '',
      'This statement was prepared on ' + new Date().toDateString() + '. [Review it before publishing.]'
    ].filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');
  };

  const facts = (title, pairs) => h('section', { className: 'card' }, h('h3', { text: title, css: 'margin-top: 0;' }),
    h('table', {}, h('tbody', {}, pairs.filter((p) => p[1] !== undefined && p[1] !== null && p[1] !== '').map(([k, v]) => h('tr', {}, h('th', { scope: 'row', text: k }), h('td', { text: String(v) }))))));
  const secs = (ms) => (ms == null ? undefined : (ms / 1000).toFixed(1) + ' s');

  // ----- what to fix first: a work list built on this device from the findings -----
  const RANK = { error: 0, warning: 1, notice: 2 }, LEVEL = { A: 0, AA: 1, AAA: 2 };
  const fixOrder = (data) => data.issues.filter((i) => i.cat === 'accessibility').sort((a, b) => (RANK[a.sev] - RANK[b.sev]) || ((LEVEL[a.level] == null ? 3 : LEVEL[a.level]) - (LEVEL[b.level] == null ? 3 : LEVEL[b.level])) || (b.count - a.count));
  const places = (n) => n + (n === 1 ? ' place' : ' places');
  const fixText = (data) => {
    const list = fixOrder(data), out = ['Accessibility fix list for ' + (data.title || 'Untitled page'), data.url, 'Checked ' + new Date(data.time).toDateString() + ' with the Anuvak page checker. Automated checks find only part of the problems.', ''];
    list.forEach((i, n) => {
      out.push((n + 1) + '. [' + SEV[i.sev] + '] ' + i.title + (i.wcag ? ' (WCAG ' + i.wcag + ', level ' + i.level + ')' : '') + ': ' + places(i.count));
      out.push('   How to fix: ' + i.help);
      i.items.slice(0, 5).forEach((it) => { if (it.sel) out.push('   Where: ' + it.sel + (it.note ? '  (' + it.note + ')' : '')); });
      if (i.count > 5) out.push('   and ' + (i.count - Math.min(5, i.items.length)) + ' more');
      out.push('');
    });
    if (!list.length) out.push('No accessibility problems were found by the automated checks.');
    return out.join('\n');
  };

  // ----- AI advice, only while AI help is on. The answer is shown as plain text and spoken, and nothing in it is run. -----
  const I = AK.ai;
  const aiState = async () => { try { const st = I && (await I.ask({ op: 'status' })); return st && (st.mode === 'device' || st.mode === 'key') ? st : null; } catch (e) { return null; } };
  const askAi = async (btn, out, msg, thing) => {
    const st = await aiState();
    if (!st) { say('AI help is off. To turn it on, open the Anuvak options and go to AI help.'); return; }
    if (st.block) { say(I.why({ why: st.block })); return; }
    btn.disabled = true;
    try {
      if (st.mode === 'key') {
        if (st.ask && st.askWhere !== 'window') {
          const yes = await I.confirm('Send ' + thing + ' to ' + st.name + '?');
          if (!yes) { say('Nothing was sent.'); return; }
        }
        say(st.ask && st.askWhere === 'window' ? 'A window of Anuvak asks whether to send ' + thing + ' to ' + st.name + '.' : 'Sending ' + thing + ' to ' + st.name + '.');
      } else say('Asking the AI on this computer. Nothing leaves it.');
      const res = await I.ask(Object.assign({ lang: I.lang() }, msg));
      if (!res || !res.ok) { say(I.why(res)); return; }
      out.textContent = '';
      out.append(h('p', { className: 'muted', text: 'AI advice from ' + (res.by === 'device' ? 'the model on this computer' : res.by) + '. It can be wrong: check it before you use it.' }),
        h('pre', { className: 'advice', lang: res.lang || 'en', text: res.text }));
      say('AI advice added.');
      if (AK.settings.enabled) I.answer('advice', res);
    } finally { btn.disabled = false; }
  };
  const adviceFor = (i) => {
    const out = h('div', { className: 'advice-box' });
    const btn = h('button', { type: 'button', className: 'ai-fix', text: 'Ask AI how to fix this', onclick: () => {
      const items = AK.settings.aiFixCode !== false ? i.items.filter((it) => it.html || it.note).slice(0, 3).map((it) => ({ html: AK.safeCode(it.html), note: it.note || '' })) : [];
      const n = items.filter((it) => it.html).length;
      askAi(btn, out, { op: 'advise', rule: { title: i.title, help: i.help, wcag: i.wcag, level: i.level, sev: i.sev, count: i.count }, items },
        n ? 'the rule and ' + n + (n === 1 ? ' piece' : ' pieces') + ' of code from the page' : 'the rule, without code or text of the page');
    } });
    return h('div', { className: 'ai-only', hidden: true }, btn, out);
  };
  const fixSection = (data) => {
    const list = fixOrder(data), out = h('div', { className: 'advice-box' }), box = h('div', {});
    const planBtn = h('button', { type: 'button', id: 'fix-plan', text: 'Ask AI for a fix plan', onclick: () => askAi(planBtn, out,
      { op: 'plan', issues: list.map((i) => ({ sev: i.sev, title: i.title, wcag: i.wcag, level: i.level, count: i.count })) }, 'the list of findings, without code or text of the page') });
    return h('section', { id: 'fix-first' }, h('h2', { text: 'What to fix first (' + list.length + ')' }),
      h('p', { className: 'muted', text: 'This list is made on your device from the accessibility findings below: errors first, then the stricter WCAG level, then what occurs most often. Nothing is sent anywhere.' }),
      list.length ? h('ol', { id: 'fix-list' }, list.slice(0, 10).map((i) => h('li', {}, h('strong', { text: SEV[i.sev] + ': ' + i.title }), ' ' + places(i.count) + (i.wcag ? ', WCAG ' + i.wcag + ' level ' + i.level : '') + '. ',
        h('span', { text: i.help }), i.items[0] && i.items[0].sel ? h('div', {}, 'First place: ', h('code', { text: i.items[0].sel })) : null)))
        : h('p', { text: 'The automated checks found no accessibility problems. Complete the manual review below.' }),
      list.length > 10 ? h('p', { className: 'muted', text: 'Showing the first 10 of ' + list.length + '. The fix list as text has all of them.' }) : null,
      h('div', { className: 'row' },
        h('button', { type: 'button', id: 'fix-text-btn', text: 'Fix list as text', onclick: async () => {
          const text = fixText(data);
          box.textContent = '';
          box.append(h('textarea', { id: 'fix-text', rows: 12, css: 'width: 100%; box-sizing: border-box;', 'aria-label': 'Fix list as text', value: text, readOnly: true }));
          let copied = false;
          try { await navigator.clipboard.writeText(text); copied = true; } catch (e) { copied = false; }
          say(copied ? 'The fix list was copied. It is also in the box below.' : 'The fix list is in the box below. Copy it from there.');
        } }),
        list.length ? h('span', { className: 'ai-only', hidden: true }, planBtn) : null),
      box, out);
  };

  const issueBlock = (data, i) => h('details', {},
    h('summary', {}, h('span', { className: 'pill ' + (i.sev === 'error' ? 'bad' : i.sev === 'warning' ? 'warn' : 'muted'), text: SEV[i.sev] }),
      i.title + ' (' + i.count + ')', i.wcag ? h('span', { className: 'muted', text: '  WCAG ' + i.wcag + ' level ' + i.level }) : null),
    h('p', {}, h('strong', { text: 'How to fix: ' }), i.help),
    i.cat === 'accessibility' ? adviceFor(i) : null,
    h('ul', {}, i.items.map((it) => h('li', {},
      it.note ? h('div', { text: it.note }) : null,
      it.sel ? h('div', {}, h('code', { text: it.sel })) : null,
      it.html ? h('div', {}, h('code', { className: 'muted', text: it.html })) : null,
      it.i != null && data.tabId != null ? h('button', { type: 'button', text: 'Show on page', onclick: async () => {
        try { const ok = await toTab(data, { t: 'showIssue', i: it.i }); if (!ok) throw new Error('gone'); await api.tabs.update(data.tabId, { active: true }); }
        catch (e) { say('The page was closed or reloaded. Run the check again to point at elements.'); }
      } }) : null))),
    i.count > i.items.length ? h('p', { className: 'muted', text: 'Showing the first ' + i.items.length + ' of ' + i.count + '.' }) : null);

  // ----- manual review: the checks software cannot make -----
  const RESULT = { todo: 'Not checked yet', pass: 'Pass', fail: 'Fail', na: 'Does not apply' };
  const MANUAL = [
    { id: 'alt', wcag: '1.1.1', ev: 'images', q: 'Do the text alternatives say what each image shows or does?',
      how: 'Compare each description below with its image. A file name, the word image, or a description of something else fails. Decorative images should have an empty alt.' },
    { id: 'captions', wcag: '1.2.2, 1.2.5', ev: 'media', q: 'Do videos have accurate captions that stay in step with the sound, and does audio have a transcript?',
      how: 'Play each one with captions on. Speech and important sounds should be captioned and in step, and what is only shown should also be described.' },
    { id: 'headings', wcag: '1.3.1, 2.4.6', ev: 'headings', q: 'Does the heading outline match the structure a sighted reader sees?',
      how: 'Read the outline below. Every visual section title should be in it, with levels that show which sections belong together.' },
    { id: 'order', wcag: '1.3.2', q: 'Does the page make sense when it is read from top to bottom?',
      how: 'Turn the screen reader on and start say all (screen reader key and Down arrow). What you hear should follow the meaning of the page.' },
    { id: 'links', wcag: '2.4.4', ev: 'links', q: 'Does each link text tell where the link goes, without the text around it?',
      how: 'Read the list below the way a screen reader user hears it in a list of links.' },
    { id: 'keyboard', wcag: '2.1.1, 2.1.2', q: 'Can everything be reached and used with the keyboard alone, with no place where focus gets stuck?',
      how: 'Put the mouse aside. Use Tab, Shift+Tab, Enter, Space, the arrow keys and Escape on every menu, dialog, widget and form.' },
    { id: 'focus', wcag: '2.4.3, 2.4.7', ev: 'tabStops', q: 'Is the Tab order logical, and is the focused element always easy to see?',
      how: 'Compare the order below with the order on screen, then press Tab through the page and watch the focus indicator.' },
    { id: 'forms', wcag: '3.3.1, 3.3.2, 3.3.3', ev: 'fields', q: 'Do forms say what is expected, and are mistakes described in text and announced?',
      how: 'Check the field names below. Then submit each form empty and with wrong values. The message should name the field and say how to fix it, and the screen reader should speak it.' },
    { id: 'dynamic', wcag: '4.1.3', ev: 'dynamic', q: 'Are changes that happen without a page load announced?',
      how: 'With the screen reader on, use search, filters, add to cart, tabs and in-page navigation. New results, errors and status messages should be spoken, or focus should move to them.' },
    { id: 'color', wcag: '1.4.1', q: 'Is everything that color shows also shown another way?',
      how: 'Choose the no color simulation in the toolbar popup. Required fields, errors, links inside text and chart series should still be told apart.' },
    { id: 'zoom', wcag: '1.4.4, 1.4.10', q: 'Does the page still work at 200% and at 400% zoom?',
      how: 'Zoom the browser to 200%, then to 400% in a window 1280 pixels wide. Nothing should be cut off or need sideways scrolling to read.' },
    { id: 'motion', wcag: '2.2.2, 2.3.1', ev: 'moving', q: 'Can moving content be paused, and does nothing flash more than three times a second?',
      how: 'Look for carousels, videos that start by themselves, animations and tickers. Each needs a way to pause or stop it.' },
    { id: 'language', wcag: '2.4.2, 3.1.1, 3.1.2', ev: 'titleLang', q: 'Does the title describe this page, and is text in another language marked?',
      how: 'Check the title and language below, and listen for passages read with the wrong accent.' },
    { id: 'realsr', wcag: '', q: 'Has the page been tested with a full screen reader?',
      how: 'Anuvak works out roles and names from the page and agrees closely with the browser, but NVDA, JAWS, VoiceOver and TalkBack each behave a little differently. Finish with at least one of them.' }
  ];
  const showBtn = (data, i) => (i == null || data.tabId == null ? null : h('button', { type: 'button', text: 'Show on page', onclick: async () => {
    try { const ok = await toTab(data, { t: 'showIssue', i }); if (!ok) throw new Error('gone'); await api.tabs.update(data.tabId, { active: true }); }
    catch (e) { say('The page was closed or reloaded. Run the check again to point at elements.'); }
  } }));
  const evidence = (data, key) => {
    const m = data.manual || {};
    if (key === 'dynamic') {
      const r = m.routes || [], quiet = r.filter((x) => !x.focusMoved && !x.announced).length;
      return h('p', { className: 'muted', text: 'Live regions on the page: ' + (m.live || 0) + '. View changes without a page load seen before this check: ' + r.length +
        (r.length ? ', of which ' + quiet + ' moved no focus and announced nothing.' : '. Use the page first and run the check again to record them.') });
    }
    if (key === 'moving') return h('p', { className: 'muted', text: (m.moving ? m.moving + ' moving or self-starting elements were detected.' : 'No moving elements were detected.') + ' Animated images cannot be detected, so look as well.' });
    if (key === 'titleLang') return h('p', { className: 'muted', text: 'Title: ' + (m.title || 'none') + '. Page language: ' + (m.lang || 'not set') + '. Passages marked with their own language: ' + (m.langParts || 0) + '.' });
    const items = m[key] || [];
    if (!items.length) return h('p', { className: 'muted', text: 'Nothing of this kind was found on the page.' });
    return h('details', {}, h('summary', { text: 'From the page: ' + items.length + (items.length === 1 ? ' item' : ' items') }),
      h('ul', {}, items.map((it) => h('li', {}, it.text, it.note ? h('span', { className: 'muted', text: '  (' + it.note + ')' }) : null, ' ', showBtn(data, it.i)))));
  };
  const manualSection = (data, save) => {
    const res = (data.manualResults = data.manualResults || {});
    const sum = h('p', { role: 'status' });
    const tally = () => {
      const done = MANUAL.filter((m) => res[m.id] && res[m.id].result !== 'todo');
      sum.textContent = done.length + ' of ' + MANUAL.length + ' manual checks answered, ' + done.filter((m) => res[m.id].result === 'fail').length + ' failed.';
    };
    const blocks = MANUAL.map((m) => {
      const cur = (res[m.id] = res[m.id] || { result: 'todo', note: '' });
      const note = h('textarea', { rows: 2, css: 'width: 100%; box-sizing: border-box; margin-top: 6px;', 'aria-label': 'Notes for: ' + m.q });
      note.value = cur.note || '';
      note.textContent = cur.note || '';
      note.addEventListener('change', () => { cur.note = note.value; note.textContent = note.value; save(); });
      const inputs = [];
      const radios = Object.keys(RESULT).map((k) => {
        const input = h('input', { type: 'radio', name: 'manual-' + m.id, value: k });
        inputs.push(input);
        if (cur.result === k) { input.checked = true; input.setAttribute('checked', ''); }
        input.addEventListener('change', () => { cur.result = k; inputs.forEach((x) => x.removeAttribute('checked')); input.setAttribute('checked', ''); tally(); save(); });
        return h('label', { css: 'display: inline-block; margin: 4px 16px 4px 0; white-space: nowrap;' }, input, ' ' + RESULT[k]);
      });
      return h('fieldset', { className: 'card', css: 'margin: 10px 0;' },
        h('legend', {}, h('strong', { text: m.q }), m.wcag ? h('span', { className: 'muted', text: '  WCAG ' + m.wcag }) : null),
        h('p', {}, h('strong', { text: 'How to check: ' }), m.how), m.ev ? evidence(data, m.ev) : null, h('div', {}, radios), note);
    });
    tally();
    return h('section', {}, h('h2', { text: 'Manual review (' + MANUAL.length + ')' }),
      h('p', { text: 'Software cannot judge meaning, quality or behavior, so these checks need a person. Answers and notes are saved with this report and go into the exports.' }), sum, blocks);
  };

  const render = (data, history, id) => {
    document.title = 'Anuvak report: ' + (data.title || data.url);
    root.textContent = '';
    const s = data.speed || {}, p = data.privacy || {}, v = data.visibility, t = data.text || {}, pg = data.page || {};
    const prev = history.filter((x) => x.url === data.url && x.time < data.time).pop();
    const extraBox = h('div', {});
    const actions = h('div', { className: 'row' },
      h('button', { type: 'button', text: 'Check links for errors', onclick: async (e) => {
        e.target.disabled = true; say('Checking ' + data.links.length + ' links. This can take a minute.');
        const res = (await AK.send({ t: 'checkLinks', id, urls: data.links })) || {};
        // Answers below zero are not HTTP statuses: -1 not asked (private network), -2 led into a private network, -3 not followed.
        const all = Object.entries(res), bad = all.filter(([, code]) => code === 0 || code >= 400);
        const skipped = all.filter(([, code]) => code === -1), into = all.filter(([, code]) => code === -2), unfollowed = all.filter(([, code]) => code === -3);
        const blocked = all.filter(([, code]) => code === -4), noName = all.filter(([, code]) => code === -5), noService = all.filter(([, code]) => code === -6);
        const asked = all.length - skipped.length - blocked.length - noName.length - noService.length;
        const hostOf = (u) => { try { return new URL(u).hostname; } catch (e) { return ''; } };
        // A look at what others know about a site. It is a plain link: nothing is asked until the person opens it.
        const lookUp = (u) => h('a', { href: 'https://www.virustotal.com/gui/domain/' + encodeURIComponent(hostOf(u)), rel: 'noreferrer noopener', target: '_blank', text: 'VirusTotal', 'aria-label': 'Look up ' + hostOf(u) + ' on VirusTotal. Opening it tells VirusTotal the name of the site' });
        const listWith = (rows, what) => h('table', {}, h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'Address' }), h('th', { scope: 'col', text: 'Result' }), h('th', { scope: 'col', text: 'Look up' }))),
          h('tbody', {}, rows.map(([u, code]) => h('tr', {}, h('td', { text: u }), h('td', { text: what(code) }), h('td', {}, lookUp(u))))));
        const list = (rows, what) => h('table', {}, h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'Address' }), h('th', { scope: 'col', text: 'Result' }))),
          h('tbody', {}, rows.map(([u, code]) => h('tr', {}, h('td', {}, h('a', { href: u, text: u, rel: 'noreferrer' })), h('td', { text: what(code) })))));
        extraBox.prepend(h('section', { className: 'card' }, h('h3', { text: 'Link check', css: 'margin-top: 0;' }),
          h('p', { text: bad.length ? bad.length + ' of ' + asked + ' links failed.' : 'All ' + asked + ' links responded.' }),
          bad.length ? list(bad, (code) => (code ? 'HTTP ' + code : 'No response')) : null,
          into.length ? h('p', { text: into.length + (into.length === 1 ? ' link leads' : ' links lead') + ' from a public address into a private network or to this computer. A public website has no good reason to do that, so look at ' + (into.length === 1 ? 'it' : 'them') + ' with care.' }) : null,
          into.length ? list(into, () => 'Leads into a private network') : null,
          blocked.length ? h('p', { id: 'links-blocked', text: blocked.length + (blocked.length === 1 ? ' link was' : ' links were') + ' not asked, because the name service you chose blocks ' + (blocked.length === 1 ? 'its name' : 'their names') + '. Such a service blocks sites it knows as harmful, and some also block advertising. Do not open ' + (blocked.length === 1 ? 'this link' : 'these links') + ' unless you know the site. The address is shown as text, not as a link.' }) : null,
          blocked.length ? listWith(blocked, () => 'Blocked by the name service') : null,
          noName.length ? h('p', { text: noName.length + (noName.length === 1 ? ' link has' : ' links have') + ' a name that does not exist, says the name service you chose. A service that blocks sites can answer the same way for a name it blocks.' }) : null,
          noName.length ? listWith(noName, () => 'No such name') : null,
          noService.length ? h('p', { text: noService.length + (noService.length === 1 ? ' link was' : ' links were') + ' not checked, because the name service you chose did not answer. Try again, or choose another service in the options.' }) : null,
          noService.length ? list(noService, () => 'Not checked') : null,
          skipped.length ? h('p', { id: 'links-skipped', text: skipped.length + (skipped.length === 1 ? ' link was' : ' links were') + ' not checked, because ' + (skipped.length === 1 ? 'it points' : 'they point') + ' into a private network or to this computer. Anuvak asks such addresses only when the checked page is on such an address itself.' }) : null,
          skipped.length ? list(skipped, () => 'Not checked') : null,
          unfollowed.length ? h('p', { text: unfollowed.length + (unfollowed.length === 1 ? ' link sends' : ' links send') + ' the browser on to another address and ' + (unfollowed.length === 1 ? 'was' : 'were') + ' not followed. Open ' + (unfollowed.length === 1 ? 'it' : 'them') + ' to check.' }) : null,
          unfollowed.length ? list(unfollowed, () => 'Not followed') : null,
          h('p', { className: 'muted', text: 'Some sites refuse automated requests, so confirm a failed link by opening it.' })));
        say('Link check finished. ' + bad.length + ' failed.' + (skipped.length ? ' ' + skipped.length + ' not checked.' : '') + (into.length ? ' ' + into.length + ' lead into a private network.' : '') + (blocked.length ? ' ' + blocked.length + ' blocked by the name service.' : '') + (noService.length ? ' The name service did not answer for ' + noService.length + '.' : '')); e.target.disabled = false;
      } }),
      h('button', { type: 'button', text: 'Scan 10 more pages of this site', onclick: async (e) => {
        e.target.disabled = true; say('Scanning more pages of the site.');
        try {
          const res = await toTab(data, { t: 'scanSite', max: 10 });
          extraBox.prepend(h('section', { className: 'card' }, h('h3', { text: 'Site scan', css: 'margin-top: 0;' }),
            h('p', { className: 'muted', text: 'These pages were checked without rendering them, so contrast, target size and speed are not included. ' + res.more + ' more pages were found and not scanned.' }),
            h('table', {}, h('thead', {}, h('tr', {}, ['Page', 'Score', 'Errors', 'Warnings', 'Main problems'].map((x) => h('th', { scope: 'col', text: x })))),
              h('tbody', {}, res.pages.map((r) => h('tr', {}, h('td', {}, h('a', { href: r.url, text: r.title || r.url })), h('td', { text: r.score == null ? 'HTTP ' + r.status : String(r.score) }),
                h('td', { text: r.errors == null ? '' : String(r.errors) }), h('td', { text: r.warnings == null ? '' : String(r.warnings) }), h('td', { text: (r.top || []).join('; ') })))))));
          say('Site scan finished. ' + res.pages.length + ' pages checked.');
        } catch (err) { say('The page was closed or reloaded. Run the check again to scan the site.'); }
        e.target.disabled = false;
      } }),
      h('button', { type: 'button', text: 'Draft an accessibility statement', onclick: () => {
        const ta = h('textarea', { rows: 16, css: 'width: 100%;', 'aria-label': 'Draft accessibility statement', value: statement(data) });
        extraBox.prepend(h('section', { className: 'card' }, h('h3', { text: 'Draft accessibility statement', css: 'margin-top: 0;' }), ta));
        say('Draft added below. Edit the parts in square brackets before publishing.');
      } }));
    const exports = h('div', { className: 'row' },
      h('button', { type: 'button', text: 'Export JSON', onclick: () => download('anuvak-report.json', 'application/json', JSON.stringify(data, null, 2)) }),
      h('button', { type: 'button', text: 'Export CSV', onclick: () => download('anuvak-report.csv', 'text/csv', csv(data)) }),
      h('button', { type: 'button', text: 'Export HTML', onclick: () => download('anuvak-report.html', 'text/html', '<!doctype html><meta charset="utf-8">' + root.outerHTML) }));

    root.append(
      h('h1', { text: 'Anuvak page report' }),
      h('p', {}, h('strong', { text: data.title || 'Untitled page' }), ' ', h('a', { href: data.url, text: data.url })),
      h('p', { className: 'muted', text: 'Checked ' + new Date(data.time).toLocaleString() + '. ' + data.checks + ' automated checks ran. Automated checks find only part of the problems, so also test with the keyboard and the screen reader.' }),
      h('p', { className: 'muted', text: 'A score is not a statement of conformance and gives no legal protection. It counts only what software can detect. Complete the manual review below, and test with people who use assistive technology, before making any claim.' }),
      h('div', { className: 'grid' }, Object.keys(CAT).map((c) => h('section', { className: 'card' }, h('h2', { text: CAT[c], css: 'margin: 0; font-size: 15px;' }),
        h('div', { className: 'score ' + tone(data.scores[c]), text: data.scores[c] == null ? 'n/a' : data.scores[c] + ' / 100' }),
        prev && prev.scores[c] != null && data.scores[c] != null ? h('div', { className: 'muted', text: 'Last check: ' + prev.scores[c] }) : null))),
      h('p', {}, h('strong', { text: data.counts.error + ' errors, ' + data.counts.warning + ' warnings, ' + data.counts.notice + ' notices.' })),
      status, actions, exports, extraBox, fixSection(data));
    // The buttons that ask an AI appear only while AI help is on.
    aiState().then((st) => { if (st) root.querySelectorAll('.ai-only').forEach((el) => { el.hidden = false; }); });

    for (const c of Object.keys(CAT)) {
      const list = data.issues.filter((i) => i.cat === c).sort((a, b) => ['error', 'warning', 'notice'].indexOf(a.sev) - ['error', 'warning', 'notice'].indexOf(b.sev));
      root.append(h('h2', { text: CAT[c] + ' (' + list.length + ')' }), list.length ? h('div', {}, list.map((i) => issueBlock(data, i))) : h('p', { text: 'No problems found by the automated checks.' }));
    }
    root.append(manualSection(data, () => { try { const p = AK.send({ t: 'reportPut', id, data }); if (p && p.catch) p.catch(() => {}); } catch (e) { /* background unavailable */ } }));
    root.append(h('h2', { text: 'Page facts' }), h('div', { className: 'grid' },
      facts('Content', [['Words', t.words], ['Reading time', t.minutes ? t.minutes + ' min' : undefined], ['Reading ease (Flesch)', t.flesch], ['Grade level', t.grade],
        ['Headings', pg.headings], ['Links', pg.links], ['Images', pg.images], ['Forms', pg.forms], ['Language', pg.lang || 'not set']]),
      facts('Speed', [['First byte', s.ttfb != null ? s.ttfb + ' ms' : undefined], ['DOM ready', secs(s.domReady)], ['Loaded', secs(s.load)], ['Largest contentful paint', secs(s.lcp)],
        ['Layout shift', s.cls], ['Requests', s.requests], ['Transferred', s.bytes ? (s.bytes / 1e6).toFixed(2) + ' MB' : undefined], ['Elements', s.elements]]),
      facts('Privacy', [['Cookies readable by scripts', (p.cookies || []).length + ((p.cookies || []).length ? ': ' + p.cookies.join(', ') : '')], ['Local storage keys', p.storageKeys],
        ['Consent banner detected', p.consentBanner ? 'yes' : 'no'], ['Known tracking services', (p.trackers || []).join(', ') || 'none'], ['Other sites contacted', (p.thirdParties || []).length + ((p.thirdParties || []).length ? ': ' + p.thirdParties.join(', ') : '')]]),
      v ? facts('Search and AI visibility', [['robots.txt', v.robots ? 'found' : 'not found'], ['Sitemap in robots.txt', v.sitemap || 'none'], ['llms.txt', v.llms ? 'found' : 'not found'],
        ['AI crawlers blocked by robots.txt', v.aiBlocked.join(', ') || 'none'], ['Search crawlers blocked', v.blockedBots.filter((b) => /Googlebot|Bingbot/.test(b)).join(', ') || 'none'],
        ['noai in robots meta', v.noai ? 'yes' : 'no'], ['Meta description', pg.description || 'none']]) : null));
    const past = history.filter((x) => { try { return new URL(x.url).origin === new URL(data.url).origin; } catch (e) { return false; } }).slice(-15).reverse();
    if (past.length > 1) root.append(h('h2', { text: 'History for this site' }), h('table', {},
      h('thead', {}, h('tr', {}, ['When', 'Page', 'Accessibility', 'Content', 'SEO', 'Errors'].map((x) => h('th', { scope: 'col', text: x })))),
      h('tbody', {}, past.map((x) => h('tr', {}, h('td', { text: new Date(x.time).toLocaleString() }), h('td', { text: x.url }), h('td', { text: String(x.scores.accessibility) }),
        h('td', { text: String(x.scores.content) }), h('td', { text: String(x.scores.seo) }), h('td', { text: String(x.counts.error) }))))));
  };

  const load = async () => {
    const id = new URLSearchParams(location.search).get('id');
    // Reports are kept in the memory of the browser only, so one from before the last restart is gone.
    const store = (id && (await AK.send({ t: 'reportGet', id }))) || { data: null, history: [] };
    if (!id || !store.data) { document.getElementById('loading').textContent = 'This report is no longer here. Reports are kept in memory only and are gone when the browser closes. Run the page check again from the Anuvak toolbar button, and use Export to keep a report as a file.'; return; }
    render(store.data, store.history || [], id);
  };
  load();
})();
