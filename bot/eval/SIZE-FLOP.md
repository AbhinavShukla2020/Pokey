# May a bet SIZE on a stored flop be marked?

**Outcome, 31 December 2026: yes, within limits. Both marks passed both tests and are on** (`sizeMark` and `FLOP_SIZES` in trainer/web/js/menu.js).

| Limits: 1.5 / 0.3 | Other ranges, 17 flops: turned / large | Four sizes, 8 flops: turned / large | How many sizes get it |
|---|---|---|---|
| **fine** | 1.16 / 0.07 | 0.00 / 0.00 | 43 to 44% |
| **wrong**, too big only | 0.13 / 0.13 | 0.00 / 0.00 | 2.5% |

More than half of the sizes get no mark. A bet that is too small is never called wrong. Rule: part 2. What it does not show: at the end.

## Part 1, written and committed on 30 December 2026 before any figure about sizes was looked at

Asked by the user: "i want practice mode to grade bet sizing too." On turns and rivers sizes are graded. On stored flops they are not: which size is best there changes with the sizes the solver may choose from.
Known before: 17% of the hands that bet prefer another size when one river size becomes three (60 flops, `auto-sizes-plan.md` on branch auto-sizes); 10, 16 and 25% on eight other flops. Nobody looked at which of those differences cost anything.

**Question.** Is there a rule by which a clearly worse size is called wrong, and a rule by which a size is called right, that both hold when the solver has more sizes or the players have other good ranges?

**Marks.** Only for a bet, at a decision with two or more bet sizes, by a hand for which betting is right by today's rule (favourite, or at least 15% of the time). Everything else: "cannot tell". Raises are never marked: a stored flop has one raise size. The marks for bet, check, call, fold and raise do not change.
Loss of a size: what it earns less than the hand's best bet size, as a share of the pot.

**Truth, in the reference solve of the same flop**, by the harder reading on each side:
- *wrong is true* if the size loses at least 0.5% of the pot there against the best of the sizes that both solves have, is under 15% of the hand's bets with those sizes and is not the favourite of them. (A new size in between that beats it too would make "wrong" easier, so it does not count.)
- *fine is true* if the size loses under 0.5% of the pot there against the best of ALL the sizes the reference has, the new ones included, or the hand bets it at least 15% of the time.
What this assumes: the player may choose only among the sizes shown, and a mark says which of those is worse. It is no claim that a third is better than a half where no half is offered.

**Limits, the usual ones, for "wrong" and for "fine" each by itself**, in % of the marks of that kind: turned at most 1.5; turned by a large mistake at most 0.3. Large: the false "wrong" claimed a loss of 2.5% of the pot or more, or the false "fine" truly loses that. Each by the mean over flops and also with one standard error over flops added.
Met only without the error: "only just", which is not a pass. One of the two may pass without the other. A flop without marks of a kind has no figure for it; the marks are then pooled by flop with the weight of the marks, and that figure has to pass too.
**Worth having**: under 5% of the right bets marked (each size of a hand counted alike) a rule is called worthless even if true.
Counted at decisions that come up at least 1% of the time; hands by how often they come up; every size of a hand alike; every flop alike.

**What is on disk**
| | Pairs | Used for |
|---|---|---|
| A | library of 26 December (2 sizes on flop and turn, 1 on the river) against today's three sizes, 606 flops | choosing. Harder than the real question, and says nothing of the 1.3-pot bet |
| B | three sizes against four on every street (20/33/75/130%), to 0.03%: Kh8c6d, JsTd8s, 9h3c2d, Qh6h4c | choosing. The real question, but four flops only |
| C | three sizes with the ranges of three other sources: btn-bb 5 flops of the first half, utg/hj/co-bb 7 flops | choosing |
| D | the same, btn-bb 5 flops of the second half and the 12 flops of the 6% line | **judging**, ranges |
| E | three sizes with an odd size on top, 18 flops | not usable alone: none of them has a stored solve with three sizes |

So for the judgement on sizes there is nothing on disk that is not needed for choosing. It needs new solves of stored flops with more sizes. The rule, the flops and the program are committed before they are solved.
**A failure** means that rule's mark stays off, and it stays written here. No second line is tried on the same judging flops.

## Part 2: the rule, chosen on A, B and C, and committed before D or any new solve is looked at (30 December 2026)

