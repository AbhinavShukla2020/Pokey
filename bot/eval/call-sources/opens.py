#!/usr/bin/env python3
"""First in, by the rules of ../CALL-SOURCES.md: opens.py OUT ways.json caller3.json DEALS [--pots btn,co,hj,utg] [--list]
OUT: the files of run.py (the button needs them, 2.5_btn_SOURCE-FLOP.txt). ways.json, caller3.json: from ways.mjs and caller3.mjs. DEALS: December's open-0.txt (UTG) to open-3.txt (BTN): "r2.5 HAND WAY deals sum squares".
Value with a source = the app's stored value + sum over the ways of (its share here - its share with ours) x our value of that way + its share here x what its ranges move that way by."""
import collections, glob, json, math, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import judge as J
T = J.T
J.LARGE = 0.025 * 5.5
SEATS = ["UTG", "HJ", "CO", "BTN", "SB", "BB"]
REST = 0.1  # bb: what a way without solves may be moved by; times its share it goes into the error
OUT, WAYS, CALLER, DEALS = sys.argv[1:5]
mean = J.mean


def deals(at):
    """our value of a way by family: {(way, family)}, and under "go" that of playing on against a 3-bet, of any seat"""
    o = collections.defaultdict(lambda: [0, 0.0]); behind = SEATS[at + 1:]
    for l in open(f"{DEALS}/open-{at}.txt"):
        x = l.split()
        if x[0] != "r2.5": continue
        t = [y.strip("!")[0] for y in x[2].strip(".").split(".")][:len(behind)]
        i = next((i for i, y in enumerate(t) if y != "f"), None); n, s = int(x[3]), float(x[4])
        if i is None: continue
        if t[i] != "c":
            if abs(s + 2.5 * n) < 1e-3: continue  # he folds to it
            way = "go"
        else: way = "bb" if behind[i] == "BB" else "more" if any(y != "f" for y in t[i + 1:]) else "one"
        for k in ((way, T.fam(x[1])), (way, None)): o[k][0] += n; o[k][1] += s
    return lambda way, h: (lambda e: e[1] / e[0])(o[way, T.fam(h)] if o[way, T.fam(h)][0] >= 30 else o[way, None])


def opener(f):
    """{hand: [chance to meet, that times the value]} of the opener: read() of judge.py with the sides changed"""
    w, v = [{}, {}], {}
    for l in open(f):
        x = l.split()
        if x[0] == "board": continue
        w[int(x[0])][int(x[1])] = float(x[2])
        if x[0] == "1": v[int(x[1])] = float(x[3])
    by, all_ = [0.0] * 52, 0.0
    for c, x in w[0].items():
        for k in T.COMBO[c]: by[k] += x
        all_ += x
    o = collections.defaultdict(lambda: [0.0, 0.0])
    for c, x in v.items():
        a, b = T.COMBO[c]; m = all_ - by[a] - by[b] + w[0].get(c, 0)
        e = o[T.CL[c]]; e[0] += m; e[1] += m * x
    return o


def called(pot):
    """what a source's ranges move our call of a 3-bet by: {source: {family: (bb, one standard error)}}. By family: single hands are too few. Where a source has under 6 flops its error is the voters' usual spread."""
    o, spread = {}, collections.defaultdict(list)
    for s, D in pot.items():
        if s == "app": continue
        t = collections.defaultdict(list); flops = sorted(D); T.weigh([flops]); w = T.W[tuple(flops)]
        for f in flops:
            e = collections.defaultdict(lambda: [0.0, 0.0])
            for h, (_, x) in D[f].items():
                if h in pot["app"][f]: m, a = pot["app"][f][h]; z = e[T.fam(h)]; z[0] += m; z[1] += m * (x - a)
            for k, (m, x) in e.items(): t[k].append((w[f], x / m))
        o[s] = {}
        for k, l in t.items():
            W = sum(a for a, _ in l); v = sum(a * x for a, x in l) / W; n = len(l)
            sd = math.sqrt(sum(a * (x - v) ** 2 for a, x in l) / W * n / (n - 1)) if n > 1 else math.nan
            if n >= 6: spread[k].append(sd)
            o[s][k] = (v, sd, n)
    return {s: {k: (v, (sd if n >= 6 else mean(spread[k]) or 1.0) / math.sqrt(n)) for k, (v, sd, n) in t.items()} for s, t in o.items()}


