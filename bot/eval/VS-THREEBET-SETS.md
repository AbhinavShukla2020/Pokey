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
