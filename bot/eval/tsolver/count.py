#!/usr/bin/env python3
"""The count of ../TSOLVER-PRE.md: count.py SPOTS.json RAISES.json WAYS.json WAYS-BEFORE-THE-CUT.json DEALS     from spots.py, raises.mjs and ../call-sources/ways.mjs; DEALS as in opens.py"""
import collections, json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE + "/../call-sources"); sys.argv[1:], A = ["", "", "", sys.argv[5]], sys.argv[1:]
import opens as P
J, T, SEATS = P.J, P.T, P.SEATS
SPOTS, RAISES, WAY, OLD = (json.load(open(f)) for f in A[:4])
SETS = {"raked": "6max-100bb-a0-nl500", "no rake": "6max-100bb-a0"}
OURS = ["app", "long", "s102", "s103", "next"]
size, mean = J.size, J.mean
H = list(WAY["UTG"]["ways"]["app"]); combos = sum(map(size, H))
marks = json.load(open(HERE + "/../../../trainer/web/data/close-opens.json"))["marks"]
pct = lambda f: 100 * sum(size(h) * f(h) for h in H) / combos

# hands of each class that are left when one holds h
CARDS = collections.defaultdict(list)
for c, k in zip(T.COMBO, T.CL): CARDS[k].append(c)
LEFT = {h: {k: sum(not set(c) & set(CARDS[h][0]) for c in l) for k, l in CARDS.items()} for h in H}
meet = lambda r, h: sum(LEFT[h][k] * w for k, w in r.items()) / 1225

def ways(t, o, h):
    """what comes after the open, as in ways.mjs, for a game where one player may call"""
    r, p = collections.Counter(), 1.0
    for s in SEATS[SEATS.index(o) + 1:]:
        x = t[f"{o}-{s}"]; c, u = meet(x.get("call", {}), h), meet(x["raise"], h)
        r["3b:" + s] += p * u
        if s == "BB": r["bb"] += p * c
        elif c:
            q = 1.0
            for b in SEATS[SEATS.index(s) + 1:]: q *= 1 - meet(t["squeeze"].get(f"{o}-{s}-{b}", {}), h)
            r["one"] += p * c * q; r["more"] += p * c * (1 - q)
        p *= 1 - c - u
    r["ff"] = p
    return r

def moved(o, source, way):
    """what every hand first in is worth with this source's players behind: opens.py without flops"""
    base, answer, ours = {h: r[1] for h, r in marks[str(5 - SEATS.index(o))].items()}, WAY[o]["answer"], WAY[o]["ways"]["app"]
    out = {}
    for h in base:
        p, q, d = source(h), ours[h], 0.0
        for k in set(p) | set(q):
            v = 1.5 if k == "ff" else -2.5 * answer[k][h][0] + sum(answer[k][h][1:]) * way("go", h) if k[:3] == "3b:" else way(k, h)
            d += (p.get(k, 0) - q.get(k, 0)) * v
        out[h] = base[h] + d
    return base, out

def first():
    print("# 1. First in")
    for o in ("UTG", "HJ", "CO", "BTN"):
        now, old = WAY[o]["grades"], OLD[o]["grades"]
        gone = {h: g for h, g in old.items() if (g["raise"] or g["fold"]) and not (now.get(h, {}).get("raise") or now.get(h, {}).get("fold"))}
        kept = {h: g for h, g in now.items() if g["raise"] or g["fold"]}
        base = {h: r[1] for h, r in marks[str(5 - SEATS.index(o))].items()}
        print(f"\n## {o}: it opens " + ", ".join(f"{pct(lambda h: SPOTS[s]['open'][o].get(h, 0)):.1f}% {n}" for n, s in SETS.items()))
        for what, G in (("marks of today", kept), ("hands that went", gone)):
            clear = {h: g for h, g in G.items() if g["raise"] * g["fold"] < 0}
            for n, s in SETS.items():
                f = SPOTS[s]["open"][o]; bad = [h for h, g in clear.items() if (f.get(h, 0) if g["raise"] < 0 else 1 - f.get(h, 0)) >= 0.5]
                print(f"  {what}, {len(clear)} clear of {len(G)}, by what it does, {n}: " + (", ".join(f"{h} ({'we raise' if clear[h]['raise'] > 0 else 'we fold'}, it opens {f.get(h, 0):.0%}, would cost {abs(base[h]):.2f})" for h in bad) or "none"))
        if o == "BTN": continue  # its pot with the big blind waits for the solves
        way = P.deals(SEATS.index(o)); ours = WAY[o]["ways"]["app"]
        rest = lambda h: sum(x for k, x in ours[h].items() if k != "ff")
        err = {h: r[2] + P.REST * rest(h) for h, r in marks[str(5 - SEATS.index(o))].items()}
        src = {"gtopen": lambda h: WAY[o]["ways"]["gtopen"][h], "dec23": lambda h: WAY[o]["ways"]["dec23"][h], **{n: (lambda h, t=SPOTS[s]: ways(t, o, h)) for n, s in SETS.items()}}
        for what, G in (("before the cut", {h: g for h, g in old.items()}), ("marks of today", kept)):
            g = {h: {"call": x["raise"], "fold": x["fold"]} for h, x in G.items()}
            for n, f in src.items():
                _, v = moved(o, f, way); X = J.verdicts(g, base, v, err); a = J.rates(X)
                print(f"  {what}, by value, {n:8} turned {a[0]:5.2f} large {a[1]:5.2f}" + ("" if what[0] == "b" else ": " + (", ".join(f"{h} {'open' if p == 'call' else p} {'right' if r[0] > 0 else 'wrong'} {base[h]:+.2f} to {v[h]:+.2f}" for (h, p), r in X.items() if r[1]) or "none")))
        for n, f in src.items():
            r = collections.Counter()
            for h in H:
                for k, x in f(h).items(): r["3-bet" if k[:3] == "3b:" else k] += 100 * size(h) * x / combos
            print(f"  ways, {n:8} " + "  ".join(f"{k} {r[k]:.1f}" for k in ("ff", "bb", "one", "more", "3-bet")))

