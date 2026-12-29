#!/usr/bin/env python3
"""Takes flops that another library with the same bets has already solved out of a list, before any of the list is solved, and cuts it into batches anew.

    drop_solved.py PACK PROGRAM LIST.jsonl FIRST.jsonl [--per-batch 300]

FIRST.jsonl is the list of the library that is finished. The order of what stays does not change. A flop that FIRST has without stored turns counts as solved.
"""
import json, pathlib, sys

import price

MARGIN = 1.8  # limit of a batch over what is expected


def main(a):
    pack, program, file, first = pathlib.Path(a[0]).resolve(), str(pathlib.Path(a[1]).resolve()), pathlib.Path(a[2]), pathlib.Path(a[3])
    per = int(a[a.index("--per-batch") + 1]) if "--per-batch" in a else 300
    about, *rows = [json.loads(l) for l in file.read_text().splitlines()]
    other, *done = [json.loads(l) for l in first.read_text().splitlines()]
    for k in ("menu", "charts", "target", "turn_target"):
        if about[k] != other[k]:
            sys.exit(f"another {k}: nothing of it counts as solved")
    # The same name has to mean the same line of play.
    done = {(r["pot"], r["flop"]) for r in done if "pot" in r and other["pots"][r["pot"]] == about["pots"].get(r["pot"])}
    lines = [r for r in rows if "pot" in r]
    keep = [r for r in lines if (r["pot"], r["flop"]) not in done]
    jobs = [{"match": r["pot"], "flop": r["flop"], "turns": bool(r.get("turns"))} for r in keep]
    gb = price.each_size(program, pack, about, jobs, about["menu"])
    out = [about]
    for i in range(0, len(keep), per):
        took = [(price.expect_listed({**j, "gb": gb[j["match"], j["flop"]]}, about["menu"])) for j in jobs[i : i + per]]
        cost = sum((s + 30) / 3600 * price.rate(k) for s, _, k in took)
        out += [{"batch": i // per + 1, "most": round(cost * MARGIN + 1), "why": f"{len(took)} flops, ${cost:.2f} expected"}, *keep[i : i + per]]
        print(out[-len(took) - 1])
    file.write_text("".join(json.dumps(x) + "\n" for x in out))
    print(f"{len(lines) - len(keep)} of {len(lines)} were solved already, {len(keep)} stay")


if __name__ == "__main__":
    main(sys.argv[1:]) if len(sys.argv) >= 5 else sys.exit(__doc__)
