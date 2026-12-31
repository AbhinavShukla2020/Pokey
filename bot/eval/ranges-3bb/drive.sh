#!/bin/bash
# The rounds of ../RANGES-3BB.md one after the other: drive.sh DIR PAIRFLOPS LAST_ROUND. Run it inside slot.sh; start it again after a stop and it goes on where it was.
here=$(cd "$(dirname "$0")" && pwd); dir=$1; solve=$2; last=$3
export GUARD=$here/guard.sh
for k in $(seq 1 "$last"); do
  [ -f "$dir/$k/done" ] && continue
  [ -f "$dir/$k/jobs.jsonl" ] || { node "$here/step.mjs" jobs "$dir" "$k" || exit 1; }
  "$solve" "$dir/$k/jobs.jsonl" "$dir/$k/out" 2 || exit 1
  # All of them there, and exact enough?
  n=$(wc -l < "$dir/$k/jobs.jsonl"); m=$(ls "$dir/$k/out"/*.json | wc -l)
  [ "$n" -eq "$m" ] || { echo "round $k: $m of $n"; exit 1; }
  touch "$dir/$k/done"; echo "round $k done $(date)"
done
