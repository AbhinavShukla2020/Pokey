# Grading 4-bet pots where several sets of ranges agree

## The plan, written down before any flop of these pots was solved with other ranges (January 1, 2027)

The same test that let in 3-bets by a blind (`THREEBET-AGREE.md`), for the two 4-bet pots of the app. **Not run yet.** Since January 1, 2:35, every source has its ranges (below).

**What is stored**

| Name | What it is | Stored | Of use here |
|---|---|---|---|
| `btn-bb4` | BTN opens to 2.5 bb, BB 3-bets to 10, BTN 4-bets to 22, BB calls. Pot 44.5, 78 behind | 7 | 6; Kd8c5h was solved with other bets (no raises, smaller sizes) |
| `co-btn4` | CO opens to 2.5 bb, BTN 3-bets to 7.5, CO 4-bets to 18, BTN calls. Pot 37.5, 82 behind | 6 | 6 |
| `btn-bb34`, `co-bb34`, `co-btn34`, `hj-co34`, `utg-btn34` | **no 4-bet pots**: a 3-bet pot after an open to 4.2 bb | 60 | none, and the pass of the 3-bet pots does not cover them either |

13 flops, 12 of use, 6 a pot: too few for a verdict. No other 4-bet pot has a stored flop.

**Two kinds, each one pot**: the 4-bettor in position (`btn-bb4`), and the 4-bettor first to act (`co-btn4`). A pass is for that one pot with these sizes, not for 4-bet pots in general.

**Flops.** Twelve a pot, the same for both: the first twelve of the set that stands for all 1,755 flops (`trainer/library.json`, chosen on December 23 from the cards alone). The first six are the stored ones. The next six are solved new, with the app's ranges, to 0.1%
like stored ones: 9d8h6h, Qs7h4h, Kh9s9c, Qc8c5c, AcQd2d, 7s3h3d. So nothing is drawn or picked. Stored and new flops are also shown apart, without a verdict. List: `fourbet-agree/test.json`.

**The rule**, unchanged. Voters: the app's charts, `long`, `dec23`, `s102`, `s103`. A play is *right* if the app's grade says so and in every other voter's solve it is the favourite, made at least 15% of the time, or under 0.5% of the pot behind.
It is *wrong* if the app says so, it loses at least 3% of the pot there, and in every other voter's solve it is not played (under 15%) and at least 3% behind. Else, or where a voter does not have the hand: no grade.

**The judges, with no say in the rule:** `next`, and `gtopen` (for this comparison only, never shipped).

**Limits**, unchanged, for each pot and each judge by itself: at most 1.5% of the grades turned, at most 0.3% turned at 2.5% of the pot or more, at most 10% of "wrong" false, at least 40% of the plays graded.
*Passes*: met by both judges, and the first two by the mean of the judges plus one standard error over flops too. Otherwise the pot stays closed. No second rule is tried on these flops. No verdict with fewer than twelve flops, without one of the voters, or without `gtopen`.

**Seen by now**
- How far the ranges are apart (`pot-trust/sources.txt`, December 27). Combos of the first player / the second, and the share in common with the app's:

| *the old charts* | app | long | dec23 | s102 | s103 | next |
|---|---|---|---|---|---|---|
| `btn-bb4` | 25 / 64 | 33 / 66 (53 / 71%) | 42 / 80 (34 / 52%) | 30 / 64 (53 / 65%) | 25 / 66 (59 / 64%) | 29 / 64 (55 / 69%) |
| `co-btn4` | 64 / 44 | 70 / 49 (71 / 51%) | 89 / 75 (57 / 36%) | 69 / 43 (70 / 64%) | 75 / 47 (62 / 54%) | 80 / 60 (62 / 47%) |

  That is less in common than in most 3-bet pots. A fail, or too few grades, is quite possible.
- What the app's own line would grade on the six stored flops, before anybody else votes: 71% of the plays in `btn-bb4` (61 to 86), 77% in `co-btn4` (64 to 86). Agreement can only lower that.
- On 3-bet pots `dec23` was furthest from the others, and the 3-bet in position failed. Neither changes anything here: `dec23` votes, and no limit is moved.

## Where the ranges come from