**What the choosing flops show** (programs in `size-flop/`; lines with an action taken under 5% of the time are left out, as in the app)
- What a size costs carries over far better than which size is the favourite. Seldom sizes that lose under 0.5% are open: a third of those at 0.25 to 0.5% are just as good in the other solve.
- **Too big is reliable, too small is not.** "Wrong" from 3% for a bet bigger than the best one: A 0.75% turned (261 of 599 flops), B and C none. For a bet that is too small: 30% false in A, 11% in C. So a small bet is never called wrong.
- "Wrong" from 2% is false in 2 to 3% of cases with other ranges (C), from 2.5% in none. The line is 3% to stay clear of that edge.
- A size that the hand picks for a quarter of its bets or more is right in the other solve as well: false in 0.14% (A), 0.00% (B), 0.72% (C).

**The rule.** For a bet, where betting is right by today's rule and there are two or more bet sizes:
- **wrong**: under 15% of the hand's bets, at least **3% of the pot** behind the hand's best size, and that best size is a smaller one;
- **fine**: at least **25%** of the hand's bets;
- **cannot tell**: everything else.

**How often** (own files only, 40 stored flops of each pot that Practice deals, every size of a hand alike): fine 40 to 43%, wrong 2.5 to 2.9%. Of the 1.3-pot bets 7 to 8% are wrong, of the 0.75 bets about 1%, of the thirds none.
So by the line of part 1 (5%) **"wrong" alone is too rare to be worth much even if it is true**. That line is not moved. The reason is no fault of the rule: on most flops the size costs little.

**Judged on ranges**: D, 17 flops, three sources each, averaged by flop. **Judged on sizes**: 16 stored flops, four of each pot, drawn by `pick.mjs`:
btn-bb AsTc5d 4s3h2h JcTdTc 8s8h5s; co-bb 8h5d5c 8d6h3h KhJs5s JsJc6d; hj-bb AhJsTh QsJh6c Ts6c4d Ad8d8c; utg-bb Qd9h8s 9s6c2d Qc7d2d Qd7h2s.
Reference: the same ranges and raises, flop 33/**50**/75/130%, turn 25/50/100/150%, river 33/75/130/200%, to 0.1% of the pot. The half pot is new because a size between two of ours is the hardest question, and B had only a fifth.
A mark may be switched on only if it passes both. Each is counted once by `count.mjs judge`, all flops together; pots and sources are shown without a verdict. More than one flop missing: no verdict.

## Results

**Judged once on ranges, 30 December 2026** (D: 17 flops nobody had looked at for sizes, 51 solves; hj-bb Td7c6c was read from the library of 1,339). In % of the marks:

| | Marked | Turned | Large | Verdict |
|---|---|---|---|---|
| wrong | 2.5 | 0.13 +- 0.09 | 0.13 +- 0.09 | true, but under the 5% that part 1 asks for |
| fine | 43.4 | 1.16 +- 0.20 | 0.07 +- 0.03 | passes |

No verdict, but not to be hidden: "fine" in hj-bb alone turned 1.89 (4 flops), and with the charts of 23 December alone 2.14. "Wrong" rests on 14 flops that have such a mark.


## Part 3: the judgement on sizes, changed by the main session and committed before any of its solves exists (30 December 2026)

1. **8 flops instead of 16**, the first two of each pot in the seeded draw: btn-bb AsTc5d 4s3h2h; co-bb 8h5d5c 8d6h3h; hj-bb AhJsTh QsJh6c; utg-bb Qd9h8s 9s6c2d. Money: $6 at the very most. If the price of the first shows that 8 do not fit, nothing more is solved; sizes and exactness are not cut to make it fit.
2. Limits as before, 1.5% turned and 0.3% large, with one standard error added, judged once, "fine" and "wrong" apart. With fewer than 30 marks "wrong" in all, "wrong" counts as not tested and stays off.
   A mark is counted here as one hand class (such as KQo) with one size at one decision of one flop, not as every combination of suits. All 8 flops have to be there.
3. The 5% line of part 1 is about usefulness and not about truth. The main session decided before the result: a "wrong" that is true but rare may go on, because the user asked for sizes to be graded.
4. None of the 8 was used or looked at before with other sizes or other ranges. What was counted on stored flops of these pots was only how often marks appear, from their own files.

