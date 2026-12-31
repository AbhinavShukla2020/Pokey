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
