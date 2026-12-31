# Rivers over many flops, and turns after a raise: what to solve first

31 December 2026. A plan. Nothing was solved for it. "Turn cards" in Study (`turn-report-plan.md`) covers turns after a checked flop and after a called bet. Rivers over many flops and turns after a flop raise do not exist.

**In short.** Rivers first: they come about 13 times as often as turns after a raise, a river takes about half a second, and the ranges for them are already in the backup. Before any solve, one page can be made from what we have: whom each river card helps after each way the turn went. The river report is about 185,000 rivers, $1.50 by our speeds or one night on the Mac. Turns after a raise are about 13,000 for a sample ($1) or 51,000 for all ($4). They wait for a check that costs nothing: whether the ranges after a raise are exact enough at all.

## How often each comes

Per 100 hands dealt at a table of six, by our charts with an open to 2.5 bb (every line of the charts followed; card removal between the players left out). Two raises stand for a 3-bet pot.

| Pot that sees a flop | per 100 hands | | per 100 hands |
|---|---|---|---|
| nobody raises, SB and BB | 4.8 | UTG and BB | 2.0 |
| BTN and BB | 3.7 | SB calls BTN, CO, HJ or UTG | 0.6 to 0.8 each |
| SB raises, BB calls | 3.4 | two others, no blind | 0.2 to 0.7 each |
| HJ and BB | 2.7 | 3-bet pots | under 0.5 each |
| CO and BB | 2.6 | | |

**How far this holds for a low-stakes game.** The order of the seats and the lines behind it is ours, from the solver. People there call more before the flop, 3-bet less and raise a flop bet less. More calls mean more pots with three players, and those have no report. All of it makes pots with one raise count more, and flop raises and 3-bet pots less. We have no counts of real hands, so these are directions, not figures. With 3 bb the pots stay the same; `RANGES-3BB.md` has what changes in the ranges.

Within the four pots that have turns (BTN, CO, HJ and UTG against the big blind, 11.0 of 100 hands), each flop counted as often as it is dealt, each turn as often as its card:

| Line | per 100 hands | pot on the next street | exists |
|---|---|---|---|
| **River**, flop and turn checked through | 2.1 | 5.5 bb | no |
| **River**, flop bet called, turn checked through | 1.3 | 9 to 14 | no |
| **River**, flop checked, turn bet called | 0.5 | 11 to 22 | no |
| **River**, flop and turn bet called | 0.5 | 18 to 55 | no |
| **River**, flop checked, big blind bets the turn and is called | about 0.6, a guess | 11 to 22 | no |
| **Turn**, flop bet raised (or a lead raised), and called | 0.33 | 23 after a 33% bet, 34 after 75% | no |

- The first four rivers together: 4.4. The turn after a raise: 0.33, that is once in 300 hands at the table. One player of six is in a third of those pots, so about once in 900 hands of their own.
- How often a flop goes bet, raise, call: BTN 2.5%, CO 2.8%, HJ 3.2%, UTG 3.8%, SB against BB 1.9%.
- **The big blind bets first on the turn** in 26 to 29% of the turns after a checked flop (3 to 4% after a called bet). That comes 1.3 times in 100 hands, more than any turn after a raise. The backup holds the bet but not the answer to it, so how often it is called is a guess (half), and those turns have to be solved again for this line.
- Left out: rivers after a raise on the turn. The big blind raises 5 to 6% of the bets it faces.
- Blind against blind (3.4) has no turns yet. It comes as often as BTN against BB: a turn report for its 114 flops goes before turns after a raise. The limped pot (4.8) has no solved flops at all.

## Order

1. **From stored solves**, no solver (below).
2. **River after a called flop bet and a checked turn**, and **after two called bets**. A medium hand has to decide there whether to bet for value or call, and the pot is big.
3. **River after a checked flop**, with the turn checked or bet. The first is the commonest river, but the pot is small.
4. River after a checked flop and a called turn bet of the big blind.
5. Turns of SB against BB, as for the other four pots.
6. Turns after a raise, only the two common lines: check, 33% or 75% bet, raise, call. If the check below passes.
7. 3-bet pots, 5 bb opens: later or not at all. They are under 0.5 of 100 hands each, and big opens are low priority.

## How many solves

**Rivers.** The backup `turn-report-all-2026-12-28` (833 flops, 102,000 turns with their suits) keeps, for each card, both first decisions and the answers to three bets, hand by hand. So the ranges on the river are there for all four lines and no turn is solved again. All rivers would be about 239,000 turn lines times up to 48 cards, 11 million: too many, and not needed. An average over flops grows better with flops, not with more cards of one flop.

- For each flop line 6 turn cards and on each 8 rivers, drawn so that every kind of card (flush, pair, straight, overcard, blank) is there, and weighted back to how often it is dealt.
- For a bet turn only the size the solver uses most.
- 48 rivers a line and flop. The 130% flop bet is left out: 139 flops of BTN have it, the other pots 3 to 7.

