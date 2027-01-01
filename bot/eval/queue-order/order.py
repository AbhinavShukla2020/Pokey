#!/usr/bin/env python3
"""A better order for the queue of 3-bet flops, and what is ready when: order.py QUEUE SOLVES [--deals N] [--write]     (README: ../QUEUE-ORDER.md)

QUEUE: folder with list.json. SOLVES: its results. Both are only read. --deals: flops of 3-bet pots that Practice deals in four weeks (week.mjs). --write: list-new.json and plan.tsv beside this file.
In the table: old, today's list; same, the rows of today's list in the new order; new, also the stored flops of CO v SB, UTG v BB and UTG v SB that are not on it.
Beside it must lie measure.json (measure.mjs) and pots.json (pots.mjs). Nothing here changes a grade or the rule; it only says which flop is solved first.

The worth of one more flop f in pot p, for each hour it takes:
  fewer repeats   how many of the month's deals in p would no longer be a flop met before, going from n to n+1 flops: d(1-1/(n+1))^(d-1) or so, exactly met(d, n) below.
                  d is the month's deals times the mean of two shares: what Practice deals of p today (DEALT, counted) and how often p comes up (pots.json)
  new texture     how much nearer the real flops of p (by their share w) come to one that is ready: near() goes by suits, pairs, high card and how connected
  questions       hands that ask something and hands that simple players get wrong, by the app's own solve, which is there before any work (measure.json, free). Over the finished flops this foretells the end result with r = 0.97 and 0.93
  same cards      a flop that is ready in another pot counts as less new (--same), since Practice lets the cards rest whatever the pot
"""
import argparse, collections, json, math, os, random, statistics as st
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..", "..")
VOTERS = ["long", "dec23", "s102", "s103"]
POTS = ["btn-bb3", "btn-sb3", "co-bb3", "co-sb3", "utg-bb3", "utg-sb3"]  # the kind that passed, without hj-bb3 (SHUT in menu.js)
DEALT = {"btn-bb3": 23, "btn-sb3": 8, "co-bb3": 6, "co-sb3": 6, "utg-bb3": 3, "utg-sb3": 3}  # new 3-bet flops by pot that Practice dealt in 17 days of week.mjs (regular, seed 1, 38 flops graded): a small sample
BETWEEN = 3.5  # seconds between two solves
p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
p.add_argument("queue"); p.add_argument("solves"); p.add_argument("--deals", type=int, default=80); p.add_argument("--same", type=float, default=0.3); p.add_argument("--without", default="", help="pots that get no new flops, with commas between"); p.add_argument("--write", action="store_true")
a = p.parse_args()
load = lambda f: json.load(open(f))
M, REAL = load(os.path.join(HERE, "measure.json")), load(os.path.join(HERE, "pots.json"))["pots"]
OLD = [tuple(x) for x in load(os.path.join(a.queue, "list.json"))]
there = {f[:-4] for f in os.listdir(a.solves) if f.endswith(".bin")}
solved = lambda pot, flop, v: f"{pot}_{v}-{flop}" in there
lacks = lambda f: [v for v in VOTERS if not solved(*f, v)]

# The stored flops and how often real cards bring one like each.
W = {}
for x in load(os.path.join(ROOT, "trainer/web/data/flops/index.json"))["pots"]:
    pot = x["same"]["match"]
    if pot in POTS:
        b, w = x["own"].index("board"), x["own"].index("w")
        for r in next(v for k, v in x.items() if k not in ("keys", "same", "own")): W[pot, r[b]] = r[w]

# ---- what a solve takes: least squares on the logarithm, by pot and kind of flop, from the log
RANK = "23456789TJQKA"
def traits(flop):
    r = sorted((RANK.index(flop[i]) for i in (0, 2, 4)), reverse=True)
    suits = len({flop[i] for i in (1, 3, 5)})
    u = sorted(set(r), reverse=True)
    gap = min([u[i] - u[i + 1] for i in range(len(u) - 1)] or [9])
    straight = len(u) == 3 and u[0] - u[2] <= 4
    return r, suits, len(u), gap, straight
def row(pot, flop):
    r, suits, ranks, gap, straight = traits(flop)
    return [1.0 * (pot == x) for x in POTS] + [suits == 1, suits == 3, ranks < 3, straight, r[0] / 12]
def solve(A, b):
    n = len(b); A = [r[:] + [y] for r, y in zip(A, b)]
    for i in range(n):
        k = max(range(i, n), key=lambda j: abs(A[j][i])); A[i], A[k] = A[k], A[i]
        for j in range(n):
            if j != i: f = A[j][i] / A[i][i]; A[j] = [x - f * y for x, y in zip(A[j], A[i])]
    return [A[i][n] / A[i][i] for i in range(n)]
