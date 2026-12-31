#!/bin/bash
# The test of the ten unseen turns with three players (bot/eval/FOLLOW-UP.md, "The test that is left"): bot/exact/unseen-turns.sh
# Every turn with seeds 1 and 2; it passes only if every player on every turn and seed is under 1.5% of the pot. Hours of work on two threads.
# Once it has run, these turns are no longer unseen: a changed setting needs new ones.
# To try the script itself use turns already seen: SPECS=../eval/seen-turns/T18.txt SEEDS=1 TIMES=1 bot/exact/unseen-turns.sh
set -eu
cd "$(dirname "$0")"
SPECS=${SPECS:-$(ls ../eval/unseen-turns/U*.txt)}
SEEDS=${SEEDS:-1 2}
OUT=${OUT:-target/unseen-turns.txt}
FAST_HELD=40000000 cargo build --release -j2
: > "$OUT"
want=0
for seed in $SEEDS; do
  for f in $SPECS; do
    want=$((want + 1))
    SEED=$seed WHICH=2 TIMES=${TIMES:-8} AGAIN=877 LEAST=0.0000001 RAYON_NUM_THREADS=${THREADS:-2} nice "${CARGO_TARGET_DIR:-target}/release/pokey-exact" follow far "$f" | tee -a "$OUT"
  done
done
yes=$(grep -c "joined.*under 1.5: yes" "$OUT" || true)
echo "$yes of $want turns under 1.5% for every player: $([ "$yes" = "$want" ] && echo PASSED || echo NOT PASSED)" | tee -a "$OUT"