| | flop lines | rivers |
|---|---|---|
| flop bet called (33% or 75%), turn checked | 1,135 | 54,500 |
| flop bet called, turn bet called | 1,135 | 54,500 |
| flop checked, turn checked | 793 | 38,000 |
| flop checked, turn bet called | 793 | 38,000 |
| all | | **185,000** |

For the big blind's turn bet after a checked flop: 6 turns on each of the 793 flops solved again (4,800, about $0.40), then 38,000 rivers.

**Turns after a raise.** Lines of the stored flops where every step is taken in at least 5% of the cases, and the turns behind them (cards that are alike counted once):

| Pot | flops | with such a line | check, 33%, raise, call | check, 75%, raise, call | turns, both lines | turns, all lines |
|---|---|---|---|---|---|---|
| BTN, BB | 582 | 538 | 358 | 357 | 29,200 | 37,900 |
| CO, BB | 133 | 131 | 94 | 88 | 7,300 | 9,500 |
| HJ, BB | 136 | 132 | 113 | 82 | 7,600 | 8,800 |
| UTG, BB | 137 | 134 | 109 | 63 | 6,600 | 8,100 |
| SB, BB | 114 | 88 | 53 | 44 | 3,900 | 6,500 |

The first four: 50,700 turns. A sample of 12 cards a flop line: about 13,000 to 15,000. Every cell has far more than the 8 flops an average needs.

## Time and credits

Our measured speeds:

- A turn to 0.2% of the pot: 4 to 7 seconds on one core for BTN, 2 to 5 for the others, about the same on the Mac and on a paid core. Paid so far: $6.66 for 82,000 turns, $0.00006 to $0.00009 each.
- A river to 0.01%: 0.22 seconds in the middle, 0.27 on average, two server cores, in the app's engine (600 rivers of `RIVER-RIGHT.md`). Taken here as 0.55 seconds of one core.
- A paid core with half a GiB: $0.0513 an hour.

| | solves | hours of one core | Mac, two processes | credits by speed | cap to ask for |
|---|---|---|---|---|---|
| rivers after a called flop bet | 109,000 | 17 | 8 h | $0.85 | $3 |
| rivers after a checked flop | 76,000 | 12 | 6 h | $0.60 | $2 |
| rivers after the big blind's turn bet, with their turns | 4,800 and 38,000 | 12 to 15 | 6 to 8 h | $0.70 | $2 |
| turns of SB, BB (114 flops, three lines, about 10,000) | 10,000 | 11 to 19 | 6 to 10 h | $1 | $3 |
| turns after a raise, 12 cards | 13,000 to 15,000 | 15 to 25 | 8 to 13 h | $1 to $1.30 | $3 |
| turns after a raise, every card | 50,700 | 55 to 80 | 28 to 40 h | $3 to $4 | $8 |

- The rivers have not been timed in the native program, and reading ranges and writing files comes on top. The first job measures it.
- Turns after a raise have narrower ranges and less money behind, so they should be quicker than these figures. Not measured.
- The Mac only with the lid open and nothing else heavy. Money only from a share in the ledger (hard cap $205 in all); nothing starts before that.
- Write to a Volume once a flop, with the finished file.

## How exact, and what has to be checked first

**Rivers.** The river itself is nearly exact; the ranges that reach it are not. `RIVER-RIGHT.md`: of the marks for single plays 1.5% were false after a checked turn or a called bet of the second player, which are the first four lines here, 3.0% after a first player's bet, which is the fifth, 4.7% after a turn raise. A report grades nothing and speaks of averages, so it needs less than that. How far the averages move is not known.
The first job and what it has to show are in the next part.

### The limits

Written before any river was solved for this. Program: `river-exact.mjs`. **The first job:** 24 flops, 6 of each pot, drawn at random from those with stored turns; on each one line of the flop, taken in turn from those it has but for the 130% bet (all of them would cost twice the $0.10), 6 turns and 8 rivers a way, solved twice: from the stored turn (0.2% of the pot) and from the same turn solved to 0.05%. The rivers are to 0.01% both times. What moves is the turn's doing.

1. **The run may start** only if how often the raiser bets the river moves by at most 3 points on average over the flops, for each of the four ways to the river (flop checked or bet, turn checked or bet).
2. **An average is shown** only where the error left stays under 2.5 points, half of the 5% it is rounded to: the mean shift plus twice what is left of the movement of single flops over as many flops as the cell has. So the job says for each figure from how many flops on it may be shown, never fewer than 8. A figure that shifts by 2.5 points or more is not shown at all.
3. **A lesson** ("bets more on a flush") needs a gap of 8 points and more than four flops of five, as for turns, and the same error of that gap must stay under 4 points, half of it.
4. **The draw** of 6 turns and 8 rivers adds its own error. It is worked out from the finished run by leaving out one flop after the other; a figure whose range (two standard errors either way) is wider than 5 points either way is not shown.
5. Sizes are told only as how often each is used, if they pass by themselves. Single flops are not shown with figures.
6. Cells the job has fewer than 6 flops for are not judged, so not shown.

