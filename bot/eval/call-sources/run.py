#!/usr/bin/env python3
"""The solves of ../CALL-SOURCES.md, one at a time: run.py PROGRAM BLUEPRINT RANGES.json OUT [--size 2.5] [--pots btn,co,hj,utg] [--threads 5] [--check]
PROGRAM: ownflops of bb-sizes (sources of preflop-exact with ../bb-sizes.patch). What is in OUT is not done again. Waits while the Mac is warm, its lid is shut, the battery is under 50% and not charging, or memory is short.
PAUSE: `touch OUT/PAUSE` stops the running solve within two seconds and frees its memory; `rm OUT/PAUSE` and it goes on with that same solve from its start. `kill PID` (or Ctrl-C) ends it, its solve too; start it again with the same words and it goes on.
--after FOLDER PREFIX PART COUNT: first waits until FOLDER has COUNT files that begin with PREFIX, have PART in them and are finished (.json.gz)."""
import argparse, json, os, pathlib, re, signal, subprocess, sys, tempfile, time
p = argparse.ArgumentParser()
for x in ("program", "blueprint", "ranges", "out"): p.add_argument(x)
p.add_argument("--size", default="2.5"); p.add_argument("--pots", default="btn,co,hj,utg"); p.add_argument("--threads", type=int, default=5)
p.add_argument("--sources", default="app,dec23,gtopen,long,s102,next,s103"); p.add_argument("--free-gb", type=float, default=5); p.add_argument("--after", nargs=4); p.add_argument("--check", action="store_true")
a = p.parse_args()
LINE = {"utg": "{} f f f f c", "hj": "f {} f f f c", "co": "f f {} f f c", "btn": "f f f {} f c"}
HERE = pathlib.Path(__file__).resolve().parent
FLOPS = json.load(open(HERE / "../../../trainer/library.json"))["flops"][:24]
R = "23456789TJQKA"
out = pathlib.Path(a.out); (out / "shares").mkdir(parents=True, exist_ok=True)
ranges = json.load(open(a.ranges))
name = lambda k: (lambda x, y: R[x] * 2 if x == y else R[x] + R[y] + "s" if x > y else R[y] + R[x] + "o")(k // 13, k % 13)
say = lambda *c: subprocess.run(c, capture_output=True, text=True).stdout
def wait():
    while True:
        heat = say("notifyutil", "-g", "com.apple.system.thermalpressurelevel").split()[-1:]
        lid = "Yes" in "".join(re.findall(r'"AppleClamshellState" = (\w+)', say("ioreg", "-r", "-k", "AppleClamshellState", "-d", "4")))
        b = say("pmset", "-g", "batt"); low = "AC Power" not in b and int((re.findall(r"(\d+)%", b) or ["100"])[0]) < 50
        v = say("vm_stat"); n = lambda w: int(re.search(w + r":\s+(\d+)", v)[1]) * int(re.search(r"page size of (\d+)", v)[1]) / 1e9
        free = n("Pages free") + n("Pages inactive") + n("Pages speculative")
        why = [w for w, x in (("warm", heat != ["0"]), ("lid shut", lid), ("battery", low), (f"{free:.1f} GB free", free < a.free_gb), ("PAUSE", (out / "PAUSE").exists())) if x]
        if not why: return
        print(time.strftime("%H:%M"), "waits:", ", ".join(why), flush=True); time.sleep(15)
child = None
def end(*_):
    if child and child.poll() is None: child.terminate(); child.wait()
    print(time.strftime("%H:%M"), "ended by signal", flush=True); os._exit(0)
signal.signal(signal.SIGTERM, end); signal.signal(signal.SIGINT, end)
def solve(cmd, env):
    """(code, what it printed, what it said), or None where PAUSE came in between"""
    global child
    with tempfile.TemporaryFile("w+") as o, tempfile.TemporaryFile("w+") as e:
        child = subprocess.Popen(cmd, env=env, stdout=o, stderr=e, text=True)
        while child.poll() is None:
            if (out / "PAUSE").exists(): child.terminate(); child.wait(); print(time.strftime("%H:%M"), "PAUSE: solve stopped", flush=True); return None
            time.sleep(1)
        o.seek(0); e.seek(0); return child.returncode, o.read(), e.read()
jobs = []
for o in a.pots.split(","):
    for s in a.sources.split(","):
        for i, w in ((0, "calls"), (1, "opens")):
            (out / "shares" / f"{o}_{s}.{w}").write_text("".join(f"{name(k)} {ranges[o + '-bb'][s][i][k]:.4f}\n" for k in range(169)))
    jobs += [(o, s, f) for f in FLOPS for s in a.sources.split(",")]
todo = [j for j in jobs if not (out / f"{a.size}_{j[0]}_{j[1]}-{j[2]}.txt").exists()]
print(len(jobs), "solves,", len(todo), "to do", flush=True)
if not a.check:
    if a.after:
        folder, start, part, n = a.after
        while sum(x.startswith(start) and part in x and x.endswith(".json.gz") for x in os.listdir(folder)) < int(n): time.sleep(30)
        print(time.strftime("%H:%M"), n, "files are there", flush=True)
    for o, s, f in todo:
        # the opener's other hands are kept too where first in is asked about: only the button
        e = dict(os.environ, HALF="1", EPS="0.0015", LEAST="0.1", EXACT="0.005", OPENS=str(out / "shares" / f"{o}_{s}.opens"), CALLS=str(out / "shares" / f"{o}_{s}.calls"), RAYON_NUM_THREADS=str(a.threads), **({} if o == "btn" else {"SEAT": "1"}))
        cmd = ["nice", "-n", "15", a.program, a.blueprint, "6", "100", LINE[o].format("r" + a.size), f]
        r = None
        while r is None: wait(); t = time.time(); r = solve(cmd, e)
        code, text, said = r
        good = re.search(r"solved to ([\d.]+)%", said)
        if code or not good or float(good[1]) > 0.5: print("FAILED", o, s, f, said[-300:], flush=True); continue
        to = out / f"{a.size}_{o}_{s}-{f}.txt"; new = to.with_suffix(".new"); new.write_text(text); new.rename(to)
        with open(out / "log.jsonl", "a") as l: l.write(json.dumps({"pot": o, "source": s, "flop": f, "seconds": round(time.time() - t), "to": float(good[1]), "gb": re.findall(r"([\d.]+) GB", said)[:1]}) + "\n")
