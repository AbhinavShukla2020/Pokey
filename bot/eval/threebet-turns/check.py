#!/usr/bin/env python3
"""Do judge.py and queue.py do what THREEBET-TURNS-2.md says? With made-up results in a temporary folder; nothing is solved: python3 check.py"""
import fcntl, gzip, json, os, pathlib, subprocess, sys, tempfile

HERE = pathlib.Path(__file__).resolve().parent
SPOTS = json.loads((HERE / "test.json").read_text())
SOURCES = ["app", "long", "dec23", "s102", "s103", "next", "gtopen", "finer"]
HANDS = range(100)


def street(source, bend):
    """Two decisions, 100 hands each. Hands 0 to 59 should check (or call), the others bet (or fold); the worse play loses 20%."""
    rows = []
    for k, kinds in enumerate((("check", "raise"), ("call", "fold"))):
        for c in HANDS:
            good = 0 if c < 60 else 1
            for i, kind in enumerate(kinds):
                f, loss = (1.0, 0.0) if i == good else (0.0, 0.2)
                f, loss = bend(source, k, c, i == good, f, loss)
                rows.append([k, c, kind, f, loss, int(f >= 0.5)] + ([0.01, 1 if i == good else 0] if source == "app" else []))
    at = [{"acts": [], "facing": False, "rare": 1}, {"acts": ["b1"], "facing": True, "rare": 0.5}] if source == "app" else [1, 0.5]
    return {"exploit": 0, "at": at, "rows": rows}


def write(folder, which, turn=lambda *x: x[5:], river=lambda *x: x[5:]):
    for x in SPOTS:
        if x["set"] != which:
            continue
        for s in SOURCES:
            on = lambda b: (lambda *y: b(x, *y))
            r = {"id": x["id"], "source": s, "turn": street(s, on(turn))}
            r.update({"riverA": street(s + "A", on(river)), "riverB": street(s + "B", on(river))} if s == "finer" else {"river": street(s, on(river))})
            (folder / f"{x['id']}.{s}.json.gz").write_bytes(gzip.compress(json.dumps(r).encode(), 1))


def judge(which, folder, rule, good=True):
    r = subprocess.run([sys.executable, HERE / "judge.py", which, folder, "--rule", rule], capture_output=True, text=True)
    assert (r.returncode == 0) == good, r.stdout + r.stderr
    return r.stdout + r.stderr


def figure(text, part, j, name):
    l = next(l for l in text.splitlines() if l.startswith(f"  {part:7}{j:7}"))
    w = l.split()
    return float(w[w.index(name) + 1])


# x: turn, s: source, k: decision, c: hand, g: is it the good play, f, loss
def turned(who, hands, loss=0.2, only=None, flops=None):
    """In `who` these hands are better off with the other play."""
    return lambda x, s, k, c, g, f, l: ((0.0, loss) if g else (1.0, 0.0)) if s in who and c in hands and (only is None or k == only) and (flops is None or flops(x)) else (f, l)


