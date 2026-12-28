#!/usr/bin/env python3
"""Where the turned grades are, today's rule: split.py ROWS_FOLDER PICKED.json ..  Looked at after the count, decides nothing. Without dec23, and by who plays (first or second to act)."""
import collections, json, pathlib, sys

data = collections.OrderedDict()
for f in sys.argv[2:]:
    for r in json.loads(pathlib.Path(f).read_text())["rows"]:
        p = pathlib.Path(sys.argv[1]) / f"{r['pot']}-{r['flop']}.json"
        if p.exists():
            pot, s = r["pot"].rsplit("_", 1)
            data.setdefault(r["kind"], {}).setdefault((pot, r["flop"]), {})[s] = json.loads(p.read_text())["rows"]


def rate(rows, large):
    g = [x for x in rows if x[4] >= 0]
    t = [x for x in g if x[4] != (1 if x[11] or x[10] < 0.005 else 0) and (not large or (x[10] if x[4] else x[7]) >= 0.025)]
    return 100 * sum(x[0] for x in t) / max(1e-9, sum(x[0] for x in g))


for kind, flops in data.items():
    print(kind, len(flops), "flops")
    for name, src, who in (("all", "dec23 long x", None), ("without dec23", "long x", None), ("first to act", "dec23 long x", 0), ("second to act", "dec23 long x", 1)):
        v = [[sum(rate([x for x in d[s] if who in (None, x[1])], l) for s in src.split()) / len(src.split()) for l in (0, 1)] for d in flops.values()]
        print(f"  {name:14} turned {sum(a for a, _ in v) / len(v):5.2f}  large {sum(b for _, b in v) / len(v):5.2f}")
