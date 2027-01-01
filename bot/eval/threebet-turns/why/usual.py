#!/usr/bin/env python3
"""Only decisions that our own solution reaches by usual plays: usual.py RESULTS   Every action on the way, flop and turn, made at least so often by the range. The others would not be dealt, so they count nowhere. 3 of 4 voters speak."""
import collections, gzip, json, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import judge as J
R = pathlib.Path(sys.argv[1])
spots = [x for x in json.loads((J.HERE / "test.json").read_text()) if x["set"] == "choose"]
load = lambda i, s: json.loads(gzip.decompress((R / f"{i}.{s}.json.gz").read_bytes()))
for part in ("turn", "open", "facing"):
    key, st = ("turn", 2) if part == "turn" else ("river", 3)
    js = J.JUDGES[part]
    D = []
    for x in spots:
        d = {s: load(x["id"], s) for s in ["app"] + J.VOTERS + J.RANGES + ["finer"]}
        if "rows" in d["app"][key]: D.append((x, d["app"][key], {s: d["finer"]["turn" if part == "turn" else "river" + s[-1]] if s.startswith("finer") else d[s][key] for s in J.VOTERS + js}))
    print("==", part)
    whole = None
    for least in (.05, .07, .10, .15, .20):
        for n in (1, 2, 3):
            F = collections.defaultdict(lambda: {j: [0.] * 7 for j in js})
            for x, a, by in D:
                rows = [r for r in a["rows"] if a["at"][r[0]]["rare"] >= least]
                J.count({**a, "rows": rows}, by, st, J.LADDER[n], js, None if part == "turn" else part == "facing", F[x["pot"], x["flop"]])
            q = lambda j, u, v: [100 * f[j][u] / f[j][v] if f[j][v] else None for f in F.values()]
            kept = sum(f[js[0]][0] for f in F.values()); whole = whole or kept
            print(f"  every play {least:.0%}, step {n + 1}: {len([1 for f in F.values() if f[js[0]][0]])} flops, {100 * kept / whole:3.0f}% of the plays left, graded {J.mean(q(js[0], 1, 0)):4.1f}+-{J.error(q(js[0], 1, 0)):.1f} | " + "  ".join(f"{j} {J.mean(q(j, 4, 2)):.2f}+-{J.error(q(j, 4, 2)):.2f} ({J.mean(q(j, 5, 2)):.2f}) unseen {100 - J.mean(q(j, 2, 1)):.1f}" for j in js))
