#!/usr/bin/env python3
"""Are there kinds of decisions that keep the limits? kinds.py RESULTS FACTS.json   Counts every kind named here, all steps, and says how many that are. What it finds is a guess for a fresh test, no result."""
import collections, gzip, json, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import judge as J
R, facts = pathlib.Path(sys.argv[1]), json.loads(pathlib.Path(sys.argv[2]).read_text())
spots = [x for x in json.loads((J.HERE / "test.json").read_text()) if x["set"] == "choose"]
SRC = ["app"] + J.VOTERS + J.RANGES + ["finer"]
data = {x["id"]: {s: json.loads(gzip.decompress((R / f"{x['id']}.{s}.json.gz").read_bytes())) for s in SRC} for x in spots}
# Kinds, all named before the first count. Hands: strength group of cards.js. Gap: how far our second kind of play is behind our best one, a thing of our own solve that would be known when dealing.
way = lambda l: "checked through" if l == ["x", "x"] else "first player bet, call" if l[0][0] == "b" else "second player bet, call" if len(l) == 3 and l[2] == "c" else "raised"
def spot_of(acts, facing):
    if not facing: return "first to act" if not acts else "after a check"
    return "facing a raise" if sum(a[0] in "br" for a in acts) > 1 else "facing a bet"
def hand_of(h, river):
    g, draw = h
    if g <= 1: return "nothing, drawing" if draw else "nothing"
    return "weak or middle pair" if g <= 3 else "top pair or overpair" if g == 4 else "two pair or better"
def build(part):
    """[(flop, turn, kinds of the row, share, app row, votes, judges)]"""
    out = []
    key = "turn" if part == "turn" else "river"
    for x in spots:
        d = data[x["id"]]
        a = d["app"][key]
        if "rows" not in a: continue
        get = {s: d[s][key] for s in J.VOTERS + J.RANGES}
        get.update({"finer": d["finer"]["turn"]} if part == "turn" else {"finerA": d["finer"]["riverA"], "finerB": d["finer"]["riverB"]})
        v = {s: {(r[0], r[1], r[2]): r for r in g.get("rows", [])} for s, g in get.items()}
        gap = collections.defaultdict(list)
        for r in a["rows"]: gap[r[0], r[1]].append(r[J.LOSS])
        for r in a["rows"]:
            n = a["at"][r[0]]
            k = (r[0], r[1], r[2])
            said = lambda s, least: v[s].get(k) if get[s].get("at") and (get[s]["at"][r[0]] or 0) >= least else None
            l = sorted(gap[k[:2]])
            g2 = l[1] if len(l) > 1 else 0
            s, h = spot_of(n["acts"], n["facing"]), hand_of(facts[x["id"]]["hands"][key][str(r[1])], key == "river")
            f = way(x["line"])
            tl = d["app"].get("line")
            kinds = {("all",), ("flop " + f,), (s,), (h,), (f"gap {'under 1' if g2 < .01 else '1 to 4' if g2 < .04 else '4 to 10' if g2 < .1 else 'over 10'}%",), ("pot " + x["pot"],), ("flop " + f, s), (s, h)}
            if key == "river" and tl: kinds |= {("turn " + ("checked" if tl == ["x", "x"] else "bet"),), ("turn " + ("checked" if tl == ["x", "x"] else "bet"), h)}
            out.append(((x["pot"], x["flop"]), x["id"], kinds, r, [said(q, J.RARE) for q in J.VOTERS], {j: said(j, J.GONE) for j in get if j not in J.VOTERS}))
    return out
looked = good = 0
for part in ("turn", "river"):
    rows = build(part)
    kinds = sorted({k for r in rows for k in r[2]})
    st = 2 if part == "turn" else 3
    for k in kinds:
        mine = [r for r in rows if k in r[2]]
        for n, step in enumerate(J.LADDER):
            js = list(mine[0][5])
            T = collections.defaultdict(lambda: {j: [0.] * 5 for j in js})
            for fl, _, _, r, votes, ys in mine:
                g = J.graded(r, votes, step, st)
                for j in js:
                    t = T[fl][j]; t[0] += r[6]
                    if g is None: continue
                    t[1] += r[6]; y = ys[j]
                    if y is None: continue
                    t[2] += r[6]
                    if g != (1 if y[5] or y[3] >= .15 or y[4] < .005 else 0):
                        t[3] += r[6]; t[4] += r[6] * ((y[4] if g else r[4]) >= .025)
            m = {j: [J.mean([100 * t[j][a] / t[j][b] if t[j][b] else None for t in T.values()]) for a, b in ((3, 2), (4, 2), (1, 0))] for j in js}
            se = {j: J.error([100 * t[j][3] / t[j][2] if t[j][2] else None for t in T.values()]) for j in js}
            weight = sum(t[js[0]][0] for t in T.values()) / sum(t[js[0]][0] for t in [*collections.defaultdict(lambda: 0).values()] or [{js[0]: [1]}])
            looked += 1
            ok = len(T) >= 8 and all(x[0] <= 1.0 and x[1] <= .2 and x[2] >= 40 for x in m.values())
            good += ok
            if ok or k == ("all",) or "-a" in sys.argv:
                print(f"{part:6}step {n+1} {' / '.join(k):46} flops {len(T):2} weight {weight:5.1f} graded {m[js[0]][2]:5.1f} | " + "  ".join(f"{j} {m[j][0]:.2f}+-{se[j]:.2f} ({m[j][1]:.2f})" for j in js), "<-- keeps the limits" if ok else "")
print(f"{looked} counts, {good} keep what was asked to choose a step (1.0 turned, 0.2 large by the mean, 40% graded)")
