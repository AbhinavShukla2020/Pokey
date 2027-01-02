#!/usr/bin/env python3
"""The count of ../TSOLVER-TABLES.md: tables.py OURS.json NINE.json SIX.json RAISES.json WAYS.json DEALS [--stand-in]
OURS: tables.mjs. NINE: tables-spots.py. SIX: spots.py. RAISES, WAYS: raises.mjs, ../call-sources/ways.mjs as of today. DEALS as in opens.py. --stand-in: our own charts in TSolver's place (then NINE and SIX are not read)."""
import collections, json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
A = sys.argv[1:]; STAND = "--stand-in" in A
OURS = json.load(open(A[0]))
if STAND:
    # our own charts written in the form of spots.py; called before anything of TSolver is read
    R, seats = json.load(open(A[3]))["answers"], ["UTG", "HJ", "CO", "BTN", "SB", "BB"]
    t = {"open": {s: OURS["first"][s]["app"] for s in seats[:4]}, "squeeze": {}}
    for p, x in R.items(): t[p] = {"call": {h: q[1] for h, q in x["app"].items()}, "raise": {h: q[2] for h, q in x["app"].items()}}
    SIX = {"6max-100bb-a0-nl500": t, "6max-100bb-a0": t}; n = {"open": {}, "squeeze": {}}; nine = ["UTG1", "UTG2", "LJ", "HJ", "CO", "BTN", "SB", "BB"]
    like = lambda s: {"UTG1": "UTG", "UTG2": "UTG", "LJ": "UTG"}.get(s, s)
    for i, o in enumerate(nine[:6]):
        n["open"][o] = t["open"][like(o)]
        for b in nine[i + 1:]: n[f"{o}-{b}"] = t[f"{like(o)}-{b if like(b) != 'UTG' else 'HJ'}"]
    NINE = {"9max-100bb-a0-nl500": n, "9max-100bb-a0": n}
else: NINE, SIX = json.load(open(A[1])), json.load(open(A[2]))
argv = sys.argv[1:]; six = A[2]
if STAND:
    import tempfile
    six = tempfile.mktemp(); json.dump(SIX, open(six, "w"))
sys.argv[1:] = [six, A[3], A[4], A[4], A[5]]
import count as K
J, P, H, size, meet, WAY, marks = K.J, K.P, K.H, K.size, K.meet, K.WAY, K.marks
LIM = J.LIMIT; NEAR = ["long", "dec23", "s102", "s103", "next"]
SEATS9 = ["UTG", "UTG1", "UTG2", "LJ", "HJ", "CO", "BTN", "SB", "BB"]
AS9 = {"UTG": "LJ", "HJ": "HJ", "CO": "CO", "BTN": "BTN"}
TS = {"TSolver 9, rake": (NINE, "9max-100bb-a0-nl500"), "TSolver 6, rake": (SIX, "6max-100bb-a0-nl500"), "TSolver 9, no rake": (NINE, "9max-100bb-a0"), "TSolver 6, no rake": (SIX, "6max-100bb-a0")}
ALL = 2 * sum(map(size, H))

def chart(G, does, excusable=None):
    """by chart. does(h): [fold, call, raise]. excusable(play, mark, top): may the game's rules explain it? -> rates, {(hand, play, mark): (large, excused, row)}"""
    n = tu = la = wr = fa = xt = xl = 0; hit = {}
    for h, g in G.items():
        q = does(h); top = q.index(max(q)); right = [k for k in "fold call raise".split() if g.get(k, 0) > 0]
        for i, k in enumerate(("fold", "call", "raise")):
            m = g.get(k, 0)
            if m > 0 and len(right) == 1: t = q[i] < .15 and top != i; l = q[i] < .05 and top != i
            elif m < 0: t = q[i] >= .15; l = top == i; wr += size(h); fa += t * size(h)
            else: continue
            n += size(h); tu += t * size(h); la += l * size(h)
            if t:
                e = bool(excusable and excusable(k, m, top)); hit[h, k, m] = (l, e, q)
                if not e: xt += size(h); xl += l * size(h)
    f = lambda x, d=n: 100 * x / d if d else 0.0
    return dict(turned=f(tu), large=f(la), false=f(fa, wr), turned_hard=f(xt), large_hard=f(xl)), hit

