#!/usr/bin/env python3
"""The library program on Modal, pilot step 1: does it build on Linux x86, is it right, how fast is it and what does it need?

    python package.py PACK_DIR ../../web/data/preflop.bin
    python library_app.py PACK_DIR                 prints the plan and the most it can cost. Starts nothing
    python library_app.py PACK_DIR --go OUT_DIR    builds and solves; files, record.jsonl and summary.json land in OUT_DIR
    python library_app.py PACK_DIR --go OUT_DIR --again RUN    goes on with an earlier run, with what is left of its starts

    python library_app.py PACK_DIR --just btn-bb5-ThTc6c [--go OUT_DIR]    builds and solves only this one of the five; refused above $0.60

Use the Python of the environment that has `modal`. `modal run` is refused: it would build the image before the cost is worked out.

Five flops of different kinds, each in a container of its own with 4 threads; the smallest again with 2 and with 6 threads. Plain functions
that may be pre-empted: no Sandboxes, GPU, schedule, web address, region or deployment. Everything has hard limits, see WORK below.
"""
import json, os, pathlib, subprocess, sys, time

import modal

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import guard

LOCAL = modal.is_local()
# Set below before the app is opened; a container never needs it.
PACK = pathlib.Path(os.environ.get("LIBRARY_PACK", "/nothing-packed"))
if LOCAL and __name__ != "__main__":
    raise SystemExit("start this with `python library_app.py`, which works out the cost first")
if LOCAL and len(sys.argv) > 1 and not sys.argv[1].startswith("-"):
    PACK = pathlib.Path(sys.argv[1]).resolve()

MOST_DOLLARS = 1.50
RUST = "1.100.1"  # as on the Mac
STARTS = 2  # of one job, whatever the reason for a second one
STARTUP = 120
BUILD_S, BIG_S, USUAL_S, SMALL_S = 900, 1800, 900, 480
# (matchup, flop, step of the plan). The first has its turns stored too and is the slowest kind there is.
BIG = ("btn-bb", "Jh7s4s", 1)  # 2.5 bb open, big blind calls; two suits; 320 turn decisions
USUAL = [
    ("co-btn", "8c5s3h", 1),  # called in position; three suits
    ("btn-bb5", "ThTc6c", 4),  # 5 bb open, big blind calls; a pair; turns too
    ("sb-bb", "Qc8c5c", 5),  # blind against blind; one suit
    ("btn-bb3", "AcQd2d", 11),  # 3-bet pot
]
SMALL = ("btn-bb3", "AcQd2d", 11)
CORES, MEMORY = 4, (6144, 8192)  # MiB asked for, and the hard limit
SMALL_MEMORY = (2048, 3072)
WORK = [
    # The build of the image (a small Linux and the Rust compiler) cannot be given limits: a guess on the high side.
    guard.Work("image, a guess on the high side", 1, 16, 8, 600),
    guard.Work("compiling the program", 1, CORES, 6, BUILD_S + STARTUP, STARTS),
    guard.Work("the largest flop", 1, CORES, 8, BIG_S + STARTUP, STARTS),
    guard.Work("four other flops", len(USUAL), CORES, 8, USUAL_S + STARTUP, STARTS),
    guard.Work("one flop with 2 threads", 1, 2, 3, SMALL_S + STARTUP, STARTS),
    guard.Work("one flop with 6 threads", 1, 6, 3, SMALL_S + STARTUP, STARTS),
]

# Where things are in a container. The test puts them elsewhere.
STORE, KIT, TMP = pathlib.Path("/store"), pathlib.Path("/work"), pathlib.Path("/tmp")

app = modal.App("library-pilot")
store = modal.Volume.from_name("library-pilot", create_if_missing=True, version=2)
base = modal.Image.debian_slim(python_version="3.13")
rust = (
    base.apt_install("gcc", "libc6-dev", "curl", "ca-certificates")
    .run_commands(
        "curl -fsSL https://static.rust-lang.org/rustup/dist/x86_64-unknown-linux-gnu/rustup-init -o /tmp/rustup-init",
        "cd /tmp && curl -fsSL https://static.rust-lang.org/rustup/dist/x86_64-unknown-linux-gnu/rustup-init.sha256 | sed 's#[ *].*#  /tmp/rustup-init#' | sha256sum -c",
        f"chmod +x /tmp/rustup-init && /tmp/rustup-init -y --profile minimal --default-toolchain {RUST} && rm /tmp/rustup-init",
    )
    .add_local_file(HERE / "guard.py", "/root/guard.py")
    .add_local_dir(PACK / "source", "/source")
)
work = (
    base.add_local_file(HERE / "guard.py", "/root/guard.py")
    .add_local_file(HERE / "run_library.py", "/work/run_library.py")
    .add_local_file(PACK / "source/trainer/library.json", "/work/library.json")
    .add_local_file(PACK / "preflop.bin", "/work/preflop.bin")
)
# One input a container and gone at once, so that nothing is paid for while it waits. Together never more than five.
common = dict(volumes={"/store": store}, retries=1, startup_timeout=STARTUP, single_use_containers=True, scaledown_window=2)


