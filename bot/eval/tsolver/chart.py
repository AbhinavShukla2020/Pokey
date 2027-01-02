#!/usr/bin/env python3
"""A whole chart of TSolver, asked of its own command line: chart.py OUT.json [--set 6max-100bb-a0-nl500] [--rare 0.00002]
Every decision before the flop that the chart plays, from the first seat on, with what each of the 169 hands does there. Nothing is solved: `tslove-cli analyze --preflop-only` says how often the chart takes each action
with the hand of a made-up hand history, folds included. Its program files are not opened. OUT: {set, classes, spots: {line: {seat, pot, acts: [token], reach, mix: {hand: [share of each action] or null}}}}, null where the chart
never brings the hand there. A line is TSolver's own tokens with every fold ("f f r2.5 f f"); one that comes up less often than --rare is not followed. One process."""
import argparse, json, subprocess, time
p = argparse.ArgumentParser(description=__doc__); p.add_argument("out"); p.add_argument("--set", default="6max-100bb-a0-nl500"); p.add_argument("--rare", type=float, default=2e-5); a = p.parse_args()
CLI, SEATS, R = "/Applications/TSolver.app/Contents/MacOS/tslove-cli", ["UTG", "HJ", "CO", "BTN", "SB", "BB"], "AKQJT98765432"
assert a.set.startswith("6max-100bb-a0"), "six seats, 100 bb"
CLASSES = [x + y + ("" if x == y else s) for i, x in enumerate(R) for y in R[i:] for s in ("s", "o")[:1 if x == y else 2]]
size = lambda h: 6 if len(h) == 2 else 4 if h[2] == "s" else 12
def play(line):
    """Who acts next (None: nobody), what everybody has in, and the history so far."""
    bets, out, acted, text, k, top = {**dict.fromkeys(SEATS, 0.0), "SB": 0.5, "BB": 1.0}, set(), set(), [], 0, 1.0
    def nxt():
        for d in range(6):
            s = SEATS[(k + d) % 6]
            if s not in out and bets[s] < 100 and not (s in acted and bets[s] >= top): return s, (k + d) % 6
        return None, k
    for t in line:
        s, k = nxt()
        if t == "f": out.add(s); text.append(f"{s}: folds")
        elif t == "c": text.append(f"{s}: checks" if bets[s] >= top else f"{s}: calls ${top - bets[s]:.2f}" + (" and is all-in" if top >= 100 else "")); bets[s] = top
        else:
            to = 100.0 if t == "a" else float(t[1:])
            text.append(f"{s}: raises ${to - top:.2f} to ${to:.2f}" + (" and is all-in" if to >= 100 else "")); bets[s] = top = to
        acted.add(s); k = (k + 1) % 6
        if len(out) == 5: return None, bets, text
    return nxt()[0], bets, text
def history(n, me, text, h):
    t = f"PokerStars Hand #{n}:  Hold'em No Limit ($0.50/$1.00 USD) - 2026/12/01 12:00:00 ET\nTable 'Test' 6-max Seat #4 is the button\n" + "".join(f"Seat {k + 1}: {s} ($100 in chips)\n" for k, s in enumerate(SEATS))
    return t + f"SB: posts small blind $0.50\nBB: posts big blind $1\n*** HOLE CARDS ***\nDealt to {me} [{h[0]}s {h[1]}{'s' if h[2:] == 's' else 'h'}]\n" + "\n".join(text + [f"{me}: folds"]) + "\n*** SUMMARY ***\nTotal pot $5 | Rake $0\n\n\n"
spots, todo, t0 = {}, [((), 1.0, {s: [1.0] * 169 for s in SEATS})], time.time()
while todo:
    asked, where = [], []
    for line, often, hold in todo:
        me, bets, text = play(line)
        if me is None: continue
        where.append((line, often, hold, me, sum(bets.values())))
        for h in CLASSES: asked.append(history(len(asked) + 1, me, text, h))
    if not where: break
    got = subprocess.run(["nice", "-n", "15", CLI, "analyze", "-", "--preflop-only", "--rake", "nl500" if a.set.endswith("nl500") else "none", "--json"], input="".join(asked), capture_output=True, text=True)
    said = {int(j["hand"]): j for j in map(json.loads, got.stdout.splitlines()) if "hand" in j}
    todo, missed = [], 0
    for w, (line, often, hold, me, pot) in enumerate(where):
        acts, mix = None, {}
        for i, h in enumerate(CLASSES):
            j = said.get(w * 169 + i + 1) or {}; d = [x for x in j.get("decisions", []) if x["street"] == "preflop"]
            # What is said has to be this decision of this chart and no nearby one: its name, and the pot before it.
            if not d or j["solution"] != a.set or abs(d[-1]["pot_bb"] - pot) > 0.011: mix[h] = None; continue
            x = d[-1]["actions"]; toks = [y["token"] for y in x]; acts = acts or toks; assert toks == acts, (line, toks, acts)
            mix[h] = None if x[0]["frequency"] is None else [y["frequency"] for y in x]
        if not acts: missed += 1; print("  no answer:", " ".join(line), "|", (said.get(w * 169 + 1) or {}).get("note")); continue
        total = sum(size(h) * hold[me][i] for i, h in enumerate(CLASSES)) or 1
        spots[" ".join(line)] = {"seat": me, "pot": pot, "acts": acts, "reach": often, "mix": mix}
        for k, t in enumerate(acts):
            new = [hold[me][i] * (mix[h][k] if mix[h] else 0) for i, h in enumerate(CLASSES)]
            on = often * sum(size(h) * x for h, x in zip(CLASSES, new)) / total
            if on >= a.rare: todo.append((line + (t,), on, {**hold, me: new}))
    print(f"{len(where)} decisions asked, {len(spots)} in all, {missed} without an answer, {time.time() - t0:.0f} s", flush=True)
json.dump({"set": a.set, "classes": CLASSES, "spots": spots}, open(a.out, "w"))
