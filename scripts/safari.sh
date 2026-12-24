#!/bin/sh
# Wraps dist/safari in an Xcode project with two small apps: one for the Mac and one for iPhone and iPad.
# Safari loads the extension from these apps. Needs a Mac with the full Xcode app installed.
#
#   sh scripts/safari.sh                                  both apps
#   BUNDLE_ID=com.yourname.anuvak sh scripts/safari.sh  both apps, with your own bundle identifier
#   MAC_ONLY=1 sh scripts/safari.sh                       the Mac app only
#
# See MOBILE.md for the steps on an iPhone or iPad.
set -e
cd "$(dirname "$0")/.."
[ -d dist/safari ] || node scripts/build.mjs
# Apple renamed the tool from safari-web-extension-converter to safari-web-extension-packager.
TOOL=safari-web-extension-packager
xcrun --find "$TOOL" >/dev/null 2>&1 || TOOL=safari-web-extension-converter
PLATFORM=""
[ -n "$MAC_ONLY" ] && PLATFORM="--macos-only"
# shellcheck disable=SC2086
xcrun "$TOOL" dist/safari \
  --project-location safari-app \
  --app-name "Anuvak" \
  --bundle-identifier "${BUNDLE_ID:-com.puter.tips.anuvak}" \
  $PLATFORM --copy-resources --no-open --no-prompt --force
echo "Done. Open the Xcode project inside safari-app."
echo "Mac: choose the macOS scheme, press Run, then turn Anuvak on in Safari Settings, Extensions."
echo "iPhone or iPad: choose the iOS scheme and your device, press Run, then follow MOBILE.md."
