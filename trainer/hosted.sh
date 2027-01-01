#!/bin/sh
# Copies the committed app into a folder for the claude.ai page: trainer/hosted.sh OUT_DIR [--flops-as-before]
# --flops-as-before: the solved flops keep the files they had until the end of 2026 (pack.mjs says when that is needed).
# That page has no service worker or home-screen install, so those files stay out.
set -e
out="$1"
[ -n "$out" ] && [ ! -e "$out" ] || { echo "give a folder that does not exist yet"; exit 1; }
mkdir -p "$out"
cd "$(dirname "$0")/.."
git archive HEAD:trainer/web | tar -x -C "$out"
# The first hands on Home and their reasons are written ahead: they have to be what this very copy would say.
node trainer/first-spots.mjs check "$out" || exit 1
rm -r "$out/icons" "$out/sw.js" "$out/manifest.webmanifest" "$out/package.json"
grep -vE 'rel="(manifest|icon|apple-touch-icon)"|apple-mobile-web-app-title|js/install\.js' "$out/index.html" > "$out/index.tmp"
mv "$out/index.tmp" "$out/index.html"
sh trainer/no-paths.sh "$out" || { echo "a file names a folder on this computer; run build.sh first"; exit 1; }
# Charts, flops and pots go out as readable JSON in place of .bin files, under names that change with their content (pack.mjs says why).
node trainer/loads.mjs "$out"
node trainer/pack.mjs "$out" $2
# The host reads every file before others may open the page: nothing encoded goes out.
node trainer/encoded.mjs "$out" || { echo "the copy has something in it that nobody can read"; exit 1; }
cd "$out" && find . -type f | sed 's|^\./||' | sort
