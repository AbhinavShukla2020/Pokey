#!/usr/bin/env python3
"""Draws the test flops and writes the list for the library program: pick.py INDEX_ROWS.json SOURCES.json POTS.json CHOOSE|CONFIRM|MORE|SIX > list.jsonl

INDEX_ROWS: [[pot, flop, share of all flops]], every stored flop. A flop is drawn with the chance of its share, none twice, the seed is fixed; the first half of the draws of a pot is for choosing a line,
the second for confirming it. btn-bb3 AcQd2d was used to try the programs and is left out.
"""
import json, random, sys

# kind: [pots, flops of each pot in each half, target], dearest first within what the money allows; the order is the order of solving.
KINDS = {
    "trusted: BTN, BB calls": (["btn-bb"], 5),
    "trusted: CO, BTN calls": (["co-btn"], 5),
    "blind against blind": (["sb-bb"], 5),
    "small blind calls": (["utg-sb", "hj-sb", "co-sb", "btn-sb"], [2, 1, 1, 2]),
    "3-bet in position": (["co-btn3", "hj-btn3", "utg-btn3", "utg-co3", "utg-hj3"], 2),
    "3-bet from the blinds": (["btn-bb3", "btn-sb3", "co-bb3", "co-sb3", "hj-bb3", "utg-bb3", "utg-sb3"], 2),
}
# Added after the first half had been counted (plan, "Addendum"): the pots trusted today that the yardstick stands for. All flops of these are one half.
MORE = {
    "trusted: big blind calls UTG, HJ, CO": (["utg-bb", "hj-bb", "co-bb"], [3, 2, 2]),
    "trusted: other calls in position": (["utg-btn", "hj-btn", "utg-co", "hj-co", "utg-hj"], 1),
}
# Second addendum: the test of the 6% line, on the flops that come next in the very same draws, after those of MORE.
SIX = {"6% line: utg-bb": (["utg-bb"], 4), "6% line: hj-bb": (["hj-bb"], 4), "6% line: co-bb": (["co-bb"], 4)}
SMALL = 0.002  # a hand of the app's ranges that a source never holds is kept in at this weight, so that it has a value


def main():
    index, sources, pots = (json.load(open(f)) for f in sys.argv[1:4])
    half = sys.argv[4]
    out, rows = {}, []
    for kind, (names, n) in {"MORE": MORE, "SIX": SIX}.get(half, KINDS).items():
        for i, pot in enumerate(names):
            k = n[i] if isinstance(n, list) else n
            left = [(f, w) for p, f, w in index if p == pot and w > 0 and (p, f) != ("btn-bb3", "AcQd2d")]
            draw = random.Random(f"pot-trust {pot}")
            got = []
            seen = dict(zip(*MORE["trusted: big blind calls UTG, HJ, CO"]))[pot] if half == "SIX" else 0
            while len(got) < max(2 * k, seen + k):
                f = draw.choices([x[0] for x in left], [x[1] for x in left])[0]
                got.append(f)
                left = [x for x in left if x[0] != f]
            for f in got[seen:seen + k] if half == "SIX" else got[:k] if half != "CONFIRM" else got[k:]:
                for s in ("long", "dec23", "x"):
                    r = sources[pot]["ranges"]
                    mix = [[round(max(b, SMALL) if a > 0 else b, 4) for a, b in zip(r["app"][p], r[s][p])] for p in (0, 1)]
                    out[f"{pot}_{s}"] = {"players": 6, "line": pots[pot], "ranges": mix}
                    rows.append({"pot": f"{pot}_{s}", "flop": f, "kind": kind})
    return out, rows


if __name__ == "__main__":
    pots, rows = main()
    json.dump({"pots": pots, "rows": rows}, sys.stdout)
