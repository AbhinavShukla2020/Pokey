#!/usr/bin/env python3
"""Why has a play no grade? lost.py RESULTS   Of all plays, by the first reason that holds: ours gives none; a voter cannot say (this way too seldom, or the hand not there); voters differ; and for a wrong play the loss is too small."""
import collections, gzip, json, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import judge as J
R = pathlib.Path(sys.argv[1])
spots = [x for x in json.loads((J.HERE / "test.json").read_text()) if x["set"] == "choose"]
load = lambda i, s: json.loads(gzip.decompress((R / f"{i}.{s}.json.gz").read_bytes()))
for part in ("turn", "open", "facing"):
    F = collections.defaultdict(lambda: collections.Counter())
    key = "turn" if part == "turn" else "river"
    for x in spots:
        d = {s: load(x["id"], s)[key] for s in ["app"] + J.VOTERS}
        if "rows" not in d["app"]: continue
        v = {s: {(r[0], r[1], r[2]): r for r in d[s].get("rows", [])} for s in J.VOTERS}
        for r in d["app"]["rows"]:
            if part != "turn" and d["app"]["at"][r[0]]["facing"] != (part == "facing"): continue
            c = F[x["pot"], x["flop"]]; w = r[J.SHARE]; c["all"] += w
            ys, seldom, gone = [], [], []
            for s in J.VOTERS:
                at = d[s].get("at"); y = v[s].get(tuple(r[:3]))
                if not at or (at[r[0]] or 0) < J.RARE: seldom.append(s)
                elif y is None: gone.append(s)
                else: ys.append(y)
            m = r[J.MARK]
            g = J.graded(r, ys if len(ys) == 4 else [None], J.LADDER[0], 2 if part == "turn" else 3)
            why = "graded " + ("right" if g else "wrong") if g is not None else "ours has none" if m < 0 else f"ours {'right' if m else 'wrong'}: " + ("a voter goes this way under 5%" if seldom else "a voter lacks the hand" if gone else "voters differ" if m == 1 or any(y[J.TOP] or y[J.F] >= .15 for y in ys) else "loss under 3% somewhere")
            c[why] += w
            if seldom:
                for s in seldom: c[f"   seldom: {s}"] += w
    print("==", part)
    for k in sorted({k for c in F.values() for k in c}):
        print(f"  {k:52} {J.mean([100 * c[k] / c['all'] for c in F.values()]):5.1f}%")
