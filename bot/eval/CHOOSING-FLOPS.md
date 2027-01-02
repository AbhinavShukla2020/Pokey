# Which questions are asked on graded flops

1 January 2027. Built in `trainer/web/js/choose-flop.js` and `chosenFlop()` in `drills.js`, switched by `FLOP_CHOICE` in `trust.js` (on). Simulated runs, 600 questions each.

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
| flop bet, acting last | 53% | 50% | 51%, ends after 382 questions |
| facing a flop bet | 49% | 46% | 43% |
| facing a check-raise | 48% | not run | 46% |
| draws, facing a bet | 51% | not run | 43% |
| 4-bet pots | 56% | not run | 49%, ends after 160 questions |
| 3-bet pots, button against a blind | 47% | not run | 48 to 51% |

Acting last "always bets" and "always checks" add up to 100%, so 50% is the least there can be.

**Where it is not enough**
- Hard never asks a hand twice, so the rare hands run out. Easy ones do not take their place: when a habit has been right in more than 55% of the last 40 questions and at least three in ten of the kinds looked for were not to be had, the drill ends and says so. "Play them again" brings the hands back, most of them in other suits (600 questions of 4-bet pots: 121 of 136 that came again never had the same cards and board twice).
- 3-bet pots, the cutoff against the big blind: 63% on level 2, 55% on Hard. On levels 2 and 3 a flop of a 3-bet or 4-bet pot rests until three in four of the others have come, and a rare kind of hand waits with it: without that rest it was 56% here, but the same few flops came back after 11 others. A pot is dealt only if it has at least four graded flops and no habit gets more than 65% of its questions, on any level (`fairIn`, worked out from the graded flops when the app runs). Questions with and without a bet to answer are judged apart. Where one of the two is a small kind (up to a quarter of the questions) and fails, only that kind is left out there. Dealt today: the button against either blind, the big blind against the cutoff, and the cutoff against the button after a 4-bet; no kind is left out in any of them. Not dealt, on Adapts and on Hard: UTG against either blind (one graded flop each) and the cutoff against the small blind (two, 66%). They can come back once more of their flops are graded (see the end), and can be looked at in Study. What Hard has asked is kept on the device for a week, so a drill that has run dry still says so after a reload.
- First to act in 3-bet pots: 25 hands in all flops have something to get wrong. Adapts asks them about 4 times in 100, Hard never. In 4-bet pots there are two such hands, and they are not asked.
- 4-bet pots, level 2: 44 to 46% of the questions fool none of the app's five simple players (Hard: 9%). Facing a flop bet it is 19%, facing a check-raise 19% (level 2).
- Habits are simulated. Nobody has measured what real players get wrong.
- Bet sizes cannot be chosen by: the app calls no size wrong on a flop (`FLOP_SIZES`).

On screen with the switch on (390 and 1280 wide): three drills played, and a question takes as long as before.

**Which flops to grade next in the three small 3-bet pots.** An estimate by `choosing/next-flops.mjs`, which takes an ungraded flop to ask what the same flop asks in the larger 3-bet pots. That guess could not be checked: none of the graded flops of these pots is graded in the larger ones too. In this order:

1. Cutoff against the small blind: Th9d3c
2. UTG against the small blind: QsTh4h
3. UTG against the small blind: Th9d3c
4. UTG against the big blind: Ks8h7h
5. Cutoff against the small blind: AdKh8s, 7s3h3d, AsQsQh
6. UTG against the small blind: 6s3c2c, AdKh8s, 7s3h3d
7. UTG against the big blind: 6s3c2c, QsTh4h, 3c2d2c

| best habit, facing a bet | now | after the first flop | after three | any 4 more, not chosen: share of draws at 65% or under | any 8 more |
|---|---|---|---|---|---|
| cutoff against the small blind | 66% | 52% | 47% | 75% | 91% |
| UTG against the small blind | 100% | 58% | 46% | 63% | 86% |
| UTG against the big blind | 59% | 51% | 48% | 93% | 99% |

Taken in this order the cutoff against the small blind is dealt after 2 more flops, and each UTG pot after 3: eight solves in all. Flops that are not chosen do it more slowly: with 4 more the three pots are dealt in 75, 63 and 93% of draws, with 8 more in 91, 86 and 99%. A flop that brings questions without a bet to answer no longer shuts a pot; those few questions are left out.

Scripts: `choosing/next-flops.mjs`, `choosing/flops-today.mjs`, `choosing/flops-pool.mjs`, `trainer/flop-choice.mjs`. Test: `trainer/test/practice/choosing-flops.test.mjs`.
