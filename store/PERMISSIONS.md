# Answers for the store review forms

**Single purpose (Chrome Web Store):**
Anuvak makes web pages and PDFs accessible and checkable: it reads them aloud as a keyboard driven screen reader and reports accessibility problems on the current page.

**Permission justifications:**

| Permission | Why it is needed |
|---|---|
| Host access to all sites, content scripts on all pages | A screen reader must work on every page the person opens. The content scripts read the page structure to speak it and to run the page check. Nothing is sent off the device. |
| `storage` | Saves the person's settings locally. The last five reports, the score history and a key for an AI service are kept in session storage, in memory only. |
| `tts` (Chrome, Edge, Opera) | Speaks through the browser's text to speech engine. |
| `offscreen` (Chrome, Edge, Opera) | Plays the built-in voice. The background worker of these browsers cannot make sound, so the sound is played in an offscreen document, with the reason AUDIO_PLAYBACK. It is opened only while the built-in voice speaks. |
| WebAssembly in extension pages (`'wasm-unsafe-eval'` in the content security policy) | Runs the built-in voice, SVOX Pico, which is compiled to WebAssembly and ships inside the package. No code is downloaded. Nothing else in the policy is loosened. The policy is stricter than the default in four points: no plugins, no base address, no form targets and no framing of extension pages. |
| File URL access (optional, switched on by the person) | Lets the screen reader and PDF reader work on files stored on the computer. |

**Remote code:** None. All code ships in the package. PDF.js 6.2.108 is included unmodified from the `pdfjs-dist` npm package (https://github.com/mozilla/pdf.js). The two files are the ones in `legacy/build/` of that package, the build PDF.js provides for older browsers. The spelling word list is generated from the SCOWL word lists (http://wordlist.sourceforge.net/).

**Data use declarations:** Anuvak collects no user data. It does not sell or transfer data and does not use data for creditworthiness or lending.

**Firefox data collection:** the manifest declares `data_collection_permissions: { required: ["none"] }`.

**Notes for reviewers:** No build step changes the code. `src/` is copied to the package as is, and `scripts/build.mjs` only writes the manifest for each browser. To test: open any page, press H to jump between headings, press Control+Alt+U for the elements list, and use the toolbar button, Check this page.

**Built-in voice:** SVOX Pico, US English. The WebAssembly build is the unmodified file from the npm package `@echogarden/svoxpico-wasm` 0.2.0 (Apache License 2.0). The two language data files come unmodified from https://github.com/naggety/picotts (commit 21089d2), which carries the files of the Android Open Source Project under the Apache License 2.0. License and notice texts are in `src/voice/`. The Safari package does not carry the voice.

**Phones and tablets:** the on-screen touch controls are part of the content scripts and need no further permission. The Firefox package declares `gecko_android` for Firefox for Android.

**Native messaging (optional, asked by the browser when the person switches on the connection for AI tools):** lets the extension start the Anuvak bridge, a small program the person installed, so that an AI tool on the same computer can ask about the page in front. No network port is opened. Every site needs a yes of the person in a window of the extension. Not in the Safari package.

**Name service for the link check:** off unless the person chooses one. Then the background script sends the host names of the checked links to that service over HTTPS. In Firefox this is covered by the optional website content permission, which Firefox asks the person about.

**AI help:** needs no further permission. Off by default. To describe a picture, Anuvak takes a picture of the visible tab (`tabs.captureVisibleTab`, covered by the access to all sites it already has), cuts out the part the person asked about and hands it to the language model built into Chrome, on the device. With a person's own key, the background script sends the picture or the text to the AI service that person chose (OpenAI, Anthropic, Google, or a server whose address they entered), only on their command and after their yes. No data goes to the developer. In Firefox the package declares website content as optional data (`data_collection_permissions`), and Firefox asks the person before the first use.

**Document checker (no further permission):** the person chooses a Word or PowerPoint file with a file field on a page of the extension. The page unpacks it with the streams built into the browser, parses its XML as data, and can write a corrected copy, which is saved through an ordinary download link. No `downloads` permission, no file system access, no request to the network.

**Microphone (no permission in the package):** dictation and spoken commands are off by default. When the person switches one on and starts it, a page of the extension uses the speech recognition of the browser, and the browser asks the person whether the extension may use the microphone. Anuvak starts recognition only when `SpeechRecognition.available()` with `processLocally: true` reports the language as available, and with `processLocally = true` on the recognizer. It opens no audio stream of its own (no `getUserMedia`, no `MediaRecorder`), keeps nothing and sends nothing. Content scripts never listen.

**Translation:** needs no further permission. Anuvak calls the translator that is built into Chrome and Edge (the Translator interface) and the language detector of the extension interface (`i18n.detectLanguage`). Both run on the device.