| Source | 4-bet ranges | State |
|---|---|---|
| app, `dec23`, `next` | the charts on disk | done |
| `long`, `s102`, `s103` | **the old ones are gone**: the charts lay in a temporary folder that was emptied at midnight on January 1, and the ranges kept from the 3-bet test end before the 4-bet | trained anew, below |
| `gtopen` | read on January 1, before any flop was solved | done: `gtopen-ask.mjs` and `gtopen.py`; the saved solution of the 3-bet test, nothing solved anew |

**Decided on January 1, 2027, before any of them was trained and before any flop was solved:** `long`, `s102` and `s103` are trained again, since the old charts were deleted. In this test these names mean **new trainings of the same kind, not the charts of the 3-bet test**.

**How they are trained**: program of 91bc2f6 (`pokey-bot train --minutes N --seed S --out FILE`, threads by a one-line change), card groups `bot/data/cache/buckets-v1.bin`, 2 threads, by `fourbet-agree/train.py`, one after the other.
`long`: seed 101, `--minutes 34`, ended at the first save (every 40 rounds) with at least 187 million deals, and where that is not reached, at its 34 minutes. `s102` and `s103`: seeds 102 and 103, 24 minutes each, however many deals that gives (84 and 164 million the first time).
It is held while the Mac is hot or short of memory; its clock runs on, so a long hold makes a shorter training, which is then said. Threads make each run a little different in any case. **The first run of each seed counts, whatever its ranges look like**; none is done again or swapped for its ranges or results.
Beside them it is printed how much they have in common with the old ones in the 3-bet pots. The charts are in `bot/data/deep-runs/fourbet-agree-2027-01-01/charts/`.

**What came out** (January 1, 2:35, before any flop was solved):

| | Deals, old | Deals, new | Held | In common with the old one, 3-bet pots | with the app's, 3-bet pots (old) | `btn-bb4` | `co-btn4` |
|---|---|---|---|---|---|---|---|
| `long` | 187 million | 102 million, at its 34 minutes | 1 minute | 69% | 67% (65) | 34 / 65 (45 / 63%) | 68 / 51 (69 / 63%) |
| `s102` | 84 | 75 | 6 seconds | 66% | 66% (66) | 27 / 68 (56 / 69%) | 70 / 44 (69 / 60%) |
| `s103` | 164 | **26** | **3 minutes in many short holds, then one of 20 from its 20th minute on, after which it ended; memory was short, and it ran slowly besides** | 57% | 59% (64) | 34 / 63 (37 / 68%) | 54 / 29 (54 / 39%) |

The old ones had 67% in common with each other, the new ones 61%. **`s103` is a much shorter training than it was meant to be.** By the rule above it stays: its ranges were seen before anybody could decide otherwise. A rough voter mostly takes grades away, so it makes "at least 40% graded" harder to meet.
If the test fails on that limit alone, that says little about these pots.

