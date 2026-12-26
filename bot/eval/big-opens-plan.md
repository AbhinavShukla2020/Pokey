# Practice at live sizes: what holds after an open to 5 bb, and the first step

December 25, 2026. Nothing was trained and the app was not changed. "New charts" are those of December 23 (md5 889aa779), which are not live.
Bars: stored flops within 0.3% of the pot; a decision before the flop loses at most 0.05 bb; a caller's range changed by 20% flips at most 5% of grades.

## Recommendation

1. **First: heads-up flops against the big blind after a 5 bb open from CO and BTN**, UTG and HJ with them. They need the new charts, no training, and 38 minutes of solving at most.
2. **Next: the big blind's fold or call**, only for hands that are clear. It needs about 36 more flops each for CO and BTN (about 70 minutes). 3-bets stay ungraded.
3. **Not yet:** opens at 5 bb hand by hand, anything after a 3-bet, cold calls, pots with three or more players.

## What was measured

100 bb, 6 seats, rake 5% up to 4 bb, one thread. Before the flop: 60,000 deals a hand and action, everybody playing the new charts, which read 5 bb as their 4.2 bb.
"Exact": the charts' own play after the flop replaced by the 12 stored flops of each pair. Two standard errors are 0.14 bb for a single hand's call before that correction, 0.10 for an open.

### The big blind against 5 bb

| Open from | plays | all answers, charts' own values | fold or call, with exact flops |
|---|---|---|---|
| UTG | 8% | 0.015 | 0.00 |
| HJ | 10% | 0.015 | 0.00 (-0.06 to 0.01) |
| CO | 13% | 0.014 | **0.05** (0.02 to 0.09) |
| BTN | 22% | 0.022 | 0.02 (0.00 to 0.03) |

- Loss in bb a decision. In the last column the better answer is chosen on 6 flops and judged on the other 6, 40 random splits; the range is that of the splits.
- UTG, HJ and BTN pass for fold or call. CO is on the line: the charts fold small pairs and suited connectors that look worth calling, but few of them were in the solved range, so that rests on their families.
- An average hides single hands. With 12 flops only 22 to 26% of the hands the big blind plays are clear. A projection (errors shrinking with the root of the number of flops, not a measurement):
  with 48 flops call against fold is clear for about 95% of all hands.
