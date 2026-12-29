#!/usr/bin/env python3
"""Runs the solves and deals of BB-SIZES.md on Modal. The money stops as in turn-report-app.py: every container has a hard time limit and one more start at most, does not begin
when all containers together would pass --limit, and this program stops the app when the account's own figures pass CAP or ACCOUNT, or anything is billed.

    python bb-sizes-app.py WORK build --limit 0.3 --go
    python bb-sizes-app.py WORK run JOBS.json --limit 5 [--go] [--again]

WORK/pack/bot: sources of preflop-exact with bb-sizes.patch, bot/data/blueprint.bin and bot/data/cache/buckets-v1.bin. JOBS.json: [{tag, expect (seconds), files: {name: text}, steps: [{out, kind: "flop" | "deals", env, line, board | thousand, seed}]}].
A value "@name" in env is one of the job's files. Results come to WORK/out/OUT; what is there is not done again. Solving goes on on the machine's own disk; the Volume gets each result once.
"""
import collections, hashlib, json, os, pathlib, re, subprocess, sys, time

import modal

LOCAL = modal.is_local()
if LOCAL and __name__ != "__main__":
    raise SystemExit("start this with python")
NAME, CAP, ACCOUNT, SINCE = "bb-sizes", 14.0, 169.0, "2026-12-29"
CORES, GIB, CORE_HOUR, GIB_HOUR = 2, 4, 0.0473, 0.0080
RATE = CORES * CORE_HOUR + GIB * GIB_HOUR
SECONDS, STARTS, AT_ONCE, RUST = 5400, 2, 40, "1.100.1"
WORK = pathlib.Path(sys.argv[1]).resolve() if LOCAL and len(sys.argv) > 1 else pathlib.Path("/none")
STORE, TMP = pathlib.Path("/store"), pathlib.Path("/tmp")
PROGRAMS = ("ownflops", "gap", "opens")

app = modal.App(NAME)
store = modal.Volume.from_name(NAME, create_if_missing=True, version=2)
base = modal.Image.debian_slim(python_version="3.13")
rust = base.apt_install("gcc", "libc6-dev", "curl", "ca-certificates").run_commands(
    "curl -fsSL https://static.rust-lang.org/rustup/dist/x86_64-unknown-linux-gnu/rustup-init -o /tmp/rustup-init",
    "cd /tmp && curl -fsSL https://static.rust-lang.org/rustup/dist/x86_64-unknown-linux-gnu/rustup-init.sha256 | sed 's#[ *].*#  /tmp/rustup-init#' | sha256sum -c",
    f"chmod +x /tmp/rustup-init && /tmp/rustup-init -y --profile minimal --default-toolchain {RUST} && rm /tmp/rustup-init",
).add_local_dir(WORK / "pack", "/source", ignore=["bot/data"])
plain = base.add_local_dir(WORK / "pack" / "bot" / "data", "/source/bot/data")
common = dict(volumes={"/store": store}, retries=0, startup_timeout=180, single_use_containers=True, scaledown_window=2)


def used():
    all_ = 0.0
    for f in (STORE / "used").glob("*.json"):
        try:
            x = json.loads(f.read_text())
        except ValueError:
            all_ += RATE
            continue
        s = x["end"] - x["start"] if x.get("end") else min(max(time.time() - x["start"], x["expect"]), STARTS * SECONDS)
        all_ += (s + 30) / 3600 * x["rate"]
    return all_


def note(f, x):
    new = f.with_suffix(".new")
    new.write_text(json.dumps(x))
    os.replace(new, f)
    store.commit()


def begin(tag, expect, limit, rate=RATE):
    store.reload()
    f = STORE / "used" / f"{tag}.json"
    f.parent.mkdir(parents=True, exist_ok=True)
    x = json.loads(f.read_text()) if f.exists() else {"start": time.time(), "expect": expect, "rate": rate, "starts": 0}
    if x["starts"] >= STARTS:
        return "started often enough"
    if not x["starts"] and used() + expect / 3600 * rate > limit:
        return f"the limit of ${limit:.2f} leaves no room: ${used():.2f}"
    x["starts"] += 1
    x.pop("end", None)
    note(f, x)


def end(tag):
    f = STORE / "used" / f"{tag}.json"
    note(f, {**json.loads(f.read_text()), "end": time.time()})


