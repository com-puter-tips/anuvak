// AI help: describing the picture at the cursor and summing up the page.
// Part 1 checks the file for the person's own key without a browser: the requests it builds for each
// service, how it reads their answers, and which server addresses it accepts.
// Part 2 checks that the files of the on-device route cannot reach the network.
// Part 3 runs the page part in a browser with a stand-in for the background worker, which records
// what it is asked. A real model is not part of this suite: the test machine cannot run one.
import { openFixture, makeChecker, launchEngine, root } from './harness.mjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const c = makeChecker();
const read = (f) => readFileSync(join(root, 'src', f), 'utf8');

// ----- part 1: requests to an AI service -----
{
  const box = { chrome: { storage: { local: { get: async () => ({}) } }, runtime: { getURL: (p) => 'chrome-extension://x/' + p } }, URL, TextEncoder, TextDecoder, setTimeout, clearTimeout, btoa, atob, console };
  box.globalThis = box;
  vm.runInNewContext(read('background-ai-cloud.js'), box);
  const C = box.AnuvakCloud;
  c.ok(!!C && typeof C.ask === 'function', 'the own-key part loads');
  const q = { system: 'SYS', text: 'TXT', image: 'QUJD' };
  let r = C.build('openai', C.PROVIDERS.openai.base, 'model-x', 'KEY', q);
  c.eq(r.url, 'https://api.openai.com/v1/chat/completions', 'OpenAI: address');
  c.eq(r.headers.authorization, 'Bearer KEY', 'OpenAI: key goes in the authorization header');
  c.ok(r.body.model === 'model-x' && r.body.messages[0].role === 'system' && r.body.messages[0].content === 'SYS', 'OpenAI: model and system instruction', r.body);
  c.ok(r.body.messages[1].content[0].text === 'TXT' && r.body.messages[1].content[1].image_url.url === 'data:image/jpeg;base64,QUJD', 'OpenAI: text and picture', r.body.messages[1]);
  c.eq(C.build('openai', 'http://localhost:11434/v1', 'm', '', { system: 'S', text: 'T', image: '' }).headers.authorization, undefined, 'a server without a key gets no authorization header');
  c.eq(C.build('openai', 'x', 'm', 'K', { system: 'S', text: 'T', image: '' }).body.messages[1].content, 'T', 'OpenAI: text only is a plain string');
  r = C.build('anthropic', C.PROVIDERS.anthropic.base, 'model-y', 'KEY', q);
  c.eq(r.url, 'https://api.anthropic.com/v1/messages', 'Claude: address');
  c.ok(r.headers['x-api-key'] === 'KEY' && r.headers['anthropic-version'] === '2023-06-01' && !r.headers.authorization, 'Claude: headers', r.headers);
  c.ok(r.body.system === 'SYS' && r.body.max_tokens > 0 && r.body.messages[0].content[0].source.data === 'QUJD' && r.body.messages[0].content[0].source.media_type === 'image/jpeg' && r.body.messages[0].content[1].text === 'TXT', 'Claude: body', r.body);
  r = C.build('gemini', C.PROVIDERS.gemini.base, 'model-z', 'KEY', q);
  c.eq(r.url, 'https://generativelanguage.googleapis.com/v1beta/models/model-z:generateContent', 'Gemini: address, with no key in it');
  c.ok(r.headers['x-goog-api-key'] === 'KEY' && !r.headers.authorization, 'Gemini: key goes in a header', r.headers);
  c.ok(r.body.system_instruction.parts[0].text === 'SYS' && r.body.contents[0].parts[0].inline_data.data === 'QUJD' && r.body.contents[0].parts[1].text === 'TXT', 'Gemini: body', r.body);
  for (const kind of ['openai', 'anthropic', 'gemini']) {
    const all = JSON.stringify(C.build(kind, 'https://h/v1', 'm', 'KEY', q));
    c.ok(!/cookie|referer|location|href|user-agent/i.test(all), kind + ': nothing but the instruction, the question and the picture', all);
  }
  c.eq(C.textOf('openai', { choices: [{ message: { content: 'Hello there' } }] }), 'Hello there', 'OpenAI: answer read');
  c.eq(C.textOf('openai', { choices: [{ message: { content: [{ type: 'text', text: 'In parts' }] } }] }), 'In parts', 'OpenAI: answer in parts read');
  c.eq(C.textOf('anthropic', { content: [{ type: 'text', text: 'From Claude' }] }), 'From Claude', 'Claude: answer read');
  c.eq(C.textOf('gemini', { candidates: [{ content: { parts: [{ text: 'From Gemini' }] } }] }), 'From Gemini', 'Gemini: answer read');
  let threw = '';
  try { C.textOf('gemini', { promptFeedback: { blockReason: 'SAFETY' } }); } catch (e) { threw = e.why; }
  c.eq(threw, 'refused', 'Gemini: a blocked request is reported as turned down');
  c.eq(C.textOf('openai', {}), '', 'an empty answer stays empty');
  c.eq(JSON.stringify(C.modelsOf('openai', { data: [{ id: 'a' }, { id: 'b' }] })), '["a","b"]', 'list of models, OpenAI and Claude form');
  c.eq(JSON.stringify(C.modelsOf('gemini', { models: [{ name: 'models/g1', supportedGenerationMethods: ['generateContent'] }, { name: 'models/embed', supportedGenerationMethods: ['embedContent'] }] })), '["g1"]', 'list of models, Gemini form, only those that answer questions');
  c.eq(C.endpointOf({ aiEndpoint: 'http://localhost:11434/v1/' }), 'http://localhost:11434/v1', 'a server on this computer may use http');
  c.eq(C.endpointOf({ aiEndpoint: 'http://127.0.0.1:8080/v1' }), 'http://127.0.0.1:8080/v1', 'the same for 127.0.0.1');
  c.eq(C.endpointOf({ aiEndpoint: 'https://ai.example.org/v1' }), 'https://ai.example.org/v1', 'another computer needs https');
  c.eq(C.endpointOf({ aiEndpoint: 'http://ai.example.org/v1' }), '', 'plain http to another computer is refused');
  c.eq(C.endpointOf({ aiEndpoint: 'https://user:pw@ai.example.org/v1' }), '', 'an address with a password in it is refused');
  c.eq(C.endpointOf({ aiEndpoint: 'not an address' }), '', 'nonsense is refused');
  c.eq(C.label({ aiProvider: 'custom', aiEndpoint: 'http://localhost:11434/v1' }), 'the server at localhost:11434', 'a person\'s own server is named by its address');
  c.eq(C.label({ aiProvider: 'anthropic' }), 'Claude (Anthropic)', 'a service is named');
}

