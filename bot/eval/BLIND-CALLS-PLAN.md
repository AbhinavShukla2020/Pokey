# One raise, the big blind calls: the flop test again, with sources that are really different

Plan, January 1, 2027. Written and committed before any flop of it was solved with other ranges. Scripts and flops: `blind-calls/`.

## Why

`pot-trust.md` let the flops of UTG, HJ and CO against the big blind in with "wrong only from 6%": 1.21% turned, 0.18% large. That is the mean of `dec23` (2.62 / 0.48), `long` (0.99 / 0.05) and `x` (0.04 / 0.00).
`x` is our own chart with the caller moved half a step: the same opener, and 87 to 93% of the big blind's hands. It cannot disagree. Without it: **1.80 / 0.27**, over the limit.
The button (10 flops, its usual 1.5% line) keeps its pass without it: `dec23` 1.18 ± 0.16 / 0.15 ± 0.06, `long` 0.97 ± 0.17 / 0.20 ± 0.08, each alone inside 1.5 / 0.3 with its error.

## Sources

How far the starting range is from ours, in % (`measured-hands/out/count.txt`), big blind / opener:

| | UTG | HJ | CO | BTN | Part |
|---|---|---|---|---|---|
| `dec23` | 32 / 16 | 27 / 15 | 26 / 16 | 22 / 12 | votes |
| `long` | 21 / 14 | 23 / 9 | 23 / 13 | 20 / 12 | votes |
| `s102` | 24 / 14 | 21 / 13 | 21 / 11 | 25 / 13 | votes |
| `s103` (short, 26 million deals) | 32 / 16 | 24 / 17 | 25 / 14 | 28 / 15 | votes |
| `next` (older code) | 22 / 13 | 22 / 11 | 23 / 12 | 23 / 12 | judge |
| `gtopen` (another program) | 25 / 14 | 25 / 11 | 23 / 14 | 25 / 12 | judge, for comparison only, never shipped |

`x`, as above: about 13 / 0, 11 / 0, 7 / 0 and 8 / 0 (`pot-trust/sources.txt`). Not used. Among themselves the six are as far apart as from us (21 to 30%), so none is a copy of another. The five of our own share the same groups of hands after the flop; only `gtopen` does not.
Hands of ours that a source lacks stay in at 0.2% of a full hand. The engine drops 0.1% of the commonest and less, so they are really there.

## Two readings, both judged once, from the same solves, each pot by itself

**1, as it is.** Today's grades (6% line for UTG, HJ, CO; the usual one for BTN) against every source. *Passes* if the mean of our five trainings and `gtopen` alone both keep the limits.
**2, by agreement.** The rule of `THREEBET-AGREE.md`, unchanged: *right* if the app says so and in each of the four voters' solves it is the favourite, made at least 15% of the time, or under 0.5% behind. *Wrong* if the app says so, it loses at least 3%, and every voter has it under 15% and at least 3% behind. A voter without the hand: no grade. *Passes* if `next` alone, `gtopen` alone and the mean of the two keep the limits.

| | Limit |
|---|---|
| turned | 1.5%; with one standard error over flops where sources are averaged |
| large (2.5% of the pot or more) | 0.3%; the same |
| "wrong" that is false | 10% |
| plays graded | at least 40% |

What follows, for that pot and the kinds of flops tested, nothing else:

| 1 | 2 | |
|---|---|---|
| passes | | comes back as it was |
| fails | passes | comes back by agreement: only flops solved with all four voters. The 12 of the test are such flops, which is the number a drill needs (`AGREED`). Every further flop costs four solves |
| fails | fails | stays out |