@app.function(image=rust, cpu=(4, 4), memory=(4096, 6144), timeout=900, max_containers=1, **common)
def build(source, limit):
    at = STORE / "programs" / source
    if all((at / p).exists() for p in PROGRAMS):
        return {"there": source}
    if no := begin(f"build-{source}", 240, limit, 4 * CORE_HOUR + 6 * GIB_HOUR):
        return {"error": no}
    env = {**os.environ, "PATH": "/root/.cargo/bin:" + os.environ["PATH"], "RUSTFLAGS": "-C target-cpu=x86-64-v3", "CARGO_TARGET_DIR": "/tmp/target"}
    r = subprocess.run(["cargo", "build", "--release", "--locked", *(x for p in PROGRAMS for x in ("--example", p))], cwd="/source/bot", env=env, capture_output=True, text=True)
    if not r.returncode:
        at.mkdir(parents=True, exist_ok=True)
        for p in PROGRAMS:
            (at / p).write_bytes(pathlib.Path(f"/tmp/target/release/examples/{p}").read_bytes())
    end(f"build-{source}")
    return {"error": r.stderr[-3000:]} if r.returncode else {"built": source}


@app.function(image=plain, cpu=(CORES, CORES), memory=(GIB * 1024,) * 2, timeout=SECONDS, max_containers=AT_ONCE, **common)
def run(job):
    if " avx2 " not in open("/proc/cpuinfo").read().replace("\n", " "):
        return {"tag": job["tag"], "error": "no AVX2 here"}
    if no := begin(job["tag"], job["expect"], job["limit"]):
        return {"tag": job["tag"], "error": no}
    for p in PROGRAMS:
        (TMP / p).write_bytes((STORE / "programs" / job["source"] / p).read_bytes())
        (TMP / p).chmod(0o755)
    for n, t in job["files"].items():
        (TMP / n).write_text(t)
    bp, said, bad = "/source/bot/data/blueprint.bin", [], []
    for s in job["steps"]:
        to = STORE / "out" / job["source"] / s["out"]
        if to.exists():
            continue
        t = time.time()
        env = {**os.environ, "RAYON_NUM_THREADS": str(2 * CORES), **{k: str(TMP / v[1:]) if v[:1] == "@" else v for k, v in s["env"].items()}}
        go = lambda *a: subprocess.run([str(x) for x in a], env=env, capture_output=True, text=True)
        if s["kind"] == "flop":
            r = go(TMP / "ownflops", bp, 6, 100, s["line"], s["board"])
            left = re.search(r"solved to ([\d.]+)%", r.stderr)
            if r.returncode or not left or float(left[1]) > 100 * float(s["env"]["EXACT"]) + 0.005:
                bad.append([s["out"], r.stderr[-300:]])
                continue
            (TMP / "flop.in").write_text(r.stdout)
            r = go(TMP / "gap", bp, TMP / "flop.in")
        else:
            r = go(TMP / "opens", bp, 6, s["line"], s["thousand"], s["seed"])
        if r.returncode or not r.stdout:
            bad.append([s["out"], r.stderr[-300:]])
            continue
        to.parent.mkdir(parents=True, exist_ok=True)
        new = to.with_suffix(".new")
        new.write_text(r.stdout)
        os.replace(new, to)
        store.commit()
        said.append([s["out"], round(time.time() - t)])
    end(job["tag"])
    return {"tag": job["tag"], "bad": bad, "said": said, "used": round(used(), 3)}


# ---------- on this computer ----------
LOST = (OSError, modal.exception.ConnectionError)
if LOCAL:
    import grpclib.exceptions
    LOST += (grpclib.exceptions.StreamTerminatedError,)
TOOL = str(pathlib.Path(sys.executable).parent / "modal")
opt = lambda k, d=None: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
clock = lambda: time.strftime("%H:%M:%S")


def account():
    """Metered, billed, and what this app and its Volume used; None without an answer."""
    say = lambda *a: subprocess.run([TOOL, "billing", *a], capture_output=True, text=True, timeout=90).stdout
    try:
        text = say("summary")
        n = [float(re.search(k + r" Cost:\s+\$?(-?[\d.,]+)", text)[1].replace(",", "")) for k in ("Metered", "Billed")]
        rows = json.loads(say("report", "--start", SINCE, "--end", time.strftime("%Y-%m-%d", time.gmtime(time.time() + 2 * 86400)), "--json"))
        return *n, sum(float(x["cost"]) for x in rows if x["description"] == NAME)
    except (ValueError, TypeError, KeyError, subprocess.TimeoutExpired):
        return None


