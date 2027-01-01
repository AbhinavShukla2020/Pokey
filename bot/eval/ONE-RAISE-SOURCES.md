# The big blind against one raise, first in, and the button against a blind's 3-bet: do today's grades hold with other sources?

Written January 1, 2027, before the count. Script: `one-raise-sources/count.mjs`. From charts alone, nothing is solved.

## What was tested until now

- **Raise to 2.5 bb.** 437 hands (four openers) solved on 24 flops with the live charts' ranges on both sides. **No other raiser, ever.** Wanted there was only that following the app loses at most 0.05 bb a decision; it did.
- **2 and 3 bb.** The same, twice, and the second raiser was *our own chart* with an eighth more hands (2 bb) or an eighth fewer (3 bb): about as near to ours as the source `x`. In `BB-VS-SB.md`, where such a stand-in was held against real solves with two other trainings, it missed 82% of the move.
- **`PREFLOP-AGREE.md`** has one line on 2.5 bb: 3.8% of the grades *without a solved value* turn by the mean of the five trainings. No limits, all openers together, the solved ones (57%) left out. `PREFLOP-ALONE.md` leaves this decision out. So nothing there covers these grades.

**Seen by now:** that line; the first table of `preflop-audit/audit.mjs`, by opener and with other definitions ("right" hardly made elsewhere: about 20% against BTN among grades without a solved value; somebody who plays as another training would be blamed in 1.3 to 2.0%, as GTOpen in 0 to 0.4%; first in 0.4 to 1.8 and 0 to 0.3%). Not seen: anything by the definitions below.

## Reading 1: against what the other sources do, 2.5 bb

Every grade an ordinary player gets today (fold, call, 3-bet, by `grade()`), each play of a hand alike, hands by combos. Sources: `long`, `dec23`, `s102`, `s103`, `next`, and `gtopen`. As in `PREFLOP-AGREE.md`:
- *turned*: called right, and the source makes it under 15% of the time and has another favourite; or called wrong, and the source makes it at least 15%;
- *large*: called right and made under 5%; or called wrong and its favourite.

Limits: 1.5% turned and 0.3% large, by the mean of our five with one standard error over them added, and by `gtopen` alone; 10% of "wrong" false; 40% graded; a right play known for half of the hands. Over every hand, and over the *open* ones (not folded at least 95% of the time by all seven).
Counted for all grades together, for those with a solved value and for those that stand on the chart or a rough value.

**Passes**: all grades together meet every limit in both counts. If they do not, but the solved ones do, those alone have passed. Else it failed.

**What this reading is worth.** A source's frequency is not a value. Where two plays are worth nearly the same, sources differ and none is wrong, so this is harsh on "right"; and our five share their groups of hands, so a pass is not a proof. It is the same yardstick that closed the other kinds today.

## Reading 2: a solved value with another raiser's hands, all three sizes

The charts of all sources hold one answer for 2, 2.5 and 3 bb, and GTOpen knows only 2.5. Their answer at 2.5 says nothing at 2 (a call there is right for twice as many hands), so **reading 1 cannot be made at 2 and 3 bb**, and nothing is put in its place. What can be told for all sizes: how the value of a call moves when the raiser holds another source's hands.
Move = slope times the change in equity of the hand against the raiser's range, over all 1,755 flops (`vs-threebet/eq.c`); slope: value on equity inside pairs, suited and offsuit hands, for each opener and size. Every source opens the same hands at all sizes, as our own chart does.
- *turned*: a clear call that falls under -0.05 bb, a clear fold that rises over +0.05. *Large*: beyond 2.5% of the pot on the flop (2 bb 0.11, 2.5 bb 0.14, 3 bb 0.16).
- The same limits, over clear marks by combos. Also shown with every move doubled, since the stand-in misses much.
- **It can only find a fault.** Over a limit, undoubled: failed. Otherwise: no fault found, which is not a pass. For 2 and 3 bb the best verdict is therefore "cannot be shown".

# Result (January 1, 2027)

**By the letter of reading 1 nothing passes: none of the four openers against the big blind, none of the four seats first in, neither 3-bet pot. Neither does the part with solved values.** Reading 2 finds no fault at any size. 2 and 3 bb: cannot be shown.

## Reading 1, all grades, every hand: turned / large in %

