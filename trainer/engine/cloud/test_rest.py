#!/usr/bin/env python3
"""Checks rest_app.py and merge.py here, with invented containers. Contacts nobody.   python test_rest.py PACK PROGRAM MAC_FLOPS"""
import asyncio, hashlib, json, pathlib, subprocess, sys, tempfile

pack, program, mac = (pathlib.Path(x).resolve() for x in sys.argv[1:4])
here = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(here))
tmp = pathlib.Path(tempfile.mkdtemp())
sys.argv = ["rest_app.py", str(pack)]
A = {"__name__": "__main__", "__file__": str(here / "rest_app.py")}
exec(compile((here / "rest_app.py").read_text().replace('if __name__ == "__main__":\n    main(sys.argv[1:])\n', ""), "rest_app.py", "exec"), A)
about = json.loads((pack / "about.json").read_text())
jobs = A["plan"](pack, A["sizes_of"](str(program), pack))
assert len(jobs) == 606 and not any(j["match"].startswith("limp") for j in jobs)
now, top, calls = 0, 0, []


def fake(kind, fails):
    class C:
        class remote:
            @staticmethod
            async def aio(job):
                global now, top
                now += 1
                top = max(top, now)
                calls.append(job["match"] + job["flop"])
                await asyncio.sleep(0.001)
                now -= 1
                if fails(len(calls)):
                    raise RuntimeError("container lost")
                b = job["flop"].encode()
                return {"name": f"{job['match']}-{job['flop']}", "seconds": 300, "starts": 1, "files": {f"{job['match']}-{job['flop']}.bin": b}, "rows": [{"end": "done", "sha256": hashlib.sha256(b).hexdigest()}]}
    return C


def play(name, limit, fails=lambda n: False, js=jobs):
    global calls
    calls = []
    out = tmp / name
    (out / "flops").mkdir(parents=True, exist_ok=True)
    A["CALL"].update({k: fake(k, fails) for k in A["KINDS"]})
    ok = asyncio.run(A["go"](js, out, "r", limit, about, ["x", "y"]))
    last = {}
    for l in (out / "ledger.jsonl").read_text().splitlines():
        r = json.loads(l)
        last[r["id"]] = r["dollars"]
        assert sum(last.values()) <= limit + 0.001, "the limit was passed"
    return ok, len(list((out / "flops").glob("*.bin"))), sum(last.values())


ok, n, spent = play("all", 100)
assert ok and n == 606 and top <= A["AT_ONCE"], (ok, n, top)
ok, n, spent = play("little", 3)
assert not ok and 5 < n < 606 and spent <= 3
before = n
ok, n, spent = play("little", 3)
assert n == before and not calls or spent <= 3, "went on although the money was used up"
ok, n, spent = play("broken", 100, lambda n: True)
assert not ok and n == 0 and len(calls) <= 8 + A["AT_ONCE"], "went on although everything failed"
# A launcher that was cut off: its start counts in full.
(tmp / "cut").mkdir()
(tmp / "cut/ledger.jsonl").write_text(json.dumps({"id": "a@1", "dollars": 2.95, "end": "started"}) + "\n")
ok, n, _ = play("cut", 3)
assert n == 0 and not calls

# The code of a container with a small flop, in folders of this computer. The store is a Volume in the cloud.
A["STORE"], A["KIT"], A["TMP"] = tmp / "store", tmp / "kit", tmp / "ctmp"
g = A["solve"].__globals__
real_open = open
for d in (A["STORE"] / "pilot", A["KIT"], A["TMP"]):
    d.mkdir(parents=True)
(A["STORE"] / "pilot/library").write_bytes(program.read_bytes())
for f, to in ((here / "run_library.py", "run_library.py"), (pack / "preflop.bin", "preflop.bin"), (pack / "source/trainer/library.json", "library.json")):
    (A["KIT"] / to).write_bytes(f.read_bytes())
g["store"] = type("V", (), {"commit": lambda s: None})()
(tmp / "cpu").write_text("flags : fpu avx avx2 fma\n")
g["open"] = lambda p, *a, **k: real_open(tmp / "cpu" if p == "/proc/cpuinfo" else p, *a, **k)
g["threads"] = lambda kind: 1
job = {"run": "r", "program": ["pilot", hashlib.sha256(program.read_bytes()).hexdigest()[:16]], "charts": about["charts_md5"], "match": "btn-bb4", "flop": "Jh7s4s", "step": 12, "tag": "small"}
assert "not the program" in A["solve"]("small", {**job, "program": ["pilot", "0"]})["error"]
r = A["solve"]("small", job)
assert r["starts"] == 1 and r["rows"][-1]["end"] == "done" and list(r["files"]) == ["btn-bb4-Jh7s4s.bin"], r
assert A["solve"]("small", job)["files"] == r["files"]

# Together: good files pass, a changed one does not.
c = tmp / "cloud"
c.mkdir()
(c / "btn-bb4-Jh7s4s.bin").write_bytes(r["files"]["btn-bb4-Jh7s4s.bin"])
merge = lambda new, *more: subprocess.run([sys.executable, str(here / "merge.py"), str(pack), str(program), str(mac), str(c), str(tmp / new), *more], capture_output=True, text=True)
m = merge("m1", "--part")
assert m.returncode == 0 and "every file is good" in m.stdout, m.stdout + m.stderr
print(m.stdout)
assert "missing" in merge("m2").stdout and merge("m3").returncode == 1
(c / "btn-bb4-8c5s3h.bin").write_bytes(r["files"]["btn-bb4-Jh7s4s.bin"])
m = merge("m4", "--part")
assert m.returncode == 1 and "btn-bb4-8c5s3h.bin: name" in m.stdout
print("all good; files in", tmp)
