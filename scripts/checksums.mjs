// Records and checks the SHA-256 of every bundled file that Anuvak did not write itself.
//
//   node scripts/checksums.mjs            compare src/lib and src/voice with test/third-party.json
//   node scripts/checksums.mjs --write    write the checksums of the files as they are now into the record
//
// Use --write only after you replaced a bundled library on purpose, and say in the record where the new
// files came from. The guard test (test/guard.mjs) fails when a bundled file differs from the record.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const RECORD = join(root, 'test', 'third-party.json');
// Files in the two folders that are Anuvak's own code or notes, not somebody else's.
export const OWN = ['src/lib/README.txt', 'src/voice/README.txt', 'src/voice/offscreen.mjs', 'src/voice/picovoice.mjs', 'src/voice/player.mjs', 'src/voice/voice.html'];
const walk = (dir) => readdirSync(dir).sort().flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
export const sha256 = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
export const bundled = () => ['src/lib', 'src/voice'].flatMap((d) => walk(join(root, d))).map((p) => relative(root, p).split('\\').join('/')).filter((p) => !OWN.includes(p) && !p.endsWith('.DS_Store'));
// Which group of the record a file belongs to.
const groupOf = (p) => (p === 'src/lib/words-en.txt' || p === 'src/lib/LICENSE-wordlist.txt' ? 'wordlist' : p.startsWith('src/lib/') ? 'pdfjs'
  : /^src\/voice\/(svoxpico\.(js|wasm)|LICENSE-apache-2\.0\.txt)$/.test(p) ? 'pico-engine' : 'pico-data');

export const compare = () => {
  const record = JSON.parse(readFileSync(RECORD, 'utf8'));
  const want = Object.assign({}, ...record.groups.map((g) => g.files));
  const have = bundled();
  return {
    record,
    changed: have.filter((p) => want[p] && want[p] !== sha256(join(root, p))),
    unrecorded: have.filter((p) => !want[p]),
    missing: Object.keys(want).filter((p) => !have.includes(p))
  };
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv.includes('--write')) {
    const record = JSON.parse(readFileSync(RECORD, 'utf8'));
    for (const g of record.groups) g.files = {};
    for (const p of bundled()) record.groups.find((g) => g.id === groupOf(p)).files[p] = sha256(join(root, p));
    writeFileSync(RECORD, JSON.stringify(record, null, 2) + '\n');
    console.log('wrote ' + bundled().length + ' checksums to test/third-party.json');
  } else {
    const r = compare();
    for (const [what, list] of [['changed', r.changed], ['not in the record', r.unrecorded], ['in the record but not in the folder', r.missing]]) for (const p of list) console.log(what + ': ' + p);
    const bad = r.changed.length + r.unrecorded.length + r.missing.length;
    console.log(bad ? bad + ' bundled files differ from the record.' : 'All ' + bundled().length + ' bundled files match the record.');
    process.exit(bad ? 1 : 0);
  }
}
