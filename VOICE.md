# The built-in voice

Since version 1.7.0 Anuvak carries a voice that runs inside the extension, so it can speak in a browser that has no voice of its own. It was first built as a separate test build, 1.6.0.1, and the measurements below were taken on that build.

Tested on December 10 and 13, 2026 on Linux, in browsers without a sound device. Nothing here was heard through speakers in a browser. The three recordings that were made from the engine are the only sound a person has heard so far.

## What was added

- **The voice.** SVOX Pico, a small non-neural synthesizer that Android shipped for years, compiled to WebAssembly. US English only.
- **When it speaks.** By itself when the browser lists no voice at all. At any time when you pick **Anuvak built-in voice** under Voice on the options page.
- **Chrome, Edge, Opera.** The voice plays in an offscreen document, because the background worker of these browsers cannot make sound. The manifest asks for one more permission, `offscreen`.
- **Firefox.** The voice plays in the background page.
- **Safari.** Not wired up. The Safari package carries no voice files. Safari always has system voices.
- **Both engines.** The extension pages are now allowed to run WebAssembly (`'wasm-unsafe-eval'` in the content security policy). Nothing else in the policy changed.

## Size

| | Version 1.6.0 | Version 1.7.0 | Difference |
|---|---|---|---|
| Chrome, Edge or Opera package, zipped | 2,172,378 bytes | 3,733,691 bytes | 1,561,313 bytes more |
| Firefox package, zipped | 2,172,449 bytes | 3,733,774 bytes | 1,561,325 bytes more |
| Unpacked, Chrome package | 4,997,216 bytes | 7,621,289 bytes | 2,624,073 bytes more |

What the voice folder holds, unpacked:

| Part | Bytes |
|---|---|
| Engine, `svoxpico.wasm` | 950,029 |
| Engine loader, `svoxpico.js` | 165,036 |
| US English language data, two files | 1,428,064 |
| Anuvak's own code for the voice, four files | 13,912 |
| License and notice texts, readme | 33,836 |

The difference includes the touch controls and the other changes of 1.7.0, which are a few kilobytes. The Safari package has no voice and is 2,183,370 bytes.

Other Pico languages would cost, in language data alone: British English 996,684 bytes, German 1,075,728, Spanish 862,024, French 1,215,172, Italian 880,312. None of them is in the package.

## What was measured

In Chromium 158 and Chromium 116, with the package loaded as a real extension (35 checks each, all passed):

- A browser without voices gets the built-in voice with no setting changed, and the notice about a missing voice does not appear.
- From key press to sound: about 170 to 270 ms when the voice document has to be opened first, about 45 ms when it is open. Both figures include up to 25 ms of measuring delay.
- The engine is ready 20 to 100 ms after its document opens.
- Making the sound is far faster than saying it: 26 seconds of speech took about 0.6 seconds to make.
- Phrases end after their own length and report their end, so say all moves at the pace of the voice. Seven phrases took 27.7 seconds.
- A new key press cuts off the phrase being spoken. A tap on Control stops, a tap on Shift pauses and resumes.
- At twice the rate the same heading is less than three quarters as long. Rate, pitch and volume follow the Anuvak settings.
- The start of each word is estimated from its place in the text, and that timing reaches the page, so the cursor can follow the line being read.
- Length of typical phrases at normal rate: link Home 0.86 s, button 0.52 s, heading level 2 Lists 1.58 s, check box not checked Subscribe to news 2.68 s.
- Odd input does no harm: accented letters, emoji, Chinese characters, symbols, text that looks like markup, empty text and a 2,500 character paragraph all return without an error. Chinese characters come out as silence.

One behavior of Chrome needs a note. Chrome closes an offscreen document that was opened for sound after 30 seconds without sound. In the test browser, which has no sound device, it closed the document 30 seconds after opening even while the voice was playing. Anuvak keeps the list of phrases still to be said, opens a new document and says the interrupted phrase again, so reading goes on. On a computer with speakers the document should stay open while the voice plays. That could not be checked here.

A check that the words can be understood: an offline speech recognizer (PocketSphinx with its standard English model) transcribed six test sentences made by the voice and got 47 of 60 words right. A recognizer is not a listener, but it does show that the sound is English speech and not noise.

## Firefox: what is and is not confirmed

Confirmed in Firefox 155 and Firefox 128, with the package installed as a real add-on (63 checks, all passed):

