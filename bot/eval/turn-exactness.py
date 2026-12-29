# How exact are the figures of the turn report? Prints the tables of turn-report-plan.md, "How exact".
#   python3 -I turn-exactness.py A_FOLDER B_FOLDER      folders with stored flops that hold turns; the turns that both have are compared
# What is compared: how often the raiser bets after a check on the turn, with which size, how often the big blind bets first, and its folds.
import collections, gzip, json, os, statistics as st, struct, sys


COMBOS = [(lo, hi) for hi in range(1, 52) for lo in range(hi)]
NAME = [r + s for r in "23456789TJQKA" for s in "cdhs"]


class Flop:
    def __init__(self, file):
        b = open(file, "rb").read()
        b = gzip.decompress(b) if b[:2] == b"\x1f\x8b" else b
        n = struct.unpack("<I", b[:4])[0]
        self.head, self.data = json.loads(b[4 : 4 + n]), b[4 + n :]
        self.nodes = {tuple(x["s"]): x for x in self.head["nodes"]}

    def freq(self, steps):
        """[per hand of the player to act: shares of the actions]"""
        x = self.nodes[steps]
        nh, na = len(self.head["hands"][x["p"]]), len(x["acts"])
        rows = [[self.data[x["off"] + a * nh + h] for a in range(na)] for h in range(nh)]
        return [[v / (sum(r) or 1) for v in r] for r in rows]

    def mix(self, steps):
        """Shares of the actions over the range that gets there."""
        x = self.nodes[steps]
        p = x["p"]
        w = [v / 1000 for v in self.head["weights"][p]]
        for k, s in enumerate(steps):
            if isinstance(s, str):
                w = [0 if s in (NAME[COMBOS[c][0]], NAME[COMBOS[c][1]]) else v for c, v in zip(self.head["hands"][p], w)]
            elif self.nodes[steps[:k]]["p"] == p:
                w = [v * f[s] for v, f in zip(w, self.freq(steps[:k]))]
        f = self.freq(steps)
        all = sum(w)
        return [sum(v * r[a] for v, r in zip(w, f)) / all for a in range(len(x["acts"]))]


def turns(f):
    return [s for s in f.nodes if s and isinstance(s[-1], str) and sum(isinstance(x, str) for x in s) == 1]


A, B = sys.argv[1:3]
gap = collections.defaultdict(list)
by = collections.defaultdict(list)
for name in sorted(set(os.listdir(A)) & set(os.listdir(B))):
    if not name.endswith(".bin"):
        continue
    a, b = Flop(os.path.join(A, name)), Flop(os.path.join(B, name))
    for s in sorted(set(turns(a)) & set(turns(b)), key=str):
        x, y = [(f.mix(s), f.mix(s + (0,))) for f in (a, b)]
        if min(x[0][0], y[0][0]) < 0.05 or len(x[1]) != len(y[1]):
            continue
        gap["raiser bets"].append(y[1][0] - x[1][0])
        for i, z in ((1, 50), (2, 100), (3, 150)):
            gap[f"  size {z}%"].append(x[1][i] - y[1][i])
            if min(x[1][i], y[1][i]) >= 0.05:
                gap[f"  big blind folds to {z}%"].append(a.mix(s + (0, i))[0] - b.mix(s + (0, i))[0])
        gap["big blind bets first"].append(y[0][0] - x[0][0])
        by[name, s[:-1]].append(y[1][0] - x[1][0])
print(f"{len(gap['raiser bets'])} turns on {len({k[0] for k in by})} flops; first folder less second, in points")
gap["raiser bets, mean of a flop's cards"] = [st.mean(v) for v in by.values() if len(v) > 3]
for k, v in gap.items():
    d = sorted(map(abs, v))
    print(f"{k:38} n {len(v):4}  mean {100 * st.mean(v):+5.1f}  mean distance {100 * st.mean(d):4.1f}  nine in ten under {100 * d[int(0.9 * (len(d) - 1))]:4.1f}  largest {100 * d[-1]:4.1f}")
