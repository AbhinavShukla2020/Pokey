# Turn cards: what is there, and the solver run that would fill the rest

28 December 2026, written before the run. **The run is done** (29 December): see the next part. What follows after it is the plan as it was.

## What the run gave

- 343 of the 345 flops (the other two, both UTG, have no line that is taken often enough), 29,909 turns, all within 0.2% of the pot. $1.91 by Modal's report, storage included; planned $3 to $7.
- The Mac's 24 flops came out the same to the last byte: 10,900 decisions.
- Two solvers on one paid core are no quicker than one after the other. A core there is about as quick as one here: 4 to 7 seconds a turn for BTN, 2 to 5 for the others.
- Flops behind each line:

| | checked through | 33% called | 75% called | 130% called |
|---|---|---|---|---|
| BTN, 582 flops | 576 | 367 | 417 | 139 |
| CO, 50 | 47 | 40 | 31 | 3 |
| HJ, 83 | 73 | 75 | 46 | 6 |
| UTG, 118 | 97 | 99 | 60 | 6 |

- App data: `trainer/web/data/turns/`, 8 files. A pot opens on its averages, lessons and list of flops; the 49 cards of a flop are in the same file, for BTN in three more that come one at a time. Every figure is in `trainer/turns-full/`, for the tests only.
- **490 more flops of BTN** (29 December, after `btn-library`): 52,244 turns, $4.75; all of the turn report $6.66 of $10 by Modal's report. BTN now: 576 flops checked through, 367 with 33% called, 417 with 75%, 139 with 130%.
  All 15 things the page said from the 92 flops are still said from the 582, and 3 more. Two flops lost their machine twice and were solved on the Mac. Opening BTN takes about 200 kB packed.
- The page says 51 things over 13 views. `turn-claims.py` works them out again from the solver's files without any code of the app: all 51 are found there too. With the figures dealt out at random: none.
  A first rule (four flops of five) let through one that the second reckoning did not find; now it takes more than four of five.
- New flops later: solve only what is new, then make the data again. The money limit is for everything ever done with the Volume, so it has to stand above what is used.

      python bot/eval/turn-report-app.py WORK solve trainer/web/data/flops btn-bb --limit 9 --again --go
      node trainer/turns.mjs WORK/turns

  WORK is `bot/data/deep-runs/turn-report-all-2026-12-28`, or a copy: it knows what is solved. Its `pack` must stay as it is, else everything counts as new.

## What is stored today

- **In the app: no turn at all** for the four pots of one raise and the big blind's call. All 345 flops (BTN 92, CO 50, HJ 83, UTG 120) come without their turns (`turns: false`); the 1,339 flops of the app hold none either, except the old sample flop of a 4-bet pot (6 cards, one bet size, not graded).
- **In the backup** `library-three-606-2026-12-27`: 6 flops a pot (Jh7s4s, 8c5s3h, AcJsTs, ThTc6c, As6d2h, KsJh4c), 4 to 8 chosen cards each, 38 a pot, behind the two commonest lines only: 304 turns. They keep to the standard (50, 100, 150% and a raise on the turn, 33, 75, 130% and a raise on the river) and are within 0.2% of the pot.
  Too few for a report: 6 flops where an average needs 8, and the cards were picked, not dealt.
- `library-606-2026-12-26` holds the same cards (HJ without one flop) with **one** bet size on the river. Not to be used, see "How exact".
- `turns-100-2026-12-27` is about three players. Nothing there is for these pots.

But every stored flop has both ranges at the end of each line, and from there a turn is solved exactly in seconds, as the app does when a card is opened in Study. So the gap is turns only. No flop has to be solved again.

## How exact

`turn-exactness.py`, on turns that two solutions share: 6 flops of BTN and 6 of UTG in the first row, 6 flops in all in the others. All flops have the same charts and are within 0.1% of the pot. Points of the raiser's range after a check; mean distance, then the largest:

| What differs | turns | raiser bets | size 50% | size 100% | size 150% | big blind folds | average of a flop's cards: raiser bets |
|---|---|---|---|---|---|---|---|
| two river sizes (the app, this report) or three | 116 | 1.1, 4.7 | 2.2, 10.1 | 2.2, 10.1 | 1.0, 7.9 | 0.2 to 0.4, 1.8 | 0.9, 2.4 |
| two river sizes or **one** | 80 | 1.9, 7.1 | 3.0, 15.7 | 4.9, 35.4 | 3.3, 27.7 | 0.2 to 0.4, 2.2 | 1.6, 2.5 |
| the flop itself solved with two bets or three | 110 | 2.5, 10.4 | 2.1, 35.5 | 2.1, 33.0 | 1.9, 20.0 | 0.2 to 0.4, 5.3 | 1.9, 6.0 |

- What the big blind folds is steady. How often the raiser bets is good to 1 to 3 points on average, but one card can be 10 off. So the report rounds to 5%, speaks of averages, and draws a lesson only where at least 8 flops are there and 90% of them agree.
- **Sizes** are the weak part, and with one river size they are not to be used: that is why the older turns are left out.
- What other charts would do was not measured here.

## The prototype

`trainer/engine/src/bin/turns.rs` solves all 49 turn cards behind a stored flop, `trainer/turns.mjs` makes `web/data/turns.json`, Study shows it under "Turn cards".

