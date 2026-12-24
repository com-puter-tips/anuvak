// Anuvak page checks: the rule set. Each rule looks at one document and returns the elements
// (or notes) that fail. Rules marked live need layout and styles, so the multi-page site scan skips them.
// Categories: accessibility (mapped to WCAG success criteria), content, seo, ux, privacy.
(() => {
  'use strict';
  const AK = globalThis.__anuvak;
  if (!AK || AK.rules || (AK.isExt && !document.documentElement.hasAttribute('data-anuvak-checker'))) return;
  const A = AK.a11y, clean = AK.clean;
  const RULES = (AK.rules = []);
  const LEVEL = { '1.1.1': 'A', '1.2.2': 'A', '1.3.1': 'A', '1.3.5': 'AA', '1.4.1': 'A', '1.4.2': 'A', '1.4.3': 'AA', '1.4.4': 'AA', '1.4.6': 'AAA',
    '1.4.8': 'AAA', '1.4.10': 'AA', '1.4.12': 'AA', '2.1.1': 'A', '2.2.1': 'A', '2.2.2': 'A', '2.4.1': 'A', '2.4.2': 'A', '2.4.3': 'A', '2.4.4': 'A', '2.4.6': 'AA',
    '2.4.7': 'AA', '2.5.3': 'A', '2.5.8': 'AA', '3.1.1': 'A', '3.1.2': 'AA', '3.2.2': 'A', '3.2.5': 'AAA', '3.3.2': 'A', '4.1.2': 'A' };
  // rule(id, category, severity, wcag, title, how to fix, test, live)
  const rule = (id, cat, sev, wcag, title, help, run, live) => RULES.push({ id, cat, sev, wcag, level: LEVEL[wcag] || '', title, help, run, live: !!live });

  const all = (doc, sel) => Array.from(doc.querySelectorAll(sel)).filter((e) => e !== AK.uiHost);   // never report Anuvak's own overlay
  const shown = (doc, sel) => all(doc, sel).filter((e) => !A.isHidden(e));
  const hasName = (el) => !!A.name(el);
  const note = (el, text) => ({ el, note: text });
  const LANG_RE = /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i;
  const INTERACTIVE = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[tabindex]:not([tabindex^="-"]),[contenteditable=""],[contenteditable=true]';
  const ARIA = new Set(('activedescendant atomic autocomplete braillelabel brailleroledescription busy checked colcount colindex colindextext colspan controls ' +
    'current describedby description details disabled dropeffect errormessage expanded flowto grabbed haspopup hidden invalid keyshortcuts label ' +
    'labelledby level live modal multiline multiselectable orientation owns placeholder posinset pressed readonly relevant required ' +
    'roledescription rowcount rowindex rowindextext rowspan selected setsize sort valuemax valuemin valuenow valuetext').split(' '));
  const VAGUE = new Set(['click here', 'here', 'more', 'read more', 'learn more', 'link', 'this', 'details', 'continue', 'click', 'go', 'this link', 'more info', 'info']);

  // ---------- accessibility: text alternatives ----------
  rule('img-alt', 'accessibility', 'error', '1.1.1', 'Images need alternative text', 'Add an alt attribute that describes the image, or alt="" if it is decoration.',
    (doc) => shown(doc, 'img:not([alt])').filter((e) => !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby') && !/^(presentation|none)$/.test(e.getAttribute('role') || '')));
  rule('img-alt-quality', 'accessibility', 'warning', '1.1.1', 'Alternative text looks like a file name or placeholder', 'Describe what the image shows or does instead of naming the file or saying image.',
    (doc) => shown(doc, 'img[alt]').filter((e) => { const a = clean(e.getAttribute('alt')); return /\.(png|jpe?g|gif|svg|webp|bmp)$/i.test(a) || /^(image|photo|picture|graphic|img|icon|logo|spacer|untitled)$/i.test(a) || a.length > 150; }));
  rule('input-image-alt', 'accessibility', 'error', '1.1.1', 'Image buttons need alternative text', 'Add an alt attribute that says what the button does.',
    (doc) => shown(doc, 'input[type=image]').filter((e) => !clean(e.getAttribute('alt')) && !clean(e.getAttribute('aria-label')) && !e.getAttribute('aria-labelledby')));
  rule('area-alt', 'accessibility', 'error', '1.1.1', 'Image map areas need alternative text', 'Add an alt attribute to every area element.',
    (doc) => all(doc, 'area[href]').filter((e) => !hasName(e)));
  rule('svg-name', 'accessibility', 'warning', '1.1.1', 'SVG images need an accessible name', 'Add a title element or aria-label to an svg that has role img.',
    (doc) => shown(doc, 'svg[role=img]').filter((e) => !hasName(e)));
  rule('frame-title', 'accessibility', 'error', '4.1.2', 'Frames need a title', 'Add a title attribute that describes the frame content.',
    (doc) => shown(doc, 'iframe,frame').filter((e) => !hasName(e)));
  rule('video-captions', 'accessibility', 'warning', '1.2.2', 'Videos need captions', 'Add a track element with kind captions, or confirm the player provides captions.',
    (doc) => shown(doc, 'video').filter((e) => !e.querySelector('track[kind=captions],track[kind=subtitles]')));
  rule('media-autoplay', 'accessibility', 'warning', '1.4.2', 'Media plays automatically with sound', 'Do not autoplay audio, or start it muted with visible controls.',
    (doc) => all(doc, 'audio[autoplay],video[autoplay]:not([muted])'));

  // ---------- accessibility: page level ----------
  rule('doc-title', 'accessibility', 'error', '2.4.2', 'The page needs a title', 'Add a descriptive title element in the head.',
    (doc) => (clean(doc.title) ? [] : [note(null, 'The title element is missing or empty.')]));
  rule('html-lang', 'accessibility', 'error', '3.1.1', 'The page language is not set', 'Add a lang attribute to the html element, for example lang="en".',
    (doc) => (doc.documentElement.getAttribute('lang') ? [] : [note(doc.documentElement, 'No lang attribute on the html element.')]));
  rule('html-lang-valid', 'accessibility', 'error', '3.1.1', 'The page language code is not valid', 'Use a valid language code such as en, en-US or fr.',
    (doc) => { const l = doc.documentElement.getAttribute('lang'); return l && !LANG_RE.test(l.trim()) ? [note(doc.documentElement, 'lang="' + l + '"')] : []; });
  rule('lang-valid', 'accessibility', 'warning', '3.1.2', 'A language code inside the page is not valid', 'Use valid language codes on elements that mark a change of language.',
    (doc) => all(doc, 'body [lang]').filter((e) => !LANG_RE.test((e.getAttribute('lang') || '').trim())));
  rule('meta-viewport', 'accessibility', 'error', '1.4.4', 'Zooming is disabled', 'Remove user-scalable=no and any maximum-scale below 2 from the viewport meta tag.',
    (doc) => all(doc, 'meta[name=viewport]').filter((e) => { const c = (e.getAttribute('content') || '').toLowerCase(); const m = /maximum-scale\s*=\s*([\d.]+)/.exec(c); return /user-scalable\s*=\s*(no|0)/.test(c) || (m && parseFloat(m[1]) < 2); }));
  rule('meta-refresh', 'accessibility', 'warning', '2.2.1', 'The page refreshes or redirects on a timer', 'Remove the timed meta refresh or let people turn it off.',
    (doc) => all(doc, 'meta[http-equiv=refresh i]').filter((e) => parseFloat(e.getAttribute('content')) > 0));
  rule('marquee-blink', 'accessibility', 'error', '2.2.2', 'Moving or blinking text', 'Remove marquee and blink elements.', (doc) => all(doc, 'marquee,blink'));

  // ---------- accessibility: headings and landmarks ----------
  const headings = (doc) => shown(doc, 'h1,h2,h3,h4,h5,h6,[role=heading]');
  rule('heading-empty', 'accessibility', 'error', '1.3.1', 'Empty heading', 'Give the heading text, or remove the heading markup.', (doc) => headings(doc).filter((e) => !hasName(e)));
  rule('heading-order', 'accessibility', 'warning', '1.3.1', 'Heading levels are skipped', 'Do not jump more than one level down, for example from h2 to h4.',
    (doc) => { const out = []; let prev = 0; for (const e of headings(doc)) { const l = A.level(e, 'heading'); if (prev && l > prev + 1) out.push(note(e, 'Level ' + l + ' follows level ' + prev + '.')); prev = l; } return out; });
  rule('heading-h1', 'accessibility', 'warning', '1.3.1', 'The page should have one main heading', 'Use exactly one h1 that names the page.',
    (doc) => { const h = headings(doc).filter((e) => A.level(e, 'heading') === 1); return h.length === 1 ? [] : h.length ? h.slice(1).map((e) => note(e, 'Extra level 1 heading.')) : [note(null, 'No level 1 heading found.')]; });
  rule('landmark-main', 'accessibility', 'warning', '1.3.1', 'The page should have one main landmark', 'Wrap the main content in a single main element.',
    (doc) => { const m = shown(doc, 'main,[role=main]'); return m.length === 1 ? [] : m.length ? m.slice(1).map((e) => note(e, 'More than one main landmark.')) : [note(null, 'No main landmark found.')]; });
  rule('landmark-unique', 'accessibility', 'warning', '1.3.1', 'Landmarks of the same kind need different names', 'Give each navigation or region landmark its own aria-label.',
    (doc) => { const seen = new Map(), out = []; for (const e of shown(doc, 'nav,[role=navigation],aside,[role=complementary],[role=region],section[aria-label],section[aria-labelledby]')) { const k = A.role(e) + '|' + A.name(e).toLowerCase(); if (!A.role(e)) continue; if (seen.has(k)) out.push(note(e, 'Same role and name as another landmark.')); else seen.set(k, e); } return out; });
  rule('bypass', 'accessibility', 'warning', '2.4.1', 'No way to skip repeated content', 'Add a skip link, a main landmark or headings so keyboard users can jump past navigation.',
    (doc) => { const first = doc.querySelector('a[href]'); const skip = first && /^#.+/.test(first.getAttribute('href') || ''); return skip || shown(doc, 'main,[role=main]').length || headings(doc).length ? [] : [note(null, 'No skip link, main landmark or headings.')]; });

  // ---------- accessibility: links, buttons, forms ----------
  rule('link-name', 'accessibility', 'error', '2.4.4', 'Links need text', 'Add link text, or alt text on the image inside the link.', (doc) => shown(doc, 'a[href],[role=link]').filter((e) => !hasName(e)));
  rule('link-vague', 'accessibility', 'warning', '2.4.4', 'Link text does not say where it goes', 'Replace generic text such as click here with text that names the destination.',
    (doc) => shown(doc, 'a[href]').filter((e) => VAGUE.has(A.name(e).toLowerCase().replace(/[.!»>]+$/, '').trim()) && !e.getAttribute('aria-describedby')));
  rule('link-same-text', 'accessibility', 'notice', '2.4.4', 'Links with the same text go to different places', 'Make the text of each link unique, or add context.',
    (doc) => { const by = new Map(), out = []; for (const e of shown(doc, 'a[href]')) { const n = A.name(e).toLowerCase(); if (!n) continue; const u = e.getAttribute('href').split('#')[0]; if (by.has(n) && by.get(n) !== u) out.push(e); else by.set(n, u); } return out; });
  rule('link-new-window', 'accessibility', 'notice', '3.2.5', 'Link opens a new window without warning', 'Say in the link text that it opens a new window or tab.',
    (doc) => shown(doc, 'a[target=_blank]').filter((e) => !/new (window|tab)|opens|external/i.test(A.name(e) + ' ' + A.description(e))));
  rule('button-name', 'accessibility', 'error', '4.1.2', 'Buttons need a name', 'Add text inside the button or an aria-label.',
    (doc) => shown(doc, 'button,[role=button],input[type=button],input[type=submit],input[type=reset],summary').filter((e) => A.role(e) === 'button' && !hasName(e)));
  const CONTROLS = 'input:not([type=hidden]):not([type=button]):not([type=submit]):not([type=reset]):not([type=image]),select,textarea,[role=textbox],[role=combobox],[role=listbox],[role=slider],[role=spinbutton],[role=checkbox],[role=radio],[role=switch],[role=searchbox]';
  rule('control-name', 'accessibility', 'error', '4.1.2', 'Form fields need labels', 'Connect a label element to the field with for and id, or add an aria-label.', (doc) => shown(doc, CONTROLS).filter((e) => !hasName(e)));
  rule('placeholder-label', 'accessibility', 'warning', '3.3.2', 'Placeholder used as the only label', 'Add a visible label. Placeholder text disappears when typing starts.',
    (doc) => shown(doc, 'input[placeholder],textarea[placeholder]').filter((e) => !(e.labels && e.labels.length) && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby') && !e.getAttribute('title') && e.type !== 'hidden'));
  rule('group-legend', 'accessibility', 'warning', '1.3.1', 'Radio button groups need a group label', 'Wrap related radio buttons in a fieldset with a legend.',
    (doc) => { const done = new Set(), out = []; for (const e of shown(doc, 'input[type=radio][name]')) { const k = e.name + '|' + (e.form ? all(doc, 'form').indexOf(e.form) : ''); if (done.has(k)) continue; done.add(k); const g = e.closest('fieldset,[role=radiogroup],[role=group]'); if (!g || !A.name(g)) out.push(note(e, 'Group "' + e.name + '" has no labelled fieldset.')); } return out; });
  rule('autocomplete', 'accessibility', 'notice', '1.3.5', 'Personal data fields should declare their purpose', 'Add an autocomplete attribute such as name, email or tel.',
    (doc) => shown(doc, 'input').filter((e) => !e.getAttribute('autocomplete') && (e.type === 'email' || e.type === 'tel' || (/^(text|)$/.test(e.getAttribute('type') || '') && /(^|[^a-z])(name|email|phone|tel|address|zip|postal|city)([^a-z]|$)/i.test((e.name || '') + ' ' + (e.id || ''))))));
  rule('label-for', 'accessibility', 'warning', '1.3.1', 'Label points to a field that does not exist', 'Make the for attribute match the id of a form field.',
    (doc) => all(doc, 'label[for]').filter((e) => e.getAttribute('for') && !doc.getElementById(e.getAttribute('for'))));
  rule('select-onchange', 'accessibility', 'notice', '3.2.2', 'A list may change the page as soon as a choice is made', 'Do not navigate on change. Add a button to confirm the choice.', (doc) => shown(doc, 'select[onchange]'));
  rule('label-in-name', 'accessibility', 'warning', '2.5.3', 'Accessible name does not include the visible text', 'Start the aria-label with the same words that are visible on the control.',
    (doc) => shown(doc, 'a[href][aria-label],button[aria-label],[role=button][aria-label]').filter((e) => { const vis = clean(e.textContent).toLowerCase(); return vis.length > 2 && vis.length < 60 && !clean(e.getAttribute('aria-label')).toLowerCase().includes(vis); }));

  // ---------- accessibility: ARIA and structure ----------
  rule('aria-role', 'accessibility', 'error', '4.1.2', 'Unknown ARIA role', 'Use a role defined in the ARIA specification, or remove the role attribute.',
    (doc) => all(doc, '[role]').filter((e) => { const t = (e.getAttribute('role') || '').trim().toLowerCase().split(/\s+/).filter(Boolean); return t.length && !t.some((r) => A.ROLES.has(r) || r.startsWith('doc-') || r.startsWith('graphics-')); }));
  rule('aria-attr', 'accessibility', 'error', '4.1.2', 'Unknown ARIA attribute', 'Check the spelling of the aria attribute.',
    (doc) => { const out = []; for (const e of all(doc, '*')) { if (out.length > 60) break; for (const a of e.attributes) if (a.name.startsWith('aria-') && !ARIA.has(a.name.slice(5))) { out.push(note(e, a.name)); break; } } return out; });
  rule('aria-idref', 'accessibility', 'warning', '4.1.2', 'ARIA attribute points to an id that does not exist', 'Make the id reference match an element on the page.',
    (doc) => { const out = []; for (const attr of ['aria-labelledby', 'aria-describedby', 'aria-controls', 'aria-owns', 'aria-activedescendant', 'aria-errormessage', 'aria-details']) for (const e of all(doc, '[' + attr + ']')) { const ids = (e.getAttribute(attr) || '').trim().split(/\s+/).filter(Boolean); const root = e.getRootNode && e.getRootNode().getElementById ? e.getRootNode() : doc; const miss = ids.filter((i) => !root.getElementById(i)); if (miss.length && (attr !== 'aria-controls' || e.getAttribute('aria-expanded') !== 'false')) out.push(note(e, attr + ' -> ' + miss.join(', '))); } return out; });
  rule('duplicate-id', 'accessibility', 'error', '4.1.2', 'An id used by a label or ARIA reference is duplicated', 'Make every id unique so labels and descriptions point to the right element.',
    (doc) => { const refs = new Set(); for (const e of all(doc, 'label[for],[aria-labelledby],[aria-describedby],[headers]')) for (const a of ['for', 'aria-labelledby', 'aria-describedby', 'headers']) (e.getAttribute(a) || '').split(/\s+/).forEach((i) => i && refs.add(i)); const seen = new Set(), out = []; for (const e of all(doc, '[id]')) { if (!refs.has(e.id)) continue; if (seen.has(e.id)) out.push(note(e, 'id="' + e.id + '"')); seen.add(e.id); } return out; });
  rule('aria-hidden-focus', 'accessibility', 'error', '4.1.2', 'Hidden content can still receive keyboard focus', 'Remove aria-hidden, or take the focusable elements inside it out of the tab order.',
    (doc) => all(doc, '[aria-hidden=true]').filter((e) => A.style(e).display !== 'none' && (e.matches(INTERACTIVE) || all(e, INTERACTIVE).some((f) => !f.disabled && f.tabIndex >= 0 && A.style(f).display !== 'none'))));
  rule('aria-required', 'accessibility', 'error', '4.1.2', 'Widget role is missing a required state', 'Add the required attribute: aria-checked for checkboxes and switches, aria-valuenow for sliders, aria-expanded for comboboxes.',
    (doc) => all(doc, '[role=checkbox],[role=switch],[role=radio],[role=menuitemcheckbox],[role=menuitemradio]').filter((e) => e.localName !== 'input' && !e.hasAttribute('aria-checked'))
      .concat(all(doc, '[role=slider]').filter((e) => e.localName !== 'input' && !e.hasAttribute('aria-valuenow')), all(doc, '[role=combobox]').filter((e) => e.localName !== 'select' && !e.hasAttribute('aria-expanded'))));
  const PARENTS = { listitem: ['list'], tab: ['tablist'], option: ['listbox', 'combobox', 'group'], menuitem: ['menu', 'menubar', 'group'], treeitem: ['tree', 'group'], row: ['table', 'grid', 'treegrid', 'rowgroup'], gridcell: ['row'], cell: ['row'] };
  rule('aria-parent', 'accessibility', 'warning', '1.3.1', 'Element is outside the container its role requires', 'Place the element inside the right parent role, for example tabs inside a tablist.',
    (doc) => all(doc, '[role=listitem],[role=tab],[role=option],[role=menuitem],[role=treeitem],[role=row],[role=gridcell],[role=cell]').filter((e) => { const r = A.role(e); return PARENTS[r] && !A.closestRole(e, PARENTS[r]) && !A.isHidden(e); }));
  rule('list-structure', 'accessibility', 'warning', '1.3.1', 'List contains something other than list items', 'Only li elements may be direct children of ul and ol.',
    (doc) => all(doc, 'ul,ol').filter((e) => !e.getAttribute('role') && Array.from(e.children).some((c) => !/^(li|script|template)$/.test(c.localName) && c.getAttribute('role') !== 'listitem')));
  rule('li-parent', 'accessibility', 'warning', '1.3.1', 'List item is not inside a list', 'Wrap li elements in ul or ol.',
    (doc) => all(doc, 'li').filter((e) => !e.getAttribute('role') && e.parentElement && !/^(ul|ol|menu)$/.test(e.parentElement.localName) && e.parentElement.getAttribute('role') !== 'list'));
  const dataTables = (doc) => shown(doc, 'table').filter((t) => !A.isLayoutTable(t));
  rule('table-headers', 'accessibility', 'warning', '1.3.1', 'Data table has no header cells', 'Mark header cells with th and a scope attribute.', (doc) => dataTables(doc).filter((t) => !t.querySelector('th,[role=columnheader],[role=rowheader]')));
  rule('th-empty', 'accessibility', 'warning', '1.3.1', 'Empty table header', 'Give every header cell text.', (doc) => dataTables(doc).flatMap((t) => all(t, 'th').filter((h) => !A.textOf(h) && !hasName(h))));
  rule('table-caption', 'accessibility', 'notice', '1.3.1', 'Data table has no caption', 'Add a caption element or aria-label that says what the table contains.', (doc) => dataTables(doc).filter((t) => !hasName(t)));
  rule('tabindex-positive', 'accessibility', 'warning', '2.4.3', 'Positive tabindex changes the tab order', 'Use tabindex 0 and arrange the elements in the source order instead.', (doc) => all(doc, '[tabindex]').filter((e) => parseInt(e.getAttribute('tabindex'), 10) > 0));
  rule('nested-interactive', 'accessibility', 'error', '4.1.2', 'Interactive element inside another interactive element', 'Do not nest links, buttons or form fields inside a link or button.',
    (doc) => shown(doc, 'a[href],button,[role=button],[role=link]').filter((e) => e.querySelector('a[href],button,input:not([type=hidden]),select,textarea,[tabindex]:not([tabindex^="-"])')));
  rule('click-keyboard', 'accessibility', 'error', '2.1.1', 'Click handler on an element the keyboard cannot reach', 'Use a button or link, or add tabindex="0", a role and key handling.',
    (doc) => shown(doc, '[onclick]').filter((e) => !e.matches('a[href],button,input,select,textarea,summary,label,body,html,option,area') && !e.hasAttribute('tabindex') && !A.role(e).match(/button|link|tab|menuitem|checkbox|radio|switch|option/) && !e.closest('a[href],button,label')));
  rule('dialog-name', 'accessibility', 'warning', '4.1.2', 'Dialog has no name', 'Add aria-labelledby that points to the dialog heading, or an aria-label.', (doc) => shown(doc, 'dialog,[role=dialog],[role=alertdialog]').filter((e) => !hasName(e)));
  rule('accesskey-unique', 'accessibility', 'notice', '4.1.2', 'The same access key is used more than once', 'Give each accesskey a different letter.',
    (doc) => {
      // Access keys that Anuvak set aside while it is on still count: they are the page's own.
      const K = AK.keys || {}, aside = doc === document && K.keptAccessKeys ? K.keptAccessKeys() : [];
      const seen = new Set(), out = [];
      for (const e of all(doc, '[accesskey]').concat(aside)) { const k = (e.getAttribute('accesskey') || (K.keptAccessKey ? K.keptAccessKey(e) : '') || '').toLowerCase(); if (seen.has(k)) out.push(e); seen.add(k); }
      return out;
    });

  // ---------- accessibility: checks that need layout ----------
  const parseColor = (s) => { const m = /^rgba?\(([^)]+)\)/.exec(s || ''); if (!m) return null; const p = m[1].split(/[,\/\s]+/).filter(Boolean).map(parseFloat); return p.length < 3 || p.some(isNaN) ? null : { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const blend = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const hex = (c) => '#' + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const backgroundOf = (el) => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const cs = A.style(e);
      if (cs.backgroundImage && cs.backgroundImage !== 'none') return null;   // image or gradient: cannot be measured reliably
      const c = parseColor(cs.backgroundColor);
      if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; }
    }
    let base = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = layers.length - 1; i >= 0; i--) base = blend(layers[i], base);
    return base;
  };
  AK.contrastOf = (el) => {
    const cs = A.style(el), fg0 = parseColor(cs.color), bg = backgroundOf(el);
    if (!fg0 || !bg) return null;
    const fg = fg0.a < 1 ? blend(fg0, bg) : fg0, size = parseFloat(cs.fontSize) || 16, bold = parseInt(cs.fontWeight, 10) >= 700;
    const large = size >= 24 || (size >= 18.66 && bold);
    return { ratio: ratio(fg, bg), fg: hex(fg), bg: hex(bg), large, aa: large ? 3 : 4.5, aaa: large ? 4.5 : 7 };
  };
  const textElements = (doc) => {
    const out = new Set(), w = doc.createTreeWalker(doc.body || doc.documentElement, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n && out.size < 4000; n = w.nextNode()) {
      const p = n.parentElement;
      if (!p || out.has(p) || !n.data.trim() || /^(script|style|noscript|option|title)$/.test(p.localName)) continue;
      if (AK.uiHost && AK.uiHost.contains(p)) continue;
      const r = p.getClientRects();
      if (!r.length || (r[0].width <= 1 && r[0].height <= 1) || p.closest('[aria-hidden=true],:disabled,[aria-disabled=true]')) continue;
      const cs = A.style(p);
      if (cs.visibility !== 'visible' || parseFloat(cs.opacity) === 0) continue;
      out.add(p);
    }
    return Array.from(out);
  };
  const contrastRule = (aaa) => (doc) => { const out = []; for (const el of textElements(doc)) { const c = AK.contrastOf(el); if (!c) continue; const need = aaa ? c.aaa : c.aa; if (c.ratio < need && (!aaa || c.ratio >= c.aa)) out.push(note(el, 'Contrast ' + c.ratio.toFixed(2) + ' to 1, needs ' + need + ' to 1 (' + c.fg + ' on ' + c.bg + ').')); } return out; };
  rule('contrast', 'accessibility', 'error', '1.4.3', 'Text does not have enough contrast', 'Darken the text or lighten the background until the ratio is at least 4.5 to 1, or 3 to 1 for large text.', contrastRule(false), true);
  rule('contrast-enhanced', 'accessibility', 'notice', '1.4.6', 'Text does not meet enhanced contrast', 'For level AAA use a ratio of at least 7 to 1, or 4.5 to 1 for large text.', contrastRule(true), true);
  rule('link-distinguish', 'accessibility', 'warning', '1.4.1', 'Links inside text are marked by color alone', 'Underline links in body text, or give them 3 to 1 contrast against the surrounding text plus another cue.',
    (doc) => shown(doc, 'p a[href],li a[href]').filter((e) => { const p = e.parentElement, cs = A.style(e), ps = A.style(p); if (!clean(p.textContent.replace(e.textContent, '')) || /underline/.test(cs.textDecorationLine || '') || cs.fontWeight !== ps.fontWeight || parseFloat(cs.borderBottomWidth) > 0 || cs.backgroundColor !== ps.backgroundColor && parseColor(cs.backgroundColor) && parseColor(cs.backgroundColor).a > 0 || e.querySelector('img,svg')) return false; const a = parseColor(cs.color), b = parseColor(ps.color); return !!a && !!b && ratio(a, b) < 3; }), true);
  rule('target-size', 'accessibility', 'warning', '2.5.8', 'Click target is smaller than 24 by 24 pixels', 'Make buttons and standalone links at least 24 by 24 CSS pixels, or add spacing around them.',
    (doc) => shown(doc, 'button,[role=button],input[type=checkbox],input[type=radio],input[type=button],input[type=submit],select,a[href]').filter((e) => { const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || (r.width >= 24 && r.height >= 24)) return false; if (/^(button|select|input)$/.test(e.localName) && A.style(e).appearance === 'auto' && r.height >= 16 && r.width >= 16) return false; if (e.localName === 'a' && A.style(e).display.startsWith('inline') && clean(e.parentElement.textContent) !== clean(e.textContent)) return false; if ((e.type === 'checkbox' || e.type === 'radio') && e.labels && e.labels.length) return false; return true; }), true);
  rule('reflow', 'accessibility', 'warning', '1.4.10', 'The page scrolls sideways', 'Let content wrap so it fits the window width without horizontal scrolling.',
    (doc) => { const d = doc.documentElement; return d.scrollWidth > d.clientWidth + 8 ? [note(null, 'Content is ' + d.scrollWidth + ' pixels wide in a ' + d.clientWidth + ' pixel window.')] : []; }, true);
  rule('focus-visible', 'accessibility', 'warning', '2.4.7', 'Focus outline is removed in the styles', 'Keep a visible focus indicator. If outline is removed, replace it with a clear border, shadow or background change.',
    (doc) => { const out = []; let n = 0; const scan = (rules) => { for (const r of rules) { if (++n > 20000 || out.length > 15) return; if (r.cssRules && !r.selectorText) { scan(r.cssRules); continue; } const s = r.selectorText || ''; if (!/:focus(?!-within)/.test(s) || !r.style) continue; const st = r.style; if ((st.outlineStyle === 'none' || st.outlineWidth === '0px' || /^(0|none)/.test(st.outline)) && !st.boxShadow && !st.border && !st.borderColor && !st.backgroundColor && !st.background && !st.textDecoration) out.push(note(null, s.slice(0, 120))); } }; for (const sh of doc.styleSheets) { try { scan(sh.cssRules); } catch (e) { /* cross origin sheet */ } } return out; }, true);
  rule('justified', 'accessibility', 'notice', '1.4.8', 'Justified text', 'Align paragraphs to one side. Justified text creates uneven gaps that are hard to read.', (doc) => shown(doc, 'p').filter((e) => A.style(e).textAlign === 'justify'), true);

  // ---------- content ----------
  const mainText = (doc) => { const m = doc.querySelector('main,[role=main],article') || doc.body; return m ? clean(m.innerText != null && doc.defaultView ? m.innerText : m.textContent) : ''; };
  const syllables = (w) => { w = w.toLowerCase().replace(/[^a-z]/g, ''); if (w.length <= 3) return w ? 1 : 0; const m = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '').match(/[aeiouy]{1,2}/g); return m ? m.length : 1; };
  AK.textStats = (doc) => {
    const text = mainText(doc), words = text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)), sentences = text.split(/[.!?]+(?:\s|$)/).filter((s) => /\p{L}/u.test(s));
    const out = { words: words.length, sentences: sentences.length, minutes: Math.max(1, Math.round(words.length / 230)) };
    if (/^en/i.test(doc.documentElement.getAttribute('lang') || 'en') && words.length >= 100 && sentences.length) {
      const syl = words.reduce((n, w) => n + syllables(w), 0), wps = words.length / sentences.length, spw = syl / words.length;
      out.flesch = Math.round(206.835 - 1.015 * wps - 84.6 * spw);
      out.grade = Math.round((0.39 * wps + 11.8 * spw - 15.59) * 10) / 10;
      out.longSentences = Math.round((sentences.filter((s) => s.split(/\s+/).length > 30).length / sentences.length) * 100);
    }
    return out;
  };
  rule('readability', 'content', 'warning', '', 'The text is hard to read', 'Use shorter sentences and plainer words. Aim for a reading ease score above 50.',
    (doc) => { const s = AK.textStats(doc); return s.flesch != null && s.flesch < 30 ? [note(null, 'Flesch reading ease ' + s.flesch + ', about grade ' + s.grade + '.')] : []; });
  rule('long-sentences', 'content', 'notice', '', 'Many sentences are very long', 'Split sentences that run past 30 words.',
    (doc) => { const s = AK.textStats(doc); return s.longSentences > 20 ? [note(null, s.longSentences + ' percent of sentences have more than 30 words.')] : []; });
  rule('long-paragraphs', 'content', 'notice', '', 'Very long paragraph', 'Break paragraphs longer than 150 words into smaller ones.', (doc) => shown(doc, 'p').filter((p) => clean(p.textContent).split(' ').length > 150));
  rule('placeholder-text', 'content', 'error', '', 'Placeholder text left on the page', 'Replace lorem ipsum and similar filler with real content.',
    (doc) => shown(doc, 'p,li,h1,h2,h3,h4,td,span,div').filter((e) => /lorem ipsum|dolor sit amet/i.test(e.textContent) && !Array.from(e.children).some((c) => /lorem ipsum|dolor sit amet/i.test(c.textContent))).slice(0, 20));
  rule('all-caps', 'content', 'notice', '', 'Long text in capital letters', 'Use sentence case. Capitals are slower to read and screen readers may spell them out.',
    (doc) => shown(doc, 'p,li,h1,h2,h3,h4,h5,h6').filter((e) => { const t = clean(e.textContent); return t.length > 40 && t === t.toUpperCase() && /[A-Z]{4}/.test(t); }));
  rule('repeated-word', 'content', 'notice', '', 'A word is repeated', 'Remove the doubled word.',
    (doc) => shown(doc, 'p,li').filter((e) => /\b([a-z]{3,})\s+\1\b/i.test(clean(e.textContent)) && !/\b(that that|had had)\b/i.test(e.textContent)).slice(0, 20));
  rule('broken-image', 'content', 'error', '', 'Image failed to load', 'Fix the image address or remove the image.', (doc) => shown(doc, 'img').filter((e) => e.complete && e.naturalWidth === 0 && !!e.getAttribute('src')), true);
  rule('empty-link-target', 'content', 'warning', '', 'Link goes nowhere', 'Give the link a real address, or use a button for actions.',
    (doc) => shown(doc, 'a[href]').filter((e) => /^(#|javascript:\s*(void\(0\))?;?)?$/i.test((e.getAttribute('href') || '').trim()) && !e.getAttribute('role')));
  rule('document-links', 'content', 'notice', '', 'Link opens a document file', 'Say the file type in the link text and check that the document itself is accessible.',
    (doc) => shown(doc, 'a[href]').filter((e) => /\.(pdf|docx?|xlsx?|pptx?)([?#]|$)/i.test(e.getAttribute('href')) && !/pdf|word|excel|powerpoint|document|file/i.test(A.name(e))));
  rule('empty-heading-section', 'content', 'notice', '', 'Heading with no content under it', 'Add content below the heading or remove it.',
    (doc) => { const h = headings(doc); return h.filter((e, i) => h[i + 1] && e.nextElementSibling === h[i + 1] && A.level(h[i + 1], 'heading') <= A.level(e, 'heading')); });

  // ---------- accessibility: second batch ----------
  rule('object-alt', 'accessibility', 'error', '1.1.1', 'Embedded object has no text alternative', 'Add an aria-label or fallback text inside the object element.',
    (doc) => shown(doc, 'object').filter((e) => !hasName(e) && !clean(e.textContent)));
  rule('role-img-alt', 'accessibility', 'error', '1.1.1', 'Element with role img has no name', 'Add an aria-label that describes the image.', (doc) => shown(doc, '[role=img]:not(svg):not(img)').filter((e) => !hasName(e)));
  rule('server-image-map', 'accessibility', 'warning', '2.1.1', 'Server side image map', 'Use a client side image map or separate links. Server side maps cannot be used from the keyboard.', (doc) => all(doc, 'img[ismap]'));
  rule('progress-name', 'accessibility', 'warning', '4.1.2', 'Progress bar or meter has no name', 'Label it with a label element or aria-label.', (doc) => shown(doc, 'progress,meter,[role=progressbar],[role=meter]').filter((e) => !hasName(e)));
  rule('landmark-banner-one', 'accessibility', 'warning', '1.3.1', 'More than one banner landmark', 'Keep one page header at the top level. Headers inside article or section are fine.',
    (doc) => shown(doc, 'header,[role=banner]').filter((e) => A.role(e) === 'banner').slice(1));
  rule('landmark-contentinfo-one', 'accessibility', 'warning', '1.3.1', 'More than one content info landmark', 'Keep one page footer at the top level.',
    (doc) => shown(doc, 'footer,[role=contentinfo]').filter((e) => A.role(e) === 'contentinfo').slice(1));
  const BOOL_ARIA = ['aria-hidden', 'aria-expanded', 'aria-pressed', 'aria-checked', 'aria-selected', 'aria-disabled', 'aria-required', 'aria-readonly', 'aria-modal', 'aria-busy', 'aria-multiline', 'aria-multiselectable', 'aria-atomic'];
  rule('aria-valid-value', 'accessibility', 'error', '4.1.2', 'ARIA state has a value that is not allowed', 'Use true or false. Pressed and checked also allow mixed.',
    (doc) => { const out = []; for (const a of BOOL_ARIA) for (const e of all(doc, '[' + a + ']')) { const v = (e.getAttribute(a) || '').trim().toLowerCase(); if (!/^(true|false|mixed|undefined)$/.test(v)) out.push(note(e, a + '="' + v + '"')); } return out; });
  const AUTOFILL = new Set(('on off name honorific-prefix given-name additional-name family-name honorific-suffix nickname email username new-password current-password one-time-code ' +
    'organization-title organization street-address address-line1 address-line2 address-line3 address-level4 address-level3 address-level2 address-level1 country country-name postal-code ' +
    'cc-name cc-given-name cc-additional-name cc-family-name cc-number cc-exp cc-exp-month cc-exp-year cc-csc cc-type transaction-currency transaction-amount language bday bday-day bday-month ' +
    'bday-year sex tel tel-country-code tel-national tel-area-code tel-local tel-extension impp url photo webauthn').split(' '));
  rule('autocomplete-valid', 'accessibility', 'warning', '1.3.5', 'Autocomplete value is not recognized', 'Use a standard autocomplete token such as email, given-name or tel.',
    (doc) => all(doc, 'input[autocomplete],select[autocomplete],textarea[autocomplete]').filter((e) => { const t = (e.getAttribute('autocomplete') || '').trim().toLowerCase().split(/\s+/).filter((x) => x && !/^(section-.*|shipping|billing|home|work|mobile|fax|pager)$/.test(x)); return t.some((x) => !AUTOFILL.has(x)); }));
  rule('scope-valid', 'accessibility', 'warning', '1.3.1', 'Scope attribute is misused', 'Use scope only on th cells, with the value row, col, rowgroup or colgroup.',
    (doc) => all(doc, '[scope]').filter((e) => e.localName !== 'th' || !/^(row|col|rowgroup|colgroup)$/i.test(e.getAttribute('scope'))));
  rule('td-headers', 'accessibility', 'warning', '1.3.1', 'Headers attribute points outside its table', 'Make every id in the headers attribute match a header cell in the same table.',
    (doc) => all(doc, 'td[headers],th[headers]').filter((e) => { const t = e.closest('table'); return (e.getAttribute('headers') || '').trim().split(/\s+/).filter(Boolean).some((id) => !t || !t.querySelector('[id="' + id.replace(/"/g, '') + '"]')); }));
  rule('dl-structure', 'accessibility', 'warning', '1.3.1', 'Definition list is not built correctly', 'A dl may contain only dt and dd elements, optionally grouped in div.',
    (doc) => all(doc, 'dl').filter((e) => Array.from(e.children).some((c) => !/^(dt|dd|div|script|template)$/.test(c.localName))).concat(all(doc, 'dt,dd').filter((e) => !e.closest('dl'))));
  rule('frame-title-unique', 'accessibility', 'notice', '4.1.2', 'Frames share the same title', 'Give each frame a title that tells it apart from the others.',
    (doc) => { const seen = new Set(), out = []; for (const e of shown(doc, 'iframe[title],frame[title]')) { const t = clean(e.getAttribute('title')).toLowerCase(); if (t && seen.has(t)) out.push(e); seen.add(t); } return out; });
  rule('inline-spacing', 'accessibility', 'warning', '1.4.12', 'Text spacing is locked with important styles', 'Remove !important from inline line-height, letter-spacing and word-spacing so readers can adjust spacing.',
    (doc) => all(doc, '[style]').filter((e) => /(line-height|letter-spacing|word-spacing)\s*:[^;]*!important/i.test(e.getAttribute('style') || '')));
  rule('deprecated-elements', 'accessibility', 'notice', '1.3.1', 'Old presentational elements', 'Replace font, center, big, strike and tt with CSS.', (doc) => all(doc, 'font,center,big,strike,tt'));
  rule('title-only-label', 'accessibility', 'notice', '3.3.2', 'Form field is labelled only by a title', 'Add a visible label. A title appears only on mouse hover.',
    (doc) => shown(doc, CONTROLS).filter((e) => e.getAttribute('title') && !(e.labels && e.labels.length) && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby') && !e.getAttribute('placeholder')));
  rule('image-redundant-alt', 'accessibility', 'notice', '1.1.1', 'Image repeats the link text next to it', 'Use alt="" when the link already has the same text, so it is not read twice.',
    (doc) => shown(doc, 'a[href] img[alt]').filter((e) => { const alt = clean(e.getAttribute('alt')).toLowerCase(); return !!alt && clean(e.closest('a').textContent).toLowerCase() === alt; }));
  rule('aria-hidden-body', 'accessibility', 'error', '4.1.2', 'The whole page is hidden from assistive technology', 'Remove aria-hidden from the body element.', (doc) => all(doc, 'body[aria-hidden=true]'));
  rule('bold-as-heading', 'accessibility', 'notice', '1.3.1', 'Bold text used as a heading', 'If this line introduces a section, mark it up as a heading.',
    (doc) => shown(doc, 'p').filter((p) => { const t = clean(p.textContent); return p.children.length === 1 && /^(strong|b)$/.test(p.children[0].localName) && t === clean(p.children[0].textContent) && t.length > 2 && t.length < 80 && !/[.:;,?!]$/.test(t); }));
  rule('underlined-text', 'accessibility', 'notice', '1.4.1', 'Underlined text that is not a link', 'Avoid underlining plain text. Readers expect underlined text to be a link.', (doc) => shown(doc, 'u').filter((e) => !e.closest('a')));
  rule('scrollable-focus', 'accessibility', 'warning', '2.1.1', 'Scrolling area cannot be reached with the keyboard', 'Add tabindex="0" and a label to the scrolling container, or make sure it holds a focusable element.',
    (doc) => all(doc, 'div,section,pre,ul,ol,article').slice(0, 4000).filter((e) => e.scrollHeight > e.clientHeight + 20 && e.clientHeight > 40 && /auto|scroll/.test(A.style(e).overflowY) && !e.hasAttribute('tabindex') && !e.querySelector(INTERACTIVE) && !A.isHidden(e)), true);

  // ---------- content: second batch ----------
  rule('broken-anchor', 'content', 'warning', '', 'Link to a place on the page that does not exist', 'Make the link point to the id of an element on this page.',
    (doc) => shown(doc, 'a[href^="#"]').filter((e) => { let id = e.getAttribute('href').slice(1); try { id = decodeURIComponent(id); } catch (err) { /* keep raw */ } return id && id !== 'top' && !doc.getElementById(id) && !Array.from(doc.getElementsByName(id)).length; }));
  rule('empty-paragraph', 'content', 'notice', '', 'Empty paragraph', 'Remove empty paragraphs and use CSS margins for spacing.', (doc) => shown(doc, 'p').filter((e) => !clean(e.textContent) && !e.querySelector('img,svg,video,audio,iframe,input,button,canvas,object')).slice(0, 30));
  rule('heading-long', 'content', 'notice', '', 'Very long heading', 'Keep headings short. Move the detail into the paragraph below.', (doc) => headings(doc).filter((e) => A.name(e).length > 120));

  // ---------- SEO ----------
  const meta = (doc, name) => { const m = doc.querySelector('meta[name="' + name + '" i],meta[property="' + name + '" i]'); return m ? clean(m.getAttribute('content')) : ''; };
  AK.metaOf = meta;
  rule('title-length', 'seo', 'warning', '', 'Page title is too short or too long', 'Aim for a title between 10 and 60 characters.',
    (doc) => { const n = clean(doc.title).length; return n && (n < 10 || n > 60) ? [note(null, 'The title has ' + n + ' characters.')] : []; });
  rule('meta-description', 'seo', 'warning', '', 'No meta description', 'Add a meta description of roughly 50 to 160 characters that summarizes the page.', (doc) => (meta(doc, 'description') ? [] : [note(null, 'No meta description found.')]));
  rule('meta-description-length', 'seo', 'notice', '', 'Meta description length', 'Keep the description between 50 and 160 characters so search results do not cut it off.',
    (doc) => { const n = meta(doc, 'description').length; return n && (n < 50 || n > 160) ? [note(null, 'The description has ' + n + ' characters.')] : []; });
  rule('canonical', 'seo', 'notice', '', 'No canonical link', 'Add a link rel=canonical that names the preferred address of this page.', (doc) => (doc.querySelector('link[rel~=canonical i]') ? [] : [note(null, 'No canonical link found.')]));
  rule('noindex', 'seo', 'warning', '', 'The page asks search engines not to index it', 'Remove noindex from the robots meta tag if this page should appear in search results.',
    (doc) => (/noindex/i.test(meta(doc, 'robots') + ' ' + meta(doc, 'googlebot')) ? [note(null, 'robots: ' + meta(doc, 'robots'))] : []));
  rule('viewport', 'seo', 'warning', '', 'No viewport meta tag', 'Add a viewport meta tag so the page fits phone screens.', (doc) => (doc.querySelector('meta[name=viewport]') ? [] : [note(null, 'No viewport meta tag found.')]));
  rule('open-graph', 'seo', 'notice', '', 'Social sharing tags are missing', 'Add og:title, og:description and og:image so shared links show a preview.',
    (doc) => { const miss = ['og:title', 'og:description', 'og:image'].filter((p) => !meta(doc, p)); return miss.length ? [note(null, 'Missing: ' + miss.join(', '))] : []; });
  rule('structured-data', 'seo', 'notice', '', 'No structured data', 'Add schema.org structured data in JSON-LD to help search engines and AI assistants understand the page.',
    (doc) => (doc.querySelector('script[type="application/ld+json"],[itemscope]') ? [] : [note(null, 'No JSON-LD or microdata found.')]));
  rule('structured-data-valid', 'seo', 'warning', '', 'Structured data cannot be parsed', 'Fix the JSON syntax in the JSON-LD script.',
    (doc) => all(doc, 'script[type="application/ld+json"]').filter((s) => { try { JSON.parse(s.textContent); return false; } catch (e) { return true; } }));
  rule('favicon', 'seo', 'notice', '', 'No favicon declared', 'Add a link rel=icon so browsers and search results show the site icon.', (doc) => (doc.querySelector('link[rel~=icon i]') ? [] : [note(null, 'No icon link found.')]));
  rule('url-form', 'seo', 'notice', '', 'The address is long or uses underscores', 'Prefer short, lowercase addresses with hyphens between words.',
    (doc) => { const u = doc.defaultView ? doc.defaultView.location : null; return u && (u.pathname.length > 100 || /_/.test(u.pathname)) ? [note(null, u.pathname)] : []; }, true);
  rule('multiple-titles', 'seo', 'warning', '', 'More than one title element', 'Keep a single title element in the head.', (doc) => (all(doc, 'head > title').length > 1 ? [note(null, 'Several title elements found.')] : []));

  // ---------- user experience and speed ----------
  rule('small-text', 'ux', 'notice', '', 'Very small text', 'Use at least 12 pixel text. 16 pixels is a comfortable body size.',
    (doc) => textElements(doc).filter((e) => parseFloat(A.style(e).fontSize) < 11).slice(0, 40), true);
  rule('image-dimensions', 'ux', 'notice', '', 'Image without width and height', 'Set width and height so the layout does not jump while the image loads.',
    (doc) => shown(doc, 'img').filter((e) => !e.getAttribute('width') && !e.getAttribute('height') && !/aspect-ratio|width|height/.test(e.getAttribute('style') || '') && e.naturalWidth > 60 && A.style(e).aspectRatio === 'auto').slice(0, 40), true);
  rule('image-oversized', 'ux', 'notice', '', 'Image is much larger than it is shown', 'Serve a resized image. This one has more than four times the pixels it needs.',
    (doc) => shown(doc, 'img').filter((e) => { const r = e.getBoundingClientRect(), d = (doc.defaultView && doc.defaultView.devicePixelRatio) || 1; return r.width > 40 && e.naturalWidth * e.naturalHeight > 4 * r.width * r.height * d * d && e.naturalWidth > 600; }).slice(0, 40), true);
  rule('dom-size', 'ux', 'notice', '', 'The page has a very large number of elements', 'Simplify the markup. Large pages are slow for browsers and for assistive technology.',
    (doc) => { const n = doc.getElementsByTagName('*').length; return n > 3000 ? [note(null, n + ' elements.')] : []; });

  // ---------- privacy and compliance ----------
  rule('https', 'privacy', 'error', '', 'The page is not served over HTTPS', 'Serve every page over HTTPS.',
    (doc) => { const l = doc.defaultView && doc.defaultView.location; return l && l.protocol === 'http:' && !/^(localhost|127\.|\[::1\])/.test(l.host) ? [note(null, l.origin)] : []; }, true);
  rule('mixed-content', 'privacy', 'error', '', 'Insecure resources on a secure page', 'Load every script, image, frame and stylesheet over HTTPS.',
    (doc) => (doc.defaultView && doc.defaultView.location.protocol === 'https:' ? all(doc, 'img[src^="http:"],script[src^="http:"],iframe[src^="http:"],link[rel=stylesheet][href^="http:"],video[src^="http:"],audio[src^="http:"]') : []), true);
  rule('insecure-form', 'privacy', 'error', '', 'Form sends data without encryption', 'Post forms to an HTTPS address.', (doc) => all(doc, 'form[action^="http:"]'));
  rule('password-http', 'privacy', 'error', '', 'Password field on an insecure page', 'Only ask for passwords on HTTPS pages.',
    (doc) => (doc.defaultView && doc.defaultView.location.protocol === 'http:' && !/^(localhost|127\.)/.test(doc.defaultView.location.host) ? all(doc, 'input[type=password]') : []), true);
  rule('privacy-link', 'privacy', 'warning', '', 'No link to a privacy policy', 'Link to your privacy policy from every page, usually in the footer.',
    (doc) => (all(doc, 'a[href]').some((a) => /privacy|datenschutz|confidentialit|privacidad/i.test(a.textContent + ' ' + a.getAttribute('href'))) ? [] : [note(null, 'No privacy policy link found.')]));
  rule('accessibility-statement', 'privacy', 'notice', '', 'No link to an accessibility statement', 'Publish an accessibility statement and link to it. Many public sector rules require one.',
    (doc) => (all(doc, 'a[href]').some((a) => /accessib|barrierefrei|accesibilidad/i.test(a.textContent + ' ' + a.getAttribute('href'))) ? [] : [note(null, 'No accessibility statement link found.')]));
  rule('script-integrity', 'privacy', 'notice', '', 'Third party scripts without integrity checks', 'Add integrity and crossorigin attributes to scripts loaded from other sites where the file is versioned.',
    (doc) => { const host = doc.defaultView ? doc.defaultView.location.host : ''; return all(doc, 'script[src]').filter((s) => { try { return !s.integrity && new URL(s.src, doc.baseURI).host !== host; } catch (e) { return false; } }).slice(0, 30); }, true);
})();
