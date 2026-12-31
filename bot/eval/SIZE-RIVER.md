# May a bet SIZE on a river be marked?

**Outcome, 31 December 2026: no.** The one candidate, "wrong from 8% of the pot", missed the limit for large mistakes with ranges out of a finer turn: 0.68 +- 0.32%, limit 0.3 with the error added. Rivers keep no size mark. Tables: "The judgement" below.

## Part 1: question, truth and limits. Written and committed on 31 December 2026 before any size on a river is counted under today's rules

**Known before.** The rule of `SIZE-LATE.md` failed its one judgement on rivers: with ranges out of a finer turn (B) 1.71% of the size marks were false, 0.78% large, 5.9% unknown. Under the app's own ranges (A) it passed.
Since then rivers after a turn on which the first player bet, or anybody raised, have no grade at all, and a bet is right only if the hand bets 30% of the time (`RIVER-RIGHT.md`). Nobody has counted sizes since.

**Rivers.** Two players, Practice's own river drills after stored flops, only rivers that are graded today. Counted at the decision Practice asks about, for every hand held there with over 6% of the top weight, by how often it is held.
A mark only for a **bet**, where betting is right by `grade()` and two or more sizes are offered. Never for a raise: no rule for raises held. An all-in of over two and a half pots is never "fine" and never the best size.

**Truth.** The exact solver with eight river bets (.2 .33 .5 .75 1 1.3 1.75 2.5, all-in) and three raises, to 0.003% of the pot (the app: three, one, 0.01%), under two sets of ranges. Both have to pass:
- **A** the app's ranges at the river; **B** ranges out of a turn solved with six bets and two raises to 0.05%.
- *wrong is true*: in the finer solve the size is not the favourite of the offered sizes, is played under 15% and loses 0.5% of the pot or more against the best offered size.
- *fine is true*: in the finer solve it is played at least 15%, or loses under 0.5% against the best of **all** sizes there, those we do not offer included. (Harder than `SIZE-LATE.md`, the same as on flops.)
- *large*: a false "wrong" that claimed 2.5% or more; a false "fine" that loses 2.5% or more.
- *unknown*: the finer solve gets to the decision under 1% of the time, or lacks a size.

**Limits, for "wrong" and for "fine" each by itself, under A and under B:** false at most 1.5% and large at most 0.3%, each with one standard error over flops added (a flop counts once, whatever its suits and pot); unknown at most 5%.
Fewer than 30 marks "wrong" (hand class, size, decision), or on fewer than 15 flops: "wrong" is not tested and stays off. One of the two may go on without the other.
Reported without a verdict: first player or second, by pot, too big or too small, all decisions of the street, sizes nobody bets.

**The family of rules**, all that is tried:
- wrong: played under 15% and behind the hand's best size by at least 4, 6, 8 or 12% of the pot; for sizes too big only, or both ways.
- fine: the best size, every other one at least 1, 1.5, 2 or 3% behind; and beside it, or not, a size that gets at least 25, 50 or 75% of the hand's bets and is played at least 30%.

**Choosing** on the 300 rivers of `SIZE-LATE.md` (used up: both its halves were looked at): the member that marks most with a third to spare on every limit (false 1.0, large 0.2). None: rivers get no size mark and nothing is judged.
**Judging** once, on rivers whose sizes nobody has counted, with the rule committed before. A failure stays written, and no second rule is tried on the same rivers.

## Part 2: a first look, on solves that exist (31 December 2026). No verdict

The 300 rivers of `SIZE-LATE.md`, 225 of them graded today. They were looked at before, so these figures flatter. Output: `size-river-out/choose.txt`, `after.txt`.

| % of the marks | Sizes marked | False = large, A | B | Unknown, B |
|---|---|---|---|---|
| wrong from 4%, both ways | 11.2 | 0.68 +- 0.47 | 1.46 +- 0.48 | 2.3 |
| wrong from 6%, both ways | 5.7 | 0.06 +- 0.04 | 0.88 +- 0.43 | 2.8 |
| **wrong from 8%, both ways** | 3.6 | 0.06 +- 0.05 | 0.10 +- 0.07 | 3.6 |
| wrong from 12%, both ways | 1.8 | 0.00 | 0.00 | 4.4 |
| fine, best of the family | 25.9 | 4.78 +- 0.75 (large 0.24) | 7.57 +- 1.31 (large 0.42) | 1.5 |

(Every false "wrong" is a large one, since it claims 4% or more.)

