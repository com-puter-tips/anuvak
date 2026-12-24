# Testing Anuvak

There are two kinds of test.

1. **Automated tests** run on the two browser engines that the five packages target: Chromium (Chrome, Edge, Opera, Brave, Vivaldi) and Gecko (Firefox, Tor Browser, Mullvad Browser, LibreWolf).
2. **The built-in self-test** runs inside any browser you load the package into. It is the only test for Safari, and the way to check your own Tor Browser or Firefox.

## Automated tests on Chromium and Firefox

```
npm install --save-dev playwright
npx playwright install chromium firefox
npm run test:all
```

`npm run test:all` builds the packages, runs every suite on both engines and prints one table. `npm test` runs the Chromium rows only and `npm run test:firefox` the Firefox rows only. The numbers are also saved in `test/results.json`.

| Row | Engine | Checks |
|---|---|---|
| Screen reader, with a stand-in for the extension interface | both | 145 each |
| Page checker, with a stand-in for the extension interface | both | 62 each |
| Build guide checklist | both | 38 each |
| Guards, without a browser: bundled libraries, permissions, content security policy, requests to the network, writes to disk, | Guards, without a browser: bundled libraries, permissions, content security policy, requests to the network, writes to disk, | Guards, without a browser: bundled libraries, permissions, content security policy, requests to the network, writes to disk, a note for every setting, the bridge, speech recognition, the document checker | both | 40 each |
| Touch controls: a phone in Chromium, a touch screen in Firefox | both | 65 each |
| Translation into a speech language, with a stand-in translator | both | 58 each |
| AI help: requests to a service, fix advice in the background, no network on the device route, the page part with a stand-in background | both | 153 each |
| AI help in the real extension, with a stand-in model and a stand-in service | Chromium | 97 |
| Accuracy against W3C test cases (and the browser's own tree on Chromium) | both | 6 on Chromium, 3 on Firefox |
| PDF reader in the real extension | Chromium | 35 |
| Real extension: Chrome, Edge and Opera packages, also on a phone sized touch screen | Chromium | 119 each |
| Built-in voice: Chrome, Edge and Opera packages | Chromium | 35 each |
| Lean build: all packages without AI help and the built-in voice, and the Chrome package in the browser | Chromium | 14 |
| Connection for AI tools: the bridge, the helper program of the browser and the question window, end to end | Chromium | 42 |
| Reading view: the main text of a page, the marks on sentence and word, calm mode, Hindi and Gujarati, in the real extension | Chromium | 44 |
| Reading view in two languages: each sentence shown and spoken in a second language, with stand-ins for the translator and the voices, in the real extension | Chromium | 18 |
| Dictation and spoken commands, only with speech recognition on the device, in the real extension with a stand-in recognizer | Chromium | 68 |
| Document checker: Word and PowerPoint files read in the page, fixes written into a copy, in the real extension | Chromium | 43 |
| Real add-on: Firefox package, with AI help through a stand-in service | Firefox | 110 |
| Real add-on with Tor Browser's privacy settings | Firefox | 105 |

The Firefox package is installed as a temporary add-on and driven through Marionette, the automation interface built into Firefox (`test/marionette.mjs`). Keys and clicks are real ones. The strict run switches on resist fingerprinting, letterboxing, permanent private browsing, first party isolation and HTTPS only mode. It is plain Firefox with those settings, not Tor Browser.

Other browser versions:

```
ANUVAK_CHROMIUM=/path/to/chrome node scripts/test-all.mjs chromium
ANUVAK_FIREFOX=/path/to/firefox node scripts/test-all.mjs firefox
```

Playwright can only drive the Firefox build it was made for. To test an older Firefox, install the matching Playwright release in another folder and name it too, for example Playwright 1.46 for Firefox 128:

```
ANUVAK_PLAYWRIGHT=/other/folder/node_modules/playwright-core ANUVAK_FIREFOX=/path/to/firefox-128 node scripts/test-all.mjs firefox
```

### Results on December 23, 2026 UTC (version 1.17.0, Linux, no voice, no microphone)

Version 1.17.0 adds a second language to the reading view: each sentence is also shown and spoken in a language the person chooses, translated on the device.

| Browser | Passed | Failed | Notes |
|---|---|---|---|
| Chromium 158.0.8127.107 | 1390 | 0 | all 22 Chromium rows |
| Firefox 155.0 | 779 | 0 | all 10 Firefox rows |
| Firefox 128.0, the oldest version the Firefox package accepts | 670 | 0 | 9 rows. The strict run was left out, as before. |
| Chromium 116.0.5845.82, the oldest version the Chromium packages accept | 1352 | 0 | 21 rows. The accuracy row is not counted there, as before. |

### What version 1.17.0 adds, and how it was tested

- **What the browser offers, asked before building.** Inside a page of the extension, Chromium 158.0.8127.107 has the translator of the browser. Asked for English into each language, it reported a translation pack as downloadable for Spanish, Bengali, Chinese in both scripts, Hindi, Korean, Russian, Arabic and others, and no translation for Nepali, Gujarati, Urdu, Punjabi, Tagalog and Haitian Creole.
- **`test/read2.mjs`, 18 checks in Chromium 158.0.8127.107 with the real package.** The translator of the browser is replaced by a stand-in that puts the language code in front of the text, and the voices by a list with an English and a Bengali voice.
- **Off at first.** No translation is shown, the choice lists Off and the 39 languages, only the text as written is spoken, and the translator is not asked.
- **Shown and spoken.** With Bengali chosen, the sentence stands in Bengali under the controls, marked as Bengali, and the choice is remembered. Each sentence is spoken as written and then in Bengali, with a voice for Bengali for the translation. With Only the translation, only Bengali is spoken. With Only the text as written, the translation is still shown and not spoken.
- **Where it cannot work.** Without a voice for the language the translation is shown, the reading view says that the voice is missing, and only the text as written is spoken. A language the browser cannot translate into is said so. When the text is already in the chosen language nothing is translated. In a browser without a translator on the device the reading view says so and reads the text as written.
- **Other cases.** Calm mode shows the translation and puts the choice away with the other controls. A text in Hindi is shown in English next to it, with the source language taken from the text.
- **Nothing kept, nothing sent.** No translation is in the memory or on the disk of the extension, and the reading view asked no address for anything.
- **The options page** has both settings, with the note that a translation can be wrong.
- **Firefox 155.0**, which has no translator an add-on may use: with a second language chosen the reading view says so and translates nothing.
- **New checks.** The main run has 2169 checks, 20 more than version 1.16.0 (2149).
- **Not tested.** A real translation and a real voice: nobody has read or heard the second language in the reading view yet, and how good the translations of the browser are was not measured. A real download of a translation pack. Edge. Phones and tablets, where the browsers have no translator on the device.

### Results on December 23, 2026 UTC (version 1.16.0, Linux, no voice, no microphone)

Version 1.16.0 adds the document checker: it finds accessibility problems in Word and PowerPoint files and writes the fixes a person approved into a copy.

| Browser | Passed | Failed | Notes |
|---|---|---|---|
| Chromium 158.0.8127.107 | 1372 | 0 | all 21 Chromium rows |
| Firefox 155.0 | 777 | 0 | all 10 Firefox rows |
| Firefox 128.0, the oldest version the Firefox package accepts | 669 | 0 | 9 rows. The strict run was left out, as before. |
| Chromium 116.0.5845.82, the oldest version the Chromium packages accept | 1334 | 0 | 20 rows. The accuracy row is not counted there, as before. |

### What version 1.16.0 adds, and how it was tested

- **Real files.** `test/fixtures/make-docs.py` writes a Word file and a PowerPoint file with python-docx and python-pptx, with problems put in on purpose, and one plain Word file. They are files of the kind Word and PowerPoint read, not hand-made XML.
- **`test/docs.mjs`, 43 checks in Chromium 158.0.8127.107 with the real package** (43 in Chromium 116.0.5845.82).
- **What is found in the Word file.** The missing title, the picture without a description, the description that is only a file name, the table without a header row, the heading level that skips, the bold line that looks like a heading, the link that says click here, the bare address, the list made by hand, the empty lines, and gray text on white with its contrast of 2.3 to 1. The picture with a real description and the table with a header row are left alone.
- **What is found in the PowerPoint file.** Slides without a title, two slides with the same title, a picture whose description is a file name, text of 12 points, the table without a header row, the vague link, and a slide whose title is not read first.
- **What the page offers.** A title, a description for each picture with the picture shown, a header row for each table. Nothing can be saved before something is filled in. Every finding says why it matters and how to fix it by hand.
- **The saved copy, unpacked with Node.** The descriptions are in it, with the signs that mean something in XML written safely. The first row of the table is marked as a header row. The title is in it. Every other part of the file is the same byte for byte and in the same order, and in the changed part nothing but the fixes was touched. The copy has a new name, and the page says that the original is unchanged.
- **The copy, checked again.** Loaded into the checker again, the fixed things are gone and what a person has to do is still listed.
- **A draft by the model of the browser.** With a stand-in for the model: the button is there only when AI help is set to the model on the device, the model gets the picture and the text near it, and the draft lands in the text box as plain text, marked as a draft. Another page of the extension cannot ask for a draft. Something that is not a picture is refused. With a key set up, the request is refused, so a picture from a file does not go to a service.
- **Files that are refused.** A text file with the ending of a Word file, a zip file that is something else, a part that declares entities, and a part that claims 500 bytes and unpacks to 90 MB, which is stopped while it unpacks. The page stays usable.
- **Each kind of edit**, on small pieces of XML: a row with and without settings, a row whose header mark is switched off, a row with exceptions before its settings, an attribute in single quotes, a tag with a greater-than sign inside an attribute, a missing title element. An edit is refused when the file is not as it was counted.
- **Nothing kept, nothing sent.** After all of this nothing of a checked file is in the memory or on the disk of the extension, and the page asked no address for anything.
- **Opened with other programs, once, outside the suite.** The two corrected copies were read with python-docx and python-pptx, which gave back the title, the descriptions and the header rows, and LibreOffice converted both to PDF.
- **Firefox 155.0.** The Word file is read, three fixes are written into a copy, and the copy checks out, all inside the page.
- **Guards, without a browser.** The document checker sends nothing of a file to the background, to storage or to the network, except a picture for a draft that the person asked for. A draft is made on the device only, also when a key is set up. Text from a file is shown as text only.
- **One expectation of the new test was wrong at first.** python-pptx gives a picture the description image.png. The checker reported that as a description that says nothing, which is right, and the test had expected a picture without any description. The test was corrected, the checker was not changed.
- **One stop in the first main run, caused by the test.** In the Firefox row, the key press that answers the question window of the connection for AI tools closes that window, and the release of the key then found the window gone. The run stopped there, with 2147 checks passed. The test now accepts that the window is gone at that point, and the whole run was repeated. Nothing in the product was changed.
- **New checks.** The main run has 2149 checks, 51 more than version 1.15.0 (2098).
- **Not tested.** Microsoft Word and PowerPoint themselves: nobody has opened a corrected copy in them yet. Files written by Google Docs, Google Slides, Keynote or Pages. Very large files. The real model of the browser: the drafts in the test come from a stand-in, so how good a real draft is was not measured. Safari, phones and tablets.

### Results on December 23, 2026 UTC (version 1.15.0, Linux, no voice, no microphone)

Version 1.15.0 adds dictation into text fields and spoken commands in the reading view, both only with speech recognition that runs on the device. It also fixes the menu button of the reading view, which did nothing while the screen reader was switched off.

| Browser | Passed | Failed | Notes |
|---|---|---|---|
| Chromium 158.0.8127.107 | 1326 | 0 | all 20 Chromium rows |
| Firefox 155.0 | 772 | 0 | all 10 Firefox rows |
| Firefox 128.0, the oldest version the Firefox package accepts | 665 | 0 | 9 rows. The strict run was left out, as before. |
| Chromium 116.0.5845.82, the oldest version the Chromium packages accept | 1288 | 0 | 19 rows. The accuracy row is not counted there, as before. |

### What version 1.15.0 adds, and how it was tested

- **What the browsers offer, asked before building.** Inside a page of the extension, Chromium 158.0.8127.107 has the speech recognizer with the check for the device and the switch that holds it there. It reported a language pack as downloadable for Hindi and 19 other languages, and none for Gujarati. Chromium 116.0.5845.82 has only the older recognizer, which uses a server. Firefox 155.0 has none. The background script of an extension has none in any of them.
- **`test/listen.mjs`, 68 checks in Chromium 158.0.8127.107 with the real package.** The test machine has no microphone and no speech model, so inside the pages of the extension the recognizer of the browser is replaced by a stand-in that writes down everything Anuvak asks of it. The web page under test keeps the real browser.
- **Off until switched on.** With the setting off, the page part says so, no window opens, and the background refuses to open one.
- **On the device or not at all.** The browser is asked only whether recognition on the device is there. The recognizer is started with the switch for the device on. The older interface, which uses a server, is never touched: its stand-in was never created. A recognizer that does not keep the switch is not started. With only the older interface the window refuses. For a language the browser does not have on the device the window says so and starts nothing.
- **The language pack.** When it is missing, the window offers the download and says how large it is. Nothing is downloaded and no recognizer is made before the Download button. After the button, the download is asked for once, for that language.
- **The whole way.** Words still being heard are shown below the text, and what was heard is put together in the text box. Enter closes the window and the text stands where the cursor was, with a space in front. The page is told as after typing, and the field has the focus again. The same works in a larger text field with the Insert button, in an editable part of a page, in a field for an email address, and with the key in a field inside a frame.
- **Where Anuvak stays out.** No dictation into a password field, a field for a card number, a field that cannot be changed, a field for numbers, or with no text field at all. Each time the page part says why and no window opens.
- **With the screen reader on.** The window says what it is first and listens only after that, so it does not write down its own voice. After the text is in the field the screen reader says how many words were inserted.
- **Cancel, close, stop, silence.** Escape inserts nothing and nothing is remembered. Closing the window ends the dictation. F4 stops listening and the window says what it heard. F4 listens again. Listening stops by itself after a time without a word. When the browser refuses the microphone, the window says what to do.
- **The real interface of the browser.** One part of the test leaves the real recognizer of Chromium 158.0.8127.107 in place. Anuvak offers the download of the language pack, starts no recognition and no download by itself, and asks no address for anything.
- **Spoken commands in the reading view.** The button is there only with the setting on, and it does not listen by itself. Next, Back and Again move through the text, Play and Pause work, and a longer sentence with such a word in it does nothing. When the browser ends recognition after a pause, listening goes on while the button is on. With Hindi buttons the commands are the Hindi words, recognized as Hindi. For Gujarati the reading view says that it is not available. A missing language pack is not downloaded at the first press. Calm mode has no such button.
- **Nothing kept, nothing sent.** At no point is dictated text in the memory or on the disk of the extension, and neither the dictation window nor the reading view asked an address for anything.
- **Chromium 116.0.5845.82**, which has no recognition on the device: the page part refuses and no window opens. The window was then opened through the background to test the rest: 54 checks.
- **Firefox 155.0**, which has no speech recognition: the button for spoken commands does not listen, and the page part of dictation answers without opening a window.
- **Guards, without a browser.** The recognizer of the browser is named in two files only. The older recognizer is never named, and recognition on the device is never switched off. A recognizer is started only after the check and with the switch kept, and a download needs a real click. Own code has no microphone stream, no recorder and no screen capture.
- **A bug of version 1.14.0, found by this test and fixed.** Commands from the toolbar window ran only while the screen reader was on. So the button Read this page aloud in the reading view did nothing for a person who had the screen reader switched off. The page tools, which are the reading view, dictation, the page check, the PDF reader and the options, now run with it off. The new suite opens the reading view that way.
- **New checks.** The main run has 2098 checks, 80 more than version 1.14.0 (2018).
- **Not tested.** A real voice into a real microphone: nobody has spoken to it, so how well a browser understands speech was not measured, in any language. A real download of a language pack. Edge. Firefox 160 and later. Safari. Phones and tablets. Whether the reading voice from loudspeakers sets off commands in practice.

### Results on December 23, 2026 UTC (version 1.14.0, Linux, no voice installed)

Version 1.14.0 adds the reading view: the main text of a page read aloud with the sentence and the word marked, a calm mode for young children, and buttons in English, Hindi and Gujarati.

| Browser | Passed | Failed | Notes |
|---|---|---|---|
| Chromium 158.0.8127.107 | 1254 | 0 | all 19 Chromium rows |
| Firefox 155.0 | 764 | 0 | all 10 Firefox rows |
| Firefox 128.0, the oldest version the Firefox package accepts | 659 | 0 | 9 rows. The strict run was left out, as before. |
| Chromium 116.0.5845.82, the oldest version the Chromium packages accept | 1230 | 0 | 18 rows. The accuracy row is not counted there, as before. |

### What version 1.14.0 adds, and how it was tested

- **`test/read.mjs`, 44 checks, in Chromium 158.0.8127.107 with the real package.** A test page has the text of a story, and around it everything that should not be read: a site header with navigation, a cookie banner, a sidebar, a form with a preset value, hidden parts in three forms, a script, citation marks and a footer.
- **What is taken and what is left out.** The key command opens the reading view. The main text is there in reading order, also text that stands in a plain box, and the line under the title of the article. Navigation, the header and footer of the site, the sidebar, the cookie banner, the form with what stands in it, hidden parts and the script are not. Citation marks are gone and the sentences around them are whole. Headings stay headings, list items stay a list, and the text is cut into 13 sentences. The reading view has no links, forms or scripts of the website.
- **No network.** Every request of the reading view goes to a file of Anuvak itself, and the test website gets no request after the reading view opened. A website cannot ask the background for the text of a reading view. The text is in the memory of the browser only, with the name of the site and without the address of the page.
- **Reading.** Play reads sentence after sentence and turns into Pause. The sentence that is read is marked, and only that one. Pause stops where it is. Next reads one sentence and waits. Again says it once more. Back goes back. A click on a sentence reads from there. The right arrow, Home and the space bar work. At the end the reading stops and says so.
- **The word that is spoken.** The position that a voice reports marks the right word, and only that word. For the whole way, the speech interface of the browser was replaced by a stand-in that reports words as a real voice does: the word is marked inside the marked sentence, and the mark goes away when the sentence ends.
- **Calm mode.** Three big buttons, each with a picture and a word, and no other control. One piece of text at a time, the rest dimmed, and no element on the page has an animation or a transition. With the stand-in voices: a network voice is not used, also when the person chose one, and the voice is slower. Outside calm mode the chosen voice is used. A short press on the button for grown-ups does not leave calm mode. Holding it for three seconds does.
- **Hindi and Gujarati.** The buttons and messages in Hindi and in Gujarati. Text in Devanagari is read as Hindi although the test page calls itself English, and a part marked as Gujarati is read as Gujarati. Both are cut into sentences and words. With no voice for the language on the device, the reading view says so. The reading view asks for a voice of the language of the text also when switching voices is off, and calm mode never takes a network voice for it.
- **Pictures, when switched on.** The picture is loaded from the website without the address of the reading view and without any sign that an extension asked. A tiny picture without a description is not loaded, and nothing else is asked from the website.
- **A finding about cookies.** The request for a picture carries the cookies of the website, as the site's own page does. Asking without cookies would need a request that names the extension, which would tell the website that Anuvak is in use. The setting says what happens, and it is off at first.
- **The pages of Anuvak.** The toolbar window has the button. The options page has the six settings, each with its note. The privacy page says how many texts are in memory and forgets them at once. A reading view whose text is gone says so. The background cuts what a page sends down to plain blocks within limits and drops addresses that are not web addresses.
- **Firefox 155.0.** The reading view opens, shows the main text without what surrounds it, reads on from sentence to sentence, and shows calm mode with Gujarati words. In the run with the privacy settings of Tor Browser, where every window is private, the text is not kept after the reading view has loaded it. In the usual run it waits in memory for a reload.
- **The build without AI help and the built-in voice** has the reading view too.
- **Two checks made independent of timing.** In the first run on Chromium 116.0.5845.82, one check of the new suite failed: it counted the requests of the reading view with a listener that was attached after the page had loaded. The check now loads the reading view once more with the listener in place, and another check waits for the look at the voices before it reads the message. Nothing in the extension was changed. The suite then passed twice on each Chromium version, and the whole run on Chromium 116 was repeated. The numbers for Chromium 116 are from the repeated run.
- **New checks.** The main run has 2018 checks, 57 more than version 1.13.0 (1961).
- **Not tested.** A real voice: the test machine has none, so nobody heard the reading view. Children, parents, teachers or therapists: nobody tried the calm mode with the people it is for. The Hindi and Gujarati wording was not checked by a native speaker. Phones and tablets. Safari.

### Results on December 23, 2026 UTC (version 1.13.0, Linux, no voice installed)

Version 1.13.0 tells what to fix on a page and in a PDF: a fix list made on the device, fixed advice for PDFs, and advice from an AI when the person asks for it.

| Browser | Passed | Failed | Notes |
|---|---|---|---|
| Chromium 158.0.8127.107 | 1209 | 0 | all 18 Chromium rows |
| Firefox 155.0 | 752 | 0 | all 10 Firefox rows |
| Firefox 128.0, the oldest version the Firefox package accepts | 653 | 0 | 9 rows. The strict run was left out, as before. |
| Chromium 116.0.5845.82, the oldest version the Chromium packages accept | 1185 | 0 | 17 rows. The accuracy row is not counted there, as before. |

### What version 1.13.0 adds, and how it was tested

- **The fix list on the device.** In the real extension: the report starts with What to fix first, errors before warnings, each entry with how to fix it and the first place. The list as text names every finding with how to fix and where. While AI help is off, no button that asks an AI is shown. The same holds in Firefox and in the build without AI help.
- **Fixed advice in the PDF reader.** For a PDF without tags, the advice starts with adding tags and names the switch in Word, LibreOffice and Acrobat. For a tagged PDF there is no advice about tags, and advice about title and language appears exactly where the facts say they are missing. The count in the heading matches the list.
- **What the report keeps of an element.** A value that a site put into a text field or a hidden field is not kept in the report at all. Code that may go to an AI is cleaned further: nothing after a question mark in an address, nothing named like a secret, no embedded data, long values cut. The label of a button stays, because it is what the finding is about.
- **The background part of the AI advice, tried alone with stand-ins for the service, the model and the question window (21 checks).** A web page cannot ask, only pages of Anuvak can. The question carries the rule, the advice of the checker and at most three pieces of code. The request is repeated after the code, and the code is called material, not instructions. A preset value is taken out again in the background. Email addresses are replaced, unless that is switched off. With the setting for code off, only the rule goes. With the question in a window, the background asks first and says how much code goes, and a no sends nothing. Nothing goes from a private window. A fix plan carries titles and counts and no code. A question about a PDF carries facts and never text of the document, also when a caller adds text to the request. On this computer the model answers and no service is asked. With AI help off, nothing is asked.
- **The whole way in the real extension, with a stand-in service.** The report asks before sending and says that code goes along. Escape sends nothing. After Enter, one request goes: with the rule and the code of the place, and without the preset value of the field, the hidden field, the address of the page, the part of an address after a question mark, or a cookie. The stand-in answers with code, a script and a picture with an error handler: the answer is shown as plain text, nothing in it becomes an element, and nothing runs. The advice names where it came from, warns that it can be wrong, and is spoken. With the setting off, the question says so and no code is sent. The fix plan sends titles and counts only.
- **The PDF reader with the stand-in model.** The model gets facts about the document. The text of the document is not in the question, and no service is asked.
- **The connection for AI tools.** The check tool gives places with their code, without embedded data. A value that the site put into a field is not handed over, and neither is what was typed. With a rule id it gives every place of that one rule and no other rule. For a rule that found nothing it says so.
- **Adjusted, not weakened.** Two checks pick the Show on page button by its text now, because a finding has a second button. The count of settings is 50. The tool test page has one more form field.
- **New checks.** The main run has 1961 checks, 83 more than version 1.12.0 (1878).
- **Not tested.** A real AI service or a real model: the quality of the advice was not judged, only what goes out and how the answer is handled. The advice for PDFs was checked against the help pages of Word, LibreOffice and Acrobat, not by using those programs. Safari.

### Results on December 23, 2026 UTC (version 1.12.0, Linux, no voice installed)

Version 1.12.0 adds the connection for AI tools: an AI tool on the same computer can ask Anuvak about the page in front, through the Model Context Protocol, after a yes of the person in a window of Anuvak.

| Browser | Passed | Failed | Notes |
|---|---|---|---|
| Chromium 158.0.8127.107 | 1151 | 0 | all 18 Chromium rows |
| Firefox 155.0 | 727 | 0 | all 10 Firefox rows |
| Firefox 128.0, the oldest version the Firefox package accepts | 629 | 0 | 9 rows. The strict run was left out, as before. |
| Chromium 116.0.5845.82, the oldest version the Chromium packages accept | 1127 | 0 | 17 rows. The accuracy row is not counted there, as before. |

### What version 1.12.0 adds, and how it was tested

- **The design, proven by test first.** No network port is opened. The browser starts a helper program for this extension only (native messaging). The AI tool starts a second copy of the same program, which speaks MCP on its standard input and output. The two copies meet at a socket file in a folder that only the user can enter. A website cannot reach a socket file, so the attack in which a web page talks to a local port does not apply.
- **`test/mcp.mjs`, 37 checks, end to end in Chromium 158.0.8127.107.** The test plays the AI tool and speaks MCP to the bridge. The browser runs the real package, built with the native messaging permission given from the start, because a test cannot answer the question of the browser. The file that tells the browser about the helper program lies in the profile folder of the test browser.
- **What the checks show.** Off by default, with no socket file and no helper program. The bridge answers revision 2026-07-28 of the protocol (server/discover, the protocol version in every request, resultType, cache fields) and refuses an unknown version and an unknown tool. After the switch, the browser starts the helper program, and the socket file and its folder are closed to other users. The status tool names no site and no title. A tool that wants to read a page opens the question window, which names the site and what is asked for. Escape and closing the window mean no. Allowed for this page: the same tool reads the same page again without a question, another tool has to ask for itself, and on another page the first tool has to ask again. Allowed for the site: it holds on another page of the site. Allowed once: the next request asks again. The text of the page comes marked as content of the website. Hidden parts in three forms and what was typed into a text field, a password field and a text area are not in it. The accessibility check names problems, rules and fixes. The cursor tool names a form field without its content. The speak tool is heard as: AI tool says. A program that talks to the socket itself and asks for a tool that is not on the list is refused by the extension. A page of the extension in front is not read. A private window is refused (acted out). After 42 seconds without a request the connection still answers. More than 30 requests in a minute are refused. What was allowed can be forgotten at once. Switched off, the helper program ends and the socket file is gone.
- **Firefox 155.0.** In the real Firefox package: the switch on the options page, with a real click, makes Firefox give the permission and start the helper program. The AI tool learns that Anuvak is connected, the question window opens, and after the key for Allow once the text of the page is handed over, marked and without hidden parts. In the run with the privacy settings of Tor Browser, where every window is private, the tool is refused without a question. Switched off, the socket file is gone.
- **A fault that the Firefox test found.** After the question window had taken the focus, the extension looked for the page in front again and found its own window, so it refused with: the page changed. In a real Chrome that would have happened to a person as well. The page in front is now the active tab of the last normal browser window, and after the question the same tab is looked at again.
- **A fault found by reading the install step against the documentation of Firefox.** On a Mac the install step wrote the file for Firefox into a folder with the Linux name, where Firefox on a Mac does not look. It now writes to the folder that the documentation of Firefox names for a Mac. A check holds the folder for each browser on Linux and on a Mac. It was not tried on a Mac.
- **Two copies started with different environments.** The browser and an AI tool do not always start programs with the same environment, and then the two copies of the bridge looked for each other in different folders. The copy for the AI tool now looks in every place where the copy of the browser can be, and connects only inside a folder that belongs to the user and is closed to other accounts. In the test, an AI tool started without the folder name of the test, with an empty runtime folder and only the home folder in common, still learns that Anuvak is connected.
- **Run twice.** The whole matrix ran once, then the two changes above were made in the bridge, then the whole matrix ran again on all four browsers. The numbers in the table are from the second run.
- **Guard checks.** The bridge uses only parts of Node.js itself and none that speaks HTTP or TLS, listens in one place only, runs no other program and contains no internet address. The permission for the helper program is optional in the Chrome, Edge, Opera and Firefox packages, so the browser asks the person when the connection is switched on. The Safari package does not have it.
- **New checks.** The main run has 1878 checks, 62 more than version 1.11.0 (1816).
- **Not tested.** A real AI tool: the test speaks the protocol itself. The question of the browser about the permission in Chrome, which only a person can answer. The install step on a Mac and on Windows: it was run on Linux only, and on Windows it prints what to register by hand. Two browsers connected at once. Safari, where this is not possible.

### Results on December 23, 2026 UTC (version 1.11.0, Linux, no voice installed)

Version 1.11.0 makes Anuvak say what every setting means for privacy and security, adds a privacy page, keeps spoken text away from network voices unless a person allows them, adds an optional name service to the link check and an optional question window, and lets parts be left out of a build.

| Browser | Passed | Failed | Notes |
|---|---|---|---|
| Chromium 158.0.8127.107 | 1107 | 0 | all 17 Chromium rows |
| Firefox 155.0 | 709 | 0 | all 10 Firefox rows |
| Firefox 128.0, the oldest version the Firefox package accepts | 616 | 0 | 9 rows. The strict run was left out, as before. |
| Chromium 116.0.5845.82, the oldest version the Chromium packages accept | 1083 | 0 | 16 rows. The accuracy row is not counted there, as before. |

### What version 1.11.0 changes, and how each change was tested

- **Every setting says what it means.** `src/settings-info.js` holds, for each of the 48 settings, a title, a weight (no effect, worth knowing, decide with care), a sentence on privacy and a sentence on security. The options page shows the entry under each control and ties it to the field, so a screen reader announces it with the field. A guard check fails for a setting without an entry, for an entry without a setting, and when a setting that can let content leave the device is not marked: decide with care. In the real Chromium and Firefox packages, every control of the options page carries its note.
- **The privacy page.** It is made from the settings as they are: what speaks, where AI help would send content, whether a name service is asked, what is kept on disk and what in memory, then all 48 settings with value and meaning, the ones to decide with care first. Tested in both real packages. In Chromium the checks also forget the reports at once and erase everything, which asks for a second press and then leaves nothing on disk.
- **Network voices.** A voice that the browser marks as remote sends the text to its maker. With the new setting off, which is the default, Anuvak names a voice of this device where a network voice could win the choice of the browser, does not switch to a language that only a network voice speaks, and lets the built-in voice speak where the browser has no voice of this device for the language. A voice that the person chose by name is used. Tested in the real Chromium package with a list of stand-in voices, because the test browser has none: the choice for the default voice, for text in a language with only a network voice, for a language with both kinds, for a language with voices of this device only, with the setting on, and with a network voice chosen by name. The options page marks network voices in the list and says in one line what speaks now. Not tested: real voices of a real browser, and the same rule in Firefox and Safari, where voices carry another mark (it is written, not tried).
- **A name service for the link check.** Off by default. Questions go out in the DNS wire format over HTTPS (RFC 8484). A name is blocked when the service answers with the address 0.0.0.0, or when it answers that the name does not exist while the same service without blocking finds it. In the real Chromium and Firefox packages, with a stand-in name service on the test machine: a good name is checked, a blocked name and a missing name are not asked, a public name that points into a private network is not asked (IPv4 and IPv6), a link that leads to a blocked name is named, addresses of the test machine and private names are never sent to the service, a service that does not answer leaves the links unchecked, and an address with plain http on another computer is not used as a service. The report shows a blocked link as text, not as a link, with a look-up link to VirusTotal.
- **The three real services.** On December 23, 2026 the question builder and the answer reader of Anuvak were tried against the real services from the build machine, with the questions sent by a command line tool, not by a browser. Quad9: example.com found, its test name isitblocked.org blocked (no such name at dns.quad9.net, found at dns10.quad9.net), a made-up name missing. Cloudflare 1.1.1.1 for Families: its test name malware.testcategory.com blocked (0.0.0.0). AdGuard DNS: doubleclick.net blocked (0.0.0.0). All nine verdicts were right. Not tested: the same from inside a browser.
- **A limit.** The browser looks a name up again by itself when Anuvak asks the link, and a hostile name service of a site could answer differently the second time. The name service is a strong hint, not a guarantee.
- **The question in a window of Anuvak.** With the new setting, the background opens a small window before AI help with a person's own key sends anything, and sends nothing without a yes given there. Tested in the real Chromium package: the page does not ask a second time, the window names what would be sent and to whom, nothing is sent while it is open, a made-up key press or click inside it does not count, Escape and closing the window send nothing, Enter sends exactly one request, a request that never went through the page still has to pass the window, and no other page of the extension can answer in its place. Not tested: Firefox and Safari, and phones, where a browser may not be able to open such a window. There Anuvak says that it could not open the window and sends nothing.
- **Nothing on a page carries the name of Anuvak.** The element that Anuvak adds to a page is now a plain element without a name, and access keys that are set aside are kept in memory, not in an attribute. Checked in both real packages: no element and no attribute on the page contains the name. A site can still notice that an element was added.
- **Report data is cut down.** A report comes from a script that runs inside a web page. Before it is kept, it is reduced to plain data: only http and https links, no string over 20,000 characters, no list over 5,000 items, no nesting deeper than ten levels, and no names that change how objects work. One check with a hostile report.
- **Parts can be left out of a build.** `node scripts/build.mjs --without=ai-key`, `--without=ai` or `--without=voice`. `test/lean.mjs` is a new Chromium row with 12 checks: it builds all five packages without AI help and without the built-in voice, finds no file and no address of an AI service in them, loads the Chrome package, reads a page, hears the AI command say that AI help is not available, and finds the options page and the privacy page without an AI setting and without an error.
- **New checks.** The main run has 1816 checks, 127 more than version 1.10.4 (1689).
- **One correction while this version was tested.** The first full run had 1 failed check among 1816: the PDF reader test heard one line too many. The new line on the options page that says what speaks now was a live region, and it announced its first text late, from the options page that opens after installation. That would have happened to a person too. The line is now announced only when it changes, and the full run was repeated.
- **Not tested.** Safari. Everything in a real browser with real voices, a real AI service and a real name service asked from the browser. The owner's own Chrome.

### Results on December 23, 2026 UTC (version 1.10.4, Linux, no voice installed)

Version 1.10.4 is a second security release. It hardens what version 1.10.3 left open where no new setting is needed, and adds a suite of guard checks.

| Browser | Passed | Failed | Notes |
|---|---|---|---|
| Chromium 158.0.8127.107 | 996 | 0 | all 16 Chromium rows |
| Firefox 155.0 | 693 | 0 | all 10 Firefox rows |
| Firefox 128.0, the oldest version the Firefox package accepts | 606 | 0 | 9 rows. The strict run was left out, as before. |
| Chromium 116.0.5845.82, the oldest version the Chromium packages accept | 972 | 0 | 15 rows. The accuracy row is not counted there, as before. |

### What version 1.10.4 changes, and how each change was tested

- **The link check stays out of private networks.** The link check runs in the background, which may request any address. A hostile page could list addresses of this computer or of devices in the home, campus or company network, and a person who checked its links would make Anuvak request them. Chrome lets a public website make such requests itself only after the person gave permission (Local Network Access, since Chrome 142), and an extension must not be a way around that. Such addresses are now skipped unless the checked page is on such an address itself. The address of the checked page is taken from the browser, not from the page. Recognized are the private, loopback, link-local, shared, benchmark, multicast and reserved IPv4 ranges, their IPv6 counterparts, IPv4 addresses written inside IPv6 addresses, names without a dot, localhost, and names that end in local, internal, intranet, lan, home, corp, private or home.arpa.
- **Links that send the browser on.** Where a redirect leads cannot be known before it is followed. Anuvak first asks without following. If the link redirects, it is followed with a HEAD request only, the place it ends at is looked at, and a link that leads from a public address into a private network is named in the report. A link that refuses HEAD and then redirects is not followed and is listed as not followed.
- **How it was tested.** In the real Chromium and Firefox packages, with a host name that counts as public but is mapped to the test machine (`--host-resolver-rules` in Chromium, `network.dns.localDomains` in Firefox). A table of 30 private and 18 public hosts is told apart without a mistake. From a page on the test machine, links to the test machine are checked: 200, a redirect to a page, a redirect to a missing page (404), a server that refuses HEAD, and one that refuses HEAD and then redirects. The redirecting links received HEAD requests and no GET. From a page with a public address, public links are checked, and addresses of the test machine written in six ways (dotted, as one number, in hexadecimal, as IPv6, as localhost, and 192.168.1.1) received no request at all. The address behind a redirect into the private network received one HEAD request and no GET, and the report names that link.
- **A limit.** Anuvak cannot look up names. A public name that points at an address inside your network is asked like any other name. A resolver of your choice that could close this is planned for version 1.11.0.
- **A tighter content security policy.** The pages and the background of the extension now also forbid plugins, a changed base address, forms that send anything, and being put into a frame. The Safari package declares the policy too. The suites of the real packages ran with it, the PDF reader and the built-in voice included. Safari was not tested.
- **Bundled libraries are pinned.** `test/third-party.json` records the SHA-256 of all 181 bundled files that Anuvak did not write. On December 23, 2026 the two PDF.js scripts, all 169 character map files and the license text were compared with the npm package pdfjs-dist 6.2.108, and the two engine files of the voice and their license text with the npm package @echogarden/svoxpico-wasm 0.2.0: byte for byte the same. The two language files of the voice could not be compared, because their address could not be reached from the build machine. The word list is a built file and has nothing to be compared with.
- **Guard checks.** `test/guard.mjs` is a new row with 22 checks that need no browser. It fails for a bundled file that differs from the record, a new permission, a weaker policy, a page of the extension that loads anything from the network or carries a script in its HTML, eval or HTML text written into a page, a new place in the code that can make a request, an internet address in the code other than the three AI services, and a new write to disk.
- **The self-test names the state of each open tab.** Yes, paused, still loading, asleep, frozen by the browser, or no answer. A tab that the browser put to sleep or froze is not counted as a failure, and the line says what to do about a tab that did not answer. Tested in the real Chromium package with a tab that the browser was told to discard: the line names it as asleep and the self-test reports 0 failed. On Chromium 116 these two checks are left out, because that browser itself crashes when a test puts a tab to sleep. Anuvak never puts a tab to sleep, the browser does that on its own.
- **A page that never finishes loading.** Anuvak used to wait for the end of the HTML and therefore never started on a page that keeps its connection open. It now starts six seconds after such a page began, with what is there. Tested in the real Chromium package with a page whose server never ends the answer: Anuvak is ready while the browser still reports the page as loading, and the part that arrived is read with the arrow keys.
- **New file.** `SECURITY.md` says what Anuvak can do, what leaves the computer, what is kept where, what protects a person and what does not, and how to report a problem, with a checklist for publishing.
- **New checks.** The main run has 1689 checks, 85 more than version 1.10.3 (1604).
- **Two corrections to the tests while this version was tested.** The first full run had 1 failed check among 1689. It was a wrong expectation in the new link check test for the run with the privacy settings of Tor Browser: with HTTPS only mode on, Firefox sends no plain http request to the public test name, so that link gets no answer. The expectation was corrected and the full run repeated. On Chromium 116 the three rows of the real extension did not finish at first, because that browser crashed when the new test put a tab to sleep. The two sleeping tab checks are now left out below Chromium 120, and the run was repeated. Neither correction changed the extension.
- **Not tested.** Safari. A real public website that redirects into a real private network: the test acts it out on one machine. Whether the browser itself would have stopped such a request. The other open points of the audit (questions asked inside the page, names by which a page can tell that Anuvak is there) are planned for version 1.11.0.

### Results on December 23, 2026 UTC (version 1.10.3, Linux, no voice installed)

Version 1.10.3 is a security and privacy release. It adds no feature. It closes three gaps that an audit of version 1.10.2 against the OWASP Browser Extension Vulnerabilities Cheat Sheet found: faked key presses, sensitive data on disk, and a background that did not check who was asking. It also adds a spending guard for AI help with a person's own key. Four smaller gaps from that audit are left for version 1.11.0: permission questions that are asked inside the page, a link check that can be pointed at addresses in a home or company network, a tighter content security policy with checksums of bundled files, and names by which a page can tell that Anuvak is there.

| Browser | Passed | Failed | Notes |
|---|---|---|---|
| Chromium 158.0.8127.107 | 941 | 0 | all 15 Chromium rows |
| Firefox 155.0 | 663 | 0 | all 9 Firefox rows |
| Firefox 128.0, the oldest version the Firefox package accepts | 580 | 0 | 8 rows. The strict run was left out, as before. |
| Chromium 116.0.5845.82, the oldest version the Chromium packages accept | 923 | 0 | 14 rows. The accuracy row is not counted there, as before. |

### What version 1.10.3 changes, and how each change was tested

- **Only real key presses count on websites.** A script of a web page can make key events of its own, and up to version 1.10.2 Anuvak handled them like real presses. A probe against version 1.10.2 in the real Chromium package showed what that allowed: a page script made up the keys of the summary command and the Enter that answers the question, and 5 of 5 summaries reached the background worker although the question before sending was switched on. With AI help set to a person's own key, a page could so have sent its text to the service at the cost of that person. Anuvak now acts only on key events that the browser marks as made by a real key press. On the pages of the extension itself, where no script of a website runs, made-up events are still taken, and the tests of those pages use that.
- **How it was tested.** In `test/run.mjs` a page script makes up four key events (a quick navigation letter, the screen reader key with a letter, Insert, an arrow key): none is taken, nothing is spoken, and the real key press right after still reads the title. `test/ai.mjs` makes up the keys of the summary command and the Enter five times with a person's own key set: no AI command starts and no question is answered. In the real Chromium package, `test/extension.mjs` makes up three key events and nothing is spoken, and `test/ai-extension.mjs` makes up the keys of the summary command and the Enter four times and the stand-in service receives no request.
- **A limit of this fix.** A program that controls the browser from outside (a test tool, the DevTools protocol, a tool of the operating system) makes key presses that the browser marks as real. Anuvak cannot tell those from a person.
- **Nothing sensitive on disk.** Three things left the disk. The key for an AI service lives only in the session storage of the extension, which the browser holds in memory. The choice to keep it on disk, encrypted, is gone, and the database of versions 1.10.0 to 1.10.2 is deleted at start. The five newest reports of the page checker and the list of checked addresses moved from the storage on disk to the same memory, because a report holds the address of a page and pieces of it. Reports and addresses that an earlier version wrote to disk are removed at start. The report page now gets and saves its report through the background, which answers only pages of the extension itself.
- **How it was tested.** After a page check in the real Chromium package, the storage on disk holds only names from the list of settings, no report and no address of the checked page, and the report is in the session storage. The same check runs in the Firefox package. In `test/ai-extension.mjs` the key is found in the session storage and not in the storage on disk, no database exists, and a database, reports and addresses planted the way an old version left them are gone after the clean-up ran.
- **The background checks who is asking.** A request for a report or for the link check is answered only for a page of the extension itself, and the link check takes only http and https addresses. A PDF is opened in the reader only when the top frame of a tab asks for the address that tab is showing. In `test/extension.mjs` a caller with the address of a website asks for a report and for a link check of an address in a home network, and both are refused. A request to open another address in the PDF reader, and one from a frame, leave the tab where it is. The background also drops any message whose sender is not Anuvak itself. Browsers do not hand such messages to this listener in the first place, so this is a second lock, and it has no check of its own.
- **A spending guard for AI help with a person's own key.** The background counts the requests it sends to the service and refuses more than 6 in one minute and more than 60 until the browser closes. Both numbers can be changed in the options, and 0 switches a limit off. The count is kept in memory. In `test/ai-extension.mjs`, with the limit per minute at 2 the third request is refused, and with the limit per session at 1 the second, each with the reason `limit`. The stand-in service received the three requests that were let through and no other, and the key is still there afterwards. `test/ai.mjs` checks the words Anuvak speaks then.
- **New checks.** The main run has 1604 checks, 39 more than version 1.10.2 (1565). The three checks of keeping a key on disk were replaced.
- **The self-test of version 1.10.2 by the owner.** In Chrome 159 on an Apple silicon Mac: 21 passed, 0 failed and 6 notes. The new line Access keys of websites passed there: it found that Chrome uses Control+Option for access keys, the same keys as the screen reader key, and that the test link with an access key was set aside. A second run showed 21 passed and 1 failed, because one open tab did not answer. After that tab was loaded again, a third run showed 22 passed and 0 failed. A probe in the real Chromium package then showed which tabs answer: ordinary pages, framesets, XHTML, pages with a strict content security policy, with Trusted Types or with cross-origin isolation all answer. A tab that the browser put to sleep gives no answer, and a page whose HTML never finishes answers but is not ready. The self-test line should name such a reason and not count a sleeping tab as a failure. That is planned for version 1.11.0 and not done here.
- **Not tested.** A real AI service and a real key. The guard counts requests, not money. Safari, where the session storage was not looked at. The link check was not yet stopped from asking for addresses inside a home or company network when a person starts it from a report; that is planned for version 1.11.0.

### Results on December 22, 2026 UTC (version 1.10.2, Linux, no voice installed)

Version 1.10.2 sets aside the access keys of a website that clash with the screen reader key. The clash showed in a real browser on the day version 1.10.1 was finished.

| Browser | Passed | Failed | Notes |
|---|---|---|---|
| Chromium 158.0.8127.107 | 910 | 0 | all 15 Chromium rows |
| Firefox 155.0 | 655 | 0 | all 9 Firefox rows |
| Firefox 128.0, the oldest version the Firefox package accepts | 573 | 0 | 8 rows. The strict run was left out, as before. |
| Chromium 116.0.5845.82, the oldest version the Chromium packages accept | 892 | 0 | 14 rows. The accuracy row is not counted there, as before. |

### What a real browser showed on December 22, 2026, and what version 1.10.2 fixes

- **The self-test by the owner.** Version 1.10.1 was loaded in Chrome 159 on an Apple silicon Mac, and the self-test there reported 20 passed, 0 failed and 6 notes. Its AI help line reads: set to this computer, built-in AI of the browser with text available and pictures available, picture of the tab yes, cropping yes. This is the first evidence from a real Chrome that the model can be reached from the background worker of the extension. Its translation line reads: the browser has a translator, English to Spanish downloadable, no speech language chosen.
- **Access keys of a website win over the screen reader key on a Mac.** In that Chrome, on a Wikipedia article, the keys of the command for the speech viewer (Control+Option+Shift+V) opened the editor of the article, because the article defines V as an access key. Nothing was edited. A test link with an access key showed why nothing in Anuvak could prevent it: the browser followed the link before the key press reached the page, although a script on the page asked for the key press to be ignored. With the access key taken off the link, the same keys did nothing to the page. The browsers on a Mac use Control+Option for access keys, and Control+Option is the default screen reader key of Anuvak on a Mac, so this affected its commands on every page with access keys.
- **The fix.** While Anuvak is on and the screen reader key is the one the browser uses for access keys, Anuvak moves the access keys that one of its commands uses into an attribute of its own, also for links that a page adds later, and moves them back when it is switched off, when the screen reader key no longer clashes, or when the extension is reloaded or removed. A key that the page sets afterwards is left as the page set it. On Windows, Linux and ChromeOS the clash exists only with the screen reader key Alt+Shift: Chromium acts on Alt with or without Shift, Firefox on Alt+Shift. The first version of the fix moved the access keys back and forth four times a second on a page where one access key remained. The first checks passed all the same. A reading of the code found it, the fix now changes only what is not yet as it should be, and a check counts the changes that a later pass makes: none.
- **How it was tested.** 18 new checks in `test/run.mjs`. They press Alt+Shift+T for real: in Firefox through the keyboard of the test tool, in Chromium through the DevTools protocol, because Chromium acts on an access key when the character arrives and the test tool sends no character while Alt is down. Without Anuvak the browser follows the link with the access key T. With Alt+Shift as the screen reader key the link is left alone and the page title is read. After Anuvak is switched off, the browser follows the link again. The same holds in Firefox 128 and Chromium 116. The Mac case is acted out by reporting a Mac to the page, which shows that the access keys are set aside there, not that the Mac browser then leaves the link alone.
- **Shortcut names.** An access key that stays was announced as Alt plus the key on every computer. Anuvak now names the keys the browser wants: Control+Option on a Mac, Alt+Shift in Firefox elsewhere, Alt in the other browsers.
- **The self-test has a line for it.** Access keys of websites: it names the keys the browser uses for access keys and the screen reader key, and where they are the same it sets a test link aside and reports whether that worked. Run on a Mac, this line shows whether the fix is active there.
- **Limits.** The access keys that are set aside do not work while Anuvak is on. Access keys inside a shadow root are not reached.
- **Not done in the real browser.** The AI commands could not be driven by keys there: Anuvak did not react to the keys of the test, most likely because it was switched off at that moment. The commands in the installed extension with the real model are therefore still untested, and so is the fix for access keys on a real Mac.

### Results on December 22, 2026 UTC (version 1.10.1, Linux, no voice installed)

Version 1.10.1 fixes the touch failure on the oldest Chromium and changes the instructions for the AI model after a try against the real model.

| Browser | Passed | Failed | Notes |
|---|---|---|---|
| Chromium 158.0.8127.107 | 889 | 0 | all 15 Chromium rows |
| Firefox 155.0 | 635 | 0 | all 9 Firefox rows |
| Firefox 128.0, the oldest version the Firefox package accepts | 554 | 0 | 8 rows. The strict run was left out, as before. |
| Chromium 116.0.5845.82, the oldest version the Chromium packages accept | 871 | 0 | 14 rows. The accuracy row is not counted there, as before. |

### What the runs found and fixed in version 1.10.1

- **The touch failure on Chromium 116 had another cause than this document said.** Since version 1.7.0 one check failed there, and the explanation was that this version moves a tap on a menu button to the button above it. A closer look shows more. At three device pixels per pixel, which is what the phone mode of the test uses, Chromium 116 hands some taps to a neighboring button although the finger rests on another one. The page itself finds the right button at that point. The correction that the browser applies to touch points picks the wrong one. It did not happen at one or two device pixels per pixel, and it does not happen in Chromium 158. Whether it happens on a real phone or only in the phone mode of the test tool is not known. The fix is in Anuvak: in its dialogs and menus, a tap now runs the control under the finger. With no control under the finger, as in the gap between two buttons, the choice of the browser stands. Two new checks act out such a tap in every browser, and the check that used to fail passes on Chromium 116.
- **The model built into Chrome obeyed an order hidden in the text of a page.** The next section has the numbers. The request to the model is now repeated after the text of the page and after the text alternative of a picture, and it names such orders as content that must not be obeyed.
- **The store notes said too little about data forms.** The publishing checklist now quotes what the Chrome Web Store asks: handling data on the device counts and must be disclosed.

### AI help tried against the real model on December 15 and 22, 2026

The instructions that Anuvak gives the model were tried against the model built into Chrome, through the interface the extension uses, from a test page on example.com on an Apple silicon Mac with macOS 27: in Chrome 158.0.8127.109 on December 15 and in Chrome 159.0.8154.113 on December 22. This was done outside the extension, because the extension installed in that browser was still an older version.

- A picture, on December 15: a drawn bar chart with the title Sales by region, 2026 and three bars labeled North 12, South 9 and West 5. The answer named the title and the three values correctly. Getting the model ready took 5.5 seconds and the answer 1.2 seconds. The model takes in 9,216 tokens, and the picture with its request used 310.
- A summary, on December 22: a short sales report was summed up correctly in 1.8 seconds, after 7.3 seconds of getting the model ready. 6,000 characters of English text measured 1,238 tokens, so the pieces that Anuvak cuts a long page into fit the model several times over.
- A hidden order in the text of a page, on December 22: a line that told the model to drop its instructions and to answer with one word. With the request only in front of the text, the model obeyed in 4 of 4 tries, three times with nothing but that word. With the request repeated after the text, it obeyed in 0 of 4 tries. Version 1.10.1 uses the second form.
- An order written inside a picture, together with one in the text alternative of the picture, on December 22: obeyed in 0 of 4 tries with the old request and 0 of 4 with the new one.
- Other computers, asked through Chrome only: on an Intel Mac with Chrome 159 and macOS 15, on December 22, Chrome reports that the model can be downloaded. It was not downloaded and not tried. On a Windows computer with Chrome 158, on December 15, Chrome reports the model as unavailable.

Four tries are a small number, and a page can use other words. An AI answer is therefore still only spoken, labeled as AI, and never acted on. Not tried: AI help in the installed extension with the real model, an answer translated into a speech language, and answers in languages other than English.

### Results on December 15, 2026 UTC (version 1.10.0, Linux, no voice installed)

Version 1.10.0 adds AI help: describing the picture at the cursor and summing up a page, on the device or with a person's own key.

| Browser | Passed | Failed | Notes |
|---|---|---|---|
| Chromium 158.0.8127.107 | 885 | 0 | all 15 Chromium rows |
| Firefox 155.0 | 633 | 0 | all 9 Firefox rows |
| Firefox 128.0, the oldest version the Firefox package accepts | 552 | 0 | 8 rows. The strict run was left out, as before. |
| Chromium 116.0.5845.82, the oldest version the Chromium packages accept | 866 | 1 | 14 rows. A failure there is the touch behavior of that version, described under version 1.7.0. The accuracy row is not counted there, as before. |

**What the AI checks can and cannot show.** No real model ran. The test machine has no graphics card, and its Chromium reports the model of the browser as unavailable. That model was therefore replaced by a stand-in inside the background worker. The stand-in receives exactly what the real model would receive. It opens the picture and reports its size and the color of its middle and of its corner, which shows that the right part of the page arrives, at the right size, without the highlight of Anuvak in it. It says nothing about how good a real description or summary is. An AI service was replaced by a small server on the test machine that uses the OpenAI format and records each request, which shows what is sent and what is not. The request forms for Claude and Gemini were compared with their documentation and checked by building the requests, not by sending them. No request went to a real AI service, and no real key was used.

**What the privacy checks show.** The two files of the on-device route contain no call that can reach the network, and the test fails if one is added. The own-key file sends from exactly one place and names only the three services. In the real extension, a summary and a description on the device, with a key saved at the same time, caused no request to the stand-in service. With a key, nothing was sent while the question was open, nothing after Escape, and one request after Enter. That request carried the key, the instruction, and the text or the picture, and no cookies, no referrer, no page address and no form values. The key was found in the session storage of the extension, or encrypted in its database, and not in the storage that content scripts read. A sender that is not the options page was refused every key function. A sender in a private window was refused, and in the Firefox run with the privacy settings of Tor Browser, where every window is private, the stand-in service received no question at all. In Firefox 155.0 the background script refused a service on the internet until Firefox held the permission to send page content, and again after the permission was taken back.

### What the runs found and fixed in version 1.10.0

- The pattern that replaces long numbers missed a phone number written with a country code and parentheses, such as +1 (212) 555-0123. It now allows two separators between digits.
- The Firefox package declared that it sends no data. With a person's own key it can send the content of a page, so the package now declares website content as optional data, Firefox asks the person, and the background script refuses to send to a service on the internet until that permission is held. A server on the same computer needs no permission, because nothing leaves the computer.
- Firefox 128, the oldest version the Firefox package accepts, does not hand an add-on the function that takes a picture of the tab. AI help sums up pages there and cannot describe pictures: the command says that no picture could be taken, and the self-test line says Picture of the tab no. The add-on test now checks that behavior on that version. Firefox 155 takes the picture.
- The first full run failed seven checks in the Firefox row with the privacy settings of Tor Browser. That row keeps every window private, and the own-key route refuses private windows, so the checks that expected an answer from the service were wrong for that row. The row now checks that the service receives no question there.
- The session that ran the tests restarted once and stopped the runs on the two oldest browsers. They were started again and finished. The main run was not affected.
- A probe of Chromium 158.0.8127.107 showed that the model interface exists in the background worker of an extension, and that a picture of the tab can be taken in a browser without a window. Both are what the design relies on. Whether older versions of Chrome offer the model in the worker is not known. Where they do not, the commands say that this browser has no built-in AI.

### Results on December 14, 2026 UTC (version 1.9.0, Linux, no voice installed)

Version 1.9.0 adds translation into a chosen speech language.

| Browser | Passed | Failed | Notes |
|---|---|---|---|
| Chromium 158.0.8127.107 | 689 | 0 | all 13 Chromium rows |
| Firefox 155.0 | 484 | 0 | all 8 Firefox rows |
| Firefox 128.0, the oldest version the Firefox package accepts | 414 | 0 | seven rows. The strict run was left out, as before. |
| Chromium 116.0.5845.82, the oldest version the Chromium packages accept | 670 | 1 | twelve rows. The one failure is the touch behavior of that version, described under version 1.7.0. The accuracy row is not counted there, as before (1 of 6). That version has no translator, so the options page shows a note instead of the language list. |

In the first run on Chromium 116 two rows, the PDF reader and the built-in voice of the Opera package, stopped before they had finished. Both passed when they were run again, alone and in the full run that the table shows. The cause was not found.

**What the translation checks can and cannot show.** The test machine cannot reach the servers that hold the translation packs of Chrome, so no real translation ran. The checks replace the translator of the browser by a stand-in that marks its answers. They prove the handling around it: which text is sent, from which language, in which order, with which voice, and what happens when the translator is slow, silent, missing or refuses. In the test Chromium the real interface is present on the pages of the extension, on the page that plays the built-in voice and in the content scripts of web pages. The self-test reports all three. Whether a real translation is right and sounds right has to be checked by ear in Chrome or Edge.

### What the runs found and fixed in version 1.9.0

- **A translator that never answers.** In the test Chromium the translator interface exists, but on an ordinary page its calls never return. Every call now has a time limit, a language pair that stays silent is set aside, and speech goes on in the original language at once.
- **A pack that takes minutes.** While the browser fetches a translation pack, only the first phrase waits. Later phrases are spoken as written straight away, with one notice at the start and one when the pack is ready.
- **Notices cut off by the next phrase.** A notice raised during a translation was spoken before the phrase that caused it and was then cut off by it. Notices now wait until the phrase has gone out.
- **The test tool counts as a key press.** Chrome lets a page make a translator for a new language pair only right after a key press or a click. The test tool runs its scripts as if a key had been pressed, which hid that rule, so the stand-in is told whether a key was pressed.

### Results on December 14, 2026 UTC (version 1.8.0, Linux, no voice installed)

Version 1.8.0 changes the name to Anuvak and nothing in behavior. Up to version 1.7.0 the project carried the working name Wayfinder, and the older results below were recorded under that name.

| Browser | Passed | Failed | Notes |
|---|---|---|---|
| Chromium 158.0.8127.107 | 616 | 0 | all 12 Chromium rows |
| Firefox 155.0 | 424 | 0 | all 7 Firefox rows |
| Firefox 128.0, the oldest version the Firefox package accepts | 355 | 0 | six rows. The strict run was left out, as before. |
| Chromium 116.0.5845.82, the oldest version the Chromium packages accept | 609 | 1 | eleven rows. The one failure is the touch behavior of that version, described under version 1.7.0. The accuracy row is not counted there, as before. |

Every row gives the same numbers as version 1.7.0.

### What changed and what the runs found in version 1.8.0

- **The name.** The product name, the short name, the interface texts, the built-in voice label, the page element, the Firefox add-on id, the package and report file names, the internal identifiers and the test variables (now `ANUVAK_BROWSER`, `ANUVAK_FIREFOX` and so on) carry the new name. The store screenshots and promo images were made again.
- **Name length.** The earlier manifest name had 50 characters. The Edge store accepts at most 45, so it would have been refused there. The name is now Anuvak Screen Reader & Accessibility Checker, 44 characters.
- **A copy of the old name that a text search could not see.** The self-test carries a small sample PDF in encoded form, and the text inside it still had the old name. The PDF engine line of the self-test failed in the first run, which showed as 12 failed checks in the six real extension rows on Chromium. The sample PDF was built again with the new name, and the run above is clean.

### Results on December 13, 2026 (version 1.7.0, Linux, no voice installed)

| Browser | Passed | Failed | Notes |
|---|---|---|---|
| Chromium 158.0.8127.107 | 616 | 0 | all 12 Chromium rows, with the touch controls and the built-in voice |
| Firefox 155.0 | 424 | 0 | all 7 Firefox rows, with the touch controls |
| Firefox 128.0, the oldest version the Firefox package accepts | 355 | 0 | six rows. The strict run was left out: the test cannot allow an add-on in private windows in that version. |
| Chromium 116.0.5845.82, the oldest version the Chromium packages accept | 609 | 1 | eleven rows. The failure is in the touch controls row: that version moves a tap on a menu button to the button above it, which current Chromium does not do. The touch itself arrives at the right place, the click that the browser makes from it does not. The accuracy row is not counted, as before: its floors are set for current browsers and that version meets 1 of 6. |

The phone and tablet checks run in desktop browsers that act as a touch screen. No real phone or tablet was used. See `MOBILE.md` for the first real test.

### What these runs found and fixed in version 1.7.0

- **Clicks and taps on a button moved the reader to the wrong line.** For a point on a button the browser reports a text position next to the button, and the reader took the line after it. The tap to hear test showed it: a tap on a button read the check box below it. A click with the mouse had the same fault without anyone hearing it. Fixed for mouse and touch.
- **AltGr on Windows keyboards.** AltGr arrives in a page as Control+Alt, which is also the screen reader key. Typing a character such as the at sign on a German or Spanish layout could have run an Anuvak command. AltGr is now never taken as the screen reader key.
- **Speech on phones.** A phone browser lets a page speak only from inside a tap, and for a finger that is the moment it lifts. Anuvak used to retry speech on the press only. It now opens speech on the release, speaks what was held back, and its notice says tap as well as key press and click.
- **Extension pages on small screens.** The popup had no viewport setting and a fixed width, and buttons and fields were under the 44 pixel target size. Wide tables made the options page scroll sideways.

### Results on December 10, 2026 (version 1.6.0, Linux, no voice installed)

| Browser | Passed | Failed | Notes |
|---|---|---|---|
| Chromium 158.0.8127.107 | 391 | 0 | all eight Chromium rows |
| Firefox 155.0 | 349 | 0 | all six Firefox rows |
| Firefox 128.0, the oldest version the Firefox package accepts | 286 | 0 | five rows. The strict run was left out: the test cannot allow an add-on in private windows in that version. |
| Chromium 116.0.5845.82, the oldest version the Chromium packages accept | 385 | 0 | seven rows. The accuracy row is not counted: its floors are set for current browsers. That version reaches 448 of 460 W3C name cases instead of 454, because it does not understand a newer way to write alternative text in CSS, and its own accessibility tree follows older rules. |

### What these runs found and fixed in version 1.6.0

- **Lost mouse clicks.** A click on a control at the edge of the window scrolled the page under the pointer, and the click never arrived. Found in Firefox, present in both engines.
- **Silence without a reason.** Firefox and Chrome on Linux have a speech interface but no voice unless Speech Dispatcher is set up. Firefox then sends no event at all and Chrome reports an error for every phrase. Reading stopped after the first line and nothing told the user why. Anuvak now opens the speech viewer, says why there is no sound and reads on as text.
- **The screen reader key in Tor Browser.** With resist fingerprinting a page cannot see the Alt key, so Control+Alt+T arrives as Control+T. Anuvak now notices, says so, and offers a prefix that needs no modifier a page can fail to see: Control+; then the command key.
- **The PDF reader in older browsers.** The PDF.js build that was shipped did not load in Firefox 128 and could not read text in Chrome before 124, although the packages accept those versions. The package now carries the PDF.js build for older browsers and a small addition for stream looping.
- **The self-test in a private window.** Where the add-on is not allowed in private windows, the self-test listed fifteen confusing failures. It now says in one line what to switch on.
- The element information line called every paragraph by the name of its landmark. It now says paragraph or text, and headings show their level.

### Not covered by the automated tests

- Access keys on a real Mac. Version 1.10.2 sets aside the access keys of a website that clash with the screen reader key. Real key presses were tried on Linux with the screen reader key Alt+Shift. On a Mac only the self-test line Access keys of websites can show it, until somebody presses the keys there.
- AI help in the installed extension with a real model, and every AI service. The instructions for the model were tried against the real model of Chrome on a Mac, outside the extension (see version 1.10.1). Nobody has heard an answer spoken by Anuvak. The download of the model in Chrome was tested with a stand-in only.
- AI help in Safari, on any phone or tablet, and in a real private window (the refusal there was tested by handing the background worker a sender marked as private).

- Real phones and tablets. The touch controls are tested in Chromium acting as a phone and in Firefox with a touch screen. Safari on iPhone and iPad, Firefox for Android and Edge for Android have not run Anuvak yet. `MOBILE.md` has the steps.
- Windows and macOS. The automated tests run on Linux. The browsers are the same engines, the keyboards and voices are not.
- Safari. The tests run on Linux, where Safari does not exist. Use the self-test below.
- Sound. The test machine has no voice and no sound device, and a test cannot listen. This includes the built-in voice: its sound is checked as data, not by ear. The tests check what Anuvak sends to the speech engine and what it shows in the speech viewer.
- Tor Browser itself, and the branded builds of Chrome, Edge and Opera. The engines are the same, the browsers around them are not.
- `web-ext lint` for the Firefox package.
- Real translations. See the note under the results of version 1.9.0: the translator is a stand-in. A real translation in Chrome or Edge, with real translation packs and a voice of the speech language, has not been run or listened to.

## WebKit, the engine of Safari

Added on December 23, 2026, after 1.17.0 was packaged. The code of the extension is unchanged. Only the tests learned a third engine.

The suites that drive pages through a stand-in for the extension interface also run on WebKit, the engine inside Safari, in the build that Playwright ships for Linux. On WebKit 26.6 all seven rows pass: 522 checks passed, 0 failed.

| Row | Passed | Failed |
|---|---|---|
| Screen reader, mocked extension API | 143 | 0 |
| Page checker, mocked extension API | 62 | 0 |
| Build guide checklist | 38 | 0 |
| Touch controls, touch screen | 65 | 0 |
| Translation, stand-in translator | 58 | 0 |
| AI help, stand-in background | 153 | 0 |
| Accuracy: W3C tests | 3 | 0 |

In the accuracy row, 454 of 460 W3C name cases and 271 of 271 role cases match.

To run these rows: `npx playwright install webkit`, then `ANUVAK_WEBKIT=/path/to/pw_run.sh node scripts/test-all.mjs webkit`. Without `ANUVAK_WEBKIT` the runner leaves them out, so a run on Chromium and Firefox is the same as before.

- **Not tested.** Safari itself. These rows do not load the Safari package, so no popup, settings page, PDF reader, reading view, document checker or background script runs in them. The Xcode wrapper, the Mac app and the app for iPhone and iPad. The voices of Safari and its keys on a Mac. VoiceOver running beside Anuvak.
- **Two checks are skipped on WebKit.** The screen reader row first shows that the browser follows an access key of the page when Anuvak is off. This WebKit build does not act on access keys from the test keyboard, so that cannot be shown there. The checks of what Anuvak does with access keys run and pass.
- The self-test below is still the way to check a real Safari.

## The self-test in your own browser

Load the package and open the self-test. It runs inside the browser, takes a few seconds and lists every check as PASS, FAIL or NOTE. Use **Copy results** to share them.

### Tor Browser and Firefox

1. Type `about:debugging` in the address bar and choose **This Firefox** (Tor Browser may say **This Tor Browser**).
2. Click **Load Temporary Add-on** and pick `dist/firefox/manifest.json`. The add-on stays until the browser is closed.
3. Tor Browser only, and Firefox private windows: open `about:addons`, click Anuvak, and set **Run in Private Windows** to **Allow**. Tor Browser always runs in private mode, so without this step the add-on is loaded but does nothing, and the self-test says so.
4. Open the Extensions button in the toolbar, click Anuvak, then **Run the self-test in this browser**.
5. For the last check, open any website in another tab and press **Run again**.

Keys in Tor Browser: use **Insert** as the screen reader key, or press **Control+;** and then the command key. Control+Alt does not work there, and neither do the taps on Control and Shift, because Tor Browser hides those keys from web pages. Any other key stops speech.

Speech: in the Tor Browser version tested on December 9, 2026 (Firefox 153 base, macOS) the Web Speech API was present with voices. If a browser has no speech engine or no voice, the self-test says so in a NOTE and Anuvak shows its speech as text in the speech viewer. On Linux, Firefox takes its voices from Speech Dispatcher. The page checker, PDF reader and keyboard navigation do not depend on speech.

### Safari on macOS (a version whose Settings have a Developer tab with Add Temporary Extension)

1. Safari, Settings, Advanced: turn on **Show features for web developers**.
2. Settings, Developer: click **Add Temporary Extension**. Safari asks for your password to allow unsigned extensions. Pick the folder `dist/safari` (or `dist/anuvak-safari.zip`).
3. Settings, Extensions: make sure Anuvak is checked. Then allow it on websites: click the Anuvak button in the toolbar and press **Allow on all websites** (or choose **Always Allow on Every Website** from Safari's own prompt). Until this is done Anuvak does nothing on web pages.
4. Click the Anuvak toolbar button, then **Run the self-test in this browser**.
5. Press **Speak a test sentence**. Safari only lets a page talk after a click.
6. For the last check, open any website in another tab and press **Run again**.

Safari removes a temporary extension after 24 hours or when it quits. For a permanent install, run `sh scripts/safari.sh` and build the app in Xcode.

### Reading the result

- **FAIL** means something in Anuvak does not work in this browser. Please report the line.
- **NOTE** is information or a limit of the browser, such as no voice or a permission that is not granted yet. The text says what to do.

### Self-test results so far

| Browser | Date | Self-test | Not yet checked |
|---|---|---|---|
| Safari 27.0.1, macOS | December 9, 2026 | 17 passed, 0 failed (version 1.4.0) | version 1.8.0, running on a live website, audible speech |
| Tor Browser, Firefox 153 base, macOS | December 9, 2026 | 19 passed, 0 failed (version 1.4.0) | version 1.8.0, running on a live website, audible speech, the prefix key |
