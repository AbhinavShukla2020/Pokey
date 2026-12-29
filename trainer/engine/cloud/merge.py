#!/usr/bin/env python3
"""Puts the flops of the Mac and of the cloud together in a new folder, if every one of them is what it should be. Changes neither.

    merge.py PACK LOCAL_PROGRAM MAC_FLOPS CLOUD_FLOPS NEW_FOLDER [--part]     --part: for a check while flops are still missing"""
import gzip, hashlib, json, pathlib, re, shutil, struct, subprocess, sys

part = "--part" in sys.argv
pack, program, mac, cloud, new = [pathlib.Path(x).resolve() for x in sys.argv[1:] if x != "--part"]
if new.exists() and any(new.iterdir()):
    sys.exit(f"{new} is not empty")
md5 = json.loads((pack / "about.json").read_text())["charts_md5"]
plan = json.loads((pack / "source/trainer/library.json").read_text())
STEPS, LEFT_OUT, TARGET = [1, 10, 5, 4, 3, 7, 11, 12, 9, 8], {"limper-bb", "limp-bb"}, 0.001
wrong, take, same = [], {}, {}
for where, d in (("Mac", mac), ("cloud", cloud)):
    for f in sorted(d.glob("*.bin")):
        b = gzip.decompress(f.read_bytes())  # also checks the sum of the file
        n = struct.unpack("<I", b[:4])[0]
        h = json.loads(b[4 : 4 + n])
        size = sum(3 * len(x["acts"]) * len(h["hands"][x["p"]]) for x in h["nodes"])
        bad = [w for w, ok in {
            "name": h["id"] == f.stem == f"{h['match']}-{h['board']}",
            "charts": h["charts"] == md5,
            "asked to be exact to 0.1% or better": 0 < h["target"] <= TARGET + 1e-9,
            "exact to 0.1%": 0 <= h["exploit"] <= TARGET * 1.0001,
            "turns": not h["turns"] or 0 <= h["turn_exploit"] <= 0.0035,
            "values": h["values"] == "best",
            "length": size == len(b) - 4 - n,
        }.items() if not ok]
        # All flops of one pot are the same pot with the same bets.
        pot = json.dumps([h[k] for k in ("line", "seats", "pot", "stack", "betting")])
        if same.setdefault(h["match"], pot) != pot:
            bad.append("another pot than the other flops")
        wrong += [f"{where} {f.name}: {x}" for x in bad]
        if f.name in take:
            print(f"{f.name}: from both; the Mac's is taken")
        else:
            take[f.name] = (f, where, h["bits"])
new.mkdir(parents=True, exist_ok=True)
for f, _, _ in take.values():
    shutil.copy2(f, new / f.name)
# The program itself says which flops it would still solve: it compares hands, weights, line, pot, bets, charts and exactness.
said = subprocess.run([program, pack / "preflop.bin", new, "--plan"], capture_output=True, text=True, check=True).stdout
known = set(re.findall(r"^(\S+) .*\d\.\d +\d+$", said.split("matchup", 1)[1], re.M)) - LEFT_OUT
due = {f"{m}-{flop}.bin" for s in STEPS for m in plan["steps"][s - 1]["matches"] if m in known for flop in plan["flops"][: plan["steps"][s - 1]["flops"]]}
missing, extra = due - set(take), set(take) - due
solved = int(re.search(r"^\d+ flops in the plan, (\d+) solved", said, re.M)[1])
if solved != len(set(take) & due):
    wrong.append(f"the program accepts {solved} of {len(set(take) & due)}")
if extra:
    wrong.append(f"not in the plan: {sorted(extra)[:5]}")
if missing and not part:
    wrong.append(f"{len(missing)} missing: {sorted(missing)[:5]} ..")
count = {w: sum(1 for x in take.values() if x[1] == w) for w in ("Mac", "cloud")}
sums = hashlib.sha256("".join(f"{n} {hashlib.sha256((new / n).read_bytes()).hexdigest()}\n" for n in sorted(take)).encode()).hexdigest()
print(f"{len(take)} of {len(due)} flops ({count}), {sum(x[2] == 16 for x in take.values())} with 16 bits, {sum(f.stat().st_size for f in new.iterdir()) / 1e6:.1f} MB, sum {sums[:16]}")
print("\n".join(["NOT good:"] + wrong) if wrong else "every file is good" + (f"; {len(missing)} still missing" if missing else ""))
sys.exit(1 if wrong else 0)
