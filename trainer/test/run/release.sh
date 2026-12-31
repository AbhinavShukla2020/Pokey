#!/bin/bash
# release.sh OUT RESULTS [LAST] : the checks of a release, run in trainer/ after all.mjs. OUT is the folder for the hosted copy, RESULTS one for the
# logs, LAST the results folder of the release before (its frame.log and frame-multi.log are compared).
#   PW=<folder with playwright>/node_modules, PLAYWRIGHT_BROWSERS_PATH, WEBKIT_BROWSERS_PATH as for all.mjs; PRIVATE="word|word" are words that must not be
#   in the hosted copy, besides home folders and keys. It does what has to be done one after another in three lanes: the copy and its frames, packs, the door.
[ $# -ge 2 ] || { sed -n 2,5p "$0"; exit 2; }
mkdir -p "$1" "$2"; O=$(cd "$1" && pwd); R=$(cd "$2" && pwd); L=$3; H=$(cd "$(dirname "$0")" && pwd)
export NODE_PATH=${PW:-$NODE_PATH}; B=$PLAYWRIGHT_BROWSERS_PATH; q="$H/bq.sh"; mkdir -p "$R/look" "$R/door"
in_browser() { if [ "$1" = webkit ] && [ -n "$WEBKIT_BROWSERS_PATH" ]; then export PLAYWRIGHT_BROWSERS_PATH=$WEBKIT_BROWSERS_PATH; elif [ -n "$B" ]; then export PLAYWRIGHT_BROWSERS_PATH=$B; fi; }
told() { echo "$1 $2 $(grep -c '^ok' "$3")"; [ "$2" = 0 ] && ! grep -q '^FAIL' "$3" || echo "$1" >> "$R/failed"; }
rm -f "$R/failed"
( ./hosted.sh "$O" > "$R/hosted.log" 2>&1; told hosted $? "$R/hosted.log"; echo "$(find "$O" -type f | wc -l) files"
  if grep -rlaE "@gmail|/Users/|/home/[a-z][a-z0-9._-]*/|/private/tmp|sk-ant${PRIVATE:+|$PRIVATE}" "$O"; then echo privacy >> "$R/failed"; fi; echo "privacy scan done"
  cd "$R"; for f in frame frame-multi; do "$q" node "$H/$f.cjs" "$O" > "$R/$f.log" 2>&1; told $f $? "$R/$f.log"; [ -n "$L" ] && diff "$L/$f.log" "$R/$f.log" | grep -v "data/users" | head -20; done ) &
( for e in chromium webkit; do in_browser $e; PORT=8219 ENGINE=$e "$q" node test/phone/packs.test.cjs > "$R/packs-$e.log" 2>&1; told packs-$e $? "$R/packs-$e.log"; done ) &
( cd server; for e in chromium webkit; do in_browser $e; "$q" node test/door.mjs "$R/door" $e > "$R/door-$e.log" 2>&1; told door-$e $? "$R/door-$e.log"; done ) &
wait
grep -hE "^(FAIL|✖)" "$R"/packs-*.log "$R"/door-*.log
if [ -s "$R/failed" ]; then echo "failed: $(tr '\n' ' ' < "$R/failed")"; exit 1; fi; echo "release checks passed"
