#!/usr/bin/env python3
"""The figures of MEASURED-HANDS.md, from files only: count.py RANGES.json DUMP.json RANGES3.json CLASSES.json [LATE_DIR JUDGE.py]
RANGES: {pot: {source: [big blind's calls, opener]}} of LATE-RANGES.md; DUMP: what each of our own charts does with every hand of the big blind (fold, call, 3-bet); RANGES3: for gtopen's 3-bets; CLASSES: classes.mjs.
LATE_DIR: the solves of LATE-RANGES.md. Only its *test* spots are read, whose verdict is out; the fresh ones are not. JUDGE: judge.py of late-ranges/.
"""
import collections, glob, gzip, importlib.util, json, math, pathlib, sys
HERE = pathlib.Path(__file__).resolve().parent
WEB = HERE / "../../../trainer/web/data"
load = lambda f: json.loads(pathlib.Path(f).read_text())
R, DUMP, R3, C = (load(x) for x in sys.argv[1:5])
NAMES, OF = C["names"], C["of"]
NUM = [0] * 169
for k in OF:
    NUM[k] += 1
BB, OPEN = load(WEB / "bb-exact.json"), load(WEB / "close-opens.json")
SEAT = {"utg-bb": ("UTG", "5"), "hj-bb": ("HJ", "4"), "co-bb": ("CO", "3"), "btn-bb": ("BTN", "2")}
SRC = ["next", "dec23", "long", "s102", "s103", "gtopen"]
FILE = {"app": "/preflop.bin", "next": "blueprint-next.bin", "dec23": "final.bp", "long": "long.bin", "s102": "s102.bin", "s103": "s103.bin"}
CUT = 0.06
grids = {}
for s, end in FILE.items():
    d = next(v for k, v in DUMP.items() if k.endswith(end))
    for p in R:
        assert [a["t"] for a in d[p]["acts"]] == ["f", "c", "r"]
        grids[p, s] = [list(x) for x in d[p]["grid"]]
        # What is done under 6% of the time does not go to the flop (RANGES has it at 0), so it is left out here too.
        assert all(abs(g[1] - c) < 2e-3 or (c == 0 and g[1] < CUT) for g, c in zip(grids[p, s], R[p][s][0])), (p, s)
        for g, c in zip(grids[p, s], R[p][s][0]):
            g[1] = c
for p in R:
    c, t = R[p]["gtopen"][0], R3[p + "3"]["gtopen"][0]
    assert max(a + b for a, b in zip(c, t)) < 1.001
    grids[p, "gtopen"] = [[max(0, 1 - a - b), a, b] for a, b in zip(c, t)]

mean = lambda l: sum(l) / len(l) if l else math.nan
half = lambda x, y: 50 * sum(abs(a - b) for a, b in zip(x, y))
norm = lambda r: (lambda l, t: [x / t for x in l])([x * n for x, n in zip(r, NUM)], sum(x * n for x, n in zip(r, NUM)))
apart = lambda a, b: half(norm(a), norm(b))
size = lambda r: sum(x * n for x, n in zip(r, NUM))
marks = lambda p: {k: BB["marks"][SEAT[p][0]].get(n, ["none"]) for k, n in enumerate(NAMES)}
opens = lambda p: {k: OPEN["marks"][SEAT[p][1]].get(n, ["none"]) for k, n in enumerate(NAMES)}


def ups(p, k):
    """Is the 3-bet itself measured on solved pots? 1: ahead of fold and call on both footings; -1: behind one of them on both; 0: open. As sortUp() in bb-exact.js, without its room for the opener's folds."""
    x = BB["pots"][SEAT[p][0]].get(NAMES[k])
    if not x:
        return 0
    v1, f1, c1, v2, f2, c2, call = x[:7]
    far = lambda gap, e: gap > max(e, 0.05)
    if all(far(v, f) and far(v - call, c) for v, f, c in ((v1, f1, c1), (v2, f2, c2))):
        return 1
    return -1 if all(far(-v, f) or far(call - v, c) for v, f, c in ((v1, f1, c1), (v2, f2, c2))) else 0


def blind(p, s, how):
    """The calls of the big blind: 'as is', 'marks' (call marked: never folds; fold marked: never calls), 'all' (3-bets as well), 'ours' (every measured hand as we play it, close ones too)."""
    out = []
    m = marks(p)
    for k, (f, c, t) in enumerate(grids[p, s]):
        g = m[k][0]
        if how == "ours" and g != "none":
            c = grids[p, "app"][k][1]
        elif how == "ours clear" and g in ("call", "fold"):
            c = grids[p, "app"][k][1]
        elif how in ("marks", "all"):
            if how == "all" and ups(p, k):
                t = 1 if ups(p, k) > 0 else 0
                c = (1 - t) * (c / (c + f) if c + f > 1e-9 else 0)
            c = 1 - t if g == "call" else 0 if g == "fold" else c
        out.append(c if c >= CUT or how == "as is" else 0)
    return out


