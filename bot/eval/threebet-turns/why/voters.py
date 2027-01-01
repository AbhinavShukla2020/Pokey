#!/usr/bin/env python3
"""Who takes the grades away, and are they the odd one out? voters.py RESULTS FACTS.json   From the 320 solves of stage 1, to find the cause; no voter is dropped for it."""
import collections, gzip, itertools, json, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import judge as J
R, facts = pathlib.Path(sys.argv[1]), json.loads(pathlib.Path(sys.argv[2]).read_text())
spots = [x for x in json.loads((J.HERE / "test.json").read_text()) if x["set"] == "choose"]
load = lambda i, s: json.loads(gzip.decompress((R / f"{i}.{s}.json.gz").read_bytes()))
ALL = ["app"] + J.VOTERS + J.RANGES
data = {x["id"]: {s: load(x["id"], s) for s in ALL} for x in spots}
mean = J.mean
def flops(f):
    """Mean over flops of a share: f(spot) -> [(weight of what is counted, weight of all)]"""
    by = collections.defaultdict(lambda: [0, 0])
    for x in spots:
        for a, b in f(x):
            by[x["pot"], x["flop"]][0] += a; by[x["pot"], x["flop"]][1] += b
    return mean([100 * a / b if b else None for a, b in by.values()])
def streets(x, part):
    d = {s: data[x["id"]][s]["turn" if part == "turn" else "river"] for s in ALL}
    if "rows" not in d["app"]: return None
    v = {s: {(r[0], r[1], r[2]): r for r in d[s].get("rows", [])} for s in ALL}
    def said(s, key, least):
        if s == "app": return v[s].get(key)
        at = d[s].get("at")
        return v[s].get(key) if at and (at[key[0]] or 0) >= least else None
    rows = [r for r in d["app"]["rows"] if part == "turn" or d["app"]["at"][r[0]]["facing"] == (part == "facing")]
    return rows, said
true = lambda y: bool(y[J.TOP] or y[J.F] >= .15 or y[J.LOSS] < .005)
for part in ("turn", "open", "facing"):
    st = 2 if part == "turn" else 3
    print(f"\n== {part}")
    S = {x["id"]: streets(x, part) for x in spots}
    def share(ok):
        def f(x):
            if not S[x["id"]]: return []
            rows, said = S[x["id"]]
            return [(sum(r[J.SHARE] for r in rows if ok(r, said)), sum(r[J.SHARE] for r in rows))]
        return flops(f)
    print(f"the app alone has a grade for {share(lambda r, said: r[J.MARK] >= 0):.1f}% of the plays (right {share(lambda r, said: r[J.MARK] == 1):.1f})")
    for n, step in enumerate(J.LADDER):
        g = lambda vs: lambda r, said: J.graded(r, [said(s, r[:3] and tuple(r[:3]), .05) for s in vs], step, st) is not None
        line = [f"all four {share(g(J.VOTERS)):.1f}"] + [f"without {s} {share(g([q for q in J.VOTERS if q != s])):.1f}" for s in J.VOTERS] + [f"only {s} {share(g([s])):.1f}" for s in J.VOTERS + J.RANGES] + [f"no voter {share(g([])):.1f}"]
        print(f"  step {n + 1}:", "; ".join(line))
    # Of the app's own grades, how many does each source alone turn?
    for s in J.VOTERS + J.RANGES:
        def f(x):
            if not S[x["id"]]: return []
            rows, said = S[x["id"]]
            l = [(r, said(s, tuple(r[:3]), .01)) for r in rows if r[J.MARK] >= 0]
            return [(sum(r[J.SHARE] for r, y in l if y and true(y) != bool(r[J.MARK])), sum(r[J.SHARE] for r, y in l if y))]
        print(f"  {s:7} turns {flops(f):.2f}% of the app's grades")
    print("  conflicts, % of plays true in one and not in the other, by pairs:")
    print("          " + " ".join(f"{s:>7}" for s in ALL))
    tab = {}
    for a, b in itertools.combinations(ALL, 2):
        def f(x):
            if not S[x["id"]]: return []
            rows, said = S[x["id"]]
            l = [(r[J.SHARE], said(a, tuple(r[:3]), .01), said(b, tuple(r[:3]), .01)) for r in rows]
            return [(sum(w for w, p, q in l if p and q and true(p) != true(q)), sum(w for w, p, q in l if p and q))]
        tab[a, b] = tab[b, a] = flops(f)
    for a in ALL:
        print(f"  {a:7} " + " ".join("      -" if a == b else f"{tab[a, b]:7.2f}" for b in ALL), f"  mean {mean([tab[a, b] for b in ALL if b != a]):.2f}")
print("\n== how far the ranges are apart, % of a range, mean of the two players and the 40 turns: before the turn card / when the turn comes")
for a in ALL:
    row = []
    for b in ALL:
        if a == b: row.append("      -     "); continue
        k = "|".join(sorted((a, b)))
        row.append("%5.1f /%5.1f" % tuple(100 * mean([mean(f[w][k]) for f in facts.values() if None not in f[w][k]]) for w in ("flop", "turn")))
    print(f"  {a:7} " + " ".join(row))
