#!/usr/bin/env python3
"""The rounds of ../RANGES-3BB.md on Modal, with nobody watching. Built like trainer/engine/cloud/seats_app.py of the thin-library run, but smaller.

    python cloud.py deploy KIT DIR   gathers what is uploaded (sources, step.mjs, DIR with pairs.bin, open-*.txt, flops.json, 0/ and test.jsonl), looks through it for private
                                     things and uploads only if there are none. Starts nothing
    python cloud.py start test|main  starts `drive` and ends; from then on nothing depends on this computer. test: build, then test.jsonl. main: the rounds, the judging, the verdict
    python cloud.py get TO           copies the results of the run here
    python cloud.py watch            every ten minutes the account, as long as this computer is awake: over ACCOUNT or anything billed stops the app

A solve starts only if all that was spent, everything under way at the most it can cost and the new one at the most stay within the limit together. Each container adds that up again.
A solve may start twice in all, whoever starts it. Everything is in the Volume under run/: PART/K/out (every solve as it ends), state.json, notes/, progress.txt. A file run/stop lets nothing new start.
OPENERS and EXTRA (settings of the engine, JSON) of the environment at `deploy` go into the kit.
"""
import hashlib, json, os, pathlib, re, shutil, subprocess, sys, time

import modal

HERE = pathlib.Path(__file__).resolve().parent
KIT_HERE = pathlib.Path(os.environ.get("R3_KIT", "/none"))
NAME, ACCOUNT = "ranges-3bb", 200.0
CORE_HOUR, GIB_HOUR = 0.0473, 0.0080
GIB = 1.25
RATE = CORE_HOUR + GIB * GIB_HOUR
LIMITS, HOURS = {"test": 0.50, "main": 8.90}, {"test": 3.0, "main": 23.0}  # dollars of both parts together: the test counts in main
SECONDS = {"c": 9000, "r3": 5400, "r4": 2700}  # hard time limit of a solve, by pot
AT_ONCE, STARTS, STARTUP, SLACK = 40, 2, 120, 45
LAPS = (2, 4)
DRIVE = 1 * CORE_HOUR + 2 * GIB_HOUR
NODE, RUST = "v24.19.0", "1.100.1"
STORE = pathlib.Path("/store")
RUN = STORE / "run"


def digest(folder):
    h = hashlib.sha256(pathlib.Path(__file__).read_bytes())
    for f in sorted(pathlib.Path(folder).rglob("*")):
        if f.is_file():
            h.update(str(f.relative_to(folder)).encode() + b"\0" + f.read_bytes())
    return h.hexdigest()


# Nothing goes up that did not pass the look for private things, exactly as it is now.
if modal.is_local() and "R3_KIT" in os.environ:
    passed = KIT_HERE.with_name(KIT_HERE.name + ".passed")
    if not passed.exists() or passed.read_text() != digest(KIT_HERE):
        raise SystemExit("NOT uploaded: this folder did not pass the look for private things")

app = modal.App(NAME)
store = modal.Volume.from_name(NAME, create_if_missing=True, version=2)
base = modal.Image.debian_slim(python_version="3.13").apt_install("gcc", "libc6-dev", "curl", "ca-certificates", "xz-utils")
rust = base.run_commands(
    "curl -fsSL https://static.rust-lang.org/rustup/dist/x86_64-unknown-linux-gnu/rustup-init -o /tmp/rustup-init",
    "cd /tmp && curl -fsSL https://static.rust-lang.org/rustup/dist/x86_64-unknown-linux-gnu/rustup-init.sha256 | sed 's#[ *].*#  /tmp/rustup-init#' | sha256sum -c",
    f"chmod +x /tmp/rustup-init && /tmp/rustup-init -y --profile minimal --default-toolchain {RUST} && rm /tmp/rustup-init",
).add_local_dir(KIT_HERE / "source", "/source")
work = base.run_commands(
    f"cd /tmp && curl -fsSLO https://nodejs.org/dist/{NODE}/node-{NODE}-linux-x64.tar.xz && curl -fsSL https://nodejs.org/dist/{NODE}/SHASUMS256.txt | grep ' node-{NODE}-linux-x64.tar.xz$' | sha256sum -c",
    f"tar -xJf /tmp/node-{NODE}-linux-x64.tar.xz -C /usr/local --strip-components=1 && rm /tmp/node-*.xz && node --version",
).add_local_dir(KIT_HERE / "app", "/kit")
common = dict(volumes={"/store": store}, startup_timeout=STARTUP, single_use_containers=True, scaledown_window=2)


