#!/usr/bin/env python3
"""Makes or lengthens the list of a growing library: which flops of which pots, most useful first, in batches with a limit in dollars.

    make_queue.py PACK PROGRAM LIST.jsonl --pots standard|live --menu three --lines 3000 [--per-batch 300] [--turn-target 0.002] [--without limp-bb] [--part a,b]

A list that is there already is only added to: its lines and batches stay as they are, whatever pots.json says by then. New pots go into its first line.
To add a pot by hand, add it to queue/pots.json with its line and how often it comes up. A library has one menu, one set of charts and one exactness: for
others take another list and another name.

Order. First 12 flops of every pot, commonest pot first, because a pot without flops is of no use. Then always a flop of the pot that has fewest for how
often it comes up, so that every pot is as deep as it is common. Within a pot the flops follow queue/flops.json, where every beginning stands for all 1,755.
"""
import json, math, pathlib, sys

import guard, price

HERE = pathlib.Path(__file__).resolve().parent
FIRST, TURNS = 12, 6
MARGIN = 1.6  # limit of a batch over what is expected


def main(a):
    opt = lambda k, or_=None: a[a.index(k) + 1] if k in a else or_
    if len(a) < 3 or "--pots" not in a:
        sys.exit(__doc__)
    pack, program, file = pathlib.Path(a[0]).resolve(), str(pathlib.Path(a[1]).resolve()), pathlib.Path(a[2])
    menu, want, per, without = opt("--menu", ""), int(opt("--lines", 3000)), int(opt("--per-batch", 300)), set(filter(None, opt("--without", "").split(",")))
    pots = {k: v for k, v in json.loads((HERE / "queue/pots.json").read_text())[opt("--pots")].items() if k not in without}
    flops = json.loads((HERE / "queue/flops.json").read_text())
    charts = json.loads((pack / "about.json").read_text())["charts_md5"]
    old = [json.loads(l) for l in file.read_text().splitlines()] if file.exists() else []
    about = old[0] if old else {"library": file.stem, "menu": menu, "charts": charts, "target": 0.001, "turn_target": float(opt("--turn-target", 0.003)), "pots": {}}
    if about["menu"] != menu or about["charts"] != charts:
        sys.exit("this list is for other bets or charts: take another name")
    for k, v in pots.items():
        if about["pots"].setdefault(k, v["line"]) != v["line"]:
            sys.exit(f"{k} is another line in this list")
    sizes = {k: price.sizes_of(program, pack, price.single(about, {"match": k, "flop": "Kd8c5h", "turns": False}), menu).get(k) for k in pots}
    lost = [k for k in sizes if sizes[k] is None]
    print("not known to the charts, or too few hands:", ", ".join(lost) or "none")
    pots = {k: v for k, v in pots.items() if k not in lost}
    about["pots"] = {k: v for k, v in about["pots"].items() if k not in lost}
    lines = [x for x in old if "pot" in x]
    there = {(x["pot"], x["flop"]) for x in lines}
    have = {k: sum(x["pot"] == k for x in lines) for k in pots}
    new = []
    while len(lines) + len(new) < want:
        open_ = [k for k in pots if have[k] < len(flops)]
        if not open_:
            break
        thin = [k for k in open_ if have[k] < FIRST]
        k = max(thin, key=lambda k: pots[k]["per_1000"]) if thin else max(open_, key=lambda k: pots[k]["per_1000"] / (have[k] + 1))
        f = next(f for f in flops if (k, f) not in there)
        there.add((k, f))
        new.append({"pot": k, "flop": f, **({"turns": True} if have[k] < TURNS and pots[k]["per_1000"] > 8 else {})})
        have[k] += 1
    number = max([x["batch"] for x in old if "batch" in x], default=0)
    rows = [about, *old[1:]]
    for i in range(0, len(new), per):
        part, number = new[i : i + per], number + 1
        cost = hours = 0
        for x in part:
            s, _, kind = price.expect_listed({"match": x["pot"], "flop": x["flop"], "gb": sizes[x["pot"]], "turns": x.get("turns")}, menu)
            cost, hours = cost + (s + 30) / 3600 * price.rate(kind), hours + s / 3600
        rows.append({"batch": number, "most": math.ceil(cost * MARGIN), "why": f"{len(part)} flops, ${cost:.2f} and {hours:.0f} machine hours expected"})
        rows += part
    # Written whole or not at all.
    file.with_suffix(".new").write_text("".join(json.dumps(x) + "\n" for x in rows))
    file.with_suffix(".new").replace(file)
    print(f"{file}: {len(new)} lines added, {len(lines) + len(new)} in all, {number} batches")
    print("flops of a pot:", ", ".join(f"{k} {n}" for k, n in have.items()))
    print("GB with 32 bits:", ", ".join(f"{k} {sizes[k]}" for k in pots))


if __name__ == "__main__":
    main(sys.argv[1:])
