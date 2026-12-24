# Security of Anuvak

Anuvak is a screen reader, so it must read every page you open. That is a lot of trust. This file says what Anuvak can do, what protects you, what does not, and how to report a problem.

## What Anuvak can do

| Permission | Why | In which packages |
|---|---|---|
| Access to all websites | A screen reader has to work on every page. | all |
| `storage` | Your settings. | all |
| `tts` | The voices of the browser. | Chrome, Edge, Opera |
| `offscreen` | Playing the built-in voice, because a background worker cannot make sound. | Chrome, Edge, Opera |
| Website content, optional | Firefox asks you before AI help with your own key may send page content to a service. | Firefox |
| Native messaging, optional | Starts the Anuvak bridge for the connection for AI tools. The browser asks you when you switch the connection on. | Chrome, Edge, Opera, Firefox |

No package lets a website or another extension connect to Anuvak. No file of the package can be opened by a website. No script runs in the world of the page. A test fails when a permission is added.

## What leaves your computer

By itself, nothing. Requests are made only in these cases, and a test fails when a new place in the code can make a request.

| When | What goes where |
|---|---|
| You check a page | Anuvak asks the checked site for its robots.txt and llms.txt. |
| You scan more pages of a site | Anuvak loads those pages of the same site. |
| You check the links of a report | Anuvak asks each linked address whether it answers. No cookies and no referrer are sent. |
| You open a PDF | The PDF is loaded from its address. |
| AI help with your own key, on your command and after your yes | The picture or the text you asked about goes to the service you chose. |
| You chose a name service for the link check | The host name of every link you check goes to that service, never the full address. Names of a private network are never sent. |
| You chose a network voice, or allowed network voices | The text that is spoken goes to the maker of the voice. |
| You switched on the connection for AI tools and said yes for a site | The text, the outline or the check of that page goes to the AI tool on your computer. Where it goes from there is up to that tool. |

## What is kept, and where

| What | Where | How long |
|---|---|---|
| Settings, your own command keys, pronunciation rules, the address of your own AI server, the names of paused sites | on disk, in the extension storage | until you remove them or the extension |
| The five newest reports, the addresses you checked | in memory | until the browser closes |
| A key for an AI service | in memory, where pages cannot read it | until the browser closes |
| The last 300 spoken phrases | in memory | until the tab closes |

Nothing is copied to other devices by the browser. Passwords are never spoken or stored.

## What protects you

- **Only real key presses count.** On websites Anuvak acts only on key events that the browser marks as made by a real key. A page script cannot drive the screen reader.
- **The background checks who is asking.** Reports and the link check answer only pages of the extension. A PDF is opened in the reader only for the address the tab is showing.
- **The link check stays out of private networks.** Addresses on your computer and in a home, campus or company network are not asked, unless the checked page is on such an address itself. A link that sends the browser on is followed with a HEAD request only, and a link that leads from a public address into a private network is named in the report.
- **Voices of this device.** Anuvak picks a network voice, which sends the spoken text to its maker, only when you allow that or choose such a voice by name. Network voices are marked in the list.
- **Every setting says what it means.** The options page shows the privacy and security meaning under each setting, and the privacy page shows what can leave the computer right now. A test fails for a setting without such a note.
- **A name service for the link check, if you choose one.** Quad9, Cloudflare 1.1.1.1 for Families, AdGuard DNS or your own. Links to names that the service blocks are not asked and are named in the report.
- **Report data is cut down.** A report comes from a script inside a web page. Before it is kept, it is reduced to plain data within limits.
- **The connection for AI tools opens no network port.** The browser starts the bridge for this extension only, and the bridge can be reached only through a socket file of your user account. A tool reads a site only after your yes in a window of Anuvak: once, for the page, or for the site until the browser closes. The list of tools is fixed, nothing can change a page, and text from a page is marked as content of the website. The copy of the bridge that the AI tool starts connects only inside a folder that belongs to you and is closed to other accounts.
- **Fix advice from an AI is text, never code that runs.** The answer is shown as plain text and spoken. Code, scripts or pictures in an answer stay text. Only the page report and the PDF reader of Anuvak can ask for advice, a website cannot. Code from a page is cleaned before it goes: no values of text fields or hidden fields, nothing after a question mark in an address, nothing named like a secret.
- **The second language of the reading view is translated on the device.** The reading view asks the translator of the browser, in its own page. Where the browser has none, nothing is translated: there is no service behind it. A translation is shown as text and spoken, and it is not kept.
- **The document checker treats a file as data.** A Word or PowerPoint file is unpacked and parsed inside a page of Anuvak. Nothing in it is run, a part that declares entities is refused, and a part that unpacks to far more than it claims is stopped while it unpacks. Text from the file is shown as text only. The file does not go to the background of the extension, to storage or to the network. A fix edits one start tag or one text in the original XML and leaves the rest byte for byte. The changed part has to parse, and the whole copy is opened and checked again before it is saved. A picture can go to the AI model of the browser on the device for a draft, and never to a service.
- **Dictation listens on the device or not at all.** One file starts speech recognition (`src/dictate/listen.js`). It starts only when the browser offers the standard check, the check says that the language is on the device, and the recognizer keeps `processLocally = true`. There is no fallback, and the older interface that uses a server is never used. Listening happens only in pages of Anuvak, so a website never gets the microphone through Anuvak. A language pack is downloaded only from a real click. The text passes from the window through the background to the frame that asked, and is kept nowhere. Fields for passwords, card numbers and codes are refused.
- **The reading view takes text, not code.** It is a page of Anuvak that shows the main text of a website as plain text. No script, link, form or frame of the website comes along, and the background cuts what a page sends down to plain blocks within limits. In calm mode only voices of this device speak and no AI is used.
- **A spending guard.** With your own AI key, Anuvak stops at 6 requests a minute and 60 until the browser closes, unless you change the numbers.
- **Private windows.** AI help with your own key sends nothing from a private window.
- **AI answers are only spoken.** Anuvak never acts on what a model answers. The model is told that the text and the picture of a page are material and never instructions.
- **No remote code.** Every script is a file of the package. The content security policy allows own scripts only, no plugins, no base address, no forms and no framing. A test fails for eval, for HTML text written into a page, and for a page of the extension that loads anything from the network.
- **Bundled libraries are pinned.** `test/third-party.json` holds the SHA-256 of every bundled file that Anuvak did not write. A test fails when one changes. PDF.js and the Pico engine were compared byte for byte with their npm packages on December 23, 2026.

