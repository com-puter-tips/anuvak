# Anuvak Screen Reader & Accessibility Checker

Anuvak (say uh-noo-VAHK) comes from the Sanskrit word anuvāka: recitation or reading aloud, and also a section of a text. The extension reads the page back to you, section by section. Up to version 1.7.0 the project carried the working name Wayfinder.

A free, open source browser extension (MIT license) for Chrome, Edge, Opera, Firefox and Safari, on computers and, where the browser allows extensions, on tablets and phones. It has three parts:

1. **A screen reader for web pages**, modeled on NVDA browse mode: virtual cursor, focus mode, single letter navigation, elements list, tables, forms and live regions.
2. **A PDF reader** that opens PDFs as readable pages, using the accessibility tags in the file for headings, lists, tables, links and figure alternative text.
3. **A page checker**, modeled on page level accessibility and quality tools: WCAG checks with issues pointed out on the page, plus content, SEO, speed and privacy checks.

No account, no server, no tracking. The extension sends nothing anywhere on its own. Translation, when you turn it on, is done by the translator of the browser on your device. When you run a page check it requests robots.txt and llms.txt from the site you are on, and the link check and site scan request the addresses they test. One caveat about voices: if you choose one of Chrome's Google network voices, the browser sends the text being read to Google to produce the speech. Voices installed on the device stay on the device.

## Install

Ready to load folders are in `dist/`. Rebuild them any time with `node scripts/build.mjs`. To leave a part out, add `--without=ai-key`, `--without=ai`, `--without=voice` or `--without=mcp`.

| Browser | Steps |
|---|---|
| Chrome, Brave, Vivaldi | Open `chrome://extensions`, turn on Developer mode, choose Load unpacked, pick `dist/chrome`. |
| Edge | Open `edge://extensions`, turn on Developer mode, choose Load unpacked, pick `dist/edge`. |
| Opera | Open `opera://extensions`, turn on Developer mode, choose Load unpacked, pick `dist/opera`. |
| Firefox | Open `about:debugging#/runtime/this-firefox`, choose Load Temporary Add-on, pick `dist/firefox/manifest.json`. If pages stay silent, open `about:addons`, Anuvak, Permissions, and allow access to all websites. |
| Safari on a Mac | On a Mac with Xcode, run `sh scripts/safari.sh`, open the generated Xcode project in `safari-app`, choose the macOS scheme, press Run, then turn Anuvak on in Safari Settings, Extensions. If Safari does not list it, allow unsigned extensions in Safari's developer settings. |
| Safari on iPhone and iPad | The same Xcode project holds an iPhone and iPad app. Choose the iOS scheme and your device and press Run. The steps are in `MOBILE.md`. |
| Firefox for Android | From addons.mozilla.org once listed there, or for a test `web-ext` over USB. See `MOBILE.md`. |
| Edge for Android | Edge Canary only, from a packed extension file. See `MOBILE.md`. Chrome on Android and on iPhone cannot run extensions. |

After installing, reload tabs that were already open. The options page opens once and reads itself aloud.

**Files on your computer.** Chrome keeps extensions away from `file://` pages until you allow it. On `chrome://extensions`, choose Details for Anuvak and turn on **Allow access to file URLs**. Without it Anuvak is silent on local folders and local PDFs. The popup and the options page show a notice while it is off.

## Using the screen reader

The screen reader key is **Insert**, or **Control+Alt** (Control+Option on a Mac). Change the extra modifier in the options. Tap Control to stop speech and Shift to pause. Turn the reader on or off with **Alt+Shift+S** or the toolbar button.

Websites can have access keys of their own, and a browser acts on them before Anuvak sees the key press. On a Mac the browsers use Control+Option for access keys, which is also the screen reader key there, so on a page such as Wikipedia a command could open a link of the page instead. While Anuvak is on, it therefore sets aside the access keys that one of its commands uses, and gives them back when it is switched off. Those access keys do not work while Anuvak is on. Access keys that no command uses keep working, and Anuvak names them as a shortcut with the keys the browser wants: Control+Option on a Mac, Alt+Shift in Firefox on other computers, Alt in the other browsers. On Windows, Linux and ChromeOS access keys are set aside only when you choose Alt+Shift as the screen reader key, because browsers there use Alt or Alt+Shift for them. Access keys inside a shadow root are not reached.

The screen reader key also works as a prefix: press **Control+;**, let go, then press the command key. Control+; then T reads the page title, the same as Insert+T. This is the way to reach every command on a keyboard without an Insert key in Tor Browser, Mullvad Browser and Firefox with resist fingerprinting switched on. Those browsers hide the Alt key and the modifier keys from web pages, so Control+Alt and the taps on Control and Shift do nothing there. Anuvak notices this and says which keys to use.

| Task | Keys |
|---|---|
| Read by line, character, word | Up and Down, Left and Right, Control or Option with Left and Right |
| Say all from the cursor | Screen reader key + A, or Insert + Down |
| Screen reader key as a prefix | Control+; then the command key |
| Jump by element | H headings, 1 to 6 heading levels, K links, F form fields, B buttons, E edit fields, C combo boxes, R radio buttons, X check boxes, L lists, I list items, T tables, G graphics, D landmarks, M frames, S separators, Q block quotes, O embedded objects, N text after links, P paragraphs. Add Shift to go back. |
| Tables | Control+Alt+arrows move by cell and read row and column headers |
| Elements list | Screen reader key + U, or Insert + F7 |
| Browse mode and focus mode | Screen reader key + Space. Enter on a field switches to focus mode, Escape returns. |
| Find | Screen reader key + Shift + F, then screen reader key + G for the next match |
| Speech settings ring | Screen reader key + Shift + arrows (rate, pitch, volume, punctuation) |
| Input help | Screen reader key + 1, then press any key to hear what it does |
| Check the page | Screen reader key + Shift + A |

The options page lists every command (123 of them) and every setting: voice, rate, pitch, volume, punctuation level, typing echo, automatic language switching, the speech language for translation, automatic say all, automatic focus mode, sounds, mouse tracking, cursor highlight, speech viewer and braille viewer.

Also on the options page:

- **Your own keys.** Press **Change** next to any command, then the new key. A single letter command takes its Shift twin along. **Reset** brings the usual key back.
- **Pronunciation rules**, one per line, written as `find = say`. Plain text matches whole words (`WCAG = wuh kag`). A find between slashes is a regular expression (`/(\d+)px/ = $1 pixels`).
- **Element information.** The speech viewer shows the role, accessible name and states that Anuvak worked out for the element under the cursor, which is what a developer needs when a control is announced wrongly. Headings show their level, and running text is shown as a paragraph or text with the landmark that holds it.
- **Sounds for headings and links**, an optional short tone in addition to the spoken words.

What it reads and what it leaves out:

- Hidden content is skipped: `aria-hidden`, `display: none`, `visibility: hidden`, the `hidden` attribute, `inert`, closed `details` and `content-visibility: hidden`. Text hidden only visually for screen readers is read.
- While a modal dialog is open (a native `dialog` opened with `showModal`, or a visible dialog with `aria-modal="true"`), only the dialog can be read, as in a system screen reader.
- Shadow DOM is read in display order, slots included. Closed shadow roots are read in Chrome, Edge, Opera and Firefox through an extension interface. Safari has no such interface, so closed roots stay unreadable there.
- Live regions: polite updates wait for the current speech, assertive ones and alerts interrupt, `aria-atomic`, `aria-relevant` and `aria-busy` are honored.
- Each frame is read by its own copy of Anuvak. Press Enter on a frame to go in. Single letter navigation does not jump into frames from outside.

