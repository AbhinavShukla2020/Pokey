# Grading 3-bet pots where several sets of ranges agree

## The plan, written down before any new flop was solved (December 31, 2026)

`pot-trust.md` closed these pots: with other starting ranges 4.4 to 4.7% of the flop grades turn (limit 1.5%), 1.6% at a large cost (limit 0.3%). A wider line by loss alone left 12 to 17% graded.
**New idea:** a play has a grade only where the same flop, solved with several other sets of ranges, gives the same verdict.

**Seen by now** (the 24 flops of pot-trust, its 3 sources, each judging grades on which only the app and the two others had a say; mean of the three judges):

| | Turned | Large | Graded |
|---|---|---|---|
| 3-bet by a blind: today | 4.54 | 1.49 | 81% |
| the same, agreement with a margin of 3% of the pot | 2.18 | 0.40 | 68% |
| 3-bet in position: today | 4.36 | 1.64 | 73% |
| the same, agreement | 2.62 | 1.00 | 63% |

These figures chose the rule, so they prove nothing. `x` shares a player's range with the app and flatters; `dec23` is the furthest away.

**The rule.** Voters: the app's charts, `long`, `dec23`, `s102`, `s103`. A play is *right* if the app's grade says so and in every other voter's solve it is the favourite, made at least 15% of the time, or under 0.5% of the pot behind.
It is *wrong* if the app says so, it loses at least 3% of the pot there, and in every other voter's solve it is not played (under 15%) and at least 3% behind. Else, or where a voter does not have the hand: no grade.

**The judges, with no say in the rule:** `next` (older code, 60 minutes) and `gtopen` (ranges of GTOpen's Preflop Lab for the same game: another program altogether; for this comparison only, never shipped). `x` is not a judge.

**Flops.** New ones from the stored library, none of the 24 above nor btn-bb3 AcQd2d: 12 of 3-bets by a blind, 12 of 3-bets in position, drawn by their share of all flops with a fixed seed, spread over the pots.

**Limits**, for each of the two kinds by itself and for each judge by itself: at most 1.5% of the grades turned, at most 0.3% turned at 2.5% of the pot or more, at most 10% of "wrong" false, at least 40% of the plays graded.
*Passes*: met by both judges, and the first two by the mean of the judges plus one standard error over flops too. Otherwise the kind stays closed. No second rule is tried on these flops. Without the judge `gtopen` there is no pass.

**If a kind passes**, only flops that were solved with all five voters are dealt, only their flop decisions are graded, and by this rule. Turns and rivers of these pots are not covered. 4-bet pots are not covered.

Everything is solved on the Mac; nothing on Modal.

**Made exact on December 31, before any test flop was judged** (7 of 144 solves were done, none looked at):
- The verdict is worked out by `threebet-agree/judge.py`; the 24 flops are in `test.json` there.
- A flop on which nothing is graded counts for the share graded, and not as a flop without errors. hj-bb3 (two of the flops) is closed in the app already (`SHUT` in `menu.js`), so it may come out that way; it stays closed whatever the result.
- A grade on a hand that a judge does not hold cannot be checked by it; the share of those is printed beside the result.
- GTOpen's ranges were seen by then (not their solves): in position its opener calls a 3-bet with 14 to 26 combinations where ours calls with 43 to 79. Nothing was changed because of it.

## Result (December 31, 2026)

Mean over flops, in percent, by `judge.py`:

| Kind | Judge | Turned (1.5) | Large (0.3) | "Wrong" that is false (10) | Graded (at least 40) | Flops |
|---|---|---|---|---|---|---|
| 3-bet by a blind | `next` | 1.31 | 0.07 | 0.09 | 56 | 12 |
| | `gtopen` | 0.91 | 0.10 | 0.29 | 56 | 12 |
| | mean and one standard error | 1.11 + 0.13 | 0.08 + 0.04 | | | |
| 3-bet in position | `next` | 1.57 | 0.20 | 0.36 | 58 | 10 |
| | `gtopen` | 2.50 | 0.91 | 1.94 | 58 | 10 |
| | mean and one standard error | 2.04 + 0.31 | 0.56 + 0.16 | | | |

- **3-bet by a blind passes.** The two flops of hj-bb3 have no grades (`SHUT`), so the errors are those of 10 flops; on these 67% of the plays are graded.
- **3-bet in position fails** and stays closed. Two flops of utg-hj3 were still being solved; no result of theirs could bring `gtopen` under 1.5%.
- Open, and not shown by this: turns and rivers of these pots, 4-bet pots, and pots from the blinds one by one (one or two flops of each).

What follows: btn-bb3, co-bb3 and btn-sb3 are being solved with the four voters in an order drawn by chance; a flop is dealt once all four are there. `trainer/agree.mjs` writes the grades.
