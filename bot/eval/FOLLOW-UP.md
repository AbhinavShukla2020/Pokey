# Three players: what a play costs when the hand goes on badly after it

A hand that never makes a play hardly learns how to go on after it. The price of that play, as shown for turns and rivers with
three players, counts the hand going on with its own average play (`worth` in `trainer/engine/src/multi_values.rs`), so it can be
too high. Known before this was written: on the turn Kh7d2c4s QJs calling cost 21% of the pot as learned and 3.8% going on as well
as it can. Nothing else had been looked at.

## Plan, written before any other number

**Spots.** Ranges come from the stored flops in `trainer/web/data/multi`, by the way the app hands them to the device (`request` in
`multiway-solve.js`).

| | Flop, pot | Turn card | Line on the flop |
|---|---|---|---|
| T1 | Kd8c5h, button and both blinds | 2s | everybody checks |
| T2 | Kd8c5h, CO, button and big blind | Th | everybody checks |
| T3 | 9s8s6d, button and both blinds | 3d | the most common bet that both call |
| T4 | AhJd3d, button and both blinds | 7c | everybody checks |
| T5 | KcTc7d, button and both blinds | 4s | everybody checks |
| T6 | Js8s4c, button and both blinds | Qh | the most common bet that both call |
| R1 to R6 | the same six | T1 9h, T2 3c, T3 Kh, T4 9s, T5 2d, T6 5c | the turn is checked through |

If a line is not stored, the flop is checked through instead, and the result says so.

**Solves.** As on a device: 40 million numbers at most, turns and rivers to the rounds at which the app calls them settled, one solve
seed, priced with as many deals as `multiStreet` takes. River ranges come from the turn solve.

**What is compared**, for every hand and action at every decision that is stored (reached at least 0.4% of the time):

- as shown: the loss by today's prices, and the mark by today's rule (`margin`, 5% line on turns, 4% on rivers, twice `gain`, two
  standard errors);
- the truth: the exact price of the same play (`bot/exact`, every hand and river card) with the hand going on as well as it can
  against the average play of the others; and, to see the effect alone, the exact price going on as it learned.

**Counts**, turns and rivers apart, each mark weighed by how often the decision and the hand come up:

1. marks whose true cost is under 1% of the pot: wrong marks. **Over 1.5% on a street, all its spots together: that street's
   grades are reported at once, to be taken away until the mend is in.**
2. marks whose true cost is under the line that marked them.
3. both by how often the hand makes the play: never (under 0.5%), up to 5%, up to 20%, more.

**The mend** is priced the same way on the same spots. It counts as good if wrong marks are at most 1.5% on each street, and no single
spot has more than with today's prices.

## Result (31 December, one solve seed)

`pokey-exact follow` (bot/exact/src/follow.rs), built with `FAST_HELD=40000000`. The way to T6's turn is check, check, bet, two calls.
Errors come from leaving out one spot at a time. "Wrong": the true cost is under 1% of the pot with the best follow-up.

| | Marks | Wrong | Truly under the line |
|---|---|---|---|
| Turns, as shown today | 52,517 | 1.10% ± 0.29 | 1.87% |
| Turns, mended | 45,529 | 0.17% ± 0.08 | 0.34% |
| Rivers, as shown today | 60,145 | 0.02% ± 0.01 | 2.08% |
| Rivers, mended | 59,770 | 0.01% ± 0.01 | 0.53% |

| Wrong marks by spot | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|
| Turns, today | 1.85% | 0.74% | 0.55% | 0.88% | 2.31% | 0.53% |
| Turns, mended | 0.69% | 0.08% | 0.03% | 0.13% | 0.27% | 0.05% |
| Rivers, today | 0.02% | 0.00% | 0.01% | 0.03% | 0.02% | 0.02% |
| Rivers, mended | 0.02% | 0.00% | 0.00% | 0.03% | 0.02% | 0.00% |