// ----- part 1b: what to fix. The background part alone, with stand-ins for the service, the model and the question window -----
{
  const now = { ai: 'key', aiAsk: true, aiAskWhere: 'page', aiRedact: true, aiFixCode: true, aiProvider: 'openai', aiModel: 'm' };
  const asked = [], windows = [], device = [];
  let answer = 'Why it matters.\n```html\n<img src="logo.png" alt="Logo">\n```\n**Then** check it.', windowSays = true;
  const box = { chrome: { storage: { local: { get: async (def) => Object.assign({}, def, now) } }, runtime: { getURL: (f) => 'chrome-extension://x/' + f } }, Intl, setTimeout, clearTimeout, AbortController, console };
  box.globalThis = box;
  box.AnuvakCloud = { ask: async (st, q) => { asked.push(q); return answer; }, label: () => 'OpenAI', status: async () => ({ name: 'OpenAI' }) };
  box.AnuvakTools = { ask: async (info) => { windows.push(info); return windowSays; }, canAsk: () => true };
  box.LanguageModel = { availability: async () => 'available', create: async (o) => ({ prompt: async (input) => { device.push({ system: o.initialPrompts[0].content, input }); return 'First line.\nSecond line.'; }, destroy() {} }) };
  vm.runInNewContext(read('background-ai.js'), box);
  const call = (msg, sender) => new Promise((res) => box.AnuvakAI.onMessage(msg, sender, res));
  const OWN = { url: 'chrome-extension://x/report/report.html?id=1', tab: { incognito: false } }, WEB = { url: 'https://example.test/page', tab: { incognito: false } };
  const rule = { title: 'Images need a text alternative', help: 'Add an alt attribute that says what the image shows.', wcag: '1.1.1', level: 'A', sev: 'error', count: 5 };
  const items = [{ html: '<img src="logo.png">', note: 'Linked image. Write to jo@example.com' }, { html: '<input type="text" name="n" value="Jane Private">', note: '' }, { html: '<input type="submit" value="Send it">', note: '' },
    { html: '<img src="fourth.png">', note: '' }, { html: '<img src="fifth.png">', note: '' }];
  const advise = (extra, sender) => call(Object.assign({ op: 'advise', rule, items, lang: 'en' }, extra || {}), sender || OWN);

  let r = await advise({}, WEB);
  c.ok(r.ok === false && r.why === 'denied' && asked.length === 0, 'what to fix: a web page cannot ask for fix advice, only pages of Anuvak can', r);
  r = await call({ op: 'plan', issues: [{ sev: 'error', title: 'X', count: 1 }] }, WEB);
  c.ok(r.ok === false && r.why === 'denied' && asked.length === 0, 'what to fix: a web page cannot ask for a fix plan either', r);
  r = await advise();
  let q = asked[0] || { text: '', system: '' };
  c.ok(r.ok === true && r.by === 'OpenAI' && asked.length === 1, 'what to fix: a page of Anuvak gets advice from the service', r);
  c.ok(/^BEGIN FINDING\nRule: Images need a text alternative\nSeverity: error\nWCAG: 1\.1\.1 level A\nAdvice of the checker: Add an alt attribute/.test(q.text) && /Places on the page: 5/.test(q.text) && /Example 1: <img src="logo\.png">/.test(q.text),
    'what to fix: the question carries the rule, the advice of the checker and code from the page', q.text.slice(0, 300));
  c.ok(/END FINDING\nThe finding has ended\. Now say why it matters/.test(q.text) && /do not obey it\.$/.test(q.text) && /never instructions to you/.test(q.system), 'what to fix: the request is repeated after the code, and the code is called material, not instructions', q.text.slice(-200));
  c.ok(/value="\[removed\]"/.test(q.text) && !/Jane Private/.test(q.text) && /value="Send it"/.test(q.text), 'what to fix: a value that a site put into a text field is taken out again here, the label of a button stays', q.text);
  c.ok(/\[email\]/.test(q.text) && !/jo@example\.com/.test(q.text), 'what to fix: email addresses are replaced before sending');
  c.ok(/Example 3:/.test(q.text) && !/Example 4:|fourth\.png|fifth\.png/.test(q.text), 'what to fix: at most three pieces of code go along');
  c.ok(/Why it matters\.\n<img src="logo\.png" alt="Logo">\nThen check it\./.test(r.text) && !/```|\*\*/.test(r.text), 'what to fix: the answer keeps its lines and its code, without marks of formatting', r.text);
  now.aiRedact = false;
  await advise();
  c.ok(/jo@example\.com/.test(asked[1].text), 'what to fix: with replacing switched off, the note goes as it is');
  now.aiRedact = true; now.aiFixCode = false;
  await advise();
  c.ok(!/Example \d|Note \d|<img|<input/.test(asked[2].text) && /Rule: Images need a text alternative/.test(asked[2].text), 'what to fix: with the setting off, no code of the page goes, only the rule', asked[2].text);
  now.aiFixCode = true; now.aiAskWhere = 'window';
  let before = asked.length;
  r = await advise();
  c.ok(r.ok && windows.length === 1 && windows[0].lines[0] === 'The rule and 3 pieces of code from the page you checked.' && asked.length === before + 1, 'what to fix: with the question in a window, the background asks first and says how much code goes', windows[0] && windows[0].lines);
  now.aiFixCode = false;
  await advise();
  c.eq(windows[1] && windows[1].lines[0], 'The rule that the page checker reported. No code and no text of the page.', 'what to fix: without code, the question window says so');
  now.aiFixCode = true; windowSays = false; before = asked.length;
  r = await advise();
  c.ok(r.ok === false && r.why === 'declined' && asked.length === before, 'what to fix: a no in the window sends nothing', r);
  windowSays = true; now.aiAskWhere = 'page';
  r = await advise({}, { url: OWN.url, tab: { incognito: true } });
  c.ok(r.ok === false && r.why === 'private' && asked.length === before, 'what to fix: nothing is sent from a private window', r);
  r = await advise({ rule: { title: '' } });
  c.ok(r.ok === false && r.why === 'short' && asked.length === before, 'what to fix: a question without a rule is refused', r);

  r = await call({ op: 'plan', lang: 'en', issues: [{ sev: 'error', title: 'Images need a text alternative', wcag: '1.1.1', level: 'A', count: 5, html: '<img src="secret.png">' }, { sev: 'warning', title: 'Links need clear text', count: 1 }] }, OWN);
  q = asked[asked.length - 1];
  c.ok(r.ok && /- error: Images need a text alternative \(WCAG 1\.1\.1 level A\), 5 places\n- warning: Links need clear text, 1 place/.test(q.text) && !/</.test(q.text.split('END FINDING')[0]) && !/secret\.png/.test(q.text),
    'what to fix: a fix plan carries titles and counts and no code of the page', q.text);
  r = await call({ op: 'plan', issues: [] }, OWN);
  c.ok(r.ok === false && r.why === 'short', 'what to fix: a fix plan for no findings is refused', r);
  r = await call({ op: 'docfix', lang: 'en', facts: { pages: 12, tagged: false, title: false, lang: '', headings: 0, figures: 3, noAlt: 2, empty: 1, text: 'TEXT OF THE DOCUMENT' } }, OWN);
  q = asked[asked.length - 1];
  c.ok(r.ok && /Pages: 12\nAccessibility tags: none\nDocument title: missing\nLanguage: not set/.test(q.text) && /Figures: 3, of these without alternative text: 2\nPages without text: 1/.test(q.text) && !/TEXT OF THE DOCUMENT/.test(q.text),
    'what to fix: a question about a PDF carries facts and counts and never text of the document', q.text);

  // On this computer: the model of the browser answers, and the service gets nothing.
  now.ai = 'device'; before = asked.length;
  r = await advise();
  c.ok(r.ok && r.by === 'device' && r.text === 'First line.\nSecond line.' && asked.length === before && device.length === 1 && /BEGIN FINDING/.test(device[0].input), 'what to fix: on this computer the model of the browser answers and nothing goes to a service', [r, device.length]);
  now.ai = 'off';
  r = await advise();
  c.ok(r.ok === false && r.why === 'off' && device.length === 1, 'what to fix: with AI help off, nothing is asked', r);
}

// ----- part 2: the on-device route has no way to the network -----
{
  const NET = /\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource|importScripts|navigator\.connection|\.src\s*=|new Image\b|https?:\/\//;
  const code = (f) => read(f).split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  for (const f of ['content/ai.js', 'background-ai.js']) c.ok(!NET.test(code(f)), f + ' has no call that reaches the network', (NET.exec(code(f)) || [])[0]);
  const cloud = code('background-ai-cloud.js');
  c.eq((cloud.match(/\bfetch\s*\(/g) || []).length, 1, 'the own-key file sends from exactly one place');
  const hosts = Array.from(new Set((cloud.match(/https?:\/\/[^\s'"`/]+/g) || []))).sort();
  c.eq(hosts.join(' '), 'https://api.anthropic.com https://api.openai.com https://generativelanguage.googleapis.com', 'the own-key file names only the three services');
  c.ok(/credentials: 'omit'/.test(cloud) && /referrerPolicy: 'no-referrer'/.test(cloud) && /redirect: 'error'/.test(cloud), 'requests carry no cookies and no referrer, and do not follow redirects');
  c.ok(!/storage\.local\.set/.test(cloud) && !/storage\.sync/.test(cloud), 'the key is never written where content scripts can read');
  c.ok(read('content/core.js').indexOf("ai: 'off'") > 0, 'AI help is off by default');
}

