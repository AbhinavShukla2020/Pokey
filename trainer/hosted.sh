#!/bin/sh
# Copies the committed app into a folder for the claude.ai page: trainer/hosted.sh OUT_DIR
# That page has no service worker or home-screen install, so those files stay out.
set -e
out="$1"
[ -n "$out" ] && [ ! -e "$out" ] || { echo "give a folder that does not exist yet"; exit 1; }
mkdir -p "$out"
cd "$(dirname "$0")/.."
git archive HEAD:trainer/web | tar -x -C "$out"
rm -r "$out/icons" "$out/sw.js" "$out/manifest.webmanifest" "$out/package.json"
grep -vE 'rel="(manifest|icon|apple-touch-icon)"|apple-mobile-web-app-title|js/install\.js' "$out/index.html" > "$out/index.tmp"
mv "$out/index.tmp" "$out/index.html"
if grep -rqaE '/Users/|/home/' "$out"; then echo "a file names a folder on this computer; run build.sh first"; exit 1; fi
# Charts, flops and pots go out as readable JSON in place of .bin files, under names that change with their content (pack.mjs says why).
node trainer/loads.mjs "$out"
node trainer/pack.mjs "$out"
cd "$out" && find . -type f | sed 's|^\./||' | sort
