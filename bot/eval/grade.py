#!/usr/bin/env python3
"""Grade poker quiz answers against exact solver values.

usage: grade.py key.json answers_dir   (files named <player>.json: {"1": [freq per allowed action], ...})

Main score: EV lost per decision, in % of the pot, against the best action when both sides then
follow the solution. Mixing between equally good actions costs nothing.
"""
import json, pathlib, random, sys

key = {q["id"]: q for q in json.load(open(sys.argv[1]))}
players = {p.stem: {int(k): v for k, v in json.load(open(p)).items()} for p in sorted(pathlib.Path(sys.argv[2]).glob("*.json"))}

def one_hot(q, want):
    """First action whose name starts with one of `want`."""
    i = next(i for w in want for i, a in enumerate(q["actions"]) if a.startswith(w))
    return [float(j == i) for j in range(len(q["actions"]))]

players["[random]"] = {i: [1 / len(q["actions"])] * len(q["actions"]) for i, q in key.items()}
players["[always check/call]"] = {i: one_hot(q, ["check", "call"]) for i, q in key.items()}
players["[always check/fold]"] = {i: one_hot(q, ["check", "fold"]) for i, q in key.items()}
players["[solver itself]"] = {i: q["gto"] for i, q in key.items()}

def score(q, p):
    # A list that already adds to 1 but omits trailing zeros is unambiguous.
    if p and len(p) < len(q["actions"]) and abs(sum(p) - 1) < 0.01:
        p = p + [0.0] * (len(q["actions"]) - len(p))
    if p is None or len(p) != len(q["actions"]) or sum(p) <= 0 or min(p) < 0:
        return None
    p = [x / sum(p) for x in p]
    loss = -sum(x * v for x, v in zip(p, q["ev_pct_pot"]))
    top = max(range(len(p)), key=lambda i: p[i])
    return {
        "loss": loss,
        "blunder": -q["ev_pct_pot"][top] > 10,  # favourite action costs over 10% of the pot
        "ok": q["gto"][top] >= 0.10 or q["ev_pct_pot"][top] > -0.5,
        "gap": sum(abs(a - b) for a, b in zip(p, q["gto"])) / 2,
    }

rows, per = [], {}
for name, ans in players.items():
    s = {i: score(q, ans.get(i)) for i, q in key.items()}
    bad = [i for i, x in s.items() if x is None]
    s = {i: x for i, x in s.items() if x}
    per[name] = s
    n = len(s)
    if not n:
        print(name, "no valid answers"); continue
    mean = lambda k, f=lambda i: True: sum(float(x[k]) for i, x in s.items() if f(i)) / max(1, sum(f(i) for i in s))
    r = random.Random(1)
    ids = list(s)
    boot = sorted(sum(s[r.choice(ids)]["loss"] for _ in ids) / n for _ in range(4000))
    rows.append((mean("loss"), name, n, bad, boot[100], boot[3899], mean("ok"), mean("blunder"), mean("gap"),
                 [mean("loss", lambda i, t=t: key[i]["street"] == t) for t in range(3)],
                 [mean("loss", lambda i, t=t: key[i]["facing"] == t) for t in range(2)]))
rows.sort()
print(f'{"player":<22}{"n":>3} {"EV loss %pot":>13} {"95% range":>13} {"GTO-approved":>13} {"blunders":>9} {"mix gap":>8}   flop  turn river | first  facing bet')
for l, name, n, bad, lo, hi, ok, bl, gap, st, fc in rows:
    print(f"{name:<22}{n:>3} {l:>13.2f} {lo:>6.2f}-{hi:<6.2f} {ok:>12.0%} {bl:>9.0%} {gap:>8.0%}   " + " ".join(f"{x:5.1f}" for x in st) + " | " + " ".join(f"{x:5.1f}" for x in fc) + (f"   missing/invalid: {bad}" if bad else ""))

# Paired comparisons: same spots, so luck in spot selection cancels.
real = [x[1] for x in rows if not x[1].startswith("[")]
if len(real) > 1:
    print("\npaired difference in EV loss (% pot, 95% range):")
    r = random.Random(2)
    for i, a in enumerate(real):
        for b in real[i + 1:]:
            d = [per[b][k]["loss"] - per[a][k]["loss"] for k in per[a] if k in per[b]]
            bs = sorted(sum(r.choice(d) for _ in d) / len(d) for _ in range(4000))
            print(f"  {b} minus {a}: {sum(d)/len(d):+.2f} ({bs[100]:+.2f} to {bs[3899]:+.2f})")
