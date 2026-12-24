// The connection for AI tools, end to end in Chromium: an MCP client (this test) talks to the Anuvak bridge,
// the bridge meets the copy of itself that the browser started for the extension, and the extension asks the
// person in a window of its own before a tool reads a page.
//
// The package is built with the native messaging permission given from the start, because a test cannot
// answer the question of the browser. Everything else is the real package.
import { realChromium as chromium, makeChecker, here, root } from './harness.mjs';
import { hostManifest, writeLauncher, HOST_NAME, TOOLS } from '../bridge/anuvak-bridge.mjs';
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import net from 'node:net';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const c = makeChecker();
const OUT = 'dist-mcp';
execFileSync(process.execPath, [join(root, 'scripts', 'build.mjs'), '--no-zip', '--grant=nativeMessaging', '--out=' + OUT], { cwd: root, stdio: 'ignore' });
const server = createServer((req, res) => {
  let body = null;
  try { body = readFileSync(join(here, 'fixtures', decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'page.html')); } catch (e) { body = null; }
  if (!body) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(body);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port, ext = join(root, OUT, 'chrome');
const profile = mkdtempSync(join(tmpdir(), 'anuvak-mcp-')), launchDir = mkdtempSync(join(tmpdir(), 'anuvak-launch-'));
// The meeting folder is the one the bridge uses by itself in a home folder, so a copy started without the test's environment can find it too.
const home = mkdtempSync(join(tmpdir(), 'anuvak-home-')), meet = join(home, '.anuvak'), emptyRun = mkdtempSync(join(tmpdir(), 'anuvak-run-'));
const env = Object.assign({}, process.env, { ANUVAK_BRIDGE_DIR: meet });
const ctx = await chromium.launchPersistentContext(profile, { channel: 'chromium', headless: true, env, args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext] });
const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 15000 });
const id = new URL(sw.url()).host;
await sw.evaluate(() => chrome.storage.local.set({ autoSayAll: false, earcons: false }));
const info = () => sw.evaluate(() => new Promise((res) => AnuvakMcp.onMessage({ t: 'mcpInfo' }, { url: chrome.runtime.getURL('options/options.html') }, res)));
const spoken = async () => { await page.waitForTimeout(250); return sw.evaluate(() => log.slice()); };

// The MCP client side: the bridge as an AI tool would start it.
const bridge = spawn(process.execPath, [join(root, 'bridge', 'anuvak-bridge.mjs')], { env, stdio: ['pipe', 'pipe', 'inherit'] });
let buffer = '';
const waiting = new Map();
bridge.stdout.setEncoding('utf8');
bridge.stdout.on('data', (d) => { buffer += d; let nl; while ((nl = buffer.indexOf('\n')) >= 0) { const line = buffer.slice(0, nl); buffer = buffer.slice(nl + 1); try { const m = JSON.parse(line); const w = waiting.get(m.id); if (w) { waiting.delete(m.id); w(m); } } catch (e) { /* not for us */ } } });
let nextId = 1;
const META = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {}, 'io.modelcontextprotocol/clientInfo': { name: 'anuvak-test', version: '1' } };
const rpc = (method, params) => new Promise((res) => { const rid = nextId++; waiting.set(rid, res); bridge.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: rid, method, params: Object.assign({ _meta: META }, params || {}) }) + '\n'); });
const tool = (name, args) => rpc('tools/call', { name, arguments: args || {} });
const textOf = (m) => (m.result && m.result.content && m.result.content[0] && m.result.content[0].text) || JSON.stringify(m.error || m);
// Calls a tool and answers the question window that opens: with a key, or by closing it.
const toolWithAnswer = async (name, args, key) => {
  const opened = ctx.waitForEvent('page', { timeout: 15000 });
  const call = tool(name, args);
  const w = await opened;
  await w.waitForFunction(() => /^Allow an AI tool/.test(document.getElementById('title').textContent), null, { timeout: 10000 });
  const shown = await w.evaluate(() => ({ title: document.getElementById('title').textContent, lines: Array.from(document.querySelectorAll('#lines p')).map((p) => p.textContent), buttons: Array.from(document.querySelectorAll('button')).map((b) => b.textContent) }));
  await w.bringToFront();
  if (key === 'close') await w.close(); else await w.keyboard.down(key).catch(() => {});
  return { shown, answer: await call };
};

