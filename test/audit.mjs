// Tests of the page checker rules, overlays and simulations against a page with planted problems.
import { chromium, openFixture, makeChecker, launchEngine } from './harness.mjs';

const browser = await launchEngine();
const c = makeChecker();
let t = await openFixture(browser, 'bad.html');
const res = await t.page.evaluate(() => globalThis.__anuvak.audit.run());
const ids = new Set(res.issues.map((i) => i.id));
const expected = ['html-lang', 'title-length', 'meta-viewport', 'img-alt', 'img-alt-quality', 'link-name', 'link-vague', 'button-name', 'control-name', 'placeholder-label',
  'contrast', 'heading-order', 'heading-empty', 'tabindex-positive', 'click-keyboard', 'duplicate-id', 'aria-role', 'aria-attr', 'aria-hidden-focus', 'list-structure',
  'table-headers', 'placeholder-text', 'frame-title', 'target-size', 'group-legend', 'empty-link-target', 'document-links', 'marquee-blink', 'nested-interactive',
  'video-captions', 'justified', 'insecure-form', 'meta-description', 'landmark-main', 'privacy-link', 'link-distinguish', 'focus-visible', 'autocomplete',
  'object-alt', 'role-img-alt', 'broken-anchor', 'bold-as-heading', 'empty-paragraph', 'aria-valid-value', 'autocomplete-valid', 'deprecated-elements', 'inline-spacing'];
for (const id of expected) c.ok(ids.has(id), 'bad page triggers ' + id);
c.ok(res.scores.accessibility < 60, 'bad page gets a low accessibility score', res.scores);
const contrast = res.issues.find((i) => i.id === 'contrast');
c.has(contrast ? contrast.items[0].note : '', 'Contrast 2.32 to 1, needs 4.5 to 1 (#aaaaaa on #ffffff)', 'contrast ratio is computed correctly');
c.ok(res.checks >= 80, 'rule count', res.checks);
console.log('rules in the set:', await t.page.evaluate(() => globalThis.__anuvak.rules.length), ' issues on bad page:', res.issues.length, ' scores:', JSON.stringify(res.scores));
console.log('unexpected extra ids:', [...ids].filter((i) => !expected.includes(i)).join(', '));

// overlays and pointing at an issue
const marks = async () => t.page.evaluate(() => { const T = globalThis.__anuvak.audit; return Object.fromEntries(Object.entries(T.overlays).map(([k, v]) => [k, v.box.childNodes.length])); });
await t.page.evaluate(() => { const T = globalThis.__anuvak.audit; T.setOverlay('headings', true); T.setOverlay('taborder', true); T.setOverlay('alt', true); T.setOverlay('landmarks', true); });
const m = await marks();
c.ok(m.headings >= 2 && m.taborder >= 5 && m.alt === 2, 'overlays draw marks', m);
const altText = await t.page.evaluate(() => Array.from(globalThis.__anuvak.audit.overlays.alt.box.querySelectorAll('span')).map((s) => s.textContent));
c.ok(altText.includes('MISSING ALT') && altText.includes('alt: image.png'), 'alt overlay labels images', altText);
await t.take();
await t.page.evaluate((i) => globalThis.__anuvak.audit.show(i), contrast.items[0].i);
c.has((await t.take()).join(' | '), 'This gray text is too faint', 'show on page moves the reading cursor to the element');

// simulations
await t.page.evaluate(() => globalThis.__anuvak.audit.simulate('protanopia'));
c.eq(await t.page.evaluate(() => document.documentElement.style.filter), 'url("#anuvak-sim-protanopia")', 'color blindness filter is applied');
await t.page.evaluate(() => globalThis.__anuvak.audit.simulate('blur'));
c.eq(await t.page.evaluate(() => document.documentElement.style.filter), 'blur(2.5px)', 'blur simulation');
await t.page.evaluate(() => globalThis.__anuvak.audit.simulate('dyslexia'));
await t.page.waitForTimeout(100);
await t.page.evaluate(() => globalThis.__anuvak.audit.simulate('none'));
c.eq(await t.page.evaluate(() => document.documentElement.style.filter), '', 'simulation is removed');
c.eq(await t.page.evaluate(() => document.querySelector('h1').textContent), 'Problems page', 'dyslexia simulation restores the text');
c.eq(t.errors.length, 0, 'no page errors on the bad page');
await t.page.close();

// the well-built fixture should come out clean on the error level
t = await openFixture(browser, 'page.html');
const good = await t.page.evaluate(() => globalThis.__anuvak.audit.run());
const errs = good.issues.filter((i) => i.cat === 'accessibility' && i.sev === 'error').map((i) => i.id + ': ' + i.items.map((x) => x.note || x.sel).join(' / '));
c.eq(errs.length, 0, 'good page has no accessibility errors: ' + errs.join(' ; '));
console.log('good page:', JSON.stringify(good.scores), good.issues.map((i) => i.sev[0] + ':' + i.id).join(', '));
c.eq(t.errors.length, 0, 'no page errors on the good page');

// What the report keeps of an element, and what may go from it to an AI: no value that a site put into a field, nothing named like a secret.
t = await openFixture(browser, 'fix.html');
const fixRes = await t.page.evaluate(async () => {
  const AK = globalThis.__anuvak, res = await AK.audit.run();
  const all = res.issues.flatMap((i) => i.items.map((it) => it.html || ''));
  return { field: all.find((h) => /name="fullname"/.test(h)) || '', img: all.find((h) => /logo\.png/.test(h)) || '', all: all.join('\n'),
    safe: ['<img src="logo.png?session=tok123456" width="40">', '<input type="submit" value="Send it">', '<input type="hidden" name="ticket" value="hidden-ticket-777">', '<a href="https://shop.test/out?user=42#top" data-auth-key="k1">',
      '<img src="data:image/png;base64,AAAA" alt="">', '<meta name="csrf-token" content="s3cr3t">', '<input name="q" value="cut off in the mid ...'].map((h) => AK.safeCode(h)) };
});
c.ok(/value="\[removed\]"/.test(fixRes.field) && !/Jane Private|hidden-ticket-777/.test(fixRes.all), 'the report does not keep a value that the site put into a text field or a hidden field', fixRes.field);
c.eq(fixRes.safe.join(' | '), '<img src="logo.png?[removed]" width="40"> | <input type="submit" value="Send it"> | <input type="hidden" name="ticket" value="[removed]"> | <a href="https://shop.test/out?[removed]" data-auth-key="[removed]"> | ' +
  '<img src="data:[removed]" alt=""> | <meta name="csrf-token" content="[removed]"> | <input name="q" value="[cut]"',
  'code for an AI: no preset values of fields, nothing after a question mark in an address, nothing named like a secret, no embedded data, and the label of a button stays');
await browser.close();
process.exit(c.done('page checker') ? 1 : 0);