| Wrong marks on turns by how often the play is made | never | to 5% | to 20% | more |
|---|---|---|---|---|
| Share of all marks, by weight | 97.6% | 2.1% | 0.3% | 0.1% |
| Today | 0.80% | 12.1% | 20.6% | 33.1% |
| Mended | 0.11% | 3.3% | 3.6% | 1.8% |

- Neither street is over the 1.5% of the plan with today's prices. Two turns of six are by themselves.
- Held against the hand going on as it learned, practically no mark on a turn was wrong: the whole error is what the plan suspected.
- The mend meets both conditions of the plan. A turn price is still 3% of the pot off on average (4.7% today): later play is learned by
  groups of hands and picked by regret, not worked out card by card. The line for a mark is there for that.
- On rivers the mend changes little for wrong marks and takes away three quarters of the marks that cost less than the line says.
- Not looked at: other seeds, turns after bigger pots or raises, four players, and the stored rivers themselves, which had many more rounds.

## Plan for opening the turns again, written before any of these boards was solved

Turns with three players are closed in the app in the meantime. The mend is judged once more, unchanged, on ten turns that nobody has
looked at, by the same program and the same counts. The ranges come from the stored flops as before.

| | Flop, pot | Turn card | Line on the flop | River |
|---|---|---|---|---|
| T7 | AhTh6s, button and both blinds | 2c | checks | 9d |
| T8 | Qs9c4c, button and both blinds | Jh | bet, two calls | 3s |
| T9 | JhTh9c, button and both blinds | 4d | checks | Ks |
| T10 | JcTd4c, button and both blinds | 9s | bet, two calls | 2h |
| T11 | KhJsTd, button and both blinds | 3h | checks | 7c |
| T12 | Kd8c5h, UTG, button and big blind | Qs | checks | 4h |
| T13 | Kd8c5h, limped | 6c | checks | Jd |
| T14 | Kd8c5h, button and both blinds | Ah | bet, two calls | Tc |
| T15 | Kd8c5h, CO, button and big blind | 8h | checks | As |
| T16 | 9s8s6d, button and both blinds | Ts | checks | 2c |

Two solve seeds each (1 and 2). Limit for turns: the wrong marks of all boards and both seeds together, plus one standard error (from
leaving out one board at a time), at most 1.5%; and no board over 3% with either seed. If either fails, turns stay closed. Rivers are
counted by the same limit. If a line is not stored, the flop is checked through, and the result says so. A board that cannot be solved or
exported is named and not replaced.

**The stored pots.** Of the ten older ones the rivers with three and more players are graded (Kd8c5h2sTh, 9s8s6d3d2h). Their raw solves
are not kept, and decisions reached under 0.4% of the time are not stored, so the stored play alone does not say what follows a play that
nobody makes. (An earlier version of this paragraph overlooked that. Nothing had been measured.) So each river is solved again
from its stored ranges with the work it had, 60,000 rounds, with seeds 1 and 2, and every mark the app gives on it by the stored
prices is held against the exact price with the best follow-up, against each solve. Same limits, for all these rivers together and for
each. If they hold, the files stay as they are; if not, those rivers are priced again or closed.

**Added after the ten turns were solved with both seeds and seed 1 had been read**, because an outside solver (`GTOPEN-THREE.md`, branch
`gtopen-three`) found the dear marks of the older flop solver on two turns to be mostly checks and calls that a hand seldom makes, and one
of the two boards was paired and shallow. None of the four was solved before this was written:

| | Flop, pot | Turn card | Line on the flop | Behind | River |
|---|---|---|---|---|---|
| T17 | 9s8s6d, button and both blinds | 9h | checks | 20 bb | Qc |
| T18 | Qs9c4c, button and both blinds | Qd | bet, two calls | 25 bb | 5h |
| T19 | JcTd4c, button and both blinds | 4h | checks | 15 bb | 8s |
| T20 | AhTh6s, button and both blinds | Tc | bet, two calls | 30 bb | 2d |

