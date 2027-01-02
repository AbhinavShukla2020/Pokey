#!/usr/bin/env python3
"""TSolver's charts for nine seats, for ../TSOLVER-TABLES.md, asked of its own command line one at a time: tables-spots.py OUT.json     Form as in spots.py, with the nine seats' own names."""
import json, subprocess, sys
CLI = "/Applications/TSolver.app/Contents/MacOS/tslove-cli"
SEATS = ["UTG", "UTG1", "UTG2", "LJ", "HJ", "CO", "BTN", "SB", "BB"]
def rng(t): return {h: float(w or 1) for h, _, w in (p.partition(":") for p in t.split(","))}
part = lambda j, seat: rng(j["oop_range"] if j["oop"] == seat else j["ip_range"])
def ask(*a):
    r = subprocess.run(["nice", "-n", "15", CLI, "presets", *a, "--json"], capture_output=True, text=True)
    return json.loads(r.stdout or "{}")
out = {}
for s in ("9max-100bb-a0-nl500", "9max-100bb-a0"):
    t = out[s] = {"open": {}, "squeeze": {}}; have = {p["id"] for p in ask("--set", s)["spots"]}
    for i, o in enumerate(SEATS[1:7], 1):
        for b in SEATS[i + 1:]:
            r = t[f"{o}-{b}"] = {}; a, c = f"{o}-{b}-srp".lower(), f"{b}-{o}-3bet".lower()
            if a in have: j = ask(a, "--set", s); r["call"] = part(j, b); t["open"].setdefault(o, part(j, o))
            if c in have: r["raise"] = part(ask(c, "--set", s), b)
            else: r["raise"] = {}; print("no 3-bet", s, o, b, file=sys.stderr)
        for b in ("SB", "BB") if o != "BTN" else ():
            k = next((k for k in (f"{b}-btn-squeeze-{o}".lower(), f"{b}-{o}-squeeze-btn".lower()) if k in have), None)
            if k: t["squeeze"][f"{o}-BTN-{b}"] = part(ask(k, "--set", s), b)
            else: print("no squeeze", s, o, b, file=sys.stderr)
json.dump(out, open(sys.argv[1], "w"))