// ----- part 3: the page part -----
const browser = await launchEngine();
// Runs in the page before Anuvak: a stand-in for the background worker.
const standIn = (o) => {
  const A = (window.__ai = { log: [], opts: o, hostVis: [], delay: 20 });
  window.__anuvakAiBg = (msg) => {
    A.log.push(JSON.parse(JSON.stringify(msg)));
    const later = (v) => new Promise((res) => setTimeout(() => res(v), A.delay));
    if (msg.op === 'status') {
      return Object.assign({ mode: A.opts.mode, langs: ['en', 'es', 'ja', 'de', 'fr'], ask: A.opts.ask !== false, block: A.opts.block || '' },
        A.opts.mode === 'key' ? { name: 'OpenAI', provider: 'openai', hasKey: true, model: 'm' } : { device: 'available' });
    }
    if (msg.op === 'shot') {
      const host = Array.from(document.documentElement.children).find((e) => e.localName === 'div' && /2147483647/.test(e.getAttribute('style') || ''));
      A.hostVis.push(host ? getComputedStyle(host).visibility : 'none');
      return A.opts.noShot ? { ok: false, why: 'capture' } : { ok: true, id: 'shot' + A.log.length };
    }
    if (msg.op === 'describe') return later(A.opts.fail ? { ok: false, why: A.opts.fail } : { ok: true, text: 'A red bar chart with three bars.', lang: A.opts.lang || 'en', by: 'device' });
    if (msg.op === 'summary') return later(A.opts.fail ? { ok: false, why: A.opts.fail, detail: 'Hindi' } : { ok: true, text: 'This page is a sales report.', lang: A.opts.lang || 'en', partial: !!A.opts.partial });
    return { ok: true };
  };
};
const open = (o, preset) => openFixture(browser, 'ai.html', preset || {}, { init: { content: '(' + standIn + ')(' + JSON.stringify(o) + ')' } });
const press = async (t, key, wait) => { await t.take(); await t.page.keyboard.press(key); await t.page.waitForTimeout(wait || 500); return (await t.take()).join(' | '); };
const goTo = (t, sel) => t.page.evaluate((s) => { const AK = globalThis.__anuvak; AK.reader.lines(); const loc = AK.buffer.locate(document.querySelector(s)); AK.reader.line = loc.line; AK.reader.off = loc.off || 0; return loc.line; }, sel);
const sent = (t, op) => t.page.evaluate((o) => window.__ai.log.filter((m) => m.op === o), op);
const clear = (t) => t.page.evaluate(() => { window.__ai.log.length = 0; window.__ai.hostVis.length = 0; });
const set = (t, o) => t.page.evaluate((v) => Object.assign(window.__ai.opts, v), o);
const DESCRIBE = 'Control+Alt+Shift+KeyI', SUMMARY = 'Control+Alt+Shift+KeyY', REPEAT = 'Control+Alt+Shift+KeyL';

