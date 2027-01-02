#!/usr/bin/env python3
"""The two readings of ../CALL-SOURCES.md: judge.py OUT grades.json [--size 2.5] [--pots btn,co,hj,utg] [--list]      OUT: the files of run.py, SIZE_POT_SOURCE-FLOP.txt"""
import collections, glob, json, math, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE + "/..")
import threebet_pots as T
arg = lambda n, d: sys.argv[sys.argv.index(n) + 1] if n in sys.argv else d
VOTERS, JUDGES = ["long", "dec23", "s102", "s103"], ["next", "gtopen"]
OWN = VOTERS + ["next"]
LEAST = 0.05
LIMIT = dict(turned=1.5, large=0.3, false=10.0, graded=40.0)
size = lambda h: 6 if len(h) == 2 else 4 if h[2] == "s" else 12
mean = lambda l: sum(l) / len(l) if l else 0.0


def read(f):
    """{class: [chance to meet the opener, that times the value]} of the big blind"""
    w, v = [{}, {}], {}
    for l in open(f):
        x = l.split()
        if x[0] == "board": continue
        w[int(x[0])][int(x[1])] = float(x[2])
        if x[0] == "0": v[int(x[1])] = float(x[3])
    by, all_ = [0.0] * 52, 0.0
    for c, x in w[1].items():
        for k in T.COMBO[c]: by[k] += x
        all_ += x
    o = collections.defaultdict(lambda: [0.0, 0.0])
    for c, x in v.items():
        a, b = T.COMBO[c]
        m = all_ - by[a] - by[b] + w[1].get(c, 0)
        e = o[T.CL[c]]; e[0] += m; e[1] += m * x
    return o


def values(D, w, meet, less=None):
    """Mean over flops, every source with the weights of our own solve: with its own the luck of 24 flops would come in (a set on one of them). What is lost by that is under 0.01 bb."""
    o = collections.defaultdict(lambda: [0.0, 0.0])
    for f, t in D.items():
        if f != less:
            for h, e in t.items():
                m = meet[f][h][0] if h in meet[f] else 0
                if e[0] and m: o[h][0] += w[f] * m; o[h][1] += w[f] * m * e[1] / e[0]
    return {h: e[1] / e[0] for h, e in o.items() if e[0]}


def verdicts(grades, base, v, err):
    """{(hand, play): (mark, turned, large)}: v is what a call earns over a fold with the source's ranges. The 3-bet is not judged."""
    o = {}
    for h, g in grades.items():
        if h not in v: continue
        for play, sign in (("call", 1), ("fold", -1)):
            m, d = g[play], sign * v[h]  # d: how far this play is ahead of the other one
            if not m: continue
            if m > 0: o[h, play] = (1, d < -max(LEAST, err[h]), d < -max(LARGE, err[h]))  # clearly worse: by the line from which the app itself calls a play wrong
            elif sign * base[h] < 0: o[h, play] = (-1, d > 0, d > LEAST)
            # else: wrong because of the 3-bet, which nothing here can judge
    return o


def rates(x, keep=None):
    l = [(size(h), *r) for (h, p), r in x.items() if keep is None or (h, p) in keep]
    n = sum(y[0] for y in l); wrong = sum(y[0] for y in l if y[1] < 0)
    return [100 * sum(y[0] * y[2] for y in l) / n if n else 0, 100 * sum(y[0] * y[3] for y in l) / n if n else 0, 100 * sum(y[0] * y[2] for y in l if y[1] < 0) / wrong if wrong else 0, n]


def one(grades, base, err, D, w, less=None):
    """the two readings with one flop left out or none"""
    V = {s: values(D[s], w, D["app"], less) for s in D}
    move = {s: {h: V[s][h] - V["app"][h] for h in V[s] if h in V["app"]} for s in V if s != "app"}
    val = {s: {h: base[h] + d for h, d in m.items() if h in base} for s, m in move.items()}
    known = {k for k, r in verdicts(grades, base, base, err).items() if r[1]}  # called right though our own value says clearly worse: our doubt, not the ranges'. To be withdrawn, so not counted
    X = {s: {k: r for k, r in verdicts(grades, base, v, err).items() if k not in known} for s, v in val.items()}
    keep = {k for k in X[VOTERS[0]] if all(k in X[s] and not X[s][k][1] for s in VOTERS)}
    return move, val, X, keep


