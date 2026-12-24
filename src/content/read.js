// Anuvak reading view, page part: takes the main text of the page for the reading view.
// What is taken: headings, paragraphs, list items and pictures with their descriptions, in reading order.
// What is left out: navigation, sidebars, footers, cookie banners, forms and what was typed into them,
// hidden parts, citation marks and Anuvak itself. The text goes to the background of Anuvak, which keeps it
// in the memory of the browser until the browser closes. This file makes no network request.
(() => {
  'use strict';
  const AK = globalThis.__anuvak;
  if (!AK || AK.read || !AK.isTop) return;
  const A = AK.a11y, clean = AK.clean;
  const D = (AK.read = {});
  const MAX_BLOCKS = 800, MAX_CHARS = 200000;
  // Never read: what surrounds the content, what the person typed, what scripts and media need, small print of an encyclopedia.
  const SKIP = 'nav, header, footer, aside, form, button, input, select, textarea, label, script, style, noscript, template, iframe, object, embed, svg, canvas, video, audio, map, dialog, menu, ' +
    '[hidden], [aria-hidden="true"], [role="navigation"], [role="banner"], [role="contentinfo"], [role="complementary"], [role="search"], [role="dialog"], [role="alertdialog"], [role="menu"], [role="menubar"], [role="toolbar"], [role="tablist"], ' +
    'sup.reference, sup.noprint, .mw-editsection, .mw-jump-link, .navbox, .reflist, .noprint, .sr-only, .visually-hidden, .screen-reader-text, ' +
    '#onetrust-banner-sdk, #onetrust-consent-sdk, #CybotCookiebotDialog, #truste-consent-track, .osano-cm-window, #didomi-host, #usercentrics-root, .cc-window, #cookie-banner, #cookie-consent, [id*="cookie-banner" i], [class*="cookie-banner" i], [class*="cookie-consent" i], [id*="cookie-consent" i], [class*="consent-banner" i]';
  // The page's own outer header and footer are skipped, but a header inside an article is content.
  const skipped = (el) => {
    if (!el.matches(SKIP)) return false;
    if (/^(header|footer)$/.test(el.localName) && el.closest('article, main, [role="main"]') && el.parentElement && el.parentElement.closest('article')) return false;
    return true;
  };
  const BLOCK = /^(block|list-item|table|table-row|table-cell|table-caption|flex|grid|flow-root)$/;
  const display = (el) => { try { return getComputedStyle(el).display; } catch (e) { return 'block'; } };
  const blockOf = (node, root) => {
    for (let el = node.parentElement; el && el !== root.parentElement; el = el.parentElement) {
      if (/^(p|li|h[1-6]|blockquote|pre|dd|dt|td|th|figcaption|caption|summary|address|div|section|article|main)$/.test(el.localName) || BLOCK.test(display(el))) return el;
      if (el === root) return el;
    }
    return root;
  };
  const langOf = (el) => { const l = el.closest && el.closest('[lang]'); return (l && l.getAttribute('lang')) || ''; };
  const textLength = (el) => clean(el.innerText || el.textContent || '').length;
  // The part of the page that holds the content: main, an article, or else the whole body.
  D.root = () => {
    const picks = Array.from(document.querySelectorAll('main, [role="main"], article')).filter((el) => !A.isHidden(el) && !el.closest('nav, aside, footer'));
    let best = null, most = 0;
    for (const el of picks) { const n = textLength(el); if (n > most) { most = n; best = el; } }
    // A main part with very little text is not the content of the page (a shell around an app, a teaser).
    return best && most >= 200 ? best : document.body;
  };
  D.extract = () => {
    const root = D.root(), blocks = [], hiddenCache = new WeakMap();
    if (!root) return { title: document.title || '', lang: '', blocks: [], cut: false };
    const hidden = (el) => { if (!hiddenCache.has(el)) hiddenCache.set(el, A.isHidden(el)); return hiddenCache.get(el); };
    let chars = 0, cut = false, cur = null, curEl = null;
    const flush = () => {
      if (!cur) return;
      const text = clean(cur.text.replace(/\[\s*(?:\d{1,3}|citation needed|note \d+)\s*\]/gi, ' '));
      if (text && !(text.length < 2 && !/\w/.test(text))) { cur.text = text; chars += text.length; blocks.push(cur); }
      cur = null; curEl = null;
    };
    const walk = (el) => {
      if (cut) return;
      for (const node of el.childNodes) {
        if (blocks.length >= MAX_BLOCKS || chars >= MAX_CHARS) { cut = true; return; }
        if (node.nodeType === 3) {
          if (!node.nodeValue.trim()) { if (cur) cur.text += ' '; continue; }
          const b = blockOf(node, root);
          if (b !== curEl) {
            flush();
            const tag = b.localName, h = /^h([1-6])$/.exec(tag);
            cur = h ? { t: 'h', level: +h[1], text: '' } : { t: tag === 'li' || b.closest('li') ? 'li' : 'p', text: '' };
            const l = langOf(b);
            if (l) cur.lang = l.slice(0, 20);
            curEl = b;
          }
          cur.text += node.nodeValue;
        } else if (node.nodeType === 1) {
          if (node === AK.uiHost || skipped(node) || hidden(node)) continue;
          if (node.localName === 'br') { if (cur) cur.text += ' '; continue; }
          if (node.localName === 'img' || node.localName === 'picture') {
            const img = node.localName === 'img' ? node : node.querySelector('img');
            if (!img) continue;
            const alt = clean(img.getAttribute('alt') || ''), w = img.naturalWidth || img.width || 0, h = img.naturalHeight || img.height || 0;
            // A picture counts when it is described or large enough to be content. Icons and spacers do not.
            if ((alt || (w >= 120 && h >= 80)) && img.getAttribute('role') !== 'presentation') {
              flush();
              let src = '';
              try { const u = new URL(img.currentSrc || img.src, location.href); if (/^https?:$/.test(u.protocol)) src = u.href.slice(0, 2000); } catch (e) { src = ''; }
              blocks.push({ t: 'img', alt: alt.slice(0, 500), src });
              chars += alt.length;
            }
            continue;
          }
          const sr = A.shadow ? A.shadow(node) : null;
          walk(sr || node);
        }
      }
    };
    walk(root);
    flush();
    return { title: clean(document.title || '').slice(0, 300), lang: (document.documentElement.getAttribute('lang') || '').slice(0, 20), blocks, cut };
  };
  // Opens the reading view for this page in a new tab.
  D.open = async () => {
    const R = AK.reader, data = D.extract();
    if (!data.blocks.some((b) => b.t !== 'img')) { if (R) R.say(['There is no text to read on this page.']); return false; }
    const ok = await AK.send({ t: 'readPut', data });
    if (R) R.say([ok ? 'Opening the reading view.' : 'The reading view could not be opened.']);
    return !!ok;
  };
})();