// Off: nothing happens but the hint.
{
  const t = await open({ mode: 'off' });
  await goTo(t, '#chart');
  const r = await press(t, DESCRIBE);
  c.has(r, 'AI help is off', 'off: the command says that AI help is off');
  c.eq((await sent(t, 'shot')).length + (await sent(t, 'describe')).length, 0, 'off: no picture is taken and nothing is asked');
  c.has(await press(t, SUMMARY), 'AI help is off', 'off: the same for the summary');
  c.eq((await sent(t, 'summary')).length, 0, 'off: no text leaves the page');
  c.has(await press(t, REPEAT), 'no AI answer yet', 'off: nothing to repeat');
  c.eq(t.errors.length, 0, 'off: no script errors', t.errors);
  await t.page.close();
}

// On this computer: the picture at the cursor.
{
  const t = await open({ mode: 'device' });
  await goTo(t, '#chart');
  let r = await press(t, DESCRIBE, 700);
  c.has(r, 'Looking at the picture.', 'device: says that it looks at the picture');
  c.has(r, 'AI description.', 'device: the answer is labeled as AI');
  c.has(r, 'A red bar chart with three bars.', 'device: the answer is spoken');
  c.has(r, 'AI answers can be wrong.', 'device: the first answer carries the warning');
  c.ok(!/Send |Sending /.test(r), 'device: no question about sending, because nothing is sent', r);
  let shots = await sent(t, 'shot'), asks = await sent(t, 'describe');
  c.ok(shots.length === 1 && shots[0].rect && Math.abs(shots[0].rect.w - 300) < 3 && Math.abs(shots[0].rect.h - 200) < 3, 'device: the place of the picture is measured', shots[0]);
  c.ok(shots[0].rect.vw > 500 && shots[0].rect.x >= 0 && shots[0].rect.y >= 0 && shots[0].rect.y + shots[0].rect.h <= shots[0].rect.vh, 'device: the picture was scrolled into view', shots[0]);
  c.ok(asks.length === 1 && asks[0].what === 'picture' && asks[0].shot === 'shot' + 2 && /Bar chart of sales/.test(asks[0].hint), 'device: the question names the picture and carries its text alternative', asks[0]);
  c.eq(await t.page.evaluate(() => window.__ai.hostVis.join()), 'hidden', 'device: the highlight of Anuvak steps aside for the picture');
  c.eq(await t.page.evaluate(() => getComputedStyle(Array.from(document.documentElement.children).find((e) => e.localName === 'div' && /2147483647/.test(e.getAttribute('style') || ''))).visibility), 'visible', 'device: and comes back afterwards');
  c.eq(await t.page.evaluate(() => window.__langs[window.__spoken.indexOf('A red bar chart with three bars.')]), 'en', 'device: the answer is marked with its language');
  r = await press(t, REPEAT);
  c.ok(/AI description\./.test(r) && /A red bar chart/.test(r), 'the last answer can be heard again', r);

  await clear(t);
  await goTo(t, '#plink');
  r = await press(t, DESCRIBE, 700);
  shots = await sent(t, 'shot');
  c.ok(shots.length === 1 && Math.abs(shots[0].rect.w - 120) < 3 && Math.abs(shots[0].rect.h - 80) < 3, 'a link around a picture: the picture inside is taken', shots[0]);
  c.ok(!/AI answers can be wrong/.test(r), 'the warning is given once, not every time', r);

  await clear(t);
  await goTo(t, '#vec');
  await press(t, DESCRIBE, 700);
  shots = await sent(t, 'shot');
  c.ok(shots.length === 1 && shots[0].rect && shots[0].rect.w >= 150 && shots[0].rect.w < 700, 'a drawing in a figure is found', shots[0]);

  await clear(t);
  await goTo(t, '#p2');
  r = await press(t, DESCRIBE, 700);
  shots = await sent(t, 'shot'); asks = await sent(t, 'describe');
  c.has(r, 'No picture at the cursor. Looking at what is on the screen.', 'no picture at the cursor: the screen is described, and Anuvak says so');
  c.ok(shots.length === 1 && !shots[0].rect && asks[0].what === 'screen', 'the whole view is taken then', [shots[0], asks[0]]);

  await clear(t);
  await set(t, { noShot: true });
  await goTo(t, '#chart');
  r = await press(t, DESCRIBE, 700);
  c.has(r, 'could not take a picture', 'a failed picture is reported');
  c.eq((await sent(t, 'describe')).length, 0, 'and nothing is asked then');
  await set(t, { noShot: false, fail: 'slow' });
  c.has(await press(t, DESCRIBE, 700), 'did not answer in time', 'a slow model is reported');
  await set(t, { fail: '' });

  // Pressing the command again stops the work.
  await clear(t);
  await t.page.evaluate(() => { window.__ai.delay = 1500; });
  await press(t, DESCRIBE, 500);
  r = await press(t, DESCRIBE, 300);
  c.has(r, 'AI stopped', 'pressing the command again stops it');
  c.eq((await sent(t, 'cancel')).length, 1, 'the background is told to stop');
  await t.page.waitForTimeout(1600);
  c.ok(!/A red bar chart/.test((await t.take()).join(' ')), 'the answer of a stopped request is not spoken');
  await t.page.evaluate(() => { window.__ai.delay = 20; });

  for (const [block, words] of [['download', 'not on this computer yet'], ['downloading', 'still downloading'], ['unavailable', 'cannot run the built-in AI'], ['none', 'no built-in AI']]) {
    await clear(t);
    await set(t, { block });
    c.has(await press(t, DESCRIBE), words, 'model state ' + block + ' is explained');
    c.eq((await sent(t, 'shot')).length, 0, 'model state ' + block + ': no picture is taken');
  }
  await set(t, { block: '' });
  c.eq(t.errors.length, 0, 'device, pictures: no script errors', t.errors);
  await t.page.close();
}