**Judged once on sizes, 31 December 2026** (part 3: 8 flops, all there, each to 0.1% of the pot). In % of the marks:

| | Flops with it | Marks (hand class, size, decision) | Marked | Turned | Large | Verdict |
|---|---|---|---|---|---|---|
| wrong | 8 of 8 | 101 (30 were asked for) | 2.5 | 0.00 | 0.00 | passes; rare, and on all the same by the decision of part 3 |
| fine | 8 of 8 | 1,360 | 44.0 | 0.00 | 0.00 | passes |

**Is a score of nothing turned believable?** Looked at after the count:
- The two solves of a flop differ: other values, other plays. The loss of a size moved by 0.07 to 0.20% of the pot on average and by up to 6.4% for single hands.
- The half pot is no bystander. On utg-bb 9s6c2d it takes 69% of the bets, on co-bb 8h5d5c 54%, on btn-bb 4s3h2h 40%; on the ace-high and the all-high flop 1 to 3%.
- Even so no size called fine loses more than 0.36% of the pot there (0.5% would have counted against it). Values are stored in steps of 0.01 bb, about 0.2% of these pots.
- Where the rule says "cannot tell" or "wrong", 8 to 41% of the sizes really are worse there. So the silence is needed: those must not be shown as right.

**What this does not show**
- That a third or three quarters is *the* best size. Where a half pot is offered the solver often prefers it. A mark says only that a size shown is about as good as any, or clearly too big.
- 8 flops, two a pot. With no fault in 8 flops the true share can still be above nothing. The harder of the two tests is the one with other ranges: "fine" in hj-bb alone was over the limit there (1.89, 4 flops).
- Raises, other pots, other depths, opens far from 2.5 bb, a second raise size, opponents who play far from the solution.

**Checks and cost.** The menu "four" was added to the library program (`package.py`); btn-bb4 Jh7s4s solved on the Mac and on Modal is the same in every number. $4.07 by Modal's report of the $6 allowed, nothing billed. One machine was taken away and its flop solved again.
Solves: bot/data/deep-runs/size-flop-2026-12-30 on the Mac.

## Without the source that is mostly ours (January 1, 2027)

`x` (pot-trust) has our own opener and 87 to 93% of our big blind's hands. It turned 0.07% of "fine" and nothing of "wrong", so the test on ranges above leaned on it. The solves are no longer on disk. What follows is from the figures `count.mjs` printed on December 30, by pot and by source; pot by source was not printed, so it is bounds, not a new count. Turned / large, in %:

| | Flops with it | As printed, with `x` | Without `x` (at most 1.5 times that, for `x` cannot be under 0) | |
|---|---|---|---|---|
| fine, all pots | 17 | 1.16 +- 0.20 / 0.07 | 1.71 / 0.10; `dec23` 2.14 +- 0.38 / 0.20, `long` 1.27 +- 0.32 / 0.00 | **fails** |
| fine, BTN | 5 of 5 | 0.56 +- 0.15 / 0.00 | at most 0.84 +- 0.23 / 0.00 | **passes** as a mean |
| fine, CO | 4 | 1.07 +- 0.27 / 0.06 | at most 1.61 / 0.09 | not shown to pass |
| fine, HJ | 4 | 1.89 +- 0.40 / 0.18 | 1.89 or more | fails |
| fine, UTG | 4 | 1.26 +- 0.51 / 0.04 | at most 1.89 / 0.06 | not shown to pass |
| wrong, all pots | 14 | 0.13 +- 0.09 / the same | 0.19 / 0.19; each of the two 0.19 +- 0.19 | large misses with its error |
| wrong, BTN | **2 of 5** | 0.00 / 0.00 | 0.00 / 0.00 in both | nothing false, but two flops |

For BTN "fine" one source alone cannot be told: it is at most 1.68 (if the other had none). The pots one by one had no verdict in the plan, so this is a look back and not a test laid down beforehand.

**Decided by the coordinator, January 1, 2027:** BTN keeps "fine", "wrong" goes off everywhere. "Fine" therefore stands on a bound worked out afterwards, from five flops and two sources, and **a proper test is owed**: new flops, all six sources of `BLIND-CALLS-PLAN.md`, "fine" alone, 1.5% turned and 0.3% large with one standard error. `blind-calls/judge.py --sizes` counts it. The button's flops need 12 to 14 GB a solve, so not on this Mac.
