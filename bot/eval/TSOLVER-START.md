# CO against the button's 3-bet, started from TSolver's ranges

Plan, January 1, 2027. Written and committed before any flop of it was solved. **Not started**; the coordinator starts it. Scripts, flops: `tsolver-start/`.

## Why

3-bets made in position have no grades: `THREEBET-AGREE.md` failed them (turned 2.04 + 0.31 of 1.5, large 0.56 + 0.16 of 0.3). `TSOLVER-PRE.md`, part 3, makes it likely that our button 3-bets too little. So the same test once more with another middle: the solve that is graded starts from TSolver's ranges, and our own trainings only vote.

## The test: rule and limits of `THREEBET-AGREE.md`, unchanged

| | |
|---|---|
| **Pot** | `co-btn3`: CO 2.5 bb, BTN 3-bets to 7.5, CO calls. Pot 16.5, 92.5 behind, our rake, our bets (three sizes and a raise on every street) |
| **Graded solve** | TSolver's ranges for this spot, set with rake, to 0.1% of the pot |
| **Voters** | `ours` (the app's charts), `long`, `dec23`, `s102`. To 0.2% |
| **Judges** | `gtopen`, **the only one from outside**, and `next`, which shares our groups of hands. To 0.2% |
| **Flops** | twelve new ones, `test.json`: Kc6d4h Tc7d4c Kc8d7c JhJdJc Qc7d5c AcJd9h Kc7c3d Kc4c3c JcTd2d Kc9c6d TdTc7c Kc4d4c |
| **Solves** | 84 |

- **Right**: the graded solve's mark says so, and with every voter it is the favourite, made at least 15% of the time, or under 0.5% of the pot behind. **Wrong**: the mark says so, it loses at least 3%, and with every voter it is made under 15% and is at least 3% behind. Otherwise, or where a voter lacks the hand, no grade.
- **Passes** if each judge by itself has at most 1.5% turned, 0.3% large, 10% of "wrong" false and at least 40% graded, and the mean of both with one standard error keeps the first two.
- **Five sources have a say, as before.** `s103` is left out to make room for TSolver: one voter more would be another rule. It was left out before any solve, and not for a result.
- `long` and `s102` are those of the 3-bet test (187 and 84 million deals); their ranges are kept, their charts are not.
- Ranges are treated as before: what a source plays under 6% of the time is out; a hand that the graded solve has and another source lacks is there at 0.2%.
- **Flops**: drawn by how often they are dealt (`pick.mjs`, seed 20270112), without the 157 that the app has stored for this pot, and without the 36 that the fit of ranges keeps for itself.
- **One try.** If it fails the pot stays closed, and no second rule, start or set of voters is tried on these flops. All 84 have to be there, and `judge.py` is run once. No early look at results.

**From here on TSolver is no judge of this pot.** A pass is never to be told as "TSolver agrees". Elsewhere it stays a judge.

## Seen before this was written

How far the starting ranges are from TSolver's (`ranges.py`), combos and share in common:

| | CO calls the 3-bet | BTN 3-bets |
|---|---|---|
| TSolver, graded | 74 | 152 |
| `ours` | 76, 65% | 110, 61% |
| `long` | 78, 69% | 130, 72% |
| `s102` | 75, 69% | 112, 63% |
| `dec23` | 42, 48% | 164, 77% |
| `next` | 65, 66% | 137, 79% |
| `gtopen` | **14, 18%** | 178, 71% |

- **I expect a fail rather than a pass.** The button's range moves nearer to GTOpen's, but the caller's does not: GTOpen's CO hardly calls at all. That was so with our start too, and GTOpen was the judge that failed the kind (2.50% turned). Nothing is changed for it. `TSOLVER-PRE.md` named only the 71% when it called the pot worth a try.
- The three flops of this pot in the old test, with our start: known, and part of why it is closed.
- TSolver's 3-bet is to 8.5 and its rake is capped at 0.6 bb. Its ranges are put into our pot all the same. The button is a seat where TSolver offers fold, call and raise, so the 3-bets are a choice there.

## Running it

RUN is `bot/data/deep-runs/call-sources-2027-01-01/tsolver-start`. It is laid out and checked: `queue.py --check` says "84 rows, 84 can be solved, no faults". **`RUN/queue/PAUSE` holds it until the coordinator removes that file.** LOCK is the lock of the 3-bet queue, so the two never run together; the BTN solves have no part in that lock, so they must not run beside it.

    python3 RUN/queue/queue.py RUN/queue/list.json --stored trainer/web/data/flops --lock LOCK
    python3 RUN/code/bot/eval/fourbet-agree/rows.py RUN/solves trainer/web/data/flops RUN/rows
    python3 RUN/code/bot/eval/fourbet-agree/judge.py RUN/rows --voters ours,long,dec23,s102 --judges next,gtopen

- **RUN/code is the app's code of b5c9f9bd**, the commit of the 3-bet test, with that test's reader. Today's `grade()` gives this pot no mark at all, since the pot is closed, and the count would be empty. Checked: on the ten flops of the old test it gives the published figures to the last digit (1.57 / 0.20, 2.50 / 0.91, graded 58%).
- In the files the graded solve is called `app`, because the programs look for that name. It is TSolver's. Our charts are `ours`.
- `judge.py` also prints lines "stored" and "new"; they mean nothing here.
- **Time**: about 1.5 hours with 5 threads on a quiet Mac. 59 s is the middle of 18 solves of this pot to 0.2%; the twelve to 0.1% take longer. About 3 GB each.

## If it passes

Only this pot, only flop decisions, and only flops solved with TSolver's ranges and all four voters. None of the 157 stored flops is such a flop: they would be solved again (785 solves, about 13 hours). The twelve of the test are the least that a drill needs.
Of the other pots with a 3-bet in position, only HJ and UTG against the **button** could follow, each with its own test. HJ and CO have no call to choose in TSolver (`TSOLVER-PRE.md`, correction), so their 3-bets are no start.

## Not covered by any outcome

Turns and rivers, bet sizes, other raises, opponents far from the solution, an error that all sources share.
