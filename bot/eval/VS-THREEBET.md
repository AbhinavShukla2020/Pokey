# The opener's answer to a 3-bet

## The plan, written down before any value was looked at

Asked: when BTN or CO opened to 2.5 bb, 100 bb deep, and one player 3-bets to the size of our charts, which hands should call and which fold? Pots: BTN v BB (3-bet to 10), BTN v SB (10), CO v BTN (7.5).

**Seen by then.** The charts, which hands the solved pots hold, that the flops came to within 0.1% of the pot, and the passes of BB-SIZES.md. No value of any hand in these pots.

**Material.** The library's flops of these pots (33 each) and those of the Modal run for thin pots, whatever is finished when it is read. All solved with the app's full menu, the ranges of the live charts (md5 a112a276) and its rake (5% up to 4 bb). Nothing is solved for this.

**Value of a call over a fold**: what the hand wins in the solved pot from the flop on, less what the call costs (7.5 or 5 bb). Per flop it is averaged over the hand's suits, each with the 3-bettor's hands it leaves possible.
- *The flops were chosen, not drawn.* Each has the weight of `weigh()` in `flop-set.mjs`, times how often the hand and the 3-bettor's range leave it possible.
- *What that leaves is taken out by equity.* For every hand its equity against the 3-bettor's range is worked out exactly on all 1,755 flops. The value is regressed on equity and its square, one slope for pairs, one for suited and one for offsuit hands,
  and the average is moved by slope times (all flops less chosen flops). A set that comes too often among the chosen flops then counts no more than it should.

**Error**, joined by squares:
1. twice the standard error from leaving out one flop at a time, slopes and all;
2. *another 3-bettor*: an eighth fewer combos (the weakest by equity against the caller go) and an eighth more (all hands get in with the same small share). The solves are not made again, so the value is moved by the slope times the change of equity; the larger of the two counts.
   That stand-in is held against the pots of BB-SIZES.md first, where both raisers were solved: it must give the solved moves to within half of their size on average, else it counts double;
3. *one pass only*: the pots were solved for a caller with the hands the chart calls. In BB-SIZES.md, where the chart called too much too (11 to 24% of its calls were clear folds), settling moved the values in its range by 0.02 to 0.05 bb on average, by 0.15 at most, in pots of 6.5 bb, and no hand went from fold to call. Here 2% of the pot.
To this 0.03 bb are added, because solves stop short of exact.

**Marks**, as in bb-exact: *call* or *fold* if the value is further from 0 than its error and than 0.05 bb, and has that sign without the equity correction too; else *close*. A hand outside the solved range (the chart calls it less than about one time in twenty) has no value: *not sure*.

**4-bets** are not measured: these pots do not hold them. A 4-bet is never graded, right or wrong. Fold against call stands without it: a fold that is worse than a call is wrong, whatever a 4-bet is worth, and the same the other way round. Practice deals no hand that the chart 4-bets one time in ten or more, for its best play is not known.

**A pot is left out** if
- more than 30% of what the chart calls is a clear fold: then the pot was solved for another caller than the right one, further off than the passes above can speak for;
- AA, KK, QQ, AKs, AQs, JJ or TT, as far as they are in it, are not worth a call;
- the truth check fails: values from one half of the flops, with their errors, against the other half; more than 5% of the hands further apart than their two flop errors joined by squares.
Practice needs right answers of both kinds: a pot where fewer than five hands are clear folds or fewer than five clear calls is graded, but not dealt.

## Results, December 30, 2026

Marks: `vs-threebet-marks.tsv`; scripts: `vs-threebet/`; `redo.sh` there does all of it again with other flops, and says which marks changed. The Modal run was still going, so its finished flops were read once.

| Pot | Flops | Hands | Call | Fold | Close | Chart calls that are clear folds | Halves of the flops apart |
|---|---|---|---|---|---|---|---|
| BTN v BB | 95 | 59 | 12 | 11 | 36 | 18% | 0 of 59 |
| BTN v SB | 99 | 54 | 14 | 10 | 30 | 17% | 0 of 54 |
| CO v BTN | 88 | 30 | 6 | 2 | 22 | 4% | 0 of 30 |

