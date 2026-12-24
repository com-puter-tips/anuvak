// Hearing a page in a chosen speech language. The translator of the browser is replaced by a stand-in that
// marks what it was asked to do: "Hello" from English to Spanish comes back as "[en>es] Hello". The real
// translator of Chrome needs language packs from the network, which the test machine does not have.
import { openFixture, makeChecker, launchEngine } from './harness.mjs';

const browser = await launchEngine();
const c = makeChecker();

const VOICES = [{ name: 'English', lang: 'en-US' }, { name: 'Spanish', lang: 'es-ES' }, { name: 'Hindi', lang: 'hi-IN' }, { name: 'French', lang: 'fr-FR' }];
// Runs in the page before Anuvak. opts: state (availability by pair), noTranslator, detect (language code or ''),
// gesture (false: as if no key was pressed yet; the test tool itself counts as a key press, so the page is told),
// createDelay (milliseconds that making a translator takes, as when a translation pack is fetched), hang (the
// browser never answers, as seen in a Chromium build without the parts that Chrome adds).
const standIn = (opts) => {
  window.__anuvakVoices = opts.voices;
  window.__trLog = [];
  window.__trState = Object.assign({}, opts.state || {});
  window.__trDelay = 0;
  window.__trFail = false;
  if (opts.detect) window.__anuvakDetect = () => ({ isReliable: true, languages: [{ language: opts.detect, percentage: 97 }] });
  window.__gesture = opts.gesture !== false;
  try { Object.defineProperty(navigator, 'userActivation', { configurable: true, get: () => ({ isActive: !!window.__gesture, hasBeenActive: true }) }); } catch (e) { /* stays real */ }
  if (opts.noTranslator) { window.Translator = undefined; return; }
  const active = () => !!window.__gesture;
  window.Translator = {
    availability: (o) => (opts.hang ? new Promise(() => {}) : Promise.resolve(window.__trState[o.sourceLanguage + '>' + o.targetLanguage] || 'available')),
    create: async (o) => {
      const key = o.sourceLanguage + '>' + o.targetLanguage, state = window.__trState[key] || 'available';
      window.__trLog.push({ op: 'create', key, active: active() });
      if (state === 'unavailable') throw new Error('not supported');
      if (state !== 'available' && !active()) { const e = new Error('a user gesture is needed'); e.name = 'NotAllowedError'; throw e; }
      if (opts.createDelay && state !== 'available') {
        let fire = null;
        if (o.monitor) o.monitor({ addEventListener: (type, fn) => { fire = fn; } });
        await new Promise((r) => setTimeout(r, opts.createDelay / 2));
        if (fire) fire({ loaded: 0.5 });
        await new Promise((r) => setTimeout(r, opts.createDelay / 2));
        if (fire) fire({ loaded: 1 });
      }
      window.__trState[key] = 'available';
      return {
        translate: async (text) => {
          window.__trLog.push({ op: 'translate', key, text });
          if (window.__trDelay) await new Promise((r) => setTimeout(r, window.__trDelay));
          if (window.__trFail) throw new Error('the translator failed');
          return '[' + key + '] ' + text;
        }
      };
    }
  };
};
const open = (preset, opts) => openFixture(browser, 'translate.html', preset, { init: `(${standIn})(${JSON.stringify(Object.assign({ voices: VOICES }, opts || {}))})` });
const wait = (t, ms) => t.page.waitForTimeout(ms || 160);
// Press a key and return what was spoken, with the language and the translated flag of each phrase.
const press = async (t, key) => {
  const before = await t.page.evaluate(() => window.__spoken.length);
  await t.page.keyboard.press(key);
  await wait(t);
  await t.take();
  return t.page.evaluate((n) => ({ text: window.__spoken.slice(n).join(' | '), langs: window.__langs.slice(n), trs: window.__trs.slice(n) }), before);
};
const calls = (t, op) => t.page.evaluate((o) => window.__trLog.filter((e) => e.op === o), op);
const goTo = async (t, part) => {
  const first = await t.page.evaluate((p) => { const W = globalThis.__anuvak; W.reader.lines(); const i = W.buffer.lines.findIndex((l) => l.text.includes(p)); W.reader.line = i ? i - 1 : 1; W.reader.off = 0; return !i; }, part);
  return press(t, first ? 'ArrowUp' : 'ArrowDown');
};

