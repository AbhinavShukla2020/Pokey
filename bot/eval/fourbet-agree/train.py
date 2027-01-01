#!/usr/bin/env python3
"""The three trainings of FOURBET-AGREE.md, one after the other: train.py PROGRAM_FOLDER CHARTS. PROGRAM_FOLDER: bot/ of 91bc2f6, with data/cache/buckets-v1.bin. What CHARTS has with a .done beside it is not trained again.
2 threads, lowest priority, held while it is hot, the lid closed, on battery or memory short; over 3 GB it is ended and nothing is kept of it."""
import os, re, signal, subprocess, sys, time
program, charts = (os.path.abspath(x) for x in sys.argv[1:3])
RUNS = [("long", 101, 34, 187.0), ("s102", 102, 24, None), ("s103", 103, 24, None)]


def run(*c):
    try:
        return subprocess.run(c, capture_output=True, text=True, timeout=20).stdout
    except (OSError, subprocess.SubprocessError):
        return ""


def held():
    level = lambda s: int((re.search(r"(\d+)\s*$", s) or [0, 0])[1])
    if level(run("notifyutil", "-g", "com.apple.system.thermalpressurelevel")) >= 1: return "heat"
    if level(run("sysctl", "-n", "kern.memorystatus_vm_pressure_level")) >= 2: return "memory"
    if "Battery Power" in run("pmset", "-g", "batt"): return "battery"
    if '"AppleClamshellState" = Yes' in run("ioreg", "-r", "-k", "AppleClamshellState", "-d", "1"): return "lid closed"


say = lambda *x: print(time.strftime("%m-%d %H:%M:%S"), *x, flush=True)
child = None
def leave(*_):
    if child and child.poll() is None: child.kill()
    say("stopped by a signal"); os._exit(1)
signal.signal(signal.SIGTERM, leave)
signal.signal(signal.SIGINT, leave)
for name, seed, minutes, deals in RUNS:
    out, log = os.path.join(charts, name + ".bin"), os.path.join(charts, name + ".log")
    if os.path.exists(out + ".done"): continue
    say(name, "begins")
    with open(log, "w") as f:
        child = subprocess.Popen(["nice", "-n", "19", os.path.join(program, "pokey-bot"), "train", "--minutes", str(minutes), "--seed", str(seed), "--out", out], cwd=program, stdout=f, stderr=subprocess.STDOUT, env={**os.environ, "T": "2", "RAYON_NUM_THREADS": "2"})
    since, stood, most, ended = None, 0.0, 0, ""
    while child.poll() is None:
        time.sleep(2)
        h = held()
        if h and since is None:
            child.send_signal(signal.SIGSTOP); since = time.time(); say("held,", h)
        elif not h and since is not None:
            child.send_signal(signal.SIGCONT); stood += time.time() - since; since = None; say("goes on")
        most = max(most, int(run("ps", "-o", "rss=", "-p", str(child.pid)).strip() or 0))
        if most > 3e6:
            child.kill(); say(name, "over 3 GB: ended, nothing kept"); sys.exit(1)
        if deals and since is None:
            saves = [x for x in re.findall(r"epoch (\d+) deals ([\d.]+)M", open(log).read()) if int(x[0]) % 40 == 0 and float(x[1]) >= deals]
            if saves and os.path.exists(out) and time.time() - os.path.getmtime(log) > 6 and os.path.getmtime(out) >= os.path.getmtime(log) - 1 and time.time() - os.path.getmtime(out) > 3:
                child.kill(); child.wait(); ended = f"at the save of round {saves[-1][0]}"
    if not ended and child.returncode:
        say(name, "failed, code", child.returncode); sys.exit(1)
    last = open(log).read().strip().splitlines()[-1]
    say(name, "done", ended or "at its end", f"| held {stood:.0f} s | {most / 1e6:.1f} GB |", last)
    open(out + ".done", "w").write(f"seed {seed}, --minutes {minutes}, {ended or 'whole'}, held {stood:.0f} s, {last}\n")
say("all done")