def read(f, other=None):
    try:
        return json.loads(pathlib.Path(f).read_text())
    except (FileNotFoundError, ValueError):
        return other


def write(f, x):
    f = pathlib.Path(f)
    f.parent.mkdir(parents=True, exist_ok=True)
    f.with_name(f.name + ".new").write_text(x if isinstance(x, str) else json.dumps(x))
    os.replace(f.with_name(f.name + ".new"), f)


pot = lambda name: name.split("/")[-1].split("-")[1]
worst = lambda name: (SECONDS[pot(name)] + STARTUP + SLACK) / 3600 * RATE


def cost(note, name):
    """What the starts of a solve took. A start without an end lasted until the next one, or as long as it may."""
    s, most = note["starts"], SECONDS[pot(name)]
    ends = [x.get("end") or (s[i + 1]["start"] if i + 1 < len(s) else x["start"] + most) for i, x in enumerate(s)]
    return sum(min(e - x["start"], most) + SLACK for x, e in zip(s, ends)) / 3600 * RATE


def spent(state):
    """Dollars at most so far: what has ended, what is under way at its most, the build, and `drive` until now."""
    all_ = 0.10 + sum((x[1] - x[0] + 90) / 3600 * DRIVE for x in state["drive"])
    for name, j in state["jobs"].items():
        note = read(RUN / "notes" / f"{name}.json", {"starts": []})
        if "cost" in j:
            all_ += j["cost"]
        elif note.get("done"):
            all_ += cost(note, name)
        else:  # starts that were cut off, and one more at its most
            all_ += worst(name) + (cost({"starts": note["starts"][:-1]}, name) if len(note["starts"]) > 1 else 0)
    return all_


