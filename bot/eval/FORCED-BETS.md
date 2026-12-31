# Three-way flops: can a small forced share teach the answers to bets nobody makes?

Limits written down on 31 December 2026 before anything on Js8s4c was measured this way.

**The question.** What a bet costs that the range hardly ever makes hangs on how the others answer it, and a solution hardly learns that: nobody ever has to answer.
GTOpen's own solve of Js8s4c prices 8c8h and 8c8d (big blind, after one check, a bet of 125%) at 0.2% of the pot; our two solutions said 17 to 23%. The big blind's raise after check,
check, a bet of 125% and a fold costs 11% there in the middle, and 32% with everybody held to our flop play. If our solve learned these answers, the marks could be right by themselves.

**The change** (`Options::force` in `bot/src/whole.rs`). While solving, every hand makes every bet and raise on the flop at least 1% of the time. Turns and rivers are as before. The others
learn against that. The play given out, and the regrets, are of the free part alone, so the forced share is not in what is shown. With `force` 0 the solver does exactly what it did.

**The run.** Js8s4c, button raise and both blinds call, the app's ranges, bets of 33, 75 and 125%, one raise of 75%, 17,000 rounds, seeds 1 and 2, `force` 0.01. The control is the two solutions the app has.

**The price** (`bot/exact/examples/heal.rs`, `price`). The same for all four plays. The flop play before the decision and all flop play of the others is fixed, with 1% of every bet in it. The player's own
later play and every turn and river are learned anew, 2,500 rounds, prices from the second half. The price of an action is how far it is behind the best one. This is not the exact judge.

**Held against** the prices of GTOpen's free solve (best later play), which stopped at 0.336% where 0.3% was asked for. It is a yardstick, not the truth: answers to a bet nobody makes are open there too.

**Limits.** It heals the cause only if all four hold, for both seeds:
1. 8c8h and 8c8d, bet of 125% after one check: under 5% of the pot.
2. The raise at 0.0.3.0, over its 160 hands that had a mark: our price is within 5 points of the free solve's in the middle (median of the distances), and that is at most half the control's distance.
3. Over the 907 hands that had a mark on a rare bet or raise (0, 0.0.2.1, 0.0.3.0 and 3): of those that our price puts at 20% or more, at most 1% are under 10% in the free solve.
4. The play is not worse: what one player can win by changing only the flop play, everything after it learned anew by the same solver (`HOLD=100g`), is for no player more than 0.2 points above the control's of the same seed.
If one fails, nothing changes in the app. If all hold, that is a reason for a test on other flops and with the exact judge, not for a mark. No other share than 1% is tried after the fact to pass.

# Results (31 December 2026): it does not heal the cause

All four limits fail, for both seeds. "Now" is the control. In % of the pot, seed 1 / seed 2.

| limit | now | with the forced share | asked for | |
|---|---|---|---|---|
| 1. 8c8h | 14.3 / 8.0 | 13.8 / 10.5 | under 5 | fails |
| 1. 8c8d | 14.6 / 7.1 | 12.3 / 10.2 | under 5 | fails |
| 2. raise at 0.0.3.0, distance to the free price in the middle | 30.2 / 32.1 | 70.0 / 68.8 | at most 5, and half of now | fails, further away |
| 3. of our prices of 20 or more, under 10 free | 8.4 / 8.3 | 8.2 / 8.2 | at most 1 | fails |
| 4. most one player can win on the flop (SB, BB, BTN) | 5.2, 5.3, 5.4 / 5.4, 5.5, 5.2 | 7.1, 17.8, 7.0 / 7.1, 16.7, 6.8 | at most 0.2 more | fails |

**Why.** The others do learn to answer, but the answer goes the wrong way for this purpose. A forced bet comes from every hand alike, so it is mostly a weak hand, and the others call it more. The button calls the
big blind's raise at 0.0.3.0 with 33 to 35% instead of 22 to 23%; in GTOpen's free solve it is 19%. A weak hand then loses more by raising: the price in the middle goes from 41 to 43% up to 78 to 80%, where the free solve has 11%.
After one check the button's calls do come near the free solve's (29% against 24% now, 32% free), and 8c8h and 8c8d still cost 10 to 14%. So how often the button calls does not explain that price by itself.

**What it means.** The price of a bet nobody makes depends on which hands the others think are making it, and equilibrium play does not say. Another way of forcing it (the hands that lose least by it) would give yet another
price. More solving does not settle it. So it is right that such marks need several prices that agree, or stay out.

**How far this can be trusted.** One flop, one share (1%), two seeds. The price here is not the exact judge; on the control it is in the same range or below (0.0.3.0: 41 to 43 here, 66 to 74 by the judge). The free solve stopped
just short of its target. The figures for limit 4 are far too high in all rows (the exact judge has about 1% for the app's play): turns that the shown play never reaches are not learned in that check, and there are more of
those after the forced share is taken out. So limit 4 fails as written, but it does not prove that the play is worse. The other three decide without it.

Nothing changes in the app. `Options::force` stays on this branch only, and is 0 unless set.