enough = lambda a: a[1] > 0 or a[0] > ACCOUNT or a[2] > CAP


def main():
    if os.environ.get("MODAL_PROFILE") != "abhinav-shukla":
        sys.exit("wrong workspace")
    step, limit = sys.argv[2], float(opt("--limit"))
    if limit > CAP:
        sys.exit(f"--limit goes up to ${CAP}")
    h = hashlib.sha256()
    for f in sorted((WORK / "pack" / "bot").rglob("*")):
        if f.is_file():
            h.update(str(f.relative_to(WORK)).encode() + hashlib.sha256(f.read_bytes()).digest())
    source, a = h.hexdigest()[:16], account()
    print(f"{clock()} account {a}, source {source}", flush=True)
    if a is None or enough(a):
        sys.exit("No answer about the account, or a limit is reached. Nothing was started.")
    if step == "build":
        if "--go" in sys.argv:
            with app.run():
                print(build.remote(source, limit))
        return
    out = WORK / "out"
    def fetch():
        at = f"/out/{source}"
        try:
            there = [e.path for e in store.listdir(at, recursive=True) if e.path.endswith(".txt")]
        except (FileNotFoundError, modal.exception.NotFoundError):
            return
        for p in there:
            to = out / p.lstrip("/").split(source + "/", 1)[1]
            if not to.exists():
                to.parent.mkdir(parents=True, exist_ok=True)
                new = to.with_suffix(".new")
                new.write_bytes(b"".join(store.read_file(p)))
                os.replace(new, to)
    fetch()
    jobs = json.loads(pathlib.Path(sys.argv[3]).read_text())
    for j in jobs:
        n = len(j["steps"])
        j["steps"] = [s for s in j["steps"] if not (out / s["out"]).exists()]
        j["expect"] *= len(j["steps"]) / n
        j |= {"source": source, "limit": limit}
        if "--again" in sys.argv:
            j["tag"] += "-" + str(int(time.time()))
    jobs = [j for j in jobs if j["steps"]]
    likely = sum(j["expect"] + 30 for j in jobs) / 3600 * RATE
    print(f"{len(jobs)} containers, {sum(len(j['steps']) for j in jobs)} steps, ${likely:.2f} expected, stop at ${limit:.2f} for everything ever done with this Volume", flush=True)
    if any(j["expect"] > SECONDS * 0.6 for j in jobs):
        sys.exit("A container could run out of time. Nothing was started.")
    if likely > limit or "--go" not in sys.argv or not jobs:
        sys.exit("Nothing was started.")
    failed = collections.Counter()
    with app.run(detach=True):
        calls = {j["tag"]: run.spawn(j) for j in jobs}
        print(f"{clock()} app {app.app_id}: {len(calls)} calls are out", flush=True)
        log, last = open(WORK / "ledger.jsonl", "a", buffering=1), 0
        while calls:
            for tag, c in list(calls.items()):
                try:
                    r = c.get(timeout=0)
                except (TimeoutError, modal.exception.TimeoutError) as e:
                    if not isinstance(e, modal.exception.FunctionTimeoutError):
                        continue
                    r = {"tag": tag, "error": "out of time"}
                except LOST:
                    continue
                except Exception as e:
                    r = {"tag": tag, "error": repr(e)[:300]}
                del calls[tag]
                failed["error" in r or bool(r.get("bad"))] += 1
                log.write(json.dumps(r) + "\n")
                print(clock(), len(calls), "left |", tag, r.get("error") or r.get("bad") or f"{sum(x[1] for x in r['said'])} s, ${r['used']}", flush=True)
            if time.time() - last > 180:
                last = time.time()
                try:
                    fetch()
                    a = account()
                except (*LOST, modal.exception.Error):
                    a = None
                print(clock(), "account", a, len(list(out.rglob("*.txt"))), "files here", flush=True)
                if a and enough(a):
                    subprocess.run([TOOL, "app", "stop", "--yes", app.app_id])
                    sys.exit("STOPPED by the account's figures")
            time.sleep(5)
        fetch()
    print(f"{clock()} ended, {failed[True]} calls failed; {len(list(out.rglob('*.txt')))} files; account {account()}", flush=True)


if __name__ == "__main__":
    main()
