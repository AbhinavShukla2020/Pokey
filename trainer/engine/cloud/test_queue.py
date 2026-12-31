#!/usr/bin/env python3
"""Checks the list of a growing library and its batches here, with invented containers. Contacts nobody.   python test_queue.py PACK PROGRAM"""
import asyncio, contextlib, hashlib, json, pathlib, subprocess, sys, tempfile

pack, program = (pathlib.Path(x).resolve() for x in sys.argv[1:3])
here = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(here))
tmp = pathlib.Path(tempfile.mkdtemp())
make = lambda f, *more: subprocess.run([sys.executable, str(here / "make_queue.py"), str(pack), str(program), str(f), *more], capture_output=True, text=True)

# A list: common pots first, no flop twice, and adding leaves what is there alone.
f = tmp / "q.jsonl"
r = make(f, "--pots", "live", "--menu", "three", "--lines", "400", "--per-batch", "200", "--without", "limp-bb")
assert r.returncode == 0, r.stderr
rows = [json.loads(l) for l in f.read_text().splitlines()]
lines = [x for x in rows if "pot" in x]
assert len(lines) == 400 and len({(x["pot"], x["flop"]) for x in lines}) == 400 and rows[1]["batch"] == 1
assert lines[0] == {"pot": "utg-bb5", "flop": "Jh7s4s", "turns": True} and [x["pot"] for x in lines[:24]] == ["utg-bb5"] * 12 + ["sb-bb5"] * 12
before = f.read_text()
assert make(f, "--pots", "live", "--menu", "three", "--lines", "450", "--without", "limp-bb").returncode == 0
assert f.read_text().startswith(before) and '"batch": 3' in f.read_text()[len(before):]
again = f.read_text()
assert make(f, "--pots", "live", "--menu", "river2", "--lines", "500", "--without", "limp-bb").returncode and f.read_text() == again
assert make(tmp / "x.jsonl", "--pots", "standard", "--menu", "three", "--lines", "100").returncode and not (tmp / "x.jsonl").exists(), "a pot that fits nowhere has to be left out by name"

# Batches with invented containers.
about = json.loads(f.read_text().splitlines()[0])
g = tmp / "small.jsonl"
rows = [about, {"batch": 1, "most": 4}, *({"pot": p, "flop": x} for p in ("utg-bb5", "utg-bb35") for x in ("Jh7s4s", "8c5s3h", "AcJsTs")), {"batch": 2, "most": 0.6}, *({"pot": "utg-bb5", "flop": x} for x in ("ThTc6c", "As6d2h", "KsJh4c", "9d8h6h"))]
g.write_text("".join(json.dumps(x) + "\n" for x in rows))
calls, refuse = [], set()


def run(out, *args, file=g, checked=True):
    sys.argv = ["rest_app.py", str(pack), str(file)]
    A = {"__name__": "__main__", "__file__": str(here / "rest_app.py")}
    exec(compile((here / "rest_app.py").read_text().replace('if __name__ == "__main__":\n    main(sys.argv[1:])\n', ""), "rest_app.py", "exec"), A)

    def fake(kind):
        class C:
            class remote:
                @staticmethod
                async def aio(job):
                    name, b = f"{job['match']}-{job['flop']}", job["flop"].encode()
                    calls.append((name, kind, job))
                    if name in refuse:
                        return {"name": name, "seconds": 60, "starts": 1, "files": {name + ".refused": b}, "rows": [{"end": "refused"}]}
                    return {"name": name, "seconds": 60, "starts": 1, "files": {name + ".bin": b}, "rows": [{"end": "done", "sha256": hashlib.sha256(b).hexdigest()}]}
        return C

    A["CALL"].update({k: fake(k) for k in A["KINDS"]})
    A["app"] = type("App", (), {"run": lambda s: contextlib.nullcontext()})()
    A["checks"] = lambda d: checked
    calls.clear()
    try:
        A["main"]([str(pack), str(file), "--local-program", str(program), "--program-run", "r", "--program-sum", "s", "--go", str(out), *args])
    except SystemExit as e:
        return e.code
    return "nothing"


out = tmp / "out"
refuse.add("utg-bb5-8c5s3h")
assert run(out, "--batch", "1") == 1  # one was refused, so not all is well
assert [c[0] for c in calls][:2] == ["utg-bb5-Jh7s4s", "utg-bb5-8c5s3h"] and len(calls) == 6
j = calls[0][2]
assert j["list"]["matches"] == {"utg-bb5": about["pots"]["utg-bb5"]} and "--menu three" in j["more"] and "--turn-target" in j["more"]
assert len(list((out / "flops").glob("*.bin"))) == 5 and [x.name for x in (out / "refused").iterdir()] == ["utg-bb5-8c5s3h.refused"]
assert run(out, "--batch", "1") == "nothing" and not calls, "a flop that is there or was refused is not solved again"
assert "limit" in str(run(out, "--batch", "2", "--most", "0.01")) and not calls
assert run(out, "--batch", "2") in (0, 1) and 0 < len(calls) <= 4
paid = {}
for l in (out / "ledger-2.jsonl").read_text().splitlines():
    r = json.loads(l)
    paid[r["id"]] = r["dollars"]
assert sum(paid.values()) <= 0.6 and (out / "ledger-1.jsonl").exists()
# Another menu, other charts, another program: turned away.
for k, v in (("menu", "river2"), ("turn_target", 0.002), ("library", "other")):
    h = tmp / f"{k}.jsonl"
    h.write_text("".join(json.dumps(x) + "\n" for x in [{**about, k: v}, *rows[1:7], {"pot": "utg-bb5", "flop": "ThTc6c"}, {"pot": "utg-bb5", "flop": "Qc8c5c"}]))
    assert "another library" in str(run(out, "--batch", "1", file=h)) and not calls, k
h.write_text("".join(json.dumps(x) + "\n" for x in [{**about, "charts": "0" * 32}, *rows[1:]]))
assert "other charts" in str(run(out, "--batch", "1", file=h))
# A check that fails stops everything after it.
bad = tmp / "bad"
refuse.clear()
assert run(bad, "--batch", "1", checked=False) == 1 and (bad / "stop").exists()
assert run(bad, "--batch", "2") == 1 and not calls
print("all good; files in", tmp)