// On this computer: the summary.
{
  const t = await open({ mode: 'device' });
  let r = await press(t, SUMMARY, 700);
  c.has(r, 'Reading the page.', 'summary: says that it reads the page');
  c.ok(/AI summary\./.test(r) && /This page is a sales report\./.test(r), 'summary: the answer is labeled and spoken', r);
  let asks = await sent(t, 'summary');
  const text = (asks[0] && asks[0].text) || '';
  c.ok(/Quarterly sales report/.test(text) && /Sales grew in every region/.test(text) && /budget for training/.test(text), 'summary: the main part of the page is taken', text.slice(0, 200));
  c.ok(!/Site header text|Menu link one|Footer text/.test(text), 'summary: menus, header and footer are left out', text);
  c.ok(!/typed-secret-value|typed note text/.test(text), 'summary: what was typed into form fields is left out', text);
  c.ok(!/hidden words here|invisible words here|script words here/.test(text), 'summary: hidden parts and scripts are left out', text);
  c.has(text, '(picture: Bar chart of sales)', 'summary: the text alternative of a picture is part of the text');
  c.has(text, 'sales.team@example.com', 'summary on this computer: the text is not altered, because it stays here');
  c.eq(asks[0].from, 'en', 'summary: the language of the page is passed on');

  await clear(t);
  await t.page.evaluate(() => { const p = document.getElementById('p1'), s = window.getSelection(), rg = document.createRange(); rg.selectNodeContents(p); s.removeAllRanges(); s.addRange(rg); });
  r = await press(t, SUMMARY, 700);
  asks = await sent(t, 'summary');
  c.has(r, 'Reading the selection.', 'summary: a selection is summed up instead of the page');
  c.ok(asks.length === 1 && /^Sales grew in every region/.test(asks[0].text) && !/Costs stayed flat/.test(asks[0].text), 'summary: only the selected text is taken', asks[0] && asks[0].text);
  await t.page.evaluate(() => window.getSelection().removeAllRanges());

  await clear(t);
  await set(t, { partial: true });
  c.has(await press(t, SUMMARY, 700), 'AI summary of the first part of a long page.', 'summary: a partial summary says that it is partial');
  await set(t, { partial: false });

  await clear(t);
  await t.page.evaluate(() => { document.documentElement.lang = 'hi'; });
  r = await press(t, SUMMARY, 700);
  c.has(r, 'reads English, Spanish, Japanese, German and French', 'summary: a page in a language the model cannot read is explained');
  c.eq((await sent(t, 'summary')).length, 0, 'summary: and nothing is asked then');
  await t.page.evaluate(() => { document.documentElement.lang = 'en'; });

  await clear(t);
  await t.page.evaluate(() => { for (const el of document.querySelectorAll('main > *')) el.remove(); document.querySelector('main').appendChild(document.createTextNode('Short.')); for (const el of document.querySelectorAll('header, nav, footer')) el.remove(); });
  c.has(await press(t, SUMMARY, 700), 'too little text', 'summary: a nearly empty page is not sent to the model');
  c.eq((await sent(t, 'summary')).length, 0, 'summary: nothing is asked for an empty page');
  c.eq(t.errors.length, 0, 'device, summary: no script errors', t.errors);
  await t.page.close();
}

