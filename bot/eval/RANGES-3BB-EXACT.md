# 3 bb ranges, a new try: the exact solver with fewer bet sizes

Plan and limits, 31 December 2026, before any solve of it. `RANGES-3BB.md` ended with the device's engine not passing C0 twice. **This is another solver and a new try, not a third attempt with that engine.** Everything else of that plan stays: the game, flops, rounds, *settled*, C1 to C5 and their limits.
Seen before: all results of both attempts there. Never solved for this: the eight flops of `ranges-3bb/fresh.json`.

**What is different.** The exact solver (`bot/src/solver.rs`) groups no hands and deals every turn and river. That was the likeliest fault. With the app's three sizes it needs about 19 GB for BTN and does not fit this Mac, so it gets fewer:
| Menu | Flop | Turn | River | Raises | Memory, BTN |
|---|---|---|---|---|---|
| a, as in `BB-SIZES.md` | 33, 75 | 50 | 75 | 60 on the flop only | 3.1 GB |
| b, a big turn bet | 33, 75 | 50, 150 | 75 | 75 on flop and turn | 3.7 GB (16 bits) |
| c, a big river bet | 33, 75 | 75 | 75, 130 | 75 on flop and river | 3.7 GB (16 bits) |

## What fewer sizes can hide, and how it would show

- **Who loses by it**: hands that win most with 130 or 150%: sets, two pair, straights and flushes, the best overpairs; and the bluffs that go with them, above all draws that missed and ace-high with a card that blocks calls. In a small menu their value is too low.
- **Who gains by it**: hands that only catch bluffs, middle and weak pairs and the smaller overpairs. They never face the big bet, so their value is too high.
- **What that does before the flop**: small pairs, suited aces and suited connectors (sets, flushes) look worse as calls, offsuit broadways and middle pairs better. That is the very border between call and fold.
- **How I would see it**: every combo's value is held against the stored three-size solve, and beside the families of hole cards also
  1. by what the hand is on the flop (set or better, two pair, top pair or overpair, middle, weak pair, each draw, ace high, nothing);
  2. by who bets 130% on the flop at least 15% of the time in the stored solve;
  3. for the big blind, by who folds to that bet and who goes on.
  Value hands low and middling hands high is the mark of the missing bet; everybody low alike is not. Menus b and c show whether it comes from the turn or the river.
- **What stays hidden**: stored files hold the flop only, so who bets big on turn and river is not seen directly, only in the values. And these are called pots; the check has no 3-bet pot, as before.

## The check: C0 with this solver

Solved to 0.1% of the pot, as the stored flops were. A value here is what a hand earns with both playing the solution; a stored one is its best play against the other's. At 0.1% that is about 0.005 bb on average.

1. **The menu**, on the two boards already seen, BTN's pot (Jh7s4s, 8c5s3h), in the order a, b, c; the first *good* one is taken and the rest is not solved. *Good*: TT to AA lean by at most 0.03 bb for each side; no other family and no group of the list above of 5% of the hands or more by over 0.04. None is good: it ends.
   The choice is written here and committed before step 2.
2. **The judgement**, once, on the eight untouched flops. Limits of C0, unchanged: 0.05 bb on average, 0.05 bb in one direction for every family of each side, small ones too. *Added*: 0.05 bb in one direction for every group of 5% or more. Smaller groups are shown.
   Not passed: this menu is out, and **no other menu is tried on these eight flops**.

## Where, when, and after it

- On the Mac, through `slot.sh` without priority, when the main session says so (after the release): `ranges-3bb/exact.sh`. One flop at a time on two cores, stops and waits as before (lid, heat, battery under 10%). Every flop is a file.
- A guess, not measured: 10 to 30 minutes a flop, so 0.5 to 2 hours for step 1 and 1.5 to 4 for step 2.
- **BTN's rounds only after a pass and only if there are credits**: guessed at $3 to $7 for two laps and the judging set, to be measured in a first step of at most $0.50. Without credits, on the Mac by night.

# Results

## Step 1, the menu: NONE IS GOOD (31 December 2026). It ends here

On the Mac, 04:25 to 06:07, two cores, other work beside it; all six solves to under 0.1%. In bb, small menu less stored:
| | a | b | c | limit for good |
|---|---|---|---|---|
| Average distance of a hand | 0.230 | 0.074 | 0.069 | (C0: 0.05) |
| TT to AA, big blind / BTN | +0.293 / +0.422 | +0.073 / +0.238 | +0.025 / +0.062 | 0.03 |
| 22 to 66, big blind | -0.512 | -0.181 | -0.227 | 0.04 |
| Top pair or overpair, big blind / BTN | +0.605 / +0.589 | +0.167 / +0.205 | +0.148 / +0.124 | 0.04 |
| Set, straight or flush, big blind / BTN (1.8 to 2.4% of the hands, shown only) | -2.335 / -1.984 | -0.538 / -0.140 | -1.143 / -0.581 | |
| Seconds a flop | 267, 409 | 1240, 1997 | 940, 2204 | |

- It is what the plan named as the mark of the missing big bets: the strongest hands and draws too low, one pair too high. Most of it is there in a, less in b and c, so both the big turn bet and the big river bet carry a part.
- The device's engine with three sizes was nearer to the stored values (0.024 to 0.029 bb on average on the same two boards) than any exact solve with a small menu.
- The eight flops of `fresh.json` were not touched. No round was started, nothing ran on Modal.
- Two boards only: the direction is clear, the sizes are rough.


## What it means for the big blind's marks in the app (a hint, no measurement)

Menu a is that of `BB-SIZES.md` and of the marks at 2.5 bb. If its lean per family on these two boards held on every flop, no mark at 2, 2.5 or 3 bb would turn round; 7 of 477, 19 of 289 and 16 of 487 would lose their margin and become *close*. No small pair has a "fold" mark at 3 bb (they are *close* or *call*), and small pairs lean most, by about -0.5 bb.
Two boards say little about every flop. *Decided by the main session on 31 December: a doubt never keeps a mark, so these 42 are close now (`leant()` in `trainer/bb-exact.mjs`); no value was changed.*
