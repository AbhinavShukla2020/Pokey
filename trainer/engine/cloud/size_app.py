#!/usr/bin/env python3
"""Eight stored flops with four bet sizes on Modal, for the test of size marks. The plan and its limits: bot/eval/SIZE-FLOP.md, part 3. Made from btn_app.py.

    python size_app.py PACK build OUT --go                    compiles the program of package.py (once; the Volume keeps it)
    python size_app.py PACK solve OUT LIST --limit 20 [--go]  solves the flops of LIST: a file with lines "btn-bb-Qs7s2s g44c8 5400": flop, machine, seconds it may take

Without --go nothing starts: the plan and what it should cost are printed. The same line goes on after a stop: what is in OUT/flops is not solved again, calls
that are under way are picked up by their number (OUT/calls.jsonl). A file OUT/stop lets nothing new be sent.

Where the money stops, each by itself: (1) a container does not begin if everything spent in OUT, everything under way at the most it can still cost and itself at the most
it can cost are above --limit together. (2) Each has a hard time limit and may start STARTS times. (3) While this program runs it reads the account's own figures every
two minutes and stops the app if anything is billed, the account passes ACCOUNT or this app and its Volume pass CAP.
Progress is on the machine's own disk alone: a machine that is taken away costs its flop once more. The Volume holds the program and results of some 100 kB.
"""
import asyncio, hashlib, json, os, pathlib, re, subprocess, sys, time

import modal

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import guard, price

LOCAL = modal.is_local()
if LOCAL and __name__ != "__main__":
    raise SystemExit("start this with `python size_app.py`")
PACK = pathlib.Path(sys.argv[1]).resolve() if LOCAL and len(sys.argv) > 1 else pathlib.Path("/none")
NAME = "size-flop"
POTS = {"btn-bb": "f f f R f c", "co-bb": "f f R f f c", "hj-bb": "f R f f f c", "utg-bb": "R f f f f c", "btn-bb4": "f f f R f R R c"}
MENU = "four"
CAP, ACCOUNT, SINCE = 6.0, 200.0, "2026-12-30"
RUST, STARTS, STARTUP, SECONDS = "1.100.1", 2, 120, 10800
# GiB and cores: how many at once. With 8 cores where nothing else is said; the others are for one comparison.
KINDS = {"g4c4": 1, "g16c8": 4, "g20c8": 4, "g24c8": 4, "g28c8": 4, "g32c8": 4, "g36c8": 4, "g44c8": 4, "g52c8": 2}
parts = lambda k: tuple(int(x) for x in re.fullmatch(r"g(\d+)c(\d+)", k).groups())
rate = lambda k: parts(k)[1] * guard.CORE_HOUR + parts(k)[0] * guard.GIB_HOUR
STORE, KIT, TMP = pathlib.Path("/store"), pathlib.Path("/work"), pathlib.Path("/tmp")

app = modal.App(NAME)
store = modal.Volume.from_name(NAME, create_if_missing=True, version=2)
base = modal.Image.debian_slim(python_version="3.13")
work = base.add_local_file(HERE / "guard.py", "/root/guard.py").add_local_file(HERE / "price.py", "/root/price.py").add_local_file(HERE / "run_library.py", "/work/run_library.py").add_local_file(PACK / "preflop.bin", "/work/preflop.bin")
rust = (
    base.apt_install("gcc", "libc6-dev", "curl", "ca-certificates")
    .run_commands(
        "curl -fsSL https://static.rust-lang.org/rustup/dist/x86_64-unknown-linux-gnu/rustup-init -o /tmp/rustup-init",
        "cd /tmp && curl -fsSL https://static.rust-lang.org/rustup/dist/x86_64-unknown-linux-gnu/rustup-init.sha256 | sed 's#[ *].*#  /tmp/rustup-init#' | sha256sum -c",
        f"chmod +x /tmp/rustup-init && /tmp/rustup-init -y --profile minimal --default-toolchain {RUST} && rm /tmp/rustup-init",
    )
    .add_local_file(HERE / "guard.py", "/root/guard.py").add_local_file(HERE / "price.py", "/root/price.py")
    .add_local_dir(PACK / "source", "/source")
)
common = dict(volumes={"/store": store}, retries=1, startup_timeout=STARTUP, single_use_containers=True, scaledown_window=2)