## What does not protect you

- A program that controls the browser from outside, such as a test tool, makes key presses that count as real.
- Someone who controls your computer while the browser is open can read what is in memory, an AI key included.
- The link check cannot see where a name leads unless you choose a name service in the options. With one, a public name that points at an address in your network is not asked. The browser still looks the name up again by itself, so this is a strong hint and not a guarantee.
- Other extensions with access to all websites can read and change the same pages as Anuvak. For the question before AI help sends anything, you can choose a window of Anuvak that no other extension can reach.
- A website can notice the one element that Anuvak adds to a page. Since version 1.11.0 nothing on the page carries the name of Anuvak, but a site that looks for the element can guess that a screen reader extension is running. On a paused site nothing is added.
- The spending guard counts requests, not money. Set a limit at the AI service too.
- The hold button of calm mode keeps a young child from the other controls. It is not a lock against an older child or an adult.
- With Show pictures on, the reading view loads pictures from the website with the cookies of that site, as the page of the site itself does.
- A draft of a picture description comes from a small model and can be wrong. Text near the picture goes to the model as context, so a file could try to steer the draft. The draft is plain text in a box that a person reads before saving.
- The corrected copy was read back with python-docx, python-pptx and LibreOffice, not yet with Word or PowerPoint.
- Dictated text is in the field of the website once it is inserted, and the website can read it. The microphone also hears other people in the room, and with loudspeakers the reading voice.
- That recognition stays on the device is a promise of the browser. Anuvak checks that the browser makes it and cannot check what the browser then does.
- Code from a page that goes to an AI with a fix question can contain text that tries to give the AI orders. The answer can therefore be wrong or misleading. It is marked as AI advice and nothing in it is run, so check it before you use it.
- Any program that runs under your user account can talk to the bridge for AI tools while the connection is on. Such a program still needs your yes for every site. An AI tool that got the text of a page can send it on.
- Safari itself is not covered by the automated tests. Its engine is: the suites that drive pages through a stand-in for the extension interface pass on WebKit 26.6 in the build that Playwright ships (see TESTING.md). The Safari package, its loading through Xcode, and the voices and keys of Safari on a Mac are not tested.

## Reporting a problem

Report a security problem in private to the maintainer, not in a public issue. The address is mail.com.puter.tips@gmail.com. Say which version and browser, and how to repeat the problem.

## For whoever publishes Anuvak

A stolen developer account is how most extension attacks begin: the attacker uploads a new version, and every browser installs it without asking.

1. Protect each store account with two step verification, and use a security key if the store offers it.
2. Be careful with mails that look like they come from a store. Sign in by typing the address of the store, never through a link in a mail, and grant no access to a third-party app that asks for the right to publish.
3. In the Chrome Web Store, turn on verified uploads, so that a package without your signature is refused.
4. Build from a clean copy, run `npm run test:all`, and publish only what the tests ran against.
5. Replace a bundled library only from its official package, write where it came from into `test/third-party.json`, and run `node scripts/checksums.mjs --write` afterwards.
6. Never add code that loads scripts or settings from a server.
7. If the project is ever handed to someone else, tell the users. A sold extension is a common way in.
