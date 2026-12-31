#!/bin/bash
# The marks of BB-VS-SB.md: FLOPS=<folder with more sb-bb flops, or an empty folder> NEW=<flops never used> SOLVED=<pot-trust's out folder> WORK=<folder> redo.sh. Nothing is solved; the equities take about ten minutes on two cores.
set -e
H=$(cd "$(dirname "$0")" && pwd); T=$H/../vs-threebet; export FLOPS NEW SOLVED PYTHONPATH=$T; mkdir -p "$WORK"; cd "$WORK"
clang -O3 -mcpu=native -o eq "$T/eq.c" -lpthread
python3 "$H/ranges.py" first
[ -s e1.txt ] || ./eq e1.txt r-bb.txt r-sb.txt r-wide.txt r-dec23.txt r-long.txt r-s102.txt r-s103.txt r-next.txt
python3 "$H/ranges.py" tight
[ -s e2.txt ] || ./eq e2.txt r-tight.txt
python3 -c "
from lib import *
nm=lambda b:''.join(R[c>>2]+'cdhs'[c&3] for c in b)
json.dump({'sb-bb':[nm(k) for k in sorted(files('sb-bb'))]},open('boards.json','w'))"
node "$T/w.mjs"; node "$H/chart.mjs"; python3 "$H/run.py"
