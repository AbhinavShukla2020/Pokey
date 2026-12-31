#!/usr/bin/env python3
"""The finer solves of size-late.mjs on Modal: the app's own solver (wasm in node), one street a container. Plan: SIZE-LATE.md

    python size-late-app.py PACK FILE.jsonl deal:HALF:STREET:SEED:COUNT --go            PACK with the whole of trainer/web: Practice's deals
    python size-late-app.py PACK FILE.jsonl REF [--only N] [--limit 4] --go       PACK: the few files the solver needs; FILE: what `size-late.mjs deal` wrote

Every result is written to FILE.REF.jsonl here as it comes, and to the Volume; what is there is not solved again. Without --go nothing starts.
Where the money stops: (1) a batch begins only while all seconds used so far (kept in PACK/../used.json) and the batch at its hard time limit fit --limit;
(2) nothing is tried twice; (3) before each batch the account is asked: over ACCOUNT, or anything billed, and it ends. The app is not detached: it ends with this program.
"""
import json, pathlib, re, subprocess, sys, time

import modal

LOCAL = modal.is_local()
NAME, ACCOUNT = "size-late", 200.0
CORES, GIB, RATE = 2, 2, 2 * 0.0473 + 2 * 0.0080
SECONDS, BATCH = 900, 60
PACK = pathlib.Path(sys.argv[1]).resolve() if LOCAL and len(sys.argv) > 1 else pathlib.Path("/none")
app = modal.App(NAME)
store = modal.Volume.from_name(NAME, create_if_missing=True, version=2)
N = "node-v24.19.0-linux-x64"
image = (
    modal.Image.debian_slim(python_version="3.13").apt_install("curl", "ca-certificates", "xz-utils")
    .run_commands(f"cd /tmp && curl -fsSLO https://nodejs.org/dist/v24.19.0/{N}.tar.xz && curl -fsSL https://nodejs.org/dist/v24.19.0/SHASUMS256.txt | grep ' {N}.tar.xz$' | sha256sum -c && tar xf {N}.tar.xz -C /opt && ln -s /opt/{N}/bin/node /usr/local/bin/node && rm {N}.tar.xz")
    .add_local_dir(PACK, "/pack")
)


@app.function(image=image, cpu=(CORES, CORES), memory=(GIB * 1024, GIB * 1024), timeout=SECONDS, retries=0, max_containers=BATCH, scaledown_window=2, volumes={"/store": store})
def solve(job):
    line, ref, tag = job
    t = time.time()
    at = pathlib.Path("/tmp/one.jsonl")
    at.write_text(line + "\n")
    out = pathlib.Path(f"/tmp/one.{ref}.jsonl")
    out.unlink(missing_ok=True)
    r = subprocess.run(["node", "bot/eval/size-late.mjs", "fine", str(at), ref], cwd="/pack", env={"PATH": "/usr/local/bin:/usr/bin:/bin", "ELSEWHERE": "1", "CORES": "2"}, capture_output=True, text=True)
    text = out.read_text() if out.exists() else ""
    if text:
        f = pathlib.Path("/store") / f"{tag}.{ref}.json"
        f.write_text(text)
        store.commit()
    return {"tag": tag, "text": text, "said": (r.stdout + r.stderr)[-400:], "seconds": time.time() - t}


@app.function(image=image, cpu=(CORES, CORES), memory=(GIB * 1024, GIB * 1024), timeout=SECONDS, retries=0, max_containers=BATCH, scaledown_window=2)
def deal(job):
    """Some deals of Practice: (half, street, seed, first, last + 1). The same numbers give the same deals as on the Mac."""
    half, street, seed, a, b = job
    t = time.time()
    out = pathlib.Path("/tmp/dealt.jsonl")
    out.unlink(missing_ok=True)
    r = subprocess.run(["node", "bot/eval/size-late.mjs", "deal", str(out), half, str(street), str(b), seed], cwd="/pack", env={"PATH": "/usr/local/bin:/usr/bin:/bin", "ELSEWHERE": "1", "CORES": "2", "USED": "bot/eval/size-late-out/used-flops.json" if seed != "one" else "", "FROM": str(a), "PART": str((SECONDS - 200) * 1000)}, capture_output=True, text=True)
    return {"tag": f"{half}-{street}-{a}", "text": out.read_text() if out.exists() else "", "said": (r.stdout + r.stderr)[-300:], "seconds": time.time() - t}


def account():
    tool = str(pathlib.Path(sys.executable).parent / "modal")
    text = subprocess.run([tool, "billing", "summary"], capture_output=True, text=True, timeout=90).stdout
    return [float(re.search(k + r" Cost:\s+\$?(-?[\d.,]+)", text)[1].replace(",", "")) for k in ("Metered", "Billed")]


if __name__ == "__main__":
    opt = lambda k, d: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
    src, ref, limit = pathlib.Path(sys.argv[2]), sys.argv[3], min(5.6, float(opt("--limit", 5.6)))  # $1.62 of it was used for the sizes
    to = src.with_suffix(f".{ref}.jsonl")
    note = PACK.parent / "used.json"
    used = json.loads(note.read_text())["dollars"] if note.exists() else 0.0
    done = set() if ref.startswith("deal:") else {json.loads(l)["key"] for l in to.read_text().splitlines()} if to.exists() else set()
    jobs = []
    if ref.startswith("deal:"):  # deal:HALF:STREET:SEED:COUNT into FILE itself, five a container
        _, half, street, seed, n = ref.split(":")
        to = src
        there = {(r["half"], r["street"], r["i"]) for r in map(json.loads, src.read_text().splitlines())} if src.exists() else set()
        jobs = [(half, int(street), seed, a, a + 5) for a in range(0, int(n), 5) if any((half, int(street), i) not in there for i in range(a, a + 5))]
        keep = lambda text: "".join(l + "\n" for l in text.splitlines() if (lambda r: (r["half"], r["street"], r["i"]) not in there)(json.loads(l)))
    else:
      keep = lambda text: text
      for l in src.read_text().splitlines():
          r = json.loads(l)
          key = "|".join(str(r[k]) for k in ("seed", "half", "street", "i"))
          if key not in done and (ref == "A" or r["street"] == 3):
              jobs.append((l, ref, key.replace("|", "-")))
    jobs = jobs[: int(opt("--only", 10**6))]
    print(len(jobs), "to solve,", len(done), "there; used so far", round(used, 3))
    if "--go" not in sys.argv or not jobs:
        raise SystemExit
    with app.run():
        for k in range(0, len(jobs), BATCH):
            part = jobs[k : k + BATCH]
            metered, billed = account()
            print("account", metered, billed, "used", round(used, 3), flush=True)
            if billed > 0 or metered > ACCOUNT or used + len(part) * SECONDS / 3600 * RATE > limit:
                print("STOPPED by a limit, left:", len(jobs) - k)
                break
            for x in (deal if ref.startswith("deal:") else solve).map(part, order_outputs=False, return_exceptions=True):
                if isinstance(x, Exception):
                    used += SECONDS / 3600 * RATE
                    print("failed:", repr(x)[:200], flush=True)
                else:
                    used += (x["seconds"] + 8) / 3600 * RATE
                    if x["text"]:
                        with to.open("a") as f:
                            f.write(keep(x["text"]))
                    print(x["tag"], round(x["seconds"]), "s", x["said"].strip()[-200:], flush=True)
                note.write_text(json.dumps({"dollars": used}))
    print("used", round(used, 3), "account", account())
