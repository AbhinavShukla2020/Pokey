#!/usr/bin/env python3
"""Independent check of the solver: exact equilibrium values by linear programming.

Shares nothing with the Rust code but the betting tree: own hand evaluator, own payoffs, and a
sequence-form linear program instead of CFR. usage: lp_check.py spots.json
"""
import itertools, json, sys
import numpy as np
from collections import Counter
from scipy.optimize import linprog
from scipy.sparse import coo_matrix, csr_matrix, hstack

def rank5(cs):
    r = sorted((c // 4 for c in cs), reverse=True)
    n = sorted(Counter(r).items(), key=lambda x: (-x[1], -x[0]))
    shape, order = [x[1] for x in n], [x[0] for x in n]
    flush = len({c % 4 for c in cs}) == 1
    st = r[0] if len(set(r)) == 5 and r[0] - r[4] == 4 else 3 if r == [12, 3, 2, 1, 0] else None
    if st is not None: return (8 if flush else 4, [st])
    if shape[0] == 4: return (7, order)
    if shape[:2] == [3, 2]: return (6, order)
    if flush: return (5, r)
    return ({(3, 1): 3, (2, 2): 2, (2, 1): 1, (1, 1): 0}[tuple(shape[:2])], order)

def solve(sp):
    H = sp["hands"]; pot = sp["pot"]; bd = sp["board"]
    val = [[max(rank5(c) for c in itertools.combinations(bd + h[:2], 5)) for h in H[p]] for p in (0, 1)]
    w = np.array([[0 if {a[0], a[1]} & {b[0], b[1]} else a[2] * b[2] for b in H[1]] for a in H[0]], float)
    w /= w.sum()
    win = np.array([[(x > y) + 0.5 * (x == y) for y in val[1]] for x in val[0]], float)
    n = [len(H[0]), len(H[1])]
    # Sequences per player: (public) index 0 is empty; each decision node adds one per action.
    nseq = [1, 1]; infosets = [[], []]; terms = []
    def walk(t, s):
        if "player" in t:
            p = t["player"]; ids = []
            for _ in t["kids"]:
                ids.append(nseq[p]); nseq[p] += 1
            infosets[p].append((s[p], ids))
            for k, i in zip(t["kids"], ids):
                q = list(s); q[p] = i; walk(k, q)
        elif "show" in t:
            m = min(t["show"]); terms.append((s, (pot + 2 * m) * win - m))
        else:
            # Winner takes the pot plus the folder's money.
            f = t["fold"]; terms.append((s, np.full(win.shape, -t["put"][0] if f == 0 else pot + t["put"][1], float)))
    walk(sp["tree"], [0, 0])
    rows, cols, dat = [], [], []
    I, J = np.nonzero(w)
    for (a, b), u in terms:
        rows.append(I * nseq[0] + a); cols.append(J * nseq[1] + b); dat.append(w[I, J] * u[I, J])
    N = [n[0] * nseq[0], n[1] * nseq[1]]
    A = csr_matrix(coo_matrix((np.concatenate(dat), (np.concatenate(rows), np.concatenate(cols))), shape=N))
    def flow(p):
        r, c, d, e = [], [], [], []
        for h in range(n[p]):
            r.append(len(e)); c.append(h * nseq[p]); d.append(1.0); e.append(1.0)
            for parent, ids in infosets[p]:
                k = len(e); e.append(0.0)
                r.append(k); c.append(h * nseq[p] + parent); d.append(-1.0)
                for i in ids: r.append(k); c.append(h * nseq[p] + i); d.append(1.0)
        return csr_matrix((d, (r, c)), shape=(len(e), N[p])), np.array(e)
    E, e = flow(0); F, f = flow(1)
    # max_x min_y x'Ay  ->  max f'v  s.t. F'v <= A'x, Ex = e, x >= 0
    c = np.concatenate([np.zeros(N[0]), -f])
    res = linprog(c, A_ub=hstack([-A.T, F.T]).tocsr(), b_ub=np.zeros(N[1]),
                  A_eq=hstack([E, csr_matrix((E.shape[0], F.shape[0]))]).tocsr(), b_eq=e,
                  bounds=[(0, None)] * N[0] + [(None, None)] * F.shape[0], method="highs")
    assert res.status == 0, res.message
    return -res.fun, n, nseq

worst = tot = 0
spots = json.load(open(sys.argv[1]))
for sp in spots:
    v, n, seq = solve(sp)
    d = (sp["ev"][0] - v) / sp["pot"] * 100
    worst = max(worst, abs(d)); tot += abs(d)
    print(f"{n[0]}x{n[1]} hands, {seq[0]+seq[1]-2} actions: exact OOP value {v:8.2f}, solver {sp['ev'][0]:8.2f}, "
          f"gap {d:+.3f}% of pot (solver's own error estimate {sp['exploitability']/sp['pot']*100:.3f}%)", flush=True)
print(f"mean gap {tot/len(spots):.3f}% of pot, worst {worst:.3f}%")
