# The big blind against one raise: calls solved again with other sources' ranges

Plan, January 1, 2027. Written and committed before any of its solves. Scripts and the judge: `call-sources/`. It settles what `ONE-RAISE-SOURCES.md` could not: there only charts were compared.

## What

- **2.5 bb first**, all four openers, each judged by itself. In the order BTN, CO, HJ, UTG. Then 3 bb, then 2 bb, by the same rules (below).
- **Seven sets of ranges on both sides**: ours (`app`, the control), `long`, `dec23`, `s102`, `s103` (they vote), `next`, `gtopen` (they judge; GTOpen's for comparison only, never shipped). The raiser opens what the source opens, the big blind calls what the source calls. Distances from ours: `BLIND-CALLS-PLAN.md`.
- **All 169 hands of the big blind**, those a source does not call at a weight of 0.15% (the engine drops what is under 0.1%). So the grades that stand on a chart or a rough value are tested too, not only the 437 solved ones.
- **The 24 flops the marks were made on**, no new ones. The question is what *ranges* do to these values. On the same flops the luck of the flops falls out of the difference; on new ones it would come in again.
- The solver, its bets and its goal are those of the marks: 33 and 75% on the flop, 50% on the turn, 75% on the river, one raise on the flop, all-in, to 0.5% of the pot.

**The value with a source** = the app's stored value + (this source's solve less our own solve), hand by hand, averaged over the flops with the weights of our own. For a hand without a stored value: our own solve here, less the 1.5 bb a call costs.

**Error.** December's raw solves are still there (`bbs/work/out` in this session's scratch folder, packed 33 MB; **they should be kept in `bot/data`**), among them our raiser an eighth wider and tighter on these 24 flops. So the error of such a difference is known: one standard error is 0.010 to 0.031 bb for the hand in the middle, 0.014 to 0.040 for nine in ten. The moves were 0.04 to 0.08 on average, 0.5 at most. With 12 flops 0.014 to 0.044: enough for a first look. With 24 a move of 0.05 to 0.06 bb is told from nothing, and that is the line of the app.

**The small menu.** Against the full one it leans, on two boards: pairs 22 to 99 by -0.44 to -0.51 bb, TT to AA +0.29, all other families under 0.16 (`RANGES-3BB-EXACT.md`; 42 marks were closed for it). In a *difference* between two ranges it falls out as far as it is the same for both. That is an assumption.
It is tested without extra work: the flop test for HJ (`BLIND-CALLS-PLAN.md`) solves the same ranges with the full menu on 12 flops, and its values at the flop give the same moves for the hands held there. If they differ from the small menu's by more than 0.05 bb on average, or lean by more than 0.03 for a family of 5% of the hands, no pass here counts until the full menu is used. Until HJ is solved a pass says "with the small menu".

## When a mark is turned

Fold against call only, each play of a hand alike, hands by combos. Two plays that are about equal are not held against each other this time:

- **We call it wrong**: turned if the source's value makes it the *better* one. Large: better by more than 0.05 bb.
- **We call it right**: turned if the source's value has it *clearly worse*, by the line from which the app itself calls a play wrong: more than the stored error of that hand and more than 0.05 bb. Large: also more than 2.5% of the pot on the flop (0.14 bb; 0.11 at 2 bb, 0.16 at 3 bb).
- A play that is called wrong because the 3-bet is better (4 to 7 hands an opener) cannot be judged here. **Neither can any grade of a 3-bet.**
- At 2.5 bb eleven plays are called right today though our own stored value has them clearly worse: 85s, 96s fold, J7s call (UTG); KJo, QTs fold, Q3s call (HJ); 96s, KTo fold, J3s call (CO); 95s, T2s call (BTN). That is a fault of ours and not of the ranges (next section). They are not counted, **and a pass holds only once their grade is withdrawn.**

## Why the app calls plays right that its own value has behind

Added January 1, before any solve. Found while this plan was made; the count is `call-sources/against-own.mjs`.