def machine():
    with open("/proc/cpuinfo") as f:
        t = f.read()
    line = lambda k: next((l.split(":", 1)[1].strip() for l in t.splitlines() if l.startswith(k)), "")
    return {"cpu": line("model name"), "avx2": " avx2 " in f" {line('flags')} ", "where": os.environ.get("MODAL_CLOUD_PROVIDER", "") + " " + os.environ.get("MODAL_REGION", "")}


@app.function(image=rust, cpu=(CORES, CORES), memory=(4096, 6144), timeout=BUILD_S, max_containers=1, **common)
def build(run):
    """Compiles the program into the Volume."""
    at = STORE / run
    if (at / "library").exists():
        return json.loads((at / "build.json").read_text())
    if not guard.begin(at, "build", store.commit, STARTS):
        return {"error": "started often enough"}
    t = time.monotonic()
    # Set here, the flags take the place of all .cargo/config.toml: AVX2 and what came with it, not whatever this machine has.
    env = {**os.environ, "PATH": "/root/.cargo/bin:" + os.environ["PATH"], "RUSTFLAGS": "-C target-cpu=x86-64-v3", "CARGO_TARGET_DIR": "/tmp/target", "CARGO_BUILD_JOBS": str(CORES)}
    r = subprocess.run(["cargo", "build", "--release", "--locked", "--bin", "library"], cwd="/source/trainer/engine", env=env, capture_output=True, text=True, timeout=BUILD_S - 60)
    if r.returncode:
        return {"error": r.stderr[-3000:]}
    program = pathlib.Path("/tmp/target/release/library").read_bytes()
    (at / "library.new").write_bytes(program)
    about = {**machine(), "seconds": round(time.monotonic() - t, 1), "bytes": len(program), "rust": subprocess.run(["rustc", "-V"], env=env, capture_output=True, text=True).stdout.strip()}
    (at / "build.json").write_text(json.dumps(about))
    os.replace(at / "library.new", at / "library")
    store.commit()
    return about


def solve(run, spot, md5, threads, seconds):
    match, flop, step = spot
    job = f"{match}-{flop}-{threads}"
    at = STORE / run
    kept = at / job
    if (kept / "record.jsonl").exists() and '"end": "done"' in (kept / "record.jsonl").read_text():
        return give(job, kept)
    m = machine()
    if not m["avx2"]:
        return {"job": job, "error": f"no AVX2 on {m}"}
    if not guard.begin(at, job, store.commit, STARTS):
        return {"job": job, "error": "started often enough", **m}
    program = TMP / "library"
    program.write_bytes((at / "library").read_bytes())
    program.chmod(0o755)
    limit = seconds - 45  # ends by itself before Modal ends it, so that the record is kept
    small = threads != CORES
    r = subprocess.run(
        [sys.executable, str(KIT / "run_library.py"), "--program", str(program), "--charts", str(KIT / "preflop.bin"), "--charts-md5", md5, "--plan", str(KIT / "library.json"), "--out", str(TMP / "out"),
         "--steps", str(step), "--only", match, "--flops", flop, "--threads", str(threads), "--max-minutes", str(limit / 60), "--max-core-hours", str(limit * threads / 3600), "--kill-gb", "3" if small else "8", "--tries", "1"],
        capture_output=True, text=True)
    print(r.stdout, r.stderr, flush=True)
    kept.mkdir(parents=True, exist_ok=True)
    for f in [*(TMP / "out/flops").glob("*.bin"), *(TMP / "out/flops").glob("*.refused"), TMP / "out/record.jsonl", TMP / "out/last.log"]:
        if f.exists():
            (kept / f.name).write_bytes(f.read_bytes())
    (kept / "machine.json").write_text(json.dumps(m))
    store.commit()
    return give(job, kept)