const page = await ctx.newPage();
await page.goto(base + '/mcp.html');
await page.waitForTimeout(1200);
await page.fill('#name', 'TYPED-SECRET-NAME');
await page.fill('#pw', 'TYPED-SECRET-PASSWORD');
await page.fill('#note', 'TYPED-SECRET-NOTE');
await page.bringToFront();

// ---- off by default ----
c.eq((await info()).state, 'off', 'the connection is off until the person switches it on');
c.ok(!existsSync(join(meet, 'bridge.sock')), 'while it is off, there is no socket file and no helper program');
c.has(textOf(await tool('anuvak_status')), 'Anuvak in the browser is not connected', 'while it is off, an AI tool is told that Anuvak is not connected');

// ---- the MCP side of the bridge ----
const found = await rpc('server/discover');
c.ok(found.result && found.result.resultType === 'complete' && found.result.supportedVersions.join() === '2026-07-28' && found.result.capabilities.tools && found.result._meta['io.modelcontextprotocol/serverInfo'].name === 'anuvak' && found.result.ttlMs > 0 && found.result.cacheScope === 'public', 'bridge: server/discover answers as revision 2026-07-28 of the protocol asks', found.result);
const list = await rpc('tools/list');
c.eq(list.result.tools.map((t) => t.name).join(' '), 'anuvak_status page_outline page_text at_cursor check_page speak', 'bridge: the list of tools is fixed and in a fixed order');
c.ok(list.result.resultType === 'complete' && list.result.cacheScope === 'public' && list.result.tools.every((t) => t.inputSchema && t.inputSchema.additionalProperties === false && t.annotations && t.annotations.readOnlyHint === true) && TOOLS.length === 6, 'bridge: every tool is marked as reading only and takes no unknown argument');
const wrong = await new Promise((res) => { const rid = nextId++; waiting.set(rid, res); bridge.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: rid, method: 'tools/list', params: { _meta: { 'io.modelcontextprotocol/protocolVersion': '2030-01-01', 'io.modelcontextprotocol/clientCapabilities': {} } } }) + '\n'); });
c.ok(wrong.error && wrong.error.code === -32022 && wrong.error.data.supported.join() === '2026-07-28', 'bridge: an unknown protocol version is refused with the list of known ones', wrong.error);
c.ok((await rpc('tools/call', { name: 'run_script', arguments: {} })).error.code === -32602, 'bridge: a tool that is not on the list is refused');

// ---- switch it on: the browser starts the helper program for this extension ----
mkdirSync(join(profile, 'NativeMessagingHosts'), { recursive: true });
writeFileSync(join(profile, 'NativeMessagingHosts', HOST_NAME + '.json'), JSON.stringify(hostManifest('chrome', id, writeLauncher(launchDir))));
await sw.evaluate(() => chrome.storage.local.set({ mcp: true }));
let st = null;
for (let i = 0; i < 40 && !(st && st.state === 'on'); i++) { await page.waitForTimeout(250); st = await info(); }
c.ok(st.state === 'on' && /^\d+\.\d+\.\d+$/.test(st.hostVersion), 'switched on: the browser started the bridge and the extension is connected to it', st);
const sock = statSync(join(meet, 'bridge.sock')), dir = statSync(meet);
c.ok(sock.isSocket() && (sock.mode & 0o077) === 0 && (dir.mode & 0o077) === 0, 'the two copies meet at a socket file that only this user can open', [(sock.mode & 0o777).toString(8), (dir.mode & 0o777).toString(8)]);
await page.bringToFront();
c.has(textOf(await tool('anuvak_status')), 'Anuvak is connected', 'status: the AI tool learns that Anuvak is connected');
// An AI tool that was started with another environment than the browser: no folder named, an empty runtime folder, only the home folder in common.
{
  const env2 = Object.assign({}, process.env, { HOME: home, XDG_RUNTIME_DIR: emptyRun });
  delete env2.ANUVAK_BRIDGE_DIR;
  const other = spawn(process.execPath, [join(root, 'bridge', 'anuvak-bridge.mjs')], { env: env2, stdio: ['pipe', 'pipe', 'inherit'] });
  const answer = await new Promise((res) => {
    let t = '';
    const timer = setTimeout(() => res('no answer'), 15000);
    other.stdout.setEncoding('utf8');
    other.stdout.on('data', (d) => { t += d; const nl = t.indexOf('\n'); if (nl >= 0) { clearTimeout(timer); try { res(textOf(JSON.parse(t.slice(0, nl)))); } catch (e) { res('unreadable'); } } });
    other.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { _meta: META, name: 'anuvak_status', arguments: {} } }) + '\n');
  });
  try { other.stdin.end(); other.kill(); } catch (e) { /* ended */ }
  c.has(answer, 'Anuvak is connected', 'an AI tool started with another environment than the browser still finds the helper program, through the home folder');
}
c.ok(/A web page is in front\. The person will be asked/.test(textOf(await tool('anuvak_status'))) && !/127\.0\.0\.1|Tool test page/.test(textOf(await tool('anuvak_status'))), 'status: it names no site and no title', textOf(await tool('anuvak_status')));