@app.function(image=rust, cpu=(4, 4), memory=(4096, 6144), timeout=900, max_containers=1, **common)
def build(sha):
    at = STORE / "programs" / sha
    if (at / "about.json").exists():
        return json.loads((at / "about.json").read_text())
    if not guard.begin(at, "build", store.commit, 2):
        return {"error": "started often enough"}
    t = time.monotonic()
    env = {**os.environ, "PATH": "/root/.cargo/bin:" + os.environ["PATH"], "RUSTFLAGS": "-C target-cpu=x86-64-v3", "CARGO_TARGET_DIR": "/tmp/target"}
    r = subprocess.run(["cargo", "build", "--release", "--locked", "--bin", "library"], cwd="/source/trainer/engine", env=env, capture_output=True, text=True)
    if r.returncode:
        return {"error": r.stderr[-3000:]}
    b = pathlib.Path("/tmp/target/release/library").read_bytes()
    (at / "library").write_bytes(b)
    about = {"program": hashlib.sha256(b).hexdigest()[:16], "seconds": round(time.monotonic() - t)}
    (at / "about.json").write_text(json.dumps(about))
    store.commit()
    return about


def used(folder):
    """Dollars of a batch so far, from the notes its containers leave: from the first start of a flop to its end, or the most it may take."""
    all_ = 0.0
    for f in folder.glob("*.json"):
        try:
            x = json.loads(f.read_text())
        except ValueError:
            continue
        s = x["end"] - x["start"] if x.get("end") else x["most"] * (1 + int(time.time() - x["start"] > x["most"] + 300))
        all_ += (s + 45) / 3600 * x["rate"]
    return all_


def solve(kind, job):
    """In a container: one flop."""
    t0 = time.time()
    gib, cores = parts(kind)
    name, pot, flop = job["name"], *job["name"].rsplit("-", 1)
    at = STORE / "runs" / job["run"]
    tag = f"{name}-{kind}"
    kept, mine = at / tag, at / "used" / f"{tag}.json"
    give = lambda **x: {"name": name, "kind": kind, "seconds": round(time.time() - t0, 1), **x}
    back = lambda: {"row": json.loads((kept / "record.jsonl").read_text().splitlines()[-1]), "files": {f.name: f.read_bytes() for f in kept.iterdir() if f.name != "record.jsonl"}}
    if (kept / "record.jsonl").exists():
        return give(**back(), starts=0)
    info = open("/proc/cpuinfo").read().replace("\n", " ")
    cpu = re.search(r"model name\s*: (.*?) (?:stepping|microcode|cpu MHz)", info)
    if " avx2 " not in info:
        return give(error="no AVX2 here", starts=0)
    store.reload()  # what others wrote since this machine began
    spent = used(at / "used")
    first = json.loads(mine.read_text()) if mine.exists() else None
    if (spent if first else spent + (job["most"] + 45) / 3600 * rate(kind)) > job["limit"]:
        return give(error=f"the limit of ${job['limit']:.2f} leaves no room: ${spent:.2f}", starts=0)
    if not guard.begin(at, tag, store.commit, STARTS):
        return give(error="started often enough", starts=STARTS)
    starts = json.loads((at / "starts" / f"{tag}.json").read_text())["starts"]
    note = first or {"start": t0, "most": job["most"], "rate": rate(kind)}
    mine.parent.mkdir(parents=True, exist_ok=True)
    mine.write_text(json.dumps(note))
    store.commit()
    TMP.mkdir(exist_ok=True)
    b = (STORE / "programs" / job["source"] / "library").read_bytes()
    if hashlib.sha256(b).hexdigest()[:16] != job["program"]:
        return give(error="not the program that was built", starts=starts)
    (TMP / "library").write_bytes(b)
    (TMP / "library").chmod(0o755)
    listed = TMP / "list.json"
    listed.write_text(json.dumps({"matches": {pot: job["line"]}, "flops": [flop], "steps": [{"flops": 1, "matches": [pot], "what": NAME}], "turns": {"flops": 0, "matches": []}}))
    limit, out = job["most"] - 60, TMP / "out"
    r = subprocess.run(
        [sys.executable, str(KIT / "run_library.py"), "--program", str(TMP / "library"), "--charts", str(KIT / "preflop.bin"), "--charts-md5", job["charts"], "--plan", str(listed), "--out", str(out),
         "--steps", "1", "--only", pot, "--flops", flop, "--threads", str(cores), "--max-gb", "500", "--max-minutes", str(limit / 60), "--max-core-hours", str(limit * cores / 3600),
         "--kill-gb", str(gib * 1.0737 - 0.2), "--tries", "1", "--target", "0.001", f"--more=--list {listed} --wide-gb 6 --turn-target 0.002 --menu {MENU}"], capture_output=True, text=True)
    print(r.stdout[-500:], r.stderr[-500:], flush=True)
    note["end"] = time.time()
    mine.write_text(json.dumps(note))
    if not (out / "record.jsonl").exists():
        store.commit()
        return give(error=(r.stderr or r.stdout)[-300:], starts=starts)
    kept.mkdir(parents=True, exist_ok=True)
    for f in [f for f in (out / "flops").iterdir() if f.suffix in (".bin", ".refused", ".json")] + [out / "record.jsonl"]:
        (kept / f.name).write_bytes(f.read_bytes())
    store.commit()
    store.reload()
    return give(**back(), starts=starts, cpu=cpu and cpu[1], paid=round((note["end"] - note["start"] + 30) / 3600 * rate(kind), 5), batch=round(used(at / "used"), 2))


