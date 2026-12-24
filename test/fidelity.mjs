// Accuracy checks for the accessibility model.
// Part 1 runs W3C web-platform-tests cases (test/wpt, see test/wpt/README.md): each case states the
// accessible name or role a screen reader should get, and we compare Anuvak's answer with it.
// Part 2 compares Anuvak with the accessibility tree Chromium really builds for the fixtures.
import { chromium, engineName, here, root, contentFiles, makeChecker, launchEngine } from './harness.mjs';
import { readFileSync, writeFileSync, mkdtempSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const verbose = process.argv.includes('--verbose');
const c = makeChecker();
const browser = await launchEngine();
const tmp = mkdtempSync(join(tmpdir(), 'anuvak-fid-'));

async function open(url) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
  await page.addInitScript(() => { window.__anuvakPreset = { autoSayAll: false }; });
  await page.addInitScript({ path: join(here, 'mock-api.js') });
  await page.goto(url);
  for (const f of contentFiles) await page.addScriptTag({ path: join(root, 'src', f) });
  await page.waitForFunction(() => globalThis.__anuvak && globalThis.__anuvak.ready);
  return page;
}
const walk = (dir) => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.html') ? [p] : []; });

// ---- Part 1: W3C cases ----
const norm = (t) => (t || '').replace(/[\s\u00a0]+/g, ' ').trim();
const SYN = { img: 'image' };   // ARIA 1.3 prefers the name image; Anuvak keeps img internally
const wptDir = join(here, 'wpt');
const totals = { name: [0, 0], role: [0, 0] }, misses = [];
let n = 0;
for (const file of walk(wptDir).sort()) {
  // The harness scripts only report results to the WPT runner; the cases themselves are plain markup.
  const html = readFileSync(file, 'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<link\b[^>]*>/gi, '');
  const copy = join(tmp, 'wpt' + (n++) + '.html');
  writeFileSync(copy, html);
  const page = await open(pathToFileURL(copy).href);
  const rows = await page.evaluate(() => {
    const A = globalThis.__anuvak.a11y;
    return Array.from(document.querySelectorAll('[data-expectedlabel],[data-expectedrole],.ex-generic')).map((el) => {
      const row = { test: el.getAttribute('data-testname') || el.outerHTML.slice(0, 90), wantName: el.getAttribute('data-expectedlabel'), wantRole: el.getAttribute('data-expectedrole') || (el.classList.contains('ex-generic') ? 'generic' : null) };
      try { if (row.wantName !== null) row.name = A.name(el); if (row.wantRole !== null) row.role = A.role(el) || 'generic'; } catch (e) { row.err = String(e); }
      return row;
    });
  });
  await page.close();
  for (const r of rows) {
    // Speech does not distinguish kinds of white space, so names are compared after collapsing it.
    if (r.wantName !== null) { totals.name[1]++; if (!r.err && norm(r.name) === norm(r.wantName)) totals.name[0]++; else misses.push([relative(wptDir, file), 'name', r.test, r.wantName, r.err || r.name]); }
    if (r.wantRole !== null) { totals.role[1]++; if (!r.err && (SYN[r.role] || r.role) === r.wantRole) totals.role[0]++;
      else if (!r.err && r.wantRole === 'generic' && r.role === 'presentation') totals.role[0]++; /* no role either way */ else misses.push([relative(wptDir, file), 'role', r.test, r.wantRole, r.err || r.role]); }
  }
}
const pct = (t) => Math.round((1000 * t[0]) / Math.max(1, t[1])) / 10;
console.log(`W3C name cases: ${totals.name[0]} of ${totals.name[1]} (${pct(totals.name)}%)   W3C role cases: ${totals.role[0]} of ${totals.role[1]} (${pct(totals.role)}%)`);
if (verbose) for (const m of misses) console.log('  miss', JSON.stringify(m));

// ---- Part 2: Chromium's own accessibility tree ----
// Roles where a screen reader user hears the role and the name; these are the ones compared.
const SPOKEN = new Set(('link button heading checkbox radio textbox searchbox combobox listbox option image table row cell columnheader rowheader gridcell grid ' +
  'list listitem navigation main banner contentinfo complementary region form search dialog alertdialog tab tablist tabpanel menu menubar menuitem menuitemcheckbox menuitemradio ' +
  'slider spinbutton switch progressbar meter group radiogroup alert status article figure separator tree treeitem treegrid toolbar tooltip log marquee timer note math definition term').split(' '));
// Chromium's internal names for things a screen reader announces the same way.
const CHROME = { splitter: 'separator', image: 'image', img: 'image', Date: 'textbox', DateTime: 'textbox', InputTime: 'textbox', ColorWell: 'button',
  DisclosureTriangle: 'button', DescriptionList: 'list', MathMLMath: 'math' };
const tree = { role: [0, 0], name: [0, 0], extra: [0, 0] }, treeMiss = [];
// The comparison needs Chromium's debugging protocol, so this part is skipped on other engines.
const hasTree = engineName === 'chromium';
const pages = !hasTree ? [] : ['page.html', 'bad.html', 'page2.html'].map((f) => pathToFileURL(join(here, 'fixtures', f)).href)
  .concat(readdirSync(tmp).filter((f) => f.endsWith('.html')).sort().map((f) => pathToFileURL(join(tmp, f)).href));
for (const url of pages) {
  const page = await open(url);
  const ours = await page.evaluate(() => {
    const A = globalThis.__anuvak.a11y, out = [];
    Array.from(document.querySelectorAll('*')).forEach((el, i) => {
      if (el === globalThis.__anuvak.uiHost) return;
      el.setAttribute('data-akx', String(i));
      let role = '', name = '';
      try { role = A.role(el) || 'generic'; name = A.name(el); } catch (e) { role = 'error ' + e; }
      out[i] = { role, name, tag: el.localName, hidden: A.isHidden(el) };
    });
    return out;
  });
  const cdp = await page.context().newCDPSession(page);
  const { root: doc } = await cdp.send('DOM.getDocument', { depth: -1, pierce: false });
  const idOf = new Map();
  (function visit(nd) {
    const at = nd.attributes || [];
    for (let i = 0; i < at.length; i += 2) if (at[i] === 'data-akx') idOf.set(nd.backendNodeId, Number(at[i + 1]));
    (nd.children || []).forEach(visit);
  })(doc);
  await cdp.send('Accessibility.enable');
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  // The other direction: things Anuvak would announce with a role that Chromium does not expose that way.
  const chromeRole = new Map();
  for (const ax of nodes) if (!ax.ignored && ax.role && idOf.has(ax.backendDOMNodeId)) chromeRole.set(idOf.get(ax.backendDOMNodeId), CHROME[ax.role.value] || ax.role.value);
  ours.forEach((mine, i) => {
    if (!mine || mine.hidden) return;
    const got = CHROME[mine.role] || mine.role;
    if (!SPOKEN.has(got)) return;
    tree.extra[1]++;
    if (chromeRole.get(i) === got) tree.extra[0]++; else treeMiss.push([url.split('/').pop(), 'extra', mine.tag, chromeRole.get(i) || 'not exposed', got]);
  });
  for (const ax of nodes) {
    if (ax.ignored || !ax.role || !idOf.has(ax.backendDOMNodeId)) continue;
    const want = CHROME[ax.role.value] || ax.role.value;
    if (!SPOKEN.has(want)) continue;
    const mine = ours[idOf.get(ax.backendDOMNodeId)];
    if (!mine) continue;
    const got = CHROME[mine.role] || mine.role, file = url.split('/').pop();
    tree.role[1]++;
    if (got === want) tree.role[0]++; else { treeMiss.push([file, 'role', mine.tag, want, got]); continue; }
    if (want === 'row') continue;   // Chromium names rows only in some widgets, and Anuvak never speaks a row's name
    const wantName = norm(ax.name && ax.name.value);
    tree.name[1]++;
    if (norm(mine.name) === wantName) tree.name[0]++; else treeMiss.push([file, 'name', mine.tag + ' ' + want, wantName, norm(mine.name)]);
  }
  await page.close();
}
if (hasTree) console.log(`Chromium tree, roles: ${tree.role[0]} of ${tree.role[1]} (${pct(tree.role)}%)   names: ${tree.name[0]} of ${tree.name[1]} (${pct(tree.name)}%)   Anuvak roles also in the tree: ${tree.extra[0]} of ${tree.extra[1]} (${pct(tree.extra)}%)`);
if (verbose) for (const m of treeMiss) console.log('  miss', JSON.stringify(m));

// Floors a little under the measured values, so a change that makes the model less accurate fails the suite.
c.ok(pct(totals.name) >= 98, 'W3C accessible name cases stay at 98% or better', pct(totals.name));
c.ok(pct(totals.role) >= 99.5, 'W3C role cases stay at 99.5% or better', pct(totals.role));
c.ok(misses.every((m) => m[1] !== 'name' || /counter/.test(m[2])), 'the only W3C name cases missed are CSS counters in alternative text', misses.filter((m) => m[1] === 'name').length);
if (hasTree) c.ok(pct(tree.role) >= 98.5, 'roles agree with Chromium for 98.5% or more of announced elements', pct(tree.role));
if (hasTree) c.ok(pct(tree.name) >= 98.5, 'names agree with Chromium for 98.5% or more of announced elements', pct(tree.name));
if (hasTree) c.ok(pct(tree.extra) >= 98.5, 'Anuvak rarely announces a role that Chromium does not expose', pct(tree.extra));

await browser.close();
process.exit(c.done('accuracy on ' + engineName) ? 1 : 0);
