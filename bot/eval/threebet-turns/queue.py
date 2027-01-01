#!/usr/bin/env python3
"""Solves the turns and rivers of THREEBET-TURNS-2.md, one at a time: queue.py choose|judge --out DIR --flops SOLVES --lock LOCK [--threads 5]

choose: the 40 turns whose flops have all their solves. judge: the 96 that decide; refused until rule-2.json is here, which judge.py writes from the first 40.
SOLVES: folder of POT_SOURCE-FLOP.bin (threebet-agree). A turn whose flop is not solved yet with a source waits, the next goes first; at the end it says what is lacking and stops.
LOCK: the file "lock" beside the queue.py that solves the flops. It is held while this runs, so the two never run together. --wait: wait for it, otherwise stop when it is taken.
DIR/ID.SOURCE.json.gz is a result; what is there is skipped. DIR/log.jsonl has every attempt, DIR/status.json what runs now. After two failures a job is given up. Nothing is deleted.
It holds the solve under way while a file PAUSE is in DIR or beside this program, on battery under 50%, hot, lid closed, or memory critically short. To stop: kill PID.
"""
import argparse, fcntl, json, os, re, signal, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
SOURCES = ["app", "long", "dec23", "s102", "s103", "next", "gtopen", "finer"]
MINUTES = 30
# The app's solver takes min(6, 0.6 of the cores it is told of) threads (wanted() in worker.js).
CORES = {1: 1, 2: 3, 3: 5, 4: 6, 5: 8, 6: 10}

p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
p.add_argument("set", choices=["choose", "judge"])
p.add_argument("--out", required=True)
p.add_argument("--flops", required=True)
p.add_argument("--lock", required=True)
p.add_argument("--wait", action="store_true")
p.add_argument("--threads", type=int, default=5, choices=sorted(CORES))
p.add_argument("--beat", type=float, default=5.0)
p.add_argument("--solver", default=os.path.join(HERE, "solve.mjs"), help="for the test")
p.add_argument("--dry", action="store_true", help="only say what would be done; takes no lock")
a = p.parse_args()
OUT = os.path.abspath(a.out)
LOG, STATUS = os.path.join(OUT, "log.jsonl"), os.path.join(OUT, "status.json")
child = None


def say(*x):
    print(time.strftime("%m-%d %H:%M:%S"), *x, flush=True)


def status(**x):
    with open(STATUS + ".new", "w") as f:
        json.dump({"pid": os.getpid(), "at": time.strftime("%Y-%m-%d %H:%M:%S"), **x}, f)
    os.replace(STATUS + ".new", STATUS)


def run(*cmd):
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=20).stdout
    except (OSError, subprocess.SubprocessError):
        return ""


def held():
    """Why nothing may run now, or None. As in ../threebet-agree/queue.py, but it stops at the first sign of heat."""
    if any(os.path.exists(os.path.join(d, "PAUSE")) for d in (OUT, HERE)):
        return "file PAUSE"
    b = run("pmset", "-g", "batt")
    m = re.search(r"(\d+)%", b)
    if "Battery Power" in b and m and int(m[1]) < 50:
        return f"battery at {m[1]}%"
    m = re.search(r"CPU_Speed_Limit\s*=\s*(\d+)", run("pmset", "-g", "therm"))
    if m and int(m[1]) < 100:
        return f"slowed by heat to {m[1]}%"
    m = re.search(r"(\d+)\s*$", run("notifyutil", "-g", "com.apple.system.thermalpressurelevel"))
    if m and int(m[1]) >= 1:
        return f"thermal pressure {m[1]}"
    if re.search(r'"AppleClamshellState" = Yes', run("ioreg", "-r", "-k", "AppleClamshellState", "-d", "1")):
        return "lid closed"
    if run("sysctl", "-n", "kern.memorystatus_vm_pressure_level").strip() == "4":
        return "memory short"
    return None


def signal_all(n):
    """To the whole session of the solve: nice and node are two processes."""
    try:
        os.killpg(child.pid, n)
    except OSError:
        pass


def leave(*_):
    if child:
        signal_all(signal.SIGKILL)
    say("stopped by a signal")
    os._exit(0)


