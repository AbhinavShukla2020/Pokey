#!/usr/bin/env python3
"""The verdict of THREEBET-TURNS-2.md: judge.py choose|judge DIR [--rule FILE] [--first]   DIR: what queue.py wrote. --first: by the rules of THREEBET-TURNS.md, whose result and rule.json stay as they are.

choose: counts the 40 turns by each step of LADDER and writes rule-2.json, {turn, open, facing: the first step that keeps a third to spare, or null}. Commit it before judging.
judge:  counts the other 96 by that rule, once. Every flop counts alike, and its turns alike. Nothing to count is never a zero.
Turned: a grade that is not true by the judge. Large: turned, and the two are 2.5% of the pot or more apart. False: "wrong" that is not. Graded: of all plays. Unseen: grades a judge cannot check (the hand is not there, or under 1% go that way).
"""
import collections, gzip, json, math, os, pathlib, sys

HERE = pathlib.Path(__file__).resolve().parent
VOTERS = ["long", "dec23", "s102", "s103"]
RANGES = ["next", "gtopen"]
JUDGES = {"turn": RANGES + ["finer"], "open": RANGES + ["finerA", "finerB"], "facing": RANGES + ["finerA", "finerB"]}
# In every voter's solve a right play is made at least `often` of the time, is the favourite or, where `near` is not 0, loses less than that; a wrong one is made under `often`, is not the favourite and loses at least `behind`.
LADDER = [
    {"often": 0.15, "near": 0.005, "behind": {2: 0.03, 3: 0.03}},
    {"often": 0.15, "near": 0, "behind": {2: 0.04, 3: 0.06}},
    {"often": 0.30, "near": 0, "behind": {2: 0.04, 3: 0.06}},
    {"often": 0.30, "near": 0, "behind": {2: 0.06, 3: 0.12}},
]
SPEAK = 3  # so many of the four voters have to have the hand and go this way; those who do all have to agree
NEAR, OFTEN, LARGE, RARE, GONE = 0.005, 0.15, 0.025, 0.05, 0.01
LIMIT = {"turned": 1.5, "large": 0.3, "false": 10.0, "graded": 40.0, "unseen": 10.0}
SPARE = {"turned": 1.0, "large": 0.2, "false": 6.7, "graded": 40.0, "unseen": 10.0}
LEAST_FLOPS = {"choose": 8, "judge": 16}
K, C, KIND, F, LOSS, TOP, SHARE, MARK = range(8)


def mean(l):
    l = [x for x in l if x is not None]
    return sum(l) / len(l) if l else math.nan


def error(l):
    l = [x for x in l if x is not None]
    if len(l) < 2:
        return math.nan
    m = mean(l)
    return math.sqrt(sum((x - m) ** 2 for x in l) / (len(l) - 1) / len(l))


def graded(x, votes, step, street):
    """1 right, 0 wrong, None no grade. `votes`: the same play in the voters' solves, None where one has nothing to say."""
    votes = [v for v in votes if v is not None]
    if x[MARK] < 0 or len(votes) < SPEAK:
        return None
    if x[MARK] == 1:
        return 1 if all(v[TOP] or v[F] >= step["often"] or v[LOSS] < step["near"] for v in votes) else None
    b = step["behind"][street]
    return 0 if x[LOSS] >= b and all(not v[TOP] and v[F] < step["often"] and v[LOSS] >= b for v in votes) else None


def count(app, by, street, step, judges, facing, sums):
    """Adds one street to `sums`[judge]: weights of all plays, graded, seen, seen wrong, turned, large, false."""
    votes = {s: {(r[K], r[C], r[KIND]): r for r in by[s].get("rows", [])} for s in VOTERS + judges}
    at = {s: by[s].get("at") for s in VOTERS + judges}
    for x in app["rows"]:
        if facing is not None and app["at"][x[K]]["facing"] != facing:
            continue
        key, w = (x[K], x[C], x[KIND]), x[SHARE]
        said = lambda s, least: votes[s].get(key) if at[s] and (at[s][x[K]] or 0) >= least else None
        g = graded(x, [said(s, RARE) for s in VOTERS], step, street)
        for j in judges:
            t = sums[j]
            t[0] += w
            if g is None:
                continue
            t[1] += w
            y = said(j, GONE)
            if y is None:
                continue
            t[2] += w
            t[3] += w * (g == 0)
            true = 1 if y[TOP] or y[F] >= OFTEN or y[LOSS] < NEAR else 0
            if g != true:
                t[4] += w
                t[5] += w * ((y[LOSS] if g else x[LOSS]) >= LARGE)
                t[6] += w * (g == 0)


