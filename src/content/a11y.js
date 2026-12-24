// Anuvak accessibility model: roles (HTML-AAM + ARIA), accessible names (accname),
// states, values and the spoken descriptions built from them. A browser extension cannot read
// the platform accessibility tree, so this module computes the same information from the DOM.
(() => {
  'use strict';
  const AK = globalThis.__anuvak;
  if (!AK || AK.a11y) return;
  const A = (AK.a11y = {});
  const clean = AK.clean;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const FAKE = { display: '', visibility: 'visible', contentVisibility: '', whiteSpace: 'normal', listStyleType: '', content: '', cursor: '' };

  A.style = (el, pseudo) => {
    const view = el.ownerDocument && el.ownerDocument.defaultView;
    if (!view) return FAKE;
    try { return view.getComputedStyle(el, pseudo || null) || FAKE; } catch (e) { return FAKE; }
  };

  // ----- flat tree helpers (light DOM + shadow DOM + slots) -----
  // Closed shadow roots are reachable only through an extension API. They can sit on custom elements and on
  // the few built-in elements that may host a shadow root, so only those are asked.
  const HOST_TAGS = new Set(['article', 'aside', 'blockquote', 'body', 'div', 'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'main', 'nav', 'p', 'section', 'span']);
  A.shadow = (el) => {
    if (el.shadowRoot) return el.shadowRoot;
    const tag = el.localName;
    if (!tag || (tag.indexOf('-') < 0 && !HOST_TAGS.has(tag))) return null;
    try {
      const dom = AK.api && AK.api.dom;
      if (dom && dom.openOrClosedShadowRoot) return dom.openOrClosedShadowRoot(el);
      if (el.openOrClosedShadowRoot) return el.openOrClosedShadowRoot;
    } catch (e) { /* not available */ }
    return null;
  };
  A.kids = (el) => {
    const sr = A.shadow(el);
    if (sr) return sr.childNodes;
    if (el.localName === 'slot' && el.assignedNodes) {
      const a = el.assignedNodes({ flatten: true });
      if (a.length) return a;
    }
    return el.childNodes;
  };
  A.parent = (node) => {
    const p = node.assignedSlot || node.parentNode;
    if (!p) return null;
    if (p.nodeType === 11) return p.host || null;
    return p.nodeType === 1 ? p : null;
  };

  const hiddenSelf = (el) => {
    if (el.getAttribute('aria-hidden') === 'true') return true;
    if (!el.ownerDocument.defaultView) return el.hasAttribute('hidden') || /display\s*:\s*none/i.test(el.getAttribute('style') || '');
    const s = A.style(el);
    return s.display === 'none' || (!!s.visibility && s.visibility !== 'visible');
  };
  // True when the element or any ancestor is removed from the accessibility tree.
  // The dialog that blocks the rest of the page right now, if any: a native modal dialog, or a visible
  // dialog marked aria-modal="true". Browsers hide everything outside it from screen readers while it is open.
  A.modalRoot = () => {
    let list = [];
    try { list = Array.from(document.querySelectorAll('dialog:modal')); } catch (e) { list = []; }
    if (!list.length) {
      list = Array.from(document.querySelectorAll('[aria-modal="true"]')).filter((el) => /^(dialog|alertdialog)$/.test(A.role(el)) && !A.isHidden(el) && el.getClientRects().length > 0);
    }
    if (!list.length) return null;
    const ae = AK.activeEl();
    return list.find((d) => ae && d.contains(ae)) || list[list.length - 1];
  };
  A.isHidden = (el) => {
    for (let e = el; e && e.nodeType === 1; e = A.parent(e)) {
      if (e.hasAttribute('inert')) return true;
      if (e === el ? hiddenSelf(e) : (e.getAttribute('aria-hidden') === 'true' || A.style(e).display === 'none' || (!e.ownerDocument.defaultView && e.hasAttribute('hidden')))) return true;
      const p = e.parentElement;
      if (p && p.localName === 'details' && !p.open && e.localName !== 'summary') return true;
    }
    return false;
  };
  A.isFocusable = (el) => !el.disabled && (el.tabIndex >= 0 || el.hasAttribute('tabindex') || el.isContentEditable === true);

  // ----- roles -----
  const ROLES = new Set(('alert alertdialog application article banner blockquote button caption cell checkbox code columnheader ' +
    'combobox complementary contentinfo definition deletion dialog directory document emphasis feed figure form generic grid gridcell ' +
    'group heading img image insertion link list listbox listitem log main mark marquee math menu menubar menuitem menuitemcheckbox ' +
    'menuitemradio meter navigation none note option paragraph presentation progressbar radio radiogroup region row rowgroup rowheader ' +
    'scrollbar search searchbox separator slider spinbutton status strong subscript superscript switch tab table tablist tabpanel term ' +
    'textbox time timer toolbar tooltip tree treegrid treeitem').split(' '));
  A.ROLES = ROLES;
  A.LANDMARKS = new Set(['banner', 'navigation', 'main', 'complementary', 'contentinfo', 'search', 'form', 'region']);

  let roleCache = new WeakMap(), nameCache = new WeakMap(), tableCache = new WeakMap(), listCache = new WeakMap(), layoutCache = new WeakMap();
  A.resetCache = () => { roleCache = new WeakMap(); nameCache = new WeakMap(); tableCache = new WeakMap(); listCache = new WeakMap(); layoutCache = new WeakMap(); };

  const hasAuthorName = (el) => !!(clean(el.getAttribute('aria-label')) || (el.getAttribute('aria-labelledby') && idrefs(el, 'aria-labelledby').length) || clean(el.getAttribute('title')));
  const inSection = (el) => !!(el.parentElement && el.parentElement.closest('article,aside,main,nav,section,[role=article],[role=complementary],[role=main],[role=navigation],[role=region]'));

  const isLayoutTable = (t) => {
    let v = layoutCache.get(t);
    if (v !== undefined) return v;
    const r = (t.getAttribute('role') || '').trim().toLowerCase();
    if (r === 'presentation' || r === 'none') v = true;
    else if (r) v = false;
    else if (t.caption || t.tHead || t.hasAttribute('summary') || t.querySelector('th,[scope],[headers]')) v = false;
    else {
      const rows = t.rows ? t.rows.length : 0;
      let cols = 0;
      if (rows) for (const c of t.rows[0].cells) cols += c.colSpan || 1;
      v = rows < 2 || cols < 2 || !!t.querySelector('table');
    }
    layoutCache.set(t, v);
    return v;
  };
  A.isLayoutTable = isLayoutTable;
  const ownTable = (el) => el.closest('table');

  const inputRole = (el) => {
    const t = (el.getAttribute('type') || 'text').toLowerCase();
    switch (t) {
      case 'button': case 'submit': case 'reset': case 'image': case 'file': case 'color': return 'button';
      case 'checkbox': return 'checkbox';
      case 'radio': return 'radio';
      case 'range': return 'slider';
      case 'number': return 'spinbutton';
      case 'hidden': return '';
      case 'search': return el.hasAttribute('list') ? 'combobox' : 'searchbox';
      default: return el.hasAttribute('list') ? 'combobox' : 'textbox';
    }
  };

  const implicitRole = (el) => {
    const tag = el.localName;
    if (el.namespaceURI === SVG_NS) {
      if (tag === 'svg') return 'svg';
      if (tag === 'a' && (el.hasAttribute('href') || el.hasAttribute('xlink:href'))) return 'link';
      return '';
    }
    if (tag === 'math') return 'math';
    if (el.isContentEditable && !(el.parentElement && el.parentElement.isContentEditable) && tag !== 'body' && tag !== 'html') return 'textbox';
    switch (tag) {
      case 'a': case 'area': return el.hasAttribute('href') ? 'link' : '';
      case 'article': return 'article';
      case 'aside':   // an aside inside sectioning content is a landmark only when it is named
        return el.parentElement && el.parentElement.closest('article,aside,nav,section') && !hasAuthorName(el) ? '' : 'complementary';
      case 'blockquote': return 'blockquote';
      case 'button': return 'button';
      case 'summary': return el.parentElement && el.parentElement.localName === 'details' ? 'button' : '';
      case 'dialog': return 'dialog';
      case 'dd': return 'definition';
      case 'dt': return 'term';
      case 'dl': return 'list';
      case 'fieldset': case 'details': return 'group';
      case 'figure': return 'figure';
      case 'footer': return inSection(el) ? '' : 'contentinfo';
      case 'header': return inSection(el) ? '' : 'banner';
      case 'form': return hasAuthorName(el) ? 'form' : '';
      case 'h1': case 'h2': case 'h3': case 'h4': case 'h5': case 'h6': return 'heading';
      case 'hr': return 'separator';
      case 'img': return el.getAttribute('alt') === '' && !clean(el.getAttribute('aria-label')) && !(el.getAttribute('aria-labelledby') && idrefs(el, 'aria-labelledby').length) ? 'presentation' : 'img';
      case 'input': return inputRole(el);
      case 'li': {   // inside a ul or ol that was given another role (none, tablist, menu) the items are no longer list items
        const list = el.parentElement;
        return list && /^(ul|ol|menu)$/.test(list.localName) && list.hasAttribute('role') && A.role(list) !== 'list' ? '' : 'listitem';
      }
      case 'main': return 'main';
      case 'menu': case 'ol': case 'ul': return 'list';
      case 'meter': return 'meter';
      case 'nav': return 'navigation';
      case 'optgroup': return 'group';
      case 'option': return 'option';
      case 'output': return 'status';
      case 'progress': return 'progressbar';
      case 'search': return 'search';
      case 'section': return hasAuthorName(el) ? 'region' : '';
      case 'select': return el.multiple || el.size > 1 ? 'listbox' : 'combobox';
      case 'textarea': return 'textbox';
      case 'table': return isLayoutTable(el) ? '' : 'table';
      case 'tbody': case 'thead': case 'tfoot': { const t = ownTable(el); return t && !isLayoutTable(t) ? 'rowgroup' : ''; }
      case 'tr': { const t = ownTable(el); return t && !isLayoutTable(t) ? 'row' : ''; }
      case 'td': {
        const t = ownTable(el);
        if (!t || isLayoutTable(t)) return '';
        const tr = A.role(t);
        return tr === 'grid' || tr === 'treegrid' ? 'gridcell' : 'cell';
      }
      case 'th': {
        const t = ownTable(el);
        if (!t || isLayoutTable(t)) return '';
        const scope = (el.getAttribute('scope') || '').toLowerCase();
        if (scope === 'row' || scope === 'rowgroup') return 'rowheader';
        if (scope === 'col' || scope === 'colgroup') return 'columnheader';
        const row = el.parentElement;
        if (!row || (row.parentElement && row.parentElement.localName === 'thead')) return 'columnheader';
        return Array.from(row.children).every((c) => c.localName === 'th') ? 'columnheader' : 'rowheader';
      }
      case 'iframe': case 'frame': return 'frame';
      case 'video': return 'video';
      case 'audio': return 'audio';
      case 'object': case 'embed': return 'embedded';
      case 'mark': return 'mark';
      case 'ins': return 'insertion';
      case 'del': case 's': return 'deletion';
      case 'canvas': return hasAuthorName(el) ? 'img' : '';
      case 'p': return 'paragraph';
      case 'caption': return 'caption';
      case 'datalist': return 'listbox';
    }
    return '';
  };

  const CONTEXT = { listitem: ['list'], option: ['listbox', 'combobox', 'group'], treeitem: ['tree', 'treegrid', 'group'] };
  const computeRole = (el) => {
    const attr = el.getAttribute('role');
    if (attr) {
      for (let t of attr.trim().toLowerCase().split(/\s+/)) {
        if (!ROLES.has(t)) continue;
        if (t === 'image') t = 'img';
        if (t === 'none') t = 'presentation';
        if (t === 'presentation' && (A.isFocusable(el) || el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby'))) break;
        if (t === 'generic') return '';
        if (CONTEXT[t] && !A.closestRole(el, CONTEXT[t])) continue;   // outside the widget it belongs to, the role is not exposed
        if (t === 'directory') t = 'list';   // deprecated synonym
        if ((t === 'region' || t === 'form') && !hasAuthorName(el)) continue;   // nameless landmark: fall back to the next role
        return t;
      }
    }
    return implicitRole(el);
  };
  A.role = (el) => {
    let r = roleCache.get(el);
    if (r === undefined) { r = computeRole(el) || ''; roleCache.set(el, r); }
    return r;
  };
  A.closestRole = (el, roles) => {
    for (let p = A.parent(el); p; p = A.parent(p)) if (roles.includes(A.role(p))) return p;
    return null;
  };

  // ----- accessible name (accname 1.2, simplified where browsers also simplify) -----
  const NAME_FROM_CONTENT = new Set(['button', 'cell', 'checkbox', 'columnheader', 'gridcell', 'heading', 'link', 'menuitem',
    'menuitemcheckbox', 'menuitemradio', 'option', 'radio', 'row', 'rowheader', 'switch', 'tab', 'tooltip', 'treeitem', 'term']);
  const NESTED = new Set(['group', 'tree', 'menu', 'list']);   // a tree item or menu item is not named by the branch under it
  const CONTENT_TAGS = new Set(['label', 'legend', 'caption', 'figcaption', 'summary']);
  const NO_TEXT = new Set(['script', 'style', 'noscript', 'template', 'title', 'desc']);

  const idrefs = (el, attr) => {
    const v = el.getAttribute(attr);
    if (!v) return [];
    const root = el.getRootNode ? el.getRootNode() : el.ownerDocument;
    const get = (id) => (root.getElementById ? root.getElementById(id) : null) || el.ownerDocument.getElementById(id);
    return v.trim().split(/\s+/).map(get).filter(Boolean);
  };
  A.idrefs = idrefs;
  const cssString = (t) => t.replace(/\\([0-9a-f]{1,6}\s?|[^])/gi, (m, x) => (/^[0-9a-f]/i.test(x) ? String.fromCodePoint(parseInt(x, 16)) : x));
  // Generated content. CSS allows "content: <what is drawn> / <alternative text>"; when alternative
  // text is given it replaces what is drawn, and an empty alternative means decoration.
  const pseudoText = (el, which) => {
    const c = A.style(el, which).content;
    if (!c || c === 'none' || c === 'normal') return '';
    const parts = [[], []];
    const re = /"((?:[^"\\]|\\[^])*)"|attr\(\s*([^)\s,]+)[^)]*\)|(\/)|[a-z-]+\([^)]*\)|[^\s"\/]+/gi;
    let side = 0, m;
    while ((m = re.exec(c))) {
      if (m[3]) side = 1;
      else if (m[1] !== undefined) parts[side].push(cssString(m[1]));
      else if (m[2]) parts[side].push(el.getAttribute(m[2]) || '');
    }
    return parts[side].join('').replace(/[-]/g, '');
  };
  const transformed = (el, text) => {
    const t = A.style(el).textTransform;
    if (!t || t === 'none') return text;
    if (t === 'uppercase') return text.toUpperCase();
    if (t === 'lowercase') return text.toLowerCase();
    if (t === 'capitalize') return text.replace(/(^|[^\p{L}\p{N}'])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
    return text;
  };
  const isBlock = (el) => { const d = A.style(el).display; return !!d && d !== 'inline' && d !== 'contents'; };   // inline-block and the like also break words apart
  const childTag = (el, tag) => { for (const c of el.children) if (c.localName === tag) return c; return null; };

  const embeddedValue = (el, role) => {
    const tag = el.localName;
    if (role === 'textbox' || role === 'searchbox') return tag === 'input' || tag === 'textarea' ? el.value : el.textContent;
    if (role === 'combobox' || role === 'listbox') {
      if (tag === 'select') return Array.from(el.selectedOptions || []).map((o) => o.text).join(' ');
      if (tag === 'input') return el.value;
      const sel = el.querySelector('[role=option][aria-selected=true]');
      return sel ? sel.textContent : el.getAttribute('aria-valuetext') || (role === 'combobox' ? el.textContent : '');
    }
    if (role === 'slider' || role === 'spinbutton' || role === 'scrollbar') return el.getAttribute('aria-valuetext') || el.getAttribute('aria-valuenow') || (el.value != null ? String(el.value) : '');
    return null;
  };

  const nameOf = (node, ctx) => {
    if (node.nodeType === 3) return node.data;
    if (node.nodeType !== 1) return '';
    const el = node, tag = el.localName;
    if (NO_TEXT.has(tag) && !ctx.root) return '';
    if (ctx.seen.has(el)) return '';
    const hid = !ctx.root && hiddenSelf(el);
    if (hid && !ctx.ref && !ctx.inHidden) {
      if (el.getAttribute('aria-hidden') === 'true' || !el.ownerDocument.defaultView || A.style(el).display === 'none') return '';
      // visibility: hidden hides this element's own text, but a descendant can switch visibility back on.
      let seenText = '';
      for (const k of A.kids(el)) if (k.nodeType === 1) { const t = nameOf(k, { seen: ctx.seen, rec: true, lb: ctx.lb }); if (t) seenText += ' ' + t + ' '; }
      return seenText;
    }
    ctx.seen.add(el);
    const sub = { seen: ctx.seen, rec: true, lb: ctx.lb, inHidden: ctx.inHidden || (ctx.ref && hid) };
    if (!ctx.lb) {
      const refs = idrefs(el, 'aria-labelledby');
      if (refs.length) {
        const s = clean(refs.map((r) => (r === el ? nameOf(r, { seen: new Set(), rec: true, lb: true, root: true }) : nameOf(r, { seen: ctx.seen, rec: true, ref: true, lb: true }))).join(' '));
        if (s) return s;
      }
    }
    const role = A.role(el);
    if (ctx.rec && !ctx.root) { const v = embeddedValue(el, role); if (v != null) return v; }
    const al = clean(el.getAttribute('aria-label'));
    if (al) return al;
    // native markup
    if (tag === 'input') {
      const t = (el.getAttribute('type') || 'text').toLowerCase();
      if (t === 'button' || t === 'submit' || t === 'reset') {
        const v = el.getAttribute('value');
        if (v) return v;
        if (t !== 'button') return t === 'submit' ? 'Submit' : 'Reset';
      }
      if (t === 'image') return el.getAttribute('alt') || el.getAttribute('title') || 'Submit';
    }
    if (el.labels && el.labels.length && tag !== 'label') {
      const s = clean(Array.from(el.labels).map((l) => nameOf(l, sub)).join(' '));
      if (s) return s;
    }
    if (tag === 'img' || tag === 'area') { const alt = clean(el.getAttribute('alt')); if (alt) return alt; }
    if (tag === 'fieldset') { const lg = childTag(el, 'legend'); if (lg) { const s = clean(nameOf(lg, sub)); if (s) return s; } }
    if (tag === 'figure') { const fc = childTag(el, 'figcaption'); if (fc) { const s = clean(nameOf(fc, sub)); if (s) return s; } }
    if (tag === 'table' && el.caption) { const s = clean(nameOf(el.caption, sub)); if (s) return s; }
    if (tag === 'svg') { const t = childTag(el, 'title'); if (t && clean(t.textContent)) return t.textContent; }
    if ((tag === 'optgroup' || tag === 'option') && el.getAttribute('label')) return el.getAttribute('label');
    // content
    if (ctx.rec || NAME_FROM_CONTENT.has(role) || CONTENT_TAGS.has(tag)) {
      let out = pseudoText(el, '::before');
      for (const k of A.kids(el)) {
        if (k.nodeType === 3) out += transformed(el, k.data);
        else if (k.nodeType === 1) {
          if (k.localName === 'br') { out += ' '; continue; }
          if (ctx.root && (role === 'treeitem' || role === 'menuitem') && NESTED.has(A.role(k))) continue;
          const s = nameOf(k, sub);
          if (s) out += isBlock(k) ? ' ' + s + ' ' : s;
        }
      }
      out += pseudoText(el, '::after');
      if (clean(out)) return out;
      if (out && ctx.rec && !ctx.root) return ' ';   // an element holding only white space still separates words
    }
    const title = clean(el.getAttribute('title'));
    if (title) return title;
    if (tag === 'input' || tag === 'textarea') { const ph = clean(el.getAttribute('placeholder')); if (ph) return ph; }
    return clean(el.getAttribute('aria-placeholder')) || '';
  };

  A.name = (el) => {
    let n = nameCache.get(el);
    if (n === undefined) {
      n = clean(nameOf(el, { seen: new Set(), rec: false, lb: false, root: true }));
      nameCache.set(el, n);
    }
    return n;
  };
  // Visible text of a subtree, with images and controls replaced by their names.
  A.textOf = (node) => clean(nameOf(node, { seen: new Set(), rec: true, lb: true, root: node.nodeType === 1 }));
  A.description = (el) => {
    const refs = idrefs(el, 'aria-describedby');
    let d = refs.length ? clean(refs.map((r) => nameOf(r, { seen: new Set(), rec: true, ref: true, lb: true })).join(' ')) : '';
    if (!d) d = clean(el.getAttribute('aria-description'));
    if (!d) { const t = clean(el.getAttribute('title')); if (t && t !== A.name(el)) d = t; }
    return d;
  };

  // ----- states, values, positions -----
  const matches = (el, sel) => { try { return el.matches(sel); } catch (e) { return false; } };
  A.states = (el, role) => {
    if (role == null) role = A.role(el);
    const out = [], g = (a) => el.getAttribute(a), tag = el.localName;
    if (role === 'checkbox' || role === 'radio' || role === 'switch' || role === 'menuitemcheckbox' || role === 'menuitemradio') {
      let c = g('aria-checked');
      if (tag === 'input') c = el.indeterminate ? 'mixed' : String(!!el.checked);
      if (role === 'switch') out.push(c === 'true' ? 'on' : 'off');
      else out.push(c === 'true' ? 'checked' : c === 'mixed' ? 'half checked' : 'not checked');
    }
    const pressed = g('aria-pressed');
    if (pressed != null && role === 'button') out.push(pressed === 'true' ? 'pressed' : pressed === 'mixed' ? 'half pressed' : 'not pressed');
    let exp = g('aria-expanded');
    if (tag === 'summary' && el.parentElement && el.parentElement.localName === 'details') exp = String(!!el.parentElement.open);
    if (exp === 'true') out.push('expanded'); else if (exp === 'false') out.push('collapsed');
    if (g('aria-selected') === 'true' || (tag === 'option' && el.selected)) out.push('selected');
    const cur = g('aria-current');
    if (cur && cur !== 'false') out.push(cur === 'true' ? 'current' : 'current ' + cur);
    if (role === 'textbox' || role === 'searchbox' || role === 'combobox' || role === 'spinbutton') {
      if (el.readOnly || g('aria-readonly') === 'true') out.push('read only');
      if (tag === 'textarea' || g('aria-multiline') === 'true' || (role === 'textbox' && el.isContentEditable)) out.push('multi line');
      if (tag === 'input' && el.type === 'password') out.push('protected');
      const ac = g('aria-autocomplete');
      if ((ac && ac !== 'none') || (tag === 'input' && el.hasAttribute('list'))) out.push('has auto complete');
    }
    const hp = g('aria-haspopup');
    if (hp && hp !== 'false') {
      if (role === 'menuitem') out.push('sub menu');
      else if (!(role === 'button' && (hp === 'true' || hp === 'menu'))) out.push('has popup');
    }
    if (el.required === true || g('aria-required') === 'true') out.push('required');
    const inv = g('aria-invalid');
    if (inv && inv !== 'false') out.push('invalid entry');
    if (el.disabled === true || g('aria-disabled') === 'true' || ((tag === 'input' || tag === 'button' || tag === 'select' || tag === 'textarea') && matches(el, ':disabled'))) out.push('unavailable');
    if (g('aria-busy') === 'true') out.push('busy');
    const sort = g('aria-sort');
    if (sort && sort !== 'none') out.push('sorted ' + sort);
    if (g('aria-details')) out.push('has details');
    return out;
  };

  A.level = (el, role) => {
    if (role == null) role = A.role(el);
    const l = parseInt(el.getAttribute('aria-level'), 10);
    if (l > 0) return l;
    if (role === 'heading') { const m = /^h([1-6])$/.exec(el.localName); return m ? +m[1] : 2; }
    return 0;
  };

  const OWNERS = { tab: ['tablist'], option: ['listbox'], menuitem: ['menu', 'menubar'], menuitemcheckbox: ['menu', 'menubar'], menuitemradio: ['menu', 'menubar'], treeitem: ['group', 'tree'], radio: ['radiogroup'] };
  A.position = (el, role) => {
    if (role == null) role = A.role(el);
    const pi = el.getAttribute('aria-posinset'), ss = el.getAttribute('aria-setsize');
    if (pi) return +ss > 0 ? pi + ' of ' + ss : '';
    let sibs = null;
    if (el.localName === 'option') {
      const s = el.closest('select,datalist');
      if (s) sibs = Array.from(s.querySelectorAll('option'));
    } else if (role === 'radio' && el.localName === 'input' && el.name) {
      const root = el.form || (el.getRootNode ? el.getRootNode() : el.ownerDocument);
      sibs = Array.from(root.querySelectorAll('input[type=radio]')).filter((r) => r.name === el.name);
    } else if (OWNERS[role]) {
      const owner = A.closestRole(el, OWNERS[role]);
      if (owner) {
        const same = role.startsWith('menuitem') ? ['menuitem', 'menuitemcheckbox', 'menuitemradio'] : [role];
        sibs = Array.from(owner.querySelectorAll('[role]')).filter((x) => same.includes(A.role(x)) && A.closestRole(x, OWNERS[role]) === owner);
      }
    }
    if (sibs && sibs.length > 1) { const i = sibs.indexOf(el); if (i >= 0) return (i + 1) + ' of ' + sibs.length; }
    return '';
  };

  A.value = (el, role) => {
    if (role == null) role = A.role(el);
    const tag = el.localName, g = (a) => el.getAttribute(a);
    if (role === 'textbox' || role === 'searchbox') {
      if (tag === 'input' && el.type === 'password') return el.value ? el.value.length + ' characters' : 'blank';
      const s = clean(tag === 'input' || tag === 'textarea' ? el.value : (el.innerText != null ? el.innerText : el.textContent));
      return s ? s.slice(0, 300) : 'blank';
    }
    if (role === 'combobox') {
      if (tag === 'select') { const o = el.selectedOptions && el.selectedOptions[0]; return o ? clean(o.label || o.text) : ''; }
      if (tag === 'input') return clean(el.value) || 'blank';
      return clean(g('aria-valuetext') || '');
    }
    if (role === 'listbox' && tag === 'select') return Array.from(el.selectedOptions || []).map((o) => clean(o.text)).join(', ');
    if (role === 'slider' || role === 'spinbutton' || role === 'scrollbar' || role === 'meter') return clean(g('aria-valuetext') || g('aria-valuenow') || (el.value != null ? String(el.value) : ''));
    if (role === 'progressbar') {
      const vt = g('aria-valuetext');
      if (vt) return vt;
      let now = g('aria-valuenow'), max = g('aria-valuemax') || 100, min = g('aria-valuemin') || 0;
      if (tag === 'progress') { if (!el.hasAttribute('value')) return ''; now = el.value; max = el.max; min = 0; }
      if (now == null || now === '') return '';
      return Math.round(((+now - +min) / ((+max - +min) || 1)) * 100) + '%';
    }
    if (tag === 'input' && el.type === 'file') return el.files && el.files.length ? Array.from(el.files).map((f) => f.name).join(', ') : 'no file selected';
    if (tag === 'input' && el.type === 'color') return el.value;
    return '';
  };

  // ----- spoken labels -----
  const ROLE_LABEL = {
    link: 'link', button: 'button', checkbox: 'check box', radio: 'radio button', textbox: 'edit', searchbox: 'search edit',
    combobox: 'combo box', listbox: 'list box', option: '', slider: 'slider', spinbutton: 'spin button', switch: 'switch',
    tab: 'tab', tablist: 'tab control', tabpanel: 'property page', menu: 'menu', menubar: 'menu bar', menuitem: 'menu item',
    menuitemcheckbox: 'check menu item', menuitemradio: 'radio menu item', tree: 'tree view', treeitem: 'tree view item',
    grid: 'table', treegrid: 'table', table: 'table', row: 'row', columnheader: 'column header', rowheader: 'row header',
    heading: 'heading', img: 'graphic', svg: 'graphic', figure: 'figure', list: 'list', separator: 'separator', dialog: 'dialog',
    alertdialog: 'alert dialog', alert: 'alert', progressbar: 'progress bar', meter: 'meter', toolbar: 'tool bar', tooltip: 'tool tip',
    group: 'grouping', radiogroup: 'grouping', article: 'article', application: 'application', math: 'math', note: 'note',
    blockquote: 'block quote', banner: 'banner landmark', navigation: 'navigation landmark', main: 'main landmark',
    complementary: 'complementary landmark', contentinfo: 'content info landmark', search: 'search landmark', form: 'form landmark',
    region: 'region landmark', scrollbar: 'scroll bar', frame: 'frame', video: 'video', audio: 'audio', embedded: 'embedded object',
    mark: 'highlighted', insertion: 'inserted', deletion: 'deleted', definition: 'definition', term: 'term', status: 'status', log: 'log', feed: 'feed'
  };
  A.roleLabel = (el, role) => {
    if (role == null) role = A.role(el);
    const rd = clean(el.getAttribute('aria-roledescription'));
    if (rd) return rd;
    if (el.localName === 'input') {
      const t = el.type;
      if (t === 'file') return 'file upload button';
      if (t === 'color') return 'color picker button';
      if (t === 'date' || t === 'month' || t === 'week') return 'date edit';
      if (t === 'time') return 'time edit';
      if (t === 'datetime-local') return 'date and time edit';
    }
    if (role === 'button') {
      if (el.hasAttribute('aria-pressed')) return 'toggle button';
      const hp = el.getAttribute('aria-haspopup');
      if (hp === 'true' || hp === 'menu') return 'menu button';
    }
    return ROLE_LABEL[role] || '';
  };

  // Full description of one element. Focus order is name role states value; browse order is role states name value.
  A.describe = (el, opt) => {
    opt = opt || {};
    const role = A.role(el);
    const name = opt.noName ? '' : A.name(el);
    const lvl = role === 'heading' || role === 'treeitem' ? A.level(el, role) : 0;
    const label = A.roleLabel(el, role) + (lvl ? ' level ' + lvl : '');
    const states = A.states(el, role).join(' ');
    let value = A.value(el, role);
    if (value && value === name) value = '';
    const parts = opt.browse ? [label, states, name, value] : [name, label, states, value];
    parts.push(A.position(el, role));
    let out = parts.filter(Boolean).join(' ');
    if (!opt.brief) {
      const d = A.description(el);
      if (d && d !== name) out += ', ' + d;
      const ks = el.getAttribute('aria-keyshortcuts') || (el.getAttribute('accesskey') ? AK.accessKeyWith + el.getAttribute('accesskey') : '');
      if (ks && !opt.browse) out += ', shortcut ' + ks;
    }
    if (!out) out = A.textOf(el).slice(0, 200);
    return out;
  };

  const FOCUS_ROLES = new Set(['textbox', 'searchbox', 'combobox', 'listbox', 'slider', 'spinbutton', 'tree', 'treeitem', 'grid', 'gridcell',
    'menu', 'menubar', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'tablist', 'tab', 'application', 'option', 'scrollbar']);
  // Does this element need the keyboard for itself (so the reader should be in focus mode)?
  A.needsFocusMode = (el) => {
    if (!el || el.nodeType !== 1) return false;
    if (el.isContentEditable) return true;
    if (FOCUS_ROLES.has(A.role(el))) return true;
    return !!A.closestRole(el, ['application']);
  };

  // ----- containers: lists, tables, landmarks -----
  A.listInfo = (list) => {
    let info = listCache.get(list);
    if (info) return info;
    info = { count: 0, ord: new Map() };
    const ol = list.localName === 'ol';
    let n = ol ? (parseInt(list.getAttribute('start'), 10) || 1) : 0;
    const step = ol && list.hasAttribute('reversed') ? -1 : 1;
    for (const c of list.children) {
      if (A.role(c) !== 'listitem') continue;
      info.count++;
      if (ol) {
        const v = parseInt(c.getAttribute('value'), 10);
        if (!isNaN(v)) n = v;
        info.ord.set(c, n);
        n += step;
      }
    }
    if (!info.count) info.count = list.querySelectorAll('[role=listitem]').length;
    listCache.set(list, info);
    return info;
  };

  const TABLE_ROLES = ['table', 'grid', 'treegrid'];
  A.tableOf = (el) => (TABLE_ROLES.includes(A.role(el)) ? el : A.closestRole(el, TABLE_ROLES));
  A.table = (t) => {
    let m = tableCache.get(t);
    if (m) return m;
    const native = t.localName === 'table';
    const rowEls = native ? Array.from(t.rows) : Array.from(t.querySelectorAll('[role=row]')).filter((r) => A.tableOf(r) === t);
    const grid = [], pos = new Map();
    let cols = 0;
    rowEls.forEach((row, r) => {
      grid[r] = grid[r] || [];
      const cells = native && row.cells ? Array.from(row.cells)
        : Array.from(row.querySelectorAll('[role=cell],[role=gridcell],[role=columnheader],[role=rowheader]')).filter((c) => c.closest('[role=row]') === row);
      let c = 0;
      for (const cell of cells) {
        while (grid[r][c]) c++;
        const cs = AK.clamp(parseInt(cell.getAttribute('colspan') || cell.getAttribute('aria-colspan'), 10) || 1, 1, 200);
        const rs = AK.clamp(parseInt(cell.getAttribute('rowspan') || cell.getAttribute('aria-rowspan'), 10) || 1, 1, 200);
        for (let i = 0; i < rs; i++) {
          grid[r + i] = grid[r + i] || [];
          for (let j = 0; j < cs; j++) grid[r + i][c + j] = cell;
        }
        pos.set(cell, { r, c });
        c += cs;
      }
      cols = Math.max(cols, grid[r].length);
    });
    m = { rows: rowEls.length, cols, grid, pos };
    tableCache.set(t, m);
    return m;
  };
  A.cellInfo = (cell) => {
    const t = A.tableOf(cell);
    if (!t || t === cell) return null;
    const m = A.table(t), p = m.pos.get(cell);
    return p ? { table: t, m, r: p.r, c: p.c } : null;
  };
  A.cellHeaders = (info, cell) => {
    const out = { row: '', col: '' };
    const byId = idrefs(cell, 'headers');
    if (byId.length) { out.col = clean(byId.map((h) => A.textOf(h)).join(' ')); return out; }
    for (let r = 0; r < info.m.grid.length; r++) {
      const h = info.m.grid[r] && info.m.grid[r][info.c];
      if (h && h !== cell && A.role(h) === 'columnheader') { out.col = A.textOf(h); break; }
      if (h === cell) break;
    }
    const row = info.m.grid[info.r] || [];
    for (const h of row) {
      if (h === cell) break;
      if (h && A.role(h) === 'rowheader') { out.row = A.textOf(h); break; }
    }
    return out;
  };

  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  // What to say when the cursor or focus enters a container.
  A.containerEnter = (el, role) => {
    if (role == null) role = A.role(el);
    const name = A.name(el), pre = name ? name + ' ' : '';
    switch (role) {
      case 'list': return pre + 'list with ' + plural(A.listInfo(el).count, 'item');
      case 'table': case 'grid': case 'treegrid': { const m = A.table(el); return pre + 'table with ' + plural(m.rows, 'row') + ' and ' + plural(m.cols, 'column'); }
      case 'blockquote': return 'block quote';
      case 'group': case 'radiogroup': return name ? name + ' grouping' : '';
      case 'dialog': case 'alertdialog': return pre + 'dialog';
      case 'figure': return pre + 'figure';
      case 'article': return pre + 'article';
      case 'toolbar': return pre + 'tool bar';
      case 'tablist': return pre + 'tab control';
      case 'tabpanel': return name ? name + ' property page' : '';
      case 'menu': return pre + 'menu';
      case 'menubar': return pre + 'menu bar';
      case 'tree': return pre + 'tree view';
      case 'listbox': return pre + 'list box';
      case 'alert': return 'alert';
      case 'application': return pre + 'application';
    }
    return A.LANDMARKS.has(role) ? pre + ROLE_LABEL[role] : '';
  };
  A.containerExit = (role) => (role === 'list' ? 'out of list' : TABLE_ROLES.includes(role) ? 'out of table' : role === 'blockquote' ? 'out of block quote' : '');
  A.langOf = (node) => {
    const el = node && node.nodeType === 1 ? node : node && node.parentElement;
    const l = el && el.closest ? el.closest('[lang]') : null;
    return l ? l.getAttribute('lang') || '' : '';
  };
})();
