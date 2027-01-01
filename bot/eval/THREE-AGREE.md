# Rivers with three players where several sets of ranges agree: worth a test?

January 1, 2027. Counted from stored files; the only solve was one river for its time. Scripts: `three-agree/`. **Answer: no test now.** What the callers hold before the flop is not known well enough, the same limit that `THREE-TWO.md` found for two players left after a three-way flop.

## What it would have covered

Three see the flop and all three are still there on the river, 100 bb deep, after one raise to 2.5 bb. In the words of a live 1/2 game:

- the button raises, both blinds call; flop and turn are checked through (the stored rivers are all of this kind);
- the cutoff or an early seat raises, the button and the big blind call; again checked through;
- on the river somebody bets, and you fold, call or raise. **Only that.** With no bet to answer 11% of the plays have a grade today and under 10% with agreement, where the trust rule asks for 40%.

Not covered: limped pots, raises to 5 bb, four players, a flop or turn on which somebody bet. Those are most of the three-way pots at a live 1/2 table.
**Boards:** there are four such rivers on two boards. At five hands a day a month without a repeat takes 150 rivers, say 50 flops with three ways on each; with a rest of two weeks about 70 are enough. Each has to be solved with every voter's ranges.

## Why the four rivers failed

Facing a bet, today's grades (`three-agree/paper.mjs`, the solves of `THREE-SURE.md`), % of the grades, mean of the four rivers:

| Judge | turned | large | the worst river |
|---|---|---|---|
| our own ranges, four times the rounds | 0.00 | 0.00 | |
| December 23 | 2.69 | 2.45 | button and both blinds, Kd8c5h2sTh: 5.4 |
| `next` | 2.59 | 2.54 | UTG, button, big blind: 7.8 |
| `night4` | 1.01 | 0.96 | |

(0.00: marks that a longer solve does not repeat are off since `RIVER-STEADY.md`. So today's figures are also lower than the 2.98 / 2.84 of `THREE-SURE.md`.)

It is no single source: December 23 and `next` each turn about 2.6%, on different rivers. It is the ranges and not the sums. Raises called wrong turn most by `next` (5.9%), raises and calls called right most by December 23 (4.7 and 4.2%).

## Would agreement with a margin repair it, on paper?

Each source judges the grades on which the app and the other two agree; "wrong" must lose at least the margin everywhere. Mean of the three judges, one standard error over the four rivers:

| | turned | large | graded | the solver's favourite has a grade |
|---|---|---|---|---|
| today | 2.10 +-0.66 | 1.98 +-0.63 | 65 | 56 |
| a margin of 6% and no votes | 1.76 +-0.74 | 1.63 +-0.71 | 58 | 56 |
| agreement, margin 3% (the rule of the 3-bet flops) | 0.62 +-0.25 | **0.52 +-0.19** | 58 | 55 |
| agreement, margin 6% | 0.39 +-0.16 | **0.27 +-0.08** | 49 | 55 |
| agreement, margin 10% | 0.32 +-0.15 | 0.17 +-0.05 | 43 | 55 |
| limit, error added to the first two | 1.5 | 0.3 | at least 40 | |

It helps much, and not enough: the rule that exists misses the limit for large ones, 6% misses it once the error is added. 10% meets all of them, but was found by looking, on four rivers and two boards that it was chosen on.

**And this count flatters**, in two ways that `THREE-SURE.md` named: only the starting ranges are changed, the play on flop and turn stays ours for every source; and hands that our range lacks cannot come in. In 3-bet pots ranges 33% apart by that count were 43% apart in truth (`THREE-TWO.md`), and rivers of two players that far apart had 1.6 to 2.2% turned and 0.4 to 0.8% large with the strictest votes.

## Where the ranges come from, and how wrong they may be

Start: our charts. Then our three-way solve of the flop, then of the turn; what each hand did there is multiplied in. River errors begin with all three.

| Step | how far off |
|---|---|
| the river solve itself | under 0.1% of the pot: no obstacle |
| the three-way flop and turn of these pots | one player could still win 2 to 3% of the pot on the flop and 1.2 to 3.9% on the turn. What that does to the ranges was not measured; for two better solved flops two solutions are 4% apart (`THREE-TWO.md`) |
| **the callers' ranges before the flop** | **small blind 39 to 61% apart from ours on these rivers, big blind 35 to 63%, the button as a caller 21 to 42%** |
| the raiser's range | 7 to 16% |

"Apart": half the sum of the differences between two ranges. Before the flop, by the five trainings `dec23`, `long`, `next`, `s102`, `s103`, for the eight three-way pots with the big blind in: the big blind behind a caller is 28 to 72% apart, the small blind 32 to 66%, a caller in between 26 to 65%, the raiser 12 to 22%.
Every one of these pots has at least two callers, so there is none to pick in which the ranges are known. That our trainings also disagree on what to *do* there is in `PREFLOP-AGREE.md`: since today those decisions have no grade.

**This is the real limit.** More rounds, more rivers or more voters do not move it.

## The second way: two left after a three-way flop

Answered in `THREE-TWO.md`. In short: easier to solve (ordinary turns and rivers of two players, near exact) and common (30 to 43% of the stored flops with the button and both blinds end so, `three-agree/ends.mjs`), but not easier to get right: the same callers' ranges, 35 to 40% apart for that pot. No.

## Time

One river, btn-sb-bb 9s8s6d3d2h with the ranges of `next`, 60,000 rounds as stored, two threads, `nice`: **86 s of processor time** (312 s by the clock on a Mac with far more to do than it has cores). 240,000 rounds, as `RIVER-STEADY.md` asks for, took about two minutes a river by the clock on two threads on December 31, by the times of its files: about 4 minutes of processor time.
For a test of 12 fresh rivers with five voters and two judges that is 84 solves, 6 hours of processor time for the rivers alone. Each set of ranges needs its own flop and turn before them; those were **not measured** (stopped, the Mac was overloaded).

## Decision

**No solves, no new grades, nothing dealt by itself.** Of the trust rule these rivers meet the third point, and only facing a bet; they miss the second even in the count that flatters.

**What would change it:** the blinds' calls with a caller in front settled hand by hand on solved flops, as `bb-exact` did for one raise; first the big blind after "button raises, small blind calls". Then count again with `paper.mjs`.
What that takes is in `THREE-CALLS.md`, which also puts the distance to reach at 20% and not 25%, by the count that leaves our flop play as it is.
If the sources come under that, a test is worth its time, of this form, fixed now:

- **Pots:** button raise and both blinds call; cutoff raise, button and big blind call. **Boards:** 12 fresh flops by their share of all flops, one turn and one river each, none of Kd8c5h, 9s8s6d in any suits.
- **Voters:** app, `long`, `dec23`, `s102`, `s103`. **Judges:** `next`, GTOpen's ranges (not yet read for these pots), and our own ranges with four times the rounds and another seed from the flop on. Every set plays its own flop and turn.
- **Rule:** right where all voters have it as the favourite, at least 15% or under 0.5% behind; wrong where all have it under 15% and at least **10%** behind. Only facing a bet.
- **Limits:** for each judge and the mean: turned 1.5%, large 0.3%, both with one standard error over flops; "wrong" that is false 10%; at least 40% of the plays graded and at least half of the favourites.
- **Stop** after four flops if the mean is over twice a limit or under 30% graded. No second rule on these flops.
