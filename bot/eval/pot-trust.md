# Which held-back pots can be graded after all? Results

27 December 2026. Plan, limits and flops were fixed before: `pot-trust-plan.md`. Counts: `pot-trust/first-half.txt`, `pot-trust/counts.txt`; distances of the ranges: `pot-trust/sources.txt`.

## First: one of the two yardsticks fails
Practice deals co-btn today, and it misses all but the third limit by far: 4.9% of the grades turn (limit 1.5%), 1.9% at a cost of 2.5% of the pot or more (limit 0.3%). btn-bb passes. So the other pots that are dealt today were measured too (added to the plan after the
first half, before they were solved): the other calls in position fail like co-btn, and the big blind against UTG, HJ and CO misses narrowly.
The app's line between "sure" and "not sure" is in the wrong place: who called matters, not whether there was a 3-bet. Where the big blind calls, the ranges are wide and an error in them moves little. Where somebody calls cold, 30 to 70 combinations are left, and the sources share only 30 to 70% of them.

## Per kind, today's rule
Mean of three other sources of ranges, +- one standard error over flops. Limits: 1.5 / 0.3 / 10%.

| Kind | Stored flops | Tested | Turned % | Large % | "Wrong" marks false % | Graded % | By the plan |
|---|---|---|---|---|---|---|---|
| *dealt today:* btn-bb | 92 | 10 | 0.73 +-0.10 | 0.12 +-0.03 | 1.3 | 74 | passes, on each half too |
| *dealt today:* co-btn | 24 | 5 | 4.90 +-0.83 | 1.87 +-0.41 | 9.7 | 78 | **fails** |
| *dealt today:* utg-btn, hj-btn, utg-co, hj-co, utg-hj | 120 | 5 | 5.70 +-0.17 | 2.70 +-0.24 | 9.6 | 79 | **fails** |
| *dealt today:* utg-bb, hj-bb, co-bb | 253 | 7 | 1.80 +-0.23 | 0.43 +-0.13 | 3.2 | 76 | misses narrowly; all 17 big blind flops together 1.17 +-0.17 / 0.25 +-0.07: only just met |
| blind against blind (sb-bb) | 85 | 10 | 2.93 +-0.70 | 0.57 +-0.28 | 2.9 | 80 | fails |
| small blind calls | 63 | 6 | 5.07 +-0.48 | 1.55 +-0.43 | 5.8 | 75 | fails |
| 3-bet in position | 165 | 10 | 4.36 +-0.55 | 1.64 +-0.32 | 6.9 | 73 | fails |
| 3-bet from the blinds | 231 | 14 | 4.65 +-0.62 | 1.55 +-0.33 | 5.8 | 79 | fails |

The 17 flops together flatter the big blind's calls: 10 of them are btn-bb, which is 92 of the 345 stored ones. Weighted by stored flops it is 1.5 / 0.35%, so not met.
The third limit is met everywhere: when the app says "wrong", that is false in 1 to 10% of cases. Most of what turns is "right" that ought to be "wrong".

## A wider "no grade" line
| Kind | Line chosen on the first half | There | Second half, unseen | Graded | |
|---|---|---|---|---|---|
| sb-bb | 4%, 40%, 0 | 0.93 / 0.17 | **2.97 / 0.61** | 63% | fails |
| 3-bet in position | 10%, 15%, 1% | 0.51 / 0.18 | not solved | 12% | says too little (under 40%) |
| 3-bet from the blinds | 10%, 15%, 1% | 0.48 / 0.14 | not solved | 17% | says too little |
| co-btn | 10%, 15%, 1% | 0.90 / 0.29 | not solved | 15% | says too little |
| small blind calls | none of 45 | nearest 1.97 / 0.63 | - | 37% | closed |
| other calls in position | none of 45 | nearest 0.78 / 0.44 | - | 16% | closed |
| utg-bb, hj-bb, co-bb | 6%, 15%, 0 | 1.03 +-0.11 / 0.18 +-0.06 | **not confirmed**: chosen and counted on the same 7 flops | 67% | promising, about $4 to confirm |

## How much hangs on one source
The charts of 23 December are the farthest from the app's. Without them, looked at after the count and so no verdict: co-btn 2.35 / 0.53, other calls in position 3.24 / 1.27, small blind calls 2.74 / 0.54, 3-bet pots 3.08 / 0.98 and 2.87 / 0.83: they fail all the same.
Only two kinds would change sides: **sb-bb 0.72 / 0.10** and the big blind against UTG, HJ, CO 0.84 / 0.15. The charts of 23 December let the small blind raise 169 combinations, the app's 381, and all four newer trainings 340 to 373.
If somebody can show that the narrow raise is an error, sb-bb is the first kind to test again, on new flops.

## What to do
- Open none of the held-back kinds: **0 of the 851 flops**. 544 of them belong to kinds that were tested and fail; 307 to kinds that were not tested (5 bb opens 180, raises to 4.2 bb 60, iso 48, 4-bets 13, sb-bb3 6).
- By the same limits co-btn, utg-btn, hj-btn, utg-co, hj-co and utg-hj (144 flops) do not belong among the dealt ones. They are no better than the 3-bet pots that are held back.
- The big blind's calls against UTG, HJ and CO (253 flops): on the edge. Confirm the line "wrong only from 6% of the pot" on new flops before using it.
- What would open more is better ranges, not more flops: the flops are exact, the preflop charts are a short training.

## What this does not show
- The sources are no truth. They are other trainings and a correction, so a turned grade says "not certain", not "the app is wrong". What all share stays unseen: the same 200 groups of hands per street after the flop, and a raiser's range that nobody has checked exactly.
- **x** turns little by construction in pots where it changes the ranges little (3-bet pots: 0.6 to 0.9%), and so lowers the means there. The real figures are rather worse than the table, not better.
- 5 to 14 flops per kind; single pots (one flop each for calls in position) have no verdict of their own. Standard errors are over flops only, not over sources.
- Turns, rivers, other depths, limped pots, opponents who play far from the solution.

## Checks and cost
Modal and Mac gave the same bytes on btn-bb3 AcQd2d. Solving to 0.2% in place of 0.1% with the same ranges turned 0.00% of the grades on three flops. All 201 test solves pass the file checks.
Job 5 lost 7 solves when the Mac lost its network; they were solved again in job 6. At most $18.8 of $20.
