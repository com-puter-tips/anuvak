// Draws the two store promo images from the icon and the product name.
//
//   node scripts/promo.mjs
//
// Writes store/promo-small-440x280.png and store/promo-marquee-1400x560.png.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixtureChromium, root } from '../test/harness.mjs';

const manifest = JSON.parse(readFileSync(join(root, 'src', 'manifest.base.json'), 'utf8'));
const icon = 'data:image/png;base64,' + readFileSync(join(root, 'src', 'icons', 'icon512.png')).toString('base64');
const sizes = [
  { file: 'promo-small-440x280.png', w: 440, h: 280, tile: 108, left: 30, gap: 22, title: 44, sub: 18 },
  { file: 'promo-marquee-1400x560.png', w: 1400, h: 560, tile: 220, left: 92, gap: 63, title: 88, sub: 40 }
];
const page = (s) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>${manifest.short_name}</title>
<body style="margin:0;width:${s.w}px;height:${s.h}px;background:#0b1e42;display:flex;align-items:center;font-family:'DejaVu Sans',Verdana,sans-serif">
<img alt="" src="${icon}" style="width:${s.tile}px;height:${s.tile}px;margin-left:${s.left}px">
<div style="margin-left:${s.gap}px">
<div style="color:#fff;font-weight:700;font-size:${s.title}px;line-height:1.15">${manifest.short_name}</div>
<div style="color:#c8d7f0;font-size:${s.sub}px;line-height:1.4;margin-top:${Math.round(s.sub / 3)}px">Screen reader, PDF reader<br>and accessibility checker</div>
</div></body></html>`;

const browser = await fixtureChromium.launch();
for (const s of sizes) {
  const p = await browser.newPage({ viewport: { width: s.w, height: s.h } });
  await p.setContent(page(s));
  await p.screenshot({ path: join(root, 'store', s.file) });
  await p.close();
  console.log('wrote store/' + s.file);
}
await browser.close();
