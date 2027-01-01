# The opener's answer to a 3-bet, with five sets of ranges

## The plan, written down before any value with other ranges was looked at (January 1, 2027)

`VS-THREEBET.md` left most hands close. Its errors have three parts: the flops, *another 3-bettor* (a stand-in, never solved), and 2% of the pot. The solves of `THREEBET-AGREE.md` now hold the same flops with four other sets of ranges for both players. So "another 3-bettor" can be measured in place of guessed.

**Seen by now**: the table `vs-threebet-marks.tsv` (values, errors and equities with the app's ranges; which hands are close), how many flops each set has, and that `dec23` is furthest from the others. No value of a call with other ranges, and none at all in CO v BB.

**Pots**: a 3-bet by a blind with at least ten flops solved with every set: BTN v BB (18), BTN v SB (13), CO v BB (12). CO v BB was never measured here. The flops are those finished on January 1, 08:55. 3-bets in position are measured elsewhere.

**Value with the app's ranges** and its flop error: as in VS-THREEBET.md, over every stored flop.

**Value with another set** = the app's value + the mean difference (other set less app) on the flops both were solved on.
- Weights: those of the app's average. The shared flops were drawn from the stored ones by chance.
- The difference is moved by the app's slopes times what its equities leave: (equity against this set's 3-bettor less equity against the app's, over all 1,755 flops) less (the same over the shared flops); the same for the square.
- Its error: leaving out one shared flop at a time, times Student's t for 95% at that number of flops (2.11, 2.18, 2.20), not 2.

**Error of a set**, joined by squares: the app's flop error; the error of the difference (nothing for the app itself); 2% of the pot; 0.03 bb. The stand-in for another 3-bettor is left out, since five of them are really there. Everything else counts as before.

**Mark**: *call* or *fold* only if with **each of the five sets** the value is further from 0 than that set's error and than 0.05 bb, all on the same side, and the app's has that sign without the equity correction too. A set that lacks the hand, or holds it on fewer than ten shared flops: no mark. Else *close*.
The table takes value and error of the set that is least sure (value over error). Against the chart's own play the line of 1.4 times the error stays, for that set.

**Marks of today.** A mark stands where the old rule gave it, but is **taken back** if any set's value has the other sign. So this can take grades away too.

**4-bets** are still not measured, and a hand that the chart 4-bets one time in ten or more is still not dealt. The 4-bet pots have six stored flops of use and no verdict yet.

**Truth check.** Each of the four other sets in turn is left out, the hands are marked by the four that remain, and the one left out is asked. A pot fails if, over the four rounds together, more than 1.5% of the marks have the other sign there, or if a single one has it by more than that set's error. A failed pot gets no new marks.

**A pot is left out** for the two reasons of VS-THREEBET.md as well: more than 30% of what the chart calls is a clear fold; or one of AA, KK, QQ, AKs, AQs, JJ, TT, as far as held, is a clear fold or has a value under 0. It is dealt with five clear calls and five clear folds, as before.

**Hard**: `habits.js` as it stands, no player changed.

**How many flops**: for a close hand whose five values have the same sign, the number of shared flops at which the weakest set would be sure, if values stay and the error of the difference falls with the root of the number. Where the other parts alone are larger than the value: no number of flops settles it.
No second rule is tried on these flops.

## Result (January 1, 2027): no new grade, seven taken back

Scripts: `vs-threebet/sets.py` (and `sets-chart.mjs`, `eq.c`). Table with every value: `vs-threebet-sets.tsv`. Nothing was solved and no limit was changed after the values were seen.

| Pot | Flops, app / shared | Truth check: turned (1.5%) | Clear with all five sets | of them new | Verdict |
|---|---|---|---|---|---|
| BTN v BB | 174 / 18 | 2 of 43 (4.7%), none beyond its error | 8 (7 calls, J2s a fold) | 0 | fails the truth check |
| BTN v SB | 180 / 13 | 0 of 36 | 8, all calls | 0 | passes, but adds nothing |
| CO v BB | 33 / 12 | 0 of 25 | 6 (QQ AKs AKo JJ AQs, and JTo a fold) | not used | left out: TT is under a fold with two sets; and only one clear fold |

- **Taken back**, for the value has the other sign with at least one set: KJo, Q8s, Q6s v BB; 55, 44, Q9s, Q7s v SB. Q8s and Q9s had no verdict in the app before, so there it is five. KJo and 55 were not dealt.
- **Dealt: 34 -> 31** (v BB 17 -> 16, v SB 17 -> 15). Graded with a verdict: v BB 24 -> 22, v SB 25 -> 22, CO v BTN 7 as before (not looked at here).
- **The stand-in for another 3-bettor was not what kept hands close.** With it gone, 2% of the pot (0.41 bb) and the flops remain, and most values lie within 0.6 bb of zero in a pot of 20 bb. `dec23`, whose blinds 3-bet most, likes calls more, the others less.
- **Hard: one, 54s v BB, as before.** All five sets put its call above a fold, by 0.44 to 0.98 bb, but only the app's by more than its error.

### More flops?

For hands without a verdict today, shared flops at which all five sets would be sure, if the values stay: T6s in CO v BB 24, K2s v BB 54, ATs v SB about 210 (and the chart 4-bets it 21%). T6s and K2s are folds that the chart mostly calls, so they need 1.4 times the error. For that no number of shared flops is enough: the app's own flop error would have to shrink as well. For every other one the other errors alone are too large, or the sets differ in sign.
At the very best, with every flop known and the values as they are, these would be new: v BB K3s (4-bet 10%, so not dealt); v SB AQo, 88, ATs, KTs (all 4-bet 15% or more, so not dealt); CO v BB AJs, KJs (4-bet over 20%), A7s, J9s, T9s, Q5s, T6s.
So more flops of the same kind add nothing that could be dealt in the two BTN pots, and about five hands in CO v BB, if that pot got past TT.

### How often each pot comes up

Six seats, 100 bb, our charts, everybody else out, as a share of all single 3-bets: BTN v BB 12.5%, BTN v SB 11.9%, CO v BTN 8.7%, CO v BB 7.5%, SB v BB 7.4%, CO v SB 7.3%, HJ v BTN 6.3%, HJ v SB 5.8%, HJ v BB 5.4%, HJ v CO 5.1%, UTG v BTN 5.1%, the other UTG pots about 4% each.
Measured: 33%. Largest gaps: CO v BB, SB v BB (the small blind's own open, which is closed for other reasons too), CO v SB (33 stored flops, but two with other sets).

### What would give more hands

Hands that are opened and then nearly always folded on the chart have no value, since they are not in the solved ranges: 31 v BB, 37 v SB, 13 in CO v BB, 22 in CO v SB (QJo, KTo, A9o, A5o ..). They could be had by solving with a trace of these hands added. JTo in CO v BB, the one such hand that is held, is clear: -1.9 to -2.6 bb.
It needs a plan of its own and new solves. None of them would be *hard* as a fold: at most two of the five players call them.
