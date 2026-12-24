// The Firefox package loaded as a real temporary add-on in a real Firefox, driven through Marionette.
// Covers what the mocked suites cannot: the background script, storage, permissions, extension pages,
// the page checker report, the PDF reader and the content script as Firefox injects it, with real key
// presses and mouse clicks.
// Uses Playwright's Firefox build by default; set ANUVAK_FIREFOX to test another Firefox binary.
// ANUVAK_STRICT=1 repeats the run in a profile with the privacy settings that Tor Browser and similar
// browsers switch on: resist fingerprinting, letterboxing, permanent private browsing, first party
// isolation and HTTPS only mode. It is still plain Firefox, not Tor Browser.
import { fixtureChromium, here, root, makeChecker, linkCheckRoute, dohRoute, PUBLIC_HOST, PUBLIC_NAMES } from './harness.mjs';
import { startFirefox, KEY } from './marionette.mjs';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { hostManifest, writeLauncher, HOST_NAME } from '../bridge/anuvak-bridge.mjs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const c = makeChecker();
const ext = join(root, 'dist', 'firefox');
if (!existsSync(join(ext, 'manifest.json'))) { console.log('Build first: node scripts/build.mjs'); process.exit(1); }
const ADDON_ID = JSON.parse(readFileSync(join(ext, 'manifest.json'), 'utf8')).browser_specific_settings.gecko.id;
const UUID = '5a1f3c9e-7b2d-4e8a-9c41-0d6e2f8b7a13';
const base = 'moz-extension://' + UUID;
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const shots = process.env.ANUVAK_SHOTS || '';
const STRICT = process.env.ANUVAK_STRICT === '1';
const NAME = 'real extension in firefox' + (STRICT ? ', strict privacy settings' : '');

// test pages over http, and a tagged PDF made with Chromium
const pdfDir = mkdtempSync(join(tmpdir(), 'anuvak-ffpdf-'));
{
  const b = await fixtureChromium.launch();
  const p = await b.newPage();
  await p.goto(pathToFileURL(join(here, 'fixtures', 'page.html')).href);
  writeFileSync(join(pdfDir, 'guide.pdf'), await p.pdf({ tagged: true, format: 'Letter' }));
  await b.close();
}
const lcHits = [], dohHits = [];
const server = createServer((req, res) => {
  if (linkCheckRoute(req, res, server.address().port, lcHits)) return;
  if (dohRoute(req, res, dohHits)) return;
  const name = decodeURIComponent(req.url.split('?')[0].slice(1));
  let body = null;
  try { body = readFileSync(name.endsWith('.pdf') ? join(pdfDir, name) : join(here, 'fixtures', name)); } catch (e) { body = null; }
  if (!body) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': name.endsWith('.pdf') ? 'application/pdf' : name.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/plain' });
  res.end(body);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const web = 'http://127.0.0.1:' + server.address().port;
// A stand-in AI service in the OpenAI format, for the own-key route of the AI help. It records every request.
const AIKEY = 'sk-standin-firefox-0123456789';
const aiSeen = [];
const aiServer = createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; });
  req.on('end', () => {
    aiSeen.push({ method: req.method, url: req.url, headers: req.headers, body });
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }); res.end(); return; }
    res.setHeader('content-type', 'application/json');
    if ((req.headers.authorization || '') !== 'Bearer ' + AIKEY) { res.writeHead(401); res.end(JSON.stringify({ error: { message: 'Incorrect key provided.' } })); return; }
    if (req.method === 'GET' && req.url === '/v1/models') { res.writeHead(200); res.end(JSON.stringify({ data: [{ id: 'stand-in-vision' }, { id: 'stand-in-text' }] })); return; }
    if (req.method === 'POST' && req.url === '/v1/chat/completions') { res.writeHead(200); res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'Answer from the stand-in service.' } }] })); return; }
    res.writeHead(404); res.end('{}');
  });
});
await new Promise((r) => aiServer.listen(0, '127.0.0.1', r));
const aiEndpoint = 'http://127.0.0.1:' + aiServer.address().port + '/v1';

// The second setting answers yes to the questions Firefox asks about optional permissions, which a test cannot click.
// network.dns.localDomains maps the name of a public host to this computer, for the link check tests.
const prefs = { 'extensions.webextensions.uuids': JSON.stringify({ [ADDON_ID]: UUID }), 'extensions.webextOptionalPermissionPrompts': false, 'network.dns.localDomains': PUBLIC_NAMES.join(',') };
if (STRICT) {
  Object.assign(prefs, {
    'privacy.resistFingerprinting': true, 'privacy.resistFingerprinting.letterboxing': true,
    'browser.privatebrowsing.autostart': true, 'privacy.firstparty.isolate': true, 'dom.security.https_only_mode': true
  });
}
// The folder where the bridge for AI tools and its copy in the browser meet. Firefox hands it on to the helper program it starts.
const meet = mkdtempSync(join(tmpdir(), 'anuvak-meet-'));
process.env.ANUVAK_BRIDGE_DIR = meet;
const ff = await startFirefox(prefs);
let failed = 1;

// The speech viewer sits in a closed shadow root. Privileged script can look inside it, the page cannot.
const viewerLines = () => ff.sys('const h = Array.from(window.document.documentElement.children).find((e) => e.localName === "div" && /2147483647/.test(e.getAttribute("style") || "")), r = h && h.openOrClosedShadowRoot, log = r && r.getElementById("log"); return log ? Array.from(log.children, (e) => e.textContent) : null;');
const infoLine = () => ff.sys('const h = Array.from(window.document.documentElement.children).find((e) => e.localName === "div" && /2147483647/.test(e.getAttribute("style") || "")), r = h && h.openOrClosedShadowRoot, el = r && r.getElementById("info"); return el ? el.textContent : "";');
// Waits until the newest line in the viewer contains the text. Returns true, or the lines it saw.
const heard = async (part, ms) => {
  let lines = [];
  for (let waited = 0; waited < (ms || 4000); waited += 150) {
    lines = (await viewerLines()) || [];
    if (lines.length && lines[lines.length - 1].includes(part)) return true;
    await sleep(150);
  }
  return lines;
};
const expectHeard = async (part, label, ms) => { const r = await heard(part, ms); c.ok(r === true, label + ' (want the newest line in the speech viewer to include ' + JSON.stringify(part) + ')', r === true ? undefined : r); };
const anyLine = async (part, ms) => {
  let lines = [];
  for (let waited = 0; waited < ms; waited += 200) {
    lines = (await viewerLines()) || [];
    if (lines.some((l) => l.includes(part))) return true;
    await sleep(200);
  }
  return lines;
};

