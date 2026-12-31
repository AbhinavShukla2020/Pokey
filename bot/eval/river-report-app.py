#!/usr/bin/env python3
"""Rivers behind the solved turns, on Modal (trainer/engine/src/bin/turns.rs --rivers; plan and limits: river-report-plan.md). Made from turn-report-app.py.

    python river-report-app.py WORK build --limit 0.30 --go                      packs the source into WORK/pack and compiles it there (once)
    python river-report-app.py WORK solve TURNS PICKS.json --limit .. [--finer 0.0005] [--seconds 0.6] [--go]

TURNS is the folder of flops with their turns solved, PICKS what trainer/rivers.mjs chose. Results come into WORK/rivers, with --finer into WORK/finer. Without --go nothing starts.
Where the money stops, each by itself: (1) before a container begins it adds up what all containers with this Volume have used, those under way at what they are expected to take, and
does not begin above --limit; that holds with this computer shut. (2) Every container has a hard time limit and may start twice. (3) While this program runs it reads the account's own
figures every three minutes and stops this app if anything is billed, the account passes ACCOUNT or app and Volume pass CAP. The Volume gets each finished file once.
"""
import collections, gzip, hashlib, json, os, pathlib, re, shutil, struct, subprocess, sys, time

import modal

HERE = pathlib.Path(__file__).resolve().parent
LOCAL = modal.is_local()
if LOCAL and __name__ != "__main__":
    raise SystemExit("start this with python")
NAME, CAP, ACCOUNT, SINCE = "river-report", 3.0, 205.0, "2026-12-31"
CORES, GIB, CORE_HOUR, GIB_HOUR = 1, 0.75, 0.0473, 0.0080
RATE = CORES * CORE_HOUR + GIB * GIB_HOUR
SECONDS, STARTS, AT_ONCE, RUST = 3000, 2, 60, "1.100.1"
WORK = pathlib.Path(sys.argv[1]).resolve() if LOCAL and len(sys.argv) > 1 else pathlib.Path("/none")
STORE, TMP = pathlib.Path("/store"), pathlib.Path("/tmp")
SOURCE = ["bot/Cargo.toml", "bot/Cargo.lock", "bot/src", "bot/exact/Cargo.toml", "bot/exact/Cargo.lock", "bot/exact/build.rs", "bot/exact/src", "trainer/library.json", "trainer/engine/Cargo.toml", "trainer/engine/Cargo.lock", "trainer/engine/build.rs", "trainer/engine/src"]

app = modal.App(NAME)
store = modal.Volume.from_name(NAME, create_if_missing=True, version=2)
base = modal.Image.debian_slim(python_version="3.13")
rust = (
    base.apt_install("gcc", "libc6-dev", "curl", "ca-certificates")
    .run_commands(
        "curl -fsSL https://static.rust-lang.org/rustup/dist/x86_64-unknown-linux-gnu/rustup-init -o /tmp/rustup-init",
        "cd /tmp && curl -fsSL https://static.rust-lang.org/rustup/dist/x86_64-unknown-linux-gnu/rustup-init.sha256 | sed 's#[ *].*#  /tmp/rustup-init#' | sha256sum -c",
        f"chmod +x /tmp/rustup-init && /tmp/rustup-init -y --profile minimal --default-toolchain {RUST} && rm /tmp/rustup-init",
    )
    .add_local_dir(WORK / "pack", "/source")
)
common = dict(volumes={"/store": store}, retries=0, startup_timeout=120, single_use_containers=True, scaledown_window=2)


def used():
    """Dollars so far, from the notes the containers leave: from first start to end, or to now but at least what is expected."""
    all_ = 0.0
    for f in (STORE / "used").glob("*.json"):
        try:
            x = json.loads(f.read_text())
        except ValueError:  # another container is writing it: counted as a whole hour
            all_ += RATE
            continue
        s = x["end"] - x["start"] if x.get("end") else min(max(time.time() - x["start"], x["expect"]), STARTS * SECONDS)
        all_ += (s + 30) / 3600 * x["rate"]
    return all_


def begin(tag, expect, limit, rate=RATE):
    """None if this container may work, else why not. Counts its starts."""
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


def note(f, x):
    new = f.with_suffix(".new")
    new.write_text(json.dumps(x))
    os.replace(new, f)
    store.commit()


def end(tag):
    f = STORE / "used" / f"{tag}.json"
    note(f, {**json.loads(f.read_text()), "end": time.time()})


def program(source):
    b = (STORE / "programs" / source / "turns").read_bytes()
    (TMP / "turns").write_bytes(b)
    (TMP / "turns").chmod(0o755)