CALL = {}
for k, n in KINDS.items():
    exec(f"def {k}(job):\n    return solve({k!r}, job)")
    CALL[k] = globals()[k] = app.function(image=work, cpu=(parts(k)[1],) * 2, memory=(parts(k)[0] * 1024,) * 2, timeout=SECONDS, max_containers=n, **common)(globals()[k])

opt = lambda k, d=None: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
clock = lambda: time.strftime("%H:%M:%S")
TOOL = str(pathlib.Path(sys.executable).parent / "modal")


def account():
    """Metered, billed and what this app and its Volume used, or None without an answer."""
    say = lambda *a: subprocess.run([TOOL, "billing", *a], capture_output=True, text=True, timeout=90).stdout
    try:
        text = say("summary")
        rows = json.loads(say("report", "--start", SINCE, "--end", time.strftime("%Y-%m-%d", time.gmtime(time.time() + 2 * 86400)), "--json"))
        n = [float(re.search(k + r" Cost:\s+\$?(-?[\d.,]+)", text)[1].replace(",", "")) for k in ("Metered", "Billed")]
        return *n, sum(float(x["cost"]) for x in rows if x["description"] == NAME)
    except (ValueError, TypeError, KeyError, subprocess.TimeoutExpired):
        return None


def enough(a):
    return a and (a[1] > 0 or a[0] > ACCOUNT or a[2] > CAP)


async def watch(ids):
    while True:
        a = await asyncio.to_thread(account)
        print(f"{clock()} " + (f"this app ${a[2]:.2f}; account: metered ${a[0]:.2f}, billed ${a[1]:.2f}" if a else "no answer about money"), flush=True)
        if enough(a):
            print("STOPPED by the account's figures", flush=True)
            for id in ids:  # calls taken up again belong to the app that sent them
                subprocess.run([TOOL, "app", "stop", "--yes", id])
            os._exit(3)
        await asyncio.sleep(120)


async def answer(call):
    """What a call gives back, however often the network is gone in between."""
    E = modal.exception
    heard = time.time()
    while True:
        try:
            return await call.get.aio(timeout=50)
        except (E.FunctionTimeoutError, E.RemoteError, E.OutputExpiredError, E.NotFoundError, E.ExecutionError, E.InternalFailure, E.InputCancellation):
            raise
        except (TimeoutError, E.TimeoutError):
            heard = time.time()
        except (OSError, E.Error, asyncio.IncompleteReadError) as e:
            if time.time() - heard > 12 * 3600 or "disabled" in str(e):
                raise
            await asyncio.sleep(20)


