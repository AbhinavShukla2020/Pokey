#!/bin/sh
# The solver jobs, one word per step, in this order when the strategy before the flop is new:
#
#   trainer/jobs.sh attack                       measure the new strategy; read the result before going on
#   trainer/jobs.sh swap plan                    make it the app's strategy; see what the flop library will solve
#   trainer/jobs.sh fit                          are these charts fit to go live? two minutes; stop here if not
#   trainer/jobs.sh threebets                    are 3-bets from the blinds called with too many hands? sets the mark in Practice
#   trainer/jobs.sh flops worth lessons multi    everything that is worked out from it
#   trainer/jobs.sh evidence                     more flops for the tests of the lessons (PART=1/2 and 2/2 side by side)
#   trainer/jobs.sh test                         the tests that need the real data
#
# Every step can be stopped and given again: flops, lessons and multi go on where they were. They use every core, so
# run them one after another and nothing heavy beside them. `trainer/HANDOFF.md` says how long each takes.
#   NEXT=file      the freshly trained strategy (the newest bot/data/cache/night*.bp, else blueprint-next.bin)
#   MINUTES=120    stop `flops` or `multi` after about that long     ONLY=btn-bb,co-bb   just these matchups
#   STEPS=1,3      `flops`: just these steps of library.json, as `plan` numbers them
#   THREADS=4      use fewer threads                               FORCE=1   run although a training is under way
#   MAX_MB=40      `flops` stops once the flops take that much room (our own choice, no limit of the hosted page)
#   SAMPLE=1       `flops`, `multi`: a small part of it, to try a plan. For `flops` one flop of every matchup, in a folder of its own
set -e
R="$(cd "$(dirname "$0")/.." && pwd)"
GIVEN="$NEXT"
if [ -z "$NEXT" ]; then
  NEXT="$(ls -t "$R"/bot/data/cache/night*.bp 2>/dev/null | head -1)"
  [ -n "$NEXT" ] || NEXT="$R/bot/data/blueprint-next.bin"
