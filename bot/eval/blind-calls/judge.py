#!/usr/bin/env python3
"""The two readings of BLIND-CALLS-PLAN.md: judge.py ROWS [--sizes SIZES] [--flops 12] [--look]   ROWS: a folder of POT_SOURCE-FLOP.json from ../threebet-agree/rows-id.mjs, or one .jsonl of {id, rows}.

A row: [share, player, first?, kind, app's mark, doubt, f, loss, range's f, other f, other loss, other played?, key].
SIZES: a folder of POT_SOURCE-FLOP.json, one line each of ../size-flop/rows.mjs.
  1, as it is    the grades of today against each source by itself
  2, agreement   only grades on which all four voters agree, judged by next and gtopen; the sums are those of ../fourbet-agree/judge.py
Every flop counts alike. A flop that lacks a source is named and left out; with fewer than --flops there is no verdict. --look: the early look for a clear failure, which can only end a pot."""
import collections, json, math, pathlib, sys

V, J = ["long", "dec23", "s102", "s103"], ["next", "gtopen"]
OWN = V + ["next"]  # our own trainings; gtopen is another program
LEAST, MARGIN, LARGE = 0.005, 0.03, 0.025
LIMIT = dict(turned=1.5, large=0.3, false=10.0, graded=40.0)
arg = lambda n, d=None: sys.argv[sys.argv.index(n) + 1] if n in sys.argv else d
NEED, LOOK = int(arg("--flops", 12)), "--look" in sys.argv
true = lambda x: 1 if x[11] or x[10] < LEAST else 0


def files(where, lines=False):
    where = pathlib.Path(where)
    if where.is_file():
        for l in where.open():
            x = json.loads(l)
            yield x["id"], x
    else:
        for f in sorted(where.glob("*.json")):
            yield f.stem, json.loads(f.read_text())


def name(id):
    pot, rest = id.rsplit("_", 1)
    s, flop = rest.split("-", 1)
    return pot, flop, s


def mean(l):
    l = [x for x in l if x is not None]
    return sum(l) / len(l) if l else math.nan


def err(l):
    l = [x for x in l if x is not None]
    return math.sqrt(sum((x - mean(l)) ** 2 for x in l) / (len(l) - 1) / len(l)) if len(l) > 1 else math.nan


def figures(every, graded, other):
    """turned, large, false among wrong, graded, unseen of one flop by one source, in %."""
    seen = [k for k in graded if k in other]
    w = lambda l: sum(every[k][0] for k in l)
    bad = [k for k in seen if graded[k] != true(other[k])]
    G, A, W = w(seen), w(graded), w([k for k in seen if not graded[k]])
    large = [k for k in bad if (other[k][10] if graded[k] else every[k][7]) >= LARGE]
    return [100 * w(bad) / G if G else None, 100 * w(large) / G if G else None, 100 * w([k for k in bad if not graded[k]]) / W if W else None, 100 * A / w(every), 100 * (A - G) / A if A else None]


def agreed(every, by):
    out = {}
    for k, x in every.items():
        votes = [by[s].get(k) for s in V]
        if x[4] < 0 or None in votes:
            continue
        if x[4] == 1 and all(true(v) for v in votes):
            out[k] = 1
        if x[4] == 0 and x[7] >= MARGIN and all(not v[11] and v[10] >= MARGIN for v in votes):
            out[k] = 0
    return out


def show(what, t):
    print(f"    {what:16}" + "".join(f"{z:8.2f}" for z in t))


def read(pots):
    for pot, flops in sorted(pots.items()):
        whole = {f: d for f, d in flops.items() if all(s in d for s in V + J)}
        short = sorted(set(flops) - set(whole))
        print(f"\n{pot}: {len(whole)} flops" + (f"; a source is missing: {' '.join(short)}" if short else ""))
        one, two = collections.defaultdict(list), collections.defaultdict(list)
        for f, d in sorted(whole.items()):
            by = {s: {x[12]: x for x in r} for s, r in d.items()}
            every = {k: x for s in by.values() for k, x in s.items()}
            now, both = {k: x[4] for k, x in every.items() if x[4] >= 0}, agreed(every, by)
            for s in V + J:
                one[s].append(figures(every, now, by[s]))
            for s in J:
                two[s].append(figures(every, both, by[s]))
        for title, out, groups in (("1, as it is", one, {"our five": OWN, "gtopen": ["gtopen"]}), ("2, agreement", two, {"next": ["next"], "gtopen": ["gtopen"], "both": J})):
            print(f"  {title:18}  turned   large   false  graded  unseen")
            for s in out:
                show(s, [mean(c) for c in zip(*out[s])])
            ok, dead = bool(whole), False
            for g, l in groups.items():
                rows = [[mean([out[s][i][c] for s in l]) for c in range(5)] for i in range(len(whole))]
                rows = [[None if z != z else z for z in r] for r in rows]
                m, e = [mean(c) for c in zip(*rows)], [err(c) for c in zip(*rows)]
                strict = g in ("our five", "both")  # the error is added where several are averaged; each judge alone goes by the mean, as in THREEBET-AGREE.md
                if not m:
                    continue
                print(f"    {g:10} turned {m[0]:.2f} +-{e[0]:.2f}, large {m[1]:.2f} +-{e[1]:.2f}, false {m[2]:.1f}, graded {m[3]:.0f}")
                ok &= m[0] + strict * e[0] <= LIMIT["turned"] and m[1] + strict * e[1] <= LIMIT["large"] and m[2] <= LIMIT["false"] and m[3] >= LIMIT["graded"]
                dead |= m[0] - 2 * e[0] > LIMIT["turned"] or m[1] - 2 * e[1] > LIMIT["large"] or m[3] < 30
            print(f"    -> {('CLEARLY FAILS' if dead else 'goes on') if LOOK else 'no verdict, too few flops' if len(whole) < NEED else 'PASSES' if ok else 'FAILS'}")


