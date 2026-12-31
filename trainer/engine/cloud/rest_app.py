#!/usr/bin/env python3
"""The rest of the two-player flop library on Modal: every flop of the plan that this computer has not finished.

    python rest_app.py PACK MAC_FLOPS                          the plan, the time it should take and what it can cost. Starts nothing
    python rest_app.py PACK MAC_FLOPS --batch 1 --go OUT       solves the flops of step 1 of the plan into OUT, a folder of its own
    python rest_app.py PACK MAC_FLOPS --batch all --go OUT     all that are left, OUT may be the same folder: what is there is not solved again

Every line needs --local-program PROGRAM too, the packed source built for this computer: it says how big each pot is.
--redo a,b (or all) solves flops again that the Mac has, to compare the two machines; --target 0.00098 stops a little later than usual, for the same purpose.
--roomy gives twice the time, for flops that failed for want of it. A file OUT/stop lets what runs finish and starts nothing more.

A library that grows: python rest_app.py PACK QUEUE.jsonl --local-program PROGRAM --batch 3 [--go OUT]     (queue.py makes and explains the list)
The list holds the pots, the flops in order of priority and batches with a limit in dollars each. A batch ends with three checks of every file; if one fails,
OUT/stop is made and nothing more starts until somebody has looked. OUT/library.json says which bets, charts, program and exactness the folder is for,
and another list, program or menu is turned away.

The same command goes on after a stop. It uses the program that the pilot built (--program-run), checked by its checksum, with the same charts and settings as
the Mac's own run. The money is kept in OUT/ledger.jsonl and is limited twice: before a flop is started, all that was spent in OUT, the most that everything
under way can still cost and the most that this flop can cost have to fit under --most together. So the limit holds whatever happens, restarts included.
"""
import asyncio, gzip, hashlib, json, os, pathlib, re, struct, subprocess, sys, threading, time

import modal

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import guard, price
from price import KINDS, MAX_GB, THREADS, expect_listed, rate, single, sizes_of, threads

LOCAL = modal.is_local()
if LOCAL and __name__ != "__main__":
    raise SystemExit("start this with `python rest_app.py`, which works out the cost first")
BUMP = "--roomy" in sys.argv  # for flops that ran out of time or memory: kinds with twice the time
TARGET = sys.argv[sys.argv.index("--target") + 1] if "--target" in sys.argv else None
QUEUE = pathlib.Path(sys.argv[2]).resolve() if LOCAL and len(sys.argv) > 2 and sys.argv[2].endswith(".jsonl") else None
# In a container the arguments are gone; the functions of a queue have to be there all the same.
QUEUED = bool(QUEUE) or not LOCAL
PACK = pathlib.Path(sys.argv[1]).resolve() if LOCAL and len(sys.argv) > 1 else pathlib.Path("/nothing-packed")

MOST_DOLLARS = 16.0
PER_CORE = int(sys.argv[sys.argv.index("--per-core") + 1]) if "--per-core" in sys.argv else 1  # threads for a core that is paid for
AT_ONCE = int(sys.argv[sys.argv.index("--at-once") + 1]) if "--at-once" in sys.argv else 36  # calls under way. A container that ends and one that starts can overlap for a moment: this keeps them under 40
STARTS = 2
# Machines are taken away more often than they were: 3 of the first 8 long solves lost theirs. A flop of a queue keeps its tables every few minutes and may start
# this often; the time of all its starts together is limited, not that of one.
MORE_STARTS, SAVE_MINUTES = 8, 5
STARTUP = 120
# Steps of the plan in the order of the Mac's run (run.sh). The two limped pots are left out as there: they need more than 6 GB even with 16 bits.
STEPS, LEFT_OUT = [1, 10, 5, 4, 3, 7, 11, 12, 9, 8], {"limper-bb", "limp-bb"}
# From the pilot: seconds of processor for a gigabyte of 32-bit tables and a round, and threads really at work of 4. From the Mac: rounds.
PER_GB_ROUND, BUSY, ROUNDS, TURNS = 0.49, 3.7, 475, 1.4
ROOM = price.ROOM
STORE, KIT, TMP = pathlib.Path("/store"), pathlib.Path("/work"), pathlib.Path("/tmp")
app = modal.App("library-rest")
store = modal.Volume.from_name("library-pilot", create_if_missing=True, version=2)
image = (
    modal.Image.debian_slim(python_version="3.13")
    .add_local_file(HERE / "guard.py", "/root/guard.py")
    .add_local_file(HERE / "price.py", "/root/price.py")
    .add_local_file(HERE / "run_library.py", "/work/run_library.py")
    .add_local_file(PACK / "source/trainer/library.json", "/work/library.json")
    .add_local_file(PACK / "preflop.bin", "/work/preflop.bin")
)


