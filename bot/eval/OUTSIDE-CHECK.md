# Our solver against published values of another one

Written before anything was solved (30 December 2026). Results are added below the line at the end.

Our solver measures itself: how much a perfect opponent would win against its answer. That cannot see a wrong rule: a wrong
hand rank or a card that is not removed gives a perfect answer to another game. GTOpen
(github.com/MatthewPDingle/GTOpen, Apache-2.0) publishes what nine heads-up spots are worth. Its code shares nothing with ours.
Only its own column is used. Nothing of it is built or run here; the spots come from `tools/compare_solver/compare.mjs`, the values
from `docs/checked_against.md`, the betting rules from `docs/technical_reference.md` and `crates/solver/src/tree.rs` (all read on
30 December 2026).

## Spots

Two pairs of ranges. **Open**: the big blind called a raise of the button. **3-bet**: the big blind raised again and was called.
The exact text of the ranges is in `bot/examples/outside.rs`. x = times the bet, a = all-in, other numbers are % of the pot.

| Spot | Ranges | Board | Pot | Stacks | Flop: bet, raise | Turn | River | Theirs, first player | Their gap |
|---|---|---|---|---|---|---|---|---|---|
| river | open | Ts7h2c5dKs | 2000 | 6000 | | | 50 100 a, 2.5x a | 782.46 | 0.093% |
| river, 3-bet | 3-bet | QhJh4c4s9d | 4000 | 7000 | | | 33 75 a, 50 a | 2214.14 | 0.095% |
| turn | open | Td9d6hQc | 2000 | 9000 | | 60 120, 2.5x | 50 100, 2.5x | 829.75 | 0.094% |
| turn, rake 5% up to 300 | open | Td9d6hQc | 2000 | 9000 | | 60 120, 2.5x | 50 100, 2.5x | 757.22 | 0.095% |
| turn, 3-bet | 3-bet | As8s3s8d | 2200 | 8900 | | 33 75, 60 | 33 75 a, 60 a | 1414.52 | 0.098% |
| flop, 3-bet | 3-bet | AhTd4d | 2200 | 8900 | 33, 2.5x | 66, 2.5x | 66 a, a | 1753.47 | 0.096% |
| flop, 3-bet, one suit | 3-bet | Qs8s3s | 2200 | 8900 | 33 75, 2.5x | 66, 2.5x | 66, a | 1336.58 | 0.095% |
| flop | open | Ks7h2d | 550 | 9750 | 33 75, 2.5x | 75, 2.5x | 75, a | 178.45 | 0.098% |
| flop, paired | open | 8h8d3c | 550 | 9750 | 33, 2.5x | 75 150, 2.5x | 75, a | 158.19 | 0.097% |

## Matching the bets

| Rule | Theirs | Ours as shipped | Here |
|---|---|---|---|
| Bet of x% | of the pot | the same | the same |
| Raise of x% | x% of the pot after the call, on top of the bet | the same | the same |
| Raise "2.5x" | 2.5 times the bet, as a total | not there | added |
| All-in | only where the list has "a", or a size reaches the stack | also whenever the stack is small for the pot | only as listed |
| A size near the stack | stays (threshold 100%) | over 67% of the stack becomes all-in | stays |
| Smallest raise | the last raise again | the same, and at least 1 bb | the same; the 1 bb never counts here |
| Number of raises | 20 | 3 | no limit in reach |
| Leading into the player who bet last on the street before | no size given ("donk" is empty), so the first player can only check | any size | only check |
| Rake | 5% of the matched pot up to 300, also when somebody folds | the same rule | the same |
| Money | any fraction | whole chips | whole chips, with every amount times 100, so rounding is at most 0.01 of their chips |

The fourth last rule is easy to miss: it holds on turns and rivers after the second player bet and was called, not after a street
that was checked through.

The additions are a mode of the tree builder that only this check turns on (`allin_spr` below zero); without it no tree changes.
If a menu turns out not to be matched, the spot is reported and not counted.

## What is compared, and the pass line

The value of the whole spot for the first player, in chips, the pot counted as belonging to nobody, both sides playing
their answer. Both sides stop at 0.1% of the pot from perfect (the mean of what each player could gain: both programs define it so).

- **Pass: at most 0.2% of the pot apart**, in each chip game. Without rake every equilibrium has the same value. An answer with gap
  g is off by at most 2g, and in practice by much less, so 0.2% is a real test and not a certainty.
- **Looked into anyway: more than 0.05% apart.** Such a spot is solved on to 0.02% to see whether the difference shrinks.
- The turn with rake can have equilibria of different value. Its difference is reported on its own and does not count.
- How often each first action is played is shown and is no test: equal answers may mix differently.
- A fail is looked into in this order: tree (amounts and number of decisions), card removal, hand ranks, rake, all-in run-outs.

Order: rivers, turns, flops. Flops only if the tables fit beside the other work on this Mac; what is left out is named.