def one(folder, name, data, more=()):
    """Starts the solver on one flop, one thread."""
    (TMP / "in" / folder).mkdir(parents=True, exist_ok=True)
    f = TMP / "in" / folder / name
    f.write_bytes(data)
    return subprocess.Popen([str(TMP / "turns"), str(TMP / "out" / folder), str(f), *more], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env={**os.environ, "RAYON_NUM_THREADS": "1"})


@app.function(image=rust, cpu=(4, 4), memory=(4096, 6144), timeout=900, max_containers=1, **common)
def build(source, limit):
    at = STORE / "programs" / source
    if (at / "turns").exists():
        return {"there": source}
    if no := begin(f"build-{source}", 240, limit, 4 * CORE_HOUR + 6 * GIB_HOUR):
        return {"error": no}
    env = {**os.environ, "PATH": "/root/.cargo/bin:" + os.environ["PATH"], "RUSTFLAGS": "-C target-cpu=x86-64-v3", "CARGO_TARGET_DIR": "/tmp/target"}
    r = subprocess.run(["cargo", "build", "--release", "--locked", "--bin", "turns"], cwd="/source/trainer/engine", env=env, capture_output=True, text=True)
    if not r.returncode:
        at.mkdir(parents=True, exist_ok=True)
        (at / "turns").write_bytes(pathlib.Path("/tmp/target/release/turns").read_bytes())
    end(f"build-{source}")
    return {"error": r.stderr[-3000:]} if r.returncode else {"built": source}


small = dict(image=base, cpu=(CORES, CORES), memory=(int(GIB * 1024),) * 2, timeout=SECONDS, max_containers=AT_ONCE)


@app.function(**small, **common)
def solve(job):
    """job: tag, source, expect, limit, flops: [{name, key, data}], as many at once as there are flops."""
    left = [f for f in job["flops"] if not (STORE / "turns" / f"{f['key']}.bin").exists()]
    if not left:
        return {"tag": job["tag"], "done": [f["name"] for f in job["flops"]]}
    if " avx2 " not in open("/proc/cpuinfo").read().replace("\n", " "):
        return {"tag": job["tag"], "error": "no AVX2 here"}
    if no := begin(job["tag"], job["expect"], job["limit"]):
        return {"tag": job["tag"], "error": no}
    program(job["source"])
    t, said, done = time.time(), [], []
    def go(f):
        (TMP / f"{f['key']}.json").write_text(json.dumps({f["name"][:-4]: f["picks"]}))
        return one(f["key"], f["name"], f["data"], ["--rivers", str(TMP / f"{f['key']}.json"), *(["--finer", str(job["finer"])] if job["finer"] else [])])
    ps = {f["key"]: (f, go(f)) for f in left}
    while ps:
        time.sleep(1)
        for k, (f, p) in list(ps.items()):
            if p.poll() is None:
                continue
            del ps[k]
            said.append({"name": f["name"], "secs": round(time.time() - t), "says": p.stdout.read()[-600:].strip()})
            made = TMP / "out" / k / f["name"]
            if p.returncode == 0 and made.exists():
                (STORE / "turns").mkdir(exist_ok=True)
                (STORE / "turns" / f"{k}.bin").write_bytes(made.read_bytes())
                store.commit()
                done.append(f["name"])
    end(job["tag"])
    return {"tag": job["tag"], "done": done, "said": said, "seconds": round(time.time() - t), "used": round(used(), 3)}


# ---------- on this computer ----------
# The network is gone for a moment: ask again. The containers go on.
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


def head(b):
    b = gzip.decompress(b) if b[:2] == b"\x1f\x8b" else b
    return json.loads(b[4 : 4 + struct.unpack("<I", b[:4])[0]])


def pack():
    to = WORK / "pack"
    shutil.rmtree(to, ignore_errors=True)
    for f in SOURCE:
        a, b = HERE.parent.parent / f, to / f
        b.parent.mkdir(parents=True, exist_ok=True)
        shutil.copytree(a, b) if a.is_dir() else shutil.copy(a, b) if a.exists() else None