if __name__ == "__main__":
    out, G, z = sys.argv[1], json.load(open(sys.argv[2])), arg("--size", "2.5")
    LARGE = 0.025 * (2 * float(z) + 0.5)
    B = json.load(open(HERE + "/../../../trainer/web/data/bb-exact.json"))
    stored = B["marks"] if z == "2.5" else next(x for x in B["sizes"] if str(x["to"]) == z)["marks"]
    for o in arg("--pots", "btn,co,hj,utg").split(","):
        D = collections.defaultdict(dict)
        for f in glob.glob(f"{out}/{z}_{o}_*-*.txt"):
            s, b = re.fullmatch(rf"{re.escape(z)}_{o}_(\w+)-(\w+)\.txt", os.path.basename(f)).groups(); D[s][b] = read(f)
        flops = sorted(set.intersection(*(set(D[s]) for s in ["app", *VOTERS, *JUDGES])))
        D = {s: {f: D[s][f] for f in flops} for s in D}
        T.weigh([flops]); w = T.W[tuple(flops)]
        # a hand without a stored value: our own solve here, less what the call costs
        here = values(D["app"], w, D["app"]); base = {h: here[h] - (float(z) - 1) for h in here}
        gap = [base[h] - r[1] for h, r in stored[o.upper()].items() if h in base]
        base.update({h: r[1] for h, r in stored[o.upper()].items() if h in base})
        usual = sorted(r[2] for r in stored[o.upper()].values()); usual = usual[len(usual) // 2]
        err = collections.defaultdict(lambda: usual, {h: r[2] for h, r in stored[o.upper()].items()})  # a hand without a stored error gets the usual one
        g = G[z][o]; still = verdicts(g, base, base, err); known = {k for k, r in still.items() if r[1]}
        g = G[z][o]; move, val, X, keep = one(g, base, err, D, w)
        less = {f: one(g, base, err, D, w, f) for f in flops}; n = len(flops)
        jack = lambda get, a: math.sqrt((n - 1) / n * sum((get(less[f]) - a) ** 2 for f in flops)) if n > 1 else math.nan
        every = 2 * sum(size(h) for h in g)
        print(f"\n## {o.upper()}, {z} bb: {n} flops; our own solve here against the stored values: {mean(gap):+.3f} on average, {mean([abs(x) for x in gap]):.3f} apart")
        print("called right against our own value, to be withdrawn whatever comes out:", ", ".join(f"{h} {p} {base[h]:+.2f}" for h, p in sorted(known)) or "none")
        print("source   mean move  largest   turned  large  false   | by agreement")
        for s in VOTERS + JUDGES:
            a, b = rates(X[s]), rates(X[s], keep); m = [abs(x) for x in move[s].values()]
            print(f"{s:8} {mean(m):8.3f} {max(m):8.3f}   {a[0]:6.2f} {a[1]:6.2f} {a[2]:6.1f}   | {b[0]:6.2f} {b[1]:6.2f} {b[2]:6.1f}")
        for title, groups, k in (("1, as it is", {"our five": OWN, "gtopen": ["gtopen"]}, lambda r: None), ("2, agreement", {"next": ["next"], "gtopen": ["gtopen"], "both": JUDGES}, lambda r: r[3])):
            ok = n >= 12
            for name, l in groups.items():
                get = lambda c: lambda r: mean([rates(r[2][s], k(r))[c] for s in l])
                r = (move, val, X, keep); a = [get(c)(r) for c in range(4)]; e = [jack(get(c), a[c]) for c in (0, 1)]; part = 100 * a[3] / every
                ok &= a[0] + e[0] <= LIMIT["turned"] and a[1] + e[1] <= LIMIT["large"] and a[2] <= LIMIT["false"] and part >= LIMIT["graded"]
                print(f"  {title:13} {name:9} turned {a[0]:.2f} +-{e[0]:.2f}, large {a[1]:.2f} +-{e[1]:.2f}, false {a[2]:.1f}, graded {part:.0f}")
            print(f"  -> {title}: {'PASSES' if ok else 'FAILS' if n >= 12 else 'too few flops'}")
        if "--list" in sys.argv:
            t = collections.defaultdict(list)
            for s in VOTERS + JUDGES:
                for (h, p), r in X[s].items():
                    if r[1]: t[f"{h} {p} {'right' if r[0] > 0 else 'wrong'}"].append(f"{s} {val[s][h]:+.2f}")
            for h, l in sorted(t.items()): print("   ", h + ":", ", ".join(l))
