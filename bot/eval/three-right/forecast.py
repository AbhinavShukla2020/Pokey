#!/usr/bin/env python3
"""A forecast for the range test of THREE-RIGHT-PLAN.md from two-player 3-bet flops that were solved with other ranges: forecast.py ROWS_FOLDER   (rows of threebet-agree/rows-id.mjs)
Right: the app makes the play at least half the time and has it at most 2% behind, and both veto sets have it as the favourite, at 15% or under 0.5% behind. Wrong: the app has it over 20% behind and never makes it, vetoes: under 15% and behind.
Shares by weight, every flop alike. Vetoes dec23 and a second set; night4 was never solved there, so each of long, s102, s103 takes its place in turn."""
import collections, json, math, pathlib, sys
D = collections.defaultdict(dict)
for f in pathlib.Path(sys.argv[1]).glob("*.json"):
    pot, rest = f.stem.rsplit("_", 1); s, flop = rest.split("-", 1); D[pot, flop][s] = {x[12]: x for x in json.loads(f.read_text())["rows"]}
true = lambda x: x[11] or x[10] < .005
mean = lambda l: sum(l) / len(l) if l else math.nan
print("kind      vetoes       judge    right: turned large | all: turned large | plays graded, right named for, flops")
for kind in ("blinds", "position"):
    for second in (None, "long", "s102", "s103"):
        V = ["dec23", second] if second else []
        for j in ("next", "gtopen"):
            out = []
            for (pot, flop), by in sorted(D.items()):
                if (kind == "blinds") != (pot.split("-")[1][:2] in ("bb", "sb")) or any(s not in by for s in V + [j]) : continue
                every = {k: x for s in by.values() for k, x in s.items()}; total = sum(x[0] for x in every.values()); hands = sum(x[0] for x in every.values() if x[6] >= .5)
                R = [0, 0, 0]; W = [0, 0, 0]; a = r = 0
                for k, x in every.items():
                    v = [by[s].get(k) for s in V]; y = by[j].get(k)
                    if None in v: continue
                    g = 1 if x[6] >= .5 and x[7] <= .02 and all(true(q) for q in v) else 0 if x[6] < .15 and x[7] > .2 and all(not true(q) for q in v) else None
                    if g is None: continue
                    a += x[0]; r += x[0] * g
                    if y is None: continue
                    T = R if g else W; T[0] += x[0]; bad = bool(true(y)) != bool(g); T[1] += x[0] * bad; T[2] += x[0] * (bad and (y[10] if g else x[7]) >= .025)
                if R[0]: out.append([100 * R[1] / R[0], 100 * R[2] / R[0], 100 * (R[1] + W[1]) / (R[0] + W[0]), 100 * (R[2] + W[2]) / (R[0] + W[0]), 100 * a / total, 100 * r / hands if hands else 0])
            m = [mean(c) for c in zip(*out)]; se = [math.sqrt(sum((x - y) ** 2 for x in c) / max(1, len(c) - 1) / len(c)) for c, y in zip(zip(*out), m)]
            if m: print(f"{kind:9} {'+'.join(V) or 'none':12} {j:7}" + "".join(f"{x:7.2f}±{e:.2f}" for x, e in zip(m, se)), len(out))