---

# Second part: our own spots, and the marks of the app

Also written before anything of it was solved (30 December, after the user asked for GTOpen to be installed). GTOpen v1.132.2 now runs on
this Mac as a program of its own (`solve-cli upi`); its answers are only compared with ours and go nowhere else. The nine spots above are
also solved with it here, to see that it still says what it published.

**Spots.** Drawn by a fixed seed, not picked: one stored flop each from btn-bb, co-bb, utg-bb, sb-bb, btn-bb3 and co-btn3; a line to the turn made of
actions the range takes at least 10% of the time, drawn as often as they are played; any turn card. That gives **6 turns**. Behind each a line and a river card
drawn the same way: **6 rivers**. Ranges, pot, stacks, rake and sizes are those the app itself sends to its solver, and the app's own
answer (its engine, its accuracy: 0.2% on turns, 0.01% on rivers) is what is judged. **Flops**: one drawn from each of co-btn4, btn-bb34, co-bb34
and btn-bb3, our stored answer against GTOpen's at 0.1%; those that need more than 4 GB in 16-bit numbers are left out and named.

**Same tree.** GTOpen gets every bet of our tree one by one (`add_line`), amounts in hundredths of a big blind, so no rule about sizes can differ.

**Solved** by GTOpen as exactly as the app does, and again finer (0.05% on turns, 0.005% on rivers). The app's engine also solves each spot at the finer
accuracy. That is the yardstick: marks that turn against our own finer answer come from stopping early and not from a difference
between the programs.

**What is counted**, with `grade()` of today and the definitions of LATER-STREETS.md: of all marks the app gives (every play of every hand, by how often it
comes up, decisions from 1% on), the share that is **wrong if GTOpen's answer is the truth**: called wrong but it is GTOpen's favourite, or played by it 15% of the time,
or loses under 1.5% there; or called right but none of these. On flops the same by kind of play, as the app grades them. Beside it: such marks that cost 2.5% of the pot or more, and how often the play the app
names as best is one GTOpen loses 1.5% or more with.

**Limits**
1. Value of the game: apart by at most twice the larger gap of the two, in % of the pot. These spots have rake, so two values are possible in theory; one that fails is solved again without rake before anything is said.
2. Hand by hand, finer answers: at most 0.5% of the pot on average. The largest is shown.
3. Marks wrong by GTOpen's finer answer: at most 1% of those given (the limit of LATER-STREETS.md), at most 0.3% at a large cost, on turns, rivers and flops each.
4. Not more than half a point above the yardstick. If it is, the programs differ, whatever limit 3 says.

---
# Results, 31 December 2026

**The nine published spots, to under 0.1% of the pot.** Limit: 0.2% apart.

| Spot | Ours (gap) | Theirs, published | Apart, of the pot | GTOpen run here |
|---|---|---|---|---|
| river | 782.77 (0.081%) | 782.46 | 0.016% | 782.51 |
| river, 3-bet | 2214.04 (0.082%) | 2214.14 | 0.002% | 2214.21 |
| turn | 829.77 (0.094%) | 829.75 | 0.001% | 829.76 |
| turn, rake (not counted) | 757.06 (0.090%) | 757.22 | 0.008% | 757.16 |
| turn, 3-bet | 1414.44 (0.090%) | 1414.52 | 0.004% | 1414.54 |
| flop, 3-bet | 1753.46 (0.077%) | 1753.47 | 0.0002% | 1753.48 |
| flop, 3-bet, one suit | 1336.63 (0.098%) | 1336.58 | 0.002% | 1336.59 |
| flop | 178.47 (0.093%) | 178.45 | 0.003% | 178.44 |
| flop, paired | 158.18 (0.092%) | 158.19 | 0.002% | 158.20 (0.140%) |

All eight that count pass, and the ninth agrees as well. GTOpen here went to 0.1%, but for the paired flop, which ran out of its 1500 seconds. First actions agree too: the largest difference is 2.0 points (river, 3-bet, 2000: 23.7% and 21.7%).

**Our own spots: value.** Limits 1 and 2 are met on all sixteen.

| | Spots | Value apart, most | Both finer | Hand by hand, mean, both finer |
|---|---|---|---|---|
| Turns | 6 | 0.041% | 0.008% | 0.06% |
| Rivers | 6 | 0.009% | 0.004% | 0.03% |
| Stored flops | 4 | 0.019% | | 0.11% (at 0.1%) |

GTOpen's whole play of the twelve turns and rivers was also put into our solver (`Solver::set_play`, `held`). Our count of its distance from perfect and of its values agrees with
its own. So the rules are the same in both: hand ranks, cards removed, pots, all-ins.

**Our own spots: marks by the lines of the app** (`outside-lines-now.mjs`; truth: GTOpen with every play followed up well, turns and rivers finer, flops to 0.1%).
Every play offered to every hand counts, by how often the hand gets there, so plays nobody would think of are in it.

