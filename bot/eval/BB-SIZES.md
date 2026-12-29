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
2. *The big blind's own range.* The chart calls the same hands at every size. After the first pass the calls are solved again with the hands that it says call; what the chart 3-bets stays left out as before. More on this below.
3. *3-bets.* The same with the other raiser: deals and both solved 3-bet pots again. A seldom 3-bet is *wrong* only if it is with both raisers, and *good* the same.
   (Changed before any result was looked at: the first draft wanted only the deals again, because hands at the bottom fold to 3-bets. On the chart that is not so: BTN calls one with J5s 73% and with 65s 45% of the time.)
   *Added after a first look at the 3-bets, with the 3-bet pots of the other raiser not yet there:* the charts' raiser folds to a 3-bet equally often at every size (56 to 58%). Over 2 bb a 3-bet risks 7 to win 3.5, over 2.5 bb 9 to win 4, so it gains more often there,
   and K6o, 43o and 52s against UTG came out as *good*. With a raiser who defends as they should, no hand that is a clear fold gains by a 3-bet. So for *good* the raiser gives up as many folds as it takes until none of the clear folds gains at all, at least the 5 points. (The first try let a gain within the error stand; that left K7o against UTG among the good ones, a clear fold itself.) That can only take praise away: with fewer folds a 3-bet that is behind stays behind.
The value shown is that of the last pass. Its error at these sizes joins, by squares, to the error of the method how far the other raiser moves it and how far it still moved from the pass before.

*Changed after the first pass, when only this was known of 2 bb: it calls 47 to 53% of all hands, where the chart calls 14 to 27%; at 3 bb it calls 9 to 18%.* So at 2 bb the first pass solved pots for a big blind far tighter than it should be. A raiser who meets
such a big blind bets less, and that flatters every weak hand put in at a tiny weight; the first pass is no answer there. So the calls are solved again until they settle: each pass gets the mean of the shares used before and what the last pass calls (for certain from +0.05 bb,
never from -0.05 bb, in between in proportion). *Settled*: a pass moves the values by less than 0.03 bb on average for each opener. A mark holds only if the last two passes have it and it stays with the other raiser, whose move is measured in the first pass and added to the last.
If a size does not settle in five passes it is left out. The 3-bets are set against the call of the last pass.

**Sanity.** (a) A call must not be worth less when the raise is smaller: v(2) >= v(2.5) >= v(3) for each opener and hand, else the difference must lie within the two errors joined by squares. Every hand that breaks this is listed and becomes *close* at the size in question. Marks must go the same way:
no hand is a fold at a smaller size and a call at a larger one.
   *Added after the first pass for UTG at 3 bb was seen, nothing else:* the first half cannot hold for hands that win more than half of the pot, AA above all. A call puts in S - 1 to win a share of 2S + 0.5, so with a share over one half
   each extra blind in the pot is worth more than it costs, and the call earns more over a fold when the raise is bigger. Hands whose share, (v + S - 1) / (2S + 0.5), is over one half at both sizes are listed apart and keep their marks. The marks' half of the rule holds for them too. (b) AQo, AJs, KQs, TT to 77 call at both sizes, 72o, 83o, 94o fold at 3 bb. (c) AA and KK are clear 3-bets.

**A size is left out** if (b) or (c) fails without an explanation that was checked, or if more than 5% of its hands break (a). 2.2 bb is not solved; it comes back only where 2 and 2.5 bb have the same clear mark, if at all.

**Cost.** 96 machines (opener and flop) with 2 cores and 4 GB, about 15 minutes each: about $3. Deals about $0.3, the check $0.8, second pass $1, 3-bet pots with the other raiser $2. Expected $7 to $8, cap $15 with storage. First job: the build and one flop, real against expected cost.

## Results (December 29)

**Pipeline check: passed.** 2.5 bb again: 437 calls and 126 3-bets of BTN, none out of its error, no other mark or verdict. Furthest call about 0.002 bb, furthest 3-bet 0.004 bb.

**Passes.** Settled after three: the last one moved the values by 0.009 to 0.017 bb on average, against BTN at 3 bb by 0.028 (nearly all of it upwards, so this one is the least settled).

| | 2 bb: call | close | fold | against the chart | 3 bb: call | close | fold | against the chart |
|---|---|---|---|---|---|---|---|---|
| UTG | 71 | 58 | 40 | 27 | 15 | 47 | 107 | 3 |
| HJ | 76 | 50 | 43 | 21 | 21 | 45 | 103 | 2 |
| CO | 83 | 52 | 34 | 16 | 24 | 51 | 94 | 1 |
| BTN | 101 | 39 | 29 | 14 | 41 | 46 | 82 | 7 |

Hands of 169. *Against the chart*: a clear mark where the chart, if it does not mostly 3-bet, does the other thing more often. All of those are calls at 2 bb and folds at 3 bb.
The other raiser moves a value by 0.04 to 0.08 bb on average; it, the last pass and the wider error close 38 marks at 2 bb and 42 at 3 bb.

**Sanity.** (a) No hand is worth less against a smaller raise beyond the errors, and no marks cross. Of 83 pairs of sizes where the smaller raise is worse at all, 73 are hands that win over half the pot, 10 lie within the errors (UTG TT, 75s; HJ KJs, T9s, 65s, 54o; CO 99, 76s, 65s, 63s).
(b) Holds but in one place: 77 against UTG at 3 bb is *close*, not a call: +0.19 bb with an error of 0.22. The value has the sign expected, and at 2.5 bb it is a call by +0.37. It is not graded as wrong either way. (c) Holds.

**3-bets** that the chart makes seldom: at 2 bb none is called wrong, and only K9o against CO is good; at 3 bb 58, 78, 65 and 70 are wrong (UTG to BTN), 88 and 99 against UTG and CO good. All others: nobody judges.
Without the rule on folds, 18 hands against UTG at 2 bb, 43o among them, would have been *good* with the chart's raiser.

**Not known.** The raiser's folds to a 3-bet are the charts', the same at every size; the 3-bet pots were solved with the charts' 3-betting range. Other bet sizes after the flop, other rakes and other stacks were not tried. 2.2 bb was not solved and stays out.

`python3 bb_sizes.py marks OUT 3` makes both tables from the raw results, which lie in the Volume bb-sizes. $8.33 in all by Modal's report.
