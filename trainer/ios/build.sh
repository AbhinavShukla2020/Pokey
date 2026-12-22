#!/bin/sh
# trainer/ios/build.sh           build the iPhone app without signing, to see that everything fits together
# trainer/ios/build.sh install   build, sign and put it on the iPhone that is plugged in (after the first Run from Xcode)
# trainer/ios/build.sh copy DIR  copy the trainer's web files to DIR; Xcode does this by itself on every build
set -e
cd "$(dirname "$0")"
out="$PWD/build"

copy() {
  test -n "$1" || { echo "copy needs a folder" >&2; exit 1; }
  test -f ../web/data/engine.wasm || { echo "trainer/web/data/engine.wasm is missing: run trainer/build.sh first" >&2; exit 1; }
  mkdir -p "$1"
  # sw.js, the manifest and package.json only mean something in a browser.
  rsync -a --delete --exclude .DS_Store --exclude sw.js --exclude package.json --exclude '*.map' --exclude /fonts --exclude /index.html ../web/ "$1/"
  rsync -a --delete fonts/ "$1/fonts/"
  # The app never asks Google for its fonts: the same ones are in ios/fonts.
  sed 's#href="https://fonts\.googleapis\.com/[^"]*"#href="fonts/fonts.css"#' ../web/index.html > "$1/index.html"
  grep -q 'href="fonts/fonts.css"' "$1/index.html" || { echo "index.html no longer names its fonts as build.sh expects" >&2; exit 1; }
  if grep -Eq '(src|href)="(https?:)?//' "$1/index.html"; then echo "index.html loads something from outside the app" >&2; exit 1; fi
  echo "Web files: $(du -sh "$1" | cut -f1 | tr -d ' ')"
}

case "$1" in
  copy) copy "$2" ;;
  "")
    # The configuration "Release" is what a phone would get, less the signature.
    nice -n 15 xcodebuild -project Pokey.xcodeproj -target Pokey -configuration Release -sdk iphoneos -jobs "${JOBS:-1}" \
      CODE_SIGNING_ALLOWED=NO SYMROOT="$out" OBJROOT="$out/work" -quiet build
    echo "Built without a signature: $out/Release-iphoneos/Pokey.app ($(du -sh "$out/Release-iphoneos/Pokey.app" | cut -f1 | tr -d ' '))"
    ;;
  install)
    list="$(mktemp)"
    trap 'rm -f "$list"' EXIT
    xcrun devicectl list devices --json-output "$list" >/dev/null
    phone="$(/usr/bin/python3 -c '
import json, sys
all = json.load(open(sys.argv[1]))["result"]["devices"]
near = [d["identifier"] for d in all if d["hardwareProperties"].get("deviceType") == "iPhone" and d["connectionProperties"].get("pairingState") == "paired" and d["connectionProperties"].get("tunnelState") != "unavailable"]
print("\n".join(near))' "$list")"
    test "$(printf '%s' "$phone" | grep -c .)" = 1 || { echo "Plug in one iPhone, unlock it, and try again." >&2; exit 1; }
    xcodebuild -project Pokey.xcodeproj -target Pokey -configuration Release -sdk iphoneos -allowProvisioningUpdates SYMROOT="$out" OBJROOT="$out/work" -quiet build
    xcrun devicectl device install app --device "$phone" "$out/Release-iphoneos/Pokey.app"
    echo "The new version is on the iPhone. Your history there stays as it is."
    ;;
  *) sed -n '2,4p' "$0"; exit 1 ;;
esac
