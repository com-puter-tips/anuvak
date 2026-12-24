// Runs every test suite on both browser engines and prints one table.
//
//   node scripts/test-all.mjs             all suites on Chromium and on Firefox
//   node scripts/test-all.mjs chromium    the Chromium rows only
//   node scripts/test-all.mjs firefox     the Firefox rows only
//   ANUVAK_WEBKIT=/path/to/pw_run.sh node scripts/test-all.mjs webkit     the WebKit rows only (engine of Safari)
//
// Build first (node scripts/build.mjs). Chromium and Firefox come from Playwright:
//   npx playwright install chromium firefox
// Other binaries can be tested with ANUVAK_CHROMIUM=/path/to/chrome and ANUVAK_FIREFOX=/path/to/firefox.
// The table is also written to test/results.json.
import { spawn } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const only = (process.argv[2] || '').toLowerCase();
const FF = { ANUVAK_BROWSER: 'firefox' };
// WebKit is the engine of Safari. Its rows test the engine as Playwright builds it, not Safari itself and not the
// Safari package. They run only when ANUVAK_WEBKIT names that build (pw_run.sh on Linux), so a run without it is unchanged.
const WK = { ANUVAK_BROWSER: 'webkit' };
const rows = [
  ['chromium', 'Screen reader, mocked extension API', 'test/run.mjs', {}],
  ['chromium', 'Page checker, mocked extension API', 'test/audit.mjs', {}],
  ['chromium', 'Build guide checklist', 'test/guide.mjs', {}],
  ['chromium', 'Guards: libraries, permissions, policy, network, disk', 'test/guard.mjs', {}],
  ['chromium', 'Accuracy: W3C tests and the browser tree', 'test/fidelity.mjs', {}],
  ['chromium', 'Touch controls, as a phone', 'test/touch.mjs', {}],
  ['chromium', 'Translation, stand-in translator', 'test/translate.mjs', {}],
  ['chromium', 'AI help, stand-in background', 'test/ai.mjs', {}],
  ['chromium', 'AI help in the real extension, stand-in model and service', 'test/ai-extension.mjs', {}],
  ['chromium', 'PDF reader in the real extension', 'test/pdf.mjs', {}],
  ['chromium', 'Real extension, Chrome package', 'test/extension.mjs', { ANUVAK_PACKAGE: 'chrome' }],
  ['chromium', 'Real extension, Edge package', 'test/extension.mjs', { ANUVAK_PACKAGE: 'edge' }],
  ['chromium', 'Real extension, Opera package', 'test/extension.mjs', { ANUVAK_PACKAGE: 'opera' }],
  ['chromium', 'Built-in voice, Chrome package', 'test/voice.mjs', { ANUVAK_PACKAGE: 'chrome' }],
  ['chromium', 'Built-in voice, Edge package', 'test/voice.mjs', { ANUVAK_PACKAGE: 'edge' }],
  ['chromium', 'Built-in voice, Opera package', 'test/voice.mjs', { ANUVAK_PACKAGE: 'opera' }],
  ['chromium', 'Lean build: without AI help and the built-in voice', 'test/lean.mjs', {}],
  ['chromium', 'Connection for AI tools: bridge, helper program, question window', 'test/mcp.mjs', {}],
  ['chromium', 'Reading view: main text, marks, calm mode, Hindi and Gujarati', 'test/read.mjs', {}],
  ['chromium', 'Reading view in two languages: translated on the device', 'test/read2.mjs', {}],
  ['chromium', 'Dictation and spoken commands: on the device only', 'test/listen.mjs', {}],
  ['chromium', 'Document checker: Word and PowerPoint files, fixes written into a copy', 'test/docs.mjs', {}],
  ['firefox', 'Screen reader, mocked extension API', 'test/run.mjs', FF],
  ['firefox', 'Page checker, mocked extension API', 'test/audit.mjs', FF],
  ['firefox', 'Build guide checklist', 'test/guide.mjs', FF],
  ['firefox', 'Guards: libraries, permissions, policy, network, disk', 'test/guard.mjs', FF],
  ['firefox', 'Touch controls, touch screen', 'test/touch.mjs', FF],
  ['firefox', 'Translation, stand-in translator', 'test/translate.mjs', FF],
  ['firefox', 'AI help, stand-in background', 'test/ai.mjs', FF],
  ['firefox', 'Accuracy: W3C tests', 'test/fidelity.mjs', FF],
  ['firefox', 'Real add-on, Firefox package', 'test/firefox.mjs', {}],
  ['firefox', 'Real add-on, strict privacy settings', 'test/firefox.mjs', { ANUVAK_STRICT: '1' }],
  ['webkit', 'Screen reader, mocked extension API', 'test/run.mjs', WK],
  ['webkit', 'Page checker, mocked extension API', 'test/audit.mjs', WK],
  ['webkit', 'Build guide checklist', 'test/guide.mjs', WK],
  ['webkit', 'Touch controls, touch screen', 'test/touch.mjs', WK],
  ['webkit', 'Translation, stand-in translator', 'test/translate.mjs', WK],
  ['webkit', 'AI help, stand-in background', 'test/ai.mjs', WK],
  ['webkit', 'Accuracy: W3C tests', 'test/fidelity.mjs', WK]
].filter((r) => !only || r[0] === only);