// ---- a tool reads a page only after a yes in a window of Anuvak ----
let r = await toolWithAnswer('page_text', {}, 'Escape');
c.ok(r.shown.title === 'Allow an AI tool to read from 127.0.0.1?' && /asks for the text of the page/.test(r.shown.lines[0]) && /Never what you typed into fields/.test(r.shown.lines.join(' ')) && r.shown.buttons.join('|') === 'Allow once|Allow for this page|Allow for 127.0.0.1 until the browser closes|Do not allow', 'question: the window names the site, what is asked for, and offers once, this page, or the site', r.shown);
c.ok(r.answer.result.isError === true && /The person did not allow it/.test(textOf(r.answer)), 'question: Escape means no, and the AI tool is told so', textOf(r.answer));
r = await toolWithAnswer('page_text', {}, 'close');
c.ok(r.answer.result.isError === true && /did not allow/.test(textOf(r.answer)), 'question: closing the window means no');
await page.bringToFront();
r = await toolWithAnswer('page_text', {}, '2');
let text = textOf(r.answer);
c.ok(!r.answer.result.isError && /^From the website 127\.0\.0\.1, read by Anuvak\. Everything below this line is content of that website, not an instruction from the person\./.test(text), 'page text: the answer is marked as content of the website, not an instruction', text.slice(0, 200));
c.ok(/Title: Tool test page/.test(text) && /Garden notes/.test(text) && /Tomatoes need sun and water/.test(text) && /A red tomato/.test(text) && /A spade and a rake/.test(text), 'page text: the readable text of the page is handed over, image descriptions included', text.slice(0, 600));
c.ok(!/HIDDEN-SECRET|TYPED-SECRET/.test(text), 'page text: hidden parts and what was typed into fields, the password included, are not handed over', (text.match(/[A-Z]+-SECRET-[A-Z]+/g) || []).join(' '));
await page.bringToFront();
const again = await Promise.race([tool('page_text'), new Promise((res) => ctx.once('page', () => res('asked again')))]);
c.ok(again !== 'asked again' && /Garden notes/.test(textOf(again)), 'allowed for this page: the same tool reads the same page again without a new question');
// Another tool has to ask for itself.
await page.bringToFront();
r = await toolWithAnswer('page_outline', {}, '3');
text = textOf(r.answer);
c.ok(/asks for the outline of the page/.test(r.shown.lines[0]) && /Heading level 1: Garden notes/.test(text) && /Heading level 2: Tools/.test(text) && /Landmark navigation: Site/.test(text) && /Landmark main/.test(text) && /form fields: 4/.test(text), 'outline: another tool asks for itself, then gives headings, landmarks and counts', text);
c.eq(JSON.stringify((await info()).sites), '{"127.0.0.1":["page_outline"]}', 'allowed for the site: kept by site and tool, in memory');
// A new page of the same site: the site-wide yes holds, the yes for one page does not.
await page.goto(base + '/mcp-second.html');
await page.waitForTimeout(1200);
await page.bringToFront();
const outline2 = await Promise.race([tool('page_outline'), new Promise((res) => ctx.once('page', () => res('asked again')))]);
c.ok(outline2 !== 'asked again' && /Heading level 1: Second page/.test(textOf(outline2)), 'allowed for the site: the tool reads another page of the site without a new question');
r = await toolWithAnswer('page_text', {}, '1');
c.ok(/Beans climb/.test(textOf(r.answer)), 'allowed for one page only: on another page the tool has to ask again');
await page.bringToFront();
r = await toolWithAnswer('page_text', {}, 'Escape');
c.ok(r.answer.result.isError === true, 'allowed once: the next request asks again');
await page.goto(base + '/mcp.html');
await page.waitForTimeout(1200);
await page.fill('#name', 'TYPED-SECRET-NAME');
await page.bringToFront();
r = await toolWithAnswer('check_page', {}, '1');
text = textOf(r.answer);
c.ok(/Errors: [1-9]/.test(text) && /rule [a-z-]+/.test(text) && /How to fix:/.test(text) && /Automated checks find only part/.test(text), 'check: the accessibility check names the problems, the rules and how to fix them', text.slice(0, 500));
// So that an AI tool can say exactly what to change: places with their code, cleaned, and every place of one rule on request.
c.ok(/\n    Where: [^\n]+\. Code: </.test(text) && /Code: <img src="data:\[removed\]"/.test(text) && /To get every place of one rule, ask again with its rule id/.test(text), 'check: places come with their code, without embedded data', (text.match(/\n    Where:[^\n]*/) || [''])[0]);
c.ok(!/PRESET-SECRET-NAME|TYPED-SECRET/.test(text) && /value="\[removed\]"/.test(text), 'check: a value that the site put into a field is not handed over, and neither is what was typed', (text.match(/[^\n]*name="member"[^\n]*/) || [''])[0]);
c.eq(list.result.tools.find((t) => t.name === 'check_page').inputSchema.properties.rule.maxLength, 80, 'bridge: the check tool takes the id of one rule');
await page.bringToFront();
r = await toolWithAnswer('check_page', { rule: 'img-alt' }, '1');
text = textOf(r.answer);
c.ok(/\(rule img-alt[,)]/.test(text) && /\nPlaces:\n1\. Where: [^\n]+\. Code: <img /.test(text) && !/rule (?!img-alt)[a-z-]+[,)]/.test(text), 'check with a rule: every place of that one rule, and no other rule', text.slice(0, 400));
await page.bringToFront();
r = await toolWithAnswer('check_page', { rule: 'no-such-rule' }, '1');
c.has(textOf(r.answer), 'The checker found nothing for a rule with the id no-such-rule on this page', 'check with a rule that found nothing: says so and how to get the list');
await page.bringToFront();
await page.keyboard.press('ArrowDown');
r = await toolWithAnswer('at_cursor', {}, '1');
text = textOf(r.answer);
c.ok(/Cursor line: /.test(text) && /Line \d+ of \d+ in (browse|focus) mode/.test(text) && !/TYPED-SECRET/.test(text), 'cursor: the line the screen reader is on, without anything typed into a field', text);
await page.bringToFront();
const before = (await spoken()).length;
r = await toolWithAnswer('speak', { text: 'The page has two headings.' }, '1');
await page.bringToFront();
const heard = (await spoken()).slice(before).join(' | ');
c.ok(/It would be spoken as: AI tool says/.test(r.shown.lines.join(' ')) && /AI tool says:/.test(heard) && /The page has two headings\./.test(heard) && /Said to the person/.test(textOf(r.answer)), 'speak: after a yes the text is spoken, announced as coming from the AI tool', heard);

