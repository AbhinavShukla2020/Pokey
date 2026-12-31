#!/bin/bash
# hosted.sh   Part of the quick run: makes the hosted copy of the last commit, looks for private data in it, and opens it as a guest and as the owner.
# NODE_PATH for playwright; PRIVATE="word|word" are more words that must not be in it. Run in trainer/.
D=$(mktemp -d); trap 'rm -rf "$D"' EXIT; bad=0
if ./hosted.sh "$D/copy" > "$D/log" 2>&1; then echo "ok   the hosted copy is made"; else echo "FAIL the hosted copy is not made"; tail -5 "$D/log"; exit 1; fi
found=$(grep -rlaE "@gmail|/Users/|/home/[a-z][a-z0-9._-]*/|/private/tmp|sk-ant${PRIVATE:+|$PRIVATE}" "$D/copy")
if [ -z "$found" ]; then echo "ok   no private data in it"; else echo "FAIL private data in it: ${found//$D\/copy\//}"; bad=1; fi
COPY=$D/copy node test/speed/hosted.test.cjs || bad=1
exit $bad