It holds 12 flops of BTN and 12 of UTG (the six of the backup and Kh9s9c, Qc8c5c, AcQd2d, 7s3h3d, 9d8h6h, Qs7h4h): 2,180 solved turns, all within 0.2% of the pot.

| flops behind each line | checked through | 33% called | 75% called | 130% called |
|---|---|---|---|---|
| BTN | 12 | 9 | 8 | 3 |
| UTG | 9 | 9 | 6 | 0 |

A line with fewer than 8 flops gets no average, only its flops one by one. That leaves five views with averages. The flops were chosen to be different from each other, not drawn at random, so an average is a rough guide, and the page says so. CO and HJ have no turns, and the page says that too.

## The run

**Which.** Every line of the 345 flops where the flop is checked through, or a bet is called, and each step is taken in at least 5% of the cases. Cards that differ only by a suit that is alike on the flop are solved once.

| Pot | Flops | checked through | 33% called | 75% called | 130% called | turns to solve |
|---|---|---|---|---|---|---|
| BTN | 92 | 91 | 69 | 52 | 17 | 8,386 |
| CO | 50 | 47 | 40 | 31 | 3 | 4,403 |
| HJ | 83 | 73 | 75 | 46 | 6 | 7,303 |
| UTG | 120 | 97 | 99 | 60 | 6 | 9,781 |
| all | 345 | 308 | 283 | 189 | 32 | 29,873 |

CO and UTG keep too few flops for the 130% line, and HJ too. They will say so.
Not in it: the big blind betting first on the flop (at least 5% of the time on 131 of the 345 flops), raises on the flop, 3-bet pots, rivers. The program takes such lines (`--lines 1.1,0.1.2.1`), but that was not tried.

**Menu and target.** The app's own: 50, 100, 150% and a raise on the turn, 50 and 130% and a raise on the river, all-in when it is near, to 0.2% of the pot. The report and the turn opened from it then agree. A finer target is not worth it: the figures are shown to 5%.

**Stored.** For each card: the raiser's equity, how often the big blind bets first, the raiser's four shares, the answers to three bets, 13 kinds of hands. About 130 bytes a turn in the prototype (289 kB for 2,180), so about 4 MB for all, a third of that when packed for sending. Four files, one a pot (`data/turns-btn-bb.json` and so on), read only when the page is opened: 467 files become 471 of 512, the biggest far under 32 MiB. `load()` reads one file today and would take the pot's name. The solved turns themselves (about 1 MB a flop, 0.35 GB) stay in a backup outside the site.

**Cost.** Three ways to reckon it:

| Basis | for 29,873 turns |
|---|---|
| Real job of 27 December (typed hands, job 3): 30 flops, 4 lines, 4 turns each, $0.10 by time used, so about $0.0002 a turn | $6 |
| This Mac, 2.4 to 6.8 seconds a turn on one core (the high end on a busy machine; HJ and CO not timed with this program); a paid core taken as 1.5 to 2.5 times slower, $0.0513 an hour with half a GiB | about $2 to $5 |
| On the Mac itself, two processes, lid open, nothing else heavy | $0, about 12 to 20 hours |

Expected **$3 to $7**; ask for a cap of **$10**, storage included. For comparison: these 345 flops themselves cost $0.12 (UTG) to $0.22 (BTN) each by the ledger, about $53 together; the $0.08 to $0.11 of the plan is an average with cheaper pots in it. So turns add about a tenth.
Memory is small (under 100 MB a turn), so no machine is reserved for a worst case. Write to a Volume only once a flop, with the finished file: the storage of 27 December cost $51.62 because files were written over and over.

**First job, to check the estimate: $0.30 at most, expected $0.05.** Four flops that the prototype has: BTN 8c5s3h and Qc8c5c, UTG KsJh4c and 7s3h3d.
1. The files must be the same as the Mac's, or, if the processors round differently, no bet share more than 1 point off (a guess at what is fair, both being within 0.2%; look at the pattern if it fails).
2. Cost a turn from `modal billing summary`, not from our own clock. Go on if all turns come to under $8 by it. Above that: solve on the Mac.
3. One flop solved again from nothing with the library program, and its turns read out of that same solve (it holds all 49 cards, with three river sizes). If they are within the first row of the table above, a new library gets its turns nearly free. Not tried yet; a card behind a rare line may be too rough there.

**After it.** `node turns.mjs FOLDER` refuses files with cards missing, other bets, a gap over 0.2%, or another flop solution. Then `test/study/turns.test.mjs`. The page speaks of "so few flops" only up to 12 a pot.

## What new charts make outdated

If the charts at 2.5 bb change, **all of it**: the ranges on the flop change, so the 345 flops have to be solved again, and every turn starts from those. The prototype too. The report protects itself: a flop whose solution is another one than its turns were solved from is left out (`current()`), so it goes empty rather than wrong.
What stays: program, screen, tests, the list of lines (to be counted again), the cost per turn.

**So the run waits for the verdict on the charts** (job of 28 December, running). If they change: solve the flops of these pots first (about $53 as measured, for the same 345), then the turns in the same job. If they stay: this run can start at once.
