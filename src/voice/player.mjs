// Plays Anuvak's built-in voice. It runs where sound can come out without a visible page:
// the offscreen document in Chrome, Edge and Opera, and the background page in Firefox.
// It keeps a queue the way the browser speech engines do: phrases play in order, a new phrase can
// interrupt, and each phrase reports its end to whoever asked for it.
import SvoxPico from './svoxpico.js';
import { createPico, audibleLength } from './picovoice.mjs';

const here = (name) => new URL(name, import.meta.url).href;
const bytes = async (name) => {
  const res = await fetch(here(name));
  if (!res.ok) throw new Error('could not load ' + name);
  return new Uint8Array(await res.arrayBuffer());
};

// Long text is cut into pieces so the first words start at once and the rest is made while they play.
export const pieces = (text) => {
  const out = [];
  for (const sentence of String(text).split(/(?<=[.!?:;])\s+/)) {
    let rest = sentence.trim();
    while (rest.length > 220) {
      let cut = rest.lastIndexOf(', ', 220);
      if (cut < 80) cut = rest.lastIndexOf(' ', 220);
      if (cut < 1) cut = 219;
      out.push(rest.slice(0, cut + 1).trim());
      rest = rest.slice(cut + 1).trim();
    }
    if (rest) out.push(rest);
  }
  return out.length ? out : [''];
};

