# What is proven about the grades, and what is not

The one place to look. State of January 1, 2027: r107 at ba079aa5, where turns, rivers, limpers, callers, short stacks, the seven kinds of `PREFLOP-ALONE.md` and the flops after a raise by UTG, HJ and CO have no grade any more. What was decided since, and may not be built yet, is marked **tonight**.
Read from the documents; figures marked * were counted or checked in the result files too. Nothing was solved for this. **Whoever tests something or switches a grade changes its row here.**

Five questions for each kind of grade:
1. **Exact**: is the solve close, or held against a finer one?
2. **Ranges**: held against other starting ranges that are *really* different? Limits: 1.5% of the grades turned, 0.3% turned at 2.5% of the pot or more, each with one standard error; 10% of "wrong" false. `x` of pot-trust does not count: it is mostly our own chart.
3. **Enough**: at least 40% of the plays graded.
4. **GTOpen**: held against the other program? With *our* ranges that tests the solver only; with *its* ranges it is a source for 2.
5. **0.1%**: did the test that let it pass lose hands that the engine drops under 0.1% of the commonest (`deal_hands`, `bot/src/solver.rs`)?

## What has a grade today

| Grade | Share of questions | 1 Exact | 2 Ranges | 3 Enough | 4 GTOpen | 5 The 0.1% |
|---|---|---|---|---|---|---|
| **Flops, BTN against BB**, one raise | 35 to 40% now, more once the other openers are out | passed: to 0.1% of the pot, full bets | **narrowly passed, on two sources only**: `dec23` 1.18 ± 0.16 / 0.15 ± 0.06, `long` 0.97 ± 0.17 / 0.20 ± 0.08 (10 flops). Left to the limits with the error: 0.16 and 0.02. `s102`, `s103`, `next`, GTOpen's ranges: **never** | 74% | our ranges: 6 flops, 0.34%, none large. Its ranges: never | no: missing hands kept at 0.2% |
| its bet size "fine" | with those | passed: 8 flops with four sizes, 0.00 | **a bound only**: at most 0.84 ± 0.23 / 0.00, 5 flops, two sources, worked out afterwards (`SIZE-FLOP.md`)*. A test is owed | 45% of sizes | never | no |
| its bet size "wrong" | **tonight: off** | passed, 0.00 | not tested: two flops have such a mark | 2.5% | never | no |
| **BB against one raise**, 2.5 bb | about 16%, all sizes | 24 flops to 0.5%, small bet menu | **kept, not passed**: failed against the charts of six sources, all four openers; that count is harsh where two plays are right. Another raiser turns no solved value, by equity: no fault found (`ONE-RAISE-SOURCES.md`)*. TSolver's charts contradict 27 plays in both its sets, 24 of them folds that its small rake can explain; 63s and A6o against BTN, ATo against UTG and 43s against HJ went for it (`TSOLVER-PRE.md`). **Tonight** 37 disputed marks go, and every "right" that our own value speaks against | 73 to 83% | charts: turns 0 to 0.5% of our "wrong"; large misses over the limit against BTN (0.71) | no (0.15% kept) |
| the same, 2 and 3 bb | with those: 2.5 bb comes as often as the two together | the same; the calls settled | **cannot be shown**: the second raiser was our own chart, an eighth wider or tighter | 79 to 93% of fold and call* | no such size | no |
| **First in**, UTG to BTN | about 15% | 24 flops, small bet menu | **kept, not passed**: failed by the same harsh count, all four seats; worked out with other players behind for CO, HJ, UTG by how often they fold, call and 3-bet: **a fault at all three** (GTOpen turns 10 to 12%), though that count overstates it (`CALL-SOURCES.md`). **Every hand that one of the six sources turns is out since January 1**: 75 at UTG, 39 at HJ, 37 at CO. That the rest agrees with them is no pass, since they chose it. BTN: script ready, waits for its solves. TSolver, a seventh source that chose nothing: with rake it contradicts none of these three seats' clear marks by what it does; by value it turns 0.3, 1.9 and 4.8%, which overstates it (`TSOLVER-PRE.md`). Three hands at CO and 53s at BTN went for it; twelve it turns stay by an exception, not by the rule. 21 disputed marks went before | 86 to 96% | charts: UTG inside; HJ, CO, BTN over on large (0.55, 0.93, 0.38), hands with two right plays left out | no |
| First in and BB against one raise **at three to five seats**, first in **from the extra seats at seven and eight** | none: **off** | no solve of their own | **small tables: the marks of six seats, no better founded** (HJ and CO first in not decidable, BTN and the big blind fail by our own trainings). **Extra seats: today's chart fails** (opens 17.5%, two other sources 12 to 15). Only a list of rags and big pairs passes (`TSOLVER-TABLES.md`) | 67 to 94% | small tables: as at six | no |
| **BTN against a blind's 3-bet** | 1%, **tonight: off** | stored flops to 0.1%, 174 and 180 | **failed**: BTN v BB 2 of 43 values turned on shared flops (4.7%), BTN v SB 0 of 36 (`VS-THREEBET-SETS.md`); against charts both fail every way of counting* | 60% | charts: 5.0 and 5.4% turned | no |
| **Flops of 3-bets by a blind** (BTN-BB, BTN-SB, CO-BB dealt) | 1 to 4% | passed: to 0.1%, the other solves to 0.2% | **passed together**: 1.11 + 0.13 / 0.08 + 0.04 on 10 flops. **Not pot by pot**, two flops each: CO-BB has 2.05 with `next`, CO-SB (not dealt) 1.66 with GTOpen* | 56% | its ranges: 0.91 / 0.10. Ours: 0 to 0.35% | no |
| **Flops of CO against BTN, 4-bet** | under 1% | passed | **narrowly**: 1.23 + 0.18 = 1.41 of 1.5; large 0.14 + 0.05*. 12 flops; the other 36 dealt ones were read by no judge. `s103`, a voter, is a short training | 58% | its ranges: 1.21 / 0.08. Ours: one flop | no |
| Bet sizes in 3-bet and 4-bet pots | | | none is given* | | | |