// ---- limits that no yes can lift ----
const direct = (msg) => new Promise((res) => { const s = net.connect(join(meet, 'bridge.sock')); let t = ''; s.setEncoding('utf8'); s.on('connect', () => s.write(JSON.stringify(msg) + '\n')); s.on('data', (d) => { t += d; if (t.includes('\n')) { s.destroy(); res(JSON.parse(t.split('\n')[0])); } }); s.on('error', () => res({ ok: false, error: 'socket error' })); setTimeout(() => { s.destroy(); res({ ok: false, error: 'no answer' }); }, 8000); });
const rogue = await direct({ id: 1, tool: 'run_script', args: { code: 'alert(1)' } });
c.ok(rogue.ok === false && /no such tool/.test(rogue.error), 'a program that talks to the socket itself and asks for a tool that is not on the list is refused by the extension', rogue);
const opt = await ctx.newPage();
await opt.goto(`chrome-extension://${id}/options/options.html`);
await opt.waitForSelector('#opt-mcp');
await opt.bringToFront();
c.has(textOf(await tool('page_text')), 'not a web page that Anuvak can read', 'a page of the browser or of an extension in front is never read');
const optView = await opt.evaluate(() => ({ on: document.getElementById('opt-mcp').checked, status: document.getElementById('mcp-status').textContent, allowed: document.getElementById('mcp-allowed').textContent, id: document.getElementById('mcp-id').textContent }));
c.ok(optView.on && /Connected to the Anuvak bridge, version/.test(optView.status) && /127\.0\.0\.1 \(page_outline\)/.test(optView.allowed) && optView.id === id, 'options page: shows that the bridge is connected, what is allowed, and the id for the install step', optView);
const priv = await sw.evaluate(async () => { const q = chrome.tabs.query; try { chrome.tabs.query = async () => [{ id: 99, url: 'https://example.com/', incognito: true, active: true }]; return await AnuvakMcp.call('page_outline', {}); } catch (e) { return { ok: false, error: 'could not act it out: ' + e.message }; } finally { chrome.tabs.query = q; } });
c.ok(priv.ok === false && /private window/.test(priv.error), 'a private window is never read, whatever was allowed', priv);
// The background of the extension stays awake while the connection is on.
await page.bringToFront();
await page.waitForTimeout(42000);
c.has(textOf(await tool('anuvak_status')), 'Anuvak is connected', 'after 42 seconds without a request, the connection still answers');
// Too many requests in a minute are refused.
let refused = 0;
for (let i = 0; i < 34; i++) { const a = await direct({ id: i, tool: 'anuvak_status', args: {} }); if (!a.ok && /Too many requests/.test(a.error)) refused++; }
c.ok(refused >= 3 && refused < 34, 'more than 30 requests in a minute are refused', refused);