// ----- 1. translation on: English page, Spanish speech -----
{
  const t = await open({ speakIn: 'es' });
  let r = await goTo(t, 'Welcome to the test page');
  c.has(r.text, '[en>es]', 'a line of an English page is translated into the speech language');
  c.has(r.text, 'Welcome to the test page', 'the translated line carries the text of the page');
  c.eq(r.langs[r.langs.length - 1], 'es-ES', 'the translated line asks for the voice of the speech language');
  c.ok(r.trs[r.trs.length - 1] === true, 'the translated line is marked, so the voice is forced', r.trs);
  const sent = await t.page.evaluate(() => window.__sent.filter((m) => m.t === 'stop' || m.t === 'speak').map((m) => m.t));
  c.ok(sent.lastIndexOf('stop') >= 0 && sent.lastIndexOf('stop') < sent.lastIndexOf('speak'), 'speech stops at once and the translation follows', sent.slice(-4));

  r = await goTo(t, 'Bonjour tout le monde');
  c.has(r.text, '[fr>es] Bonjour', 'text marked as French is translated from French');
  r = await goTo(t, 'नमस्ते');
  c.has(r.text, '[hi>es]', 'Hindi text with no language mark is recognized by its script');
  r = await goTo(t, '12345');
  c.ok(r.text.includes('12345') && !r.text.includes('['), 'a line with no letters is not translated', r.text);
  const before = (await calls(t, 'translate')).length;
  r = await goTo(t, 'Hola, esta frase');
  c.ok(r.text.includes('Hola, esta frase') && !r.text.includes('['), 'text that is already in the speech language is left as it is', r.text);
  c.eq(r.langs[r.langs.length - 1], 'es-ES', 'and it is spoken with the voice of the speech language');
  c.eq((await calls(t, 'translate')).length, before, 'and the translator is not asked for it');

  await goTo(t, 'Welcome to the test page');
  r = await press(t, 'ArrowRight');
  c.ok(!r.text.includes('[') && r.text.trim().length <= 12, 'a single character is spelled, not translated', r.text);

  const n1 = (await calls(t, 'translate')).filter((e) => e.text.includes('Welcome to the test page')).length;
  await goTo(t, 'This paragraph is written');
  await goTo(t, 'Welcome to the test page');
  const n2 = (await calls(t, 'translate')).filter((e) => e.text.includes('Welcome to the test page')).length;
  c.eq(n2, n1, 'a line that was translated before comes from memory');

  // a slow translator: a newer request wins, and queued phrases keep their order
  const mark = await t.page.evaluate(() => {
    window.__trDelay = 150;
    const n = window.__spoken.length, S = globalThis.__anuvak.speech;
    S.speak('the first slow phrase');
    setTimeout(() => S.speak('the second newer phrase'), 30);
    return n;
  });
  await wait(t, 600);
  let said = await t.page.evaluate((n) => window.__spoken.slice(n).join(' | '), mark);
  c.ok(said.includes('[en>es] the second newer phrase') && !said.includes('first slow'), 'a translation that arrives after a newer request is dropped', said);
  const mark2 = await t.page.evaluate(() => { const n = window.__spoken.length; const S = globalThis.__anuvak.speech; S.speak('one green apple'); S.speak('two yellow pears', { interrupt: false }); S.speak('three red plums', { interrupt: false }); return n; });
  await wait(t, 900);
  said = await t.page.evaluate((n) => window.__spoken.slice(n).join(' | '), mark2);
  c.ok(/apple.*pears.*plums/.test(said) && (said.match(/\[en>es\]/g) || []).length === 3, 'queued phrases are translated and keep their order', said);
  await t.page.evaluate(() => { window.__trDelay = 0; });

  // the key that turns translation on and off
  r = await press(t, 'Control+Alt+Shift+KeyT');
  c.has(r.text, 'translation off', 'the translation key turns translation off');
  c.eq(await t.page.evaluate(() => globalThis.__anuvak.settings.speakIn), '', 'and the setting is cleared');
  r = await goTo(t, 'Welcome to the test page');
  c.ok(!r.text.includes('['), 'with translation off the page is read as written', r.text);
  r = await press(t, 'Control+Alt+Shift+KeyT');
  c.has(r.text, 'translation on, Spanish', 'the translation key turns it on again with the last language');
  c.has(r.text, '[en>es]', 'and says so in the speech language');
  c.eq(t.errors.length, 0, 'no page errors with translation on');
  await t.page.close();
}