// emit({ id, type }) is called with type end, interrupted or error for every phrase that has an id.
export async function createPlayer(emit) {
  const t0 = performance.now();
  const [wasmBinary, ta, sg] = await Promise.all([bytes('svoxpico.wasm'), bytes('en-US_ta.bin'), bytes('en-US_lh0_sg.bin')]);
  const pico = await createPico({ factory: SvoxPico, wasmBinary, ta, sg });
  const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
  const ctx = new Ctx();
  const gain = ctx.createGain();
  gain.connect(ctx.destination);
  const stats = { readyMs: Math.round(performance.now() - t0), phrases: 0, ended: 0, interrupted: 0, failed: 0, seconds: 0, lastSeconds: 0, synthMs: 0, peak: 0, lastText: '' };
  let queue = [], current = null, sources = [], run = 0, watch = 0, wordTimers = [];
  const clearWords = () => { for (const t of wordTimers) clearTimeout(t); wordTimers = []; };
  // Pico does not say when each word starts. The start of every word is estimated from its place in
  // the piece of text and the length of the sound, which is close enough to follow the line being read.
  const scheduleWords = (item, mine, text, startTime, duration) => {
    if (!item.id || !duration) return;
    const from = Math.max(0, String(item.text).indexOf(text, item.wordFrom || 0));
    item.wordFrom = from + text.length;
    for (const m of text.matchAll(/\S+/g)) {
      const delay = (startTime - ctx.currentTime + duration * (m.index / Math.max(1, text.length))) * 1000;
      const charIndex = from + m.index;
      wordTimers.push(setTimeout(() => { if (mine === run && current === item && ctx.state === 'running') emit({ id: item.id, type: 'word', charIndex }); }, Math.max(0, delay)));
    }
  };

  const done = (type, reason) => {
    const item = current;
    current = null; sources = [];
    clearInterval(watch); watch = 0;
    clearWords();
    if (!item) return;
    stats[type === 'end' ? 'ended' : type === 'error' ? 'failed' : 'interrupted']++;
    if (item.id) emit(reason ? { id: item.id, type, reason } : { id: item.id, type });
  };
  const flush = () => {
    run++;
    for (const s of sources) { s.onended = null; try { s.stop(); } catch (e) { /* not started */ } }
    done('interrupted');
    for (const it of queue) if (it.id) emit({ id: it.id, type: 'interrupted' });
    queue = [];
  };
  // Sound cannot start while the audio output is held back. Give it a moment, then say so.
  const awake = () => {
    if (ctx.state === 'running') return Promise.resolve(true);
    return Promise.race([Promise.resolve(ctx.resume()).then(() => ctx.state === 'running', () => false), new Promise((res) => setTimeout(() => res(ctx.state === 'running'), 700))]);
  };
  const pump = () => {
    if (current || !queue.length) return;
    const item = current = queue.shift(), mine = ++run, parts = pieces(item.text);
    stats.phrases++; stats.lastText = item.text; stats.lastSeconds = 0;
    gain.gain.value = Math.min(1, Math.max(0, item.volume == null ? 1 : item.volume));
    let next = 0;
    const end = () => { if (mine === run && current === item) { done('end'); pump(); } };
    const step = (i) => {
      if (mine !== run) return;
      let pcm;
      const t1 = performance.now();
      try { pcm = pico.synthesize(parts[i], { rate: item.rate, pitch: item.pitch }); } catch (e) { pico.reset(); done('error'); pump(); return; }
      stats.synthMs += performance.now() - t1;
      const last = i === parts.length - 1;
      const n = audibleLength(pcm, pico.sampleRate, last ? 0.1 : 0.22);
      if (n > 0) {
        const buf = ctx.createBuffer(1, n, pico.sampleRate), ch = buf.getChannelData(0);
        for (let k = 0; k < n; k++) { const v = pcm[k] / 32768; ch[k] = v; if (v > stats.peak) stats.peak = v; else if (-v > stats.peak) stats.peak = -v; }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(gain);
        const at = Math.max(ctx.currentTime + 0.01, next);
        src.start(at);
        scheduleWords(item, mine, parts[i], at, buf.duration);
        next = at + buf.duration;
        stats.seconds += buf.duration;
        stats.lastSeconds += buf.duration;
        sources.push(src);
        if (last) src.onended = end;
      }
      if (!last) { setTimeout(() => step(i + 1), 0); return; }
      if (n <= 0) setTimeout(end, Math.max(0, next - ctx.currentTime) * 1000);
      // The audio clock is the judge of when the phrase is over, in case the end event is lost.
      watch = setInterval(() => { if (mine !== run) { clearInterval(watch); return; } if (ctx.state === 'running' && ctx.currentTime > next + 1) end(); }, 500);
    };
    // blocked: the browser did not start the sound output (no sound device, or sound held back)
    awake().then((ok) => { if (mine !== run) return; if (!ok) { stats.blocked = true; done('error', 'blocked'); pump(); return; } step(0); });
  };

  return {
    // m.op: speak { items: [{ id, text, rate, pitch, volume }], interrupt }, stop, pause, resume, stats
    handle(m) {
      if (m.op === 'speak') {
        if (m.interrupt) flush();
        for (const it of m.items || []) queue.push(it);
        if (ctx.state === 'suspended' && !m.keepPaused) Promise.resolve(ctx.resume()).catch(() => {});
        pump();
      } else if (m.op === 'stop') { flush(); Promise.resolve(ctx.resume()).catch(() => {}); }
      else if (m.op === 'pause') Promise.resolve(ctx.suspend()).catch(() => {});
      else if (m.op === 'resume') Promise.resolve(ctx.resume()).catch(() => {});
      else if (m.op === 'stats') return Object.assign({}, stats, { state: ctx.state, queued: queue.length, speaking: !!current, outputRate: ctx.sampleRate, clock: ctx.currentTime });
      // check: can the sound output start here? probe: make a phrase without playing it and measure it.
      else if (m.op === 'check') return awake().then((ok) => ({ running: ok, state: ctx.state }));
      else if (m.op === 'probe') {
        const t1 = performance.now(), pcm = pico.synthesize(m.text || 'This is the built-in voice of Anuvak.', { rate: m.rate || 1, pitch: 1 });
        let peak = 0;
        for (let k = 0; k < pcm.length; k++) { const a = Math.abs(pcm[k]); if (a > peak) peak = a; }
        return { seconds: pcm.length / pico.sampleRate, peak: peak / 32768, ms: Math.round(performance.now() - t1), sampleRate: pico.sampleRate };
      }
      return { ok: true };
    }
  };
}
