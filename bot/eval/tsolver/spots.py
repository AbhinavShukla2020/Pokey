#!/usr/bin/env python3
"""TSolver's ranges for ../TSOLVER-PRE.md, asked of its own command line, one at a time: spots.py TWO-PLAYER-SPOTS.json OUT.json     Adds to the 23 single-raised and 3-bet spots of both sets those where a blind raises over the button's call.
{set: {"UTG-HJ": {"call": {hand: share}, "raise": ..}, "open": {UTG: ..}, "squeeze": {"UTG-BTN-SB": ..}}}"""
import json, subprocess, sys
CLI = "/Applications/TSolver.app/Contents/MacOS/tslove-cli"
SEATS = ["UTG", "HJ", "CO", "BTN", "SB", "BB"]
def rng(t): return {h: float(w or 1) for h, _, w in (p.partition(":") for p in t.split(","))}
part = lambda j, seat: rng(j["oop_range"] if j["oop"] == seat else j["ip_range"])
ask = lambda s, i: json.loads(subprocess.run(["nice", "-n", "15", CLI, "presets", i, "--set", s, "--json"], capture_output=True, text=True).stdout or "{}")
out = {}
for s, i, j in json.load(open(sys.argv[1])):
    a, b, kind = i.upper().split("-")
    t = out.setdefault(s, {"open": {}, "squeeze": {}})
    if kind == "SRP":
        t["open"].setdefault(a, part(j, a)); t.setdefault(f"{a}-{b}", {})["call"] = part(j, b)
    else: t.setdefault(f"{b}-{a}", {})["raise"] = part(j, a)
for s, t in out.items():
    for o in ("UTG", "HJ", "CO"):
        for b in ("SB", "BB"):
            # the same hands squeeze whoever goes on with it: either spot will do
            for i in (f"{b}-btn-squeeze-{o}".lower(), f"{b}-{o}-squeeze-btn".lower()):
                j = ask(s, i)
                if "oop_range" in j: t["squeeze"][f"{o}-BTN-{b}"] = part(j, b); break
            else: print("no squeeze", s, o, b, file=sys.stderr)
json.dump(out, open(sys.argv[2], "w"))
