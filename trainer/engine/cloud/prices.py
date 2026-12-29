#!/usr/bin/env python3
"""What libraries of different sizes and bets would cost: prices.py TREES.txt GB_DIR BILL   (from measured numbers; nothing is started)

TREES.txt: id, bits, rounds and GB (32 bits) with each of the four menus, for the 605 flops of 26 December. GB_DIR/gb-MENU.json: GB of a flop of three
suits for each pot. BILL: what Modal took for those 605 flops; the formula is scaled to it."""
import json, pathlib, sys

import price

W = pathlib.Path(sys.argv[2])
P = json.loads((pathlib.Path(__file__).parent / "queue/pots.json").read_text())
T = {}
for l in open(sys.argv[1]):
    a = l.split()
    T.setdefault(a[0].rsplit("-", 1)[0], []).append([float(x) for x in a[3:7]])
MENUS = ["", "river2", "mixed", "three"]
GB = [json.loads((W / f"gb-{m or 'now'}.json").read_text()) for m in MENUS]


def one(gb, menu):
    s, _, kind = price.expect_listed({"match": "", "flop": "", "gb": gb, "turns": False}, menu)
    return (s + 30) / 3600 * price.rate(kind), s


def mean(pot, i):
    """Dollars (unscaled) and seconds of an average flop of a pot. A flop of three suits is the biggest: the others are 0.86 of it on average."""
    rows = [one(x[i], MENUS[i]) for x in T[pot]] if pot in T else [one(GB[i][pot] * SMALLER, MENUS[i])]
    return [sum(r[k] for r in rows) / len(rows) for k in (0, 1)]


known = [p for p in T if p in GB[0] and GB[0][p]]
SMALLER = sum(sum(x[0] for x in T[p]) / len(T[p]) / GB[0][p] for p in known) / len(known)
SCALE = float(sys.argv[3]) / sum(one(x[0], "")[0] for v in T.values() for x in v)
print(f"an average flop has {SMALLER:.2f} of the size of one of three suits; the bill was {SCALE:.2f} of the formula")
have = [(p, len(v)) for p, v in T.items()]
for name in ("standard", "live"):
    pots = [p for p in P[name] if p != "limp-bb" and all(g.get(p) for g in GB)]
    print(f"\n{name}: ten commonest {', '.join(pots[:10])}; {len(pots)} pots in all")
    for what, l in (("606 as solved now", have if name == "standard" else None), ("100 flops of the ten commonest", [(p, 100) for p in pots[:10]]), (f"all 1,755 of the commonest, {pots[0]}", [(pots[0], 1755)]), ("all 1,755 of the ten commonest", [(p, 1755) for p in pots[:10]]), (f"everything, {len(pots)} pots", [(p, 1755) for p in pots])):
        if not l:
            continue
        cells = []
        for i in range(4):
            d = sum(n * mean(p, i)[0] for p, n in l) * SCALE
            h = sum(n * mean(p, i)[1] for p, n in l) / 3600
            cells.append(f"${d:,.0f} {h / 36:,.1f} h / {h / 100:,.1f} h")
        print(f"  {what} ({sum(n for _, n in l):,}): " + " | ".join(cells))
if len(sys.argv) > 4:
    for p in sys.argv[4].split(","):
        print(p, [round(100 * mean(p, i)[0] * SCALE, 1) for i in range(4)], "cents a flop")
