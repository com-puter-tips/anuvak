// A small client for Marionette, the automation protocol built into Firefox (the one geckodriver speaks).
// It lets the tests drive a real Firefox, including moz-extension pages, with nothing extra to install.
import { spawn } from 'node:child_process';
import net from 'node:net';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
export const KEY = { enter: '\uE007', escape: '\uE00C', shift: '\uE008', ctrl: '\uE009', alt: '\uE00A', tab: '\uE004', down: '\uE015', up: '\uE013', insert: '\uE016', home: '\uE011' };

export function firefoxBinary() {
  if (process.env.ANUVAK_FIREFOX) return process.env.ANUVAK_FIREFOX;
  const require = createRequire(import.meta.url);
  let pw;
  try { pw = require('playwright'); } catch (e) { pw = require('/opt/npm-tools/node_modules/playwright'); }
  return pw.firefox.executablePath();
}

export async function startFirefox(prefs) {
  const port = 28300 + Math.floor(Math.random() * 900);
  const profile = mkdtempSync(join(tmpdir(), 'anuvak-firefox-'));
  const all = Object.assign({ 'marionette.port': port, 'browser.shell.checkDefaultBrowser': false, 'browser.aboutwelcome.enabled': false, 'datareporting.policy.dataSubmissionEnabled': false }, prefs || {});
  writeFileSync(join(profile, 'user.js'), Object.keys(all).map((k) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(all[k])});`).join('\n') + '\n');
  const proc = spawn(firefoxBinary(), ['-headless', '-no-remote', '-profile', profile, '-marionette', '-remote-allow-system-access'], { stdio: 'ignore' });
  let sock = null;
  for (let i = 0; i < 120 && !sock; i++) {
    sock = await new Promise((res) => { const s = net.connect(port, '127.0.0.1'); s.once('connect', () => res(s)); s.once('error', () => res(null)); });
    if (!sock) await sleep(250);
  }
  if (!sock) { proc.kill('SIGKILL'); throw new Error('Firefox did not open its automation port'); }
  let buf = Buffer.alloc(0), seq = 0;
  const inbox = [];
  sock.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    for (;;) {
      const at = buf.indexOf(':');
      if (at < 0) break;
      const len = parseInt(buf.subarray(0, at).toString(), 10);
      if (buf.length < at + 1 + len) break;
      inbox.push(JSON.parse(buf.subarray(at + 1, at + 1 + len).toString()));
      buf = buf.subarray(at + 1 + len);
    }
  });
  // Packets are "<length>:[type, id, name, params]"; the answer is [1, id, error, result].
  const cmd = async (name, params, timeout) => {
    const my = ++seq, text = JSON.stringify([0, my, name, params || {}]);
    sock.write(Buffer.byteLength(text) + ':' + text);
    for (let waited = 0; waited < (timeout || 60000); waited += 25) {
      const k = inbox.findIndex((m) => Array.isArray(m) && m[1] === my);
      if (k >= 0) { const m = inbox.splice(k, 1)[0]; if (m[2]) throw new Error(name + ': ' + JSON.stringify(m[2]).slice(0, 400)); return m[3]; }
      await sleep(25);
    }
    throw new Error('no answer to ' + name);
  };
  const session = await cmd('WebDriver:NewSession', {});
  const ff = {
    cmd, version: session.capabilities.browserVersion,
    nav: (url) => cmd('WebDriver:Navigate', { url }),
    // Runs in the page itself, so page and extension globals are visible. A returned promise is awaited.
    exec: async (script, args) => (await cmd('WebDriver:ExecuteScript', { script, args: args || [], sandbox: null })).value,
    // Runs with browser privileges, which can look inside closed shadow roots. window is the page's window.
    sys: async (script, args) => (await cmd('WebDriver:ExecuteScript', { script, args: args || [], sandbox: 'system' })).value,
    handles: () => cmd('WebDriver:GetWindowHandles', {}),
    async until(script, args, timeout) {
      for (let waited = 0; waited < (timeout || 30000); waited += 200) {
        let v = null;
        try { v = await ff.exec(script, args); } catch (e) { v = null; }
        if (v) return v;
        await sleep(200);
      }
      return null;
    },
    async newTab(url) {
      const w = await cmd('WebDriver:NewWindow', { type: 'tab', focus: true });
      await ff.switchTo(w.handle);
      if (url) await ff.nav(url);
      return w.handle;
    },
    current: '',
    async switchTo(handle) { await cmd('WebDriver:SwitchToWindow', { handle, focus: true }); ff.current = handle; },
    // Each argument is one key, or an array of keys held together, for example [KEY.shift, 'j'].
    async press(...keys) {
      const actions = [];
      for (const k of keys) {
        const chord = Array.isArray(k) ? k : [k];
        for (const x of chord) actions.push({ type: 'keyDown', value: x });
        for (const x of chord.slice().reverse()) actions.push({ type: 'keyUp', value: x });
        actions.push({ type: 'pause', duration: 60 });
      }
      await cmd('WebDriver:PerformActions', { actions: [{ type: 'key', id: 'keyboard', actions }] });
      await sleep(150);
    },
    async click(selector) {
      const el = await cmd('WebDriver:FindElement', { using: 'css selector', value: selector });
      await cmd('WebDriver:ElementClick', { id: Object.values(el.value)[0] });
    },
    async screenshot(file) { const r = await cmd('WebDriver:TakeScreenshot', { full: false }); writeFileSync(file, Buffer.from(r.value, 'base64')); },
    async quit() { try { await cmd('Marionette:Quit', {}, 5000); } catch (e) { /* closing anyway */ } await sleep(300); try { proc.kill('SIGKILL'); } catch (e) { /* gone */ } sock.destroy(); }
  };
  return ff;
}