def fit(data):
    X = [row(*k) for k, _ in data]; y = [math.log(t) for _, t in data]
    n = len(X[0])
    A = [[sum(x[i] * x[j] for x in X) + (0.3 if i == j else 0) for j in range(n)] for i in range(n)]
    return solve(A, [sum(x[i] * t for x, t in zip(X, y)) for i in range(n)])
log = [json.loads(l) for l in open(os.path.join(a.solves, "log.jsonl"))]
took = collections.defaultdict(list)
for x in log:
    if x["end"] == "done" and x["source"] in VOTERS and x["pot"] in POTS: took[x["pot"], x["flop"]].append(x["wall_s"])
data = [(k, t) for k, v in took.items() for t in v]
beta = fit(data)
raw = lambda k, b=None: math.exp(sum(x * y for x, y in zip(row(*k), b or beta)))
smear = sum(t for _, t in data) / sum(raw(k) for k, _ in data)  # the mean, not the middle, is what adds up
secs = lambda k: raw(k) * smear
err = []
for k in took:  # each finished flop foretold from the others
    b = fit([(q, t) for q, t in data if q != k])
    err.append(4 * raw(k, b) * smear / (sum(took[k]) / len(took[k]) * 4))
need = lambda f: sum(secs(f) + BETWEEN for _ in lacks(f)) / 3600

# ---- worth
def near(x, y):  # 1: alike in all of these
    (r, s, n, g, c), (q, t, m, h, e) = traits(x), traits(y)
    high = lambda v: 4 if v == 12 else 3 if v == 11 else 2 if v >= 9 else 1 if v >= 7 else 0
    return 0.3 * (s == t) + 0.25 * (n == m) + 0.25 * (1 - min(abs(high(r[0]) - high(q[0])), 2) / 2) + 0.1 * (c == e) + 0.1 * (1 - min(abs(r[1] - q[1]), 4) / 4)
NEAR = {(x, y): near(x, y) for pot in POTS for x in [f for q, f in W if q == pot] for y in [f for q, f in W if q == pot]}
dealt = {q: DEALT[q] / sum(DEALT.values()) for q in POTS}
real = {q: REAL[q] / sum(REAL[x] for x in POTS) for q in POTS}
DEALS = {q: a.deals * (dealt[q] + real[q]) / 2 for q in POTS}
met = lambda d, n: d - n * (1 - (1 - 1 / n) ** d) if n else d  # deals of d that bring one of n flops for the second time or more
FREE = M["free"]
ask = lambda f: FREE["-".join(f)]
mid = {q: {k: st.mean(FREE["-".join(f)][k] for f in W if f[0] == q) for k in ("nAsk", "nHard")} for q in POTS}
quality = lambda f: 0.5 * min(ask(f)["nAsk"] / mid[f[0]]["nAsk"], 2) + 0.5 * min(ask(f)["nHard"] / mid[f[0]]["nHard"], 2)
flops = {q: [f for x, f in W if x == q] for q in POTS}
def cover(q, have): return {g: max([NEAR[g, f] for f in have] or [0]) for g in flops[q]}

ready0 = [f for f in W if not lacks(f)]
def plan(pots):
    have = {q: [f for x, f in ready0 if x == q] for q in POTS}
    best = {q: cover(q, have[q]) for q in POTS}
    cards = collections.Counter(f for _, f in ready0)
    left = [f for f in W if lacks(f) and f[0] in pots]
    begun = [f for f in left if len(lacks(f)) < 4]
    out, gain = [], {}
    def take(f):
        q, x = f
        left.remove(f); out.append(f); have[q].append(x); cards[x] += 1
        for g in flops[q]: best[q][g] = max(best[q][g], NEAR[g, x])
        for f in [y for y in gain if y[0] == q]: del gain[f]
    for f in begun: take(f)
    while left:
        def worth(f):
            q, x = f
            n = len(have[q])
            fewer = met(DEALS[q], n) - met(DEALS[q], n + 1)
            if f not in gain: gain[f] = sum(W[q, g] * max(0, NEAR[g, x] - best[q][g]) for g in flops[q])
            return fewer * (0.35 + 10 * gain[f]) * quality(f) * (a.same if cards[x] else 1) / need(f)
        take(max(left, key=worth))
    return out
OPEN = [q for q in POTS if q not in a.without.split(",")]
NEW = plan(OPEN)
SHIFT = plan([q for q in OPEN if any(x[0] == q and lacks(x[:2]) for x in OLD)])  # the same rows as today, only in another order
old = [f for f in dict.fromkeys((q, x) for q, x, _ in OLD) if f in W and lacks(f)]  # test flops of closed pots are done and give nothing

# ---- what is ready when, and how often a flop comes back: the draw of drills.js, simply (pot by DEALT, flop by its share, cards rest until a third of the boards were dealt since)
def when(order, hours):
    t, out = 0, []
    for f in order:
        t += need(f)
        if t > hours: break
        out.append(f)
    return out