- The limits above hold for these four by themselves too (1.5% with one standard error added, no board over 3% with either seed), and for
  the fourteen together.
- For all fourteen, checks and calls are also counted alone, and a second rule is added, for all marks and for checks and calls:
  of the plays shown at more than 20% of the pot, at most 5% by weight may truly cost less than 10%. If it fails, turns stay closed.
- The two turns of the outside solver (Kh7d2c4s, 9s9d5hKc) are solved with the app's engine and held against its figures by the same second rule.

**Added after the fourteen boards and GTOpen's two turns were read, before the count it describes.** On Kh7d2c4s the mend takes away the dear calls, but
Q-T suited betting after a check costs 21% in ours and 7 to 8% there: a bet that nearly nobody makes in the solution, so that the answers to it are open.
Our own exact price keeps the answers of the solve that made the mark, so it cannot see this. Counted now, on the fourteen turns and their rivers:

- each solved four times: as on a device, and from three other beginnings (a tenth of the rounds with everybody mostly passive, mostly betting big, or
  doing everything alike, which then keeps a head start). Costs are exact, with the best follow-up, against each solve;
- bets and raises by the share of the whole range that makes them in the first solve or, if that is less, in any other: under 1%, 1 to 3%, 3 to 10%, more; and every
  other play by whether such a bet of another player is on the way to it;
- for each group: its share of the marks (mended prices, first solve), how far the exact costs lie apart between the first solve and each other one, and
  the marks that cost under 1% and under 10% of the pot in the cheapest of the other three. That last one is a hard test on purpose.

## How much can still be won against a turn: plan of 31 December (written before the joined figures were looked at)

Known before: against the device's own solve of a three-player turn (3,967 rounds, a browser's memory) the worst-off player can still win 3 to 11% of
the pot, nearly all of it on the river. The rivers inside a turn solve share groups of hands. The app never shows those: it solves each river again
(877 rounds) from the ranges the turn leaves, and there 0.2 to 0.5% is left.

**Joined play.** The turn play of the device, and behind every line and every river card the river solved again from those ranges with the app's own
sizes and 877 rounds. A best reply over both streets is taken against it, for every player: whoever steers on the turn towards rivers that pay more
is paid for it. Rivers that the other two reach less than 0.05% of the time keep the rough play. Also given: a best reply on the turn alone.

1. T17 and T13, with 1 and 4 times the rounds on the turn.
2. If every player is under **1.5%** on both: the other turns of the first twenty.
3. One setting is then fixed, and judged on at least eight turns that nobody has looked at, two seeds each. **It passes only if every player on every
   turn and seed is under 1.5% of the pot.** Otherwise turns stay hidden.
4. Prices on the turn must then come from the rivers solved again as well, or none are shown. That is a judgement of its own.

**Memory.** T13 with 250 million numbers for the river in place of a browser's 40 million, 1, 4 and 16 times the rounds: does it go on falling?

The unseen turns for step 3, fixed before any joined figure was known (pot, turn card, whether the flop was bet and called twice): btn-sb-bb Kd8c5h 7h,
9s8s6d Ac, AhJd3d Ks bet, KcTc7d Qc, Js8s4c 2h, JhTh9c Td bet, KhJsTd 9c; utg-btn-bb Kd8c5h 5c; limp3 Kd8c5h Js; co-btn-bb Kd8c5h 4c bet. Seeds 1 and 2.

### Joined play: the first two turns, and memory (31 December, seed 1)

Worst-off player, % of the pot. "Turn part" is what a player wins by changing the turn alone, "river part" by changing the river alone.

| | Rounds on the turn | Rough rivers of the turn solve | Joined, rivers solved again | Turn part | River part | Left out at most |
|---|---|---|---|---|---|---|
| T17 | 1x | 4.13 | 0.84 | 0.54 | 0.28 | 0.02 |
| T17 | 4x | 2.19 | **0.53** | 0.25 | 0.29 | 0.02 |
| T13 | 1x | 10.82 | 1.53 | 1.15 | 0.32 | 8.12 |
| T13 | 4x | 6.86 | 1.07 | 0.70 | 0.32 | 8.19 |
| T13, lines down to 1 in 10 million | 4x | 6.73 | **1.18** | 0.81 | 0.32 | 0.01 |

