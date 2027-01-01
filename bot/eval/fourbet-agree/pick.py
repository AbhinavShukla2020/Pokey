#!/usr/bin/env python3
"""The test flops and the order of solving of FOURBET-AGREE.md: pick.py STORED LIST.json > test.json

Nothing is drawn: both pots get the first twelve flops of the set that stands for all 1,755 (`flops` in trainer/library.json, chosen on December 23 from the cards alone by flop-set.mjs). The first six are stored, the next six are not.
The app's own solves of those come first, then flop after flop with all sources, both pots in turn, so that what is done at any time is whole flops.
"""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
POTS = {"btn-bb4": "4-bettor in position", "co-btn4": "4-bettor first to act"}
SOURCES = ["long", "dec23", "s102", "s103", "next", "gtopen"]
flops = json.load(open(os.path.join(HERE, "../../../trainer/library.json")))["flops"][:12]
stored = set(os.listdir(sys.argv[1]))
new = [[p, f, "app"] for f in flops for p in POTS if f"{p}-{f}.bin" not in stored]
json.dump(new + [[p, f, s] for f in flops for p in POTS for s in SOURCES], open(sys.argv[2], "w"))
print(json.dumps([{"pot": p, "flop": f, "kind": k, "stored": [p, f, "app"] not in new} for p, k in POTS.items() for f in flops], indent=1))
