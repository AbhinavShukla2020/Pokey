#!/usr/bin/env python3
"""../fourbet-agree/queue.py with 16-bit tables and more room, for BLIND-CALLS-PLAN.md. Solves flops with several starting ranges, one at a time: queue.py LIST.json --stored FLOPS --lock FILE [--out DIR] [--threads 5] [--target 0.002] [--check]

That of the 3-bet pots (../threebet-agree/queue.py) with four changes:
- A flop the app has not stored is solved with the app's own ranges first, source "app", to --app-target (0.1%, as stored flops are). It has to have the tree of a stored flop of that pot, the board aside. Its other
  sources wait for it and are compared with it.
- --lock: the lock of the 3-bet queue, only ever opened for reading. While that queue runs, this one does not start, and the other way round.
- --check solves nothing and takes no lock: it says what each row would do and ends with 1 if one cannot run.
- The stored flops (--stored, trainer/web/data/flops) and the program (--program) are named, not built in.


LIST.json: [[pot, flop, source], ...], in the order of solving; read again before every flop, so it may grow. Ranges: ../ranges.json.
A row whose ranges are not there yet waits, the next ones go first. Results: DIR/POT_SOURCE-FLOP.bin, moved there only when whole and checked; what is there is skipped.
DIR/log.jsonl has a line for every attempt, what it prints is for reading, DIR/status.json says what runs now. A flop that failed twice is given up (take its lines out of log.jsonl to try again).
It waits, and holds the solve under way, while a file PAUSE is in DIR or beside this program, on battery under 50%, hot, lid closed, or memory critically short. To stop: kill PID (the flop under way is lost).
"""
import argparse, fcntl, gzip, json, os, re, signal, struct, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
CHARTS = os.path.join(HERE, "preflop.bin")
SMALL = 0.002  # as in pot-trust/pick.py
SAME = ["line", "seats", "pot", "stack", "board", "betting", "menu", "values", "bits"]

p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
p.add_argument("list")
p.add_argument("--out", default=os.path.join(HERE, "..", "solves"))
p.add_argument("--threads", type=int, default=5)
p.add_argument("--target", type=float, default=0.002)
p.add_argument("--app-target", type=float, default=0.001)
p.add_argument("--stored", required=True)
p.add_argument("--lock", required=True)
p.add_argument("--program", default=os.path.join(HERE, "library"))
p.add_argument("--check", action="store_true")
p.add_argument("--max-gb", type=float, default=14.0)  # by the count for all boards; what is held is 0.3 to 0.62 of it on the flops of the plan
p.add_argument("--wide-gb", type=float, default=0.0)  # 32-bit tables up to this size: none, they would take twice the memory
p.add_argument("--minutes", type=float, default=240)
p.add_argument("--beat", type=float, default=5.0)
a = p.parse_args()
MINUTES = a.minutes  # of solving, for one flop
OUT = os.path.abspath(a.out)
WORK = os.path.join(OUT, "work")
if not a.check:
    os.makedirs(WORK, exist_ok=True)
LOG, STATUS = os.path.join(OUT, "log.jsonl"), os.path.join(OUT, "status.json")
child = None


def say(*x):
    print(time.strftime("%m-%d %H:%M:%S"), *x, flush=True)


def load(path):
    try:
        with open(path) as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def put(path, data):
    with open(path + ".new", "w") as f:
        json.dump(data, f)
    os.replace(path + ".new", path)


def status(**x):
    put(STATUS, {"pid": os.getpid(), "at": time.strftime("%Y-%m-%d %H:%M:%S"), **x})


def run(*cmd):
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=20).stdout
    except (OSError, subprocess.SubprocessError):
        return ""