def solve(id, source):
    global child
    row = {"id": id, "source": source, "threads": a.threads, "started": time.strftime("%Y-%m-%d %H:%M:%S")}
    text = os.path.join(OUT, "said.txt")
    t0, stood, since, late = time.monotonic(), 0.0, None, False
    with open(text, "w") as f:
        child = subprocess.Popen(["nice", "-n", "10", "node", a.solver, id, source, OUT, os.path.abspath(a.flops)], stdout=f, stderr=subprocess.STDOUT,
                                 env={**os.environ, "CORES": str(CORES[a.threads])}, start_new_session=True)
        status(doing=f"{id}.{source}", child=child.pid, held=None)
        look = t0
        while child.poll() is None:
            time.sleep(0.2)
            now = time.monotonic()
            if now - look < a.beat:
                continue
            look, h = now, held()
            if h and since is None:
                signal_all(signal.SIGSTOP)
                since = now
                say(f"held, {h}")
                status(doing=f"{id}.{source}", child=child.pid, held=h)
            elif not h and since is not None:
                stood += now - since
                since = None
                signal_all(signal.SIGCONT)
                say("goes on")
                status(doing=f"{id}.{source}", child=child.pid, held=None)
            if since is None and now - t0 - stood > MINUTES * 60:
                late = True
                signal_all(signal.SIGKILL)
                child.wait()
    code, child = child.returncode, None
    said = open(text).read().strip().splitlines()
    good = code == 0 and os.path.exists(os.path.join(OUT, f"{id}.{source}.json.gz"))
    row.update(wall_s=round(time.monotonic() - t0 - stood, 1), held_s=round(stood, 1), load=round(os.getloadavg()[0], 1), end="done" if good else "failed",
               **({} if good else {"why": f"more than {MINUTES} minutes" if late else (said or [f"code {code}"])[-1][-300:]}))
    with open(LOG, "a") as f:
        f.write(json.dumps(row) + "\n")
    say(f"{id}.{source}: {row['end']}, {row['wall_s']} s", (said or [""])[-1][-200:] if good else row["why"])


def main():
    with open(os.path.join(HERE, "test.json")) as f:
        spots = [x for x in json.load(f) if x["set"] == a.set]
    if a.set == "judge" and not os.path.exists(os.path.join(HERE, "rule-2.json")):
        sys.exit("rule-2.json is not there: first `choose`, then judge.py choose, then commit the rule")
    if a.set == "judge":
        with open(os.path.join(HERE, "rule-2.json")) as f:
            if json.load(f)["turn"] is None:
                sys.exit("no step was good enough for the turn: this ends here, and the 96 turns stay unsolved")
    jobs = [(x, s) for x in spots for s in SOURCES]
    if not a.dry:
        if not os.path.isfile(a.lock):
            sys.exit(f"no such lock: {a.lock}. It has to be the one of the flop queue")
        lock = open(a.lock)  # only read: the other queue's file stays as it is
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | (0 if a.wait else fcntl.LOCK_NB))
        except OSError:
            sys.exit("the flop queue is running (or another of these)")
        os.makedirs(OUT, exist_ok=True)
        signal.signal(signal.SIGHUP, signal.SIG_IGN)
        for s in (signal.SIGTERM, signal.SIGINT):
            signal.signal(s, leave)
        say(f"queue {os.getpid()} begins: {a.set}")
    have = lambda id, s: os.path.exists(os.path.join(OUT, f"{id}.{s}.json.gz"))
    while True:
        failed = {}
        if os.path.exists(LOG):
            for l in open(LOG):
                x = json.loads(l)
                if x["end"] == "failed":
                    failed[x["id"], x["source"]] = failed.get((x["id"], x["source"]), 0) + 1
        done, gave, lack, go = 0, [], set(), []
        for x, s in jobs:
            id, flop = x["id"], f"{x['pot']}_{s}-{x['flop']}.bin"
            if have(id, s):
                done += 1
            elif failed.get((id, s), 0) >= 2:
                gave.append(f"{id}.{s}")
            elif s not in ("app", "finer") and not os.path.exists(os.path.join(a.flops, flop)):
                lack.add(flop)
            elif s == "app" or have(id, "app"):
                go.append((failed.get((id, s), 0), len(go), id, s))
        state = f"{done} of {len(jobs)} done, {len(go)} can go now, {len(gave)} given up, {len(lack)} solved flops lacking"
        if a.dry or not go:
            say(state)
            if lack:
                print("lacking:", *sorted(lack))
            if gave:
                print("given up:", *gave)
            if not a.dry:
                status(doing=None, state=state, ended=True)
            return
        h = held()
        if h:
            say(f"waits, {h}")
            status(doing=None, held=h, state=state)
            while held():
                time.sleep(20)
        _, _, id, s = min(go)
        solve(id, s)


main()
