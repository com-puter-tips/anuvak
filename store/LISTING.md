# Store listing text

Use the same text in every store. Trim where a store has a shorter limit.

**Name:** Anuvak Screen Reader & Accessibility Checker

The name is 44 characters. The Edge store accepts at most 45, the Firefox add-on checker 45, and the Chrome Web Store 75, so keep it at 45 or under if you change it. Short name: Anuvak. Say it uh-noo-VAHK.

**Short description (under 132 characters):**
A free screen reader for web pages and PDFs with browse mode and quick navigation keys, plus page accessibility checks.

**Category:** Accessibility. **Language:** English. **Price:** Free.

**Long description:**

Anuvak is a free, open source screen reader that runs inside the browser, with a PDF reader and a page checker built in. The name comes from the Sanskrit word anuvāka: recitation or reading aloud, and also a section of a text.

This is a beta. It is tested by automated tests on Chromium and Firefox. Not many people who use a screen reader every day have tried it yet, so please report what does not work.

SCREEN READER
- Browse mode with a virtual cursor: read by line, word or character with the arrow keys.
- Single letter navigation: H for headings, K for links, F for form fields, T for tables, L for lists, D for landmarks and more. Add Shift to go back.
- Focus mode for typing in forms, with automatic switching.
- Elements list, find, table navigation with row and column headers, live regions, say all.
- Speech rate, pitch, volume, punctuation levels, typing echo, automatic language switching.
- AI help, off until you turn it on: have the picture at the cursor described and a page summed up. In Chrome on a computer that can run it, the model built into the browser does this on your device and nothing leaves it. Elsewhere you can use your own key for an AI service, and Anuvak asks before anything is sent.
- Hear any page in your own language: in Chrome and Edge on a computer, Anuvak translates what it reads on your device and speaks it in the language you choose (39 languages).
- Your own keys for any command, and your own pronunciation rules.
- Works where the browser hides the Alt key from pages (Tor Browser, Mullvad Browser): press Control+; and then the command key.
- A small built-in voice (US English) speaks where the browser has no voice of its own. Where no sound can be made at all, the speech is shown as text and reading goes on.
- Touch controls for tablets and phones, in browsers that allow extensions there: Previous, Next, Activate, Read, move by heading, link or landmark, and tap to hear with double tap to activate.
- Reads shadow DOM, live regions and modal dialogs the way a system screen reader does.
- Cursor highlight, speech viewer and an on-screen braille viewer for sighted testers.
- Roles and names are tested against W3C test cases and against Chrome's own accessibility tree. The automated tests run on both the Chromium and the Firefox engine.

PDF READER
- Opens PDFs as readable pages, because no extension can read inside the browser's own PDF viewer.
- Uses the accessibility tags in the file for headings, lists, tables, links and figure alternative text.
- Shows a quick accessibility summary of each PDF: tags, title, language, headings, figures without alternative text.

DOCUMENT CHECKER
- Checks Word and PowerPoint files for what makes them hard to use with a screen reader: pictures without a description, missing headings and slide titles, tables without a header row, vague links, low contrast and more.
- Writes the fixes you approve into a copy: descriptions, the title, header rows. Your original file is never changed.
- The file stays on your computer. The AI model of the browser can draft picture descriptions on your device, for you to read and correct.

READING VIEW
- The main text of a page without what surrounds it, read aloud sentence by sentence, with the sentence and the word marked.
- A second language for people who study in a language that is not their first: each sentence is also shown and spoken in a language you choose, translated on your device in Chrome and Edge on a computer (39 languages).
- Calm mode for young children (experimental): three big buttons, one piece of text at a time, a slower voice. Buttons in English, Hindi and Gujarati. It has not been tried with children yet.

DICTATION (off until you switch it on)
- Speak instead of typing: a window of Anuvak listens and puts the text into the field you were in.
- Only with speech recognition that runs on your device, in Chrome 139 and later on a computer. Anuvak never uses speech recognition over the network, and keeps neither the sound nor the text.

PAGE CHECKER
- 113 checks across accessibility (WCAG 2.2), content, SEO, speed and privacy.
- Every finding can be shown on the page, and the screen reader moves to it.
- Contrast, alt text, headings, landmarks and tab order overlays. Ten vision simulations.
- A guided manual review: 14 checks that need a person, each with evidence from the page, saved with the report.
- Reports view changes in single page apps that a screen reader user would not notice.
- Link check, spelling check for English, a short site scan, a draft accessibility statement, and export to JSON, CSV or HTML.
- A fix list: what to fix first, in plain words. For a PDF, how to make it accessible in Word, LibreOffice or Acrobat.

FOR AI TOOLS (off until you switch it on)
- An optional connection (MCP) lets an AI tool on your own computer ask Anuvak for the outline or the text of a page, or for a page check. You approve each tool and each site. No network port is opened.

PRIVACY
- No account, no ads, no analytics. Anuvak does not collect your data. It sends page content only if you turn on AI help with your own key, and then only what you ask about, to the service you chose, after asking you.
- Pause Anuvak on any site from the toolbar button. Typed passwords are never spoken.
- Dictation uses the microphone only in a window of Anuvak, and only with speech recognition on your device.

LIMITS
- Anuvak reads web pages and PDFs. It cannot read the browser's own toolbar and menus or other apps, so keep your system screen reader for those.
- Automated checks find only part of all accessibility problems. A score is not a statement of conformance.
- Anuvak does not replace NVDA, JAWS, VoiceOver or TalkBack for final testing or for daily use, and it cannot drive a braille display.

**Screenshots (1280 by 800):** `store/screenshots/1-screen-reader.png` to `6-manual-review.png`. The Chrome Web Store takes at most five, so leave one out there. Retake them with `node scripts/store-shots.mjs`.
**Promo images:** `store/promo-small-440x280.png`, `store/promo-marquee-1400x560.png`. Redraw them with `node scripts/promo.mjs`.
**Store icon (128 by 128 pixels):** `store/store-icon-128x128.png`. The artwork is 96 by 96 pixels with 16 transparent pixels on each side, as the Chrome Web Store image guidelines ask for a square icon.

**For the store forms:** support email mail.com.puter.tips@gmail.com. Homepage and source code: https://github.com/com-puter-tips/anuvak. Privacy policy: https://github.com/com-puter-tips/anuvak/blob/main/store/PRIVACY.md. The two links work once the repository is public.
