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

## Measured after the change

**On Hard**, three seeds that no setting was tried on (901, 902, 20270106). Each ran until the drill said that all its hard hands had been seen:

| Seed | deals | always check | always bet | by the look | against the look |
|---|---|---|---|---|---|
| 901 | 87 | 53% | 47% | 41% | 59% |
| 902 | 71 | 45% | 55% | 37% | 63% |
| 20270106 | 88 | 56% | 44% | 43% | 57% |
| together | 246 | 52% | 48% | 41% | 59% |

Always checking was at 71 to 72% before. The 200 deals of the plan do not exist in one go: the hard bets are used up after 70 to 90 deals, then Hard ends with its usual notice and does not go on with checks only.

**A missed hand that comes back** (60 hands, 5 times each, seed 20270106, all spots on): the other answer in 132 of 300 (44%); after a missed check in 81 of 170 (48%), after a missed bet in 51 of 130 (39%). Before, on 30 hands, 10 times each: 21%, after a missed check 6% (16 of 250), after a missed bet 92%. In 160 of the 300 it is another hand of this drill on another flop and not one alike, and Practice says so.

**Found on the way:** with only the sure spots on, a missed hand of this drill never came back at all, because its look-alikes were left out as not sure. A hand that is not among the sure ones itself now finds others of its kind. This goes for every such drill.

**Ordinary Practice is as before:** always checking right in 73 and 78% of 150 deals. Most hands there are dealt as they come, and with most of them a check is fine.

## What solving more would bring

A clear bet turned up on 22% of the SB against BB flops (25 of 114; ace high 10 of 29) and on 6% of all others (14 of 240), mostly one or two hands each. For twice as many clear bets, 70 more hands, that means about 180 more flops of SB against BB, or about 80 if all are ace high (26 different bets on those 29 flops), and about 650 for the other pots. In the other pots it is not worth it. The grades themselves are the smaller problem here: the drill is not among the sure ones, and more flops do not change that.
