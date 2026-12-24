// Anuvak privacy page: what can leave this computer right now, what is kept and where, and every
// setting with what it means for privacy and security. Everything is read from the settings as they are.
(() => {
  'use strict';
  const AK = globalThis.__anuvak, api = AK.api, h = AK.h, INFO = globalThis.__anuvakInfo || {};
  const $ = (id) => document.getElementById(id);
  const send = async (msg) => { try { return await api.runtime.sendMessage(msg); } catch (e) { return null; } };
  const say = (t) => { $('status').textContent = t; };
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  // A setting's value in plain words.
  const show = (key, v) => {
    if (typeof v === 'boolean') return v ? 'on' : 'off';
    if (Array.isArray(v)) return v.length ? v.join(', ') : 'none';
    if (v && typeof v === 'object') return plural(Object.keys(v).length, 'key changed', 'keys changed');
    if (key === 'dictionary') return plural(String(v).split('\n').filter((l) => l.trim()).length, 'rule', 'rules');
    if (key === 'modifierHintAt') return v ? 'a time is kept' : 'not set';
    return v === '' ? 'not set' : String(v);
  };

  const voiceLine = async () => {
    const info = await send({ t: 'voiceInfo' });
    let list = [];
    try { list = window.speechSynthesis ? window.speechSynthesis.getVoices() : []; } catch (e) { list = []; }
    const st = AK.settings;
    if (info && info.engine === 'pico') return 'Speech: the built-in voice of Anuvak speaks, on this device.';
    if (info && info.tts) {
      if (info.chosen) return info.chosenRemote ? 'Speech: the voice you chose is a network voice. Everything Anuvak speaks is sent to the maker of that voice.' : 'Speech: the voice you chose speaks on this device.';
      if (!info.remoteAny) return 'Speech: the browser chooses the voice, and every voice it offers speaks on this device.';
      if (info.allow) return 'Speech: the browser chooses the voice, and it may choose a network voice, which sends the text to its maker.';
      return info.localAny ? 'Speech: Anuvak uses only voices of this device. Network voices are not used unless you choose one by name.' : 'Speech: this browser offers only network voices and the built-in voice cannot play here, so a network voice speaks. The text it speaks goes to its maker.';
    }
    const chosen = st.voice ? list.find((v) => v.name === st.voice) : null;
    if (chosen) return chosen.localService === false ? 'Speech: the voice you chose is a network voice. Everything Anuvak speaks is sent to the maker of that voice.' : 'Speech: the voice you chose speaks on this device.';
    if (!list.some((v) => v.localService === false)) return 'Speech: the browser speaks with its own voices, and each of them speaks on this device.';
    return st.networkVoices ? 'Speech: the browser chooses the voice, and it may choose a network voice, which sends the text to its maker.' : 'Speech: Anuvak uses only voices of this device. Network voices are not used unless you choose one by name.';
  };
  const aiLine = async () => {
    const p = await send({ t: 'ai', op: 'probe' }), st = AK.settings;
    const mode = (p && p.mode) || st.ai || 'off';
    if (mode === 'device') return ['AI help: set to this computer. The picture or the text goes to the model built into the browser and stays on this device.', false];
    if (mode !== 'key') return ['AI help: off. Nothing is sent.', false];
    const limit = (n, what) => (+n ? 'at most ' + n + ' ' + what : 'no limit ' + what);
    return ['AI help: set to your own key. The picture or the text you ask about is sent to ' + ((p && p.name) || 'the service you chose') + ', ' + (st.aiAsk !== false ? 'after you answer the question with Enter' : 'without a question first') +
      '. Email addresses and long numbers are ' + (st.aiRedact !== false ? 'replaced before sending' : 'not replaced') + '. A fix question from the page report carries ' + (st.aiFixCode !== false ? 'up to three pieces of code from the page' : 'no code from the page') + '. Requests: ' + limit(st.aiLimitMinute, 'in one minute') + ', ' + limit(st.aiLimitSession, 'until the browser closes') + '. ' +
      (p && p.hasKey ? 'A key is in memory.' : 'No key is saved, so nothing can be sent.'), !!(p && p.hasKey)];
  };

  const render = async () => {
    await AK.loadSettings();
    const st = AK.settings, T = AK.tr;
    const [voice, ai, mem, mcp] = await Promise.all([voiceLine(), aiLine(), send({ t: 'memInfo' }), send({ t: 'mcpInfo' })]);
    const mcpSites = Object.keys((mcp && mcp.sites) || {}).sort();
    const paused = (st.pausedSites || []).length;
    const now = [
      voice,
      ai[0],
      st.speakIn ? 'Translation: into ' + ((T && T.LANGS && T.LANGS[st.speakIn]) || st.speakIn) + ', by the translator built into the browser, on this device.' : 'Translation: off.',
      'Link check: from a public page it asks no address on this computer or in a private network. Links that send the browser on are ' + (st.linkRedirects !== false ? 'followed with a HEAD request only.' : 'not followed.') +
        (st.linkResolver && st.linkResolver !== 'off' ? ' The host name of every link is sent to the name service you chose (' + ({ quad9: 'Quad9', cloudflare: 'Cloudflare', adguard: 'AdGuard DNS', custom: 'your own service' }[st.linkResolver] || st.linkResolver) + ') first.' : ' No name service is asked.'),
      'Websites: a website can notice the one element that Anuvak adds to a page, which carries no name of Anuvak' + (paused ? ', except on the ' + plural(paused, 'site', 'sites') + ' where Anuvak is paused.' : '. No site is paused.'),
      !mcp || !mcp.state ? 'AI tools: the connection for AI tools is not part of this copy of Anuvak.' : !st.mcp ? 'AI tools: the connection is off. No AI tool can ask Anuvak anything.'
        : 'AI tools: the connection is on' + (mcp.state === 'on' ? ' and the bridge is running' : ', but the bridge is not running') + '. A tool reads a site only after your yes in a window of Anuvak. ' + (mcpSites.length ? 'Allowed until the browser closes: ' + mcpSites.map((x) => x + ' (' + mcp.sites[x].join(', ') + ')').join('; ') + '.' : 'No site is allowed at the moment.'),
      'Other requests: Anuvak makes them only when you check a page, scan a site, check links or open a PDF.'
    ];
    $('now').textContent = '';
    for (const line of now) $('now').appendChild(h('li', { text: line }));

    const changed = Object.keys(AK.defaults).filter((k) => JSON.stringify(st[k]) !== JSON.stringify(AK.defaults[k]) && k !== 'modifierHintAt');
    const reports = (mem && mem.reports) || 0, addresses = (mem && mem.addresses) || 0, reads = (mem && mem.reads) || 0;
    $('kept').textContent = '';
    for (const line of [
      'On disk, in the settings of the extension: your settings. ' + (changed.length ? 'Changed from the usual values: ' + changed.map((k) => (INFO[k] ? INFO[k][0] : k)).join('; ') + '.' : 'All of them have their usual values.'),
      'In memory, until the browser closes: ' + plural(reports, 'report', 'reports') + ' of the page checker, ' + plural(addresses, 'checked address', 'checked addresses') + ', ' + plural(reads, 'text of a page for the reading view', 'texts of pages for the reading view') + (ai[1] ? ', and a key for an AI service.' : '. No AI key.'),
      'In memory of each tab, until it closes: the last 300 spoken phrases.',
      'Nowhere: passwords and anything about you. What you dictate is not kept either, neither the sound nor the text. The text of a page is kept only for a reading view that you opened: in memory, the three newest, and from a private window only until its reading view has loaded.'
    ]) $('kept').appendChild(h('li', { text: line }));

    // Forget buttons. Erasing everything asks for a second press, because it cannot be undone.
    let armed = false;
    const erase = h('button', { type: 'button', id: 'erase', text: 'Erase everything Anuvak keeps', onclick: async () => {
      if (!armed) { armed = true; erase.textContent = 'Press again to erase all settings, paused sites, keys and reports'; say('This cannot be undone. Press the button again to erase, or leave this page to keep everything.'); return; }
      await send({ t: 'memForget' }); await send({ t: 'ai', op: 'keyClear' }); await send({ t: 'mcpForget' });
      try { await api.storage.local.clear(); } catch (e) { /* nothing kept */ }
      await render(); say('Everything is erased. Anuvak is back to its usual settings.');
    } });
    $('actions').textContent = '';
    $('actions').append(
      h('button', { type: 'button', id: 'forget-reports', text: 'Forget the reports, reading views and checked addresses now', disabled: !(reports || addresses || reads), onclick: async () => { await send({ t: 'memForget' }); await render(); say('The reports and the checked addresses are gone.'); } }), ' ',
      h('button', { type: 'button', id: 'forget-mcp', text: 'Forget what I allowed AI tools', disabled: !(mcpSites.length || (mcp && mcp.pages)), onclick: async () => { await send({ t: 'mcpForget' }); await render(); say('AI tools have to ask again.'); } }), ' ',
      h('button', { type: 'button', id: 'forget-key', text: 'Forget the AI key now', disabled: !ai[1], onclick: async () => { await send({ t: 'ai', op: 'keyClear' }); await render(); say('The AI key is gone.'); } }), ' ', erase);

    const keys = Object.keys(INFO).sort((a, b) => (INFO[b][1] - INFO[a][1]) || INFO[a][0].localeCompare(INFO[b][0]));
    const LEVEL = ['No effect', 'Worth knowing', 'Decide with care'];
    $('table').textContent = '';
    $('table').appendChild(h('table', { id: 'settings-table' },
      h('caption', { text: 'Every setting of Anuvak, its value now, and what it means for privacy and security' }),
      h('thead', {}, h('tr', {}, ['Setting', 'Now', 'Weight', 'Privacy', 'Security'].map((t) => h('th', { scope: 'col', text: t })))),
      h('tbody', {}, keys.map((k) => h('tr', { 'data-key': k }, h('th', { scope: 'row', text: INFO[k][0] }), h('td', { text: show(k, st[k]) }), h('td', { text: LEVEL[INFO[k][1]] }), h('td', { text: INFO[k][2] }), h('td', { text: INFO[k][3] }))))));

    const WHY = { storage: 'Storage: keeps your settings.', tts: 'Speech: uses the voices of the browser.', offscreen: 'Offscreen document: plays the built-in voice, because the background cannot make sound.', '<all_urls>': 'Access to all websites: a screen reader has to work on every page.' };
    const m = api.runtime.getManifest();
    $('may').textContent = '';
    for (const p of [].concat(m.permissions || [], m.host_permissions || [])) $('may').appendChild(h('li', { text: WHY[p] || p }));
    $('may').appendChild(h('li', { text: 'No website and no other extension can connect to Anuvak, and no file of Anuvak can be opened by a website.' }));
  };
  AK.on('settings', () => { render(); });
  render();
})();