# what a small rake and the rule of one caller may explain: TSolver puts chips in for the cheap price where we do not. Never the other way round.
EXCUSE = {"first": lambda k, m, top: (k == "fold" and m > 0) or (k == "raise" and m < 0), "blind": lambda k, m, top: (k == "fold" and m > 0 and top == 1) or (k == "call" and m < 0) or (k == "raise" and m > 0 and top == 1)}
ok = lambda r, a="turned", b="large": r[a] <= LIM["turned"] and r[b] <= LIM["large"] and r["false"] <= LIM["false"]
opens = lambda f: lambda h: [1 - f.get(h, 0), 0.0, f.get(h, 0)]
def does9(D, s, pair):
    c, u = D[s][pair].get("call", {}), D[s][pair]["raise"]
    return lambda h: [max(0.0, 1 - c.get(h, 0) - u.get(h, 0)), c.get(h, 0), u.get(h, 0)]
say = lambda r: f"turned {r['turned']:5.2f} large {r['large']:5.2f} false {r['false']:5.1f}"
def told(hit, val=None):
    w = {"first": {"fold": "fold", "raise": "open"}, "blind": {"fold": "fold", "call": "call", "raise": "3-bet"}}["first" if all(x[2][1] == 0 for x in hit.values()) and hit else "blind"]
    return "; ".join(f"{h} {w[k]} {'right' if m > 0 else 'wrong'}{'!' if l else ''}{' (rules?)' if e else ''} " + "/".join(f"{100 * x:.0f}" for x in q) + (val(h) if val else "") for (h, k, m), (l, e, q) in sorted(hit.items())) or "none"

def ways9(t, o, h):
    """K.ways with the nine seats' names"""
    r, p = collections.Counter(), 1.0; behind = SEATS9[SEATS9.index(o) + 1:]
    for i, s in enumerate(behind):
        x = t[f"{o}-{s}"]; c, u = meet(x.get("call", {}), h), meet(x.get("raise", {}), h); r["3b:" + s] += p * u
        if s == "BB": r["bb"] += p * c
        elif c:
            q = 1.0
            for b in behind[i + 1:]: q *= 1 - meet(t["squeeze"].get(f"{o}-{s}-{b}", {}), h)
            r["one"] += p * c * q; r["more"] += p * c * (1 - q)
        p *= 1 - c - u
    r["ff"] = p
    return r

def moved(o, source, way):
    """the value of an open with this source's players behind, from our stored value at the seat `o`, which for the extra seats is UTG's. A 3-bet of a seat that `o` has no answer for is answered like one of the next seat's."""
    base, answer, ours = {h: r[1] for h, r in marks[str(5 - P.SEATS.index(o))].items()}, WAY[o]["answer"], WAY[o]["ways"]["app"]; near = "3b:" + P.SEATS[P.SEATS.index(o) + 1]; out = {}
    for h in base:
        p, q, d = source(h), ours[h], 0.0
        for k in set(p) | set(q):
            a = answer.get(k, answer[near])[h] if k[:3] == "3b:" else None
            v = 1.5 if k == "ff" else -2.5 * a[0] + sum(a[1:]) * way("go", h) if a else way(k, h)
            d += (p.get(k, 0) - q.get(k, 0)) * v
        out[h] = base[h] + d
    return base, out

def value(o, G, sources):
    base = {h: r[1] for h, r in marks[str(5 - P.SEATS.index(o))].items()}; ours = WAY[o]["ways"]["app"]; way = P.deals(P.SEATS.index(o))
    err = {h: r[2] + P.REST * sum(x for k, x in ours[h].items() if k != "ff") for h, r in marks[str(5 - P.SEATS.index(o))].items()}
    g = {h: {"call": x["raise"], "fold": x["fold"]} for h, x in G.items()}; o_ = {}
    for n, f in sources.items():
        v = moved(o, f, way)[1]; X = J.verdicts(g, base, v, err); a = J.rates(X); o_[n] = dict(turned=a[0], large=a[1], false=a[2])
        print(f"  by amount, {n:20} {say(o_[n])}, all moved by {J.mean([v[h] - base[h] for h in v]):+.3f} bb: " + ("; ".join(f"{h} {'open' if p == 'call' else p} {'right' if r[0] > 0 else 'wrong'}{'!' if r[2] else ''} {base[h]:+.2f} to {v[h]:+.2f}" for (h, p), r in X.items() if r[1]) or "none"))
    return o_