def main():
    step = sys.argv[2]
    limit = float(opt("--limit"))
    if limit > CAP:
        sys.exit(f"--limit goes up to ${CAP}")
    WORK.mkdir(parents=True, exist_ok=True)
    if step == "build":
        pack()
    h = hashlib.sha256()
    for f in sorted((WORK / "pack").rglob("*")):
        if f.is_file():
            h.update(str(f.relative_to(WORK)).encode() + f.read_bytes())
    source = h.hexdigest()[:16]
    a = account()
    print(f"{clock()} account {a}, source {source}", flush=True)
    if a is None or enough(a):
        sys.exit("No answer about the account, or a limit is reached. Nothing was started.")
    if step == "build":
        if "--go" in sys.argv:
            with app.run():
                print(build.remote(source, limit))
        return
    folder = pathlib.Path(sys.argv[3]).resolve()
    picks, finer = json.loads(pathlib.Path(sys.argv[4]).read_text()), float(opt("--finer", 0))
    out = WORK / ("finer" if finer else "rivers")
    out.mkdir(exist_ok=True)
    known = WORK / f"keys-{out.name}.json"
    keys = json.loads(known.read_text()) if known.exists() else {}
    pace, flops = float(opt("--seconds", 0.6)), []
    for f in sorted(folder.glob("*.bin")):
        if f.stem not in picks:
            continue
        b, mine = f.read_bytes(), picks[f.stem]
        key = hashlib.sha256(b + source.encode() + json.dumps([mine, finer]).encode()).hexdigest()[:20]
        if keys.get(f.name) == key and (out / f.name).exists():
            continue
        n = sum(len(w["rivers"]) for p in mine for w in p["ways"])
        flops.append({"name": f.name, "key": key, "data": b, "picks": mine, "n": n, "s": 5 + n * pace + (len(mine) * 30 if finer else 0)})
    # A core is a core: two solvers on one took 27.7 s for what one after the other took 26.6 (28 December), so one flop a container.
    names_of = {f["key"]: f["name"] for f in flops}
    def fetch():
        there = {pathlib.PurePath(e.path).name[:-4] for e in store.listdir("/turns")} if any(e.path.strip("/") == "turns" for e in store.listdir("/")) else set()
        for k in there & set(names_of):
            if keys.get(names_of[k]) == k and (out / names_of[k]).exists():
                continue
            b = b"".join(store.read_file(f"turns/{k}.bin"))
            head(b)  # whole
            new = out / (names_of[k] + ".new")
            new.write_bytes(b)
            os.replace(new, out / names_of[k])
            keys[names_of[k]] = k
            known.write_text(json.dumps(keys, indent=0))

    # What a run left in the Volume after this computer lost it is fetched, not solved again.
    fetch()
    flops = [f for f in flops if keys.get(f["name"]) != f["key"]]
    flops.sort(key=lambda x: -x["s"])
    many = int(opt("--together", 1))
    jobs = [flops[i : i + many] for i in range(0, len(flops), many)]
    jobs = [{"tag": "-".join(x["key"][:8] for x in g), "source": source, "limit": limit, "expect": sum(x["s"] for x in g), "finer": finer, "flops": [{k: x[k] for k in ("name", "key", "data", "picks")} for x in g]} for g in jobs]
    likely = sum(j["expect"] + 30 for j in jobs) / 3600 * RATE
    print(f"{len(flops)} flops, {sum(x['n'] for x in flops)} rivers, {len(jobs)} containers, ${likely:.2f} expected, stop at ${limit:.2f} for everything ever done with this Volume", flush=True)
    if any(j["expect"] > SECONDS * 0.7 for j in jobs):
        sys.exit("A container could run out of time. Nothing was started.")
    if likely > limit or "--go" not in sys.argv or not jobs:
        sys.exit("Nothing was started.")
    if (WORK / "app.txt").exists() and "--again" not in sys.argv:
        sys.exit("An app was started from here before. See that it has ended (modal app list), then add --again.")
    failed = collections.Counter()
    with app.run(detach=True):
        (WORK / "app.txt").write_text(app.app_id)
        calls = {j["tag"]: solve.spawn(j) for j in jobs}
        print(f"{clock()} app {app.app_id}: {len(calls)} calls are out", flush=True)
        log, last = open(WORK / "ledger.jsonl", "a", buffering=1), 0
        while calls:
            for tag, c in list(calls.items())[:90]:  # they are done about in order; asking all of them takes minutes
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
                failed["error" in r] += 1
                log.write(json.dumps(r) + "\n")
                print(clock(), len(calls), "left |", r.get("error") or f"{r['done']} {r.get('seconds')} s, ${r.get('used')}", flush=True)
            if time.time() - last > 180:
                last = time.time()
                try:
                    fetch()
                    a = account()
                except (*LOST, modal.exception.Error):
                    a = None
                print(clock(), "account", a, len(list(out.glob("*.bin"))), "files here", flush=True)
                if a and enough(a):
                    subprocess.run([TOOL, "app", "stop", "--yes", app.app_id])
                    sys.exit("STOPPED by the account's figures")
            time.sleep(5)
        fetch()
    print(f"{clock()} ended, {failed[True]} calls failed; {len(list(out.glob('*.bin')))} files; account {account()}", flush=True)


if __name__ == "__main__":
    main()