fi
case "$NEXT" in /*) ;; *) NEXT="$PWD/$NEXT" ;; esac
FLOPS="$R/trainer/web/data/flops"
PREFLOP="${PREFLOP:-$R/trainer/web/data/preflop.bin}"
STORE="$R/trainer/engine/target"
mkdir -p "$STORE"
[ -z "$THREADS" ] || export RAYON_NUM_THREADS="$THREADS"

# Two heavy jobs at once ruin the timing of one and take the memory of both.
free() {
  if [ -z "$FORCE" ] && pgrep -f "pokey-bot train" >/dev/null 2>&1; then
    echo "$1: a training is still running, so this would slow it down. Wait for it, or set FORCE=1."
    exit 1
  fi
}
# Keep the Mac awake while a long job runs.
awake() { if command -v caffeinate >/dev/null 2>&1; then caffeinate -i "$@"; else "$@"; fi; }
native() { (cd "$R/trainer/engine" && RUSTFLAGS="-C target-cpu=native" cargo build --release --bin "$1" --target-dir target/native); }

for job in "$@"; do
  echo "== $job"
  case $job in attack|swap) echo "the new strategy is $(ls -l "$NEXT" 2>/dev/null || echo "missing: $NEXT")" ;; esac
  case $job in
    train) free train
      # A file of its own, so that an earlier night is never written over; the steps after it use this one.
      [ -n "$GIVEN" ] || NEXT="$R/bot/data/cache/night-$(date +%m%d-%H%M).bp"
      mkdir -p "$(dirname "$NEXT")"; (cd "$R/bot" && awake cargo run --release -- train --minutes "${MINUTES:-60}" --out "$NEXT") ;;
    attack) free attack; cd "$R/bot"
      echo "6-max, preflop changes only"; cargo run --release --example attack -- "$NEXT" 6 100 60 preflop
      echo "heads-up, preflop changes only"; cargo run --release --example attack -- "$NEXT" 2 100 60 preflop
      echo "6-max, changes on every street"; cargo run --release --example attack -- "$NEXT" 6 100 100 full ;;
    # Only once the attack results look right. The training writes its file as it goes, so never while it runs.
    swap) free swap
      [ -f "$NEXT" ] || { echo "there is no new strategy at $NEXT"; exit 1; }
      BLUEPRINT="$NEXT" "$R/trainer/build.sh"   # stops here, with the strategies as they were, if this program cannot read it
      if ! cmp -s "$NEXT" "$R/bot/data/blueprint.bin"; then
        # The copy comes first: NEXT may be the kept file itself, when going back.
        cp "$NEXT" "$R/bot/data/blueprint.new"
        cp "$R/bot/data/blueprint.bin" "$STORE/blueprint-before-swap.bin"
        mv "$R/bot/data/blueprint.new" "$R/bot/data/blueprint.bin"
        echo "The strategy from before is kept as trainer/engine/target/blueprint-before-swap.bin."
      fi ;;
    # What the library will hold: each matchup's line, how often it comes up, ranges, memory, and what is left to do.
    plan) native library; "$STORE/native/release/library" "$PREFLOP" "$FLOPS" --plan ;;
    fit) node "$R/trainer/test/core/charts.mjs" --write ;;
    threebets) free threebets; awake nice -n 15 node "$R/trainer/threebets.mjs" --threads "${THREADS:-8}" ;;
    flops) free flops; native library
      # In the order of the steps in library.json. Every flop is kept as soon as it is done, and solved ones are skipped, unless the
      # ranges or bet sizes have changed since. To see how far it is from another window: trainer/jobs.sh plan
      [ -z "$SAMPLE" ] || { mkdir -p "$STORE/sample-flops"; FLOPS="$STORE/sample-flops"; }
      awake nice -n 15 "$STORE/native/release/library" "$PREFLOP" "$FLOPS" --max-mb "${MAX_MB:-40}" ${STEPS:+--steps "$STEPS"} ${SAMPLE:+--sample} ${MINUTES:+--minutes "$MINUTES"} ${ONLY:+--only "$ONLY"}
      if [ -n "$SAMPLE" ]; then echo "The sample is in $FLOPS; the app's own flops are as they were."
      else node "$R/trainer/index.mjs" --aside "$STORE/old-flops"; fi ;;
    index) node "$R/trainer/index.mjs" --aside "$STORE/old-flops" ;;
    worth) free worth; native worth
      cd "$R/trainer/engine"
      awake ./target/native/release/worth ../../bot/data/blueprint.bin ../../bot/data/cache ../web/data/worth.json "${SAMPLES:-400000}" ;;
    # The solved examples in Learn. One folder per strategy, so an old one's flops are never mixed in.
    lessons) free lessons
      parts="$STORE/lesson-parts/$(cksum < "$R/trainer/web/data/preflop.bin" | cut -d' ' -f1)-$(cksum < "$R/trainer/web/data/engine.wasm" | cut -d' ' -f1)"
      mkdir -p "$parts"
      awake node "$R/trainer/lesson-data.mjs" "$parts"
      # The pots that the lessons on the turn and the river deal from, and what those lessons say, measured again.
      mkdir -p "$parts/late"
      awake nice -n 15 node "$R/trainer/late-data.mjs" "$parts/late"
      awake nice -n 15 node "$R/trainer/late-measure.mjs" "$parts/late" > /dev/null
      # Rule, before, after, still true? "Before" is the last commit, or BEFORE=REV.
      node "$R/trainer/late-table.mjs" "${BEFORE:-HEAD}" ;;
    # More flops than Learn shows, to hold its sentences against. After it: node trainer/test/learn/wide.mjs
    evidence) free evidence
      parts="$STORE/lesson-parts/$(cksum < "$R/trainer/web/data/preflop.bin" | cut -d' ' -f1)-$(cksum < "$R/trainer/web/data/engine.wasm" | cut -d' ' -f1)"
      mkdir -p "$parts"
      awake nice -n 15 node "$R/trainer/lesson-data.mjs" "$parts" --wide ${PART:+"$PART"} ;;
    # The multiway pots, if this copy has them. One command rebuilds what the strategy or the solver has changed and skips
    # the rest. SAMPLE=1 builds the short list only.
    multi) free multi
      if [ -f "$R/trainer/engine/src/bin/multilib.rs" ]; then
        native multilib; cd "$R/trainer/engine"
        awake nice -n 15 ./target/native/release/multilib ../../bot/data/blueprint.bin ../../bot/data/cache ../web/data/multi \
          --threads "${THREADS:-8}" --effort "${EFFORT:-1}" ${MINUTES:+--minutes "$MINUTES"} ${SAMPLE:+--sample} ${ONLY:+--only "$ONLY"}
      else echo "this copy has no multiway pots"; fi ;;
    test) free test
      (cd "$R/bot" && cargo test --release)
      # Everything stored is opened and checked: ranges, money, values, and the way on to turns and rivers.
      cd "$R/trainer"; LIBRARY=full node --test $(find test -name '*.test.mjs' | sort) ;;
    *) echo "unknown job $job"; exit 1 ;;
  esac
done
