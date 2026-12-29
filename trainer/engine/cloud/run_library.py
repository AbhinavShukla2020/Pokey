#!/usr/bin/env python3
"""Runs the library program one flop at a time, on Linux or a Mac. Standard library only.

    run_library.py --program ./library --charts preflop.bin --charts-md5 MD5 --plan library.json --out DIR \\
        --max-core-hours 5 [--steps 1,10] [--only btn-bb,co-bb] [--flops 7h6h3h,As6d2h] [--threads 4]

Every flop is a process of its own, so its processor time and memory are its own too. Finished flops are kept: start the
same command again after a stop, a crash or a machine that was taken away, and it goes on with the next flop. A flop that was
cut off starts again from its first round.

--max-core-hours is a hard limit for everything ever done in DIR, restarts included. It is counted as threads times time while
a flop runs (never less than what it really uses) and as measured processor time once it has ended. At the limit the running
flop is killed. Time and memory limits kill it too.

DIR/flops/*.bin    the flops, as the app reads them
DIR/record.jsonl   one line for each attempt: how it ended, seconds, processor seconds, peak memory, rounds, distance
DIR/running.json   the attempt under way
DIR/stop           make this file to stop; take it away to go on

The program needs the option --flops, which `package.py` in this folder adds to older sources.
"""
import argparse, fcntl, hashlib, json, os, platform, re, resource, signal, subprocess, sys, time

p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
p.add_argument("--program", required=True)
p.add_argument("--charts", required=True)
p.add_argument("--charts-md5", required=True)
p.add_argument("--plan", required=True)
p.add_argument("--out", required=True)
p.add_argument("--max-core-hours", type=float, required=True)
p.add_argument("--steps", default="")
p.add_argument("--only", default="", help="matchups")
p.add_argument("--flops", default="")
p.add_argument("--threads", type=int, default=4)
p.add_argument("--target", type=float, help="share of the pot; the program's own if left out")
p.add_argument("--max-gb", type=float, default=6.0, help="given to the program. It decides between 32 and 16 bits: keep it the same to compare two machines")
p.add_argument("--more", default="", help="further options for the program, as one text: --menu three --turn-target 0.002")
p.add_argument("--kill-gb", type=float, default=7.5, help="a flop whose process holds more is killed (Linux only)")
p.add_argument("--max-minutes", type=float, default=60.0, help="for one flop")
p.add_argument("--tries", type=int, default=2, help="for a flop that was cut off or crashed")
p.add_argument("--beat", type=float, default=5.0, help=argparse.SUPPRESS)
a = p.parse_args()


def digest(path, how):
    h = hashlib.new(how)
    with open(path, "rb") as f:
        while b := f.read(1 << 20):
            h.update(b)
    return h.hexdigest()


def processor():
    """Name and the vector instructions that matter, so that machines can be compared."""
    name, flags = platform.processor() or platform.machine(), []
    try:
        with open("/proc/cpuinfo") as f:
            for l in f:
                k, _, v = l.partition(":")
                if k.strip() == "model name":
                    name = v.strip()
                if k.strip() in ("flags", "Features"):
                    flags = sorted(x for x in v.split() if x.startswith("avx") or x in ("fma", "bmi2", "asimd", "sve"))
                    break
    except OSError:
        pass
    return name, flags


def memory(pid):
    """Resident bytes now, or 0 where the system does not say it in this way."""
    try:
        with open(f"/proc/{pid}/statm") as f:
            return int(f.read().split()[1]) * os.sysconf("SC_PAGE_SIZE")
    except (OSError, ValueError, IndexError):
        return 0


out = os.path.abspath(a.out)
flopdir, record, running, halt = (os.path.join(out, x) for x in ("flops", "record.jsonl", "running.json", "stop"))
os.makedirs(flopdir, exist_ok=True)
lock = open(os.path.join(out, "lock"), "w")
try:
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
except OSError:
    sys.exit("another runner works in this folder")
if digest(a.charts, "md5") != a.charts_md5:
    sys.exit("the charts are not the file named by --charts-md5")
program = os.path.abspath(a.program)
cpu, flags = processor()
same = {"program": digest(program, "sha256")[:16], "charts": a.charts_md5, "threads": a.threads, "cpu": cpu, "vector": flags, "system": platform.system() + " " + platform.machine()}


def write(row):
    with open(record, "a") as f:
        f.write(json.dumps(row) + "\n")
        f.flush()
        os.fsync(f.fileno())


def rows():
    got = []
    if os.path.exists(record):
        with open(record) as f:
            for l in f:
                try:
                    got.append(json.loads(l))
                except ValueError:
                    print("a line of the record is cut off and is not counted", flush=True)
    return got


def replace(path, data):
    with open(path + ".new", "w") as f:
        json.dump(data, f)
    os.replace(path + ".new", path)


# The attempt that was under way when the machine went counts with all the time it was seen to run, and one beat more.
if os.path.exists(running):
    with open(running) as f:
        x = json.load(f)
    if not any(r["key"] == x["key"] for r in rows()):
        write({**x, "end": "cut off", "cpu_s": round((x["wall_s"] + a.beat) * x["threads"], 1)})
    os.remove(running)
done = rows()
used = sum(r["cpu_s"] for r in done)
limit = a.max_core_hours * 3600

with open(a.plan) as f:
    plan = json.load(f)
