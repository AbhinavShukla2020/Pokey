# Turns and rivers of 3-bet pots where several sets of ranges agree

Plan, January 1, 2027. Written and committed before any turn or river of it was solved. Scripts: `threebet-turns/`.

## The question

`THREEBET-AGREE.md` opened the flops of pots that a blind 3-bet: a play has a grade only where five solutions with different starting ranges agree. Nothing after those flops has a grade.
Does the same rule hold on their turns and rivers, by the limits that other turns and rivers had to keep (`SIZE-LATE.md`, `RIVER-RIGHT.md`)?

## What was found out first, without solving

- **The solved flops hold what is needed.** A `.bin` has the two starting ranges and how every hand plays every decision of the flop. So the ranges that reach a turn follow for the app and for each voter and judge, by the app's own code.
- **The app's own solver does turns and rivers** (`tree.js` with the engine, here in node), and a river starts from the ranges its turn ends with. The flop program is not needed for that.
- **One trap.** The app's solver leaves out hands under 1% of the commonest one. All four voters together then hold only 50% (first player) and 70% (second player) of our range on the 40 turns of the first part (`cover.mjs`): at most about 60% of the plays could have a grade before anybody
  disagrees. So voters and judges keep every hand of ours with at least 0.1% (`lift()` in `solve.mjs`), as was done on the flop. That adds at most 3.5% to a range, and under 3% in 237 of 238 cases.
- On 2 to 4 of these 40 turns a source itself goes that way under 5% of the time. Then it has no vote, and there is no grade.

**Figures known when this was written:**

- Flops, 3-bet by a blind: 1.31% (`next`) and 0.91% (`gtopen`) of the grades turned, 0.07 and 0.10% large, 56% graded. In position 2.50% and 0.91% large by `gtopen`: failed.
- Turns of single raised pots against a finer solve: 0.56% false, 0.18% large. Rivers 0.95% and 0.23% with ranges from the finer turn; facing a bet alone 0.40% large, over the limit.
- Turns behind ranges 12.8% apart (another way of making them): 0.86% false at the 4% line on turns, 1.61% on rivers.
- The two figures of `cover.mjs` above. **Not known:** any turn or river with the ranges of a voter or judge, in any pot.

## Voters, judges and the rule

- **Voters**: the app's charts, `long`, `dec23`, `s102`, `s103`. **Judges**, with no say in the rule: `next` and `gtopen` (other ranges; `gtopen` for comparison only, never shipped), and `finer`: our ranges, about twice the bet sizes and a goal four times as close, as in `SIZE-LATE.md`.
  On rivers `finer` counts twice: with the ranges the app has (A) and with those out of the finer turn (B).
- All but `finer` are solved with the app's sizes to half its usual distance (turn 0.1% of the pot, river 0.005%), as hands that ship are.
- **The app's own grade comes first**, unchanged: turns wrong from 4%, rivers wrong from 12% and right only from 30% of the time, no river after a turn that the first player bet or anybody raised, nothing after an action under 5%. The voters can only take grades away.
- All bets are one play, and so are all raises. **Bet sizes get no mark** in these pots, whatever comes out.

A play that the app calls right or wrong keeps that grade if every other voter agrees. Three steps, from loose to strict; the favourite play always counts as played:

| Step | right: in every voter's solve | wrong: in every voter's solve |
|---|---|---|
| 1 (the rule of the flop) | made at least 15% of the time, or under 0.5% behind | under 15%, and at least 3% behind |
| 2 | made at least 15% | under 15%, at least 4% behind on turns, 6% on rivers |
| 3 | made at least 30% | under 30%, at least 6% behind on turns, 12% on rivers |

For "wrong" our own solve has to show the same loss. A voter who does not have the hand, or goes this way under 5% of the time, leaves the play without a grade.

## Spots

`test.json`, drawn once by `pick.mjs` with seed 20270101. Two ways through each flop by how often our solution goes there (each action at least 7%), two turn cards for each, one river for each turn; the way through the turn is picked by a number drawn now.

- **Choosing, 40 turns**: the 10 flops of 3-bets by a blind that judged the flop rule, hj-bb3 left out. All their solves are there. They are not fresh, since the pots were opened on them, so they may only choose the step.
- **Judging, 96 turns**: 24 other flops, 8 each of btn-bb3, btn-sb3 and co-bb3, drawn by their share of all flops. None is, in any suits or pot, one of the 24 that chose the flop rule (`used.json`) or the 24 that judged it.

## Limits

Three parts, each by itself: **turn**; **river with no bet to answer**; **river facing a bet** (`RIVER-RIGHT.md` asks that this pass alone).
A grade is *turned* when it is not true in the judge's solve; true is: the favourite, made at least 15%, or under 0.5% behind. *Large*: turned, and 2.5% or more apart. Every flop counts alike, in it every turn alike, in that decisions and hands by how often they come up.

