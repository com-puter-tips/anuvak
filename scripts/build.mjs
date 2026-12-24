// Builds dist/chrome, dist/edge, dist/opera, dist/firefox and dist/safari from src/, each with its own manifest, plus zip packages.
// Usage: node scripts/build.mjs [--no-zip] [--without=ai-key,ai,voice,mcp] [--out=folder]
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
let dist = join(root, 'dist');
const base = JSON.parse(readFileSync(join(src, 'manifest.base.json'), 'utf8'));
// Firefox loads the helper files from the manifest, before background.js. The other browsers import them from background.js.
const bgFiles = ['background-tools.js', 'background-ai.js', 'background-ai-cloud.js', 'background-mcp.js'].filter((f) => existsSync(join(src, f))).concat(['background.js']);

// The content security policy of the extension's own pages and of its background.
// Scripts: only files of the package. The built-in voice is WebAssembly, and extension pages may only compile it
// when the policy allows it. No plugins, no base address that a stray tag could change, no form that sends
// anything anywhere, and no page that puts a page of Anuvak into a frame.
const CSP = { extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" };
// Chrome, Edge, Brave, Opera: service worker, the built-in text to speech API, and an offscreen document
// in which the built-in voice plays (a service worker cannot make sound).
// nativeMessaging is optional: the browser asks the person when they switch on the connection for AI tools.
const chromium = (m) => ({ ...m, permissions: [...m.permissions, 'tts', 'offscreen'], optional_permissions: ['nativeMessaging'], background: { service_worker: 'background.js' }, minimum_chrome_version: '116', content_security_policy: CSP });
const targets = {
  chrome: chromium,
  // Edge and Opera are Chromium browsers and take the same package as Chrome. They get their own folders and zips for their stores.
  edge: chromium,
  opera: chromium,
  // Firefox: event page background and the add-on id and data declaration that addons.mozilla.org requires.
  // Nothing is sent by default (required: none). AI help with a person's own key sends the content they ask about
  // to the service they chose, so that kind of data is declared as optional and Firefox asks the person first.
  firefox: (m) => ({
    ...m,
    background: { scripts: bgFiles },
    optional_permissions: ['nativeMessaging'],
    content_security_policy: CSP,
    browser_specific_settings: {
      gecko: { id: 'anuvak-screen-reader@anuvak.invalid', strict_min_version: '128.0', data_collection_permissions: { required: ['none'], optional: ['websiteContent'] } },
      // Marks the add-on as made for Firefox for Android too, so addons.mozilla.org offers it on phones and tablets.
      gecko_android: { strict_min_version: '128.0' }
    }
  }),
  // Safari: same code, service worker background. Wrap it with scripts/safari.sh on a Mac.
  safari: (m) => ({ ...m, background: { service_worker: 'background.js' }, content_security_policy: CSP })
};

// Modules that can be left out of a build:  node scripts/build.mjs --without=ai-key,voice
//   ai-key   AI help with a person's own key. Without it, no file of the package can send page content to an AI service.
//   ai       all of AI help, also the part that works on this computer.
//   voice    the built-in voice. The browser's own voices still speak.
//   mcp      the connection for AI tools. Without it, the package does not ask for the native messaging permission.
// --out=folder builds into another folder than dist, so that a lean build does not replace the full one.
const MODULES = {
  'ai-key': [/^background-ai-cloud\.js$/],
  ai: [/^background-ai-cloud\.js$/, /^background-ai\.js$/, /^content[\\/]ai\.js$/],
  voice: [/^voice([\\/]|$)/],
  mcp: [/^background-mcp\.js$/, /^content[\\/]mcp\.js$/]
};
const arg = (name) => { const a = process.argv.find((x) => x.startsWith('--' + name + '=')); return a ? a.slice(name.length + 3) : ''; };
const without = arg('without').split(',').map((x) => x.trim()).filter(Boolean);
for (const m of without) if (!MODULES[m]) { console.error('Unknown module: ' + m + '. Known: ' + Object.keys(MODULES).join(', ')); process.exit(1); }
const leftOut = (rel) => without.some((m) => MODULES[m].some((re) => re.test(rel)));
if (arg('out')) dist = join(root, arg('out'));
// A build without a module also leaves it out of the lists in the manifest.
const trim = (m) => {
  if (m.content_scripts) for (const cs of m.content_scripts) cs.js = (cs.js || []).filter((f) => !leftOut(f.split('/').join(sep)) && !leftOut(f));
  if (m.background && m.background.scripts) m.background.scripts = m.background.scripts.filter((f) => !leftOut(f));
  if (without.includes('voice') && m.permissions) m.permissions = m.permissions.filter((p) => p !== 'offscreen');
  if (without.includes('mcp')) delete m.optional_permissions;
  // For the tests only: a permission that the browser would ask the person about is given from the start.
  for (const g of arg('grant').split(',').filter(Boolean)) { if ((m.optional_permissions || []).includes(g)) { m.optional_permissions = m.optional_permissions.filter((p) => p !== g); if (!m.optional_permissions.length) delete m.optional_permissions; m.permissions = [...(m.permissions || []), g]; } }
  return m;
};
// Some synced or sandboxed folders refuse deletes; in that case files are simply overwritten.
try { rmSync(dist, { recursive: true, force: true }); } catch (e) { console.warn('could not clear dist, overwriting in place'); }
for (const [name, make] of Object.entries(targets)) {
  const out = join(dist, name);
  mkdirSync(out, { recursive: true });
  // The built-in voice is not wired up for Safari, so its files stay out of that package.
  const skipVoice = name === 'safari';
  cpSync(src, out, { recursive: true, filter: (p) => !p.endsWith('manifest.base.json') && !p.endsWith('.DS_Store') && !(skipVoice && /[\\/]voice([\\/]|$)/.test(p)) && !leftOut(relative(src, p)) });
  writeFileSync(join(out, 'manifest.json'), JSON.stringify(trim(make(structuredClone(base))), null, 2) + '\n');
  // Pages of the extension do not ask for a script that was left out.
  if (without.length) {
    const pages = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? pages(join(dir, e.name)) : e.name.endsWith('.html') ? [join(dir, e.name)] : []));
    for (const page of pages(out)) {
      const html = readFileSync(page, 'utf8');
      const lean = html.replace(/[ \t]*<script src="([^"]+)"><\/script>\r?\n?/g, (tag, ref) => (leftOut(relative(out, join(dirname(page), ref))) ? '' : tag));
      if (lean !== html) writeFileSync(page, lean);
    }
  }
  if (!process.argv.includes('--no-zip')) {
    try {
      execFileSync('zip', ['-qr', join(dist, `anuvak-${name}.zip`), '.'], { cwd: out });
    } catch (e) {
      console.warn(`zip not available, skipped the ${name} package (the folder dist/${name} is still ready to load)`);
    }
  }
  console.log(`built ${relative(root, out).split(sep).join('/')}` + (without.length ? ' without ' + without.join(', ') : ''));
}