| | Live (797e6dc3) turn | Live river | Next (dfc20f83) turn | Next river | Stored flops, both |
|---|---|---|---|---|---|
| Called wrong, but fine by GTOpen | 0.08% | 0.00% | 0.08% | 0.00% | 0.63% |
| ... without plays the range makes under 0.1% | 0.00% | 0.00% | 0.00% | 0.00% | 0.66% |
| Called right, but wrong by GTOpen | 0.01% | 0.00% | 0.00% | 0.00% | 0.00% |
| All marks turned (large) | 0.03% (0.03%) | 0.00% | 0.03% (0.02%) | 0.00% | 0.16% (0.05%) |
| Marks kept, of all plays | 62% | 61% | 72% | 42% | 79% |
| ... the same without those rare plays | 53% | 50% | 61% | 36% | 55% |
| Marks counted | 17,968 | 13,557 | 19,599 | 10,835 | 9,814 |

- Sizes of a turn bet, next release (2,109 marks, 24% of the sizes offered): called the wrong size, but fine: 0.00%. Called the right size, but not: 0.32%. None large. Fine means under 0.5% behind, as in SIZE-LATE.md.
- In the next release a right bet whose size is left open counts as a mark on the play; that is why more marks are kept on turns. One of the six rivers has no marks there (the first player bet the turn).
- **This tests the solver, not the poker.** Both programs were given our ranges and our bet sizes. What other ranges or more sizes change is in SIZE-LATE.md and RIVER-RIGHT.md, and is far more than this.
- These spots helped to look at lines before (`outside-lines.mjs`), but the lines of the app were not chosen on them.

**The limits written down first, with the line of 1.5% that this branch had.** Limits: 1% wrong, 0.3% large, half a point above the yardstick.

| Truth | Turns | Rivers | Stored flops |
|---|---|---|---|
| our own finer answer (the yardstick) | 2.16% (0.05%) | 0.40% (0.00%) | |
| GTOpen finer, every play followed up well | 2.41% (0.22%) | 0.86% (0.18%) | |
| GTOpen, its own values | 0.67% (0.07%), finer | 0.48% (0.01%), finer | 0.05% (0.05%) |

- **With 1.5% turns missed limit 3**, by our own finer answer too: the app stops at 0.2%. Rivers and flops met it. Limit 4 was met. The 4% in use now cures it.
- GTOpen's own values follow a play up with its own average, which is hardly trained behind plays it never makes, so they look too bad and "wrong" is confirmed too easily. That is why the second row was added, after the first count was seen.
- The second row can be too hard: how the other player answers a bet that nobody makes is not settled by a perfect solution (`outside-rare.mjs`, after the fact).

The stored flops here are the four 3-bet and 4-bet ones, solved a second time for this (0.08 to 0.09%). By GTOpen's own values, the first count, 0.22% of the "wrong" ones were fine.
In the first count one of them (btn-bb3-Jc7d6d) had stopped at 0.121%: the Mac was paused during it and the time ran out.

Not checked: three players; single-raised pots, see the third part; turns and rivers behind other lines than the twelve; whether the ranges themselves are right.
The pace of learning moved to branch early-rounds (bot/eval/EARLY-ROUNDS.md).

---

# Third part: stored flops of single-raised pots

Written on 31 December 2026 before anything of it was solved. Only the draw and the size of the trees were looked at.

**Spots.** Two stored flops each of btn-bb, co-bb, hj-bb and utg-bb, drawn with seeds 4000 to 4003 from the sorted list (`outside-draw.mjs`). Pot 5.5, stacks 97.5, the stored ranges, rake and
sizes (three on every street, one raise size, two raises), 668 lines, given to GTOpen one by one. None is exchanged for another one, whatever it needs.

| Flop | GTOpen needs, 16-bit |
|---|---|
| btn-bb 8h7d2c | 21.7 GB |
| btn-bb Qh8h4s | 21.4 GB |
| co-bb Ts7h6h | 15.9 GB |
| co-bb AcJsTs | 14.8 GB |
| hj-bb Ad9h3s | 12.8 GB |
| hj-bb 9c7h2h | 13.5 GB |
| utg-bb ThTc6c | 10.8 GB |
| utg-bb KcJc6c | 10.5 GB |

**Solved** by GTOpen to 0.1% of the pot, as exactly as the stored flops are.

**Counted** as in the second part, by kind of play, at the lines of release 80dd95b1 (live since 03:50): a seldom play is wrong from 6% for utg-bb, hj-bb and co-bb, from 1.5% for btn-bb.
Truth: GTOpen's play, every action followed up as well as can be (its library has a best reply from any decision on, `traverse_br`), and beside it its own values. The first one decides.