- **"Fine" is out.** All 19 members fail, under A as well: a size we do not offer is often better by more than 0.5%. More rivers will not change that.
  Looked at afterwards: held against the offered sizes only, "the best, every other 3% behind" would be false in 0.27 +- 0.19% under B, but marks 3.0%. That is a softer truth than the one fixed above, so it is not taken.
- **"Wrong" from 8%, too big or too small, is the member chosen by part 1**: `{"W":0.08,"big":false}`. 412 marks on 78 flops. In 10% of the hands where a bet is right, at least one size gets the mark; the 1.3-pot bet most often (7.0%).
- **Only at the decision Practice asks about.** Over all decisions of the street it is false in 0.52 +- 0.15% under B, over the limit of 0.3. So "Play the hand out" gets no such mark.
- The second player's marks are 9.0% unknown under B, and false in 0.26 +- 0.24%. That is the weak place.

## Part 3: the judgement, proposed. Not started

**Rule**: `{"W":0.08,"big":false}`, "wrong" only, only at the decision asked about. Limits of part 1. One count, all rivers together; nothing is counted before all are solved.

**Rivers**
1. The 300 of `RIVER-RIGHT.md`, solved under A and (298) under B; 238 are graded today, on 60 flops. By the records only the play was ever counted there. Of sizes I counted how many marks the rule gives, from the app's own numbers: 416 on 35 flops. Whether they are true was not looked at.
2. 150 new ones, one a flop, on flops in neither set, in any suits or pot. Not under 120. Of 988 stored flops the drills draw from, 333 are left: 275 btn-bb, 18 co-bb, 19 hj-bb, 21 utg-bb. So at most 92 btn-bb, and all of the others that give a river.

**Why both.** The error goes by flops with marks. From 0.07 at 76 flops it is about 0.10 at 35 and 0.065 at about 90. If the truth is the 0.10% of the first look, the first part alone passes about 4 times in 5, both together about 19 in 20. If the truth is 0.3% or more, either should fail.
Rough: false marks come in clumps. In December a figure of 0.20 on the choosing half became 1.71 on the judging half.

**Is the finer solve itself settled?** 20 of the new rivers once more to 0.001% instead of 0.003%. If more than 0.3% of the marks change sides between the two, there is no verdict.

**Time on this Mac**, three rivers of `SIZE-LATE.md` solved again here with 2 cores, load about 30: finer turn 46, 74 and 135 s, river about 2 s; 1.3 to 1.6 times Modal's times, every number the same.
From Modal's averages (turn 66 s, river 4 s under A and under B) that is about 1.8 minutes a river, dealing (9 s) included: **about 4.5 hours in one slot, 1.5 hours in three**, for 150. The 20 extra solves: not measured, expected under 10 minutes. No Modal needed.

**If it fails**: rivers get no size mark, and no second rule is tried on these rivers.

**In the app, if it passes**: a line `3: {wrong: 0.08}` in `LATE_SIZE`, no "fine", the decision asked about only; words "too big" or "too small". To be built and tested then.

**Made plain before the judgement**: an all-in of over two and a half pots gets no mark at all, "wrong" neither. Part 1 only says that it is never fine and never the best. The app does so on turns, and the first look counted so; a second program written from the text (`size-river-check.mjs`) did not, and that is how it showed.

**How it runs** (`size-river-run.sh`): dealing, then B, then A, then the 20 once more (under A, the first 20 dealt), each step again from where it stopped. `size-river.mjs settled`, then `judge` once. `judge` counts nothing while more than 4 graded rivers lack a solve.
The flops that are taken: `size-river-out/used-flops.json`.

**Decided by the main session on 31 December 2026**: this runs, with this one candidate and no second one after a miss, after the release, one slot at a time.

## The judgement (31 December 2026, once): it misses

366 graded rivers on 188 flops: the 238 of `RIVER-RIGHT.md` and 128 new ones. Mostly button against big blind: 92 of the 128 (co-bb 13, utg-bb 12, hj-bb 11). The dealing ended there because the other pots had no unused flops left; 120 were asked for. Every river is solved.
The finer solve is settled: 20 rivers to a third of the goal, 46 marks, none changes sides.

| "wrong" from 8% | Marks, flops | False = large | Unknown | |
|---|---|---|---|---|
| A, the app's ranges | 656 on 70 | 0.03 +- 0.02 | 0.0 | passes |
| **B, ranges out of a finer turn** | 633 on 70 | **0.68 +- 0.32** | 2.3 | **misses**: large at most 0.3 with the error added |