def sizes(where):
    """Marks for the size of a bet: fine and too big, by the rule of ../SIZE-FLOP.md, today and where all four voters bear them out."""
    W, CLASS, NODE, SIZE, SHARE, LOSS, BOTH, ALL, THERE, FAV, OFTEN = 0, 16, 17, 4, 6, 7, 10, 11, 12, 13, 14
    good = {"fine": lambda r: r[ALL] < LEAST or r[OFTEN] >= 0.15, "wrong": lambda r: r[BOTH] >= LEAST and r[THERE] < 0.15 and not r[FAV]}
    pots = collections.defaultdict(lambda: collections.defaultdict(dict))
    for id, x in files(where):
        pot, flop, s = name(id)
        n, got = collections.Counter(), {}
        best = {}
        for r in x["rows"]:
            h = (r[NODE], r[1])
            if h not in best or r[LOSS] < best[h][LOSS]:
                best[h] = r
        for r in x["rows"]:
            k = tuple(r[i] for i in (0, 3, 4, 5, 6, 7, CLASS, NODE))  # the app's own numbers, the same whatever it is held against
            n[k] += 1
            big = r[SIZE] > best[r[NODE], r[1]][SIZE]
            mark = "fine" if r[SHARE] >= 0.25 else "wrong" if big and r[SHARE] < 0.15 and r[LOSS] >= 0.03 else None
            got[k + (n[k],)] = (mark, r)
        pots[pot][flop][s] = got
    for pot, flops in sorted(pots.items()):
        for kind in ("fine", "wrong"):
            for title, groups in (("1, as it is", {"our five": OWN, "gtopen": ["gtopen"]}), ("2, agreement", {"next": ["next"], "gtopen": ["gtopen"], "both": J})):
                ok, said, marks, held = True, [], set(), set()
                for g, l in groups.items():
                    t, big = [], []
                    for f, d in flops.items():
                        if any(s not in d for s in V + J):
                            continue
                        a, b = [], []
                        for s in l:
                            keep = [(k, r) for k, (m, r) in d[s].items() if m == kind and (title[0] == "1" or all(k in d[v] and good[kind](d[v][k][1]) for v in V))]
                            G = sum(r[W] for _, r in keep)
                            if not G:
                                continue
                            bad = [r for _, r in keep if not good[kind](r)]
                            a.append(100 * sum(r[W] for r in bad) / G)
                            b.append(100 * sum(r[W] for r in bad if r[LOSS if kind == "wrong" else ALL] >= LARGE) / G)
                            marks |= {(f, r[CLASS], r[SIZE], r[NODE]) for _, r in keep}
                            held.add(f)
                        if a:
                            t.append(mean(a)), big.append(mean(b))
                    strict = g in ("our five", "both")
                    said.append(f"{g} {mean(t):.2f} +-{err(t):.2f} / {mean(big):.2f} +-{err(big):.2f}")
                    ok &= mean(t) + (strict and err(t)) <= LIMIT["turned"] and mean(big) + (strict and err(big)) <= LIMIT["large"]
                few = len(held) < (8 if kind == "wrong" else NEED) or len(marks) < 30
                print(f"{pot} size {kind:5} {title:12} {len(marks):5} marks on {len(held)} flops: {'; '.join(said)}  -> {'not tested, too few' if few else 'PASSES' if ok else 'FAILS'}")


if __name__ == "__main__":
    pots = collections.defaultdict(lambda: collections.defaultdict(dict))
    for id, x in files(sys.argv[1]):
        pot, flop, s = name(id)
        if s in V + J:
            pots[pot][flop][s] = x["rows"]
    read(pots)
    if arg("--sizes"):
        sizes(arg("--sizes"))