- At 1x T13 fails (1.53%), by its turn part. At 4x both pass, so the other turns of the first twenty follow, at 4x.
- "Left out" bounds what the rough play behind rare lines can hide. With rivers under 0.05% left out it was 8% on T13, which decides nothing. **From here
  on all turns are measured with lines down to 1 in 10 million**, on T17 too if it is to count for the verdict. Written before any other turn was read.
- Memory, T13 at 1, 4 and 16x, rough rivers: 11.3, 7.2, 6.1% with a browser's 40 million numbers, 11.1, 6.5, 2.9% with 250 million. The browser's memory
  holds a wide turn back, not only its rounds. T17, narrow, falls with 40 million too: 3.9, 2.1, 0.8%.
- 4x is 62 s of processor time on T13 and 28 s on T17, natively; a browser was not timed. The rivers solved again come on top.

### Joined play: the other turns at 4x (31 December, seed 1, lines down to 1 in 10 million)

| | T18 | T19 | T20 | T7 | T10 | T15 | T9 | T12 |
|---|---|---|---|---|---|---|---|---|
| Rough rivers | 1.65 | 1.59 | 1.92 | 5.00 | 4.14 | 4.75 | 4.96 | 4.45 |
| **Joined** | 0.73 | 0.55 | 0.65 | 1.44 | 1.36 | 1.32 | 1.24 | **1.51** |
| Turn part, same player | 0.46 | 0.33 | 0.39 | 1.07 | 0.98 | 0.93 | 0.93 | 1.02 |
| River part, same player | 0.26 | 0.18 | 0.25 | 0.31 | 0.34 | 0.29 | 0.28 | 0.42 |

**T12 is over the limit (1.51%, the limit is under 1.5%), so 4x has failed**, by its turn part. The four turns with 15 to 30 bb behind (T17 to T20) are far
under it, the others lie between 1.2 and 1.5 (T13: 1.18). Measured after this was written: T8 1.34 (turn part 1.06), **T11 1.51** (1.11), a second one over it. The ten unseen turns are not touched with this setting. T14, T16 and T1 to
T6 were not measured.

### What brings the turn part down: plan (written before any of these runs)

Known: at 4x the turn part of the joined play (the most any player wins by changing the turn alone) is 1.05% on T12 and 1.07% on T7. Suspected cause:
the turn is learned against rough rivers. River hands share 200 groups for each of 4 kinds of river card. A spot visited 1,000 times gets a play for every
single hand and card, but only while fewer than 40 million numbers (160 MB) are held, the limit in a browser.

One change at a time, T12 and T7, seed 1, rivers again 877, lines down to 1 in 10 million:

1. **Rounds:** 8x and 16x, nothing else changed.
2. **Groups:** 4x, with 200 groups for every single river card (`FAST_SPLIT=card`, 48 kinds and not 4) under the same 40 million. The numbers held are given.
   If the groups alone need more than 40 million, a coarser split that fits is taken instead, and named here.

**Counted on T12 at 4x, before any figure of play was read:** today 2.7 million numbers for groups and 37.3 for single hands; with groups for every card 42.4 million
for groups and none left for single hands. That does not fit, so its runs are for information only. What is compared instead is `FAST_SPLIT=rank`: 200 groups for every
rank of the river card, and apart where it is at least the third of its suit (13 kinds without two of a suit on the turn, more with them).

Measured: how far the turn part falls, mean of the two turns, for each second of processor time more than at 4x. A change that costs no more time and lowers it wins
outright. The better one decides the next setting. That setting then has to pass the seen turns before the ten unseen ones are touched.

