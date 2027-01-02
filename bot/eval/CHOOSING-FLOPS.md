# Which questions are asked on graded flops

1 January 2027. Built in `trainer/web/js/choose-flop.js` and `chosenFlop()` in `drills.js`, behind `FLOP_CHOICE` in `trust.js` (off). Simulated runs, 600 questions each.

**Today.** Share of questions a habit gets right (600 questions; always bets / always checks or calls are in the same lists):

| | best habit, level 2 | best habit, Hard | different questions, flops (level 2) | five commonest lessons |
|---|---|---|---|---|
| flop bet, acting last | 76%: bets top pair and any draw | 78%, the same | 517, 323 | 45% |
| facing a flop bet | 57% | 62%: calls with a pair or a draw | 593, 396 | 45% |
| facing a check-raise | 69%: always raises | ended after 28 questions | 594, 359 | 42% |
| draws, facing a bet (505 of 600) | 73%: always calls | not run | 583, 376 (whole drill) | 51% |
| 3-bet pots, facing a bet | 66 to 71% in the three commonest pots: calls with a pair or a draw | not run | 534, 47 | 43 to 50% |

A lesson is the kind of hand, its draws and the answer. The 4-bet drill was not run.

**New choosing.** Every hand of every graded flop gets a type: kind of hand, and which plays are right and wrong. `flop-choice.mjs` counts them and sets how often each should come, so that no habit gets through (116 kB of data; `index.mjs` runs it). While hands are dealt, a habit that was right too often in the last 40 questions meets hands it gets wrong. Best habit, 600 questions without a break:

| | level 2 | level 3 | Hard |
|---|---|---|---|
| flop bet, acting last | 53% | 50% | 50% over 300 questions, 60% over 600 |
| facing a flop bet | 49% | 46% | 44% |
| facing a check-raise | 48% | not run | 45% |
| draws, facing a bet | 51% | not run | 46% |
| 4-bet pots | 53% | not run | 48% over 300 questions, 62% over 600 |
| 3-bet pots, button against a blind | 47 to 49% | not run | 47 to 50% |

Acting last "always bets" and "always checks" add up to 100%, so 50% is the least there can be.

**Where it is not enough**
- Hard never asks a hand twice. After some 300 questions of one drill in one sitting the rare hands run out.
- 3-bet pots of the cutoff: 57% on level 2 and 58% on Hard against the big blind. Against the small blind, and UTG's pots, one habit is right in 54 to 100%, but those are 5 to 27 questions of 600.
- 4-bet pots: 44 to 46% of the questions fool none of the app's five simple players. Facing a flop bet it is 19%, facing a check-raise 19% (level 2).
- Habits are simulated. Nobody has measured what real players get wrong.
- Bet sizes cannot be chosen by: the app calls no size wrong on a flop (`FLOP_SIZES`).

On screen with the switch on (390 and 1280 wide): three drills played, and a question takes as long as before.

Scripts: `choosing/flops-today.mjs`, `choosing/flops-pool.mjs`, `trainer/flop-choice.mjs`. Test: `trainer/test/practice/choosing-flops.test.mjs`.