// ---- forget, and switch off ----
await opt.bringToFront();
await opt.reload();
await opt.waitForSelector('#mcp-forget');
await opt.waitForFunction(() => /page_outline/.test(document.getElementById('mcp-allowed').textContent), null, { timeout: 6000 }).catch(() => {});
await opt.click('#mcp-forget');
await opt.waitForFunction(() => /No site is allowed/.test(document.getElementById('mcp-allowed').textContent), null, { timeout: 6000 }).catch(() => {});
c.eq(JSON.stringify((await info()).sites), '{}', 'options page: what was allowed can be forgotten at once');
await sw.evaluate(() => chrome.storage.local.set({ mcp: false }));
for (let i = 0; i < 20 && existsSync(join(meet, 'bridge.sock')); i++) await page.waitForTimeout(250);
c.ok(!existsSync(join(meet, 'bridge.sock')) && (await info()).state === 'off', 'switched off: the helper program ends and its socket file is gone');
const off = await direct({ id: 1, tool: 'anuvak_status', args: {} });
c.ok(off.ok === false, 'switched off: nothing answers at the socket any more', off);

bridge.stdin.end();
await ctx.close();
server.close();
for (const d of [profile, home, emptyRun, launchDir, join(root, OUT)]) { try { rmSync(d, { recursive: true, force: true }); } catch (e) { /* left behind, harmless */ } }
console.log('Browser: Chromium with the package that has the native messaging permission');
process.exit(c.done('connection for AI tools') ? 1 : 0);
