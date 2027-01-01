# In which order the 3-bet flops are solved (January 1, 2027)

Only the order of work: no grade, limit or rule changes. Files in `queue-order/`: `pots.mjs` (how often each pot comes up), `measure.mjs` (what flops are worth, with every subset of the voters), `early.py` (can solves be skipped), `order.py` (times, order, forecast), `list-new.json` (the list), `plan.tsv` (the same by flop, with hours).

## What was wrong with the old order
It finishes whole flops, four solves in a row; that is right and stays. But after a dozen mixed flops it has 152 of BTN v BB in a row, the slowest pot (9.4 minutes a flop), and after three more BTN v SB flops the next one would come only after more than 20 hours.
CO v SB, UTG v BB and UTG v SB are not on it at all. They have 2, 1 and 1 graded flops, take 3.5, 2.6 and 2.1 minutes a flop, and 95 stored flops of them are left. They belong to the kind that passed.

## The new order
Worth for each hour: fewer flops met again in that pot, a texture that is missing there, many hands that ask something and that simple players get wrong, less for cards that are ready in another pot. Stakes are alike in all six (20.5 to 21 bb in the middle), so they do not decide.

| Pot | Of these pots, by the charts | Dealt by Practice (49 flops, small) | Graded now | After 10 h |
|---|---|---|---|---|
| BTN v BB | 29% | 47% | 18 | 58 |
| BTN v SB | 22% | 16% | 13 | 40 |
| CO v BB | 17% | 12% | 12 | 19 |
| CO v SB | 14% | 12% | 2 | 18 |
| UTG v BB | 10% | 6% | 1 | 15 |
| UTG v SB | 8% | 6% | 1 | 14 |

Live 1/2 and 2/5 has fewer 3-bets than the charts; the shares between the pots were not measured there. HJ v BB stays shut, HJ v SB has no stored flops.

Flops ready (47 are now; "met again": share of the month's 3-bet flops that were dealt before in it, same pot and cards, simulated):

| Hours | Old order | Same rows, new order | New list | Met again: old / new list |
|---|---|---|---|---|
| 5 | 82 | 96 | **112** | 29% / 18% |
| 10 | 117 | 136 | **164** | 19% / 9% |
| 20 | 177 | 216 | **264** | 10% / 3% |
| 40 | 370 | 374 | **438** | 4% / 2% |

The old list needs 42 hours, the new one 46 with 95 flops more. After about 20 hours little is gained. The time of one flop is foretold to 28% in the middle, the sum to about 5%, on the finished flops.

## How many flops are enough
Practice deals about 80 new 3-bet flops in four weeks at 400 hands a week (49 in 17 simulated days, one player, one seed, with 38 graded flops; 25 of the 49 had been dealt before). About 38 of them BTN v BB, 13 BTN v SB, 10 each of the CO pots, 5 each of the UTG pots.
- Never the same one would need a rest until all others had been dealt, and as many flops as deals: about 38, 14, 10, 10, 5, 5. Now a board rests only until a third of all boards were dealt since (`unseen` in `drills.js`).
- As it deals now, with the new list: 9% again at 164 flops, 3% at 264. That is the sensible end. Never by chance is not reached with any number.

## Can solves be skipped?
Practically not, and it is not needed. A grade needs all voters, so another voter only takes grades away; stopping when too few are left would be safe. But of 47 finished flops none ended under 50% graded (50 to 77%).
Stopping under 5 hard hands would have saved 2 of 188 solves, under 8 hard hands 10 of 188 (5%).
What helps costs nothing: the app's own solve foretells the hard hands that stay (r = 0.93, and 0.97 for all that ask something); 63% of the hard ones stay. So poor flops go to the end of the list before any solve: 28 of 439 are foretold under 5. It is a rough guide for the worst ones: the three finished flops that ended under 5 were not foretold.

## Open
- **UTG v BB rests on one test flop**, and that one is over the limit for large errors by itself (0.45% and 0.33%, limit 0.3%; turned 1.68% and 1.18%, limit 1.5%). The limits are for the mean of the kind, which passed. Better: solve three of its new flops with `next` and `gtopen` too, with a rule written down before, or use `order.py --without utg-bb3`.
- The shares dealt by pot will shift as the small pots get more flops. The weights in the order are judgement, not measured.
- Nothing was solved for this.
