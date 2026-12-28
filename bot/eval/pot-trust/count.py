#!/usr/bin/env python3
"""Counts turned grades: count.py ROWS_FOLDER PICKED.json .. [--choose] [--rule a,b,e] [--kinds "x|y"]. Plan and limits: pot-trust-plan.md.

ROWS_FOLDER: one file POT_SOURCE-FLOP.json from rows.mjs for each solve. A rule is (a, b, e): a play made under 15% of the time is wrong only if it loses `a` of the pot or more, else it has no
grade; a play is right only if it is made at least `b` of the time and every other play of the hand loses `e` or more, else no grade. The app's rule today is (0.015, 0.15, 0).
"""
import collections, itertools, json, math, pathlib, sys

TODAY = (0.015, 0.15, 0.0)
RULES = [r for r in itertools.product((0.015, 0.025, 0.04, 0.06, 0.10), (0.15, 0.40, 0.70), (0.0, 0.01, 0.025))]
LIMIT = {"turned": 1.5, "large": 0.3, "false": 10.0}
LEAST, LARGE = 0.005, 0.025


def one(file, rules):
    """{rule: [all, graded, turned, large, wrongs, false wrongs]} of one solve, in shares of its plays; and what is missing."""
    d = json.loads(file.read_text())
    out = {r: [0.0] * 6 for r in rules}
    hand = []
    groups = []
    # Plays of one hand at one decision stand together; the loss of the others is needed for `e`.
    for x in d["rows"]:
        if hand and x[3] in [y[3] for y in hand]:
            groups.append(hand)
            hand = []
        hand.append(x)
    groups.append(hand)
    for hand in groups:
        for x in hand:
            share, _, _, _, mark, doubt, f, loss, _, _, other_loss, other_played = x
            true = 1 if other_played or other_loss < LEAST else 0
            others = min([y[7] for y in hand if y is not x], default=1.0)
            for r in rules:
                o = out[r]
                o[0] += share
                g = mark
                if mark == 1 and (f < r[1] - 1e-9 or others < r[2]):
                    g = -1
                if mark == 0 and loss < r[0]:
                    g = -1
                if g < 0:
                    continue
                o[1] += share
                o[4] += share * (g == 0)
                if g != true:
                    o[2] += share
                    o[3] += share * ((other_loss if g else loss) >= LARGE)
                    o[5] += share * (g == 0)
    return out, d["missing"] / d["all"]


def mean(l):
    return sum(l) / len(l) if l else float("nan")


def err(l):
    return math.sqrt(sum((x - mean(l)) ** 2 for x in l) / (len(l) - 1) / len(l)) if len(l) > 1 else float("nan")


def figures(cells):
    """cells: {flop: [the six numbers of each source]}. Every flop counts the same, every source of a flop too. False marks are taken of all wrong marks together."""
    rate = lambda c, a, b: 100 * c[a] / c[b] if c[b] else 0.0
    turned = [mean([rate(c, 2, 1) for c in l]) for l in cells.values()]
    large = [mean([rate(c, 3, 1) for c in l]) for l in cells.values()]
    wrong, false = (sum(mean([c[k] / c[0] for c in l]) for l in cells.values()) for k in (4, 5))
    return {"n": len(cells), "turned": mean(turned), "te": err(turned), "large": mean(large), "le": err(large), "false": 100 * false / wrong if wrong else 0.0,
            "graded": 100 * mean([mean([c[1] / c[0] for c in l]) for l in cells.values()]), "wrong": 100 * wrong / len(cells)}


meets = lambda x: x["turned"] <= LIMIT["turned"] and x["large"] <= LIMIT["large"] and x["false"] <= LIMIT["false"]
say = lambda x: f"{x['n']:3} flops | turned {x['turned']:5.2f} +-{x['te']:.2f} | large {x['large']:5.2f} +-{x['le']:.2f} | wrong marks false {x['false']:5.1f}% | graded {x['graded']:3.0f}% | called wrong {x['wrong']:4.1f}%"


def main(a):
    opt = lambda k: a[a.index(k) + 1] if k in a else None
    folder = pathlib.Path(a[0])
    picked = [json.loads(pathlib.Path(f).read_text())["rows"] for f in a[1:] if f.endswith(".json")]
    rules = [tuple(float(x) for x in opt("--rule").split(","))] if opt("--rule") else RULES if "--choose" in a else [TODAY]
    data = collections.OrderedDict()
    lack = []
    for r in itertools.chain(*picked):
        f = folder / f"{r['pot']}-{r['flop']}.json"
        if not f.exists():
            lack.append(f.stem)
            continue
        pot, source = r["pot"].rsplit("_", 1)
        c, missing = one(f, rules)
        data.setdefault(r["kind"], collections.OrderedDict()).setdefault((pot, r["flop"]), {})[source] = (c, missing)
    for kind, flops in data.items():
        if opt("--kinds") and kind not in opt("--kinds").split("|"):
            continue
        print(f"\n{kind}")
        at = lambda rule, source=None: figures({k: [c[rule] for s, (c, _) in v.items() if source in (None, s)] for k, v in flops.items() if source is None or source in v})
        for rule in [rules[0]]:
            print(f"  rule {rule}: {say(at(rule))} {'MEETS' if meets(at(rule)) else 'misses'}")
            for s in sorted({s for v in flops.values() for s in v}):
                print(f"    {s:6} {say(at(rule, s))}")
            print("    by flop, turned/large: " + ", ".join(f"{p} {f} {x['turned']:.1f}/{x['large']:.1f}" for (p, f), x in ((k, figures({k: [c[rule] for c, _ in v.values()]})) for k, v in flops.items())))
            print(f"    hands that never get there with the other ranges, left out: {100 * mean([m for v in flops.values() for _, m in v.values()]):.1f}%")
        if len(rules) > 1:
            good = sorted(((at(r), r) for r in rules if meets(at(r))), key=lambda x: -x[0]["graded"])
            print(f"  {len(good)} of {len(rules)} rules meet the limits here")
            for x, r in good[:3]:
                print(f"    {r}: {say(x)}")
            if not good:
                near = min(((at(r), r) for r in rules), key=lambda x: max(x[0][k] / LIMIT[k] for k in LIMIT))
                print(f"    nearest {near[1]}: {say(near[0])}")
    if lack:
        print(f"\nNOT THERE: {len(lack)}: {' '.join(lack[:12])}")


if __name__ == "__main__":
    main(sys.argv[1:])
