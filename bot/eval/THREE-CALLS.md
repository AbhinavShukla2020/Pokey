# What the blinds call when three are in: can it be settled hand by hand?

January 1, 2027. On paper, from stored files; nothing was solved. Scripts: `three-calls/`.

**Short answer: about 500 hours of processor time, 7 to 10 days of this Mac with three solves side by side and nothing else, for one pot.** That is an estimate and may be off by a factor of two. It would open one kind of spot, if it succeeds: turns where button and big blind are left after the small blind folded on the flop.
**And it may fail at the first step, for a reason no computer time mends:** by GTOpen's solution the small blind never calls here (0.2% of hands; it raises or folds). Then the pot "button raises, both blinds call" is no part of good play, and what the small blind holds is a habit of players, not something to be worked out.
**Advice: not the whole. Only step 0, one night, when the Mac is free.**

## 1. On which hands the trainings differ (`list.mjs`)

Six trainings of ours: the app's, `long`, `dec23`, `s102`, `s103`, `next`. *Open*: not all of them call it at least 70% or at most 15% of the time. GTOpen is beside it for comparison and has no say. 100 bb, raise to 2.5, rake 5% up to 4 bb in all of them.

| | small blind after the button's raise | big blind after raise and call | *big blind, small blind out (measured before)* |
|---|---|---|---|
| call, our trainings | 4.0 to 8.1% of hands | 19 to 33% | 27 to 28% |
| call, GTOpen | **0.2%** | 17.5% | 25% |
| 3-bet, ours / GTOpen | 10 to 13 / 15% | 9 to 12 / 16.5% | 12 to 14 / 14% |
| open: call or fold | 34 hands, 170 combinations | **127 hands, 926** | 59, 380 |
| open: call or 3-bet | 16 hands, 98 | 7 hands, 50 | 34, 204 |
| the calling ranges are apart, mean (most) | 39% (54) | 38% (52) | 23% (27) |
| the same if the 20 hands that matter most were settled | 20% (24) | 26% (35) | |
| if 40 were | 4% (10) | 19% (26) | |

- **Small blind:** pairs 22 to 77, suited aces, K9s, KTs, J9s, T9s, ATo, KJo between a call and a fold; 88, 99, TT, AJo, KQo, ATs, AJs, KJs, KQs, QJs, A9s between a call and a 3-bet. The second group is 45% of the app's calls, so the small blind cannot be settled without the value of its 3-bet.
- **Big blind:** nearly everything that is not an ace with a big card or a big pair. First by weight: offsuit hands (QJo, T9o, 65o, K6o, A7o, ATo, T7o, J9o, JTo, KTo, K9o, Q9o). Calls against 3-bets matter little: 5% of the calls. They can stay open.
- So the question does get smaller: **about 20 hands of the small blind and 40 to 60 of the big blind**, not 169 each. But a solve costs the same however many hands are asked about, so this saves on precision, not on flops.

## 2. What the twelve stored three-way flops say: almost nothing

- **Eight have no values.** The eight better ones (button and both blinds, 0.6 to 1.2% of the pot) keep how each hand plays and its chance to win. What a hand is *worth* was not kept and cannot be read out.
- Four have values, all from the rougher solver (2.3 to 2.9% of the pot), on two flops. The error of a mean over two flops is over 1 bb a hand, where 0.1 is needed.
- And only for hands that our own chart calls. A hand our chart folds is in no stored flop, and those are half of the question.

**How much a hand swings** was measured on 150 exact two-player flops, button against big blind (`spread.mjs`): 2.2 bb from flop to flop in the middle, 1.1 bb after what its chance to win on that flop explains. In a pot of three the same extra chance is worth 1.3 to 1.6 times as much (pot 7.5 against 5.5), so about **1.6 bb**.

## 3. How exact must a flop be, and how many?

**One flop need not be exact.** An error of 3% of the pot is 0.2 bb; beside a swing of 1.6 bb it adds 1% to the error of the mean. What counts is an error that is the *same on every flop*: if the solver always pays too little to hands that hope to improve, a thousand flops do not help. That has to be shown by solving the same flops with two solvers. Limit here: 0.1 bb for a family of hands.

So the hours in `THREE-TWO.md` are not needed. Those are mostly the exact *judging*; the solve behind it took 1,800 s of processor time on this Mac for at most 1.5% of the pot (`RESULTS.md`, branch `three-way-flops`).

**Number of flops.** The method is that of `bb-exact`: the value by the charts' own play over many deals, put right by the solved flops, hands of a family steadying each other. With 24 flops of two players its error was 0.12 bb (two standard errors). For three players, scaled by 1.4:

| Flops | error of a hand, two standard errors | open combinations with a clear answer | big blind's ranges then apart, mean (most) |
|---|---|---|---|
| 24 | 0.17 bb | about 50% | 23% (31) |
| 48 | 0.12 | about 65% | 18% (24) |
| 96 | 0.08 | about 75% | 14% (18) |
| 192 | 0.06 | about 78% | |