def limits(kind):
    ask, most, seconds = KINDS[kind]
    return dict(image=image, cpu=(threads(kind), threads(kind)), memory=(ask * 1024, most * 1024), timeout=seconds, startup_timeout=STARTUP, max_containers=AT_ONCE, volumes={"/store": store}, retries=1, single_use_containers=True, scaledown_window=2)


def solve(kind, job):
    """In a container: one flop. `job`: run, program (folder and checksum), charts, match, flop, step, tag."""
    t0 = time.monotonic()
    name = f"{job['match']}-{job['flop']}"
    at = STORE / job["run"]
    kept = at / name / job["tag"]
    old = kept / "record.jsonl"
    # A job of a queue brings its own plan of one flop.
    listed = KIT / "library.json"
    if job.get("list"):
        TMP.mkdir(exist_ok=True)
        listed = TMP / "list.json"
        listed.write_text(json.dumps(job["list"]))
        # Kept in the Volume, which stores what is written every few seconds: the next start goes on from there.
        if job.get("save"):
            kept.mkdir(parents=True, exist_ok=True)
            job["more"] += f" --save {kept / 'tables'} --save-minutes {SAVE_MINUTES}"
    count = at / "starts" / f"{name}-{job['tag']}.json"
    all_ = lambda: {"all": round(before + time.monotonic() - t0, 1)} if job.get("save") else {}
    before = 0.0
    end = lambda **x: {**all_(), "starts": json.loads(count.read_text())["starts"] if count.exists() else 0, "name": name, "seconds": round(time.monotonic() - t0, 1), "where": os.environ.get("MODAL_REGION", ""), **x}
    give = lambda: {"rows": [json.loads(l) for l in old.read_text().splitlines()], "files": {f.name: f.read_bytes() for f in [*kept.glob("*.bin"), *kept.glob("*.refused")]}}
    if old.exists() and '"end": "done"' in old.read_text():
        return end(**give())
    with open("/proc/cpuinfo") as f:
        if " avx2 " not in f.read().replace("\n", " "):
            return end(error="no AVX2 here")
    program = (STORE / job["program"][0] / "library").read_bytes()
    if hashlib.sha256(program).hexdigest()[:16] != job["program"][1]:
        return end(error="not the program of the pilot")
    if not guard.begin(at, f"{name}-{job['tag']}", store.commit, MORE_STARTS if job.get("save") else STARTS):
        return end(error="started often enough")
    clock = at / "starts" / f"{name}-{job['tag']}.seconds"
    before = float(clock.read_text()) if job.get("save") and clock.exists() else 0.0
    if job.get("save"):
        # Written down every half minute, for the next start and for the bill.
        def tick():
            while True:
                clock.write_text(str(round(before + time.monotonic() - t0, 1)))
                time.sleep(30)

        threading.Thread(target=tick, daemon=True).start()
    TMP.mkdir(exist_ok=True)
    (TMP / "library").write_bytes(program)
    (TMP / "library").chmod(0o755)
    limit = KINDS[kind][2] - 45 - before  # ends by itself before Modal ends it, so that the record is kept
    if limit < 60:
        return end(error="all its time is used up")
    out = TMP / f"out-{name}"
    r = subprocess.run(
        [sys.executable, str(KIT / "run_library.py"), "--program", str(TMP / "library"), "--charts", str(KIT / "preflop.bin"), "--charts-md5", job["charts"], "--plan", str(listed), "--out", str(out),
         "--steps", str(job["step"]), "--only", job["match"], "--flops", job["flop"], "--threads", str(threads(kind) * job.get("per_core", 1)), "--max-gb", str(job.get("max_gb", MAX_GB)), "--max-minutes", str(limit / 60), "--max-core-hours", str(limit * threads(kind) * job.get("per_core", 1) / 3600),
         "--kill-gb", str(KINDS[kind][1] * 1.0737 - 0.2), "--tries", "1", *(["--target", str(job["target"])] if job.get("target") else []), *([f"--more=--list {listed} {job['more']}"] if job.get("list") else [])],
        capture_output=True, text=True)
    print(r.stdout[-600:], r.stderr[-600:], flush=True)
    kept.mkdir(parents=True, exist_ok=True)
    for f in [*(out / "flops").glob("*.bin"), *(out / "flops").glob("*.refused"), out / "record.jsonl"]:
        if f.exists():
            (kept / f.name).write_bytes(f.read_bytes())
    if old.exists() and '"end": "done"' in old.read_text():
        for f in ("tables", "tables.new"):
            (kept / f).unlink(missing_ok=True)
    store.commit()
    return end(**(give() if old.exists() else {"error": (r.stderr or r.stdout)[-300:]}))