| By each judge alone | Limit | To choose a step |
|---|---|---|
| turned, one standard error over flops added | 1.5% | 1.0% by the mean |
| large, by the mean | 0.3% | 0.2% |
| "wrong" that is false | 10% | 6.7% |
| plays with a grade | at least 40% | at least 40% |
| grades a judge cannot check | 10% | 10% |

Also: large by the mean of `next` and `gtopen` with one standard error added, at most 0.3%. Fewer than 16 flops with grades: no verdict.

**Choosing:** for each part the first step that keeps the right-hand column by every judge. None: that part is not judged and stays closed. The result is `rule.json`; it is committed before the 96 are solved, and `queue.py` refuses them without it.
**Judging:** once, by `judge.py`, when all 96 are done; before that it prints no figure. No second rule on these flops. If the turn does not pass, the river stays closed too. Groups (pots, ways) may be looked at afterwards and decide nothing.

## What follows

**If a part passes**, for btn-bb3, btn-sb3 and co-bb3 only, 100 bb deep:

- A turn or river is dealt and graded only if it was solved ahead with all five voters, each with every hand of ours kept (`lift()`), by the step in `rule.json`. The device never grades one it solved itself.
- Needed then: a packer beside `late-pack.mjs`, and verdicts stored with the street as `agree.js` does for flops. Today `ungraded: "later"` in `tree.js` closes these streets; only streets with verdicts may open.
- Size in the app: a stored turn takes about 28 kB and a river 37 (single raised pots), the verdicts a few kB more by estimate; a hand of the present pack costs about 23 kB in the hosted copy. So 300 hands are about 7 to 10 MB. **The hosted copy has about 2 MB of room**: something has to go first.

**If it fails**, it stays written here, and these pots end with the flop.
**Not covered by any result:** other 3-bet pots, 3-bets in position, 4-bet pots, bet sizes, other stacks, opponents far from the solution, an error that all sets of ranges share.

## Running it

From logs, nothing was run for this. Turns to 0.05% with the app's sizes took 10 s in the middle on two server cores, finer turns 50 (at most 348), finer rivers 3 to 4; all in single raised pots, whose trees are larger. 3-bet flops here at 5 threads: btn-bb3 108 s, btn-sb3 80, co-bb3 49.

| Part | Hours at 5 threads |
|---|---|
| 1. Choosing: 40 turns, 8 solves each | 1 to 1.5 |
| 2. Two judges on the 24 fresh flops | 1 |
| The four voters there, as far as the flop queue has not done them (it will need them anyway) | up to 2 |
| 3. Judging: 96 turns, 8 solves each | 2 to 3.5 |

D is `bot/data/deep-runs/threebet-agree-2026-12-31`, OUT a new folder beside it. The flop queue holds `D/queue/lock`; both use the same one, so it has to be stopped or finished first (`D/queue/start.sh` starts it again, and it goes on where it was).

    cd bot/eval/threebet-turns
    python3 queue.py choose --out OUT --flops D/solves --lock D/queue/lock      # 1
    python3 judge.py choose OUT                                                 # writes rule.json: commit it
    python3 D/queue/queue.py "$PWD/flops-list.json"                             # 2, into D/solves; skips what is there
    python3 queue.py judge --out OUT --flops D/solves --lock D/queue/lock       # 3
    python3 judge.py judge OUT

`check.mjs D/solves` and `check.py` try all of it with made-up turns. **The real solver has not been run with these scripts**: after the first turn look at `OUT/log.jsonl` for time and failures, not at results.

## Result, January 1, 2027: stays closed

*Later the same day: part of this was a fault of the scripts, and most grades on turns were lost because one voter had nothing to say. See `THREEBET-TURNS-2.md`.*

Stage 1 (choosing) ran on all 40 turns, 320 solves, none given up, in about ten minutes. No step met the limits for any part, so `rule.json` has nothing to judge, stage 2 and 3 are not run, and 3-bet pots end with the flop.