try {
  const installed = await ff.cmd('Addon:Install', Object.assign({ path: ext, temporary: true }, STRICT ? { allowPrivateBrowsing: true } : {}));
  c.eq(installed.value, ADDON_ID, 'Firefox accepts the package as a temporary add-on');
  await sleep(1500);

  // ---- 1. a website, read by the content script Firefox injects ----
  const site = await ff.newTab(web + '/page.html');
  await sleep(1500);
  c.eq(await ff.exec('return !!Array.from(document.documentElement.children).find((e) => e.localName === "div" && /2147483647/.test(e.getAttribute("style") || ""));'), true, 'the content script runs on a website');
  c.eq(await ff.exec('return Array.from(document.querySelectorAll("*")).filter((e) => /anuvak/i.test(e.localName) || Array.from(e.attributes).some((a) => /anuvak/i.test(a.name))).length;'), 0, 'nothing that Anuvak adds to a page carries its name');

  // ---- 2. the self-test page, inside Firefox ----
  const self = await ff.newTab(base + '/selftest/selftest.html');
  const done = await ff.until('return /Self-test finished/.test(document.getElementById("summary").textContent);', [], 90000);
  const text = done ? await ff.exec('return document.getElementById("plain").value;') : 'the self-test did not finish';
  const notPass = text.split('\n').filter((l) => !/^PASS/.test(l)).join('\n');
  c.ok(/ 0 failed/.test(text.split('\n')[0]), 'self-test reports no failures in Firefox', notPass);
  for (const name of ['Settings storage', 'Background script answers', 'Access to websites', 'Toolbar shortcut', 'Roles and names', 'Key H moves', 'Live region is announced', 'Page checker', 'Contrast measurement', 'PDF engine', 'Running on open websites']) {
    c.ok(new RegExp('^PASS {2}' + name, 'm').test(text), 'self-test in Firefox: ' + name, notPass);
  }
  c.ok(/^NOTE {2}Translation: This browser has no translator/m.test(text), 'self-test in Firefox says that the add-on cannot translate there', notPass);
  c.ok(/^PASS {2}Access keys of websites: This browser uses Alt\+Shift for the access keys of a website, and the screen reader key is Insert or Control\+Alt\. These are different keys/m.test(text), 'self-test in Firefox names the keys that Firefox uses for access keys of websites', notPass);
  c.ok(/^PASS {2}AI help: AI help is off\. this browser has no built-in AI for extensions\. own key: OpenAI, no key saved, no model chosen\. Picture of the tab (yes|no), cropping yes\./m.test(text), 'self-test in Firefox reports AI help: off, no built-in model, own key possible', (text.split('\n').find((l) => /AI help/.test(l)) || ''));

  // ---- 2b. AI help with a person's own key, through the background script of Firefox ----
  // Firefox has no model of its own for add-ons, so this is the route that matters there. The questions are
  // asked from this page of the add-on, the way its options page asks them.
  {
    const ai = (msg) => ff.exec('return browser.runtime.sendMessage(' + JSON.stringify(Object.assign({ t: 'ai' }, msg)) + ');');
    const local = (obj) => ff.exec('return browser.storage.local.set(' + JSON.stringify(obj) + ').then(() => true);');
    await local({ ai: 'key', aiProvider: 'custom', aiEndpoint, aiModel: 'stand-in-vision' });
    const saved = await ai({ op: 'keySet', provider: 'custom', key: AIKEY });
    const models = await ai({ op: 'keyModels' });
    c.ok(saved && saved.ok && models && models.ok && (models.models || []).join() === 'stand-in-text,stand-in-vision', 'AI help in Firefox: the key is saved and the service lists its models', [saved, models]);
    c.ok(!(await ff.exec('return browser.storage.local.get(null).then((v) => JSON.stringify(v));')).includes(AIKEY), 'AI help in Firefox: the key is not in the storage that content scripts can read');
    c.ok(!JSON.stringify([await ai({ op: 'probe' }), await ai({ op: 'status' })]).includes(AIKEY), 'AI help in Firefox: no answer of the background script contains the key');
    if (STRICT) {
      // This run keeps Firefox in private browsing all the time, as Tor Browser does. The own-key route stays shut there.
      const st0 = await ai({ op: 'status' });
      const sum0 = await ai({ op: 'summary', text: 'The stores sold more than last year. '.repeat(12), from: 'en', lang: 'en' });
      const shot0 = await ai({ op: 'shot' });
      const desc0 = shot0 && shot0.ok ? await ai({ op: 'describe', shot: shot0.id, lang: 'en', what: 'screen' }) : shot0;
      c.ok(st0 && st0.block === 'private' && sum0 && sum0.ok === false && sum0.why === 'private' && desc0 && desc0.ok === false && desc0.why === 'private', 'AI help in Firefox, always private: the own-key route refuses to send text or pictures', [st0, sum0, desc0]);
      c.eq(aiSeen.filter((r) => r.method === 'POST').length, 0, 'AI help in Firefox, always private: the service received no question');
    } else {
      const sum = await ai({ op: 'summary', text: 'The stores sold more than last year. '.repeat(12), from: 'en', lang: 'en' });
      c.ok(sum && sum.ok && sum.text === 'Answer from the stand-in service.' && sum.lang === 'en', 'AI help in Firefox: a summary comes back from the service', sum);
      // Firefox 128 does not hand an add-on the function that takes a picture of the tab. Summaries work there, pictures do not.
      const canShoot = !!(await ai({ op: 'probe' })).capture;
      const shot = await ai({ op: 'shot' });
      const desc = shot && shot.ok ? await ai({ op: 'describe', shot: shot.id, lang: 'en', what: 'screen' }) : null;
      if (canShoot) c.ok(shot && shot.ok && shot.w > 100 && shot.bytes > 500 && desc && desc.ok, 'AI help in Firefox: a picture of the tab is taken and described by the service', [shot, desc]);
      else c.ok(shot && shot.ok === false && shot.why === 'capture', 'AI help in this older Firefox: a picture of the tab cannot be taken, and the add-on says so', shot);
      const post = aiSeen.filter((r) => r.method === 'POST');
      if (!canShoot) post.push(Object.assign({}, post[0], { body: 'data:image/jpeg;base64,' + 'A'.repeat(500) }));   // keeps the two checks below about the summary alone
      c.ok(post.length === 2 && post.every((r) => r.headers.authorization === 'Bearer ' + AIKEY && !r.headers.cookie && !r.headers.referer), 'AI help in Firefox: the requests carry the key and neither cookies nor a referrer', post.map((r) => Object.keys(r.headers).join()));
      c.ok(post.length === 2 && /BEGIN PAGE/.test(post[0].body) && /data:image\/jpeg;base64,[A-Za-z0-9+\/=]{400,}/.test(post[1].body), 'AI help in Firefox: the text and the picture arrive at the service');
      // A service on the internet: Firefox itself has to hold the person's permission to send page content.
      // The stand-in service above runs on this machine, where nothing leaves the computer and no permission is needed.
      const DATA = '{ data_collection: ["websiteContent"] }';
      if (await ff.exec('try { return browser.permissions.contains(' + DATA + ').then(() => true, () => false); } catch (e) { return false; }')) {
        await local({ ai: 'key', aiProvider: 'openai', aiEndpoint: '', aiModel: 'some-model' });
        await ai({ op: 'keySet', provider: 'openai', key: AIKEY });
        const st1 = await ai({ op: 'status' });
        const refused = await ai({ op: 'summary', text: 'The stores sold more than last year. '.repeat(12), from: 'en', lang: 'en' });
        c.ok(st1 && st1.block === 'consent' && refused && refused.ok === false && refused.why === 'consent', 'AI help in Firefox: nothing goes to a service on the internet before Firefox holds the permission to send page content', [st1, refused]);
        const optTab = await ff.newTab(base + '/options/options.html');
        const shown = await ff.until('const b = document.getElementById("ai-allow"); return !!b && !b.hidden;', [], 12000);
        c.ok(shown, 'AI help in Firefox: the options page offers the button Allow sending in Firefox', await ff.exec('const s = document.getElementById("ai-key-status"); return s ? s.textContent : "no status";'));
        if (shown) await ff.click('#ai-allow');
        const granted = await ff.until('return browser.permissions.contains(' + DATA + ');', [], 8000);
        const st2 = await ai({ op: 'status' });
        c.ok(granted && st2 && st2.block === '' && st2.consent === 'yes', 'AI help in Firefox: after the yes in Firefox, the service may be used', [granted, st2]);
        await ff.exec('return browser.permissions.remove(' + DATA + ').then(() => true, () => false);');
        c.eq((await ai({ op: 'status' })).block, 'consent', 'AI help in Firefox: taking the permission back in Firefox stops the sending again');
        await ff.closeTab ? await ff.closeTab(optTab).catch(() => {}) : null;
        await ff.switchTo(self);
      } else console.log('note: this Firefox has no record of data permissions, so that part was skipped');
    }
    await ai({ op: 'keyClear' });
    await local({ ai: 'off', aiProvider: 'openai', aiEndpoint: '', aiModel: '' });
    const after = await ai({ op: 'probe' });
    c.ok(after && after.hasKey === false && after.mode === 'off', 'AI help in Firefox: the key is forgotten and AI help is off again', after);
  }
  if (STRICT) {
    c.ok(/Private window: yes/.test(text), 'the strict profile runs in a private window', notPass);
    c.ok(/^PASS {2}Allowed in private windows/m.test(text), 'the add-on is allowed in private windows', notPass);
  }
  if (shots) await ff.screenshot(join(shots, 'firefox-selftest.png'));
  const voices = await ff.exec('return speechSynthesis.getVoices().length;');
  // The test build has a voice of its own. The background page plays it when Firefox has none.
  const voiceState = () => ff.exec('return browser.runtime.sendMessage({ t: "voiceStats" });');
  let vs = await voiceState();
  c.ok(!!vs && vs.canHost, 'the background page of Firefox can host the built-in voice', vs);
  const probe = await ff.exec('return browser.runtime.sendMessage({ t: "voiceProbe" });');
  c.ok(probe && probe.seconds > 1.5 && probe.peak > 0.1, 'the engine makes speech inside Firefox: the WebAssembly code loads and returns sound', probe);
  // The self-test has already asked the voice to start the sound output. Where that fails (this test
  // machine has no sound device) Anuvak must hand speech back to the browser and say why it is silent.
  const builtin = !!vs && vs.engine === 'pico' && !vs.broken;
  const speaks = voices > 0 || builtin;
  if (!builtin) console.log('note: the sound output of this Firefox did not start, so the built-in voice stood down: ' + JSON.stringify({ engine: vs && vs.engine, broken: vs && vs.broken }));
  c.ok(builtin ? /^PASS {2}Speech engine: Anuvak built-in voice/m.test(text) : voices > 0 ? /^PASS {2}Speech engine/m.test(text) : /^NOTE {2}Speech engine: .*The built-in voice could not start the sound output of this browser/m.test(text), 'the self-test says plainly how this Firefox speaks', notPass);
  // Runs a script on the self-test tab, where the extension API is available, and comes back.
  const inExt = async (script) => { const back = ff.current; await ff.switchTo(self); try { return await ff.exec(script); } finally { await ff.switchTo(back); } };
  const store = (obj) => inExt('return browser.storage.local.set(' + JSON.stringify(obj) + ').then(() => true);');
  // In a browser with no voice the notice arrives about 2.5 seconds after the first phrase of a page.
  // Waiting for it keeps it from landing between a key press and the check that follows.
  const settle = async () => { await sleep(1200); return speaks ? true : (await anyLine('No voice is installed', 7000)) === true; };

  // ---- 3. reading a website with real key presses ----
  await store({ speechViewer: true, autoSayAll: false });
  await ff.switchTo(site);
  await ff.nav(web + '/page.html');
  const told = await settle();
  if (!speaks) c.ok(told, 'with no voice installed the speech viewer says why there is no sound', await viewerLines());
  if (builtin) {
    const inExtVoice = () => inExt('return browser.runtime.sendMessage({ t: "voiceStats" });');
    await sleep(1500);
    c.ok(!((await viewerLines()) || []).some((l) => l.includes('No voice is installed')), 'with the built-in voice no notice about a missing voice is shown', await viewerLines());
    vs = await inExtVoice();
    c.ok(vs.host && vs.stats && vs.stats.state === 'running', 'the background page of Firefox plays the built-in voice', vs);
    c.ok(vs.stats && vs.stats.phrases >= 1 && vs.stats.peak > 0.1 && vs.stats.seconds > 0.5, 'the page title was turned into sound', vs.stats);
    await ff.press('h');
    await sleep(500);
    const during = (await inExtVoice()).stats;
    c.ok(during.speaking && /heading level 1 Welcome to the test page/.test(during.lastText), 'a heading is being spoken shortly after the key press', during);
    c.ok(during.lastSeconds > 1.5 && during.lastSeconds < 8, 'the heading takes a plausible time to say', during.lastSeconds);
    await sleep(Math.round(during.lastSeconds * 1000) + 700);
    const after = (await inExtVoice()).stats;
    c.ok(!after.speaking && after.clock - during.clock > during.lastSeconds * 0.8, 'the phrase is over after its own length', [during.clock, after.clock, after.speaking]);
    await ff.press('h');
    await sleep(300);
    await ff.press(KEY.down);
    await sleep(300);
    const cut = await inExtVoice();
    c.ok(cut.totals.interrupted >= 1 && !/Lists$/.test(cut.stats.lastText), 'a new key press cuts off the phrase being spoken', [cut.totals, cut.stats.lastText]);
    await ff.press([KEY.ctrl, KEY.home]);
  }
  await ff.press('h');
  await expectHeard('heading level 1 Welcome to the test page', 'H moves to the first heading');
  await ff.press('h', 'h');
  await expectHeard('heading level 2 Data table', 'H moves on through the headings');
  await ff.press([KEY.shift, 'h']);
  await expectHeard('heading level 2 Lists', 'Shift+H moves back one heading');
  c.eq(await infoLine(), 'Role: heading, level 2, name: Lists', 'the element information line follows the cursor');
  if (STRICT) {
    // With resist fingerprinting the page never sees Alt: Control+Alt+T arrives as Control+T. Anuvak
    // cannot repair that, so it has to notice and name the keys that do work.
    await sleep(1600);
    await ff.press([KEY.ctrl, KEY.alt, 't']);
    const hint = await anyLine('hides the Alt key from web pages', 5000);
    c.ok(hint === true, 'where the browser hides the Alt key, Anuvak says so and names the keys that work', hint);
  } else {
    await ff.press([KEY.ctrl, KEY.alt, 't']);
    await expectHeard('Anuvak test page', 'Ctrl+Alt+T, the screen reader key with T, reads the page title');
  }
  await ff.press('h');
  await ff.press([KEY.ctrl, ';']);
  await ff.press('t');
  await expectHeard('Anuvak test page', 'Ctrl+Semicolon then T, the screen reader key as a prefix, reads the page title');
  await ff.press('h');
  await ff.press([KEY.insert, 't']);
  await expectHeard('Anuvak test page', 'Insert+T reads the page title too');
  await ff.press('m');
  await expectHeard('frame Embedded frame', 'M finds the frame');
  await ff.press(KEY.enter);
  await expectHeard('Inside the frame', 'Enter moves reading into the frame');
  await ff.press(KEY.down);
  await expectHeard('out of frame', 'leaving the frame continues in the parent page');

  // say all has to keep moving whether or not the browser can speak
  await store({ autoSayAll: true, rate: 3 });
  await ff.nav(web + '/page.html');
  const moved = await anyLine('Welcome to the test page', 40000);
  c.ok(moved === true, 'say all reads on down the page' + (builtin ? ' with the built-in voice' : voices ? '' : ' although no voice is installed'), moved);
  await ff.press(KEY.down);   // any key stops say all; a tap on Control does too, except where the browser hides it
  await store({ autoSayAll: false, rate: 1 });

  // ---- 4. focus mode, activation, the mouse, closed shadow roots ----
  await ff.nav(web + '/guide.html');
  await settle();
  await ff.press('e', KEY.enter);
  await sleep(300);
  c.eq(await ff.exec('return document.activeElement.id;'), 'i-inv', 'E then Enter moves to the edit field and switches to focus mode');
  await ff.press(KEY.escape);
  await ff.exec('document.getElementById("open").focus(); return true;');
  await ff.press(KEY.enter);
  await sleep(400);
  c.eq(await ff.exec('return document.getElementById("dlg").open;'), true, 'Enter activates the focused button');
  await ff.exec('document.getElementById("dlg").close(); window.scrollTo(0, 0); return true;');
  await ff.click('#open');   // the browser scrolls the button just into view, at the edge of the window
  await sleep(400);
  c.eq(await ff.exec('return document.getElementById("dlg").open;'), true, 'a mouse click on a button at the edge of the window arrives');
  await ff.exec('document.getElementById("dlg").close(); return true;');
  await ff.press([KEY.ctrl, KEY.home]);   // back to the top of the page
  let closedText = false;
  for (const k of ['2', '2', '2', KEY.down, KEY.down, KEY.down, KEY.down]) {
    await ff.press(k);
    if (((await viewerLines()) || []).some((l) => l.includes('ClosedShadowText'))) closedText = true;
  }
  c.ok(closedText, 'text inside a closed shadow root is read', await viewerLines());
  if (shots) await ff.screenshot(join(shots, 'firefox-site.png'));

  // ---- 5. options page: reading it, the pronunciation editor, changing a key ----
  const options = await ff.newTab(base + '/options/options.html');
  c.ok(await ff.until('return !!document.getElementById("key-next_h");', [], 20000), 'options page opens');
  c.ok(await ff.exec('return !!document.getElementById("opt-dictionary") && document.querySelectorAll("#commands table tbody tr").length > 80;'), 'options page lists the settings and commands');
  c.ok(await ff.until('return document.getElementById("opt-voice") && document.getElementById("opt-voice").options.length >= 1;', [], 5000), 'the voice list is filled');
  await settle();
  await ff.press('h');
  await expectHeard('heading level 2 Speech', 'the options page is readable with the screen reader');
  await ff.click('#key-next_h');
  await ff.press('j');
  await ff.until('return /is now on j/.test(document.getElementById("keystatus").textContent);', [], 5000);
  c.eq(await ff.exec('return document.getElementById("keystatus").textContent;'), 'Next heading is now on j.', 'a command can be moved to another key');
  c.eq(JSON.stringify(await ff.exec('return browser.storage.local.get({ customKeys: {} }).then((r) => r.customKeys);')), JSON.stringify({ next_h: 'j', prev_h: 'shift+j' }), 'the new key is stored');
  if (shots) await ff.screenshot(join(shots, 'firefox-options.png'));
  await ff.switchTo(site);
  await ff.press([KEY.ctrl, KEY.home]);
  await ff.press('j');
  await expectHeard('heading level', 'the new key works at once in tabs that are already open');
  await store({ customKeys: {} });

  // ---- 6. popup ----
  await ff.newTab(base + '/popup/popup.html');
  await sleep(800);
  c.ok(await ff.exec('return !!document.getElementById("selftest") && document.getElementById("access").hidden;'), 'popup opens and website access is already granted');
  c.eq(await ff.exec('return document.getElementById("toggle").textContent;'), 'Screen reader is on', 'popup shows the state');

  // ---- 7. page checker: run it on a page with known problems and read the report ----
  const bad = await ff.newTab(web + '/bad.html');
  await sleep(900);
  // a single page app style view change: the address changes, content appears, nothing is announced
  await ff.exec('location.hash = "#/second"; const p = document.createElement("p"); p.textContent = "Second view"; document.body.appendChild(p); return true;');
  await sleep(1900);
  const before = await ff.handles();
  const sent = await inExt('return browser.tabs.query({}).then((tabs) => { const t = tabs.find((x) => /\\/bad\\.html/.test(x.url || "")); if (!t) return "no tab: " + tabs.map((x) => x.url).join(" "); return browser.tabs.sendMessage(t.id, { t: "cmd", name: "pageCheck", via: "bg" }, { frameId: 0 }).then(() => "sent", (e) => "error: " + e); });');
  let report = '';
  for (let waited = 0; waited < 20000 && !report; waited += 300) { report = (await ff.handles()).find((h) => !before.includes(h)) || ''; if (!report) await sleep(300); }
  c.ok(!!report, 'the page checker opens its report in a new tab', sent);
  if (report) {
    await ff.switchTo(report);
    const body = () => ff.exec('return document.body.innerText;');
    const status = (re, ms) => ff.until('const s = document.querySelector("[role=status]"); return !!s && ' + re + '.test(s.textContent);', [], ms);
    const press = (start) => ff.exec('const b = Array.from(document.querySelectorAll("button")).find((x) => x.textContent.startsWith(' + JSON.stringify(start) + ')); if (b) b.click(); return !!b;');
    c.ok(await ff.until('return document.querySelectorAll("details").length > 0;', [], 20000), 'the report renders');
    c.ok(/Anuvak report: Bad/.test(await ff.exec('return document.title;')), 'report tab carries the page title');
    // Nothing sensitive on disk: the report and the checked address are in the session memory of the browser.
    const kept = JSON.parse(await ff.exec('return Promise.all([browser.storage.local.get(null), browser.storage.session.get(null)]).then(([l, s]) => JSON.stringify({ local: Object.keys(l), onDisk: /bad\\.html/.test(JSON.stringify(l)), reports: Object.keys(s).filter((k) => /^report:/.test(k)).length, addresses: (s.history || []).length }));'));
    c.ok(kept.reports === 1 && kept.addresses === 1 && !kept.onDisk && !kept.local.some((k) => /^report:|^history$|^reportKeys$|^aiKeep$/.test(k)), 'the report and the checked address are kept in memory only, not on disk', kept);
    c.ok(await ff.exec('return document.querySelectorAll("details").length;') > 35, 'report lists the issues', await ff.exec('return document.querySelectorAll("details").length;'));
    const all = await ff.exec('return document.body.textContent;');   // closed details are not part of innerText
    c.has(all, 'Text does not have enough contrast', 'report names the contrast problem');
    c.ok(/recieve/.test(all) && /documnet/.test(all), 'spelling check lists the misspelled words');
    c.has(all, 'The view changed without a page load and nothing told a screen reader', 'silent view change in a single page app is reported');
    c.has(all, 'A score is not a statement of conformance', 'report says a score is not a conformance claim');
    c.eq(await ff.exec('return document.querySelectorAll("fieldset").length;'), 14, 'manual review lists 14 checks');
    c.ok(await ff.exec('return /From the page: \\d+ item/.test(document.querySelector("fieldset").textContent);'), 'manual review shows evidence from the page');
    await press('Scan');
    c.ok(await status('/Site scan finished/', 30000), 'site scan finishes');
    c.has(await body(), 'Second page', 'site scan checks linked pages');
    await press('Check links');
    c.ok(await status('/Link check finished/', 60000), 'link check finishes');
    c.has(await body(), 'files/report.pdf', 'link check finds the broken link');
    // The link check and private networks, through the background script of Firefox.
    {
      const port = server.address().port, pub = 'http://' + PUBLIC_HOST + ':' + port, loop = 'http://127.0.0.1:' + port;
      const ask = (id, urls) => ff.exec('return browser.runtime.sendMessage({ t: "checkLinks", id: arguments[0], urls: arguments[1] });', [id, urls]);
      const count = (re) => lcHits.filter((x) => re.test(x)).length;
      const reportId = await ff.exec('return new URLSearchParams(location.search).get("id");');
      lcHits.length = 0;
      const own = await ask(reportId, [loop + '/lc/plain', loop + '/lc/redir-ok', loop + '/lc/redir-missing', loop + '/lc/head-refused', loop + '/lc/head-refused-redirect']);
      c.eq([own[loop + '/lc/plain'], own[loop + '/lc/redir-ok'], own[loop + '/lc/redir-missing'], own[loop + '/lc/head-refused'], own[loop + '/lc/head-refused-redirect']].join(' '), '200 200 404 200 -3',
        'link check in Firefox: a page on this computer may check links to this computer, redirects are followed and a broken target is found');
      c.ok(count(/^GET \/lc\/(plain|redir-ok|redir-missing) /) === 0 && count(/^HEAD \/lc\/redir-ok /) === 2, 'link check in Firefox: a link that sends the browser on is followed with HEAD only', lcHits.slice());
      const pubId = 'report:1700000000001';
      await ff.exec('return browser.storage.session.set({ [arguments[0]]: { url: arguments[1], from: arguments[1], title: "Public", links: [] } }).then(() => true);', [pubId, pub + '/bad.html']);
      lcHits.length = 0;
      const urls = [pub + '/lc/plain', pub + '/lc/redir-private', loop + '/lc/never-1', 'http://192.168.1.1/', 'http://2130706433:' + port + '/lc/never-2', 'http://localhost:' + port + '/lc/never-3'];
      const res = await ask(pubId, urls);
      // In the run with the privacy settings of Tor Browser, HTTPS only mode is on, and the two requests to the public name
      // over plain http get no answer (0). The private addresses are skipped in both runs.
      c.eq(urls.map((u) => res[u]).join(' '), (STRICT ? '0 0' : '200 -2') + ' -1 -1 -1 -1', 'link check in Firefox: from a public page, private addresses are not asked' + (STRICT ? '' : ' and a link that leads into a private network is named'));
      c.ok(count(/\/lc\/never-/) === 0 && count(/^GET \/lc\/inside /) === 0, 'link check in Firefox: no request reaches an address on this computer, and the address behind a redirect gets no GET', lcHits.slice());
      // With a name service, here a stand-in on the test machine: blocked, private and missing names are not asked.
      const at = (n) => 'http://' + n + '.' + PUBLIC_HOST + ':' + port;
      await ff.exec('return browser.storage.local.set({ linkResolver: "custom", linkResolverUrl: arguments[0] }).then(() => true);', [loop + '/doh/filtered']);
      lcHits.length = 0; dohHits.length = 0;
      const named = [pub + '/lc/plain', at('bad') + '/lc/never-b', at('inner') + '/lc/never-i', at('gone') + '/lc/never-g'];
      const viaNames = await ask(pubId, named);
      c.eq(named.map((u) => viaNames[u]).join(' '), (STRICT ? '0' : '200') + ' -4 -1 -5', 'name service in Firefox: a blocked name, a public name that points into a private network and a missing name are not asked');
      c.ok(count(/\/lc\/never-/) === 0 && dohHits.length >= 8 && dohHits.every((x) => /^filtered [a-z0-9.]+ (1|28)$/.test(x)), 'name service in Firefox: it is asked for host names only, and no request reaches the names it stopped', [lcHits.slice(), dohHits.slice(0, 4)]);
      await ff.exec('return browser.storage.local.set({ linkResolver: "off", linkResolverUrl: "" }).then(() => true);');
    }
    await press('Draft');
    c.has(await ff.exec('return document.querySelector("textarea").value;'), 'partially conformant with WCAG 2.2 level AA', 'accessibility statement draft');
    c.ok(await ff.exec('const h = document.querySelector("#fix-first h2"), li = document.querySelector("#fix-list > li"); return !!h && /^What to fix first \\(\\d+\\)$/.test(h.textContent) && !!li && /^Error: /.test(li.textContent) && Array.from(document.querySelectorAll(".ai-only")).every((e) => e.hidden);'),
      'report in Firefox: what to fix first lists the findings, errors first, and no button asks an AI while AI help is off');
    if (shots) await ff.screenshot(join(shots, 'firefox-report.png'));
    await ff.exec('const d = Array.from(document.querySelectorAll("details")).find((x) => /enough contrast/.test(x.textContent)); d.open = true; Array.from(d.querySelectorAll("button")).find((b) => b.textContent === "Show on page").click(); return true;');
    await sleep(900);
    await ff.switchTo(bad);
    const shown = await anyLine('This gray text is too faint', 4000);
    c.ok(shown === true, 'show on page moves the reader to the element', shown);
  }

  // ---- 7a. the reading view: the main text of a page, read aloud, and the calm mode ----
  {
    await ff.newTab(web + '/read.html');
    await sleep(900);
    const before2 = await ff.handles();
    const sent2 = await inExt('return browser.tabs.query({}).then((tabs) => { const t = tabs.find((x) => /\\/read\\.html/.test(x.url || "")); if (!t) return "no tab"; return browser.tabs.sendMessage(t.id, { t: "cmd", name: "readView", via: "bg" }, { frameId: 0 }).then(() => "sent", (e) => String(e)); });');
    let rv = '';
    for (let waited = 0; waited < 20000 && !rv; waited += 300) { rv = (await ff.handles()).find((h) => !before2.includes(h)) || ''; if (!rv) await sleep(300); }
    c.ok(!!rv, 'the reading view opens in a new tab in Firefox', sent2);
    if (rv) {
      await ff.switchTo(rv);
      await ff.until('return !!(globalThis.__anuvak && globalThis.__anuvak.readView);', [], 10000);
      const got = await ff.exec('const V = globalThis.__anuvak.readView; return { path: location.pathname, text: document.getElementById("text").innerText, n: V ? V.sents.length : 0, links: document.querySelectorAll("#text a, #text img, #text form").length };');
      c.ok(got.path === '/read/read.html' && got.n === 13 && /River otters live near water\. They swim very well\./.test(got.text) && got.links === 0, 'reading view in Firefox: the main text, cut into sentences, without links, pictures or forms of the website', [got.path, got.n]);
      c.ok(!/NAV-LINK|COOKIE-BANNER|SIDEBAR-TEXT|FOOTER-TEXT|PRESET-FORM-VALUE|HIDDEN-PARAGRAPH|\[\s*\d+\s*\]/.test(got.text), 'reading view in Firefox: navigation, cookie banner, sidebar, footer, forms, hidden parts and citation marks are left out');
      // Where the text waits: in the memory of the browser. From a private window it is handed over once and then forgotten.
      const waiting = await inExt('return browser.storage.session.get(null).then((s) => Object.keys(s).filter((k) => /^read:/.test(k)).length, () => -1);');
      await ff.switchTo(rv);
      c.eq(waiting, STRICT ? 0 : 1, STRICT ? 'reading view in Firefox: the text from a private window is not kept after the reading view has loaded it' : 'reading view in Firefox: the text waits in the memory of the browser, for a reload of the reading view');
      await ff.exec('document.getElementById("play").click(); return true;');
      const moved = await ff.until('const s = globalThis.__anuvak.readView.state(); return s.playing && s.at >= 1 && document.querySelectorAll(".sent.now").length === 1;', [], 15000);
      c.ok(moved, 'reading view in Firefox: Play reads on from sentence to sentence and marks the one that is read');
      await ff.exec('document.getElementById("play").click(); return true;');
      await ff.exec('return browser.storage.local.set({ readCalm: true, readLang: "gu" }).then(() => true);');
      const calm = await ff.until('const vis = (el) => getComputedStyle(el).display !== "none" && el.getClientRects().length > 0; return document.body.classList.contains("calm") && document.documentElement.lang === "gu" && Array.from(document.querySelectorAll("#bar button")).filter(vis).map((b) => b.id).join(" ") === "play again next" && document.getElementById("play").textContent === "ચલાવો";', [], 8000);
      c.ok(calm, 'reading view in Firefox: calm mode shows three buttons, here with Gujarati words');
      await ff.exec('return browser.storage.local.set({ readCalm: false, readLang: "auto" }).then(() => true);');
      // Spoken commands: only with speech recognition on the device. This Firefox has none, so the button says so.
      await ff.exec('return browser.storage.local.set({ readListen: true, readLang: "en" }).then(() => true);');
      const pressed = await ff.until('const b = document.getElementById("listen"); if (!b || b.hidden) return false; b.click(); return true;', [], 6000);
      const heard = await ff.until('const s = document.getElementById("status").textContent; return !globalThis.__anuvak.readView.state().hearing && (s === "Spoken commands are not available for this language on this device." || /Press the button again to let the browser download it/.test(s));', [], 6000);
      c.ok(pressed && heard, 'reading view in Firefox: the button for spoken commands does not listen where the browser cannot confirm recognition on the device', [pressed, heard]);
      await ff.exec('return browser.storage.local.set({ readListen: false, readLang: "auto" }).then(() => true);');
      // A second language: this Firefox has no translator that an add-on may use, so the reading view says so and translates nothing.
      await ff.exec('return browser.storage.local.set({ readSecond: "es", readLang: "en" }).then(() => true);');
      const noTr = await ff.until('return document.getElementById("status").textContent === "This browser has no translator on this device. Anuvak does not send text to a translation service." && document.getElementById("second").textContent === "";', [], 8000);
      c.ok(noTr, 'reading view in Firefox: with a second language chosen and no translator in the browser, it says so and translates nothing', await ff.exec('return document.getElementById("status").textContent;'));
      await ff.exec('return browser.storage.local.set({ readSecond: "", readLang: "auto" }).then(() => true);');
    }
    // Dictation: the page part refuses where the browser has no speech recognition on the device, or asks for a text field where it has.
    await inExt('return browser.storage.local.set({ dictate: true }).then(() => true);');
    await sleep(500);
    const dict = await inExt('return browser.tabs.query({}).then((tabs) => { const t = tabs.find((x) => /\\/read\\.html/.test(x.url || "")); if (!t) return "no tab"; return browser.tabs.sendMessage(t.id, { t: "dictateStart", via: "bg" }, { frameId: 0 }).then((r) => (r && r.text) || "no answer", (e) => String(e)); });');
    c.ok(/needs speech recognition that runs on this device|Go to a text field first/.test(dict), 'dictation in Firefox: the page part answers, and opens no window without recognition on the device or without a text field', dict);
    await inExt('return browser.storage.local.set({ dictate: false }).then(() => true);');
  }

  // ---- 7a2. the document checker: a Word file is read, fixed and checked again, all inside the page ----
  {
    await ff.newTab(base + '/docs/docs.html');
    await ff.until('return !!(globalThis.__anuvak && globalThis.__anuvak.docsView);', [], 15000);
    const b64 = readFileSync(join(here, 'fixtures', 'sample.docx')).toString('base64');
    const got = await ff.exec('const b = Uint8Array.from(atob(arguments[0]), (ch) => ch.charCodeAt(0)), Z = globalThis.__anuvak.zip, D = globalThis.__anuvak.docs, zip = Z.open(b); return D.check(zip).then((res) => { const pic = res.pictures.find((p) => p.state === "none"), tb = res.tables.find((t) => t.needs); return D.apply(zip, [Object.assign({}, pic.fix, { text: "A chart" }), tb.fix, { type: "title", text: "T" }]).then((out) => out.blob.arrayBuffer().then((ab) => D.check(Z.open(ab))).then((after) => ({ kind: res.kind, before: res.findings.filter((f) => f.level === "fix").length, after: after.findings.filter((f) => f.level === "fix").length, done: out.done, alt: after.pictures[0].alt, title: after.title }))); });', [b64]).catch((e) => String(e));
    c.ok(got && got.kind === 'docx' && got.done === 3 && got.after === got.before - 3 && got.alt === 'A chart' && got.title === 'T', 'document checker in Firefox: a Word file is read, three fixes are written into a copy, and the copy checks out', got);
  }

  // ---- 7b. every setting says what it means, and the privacy page ----
  {
    await ff.newTab(base + '/options/options.html');
    c.ok(await ff.until('return document.querySelectorAll("#settings .setting .implication").length >= 25 && !!document.getElementById("paused-list");', [], 15000), 'options page in Firefox: every control carries a note on privacy and security');
    await ff.newTab(base + '/privacy/privacy.html');
    c.ok(await ff.until('return document.querySelectorAll("#settings-table tbody tr").length === 61;', [], 15000), 'privacy page in Firefox: lists every setting');
    const now = await ff.exec('return Array.from(document.querySelectorAll("#now li")).map((li) => li.textContent);');
    c.ok(now.length === 7 && /^AI tools: the connection is off/.test(now[5]) && /^Speech: /.test(now[0]) && /^AI help: /.test(now[1]) && /^Link check: /.test(now[3]), 'privacy page in Firefox: says what can leave this computer right now', now);
  }

  // ---- 8. per-site pause ----
  await store({ pausedSites: ['127.0.0.1'] });
  const quiet = await ff.newTab(web + '/page.html');
  await sleep(1200);
  c.eq(await ff.exec('return !!Array.from(document.documentElement.children).find((e) => e.localName === "div" && /2147483647/.test(e.getAttribute("style") || ""));'), false, 'a paused site gets nothing added to the page');
  await store({ pausedSites: [] });
  await ff.switchTo(quiet);
  await sleep(700);
  await ff.press('h');
  await expectHeard('heading level', 'resuming the site brings the reader back');

  // ---- 9. PDF reader ----
  await ff.newTab(base + '/pdf/viewer.html?file=' + encodeURIComponent(web + '/guide.pdf'));
  const heads = await ff.until('return document.querySelectorAll("#doc h1, #doc h2, #doc h3").length;', [], 60000);
  // the summary fills in page by page; wait for its last lines before reading it
  await ff.until('return /Headings: \\d+/.test(document.getElementById("facts").textContent);', [], 30000);
  const facts = await ff.exec('return document.getElementById("facts").textContent;');
  c.ok(heads > 0, 'the PDF reader turns a tagged PDF into headings and text', facts.slice(0, 200));
  c.ok(/Accessibility tags: yes/.test(facts) && /Headings: 5/.test(facts) && /Tables: 1/.test(facts), 'the PDF reader reports tags, headings and tables', facts.slice(0, 300));
  await settle();
  await ff.press('h');
  await expectHeard('heading level 1 Welcome to the test page', 'the screen reader reads the PDF as a page');
  if (shots) await ff.screenshot(join(shots, 'firefox-pdf.png'));

  // ---- 10. touch controls in the real add-on ----
  await ff.switchTo(site);
  await store({ touchBar: 'on', tapToHear: false });
  await sleep(400);
  const BAR = 'const h = Array.from(window.document.documentElement.children).find((e) => e.localName === "div" && /2147483647/.test(e.getAttribute("style") || "")), r = h && h.openOrClosedShadowRoot, bar = r && r.getElementById("touchbar");';
  const bar = await ff.sys(BAR + ' if (!bar) return null; return { shown: window.getComputedStyle(bar).display, kids: Array.from(bar.children, (k) => { const b = k.getBoundingClientRect(); return { id: k.id, w: Math.round(b.width), h: Math.round(b.height) }; }), bottom: Math.round(bar.getBoundingClientRect().bottom), vh: window.innerHeight };');
  c.ok(!!bar && bar.shown === 'flex' && bar.kids.map((k) => k.id).join(',') === 'prev,next,activate,read,unit,explore,more', 'the touch controls are on the page in the real add-on', bar);
  c.ok(!!bar && bar.kids.every((k) => k.w >= 48 && k.h >= 48) && Math.abs(bar.bottom - bar.vh) <= 1, 'they sit at the bottom edge and every control is at least 48 by 48 pixels', bar);
  await ff.press([KEY.ctrl, KEY.home]);
  await sleep(300);
  const lineBefore = (await viewerLines() || []).slice(-1)[0] || '';
  await ff.sys(BAR + ' bar.querySelector("#next").click(); return true;');
  await sleep(500);
  const lineAfter = (await viewerLines() || []).slice(-1)[0] || '';
  c.ok(!!lineAfter && lineAfter !== lineBefore, 'the Next control moves the reader and the new line is spoken', { lineBefore, lineAfter });
  await store({ touchBar: 'auto' });
  await sleep(300);
  const barGone = await ff.sys(BAR + ' return bar ? window.getComputedStyle(bar).display : "none";');
  c.eq(barGone, 'none', 'on this computer with a mouse the controls go away again when set to automatic');

  // ---- 11. the connection for AI tools: Firefox starts the bridge for this add-on, and a tool has to pass the question window ----
  {
    // Firefox looks for the helper program of an add-on in the home folder of the user.
    const hostDir = join(homedir(), '.mozilla', 'native-messaging-hosts'), hostFile = join(hostDir, HOST_NAME + '.json');
    mkdirSync(hostDir, { recursive: true });
    writeFileSync(hostFile, JSON.stringify(hostManifest('firefox', ADDON_ID, writeLauncher(mkdtempSync(join(tmpdir(), 'anuvak-launch-'))))));
    const client = spawn(process.execPath, [join(root, 'bridge', 'anuvak-bridge.mjs')], { env: process.env, stdio: ['pipe', 'pipe', 'ignore'] });
    try {
      let buf = '';
      const waiting = new Map();
      client.stdout.setEncoding('utf8');
      client.stdout.on('data', (d) => { buf += d; let nl; while ((nl = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, nl); buf = buf.slice(nl + 1); try { const m = JSON.parse(line); const w = waiting.get(m.id); if (w) { waiting.delete(m.id); w(m); } } catch (e) { /* not an answer */ } } });
      let rid = 1;
      const META = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {} };
      const tool = (name, args) => new Promise((res) => { const n = rid++; waiting.set(n, res); client.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method: 'tools/call', params: { name, arguments: args || {}, _meta: META } }) + '\n'); });
      const textOf = (m) => (m.result && m.result.content && m.result.content[0] && m.result.content[0].text) || JSON.stringify(m.error || m);
      const optTab = await ff.newTab(base + '/options/options.html');
      await ff.until('return !!document.getElementById("opt-mcp");', [], 15000);
      c.has(textOf(await tool('anuvak_status')), 'not connected', 'connection for AI tools in Firefox: off until it is switched on');
      await ff.click('#opt-mcp');   // a real click: Firefox gives the permission, which the test settings answer with yes
      const on = await ff.until('return /Connected to the Anuvak bridge, version/.test(document.getElementById("mcp-status").textContent);', [], 15000);
      c.ok(on, 'connection for AI tools in Firefox: after the switch, Firefox starts the bridge and the add-on is connected', await ff.exec('return document.getElementById("mcp-status").textContent;'));
      const webTab = await ff.newTab(web + '/mcp.html');
      await sleep(1500);
      c.has(textOf(await tool('anuvak_status')), 'Anuvak is connected', 'connection for AI tools in Firefox: the AI tool learns that Anuvak is connected');
      const before = await ff.handles();
      const asked = tool('page_text');
      let win = '';
      for (let waited = 0; waited < 15000 && !win; waited += 300) { win = (await ff.handles()).find((h) => !before.includes(h)) || ''; if (!win) await sleep(300); }
      if (STRICT) {
        // In the run with the privacy settings of Tor Browser every window is private, so nothing is ever handed over.
        const answer = await asked;
        c.ok(!win && /private window/.test(textOf(answer)), 'connection for AI tools in Firefox: with every window private, a tool is refused without a question', textOf(answer));
      } else {
        c.ok(!!win, 'connection for AI tools in Firefox: a tool that wants to read a page opens the question window');
        if (win) {
          await ff.switchTo(win);
          await ff.until('return /^Allow an AI tool to read from 127\\.0\\.0\\.1\\?$/.test(document.getElementById("title").textContent);', [], 10000);
          try { await ff.press('1'); } catch (e) { /* the question window closes at the key press, so the release of the key can find it gone */ }
        }
        const answer = textOf(await asked);
        c.ok(/^From the website 127\.0\.0\.1, read by Anuvak/.test(answer) && /Tomatoes need sun and water/.test(answer) && !/HIDDEN-SECRET/.test(answer), 'connection for AI tools in Firefox: after the yes, the text of the page is handed over, marked as content of the website and without hidden parts', answer.slice(0, 300));
        await ff.switchTo(webTab);
      }
      await ff.switchTo(optTab);
      await ff.click('#opt-mcp');
      let gone = false;
      for (let waited = 0; waited < 6000 && !gone; waited += 300) { gone = !existsSync(join(meet, 'bridge.sock')); if (!gone) await sleep(300); }
      c.ok(gone, 'connection for AI tools in Firefox: switched off, the helper program ends and its socket file is gone');
    } finally {
      try { client.stdin.end(); client.kill(); } catch (e) { /* already gone */ }
      try { rmSync(hostFile, { force: true }); } catch (e) { /* left behind, harmless */ }
    }
  }

  if (builtin) {
    const end = await inExt('return browser.runtime.sendMessage({ t: "voiceStats" });');
    c.ok(end.totals.sent > 20 && end.totals.failed === 0 && !end.broken, 'the built-in voice spoke through the whole run without an error', end.totals);
    console.log('Voice: ' + end.totals.sent + ' phrases sent, ' + end.totals.ended + ' ended, ' + end.totals.interrupted + ' interrupted, ' + end.stats.seconds.toFixed(1) + ' s of sound made in ' + Math.round(end.stats.synthMs) + ' ms, ready in ' + end.stats.readyMs + ' ms, output at ' + end.stats.outputRate + ' Hz');
  }
  console.log('Browser: Firefox ' + ff.version + (STRICT ? ' with strict privacy settings' : '') + ', voices of its own: ' + voices + (builtin ? ', built-in voice in use' : ''));
  failed = c.done(NAME);
} catch (e) {
  console.log('FAIL  the Firefox run stopped: ' + String((e && e.message) || e).slice(0, 500));
  c.done(NAME);
} finally {
  await ff.quit();
  server.close();
  aiServer.close();
}
process.exit(failed ? 1 : 0);