pick = lambda s: set(filter(None, s.split(",")))
steps, only, some = pick(a.steps), pick(a.only), pick(a.flops)
jobs, seen = [], set()
for i, st in enumerate(plan["steps"], 1):
    if not steps or str(i) in steps:
        for flop in plan["flops"][: st["flops"]]:
            for m in st["matches"]:
                if (not only or m in only) and (not some or flop in some) and (m, flop) not in seen:
                    seen.add((m, flop))
                    jobs.append((i, m, flop))

stop = {"why": None}
for s in (signal.SIGTERM, signal.SIGINT):
    signal.signal(s, lambda n, _: stop.update(why=f"signal {n}"))
stopped = lambda: stop["why"] or ("stop file" if os.path.exists(halt) else None)


def solve(step, match, flop, tried):
    """One attempt. Gives its row for the record."""
    global used
    name = f"{match}-{flop}"
    log = os.path.join(out, "last.log")
    cmd = [program, os.path.abspath(a.charts), flopdir, "--steps", str(step), "--only", match, "--flops", flop, "--max-gb", str(a.max_gb), "--cap", str(a.max_minutes)]
    if a.target:
        cmd += ["--target", str(a.target)]
    cmd += a.more.split()
    row = {**same, "key": f"{name}#{tried}", "flop": name, "started": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "wall_s": 0.0}
    left = limit - used
    # Held by the system: even without this runner the flop cannot use more processor time than what is left.
    hold = lambda: resource.setrlimit(resource.RLIMIT_CPU, (max(1, int(left) + 1),) * 2)
    replace(running, row)
    t0, why, peak = time.monotonic(), None, 0
    with open(log, "w") as f:
        child = subprocess.Popen(cmd, stdout=f, stderr=subprocess.STDOUT, env={**os.environ, "RAYON_NUM_THREADS": str(a.threads)}, preexec_fn=hold)
        beat = t0
        while True:
            pid, status, use = os.wait4(child.pid, os.WNOHANG)
            if pid:
                break
            now = time.monotonic()
            took = now - t0
            peak = max(peak, memory(child.pid))
            if now - beat >= a.beat:
                beat = now
                row["wall_s"] = round(took, 1)
                replace(running, row)
            why = stopped() or ("budget" if took * a.threads >= left else "too long" if took > a.max_minutes * 60 else "memory" if peak > a.kill_gb * 1e9 else None)
            if why:
                child.kill()
                _, status, use = os.wait4(child.pid, 0)
                break
            time.sleep(min(0.25, a.beat))
    child.returncode = os.waitstatus_to_exitcode(status)
    with open(log) as f:
        text = f.read()
    says = " | ".join(l.strip() for l in text.splitlines() if f"{match} {flop}:" in l or "FAILED" in l or "panicked" in l)[-400:]
    file = os.path.join(flopdir, name + ".bin")
    # The program writes a flop under another name first, so a file with this name is whole.
    if why:
        end = why
    elif child.returncode == 0 and "FAILED" not in text and os.path.exists(file):
        end = "done"
    elif "FAILED" in text:
        end = "refused"
    elif re.search(r"^0 flops in the plan", text, re.M):
        end = "not in the plan"
    else:
        end = f"crashed, code {child.returncode}"
    row.update(end=end, wall_s=round(time.monotonic() - t0, 2), cpu_s=round(use.ru_utime + use.ru_stime, 2), peak_gb=round(use.ru_maxrss * (1 if sys.platform == "darwin" else 1024) / 1e9, 3), says=says)
    if m := re.search(r"([\d.]+) GB(?: at (\d+) bits)?, (\d+) rounds, within ([\d.]+)% of the pot", says):
        row.update(tables_gb=float(m[1]), bits=int(m[2] or 32), rounds=int(m[3]), percent_of_pot=float(m[4]))
    if end == "done":
        row.update(sha256=digest(file, "sha256"), kb=round(os.path.getsize(file) / 1e3, 1))
    write(row)
    os.remove(running)
    used += row["cpu_s"]
    return row


why = None
for k, (step, match, flop) in enumerate(jobs, 1):
    name = f"{match}-{flop}"
    file = os.path.join(flopdir, name + ".bin")
    mine = [r for r in done if r["flop"] == name]
    now = [r for r in mine if r.get("program") == same["program"] and r["charts"] == same["charts"]]
    whole = any(r["end"] == "done" and os.path.exists(file) and digest(file, "sha256") == r["sha256"] for r in now)
    # A stop that was asked for, or the budget, is not the flop's fault and does not count as a try.
    bad = [r for r in now if r["end"] in ("cut off", "too long", "memory") or r["end"].startswith("crashed")]
    if whole or any(r["end"] in ("refused", "not in the plan") for r in now) or len(bad) >= a.tries:
        continue
    why = stopped() or ("budget" if used >= limit else None)
    if why:
        break
    r = solve(step, match, flop, len(mine) + 1)
    done.append(r)
    print(f"{k}/{len(jobs)} {name}: {r['end']}, {r['wall_s']} s, {r['cpu_s']} s of processor, {r['peak_gb']} GB; {used / 3600:.4f} of {a.max_core_hours} core-hours. {r['says']}", flush=True)
    if r["end"] in ("budget", "stop file") or r["end"].startswith("signal"):
        why = r["end"]
        break
last = {r["flop"]: r["end"] for r in done}
count = {e: list(last.values()).count(e) for e in sorted(set(last.values()))}
print(f"{'stopped: ' + why if why else 'finished'}. {count}, {used / 3600:.4f} core-hours", flush=True)
sys.exit(3 if why else 1 if set(last.values()) - {"done", "not in the plan"} else 0)
