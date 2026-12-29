# What the page "Turn cards" says, worked out a second time from the solver's own files, with none of the app's code: other weights (every card alike), kinds of cards and hands written anew.
#   python3 -I turn-claims.py FOLDER [--wrong]      --wrong deals the figures of the cards (and of the kinds of hands) out at random: then hardly a line may be marked
# A line of the table is marked * where it is as large and as regular as the page demands (GAP and nearly() in web/js/turns.js). Compare the marks with the sentences of the page.
import collections, gzip, json, pathlib, random, struct, sys

R = "23456789TJQKA"
C = lambda n: (R.index(n[0]), "cdhs".index(n[1]))
COMBOS = [((lo >> 2, lo & 3), (hi >> 2, hi & 3)) for hi in range(1, 52) for lo in range(hi)]
RUNS = [{12, 0, 1, 2, 3}] + [set(range(i, i + 5)) for i in range(9)]


def ways(ranks):
    """Pairs of ranks (or single ones) that make a straight with these."""
    return {frozenset(x - ranks) for x in RUNS if len(x - ranks) <= 2}


def card_kind(c, flop):
    if sum(x[1] == c[1] for x in flop) >= 2: return "flush"
    if c[0] in [x[0] for x in flop]: return "pair"
    before, now = {x[0] for x in flop}, {x[0] for x in flop} | {c[0]}
    new = [w for w in ways(now) if not any(x <= before | w for x in RUNS)]
    if any(len(w) < 2 for w in new) or len(new) > 1: return "straight"
    return "over" if c[0] > max(before) else "blank"


def hand_kind(h, board):
    all_, ranks = [*h, *board], [x[0] for x in board]
    n = collections.Counter(x[0] for x in all_)
    s = collections.Counter(x[1] for x in all_)
    mine = {x[0] for x in h}
    have = set(n)
    if any(s[x[1]] >= 5 for x in h) or any(x <= have and not x <= set(ranks) for x in RUNS): return "made"
    if any(n[r] >= 3 for r in mine): return "made"
    hit = [r for r in mine if r in ranks]
    if len(hit) == 2: return "made"
    if len(mine) == 1: return "middle" if max(mine) < max(ranks) else None
    if hit: return "middle" if hit[0] < max(ranks) else None
    if any(s[x[1]] == 4 for x in h) or any(len(x - have) == 1 and x & mine for x in RUNS): return "draws"
    return "empty"


def flop(file):
    b = open(file, "rb").read()
    b = gzip.decompress(b) if b[:2] == b"\x1f\x8b" else b
    n = struct.unpack("<I", b[:4])[0]
    h, d = json.loads(b[4 : 4 + n]), b[4 + n :]
    nodes = {tuple(x["s"]): x for x in h["nodes"]}
    def share(x, a):
        k, m = len(h["hands"][x["p"]]), len(x["acts"])
        cols = [d[x["off"] + i * k : x["off"] + (i + 1) * k] for i in range(m)]
        return [c / t if (t := sum(col[i] for col in cols)) else 0 for i, c in enumerate(cols[a])]
    board = [C(h["board"][i : i + 2]) for i in (0, 2, 4)]
    lines = collections.defaultdict(list)
    for s in nodes:
        if s and isinstance(s[-1], str): lines[s[:-1]].append(s[-1])
    for line, cards in lines.items():
        w = [[v / 1000 for v in h["weights"][p]] for p in (0, 1)]
        for k, a in enumerate(line):
            x = nodes[line[:k]]
            w[x["p"]] = [v * f for v, f in zip(w[x["p"]], share(x, a))]
        rows = []
        for name in cards:
            c = C(name)
            alive = [[0 if c in COMBOS[i] else v for i, v in zip(h["hands"][p], w[p])] for p in (0, 1)]
            check = sum(v * f for v, f in zip(alive[0], share(nodes[(*line, name)], 0))) / sum(alive[0])
            if check < 0.05: continue
            stay = share(nodes[(*line, name, 0)], 0)
            kinds = collections.defaultdict(lambda: [0, 0])
            for i, v, f in zip(h["hands"][1], alive[1], stay):
                if v and (k := hand_kind(COMBOS[i], [*board, c])):
                    kinds[k][0] += v
                    kinds[k][1] += v * (1 - f)
            rows.append({"kind": card_kind(c, board), "n": h["like"][name], "lead": 1 - check, "bet": 1 - sum(v * f for v, f in zip(alive[1], stay)) / sum(alive[1]), "hands": dict(kinds)})
        yield ".".join(map(str, line)), rows


mean = lambda l: sum(v * w for v, w in l) / sum(w for _, w in l)
wrong = "--wrong" in sys.argv
random.seed(5)
views = collections.defaultdict(list)
for f in sorted(pathlib.Path(sys.argv[1]).glob("*.bin")):
    for line, rows in flop(f):
        if wrong:
            k = [r["kind"] for r in rows]
            random.shuffle(k)
            for r, x in zip(rows, k):
                r["kind"] = x
                v = [b / a if a else 0 for a, b in r["hands"].values()]
                random.shuffle(v)
                r["hands"] = {i: [a, a * y] for (i, (a, _)), y in zip(r["hands"].items(), v)}
        views[f.name.rsplit("-", 1)[0], line].append(rows)
marks = 0
for (pot, line), flops in sorted(views.items()):
    print(f"{pot} {line}: {len(flops)} flops")
    tests = [(f"{key} {kind}", 0.08, [(mean([(r[key], r["n"] * (1 - r["lead"] if key == "bet" else 1)) for r in a]) - mean([(r[key], r["n"] * (1 - r["lead"] if key == "bet" else 1)) for r in b])) for rows in flops
              if (a := [r for r in rows if r["kind"] == kind]) and (b := [r for r in rows if r["kind"] != kind])]) for key in ("bet", "lead") for kind in ("flush", "pair", "straight", "over", "blank")]
    def of(rows, k):
        l = [(r["hands"][k][1], r["hands"][k][0], r["n"] * (1 - r["lead"])) for r in rows if k in r["hands"]]
        return sum(b * w for b, _, w in l) / t if (t := sum(a * w for _, a, w in l)) else None
    for hi, lo in (("made", "middle"), ("empty", "middle"), ("draws", "empty")):
        tests.append((f"{hi} over {lo}", 0.1, [x - y for rows in flops if (x := of(rows, hi)) is not None and (y := of(rows, lo)) is not None]))
    for what, least, gaps in tests:
        if len(gaps) < 8: continue
        m = sum(gaps) / len(gaps)
        same = sum(g * m > 0 for g in gaps)
        star = abs(m) >= least and (same >= 0.9 * len(gaps) if len(gaps) < 20 else same > 0.8 * len(gaps)) and (m > 0 or " over " not in what)
        marks += star
        print(f"  {'*' if star else ' '} {what:18} {100 * m:+6.1f} points, same way on {same} of {len(gaps)}")
print(marks, "marked")
