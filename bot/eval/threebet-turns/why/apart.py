#!/usr/bin/env python3
"""How close would two sets of ranges have to be? apart.py RESULTS FACTS.json RANGES.json
Each other source against the app's own marks on each of the 40 turns: how many turn, by how far the two ranges are apart when the turn comes and before the flop. `finer` has our ranges: distance 0."""
import collections, gzip, json, math, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import judge as J
R, facts, ranges = pathlib.Path(sys.argv[1]), json.loads(pathlib.Path(sys.argv[2]).read_text()), json.loads(pathlib.Path(sys.argv[3]).read_text())
spots = [x for x in json.loads((J.HERE / "test.json").read_text()) if x["set"] == "choose"]
SRC = J.VOTERS + J.RANGES
def combos(i):
    a, b = divmod(i, 13)
    return 6 if a == b else 12 if SUITED_BELOW == (a < b) else 4
# Which half of the grid is offsuit: cards.js, row above column. Told by the pots' own numbers: sources.txt has 162 and 147 combinations for btn-bb3.
SUITED_BELOW = True
if abs(sum(w * combos(i) for i, w in enumerate(ranges["btn-bb3"]["app"][0])) - 162) > 1: SUITED_BELOW = False
assert abs(sum(w * combos(i) for i, w in enumerate(ranges["btn-bb3"]["app"][0])) - 162) < 1.5
def before(pot, s, p):
    a, b = ranges[pot]["app"][p], ranges[pot][s][p]
    x, y = [sum(w * combos(i) for i, w in enumerate(l)) for l in (a, b)]
    return 50 * sum(combos(i) * abs(u / x - v / y) for i, (u, v) in enumerate(zip(a, b)))
def line(pts):
    n = sum(w for *_, w in pts); mx = sum(x * w for x, _, w in pts) / n; my = sum(y * w for _, y, w in pts) / n
    b = sum(w * (x - mx) * (y - my) for x, y, w in pts) / sum(w * (x - mx) ** 2 for x, _, w in pts)
    r = sum(w * (x - mx) * (y - my) for x, y, w in pts) / math.sqrt(sum(w * (x - mx) ** 2 for x, _, w in pts) * sum(w * (y - my) ** 2 for _, y, w in pts))
    return my - b * mx, b, r
pre, now = [], []
for x in spots:
    for s in SRC:
        k = "|".join(sorted(("app", s)))
        t = facts[x["id"]]["turn"][k]
        if None not in t: pre += [before(x["pot"], s, p) for p in (0, 1)]; now += [100 * y for y in t]
a, b, r = line([(u, v, 1) for u, v in zip(pre, now)])
print(f"before the flop {J.mean(pre):.1f}% apart, when the turn comes {J.mean(now):.1f}%. Turn = {a:.1f} + {b:.2f} x before, correlation {r:.2f}; {100*sum(v > u for u, v in zip(pre, now)) / len(pre):.0f}% grew")
for part, names in (("turn", ["finer"]), ("river", ["finerA", "finerB"])):
    pts, zero = [], collections.defaultdict(lambda: [0, 0])
    who = {0: [], 1: []}
    for x in spots:
        d = {s: json.loads(gzip.decompress((R / f"{x['id']}.{s}.json.gz").read_bytes())) for s in ["app"] + SRC + ["finer"]}
        a = d["app"][part]
        if "rows" not in a: continue
        for s in SRC + names:
            g = d["finer"]["turn" if part == "turn" else "river" + s[-1]] if s.startswith("finer") else d[s][part]
            if not g.get("at"): continue
            v = {(r[0], r[1], r[2]): r for r in g["rows"]}
            bad = all_ = 0
            for r in a["rows"]:
                y = v.get((r[0], r[1], r[2]))
                if r[7] < 0 or y is None or (g["at"][r[0]] or 0) < .05: continue
                all_ += r[6]; bad += r[6] * ((1 if y[5] or y[3] >= .15 or y[4] < .005 else 0) != r[7])
            if not all_: continue
            if s in names: z = zero[s, x["pot"], x["flop"]]; z[0] += bad; z[1] += all_
            else:
                t = facts[x["id"]]["turn"]["|".join(sorted(("app", s)))]
                pts.append((100 * sum(t) / 2, 100 * bad / all_, 1))
    base = {s: J.mean([100 * b / a for (q, *_), (b, a) in zero.items() if q == s]) for s in names}
    print(f"\n{part}: with our own ranges {', '.join(f'{s} turns {v:.2f}%' for s, v in base.items())} of the app's marks")
    pts.sort()
    for lo, hi in ((0, 25), (25, 30), (30, 35), (35, 40), (40, 50), (50, 100)):
        l = [p for p in pts if lo <= p[0] < hi]
        if l: print(f"  {lo:2} to {hi}% apart: {J.mean([p[1] for p in l]):5.2f}% turn +-{J.error([p[1] for p in l]):.2f} ({len(l)} pairs)")
    a, b, r = line(pts)
    z = base[names[-1]]
    m, d = J.mean([p[1] for p in pts]), J.mean([p[0] for p in pts])
    print(f"  line through the pairs alone: {a:.2f} + {b:.3f} x distance, correlation {r:.2f}")
    print(f"  line from {z:.2f}% at 0 through the middle ({d:.0f}%, {m:.2f}%): 1.5% turned at {(1.5 - z) / ((m - z) / d):.0f}% apart, 1.2% at {(1.2 - z) / ((m - z) / d):.0f}%; if the error grows with the square: {d * math.sqrt(max(0, 1.5 - z) / (m - z)):.0f}% and {d * math.sqrt(max(0, 1.2 - z) / (m - z)):.0f}%")