if (!existsSync(join(root, 'dist', 'chrome', 'manifest.json'))) { console.log('Build first: node scripts/build.mjs'); process.exit(1); }

// Say plainly when an engine is not installed, instead of fourteen stack traces.
const { firefoxBinary } = await import('../test/marionette.mjs');
let missing = '';
if (rows.some((r) => r[0] === 'firefox')) {
  let bin = '';
  try { bin = firefoxBinary(); } catch (e) { bin = ''; }
  if (!bin || !existsSync(bin)) missing = 'Firefox was not found' + (bin ? ' at ' + bin : '') + '. Install it with: npx playwright install firefox   or set ANUVAK_FIREFOX to a Firefox binary.';
}
if (missing) {
  console.log(missing);
  if (only === 'firefox') process.exit(1);
  console.log('Running the Chromium rows only. This run does not count as a test of both engines.\n');
  for (let i = rows.length - 1; i >= 0; i--) if (rows[i][0] === 'firefox') rows.splice(i, 1);
}

if (rows.some((r) => r[0] === 'webkit')) {
  const wk = process.env.ANUVAK_WEBKIT || '';
  if (!wk || !existsSync(wk)) {
    if (only === 'webkit') { console.log('WebKit was not found. Install it with: npx playwright install webkit   and set ANUVAK_WEBKIT to the pw_run.sh of that build.'); process.exit(1); }
    for (let i = rows.length - 1; i >= 0; i--) if (rows[i][0] === 'webkit') rows.splice(i, 1);
  }
}

// One suite in its own process. A suite that hangs is stopped together with the browser it started.
const run = (file, env) => new Promise((resolve) => {
  const child = spawn(process.execPath, [join(root, file)], { cwd: root, env: Object.assign({}, process.env, env), detached: true });
  let out = '';
  const take = (chunk) => { out += chunk; };
  child.stdout.on('data', take);
  child.stderr.on('data', take);
  const timer = setTimeout(() => { out += '\nFAIL  stopped after 12 minutes'; try { process.kill(-child.pid, 'SIGKILL'); } catch (e) { /* already gone */ } }, 12 * 60 * 1000);
  child.on('close', (code) => { clearTimeout(timer); resolve({ code, out }); });
});

const versions = {};
const results = [];
let failed = 0, passed = 0;
const started = Date.now();
for (const [engine, name, file, env] of rows) {
  process.stdout.write((engine + '  ' + name + ' ').padEnd(62, '.') + ' ');
  const t0 = Date.now();
  const { code, out } = await run(file, env);
  const sum = [...out.matchAll(/(\d+) passed, (\d+) failed/g)].pop();
  const browser = (out.match(/^Browser: (.*)$/m) || [])[1] || '';
  const version = (browser.match(/(Chromium|Firefox|WebKit) [\d.]+/) || [])[0];
  if (version && (!versions[engine] || !/\.0\.0\.0$/.test(version))) versions[engine] = version;   // extension pages report only the major version
  const ok = sum ? Number(sum[1]) : 0, bad = sum ? Number(sum[2]) : 0;
  const broken = !sum || code !== 0;
  passed += ok;
  failed += bad + (broken && !bad ? 1 : 0);
  results.push({ engine, suite: name, file, passed: ok, failed: bad, completed: !!sum, seconds: Math.round((Date.now() - t0) / 1000) });
  console.log(sum ? String(ok).padStart(4) + ' passed, ' + bad + ' failed' : 'did not finish');
  if (broken) console.log(out.split('\n').filter((l) => /^FAIL| {6}got:|Error|not found|Cannot find/.test(l)).slice(0, 12).map((l) => '    ' + l.slice(0, 300)).join('\n') || '    ' + out.slice(-600));
}
const engines = [...new Set(rows.map((r) => r[0]))].map((e) => versions[e] || e).join(' and ');
console.log('\n' + (failed ? 'FAILED' : 'All passed') + ': ' + passed + ' checks passed, ' + failed + ' failed, on ' + engines + ', in ' + Math.round((Date.now() - started) / 1000) + ' seconds.');
try {
  writeFileSync(join(root, 'test', 'results.json'), JSON.stringify({ date: new Date().toISOString(), browsers: versions, passed, failed, suites: results }, null, 2) + '\n');
} catch (e) { /* the table above is the result */ }
process.exit(failed || missing ? 1 : 0);