| Decision | long | dec23 | s102 | s103 | next | gtopen | mean of our five | graded / right known | over a limit |
|---|---|---|---|---|---|---|---|---|---|
| BB against UTG | 6.77 / 4.42 | 8.56 / 7.87 | 7.60 / 3.73 | 10.84 / 6.70 | 8.56 / 7.25 | 6.15 / 4.42 | 8.47 +-0.68 / 5.99 +-0.81 | 73 / 100 | mean turned, mean large, gtopen turned, gtopen large |
| BB against HJ | 7.29 / 4.53 | 8.36 / 6.98 | 7.54 / 4.02 | 9.55 / 5.22 | 6.22 / 4.40 | 6.22 / 5.28 | 7.79 +-0.56 / 5.03 +-0.52 | 80 / 100 | mean turned, mean large, gtopen turned, gtopen large |
| BB against CO | 7.29 / 3.26 | 9.18 / 8.79 | 6.25 / 3.97 | 9.70 / 5.60 | 8.01 / 5.60 | 6.71 / 4.69 | 8.09 +-0.62 / 5.44 +-0.95 | 77 / 100 | mean turned, mean large, gtopen turned, gtopen large |
| BB against BTN | 12.77 / 7.35 | 15.24 / 12.83 | 12.83 / 8.92 | 13.98 / 8.55 | 12.23 / 10.42 | 12.11 / 10.96 | 13.41 +-0.54 / 9.61 +-0.94 | 83 / 100 | mean turned, mean large, gtopen turned, gtopen large |
| first in UTG | 3.27 / 2.32 | 3.27 / 2.49 | 3.18 / 1.72 | 4.39 / 2.67 | 3.53 / 3.35 | 3.10 / 2.67 | 3.53 +-0.22 / 2.51 +-0.26 | 88 / 100 | mean turned, mean large, gtopen turned, gtopen large |
| first in HJ | 2.22 / 0.94 | 4.86 / 3.92 | 3.50 / 1.62 | 4.61 / 2.13 | 4.27 / 3.75 | 3.24 / 2.82 | 3.89 +-0.48 / 2.47 +-0.59 | 88 / 100 | mean turned, mean large, gtopen turned, gtopen large |
| first in CO | 4.97 / 2.01 | 6.98 / 6.81 | 3.05 / 1.22 | 6.98 / 1.92 | 6.11 / 4.89 | 6.98 / 5.85 | 5.62 +-0.74 / 3.37 +-1.07 | 86 / 100 | mean turned, mean large, gtopen turned, gtopen large |
| first in BTN | 5.73 / 3.14 | 7.78 / 7.31 | 5.11 / 1.57 | 9.66 / 1.57 | 5.26 / 4.16 | 7.31 / 5.58 | 6.71 +-0.88 / 3.55 +-1.06 | 96 / 100 | mean turned, mean large, gtopen turned, gtopen large |
| BTN against SB's 3-bet | 7.51 / 2.62 | 12.41 / 10.75 | 9.92 / 5.40 | 7.37 / 3.18 | 11.50 / 7.34 | 12.48 / 8.23 | 9.74 +-1.02 / 5.86 +-1.48 | 60 / 92 | mean turned, mean large, gtopen turned, gtopen large |
| BTN against BB's 3-bet | 6.87 / 3.58 | 11.56 / 10.77 | 7.66 / 1.27 | 11.72 / 4.84 | 12.83 / 7.87 | 13.23 / 8.33 | 10.13 +-1.20 / 5.67 +-1.66 | 62 / 90 | mean turned, mean large, gtopen turned, gtopen large, gtopen false |

Over the open hands all figures are higher. All parts: run the script.

## Looked at afterwards: what the failure is made of

Not laid down beforehand, so it cannot turn a fail into a pass.

- **The yardstick was wrong for hands with two right plays.** Where two plays are worth nearly the same, the app calls both right. A source mostly makes one of them, and then the other is "turned" by definition: 25 to 60% of such grades. In `PREFLOP-AGREE.md` "right" meant made by all five at least 30% of the time, so this could hardly happen there. My mistake in the plan. First in, where every grade has a solved value, fails the same way.
- Without those, so the only right play and the wrong ones (mean of our five with its error, then GTOpen; turned / large):