**Limits**, for each of the four pots and for all together: at most 1% of the marks wrong, at most 0.3% at a large cost (2.5% of the pot); value of the game apart by at most twice the larger gap;
hand by hand at most 0.5% of the pot on average. All with and without plays the range makes under 0.1%; the figure with them decides. Two flops a pot can show a fault but not prove a pot good.
A pot that fails: the marks are named, and the line that would cure it is given, to be judged on other flops.

None of the eight fits on this Mac (16 GB), so they are solved on Modal (`outside-cloud/`): GTOpen v1.132.2 unchanged, with one program added that solves the tree and works out the best replies. On two turns its values equal
those of our own `outside held` from the same play, to the last digit shown, 5,919 of them.

## Before the first btn-bb flop is solved (31 December, 05:25)

Known by now: the four flops of utg-bb and hj-bb, none of whose marks turns at 6%. Counted for once with a line of 1.5% they would have 1.14% of the marks wrong, nearly all of them bets of the big blind into the raiser,
which the range makes 0 to 1% of the time. btn-bb has that line of 1.5%. So its two flops come before co-bb, and this is what follows from them, whatever they say:

1. **Limits, as above**, with every play followed up well, all plays counted, for the two flops together: at most 1% of the marks wrong, at most 0.3% at a large cost. **New, and set now:** of the marks that say "wrong" at most
   5% are fine by GTOpen (the limit of SIZE-LATE.md for them). Each flop is shown by itself as well.
2. **Met:** nothing is changed. It is said that two flops cannot prove a pot of 582 stored flops, and how near the limit they came.
3. **Missed:** these lines for "wrong" are compared on the two flops, and no others:
   a. a wider one for all seldom plays of btn-bb: 2.0, 2.5, 3.0, 4.0 or 6.0%;
   b. the same five, but only for a bet of the big blind into the raiser at the first decision; everything else keeps 1.5%.
   Taken is the narrowest that meets all three limits with a third to spare (0.67%, 0.2%, 3.3%), b before a where both do, because it takes fewer marks away.
4. **Proof:** the line taken is counted once on two other stored btn-bb flops, the next two of the draw with seed 4000, against GTOpen if there is money, else against our own solver to 0.03% (which then only tests
   stopping early and not another program; that is said). Limits as in 1. If it fails there, it is not tuned again on them.
5. A mend only takes marks away: "wrong" may become no mark, never "right". How bad a play is said to be, and which play is best, stay as they are.
6. The other pots with the 1.5% line (3-bet and 4-bet pots, sb-bb) are judged by their own flops, not by these.

**06:45, before the second btn-bb flop is judged:** Qh8h4s reached 0.099%. 8h7d2c got a machine that took twice as long and ran out of its time at 0.30%, not the 0.1% this plan asks for, so that answer does not count, though none
of the limits was missed with it (0.27% of the marks of the two together, 1.6% of the "wrong" ones). It is solved again, and a machine that needs more than 72 s for 25 rounds is given back. Its money comes before co-bb, as the order has it.

## Results, 31 December 2026

Marks at the lines of 80dd95b1, every play followed up well. "Wrong but fine" is the share of the plays called wrong.

| Pot | Flop | GTOpen's gap | Value apart | Hand by hand | Marks | All wrong (large) | "Wrong" but fine |
|---|---|---|---|---|---|---|---|
| utg-bb, 6% | KcJc6c | 0.098% | 0.001% | 0.11% | 2,355 | 0.00% | 0.00% |
| utg-bb, 6% | ThTc6c | 0.096% | 0.006% | 0.19% | 3,154 | 0.00% | 0.00% |
| hj-bb, 6% | Ad9h3s, 9c7h2h | 0.102% (*), 0.096% | 0.007%, 0.001% | 0.09%, 0.10% | 9,438 | 0.00% | 0.00% |
| btn-bb, 1.5% | Qh8h4s | 0.099% | 0.002% | 0.07% | 4,929 | 0.44% (0.00%) | 2.25% |
| btn-bb, 1.5% | 8h7d2c | 0.104% (*) | 0.002% | 0.09% | 4,831 | 0.00% | 0.0% |
| btn-bb, 1.5% | both | | | | 9,760 | 0.23% (0.00%) | 1.36% |
| co-bb, 6% | AcJsTs, Ts7h6h | 0.099%, 0.098% | 0.000%, 0.003% | 0.10%, 0.09% | 8,610 | 0.00% | 0.00% |
| **all four pots** | eight | | | | 33,317 | 0.05% (0.00%) | 0.49% |

- **utg-bb, hj-bb and co-bb meet all limits for the marks**, on two flops each. No mark turned, by GTOpen's own values either.
- (*) **A hair above the 0.1% the plan asks for**, so for these two flops that point of the plan is not met: the time ran out first. Nothing seems to hang on it. No mark turned on either flop, and even with the first, much rougher
  answer to 8h7d2c (0.30%) btn-bb stays inside every limit.