**The fault is in `gradeAll` (`trainer/web/js/model.js`).** Before the flop a play is right as soon as the *chart* makes it 15% of the time or more. The measured value is asked only when that comes out *wrong* (`g.score < 100 && tiedBy(...)`): then it can take the "wrong" away. A "right" is never held against it. Only a hand with a firm mark has its chart row replaced.
So every doubt about a mark ends as a "right" for the chart's play. "We cannot call the other play wrong" became "this one is right". Doubts that do so: the lean of the small menu (`leant`), a mark that is not the same with the second raiser or the weaker answer after a 3-bet, two hands named by hand (`EITHER`: 96s and 85s against UTG), and first in a check that did not bear the mark out.

**42 plays** are called right though the other one is ahead by more than the error *and* more than 0.05 bb: 11 at 2.5 bb, 12 at 2 bb, 14 at 3 bb, 5 first in. By combos 0.8 to 3.0% of what is called right against one raise, 0 to 1.8% first in.

| Where | Called right | Behind by, bb | Error | Doubt | What keeps a grade |
|---|---|---|---|---|---|
| 2 bb UTG | JTo fold | 0.19 | 0.10 | small menu | nothing |
| 2 bb UTG | QTo fold | 0.16 | 0.11 | not firm | nothing |
| 2 bb UTG | KJo fold | 0.23 | 0.14 | small menu | call+ |
| 2 bb HJ | 74s fold | 0.08 | 0.07 | not firm | call+ |
| 2 bb HJ | QTo fold | 0.17 | 0.10 | small menu | 3-bet+ |
| 2 bb HJ | J5s fold | 0.07 | 0.06 | not firm | call+ |
| 2 bb CO | 84s fold | 0.08 | 0.07 | not firm | call+ |
| 2 bb CO | T9o fold | 0.15 | 0.12 | small menu | nothing |
| 2 bb CO | J5s fold | 0.11 | 0.10 | not firm | 3-bet+ |
| 2 bb BTN | 42s fold | 0.12 | 0.09 | not firm | call+ 3-bet+ |
| 2 bb BTN | T8o fold | 0.10 | 0.09 | small menu | nothing |
| 2 bb BTN | Q9o fold | 0.17 | 0.13 | small menu | nothing |
| 2.5 bb UTG | 85s fold | 0.11 | 0.10 | named by hand | nothing |
| 2.5 bb UTG | 96s fold | 0.14 | 0.10 | named by hand | nothing |
| 2.5 bb UTG | J7s call | 0.11 | 0.10 | small menu | fold+ |
| 2.5 bb HJ | KJo fold | 0.12 | 0.10 | small menu | call+ 3-bet+ |
| 2.5 bb HJ | Q3s call | 0.10 | 0.09 | small menu | fold+ |
| 2.5 bb HJ | QTs fold | 0.27 | 0.17 | small menu | call+ 3-bet+ |
| 2.5 bb CO | 96s fold | 0.12 | 0.09 | not firm | nothing |
| 2.5 bb CO | KTo fold | 0.18 | 0.10 | small menu | call+ 3-bet+ |
| 2.5 bb CO | J3s call | 0.10 | 0.09 | small menu | fold+ |
| 2.5 bb BTN | 95s call | 0.09 | 0.09 | small menu | fold+ |
| 2.5 bb BTN | T2s call | 0.11 | 0.08 | small menu | fold+ 3-bet- |
| 3 bb UTG | 43s call | 0.21 | 0.18 | not firm | fold+ |
| 3 bb UTG | 74s call | 0.17 | 0.14 | small menu | fold+ 3-bet+ |
| 3 bb UTG | QJs fold | 0.17 | 0.14 | not firm | call+ 3-bet+ |
| 3 bb HJ | 74s call | 0.17 | 0.14 | small menu | fold+ 3-bet- |
| 3 bb HJ | 95s call | 0.20 | 0.17 | small menu | fold+ 3-bet- |
| 3 bb HJ | A9o call | 0.18 | 0.16 | small menu | fold+ |
| 3 bb HJ | QJo call | 0.25 | 0.17 | not firm | fold+ 3-bet+ |
| 3 bb CO | 43s call | 0.16 | 0.13 | not firm | fold+ 3-bet+ |
| 3 bb CO | Q5s call | 0.18 | 0.15 | small menu | fold+ |
| 3 bb CO | A8s fold | 0.26 | 0.24 | not firm | call+ 3-bet+ |
| 3 bb BTN | A4o call | 0.23 | 0.19 | small menu | fold+ |
| 3 bb BTN | 52s call | 0.15 | 0.14 | small menu | fold+ 3-bet- |
| 3 bb BTN | 63s call | 0.13 | 0.12 | not firm | fold+ 3-bet- |
| 3 bb BTN | 98s fold | 0.14 | 0.13 | not firm | call+ 3-bet+ |
| first in HJ | A9o fold | 0.06 | 0.02 | check not borne out | raise+ |
| first in HJ | A2s fold | 0.08 | 0.03 | check not borne out | raise+ |
| first in BTN | A4o fold | 0.09 | 0.03 | check not borne out | raise+ |
| first in BTN | A6o fold | 0.09 | 0.03 | check not borne out | raise+ |
| first in BTN | Q7s fold | 0.05 | 0.03 | check not borne out | raise+ |