Share of questions: 400 dealt by Endless to a new player*, so an estimate; about two points up or down for the small ones, five for the large.
The one test known to have been touched by question 5 is the first one of `THREEBET-TURNS`, and two hands of 128 in `HARDER`. For rivers after a finer turn (`SIZE-LATE`, `RIVER-RIGHT`) it is not settled; those grades are off. To look at again before they return.

**A fault across the grades before the flop, repaired January 1**: a play the chart makes 15% of the time was called right without asking the measured value. 184 plays lose that "right" (`CALL-SOURCES.md`). None was in a hand that Practice asked.

## What hangs on those grades

| | What it rests on | Tested with other ranges? |
|---|---|---|
| "Same hand, other flop", "Same hand, bigger bet" | two flop grades at once; the second in BTN pots only | no test of its own. If one grade is wrong 1% of the time, a pair is wrong up to 2% |
| "Which is the better call", three hands, "better open" (some 5% of questions) | solved values, 1.4 times the error | **never**. At 2.5 bb another raiser is stood in for by the moves at 2 and 3 bb. The rule was changed after a first count (`WHICH-HAND.md`). Some parts come from facing a 3-bet, which has failed: **they should go with it** |
| Day's challenge, challenges, today's session | the drills above | as those. Stored days had turns and rivers; replaced from January 3 |
| "Play the hand out" | the flop grade, then nothing | turns and rivers have no grade |
| Whole ranges on a flop | the stored solution, by value given up | only as the BTN flops |
| Flops solved on the device | no grade (`DEVICE`, `SHOW_HERE` off) | never passed question 1 |
| Turns and rivers after an own flop | the same kind of solve as all turns and rivers | failed; off |