def held():
    """Why nothing may run now, or None."""
    if any(os.path.exists(os.path.join(d, "PAUSE")) for d in (OUT, HERE)):
        return "file PAUSE"
    b = run("pmset", "-g", "batt")
    m = re.search(r"(\d+)%", b)
    if "Battery Power" in b and m and int(m[1]) < 50:
        return f"battery at {m[1]}%"
    t = run("pmset", "-g", "therm")
    m = re.search(r"CPU_Speed_Limit\s*=\s*(\d+)", t)
    if m and int(m[1]) < 100:
        return f"slowed by heat to {m[1]}%"
    m = re.search(r"(?:thermal|performance) warning level\D*(\d+)", t, re.I)
    if m and int(m[1]) > 0:
        return f"heat warning {m[1]}"
    # pmset often stays silent on Apple silicon: the system's own level, 0 none, 1 moderate, 2 heavy and up.
    m = re.search(r"(\d+)\s*$", run("notifyutil", "-g", "com.apple.system.thermalpressurelevel"))
    if m and int(m[1]) >= 2:
        return f"thermal pressure {m[1]}"
    if re.search(r'"AppleClamshellState" = Yes', run("ioreg", "-r", "-k", "AppleClamshellState", "-d", "1")):
        return "lid closed"
    if run("sysctl", "-n", "kern.memorystatus_vm_pressure_level").strip() == "4":
        return "memory short"
    return None


def head(path):
    with gzip.open(path) as f:
        n = struct.unpack("<I", f.read(4))[0]
        h = json.loads(f.read(n))
        f.read()  # to the end, so that the checksum is looked at
    return h


def ranges(pot, source):
    """The two ranges to solve with, or None: the source's, hands it lacks and the app has at SMALL."""
    new = load(os.path.join(HERE, "..", "ranges.json"))
    r = new[pot].get(source)
    if not r:
        return None
    assert len(r) == 2 and all(len(x) == 169 and all(0 <= y <= 1.0001 for y in x) for x in r), f"{pot} {source}: no two ranges of 169"
    return [[round(max(b, SMALL) if c > 0 else b, 4) for c, b in zip(new[pot]["app"][i], r[i])] for i in (0, 1)]


def first(pot, flop, source):
    """What a solve has to be like: (head, the fields to compare), or None while the app's own solve of a flop that is not stored is still to come."""
    f = os.path.join(a.stored, f"{pot}-{flop}.bin")
    if os.path.exists(f):
        assert source != "app", f"{pot}-{flop} is stored, the app has its solve"
        return head(f), SAME
    if source == "app":
        like = (head(os.path.join(a.stored, x)) for x in sorted(os.listdir(a.stored)) if x.startswith(pot + "-"))
        h = next(h for h in like if h.get("menu") == "three")
        return {**h, "board": flop}, SAME
    f = os.path.join(OUT, f"{pot}_app-{flop}.bin")
    return (head(f), SAME) if os.path.exists(f) else None


def attempts():
    got = {}
    if os.path.exists(LOG):
        for l in open(LOG):
            try:
                x = json.loads(l)
            except ValueError:
                continue
            if x["end"] == "failed":
                got[x["id"]] = got.get(x["id"], 0) + 1
    return got


