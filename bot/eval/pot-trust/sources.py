#!/usr/bin/env python3
"""The other ranges of the test, and how far they are from those of the app.

    sources.py RANGES.json WORTH.json CLASSES.json NAME=CHART .. > sources.json

RANGES.json: from trainer/engine/examples/ranges.rs, the app's charts (preflop.bin) among them. WORTH.json: exact-worth.mjs.
Each NAME=CHART is a source; "x", the callers after exact flops, is always added.

x: the player who called last keeps calling with the chance that the call wins by the stored flops (exact play, mean over the flops, normal error), against folding;
half of the way from the chart, as one careful step: call' = call/2 + (call + fold)/2 * P(worth > price). Hands the chart never calls have no value and stay out;
3-bets and the other player's hands stay as they are.
"""
import json, math, sys

SLIVER = 0.06  # as in library.rs: rarer hands are left out


def main():
    d, worth, names = (json.load(open(f)) for f in sys.argv[1:4])
    base = next(v for k, v in d.items() if k.endswith("preflop.bin"))
    combos = [6 if len(n) == 2 else 4 if n[2] == "s" else 12 for n in names]
    size = lambda r: sum(a * n for a, n in zip(r, combos))
    cut = lambda r: [a if a >= SLIVER else 0.0 for a in r]
    out = {}
    for m, b in base.items():
        old = [cut(r) for r in b["ranges"]]
        by = {"app": old}
        for a in sys.argv[4:]:
            name, chart = a.split("=")
            x = d[chart][m]
            by[name] = [cut(r) for r in x["ranges"]] if x.get("known") and len(x["ranges"]) == 2 else None
        # Who called: the seat that acts first after the flop is player 0; seats are SB, BB, UTG .. BTN.
        call = next(i for i, a in enumerate(b["acts"]) if a["t"] == "c")
        live = b["live"]
        p = live.index(b["caller"])
        w = worth.get(m, {}).get("worth", [[None] * 169] * 2)[p]
        new = []
        for c in range(169):
            q, came = b["grid"][c], b["came"][c]
            if old[p][c] == 0 or not q or not w[c]:
                new.append(old[p][c])
                continue
            sure = 0.5 * (1 + math.erf((w[c]["v"] - b["toCall"]) / max(w[c]["se"], 0.05) / math.sqrt(2)))
            new.append(came * (q[call] / 2 + (q[call] + q[0]) / 2 * sure))
        by["x"] = [cut(new) if i == p else old[i] for i in (0, 1)]
        out[m] = {"ranges": by, "caller": p}
        line = f"{m:11}{'IP' if p else 'OOP':4}{size(old[0]):4.0f} {size(old[1]):4.0f}"
        for k, r in by.items():
            if k == "app":
                continue
            if not r:
                line += f" | {k} none".ljust(26)
                continue
            same = [sum(min(a, c) * n for a, c, n in zip(r[i], old[i], combos)) / max(size(r[i]), size(old[i])) for i in (0, 1)]
            line += f" | {k:3}{size(r[0]):4.0f} {100 * same[0]:3.0f}%{size(r[1]):5.0f} {100 * same[1]:3.0f}%"
        lose = [c for c in range(169) if old[p][c] > 0 and w[c] and w[c]["v"] + 2 * w[c]["se"] < b["toCall"]]
        val = sum(old[p][c] * combos[c] * (w[c]["v"] - b["toCall"]) for c in range(169) if old[p][c] and w[c]) / size(old[p])
        line += f" | call earns {val:+.2f} bb; clearly losing: {sum(old[p][c] * combos[c] for c in lose) / size(old[p]):.0%}"
        print(line, file=sys.stderr)
    json.dump(out, sys.stdout)


main()