- **btn-bb stays inside all limits for the marks** on the two flops together, with room to spare: 0.23% of 1%, 0.00% of 0.3%, 1.36% of 5%. So by the rules above nothing is changed and no other line was tried. The marks that turn on Qh8h4s are twelve:
  ace-jack without a heart (four hands, three sizes), with which the big blind bets into the raiser: said to lose 1.6%, followed up well 1.4%. The line between fine and wrong is 1.5%.
- co-bb counted for once with a line of 1.5% instead of 6%: 0.03% of the "wrong" marks would be fine. Decides nothing.
- Two flops a pot can show a fault but not prove a pot good.
- 8h7d2c was solved twice. The first answer, stopped by its time at 0.30%, does not count (0.27% and 1.62% for the two flops with it). Four starts between them were given back because the machine was too slow.
- What a wider line for the big blind's rare first bets would have touched, counted on all 582 stored btn-bb flops: bets at the first decision in a size the range makes under 3% of the time, called wrong for 1.5 to 2.5%, are
  67,813 marks, 3.28% of all marks and 18.2% of those that say "wrong", on 544 flops.
- Used in all: $3.10 by the own count of every start, billed $0.00.

---

# Fourth part: four more stored flops

Written on 31 December 2026, 08:40, before any of them was solved. Only the draw and the size of the trees were looked at.

**The draw** (`outside-draw-more.mjs`). Kinds of board as in Study: high card (ace, king, queen or jack, low), suits, shape. The first two button flops were low and queen-high.
- btn-bb: the draw of seed 4000 goes on. The third flop is the next one with a high card of a kind not had yet; the fourth the same, and paired or of one suit. That gives **Kc8c4d** and **Ad8d4d**.
- sb-bb (seed 4004, 114 stored) and a caller who is not the big blind (seed 4005, all 207 stored flops after a raise to 2.5 bb): the first flop drawn that is not of the same kind in all three ways as 8h7d2c or Qh8h4s.
  That gives **sb-bb Td7c5c** and **utg-co Ts8d7c**.

None is exchanged for another one. GTOpen needs 21.2, 20.9, 21.8 and 6.4 GB. Order: Kc8c4d, Ad8d4d, Td7c5c, Ts8d7c, one at a time, at most two starts each, at most $2.30 together. What the money does not reach is named.

**Solved and counted** as in the third part: to 0.1% of the pot, every play followed up well, all plays counted, lines of 80dd95b1 (1.5% for all four). An answer that stops between 0.1 and 0.11% counts and is named; a rougher one does not count.

**Limits:** at most 1% of the marks wrong, at most 0.3% at a large cost, at most 5% of the marks "wrong" fine by GTOpen; values as in the third part.
1. **btn-bb:** counted over all four flops together, as in "Before the first btn-bb flop is solved". The two new ones are also shown by themselves, because the first two were known when this was written.
   Missed over all four: the steps 3 to 5 written there, with the proof on the next two flops of this draw.
2. **sb-bb and utg-co:** each by its one flop. If one misses a limit, the marks of that pot come off until more is known, and no other line is tried on that flop. utg-co stands for ten pots with such a caller; if it misses, the main session
   decides about the other nine, of which nothing is known then.
3. Met: nothing is changed. One flop can show a fault but not prove a pot good.

These pots differ in one more way: with other good starting hands the marks of sb-bb and of such callers change too often (`pot-trust.md`), so Practice does not deal them by itself. A pass here does not change that.

## Results of the fourth part (31 December 2026)

| Pot | Flop | GTOpen's gap | Value apart | Marks | All wrong (large) | "Wrong" but fine |
|---|---|---|---|---|---|---|
| btn-bb | Kc8c4d | 0.099% | 0.008% | 7,455 | 0.30% (0.00%) | 1.64% |
| btn-bb | Ad8d4d | 0.093% | 0.004% | 8,732 | **1.18%** (0.01%) | **7.76%** |
| btn-bb | the two new ones | | | 16,187 | 0.75% (0.00%) | 4.43% |
| **btn-bb** | **all four, which decides** | | | 25,947 | 0.50% (0.00%) | 2.98% |
| **sb-bb** | Td7c5c | 0.098% | 0.001% | 12,476 | 0.05% (0.00%) | 0.35% |
| **utg-co** | Ts8d7c | 0.097% | 0.025% | 1,699 | 0.53% (0.00%) | 2.24% |

- **All three pots meet all limits**, so by the plan nothing is changed. No play called right was wrong on any flop.
- **Ad8d4d by itself misses two limits.** About 94% of what turned there is one play: king-ten without a diamond betting into the raiser, 1.6% by us and just under 1.5% followed up. See the fifth part.
- On btn-bb and utg-co nearly everything that turned is the first player's first bet on the flop, with hands that never make it. On sb-bb none is.
- By GTOpen's own values at most 0.55% of the "wrong" ones would be fine on any of these flops (Ad8d4d: 0.30%): the count that follows every play up well is the stricter one.

## A line of 2.0% for the first player's first bet, decided after these figures were seen