@app.function(**limits("small"))
def small(job):
    return solve("small", job)


@app.function(**limits("middle"))
def middle(job):
    return solve("middle", job)


@app.function(**limits("large"))
def large(job):
    return solve("large", job)


@app.function(**limits("longest"))
def longest(job):
    return solve("longest", job)


CALL = {"small": small, "middle": middle, "large": large, "longest": longest}
# The kinds of a queue, one function each: Modal fixes memory and time by function.
if QUEUED:
    for k in price.FINE:
        exec(f"def {k}(job):\n    return solve({k!r}, job)")
        CALL[k] = globals()[k] = app.function(**limits(k))(globals()[k])

def most(kind):
    """Dollars that a flop can cost at most."""
    if kind in price.FINE:
        return (KINDS[kind][2] + MORE_STARTS * (STARTUP / 2 + guard.SLACK)) / 3600 * rate(kind)
    return STARTS * (KINDS[kind][2] + STARTUP + guard.SLACK) / 3600 * rate(kind)



def head(file):
    b = gzip.decompress(file.read_bytes())
    n = struct.unpack("<I", b[:4])[0]
    return json.loads(b[4 : 4 + n]), len(b) - 4 - n


def queue(file):
    """(what the library is, batches, lines) of a list. Every line is checked; the order is the priority."""
    about, batches, jobs, seen = None, {}, [], set()
    for n, l in enumerate(file.read_text().splitlines(), 1):
        if not l.strip():
            continue
        x = json.loads(l)
        if about is None:
            about = x
            missing = {"library", "menu", "charts", "target", "turn_target", "pots"} - set(x)
            if missing:
                sys.exit(f"{file.name}: the first line lacks {sorted(missing)}")
        elif "batch" in x:
            if x["batch"] in batches or not x["most"] > 0:
                sys.exit(f"{file.name} line {n}: a batch twice, or without a limit")
            batches[x["batch"]] = x
            now = x["batch"]
        else:
            if not batches or x["pot"] not in about["pots"] or not re.fullmatch(r"([2-9TJQKA][cdhs]){3}", x["flop"]) or (x["pot"], x["flop"]) in seen:
                sys.exit(f"{file.name} line {n}: before the first batch, an unknown pot, not a flop, or there already")
            seen.add((x["pot"], x["flop"]))
            jobs.append(dict(match=x["pot"], flop=x["flop"], step=1, turns=bool(x.get("turns")), batch=now))
    return about, batches, jobs


def plan(pack, sizes):
    """Every flop the Mac's run would solve, in its order: match, flop, step, expected GB with 32 bits, turns stored too. `sizes`: GB by match, from the program."""
    p = json.loads((pack / "source/trainer/library.json").read_text())
    out, seen = [], set()
    for s in STEPS:
        st = p["steps"][s - 1]
        for k, flop in enumerate(p["flops"][: st["flops"]]):
            for m in st["matches"]:
                if m in sizes and m not in LEFT_OUT and (m, flop) not in seen:
                    seen.add((m, flop))
                    out.append(dict(match=m, flop=flop, step=s, gb=sizes[m], turns=k < p["turns"]["flops"] and m in p["turns"]["matches"]))
    return out


def expect(j):
    """Seconds with 4 threads; what the tables take; the kind of container."""
    took = PER_GB_ROUND * j["gb"] * ROUNDS / BUSY * (TURNS if j["turns"] else 1)
    held = j["gb"] if j["gb"] <= MAX_GB else j["gb"] / 2
    for kind, (_, gib, seconds) in KINDS.items():
        if held * 1.1 + 0.4 <= gib and took * ROOM * (2 if BUMP else 1) + 45 <= seconds:
            return took, held, kind
    if BUMP:
        return took, held, "longest"
    raise SystemExit(f"{j['match']} {j['flop']} fits nowhere: {held:.1f} GB, {took:.0f} s")