The third column is borrowed (`clear.mjs`): against the button alone a call of the big blind within 0.6 bb of a fold is worth 0.17 bb more or less than a fold in the middle. That values lie as close to zero with three players is an assumption.
About a fifth stays close whatever is done. Those hands are worth the same either way, so no solve says how often they are called; they have to be carried along as unknown.

**Rake decides many of them.** With 10% instead of 5% the winner of a 15 bb pot pays 0.75 bb more, for a hand that wins a third of the time about 0.25 bb: more than the 0.17 above. An answer holds for the rake it was solved with, and live 1/2 often takes more than our 5%.

## 4. The order, with limits fixed now

Sizes, rake, flop weights and the meaning of *call*, *fold*, *close* as in `BB-SIZES.md`. Every hand that may matter goes in at a tiny weight. Times are estimates at 0.5 to 1 hour of processor time a three-way flop (more hands than before in it); about 2 GB each, so three side by side.

| Step | What | Hours of processor time | Stop if |
|---|---|---|---|
| **0** | The whole-range solver has to give out values by hand (new code). Six flops with it, two seeds each, and with the quick solver (300 s) | 13 | the two solvers differ by more than 0.1 bb for a family that holds 5% of the calls, or two seeds by more than 0.05 |
| **1** | Small blind: call, fold or 3-bet. If it calls, the big blind folds 58 to 69% of the time: two-player flops, 24 to solve at about 4 GB, one at a time. 12 three-way flops for the rest. Once with a big blind who calls much, once with one who calls little | 35 | **fewer than 2% of all hands are clear calls**: there is no settled range to build on. Or over half of its open combinations stay close |
| **2** | Big blind behind the call: three passes of 48 flops, each with the calls of the last, until a pass moves the values by less than 0.03 bb; then 48 more flops | 190 | not at rest after three passes, or under 60% of the open combinations clear |
| **3** | The same with a small blind who calls a third more hands, and one who calls a third fewer. A hand whose answer changes is close | 70 | as in 2 |
| **4** | The distance: voters who call all the close hands, none, and each half of them, with the raiser's range of each training; on 24 fresh flops | 25 | over **20%** apart, by the largest |
| **5** | The test of `THREE-TWO.md`'s turns, limits of `THREEBET-TURNS.md`: 26 flops, seven sets of ranges | 90 to 180 | its own limits |

Together 420 to 510 hours. Three side by side without a break: 6 to 7 days, with pauses for heat and use 7 to 10.

If the quick solver passes step 0, every three-way flop costs about 0.1 instead of 0.5 to 1 hour and the whole falls to roughly two days. That is the best reason to do step 0.

## 5. What would open

My 25% was too kind. It counts the distance with our flop play left as it is, and in 3-bet pots 33% by that count were 43% in truth. In the table of `THREE-TWO.md` the true distance has to be under 30%, so **about 20% by this count**.

| If step 4 gives | Then |
|---|---|
| 20% or less | **turns** with button and big blind left are worth the test: in that row 0.6 to 1.0% turned, 0.05 to 0.07 large, 51 to 60% graded. Most common way: button bets, small blind folds, big blind calls |
| the same, **rivers** of two | no: 27% graded in that row, 40% asked for |
| the same, **rivers with three**, facing a bet | perhaps, by the test fixed in `THREE-AGREE.md`; the small blind's range is in play there, so step 1 has to be good too |
| 20 to 30% | nothing |

Not opened by it: cutoff or early raise with the button's call (the button's range and the big blind's have to be settled anew, about as long again for each), limped pots, raises to 4 or 5 bb, four players. **Those are most three-way pots at a live 1/2 table.** And in a live game the small blind calls far more than any of these ranges, which no step here covers except the third more in step 3.

## 6. What carries over from the ranges for 3-bet pots (`fit-ranges/`, worktree-agent-acc3bcd31ecb48688)

Its plan was not written yet when this was; this is from its scripts.

- **Carries over:** `read.mjs` (a solved flop as values by hand), the laps of 12 flops with separate ones to judge, moving values between solves by the chance to win instead of solving each time, voters who call a little more and a little less, and `run.py`, which waits for heat, battery and memory.
- **Does not:** `game.mjs` is a game of two, with what the others do given; here the third player answers too. `pairs.c` has the chance to win against one range, not two. The stored exact flops it starts from do not exist for three players.
- If its method fails for two players, where the flops are exact, this one should not be begun.

## To count again

    DATA=MAIN/bot/data node bot/eval/three-calls/list.mjs GTOP.mjs     # GTOP.mjs: bot/eval/preflop-audit/gtop.mjs
    node bot/eval/three-calls/spread.mjs 150
    node bot/eval/three-calls/clear.mjs
