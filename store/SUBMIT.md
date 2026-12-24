# Publishing checklist

Each store needs a developer account in your name. The packages are in `dist/`. Listing text is in `LISTING.md`, review answers in `PERMISSIONS.md`, the privacy policy in `PRIVACY.md`.

| Store | Reaches | Cost to you | Package |
|---|---|---|---|
| Chrome Web Store | Chrome, Brave, Vivaldi, Arc. Opera and Edge users can also install from it. | One-time US$5 registration | `dist/anuvak-chrome.zip` |
| Microsoft Edge Add-ons | Edge | Free | `dist/anuvak-edge.zip` |
| Firefox Add-ons (AMO) | Firefox on computers and Firefox for Android | Free | `dist/anuvak-firefox.zip` |
| Opera add-ons | Opera | Free | `dist/anuvak-opera.zip` |
| App Store | Safari on Mac, iPhone and iPad | Apple Developer Program membership, US$99 per year | `dist/anuvak-safari.zip` or the Xcode project |

## Before the first upload
1. The public name is Anuvak. On December 14, 2026 it was free on npm and PyPI and as a .com, .net, .org, .app, .dev and .io domain, and no Firefox add-on carried it. The Chrome Web Store, Edge Add-ons, the App Store, GitHub and the trademark registers could not be checked from the build machine, so search each of them for Anuvak yourself. Register the domain and the GitHub name you want before the first upload. The manifest name, Anuvak Screen Reader & Accessibility Checker, is 44 characters, and the Edge store accepts at most 45.
2. `PRIVACY.md` names the support email mail.com.puter.tips@gmail.com. It is public once the repository is: https://github.com/com-puter-tips/anuvak/blob/main/store/PRIVACY.md.
3. The source code goes to https://github.com/com-puter-tips/anuvak. Use that address as the homepage link.
4. In `scripts/build.mjs`, replace the placeholder Firefox id `anuvak-screen-reader@anuvak.invalid` with your own, then run `node scripts/build.mjs`. Firefox Add-ons ties the listing to this id, so settle it before the first upload.
5. Load `dist/firefox` in Firefox (about:debugging) and try the screen reader and a page check, and listen to the speech. The Firefox package passes the automated tests in Firefox 128 and Firefox 155, and the Chrome, Edge and Opera packages pass them in Chromium 116 and Chromium 158 (see `TESTING.md`). The tests cannot hear, and they do not run in Safari: the Safari package has only passed the built-in self-test, in Safari 27.0.1 with version 1.4.0.

## Chrome Web Store
1. Go to the Chrome Web Store developer dashboard, accept the agreement and pay the one-time registration fee.
2. New item, upload `anuvak-chrome.zip`.
3. Store listing tab: paste the text from `LISTING.md`, upload five of the six screenshots (the store takes at most five) and the small promo tile.
4. Privacy tab: paste the single purpose and permission answers from `PERMISSIONS.md` and add the privacy policy link. Fill in the data form with care, because its answers must match what the extension does. The questions and answers on user data of the Chrome Web Store, read on December 22, 2026, say that handling data means collecting, transmitting, using or sharing it, that capturing content from a page or taking a picture of it counts, and that handling must be disclosed even when the data is only processed on the device and never sent anywhere. A screen reader reads the content of pages, and AI help takes a picture of the tab, so the safe reading is: do not answer that no user data is handled. Say that website content is handled on the device. If the package includes AI help with a person's own key, say also that the content a person asks about is sent to the AI service that person chose, on their command. The same page says that the form, the privacy policy and the behavior of the extension must agree, and that an item can be suspended when they do not. `PRIVACY.md` describes both cases. This is a reading of the published questions and answers, not legal advice. The same care applies to the data form of Microsoft Edge Add-ons. The Firefox package declares website content as optional data, and Firefox asks the person.
5. Submit for review. Broad host access usually means a longer review.

## Microsoft Edge Add-ons
1. Register in Partner Center for the Microsoft Edge program.
2. Create a new extension, upload `anuvak-edge.zip`, fill in availability, properties and the store listing from `LISTING.md`.
3. Submit. Add the reviewer notes from `PERMISSIONS.md`.
4. Phones: the regular Edge for Android installs only extensions on Microsoft's own list for phones. Microsoft has a request form for that list, the Edge Mobile App Extension Request Form, and makes no promise that an extension is added. Ask after the listing is live.

## Firefox Add-ons
1. Sign in at addons.mozilla.org, Developer Hub, Submit a New Add-on, On this site.
2. Upload `anuvak-firefox.zip`. When asked about source code, answer that the code is not minified or generated, and name the two third party parts from `PERMISSIONS.md` (PDF.js and the word list).
3. Fill in the listing and submit.
4. Phones: the package carries `gecko_android` in its manifest, which is what marks an add-on as made for Firefox for Android. Before you tick Android in the listing, run the self-test on a real Android phone (see `MOBILE.md`). Until that is done, leave Android unticked.
5. The built-in voice is compiled code (WebAssembly). When asked for source, point to the SVOX Pico source and the npm package named in `PERMISSIONS.md`.

## Opera add-ons
1. Sign in at the Opera add-ons developer portal and upload `anuvak-opera.zip`.
2. Fill in the listing. This step is optional, because Opera can install from the Chrome Web Store.

## Safari
1. Join the Apple Developer Program.
2. Either run `BUNDLE_ID=com.yourname.anuvak sh scripts/safari.sh` on a Mac with Xcode and archive the app from Xcode, or upload `anuvak-safari.zip` to the Safari Web Extension Packager in App Store Connect.
3. Test in Safari first, on a Mac and on an iPhone or iPad (see `MOBILE.md`). Speech in Safari uses the Web Speech API and stays silent until the first key press or tap. The script makes one Xcode project with a Mac app and an iPhone and iPad app, so one submission can cover both.
4. Submit the app for App Store review.

## Without any store
Chrome, Edge, Opera and Brave can load the `dist/` folders directly in developer mode. Firefox only installs signed add-ons permanently, and signing goes through addons.mozilla.org even for add-ons you host yourself. Safari needs the signed app.