96s against CO is among the 58 disputed marks as well.

**The rule, built January 1** (`outrun` in `trainer/web/js/close-opens.js`, asked beside `tied` in `gradeAll`): a play is not called right where the measured value has the other one of the two ahead by more than 0.05 bb; it then has no grade. It reaches these 42 and **142 more**, where the other one is ahead by more than 0.05 bb but *within* the error (137 against one raise, 5 first in). Nobody can say that those are wrong, nor is it shown that they are right: they were right only because the chart plays them. Test: `trainer/test/core/behind.test.mjs`.

**The other way round, mended the same evening** (`unplayed` in `close-opens.js`, `isOut` in `bb-exact.js`; test `unplayed.test.mjs`). In the big blind 40 plays were called right that our *own chart* makes less than 3% of the time, such as A2o, 75o and Q8o calling BTN at 2.5 bb. First in there were none. Counting again found 8 more at 2 bb, hidden because the recommended call stands in the chart's row. Three causes:
- **29 of the 40: a rough count read as a pass.** Hands without a solved value of their own are held against the count of `defend.json`, known to 0.3 bb (0.5 for a 3-bet). A play less than that behind counted as "fine", and "fine" was made "good". That a count cannot tell two plays apart is no proof that both are right. Now: no verdict; the chart's own play keeps its grade.
- **The other 11, 3-bets of 88, 99, JTs, A5s and K9o,** that solved pots put ahead, and the chart never makes. Here one of the two is wrong, so the hand has no grade at all.
- **The 8 calls at 2 bb** (95s, 96s, Q5s, K4s against UTG, 52s, T6s, Q5s against HJ, 74s against CO): the solved call is ahead and the chart, trained for 2.5 bb, folds. The same.

The second and third, with hands where only the fold had lost its grade before, make 23 hands out: 12 at 2 bb, 7 at 2.5, 4 at 3. Q9o against BTN is out by name besides (`apart.js`).
A hand whose main play on the chart is one of these is not dealt. None of the 184 was in a hand that Practice asks in its usual choice, so **no question is lost**: of the big blind 514 hands at twelve spots stay, first in 97 at four, the same as with the 58 marks out and without this rule.

**Not covered by it: the 3-bet.** Its solved value has it ahead of a call that is right in 272 cases and of a right fold in 315, 32 offsuit among them. That value lives on how often the raiser folds and is not good enough to take grades away by. The other way round, a 3-bet is called right in 24 cases although a call or a fold comes out ahead of it on both footings (5 at 2.5 bb: JJ and AJs against UTG, 42s, A6o and ATs against BTN).

## Two readings, both from the same solves, judged once