**The first job ran on 31 December (24 flops, 2,304 rivers, twice, $0.04) and passes.** How often the raiser bets the river moves by 0.0, 0.1, 0.0 and 0.3 points on average for the four ways (limit 3), 1.0 on the worst single flop. How often the big blind leads moves by at most 0.4, the folds by at most 0.4 on average (3.9 on one flop), the gap between one kind of river and the others by at most 0.2. So every figure may be shown from 8 flops on, as far as the turn's exactness goes. A line with the 130% bet was not in the job, so rivers behind it are not shown. The averages and the error of the draw: `river-averages.mjs`.

**All rivers were solved on 31 December:** 833 flops, 184,888 rivers, $0.80 with the first job by the program's own count, none failed. `river-averages.mjs` gives 120 averages and 120 gaps between one kind of river and the others (the rivers behind a 130% flop bet were neither chosen nor solved). The error of the draw is at most 4.3 points (two standard errors), so all of them pass limit 4. What they say (in the app as "What to do" of "River cards", to the nearest 5%, with only the two big gaps named):
- After a flop bet and a checked turn the raiser bets the river 30 to 39% of the time, less after the bigger flop bet; after two bets, or a checked flop, 44 to 48%.
- The big blind bets first on 38 to 46% of rivers after the turn was checked, and on 4 to 7% after calling the turn.
- The big blind folds to a river bet of 33% about 30 to 49% of the time, of 75% 47 to 61%, of 130% 61 to 74%; most after two checked streets. Only rivers on which that size is used at least 5% of the time count.
- The kind of river moves how often the raiser bets by 8 points on more than four of five flops in only two of 120 cells, both UTG against BB on an overcard (+10 points, after a checked flop and a called turn bet, and after a called 75% bet and a checked turn). So a lesson of the form "bet more on this river" hardly exists on average.

**Turns after a raise.** The solver of a flop spends little on lines that come in 2 to 4% of the cases, so these ranges are the roughest we would use.
**Checked on 31 December, no solve** (`raise-ranges.mjs`, 130 lines on the flops of the five pots that are stored twice, with two bet sizes and with three): after bet, raise, call the share of strong hands moves by 1.0 points for the big blind and 1.1 for the raiser on average, 6.2 and 4.6 at most; how often the bet is raised by 0.6, 3.0 at most; equity by 0.3. After a plain call it is 0.4, 0.6 and 0.2. The limit was 5. **So the ranges after a raise are exact enough to solve turns from.** The turns wait all the same. How the check was planned:

*First check, no solve:* the flops that are stored twice (`library-606-2026-12-26` and `library-three-606-2026-12-27`, the ones behind the "two bets or three" row of `turn-report-plan.md`). Compare how often the big blind raises and which kinds of hands do, then the ranges after the call. If the share of strong hands moves by more than 5 points on average, no turn is solved from them. The two were solved with different bet sizes, so passing is a good sign and failing is not yet proof: then six flops solved again to 0.05% decide (about $1 at $0.12 to $0.22 a flop).

**In Study** the same limits as for turns: rounded to 5%, a figure only from 8 flops on, a lesson only where more than four flops of five agree, sizes not spoken of beyond small and big, nothing graded.

## What can be shown without solving

| Page | From | What it says | What it cannot say |
|---|---|---|---|
| **Which river helps whom**, by line | backup of the turns: ranges after each of the four lines | whose equity rises on a flush, pair, straight, overcard or blank, how often each player is strong there, over all flops | who bets, how much, what to call |
| **What a flop raise means** | the 988 flops of the four pots, in the app | on which flops the big blind raises a bet, with which kinds of hands, how the raiser answers, and what both hold after the call | the turn's play |
| **Which turn helps whom after a raise** | the same | equity and strong hands by kind of card. "Runouts" shows it for one flop today; this is the average | the turn's play |
| **What the big blind has left after the turn bet** | backup of the turns | which kinds call each size, and so what a bluff or a thin value bet on the river is up against | whether to make it |

- All four are sums over stored hands (`cardFigures()` in `card-groups.js` does it for one flop). A guess, not measured: minutes to an hour on the Mac for everything.
- The third row rests on the ranges after a raise, so it waits for the check above. The second only uses the raise and the answer, which come often enough to be in the app today.
- On one flop the app already gives the river's play itself: Runouts solves all rivers there. These pages are for what many flops have in common.
- **I would build "Which river helps whom" first**, together with the turn's calls (first and last row). It is true as it stands, and the solved rivers later only add how often each player bets.

## Storage

For each flop line and kind of river: equity, both players' bets, folds against two sizes, 13 kinds of hands. About 5 lines of figures instead of 48 cards, so near 1 MB for all, in one file a pot as `data/turns` has it. The version limit is 512 files. The solved rivers stay in a backup outside the site.

If the charts for 2.5 bb change, all of it is outdated together with the flops and turns.