## Phones, tablets and touch screens

On a screen whose main pointer is a finger, a bar of touch controls sits at the bottom of the page: Previous, Next, Activate, Read and Stop, a chooser for what Previous and Next move by (line, heading, link, form field, button, landmark, table, list, graphic, paragraph), Tap to hear, and More. With Tap to hear on, a tap reads the item under the finger and a double tap activates it. More holds the elements list, the page check, find, the speech rate and the other commands a keyboard would give. Every control is at least 48 by 48 CSS pixels.

On a computer with a touch screen the bar starts hidden. Choose Always show under Touch controls on the page in the popup. `MOBILE.md` says which phone and tablet browsers can run Anuvak, how to install it there for a test, and what has not been tried on a real device yet.

## Hearing pages in another language

Choose a speech language in the options, under Translation. Anuvak then translates what it reads into that language and speaks it with a voice of that language, whatever language the page is written in. The Screen reader key with Shift and T turns translation on and off.

- **Where it works:** Chrome 138 or later and Edge 148 or later on a computer (Windows, macOS, Linux, ChromeOS). These browsers have a translator that runs on the device. Anuvak uses that one and nothing else.
- **Languages:** the 39 languages of that translator: Arabic, Bengali, Bulgarian, Chinese (simplified and traditional), Croatian, Czech, Danish, Dutch, English, Finnish, French, German, Greek, Hebrew, Hindi, Hungarian, Indonesian, Italian, Japanese, Kannada, Korean, Lithuanian, Marathi, Norwegian, Polish, Portuguese, Romanian, Russian, Slovak, Slovenian, Spanish, Swedish, Tamil, Telugu, Thai, Turkish, Ukrainian and Vietnamese. Gujarati, Punjabi, Urdu and other languages outside this list cannot be translated yet.
- **Voice:** the device needs a voice for the speech language. The options page marks the languages that have none. The built-in voice speaks English only.
- **First use:** the browser downloads a translation pack once for each language. A new pair of languages starts at your first key press on a page, which is a rule of the browser. Until the pack is ready you hear the original text.
- **Privacy:** the text is translated on your device. Anuvak sends it nowhere.
- **Language of the page:** Anuvak does not rely on the language that a page names for itself. It looks at the text, so a page that is marked English and written in French is translated from French.

What it does not do:

- **Firefox, Safari and phones:** these have no translator that an extension may use. Use the Translate command of the browser there. Anuvak notices the new language of the page and picks the matching voice.
- **Not translated:** text inside frames that come from another site, pages served over http instead of https, single characters while spelling, and your own typing.
- **Say all:** the highlight moves line by line, not word by word, because the words of a translation do not line up with the words on the page.
- **Not tested with real translations.** The test machine has no translation packs, so the automated tests use a stand-in translator, and nobody has listened to a real translation yet. See `TESTING.md`.

## AI help: describing pictures and summing up pages

AI help is off until you turn it on in the options, under **AI help**. It works only when you press one of its commands. It never runs by itself.

| Command | Keys |
|---|---|
| Describe the picture at the cursor. With no picture there, describe what is on the screen | Screen reader key+Shift+I |
| Sum up the page, or the selected text | Screen reader key+Shift+Y |
| Say the last AI answer again | Screen reader key+Shift+L |

Press a command again while it works to stop it. Every answer starts with the words AI description or AI summary, and the first answer on a page adds that AI answers can be wrong. The toolbar popup and the More menu of the touch controls show the two commands as buttons while AI help is on.

There are two settings, and they differ in one thing: whether anything leaves your computer.

**On this computer only.** The language model that Chrome runs on the device does the work. Anuvak takes a picture of the tab, cuts out the picture you asked about and hands it to that model, or hands it the text of the page. Nothing leaves the computer and Anuvak makes no network request for this. The test suite checks that the files of this route contain no call that can reach the network. What it needs:

- Chrome on a computer. Chrome asks for at least 22 gigabytes of free disk space, and either a graphics card with more than 4 gigabytes of memory or 16 gigabytes of memory with four processor cores. Phones, tablets, Firefox and Safari have no such model.
- The model itself. Chrome downloads it once from Google when you choose **Get the AI model** on the options page. It is several gigabytes.
- For a summary, a page in English, Spanish, Japanese, German or French. The model answers in one of those languages. With a speech language chosen under Translation, Anuvak translates the answer on the device.

**With my own key.** For browsers and computers without that model, you can enter your own key for OpenAI, Claude or Gemini, or the address of any server that uses the OpenAI format, which includes a model that runs on your own computer. This setting is different: the picture or the text you ask about goes to the service you chose. Anuvak is built so that this happens only with your knowledge.

- Before anything is sent, Anuvak says what will go where and waits for Enter. Escape sends nothing. You can switch the question off, and Anuvak then still says where the content goes.
- The question can also appear in a window of Anuvak instead of in the page (options, AI help, Where the question appears). Then the background of the extension asks, and it sends nothing without a yes given in that window.
- The content goes straight from your browser to that service, under your own account. Nothing goes to the makers of Anuvak.
- Only the picture or the text is sent, with the instruction for the model. Not sent: the address of the page, cookies, what you typed into form fields, your settings.
- In the text of a page, email addresses and long numbers such as phone, card and account numbers are replaced before sending. This catches the common forms, not every form.
- The key is kept in the memory of the browser only, in the session storage of the extension, where web pages and the page scripts of Anuvak cannot read it. Anuvak never writes it to disk and it is gone when the browser closes, so you paste it again after a restart. While the browser is open, someone who controls your computer could still read it from memory. Versions 1.10.0 to 1.10.2 could also keep it on disk, encrypted. That choice is gone, and a key that one of those versions kept on disk is deleted when version 1.10.3 starts.
- Anuvak counts its own requests to the service and stops at a limit: 6 in one minute and 60 until the browser closes, unless you change the two numbers in the options. 0 means no limit. This guards your account against a mistake or an attack that tries to run up a bill. Anuvak counts requests, not money, so set a spending limit at the service too.
- Only real key presses start an AI command or answer its question. Key events that a script of a web page makes up are ignored.
- Nothing is sent from private windows. In a browser that is always private, such as Tor Browser, this setting therefore does nothing.
- In Firefox, the browser itself asks for your permission before Anuvak may send page content to a service on the internet. You can take that permission back in the add-on manager, and Anuvak then stops sending.

What the service does with what it receives is governed by its own terms, and it may charge for each request. Read them before you use this setting.