**1, as it is.** Today's marks against every source. *Passes* if the mean of our five trainings and GTOpen alone both keep the limits.
**2, by agreement.** A mark stays only if none of the four voters turns it. *Passes* if `next` alone, GTOpen alone and the mean of both keep the limits.

Limits: 1.5% turned and 0.3% large, each with one standard error (leaving out one flop at a time); 10% of "wrong" false; 40% of fold and call graded. All 24 flops, else no verdict (a first look at 12 may only end a reading, if it is more than two errors over a limit).

| 1 | 2 | What follows for that opener and size |
|---|---|---|
| passes | | fold and call keep their grades, as "held against six sets of ranges" |
| fails | passes | only the marks all voters bear out keep one |
| fails | fails | no grade |

No other line is tried. Marks turned by GTOpen beyond its error are listed by name in any case.

**3 bb and 2 bb.** The sources open the same hands at every size. Their calls at 2.5 bb are not their calls at 2 or 3, so there the big blind calls what December's last pass calls, the same for all; only the raiser changes. That tests less, and the words must say so.

**Seen before:** everything in `ONE-RAISE-SOURCES.md`. Equity expects moves of 0.02 to 0.06 bb and no mark turned. At 2 and 3 bb the judge was tried on December's other raiser, to see that it runs: with that raiser 1 to 4% turn there before the known cases are taken out. So a fail is well possible. What also came out of it: the big blind's *own* range matters at least as much as the raiser's. Between December's first and last pass at 2 bb the values moved by more than with the other raiser.

## Can solves of other tests be used?

| | |
|---|---|
| December's solves, 2, 2.5 and 3 bb | ours only. They are the stored values. At 2 and 3 bb the last pass is the control, so nothing of ours is solved again; at 2.5 bb they held only 96 to 121 hands, so ours is solved again |
| `late-ranges`, `rare-check` | no: turns and rivers only, after our own flop solution. No value of a call is in them |
| the trainings themselves | no: they hold charts, no solved flops |
| `pot-trust` (`dec23`, `long`) | deleted |
| `BLIND-CALLS-PLAN.md`, HJ and UTG | yes, once they exist: full menu, 12 other flops. As the check of the small menu, above |

## Memory and hours

Counted by the program for these ranges, nothing solved: BTN 2.8 GB, UTG 2.3 to 2.4, the others between. With all hands of the opener kept as well, for first in, 3.9 GB; that is done for BTN only. **This fits the Mac beside other work**, with 5 GB free as the line for starting.

**One solve was measured** (January 1, 15:05, BTN, our ranges, Jh7s4s, 4 threads, `nice` 15): 398 seconds, to 0.37% of the pot, 2.5 GB at its peak (the program had counted 3.9). Load 28 at the start and 23 at the end, 4.6 GB free, 12 of 13 GB of swap in use. It had 233 seconds of processor time for the work itself and 241 more in the system, most likely for moving memory about: so on average little more than one core. December's times gave 214 seconds for the work; the guess was 9% low.

| | Solves | Processor | Quiet Mac, 4 to 5 threads | Mac as busy as at 15:05 |
|---|---|---|---|---|
| BTN, 2.5 bb, with first in | 168 | 11 h | 2.5 to 3.5 h | 19 h |
| CO, HJ, UTG, 2.5 bb | 504 | 19 h | 4.5 to 6 h | 32 h |
| **2.5 bb in all** | **672** | **30 h** | **7 to 9 h** | **50 h** |
| 3 bb, then 2 bb, six sources each | 576 each | 22 h each | 5 to 7 h each | |

Measured is the processor time of one solve for BTN. The other openers are scaled by December's times, and how well four or five threads share the work on a quiet Mac (70 to 90% is assumed; it has four fast cores) is not measured. One flop and one source: others may take longer.

## Running it

    python3 bot/eval/call-sources/run.py OWNFLOPS BLUEPRINT RANGES.json OUT --check
    python3 bot/eval/call-sources/run.py OWNFLOPS BLUEPRINT RANGES.json OUT --threads 5
    node bot/eval/call-sources/grades.mjs > OUT/grades.json
    python3 bot/eval/call-sources/judge.py OUT OUT/grades.json --list

