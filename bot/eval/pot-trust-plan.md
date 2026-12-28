# Which held-back pots can be graded after all?

Written and committed on 27 December 2026, before any flop was solved with other ranges. Seen by then: how far the ranges are apart (`pot-trust/sources.txt`), and the stored solutions themselves.
Programs in `pot-trust/`: `ranges.rs` (in `trainer/engine/examples`), `exact-worth.mjs`, `sources.py`, `pick.py`, `rows.mjs`, `count.py`. Results: `pot-trust.md`.

## The question
The stored flops are exact for the ranges of the app's charts. How many of the app's grades on the flop would turn if those ranges were off by what they are really off by?

## Three other ranges for each pot
| Source | What it is | What it can show | What it shares with the app's charts |
|---|---|---|---|
| **long** | the very same training program (91bc2f6), another seed, 187 million deals. The app's charts are a "16-minute" checkpoint; by the number of entries it holds, about 50 million | what the app's charts still owe to a short training | the 200 groups of hands on each street, the bets, limpers that do not trap |
| **dec23** | the charts of 23 December (md5 889aa779): much longer, finer entries, limpers that trap | another training by other rules. `CHARTS-SWAP.md` (branch preflop-exact) could not show either chart to be the better one | the same groups of hands |
| **x** | the app's charts, but the player who called last goes half of the way to calling exactly what earns against folding by the stored exact flops (`sources.py`) | the one error that both trainings share: what a caller's hand is worth after the flop | the other player's range; hands that the chart never calls |

No chart of another solver is used. Charts of 60 minutes with the older code (`blueprint-next.bin`) are as far from the app's as **long** is; they are shown in the distances only.
**What agreement does not prove:** long and dec23 group hands in the same way after the flop, so both overrate callers alike (`PREFLOP-EXACT.md`: 0.3 to 0.9 bb a flop for cold calls). x mends that for the caller only. Nobody checks the raiser's
range exactly. All sources take 100 bb, 2.5 bb opens, 5% rake up to 4 bb, and opponents who play well.
A hand that the app's ranges hold and a source does not stays in at a weight of 0.002, so that its plays have a value there.

## Flops
Drawn from the stored ones by their share of all flops, seed fixed in `pick.py`, in two halves. The first is for choosing a wider line, the second for confirming it. btn-bb3 AcQd2d was used to try the programs and does not count.

| Kind of pot | Pots | Flops, each half |
|---|---|---|
| trusted now, yardstick | btn-bb | 5 |
| trusted now, yardstick | co-btn | 5 |
| blind against blind | sb-bb | 5 |
| small blind calls | utg-sb 2, hj-sb 1, co-sb 1, btn-sb 2 | 6 |
| 3-bet in position, opener calls | co-btn3, hj-btn3, utg-btn3, utg-co3, utg-hj3 | 10 |
| 3-bet from the blinds, opener calls | btn-bb3, btn-sb3, co-bb3, co-sb3, hj-bb3, utg-bb3, utg-sb3 | 14 |

Each flop three times, same tree and raise sizes as stored, to 0.2% of the pot (the stored ones 0.1%). Two or three flops are solved to 0.2% with the app's own ranges as well, for the noise. If that turns more than 0.3% of the grades, the target becomes 0.1%.
A solve that fails is tried once more; a kind with more than one flop missing has no verdict. The second half of a kind is solved only where it decides something: where today's rule is not missed clearly, or a wider line was chosen.

## What is compared
At every flop decision that comes up at least 1% of the time: every hand, every kind of play (sizes set aside). **App**: the mark by `grade()` in `model.js`, so also no grade after a line taken under 5% and none for a play made under 15% that
loses under 1.5% of the pot. **Truth**: the same play in the other solve is right if it is the favourite, made at least 15% of the time, or loses under 0.5% of the pot; else wrong. Weights as in `size-check.mjs`: decisions and hands by how often they come up with the
app's ranges, every play of a hand alike, every flop alike. A figure is the mean of the three sources; each is also shown alone.

## Limits, as used before
1. at most **1.5%** of the grades given turned; 2. at most **0.3%** turned at a cost of 2.5% of the pot or more; 3. at most **10%** of the marks "wrong" false.