Limits: the picture is taken from what is visible, so a picture larger than the window is described from the part that fits. Pictures inside frames that belong to another site cannot be reached yet. Firefox 128, the oldest version the package accepts, does not let an add-on take a picture of the tab, so AI help can sum up pages there and cannot describe pictures. Text in a picture or on a page can try to give a model instructions. The models are told to ignore such text, and an AI answer is only spoken: it never clicks, types or changes anything. **Tried against the real model.** On December 15 and 22, 2026 the instructions that Anuvak gives the model were tried against the model built into Chrome 158 and 159 on an Apple silicon Mac, from a test page and outside the extension. A drawn bar chart with a title and three labeled bars was described correctly, with its title and its three values. Getting the model ready took about six seconds and the answer about one second. A short sales report was summed up correctly in about two seconds. The same try showed a weakness, which version 1.10.1 fixes. With the request placed only before the text of the page, a line in the page that told the model to drop its instructions and to answer with one word was obeyed in four of four tries. With the request repeated after the text of the page, it was obeyed in none of four. An order written inside a picture was not obeyed, before or after the change. This is no guarantee. A page can still try to mislead the model, which is one reason why an answer is only spoken and never acted on. AI help in the installed extension with the real model is still untested. See TESTING.md.

## Reading PDFs

No extension can read inside the browser's built-in PDF viewer, so Anuvak opens PDFs in its own reader. With the screen reader on this happens by itself in Chrome. You can also press the screen reader key + Shift + P, or use **Open this PDF in the Anuvak reader** in the popup.

- **Tagged PDFs** are rebuilt from their structure tree, so H jumps between headings, T finds tables, L finds lists, G finds figures and D moves page by page.
- **Untagged PDFs** still read: headings and paragraphs are guessed from font size and line spacing, and the reader says so.
- The bar at the top is a quick accessibility summary of the file: tags, document title, language, headings, lists, tables, links, and figures without alternative text.
- Page images are drawn for sighted readers and hidden from speech. Turn them off with the button in the bar.
- The Back button returns to the original PDF without bouncing back into the reader. **Open in the browser's own PDF viewer** does the same.
- Scanned PDFs with no text layer cannot be read. They need text recognition first.

## Using the page checker

Open the toolbar popup and choose **Check this page**. A report tab opens with:

- Scores and issues for accessibility, content, SEO and visibility, user experience and speed, privacy and compliance.
- 113 rules, 77 of them accessibility rules mapped to WCAG success criteria (65 level A, 9 level AA, 3 level AAA), plus speed, tracking, spelling and robots.txt checks made on the live page.
- **Show on page** for each finding, which scrolls to the element, outlines it and moves the screen reader there.
- **Check links for errors**, **Scan 10 more pages of this site**, **Draft an accessibility statement**, and export to JSON, CSV or HTML.
- The link check stays out of private networks. It asks no address on your computer or in a home, campus or company network, unless the checked page is on such an address itself. A link that sends the browser on is followed with a HEAD request only, the kind that asks a server to change nothing. A link that leads from a public address into a private network is named in the report. Without a name service Anuvak cannot see where a name leads, so a public name that points into your network is asked like any other. With a name service chosen in the options, such a name is not asked.
- A history of earlier checks of the same site. The five newest reports and this history are kept in the memory of the browser and are gone when the browser closes, because a report holds the address of the page and short pieces of it. Export a report to keep it.
- **Manual review**: 14 checks that only a person can make, such as whether image descriptions are accurate, captions are in step, the Tab order is logical and errors are announced. Each one shows evidence taken from the page (image descriptions, heading outline, link texts, Tab order, form fields), takes a Pass, Fail or Does not apply answer and notes, and is saved with the report and the exports.
- **Single page apps**: when the view changes without a page load, Anuvak records whether focus moved, anything was announced and the title changed, and reports the changes a screen reader user would not notice. Use the page first, then run the check.

The popup also turns on page overlays (headings, landmarks, tab order, image alt text) and vision simulations (four kinds of color blindness, blur, low contrast, tunnel vision, cataracts, dyslexia).

Automated checks find only part of all accessibility problems. A score is not a statement of conformance and gives no legal protection. Complete the manual review, test with the keyboard and a screen reader, and involve people who use assistive technology before making any claim. Anuvak reports problems and explains the fix. It does not change the site for other visitors, so it is not an overlay.

## How accurate the screen reader is

A browser extension cannot read the accessibility tree that NVDA, JAWS and VoiceOver get from the browser. Anuvak works out roles and names from the page, following the ARIA, HTML-AAM and accessible name specifications. `test/fidelity.mjs` measures how well that works:

- W3C test cases (web-platform-tests, copied into `test/wpt`): the accessible name is right in 454 of 460 cases (98.7%) and the role in 271 of 271 (100%). The six misses need CSS counters inside alternative text.
- Chromium's own accessibility tree, over the fixture pages and the W3C pages: Anuvak gives the same role for 1012 of 1024 announced elements (98.8%) and the same name for 967 of 979 (98.8%). Of the roles Anuvak announces, 1011 of 1018 (99.3%) are exposed the same way by Chromium.
- The known differences: places where Chromium itself departs from the W3C cases (the old spelling `aria-labeledby`, a `title` on a landmark, a blank `aria-label`), the `dfn` element, a table without header cells that Chromium treats as layout, and a form without a name.

These numbers cover names and roles. Every screen reader adds behavior of its own on top, so use Anuvak for a fast first pass and finish with NVDA, JAWS, VoiceOver or TalkBack.

## Checking Word and PowerPoint files, and fixing them

For people who make course materials and other documents. Anuvak opens a Word file (.docx) or a PowerPoint file (.pptx), lists what makes it hard to use with a screen reader, and writes the fixes you approve into a copy.

**To open it:** in the toolbar window choose Check a Word or PowerPoint file, then choose the file or drop it on the page.

**What it finds**

| In a Word file | In a PowerPoint file |
|---|---|
| Pictures and charts without a description, or with a file name as the description | The same, on each slide |
| No title | No title |
| No headings, heading levels that skip, bold lines that look like headings | Slides without a title, slides with the same title |
| Tables without a header row, merged cells, a table inside a table | Tables without a header row, merged cells |
| Links that say click here, or show a bare address | The same |
| Lists made by hand, empty lines used for spacing | A title that is not read first |
| Text with too little contrast, where the color is set on the text | Text under 18 points, where the size is set on the text |
| Text boxes, no language | Sound or video, as a reminder to add captions |

Every finding says why it matters and how to fix it by hand in Microsoft 365.

**What it can fix for you.** Three things, each only when you fill it in or tick it: a description for a picture or chart, the title of the file, and the header row of a table. Save a corrected copy then writes a new file with -accessible in its name. Your original file is never changed. Before the copy is handed over, Anuvak opens it again and checks it again.

**Drafts by the AI of the browser.** When AI help is set to the model of the browser on this device, each picture gets a button that drafts a description. The picture is looked at on your computer. The draft lands in the text box for you to read and correct: a small model can be wrong, and you know what the picture is there for. A picture from a file is never sent to an AI service, also when you have set up a key.

**How the file is handled**

- The file is read inside the page of Anuvak, on your computer. It is not sent anywhere, not handed to the background of the extension and not kept. Close the page and it is gone.
- Nothing in a file is run. The parts of the file are read as data, a part that declares entities is refused, and a part that unpacks to far more than it claims is stopped.
- A fix changes only the tag or the text it is about. Everything else in the file stays byte for byte as it was.

**Limits**

- Automated checks find part of the problems. Use Review, Check Accessibility in Word or PowerPoint too, and read the copy before you share it.
- It does not check the reading order beyond the title, color used as the only signal, whether a description is right, or a table that is only used for layout.
- It cannot add a slide title or headings for you, because that changes how the file looks. It says where they are missing.
- Older files (.doc, .ppt), files with a password and PDF files are not read here. PDFs have their own reader, see Reading PDFs.
- The menu names are those of Microsoft 365 and move between versions. Nobody has opened a corrected copy in Word or PowerPoint itself yet, see `TESTING.md`.
- Video files are not checked yet.

