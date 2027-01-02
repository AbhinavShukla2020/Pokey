#!/usr/bin/env python3
"""Hands first in from UTG, HJ and CO that lose their grade: every hand with a mark of today that any of the six sources turns in the count of opens.py, by any size (../CALL-SOURCES.md, "The cut").
cut-opens.py OPENS     OPENS: the folder with ways.json, caller3.json and December's deals. Nothing is solved. Prints the lines for `first` in trainer/web/js/apart.js and what is left.
Only names of hands come out, no source's numbers. Run it with the ways.json that holds the marks from before the cut: afterwards these hands have none that could be turned."""
import json, os, subprocess, sys
HERE, D = os.path.dirname(os.path.abspath(__file__)), sys.argv[1]
said = subprocess.run([sys.executable, HERE + "/opens.py", D, D + "/ways.json", D + "/caller3.json", D, "--pots", "utg,hj,co", "--list"], capture_output=True, text=True, check=True).stdout
size = lambda h: 6 if len(h) == 2 else 4 if h[2] == "s" else 12
go, seat = {}, None
for l in said.split("\n"):
    if l.startswith("## "): seat = l[3:].split(",")[0]; go[seat] = []
    elif l.startswith("    ") and (h := l.split()[0]) not in go[seat]: go[seat].append(h)
W = json.load(open(D + "/ways.json"))
for s, out in go.items():
    g = {h: x for h, x in W[s]["grades"].items() if x["raise"] or x["fold"]}
    stay = {h: x for h, x in g.items() if h not in out}
    kind = lambda x: "both right" if x["raise"] > 0 and x["fold"] > 0 else "raise" if x["raise"] > 0 or x["fold"] < 0 and x["raise"] == 0 else "fold"
    n = {k: [h for h, x in stay.items() if kind(x) == k] for k in ("raise", "fold", "both right")}
    clear = {k: [h for h in l if min(stay[h].values()) < 0] for k, l in n.items()}
    print(f"{s}: of {len(g)} hands with a grade {len(out)} go and {len(stay)} stay ({sum(map(size, stay)) / 13.26:.0f}% of the cards dealt): " + ", ".join(f"{len(l)} {k} ({len(clear[k])} with a wrong answer)" for k, l in n.items()))
    print("   raises:", " ".join(n["raise"])); print("   out:", " ".join(out))
