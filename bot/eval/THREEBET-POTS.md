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

---

# Results

All pots of the plan were solved, none left out: 84 for CO, 48 for each of the others, all 3-bet and 4-bet pots to 0.3% of the pot or better. It took 1 hour 48 minutes with 2 threads.
The check holds: KK and AA are clear 3-bets against all four. All 26 hands against each opener are in `threebet-pots.tsv`.

## The hands asked for

In bb over folding. *Own*: 3-bet with the charts' play all the way. *Folds to 4-bets*: the difference if the big blind folds to a 4-bet instead of calling it.

| Hand | Own | 3-bet, well played | Exact call | Difference | Verdict of the plan | Folds to 4-bets |
|---|---|---|---|---|---|---|
| TT v CO | +1.34 | +1.89 | +1.94 | -0.05 ±0.29 | undecided | -0.49 |
| 99 v CO | +0.97 | +2.12 | +1.11 | +1.01 ±0.34 | 3-bet, stands by itself | +0.32, no longer clear |
| 77 v BTN | +0.47 | +1.51 | +0.95 | +0.56 ±0.35 | 3-bet, stands by itself | -0.22, no longer clear |
| 65s v CO | -0.57 | +0.68 | +0.30 | +0.38 ±0.18 | 3-bet, depends on the answers | +0.07, no longer clear |
| 88 v HJ | +0.45 | +1.17 | +0.77 | +0.40 ±0.25 | 3-bet, depends on the answers | -0.03, no longer clear |
| T9s v CO | +0.03 | +0.64 | +0.38 | +0.27 ±0.21 | 3-bet, depends on the answers | +0.08, no longer clear |
| T8s v UTG | -0.11 | +0.66 | +0.26 | +0.40 ±0.16 | 3-bet, depends on the answers | +0.17, just clear |
| JTs v UTG | +0.00 | +0.55 | +0.39 | +0.15 ±0.19 | undecided | the same, it folds |
| AJo v UTG | +0.10 | +0.29 | +0.28 | +0.00 ±0.26 | undecided | the same, it folds |

## The weak point: calling a 4-bet

**This was looked at after the values were known, so it is no part of the plan.** "Stands by itself" only moves the opener's folds. It does not test the 4-bets, and most of the clear 3-bets need the big blind to *call* one.
That call is the least certain figure here: the chart makes it with some of these hands only once in a while, the 4-bet range is the chart's, and the solve does not expect these hands in the big blind's range, so their sets get paid as a surprise.
A sign of that last point: against CO, calling the 4-bet comes out better for 99 (-4.76) and 88 (-5.00), which the chart seldom or never 3-bets, than for TT (-6.26), which it 3-bets two times in three.

Of 42 clear 3-bets outside AA, KK, AKs and AKo, 21 stay clear if the big blind folds to the 4-bet instead (same error taken). Of those, 12 also stand by themselves, and these are the ones to rely on:
99, 88, 77, 76s, 65s v UTG; 88, 77, 66, A5s, JTs v CO; JJ, AQs v BTN. The chart 3-bets the first ten 0 to 8% of the time.

One hand is a clear call: ATs v BTN (-0.22 ±0.15; depends on the answers), which the chart 3-bets 83% of the time.

## What depends on the openers' answers, and what does not

- Does not: how a pot is played once it is there, for the ranges given, and the worth of the exact call.
- Does: how often the opener folds (53 to 60%, by hand), and with which hands it calls or 4-bets. All of that is the chart's. The verdicts marked so flip or fade within 5 points more or fewer folds; break-even shares are in the table.
- Not tested: a calling or 4-betting range of another make-up, and an opener who gets used to these 3-bets. Each hand is valued as if it alone were added. If all the pairs were 3-bet at once, each would be worth less.

## Against the grades in the app

The app's rough count (everybody plays the charts) calls four of these 3-bets a mistake. **None of the four holds up here**: 99 v CO, 76s v CO and 77 v BTN come out as clear 3-bets, 43s v BTN as undecided.
As the first three rest on calling a 4-bet, "not sure" fits all four better than "right". 65s v CO, which that count turned into a call, belongs there too. No grade was changed.