def solve(pot, flop, source, mix, *_):
    global child
    name = f"{pot}_{source}"
    id = f"{name}-{flop}"
    stored, same = first(pot, flop, source)
    target = a.app_target if source == "app" else a.target
    plan = {"matches": {name: {"players": 6, "line": " ".join(stored["line"]), "ranges": mix}}, "flops": [flop],
            "steps": [{"flops": 1, "matches": [name], "what": "again"}], "turns": {"flops": 0, "matches": []}}
    for f in os.listdir(WORK):
        os.remove(os.path.join(WORK, f))
    put(os.path.join(WORK, "plan.json"), plan)
    text = os.path.join(WORK, "said.txt")
    cmd = ["nice", "-n", "10", a.program, CHARTS, WORK, "--list", os.path.join(WORK, "plan.json"), "--only", name, "--flops", flop, "--menu", stored["menu"],
           "--target", str(target), "--turn-target", "0.002", "--wide-gb", str(a.wide_gb), "--max-gb", str(a.max_gb), "--cap", "100000"]
    row = {"id": id, "pot": pot, "flop": flop, "source": source, "threads": a.threads, "target": target, "started": time.strftime("%Y-%m-%d %H:%M:%S")}
    t0 = time.monotonic()
    stood, since, why, kill = 0.0, None, None, None
    with open(text, "w") as f:
        child = subprocess.Popen(cmd, stdout=f, stderr=subprocess.STDOUT, env={**os.environ, "RAYON_NUM_THREADS": str(a.threads)}, start_new_session=True)
        status(doing=id, child=child.pid, since=row["started"], held=None)
        look = t0
        while True:
            pid, code, use = os.wait4(child.pid, os.WNOHANG)
            if pid:
                break
            time.sleep(0.2)
            now = time.monotonic()
            if now - look < a.beat:
                continue
            look, h = now, held()
            if h and since is None:
                os.kill(child.pid, signal.SIGSTOP)
                since, why = now, h
                say(f"held, {h}")
                status(doing=id, child=child.pid, since=row["started"], held=h)
            elif not h and since is not None:
                stood += now - since
                since = None
                os.kill(child.pid, signal.SIGCONT)
                say("goes on")
                status(doing=id, child=child.pid, since=row["started"], held=None)
            if since is None and now - t0 - stood > MINUTES * 60:
                kill = f"more than {MINUTES} minutes"
                os.kill(child.pid, signal.SIGKILL)
                _, code, use = os.wait4(child.pid, 0)
                break
    child.returncode, child = os.waitstatus_to_exitcode(code), None
    said = open(text).read()
    row.update(wall_s=round(time.monotonic() - t0 - stood, 1), held_s=round(stood, 1), cpu_s=round(use.ru_utime + use.ru_stime, 1), peak_gb=round(use.ru_maxrss / 1e9, 2), load=round(os.getloadavg()[0], 1))
    file, bad = os.path.join(WORK, id + ".bin"), kill
    if not bad and not os.path.exists(file):
        bad = f"no file, code {os.waitstatus_to_exitcode(code)}: " + " | ".join(said.splitlines()[-3:])[-300:]
    if not bad:
        try:
            h = head(file)
            other = [k for k in same if h.get(k) != stored.get(k)]
            row.update(rounds=h["iters"], exploit=round(h["exploit"], 5), bits=h["bits"])
            if [k for k in other if k != "bits"]:
                bad = f"not the stored tree: {other}"
            elif h["exploit"] > target * 1.001:
                bad = f"only within {h['exploit']:.4f}"
        except Exception as e:
            bad = f"file not whole: {e}"
    if bad:
        row.update(end="failed", why=bad)
        say(f"FAILED {id}: {bad}")
    else:
        put(os.path.join(OUT, id + ".ranges.json"), mix)
        os.replace(file, os.path.join(OUT, id + ".bin"))
        row["end"] = "done"
        say(f"{id}: {row['wall_s']} s, {row['cpu_s']} s of processor, {row['peak_gb']} GB, {row['rounds']} rounds, {row['exploit']:.3%}")
    with open(LOG, "a") as f:
        f.write(json.dumps(row) + "\n")


def leave(n, _):
    if child:
        for s in (signal.SIGKILL, signal.SIGCONT):
            try:
                os.kill(child.pid, s)
            except OSError:
                pass
    say("stopped by a signal")
    os._exit(0)


