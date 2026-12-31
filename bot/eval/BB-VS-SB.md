# The big blind against the small blind's raise to 3 bb

## The plan, written down before any value was looked at (December 30, 2026)

Asked: everybody folds to the small blind, who raises to 3 bb, 100 bb deep. Which hands should the big blind call with, and which fold? 3-bets get no grade.

**Why it is closed today.** Not for want of flops. The small blind's raising range is not settled (`PREFLOP-EXACT.md` on branch preflop-exact, `pot-trust.md`): raising and limping are worth nearly the same to it, so training leaves partly to chance which hands do what. The app's chart raises 381 combos, six other trainings 340 to 373, the charts of December 23 only 169, and the overlap is 27 to 70%. Exact flops against one of those ranges answer that range. The charts stay as they are.
So this asks another question: *which of the big blind's answers are the same whichever of these ranges the small blind has?* Only those can be graded.

**Seen by then.** The ranges; from `pot-trust/sources.txt` that a call earns 0.65 bb on average over the big blind's calling range and that 1% of its calls clearly lose; from `pot-trust.md` that the grades *after* the flop fail in this pot. No value of a single hand. Two hands' names (AA, 72o) are not checked against anything here.

**Material.** The 85 stored flops of `sb-bb`, solved to 0.1% of the pot with the ranges of the live charts (md5 a112a276). Those the Modal run for thin pots makes are added once they are collected, under the same rule. Nothing is solved for this.

**Value of a call over a fold**: what the hand wins in the solved pot from the flop on, less the 2 bb that the call costs. Average over flops, weights and equity correction as in `VS-THREEBET.md`, equity against the small blind's range on all 1,755 flops.

**Error**, joined by squares, as there:
1. twice the standard error from leaving out one flop at a time;
2. *another raiser*: the largest move of the value over **seven** others: an eighth fewer combos (the weakest go), an eighth more (all hands a little), and the raising ranges of five other trainings (December 23, `long`, `s102`, `s103`, `blueprint-next`). By slope times the change of equity.
   This stand-in is held against real solves: ten of the stored flops were also solved with the ranges of December 23 and of `long` (pot-trust). If it misses their moves by more than half of their size on average, it counts double;
3. 2% of the pot (one pass only), and 0.03 bb.

**Marks**, as there: *call* or *fold* if the value is further from 0 than its error and than 0.05 bb and has that sign without the correction. **Stricter here:** it also has to be the same mark, beyond the flop error alone, with each of the seven raisers. A mark that goes against the chart's own play needs 1.4 times the error, else the better side is only named. Hands outside the solved range (the chart calls them less than about one time in sixteen) are *not sure*.

**The 3-bet.** It was not measured, so it never has a grade. A fold that is worse than a call is wrong whatever a 3-bet is worth, and the other way round. A hand that the chart 3-bets one time in ten or more is not dealt; where the chart mostly 3-bets, only the worse one of call and fold can be wrong.

**Are the flops enough, and a fair picture?** They were chosen, not drawn. Shown, not assumed:
- with the weights, the hand's equity on the chosen flops against its equity on all flops, before the correction: at most 0.01 off on average over hands;
- *halves*: values from every second flop against the rest; at most 5% of the hands further apart than their flop errors joined;
- *half as many*: with every second flop only, no hand goes from a clear call to a clear fold or back;
- *flops never used*: the ten flops of the Modal run that are here already are not in the measurement. Their values, predicted from the 85 by the slopes, must be right on average to within twice the standard error over those ten, for calls of the range as a whole.

**The pot stays closed** if one of these fails, if more than 30% of what the chart calls is a clear fold, or if AA, KK, QQ, AKs, AQs, JJ or TT, as far as they are in it, are not worth a call. It is graded but not dealt if fewer than five hands are clear calls or fewer than five clear folds, among those that may be dealt.

**Hard hands** are counted by the three simple players that answer one raise today, two of three wrong, nothing changed. Whatever comes out is reported, zero too.

## Result, December 30, 2026: the pot stays closed

85 stored flops, 122 hands. Nothing in the app changed. Scripts: `bb-vs-sb/` (`redo.sh`); figures, not for grading: `bb-vs-sb-marks.tsv`.

| Test | Limit | Found | |
|---|---|---|---|
| Equity on the chosen flops against all flops | 0.01 off on average | 0.0143 (hardly any lean: +0.0004 with its sign; at most 0.043) | **fails** |
| Halves of the flops | 5% of hands apart | 0 of 122 | passes |
| Half as many flops | no call becomes a fold | none; clear marks 43 and 55 with a half, 62 with all | passes |
| Ten flops never used | off by at most twice the standard error | +0.076 bb, standard error 0.032 | **fails**, narrowly |
| Stand-in for another raiser | misses at most half of the move | misses 82%; 0.256 of 0.319 bb for December 23, 0.080 of 0.089 for `long` | counts double |
| Chart calls that are clear folds | 30% | 0% | passes |

- **No hand is a clear fold.** 62 would be clear calls, 60 are close, none a fold. The lowest value of all is -0.08 bb, and the 2% of the pot alone allows 0.12. So even with every test passed this pot would not be dealt: "always call" would be right every time.
- **More flops will not change that.** They could mend the two tests that failed. They do not make folds, because the hands that are surely folds (those the chart never calls) are not in the solved range, and the weakest hands in it come out about even.
- **Who the small blind is matters more than the flops**, as `PREFLOP-EXACT.md` had found: against the range of December 23 the same hands lose 0.26 bb on average on the ten flops solved for it, small pairs and 54 gain up to 0.9. Equity does not see that.
- *Hard hands:* none, since nothing is dealt. Of the 62 would-be calls 25 fool two of the three simple players (16 of them seldom 3-bet), all of them hands to call.

What would open it: solved flops against two or three of the other raising ranges, with every hand in the big blind's range, the ones the chart folds too. That is new solving.
