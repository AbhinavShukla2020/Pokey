#!/usr/bin/env python3
"""The verdict of FOURBET-AGREE.md: judge.py ROWS_FOLDER [--voters a,b --judges c,d]. ROWS_FOLDER holds POT_SOURCE-FLOP.json from rows.py.
The rule and the sums are those of ../threebet-agree/judge.py. Other: every pot is a kind of its own, no verdict with fewer than FLOPS flops, and the stored and the new flops are also shown apart.
A row: [share, player, first?, kind, app's mark, doubt, f, loss, range's f, other f, other loss, other played?, key]. Every flop counts alike. A flop that lacks a source is named and gives no verdict."""
import collections, json, math, pathlib, sys
arg = lambda n, d: sys.argv[sys.argv.index(n) + 1].split(",") if n in sys.argv else d
V, J = arg("--voters", ["long", "dec23", "s102", "s103"]), arg("--judges", ["next", "gtopen"])
LEAST, MARGIN, LARGE = 0.005, 0.03, 0.025
FLOPS = 12
STORED = {"Jh7s4s", "8c5s3h", "AcJsTs", "ThTc6c", "As6d2h", "KsJh4c"}  # the others were solved for the test
LIMIT = (1.5, 0.3, 10.0, 40.0)
true = lambda x: 1 if x[11] or x[10] < LEAST else 0
D = collections.defaultdict(dict)
for f in pathlib.Path(sys.argv[1]).glob("*.json"):
    pot, rest = f.stem.rsplit("_", 1)
    s, flop = rest.split("-", 1)
    if s in V + J: D[pot, flop][s] = f
out, lacking = collections.defaultdict(list), []
for (pot, flop), files in sorted(D.items()):
    if any(s not in files for s in V + J): lacking.append(f"{pot}-{flop}"); continue
    kind = pot
    d = {s: json.loads(f.read_text()) for s, f in files.items()}
    by = {s: {x[12]: x for x in v["rows"]} for s, v in d.items()}
    every = {k: x for s in by.values() for k, x in s.items()}
    total = sum(x[0] for x in every.values())
    graded = {}
    for k, x in every.items():
        votes = [by[s].get(k) for s in V]
        if x[4] < 0 or None in votes: continue
        if x[4] == 1 and all(true(v) for v in votes): graded[k] = 1
        if x[4] == 0 and x[7] >= MARGIN and all(not v[11] and v[10] >= MARGIN for v in votes): graded[k] = 0
    for j in J:
        # Grades on hands this judge does not hold cannot be checked; their share is shown.
        seen = [k for k in graded if k in by[j]]
        G, A = sum(every[k][0] for k in seen), sum(every[k][0] for k in graded)
        W = sum(every[k][0] for k in seen if not graded[k])
        bad = [k for k in seen if graded[k] != true(by[j][k])]
        T = sum(every[k][0] for k in bad)
        L = sum(every[k][0] for k in bad if (by[j][k][10] if graded[k] else every[k][7]) >= LARGE)
        F = sum(every[k][0] for k in bad if not graded[k])
        out[kind, j].append([100 * T / G if G else None, 100 * L / G if G else None, 100 * F / W if W else None, 100 * A / total, 100 * (A - G) / A if A else None, flop in STORED])  # None: nothing to count, never a zero
        print(f"{kind:9}{pot:9}{flop:8}{j:7}" + "".join("      -" if z is None else f"{z:7.2f}" for z in out[kind, j][-1][:5]))
def mean(l):
    l = [x for x in l if x is not None]
    return sum(l) / len(l) if l else math.nan
print("\nkind     judge  turned large false graded unseen")
for kind in sorted({k for k, _ in out}):
    rows = [out[kind, j] for j in J]
    ok = True
    for j, r in zip(J, rows):
        m = [mean(c) for c in zip(*r)]
        ok &= m[0] <= LIMIT[0] and m[1] <= LIMIT[1] and m[2] <= LIMIT[2] and m[3] >= LIMIT[3]
        print(f"{kind:9}{j:7}" + "".join(f"{z:7.2f}" for z in m[:5]), len(r), "flops")
        for name, part in (("stored", [x for x in r if x[5]]), ("new", [x for x in r if not x[5]])):
            if part: print(f"  {name:14}" + "".join(f"{mean(c):7.2f}" for c in list(zip(*part))[:5]), len(part), "flops, no verdict")
    for c, name in ((0, "turned"), (1, "large")):
        v = [x for x in (mean([r[i][c] for r in rows]) for i in range(len(rows[0]))) if x == x]
        m, se = mean(v), math.sqrt(sum((x - mean(v)) ** 2 for x in v) / max(1, len(v) - 1) / len(v)) if v else math.nan
        ok &= m + se <= LIMIT[c]
        print(f"  both judges, {name}: {m:.2f} +-{se:.2f}, limit {LIMIT[c]}")
    print(f"  {kind}: {'no verdict, too few flops' if len(rows[0]) < FLOPS else 'PASSES' if ok else 'FAILS'}")
if lacking: print("no verdict yet, a source is missing:", ", ".join(lacking))
