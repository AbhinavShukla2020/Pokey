# More flops for button against big blind (2.5 bb open, call, 100 bb, six seats)

Written on 28 December 2026 before anything was spent. Today 92 of the 1,755 different flops are stored, 5.4% of all flops as they are dealt. All flops of
this pot in the backups are in the app already (24 + 26 + 42); none is lying about unused.

## What is solved

The standard of the 1,339 flops of 27 December, with nothing changed:

- bets of 33, 75, 130% on flop and river, 50, 100, 150% on the turn, a raise (75%) on every street, checks everywhere (`--menu three`)
- charts md5 a112a276d6966d89527cc8439c3f6202, which is today's preflop.bin. The newer charts did not pass their test on 28 December, so these stay
- to 0.1% of the pot; tables of 16 bits above 6 GB; source a64f024 with the corrections in `package.py`
- no stored turns, as in the app: the device solves them

Two additions to the program. Neither changes a number of a flop's file (tried on the Mac and in x86-64 code: the same to the last byte in 16 and 32 bits):

- `quicker.py`: vector code written out for AVX2, where the compiler had to find it. What it saves is measured in job 1.
- `turn_notes.py`: beside every flop a small file with what both players do on every turn card after every line, for the turn report. It is read out of the
  finished solve in seconds, so it costs next to nothing; solving again for it would cost everything. It stays in the backup; the app does not get it.

## Order

`btn-order.mjs`, result in `queue/btn-bb.json`: always the flop most like flops as they are dealt and least like those already there, counting the 92, with a
preference for flops dealt more often. Any stopping point is a balanced set. Share of all dealt flops covered, and kinds among the new ones:

| new flops | covered | two suits | three suits | paired | one suit |
|---|---|---|---|---|---|
| 0 | 5.4% | | | | |
| 100 | 13.0% | 50 | 40 | 10 | 0 |
| 200 | 20.5% | 96 | 77 | 27 | 0 |
| 300 | 28.0% | 141 | 115 | 44 | 0 |
| 400 | 35.4% | 185 | 152 | 62 | 1 |
| 600 | 49.6% | 275 | 220 | 96 | 9 |

## Cost

The $0.08 to $0.11 a flop of the earlier runs is an average over 43 pots, most with narrow ranges. This pot has the widest: its 92 flops cost $20.59 by the
ledgers, $0.22 each (three suits $0.37, two suits $0.21, paired $0.21, one suit $0.11). At that price $95 buys about 350 flops, 32% of all dealt. All 1,663 would
cost about $364. The vector code may lower this.

Cap $95 with storage. Batches: 1) build and three stored flops, at most $2.50; 2) about 20 new flops, at most $7; 3) the rest in batches, each with its own stop, up to $93.50
by this work's own count. Stops of the account: anything billed, or $170 metered.

## Sameness (before any new flop)

Three stored flops: Qs7s2s (one suit), Kh9s9c (a pair), and one of three suits. Every frequency, value, node and range of the flop has to equal the stored file.
If one number differs, the three are solved again with the program without the vector code; if the difference is more than a repeat of that solver gives, all stops.
In the same job two of them run with 4 and 16 cores too, to see what is cheapest.

## Checks of every file, before it counts

1. The checksum of the container's file; header: charts, bets, line, seats, pot, stack, target, name, menu equal to the stored flops of this pot
2. At most 0.1% of the pot from perfect
3. Ranges: hands and weights are those of preflop.bin on that board (`index.mjs` compares them again)
4. `check.mjs`, `bounds.mjs`, `mirror.mjs`: shares add up, no value outside what can be won or lost, hands alike but for suits play the same
5. No flop twice, counting suits as alike

A file that fails is left out and named in the report. If more than 2% of a batch fail, nothing more starts.

## What happened (28 and 29 December 2026)

**Sameness.** Qs7s2s, Kh9s9c and AdJh7s came back equal to the app's files in every number, on every size of machine tried. Only the seconds differ: the vector code takes 40 to
76% of the old time. 4, 8 and 16 cores cost the same a flop; 8 are used.

| job | flops | passed | dollars | a flop |
|---|---|---|---|---|
| 1 sameness | 5 solves of 3 stored flops | equal | 0.71 | |
| 2 trial | 20 | 20 | 3.8 | 0.18, expected 0.17 |
| 3 | 240 | 240 | about 44 | 0.18 |
| 4 | 230 | 230 | about 39 | 0.17 |

Together $88.31 by Modal's report, $93.46 by the count of the containers, which is meant to be on the high side. A flop of two suits costs about $0.15, one of three suits $0.25, one of one suit
$0.08. 19 solves began again because Modal took a machine away. Nothing was billed.

490 new flops, none left out. 582 of 1,755 are stored, 41.8% of all flops as they are dealt. The next in `queue/btn-bb.json` is number 491; the 1,173 that are missing would cost about $210.

**In the app.** The list of flops says the equity of each, so that Study need not work out hundreds; it shows 60 flops until all are asked for. "By seat" has weights for the flops that
the seats share. On the hosted copy this pot has about 15 flops a file (`TOGETHER_MANY` in `pack.mjs`).

**If the charts before the flop change**, all flops of this pot are out of date, the old and the new, and `index.mjs` will not list them.