| Decision | our five | gtopen | grades with a solved value: our five, gtopen | chart or rough value only: our five, gtopen |
|---|---|---|---|---|
| BB against UTG | 2.73 +-0.74 / 1.32 +-0.37 | 0.42 / 0.17 | 7.84 +-2.01 / 3.92 +-1.11; 1.24 / 0.50 | 0.15 +-0.10 / 0.00 +-0.00; 0.00 / 0.00 |
| BB against HJ | 2.53 +-0.87 / 0.86 +-0.33 | 0.60 / 0.30 | 5.13 +-1.55 / 1.88 +-0.72; 1.32 / 0.66 | 0.33 +-0.33 / 0.00 +-0.00; 0.00 / 0.00 |
| BB against CO | 1.90 +-0.59 / 0.89 +-0.26 | 0.49 / 0.16 | 3.52 +-1.08 / 1.64 +-0.48; 0.91 / 0.30 | 0.00 +-0.00 / 0.00 +-0.00; 0.00 / 0.00 |
| BB against BTN | 2.17 +-0.97 / 0.67 +-0.38 | 1.07 / 0.71 | 3.63 +-1.62 / 1.13 +-0.64; 1.79 / 1.19 | 0.00 +-0.00 / 0.00 +-0.00; 0.00 / 0.00 |
| first in UTG | 1.06 +-0.44 / 0.44 +-0.19 | 0.19 / 0.19 | 1.06 +-0.44 / 0.44 +-0.19; 0.19 / 0.19 | none |
| first in HJ | 1.71 +-0.47 / 0.94 +-0.28 | 0.83 / 0.55 | 1.71 +-0.47 / 0.94 +-0.28; 0.83 / 0.55 | none |
| first in CO | 1.52 +-0.80 / 0.53 +-0.14 | 1.44 / 0.93 | 1.52 +-0.80 / 0.53 +-0.14; 1.44 / 0.93 | none |
| first in BTN | 2.84 +-1.61 / 0.27 +-0.14 | 0.57 / 0.38 | 2.84 +-1.61 / 0.27 +-0.14; 0.57 / 0.38 | none |
| BTN against SB's 3-bet | 5.68 +-0.68 / 2.83 +-0.22 | 5.04 / 0.54 | 14.44 +-1.55 / 7.71 +-0.68; 10.37 / 1.66 | 1.78 +-0.53 / 0.66 +-0.29; 2.47 / 0.00 |
| BTN against BB's 3-bet | 5.49 +-1.90 / 1.77 +-0.74 | 5.42 / 0.00 | 9.99 +-3.99 / 2.64 +-0.81; 0.97 / 0.00 | 3.59 +-1.28 / 1.36 +-0.85; 7.53 / 0.00 |

- **Even so our five turn too much** (limits 1.5 / 0.3 with the error added): no opener against the big blind, no seat first in and no 3-bet pot keeps both. GTOpen alone keeps both for the big blind against UTG, HJ (large 0.30, on the line) and CO, and first in from UTG. Against BTN it is over on large (0.71), first in from HJ, CO and BTN too (0.55, 0.93, 0.38).
- **For the big blind it is the solved grades that differ, not those that stand on the chart.** Most are suited hands that we say to call and the other trainings, like our own chart, partly fold: T8s, 98s, 97s, 87s, 75s against UTG, 75s, 86s, K5s, K4s against HJ. There the exact solve went against the chart. All our trainings share the chart's groups of hands, so they can share its fault. GTOpen, which does not, sides with the solve in nearly all of them: of our "wrong" it turns 0.46, 0.51, 0.28 and 0.00% (limit 10).
- So a frequency elsewhere is weak evidence against a solved value. It is also no evidence *for* it.

## Reading 2: the value of a call with another source's raiser

Equity from every 25th turn and river of every flop, the same ones for all ranges.

| Raise, opener | clear calls / folds | bb a point of equity | mean move | long | dec23 | s102 | s103 | next | gtopen | our five, +- error | doubled: our five, gtopen | turned by |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2, UTG | 69 / 39 | 0.061 | 0.040 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 +-0.00 / 0.00 +-0.00 | 0.10 / 0.00, 0.00 / 0.00 | none |
| 2, HJ | 75 / 43 | 0.059 | 0.024 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 +-0.00 / 0.00 +-0.00 | 0.09 / 0.00, 0.00 / 0.00 | none |
| 2, CO | 82 / 34 | 0.057 | 0.020 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 +-0.00 / 0.00 +-0.00 | 0.00 / 0.00, 0.00 / 0.00 | none |
| 2, BTN | 99 / 29 | 0.061 | 0.018 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 +-0.00 / 0.00 +-0.00 | 0.26 / 0.00, 0.00 / 0.00 | none |
| 2.5, UTG | 40 / 9 | 0.078 | 0.056 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 +-0.00 / 0.00 +-0.00 | 0.32 / 0.00, 3.23 / 0.00 | none |
| 2.5, HJ | 51 / 13 | 0.072 | 0.030 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 +-0.00 / 0.00 +-0.00 | 0.24 / 0.00, 0.00 / 0.00 | none |
| 2.5, CO | 58 / 15 | 0.069 | 0.023 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 +-0.00 / 0.00 +-0.00 | 0.00 / 0.00, 0.00 / 0.00 | none |
| 2.5, BTN | 72 / 12 | 0.077 | 0.022 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 +-0.00 / 0.00 +-0.00 | 0.00 / 0.00, 0.00 / 0.00 | none |
| 3, UTG | 15 / 105 | 0.076 | 0.048 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 +-0.00 / 0.00 +-0.00 | 0.00 / 0.00, 0.00 / 0.00 | none |
| 3, HJ | 19 / 99 | 0.072 | 0.028 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 +-0.00 / 0.00 +-0.00 | 0.00 / 0.00, 0.00 / 0.00 | none |
| 3, CO | 24 / 92 | 0.072 | 0.024 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 +-0.00 / 0.00 +-0.00 | 0.00 / 0.00, 0.00 / 0.00 | none |
| 3, BTN | 41 / 76 | 0.076 | 0.022 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 +-0.00 / 0.00 +-0.00 | 0.00 / 0.00, 0.00 / 0.00 | none |

