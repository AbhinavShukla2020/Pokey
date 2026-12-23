"""Turns flop solutions stored by the trainer's `library` into what `postflop` reads.

    python3 flop_values.py web/data/flops/btn-bb-*.bin > btn-bb.txt

Per flop: `board CARDS POT STACK SEAT SEAT LINE` (six players), then `SIDE COMBO WEIGHT VALUE` for each
hand: the value from the flop on, in bb, with both sides playing the solution.
"""
import gzip, json, struct, sys

RANKS, SUITS = "23456789TJQKA", "cdhs"


def main():
    for path in sys.argv[1:]:
        raw = gzip.open(path).read()
        n = struct.unpack("<I", raw[:4])[0]
        head, data = json.loads(raw[4:4 + n]), raw[4 + n:]
        node = {tuple(x["s"]): x for x in head["nodes"]}

        def read(x):
            na, nh = len(x["acts"]), len(head["hands"][x["p"]])
            f = data[x["off"]:x["off"] + na * nh]
            v = struct.unpack(f"<{na * nh}h", data[x["off"] + na * nh:x["off"] + 3 * na * nh])
            freq = [[f[a * nh + i] / 200 for i in range(nh)] for a in range(na)]
            ev = [sum(freq[a][i] * v[a * nh + i] for a in range(na)) / 100 if v[i] != -32768 else None for i in range(nh)]
            return freq, ev

        root = node[()]
        first, second = root["p"], 1 - root["p"]
        freq, value = read(root)
        hands, weights = head["hands"], [[w / 1000 for w in ws] for ws in head["weights"]]
        out = {first: value}
        # The second player's value: over what the first does, given the cards the second holds.
        after = {a: read(node[(a,)])[1] for a in range(len(root["acts"])) if (a,) in node}
        cards = [[COMBO[c] for c in hs] for hs in hands]
        mine = []
        for i, (a, b) in enumerate(cards[second]):
            p = {k: 0.0 for k in after}
            for j, (c, d) in enumerate(cards[first]):
                if len({a, b, c, d}) == 4:
                    for k in after:
                        p[k] += weights[first][j] * freq[k][j]
            t = sum(p[k] for k in after if after[k][i] is not None)
            mine.append(sum(p[k] * after[k][i] for k in after if after[k][i] is not None) / t if t else None)
        out[second] = mine
        print("board", head["board"], head["pot"], head["stack"], *head["seats"], *head["line"])
        for side in (0, 1):
            for c, w, v in zip(hands[side], weights[side], out[side]):
                if v is not None:
                    print(side, c, w, round(v, 4))


# Same order as `cards::COMBOS`.
COMBO = [(a, b) for b in range(52) for a in range(b)]

if __name__ == "__main__":
    main()
