// Anuvak dictation, page part: remembers the text field that asked, and puts the dictated text into it.
// Listening does not happen here. It happens in a window of Anuvak, so the website never gets the microphone.
// This file refuses fields for passwords, card numbers and codes, and fields that cannot be changed.
// It makes no network request and keeps the text nowhere.
(() => {
  'use strict';
  const AK = globalThis.__anuvak;
  if (!AK || AK.dictate) return;
  const D = (AK.dictate = {});
  const TEXT = /^(text|search|url|tel|email)$/;
  const SECRET = /password|cc-|one-time-code/i;
  const deepActive = () => { let el = document.activeElement; while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement; return el; };
  // field: input or textarea. rich: editable content. password: never. locked: cannot be changed. frame: the field is in a frame.
  const kind = (D.kind = (el) => {
    if (!el || el.nodeType !== 1) return '';
    const n = el.localName;
    if (n === 'iframe' || n === 'frame') return 'frame';
    if (n === 'input' || n === 'textarea') {
      const type = n === 'textarea' ? 'text' : String(el.getAttribute('type') || 'text').toLowerCase();
      if (type === 'password' || SECRET.test(el.getAttribute('autocomplete') || '')) return 'password';
      if (!TEXT.test(type)) return '';
      return el.disabled || el.readOnly ? 'locked' : 'field';
    }
    return el.isContentEditable ? 'rich' : '';
  });
  const nameOf = (el) => {
    let name = '';
    try { name = el.getAttribute('aria-label') || (el.labels && el.labels[0] && el.labels[0].textContent) || el.getAttribute('placeholder') || el.getAttribute('title') || el.getAttribute('name') || ''; } catch (e) { name = ''; }
    return String(name).replace(/\s+/g, ' ').trim().slice(0, 80);
  };
  // The same test as in the window: only the standard interface that can promise recognition on the device counts.
  D.can = () => { try { const C = window.SpeechRecognition; return typeof C === 'function' && typeof C.available === 'function'; } catch (e) { return false; } };
  let held = null;   // the field that waits for text, and where its cursor was
  const tell = (text) => { const R = AK.reader; if (R && R.say) R.say([text]); return text; };
  // Opens the dictation window for the field that has the focus. Gives { ok, text } where text says what happened.
  D.open = async () => {
    if (!AK.settings.dictate) return { ok: false, text: tell('Dictation is off. Switch it on in the options of Anuvak, under Dictation.') };
    if (!D.can()) return { ok: false, text: tell('Dictation needs speech recognition that runs on this device. This browser does not offer it.') };
    const el = deepActive(), k = kind(el);
    if (k === 'password') return { ok: false, text: tell('Anuvak does not dictate into fields for passwords, card numbers or codes.') };
    if (k === 'locked') return { ok: false, text: tell('This field cannot be changed.') };
    if (k === 'frame') return { ok: false, text: tell('The field is inside a frame. Go into the field and press the key for dictation there.') };
    if (!k) return { ok: false, text: tell('Go to a text field first, then start dictation.') };
    const raw = new Uint32Array(4);
    crypto.getRandomValues(raw);
    const id = Array.from(raw, (v) => ('0000000' + v.toString(16)).slice(-8)).join('');
    const h = { id, el, kind: k, start: null, end: null, range: null };
    try {
      if (k === 'field') { h.start = el.selectionStart; h.end = el.selectionEnd; }
      else { const sel = window.getSelection(); if (sel && sel.rangeCount && el.contains(sel.anchorNode)) h.range = sel.getRangeAt(0).cloneRange(); }
    } catch (e) { /* some field types have no cursor position */ }
    held = h;
    const ok = await AK.send({ t: 'dictateOpen', id, label: nameOf(el) });
    if (ok !== true) { held = null; return { ok: false, text: tell('The dictation window could not be opened.') }; }
    return { ok: true, text: 'Opening the dictation window.' };
  };
  const needsSpace = (before, text) => !!before && !/\s$/.test(before) && !/^[\s.,;:!?)\]}%]/.test(text);
  // Puts the text where the cursor was. Called by the background with the text from the dictation window.
  D.insert = (id, text) => {
    const h = held;
    if (!h || h.id !== id) return { ok: false, why: 'gone' };
    held = null;
    text = String(text == null ? '' : text).slice(0, 20000);
    const el = h.el;
    if (!text.trim()) return { ok: false, why: 'empty' };
    if (!el || !el.isConnected || kind(el) !== h.kind) return { ok: false, why: 'gone' };
    try { el.focus(); } catch (e) { /* ignore */ }
    let done = false;
    if (h.kind === 'field') {
      const was = String(el.value);
      let s = h.start, e = h.end;
      if (s == null || e == null || s > was.length || e > was.length) s = e = null;
      if (needsSpace(was.slice(0, s == null ? was.length : s), text)) text = ' ' + text;
      try { if (s != null) el.setSelectionRange(s, e); } catch (err) { /* no cursor in this field type */ }
      try { done = document.execCommand('insertText', false, text) === true && el.value !== was; } catch (err) { done = false; }
      if (!done) {
        try { el.setRangeText(text, s == null ? was.length : s, e == null ? was.length : e, 'end'); } catch (err) { el.value = was + text; }
        try { el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text })); } catch (err) { /* ignore */ }
        done = el.value !== was;
      }
    } else {
      const sel = window.getSelection();
      let r = h.range;
      if (!r || !r.startContainer.isConnected || !el.contains(r.startContainer)) { r = document.createRange(); r.selectNodeContents(el); r.collapse(false); }
      // The text before the cursor decides whether a space goes in front.
      try { const pre = document.createRange(); pre.selectNodeContents(el); pre.setEnd(r.startContainer, r.startOffset); if (needsSpace(pre.toString(), text)) text = ' ' + text; } catch (err) { /* keep the text as it is */ }
      const was = el.textContent;
      try { sel.removeAllRanges(); sel.addRange(r); done = document.execCommand('insertText', false, text) === true && el.textContent !== was; } catch (err) { done = false; }
      if (!done) {
        try {
          r.deleteContents();
          const node = document.createTextNode(text);
          r.insertNode(node);
          r.setStartAfter(node); r.collapse(true);
          sel.removeAllRanges(); sel.addRange(r);
          el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
          done = true;
        } catch (err) { done = false; }
      }
    }
    if (done) { const n = text.trim().split(/\s+/).length; tell('Inserted, ' + n + (n === 1 ? ' word.' : ' words.')); }
    return done ? { ok: true } : { ok: false, why: 'failed' };
  };
  D.forget = (id) => { if (held && (!id || held.id === id)) held = null; };
  try {
    AK.api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
      if (!msg || msg.via !== 'bg') return undefined;
      if (msg.t === 'dictateInsert') { sendResponse(D.insert(String(msg.id || ''), msg.text)); return undefined; }
      if (msg.t === 'dictateForget') { D.forget(String(msg.id || '')); return undefined; }
      if (msg.t === 'dictateStart' && AK.isTop) { D.open().then(sendResponse, () => sendResponse({ ok: false, text: 'Dictation could not be started.' })); return true; }
      return undefined;
    });
  } catch (e) { /* no runtime */ }
})();