- A 3-bet cannot be judged: its value rests on the opener's answer, which fails (below).
- The live charts lose 0.06 (CO) and 0.08 (BTN) by their own values, so they fail already. They share only 56 of 79 and 94 of 148 calling combos with the new ones, so the 5 bb flops do not fit them.
- The same answers at 4 bb lose 0.006 and 0.007, at 6 bb 0.029 and 0.042 (charts' own values).

### Opening to 5 bb

- The average passes: 0.010 to 0.021 bb a hand dealt, and 0.02 for CO and BTN with exact flops against the big blind.
- Hand by hand it does not: 10 to 35% of the hands opened at 4.2 bb lose by more than 0.05 bb beyond the error at 5 bb (CO: QJo, JTo, T9s, K6s and others).
- The check of the charts says "not yet" for big opens at every table size: 12, 15 and 20 pairs of hands out of order at 6, 7 and 8 seats.

### The opener against a 3-bet

Fails. Against a 3-bet to 20 bb after a 5 bb open BTN loses 0.25 and CO 0.23 bb a decision; `open-limit.json` has 0.67 for BTN against BB and 0.27 for CO against BTN, at the charts' own 3-bet sizes. UTG and HJ were not measured at 5 bb.

### Heads-up flops

- 48 flops (UTG, HJ, CO, BTN against BB, 12 each) were already solved for the new charts: 0.10% of the pot or better, 38 minutes in all with 6 threads, at most 3.4 GB. They pass the first bar.
- They were solved before the fix that keeps look-alike suits equal, so they should be solved again. That is step 4 of the prepared library, and it can run by itself.
- One solution at 5 bb serves 4 to 7 bb: playing it there gives up 0.15 to 0.24% of the pot (`trainer/HANDOFF.md`, BTN against BB, three flops).
- The big blind's calling range 20% wider and tighter, solved again, device bet sizes, share of answers in %:

| Pot | another word | right turned wrong, or back |
|---|---|---|
| the same pot solved twice, CO 5 bb, Jh7s4s | 2 | 0.0 |
| **CO 2.5 bb, Jh7s4s, a kind that is trusted today** | 15 to 16 | 0.1 to 0.2 |
| CO 5 bb, Jh7s4s, As6d2h, KsJh4c, wider | 13 to 15 | 0.1 to 0.5 |
| the same, tighter | 25 | 0.6 to 2.6 |
| BTN 5 bb, same flops, wider | 10 to 23 | 0.0 to 0.1 |
| the same, tighter | 19 to 28 | 0.4 to 3.8 |

- So the third bar passes if a flip means right against wrong. If any change of word counts, 5 bb fails, and so does the 2.5 bb kind that is trusted today. Which one is meant has to be settled first.
- A loose live caller is a bigger change: with 376 combos in the big blind instead of 79, on Jh7s4s and KsJh4c, 34 and 39% of the words change and 2.5 and 5.4% go from right to wrong or back.
  CO checks behind more: 49% instead of 38%, and 47% instead of 20%.

## What is missing, with time and memory

| What | Cost | Where the figure comes from |
|---|---|---|
| 48 heads-up flops at 5 bb again, with the fix | 38 min, 6 threads, 3.4 GB | log of the first run |
| 36 more flops each for CO and BTN | about 70 min, 6 threads, 3.4 GB | estimate: 46 and 70 s a flop in that log |
| Opener's answers and opens at 5 bb: the play before the flop alone, on the present play after it | about 20 min a round, 1 thread; code for a third size first | estimate: 24 million deals took 18 min in the exact-values pilot |
| Two-player pots after a 5 bb open trained again | about 30 min a seed, 1 thread, 2 GB | estimate: 40 million deals of cold-called pots took 29 min |
| Everything after the flop with finer groups | about 15 h per billion deals, up to 7.2 GB | measured elsewhere; not needed for the first two steps |

Big opens are not rare in training: a quarter of the raises, half in the part for raised pots. What is missing is the size: 4.2 bb is the only big one.

## The first step in detail

- Put step 4 of the library before step 10. Everything it needs comes with the new charts.
- `sureLine()` in `trust.js`: after a flop also opens of 4 to 7 bb with the big blind as the only caller, only for the charts the flops were made with. Before the flop the limit stays.
- `liveTo()` in `drills.js` must no longer wait for `bigOpens()`, which is about opening. Only stored flops are dealt, none solved on the device for this.
- Twelve flops a pair is thin for an endless run; the big blind step adds 36 more.
- What the player has to be told: "Solved for 5 bb opens with one caller, the big blind, who calls as tightly as the solver. Many live players call with far more hands: then bluff less.
  Pots with more callers are not covered. The rake is 5% up to 4 bb."

## Rake and callers

Rough: the charts keep their play, only the money or the callers change.

- **Rake** 10% up to 3 bb: a call by the big blind is worth 0.30 bb less, an open 0.02 to 0.03 less, since most opens win without a flop. About half of BTN's and nearly all of CO's calling hands then lose on their own values.
  After the flop little moves: 10% of the words, nothing from right to wrong. So rake decides the close calls, and folding those is right in a live game.
- **Callers behind**: a crude model, half of the playable hands that should fold call instead. An open then sees a flop with three or more players 6% (BTN) to 30% (UTG) of the time instead of at most 1%.
  Opened hands are worth 0.06 to 0.17 bb less on average, and the opens lose 0.07 to 0.09 a hand dealt. About half to two thirds of the opened hands lose, offsuit aces and kings most;
  big pairs, AK and AQs win in both games. This leans too far, because the play in pots with several players is itself rough. The direction is safe, the numbers are not.
- So callers move the opening range much more than rake, and rake moves the big blind's calls more than callers do.
