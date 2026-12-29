# The big blind against a raise to 2 bb and to 3 bb

## The plan, written down before any pot of these sizes was solved for its values

Seen by then: everything for 2.5 bb. For the other sizes one flop (Jh7s4s, BTN to 2 bb) was solved for time and memory; its values were not looked at.

**How the 2.5 bb figures were made** (`PREFLOP-EXACT.md` on branch `preflop-exact`, `THREEBET-POTS.md` here). The value of a call over a fold is what the charts' own play makes of it over 150,000 deals a hand, plus exact less own play on 24 flops,
pulled towards the hand's family as far as noise allows. Ranges of both are the live charts' (md5 c8248ee6), hands the chart hardly calls stay in at a weight of 0.0015. Bets: 33 and 75% on the flop, 50% on the turn, 75% on the river, one raise of 60% on the flop, all-in;
solved to 0.5% of the pot; rake 5% up to 4 bb. Errors are two standard errors, dealing and flops joined by squares. *Call* or *fold* when the value is further from 0 than its error and than 0.05 bb and has that sign without the pull too, else *close*.
A 3-bet (to 4 times the raise, a 4-bet to 2.2 times that) is judged by solved pots after a call of the 3-bet and of the 4-bet, to 0.3%, 126 hands, 2 million deals a hand, on two footings (`trainer/CONTRACT.md`, "3-bets there, judged by solved pots").
`bb_calls.py --check` works all 437 stored marks out again from the stored raw values: no value or error is off by more than rounding, no mark differs. The solver built today gives a stored flop again to 0.0013 bb a hand.

**The same for 2 bb and 3 bb.** Same programs (sources of `preflop-exact` at e911a37 with `bb-sizes.patch`), flops, bets, rake, list of 3-bets and rules; 3-bets to 8 and 12 bb, 4-bets to 17.6 and 26.4, as on the charts. All 169 hands are solved for the call, not only those the chart calls.

**Check of the pipeline, before any other result is used.** On the machines at Modal, 2.5 bb again: the calls against all four openers, the 3-bets against BTN. Passed if every value is within the stored error of the stored one and no mark for which the value is not within 10% of its limit differs.

**What a size could get wrong, and what is done about it**
1. *The raiser's range.* The chart opens the same hands for every size. At 3 bb the whole is solved again with a raiser who opens an eighth fewer combos (the worst measured opens), at 2 bb with one who opens an eighth more (the best of those it folds): `bb_ranges.py`.
   A mark stays only if this one is the same; else the hand is *close*.
2. *The big blind's own range.* The chart calls the same hands at every size. After the first pass the calls are solved a second time with the hands that the first pass says call: value over 0, and what the chart 3-bets left out as before. A mark stays only if this one is the same too.
3. *3-bets.* With the other raiser only the deals are made again, not the solved 3-bet pots: hands added or left out at the bottom fold to nearly all 3-bets, so they change how often the raiser folds and not what is in the pot. A seldom 3-bet is *wrong* only if it is with both raisers, and *good* the same.
The value shown is that of the first pass, which is the one that has the method of 2.5 bb.

**Sanity.** (a) A call must not be worth less when the raise is smaller: v(2) >= v(2.5) >= v(3) for each opener and hand, else the difference must lie within the two errors joined by squares. Every hand that breaks this is listed and becomes *close* at the size in question. Marks must go the same way:
no hand is a fold at a smaller size and a call at a larger one. (b) AQo, AJs, KQs, TT to 77 call at both sizes, 72o, 83o, 94o fold at 3 bb. (c) AA and KK are clear 3-bets.

**A size is left out** if (b) or (c) fails without an explanation that was checked, or if more than 5% of its hands break (a). 2.2 bb is not solved; it comes back only where 2 and 2.5 bb have the same clear mark, if at all.

**Cost.** 96 machines (opener and flop) with 2 cores and 4 GB, about 15 minutes each: about $3. Deals about $0.3, the check $0.8, second pass $1. Expected $5 to $6, cap $15 with storage. First job: the build and one flop, real against expected cost.
