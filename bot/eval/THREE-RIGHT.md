# Can a right answer be confirmed on the three-player flops?

January 1, 2027. From solves already on disk, and one short run. No grade or limit changes. **Nothing here is a test**: every rule below was looked at on the flops it is shown for.

**Short answer.** A solve to 0.5% of the pot will not come out of this Mac. It is also not needed to call a play right. The play that both our solutions make at least half of the time is almost always right in GTOpen's own solve
(0.3% false, limit 1.5), and that would give 57% of plays a grade (40 needed). Two things are still unproven: other starting ranges, which is what sank the three-player rivers, and flops the rule has not seen.
The first can be tested here in about 50 processor hours. The second cannot be tested independently on this Mac.

All figures: three players still in, facing a bet, places that come up at least 1% of the time, by weight. "False": called right, but at least 0.5% of the pot behind, made under 15% of the time and not the favourite. Programs and full output: `three-right/`.

**Added the same day: the range test should not be run.** Checked on paper, its two vetoes leave at most 26% of plays graded, and GTOpen's charts do not have this pot. See `THREE-RIGHT-PLAN.md`, which replaces the test described in part 2.

## 1. Why the solver's own play has no mark

**By construction, not by a measured error.** On these flops `gradeAll()` in `model.js` knows "mistake" and "open", nothing else. Only the wrong marks were ever tested, so nothing else was allowed.