The rest of the first twenty at 4x stops after T8 and T11.

### What brings the turn part down: result (31 December, seed 1)

Turn part and joined total are of the worst-off player, % of the pot. Processor time is of the turn solve alone, natively, two threads on a shared Mac.

| | T12 turn part | T12 total | T12 rough rivers | T12 time | T7 turn part | T7 total | T7 rough rivers | T7 time |
|---|---|---|---|---|---|---|---|---|
| 4x, as today | 1.05 | 1.51 | 4.45 | 36 s | 1.07 | 1.44 | 5.00 | 53 s |
| **8x** | 0.81 | 1.32 | 2.94 | 72 s | 0.89 | 1.26 | 3.98 | 112 s |
| 16x | 0.74 | 1.26 | 2.18 | 155 s | 0.79 | 1.15 | 3.44 | 216 s |
| 4x, groups by rank | 1.47 | 1.96 | 8.07 | 48 s | 1.21 | 1.61 | 6.48 | 63 s |
| 4x, groups by card (does not fit) | 1.78 | 2.34 | 7.80 | 45 s | 1.65 | 2.08 | 8.22 | 62 s |

- **More rounds win; finer groups make it worse** and cost more time. 8x takes 0.21 points off the turn part for 48 s more, on average. From 8x to 16x it is 0.09 for 94 s.
- Finer groups are visited less often each and take the place of single hands (by rank 16.5 and 3.2 million numbers were left for those, by card none, today
  37.3). The two effects are not told apart here.
- In all five rows of each turn worse rough rivers go with a worse turn part, but for T12 by rank and by card. That fits the suspicion and does not prove it.
- The river part stays at about 0.3 to 0.4 whatever the turn does: those are the 877 rounds of the river.

**Next setting: 8x.** The other seen turns first (T11, T13, T10, T15, T9, T8, T17 to T20), then the ten unseen ones, with the limit as it stands.

**Added before the unseen turns are touched, and before 8x was read on any turn but T12 and T7:**

1. *Time.* One wide turn (T7, the slowest of the two) is solved with 8x in a real browser, with the app's own engine and the threads the app gives such a solve, with the Mac on
   mains and its load under 12. Over about 5 minutes on this Mac, Study offers only stored turns; under that it may solve them, with an honest progress line.
   In Practice three-player turns come only from solves done ahead, whatever the time.
2. *What a pass allows.* If all ten unseen turns pass with both seeds, turns with three players may be shown in Study. **Nothing on them is graded by that.** The limit
   speaks of the play as a whole, not of what a single play costs. Marks need a test of their own that counts wrong ones, as the rivers had.

### The seen turns at 8x (31 December, seed 1)

Worst-off player, % of the pot; times are of the turn solve alone, natively.

| | T7 | T8 | T9 | T10 | T11 | T12 | T13 | T15 | T17 | T18 | T19 | T20 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 4x | 1.44 | 1.34 | 1.24 | 1.36 | 1.51 | 1.51 | 1.18 | 1.32 | 0.53 | 0.73 | 0.55 | 0.65 |
| **8x** | 1.26 | 1.18 | 1.06 | 1.21 | **1.50** | 1.32 | 1.04 | 1.24 | 0.47 | 0.59 | 0.51 | 0.74 |
| Turn part at 8x, same player | 0.89 | 0.89 | 0.76 | 0.81 | 1.09 | 0.81 | 0.61 | 0.77 | 0.18 | 0.31 | 0.26 | 0.49 |
| Processor time at 8x | 112 s | 56 s | 115 s | 71 s | 110 s | 72 s | 160 s | 94 s | 59 s | 27 s | 39 s | 32 s |

- Eleven of twelve are under 1.5%. **T11 is on the line:** 1.50% as printed, so "under 1.5%" is not shown. It counts as not passed. Its turn part hardly moved from 4x
  to 8x (1.11 to 1.09). T1 to T6, T14 and T16 were not measured with joined play.
