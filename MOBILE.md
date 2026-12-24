# Anuvak on phones and tablets

Version 1.7.0 adds touch controls, so Anuvak can be used without a keyboard. Whether it can be installed depends on the browser, because a browser extension only runs where the browser allows extensions.

Nothing on this page has been tried on a real phone or tablet yet. The touch controls were tested in Chromium running as a phone (touch, a finger as pointer, a 390 pixel wide screen) and in Firefox with a touch screen. The steps below are for the first real test.

## Where it can run

| Device | Browser | Runs Anuvak | How it gets there |
|---|---|---|---|
| iPhone and iPad with iOS or iPadOS 15.4 or later. This includes iPhone 12 and iPhone Duo | Safari | Yes | Inside a small app. For your own devices: built and installed with Xcode. For everyone: the App Store or TestFlight, which need the Apple Developer Program |
| iPhone and iPad | Chrome | No | Chrome on iPhone and iPad has no extension support |
| Android phones and tablets | Firefox | Yes | From addons.mozilla.org once Anuvak is listed there. For testing now: `web-ext` over USB |
| Android phones and tablets | Microsoft Edge | For testing only, today | Edge Canary can load a packed extension file. The regular Edge installs only what is on Microsoft's own list for phones |
| Android phones and tablets | Chrome | No | Chrome on Android has no extension support, and Google has said it has no plans to add it |
| Android phones and tablets | Browsers that install from the Chrome Web Store | Not tested | A Chrome Web Store listing reaches them |
| Windows tablets, Chromebooks, Macs, Windows and Linux computers | Chrome, Edge, Opera, Firefox, and Safari on a Mac | Yes | The same packages as before. On a touch screen with a mouse or trackpad the touch controls start hidden. Choose Always show in the Anuvak popup |

A phone already has a full screen reader built in: VoiceOver on iPhone and iPad, TalkBack on Android. Anuvak on a phone is for hearing and checking a page, for learning how a page reads, and for having pages read aloud. Use one screen reader at a time, or everything is spoken twice.

## What works by touch

A bar sits at the bottom of the page whenever the screen reader is on and the main pointer of the device is a finger.

| Control | What it does |
|---|---|
| Previous, Next | Move the reading cursor and read where it lands |
| By line | Chooses what Previous and Next move by: line, heading, link, form field, button, landmark, table, list, graphic or paragraph |
| Activate | Presses the link, button or control under the cursor |
| Read | Reads on from the cursor. While it reads, the same button says Stop |
| Tap to hear | When on, a tap reads the item under the finger and does nothing else. A double tap activates it |
| More | Elements list, page check, page title, where am I, find text, slower, faster, show the spoken text, options, hide the controls, turn the screen reader off |

- Every control is at least 48 by 48 CSS pixels.
- The page gets extra room at its end, so its last lines scroll clear of the bar, and the speech viewer moves up above the bar.
- The elements list and every other Anuvak dialog have a Close button and react to taps.
- With a keyboard attached to a tablet, every keyboard command works as on a computer. Firefox for Android has no extension shortcut keys, so the Alt+Shift+S shortcut for on and off is missing there. Use the popup instead.
- To hide the bar choose More, then Hide the touch controls. To bring it back open the Anuvak popup from the browser menu and set Touch controls on the page.

## Speech on a phone

- Anuvak speaks with the voices of the phone, through the browser.
- A phone browser lets a page speak only after the first tap. Until then Anuvak shows its words in the speech viewer and says that a tap starts speech. The first tap opens speech, and what was held back is spoken.
- The built-in voice (SVOX Pico) is in the Chrome, Edge, Opera and Firefox packages. The Safari package does not carry it, because Safari always has system voices.

## Try it on an iPhone or iPad

You need a Mac with Xcode, a cable, and your Apple Account. A paid developer membership is not needed for your own devices.