def again(have, days=28, rest=1 / 3, runs=150, seed=5):
    rnd = random.Random(seed)
    by = {q: [f for x, f in have if x == q] for q in POTS}
    by = {q: l for q, l in by.items() if l}
    boards = len({f for l in by.values() for f in l})
    R = int(boards * rest)
    both = cardsame = 0
    for _ in range(runs):
        hist, seen, seenb = [], set(), set()
        for _ in range(a.deals):
            resting = []
            for f in reversed(hist):
                if len(resting) >= R: break
                if f not in resting: resting.append(f)
            from_ = [q for q in by if any(f not in resting for f in by[q])] or list(by)
            q = rnd.choices(from_, [dealt[x] for x in from_])[0]
            f = rnd.choices(by[q], [W[q, x] for x in by[q]])[0]
            if f in resting:
                fresh = [x for x in by[q] if x not in resting] or by[q]
                kind = lambda x: traits(x)[1:3]
                same = [x for x in fresh if kind(x) == kind(f)] or fresh
                f = rnd.choices(same, [W[q, x] for x in same])[0]
            both += (q, f) in seen; cardsame += f in seenb
            seen.add((q, f)); seenb.add(f); hist.append(f)
    return both / runs / a.deals, cardsame / runs / a.deals
def about(have):
    cov = sum(real[q] * sum(W[q, g] * v for g, v in cover(q, [f for x, f in have if x == q]).items()) for q in POTS)
    r, c = again(have)
    n = collections.Counter(q for q, _ in have)
    return f"{len(have):4} {len({f for _, f in have}):6} " + "/".join(str(n[q]) for q in POTS).ljust(20) + f"{100 * cov:5.0f}% {100 * r:5.0f}% {100 * c:5.0f}%  {sum(ask(f)['nHard'] for f in have) * 0.63:6.0f}"
print(f"time of a flop foretold from the others: {100 * st.median(abs(x - 1) for x in err):.0f}% off in the middle, sum {100 * sum(err) / len(err) - 100:+.0f}%")
print("minutes for four solves, mean by pot:", {q: round(st.mean(4 * (secs(f) + BETWEEN) / 60 for f in W if f[0] == q), 1) for q in POTS})
print("dealt today", {q: round(x, 2) for q, x in dealt.items()}, "\ncomes up    ", {q: round(x, 2) for q, x in real.items()})
print(f"left: old list {len(old)} flops, {sum(map(need, old)):.1f} h; new list {len(NEW)} flops, {sum(map(need, NEW)):.1f} h; {a.deals} deals in four weeks")
print("\nhours order  flops boards " + "/".join(POTS) + "\n                          by pot            texture again cards  hard hands")
print("    0 now  "[:11], about(ready0))
for h in (5, 10, 20, 40):
    for name, o in (("old", old), ("same", SHIFT), ("new", NEW)): print(f"{h:5} {name:5}", about(ready0 + when(o, h)))
print("\nflops per pot, if all six pots had as many: met again within four weeks (pot and cards)")
for n in (5, 10, 15, 20, 30, 33):
    take_ = []
    for q in POTS:
        c = [f for f in ready0 + NEW if f[0] == q][:n]; take_ += c
    print(n, len(take_), " ".join(f"{100 * again(take_, rest=r, runs=40)[0]:.0f}%" for r in (1 / 3, 2 / 3, 0.95)))
print("n for which at most 5% / 20% of d deals come twice, drawn blind, and with a rest of everything dealt lately (then n = d):")
for q in POTS:
    d = a.deals * dealt[q]
    f = lambda s: next(n for n in range(1, 5000) if met(d, n) / d <= s)
    print(f"  {q}: {d:.0f} deals: {f(.05)} / {f(.2)} / {math.ceil(d)}")
if a.write:
    rows = [list(x) for x in OLD if f"{x[0]}_{x[2]}-{x[1]}" in there]  # what is done stays at the top, so that the count goes on
    rows += [[q, x, v] for q, x in NEW for v in VOTERS if not solved(q, x, v)]
    assert len({tuple(r) for r in rows}) == len(rows)
    assert a.without or {x for x in OLD if (x[0], x[1]) in W} <= {tuple(r) for r in rows}, "a row of the old list is missing"
    json.dump(rows, open(os.path.join(HERE, "list-new.json"), "w"))
    with open(os.path.join(HERE, "plan.tsv"), "w") as f:
        f.write("place\tpot\tflop\thours_when_ready\tsolves_left\task_before\thard_before\n"); t = 0
        for i, x in enumerate(NEW):
            t += need(x); f.write(f"{i + 1}\t{x[0]}\t{x[1]}\t{t:.2f}\t{len(lacks(x))}\t{ask(x)['nAsk']}\t{ask(x)['nHard']}\n")
    print(f"written: list-new.json, {len(rows)} rows; plan.tsv")
