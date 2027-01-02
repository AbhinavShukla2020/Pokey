#!/usr/bin/env python3
"""Looked at after the count of ../TSOLVER-PRE.md, not laid down before: after.py SPOTS.json RAISES.json WAYS.json

How much the sources' 3-bets have in common, and what ours do with the hands that both outside programs 3-bet."""
import json, sys
sp, r, w = (json.load(open(f)) for f in sys.argv[1:4])
A, B = sp["6max-100bb-a0-nl500"], sp["6max-100bb-a0"]
size = lambda h: 6 if len(h) == 2 else 4 if h[2] == "s" else 12
H = list(w["UTG"]["ways"]["app"]); N = ["app", "long", "s102", "s103", "next", "dec23", "gtopen", "tsolver"]; OURS = N[:5]
q = lambda n, p, h: A[p]["raise"].get(h, 0) if n == "tsolver" else r["answers"][p][n][h][2]
for kind, f in (("in position", lambda p: p[-2:] not in ("SB", "BB")), ("small blind", lambda p: p.endswith("SB")), ("big blind", lambda p: p.endswith("BB"))):
    P = [p for p in r["answers"] if f(p)]
    common = lambda a, b: round(100 * sum(size(h) * min(q(a, p, h), q(b, p, h)) for p in P for h in H) / sum(size(h) * max(q(a, p, h), q(b, p, h)) for p in P for h in H))
    print(kind, "| 3-bets, mean %:", {n: round(sum(size(h) * q(n, p, h) for p in P for h in H) / 13.26 / len(P), 1) for n in N})
    print("   in common with gtopen / tsolver / dec23, %:", {n: tuple(common(n, m) for m in ("gtopen", "tsolver", "dec23")) for n in N})
    t = {n: [0, 0, 0] for n in N[:6]}
    for p in P:
        for h in H:
            for n in t:
                for i in range(3): t[n][i] += size(h) * min(q("gtopen", p, h), q("tsolver", p, h)) * r["answers"][p][n][h][i]
    say = lambda v: "/".join(f"{100 * x / sum(v):.0f}" for x in v)
    print("   hands both outside programs 3-bet, fold/call/3-bet: ours", say([sum(t[n][i] for n in OURS) for i in range(3)]), "dec23", say(t["dec23"]))
print("\nhands first in that only its count turns (with rake), how often it opens them itself: raked, no rake")
for o, l in {"UTG": "KTs", "HJ": "QTo KJo KQo", "CO": "A6o A8o J9o K9o T9s Q4s Q8s Q9s KQo K4s A5s"}.items(): print(" ", o, ", ".join(f"{h} {A['open'][o].get(h, 0):.0%} {B['open'][o].get(h, 0):.0%}" for h in l.split()))
print("\nranges of the pots solved after the flop, in common with ours, %: opener / caller, and combos of both")
for o in ("UTG", "HJ", "CO", "BTN"):
    c = {h: r["answers"][o + "-BB"]["app"][h][1] for h in H}
    for n, s in (("raked", A), ("no rake", B)):
        x = s[o + "-BB"]["call"]; print(f"  {o}-BB {n}: caller {100 * sum(size(h) * min(c[h], x.get(h, 0)) for h in H) / sum(size(h) * max(c[h], x.get(h, 0)) for h in H):.0f}, combos {sum(size(h) * c[h] for h in H):.0f} ours, {sum(size(h) * x.get(h, 0) for h in H):.0f}")