OWNFLOPS: the program of December 29 (md5 75440cf2), BLUEPRINT: `bot/data/blueprint.bin`, RANGES: that of `late-ranges-2027-01-01`. `run.py` goes flop by flop with all seven sources, waits for heat, lid, battery and memory, and does nothing twice. For 2 and 3 bb it still needs the calls of December's last pass.
**Checked:** the judge gives the flop values and weights of December's own program to six digits.

## First in

Only partly to be had. The value of an open is the sum over what comes after it: how often, times what it is then worth.

    value with a source = sum over the ways of  (how often, with the source's hands behind) x (our value of that way + what the source's ranges move it by)

- *How often* everybody folds, calls or 3-bets: exact, from each source's chart. Our value of each way: December's deals (`open-0.txt` to `open-3.txt`, by way).
- *What ranges move it by* is known where pots were solved with the sources: the big blind's call (BTN from the solves above), and the blinds' 3-bets to 10 bb against BTN (`threebet-agree`, 12 flops or more of both pots, for the hands that BTN calls with).
- **BTN**: missing is only the small blind's call and its few pots with three players, 8 to 12% of the deals. They keep our value, and the hand's error gets what they could move: 0.1 bb times their share. **So BTN can be judged**, without further solves.
- **CO, HJ, UTG**: callers and 3-bettors in position are missing too, and nothing of theirs was solved with all sources. Here only the first part, how often, can be changed. That can find a fault and cannot give a pass. A pass would need the five pots with a caller in position, 1.0 to 1.2 GB each at about 50 s: 840 solves, 12 processor hours, 3 to 4 hours on a quiet Mac, but for cold calls 24 flops left an error of 0.25 bb on single values. It may be less for differences; that has to be seen on one pot first.

Judged with the same limits and both readings: *turned* as above, open against fold, with the stored error of `close-opens.json`. The script is written and committed before its count, and after this plan nothing in it may change.

**Made exact on January 1, before its count** (scripts: `ways.mjs`, `caller3.mjs`, `opens.py`; tried only with stand-ins for the sources: all like ours, which moves nothing, and a big blind that 3-bets 30% of what it would fold, which is caught at every seat). Seen by then: our own side only, and one of the 168 solves, our own.
- December's deals are 1,000 a hand. That is too few for a single hand's value of one way (off by up to 1 bb), so they count **by family** (the eight of `PREFLOP-EXACT.md`), for ways without a solve. Where everybody folds it is 1.5 bb; where the button is called by the big blind it is our own solve of these 24 flops.
- After a 3-bet a hand does what our chart does with it: folding costs 2.5 bb, going on has the average of its family.
- With ours on both sides the ways add up to the stored values to 0.005 to 0.02 bb on average, and 0.19 to 0.22 for a single hand. The sum is used for *differences* only.
- **The plan said "12 flops or more of both pots" after a 3-bet. True for the four voters (18 and 13), not for the judges: they have two flops of each.** So the move of that pot goes by family, and its doubt is printed beside each source. It is not added to the error, which would make passing easier.
- For CO, HJ and UTG a way keeps our value although another source's caller holds other hands. A source that calls more often calls with weaker hands, which this does not see. So a fault found there is a reason to solve, and by itself no reason to take a grade away.
- *Large*: over 2.5% of the pot of 5.5 bb. BTN has no verdict before all 24 flops.

    node bot/eval/call-sources/ways.mjs bot/data > ways.json
    node bot/eval/call-sources/caller3.mjs bot/data/deep-runs/threebet-agree-2026-12-31/solves trainer/web/data/flops > caller3.json
    python3 bot/eval/call-sources/opens.py OUT ways.json caller3.json DEALS --list

DEALS: `bot/data/deep-runs/call-sources-2027-01-01/opens`.

### Result for CO, HJ and UTG (January 1, script 09362d98, run once)

