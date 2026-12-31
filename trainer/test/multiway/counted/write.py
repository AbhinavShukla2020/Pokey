"""The counted costs of a flop with marks, for marked.test.mjs: python3 write.py FOLDER FLOP ..      FOLDER/btn-sb-bb-<flop>-<1|2>/costs-{own,judged,nodes}

Written apart from trainer/three-flops.mjs, so that the test holds two readings of the same solutions against each other. A line: decision, action, hand, then own and
exact cost of solution 1 and 2, then the exact cost with the best play on turn and river, of 1 and 2, all in % of the pot, "-" where the judge did not look. Plays that either solution's own figures put 10% or less behind the best one are left out,
since no such play can have a mark: the rule asks for more than 20% from both."""
import collections, gzip, pathlib, sys

folder, *flops = sys.argv[1:]
for flop in flops:
    rows = collections.defaultdict(lambda: ["-"] * 6)
    at = [pathlib.Path(folder) / f"btn-sb-bb-{flop}-{seed}" for seed in (1, 2)]
    for i, d in enumerate(at):
        for k, name in enumerate(("costs-own", "costs-judged")):
            for line in open(d / name):
                x = line.split()
                rows[tuple(map(int, x[1:4]))][2 * i + k] = x[5]
                if k:
                    rows[tuple(map(int, x[1:4]))][4 + i] = x[6]
    nodes = [(d / "costs-nodes").read_text().strip().split("\n") for d in at]
    assert nodes[0] == nodes[1], "not the same tree"
    near = {k: v for k, v in rows.items() if all(v[i] != "-" and float(v[i]) > 10 for i in (0, 2))}
    text = "".join(f"# {n.strip()}\n" for n in nodes[0]) + "".join("%d %d %d " % k + " ".join(v) + "\n" for k, v in sorted(near.items()))
    out = pathlib.Path(__file__).with_name(f"{flop}.txt.gz")
    out.write_bytes(gzip.compress(text.encode(), 9, mtime=0))
    marks = sum("-" not in v and float(v[0]) > 20 and float(v[2]) > 20 and float(v[1]) > 10 and float(v[3]) > 10 and float(v[4]) > 10 and float(v[5]) > 10 for v in rows.values())
    print(f"{flop}: {marks} plays marked, {len(near)} lines, {out.stat().st_size // 1024} KB")