- **The stand-in for another 3-bettor holds**: on the four pots of BB-SIZES.md that were solved with another raiser it misses the solved move by 35% of its size on average (the bar was half). So it counts once. The furthest single hand was off by about 0.1 bb.
- **Errors are large**, 0.52 to 1.54 bb: one flop differs much from the next in a big pot. Hence most hands are close. No halves of the flops disagreed beyond their errors, so the errors are, if anything, too wide.
- **No pot is left out.** CO v BTN has too few clear hands to be dealt; it is graded.
- **Added after the values were seen, stricter than the plan:** the line of `bb-exact.mjs` (1.4 times the error) for a mark that goes against the chart's own play. Under it the better side is named and the other one is not called wrong (K2s v BB; 97s, T8s and 44 v SB, and two hands of CO v BTN at most).
- **Dealt** are clear hands that the chart 4-bets under 10% of the time. v BB: call AQs ATs 88 77 55 33, fold J8s J7s J5s J2s Q6s Q5s 96s T6s. v SB: call AJs KQs KJs 99 77 33, fold Q8s Q7s J8s J7s 96s 86s 75s.
- **Not covered:** hands the chart folds outright (KTo, JTo, A5o ...) have no value here. Practice does not ask them; elsewhere the chart's own answer stands as before.
- **Not hard.** By `habits.js` none of the 27 is a hard hand: 11 catch one of the three simple players, 16 none.

## Hard hands: the plan, written down before anything was counted (December 30, 2026)

The simple players before the flop (`habits.js`) judge a hand as if it were dealt a moment ago. Whoever faces a 3-bet has already picked the hand to raise with, and has other habits.

**What was known by then, and it matters:** the 27 clear hands and their answers, and that none is hard for the three players of today. So the players below cannot be called blind. To keep them from being fitted, they are the four habits the task itself named as examples, plus the player who goes by looks, unchanged. Nobody was added, left out or redrawn after a look at whom they catch.

Five players, as many as after the flop:
1. *looks*: plays what looks good (the chart by look used everywhere before the flop).
2. *attached*: calls with whatever it opened that is suited or a pair.
3. *scared*: folds all but the best: tens or better, AK and AQ.
4. *pairs*: never folds a pair, and else goes on only with AK and AQ.
5. *pretty*: with the last word after the flop, calls with hands that look pretty: a suited ace, two suited cards next to each other or with one rank between them, two cards of ten or higher. Small pairs are not pretty. Without the last word it does as *scared*.

QQ or better and AK they raise again, as today.

**Hard** stays what it is everywhere: the grade is clear and at least half of the players are wrong, so three of the five. It holds for the opener against one 3-bet with nobody else in, for every opener and 3-bettor. If nothing or hardly anything comes out as hard, that is the result, and the drill goes on saying so.

### What came out

**None of the 27 is hard.** Each hand catches at most two of the five players: the pairs and the pretty calls catch *scared* and one other, the folds catch *attached*, and 75s and 86s *pretty* as well. Only one hand (AQs v BB) now catches nobody, where 16 did before, so the drill deals fewer dull hands on Adapts. Nothing was changed after the count.
Why: the clear hands are the ends of the range. Those that would fool most players are close, and close hands are not graded.

## All flops of the library, December 31, 2026

The same rule and limits, with every flop the thin-pots run solved: `redo.sh` again. The hands of both players, the equities and the charts are the same as before, so only the values moved. The two sections above are the state of December 30.

| Pot | Flops | Call | Fold | Close | Chart calls that are clear folds | Halves of the flops apart |
|---|---|---|---|---|---|---|
| BTN v BB | 95 -> 174 | 12 -> 15 | 11 -> 11 | 36 -> 33 | 18% (limit 30%) | 0 of 59 (limit 5%) |
| BTN v SB | 99 -> 180 | 14 -> 14 | 10 -> 12 | 30 -> 28 | 19% | 0 of 54 |
| CO v BTN | 88 -> 157 | 6 -> 7 | 2 -> 3 | 22 -> 20 | 7% | 0 of 30 |

- **Values** moved by 0.10 to 0.13 bb on average and by 0.43 at most, none by more than its old error. The errors fell by about a tenth, not by a quarter as flops alone would give: the other 3-bettor and the share of the pot do not shrink with more flops.
- **What the app says** (the line of 1.4 included) changed for 8 hands, each from no verdict to one. No verdict turned round and none was withdrawn. Now a call: AJs, KQs, 54s v BB, 44 v SB, 44 in CO v BTN. Now a fold: 97s, T8s, T7s v SB.
- In the table alone JTs in CO v BTN went from fold to close. The app never called it wrong there, for it was under the 1.4 line.
- **Dealt:** 34 hands, 27 before. CO v BTN still has too few (2 calls, 1 fold) and is only graded.
- **Hard:** one hand, 54s v BB. Three of the five players fold it. The players are as they were written down.
