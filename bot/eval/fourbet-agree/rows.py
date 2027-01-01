#!/usr/bin/env python3
"""Every solve of the queue beside the app's own, as rows for judge.py: rows.py SOLVES STORED ROWS. What is there is skipped. One at a time; the reading is that of the 3-bet pots, ../threebet-agree/rows-id.mjs."""
import os, subprocess, sys
solves, stored, rows = sys.argv[1:4]
READ = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../threebet-agree/rows-id.mjs")
os.makedirs(rows, exist_ok=True)
for f in sorted(os.listdir(solves)):
    if not f.endswith(".bin") or "_app-" in f:
        continue
    pot, rest = f.rsplit("_", 1)
    flop, to = rest[:-4].split("-", 1)[1], os.path.join(rows, f[:-4] + ".json")
    if os.path.exists(to):
        continue
    own = next(x for x in (os.path.join(stored, f"{pot}-{flop}.bin"), os.path.join(solves, f"{pot}_app-{flop}.bin")) if os.path.exists(x))
    out = subprocess.run(["nice", "-n", "10", "node", READ, own, os.path.join(solves, f)], capture_output=True, text=True, check=True).stdout
    with open(to + ".new", "w") as g:
        g.write(out)
    os.replace(to + ".new", to)
    print(f[:-4])
