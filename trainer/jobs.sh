#!/bin/sh
# The solver jobs, one step per word: trainer/jobs.sh train attack swap flops multi worth
# Run them one after another: each uses every core, and `attack` is timed, so keep the machine free for it.
set -e
R="$(cd "$(dirname "$0")/.." && pwd)"
NEXT="$R/bot/data/blueprint-next.bin"
for job in "$@"; do
  case $job in
    train) (cd "$R/bot" && cargo run --release -- train --minutes "${MINUTES:-60}" --out "$NEXT") ;;
    attack) cd "$R/bot"
      echo "6-max, preflop changes only"; cargo run --release --example attack -- "$NEXT" 6 100 60 preflop
      echo "heads-up, preflop changes only"; cargo run --release --example attack -- "$NEXT" 2 100 60 preflop
      echo "6-max, changes on every street"; cargo run --release --example attack -- "$NEXT" 6 100 100 full ;;
    # Only once the attack results look right. Then rerun the bot tests and arena matches.
    swap) mv "$NEXT" "$R/bot/data/blueprint.bin"; "$R/trainer/build.sh" ;;
    flops) cd "$R/trainer/engine"
      RUSTFLAGS="-C target-cpu=native" cargo build --release --bin library --target-dir target/native
      # Skips flops already solved, so it can be stopped and started again.
      ./target/native/release/library ../web/data/preflop.bin ../web/data/flops "${MINUTES:-100}"
      node "$R/trainer/index.mjs" ;;
    # The multiway pots. One command rebuilds what the strategy or the solver has changed and skips the rest;
    # stop it and start it again as you like. SAMPLE=1 builds the short list only. ONLY=btn-sb-bb picks spots.
    multi) cd "$R/trainer/engine"
      RUSTFLAGS="-C target-cpu=native" cargo build --release --bin multilib --target-dir target/native
      nice -n 15 ./target/native/release/multilib ../../bot/data/blueprint.bin ../../bot/data/cache ../web/data/multi \
        --threads "${THREADS:-1}" --effort "${EFFORT:-1}" ${MINUTES:+--minutes "$MINUTES"} ${SAMPLE:+--sample} ${ONLY:+--only "$ONLY"} ;;
    worth) cd "$R/trainer/engine"
      RUSTFLAGS="-C target-cpu=native" cargo build --release --bin worth --target-dir target/native
      ./target/native/release/worth ../../bot/data/blueprint.bin ../../bot/data/cache ../web/data/worth.json "${SAMPLES:-400000}" ;;
    *) echo "unknown job $job"; exit 1 ;;
  esac
done
