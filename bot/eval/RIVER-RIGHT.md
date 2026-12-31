# River plays that are called right and are not

31 December 2026. After `SIZE-LATE.md`: with ranges out of a finer turn (B) 2.0% of the river marks for the play were false at the 8% line, limit 1.5%. The limits and the meaning of false, large, A and B are the ones written there. All 300 rivers of that work are for choosing here.

## What the false ones have in common

At the 8% line, all 300 rivers, B: 1.88% false, 0.56% large. Nine in ten marks say "right", and most of the false ones do.

| | share of "right" marks | false |
|---|---|---|
| the two best plays within 0.25% of the pot | 49% | 4.1% |
| further apart than 0.5% | 47% | 0.2 to 0.7% |
| hand makes the play under 15% of the time | 7% | 10.5% |
| 15 to 30% | 6% | 6.9% |
| 30 to 50% | 8% | 4.2% |
| 97% and more | 59% | 0.3% |

- **Close hands.** The solver is level between two plays, and with slightly other ranges one of them is behind. 93% of the falsely "right" ones are within 0.25% of the pot.
- **How the turn went.** All marks: turn checked through or the second player's bet called 1.49% false, first player's bet called **2.95%** (large 1.00), turn raised **4.7%** (3.5). With the app's own ranges the bet of the first player is no worse than the rest (0.78%), so it is the turn solution, not the river.
- All-ins are not worse than other bets (2.3% against 3.6% of the "right" marks), nor does the kind of hand matter much (1.7 to 2.9%). Pots: UTG against the big blind worst, 2.7% against 1.7 to 2.4.
- "Wrong" is false most for raises when facing a bet (4.2%).

**A better turn on the device does not mend it.** All 300 again with the app's river after two other turns, held against B: the app's sizes to 0.05% instead of 0.2% (10 s in the middle on two server cores), and five bet sizes to 0.1% (12 s). False at 8%: 1.91 and 1.93% (today 1.88). After a bet of the first player: 2.78 and 2.91% (2.95).

## The rule (chosen on the 300, committed before new spots were dealt)

In `grade()`, rivers with two players:
1. **No grade** after a turn on which the first player bet or anybody raised (`turnDoubt`), and Practice does not deal such rivers.
2. **Right** only if the hand makes that kind of play at least 30% of the time (`RIVER_RIGHT`; was 15%, or any share if level). Under that: no grade.
3. **Wrong** from 12% of what is at stake (`RIVER_WRONG`; was 8%), if played under 15%.

On the 300, by the app's own `grade()`: A 0.48 +- 0.08 false, 0.12 large; B **0.72 +- 0.09 false, 0.17 large** (to spare a third: 1.0 and 0.2). About 100 variants were looked at, so these flatter. Without point 1 no variant with raises in it keeps a third to spare.
What it costs: 75 of 300 rivers are not dealt any more. On the others 56% of the choices have a mark (66% before), but the solver's favourite play has one for 98% of the hands.
Known weak place: facing a bet the large ones are 0.39% by themselves, and 27% are unknown because the finer solve hardly makes that bet.

## Judging, once

- 300 new rivers dealt by the same plan from the judging flops (seed `two`), without any flop, in any suits or pot, that was dealt before (`size-late-out/used-flops.json`). Fewer if the pots run out of flops; not under 200.
- **Passes** if all marks given, under A and under B, are false in at most 1.5% with the standard error added, and large in at most 0.3%. Groups are reported and do not decide.
- **Fallback, named now, judged on the same spots only if the rule fails:** right from 40%, and no mark for a raise when facing a bet. On the 300 under B 0.51% false and 0.09 large. If that fails too, Practice stops grading rivers with the marks that fail, and I say how many.
