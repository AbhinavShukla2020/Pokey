# A flop library that grows: what to solve next, and what it costs

26 December 2026. Nothing of this is launched. Tools and how to use them: `trainer/engine/cloud/README.md`, "A library that grows".

## Basis

- **Charts** md5 a112a276d6966d89527cc8439c3f6202. The newer charts gained nothing that can be proven (+0.08 ± 0.13 bb/100), so these stay unless a later comparison says otherwise. Every stored flop depends on them: other charts mean solving everything again, and a list for other charts is turned away.
- **Exactness** 0.1% of the pot on flops, 0.2% on stored turns (0.3% in the first library).
- **Bets**: not settled. Lists are made for three sizes on every street (`three`) and for three on the flop and two after it (`mixed`).

## Standard or live sizes?

The first library holds the same 12 flops after a raise to 2.5 and to 5 bb, so this could be measured without solving anything. Flop decisions at the start, against a bet of either size, for hands that both files have:

| Big blind against | combos of the big blind, 2.5 -> 5 bb | other grades | right against wrong | opener checks, mean |
|---|---|---|---|---|
| button | 332 -> 168 | 33% | 13% | 48% -> 48% |
| cutoff | 235 -> 106 | 35% | 14% | 48% -> 42% |
| first seat | 164 -> 52 | 42% | 15% | 40% -> 27% |

Two good solves of one and the same spot differ by about 1 to 8% and 1 to 5% by the same measure. So flops after small raises are **not** a stand-in for a live game with raises to 4 to 7 bb. Single flops turn over: button on Kh9s9c bets big 0% of the time after 2.5 bb and 54% after 5 bb.
The pot is 10.5 bb with 95 behind instead of 5.5 with 97.5, and the big blind has about half as many hands. One solution at 5 bb serves about 4 to 7 bb (0.15 to 0.24% of the pot lost, measured on three flops, `big-opens-plan.md`).

**Share:** for somebody who plays live 1/2 and 2/5, two thirds or more of new flops should be in live sizes. This is a judgement. They are also cheaper: smaller ranges, about half the price.
What no list fixes: the charts let the big blind call 5 bb tightly. A loose caller with 376 instead of 79 combos turned 2.5 and 5.4% of the marks from right to wrong or back on two flops.

## Order of the pots

How often a hand at a table of eight ends in each two-player pot when everybody plays our charts (`queue/pots.json`), per 1,000 hands. The first three seats open the same hands in these charts, so their pots are one.

| Standard, 2.5 bb | | Live, 5 bb | |
|---|---|---|---|
| first seats v big blind | 46 | first seats v big blind | 15 |
| *small blind limps, big blind checks* | *33* | *small blind limps, big blind checks* | *33* |
| button v big blind | 25 | small blind v big blind | 14 |
| small blind v big blind | 19 | button v big blind | 14 |
| second seat v big blind | 18 | cutoff v big blind | 8 |
| cutoff v big blind | 17 | first seats v button | 8 |
| first seats v small blind | 14 | first seats v cutoff | 8 |
| first seats v button | 12 | first seats v small blind | 6 |
| first seats v cutoff | 8 | first seats v next seat | 6 |
| first seats v next seat | 6 | second seat v big blind | 5 |

- Real low-stakes games differ: more callers, more pots with three and more players, more limps, bigger raises. By our charts only 2 to 3% of hands see a flop with three or more. Heads-up flops will be a smaller share of a real session than this suggests.
- For callers behind the first two seats of a table of eight the charts have no answers of their own; the answers at a table of six were used.
- For 5 bb, players are taken to raise as often as they do to 2.5 bb.

**Order in a list.** First 12 flops of every pot, commonest pot first. Then always a flop of the pot that has fewest for how often it comes up. Within a pot the flops follow one order of all 1,755 (`flop-order.mjs`): the 36 of the first library, then always the one that brings the set nearest to flops as they are dealt. After 60 flops every kind (high card, suits, pairs, straights) has its true share to within about one point.

## Three sizes on every street: what batch 1 showed (27 December, before batch 2)

| Condition for batch 2 | Evidence |
|---|---|
| Mac and Modal the same byte for byte | 4 of 4: btn-bb3 AcJsTs, hj-bb5 As6d2h (its machine was stopped on purpose), btn-bb 7h6h3h and utg-bb Kh9s9c, the last two deep pots |
| Two threads for each paid core | Same bytes on 3 of 3 flops, but no saving: 2,158 s against 2,056 s. Batch 2 uses one. Batch 1 had been started with two |
| File checks | 60 of 60 files good, no impossible value in 428,304 hands, twins 0.000 points apart (44 flops with suits alike), none refused, none above 0.1% of the pot |
| Memory | Fullest container 88% (utg-bb Ts8d7c). The biggest flop, btn-bb KsJh4c, held 18.7 GB of 21.5 |
| Price | $4.02 by our own ledger, $4.32 forecast |

Site size, trial pack of the same 60 flops without turns: 4.8 MB of text against 3.6 MB with the first library's bets, 43 files either way. In that proportion
all 606 come to about 48 MB (the first library: 35.8 MB in 80 files). Stored turns do not grow: they had three sizes already, in both libraries.

### All 606 (finished 27 December, 02:40)

| | |
|---|---|
| Solved | 606 of 606; none refused, none lost, none above 0.1% of the pot |
| File checks | all files good, no impossible value in 4,816,940 hands, twins 0.000 points apart (437 flops) |
| Cost by our own ledger | $44.90 ($4.02 + $40.88), forecast $47.17. Modal's report for all runs of this app that day, earlier libraries and trials included: $52.51 |
| Time | 44 minutes for batch 1, 1 hour 57 for batch 2 with 100 machines at most; often fewer, because each start reserves its worst case within the stop |
| Machines taken away | 18 flops were started more than once and finished from their kept tables |
| Memory | biggest 19.5 GB of 21.5 |
| Size | 26.8 MB in full, 11.8 MB without turns; packed for the site 104 files, 47.4 MB of text, about 8.7 MB fetched |

Next batches with three sizes, 300 flops each, expected (stop): standard 1 $24 ($46), standard 2 $42 ($76); live 1 $12 ($21), live 2 $20 ($35).

### The two batches after the 606 (27 December)

| | Standard, batch 1 | Thin kinds, batch 2 |
|---|---|---|
| Solved | 300 of 300 | 433 of 433 |
| Which | usual sizes; pots and flops from the plan | paired, one suit and ace-high two-suit flops in raised pots against the big blind, blind against blind and 3-bet pots |
| Above 0.1% of the pot, refused, lost | 0 | 0 |
| File checks | all good | all good: no impossible value in 1,506,663 hands, twins 0.000 points apart (358 flops) |
| Cost by our ledger (forecast) | $33.40 ($31.44) | $30.07 (about $30) |
| Fullest machine | 9.7 GB of 10.7 | 19.2 GB of 21.5 |
| Started again after a machine was taken away | 18 | 14 |
| Time | 2 hours 28 minutes | 2 hours 52 minutes; the last hour slowly, because the stop keeps the worst case of every running flop free |

All 1,339 without their turns are in bot/data/deep-runs/library-three-1339-trimmed-2026-12-27 (24.5 MB; the 606 among them are byte for byte those
already in the app). Packed for the site: 210 files, 103.0 MB of text, about 25 MB fetched if somebody opened all of them, biggest file 0.60 MB. The list
takes 377 kB in the short form of branch library-app; the long form would take 1,005 kB, twice the limit of 500 kB.