Why the rough count is too low: the charts' own play after the flop makes too little of these hands (99 v CO in the called pot: +0.94 own, +2.63 solved), and some hands answer a 4-bet badly on the chart
(65s v CO goes all-in 90% of the time, worth -14.2 where folding is -9). With folding there where that is clearly better, 21 of the count's marks would change: 19 of its 312 mistakes on seldom 3-bets, and 65s and 43s v CO.

## Are 3-bets from the blinds called too much?

`trainer/threebets.mjs --dry`, live charts, 36 flops, 11 minutes of computing. What a call of the 3-bet earns:

| Pot | Average | Weakest third | Past the limit of -0.75? |
|---|---|---|---|
| BTN v SB | +0.61 | -1.09 ±0.50 | yes, by less than its error |
| CO v SB | +0.39 | -0.96 ±0.71 | yes, by less than its error |
| BTN v BB | +0.36 | -0.74 ±0.56 | no, by 0.01 |
| CO v BB | +0.44 | -0.59 ±0.45 | no |

By the script's rule the mark stays. The weakest calls do lose money in all four pots; whether they lose more than the limit is not settled in any.

The second look of the plan does not help. In the pots above the calls earn +0.62 to +0.81 on average, but the third picked as weakest on half of the flops earns more than the average on the other half in three of the four pots.
So half of 24 or 36 flops is too few to tell which calls are weak, and it says nothing for or against the limit.

## Not covered

3-bets of the small blind, other sizes of the open or the 3-bet, other stacks, pots with a caller in between, and the seven- and eight-handed charts on their own.

---

# Second part: all hands that the rough count calls behind

Written down before any of it was solved. The 105 hands that the app's rough count calls behind against at least one opener, against all four openers, on the first 24 flops, each at a weight of 0.0015, everything else as in the plan.
Five of them (99, 77, 76s, 65s, 43s) were in the first part too: their values of the two runs show what the other hands in the range do to a value. If those differ by more than their errors, that is said and the larger error is used.
Two footings and the rules that follow from them: `trainer/CONTRACT.md`, "3-bets there, judged by solved pots". One flop outside the set was solved for time: 170 s for both pots against 95 s with the short list, so about two to three hours in all.

## Results of the second part

All 192 pots solved to 0.3% or better, in 2 hours 45 minutes beside other work. `threebet-footings.tsv` has all 126 hands against each opener (the 26 of the first part from there), made by `threebet_footings.py`.

**The two runs agree.** The five hands in both differ by less than the errors of the two values together, but for 43s against BTN where the big blind never calls a 4-bet: -0.08 ±0.16 and +0.14 ±0.12, a little more than that. It is undecided in both. The value of the first part is used.

**How far the rough count was off**, solved value less rough one, with the best answer to a 4-bet:

| Family | Median | Lowest | Highest |
|---|---|---|---|
| Pairs | +0.87 | -0.01 | +1.85 |
| Suited, connected or one gap | +0.35 | -0.20 | +1.15 |
| Other suited | +0.36 | +0.15 | +1.12 |
| Suited aces | +0.11 | -0.29 | +0.57 |
| Offsuit, connected or one gap | +0.37 | -0.13 | +0.77 |
| Offsuit aces | +0.29 | -0.25 | +0.87 |
| Other offsuit | +0.35 | +0.14 | +0.62 |

So it was too low for nearly every kind of hand, weak offsuit ones too, and not only for those the first part had looked at.

**What it comes to.** 149 of the 420 are behind on both footings. Against UTG that is only 22 hands, all weak and offsuit: UTG folds 56 to 59% on our chart, and then even K2s earns +0.39 ±0.11 by a 3-bet. That a hand like that pays says as much about the raiser's answers on our chart as about the hand. Take these values as true against our chart, not as proof that good players let such hands 3-bet.

**Against the first part.** "Ones to rely on" was looser there: it moved the folds only on the first footing and took its error for both. Asked on both footings with their own errors, 99 against CO comes in, and 76s and 65s against UTG and 77 and 66 against CO go out: with 5 points fewer folds they are no longer ahead by more than the error.