- **False at most 1.5% is met** (1.00 with the error). But a mark that claims 8% is always a large one when it is false, so the limit that counts was 0.3%. That was known when the limits were written; they stay.
- **It is the ranges, not the river.** With the app's own ranges next to nothing is false. What the app's coarser turn does to who holds what is enough to undo a loss of 8% now and then.
- The two parts by themselves, B, no verdict: 1.02% false on the 238, 0.17% on the 128. The second is no reason to go on: it was not chosen as the test, and leans to btn-bb.
- The second program (`size-river-check.mjs`) finds the same: 3,676 of 3,676 marks equal. Output: `size-river-out/judge.txt`, `judge-check.txt`.

**So**: no size mark on rivers, no drill "big or small?" there, and no second rule on these rivers. They are used up, and outside btn-bb there are hardly any unused stored flops. Another try needs new flops, and more likely a better turn solution behind the river than another line.

## The guard for flop bets that the whole range almost never makes

Question: should a bet or raise that the whole range makes under 0.5% be "wrong" only from 4% of the pot (today 1.5%)? Counted by `size-flop/seldom.mjs` with `GUARD=1`; output `size-river-out/guard.txt`.

- **It touches btn-bb only.** For utg, hj and co against the big blind "wrong" begins at 6% already: it took nothing away on 18 such flops.
- In 60 stored btn-bb flops, drawn at random, 28 have such marks. The guard would take 1.9% of the marks there.

| btn-bb | Takes, % of all marks | of those turned (under 1.5%) | false by the older reading | truly lose 1% or more | turned among "wrong", before and after | large, before and after |
|---|---|---|---|---|---|---|
| other ranges, 5 flops (3 with such marks) | 2.3 | 16.4 | 1.6 | 93.8 | 4.58, 3.02 | 0.76, 0.57 |
| four sizes, 2 flops (1) | 2.1 | 22.9 | 0.0 | 92.0 | 6.03, 3.98 | 0.38, 0.42 |

- So it silences about 15 marks that truly lose 1% or more for one that does not, and the limits it was meant to mend are still missed after it.
- The four older flops with four sizes look otherwise (25.8% of what it takes is false by the older reading, 38% truly lose 1% or more), but none of them is a pot of btn-bb, utg-bb, hj-bb or co-bb.

**What would judge it.** Goes on only if, of the marks it takes away, at least 10% are false by the older reading, one standard error taken off. Fixed here, before any of these is counted this way:
1. At no cost: the five btn-bb flops with three other sources that were used to choose the size rule (AcJsTs AhJs5s As8c4c Kd7h6s KhQd3d). Four have such marks, 121 in all. Never counted this way.
2. Only if that says 10% or more: twelve btn-bb flops with such marks, the first of the draw, never solved another way: Qh9s4s AcTd6d AcTs2h Qc5s4h Ts9c2d Tc6s3h KhQd4c AcQd7c Ts9c3d AdKh6s 9h8d2c Th7s4h; three other sources each (36 solves), the first six also with four sizes.
   About $5.50 on Modal by the prices of December (0.07 and 0.51 a solve). Time on this Mac not measured.

**Counted, 31 December 2026: no guard.** The five free flops, three sources each (`size-river-out/guard-free.txt`): it takes 2.9% of all marks there, 121 on four flops. **5.3%** of them are false by the older reading (single flops 1.7 to 9.0), where 10% with an error taken off was asked for; 86% truly lose 1% of the pot or more.
By the reading of under 1.5% it is 26.7%, more than on the other flops (16.4). Those are mostly plays that cost a little less than the line instead of a little more. Step 2 is not run.

## Which size do hands want? (31 December 2026, by the app's own numbers; nothing here says whether a mark is true)

`size-river-sides.mjs` on 300 turns and 463 graded rivers dealt by Practice's drills; output `size-river-out/check-and-sides.txt`. Shares are of the hands held where a bet is right.

| | Turn | River |
|---|---|---|
| exactly one size is not wrong | 2.7% | **0.6%**, in 26 of 463 rivers |
| which one | the smallest, 99.9% | the smallest 36%, all-in 64% (21 hand classes on 7 rivers), the 1.3 pot never |
| smallest size wrong ("wants big") | 0.6% (168 hand classes, 73 turns) | **2.3%** (145 hand classes, 48 rivers) |
| biggest size wrong, smallest not ("wants small") | 11.0% | 6.4% |

Rivers are less one-sided, but "big" there means all-in: 22.4 of the 25.9 points, on 20 rivers. Mostly the second player (22.6 of 25.9), with full houses, straights, sets, two pair, flushes and some hands without a pair. "Small" is mostly the first player with one pair.
So a drill with one right size out of three or four cannot be filled from rivers either. A drill with the question "big or small?" could, from about one river in ten for "big", if the rule for "wrong" passes.
