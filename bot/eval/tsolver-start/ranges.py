#!/usr/bin/env python3
"""The seven pairs of ranges of ../TSOLVER-START.md: ranges.py TWO-PLAYER-SPOTS.json THREEBET-RANGES.json OUT.json
"app" is the name that queue.py, rows.py and judge.py give to the solve that is graded: here it is TSolver's (set with rake), and our own charts are "ours". What TSolver plays under 6% of the time is left out, as with every other source.
OUT stays in the data folder: it has GTOpen's ranges in it, which are for comparison only."""
import json, os, subprocess, sys
spots, old, out = sys.argv[1:4]
POT, CUT = "co-btn3", 0.06
HERE = os.path.dirname(os.path.abspath(__file__))
js = f'import {{CLASS, COMBOS, className}} from "{HERE}/../../../trainer/web/js/cards.js"; console.log(JSON.stringify({{of: COMBOS.map((_, i) => CLASS[i]), names: Array.from({{length: 169}}, (_, k) => className(k))}}))'
k = json.loads(subprocess.run(["node", "--input-type=module", "-e", js], capture_output=True, text=True, check=True).stdout)
names, n = k["names"], [k["of"].count(c) for c in range(169)]
j = next(j for s, i, j in json.load(open(spots)) if s == "6max-100bb-a0-nl500" and i == "btn-co-3bet")
assert j["oop"] == "CO" and j["ip"] == "BTN"
def rng(text):
    d = {h: float(w or 1) for h, _, w in (p.partition(":") for p in text.split(","))}
    assert set(d) <= set(names)
    return [x if x >= CUT else 0.0 for x in (d.get(h, 0.0) for h in names)]
old = json.load(open(old))[POT]
new = {"app": [rng(j["oop_range"]), rng(j["ip_range"])], "ours": old["app"], **{s: old[s] for s in ("long", "dec23", "s102", "next", "gtopen")}}
assert all(len(r) == 2 and all(len(x) == 169 for x in r) for r in new.values())
json.dump({POT: new}, open(out, "w"))
size = lambda r: sum(a * b for a, b in zip(r, n))
for s, r in new.items():
    print(f"{s:7}", " / ".join(f"{size(x):.0f} combos, {100 * sum(min(a, b) * c for a, b, c in zip(x, y, n)) / max(size(x), size(y)):.0f}% in common with TSolver's" for x, y in zip(r, new["app"])))