def table(spots, folder, part, step):
    """{judge: {figure: [by flop]}} of one part: "turn", "open" (rivers, no bet to answer) or "facing" (rivers, a bet to answer). Also the turns that lack something."""
    street, judges = (2 if part == "turn" else 3), JUDGES[part]
    flops, lacking = collections.defaultdict(lambda: {j: [0.0] * 7 for j in judges}), []
    for x in spots:
        d = {}
        for s in ["app"] + VOTERS + RANGES + ["finer"]:
            f = folder / f"{x['id']}.{s}.json.gz"
            if f.exists():
                d[s] = json.loads(gzip.decompress(f.read_bytes()))
        if len(d) < 8:
            lacking.append(x["id"])
            continue
        if street == 3 and "lacks" in d["app"]["river"]:
            continue
        get = lambda s: d["app"]["turn" if street == 2 else "river"] if s == "app" else d["finer"]["turn" if street == 2 else "river" + s[-1]] if s.startswith("finer") else d[s]["turn" if street == 2 else "river"]
        count(get("app"), {s: get(s) for s in VOTERS + judges}, street, step, judges, {"turn": None, "open": False, "facing": True}[part], flops[x["pot"], x["flop"]])
    out = {j: collections.defaultdict(list) for j in judges}
    share = lambda a, b: 100 * a / b if b > 0 else None
    for _, by in sorted(flops.items()):
        for j, (every, g, seen, wrong, turned, large, false) in by.items():
            if not every:
                continue
            for k, v in (("turned", share(turned, seen)), ("large", share(large, seen)), ("false", share(false, wrong)), ("graded", share(g, every)), ("unseen", share(g - seen, g))):
                out[j][k].append(v)
    return out, lacking


def verdict(t, limit, least, errors):
    """Is every limit kept by every judge? `errors`: one standard error over flops is added to "turned", and to "large" over the two judges of other ranges together."""
    if any(len([x for x in by["turned"] if x is not None]) < least for by in t.values()):
        return None
    ok = True
    for by in t.values():
        ok &= mean(by["turned"]) + (error(by["turned"]) if errors else 0) <= limit["turned"]
        ok &= mean(by["large"]) <= limit["large"] and mean(by["graded"]) >= limit["graded"] and mean(by["unseen"]) <= limit["unseen"]
        ok &= not mean(by["false"]) > limit["false"]  # no "wrong" at all is no false one
    if errors:
        both = [mean(x) for x in zip(*(t[j]["large"] for j in RANGES))]
        both = [None if x != x else x for x in both]
        ok &= mean(both) + error(both) <= limit["large"]
    return bool(ok)


def show(part, t):
    for j, by in t.items():
        print(f"  {part:7}{j:7}" + "".join(f" {k} {mean(by[k]):6.2f}" + (f" +-{error(by[k]):.2f}" if k in ("turned", "large") else "") for k in LIMIT), f" flops {len(by['turned'])}")


def main(job, folder, rule_file):
    spots = [x for x in json.loads((HERE / "test.json").read_text()) if x["set"] == job]
    if job == "choose":
        if rule_file.exists():
            sys.exit(f"{rule_file.name} is there already: a rule is chosen once")
        rule, lacking = {}, []
        for part in JUDGES:
            rule[part] = None
            for n, step in enumerate(LADDER):
                t, lacking = table(spots, folder, part, step)
                v = verdict(t, SPARE, LEAST_FLOPS[job], False)
                print(f"{part}, step {n + 1}: {'keeps a third to spare' if v else 'too few flops' if v is None else 'does not'}")
                show(part, t)
                if v and rule[part] is None:
                    rule[part] = n
        if lacking:
            sys.exit(f"no rule yet, {len(lacking)} turns are not done: {' '.join(lacking)}")
        rule_file.write_text(json.dumps(rule) + "\n")
        print(f"{rule_file.name}:", json.dumps(rule), "(steps counted from 0; null: stays closed and is not judged)")
        return
    rule = json.loads(rule_file.read_text())
    passed = {}
    for part in JUDGES:
        if rule[part] is None:
            print(f"{part}: not judged, no step was good enough")
            continue
        t, lacking = table(spots, folder, part, LADDER[rule[part]])
        if lacking:
            sys.exit(f"no verdict yet, {len(lacking)} turns are not done: {' '.join(lacking)}")
        passed[part] = verdict(t, LIMIT, LEAST_FLOPS[job], True)
        show(part, t)
        print(f"{part}: {'PASSES' if passed[part] else 'FAILS' if passed[part] is False else 'no verdict, too few flops'}")
    if not passed.get("turn") and (passed.get("open") or passed.get("facing")):
        print("The turn did not pass, so the river stays closed as well.")


if __name__ == "__main__":
    args = sys.argv[1:]
    name = "rule-2.json"
    if "--first" in args:
        args.remove("--first")
        name, SPEAK = "rule.json", 4
        del LADDER[2]
    at = args.index("--rule") if "--rule" in args else None
    file = pathlib.Path(args[at + 1]) if at is not None else HERE / name
    if at is not None:
        del args[at:at + 2]
    if len(args) != 2 or args[0] not in LEAST_FLOPS:
        sys.exit(__doc__)
    main(args[0], pathlib.Path(args[1]), file)