- T20 went from 0.65 to 0.74 with twice the work: one seed, so differences of 0.1 are not to be read into.
- By the rule above ("the other seen turns first") 8x has therefore not earned the unseen turns yet. Three turns with 1.24 to 1.32 are not far from the line either.

## The test that is left

Work stopped here on 31 December 2026. **Three-player turns stay hidden and ungraded.** The ten unseen turns have not been solved by anybody, so they still count.

- *Frozen setting:* turn 31,736 rounds (8 x 3,967), every river solved again from the ranges the turn leaves with 877 rounds and the app's own sizes, 40 million numbers held.
- *Before it is started:* settle T11. Solve it again with seeds 1 and 2 (the checker now compares the unrounded figure and says yes or no). If it is not under
  the limit, the setting has to change first, and be measured on the seen turns again. More rounds are the known way: 16x took T12 to 1.26 and T7 to 1.15.
- *Limits:* the ten turns in `bot/eval/unseen-turns`, seeds 1 and 2. It passes only if **every player on every turn and seed is under 1.5% of the pot**, lines down to
  1 in 10 million included. One miss is a fail. After it, these turns are seen: another setting needs new ones.
- *Start:* `bot/exact/unseen-turns.sh`, from anywhere. It builds the checker, runs all twenty and says PASSED or NOT PASSED; expect 3 to 5 hours on two
  threads. It was tried on T18 only. For turns already seen: `SPECS=../eval/seen-turns/T11.txt SEEDS="1 2" TIMES=8 bot/exact/unseen-turns.sh`. The seen ones are in `bot/eval/seen-turns`.
- *What a pass allows:* showing such turns in **Study only**, as play without prices, or with prices taken from the rivers solved again once those have been judged. To show them,
  `TURNS.shown` (multiway-lib.js) and the rounds of a turn solve have to change together. Practice would take them only from solves done ahead.
- *Time in a browser:* T7 at 8x took 148 s in Chromium on this Mac, 124 for the rounds and 24 for the whole answer, with the app's engine and its one worker. The load was 11.7
  at the start and up to 20 in between, so it may be quicker on a quiet Mac. That is under the 5 minutes, so Study could solve them. The rivers come on top, and T13 needs
  1.4 times the work of T7. Phones were not timed.
- *Grading needs its own test* of wrong marks, as the rivers had. Before that the rule for bets hardly anybody makes (`SELDOM`, off, 3% proposed) has to be settled: the
  count from four beginnings was planned above and never finished.

### Stored river 9s8s6d3d2h: a line of its own

Marks truly under the line, against two solves: at 4% 16.4 and 9.6%, at 6% 7.1 and 0.9%. It has 6% now (`OWN_DOUBT`, multiway-lib.js); 89% of its marks
stay by count, 66% by how often their spots come up.

### Rivers with four players, as a device solves them (31 December, seed 1)

What the worst-off player can still win, % of the pot. Sampled best reply. On two rivers with three players it was held against the exact one: 0.30 and 0.28,
0.34 and 0.33 at 1x; 0.10 and 0.12, 0.10 and 0.10 at 4x. The ranges come from a turn solved as on a device.

| Kd8c5h2s and | 6s | 8d | Ah | Jc |
|---|---|---|---|---|
| Four limp, 877 rounds | 0.29 | 0.46 | 0.36 | 0.35 |
| Four limp, 4x | 0.11 | 0.18 | 0.12 | 0.13 |
| Raise and three calls, 877 rounds | 0.40 | 0.74 | 0.45 | 0.38 |
| Raise and three calls, 4x | 0.17 | 0.20 | 0.14 | 0.16 |

- All are under the 1.0% the app gives for a river. Three players: 0.23 to 0.53% on 25 rivers.
- One flop, one turn, two pots, one seed. Prices of single plays were not judged, so nothing is graded there.

### For later, not built

The pots stored to compare with (`solo`) have two players on the flop, turn and river. The exact two-player solver could do them.
