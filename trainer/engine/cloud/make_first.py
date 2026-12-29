#!/usr/bin/env python3
"""The list of the first library with richer bets: every flop of the first library again.   make_first.py PACK FLOPS_DIR LIST.jsonl MENU MOST_1 MOST_2

FLOPS_DIR has the files of the first library; only their names are read. Batch 1 is also the test of whether those files may be released, so it is chosen by
this rule and not by price:
  1. One flop for each of the 43 pots, then a second one for the 17 commonest: 60. (Pots by queue/pots.json; those it lacks follow by name.)
  2. The flops of the first library are numbered as in trainer/library.json. The k-th line takes number 5k (counted round the 12, or 24, that this pot has; 5
     shares no factor with either), so all kinds of flop come up about equally often and no pot gets its flop by choice. If the pot has not got that flop,
     or has it already, the next number.
  3. Left out: flops of the bet-size tests (Kh8c6d JsTs5c AsTh7h JsTd8s AsTh3h 9h3c2d KhTc3d Qh6h4c Ac8h7d). None of them is in the first library.
Batch 2 has all the others: 3-bet pots and the commonest raised pots first. Pots where the small blind only calls were not solved in the first library, so
they are in neither; pots with a raise after a limp (iso-...) are.
"""
import json, pathlib, sys

HERE = pathlib.Path(__file__).resolve().parent
TESTED = {"Kh8c6d", "JsTs5c", "AsTh7h", "JsTd8s", "AsTh3h", "9h3c2d", "KhTc3d", "Qh6h4c", "Ac8h7d"}


def main(pack, have, file, menu, most1, most2):
    pack = pathlib.Path(pack)
    p = json.loads((pack / "source/trainer/library.json").read_text())
    often = json.loads((HERE / "queue/pots.json").read_text())
    of = {k: v["per_1000"] for s in ("live", "standard") for k, v in often[s].items()}
    there = {tuple(f.stem.rsplit("-", 1)) for f in pathlib.Path(have).glob("*.bin")} | {("hj-bb", "AcJsTs")}  # refused then, for a fault of the program
    pots = sorted({m for m, _ in there}, key=lambda m: (-of.get(m, 0), m))
    number = {f: i for i, f in enumerate(p["flops"])}
    mine = {m: sorted((f for q, f in there if q == m and f not in TESTED), key=number.get) for m in pots}
    first = []
    for k in range(60):
        m = pots[k] if k < len(pots) else pots[k - len(pots)]
        n = 5 * k
        while (m, mine[m][n % len(mine[m])]) in first or mine[m][n % len(mine[m])] == "AcJsTs" and m == "hj-bb":
            n += 1
        first.append((m, mine[m][n % len(mine[m])]))
    raised_twice = lambda m: m[-1] in "34" and not m.startswith("iso")
    rest = sorted(there - set(first), key=lambda x: (not raised_twice(x[0]), -of.get(x[0], 0), x[0], number[x[1]]))
    turns = lambda m, f: {"turns": True} if number[f] < p["turns"]["flops"] and m in p["turns"]["matches"] else {}
    about = {"library": pathlib.Path(file).stem, "menu": menu, "charts": json.loads((pack / "about.json").read_text())["charts_md5"], "target": 0.001, "turn_target": 0.002, "pots": {m: p["matches"][m] for m in pots}}
    rows = [about, {"batch": 1, "most": float(most1), "why": "60 flops over all pots, by the rule in make_first.py"}, *({"pot": m, "flop": f, **turns(m, f)} for m, f in first), {"batch": 2, "most": float(most2), "why": "all the others"}, *({"pot": m, "flop": f, **turns(m, f)} for m, f in rest)]
    pathlib.Path(file).write_text("".join(json.dumps(x) + "\n" for x in rows))
    kinds = {}
    for _, f in first:
        kinds[f] = kinds.get(f, 0) + 1
    print(len(first), "and", len(rest), "flops;", len({m for m, _ in first}), "pots and", len(kinds), "flops in batch 1:", kinds)


if __name__ == "__main__":
    main(*sys.argv[1:]) if len(sys.argv) == 7 else sys.exit(__doc__)
