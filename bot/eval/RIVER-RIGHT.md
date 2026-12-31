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

## The judgement (Dec 31, once, after the rule was committed): it passes

300 new rivers on 69 different flops (suits do not count), none dealt before; two had no finer turn, so 298 under B. 62 of the 300 came after a turn that gets no grade.

| all marks given | false | large | |
|---|---|---|---|
| A, the app's ranges | 0.52% +- 0.07 | 0.15% +- 0.04 | passes |
| B, ranges from a finer turn | **0.95% +- 0.10** (+- 0.13 counted by flop alone) | **0.23% +- 0.05** (+- 0.07) | **passes** (limits 1.5 and 0.3) |
| the fallback, B, not needed | 0.73% +- 0.09 | 0.13% +- 0.03 | |

Unknown, because the finer solve hardly gets there: 5.2% under A, 7.1% under B. On rivers that are still graded 56% of the choices have a mark, and the solver's favourite play has one for 98.2% of the hands. Table: `size-late-out/judge-river.txt`.

**Open: facing a bet.** By itself it has 0.40% +- 0.10 large ones under B (0.32 under A), over the limit of 0.3. Groups did not decide here, as written above. In the next judging, facing a bet is counted alone and has to pass alone. Calls are false in 1.29% +- 0.25, raises in 0.66%.

Not checked: opponents who play far from the solution, other ranges before the flop, another solution of the flop, solves that stop early, rivers of more than two players. The large share by flop alone (0.23 +- 0.07) reaches the limit when one error is added: it passes as the rule was written, with little to spare.

## What a price means: the best play afterwards, or the average one

Two ways to price a play: what the hand earns with its own average play afterwards (`probe`), or with its best play afterwards (`prospects`, which the app uses on turns and rivers). Counted on 40 turns and 60 rivers of the size judging (`trainer/engine/examples/followup.rs`), as shares of what is at stake, before the river rule above (rivers wrong from 8%, turns from 4%).

| played | turns: average price, best price | called wrong only by the average price | rivers: average, best | only by the average |
|---|---|---|---|---|
| never (under 0.1%) | 26.0%, 22.7% | 10.6% of the wrong ones | 28.5%, 28.2% | 2.1% |
| 0.1 to 5% | 6.9%, 7.0% | 10.2% | 9.5%, 9.5% | 0.9% |
| 5 to 15% | 3.8%, 4.1% | 13.1% | 8.6%, 8.6% | 0.1% |
| all | 11.9%, 10.7% | **10.6%** | 14.4%, 14.2% | **1.9%** |

So the average price would call one wrong turn play in ten wrong that is not. The app's marks do not have this fault. A flop solved on the device would (`LiveSolver::probe`), but nothing is graded there.

## After the rule

`river-thin` (bet a medium hand for value) loses most of its hands: a missed thin bet seldom costs 12%. A live search dealt it 3 of 8 times, 8 of 8 before. It comes from the stored hands only. The other four river drills: 32 of 32 dealt, none after a turn without a grade.
