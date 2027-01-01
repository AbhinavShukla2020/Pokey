#!/usr/bin/env python3
"""The ranges of the judge `gtopen` for the 4-bet pots, as a dump that ranges.py reads: gtopen.py FOURBET.json [DUMP3.json] > DUMP.json
FOURBET.json: gtopen-ask.mjs. Each player's range is the product of what they did with a hand; it has to be what GTOpen itself says they arrive with. DUMP3.json: the dump of the 3-bet test, whose opens and 3-bets have to be the same."""
import json, sys
POS = ["UTG", "HJ", "CO", "BTN", "SB", "BB"]
FIRST = ["SB", "BB", "UTG", "HJ", "CO", "BTN"]  # order of acting after the flop
g = json.load(open(sys.argv[1]))
old = {tuple(s["path"]): s["node"] for s in json.load(open(sys.argv[2]))["spots"]} if len(sys.argv) > 2 else {}
out, same = {}, 0
for pot, nodes in g["pots"].items():
    reach = {p: [1.0] * 169 for p in POS}
    for x in nodes:
        n = x["node"]
        for i, p in enumerate(POS):
            if p in pot[:-1].upper().split("-"):
                assert max(abs(a - b) for a, b in zip(reach[p], n["reaches_all"][i])) < 1e-3, (pot, x["path"], p)
        if tuple(x["path"]) in old:
            same += 1
            assert max(abs(a - b) for a, b in zip(n["strategy"], old[tuple(x["path"])]["strategy"])) < 1e-6, (pot, x["path"], "not as in the 3-bet test")
        i = x["chosen"] if "chosen" in x else next(k for k, a in enumerate(n["actions"]) if a["kind"] == "call")
        do = n["strategy"][i * 169:(i + 1) * 169]
        reach[n["actor_pos"]] = [a * b for a, b in zip(reach[n["actor_pos"]], do)]
    a, b = pot[:-1].upper().split("-")
    assert nodes[-1]["node"]["actor_pos"] == b and nodes[-2]["node"]["actor_pos"] == a
    print(pot, [(x["label"], round(x["freq"], 3)) for x in nodes[-2]["node"]["actions"]], [(x["label"], round(x["freq"], 3)) for x in nodes[-1]["node"]["actions"]], file=sys.stderr)
    out[pot] = {"known": True, "over": True, "ranges": [reach[p] for p in sorted((a, b), key=FIRST.index)]}
print("round", g["iteration"], "gap", round(sum(g["gaps"]), 4), "|", same, "spots as in the 3-bet test", file=sys.stderr)
json.dump({"gtopen": out}, sys.stdout)