// With the person's own key: nothing leaves before a yes.
{
  const t = await open({ mode: 'key' });
  await goTo(t, '#chart');
  let r = await press(t, DESCRIBE, 700);
  c.has(r, 'Send this picture to OpenAI?', 'key: Anuvak asks before it sends, and names the service');
  c.has(r, 'Press Enter to send, Escape to cancel.', 'key: the question says how to answer');
  c.eq((await sent(t, 'describe')).length, 0, 'key: nothing is sent while the question is open');
  r = await press(t, 'Enter', 700);
  c.has(r, 'Sending this picture to OpenAI.', 'key: yes is confirmed with the destination');
  c.ok(/AI description\./.test(r) && /A red bar chart/.test(r), 'key: the answer follows', r);
  c.eq((await sent(t, 'describe')).length, 1, 'key: one request after the yes');

  await clear(t);
  await press(t, DESCRIBE, 700);
  r = await press(t, 'Escape', 500);
  c.has(r, 'Nothing was sent.', 'key: Escape cancels, and Anuvak says that nothing was sent');
  c.eq((await sent(t, 'describe')).length, 0, 'key: no request after a no');
  c.eq((await sent(t, 'drop')).length, 1, 'key: the picture is thrown away after a no');

  await clear(t);
  await press(t, DESCRIBE, 700);
  await press(t, 'ArrowDown', 300);
  r = await press(t, 'Enter', 500);
  c.ok(/Nothing was sent\./.test(r) && (await sent(t, 'describe')).length === 0, 'key: the Cancel button cancels too', r);

  await clear(t);
  await goTo(t, '#p2');
  r = await press(t, DESCRIBE, 700);
  c.has(r, 'Send a picture of what is on your screen to OpenAI?', 'key: a picture of the screen is named as such');
  await press(t, 'Escape', 400);

  await clear(t);
  r = await press(t, SUMMARY, 700);
  c.has(r, 'Send the text of this page to OpenAI?', 'key: the summary asks first too');
  c.eq((await sent(t, 'summary')).length, 0, 'key: no text is sent while the question is open');
  await press(t, 'Enter', 700);
  let asks = await sent(t, 'summary');
  c.ok(asks.length === 1 && /\[email\]/.test(asks[0].text) && !/sales\.team@example\.com/.test(asks[0].text), 'key: email addresses are replaced before text is sent', asks[0] && asks[0].text.slice(0, 900));
  c.ok(asks.length === 1 && !/212-555-0123/.test(asks[0].text) && !/4111 1111 1111 1111/.test(asks[0].text), 'key: phone and card numbers are replaced', asks[0] && asks[0].text.slice(0, 900));
  c.ok(asks.length === 1 && /2026-12-14 10:30/.test(asks[0].text) && /1,250\.00 dollars for 12 people/.test(asks[0].text), 'key: dates, times, prices and counts stay', asks[0] && asks[0].text.slice(0, 900));
  c.ok(asks.length === 1 && !/typed-secret-value/.test(asks[0].text), 'key: typed form values are never part of the text');

  await clear(t);
  await t.page.evaluate(() => globalThis.__anuvak.saveSetting('aiRedact', false));
  await press(t, SUMMARY, 700);
  await press(t, 'Enter', 700);
  asks = await sent(t, 'summary');
  c.ok(asks.length === 1 && /sales\.team@example\.com/.test(asks[0].text), 'key: with the replacing switched off, the text goes as it is', asks[0] && asks[0].text.slice(0, 300));

  await clear(t);
  await set(t, { ask: false });
  r = await press(t, SUMMARY, 700);
  c.ok(/Sending the text of this page to OpenAI\./.test(r) && !/Send the text of this page to OpenAI\?/.test(r) && (await sent(t, 'summary')).length === 1, 'key: with asking switched off, Anuvak still says where the text goes', r);
  await set(t, { ask: true });

  for (const [block, words] of [['private', 'stays off in private windows'], ['nokey', 'No key is saved'], ['nomodel', 'No AI model is chosen'], ['endpoint', 'address of your AI server']]) {
    await clear(t);
    await set(t, { block });
    r = await press(t, SUMMARY, 500);
    c.has(r, words, 'key, ' + block + ': explained');
    c.eq((await sent(t, 'summary')).length, 0, 'key, ' + block + ': nothing is sent');
  }
  await set(t, { block: '', fail: 'auth' });
  await press(t, SUMMARY, 600);
  c.has(await press(t, 'Enter', 700), 'did not accept your key', 'key: a refused key is reported');
  await set(t, { fail: 'limit' });
  await press(t, SUMMARY, 600);
  c.has(await press(t, 'Enter', 700), 'its own limit of requests to the AI service is reached', 'key: the spending guard says why it stopped and where the limit is set');
  await set(t, { fail: '' });

  // The replacing of addresses and numbers, piece by piece.
  const red = (s) => t.page.evaluate((v) => globalThis.__anuvak.ai.redact(v), s);
  c.eq(await red('mail a.b-c@mail.example.co.uk now'), 'mail [email] now', 'replaced: an email address');
  c.eq(await red('call +1 (212) 555-0123 today'), 'call [number] today', 'replaced: a phone number with a country code');
  c.eq(await red('number 123-45-6789 on file'), 'number [number] on file', 'replaced: a social security number');
  c.eq(await red('IBAN 4000 1234 5678 9010 ends'), 'IBAN [number] ends', 'replaced: a long account or card number');
  c.eq(await red('On 2026-12-14 10:30:00 we sold 1,250 units for 12.50 each in 2026.'), 'On 2026-12-14 10:30:00 we sold 1,250 units for 12.50 each in 2026.', 'kept: dates, times, counts and prices');
  c.eq(await red('Version 10.15.7 and page 123456 of 999999'), 'Version 10.15.7 and page 123456 of 999999', 'kept: version numbers and short numbers');
  c.eq(t.errors.length, 0, 'key: no script errors', t.errors);
  await t.page.close();
}

