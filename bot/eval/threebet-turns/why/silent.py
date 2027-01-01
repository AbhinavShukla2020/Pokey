#!/usr/bin/env python3
"""A voter who cannot say (the hand is not there, or it goes this way under 5%): does it have to take the grade away? silent.py RESULTS
Counts the three steps with at least 4 (the rule of stage 1), 3 or 2 voters who do say, all of those agreeing. Then where a hand is lacking, and what the two judges think of the grades that come back."""
import collections, gzip, json, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import judge as J
R = pathlib.Path(sys.argv[1])
spots = [x for x in json.loads((J.HERE / "test.json").read_text()) if x["set"] == "choose"]
SRC = ["app"] + J.VOTERS + J.RANGES + ["finer"]
data = {x["id"]: {s: json.loads(gzip.decompress((R / f"{x['id']}.{s}.json.gz").read_bytes())) for s in SRC} for x in spots}
for part in ("turn", "open", "facing"):
    st, key = (2, "turn") if part == "turn" else (3, "river")
    rows, where = [], collections.Counter()
    for x in spots:
        d = data[x["id"]]; a = d["app"][key]
        if "rows" not in a: continue
        get = {s: d[s][key] for s in J.VOTERS + J.RANGES}
        get.update({"finer": d["finer"]["turn"]} if part == "turn" else {"finerA": d["finer"]["riverA"], "finerB": d["finer"]["riverB"]})
        v = {s: {(r[0], r[1], r[2]): r for r in g.get("rows", [])} for s, g in get.items()}
        for r in a["rows"]:
            n = a["at"][r[0]]
            if part != "turn" and n["facing"] != (part == "facing"): continue
            say = lambda s, least: v[s].get((r[0], r[1], r[2])) if get[s].get("at") and (get[s]["at"][r[0]] or 0) >= least else None
            for s in J.VOTERS:
                if get[s].get("at") and (get[s]["at"][r[0]] or 0) >= J.RARE and not v[s].get((r[0], r[1], r[2])): where["first decision" if not n["acts"] else "after " + " ".join(q[0] for q in n["acts"])] += r[6] / 4
                where["all"] += r[6] / 4
            rows.append(((x["pot"], x["flop"]), r, [say(s, J.RARE) for s in J.VOTERS], {j: say(j, J.GONE) for j in get if j not in J.VOTERS}))
    print("==", part, "| a hand is lacking:", ", ".join(f"{k} {100 * w / where['all']:.1f}%" for k, w in where.most_common() if k != "all"))
    js = list(rows[0][3])
    for q in (4, 3, 2):
        for n, step in enumerate(J.LADDER):
            T = collections.defaultdict(lambda: {j: [0.] * 5 for j in js})
            for fl, r, votes, ys in rows:
                l = [y for y in votes if y]
                g = J.graded(r, l, step, st) if len(l) >= q else None
                for j in js:
                    t = T[fl][j]; t[0] += r[6]
                    if g is None: continue
                    t[1] += r[6]; y = ys[j]
                    if y is None: continue
                    t[2] += r[6]
                    if g != (1 if y[5] or y[3] >= .15 or y[4] < .005 else 0):
                        t[3] += r[6]; t[4] += r[6] * ((y[4] if g else r[4]) >= .025)
            f = lambda j, a, b: [100 * t[j][a] / t[j][b] if t[j][b] else None for t in T.values()]
            print(f"  {q} speak, step {n + 1}: graded {J.mean(f(js[0], 1, 0)):5.1f} | " + "  ".join(f"{j} {J.mean(f(j, 3, 2)):.2f}+-{J.error(f(j, 3, 2)):.2f} ({J.mean(f(j, 4, 2)):.2f}) unseen {100 - J.mean(f(j, 2, 1)):.0f}" for j in js))