graded = lambda G: 100 * sum(size(h) * ((g.get("fold", 0) != 0) + (max(g.get("raise", 0), g.get("call", 0), key=abs) != 0)) for h, g in G.items()) / ALL

def verdict(part, by, hard, amount):
    """by: {judge: rates} of all judges with a say; hard: TSolver with rake, without what its rules explain; amount: the same by value, or None"""
    full = all(ok(r) for r in by.values()); firm = all(ok(r) for n, r in by.items() if not n.startswith("TSolver")) and all(r["turned_hard"] <= LIM["turned"] and r["large_hard"] <= LIM["large"] for r in hard)
    if part < LIM["graded"]: v = "FAILS: too little graded"
    elif not firm: v = "FAILS"
    elif not full: v = "NOT DECIDABLE: over the limits only where its rules can explain it"
    elif amount is None: v = "NO FAULT BY CHART; by amount not tested"
    elif not all(ok(r) for r in amount.values()): v = "NOT DECIDABLE: fine by chart, over the limits by amount"
    else: v = "PASSES"
    print(f"  graded {part:.0f}%  ->  {v}")

def small():
    print("# Three to five seats: the marks of six seats, first seats folded")
    for o, tables in (("HJ", "5 seats"), ("CO", "5 and 4 seats"), ("BTN", "5, 4 and 3 seats")):
        for what in ("first", "blind"):
            G = OURS["small"]["6"][what][o]
            print(f"\n## {o} " + ("first in" if what == "first" else "raises to 2.5 bb, the big blind answers") + f" ({tables})")
            val = (lambda h: f" [{G[h]['value']:+.2f} +-{G[h]['error']:.2f}]" if "value" in G[h] else " [no value]") if what == "blind" else None
            by, hard, near = {}, [], []
            for n, (D, s) in TS.items():
                f = opens(D[s]["open"][AS9[o] if "9" in n else o]) if what == "first" else does9(D, s, f"{o}-BB")
                r, hit = chart(G, f, EXCUSE[what])
                if n.endswith(", rake"): by[n] = r; hard.append(r)
                print(f"  by chart, {n:20} {say(r)}; without what its rules explain {r['turned_hard']:.2f} / {r['large_hard']:.2f}: {told(hit, val)}")
            for n in ["gtopen", *NEAR]:
                f = opens(OURS["first"][o][n]) if what == "first" else (lambda h, q=K.RAISES["answers"][f"{o}-BB"][n]: q[h])
                r, hit = chart(G, f); near.append(r) if n in NEAR else by.update({n: r})
                print(f"  by chart, {n:20} {say(r)}" + (f": {told(hit, val)}" if n == "gtopen" else ""))
            by["our five"] = {k: J.mean([r[k] for r in near]) for k in near[0]}; print(f"  by chart, {'mean of our five':20} {say(by['our five'])}")
            amount = None
            if what == "first":
                src = {n: (lambda h, t=D[s], f=(ways9 if "9" in n else K.ways), a=(AS9[o] if "9" in n else o): f(t, a, h)) for n, (D, s) in TS.items()}
                src.update({n: (lambda h, n=n: WAY[o]["ways"][n][h]) for n in ("gtopen", *NEAR)})
                amount = value(o, G, src)
                if o == "BTN": print("  (by amount at BTN: only how often each thing happens, its pot with the big blind is not solved with other ranges. No say.)"); amount = None
                else: amount = {n: amount[n] for n in ("TSolver 9, rake", "TSolver 6, rake", "gtopen")} | {"our five": {k: J.mean([amount[n][k] for n in NEAR]) for k in amount["gtopen"]}}
            part = graded(G) if what == "first" else 100 * sum(size(h) * sum(g[k] != 0 for k in ("fold", "call", "raise")) for h, g in G.items()) / (1.5 * ALL)
            verdict(part, by, hard, amount)

def extra(h, m):
    """our chart's players, and m more in front of them who answer as our HJ does"""
    ours = WAY["UTG"]["ways"]["app"][h]; u = ours.get("3b:HJ", 0); c = meet({k: q[1] for k, q in K.RAISES["answers"]["UTG-HJ"]["app"].items()}, h); r, p = collections.Counter(), 1.0
    for _ in range(m): r["3b:HJ"] += p * u; r["one"] += p * c; p *= 1 - c - u
    for k, x in ours.items(): r[k] += p * x
    return r