if __name__ == "__main__":
    WAY, C3 = json.load(open(WAYS)), {p: called(t) for p, t in json.load(open(CALLER)).items()}
    marks = json.load(open(HERE + "/../../../trainer/web/data/close-opens.json"))["marks"]
    for o in J.arg("--pots", "btn,co,hj,utg").upper().split(","):
        at = SEATS.index(o); stored = marks[str(5 - at)]; ways, answer = WAY[o]["ways"], WAY[o]["answer"]; way = deals(at)
        G = {h: {"call": g["raise"], "fold": g["fold"]} for h, g in WAY[o]["grades"].items()}  # judge.py calls the play that is not a fold "call"
        base = {h: r[1] for h, r in stored.items()}
        rest = lambda h: sum(x for k, x in ways["app"][h].items() if k in ("one", "more") or (o != "BTN" and k != "ff"))
        err = {h: r[2] + REST * rest(h) for h, r in stored.items()}
        D, flops = {}, []
        if o == "BTN":
            D = collections.defaultdict(dict)
            for f in glob.glob(f"{OUT}/2.5_btn_*-*.txt"):
                s, b = re.fullmatch(r"2\.5_btn_(\w+)-(\w+)\.txt", os.path.basename(f)).groups(); D[s][b] = opener(f)
            flops = sorted(set.intersection(*(set(D[s]) for s in ["app", *J.VOTERS, *J.JUDGES])))
            D = {s: {f: D[s][f] for f in flops} for s in D}
            if not flops: print("BTN: no flop that all have"); continue
            T.weigh([flops]); w = T.W[tuple(flops)]
        doubt = {}
        def one(less=None):
            """what each source makes of every hand, one flop left out or none: as one() of judge.py"""
            V = {s: J.values(D[s], w, D["app"], less) for s in D}
            val, move = {}, {}
            for s in J.VOTERS + J.JUDGES:
                move[s] = {}
                for h in base:
                    p, q = ways[s][h], ways["app"][h]; d = 0.0; e = 0.0
                    for k in set(p) | set(q):
                        x = p.get(k, 0) - q.get(k, 0)
                        if k == "ff": v = 1.5
                        elif k[:3] == "3b:":
                            f, c, r = answer[k][h]; v = -2.5 * f + (c + r) * way("go", h)
                            if o == "BTN":
                                m = C3["btn-" + k[3:].lower() + "3"][s].get(T.fam(h), (0, 1.0)); d += p.get(k, 0) * c * m[0]; e += (p.get(k, 0) * c * m[1]) ** 2
                        elif k == "bb" and h in V.get("app", {}):
                            v = V["app"][h] - 2.5; d += p[k] * (V[s].get(h, V["app"][h]) - V["app"][h])
                        else: v = way(k, h)
                        d += x * v
                    move[s][h] = d; doubt[s, h] = math.sqrt(e)
                val[s] = {h: base[h] + d for h, d in move[s].items()}
            known = {k for k, r in J.verdicts(G, base, base, err).items() if r[1]}
            X = {s: {k: r for k, r in J.verdicts(G, base, v, err).items() if k not in known} for s, v in val.items()}
            return move, val, X, {k for k in X[J.VOTERS[0]] if all(not X[s][k][1] for s in J.VOTERS)}
        whole = move, val, X, keep = one(); n = len(flops)
        less = {f: one(f) for f in flops} if n > 1 else {}; one()
        jack = lambda get, a: math.sqrt((n - 1) / n * sum((get(less[f]) - a) ** 2 for f in flops)) if n > 1 else 0.0
        every = 2 * sum(J.size(h) for h in G)
        # the same sum with nothing of another source, against the stored value: how well the ways stand for December's measurement
        ours = {h: sum(x * (1.5 if k == "ff" else -2.5 * answer[k][h][0] + sum(answer[k][h][1:]) * way("go", h) if k[:3] == "3b:" else way(k, h)) for k, x in ways["app"][h].items()) for h in base}
        print(f"\n## {o}, first in: {n or 'no'} flops" + ("" if o == "BTN" else ", only how often each thing happens; this cannot give a pass"))
        print(f"our ways added up against the stored value: {mean([ours[h] - base[h] for h in base]):+.3f} on average, {mean([abs(ours[h] - base[h]) for h in base]):.3f} apart")
        print("source   all fold  ours   mean move  largest  doubt of 3-bet pots   turned  large  false   | by agreement")
        for s in J.VOTERS + J.JUDGES:
            a, b = J.rates(X[s]), J.rates(X[s], keep); m = [abs(x) for x in move[s].values()]; ff = lambda s: 100 * mean([ways[s][h]["ff"] for h in base])
            print(f"{s:8} {ff(s):8.1f} {ff('app'):5.1f} {mean(m):10.3f} {max(m):9.3f} {max(doubt[s, h] for h in base):12.3f}          {a[0]:6.2f} {a[1]:6.2f} {a[2]:6.1f}   | {b[0]:6.2f} {b[1]:6.2f} {b[2]:6.1f}")
        for title, groups, k in (("1, as it is", {"our five": J.OWN, "gtopen": ["gtopen"]}, lambda r: None), ("2, agreement", {"next": ["next"], "gtopen": ["gtopen"], "both": J.JUDGES}, lambda r: r[3])):
            ok = True
            for name, l in groups.items():
                get = lambda c: lambda r: mean([J.rates(r[2][s], k(r))[c] for s in l])
                a = [get(c)(whole) for c in range(4)]; e = [jack(get(c), a[c]) for c in (0, 1)]; part = 100 * a[3] / every
                ok &= a[0] + e[0] <= J.LIMIT["turned"] and a[1] + e[1] <= J.LIMIT["large"] and a[2] <= J.LIMIT["false"] and part >= J.LIMIT["graded"]
                print(f"  {title:13} {name:9} turned {a[0]:.2f} +-{e[0]:.2f}, large {a[1]:.2f} +-{e[1]:.2f}, false {a[2]:.1f}, graded {part:.0f}")
            print(f"  -> {title}: " + ("FAILS" if not ok and (o != "BTN" or n >= 24) else "no fault found, no pass either" if o != "BTN" else "PASSES" if n >= 24 else f"no verdict before 24 flops"))
        if "--list" in sys.argv:
            t = collections.defaultdict(list)
            for s in J.VOTERS + J.JUDGES:
                for (h, p), r in X[s].items():
                    if r[1]: t[f"{h} {'open' if p == 'call' else p} {'right' if r[0] > 0 else 'wrong'} ({base[h]:+.2f})"].append(f"{s} {val[s][h]:+.2f}")
            for h, l in sorted(t.items()): print("   ", h + ":", ", ".join(l))
