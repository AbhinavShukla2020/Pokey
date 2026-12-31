#!/usr/bin/env python3
"""A list of flops for the kinds of flop that are thin today, for the pots met most.   make_wanted.py PACK PROGRAM NEW.jsonl DOLLARS STOP SOLVED.jsonl[:BATCH] ...

SOLVED are the lists that are solved or running, whole or one batch of them: none of their flops
comes again.
  Pots: raised pots against the big blind by how often they come up, blind against blind; then the 3-bet pots by how often they come up.
  Round 1: in every pot until it has 6 flops of each thin kind: paired, one suit, ace-high of two suits (a plan of the playbook is checked on 6).
  Round 2: 10 of each thin kind and 6 of each highest card (ace, king, queen, jack or ten, lower) in the raised pots.
  Round 3: 6 of each highest card in the 3-bet pots.
  Round 4: 6 for every plan that names two things about the flop, in the playbook's own words (playbook.js, flopKind), in the raised pots. Added once the
  price of rounds 1 to 3 was known ($12.54), because there was money for more.
  Round 5: the same in the 3-bet pots.
  Within a kind the flops follow queue/flops.json, where every beginning stands for all 1,755.
The list ends where the expected cost reaches DOLLARS. None of them has stored turns: the device solves those itself.
"""
import collections, itertools, json, pathlib, sys

import price

HERE = pathlib.Path(__file__).resolve().parent
RAISED, THREE_BET = ["utg-bb", "btn-bb", "sb-bb", "hj-bb", "co-bb"], ["utg-btn3", "utg-bb3", "btn-bb3", "utg-sb3", "btn-sb3", "utg-co3", "utg-hj3", "hj-bb3", "hj-btn3", "co-bb3", "co-btn3", "co-sb3"]
THIN = ["paired", "one suit", "ace-high, two suits"]


def kinds(f):
    r, s = f[::2], len(set(f[1::2]))
    top = max(r, key="23456789TJQKA".index)
    high = {"A": "ace", "K": "king", "Q": "queen", "J": "jack or ten", "T": "jack or ten"}.get(top, "lower") + "-high"
    v = sorted(("23456789TJQKA".index(x) for x in r), reverse=True)
    words = ["ace" if v[0] == 12 else "face" if v[0] > 9 else "low", ["", "mono", "two", "rainbow"][s], "paired" if len(set(r)) < 3 else "connected" if v[0] - v[2] <= 4 else "spread"]
    return {*(" + ".join(x) for x in itertools.combinations(words, 2)), high, *(["paired"] if len(set(r)) == 2 else []), *(["one suit"] if s == 1 else []), *(["ace-high, two suits"] if s == 2 and top == "A" else [])}


HIGH = [x + "-high" for x in ("ace", "king", "queen", "jack or ten", "lower")]
A, B, C = ("ace", "face", "low"), ("rainbow", "two", "mono"), ("spread", "connected", "paired")
TWO = [" + ".join(x) for x in (*itertools.product(A, B), *itertools.product(A, C), *itertools.product(B, C))]


def main(pack, program, file, dollars, stop, *solved):
    pack, dollars = pathlib.Path(pack).resolve(), float(dollars)
    have, there, about = collections.defaultdict(collections.Counter), set(), None
    for x in solved:
        name, _, only = x.partition(":")
        head, *rows = [json.loads(l) for l in pathlib.Path(name).read_text().splitlines()]
        about, b = about or head, None
        if any(head[k] != about[k] for k in ("menu", "charts", "target", "turn_target")):
            sys.exit(f"{name} has other bets")
        for r in rows:
            b = r.get("batch", b)
            if "pot" in r and (not only or b == int(only)) and (r["pot"], r["flop"]) not in there:
                there.add((r["pot"], r["flop"]))
                have[r["pot"]].update(kinds(r["flop"]))
        about["pots"] = {**head["pots"], **about["pots"]}
    flops, picked = json.loads((HERE / "queue/flops.json").read_text()), []
    for pots, want in ((RAISED + THREE_BET, {k: 6 for k in THIN}), (RAISED, {**{k: 10 for k in THIN}, **{k: 6 for k in HIGH}}), (THREE_BET, {k: 6 for k in HIGH}), (RAISED, {k: 6 for k in TWO}), (THREE_BET, {k: 6 for k in TWO})):
        for p in pots:
            for k, n in want.items():
                for f in flops:
                    if have[p][k] >= n:
                        break
                    if k in kinds(f) and (p, f) not in there:
                        there.add((p, f))
                        have[p].update(kinds(f))
                        picked.append((p, f))
    jobs = [{"match": p, "flop": f, "turns": False} for p, f in picked]
    gb = price.each_size(str(pathlib.Path(program).resolve()), pack, about, jobs, about["menu"])
    cost, keep = 0, []
    for j in jobs:
        s, _, k = price.expect_listed({**j, "gb": gb[j["match"], j["flop"]]}, about["menu"])
        if cost + (s + 30) / 3600 * price.rate(k) > dollars:
            break
        cost += (s + 30) / 3600 * price.rate(k)
        keep.append(j)
    about = {**about, "library": pathlib.Path(file).stem, "pots": {p: about["pots"][p] for p in dict.fromkeys(j["match"] for j in keep)}}
    rows = [about, {"batch": 1, "most": float(stop), "why": f"{len(keep)} flops of the kinds that are thin, ${cost:.2f} expected"}, *({"pot": j["match"], "flop": j["flop"]} for j in keep)]
    pathlib.Path(file).write_text("".join(json.dumps(x) + "\n" for x in rows))
    print(f"{len(keep)} of {len(jobs)} wanted flops, ${cost:.2f}:", dict(collections.Counter(j["match"] for j in keep)))


if __name__ == "__main__":
    main(*sys.argv[1:]) if len(sys.argv) > 6 else sys.exit(__doc__)
