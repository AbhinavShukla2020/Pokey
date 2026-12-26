# What a 3-bet of the big blind is worth, by solved 3-bet pots

## The plan, written down before any flop of it was solved

Known before writing this: the charts' own values of calls and 3-bets, the exact values of calls on 24 flops (`bb-live-marks.tsv`), what openers answer to a 3-bet on the chart,
and how the chart's own 3-bet value splits by the way the pot goes on. From that split: against a 4-bet some hands play so badly on the chart that folding to it would be worth
0.1 to 0.7 bb more for the 3-bet as a whole (65s against CO: 0.70). One flop outside the set (Td6c2h) was solved for time and memory; only its size and time were looked at.

**Question.** Big blind against one open to 2.5 bb, six seats, 100 bb, live charts, rake of 5% up to 4 bb as in the exact calls: is a 3-bet to 10 bb worth more than a call?
Asked for: TT, 99, 65s, T9s against CO; 77 against BTN; 88 against HJ; T8s, JTs, AJo against UTG. Along with them, because it costs next to nothing, always the same list:
JJ TT 99 88 77 66 AQs AJs ATs KQs AJo KQo A5s JTs T9s T8s 98s 87s 76s 65s 54s 43s, and AA, KK, AKs, AKo as a check.

**Flops.** Against CO the 36 of `trainer/library.json`; against UTG, HJ and BTN its first 24, on which the calls were solved. For CO the call is solved on the other 12 too, so call and 3-bet
always meet the same flops. Weights: `weigh()` of `trainer/flop-set.mjs`. No flop is added or left out after values are seen.

**Solves.** Pot after `r10 c` (20.5 bb, 90 behind) and pot after `r10 r22 c` (44.5 bb, 78 behind), to 0.3% of the pot, same bets as for the calls. Ranges are the charts'; hands of the list stay in at a weight of 0.0015.

**Value of the 3-bet**, over folding now, is put together from
1. opener folds: 4 bb, no error;
2. opener calls: the charts' own value over all flops, plus exact minus own play on the solved flops;
3. opener 4-bets to 22: *as on the chart*, or *well played*: the best of folding (-9), calling (own value plus exact minus own) and going all-in (own value, where the chart does it at least 1% of the time).
   Calling or all-in only counts as best when it beats folding by more than its own error, so picking the best does not flatter the 3-bet;
4. opener goes all-in at once: as on the chart.
How often each happens and the own values come from 2 million fresh deals a hand, in 8 seeds, call and 3-bet on the same deals.

**Two footings.** *Chart*: 3 as on the chart. *Well played*: 3 at its best. The second one is compared with the exact call, which takes good play for granted too, and gives the verdict.

**Error** of 3-bet minus call: twice the standard error from leaving out one flop at a time, with both pots taken from the same flops, joined by squares with twice the standard error between the seeds, plus 0.03 bb because
solves stop short of exact. The difference is worked out twice, with the hand's own figures and with those pulled towards its family as for the calls. No allowance per flop is left, as no flop pot stays unsolved.

**Verdict.** *3-bet clearly better* or *call clearly better*: the difference is more than its error and more than 0.05 bb, and has the same sign without the pull towards the family. Else *undecided*.
**Check.** KK and AA must come out as 3-bets clearly better against all four. If not, no verdict is used until it is explained.

**What depends on the openers' answers.** The worth of each branch and how often it comes are given apart. A verdict *stands by itself* when it stays the same with the opener folding 5 points more or 5 points less often to the 3-bet,
those hands going to or coming from the calls at the worth of the average call. Else it *depends on the answers*. The break-even share of folds is given. Not covered by that: a caller's range of another make-up.

## Are 3-bets from the blinds called too much?

`trainer/threebets.mjs --dry` with the live charts, as it is: its 36 flops, its limit (the weakest third of the calls loses more than 0.75 bb). Result kept out of the app.
As a second look, the openers' calls in the pots above: exact value of each called hand less the 7.5 bb it costs, same limit.

## Order and time

At 2 threads about 50 to 80 s a flop for the called 3-bet and 12 to 25 s for the called 4-bet: about 1.5 hours for CO with its 12 calls, 40 to 60 minutes for each of the others, 4 to 5 hours in all with other work beside it.
CO first; TT is reported even if nothing else gets done.