In percent of the graded plays. Limits 1.5 turned, 0.3 large.

| | Our five: turned, large | GTOpen: turned, large | Kept by agreement, of all plays | `next` after that | GTOpen after that |
|---|---|---|---|---|---|
| CO | 1.2, 0.2 | **11.6, 4.0** | 80 (now 85) | 0, 0 | **7.3, 0.7** |
| HJ | **2.3, 0.7** | **10.1, 6.1** | 77 (now 86) | 0, 0 | **3.2, 1.3** |
| UTG | **6.0, 1.7** | **9.8, 7.3** | 63 (now 87) | 0, 0 | 0.2, 0 |

**A fault is found at all three.** As it is none keeps the limits; by agreement only UTG does, and that is no pass.

**Where it comes from.** All sources let an open through about equally often (54 to 58% at UTG). They differ in what those behind do who do not fold. Against A9s at UTG ours 3-bets 20% of the time and calls in position 8%; `dec23` 27 and 6, `next` 23 and 8, GTOpen 30 and 2, and `s103` the other way, 16 and 8. At HJ and CO it is the same picture. Every 3-bet more costs most hands 2.5 bb where a call would have cost little.
Hit are the hands in the middle: 77 to 99, A2s to A9s, 87s to T9s, K8s, K9s, ATo, KTo. At UTG `s103` turns about thirty weak folds besides, each by 0.01 to 0.08 bb.

**Why this is no verdict** (the hands went all the same, see "The cut"). Who 3-bets more often does it with weaker hands; then our calls are worth more and we would fold less. This count knows neither, so it makes the harm of more 3-bets too large, by how much is not known. To settle it the pots behind a 3-bet and a call in position would have to be solved with these ranges (above: 840 solves for the calls alone).

### The cut (January 1, decided after the result)

No verdict, but a doubt, and the rule of this project is no grade rather than a doubtful one. So **every hand first in from CO, HJ and UTG goes that has a mark which any of the six sources turns in the count above, by any size**. The whole hand goes, for grades and for dealing. `call-sources/cut-opens.py` makes the list, `trainer/web/js/apart.js` has it. That the count overstates the harm of more 3-bets is accepted: it only takes away.

| | Had a grade | Go | Stay | Of these raise / fold / both right |
|---|---|---|---|---|
| UTG | 163 | 75 | 88 | 14 / 69 / 5 |
| HJ | 165 | 39 | 126 | 20 / 106 / 0 |
| CO | 163 | 37 | 126 | 25 / 93 / 8 |

- **What is left is not thereby passed.** It agrees with the same sources that chose it; that is no test. It stays "kept, not passed".
- What is left is mostly plain: big pairs, big cards, clear folds. All 16 hard opens that Practice still has are the button's.
- BTN is as before until its solves are there.
- `cut-opens.py` needs the `ways.json` with the marks from before the cut (`bot/data/deep-runs/call-sources-2027-01-01/opens`); after it these hands have none left to turn.

**A seventh source, January 1, 2027**: TSolver's charts in the count with others behind (UTG, HJ, CO), what they say of the big blind and of our 3-bets, and what to test next: `TSOLVER-PRE.md`.

**What was decided on it, the same evening, hand by hand and not by a rule.** First in, A6o, J9o and Q4s from CO and 53s from BTN lose their grade and are not dealt; so do four hands of the big blind (`TSOLVER-PRE.md`). That makes 40 hands that went at CO, 123 stay.
**An exception to the rule of the cut.** "Any source, by any size" would also take the twelve other hands that TSolver turns: UTG KTs; HJ QTo, KJo, KQo; CO A8o, K9o, T9s, Q8s, Q9s, KQo, K4s, A5s. **They stay. The written rule does not give that**; the coordinator of this work made the exception after seeing the result, for two reasons: TSolver itself always opens nine of them and GTOpen opens the other three 83 to 98% of the time, and the count overstates the harm, since TSolver's big blind calls more than the one our values are made for. So the marks of these twelve are not borne out by this source in the count by value.