```
turn, step 1: does not
  turn   next    turned   2.17 +-0.37 large   0.28 +-0.08 false   0.42 graded  44.09 unseen   3.40  flops 10
  turn   gtopen  turned   1.90 +-0.25 large   0.21 +-0.05 false   0.46 graded  44.09 unseen   2.92  flops 10
  turn   finer   turned   0.18 +-0.05 large   0.02 +-0.01 false   0.09 graded  44.09 unseen   7.44  flops 10
turn, step 2: does not
  turn   next    turned   1.22 +-0.25 large   0.22 +-0.07 false   0.31 graded  36.90 unseen   3.64  flops 10
  turn   gtopen  turned   0.96 +-0.20 large   0.15 +-0.06 false   0.39 graded  36.90 unseen   3.14  flops 10
  turn   finer   turned   0.14 +-0.04 large   0.01 +-0.01 false   0.08 graded  36.90 unseen   8.01  flops 10
turn, step 3: does not
  turn   next    turned   0.78 +-0.19 large   0.11 +-0.05 false   0.06 graded  32.38 unseen   3.65  flops 10
  turn   gtopen  turned   0.81 +-0.18 large   0.10 +-0.04 false   0.08 graded  32.38 unseen   3.32  flops 10
  turn   finer   turned   0.08 +-0.03 large   0.00 +-0.00 false   0.00 graded  32.38 unseen   8.25  flops 10
open, step 1: does not
  open   next    turned   3.04 +-0.99 large   1.02 +-0.39 false   0.00 graded  28.08 unseen   3.40  flops 10
  open   gtopen  turned   3.46 +-0.50 large   0.91 +-0.34 false   2.91 graded  28.08 unseen   3.25  flops 10
  open   finerA  turned   0.15 +-0.09 large   0.00 +-0.00 false   0.00 graded  28.08 unseen   0.00  flops 10
  open   finerB  turned   0.46 +-0.16 large   0.08 +-0.07 false   0.00 graded  28.08 unseen   0.60  flops 10
open, step 2: does not
  open   next    turned   2.59 +-0.98 large   0.80 +-0.36 false   0.00 graded  24.29 unseen   3.14  flops 10
  open   gtopen  turned   1.99 +-0.36 large   0.55 +-0.18 false   0.60 graded  24.29 unseen   3.42  flops 10
  open   finerA  turned   0.07 +-0.06 large   0.00 +-0.00 false   0.00 graded  24.29 unseen   0.00  flops 10
  open   finerB  turned   0.30 +-0.15 large   0.02 +-0.01 false   0.00 graded  24.29 unseen   0.64  flops 10
open, step 3: does not
  open   next    turned   2.44 +-0.99 large   0.82 +-0.37 false   0.00 graded  22.85 unseen   3.22  flops 10
  open   gtopen  turned   1.45 +-0.22 large   0.41 +-0.17 false   0.41 graded  22.85 unseen   3.44  flops 10
  open   finerA  turned   0.02 +-0.02 large   0.00 +-0.00 false   0.00 graded  22.85 unseen   0.00  flops 10
  open   finerB  turned   0.30 +-0.15 large   0.02 +-0.01 false   0.00 graded  22.85 unseen   0.66  flops 10
facing, step 1: does not
  facing next    turned   3.35 +-0.84 large   0.94 +-0.42 false   1.01 graded  16.50 unseen   4.81  flops 10
  facing gtopen  turned   2.14 +-0.47 large   0.83 +-0.33 false   0.94 graded  16.50 unseen   4.84  flops 10
  facing finerA  turned   0.05 +-0.03 large   0.03 +-0.03 false   0.05 graded  16.50 unseen  22.50  flops 10
  facing finerB  turned   0.24 +-0.12 large   0.03 +-0.02 false   0.07 graded  16.50 unseen  15.23  flops 10
facing, step 2: does not
  facing next    turned   2.84 +-0.84 large   0.86 +-0.44 false   0.38 graded  14.47 unseen   4.60  flops 10
  facing gtopen  turned   1.05 +-0.26 large   0.27 +-0.11 false   0.10 graded  14.47 unseen   4.65  flops 10
  facing finerA  turned   0.05 +-0.03 large   0.03 +-0.03 false   0.04 graded  14.47 unseen  22.18  flops 10
  facing finerB  turned   0.21 +-0.09 large   0.02 +-0.02 false   0.07 graded  14.47 unseen  15.61  flops 10
facing, step 3: does not
  facing next    turned   2.41 +-0.88 large   0.49 +-0.33 false   0.00 graded  13.01 unseen   4.69  flops 10
  facing gtopen  turned   0.86 +-0.26 large   0.29 +-0.12 false   0.03 graded  13.01 unseen   4.80  flops 10
  facing finerA  turned   0.04 +-0.02 large   0.02 +-0.02 false   0.05 graded  13.01 unseen  22.01  flops 10
  facing finerB  turned   0.18 +-0.09 large   0.03 +-0.02 false   0.09 graded  13.01 unseen  15.31  flops 10
rule.json: {"turn": null, "open": null, "facing": null} (steps counted from 0; null: stays closed and is not judged)
```

- **Turn:** the first two steps turn too many grades against `next` or `gtopen`. The strictest step is right often enough (0.8% turned), but only 32% of the plays keep a grade, where 40% are asked for.
- **River:** worse in both respects. With no bet to answer 1.5 to 3.5% turned and 23 to 28% graded; facing a bet 13 to 17% graded.
- **It is the ranges, not the sums:** against our own finer solve hardly any grade turns (0.02 to 0.46%). Good sets of ranges before the flop differ, and that adds up from street to street. More solving does not help; better agreed ranges before the flop would.
