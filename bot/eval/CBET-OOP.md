# Flop bet, acting first (drill `cbet-oop`): is the answer open?

December 31, 2026. The drill is not among the sure ones (`SURE` in trust.js: a raise called outside the big blind). A player gets it only after switching on all spots.

## The stored flops

All 354 of the drill, every hand the raiser can hold in the first decision. "Clear": the best play is right by `grade()` and another one is graded wrong. "Hard" as in `habits.js`. Hands with their suits per flop, in brackets on how many flops there is one.

| Pot or kind of flop | flops | clear bet | clear check | hard bet | hard check |
|---|---|---|---|---|---|
| ALL | 354 | 0.4 (39) | 36.8 (287) | 0.2 (23) | 1.3 (55) |
| co-btn | 24 | 0.5 (2) | 89.1 (24) | 0.2 (1) | 4.5 (6) |
| hj-btn | 24 | 0.2 (1) | 35.0 (22) | 0.0 (0) | 1.0 (2) |
| utg-btn | 24 | 0.3 (1) | 21.2 (16) | 0.2 (1) | 0.2 (3) |
| hj-co | 24 | 0.4 (3) | 67.9 (23) | 0.4 (3) | 4.2 (5) |
| utg-co | 24 | 0.0 (1) | 35.0 (23) | 0.0 (1) | 1.1 (6) |
| utg-hj | 24 | 0.2 (1) | 55.3 (23) | 0.2 (1) | 3.1 (8) |
| co-btn5 | 12 | 0.0 (0) | 93.5 (11) | 0.0 (0) | 2.3 (5) |
| hj-btn5 | 12 | 0.5 (1) | 46.5 (11) | 0.5 (1) | 1.0 (4) |
| utg-btn5 | 12 | 0.2 (1) | 9.4 (10) | 0.0 (0) | 0.5 (1) |
| hj-co5 | 12 | 0.2 (1) | 36.8 (12) | 0.2 (1) | 3.2 (3) |
| utg-co5 | 12 | 0.0 (0) | 15.1 (9) | 0.0 (0) | 1.0 (2) |
| utg-hj5 | 12 | 0.0 (0) | 5.1 (7) | 0.0 (0) | 1.1 (3) |
| sb-bb | 114 | 0.8 (25) | 21.8 (81) | 0.4 (13) | 0.2 (7) |
| sb-bb5 | 12 | 0.0 (0) | 55.6 (11) | 0.0 (0) | 0.0 (0) |
| iso-sb-btn | 12 | 0.4 (2) | 7.6 (4) | 0.3 (1) | 0.0 (0) |
| others JT high | 52 | 0.0 (0) | 59.9 (48) | 0.0 (0) | 0.9 (9) |
| others KQ high | 74 | 0.2 (4) | 20.5 (55) | 0.1 (2) | 0.2 (9) |
| others ace | 60 | 0.6 (9) | 29.1 (51) | 0.5 (8) | 4.7 (18) |
| others connected | 46 | 0.3 (3) | 69.6 (44) | 0.3 (3) | 5.3 (23) |
| others low | 54 | 0.0 (1) | 76.8 (52) | 0.0 (0) | 1.9 (12) |
| others monotone | 14 | 0.0 (0) | 18.3 (9) | 0.0 (0) | 0.1 (1) |
| others paired | 54 | 0.3 (4) | 34.3 (45) | 0.1 (1) | 0.1 (2) |
| others rainbow | 100 | 0.3 (8) | 38.3 (79) | 0.2 (5) | 1.9 (20) |
| others two suits | 126 | 0.2 (6) | 51.1 (118) | 0.2 (5) | 2.0 (27) |
| sb-bb JT high | 32 | 0.4 (9) | 35.0 (29) | 0.3 (8) | 0.2 (3) |
| sb-bb KQ high | 40 | 0.3 (5) | 14.8 (24) | 0.1 (1) | 0.1 (1) |
| sb-bb ace | 29 | 1.9 (10) | 19.5 (22) | 1.0 (4) | 0.0 (0) |
| sb-bb connected | 22 | 0.3 (1) | 32.2 (19) | 0.3 (1) | 1.0 (5) |
| sb-bb low | 13 | 0.2 (1) | 16.3 (6) | 0.0 (0) | 1.2 (3) |
| sb-bb monotone | 21 | 0.0 (1) | 14.7 (18) | 0.0 (0) | 0.7 (3) |
| sb-bb paired | 21 | 0.1 (1) | 11.7 (8) | 0.0 (0) | 0.0 (0) |
| sb-bb rainbow | 37 | 0.6 (8) | 18.1 (26) | 0.2 (3) | 0.1 (1) |
| sb-bb two suits | 56 | 1.1 (16) | 27.0 (37) | 0.7 (10) | 0.1 (3) |

Counted without suits: **70 clear bets (46 hard) on 39 flops, against 3,701 clear checks (171 hard).** On most flops the solver mixes: where it bets a hand, a check with it is worth nearly the same, so it is not graded wrong. That is how this decision is, and not a gap in the flops.

Always checking on Hard, before any change: right in 71% of 85 deals (measured by the helper on branch `tells`, seed 11).

## The plan, written before the change was measured

1. **The 39 flops with a clear bet are known by name** (a list in the code, held against the stored flops by a test). When a deal should have a bet as its answer, it goes to one of those at once, instead of trying 12 flops and then taking a check.
2. **Mix on Hard:** 42% bets. Nearly all of them are hard, so they look like a check. So that "the opposite of what it looks like" does not win, four of five checks are look-alikes: they look like a check and are one. Expected: always checking 58%, the opposite of the look 54%, going by the look 46%.
3. **A missed hand comes back:** as often with the other answer. If no neighbour and no alike flop has it, any hand of this drill with that answer, first in the same pot.
4. **Good enough:** at least 40% of returning hands with the other answer; on Hard always checking, always betting, going by the look and against it each right in at most 65% of 200 deals, with nobody's hand less clear than before.
