// Anuvak question window. The background opens it, this page shows what is about to happen and hands the
// answer back. It runs no script of a website, and only real key presses and clicks count.
(() => {
  'use strict';
  const api = globalThis.browser || globalThis.chrome;
  const id = new URLSearchParams(location.search).get('id') || '';
  const $ = (x) => document.getElementById(x);
  const send = async (msg) => { try { return await api.runtime.sendMessage(Object.assign({ id }, msg)); } catch (e) { return null; } };
  let answered = false;
  const answer = async (yes, choice) => {
    if (answered) return;
    answered = true;
    $('status').textContent = yes ? 'Yes. This window closes.' : 'No. This window closes.';
    await send({ t: 'askAnswer', yes, choice: choice || '' });
    try { window.close(); } catch (e) { /* the background closes it */ }
  };
  // The window reads its question aloud, so that a person who cannot see it knows what it asks. In Chrome, Edge and
  // Opera the background speaks it with the person's own voice settings. Elsewhere a voice of this device speaks.
  const speak = async (text) => {
    try {
      const hello = await api.runtime.sendMessage({ t: 'hello' });
      if (hello && hello.tts) { await api.runtime.sendMessage({ t: 'speak', items: [{ text }], interrupt: true }); return; }
    } catch (e) { /* speak in this page instead */ }
    try {
      if (!window.speechSynthesis) return;
      const u = new SpeechSynthesisUtterance(text), local = window.speechSynthesis.getVoices().filter((v) => v.localService !== false);
      if (local.length) u.voice = local.find((v) => v.lang === navigator.language) || local.find((v) => v.lang.slice(0, 2) === navigator.language.slice(0, 2)) || null;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch (e) { /* no voice here */ }
  };
  (async () => {
    const info = await send({ t: 'askGet' });
    if (!info) { $('title').textContent = 'This question is no longer open'; $('yes').hidden = true; $('no').textContent = 'Close'; $('no').onclick = () => window.close(); $('no').focus(); return; }
    document.title = 'Anuvak asks: ' + info.title;
    $('title').textContent = info.title;
    for (const line of info.lines || []) { const p = document.createElement('p'); p.textContent = line; $('lines').appendChild(p); }
    $('no').textContent = info.no || 'No';
    const choices = Array.isArray(info.choices) ? info.choices.slice(0, 5) : null;
    if (choices) {
      // Several ways to say yes: a button for each, with the keys 1, 2, 3. Enter takes the first, which is the narrowest.
      const first = $('yes');
      first.textContent = choices[0].label;
      first.id = 'choice-' + choices[0].id;
      first.addEventListener('click', (e) => { if (e.isTrusted) answer(true, choices[0].id); });
      choices.slice(1).forEach((c) => { const b = document.createElement('button'); b.type = 'button'; b.id = 'choice-' + c.id; b.textContent = c.label; b.addEventListener('click', (e) => { if (e.isTrusted) answer(true, c.id); }); $('no').before(b, ' '); });
      $('hint').textContent = choices.map((c, i) => 'Press ' + (i + 1) + ' for ' + c.label).join('. ') + '. Enter means ' + choices[0].label + ', Escape means ' + $('no').textContent + '. Closing this window means ' + $('no').textContent + '.';
      window.addEventListener('keydown', (e) => { if (!e.isTrusted || e.ctrlKey || e.altKey || e.metaKey) return; const n = '123456789'.indexOf(e.key); if (n >= 0 && choices[n]) { e.preventDefault(); answer(true, choices[n].id); } }, true);
    } else {
      $('yes').textContent = info.yes || 'Yes';
      $('hint').textContent = 'Press Enter for ' + $('yes').textContent + ', Escape for ' + $('no').textContent + '. Closing this window means ' + $('no').textContent + '.';
      $('yes').addEventListener('click', (e) => { if (e.isTrusted) answer(true); });
    }
    const firstId = choices ? choices[0].id : '';
    $('no').addEventListener('click', (e) => { if (e.isTrusted) answer(false); });
    window.addEventListener('keydown', (e) => {
      if (!e.isTrusted) return;
      if (e.key === 'Escape') { e.preventDefault(); answer(false); }
      else if (e.key === 'Enter' && (!document.activeElement || document.activeElement.localName !== 'button')) { e.preventDefault(); answer(true, firstId); }
    }, true);
    $('no').focus();   // the safe answer has the focus, Enter anywhere else on the page still means yes
    $('no').blur();
    document.body.tabIndex = -1; document.body.focus();
    speak([info.title].concat(info.lines || []).concat([$('hint').textContent]).join(' '));
    // Keeps the background awake while the question is open.
    setInterval(async () => { if (!answered && (await send({ t: 'askPing' })) === false) { $('status').textContent = 'This question is no longer open.'; for (const b of document.querySelectorAll('button')) if (b.id !== 'no') b.disabled = true; } }, 20000);
  })();
})();