## What the explanations claim

| | Held against | Other ranges |
|---|---|---|
| Why a play is right: the parts of its gain | the solution itself, 99% within 0.11% of the pot on rivers; every sentence against the parts (`trainer/WHY-EXACT.md`) | **never**: it explains *our* solution |
| Why a bet on the flop is right | stored flops do not hold it; a sample only | never |
| Patterns of flops and their reasons (Study) | other stored flops of the same pots | never |
| "Turn cards", "River cards" | worked out a second time; one card can be 10 points off, averages 1 to 3 | never; the turn document says so. Turns failed as grades with other ranges, so these are tendencies |
| Rules of the turn and river lessons (`late-rules.json`) | our own solves | never. Lessons are paused |
| Advice for low stakes | two made-up players, 862 spots, most rules right in over 90% | never. **Not measured at all**: before the flop, with several players, "fold to a reraiser" and "call a reraiser" in 3-bet pots |

These give no score. But a reason is told as a fact, and it is no surer than the grade it goes with.

## Does a pass hang on a source that is not independent?

- **`x`** was in two passes: flops after a raise by UTG, HJ, CO (without it about 1.8 / 0.27: fails, off) and bet sizes on flops (without it "fine" 1.71: fails; BTN alone holds, as a bound). BTN's flops pass without it. 3-bet and 4-bet pots never had it.
- **The raiser an eighth wider or tighter** is the same mistake once more: in `BB-SIZES.md`, in `WHICH-HAND.md`, and until today in `VS-THREEBET.md`.
- **`long`, `s102`, `s103`** are one program with other seeds; with `dec23` and `next` they share our groups of hands. They show what is chance, not what all of us get wrong. Only GTOpen's ranges do that, and only 3-bet and 4-bet flops were judged with them.

## The gaps, by harm

How often it is dealt times what the error might be.

| | Gap | Dealt | Possible error |
|---|---|---|---|
| 1 | BTN flops: never with GTOpen's ranges or the three other trainings; sizes on a bound | 35 to 40% and rising | passes by 0.02 on large misses. In 3-bet pots today's plain grades turned 2 to 7% with six sources |
| 2 | BB against a raise: never solved with another source's ranges | 16%, and the better-call questions | equity says small, 0.02 to 0.06 bb; the charts of our trainings say 2 to 3% |
| 3 | First in: other players behind 3-bet more and call less than ours. CO, HJ, UTG: the hands this turns are out; BTN open | 15% | not known for what is left |
| 4 | 3-bet and 4-bet pots one by one | up to 4% | CO-BB may be over the limit |
| 5 | Pairs of two flops: errors add up | a few % | up to twice that of one grade |

## Plans for the worst three

Hours are estimates, on a quiet Mac with 5 threads; where they were measured the plan says so.

**1. BTN flops.** The test is ready: `BLIND-CALLS-PLAN.md`, 12 drawn flops, six sources, both readings, and "fine". 72 solves of 12 to 14 GB. **Not possible on this Mac**; a rented machine costs money and needs the user's word.
What the Mac can do: four flops of one suit (6 to 7 GB, 5% of all flops), six sources and our own again as a control, 28 solves, some 5 hours. That can find a fault and never prove a pass. It needs a plan first.

**2. BB against a raise.** Planned and committed: `CALL-SOURCES.md`, with its hours. 2.3 to 3.9 GB a solve, so it fits this Mac. It runs first.

**3. First in.** BTN from the solves of 2 and the 3-bet flops already there. CO, HJ, UTG need pots with a caller in position: 840 solves, 3 to 4 hours, and it is not sure that 24 flops are enough. Also in `CALL-SOURCES.md`.

**A cheap fourth:** `next` and GTOpen on 10 more flops of each of the three dealt 3-bet pots. The voters' solves are there. 60 solves of 3 to 4 GB, 2 to 4 minutes each: 3 to 4 hours, and each pot has a verdict of its own.
