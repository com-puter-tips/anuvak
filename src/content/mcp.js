// Anuvak: what the tools for AI tools read from a page. The background decides whether a tool may run (see
// src/background-mcp.js). This script only answers the background of the extension, and only in the top
// frame. It never hands over what was typed into fields, hidden parts, or anything Anuvak added itself.
(() => {
  'use strict';
  const AK = globalThis.__anuvak;
  if (!AK || AK.mcp || !AK.isTop || AK.isExt) return;
  const api = AK.api, A = AK.a11y;
  const M = (AK.mcp = {});
  const SKIP = 'script, style, noscript, template, input, textarea, select, option, [contenteditable=""], [contenteditable="true"], [aria-hidden="true"]';
  const BLOCK = /^(address|article|aside|blockquote|br|dd|details|div|dl|dt|fieldset|figcaption|figure|footer|form|h[1-6]|header|hr|li|main|nav|ol|p|pre|section|summary|table|td|th|tr|ul)$/;
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  // The readable text of the page, block by block.
  M.text = () => {
    const out = [];
    let line = '', size = 0;
    const flush = () => { const t = tidy(line); if (t) { out.push(t); size += t.length; } line = ''; };
    const walk = (node) => {
      for (const child of node.childNodes) {
        if (size > 400000) return;
        if (child.nodeType === 3) { line += child.data; continue; }
        if (child.nodeType !== 1 || child === AK.uiHost) continue;
        if (child.matches(SKIP) || A.isHidden(child)) continue;
        const block = BLOCK.test(child.localName);
        if (block) flush();
        if (child.localName === 'img') { const alt = tidy(child.getAttribute('alt')); if (alt) line += ' ' + alt + ' '; }
        else walk(child.shadowRoot || child);
        if (block) flush();
      }
    };
    walk(document.body || document.documentElement);
    flush();
    return out.join('\n');
  };
  const where = () => 'Title: ' + tidy(document.title).slice(0, 300) + '\nPage: ' + location.host + location.pathname.slice(0, 300) + '\nLanguage: ' + (document.documentElement.getAttribute('lang') || 'not stated');
  M.outline = () => {
    const visible = (sel) => Array.from(document.querySelectorAll(sel)).filter((e) => e !== AK.uiHost && !(AK.uiHost && AK.uiHost.contains(e)) && !A.isHidden(e));
    const heads = visible('h1, h2, h3, h4, h5, h6, [role="heading"]').slice(0, 200).map((e) => 'Heading level ' + (A.level(e, 'heading') || '?') + ': ' + tidy(A.name(e) || e.textContent).slice(0, 200));
    const marks = visible('main, nav, header, footer, aside, form, section, [role]').filter((e) => A.LANDMARKS.has(A.role(e))).slice(0, 60).map((e) => 'Landmark ' + A.role(e) + (tidy(A.name(e)) ? ': ' + tidy(A.name(e)).slice(0, 120) : ''));
    return [where(), 'Links: ' + visible('a[href]').length + ', images: ' + visible('img').length + ', form fields: ' + visible('input, select, textarea').length, '', 'Headings (' + heads.length + '):'].concat(heads.length ? heads : ['none'], ['', 'Landmarks (' + marks.length + '):'], marks.length ? marks : ['none']).join('\n');
  };
  M.cursor = () => {
    const R = AK.reader, B = AK.buffer;
    R.lines();
    const lines = B.lines || [], at = Math.min(Math.max(0, R.line || 0), Math.max(0, lines.length - 1));
    // A line that belongs to a form field is named, but what was typed into it is left out.
    const safe = (l) => { const field = (l.segs || []).some((s) => { const el = s.node && (s.node.nodeType === 1 ? s.node : s.node.parentElement); return !!el && !!el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]'); }); return field ? '(a form field)' : tidy(l.text).slice(0, 500); };
    if (!lines.length) return 'The page has no content that the screen reader can read.';
    const out = [];
    for (let i = Math.max(0, at - 3); i <= Math.min(lines.length - 1, at + 3); i++) out.push((i === at ? 'Cursor line: ' : 'Line: ') + safe(lines[i]));
    return 'Line ' + (at + 1) + ' of ' + lines.length + ' in ' + (R.mode === 'focus' ? 'focus mode' : 'browse mode') + '.\n' + out.join('\n');
  };
  // Code of a place: the start tag of the element, cleaned. Never what was typed, never preset values of fields.
  const place = (it) => (it.sel ? 'Where: ' + String(it.sel).slice(0, 160) + '. ' : '') + (it.html ? 'Code: ' + AK.safeCode(it.html) + ' ' : '') + (it.note ? 'Note: ' + tidy(it.note).slice(0, 160) : '');
  M.check = (rule) => {
    const T = AK.audit;
    if (!T || !T.runRules) return 'The page checker is not part of this copy of Anuvak.';
    const res = T.runRules(document, {}), rank = { error: 0, warning: 1, notice: 2 };
    const head = (i) => i.sev + ': ' + i.title + ' (rule ' + i.id + (i.wcag ? ', WCAG ' + i.wcag + (i.level ? ' level ' + i.level : '') : '') + '), ' + i.count + (i.count === 1 ? ' place' : ' places') + '. How to fix: ' + tidy(i.help).slice(0, 300);
    if (rule) {
      // One rule, with every place that the checker keeps (at most 40).
      const i = res.issues.find((x) => x.id === rule);
      if (!i) return where() + '\nThe checker found nothing for a rule with the id ' + rule + ' on this page. Ask without a rule to get the list of rules that found something.';
      const items = i.items || [];
      return [where(), head(i), '', 'Places' + (i.count > items.length ? ' (the first ' + items.length + ' of ' + i.count + ')' : '') + ':'].concat(items.map((it, n) => (n + 1) + '. ' + place(it))).join('\n');
    }
    const all = res.issues.slice().sort((a, b) => (rank[a.sev] - rank[b.sev]) || (b.count - a.count)).slice(0, 40), list = [];
    let size = 0;
    for (const i of all) {
      // Places go along while there is room. After that only the rule is named, so the list of rules stays whole.
      const entry = ['- ' + head(i)].concat(size < 5000 ? (i.items || []).slice(0, 3).map((it) => '    ' + place(it)) : []).join('\n');
      size += entry.length;
      list.push(entry);
    }
    return [where(), 'Checks run: ' + res.checks + '. Errors: ' + res.counts.error + ', warnings: ' + res.counts.warning + ', notices: ' + res.counts.notice + '.',
      'Automated checks find only part of all accessibility problems. A person has to review the rest.', 'To get every place of one rule, ask again with its rule id.', '', 'Problems found:'].concat(list.length ? list : ['none']).join('\n');
  };
  const run = (tool, args) => {
    if (AK.sitePaused) return { ok: false, error: 'Anuvak is paused on this site.' };
    if (tool === 'page_outline') return { ok: true, text: M.outline() };
    if (tool === 'at_cursor') return { ok: true, text: M.cursor() };
    if (tool === 'check_page') return { ok: true, text: M.check(typeof args.rule === 'string' ? args.rule : '') };
    if (tool === 'page_text') {
      const all = M.text(), start = Math.min(Math.max(0, args.start || 0), all.length), part = all.slice(start, start + 20000), next = start + part.length;
      return { ok: true, text: where() + '\nCharacters ' + start + ' to ' + next + ' of ' + all.length + '.' + (next < all.length ? ' More follows: ask again with start ' + next + '.' : ' This is the end of the page.') + '\n\n' + part };
    }
    if (tool === 'speak') {
      const text = tidy(args.text).slice(0, 1000);
      if (!text) return { ok: false, error: 'There is no text to say.' };
      AK.reader.say(['AI tool says:', text]);
      return { ok: true, text: '' };
    }
    return { ok: false, error: 'Anuvak has no such tool.' };
  };
  try {
    api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
      // Only the background of this extension may ask, and web pages cannot send such a message at all.
      if (!msg || msg.t !== 'mcp' || msg.via !== 'bg' || (sender && sender.tab)) return undefined;
      let answer = null;
      try { answer = run(String(msg.tool || ''), msg.args && typeof msg.args === 'object' ? msg.args : {}); } catch (e) { answer = { ok: false, error: 'The page could not be read.' }; }
      sendResponse(answer);
      return undefined;
    });
  } catch (e) { /* not an extension context */ }
})();
