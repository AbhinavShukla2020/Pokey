#!/usr/bin/env python3
"""The 24 test flops of THREEBET-AGREE.md, once: pick.py > writes test.json, and never over one that exists.

Drawn from the stored flops by their share of all flops (w in the app's index.json), seed 20261231, pots in the order below. Not drawn: flops of the 24 seen (p3/rows) and btn-bb3 AcQd2d.
Within a kind no board comes twice, so that 12 flops are 12 boards. sb-bb3 has 6 stored flops and was not in pot-trust's kind "3-bet from the blinds", so it is left out here too.
"""
import json, os, random, sys
S = "/private/tmp/claude-501/s/173103027349/scratchpad/"
HERE = os.path.dirname(os.path.abspath(__file__))
FLOPS = "/Users/abhinavshukla/Pokey/.claude/worktrees/r107/trainer/web/data/flops/"
# 12 each: one for every pot, the rest to the pots that come up most and have most stored flops.
KINDS = {"3-bet by a blind": {"btn-bb3": 2, "btn-sb3": 2, "co-bb3": 2, "co-sb3": 2, "hj-bb3": 2, "utg-bb3": 1, "utg-sb3": 1},
         "3-bet in position": {"co-btn3": 3, "hj-btn3": 3, "utg-btn3": 2, "utg-co3": 2, "utg-hj3": 2}}

def main():
    out = os.path.join(HERE, "test.json")
    if os.path.exists(out):
        sys.exit("test.json is there already; the flops are not drawn again")
    seen = {("btn-bb3", "AcQd2d")}
    for f in os.listdir(S + "p3/rows"):
        pot, flop = f[:-5].rsplit("-", 1)
        seen.add((pot.rsplit("_", 1)[0], flop))
    stored = {}
    for p in json.load(open(FLOPS + "index.json"))["pots"]:
        b, w = p["own"].index("board"), p["own"].index("w")
        for row in next(v for k, v in p.items() if k not in ("keys", "same", "own")):
            stored.setdefault(p["same"]["match"], {})[row[b]] = row[w]
    draw = random.Random(20261231)
    got = []
    for kind, pots in KINDS.items():
        assert sum(pots.values()) == 12
        boards = set()
        for pot, n in pots.items():
            for _ in range(n):
                left = sorted((f, w) for f, w in stored[pot].items() if (pot, f) not in seen and f not in boards and w > 0)
                f = draw.choices([x[0] for x in left], [x[1] for x in left])[0]
                assert os.path.exists(f"{FLOPS}{pot}-{f}.bin")
                boards.add(f)
                got.append({"pot": pot, "flop": f, "kind": kind})
    with open(out, "x") as f:
        json.dump(got, f, indent=1)
    for x in got:
        print(x["kind"], x["pot"], x["flop"])

if __name__ == "__main__":
    main()
