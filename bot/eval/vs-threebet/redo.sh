#!/bin/bash
# The marks of VS-THREEBET.md again with more flops, under the same rule: FLOPS=<folder with the .bin files, at any depth> WORK=<empty folder> redo.sh
# Nothing is solved. eq.txt, the equities, takes about ten minutes on two cores. Prints every mark that changed, and writes the table and the app's data file.
set -e
H=$(cd "$(dirname "$0")" && pwd); export FLOPS PYTHONPATH=$H; mkdir -p "$WORK"; cd "$WORK"
clang -O3 -mcpu=native -o eq "$H/eq.c" -lpthread
python3 "$H/ranges.py"
P="btn-bb3 btn-sb3 co-btn3"
[ -s e1.txt ] || ./eq e1.txt $(for m in $P; do echo r-$m-me.txt; done)
python3 "$H/shift.py"
[ -s e2.txt ] || ./eq e2.txt $(for x in foe tight wide; do for m in $P; do echo r-$m-$x.txt; done; done)
python3 "$H/boards.py"; node "$H/w.mjs"; node "$H/chart.mjs"
echo 1 > double.txt # standin.py: the stand-in for another 3-bettor held on December 30
python3 "$H/run.py"; python3 "$H/table.py"
node "$H/../../../trainer/vs-threebet.mjs"