async def go(out, jobs, about):
    calls = {}
    if (out / "calls.jsonl").exists():
        calls = {(r["name"], r["kind"]): r for r in map(json.loads, (out / "calls.jsonl").read_text().splitlines())}
    log = open(out / "ledger.jsonl", "a", buffering=1)
    numbers = open(out / "calls.jsonl", "a", buffering=1)
    there, bad = 0, 0

    async def one(j, call):
        nonlocal there, bad
        try:
            r = await answer(call)
        except Exception as e:
            r = {"name": j["name"], "kind": j["kind"], "error": repr(e)[:300]}
        row, files = r.get("row") or {}, r.pop("files", {})
        good = row.get("end") == "done"
        folder = out / "flops"
        folder.mkdir(parents=True, exist_ok=True)
        for n, b in files.items():
            to = folder if n.endswith(".bin") else out / ("turns" if n.endswith(".turns.json") else "refused")
            to.mkdir(exist_ok=True)
            if n.endswith(".bin") and hashlib.sha256(b).hexdigest() != row.get("sha256"):
                good, r["error"] = False, "the file does not have its checksum"
                continue
            (to / (n + ".new")).write_bytes(b)
            os.replace(to / (n + ".new"), to / n)
        there += good
        bad += not good
        if not good:
            numbers.write(json.dumps({"name": j["name"], "kind": j["kind"], "call": None}) + "\n")
        log.write(json.dumps(r) + "\n")
        print(f"{clock()} {there} done, {bad} not, of {len(jobs)} | {r['name']} {j['kind']} " + (f"{row['wall_s']:.0f} s, {row.get('rounds')} rounds, {row.get('percent_of_pot')}%, {row.get('peak_gb')} GB, ${r.get('paid') or 0:.3f}, batch ${r.get('batch') or 0:.2f}, starts {r.get('starts')}, {r.get('cpu')}" if good else f"NOT: {r.get('error') or row.get('end')} {row.get('says', '')}"), flush=True)

    async with app.run.aio(detach=True):
        print("app", app.app_id, flush=True)
        with open(out / "app.txt", "a") as f:
            f.write(app.app_id + "\n")
        guard_ = asyncio.create_task(watch((out / "app.txt").read_text().split()))
        tasks = []
        for j in jobs:
            before = calls.get((j["name"], j["kind"])) if "--fresh" not in sys.argv else None
            if before and before["call"]:
                call = modal.FunctionCall.from_id(before["call"])
            elif (out / "stop").exists():
                print("there is a file stop: nothing more is sent", flush=True)
                break
            else:
                call = await CALL[j["kind"]].spawn.aio({**about, **j})
                numbers.write(json.dumps({"name": j["name"], "kind": j["kind"], "call": call.object_id}) + "\n")
            tasks.append(asyncio.create_task(one(j, call)))
        print(f"{len(tasks)} calls are out; they go on without this computer", flush=True)
        await asyncio.gather(*tasks)
        guard_.cancel()
    print(f"{clock()} ended: {there} done, {bad} not", flush=True)
    return bad == 0


def main():
    step, out = sys.argv[2], pathlib.Path(sys.argv[3]).resolve()
    out.mkdir(parents=True, exist_ok=True)
    mine = json.loads((PACK / "about.json").read_text())
    h = hashlib.sha256()
    for f in sorted((PACK / "source").rglob("*")):
        if f.is_file():
            h.update(str(f.relative_to(PACK)).encode() + f.read_bytes())
    source = h.hexdigest()[:16]
    bad = guard.private([PACK, *(HERE / f for f in ("guard.py", "price.py", "run_library.py", "size_app.py"))])
    if bad:
        sys.exit("NOT to be uploaded:\n" + "\n".join(bad))
    a = account()
    print("account:", a, "source", source)
    if a is None or enough(a):
        sys.exit("No answer about the account, or a limit is reached. Nothing was started.")
    if step == "build":
        guard.approve([guard.Work("image, a guess on the high side", 1, 16, 8, 600), guard.Work("compiling", 1, 4, 6, 1020, 2)], 0.60)
        if "--go" in sys.argv:
            with app.run():
                r = build.remote(source)
            print(r)
            if "error" not in r:
                (out / "program.json").write_text(json.dumps({"source": source, "program": r["program"]}))
        return
    lines = [l.split() for l in pathlib.Path(sys.argv[4]).read_text().splitlines() if l.strip()]
    limit = float(opt("--limit"))
    jobs = [{"name": n, "line": POTS[n.rsplit("-", 1)[0]], "kind": k, "most": int(m)} for n, k, m in lines if not (out / "flops" / f"{n}.bin").exists()]
    assert all(j["line"] and j["most"] <= SECONDS for j in jobs)
    worst = sum((j["most"] + 45) / 3600 * rate(j["kind"]) for j in jobs)
    print(f"{len(lines)} flops, {len(jobs)} to do, at the very most ${worst:.2f} with one start each, stop at ${limit:.2f}")
    if limit > CAP - 0.3:
        sys.exit(f"--limit goes up to ${CAP - 0.3:.2f}. Nothing was started.")
    if "--go" not in sys.argv:
        print("Nothing was started. --go starts it.")
        return
    p = json.loads((out / "program.json").read_text())
    if p["source"] != source:
        sys.exit("OUT is for another program")
    run = out / "run.txt"
    if not run.exists():
        run.write_text(time.strftime("%Y%m%d-%H%M%S"))
    sys.exit(0 if asyncio.run(go(out, jobs, {"run": run.read_text().strip(), "limit": limit, "source": source, "program": p["program"], "charts": mine["charts_md5"]})) else 1)


if __name__ == "__main__":
    main()
