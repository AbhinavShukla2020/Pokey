# Which questions are asked on graded flops

1 January 2027. Built in `trainer/web/js/choose-flop.js` and `chosenFlop()` in `drills.js`, behind `FLOP_CHOICE` in `trust.js` (off). Set down unfinished: turns and rivers came first. Simulated runs, 600 questions each.

**Today.** Share of questions a habit gets right (600 questions; always bets / always checks or calls are in the same lists):

| | best habit, level 2 | best habit, Hard | different questions, flops (level 2) | five commonest lessons |
|---|---|---|---|---|
| flop bet, acting last | 76%: bets top pair and any draw | 78%, the same | 517, 323 | 45% |
| facing a flop bet | 57% | 62%: calls with a pair or a draw | 593, 396 | 45% |
| facing a check-raise | 69%: always raises | ended after 28 questions | 594, 359 | 42% |
| draws, facing a bet (505 of 600) | 73%: always calls | not run | 583, 376 (whole drill) | 51% |
| 3-bet pots, facing a bet | 66 to 71% in the three commonest pots: calls with a pair or a draw | not run | 534, 47 | 43 to 50% |

A lesson is the kind of hand, its draws and the answer. The 4-bet drill was not run.

**New choosing.** Every hand of every graded flop gets a type: kind of hand, and which plays are right and wrong. `flop-choice.mjs` counts them and sets how often each should come, so that no habit gets through (116 kB of data). Same counts:

| | level 2 | level 3 | Hard |
|---|---|---|---|
| flop bet, acting last: best habit | 61% | 57% | 62% |
| same: different questions, flops | 491, 296 | 457, 292 | 600, 312 |
| facing a flop bet: best habit | 52% | 51% | 48% |
| same: different questions, flops | 592, 385 | 590, 368 | 600, 359 |

**Short of the aim** (under 60% on level 2, under 50% on Hard): acting last, "bets top pair and any draw" stays at 61 and 62%. Only some 90 hands are draws that should be checked, and Hard never asks one twice.

**Left open**
- The four other drills have weights but were not played through.
- Facing a flop bet on level 2, 26% of the questions fool none of the app's five simple players (11% today).
- Bet sizes cannot be chosen by: the app calls no size wrong on a flop (`FLOP_SIZES`).
- Nobody has looked at it on screen. `index.mjs` does not write the list yet, and no test says when it is out of date.

Scripts: `choosing/flops-today.mjs`, `choosing/flops-pool.mjs`, `trainer/flop-choice.mjs`. Test: `trainer/test/practice/choosing-flops.test.mjs`.