- **Passes**: all three met by the mean, and the first two also by the mean plus one standard error over flops.
- **Only just met**: met by the mean but not with the standard error added. Then the kind is not opened. If money is left it gets as many flops again, once, and then the same rule decides on all of them.
- **Fails**: otherwise.
- **Yardstick**: btn-bb and co-btn by the same rule. If one of them fails, the report begins with that. A held-back kind is then also compared with the worse of the two: being no worse than what is open is said, but it is not a pass.

## A wider line, for kinds that fail
Rule (a, b, e): a play made under 15% of the time is wrong only if it loses `a` or more; a play is right only if it is made at least `b` of the time and every other play of the hand loses `e` or more. The rest has no grade.
a: 1.5 (today), 2.5, 4, 6, 10%. b: 15 (today), 40, 70%. e: 0 (today), 1, 2.5%. On the first half: of those that meet the three limits by the mean, the one that grades most plays. It is then counted once on the second half.
It passes if all three limits are met there by the mean and, on both halves together, with one standard error added. If the line leaves under 40% of the plays graded, it is not recommended even then: too little would be said.
If no line meets the limits on the first half the kind stays closed.

## Not tested whatever comes out
Turns and rivers of these pots (their ranges begin with the same error), 50 bb and other depths, limped and iso pots, opponents who play far from the solution. The kinds below are done only if money is left after the six above: opens to 5 bb that are called, 3-bets after a 4.2 bb open, 4-bet pots.

## Money
At most $20 with the worst case of what runs. Each launch has a row in the ledger first.

## Addendum, 27 December 2026, after the first half was counted and before anything more was solved
First half: `pot-trust/first-half.txt`. What follows from the rules above:
- btn-bb meets the limits, sb-bb misses them but not clearly and has a line, (4%, 40%, 0): both get their second half.
- co-btn, both kinds of 3-bet pots and the small blind's calls miss clearly. For the last there is no line that meets the limits; for the others only lines that leave 12 to 17% of the plays graded, under the 40% asked for.
  Their second half would decide nothing and is not solved.

**New, because a trusted kind failed:** the yardstick stands for 10 pots and 489 flops, and only two of them were measured. So the others are measured too, today's rule only, same sources, limits and counting:
"big blind calls" (utg-bb 3 flops, hj-bb 2, co-bb 2) and "other calls in position" (utg-btn, hj-btn, utg-co, hj-co, utg-hj, one each), drawn by `pick.py ... MORE`. This is chosen after seeing co-btn fail, so it is no independent choice of what to look at; its flops
are unseen. The first goes with btn-bb's rule for passing, on all flops where the big blind called together as well. In one pot there are too few flops to judge that pot alone.

## Second addendum, 27 December 2026: one test of the 6% line for utg-bb, hj-bb and co-bb. Written before any of these flops was solved
Asked for by the main session after the results; cap $24.50 in all. The rule: a play made under 15% of the time is wrong only from **6% of the pot**, below that no grade; otherwise as today: (6%, 15%, 0).
- **Flops**: four for each pot, the ones that come next in the very same seeded draws after the seven seen (`pick.py ... SIX`): utg-bb Qs8c3d Kd7h6s Td3h2s 7h6h3h; hj-bb Qh6c2d As6d4d KsJh4c Td7c6c; co-bb 9d8h6h Js7h3h Qs7h4h 7h6h3h.
  Same three sources, 0.2% of the pot, same marks and truth. The seven old flops do not count.
- **One count** (`six.py`, written before), one line, no second try and no more flops afterwards.
- **Verdict** on the three pots together, each weighted by its stored flops (120, 83, 50), the error combined from the errors of the pots. *Passes*: 1.5 / 0.3 / 10% met by the mean, and the first two with one standard error added. Met by the mean only: it does not pass. A flop counts only with all three
  sources; if more than one flop is missing there is no verdict. Each pot is shown alone, with no verdict of its own, and today's line on the same flops beside it.
- **btn-bb**: its 10 flops from before under the 6% line, for what one shared line would cost in grades. No verdict: today's line passed there.
