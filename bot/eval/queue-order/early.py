#!/usr/bin/env python3
"""Can solves be skipped? early.py: on the finished flops of measure.json, what is known after none, one, two or three of the four voters, and what stopping there would save.
A grade needs every voter, so a further voter only takes grades away: what is left after two is the most that can be left at the end. Stopping on it is never wrong, only perhaps too late."""
import itertools, json, os, statistics as st
M = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "measure.json")))
D, F, V = M["done"], M["free"], ["long", "dec23", "s102", "s103"]
print(len(D), "finished flops. At the end: graded, hands that ask, hard hands (least, middle, most)")
print("  ", *[(k, min(x), st.median(x), max(x)) for k in ("graded", "nAsk", "nHard") for x in [[r[15][k] for r in D.values()]]])
print("share of the hard hands that is left, and how well it foretells the end (r), by voters so far")
for n in range(4):
    for c in itertools.combinations(range(4), n):
        m = sum(1 << i for i in c)
        x, y = [r[m]["nHard"] for r in D.values()], [r[15]["nHard"] for r in D.values()]
        print(f"  {'+'.join(V[i] for i in c) or 'none':22} {sum(x) / sum(r[0]['nHard'] for r in D.values()):.2f}  r {st.correlation(x, y):.2f}")
print("stop when it is certain that fewer are left than the line (solves saved of", 4 * len(D), "; dec23 first, then long)")
SEQ = [2, 3, 7]
for k, line in (("graded", .4), ("graded", .5), ("graded", .55), ("nHard", 3), ("nHard", 5), ("nHard", 8), ("nAsk", 75)):
    poor = [i for i, r in D.items() if r[15][k] < line]
    save = [next((3 - j for j, m in enumerate(SEQ) if r[m][k] < line), 0) for r in D.values()]
    free = [i for i, r in D.items() if r[0][k] < line]
    print(f"  {k} under {line}: {len(poor)} flops end there; {sum(save)} solves saved; known before any solve for {len(free)}")
kept = sum(r[15]["nHard"] for r in D.values()) / sum(r[0]["nHard"] for r in D.values())
print(f"foretold before any solve: {kept:.2f} of the hard hands stay. Of the flops foretold under 5, so many end under 5:", end=" ")
low = [i for i, r in D.items() if kept * r[0]["nHard"] < 5]
print(sum(D[i][15]["nHard"] < 5 for i in low), "of", len(low), "; not foretold:", [i for i, r in D.items() if i not in low and r[15]["nHard"] < 5])
todo = [i for i in F if i not in D]
print("of", len(todo), "stored flops still to do, foretold under 5 hard hands:", sum(kept * F[i]["nHard"] < 5 for i in todo), "by pot", {p: sum(i.startswith(p) and kept * F[i]["nHard"] < 5 for i in todo) for p in ("btn-bb3", "btn-sb3", "co-bb3", "co-sb3", "utg-bb3", "utg-sb3")})