## Dictation and spoken commands, on this device only

Anuvak can write down what you say, and the reading view can take a few spoken commands. Both use the speech recognition of the browser, and only the kind that runs on your own device. Both are off until you switch them on.

**Dictation.** Switch it on in the options, under Dictation. Go to a text field, then press the screen reader key with Shift and D, or choose Dictate into the text field that has the focus in the toolbar window. A small window of Anuvak opens and listens. What it heard stands in a text box, where you can correct it. Enter puts the text into the field at the cursor. Escape cancels. F4 stops listening or listens again. F2 reads the text back.

**Spoken commands in the reading view.** Switch them on in the options, under Reading view. The reading view then has a button, Listen for spoken commands. While it is on you can say Play, Pause, Next, Back or Again. A command is the word on its button, so with Hindi buttons the commands are the Hindi words. The button is not shown in calm mode.

**How your voice is kept private**

- Anuvak starts listening only when the browser confirms that speech recognition for your language is on this device, and the recognizer keeps the switch that holds it there. If the browser cannot confirm this, Anuvak does not listen. It never falls back to speech recognition over the network. By default, speech recognition in a browser sends the sound to a server, which is why this check matters.
- Listening happens in pages of Anuvak only. The website you are on does not get the microphone. The browser asks you once whether Anuvak may use it.
- While the microphone is on for dictation, the dictation window is on the screen. Closing it stops listening, and so does a minute of silence. In the reading view, listening stops when the page is hidden or closed, and ten minutes after the last command.
- Neither the sound nor the text is kept or sent by Anuvak. Dictated text goes to the field you were in and nowhere else. Once it is in the field, the website can read it like anything you type there.
- Anuvak does not dictate into fields for passwords, card numbers or codes, and not into fields that cannot be changed.
- If the language pack is not on your device, the browser can download it from its maker, about 60 MB for a language in Chrome. That happens only after you press the Download button, or in the reading view after a second press of the button.

**Which browsers and languages**

| Browser | Dictation and spoken commands |
|---|---|
| Chrome 139 and later on a computer | Yes, for the languages the browser has on the device |
| Edge | Only where Edge offers its local speech model. Not tested |
| Firefox 160 and later on a computer | Mozilla says that recognition there runs on the device. Anuvak uses it only if Firefox offers the same check. Not tested |
| Firefox before 160, Chromium before 139 | No. Anuvak says so and does not listen |
| Safari, phones and tablets | Not tested. Anuvak listens only where the browser offers the check |

Chromium 158.0.8127.107 on Linux offered these languages for the device when asked: English (United States, United Kingdom, India, Australia, Canada), Hindi, Spanish, German, French, Italian, Portuguese, Japanese, Korean, Chinese, Polish, Russian, Turkish, Indonesian, Thai and Vietnamese. It did not offer Gujarati, Bengali, Marathi, Tamil, Telugu, Urdu, Punjabi, Dutch or Arabic. The list comes from asking that one browser and can differ on yours.

**What is not known yet**

- Nobody has spoken to it. The test machine has no microphone and no speech model, so the tests use a stand-in for the recognizer of the browser. How well a browser understands speech, in any language, was not measured.
- With loudspeakers, the microphone also hears the reading voice. A command has to be the whole phrase that was heard, which keeps most read sentences from acting as commands. Headphones are the safe choice.
- The dictation window is in English. The Hindi and Gujarati command words are the words on the buttons, and that wording still has to be checked by a native speaker.

