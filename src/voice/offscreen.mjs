// The offscreen document of Chrome, Edge and Opera. A service worker cannot make sound, so the
// background worker opens this page and sends it what to say.
import { createPlayer } from './player.mjs';

const api = globalThis.chrome;
let player = null;
const ready = () => {
  if (!player) {
    player = createPlayer((ev) => { try { const p = api.runtime.sendMessage({ t: 'voiceEvent', id: ev.id, type: ev.type, reason: ev.reason, charIndex: ev.charIndex }); if (p && p.catch) p.catch(() => {}); } catch (e) { /* worker asleep */ } });
    player.catch(() => { player = null; });
  }
  return player;
};
api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.to !== 'voice') return undefined;
  // Asked by the self-test: is the translator of the browser available on a page of the extension that has no window?
  if (msg.op === 'trProbe') { sendResponse({ translator: typeof globalThis.Translator !== 'undefined', detector: typeof globalThis.LanguageDetector !== 'undefined' }); return undefined; }
  ready().then((p) => p.handle(msg)).then(sendResponse, (e) => sendResponse({ error: String((e && e.message) || e) }));
  return true;
});