Not a result of the plan, which was met. The main session decided: on the flop the first player's first bet that is 1.5 to 2.0% of the pot behind gets no grade any more in btn-bb and in the ten pots with a caller who is not the
big blind; from 2.0% on it is wrong as before. It only takes grades away. sb-bb keeps 1.5%: its flop gives no ground for a change, and there it would hit the raiser's continuation bet. Built on branch `lead-line` (LEAD in `menu.js`).

| Pot | Stored | Marks lost, by weight | Questions touched, every hand at every decision |
|---|---|---|---|
| btn-bb | 582 | 2.00% | 1.63% |
| hj-co, hj-btn, co-sb | 24, 24, 12 | 1.59%, 1.50%, 1.59% | 1.50%, 1.40%, 1.38% |
| utg-co, co-btn, utg-hj, utg-btn | 24 each | 1.0 to 1.2% | 0.9 to 1.1% |
| utg-sb, hj-sb, btn-sb | 27, 12, 12 | 0.6 to 0.9% | 0.5 to 0.7% |

With it 0.02% of the marks of the four btn-bb flops are wrong and 0.14% of the "wrong" ones fine (Ad8d4d 0.5%); on utg-co 0.03% and 0.13%. **These figures are no test of the line, because it was chosen on these flops.** For the cold
callers it rests on one flop of one pot.

---

# Fifth part: flops of one suit after the button's raise

Written on 31 December 2026, 09:35, before either of them was solved. Why: Ad8d4d, the only one-suit flop of the four, missed two limits by itself (1.18% of the marks wrong, 7.76% of the "wrong" ones fine).

**The draw:** of the 24 other stored btn-bb flops of one suit the first two with seed 4006 (`outside-draw-more.mjs`): **9c7c5c** and **Qd7d3d**. None is exchanged.

**Solved and counted** as in the fourth part, with the money left of its $2.30; stop at $216 metered, billed $0.00. If the money does not reach both, nothing is decided.
What decides is the count with the lines the app will have: 2.0% for the big blind's first bets, 1.5% for everything else. The count with 1.5% for all is shown beside it.

**Limits, for the two together, all plays, followed up well:** at most 1% of the marks wrong, at most 0.3% at a large cost, at most 5% of the "wrong" ones fine. Ad8d4d is shown beside them and does not count, because it is the reason for this test.
- **Met:** nothing is changed for flops of one suit.
- **Missed, any one of the three:** on all btn-bb flops of one suit a play called wrong for less than 3.0% has no grade until more is known. Nothing becomes right, and no other line is tried on these two flops.
- Two flops can show a fault but cannot prove the other 23 good.

## Results of the fifth part (31 December 2026)

| Flop | GTOpen's gap | Value apart | Marks | All wrong (large) | "Wrong" but fine |
|---|---|---|---|---|---|
| 9c7c5c, 1.5% for all | 0.098% | 0.008% | 7,235 | 0.02% (0.00%) | 0.15% |
| Qd7d3d, 1.5% for all | 0.099% | 0.002% | 5,332 | 0.05% (0.00%) | 0.46% |
| both, 1.5% for all | | | 12,567 | 0.03% (0.00%) | 0.28% |
| **both, with the lines the app will have, which decides** | | | 12,495 | 0.03% (0.00%) | 0.30% |
| Ad8d4d, 1.5% for all, does not count here | 0.093% | 0.004% | 8,732 | 1.18% (0.01%) | 7.76% |

- **Met, by a wide margin. Nothing is changed for flops of one suit.** What Ad8d4d showed was one hand of one flop close to the line, as far as these two can tell.
- None of the marks that turned on these two flops was a first bet, so the new line of 2.0% mends nothing here; it only takes 72 marks away.
- All six btn-bb flops together, 1.5% for all: 38,514 marks, 0.34% wrong, 0.00% large, 2.26% of the "wrong" ones fine.
- In the drill "Playing draws", the only one of Practice's own that can deal the first player's first bet, the new line touches 0.32% of the btn-bb hands with a draw.
- Parts four and five used $1.27 by the own count of every start, everything together $4.37, billed $0.00.

---

# Sixth part: 3-bet pots

Written on 31 December 2026, 11:15, before any of them was solved. Only the draw and the size of the trees were looked at. So far one 3-bet flop after a usual raise was checked (btn-bb3 Jc7d6d, second part) of 814 stored.

**The draw** (`outside-draw-3bet.mjs`). The drill "3-bet pots" deals btn-sb3, btn-bb3 and co-btn3 most (`w` in MATCHUPS), so each of them is a group. The ten others after a raise to 2.5 bb are the fourth group.
Seeds 4007 to 4010, three flops a group; each has a high card of a kind the group has not had yet (Jc7d6d counts as had), and in the fourth group also another pot. None is exchanged. In this order:

| | btn-sb3 | co-btn3 | another pot | btn-bb3 |
|---|---|---|---|---|
| first | QdJs7s | Ts7c6d | hj-bb3 KhKc8c | Tc7s7h |
| then | 3c2d2c | AhJh6h | co-bb3 Ad8c5c | Ad8c5c |
| then | Kc3s2h | Qh8s3s | utg-bb3 9d8h6h | Kd7h6s |

Each needs 1.6 to 2.7 GB. They are solved in this order until the next one could pass $1.50 together; the results do not decide where it stops. One at a time, at most two starts each, the second only after a slow machine; stop at $216 metered, billed $0.00.
What the money does not reach is named.

**Solved and counted** as in the fourth part: GTOpen to 0.1% of the pot, every play followed up well, all plays counted, the app's marks as in next3 at efb784f5 (1.5% for all 3-bet pots). An answer that stops between 0.1 and 0.11% counts and is named;
a rougher one does not count.

**Limits:** at most 1% of the marks wrong, at most 0.3% at a large cost, at most 5% of the marks "wrong" fine by GTOpen.
1. **btn-sb3, co-btn3, btn-bb3:** each pot over its flops of this part together; every flop is also shown by itself. For btn-bb3 the count together with Jc7d6d is shown beside it and does not decide, because that flop was known.
2. **hj-bb3, co-bb3, utg-bb3:** each by its one flop.
3. **Missed, any one of the three:** the marks of that pot on the flop come off until more is known. No other line is tried on these flops. About pots that were not looked at the main session decides.
4. **Met:** nothing is changed. A few flops can show a fault but not prove a pot good.

## Results of the sixth part (31 December 2026)

All twelve flops were solved, one start each, all to under 0.1% of the pot. $0.50 by the own count of every start, everything together $4.87, billed $0.00.

| Pot | Flop | GTOpen's gap | Value apart | Marks | All wrong (large) | "Wrong" but fine |
|---|---|---|---|---|---|---|
| btn-sb3 | QdJs7s | 0.092% | 0.022% | 5,654 | 0.24% (0.00%) | 1.04% |
| btn-sb3 | 3c2d2c | 0.087% | 0.012% | 4,648 | 0.52% (0.00%) | 2.98% |
| btn-sb3 | Kc3s2h | 0.096% | 0.009% | 2,486 | 0.29% (0.00%) | 1.04% |
| **btn-sb3** | **all three, which decides** | | | 12,788 | 0.35% (0.00%) | 1.56% |
| co-btn3 | Ts7c6d | 0.089% | 0.007% | 2,905 | 0.00% (0.00%) | 0.03% |
| co-btn3 | AhJh6h | 0.089% | 0.007% | 2,025 | **1.54%** (0.00%) | **8.48%** |
| co-btn3 | Qh8s3s | 0.091% | 0.001% | 2,674 | 0.04% (0.00%) | 0.11% |
| **co-btn3** | **all three, which decides** | | | 7,604 | 0.48% (0.00%) | 2.47% |
| btn-bb3 | Tc7s7h | 0.092% | 0.001% | 3,258 | 0.16% (0.00%) | 0.52% |
| btn-bb3 | Ad8c5c | 0.098% | 0.020% | 4,435 | 0.05% (0.00%) | 0.34% |
| btn-bb3 | Kd7h6s | 0.092% | 0.000% | 6,670 | 0.03% (0.00%) | 0.19% |
| **btn-bb3** | **all three, which decides** | | | 14,363 | 0.08% (0.00%) | 0.38% |
| btn-bb3 | with Jc7d6d, does not decide | | | 18,863 | 0.12% (0.00%) | 0.56% |
| **hj-bb3** | KhKc8c | 0.097% | 0.008% | 1,612 | 0.91% (**0.44%**) | 3.30% |
| **co-bb3** | Ad8c5c | 0.099% | 0.004% | 3,854 | 0.00% (0.00%) | 0.01% |
| **utg-bb3** | 9d8h6h | 0.088% | 0.008% | 3,018 | 0.00% (0.00%) | 0.00% |

- **hj-bb3 misses the limit for large mistakes**, 0.44% of 0.3%. By the plan its flop has no grades any more, right or wrong, until more is known (branch `hj-3bet`). Everything that turned there is one kind of play: the hijack raises,
  which our solution does with under 0.1% of the range. The large ones are ace-four to ace-ten suited against the bigger bet: 4 to 5% behind by us, 0.6 to 1.4% followed up well.
- **The other five pots meet all limits.** Nothing is changed for them. AhJh6h by itself misses two: there it is one hand, a pair of fives betting first, 1.6% by us and just under 1.5% there.
- One mark that said right turned, the only one on all 30 flops and it hardly weighs anything: on btn-sb3 QdJs7s folding 6d6s to the small bet, 1.8% behind there.

## Are the marks that turn those of plays that are never made?

Counted on all 30 stored flops solved so far, with the marks of today (`outside-never.mjs`). "Never made": under 0.1% of the range makes the play, all sizes together. By weight, every flop the same.

