#!/usr/bin/env python3
"""Checks the runner, the guard and the containers' own code on this computer. Contacts nobody; needs `modal` to be installed.

    python test_cloud.py PACK_DIR PROGRAM      PROGRAM: the packed source built for this computer
"""
import importlib.util, json, os, pathlib, signal, subprocess, sys, tempfile, time

pack, program = (pathlib.Path(x).resolve() for x in sys.argv[1:3])
here = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(here))
import guard

md5 = json.loads((pack / "about.json").read_text())["charts_md5"]
tmp = pathlib.Path(tempfile.mkdtemp())
spot = ["--steps", "12", "--only", "btn-bb4", "--flops", "Jh7s4s"]


def run(out, *more, wait=True, sum=md5, hours="0.5"):
    c = [sys.executable, str(here / "run_library.py"), "--program", str(program), "--charts", str(pack / "preflop.bin"), "--charts-md5", sum, "--plan", str(pack / "source/trainer/library.json"), "--out", str(tmp / out), "--threads", "1", "--max-core-hours", hours, "--beat", "0.2", *spot, *more]
    return subprocess.run(c, capture_output=True, text=True) if wait else subprocess.Popen(c, stdout=subprocess.PIPE, text=True)


record = lambda out: [json.loads(l) for l in (tmp / out / "record.jsonl").read_text().splitlines()]

# The wrong charts are not used.
r = run("charts", sum="0" * 32)
assert r.returncode and "charts" in r.stderr
# A budget is kept, also over several starts, and a killed flop leaves no file.
r = run("budget", hours=str(2 / 3600))
assert r.returncode == 3 and record("budget")[0]["end"] == "budget" and record("budget")[0]["cpu_s"] < 3.5, r.stdout + r.stderr
assert not list((tmp / "budget/flops").glob("*.bin"))
r = run("budget", hours=str(1 / 3600))
assert r.returncode == 3 and len(record("budget")) == 1, "ran although the budget was used up"
r = run("late", "--max-minutes", str(1.5 / 60), "--tries", "1")
assert record("late")[0]["end"] == "too long" and record("late")[0]["wall_s"] < 3
r = run("late", "--max-minutes", str(1.5 / 60), "--tries", "1")
assert len(record("late")) == 1, "tried more often than allowed"
# A runner that is killed outright leaves its attempt behind; the next one counts it. Only one runner works in a folder.
c = run("cut", wait=False)
time.sleep(2)
assert "another runner" in run("cut").stderr
inner = subprocess.run(["pgrep", "-P", str(c.pid)], capture_output=True, text=True).stdout.split()
c.kill()
[os.kill(int(p), signal.SIGKILL) for p in inner]
c.wait()
r = run("cut")
a, b = record("cut")
assert a["end"] == "cut off" and a["cpu_s"] > 1 and b["end"] == "done", r.stdout + r.stderr
assert b["rounds"] > 50 and b["percent_of_pot"] <= 0.1 and b["peak_gb"] > 0.05 and b["cpu_s"] > 1
print(json.dumps(b))
r = run("cut")
assert r.returncode == 0 and len(record("cut")) == 2, "solved again"
# A stop is asked for and obeyed.
(tmp / "stop").mkdir()
(tmp / "stop/stop").touch()
assert "stop file" in run("stop").stdout

# The guard.
w = guard.Work("x", 5, 4, 8, 3600 - guard.SLACK, 2)
assert abs(w.dollars() - 10 * (4 * 0.0473 + 8 * 0.008)) < 1e-9
try:
    guard.approve([w], 1.5)
    raise AssertionError("too dear and not refused")
except SystemExit:
    pass
assert [guard.begin(tmp / "g", "j", lambda: None, 2) for _ in range(3)] == [True, True, False]
(tmp / "p").mkdir()
(tmp / "p/a.txt").write_text(f"at {pathlib.Path.home()}/x")
(tmp / "p/b.txt").write_text("sk-" + "a1" * 20)
(tmp / "p/c.txt").write_text("nothing")
assert {pathlib.Path(x.split(": ")[0]).name for x in guard.private([tmp / "p"])} == {"a.txt", "b.txt"}

# The code of the containers, with folders of this computer in the place of theirs.
sys.argv = ["library_app.py", str(pack)]
spec = importlib.util.spec_from_file_location("__main__", here / "library_app.py")
app = importlib.util.module_from_spec(spec)
text = (here / "library_app.py").read_text().replace('if __name__ == "__main__":\n    main(sys.argv[2:])\n', "")
app.__dict__["__name__"], app.__dict__["__file__"] = "__main__", str(here / "library_app.py")
exec(compile(text, "library_app.py", "exec"), app.__dict__)
assert sum(w.dollars() for w in app.WORK) <= app.MOST_DOLLARS
app.STORE, app.KIT, app.TMP = tmp / "store", tmp / "kit", tmp / "ctmp"
for d in (app.STORE / "r", app.KIT, app.TMP):
    d.mkdir(parents=True)
(app.STORE / "r/library").write_bytes(program.read_bytes())
for f, to in ((here / "run_library.py", "run_library.py"), (pack / "preflop.bin", "preflop.bin"), (pack / "source/trainer/library.json", "library.json")):
    (app.KIT / to).write_bytes(f.read_bytes())
commits = []
app.store = type("V", (), {"commit": lambda self: commits.append(1)})()
app.machine = lambda: {"cpu": "test", "avx2": False, "where": ""}
assert "no AVX2" in app.solve("r", ("btn-bb4", "Jh7s4s", 12), md5, 1, 300)["error"] and not commits
app.machine = lambda: {"cpu": "test", "avx2": True, "where": ""}
g = app.solve("r", ("btn-bb4", "Jh7s4s", 12), md5, 1, 300)
assert g["rows"][0]["end"] == "done" and list(g["files"]) == ["btn-bb4-Jh7s4s.bin"] and len(commits) == 2, g
assert app.solve("r", ("btn-bb4", "Jh7s4s", 12), md5, 1, 300)["files"] == g["files"] and len(commits) == 2
# The same question asked twice of one computer has one answer.
assert (tmp / "cut/flops/btn-bb4-Jh7s4s.bin").exists()
(tmp / "other").mkdir()
(tmp / "other/btn-bb4-Jh7s4s.bin").write_bytes(g["files"]["btn-bb4-Jh7s4s.bin"])
r = subprocess.run(["node", str(here / "compare.mjs"), str(tmp / "cut/flops"), str(tmp / "other")], capture_output=True, text=True)
assert r.returncode == 0 and "the same numbers" in r.stdout, r.stdout + r.stderr
print(r.stdout.splitlines()[0])
print("all good; files in", tmp)
