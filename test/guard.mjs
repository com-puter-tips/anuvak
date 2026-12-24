// Guards: checks of the code and of the built packages that need no browser. They fail when something
// that matters for security or privacy changes without anybody deciding it: a bundled library, a
// permission, the content security policy, a new request to the network, a new write to disk.
//
// When a check fails after a change you made on purpose, update the list in this file in the same
// change, so that the reason shows up in review.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { makeChecker, root } from './harness.mjs';
import { compare, bundled } from '../scripts/checksums.mjs';

const c = makeChecker();
const read = (p) => readFileSync(join(root, p), 'utf8');
const walk = (dir) => readdirSync(dir).sort().flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const rel = (p) => relative(root, p).split('\\').join('/');
// Anuvak's own code: every script and page under src, without the bundled libraries.
const own = walk(join(root, 'src')).map(rel).filter((p) => /\.(js|mjs|html)$/.test(p) && !p.startsWith('src/lib/') && p !== 'src/voice/svoxpico.js');
// Comments are left out, so that a word in a comment neither fails a check nor hides a call.
const code = (p) => read(p).replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.replace(/(^|[^:'"`\\])\/\/.*$/, '$1')).join('\n');
// How often a pattern occurs in each of the own files: { file: count }, files with none left out.
const counts = (re) => { const out = {}; for (const p of own) { const n = (code(p).match(re) || []).length; if (n) out[p] = n; } return out; };
const same = (got, want) => JSON.stringify(Object.keys(got).sort().map((k) => [k, got[k]])) === JSON.stringify(Object.keys(want).sort().map((k) => [k, want[k]]));

// ---- 1. bundled libraries ----
{
  const r = compare();
  c.ok(r.changed.length === 0, 'every bundled third-party file has the checksum in test/third-party.json', r.changed);
  c.ok(r.unrecorded.length === 0 && r.missing.length === 0, 'no bundled file is missing from the record and none was added without one', { unrecorded: r.unrecorded, missing: r.missing });
  c.ok(bundled().length === 181 && r.record.groups.every((g) => g.from && g.license && g.compared && Object.keys(g.files).length > 0), 'the record names for each library where it came from, its license and whether it was compared with its source', r.record.groups.map((g) => [g.id, Object.keys(g.files).length]));
}

// ---- 2. the built packages ----
const PACKAGES = ['chrome', 'edge', 'opera', 'firefox', 'safari'];
const built = PACKAGES.every((b) => existsSync(join(root, 'dist', b, 'manifest.json')));
c.ok(built, 'all five packages are built (node scripts/build.mjs)');
if (built) {
  const manifest = (b) => JSON.parse(read('dist/' + b + '/manifest.json'));
  const CSP = "script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
  c.ok(PACKAGES.every((b) => (manifest(b).content_security_policy || {}).extension_pages === CSP), 'every package declares the same content security policy: own scripts only, no plugins, no base address, no forms, no framing', PACKAGES.map((b) => [b, (manifest(b).content_security_policy || {}).extension_pages]));
  c.ok(PACKAGES.every((b) => !/unsafe-eval'|unsafe-inline|https?:|\*/.test(((manifest(b).content_security_policy || {}).extension_pages || 'x').replace("'wasm-unsafe-eval'", ''))), 'no package allows eval, inline scripts or scripts from the network');
  const perms = (b) => [].concat(manifest(b).permissions || []).sort().join(' ') + ' | ' + [].concat(manifest(b).host_permissions || []).sort().join(' ') + ' | ' + [].concat(manifest(b).optional_permissions || [], manifest(b).optional_host_permissions || []).sort().join(' ');
  // nativeMessaging is optional: the browser asks the person when they switch on the connection for AI tools.
  const WANT = { chrome: 'offscreen storage tts | <all_urls> | nativeMessaging', edge: 'offscreen storage tts | <all_urls> | nativeMessaging', opera: 'offscreen storage tts | <all_urls> | nativeMessaging', firefox: 'storage | <all_urls> | nativeMessaging', safari: 'storage | <all_urls> | ' };
  c.ok(PACKAGES.every((b) => perms(b) === WANT[b]), 'the permissions of every package are the ones on the list, no more', PACKAGES.map((b) => [b, perms(b)]));
  c.ok(PACKAGES.every((b) => { const m = manifest(b); return !m.externally_connectable && !m.web_accessible_resources && !m.content_scripts.some((s) => s.world === 'MAIN') && m.manifest_version === 3; }),
    'no package lets websites or other extensions connect, opens a file to websites, or runs a script in the world of the page');
  // Every script that a page of the extension loads is a file of the package.
  const pages = walk(join(root, 'dist', 'chrome')).map(rel).filter((p) => p.endsWith('.html'));
  const remote = pages.flatMap((p) => (read(p).match(/<(script|link|iframe|img|object|embed)\b[^>]*\b(src|href|data)\s*=\s*["']?(https?:|\/\/|data:|javascript:)[^>]*>/gi) || []).map((t) => p + ': ' + t));
  const inline = pages.flatMap((p) => (read(p).match(/<script\b(?![^>]*\bsrc=)[^>]*>|\son[a-z]+\s*=\s*["']/gi) || []).map((t) => p + ': ' + t));
  c.ok(pages.length >= 6 && remote.length === 0 && inline.length === 0, 'no page of the extension loads anything from the network or carries a script in its HTML', { pages: pages.length, remote, inline });
}

// ---- 3. code that can run text as a program, or put text into a page as HTML ----
c.ok(same(counts(/\beval\s*\(|\bnew\s+Function\b|\bdocument\.write(ln)?\s*\(|\.insertAdjacentHTML\s*\(|\bsetTimeout\s*\(\s*['"`]|\bsetInterval\s*\(\s*['"`]/g), {}), 'own code never runs text as a program and never writes HTML text into a page', counts(/\beval\s*\(|\bnew\s+Function\b|\bdocument\.write(ln)?\s*\(|\.insertAdjacentHTML\s*\(|\bsetTimeout\s*\(\s*['"`]|\bsetInterval\s*\(\s*['"`]/g));
c.ok(same(counts(/\.(innerHTML|outerHTML)\s*[+]?=[^=]/g), {}), 'own code never assigns to innerHTML or outerHTML', counts(/\.(innerHTML|outerHTML)\s*[+]?=[^=]/g));
// Reading outerHTML is allowed in two places: the snippet of an element for a report, and the export of a report.
c.ok(same(counts(/\.outerHTML\b/g), { 'src/content/audit.js': 1, 'src/report/report.js': 1 }), 'outerHTML is read in the two known places only', counts(/\.outerHTML\b/g));

// ---- 4. requests to the network ----
// Every place in own code that can make a request. A new one must be added here on purpose.
//   background-ai-cloud.js   AI help with a person's own key: the one request to the chosen service
//   background-tools.js      the link check (one fetch for every method), the name service of the link check when
//                            the person chose one, and the word list of the package itself
//   content/audit.js         robots.txt and llms.txt of the checked site, and the pages of a site scan
//   voice/player.mjs         the voice files of the package itself
const NETWORK = { 'src/background-ai-cloud.js': 1, 'src/background-tools.js': 3, 'src/content/audit.js': 2, 'src/voice/player.mjs': 1 };
c.ok(same(counts(/\bfetch\s*\(/g), NETWORK), 'fetch is called in the known places only', counts(/\bfetch\s*\(/g));
c.ok(same(counts(/\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b|\bsendBeacon\b|\bRTCPeerConnection\b|\bWebTransport\b/g), {}), 'own code uses no other way to reach the network', counts(/\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b|\bsendBeacon\b|\bRTCPeerConnection\b|\bWebTransport\b/g));
c.ok(same(counts(/\bimportScripts\s*\(/g), { 'src/background.js': 2 }) && !/importScripts\s*\([^)]*(https?:|\/\/)/.test(code('src/background.js')), 'the background imports only files of the package', counts(/\bimportScripts\s*\(/g));
// Addresses on the internet that are written into own code: the three AI services and nothing else.
{
  const hosts = new Set();
  for (const p of own) for (const m of code(p).matchAll(/https:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) hosts.add(m[1].toLowerCase());
  // The three AI services, the three name services for the link check with their twins without blocking, and the
  // site that a look-up link in the report opens when the person follows it.
  c.eq(Array.from(hosts).sort().join(' '), 'api.anthropic.com api.openai.com dns.adguard-dns.com dns.quad9.net dns10.quad9.net generativelanguage.googleapis.com security.cloudflare-dns.com unfiltered.adguard-dns.com www.virustotal.com',
    'the only internet addresses written into own code are those of the AI services, the name services and the look-up link');
}

// ---- 5. what is written to disk, and other places that could keep data ----
// storage.local is on disk. Each file that writes there is listed with the number of its calls.
//   background.js       the note that the built-in voice had no sound output
//   content/core.js     AK.saveSetting, the one door for settings
//   content/touch.js    the unit of the touch controls
//   popup/popup.js      switches of the popup and the list of paused sites
//   selftest.js         a test value that is removed again at once
const DISK = { 'src/background.js': 1, 'src/content/core.js': 1, 'src/content/touch.js': 1, 'src/popup/popup.js': 6, 'src/selftest/selftest.js': 1 };
c.ok(same(counts(/\bstorage\.local\.set\s*\(/g), DISK), 'storage on disk is written in the known places only', counts(/\bstorage\.local\.set\s*\(/g));
c.ok(same(counts(/\bstorage\.(sync|managed)\b/g), {}), 'nothing is written to storage that the browser copies to other devices', counts(/\bstorage\.(sync|managed)\b/g));
// indexedDB appears once: the removal of the database that versions 1.10.0 to 1.10.2 could create.
c.ok(same(counts(/\bindexedDB\b/g), { 'src/background-ai-cloud.js': 1 }) && /indexedDB\.deleteDatabase\(/.test(code('src/background-ai-cloud.js')), 'no database is opened: the one use of indexedDB deletes an old one', counts(/\bindexedDB\b/g));
// The page checker counts the cookies and stored items of the checked page. It never writes them and never sends them.
c.ok(same(counts(/\bdocument\.cookie\b/g), { 'src/content/audit.js': 2 }) && !/document\.cookie\s*=[^=]/.test(code('src/content/audit.js')), 'cookies of a page are read in one line, to count them, and never written', counts(/\bdocument\.cookie\b/g));
c.ok(same(counts(/\b(localStorage|sessionStorage)\b/g), { 'src/content/audit.js': 1 }) && !/(localStorage|sessionStorage)\s*(\.setItem|\[)/.test(code('src/content/audit.js')), 'the storage of a page is looked at in one place, to count its items, and never written', counts(/\b(localStorage|sessionStorage)\b/g));
// Every setting that can be stored has a default, so the list of settings is the list of what can be on disk.
{
  const core = code('src/content/core.js');
  const start = core.indexOf('AK.defaults = {'), end = core.indexOf('};', start);
  const names = Array.from(core.slice(start, end).matchAll(/(^|[,{\s])([A-Za-z][A-Za-z0-9]*)\s*:/g)).map((m) => m[2]);
  c.ok(start > 0 && names.length >= 30 && !names.some((n) => /key$|token|secret|password|history|report/i.test(n) && n !== 'customKeys'), 'the list of settings holds no key, token, password, history or report', names.filter((n) => /key$|token|secret|password|history|report/i.test(n)));
}

// ---- 6. every setting says what it means for privacy and security ----
{
  const core = code('src/content/core.js');
  const start = core.indexOf('AK.defaults = {'), end = core.indexOf('};', start);
  const names = Array.from(core.slice(start, end).matchAll(/(^|[,{\s])([A-Za-z][A-Za-z0-9]*)\s*:/g)).map((m) => m[2]);
  globalThis.__anuvakInfo = undefined;
  await import('../src/settings-info.js');
  const info = globalThis.__anuvakInfo || {};
  c.ok(names.length >= 49 && names.every((n) => info[n]) && Object.keys(info).every((n) => names.includes(n)), 'every setting has an entry in src/settings-info.js, and every entry belongs to a setting', { without: names.filter((n) => !info[n]), unknown: Object.keys(info).filter((n) => !names.includes(n)) });
  const poor = Object.keys(info).filter((n) => { const i = info[n]; return !(Array.isArray(i) && i.length === 4 && i[0] && [0, 1, 2].includes(i[1]) && typeof i[2] === 'string' && i[2].length > 8 && /\.$/.test(i[2]) && typeof i[3] === 'string' && i[3].length > 8 && /\.$/.test(i[3])); });
  c.ok(poor.length === 0, 'every entry has a title, a weight, a sentence on privacy and a sentence on security', poor);
  // A setting that lets content leave this device, or that guards money, must be marked: decide with care.
  const mustCare = ['voice', 'networkVoices', 'linkResolver', 'linkResolverUrl', 'mcp', 'ai', 'aiAsk', 'aiAskWhere', 'aiRedact', 'aiFixCode', 'readPictures', 'readListen', 'dictate', 'aiProvider', 'aiEndpoint', 'aiLimitMinute', 'aiLimitSession', 'pausedSites'];
  c.ok(mustCare.every((n) => info[n] && info[n][1] === 2), 'the settings that can let content leave this device are marked: decide with care', mustCare.filter((n) => !info[n] || info[n][1] !== 2));
  c.ok(/settings-info\.js/.test(read('src/options/options.html')) && /settings-info\.js/.test(read('src/privacy/privacy.html')), 'the options page and the privacy page load the entries');
  // Speech recognition: one file makes a recognizer, only one that stays on the device, and nothing is recorded.
  const sr = counts(/\bSpeechRecognition\b/g), L = code('src/dictate/listen.js');
  c.eq(Object.keys(sr).sort().join(' '), 'src/content/dictate.js src/dictate/listen.js', 'the speech recognizer of the browser is named in two files only: the one that listens, and the page part that looks whether it is there');
  c.ok(same(counts(/\bwebkitSpeechRecognition\b/g), {}) && same(counts(/processLocally\s*[:=]\s*false/g), {}), 'the older recognizer, which uses a server, is never named, and recognition on the device is never switched off', [counts(/\bwebkitSpeechRecognition\b/g), counts(/processLocally\s*[:=]\s*false/g)]);
  c.ok(/rec\.processLocally = true;/.test(L) && L.indexOf('rec.processLocally !== true') > 0 && L.indexOf('rec.processLocally !== true') < L.indexOf('rec.start()') && /available\(\{ langs: \[L\.tag\(lang\)\], processLocally: true \}\)/.test(L) && /ev\.isTrusted !== true/.test(L) && (L.match(/new C\(\)/g) || []).length === 1,
    'a recognizer is started only after the browser confirmed recognition on the device and kept the switch, and a language pack is downloaded only from a real click');
  c.ok(same(counts(/\bgetUserMedia\b|\bMediaRecorder\b|\bgetDisplayMedia\b/g), {}), 'own code records nothing: no microphone stream, no recorder, no screen capture', counts(/\bgetUserMedia\b|\bMediaRecorder\b|\bgetDisplayMedia\b/g));
  // The document checker: a file is read and written in its page only, and a picture from it can go to the model of the browser and nowhere else.
  const dz = code('src/docs/zip.js') + code('src/docs/check.js'), dj = code('src/docs/docs.js'), bg = code('src/background-ai.js'), alt = bg.slice(bg.indexOf('const altText ='), bg.indexOf('const describe ='));
  c.ok(!/\b(fetch|chrome|browser|storage|sendMessage|XMLHttpRequest)\b/.test(dz) && !/\b(fetch|storage|sendMessage)\b|AK\.send\(/.test(dj) && (dj.match(/I\.ask\(/g) || []).length === 2 && /I\.ask\(\{ op: 'status' \}\)/.test(dj) && /I\.ask\(\{ op: 'alt'/.test(dj),
    'the document checker reads and writes a file in its own page: nothing of it goes to the background, to storage or to the network, except a picture for a draft that the person asked for');
  c.ok(alt.length > 200 && /if \(st\.ai !== 'device'\) throw fail\(st\.ai === 'key' \? 'deviceonly' : 'off'\)/.test(alt) && /getURL\('docs\/docs\.html'\)/.test(alt) && !/cloud\(|C\.ask|consent\(/.test(alt), 'a draft of a description is made by the model of the browser on the device only, also when a key is set up');
  c.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(dz + dj) && /<!DOCTYPE\|<!ENTITY/.test(code('src/docs/check.js')), 'text from a file is shown as text only, and a part of a file that declares entities is refused');
}

// ---- 7. the bridge for AI tools opens no network port and loads nothing ----
{
  const bridge = readFileSync(join(root, 'bridge', 'anuvak-bridge.mjs'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.replace(/(^|[^:'"`\\])\/\/.*$/, '$1')).join('\n');
  const imports = Array.from(bridge.matchAll(/^import .* from '([^']+)';$/gm)).map((m) => m[1]).sort().join(' ');
  c.eq(imports, 'node:fs node:net node:os node:path node:readline node:url', 'the bridge uses only parts of Node.js itself, and none that speaks HTTP or TLS');
  const listens = Array.from(bridge.matchAll(/\.listen\(([^,)]*)/g)).map((m) => m[1].trim());
  c.ok(listens.length === 1 && listens[0] === 'at' && /const at = meetingPoint\(\);/.test(bridge) && !/\b(fetch|eval|child_process|execSync|spawn)\b/.test(bridge), 'the bridge listens in one place only, the socket file of this user, and runs no other program', listens);
  c.ok(!/https?:\/\//.test(bridge), 'no internet address is written into the bridge');
  // Where the browsers look for the file of the helper program, and where the two copies of the bridge can meet.
  const B = await import('../bridge/anuvak-bridge.mjs');
  c.eq(B.manifestDir('darwin', 'firefox', '/Users/x'), '/Users/x/Library/Application Support/Mozilla/NativeMessagingHosts', 'on a Mac the file for Firefox goes where Firefox looks for it');
  c.eq([B.manifestDir('linux', 'firefox', '/home/x'), B.manifestDir('linux', 'chrome', '/home/x'), B.manifestDir('darwin', 'chrome', '/Users/x'), B.manifestDir('win32', 'chrome', 'C:/x')].join(' | '),
    '/home/x/.mozilla/native-messaging-hosts | /home/x/.config/google-chrome/NativeMessagingHosts | /Users/x/Library/Application Support/Google/Chrome/NativeMessagingHosts | ',
    'on Linux Firefox has its own folder name, Chrome its own on each system, and on Windows nothing is written');
  c.eq(JSON.stringify([B.meetingDirs({}, 'linux', 7, '/home/x'), B.meetingDirs({ XDG_RUNTIME_DIR: '/run/user/7' }, 'linux', 7, '/home/x'), B.meetingDirs({}, 'darwin', 501, '/Users/x'), B.meetingDirs({ ANUVAK_BRIDGE_DIR: '/t' }, 'linux', 7, '/home/x')]),
    JSON.stringify([['/run/user/7/anuvak', '/home/x/.anuvak'], ['/run/user/7/anuvak', '/home/x/.anuvak'], ['/Users/x/.anuvak'], ['/t']]),
    'the copy for the AI tool looks in every place where the copy of the browser can be, also when the two were started with different environments');
  c.ok(/const ownedDir = [\s\S]{0,200}st\.uid === process\.getuid\(\) && !\(st\.mode & 0o077\)/.test(bridge) && /meetingDirs\(\)\.filter\(ownedDir\)/.test(bridge), 'the copy for the AI tool connects only inside a folder that belongs to this user and is closed to others');
}

process.exit(c.done('guards') ? 1 : 0);