with tempfile.TemporaryDirectory() as t:
    t = pathlib.Path(t)
    new = lambda n: ((t / n).mkdir(), t / n)[1]
    # All of one mind: the first step is taken and everything passes.
    a = new("a")
    write(a, "choose"), write(a, "judge")
    judge("choose", a, t / "a.json")
    assert json.loads((t / "a.json").read_text()) == {"turn": 0, "open": 0, "facing": 0}
    assert "chosen once" in judge("choose", a, t / "a.json", good=False)
    out = judge("judge", a, t / "a.json")
    assert out.count("PASSES") == 3 and figure(out, "turn", "gtopen", "graded") == 100
    # A voter who differs takes the grade away, and no judge is asked about it.
    b = new("b")
    write(b, "judge", turn=turned(["dec23"], range(0, 30)), river=turned(["dec23"], range(0, 70)))
    out = judge("judge", b, t / "a.json")
    assert figure(out, "turn", "next", "graded") == 70 and figure(out, "turn", "next", "turned") == 0
    assert "turn: PASSES" in out and "open: FAILS" in out and "facing: FAILS" in out, out  # only 30% of the rivers graded
    # A judge who differs on 2 hands of 100: both plays of them turn, 2%, all of it large and half of it a false "wrong". Every judge has to pass by itself.
    c = new("c")
    write(c, "judge", turn=turned(["gtopen"], range(2)), river=turned(["finerB"], range(2), only=1))
    out = judge("judge", c, t / "a.json")
    assert [figure(out, "turn", "gtopen", n) for n in ("turned", "large", "false")] == [2, 2, 2] and figure(out, "turn", "next", "turned") == 0
    assert "turn: FAILS" in out and "open: PASSES" in out and "facing: FAILS" in out and "stays closed as well" in out, out
    # By little: the judge puts the other play 1% ahead. Turned, yes. "Right" is not a large one then; "wrong" said for 20% is.
    d = new("d")
    write(d, "judge", turn=turned(["gtopen"], range(2), loss=0.01))
    out = judge("judge", d, t / "a.json")
    assert figure(out, "turn", "gtopen", "turned") == 2 and figure(out, "turn", "gtopen", "large") == 1
    # 1.3% in the mean but all on a quarter of the flops: one standard error more is over the line.
    e = new("e")
    many = {x["flop"] for i, x in enumerate(y for y in SPOTS if y["set"] == "judge") if i // 4 % 4 == 0}
    write(e, "judge", turn=turned(["next"], range(5), loss=0.01, only=None, flops=lambda x: x["flop"] in many))
    out = judge("judge", e, t / "a.json")
    assert abs(figure(out, "turn", "next", "turned") - 1.25) < 0.01 and "turn: FAILS" in out, out
    # Choosing: level by 0.3% in one voter's eyes only the first step lets through; where the judge disagrees there, the second is taken.
    f = new("f")
    def level(x, s, k, c, g, fr, l):
        if c >= 3 or s not in ("long", "next"):
            return fr, l
        return ((0.0, 0.003) if g else (1.0, 0.0)) if s == "long" else ((0.0, 0.2) if g else (1.0, 0.0))
    write(f, "choose", turn=level)
    judge("choose", f, t / "f.json")
    assert json.loads((t / "f.json").read_text()) == {"turn": 1, "open": 0, "facing": 0}
    # No step is good enough: that part is not judged, and the rest goes on.
    g = new("g")
    write(g, "choose", turn=turned(["finer"], range(3)))
    judge("choose", g, t / "g.json")
    assert json.loads((t / "g.json").read_text())["turn"] is None and "turn: not judged" in judge("judge", a, t / "g.json")
    # One voter who cannot say leaves the grades alone, two take them away; by the rules of the first test one is enough.
    def without(who):
        h = new("h" + str(len(who)))
        for p in a.glob("*.json.gz"):
            r = json.loads(gzip.decompress(p.read_bytes()))
            if r["source"] in who:
                r["turn"]["rows"] = [x for x in r["turn"]["rows"] if x[1] >= 50]
                r["river"]["at"][1] = 0.04
            (h / p.name).write_bytes(gzip.compress(json.dumps(r).encode(), 1))
        return h
    out = judge("judge", without(["long"]), t / "a.json")
    assert figure(out, "turn", "next", "graded") == 100 and figure(out, "facing", "next", "graded") == 100
    out = judge("judge", without(["long", "s103"]), t / "a.json")
    assert figure(out, "turn", "next", "graded") == 50 and "facing: no verdict" in out, out
    r = subprocess.run([sys.executable, HERE / "judge.py", "judge", t / "h1", "--rule", t / "a.json", "--first"], capture_output=True, text=True)
    assert figure(r.stdout, "turn", "next", "graded") == 50, r.stdout + r.stderr
    # Something lacking: no verdict and no figure at all.
    os.remove(a / f"{[x for x in SPOTS if x['set'] == 'judge'][0]['id']}.next.json.gz")
    out = judge("judge", a, t / "a.json", good=False)
    assert "no verdict yet, 1 turns" in out and "turned" not in out

    # The queue, with a solver that only writes a file. `held` is set aside: it is that of the flop queue.
    code = (HERE / "queue.py").read_text().replace("def held():", "def held():\n    return None\n\ndef held_():", 1)
    q = new("q")
    (q / "queue.py").write_text(code)
    (q / "test.json").write_text(json.dumps([{**x, "set": "choose"} for x in SPOTS[:2]] + SPOTS[40:41]))
    (q / "solver.mjs").write_text('import fs from "node:fs"; const [id, s, out] = process.argv.slice(2); if (s !== "app" && !fs.existsSync(`${out}/${id}.app.json.gz`)) process.exit(1);\n'
                                  'if (s === "next" && id.endsWith("-2")) { console.log("failed: as asked"); process.exit(1); } fs.writeFileSync(`${out}/${id}.${s}.json.gz`, ""); console.log(process.env.CORES);\n')
    flops = new("flops")
    for s in SOURCES[1:-1]:
        if s != "gtopen":
            (flops / f"{SPOTS[0]['pot']}_{s}-{SPOTS[0]['flop']}.bin").touch()
    (q / "lock").touch()
    cmd = [sys.executable, q / "queue.py", "choose", "--out", q / "out", "--flops", flops, "--lock", q / "lock", "--solver", q / "solver.mjs"]
    with open(q / "lock") as l:
        fcntl.flock(l, fcntl.LOCK_EX)
        r = subprocess.run(cmd, capture_output=True, text=True)
        assert r.returncode and "flop queue is running" in r.stderr and not (q / "out").exists()
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    assert r.returncode == 0 and "13 of 16 done, 0 can go now, 1 given up, 1 solved flops lacking" in r.stdout, r.stdout + r.stderr
    log = [json.loads(x) for x in (q / "out" / "log.jsonl").read_text().splitlines()]
    assert [x["why"] for x in log if x["end"] == "failed"] == ["failed: as asked"] * 2 and log[0]["source"] == "app"
    r = subprocess.run([*cmd[:2], "judge", *cmd[3:]], capture_output=True, text=True)
    assert r.returncode and "first `choose`" in r.stderr
    (q / "rule-2.json").write_text('{"turn": null, "open": 0, "facing": null}')
    r = subprocess.run([*cmd[:2], "judge", *cmd[3:]], capture_output=True, text=True)
    assert r.returncode and "stay unsolved" in r.stderr
print("right: the judge on 10 made-up outcomes, the queue on 16 made-up solves")
