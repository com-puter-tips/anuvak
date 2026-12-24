// Built-in voice for Anuvak: the SVOX Pico synthesizer compiled to WebAssembly.
// The engine takes text and returns 16 kHz, 16 bit, mono sound. This file hides its C interface.
// Engine build: @echogarden/svoxpico-wasm 0.2.0 (Apache-2.0). Language data: SVOX Pico, US English.
const OK = 0, STEP_BUSY = 201;
const MEMORY = 2500000;          // the size the reference program pico2wave gives the engine
const OUT = 4096;                // bytes of sound fetched per step
const LEVEL = 60;                // Pico volume level. At its default of 100 about 0.5% of the samples clip.

// factory: the default export of svoxpico.js. wasmBinary, ta, sg: Uint8Arrays or ArrayBuffers.
export async function createPico({ factory, wasmBinary, ta, sg }) {
  const m = await factory({ wasmBinary, print: () => {}, printErr: () => {} });
  const enc = new TextEncoder(), dec = new TextDecoder();
  const cstr = (s) => { const b = enc.encode(s + '\0'), p = m._malloc(b.length); m.HEAPU8.set(b, p); return p; };
  const read = (p) => { let e = p; while (m.HEAPU8[e]) e++; return dec.decode(m.HEAPU8.subarray(p, e)); };
  const check = (status, what) => { if (status !== OK) throw new Error('Pico: ' + what + ' failed with status ' + status); };
  m.FS.writeFile('/ta.bin', new Uint8Array(ta));
  m.FS.writeFile('/sg.bin', new Uint8Array(sg));
  const mem = m._malloc(MEMORY), slot = m._malloc(8), nameBuf = m._malloc(64), outBuf = m._malloc(OUT);
  check(m._pico_initialize(mem, MEMORY, slot), 'start');
  const system = m.getValue(slot, 'i32');
  const voice = cstr('PicoVoice');
  check(m._pico_createVoiceDefinition(system, voice), 'voice definition');
  for (const file of ['/ta.bin', '/sg.bin']) {
    const path = cstr(file);
    check(m._pico_loadResource(system, path, slot), 'loading ' + file);
    m._free(path);
    check(m._pico_getResourceName(system, m.getValue(slot, 'i32'), nameBuf), 'resource name');
    check(m._pico_addResourceToVoiceDefinition(system, voice, nameBuf), 'adding ' + read(nameBuf));
  }
  check(m._pico_newEngine(system, voice, slot), 'engine');
  const engine = m.getValue(slot, 'i32');
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(v)));
  // Angle brackets would be read as Pico markup, so they are taken out of the text.
  const plain = (text) => String(text).replace(/[<>]/g, ' ');

  return {
    sampleRate: 16000,
    // rate and pitch: 1 is normal. Returns an Int16Array of samples.
    synthesize(text, opts) {
      const o = opts || {};
      const marked = '<speed level="' + clamp((o.rate || 1) * 100, 20, 500) + '"><pitch level="' + clamp((o.pitch || 1) * 100, 50, 200) +
        '"><volume level="' + LEVEL + '">' + plain(text) + '</volume></pitch></speed>';
      const bytes = enc.encode(marked + '\0'), input = m._malloc(bytes.length);
      m.HEAPU8.set(bytes, input);
      const chunks = [];
      let total = 0, sent = 0;
      try {
        while (sent < bytes.length) {
          check(m._pico_putTextUtf8(engine, input + sent, bytes.length - sent, slot), 'text');
          sent += m.getValue(slot, 'i16');
          let status;
          do {
            status = m._pico_getData(engine, outBuf, OUT, slot, slot + 4);
            const got = m.getValue(slot, 'i16');
            if (got > 0) { chunks.push(m.HEAPU8.slice(outBuf, outBuf + got)); total += got; }
          } while (status === STEP_BUSY);
          if (status < 0) throw new Error('Pico: synthesis failed with status ' + status);
        }
      } finally { m._free(input); }
      const all = new Uint8Array(total);
      let at = 0;
      for (const c of chunks) { all.set(c, at); at += c.length; }
      return new Int16Array(all.buffer, 0, total >> 1);
    },
    // After an error the engine may hold half a sentence. This empties it.
    reset() { try { m._pico_resetEngine(engine, 0); } catch (e) { /* nothing to reset */ } }
  };
}

// Number of samples to keep: sound up to the last audible sample plus a short tail. Pico adds up to
// two thirds of a second of silence after a sentence, which makes line by line reading drag.
export function audibleLength(samples, sampleRate, tailSeconds) {
  let end = samples.length;
  while (end > 0 && Math.abs(samples[end - 1]) < 250) end--;
  return Math.min(samples.length, end + Math.round(sampleRate * tailSeconds));
}

// A WAV file around the samples, for saving or for an audio element.
export function wav(samples, sampleRate) {
  const out = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const put = (at, s) => { for (let i = 0; i < s.length; i++) out.setUint8(at + i, s.charCodeAt(i)); };
  put(0, 'RIFF'); out.setUint32(4, 36 + samples.length * 2, true); put(8, 'WAVE'); put(12, 'fmt ');
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true); out.setUint32(24, sampleRate, true);
  out.setUint32(28, sampleRate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); put(36, 'data');
  out.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) out.setInt16(44 + i * 2, samples[i], true);
  return new Uint8Array(out.buffer);
}
