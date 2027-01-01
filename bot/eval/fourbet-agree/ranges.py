#!/usr/bin/env python3
"""ranges.json of the 4-bet pots, in the form of the one of the 3-bet pots: ranges.py DUMP.json,.. RANGES.json NAME=CHART ..   {pot: {source: [[169], [169]]}}, the player who acts first after the flop comes first.

DUMP.json: `ranges lines.json CHART ..` (trainer/engine/examples/ranges.rs); CHART as it was written there. That of `gtopen` is from gtopen.py. "app" has to be among the names. Hands held under 6% of the time are left out, as in library.rs.
Checked here: the app's ranges are those its stored flops were solved with, and sizes and overlaps are those of ../pot-trust/sources.txt, where these pots were measured on December 27 with every source;
of `long`, `s102` and `s103` only the trainings of that time were measured, so those are printed and not compared.
"""
import glob, gzip, json, os, re, struct, sys
HERE = os.path.dirname(os.path.abspath(__file__))
FLOPS = os.path.join(HERE, "../../../trainer/web/data/flops/")
RANKS = "23456789TJQKA"
SLIVER = 0.06
MEASURED = ("app", "dec23", "next")


def classes():
    """Of every combo, its class: read from cards.js by node, so that the order is the app's."""
    import subprocess
    js = f'import {{CLASS, COMBOS, className}} from "{os.path.join(HERE, "../../../trainer/web/js/cards.js")}"; console.log(JSON.stringify({{of: COMBOS.map((_, i) => CLASS[i]), cards: COMBOS, names: Array.from({{length: 169}}, (_, k) => className(k))}}))'
    return json.loads(subprocess.run(["node", "--input-type=module", "-e", js], capture_output=True, text=True, check=True).stdout)


def head(path):
    with gzip.open(path) as f:
        return json.loads(f.read(struct.unpack("<I", f.read(4))[0]))


def main():
    dump, to = {k: v for f in sys.argv[1].split(",") for k, v in json.load(open(f)).items()}, sys.argv[2]
    k = classes()
    n = [k["of"].count(c) for c in range(169)]
    size = lambda r: sum(a * b for a, b in zip(r, n))
    cut = lambda r: [a if a >= SLIVER else 0.0 for a in r]
    over = lambda r, o: sum(min(a, c) * b for a, c, b in zip(r, o, n)) / max(size(r), size(o))
    out = {}
    for a in sys.argv[3:]:
        name, chart = a.split("=")
        for pot, x in dump[chart].items():
            assert x["known"] and x["over"] and len(x["ranges"]) == 2, f"{pot}: {chart} does not know this line"
            out.setdefault(pot, {})[name] = [cut(r) for r in x["ranges"]]
    text = {l.split()[0]: l for l in open(os.path.join(HERE, "../pot-trust/sources.txt"))}
    bad = 0
    for pot, by in out.items():
        for f in sorted(glob.glob(f"{FLOPS}{pot}-*.bin")):
            h = head(f)
            board = re.findall("..", h["board"])
            for p in (0, 1):
                want = {c: round(by["app"][p][k["of"][c]] * 1000) for c in range(1326) if by["app"][p][k["of"][c]] > 0 and not any(x in [RANKS.index(b[0]) * 4 + "cdhs".index(b[1]) for b in board] for x in k["cards"][c])}
                got = dict(zip(h["hands"][p], h["weights"][p]))
                if set(want) != set(got) or any(abs(want[c] - got[c]) > 1 for c in want):
                    bad += 1
                    print(f"{pot} {h['board']}, player {p}: not the ranges of the stored flop")
        a = by["app"]
        print(f"{pot:9}" + " | ".join(f"{s} {size(r[0]):.0f} / {size(r[1]):.0f}" + ("" if s == "app" else f" ({100 * over(r[0], a[0]):.0f}% / {100 * over(r[1], a[1]):.0f}%)") for s, r in by.items()))
        for s, r in by.items():
            want = f"{size(a[0]):4.0f} {size(a[1]):4.0f}" if s == "app" else f"| {s:3}{size(r[0]):4.0f} {100 * over(r[0], a[0]):3.0f}%{size(r[1]):5.0f} {100 * over(r[1], a[1]):3.0f}%"
            if pot in text and s in MEASURED and want not in text[pot]:
                bad += 1
                print(f"{pot} {s}: not as measured on December 27: {want}")
    print(f"{bad} faults")
    if bad:
        sys.exit(1)
    json.dump(out, open(to, "w"))


main()