**The error sits in few hands** (GTOpen's prices against our flop play, `rule.txt`, part 3): the mean loss at a decision is 0.3 to 0.9% of the pot, the worst 10% of hands hold 64 to 83% of it, and 67 to 75% of hands lose under 0.1%.

**Does a play that is ahead by X stay ahead?** Ahead on four turn cards of one solution; share of hands where it costs 0.5% of the pot or more by another judge, the eight marked flops:

| ahead by, % of the pot | 0-1 | 1-2 | 2-3 | 3-5 | 5-8 | 8-12 | 12-20 | over 20 |
|---|---|---|---|---|---|---|---|---|
| other solution, same four turn cards | 29 | 17 | 11 | 8 | 4.5 | 2.2 | 0.5 | 0.1 |
| **same** solution, other four turn cards | 46 | 42 | 41 | 37 | 30 | 21 | 11 | 4.2 |
| other solution, other four turn cards | 46 | 42 | 39 | 37 | 30 | 22 | 11 | 4.1 |
| best in both solutions on all eight cards, then GTOpen held to our flop play | 44 | 30 | 23 | 20 | 12 | 8 | 2.5 | 0.5 |

- Changing the turn cards does all the harm; changing the solution on top adds nothing. **The price of a play is uncertain because only 8 of 49 turn cards were judged.** That is why only margins over 20% were safe. On all 19 flops with two solutions it looks the same (`stable.txt`).
- **The two seeds agree far more with each other than with the truth.** Their mixes lie 2.5% apart, and both lie 10 to 15% from GTOpen's (`rounds.txt`). What they share cannot be seen by comparing them. So "ahead by more than the seeds differ" is a weak safeguard.

## 2. A rule for "right"

Right: the kind of play (fold, call, raise) that both solutions make at least half of the time. Marks for mistakes stay as they are. Not graded: the size of a raise, and second choices.

| Extra condition: our judge, in both solutions, has it | hands whose best play is named | plays with a grade | false by GTOpen's own solve | of those, 2.5% of the pot or more | false against our flop play held | 2.5% or more |
|---|---|---|---|---|---|---|
| none | 98% | 57% | 0.31% | 0.07% | 16.2% | 8.1% |
| at most 2% behind | 81% | 51% | 0.10% | 0.02% | 8.4% | 3.1% |
| ahead | 68% | 47% | 0.02% | 0.01% | 5.6% | 1.9% |
| ahead by 3% | 52% | 41% | 0.01% | 0.01% | 2.8% | 1.1% |
| ahead by 8% | 36% | 36% | 0.02% | 0.01% | 0.8% | 0.5% |
| limit | | 40% | 1.5% | 0.3% | | |

- **GTOpen's own solve** started from nothing and reached 0.28%. It exists for AhTh6s and AhJd3d only. Js8s4c missed its goal (0.34%) and gives 0.70 / 0.08% without a condition.
- **It is not a test that anything passes:** calling the other plays right is false in 80 to 82%. Where the next play is within 5% of the pot: 0.6 to 0.9% false. Where ours makes it only 50 to 80% of the time: 1.1 to 2.1%.
- **The last two columns are bad, and must not be hidden.** There the other players keep to our slightly wrong flop play, and a hand can gain by leaving its own. This says our play is not finished hand by hand.
  It does not say that the play is wrong against good opponents; for a fundamentals trainer the free solve is the fitting truth. But whoever wants both has no rule: where both limits hold, under 40% of plays have a grade.
- About two in three of the named plays are folds.
- **Before a bet** (check or bet) the same rule without a condition names 98% of hands, 0.48 to 0.58% false, 0.01 to 0.07% at a large cost. Of the named bets alone 1.6 to 1.9% are false. Today these places have no mark at all.

**I would take "at most 2% behind by our judge".** It was picked after seeing this table.

### The test it needs

**Ranges (possible here).** The eight marked flops. None was ever solved with other ranges, so this part is unseen for all eight.
- Solve each with the ranges of December 23, `blueprint-next`, night4 and GTOpen's preflop charts: 17,000 rounds, same bets, one seed. First check that all four have this line.
- December 23 and night4 may veto (no grade where the play is not right there). `next` and GTOpen's charts are the judges and have no say, as in `THREEBET-AGREE.md`.
- Each judge by itself: at most 1.5% of the grades turned, at most 0.3% at 2.5% of the pot or more, at most 10% of the "wrong" false, at least 40% of plays graded. The first two also for the mean of the judges plus one standard error over flops. Wrong marks also keep their own limit of 5%.
- **Stop after two flops** (JhTh9c and KcTc7d) if either judge is over twice a limit. No second rule on these flops.
- **Time:** 4.1 minutes of processor time per 1,000 rounds (measured today), so 1.1 h a solve, and 0.45 h for the prices. Four solves a flop: **6 h a flop, 50 h for eight.** On five free cores 10 to 12 hours, the first two flops about 3. About 0.65 GB a solve, so 3.3 GB with five.
- The risk is real: on three-player rivers 3.0% turned and 2.8% at a large cost.

**The rule itself on new flops (not possible here).** It needs free solves of flops that did not choose it: JhTh9c, Qs9c4c, KcTc7d, KhJsTd, JcTd4c. GTOpen needs 147 GB for one; this Mac has 16. On a rented card that was about $4 to $6 a flop.
Our own solver cannot stand in, because both seeds share its error. Without this, a pass on ranges would rest on two free solves, both already seen. Whether that is enough is a decision, not a result.

**More flops later:** two solutions with judge and prices 11 h, other ranges 6 h: about 17 processor hours each, and of the last ten tried four failed.

## 3. What limits the solver

The marked flops do not come from `multi.rs`. They come from `whole.rs` (branch `three-way-flops`): whole ranges, nothing drawn but the cards to come, every hand by itself on flop and turn. `multi.rs` draws 48 deals a round and puts later hands into 200 groups.
At equal time it was clearly worse (worst player 1.8 to 2.1% against 0.1 to 1.1% of the pot). It still makes the stand-in prices for the 41 turn cards that are not judged.

What our flop play gives up by GTOpen's own prices, mean over decisions, % of the pot:

| rounds | 250 | 500 | 1,000 | 8,500 | 12,750 | 17,000 |
|---|---|---|---|---|---|---|
| AhTh6s | 0.62 | 0.45 | 0.34 | | | 0.140 |
| AhJd3d | | | | 0.134 | 0.125 | 0.120 |

- **Noise: no.** The mean of two seeds is no better than one (0.120 and 0.120).
- **Rounds: little left.** From 8,500 to 17,000 the loss falls by 10%. At that pace cutting it to a third is out of reach; even at the better pace of AhTh6s that takes about 35 times the rounds, 40 hours a solve. (By our exact judge Th8s2s did halve its flop loss with twice the rounds, so this is not the same on every flop.)
- **Averaging: little.** Leaving out the first half of the rounds gives 0.116 for 0.120.
- **Rivers: the suspect, not shown.** What is left is shared by both seeds, and the sharing on rivers is the largest simplification: 40 groups of hands, one play for all rivers of a kind. 100 groups instead of 40, after only 250 rounds: 0.67 against 0.62, no gain, and far too early to tell. The run was stopped there because the Mac was overloaded.
- **Number of sizes:** ours and GTOpen's have the same bets, so it is no part of this gap. What more sizes would change is not known.

**The two changes with the best return**
1. **Judge more turn cards, not more rounds.** Part 1 shows that the eight cards are the weak link of every price. All 49 cost about 20 h more a solution (half an hour a card), 40 h a flop. Too dear for all eight, and it mends the prices, not the play.
2. **Finer rivers,** if they are the cause. Measurement to settle it: AhTh6s, 8,500 rounds with 40 and with 100 groups, one thread each: about 0.6 and 0.8 h. If 100 is not at least a fifth better by `rounds.mjs`, leave it.

Neither is needed for the rule in part 2, which goes by how often a play is made.

## Kept here

`free-*.txt.gz`: GTOpen's three own solves, hand by hand. Their full files were only in a temporary folder; they are for comparison and must not ship. The two solutions of each flop lie in `bot/data/cache/threeway` of the worktree that made them, most of them nowhere else.