async def go(jobs, out, run, limit, about, program, listed=None):
    """`listed`: what a queue is for; then each batch has a ledger, and a limit, of its own."""
    ledger = out / (f"ledger-{jobs[0]['batch']}.jsonl" if listed else "ledger.jsonl")
    fits = (lambda j: expect_listed(j, listed["menu"], BUMP)) if listed else expect
    book = [json.loads(l) for l in ledger.read_text().splitlines()] if ledger.exists() else []
    # A start without an end is from a launcher that was cut off: it counts with all it could have cost.
    spent = {r["id"]: r["dollars"] for r in book}
    held, news, bad, t0 = {}, asyncio.Condition(), 0, time.monotonic()

    def note(**r):
        with open(ledger, "a") as f:
            f.write(json.dumps(r) + "\n")
            f.flush()
            os.fsync(f.fileno())
        spent[r["id"]] = r["dollars"]

    total = lambda: sum(spent.values())
    print(f"already in the ledger: ${total():.2f}", flush=True)
    left, n = list(jobs), len(jobs)

    async def one(j, id, kind):
        nonlocal bad
        try:
            more = {} if not listed else {"list": single(listed, j), "max_gb": 500, "save": True, "per_core": PER_CORE, "target": listed["target"], "tag": f"{listed['library']}-{kind}",
                "more": f"--wide-gb {MAX_GB} --turn-target {listed['turn_target']}" + (f" --menu {listed['menu']}" if listed["menu"] else "")}
            r = await CALL[kind].remote.aio({"run": run, "program": program, "charts": about["charts_md5"], "match": j["match"], "flop": j["flop"], "step": j["step"], "tag": kind + (f"-{TARGET}" if TARGET else ""), "target": TARGET, **more})
        except Exception as e:
            r = {"name": f"{j['match']}-{j['flop']}", "error": repr(e)[:300]}
        rows = r.get("rows") or [{}]
        good = rows[-1].get("end") == "done"
        for name, b in (r.get("files") or {}).items():
            if name.endswith(".refused"):
                (out / "refused").mkdir(exist_ok=True)
                (out / "refused" / name).write_bytes(b)
            if good and hashlib.sha256(b).hexdigest() == rows[-1]["sha256"]:
                (out / "flops" / (name + ".new")).write_bytes(b)
                os.replace(out / "flops" / (name + ".new"), out / "flops" / name)
        # An attempt that failed, or that lost a start on the way, counts with all it could have cost.
        # With saved tables the time of all starts is known.
        known = r.get("starts") and (r["starts"] <= 1 or "all" in r) and (good or "all" in r)
        paid = min(most(kind), (r.get("all", r.get("seconds")) + r["starts"] * (STARTUP / 4 + guard.SLACK)) / 3600 * rate(kind)) if known else most(kind)
        async with news:
            note(id=id, dollars=round(paid, 5), end="done" if good else str(r.get("error") or rows[-1].get("end")), name=r["name"], seconds=r.get("seconds"), **({"all": r["all"], "starts": r["starts"]} if "all" in r else {}), kind=kind, row={k: rows[-1].get(k) for k in ("wall_s", "cpu_s", "peak_gb", "tables_gb", "bits", "rounds", "percent_of_pot", "says")})
            del held[id]
            bad += not good
            x = rows[-1]
            print(f"{len(list((out / 'flops').glob('*.bin')))} there, {len(held)} under way, ${total() - sum(held.values()):.2f} spent, {time.monotonic() - t0:.0f} s | {r['name']} {'done' if good else 'FAILED ' + str(r.get('error') or x.get('end'))} {x.get('wall_s')} s, {x.get('rounds')} rounds, {x.get('percent_of_pot')}%, {x.get('peak_gb')} GB", flush=True)
            news.notify_all()

    tasks = set()
    async with news:
        while left:
            if bad >= 8 and bad * 10 > n - len(left):
                print("too many fail: nothing more is started", flush=True)
                break
            if (out / "stop").exists():
                print("there is a file stop: nothing more is started", flush=True)
                break
            j = left[0]
            kind = fits(j)[2]
            if len(held) < AT_ONCE and total() + most(kind) <= limit:
                left.pop(0)
                id = f"{j['match']}-{j['flop']}@{time.time():.3f}"
                note(id=id, dollars=round(most(kind), 5), end="started")
                held[id] = most(kind)
                t = asyncio.create_task(one(j, id, kind))
                tasks.add(t)
                t.add_done_callback(tasks.discard)
            elif held:
                await news.wait()
            else:
                print(f"the limit of ${limit:.2f} leaves no room for another flop; {len(left)} are left", flush=True)
                break
    if tasks:
        await asyncio.gather(*tasks)
    print(f"ended: {n - len(left)} started, {bad} failed, {len(left)} not started, at most ${total():.2f} spent, {time.monotonic() - t0:.0f} s", flush=True)
    return bad == 0 and not left