- Another raiser moves the value by 0.02 to 0.06 bb on average. Every clear mark is more than that away from zero: **no mark turns by more than 0.05 bb with any of the six, at any size.** Doubled, at most 3.2% turn (GTOpen, UTG at 2.5 bb), none at a large cost.
- The raisers are less far apart here than in pots after a 3-bet: 196 to 240 combos from UTG against our 231, 521 to 571 from the button against our 535.
- Not in it: how another range plays after the flop, the big blind's own range, the folds to a 3-bet. Equity missed most of the move in the small blind's pot. So this finds no fault; it is not a pass.

## Verdicts

| | 2 bb | 2.5 bb | 3 bb |
|---|---|---|---|
| big blind against UTG, HJ, CO, BTN | cannot be shown, no fault found | reading 1 **failed**, each of the four; reading 2 no fault found | cannot be shown, no fault found |
| first in, UTG, HJ, CO, BTN | | reading 1 **failed**, each of the four | |
| BTN against a 3-bet by SB, BB | | **failed**, both, also when counted the kinder way and by GTOpen (5.0 and 5.4% turned) | |

What would settle it: the calls solved again with the sources' own ranges on shared flops, the way of `VS-THREEBET-SETS.md`.

## A cut that only takes away

Grades withdrawn where GTOpen, or three of our five, turn the only right play or a "wrong". Found and counted on the same charts, so what is left has passed nothing; the figure after it is the mean of our five without the hands that have two right plays. Not in the app.

- BB against UTG: 9 marks, 1.3% of the grades; then 1.52 +-0.67 / 0.68 +-0.31. 75s fold wrong, 87s fold wrong, 97s fold wrong, 98s fold wrong, T8s fold wrong, J9s fold wrong, QQ call wrong, K9s fold wrong, A5s fold right
- BB against HJ: 10 marks, 1.3% of the grades; then 1.53 +-0.77 / 0.47 +-0.23. 75s fold wrong, 76s fold wrong, 86s fold wrong, J8s fold wrong, J8s call right, Q9s fold wrong, K4s fold wrong, K4s call right, K5s fold wrong, K7s fold wrong
- BB against CO: 7 marks, 0.9% of the grades; then 1.26 +-0.55 / 0.50 +-0.21. 53s fold wrong, 75s fold wrong, 85s fold wrong, 86s fold wrong, 96s fold right, Q8s fold wrong, A6s call right
- BB against BTN: 11 marks, 1.6% of the grades; then 1.27 +-0.97 / 0.33 +-0.33. 74s fold right, 98o call wrong, 96s fold wrong, J5s fold right, J7s call right, J8s call right, Q2s fold wrong, Q4s fold wrong, Q6s fold wrong, KJs call right, A5s call right
- first in UTG: 5 marks, 0.9% of the grades; then 0.54 +-0.39 / 0.19 +-0.14. Q9s fold right, QTs fold wrong, K5s raise right, K7s raise right, A3s fold wrong
- first in HJ: 4 marks, 1.1% of the grades; then 1.12 +-0.41 / 0.48 +-0.17. A4o raise right, 55 raise right, K8s fold wrong, K9s fold wrong
- first in CO: 7 marks, 1.4% of the grades; then 1.00 +-0.80 / 0.17 +-0.12. 22 raise right, 33 raise right, 98s fold right, J8s fold right, K3s fold wrong, K3s raise right, K5s fold wrong
- first in BTN: 5 marks, 0.8% of the grades; then 2.60 +-1.58 / 0.19 +-0.15. 64s raise wrong, T8s fold wrong, J4s fold right, J5s fold right, Q3s fold right
- BTN against SB's 3-bet: 13 marks, 5.9% of the grades; then 2.84 +-0.83 / 1.00 +-0.37. 33 fold wrong, 44 fold right, 75s call wrong, 86s call wrong, 96s call wrong, 97s call wrong, T7s call wrong, T8s call wrong, JJ call right, AKo call wrong, A2s call right, A3s call right, A7s call wrong
- BTN against BB's 3-bet: 8 marks, 5.1% of the grades; then 3.36 +-1.60 / 0.74 +-0.54. 22 call wrong, 33 fold wrong, 54s fold wrong, 75s call wrong, T7s call wrong, ATo call wrong, QJo call wrong, AKo call wrong