def check():
    """Everything that can be wrong before a solve: names, ranges, trees, a row twice."""
    bad, seen, missing, go = [], set(), {}, 0
    here = sorted(os.listdir(a.stored))
    for f in (a.program, CHARTS, a.lock):
        if not os.path.exists(f):
            bad.append(f"not there: {f}")
    rows = load(a.list) or []
    for pot, flop, source in rows:
        id = f"{pot}_{source}-{flop}"
        if id in seen or not re.fullmatch(r"([2-9TJQKA][cdhs]){3}", flop) or len(set(re.findall("..", flop))) != 3:
            bad.append(f"{id}: twice, or no flop")
        seen.add(id)
        stored = f"{pot}-{flop}.bin" in here
        try:
            x = first(pot, flop, "app" if not stored else source)
            if x[0].get("menu") != "three":
                bad.append(f"{id}: stored with other bets")
            if not stored and source != "app" and f"{pot}_app-{flop}" not in seen:
                bad.append(f"{id}: comes before the app's own solve")
            mix = ranges(pot, source)
            if mix:
                go += 1
            else:
                missing[source] = missing.get(source, 0) + 1
        except Exception as e:
            bad.append(f"{id}: {e!r}")
    print(f"{len(rows)} rows, {go} can be solved, no ranges yet: {missing or 'none'}")
    print("\n".join(bad) or "no faults")
    sys.exit(1 if bad or missing or not rows else 0)


def main():
    if a.check:
        return check()
    try:
        lock = open(a.lock)  # one queue for all folders: 5 threads in all
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        sys.exit("another queue is running")
    signal.signal(signal.SIGHUP, signal.SIG_IGN)  # a closed terminal does not end it
    for s in (signal.SIGTERM, signal.SIGINT):
        signal.signal(s, leave)
    old = (load(STATUS) or {}).get("child")
    if old and WORK in run("ps", "-o", "command=", "-p", str(old)):  # left behind by a queue that was killed hard
        os.kill(old, signal.SIGKILL)
    say(f"queue {os.getpid()} begins: {a.list}")
    last = None
    while True:
        rows = load(a.list)
        if rows is None:
            say("the list cannot be read, again in a minute")
            time.sleep(60)
            continue
        failed, go, wait, done, gave = attempts(), None, [], 0, []
        for pot, flop, source in rows:
            id = f"{pot}_{source}-{flop}"
            try:
                mix = ranges(pot, source)
            except Exception as e:
                say(f"ranges of {pot} {source} cannot be used: {e!r}")
                mix = None
            if os.path.exists(os.path.join(OUT, id + ".bin")):
                was = load(os.path.join(OUT, id + ".ranges.json"))
                if mix and was and max(abs(x - y) for i in (0, 1) for x, y in zip(was[i], mix[i])) > 0.005:
                    say(f"{id} was solved with other ranges than there are now: moved to stale/ and solved again")
                    os.makedirs(os.path.join(OUT, "stale"), exist_ok=True)
                    for e in (".bin", ".ranges.json"):
                        os.replace(os.path.join(OUT, id + e), os.path.join(OUT, "stale", id + e))
                else:
                    done += 1
                    continue
            if failed.get(id, 0) >= 2 or failed.get(f"{pot}_app-{flop}", 0) >= 2:
                gave.append(id)
            elif not mix:
                wait.append(source)
            elif not os.path.exists(os.path.join(a.stored, f"{pot}-{flop}.bin")) and source != "app" and not os.path.exists(os.path.join(OUT, f"{pot}_app-{flop}.bin")):
                wait.append("app's solve")
            elif not go or failed.get(id, 0) < go[4]:  # a second try comes after everything that had none
                go = (pot, flop, source, mix, failed.get(id, 0))
        state = f"{done} of {len(rows)} done, {len(gave)} given up, {len(wait)} wait for ranges ({', '.join(sorted(set(wait)))})"
        if state != last:
            say(state)
            last = state
        if not go:
            if not wait:
                status(doing=None, state=state, ended=True)
                say("all done" if not gave else f"ended; given up: {gave}")
                return
            status(doing=None, state=state)
            time.sleep(60)
            continue
        h = held()
        if h:
            status(doing=None, held=h, state=state)
            say(f"waits, {h}")
            while held():
                time.sleep(20)
            continue
        solve(*go)


main()