| | Turned marks | of them never made | Of all "wrong" marks never made |
|---|---|---|---|
| All | 222 | **26%** (54 marks) | 17.6% |
| The first player's first bet | 18, 39% | 0% | 5.0% |
| A bet after a check | 15, 8% | 0% | 0.0% |
| **A raise** | 140, 48% | **25%** | 12.5% |
| A check, call or fold | 49, 5% | 1% | 0.1% |
| **Those at a large cost** | 27 | **100%** (26 marks, all raises) | |

- **No, most of them are not.** With the marks from before the line of 2.0% it is 24% of 276. Three quarters are close calls: said to cost 1.5 to 1.9%, there just under the line of 1.5%.
- **But of the mistakes at a large cost nearly every one is**, and all of these are raises: 22 marks on hj-bb3 KhKc8c, 2 on btn-bb34 KsJh4c and 2 on btn-bb Ad8d4d. There the cause looks the same as on three-way flops: our solve hardly works out the answer to a raise that never comes, so its price is poorly known.
  GTOpen's price for it is not proven either: its solution never gets there as well.
- **Most marks of such raises are right all the same.** Six of the 30 flops have any. Of their marks the share that turned is 5.8% (hj-bb3 KhKc8c), 2.7% (btn-bb Ad8d4d), 0.7% (btn-bb34 KsJh4c) and none on the other three.

---

# Plan: raises the solution never makes

Written on 31 December 2026, 11:55. **Not started; the main session decides.** The idea comes from the flops above, so they do not count for it.

**The line.** On the flop with two players: where under 0.1% of the range raises, all sizes together, a raise has no grade. It only takes away marks that say "wrong"; nothing becomes right. One line, no second try with another share or cost.
Not for first bets: what is left of them since the line of 2.0% did not turn.
If it comes, its words are `rareBet` in `trainer/web/js/how-exact.js` (branch `rare-words`), the same as on three-way flops, and the grade carries its own reason.

**What it would take away** (`outside-never-count.mjs`, all 2,424 stored flops, 510 of which have such a raise, none counted in hj-bb3):

| | Of all marks | Of the "wrong" ones | Questions facing a bet where the raise loses its mark | All questions |
|---|---|---|---|---|
| btn-bb | 0.06% | 0.36% | 0.63% | 0.14% |
| utg-bb, hj-bb, co-bb | 0.01 to 0.06% | 0.2 to 0.7% | 0.1 to 0.6% | up to 0.15% |
| sb-bb | 0.86% | 6.5% | 9.1% | 2.3% |
| btn-sb3, btn-bb3, co-btn3 | 0.6 to 2.2% | 2.8 to 10.7% | 3.5 to 9.4% | 1.1 to 3.6% |
| the eight other 3-bet pots with 33 flops, without hj-bb3 | 0.4 to 7.6% | 1.7 to 32.8% | 2.7 to 27.9% | 0.8 to 12.6% |

So what Practice deals by itself (the first two rows) hardly changes. The drill "3-bet pots" does. A question keeps its other marks: call and fold are not touched.

**The test, on fresh flops only.** `outside-draw-never.mjs`: of the stored flops with such a raise that GTOpen has not solved,
- seed 4011, twelve from 3-bet pots after a usual raise, at most two of a pot, without hj-bb3: btn-sb3 Js4c3d and Tc4s4h, utg-btn3 AhJs5s, btn-bb3 AsAc9d and Qh7d4c, co-bb3 Jh5d3c, utg-co3 Qs7s2s, utg-bb3 Kd7h6s, utg-hj3 Kd6s3s and Kd7h6s, co-sb3 KhKc8c, co-btn3 AhTs6s;
- seed 4012, one of sb-bb and one of btn-bb: KcJc6c and Ah4d3c.

Solved and counted as in the sixth part. What decides are only the marks the line would take away, all flops together, each flop the same:
1. **The line comes** if more than 5% of them are fine by GTOpen, or if more than 1% are fine though we say they cost 2.5% of the stake or more.
2. **Otherwise it does not come**, and such raises keep their marks. hj-bb3 stays without grades all the same, because it missed its own limit.
3. The usual three limits are counted for every pot as well, as in the sixth part, with the same consequence for a pot that misses one.

On the six flops that gave the idea the share is about 1.5% fine and 0.6% dear, so by this rule they would not have asked for the line. It is well possible that the test says no.

**Cost:** the twelve 3-bet flops took $0.02 to $0.06 each, so about $0.50 for twelve. The two others need about 21 GB and took $0.15 to $0.70 before, so $0.30 to $0.80. Together about $1.00; a limit of $1.50 would do. About an hour and a half, one at a time.

**The other way** would be to mend the price itself: solve the answers to such raises further in our own solver. That would keep the marks and make them right, but every stored flop with such a raise would have to be solved again. Not looked at.