// ----- 2. what cannot be translated is spoken as written, with one notice -----
{
  let t = await open({ speakIn: 'de' });
  let r = await goTo(t, 'Welcome to the test page');
  await wait(t, 200);
  let all = await t.page.evaluate(() => window.__spoken.join(' | '));
  c.ok(!all.includes('[en>de]') && all.includes('Welcome to the test page'), 'without a voice of the speech language nothing is translated', all.slice(-200));
  c.has(all, 'There is no German voice on this device', 'and a notice says that the voice is missing');
  await goTo(t, 'This paragraph is written');
  await wait(t, 200);
  all = await t.page.evaluate(() => window.__spoken.join(' | '));
  c.eq((all.match(/There is no German voice/g) || []).length, 1, 'the notice comes once');
  await t.page.close();

  t = await open({ speakIn: 'hi' }, { state: { 'en>hi': 'unavailable' } });
  r = await goTo(t, 'Welcome to the test page');
  await wait(t, 200);
  all = await t.page.evaluate(() => window.__spoken.join(' | '));
  c.ok(!all.includes('[en>hi]') && all.includes('Welcome to the test page'), 'a pair that the browser cannot translate is spoken as written', all.slice(-200));
  c.has(all, 'Anuvak cannot translate English into Hindi in this browser', 'and a notice names the two languages');
  const notice = await t.page.evaluate(() => { const i = window.__spoken.findIndex((s) => s.includes('Anuvak cannot translate')); return { lang: window.__langs[i], tr: window.__trs[i] }; });
  c.ok(notice.lang === 'en' && notice.tr === true, 'the notice is forced to an English voice', notice);
  await t.page.close();

  t = await open({ speakIn: 'es' });
  await t.page.evaluate(() => { window.__trFail = true; });
  r = await goTo(t, 'This paragraph is written');
  await wait(t, 200);
  all = await t.page.evaluate(() => window.__spoken.join(' | '));
  c.ok(all.includes('This paragraph is written') && !all.includes('[en>es] This paragraph'), 'when the translator fails the line is spoken as written', all.slice(-200));
  c.has(all, 'Translation did not work', 'and a notice says so');
  await t.page.close();
}

// ----- 3. the first use of a language pair needs a key press -----
{
  const t = await open({ speakIn: 'hi' }, { state: { 'en>hi': 'downloadable' }, gesture: false });
  const mark = await t.page.evaluate(() => { const n = window.__spoken.length; globalThis.__anuvak.speech.speak('hello there my friend'); return n; });
  await wait(t, 250);
  let said = await t.page.evaluate((n) => window.__spoken.slice(n).join(' | '), mark);
  c.ok(said.includes('hello there my friend') && !said.includes('[en>hi]'), 'before any key press the phrase is spoken as written', said);
  c.eq((await calls(t, 'create')).length, 0, 'and the browser is not asked to make the translator yet');
  await t.page.evaluate(() => { window.__gesture = true; });
  const r = await goTo(t, 'Welcome to the test page');
  c.has(r.text, '[en>hi]', 'after a key press the pair is made and the line is translated');
  c.eq(r.langs[r.langs.length - 1], 'hi-IN', 'in the Hindi voice');
  const made = await calls(t, 'create');
  c.ok(made.length >= 1 && made[made.length - 1].active === true, 'the translator was made during a key press', made);
  await t.page.close();
}

// ----- 4. the detected language of the page beats a wrong language mark -----
{
  const t = await open({ speakIn: 'es' }, { detect: 'fr' });
  const r = await goTo(t, 'Welcome to the test page');
  c.has(r.text, '[fr>es]', 'a page marked English that the detector calls French is translated from French');
  await t.page.close();
}

// ----- 4b. pages in a language that the translator does not have -----
{
  let t = await open({ speakIn: 'es' }, { detect: 'gu' });
  let r = await goTo(t, 'Welcome to the test page');
  c.has(r.text, '[en>es]', 'Latin text on a page in a language with its own script is taken as English');
  await goTo(t, 'नमस्ते');
  await wait(t, 200);
  let all = await t.page.evaluate(() => window.__spoken.join(' | '));
  c.ok(all.includes('नमस्ते') && !/\[[a-z]+>es\] नमस्ते/.test(all), 'text in a script that does not belong to a language of the translator is spoken as written', all.slice(-200));
  c.has(all, 'Anuvak cannot translate Gujarati into Spanish in this browser', 'and a notice names the language that cannot be translated');
  await t.page.close();

  t = await open({ speakIn: 'es' }, { detect: 'ca' });
  r = await goTo(t, 'This paragraph is written');
  await wait(t, 200);
  all = await t.page.evaluate(() => window.__spoken.join(' | '));
  c.ok(all.includes('This paragraph is written') && !all.includes('] This paragraph'), 'a page in a Latin script language outside the list is spoken as written', all.slice(-200));
  c.has(all, 'Anuvak cannot translate Catalan into Spanish in this browser', 'and the notice has the name of that language');
  await t.page.close();
}