**`gtopen`**: a copy of its server in a folder of ours, on this Mac alone, cut off from the network, SHARE SOLVES off. Its opens and 3-bets on the 14 spots that the 3-bet test read too are the same to the last digit.
**Seen with it, and nothing was changed because of it:** `btn-bb4` 56 / 70 combos (28 / 64% in common with the app's), `co-btn4` 97 / 93 (53 / 35%). It is the furthest from the app. In `btn-bb4` the app's big blind calls the 4-bet with no pair at all (AQo, J9s, ATs, KQs, AQs, QTs, 86s ..), that of GTOpen with TT, 99, 66, JJ and 88 too.
So the app's own range for that call looks trained too little, and it is the range which the stored flops were solved with.

## How it is run

In a folder of its own, `RUN`: `ranges.json` with all seven sources (the copy here leaves `gtopen` out), and in `queue/` the files `queue.py` and `list.json` with `library` and `preflop.bin` of the 3-bet queue.

    python3 bot/eval/fourbet-agree/pick.py FLOPS RUN/queue/list.json > test.json          # the same as the one here
    ranges lines.json CHART .. > DUMP; python3 ranges.py DUMP,.. RUN/ranges.json app=CHART long=CHART ..   # `ranges`: trainer/engine/examples
    python3 RUN/queue/queue.py RUN/queue/list.json --stored FLOPS --lock LOCK --check     # solves nothing; has to say "no faults" and "no ranges yet: none"
    python3 RUN/queue/queue.py RUN/queue/list.json --stored FLOPS --lock LOCK
    python3 rows.py RUN/solves FLOPS ROWS; python3 judge.py ROWS

FLOPS: `trainer/web/data/flops`. LOCK: the lock of the 3-bet queue, so that the two never run together. `judge.py` is run once, when all 156 solves are there.

**Time**: 156 solves (12 by the app's ranges, 144 by the six sources), **half an hour to an hour** at 5 threads. Basis: the twelve stored ones took 11 s (`btn-bb4`) and 29 s (`co-btn4`) each to 0.1%, by their own heads. 184 solves of the 3-bet queue to 0.2% took 0.3 to 0.4 of the time in
the heads of the same flops. Other sources hold up to 1.7 times the hands.

## Checked without solving
- `ranges.py`: the app's ranges are, hand by hand, those in all 13 stored flops. Sizes and overlaps of `dec23` and `next` are those of December 27. The same program gives for the twelve 3-bet pots exactly the ranges of these three sources in use there.
- `judge.py`, told to sort by the kinds of the 3-bet test, gives that test's published result to the last digit from its rows.
- `queue.py`, with a stand-in for the solver: new flops first, then their sources; a wrong tree is refused, and after two failures the flop is given up with its sources. It does not start while the 3-bet queue runs.

## If a pot passes
Only its flops with all five voters are dealt, only flop decisions are graded, by this rule. The six new flops have to be stored in the app. `trainer/agree.mjs` takes only names that end in 3 today, and `trust.js` has no such gate for the drill on 4-bet pots: both need a change then, and not before.
Other 4-bet pots (BTN against SB, CO against the blinds, and so on) would each need twelve new flops and a test of their own.

## Result, January 1, 2027

156 of 156 solves done, none given up. `judge.py` was run once.

```
kind     judge  turned large false graded unseen
btn-bb4  next      1.11   0.63   0.63  47.67   0.04 12 flops
  stored           1.50   1.24   1.18  46.29   0.00 6 flops, no verdict
  new              0.72   0.02   0.08  49.05   0.07 6 flops, no verdict
btn-bb4  gtopen    2.51   0.73   1.87  47.67   0.42 12 flops
  stored           2.11   0.35   2.01  46.29   0.00 6 flops, no verdict
  new              2.90   1.12   1.72  49.05   0.84 6 flops, no verdict
  both judges, turned: 1.81 +-0.54, limit 1.5
  both judges, large: 0.68 +-0.29, limit 0.3
  btn-bb4: FAILS
co-btn4  next      1.26   0.21   0.56  58.35   0.29 12 flops
  stored           1.19   0.32   0.82  59.80   0.54 6 flops, no verdict
  new              1.33   0.09   0.29  56.91   0.03 6 flops, no verdict
co-btn4  gtopen    1.21   0.08   0.17  58.35   0.08 12 flops
  stored           1.36   0.07   0.07  59.80   0.06 6 flops, no verdict
  new              1.05   0.09   0.27  56.91   0.10 6 flops, no verdict
  both judges, turned: 1.23 +-0.18, limit 1.5
  both judges, large: 0.14 +-0.05, limit 0.3
  co-btn4: PASSES
```

- **`co-btn4` passes**: the cutoff opens to 2.5 bb, the button 3-bets, the cutoff 4-bets and is called. Turned 1.26% and 1.21%, mean 1.23 + 0.18 (limit 1.5); large 0.14 + 0.05 (limit 0.3); 58% of the plays graded. Its flops may be dealt, by the rule above and no other.
- **`btn-bb4` fails**: 2.51% turned against `gtopen`, large 0.63% and 0.73%. It stays closed. No second rule is tried on these flops.
- A narrow pass: 1.41% with the margin, where the limit is 1.5%.

## In the app, January 1, 2027

48 flops of `co-btn4` have grades (6 stored before, 6 new ones of the test, 36 solved after it, each by all five sources). Only those with the test behind them are judged: the other 36 follow the same rule but no outside judge has read them.

    node bot/eval/fourbet-agree/store.mjs RUN/solves OUT co-btn4; node trainer/add-flops.mjs OUT co-btn4; node trainer/agree.mjs RUN/solves --pots co-btn4 --keep yes