@app.function(image=rust, cpu=(4, 4), memory=(4096, 6144), timeout=900, max_containers=1, retries=0, **common)
def build(mark):
    to = RUN / "programs" / mark
    store.reload()
    if to.exists():
        return "there"
    env = {**os.environ, "PATH": "/root/.cargo/bin:" + os.environ["PATH"], "RUSTFLAGS": "-C target-cpu=x86-64-v3", "CARGO_TARGET_DIR": "/tmp/target"}
    r = subprocess.run(["cargo", "build", "--release", "--locked", "--example", "pairflops"], cwd="/source/trainer/engine", env=env, capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(r.stderr[-1500:])
    to.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy("/tmp/target/release/examples/pairflops", to)
    store.commit()
    return "built"


def solve(job):
    """In a container: one solve. `job`: name (PART/K/ID), limit, mark, line (of jobs.jsonl)."""
    t0, name = time.time(), job["name"]
    store.reload()
    part, k, id = name.split("/")
    out, mine = RUN / part / k / "out" / f"{id}.json", RUN / "notes" / f"{name}.json"
    if out.exists():
        return {"ok": True}
    state, note = read(RUN / "state.json"), read(mine, {"starts": []})
    if (RUN / "stop").exists() or name not in state["jobs"] or "cost" in state["jobs"][name]:
        return {"error": "stopped, or not started by drive"}
    if len(note["starts"]) >= STARTS:
        return {"error": "started often enough"}
    note["starts"].append({"start": t0})
    write(mine, note)
    if spent(state) > job["limit"]:
        note["starts"].pop()
        note["done"] = True
        write(mine, note)
        store.commit()
        return {"error": "over the limit"}
    store.commit()
    info = open("/proc/cpuinfo").read().replace("\n", " ")
    cpu = re.search(r"model name\s*: (.*?) (?:stepping|microcode|cpu MHz)", info)
    tmp = pathlib.Path("/tmp/one")
    shutil.rmtree(tmp, ignore_errors=True)
    tmp.mkdir()
    (tmp / "jobs.jsonl").write_text(job["line"] + "\n")
    shutil.copy(RUN / "programs" / job["mark"], tmp / "pairflops")
    (tmp / "pairflops").chmod(0o755)
    error = None if " avx2 " in info else "no AVX2 here"
    if not error:
        try:
            r = subprocess.run([str(tmp / "pairflops"), str(tmp / "jobs.jsonl"), str(tmp / "out"), "1"], capture_output=True, text=True, timeout=SECONDS[pot(name)] - 60)
            error = r.stderr[-300:] if r.returncode else None
        except subprocess.TimeoutExpired:
            error = "too slow"
    x = None if error else read(tmp / "out" / f"{id}.json")
    if x and x["exploit"] > 0.0014 * 1.001:
        error = f"only {x['exploit']}"
    elif x:
        write(out, x)
    note["starts"][-1]["end"] = time.time()
    note.update(done=True, cpu=cpu and cpu[1])
    write(mine, note)
    store.commit()
    return {"ok": True} if not error and x else {"error": error or "no answer"}


CALL = {}
for p, seconds in SECONDS.items():
    exec(f"def solve_{p}(job):\n    return solve(job)")
    CALL[p] = globals()[f"solve_{p}"] = app.function(image=work, cpu=(1, 1), memory=(int(GIB * 1024),) * 2, timeout=seconds, max_containers=AT_ONCE, retries=0, **common)(globals()[f"solve_{p}"])


class Ended(Exception):
    pass


@app.function(image=work, cpu=(1, 1), memory=(2048, 2048), timeout=int(HOURS["main"] * 3600) + 900, max_containers=1, retries=2, **common)
def drive(part):
    store.reload()
    about = read("/kit/about.json")
    mark, limit = about["mark"], LIMITS[part]
    state = read(RUN / "state.json", {"jobs": {}, "drive": [], "until": {}})
    # A drive that was taken away without a word is counted from its last sign.
    state["drive"].append([time.time(), time.time()])
    state["until"].setdefault(part, time.time() + HOURS[part] * 3600)
    here = RUN / part
    log = []

    def save():
        state["drive"][-1][1] = time.time()
        write(RUN / "state.json", state)
        store.commit()

    def tell(x):
        log.append(time.strftime("%m-%d %H:%M UTC ", time.gmtime()) + x)
        print(x, flush=True)
        with open(RUN / "progress.txt", "a") as f:
            f.write(f"{log[-1]} | at most ${spent(state):.2f} of ${limit:.2f}\n")
        save()

    def step(*args):
        env = {**os.environ, "OPENERS": about["openers"], "EXTRA": json.dumps(about["extra"]), "PAIRS": "/kit/data/pairs.bin"}
        r = subprocess.run(["node", "/kit/bot/eval/ranges-3bb/step.mjs", args[0], str(here), *map(str, args[1:])], env=env, capture_output=True, text=True)
        tell(f"step {' '.join(map(str, args))}: code {r.returncode}\n{r.stdout[-6000:]}{r.stderr[-800:]}")
        if r.returncode not in (0, 3):
            raise Ended("a step failed")
        return r.returncode

    def solve_all(k):
        """All solves of here/K/jobs.jsonl."""
        lines = {f"{part}/{k}/{json.loads(l)['id']}": l for l in (here / str(k) / "jobs.jsonl").read_text().splitlines()}
        out = lambda n: here / str(k) / "out" / f"{n.split('/')[-1]}.json"
        order, trouble = sorted(lines, key=lambda n: -SECONDS[pot(n)]), 0
        while True:
            try:
                store.reload()
                late, stop = time.time() > state["until"][part], (RUN / "stop").exists()
                for n in lines:
                    j = state["jobs"].get(n)
                    if not j or "cost" in j:
                        continue
                    r = {"ok": True} if out(n).exists() and read(RUN / "notes" / f"{n}.json", {}).get("done") else None
                    old = time.time() - j["at"] > STARTS * (SECONDS[pot(n)] + STARTUP) + 1800
                    if not r and j["id"]:
                        call = modal.FunctionCall.from_id(j["id"])
                        if late or stop or old:
                            call.cancel(terminate_containers=True)
                            r = {"error": "stopped by drive"}
                        else:
                            try:
                                r = call.get(timeout=0)
                            except (TimeoutError, modal.exception.TimeoutError) as e:
                                r = {"error": "container timed out"} if isinstance(e, modal.exception.FunctionTimeoutError) else None
                            except (modal.exception.ConnectionError, modal.exception.ServiceError, OSError):
                                r = None
                            except Exception as e:
                                call.cancel(terminate_containers=True)
                                r = {"error": repr(e)[:200]}
                    elif not r and old:
                        r = {"error": "no number of a call"}
                    if r:
                        note = read(RUN / "notes" / f"{n}.json", {"starts": []})
                        j["cost"] = cost(note, n)
                        if not r.get("ok"):
                            j["error"] = r.get("error")
                            tell(f"NOT {n}: {j['error']}")
                        save()
                bad = [n for n in lines if state["jobs"].get(n, {}).get("error")]
                going = [n for n in lines if n in state["jobs"] and "cost" not in state["jobs"][n]]
                left = [n for n in order if n not in state["jobs"] and not out(n).exists()]
                if not going and (late or stop or bad):
                    raise Ended("late" if late else "a file stop" if stop else "a solve failed: " + ", ".join(bad))
                if not going and not left:
                    return
                full = False
                for n in left:
                    if late or stop or bad or len(going) >= AT_ONCE:
                        break
                    if spent(state) + worst(n) > limit:
                        full = True
                        break
                    state["jobs"][n] = {"at": time.time(), "id": None}
                    save()  # counted before it starts
                    state["jobs"][n]["id"] = CALL[pot(n)].spawn({"name": n, "limit": limit, "mark": mark, "line": lines[n]}).object_id
                    save()
                    going.append(n)
                if full and not going:
                    raise Ended("the limit leaves no room")
                save()
                trouble = 0
            except Ended:
                raise
            except Exception as e:
                trouble += 1
                print("trouble", repr(e)[:300], flush=True)
                if trouble > 40:
                    raise
            time.sleep(20)

    def prices():
        """Middle dollars of a flop with its three pots, from what this part has solved."""
        by = {}
        for n, j in state["jobs"].items():
            if n.startswith(part + "/") and "cost" in j and not j.get("error"):
                by.setdefault(pot(n), []).append(j["cost"])
        return sum(sum(v) / len(v) for v in by.values())

    try:
        save()
        tell(f"part {part} begins; program {build.remote(mark)}")
        if part == "test":
            write(here / "1" / "jobs.jsonl", pathlib.Path("/kit/data/test.jsonl").read_text())
            solve_all(1)
            tell("test solved")
            return
        for f in pathlib.Path("/kit/data").rglob("*"):
            to = here / f.relative_to("/kit/data")
            if f.is_file() and f.name not in ("pairs.bin", "test.jsonl") and not to.exists():
                to.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy(f, to)
        good = False
        for k in range(1, 4 * LAPS[1] + 1):
            if not (here / str(k) / "done").exists():
                if not (here / str(k) / "jobs.jsonl").exists():
                    step("jobs", k)
                solve_all(k)
                write(here / str(k) / "done", "")
                flops = 12 * len(about["openers"].split())
                rest = max(0, 4 * LAPS[0] - k) * flops * prices() + 36 * len(about["openers"].split()) * prices()
                tell(f"round {k} done; a flop ${prices():.4f}, still to come at least about ${rest:.2f}")
                if spent(state) + rest > limit:
                    raise Ended("what is still to come would not fit the limit")
            if k % 4 == 0 and k >= 4 * LAPS[0] and step("settle", k) == 0:
                good = True
                break
        if not good:
            raise Ended("not settled after the last lap: no ranges")
        solve_all("judge")
        step("judge", "/kit/bot/eval/bb-sizes-marks.tsv")
        tell("ENDED: all done")
    except Ended as e:
        tell(f"ENDED: {e}")


def kit(to, data):
    """What is uploaded, and nothing else."""
    root = HERE.parents[2]
    sys.path.insert(0, str(root / "trainer/engine/cloud"))
    import guard
    if to.exists():
        sys.exit("that folder is there already")
    src, app_ = to / "source", to / "app"
    for f in ("bot/Cargo.toml", "bot/exact/Cargo.toml", "bot/exact/build.rs", "trainer/engine/Cargo.toml", "trainer/engine/Cargo.lock", "trainer/engine/examples/pairflops.rs"):
        (src / f).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(root / f, src / f)
    for f in ("bot/src", "bot/exact/src", "trainer/engine/src"):
        shutil.copytree(root / f, src / f)
    for f in ("bot/eval/ranges-3bb/step.mjs", "bot/eval/ranges-3bb/game.mjs", "bot/eval/ranges-3bb/lib.mjs", "bot/eval/bb-sizes-marks.tsv", "trainer/flop-set.mjs", "trainer/library.json", "trainer/web/js/cards.js"):
        (app_ / f).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(root / f, app_ / f)
    for f in ("bot", "trainer"):
        (app_ / f / "package.json").write_text('{"type": "module"}')
    openers = os.environ.get("OPENERS", "btn")
    (app_ / "data/0").mkdir(parents=True)
    for f in ("pairs.bin", "flops.json", "test.jsonl", *(f"open-{o}.txt" for o in openers.split()), *(f"0/{o}-{t}.json" for o in openers.split() for t in ("c", "r3", "r4"))):
        shutil.copy(data / f, app_ / "data" / f)
    h = hashlib.sha256()
    for f in sorted(src.rglob("*")):
        if f.is_file():
            h.update(str(f.relative_to(src)).encode() + f.read_bytes())
    (app_ / "about.json").write_text(json.dumps({"mark": h.hexdigest()[:16], "openers": openers, "extra": json.loads(os.environ.get("EXTRA", "{}"))}))
    bad = guard.private([to, __file__])
    if bad:
        shutil.rmtree(to)
        sys.exit("NOT to be uploaded:\n" + "\n".join(bad))
    print((app_ / "about.json").read_text(), "nothing private found")
    to.with_name(to.name + ".passed").write_text(digest(to))


def account():
    text = subprocess.run([TOOL, "billing", "summary"], capture_output=True, text=True, timeout=90).stdout
    return [float(re.search(k + r" Cost:\s+\$?(-?[\d.,]+)", text)[1].replace(",", "")) for k in ("Metered", "Billed")]


if __name__ == "__main__":
    TOOL = str(pathlib.Path(sys.executable).parent / "modal")
    a = sys.argv[1:] or [""]
    if a[0] == "deploy":
        folder = pathlib.Path(a[1]).resolve()
        kit(folder, pathlib.Path(a[2]))
        sys.exit(subprocess.run([TOOL, "deploy", __file__], env={**os.environ, "R3_KIT": str(folder)}).returncode)
    elif a[0] == "start" and a[1] in LIMITS:
        metered, billed = account()
        if billed > 0 or metered + LIMITS[a[1]] > ACCOUNT:
            sys.exit(f"NOT started: metered {metered}, billed {billed}")
        print("metered", metered, "billed", billed, "| call", modal.Function.from_name(NAME, "drive").spawn(a[1]).object_id, "is out; it goes on without this computer")
    elif a[0] == "get":
        sys.exit(subprocess.run([TOOL, "volume", "get", "--force", NAME, "run", a[1]]).returncode)
    elif a[0] == "watch":
        while True:
            try:
                metered, billed = account()
                print(time.strftime("%H:%M"), metered, billed, flush=True)
                if billed > 0 or metered > ACCOUNT:
                    subprocess.run([TOOL, "app", "stop", NAME])
                    sys.exit("STOPPED by the account")
            except (TypeError, subprocess.SubprocessError) as e:
                print("no answer", repr(e)[:100], flush=True)
            time.sleep(600)
    else:
        sys.exit(__doc__)
