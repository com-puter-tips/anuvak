// Anuvak: reading and writing zip files with what the browser has built in. Word and PowerPoint files are zip files.
// No library. Reading is bounded: a file that claims to be small and unpacks to something huge is refused.
// Writing copies every part that was not changed byte for byte, and packs only the changed parts anew.
(() => {
  'use strict';
  const AK = (globalThis.__anuvak = globalThis.__anuvak || {});
  if (AK.zip) return;
  const Z = (AK.zip = {});
  const LIMIT = (Z.LIMIT = { file: 300e6, entries: 5000, part: 60e6, total: 600e6 });
  const u16 = (b, o) => b[o] | (b[o + 1] << 8);
  const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
  const dec = new TextDecoder('utf-8'), enc = new TextEncoder();
  let table = null;
  Z.crc32 = (bytes) => {
    if (!table) { table = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; } }
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = table[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  };
  const pipe = async (bytes, stream, max) => {
    const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
    const parts = [];
    let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      n += value.length;
      if (max && n > max) { try { await reader.cancel(); } catch (e) { /* stopped */ } throw new Error('too large'); }
      parts.push(value);
    }
    const out = new Uint8Array(n);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  };
  Z.inflate = (bytes, max) => pipe(bytes, new DecompressionStream('deflate-raw'), max);
  Z.deflate = (bytes) => pipe(bytes, new CompressionStream('deflate-raw'), 0);
  // The list of files in a zip. Throws: not a zip file | too large | damaged | protected
  Z.open = (buffer) => {
    const b = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    if (b.length > LIMIT.file) throw new Error('too large');
    let e = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) if (u32(b, i) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('not a zip file');
    const count = u16(b, e + 10), cdSize = u32(b, e + 12), cdOff = u32(b, e + 16);
    if (count === 0xFFFF || cdOff === 0xFFFFFFFF) throw new Error('too large');
    if (count > LIMIT.entries || cdOff + cdSize > b.length) throw new Error('damaged');
    const entries = [];
    let p = cdOff, total = 0;
    for (let i = 0; i < count; i++) {
      if (p + 46 > b.length || u32(b, p) !== 0x02014b50) throw new Error('damaged');
      const flags = u16(b, p + 8), method = u16(b, p + 10), time = u16(b, p + 12), date = u16(b, p + 14), crc = u32(b, p + 16), csize = u32(b, p + 20), size = u32(b, p + 24);
      const nl = u16(b, p + 28), xl = u16(b, p + 30), cl = u16(b, p + 32), off = u32(b, p + 42);
      const name = dec.decode(b.subarray(p + 46, p + 46 + nl));
      if (flags & 1) throw new Error('protected');
      if ((method !== 0 && method !== 8) || off + 30 > b.length || u32(b, off) !== 0x04034b50) throw new Error('damaged');
      const start = off + 30 + u16(b, off + 26) + u16(b, off + 28);
      if (start + csize > b.length) throw new Error('damaged');
      total += size;
      if (total > LIMIT.total) throw new Error('too large');
      entries.push({ name, method, crc, csize, size, flags, time, date, start });
      p += 46 + nl + xl + cl;
    }
    return { bytes: b, entries };
  };
  Z.has = (zip, name) => zip.entries.some((x) => x.name === name);
  // The bytes of one file of the zip, or null when it is not there.
  Z.read = async (zip, name, max) => {
    const en = zip.entries.find((x) => x.name === name);
    if (!en) return null;
    const cap = max || LIMIT.part;
    if (en.size > cap) throw new Error('too large');
    const raw = zip.bytes.subarray(en.start, en.start + en.csize);
    return en.method === 8 ? Z.inflate(raw, cap) : raw;
  };
  Z.text = async (zip, name) => { const b = await Z.read(zip, name); return b ? dec.decode(b) : null; };
  // The zip again, with some files replaced. changes: { name: Uint8Array }. Files that are not named are copied as they are.
  Z.write = async (zip, changes) => {
    const parts = [], central = [];
    let offset = 0;
    for (const en of zip.entries) {
      const nameBytes = enc.encode(en.name);
      let data = zip.bytes.subarray(en.start, en.start + en.csize), method = en.method, crc = en.crc, size = en.size;
      if (changes && changes[en.name]) { const plain = changes[en.name]; crc = Z.crc32(plain); size = plain.length; data = await Z.deflate(plain); method = 8; }
      const flags = en.flags & 0x0800;   // only the mark for names in UTF-8 stays: the sizes stand in the header
      const head = new Uint8Array(30 + nameBytes.length), v = new DataView(head.buffer);
      v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, flags, true); v.setUint16(8, method, true); v.setUint16(10, en.time, true); v.setUint16(12, en.date, true);
      v.setUint32(14, crc, true); v.setUint32(18, data.length, true); v.setUint32(22, size, true); v.setUint16(26, nameBytes.length, true);
      head.set(nameBytes, 30);
      const cd = new Uint8Array(46 + nameBytes.length), c = new DataView(cd.buffer);
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, flags, true); c.setUint16(10, method, true); c.setUint16(12, en.time, true); c.setUint16(14, en.date, true);
      c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, size, true); c.setUint16(28, nameBytes.length, true); c.setUint32(42, offset, true);
      cd.set(nameBytes, 46);
      parts.push(head, data);
      central.push(cd);
      offset += head.length + data.length;
    }
    const cdSize = central.reduce((n, x) => n + x.length, 0), end = new Uint8Array(22), ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, zip.entries.length, true); ev.setUint16(10, zip.entries.length, true); ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true);
    return new Blob(parts.concat(central, [end]));
  };
})();