def give(job, kept):
    rows = [json.loads(l) for l in (kept / "record.jsonl").read_text().splitlines()] if (kept / "record.jsonl").exists() else []
    return {"job": job, "rows": rows, **json.loads((kept / "machine.json").read_text()), "files": {f.name: f.read_bytes() for f in [*kept.glob("*.bin"), *kept.glob("*.refused")]}}


@app.function(image=work, cpu=(CORES, CORES), memory=MEMORY, timeout=BIG_S, max_containers=1, **common)
def big(run, md5):
    return solve(run, BIG, md5, CORES, BIG_S)


@app.function(image=work, cpu=(CORES, CORES), memory=MEMORY, timeout=USUAL_S, max_containers=4, **common)
def usual(run, spot, md5):
    return solve(run, spot, md5, CORES, USUAL_S)


@app.function(image=work, cpu=(2, 2), memory=SMALL_MEMORY, timeout=SMALL_S, max_containers=1, **common)
def two(run, md5):
    return solve(run, SMALL, md5, 2, SMALL_S)


@app.function(image=work, cpu=(6, 6), memory=SMALL_MEMORY, timeout=SMALL_S, max_containers=1, **common)
def six(run, md5):
    return solve(run, SMALL, md5, 6, SMALL_S)


def main(args):
    if not (PACK / "about.json").exists():
        sys.exit(__doc__)
    about = json.loads((PACK / "about.json").read_text())
    print(f"source {about['commit'][:7]}, charts {about['charts_md5']}, {about['files']} files, {about['bytes'] / 1e6:.1f} MB to upload")
    just = args[args.index("--just") + 1] if "--just" in args else None
    if just:
        one = [s for s in USUAL if f"{s[0]}-{s[1]}" == just]
        if not one:
            sys.exit("--just takes one of " + ", ".join(f"{m}-{f}" for m, f, _ in USUAL))
        work, most, first_one = [WORK[0], WORK[1], guard.Work("one flop", 1, CORES, 8, USUAL_S + STARTUP, STARTS)], 0.60, one[0]
    else:
        work, most, first_one = WORK, MOST_DOLLARS, USUAL[-1]
    for m, f, s in [first_one] if just else [BIG, *USUAL]:
        print(f"  {m} {f}, step {s}, {CORES} threads")
    if not just:
        print(f"  {SMALL[0]} {SMALL[1]} again with 2 and with 6 threads")
    bad = guard.private([PACK, *(HERE / f for f in ("guard.py", "run_library.py", "library_app.py"))])
    if bad:
        sys.exit("NOT to be uploaded:\n" + "\n".join(bad))
    guard.approve(work, most)
    if "--go" not in args:
        print("Nothing was started. --go OUT_DIR starts it.")
        return
    out = pathlib.Path(args[args.index("--go") + 1]).resolve()
    out.mkdir(parents=True, exist_ok=True)
    run = args[args.index("--again") + 1] if "--again" in args else time.strftime("%Y%m%d-%H%M%S")
    print("run", run, flush=True)
    t0, results = time.monotonic(), []

    def take(r):
        if isinstance(r, Exception):
            r = {"job": "?", "error": repr(r)}
        for name, b in r.pop("files", {}).items():
            folder = out / r["job"]
            folder.mkdir(exist_ok=True)
            (folder / name).write_bytes(b)
        results.append(r)
        (out / "summary.json").write_text(json.dumps({"run": run, "source": about, "built": built, "results": results}, indent=1))
        for row in r.get("rows") or [r]:
            print(json.dumps({"job": r["job"], **row, "where": r.get("where")}), flush=True)

    with app.run():
        built = build.remote(run)
        print("built", built, flush=True)
        if "error" in built:
            sys.exit("the program could not be built")
        # The smallest first and alone: if the program does not work there, the others are not started.
        first = next(iter(usual.starmap([(run, first_one, about["charts_md5"])], return_exceptions=True)))
        take(first)
        if isinstance(first, Exception) or not any(r["end"] == "done" for r in first.get("rows", [])):
            sys.exit("the first flop failed; the others were not started")
        if just:
            return
        large = big.spawn(run, about["charts_md5"])
        for r in usual.starmap([(run, s, about["charts_md5"]) for s in USUAL[:-1]], return_exceptions=True, order_outputs=False):
            take(r)
        for f in (two, six):
            try:
                take(f.remote(run, about["charts_md5"]))
            except Exception as e:
                take(e)
        try:
            take(large.get())
        except Exception as e:
            take(e)
    print(f"finished after {time.monotonic() - t0:.0f} s. What it cost: the usage page of the workspace, or `modal billing`.")


if __name__ == "__main__":
    main(sys.argv[2:])