// ----- 5. translation off, and browsers without a translator -----
{
  let t = await open({});
  let r = await goTo(t, 'Welcome to the test page');
  c.ok(!r.text.includes('[') && r.text.includes('Welcome to the test page'), 'with no speech language chosen nothing is translated', r.text);
  c.eq((await calls(t, 'create')).length, 0, 'and the translator is never made');
  await t.page.close();

  t = await open({ speakIn: 'es' }, { noTranslator: true, detect: 'fr' });
  c.eq(await t.page.evaluate(() => globalThis.__anuvak.tr.active()), false, 'a browser without a translator does not translate');
  await wait(t, 1100);   // the page language is looked at shortly after the page has loaded
  const langOf = (part) => t.page.evaluate((p) => { let i = -1; window.__spoken.forEach((s, n) => { if (s.includes(p)) i = n; }); return window.__langs[i]; }, part);
  r = await goTo(t, 'Welcome to the test page');
  c.ok(!r.text.includes('['), 'the line is spoken as written there', r.text);
  c.eq(await langOf('Welcome to the test page'), 'fr', 'and the detected language of the page picks the voice, as after the browser translated the page');
  r = await goTo(t, 'नमस्ते');
  c.eq(await langOf('नमस्ते'), 'hi', 'Hindi text on that page asks for a Hindi voice');
  const every = await t.page.evaluate(() => window.__spoken.join(' | '));
  c.eq((every.match(/Translation is not available on this page/g) || []).length, 1, 'one notice says that this page has no translator');
  r = await press(t, 'Control+Alt+Shift+KeyT');
  c.has(r.text, 'translation off', 'the translation key still switches the setting off');
  r = await press(t, 'Control+Alt+Shift+KeyT');
  c.has(r.text, 'This browser cannot translate inside Anuvak', 'and says that this browser cannot translate when asked to turn it on');
  c.eq(t.errors.length, 0, 'no page errors without a translator');
  await t.page.close();
}

// ----- 6. a translation pack that takes time, and a translator that never answers -----
{
  let t = await open({ speakIn: 'hi' }, { state: { 'en>hi': 'downloadable' }, createDelay: 4800 });
  const all = () => t.page.evaluate(() => window.__spoken.join(' | '));
  const say = (text) => t.page.evaluate((x) => { globalThis.__anuvak.speech.speak(x); }, text);
  await wait(t, 2500);
  let said = await all();
  c.ok(said.includes('Translation test page') && !said.includes('[en>hi]'), 'while the pack is fetched the first phrase is spoken as written', said);
  c.has(said, 'Getting the translation pack for English to Hindi', 'and a notice says that the pack is on its way');
  await say('a phrase during the download');
  await wait(t, 450);
  said = await all();
  c.ok(said.includes('a phrase during the download') && !said.includes('[en>hi] a phrase during'), 'later phrases are not held up while the pack is fetched', said.slice(-160));
  await wait(t, 2600);
  c.has(await all(), 'Translation is ready', 'a notice says when the pack has arrived');
  await say('a phrase after the download');
  await wait(t, 350);
  c.has(await all(), '[en>hi] a phrase after the download', 'and from then on phrases are translated');
  await t.page.close();

  t = await open({ speakIn: 'hi' }, { hang: true });
  await wait(t, 3200);
  said = await all();
  c.ok(said.includes('Translation test page') && !said.includes('[en>hi]'), 'when the translator never answers the phrase is spoken as written', said);
  await say('one more phrase for the silent translator');
  await wait(t, 500);
  said = await all();
  c.ok(said.includes('one more phrase for the silent translator') && !said.includes('[en>hi]'), 'and later phrases are not held up', said.slice(-200));
  c.has(said, 'Anuvak cannot translate English into Hindi in this browser', 'with one notice that it cannot translate here');
  await t.page.close();
}

await browser.close();
process.exit(c.done('translation') ? 1 : 0);