**Bet sizes**, from the same solves, rule of `SIZE-FLOP.md` (fine: a quarter of the hand's bets; wrong: too big, under 15% and 3% behind), same two readings. Each of the two marks by itself: turned 1.5%, large 0.3%, with the error as above. "Wrong" needs 30 marks on 8 flops, else it is not tested. By agreement: every voter bears the mark out. The pass of today's "fine" (1.16%) was a mean with `x` in it too; `dec23` alone had 2.14. So it has no clean pass in any of the four pots.

**Known beforehand.** `dec23` and `long` on the 12 old flops, so reading 1 is more likely to fail than to pass. Nothing of `s102`, `s103`, `next`, `gtopen` on any flop of these pots. Reading 2 kept 56 to 58% graded in the pots it passed.

## Flops

12 a pot, `blind-calls/test.json`, drawn once by their share of all flops (`pick.mjs`, seed 20270107) from the stored ones, without the 107 that were used in `pot-trust`, `SIZE-FLOP`, `SIZE-RIVER`, GTOpen's check or `RANGES-3BB-EXACT`, whatever their suits.

**Enough?** In `six.txt` one source differed from flop to flop by about 0.75 points (`dec23`) and 0.43 (`long`); large 0.46 and 0.07.

| flops | error, one source like `dec23` | one like `long` | large, like `dec23` |
|---|---|---|---|
| 8 | 0.27 | 0.15 | 0.16 |
| **12** | **0.22** | 0.12 | 0.13 |
| 16 | 0.19 | 0.11 | 0.12 |

The mean of five lies nearer to the second. So with 12 a true share under about 1.3% passes and one over 1.8% fails; between them it is luck, and a miss by little is a miss. In the 3-bet pots agreement had an error of 0.13 on 10 flops.

**One early look**, after the first 6 flops of a pot (`judge.py --look`): it can only end a reading, never pass it. Ended: more than two standard errors over a limit, or under 30% graded. If both readings are ended the other 6 are not solved.

## Memory: what this Mac can hold

The solves are those of the library: three bet sizes and a raise on every street, 16-bit tables, to 0.2% of the pot (the stored ones 0.1%), by the program of the 3-bet queue. `pot-trust` solved on Modal, in containers made for it. Nothing of these four pots was ever solved on this Mac.
Counted by the program for the real ranges of each source (Kd7h6s, nothing solved), and what flops with two suits or a pair really hold, by the library's own records (0.62 of it; one suit 0.30):

| GB | three suits, no pair | two suits, or a pair | one suit |
|---|---|---|---|
| UTG | 9.3 to 11.1 | **5.8 to 6.9** | 2.8 to 3.3 |
| HJ | 11.2 to 13.0 | **6.9 to 8.1** | 3.4 to 3.9 |
| CO | 13.8 to 16.3 | 8.6 to 10.1 | 4.1 to 4.9 |
| BTN | 18.8 to 21.9 | 11.7 to 13.6 | 5.6 to 6.6 |

(Lowest and highest of the six sources.) Of 16 GB about 7 are free when the user's programs and other helpers stand still; today 11 of 12 GB of swap were in use.

- **First HJ, then UTG** (order changed on January 1, before any solve: without `x` HJ stands at about 1.5% in `six.txt`, which is open, UTG at about 2.3%, where only agreement can help), without flops of three suits and no pair. Those are 32% of all flops. They are in no result, so **they stay out whatever comes**. For a reading about the pot as a whole they would have to be solved on a bigger machine; 12 are drawn and named for that (`rainbow`).
- **CO and BTN: not on this Mac.** CO needs 9 to 10 GB with nothing else running; I do not plan on that.
- **Smaller forms, and why not:** fewer bet sizes lean by 0.1 to 0.6 bb for whole families of hands (`RANGES-3BB-EXACT.md`), which is more than the grades can bear. One suit only is 5% of flops. The device's own flop solver fits, but it never passed for grades: with it a miss would show something, a pass nothing. For BTN, whose grades stay on, that is the one honest thing to do here: a search for a fault, with our own ranges as a control, no verdict "passes".

## Hours

**Not measured.** One solve (UTG 7h6h3h, a flop used before, `dec23`, one thread) was stopped after 16 minutes: on the crowded Mac it had got 6 minutes of processor and was being swapped out. It held 3.0 GB, as the table says for one suit.
A guess, from the 3-bet flops (3 to 4 GB in 32 bits, 500 to 720 s of processor) by the size of the tables: HJ 10 to 15 hours for its 72 solves with 5 threads on a quiet Mac, UTG 7 to 12. The first three solves of the queue will say; they are in its log. Nothing else of that size may run beside it.

## Running it

RUN is a new folder in `bot/data/deep-runs`, laid out as in `FOURBET-AGREE.md`: `ranges.json` is that of `late-ranges-2027-01-01`, `queue/` has `queue.py` and `list.json` of `blind-calls`, `library` and `preflop.bin` of the 3-bet queue. The list does a flop with all its six sources, then the next; HJ first.

    python3 RUN/queue/queue.py RUN/queue/list.json --stored FLOPS --lock LOCK --threads 5 --max-gb 14 --check
    python3 RUN/queue/queue.py RUN/queue/list.json --stored FLOPS --lock LOCK --threads 5 --max-gb 14
    python3 bot/eval/fourbet-agree/rows.py RUN/solves FLOPS RUN/rows
    python3 bot/eval/blind-calls/judge.py RUN/rows --look        # once, after 6 flops
    python3 bot/eval/blind-calls/judge.py RUN/rows --sizes RUN/sizes

`--max-gb` is held against the count for all boards (left column), not against what is really held, so it has to be 14. This `queue.py` differs from that of `fourbet-agree` in two things: 16-bit tables always (the other one would take 32 bits and twice the memory), and 240 minutes a flop.

**Checked without solving:** `judge.py` gives the published result of `FOURBET-AGREE.md` to the last digit from its rows (reading 2).

## Not covered by any outcome

Turns and rivers (`LATE-RANGES.md`), flops of three suits without a pair, other raises than 2.5 bb, opponents far from the solution, an error that all sources share.
