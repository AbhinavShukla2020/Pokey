#!/usr/bin/env python3
"""The test of the 6% line, counted once: six.py ROWS_FOLDER SIX.json CHOOSE.json CONFIRM.json. Plan: pot-trust-plan.md, second addendum.

New flops of utg-bb, hj-bb, co-bb: pots weighted by their stored flops. btn-bb: its 10 flops from before, no verdict. A flop counts only with all three sources."""
import json, math, pathlib, sys
from count import LIMIT, TODAY, err, mean, one

SIX = (0.06, 0.15, 0.0)
STORED = {"utg-bb": 120, "hj-bb": 83, "co-bb": 50, "btn-bb": 92}
folder = pathlib.Path(sys.argv[1])
flops = {}
for f in sys.argv[2:]:
    for r in json.loads(pathlib.Path(f).read_text())["rows"]:
        pot, source = r["pot"].rsplit("_", 1)
        if pot in STORED:
            flops.setdefault(pot, {}).setdefault(r["flop"], {})[source] = folder / f"{r['pot']}-{r['flop']}.json"
lack = [p.stem for v in flops.values() for s in v.values() for p in s.values() if not p.exists()]
flops = {pot: {f: {s: one(p, [TODAY, SIX])[0] for s, p in v.items()} for f, v in w.items() if all(p.exists() for p in v.values())} for pot, w in flops.items()}


def pot_figures(pot, rule, source=None):
    """[turned, its error, large, its error, false marks, wrong marks, graded], as in count.py."""
    rate = lambda c, a, b: 100 * c[a] / c[b] if c[b] else 0.0
    cells = [[c[rule] for s, c in v.items() if source in (None, s)] for v in flops[pot].values()]
    t, l = ([mean([rate(c, k, 1) for c in v]) for v in cells] for k in (2, 3))
    share = lambda k: 100 * mean([mean([c[k] / c[0] for c in v]) for v in cells])
    return [mean(t), err(t), mean(l), err(l), share(5), share(4), share(1)]


def together(pots, rule, source=None):
    all_ = sum(STORED[p] for p in pots)
    x = [(STORED[p] / all_, pot_figures(p, rule, source)) for p in pots]
    return [math.sqrt(sum((w * f[k]) ** 2 for w, f in x)) if k in (1, 3) else sum(w * f[k] for w, f in x) for k in range(7)]


def say(x):
    return f"turned {x[0]:5.2f} +-{x[1]:.2f} | large {x[2]:5.2f} +-{x[3]:.2f} | wrong marks false {100 * x[4] / x[5] if x[5] else 0:5.1f}% | graded {x[6]:3.0f}% | called wrong {x[5]:4.1f}%"


def verdict(x):
    met = x[0] <= LIMIT["turned"] and x[2] <= LIMIT["large"] and 100 * x[4] <= LIMIT["false"] * x[5]
    return "FAILS" if not met else "PASSES" if x[0] + x[1] <= LIMIT["turned"] and x[2] + x[3] <= LIMIT["large"] else "ONLY JUST MET, does not pass"


new = ["utg-bb", "hj-bb", "co-bb"]
if __name__ == "__main__":
    print(f"not there: {len(lack)} {' '.join(lack)}")
    gone = sum(4 - len(flops[p]) for p in new)
    for name, rule in (("6% line", SIX), ("today's line", TODAY)):
        x = together(new, rule)
        print(f"\n{name}\n  weighted {say(x)}  {'NO VERDICT, flops missing' if gone > 1 else verdict(x)}")
        for s in ("dec23", "long", "x"):
            print(f"    {s:6} {say(together(new, rule, s))}")
        for p in [*new, "btn-bb"]:
            print(f"  {p:7}{len(flops[p]):3} {say(pot_figures(p, rule))}{'  (flops of before)' if p == 'btn-bb' else ''}")
        print("  graded in all four pots by stored flops: %.1f%%" % together([*new, "btn-bb"], rule)[6])
        print("  by flop, turned/large: " + ", ".join(f"{p} {f} {mean([100 * c[rule][2] / c[rule][1] for c in v.values()]):.1f}/{mean([100 * c[rule][3] / c[rule][1] for c in v.values()]):.1f}" for p in new for f, v in flops[p].items()))
