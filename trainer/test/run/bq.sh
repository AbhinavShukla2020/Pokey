#!/bin/bash
# bq.sh COMMAND ... : browser queue, at most two browser jobs at once among everybody who starts theirs through it. QUEUE=<folder> holds the two places.
# all.mjs with the same QUEUE takes both places while its browser suites run.
d=${QUEUE:-${TMPDIR:-/tmp}/browser-queue}; mkdir -p "$d"
while :; do for i in 1 2; do
  if ( set -C; echo $$ > "$d/$i" ) 2>/dev/null; then trap 'rm -f "$d/$i"' EXIT; "$@"; exit $?; fi
  p=$(cat "$d/$i" 2>/dev/null); [ -n "$p" ] && ! kill -0 "$p" 2>/dev/null && rm -f "$d/$i"
done; sleep 1; done
