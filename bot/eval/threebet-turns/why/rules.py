#!/usr/bin/env python3
"""Right and wrong judged apart: rules.py RESULTS   For each part, a grade "right" asks for 15, 30 or 50% in the voters' solves, a grade "wrong" for 3, 4 or 6% (river 3, 6, 12) behind; at least 3 of 4 voters speak. Used to lay down the ladder of the second test."""
import collections, sys
import pathlib
here = pathlib.Path(__file__).resolve().parent
src = (here / "silent.py").read_text().split("    print(\"==\", part")[0]  # the same reading of the files
body = '''
    js = list(rows[0][3])
    print("==", part)
    def table(f):
        T = collections.defaultdict(lambda: {j: [0.] * 6 for j in js})
        for fl, r, votes, ys in rows:
            l = [y for y in votes if y]
            g = f(r, l) if len(l) >= 3 and r[7] >= 0 else None
            for j in js:
                t = T[fl][j]; t[0] += r[6]
                if g is None: continue
                t[1] += r[6]; y = ys[j]
                if y is None: continue
                t[2] += r[6]
                if g != (1 if y[5] or y[3] >= .15 or y[4] < .005 else 0):
                    t[3] += r[6]; t[4] += r[6] * ((y[4] if g else r[4]) >= .025)
        q = lambda j, a, b: [100 * t[j][a] / t[j][b] if t[j][b] else None for t in T.values()]
        return f"graded {J.mean(q(js[0], 1, 0)):5.1f} | " + "  ".join(f"{j} {J.mean(q(j, 3, 2)):.2f}+-{J.error(q(j, 3, 2)):.2f} ({J.mean(q(j, 4, 2)):.2f})" for j in js)
    for often in (.15, .3, .5):
        print(f"  right only, {often:.0%}:            ", table(lambda r, l: 1 if r[7] == 1 and all(y[3] >= often for y in l) else None))
    for b in ((.03, .04, .06) if st == 2 else (.03, .06, .12)):
        print(f"  wrong only, {b:.0%} behind:       ", table(lambda r, l: 0 if r[7] == 0 and r[4] >= b and all(not y[5] and y[3] < .15 and y[4] >= b for y in l) else None))
    for often in (.15, .3, .5):
        print(f"  right {often:.0%} and wrong 3%:        ", table(lambda r, l: (1 if all(y[3] >= often for y in l) else None) if r[7] == 1 else 0 if r[4] >= .03 and all(not y[5] and y[3] < .15 and y[4] >= .03 for y in l) else None))
'''
exec(src + body)