def opener(p, s, how):
    m, ours = opens(p), R[p]["app"][1]
    f = {"as is": lambda k, x: x, "ours": lambda k, x: ours[k] if m[k][0] != "none" else x, "ours clear": lambda k, x: ours[k] if m[k][0] in ("open", "fold") else x}.get(how, lambda k, x: 1 if m[k][0] == "open" else 0 if m[k][0] == "fold" else x)
    return [f(k, x) for k, x in enumerate(R[p][s][1])]


print("1. The distance to our starting range, and in which hands it lies. % of the whole distance. Mark against: the source is further from the mark than we are; for: we are further from it")
for who, get, tag in (("big blind", blind, marks), ("opener", opener, opens)):
    for p in SEAT:
        m = tag(p)
        sums = collections.Counter()
        for s in SRC:
            a, b = norm(get(p, s, "as is")), norm(get(p, "app", "as is"))
            d = half(a, b)
            part = collections.Counter()
            for k in range(169):
                x, g = 50 * abs(a[k] - b[k]), m[k][0]
                if g in ("none", "close"):
                    part[g] += x
                    continue
                if who == "opener":
                    want = 1 if g == "open" else 0
                    e, o = abs(R[p][s][1][k] - want), abs(R[p]["app"][1][k] - want)
                    part["against" if e > o + 0.02 else "for" if o > e + 0.02 else "scale"] += x
                    continue
                # A call mark speaks of fold against call. How much of the difference in calls is folds, how much 3-bets?
                (f, c, t), (f0, c0, t0) = grids[p, s][k], grids[p, "app"][k]
                e, o = (f, f0) if g == "call" else (c, c0)
                df, dt = (abs(f - f0), abs(t - t0)) if g == "call" else (abs(c - c0), 0)
                if df + dt < 0.02:
                    part["scale"] += x
                    continue
                part["against" if e > o else "for"] += x * df / (df + dt)
                part["3-bets"] += x * dt / (df + dt)
            sums.update({k: v / len(SRC) for k, v in part.items()})
            sums["all"] += d / len(SRC)
            print(f"  {who:9} {p:7}{s:7} apart {d:5.1f}  combos {size(get(p, s, 'as is')):4.0f} ours {size(get(p, 'app', 'as is')):4.0f}  " + "  ".join(f"{k} {part[k]:4.1f}" for k in ("against", "for", "3-bets", "close", "none", "scale")))
        print(f"  {who:9} {p:7}MEAN    apart {sums['all']:5.1f}   share: " + "  ".join(f"{k} {100 * sums[k] / sums['all']:3.0f}%" for k in ("against", "for", "3-bets", "close", "none", "scale")))

print("\n2. Clear marks, and who plays against them: combos played the other way of all combos with such a mark; (hands against it more than half the time)")
for who, tag in (("big blind", marks), ("opener", opens)):
    for p in SEAT:
        m = tag(p)
        clear = [k for k in m if m[k][0] in ("call", "fold", "open")]
        row = []
        for s in ["app"] + SRC:
            off = lambda k: (grids[p, s][k][0] if m[k][0] == "call" else grids[p, s][k][1]) if who == "big blind" else (1 - R[p][s][1][k] if m[k][0] == "open" else R[p][s][1][k])
            w = sum(off(k) * NUM[k] for k in clear)
            row.append(f"{s} {w:5.1f} ({sum(off(k) > 0.5 for k in clear)}) {sum(off(k) * NUM[k] * abs(m[k][1]) for k in clear) / max(w, 1e-9):.2f} bb")
        print(f"  {who:9} {p:7} clear {len(clear)} hands, {sum(NUM[k] for k in clear)} combos: " + "  ".join(row))
print("\n  Ours against a clear mark by 10% or more:")
for who, tag in (("big blind", marks), ("opener", opens)):
    for p in SEAT:
        m, l = tag(p), []
        for k in m:
            g = m[k][0]
            if g in ("none", "close"):
                continue
            o = (grids[p, "app"][k][0] if g == "call" else grids[p, "app"][k][1]) if who == "big blind" else (1 - R[p]["app"][1][k] if g == "open" else R[p]["app"][1][k])
            if o >= 0.1:
                l.append(f"{NAMES[k]} {g} {m[k][1]:+.2f}+-{m[k][2]:.2f} off {100 * o:.0f}%")
        print(f"  {who:9} {p:7}", "; ".join(l) or "none")

print("\n  Hands where we are against a clear mark by 25% or more: how far each source is against the same mark, %")
for p in SEAT:
    for k, m in marks(p).items():
        if m[0] in ("call", "fold"):
            j = 0 if m[0] == "call" else 1
            if grids[p, "app"][k][j] >= 0.25:
                print(f"  {p:7}{NAMES[k]:4}{m[0]:5} ours {100 * grids[p, 'app'][k][j]:3.0f}   " + "  ".join(f"{s} {100 * grids[p, s][k][j]:3.0f}" for s in SRC if s != "gtopen"))  # its ranges are not kept in this folder