def big():
    print("\n\n# First in from the extra seats of tables of seven and eight")
    utg = OURS["small"]["6"]["first"]["UTG"]
    for seat, m, where in (("UTG1", 2, "7 behind: first seat at eight"), ("UTG2", 1, "6 behind: second seat at eight, first at seven")):
        D23 = OURS["opens"][f"{5 + m} behind"]; w23 = OURS["ways"][f"{5 + m} behind"]
        f = {h: {"fold": 1 if D23[h] < .5 else 1 if D23[h] < .85 else -1, "raise": 1 if D23[h] >= .15 else -1} for h in H}
        # C: a clear fold with five behind stays one with more behind; an open stays only if the chart trained for the seat opens it nearly always, and it is still worth more than its error both with that chart's players and with more of ours behind
        way = P.deals(0); low = [moved("UTG", f_, way)[1] for f_ in (lambda h: w23[h], lambda h: extra(h, m))]
        far = lambda h: max(J.LEAST, marks["5"][h][2] + P.REST * sum(x for k, x in WAY["UTG"]["ways"]["app"][h].items() if k != "ff"))
        C = {h: {"fold": 1, "raise": -1} if g["fold"] > 0 and g["raise"] < 0 else {"fold": -1, "raise": 1} if g["raise"] > 0 and g["fold"] < 0 and D23[h] >= .85 and min(v[h] for v in low) > far(h) else {"fold": 0, "raise": 0} for h, g in utg.items()}
        for name, G, judges in (("A. today's chart as it stands (UTG's of six seats)", OURS["big"]["app"][f"{6 + m} seats, {5 + m} behind"], ["dec23"]), ("B. the chart of December 23", f, []), ("C. UTG's clear marks of today", C, [])):
            print(f"\n## {where}. {name}"); by, hard = {}, []
            for n, (D, s) in TS.items():
                if "9" not in n: continue
                r, hit = chart(G, opens(D[s]["open"][seat]), EXCUSE["first"])
                if n.endswith(", rake"): by[n] = r; hard.append(r)
                print(f"  by chart, {n:20} {say(r)}; without what its rules explain {r['turned_hard']:.2f} / {r['large_hard']:.2f}: {told(hit)}")
            r, hit = chart(G, opens(D23)); print(f"  by chart, {'dec23':20} {say(r)}" + (": " + told(hit) if judges else " (no say: it made these marks or helped)"))
            if judges: by["dec23"] = r
            a = value("UTG", G, {**{n: (lambda h, t=D[s]: ways9(t, seat, h)) for n, (D, s) in TS.items() if "9" in n}, "dec23": lambda h: w23[h], "ours, more seats": lambda h: extra(h, m)})
            verdict(graded(G), by, hard, {n: a[n] for n in ("TSolver 9, rake", *([] if name[0] == "C" else ["ours, more seats"]), *judges)})
            hard_ = [h for h in H if any(.05 < f_[h] < .95 for f_ in (D23, *(OURS["first"]["UTG"][n] for n in ("app", *NEAR))))]; some = [h for h in hard_ if G[h]["raise"] or G[h]["fold"]]
            print(f"  hands that one of our charts opens 5 to 95%: {len(hard_)}, graded {len(some)}: {' '.join(some) if name[0] == 'C' else ''}")
            if name[0] == "C": print("  open is right: " + (" ".join(h for h, g in G.items() if g["raise"] > 0) or "none") + "\n  no grade: " + " ".join(h for h, g in G.items() if not g["raise"]))

def same():
    print("\n\n# The same seat at nine and at six, TSolver with rake: how far three more folded seats move its own play, % of hands")
    for o in ("UTG", "HJ", "CO", "BTN"):
        a, b = NINE["9max-100bb-a0-nl500"], SIX["6max-100bb-a0-nl500"]; d = lambda x, y: 100 * sum(size(h) * abs(x.get(h, 0) - y.get(h, 0)) for h in H) / 1326; q = AS9[o]
        print(f"  {o}: opens {d(a['open'][q], b['open'][o]):.1f}, big blind's calls {d(a[q + '-BB']['call'], b[o + '-BB']['call']):.1f}, its 3-bets {d(a[q + '-BB']['raise'], b[o + '-BB']['raise']):.1f}")

if __name__ == "__main__": small(); big(); same()