- The engine loads in the background page and returns speech.
- Firefox itself reports that its background page may start sound without a click.
- When the sound output cannot start, Anuvak stands the built-in voice down, speech goes back to the browser's own engine, and the self-test and the speech viewer say why there is no sound. This is the same behavior as version 1.6.0.

Not confirmed: that Firefox plays the voice. The test Firefox has no sound system. Its sound output never starts, not even on an ordinary page with sound allowed, so the playing path could not run there. The Chromium tests cover the same player code.

## Limits

- US English only. Text in other languages is read by English rules.
- The voice is synthetic and sounds like it: 16 kHz, clearly less natural than the voices of macOS, Windows or a neural voice.
- Word timing is an estimate.
- Two more things a store review will look at: the `offscreen` permission in Chrome, Edge and Opera, and WebAssembly in the extension pages.
- Not tested: real sound on any browser, Safari, Tor Browser itself.

## Licenses

- **Engine.** The WebAssembly build comes unmodified from the npm package `@echogarden/svoxpico-wasm`, version 0.2.0, published under the Apache License 2.0. The SVOX Pico source it was built from is also under the Apache License 2.0.
- **Language data.** The two US English files come unmodified from `https://github.com/naggety/picotts` (commit 21089d2), which carries the files of the Android Open Source Project. Their notice file puts them under the Apache License 2.0, copyright SVOX AG. They exist only in binary form. The Debian copyright file in that repository says that the language files claim the Apache-2.0 license, that their source code is not included, and that they are at least redistributable. That missing source is why Debian keeps them in its non-free section.
- **What a store may ask.** Mozilla asks for the source of compiled code in an add-on. For Anuvak that means pointing to the Pico source and the build script of the npm package. Nothing was prepared for that yet.
- The license texts and both notice files are in `src/voice/`. This is a reading of the license files, not legal advice.

## Why this voice and not another

Checked on December 13, 2026, against the wish to keep the package near 2 MB.

| Voice | Kind | What it would add to the package | License | Verdict |
|---|---|---|---|---|
| SVOX Pico, US English | not neural | about 1.5 MB zipped | Apache 2.0 | in the package |
| Kitten TTS 2 Pico | neural | about 27 MB: 14.9 MB runtime (`ort-wasm-simd-threaded.wasm` of ONNX Runtime Web 1.31.1), a 4.0 MB model with 4 bit weights (8.0 MB with 8 bit weights), 2.1 MB of voice data, and 6.4 MB for turning text into speech sounds (a 3.4 MB dictionary and a 3.0 MB model) | Apache 2.0 (model), MIT (runtime) | more than ten times the budget |
| Piper, US English | neural | the same runtime plus 63.1 MB for the smallest US English voices | MIT (engine) | far over |
| Kokoro, browser build | neural | about 86 MB | Apache 2.0, with espeak-ng (GPL) for text preparation | far over |
| Flite, build for browsers (`@echogarden/flite-wasi` 0.1.1) | not neural | one 21.5 MB file | BSD style | far over |
| eSpeak NG | not neural | small, and many languages | GPL 3.0 or later | would put the whole extension under the GPL |

The runtime is code, and the stores require all code to be inside the package, so it cannot be fetched later. A voice model is data and could be fetched on first use, but that would be a network request, and Anuvak makes none on its own. A runtime cut down to the operations of one model might shrink the first figure. Nobody has built or measured that here.

## How to try it

1. Listen to the three recordings that came with the test build. If the sound is not good enough, nothing else matters.
2. Chrome, Edge or Opera: open the extensions page, turn on developer mode, choose **Load unpacked** and pick `dist/chrome`. Open the Anuvak options and choose **Anuvak built-in voice** under Voice. Then read any page.
3. Tor Browser or Firefox: open `about:debugging`, choose **Load Temporary Add-on** and pick `dist/firefox/manifest.json`. Choose the voice on the options page as above.
4. Open the self-test from the toolbar popup. The line **Speech engine** says which engine speaks, and says so when the built-in voice could not start the sound output.

## Test results for the test build 1.6.0.1

| Browser | Result |
|---|---|
| Chromium 158.0.8127.107 and Firefox 155.0, every suite | 849 checks passed, 0 failed |
| Chromium 116.0.5845.82, built-in voice suite | 35 passed, 0 failed |
| Firefox 128.0, real add-on suite | 63 passed, 0 failed |

`npm run test:all` runs everything. `node test/voice.mjs` runs the built-in voice checks alone.

Version 1.7.0 runs the same voice suite for the Chrome, Edge and Opera packages as part of `npm run test:all`. The current numbers are in `README.md` and `TESTING.md`.