def blind():
    print("\n# 2. The big blind against a raise to 2.5 bb")
    for o in ("UTG", "HJ", "CO", "BTN"):
        G, pair = RAISES["grades"][o], f"{o}-BB"
        does = {n: {h: [max(0.0, 1 - SPOTS[s][pair]["call"].get(h, 0) - SPOTS[s][pair]["raise"].get(h, 0)), SPOTS[s][pair]["call"].get(h, 0), SPOTS[s][pair]["raise"].get(h, 0)] for h in H} for n, s in SETS.items()}
        does["gtopen"] = RAISES["answers"][pair]["gtopen"]; does["our chart"] = RAISES["answers"][pair]["app"]
        print(f"\n## against {o}: folds / calls / 3-bets " + "; ".join(f"{n} " + " / ".join(f"{pct(lambda h: d[h][i]):.0f}" for i in (0, 1, 2)) for n, d in does.items()))
        K = ["fold", "call", "raise"]; hit = collections.defaultdict(dict)
        for n, d in does.items():
            if n == "our chart": continue
            N = tu = la = 0
            for h, g in G.items():
                right = [k for k in K if g[k] > 0]
                for i, k in enumerate(K):
                    q = d[h]; top = q.index(max(q))
                    if g[k] > 0 and len(right) == 1: N += size(h); t = q[i] < .15 and top != i; l = q[i] < .05 and top != i; c = t
                    elif g[k] < 0: N += size(h); t = q[i] >= .15; l = top == i; c = q[i] >= .5
                    else: continue
                    tu += t * size(h); la += l * size(h)
                    if c: hit[h, k, g[k]][n] = q
            print(f"  {n:8} turned {100 * tu / N:5.2f} large {100 * la / N:5.2f} of {N} combos of plays")
        for strong in (True, False):
            l = {x: v for x, v in hit.items() if ("raked" in v and "no rake" in v) == strong}
            print(f"  {'STRONG, both sets' if strong else 'weak, one set or GTOpen alone'}: {len(l)}")
            for (h, k, m), v in sorted(l.items()):
                g = G[h]; val = g.get("value")
                print(f"    {h:4} {k} {'the only right play' if m > 0 else 'wrong'}" + (f", a call is worth {val:+.2f} +-{g['error']:.2f}" if val is not None else ", no value of ours") + " | " + "; ".join(f"{n} {'* ' if n in v else ''}" + "/".join(f"{100 * x:.0f}" for x in does[n][h]) for n in does))

def threes():
    print("\n# 3. 3-bets")
    names = OURS + ["dec23", "gtopen", *SETS]
    print("share of 3-bets in % (calls)\npair      " + "".join(f"{n:>13}" for n in names))
    more, hands, gap = 0, collections.defaultdict(list), collections.defaultdict(list)
    pairs = [p for p in RAISES["answers"]]
    for p in pairs:
        q = {n: RAISES["answers"][p][n] for n in OURS + ["dec23", "gtopen"]}
        for n, s in SETS.items():
            t = SPOTS[s][p]; q[n] = {h: [0, t.get("call", {}).get(h, 0), t["raise"].get(h, 0)] for h in H}
        r = {n: pct(lambda h: q[n][h][2]) for n in names}; c = {n: pct(lambda h: q[n][h][1]) for n in names}
        print(f"{p:10}" + "".join(f"{r[n]:7.1f} ({c[n]:3.1f})"[:13].rjust(13) for n in names))
        m = mean([r[n] for n in OURS]); more += r["gtopen"] >= m * 4 / 3 and r["raked"] >= m * 4 / 3
        kind = "big blind" if p.endswith("BB") else "small blind" if p.endswith("SB") else "in position"
        gap[kind].append((m, r["dec23"], r["gtopen"], r["raked"], r["no rake"], mean([c[n] for n in OURS]), c["dec23"], c["gtopen"], c["raked"], c["no rake"]))
        for h in H:
            a = mean([q[n][h][2] for n in OURS])
            if min(q["gtopen"][h][2], q["raked"][h][2]) >= a + .3: hands[kind].append((p, h, a, q["dec23"][h][2], q["gtopen"][h][2], q["raked"][h][2]))
    print(f"both outside programs at least a third over the mean of our five: {more} of {len(pairs)} pairs")
    print("mean by kind: 3-bets ours, dec23, gtopen, raked, no rake | calls the same")
    for k, l in gap.items(): print(f"  {k:12}" + " ".join(f"{mean([x[i] for x in l]):6.1f}" for i in range(5)) + "  |" + " ".join(f"{mean([x[i] for x in l]):6.1f}" for i in range(5, 10)))
    for k, l in hands.items():
        print(f"  {k}, both at least 30 points over ours:"); by = collections.defaultdict(list)
        for p, h, *x in l: by[h].append((p, *x))
        for h, x in sorted(by.items(), key=lambda y: (-len(y[1]), y[0])): print(f"    {h:4} {len(x)} pairs ({' '.join(y[0] for y in x)}): ours {mean([y[1] for y in x]):.0%}, dec23 {mean([y[2] for y in x]):.0%}, gtopen {mean([y[3] for y in x]):.0%}, tsolver {mean([y[4] for y in x]):.0%}")

if __name__ == "__main__": first(); blind(); threes()