def checks(folder):
    """The three checks of every file: exactness and twins, bounds, mirror. True if all is well."""
    good = True
    for f in ("check.mjs", "bounds.mjs", "mirror.mjs"):
        r = subprocess.run(["node", str(HERE / f), str(folder)], capture_output=True, text=True)
        print(f"{f}: " + (r.stdout.strip().splitlines() or [r.stderr[-300:]])[-1], flush=True)
        good &= r.returncode == 0
    return good


def main_queue(args):
    """One batch of a list."""
    opt = lambda k, or_=None: args[args.index(k) + 1] if k in args else or_
    listed, batches, jobs = queue(QUEUE)
    charts = json.loads((PACK / "about.json").read_text())["charts_md5"]
    if listed["charts"] != charts:
        sys.exit("The list was made for other charts. Nothing was started.")
    if "--redo" in args or TARGET:
        sys.exit("--redo and --target are not for a list")
    print("counting the tables of every flop ..", flush=True)
    sizes = price.each_size(opt("--local-program"), PACK, listed, jobs, listed["menu"])
    lost = sorted({j["match"] for j in jobs if (j["match"], j["flop"]) not in sizes})
    if lost:
        print("NOT known to the charts, or too few hands, left out:", ", ".join(lost))
    out = pathlib.Path(opt("--go")).resolve() if "--go" in args else None
    at = pathlib.Path(opt("--there", str(out))).resolve() if out or "--there" in args else None
    there = {f.stem for f in (at / "flops").glob("*.bin")} if at else set()
    if at and "--again" not in args:
        there |= {f.stem for f in (at / "refused").glob("*.refused")}
    jobs = [{**j, "gb": sizes[j["match"], j["flop"]]} for j in jobs if (j["match"], j["flop"]) in sizes]
    fits = lambda j: expect_listed(j, listed["menu"], BUMP)
    cost = lambda js: sum((fits(j)[0] + 30) / 3600 * rate(fits(j)[2]) for j in js)
    print(f"library {listed['library']}: bets {listed['menu'] or 'as in library_sizes'}, {listed['target']} of the pot, turns {listed['turn_target']}, {len(jobs)} flops, {len(there)} there")
    for b, x in batches.items():
        js = [j for j in jobs if j["batch"] == b]
        left = [j for j in js if f"{j['match']}-{j['flop']}" not in there]
        print(f"  batch {b}: {len(js)} flops, {len(left)} to do, ${cost(left):.2f} expected, limit ${x['most']:.2f}, {sum(fits(j)[0] for j in left) / 3600:.1f} hours of machines. {x.get('why', '')}")
    if "--batch" not in args:
        return
    b = opt("--batch")
    b = int(b) if b.isdigit() else b
    if b not in batches:
        sys.exit("no such batch")
    todo = [j for j in jobs if j["batch"] == b and f"{j['match']}-{j['flop']}" not in there]
    if not todo:
        print("Nothing to do in this batch.")
        return
    limit = min(batches[b]["most"], float(opt("--most", 1e9)))
    if cost(todo) > limit:
        sys.exit("More is expected than the batch's limit allows. Nothing was started.")
    bad = guard.private([PACK, QUEUE, *(HERE / f for f in ("guard.py", "price.py", "run_library.py", "rest_app.py"))])
    if bad:
        sys.exit("NOT to be uploaded:\n" + "\n".join(bad))
    if not out:
        print("Nothing was started. --go OUT starts this batch.")
        return
    folder, sha = opt("--program-run"), opt("--program-sum")
    if not (folder and sha):
        sys.exit("--program-run and --program-sum name the program that was built and tried")
    (out / "flops").mkdir(parents=True, exist_ok=True)
    what = {k: listed[k] for k in ("library", "menu", "charts", "target", "turn_target")} | {"program": sha}
    mark = out / "library.json"
    if not mark.exists():
        if there or any((out / "flops").iterdir()):
            sys.exit(f"{out} has flops of something else")
        mark.write_text(json.dumps(what))
    if json.loads(mark.read_text()) != what:
        sys.exit(f"{out} is for another library: {mark.read_text()}")
    name = out / "run.txt"
    if not name.exists():
        name.write_text(f"{listed['library']}-" + time.strftime("%Y%m%d-%H%M%S"))
    with app.run():
        ok = asyncio.run(go(todo, out, name.read_text().strip(), limit, {"charts_md5": charts}, [folder, sha], listed))
    if not checks(out / "flops"):
        (out / "stop").write_text("a check failed: look at it before anything more is started\n")
        ok = False
    sys.exit(0 if ok else 1)