1. On the Mac, in the Anuvak folder: `sh scripts/safari.sh`. This makes the folder `safari-app` with one Xcode project that holds a Mac app and an iPhone and iPad app.
2. Open the project in Xcode. For the iOS app target and the iOS extension target, open Signing and Capabilities and choose your team. With a free account Xcode calls it Personal Team.
3. Connect the iPhone or iPad, choose the iOS scheme and the device at the top of the Xcode window, and choose Product, Run.
4. The first run fails until Developer Mode is on: on the device open Settings, Privacy and Security, Developer Mode. If the device says the developer is not trusted, open Settings, General, VPN and Device Management and trust your account.
5. On the device open Settings, Apps, Safari, Extensions, turn Anuvak on and allow it on all websites.
6. Open a page in Safari. Open the Anuvak popup from the extensions entry of the page menu and choose Run the self-test in this browser. Copy the result.

Limits of a free account, set by Apple: the app stops opening 7 days after it was installed and has to be run from Xcode again, and a device takes at most 3 such apps. The Apple Developer Program (99 US dollars a year) removes the 7 day limit and is required for TestFlight and the App Store.

Xcode has to be new enough for the iOS version on the device. An iPhone Duo runs iOS 27, so it needs the Xcode that supports iOS 27. If the older Mac cannot install that Xcode, build on the newer one. The Xcode project is the same for Intel and Apple silicon Macs.

## Try it on Android with Firefox

Firefox for Android does not install an unsigned add-on from a file. For a test there are two ways.

- **With a computer and a cable.** Install Node.js and the Android platform tools (`adb`) on the computer. On the phone turn on USB debugging, and in Firefox turn on Remote debugging via USB. Then, in the folder `dist/firefox`:
  `npx web-ext run -t firefox-android --adb-device <device id from adb devices> --firefox-apk org.mozilla.firefox`
  Firefox on the phone opens with Anuvak loaded for the test. Nothing is published.
- **Signed by Mozilla.** Upload `dist/anuvak-firefox.zip` to addons.mozilla.org. Listed there, it installs on the phone like any other add-on. The package is marked for Firefox for Android (`gecko_android` in the manifest).

Then open the Anuvak popup from the Firefox menu under Extensions and run the self-test.

## Try it on Android with Edge Canary

1. On a computer open `edge://extensions` or `chrome://extensions`, choose Pack extension and pick the folder `dist/edge`. This writes a `.crx` file. Copy it to the phone.
2. In Edge Canary on the phone open Settings, About, tap the version number until the developer options appear, then choose Extension install by crx and pick the file.

Microsoft describes this route as a way to develop and test. To have an extension offered in the regular Edge for Android, Microsoft has a request form for its list of phone extensions, with no promise that an extension is added.

## What to check on a real device

1. The self-test result: copy it and keep it with the device name and browser version.
2. Sound: does the first tap start speech, and does Next read the next line aloud.
3. The bar: is it at the bottom, clear of the home indicator and of the browser toolbar, in portrait and landscape. On an iPhone Duo: closed and open.
4. Tap to hear: one tap reads, a double tap activates, and the page does not zoom.
5. The popup, the options page and the page check report: readable without sideways scrolling.
6. A PDF: opening a PDF in the Anuvak PDF reader is untested on phones.

## AI help on phones and tablets

The setting **On this computer only** does not work on a phone or tablet: no phone browser has a language model that an extension may use. The AI commands say so.

The setting **With my own key** has no such limit. In Firefox for Android the two commands are in the More menu of the touch controls while AI help is on: Describe the picture, AI and Sum up this page, AI. Anuvak asks before it sends, as on a computer, and the question has a Send and a Cancel button. Firefox itself also asks once for the permission to send page content. This has been tested in Firefox on Linux, with a stand-in for the AI service, and not on a real phone. Safari on iPhone and iPad is untested for AI help.

## Translation on phones and tablets

Phones and tablets have no translator that an extension may use, so the speech language of the options does nothing there. Translate the page with the Translate command of the browser. Anuvak looks at the text again, notices the new language and picks a voice of that language when the device has one.