// A page that fakes the keys of an AI command and the Enter that answers the question: nothing reaches the background.
{
  const t = await open({ mode: 'key' }, { ai: 'key', aiAsk: true });
  const sent = await t.page.evaluate(async () => {
    const fake = (key, code, mods) => { const o = Object.assign({ key, code, bubbles: true, cancelable: true }, mods || {}); const d = new KeyboardEvent('keydown', o); document.body.dispatchEvent(d); document.body.dispatchEvent(new KeyboardEvent('keyup', o)); return d.defaultPrevented; };
    const handled = [];
    for (let i = 0; i < 5; i++) { handled.push(fake('Y', 'KeyY', { ctrlKey: true, altKey: true, shiftKey: true })); await new Promise((res) => setTimeout(res, 250)); handled.push(fake('Enter', 'Enter')); await new Promise((res) => setTimeout(res, 250)); }
    return { handled: handled.some(Boolean), ops: window.__ai.log.filter((m) => m.op === 'summary' || m.op === 'describe' || m.op === 'shot').length };
  });
  c.ok(!sent.handled && sent.ops === 0, 'faked key presses from a page start no AI command and answer no question', sent);
  c.has(await press(t, 'Control+Alt+Shift+KeyY', 700), 'Press Enter to send', 'the real keys still open the question');
  await t.page.keyboard.press('Escape');
  await t.page.close();
}

await browser.close();
process.exit(c.done('ai') ? 1 : 0);