def main(args):
    if QUEUE:
        return main_queue(args)
    opt = lambda k, or_=None: args[args.index(k) + 1] if k in args else or_
    if len(args) < 2:
        sys.exit(__doc__)
    mac, batch, limit = pathlib.Path(args[1]), opt("--batch", "all"), min(float(opt("--most", MOST_DOLLARS)), MOST_DOLLARS)
    about = json.loads((PACK / "about.json").read_text())
    folder, sha = opt("--program-run", "20261226-202815"), opt("--program-sum", "fc9087c192e1ff69")
    out = pathlib.Path(opt("--go")).resolve() if "--go" in args else None
    redo = opt("--redo")
    there = {f.stem for d in [*([] if redo else [mac]), *([out / "flops"] if out and (out / "flops").exists() else [])] for f in d.glob("*.bin")}
    # A refused flop would only be refused again: it is looked at by hand.
    if out and (out / "refused").exists() and "--again" not in args:
        there |= {f.stem for f in (out / "refused").glob("*.refused")}
    for f in mac.glob("*.bin"):
        h, _ = head(f)
        if h["charts"] != about["charts_md5"]:
            sys.exit(f"{f} was made from other charts")
    jobs = plan(PACK, sizes_of(opt("--local-program"), PACK))
    every = len(jobs)
    if redo:
        names = {f.stem for f in mac.glob("*.bin")}
        names &= names if redo == "all" else set(redo.split(","))
        jobs = [j for j in jobs if f"{j['match']}-{j['flop']}" in names]
    elif TARGET:
        sys.exit("--target is only for --redo: the library has one target")
    jobs = [j for j in jobs if f"{j['match']}-{j['flop']}" not in there and (batch == "all" or j["step"] == int(batch))]
    kinds = {k: [j for j in jobs if expect(j)[2] == k] for k in KINDS}
    print(f"{every} flops in the plan, {len(there)} there, {len(jobs)} to do in batch {batch}; {THREADS} threads each, at most {AT_ONCE} at once")
    if not jobs:
        return
    likely = 0
    for k, js in kinds.items():
        if js:
            s = [expect(j)[0] for j in js]
            likely += sum((x + 30) / 3600 * rate(k) for x in s)
            print(f"  {k}: {len(js)} flops, {KINDS[k][1]} GiB, {KINDS[k][2]} s at most; {min(s):.0f} to {max(s):.0f} s expected; at most ${most(k):.3f} each")
    print(f"  expected ${likely:.2f}; if every flop took all its time twice ${sum(most(expect(j)[2]) for j in jobs):.2f}, which the ledger does not let happen")
    print(f"  hard limit ${limit:.2f} for all that is ever spent in one OUT folder", flush=True)
    bad = guard.private([PACK, *(HERE / f for f in ("guard.py", "price.py", "run_library.py", "rest_app.py"))])
    if bad:
        sys.exit("NOT to be uploaded:\n" + "\n".join(bad))
    if likely > limit:
        sys.exit("More is expected than the limit allows. Take one --batch at a time. Nothing was started.")
    if not out:
        print("Nothing was started. --go OUT starts it.")
        return
    if out == mac.resolve() or mac.resolve() in out.parents or out in mac.resolve().parents:
        sys.exit("OUT must be a folder of its own")
    (out / "flops").mkdir(parents=True, exist_ok=True)
    name = out / "run.txt"
    if not name.exists():
        name.write_text("rest-" + time.strftime("%Y%m%d-%H%M%S"))
    with app.run():
        ok = asyncio.run(go(jobs, out, name.read_text().strip(), limit, about, [folder, sha]))
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main(sys.argv[1:])