print("\n3. Starting ranges after mending, apart from ours (% of the range)")
WAYS = ["as is", "marks", "all", "ours clear", "ours"]
for who, get in (("big blind", blind), ("opener", opener)):
    for p in SEAT:
        for how in WAYS:
            base = get(p, "app", how)
            d = [apart(get(p, s, how), base) for s in SRC]
            between = [apart(get(p, a, how), get(p, b, how)) for i, a in enumerate(SRC) for b in SRC[:i]]
            print(f"  {who:9} {p:7}{how:11} to us {mean(d):5.1f}  " + " ".join(f"{s} {x:4.1f}" for s, x in zip(SRC, d)) + f"  between the sources {mean(between):5.1f}   ours moved {apart(base, get(p, 'app', 'as is')):4.1f}, width {100 * size(base) / size(get(p, 'app', 'as is')) - 100:+.0f}%")

if len(sys.argv) < 7:
    sys.exit()
D = pathlib.Path(sys.argv[5])
spec = importlib.util.spec_from_file_location("late", sys.argv[6])
late = importlib.util.module_from_spec(spec)
spec.loader.exec_module(late)
gone = lambda r: sum(r.values())
def far(a, b):
    x, y = gone(a), gone(b)
    return 50 * sum(abs(v / x - b[k] / y) for k, v in a.items()) if x > 0 and y > 0 else None
cases, turn = [], collections.defaultdict(list)
spots = sorted({pathlib.Path(f).name.split(".")[0] for f in glob.glob(str(D / "test-*.app.json.gz"))})
for id in spots:
    p = "-".join(id.split("-")[1:3])
    app = late.read(D, id, "app")
    ours = [dict(map(tuple, r)) for r in app["turn"]["begins"]]
    for how in WAYS + ["only us", "only them"]:
        mine = None
        for s in ["app"] + SRC:
            as_ = {"only us": "marks" if s == "app" else "as is", "only them": "as is" if s == "app" else "marks"}.get(how, how)
            new = [blind(p, s, as_), opener(p, s, as_)]
            r = [{c: w * new[i][OF[c]] / max(R[p]["app"][i][OF[c]], 1e-9) for c, w in ours[i].items()} for i in (0, 1)]
            if s == "app":
                mine = r
                turn[how, "ours moved"].append(max(far(a, b) for a, b in zip(r, ours)))
                turn[how, "ours moved", p].append(turn[how, "ours moved"][-1])
                continue
            d = [far(a, b) for a, b in zip(r, mine)]
            if None not in d:
                turn[how, s].append(max(d))
                turn[how, s, "bb"].append(d[0])
                turn[how, s, p].append(max(d))
    for s in ("dec23", "long", "next", "gtopen"):
        x = late.read(D, id, s)
        if not x or "turn" not in x:
            continue
        for part in late.PARTS:
            street = "turn" if part == "turn" else "river"
            if "rows" not in app.get(street, {}) or not x.get(street):
                continue
            f = late.one(app, {s: x}, street, part, s, False)
            if f and f["turned"] is not None:
                cases.append((part, 100 * max(x["turn"]["apart"]), f["turned"], f["large"], id, s))
print(f"\n4. At the turn, {len(spots)} test spots of LATE-RANGES.md, our play on the flop: the player further apart")
for how in WAYS + ["only us", "only them"]:
    print(f"  {how:11} " + "  ".join(f"{s} {mean(turn[how, s]):4.1f}" for s in SRC) + f"  mean {mean([mean(turn[how, s]) for s in SRC]):4.1f}   ours moved {mean(turn[how, 'ours moved']):4.1f}   by pot " + " ".join(f"{p} {mean([mean(turn[how, s, p]) for s in SRC]):4.1f}" for p in SEAT) + "   ours moved " + " ".join(f"{p} {mean(turn[how, 'ours moved', p]):4.1f}" for p in SEAT))
chk = [x[1] for x in cases if x[0] == "turn" and x[5] == "gtopen"]
print(f"  as LATE-RANGES wrote it down, gtopen: {mean(chk):.1f}")
print("\n5. How much of our grades turned on those spots, by that distance (one source at a time)")
for part in late.PARTS:
    l = [x for x in cases if x[0] == part]
    for lo, hi in ((0, 10), (10, 15), (15, 20), (20, 25), (25, 30), (30, 101)):
        g = [x for x in l if lo <= x[1] < hi]
        if g:
            print(f"  {part:7}{lo:3}-{hi:3}% {len(g):4} cases  turned {mean([x[2] for x in g]):5.2f}  large {mean([x[3] for x in g]):5.2f}")
    for name, i in (("turned", 2), ("large", 3)):
        mx, my = mean([x[1] for x in l]), mean([x[i] for x in l])
        b = sum((x[1] - mx) * (x[i] - my) for x in l) / sum((x[1] - mx) ** 2 for x in l)
        b0 = sum(x[1] * x[i] for x in l) / sum(x[1] ** 2 for x in l)
        a = my - b * mx
        lim = 1.5 if i == 2 else 0.3
        print(f"  {part:7}{name}: line {a:+.2f} {b:+.3f} a point; through zero {b0:.3f} a point; limit {lim} at {(lim - a) / b:.1f} and {lim / b0:.1f}   " + "  ".join(f"at {d}: {a + b * d:.2f} / {b0 * d:.2f}" for d in (5, 8, 10, 12, 15)))
