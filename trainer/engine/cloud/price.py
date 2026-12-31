"""How big a flop is, how long it takes and what container it gets. Measured numbers, for rest_app.py and make_queue.py. Standard library only."""
import json, pathlib, re, subprocess, tempfile

import guard

THREADS = 4
MAX_GB = 6.0  # given to the program: tables of 32 bits up to here, of 16 above
ROOM = 2.2  # what a flop may take, over what is expected of it
ROUNDS = 475
# name: GiB asked for and at most, seconds
KINDS = {"small": (3, 4, 600), "middle": (5, 6, 900), "large": (6, 8, 1200), "longest": (6, 8, 2100)}
# A queue asks for what a flop really holds. Containers of so many GiB and seconds: memory is paid by the hour, so big flops get 8 threads.
SIZES, LONG = [2, 3, 4, 5, 6, 8, 10, 12, 14, 17, 20, 24, 32, 44], [600, 1200, 2400, 4800, 9000]
FINE = {f"g{g}s{s}": (g, g, s) for g in SIZES for s in LONG}
KINDS.update(FINE)
EIGHT = 1.85  # how much faster 8 threads are than 4
# Tables counted by the program are for every board. Where suits are alike, boards that are the same but for the suits are held once: measured peak against
# count, 533 flops of 26 December, each kind within 0.03.
HELD = {"three suits": 1.04, "three suits, pair": 0.66, "two suits": 0.64, "one suit": 0.31}
# Seconds of a round with 4 threads for a flop that holds so many GB with 32 bits: fitted to the same flops, scatter 0.1 in the logarithm.
ROUND = {32: (0.226, 0.85), 16: (0.233, 0.89)}
# Rounds against the first library's bets.
GROWTH = {"": 1.0, "river2": 1.26, "mixed": 1.36, "three": 1.46, "four": 1.6}


def kind_of(flop):
    suits, ranks = len(set(flop[1::2])), len(set(flop[0::2]))
    return "one suit" if suits == 1 else "two suits" if suits == 2 else "three suits" if ranks == 3 else "three suits, pair"


def single(about, j):
    """The plan of one flop, for the program."""
    return {"matches": {j["match"]: about["pots"][j["match"]]}, "flops": [j["flop"]], "steps": [{"flops": 1, "matches": [j["match"]], "what": about["library"]}], "turns": {"flops": int(j["turns"]), "matches": [j["match"]]}}


def expect_listed(j, menu, bump=False):
    """Seconds, GB held and kind of container for a line of a queue. `gb`: the program's count with 32 bits."""
    full = j["gb"] * HELD[kind_of(j["flop"])]
    bits = 32 if j["gb"] <= MAX_GB else 16
    held = full if bits == 32 else full / 2
    a, k = ROUND[bits]
    four = a * full**k * ROUNDS * GROWTH[menu] + (60 if j["turns"] else 0) + 5
    for name, (_, gib, seconds) in FINE.items():
        took = four / EIGHT if threads(name) == 8 else four
        if (held * 1.05 + 0.45) / 1.0737 <= gib and took * ROOM * (2 if bump else 1) + 45 <= seconds:
            return took, held, name
    raise SystemExit(f"{j['match']} {j['flop']} fits nowhere: {held:.1f} GB, {four:.0f} s with 4 threads")


def each_size(program, pack, about, jobs, menu):
    """GB with 32 bits of every flop, counted by the program: {(pot, flop): GB}."""
    out = {}
    for pot in dict.fromkeys(j["match"] for j in jobs):
        flops = [j["flop"] for j in jobs if j["match"] == pot]
        with tempfile.TemporaryDirectory() as d:
            f = pathlib.Path(d) / "list.json"
            f.write_text(json.dumps({"matches": {pot: about["pots"][pot]}, "flops": flops, "steps": [{"flops": len(flops), "matches": [pot]}], "turns": {"flops": 0, "matches": []}}))
            t = subprocess.run([program, str(pack / "preflop.bin"), d + "/out", "--list", str(f), "--sizes", *(["--menu", menu] if menu else [])], capture_output=True, text=True, check=True).stdout
        out.update({(pot, m[1]): float(m[2]) for m in re.finditer(r" (\w{6}): ([\d.]+) GB with 32 bits", t)})
    return out


def sizes_of(program, pack, listed=None, menu=""):
    """GB for a flop of three suits, for each match the charts know. Asked of the program itself, built for this computer."""
    # A folder of its own: two lists may be looked at at the same time.
    with tempfile.TemporaryDirectory() as d:
        more = []
        if listed:
            f = pathlib.Path(d) / "list.json"
            f.write_text(json.dumps(listed))
            more = ["--list", str(f), *(["--menu", menu] if menu else [])]
        t = subprocess.run([program, str(pack / "preflop.bin"), d + "/out", "--plan", *more], capture_output=True, text=True, check=True).stdout
    return {m[1]: float(m[2]) for m in re.finditer(r"^(\S+) .*?(\d+\.\d) +\d+$", t.split("matchup", 1)[1].split("oop and ip")[0], re.M)}


def threads(kind):
    return 8 if KINDS[kind][1] > 8 else THREADS


def rate(kind):
    """Dollars an hour at most."""
    return threads(kind) * guard.CORE_HOUR + KINDS[kind][1] * guard.GIB_HOUR