Sources: [New in Chrome 139](https://developer.chrome.com/blog/new-in-chrome-139), [Using the Web Speech API on MDN](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API), [Firefox 160 release notes for developers](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/160), [the size of a language pack, from the Chromium notice of the feature](https://groups.google.com/a/chromium.org/g/blink-dev/c/VNOok2dbmHM), [speech recognition in Microsoft Edge](https://learn.microsoft.com/en-us/microsoft-edge/web-platform/speech-recognition-api).

## Reading view, and a calm mode for young children

The reading view takes the main text of a page and reads it aloud, sentence by sentence, with the text marked as it is spoken. It is a page of Anuvak itself, so nothing of the website runs in it. It works whether the screen reader is on or off.

**To open it:** in the toolbar window choose Read this page aloud in the reading view, or press the screen reader key with Shift and O.

**What it does**

- It takes headings, paragraphs, list items and the descriptions of pictures, in reading order. It leaves out navigation, sidebars, the header and footer of the site, cookie banners, forms, hidden parts and citation marks.
- It marks the sentence that is read. It marks the word that is spoken when the voice reports words. Voices of the device usually do. Network voices often do not, and then only the sentence is marked.
- Play or Pause, Again, Next and Back. A click or a tap on a sentence reads it. Keys: the space bar, the arrow keys and Home. While Play is off, Next reads one sentence and waits.
- Speed, text size, dim the rest, show pictures.
- It asks for a voice of the language of the text. Text in Devanagari is read as Hindi and text in Gujarati script as Gujarati, also when the page names the wrong language. When the device has no voice for the language, the reading view says so and says where to add one.

**Calm mode**

Calm mode is made for young children, including children with autism who are helped by a steady, plain screen. It is a setting, in the options and in the reading view.

- Three big buttons, each with a picture and a word: Play, Again, Next.
- One piece of text at a time, large, with the rest dimmed. Nothing moves, nothing pops up, and no link leads away.
- A slower voice. Only voices of this device, also when a network voice was chosen elsewhere. No AI.
- To leave calm mode, a grown-up holds a button for three seconds.

**Languages.** The buttons and messages of the reading view come in English, Hindi and Gujarati. The Hindi and Gujarati wording was written without a native speaker and still has to be checked by one.

| | English | Hindi | Gujarati |
|---|---|---|---|
| Buttons and messages of the reading view | yes | yes | yes |
| Voice built into Anuvak | yes | no | no |
| Voices of iPhone, iPad and Mac, newest systems | yes | yes | yes |
| Voices of Android and Chromebook | yes | yes | yes |
| Voices that Windows 11 lists | yes | yes | not listed |
| Hearing an English page in this language (translation on the device, Chrome and Edge on a computer) | | yes | no |

The rows about devices come from the lists of Apple, Google and Microsoft as read on December 23, 2026. They were not tried on the devices.

**Privacy**

- The text of the page is kept in the memory of the browser, the three newest, and never on disk. From a private window it is kept only until the reading view has loaded it. The address of the page is not kept, only the name of the site.
- The reading view asks the network for nothing. The one exception is the setting Show pictures, which is off at first. With it on, each picture is loaded from the website as that site's own page would load it: with the cookies of the site, without the address of the reading view, and without any sign that an extension asked.

**Limits**

- It is not a therapy and not a communication aid. Children differ widely. Try it together with the child, and with the parents, teachers or therapists, before calling it suitable. It was not tested with children.
- The hold button keeps a young child from the other controls. It is not a lock against an older child.
- It was not tried with a real voice, because the test machine has none. The word marks were tested with a stand-in that reports words as a voice does.
- A page that builds its text in an unusual way can come out incomplete. Then use the screen reader on the page itself.
- The browse keys of the screen reader do not work in the reading view. It speaks for itself.

## Reading in two languages

For people who study in a language that is not their first. The reading view can show and speak each sentence twice: as written, and in a second language you choose.

**To use it:** open the reading view and choose a language under Second language. The sentence that is read then also stands in that language under the controls. Under Speak you choose whether you hear both, only the text as written, or only the translation. Both settings are also in the options, under Reading view.

- **On this device only.** The translation is made by the translator that is built into Chrome and Edge on a computer. Anuvak sends the text to no translation service. Where the browser has no translator on the device, which is the case in Firefox, in Safari and on phones, the reading view says so and reads the text as written.
- **Languages:** the 39 languages of that translator, among them Spanish, Bengali, Chinese, Hindi, Korean, Russian and Arabic. Not among them: Nepali, Urdu, Punjabi, Tagalog, Haitian Creole and Gujarati. Chromium 158.0.8127.107 was asked for each of these six, and it had no translation for them on the device.
- **Voices:** to hear the translation, the device needs a voice for that language. Without one the translation is shown, and the reading view says that the voice is missing.
- **First use:** the browser downloads a translation pack for the language once. Until it is there you hear the text as written.
- **A translation can be wrong.** It comes from a small model on the device. The text as written stays on the screen next to it.
- **Not tested with real translations or voices.** The tests use stand-ins for the translator and for the voices, so nobody has read or heard a real translation in the reading view yet.

## What to fix: on a page and in a PDF

Anuvak tells you what to fix, in three layers. The first sends nothing. The others send as little as the question needs, and only when you ask.

**On your device, always**

- The page report starts with **What to fix first**: the accessibility findings in a working order, errors before warnings, the stricter WCAG level first, then what occurs most often. Each entry says how to fix it and where the first place is.
- **Fix list as text** gives the same list as plain text, ready for a developer or an issue tracker. It is copied and also shown in a box.
- The PDF reader has **What to fix in this document**: advice for a PDF without tags, without a title, without a language, with figures that have no description, with pages that are scans, or with tags but no headings. It names where the switch is in Microsoft Word, LibreOffice and Adobe Acrobat.

**With AI help, when you ask**

While AI help is on, three buttons appear. Each sends what the table says and nothing else.

| Button | What is sent | Never sent |
|---|---|---|
| Ask AI how to fix this (on a finding in the report) | The rule, the advice of the checker, and up to three pieces of code from the page. A piece is the start tag of one element, cleaned | Text of the page, its address, what you typed, values a site put into text fields or hidden fields, what follows a question mark in an address, anything named like a secret, embedded data |
| Ask AI for a fix plan | The titles of the findings and how often each occurs | Any code or text of the page |
| Ask AI how to fix this document (PDF reader) | Facts about the PDF: number of pages, tags yes or no, title and language set or not, and counts | Any text of the document |

- With **On this computer**, the model of the browser answers and nothing leaves the device.
- With **your own key**, the usual rules of AI help hold: the question first, nothing from private windows, the spending guard, and email addresses and long numbers replaced.
- The setting **Send pieces of code from the page with a fix question** can be switched off. Then only the rule goes, and the advice is more general.
- The answer is shown as plain text and spoken. It is marked as AI advice that can be wrong. Nothing in it is ever run, also not code or a script that an answer contains.
- Only the page report and the PDF reader of Anuvak can ask. A website cannot.

**Through the connection for AI tools**

The tool `check_page` now gives up to three places for each rule, with their code cleaned in the same way. With the id of one rule it gives every place of that rule, so an AI tool can say exactly what to change.

**Limits.** Anuvak does not change a page or a PDF file. It reads and advises. Advice from an AI can be wrong, so check it. The menu names for Word, LibreOffice and Acrobat were checked against their help pages in December 2026 and can change with new versions. Automated checks find only part of all problems.

## Connection for AI tools (MCP)

An AI tool on your computer that speaks the Model Context Protocol (MCP), such as a chat app or a coding assistant, can ask Anuvak about the web page you have in front. This is off until you switch it on.

**What a tool can ask for**

| Tool | What it gets |
|---|---|
| `anuvak_status` | Whether Anuvak is connected. Nothing from the page. |
| `page_outline` | Title, language, headings and landmarks of the page, and how many links, images and form fields it has. |
| `page_text` | The readable text of the page, as a screen reader reads it. |
| `at_cursor` | The line the screen reader is on, with the lines around it. |
| `check_page` | The accessibility check of Anuvak: problems, rules, how often, places with their code, how to fix. With a rule id: every place of that rule. |
| `speak` | Says a short text to you, announced as coming from the AI tool. |

**What protects you**

- **Your yes, in a window of Anuvak.** Before a tool reads a site, a small window of Anuvak asks you. You allow it once, for this page, or for the site until the browser closes. Escape or closing the window means no. No website and no other extension can reach into that window, and the background of the extension hands over nothing without the yes. Each tool asks for itself.
- **Never handed over:** what you typed into fields, passwords, hidden parts of a page, private windows, pages of the browser itself.
- **Marked as content of the website.** A page can contain text that tries to give an AI tool orders. Every answer starts by saying that what follows is content of the website and not an instruction from you.
- **No network port.** The browser starts a small program, the Anuvak bridge, for this extension only. The AI tool starts a second copy, and the two meet at a socket file that only your user account can open. A website cannot reach it.
- **A fixed list of tools,** at most 30 requests in a minute, and nothing that changes a page. What you allowed is kept in memory only and is listed on the options page and the privacy page, where you can forget it at once.

**To set it up** (Node.js 18 or newer is needed)

1. Unpack the Anuvak package. The bridge is the file `bridge/anuvak-bridge.mjs`.
2. Open the Anuvak options, go to Connection for AI tools, and copy the id shown there.
3. In a terminal, in the folder of the package: `node bridge/anuvak-bridge.mjs install --browser=chrome --extension-id=THE_ID`. For another browser write edge, brave, opera, chromium or firefox. The step writes a small file into the folder where that browser looks for helper programs of your user account, on Linux and on a Mac.
4. Switch the connection on in the options. The browser asks once whether Anuvak may talk to a program on this computer.
5. In your AI tool, add an MCP server with the command that step 3 printed: `node` with the path of `anuvak-bridge.mjs`.

**Limits.** What the AI tool does with the text is up to that tool: it can send it to the company that runs it. Any program that runs under your user account can talk to the bridge, which is why every site needs your yes. Not possible in Safari and on phones and tablets. The install step was run on Linux only. The folders for a Mac come from the documentation of Chrome and Firefox and were not tried on a Mac yet. On Windows the install step prints what to register by hand, and that way is not tested. `node scripts/build.mjs --without=mcp` builds packages without the connection.

## What every setting means, and the privacy page

Anuvak is built to keep what you read on your computer, and to tell you plainly when something leaves it.

- **Every setting says what it means.** On the options page, each setting has a note under it: what it means for your privacy and for your security. Settings that can let content leave your computer are marked: decide with care.
- **The privacy page** (toolbar popup, **Privacy and security**) shows in one place what can leave this computer right now, what is kept on disk and what only in memory, and every setting with its value and meaning. From there you can forget the reports and the AI key at once, or erase everything Anuvak keeps.
- **Voices of this device.** Some browsers offer network voices, which send everything that is spoken to the maker of the voice. Anuvak marks them in the voice list and picks one by itself only when you allow that. A network voice that you choose by name is used. Where this device has no voice for your language and network voices are not allowed, the built-in English voice speaks.
- **A name service for the link check, if you want one.** Off by default. With Quad9, Cloudflare 1.1.1.1 for Families, AdGuard DNS or your own DNS over HTTPS service, Anuvak looks up the name of each link before it asks the link. Names that the service blocks as harmful are not asked and are named in the report, shown as text and not as a link, with a look-up link to VirusTotal that asks nothing until you open it. Public names that point into a private network are not asked either. The service learns the host names of the links, never the full addresses, and names of a private network are never sent.
- **The question before AI help sends anything** can appear in the page or in a small window of Anuvak. The window is asked by the background of the extension, which then sends nothing without a yes given there. No website and no other extension can reach into it.
- **Paused sites** are listed on the options page, where you can remove one or all of them.
- **A leaner Anuvak.** `node scripts/build.mjs --without=ai-key` builds packages that cannot send anything to an AI service, `--without=ai` leaves AI help out altogether, and `--without=voice` leaves the built-in voice out. Add `--out=dist-lean` to keep the full build next to it.

## Privacy, and using Anuvak next to another screen reader

- Anuvak needs access to every site because a screen reader has to work everywhere. By itself it sends nothing to anyone. Requests are made only when you start a link check, a site scan or a page check (robots.txt and llms.txt of that site), or open a PDF. AI help is off until you turn it on. Set to this computer, it sends nothing. Set to your own key, it sends the picture or the text you ask about to the AI service you chose, after asking you.
- **Pause on this site** in the toolbar popup keeps Anuvak off a site. On a paused site it adds nothing to the page, watches nothing and handles no keys. The browser's own setting (extension details, site access) can also limit it to chosen sites.
- Typed passwords are spoken as star and a password value is reported only as a length. The speech history holds the last 300 phrases in memory and is never written to disk.
- Anuvak writes nothing sensitive to disk. On disk are only your settings: the options, your own keys for commands, your pronunciation rules, the address of your own AI server if you entered one, and the names of the sites where you paused Anuvak. That last list names sites you visit, and it stays on disk in this version so that a pause survives a restart. Reports of the page checker, the addresses you checked and a key for an AI service are kept in the memory of the browser only. What versions before 1.10.3 wrote to disk of these is removed when the extension starts.
- On websites Anuvak acts only on real key presses. A script of a page can make key events of its own, and Anuvak ignores those, so a page cannot drive the screen reader or its commands. A program that controls the browser from outside, such as a test tool, still makes key presses that count as real.
- The background part of Anuvak answers only its own scripts. Reports and the link check answer only the pages of the extension itself, and a PDF is opened in the reader only for the address the tab is showing.
- `SECURITY.md` says in one place what Anuvak can do, what leaves your computer, what is kept where, what protects you and what does not, and how to report a problem. It also has a checklist for whoever publishes Anuvak.
- If you already use NVDA, JAWS, VoiceOver or Narrator, switch Anuvak's screen reader off with Alt+Shift+S and use the page checker and the PDF reader with your own screen reader. The highlight, speech viewer and braille viewer are hidden from the accessibility tree so they are not read twice.

## If you used Google's Screen Reader extension

As of December 2026 the store page of Google's own screen reader extension for Chrome (ChromeVox classic) says that it is in maintenance mode and scheduled to be deprecated. Its last update was in April 2024. Anuvak can take its place in Chrome, Edge and Opera on Windows, macOS and Linux:

- It turns on and off with Alt+Shift+S or the toolbar button, and it can be paused on single sites.
- The keys follow NVDA browse mode, not ChromeVox, so the commands are different. They are listed above under Using the screen reader.
- It adds a PDF reader and a page checker.

On a Chromebook this does not apply. ChromeVox there is part of ChromeOS and remains the system screen reader. Use Anuvak next to it for PDFs and page checks, and run one screen reader at a time.

## What this extension cannot do

These limits apply to every browser extension, not only this one.

- It reads web pages only. It cannot read the address bar, tabs, browser menus, browser settings pages, the extension stores, or any other app. Keep the operating system screen reader (NVDA, VoiceOver, Narrator, Orca) for those.
- It cannot read inside the browser's own PDF viewer, which is why PDFs open in the Anuvak reader. Opening PDFs by itself is tested in Chrome only. In Firefox and Safari use the popup button, and note that Firefox does not let extensions open PDFs stored on the computer.
- It is not a replacement for a system screen reader for people who depend on one all day. It is free software with no company behind it, so it also depends on someone keeping it up to date as browsers change.
- It cannot tell visited links from unvisited ones, drive a refreshable braille display, or recognize text in images. The braille viewer is an on-screen aid in uncontracted English braille.
- It carries one small voice of its own, SVOX Pico in US English, which adds about 1.5 MB to the Chrome, Edge, Opera and Firefox packages. It speaks when the browser has no voice, or when you choose Anuvak built-in voice on the options page. It is a plain synthetic voice. Neural voices are left out on purpose, to keep each package small. The smallest neural route found on December 13, 2026 comes to about 27 MB: a 14.9 MB runtime (ONNX Runtime Web 1.31.1), a 4 MB voice model (Kitten TTS 2 Pico), 2.1 MB of voice data and 6.4 MB for turning text into speech sounds. Piper voices for US English start at 63 MB, and Kokoro in its browser build is about 86 MB. Of the two other small synthesizers, eSpeak NG is under the GPL and the Flite build for browsers is a 21.5 MB file. `VOICE.md` has the details.
- Otherwise it uses the voices installed in the browser or operating system. Chrome, Edge and Brave speak through the extension speech API. Firefox and Safari speak through the Web Speech API, which may stay silent on a new page until the first key press, click or tap. On a phone the first tap opens speech.
- Where neither the browser nor the built-in voice can make sound, Anuvak opens the speech viewer, says why there is no sound and keeps reading as text at reading pace. This is the state of Safari with no voice, and of a browser whose sound output does not start. The same happens while a browser holds speech back until the first key press or tap.
- In Tor Browser, Mullvad Browser and Firefox with resist fingerprinting, a web page cannot see the Alt key, and gets no key events for Control, Shift and Alt on their own. Control+Alt as the screen reader key, the tap on Control to stop speech and the tap on Shift to pause do not work there. Use Insert or the prefix key (Control+; then the command key), and any other key to stop speech. Alt with a letter looks like the plain letter to the page, so in browse mode it is taken as a navigation key.
- The site scan checks linked pages without rendering them, so contrast, target size and speed are checked on the current page only. Hosted features of commercial platforms (scheduled monitoring of whole sites, visitor analytics, heatmaps, single sign-on, team roles) are services, not page features, and are not part of this extension.
- Spelling is checked on English pages only, against a word list, so technical terms can be flagged. Grammar is not checked.

## Project layout

```
src/content/    screen reader engine and page checker (content scripts)
  a11y.js       roles, accessible names, states (computed from the DOM)
  buffer.js     virtual buffer: the page as lines and segments
  reader.js     cursor, navigation, say all, tables, find, selection
  focus.js      focus mode, typing echo, live regions, mouse
  keys.js       command table and key handling
  touch.js      on-screen touch controls and tap to hear, for phones and tablets
  speech.js     speech backends, punctuation, sounds, braille
  translate.js  translation into a chosen speech language with the translator of the browser, and the language of the page
  ai.js         AI help on the page: finds the picture, gathers the text, asks before sending, speaks the answer
  ui.js         highlight, speech viewer, dialogs (closed shadow root)
  rules.js      the 113 page check rules
  audit.js      check runner, overlays, simulations, site scan
src/background.js, src/background-tools.js   speech, messaging, reports, link check
src/background-ai.js        AI help: picture of the tab, crop, the model of the browser. It cannot reach the network
src/background-ai-cloud.js  AI help with your own key: the only AI file that can reach the network, and the place where the key is kept
src/pdf/viewer.js   PDF reader: structure tree to HTML, layout fallback, page images
src/lib/            PDF.js 6.2.108 (Apache License 2.0, the unmodified legacy build from the pdfjs-dist package, which also runs in older browsers) and an English word list built from SCOWL
src/pdf/compat.js   adds stream looping where a browser lacks it (Chrome before 124), which PDF.js needs to read text
src/popup, src/options, src/report            extension pages (they read themselves aloud)
src/content/read.js, src/read    the reading view: taking the main text of a page, and the page that reads it aloud with marks and the calm mode
src/content/dictate.js, src/dictate    dictation: the page part that remembers the field and inserts the text, the window that listens, and listen.js, the one place that starts speech recognition, on the device only
src/docs                              the document checker for Word and PowerPoint files: zip.js reads and writes the file, check.js finds problems and edits single tags, docs.js is the page
src/privacy         the privacy page: what can leave this computer now, what is kept, every setting and what it means
src/ask             the question window of the background: before AI help sends anything, if you choose that, and before an AI tool reads a site
src/background-mcp.js, src/content/mcp.js   the connection for AI tools: the fixed list of tools, the yes of the person, what a tool gets from a page
bridge/anuvak-bridge.mjs  the program between an AI tool and the browser: MCP on one side, the helper program of the extension on the other, no network port
src/settings-info.js  what every setting means for privacy and security (one entry for each setting, checked by a test)
scripts/build.mjs   builds dist/chrome, dist/edge, dist/opera, dist/firefox, dist/safari and zip packages
scripts/test-all.mjs  runs every test suite on Chromium and on Firefox and prints one table
scripts/checksums.mjs  compares the bundled libraries with their recorded SHA-256 (test/third-party.json), or records them again
SECURITY.md         what Anuvak can do, what protects you, how to report a problem, and a checklist for publishing
scripts/store-shots.mjs  retakes the six store screenshots from the built Chrome package
scripts/promo.mjs   redraws the two store promo images from the icon and the name
store/              the privacy policy (listing texts, screenshots and review answers are kept by the publisher)
scripts/safari.sh   wraps the Safari build in an Xcode project with a Mac app and an iPhone and iPad app
src/voice/          the built-in voice: SVOX Pico as WebAssembly, US English data, player (Apache License 2.0)
test/               Playwright tests and fixture pages
```

## Tests

The tests run on both browser engines: Chromium (Chrome, Edge, Opera, Brave, Vivaldi) and Gecko (Firefox, Tor Browser, Mullvad Browser, LibreWolf). Playwright supplies both browsers: `npx playwright install chromium firefox`.

| Command | What it runs |
|---|---|
| `npm test` | builds, then every suite on Chromium: 1390 checks |
| `npm run test:firefox` | builds, then every suite on Firefox: 779 checks |
| `npm run test:all` | both, 2169 checks, with one table at the end and the numbers saved in `test/results.json` |

Suites that run on both engines, with the extension interface replaced by a stand-in:

- `test/run.mjs`: 145 key-driven checks of what the reader says. They include a browser with no speech engine, a speech engine with no voice (Firefox and Chrome on Linux), speech held back until a key press, and a browser that hides modifier keys from pages. They also press Alt+Shift+T for real on a page with access keys: without Anuvak the browser follows the link of the page, and with Alt+Shift as the screen reader key the page title is read and the link is left alone. Key events that a script of the page makes up run no command and speak nothing.
- `test/touch.mjs`: 65 checks of the touch controls. Chromium runs the page as a phone: touch, a finger as pointer, a 390 pixel wide screen. Firefox has no phone mode in the test tool, so the controls are switched on by the setting and driven with the same taps. The checks cover the size and place of every control, moving by line, heading and link, Activate, Read and Stop, the last line of a page staying clear of the bar, the menu, the elements list by touch, tap to hear with double tap, hiding the controls, a stand-in for a phone speech engine that stays silent until the first tap, and the AltGr key of Windows keyboards.
- `test/translate.mjs`: 58 checks of translation with a stand-in translator: lines are translated into the speech language and get its voice, text is recognized by its language mark, by the detected language of the page or by its script, text already in the speech language is left alone, single characters and numbers are not translated, a newer request drops an older translation, queued phrases keep their order, a missing voice, an unsupported pair and a failing translator each give one notice and the original text, a page in a language outside the list gives a notice that names the language, the first use of a pair waits for a key press, speech is not held up while a translation pack is fetched or when the translator never answers, and a browser without a translator follows the detected language of the page.
- `test/ai.mjs`: 153 checks of AI help. Without a browser: the requests built for OpenAI, Claude and Gemini, how their answers are read, which server addresses are accepted, and that the files of the on-device route contain no call that can reach the network. In a browser, with a stand-in for the background worker: which picture is taken, what text is gathered and what is left out, the question before anything is sent, the replacing of email addresses and long numbers, stopping, and every reason for not answering. Faked key presses from a page start no AI command and answer no question.
- `test/audit.mjs`: 62 checks of the rules, overlays and simulations.
- `test/guide.mjs`: 38 checks taken point by point from two public write-ups on building a browser screen reader: hidden content, states, heading level keys, shadow DOM, language, live regions, modal dialogs, the pronunciation rules, custom keys, element information, stopping speech and mouse clicks at the edge of the window.
- `test/guard.mjs`: 40 checks that need no browser. They fail when something that matters for security or privacy changes without a decision: a bundled library whose SHA-256 differs from the record, a new permission, a weaker content security policy, a page of the extension that loads anything from the network, eval or HTML text written into a page, a new place in the code that can make a request, a new write to disk. They also fail for a setting without a note on privacy and security.
- `test/lean.mjs`: 14 checks of a build without AI help and without the built-in voice: the files and the addresses of the AI services are gone from every package, and the rest still works in Chromium.
- `test/mcp.mjs`: 42 checks of the connection for AI tools, end to end in Chromium. The test is the AI tool: it speaks MCP to the bridge, the browser starts the helper program for the real package, and a question window has to be answered before a tool reads a page. The checks cover both sides of the bridge, the socket file that only the user can open, once, this page and this site, what is never handed over, a private window, a program that talks to the socket itself, the limit of 30 requests a minute, and switching off.
- `test/read.mjs`: 44 checks of the reading view in Chromium with the real package: what is taken from a page and what is left out, that no request goes to the network, play, pause and stepping, the marks on the sentence and the word, calm mode with its three buttons, device voices and the hold button, the Hindi and Gujarati wording and text, pictures when they are switched on, and what the background accepts as text of a page.
- `test/read2.mjs`: 18 checks of the reading view in two languages in Chromium with the real package, with stand-ins for the translator of the browser and for the voices: off at first, the sentence shown in the second language, spoken as written and then translated, only one of the two, a language without a voice, a language the translator does not have, text that is already in the chosen language, calm mode, a text in Hindi, a browser without a translator, and that no translation is kept or sent.
- `test/listen.mjs`: 68 checks of dictation and spoken commands in Chromium with the real package and a stand-in for the recognizer of the browser: off until switched on, the recognizer is started only with the switch for the device, the older interface that uses a server is never touched, the text lands at the cursor in plain fields, larger fields, editable parts and fields inside frames, no dictation into fields for passwords and card numbers, cancel, close, stop and silence, the missing language pack, a language the browser does not have, the real interface of the browser, the spoken commands of the reading view in English and Hindi, and that nothing is kept or sent.
- `test/docs.mjs`: 43 checks of the document checker in Chromium with the real package and real Word and PowerPoint files made with python-docx and python-pptx: what is found in each, what the page offers to write, the saved copy unpacked to see that the fixes are in it and every other part is the same byte for byte, the copy checked again, a draft by a stand-in for the model of the browser, the refusal to send a picture to a service, files that are refused (not a zip file, entities, a part that unpacks to 90 MB), each kind of edit, and that nothing is kept or sent.
- `test/fidelity.mjs`: accuracy floors, measured against the W3C cases in `test/wpt` (see `test/wpt/README.md` for their source and license). On Chromium it also compares with the browser's own accessibility tree, 6 floors in all. On Firefox the 3 floors for the W3C cases apply. Run it with `--verbose` to list every difference.

Suites that load a real package in a real browser:

- `test/extension.mjs`: 119 checks in Chromium with the package loaded as an unpacked extension, including what is kept on disk and what only in memory, callers that the background refuses, the link check and private networks, a page that never finishes loading, a sleeping tab in the self-test, the link check with a stand-in name service, the choice between voices of this device and network voices, the notes under every setting, the privacy page, frames, the options page, the popup, the report, the manual review, view changes in a single page app, the site pause, the self-test page, closed shadow roots, changing a key, the prefix key and reading on without a voice. It runs three times, for the Chrome, Edge and Opera packages (`ANUVAK_PACKAGE=edge node test/extension.mjs`). Since 1.7.0 it also runs the package on a phone sized touch screen: the touch controls appear by themselves, taps go through the real speech path, and the popup, options, self-test, report and PDF reader pages fit a 360 pixel wide screen with finger sized controls.
- `test/ai-extension.mjs`: 97 checks of AI help in Chromium with the real package. The model of the browser is replaced by a stand-in inside the background worker that reports the size and the colors of the picture it is handed, so the checks show that the right part of the page arrives without the highlight of Anuvak in it. An AI service is replaced by a small server on the test machine that records each request: the key in the right header, no cookies, no referrer, no page address, no form values. The checks also cover that the key is in the memory of the browser and nowhere on disk, that what earlier versions kept on disk is removed, the limits on requests per minute and per session, that a web page cannot use or replace the key or fake the keys of a command, the question in a window of the extension, private windows, the download button for the model and the self-test line.
- `test/voice.mjs`: 35 checks of the built-in voice in Chromium, for each of the Chrome, Edge and Opera packages.
- `test/pdf.mjs`: 35 checks of the PDF reader in Chromium with a tagged PDF over http, an untagged PDF from a local file, the Back button and a local folder listing.
- `test/firefox.mjs`: 110 checks in Firefox with the Firefox package installed as a temporary add-on. `test/marionette.mjs` drives Firefox through Marionette, the automation interface built into Firefox, so nothing else has to be installed. Real key presses and mouse clicks read a website, a frame, a closed shadow root, the options page and a PDF, change a key, run the page checker with its site scan, link check and statement draft, and pause a site. With `ANUVAK_STRICT=1` the same run uses the privacy settings of Tor Browser (resist fingerprinting, letterboxing, permanent private browsing, first party isolation, HTTPS only) and has 63 checks. Since 1.7.0 it also checks the touch controls inside the real add-on.

Other browser versions: `ANUVAK_CHROMIUM=/path/to/chrome` and `ANUVAK_FIREFOX=/path/to/firefox` select the binaries. An older Firefox also needs the Playwright release made for it, named with `ANUVAK_PLAYWRIGHT=/path/to/node_modules/playwright-core`.

Results on December 23, 2026 (UTC), version 1.17.0, on Linux with no voice installed:

| Browser | Result |
|---|---|
| Chromium 158.0.8127.107 | 1390 passed, 0 failed |
| Firefox 155.0 | 779 passed, 0 failed, including the run with Tor Browser's privacy settings |
| Firefox 128.0, the oldest version the Firefox package accepts | 670 passed, 0 failed in 9 rows, the touch controls, the translation checks and the AI help checks among them. The run with Tor Browser's privacy settings was left out, because the test cannot allow an add-on in private windows in that version. |
| Chromium 116.0.5845.82, the oldest version the Chromium packages accept | 1352 passed, 0 failed in 21 rows: screen reader, page checker, checklist, touch controls, translation, AI help, PDF reader, real extension and built-in voice. Up to version 1.10.0 one check of the touch controls failed there. Version 1.10.1 found the cause and fixed it in Anuvak: see TESTING.md. The accuracy floors are set for current browsers and are not met there: 448 of 460 W3C name cases instead of 454, because that version does not understand a newer way to write alternative text in CSS. |

For Safari, and for Tor Browser or Firefox on your own computer, load the package and open the built-in self-test (toolbar popup, **Run the self-test in this browser**). It checks storage, messaging, speech, permissions, roles and names, keyboard navigation, live regions, the page checker, the PDF engine, access keys of websites and whether Anuvak runs in the open tabs, all inside that browser. For the open tabs it names the state of each one. A tab that the browser put to sleep or froze cannot answer and is not counted as a failure. The steps are in `TESTING.md`. On December 9, 2026 the self-test of version 1.4.0 ran on macOS in Safari 27.0.1 (17 passed, 0 failed) and in Tor Browser on a Firefox 153 base (19 passed, 0 failed). On December 22, 2026 the self-test of version 1.10.1 ran in Chrome 159 on an Apple silicon Mac (20 passed, 0 failed, 6 notes). After version 1.10.2 was delivered, its self-test ran there three times: 21 passed and 0 failed, then 21 passed and 1 failed because one open tab did not answer, then 22 passed and 0 failed after that tab was loaded again.

Not tested: the setting aside of access keys on a real Mac (real key presses were tried on Linux with the screen reader key Alt+Shift, and the Mac is acted out by reporting a Mac to the page), AI help in the installed extension with a real model (the instructions for the model were tried against the real model of Chrome on a Mac, outside the extension), any real AI service or key, any real phone or tablet (iPhone, iPad, Android), Safari by automation (the tests run on Linux, where Safari does not exist), audible speech on any browser (the test machine has no voice and no sound device, and a test cannot hear), the built-in voice heard through speakers, Windows and macOS by automation, Tor Browser itself by automation, branded Chrome, Edge and Opera builds, and the Firefox package with `web-ext lint`.

## Publishing

The privacy policy is in `store/PRIVACY.md`. The listing texts, the answers for the review forms, the screenshots and the promo images are kept by the publisher and are not part of this repository. One Chrome Web Store listing reaches Chrome, Brave, Vivaldi and Arc, and Opera and Edge users can install from it too. Edge, Firefox, Opera and Safari each have their own store and package.
